'use client';

import React from 'react';
import {
  Check,
  CheckCircle2,
  CheckSquare,
  Clock,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileCheck2,
  FileText,
  Hash,
  Loader2,
  RefreshCw,
  ScrollText,
  Square,
  Trash2,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { HoleriteArmazenadoRHItem } from '@/app/actions/holerites';
import type { ResumoCompetenciaHolerite } from '@/lib/holerites/holerites-governance-repository';

export type HoleriteSortField =
  | 'colaborador'
  | 'cpf'
  | 'competencia'
  | 'prazoClt'
  | 'dataUpload'
  | 'uploadedBy'
  | 'visualizacoes'
  | 'status';

export interface HoleriteArquivadosTabProps {
  loadingList: boolean;
  holeritesListLength: number;
  filteredHolerites: HoleriteArmazenadoRHItem[];
  selectedIds: string[];
  selectedMes: number | null;
  compAtiva: ResumoCompetenciaHolerite | null;
  sortField: HoleriteSortField;
  renderSortIcon: (field: HoleriteSortField) => React.ReactNode;
  visibleCpfIds: Record<string, boolean>;
  revealedCpfs: Record<string, string>;
  canRevealCpf: boolean;
  revealingCpfId: string | null;
  copiedId: string | null;
  uploading: boolean;
  replacingItemId: string | null;
  onToggleSelectAll: () => void;
  onToggleSelect: (id: string) => void;
  onToggleSort: (field: HoleriteSortField) => void;
  onExportLogsCsv: () => void;
  onBulkDelete: () => void;
  onShowAllAcervo: () => void;
  onOpenFaltantesTab: () => void;
  onToggleRowCpf: (item: HoleriteArmazenadoRHItem) => void;
  onCopyCpf: (cpf: string, id: string, onlyDigits: boolean) => void;
  onViewPdf: (item: HoleriteArmazenadoRHItem) => void;
  onEmitirComprovante: (item: HoleriteArmazenadoRHItem) => void;
  onAbrirLogs: (item: HoleriteArmazenadoRHItem) => void;
  onTriggerReplace: (item: HoleriteArmazenadoRHItem) => void;
  onTriggerDelete: (item: HoleriteArmazenadoRHItem) => void;
}

export function HoleriteArquivadosTab({
  loadingList,
  holeritesListLength,
  filteredHolerites,
  selectedIds,
  selectedMes,
  compAtiva,
  sortField,
  renderSortIcon,
  visibleCpfIds,
  revealedCpfs,
  canRevealCpf,
  revealingCpfId,
  copiedId,
  uploading,
  replacingItemId,
  onToggleSelectAll,
  onToggleSelect,
  onToggleSort,
  onExportLogsCsv,
  onBulkDelete,
  onShowAllAcervo,
  onOpenFaltantesTab,
  onToggleRowCpf,
  onCopyCpf,
  onViewPdf,
  onEmitirComprovante,
  onAbrirLogs,
  onTriggerReplace,
  onTriggerDelete,
}: HoleriteArquivadosTabProps) {
  return (
    <div className="p-4 sm:p-5 space-y-4">
      {selectedIds.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 bg-indigo-500/10 border border-indigo-500/25 rounded-2xl animate-in fade-in">
          <span className="text-xs text-indigo-200 font-medium">
            <strong className="text-white font-bold">{selectedIds.length}</strong> holerite(s) selecionado(s)
          </span>
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={onExportLogsCsv}
              className="bg-[#080D1A] border-indigo-500/30 text-indigo-300 hover:bg-indigo-500/20 text-xs font-semibold h-8 rounded-xl gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Exportar CSV</span>
            </Button>
            <Button
              size="sm"
              variant="destructive"
              onClick={onBulkDelete}
              className="bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold h-8 rounded-xl gap-1.5 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Excluir Selecionados</span>
            </Button>
          </div>
        </div>
      )}

      <div className="border border-white/10 rounded-2xl overflow-x-auto bg-[#080D1A]">
        <table className="w-full text-left text-xs min-w-[960px]">
          <thead className="bg-[#0E1528] text-slate-400 uppercase font-mono text-[11px] tracking-wider border-b border-white/10">
            <tr>
              <th className="pl-4 pr-2 py-3.5 w-9 text-center">
                <button
                  type="button"
                  onClick={onToggleSelectAll}
                  className="text-slate-400 hover:text-white cursor-pointer"
                >
                  {selectedIds.length === filteredHolerites.length && filteredHolerites.length > 0 ? (
                    <CheckSquare className="w-4 h-4 text-cyan-400" />
                  ) : (
                    <Square className="w-4 h-4" />
                  )}
                </button>
              </th>
              <th className="px-3.5 py-3.5 font-bold whitespace-nowrap">
                <button
                  type="button"
                  onClick={() => onToggleSort('colaborador')}
                  className={`group/th inline-flex items-center gap-1.5 uppercase tracking-wider cursor-pointer transition-colors ${
                    sortField === 'colaborador' ? 'text-cyan-300' : 'hover:text-white'
                  }`}
                >
                  <span>Colaborador</span>
                  {renderSortIcon('colaborador')}
                </button>
              </th>
              <th className="px-3.5 py-3.5 font-bold whitespace-nowrap">
                <button
                  type="button"
                  onClick={() => onToggleSort('cpf')}
                  className={`group/th inline-flex items-center gap-1.5 uppercase tracking-wider cursor-pointer transition-colors ${
                    sortField === 'cpf' ? 'text-cyan-300' : 'hover:text-white'
                  }`}
                >
                  <span>CPF (LGPD)</span>
                  {renderSortIcon('cpf')}
                </button>
              </th>
              <th className="px-3.5 py-3.5 font-bold whitespace-nowrap">
                <button
                  type="button"
                  onClick={() => onToggleSort('competencia')}
                  className={`group/th inline-flex items-center gap-1.5 uppercase tracking-wider cursor-pointer transition-colors ${
                    sortField === 'competencia' ? 'text-cyan-300' : 'hover:text-white'
                  }`}
                >
                  <span>Competência</span>
                  {renderSortIcon('competencia')}
                </button>
              </th>
              <th className="px-3.5 py-3.5 font-bold whitespace-nowrap">
                <button
                  type="button"
                  onClick={() => onToggleSort('prazoClt')}
                  className={`group/th inline-flex items-center gap-1.5 uppercase tracking-wider cursor-pointer transition-colors ${
                    sortField === 'prazoClt' ? 'text-cyan-300' : 'hover:text-white'
                  }`}
                >
                  <span>Prazo CLT</span>
                  {renderSortIcon('prazoClt')}
                </button>
              </th>
              <th className="px-3.5 py-3.5 font-bold whitespace-nowrap">
                <button
                  type="button"
                  onClick={() => onToggleSort('dataUpload')}
                  className={`group/th inline-flex items-center gap-1.5 uppercase tracking-wider cursor-pointer transition-colors ${
                    sortField === 'dataUpload' ? 'text-cyan-300' : 'hover:text-white'
                  }`}
                >
                  <span>Data Upload</span>
                  {renderSortIcon('dataUpload')}
                </button>
              </th>
              <th className="px-3.5 py-3.5 font-bold whitespace-nowrap">
                <button
                  type="button"
                  onClick={() => onToggleSort('uploadedBy')}
                  className={`group/th inline-flex items-center gap-1.5 uppercase tracking-wider cursor-pointer transition-colors ${
                    sortField === 'uploadedBy' ? 'text-cyan-300' : 'hover:text-white'
                  }`}
                >
                  <span>Enviado Por</span>
                  {renderSortIcon('uploadedBy')}
                </button>
              </th>
              <th className="px-3.5 py-3.5 font-bold whitespace-nowrap">
                <button
                  type="button"
                  onClick={() => onToggleSort('visualizacoes')}
                  className={`group/th inline-flex items-center gap-1.5 uppercase tracking-wider cursor-pointer transition-colors ${
                    sortField === 'visualizacoes' ? 'text-cyan-300' : 'hover:text-white'
                  }`}
                >
                  <span>Visualizações</span>
                  {renderSortIcon('visualizacoes')}
                </button>
              </th>
              <th className="px-3.5 py-3.5 font-bold whitespace-nowrap">
                <button
                  type="button"
                  onClick={() => onToggleSort('status')}
                  className={`group/th inline-flex items-center gap-1.5 uppercase tracking-wider cursor-pointer transition-colors ${
                    sortField === 'status' ? 'text-cyan-300' : 'hover:text-white'
                  }`}
                >
                  <span>Status</span>
                  {renderSortIcon('status')}
                </button>
              </th>
              <th className="pl-2 pr-4 py-3.5 font-bold text-right whitespace-nowrap">Ações</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/8 text-slate-200">
            {loadingList ? (
              <tr>
                <td colSpan={10} className="px-5 py-12 text-center text-slate-400">
                  <Loader2 className="w-6 h-6 text-cyan-400 animate-spin mx-auto mb-2" />
                  <span>Carregando holerites armazenados...</span>
                </td>
              </tr>
            ) : filteredHolerites.length === 0 ? (
              <tr>
                <td colSpan={10} className="px-5 py-12 text-center text-slate-400">
                  <div className="flex flex-col items-center justify-center gap-2.5">
                    <FileText className="w-8 h-8 text-slate-600" />
                    <p className="font-semibold text-sm text-slate-300">
                      {selectedMes !== null && compAtiva
                        ? `Nenhum holerite arquivado na competência ${compAtiva.codigo}`
                        : 'Nenhum holerite encontrado'}
                    </p>
                    <div className="flex flex-wrap items-center justify-center gap-2 mt-1">
                      {selectedMes !== null && holeritesListLength > 0 && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={onShowAllAcervo}
                          className="h-8 rounded-xl bg-white/5 border-white/15 text-xs text-cyan-300 cursor-pointer"
                        >
                          Mostrar Todo o Acervo ({holeritesListLength})
                        </Button>
                      )}
                      {compAtiva && compAtiva.faltantesCount > 0 && (
                        <Button
                          size="sm"
                          onClick={onOpenFaltantesTab}
                          className="h-8 rounded-xl bg-amber-500/20 border border-amber-500/35 text-xs text-amber-200 font-bold cursor-pointer"
                        >
                          Ver {compAtiva.faltantesCount} Colaboradores Elegíveis desta Competência
                        </Button>
                      )}
                    </div>
                  </div>
                </td>
              </tr>
            ) : (
              filteredHolerites.map((item) => {
                const isSelected = selectedIds.includes(item.id);
                const isCpfRevealed = Boolean(visibleCpfIds[item.id] && revealedCpfs[item.id]);
                const cpfExibido = isCpfRevealed ? revealedCpfs[item.id] : item.cpfMascarado;

                return (
                  <tr
                    key={item.id}
                    className={`hover:bg-white/[0.03] transition-colors ${
                      isSelected ? 'bg-indigo-500/[0.06]' : ''
                    }`}
                  >
                    <td className="pl-4 pr-2 py-3.5 text-center">
                      <button
                        type="button"
                        onClick={() => onToggleSelect(item.id)}
                        className="text-slate-400 hover:text-white cursor-pointer"
                      >
                        {isSelected ? (
                          <CheckSquare className="w-4 h-4 text-cyan-400" />
                        ) : (
                          <Square className="w-4 h-4" />
                        )}
                      </button>
                    </td>

                    <td className="px-3.5 py-3.5">
                      <div className="flex items-center gap-2.5">
                        <FileText className="w-4 h-4 text-cyan-400 shrink-0" />
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-bold text-white">{item.colaborador}</span>
                            {item.registroGestor != null && (
                              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md text-[10px] font-mono font-bold bg-indigo-500/15 text-indigo-300 border border-indigo-500/25">
                                <Hash className="w-2.5 h-2.5" />
                                {item.registroGestor}
                              </span>
                            )}
                          </div>
                          {item.setor && <span className="text-[11px] text-slate-400">{item.setor}</span>}
                        </div>
                      </div>
                    </td>

                    <td className="px-3.5 py-3.5 font-mono text-xs whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <span className={isCpfRevealed ? 'text-white font-bold' : 'text-slate-300'}>
                          {cpfExibido}
                        </span>

                        {canRevealCpf && item.temCpfCadastrado && (
                          <button
                            type="button"
                            onClick={() => onToggleRowCpf(item)}
                            disabled={revealingCpfId === item.id}
                            className="p-1 rounded-md text-cyan-400 hover:text-cyan-300 hover:bg-white/8 transition-colors cursor-pointer"
                            title={isCpfRevealed ? 'Ocultar CPF' : 'Ver CPF completo (auditado LGPD)'}
                          >
                            {revealingCpfId === item.id ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : isCpfRevealed ? (
                              <EyeOff className="w-3.5 h-3.5" />
                            ) : (
                              <Eye className="w-3.5 h-3.5" />
                            )}
                          </button>
                        )}

                        {isCpfRevealed && revealedCpfs[item.id] && (
                          <button
                            type="button"
                            onClick={() => onCopyCpf(revealedCpfs[item.id], item.id, true)}
                            className="p-1 rounded-md text-emerald-400 hover:text-emerald-300 hover:bg-white/8 transition-colors cursor-pointer"
                            title="Copiar 11 dígitos do CPF"
                          >
                            {copiedId === item.id ? (
                              <Check className="w-3.5 h-3.5" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>
                        )}
                      </div>
                    </td>

                    <td className="px-3.5 py-3.5 font-mono text-xs text-cyan-300 font-bold whitespace-nowrap">
                      {item.mesAno}
                    </td>

                    <td className="px-3.5 py-3.5 whitespace-nowrap">
                      {item.entregueNoPrazoClt ? (
                        <div className="space-y-0.5">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                            <CheckCircle2 className="w-3 h-3" />
                            NO PRAZO CLT
                          </span>
                          <div className="text-[10px] font-mono text-slate-400">
                            Limite: {item.prazoLegalCltBr}
                          </div>
                        </div>
                      ) : (
                        <div className="space-y-0.5">
                          <span
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-amber-500/15 text-amber-300 border border-amber-500/30"
                            title={item.justificativaAtraso || undefined}
                          >
                            <Clock className="w-3 h-3" />
                            +{item.diasAtrasoClt}d APÓS PRAZO
                          </span>
                          <div className="text-[10px] font-mono text-slate-400">
                            Limite: {item.prazoLegalCltBr}
                          </div>
                        </div>
                      )}
                    </td>

                    <td className="px-3.5 py-3.5 font-mono text-xs text-slate-400 whitespace-nowrap">
                      {item.dataUpload}
                    </td>
                    <td className="px-3.5 py-3.5 text-xs font-medium text-slate-300 whitespace-nowrap">
                      {item.uploadedBy}
                    </td>
                    <td className="px-3.5 py-3.5 whitespace-nowrap">
                      <div>
                        <span className="font-mono font-bold text-xs text-white">{item.acessosTitular}</span>
                        <span className="text-[11px] text-slate-400 ml-1">
                          {item.acessosTitular === 1 ? 'acesso' : 'acessos'}
                        </span>
                      </div>
                      {item.inspecoesRh > 0 && (
                        <div
                          className="text-[10px] font-mono text-slate-500"
                          title="Conferências técnicas do RH contabilizadas separadamente (não alteram o status do colaborador)"
                        >
                          +{item.inspecoesRh} conf. RH
                        </div>
                      )}
                    </td>
                    <td className="px-3.5 py-3.5 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border ${
                          item.status === 'Ciente'
                            ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                            : item.status === 'Visualizado'
                              ? 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30'
                              : 'bg-slate-500/15 text-slate-300 border-slate-500/30'
                        }`}
                        title={
                          item.cienciaConfirmadaEmBr
                            ? `Ciência confirmada em ${item.cienciaConfirmadaEmBr}`
                            : item.primeiraVisualizacaoBr
                              ? `1ª abertura pelo titular em ${item.primeiraVisualizacaoBr}`
                              : 'Aguardando acesso do colaborador titular'
                        }
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            item.status === 'Ciente'
                              ? 'bg-emerald-400'
                              : item.status === 'Visualizado'
                                ? 'bg-indigo-400'
                                : 'bg-slate-400'
                          }`}
                        />
                        {item.status}
                      </span>
                    </td>
                    <td className="pl-2 pr-4 py-3.5 text-right whitespace-nowrap">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => onViewPdf(item)}
                          title="Visualizar PDF Oficial Armazenado (Conferência RH)"
                          className="p-1.5 text-slate-400 hover:text-cyan-400 hover:bg-white/8 rounded-lg transition-colors cursor-pointer"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onEmitirComprovante(item)}
                          title="Emitir Comprovante Individual de Entrega e Ciência (A4 / Auditoria)"
                          className="p-1.5 text-slate-400 hover:text-emerald-400 hover:bg-white/8 rounded-lg transition-colors cursor-pointer"
                        >
                          <FileCheck2 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onAbrirLogs(item)}
                          title="Ver Logs Reais de Acesso e Ciência (LGPD)"
                          className="p-1.5 text-slate-400 hover:text-indigo-400 hover:bg-white/8 rounded-lg transition-colors cursor-pointer"
                        >
                          <ScrollText className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onTriggerReplace(item)}
                          title={`Substituir PDF (${item.arquivoNome})`}
                          className="p-1.5 text-slate-400 hover:text-amber-400 hover:bg-white/8 rounded-lg transition-colors cursor-pointer"
                        >
                          <RefreshCw
                            className={`w-4 h-4 ${uploading && replacingItemId === item.id ? 'animate-spin' : ''}`}
                          />
                        </button>
                        <button
                          type="button"
                          onClick={() => onTriggerDelete(item)}
                          title="Excluir Holerite (Auditoria WORM)"
                          className="p-1.5 text-slate-400 hover:text-rose-400 hover:bg-white/8 rounded-lg transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
