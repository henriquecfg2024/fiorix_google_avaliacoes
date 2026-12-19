'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowRight,
  ChevronDown,
  Clock,
  Download,
  FileSpreadsheet,
  Inbox,
  Printer,
  RefreshCw,
} from 'lucide-react';
import {
  resolveStatusVisual,
  STATUS_TONE_CLASSES,
  type StatusTone,
} from '@/lib/ui/status-map';
import { describeFreshness } from '@/lib/ui/freshness';

/* ───────────────────────── StatusBadge ───────────────────────── */

export function StatusBadge({
  status,
  label,
  tone,
  showDot = true,
  className = '',
}: {
  status?: string | null;
  label?: string;
  tone?: StatusTone;
  showDot?: boolean;
  className?: string;
}) {
  const visual = resolveStatusVisual(status, label);
  const effectiveTone = tone ?? visual.tone;
  const cls = STATUS_TONE_CLASSES[effectiveTone];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10px] font-mono font-bold uppercase tracking-wide whitespace-nowrap ${cls.badge} ${className}`}
    >
      {showDot && <span className={`h-1.5 w-1.5 rounded-full ${cls.dot}`} />}
      {label ?? visual.label}
    </span>
  );
}

/* ───────────────────────── KpiCard ───────────────────────── */

const KPI_VALUE_TONE: Record<StatusTone, string> = {
  success: 'text-emerald-600 dark:text-emerald-300',
  warning: 'text-amber-700 dark:text-amber-300',
  danger: 'text-rose-600 dark:text-rose-300',
  info: 'text-sky-700 dark:text-sky-300',
  neutral: 'text-slate-900 dark:text-white',
};

export function KpiCard({
  title,
  value,
  subtitle,
  tone = 'neutral',
  icon: Icon,
  href,
  onClick,
  active = false,
  hint,
}: {
  title: string;
  value: React.ReactNode;
  subtitle?: React.ReactNode;
  tone?: StatusTone;
  icon?: React.ComponentType<{ className?: string }>;
  href?: string;
  onClick?: () => void;
  active?: boolean;
  hint?: string;
}) {
  const interactive = Boolean(href || onClick);
  const base = `group relative block w-full min-w-0 rounded-xl border p-4 text-left transition-colors ${
    active
      ? 'border-sky-400/60 bg-sky-50 dark:bg-sky-500/10'
      : 'border-slate-200 bg-white dark:border-slate-800/90 dark:bg-[#0C111D]'
  } ${interactive ? 'cursor-pointer hover:border-sky-400/60 dark:hover:border-sky-500/40' : ''}`;

  const body = (
    <>
      <div className="flex items-start justify-between gap-2">
        <span className="text-[10px] font-mono font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          {title}
        </span>
        {Icon ? (
          <Icon className="h-4 w-4 shrink-0 text-slate-400 dark:text-slate-500" />
        ) : interactive ? (
          <ArrowRight className="h-3.5 w-3.5 shrink-0 text-slate-400 opacity-50 transition-transform group-hover:translate-x-0.5 group-hover:opacity-100" />
        ) : null}
      </div>
      <div className={`mt-1.5 text-2xl font-black font-mono leading-none ${KPI_VALUE_TONE[tone]}`}>{value}</div>
      {subtitle && (
        <div className="mt-1.5 text-[11px] leading-tight text-slate-500 dark:text-slate-400">{subtitle}</div>
      )}
    </>
  );

  if (href) {
    return (
      <Link href={href} className={base} title={hint} aria-current={active ? 'true' : undefined}>
        {body}
      </Link>
    );
  }
  if (onClick) {
    return (
      <button type="button" onClick={onClick} className={base} title={hint} aria-pressed={active}>
        {body}
      </button>
    );
  }
  return (
    <div className={base} title={hint}>
      {body}
    </div>
  );
}

/* ───────────────────────── DataFreshness ───────────────────────── */

export function DataFreshness({
  value,
  staleAfterMinutes,
  oldAfterMinutes,
  onRefresh,
  refreshing = false,
  className = '',
}: {
  value: string | number | Date | null | undefined;
  staleAfterMinutes?: number;
  oldAfterMinutes?: number;
  onRefresh?: () => void;
  refreshing?: boolean;
  className?: string;
}) {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
    const timer = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const info = describeFreshness(value, {
    now: now ?? undefined,
    staleAfterMinutes,
    oldAfterMinutes,
  });

  const dotCls =
    info.level === 'fresh'
      ? 'bg-emerald-500'
      : info.level === 'stale'
        ? 'bg-amber-500'
        : info.level === 'old'
          ? 'bg-rose-500'
          : 'bg-slate-400';

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-mono text-slate-600 dark:border-slate-800 dark:bg-[#0C111D] dark:text-slate-300 ${className}`}
      title={info.relative ? `${info.label} (${info.relative})` : info.label}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${dotCls}`} />
      <Clock className="h-3 w-3 text-slate-400" />
      <span>{info.label}</span>
      {now && info.relative && <span className="text-slate-400">· {info.relative}</span>}
      {onRefresh && (
        <button
          type="button"
          onClick={onRefresh}
          disabled={refreshing}
          aria-label="Atualizar dados"
          className="ml-0.5 rounded p-0.5 text-slate-400 hover:text-sky-500 disabled:opacity-50"
        >
          <RefreshCw className={`h-3 w-3 ${refreshing ? 'animate-spin' : ''}`} />
        </button>
      )}
    </span>
  );
}

/* ───────────────────────── EmptyState / ErrorState ───────────────────────── */

export function EmptyState({
  title = 'Nenhum registro encontrado',
  description,
  action,
  icon: Icon = Inbox,
}: {
  title?: string;
  description?: React.ReactNode;
  action?: React.ReactNode;
  icon?: React.ComponentType<{ className?: string }>;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 px-6 py-10 text-center dark:border-slate-700">
      <Icon className="h-6 w-6 text-slate-400" />
      <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">{title}</p>
      {description && <p className="max-w-md text-xs text-slate-500 dark:text-slate-400">{description}</p>}
      {action && <div className="pt-1">{action}</div>}
    </div>
  );
}

export function ErrorState({
  title = 'Não foi possível carregar os dados',
  description = 'Nenhum número fictício é exibido no lugar dos dados reais. Tente novamente em instantes.',
  onRetry,
}: {
  title?: string;
  description?: React.ReactNode;
  onRetry?: () => void;
}) {
  return (
    <div
      role="alert"
      className="flex flex-col items-center justify-center gap-2 rounded-xl border border-rose-300 bg-rose-50 px-6 py-8 text-center dark:border-rose-500/30 dark:bg-rose-500/[0.06]"
    >
      <AlertTriangle className="h-6 w-6 text-rose-500" />
      <p className="text-sm font-semibold text-rose-800 dark:text-rose-200">{title}</p>
      {description && <p className="max-w-md text-xs text-rose-700/80 dark:text-rose-200/80">{description}</p>}
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="mt-1 inline-flex items-center gap-1.5 rounded-lg border border-rose-300 bg-white px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50 dark:border-rose-500/40 dark:bg-transparent dark:text-rose-200 dark:hover:bg-rose-500/10"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Tentar novamente
        </button>
      )}
    </div>
  );
}

/* ───────────────────────── ExportMenu ───────────────────────── */

export interface ExportMenuOption {
  id: string;
  label: string;
  description?: string;
  kind?: 'csv' | 'print' | 'pdf';
  onSelect: () => void;
  disabled?: boolean;
}

const EXPORT_ICON = {
  csv: FileSpreadsheet,
  print: Printer,
  pdf: Download,
} as const;

export function ExportMenu({
  options,
  label = 'Exportar',
  align = 'right',
}: {
  options: ExportMenuOption[];
  label?: string;
  align?: 'left' | 'right';
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (options.length === 0) return null;

  return (
    <div ref={ref} className="relative inline-block print:hidden">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-white/10 dark:bg-white/[0.04] dark:text-white dark:hover:bg-white/[0.08]"
      >
        <Download className="h-3.5 w-3.5" />
        <span>{label}</span>
        <ChevronDown className={`h-3.5 w-3.5 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div
          role="menu"
          className={`absolute z-50 mt-1.5 w-64 overflow-hidden rounded-xl border border-slate-200 bg-white p-1 shadow-xl dark:border-slate-800 dark:bg-[#0C111D] ${
            align === 'right' ? 'right-0' : 'left-0'
          }`}
        >
          {options.map((opt) => {
            const Icon = EXPORT_ICON[opt.kind ?? 'csv'];
            return (
              <button
                key={opt.id}
                type="button"
                role="menuitem"
                disabled={opt.disabled}
                onClick={() => {
                  setOpen(false);
                  opt.onSelect();
                }}
                className="flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50 dark:hover:bg-white/[0.06]"
              >
                <Icon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sky-500" />
                <span className="min-w-0">
                  <span className="block font-semibold text-slate-800 dark:text-slate-100">{opt.label}</span>
                  {opt.description && (
                    <span className="block text-[11px] text-slate-500 dark:text-slate-400">{opt.description}</span>
                  )}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
