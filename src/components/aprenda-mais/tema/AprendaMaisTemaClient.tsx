'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Download,
  ExternalLink,
  FileCheck2,
  HelpCircle,
  Loader2,
  MessageSquareText,
  RotateCcw,
  Send,
  ShieldAlert,
} from 'lucide-react';
import { getRegisteredFerramentas } from '@/lib/aprenda-mais/ferramentas/registry';
import type { TiraDuvidasResponse } from '@/lib/aprenda-mais/faq-engine';
import {
  formatNormaStatus,
  formatTemaCategoria,
  formatTemaImpacto,
  formatTemaStatus,
} from '@/lib/aprenda-mais/labels';
import {
  AprendaMaisLegalFooter,
  AprendaMaisShellBanner,
} from '@/components/aprenda-mais/AprendaMaisShellBanner';
import { MarkdownSafeRenderer } from '@/components/aprenda-mais/MarkdownSafeRenderer';
import {
  SimuladorFiscal7RIClient,
  type SimuladorTaxRateProp,
} from '@/components/aprenda-mais/ferramentas/SimuladorFiscal7RIClient';

export interface TemaDetailProp {
  id: string;
  slug: string;
  titulo: string;
  resumo: string;
  categoria: string;
  impacto: string;
  departamentoNomes: string[];
  dataEfeito: string | null;
  status: string;
  versao: number;
  hashConteudo: string;
  exigeCiencia: boolean;
  ferramentas: string[];
  destaques: string[];
  publicadoEm: string | null;
  curadorNome: string;
  revisadoPorNome: string | null;
  revisadoEm: string | null;
  publicadoPorNome: string | null;
  revisaoValida: boolean;
  modulos: Array<{
    id: string;
    chave: string;
    ordem: number;
    titulo: string;
    conteudoMd: string;
  }>;
  faqs: Array<{
    id: string;
    slug: string;
    pergunta: string;
  }>;
  normas: Array<{
    id: string;
    titulo: string;
    orgao: string;
    ementa: string;
    fonteUrl: string;
    status: string;
    atualizadoEm: string;
    modulosChave: string[];
    dispositivosCount?: number;
    versoes?: Array<{
      versao: number;
      coletadoEm: string;
      dispositivosAlterados: string[];
      resumoAlteracao: string | null;
    }>;
  }>;
  minhaCiencia: {
    id: string;
    dataVisualizacao: string | null;
    dataCiencia: string | null;
    comprovanteHash: string;
    qrCodeUrl: string | null;
  } | null;
  ultimaCienciaConfirmada?: {
    temaVersao: number;
    dataCiencia: string;
  } | null;
  agendaVinculos?: Array<{
    id: string;
    departamentoNome: string;
    agendaEventId: string | null;
    status: string;
  }>;
}

const sentViewKeys = new Set<string>();

interface AprendaMaisTemaClientProps {
  tema: TemaDetailProp;
  taxRates: SimuladorTaxRateProp[];
  canCurate: boolean;
}

