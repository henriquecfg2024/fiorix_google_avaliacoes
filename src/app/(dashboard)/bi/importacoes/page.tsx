import Link from "next/link";
import { redirect } from "next/navigation";
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Database,
  FileSpreadsheet,
  Layers3,
  Printer,
  RotateCcw,
  Target,
  UploadCloud,
} from "lucide-react";

import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/auth-helpers";
import { ImportacoesActions } from "@/components/bi/ImportacoesActions";
import { Button } from "@/components/ui/button";
import {
  listBiImports,
  listProdutividadeImportLogs,
  listProdutividadeInferredPeriods,
  listMetasImportLogs,
  listTarefasImportLogs,
  listRetornosImportLogs,
  listRetornosInferredPeriods,
  listImpressoesImportLogs,
  listImpressoesInferredPeriods,
  type UnifiedImportRecord,
} from "@/lib/import-history";
import { ImportTableClient } from "@/components/bi/ImportTableClient";
import { AutoRefresh } from "@/components/bi/AutoRefresh";

function formatDateTime(value: string | null | Date) {
  if (!value) return "Nenhuma registrada";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Nenhuma registrada";
  return date.toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default async function BiImportacoesPage() {
  let user;
  try {
    user = await requireAuth();
  } catch {
    redirect("/login");
  }

  const tenantId = user.tenantId;

  // Carregar dados de histórico e status do conector em paralelo
  const [
    connector,
    biImports,
    produtividadeLogs,
    produtividadeInferred,
    metasImports,
    tarefasImports,
    retornosLogs,
    retornosInferred,
    impressoesLogs,
    impressoesInferred,
  ] = await Promise.all([
    prisma.connector
      .findFirst({
        where: {
          tenantId,
          enabled: true,
          id: { not: "substituir_pelo_id_fornecido" },
        },
        select: {
          id: true,
          name: true,
          lastSeenAt: true,
          status: true,
        },
      })
      .catch(() => null),
    listBiImports(tenantId).catch((err) => {
      console.error("listBiImports error:", err);
      return [];
    }),
    listProdutividadeImportLogs(tenantId).catch((err) => {
      console.error("listProdutividadeImportLogs error:", err);
      return [];
    }),
    listProdutividadeInferredPeriods(tenantId).catch((err) => {
      console.error("listProdutividadeInferredPeriods error:", err);
      return [];
    }),
    listMetasImportLogs(tenantId).catch((err) => {
      console.error("listMetasImportLogs error:", err);
      return [];
    }),
    listTarefasImportLogs(tenantId).catch((err) => {
      console.error("listTarefasImportLogs error:", err);
      return [];
    }),
    listRetornosImportLogs(tenantId).catch((err) => {
      console.error("listRetornosImportLogs error:", err);
      return [];
    }),
    listRetornosInferredPeriods(tenantId).catch((err) => {
      console.error("listRetornosInferredPeriods error:", err);
      return [];
    }),
    listImpressoesImportLogs(tenantId).catch((err) => {
      console.error("listImpressoesImportLogs error:", err);
      return [];
    }),
    listImpressoesInferredPeriods(tenantId).catch((err) => {
      console.error("listImpressoesInferredPeriods error:", err);
      return [];
    }),
  ]);

  // Avaliação da saúde do FIORIX Connector
  const isConnectorOperational = Boolean(
    connector &&
      connector.lastSeenAt &&
      Date.now() - new Date(connector.lastSeenAt).getTime() <= 300000 && // 5 minutos de tolerância
      String(connector.status || "").toLowerCase() !== "offline"
  );

  // Filtragem de períodos inferidos sobrepostos aos logs formais
  const loggedProdPeriods = new Set(
    produtividadeLogs.map((row) => `${row.periodStart || ""}|${row.periodEnd || ""}`)
  );
  const produtividadeInferredFiltered = produtividadeInferred.filter(
    (row) => !loggedProdPeriods.has(`${row.periodStart || ""}|${row.periodEnd || ""}`)
  );

  const loggedRetornosPeriods = new Set(
    retornosLogs.map((row) => `${row.periodStart || ""}|${row.periodEnd || ""}`)
  );
  const retornosInferredFiltered = retornosInferred.filter(
    (row) => !loggedRetornosPeriods.has(`${row.periodStart || ""}|${row.periodEnd || ""}`)
  );

  const loggedImpressoesPeriods = new Set(
    impressoesLogs.map((row) => `${row.periodStart || ""}|${row.periodEnd || ""}`)
  );
  const impressoesInferredFiltered = impressoesInferred.filter(
    (row) => !loggedImpressoesPeriods.has(`${row.periodStart || ""}|${row.periodEnd || ""}`)
  );

  const retornosAll = [...retornosLogs, ...retornosInferredFiltered];
  const impressoesAll = [...impressoesLogs, ...impressoesInferredFiltered];
  const produtividadeAll = [...produtividadeLogs, ...produtividadeInferredFiltered];

  const unifiedRows = [
    ...biImports,
    ...produtividadeAll,
    ...metasImports,
    ...tarefasImports,
    ...retornosAll,
    ...impressoesAll,
  ].sort((a, b) => {
    const dateA = a.importedAt ? new Date(a.importedAt).getTime() : 0;
    const dateB = b.importedAt ? new Date(b.importedAt).getTime() : 0;
    return dateB - dateA;
  });

  // Métricas de contingência
  const isConnectorRow = (row: UnifiedImportRecord) =>
    row.origin !== "inferred" &&
    (row.importedBy?.toLowerCase().includes("connector") ||
      row.fileName?.toLowerCase().includes("connector") ||
      row.id?.startsWith("connector-"));

  const manualRows = unifiedRows.filter(
    (row) => row.origin !== "inferred" && !isConnectorRow(row)
  );

  const lastManual = manualRows[0] || null;
  const manualFilesCount = manualRows.length;
  const manualTotalLines = manualRows.reduce(
    (sum, r) => sum + Number(r.rowsCount || 0),
    0
  );

  const pendingCount = unifiedRows.filter((r) =>
    ["PROCESSING", "PROCESSANDO", "FAILED", "FALHOU"].includes(
      String(r.status || "").toUpperCase()
    )
  ).length;

  const hasActiveImports = unifiedRows.some((row) =>
    ["PROCESSING", "PROCESSANDO"].includes(String(row.status || "").toUpperCase())
  );

  return (
    <div className="min-h-screen bg-[#060911] text-[#F1F5F9] pb-16 font-sans">
      <AutoRefresh intervalMs={30000} enabled={hasActiveImports} />

      <main className="mx-auto max-w-[1600px] px-4 sm:px-6 lg:px-8 pt-6 space-y-5">
        {/* TRILHA & CABEÇALHO */}
        <div className="space-y-1 pb-2 border-b border-slate-800/80">
          <div className="flex items-center gap-2 text-xs font-mono">
            <Link href="/sistema/operacoes" className="text-slate-400 hover:text-white transition-colors tracking-wider">
              SISTEMA &amp; TECNOLOGIA
            </Link>
            <span className="text-slate-600">/</span>
            <span className="text-sky-400 font-bold tracking-wider">IMPORTAÇÃO DE CONTINGÊNCIA</span>
          </div>
          <div className="flex items-center gap-2.5">
            <UploadCloud className="h-6 w-6 text-slate-300" />
            <h1 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
              Importação de Contingência
            </h1>
          </div>
          <p className="text-xs text-slate-400">
            Carga manual de emergência · histórico unificado de ingestões do FIORIX
          </p>
        </div>

        {/* Banner Contextual de Estado do Conector */}
        {isConnectorOperational ? (
          <div className="rounded-xl border border-slate-800/90 border-l-2 border-l-emerald-500 bg-[#0C111D] px-4 py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="flex items-start sm:items-center gap-3">
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-400 shrink-0 mt-1 sm:mt-0" />
              <div>
                <div className="text-sm font-bold text-white">
                  FIORIX Connector operacional
                </div>
                <div className="text-xs text-slate-400 mt-0.5">
                  A importação manual deve ser utilizada somente em caso de indisponibilidade ou orientação técnica.
                </div>
              </div>
            </div>

            <Link href="/sistema/operacoes">
              <Button
                variant="outline"
                size="sm"
                className="gap-2 border-slate-800 bg-[#090D17] text-slate-200 hover:bg-[#111827] hover:border-slate-700 hover:text-white text-xs font-semibold shrink-0 cursor-pointer"
              >
                <Activity className="h-3.5 w-3.5 text-slate-400" />
                Ver Central de Operações
                <ArrowRight className="h-3 w-3" />
              </Button>
            </Link>
          </div>
        ) : (
          <div className="rounded-xl border border-amber-500/35 border-l-2 border-l-amber-400 bg-amber-500/[0.06] px-4 py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="flex items-start sm:items-center gap-3">
              <div className="rounded-lg bg-amber-500/15 p-2 text-amber-400 shrink-0">
                <AlertTriangle className="h-4 w-4" />
              </div>
              <div>
                <div className="text-sm font-bold text-amber-200">
                  Atenção: FIORIX Connector indisponível
                </div>
                <div className="text-xs text-amber-200/80 mt-0.5">
                  Você pode utilizar a importação manual de contingência para manter os dados e indicadores atualizados.
                </div>
              </div>
            </div>

            <Link href="/sistema/operacoes">
              <Button
                variant="outline"
                size="sm"
                className="gap-2 border-amber-500/35 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25 text-xs font-semibold shrink-0 cursor-pointer"
              >
                <Activity className="h-3.5 w-3.5" />
                Ver Central de Operações
                <ArrowRight className="h-3 w-3" />
              </Button>
            </Link>
          </div>
        )}

        {/* 4 Cards Métricos de Contingência */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {/* Card 1: Última importação manual */}
          <div className="rounded-xl border border-slate-800/90 border-t-2 border-t-slate-600 bg-[#0C111D] p-4 flex flex-col justify-between min-h-[120px]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Última importação manual
              </span>
              <Clock className="h-4 w-4 text-slate-500 shrink-0" />
            </div>
            <div className="my-2 text-lg sm:text-xl font-bold font-mono tabular-nums text-white">
              {lastManual ? formatDateTime(lastManual.importedAt) : "Nenhuma registrada"}
            </div>
            <div className="text-xs text-slate-400 truncate">
              {lastManual
                ? lastManual.importedBy
                  ? `Por ${lastManual.importedBy}`
                  : "Envio manual"
                : "Sem envios manuais recentes"}
            </div>
          </div>

          {/* Card 2: Arquivos processados no período */}
          <div className="rounded-xl border border-slate-800/90 border-t-2 border-t-sky-400/75 bg-[#0C111D] p-4 flex flex-col justify-between min-h-[120px]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Arquivos processados no período
              </span>
              <FileSpreadsheet className="h-4 w-4 text-slate-500 shrink-0" />
            </div>
            <div className="my-2 text-2xl font-extrabold font-mono tabular-nums text-white">
              {manualFilesCount}
            </div>
            <div className="text-xs text-slate-400">
              {manualFilesCount === 1
                ? "1 arquivo manual enviado"
                : `${manualFilesCount} arquivos manuais enviados`}
            </div>
          </div>

          {/* Card 3: Linhas importadas no período */}
          <div className="rounded-xl border border-slate-800/90 border-t-2 border-t-indigo-400/75 bg-[#0C111D] p-4 flex flex-col justify-between min-h-[120px]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Linhas importadas no período
              </span>
              <Layers3 className="h-4 w-4 text-slate-500 shrink-0" />
            </div>
            <div className="my-2 text-2xl font-extrabold font-mono tabular-nums text-white">
              {manualTotalLines.toLocaleString("pt-BR")}
            </div>
            <div className="text-xs text-slate-400">
              registros manuais de contingência
            </div>
          </div>

          {/* Card 4: Pendências de validação */}
          <div
            className={`rounded-xl border border-slate-800/90 border-t-2 p-4 flex flex-col justify-between min-h-[120px] ${
              pendingCount > 0
                ? "border-t-amber-400 bg-amber-500/[0.05]"
                : "border-t-emerald-500/80 bg-[#0C111D]"
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Pendências de validação
              </span>
              <span
                className={`h-2 w-2 rounded-full shrink-0 ${
                  pendingCount > 0 ? "bg-amber-400" : "bg-emerald-400"
                }`}
              />
            </div>
            <div
              className={`my-2 text-2xl font-extrabold font-mono tabular-nums flex items-center gap-2 ${
                pendingCount > 0 ? "text-amber-300" : "text-white"
              }`}
            >
              {pendingCount > 0 ? (
                <>
                  <AlertCircle className="h-5 w-5 text-amber-400 shrink-0" />
                  <span>{pendingCount} pendência{pendingCount > 1 ? "s" : ""}</span>
                </>
              ) : (
                <span>0 pendências</span>
              )}
            </div>
            <div className="text-xs text-slate-400">
              {pendingCount > 0
                ? "Cargas com falha ou em processamento"
                : "Todas as cargas validadas"}
            </div>
          </div>
        </div>

        {/* Área de Ações de Envio e Avançadas */}
        <ImportacoesActions />

        {/* Histórico de Importações (Tabela Principal) */}
        <div className="rounded-xl border border-slate-800/90 bg-[#0C111D] p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border-b border-slate-800/80 pb-3">
            <div className="flex items-center gap-2">
              <Database className="h-4 w-4 text-sky-400" />
              <h2 className="text-base font-bold text-white">
                Histórico de Importações
              </h2>
            </div>
            <div className="text-xs text-slate-400">
              Exibindo histórico unificado com badges de origem (FIORIX Connector, Manual e Inferido).
            </div>
          </div>

          <ImportTableClient rows={unifiedRows} showSearch />
        </div>

        {/* Detalhamento por Módulo (Preservação Retrocompatível de Vistas Especializadas) */}
        <details className="group rounded-xl border border-slate-800/90 bg-[#0C111D] p-5">
          <summary className="flex cursor-pointer items-center justify-between text-sm font-bold text-white select-none">
            <div className="flex items-center gap-2">
              <Layers3 className="h-4 w-4 text-sky-400" />
              <span>Detalhamento por Módulo (Visualização Especializada)</span>
            </div>
            <span className="text-xs font-mono font-normal text-slate-400 group-open:hidden">
              Clique para expandir tabelas individuais por módulo
            </span>
          </summary>

          <div className="mt-5 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
            {/* Produtividade */}
            <div className="rounded-xl border border-slate-800/80 border-t-2 border-t-emerald-500/70 bg-[#090D17] p-4 space-y-3">
              <div className="flex items-center gap-2">
                <FileSpreadsheet className="h-4 w-4 text-emerald-400" />
                <h3 className="text-sm font-semibold text-white">Produtividade</h3>
              </div>
              <p className="text-xs text-slate-400">
                Entradas de produtividade (<code className="font-mono text-slate-300">dbo.pr_Fiorix_BI_Produtividade</code>).
              </p>
              <ImportTableClient rows={produtividadeAll} />
            </div>

            {/* Módulo BI */}
            <div className="rounded-xl border border-slate-800/80 border-t-2 border-t-sky-400/75 bg-[#090D17] p-4 space-y-3">
              <div className="flex items-center gap-2">
                <Database className="h-4 w-4 text-sky-400" />
                <h3 className="text-sm font-semibold text-white">Módulo BI</h3>
              </div>
              <p className="text-xs text-slate-400">
                Entradas da tabela <code className="font-mono text-slate-300">fiorix_bi_imports</code> (<code className="font-mono text-slate-300">dbo.pr_Fiorix_BI</code>).
              </p>
              <ImportTableClient rows={biImports} />
            </div>

            {/* Metas */}
            <div className="rounded-xl border border-slate-800/80 border-t-2 border-t-indigo-400/75 bg-[#090D17] p-4 space-y-3">
              <div className="flex items-center gap-2">
                <Target className="h-4 w-4 text-indigo-400" />
                <h3 className="text-sm font-semibold text-white">Metas</h3>
              </div>
              <p className="text-xs text-slate-400">
                Entradas da tabela <code className="font-mono text-slate-300">fiorix_metas_imports</code> (<code className="font-mono text-slate-300">dbo.pr_Fiorix_BI_METAS</code>).
              </p>
              <ImportTableClient rows={metasImports} />
            </div>

            {/* Tarefas */}
            <div className="rounded-xl border border-slate-800/80 border-t-2 border-t-violet-400/75 bg-[#090D17] p-4 space-y-3">
              <div className="flex items-center gap-2">
                <Layers3 className="h-4 w-4 text-violet-400" />
                <h3 className="text-sm font-semibold text-white">Tarefas</h3>
              </div>
              <p className="text-xs text-slate-400">
                Entradas da tabela <code className="font-mono text-slate-300">fiorix_tarefas_imports</code> (<code className="font-mono text-slate-300">dbo.pr_Fiorix_BI_TAREFAS</code>).
              </p>
              <ImportTableClient rows={tarefasImports} />
            </div>

            {/* Retornos */}
            <div className="rounded-xl border border-slate-800/80 border-t-2 border-t-teal-400/75 bg-[#090D17] p-4 space-y-3">
              <div className="flex items-center gap-2">
                <RotateCcw className="h-4 w-4 text-teal-400" />
                <h3 className="text-sm font-semibold text-white">Retornos</h3>
              </div>
              <p className="text-xs text-slate-400">
                Entradas da procedure <code className="font-mono text-slate-300">dbo.pr_Fiorix_BI_Retornos</code> (Notas Devolutivas).
              </p>
              <ImportTableClient rows={retornosAll} />
            </div>

            {/* Impressões */}
            <div className="rounded-xl border border-slate-800/80 border-t-2 border-t-slate-500/80 bg-[#090D17] p-4 space-y-3">
              <div className="flex items-center gap-2">
                <Printer className="h-4 w-4 text-slate-300" />
                <h3 className="text-sm font-semibold text-white">Impressões</h3>
              </div>
              <p className="text-xs text-slate-400">
                Entradas da procedure <code className="font-mono text-slate-300">dbo.pr_Fiorix_BI_Impressoes</code> (Livro e Certidão).
              </p>
              <ImportTableClient rows={impressoesAll} />
            </div>
          </div>
        </details>
      </main>
    </div>
  );
}
