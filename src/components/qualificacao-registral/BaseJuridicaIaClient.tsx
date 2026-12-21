'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  Database,
  ExternalLink,
  Loader2,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import {
  TIPO_NORMA_LABELS,
  type FiorixIaEstatisticasDTO,
  type FiorixIaNormaResumoDTO,
  type FiorixIaRespostaAssistenteDTO,
  type StatusNormaFiorixIa,
  type TipoNormaFiorixIa,
} from '@/lib/qualificacao-registral/fiorix-ia-corpus';

interface BaseJuridicaIaClientProps {
  statsIniciais: FiorixIaEstatisticasDTO;
  normasIniciais: FiorixIaNormaResumoDTO[];
  canSincronizar: boolean;
}

const PERGUNTAS_RAPIDAS = [
  'Prazo de prenotação e prioridade LRP',
  'Outorga conjugal e poderes de procuração',
  'ITNs 001 a 004 e Mapa Registral',
  'Reforma Tributária 2027, CIB e SINTER',
] as const;

function statusNormaBadge(status: StatusNormaFiorixIa): { label: string; cls: string } {
  switch (status) {
    case 'VIGENTE':
      return {
        label: 'Vigente',
        cls: 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300',
      };
    case 'REVOGADO':
      return {
        label: 'Revogada',
        cls: 'border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300',
      };
    case 'SUSPENSO':
      return {
        label: 'Suspensa',
        cls: 'border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300',
      };
    default:
      return {
        label: 'A Validar',
        cls: 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300',
      };
  }
}