export function AprendaMaisTemaClient({
  tema,
  taxRates,
  canCurate,
}: AprendaMaisTemaClientProps) {
  const registeredTools = React.useMemo(
    () => getRegisteredFerramentas(tema.ferramentas),
    [tema.ferramentas]
  );

  const initialTab =
    registeredTools[0]?.key ?? tema.modulos[0]?.chave ?? 'MOD_EMPTY';
  const [activeTab, setActiveTab] = useState<string>(initialTab);

  // Tira-dúvidas
  const [question, setQuestion] = useState('');
  const [asking, setAsking] = useState(false);
  const [askError, setAskError] = useState<string | null>(null);
  const [answer, setAnswer] = useState<TiraDuvidasResponse | null>(null);

  // Ciência
  const [ciencia, setCiencia] = useState(tema.minhaCiencia);
  const [confirming, setConfirming] = useState(false);
  const [cienciaError, setCienciaError] = useState<string | null>(null);

  // Progresso local de estudo e reciclagem por módulo (SSR-safe via useEffect)
  const studyStorageKey = `fiorix:aprenda-mais:study:${tema.id}:v${tema.versao}`;
  const [completedModuleKeys, setCompletedModuleKeys] = useState<string[]>([]);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(studyStorageKey);
      if (!raw) {
        setCompletedModuleKeys([]);
        return;
      }
      const parsed: unknown = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        const validKeys = new Set(tema.modulos.map((m) => m.chave));
        setCompletedModuleKeys(
          parsed.filter((k): k is string => typeof k === 'string' && validKeys.has(k))
        );
      }
    } catch {
      setCompletedModuleKeys([]);
    }
  }, [studyStorageKey, tema.modulos]);

  function persistStudyProgress(nextKeys: string[]) {
    setCompletedModuleKeys(nextKeys);
    try {
      window.localStorage.setItem(studyStorageKey, JSON.stringify(nextKeys));
    } catch {
      // Ignora indisponibilidade de storage local
    }
  }

  function toggleModuleStudied(chave: string) {
    const exists = completedModuleKeys.includes(chave);
    const next = exists
      ? completedModuleKeys.filter((k) => k !== chave)
      : [...completedModuleKeys, chave];
    persistStudyProgress(next);
  }

  function handleStartReciclagem() {
    persistStudyProgress([]);
    if (tema.modulos[0]) {
      setActiveTab(tema.modulos[0].chave);
    }
  }

  const recentlyUpdatedModuleKeys = React.useMemo(() => {
    const cutoff = Date.now() - 72 * 3_600_000;
    const keys = new Set<string>();
    for (const norma of tema.normas) {
      const hasRecentVersion = (norma.versoes ?? []).some(
        (v) => new Date(v.coletadoEm).getTime() >= cutoff
      );
      if (!hasRecentVersion) continue;
      if (norma.modulosChave.length === 0) {
        for (const m of tema.modulos) keys.add(m.chave);
      } else {
        for (const k of norma.modulosChave) keys.add(k);
      }
    }
    return keys;
  }, [tema.modulos, tema.normas]);

  const changesSinceCiencia = React.useMemo(() => {
    const refDataIso = ciencia?.dataCiencia ?? tema.ultimaCienciaConfirmada?.dataCiencia ?? null;
    const refVersao = tema.ultimaCienciaConfirmada?.temaVersao ?? null;
    if (!refDataIso) return null;

    const refTime = new Date(refDataIso).getTime();
    const normChanges: Array<{
      normaId: string;
      titulo: string;
      versao: number;
      coletadoEm: string;
      resumoAlteracao: string | null;
      dispositivosAlterados: string[];
    }> = [];

    for (const norma of tema.normas) {
      for (const v of norma.versoes ?? []) {
        if (new Date(v.coletadoEm).getTime() > refTime) {
          normChanges.push({
            normaId: norma.id,
            titulo: norma.titulo,
            versao: v.versao,
            coletadoEm: v.coletadoEm,
            resumoAlteracao: v.resumoAlteracao,
            dispositivosAlterados: v.dispositivosAlterados,
          });
        }
      }
    }

    const novaVersaoTema = Boolean(refVersao !== null && tema.versao > refVersao);
    if (!novaVersaoTema && normChanges.length === 0) return null;

    return {
      refDataIso,
      refVersao,
      novaVersaoTema,
      normChanges,
    };
  }, [ciencia?.dataCiencia, tema.normas, tema.ultimaCienciaConfirmada, tema.versao]);

  useEffect(() => {
    const viewKey = `${tema.id}:v${tema.versao}`;
    if (
      tema.status !== 'PUBLICADO' ||
      ciencia?.dataCiencia ||
      ciencia?.dataVisualizacao ||
      sentViewKeys.has(viewKey)
    ) {
      return;
    }
    sentViewKeys.add(viewKey);
    fetch('/api/aprenda-mais/ciencia', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ temaId: tema.id, action: 'VIEW', scrollPercent: 20 }),
    }).catch(() => {
      sentViewKeys.delete(viewKey);
    });
  }, [tema.id, tema.versao, tema.status, ciencia?.dataCiencia, ciencia?.dataVisualizacao]);

  async function submitQuestion(qText: string) {
    const trimmed = qText.trim();
    if (trimmed.length < 3) {
      setAskError('Digite pelo menos 3 caracteres para consultar o Tira-dúvidas.');
      return;
    }
    setQuestion(trimmed);
    setAsking(true);
    setAskError(null);
    try {
      const res = await fetch('/api/aprenda-mais/assistente', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ temaId: tema.id, pergunta: trimmed }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Erro ao consultar o Tira-dúvidas.');
      }
      setAnswer(json.resposta as TiraDuvidasResponse);
    } catch (err) {
      setAskError(err instanceof Error ? err.message : 'Falha na consulta.');
    } finally {
      setAsking(false);
    }
  }

  async function handleConfirmCiencia() {
    setConfirming(true);
    setCienciaError(null);
    try {
      const res = await fetch('/api/aprenda-mais/ciencia', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ temaId: tema.id, action: 'CONFIRM', scrollPercent: 100 }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Não foi possível confirmar a ciência.');
      }
      setCiencia(json.ciencia);
      window.dispatchEvent(new Event('fiorix:navigation-stats-updated'));
    } catch (err) {
      setCienciaError(err instanceof Error ? err.message : 'Erro ao registrar ciência.');
    } finally {
      setConfirming(false);
    }
  }

  const quickChips =
    tema.faqs.length > 0
      ? tema.faqs.slice(0, 4).map((f) => f.pergunta)
      : [
          'Estorno de título devolvido com nota devolutiva',
          'Base de cálculo e repasses da tabela SP',
          'Créditos de insumos 10,4%',
          'Conciliação de depósito prévio na prenotação',
        ];

  return (
    <div className="max-w-7xl mx-auto p-4 sm:p-6 space-y-6">
      <AprendaMaisShellBanner
        title={tema.titulo}
        subtitle={tema.resumo}
        activeSection="tema"
        canCurate={canCurate}
      />

      {/* Metadados e Governança */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="px-2.5 py-1 rounded-full font-semibold border border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300">
            Impacto {formatTemaImpacto(tema.impacto)}
          </span>
          <span className="px-2.5 py-1 rounded-full font-medium border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 text-slate-700 dark:text-slate-300">
            {formatTemaCategoria(tema.categoria)}
          </span>
          <span className="px-2.5 py-1 rounded-full font-mono border border-slate-200 dark:border-slate-700">
            Status: {formatTemaStatus(tema.status)} • v{tema.versao}
          </span>
          {tema.dataEfeito && (
            <span className="px-2.5 py-1 rounded-full font-mono border border-blue-500/30 bg-blue-500/10 text-blue-700 dark:text-blue-300">
              Vigência: {tema.dataEfeito.split('-').reverse().join('/')}
            </span>
          )}
          {tema.departamentoNomes.map((dep) => (
            <span
              key={dep}
              className="px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300"
            >
              {dep}
            </span>
          ))}
        </div>
        <div className="text-slate-500 dark:text-slate-400">
          Curadoria: <strong>{tema.curadorNome}</strong>
          {tema.revisadoPorNome ? (
            <>
              {' '}
              • Revisão: <strong>{tema.revisadoPorNome}</strong>
            </>
          ) : null}
          {tema.publicadoPorNome ? (
            <>
              {' '}
              • Publicação: <strong>{tema.publicadoPorNome}</strong>
            </>
          ) : null}
        </div>
        {(() => {
          const ativos = (tema.agendaVinculos ?? []).filter(
            (v) => v.status === 'ATIVO' && v.agendaEventId
          );
          if (ativos.length === 0) return null;
          const deptList = ativos
            .map((v) => (v.departamentoNome === '*' ? 'Todos os departamentos' : v.departamentoNome))
            .join(', ');
          const dataExib = tema.dataEfeito
            ? tema.dataEfeito.split('-').reverse().join('/')
            : 'publicação';
          return (
            <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-purple-500/30 bg-purple-500/10 px-2.5 py-1 font-semibold text-purple-800 dark:text-purple-200">
                📅 Na Agenda Inteligente: {deptList} em {dataExib}
              </span>
              <Link
                href="/agenda/calendario"
                className="font-semibold text-purple-700 dark:text-purple-300 hover:underline"
              >
                Ver na Agenda
              </Link>
            </div>
          );
        })()}
      </div>

      {/* O que mudou desde a sua ciência */}
      {changesSinceCiencia && (
        <section
          aria-labelledby="ttl-mudancas-ciencia"
          className="rounded-2xl border border-sky-500/40 bg-sky-500/5 p-5 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="ttl-mudancas-ciencia" className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100">
              O que mudou desde a sua última ciência
            </h2>
            <span className="text-[11px] font-mono text-sky-700 dark:text-sky-300">
              Referência:{' '}
              {new Date(changesSinceCiencia.refDataIso).toLocaleDateString('pt-BR', {
                timeZone: 'America/Sao_Paulo',
              })}
              {changesSinceCiencia.refVersao ? ` (v${changesSinceCiencia.refVersao})` : ''}
            </span>
          </div>
          {changesSinceCiencia.novaVersaoTema && (
            <p className="text-xs text-slate-700 dark:text-slate-300">
              Este tema avançou da versão <strong>v{changesSinceCiencia.refVersao}</strong> para{' '}
              <strong>v{tema.versao}</strong>. Confirme nova leitura no painel lateral.
            </p>
          )}
          {changesSinceCiencia.normChanges.length > 0 && (
            <ul className="space-y-2">
              {changesSinceCiencia.normChanges.map((ch) => (
                <li
                  key={`${ch.normaId}-v${ch.versao}`}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-3 text-xs space-y-1"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      {ch.titulo} — versão v{ch.versao}
                    </span>
                    <span className="font-mono text-[10px] text-slate-500">
                      {new Date(ch.coletadoEm).toLocaleDateString('pt-BR', {
                        timeZone: 'America/Sao_Paulo',
                      })}
                    </span>
                  </div>
                  {ch.resumoAlteracao && (
                    <p className="text-slate-600 dark:text-slate-300">{ch.resumoAlteracao}</p>
                  )}
                  {ch.dispositivosAlterados.length > 0 && (
                    <div className="flex flex-wrap gap-1 pt-0.5">
                      {ch.dispositivosAlterados.slice(0, 6).map((rot) => (
                        <span
                          key={rot}
                          className="px-1.5 py-0.5 rounded bg-sky-500/10 text-sky-800 dark:text-sky-200 font-mono text-[10px]"
                        >
                          {rot}
                        </span>
                      ))}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {/* Destaques: O que muda */}
      {tema.destaques.length > 0 && (
        <section
          aria-labelledby="ttl-destaques"
          className="rounded-2xl border border-amber-500/40 bg-amber-500/5 p-5 space-y-3"
        >
          <div className="flex items-center justify-between">
            <h2 id="ttl-destaques" className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100">
              O que muda na prática para o(s) departamento(s) afetado(s)
            </h2>
            <span className="text-[10px] font-mono px-2 py-0.5 rounded border border-amber-500/40 text-amber-700 dark:text-amber-300">
              DESTAQUES
            </span>
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {tema.destaques.map((item, idx) => (
              <div
                key={`dest-${idx}`}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/80 p-3 text-xs sm:text-sm text-slate-700 dark:text-slate-200 leading-relaxed"
              >
                {item}
              </div>
            ))}
          </div>
        </section>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-[1fr_340px] gap-6 items-start">
        <div className="space-y-6 min-w-0">
          {/* Tira-Dúvidas */}
          <section
            aria-labelledby="ttl-tira-duvidas"
            className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-5 space-y-3"
          >
            <h2
              id="ttl-tira-duvidas"
              className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2"
            >
              <MessageSquareText className="w-4 h-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
              Tira-Dúvidas do Tema
              <span className="text-[11px] font-normal text-slate-500 dark:text-slate-400">
                (baseado exclusivamente no FAQ e nas normas cadastradas)
              </span>
            </h2>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                submitQuestion(question);
              }}
              className="flex flex-col sm:flex-row gap-2"
            >
              <label htmlFor="tema-ask-input" className="sr-only">
                Pergunta sobre este tema
              </label>
              <input
                id="tema-ask-input"
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                maxLength={500}
                placeholder="Ex.: Como tratar depósito prévio ou nota devolutiva em jan/2027?"
                className="flex-1 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
              />
              <button
                type="submit"
                disabled={asking}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold disabled:opacity-50"
              >
                {asking ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : <Send className="w-4 h-4" aria-hidden="true" />}
                Consultar
              </button>
            </form>

            <div className="flex flex-wrap gap-2">
              {quickChips.map((chip) => (
                <button
                  key={chip}
                  type="button"
                  onClick={() => submitQuestion(chip)}
                  className="px-3 py-1 rounded-full border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-xs text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 text-left"
                >
                  {chip}
                </button>
              ))}
            </div>

            {askError && (
              <div
                role="alert"
                className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-700 dark:text-rose-300"
              >
                {askError}
              </div>
            )}

            {answer && (
              <div
                aria-live="polite"
                className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/40 p-4 space-y-3 text-xs sm:text-sm"
              >
                {answer.mascarouDados && (
                  <p className="text-[11px] font-mono text-amber-700 dark:text-amber-300">
                    Dados sensíveis (CPF/CNPJ/protocolo) foram mascarados automaticamente antes do processamento.
                  </p>
                )}
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                    <p className="font-semibold text-slate-900 dark:text-slate-100">
                      Resumo prático
                    </p>
                    {answer.modo && (
                      <span className="px-2 py-0.5 rounded-full font-mono text-[10px] border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300">
                        {answer.modo === 'IA_RAG_FECHADO'
                          ? 'IA · RAG Fechado'
                          : 'FAQ Determinístico'}
                      </span>
                    )}
                  </div>
                  <ul className="list-disc pl-5 space-y-1 text-slate-700 dark:text-slate-300">
                    {answer.resumoPratico.map((step, i) => (
                      <li key={`ans-step-${i}`}>{step}</li>
                    ))}
                  </ul>
                </div>

                {answer.exemploNumerico.length > 0 && (
                  <div className="rounded-lg border border-blue-500/30 bg-blue-500/10 p-3">
                    <p className="font-semibold text-blue-800 dark:text-blue-300 mb-1">
                      Exemplo numérico (calculado pelo motor fiscal)
                    </p>
                    <ul className="space-y-0.5 font-mono text-xs text-blue-900 dark:text-blue-200">
                      {answer.exemploNumerico.map((line, i) => (
                        <li key={`ans-ex-${i}`}>{line}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {answer.baseLegal.length > 0 && (
                  <div>
                    <p className="font-semibold text-slate-900 dark:text-slate-100 mb-1">
                      Base legal vinculada
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {answer.baseLegal.map((ref) => (
                        <a
                          key={ref.normaId}
                          href={ref.fonteUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-blue-600 dark:text-blue-400 hover:underline"
                        >
                          {ref.titulo}
                          {ref.rotulo ? ` · ${ref.rotulo}` : ''} ({ref.status})
                          <ExternalLink className="w-3 h-3" aria-hidden="true" />
                        </a>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Progresso do Estudo & Reciclagem */}
          {tema.modulos.length > 0 && (() => {
            const totalModules = tema.modulos.length;
            const completedCount = completedModuleKeys.length;
            const progressPercent = Math.round((completedCount / totalModules) * 100);
            const alreadyCiente = Boolean(ciencia?.dataCiencia);
            return (
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-4 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-slate-800 dark:text-slate-200 inline-flex items-center gap-1.5">
                    <BookOpen className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                    Progresso do estudo: {completedCount} de {totalModules} módulo(s) estudado(s) ({progressPercent}%)
                  </span>
                  {alreadyCiente && (
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-2 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 font-medium">
                        Ciência v{tema.versao} confirmada
                      </span>
                      <button
                        type="button"
                        onClick={handleStartReciclagem}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-indigo-500/40 bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 font-semibold transition-colors"
                      >
                        <RotateCcw className="w-3 h-3" aria-hidden="true" />
                        Iniciar reciclagem dos módulos
                      </button>
                    </div>
                  )}
                </div>
                <div
                  role="progressbar"
                  aria-label="Progresso de estudo dos módulos"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={progressPercent}
                  className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden"
                >
                  <div
                    className="h-full bg-blue-600 dark:bg-blue-500 transition-all duration-300"
                    style={{ width: `${progressPercent}%` }}
                  />
                </div>
              </div>
            );
          })()}

          {/* Abas: Módulos + Ferramentas */}
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-5 space-y-5">
            <div
              role="tablist"
              aria-label="Módulos e ferramentas do tema"
              className="flex flex-wrap gap-2 border-b border-slate-200 dark:border-slate-800 pb-3"
            >
              {tema.modulos.map((mod) => {
                const modCompleted = completedModuleKeys.includes(mod.chave);
                return (
                  <button
                    key={mod.id}
                    role="tab"
                    type="button"
                    aria-selected={activeTab === mod.chave}
                    onClick={() => setActiveTab(mod.chave)}
                    className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs sm:text-sm font-medium transition-colors ${
                      activeTab === mod.chave
                        ? 'border-blue-500 bg-blue-500/15 text-blue-700 dark:text-blue-300'
                        : 'border-transparent text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    {modCompleted && (
                      <CheckCircle2
                        className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0"
                        aria-label="Módulo estudado"
                      />
                    )}
                    <span>{mod.titulo}</span>
                    {recentlyUpdatedModuleKeys.has(mod.chave) && (
                      <span
                        aria-label="Atualizado nas últimas 72 horas"
                        className="px-1.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 text-[10px] font-semibold"
                      >
                        Atualizado agora
                      </span>
                    )}
                  </button>
                );
              })}
              {registeredTools.map((tool) => (
                <button
                  key={tool.key}
                  role="tab"
                  type="button"
                  aria-selected={activeTab === tool.key}
                  onClick={() => setActiveTab(tool.key)}
                  className={`px-3 py-2 rounded-xl border text-xs sm:text-sm font-semibold transition-colors ${
                    activeTab === tool.key
                      ? 'border-emerald-500 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                      : 'border-transparent text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {tool.abaRotulo}
                </button>
              ))}
            </div>

            {tema.modulos.map((mod, idx) => {
              if (activeTab !== mod.chave) return null;
              const isCompleted = completedModuleKeys.includes(mod.chave);
              const prevMod = idx > 0 ? tema.modulos[idx - 1] : null;
              const nextMod = idx < tema.modulos.length - 1 ? tema.modulos[idx + 1] : null;
              const firstTool = registeredTools[0] ?? null;
              return (
                <div key={`panel-${mod.id}`} role="tabpanel" className="space-y-5">
                  <MarkdownSafeRenderer markdown={mod.conteudoMd} />

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-4 border-t border-slate-200 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={() => toggleModuleStudied(mod.chave)}
                      className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-semibold transition-colors ${
                        isCompleted
                          ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                          : 'border-blue-500/40 bg-blue-500/10 hover:bg-blue-500/20 text-blue-700 dark:text-blue-300'
                      }`}
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                      {isCompleted ? 'Módulo estudado ✓' : 'Marcar módulo como estudado'}
                    </button>

                    <div className="flex flex-wrap items-center gap-2">
                      {prevMod && (
                        <button
                          type="button"
                          onClick={() => setActiveTab(prevMod.chave)}
                          className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                          Módulo anterior
                        </button>
                      )}
                      {nextMod ? (
                        <button
                          type="button"
                          onClick={() => setActiveTab(nextMod.chave)}
                          className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
                        >
                          Próximo módulo
                          <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      ) : firstTool ? (
                        <button
                          type="button"
                          onClick={() => setActiveTab(firstTool.key)}
                          className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                        >
                          Ir para ferramenta prática
                          <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      ) : null}
                    </div>
                  </div>
                </div>
              );
            })}

            {registeredTools.map((tool) =>
              activeTab === tool.key ? (
                <div key={`panel-${tool.key}`} role="tabpanel">
                  {tool.key === 'SIMULADOR_FISCAL_7RI' && (
                    <SimuladorFiscal7RIClient temaId={tema.id} taxRates={taxRates} />
                  )}
                </div>
              ) : null
            )}
          </section>
        </div>

        {/* Lateral: Ciência + Normas */}
        <aside className="space-y-4 lg:sticky lg:top-20">
          {tema.exigeCiencia && (
            <section
              id="ciencia"
              aria-labelledby="ttl-ciencia"
              className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-5 space-y-3"
            >
              <h2
                id="ttl-ciencia"
                className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2"
              >
                <FileCheck2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                Confirmação de Ciência (v{tema.versao})
              </h2>

              {ciencia?.dataCiencia ? (
                <div className="space-y-3">
                  <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3 text-xs text-emerald-900 dark:text-emerald-200 space-y-1">
                    <p className="font-semibold flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                      Ciência confirmada
                    </p>
                    <p>
                      Registrada em{' '}
                      {new Date(ciencia.dataCiencia).toLocaleString('pt-BR', {
                        timeZone: 'America/Sao_Paulo',
                      })}
                    </p>
                    <p className="font-mono text-[10px] break-all opacity-80">
                      Hash: {ciencia.comprovanteHash}
                    </p>
                  </div>
                  <div className="flex flex-col gap-2">
                    <a
                      href={`/api/aprenda-mais/ciencia?format=pdf&temaId=${encodeURIComponent(
                        tema.id
                      )}`}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                    >
                      <Download className="w-3.5 h-3.5" aria-hidden="true" />
                      Baixar Comprovante PDF
                    </a>
                    <Link
                      href={`/verifica/${ciencia.comprovanteHash}`}
                      target="_blank"
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      Verificar Autenticidade Pública
                      <ExternalLink className="w-3 h-3" aria-hidden="true" />
                    </Link>
                  </div>
                </div>
              ) : tema.status === 'PUBLICADO' ? (
                <div className="space-y-3">
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    Ao confirmar, você registra leitura formal desta versão (v{tema.versao}) com
                    hash SHA-256 e emissão imediata de comprovante em PDF.
                  </p>
                  {cienciaError && (
                    <div
                      role="alert"
                      className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-2 text-xs text-rose-700 dark:text-rose-300"
                    >
                      {cienciaError}
                    </div>
                  )}
                  <button
                    type="button"
                    disabled={confirming}
                    onClick={handleConfirmCiencia}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-semibold disabled:opacity-50"
                  >
                    {confirming ? (
                      <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                    )}
                    {confirming ? 'Registrando...' : 'Li e estou ciente'}
                  </button>
                </div>
              ) : (
                <p className="text-xs text-amber-700 dark:text-amber-300 flex items-center gap-1.5">
                  <ShieldAlert className="w-4 h-4 shrink-0" aria-hidden="true" />
                  Tema ainda não publicado — confirmação de ciência indisponível.
                </p>
              )}
            </section>
          )}

          <section
            aria-labelledby="ttl-normas-tema"
            className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-5 space-y-3"
          >
            <h2
              id="ttl-normas-tema"
              className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2"
            >
              <HelpCircle className="w-4 h-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
              Normas de Referência ({tema.normas.length})
            </h2>
            {tema.normas.length === 0 ? (
              <p className="text-xs text-slate-500">Nenhuma norma vinculada a este tema.</p>
            ) : (
              <ul className="space-y-3">
                {tema.normas.map((norma) => (
                  <li
                    key={norma.id}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 p-3 space-y-1.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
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
                    <p className="text-[11px] text-slate-600 dark:text-slate-400">
                      {norma.ementa}
                    </p>
                    <a
                      href={norma.fonteUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] text-blue-600 dark:text-blue-400 hover:underline"
                    >
                      Acessar fonte oficial
                      <ExternalLink className="w-3 h-3" aria-hidden="true" />
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </aside>
      </div>

      <AprendaMaisLegalFooter />
    </div>
  );
}
