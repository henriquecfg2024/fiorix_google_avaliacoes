"use client";

import { useState, useMemo } from "react";
import { AlertCircle, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, Search } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DeleteImportButton } from "@/components/bi/DeleteImportButton";
import type { UnifiedImportRecord } from "@/lib/import-history";

function getOrigin(row: UnifiedImportRecord) {
  if (row.origin === "inferred") {
    return {
      type: "inferred" as const,
      label: "Histórico inferido",
      badgeClass: "border-slate-800 bg-[#111827] text-slate-400",
    };
  }

  const isConnector =
    row.importedBy?.toLowerCase().includes("connector") ||
    row.fileName?.toLowerCase().includes("connector") ||
    row.id?.startsWith("connector-");

  if (isConnector) {
    return {
      type: "connector" as const,
      label: "FIORIX Connector",
      badgeClass: "border-sky-500/30 bg-sky-500/12 text-sky-300",
    };
  }

  return {
    type: "manual" as const,
    label: "Importação manual",
    badgeClass: "border-indigo-500/30 bg-indigo-500/12 text-indigo-300",
  };
}

function formatMonthLabel(start: string | null, end: string | null) {
  if (!start) return null;

  const startDate = new Date(start);
  if (Number.isNaN(startDate.getTime())) return null;

  const monthLabel = startDate.toLocaleDateString("pt-BR", {
    month: "long",
    year: "numeric",
  });

  if (!end) return monthLabel;

  const endDate = new Date(end);
  if (Number.isNaN(endDate.getTime())) return null;

  const sameMonth =
    startDate.getFullYear() === endDate.getFullYear() &&
    startDate.getMonth() === endDate.getMonth();

  if (sameMonth) return monthLabel;

  const endMonthLabel = endDate.toLocaleDateString("pt-BR", {
    month: "long",
    year: "numeric",
  });

  return `${monthLabel} a ${endMonthLabel}`;
}

function formatDateTime(value: string | null) {
  if (!value) return "-";
  return new Date(value).toLocaleString("pt-BR");
}

function formatPeriod(start: string | null, end: string | null) {
  if (!start && !end) return "-";
  if (start && end) {
    return `${new Date(start).toLocaleDateString("pt-BR")} até ${new Date(end).toLocaleDateString("pt-BR")}`;
  }
  return start || end || "-";
}

function statusBadge(record: UnifiedImportRecord) {
  if (record.status === "FAILED" || record.status === "Falhou") {
    return (
      <Badge className="border border-rose-500/40 bg-rose-500/15 text-rose-300 font-semibold whitespace-nowrap">
        Falhou
      </Badge>
    );
  }

  if (record.status === "PROCESSING" || record.status === "Processando" || record.status === "Processando...") {
    return (
      <Badge className="border border-sky-500/35 bg-sky-500/15 text-sky-200 font-semibold whitespace-nowrap">
        Processando
      </Badge>
    );
  }

  if (record.status === "INFERRED" || record.origin === "inferred") {
    return (
      <Badge className="border border-slate-800 bg-[#111827] text-slate-400 font-semibold whitespace-nowrap">
        Inferido
      </Badge>
    );
  }

  return (
    <Badge className="inline-flex items-center gap-1.5 border border-slate-800 bg-[#0C111D] text-slate-200 font-semibold whitespace-nowrap">
      <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
      <span>Concluído</span>
    </Badge>
  );
}

function sourceBadge(source: UnifiedImportRecord["source"]) {
  if (source === "BI") {
    return <Badge className="border border-sky-500/30 bg-sky-500/10 text-sky-300 font-semibold whitespace-nowrap">Módulo BI</Badge>;
  } else if (source === "METAS") {
    return <Badge className="border border-indigo-500/30 bg-indigo-500/10 text-indigo-300 font-semibold whitespace-nowrap">Metas</Badge>;
  } else if (source === "TAREFAS") {
    return <Badge className="border border-violet-500/30 bg-violet-500/10 text-violet-300 font-semibold whitespace-nowrap">Tarefas</Badge>;
  } else if (source === "RETORNOS") {
    return <Badge className="border border-teal-500/30 bg-teal-500/10 text-teal-300 font-semibold whitespace-nowrap">Retornos</Badge>;
  } else if (source === "IMPRESSOES") {
    return <Badge className="border border-slate-700 bg-[#111827] text-slate-200 font-semibold whitespace-nowrap">Impressões</Badge>;
  }
  return <Badge className="border border-emerald-500/30 bg-emerald-500/10 text-emerald-300 font-semibold whitespace-nowrap">Produtividade</Badge>;
}

function displayReference(row: UnifiedImportRecord) {
  if (row.origin !== "inferred") return row.fileName;

  const monthLabel = formatMonthLabel(row.periodStart, row.periodEnd);
  if (!monthLabel) return row.fileName;

  if (row.source === "RETORNOS") return `Retornos ${monthLabel}`;
  if (row.source === "IMPRESSOES") return `Impressões ${monthLabel}`;
  if (row.source === "METAS") return `Metas ${monthLabel}`;
  if (row.source === "TAREFAS") return `Tarefas ${monthLabel}`;
  return `Produtividade ${monthLabel}`;
}

