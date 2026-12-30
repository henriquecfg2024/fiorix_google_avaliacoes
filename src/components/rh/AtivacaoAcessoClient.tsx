'use client';

import React, { useCallback, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowLeft,
  Ban,
  CheckCircle2,
  Clock,
  FileSearch,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  ShieldCheck,
  UserPlus,
  X,
} from 'lucide-react';
import {
  auditarEmailColaborador,
  detectarDominioPredominante,
  type EmailAuditResult,
} from '@/lib/rh/ativacao-acesso-email-audit';
import { ConferenciaEmailsZimbraModal } from './ConferenciaEmailsZimbraModal';
import type {
  ColaboradorAtivacaoItemDTO,
  PainelAtivacaoAcessoDTO,
  SolicitacaoTrocaEmailDTO,
} from '@/lib/rh/ativacao-acesso-server';
import {
  MAX_BATCH_INVITE_SIZE,
  MIN_MOTIVO_GESTAO_ACESSO_LENGTH,
  MIN_MOTIVO_TROCA_ATIVA_LENGTH,
  type AcaoStatusAcesso,
  type EmailChangeStatus,
  type EstadoAtivacaoConta,
  type SituacaoExibicaoAcesso,
} from '@/lib/rh/ativacao-acesso-engine';

interface AtivacaoAcessoClientProps {
  painelInicial: PainelAtivacaoAcessoDTO;
  departamentos: string[];
}

