'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  Archive,
  ArrowRight,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  Clock,
  ExternalLink,
  RotateCcw,
  Scale,
  Search,
  Sparkles,
} from 'lucide-react';
import type { HubDataResult, TemaHubCardDTO } from '@/lib/aprenda-mais/temas';
import {
  classifyHubPillars,
  formatNormaEsfera,
  formatNormaStatus,
  formatTemaCategoria,
  formatTemaImpacto,
  type HubNormaSummary,
} from '@/lib/aprenda-mais/labels';
import {
  AprendaMaisLegalFooter,
  AprendaMaisShellBanner,
} from '@/components/aprenda-mais/AprendaMaisShellBanner';

export type NormaSummaryDTO = HubNormaSummary;
type HubPillarMode = 'ESTUDAR' | 'RECICLAGEM' | 'NOVIDADES_JURIDICAS';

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

function TemaCard({
  tema,
  mode = 'ESTUDAR',
}: {
  tema: TemaHubCardDTO;
  mode?: 'ESTUDAR' | 'RECICLAGEM';
}) {
  const ultimoEstudoLabel = tema.cienciaData
    ? new Date(tema.cienciaData).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })
    : null;
  const isReciclagemCta = mode === 'RECICLAGEM' || tema.cienciaStatus === 'CIENTE';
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
              Impacto {formatTemaImpacto(tema.impacto)}
            </span>
            <span className="px-2 py-0.5 rounded-full border border-slate-200 dark:border-slate-700 text-[11px] font-medium text-slate-600 dark:text-slate-300">
              {formatTemaCategoria(tema.categoria)}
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
          {ultimoEstudoLabel && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 font-mono">
              <Clock className="w-3 h-3" aria-hidden="true" />
              Último estudo: {ultimoEstudoLabel}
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
          {isReciclagemCta ? 'Reciclar / Revisar' : 'Estudar tema'}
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
  const [pillarMode, setPillarMode] = useState<HubPillarMode>('ESTUDAR');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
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

  const pillars = useMemo(
    () =>
      classifyHubPillars({
        temas: hub.temas,
        arquivados: hub.arquivados,
        normas: initialNormas,
      }),
    [hub.temas, hub.arquivados, initialNormas]
  );

  const availableCategories = useMemo(() => {
    const set = new Set<string>();
    for (const t of pillars.paraEstudar) set.add(t.categoria);
    return Array.from(set);
  }, [pillars.paraEstudar]);

  const normalizedQuery = search.trim().toLowerCase();

  function matchesSearch(t: TemaHubCardDTO): boolean {
    if (!normalizedQuery) return true;
    const text = `${t.titulo} ${t.resumo} ${t.categoria} ${formatTemaCategoria(
      t.categoria
    )} ${t.departamentoNomes.join(' ')}`.toLowerCase();
    return text.includes(normalizedQuery);
  }

  const filteredEstudar = useMemo(() => {
    return pillars.paraEstudar.filter((t) => {
      if (categoryFilter !== 'ALL' && t.categoria !== categoryFilter) return false;
      return matchesSearch(t);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pillars.paraEstudar, categoryFilter, normalizedQuery]);

  const filteredReciclagem = useMemo(() => {
    return pillars.reciclagemTemas.filter((t) => matchesSearch(t));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pillars.reciclagemTemas, normalizedQuery]);

  const filteredNovidadesTemas = useMemo(() => {
    return pillars.novidadesJuridicasTemas.filter((t) => matchesSearch(t));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pillars.novidadesJuridicasTemas, normalizedQuery]);

  const filteredNovidadesNormas = useMemo(() => {
    if (!normalizedQuery) return pillars.novidadesJuridicasNormas;
    return pillars.novidadesJuridicasNormas.filter((n) => {
      const text = `${n.titulo} ${n.orgao} ${n.esfera} ${formatNormaEsfera(n.esfera)} ${n.ementa}`.toLowerCase();
      return text.includes(normalizedQuery);
    });
  }, [pillars.novidadesJuridicasNormas, normalizedQuery]);

  const novosSet = useMemo(() => new Set(hub.novos30d.map((t) => t.id)), [hub.novos30d]);
  const emBreveSet = useMemo(() => new Set(hub.emBreve.map((t) => t.id)), [hub.emBreve]);

  return (
    <div className="max-w-7xl mx-auto p-4 sm:p-6 space-y-6">
      <AprendaMaisShellBanner
        title="Aprenda Mais — Estudos, Reciclagem e Novidades Jurídicas"
        subtitle="Espaço dos colaboradores do 7º RI para estudar trilhas de conhecimento, fazer reciclagem do aprendizado e acompanhar novidades jurídicas cartorárias (CNJ, CGJ-SP, TJSP e legislação aplicável)."
        activeSection="hub"
        canCurate={canCurate}
      />

      {/* Três Pilares do Aprenda Mais */}
      <section aria-label="Pilares de aprendizado e atualização" className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <button
          type="button"
          aria-pressed={pillarMode === 'ESTUDAR'}
          onClick={() => setPillarMode('ESTUDAR')}
          className={`text-left rounded-2xl border p-4 transition-all ${
            pillarMode === 'ESTUDAR'
              ? 'border-blue-500 bg-blue-500/10 shadow-sm ring-1 ring-blue-500/30'
              : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 hover:border-blue-500/40'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-2 text-sm font-bold text-blue-700 dark:text-blue-300">
              <BookOpen className="w-4 h-4" aria-hidden="true" />
              Estudar
            </span>
            <span className="px-2 py-0.5 rounded-full text-[11px] font-mono bg-blue-500/15 text-blue-700 dark:text-blue-300">
              {pillars.paraEstudar.length} tema(s)
            </span>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-300 mt-1.5 leading-relaxed">
            Trilhas guiadas por módulos, ferramentas práticas e tira-dúvidas do cartório.
            {pillars.pendentesOuNovosCount > 0
              ? ` (${pillars.pendentesOuNovosCount} pendente(s)/novo(s))`
              : ''}
          </p>
        </button>

        <button
          type="button"
          aria-pressed={pillarMode === 'RECICLAGEM'}
          onClick={() => setPillarMode('RECICLAGEM')}
          className={`text-left rounded-2xl border p-4 transition-all ${
            pillarMode === 'RECICLAGEM'
              ? 'border-indigo-500 bg-indigo-500/10 shadow-sm ring-1 ring-indigo-500/30'
              : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 hover:border-indigo-500/40'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-2 text-sm font-bold text-indigo-700 dark:text-indigo-300">
              <RotateCcw className="w-4 h-4" aria-hidden="true" />
              Reciclagem do Aprendizado
            </span>
            <span className="px-2 py-0.5 rounded-full text-[11px] font-mono bg-indigo-500/15 text-indigo-700 dark:text-indigo-300">
              {pillars.reciclagemTemas.length} tema(s)
            </span>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-300 mt-1.5 leading-relaxed">
            Reveja temas já estudados, refaça módulos passo a passo e fixe os procedimentos do 7º RI.
          </p>
        </button>

        <button
          type="button"
          aria-pressed={pillarMode === 'NOVIDADES_JURIDICAS'}
          onClick={() => setPillarMode('NOVIDADES_JURIDICAS')}
          className={`text-left rounded-2xl border p-4 transition-all ${
            pillarMode === 'NOVIDADES_JURIDICAS'
              ? 'border-emerald-500 bg-emerald-500/10 shadow-sm ring-1 ring-emerald-500/30'
              : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 hover:border-emerald-500/40'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-2 text-sm font-bold text-emerald-700 dark:text-emerald-300">
              <Scale className="w-4 h-4" aria-hidden="true" />
              Novidades Jurídicas
            </span>
            <span className="px-2 py-0.5 rounded-full text-[11px] font-mono bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
              {pillars.novidadesJuridicasNormas.length} norma(s)
            </span>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-300 mt-1.5 leading-relaxed">
            Provimentos do CNJ, CGJ-SP, leis e atualizações registrais/tributárias monitoradas.
          </p>
        </button>
      </section>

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
          {pillarMode === 'ESTUDAR' && availableCategories.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filtrar por área de estudo">
              <button
                type="button"
                aria-pressed={categoryFilter === 'ALL'}
                onClick={() => setCategoryFilter('ALL')}
                className={`px-3 py-1 rounded-full border text-xs font-medium transition-colors ${
                  categoryFilter === 'ALL'
                    ? 'border-blue-500 bg-blue-500/15 text-blue-700 dark:text-blue-300'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                Todas as áreas
              </button>
              {availableCategories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  aria-pressed={categoryFilter === cat}
                  onClick={() => setCategoryFilter(cat)}
                  className={`px-3 py-1 rounded-full border text-xs font-medium transition-colors ${
                    categoryFilter === cat
                      ? 'border-blue-500 bg-blue-500/15 text-blue-700 dark:text-blue-300'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {formatTemaCategoria(cat)}
                </button>
              ))}
            </div>
          )}

          {loading ? (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-8 text-center text-sm text-slate-500">
              Carregando temas do departamento...
            </div>
          ) : pillarMode === 'ESTUDAR' ? (
            filteredEstudar.length === 0 ? (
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
                {(hub.novos30d.length > 0 || hub.emBreve.length > 0) && !normalizedQuery && categoryFilter === 'ALL' && (
                  <div className="grid sm:grid-cols-2 gap-4">
                    <div className="rounded-xl border border-blue-500/30 bg-blue-500/5 p-4">
                      <p className="text-xs font-bold uppercase tracking-wide text-blue-700 dark:text-blue-300 flex items-center gap-1.5">
                        <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                        Novos para estudo (30 dias)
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
                    Trilhas Disponíveis para Estudo ({filteredEstudar.length})
                  </h2>
                  <div className="grid md:grid-cols-2 gap-4">
                    {filteredEstudar.map((tema) => (
                      <div key={tema.id} className="relative">
                        {(novosSet.has(tema.id) || emBreveSet.has(tema.id)) && (
                          <div className="sr-only">
                            {novosSet.has(tema.id) ? 'Publicado recentemente' : ''}{' '}
                            {emBreveSet.has(tema.id) ? 'Entra em vigor em breve' : ''}
                          </div>
                        )}
                        <TemaCard tema={tema} mode="ESTUDAR" />
                      </div>
                    ))}
                  </div>
                </section>
              </>
            )
          ) : pillarMode === 'RECICLAGEM' ? (
            <section aria-labelledby="ttl-reciclagem" className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2
                  id="ttl-reciclagem"
                  className="text-sm font-semibold uppercase tracking-wide text-indigo-700 dark:text-indigo-300 flex items-center gap-1.5"
                >
                  <RotateCcw className="w-4 h-4" aria-hidden="true" />
                  Reciclagem do Aprendizado ({filteredReciclagem.length})
                </h2>
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  Temas já concluídos ou arquivados para revisão periódica
                </span>
              </div>

              {filteredReciclagem.length === 0 ? (
                <div className="rounded-2xl border border-indigo-500/30 bg-indigo-500/5 p-8 text-center space-y-3">
                  <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                    Você ainda não concluiu nenhum tema para reciclagem neste filtro.
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-400 max-w-md mx-auto">
                    Estude os módulos de um tema disponível e confirme sua leitura para que ele
                    passe a compor sua biblioteca de reciclagem periódica.
                  </p>
                  <button
                    type="button"
                    onClick={() => setPillarMode('ESTUDAR')}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
                  >
                    <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
                    Ir para trilhas de estudo
                  </button>
                </div>
              ) : (
                <div className="grid md:grid-cols-2 gap-4">
                  {filteredReciclagem.map((tema) => (
                    <TemaCard key={`rec-${tema.id}`} tema={tema} mode="RECICLAGEM" />
                  ))}
                </div>
              )}
            </section>
          ) : (
            <section aria-labelledby="ttl-novidades-juridicas" className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2
                  id="ttl-novidades-juridicas"
                  className="text-sm font-semibold uppercase tracking-wide text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5"
                >
                  <Scale className="w-4 h-4" aria-hidden="true" />
                  Novidades Jurídicas Cartorárias
                </h2>
                <Link
                  href="/aprenda-mais/radar"
                  className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                >
                  Abrir Radar Normativo completo →
                </Link>
              </div>

              <div className="space-y-3">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Temas Jurídicos, Registrais e Fiscais ({filteredNovidadesTemas.length})
                </h3>
                {filteredNovidadesTemas.length === 0 ? (
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-5 text-xs text-slate-500">
                    Nenhum tema jurídico/cartorário publicado encontrado para os filtros atuais.
                  </div>
                ) : (
                  <div className="grid md:grid-cols-2 gap-4">
                    {filteredNovidadesTemas.map((tema) => (
                      <TemaCard key={`jur-${tema.id}`} tema={tema} mode="ESTUDAR" />
                    ))}
                  </div>
                )}
              </div>

              <div className="space-y-3">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Atos e Legislação Monitorados ({filteredNovidadesNormas.length})
                </h3>
                {filteredNovidadesNormas.length === 0 ? (
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-5 text-xs text-slate-500">
                    Nenhuma norma encontrada para a busca atual.
                  </div>
                ) : (
                  <div className="grid md:grid-cols-2 gap-3">
                    {filteredNovidadesNormas.slice(0, 8).map((norma) => (
                      <article
                        key={`nj-${norma.id}`}
                        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-4 space-y-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="px-2 py-0.5 rounded-md bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-[11px] font-semibold">
                            {formatNormaEsfera(norma.esfera)}
                          </span>
                          <span
                            className={`shrink-0 px-2 py-0.5 rounded font-mono text-[10px] border ${
                              norma.status === 'VALIDADO'
                                ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                                : 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                            }`}
                          >
                            {formatNormaStatus(norma.status)}
                          </span>
                        </div>
                        <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                          {norma.titulo}
                        </h4>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          {norma.orgao}
                          {norma.dataPublicacao
                            ? ` • ${norma.dataPublicacao.split('-').reverse().join('/')}`
                            : ''}
                        </p>
                        <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2 leading-relaxed">
                          {norma.ementa}
                        </p>
                        <a
                          href={norma.fonteUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
                        >
                          Fonte oficial
                          <ExternalLink className="w-3 h-3" aria-hidden="true" />
                        </a>
                      </article>
                    ))}
                  </div>
                )}
              </div>
            </section>
          )}

          {pillarMode === 'ESTUDAR' && hub.arquivados.length > 0 && (
            <section aria-labelledby="ttl-arquivo" className="space-y-3 pt-2">
              <h2
                id="ttl-arquivo"
                className="text-sm font-semibold uppercase tracking-wide text-slate-500 flex items-center gap-1.5"
              >
                <Archive className="w-4 h-4" aria-hidden="true" />
                Acervo para Reciclagem / Arquivo ({hub.arquivados.length})
              </h2>
              <div className="grid md:grid-cols-2 gap-4 opacity-85">
                {hub.arquivados.map((tema) => (
                  <TemaCard key={`arq-${tema.id}`} tema={tema} mode="RECICLAGEM" />
                ))}
              </div>
            </section>
          )}
        </div>

        <aside
          aria-labelledby="ttl-radar-lateral"
          className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-5 space-y-4 lg:sticky lg:top-20"
        >
          <div className="flex items-center justify-between gap-2">
            <h2
              id="ttl-radar-lateral"
              className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2"
            >
              <span className="w-2 h-2 rounded-full bg-emerald-500" aria-hidden="true" />
              Novidades Jurídicas Cartorárias
            </h2>
            <Link
              href="/aprenda-mais/radar"
              className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline shrink-0"
            >
              Ver radar completo
            </Link>
          </div>

          {pillars.novidadesJuridicasNormas.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Nenhuma norma registrada até o momento.
            </p>
          ) : (
            <ul className="space-y-3">
              {pillars.novidadesJuridicasNormas.slice(0, 6).map((norma) => (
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
                      {formatNormaStatus(norma.status)}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {formatNormaEsfera(norma.esfera)} • {norma.orgao}
                  </p>
                  <p className="text-[11px] text-slate-600 dark:text-slate-300 line-clamp-2">
                    {norma.ementa}
                  </p>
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
