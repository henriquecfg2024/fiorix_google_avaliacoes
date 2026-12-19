'use client';

import React from 'react';
import { Download, FileText } from 'lucide-react';
import { formatMetricOrMissing } from '@/lib/srvsql-performance/engine';
import type {
  AlertRuleLiveEvaluation,
  SrvsqlPerformanceDashboardSnapshot,
} from '@/lib/srvsql-performance/types';
import {
  ALERT_RULE_STATE_BADGE,
  getEffectiveRuleDisplayEvaluation,
  type AlertRuleDraft,
} from './shared';

export interface SrvsqlIncidentesTabProps {
  snapshot: SrvsqlPerformanceDashboardSnapshot;
  canManageConfig: boolean;
  liveDelaySeconds: number | null;
  alertRuleEvalById: Map<string, AlertRuleLiveEvaluation>;
  editingAlertRules: boolean;
  savingAlertRules: boolean;
  alertRulesFeedback: { kind: 'ok' | 'err'; text: string } | null;
  alertRuleDrafts: Record<string, AlertRuleDraft>;
  onExportSiplanMarkdown: () => void;
  onExportSiplanJson: () => void;
  onOpenSlownessModal: () => void;
  onStartEditingAlertRules: () => void;
  onCancelEditingAlertRules: () => void;
  onSaveAlertRules: () => void;
  onResetAlertRules: () => void;
  onUpdateAlertRuleDraft: (ruleId: string, patch: Partial<AlertRuleDraft>) => void;
}

