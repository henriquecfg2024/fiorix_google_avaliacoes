'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  Check,
  Copy,
  GraduationCap,
  Megaphone,
  MousePointerClick,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  SunMoon,
  Users,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  DataFreshness,
  EmptyState,
  KpiCard,
  StatusBadge,
} from '@/components/ui/fiorix-kit';
import type { AdoptionSummaryDTO } from '@/lib/telemetry/adoption';

const PERIOD_OPTIONS: Array<{ value: 7 | 30 | 90; label: string }> = [
  { value: 7, label: '7 dias' },
  { value: 30, label: '30 dias' },
  { value: 90, label: '90 dias' },
];

const WHATSAPP_LAUNCH_MESSAGE = [
  '*Novidades no FIORIX — Projeto FIORIX Conecta!*',
  '',
  'Agora o sistema está mais conectado e rápido no dia a dia:',
  '• *Busca Global (Ctrl+K):* ache qualquer tela, protocolo, matrícula ou comunicado em segundos.',
  '• *Fichas em 1 clique:* clique direto no nº do protocolo ou da matrícula para ver tudo sem copiar e colar.',
  '• *Minha Mesa & Pendências:* sua página inicial já reúne o que precisa da sua atenção hoje.',
  '• *Tema Claro / Escuro:* alterne pelo menu lateral (Aparência) conforme preferir.',
  '',
  'Acesse: https://fiorix.app',
  'Dúvidas? Consulte o módulo *Aprenda Mais* ou o comunicado interno com ciência.',
].join('\n');