function formatDateTimeBr(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function situacaoExibicaoBadge(situacao: SituacaoExibicaoAcesso): { label: string; cls: string } {
  switch (situacao) {
    case 'NAO_CONVIDADO':
      return {
        label: 'Não convidado',
        cls: 'border-slate-300 bg-slate-100 text-slate-700 dark:border-white/15 dark:bg-white/10 dark:text-slate-200',
      };
    case 'CONVITE_ENVIADO':
      return {
        label: 'Convite enviado',
        cls: 'border-indigo-300 bg-indigo-50 text-indigo-800 dark:border-indigo-500/35 dark:bg-indigo-500/15 dark:text-indigo-200',
      };
    case 'CONVITE_EXPIRADO':
      return {
        label: 'Convite expirado',
        cls: 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-500/35 dark:bg-amber-500/15 dark:text-amber-200',
      };
    case 'ERRO_ENVIO':
      return {
        label: 'Erro no envio',
        cls: 'border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-500/35 dark:bg-rose-500/15 dark:text-rose-200',
      };
    case 'ATIVO':
      return {
        label: 'Ativo',
        cls: 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-500/35 dark:bg-emerald-500/15 dark:text-emerald-200',
      };
    case 'SUSPENSO':
      return {
        label: 'Suspenso',
        cls: 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-500/35 dark:bg-amber-500/15 dark:text-amber-200',
      };
    case 'REVOGADO':
      return {
        label: 'Revogado',
        cls: 'border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-500/35 dark:bg-rose-500/15 dark:text-rose-200',
      };
    default:
      return {
        label: 'Inativo',
        cls: 'border-slate-300 bg-slate-100 text-slate-600 dark:border-white/15 dark:bg-white/5 dark:text-slate-400',
      };
  }
}

interface ResultadoLoteDTO {
  enviados: number;
  falhasEntrega: number;
  ignorados: number;
  detalhes: Array<{
    userId: string;
    nome: string;
    email: string;
    status: 'ENVIADO' | 'FALHA_ENTREGA' | 'IGNORADO';
    mensagem: string;
  }>;
}

function solicitacaoStatusBadge(status: EmailChangeStatus): { label: string; cls: string } {
  switch (status) {
    case 'PENDING_APPROVAL':
      return {
        label: 'Aguardando aprovação',
        cls: 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-500/35 dark:bg-amber-500/15 dark:text-amber-200',
      };
    case 'APPROVED_AWAITING_CONFIRMATION':
      return {
        label: 'Aguardando confirmação',
        cls: 'border-indigo-300 bg-indigo-50 text-indigo-800 dark:border-indigo-500/35 dark:bg-indigo-500/15 dark:text-indigo-200',
      };
    case 'CONFIRMED':
      return {
        label: 'Confirmada',
        cls: 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-500/35 dark:bg-emerald-500/15 dark:text-emerald-200',
      };
    case 'REJECTED':
      return {
        label: 'Rejeitada',
        cls: 'border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-500/35 dark:bg-rose-500/15 dark:text-rose-200',
      };
    case 'EXPIRED':
      return {
        label: 'Expirada',
        cls: 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300',
      };
    default:
      return {
        label: 'Cancelada / Revogada',
        cls: 'border-slate-200 bg-slate-100 text-slate-600 dark:border-white/10 dark:bg-white/5 dark:text-slate-400',
      };
  }
}

export function AtivacaoAcessoClient({
  painelInicial,
  departamentos,
}: AtivacaoAcessoClientProps) {
  const [painel, setPainel] = useState<PainelAtivacaoAcessoDTO>(painelInicial);
  const [aba, setAba] = useState<'colaboradores' | 'solicitacoes'>('colaboradores');
  const [filtroEstado, setFiltroEstado] = useState<'TODOS' | EstadoAtivacaoConta>('TODOS');
  const [filtroKpi, setFiltroKpi] = useState<
    | 'NAO_CONVIDADO'
    | 'CONVITE_ENVIADO'
    | 'ATIVO'
    | 'SUSP_REVOG'
    | 'ERRO_EXPIRADO'
    | 'ELEGIVEIS_CONVIDADOS'
    | 'PRIMEIROS_ACESSOS'
    | null
  >(null);
  const [somenteSuspeitos, setSomenteSuspeitos] = useState(false);
  const tabelaRef = useRef<HTMLDivElement | null>(null);
  const [modalZimbraAberto, setModalZimbraAberto] = useState(false);
  const [busca, setBusca] = useState('');
  const [atualizando, setAtualizando] = useState(false);
  const [reenviandoId, setReenviandoId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  // Modal Corrigir E-mail (Pendente) ou Solicitar Troca (Ativada)
  const [alvoEmail, setAlvoEmail] = useState<ColaboradorAtivacaoItemDTO | null>(null);
  const [novoEmail, setNovoEmail] = useState('');
  const [confirmacaoEmail, setConfirmacaoEmail] = useState('');
  const [cpfConfirmacao, setCpfConfirmacao] = useState('');
  const [motivoEmail, setMotivoEmail] = useState('');
  const [senhaOperador, setSenhaOperador] = useState('');
  const [enviarNovoConvite, setEnviarNovoConvite] = useState(true);
  const [salvandoEmail, setSalvandoEmail] = useState(false);
  const [erroModalEmail, setErroModalEmail] = useState<string | null>(null);

  // Modal Decidir Solicitação (ADMIN/MASTER)
  const [solicitacaoAlvo, setSolicitacaoAlvo] = useState<{
    item: SolicitacaoTrocaEmailDTO;
    decisao: 'APROVAR' | 'REJEITAR';
  } | null>(null);
  const [senhaAprovador, setSenhaAprovador] = useState('');
  const [motivoRejeicao, setMotivoRejeicao] = useState('');
  const [processandoDecisao, setProcessandoDecisao] = useState(false);
  const [erroDecisao, setErroDecisao] = useState<string | null>(null);

  // Modal Novo Colaborador com Convite
  const [modalNovoAberto, setModalNovoAberto] = useState(false);
  const [novoNome, setNovoNome] = useState('');
  const [novoCadEmail, setNovoCadEmail] = useState('');
  const [novoCpf, setNovoCpf] = useState('');
  const [novoDept, setNovoDept] = useState(departamentos[0] || 'Atendimento');
  const [novoCargo, setNovoCargo] = useState('Auxiliar');
  const [novoRole, setNovoRole] = useState('COLABORADOR');
  const [criandoNovo, setCriandoNovo] = useState(false);
  const [erroNovo, setErroNovo] = useState<string | null>(null);

  // Seleção e envio de convites em lote
  const [selecionadosIds, setSelecionadosIds] = useState<string[]>([]);
  const [modalLoteAberto, setModalLoteAberto] = useState(false);
  const [enviandoLote, setEnviandoLote] = useState(false);
  const [resultadoLote, setResultadoLote] = useState<ResultadoLoteDTO | null>(null);

  // Modal Recuperar Senha
  const [alvoReset, setAlvoReset] = useState<ColaboradorAtivacaoItemDTO | null>(null);
  const [motivoReset, setMotivoReset] = useState('');
  const [enviandoReset, setEnviandoReset] = useState(false);
  const [erroReset, setErroReset] = useState<string | null>(null);

  // Modal Suspender / Revogar / Restabelecer
  const [alvoStatus, setAlvoStatus] = useState<{
    colab: ColaboradorAtivacaoItemDTO;
    acao: AcaoStatusAcesso;
  } | null>(null);
  const [motivoStatus, setMotivoStatus] = useState('');
  const [autorizacaoRef, setAutorizacaoRef] = useState('');
  const [confirmouStatus, setConfirmouStatus] = useState(false);
  const [salvandoStatus, setSalvandoStatus] = useState(false);
  const [erroStatus, setErroStatus] = useState<string | null>(null);

  // Modal Preparar Contas Legadas para 1º Convite (ADMIN/MASTER)
  const [modalPrepararAberto, setModalPrepararAberto] = useState(false);
  const [idsPreparar, setIdsPreparar] = useState<string[]>([]);
  const [senhaPreparar, setSenhaPreparar] = useState('');
  const [confirmouPreparar, setConfirmouPreparar] = useState(false);
  const [preparandoLegadas, setPreparandoLegadas] = useState(false);
  const [erroPreparar, setErroPreparar] = useState<string | null>(null);

  const recarregar = useCallback(async () => {
    setAtualizando(true);
    try {
      const res = await fetch('/api/rh/ativacao-acesso', { cache: 'no-store' });
      const body = await res.json().catch(() => null);
      if (res.ok && body?.ok && body.painel) {
        setPainel(body.painel as PainelAtivacaoAcessoDTO);
      } else {
        setFeedback({ kind: 'err', text: body?.error || 'Falha ao atualizar lista.' });
      }
    } catch {
      setFeedback({ kind: 'err', text: 'Erro de rede ao atualizar dados.' });
    } finally {
      setAtualizando(false);
    }
  }, []);

  const dominioPredominante = useMemo(
    () => detectarDominioPredominante(painel.colaboradores.map((c) => c.email)),
    [painel.colaboradores],
  );

  const auditoriaPorId = useMemo(() => {
    const map = new Map<string, EmailAuditResult>();
    for (const c of painel.colaboradores) {
      map.set(
        c.id,
        auditarEmailColaborador({ nome: c.nome, email: c.email }, { dominioPredominante }),
      );
    }
    return map;
  }, [dominioPredominante, painel.colaboradores]);

  const totalSuspeitos = useMemo(() => {
    let count = 0;
    for (const res of auditoriaPorId.values()) {
      if (res.suspeito) count += 1;
    }
    return count;
  }, [auditoriaPorId]);

  const ativarFiltroKpi = useCallback(
    (
      kpi:
        | 'NAO_CONVIDADO'
        | 'CONVITE_ENVIADO'
        | 'ATIVO'
        | 'SUSP_REVOG'
        | 'ERRO_EXPIRADO'
        | 'ELEGIVEIS_CONVIDADOS'
        | 'PRIMEIROS_ACESSOS',
    ) => {
      setAba('colaboradores');
      setSomenteSuspeitos(false);
      setFiltroEstado('TODOS');
      setFiltroKpi((prev) => (prev === kpi ? null : kpi));
      requestAnimationFrame(() => {
        tabelaRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      });
    },
    [],
  );

  const abrirAbaSolicitacoesPeloCard = useCallback(() => {
    setFiltroKpi(null);
    setAba((prev) => (prev === 'solicitacoes' ? 'colaboradores' : 'solicitacoes'));
    requestAnimationFrame(() => {
      tabelaRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });
  }, []);

  const colaboradoresFiltrados = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return painel.colaboradores.filter((c) => {
      if (filtroKpi === 'NAO_CONVIDADO' && c.situacaoExibicao !== 'NAO_CONVIDADO') return false;
      if (filtroKpi === 'CONVITE_ENVIADO' && c.situacaoExibicao !== 'CONVITE_ENVIADO') return false;
      if (filtroKpi === 'ATIVO' && c.estadoConta !== 'ATIVADA') return false;
      if (
        filtroKpi === 'SUSP_REVOG' &&
        c.estadoConta !== 'SUSPENSA' &&
        c.estadoConta !== 'REVOGADA' &&
        c.estadoConta !== 'INATIVA'
      ) {
        return false;
      }
      if (
        filtroKpi === 'ERRO_EXPIRADO' &&
        c.situacaoExibicao !== 'ERRO_ENVIO' &&
        c.situacaoExibicao !== 'CONVITE_EXPIRADO'
      ) {
        return false;
      }
      if (filtroKpi === 'ELEGIVEIS_CONVIDADOS' && !c.elegivelConvidado) return false;
      if (filtroKpi === 'PRIMEIROS_ACESSOS' && (!c.elegivelAdocao || !c.primeiroAcessoEm)) {
        return false;
      }
      if (!filtroKpi && filtroEstado !== 'TODOS' && c.estadoConta !== filtroEstado) return false;
      if (somenteSuspeitos && !auditoriaPorId.get(c.id)?.suspeito) return false;
      if (!q) return true;
      return (
        c.nome.toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q) ||
        (c.departamento || '').toLowerCase().includes(q) ||
        c.role.toLowerCase().includes(q)
      );
    });
  }, [auditoriaPorId, busca, filtroEstado, filtroKpi, painel.colaboradores, somenteSuspeitos]);

  const elegiveisLegadasLista = useMemo(
    () => painel.colaboradores.filter((c) => c.elegivelPreparacaoLegada),
    [painel.colaboradores],
  );

  const abrirModalPrepararLegadas = useCallback(() => {
    setIdsPreparar(elegiveisLegadasLista.map((c) => c.id));
    setSenhaPreparar('');
    setConfirmouPreparar(false);
    setErroPreparar(null);
    setModalPrepararAberto(true);
  }, [elegiveisLegadasLista]);

  const togglePrepararId = useCallback((userId: string) => {
    setIdsPreparar((prev) =>
      prev.includes(userId) ? prev.filter((id) => id !== userId) : [...prev, userId],
    );
  }, []);

  const handleConfirmarPrepararLegadas = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      if (preparandoLegadas) return;
      if (idsPreparar.length === 0) {
        setErroPreparar('Selecione ao menos uma conta para preparar.');
        return;
      }
      if (!confirmouPreparar) {
        setErroPreparar('Confirme que revisou a lista antes de prosseguir.');
        return;
      }
      if (!senhaPreparar) {
        setErroPreparar('Informe sua senha atual de administrador.');
        return;
      }
      setErroPreparar(null);
      setPreparandoLegadas(true);
      try {
        const res = await fetch('/api/rh/ativacao-acesso', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'preparar_contas_legadas_convite',
            senhaOperador: senhaPreparar,
            userIds: idsPreparar,
          }),
        });
        const body = await res.json().catch(() => null);
        if (!res.ok || !body?.ok) {
          setErroPreparar(body?.error || 'Não foi possível preparar as contas selecionadas.');
          return;
        }
        setModalPrepararAberto(false);
        setSenhaPreparar('');
        setConfirmouPreparar(false);
        setIdsPreparar([]);
        setFeedback({
          kind: 'ok',
          text: `${body.preparadasCount ?? 0} conta(s) preparada(s) para o 1º convite com sucesso. Elas agora aparecem como "Não convidado" e prontas para envio de convite individual ou em lote.`,
        });
        await recarregar();
      } catch {
        setErroPreparar('Erro de rede ao preparar contas legadas.');
      } finally {
        setPreparandoLegadas(false);
      }
    },
    [confirmouPreparar, idsPreparar, preparandoLegadas, recarregar, senhaPreparar],
  );

  const selecionadosSuspeitosCount = useMemo(
    () => selecionadosIds.filter((id) => auditoriaPorId.get(id)?.suspeito).length,
    [auditoriaPorId, selecionadosIds],
  );

  const elegiveisLoteVisiveis = useMemo(
    () => colaboradoresFiltrados.filter((c) => c.podeEnviarConvite),
    [colaboradoresFiltrados],
  );

  const selecionadosDetalhes = useMemo(
    () => painel.colaboradores.filter((c) => selecionadosIds.includes(c.id)),
    [painel.colaboradores, selecionadosIds],
  );

  const toggleSelecionado = useCallback((userId: string) => {
    setSelecionadosIds((prev) => {
      if (prev.includes(userId)) return prev.filter((id) => id !== userId);
      if (prev.length >= MAX_BATCH_INVITE_SIZE) {
        setFeedback({
          kind: 'err',
          text: `Selecione no máximo ${MAX_BATCH_INVITE_SIZE} colaboradores por lote.`,
        });
        return prev;
      }
      return [...prev, userId];
    });
  }, []);

  const selecionarPendentesVisiveis = useCallback(() => {
    const ids = elegiveisLoteVisiveis.slice(0, MAX_BATCH_INVITE_SIZE).map((c) => c.id);
    setSelecionadosIds(ids);
    if (elegiveisLoteVisiveis.length > MAX_BATCH_INVITE_SIZE) {
      setFeedback({
        kind: 'ok',
        text: `Primeiros ${MAX_BATCH_INVITE_SIZE} colaboradores elegíveis selecionados (limite seguro por lote).`,
      });
    }
  }, [elegiveisLoteVisiveis]);

  const handleConfirmarEnvioLote = useCallback(async () => {
    if (enviandoLote || selecionadosIds.length === 0) return;
    setEnviandoLote(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/rh/ativacao-acesso', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'enviar_convites_lote', userIds: selecionadosIds }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok || !body?.ok) {
        setFeedback({ kind: 'err', text: body?.error || 'Falha ao enviar convites em lote.' });
        return;
      }
      setModalLoteAberto(false);
      setSelecionadosIds([]);
      setResultadoLote({
        enviados: Number(body.enviados || 0),
        falhasEntrega: Number(body.falhasEntrega || 0),
        ignorados: Number(body.ignorados || 0),
        detalhes: Array.isArray(body.detalhes) ? body.detalhes : [],
      });
      await recarregar();
    } catch {
      setFeedback({ kind: 'err', text: 'Erro de rede ao enviar convites em lote.' });
    } finally {
      setEnviandoLote(false);
    }
  }, [enviandoLote, recarregar, selecionadosIds]);

  const handleEnviarRecuperacaoSenha = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      if (!alvoReset || enviandoReset) return;
      setErroReset(null);
      setEnviandoReset(true);
      try {
        const res = await fetch('/api/rh/ativacao-acesso', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'enviar_recuperacao_senha',
            userId: alvoReset.id,
            motivo: motivoReset.trim(),
          }),
        });
        const body = await res.json().catch(() => null);
        if (!res.ok || !body?.ok) {
          setErroReset(body?.error || 'Não foi possível enviar o link de recuperação.');
          return;
        }
        const destino = alvoReset.email;
        setAlvoReset(null);
        setMotivoReset('');
        setFeedback({
          kind: body.emailEnviado ? 'ok' : 'err',
          text: body.emailEnviado
            ? `Link de recuperação de senha (uso único, 4h) enviado para ${destino}.`
            : `Link gerado, mas houve falha no envio de e-mail: ${body.avisoEmail || 'verifique SMTP/Resend.'}`,
        });
      } catch {
        setErroReset('Erro de rede ao enviar link de recuperação.');
      } finally {
        setEnviandoReset(false);
      }
    },
    [alvoReset, enviandoReset, motivoReset],
  );

  const handleConfirmarStatusAcesso = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      if (!alvoStatus || salvandoStatus) return;
      if (!confirmouStatus) {
        setErroStatus('Confirme que está ciente da alteração antes de prosseguir.');
        return;
      }
      setErroStatus(null);
      setSalvandoStatus(true);
      try {
        const res = await fetch('/api/rh/ativacao-acesso', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'alterar_status_acesso',
            userId: alvoStatus.colab.id,
            acao: alvoStatus.acao,
            motivo: motivoStatus.trim(),
            autorizacaoRef: autorizacaoRef.trim() || undefined,
          }),
        });
        const body = await res.json().catch(() => null);
        if (!res.ok || !body?.ok) {
          setErroStatus(body?.error || 'Não foi possível alterar o status de acesso.');
          return;
        }
        const nome = alvoStatus.colab.nome;
        const acaoLabel =
          alvoStatus.acao === 'SUSPENDER'
            ? 'suspenso'
            : alvoStatus.acao === 'REVOGAR'
              ? 'revogado'
              : 'restabelecido';
        setAlvoStatus(null);
        setMotivoStatus('');
        setAutorizacaoRef('');
        setConfirmouStatus(false);
        setFeedback({
          kind: 'ok',
          text: `Acesso de ${nome} ${acaoLabel} com sucesso e registrado na auditoria.`,
        });
        await recarregar();
      } catch {
        setErroStatus('Erro de rede ao alterar status de acesso.');
      } finally {
        setSalvandoStatus(false);
      }
    },
    [alvoStatus, autorizacaoRef, confirmouStatus, motivoStatus, recarregar, salvandoStatus],
  );

  const abrirModalEmail = useCallback(
    (
      colab: ColaboradorAtivacaoItemDTO,
      opcoes?: { emailSugerido?: string | null; motivoSugerido?: string },
    ) => {
      setAlvoEmail(colab);
      setNovoEmail(opcoes?.emailSugerido ?? '');
      // Por segurança, confirmacaoEmail permanece vazio para conferência consciente do operador
      setConfirmacaoEmail('');
      setCpfConfirmacao('');
      setMotivoEmail(opcoes?.motivoSugerido ?? '');
      setSenhaOperador('');
      setEnviarNovoConvite(true);
      setErroModalEmail(null);
    },
    [],
  );

  const fecharModalEmail = useCallback(() => {
    if (salvandoEmail) return;
    setAlvoEmail(null);
    setErroModalEmail(null);
  }, [salvandoEmail]);

  const handleConfirmarAlteracaoEmail = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      if (!alvoEmail || salvandoEmail) return;
      setErroModalEmail(null);
      setSalvandoEmail(true);

      const modo = alvoEmail.permissaoEmail.modo;
      const isPendente = modo === 'CORRECAO_DIRETA_PENDENTE';

      try {
        const payload = isPendente
          ? {
              action: 'corrigir_email_pendente',
              userId: alvoEmail.id,
              novoEmail,
              confirmacaoEmail,
              motivo: motivoEmail.trim() || undefined,
              enviarConvite: enviarNovoConvite,
            }
          : {
              action: 'solicitar_troca_email_ativa',
              userId: alvoEmail.id,
              novoEmail,
              confirmacaoEmail,
              cpfConfirmacao: cpfConfirmacao.trim() || undefined,
              motivo: motivoEmail.trim(),
              senhaOperador:
                modo === 'APROVACAO_DIRETA_ADMIN_CONTA_ATIVA' ? senhaOperador : undefined,
            };

        const res = await fetch('/api/rh/ativacao-acesso', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const body = await res.json().catch(() => null);
        if (!res.ok || !body?.ok) {
          setErroModalEmail(body?.error || 'Não foi possível concluir a operação.');
          return;
        }

        const nomeAlvo = alvoEmail.nome;
        setAlvoEmail(null);

        if (isPendente) {
          const aviso = body.avisoEmail ? ` (Aviso no envio: ${body.avisoEmail})` : '';
          setFeedback({
            kind: 'ok',
            text: `E-mail de ${nomeAlvo} corrigido com sucesso. Convites anteriores invalidados (${body.convitesRevogados ?? 0}).${
              enviarNovoConvite
                ? body.emailEnviado
                  ? ' Novo convite enviado ao endereço corrigido.'
                  : aviso
                : ''
            }`,
          });
        } else if (body.aguardandoAprovacao) {
          setFeedback({
            kind: 'ok',
            text: `Solicitação de troca de e-mail para ${nomeAlvo} registrada. Aguardando aprovação de ADMIN ou MASTER (dupla alçada).`,
          });
          setAba('solicitacoes');
        } else {
          const aviso = body.avisoEmail ? ` (Aviso no envio: ${body.avisoEmail})` : '';
          setFeedback({
            kind: 'ok',
            text: `Troca de e-mail de ${nomeAlvo} autorizada. Link de confirmação enviado ao novo endereço e alerta de segurança ao anterior.${aviso}`,
          });
          setAba('solicitacoes');
        }

        await recarregar();
      } catch {
        setErroModalEmail('Erro de comunicação com o servidor.');
      } finally {
        setSalvandoEmail(false);
      }
    },
    [
      alvoEmail,
      confirmacaoEmail,
      cpfConfirmacao,
      enviarNovoConvite,
      motivoEmail,
      novoEmail,
      recarregar,
      salvandoEmail,
      senhaOperador,
    ],
  );

  const handleReenviarConvite = useCallback(
    async (colab: ColaboradorAtivacaoItemDTO) => {
      if (reenviandoId) return;
      setReenviandoId(colab.id);
      setFeedback(null);
      try {
        const res = await fetch('/api/rh/ativacao-acesso', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'reenviar_convite', userId: colab.id }),
        });
        const body = await res.json().catch(() => null);
        if (!res.ok || !body?.ok) {
          setFeedback({ kind: 'err', text: body?.error || 'Não foi possível reenviar o convite.' });
          return;
        }
        setFeedback({
          kind: body.emailEnviado ? 'ok' : 'err',
          text: body.emailEnviado
            ? colab.estadoConta === 'ATIVADA'
              ? `Novo convite enviado para ${colab.email} (link único válido por 24h; o acesso atual permanece ativo até a conclusão pelo colaborador).`
              : `Novo convite enviado para ${colab.email}. Convites anteriores pendentes foram invalidados.`
            : `Novo convite gerado, mas houve falha no envio de e-mail: ${body.avisoEmail || 'verifique SMTP/Resend.'}`,
        });
        await recarregar();
      } catch {
        setFeedback({ kind: 'err', text: 'Erro de rede ao reenviar convite.' });
      } finally {
        setReenviandoId(null);
      }
    },
    [recarregar, reenviandoId],
  );

  const handleDecidirSolicitacao = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      if (!solicitacaoAlvo || processandoDecisao) return;
      setProcessandoDecisao(true);
      setErroDecisao(null);
      try {
        const res = await fetch('/api/rh/ativacao-acesso', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'decidir_troca_email',
            requestId: solicitacaoAlvo.item.id,
            decisao: solicitacaoAlvo.decisao,
            senhaAprovador:
              solicitacaoAlvo.decisao === 'APROVAR' ? senhaAprovador : undefined,
            motivoRejeicao:
              solicitacaoAlvo.decisao === 'REJEITAR' ? motivoRejeicao.trim() || undefined : undefined,
          }),
        });
        const body = await res.json().catch(() => null);
        if (!res.ok || !body?.ok) {
          setErroDecisao(body?.error || 'Falha ao processar decisão.');
          return;
        }
        const acao = solicitacaoAlvo.decisao;
        const nome = solicitacaoAlvo.item.colaboradorNome;
        setSolicitacaoAlvo(null);
        setSenhaAprovador('');
        setMotivoRejeicao('');
        setFeedback({
          kind: 'ok',
          text:
            acao === 'APROVAR'
              ? `Solicitação de ${nome} aprovada. Link de confirmação enviado ao novo e-mail e alerta de segurança ao endereço anterior.`
              : `Solicitação de ${nome} rejeitada.`,
        });
        await recarregar();
      } catch {
        setErroDecisao('Erro de rede ao registrar decisão.');
      } finally {
        setProcessandoDecisao(false);
      }
    },
    [motivoRejeicao, processandoDecisao, recarregar, senhaAprovador, solicitacaoAlvo],
  );

  const handleCancelarSolicitacao = useCallback(
    async (requestId: string) => {
      setFeedback(null);
      try {
        const res = await fetch('/api/rh/ativacao-acesso', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'cancelar_solicitacao', requestId }),
        });
        const body = await res.json().catch(() => null);
        if (!res.ok || !body?.ok) {
          setFeedback({ kind: 'err', text: body?.error || 'Não foi possível cancelar.' });
          return;
        }
        setFeedback({ kind: 'ok', text: 'Solicitação cancelada e link invalidado.' });
        await recarregar();
      } catch {
        setFeedback({ kind: 'err', text: 'Erro de rede ao cancelar solicitação.' });
      }
    },
    [recarregar],
  );

  const handleCriarColaboradorConvite = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      if (criandoNovo) return;
      setCriandoNovo(true);
      setErroNovo(null);
      try {
        const res = await fetch('/api/rh/ativacao-acesso', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'criar_colaborador_convite',
            nome: novoNome.trim(),
            email: novoCadEmail.trim(),
            cpf: novoCpf.trim() || undefined,
            departamento: novoDept.trim() || undefined,
            cargo: novoCargo.trim() || undefined,
            role: novoRole,
          }),
        });
        const body = await res.json().catch(() => null);
        if (!res.ok || !body?.ok) {
          setErroNovo(body?.error || 'Falha ao cadastrar colaborador.');
          return;
        }
        setModalNovoAberto(false);
        setNovoNome('');
        setNovoCadEmail('');
        setNovoCpf('');
        setFeedback({
          kind: body.emailEnviado ? 'ok' : 'err',
          text: body.emailEnviado
            ? 'Colaborador cadastrado e convite de ativação enviado por e-mail.'
            : `Colaborador cadastrado como pendente, mas houve falha no envio do e-mail: ${body.avisoEmail || 'verifique SMTP/Resend.'}`,
        });
        await recarregar();
      } catch {
        setErroNovo('Erro de rede ao cadastrar colaborador.');
      } finally {
        setCriandoNovo(false);
      }
    },
    [criandoNovo, novoCadEmail, novoCargo, novoCpf, novoDept, novoNome, novoRole, recarregar],
  );

  const rolesParaNovoConvite = useMemo(() => {
    if (painel.actorRole === 'MASTER') {
      return ['COLABORADOR', 'USER', 'VISITANTE', 'RH', 'FINANCEIRO', 'SUBSTITUTO', 'ADMIN'];
    }
    if (painel.actorRole === 'ADMIN') {
      return ['COLABORADOR', 'USER', 'VISITANTE', 'RH', 'FINANCEIRO', 'SUBSTITUTO'];
    }
    return ['COLABORADOR', 'USER', 'VISITANTE'];
  }, [painel.actorRole]);

  return (
    <>
    <div className="mx-auto max-w-[1440px] space-y-5 p-4 sm:p-6">
      {/* Cabeçalho */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-[#0B1020]">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
              Recursos Humanos · {painel.serventiaNome}
            </div>
            <h1 className="flex items-center gap-2 text-xl font-bold text-slate-900 dark:text-white">
              <ShieldCheck className="h-5 w-5 text-indigo-600 dark:text-indigo-400" />
              Ativação de Acesso dos Colaboradores
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Convites individuais ou em lote (link único de uso único), correção segura de e-mail,
              recuperação de senha, suspensão/revogação e acompanhamento de acessos.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/sistema/pessoas/comunicados"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-white/10 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Voltar ao RH
            </Link>
            <button
              type="button"
              onClick={() => setModalZimbraAberto(true)}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900 transition hover:bg-amber-100 dark:border-amber-500/35 dark:bg-amber-500/15 dark:text-amber-200 dark:hover:bg-amber-500/25"
            >
              <FileSearch className="h-3.5 w-3.5" />
              Conferir lista Zimbra / CSV
            </button>
            {painel.podePrepararLegadas && painel.resumo.elegiveisLegadasSemAcesso > 0 && (
              <button
                type="button"
                onClick={abrirModalPrepararLegadas}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-900 transition hover:bg-emerald-100 dark:border-emerald-500/35 dark:bg-emerald-500/15 dark:text-emerald-200 dark:hover:bg-emerald-500/25"
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                Preparar contas para 1º convite ({painel.resumo.elegiveisLegadasSemAcesso})
              </button>
            )}
            <button
              type="button"
              onClick={() => void recarregar()}
              disabled={atualizando}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-60 dark:border-white/10 dark:bg-white/5 dark:text-slate-200"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${atualizando ? 'animate-spin' : ''}`} />
              Atualizar
            </button>
            <button
              type="button"
              onClick={() => {
                setErroNovo(null);
                setModalNovoAberto(true);
              }}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-indigo-700"
            >
              <UserPlus className="h-3.5 w-3.5" />
              Convidar Colaborador
            </button>
          </div>
        </div>
      </div>

      {/* Feedback */}
      {feedback && (
        <div
          role="status"
          className={`flex items-start justify-between gap-2 rounded-xl border px-4 py-3 text-xs font-medium ${
            feedback.kind === 'ok'
              ? 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-500/35 dark:bg-emerald-500/15 dark:text-emerald-200'
              : 'border-rose-300 bg-rose-50 text-rose-900 dark:border-rose-500/35 dark:bg-rose-500/15 dark:text-rose-200'
          }`}
        >
          <div className="flex items-start gap-2">
            {feedback.kind === 'ok' ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            ) : (
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            )}
            <span>{feedback.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="cursor-pointer rounded p-0.5 hover:opacity-75"
            aria-label="Fechar aviso"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* KPIs clicáveis */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <button
          type="button"
          aria-pressed={aba === 'colaboradores' && filtroKpi === 'NAO_CONVIDADO'}
          onClick={() => ativarFiltroKpi('NAO_CONVIDADO')}
          className={`group cursor-pointer rounded-2xl border p-3.5 text-left transition-all duration-150 hover:-translate-y-0.5 hover:shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 ${
            aba === 'colaboradores' && filtroKpi === 'NAO_CONVIDADO'
              ? 'border-slate-500 bg-slate-100 ring-2 ring-slate-400/70 shadow-sm dark:border-slate-400 dark:bg-white/10'
              : 'border-slate-200 bg-white shadow-sm hover:border-slate-400 dark:border-white/10 dark:bg-[#0B1020] dark:hover:border-white/25'
          }`}
        >
          <div className="flex items-center justify-between gap-1">
            <span className="text-[10.5px] font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300">
              Não Convidados
            </span>
            {aba === 'colaboradores' && filtroKpi === 'NAO_CONVIDADO' && (
              <span className="rounded-full bg-slate-700 px-1.5 py-0.5 text-[9px] font-bold uppercase text-white dark:bg-slate-200 dark:text-slate-900">
                Filtrando
              </span>
            )}
          </div>
          <div className="mt-1 font-mono text-2xl font-black text-slate-900 dark:text-white">
            {painel.resumo.naoConvidados}
          </div>
          <div className="mt-1 text-[10px] font-medium text-slate-500 transition group-hover:text-slate-700 dark:text-slate-400 dark:group-hover:text-slate-200">
            {aba === 'colaboradores' && filtroKpi === 'NAO_CONVIDADO'
              ? 'Clique para limpar'
              : 'Filtrar lista →'}
          </div>
        </button>

        <button
          type="button"
          aria-pressed={aba === 'colaboradores' && filtroKpi === 'CONVITE_ENVIADO'}
          onClick={() => ativarFiltroKpi('CONVITE_ENVIADO')}
          className={`group cursor-pointer rounded-2xl border p-3.5 text-left transition-all duration-150 hover:-translate-y-0.5 hover:shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
            aba === 'colaboradores' && filtroKpi === 'CONVITE_ENVIADO'
              ? 'border-indigo-500 bg-indigo-50 ring-2 ring-indigo-500/50 shadow-sm dark:border-indigo-400 dark:bg-indigo-500/15'
              : 'border-indigo-200 bg-white shadow-sm hover:border-indigo-400 dark:border-indigo-500/25 dark:bg-[#0B1020] dark:hover:border-indigo-400/60'
          }`}
        >
          <div className="flex items-center justify-between gap-1">
            <span className="text-[10.5px] font-semibold uppercase tracking-wide text-indigo-700 dark:text-indigo-300">
              Convite Enviado
            </span>
            {aba === 'colaboradores' && filtroKpi === 'CONVITE_ENVIADO' && (
              <span className="rounded-full bg-indigo-600 px-1.5 py-0.5 text-[9px] font-bold uppercase text-white">
                Filtrando
              </span>
            )}
          </div>
          <div className="mt-1 font-mono text-2xl font-black text-slate-900 dark:text-white">
            {painel.resumo.conviteEnviado}
          </div>
          <div className="mt-1 text-[10px] font-medium text-indigo-600/80 transition group-hover:text-indigo-700 dark:text-indigo-300/80 dark:group-hover:text-indigo-200">
            {aba === 'colaboradores' && filtroKpi === 'CONVITE_ENVIADO'
              ? 'Clique para limpar'
              : 'Filtrar lista →'}
          </div>
        </button>

        <button
          type="button"
          aria-pressed={aba === 'colaboradores' && filtroKpi === 'ATIVO'}
          onClick={() => ativarFiltroKpi('ATIVO')}
          className={`group cursor-pointer rounded-2xl border p-3.5 text-left transition-all duration-150 hover:-translate-y-0.5 hover:shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${
            aba === 'colaboradores' && filtroKpi === 'ATIVO'
              ? 'border-emerald-500 bg-emerald-50 ring-2 ring-emerald-500/50 shadow-sm dark:border-emerald-400 dark:bg-emerald-500/15'
              : 'border-emerald-200 bg-white shadow-sm hover:border-emerald-400 dark:border-emerald-500/25 dark:bg-[#0B1020] dark:hover:border-emerald-400/60'
          }`}
        >
          <div className="flex items-center justify-between gap-1">
            <span className="text-[10.5px] font-semibold uppercase tracking-wide text-emerald-700 dark:text-emerald-300">
              Ativos
            </span>
            {aba === 'colaboradores' && filtroKpi === 'ATIVO' && (
              <span className="rounded-full bg-emerald-600 px-1.5 py-0.5 text-[9px] font-bold uppercase text-white">
                Filtrando
              </span>
            )}
          </div>
          <div className="mt-1 font-mono text-2xl font-black text-slate-900 dark:text-white">
            {painel.resumo.ativadas}
          </div>
          <div className="mt-1 text-[10px] font-medium text-emerald-700/80 transition group-hover:text-emerald-800 dark:text-emerald-300/80 dark:group-hover:text-emerald-200">
            {aba === 'colaboradores' && filtroKpi === 'ATIVO'
              ? 'Clique para limpar'
              : 'Filtrar lista →'}
          </div>
        </button>

        <button
          type="button"
          aria-pressed={aba === 'colaboradores' && filtroKpi === 'SUSP_REVOG'}
          onClick={() => ativarFiltroKpi('SUSP_REVOG')}
          className={`group cursor-pointer rounded-2xl border p-3.5 text-left transition-all duration-150 hover:-translate-y-0.5 hover:shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 ${
            aba === 'colaboradores' && filtroKpi === 'SUSP_REVOG'
              ? 'border-amber-500 bg-amber-50 ring-2 ring-amber-500/50 shadow-sm dark:border-amber-400 dark:bg-amber-500/15'
              : 'border-amber-200 bg-white shadow-sm hover:border-amber-400 dark:border-amber-500/25 dark:bg-[#0B1020] dark:hover:border-amber-400/60'
          }`}
        >
          <div className="flex items-center justify-between gap-1">
            <span className="text-[10.5px] font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-300">
              Susp. / Revog.
            </span>
            {aba === 'colaboradores' && filtroKpi === 'SUSP_REVOG' && (
              <span className="rounded-full bg-amber-600 px-1.5 py-0.5 text-[9px] font-bold uppercase text-white">
                Filtrando
              </span>
            )}
          </div>
          <div className="mt-1 font-mono text-2xl font-black text-slate-900 dark:text-white">
            {painel.resumo.suspensas + painel.resumo.revogadas + painel.resumo.inativas}
          </div>
          <div className="mt-1 text-[10px] font-medium text-amber-700/80 transition group-hover:text-amber-800 dark:text-amber-300/80 dark:group-hover:text-amber-200">
            {aba === 'colaboradores' && filtroKpi === 'SUSP_REVOG'
              ? 'Clique para limpar'
              : 'Filtrar lista →'}
          </div>
        </button>

        <button
          type="button"
          aria-pressed={aba === 'colaboradores' && filtroKpi === 'ERRO_EXPIRADO'}
          onClick={() => ativarFiltroKpi('ERRO_EXPIRADO')}
          className={`group cursor-pointer rounded-2xl border p-3.5 text-left transition-all duration-150 hover:-translate-y-0.5 hover:shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 ${
            aba === 'colaboradores' && filtroKpi === 'ERRO_EXPIRADO'
              ? 'border-rose-500 bg-rose-50 ring-2 ring-rose-500/50 shadow-sm dark:border-rose-400 dark:bg-rose-500/15'
              : 'border-rose-200 bg-white shadow-sm hover:border-rose-400 dark:border-rose-500/25 dark:bg-[#0B1020] dark:hover:border-rose-400/60'
          }`}
        >
          <div className="flex items-center justify-between gap-1">
            <span className="text-[10.5px] font-semibold uppercase tracking-wide text-rose-700 dark:text-rose-300">
              Erros / Expirados
            </span>
            {aba === 'colaboradores' && filtroKpi === 'ERRO_EXPIRADO' && (
              <span className="rounded-full bg-rose-600 px-1.5 py-0.5 text-[9px] font-bold uppercase text-white">
                Filtrando
              </span>
            )}
          </div>
          <div className="mt-1 font-mono text-2xl font-black text-slate-900 dark:text-white">
            {painel.resumo.errosEnvio + painel.resumo.conviteExpirado}
          </div>
          <div className="mt-1 text-[10px] font-medium text-rose-700/80 transition group-hover:text-rose-800 dark:text-rose-300/80 dark:group-hover:text-rose-200">
            {aba === 'colaboradores' && filtroKpi === 'ERRO_EXPIRADO'
              ? 'Clique para limpar'
              : 'Filtrar lista →'}
          </div>
        </button>

        <button
          type="button"
          aria-pressed={aba === 'solicitacoes'}
          onClick={abrirAbaSolicitacoesPeloCard}
          className={`group cursor-pointer rounded-2xl border p-3.5 text-left transition-all duration-150 hover:-translate-y-0.5 hover:shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 ${
            aba === 'solicitacoes'
              ? 'border-sky-500 bg-sky-50 ring-2 ring-sky-500/50 shadow-sm dark:border-sky-400 dark:bg-sky-500/15'
              : 'border-sky-200 bg-white shadow-sm hover:border-sky-400 dark:border-sky-500/25 dark:bg-[#0B1020] dark:hover:border-sky-400/60'
          }`}
        >
          <div className="flex items-center justify-between gap-1">
            <span className="text-[10.5px] font-semibold uppercase tracking-wide text-sky-700 dark:text-sky-300">
              Trocas E-mail
            </span>
            {aba === 'solicitacoes' && (
              <span className="rounded-full bg-sky-600 px-1.5 py-0.5 text-[9px] font-bold uppercase text-white">
                Aberta
              </span>
            )}
          </div>
          <div className="mt-1 font-mono text-2xl font-black text-slate-900 dark:text-white">
            {painel.resumo.aguardandoAprovacao + painel.resumo.aguardandoConfirmacao}
          </div>
          <div className="mt-1 text-[10px] font-medium text-sky-700/80 transition group-hover:text-sky-800 dark:text-sky-300/80 dark:group-hover:text-sky-200">
            {aba === 'solicitacoes' ? 'Voltar aos colaboradores' : 'Ver solicitações →'}
          </div>
        </button>
      </div>

      {/* Faixa de Metas de Adoção (Fase 01) — clicáveis */}
      {(() => {
        const total = Math.max(0, painel.resumo.elegiveisTotal);
        const pctConvidados = total > 0 ? Math.round((painel.resumo.elegiveisConvidados / total) * 100) : 0;
        const pctAcessos = total > 0 ? Math.round((painel.resumo.comPrimeiroAcesso / total) * 100) : 0;
        const selConvidados = aba === 'colaboradores' && filtroKpi === 'ELEGIVEIS_CONVIDADOS';
        const selAcessos = aba === 'colaboradores' && filtroKpi === 'PRIMEIROS_ACESSOS';
        return (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <button
              type="button"
              aria-pressed={selConvidados}
              onClick={() => ativarFiltroKpi('ELEGIVEIS_CONVIDADOS')}
              className={`group cursor-pointer rounded-xl border px-4 py-3 text-left transition-all duration-150 hover:-translate-y-0.5 hover:shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                selConvidados
                  ? 'border-indigo-500 bg-indigo-50 ring-2 ring-indigo-500/45 shadow-sm dark:border-indigo-400 dark:bg-indigo-500/15'
                  : 'border-slate-200 bg-white hover:border-indigo-300 dark:border-white/10 dark:bg-[#0B1020] dark:hover:border-indigo-400/50'
              }`}
            >
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-slate-700 dark:text-slate-200">
                  Elegíveis convidados (meta: 100%)
                </span>
                <span className="font-mono font-bold text-indigo-700 dark:text-indigo-300">
                  {painel.resumo.elegiveisConvidados}/{total} ({pctConvidados}%)
                </span>
              </div>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-white/10">
                <div
                  className="h-full rounded-full bg-indigo-600 transition-all"
                  style={{ width: `${Math.min(100, pctConvidados)}%` }}
                />
              </div>
              <div className="mt-1.5 text-[10px] font-medium text-indigo-600/80 transition group-hover:text-indigo-700 dark:text-indigo-300/80">
                {selConvidados ? 'Filtrando elegíveis convidados · clique para limpar' : 'Clique para filtrar →'}
              </div>
            </button>
            <button
              type="button"
              aria-pressed={selAcessos}
              onClick={() => ativarFiltroKpi('PRIMEIROS_ACESSOS')}
              className={`group cursor-pointer rounded-xl border px-4 py-3 text-left transition-all duration-150 hover:-translate-y-0.5 hover:shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${
                selAcessos
                  ? 'border-emerald-500 bg-emerald-50 ring-2 ring-emerald-500/45 shadow-sm dark:border-emerald-400 dark:bg-emerald-500/15'
                  : 'border-slate-200 bg-white hover:border-emerald-300 dark:border-white/10 dark:bg-[#0B1020] dark:hover:border-emerald-400/50'
              }`}
            >
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-slate-700 dark:text-slate-200">
                  Primeiros acessos concluídos (meta sugerida: 95%)
                </span>
                <span className="font-mono font-bold text-emerald-700 dark:text-emerald-300">
                  {painel.resumo.comPrimeiroAcesso}/{total} ({pctAcessos}%)
                </span>
              </div>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-white/10">
                <div
                  className="h-full rounded-full bg-emerald-600 transition-all"
                  style={{ width: `${Math.min(100, pctAcessos)}%` }}
                />
              </div>
              <div className="mt-1.5 text-[10px] font-medium text-emerald-700/80 transition group-hover:text-emerald-800 dark:text-emerald-300/80">
                {selAcessos ? 'Filtrando primeiros acessos · clique para limpar' : 'Clique para filtrar →'}
              </div>
            </button>
          </div>
        );
      })()}

      {/* Abas */}
      <div
        ref={tabelaRef}
        className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-2 dark:border-white/10"
      >
        <button
          type="button"
          onClick={() => setAba('colaboradores')}
          className={`cursor-pointer rounded-xl px-4 py-2 text-xs font-semibold transition ${
            aba === 'colaboradores'
              ? 'bg-indigo-600 text-white shadow-sm'
              : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-white/10 dark:bg-white/5 dark:text-slate-300'
          }`}
        >
          Colaboradores ({painel.colaboradores.length})
        </button>
        <button
          type="button"
          onClick={() => setAba('solicitacoes')}
          className={`cursor-pointer rounded-xl px-4 py-2 text-xs font-semibold transition ${
            aba === 'solicitacoes'
              ? 'bg-indigo-600 text-white shadow-sm'
              : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-white/10 dark:bg-white/5 dark:text-slate-300'
          }`}
        >
          Solicitações de Troca de E-mail ({painel.solicitacoes.length})
        </button>
      </div>

      {aba === 'colaboradores' && (
        <div className="rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-white/10 dark:bg-[#0B1020]">
          <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 p-4 dark:border-white/10">
            <div className="relative min-w-[220px] flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder="Buscar por nome, e-mail, setor ou perfil..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none dark:border-white/10 dark:bg-white/5 dark:text-white"
              />
            </div>
            <select
              value={filtroEstado}
              onChange={(e) => {
                setFiltroKpi(null);
                setFiltroEstado(e.target.value as 'TODOS' | EstadoAtivacaoConta);
              }}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 focus:border-indigo-500 focus:outline-none dark:border-white/10 dark:bg-white/5 dark:text-slate-200"
            >
              <option value="TODOS">Todos os estados</option>
              <option value="PENDENTE_ATIVACAO">Pendentes de ativação</option>
              <option value="ATIVADA">Ativos</option>
              <option value="SUSPENSA">Suspensos</option>
              <option value="REVOGADA">Revogados</option>
              <option value="INATIVA">Inativos</option>
            </select>
            <button
              type="button"
              onClick={() => {
                setFiltroKpi(null);
                setSomenteSuspeitos((prev) => !prev);
              }}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                somenteSuspeitos
                  ? 'border-amber-500 bg-amber-500 text-slate-950 shadow-sm'
                  : totalSuspeitos > 0
                    ? 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-200'
                    : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-white/10 dark:bg-white/5 dark:text-slate-300'
              }`}
            >
              <AlertTriangle className="h-3.5 w-3.5" />
              Possíveis erros ({totalSuspeitos})
            </button>
            {elegiveisLoteVisiveis.length > 0 && (
              <button
                type="button"
                onClick={selecionarPendentesVisiveis}
                className="cursor-pointer rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-semibold text-indigo-800 hover:bg-indigo-100 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-200"
              >
                Selecionar para convite (máx. {MAX_BATCH_INVITE_SIZE})
              </button>
            )}
          </div>

          {filtroKpi && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/90 px-4 py-2 text-xs dark:border-white/10 dark:bg-white/[0.03]">
              <span className="font-medium text-slate-700 dark:text-slate-200">
                Filtro ativo pelo card:{' '}
                <strong className="font-bold text-slate-900 dark:text-white">
                  {filtroKpi === 'NAO_CONVIDADO'
                    ? 'Não Convidados'
                    : filtroKpi === 'CONVITE_ENVIADO'
                      ? 'Convite Enviado'
                      : filtroKpi === 'ATIVO'
                        ? 'Ativos'
                        : filtroKpi === 'SUSP_REVOG'
                          ? 'Susp. / Revog.'
                          : filtroKpi === 'ERRO_EXPIRADO'
                            ? 'Erros / Expirados'
                            : filtroKpi === 'ELEGIVEIS_CONVIDADOS'
                              ? 'Elegíveis convidados'
                              : 'Primeiros acessos concluídos'}
                </strong>{' '}
                ({colaboradoresFiltrados.length})
              </span>
              <button
                type="button"
                onClick={() => setFiltroKpi(null)}
                className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-white/15 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"
              >
                <X className="h-3 w-3" />
                Limpar filtro
              </button>
            </div>
          )}

          {selecionadosIds.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-indigo-200 bg-indigo-50/80 px-4 py-2.5 text-xs dark:border-indigo-500/30 dark:bg-indigo-500/10">
              <span className="font-semibold text-indigo-900 dark:text-indigo-200">
                {selecionadosIds.length} colaborador(es) selecionado(s) para envio de convite
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSelecionadosIds([])}
                  className="cursor-pointer rounded-lg border border-indigo-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-white/10 dark:bg-white/5 dark:text-slate-200"
                >
                  Limpar
                </button>
                <button
                  type="button"
                  onClick={() => setModalLoteAberto(true)}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-indigo-700"
                >
                  <Send className="h-3.5 w-3.5" />
                  Enviar convite em lote ({selecionadosIds.length})
                </button>
              </div>
            </div>
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[10.5px] font-semibold uppercase tracking-wide text-slate-500 dark:border-white/10 dark:bg-white/[0.02] dark:text-slate-400">
                  <th className="w-9 px-3 py-3 text-center">Sel.</th>
                  <th className="px-3 py-3">Colaborador</th>
                  <th className="px-3 py-3">E-mail Cadastrado</th>
                  <th className="px-3 py-3">Perfil / Setor</th>
                  <th className="px-3 py-3">Situação</th>
                  <th className="px-3 py-3">Acesso</th>
                  <th className="px-4 py-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                {colaboradoresFiltrados.map((c) => {
                  const sit = situacaoExibicaoBadge(c.situacaoExibicao);
                  const isSel = selecionadosIds.includes(c.id);
                  return (
                    <tr
                      key={c.id}
                      className={`transition hover:bg-slate-50/70 dark:hover:bg-white/[0.02] ${
                        isSel ? 'bg-indigo-50/40 dark:bg-indigo-500/5' : ''
                      }`}
                    >
                      <td className="px-3 py-3 text-center align-middle">
                        {c.podeEnviarConvite ? (
                          <input
                            type="checkbox"
                            aria-label={`Selecionar ${c.nome}`}
                            checked={isSel}
                            onChange={() => toggleSelecionado(c.id)}
                            className="h-4 w-4 cursor-pointer accent-indigo-600"
                          />
                        ) : (
                          <span className="text-slate-300 dark:text-slate-600">—</span>
                        )}
                      </td>
                      <td className="px-3 py-3 align-middle">
                        <div className="font-semibold text-slate-900 dark:text-white">{c.nome}</div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {c.cpfMascarado ? `CPF ${c.cpfMascarado}` : 'CPF não informado'}
                        </div>
                      </td>
                      <td className="px-3 py-3 align-middle font-mono text-[11.5px] text-slate-700 dark:text-slate-200">
                        <div>{c.email}</div>
                        {(() => {
                          const audit = auditoriaPorId.get(c.id);
                          if (!audit?.suspeito) return null;
                          const primary = audit.alertas[0];
                          return (
                            <div className="mt-1 flex flex-wrap items-center gap-1.5 font-sans">
                              <span
                                title={audit.alertas.map((a) => `${a.titulo}: ${a.detalhe}`).join(' | ')}
                                className={`inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[10px] font-bold ${
                                  audit.severidade === 'ALTA'
                                    ? 'border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-500/35 dark:bg-rose-500/15 dark:text-rose-200'
                                    : 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-500/35 dark:bg-amber-500/15 dark:text-amber-200'
                                }`}
                              >
                                <AlertTriangle className="h-2.5 w-2.5 shrink-0" />
                                Verificar e-mail
                              </span>
                              {c.permissaoEmail.permitido && audit.emailSugerido ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    abrirModalEmail(c, {
                                      emailSugerido: audit.emailSugerido,
                                      motivoSugerido: `Correção de erro de digitação (${primary?.titulo || 'verificação preventiva'})`,
                                    })
                                  }
                                  className="cursor-pointer text-[10.5px] font-semibold text-indigo-700 underline hover:text-indigo-900 dark:text-indigo-300 dark:hover:text-indigo-200"
                                >
                                  Sugestão: {audit.emailSugerido}
                                </button>
                              ) : (
                                primary && (
                                  <span className="text-[10px] text-amber-800 dark:text-amber-300">
                                    {primary.detalhe}
                                  </span>
                                )
                              )}
                            </div>
                          );
                        })()}
                        {c.solicitacaoTrocaAtiva && (
                          <div className="mt-0.5 font-sans text-[10.5px] font-medium text-indigo-600 dark:text-indigo-300">
                            Troca em andamento → {c.solicitacaoTrocaAtiva.newEmail}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-3 align-middle">
                        <span className="inline-flex rounded-md border border-slate-200 bg-slate-100 px-1.5 py-0.5 text-[10.5px] font-semibold text-slate-700 dark:border-white/10 dark:bg-white/5 dark:text-slate-200">
                          {c.role}
                        </span>
                        <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                          {c.departamento || '—'}
                        </div>
                      </td>
                      <td className="px-3 py-3 align-middle">
                        <span className={`inline-flex rounded-full border px-2 py-0.5 text-[10.5px] font-semibold ${sit.cls}`}>
                          {sit.label}
                        </span>
                        {c.conviteDeliveryError && (
                          <div
                            title={c.conviteDeliveryError}
                            className="mt-0.5 max-w-[180px] truncate text-[10px] text-rose-600 dark:text-rose-300"
                          >
                            {c.conviteDeliveryError}
                          </div>
                        )}
                        {!c.conviteDeliveryError && c.ultimoConviteEm && c.estadoConta === 'PENDENTE_ATIVACAO' && (
                          <div className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400">
                            Env.: {formatDateTimeBr(c.ultimoConviteEm)}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-3 align-middle text-[10.5px] text-slate-600 dark:text-slate-300">
                        {c.primeiroAcessoEm ? (
                          <div className="space-y-0.5">
                            <div>1º: {formatDateTimeBr(c.primeiroAcessoEm)}</div>
                            <div className="text-slate-400">
                              Últ.: {formatDateTimeBr(c.ultimoAcessoEm)}
                            </div>
                          </div>
                        ) : (
                          <span className="text-slate-400">Ainda não acessou</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right align-middle">
                        <div className="inline-flex flex-wrap items-center justify-end gap-1">
                          {c.podeEnviarConvite && (
                            <button
                              type="button"
                              disabled={reenviandoId === c.id}
                              onClick={() => void handleReenviarConvite(c)}
                              className="inline-flex cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10.5px] font-semibold text-slate-700 transition hover:bg-slate-100 disabled:opacity-60 dark:border-white/10 dark:bg-white/5 dark:text-slate-200"
                            >
                              {reenviandoId === c.id ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : (
                                <Send className="h-3 w-3" />
                              )}
                              {c.estadoConta === 'ATIVADA' || c.conviteStatus ? 'Reenviar convite' : 'Enviar convite'}
                            </button>
                          )}
                          {c.permissaoEmail.permitido && (
                            <button
                              type="button"
                              onClick={() => abrirModalEmail(c)}
                              className="inline-flex cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg border border-indigo-300 bg-indigo-50 px-2 py-1 text-[10.5px] font-semibold text-indigo-800 transition hover:bg-indigo-600 hover:text-white dark:border-indigo-500/35 dark:bg-indigo-500/15 dark:text-indigo-200"
                            >
                              <Mail className="h-3 w-3" />
                              Corrigir e-mail
                            </button>
                          )}
                          {c.podeRecuperarSenha && (
                            <button
                              type="button"
                              onClick={() => {
                                setAlvoReset(c);
                                setMotivoReset('');
                                setErroReset(null);
                              }}
                              className="inline-flex cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg border border-sky-300 bg-sky-50 px-2 py-1 text-[10.5px] font-semibold text-sky-800 transition hover:bg-sky-600 hover:text-white dark:border-sky-500/35 dark:bg-sky-500/15 dark:text-sky-200"
                            >
                              <KeyRound className="h-3 w-3" />
                              Recuperar senha
                            </button>
                          )}
                          {(c.podeSuspender || c.podeRevogar) && (
                            <button
                              type="button"
                              onClick={() => {
                                setAlvoStatus({
                                  colab: c,
                                  acao: c.podeSuspender ? 'SUSPENDER' : 'REVOGAR',
                                });
                                setMotivoStatus('');
                                setAutorizacaoRef('');
                                setConfirmouStatus(false);
                                setErroStatus(null);
                              }}
                              className="inline-flex cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg border border-rose-200 bg-rose-50 px-2 py-1 text-[10.5px] font-semibold text-rose-700 transition hover:bg-rose-600 hover:text-white dark:border-rose-500/35 dark:bg-rose-500/15 dark:text-rose-200"
                            >
                              <Ban className="h-3 w-3" />
                              {c.podeSuspender ? 'Suspender / Revogar' : 'Revogar'}
                            </button>
                          )}
                          {c.podeRestabelecer && (
                            <button
                              type="button"
                              onClick={() => {
                                setAlvoStatus({ colab: c, acao: 'RESTABELECER' });
                                setMotivoStatus('');
                                setAutorizacaoRef('');
                                setConfirmouStatus(false);
                                setErroStatus(null);
                              }}
                              className="inline-flex cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg border border-emerald-300 bg-emerald-50 px-2 py-1 text-[10.5px] font-semibold text-emerald-800 transition hover:bg-emerald-600 hover:text-white dark:border-emerald-500/35 dark:bg-emerald-500/15 dark:text-emerald-200"
                            >
                              <RotateCcw className="h-3 w-3" />
                              Restabelecer
                            </button>
                          )}
                          {!c.podeEnviarConvite &&
                            !c.permissaoEmail.permitido &&
                            !c.podeRecuperarSenha &&
                            !c.podeSuspender &&
                            !c.podeRevogar &&
                            !c.podeRestabelecer && (
                              <span
                                title={c.permissaoEmail.motivoBloqueio || 'Conta protegida'}
                                className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[10.5px] font-medium text-slate-500 dark:border-white/10 dark:bg-white/5 dark:text-slate-400"
                              >
                                <Lock className="h-3 w-3" />
                                Protegida
                              </span>
                            )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {colaboradoresFiltrados.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-xs text-slate-500">
                      Nenhum colaborador encontrado com os filtros aplicados.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {aba === 'solicitacoes' && (
        <div className="rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-white/10 dark:bg-[#0B1020]">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[10.5px] font-semibold uppercase tracking-wide text-slate-500 dark:border-white/10 dark:bg-white/[0.02] dark:text-slate-400">
                  <th className="px-4 py-3">Colaborador</th>
                  <th className="px-4 py-3">Alteração Solicitada</th>
                  <th className="px-4 py-3">Motivo</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Responsáveis</th>
                  <th className="px-4 py-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                {painel.solicitacoes.map((s) => {
                  const st = solicitacaoStatusBadge(s.status);
                  return (
                    <tr key={s.id} className="transition hover:bg-slate-50/70 dark:hover:bg-white/[0.02]">
                      <td className="px-4 py-3 align-top">
                        <div className="font-semibold text-slate-900 dark:text-white">
                          {s.colaboradorNome}
                        </div>
                        <div className="text-[10.5px] text-slate-500 dark:text-slate-400">
                          {s.colaboradorRole}
                        </div>
                      </td>
                      <td className="px-4 py-3 align-top font-mono text-[11px]">
                        <div className="text-slate-500 line-through">{s.oldEmail}</div>
                        <div className="font-semibold text-indigo-700 dark:text-indigo-300">
                          {s.newEmail}
                        </div>
                      </td>
                      <td className="max-w-[260px] px-4 py-3 align-top text-slate-700 dark:text-slate-300">
                        {s.motivo}
                        {s.rejectedReason && (
                          <div className="mt-1 text-[10.5px] text-rose-600 dark:text-rose-300">
                            Motivo rejeição: {s.rejectedReason}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 align-top">
                        <span className={`inline-flex rounded-full border px-2 py-0.5 text-[10.5px] font-semibold ${st.cls}`}>
                          {st.label}
                        </span>
                        <div className="mt-1 flex items-center gap-1 text-[10px] text-slate-500">
                          <Clock className="h-3 w-3" />
                          {formatDateTimeBr(s.createdAt)}
                        </div>
                      </td>
                      <td className="px-4 py-3 align-top text-[11px] text-slate-600 dark:text-slate-300">
                        <div>Solicitante: {s.requestedByName}</div>
                        {s.approvedByName && <div>Aprovador: {s.approvedByName}</div>}
                      </td>
                      <td className="px-4 py-3 text-right align-top">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          {s.status === 'PENDING_APPROVAL' && s.podeAprovar && (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setSenhaAprovador('');
                                  setMotivoRejeicao('');
                                  setErroDecisao(null);
                                  setSolicitacaoAlvo({ item: s, decisao: 'APROVAR' });
                                }}
                                className="cursor-pointer rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-emerald-700"
                              >
                                Aprovar
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setSenhaAprovador('');
                                  setMotivoRejeicao('');
                                  setErroDecisao(null);
                                  setSolicitacaoAlvo({ item: s, decisao: 'REJEITAR' });
                                }}
                                className="cursor-pointer rounded-lg border border-rose-300 bg-rose-50 px-2.5 py-1.5 text-[11px] font-semibold text-rose-700 hover:bg-rose-600 hover:text-white dark:border-rose-500/35 dark:bg-rose-500/15 dark:text-rose-200"
                              >
                                Rejeitar
                              </button>
                            </>
                          )}
                          {(s.status === 'PENDING_APPROVAL' ||
                            s.status === 'APPROVED_AWAITING_CONFIRMATION') && (
                            <button
                              type="button"
                              onClick={() => void handleCancelarSolicitacao(s.id)}
                              className="cursor-pointer rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-600 hover:bg-slate-100 dark:border-white/10 dark:bg-white/5 dark:text-slate-300"
                            >
                              Cancelar
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {painel.solicitacoes.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-xs text-slate-500">
                      Nenhuma solicitação de troca de e-mail registrada até o momento.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>

      {/* Modal: Corrigir e-mail (Pendente) / Solicitar troca (Ativada) */}
      {alvoEmail && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[70] flex items-center justify-center overflow-y-auto bg-slate-950/55 p-4 backdrop-blur-sm"
          onClick={(e) => {
            if (e.target === e.currentTarget) fecharModalEmail();
          }}
        >
          <form
            onSubmit={handleConfirmarAlteracaoEmail}
            className="w-full max-w-lg space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-white/10 dark:bg-[#0F172A]"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  {alvoEmail.permissaoEmail.modo === 'CORRECAO_DIRETA_PENDENTE'
                    ? 'Corrigir e-mail do colaborador'
                    : 'Solicitar troca de e-mail (conta ativada)'}
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  {alvoEmail.nome} · {alvoEmail.role}
                </p>
              </div>
              <button
                type="button"
                onClick={fecharModalEmail}
                className="cursor-pointer rounded-lg p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs dark:border-white/10 dark:bg-white/5">
              <div className="text-[10.5px] font-semibold uppercase text-slate-500">
                E-mail atual cadastrado
              </div>
              <div className="mt-0.5 font-mono font-semibold text-slate-900 dark:text-white">
                {alvoEmail.email}
              </div>
            </div>

            {alvoEmail.permissaoEmail.modo === 'CORRECAO_DIRETA_PENDENTE' ? (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-[11.5px] text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
                Todos os convites pendentes enviados ao endereço anterior serão{' '}
                <strong>automaticamente invalidados</strong> e a alteração ficará registrada na
                trilha de auditoria.
              </div>
            ) : (
              <div className="rounded-xl border border-indigo-200 bg-indigo-50 p-3 text-[11.5px] text-indigo-900 dark:border-indigo-500/30 dark:bg-indigo-500/10 dark:text-indigo-200">
                <strong>Segurança reforçada (conta já ativada):</strong>{' '}
                {alvoEmail.permissaoEmail.modo === 'SOLICITACAO_DUPLA_ALCADA'
                  ? 'sua solicitação exigirá aprovação de ADMIN/MASTER e confirmação no novo e-mail. Um alerta de segurança será enviado ao e-mail anterior e o 2FA permanecerá preservado.'
                  : 'um link de confirmação será enviado ao novo e-mail, um alerta será enviado ao anterior, todas as sessões serão encerradas e o 2FA permanecerá preservado.'}
              </div>
            )}

            <div className="space-y-3">
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                  Novo endereço de e-mail
                </label>
                <input
                  type="email"
                  required
                  value={novoEmail}
                  onChange={(e) => setNovoEmail(e.target.value)}
                  placeholder="nome.sobrenome@7risp.com.br"
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-white/10 dark:bg-white/5 dark:text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                  Confirmar novo e-mail
                </label>
                <input
                  type="email"
                  required
                  value={confirmacaoEmail}
                  onChange={(e) => setConfirmacaoEmail(e.target.value)}
                  placeholder="Repita exatamente o novo endereço"
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-white/10 dark:bg-white/5 dark:text-white"
                />
              </div>

              {alvoEmail.permissaoEmail.modo !== 'CORRECAO_DIRETA_PENDENTE' &&
                alvoEmail.possuiCpf && (
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                      Confirmação de identidade (CPF do colaborador)
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={14}
                      value={cpfConfirmacao}
                      onChange={(e) => setCpfConfirmacao(e.target.value)}
                      placeholder="Informe os 11 dígitos do CPF cadastrado"
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-white/10 dark:bg-white/5 dark:text-white"
                    />
                  </div>
                )}

              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                  {alvoEmail.permissaoEmail.modo === 'CORRECAO_DIRETA_PENDENTE'
                    ? 'Motivo da correção (opcional)'
                    : `Motivo da alteração (obrigatório — mín. ${MIN_MOTIVO_TROCA_ATIVA_LENGTH} caracteres)`}
                </label>
                <textarea
                  rows={2}
                  maxLength={500}
                  required={alvoEmail.permissaoEmail.modo !== 'CORRECAO_DIRETA_PENDENTE'}
                  value={motivoEmail}
                  onChange={(e) => setMotivoEmail(e.target.value)}
                  placeholder="Descreva o motivo para registro na auditoria..."
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-white/10 dark:bg-white/5 dark:text-white"
                />
              </div>

              {alvoEmail.permissaoEmail.modo === 'CORRECAO_DIRETA_PENDENTE' && (
                <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-700 dark:text-slate-200">
                  <input
                    type="checkbox"
                    checked={enviarNovoConvite}
                    onChange={(e) => setEnviarNovoConvite(e.target.checked)}
                    className="h-4 w-4 accent-indigo-600"
                  />
                  Enviar novo convite imediatamente para o e-mail corrigido
                </label>
              )}

              {alvoEmail.permissaoEmail.modo === 'APROVACAO_DIRETA_ADMIN_CONTA_ATIVA' && (
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                    Confirme sua senha de administrador
                  </label>
                  <input
                    type="password"
                    required
                    value={senhaOperador}
                    onChange={(e) => setSenhaOperador(e.target.value)}
                    placeholder="Sua senha atual no FIORIX"
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-white/10 dark:bg-white/5 dark:text-white"
                  />
                </div>
              )}
            </div>

            {erroModalEmail && (
              <div className="rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-xs text-rose-800 dark:border-rose-500/35 dark:bg-rose-500/15 dark:text-rose-200">
                {erroModalEmail}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={fecharModalEmail}
                disabled={salvandoEmail}
                className="cursor-pointer rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-white/10 dark:bg-white/5 dark:text-slate-200"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={salvandoEmail}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-60"
              >
                {salvandoEmail && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>
                  {alvoEmail.permissaoEmail.modo === 'CORRECAO_DIRETA_PENDENTE'
                    ? 'Confirmar correção'
                    : alvoEmail.permissaoEmail.modo === 'SOLICITACAO_DUPLA_ALCADA'
                      ? 'Enviar para aprovação'
                      : 'Autorizar e enviar confirmação'}
                </span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Aprovar / Rejeitar solicitação */}
      {solicitacaoAlvo && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[70] flex items-center justify-center overflow-y-auto bg-slate-950/55 p-4 backdrop-blur-sm"
          onClick={(e) => {
            if (e.target === e.currentTarget && !processandoDecisao) setSolicitacaoAlvo(null);
          }}
        >
          <form
            onSubmit={handleDecidirSolicitacao}
            className="w-full max-w-md space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-white/10 dark:bg-[#0F172A]"
          >
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              {solicitacaoAlvo.decisao === 'APROVAR'
                ? 'Aprovar troca de e-mail'
                : 'Rejeitar solicitação de troca de e-mail'}
            </h2>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs dark:border-white/10 dark:bg-white/5">
              <div className="font-semibold text-slate-900 dark:text-white">
                {solicitacaoAlvo.item.colaboradorNome}
              </div>
              <div className="mt-1 font-mono text-[11px] text-slate-500">
                {solicitacaoAlvo.item.oldEmail} →{' '}
                <strong className="text-indigo-700 dark:text-indigo-300">
                  {solicitacaoAlvo.item.newEmail}
                </strong>
              </div>
            </div>

            {solicitacaoAlvo.decisao === 'APROVAR' ? (
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                  Confirme sua senha de aprovador
                </label>
                <input
                  type="password"
                  required
                  value={senhaAprovador}
                  onChange={(e) => setSenhaAprovador(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-white/10 dark:bg-white/5 dark:text-white"
                />
              </div>
            ) : (
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                  Motivo da rejeição
                </label>
                <textarea
                  rows={2}
                  maxLength={500}
                  value={motivoRejeicao}
                  onChange={(e) => setMotivoRejeicao(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-rose-500 focus:outline-none dark:border-white/10 dark:bg-white/5 dark:text-white"
                />
              </div>
            )}

            {erroDecisao && (
              <div className="rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-xs text-rose-800 dark:border-rose-500/35 dark:bg-rose-500/15 dark:text-rose-200">
                {erroDecisao}
              </div>
            )}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={processandoDecisao}
                onClick={() => setSolicitacaoAlvo(null)}
                className="cursor-pointer rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 dark:border-white/10 dark:bg-white/5 dark:text-slate-200"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={processandoDecisao}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold text-white disabled:opacity-60 ${
                  solicitacaoAlvo.decisao === 'APROVAR'
                    ? 'bg-emerald-600 hover:bg-emerald-700'
                    : 'bg-rose-600 hover:bg-rose-700'
                }`}
              >
                {processandoDecisao && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                {solicitacaoAlvo.decisao === 'APROVAR' ? 'Confirmar aprovação' : 'Confirmar rejeição'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Novo colaborador com convite */}
      {modalNovoAberto && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[70] flex items-center justify-center overflow-y-auto bg-slate-950/55 p-4 backdrop-blur-sm"
          onClick={(e) => {
            if (e.target === e.currentTarget && !criandoNovo) setModalNovoAberto(false);
          }}
        >
          <form
            onSubmit={handleCriarColaboradorConvite}
            className="w-full max-w-lg space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-white/10 dark:bg-[#0F172A]"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Cadastrar e convidar colaborador
              </h2>
              <button
                type="button"
                onClick={() => setModalNovoAberto(false)}
                className="cursor-pointer rounded-lg p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-[11.5px] text-slate-500 dark:text-slate-400">
              O colaborador será criado como <strong>Pendente de Ativação</strong> e receberá um
              link único por e-mail para definir sua própria senha.
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                  Nome completo
                </label>
                <input
                  type="text"
                  required
                  value={novoNome}
                  onChange={(e) => setNovoNome(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 dark:border-white/10 dark:bg-white/5 dark:text-white"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                  E-mail
                </label>
                <input
                  type="email"
                  required
                  value={novoCadEmail}
                  onChange={(e) => setNovoCadEmail(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 dark:border-white/10 dark:bg-white/5 dark:text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                  CPF (recomendado)
                </label>
                <input
                  type="text"
                  maxLength={14}
                  value={novoCpf}
                  onChange={(e) => setNovoCpf(e.target.value)}
                  placeholder="000.000.000-00"
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-slate-900 dark:border-white/10 dark:bg-white/5 dark:text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                  Perfil
                </label>
                <select
                  value={novoRole}
                  onChange={(e) => setNovoRole(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 dark:border-white/10 dark:bg-white/5 dark:text-white"
                >
                  {rolesParaNovoConvite.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                  Departamento
                </label>
                <input
                  type="text"
                  value={novoDept}
                  onChange={(e) => setNovoDept(e.target.value)}
                  list="departamentos-convite-list"
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 dark:border-white/10 dark:bg-white/5 dark:text-white"
                />
                <datalist id="departamentos-convite-list">
                  {departamentos.map((d) => (
                    <option key={d} value={d} />
                  ))}
                </datalist>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                  Cargo
                </label>
                <input
                  type="text"
                  value={novoCargo}
                  onChange={(e) => setNovoCargo(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 dark:border-white/10 dark:bg-white/5 dark:text-white"
                />
              </div>
            </div>
            {erroNovo && (
              <div className="rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-xs text-rose-800 dark:border-rose-500/35 dark:bg-rose-500/15 dark:text-rose-200">
                {erroNovo}
              </div>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={criandoNovo}
                onClick={() => setModalNovoAberto(false)}
                className="cursor-pointer rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 dark:border-white/10 dark:bg-white/5 dark:text-slate-200"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={criandoNovo}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
              >
                {criandoNovo && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Cadastrar e enviar convite
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Confirmação de envio de convites em lote */}
      {modalLoteAberto && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[70] flex items-center justify-center overflow-y-auto bg-slate-950/55 p-4 backdrop-blur-sm"
          onClick={(e) => {
            if (e.target === e.currentTarget && !enviandoLote) setModalLoteAberto(false);
          }}
        >
          <div className="w-full max-w-lg space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-white/10 dark:bg-[#0F172A]">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Confirmar envio de convites em lote ({selecionadosDetalhes.length})
              </h2>
              <button
                type="button"
                disabled={enviandoLote}
                onClick={() => setModalLoteAberto(false)}
                className="cursor-pointer rounded-lg p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Cada destinatário abaixo receberá um link individual de uso único (validade 24h).
              Nenhuma senha será enviada por e-mail e eventuais convites pendentes anteriores serão
              invalidados automaticamente.
            </p>
            {selecionadosSuspeitosCount > 0 && (
              <div className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-500/35 dark:bg-amber-500/15 dark:text-amber-200">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  <strong>Atenção:</strong> {selecionadosSuspeitosCount} destinatário(s) neste lote
                  possui(em) alerta de possível erro de digitação no e-mail. Recomendamos conferir
                  antes de disparar.
                </span>
              </div>
            )}
            <div className="max-h-56 space-y-1.5 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs dark:border-white/10 dark:bg-white/5">
              {selecionadosDetalhes.map((c) => {
                const audit = auditoriaPorId.get(c.id);
                return (
                  <div key={c.id} className="flex items-center justify-between gap-2">
                    <span className="truncate font-semibold text-slate-800 dark:text-slate-100">
                      {c.nome}
                    </span>
                    <span
                      className={`truncate font-mono text-[11px] ${
                        audit?.suspeito
                          ? 'font-bold text-amber-700 dark:text-amber-300'
                          : 'text-slate-500'
                      }`}
                    >
                      {audit?.suspeito ? '⚠ ' : ''}
                      {c.email}
                    </span>
                  </div>
                );
              })}
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={enviandoLote}
                onClick={() => setModalLoteAberto(false)}
                className="cursor-pointer rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 dark:border-white/10 dark:bg-white/5 dark:text-slate-200"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={enviandoLote}
                onClick={() => void handleConfirmarEnvioLote()}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
              >
                {enviandoLote && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Disparar convites
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Relatório do envio em lote */}
      {resultadoLote && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[70] flex items-center justify-center overflow-y-auto bg-slate-950/55 p-4 backdrop-blur-sm"
          onClick={(e) => {
            if (e.target === e.currentTarget) setResultadoLote(null);
          }}
        >
          <div className="w-full max-w-lg space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-white/10 dark:bg-[#0F172A]">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Resultado do envio em lote
            </h2>
            <div className="grid grid-cols-3 gap-2 text-center text-xs">
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-2.5 dark:border-emerald-500/30 dark:bg-emerald-500/10">
                <div className="font-mono text-lg font-black text-emerald-700 dark:text-emerald-300">
                  {resultadoLote.enviados}
                </div>
                <div className="text-[10.5px] font-semibold text-emerald-800 dark:text-emerald-200">
                  Enviados
                </div>
              </div>
              <div className="rounded-xl border border-rose-200 bg-rose-50 p-2.5 dark:border-rose-500/30 dark:bg-rose-500/10">
                <div className="font-mono text-lg font-black text-rose-700 dark:text-rose-300">
                  {resultadoLote.falhasEntrega}
                </div>
                <div className="text-[10.5px] font-semibold text-rose-800 dark:text-rose-200">
                  Falhas entrega
                </div>
              </div>
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-2.5 dark:border-amber-500/30 dark:bg-amber-500/10">
                <div className="font-mono text-lg font-black text-amber-700 dark:text-amber-300">
                  {resultadoLote.ignorados}
                </div>
                <div className="text-[10.5px] font-semibold text-amber-800 dark:text-amber-200">
                  Ignorados
                </div>
              </div>
            </div>
            <div className="max-h-60 space-y-1.5 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs dark:border-white/10 dark:bg-white/5">
              {resultadoLote.detalhes.map((d) => (
                <div
                  key={`${d.userId}-${d.status}`}
                  className="flex flex-col gap-0.5 border-b border-slate-200/70 pb-1.5 last:border-b-0 last:pb-0 dark:border-white/10"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-semibold text-slate-900 dark:text-white">
                      {d.nome}
                    </span>
                    <span
                      className={`text-[10px] font-bold ${
                        d.status === 'ENVIADO'
                          ? 'text-emerald-700 dark:text-emerald-300'
                          : d.status === 'FALHA_ENTREGA'
                            ? 'text-rose-700 dark:text-rose-300'
                            : 'text-amber-700 dark:text-amber-300'
                      }`}
                    >
                      {d.status === 'ENVIADO'
                        ? 'ENVIADO'
                        : d.status === 'FALHA_ENTREGA'
                          ? 'FALHA'
                          : 'IGNORADO'}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    {d.email} — {d.mensagem}
                  </div>
                </div>
              ))}
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setResultadoLote(null)}
                className="cursor-pointer rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
              >
                Fechar relatório
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Recuperar senha */}
      {alvoReset && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[70] flex items-center justify-center overflow-y-auto bg-slate-950/55 p-4 backdrop-blur-sm"
          onClick={(e) => {
            if (e.target === e.currentTarget && !enviandoReset) setAlvoReset(null);
          }}
        >
          <form
            onSubmit={handleEnviarRecuperacaoSenha}
            className="w-full max-w-md space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-white/10 dark:bg-[#0F172A]"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  Enviar link de recuperação de senha
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  {alvoReset.nome} · {alvoReset.email}
                </p>
              </div>
              <button
                type="button"
                disabled={enviandoReset}
                onClick={() => setAlvoReset(null)}
                className="cursor-pointer rounded-lg p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="rounded-xl border border-sky-200 bg-sky-50 p-3 text-[11.5px] text-sky-900 dark:border-sky-500/30 dark:bg-sky-500/10 dark:text-sky-200">
              O colaborador receberá um link de uso único (validade de <strong>4 horas</strong>)
              para cadastrar uma nova senha pessoal. Todas as sessões abertas serão encerradas e o
              2FA (TOTP) permanecerá preservado.
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                Motivo / solicitação (obrigatório — mín. {MIN_MOTIVO_GESTAO_ACESSO_LENGTH} caracteres)
              </label>
              <textarea
                rows={2}
                required
                maxLength={500}
                value={motivoReset}
                onChange={(e) => setMotivoReset(e.target.value)}
                placeholder="Ex.: Colaborador solicitou redefinição por esquecimento de senha."
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-sky-500 focus:outline-none dark:border-white/10 dark:bg-white/5 dark:text-white"
              />
            </div>
            {erroReset && (
              <div className="rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-xs text-rose-800 dark:border-rose-500/35 dark:bg-rose-500/15 dark:text-rose-200">
                {erroReset}
              </div>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={enviandoReset}
                onClick={() => setAlvoReset(null)}
                className="cursor-pointer rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 dark:border-white/10 dark:bg-white/5 dark:text-slate-200"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={enviandoReset}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-700 disabled:opacity-60"
              >
                {enviandoReset && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Enviar link seguro
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Suspender / Revogar / Restabelecer */}
      {alvoStatus && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[70] flex items-center justify-center overflow-y-auto bg-slate-950/55 p-4 backdrop-blur-sm"
          onClick={(e) => {
            if (e.target === e.currentTarget && !salvandoStatus) setAlvoStatus(null);
          }}
        >
          <form
            onSubmit={handleConfirmarStatusAcesso}
            className="w-full max-w-md space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-white/10 dark:bg-[#0F172A]"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  {alvoStatus.acao === 'RESTABELECER'
                    ? 'Restabelecer acesso do colaborador'
                    : 'Suspender ou revogar acesso'}
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  {alvoStatus.colab.nome} · {alvoStatus.colab.email}
                </p>
              </div>
              <button
                type="button"
                disabled={salvandoStatus}
                onClick={() => setAlvoStatus(null)}
                className="cursor-pointer rounded-lg p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {alvoStatus.acao !== 'RESTABELECER' &&
              alvoStatus.colab.podeSuspender &&
              alvoStatus.colab.podeRevogar && (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setAlvoStatus({ colab: alvoStatus.colab, acao: 'SUSPENDER' })
                    }
                    className={`cursor-pointer rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                      alvoStatus.acao === 'SUSPENDER'
                        ? 'border-amber-400 bg-amber-50 text-amber-900 dark:border-amber-500/50 dark:bg-amber-500/20 dark:text-amber-200'
                        : 'border-slate-200 bg-white text-slate-600 dark:border-white/10 dark:bg-white/5 dark:text-slate-300'
                    }`}
                  >
                    Suspender (afastamento)
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setAlvoStatus({ colab: alvoStatus.colab, acao: 'REVOGAR' })
                    }
                    className={`cursor-pointer rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                      alvoStatus.acao === 'REVOGAR'
                        ? 'border-rose-400 bg-rose-50 text-rose-900 dark:border-rose-500/50 dark:bg-rose-500/20 dark:text-rose-200'
                        : 'border-slate-200 bg-white text-slate-600 dark:border-white/10 dark:bg-white/5 dark:text-slate-300'
                    }`}
                  >
                    Revogar (desligamento)
                  </button>
                </div>
              )}

            <div
              className={`rounded-xl border p-3 text-[11.5px] ${
                alvoStatus.acao === 'RESTABELECER'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200'
                  : 'border-rose-200 bg-rose-50 text-rose-900 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200'
              }`}
            >
              {alvoStatus.acao === 'RESTABELECER'
                ? 'O acesso será restabelecido apenas se o colaborador já tiver definido senha anteriormente; caso contrário, retornará para Pendente de Ativação.'
                : 'Todas as sessões abertas e links pendentes (convites ou recuperação de senha) serão encerrados imediatamente por segurança.'}
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                Justificativa (obrigatório — mín. {MIN_MOTIVO_GESTAO_ACESSO_LENGTH} caracteres)
              </label>
              <textarea
                rows={2}
                required
                maxLength={500}
                value={motivoStatus}
                onChange={(e) => setMotivoStatus(e.target.value)}
                placeholder="Descreva o motivo para trilha de auditoria..."
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-white/10 dark:bg-white/5 dark:text-white"
              />
            </div>

            {alvoStatus.acao === 'RESTABELECER' &&
              (alvoStatus.colab.estadoConta === 'REVOGADA' ||
                alvoStatus.colab.estadoConta === 'INATIVA') &&
              painel.actorRole === 'RH' && (
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                    Autorização da Direção / Administração (obrigatório para conta revogada)
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={200}
                    value={autorizacaoRef}
                    onChange={(e) => setAutorizacaoRef(e.target.value)}
                    placeholder="Ex.: Autorizado por Oficial Substituto em 30/12/2026"
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-white/10 dark:bg-white/5 dark:text-white"
                  />
                </div>
              )}

            <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-700 dark:text-slate-200">
              <input
                type="checkbox"
                checked={confirmouStatus}
                onChange={(e) => setConfirmouStatus(e.target.checked)}
                className="h-4 w-4 accent-indigo-600"
              />
              Confirmo esta alteração e sei que ela será registrada na auditoria.
            </label>

            {erroStatus && (
              <div className="rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-xs text-rose-800 dark:border-rose-500/35 dark:bg-rose-500/15 dark:text-rose-200">
                {erroStatus}
              </div>
            )}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={salvandoStatus}
                onClick={() => setAlvoStatus(null)}
                className="cursor-pointer rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 dark:border-white/10 dark:bg-white/5 dark:text-slate-200"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={salvandoStatus}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold text-white disabled:opacity-60 ${
                  alvoStatus.acao === 'RESTABELECER'
                    ? 'bg-emerald-600 hover:bg-emerald-700'
                    : alvoStatus.acao === 'SUSPENDER'
                      ? 'bg-amber-600 hover:bg-amber-700'
                      : 'bg-rose-600 hover:bg-rose-700'
                }`}
              >
                {salvandoStatus && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                {alvoStatus.acao === 'RESTABELECER'
                  ? 'Confirmar restabelecimento'
                  : alvoStatus.acao === 'SUSPENDER'
                    ? 'Confirmar suspensão'
                    : 'Confirmar revogação'}
              </button>
            </div>
          </form>
        </div>
      )}
      {modalPrepararAberto && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center overflow-y-auto bg-slate-950/55 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-preparar-legadas-titulo"
        >
          <form
            onSubmit={handleConfirmarPrepararLegadas}
            className="w-full max-w-2xl space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-white/15 dark:bg-[#0B1020]"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2
                  id="modal-preparar-legadas-titulo"
                  className="flex items-center gap-2 text-base font-bold text-slate-900 dark:text-white"
                >
                  <ShieldCheck className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
                  Preparar contas legadas para 1º convite
                </h2>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Ação exclusiva de ADMIN / MASTER com reautenticação e registro em auditoria.
                </p>
              </div>
              <button
                type="button"
                disabled={preparandoLegadas}
                onClick={() => setModalPrepararAberto(false)}
                className="cursor-pointer rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-white/10"
                aria-label="Fechar modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-[11.5px] leading-relaxed text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200">
              Apenas contas operacionais (<strong>COLABORADOR</strong>, <strong>USER</strong>,{' '}
              <strong>VISITANTE</strong>) sem nenhum acesso registrado, sem convite aceito, sem
              histórico de atividade e sem 2FA são listadas. Contas administrativas (
              <strong>MASTER</strong>, <strong>ADMIN</strong>, <strong>RH</strong>,{' '}
              <strong>SUBSTITUTO</strong>, <strong>FINANCEIRO</strong>) e contas já utilizadas
              permanecem 100% intactas. As contas selecionadas terão o status alterado para{' '}
              <strong>Não convidado</strong> e a senha antiga substituída por um segredo aleatório
              até que cada colaborador ative seu próprio acesso pelo convite.
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-700 dark:text-slate-200">
                  Contas elegíveis ({idsPreparar.length}/{elegiveisLegadasLista.length} selecionadas)
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setIdsPreparar(elegiveisLegadasLista.map((c) => c.id))}
                    className="cursor-pointer text-[11px] font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
                  >
                    Marcar todas
                  </button>
                  <span className="text-slate-300 dark:text-slate-600">·</span>
                  <button
                    type="button"
                    onClick={() => setIdsPreparar([])}
                    className="cursor-pointer text-[11px] font-semibold text-slate-500 hover:underline dark:text-slate-400"
                  >
                    Limpar
                  </button>
                </div>
              </div>

              <div className="max-h-60 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50/60 dark:border-white/10 dark:bg-white/[0.02]">
                <table className="w-full text-left text-[11.5px]">
                  <tbody className="divide-y divide-slate-200/70 dark:divide-white/[0.06]">
                    {elegiveisLegadasLista.map((c) => {
                      const checked = idsPreparar.includes(c.id);
                      return (
                        <tr key={c.id} className="hover:bg-white dark:hover:bg-white/[0.03]">
                          <td className="w-9 px-3 py-2 text-center">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => togglePrepararId(c.id)}
                              aria-label={`Selecionar ${c.nome} para preparação`}
                              className="h-3.5 w-3.5 cursor-pointer accent-emerald-600"
                            />
                          </td>
                          <td className="px-2 py-2 font-semibold text-slate-900 dark:text-white">
                            {c.nome}
                          </td>
                          <td className="px-2 py-2 font-mono text-[11px] text-slate-600 dark:text-slate-300">
                            {c.email}
                          </td>
                          <td className="px-3 py-2 text-right text-[10.5px] text-slate-500 dark:text-slate-400">
                            {c.role}
                            {c.departamento ? ` · ${c.departamento}` : ''}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            <div>
              <label
                htmlFor="senha-preparar-legadas"
                className="mb-1 block text-[11px] font-semibold text-slate-700 dark:text-slate-200"
              >
                Confirme sua senha atual de administrador ({painel.actorRole})
              </label>
              <input
                id="senha-preparar-legadas"
                type="password"
                required
                autoComplete="current-password"
                value={senhaPreparar}
                onChange={(e) => setSenhaPreparar(e.target.value)}
                placeholder="Digite sua senha atual para autorizar..."
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-white/10 dark:bg-white/5 dark:text-white"
              />
            </div>

            <label className="flex cursor-pointer items-start gap-2 text-xs text-slate-700 dark:text-slate-200">
              <input
                type="checkbox"
                checked={confirmouPreparar}
                onChange={(e) => setConfirmouPreparar(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-emerald-600"
              />
              <span>
                Confirmo que revisei a lista de <strong>{idsPreparar.length}</strong> conta(s) sem
                acesso e autorizo prepará-las para o 1º convite oficial.
              </span>
            </label>

            {erroPreparar && (
              <div className="rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-xs text-rose-800 dark:border-rose-500/35 dark:bg-rose-500/15 dark:text-rose-200">
                {erroPreparar}
              </div>
            )}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={preparandoLegadas}
                onClick={() => setModalPrepararAberto(false)}
                className="cursor-pointer rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 dark:border-white/10 dark:bg-white/5 dark:text-slate-200"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={preparandoLegadas || idsPreparar.length === 0}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-60"
              >
                {preparandoLegadas && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Preparar {idsPreparar.length} conta(s) para 1º convite
              </button>
            </div>
          </form>
        </div>
      )}
      {modalZimbraAberto && (
        <ConferenciaEmailsZimbraModal
          colaboradores={painel.colaboradores}
          onClose={() => setModalZimbraAberto(false)}
          onRevisarECorrigir={(colab, emailSugerido, motivoSugerido) => {
            setModalZimbraAberto(false);
            abrirModalEmail(colab, { emailSugerido, motivoSugerido });
          }}
        />
      )}
    </>
  );
}
