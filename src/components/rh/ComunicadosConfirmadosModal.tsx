"use client";

import React, { useEffect, useMemo, useState } from "react";
import { CheckCircle2, Download, FileText, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  buildComunicadosConfirmadosCsv,
  buildResumoComunicadosConfirmados,
  type ComunicadoPendenteSource,
} from "@/lib/rh/comunicados-pendentes";

interface ComunicadosConfirmadosModalProps {
  comunicados: ComunicadoPendenteSource[];
  onClose: () => void;
  onOpenComunicadoAudit?: (comunicadoId: string) => void;
}

export function ComunicadosConfirmadosModal({
  comunicados,
  onClose,
  onOpenComunicadoAudit,
}: ComunicadosConfirmadosModalProps) {
  const [busca, setBusca] = useState("");
  const [comunicadoId, setComunicadoId] = useState("TODOS");
  const [setor, setSetor] = useState("TODOS");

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
    () => buildResumoComunicadosConfirmados(comunicados),
    [comunicados]
  );

  const resumoFiltrado = useMemo(
    () =>
      buildResumoComunicadosConfirmados(comunicados, {
        comunicadoId,
        setor,
        busca,
      }),
    [comunicados, comunicadoId, setor, busca]
  );

  const hasFiltrosAtivos =
    busca.trim().length > 0 || comunicadoId !== "TODOS" || setor !== "TODOS";

  const limparFiltros = () => {
    setBusca("");
    setComunicadoId("TODOS");
    setSetor("TODOS");
  };

  const handleExportCsv = () => {
    const csvBody = buildComunicadosConfirmadosCsv(resumoFiltrado.colaboradores);
    const blob = new Blob(["\uFEFF" + csvBody], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.setAttribute("download", `colaboradores_ciencias_confirmadas_${Date.now()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-4 animate-in fade-in"
      role="dialog"
      aria-modal="true"
      aria-labelledby="comunicados-confirmados-modal-title"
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
            <div className="p-2.5 rounded-xl border shrink-0 bg-emerald-500/15 text-emerald-400 border-emerald-500/30">
              <CheckCircle2 className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2
                id="comunicados-confirmados-modal-title"
                className="text-sm sm:text-base font-bold text-white truncate"
              >
                Adesão e Ciências Confirmadas
              </h2>
              <p className="text-xs text-slate-300/80 truncate">
                {`${resumoGeral.taxaGeralPercent}% de adesão geral • ${resumoGeral.totalConfirmadas} de ${resumoGeral.totalEsperado} ciência(s) confirmada(s) • ${resumoGeral.totalColaboradores} colaborador(es)`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar modal de ciências confirmadas"
            className="p-1.5 text-white/60 hover:text-white rounded-lg hover:bg-white/10 transition-colors shrink-0 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Faixa Interativa de Adesão por Comunicado Vigente */}
        {resumoGeral.adesaoPorComunicado.length > 0 && (
          <div className="px-4 sm:px-6 py-3.5 bg-[#0A0F1D] border-b border-white/10 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-slate-400">
                Adesão por comunicado vigente (clique para filtrar)
              </span>
              {comunicadoId !== "TODOS" && (
                <button
                  type="button"
                  onClick={() => setComunicadoId("TODOS")}
                  className="text-[11px] font-semibold text-emerald-300 hover:text-emerald-200 cursor-pointer"
                >
                  Mostrar todos
                </button>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {resumoGeral.adesaoPorComunicado.map((item) => {
                const isSelected = comunicadoId === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setComunicadoId(isSelected ? "TODOS" : item.id)}
                    className={`rounded-xl border p-3 text-left transition-all cursor-pointer ${
                      isSelected
                        ? "border-emerald-400/60 bg-emerald-500/12 ring-1 ring-emerald-400/30"
                        : "border-white/10 bg-[#0E1528] hover:border-emerald-400/35 hover:bg-[#111A30]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-white truncate">{item.titulo}</span>
                      <span className="text-xs font-mono font-bold text-emerald-300 shrink-0">
                        {`${item.percentual}%`}
                      </span>
                    </div>
                    <div className="mt-2 h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-cyan-400 transition-all duration-300"
                        style={{ width: `${item.percentual}%` }}
                      />
                    </div>
                    <div className="mt-1.5 text-[10.5px] font-mono text-slate-400">
                      {`${item.confirmadas}/${item.total} confirmada(s)`}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Barra de Filtros */}
        <div className="p-4 sm:px-6 bg-[#080A12] border-b border-white/10">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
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
              className="h-9 bg-[#0E1322] border border-white/15 text-white text-xs rounded-xl px-3 outline-none font-medium focus:border-emerald-400/50 cursor-pointer"
            >
              <option value="TODOS" className="bg-[#0B1020] text-white">
                Todos os comunicados vigentes
              </option>
              {resumoGeral.adesaoPorComunicado.map((op) => (
                <option key={op.id} value={op.id} className="bg-[#0B1020] text-white">
                  {`${op.titulo} (${op.confirmadas}/${op.total})`}
                </option>
              ))}
            </select>

            <div className="flex items-center gap-2">
              <select
                value={setor}
                onChange={(e) => setSetor(e.target.value)}
                aria-label="Filtrar por setor"
                className="flex-1 h-9 bg-[#0E1322] border border-white/15 text-white text-xs rounded-xl px-3 outline-none font-medium focus:border-emerald-400/50 cursor-pointer"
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

              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={resumoFiltrado.colaboradores.length === 0}
                onClick={handleExportCsv}
                title="Exportar lista nominal em CSV"
                className="border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/20 text-xs h-9 rounded-xl gap-1.5 shrink-0 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">CSV</span>
              </Button>
            </div>
          </div>
        </div>

        {/* Lista Nominal */}
        <div className="flex-1 overflow-auto p-4 sm:p-6 bg-[#05050a]">
          {resumoGeral.totalConfirmadas === 0 && resumoGeral.totalColaboradores === 0 ? (
            <div className="py-12 text-center space-y-2 border border-white/10 rounded-2xl bg-[#0B1020]/60">
              <CheckCircle2 className="w-9 h-9 text-slate-500 mx-auto" />
              <p className="text-sm font-bold text-white">
                Nenhuma ciência confirmada nos comunicados vigentes ainda.
              </p>
              <p className="text-xs text-slate-400">
                Assim que os colaboradores confirmarem leitura no mural, os nomes aparecerão aqui.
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
                    <th className="px-4 py-3 whitespace-nowrap">Confirmadas</th>
                    <th className="px-4 py-3">Comunicados Confirmados</th>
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
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-mono font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                          <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                          {`${colab.totalConfirmadas} ${
                            colab.totalConfirmadas === 1 ? "ciência" : "ciências"
                          }`}
                        </span>
                      </td>

                      <td className="px-4 py-3.5">
                        <div className="flex flex-wrap gap-1.5">
                          {colab.comunicados.map((item) => {
                            const chipClass =
                              "inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] transition-colors bg-emerald-500/10 border-emerald-500/25 text-emerald-100";

                            if (onOpenComunicadoAudit) {
                              return (
                                <button
                                  key={`${colab.key}-${item.comunicadoId}`}
                                  type="button"
                                  onClick={() => onOpenComunicadoAudit(item.comunicadoId)}
                                  title={`Abrir trilha de auditoria de "${item.comunicadoTitulo}"`}
                                  className={`${chipClass} hover:border-emerald-300/60 hover:bg-emerald-500/20 cursor-pointer text-left`}
                                >
                                  <FileText className="w-3 h-3 text-emerald-400 shrink-0" />
                                  <span className="font-medium truncate max-w-[240px]">
                                    {item.comunicadoTitulo}
                                  </span>
                                  <span className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-emerald-500/20 text-emerald-200">
                                    {item.dataCiencia}
                                  </span>
                                </button>
                              );
                            }

                            return (
                              <span
                                key={`${colab.key}-${item.comunicadoId}`}
                                className={chipClass}
                              >
                                <FileText className="w-3 h-3 text-emerald-400 shrink-0" />
                                <span className="font-medium truncate max-w-[240px]">
                                  {item.comunicadoTitulo}
                                </span>
                                <span className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-emerald-500/20 text-emerald-200">
                                  {item.dataCiencia}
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
