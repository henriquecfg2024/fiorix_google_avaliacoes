import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireTenant } from "@/lib/auth-helpers";
import { isRouteAllowedForUser } from "@/lib/nav-permissions/service";
import { Prisma } from "@prisma/client";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const user = await requireTenant();
    if (!(await isRouteAllowedForUser("/bi/tarefas", user))) {
      return NextResponse.json(
        { success: false, error: "Acesso negado ao módulo de Tarefas." },
        { status: 403 }
      );
    }
    const { searchParams } = new URL(request.url);
    const dataInicial = searchParams.get("dataInicial") || searchParams.get("DataInicial") || null;
    const dataFinal = searchParams.get("dataFinal") || searchParams.get("DataFinal") || null;
    const somenteAbertas = searchParams.get("somenteAbertas") !== "0" && searchParams.get("somenteAbertas") !== "false";

    let rawTarefas: Array<Record<string, unknown>> = [];

    // 1. Tentar buscar do Postgres fiorix_tarefas_dados escopado por tenant_id
    try {
      rawTarefas = await prisma.$queryRaw(
        Prisma.sql`
          WITH open_tasks AS (
            SELECT t.* FROM public.fiorix_tarefas_dados t
            WHERE t.tenant_id = ${user.tenantId}
            AND t.protocolo NOT IN (
              SELECT DISTINCT f.protocolo 
              FROM public.fiorix_tarefas_dados f 
              WHERE f.tenant_id = ${user.tenantId} 
              AND f.dt_retirada IS NOT NULL
            )
            AND (t.situacao_tarefa <> 'FINALIZADA' OR t.situacao_tarefa IS NULL)
            AND t.data_finalizacao IS NULL
          )
          SELECT *
          FROM (
            SELECT DISTINCT ON (protocolo) *
            FROM open_tasks
            ORDER BY protocolo, data_cadastro_tarefa DESC NULLS LAST, id_tarefa DESC
          ) latest
          ORDER BY dt_previsao DESC NULLS LAST, protocolo DESC
        `
      );
    } catch (dbErr) {
      console.warn("Erro ao buscar tarefas do Postgres:", dbErr);
    }

    // 2. Fallback para MSSQL restrito exclusivamente a ambientes com flag explícita e tenant proprietário validado
    const allowDirectMssql =
      process.env.ALLOW_DIRECT_MSSQL_FALLBACK === "true" &&
      Boolean(process.env.MSSQL_OWNER_TENANT_ID) &&
      process.env.MSSQL_OWNER_TENANT_ID === user.tenantId;

    if ((!rawTarefas || rawTarefas.length === 0) && allowDirectMssql) {
      const server = process.env.MSSQL_SERVER;
      const dbUser = process.env.MSSQL_USER;
      const password = process.env.MSSQL_PASSWORD;
      const database = process.env.MSSQL_DATABASE || "WEBRI";

      let sql: (typeof import("mssql") & { close: () => Promise<void> }) | null = null;
      if (server && dbUser && password) {
        try {
          const mssqlMod = await import("mssql");
          sql = (mssqlMod.default ?? mssqlMod) as typeof import("mssql") & { close: () => Promise<void> };
        } catch (e) {
          console.warn("Mssql module non-critical load error:", e);
        }
      }

      if (server && dbUser && password && sql) {
        try {
          const config = {
            user: dbUser,
            password,
            server,
            database,
            options: {
              encrypt: true,
              trustServerCertificate: true,
            },
          };

          const pool = await sql.connect(config);
          const requestMssql = pool.request();

          requestMssql.input("SomenteAbertas", sql.Bit, somenteAbertas ? 1 : 0);
          if (dataInicial) requestMssql.input("DataInicial", sql.VarChar, dataInicial);
          if (dataFinal) requestMssql.input("DataFinal", sql.VarChar, dataFinal);

          const result = await requestMssql.query(`EXEC dbo.pr_Fiorix_BI_TAREFAS @SomenteAbertas = @SomenteAbertas`);
          rawTarefas = result.recordset || [];
          await sql.close();

          // Se somenteAbertas for true, excluir protocolos que já foram retirados (DtRetirada) e tarefas finalizadas
          if (rawTarefas && rawTarefas.length > 0 && somenteAbertas) {
            const protocolosRetirados = new Set<number>();
            rawTarefas.forEach((r) => {
              const ret = r.DtRetirada || r.DTRetirda || r.dt_retirada || r.DT_RETIRADA;
              if (ret) {
                protocolosRetirados.add(Number(r.PROTOCOLO || r.protocolo || 0));
              }
            });
            rawTarefas = rawTarefas.filter((r) => {
              const p = Number(r.PROTOCOLO || r.protocolo || 0);
              const isRetirado = protocolosRetirados.has(p);
              const isFin = r.DATA_FINALIZACAO || r.data_finalizacao || (r.SITUACAO_TAREFA || r.situacao_tarefa) === "FINALIZADA";
              return !isRetirado && !isFin;
            });
          }
        } catch (mssqlErr) {
          console.error("Erro no fallback MSSQL para Tarefas:", mssqlErr);
        }
      }
    }

    // 3. Normalizador Universal de Atributos (suporta UPPERCASE, lowercase e camelCase)
    const normalizeRow = (row: Record<string, unknown>) => {
      const getVal = (...keys: string[]) => {
        for (const k of keys) {
          if (row[k] !== undefined && row[k] !== null) return row[k];
        }
        return null;
      };

      const dtPrevisao = getVal("DT_PREVISAO", "dt_previsao", "dtPrevisao");
      const dataAbertura = getVal("DATA_ABERTURA", "data_abertura", "dataAbertura");
      const dataFinalizacao = getVal("DATA_FINALIZACAO", "data_finalizacao", "dataFinalizacao");
      const statusPrevisao = getVal("STATUS_PREVISAO", "status_previsao", "statusPrevisao");
      const nivelRisco = getVal("NIVEL_RISCO", "nivel_risco", "nivelRisco");

      return {
        protocolo: Number(getVal("PROTOCOLO", "protocolo", "Protocolo") || 0),
        seqTitulo: Number(getVal("SEQ_TITULO", "seq_titulo", "seqTitulo") || 1),
        dataEntrada: getVal("DATA_ENTRADA", "data_entrada", "dataEntrada"),
        dtPrevisao,
        diasParaPrevisao: Number(getVal("DIAS_PARA_PREVISAO", "dias_para_previsao", "diasParaPrevisao") || 0),
        statusPrevisao: statusPrevisao || "NO PRAZO",
        nivelRisco: nivelRisco || "NORMAL",
        idServico: getVal("ID_SERVICO", "id_servico", "idServico"),
        numeroServico: getVal("NUMERO_SERVICO", "numero_servico", "numeroServico"),
        itemServico: getVal("ITEM_SERVICO", "item_servico", "itemServico"),
        dataServico: getVal("DATA_SERVICO", "data_servico", "dataServico"),
        vencimentoServico: getVal("VENCIMENTO_SERVICO", "vencimento_servico", "vencimentoServico"),
        idTarefa: String(getVal("ID_TAREFA", "id_tarefa", "idTarefa") || ""),
        tarefa: getVal("TAREFA", "tarefa", "Tarefa") || "Geral",
        dataCadastroTarefa: getVal("DATA_CADASTRO_TAREFA", "data_cadastro_tarefa", "dataCadastroTarefa"),
        statusTarefa: getVal("STATUS_TAREFA", "status_tarefa", "statusTarefa"),
        dataAbertura,
        dataFinalizacao,
        situacaoTarefa: getVal("SITUACAO_TAREFA", "situacao_tarefa", "situacaoTarefa") || "EM ANDAMENTO",
        idUsuario: getVal("ID_USUARIO", "id_usuario", "idUsuario"),
        responsavel: getVal("RESPONSAVEL", "responsavel", "Responsavel") || "Não Atribuído",
        tipo: getVal("TIPO", "tipo", "Tipo") || "",
        natureza: getVal("NATUREZA", "natureza", "Natureza") || "",
        dtRetirada: getVal("DT_RETIRADA", "dt_retirada", "dtRetirada", "DtRetirada", "DTRetirda"),
        dtDevolucao: getVal("DT_DEVOLUCAO", "dt_devolucao", "dtDevolucao", "DtDevolucao"),
      };
    };

    const tarefas = (rawTarefas || []).map(normalizeRow);

    return NextResponse.json({
      success: true,
      count: tarefas.length,
      tarefas,
    });
  } catch (error: unknown) {
    console.error("Erro na API /api/bi/tarefas/data:", error);
    return NextResponse.json(
      { success: false, error: (error instanceof Error ? error.message : String(error)) || "Erro ao carregar dados de tarefas" },
      { status: 500 }
    );
  }
}
