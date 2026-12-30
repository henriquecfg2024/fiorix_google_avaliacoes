"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Clock,
  Download,
  Eye,
  FileText,
  Search,
  ShieldCheck,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  buildComunicadosPendentesCsv,
  buildResumoComunicadosPendentes,
  type ComunicadoPendenteSource,
} from "@/lib/rh/comunicados-pendentes";

interface ComunicadosPendentesModalProps {
  comunicados: ComunicadoPendenteSource[];
  totalPendenciasCard: number;
  onClose: () => void;
  onOpenComunicadoAudit?: (comunicadoId: string) => void;
}

export function ComunicadosPendentesModal({
  comunicados,
  totalPendenciasCard,
  onClose,
  onOpenComunicadoAudit,
}: ComunicadosPendentesModalProps) {
  const [busca, setBusca] = useState("");
  const [comunicadoId, setComunicadoId] = useState("TODOS");
  const [setor, setSetor] = useState("TODOS");
  const [statusVisualizacao, setStatusVisualizacao] = useState<
    "TODOS" | "VISUALIZOU" | "NAO_VISUALIZOU"
  >("TODOS");

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  const resumoGeral = useMemo(
    () => buildResumoComunicadosPendentes(comunicados),
    [comunicados]
  );

  const resumoFiltrado = useMemo(
    () =>
      buildResumoComunicadosPendentes(comunicados, {
        comunicadoId,
        setor,
        busca,
        statusVisualizacao,
      }),
    [comunicados, comunicadoId, setor, busca, statusVisualizacao]
  );

  const hasFiltrosAtivos =
    busca.trim().length > 0 ||
    comunicadoId !== "TODOS" ||
    setor !== "TODOS" ||
    statusVisualizacao !== "TODOS";

  const limparFiltros = () => {
    setBusca("");
    setComunicadoId("TODOS");
    setSetor("TODOS");
    setStatusVisualizacao("TODOS");
  };

  const handleExportCsv = () => {
    const csvBody = buildComunicadosPendentesCsv(resumoFiltrado.colaboradores);
    const blob = new Blob(["\uFEFF" + csvBody], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.setAttribute("download", `colaboradores_ciencias_pendentes_${Date.now()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const pendenciasHeader =
    totalPendenciasCard > 0 ? totalPendenciasCard : resumoGeral.totalPendencias;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/55 dark:bg-black/80 backdrop-blur-sm p-4 animate-in fade-in"
      role="dialog"
      aria-modal="true"
      aria-labelledby="comunicados-pendentes-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="relative w-full max-w-5xl max-h-[90vh] bg-white dark:bg-[#0d0d18] border border-slate-200 dark:border-white/10 rounded-2xl flex flex-col shadow-2xl overflow-hidden">
        {/* Cabeçalho */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-white/10 bg-white dark:bg-[#12141F] gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`p-2.5 rounded-xl border shrink-0 ${
                pendenciasHeader > 0
                  ? "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/15 dark:text-amber-400 dark:border-amber-500/30"
                  : "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-400 dark:border-emerald-500/30"
              }`}
            >
              {pendenciasHeader > 0 ? (
                <AlertTriangle className="w-5 h-5" />
              ) : (
                <ShieldCheck className="w-5 h-5" />
              )}
            </div>
            <div className="min-w-0">
              <h2
                id="comunicados-pendentes-modal-title"
                className="text-sm sm:text-base font-bold text-slate-900 dark:text-white truncate"
              >
                Colaboradores com Ciências Pendentes
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-300/80 truncate">
                {pendenciasHeader > 0
                  ? `${pendenciasHeader} ${
                      pendenciasHeader === 1 ? "pendência" : "pendências"
                    } distribuída(s) entre ${resumoGeral.totalColaboradores} ${
                      resumoGeral.totalColaboradores === 1 ? "colaborador" : "colaboradores"
                    } em ${resumoGeral.totalComunicadosComPendencia} ${
                      resumoGeral.totalComunicadosComPendencia === 1
                        ? "comunicado vigente"
                        : "comunicados vigentes"
                    }`
                  : "Nenhuma ciência pendente nos comunicados vigentes"}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar modal de colaboradores pendentes"
            className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100 dark:text-white/60 dark:hover:text-white dark:hover:bg-white/10 transition-colors shrink-0 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Barra de Filtros */}
        <div className="p-4 sm:px-6 bg-slate-50 dark:bg-[#080A12] border-b border-slate-200 dark:border-white/10 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            <div className="relative">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <Input
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder="Buscar colaborador, setor ou e-mail..."
                className="bg-white dark:bg-[#0E1322] border-slate-300 dark:border-white/15 pl-9 text-xs h-9 rounded-xl text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500"
              />
            </div>

            <select
              value={comunicadoId}
              onChange={(e) => setComunicadoId(e.target.value)}
              aria-label="Filtrar por comunicado"
              className="h-9 bg-white dark:bg-[#0E1322] border border-slate-300 dark:border-white/15 text-slate-900 dark:text-white text-xs rounded-xl px-3 outline-none font-medium focus:border-amber-500 dark:focus:border-amber-400/50 cursor-pointer"
            >
              <option value="TODOS" className="bg-white text-slate-900 dark:bg-[#0B1020] dark:text-white">
                Todos os comunicados vigentes
              </option>
              {resumoGeral.comunicadosOpcoes.map((op) => (
                <option key={op.id} value={op.id} className="bg-white text-slate-900 dark:bg-[#0B1020] dark:text-white">
                  {`${op.titulo} (${op.pendentesCount} pend.)`}
                </option>
              ))}
            </select>

            <select
              value={setor}
              onChange={(e) => setSetor(e.target.value)}
              aria-label="Filtrar por setor"
              className="h-9 bg-white dark:bg-[#0E1322] border border-slate-300 dark:border-white/15 text-slate-900 dark:text-white text-xs rounded-xl px-3 outline-none font-medium focus:border-amber-500 dark:focus:border-amber-400/50 cursor-pointer"
            >
              <option value="TODOS" className="bg-white text-slate-900 dark:bg-[#0B1020] dark:text-white">
                Todos os setores
              </option>
              {resumoGeral.setores.map((itemSetor) => (
                <option key={itemSetor} value={itemSetor} className="bg-white text-slate-900 dark:bg-[#0B1020] dark:text-white">
                  {itemSetor}
                </option>
              ))}
            </select>

            <div className="flex items-center gap-2">
              <select
                value={statusVisualizacao}
                onChange={(e) =>
                  setStatusVisualizacao(
                    e.target.value as "TODOS" | "VISUALIZOU" | "NAO_VISUALIZOU"
                  )
                }
                aria-label="Filtrar por status de visualização"
                className="flex-1 h-9 bg-white dark:bg-[#0E1322] border border-slate-300 dark:border-white/15 text-slate-900 dark:text-white text-xs rounded-xl px-3 outline-none font-medium focus:border-amber-500 dark:focus:border-amber-400/50 cursor-pointer"
              >
                <option value="TODOS" className="bg-white text-slate-900 dark:bg-[#0B1020] dark:text-white">
                  Todos os status
                </option>
                <option value="NAO_VISUALIZOU" className="bg-white text-slate-900 dark:bg-[#0B1020] dark:text-white">
                  Não abriu o comunicado
                </option>
                <option value="VISUALIZOU" className="bg-white text-slate-900 dark:bg-[#0B1020] dark:text-white">
                  Visualizou sem confirmar
                </option>
              </select>

              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={resumoFiltrado.colaboradores.length === 0}
                onClick={handleExportCsv}
                title="Exportar lista nominal em CSV"
                className="border-indigo-300 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 dark:border-indigo-500/30 dark:bg-transparent dark:text-indigo-300 dark:hover:bg-indigo-500/20 text-xs h-9 rounded-xl gap-1.5 shrink-0 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">CSV</span>
              </Button>
            </div>
          </div>

          {resumoGeral.hasDadosPendentesSemAuditoria && (
            <div className="px-3 py-2 rounded-xl border border-amber-200 bg-amber-50 text-[11px] text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200 flex items-center gap-2">
              <Clock className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
              <span>
                Os dados nominais de um comunicado recém-publicado ainda estão sendo sincronizados com o servidor.
              </span>
            </div>
          )}
        </div>

        {/* Lista Nominal */}
        <div className="flex-1 overflow-auto p-4 sm:p-6 bg-slate-50/60 dark:bg-[#05050a]">
          {totalPendenciasCard === 0 && resumoGeral.totalColaboradores === 0 ? (
            <div className="py-12 text-center space-y-2 border border-slate-200 dark:border-white/10 rounded-2xl bg-white dark:bg-[#0B1020]/60">
              <ShieldCheck className="w-9 h-9 text-emerald-600 dark:text-emerald-400 mx-auto" />
              <p className="text-sm font-bold text-slate-900 dark:text-white">
                Todos os colaboradores estão em dia com os comunicados vigentes.
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Nenhuma confirmação de leitura pendente no mural oficial.
              </p>
            </div>
          ) : resumoFiltrado.colaboradores.length === 0 ? (
            <div className="py-12 text-center space-y-3 border border-slate-200 dark:border-white/10 rounded-2xl bg-white dark:bg-[#0B1020]/60">
              <Search className="w-8 h-8 text-slate-400 dark:text-slate-500 mx-auto" />
              <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                Nenhum colaborador encontrado com os filtros atuais.
              </p>
              {hasFiltrosAtivos && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={limparFiltros}
                  className="border-slate-300 text-slate-700 hover:bg-slate-100 dark:border-white/15 dark:text-slate-200 dark:hover:bg-white/10 text-xs rounded-xl cursor-pointer"
                >
                  Limpar filtros
                </Button>
              )}
            </div>
          ) : (
            <div className="border border-slate-200 dark:border-white/10 rounded-xl overflow-hidden bg-white dark:bg-[#101019] shadow-sm dark:shadow-none">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-100/90 dark:bg-[#12141F] text-slate-600 dark:text-white/50 uppercase font-mono text-[10px] border-b border-slate-200 dark:border-white/10">
                  <tr>
                    <th className="px-4 py-3">Colaborador / Setor</th>
                    <th className="px-4 py-3 whitespace-nowrap">Pendências</th>
                    <th className="px-4 py-3">Comunicados Pendentes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/80 dark:divide-white/5 text-slate-800 dark:text-white/85">
                  {resumoFiltrado.colaboradores.map((colab) => (
                    <tr key={colab.key} className="hover:bg-slate-50 dark:hover:bg-white/[0.025] transition-colors align-top">
                      <td className="px-4 py-3.5 min-w-[230px]">
                        <div className="font-bold text-slate-900 dark:text-white text-xs sm:text-[13px]">
                          {colab.colaboradorNome}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono mt-0.5">
                          {colab.setor}
                          {colab.email ? ` • ${colab.email}` : ""}
                        </div>
                      </td>

                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-mono font-bold bg-amber-50 text-amber-800 border border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30">
                          <Clock className="w-3 h-3 text-amber-600 dark:text-amber-400" />
                          {`${colab.totalPendencias} ${
                            colab.totalPendencias === 1 ? "pendente" : "pendentes"
                          }`}
                        </span>
                      </td>

                      <td className="px-4 py-3.5">
                        <div className="flex flex-wrap gap-1.5">
                          {colab.comunicados.map((item) => {
                            const chipClass = `inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] transition-colors ${
                              item.visualizou
                                ? "bg-cyan-50 border-cyan-200 text-cyan-900 dark:bg-cyan-500/10 dark:border-cyan-500/25 dark:text-cyan-200"
                                : "bg-slate-50 border-slate-200 text-slate-800 dark:bg-white/[0.04] dark:border-white/12 dark:text-slate-200"
                            }`;

                            if (onOpenComunicadoAudit) {
                              return (
                                <button
                                  key={`${colab.key}-${item.comunicadoId}`}
                                  type="button"
                                  onClick={() => onOpenComunicadoAudit(item.comunicadoId)}
                                  title={`Abrir trilha de auditoria de "${item.comunicadoTitulo}"`}
                                  className={`${chipClass} hover:border-amber-400 hover:bg-amber-50 dark:hover:border-amber-400/50 dark:hover:bg-amber-500/10 cursor-pointer text-left`}
                                >
                                  <FileText className="w-3 h-3 text-slate-500 dark:text-slate-400 shrink-0" />
                                  <span className="font-medium truncate max-w-[240px]">
                                    {item.comunicadoTitulo}
                                  </span>
                                  <span
                                    className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-mono ${
                                      item.visualizou
                                        ? "bg-cyan-100 text-cyan-800 dark:bg-cyan-500/20 dark:text-cyan-300"
                                        : "bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300"
                                    }`}
                                  >
                                    {item.visualizou ? (
                                      <>
                                        <Eye className="w-2.5 h-2.5" />
                                        Visualizou
                                      </>
                                    ) : (
                                      "Não abriu"
                                    )}
                                  </span>
                                </button>
                              );
                            }

                            return (
                              <span
                                key={`${colab.key}-${item.comunicadoId}`}
                                className={chipClass}
                              >
                                <FileText className="w-3 h-3 text-slate-500 dark:text-slate-400 shrink-0" />
                                <span className="font-medium truncate max-w-[240px]">
                                  {item.comunicadoTitulo}
                                </span>
                                <span
                                  className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-mono ${
                                    item.visualizou
                                      ? "bg-cyan-100 text-cyan-800 dark:bg-cyan-500/20 dark:text-cyan-300"
                                      : "bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300"
                                  }`}
                                >
                                  {item.visualizou ? "Visualizou" : "Não abriu"}
                                </span>
                              </span>
                            );
                          })}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Rodapé */}
        <div className="px-6 py-4 bg-white dark:bg-[#0d0d18] border-t border-slate-200 dark:border-white/10 flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs text-slate-500 dark:text-slate-400 font-mono">
            {`Exibindo ${resumoFiltrado.totalColaboradores} ${
              resumoFiltrado.totalColaboradores === 1 ? "colaborador" : "colaboradores"
            } • ${resumoFiltrado.totalPendencias} ${
              resumoFiltrado.totalPendencias === 1 ? "pendência" : "pendências"
            }`}
          </span>
          <div className="flex items-center gap-2">
            {hasFiltrosAtivos && (
              <Button
                type="button"
                variant="ghost"
                onClick={limparFiltros}
                className="text-xs text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white rounded-xl cursor-pointer"
              >
                Limpar filtros
              </Button>
            )}
            <Button
              type="button"
              onClick={onClose}
              className="border border-slate-200 bg-slate-100 hover:bg-slate-200 text-slate-800 dark:border-transparent dark:bg-white/10 dark:hover:bg-white/20 dark:text-white font-bold text-xs rounded-xl cursor-pointer"
            >
              Fechar
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
