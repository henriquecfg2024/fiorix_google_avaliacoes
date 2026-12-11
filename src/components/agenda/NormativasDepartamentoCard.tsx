'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { BookOpen, CheckCircle2, Clock, ExternalLink } from 'lucide-react';

export interface NormativaResumoItem {
  id: string;
  slug: string;
  titulo: string;
  impacto: 'ALTO' | 'MEDIO' | 'BAIXO';
  dataEfeito: string | null;
  cienciaPendente: boolean;
}

interface AgendaResumoResponse {
  enabled: boolean;
  pendingCount: number;
  items: NormativaResumoItem[];
}

const IMPACTO_LABEL: Record<NormativaResumoItem['impacto'], string> = {
  ALTO: 'Alto impacto',
  MEDIO: 'Médio impacto',
  BAIXO: 'Baixo impacto',
};

const IMPACTO_CLASS: Record<NormativaResumoItem['impacto'], string> = {
  ALTO: 'bg-rose-100 text-rose-800 border-rose-200 dark:bg-rose-950/60 dark:text-rose-200 dark:border-rose-800',
  MEDIO:
    'bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-200 dark:border-amber-800',
  BAIXO:
    'bg-sky-100 text-sky-800 border-sky-200 dark:bg-sky-950/60 dark:text-sky-200 dark:border-sky-800',
};

function formatDaysUntilEffect(dataEfeitoIso: string | null): string | null {
  if (!dataEfeitoIso) return null;
  const target = new Date(dataEfeitoIso);
  if (Number.isNaN(target.getTime())) return null;
  const now = new Date();
  const todayUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const targetUtc = Date.UTC(
    target.getUTCFullYear(),
    target.getUTCMonth(),
    target.getUTCDate()
  );
  const diffDays = Math.round((targetUtc - todayUtc) / 86_400_000);
  if (diffDays > 1) return `Entra em vigor em ${diffDays} dias`;
  if (diffDays === 1) return 'Entra em vigor amanhã';
  if (diffDays === 0) return 'Entra em vigor hoje';
  return 'Já em vigor';
}

function formatDateBr(iso: string | null): string | null {
  if (!iso) return null;
  const dateOnly = iso.slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(dateOnly)) {
    const [year, month, day] = dateOnly.split('-');
    return `${day}/${month}/${year}`;
  }
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString('pt-BR', { timeZone: 'UTC' });
}

interface NormativasDepartamentoCardProps {
  isDark?: boolean;
  onPendingCountLoaded?: (count: number) => void;
}

export function NormativasDepartamentoCard({
  isDark = false,
  onPendingCountLoaded,
}: NormativasDepartamentoCardProps) {
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<AgendaResumoResponse | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const res = await fetch('/api/aprenda-mais/agenda-resumo', {
          cache: 'no-store',
        });
        if (!res.ok) {
          if (!cancelled) {
            setData({ enabled: false, pendingCount: 0, items: [] });
            onPendingCountLoaded?.(0);
          }
          return;
        }
        const json = (await res.json()) as AgendaResumoResponse;
        if (!cancelled) {
          setData(json);
          onPendingCountLoaded?.(json.pendingCount ?? 0);
        }
      } catch {
        if (!cancelled) {
          setData({ enabled: false, pendingCount: 0, items: [] });
          onPendingCountLoaded?.(0);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [onPendingCountLoaded]);

  if (!loading && data && !data.enabled) {
    return null;
  }

  const surfaceCard = isDark
    ? 'bg-slate-900/90 border-slate-800 text-slate-100'
    : 'bg-white border-slate-200/80 text-slate-900 shadow-sm';

  const items = data?.items ?? [];

  return (
    <section
      aria-labelledby="ttl-normativas-depto"
      className={`rounded-3xl border p-4 sm:p-5 space-y-3 ${surfaceCard}`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-purple-100 text-purple-700 dark:bg-purple-950/60 dark:text-purple-200">
            <BookOpen className="h-4 w-4" aria-hidden="true" />
          </span>
          <h2 id="ttl-normativas-depto" className="text-sm font-extrabold leading-tight">
            Novas leis e normativas do seu departamento
          </h2>
        </div>
        {data && data.pendingCount > 0 && (
          <span className="shrink-0 rounded-full bg-amber-500/15 border border-amber-500/30 px-2.5 py-0.5 text-[11px] font-bold text-amber-700 dark:text-amber-300">
            {data.pendingCount} pendente{data.pendingCount > 1 ? 's' : ''}
          </span>
        )}
      </div>

      {loading ? (
        <p className="text-xs text-slate-500 dark:text-slate-400 py-2">
          Carregando normativas...
        </p>
      ) : items.length === 0 ? (
        <p className="text-xs text-slate-500 dark:text-slate-400 rounded-2xl border border-dashed border-slate-200 dark:border-slate-700 px-3 py-3 text-center">
          Nenhuma normativa nova para o seu departamento.
        </p>
      ) : (
        <div className="space-y-2.5">
          {items.slice(0, 4).map((item) => {
            const countdown = formatDaysUntilEffect(item.dataEfeito);
            const dateBr = formatDateBr(item.dataEfeito);
            const safeSlug = encodeURIComponent(item.slug);
            return (
              <div
                key={item.id}
                className={`rounded-2xl border p-3 space-y-2 ${
                  isDark
                    ? 'border-slate-800 bg-slate-950/60'
                    : 'border-slate-200/80 bg-slate-50/70'
                }`}
              >
                <div className="flex flex-wrap items-center gap-1.5">
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${IMPACTO_CLASS[item.impacto]}`}
                  >
                    {IMPACTO_LABEL[item.impacto]}
                  </span>
                  {item.cienciaPendente ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 text-amber-900 px-2 py-0.5 text-[10px] font-semibold dark:bg-amber-950/60 dark:text-amber-200">
                      <Clock className="h-3 w-3" aria-hidden="true" />
                      Ciência pendente
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 text-emerald-800 px-2 py-0.5 text-[10px] font-semibold dark:bg-emerald-950/60 dark:text-emerald-200">
                      <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                      Ciente
                    </span>
                  )}
                </div>

                <p className="text-xs font-bold leading-snug">{item.titulo}</p>

                {(dateBr || countdown) && (
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {dateBr ? `Efeito: ${dateBr}` : ''}
                    {dateBr && countdown ? ' · ' : ''}
                    {countdown ?? ''}
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  <Link
                    href={`/aprenda-mais/${safeSlug}`}
                    className="inline-flex items-center gap-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-[11px] font-semibold hover:border-purple-400"
                  >
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    Abrir no Aprenda Mais
                  </Link>
                  {item.cienciaPendente && (
                    <Link
                      href={`/aprenda-mais/${safeSlug}#ciencia`}
                      className="inline-flex items-center gap-1 rounded-xl bg-purple-600 hover:bg-purple-700 text-white px-2.5 py-1 text-[11px] font-semibold"
                    >
                      Dar ciência
                    </Link>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