interface ImportTableClientProps {
  rows: UnifiedImportRecord[];
  showSearch?: boolean;
}

export function ImportTableClient({ rows, showSearch = false }: ImportTableClientProps) {
  const [searchTerm, setSearchTerm] = useState("");
  const [originFilter, setOriginFilter] = useState<"ALL" | "connector" | "manual" | "inferred">("ALL");
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const processedRows = useMemo(() => {
    const byOrigin =
      originFilter === "ALL"
        ? rows
        : rows.filter((r) => getOrigin(r).type === originFilter);

    if (!searchTerm) return byOrigin;
    const term = searchTerm.toLowerCase();
    return byOrigin.filter((r) => {
      const fileName = String(r.fileName || "").toLowerCase();
      const ref = String(displayReference(r)).toLowerCase();
      const source = String(r.source || "").toLowerCase();
      const importedBy = String(r.importedBy || "").toLowerCase();
      const origin = getOrigin(r).label.toLowerCase();
      return (
        fileName.includes(term) ||
        ref.includes(term) ||
        source.includes(term) ||
        importedBy.includes(term) ||
        origin.includes(term)
      );
    });
  }, [rows, originFilter, searchTerm]);

  const totalItems = processedRows.length;
  const totalPages = Math.ceil(totalItems / pageSize) || 1;
  const startIndex = totalItems > 0 ? (currentPage - 1) * pageSize + 1 : 0;
  const endIndex = Math.min(totalItems, currentPage * pageSize);

  const paginatedRows = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return processedRows.slice(start, start + pageSize);
  }, [processedRows, currentPage, pageSize]);

  return (
    <div className="flex flex-col overflow-hidden rounded-xl border border-slate-800/80 bg-[#090D17] text-slate-100">
      {showSearch && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/80 bg-[#0C111D]/60 p-3.5">
          <div className="relative w-full sm:w-80">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <Input
              placeholder="Buscar por origem, módulo ou arquivo..."
              value={searchTerm}
              onChange={(e) => {
                setSearchTerm(e.target.value);
                setCurrentPage(1);
              }}
              className="pl-9 rounded-lg border border-slate-800 bg-[#090D17] text-xs text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none focus:ring-0"
            />
          </div>

          <div className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-slate-800 bg-[#090D17] p-1">
            {(
              [
                { id: "ALL" as const, label: "Todas" },
                { id: "connector" as const, label: "Connector" },
                { id: "manual" as const, label: "Manual" },
                { id: "inferred" as const, label: "Inferido" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  setOriginFilter(opt.id);
                  setCurrentPage(1);
                }}
                className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                  originFilter === opt.id
                    ? "border border-sky-500/35 bg-sky-500/15 text-sky-200"
                    : "border border-transparent text-slate-400 hover:text-slate-200"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs border-collapse">
          <thead className="select-none bg-[#0C111D] text-[10px] font-semibold uppercase tracking-wider text-slate-400 border-b border-slate-800">
            <tr>
              <th className="px-3 py-3 whitespace-nowrap">Origem</th>
              <th className="px-3 py-3 whitespace-nowrap">Módulo</th>
              <th className="px-3 py-3 whitespace-nowrap">Arquivo / Referência</th>
              <th className="px-3 py-3 whitespace-nowrap">Período</th>
              <th className="px-3 py-3 whitespace-nowrap">Data/Hora</th>
              <th className="px-3 py-3 whitespace-nowrap text-right">Linhas</th>
              <th className="px-3 py-3 whitespace-nowrap text-right">Inseridas</th>
              <th className="px-3 py-3 whitespace-nowrap">Importado por</th>
              <th className="px-3 py-3 whitespace-nowrap">Status</th>
              <th className="px-3 py-3 whitespace-nowrap text-right">Ações</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/60 bg-transparent">
            {paginatedRows.length === 0 ? (
              <tr>
                <td colSpan={10} className="p-8 text-center text-xs text-slate-400">
                  Nenhuma importação encontrada.
                </td>
              </tr>
            ) : (
              paginatedRows.map((row) => {
                const originInfo = getOrigin(row);
                const isFailed = row.status === "FAILED" || row.status === "Falhou";

                return (
                  <tr
                    key={`${row.source}-${row.id}`}
                    className="transition-colors hover:bg-[#111827]/45 text-slate-200 align-middle"
                  >
                    <td className="px-3 py-3 whitespace-nowrap">
                      <Badge className={`font-semibold border ${originInfo.badgeClass}`}>
                        {originInfo.label}
                      </Badge>
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap">
                      {sourceBadge(row.source)}
                    </td>
                    <td className="px-3 py-3 min-w-[200px] max-w-[280px]">
                      <div className="font-semibold text-slate-100 leading-snug">
                        {displayReference(row)}
                      </div>
                      {row.origin === "inferred" && (
                        <div
                          className="mt-0.5 text-[11px] font-mono text-slate-500 truncate max-w-[260px]"
                          title={row.fileName}
                        >
                          {row.fileName}
                        </div>
                      )}
                      {row.errorMessage && (
                        <div className="mt-1.5 flex items-start gap-1 rounded-md border border-rose-500/30 bg-rose-500/10 p-1.5 text-[11px] text-rose-200">
                          <AlertCircle className="h-3.5 w-3.5 shrink-0 text-rose-400 mt-0.5" />
                          <span>{row.errorMessage}</span>
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap font-mono tabular-nums text-[11px] text-slate-400">
                      {formatPeriod(row.periodStart, row.periodEnd)}
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap font-mono tabular-nums text-[11px] text-slate-400">
                      {formatDateTime(row.importedAt)}
                    </td>
                    <td
                      className={`px-3 py-3 whitespace-nowrap text-right font-mono tabular-nums font-semibold ${
                        isFailed ? "text-rose-300" : "text-slate-100"
                      }`}
                    >
                      {Number(row.rowsCount || 0).toLocaleString("pt-BR")}
                    </td>
                    <td
                      className={`px-3 py-3 whitespace-nowrap text-right font-mono tabular-nums font-semibold ${
                        isFailed ? "text-rose-300" : "text-slate-200"
                      }`}
                    >
                      {row.insertedCount !== null ? Number(row.insertedCount || 0).toLocaleString("pt-BR") : "-"}
                    </td>
                    <td
                      className="px-3 py-3 whitespace-nowrap text-[11px] text-slate-400 max-w-[160px] truncate"
                      title={row.importedBy || undefined}
                    >
                      {row.importedBy || "-"}
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap">{statusBadge(row)}</td>
                    <td className="px-3 py-3 whitespace-nowrap text-right">
                      <DeleteImportButton id={row.id} source={row.source} />
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Unified Pagination Footer */}
      <div className="flex flex-col items-center justify-between gap-4 border-t border-slate-800/80 bg-[#0C111D] px-4 py-3 sm:flex-row font-mono tabular-nums">
        <div className="text-xs text-slate-400 text-center sm:text-left">
          Exibindo <strong className="text-white">{totalItems > 0 ? startIndex.toLocaleString("pt-BR") : "0"}</strong> a{" "}
          <strong className="text-white">{endIndex.toLocaleString("pt-BR")}</strong> de{" "}
          <strong className="text-white">{totalItems.toLocaleString("pt-BR")}</strong> registros
        </div>

        <div className="flex items-center gap-4 flex-wrap justify-center sm:justify-end">
          <div className="flex items-center gap-1.5 text-xs text-slate-400">
            <span className="font-sans">Exibir:</span>
            <div className="flex items-center gap-1 rounded-lg border border-slate-800 bg-[#090D17] p-0.5">
              {[10, 20, 50, 100].map((size) => (
                <button
                  key={size}
                  type="button"
                  onClick={() => {
                    setPageSize(size);
                    setCurrentPage(1);
                  }}
                  className={`px-2 py-0.5 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                    pageSize === size
                      ? "border border-sky-500/35 bg-sky-500/15 font-semibold text-sky-200"
                      : "border border-transparent text-slate-400 hover:text-white"
                  }`}
                >
                  {size}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-1">
            <Button
              variant="outline"
              size="icon"
              className="h-8 w-8 rounded-lg border-slate-800 bg-[#090D17] text-slate-300 hover:bg-[#111827] hover:text-white"
              disabled={currentPage <= 1}
              onClick={() => setCurrentPage(1)}
              title="Primeira Página"
            >
              <ChevronsLeft size={15} />
            </Button>
            <Button
              variant="outline"
              size="icon"
              className="h-8 w-8 rounded-lg border-slate-800 bg-[#090D17] text-slate-300 hover:bg-[#111827] hover:text-white"
              disabled={currentPage <= 1}
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              title="Página Anterior"
            >
              <ChevronLeft size={15} />
            </Button>

            <span className="text-xs px-2 font-medium text-slate-200 min-w-[96px] text-center">
              Página {currentPage.toLocaleString("pt-BR")} de {totalPages.toLocaleString("pt-BR")}
            </span>

            <Button
              variant="outline"
              size="icon"
              className="h-8 w-8 rounded-lg border-slate-800 bg-[#090D17] text-slate-300 hover:bg-[#111827] hover:text-white"
              disabled={currentPage >= totalPages}
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              title="Próxima Página"
            >
              <ChevronRight size={15} />
            </Button>
            <Button
              variant="outline"
              size="icon"
              className="h-8 w-8 rounded-lg border-slate-800 bg-[#090D17] text-slate-300 hover:bg-[#111827] hover:text-white"
              disabled={currentPage >= totalPages}
              onClick={() => setCurrentPage(totalPages)}
              title="Última Página"
            >
              <ChevronsRight size={15} />
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