export function AdocaoConectaSection() {
  const [periodDays, setPeriodDays] = useState<7 | 30 | 90>(30);
  const [summary, setSummary] = useState<AdoptionSummaryDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedWhatsApp, setCopiedWhatsApp] = useState(false);

  const loadSummary = useCallback(async (days: 7 | 30 | 90, showToast = false) => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/telemetry/adoption?days=${days}`, {
        cache: 'no-store',
      });
      if (!res.ok) {
        const errBody = await res.json().catch(() => null);
        throw new Error(errBody?.error || 'Não foi possível carregar os dados de adoção.');
      }
      const data = await res.json();
      setSummary(data?.summary ?? null);
      if (showToast) {
        toast.success('Painel de adoção atualizado');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao consultar telemetria de adoção.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSummary(periodDays);
  }, [loadSummary, periodDays]);

  const handleCopyWhatsApp = async () => {
    try {
      await navigator.clipboard.writeText(WHATSAPP_LAUNCH_MESSAGE);
      setCopiedWhatsApp(true);
      toast.success('Resumo copiado para colar no WhatsApp!');
      setTimeout(() => setCopiedWhatsApp(false), 2500);
    } catch {
      toast.error('Não foi possível copiar automaticamente.');
    }
  };

  const maxDailyTotal = summary
    ? Math.max(1, ...summary.dailySeries.map((d) => d.total))
    : 1;
  const maxEventCount = summary
    ? Math.max(1, ...summary.byEvent.map((e) => e.count))
    : 1;

  const themeSwitchesTotal = summary
    ? summary.totals.themeSwitchesLight + summary.totals.themeSwitchesDark
    : 0;

  return (
    <div className="space-y-6">
      {/* Cabeçalho e controles */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0C111D] p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1.5 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Sparkles className="h-4 w-4 text-cyan-500 dark:text-cyan-400 shrink-0" />
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Adoção do FIORIX Conecta
            </h2>
            <StatusBadge status="OK" label="LGPD · 100% anônima" />
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400 max-w-2xl">
            {summary?.privacyNotice ||
              'Contadores diários agregados (BRT) por funcionalidade e faixa de perfil, sem dados pessoais.'}
          </p>
          <DataFreshness
            value={summary?.generatedAtIso ?? null}
            onRefresh={() => void loadSummary(periodDays, true)}
            refreshing={loading}
            className="pt-0.5"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#070B14] p-1">
            {PERIOD_OPTIONS.map((opt) => {
              const active = periodDays === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setPeriodDays(opt.value)}
                  className={`rounded-lg px-3 py-1 text-xs font-semibold transition cursor-pointer ${
                    active
                      ? 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border border-sky-500/35'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white border border-transparent'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => void loadSummary(periodDays, true)}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 transition cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Atualizar
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-700 dark:text-rose-200">
          {errorMsg}
        </div>
      )}

      {/* KPIs Principais */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <KpiCard
          title="Total de Ações Conectadas"
          value={loading && !summary ? '—' : summary?.totals.totalEvents ?? 0}
          subtitle={`Últimos ${periodDays} dias (BRT)`}
          tone="info"
          icon={MousePointerClick}
        />
        <KpiCard
          title="Buscas Ctrl+K"
          value={loading && !summary ? '—' : summary?.totals.cmdkUses ?? 0}
          subtitle="Aberturas e seleções rápidas"
          tone="info"
          icon={Search}
        />
        <KpiCard
          title="Fichas 1-Clique"
          value={
            loading && !summary
              ? '—'
              : (summary?.totals.fichasOpens ?? 0) + (summary?.totals.entityLinkClicks ?? 0)
          }
          subtitle={`${summary?.totals.fichasOpens ?? 0} fichas · ${summary?.totals.entityLinkClicks ?? 0} cliques em links`}
          tone="warning"
          icon={Sparkles}
        />
        <KpiCard
          title="Trocas de Tema"
          value={loading && !summary ? '—' : themeSwitchesTotal}
          subtitle={`Claro: ${summary?.totals.themeSwitchesLight ?? 0} · Escuro: ${summary?.totals.themeSwitchesDark ?? 0}`}
          tone="success"
          icon={SunMoon}
        />
      </div>

      {/* Estado vazio ou painéis de análise */}
      {!loading && summary && summary.totals.totalEvents === 0 ? (
        <EmptyState
          icon={ShieldCheck}
          title="Nenhum evento agregado registrado neste período ainda"
          description="Assim que a equipe usar a busca Ctrl+K, abrir Fichas de Protocolo/Matrícula, visitar a Minha Mesa ou alternar o tema, os contadores anônimos aparecerão aqui."
        />
      ) : (
        summary && (
          <>
            {/* Evolução Diária */}
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0C111D] p-5 min-w-0 overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Evolução diária de uso (BRT)
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Total de interações conectadas por dia nos últimos {periodDays} dias
                  </p>
                </div>
                <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                  Pico diário: {maxDailyTotal}
                </span>
              </div>

              <div className="flex items-end gap-1 h-40 w-full min-w-0 overflow-hidden pt-4 border-b border-slate-200 dark:border-slate-800 pb-1">
                {summary.dailySeries.map((pt) => {
                  const pct = pt.total > 0 ? Math.max(6, Math.round((pt.total / maxDailyTotal) * 100)) : 0;
                  return (
                    <div
                      key={pt.dateIso}
                      title={`${pt.dateBr}: ${pt.total} ação(ões) · Ctrl+K: ${pt.cmdk} · Fichas: ${pt.fichas} · Links: ${pt.links}`}
                      className="flex-1 min-w-[2px] max-w-[14px] mx-auto h-full flex items-end justify-center"
                    >
                      <div
                        style={{ height: pt.total > 0 ? `${pct}%` : '2px' }}
                        className={`w-full rounded-t-sm transition-all ${
                          pt.total > 0
                            ? 'bg-gradient-to-t from-sky-600 to-cyan-400'
                            : 'bg-slate-200 dark:bg-slate-800'
                        }`}
                      />
                    </div>
                  );
                })}
              </div>

              <div className="flex items-center justify-between mt-2 text-[10px] font-mono text-slate-500 dark:text-slate-400">
                <span>{summary.dailySeries[0]?.dateBr ?? ''}</span>
                <span>
                  {summary.dailySeries[Math.floor(summary.dailySeries.length / 2)]?.dateBr ?? ''}
                </span>
                <span>{summary.dailySeries[summary.dailySeries.length - 1]?.dateBr ?? ''}</span>
              </div>
            </div>

            {/* Distribuição por funcionalidade e por perfil */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="lg:col-span-2 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0C111D] p-5 min-w-0">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-4">
                  Uso por funcionalidade
                </h3>
                <div className="space-y-3">
                  {summary.byEvent.map((item) => {
                    const barPct =
                      item.count > 0 ? Math.max(4, Math.round((item.count / maxEventCount) * 100)) : 0;
                    return (
                      <div key={item.eventKey} className="space-y-1">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <div className="min-w-0">
                            <span className="font-semibold text-slate-800 dark:text-slate-100">
                              {item.label}
                            </span>
                            <span className="ml-2 text-[10px] font-mono uppercase text-slate-500 dark:text-slate-400">
                              {item.category}
                            </span>
                          </div>
                          <span className="font-mono text-[11px] text-slate-600 dark:text-slate-300 shrink-0">
                            {item.count} ({item.percent.toFixed(1)}%)
                          </span>
                        </div>
                        <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                          <div
                            style={{ width: `${barPct}%` }}
                            className="h-full rounded-full bg-gradient-to-r from-sky-500 to-cyan-400 transition-all"
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0C111D] p-5 min-w-0">
                <div className="flex items-center gap-2 mb-4">
                  <Users className="h-4 w-4 text-sky-500 dark:text-sky-400" />
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Uso por faixa de perfil
                  </h3>
                </div>
                <div className="space-y-2.5">
                  {summary.byRole.map((r) => (
                    <div
                      key={r.roleBucket}
                      className="flex items-center justify-between rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#070B14] px-3 py-2 text-xs"
                    >
                      <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                        {r.roleBucket}
                      </span>
                      <span className="font-mono text-slate-600 dark:text-slate-300">
                        {r.count} · {r.percent.toFixed(1)}%
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </>
        )
      )}

      {/* Kit de Divulgação à Equipe */}
      <div className="rounded-2xl border border-cyan-500/30 bg-cyan-50/60 dark:bg-cyan-950/20 p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1 max-w-2xl">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Kit de Divulgação à Equipe
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Anuncie as novidades do FIORIX Conecta no mural de Comunicados (com ciência), publique o roteiro rápido no Aprenda Mais ou envie o resumo pelos grupos de setor.
            </p>
          </div>

          <button
            type="button"
            onClick={() => void handleCopyWhatsApp()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-500/40 bg-white dark:bg-cyan-500/15 px-3.5 py-2 text-xs font-semibold text-cyan-800 dark:text-cyan-200 hover:bg-cyan-100 dark:hover:bg-cyan-500/25 transition cursor-pointer shrink-0"
          >
            {copiedWhatsApp ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-500" />
                Copiado!
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                Copiar resumo p/ WhatsApp
              </>
            )}
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-4">
          <Link
            href="/sistema/pessoas/comunicados"
            className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0C111D] px-4 py-3 hover:border-cyan-500/45 transition"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-500/15 text-amber-600 dark:text-amber-300 shrink-0">
                <Megaphone className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                  Publicar Comunicado Oficial
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  Mural interno com controle de ciência
                </p>
              </div>
            </div>
            <ArrowRight className="h-4 w-4 text-slate-400 shrink-0" />
          </Link>

          <Link
            href="/aprenda-mais/gestao"
            className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0C111D] px-4 py-3 hover:border-cyan-500/45 transition"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 shrink-0">
                <GraduationCap className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                  Criar Tema no Aprenda Mais
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  Guia rápido por perfil em 4 módulos curtos
                </p>
              </div>
            </div>
            <ArrowRight className="h-4 w-4 text-slate-400 shrink-0" />
          </Link>
        </div>
      </div>
    </div>
  );
}
