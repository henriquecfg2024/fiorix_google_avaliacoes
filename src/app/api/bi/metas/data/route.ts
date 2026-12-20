import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireTenant } from "@/lib/auth-helpers";
import { isRouteAllowedForUser } from "@/lib/nav-permissions/service";
import { Prisma } from "@prisma/client";
import { buildMetasCacheKey, metasTenantCache } from "@/lib/bi-metas-cache";

export const dynamic = "force-dynamic";

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const metasInFlight = new Map<string, Promise<Record<string, unknown>[]>>();

export async function GET(request: Request) {
  try {
    const user = await requireTenant();
    if (!(await isRouteAllowedForUser("/bi/metas", user))) {
      return NextResponse.json(
        { success: false, error: "Acesso negado ao módulo de Metas." },
        { status: 403 }
      );
    }
    const { searchParams } = new URL(request.url);
    const useSimulation = searchParams.get("simulate") === "true";
    const forceRefresh = searchParams.get("refresh") === "true";
    const dataInicioParam = searchParams.get("dataInicio")?.trim() || null;
    const dataFimParam = searchParams.get("dataFim")?.trim() || null;
    const isTestEnv = Boolean(process.env.VITEST || process.env.NODE_ENV === "test");

    if (
      (dataInicioParam && !ISO_DATE_RE.test(dataInicioParam)) ||
      (dataFimParam && !ISO_DATE_RE.test(dataFimParam))
    ) {
      return NextResponse.json(
        { success: false, error: "Parâmetro de data inválido. Use YYYY-MM-DD." },
        { status: 400 }
      );
    }

    // Dados de demonstração só podem ser exibidos quando solicitados explicitamente.
    // Uma base vazia deve permanecer vazia após o usuário limpar as importações.
    if (useSimulation) {
      const simulatedMetas = [
        {
          protocolo: 642139,
          natureza: "Certidão",
          dataApresentado: new Date("2026-08-14T08:33:00Z"),
          dtPrevisao: new Date("2026-08-18T00:00:00Z"),
          dtEntregaReal: null,
          status: "Em dia",
          atrasoDias: 0,
          d1Protocolo: new Date("2026-08-14T08:33:00Z"),
          d1Escaneamento: null,
          d2Contraditorio: null,
          d3Extrato: null,
          d4Qualificacao: null,
          d5Calculo: null,
          d8Impressao: null,
          d9Preparacao: null,
          d9Conferencia: null,
          d10Entrega: null,
          dBalcaoRegistrado: null,
          dBalcaoDevolvido: null,
          qtdRetrabalho: 0,
          diasD1D2: 0,
          diasD2D3: null,
          diasD3D4: null,
          diasD4D5: null,
          diasD5D8: null,
          diasD8D9: null,
        },
        {
          protocolo: 629999,
          natureza: "Escritura de Compra e Venda",
          dataApresentado: new Date("2026-04-16T12:04:00Z"),
          dtPrevisao: new Date("2026-04-19T00:00:00Z"),
          dtEntregaReal: new Date("2026-04-28T00:00:00Z"),
          status: "Entregue com Atraso",
          atrasoDias: 9,
          d1Protocolo: new Date("2026-04-16T12:04:00Z"),
          d1Escaneamento: new Date("2026-04-16T14:30:00Z"),
          d2Contraditorio: new Date("2026-04-17T09:00:00Z"),
          d3Extrato: new Date("2026-04-18T10:00:00Z"),
          d4Qualificacao: new Date("2026-04-25T14:00:00Z"),
          d5Calculo: new Date("2026-04-28T10:00:00Z"),
          d8Impressao: new Date("2026-04-28T11:00:00Z"),
          d9Preparacao: new Date("2026-04-28T11:30:00Z"),
          d9Conferencia: new Date("2026-04-28T11:45:00Z"),
          d10Entrega: new Date("2026-04-28T12:00:00Z"),
          dBalcaoRegistrado: new Date("2026-04-28T11:50:00Z"),
          dBalcaoDevolvido: new Date("2026-04-28T12:00:00Z"),
          qtdRetrabalho: 1,
          diasD1D2: 1,
          diasD2D3: 1,
          diasD3D4: 7,
          diasD4D5: 3,
          diasD5D8: 0,
          diasD8D9: 0,
        },
      ];
      const safeSimulated = JSON.parse(
        JSON.stringify(simulatedMetas, (_, v) => (typeof v === "bigint" ? Number(v) : v))
      );
      return NextResponse.json(
        { success: true, data: safeSimulated },
        { headers: { "Cache-Control": "private, no-store" } }
      );
    }

    const cacheKey = buildMetasCacheKey(user.tenantId, dataInicioParam, dataFimParam);

    if (!forceRefresh && !useSimulation && !isTestEnv) {
      const cached = metasTenantCache.get(cacheKey);
      if (cached) {
        return NextResponse.json(
          { success: true, data: cached, cached: true },
          { headers: { "Cache-Control": "private, no-store" } }
        );
      }
    }

    const loadMetasData = async (): Promise<Record<string, unknown>[]> => {
      const startFilter = dataInicioParam
        ? Prisma.sql`AND m.data_apresentado >= ${dataInicioParam}::date`
        : Prisma.sql``;
      const endFilter = dataFimParam
        ? Prisma.sql`AND m.data_apresentado < (${dataFimParam}::date + INTERVAL '1 day')`
        : Prisma.sql``;

      let rawMetas: Array<Record<string, unknown>> = [];

      // Tentar pegar do Postgres escopado por tenantId
      try {
        // Fase 4C: os eventos cruzados (BI, produtividade e tarefas) são calculados apenas
        // para os protocolos presentes em Metas (semi-join) e a regra de "reentrada posterior"
        // usa a última reentrada por pedido (DISTINCT ON) em vez de subconsultas correlacionadas.
        // Resultado validado: mesmas 4.467 linhas, 0 divergências e ~3x mais rápido.
        rawMetas = await prisma.$queryRaw(
          Prisma.sql`
            WITH alvo AS (
              SELECT m.protocolo, m.protocolo::text AS protocolo_txt
              FROM public.fiorix_metas_dados m
              WHERE m.tenant_id = ${user.tenantId}
                ${startFilter}
                ${endFilter}
            ),
            reentrada_ts AS (
              SELECT DISTINCT ON (p.pedido) p.pedido, p.data, COALESCE(p.hora, '') AS hora
              FROM public.fiorix_produtividade_dados p
              WHERE p.tenant_id = ${user.tenantId}
                AND p.tipo_detalhado ILIKE '%Reentrada%'
                AND p.pedido IN (SELECT protocolo FROM alvo)
              ORDER BY p.pedido, p.data DESC, COALESCE(p.hora, '') DESC
            ),
            prod_validos AS (
              SELECT p.pedido, p.data, p.tipo_detalhado
              FROM public.fiorix_produtividade_dados p
              LEFT JOIN reentrada_ts r ON r.pedido = p.pedido
              WHERE p.tenant_id = ${user.tenantId}
                AND p.pedido IN (SELECT protocolo FROM alvo)
                AND (
                  r.pedido IS NULL
                  OR p.data > r.data
                  OR (p.data = r.data AND COALESCE(p.hora, '') >= r.hora)
                )
            ),
            eventos_prod AS (
              SELECT pedido::text AS protocolo,
                BOOL_OR(tipo_detalhado ILIKE '%Registrado%') AS has_registro,
                BOOL_OR(tipo_detalhado ILIKE '%Devolver%' OR tipo_detalhado ILIKE '%Devolu%') AS has_devolucao,
                BOOL_OR(tipo_detalhado ILIKE 'Saída de Título%' OR tipo_detalhado ILIKE 'Saida de Titulo%') AS has_saida_setor11,
                MAX(
                  CASE
                    WHEN tipo_detalhado ILIKE 'Saída de Título%' OR tipo_detalhado ILIKE 'Saida de Titulo%'
                    THEN data::timestamp
                  END
                ) AS dt_retirada
              FROM prod_validos
              GROUP BY pedido
            ),
            eventos_bi AS (
              SELECT
                b."Protocolo" AS protocolo,
                BOOL_OR(COALESCE(b."IsRegistrado", false)) AS has_registro,
                BOOL_OR(COALESCE(b."IsDevolucao", false)) AS has_devolucao,
                false AS has_saida_setor11,
                NULL::timestamp AS dt_retirada
              FROM public.fiorix_bi_data b
              WHERE b.tenant_id = ${user.tenantId}
                AND b."Protocolo" IN (SELECT protocolo_txt FROM alvo)
              GROUP BY b."Protocolo"
            ),
            eventos_tarefas AS (
              SELECT
                t.protocolo::text AS protocolo,
                BOOL_OR(
                  UPPER(TRIM(COALESCE(t.tarefa, ''))) = 'REGISTRO'
                  AND (
                    UPPER(COALESCE(t.situacao_tarefa, '')) IN ('FINALIZADA', 'CONCLUÍDA', 'CONCLUIDA')
                    OR t.data_finalizacao IS NOT NULL
                  )
                  OR UPPER(COALESCE(t.tarefa, '')) LIKE '%BALCÃO REGISTRADO%'
                  OR UPPER(COALESCE(t.tarefa, '')) LIKE '%BALCAO REGISTRADO%'
                ) AS has_registro,
                BOOL_OR(
                  t.dt_devolucao IS NOT NULL
                  OR UPPER(COALESCE(t.tarefa, '')) LIKE '%BALCÃO DEVOLVIDO%'
                  OR UPPER(COALESCE(t.tarefa, '')) LIKE '%BALCAO DEVOLVIDO%'
                ) AS has_devolucao,
                BOOL_OR(
                  t.dt_retirada IS NOT NULL
                  OR UPPER(COALESCE(t.tarefa, '')) LIKE '%SAÍDA%'
                  OR UPPER(COALESCE(t.tarefa, '')) LIKE '%SAIDA%'
                  OR UPPER(COALESCE(t.tarefa, '')) LIKE '%ENTREGA%'
                ) AS has_saida_setor11,
                MAX(t.dt_retirada::timestamp) AS dt_retirada
              FROM public.fiorix_tarefas_dados t
              WHERE t.tenant_id = ${user.tenantId}
                AND t.protocolo IN (SELECT protocolo FROM alvo)
              GROUP BY t.protocolo
            ),
            eventos AS (
              SELECT
                protocolo,
                BOOL_OR(has_registro) AS has_registro,
                BOOL_OR(has_devolucao) AS has_devolucao,
                BOOL_OR(has_saida_setor11) AS has_saida_setor11,
                MAX(dt_retirada) AS dt_retirada
              FROM (
                SELECT * FROM eventos_bi
                UNION ALL
                SELECT * FROM eventos_prod
                UNION ALL
                SELECT * FROM eventos_tarefas
              ) fontes
              GROUP BY protocolo
            )
            SELECT
              m.*,
              COALESCE(e.has_registro, false) AS "hasRegistro",
              COALESCE(e.has_devolucao, false) AS "hasDevolucao",
              COALESCE(e.has_saida_setor11, false) AS "hasSaidaSetor11",
              e.dt_retirada AS "dtRetirada"
            FROM public.fiorix_metas_dados m
            LEFT JOIN eventos e
              ON e.protocolo = m.protocolo::text
            WHERE m.tenant_id = ${user.tenantId}
              ${startFilter}
              ${endFilter}
            ORDER BY m.data_apresentado DESC
            LIMIT 50000
          `
        );
      } catch {
        try {
          rawMetas = await prisma.$queryRaw(
            Prisma.sql`
              SELECT m.* FROM public.fiorix_metas_dados m
              WHERE m.tenant_id = ${user.tenantId}
                ${startFilter}
                ${endFilter}
              ORDER BY m.data_apresentado DESC
              LIMIT 50000
            `
          );
        } catch (err2) {
          console.warn("Postgres fetch error for Metas:", err2);
        }
      }

    // Fallback para SQL Server restrito exclusivamente a ambientes com flag explícita e tenant proprietário validado
    const allowDirectMssql =
      process.env.ALLOW_DIRECT_MSSQL_FALLBACK === "true" &&
      Boolean(process.env.MSSQL_OWNER_TENANT_ID) &&
      process.env.MSSQL_OWNER_TENANT_ID === user.tenantId;

    if ((!rawMetas || rawMetas.length === 0) && allowDirectMssql) {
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
          console.warn("MSSQL package loading error:", e);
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
          const result = await pool
            .request()
            .query(`EXEC pr_Fiorix_BI_METAS`);

          rawMetas = result.recordset || [];
          await sql.close();
        } catch (mssqlError) {
          console.error("MSSQL fallback error for Metas:", mssqlError);
        }
      }
    }

    // Normalizador Universal de Atributos (suporta UPPERCASE, lowercase, aliases e camelCase)
    const normalizeRow = (row: Record<string, unknown>) => {
      const getVal = (...keys: string[]) => {
        for (const k of keys) {
          if (row[k] !== undefined && row[k] !== null) return row[k];
        }
        return null;
      };

      const dataApresentado = getVal("DATA_APRESENTADO", "data_apresentado", "dataApresentado", "DataDoTituloApresentado");
      const d1Protocolo = getVal("D1_PROTOCOLO", "d1_protocolo", "d1Protocolo", "D1_PROT");

      const dateKey = (value: unknown) => {
        if (!value) return null;
        const text = String(value);
        if (/^\d{4}-\d{2}-\d{2}/.test(text)) return text.slice(0, 10);
        const brDate = text.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
        if (brDate) return `${brDate[3]}-${brDate[2]}-${brDate[1]}`;
        const date = new Date(text);
        return Number.isNaN(date.getTime()) ? null : new Intl.DateTimeFormat("en-CA", {
          timeZone: "America/Sao_Paulo",
        }).format(date);
      };
      const todayKey = new Intl.DateTimeFormat("en-CA", {
        timeZone: "America/Sao_Paulo",
      }).format(new Date());
      const isProtocolOfToday = [dataApresentado, d1Protocolo]
        .some((value) => dateKey(value) === todayKey);

      const statusMeta = getVal("STATUS_META", "status_meta", "statusMeta");
      const diasAtrasoVal = getVal("DIAS_ATRASO", "dias_atraso", "diasAtraso", "ATRASO_DIAS", "atraso_dias");
      const diasCorridosVal = getVal("DIAS_CORRIDOS", "dias_corridos", "diasCorridos");

      const hasRegistro = Boolean(getVal("hasRegistro", "has_registro"));
      const hasDevolucao = Boolean(getVal("hasDevolucao", "has_devolucao"));
      const hasSaidaSetor11 = Boolean(getVal("hasSaidaSetor11", "has_saida_setor11"));
      const dtRetirada = getVal("dtRetirada", "dt_retirada");
      const rawDtEntrega = getVal("DT_ENTREGA_REAL", "dt_entrega_real", "dtEntregaReal", "D10_ENTREGA", "d10_entrega");
      const rawD10Entrega = getVal("D10_ENTREGA", "d10_entrega", "d10Entrega", "D10_ENT", "DT_ENTREGA_REAL", "dt_entrega_real");
      const isConcluidoByCrossTable = hasRegistro || hasDevolucao || hasSaidaSetor11;

      return {
        protocolo: Number(getVal("PROTOCOLO", "protocolo", "Protocolo")),
        natureza: getVal("NATUREZA", "natureza", "Natureza", "TIPO_DETALHADO", "tipo_detalhado") || "",
        tipo: getVal("TIPO", "tipo", "Tipo") || "",
        idNatureza: getVal("ID_NATUREZA", "id_natureza", "idNatureza"),
        magnetico: getVal("MAGNETICO", "magnetico", "Magnetico"),
        dataApresentado,
        dtPrevisao: getVal("DT_PREVISAO", "dt_previsao", "dtPrevisao", "DtPrevisaoEntrega", "DATA_PREVISTAFINAL"),
        dtEntregaReal: rawDtEntrega || (isConcluidoByCrossTable ? dtRetirada : null),
        status: isProtocolOfToday ? "Em dia" : (getVal("STATUS", "status", "Status") || "No Prazo"),
        statusMeta: statusMeta || null,
        atrasoDias: isProtocolOfToday ? 0 : Number(diasAtrasoVal || 0),
        diasAtraso: diasAtrasoVal !== null && diasAtrasoVal !== undefined ? Number(diasAtrasoVal) : null,
        diasCorridos: diasCorridosVal !== null && diasCorridosVal !== undefined ? Number(diasCorridosVal) : null,
        
        d1Protocolo,
        d1Escaneamento: getVal("D1_ESCANEAMENTO", "d1_escaneamento", "d1Escaneamento", "D1_ESCAN"),
        d2Contraditorio: getVal("D2_CONTRADITORIO", "d2_contraditorio", "d2Contraditorio", "D2_CONTRAD"),
        d3Extrato: getVal("D3_EXTRATO", "d3_extrato", "d3Extrato", "D3_EXTR"),
        d4Qualificacao: getVal("D4_QUALIFICACAO", "d4_qualificacao", "d4Qualificacao", "D4_QUALI"),
        d5Calculo: getVal("D5_CALCULO", "d5_calculo", "d5Calculo", "D5_CALC", "CALCULO_DE_CUSTAS", "CALCULO", "d5Custas", "D5_CUSTAS", "CALCULO_CUSTAS", "calculo_custas"),
        d8Impressao: getVal("D8_IMPRESSAO", "d8_impressao", "d8Impressao", "D8_IMP"),
        d9Preparacao: getVal("D9_PREPARACAO", "d9_preparacao", "d9Preparacao", "D9_PREP"),
        d9Conferencia: getVal("D9_CONFERENCIA", "d9_conferencia", "d9Conferencia", "D9_CONF"),
        d10Entrega: rawD10Entrega || (isConcluidoByCrossTable ? dtRetirada : null),
        dBalcaoRegistrado: getVal("D_BALCAO_REGISTRADO", "d_balcao_registrado", "dBalcaoRegistrado"),
        dBalcaoDevolvido: getVal("D_BALCAO_DEVOLVIDO", "d_balcao_devolvido", "dBalcaoDevolvido"),
        hasRegistro,
        hasDevolucao,
        hasSaidaSetor11,
        dtRetirada: dtRetirada || null,
        
        qtdRetrabalho: Number(getVal("QTD_RETRABALHO", "qtd_retrabalho", "qtdRetrabalho") || 0),
        
        diasD1D2: getVal("DIAS_D1_D2", "dias_d1_d2", "diasD1D2") !== null ? Number(getVal("DIAS_D1_D2", "dias_d1_d2", "diasD1D2")) : null,
        diasD2D3: getVal("DIAS_D2_D3", "dias_d2_d3", "diasD2D3") !== null ? Number(getVal("DIAS_D2_D3", "dias_d2_d3", "diasD2D3")) : null,
        diasD3D4: getVal("DIAS_D3_D4", "dias_d3_d4", "diasD3D4") !== null ? Number(getVal("DIAS_D3_D4", "dias_d3_d4", "diasD3D4")) : null,
        diasD4D5: getVal("DIAS_D4_D5", "dias_d4_d5", "diasD4D5") !== null ? Number(getVal("DIAS_D4_D5", "dias_d4_d5", "diasD4D5")) : null,
        diasD5D8: getVal("DIAS_D5_D8", "dias_d5_d8", "diasD5D8") !== null ? Number(getVal("DIAS_D5_D8", "dias_d5_d8", "diasD5D8")) : null,
        diasD8D9: getVal("DIAS_D8_D9", "dias_d8_d9", "diasD8D9") !== null ? Number(getVal("DIAS_D8_D9", "dias_d8_d9", "diasD8D9")) : null,
        
        statusD1Protocolo: getVal("STATUS_D1_PROTOCOLO", "status_d1_protocolo", "statusD1Protocolo"),
        statusD1Escaneamento: getVal("STATUS_D1_ESCANEAMENTO", "status_d1_escaneamento", "statusD1Escaneamento"),
        statusD2Contraditorio: getVal("STATUS_D2_CONTRADITORIO", "status_d2_contraditorio", "statusD2Contraditorio"),
        statusD3Extrato: getVal("STATUS_D3_EXTRATO", "status_d3_extrato", "statusD3Extrato"),
        statusD4Qualificacao: getVal("STATUS_D4_QUALIFICACAO", "status_d4_qualificacao", "statusD4Qualificacao"),
        statusD5Calculo: getVal("STATUS_D5_CALCULO", "status_d5_calculo", "statusD5Calculo"),
        statusD8Impressao: getVal("STATUS_D8_IMPRESSAO", "status_d8_impressao", "statusD8Impressao"),
        statusD9Preparacao: getVal("STATUS_D9_PREPARACAO", "status_d9_preparacao", "statusD9Preparacao"),
        statusMedicao: getVal("STATUS_MEDICAO", "status_medicao", "statusMedicao"),
      };
    };

      // Sanitize BigInt values that Prisma $queryRaw may return for SERIAL/INTEGER columns
      const metas = (rawMetas || []).map(normalizeRow);
      return JSON.parse(
        JSON.stringify(metas, (_, v) => (typeof v === "bigint" ? Number(v) : v))
      ) as Record<string, unknown>[];
    };

    let safeData: Record<string, unknown>[];
    if (!forceRefresh && !isTestEnv) {
      let running = metasInFlight.get(cacheKey);
      if (!running) {
        running = loadMetasData().finally(() => {
          metasInFlight.delete(cacheKey);
        });
        metasInFlight.set(cacheKey, running);
      }
      safeData = await running;
      metasTenantCache.set(cacheKey, safeData);
    } else {
      safeData = await loadMetasData();
    }

    return NextResponse.json(
      { success: true, data: safeData },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (error: unknown) {
    console.error("Metas API Error:", error);
    return NextResponse.json({ success: false, error: "Erro ao consultar banco de dados" }, { status: 500 });
  }
}
