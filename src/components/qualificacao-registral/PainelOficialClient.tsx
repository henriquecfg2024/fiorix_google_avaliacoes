'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowUpRight,
  BarChart3,
  BookOpen,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  FileCheck2,
  Filter,
  Loader2,
  Lock,
  Printer,
  RefreshCw,
  Save,
  Scale,
  Search,
  ShieldCheck,
  Sparkles,
  Undo2,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import {
  PAPEIS_REGISTRAIS_LABELS,
  type PapelRegistral,
} from '@/lib/cartorio-virtual/types';
import {
  FATORES_EXIGENCIA_META,
  MOTIVOS_ESTORNO_CONFERIDO_SUGERIDOS,
  MOTIVOS_ESTORNO_EXIGENCIAS_SUGERIDOS,
  STATUS_CANONICOS_QUALIFICACAO,
  podeEstornarDecisaoDossie,
  statusCanonicoMeta,
  type StatusCanonicoQualificacao,
} from '@/lib/qualificacao-registral/dossie-workspace';
import {
  PAPEIS_GESTAO_OUTORGA,
  PAPEIS_REGISTRAIS_VALIDOS,
  type OutorgasPayloadDTO,
} from '@/lib/qualificacao-registral/outorgas-engine';
import {
  PAINEL_OFICIAL_PERIODOS,
  matchesStatusFiltroPainel,
  type PainelOficialDossieItemDTO,
  type PainelOficialPayloadDTO,
  type PainelOficialPeriodo,
} from '@/lib/qualificacao-registral/painel-oficial-engine';
import type { DivergenciaCalibracaoDTO } from '@/lib/qualificacao-registral/assertividade-engine';
import type { PainelAssertividadeRedacaoWebriDTO } from '@/lib/qualificacao-registral/atos-webri-padrao-ouro-engine';

interface PainelOficialClientProps {
  painelInicial: PainelOficialPayloadDTO;
  outorgasInicial: OutorgasPayloadDTO;
  podeGerenciarOutorgas: boolean;
  currentUserId?: string;
  papelSistema: string;
  papelRegistral: string;
  canHomologarGate: boolean;
}

type AbaPainelOficial = 'fila' | 'indicadores' | 'correicao' | 'outorgas';
type FiltroGrupoOutorga = 'lideranca' | 'ativas' | 'todos';

function formatarDataCurta(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });
}

