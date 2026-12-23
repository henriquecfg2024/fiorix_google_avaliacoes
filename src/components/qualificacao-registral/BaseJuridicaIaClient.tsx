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
  Plus,
  RefreshCw,
  Scale,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import {
  TIPO_NORMA_LABELS,
  particionarTextoEmDispositivos,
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

  // Cadastro da Memória Jurídica Exclusiva do 7º RI
  const [formAberto, setFormAberto] = useState(false);
  const [memTipo, setMemTipo] = useState<TipoNormaFiorixIa>('ENTENDIMENTO_7RI');
  const [memIdentificacao, setMemIdentificacao] = useState('');
  const [memOrgao, setMemOrgao] = useState('7º RI de São Paulo');
  const [memTitulo, setMemTitulo] = useState('');
  const [memStatus, setMemStatus] = useState<'VIGENTE' | 'A_VALIDAR'>('VIGENTE');
  const [memUrl, setMemUrl] = useState('');
  const [memResumo, setMemResumo] = useState('');
  const [memTexto, setMemTexto] = useState('');
  const [salvandoMemoria, setSalvandoMemoria] = useState(false);
  const [alterandoStatusId, setAlterandoStatusId] = useState<string | null>(null);

  const previewTrechos = useMemo(() => {
    if (!memTexto.trim()) return [];
    return particionarTextoEmDispositivos(memTexto, {
      prefixoCodigo: 'Trecho',
      maxCharsPorTrecho: 900,
      maxTrechos: 20,
    });
  }, [memTexto]);

  const aplicarAtalhoOrigem = (
    tipo: TipoNormaFiorixIa,
    orgao: string,
  ) => {
    setMemTipo(tipo);
    setMemOrgao(orgao);
  };

  const salvarMemoria7Ri = async () => {
    if (salvandoMemoria) return;
    setSalvandoMemoria(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/qualificacao-registral/assistente-ia', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'cadastrar_memoria',
          tipoNorma: memTipo,
          identificacao: memIdentificacao.trim(),
          titulo: memTitulo.trim(),
          orgaoEmissor: memOrgao.trim(),
          resumoExecutivo: memResumo.trim() || null,
          textoIntegral: memTexto.trim(),
          urlOficial: memUrl.trim() || null,
          status: memStatus,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || !body?.ok) {
        setFeedback({
          kind: 'err',
          text: body?.error || 'Não foi possível salvar na Memória Jurídica do 7º RI.',
        });
        return;
      }
      if (body.stats) setStats(body.stats as FiorixIaEstatisticasDTO);
      if (Array.isArray(body.normas)) setNormas(body.normas as FiorixIaNormaResumoDTO[]);
      const r = (body.resultado ?? {}) as {
        chunksCriados?: number;
        embeddingsGerados?: number;
        avisoSemChave?: string | null;
      };
      setFeedback({
        kind: 'ok',
        text: `Registro indexado com sucesso (${r.chunksCriados ?? 0} trecho(s) e ${r.embeddingsGerados ?? 0} vetor(es) semântico(s)).${
          r.avisoSemChave ? ` ${r.avisoSemChave}` : ''
        }`,
      });
      setMemIdentificacao('');
      setMemTitulo('');
      setMemUrl('');
      setMemResumo('');
      setMemTexto('');
      setFormAberto(false);
    } catch {
      setFeedback({ kind: 'err', text: 'Erro de comunicação ao salvar na Base Jurídica IA.' });
    } finally {
      setSalvandoMemoria(false);
    }
  };

  const alterarStatusNorma = async (normaId: string, novoStatus: StatusNormaFiorixIa) => {
    if (alterandoStatusId) return;
    setAlterandoStatusId(normaId);
    setFeedback(null);
    try {
      const res = await fetch('/api/qualificacao-registral/assistente-ia', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'alterar_status',
          normaId,
          status: novoStatus,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || !body?.ok) {
        setFeedback({
          kind: 'err',
          text: body?.error || 'Não foi possível atualizar a vigência.',
        });
        return;
      }
      if (body.stats) setStats(body.stats as FiorixIaEstatisticasDTO);
      if (Array.isArray(body.normas)) setNormas(body.normas as FiorixIaNormaResumoDTO[]);
      setFeedback({
        kind: 'ok',
        text: `Vigência atualizada para ${statusNormaBadge(novoStatus).label}.`,
      });
    } catch {
      setFeedback({ kind: 'err', text: 'Erro de rede ao atualizar vigência.' });
    } finally {
      setAlterandoStatusId(null);
    }
  };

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
        avisoCota?: string | null;
      };
      setFeedback({
        kind: 'ok',
        text: `Sincronização concluída: ${sync.normasSincronizadas ?? 0} norma(s) do Radar atualizada(s), ${sync.embeddingsGerados ?? 0} embedding(s) gerado(s).${
          sync.avisoSemChave ? ` (${sync.avisoSemChave})` : ''
        }${sync.avisoCota ? ` (${sync.avisoCota})` : ''}`,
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
          <Link
            href="/qualificacao-registral/painel-oficial"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-white/10 dark:bg-white/5 dark:text-slate-200"
          >
            <Scale className="h-3.5 w-3.5" />
            <span>Painel do Oficial</span>
          </Link>
          {canSincronizar && (
            <>
              <button
                type="button"
                onClick={() => setFormAberto((prev) => !prev)}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Cadastrar Decisão / Entendimento</span>
              </button>
              <button
                type="button"
                disabled={sincronizando}
                onClick={() => void sincronizar()}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${sincronizando ? 'animate-spin' : ''}`} />
                <span>Atualizar Base Jurídica IA</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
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
              {stats.pgvectorInstalado
                ? `${stats.totalChunks > 0 ? Math.round((stats.chunksComEmbedding / stats.totalChunks) * 100) : 0}% · pgvector`
                : 'inativo'}
            </span>
          </div>
          <div className="mt-1 text-[10.5px] text-slate-500 dark:text-slate-400">
            Prompts {stats.promptsComEmbedding ?? 0}/{stats.totalPrompts7Ri ?? 0} · Teses 25–26:{' '}
            {stats.tesesAcervo20252026ComEmbedding ?? stats.tesesAcervoComEmbedding ?? 0}
            {typeof stats.tesesAcervo20252026TopFreq3 === 'number' &&
            stats.tesesAcervo20252026TopFreq3 > 0
              ? ` (top ${stats.tesesAcervo20252026TopFreq3ComEmbedding ?? 0}/${stats.tesesAcervo20252026TopFreq3})`
              : ''}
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
        <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/40 p-3.5 dark:border-emerald-500/25 dark:bg-emerald-500/10">
          <div className="text-[11px] font-semibold text-emerald-800 dark:text-emerald-300">
            Padrão Ouro WebRI (2024–2026)
          </div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-2xl font-bold tabular-nums text-emerald-800 dark:text-emerald-200">
              {stats.totalAtosPadraoOuroWebri ?? 0}
            </span>
            <span className="text-[10.5px] text-emerald-700/80 dark:text-emerald-300/80">
              {stats.negociosPadraoOuroCobertos ?? 0} negócios · 0 PII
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
            <code>extensions.vector(768)</code> HNSW já está pronto no PostgreSQL; basta configurar a chave na Vercel e clicar em <strong>Atualizar Base Jurídica IA</strong> para ativar busca semântica híbrida + LLM.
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

      {/* Cadastro da Memória Jurídica Exclusiva do 7º RI */}
      {canSincronizar && formAberto && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void salvarMemoria7Ri();
          }}
          className="space-y-3 rounded-2xl border border-emerald-300 bg-white p-4 shadow-sm dark:border-emerald-500/30 dark:bg-[#0B1020]"
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Memória Jurídica Exclusiva do 7º RI
              </h2>
              <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                Cadastre decisões da 1ª VRP-SP, CSM-SP, Comunicados da CGJ-SP ou entendimentos
                internos da serventia. O texto é dividido automaticamente em trechos para o Consultor
                IA citar como fonte.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setFormAberto(false)}
              className="cursor-pointer rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:bg-slate-100 dark:border-white/10 dark:text-slate-400 dark:hover:bg-white/10"
              aria-label="Fechar formulário"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              Atalho rápido:
            </span>
            {[
              { label: '1ª VRP-SP', tipo: 'DECISAO_1VRP_CSM' as const, orgao: '1ª Vara de Registros Públicos - SP' },
              { label: 'CSM-SP', tipo: 'DECISAO_1VRP_CSM' as const, orgao: 'Conselho Superior da Magistratura - SP' },
              { label: 'Comunicado CGJ-SP', tipo: 'COMUNICADO_CGJ_SP' as const, orgao: 'CGJ-SP' },
              { label: 'Entendimento 7º RI', tipo: 'ENTENDIMENTO_7RI' as const, orgao: '7º RI de São Paulo' },
            ].map((at) => (
              <button
                key={at.label}
                type="button"
                onClick={() => aplicarAtalhoOrigem(at.tipo, at.orgao)}
                className="cursor-pointer rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-200"
              >
                {at.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            <label className="space-y-1 text-xs">
              <span className="font-semibold text-slate-700 dark:text-slate-300">Categoria</span>
              <select
                value={memTipo}
                onChange={(e) => setMemTipo(e.target.value as TipoNormaFiorixIa)}
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs text-slate-900 dark:border-white/10 dark:bg-[#111827] dark:text-white"
              >
                {(Object.keys(TIPO_NORMA_LABELS) as TipoNormaFiorixIa[]).map((t) => (
                  <option key={t} value={t}>
                    {TIPO_NORMA_LABELS[t]}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1 text-xs">
              <span className="font-semibold text-slate-700 dark:text-slate-300">
                Identificação / Processo *
              </span>
              <input
                type="text"
                required
                value={memIdentificacao}
                onChange={(e) => setMemIdentificacao(e.target.value)}
                placeholder="Ex.: Processo 1002345-12.2026.8.26.0100"
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs text-slate-900 dark:border-white/10 dark:bg-white/5 dark:text-white"
              />
            </label>

            <label className="space-y-1 text-xs">
              <span className="font-semibold text-slate-700 dark:text-slate-300">Órgão Emissor *</span>
              <input
                type="text"
                required
                value={memOrgao}
                onChange={(e) => setMemOrgao(e.target.value)}
                placeholder="Ex.: 7º RI de São Paulo"
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs text-slate-900 dark:border-white/10 dark:bg-white/5 dark:text-white"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
            <label className="space-y-1 text-xs md:col-span-2">
              <span className="font-semibold text-slate-700 dark:text-slate-300">
                Título / Assunto *
              </span>
              <input
                type="text"
                required
                value={memTitulo}
                onChange={(e) => setMemTitulo(e.target.value)}
                placeholder="Ex.: Dispensa de averbação prévia em cessão de direitos"
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs text-slate-900 dark:border-white/10 dark:bg-white/5 dark:text-white"
              />
            </label>

            <label className="space-y-1 text-xs">
              <span className="font-semibold text-slate-700 dark:text-slate-300">Situação</span>
              <select
                value={memStatus}
                onChange={(e) => setMemStatus(e.target.value as 'VIGENTE' | 'A_VALIDAR')}
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs text-slate-900 dark:border-white/10 dark:bg-[#111827] dark:text-white"
              >
                <option value="VIGENTE">Vigente</option>
                <option value="A_VALIDAR">A Validar</option>
              </select>
            </label>

            <label className="space-y-1 text-xs">
              <span className="font-semibold text-slate-700 dark:text-slate-300">
                Link Oficial (opcional)
              </span>
              <input
                type="url"
                value={memUrl}
                onChange={(e) => setMemUrl(e.target.value)}
                placeholder="https://www.tjsp.jus.br/..."
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs text-slate-900 dark:border-white/10 dark:bg-white/5 dark:text-white"
              />
            </label>
          </div>

          <label className="block space-y-1 text-xs">
            <span className="font-semibold text-slate-700 dark:text-slate-300">
              Resumo Prático (opcional)
            </span>
            <input
              type="text"
              value={memResumo}
              onChange={(e) => setMemResumo(e.target.value)}
              placeholder="Síntese rápida de como a equipe do 7º RI deve aplicar este entendimento..."
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs text-slate-900 dark:border-white/10 dark:bg-white/5 dark:text-white"
            />
          </label>

          <label className="block space-y-1 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-slate-700 dark:text-slate-300">
                Texto / Ementa / Decisão *
              </span>
              <span className="font-mono text-[10.5px] text-slate-500 dark:text-slate-400">
                {memTexto.length} carac. · {previewTrechos.length} trecho(s) detectado(s)
              </span>
            </div>
            <textarea
              required
              rows={6}
              value={memTexto}
              onChange={(e) => setMemTexto(e.target.value)}
              placeholder="Cole aqui a ementa, decisão, comunicado ou enunciado interno (mínimo 30 caracteres). O sistema divide automaticamente por Art., Enunciado, Item, Ementa ou parágrafos."
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs leading-relaxed text-slate-900 focus:border-emerald-500 focus:bg-white focus:outline-none dark:border-white/10 dark:bg-white/5 dark:text-white"
            />
          </label>

          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setFormAberto(false)}
              className="cursor-pointer rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-white/10 dark:bg-white/5 dark:text-slate-300"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={
                salvandoMemoria ||
                memIdentificacao.trim().length < 3 ||
                memTitulo.trim().length < 5 ||
                memOrgao.trim().length < 2 ||
                memTexto.trim().length < 30
              }
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              {salvandoMemoria ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" />
              )}
              <span>Salvar e Indexar na Base IA</span>
            </button>
          </div>
        </form>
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
                  <div className="flex items-center gap-2">
                    {canSincronizar && (
                      <button
                        type="button"
                        disabled={alterandoStatusId === n.id}
                        onClick={() =>
                          void alterarStatusNorma(
                            n.id,
                            n.status === 'VIGENTE' ? 'REVOGADO' : 'VIGENTE',
                          )
                        }
                        className="cursor-pointer rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 hover:bg-slate-100 disabled:opacity-50 dark:border-white/10 dark:bg-white/5 dark:text-slate-300"
                      >
                        {n.status === 'VIGENTE' ? 'Revogar' : 'Marcar Vigente'}
                      </button>
                    )}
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
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
