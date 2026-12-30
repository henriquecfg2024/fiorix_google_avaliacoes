'use client';

import React, { useCallback, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Loader2,
  Lock,
  Mail,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  UserPlus,
  X,
} from 'lucide-react';
import type {
  ColaboradorAtivacaoItemDTO,
  PainelAtivacaoAcessoDTO,
  SolicitacaoTrocaEmailDTO,
} from '@/lib/rh/ativacao-acesso-server';
import {
  MIN_MOTIVO_TROCA_ATIVA_LENGTH,
  type EmailChangeStatus,
  type EstadoAtivacaoConta,
  type InviteStatus,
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

function estadoContaBadge(estado: EstadoAtivacaoConta): { label: string; cls: string } {
  if (estado === 'PENDENTE_ATIVACAO') {
    return {
      label: 'Pendente de ativação',
      cls: 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-500/35 dark:bg-amber-500/15 dark:text-amber-200',
    };
  }
  if (estado === 'INATIVA') {
    return {
      label: 'Inativa',
      cls: 'border-slate-300 bg-slate-100 text-slate-600 dark:border-white/15 dark:bg-white/5 dark:text-slate-400',
    };
  }
  return {
    label: 'Ativada',
    cls: 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-500/35 dark:bg-emerald-500/15 dark:text-emerald-200',
  };
}

function conviteBadge(status: InviteStatus | null): { label: string; cls: string } {
  switch (status) {
    case 'PENDING':
      return {
        label: 'Convite pendente',
        cls: 'border-indigo-200 bg-indigo-50 text-indigo-800 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-200',
      };
    case 'ACCEPTED':
      return {
        label: 'Ativado por convite',
        cls: 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-200',
      };
    case 'EXPIRED':
      return {
        label: 'Convite expirado',
        cls: 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-200',
      };
    case 'REVOKED':
      return {
        label: 'Convite invalidado',
        cls: 'border-slate-200 bg-slate-100 text-slate-600 dark:border-white/10 dark:bg-white/5 dark:text-slate-400',
      };
    default:
      return {
        label: 'Acesso direto',
        cls: 'border-slate-200 bg-slate-50 text-slate-500 dark:border-white/10 dark:bg-white/5 dark:text-slate-400',
      };
  }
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

  const colaboradoresFiltrados = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return painel.colaboradores.filter((c) => {
      if (filtroEstado !== 'TODOS' && c.estadoConta !== filtroEstado) return false;
      if (!q) return true;
      return (
        c.nome.toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q) ||
        (c.departamento || '').toLowerCase().includes(q) ||
        c.role.toLowerCase().includes(q)
      );
    });
  }, [busca, filtroEstado, painel.colaboradores]);

  const abrirModalEmail = useCallback((colab: ColaboradorAtivacaoItemDTO) => {
    setAlvoEmail(colab);
    setNovoEmail('');
    setConfirmacaoEmail('');
    setCpfConfirmacao('');
    setMotivoEmail('');
    setSenhaOperador('');
    setEnviarNovoConvite(true);
    setErroModalEmail(null);
  }, []);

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
            ? `Novo convite enviado para ${colab.email}. O convite anterior foi invalidado.`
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
              Convites com link único (hash SHA-256), correção segura de e-mail antes da ativação
              e dupla alçada para contas já ativadas.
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

      {/* KPIs */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-2xl border border-amber-200 bg-white p-4 shadow-sm dark:border-amber-500/25 dark:bg-[#0B1020]">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-300">
            Pendentes de Ativação
          </div>
          <div className="mt-1 font-mono text-2xl font-black text-slate-900 dark:text-white">
            {painel.resumo.pendentesAtivacao}
          </div>
        </div>
        <div className="rounded-2xl border border-emerald-200 bg-white p-4 shadow-sm dark:border-emerald-500/25 dark:bg-[#0B1020]">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-emerald-700 dark:text-emerald-300">
            Contas Ativadas
          </div>
          <div className="mt-1 font-mono text-2xl font-black text-slate-900 dark:text-white">
            {painel.resumo.ativadas}
          </div>
        </div>
        <div className="rounded-2xl border border-indigo-200 bg-white p-4 shadow-sm dark:border-indigo-500/25 dark:bg-[#0B1020]">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-indigo-700 dark:text-indigo-300">
            Aguardando Aprovação
          </div>
          <div className="mt-1 font-mono text-2xl font-black text-slate-900 dark:text-white">
            {painel.resumo.aguardandoAprovacao}
          </div>
        </div>
        <div className="rounded-2xl border border-sky-200 bg-white p-4 shadow-sm dark:border-sky-500/25 dark:bg-[#0B1020]">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-sky-700 dark:text-sky-300">
            Aguardando Confirmação
          </div>
          <div className="mt-1 font-mono text-2xl font-black text-slate-900 dark:text-white">
            {painel.resumo.aguardandoConfirmacao}
          </div>
        </div>
      </div>

      {/* Abas */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-2 dark:border-white/10">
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
              onChange={(e) => setFiltroEstado(e.target.value as 'TODOS' | EstadoAtivacaoConta)}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 focus:border-indigo-500 focus:outline-none dark:border-white/10 dark:bg-white/5 dark:text-slate-200"
            >
              <option value="TODOS">Todos os estados</option>
              <option value="PENDENTE_ATIVACAO">Pendentes de ativação</option>
              <option value="ATIVADA">Contas ativadas</option>
              <option value="INATIVA">Inativas</option>
            </select>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[10.5px] font-semibold uppercase tracking-wide text-slate-500 dark:border-white/10 dark:bg-white/[0.02] dark:text-slate-400">
                  <th className="px-4 py-3">Colaborador</th>
                  <th className="px-4 py-3">E-mail Cadastrado</th>
                  <th className="px-4 py-3">Perfil / Setor</th>
                  <th className="px-4 py-3">Estado</th>
                  <th className="px-4 py-3">Convite</th>
                  <th className="px-4 py-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                {colaboradoresFiltrados.map((c) => {
                  const est = estadoContaBadge(c.estadoConta);
                  const conv = conviteBadge(c.conviteStatus);
                  return (
                    <tr
                      key={c.id}
                      className="transition hover:bg-slate-50/70 dark:hover:bg-white/[0.02]"
                    >
                      <td className="px-4 py-3 align-middle">
                        <div className="font-semibold text-slate-900 dark:text-white">{c.nome}</div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {c.cpfMascarado ? `CPF ${c.cpfMascarado}` : 'CPF não informado'}
                        </div>
                      </td>
                      <td className="px-4 py-3 align-middle font-mono text-[11.5px] text-slate-700 dark:text-slate-200">
                        {c.email}
                        {c.solicitacaoTrocaAtiva && (
                          <div className="mt-0.5 font-sans text-[10.5px] font-medium text-indigo-600 dark:text-indigo-300">
                            Troca em andamento → {c.solicitacaoTrocaAtiva.newEmail}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 align-middle">
                        <span className="inline-flex rounded-md border border-slate-200 bg-slate-100 px-1.5 py-0.5 text-[10.5px] font-semibold text-slate-700 dark:border-white/10 dark:bg-white/5 dark:text-slate-200">
                          {c.role}
                        </span>
                        <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                          {c.departamento || '—'}
                        </div>
                      </td>
                      <td className="px-4 py-3 align-middle">
                        <span className={`inline-flex rounded-full border px-2 py-0.5 text-[10.5px] font-semibold ${est.cls}`}>
                          {est.label}
                        </span>
                      </td>
                      <td className="px-4 py-3 align-middle">
                        <span className={`inline-flex rounded-full border px-2 py-0.5 text-[10.5px] font-semibold ${conv.cls}`}>
                          {conv.label}
                        </span>
                        {c.ultimoConviteEm && (
                          <div className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400">
                            {formatDateTimeBr(c.ultimoConviteEm)}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right align-middle">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          {c.permissaoEmail.permitido ? (
                            <>
                              {c.permissaoEmail.modo === 'CORRECAO_DIRETA_PENDENTE' && (
                                <button
                                  type="button"
                                  disabled={reenviandoId === c.id}
                                  onClick={() => void handleReenviarConvite(c)}
                                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 transition hover:bg-slate-100 disabled:opacity-60 dark:border-white/10 dark:bg-white/5 dark:text-slate-200"
                                >
                                  {reenviandoId === c.id ? (
                                    <Loader2 className="h-3 w-3 animate-spin" />
                                  ) : (
                                    <Send className="h-3 w-3" />
                                  )}
                                  Reenviar
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => abrirModalEmail(c)}
                                className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-indigo-300 bg-indigo-50 px-2.5 py-1.5 text-[11px] font-semibold text-indigo-800 transition hover:bg-indigo-600 hover:text-white dark:border-indigo-500/35 dark:bg-indigo-500/15 dark:text-indigo-200"
                              >
                                <Mail className="h-3 w-3" />
                                Corrigir e-mail
                              </button>
                            </>
                          ) : (
                            <span
                              title={c.permissaoEmail.motivoBloqueio || 'Conta protegida'}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[10.5px] font-medium text-slate-500 dark:border-white/10 dark:bg-white/5 dark:text-slate-400"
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
                    <td colSpan={6} className="px-4 py-8 text-center text-xs text-slate-500">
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

      {/* Modal: Corrigir e-mail (Pendente) / Solicitar troca (Ativada) */}
      {alvoEmail && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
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
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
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
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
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
    </div>
  );
}
