'use client';

import React from 'react';
import {
  Check,
  Copy,
  Eye,
  EyeOff,
  Loader2,
  Printer,
  ScrollText,
  Search,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { SecurePDFViewer } from '@/components/comunicados/SecurePDFViewer';
import type {
  ColaboradorCpfResumoHolerite,
  HoleriteArmazenadoRHItem,
  HoleriteLogEntry,
} from '@/app/actions/holerites';
import type {
  ColaboradorFaltanteHolerite,
  ResumoCompetenciaHolerite,
} from '@/lib/holerites/holerites-governance-repository';

const OPCOES_MOTIVO_DISPENSA = [
  { value: 'AFASTAMENTO_INSS', label: 'Afastamento Previdenciário (INSS)' },
  { value: 'FERIAS_MES_ANTERIOR', label: 'Férias Pagas Integralmente no Mês Anterior' },
  { value: 'LICENCA_SEM_VENCIMENTO', label: 'Licença sem Vencimentos' },
  { value: 'CONTRATO_SUSPENSO', label: 'Suspensão Temporária de Contrato' },
  { value: 'OUTRO_LEGAL', label: 'Outra Hipótese Legal / Administrativa' },
];

export interface HoleriteModaisSecundariosProps {
  dispensaModalColab: ColaboradorFaltanteHolerite | null;
  compAtiva: ResumoCompetenciaHolerite | null;
  dispensaMotivo: string;
  dispensaDescricao: string;
  salvandoDispensa: boolean;
  onChangeDispensaMotivo: (value: string) => void;
  onChangeDispensaDescricao: (value: string) => void;
  onCloseDispensaModal: () => void;
  onSalvarDispensaLegal: () => void;

  viewPdfItem: HoleriteArmazenadoRHItem | null;
  onClosePdfViewer: () => void;

  viewLogsItem: HoleriteArmazenadoRHItem | null;
  logsLoading: boolean;
  logsEntries: HoleriteLogEntry[];
  onCloseLogsModal: () => void;
  onEmitirComprovante: (item: HoleriteArmazenadoRHItem) => void;

  cpfDirectoryOpen: boolean;
  cpfDirectorySearch: string;
  cpfDirectoryLoading: boolean;
  cpfDirectoryList: ColaboradorCpfResumoHolerite[];
  filteredDirectory: ColaboradorCpfResumoHolerite[];
  dirRevealingAll: boolean;
  dirVisibleCpfKeys: Record<string, boolean>;
  dirRevealedCpfs: Record<string, string>;
  dirRevealingKey: string | null;
  copiedId: string | null;
  getDirKey: (c: ColaboradorCpfResumoHolerite, idx: number) => string;
  onCloseCpfDirectory: () => void;
  onChangeCpfDirectorySearch: (value: string) => void;
  onToggleAllDirCpfs: () => void;
  onToggleDirCpf: (c: ColaboradorCpfResumoHolerite, key: string) => void;
  onCopyCpf: (cpf: string, key: string, onlyDigits: boolean) => void;
}

export function HoleriteModaisSecundarios({
  dispensaModalColab,
  compAtiva,
  dispensaMotivo,
  dispensaDescricao,
  salvandoDispensa,
  onChangeDispensaMotivo,
  onChangeDispensaDescricao,
  onCloseDispensaModal,
  onSalvarDispensaLegal,
  viewPdfItem,
  onClosePdfViewer,
  viewLogsItem,
  logsLoading,
  logsEntries,
  onCloseLogsModal,
  onEmitirComprovante,
  cpfDirectoryOpen,
  cpfDirectorySearch,
  cpfDirectoryLoading,
  cpfDirectoryList,
  filteredDirectory,
  dirRevealingAll,
  dirVisibleCpfKeys,
  dirRevealedCpfs,
  dirRevealingKey,
  copiedId,
  getDirKey,
  onCloseCpfDirectory,
  onChangeCpfDirectorySearch,
  onToggleAllDirCpfs,
  onToggleDirCpf,
  onCopyCpf,
}: HoleriteModaisSecundariosProps) {
  return (
    <>
      {dispensaModalColab && compAtiva && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4 animate-in fade-in"
          onClick={onCloseDispensaModal}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-[24px] border border-white/15 bg-[#0B1020] shadow-2xl text-white overflow-hidden"
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-white/10 bg-[#0E1528]">
              <div>
                <h3 className="text-sm font-bold text-white">Justificar Ausência Legal de Holerite</h3>
                <p className="text-xs text-slate-400">
                  {dispensaModalColab.nome} • Competência {compAtiva.codigo}
                </p>
              </div>
              <button
                type="button"
                onClick={onCloseDispensaModal}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4 bg-[#080D1A]">
              <div>
                <label className="text-xs font-semibold text-slate-300 block mb-1.5">
                  Motivo Legal / Trabalhista *
                </label>
                <select
                  value={dispensaMotivo}
                  onChange={(e) => onChangeDispensaMotivo(e.target.value)}
                  className="w-full h-10 bg-[#0B1020] border border-white/15 rounded-xl px-3 text-xs font-semibold text-white"
                >
                  {OPCOES_MOTIVO_DISPENSA.map((op) => (
                    <option key={op.value} value={op.value}>
                      {op.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-300 block mb-1.5">
                  Complemento / Observação para Auditoria (opcional)
                </label>
                <Input
                  value={dispensaDescricao}
                  onChange={(e) => onChangeDispensaDescricao(e.target.value)}
                  placeholder="Ex: Afastamento previdenciário a partir de 05/10/2026..."
                  className="bg-[#0B1020] border-white/15 text-xs text-white rounded-xl"
                />
              </div>

              <p className="text-[11px] text-slate-400 leading-relaxed">
                O colaborador será contabilizado como ausência legal justificada nesta competência, com registro nominal na trilha WORM para eventual conferência da Corregedoria.
              </p>
            </div>

            <div className="px-6 py-3.5 bg-[#0E1528] border-t border-white/10 flex justify-end gap-2">
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={onCloseDispensaModal}
                className="text-xs text-slate-400 hover:text-white rounded-xl"
              >
                Cancelar
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={salvandoDispensa}
                onClick={onSalvarDispensaLegal}
                className="bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold rounded-xl cursor-pointer"
              >
                {salvandoDispensa ? 'Registrando...' : 'Salvar Justificativa (WORM)'}
              </Button>
            </div>
          </div>
        </div>
      )}

      {viewPdfItem && (
        <SecurePDFViewer
          documentTitle={`Holerite ${viewPdfItem.mesAno} — ${viewPdfItem.colaborador}`}
          documentType="holerite"
          documentId={viewPdfItem.id}
          fileUrl={`/api/holerites/${viewPdfItem.id}/download`}
          userName={viewPdfItem.colaborador}
          allowDownload={true}
          onClose={onClosePdfViewer}
        />
      )}

      {viewLogsItem && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-4"
          onClick={onCloseLogsModal}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-xl bg-[#0B1020] border border-white/15 rounded-[24px] flex flex-col shadow-2xl overflow-hidden text-white"
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-white/10 bg-[#0E1528]">
              <div className="flex items-center gap-2.5">
                <ScrollText className="w-5 h-5 text-indigo-400" />
                <div>
                  <h3 className="text-sm font-bold text-white">Logs Reais de Acesso e Custódia (LGPD)</h3>
                  <p className="text-xs text-slate-400">
                    {viewLogsItem.colaborador} • Competência {viewLogsItem.mesAno} • Limite CLT:{' '}
                    {viewLogsItem.prazoLegalCltBr}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onCloseLogsModal}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 bg-[#080D1A] space-y-3 max-h-[360px] overflow-y-auto">
              {logsLoading ? (
                <div className="py-8 text-center text-xs text-slate-400">
                  <Loader2 className="w-5 h-5 text-cyan-400 animate-spin mx-auto mb-2" />
                  Consultando trilha de auditoria...
                </div>
              ) : logsEntries.length === 0 ? (
                <div className="p-4 rounded-xl border border-white/8 bg-white/[0.02] text-xs text-slate-400 text-center">
                  Nenhuma visualização ou download registrado até o momento para este documento.
                </div>
              ) : (
                logsEntries.map((lg) => (
                  <div
                    key={lg.id}
                    className="p-3.5 bg-white/[0.03] rounded-xl border border-white/8 space-y-1 text-xs"
                  >
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-bold text-cyan-300">{lg.tipo}</span>
                      <span className="font-mono text-slate-400">{lg.dataHora}</span>
                    </div>
                    <p className="text-slate-300">
                      Usuário: <strong>{lg.operador}</strong> • IP: {lg.ip}
                    </p>
                  </div>
                ))
              )}

              <div className="p-3 bg-white/[0.02] rounded-xl border border-white/8 text-[11px] font-mono text-slate-400 break-all space-y-1">
                <div>Hash PDF SHA-256: {viewLogsItem.hash}</div>
                {viewLogsItem.cienciaComprovanteHash && (
                  <div className="text-emerald-400">
                    Protocolo Ciência SHA-256: {viewLogsItem.cienciaComprovanteHash}
                  </div>
                )}
              </div>
            </div>

            <div className="px-6 py-3 bg-[#0E1528] flex items-center justify-between gap-2">
              <Button
                size="sm"
                onClick={() => onEmitirComprovante(viewLogsItem)}
                className="bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold rounded-xl gap-1.5 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Comprovante Individual (A4)</span>
              </Button>
              <Button
                size="sm"
                onClick={onCloseLogsModal}
                className="bg-white/10 hover:bg-white/20 text-xs rounded-xl cursor-pointer"
              >
                Fechar
              </Button>
            </div>
          </div>
        </div>
      )}

      {cpfDirectoryOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4 animate-in fade-in duration-200"
          onClick={onCloseCpfDirectory}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-2xl max-h-[88vh] flex flex-col rounded-[24px] border border-white/15 bg-[#0B1020] shadow-2xl text-white overflow-hidden"
          >
            <div className="flex items-center justify-between gap-3 px-6 py-4 border-b border-white/10 bg-[#0E1528]">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-cyan-500/15 border border-cyan-500/30 text-cyan-400 flex items-center justify-center shrink-0">
                  <Users className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm sm:text-base font-bold text-white">
                    Consulta de CPFs · Cadastro Oficial (GESTOR)
                  </h3>
                  <p className="text-xs text-slate-400">
                    Visualize e copie os 11 dígitos exatos para nomear os arquivos{' '}
                    <code className="text-cyan-300 font-mono">CPF_MM-AAAA.pdf</code>
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onCloseCpfDirectory}
                className="p-1.5 rounded-xl text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 border-b border-white/10 bg-[#0B1020] flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <Input
                  value={cpfDirectorySearch}
                  onChange={(e) => onChangeCpfDirectorySearch(e.target.value)}
                  placeholder="Buscar por nome ou nº de registro..."
                  className="pl-9 h-9 bg-[#080D1A] border-white/15 text-xs text-white rounded-xl"
                />
              </div>

              <Button
                type="button"
                size="sm"
                onClick={onToggleAllDirCpfs}
                disabled={dirRevealingAll || filteredDirectory.length === 0}
                className="h-9 px-3.5 rounded-xl bg-cyan-600/20 border border-cyan-500/35 hover:bg-cyan-600/30 text-cyan-200 text-xs font-bold gap-1.5 cursor-pointer"
              >
                {dirRevealingAll ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Eye className="w-3.5 h-3.5" />
                )}
                <span>Ver / Ocultar Todos</span>
              </Button>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-white/8 bg-[#080D1A]">
              {cpfDirectoryLoading ? (
                <div className="py-12 text-center text-xs text-slate-400">
                  <Loader2 className="w-6 h-6 text-cyan-400 animate-spin mx-auto mb-2" />
                  Consultando cadastro sincronizado do GESTOR...
                </div>
              ) : filteredDirectory.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-400">
                  Nenhum colaborador encontrado para esta busca.
                </div>
              ) : (
                filteredDirectory.map((c) => {
                  const origIdx = cpfDirectoryList.indexOf(c);
                  const key = getDirKey(c, origIdx);
                  const isRev = Boolean(dirVisibleCpfKeys[key] && dirRevealedCpfs[key]);
                  const displayCpf = isRev ? dirRevealedCpfs[key] : c.cpfMascarado || 'Sem CPF';

                  return (
                    <div
                      key={key}
                      className="flex items-center justify-between gap-3 px-5 py-3 hover:bg-white/[0.03]"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold text-white truncate">{c.nome}</span>
                          {c.registroGestor != null && (
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-indigo-500/15 text-indigo-300 border border-indigo-500/25">
                              #{c.registroGestor}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0 font-mono text-xs">
                        <span className={isRev ? 'text-white font-bold' : 'text-slate-400'}>
                          {displayCpf}
                        </span>

                        {c.temCpfCadastrado && (
                          <button
                            type="button"
                            onClick={() => onToggleDirCpf(c, key)}
                            disabled={dirRevealingKey === key}
                            className="p-1.5 rounded-lg text-cyan-400 hover:text-cyan-300 hover:bg-white/8 transition-colors cursor-pointer"
                            title={isRev ? 'Ocultar CPF' : 'Ver CPF completo (auditado LGPD)'}
                          >
                            {dirRevealingKey === key ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : isRev ? (
                              <EyeOff className="w-3.5 h-3.5" />
                            ) : (
                              <Eye className="w-3.5 h-3.5" />
                            )}
                          </button>
                        )}

                        {isRev && dirRevealedCpfs[key] && (
                          <button
                            type="button"
                            onClick={() => onCopyCpf(dirRevealedCpfs[key], key, true)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-[11px] font-sans font-semibold text-emerald-300 hover:bg-emerald-500/25 cursor-pointer"
                            title="Copiar 11 dígitos sem pontuação para nomear o PDF"
                          >
                            {copiedId === key ? (
                              <Check className="w-3 h-3" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                            <span>Copiar</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <div className="px-6 py-3 border-t border-white/10 bg-[#0E1528] flex items-center justify-between text-[11px] text-slate-400">
              <span className="flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-emerald-400" />
                Toda revelação de CPF é registrada na trilha LGPD (Prov. 213/2026)
              </span>
              <Button
                type="button"
                size="sm"
                onClick={onCloseCpfDirectory}
                className="h-8 px-3.5 rounded-xl bg-white/10 hover:bg-white/15 text-white text-xs cursor-pointer"
              >
                Fechar
              </Button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
