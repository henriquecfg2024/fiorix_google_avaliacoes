'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  Archive,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  ExternalLink,
  Search,
  Sparkles,
} from 'lucide-react';
import type { HubDataResult, TemaHubCardDTO } from '@/lib/aprenda-mais/temas';
import {
  AprendaMaisLegalFooter,
  AprendaMaisShellBanner,
} from '@/components/aprenda-mais/AprendaMaisShellBanner';

export interface NormaSummaryDTO {
  id: string;
  titulo: string;
  orgao: string;
  status: string;
  fonteUrl: string;
  dataPublicacao: string | null;
}

interface AprendaMaisHubClientProps {
  initialHub: HubDataResult;
  initialNormas: NormaSummaryDTO[];
  canCurate: boolean;
  canCrossDepartments: boolean;
}

function impactoBadgeClass(impacto: string): string {
  switch (impacto) {
    case 'ALTO':
      return 'border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300';
    case 'MEDIO':
      return 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300';
    default:
      return 'border-blue-500/40 bg-blue-500/10 text-blue-700 dark:text-blue-300';
  }
}

function cienciaBadge(tema: TemaHubCardDTO) {
  if (tema.cienciaStatus === 'CIENTE') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium border border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300">
        <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
        Ciente (v{tema.versao})
      </span>
    );
  }
  if (tema.cienciaStatus === 'PENDENTE') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium border border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300">
        <AlertTriangle className="w-3 h-3" aria-hidden="true" />
        Ciência pendente
      </span>
    );
  }
  return null;
}

function TemaCard({ tema }: { tema: TemaHubCardDTO }) {
  return (
    <article className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-5 shadow-sm hover:border-blue-500/40 transition-colors flex flex-col justify-between gap-4">
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={`px-2 py-0.5 rounded-full border text-[11px] font-semibold ${impactoBadgeClass(
                tema.impacto
              )}`}
            >
              Impacto {tema.impacto}
            </span>
            <span className="px-2 py-0.5 rounded-full border border-slate-200 dark:border-slate-700 text-[11px] font-mono text-slate-600 dark:text-slate-300">
              {tema.categoria}
            </span>
            <span className="px-2 py-0.5 rounded-full border border-slate-200 dark:border-slate-700 text-[11px] font-mono text-slate-500 dark:text-slate-400">
              v{tema.versao}
            </span>
          </div>
          {cienciaBadge(tema)}
        </div>

        <div>
          <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 leading-snug">
            {tema.titulo}
          </h3>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-1.5 line-clamp-3 leading-relaxed">
            {tema.resumo}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          {tema.departamentoNomes.map((dep) => (
            <span
              key={`${tema.id}-${dep}`}
              className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300"
            >
              {dep}
            </span>
          ))}
          {tema.dataEfeito && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-blue-500/10 text-blue-700 dark:text-blue-300 font-mono">
              <CalendarClock className="w-3 h-3" aria-hidden="true" />
              Vigência: {tema.dataEfeito.split('-').reverse().join('/')}
            </span>
          )}
        </div>
      </div>

      <div className="flex items-center justify-between pt-3 border-t border-slate-100 dark:border-slate-800 text-xs">
        <span className="text-slate-500 dark:text-slate-400">
          {tema.modulosCount} módulos • {tema.normasCount} normas
          {tema.ferramentas.length > 0 ? ' • Ferramenta interativa' : ''}
        </span>
        <Link
          href={`/aprenda-mais/${tema.slug}`}
          className="inline-flex items-center gap-1 font-semibold text-blue-600 dark:text-blue-400 hover:underline"
        >
          Abrir tema
          <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
        </Link>
      </div>
    </article>
  );
}