export function BaseJuridicaIaClient({
  statsIniciais,
  normasIniciais,
  canSincronizar,
}: BaseJuridicaIaClientProps) {
  const [stats, setStats] = useState<FiorixIaEstatisticasDTO>(statsIniciais);
  const [normas, setNormas] = useState<FiorixIaNormaResumoDTO[]>(normasIniciais);
  const [sincronizando, setSincronizando] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  // Consultor Closed-Book
  const [pergunta, setPergunta] = useState('');
  const [tipoFiltroConsulta, setTipoFiltroConsulta] = useState<'' | TipoNormaFiorixIa>('');
  const [incluirRevogadas, setIncluirRevogadas] = useState(false);
  const [consultando, setConsultando] = useState(false);
  const [resposta, setResposta] = useState<FiorixIaRespostaAssistenteDTO | null>(null);

  // Filtro do Acervo
  const [buscaAcervo, setBuscaAcervo] = useState('');
  const [tipoAcervo, setTipoAcervo] = useState<'' | TipoNormaFiorixIa>('');

  const normasFiltradas = useMemo(() => {
    const q = buscaAcervo.trim().toLowerCase();
    return normas.filter((n) => {
      if (tipoAcervo && n.tipoNorma !== tipoAcervo) return false;
      if (!q) return true;
      return (
        n.identificacao.toLowerCase().includes(q) ||
        n.titulo.toLowerCase().includes(q) ||
        (n.resumoExecutivo || '').toLowerCase().includes(q)
      );
    });
  }, [buscaAcervo, normas, tipoAcervo]);

  const consultar = async (perguntaOverride?: string) => {
    const q = (perguntaOverride ?? pergunta).trim();
    if (q.length < 3 || consultando) return;
    if (perguntaOverride) setPergunta(perguntaOverride);
    setConsultando(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/qualificacao-registral/assistente-ia', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'consultar',
          pergunta: q,
          tipoNorma: tipoFiltroConsulta || null,
          incluirRevogadas,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || !body?.ok || !body?.resposta) {
        setFeedback({ kind: 'err', text: body?.error || 'Falha ao consultar a base fiorix_ia.' });
        return;
      }
      setResposta(body.resposta as FiorixIaRespostaAssistenteDTO);
    } catch {
      setFeedback({ kind: 'err', text: 'Erro de comunicação ao consultar o assistente jurídico.' });
    } finally {
      setConsultando(false);
    }
  };

  const sincronizar = async () => {
    if (sincronizando) return;
    setSincronizando(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/qualificacao-registral/assistente-ia', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'sincronizar' }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || !body?.ok) {
        setFeedback({ kind: 'err', text: body?.error || 'Não foi possível sincronizar a base fiorix_ia.' });
        return;
      }
      if (body.stats) setStats(body.stats as FiorixIaEstatisticasDTO);
      if (Array.isArray(body.normas)) setNormas(body.normas as FiorixIaNormaResumoDTO[]);
      const sync = body.sync as {
        normasSincronizadas?: number;
        embeddingsGerados?: number;
        avisoSemChave?: string | null;
      };
      setFeedback({
        kind: 'ok',
        text: `Sincronização concluída: ${sync.normasSincronizadas ?? 0} norma(s) do Radar atualizada(s), ${sync.embeddingsGerados ?? 0} embedding(s) gerado(s).${
          sync.avisoSemChave ? ` (${sync.avisoSemChave})` : ''
        }`,
      });
    } catch {
      setFeedback({ kind: 'err', text: 'Erro de rede ao sincronizar fiorix_ia.' });
    } finally {
      setSincronizando(false);
    }
  };

  return (
    <div className="mx-auto max-w-[1440px] space-y-4 p-4 sm:p-6">
      <div
        role="banner"
        className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between dark:border-white/10 dark:bg-[#0B1020]"
      >
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
            <Sparkles className="h-3.5 w-3.5" />
            <span>Qualificação Registral · Motor Vetorial fiorix_ia</span>
          </div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">
            Base Jurídica IA
          </h1>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
            <span className="rounded-full border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-[10.5px] font-semibold text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300">
              PostgreSQL + pgvector HNSW + FTS + RRF
            </span>
            <span>Isolado do SRVSQL e do SRVSIPLANIA · Closed-Book com citação de fonte</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/qualificacao-registral"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-white/10 dark:bg-white/5 dark:text-slate-200"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Mesa de Qualificação</span>
          </Link>
          <Link
            href="/qualificacao-registral/modelos-nota"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-white/10 dark:bg-white/5 dark:text-slate-200"
          >
            <BookOpen className="h-3.5 w-3.5" />
            <span>Modelos de Nota</span>
          </Link>
          {canSincronizar && (
            <button
              type="button"
              disabled={sincronizando}
              onClick={() => void sincronizar()}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${sincronizando ? 'animate-spin' : ''}`} />
              <span>Sincronizar Radar &amp; Vetores</span>
            </button>
          )}
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-white/10 dark:bg-[#0B1020]">
          <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            Normas Vigentes
          </div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-2xl font-bold tabular-nums text-emerald-700 dark:text-emerald-300">
              {stats.normasVigentes}
            </span>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              de {stats.totalNormas} no total
            </span>
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-white/10 dark:bg-[#0B1020]">
          <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            Dispositivos Indexados
          </div>
          <div className="mt-1 text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
            {stats.totalChunks}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-white/10 dark:bg-[#0B1020]">
          <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            Cobertura Vetorial (pgvector)
          </div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-2xl font-bold tabular-nums text-indigo-700 dark:text-indigo-300">
              {stats.chunksComEmbedding}/{stats.totalChunks}
            </span>
            <span className="text-[10.5px] font-semibold text-slate-500 dark:text-slate-400">
              {stats.pgvectorInstalado ? 'pgvector ativo' : 'inativo'}
            </span>
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-white/10 dark:bg-[#0B1020]">
          <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            Consultas Auditadas
          </div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
              {stats.totalConsultasAuditadas}
            </span>
            <span className="text-[10.5px] text-slate-500 dark:text-slate-400">
              {stats.llmConfigurado ? 'LLM ativo' : 'FTS fechado'}
            </span>
          </div>
        </div>
      </div>

      {!stats.embeddingProviderConfigurado && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            <strong>Modo FTS Determinístico ativo:</strong> nenhuma chave <code>GEMINI_API_KEY</code> ou{' '}
            <code>OPENAI_API_KEY</code> está configurada neste ambiente. O índice{' '}
            <code>extensions.vector(768)</code> HNSW já está pronto no PostgreSQL; basta configurar a chave na Vercel e clicar em <strong>Sincronizar Radar &amp; Vetores</strong> para ativar busca semântica híbrida + LLM.
          </span>
        </div>
      )}

      {feedback && (
        <div
          className={`flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2 text-xs font-medium ${
            feedback.kind === 'ok'
              ? 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-200'
              : 'border-rose-300 bg-rose-50 text-rose-900 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-200'
          }`}
        >
          <span>{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="cursor-pointer rounded p-0.5 opacity-70 hover:opacity-100"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Consultor Jurídico Registral */}
      <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/10 dark:bg-[#0B1020]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Consultor Jurídico Registral (Closed-Book)
            </h2>
          </div>
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            Responde exclusivamente com fontes oficiais indexadas
          </span>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void consultar();
          }}
          className="flex flex-col gap-2 sm:flex-row"
        >
          <input
            type="text"
            value={pergunta}
            onChange={(e) => setPergunta(e.target.value)}
            placeholder="Ex.: Quais os efeitos de um protocolo anterior em aberto sobre a mesma matrícula?"
            className="flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-white/10 dark:bg-white/5 dark:text-white"
          />
          <select
            value={tipoFiltroConsulta}
            onChange={(e) => setTipoFiltroConsulta(e.target.value as '' | TipoNormaFiorixIa)}
            className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs text-slate-800 dark:border-white/10 dark:bg-white/5 dark:text-slate-200"
          >
            <option value="">Todas as fontes</option>
            {(Object.keys(TIPO_NORMA_LABELS) as TipoNormaFiorixIa[]).map((t) => (
              <option key={t} value={t}>
                {TIPO_NORMA_LABELS[t]}
              </option>
            ))}
          </select>
          <button
            type="submit"
            disabled={consultando || pergunta.trim().length < 3}
            className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            {consultando ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Send className="h-3.5 w-3.5" />
            )}
            <span>Consultar</span>
          </button>
        </form>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1.5">
            {PERGUNTAS_RAPIDAS.map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => void consultar(q)}
                className="cursor-pointer rounded-full border border-indigo-200 bg-indigo-50/80 px-2.5 py-1 text-[11px] font-medium text-indigo-800 hover:bg-indigo-100 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-200"
              >
                {q}
              </button>
            ))}
          </div>
          <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-400">
            <input
              type="checkbox"
              checked={incluirRevogadas}
              onChange={(e) => setIncluirRevogadas(e.target.checked)}
              className="h-3.5 w-3.5 accent-indigo-600"
            />
            <span>Incluir normas revogadas (tempus regit actum)</span>
          </label>
        </div>

        {resposta && (
          <div className="space-y-3 rounded-xl border border-indigo-200 bg-indigo-50/50 p-4 dark:border-indigo-500/30 dark:bg-indigo-500/10">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[10.5px]">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="rounded-full bg-indigo-600 px-2 py-0.5 font-bold text-white">
                  {resposta.modoBusca === 'HIBRIDO_PGVECTOR_RRF'
                    ? 'Híbrido pgvector + RRF'
                    : 'FTS Determinístico'}
                </span>
                <span className="font-mono text-slate-600 dark:text-slate-300">
                  {resposta.modeloLlm}
                </span>
              </div>
              <span className="font-mono text-slate-500 dark:text-slate-400">
                {resposta.duracaoMs} ms
              </span>
            </div>

            <p className="text-xs leading-relaxed text-slate-900 dark:text-white">
              {resposta.respostaObjetiva}
            </p>

            {resposta.pontosPraticos.length > 0 && (
              <ul className="space-y-1 text-xs text-slate-700 dark:text-slate-200">
                {resposta.pontosPraticos.map((p, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-indigo-500" />
                    <span>{p}</span>
                  </li>
                ))}
              </ul>
            )}

            {resposta.fontesCitadas.length > 0 && (
              <div className="space-y-1.5 border-t border-indigo-200 pt-2.5 dark:border-indigo-500/20">
                <div className="text-[11px] font-bold text-slate-900 dark:text-white">
                  Fontes Oficiais Citadas ({resposta.fontesCitadas.length})
                </div>
                <div className="grid gap-2 md:grid-cols-2">
                  {resposta.fontesCitadas.map((f) => {
                    const st = statusNormaBadge(f.status);
                    return (
                      <div
                        key={f.id}
                        className="space-y-1 rounded-lg border border-slate-200 bg-white p-2.5 text-[11px] dark:border-white/10 dark:bg-[#0B1020]"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-1">
                          <span className="font-bold text-slate-900 dark:text-white">
                            {f.identificacao} · {f.codigoDispositivo}
                          </span>
                          <span className={`rounded-full border px-1.5 py-0.5 text-[9.5px] font-bold leading-none ${st.cls}`}>
                            {st.label}
                          </span>
                        </div>
                        <p className="text-slate-600 dark:text-slate-300">
                          {f.textoIntegral.slice(0, 260)}
                          {f.textoIntegral.length > 260 ? '…' : ''}
                        </p>
                        {f.urlOficial && (
                          <a
                            href={f.urlOficial}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 font-semibold text-indigo-700 hover:underline dark:text-indigo-300"
                          >
                            <span>Abrir fonte oficial</span>
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="flex items-start gap-1.5 rounded-lg border border-amber-300 bg-amber-50/90 px-2.5 py-1.5 text-[11px] text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-200">
              <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{resposta.avisoVigencia}</span>
            </div>
          </div>
        )}
      </div>

      {/* Acervo Indexado */}
      <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/10 dark:bg-[#0B1020]">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <Database className="h-4 w-4 text-slate-600 dark:text-slate-400" />
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Acervo Normativo Indexado ({normasFiltradas.length})
            </h2>
          </div>
          <div className="flex flex-wrap gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={buscaAcervo}
                onChange={(e) => setBuscaAcervo(e.target.value)}
                placeholder="Filtrar acervo..."
                className="rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-xs text-slate-900 dark:border-white/10 dark:bg-white/5 dark:text-white"
              />
            </div>
            <select
              value={tipoAcervo}
              onChange={(e) => setTipoAcervo(e.target.value as '' | TipoNormaFiorixIa)}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-800 dark:border-white/10 dark:bg-white/5 dark:text-slate-200"
            >
              <option value="">Todos os tipos</option>
              {(Object.keys(TIPO_NORMA_LABELS) as TipoNormaFiorixIa[]).map((t) => (
                <option key={t} value={t}>
                  {TIPO_NORMA_LABELS[t]}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
          {normasFiltradas.map((n) => {
            const st = statusNormaBadge(n.status);
            return (
              <div
                key={n.id}
                className="flex flex-col justify-between space-y-2 rounded-xl border border-slate-200 bg-slate-50/60 p-3 text-xs dark:border-white/10 dark:bg-white/[0.02]"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <span className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-700 dark:border-white/10 dark:bg-white/5 dark:text-slate-300">
                      {TIPO_NORMA_LABELS[n.tipoNorma]}
                    </span>
                    <span className={`rounded-full border px-1.5 py-0.5 text-[9.5px] font-bold leading-none ${st.cls}`}>
                      {st.label}
                    </span>
                  </div>
                  <div className="font-bold text-slate-900 dark:text-white">{n.identificacao}</div>
                  <div className="text-[11px] font-medium text-slate-700 dark:text-slate-300">
                    {n.titulo}
                  </div>
                  {n.resumoExecutivo && (
                    <p className="text-[11px] text-slate-600 dark:text-slate-400">
                      {n.resumoExecutivo}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/80 pt-2 text-[10.5px] text-slate-500 dark:border-white/10 dark:text-slate-400">
                  <span className="font-mono">
                    {n.qtdChunks} disp. · {n.qtdEmbeddings} vet.
                  </span>
                  {n.urlOficial && (
                    <a
                      href={n.urlOficial}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-0.5 font-semibold text-indigo-700 hover:underline dark:text-indigo-300"
                    >
                      <span>Fonte</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
