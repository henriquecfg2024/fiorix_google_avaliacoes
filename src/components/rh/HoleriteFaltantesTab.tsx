'use client';

import React from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  Hash,
  Loader2,
  Palmtree,
  UploadCloud,
} from 'lucide-react';
import type {
  ColaboradorFaltanteHolerite,
  ResumoCompetenciaHolerite,
} from '@/lib/holerites/holerites-governance-repository';

export interface HoleriteFaltantesTabProps {
  compAtiva: ResumoCompetenciaHolerite;
  filteredFaltantes: ColaboradorFaltanteHolerite[];
  faltantesVisibleCpfs: Record<string, boolean>;
  faltantesRevealedCpfs: Record<string, string>;
  faltantesRevealingKey: string | null;
  copyingFilenameKey: string | null;
  copiedId: string | null;
  canRevealCpf: boolean;
  canManageGovernance: boolean;
  uploading: boolean;
  faltanteUploadAlvoKey: string | null;
  onToggleFaltanteCpf: (f: ColaboradorFaltanteHolerite) => void;
  onCopyExpectedPdfFilename: (f: ColaboradorFaltanteHolerite) => void;
  onTriggerUploadFaltante: (f: ColaboradorFaltanteHolerite) => void;
  onOpenDispensaModal: (f: ColaboradorFaltanteHolerite) => void;
  onRemoverDispensa: (id: string) => void;
}