export function AprendaMaisHubClient({
  initialHub,
  initialNormas,
  canCurate,
  canCrossDepartments,
}: AprendaMaisHubClientProps) {
  const [hub, setHub] = useState<HubDataResult>(initialHub);
  const [scopeMode, setScopeMode] = useState<'MEU' | 'TODOS'>('MEU');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function handleScopeSwitch(nextScope: 'MEU' | 'TODOS') {
    if (nextScope === scopeMode) return;
    setScopeMode(nextScope);
    if (!canCrossDepartments) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch(
        `/api/aprenda-mais/temas?allDepartments=${nextScope === 'TODOS' ? 'true' : 'false'}`
      );
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Erro ao carregar temas.');
      }
      setHub({
        departamentos: data.departamentos,
        userDepartamento: data.userDepartamento,
        temas: data.temas,
        novos30d: data.novos30d,
        emBreve: data.emBreve,
        pendentesCiencia: data.pendentesCiencia,
        arquivados: data.arquivados,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao atualizar lista de temas.');
    } finally {
      setLoading(false);
    }
  }

  const normalizedQuery = search.trim().toLowerCase();
  const filteredTemas = useMemo(() => {
    if (!normalizedQuery) return hub.temas;
    return hub.temas.filter((t) => {
      const text = `${t.titulo} ${t.resumo} ${t.categoria} ${t.departamentoNomes.join(' ')}`.toLowerCase();
      return text.includes(normalizedQuery);
    });
  }, [hub.temas, normalizedQuery]);

  const novosSet = useMemo(() => new Set(hub.novos30d.map((t) => t.id)), [hub.novos30d]);
  const emBreveSet = useMemo(() => new Set(hub.emBreve.map((t) => t.id)), [hub.emBreve]);

  return (
    <div className="max-w-7xl mx-auto p-4 sm:p-6 space-y-6">
      <AprendaMaisShellBanner
        title="Hub de Capacitação e Atualizações Normativas"
        subtitle="Novos temas fiscais, registrais e operacionais que afetam o andamento dos departamentos do 7º RI, com módulos didáticos, ferramentas práticas e confirmação de ciência."
        activeSection="hub"
        canCurate={canCurate}
      />

      {hub.pendentesCiencia.length > 0 && (
        <section
          aria-labelledby="ttl-pendentes"
          className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
        >
          <div className="space-y-1">
            <h2
              id="ttl-pendentes"
              className="text-sm font-bold text-amber-800 dark:text-amber-300 flex items-center gap-2"
            >
              <AlertTriangle className="w-4 h-4" aria-hidden="true" />
              Você possui {hub.pendentesCiencia.length} tema(s) pendente(s) de ciência
            </h2>
            <p className="text-xs text-amber-900/80 dark:text-amber-200/80">
              Leia os módulos aplicáveis ao seu departamento e confirme a leitura para gerar seu
              comprovante em PDF.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {hub.pendentesCiencia.slice(0, 3).map((t) => (
              <Link
                key={`pend-${t.id}`}
                href={`/aprenda-mais/${t.slug}`}
                className="px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold transition-colors"
              >
                Ler: {t.titulo}
              </Link>
            ))}
          </div>
        </section>
      )}

      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-lg">
          <Search
            className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
            aria-hidden="true"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Buscar temas por título, resumo ou departamento"
            placeholder="Buscar temas (ex.: Reforma Tributária, Jan/2027, Financeiro)..."
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/40"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Departamento atual:{' '}
            <strong className="text-slate-800 dark:text-slate-200">
              {hub.userDepartamento?.nome || 'Todos (sem vínculo específico)'}
            </strong>
          </span>
          {canCrossDepartments && (
            <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-700 p-0.5 bg-slate-100 dark:bg-slate-900">
              <button
                type="button"
                aria-pressed={scopeMode === 'MEU'}
                onClick={() => handleScopeSwitch('MEU')}
                className={`px-3 py-1 rounded-lg text-xs font-medium transition-colors ${
                  scopeMode === 'MEU'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Meu departamento
              </button>
              <button
                type="button"
                aria-pressed={scopeMode === 'TODOS'}
                onClick={() => handleScopeSwitch('TODOS')}
                className={`px-3 py-1 rounded-lg text-xs font-medium transition-colors ${
                  scopeMode === 'TODOS'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Todos os departamentos
              </button>
            </div>
          )}
        </div>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-sm text-rose-700 dark:text-rose-300"
        >
          {errorMsg}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-[1fr_340px] gap-6 items-start">
        <div className="space-y-6">
          {loading ? (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-8 text-center text-sm text-slate-500">
              Carregando temas do departamento...
            </div>
          ) : filteredTemas.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/50 p-8 text-center space-y-2">
              <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                Nenhum tema publicado encontrado para o filtro atual.
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Temas direcionados a outros departamentos permanecem ocultos conforme as regras de
                visibilidade.
              </p>
            </div>
          ) : (
            <>
              {(hub.novos30d.length > 0 || hub.emBreve.length > 0) && !normalizedQuery && (
                <div className="grid sm:grid-cols-2 gap-4">
                  <div className="rounded-xl border border-blue-500/30 bg-blue-500/5 p-4">
                    <p className="text-xs font-bold uppercase tracking-wide text-blue-700 dark:text-blue-300 flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                      Novos (30 dias)
                    </p>
                    <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-1">
                      {hub.novos30d.length}
                    </p>
                  </div>
                  <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-4">
                    <p className="text-xs font-bold uppercase tracking-wide text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
                      <CalendarClock className="w-3.5 h-3.5" aria-hidden="true" />
                      Entram em vigor em breve
                    </p>
                    <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-1">
                      {hub.emBreve.length}
                    </p>
                  </div>
                </div>
              )}

              <section aria-labelledby="ttl-publicados" className="space-y-3">
                <h2
                  id="ttl-publicados"
                  className="text-sm font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400"
                >
                  Temas Publicados ({filteredTemas.length})
                </h2>
                <div className="grid md:grid-cols-2 gap-4">
                  {filteredTemas.map((tema) => (
                    <div key={tema.id} className="relative">
                      {(novosSet.has(tema.id) || emBreveSet.has(tema.id)) && (
                        <div className="sr-only">
                          {novosSet.has(tema.id) ? 'Publicado recentemente' : ''}{' '}
                          {emBreveSet.has(tema.id) ? 'Entra em vigor em breve' : ''}
                        </div>
                      )}
                      <TemaCard tema={tema} />
                    </div>
                  ))}
                </div>
              </section>
            </>
          )}

          {hub.arquivados.length > 0 && (
            <section aria-labelledby="ttl-arquivo" className="space-y-3 pt-2">
              <h2
                id="ttl-arquivo"
                className="text-sm font-semibold uppercase tracking-wide text-slate-500 flex items-center gap-1.5"
              >
                <Archive className="w-4 h-4" aria-hidden="true" />
                Arquivo ({hub.arquivados.length})
              </h2>
              <div className="grid md:grid-cols-2 gap-4 opacity-80">
                {hub.arquivados.map((tema) => (
                  <TemaCard key={`arq-${tema.id}`} tema={tema} />
                ))}
              </div>
            </section>
          )}
        </div>

        <aside
          aria-labelledby="ttl-radar-lateral"
          className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-5 space-y-4 lg:sticky lg:top-20"
        >
          <div className="flex items-center justify-between">
            <h2
              id="ttl-radar-lateral"
              className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2"
            >
              <span className="w-2 h-2 rounded-full bg-emerald-500" aria-hidden="true" />
              Radar Normativo
            </h2>
            <Link
              href="/aprenda-mais/radar"
              className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
            >
              Ver todas
            </Link>
          </div>

          {initialNormas.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Nenhuma norma registrada até o momento.
            </p>
          ) : (
            <ul className="space-y-3">
              {initialNormas.slice(0, 6).map((norma) => (
                <li
                  key={norma.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 p-3 space-y-1.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                      {norma.titulo}
                    </span>
                    <span
                      className={`shrink-0 px-1.5 py-0.5 rounded font-mono text-[10px] border ${
                        norma.status === 'VALIDADO'
                          ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                          : 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                      }`}
                    >
                      {norma.status}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">{norma.orgao}</p>
                  <a
                    href={norma.fonteUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] text-blue-600 dark:text-blue-400 hover:underline"
                  >
                    Fonte oficial
                    <ExternalLink className="w-3 h-3" aria-hidden="true" />
                  </a>
                </li>
              ))}
            </ul>
          )}
        </aside>
      </div>

      <AprendaMaisLegalFooter />
    </div>
  );
}
