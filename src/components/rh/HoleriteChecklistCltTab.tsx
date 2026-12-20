'use client';

import React from 'react';
import {
  AlertTriangle,
  Check,
  Loader2,
  Lock,
  Scale,
  ShieldCheck,
  Unlock,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import type { ResumoCompetenciaHolerite } from '@/lib/holerites/holerites-governance-repository';

export interface HoleriteChecklistCltTabProps {
  compAtiva: ResumoCompetenciaHolerite;
  checklistConcluidosCount: number;
  canManageGovernance: boolean;
  reabrindo: boolean;
  homologando: boolean;
  homologacaoObs: string;
  onChangeHomologacaoObs: (value: string) => void;
  onOpenFaltantesTab: () => void;
  onOpenDossie: () => void;
  onReabrirCompetencia: () => void;
  onHomologarCompetencia: () => void;
}

export function HoleriteChecklistCltTab({
  compAtiva,
  checklistConcluidosCount,
  canManageGovernance,
  reabrindo,
  homologando,
  homologacaoObs,
  onChangeHomologacaoObs,
  onOpenFaltantesTab,
  onOpenDossie,
  onReabrirCompetencia,
  onHomologarCompetencia,
}: HoleriteChecklistCltTabProps) {
  return (
    <div className="p-5 sm:p-6 space-y-5">
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 rounded-2xl border border-white/10 bg-[#080D1A] p-4 space-y-2">
          <div className="flex items-center gap-2 flex-wrap">
            <Scale className="w-4 h-4 text-cyan-400" />
            <h3 className="text-sm font-bold text-white">
              Validação de Tempestividade Trabalhista · {compAtiva.titulo}
            </h3>
          </div>
          <p className="text-xs text-slate-300 leading-relaxed">
            <strong>Fundamento Legal:</strong> {compAtiva.prazoClt.fundamentoLegal}. A data máxima legal para pagamento e disponibilização dos recibos salariais desta competência é{' '}
            <strong className="text-cyan-300 font-mono">{compAtiva.prazoClt.dataLimiteBr}</strong>{' '}
            (considerados os feriados oficiais nacionais, do Estado de SP e do Município de São Paulo).
          </p>
          {compAtiva.prazoClt.caiNoSabado && compAtiva.prazoClt.sextaBancariaRecomendadaBr && (
            <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/25 text-amber-200 text-xs flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
              <span>
                <strong>Alerta Preventivo Bancário:</strong> O 5º dia útil recai no sábado ({compAtiva.prazoClt.dataLimiteBr}). Para liquidação bancária sem atraso (Súmula 381 TST), recomenda-se concluir o envio até sexta-feira,{' '}
                <strong>{compAtiva.prazoClt.sextaBancariaRecomendadaBr}</strong>.
              </span>
            </div>
          )}
        </div>

        <div
          className={`rounded-2xl border p-4 flex flex-col justify-between gap-3 ${
            compAtiva.homologada
              ? 'bg-emerald-500/10 border-emerald-500/30'
              : 'bg-[#080D1A] border-white/10'
          }`}
        >
          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-mono uppercase font-bold text-slate-400">
                Status de Fechamento
              </span>
              {compAtiva.homologada ? (
                <Lock className="w-4 h-4 text-emerald-400" />
              ) : (
                <Unlock className="w-4 h-4 text-slate-400" />
              )}
            </div>
            <div className="text-lg font-black text-white">
              {compAtiva.homologada ? 'Competência Homologada' : 'Competência Aberta'}
            </div>
            <p className="text-xs text-slate-400">
              {compAtiva.homologada
                ? `Encerrada por ${compAtiva.homologadoPorNome} em ${compAtiva.homologadoEmBr}`
                : `${checklistConcluidosCount} de 5 requisitos concluídos`}
            </p>
          </div>

          {compAtiva.homologada && compAtiva.manifestHashSha256 && (
            <div className="p-2 rounded-xl bg-black/30 border border-emerald-500/25 font-mono text-[10px] text-emerald-300 break-all">
              Manifesto SHA-256: {compAtiva.manifestHashSha256}
            </div>
          )}
        </div>
      </div>

      <div className="space-y-2.5">
        {compAtiva.checklist.map((item) => (
          <div
            key={item.id}
            className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-2xl border transition-all ${
              item.concluido
                ? 'bg-emerald-500/[0.06] border-emerald-500/25'
                : item.severidade === 'alerta'
                  ? 'bg-amber-500/[0.07] border-amber-500/30'
                  : 'bg-[#080D1A] border-white/10'
            }`}
          >
            <div className="flex items-start gap-3 min-w-0">
              <div
                className={`w-7 h-7 rounded-xl flex items-center justify-center shrink-0 mt-0.5 border font-mono text-xs font-bold ${
                  item.concluido
                    ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300'
                    : item.severidade === 'alerta'
                      ? 'bg-amber-500/20 border-amber-500/40 text-amber-300'
                      : 'bg-white/5 border-white/15 text-slate-400'
                }`}
              >
                {item.concluido ? <Check className="w-4 h-4" /> : item.ordem}
              </div>
              <div className="min-w-0">
                <div className="text-sm font-bold text-white">{item.titulo}</div>
                <p className="text-xs text-slate-400 mt-0.5">{item.descricao}</p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
              {item.id === 'cobertura_envio' && compAtiva.faltantesCount > 0 && (
                <button
                  type="button"
                  onClick={onOpenFaltantesTab}
                  className="px-2.5 py-1 rounded-lg bg-amber-500/20 border border-amber-500/35 text-[11px] font-bold text-amber-200 hover:bg-amber-500/30 cursor-pointer"
                >
                  Ver {compAtiva.faltantesCount} faltante(s)
                </button>
              )}
              <span
                className={`px-2.5 py-1 rounded-full text-[11px] font-mono font-bold border ${
                  item.concluido
                    ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                    : item.severidade === 'alerta'
                      ? 'bg-amber-500/15 border-amber-500/30 text-amber-300'
                      : 'bg-white/5 border-white/10 text-slate-300'
                }`}
              >
                {item.statusTexto}
              </span>
            </div>
          </div>
        ))}
      </div>

      {canManageGovernance && (
        <div className="p-4 rounded-2xl border border-white/12 bg-[#080D1A] flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          {compAtiva.homologada ? (
            <>
              <div className="text-xs text-slate-300">
                Esta competência encontra-se formalmente homologada com ata criptográfica na trilha WORM. Caso precise incluir holerite complementar, reabra a competência.
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <Button
                  type="button"
                  size="sm"
                  onClick={onOpenDossie}
                  className="h-9 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold gap-1.5 cursor-pointer"
                >
                  <Scale className="w-3.5 h-3.5" />
                  <span>Emitir Certidão Corregedoria</span>
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={reabrindo}
                  onClick={onReabrirCompetencia}
                  className="h-9 rounded-xl border-white/15 bg-white/5 hover:bg-white/10 text-slate-200 text-xs cursor-pointer"
                >
                  {reabrindo ? 'Reabrindo...' : 'Reabrir Competência'}
                </Button>
              </div>
            </>
          ) : (
            <>
              <div className="flex-1 space-y-1.5">
                <label className="text-xs font-bold text-white block">
                  Observações de Fechamento da Competência {compAtiva.codigo} (opcional)
                </label>
                <Input
                  value={homologacaoObs}
                  onChange={(e) => onChangeHomologacaoObs(e.target.value)}
                  placeholder="Ex: Folha mensal conferida pelo DP e arquivada integralmente dentro do 5º dia útil CLT..."
                  className="h-9 bg-[#0B1020] border-white/15 text-xs text-white rounded-xl"
                />
              </div>
              <Button
                type="button"
                onClick={onHomologarCompetencia}
                disabled={
                  homologando || (compAtiva.arquivadosCount === 0 && compAtiva.dispensadosCount === 0)
                }
                className="h-10 px-5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold gap-2 shadow-sm cursor-pointer shrink-0"
              >
                {homologando ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Gerando Manifesto SHA-256...</span>
                  </>
                ) : (
                  <>
                    <ShieldCheck className="w-4 h-4" />
                    <span>Homologar Competência {compAtiva.codigo} (WORM)</span>
                  </>
                )}
              </Button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
