'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  Bell,
  BookOpen,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileText,
  GraduationCap,
  Megaphone,
  MessageSquare,
  ShieldCheck,
} from 'lucide-react';
import type {
  PendenciaCategoria,
  UnifiedCienciaReceipt,
  UnifiedPendenciasSummary,
} from '@/lib/pendencias/service';

type FilterTab = 'TODAS' | 'CIENCIAS' | PendenciaCategoria;

const CATEGORY_META: Record<
  PendenciaCategoria,
  { label: string; badgeCls: string; icon: React.ComponentType<{ className?: string }> }
> = {
  COMUNICADO: {
    label: 'Comunicado',
    badgeCls: 'border-amber-500/30 bg-amber-500/15 text-amber-200',
    icon: Megaphone,
  },
  IT: {
    label: 'IT',
    badgeCls: 'border-indigo-500/30 bg-indigo-500/15 text-indigo-200',
    icon: BookOpen,
  },
  APRENDA_MAIS: {
    label: 'Aprenda Mais',
    badgeCls: 'border-cyan-500/30 bg-cyan-500/15 text-cyan-200',
    icon: GraduationCap,
  },
  HOLERITE: {
    label: 'Holerite',
    badgeCls: 'border-emerald-500/30 bg-emerald-500/15 text-emerald-200',
    icon: FileText,
  },
  MENSAGEM: {
    label: 'Mensagem',
    badgeCls: 'border-purple-500/30 bg-purple-500/15 text-purple-200',
    icon: MessageSquare,
  },
  AGENDA: {
    label: 'Agenda',
    badgeCls: 'border-blue-500/30 bg-blue-500/15 text-blue-200',
    icon: Calendar,
  },
};

