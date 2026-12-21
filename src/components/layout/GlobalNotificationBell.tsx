'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Bell, CheckCircle2, Loader2, RefreshCw } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import type { UnifiedPendenciaItem, UnifiedPendenciasCounts } from '@/lib/pendencias/service';

interface GlobalNotificationBellProps {
  totalPendencias: number;
  compact?: boolean;
  onNavigate?: () => void;
}

interface PendenciasApiResponse {
  success: boolean;
  items: UnifiedPendenciaItem[];
  counts: UnifiedPendenciasCounts;
}

const SHORT_LABEL: Record<UnifiedPendenciaItem['categoria'], string> = {
  COMUNICADO: 'Comunicado',
  IT: 'IT',
  APRENDA_MAIS: 'Aprenda Mais',
  HOLERITE: 'Holerite',
  MENSAGEM: 'Mensagem',
  AGENDA: 'Agenda',
};

export function GlobalNotificationBell({
  totalPendencias,
  compact = false,
  onNavigate,
}: GlobalNotificationBellProps) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [items, setItems] = useState<UnifiedPendenciaItem[] | null>(null);
  const [counts, setCounts] = useState<UnifiedPendenciasCounts | null>(null);

  const loadPendencias = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/pendencias', { cache: 'no-store' });
      if (!res.ok) return;
      const body = (await res.json()) as PendenciasApiResponse;
      if (body.success) {
        setItems(Array.isArray(body.items) ? body.items : []);
        setCounts(body.counts ?? null);
      }
    } catch {
      // Silencioso para não poluir a navegação
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (open) {
      void loadPendencias();
    }
  }, [open, loadPendencias]);

  const badgeValue = counts?.total ?? totalPendencias;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      {/* @ts-expect-error Radix UI asChild type mismatch */}
      <PopoverTrigger asChild>
        <button
          type="button"
          title={
            badgeValue > 0
              ? `Central de Pendências (${badgeValue})`
              : 'Notificações e Pendências'
          }
          aria-label="Abrir notificações e pendências"
          className={`relative flex items-center justify-center rounded-full border border-slate-300 bg-white text-slate-700 transition hover:border-cyan-500/50 hover:bg-slate-100 hover:text-slate-900 dark:border-white/10 dark:bg-slate-900/70 dark:text-slate-300 dark:hover:border-cyan-400/40 dark:hover:bg-slate-800 dark:hover:text-white cursor-pointer shrink-0 ${
            compact ? 'h-7 w-7' : 'h-8 w-8'
          }`}
        >
          <Bell className={compact ? 'h-3.5 w-3.5' : 'h-4 w-4'} strokeWidth={1.75} />
          {badgeValue > 0 && (
            <span className="absolute -top-1 -right-1 flex min-w-[16px] h-4 items-center justify-center rounded-full bg-amber-500 px-1 text-[9px] font-black text-slate-950 shadow-sm">
              {badgeValue > 99 ? '99+' : badgeValue}
            </span>
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent
        side="right"
        align="start"
        sideOffset={12}
        className="z-[170] w-80 rounded-xl border border-slate-200 bg-white p-0 text-slate-800 shadow-2xl overflow-hidden dark:border-white/10 dark:bg-[#0B0F1A] dark:text-slate-200"
      >
        <div className="px-3.5 py-2.5 border-b border-slate-200 dark:border-white/10 flex items-center justify-between gap-2">
          <div>
            <div className="text-xs font-bold text-slate-900 dark:text-white">Notificações & Pendências</div>
            <div className="text-[10px] text-slate-500 dark:text-slate-400">
              {badgeValue > 0 ? `${badgeValue} item(ns) aguardando ação` : 'Tudo em dia'}
            </div>
          </div>
          <button
            type="button"
            onClick={() => void loadPendencias()}
            className="rounded-lg p-1 text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-white dark:hover:bg-white/[0.06] cursor-pointer"
            title="Atualizar"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>

        <div className="max-h-72 overflow-y-auto p-2 space-y-1">
          {loading && !items ? (
            <div className="py-6 flex items-center justify-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Carregando...
            </div>
          ) : !items || items.length === 0 ? (
            <div className="py-6 text-center space-y-1">
              <CheckCircle2 className="h-6 w-6 text-emerald-600 dark:text-emerald-400 mx-auto opacity-85" />
              <div className="text-xs font-semibold text-slate-900 dark:text-white">Sem pendências</div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400">Nenhuma ciência ou alerta pendente.</div>
            </div>
          ) : (
            items.slice(0, 8).map((item) => (
              <Link
                key={item.id}
                href={item.href}
                onClick={() => {
                  setOpen(false);
                  onNavigate?.();
                }}
                className="block rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 hover:border-cyan-500/50 hover:bg-slate-100 dark:border-white/[0.08] dark:bg-white/[0.03] dark:hover:border-cyan-400/35 dark:hover:bg-white/[0.06] transition"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[9.5px] font-mono font-bold uppercase text-amber-800 dark:text-amber-300">
                    {SHORT_LABEL[item.categoria]}
                  </span>
                  {item.prioridade === 'URGENTE' && (
                    <span className="text-[9px] font-bold uppercase text-rose-700 dark:text-rose-300">Urgente</span>
                  )}
                </div>
                <div className="text-xs font-semibold text-slate-900 dark:text-white truncate mt-0.5">{item.titulo}</div>
                <div className="text-[10px] text-slate-600 dark:text-slate-400 truncate">{item.subtitulo}</div>
              </Link>
            ))
          )}
        </div>

        <div className="px-3 py-2 border-t border-slate-200 bg-slate-50 dark:border-white/10 dark:bg-white/[0.02]">
          <Link
            href="/pendencias"
            onClick={() => {
              setOpen(false);
              onNavigate?.();
            }}
            className="block w-full text-center rounded-lg bg-indigo-100 border border-indigo-300 py-1.5 text-[11px] font-bold text-indigo-800 hover:bg-indigo-200/80 dark:bg-indigo-500/20 dark:border-indigo-400/30 dark:text-indigo-200 dark:hover:bg-indigo-500/30 transition"
          >
            Abrir Central de Pendências →
          </Link>
        </div>
      </PopoverContent>
    </Popover>
  );
}
