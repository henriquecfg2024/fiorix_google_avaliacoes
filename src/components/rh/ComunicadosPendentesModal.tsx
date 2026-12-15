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
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-4 animate-in fade-in"
      role="dialog"
      aria-modal="true"
      aria-labelledby="comunicados-pendentes-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="relative w-full max-w-5xl max-h-[90vh] bg-[#0d0d18] border border-white/10 rounded-2xl flex flex-col shadow-2xl overflow-hidden">
        {/* Cabeçalho */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10 bg-[#12141F] gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`p-2.5 rounded-xl border shrink-0 ${
                pendenciasHeader > 0
                  ? "bg-amber-500/15 text-amber-400 border-amber-500/30"
                  : "bg-emerald-500/15 text-emerald-400 border-emerald-500/30"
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
                className="text-sm sm:text-base font-bold text-white truncate"
              >
                Colaboradores com Ciências Pendentes
              </h2>
              <p className="text-xs text-slate-300/80 truncate">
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
            className="p-1.5 text-white/60 hover:text-white rounded-lg hover:bg-white/10 transition-colors shrink-0 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Barra de Filtros */}
        <div className="p-4 sm:px-6 bg-[#080A12] border-b border-white/10 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            <div className="relative">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <Input
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder="Buscar colaborador, setor ou e-mail..."
                className="bg-[#0E1322] border-white/15 pl-9 text-xs h-9 rounded-xl text-white placeholder:text-slate-500"
              />
            </div>

            <select
              value={comunicadoId}
              onChange={(e) => setComunicadoId(e.target.value)}
              aria-label="Filtrar por comunicado"
              className="h-9 bg-[#0E1322] border border-white/15 text-white text-xs rounded-xl px-3 outline-none font-medium focus:border-amber-400/50 cursor-pointer"
            >
              <option value="TODOS" className="bg-[#0B1020] text-white">
                Todos os comunicados vigentes
              </option>
              {resumoGeral.comunicadosOpcoes.map((op) => (
                <option key={op.id} value={op.id} className="bg-[#0B1020] text-white">
                  {`${op.titulo} (${op.pendentesCount} pend.)`}
                </option>
              ))}
            </select>

            <select
              value={setor}
              onChange={(e) => setSetor(e.target.value)}
              aria-label="Filtrar por setor"
              className="h-9 bg-[#0E1322] border border-white/15 text-white text-xs rounded-xl px-3 outline-none font-medium focus:border-amber-400/50 cursor-pointer"
            >
              <option value="TODOS" className="bg-[#0B1020] text-white">
                Todos os setores
              </option>
              {resumoGeral.setores.map((itemSetor) => (
                <option key={itemSetor} value={itemSetor} className="bg-[#0B1020] text-white">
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
                className="flex-1 h-9 bg-[#0E1322] border border-white/15 text-white text-xs rounded-xl px-3 outline-none font-medium focus:border-amber-400/50 cursor-pointer"
              >
                <option value="TODOS" className="bg-[#0B1020] text-white">
                  Todos os status
                </option>
                <option value="NAO_VISUALIZOU" className="bg-[#0B1020] text-white">
                  Não abriu o comunicado
                </option>
                <option value="VISUALIZOU" className="bg-[#0B1020] text-white">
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
                className="border-indigo-500/30 text-indigo-300 hover:bg-indigo-500/20 text-xs h-9 rounded-xl gap-1.5 shrink-0 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">CSV</span>
              </Button>
            </div>
          </div>

          {resumoGeral.hasDadosPendentesSemAuditoria && (
            <div className="px-3 py-2 rounded-xl border border-amber-500/30 bg-amber-500/10 text-[11px] text-amber-200 flex items-center gap-2">
              <Clock className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span>
                Os dados nominais de um comunicado recém-publicado ainda estão sendo sincronizados com o servidor.
              </span>
            </div>
          )}
        </div>

        {/* Lista Nominal */}
        <div className="flex-1 overflow-auto p-4 sm:p-6 bg-[#05050a]">
          {totalPendenciasCard === 0 && resumoGeral.totalColaboradores === 0 ? (
            <div className="py-12 text-center space-y-2 border border-white/10 rounded-2xl bg-[#0B1020]/60">
              <ShieldCheck className="w-9 h-9 text-emerald-400 mx-auto" />
              <p className="text-sm font-bold text-white">
                Todos os colaboradores estão em dia com os comunicados vigentes.
              </p>
              <p className="text-xs text-slate-400">
                Nenhuma confirmação de leitura pendente no mural oficial.
              </p>
            </div>
          ) : resumoFiltrado.colaboradores.length === 0 ? (
            <div className="py-12 text-center space-y-3 border border-white/10 rounded-2xl bg-[#0B1020]/60">
              <Search className="w-8 h-8 text-slate-500 mx-auto" />
              <p className="text-sm font-semibold text-slate-200">
                Nenhum colaborador encontrado com os filtros atuais.
              </p>
              {hasFiltrosAtivos && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={limparFiltros}
                  className="border-white/15 text-slate-200 hover:bg-white/10 text-xs rounded-xl cursor-pointer"
                >
                  Limpar filtros
                </Button>
              )}
            </div>
          ) : (
            <div className="border border-white/10 rounded-xl overflow-hidden bg-[#101019]">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#12141F] text-white/50 uppercase font-mono text-[10px] border-b border-white/10">
                  <tr>
                    <th className="px-4 py-3">Colaborador / Setor</th>
                    <th className="px-4 py-3 whitespace-nowrap">Pendências</th>
                    <th className="px-4 py-3">Comunicados Pendentes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5 text-white/85">
                  {resumoFiltrado.colaboradores.map((colab) => (
                    <tr key={colab.key} className="hover:bg-white/[0.025] transition-colors align-top">
                      <td className="px-4 py-3.5 min-w-[230px]">
                        <div className="font-bold text-white text-xs sm:text-[13px]">
                          {colab.colaboradorNome}
                        </div>
                        <div className="text-[11px] text-slate-400 font-mono mt-0.5">
                          {colab.setor}
                          {colab.email ? ` • ${colab.email}` : ""}
                        </div>
                      </td>

                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-mono font-bold bg-amber-500/15 text-amber-300 border border-amber-500/30">
                          <Clock className="w-3 h-3 text-amber-400" />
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
                                ? "bg-cyan-500/10 border-cyan-500/25 text-cyan-200"
                                : "bg-white/[0.04] border-white/12 text-slate-200"
                            }`;

                            if (onOpenComunicadoAudit) {
                              return (
                                <button
                                  key={`${colab.key}-${item.comunicadoId}`}
                                  type="button"
                                  onClick={() => onOpenComunicadoAudit(item.comunicadoId)}
                                  title={`Abrir trilha de auditoria de "${item.comunicadoTitulo}"`}
                                  className={`${chipClass} hover:border-amber-400/50 hover:bg-amber-500/10 cursor-pointer text-left`}
                                >
                                  <FileText className="w-3 h-3 text-slate-400 shrink-0" />
                                  <span className="font-medium truncate max-w-[240px]">
                                    {item.comunicadoTitulo}
                                  </span>
                                  <span
                                    className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-mono ${
                                      item.visualizou
                                        ? "bg-cyan-500/20 text-cyan-300"
                                        : "bg-amber-500/15 text-amber-300"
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
                                <FileText className="w-3 h-3 text-slate-400 shrink-0" />
                                <span className="font-medium truncate max-w-[240px]">
                                  {item.comunicadoTitulo}
                                </span>
                                <span
                                  className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-mono ${
                                    item.visualizou
                                      ? "bg-cyan-500/20 text-cyan-300"
                                      : "bg-amber-500/15 text-amber-300"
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
        <div className="px-6 py-4 bg-[#0d0d18] border-t border-white/10 flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs text-slate-400 font-mono">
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
                className="text-xs text-slate-300 hover:text-white rounded-xl cursor-pointer"
              >
                Limpar filtros
              </Button>
            )}
            <Button
              type="button"
              onClick={onClose}
              className="bg-white/10 hover:bg-white/20 text-white font-bold text-xs rounded-xl cursor-pointer"
            >
              Fechar
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