function formatarDataHora(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    day: '2-digit',
    month: '2-digit',
    year: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function truncarHash(hash: string | null | undefined): string {
  if (!hash) return '—';
  if (hash.length <= 16) return hash;
  return `${hash.slice(0, 8)}…${hash.slice(-6)}`;
}

const DECISAO_GATE_LABELS: Record<string, string> = {
  HOMOLOGADO_PARA_WEBRI: 'Aprovado p/ WebRI',
  CONCLUIDO_WEBRI: 'Concluído no WebRI',
  DEVOLVIDO_NOTA: 'Devolvido c/ Nota',
  APROVADO: 'Aprovado',
  EM_ANALISE: 'Em análise',
  AGUARDANDO_APROVACAO: 'Aguardando aprovação',
  AGUARDANDO_GATE: 'Aguardando aprovação',
};

function formatarDecisaoAprovacao(raw: string | null | undefined): string {
  if (!raw) return 'Aguardando';
  const upper = raw.trim().toUpperCase();
  if (DECISAO_GATE_LABELS[upper]) return DECISAO_GATE_LABELS[upper];
  const cleaned = upper.replace(/_/g, ' ').toLowerCase();
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

export function PainelOficialClient({
  painelInicial,
  outorgasInicial,
  podeGerenciarOutorgas,
  currentUserId,
  papelSistema,
  papelRegistral,
  canHomologarGate,
}: PainelOficialClientProps) {
  const [painel, setPainel] = useState<PainelOficialPayloadDTO>(painelInicial);
  const [outorgas, setOutorgas] = useState<OutorgasPayloadDTO>(outorgasInicial);
  const [aba, setAba] = useState<AbaPainelOficial>('fila');
  const [periodo, setPeriodo] = useState<PainelOficialPeriodo>(painelInicial.periodo);
  const [statusFiltro, setStatusFiltro] = useState<string>('TODOS');
  const [qualificadorFiltro, setQualificadorFiltro] = useState<string>('todos');
  const [busca, setBusca] = useState<string>('');
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [hashCopiado, setHashCopiado] = useState<string | null>(null);

  // Estado da aba Outorgas & Prontidão
  const [filtroOutorga, setFiltroOutorga] = useState<FiltroGrupoOutorga>(
    outorgasInicial.resumo.aptosAprovarWebri === 0 ? 'lideranca' : 'ativas',
  );
  const [buscaOutorga, setBuscaOutorga] = useState('');
  const [draftsPapel, setDraftsPapel] = useState<Record<string, PapelRegistral>>({});
  const [draftsObs, setDraftsObs] = useState<Record<string, string>>({});
  const [salvandoUsuarioId, setSalvandoUsuarioId] = useState<string | null>(null);
  const [sincronizandoIa, setSincronizandoIa] = useState(false);
  const [feedbackOutorga, setFeedbackOutorga] = useState<{
    kind: 'ok' | 'err';
    text: string;
  } | null>(null);

  // Fase 4 — Aprendizado Contínuo (salvar divergência como Entendimento 7º RI)
  const [entendimentoAlvo, setEntendimentoAlvo] = useState<DivergenciaCalibracaoDTO | null>(null);
  const [entIdentDraft, setEntIdentDraft] = useState('');
  const [entTituloDraft, setEntTituloDraft] = useState('');
  const [entResumoDraft, setEntResumoDraft] = useState('');
  const [entTextoDraft, setEntTextoDraft] = useState('');
  const [salvandoEntendimento, setSalvandoEntendimento] = useState(false);
  const [erroEntendimento, setErroEntendimento] = useState<string | null>(null);
  const [entendimentosSalvos, setEntendimentosSalvos] = useState<Record<number, true>>({});
  const [feedbackAssertividade, setFeedbackAssertividade] = useState<string | null>(null);
  const [redacaoWebriOverride, setRedacaoWebriOverride] =
    useState<PainelAssertividadeRedacaoWebriDTO | null>(null);
  const [sincronizandoWebriLote, setSincronizandoWebriLote] = useState(false);
  const [feedbackWebriLote, setFeedbackWebriLote] = useState<{
    kind: 'ok' | 'err';
    text: string;
  } | null>(null);
  const [estornoAlvo, setEstornoAlvo] = useState<{
    recepcaoProcessoId: number;
    numeroProtocolo: string;
    tipo: 'CONFERIDO' | 'EXIGENCIAS';
    responsavelNome: string | null;
  } | null>(null);
  const [motivoEstornoDraft, setMotivoEstornoDraft] = useState('');
  const [enviandoEstorno, setEnviandoEstorno] = useState(false);
  const [feedbackEstorno, setFeedbackEstorno] = useState<{
    kind: 'ok' | 'err';
    text: string;
  } | null>(null);

  const sincronizarAssertividadeWebri = useCallback(async () => {
    if (sincronizandoWebriLote) return;
    setSincronizandoWebriLote(true);
    setFeedbackWebriLote(null);
    try {
      const res = await fetch('/api/qualificacao-registral/assertividade-webri', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'sincronizar_lote_webri', limite: 40 }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || !body?.ok) {
        setFeedbackWebriLote({
          kind: 'err',
          text: body?.error || 'Não foi possível sincronizar atos do Editor WebRI.',
        });
        return;
      }
      if (body.painel) {
        setRedacaoWebriOverride(body.painel as PainelAssertividadeRedacaoWebriDTO);
      }
      setFeedbackWebriLote({
        kind: 'ok',
        text: `Sincronização concluída: ${body.protocolosVerificados ?? 0} protocolo(s) verificado(s), ${body.comparacoesAtualizadas ?? 0} comparação(ões) FIORIX × WebRI atualizada(s).`,
      });
    } catch {
      setFeedbackWebriLote({
        kind: 'err',
        text: 'Erro de rede ao sincronizar com o Editor WebRI.',
      });
    } finally {
      setSincronizandoWebriLote(false);
    }
  }, [sincronizandoWebriLote]);

  const abrirModalEntendimento = useCallback((div: DivergenciaCalibracaoDTO) => {
    setEntendimentoAlvo(div);
    setEntIdentDraft(div.rascunhoEntendimento7Ri.identificacao);
    setEntTituloDraft(div.rascunhoEntendimento7Ri.titulo);
    setEntResumoDraft(div.rascunhoEntendimento7Ri.resumoExecutivo);
    setEntTextoDraft(div.rascunhoEntendimento7Ri.textoIntegral);
    setErroEntendimento(null);
  }, []);

  const salvarEntendimento7Ri = useCallback(async () => {
    if (!entendimentoAlvo || salvandoEntendimento) return;
    setSalvandoEntendimento(true);
    setErroEntendimento(null);
    try {
      const res = await fetch('/api/qualificacao-registral/assistente-ia', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'cadastrar_memoria',
          tipoNorma: 'ENTENDIMENTO_7RI',
          identificacao: entIdentDraft.trim(),
          titulo: entTituloDraft.trim(),
          orgaoEmissor: '7º Oficial de Registro de Imóveis de São Paulo',
          resumoExecutivo: entResumoDraft.trim() || null,
          textoIntegral: entTextoDraft.trim(),
          status: 'VIGENTE',
        }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok || !body?.ok) {
        setErroEntendimento(
          body?.error || 'Não foi possível salvar o entendimento na Base Jurídica IA.',
        );
        return;
      }
      const procId = entendimentoAlvo.recepcaoProcessoId;
      const proto = entendimentoAlvo.numeroProtocolo;
      setEntendimentosSalvos((prev) => ({ ...prev, [procId]: true }));
      setEntendimentoAlvo(null);
      setFeedbackAssertividade(
        `Entendimento do protocolo ${proto} salvo na Base Jurídica IA do 7º RI.`,
      );
    } catch {
      setErroEntendimento('Erro de comunicação ao salvar na Base Jurídica IA.');
    } finally {
      setSalvandoEntendimento(false);
    }
  }, [
    entIdentDraft,
    entResumoDraft,
    entTextoDraft,
    entTituloDraft,
    entendimentoAlvo,
    salvandoEntendimento,
  ]);

  useEffect(() => {
    if (!entendimentoAlvo) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !salvandoEntendimento) {
        setEntendimentoAlvo(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [entendimentoAlvo, salvandoEntendimento]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const raw = new URLSearchParams(window.location.search).get('aba');
    if (
      raw === 'fila' ||
      raw === 'indicadores' ||
      raw === 'correicao' ||
      raw === 'outorgas'
    ) {
      setAba(raw);
    }
  }, []);

  const recarregarOutorgas = useCallback(async () => {
    try {
      const res = await fetch('/api/qualificacao-registral/outorgas', {
        cache: 'no-store',
      });
      const body = await res.json().catch(() => ({}));
      if (res.ok && body?.ok) {
        setOutorgas({
          usuarios: body.usuarios ?? [],
          resumo: body.resumo,
          prontidao: body.prontidao,
          avisos: Array.isArray(body.avisos) ? body.avisos : [],
        });
      }
    } catch {
      // Silencioso: mantém último estado exibido
    }
  }, []);

  const salvarOutorga = useCallback(
    async (usuarioId: string, usuarioNome: string) => {
      const userObj = outorgas.usuarios.find((u) => u.id === usuarioId);
      if (!userObj) return;
      const papelEscolhido = draftsPapel[usuarioId] ?? userObj.papelRegistralAtual;
      const obsEscolhida =
        draftsObs[usuarioId] !== undefined
          ? draftsObs[usuarioId]
          : (userObj.observacoes ?? '');

      setSalvandoUsuarioId(usuarioId);
      setFeedbackOutorga(null);
      try {
        const res = await fetch('/api/qualificacao-registral/outorgas', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            usuarioId,
            papelRegistral: papelEscolhido,
            observacoes: obsEscolhida.trim() || null,
          }),
        });
        const body = await res.json().catch(() => ({}));
        if (!res.ok || !body?.ok) {
          setFeedbackOutorga({
            kind: 'err',
            text: body?.error || 'Não foi possível salvar a outorga registral.',
          });
          return;
        }
        setOutorgas({
          usuarios: body.usuarios ?? [],
          resumo: body.resumo,
          prontidao: body.prontidao,
          avisos: Array.isArray(body.avisos) ? body.avisos : [],
        });
        setFeedbackOutorga({
          kind: 'ok',
          text: `Outorga atualizada para ${usuarioNome} (${PAPEIS_REGISTRAIS_LABELS[papelEscolhido]}).`,
        });
      } catch {
        setFeedbackOutorga({
          kind: 'err',
          text: 'Erro de comunicação ao salvar a outorga registral.',
        });
      } finally {
        setSalvandoUsuarioId(null);
      }
    },
    [draftsObs, draftsPapel, outorgas.usuarios],
  );

  const sincronizarBaseIa = useCallback(async () => {
    if (sincronizandoIa) return;
    setSincronizandoIa(true);
    setFeedbackOutorga(null);
    try {
      const res = await fetch('/api/qualificacao-registral/assistente-ia', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'sincronizar' }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || !body?.ok) {
        setFeedbackOutorga({
          kind: 'err',
          text: body?.error || 'Não foi possível sincronizar a Base Jurídica IA.',
        });
        return;
      }
      const sync = (body.sync ?? {}) as {
        normasSincronizadas?: number;
        embeddingsGerados?: number;
        avisoSemChave?: string | null;
        avisoCota?: string | null;
      };
      await recarregarOutorgas();
      if (sync.avisoSemChave) {
        setFeedbackOutorga({
          kind: 'ok',
          text: `Sincronização concluída (${sync.normasSincronizadas ?? 0} norma(s)). ${sync.avisoSemChave}`,
        });
      } else if (sync.avisoCota) {
        setFeedbackOutorga({
          kind: 'ok',
          text: `Base atualizada (${sync.normasSincronizadas ?? 0} norma(s) sincronizada(s)). ${sync.avisoCota}`,
        });
      } else {
        setFeedbackOutorga({
          kind: 'ok',
          text: `Base Jurídica IA atualizada: ${sync.normasSincronizadas ?? 0} norma(s) sincronizada(s) e ${sync.embeddingsGerados ?? 0} vetor(es) semântico(s) gerado(s).`,
        });
      }
    } catch {
      setFeedbackOutorga({
        kind: 'err',
        text: 'Erro de comunicação ao sincronizar a Base Jurídica IA.',
      });
    } finally {
      setSincronizandoIa(false);
    }
  }, [recarregarOutorgas, sincronizandoIa]);

  const usuariosOutorgaFiltrados = useMemo(() => {
    const q = buscaOutorga.trim().toLowerCase();
    return outorgas.usuarios.filter((u) => {
      if (filtroOutorga === 'lideranca') {
        if (!PAPEIS_GESTAO_OUTORGA.has(u.papelSistema) && !u.ativoRegistral) {
          return false;
        }
      } else if (filtroOutorga === 'ativas') {
        if (!u.ativoRegistral) return false;
      }
      if (q) {
        const hay = [
          u.nome,
          u.email,
          u.cargo ?? '',
          u.departamento ?? '',
          u.papelSistema,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [buscaOutorga, filtroOutorga, outorgas.usuarios]);

  const carregarDados = useCallback(
    async (opts?: {
      periodo?: PainelOficialPeriodo;
      status?: string;
      qualificador?: string;
      busca?: string;
    }) => {
      const p = opts?.periodo ?? periodo;
      setCarregando(true);
      setErro(null);
      try {
        const qs = new URLSearchParams();
        qs.set('periodo', p);
        const res = await fetch(`/api/qualificacao-registral/painel-oficial?${qs.toString()}`, {
          cache: 'no-store',
        });
        const body = await res.json().catch(() => ({}));
        if (!res.ok || !body?.ok || !body?.painel) {
          setErro(body?.error || 'Não foi possível atualizar o Painel do Oficial.');
          return;
        }
        setPainel(body.painel as PainelOficialPayloadDTO);
      } catch {
        setErro('Erro de comunicação ao atualizar o Painel do Oficial.');
      } finally {
        setCarregando(false);
      }
    },
    [periodo],
  );

  const confirmarEstornoPainel = useCallback(async () => {
    if (!estornoAlvo || enviandoEstorno) return;
    setEnviandoEstorno(true);
    setFeedbackEstorno(null);
    const acao =
      estornoAlvo.tipo === 'EXIGENCIAS'
        ? 'ESTORNAR_EXIGENCIAS'
        : 'ESTORNAR_CONFERIDO';
    try {
      const res = await fetch('/api/qualificacao-registral/dossie-fiorix', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          recepcaoProcessoId: estornoAlvo.recepcaoProcessoId,
          acao,
          motivoEstorno: motivoEstornoDraft.trim() || undefined,
          destinoEstorno: 'AGUARDANDO_QUALIFICACAO',
        }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok || !body?.ok) {
        setFeedbackEstorno({
          kind: 'err',
          text:
            body?.error ||
            (estornoAlvo.tipo === 'EXIGENCIAS'
              ? 'Não foi possível estornar as exigências.'
              : 'Não foi possível estornar o status Conferido.'),
        });
        return;
      }
      const proto = estornoAlvo.numeroProtocolo;
      const ehExigencias = estornoAlvo.tipo === 'EXIGENCIAS';
      setEstornoAlvo(null);
      setMotivoEstornoDraft('');
      setFeedbackEstorno({
        kind: 'ok',
        text: ehExigencias
          ? `Exigências do protocolo ${proto} estornadas. Ele voltou para a fila em aberto.`
          : `Status Conferido do protocolo ${proto} estornado. Ele voltou para a fila em aberto.`,
      });
      await carregarDados({ periodo });
    } catch {
      setFeedbackEstorno({
        kind: 'err',
        text: 'Erro de rede ao estornar o protocolo.',
      });
    } finally {
      setEnviandoEstorno(false);
    }
  }, [carregarDados, enviandoEstorno, estornoAlvo, motivoEstornoDraft, periodo]);

  useEffect(() => {
    if (!estornoAlvo) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !enviandoEstorno) {
        setEstornoAlvo(null);
        setMotivoEstornoDraft('');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [estornoAlvo, enviandoEstorno]);

  const trocarPeriodo = useCallback(
    (novoPeriodo: PainelOficialPeriodo) => {
      setPeriodo(novoPeriodo);
      void carregarDados({ periodo: novoPeriodo });
    },
    [carregarDados],
  );

  const copiarHash = useCallback(async (hash: string) => {
    try {
      await navigator.clipboard.writeText(hash);
      setHashCopiado(hash);
      setTimeout(() => {
        setHashCopiado((prev) => (prev === hash ? null : prev));
      }, 2000);
    } catch {
      // Silencioso caso clipboard não esteja disponível
    }
  }, []);

  const itensFiltrados = useMemo(() => {
    const q = busca.trim().toLowerCase();
    const qual = qualificadorFiltro.trim().toLowerCase();
    return painel.filaPrioritaria.filter((item) => {
      if (!matchesStatusFiltroPainel(item.statusCanonico, statusFiltro)) {
        return false;
      }
      if (qual && qual !== 'todos') {
        const nome = (item.qualificadorAtualNome || 'não atribuído').toLowerCase();
        if (nome !== qual) return false;
      }
      if (q) {
        const hay = [
          item.numeroProtocolo,
          String(item.recepcaoProcessoId),
          item.matriculas.join(' '),
          item.naturezaTitulo ?? '',
          item.qualificadorAtualNome ?? '',
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [busca, painel.filaPrioritaria, qualificadorFiltro, statusFiltro]);

  const exportCsvUrl = useMemo(() => {
    const qs = new URLSearchParams();
    qs.set('periodo', periodo);
    if (statusFiltro !== 'TODOS') qs.set('status', statusFiltro);
    if (qualificadorFiltro !== 'todos') qs.set('qualificador', qualificadorFiltro);
    if (busca.trim()) qs.set('busca', busca.trim());
    return `/api/qualificacao-registral/painel-oficial/export-csv?${qs.toString()}`;
  }, [busca, periodo, qualificadorFiltro, statusFiltro]);

  const maxFatorQtd = useMemo(() => {
    return Math.max(1, ...painel.devolucoesPorFator.map((f) => f.quantidade));
  }, [painel.devolucoesPorFator]);

  const maxStatusQtd = useMemo(() => {
    return Math.max(1, ...Object.values(painel.porStatus));
  }, [painel.porStatus]);

  const totalUsosModelos = useMemo(() => {
    return painel.topModelosNota.reduce((acc, m) => acc + m.vezesUsada, 0);
  }, [painel.topModelosNota]);

  const maxUsoModelo = useMemo(() => {
    return Math.max(1, ...painel.topModelosNota.map((m) => m.vezesUsada));
  }, [painel.topModelosNota]);

  const modelosExibidos = useMemo(() => {
    return totalUsosModelos === 0
      ? painel.topModelosNota.slice(0, 5)
      : painel.topModelosNota;
  }, [painel.topModelosNota, totalUsosModelos]);

  const ativarFiltroCard = useCallback((opts: { aba: AbaPainelOficial; status?: string }) => {
    setAba(opts.aba);
    setStatusFiltro(opts.status ?? 'TODOS');
    setBusca('');
    document.getElementById('painel-oficial-conteudo')?.scrollIntoView({
      behavior: 'smooth',
      block: 'start',
    });
  }, []);

  const filtrosAtivos =
    statusFiltro !== 'TODOS' || qualificadorFiltro !== 'todos' || busca.trim().length > 0;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-[#0B1020] dark:text-slate-100">
      <div className="mx-auto max-w-[1440px] space-y-5 px-4 py-5 sm:px-6 lg:px-8">
        {/* Faixa principal (banner acessível) */}
        <div
          role="banner"
          className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-[#111827]"
        >
          <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-indigo-700 dark:text-indigo-300">
                <Scale className="h-3.5 w-3.5" />
                <span>Qualificação Registral · Governança do Oficial</span>
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="text-xl font-extrabold tracking-tight text-slate-900 dark:text-white sm:text-2xl">
                  Painel do Oficial &amp; Correição CGJ-SP
                </h1>
                <span className="inline-flex items-center rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-800 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-200">
                  {painel.tenantNome}
                </span>
                <span
                  className={
                    canHomologarGate
                      ? 'inline-flex items-center gap-1 rounded-full border border-emerald-300 bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300'
                      : 'inline-flex items-center gap-1 rounded-full border border-slate-300 bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700 dark:border-white/15 dark:bg-white/10 dark:text-slate-200'
                  }
                >
                  <ShieldCheck className="h-3.5 w-3.5" />
                  {canHomologarGate
                    ? `Fé Pública · ${papelRegistral}`
                    : `Visão Gerencial · ${papelSistema}`}
                </span>
              </div>
              <p className="max-w-3xl text-xs leading-relaxed text-slate-600 dark:text-slate-300 sm:text-sm">
                Fila prioritária de aprovação (Lei nº 8.935/1994, art. 20), indicadores reais de
                motivos de devolução, produtividade da equipe e relatório consolidado de
                auditoria pronto para correição da CGJ-SP.
              </p>

              <div className="flex flex-wrap items-center gap-2 pt-1 print:hidden">
                <Link
                  href="/qualificacao-registral"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-white/10 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Assistente Registral
                </Link>
                <Link
                  href="/qualificacao-registral/modelos-nota"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-white/10 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"
                >
                  <BookOpen className="h-3.5 w-3.5" />
                  Modelos de Nota
                </Link>
                <Link
                  href="/qualificacao-registral/base-ia"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-white/10 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  Base Jurídica IA
                </Link>
              </div>
            </div>

            <div className="flex flex-col gap-2.5 sm:items-end print:hidden">
              <div className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-slate-200 bg-slate-100 p-1 dark:border-white/10 dark:bg-white/5">
                {PAINEL_OFICIAL_PERIODOS.map((opt) => {
                  const ativo = periodo === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => trocarPeriodo(opt.value)}
                      disabled={carregando}
                      className={
                        ativo
                          ? 'rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition'
                          : 'rounded-lg px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-white dark:text-slate-300 dark:hover:bg-white/10'
                      }
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void carregarDados()}
                  disabled={carregando}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-60 dark:border-white/10 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"
                >
                  {carregando ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="h-3.5 w-3.5" />
                  )}
                  Atualizar
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-white/10 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"
                >
                  <Printer className="h-3.5 w-3.5" />
                  Imprimir
                </button>
                <a
                  href={exportCsvUrl}
                  download
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-emerald-700"
                >
                  <Download className="h-3.5 w-3.5" />
                  Exportar CSV Correição
                </a>
              </div>

              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Consolidado em {formatarDataHora(painel.geradoEm)} · Zero escrita em .KEN
              </p>
            </div>
          </div>

          {(erro || painel.avisosDegradacao.length > 0) && (
            <div className="mt-4 space-y-2">
              {erro && (
                <div className="flex items-center gap-2 rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-900 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-200">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span>{erro}</span>
                </div>
              )}
              {painel.avisosDegradacao.map((aviso, idx) => (
                <div
                  key={idx}
                  className="flex items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-200"
                >
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span>{aviso}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* 6 Cards de KPIs Executivos (clicáveis e dinâmicos) */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <button
            type="button"
            onClick={() => ativarFiltroCard({ aba: 'fila', status: 'TODOS' })}
            aria-pressed={aba === 'fila' && statusFiltro === 'TODOS'}
            className={`group rounded-2xl border p-4 text-left shadow-sm transition-all duration-150 hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 cursor-pointer ${
              aba === 'fila' && statusFiltro === 'TODOS'
                ? 'border-indigo-400 bg-indigo-50/70 ring-1 ring-indigo-300 dark:border-indigo-500/60 dark:bg-indigo-500/15 dark:ring-indigo-500/40'
                : 'border-slate-200 bg-white hover:border-indigo-300 dark:border-white/10 dark:bg-[#111827] dark:hover:border-indigo-500/40'
            }`}
          >
            <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              <span>Protocolos Analisados</span>
              <FileCheck2 className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
            </div>
            <p className="mt-2 text-2xl font-extrabold text-slate-900 dark:text-white">
              {painel.kpis.totalDossies}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
              no período escolhido
            </p>
            <p className="mt-1.5 text-[10px] font-semibold text-indigo-600 dark:text-indigo-300">
              {aba === 'fila' && statusFiltro === 'TODOS' ? 'Filtro ativo' : 'Ver todos →'}
            </p>
          </button>

          <button
            type="button"
            onClick={() => ativarFiltroCard({ aba: 'fila', status: 'GRUPO_EM_ANDAMENTO' })}
            aria-pressed={aba === 'fila' && statusFiltro === 'GRUPO_EM_ANDAMENTO'}
            className={`group rounded-2xl border p-4 text-left shadow-sm transition-all duration-150 hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 cursor-pointer ${
              aba === 'fila' && statusFiltro === 'GRUPO_EM_ANDAMENTO'
                ? 'border-amber-400 bg-amber-50/70 ring-1 ring-amber-300 dark:border-amber-500/60 dark:bg-amber-500/15 dark:ring-amber-500/40'
                : 'border-slate-200 bg-white hover:border-amber-300 dark:border-white/10 dark:bg-[#111827] dark:hover:border-amber-500/40'
            }`}
          >
            <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              <span>Em Análise</span>
              <Clock className="h-4 w-4 text-amber-600 dark:text-amber-400" />
            </div>
            <p className="mt-2 text-2xl font-extrabold text-slate-900 dark:text-white">
              {painel.kpis.aguardandoGate + painel.kpis.emAnaliseOuPendente}
            </p>
            <p
              className={
                painel.kpis.prazosCriticos > 0
                  ? 'mt-0.5 text-[11px] font-semibold text-rose-700 dark:text-rose-300'
                  : 'mt-0.5 text-[11px] text-slate-500 dark:text-slate-400'
              }
            >
              {painel.kpis.prazosCriticos > 0
                ? `${painel.kpis.prazosCriticos} com prazo crítico (≤ 3d)`
                : `${painel.kpis.aguardandoGate} aguardando decisão`}
            </p>
            <p className="mt-1.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
              {aba === 'fila' && statusFiltro === 'GRUPO_EM_ANDAMENTO'
                ? 'Filtro ativo'
                : 'Ver em análise →'}
            </p>
          </button>

          <button
            type="button"
            onClick={() => ativarFiltroCard({ aba: 'fila', status: 'GRUPO_HOMOLOGADOS' })}
            aria-pressed={aba === 'fila' && statusFiltro === 'GRUPO_HOMOLOGADOS'}
            className={`group rounded-2xl border p-4 text-left shadow-sm transition-all duration-150 hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 cursor-pointer ${
              aba === 'fila' && statusFiltro === 'GRUPO_HOMOLOGADOS'
                ? 'border-emerald-400 bg-emerald-50/70 ring-1 ring-emerald-300 dark:border-emerald-500/60 dark:bg-emerald-500/15 dark:ring-emerald-500/40'
                : 'border-slate-200 bg-white hover:border-emerald-300 dark:border-white/10 dark:bg-[#111827] dark:hover:border-emerald-500/40'
            }`}
          >
            <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              <span>Aprovados p/ Registro</span>
              <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            </div>
            <p className="mt-2 text-2xl font-extrabold text-emerald-700 dark:text-emerald-300">
              {painel.kpis.homologados}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
              {painel.kpis.taxaHomologacaoPct}% das decisões finalizadas
            </p>
            <p className="mt-1.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
              {aba === 'fila' && statusFiltro === 'GRUPO_HOMOLOGADOS'
                ? 'Filtro ativo'
                : 'Ver aprovados →'}
            </p>
          </button>

          <button
            type="button"
            onClick={() => ativarFiltroCard({ aba: 'fila', status: 'DEVOLVIDO_NOTA' })}
            aria-pressed={aba === 'fila' && statusFiltro === 'DEVOLVIDO_NOTA'}
            className={`group rounded-2xl border p-4 text-left shadow-sm transition-all duration-150 hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 cursor-pointer ${
              aba === 'fila' && statusFiltro === 'DEVOLVIDO_NOTA'
                ? 'border-rose-400 bg-rose-50/70 ring-1 ring-rose-300 dark:border-rose-500/60 dark:bg-rose-500/15 dark:ring-rose-500/40'
                : 'border-slate-200 bg-white hover:border-rose-300 dark:border-white/10 dark:bg-[#111827] dark:hover:border-rose-500/40'
            }`}
          >
            <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              <span>Com Exigência</span>
              <AlertTriangle className="h-4 w-4 text-rose-600 dark:text-rose-400" />
            </div>
            <p className="mt-2 text-2xl font-extrabold text-rose-700 dark:text-rose-300">
              {painel.kpis.devolvidosNota}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
              Nota Devolutiva emitida
            </p>
            <p className="mt-1.5 text-[10px] font-semibold text-rose-700 dark:text-rose-300">
              {aba === 'fila' && statusFiltro === 'DEVOLVIDO_NOTA'
                ? 'Filtro ativo'
                : 'Ver exigências →'}
            </p>
          </button>

          <button
            type="button"
            onClick={() => ativarFiltroCard({ aba: 'correicao', status: 'TODOS' })}
            aria-pressed={aba === 'correicao'}
            className={`group rounded-2xl border p-4 text-left shadow-sm transition-all duration-150 hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 cursor-pointer ${
              aba === 'correicao'
                ? 'border-sky-400 bg-sky-50/70 ring-1 ring-sky-300 dark:border-sky-500/60 dark:bg-sky-500/15 dark:ring-sky-500/40'
                : 'border-slate-200 bg-white hover:border-sky-300 dark:border-white/10 dark:bg-[#111827] dark:hover:border-sky-500/40'
            }`}
          >
            <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              <span>Histórico de Ações</span>
              <ShieldCheck className="h-4 w-4 text-sky-600 dark:text-sky-400" />
            </div>
            <p className="mt-2 text-2xl font-extrabold text-slate-900 dark:text-white">
              {painel.kpis.totalEventosWorm}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
              {painel.kpis.totalExportacoesDocx}{' '}
              {painel.kpis.totalExportacoesDocx === 1
                ? 'arquivo Word gerado'
                : 'arquivos Word gerados'}
            </p>
            <p className="mt-1.5 text-[10px] font-semibold text-sky-700 dark:text-sky-300">
              {aba === 'correicao' ? 'Aba ativa' : 'Ver histórico →'}
            </p>
          </button>

          <Link
            href="/qualificacao-registral/base-ia"
            className="group block rounded-2xl border border-slate-200 bg-white p-4 text-left shadow-sm transition-all duration-150 hover:-translate-y-0.5 hover:border-purple-300 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-500 dark:border-white/10 dark:bg-[#111827] dark:hover:border-purple-500/40"
          >
            <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              <span>Pesquisas na Base IA</span>
              <Sparkles className="h-4 w-4 text-purple-600 dark:text-purple-400" />
            </div>
            <p className="mt-2 text-2xl font-extrabold text-slate-900 dark:text-white">
              {painel.kpis.consultasBaseIaPeriodo}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
              consultas a leis e normas
            </p>
            <p className="mt-1.5 text-[10px] font-semibold text-purple-700 dark:text-purple-300">
              Abrir Base Jurídica ↗
            </p>
          </Link>
        </div>

        {/* Banner discreto quando ainda não há aprovadores configurados */}
        {outorgas.resumo.aptosAprovarWebri === 0 && aba !== 'outorgas' && (
          <div className="flex flex-col gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-200 sm:flex-row sm:items-center sm:justify-between print:hidden">
            <div className="flex items-start gap-2.5">
              <UserCheck className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-300" />
              <div>
                <p className="font-bold">
                  Nenhum colaborador habilitado ainda para aprovação final no WebRI
                </p>
                <p className="mt-0.5 opacity-90">
                  Por segurança jurídica (Lei nº 8.935/1994, art. 20), contas técnicas ficam em
                  Modo Apoio até que o Oficial, Substituto ou Escrevente Autorizado receba a
                  outorga nominal.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setAba('outorgas')}
              className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg bg-amber-600 px-3 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-amber-700"
            >
              Configurar Outorgas Agora
              <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Abas do Cockpit */}
        <div
          id="painel-oficial-conteudo"
          role="tablist"
          aria-label="Seções do Painel do Oficial"
          className="scroll-mt-4 flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200 bg-white p-2 shadow-sm dark:border-white/10 dark:bg-[#111827] print:hidden"
        >
          {(
            [
              {
                id: 'fila' as const,
                label: 'Fila de Aprovação',
                count: itensFiltrados.length,
                icon: Scale,
              },
              {
                id: 'indicadores' as const,
                label: 'Resumo & Desempenho',
                count: painel.produtividade.length,
                icon: BarChart3,
              },
              {
                id: 'correicao' as const,
                label: 'Andamentos',
                count: itensFiltrados.length,
                icon: ShieldCheck,
              },
              {
                id: 'outorgas' as const,
                label: 'Equipe Autorizada',
                count: outorgas.resumo.aptosAprovarWebri,
                icon: UserCheck,
              },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            const ativo = aba === t.id;
            return (
              <button
                key={t.id}
                role="tab"
                type="button"
                aria-selected={ativo}
                onClick={() => setAba(t.id)}
                className={
                  ativo
                    ? 'inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white shadow-sm transition sm:text-sm'
                    : 'inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/10 sm:text-sm'
                }
              >
                <Icon className="h-4 w-4" />
                <span>{t.label}</span>
                <span
                  className={
                    ativo
                      ? 'rounded-full bg-indigo-500 px-2 py-0.5 text-[10px] font-bold text-white'
                      : 'rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-bold text-slate-700 dark:bg-white/10 dark:text-slate-300'
                  }
                >
                  {t.count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Barra de filtros compartilhada para Fila e Correição */}
        {(aba === 'fila' || aba === 'correicao') && (
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/10 dark:bg-[#111827] print:hidden">
            <div className="flex flex-col gap-3 md:flex-row md:items-center">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={busca}
                  onChange={(e) => setBusca(e.target.value)}
                  placeholder="Buscar por protocolo, matrícula LV2, natureza ou escrevente..."
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-white/10 dark:bg-white/5 dark:text-white dark:placeholder:text-slate-500"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Filter className="h-4 w-4 text-slate-400" />
                <select
                  aria-label="Filtrar por situação"
                  value={statusFiltro}
                  onChange={(e) => setStatusFiltro(e.target.value)}
                  className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-800 focus:border-indigo-500 focus:outline-none dark:border-white/10 dark:bg-[#0B1020] dark:text-slate-200"
                >
                  <option value="TODOS">Todos os status</option>
                  <option value="GRUPO_EM_ANDAMENTO">Em andamento (ativos)</option>
                  <option value="GRUPO_HOMOLOGADOS">Homologados / Concluídos</option>
                  {STATUS_CANONICOS_QUALIFICACAO.map((st) => (
                    <option key={st} value={st}>
                      {statusCanonicoMeta(st).label}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Filtrar por escrevente qualificador"
                  value={qualificadorFiltro}
                  onChange={(e) => setQualificadorFiltro(e.target.value)}
                  className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-800 focus:border-indigo-500 focus:outline-none dark:border-white/10 dark:bg-[#0B1020] dark:text-slate-200"
                >
                  <option value="todos">Todos os qualificadores</option>
                  {painel.qualificadoresDisponiveis.map((nome) => (
                    <option key={nome} value={nome.toLowerCase()}>
                      {nome}
                    </option>
                  ))}
                  <option value="não atribuído">Não atribuído</option>
                </select>

                {filtrosAtivos && (
                  <button
                    type="button"
                    onClick={() => {
                      setBusca('');
                      setStatusFiltro('TODOS');
                      setQualificadorFiltro('todos');
                    }}
                    className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-2.5 py-2 text-xs font-semibold text-slate-600 transition hover:bg-slate-100 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/10"
                  >
                    <X className="h-3.5 w-3.5" />
                    Limpar
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* ABA 1: FILA DO GATE */}
        {aba === 'fila' && (
          <div className="rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-white/10 dark:bg-[#111827]">
            <div className="border-b border-slate-200 px-5 py-3.5 dark:border-white/10">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  Fila Prioritária de Aprovação
                </h2>
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  {itensFiltrados.length} dossiê(s) ordenado(s) por urgência de atuação e prazo de prenotação
                </span>
              </div>
            </div>

            {feedbackEstorno && (
              <div
                role="status"
                className={`mx-5 mt-3 flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2 text-xs font-medium ${
                  feedbackEstorno.kind === 'ok'
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-200'
                    : 'border-rose-300 bg-rose-50 text-rose-900 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-200'
                }`}
              >
                <span>{feedbackEstorno.text}</span>
                <button
                  type="button"
                  onClick={() => setFeedbackEstorno(null)}
                  className="cursor-pointer rounded p-0.5 hover:opacity-80"
                  aria-label="Fechar aviso"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            {itensFiltrados.length === 0 ? (
              <div className="p-10 text-center">
                <Scale className="mx-auto h-8 w-8 text-slate-300 dark:text-slate-600" />
                <p className="mt-3 text-sm font-semibold text-slate-700 dark:text-slate-200">
                  Nenhum dossiê encontrado para o período e filtros selecionados.
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Abra protocolos no Assistente Registral para iniciar dossiês de qualificação e acompanhá-los aqui.
                </p>
              </div>
            ) : (
              <>
                {/* Desktop table */}
                <div className="hidden overflow-x-auto lg:block">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:border-white/10 dark:bg-white/5 dark:text-slate-400">
                        <th className="px-4 py-3">Protocolo</th>
                        <th className="px-4 py-3">Matrículas LV2</th>
                        <th className="px-4 py-3">Prazo Prenotação</th>
                        <th className="px-4 py-3">Status &amp; Checklist</th>
                        <th className="px-4 py-3">Contraditório WebRI</th>
                        <th className="px-4 py-3">Aprovação</th>
                        <th className="px-4 py-3">Qualificador</th>
                        <th className="px-4 py-3 text-right">Ação</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-white/5">
                      {itensFiltrados.map((item) => {
                        const permEstorno = podeEstornarDecisaoDossie({
                          statusCanonico: item.statusCanonico,
                          qualificadorAtualId: null,
                          gateUsuarioId: null,
                          usuarioAtualId: currentUserId ?? null,
                          papelSistema,
                          papelRegistral,
                          canHomologarGate,
                        });
                        return (
                          <FilaDesktopRow
                            key={item.id}
                            item={item}
                            tipoEstornoPermitido={permEstorno.permitido ? permEstorno.tipoEstorno : null}
                            onSolicitarEstorno={(alvo) => {
                              setMotivoEstornoDraft('');
                              setEstornoAlvo(alvo);
                            }}
                          />
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Mobile cards */}
                <div className="divide-y divide-slate-100 dark:divide-white/5 lg:hidden">
                  {itensFiltrados.map((item) => {
                    const st = statusCanonicoMeta(item.statusCanonico);
                    return (
                      <div key={item.id} className="space-y-2.5 p-4">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="text-sm font-bold text-slate-900 dark:text-white">
                              {item.numeroProtocolo}
                            </p>
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              {item.naturezaTitulo || 'Natureza não informada'}
                            </p>
                          </div>
                          <span
                            className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-semibold ${item.urgencia.badgeClass}`}
                          >
                            {item.urgencia.label}
                          </span>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          <span
                            className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-semibold ${st.badgeClass}`}
                          >
                            {st.shortLabel}
                          </span>
                          {item.matriculas.map((m) => (
                            <span
                              key={m}
                              className="inline-flex rounded-md border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[11px] font-mono font-semibold text-indigo-800 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-200"
                            >
                              Mat. {m}
                            </span>
                          ))}
                        </div>
                        <div className="flex items-center justify-between pt-1 text-xs text-slate-600 dark:text-slate-300">
                          <span>{item.qualificadorAtualNome || 'Não atribuído'}</span>
                          <div className="flex items-center gap-1.5">
                            {(() => {
                              const permEstorno = podeEstornarDecisaoDossie({
                                statusCanonico: item.statusCanonico,
                                qualificadorAtualId: null,
                                gateUsuarioId: null,
                                usuarioAtualId: currentUserId ?? null,
                                papelSistema,
                                papelRegistral,
                                canHomologarGate,
                              });
                              if (!permEstorno.permitido || !permEstorno.tipoEstorno) return null;
                              const tipoEstorno = permEstorno.tipoEstorno;
                              return (
                                <button
                                  type="button"
                                  title={
                                    tipoEstorno === 'EXIGENCIAS'
                                      ? 'Estornar exigências e devolver protocolo para a fila em aberto'
                                      : 'Estornar status Conferido e devolver protocolo para a fila em aberto'
                                  }
                                  onClick={() => {
                                    setMotivoEstornoDraft('');
                                    setEstornoAlvo({
                                      recepcaoProcessoId: item.recepcaoProcessoId,
                                      numeroProtocolo: item.numeroProtocolo,
                                      tipo: tipoEstorno,
                                      responsavelNome:
                                        item.gateUsuarioNome ?? item.qualificadorAtualNome ?? null,
                                    });
                                  }}
                                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-xs font-semibold text-amber-800 transition hover:bg-amber-600 hover:text-white dark:border-amber-500/35 dark:bg-amber-500/15 dark:text-amber-200"
                                >
                                  <Undo2 className="h-3.5 w-3.5" />
                                  <span>Estornar</span>
                                </button>
                              );
                            })()}
                            <Link
                              href={`/qualificacao-registral?recepcaoProcessoId=${item.recepcaoProcessoId}`}
                              className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
                            >
                              Abrir Análise
                              <ArrowUpRight className="h-3.5 w-3.5" />
                            </Link>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        )}

        {/* ABA 2: INDICADORES & FATORES */}
        {aba === 'indicadores' && (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            {/* Assertividade Real da Qualificação Automática (Fase 4) */}
            {(() => {
              const assert = painel.assertividade;
              return (
                <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-2 dark:border-white/10 dark:bg-[#111827]">
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <div className="flex items-center gap-2">
                        <Sparkles className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                        <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                          Assertividade da Qualificação Automática
                        </h2>
                      </div>
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        Comparação real entre as sugestões automáticas e as decisões finais dos
                        escreventes autorizados no período.
                      </p>
                    </div>
                    <Link
                      href="/qualificacao-registral/base-ia"
                      className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-indigo-700 hover:underline dark:text-indigo-300"
                    >
                      <span>Abrir Base Jurídica IA</span>
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>

                  {feedbackAssertividade && (
                    <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-emerald-300 bg-emerald-50 px-3.5 py-2 text-xs font-medium text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-200">
                      <span>{feedbackAssertividade}</span>
                      <button
                        type="button"
                        onClick={() => setFeedbackAssertividade(null)}
                        className="cursor-pointer rounded p-0.5 hover:opacity-80"
                        aria-label="Fechar aviso"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}

                  {!assert ? (
                    <div className="mt-4 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4 text-xs text-slate-600 dark:border-white/10 dark:bg-white/[0.02] dark:text-slate-400">
                      Dados de assertividade indisponíveis neste momento.
                    </div>
                  ) : (
                    <div className="mt-4 space-y-4">
                      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                        <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 dark:border-white/10 dark:bg-white/[0.03]">
                          <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                            Assertividade Geral
                          </p>
                          <p className="mt-1 font-mono text-2xl font-bold text-slate-900 dark:text-white">
                            {assert.taxaAssertividadeGeralPct !== null
                              ? `${assert.taxaAssertividadeGeralPct}%`
                              : '—'}
                          </p>
                          <p className="mt-0.5 text-[10.5px] text-slate-500 dark:text-slate-400">
                            {assert.totalProtocolosComparados} comparado(s)
                          </p>
                        </div>

                        <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 dark:border-white/10 dark:bg-white/[0.03]">
                          <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                            Concordância Exata
                          </p>
                          <p className="mt-1 font-mono text-2xl font-bold text-indigo-700 dark:text-indigo-300">
                            {assert.taxaConcordanciaExataPct !== null
                              ? `${assert.taxaConcordanciaExataPct}%`
                              : '—'}
                          </p>
                          <p className="mt-0.5 text-[10.5px] text-slate-500 dark:text-slate-400">
                            {assert.concordanciaTotal} exato(s) · {assert.acertoComAjuste} c/ ajuste
                          </p>
                        </div>

                        <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 dark:border-white/10 dark:bg-white/[0.03]">
                          <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                            Sem Exigência Perdida
                          </p>
                          <p
                            className={`mt-1 font-mono text-2xl font-bold ${
                              assert.falsosNegativos > 0
                                ? 'text-rose-700 dark:text-rose-300'
                                : assert.taxaSemFalsoNegativoPct === 100
                                  ? 'text-emerald-700 dark:text-emerald-300'
                                  : 'text-slate-900 dark:text-white'
                            }`}
                          >
                            {assert.taxaSemFalsoNegativoPct !== null
                              ? `${assert.taxaSemFalsoNegativoPct}%`
                              : '—'}
                          </p>
                          <p className="mt-0.5 text-[10.5px] text-slate-500 dark:text-slate-400">
                            {assert.falsosNegativos} exigência(s) nova(s)
                          </p>
                        </div>

                        <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 dark:border-white/10 dark:bg-white/[0.03]">
                          <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                            Conferência Visual Ativada
                          </p>
                          <p className="mt-1 font-mono text-2xl font-bold text-amber-700 dark:text-amber-300">
                            {assert.conferenciaVisualConfirmada}
                          </p>
                          <p className="mt-0.5 text-[10.5px] text-slate-500 dark:text-slate-400">
                            {assert.falsosPositivos} alerta(s) descartado(s)
                          </p>
                        </div>
                      </div>

                      {assert.totalProtocolosComparados === 0 ? (
                        <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/70 p-4 text-xs text-slate-600 dark:border-white/10 dark:bg-white/[0.02] dark:text-slate-400">
                          Ainda não há protocolos comparáveis no período (
                          <strong>{assert.totalFinalizadosNoPeriodo}</strong> finalizado(s),{' '}
                          <strong>{assert.semPreQualificacaoCount}</strong> sem pré-qualificação
                          salva). Use <strong>Pré-Qualificar Concluídos</strong> na Mesa de
                          Qualificação e finalize um protocolo para iniciar a medição real.
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                          <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/50 p-3.5 dark:border-white/10 dark:bg-white/[0.02]">
                            <h3 className="text-xs font-bold text-slate-900 dark:text-white">
                              Desempenho por Tipo de Ato
                            </h3>
                            <div className="space-y-2.5">
                              {assert.porNatureza.map((row) => (
                                <div key={row.natureza} className="space-y-1">
                                  <div className="flex items-center justify-between gap-2 text-xs">
                                    <span className="truncate font-semibold text-slate-800 dark:text-slate-200">
                                      {row.natureza}
                                    </span>
                                    <span className="shrink-0 font-mono text-[11px] font-bold text-slate-700 dark:text-slate-300">
                                      {row.taxaAssertividadePct !== null
                                        ? `${row.taxaAssertividadePct}%`
                                        : 'Visual'}
                                    </span>
                                  </div>
                                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200/80 dark:bg-white/10">
                                    <div
                                      className="h-full rounded-full bg-emerald-600 transition-all dark:bg-emerald-400"
                                      style={{
                                        width: `${row.taxaAssertividadePct !== null ? Math.max(row.taxaAssertividadePct, 4) : 0}%`,
                                      }}
                                    />
                                  </div>
                                  <div className="text-[10.5px] text-slate-500 dark:text-slate-400">
                                    {row.acertos} acerto(s) · {row.falsosPositivos} descartado(s) ·{' '}
                                    {row.falsosNegativos} exig. nova(s) · {row.conferenciaVisual}{' '}
                                    visual
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>

                          <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/50 p-3.5 dark:border-white/10 dark:bg-white/[0.02]">
                            <h3 className="text-xs font-bold text-slate-900 dark:text-white">
                              Divergências para Calibração &amp; Aprendizado Contínuo
                            </h3>
                            {assert.divergenciasRecentes.length === 0 ? (
                              <p className="text-xs text-emerald-700 dark:text-emerald-300">
                                Nenhuma divergência registrada — concordância de 100% nos
                                protocolos analisados até aqui.
                              </p>
                            ) : (
                              <div className="space-y-2">
                                {assert.divergenciasRecentes.slice(0, 5).map((div) => {
                                  const salvo = Boolean(
                                    entendimentosSalvos[div.recepcaoProcessoId],
                                  );
                                  return (
                                    <div
                                      key={div.recepcaoProcessoId}
                                      className="space-y-1.5 rounded-lg border border-slate-200 bg-white p-2.5 text-xs dark:border-white/10 dark:bg-[#0B1020]"
                                    >
                                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                                        <span className="font-mono font-bold text-slate-900 dark:text-white">
                                          {div.numeroProtocolo} · {div.naturezaTitulo}
                                        </span>
                                        <span
                                          className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                                            div.classificacao === 'FALSO_NEGATIVO'
                                              ? 'border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-200'
                                              : div.classificacao === 'FALSO_POSITIVO'
                                                ? 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-200'
                                                : 'border-sky-300 bg-sky-50 text-sky-800 dark:border-sky-500/30 dark:bg-sky-500/15 dark:text-sky-200'
                                          }`}
                                        >
                                          {div.classificacaoLabel}
                                        </span>
                                      </div>
                                      <p className="text-[11px] text-slate-600 dark:text-slate-400">
                                        Automático: <strong>{div.vereditoIaLabel}</strong> →
                                        Escrevente: <strong>{div.decisaoHumanaLabel}</strong>
                                      </p>
                                      <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                                        <span className="text-[10px] text-slate-500 dark:text-slate-400">
                                          {div.fatoresDivergentes.join(', ') || 'Ajuste geral'}
                                        </span>
                                        {salvo ? (
                                          <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-emerald-700 dark:text-emerald-300">
                                            <CheckCircle2 className="h-3.5 w-3.5" />
                                            <span>Salvo na Base IA ✓</span>
                                          </span>
                                        ) : (
                                          <button
                                            type="button"
                                            disabled={!podeGerenciarOutorgas}
                                            onClick={() => abrirModalEntendimento(div)}
                                            className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2 py-1 text-[10.5px] font-semibold text-indigo-800 transition hover:bg-indigo-600 hover:text-white disabled:opacity-50 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-200"
                                          >
                                            <Sparkles className="h-3 w-3" />
                                            <span>Salvar como Entendimento 7º RI</span>
                                          </button>
                                        )}
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })()}

            {/* Assertividade de Redação (FIORIX × Editor WebRI) & Biblioteca Padrão Ouro (Fase B) */}
            {(() => {
              const rw = redacaoWebriOverride ?? painel.assertividadeRedacaoWebri ?? null;
              if (!rw) return null;
              return (
                <div className="rounded-2xl border border-violet-200 bg-white p-5 shadow-sm lg:col-span-2 dark:border-violet-500/25 dark:bg-[#111827]">
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Sparkles className="h-4 w-4 text-violet-600 dark:text-violet-400" />
                        <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                          Assertividade de Redação (FIORIX × Editor WebRI) &amp; Biblioteca Padrão Ouro
                        </h2>
                        <span className="rounded-full border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300">
                          100% Read-Only · Anonimizado LGPD
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        Calibração contínua do Redator Multi-Ato com os atos reais registrados em 2024–2026 no Editor WebRI (<code>tblWRIVersoesExtratos</code>).
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={sincronizandoWebriLote}
                      onClick={() => void sincronizarAssertividadeWebri()}
                      className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-violet-300 bg-violet-50 px-3 py-1.5 text-xs font-semibold text-violet-800 transition hover:bg-violet-600 hover:text-white disabled:opacity-50 dark:border-violet-500/35 dark:bg-violet-500/15 dark:text-violet-200"
                    >
                      {sincronizandoWebriLote ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <RefreshCw className="h-3.5 w-3.5" />
                      )}
                      <span>{sincronizandoWebriLote ? 'Comparando...' : 'Sincronizar com WebRI'}</span>
                    </button>
                  </div>

                  {feedbackWebriLote && (
                    <div
                      className={`mt-3 flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2 text-xs font-medium ${
                        feedbackWebriLote.kind === 'ok'
                          ? 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-200'
                          : 'border-rose-300 bg-rose-50 text-rose-900 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-200'
                      }`}
                    >
                      <span>{feedbackWebriLote.text}</span>
                      <button
                        type="button"
                        onClick={() => setFeedbackWebriLote(null)}
                        className="cursor-pointer rounded p-0.5 hover:opacity-80"
                        aria-label="Fechar aviso"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}

                  <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
                    <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 dark:border-white/10 dark:bg-white/[0.03]">
                      <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                        Similaridade Média
                      </p>
                      <p className="mt-1 font-mono text-2xl font-bold text-violet-700 dark:text-violet-300">
                        {rw.redacao.similaridadeMediaPct !== null ? `${rw.redacao.similaridadeMediaPct}%` : '—'}
                      </p>
                      <p className="mt-0.5 text-[10.5px] text-slate-500 dark:text-slate-400">
                        {rw.redacao.altaAderenciaCount} alta aderência
                      </p>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 dark:border-white/10 dark:bg-white/[0.03]">
                      <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                        Aderência Estrutural 7º RI
                      </p>
                      <p className="mt-1 font-mono text-2xl font-bold text-emerald-700 dark:text-emerald-300">
                        {rw.redacao.aderenciaEstruturalMediaPct !== null
                          ? `${rw.redacao.aderenciaEstruturalMediaPct}%`
                          : '—'}
                      </p>
                      <p className="mt-0.5 text-[10.5px] text-slate-500 dark:text-slate-400">
                        5 pilares formais do ato
                      </p>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 dark:border-white/10 dark:bg-white/[0.03]">
                      <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                        Comparados / Fila
                      </p>
                      <p className="mt-1 font-mono text-2xl font-bold text-slate-900 dark:text-white">
                        {rw.redacao.totalComparados}
                      </p>
                      <p className="mt-0.5 text-[10.5px] text-slate-500 dark:text-slate-400">
                        {rw.redacao.aguardandoWebri} aguardando WebRI
                      </p>
                    </div>
                    <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/50 p-3.5 dark:border-emerald-500/25 dark:bg-emerald-500/10">
                      <p className="text-[11px] font-semibold text-emerald-800 dark:text-emerald-300">
                        Biblioteca Padrão Ouro
                      </p>
                      <p className="mt-1 font-mono text-2xl font-bold text-emerald-800 dark:text-emerald-200">
                        {rw.biblioteca.totalAtos}
                      </p>
                      <p className="mt-0.5 text-[10.5px] text-emerald-700/80 dark:text-emerald-300/80">
                        {rw.biblioteca.negociosCobertos} negócios · {rw.biblioteca.promptsCobertos} prompts
                      </p>
                    </div>
                  </div>

                  {rw.redacao.comparacoesRecentes.length > 0 && (
                    <div className="mt-4 space-y-2 rounded-xl border border-slate-200 bg-slate-50/50 p-3.5 dark:border-white/10 dark:bg-white/[0.02]">
                      <h3 className="text-xs font-bold text-slate-900 dark:text-white">
                        Comparações Recentes (FIORIX × WebRI)
                      </h3>
                      <div className="space-y-1.5">
                        {rw.redacao.comparacoesRecentes.slice(0, 6).map((item) => (
                          <div
                            key={item.id}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-white/10 dark:bg-[#0B1020]"
                          >
                            <div className="min-w-0">
                              <span className="font-mono font-bold text-slate-900 dark:text-white">
                                {item.numeroProtocolo} · {item.codigoAto}
                              </span>
                              {item.negocioNome && (
                                <span className="ml-2 text-slate-600 dark:text-slate-300">
                                  {item.negocioNome}
                                </span>
                              )}
                              {item.promptSlug && (
                                <span className="ml-2 font-mono text-[10px] text-slate-500 dark:text-slate-400">
                                  {item.promptSlug}
                                </span>
                              )}
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              {item.status === 'COMPARADO' ? (
                                <>
                                  <span className="rounded-full border border-violet-300 bg-violet-50 px-2 py-0.5 font-mono text-[10px] font-semibold text-violet-800 dark:border-violet-500/30 dark:bg-violet-500/15 dark:text-violet-200">
                                    Sim {item.similaridadeGeralPct ?? 0}%
                                  </span>
                                  <span className="rounded-full border border-emerald-300 bg-emerald-50 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300">
                                    Est {item.aderenciaEstruturalPct ?? 0}%
                                  </span>
                                  {item.classificacaoLabel && (
                                    <span className="text-[10.5px] font-medium text-slate-600 dark:text-slate-300">
                                      {item.classificacaoLabel}
                                    </span>
                                  )}
                                </>
                              ) : (
                                <span className="rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300">
                                  Aguardando WebRI
                                </span>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Fase E — Calibração Contínua de Prompts (FIORIX × WebRI) */}
                  <div className="mt-4 space-y-2 rounded-xl border border-indigo-200/80 bg-indigo-50/40 p-3.5 dark:border-indigo-500/25 dark:bg-indigo-500/[0.06]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-xs font-bold text-slate-900 dark:text-white">
                          Calibração Contínua de Prompts (Onde os Escreventes Mais Editam)
                        </h3>
                        <p className="text-[10.5px] text-slate-600 dark:text-slate-400">
                          Priorização automática para refinar prompts com base na distância entre a minuta FIORIX e o ato registrado no WebRI.
                        </p>
                      </div>
                      <Link
                        href="/qualificacao-registral/base-ia"
                        className="text-[11px] font-semibold text-indigo-700 hover:underline dark:text-indigo-300"
                      >
                        Abrir Base Jurídica IA →
                      </Link>
                    </div>

                    {(rw.redacao.promptsParaCalibracao?.length ?? 0) > 0 ? (
                      <div className="space-y-2">
                        {rw.redacao.promptsParaCalibracao!.slice(0, 8).map((p) => {
                          const badgeCls =
                            p.prioridadeAjuste === 'ALTA'
                              ? 'border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-200'
                              : p.prioridadeAjuste === 'MEDIA'
                                ? 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-200'
                                : 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-200';
                          const badgeLabel =
                            p.prioridadeAjuste === 'ALTA'
                              ? 'Ajuste Prioritário'
                              : p.prioridadeAjuste === 'MEDIA'
                                ? 'Atenção'
                                : 'Calibrado';
                          const barCls =
                            p.prioridadeAjuste === 'ALTA'
                              ? 'bg-rose-500'
                              : p.prioridadeAjuste === 'MEDIA'
                                ? 'bg-amber-500'
                                : 'bg-emerald-500';
                          return (
                            <div
                              key={p.promptSlug}
                              className="space-y-1.5 rounded-lg border border-slate-200 bg-white p-3 text-xs dark:border-white/10 dark:bg-[#0B1020]"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="min-w-0">
                                  <span className="font-mono font-bold text-slate-900 dark:text-white">
                                    {p.promptSlug}
                                  </span>
                                  {p.negocioExemplo && (
                                    <span className="ml-2 text-[11px] text-slate-600 dark:text-slate-300">
                                      {p.negocioExemplo}
                                    </span>
                                  )}
                                  <span className="ml-2 text-[10px] text-slate-500 dark:text-slate-400">
                                    ({p.totalComparados} comp.)
                                  </span>
                                </div>
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${badgeCls}`}>
                                    {badgeLabel}
                                  </span>
                                  <span className="font-mono text-[10.5px] font-semibold text-slate-700 dark:text-slate-300">
                                    Edição {p.taxaEdicaoMediaPct}% · Sim {p.similaridadeMediaPct}% · Est {p.aderenciaEstruturalMediaPct}%
                                  </span>
                                </div>
                              </div>
                              <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-white/10">
                                <div
                                  className={`h-full rounded-full ${barCls}`}
                                  style={{ width: `${Math.max(6, Math.min(100, p.similaridadeMediaPct))}%` }}
                                />
                              </div>
                              {p.principaisDiferencas.length > 0 && (
                                <div className="flex flex-wrap gap-1">
                                  {p.principaisDiferencas.map((diff) => (
                                    <span
                                      key={diff}
                                      className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] text-slate-700 dark:border-white/10 dark:bg-white/5 dark:text-slate-300"
                                    >
                                      {diff}
                                    </span>
                                  ))}
                                </div>
                              )}
                              <p className="text-[11px] text-slate-600 dark:text-slate-400">
                                {p.sugestaoCalibracao}
                              </p>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="rounded-lg border border-dashed border-indigo-300 bg-white/80 px-3 py-2 text-[11px] text-slate-600 dark:border-indigo-500/30 dark:bg-[#0B1020]/60 dark:text-slate-300">
                        Nenhuma comparação concluída ainda. Assim que minutas geradas pelo FIORIX forem registradas no WebRI, clique em <strong>Sincronizar com WebRI</strong> para ranquear automaticamente quais prompts precisam de ajuste fino.
                      </div>
                    )}
                  </div>

                  {rw.biblioteca.topNegocios.length > 0 && (
                    <div className="mt-4 flex flex-wrap gap-1.5">
                      {rw.biblioteca.topNegocios.slice(0, 10).map((neg) => (
                        <span
                          key={`${neg.negocioId}-${neg.tipoAto}`}
                          title={neg.promptSlug ? `Prompt: ${neg.promptSlug} · Linter médio: ${neg.linterMedio}/100` : `Linter médio: ${neg.linterMedio}/100`}
                          className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[10.5px] font-medium text-slate-700 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-300"
                        >
                          <strong>{neg.tipoAto}</strong> {neg.negocioNome}{' '}
                          <span className="font-mono text-[10px] text-slate-500">({neg.quantidade})</span>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              );
            })()}

            {/* Devoluções por Fator */}
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-[#111827]">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Principais Motivos de Devolução
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Resumo das exigências mais frequentes nas Notas Devolutivas do período.
              </p>
              <div className="mt-4 space-y-3">
                {painel.devolucoesPorFator.map((row) => {
                  const widthPct = Math.round((row.quantidade / maxFatorQtd) * 100);
                  const meta = FATORES_EXIGENCIA_META[row.fator];
                  return (
                    <div key={row.fator} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-semibold ${meta.badgeClass}`}>
                          {row.label}
                        </span>
                        <span className="font-mono font-bold text-slate-800 dark:text-slate-200">
                          {row.quantidade} ({row.percentual}%)
                        </span>
                      </div>
                      <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-white/10">
                        <div
                          className="h-full rounded-full bg-indigo-600 transition-all dark:bg-indigo-400"
                          style={{ width: `${row.quantidade > 0 ? Math.max(widthPct, 4) : 0}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Funil por Status Canônico */}
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-[#111827]">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Situação dos Títulos por Etapa
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Distribuição dos protocolos em cada fase da qualificação no período.
              </p>
              <div className="mt-4 space-y-3">
                {STATUS_CANONICOS_QUALIFICACAO.map((st: StatusCanonicoQualificacao) => {
                  const qtd = painel.porStatus[st] ?? 0;
                  const widthPct = Math.round((qtd / maxStatusQtd) * 100);
                  const meta = statusCanonicoMeta(st);
                  return (
                    <div key={st} className="space-y-1">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-semibold ${meta.badgeClass}`}>
                          {meta.label}
                        </span>
                        <span className="font-mono font-bold text-slate-800 dark:text-slate-200">
                          {qtd}
                        </span>
                      </div>
                      <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-white/10">
                        <div
                          className="h-full rounded-full bg-emerald-600 transition-all dark:bg-emerald-400"
                          style={{ width: `${qtd > 0 ? Math.max(widthPct, 4) : 0}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Produtividade por Escrevente */}
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-[#111827]">
              <div className="flex items-center gap-2">
                <Users className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  Produtividade por Escrevente Qualificador
                </h2>
              </div>
              {painel.produtividade.length === 0 ? (
                <p className="mt-4 text-xs text-slate-500 dark:text-slate-400">
                  Ainda não há registros de produtividade no período selecionado.
                </p>
              ) : (
                <div className="mt-4 overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:border-white/10 dark:text-slate-400">
                        <th className="py-2 pr-3">Escrevente</th>
                        <th className="px-2 py-2 text-center">Dossiês</th>
                        <th className="px-2 py-2 text-center">Em Análise</th>
                        <th className="px-2 py-2 text-center">Homolog.</th>
                        <th className="px-2 py-2 text-center">Devolv.</th>
                        <th className="py-2 pl-2 text-right">Registros</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-white/5">
                      {painel.produtividade.map((p) => (
                        <tr key={p.qualificadorNome}>
                          <td className="py-2.5 pr-3 font-semibold text-slate-800 dark:text-slate-200">
                            {p.qualificadorNome}
                          </td>
                          <td className="px-2 py-2.5 text-center font-mono font-bold text-slate-900 dark:text-white">
                            {p.totalDossies}
                          </td>
                          <td className="px-2 py-2.5 text-center font-mono text-sky-700 dark:text-sky-300">
                            {p.emAndamento}
                          </td>
                          <td className="px-2 py-2.5 text-center font-mono text-emerald-700 dark:text-emerald-300">
                            {p.homologados}
                          </td>
                          <td className="px-2 py-2.5 text-center font-mono text-rose-700 dark:text-rose-300">
                            {p.devolvidos}
                          </td>
                          <td className="py-2.5 pl-2 text-right font-mono text-slate-600 dark:text-slate-400">
                            {p.eventosWorm}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Exigências Padrão Mais Usadas */}
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-[#111827]">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <BookOpen className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                    <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                      Exigências Padrão Mais Usadas
                    </h2>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    Ranking dos textos prontos mais aplicados pela equipe nas Notas Devolutivas.
                  </p>
                </div>
                <Link
                  href="/qualificacao-registral/modelos-nota"
                  className="shrink-0 text-xs font-semibold text-indigo-700 hover:underline dark:text-indigo-300"
                >
                  Ver todos os modelos →
                </Link>
              </div>

              {painel.topModelosNota.length === 0 ? (
                <p className="mt-4 text-xs text-slate-500 dark:text-slate-400">
                  Nenhum texto pronto cadastrado ou utilizado ainda.
                </p>
              ) : (
                <div className="mt-4 space-y-3">
                  {totalUsosModelos === 0 && (
                    <div className="rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 py-2.5 text-xs leading-relaxed text-indigo-900 dark:border-indigo-500/30 dark:bg-indigo-500/10 dark:text-indigo-200">
                      Nenhum texto pronto foi utilizado em Notas Devolutivas ainda. Abaixo estão
                      exemplos já disponíveis para acelerar a redação no Assistente Registral.
                    </div>
                  )}

                  <ul className="divide-y divide-slate-100 dark:divide-white/5">
                    {modelosExibidos.map((m, idx) => {
                      const hasUso = m.vezesUsada > 0;
                      const widthPct = Math.round((m.vezesUsada / maxUsoModelo) * 100);
                      return (
                        <li
                          key={m.id}
                          className="flex items-start gap-3 py-3 text-xs"
                        >
                          <div
                            className={
                              hasUso
                                ? 'mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-[11px] font-bold text-white'
                                : 'mt-2 h-2 w-2 shrink-0 rounded-full bg-slate-300 dark:bg-slate-600'
                            }
                          >
                            {hasUso ? idx + 1 : null}
                          </div>

                          <div className="min-w-0 flex-1 space-y-1.5">
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <p className="min-w-0 flex-1 line-clamp-2 font-semibold leading-snug text-slate-900 dark:text-white">
                                {m.titulo}
                              </p>
                              <span
                                className={
                                  hasUso
                                    ? 'shrink-0 rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-[11px] font-bold text-indigo-800 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-200'
                                    : 'shrink-0 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[10px] font-semibold text-slate-500 dark:border-white/10 dark:bg-white/5 dark:text-slate-400'
                                }
                              >
                                {hasUso
                                  ? m.vezesUsada === 1
                                    ? '1 uso'
                                    : `${m.vezesUsada} usos`
                                  : 'Ainda não usado'}
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold ${FATORES_EXIGENCIA_META[m.fator].badgeClass}`}
                              >
                                {FATORES_EXIGENCIA_META[m.fator].label}
                              </span>
                              <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                                Ref.: {m.codigo}
                              </span>
                              {m.statusCuradoria === 'REVISAO_NORMATIVA' && (
                                <span className="inline-flex rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-200">
                                  Revisar norma
                                </span>
                              )}
                            </div>

                            {hasUso && (
                              <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-white/10">
                                <div
                                  className="h-full rounded-full bg-indigo-600 transition-all dark:bg-indigo-400"
                                  style={{ width: `${Math.max(widthPct, 6)}%` }}
                                />
                              </div>
                            )}
                          </div>
                        </li>
                      );
                    })}
                  </ul>

                  {totalUsosModelos === 0 &&
                    painel.topModelosNota.length > modelosExibidos.length && (
                      <p className="border-t border-slate-100 pt-2.5 text-[11px] text-slate-500 dark:border-white/5 dark:text-slate-400">
                        Exibindo {modelosExibidos.length} de {painel.topModelosNota.length} textos
                        disponíveis neste resumo. Clique em{' '}
                        <Link
                          href="/qualificacao-registral/modelos-nota"
                          className="font-semibold text-indigo-700 hover:underline dark:text-indigo-300"
                        >
                          Ver todos os modelos
                        </Link>{' '}
                        para consultar a lista completa.
                      </p>
                    )}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ABA 3: AUDITORIA (CORREIÇÃO CGJ-SP) */}
        {aba === 'correicao' && (
          <div className="space-y-4">
            <div className="flex flex-col gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-2.5">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
                <div>
                  <p className="font-bold">
                    Pronto para Correição da CGJ-SP · Histórico Protegido contra Alterações
                  </p>
                  <p className="mt-0.5 leading-relaxed opacity-90">
                    Todo o histórico de qualificação é protegido contra exclusões ou alterações
                    indevidas. A planilha exportada é segura para abertura no Excel e{' '}
                    <strong>preserva o sigilo</strong> das anotações internas da equipe, exibindo
                    apenas decisões, responsáveis, datas e códigos de autenticidade (SHA-256).
                  </p>
                </div>
              </div>
              <a
                href={exportCsvUrl}
                download
                className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700 print:hidden"
              >
                <Download className="h-3.5 w-3.5" />
                Baixar Planilha (CSV)
              </a>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-white/10 dark:bg-[#111827]">
              {feedbackEstorno && (
              <div
                role="status"
                className={`mx-5 mt-3 flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2 text-xs font-medium ${
                  feedbackEstorno.kind === 'ok'
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-200'
                    : 'border-rose-300 bg-rose-50 text-rose-900 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-200'
                }`}
              >
                <span>{feedbackEstorno.text}</span>
                <button
                  type="button"
                  onClick={() => setFeedbackEstorno(null)}
                  className="cursor-pointer rounded p-0.5 hover:opacity-80"
                  aria-label="Fechar aviso"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            {itensFiltrados.length === 0 ? (
                <div className="p-10 text-center text-xs text-slate-500 dark:text-slate-400">
                  Nenhum dossiê para exibir no relatório de correição com os filtros atuais.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:border-white/10 dark:bg-white/5 dark:text-slate-400">
                        <th className="px-4 py-3">Protocolo / Matrícula</th>
                        <th className="px-4 py-3">Status</th>
                        <th className="px-4 py-3">Contraditório Ao Vivo</th>
                        <th className="px-4 py-3">Decisão de Aprovação</th>
                        <th className="px-4 py-3">Hash Minuta / Nota</th>
                        <th className="px-4 py-3">Último Hash DOCX</th>
                        <th className="px-4 py-3 text-center">Registros / DOCX</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-white/5">
                      {itensFiltrados.map((item) => {
                        const st = statusCanonicoMeta(item.statusCanonico);
                        const primaryHash =
                          item.gateHashMinutaAprovada ||
                          item.minutaHashSha256 ||
                          item.notaDevolutivaHashSha256;
                        return (
                          <tr
                            key={item.id}
                            className="hover:bg-slate-50 dark:hover:bg-white/5"
                          >
                            <td className="px-4 py-3 align-top">
                              <Link
                                href={`/qualificacao-registral?recepcaoProcessoId=${item.recepcaoProcessoId}`}
                                className="font-mono font-bold text-indigo-700 hover:underline dark:text-indigo-300"
                              >
                                {item.numeroProtocolo}
                              </Link>
                              <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                                {item.matriculas.length > 0
                                  ? `Mat. ${item.matriculas.join(', ')}`
                                  : 'Sem matrícula'}
                              </div>
                            </td>
                            <td className="px-4 py-3 align-top">
                              <span
                                className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-semibold ${st.badgeClass}`}
                              >
                                {st.shortLabel}
                              </span>
                              <div className="mt-1 text-[10px] text-slate-500 dark:text-slate-400">
                                {item.qualificadorAtualNome || 'Não atribuído'}
                              </div>
                            </td>
                            <td className="px-4 py-3 align-top">
                              {item.contraditorioAoVivoConfirmado ? (
                                <div>
                                  <span className="inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-300">
                                    <CheckCircle2 className="h-3.5 w-3.5" />
                                    Confirmado
                                  </span>
                                  <div className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400">
                                    {item.contraditorioConfirmadoPorNome || '—'} ·{' '}
                                    {formatarDataHora(item.contraditorioConfirmadoEm)}
                                  </div>
                                </div>
                              ) : (
                                <span className="text-amber-700 dark:text-amber-300">Pendente</span>
                              )}
                            </td>
                            <td className="px-4 py-3 align-top">
                              {item.gateDecisao ? (
                                <div>
                                  <span className="font-semibold text-slate-900 dark:text-white">
                                    {formatarDecisaoAprovacao(item.gateDecisao)}
                                  </span>
                                  <div className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400">
                                    {item.gateUsuarioNome || '—'} ({item.gatePapelRegistral || '—'})
                                  </div>
                                  <div className="text-[10px] text-slate-500 dark:text-slate-400">
                                    {formatarDataHora(item.gateDecididoEm)}
                                  </div>
                                </div>
                              ) : (
                                <span className="text-slate-500 dark:text-slate-400">
                                  Aguardando decisão
                                </span>
                              )}
                            </td>
                            <td className="px-4 py-3 align-top">
                              {primaryHash ? (
                                <button
                                  type="button"
                                  onClick={() => void copiarHash(primaryHash)}
                                  title={primaryHash}
                                  className="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[10px] text-slate-700 hover:bg-slate-100 dark:border-white/10 dark:bg-white/5 dark:text-slate-300"
                                >
                                  <span>{truncarHash(primaryHash)}</span>
                                  {hashCopiado === primaryHash ? (
                                    <Check className="h-3 w-3 text-emerald-600" />
                                  ) : (
                                    <Copy className="h-3 w-3" />
                                  )}
                                </button>
                              ) : (
                                <span className="text-slate-400">—</span>
                              )}
                            </td>
                            <td className="px-4 py-3 align-top">
                              {item.ultimaExportacaoHash ? (
                                <div>
                                  <button
                                    type="button"
                                    onClick={() => void copiarHash(item.ultimaExportacaoHash!)}
                                    title={item.ultimaExportacaoHash}
                                    className="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[10px] text-slate-700 hover:bg-slate-100 dark:border-white/10 dark:bg-white/5 dark:text-slate-300"
                                  >
                                    <span>{truncarHash(item.ultimaExportacaoHash)}</span>
                                    {hashCopiado === item.ultimaExportacaoHash ? (
                                      <Check className="h-3 w-3 text-emerald-600" />
                                    ) : (
                                      <Copy className="h-3 w-3" />
                                    )}
                                  </button>
                                  <div className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400">
                                    {formatarDataHora(item.ultimaExportacaoEm)}
                                  </div>
                                </div>
                              ) : (
                                <span className="text-slate-400">—</span>
                              )}
                            </td>
                            <td className="px-4 py-3 text-center align-top font-mono text-[11px] font-bold text-slate-800 dark:text-slate-200">
                              {item.qtdEventosWorm} / {item.qtdExportacoesDocx}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ABA 4: OUTORGAS & PRONTIDÃO EM PRODUÇÃO */}
        {aba === 'outorgas' && (
          <div className="space-y-5">
            {feedbackOutorga && (
              <div
                className={
                  feedbackOutorga.kind === 'ok'
                    ? 'flex items-center justify-between gap-2 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-200'
                    : 'flex items-center justify-between gap-2 rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-900 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-200'
                }
              >
                <span>{feedbackOutorga.text}</span>
                <button
                  type="button"
                  onClick={() => setFeedbackOutorga(null)}
                  className="rounded p-0.5 hover:opacity-80"
                  aria-label="Fechar aviso"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            {/* Seção 1: Etapas de Ativação do Sistema */}
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-[#111827]">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                    Etapas de Ativação do Sistema — {painel.tenantNome}
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    {outorgas.prontidao.percentualProntidao === 100
                      ? `Todas as ${outorgas.prontidao.totalMarcos} etapas foram concluídas — sistema pronto para uso completo no cartório (100%).`
                      : `Veja o que já está pronto para uso completo no cartório: ${outorgas.prontidao.concluidos} de ${outorgas.prontidao.totalMarcos} ${outorgas.prontidao.concluidos === 1 ? 'etapa concluída' : 'etapas concluídas'} (${outorgas.prontidao.percentualProntidao}%).`}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => void sincronizarBaseIa()}
                  disabled={sincronizandoIa || !podeGerenciarOutorgas}
                  className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {sincronizandoIa ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="h-3.5 w-3.5" />
                  )}
                  Atualizar Base Jurídica IA
                </button>
              </div>

              <div className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-white/10">
                <div
                  className="h-full rounded-full bg-emerald-600 transition-all dark:bg-emerald-400"
                  style={{ width: `${outorgas.prontidao.percentualProntidao}%` }}
                />
              </div>

              <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
                {outorgas.prontidao.marcos.map((marco) => {
                  const isOk = marco.status === 'CONCLUIDO';
                  const isWarn = marco.status === 'ATENCAO';
                  return (
                    <div
                      key={marco.codigo}
                      className={
                        isOk
                          ? 'rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 dark:border-emerald-500/30 dark:bg-emerald-500/10'
                          : isWarn
                            ? 'rounded-xl border border-amber-200 bg-amber-50 p-3.5 dark:border-amber-500/30 dark:bg-amber-500/10'
                            : 'rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-white/10 dark:bg-white/5'
                      }
                    >
                      <div className="flex items-start gap-2.5">
                        {isOk ? (
                          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                        ) : isWarn ? (
                          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                        ) : (
                          <Clock className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                        )}
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-slate-900 dark:text-white">
                            {marco.titulo}
                          </p>
                          <p className="mt-0.5 text-[11px] leading-relaxed text-slate-700 dark:text-slate-300">
                            {marco.resumo}
                          </p>
                          {marco.acaoSugerida && (
                            <p className="mt-1 text-[11px] font-semibold text-indigo-700 dark:text-indigo-300">
                              Próximo passo: {marco.acaoSugerida}
                            </p>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Seção 2: Gestão de Outorgas Registrais Nominais */}
            <div className="rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-white/10 dark:bg-[#111827]">
              <div className="space-y-3 border-b border-slate-200 p-5 dark:border-white/10">
                <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                  <div>
                    <div className="flex items-center gap-2">
                      <UserCheck className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                      <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                        Outorgas Registrais Nominais (Lei nº 8.935/1994, art. 20)
                      </h2>
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      Habilite quem possui fé pública para aprovar atos para o WebRI. Perfis RH e
                      VISITANTE são bloqueados automaticamente por política LGPD.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
                    <span className="rounded-full border border-slate-200 bg-slate-100 px-2.5 py-1 text-slate-700 dark:border-white/10 dark:bg-white/10 dark:text-slate-200">
                      Total: {outorgas.resumo.totalUsuarios}
                    </span>
                    <span className="rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-indigo-800 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-200">
                      Com outorga: {outorgas.resumo.comOutorgaAtiva}
                    </span>
                    <span className="rounded-full border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300">
                      Aprovadores WebRI: {outorgas.resumo.aptosAprovarWebri}
                    </span>
                  </div>
                </div>

                {!podeGerenciarOutorgas && (
                  <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700 dark:border-white/10 dark:bg-white/5 dark:text-slate-300">
                    <Lock className="h-3.5 w-3.5 shrink-0" />
                    <span>
                      Modo leitura: somente Oficial, Oficial Substituto ou Administrador podem
                      alterar outorgas registrais.
                    </span>
                  </div>
                )}

                <div className="flex flex-col gap-3 md:flex-row md:items-center">
                  <div className="relative flex-1">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      value={buscaOutorga}
                      onChange={(e) => setBuscaOutorga(e.target.value)}
                      placeholder="Buscar colaborador por nome, cargo ou departamento..."
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-white/10 dark:bg-white/5 dark:text-white dark:placeholder:text-slate-500"
                    />
                  </div>
                  <div className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-slate-200 bg-slate-100 p-1 dark:border-white/10 dark:bg-white/5">
                    {(
                      [
                        { id: 'lideranca' as const, label: 'Liderança e Substitutos' },
                        { id: 'ativas' as const, label: 'Com Outorga Ativa' },
                        { id: 'todos' as const, label: 'Todos' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setFiltroOutorga(opt.id)}
                        className={
                          filtroOutorga === opt.id
                            ? 'rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm'
                            : 'rounded-lg px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-white dark:text-slate-300 dark:hover:bg-white/10'
                        }
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {usuariosOutorgaFiltrados.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                  Nenhum colaborador encontrado com este filtro. Tente selecionar{' '}
                  <strong>Todos</strong>.
                </div>
              ) : (
                <>
                  {/* Desktop */}
                  <div className="hidden overflow-x-auto lg:block">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:border-white/10 dark:bg-white/5 dark:text-slate-400">
                          <th className="px-4 py-3">Colaborador</th>
                          <th className="px-4 py-3">Perfil Sistema</th>
                          <th className="px-4 py-3">Poder Atual</th>
                          <th className="px-4 py-3">Papel Registral</th>
                          <th className="px-4 py-3">Portaria / Observação</th>
                          <th className="px-4 py-3 text-right">Ação</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-white/5">
                        {usuariosOutorgaFiltrados.map((u) => {
                          const papelDraft = draftsPapel[u.id] ?? u.papelRegistralAtual;
                          const obsDraft =
                            draftsObs[u.id] !== undefined
                              ? draftsObs[u.id]
                              : (u.observacoes ?? '');
                          const salvando = salvandoUsuarioId === u.id;
                          return (
                            <tr
                              key={u.id}
                              className="transition hover:bg-slate-50 dark:hover:bg-white/5"
                            >
                              <td className="px-4 py-3 align-top">
                                <div className="font-semibold text-slate-900 dark:text-white">
                                  {u.nome}
                                </div>
                                <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                                  {[u.cargo, u.departamento].filter(Boolean).join(' · ') || u.email}
                                </div>
                              </td>
                              <td className="px-4 py-3 align-top">
                                <span className="inline-flex rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 font-mono text-[10px] font-bold text-slate-700 dark:border-white/10 dark:bg-white/10 dark:text-slate-200">
                                  {u.papelSistema}
                                </span>
                              </td>
                              <td className="px-4 py-3 align-top">
                                {u.bloqueadoLgpd ? (
                                  <span className="inline-flex items-center gap-1 rounded-full border border-rose-300 bg-rose-50 px-2 py-0.5 text-[10px] font-bold text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300">
                                    <Lock className="h-3 w-3" />
                                    Bloqueado LGPD
                                  </span>
                                ) : u.podeAprovarWebri ? (
                                  <span className="inline-flex items-center gap-1 rounded-full border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300">
                                    <CheckCircle2 className="h-3 w-3" />
                                    Aprova no WebRI
                                  </span>
                                ) : (
                                  <span className="inline-flex rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600 dark:border-white/10 dark:bg-white/5 dark:text-slate-400">
                                    Apenas Apoio
                                  </span>
                                )}
                              </td>
                              <td className="px-4 py-3 align-top">
                                <select
                                  aria-label={`Papel registral de ${u.nome}`}
                                  disabled={!podeGerenciarOutorgas || u.bloqueadoLgpd || salvando}
                                  value={papelDraft}
                                  onChange={(e) =>
                                    setDraftsPapel((prev) => ({
                                      ...prev,
                                      [u.id]: e.target.value as PapelRegistral,
                                    }))
                                  }
                                  className="w-full max-w-[230px] rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-800 disabled:opacity-60 dark:border-white/10 dark:bg-[#0B1020] dark:text-slate-200"
                                >
                                  {PAPEIS_REGISTRAIS_VALIDOS.map((p) => (
                                    <option key={p} value={p}>
                                      {PAPEIS_REGISTRAIS_LABELS[p]}
                                    </option>
                                  ))}
                                </select>
                              </td>
                              <td className="px-4 py-3 align-top">
                                <input
                                  type="text"
                                  disabled={!podeGerenciarOutorgas || u.bloqueadoLgpd || salvando}
                                  value={obsDraft}
                                  onChange={(e) =>
                                    setDraftsObs((prev) => ({ ...prev, [u.id]: e.target.value }))
                                  }
                                  placeholder="Ex.: Portaria nº 01/2026"
                                  className="w-full max-w-[200px] rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 placeholder:text-slate-400 disabled:opacity-60 dark:border-white/10 dark:bg-white/5 dark:text-slate-200"
                                />
                                {u.atribuidoPorNome && (
                                  <div className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400">
                                    Por {u.atribuidoPorNome} · {formatarDataHora(u.atualizadoEm)}
                                  </div>
                                )}
                              </td>
                              <td className="px-4 py-3 text-right align-top">
                                <button
                                  type="button"
                                  disabled={!podeGerenciarOutorgas || u.bloqueadoLgpd || salvando}
                                  onClick={() => void salvarOutorga(u.id, u.nome)}
                                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
                                >
                                  {salvando ? (
                                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                  ) : (
                                    <Save className="h-3.5 w-3.5" />
                                  )}
                                  Salvar
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Mobile */}
                  <div className="divide-y divide-slate-100 dark:divide-white/5 lg:hidden">
                    {usuariosOutorgaFiltrados.map((u) => {
                      const papelDraft = draftsPapel[u.id] ?? u.papelRegistralAtual;
                      const obsDraft =
                        draftsObs[u.id] !== undefined
                          ? draftsObs[u.id]
                          : (u.observacoes ?? '');
                      const salvando = salvandoUsuarioId === u.id;
                      return (
                        <div key={u.id} className="space-y-2.5 p-4">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <p className="text-sm font-bold text-slate-900 dark:text-white">
                                {u.nome}
                              </p>
                              <p className="text-xs text-slate-500 dark:text-slate-400">
                                {[u.cargo, u.departamento].filter(Boolean).join(' · ') || u.email}
                              </p>
                            </div>
                            <span className="inline-flex rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 font-mono text-[10px] font-bold text-slate-700 dark:border-white/10 dark:bg-white/10 dark:text-slate-200">
                              {u.papelSistema}
                            </span>
                          </div>
                          <div>
                            {u.bloqueadoLgpd ? (
                              <span className="inline-flex items-center gap-1 rounded-full border border-rose-300 bg-rose-50 px-2 py-0.5 text-[10px] font-bold text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300">
                                <Lock className="h-3 w-3" />
                                Bloqueado LGPD
                              </span>
                            ) : u.podeAprovarWebri ? (
                              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300">
                                <CheckCircle2 className="h-3 w-3" />
                                Aprova no WebRI
                              </span>
                            ) : (
                              <span className="inline-flex rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600 dark:border-white/10 dark:bg-white/5 dark:text-slate-400">
                                Apenas Apoio
                              </span>
                            )}
                          </div>
                          <select
                            aria-label={`Papel registral de ${u.nome}`}
                            disabled={!podeGerenciarOutorgas || u.bloqueadoLgpd || salvando}
                            value={papelDraft}
                            onChange={(e) =>
                              setDraftsPapel((prev) => ({
                                ...prev,
                                [u.id]: e.target.value as PapelRegistral,
                              }))
                            }
                            className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs text-slate-800 disabled:opacity-60 dark:border-white/10 dark:bg-[#0B1020] dark:text-slate-200"
                          >
                            {PAPEIS_REGISTRAIS_VALIDOS.map((p) => (
                              <option key={p} value={p}>
                                {PAPEIS_REGISTRAIS_LABELS[p]}
                              </option>
                            ))}
                          </select>
                          <div className="flex gap-2">
                            <input
                              type="text"
                              disabled={!podeGerenciarOutorgas || u.bloqueadoLgpd || salvando}
                              value={obsDraft}
                              onChange={(e) =>
                                setDraftsObs((prev) => ({ ...prev, [u.id]: e.target.value }))
                              }
                              placeholder="Portaria / observação..."
                              className="flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 dark:border-white/10 dark:bg-white/5 dark:text-slate-200"
                            />
                            <button
                              type="button"
                              disabled={!podeGerenciarOutorgas || u.bloqueadoLgpd || salvando}
                              onClick={() => void salvarOutorga(u.id, u.nome)}
                              className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                            >
                              {salvando ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <Save className="h-3.5 w-3.5" />
                              )}
                              Salvar
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Modal — Salvar divergência como Entendimento Interno 7º RI */}
      {entendimentoAlvo && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-entendimento-7ri-titulo"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-xs"
          onClick={() => {
            if (!salvandoEntendimento) setEntendimentoAlvo(null);
          }}
        >
          <div
            className="w-full max-w-xl rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-white/10 dark:bg-[#0F172A]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3
                  id="modal-entendimento-7ri-titulo"
                  className="text-sm font-bold text-slate-900 dark:text-white"
                >
                  Salvar como Entendimento Interno do 7º RI
                </h3>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Revise o texto antes de gravar na Base Jurídica IA (usado nas próximas análises
                  automáticas).
                </p>
              </div>
              <button
                type="button"
                disabled={salvandoEntendimento}
                onClick={() => setEntendimentoAlvo(null)}
                className="cursor-pointer rounded-lg p-1 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-white/10"
                aria-label="Fechar janela"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {erroEntendimento && (
              <div className="mt-3 rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-xs text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-200">
                {erroEntendimento}
              </div>
            )}

            <div className="mt-4 space-y-3 text-xs">
              <div>
                <label
                  htmlFor="ent7ri-ident"
                  className="mb-1 block font-semibold text-slate-700 dark:text-slate-200"
                >
                  Identificação
                </label>
                <input
                  id="ent7ri-ident"
                  type="text"
                  maxLength={140}
                  value={entIdentDraft}
                  onChange={(e) => setEntIdentDraft(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-white/10 dark:bg-white/5 dark:text-white"
                />
              </div>

              <div>
                <label
                  htmlFor="ent7ri-titulo"
                  className="mb-1 block font-semibold text-slate-700 dark:text-slate-200"
                >
                  Título
                </label>
                <input
                  id="ent7ri-titulo"
                  type="text"
                  maxLength={240}
                  value={entTituloDraft}
                  onChange={(e) => setEntTituloDraft(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-white/10 dark:bg-white/5 dark:text-white"
                />
              </div>

              <div>
                <label
                  htmlFor="ent7ri-resumo"
                  className="mb-1 block font-semibold text-slate-700 dark:text-slate-200"
                >
                  Resumo prático (opcional)
                </label>
                <input
                  id="ent7ri-resumo"
                  type="text"
                  maxLength={600}
                  value={entResumoDraft}
                  onChange={(e) => setEntResumoDraft(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-white/10 dark:bg-white/5 dark:text-white"
                />
              </div>

              <div>
                <label
                  htmlFor="ent7ri-texto"
                  className="mb-1 block font-semibold text-slate-700 dark:text-slate-200"
                >
                  Texto integral do entendimento
                </label>
                <textarea
                  id="ent7ri-texto"
                  rows={6}
                  maxLength={30000}
                  value={entTextoDraft}
                  onChange={(e) => setEntTextoDraft(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-white/10 dark:bg-white/5 dark:text-white"
                />
              </div>
            </div>

            <div className="mt-4 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={salvandoEntendimento}
                onClick={() => setEntendimentoAlvo(null)}
                className="cursor-pointer rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60 dark:border-white/10 dark:bg-white/5 dark:text-slate-200"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={
                  salvandoEntendimento ||
                  entIdentDraft.trim().length < 3 ||
                  entTituloDraft.trim().length < 5 ||
                  entTextoDraft.trim().length < 30
                }
                onClick={() => void salvarEntendimento7Ri()}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-60"
              >
                {salvandoEntendimento ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Save className="h-3.5 w-3.5" />
                )}
                <span>Salvar na Base Jurídica IA</span>
              </button>
            </div>
          </div>
        </div>
      )}
      {estornoAlvo && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="painel-modal-estorno-titulo"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
          onClick={(e) => {
            if (e.target === e.currentTarget && !enviandoEstorno) {
              setEstornoAlvo(null);
              setMotivoEstornoDraft('');
            }
          }}
        >
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-white/10 dark:bg-[#0F172A]">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300">
                  <Undo2 className="h-4 w-4" />
                </div>
                <div>
                  <h3
                    id="painel-modal-estorno-titulo"
                    className="text-sm font-bold text-slate-900 dark:text-white"
                  >
                    {estornoAlvo.tipo === 'EXIGENCIAS'
                      ? `Estornar Exigências — Protocolo ${estornoAlvo.numeroProtocolo}`
                      : `Estornar Conferido — Protocolo ${estornoAlvo.numeroProtocolo}`}
                  </h3>
                  {estornoAlvo.responsavelNome && (
                    <p className="mt-0.5 text-[11px] font-medium text-amber-700 dark:text-amber-300">
                      Registro anterior por: {estornoAlvo.responsavelNome}
                    </p>
                  )}
                </div>
              </div>
              <button
                type="button"
                disabled={enviandoEstorno}
                onClick={() => {
                  setEstornoAlvo(null);
                  setMotivoEstornoDraft('');
                }}
                className="cursor-pointer rounded-lg p-1 text-slate-500 transition hover:bg-slate-100 hover:text-slate-700 disabled:opacity-50 dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-white"
                aria-label="Fechar janela"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="mt-3 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              {estornoAlvo.tipo === 'EXIGENCIAS'
                ? 'Ao estornar, o protocolo deixa de constar como Devolvido com Nota de Exigências no FIORIX e volta para a fila em aberto. Exigências, texto da nota, checklist e todo o histórico de auditoria continuam preservados; nada é alterado no WebRI.'
                : 'Ao estornar, o protocolo deixa de constar como Conferido no FIORIX e volta para a fila em aberto. Checklist, minuta e todo o histórico de auditoria continuam preservados; nada é alterado no WebRI.'}
            </p>

            <div className="mt-4 space-y-2">
              <div className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                Sugestões rápidas de motivo (opcional)
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(estornoAlvo.tipo === 'EXIGENCIAS'
                  ? MOTIVOS_ESTORNO_EXIGENCIAS_SUGERIDOS
                  : MOTIVOS_ESTORNO_CONFERIDO_SUGERIDOS
                ).map((sugestao) => {
                  const selecionado = motivoEstornoDraft.trim() === sugestao;
                  return (
                    <button
                      key={sugestao}
                      type="button"
                      disabled={enviandoEstorno}
                      onClick={() => setMotivoEstornoDraft(selecionado ? '' : sugestao)}
                      className={`cursor-pointer rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                        selecionado
                          ? 'border-amber-600 bg-amber-600 text-white dark:border-amber-500 dark:bg-amber-500'
                          : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-white/10 dark:bg-white/5 dark:text-slate-300 dark:hover:bg-white/10'
                      }`}
                    >
                      {sugestao}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="mt-3 space-y-1.5">
              <label
                htmlFor="painel-motivo-estorno-input"
                className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200"
              >
                Motivo do estorno (opcional)
              </label>
              <textarea
                id="painel-motivo-estorno-input"
                rows={3}
                maxLength={500}
                disabled={enviandoEstorno}
                value={motivoEstornoDraft}
                onChange={(e) => setMotivoEstornoDraft(e.target.value)}
                placeholder={
                  estornoAlvo.tipo === 'EXIGENCIAS'
                    ? 'Ex.: Protocolo devolvido por engano ou exigências cumpridas.'
                    : 'Ex.: Protocolo homologado antes de conferir novo anexo ou ajuste na minuta.'
                }
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-amber-500 focus:outline-none dark:border-white/10 dark:bg-white/5 dark:text-white dark:placeholder:text-slate-500"
              />
              <div className="text-right font-mono text-[10px] text-slate-400">
                {motivoEstornoDraft.length}/500
              </div>
            </div>

            <div className="mt-4 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={enviandoEstorno}
                onClick={() => {
                  setEstornoAlvo(null);
                  setMotivoEstornoDraft('');
                }}
                className="cursor-pointer rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60 dark:border-white/10 dark:bg-white/5 dark:text-slate-200"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={enviandoEstorno}
                onClick={() => void confirmarEstornoPainel()}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-amber-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-amber-700 disabled:opacity-60"
              >
                {enviandoEstorno ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Undo2 className="h-3.5 w-3.5" />
                )}
                <span>Confirmar estorno</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function FilaDesktopRow({
  item,
  tipoEstornoPermitido,
  onSolicitarEstorno,
}: {
  item: PainelOficialDossieItemDTO;
  tipoEstornoPermitido: 'CONFERIDO' | 'EXIGENCIAS' | null;
  onSolicitarEstorno: (alvo: {
    recepcaoProcessoId: number;
    numeroProtocolo: string;
    tipo: 'CONFERIDO' | 'EXIGENCIAS';
    responsavelNome: string | null;
  }) => void;
}) {
  const st = statusCanonicoMeta(item.statusCanonico);
  return (
    <tr className="transition hover:bg-slate-50 dark:hover:bg-white/5">
      <td className="px-4 py-3 align-top">
        <div className="font-mono text-xs font-extrabold text-slate-900 dark:text-white">
          {item.numeroProtocolo}
        </div>
        <div className="mt-0.5 max-w-[190px] truncate text-[11px] text-slate-500 dark:text-slate-400">
          {item.naturezaTitulo || 'Natureza não informada'}
        </div>
      </td>
      <td className="px-4 py-3 align-top">
        <div className="flex flex-wrap gap-1">
          {item.matriculas.length === 0 ? (
            <span className="text-slate-400">—</span>
          ) : (
            item.matriculas.slice(0, 3).map((m) => (
              <span
                key={m}
                className="inline-flex rounded border border-indigo-200 bg-indigo-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-indigo-800 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-200"
              >
                Mat. {m}
              </span>
            ))
          )}
          {item.matriculas.length > 3 && (
            <span className="text-[10px] text-slate-500 dark:text-slate-400">
              +{item.matriculas.length - 3}
            </span>
          )}
        </div>
      </td>
      <td className="px-4 py-3 align-top">
        <span
          className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-bold ${item.urgencia.badgeClass}`}
        >
          {item.urgencia.label}
        </span>
        <div className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400">
          {formatarDataCurta(item.dataLimiteValidade)}
        </div>
      </td>
      <td className="px-4 py-3 align-top">
        <span
          className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-bold ${st.badgeClass}`}
        >
          {st.shortLabel}
        </span>
        <div className="mt-1 text-[10px] text-slate-500 dark:text-slate-400">
          Checklist {item.checklistOk}/{item.checklistTotal}
          {item.checklistImpeditivos > 0 && (
            <span className="ml-1 font-semibold text-rose-700 dark:text-rose-300">
              · {item.checklistImpeditivos} imp.
            </span>
          )}
        </div>
      </td>
      <td className="px-4 py-3 align-top">
        {item.contraditorioAoVivoConfirmado ? (
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
            <CheckCircle2 className="h-3.5 w-3.5" />
            Confirmado
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-700 dark:text-amber-300">
            <Clock className="h-3.5 w-3.5" />
            Pendente
          </span>
        )}
      </td>
      <td className="px-4 py-3 align-top">
        {item.gateDecisao ? (
          <div>
            <span className="text-[11px] font-semibold text-slate-800 dark:text-slate-200">
              {formatarDecisaoAprovacao(item.gateDecisao)}
            </span>
            <div className="text-[10px] text-slate-500 dark:text-slate-400">
              {item.gateUsuarioNome || '—'}
            </div>
          </div>
        ) : (
          <span className="text-[11px] text-slate-500 dark:text-slate-400">Aguardando</span>
        )}
      </td>
      <td className="px-4 py-3 align-top">
        <div className="text-[11px] font-semibold text-slate-800 dark:text-slate-200">
          {item.qualificadorAtualNome || 'Não atribuído'}
        </div>
        <div className="text-[10px] text-slate-500 dark:text-slate-400">
          {formatarDataHora(item.ultimaAtividadeEm)}
        </div>
      </td>
      <td className="px-4 py-3 text-right align-top">
        <div className="inline-flex items-center justify-end gap-1.5">
          {tipoEstornoPermitido && (
            <button
              type="button"
              title={
                tipoEstornoPermitido === 'EXIGENCIAS'
                  ? 'Estornar exigências e devolver protocolo para a fila em aberto'
                  : 'Estornar status Conferido e devolver protocolo para a fila em aberto'
              }
              onClick={() =>
                onSolicitarEstorno({
                  recepcaoProcessoId: item.recepcaoProcessoId,
                  numeroProtocolo: item.numeroProtocolo,
                  tipo: tipoEstornoPermitido,
                  responsavelNome:
                    item.gateUsuarioNome ?? item.qualificadorAtualNome ?? null,
                })
              }
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-[11px] font-semibold text-amber-800 transition hover:bg-amber-600 hover:text-white dark:border-amber-500/35 dark:bg-amber-500/15 dark:text-amber-200"
            >
              <Undo2 className="h-3.5 w-3.5" />
              <span>Estornar</span>
            </button>
          )}
          <Link
            href={`/qualificacao-registral?recepcaoProcessoId=${item.recepcaoProcessoId}`}
            className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1.5 text-[11px] font-semibold text-white transition hover:bg-indigo-700"
          >
            Abrir Análise
            <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </td>
    </tr>
  );
}