export function HoleriteFaltantesTab({
  compAtiva,
  filteredFaltantes,
  faltantesVisibleCpfs,
  faltantesRevealedCpfs,
  faltantesRevealingKey,
  copyingFilenameKey,
  copiedId,
  canRevealCpf,
  canManageGovernance,
  uploading,
  faltanteUploadAlvoKey,
  onToggleFaltanteCpf,
  onCopyExpectedPdfFilename,
  onTriggerUploadFaltante,
  onOpenDispensaModal,
  onRemoverDispensa,
}: HoleriteFaltantesTabProps) {
  return (
    <div className="p-4 sm:p-5 space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 p-4 rounded-2xl border border-white/10 bg-[#080D1A]">
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-sm font-bold text-white">
              Conferência Nominal de Cobertura · {compAtiva.titulo}
            </span>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-cyan-500/15 text-cyan-300 border border-cyan-500/30">
              Prazo CLT: {compAtiva.prazoClt.dataLimiteBr}
            </span>
          </div>
          <p className="text-xs text-slate-400">
            Cruzamento automático entre a base ativa do GESTOR ({compAtiva.elegiveisCount} elegíveis admitidos até o fim da competência, já descontados desligados) e os PDFs custodiados ({compAtiva.arquivadosCount} enviados
            {compAtiva.dispensadosCount > 0
              ? ` + ${compAtiva.dispensadosCount} ausência(s) legal(is) justificada(s)`
              : ''}
            ).
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span
            className={`px-3 py-1.5 rounded-xl font-mono text-xs font-bold border ${
              compAtiva.faltantesCount === 0
                ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                : 'bg-amber-500/15 border-amber-500/30 text-amber-200'
            }`}
          >
            {compAtiva.faltantesCount === 0
              ? '0 Faltantes (100% Coberto)'
              : `${compAtiva.faltantesCount} Faltante(s)`}
          </span>
        </div>
      </div>

      {compAtiva.faltantesCount === 0 ? (
        <div className="p-10 rounded-2xl border border-emerald-500/25 bg-emerald-500/5 text-center space-y-2">
          <CheckCircle2 className="w-10 h-10 text-emerald-400 mx-auto" />
          <h3 className="text-base font-bold text-white">
            Todos os colaboradores elegíveis foram atendidos em {compAtiva.codigo}!
          </h3>
          <p className="text-xs text-slate-400 max-w-md mx-auto">
            Não há nenhum holerite pendente nesta competência. Você já pode acessar a aba{' '}
            <strong className="text-emerald-300">Checklist CLT &amp; Homologação</strong> para encerrar formalmente a folha.
          </p>
        </div>
      ) : (
        <div className="border border-white/10 rounded-2xl overflow-x-auto bg-[#080D1A]">
          <table className="w-full text-left text-xs min-w-[900px]">
            <thead className="bg-[#0E1528] text-slate-400 uppercase font-mono text-[11px] border-b border-white/10">
              <tr>
                <th className="px-4 py-3.5 font-bold">Colaborador sem Holerite</th>
                <th className="px-3.5 py-3.5 font-bold">Setor / Admissão</th>
                <th className="px-3.5 py-3.5 font-bold">CPF (LGPD)</th>
                <th className="px-3.5 py-3.5 font-bold">Nomenclatura Esperada do PDF</th>
                <th className="px-4 py-3.5 font-bold text-right">Ações Inteligentes RH</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/8 text-slate-200">
              {filteredFaltantes.map((f) => {
                const isRev = Boolean(
                  faltantesVisibleCpfs[f.chaveUnica] && faltantesRevealedCpfs[f.chaveUnica]
                );
                const cpfDisplay = isRev
                  ? faltantesRevealedCpfs[f.chaveUnica]
                  : f.cpfMascarado || 'Sem CPF';
                const digitsRev = (faltantesRevealedCpfs[f.chaveUnica] || '').replace(/\D/g, '');
                const sufixo =
                  compAtiva.mes === 13
                    ? `13-1-${compAtiva.ano}`
                    : compAtiva.mes === 14
                      ? `13-2-${compAtiva.ano}`
                      : `${String(compAtiva.mes).padStart(2, '0')}-${compAtiva.ano}`;
                const nomePdfExato =
                  isRev && digitsRev.length === 11
                    ? `${digitsRev}_${sufixo}.pdf`
                    : f.padraoArquivoSugerido;

                return (
                  <tr key={f.chaveUnica} className="hover:bg-white/[0.03]">
                    <td className="px-4 py-3.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-bold text-white">{f.nome}</span>
                        {f.registroGestor != null && (
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-indigo-500/15 text-indigo-300 border border-indigo-500/25">
                            <Hash className="w-2.5 h-2.5" />
                            {f.registroGestor}
                          </span>
                        )}
                        {f.emFeriasNoMes && (
                          <span
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-cyan-500/15 text-cyan-300 border border-cyan-500/30"
                            title="Colaborador possui programação de férias neste mês"
                          >
                            <Palmtree className="w-3 h-3" />
                            Em Férias no mês
                          </span>
                        )}
                      </div>
                      {f.cargo && <div className="text-[11px] text-slate-400">{f.cargo}</div>}
                    </td>

                    <td className="px-3.5 py-3.5 whitespace-nowrap">
                      <div className="font-medium text-slate-200">{f.setor}</div>
                      {f.dataAdmissaoBr && (
                        <div className="text-[11px] font-mono text-slate-400">Adm. {f.dataAdmissaoBr}</div>
                      )}
                    </td>

                    <td className="px-3.5 py-3.5 font-mono whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <span className={isRev ? 'text-white font-bold' : 'text-slate-400'}>
                          {cpfDisplay}
                        </span>
                        {canRevealCpf && f.temCpfCadastrado && (
                          <button
                            type="button"
                            onClick={() => onToggleFaltanteCpf(f)}
                            disabled={faltantesRevealingKey === f.chaveUnica}
                            className="p-1 rounded text-cyan-400 hover:text-cyan-300 hover:bg-white/8 cursor-pointer"
                            title={isRev ? 'Ocultar CPF' : 'Ver CPF completo (auditado LGPD)'}
                          >
                            {faltantesRevealingKey === f.chaveUnica ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : isRev ? (
                              <EyeOff className="w-3.5 h-3.5" />
                            ) : (
                              <Eye className="w-3.5 h-3.5" />
                            )}
                          </button>
                        )}
                      </div>
                    </td>

                    <td className="px-3.5 py-3.5 font-mono whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        <code className="px-2 py-1 rounded-lg bg-[#0B1020] border border-white/10 text-cyan-300 text-[11px]">
                          {nomePdfExato}
                        </code>
                        {canRevealCpf && f.temCpfCadastrado && (
                          <button
                            type="button"
                            onClick={() => onCopyExpectedPdfFilename(f)}
                            disabled={copyingFilenameKey === f.chaveUnica}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white/[0.04] hover:bg-white/[0.09] border border-white/10 text-[11px] font-sans font-semibold text-slate-200 cursor-pointer"
                            title="Copiar o nome exato do PDF com os 11 dígitos do CPF para renomear o arquivo"
                          >
                            {copyingFilenameKey === f.chaveUnica ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : copiedId === `fn_${f.chaveUnica}` ? (
                              <Check className="w-3 h-3 text-emerald-400" />
                            ) : (
                              <Copy className="w-3 h-3 text-cyan-400" />
                            )}
                            <span>Copiar Nome</span>
                          </button>
                        )}
                      </div>
                    </td>

                    <td className="px-4 py-3.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        {canManageGovernance && (
                          <>
                            <button
                              type="button"
                              onClick={() => onTriggerUploadFaltante(f)}
                              disabled={uploading}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-bold cursor-pointer"
                              title="Selecionar e enviar o PDF deste colaborador agora"
                            >
                              {uploading && faltanteUploadAlvoKey === f.chaveUnica ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <UploadCloud className="w-3.5 h-3.5" />
                              )}
                              <span>Enviar PDF</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => onOpenDispensaModal(f)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/12 text-slate-300 hover:text-white text-[11px] font-semibold cursor-pointer"
                              title="Registrar justificativa legal para ausência de holerite nesta competência"
                            >
                              <span>Justificar Ausência</span>
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {compAtiva.dispensas.length > 0 && (
        <div className="rounded-2xl border border-white/10 bg-[#080D1A] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-300">
              Ausências Legais Justificadas em {compAtiva.codigo} ({compAtiva.dispensas.length})
            </span>
            <span className="text-[11px] font-mono text-slate-400">Auditado WORM</span>
          </div>
          <div className="divide-y divide-white/8">
            {compAtiva.dispensas.map((d) => (
              <div
                key={d.id}
                className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
              >
                <div>
                  <span className="font-bold text-white">{d.colaboradorNome}</span>{' '}
                  <span className="px-2 py-0.5 rounded bg-indigo-500/15 text-indigo-300 border border-indigo-500/25 text-[10px] font-mono font-bold ml-1">
                    {d.motivoLabel}
                  </span>
                  {d.descricao && <span className="text-slate-400 ml-2">• {d.descricao}</span>}
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    Registrado por {d.registradoPorNome} em {d.criadoEmBr}
                  </div>
                </div>
                {canManageGovernance && (
                  <button
                    type="button"
                    onClick={() => onRemoverDispensa(d.id)}
                    className="text-rose-400 hover:text-rose-300 text-[11px] font-semibold cursor-pointer self-start sm:self-auto"
                  >
                    Remover justificativa
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