export function CentralPendenciasPanel({
  initialSummary,
  receipts,
}: {
  initialSummary: UnifiedPendenciasSummary;
  receipts: UnifiedCienciaReceipt[];
}) {
  const [filter, setFilter] = useState<FilterTab>('TODAS');
  const [showReceipts, setShowReceipts] = useState(false);

  const filteredItems = useMemo(() => {
    if (filter === 'TODAS') return initialSummary.items;
    if (filter === 'CIENCIAS') return initialSummary.items.filter((i) => i.requiresCiencia);
    return initialSummary.items.filter((i) => i.categoria === filter);
  }, [initialSummary.items, filter]);

  const { counts } = initialSummary;

  const tabs: Array<{ key: FilterTab; label: string; count: number }> = [
    { key: 'TODAS', label: 'Todas', count: counts.total },
    { key: 'CIENCIAS', label: 'Ciências', count: counts.cienciasTotal },
    { key: 'COMUNICADO', label: 'Comunicados', count: counts.comunicados },
    { key: 'IT', label: 'ITs', count: counts.its },
    { key: 'APRENDA_MAIS', label: 'Aprenda Mais', count: counts.aprendaMais },
    { key: 'HOLERITE', label: 'Holerites', count: counts.holerites },
    { key: 'MENSAGEM', label: 'Mensagens', count: counts.mensagens },
    { key: 'AGENDA', label: 'Agenda', count: counts.agenda },
  ];

  return (
    <div className="rounded-[24px] border border-white/15 bg-[#0B1020]/90 backdrop-blur-xl overflow-hidden shadow-sm">
      <div className="p-5 border-b border-white/8 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-amber-500/25 bg-amber-500/10 text-amber-300">
            <Bell className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-sm sm:text-base font-bold text-white">
                Central de Pendências e Ciências
              </h2>
              <span
                className={`rounded-full border px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${
                  counts.total > 0
                    ? 'border-amber-500/30 bg-amber-500/15 text-amber-200'
                    : 'border-emerald-500/30 bg-emerald-500/15 text-emerald-300'
                }`}
              >
                {counts.total > 0 ? `${counts.total} pendente(s)` : 'Em dia'}
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              Visão unificada de Comunicados, ITs, Aprenda Mais, Holerites, Mensagens e Agenda.
            </p>
          </div>
        </div>
      </div>

      {/* Filtros por categoria */}
      <div className="px-5 py-3 border-b border-white/8 flex flex-wrap gap-1.5 bg-white/[0.015]">
        {tabs.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setFilter(t.key)}
            className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer ${
              filter === t.key
                ? 'bg-indigo-500/25 text-indigo-200 border border-indigo-400/40'
                : 'bg-white/[0.03] text-slate-400 border border-white/8 hover:text-white hover:bg-white/[0.07]'
            }`}
          >
            {t.label} <span className="font-mono opacity-80">({t.count})</span>
          </button>
        ))}
      </div>

      {/* Lista de pendências */}
      <div className="p-5">
        {filteredItems.length === 0 ? (
          <div className="py-8 text-center space-y-2">
            <CheckCircle2 className="h-8 w-8 text-emerald-400 mx-auto opacity-85" />
            <p className="text-sm font-semibold text-white">Nenhuma pendência neste filtro</p>
            <p className="text-xs text-slate-400">
              Você está em dia com todas as leituras e confirmações desta categoria.
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {filteredItems.map((item) => {
              const meta = CATEGORY_META[item.categoria];
              const Icon = meta.icon;
              return (
                <Link
                  key={item.id}
                  href={item.href}
                  className="group flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 rounded-xl border border-white/8 bg-white/[0.025] px-4 py-3 hover:border-cyan-400/35 hover:bg-white/[0.05] transition"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className={`flex h-9 w-9 items-center justify-center rounded-lg border shrink-0 ${meta.badgeCls}`}>
                      <Icon className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs sm:text-sm font-bold text-white truncate">
                          {item.titulo}
                        </span>
                        <span className={`rounded border px-1.5 py-0.5 text-[9.5px] font-mono font-bold uppercase ${meta.badgeCls}`}>
                          {meta.label}
                        </span>
                        {item.prioridade === 'URGENTE' && (
                          <span className="rounded border border-rose-500/40 bg-rose-500/20 px-1.5 py-0.5 text-[9.5px] font-mono font-bold text-rose-200 uppercase">
                            Urgente
                          </span>
                        )}
                        {item.isOverdue && (
                          <span className="rounded border border-rose-500/30 bg-rose-500/10 px-1.5 py-0.5 text-[9.5px] font-mono text-rose-300">
                            Atrasado
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-400 mt-0.5 truncate">{item.subtitulo}</p>
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-cyan-300 group-hover:translate-x-0.5 transition shrink-0">
                    Resolver
                    <ArrowRight className="h-3.5 w-3.5" />
                  </span>
                </Link>
              );
            })}
          </div>
        )}
      </div>

      {/* Comprovantes de ciência (Hash SHA-256 / QR) */}
      <div className="border-t border-white/8">
        <button
          type="button"
          onClick={() => setShowReceipts((prev) => !prev)}
          className="w-full px-5 py-3.5 flex items-center justify-between gap-2 text-left hover:bg-white/[0.025] transition cursor-pointer"
        >
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-200">
            <ShieldCheck className="h-4 w-4 text-emerald-400" />
            <span>Comprovantes de Ciência (Hash SHA-256 / QR)</span>
            <span className="rounded-full bg-white/10 px-2 py-0.5 font-mono text-[10px] text-slate-300">
              {receipts.length}
            </span>
          </div>
          {showReceipts ? (
            <ChevronUp className="h-4 w-4 text-slate-400" />
          ) : (
            <ChevronDown className="h-4 w-4 text-slate-400" />
          )}
        </button>

        {showReceipts && (
          <div className="px-5 pb-5 space-y-2">
            {receipts.length === 0 ? (
              <p className="text-xs text-slate-400 py-2">
                Nenhum comprovante registrado recentemente.
              </p>
            ) : (
              receipts.map((rec) => (
                <div
                  key={rec.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/8 bg-white/[0.02] px-3.5 py-2.5 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-white truncate">
                      {rec.titulo} <span className="text-slate-400 font-mono">v{rec.versao}</span>
                    </div>
                    <div className="text-[11px] text-slate-400 font-mono">
                      {rec.tipo === 'COMUNICADO' ? 'Comunicado' : 'Aprenda Mais'} ·{' '}
                      {new Date(rec.dataCiencia).toLocaleDateString('pt-BR')} ·{' '}
                      {rec.comprovanteHash.slice(0, 12)}…
                    </div>
                  </div>
                  <Link
                    href={rec.verifyHref}
                    className="text-emerald-300 hover:underline font-semibold text-xs shrink-0"
                  >
                    Verificar hash →
                  </Link>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  );
}