export function SrvsqlIncidentesTab({
  snapshot,
  canManageConfig,
  liveDelaySeconds,
  alertRuleEvalById,
  editingAlertRules,
  savingAlertRules,
  alertRulesFeedback,
  alertRuleDrafts,
  onExportSiplanMarkdown,
  onExportSiplanJson,
  onOpenSlownessModal,
  onStartEditingAlertRules,
  onCancelEditingAlertRules,
  onSaveAlertRules,
  onResetAlertRules,
  onUpdateAlertRuleDraft,
}: SrvsqlIncidentesTabProps) {
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800/90 bg-[#0C111D] p-5">
        <div>
          <h2 className="text-base font-bold text-white">
            Exportação de Dossiê Técnico de Incidente para a SIPLAN
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Inclui período e fuso horário (America/Sao_Paulo), versão do SQL Server, cadeias de bloqueio, esperas, serviços simultâneos, hipóteses e limitações — sem credenciais nem dados pessoais.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onExportSiplanMarkdown}
            className="inline-flex items-center gap-2 rounded-lg border border-sky-500/35 bg-sky-500/15 hover:bg-sky-500/25 px-3.5 py-2 text-xs font-semibold text-sky-200 hover:text-white transition cursor-pointer"
          >
            <FileText className="h-4 w-4" />
            <span>Baixar Relatório (.MD)</span>
          </button>
          <button
            type="button"
            onClick={onExportSiplanJson}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-800 bg-[#090D17] hover:bg-[#111827] hover:border-slate-700 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:text-white transition cursor-pointer"
          >
            <Download className="h-4 w-4 text-slate-400" />
            <span>Exportar JSON Técnico</span>
          </button>
        </div>
      </div>

      {/* Relatos manuais de lentidão vinculados às métricas antes/depois */}
      <div className="rounded-xl border border-slate-800/90 bg-[#0C111D] p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-white">
            Registros de Lentidão Relatados pelos Usuários (Vinculados a Antes / Depois)
          </h3>
          <button
            type="button"
            onClick={onOpenSlownessModal}
            className="text-xs font-semibold text-sky-400 hover:text-sky-300 hover:underline cursor-pointer"
          >
            + Novo registro de lentidão
          </button>
        </div>

        <div className="space-y-3">
          {snapshot.userIncidents.map((inc) => (
            <div
              key={inc.id}
              className="rounded-lg border border-slate-800/80 bg-[#090D17] p-4 text-xs space-y-2"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold text-slate-100 text-sm">
                  {inc.affectedOperation} (Duração percebida:{' '}
                  <span className="font-mono tabular-nums">{inc.perceivedDurationSeconds}s</span>)
                </span>
                <span className="font-mono tabular-nums text-slate-400">
                  Relatado por {inc.reportedBy} em{' '}
                  {new Date(inc.occurredAt).toLocaleString('pt-BR', {
                    timeZone: 'America/Sao_Paulo',
                  })}
                </span>
              </div>
              <p className="text-slate-300">{inc.observation}</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 text-[11px] font-mono tabular-nums">
                <div className="rounded border border-slate-800/80 bg-[#0C111D] p-2.5 text-slate-300">
                  <strong className="text-sky-300">Métricas Antes:</strong> CPU{' '}
                  {formatMetricOrMissing(inc.beforeSnapshotSummary.cpuPercent, '%')} · RAM{' '}
                  {formatMetricOrMissing(inc.beforeSnapshotSummary.memoryUsedPercent, '%')} · Escrita{' '}
                  {formatMetricOrMissing(inc.beforeSnapshotSummary.diskWriteLatencyMs, ' ms')} ·
                  Bloqueadas: {formatMetricOrMissing(inc.beforeSnapshotSummary.blockedSessionsCount)}
                </div>
                <div className="rounded border border-slate-800/80 bg-[#0C111D] p-2.5 text-slate-300">
                  <strong className="text-amber-300">Métricas Durante/Depois:</strong> CPU{' '}
                  {formatMetricOrMissing(inc.afterSnapshotSummary.cpuPercent, '%')} · RAM{' '}
                  {formatMetricOrMissing(inc.afterSnapshotSummary.memoryUsedPercent, '%')} · Escrita{' '}
                  {formatMetricOrMissing(inc.afterSnapshotSummary.diskWriteLatencyMs, ' ms')} ·
                  Bloqueadas: {formatMetricOrMissing(inc.afterSnapshotSummary.blockedSessionsCount)}{' '}
                  (Sessão raiz: {inc.afterSnapshotSummary.rootBlockerSessionId ?? '—'} · Espera:{' '}
                  {inc.afterSnapshotSummary.topWaitType || '—'})
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Regras de Alerta com Histerese e Duração Mínima */}
      <div className="rounded-xl border border-slate-800/90 bg-[#0C111D] p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-white">
              Limites de Alerta Configuráveis (Com Duração Mínima, Histerese de Recuperação e Agrupamento)
            </h3>
            <p className="text-[11px] text-slate-400">
              Avaliação contínua do SRVSQL na janela {snapshot.activeWindow} com linha de base real observada.
            </p>
          </div>
          {canManageConfig && (
            <div className="flex flex-wrap items-center gap-2">
              {!editingAlertRules ? (
                <>
                  <button
                    type="button"
                    onClick={onStartEditingAlertRules}
                    disabled={savingAlertRules}
                    className="rounded-lg border border-sky-500/35 bg-sky-500/15 px-3 py-1.5 text-xs font-medium text-sky-200 hover:bg-sky-500/25 disabled:opacity-50 cursor-pointer transition"
                  >
                    Editar limites
                  </button>
                  <button
                    type="button"
                    onClick={onResetAlertRules}
                    disabled={savingAlertRules}
                    className="rounded-lg border border-slate-800 bg-[#090D17] px-3 py-1.5 text-xs font-medium text-slate-300 hover:bg-[#111827] disabled:opacity-50 cursor-pointer transition"
                  >
                    Restaurar padrão
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={onSaveAlertRules}
                    disabled={savingAlertRules}
                    className="rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/25 disabled:opacity-50 cursor-pointer transition"
                  >
                    {savingAlertRules ? 'Salvando...' : 'Salvar alterações'}
                  </button>
                  <button
                    type="button"
                    onClick={onCancelEditingAlertRules}
                    disabled={savingAlertRules}
                    className="rounded-lg border border-slate-800 bg-[#090D17] px-3 py-1.5 text-xs font-medium text-slate-300 hover:bg-[#111827] disabled:opacity-50 cursor-pointer transition"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={onResetAlertRules}
                    disabled={savingAlertRules}
                    className="rounded-lg border border-slate-800 bg-[#090D17] px-3 py-1.5 text-xs font-medium text-slate-300 hover:bg-[#111827] disabled:opacity-50 cursor-pointer transition"
                  >
                    Restaurar padrão
                  </button>
                </>
              )}
            </div>
          )}
        </div>

        {alertRulesFeedback && (
          <div
            className={`rounded-lg border px-3 py-2 text-xs ${
              alertRulesFeedback.kind === 'ok'
                ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-200'
                : 'border-rose-500/35 bg-rose-500/10 text-rose-200'
            }`}
          >
            {alertRulesFeedback.text}
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 bg-[#0C111D] z-10">
              <tr className="border-b border-slate-800 text-[10px] uppercase tracking-wider text-slate-400">
                <th className="py-2 pr-3 font-semibold">Regra</th>
                <th className="py-2 px-3 font-semibold">Valor Atual (SRVSQL)</th>
                <th className="py-2 px-3 font-semibold">Atenção</th>
                <th className="py-2 px-3 font-semibold">Crítico</th>
                <th className="py-2 px-3 font-semibold">Recuperação (Histerese)</th>
                <th className="py-2 px-3 font-semibold">Duração Mínima</th>
                <th className="py-2 pl-3 font-semibold">Linha de Base Real ({snapshot.activeWindow})</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {snapshot.alertRules.map((rule) => {
                const effEval = getEffectiveRuleDisplayEvaluation(
                  rule,
                  alertRuleEvalById.get(rule.id),
                  liveDelaySeconds,
                );
                const stateBadge = ALERT_RULE_STATE_BADGE[effEval.liveState];
                const isInverted = rule.metricKey === 'VOLUME_FREE_SPACE_PERCENT';
                const draft = alertRuleDrafts[rule.id];
                return (
                  <tr
                    key={rule.id}
                    className={`hover:bg-[#111827]/45 transition-colors ${
                      !rule.enabled && !editingAlertRules ? 'opacity-60' : ''
                    }`}
                  >
                    <td className="py-2.5 pr-3 align-top">
                      <div className="font-medium text-slate-200">{rule.label}</div>
                      <div className="mt-0.5 text-[11px] text-slate-500">
                        {isInverted
                          ? 'Comparação invertida: alerta quando ≤ limite'
                          : 'Alerta quando ≥ limite'}
                      </div>
                      {editingAlertRules && draft && (
                        <label className="mt-1.5 inline-flex items-center gap-1.5 text-[11px] text-slate-300 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={draft.enabled}
                            onChange={(e) =>
                              onUpdateAlertRuleDraft(rule.id, { enabled: e.target.checked })
                            }
                            className="h-3.5 w-3.5 rounded border-slate-600 bg-[#090D17] accent-sky-500"
                          />
                          Regra ativa
                        </label>
                      )}
                    </td>
                    <td className="py-2.5 px-3 align-top whitespace-nowrap">
                      <div className="flex items-center gap-2">
                        <span className="font-mono tabular-nums font-semibold text-white">
                          {effEval.currentFormatted}
                        </span>
                        <span
                          className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-mono font-semibold ${stateBadge.className}`}
                        >
                          {stateBadge.label}
                        </span>
                      </div>
                      {effEval.sustainedSeconds > 0 && effEval.liveState !== 'NORMAL' && (
                        <div className="mt-0.5 font-mono tabular-nums text-[11px] text-slate-400">
                          há {effEval.sustainedSeconds}s contínuos
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-3 align-top font-mono tabular-nums text-amber-300 font-semibold whitespace-nowrap">
                      {editingAlertRules && draft ? (
                        <div className="inline-flex items-center gap-1">
                          <input
                            type="number"
                            step="any"
                            aria-label={`Atenção - ${rule.label}`}
                            value={draft.warningThreshold}
                            onChange={(e) =>
                              onUpdateAlertRuleDraft(rule.id, { warningThreshold: e.target.value })
                            }
                            className="w-20 rounded border border-slate-700 bg-[#090D17] px-2 py-1 text-xs text-amber-200 focus:border-sky-500 focus:outline-none"
                          />
                          <span className="text-[11px] text-slate-400">{rule.unit}</span>
                        </div>
                      ) : (
                        `${isInverted ? '≤' : '≥'} ${rule.warningThreshold} ${rule.unit}`
                      )}
                    </td>
                    <td className="py-2.5 px-3 align-top font-mono tabular-nums text-rose-300 font-semibold whitespace-nowrap">
                      {editingAlertRules && draft ? (
                        <div className="inline-flex items-center gap-1">
                          <input
                            type="number"
                            step="any"
                            aria-label={`Crítico - ${rule.label}`}
                            value={draft.criticalThreshold}
                            onChange={(e) =>
                              onUpdateAlertRuleDraft(rule.id, { criticalThreshold: e.target.value })
                            }
                            className="w-20 rounded border border-slate-700 bg-[#090D17] px-2 py-1 text-xs text-rose-200 focus:border-sky-500 focus:outline-none"
                          />
                          <span className="text-[11px] text-slate-400">{rule.unit}</span>
                        </div>
                      ) : (
                        `${isInverted ? '≤' : '≥'} ${rule.criticalThreshold} ${rule.unit}`
                      )}
                    </td>
                    <td className="py-2.5 px-3 align-top font-mono tabular-nums text-emerald-300 whitespace-nowrap">
                      {editingAlertRules && draft ? (
                        <div className="inline-flex items-center gap-1">
                          <input
                            type="number"
                            step="any"
                            aria-label={`Recuperação - ${rule.label}`}
                            value={draft.recoveryHysteresisThreshold}
                            onChange={(e) =>
                              onUpdateAlertRuleDraft(rule.id, {
                                recoveryHysteresisThreshold: e.target.value,
                              })
                            }
                            className="w-20 rounded border border-slate-700 bg-[#090D17] px-2 py-1 text-xs text-emerald-200 focus:border-sky-500 focus:outline-none"
                          />
                          <span className="text-[11px] text-slate-400">{rule.unit}</span>
                        </div>
                      ) : (
                        `${isInverted ? '≥' : '≤'} ${rule.recoveryHysteresisThreshold} ${rule.unit}`
                      )}
                    </td>
                    <td className="py-2.5 px-3 align-top font-mono tabular-nums text-slate-300 whitespace-nowrap">
                      {editingAlertRules && draft ? (
                        <div className="inline-flex items-center gap-1">
                          <input
                            type="number"
                            min={0}
                            step={1}
                            aria-label={`Duração mínima - ${rule.label}`}
                            value={draft.minDurationSeconds}
                            onChange={(e) =>
                              onUpdateAlertRuleDraft(rule.id, { minDurationSeconds: e.target.value })
                            }
                            className="w-16 rounded border border-slate-700 bg-[#090D17] px-2 py-1 text-xs text-slate-200 focus:border-sky-500 focus:outline-none"
                          />
                          <span className="text-[11px] text-slate-400">s</span>
                        </div>
                      ) : (
                        `${rule.minDurationSeconds}s`
                      )}
                    </td>
                    <td className="py-2.5 pl-3 align-top text-slate-400">
                      {effEval.baselineSummary}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
