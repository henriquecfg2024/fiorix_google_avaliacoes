'use client';

import React, { useState, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import {
  resetUserPassword,
  updateUserRole,
  toggleUserStatus,
  updateUserProfile,
  deleteInactiveUser,
  toggleUser2FA,
  resetUser2FA,
  bulkToggleUsers2FA,
} from '@/app/actions/admin';
import { isValidCPF } from '@/lib/cpf-validator';
import { matchesCollaboratorSearch } from '@/lib/usuarios/collaboratorSearch';
import {
  ShieldCheck,
  ShieldOff,
  RotateCcw,
  Loader2,
  Key,
  Edit3,
  X,
  Search,
  Filter,
  Eye,
  EyeOff,
  Lock,
  UserX,
  UserCheck,
  Building,
  Trash2,
} from 'lucide-react';

export interface UserItem {
  id: string;
  name: string | null;
  email: string;
  role: string;
  createdAt: Date | string;
  updatedAt?: Date | string | null;
  cpf?: string | null;
  departamento?: string | null;
  cargo?: string | null;
  ramal?: string | null;
  podeSerTutor?: boolean;
  status?: string | null;
  totpRequired?: boolean;
  totpEnabled?: boolean;
  totpVerifiedAt?: Date | string | null;
}

export function UserListTable({
  usuarios,
  currentUserRole = 'USER',
  departamentosDisponiveis = [],
}: {
  usuarios: UserItem[];
  currentUserRole?: string;
  departamentosDisponiveis?: string[];
}) {
  const router = useRouter();
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedDepto, setSelectedDepto] = useState<string>('TODOS');
  const [selectedRole, setSelectedRole] = useState<string>('TODOS');
  const [selected2FAFilter, setSelected2FAFilter] = useState<'TODOS' | 'ATIVO' | 'DESATIVADO'>('TODOS');
  const [revealedCpfs, setRevealedCpfs] = useState<Record<string, boolean>>({});
  const [optimistic2FA, setOptimistic2FA] = useState<
    Record<string, { totpRequired: boolean; totpEnabled: boolean }>
  >({});
  const [toggling2FAId, setToggling2FAId] = useState<string | null>(null);
  const [bulk2FAModal, setBulk2FAModal] = useState<'enable' | 'disable' | null>(null);
  const [bulk2FALoading, setBulk2FALoading] = useState(false);

  // Modais
  const [selectedUser, setSelectedUser] = useState<UserItem | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [editUser, setEditUser] = useState<UserItem | null>(null);
  const [editName, setEditName] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editCpf, setEditCpf] = useState('');
  const [editDepartamento, setEditDepartamento] = useState('');
  const [editRole, setEditRole] = useState('');
  const [editCargo, setEditCargo] = useState('');
  const [editStatus, setEditStatus] = useState('');
  const [editTotpRequired, setEditTotpRequired] = useState(false);
  const [loading, setLoading] = useState(false);
  const [updatingRoleId, setUpdatingRoleId] = useState<string | null>(null);
  const [modalMessage, setModalMessage] = useState<{ type: 'error' | 'success'; text: string } | null>(null);
  const [deleteConfirmUser, setDeleteConfirmUser] = useState<UserItem | null>(null);

  // Modal Confirmação de Função
  const [, setPendingRoleChange] = useState<{
    user: UserItem;
    newRole: 'COLABORADOR' | 'USER' | 'RH' | 'SUBSTITUTO' | 'VISITANTE' | 'FINANCEIRO' | 'ADMIN';
    impact: string;
  } | null>(null);

  const formatCpfMask = (val: string) => {
    const digits = val.replace(/\D/g, '').slice(0, 11);
    if (digits.length <= 3) return digits;
    if (digits.length <= 6) return `${digits.slice(0, 3)}.${digits.slice(3)}`;
    if (digits.length <= 9) return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6)}`;
    return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6, 9)}-${digits.slice(9, 11)}`;
  };

  const maskCpfDisplay = (cpf: string | null | undefined, isRevealed: boolean) => {
    if (!cpf) return 'Não informado';
    if (isRevealed) return cpf;
    const clean = cpf.replace(/\D/g, '');
    if (clean.length === 11) {
      return `***.${clean.slice(3, 6)}.***-${clean.slice(9, 11)}`;
    }
    return '***.***.***-**';
  };

  const toggleRevealCpf = (userId: string) => {
    setRevealedCpfs((prev) => ({ ...prev, [userId]: !prev[userId] }));
  };

  const getRoleBadge = (role: string) => {
    switch (role) {
      case 'COLABORADOR':
        return 'bg-cyan-50 text-cyan-800 border-cyan-200 dark:bg-cyan-500/10 dark:text-cyan-400 dark:border-cyan-500/25';
      case 'USER':
        return 'bg-blue-50 text-blue-800 border-blue-200 dark:bg-blue-500/10 dark:text-blue-400 dark:border-blue-500/25';
      case 'RH':
        return 'bg-purple-50 text-purple-800 border-purple-200 dark:bg-purple-500/10 dark:text-purple-400 dark:border-purple-500/25';
      case 'SUBSTITUTO':
        return 'bg-indigo-50 text-indigo-800 border-indigo-200 font-bold dark:bg-indigo-500/20 dark:text-indigo-300 dark:border-indigo-400/40 shadow-xs';
      case 'VISITANTE':
        return 'bg-teal-50 text-teal-800 border-teal-200 font-semibold dark:bg-teal-500/15 dark:text-teal-300 dark:border-teal-400/35';
      case 'ADMIN':
        return 'bg-indigo-50 text-indigo-800 border-indigo-300 dark:bg-indigo-500/10 dark:text-indigo-400 dark:border-indigo-500/25';
      case 'FINANCEIRO':
        return 'bg-emerald-50 text-emerald-800 border-emerald-200 font-semibold dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-400/35';
      case 'MASTER':
        return 'bg-amber-50 text-amber-900 border-amber-300 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/40 shadow-sm';
      default:
        return 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-white/5 dark:text-white/70 dark:border-white/10';
    }
  };

  const getDeptoBadge = (depto?: string | null) => {
    switch (depto) {
      case 'Atendimento':
        return 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-400 dark:border-emerald-500/20';
      case 'Registro':
        return 'bg-blue-50 text-blue-800 border-blue-200 dark:bg-blue-500/10 dark:text-blue-400 dark:border-blue-500/20';
      case 'RH':
        return 'bg-purple-50 text-purple-800 border-purple-200 dark:bg-purple-500/10 dark:text-purple-400 dark:border-purple-500/20';
      case 'TI':
        return 'bg-cyan-50 text-cyan-800 border-cyan-200 dark:bg-cyan-500/10 dark:text-cyan-400 dark:border-cyan-500/20';
      case 'Administração':
        return 'bg-amber-50 text-amber-900 border-amber-200 dark:bg-amber-500/10 dark:text-amber-400 dark:border-amber-500/20';
      case 'Impressão/Arquivo':
        return 'bg-slate-100 text-slate-700 border-slate-300 dark:bg-slate-500/15 dark:text-slate-300 dark:border-slate-500/30';
      case 'Indisponibilidade':
        return 'bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-500/10 dark:text-rose-400 dark:border-rose-500/20';
      case 'Intimação':
        return 'bg-orange-50 text-orange-800 border-orange-200 dark:bg-orange-500/10 dark:text-orange-400 dark:border-orange-500/20';
      case 'Ofício':
        return 'bg-indigo-50 text-indigo-800 border-indigo-200 dark:bg-indigo-500/10 dark:text-indigo-400 dark:border-indigo-500/20';
      case 'VISITANTE':
        return 'bg-teal-50 text-teal-800 border-teal-200 dark:bg-teal-500/10 dark:text-teal-300 dark:border-teal-500/25';
      default:
        return 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-white/5 dark:text-white/70 dark:border-white/10';
    }
  };

  const onSelectRole = (user: UserItem, newRole: 'COLABORADOR' | 'USER' | 'RH' | 'SUBSTITUTO' | 'VISITANTE' | 'FINANCEIRO' | 'ADMIN') => {
    if (user.role === newRole) return;
    if (user.role === 'MASTER' || user.email === 'admin@fiorix.com.br') {
      alert('Usuário MASTER protegido - não pode ser alterado.');
      return;
    }

    if ((newRole === 'ADMIN' || user.role === 'ADMIN') && currentUserRole !== 'MASTER') {
      toast.error('Apenas o MASTER da plataforma pode conceder ou revogar o perfil ADMIN.');
      return;
    }

    executeRoleChange(user.id, newRole);
  };

  const executeRoleChange = async (userId: string, newRole: 'COLABORADOR' | 'USER' | 'RH' | 'SUBSTITUTO' | 'VISITANTE' | 'FINANCEIRO' | 'ADMIN') => {
    setUpdatingRoleId(userId);
    try {
      const res = await updateUserRole(userId, newRole);
      if (res?.error) {
        alert(res.error);
      }
    } catch (err: unknown) {
      alert('Erro ao alterar a função do usuário: ' + ((err instanceof Error ? (err instanceof Error ? err.message : String(err)) : undefined) || 'Falha de comunicação com o servidor.'));
    } finally {
      setUpdatingRoleId(null);
      setPendingRoleChange(null);
    }
  };

  const getEffective2FA = (user: UserItem) => {
    if (user.role === 'MASTER' || user.email === 'admin@fiorix.com.br') {
      return { required: true, enabled: true, isMaster: true };
    }
    const override = optimistic2FA[user.id];
    const required = override
      ? override.totpRequired
      : Boolean(user.totpRequired || user.totpEnabled);
    const enabled = override ? override.totpEnabled : Boolean(user.totpEnabled);
    return { required, enabled, isMaster: false };
  };

  const handleToggleUser2FA = async (user: UserItem) => {
    if (user.role === 'MASTER' || user.email === 'admin@fiorix.com.br') {
      toast.error('Usuário MASTER protegido — o 2FA permanece sempre ativo.');
      return;
    }
    const current = getEffective2FA(user);
    const nextEnable = !current.required;

    setToggling2FAId(user.id);
    setOptimistic2FA((prev) => ({
      ...prev,
      [user.id]: {
        totpRequired: nextEnable,
        totpEnabled: nextEnable ? current.enabled : false,
      },
    }));

    try {
      const res = await toggleUser2FA(user.id, nextEnable);
      if (res?.error) {
        setOptimistic2FA((prev) => {
          const copy = { ...prev };
          delete copy[user.id];
          return copy;
        });
        toast.error(res.error);
        return;
      }
      toast.success(
        nextEnable
          ? `2FA ativado para ${user.name || user.email}. No próximo login será solicitado o vínculo/código.`
          : `2FA desativado para ${user.name || user.email}.`
      );
      router.refresh();
    } catch (err: unknown) {
      setOptimistic2FA((prev) => {
        const copy = { ...prev };
        delete copy[user.id];
        return copy;
      });
      toast.error((err instanceof Error ? (err instanceof Error ? err.message : String(err)) : undefined) || 'Falha ao atualizar 2FA.');
    } finally {
      setToggling2FAId(null);
    }
  };

  const handleResetUser2FA = async (user: UserItem) => {
    if (user.role === 'MASTER' || user.email === 'admin@fiorix.com.br') return;
    const ok = window.confirm(
      `Redefinir o QR Code do Google Authenticator de "${user.name || user.email}"?\n\nO 2FA continuará ativo, e um novo QR Code será apresentado no próximo login.`
    );
    if (!ok) return;

    setToggling2FAId(user.id);
    try {
      const res = await resetUser2FA(user.id);
      if (res?.error) {
        toast.error(res.error);
        return;
      }
      setOptimistic2FA((prev) => ({
        ...prev,
        [user.id]: { totpRequired: true, totpEnabled: false },
      }));
      toast.success(`QR Code 2FA redefinido para ${user.name || user.email}.`);
      router.refresh();
    } catch (err: unknown) {
      toast.error((err instanceof Error ? (err instanceof Error ? err.message : String(err)) : undefined) || 'Erro ao redefinir QR Code 2FA.');
    } finally {
      setToggling2FAId(null);
    }
  };

  const handleConfirmBulk2FA = async () => {
    if (!bulk2FAModal) return;
    const enable = bulk2FAModal === 'enable';
    setBulk2FALoading(true);
    try {
      const res = await bulkToggleUsers2FA(enable);
      if (res?.error) {
        toast.error(res.error);
        return;
      }
      setOptimistic2FA({});
      setBulk2FAModal(null);
      toast.success(
        enable
          ? `2FA ativado para todos os usuários ativos (${res.affectedCount ?? 0} atualizados).`
          : `2FA desativado para os usuários do cartório (${res.affectedCount ?? 0} atualizados).`
      );
      router.refresh();
    } catch (err: unknown) {
      toast.error((err instanceof Error ? (err instanceof Error ? err.message : String(err)) : undefined) || 'Falha ao aplicar alteração de 2FA em massa.');
    } finally {
      setBulk2FALoading(false);
    }
  };

  const handleOpenEditModal = (user: UserItem) => {
    if (user.role === 'MASTER' || user.email === 'admin@fiorix.com.br') {
      alert('Usuário MASTER protegido - não pode ser alterado.');
      return;
    }
    const effective2FA = getEffective2FA(user);
    setEditUser(user);
    setEditName(user.name || '');
    setEditEmail(user.email || '');
    setEditCpf(user.cpf || '');
    setEditDepartamento(user.departamento || '');
    setEditRole(user.role || 'COLABORADOR');
    setEditCargo(user.cargo || '');
    setEditStatus(user.status || 'ativo');
    setEditTotpRequired(effective2FA.required);
    setModalMessage(null);
  };

  const handleSaveEditUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editUser) return;

    // Validar CPF no frontend antes de enviar
    const cpfDigits = editCpf.replace(/\D/g, '');
    if (cpfDigits.length > 0 && cpfDigits.length !== 11) {
      setModalMessage({ type: 'error', text: 'CPF deve ter exatamente 11 dígitos.' });
      return;
    }
    if (cpfDigits.length === 11 && !isValidCPF(cpfDigits)) {
      setModalMessage({ type: 'error', text: 'CPF inválido. Verifique os dígitos verificadores.' });
      return;
    }

    setLoading(true);
    setModalMessage(null);

    try {
      const res = await updateUserProfile(editUser.id, {
        name: editName.trim(),
        email: editEmail.trim(),
        cpf: editCpf.trim(),
        departamento: editDepartamento.trim(),
        role: editRole,
        cargo: editCargo.trim(),
        status: editStatus,
        totpRequired: editTotpRequired,
      });

      if (res.error) {
        setModalMessage({ type: 'error', text: res.error });
      } else {
        setModalMessage({ type: 'success', text: 'Dados atualizados com sucesso!' });
        setTimeout(() => {
          setEditUser(null);
          window.location.reload();
        }, 800);
      }
    } catch (err: unknown) {
      setModalMessage({ type: 'error', text: (err instanceof Error ? (err instanceof Error ? err.message : String(err)) : undefined) || 'Falha ao atualizar dados.' });
    } finally {
      setLoading(false);
    }
  };

  const handleOpenPasswordModal = (user: UserItem) => {
    if (user.role === 'MASTER' || user.email === 'admin@fiorix.com.br') {
      alert('Usuário MASTER protegido - não pode ter senha alterada por esta tela.');
      return;
    }
    setSelectedUser(user);
    setNewPassword('');
    setModalMessage(null);
  };

  const handleSavePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedUser) return;
    setLoading(true);
    setModalMessage(null);

    try {
      const res = await resetUserPassword(selectedUser.id, newPassword);
      if (res.error) {
        setModalMessage({ type: 'error', text: res.error });
      } else {
        setModalMessage({ type: 'success', text: 'Senha redefinida com sucesso!' });
        setTimeout(() => setSelectedUser(null), 1000);
      }
    } catch {
      setModalMessage({ type: 'error', text: 'Erro ao resetar senha.' });
    } finally {
      setLoading(false);
    }
  };

  const handleToggleStatus = async (user: UserItem) => {
    if (user.role === 'MASTER' || user.email === 'admin@fiorix.com.br') {
      alert('Usuário MASTER protegido - não pode ser desativado.');
      return;
    }
    const confirm = window.confirm(`Deseja alterar o status do colaborador ${user.name}?`);
    if (!confirm) return;

    try {
      const res = await toggleUserStatus(user.id);
      if (!res.success) {
        alert('Falha ao alterar status.');
      }
    } catch {
      alert('Erro inesperado de rede.');
    }
  };

  const twoFactorStats = useMemo(() => {
    let activeCount = 0;
    let verifiedCount = 0;
    for (const u of usuarios) {
      const state =
        u.role === 'MASTER' || u.email === 'admin@fiorix.com.br'
          ? { required: true, enabled: true }
          : optimistic2FA[u.id]
          ? {
              required: optimistic2FA[u.id].totpRequired,
              enabled: optimistic2FA[u.id].totpEnabled,
            }
          : {
              required: Boolean(u.totpRequired || u.totpEnabled),
              enabled: Boolean(u.totpEnabled),
            };
      if (state.required) activeCount += 1;
      if (state.required && state.enabled) verifiedCount += 1;
    }
    return { activeCount, verifiedCount, total: usuarios.length };
  }, [usuarios, optimistic2FA]);

  const hasActiveUserFilters = Boolean(
    searchTerm.trim() ||
      selectedDepto !== 'TODOS' ||
      selectedRole !== 'TODOS' ||
      selected2FAFilter !== 'TODOS'
  );

  // Filtragem dos Usuários (acento-insensível, múltiplos termos e CPF somente quando há dígitos)
  const filteredUsers = useMemo(() => {
    return usuarios.filter((u) => {
      const matchesSearch = matchesCollaboratorSearch(u, searchTerm);
      const matchesDepto = selectedDepto === 'TODOS' || u.departamento === selectedDepto;
      const matchesRole = selectedRole === 'TODOS' || u.role === selectedRole;

      const is2FAActive =
        u.role === 'MASTER' || u.email === 'admin@fiorix.com.br'
          ? true
          : optimistic2FA[u.id]
          ? optimistic2FA[u.id].totpRequired
          : Boolean(u.totpRequired || u.totpEnabled);
      const matches2FA =
        selected2FAFilter === 'TODOS' ||
        (selected2FAFilter === 'ATIVO' && is2FAActive) ||
        (selected2FAFilter === 'DESATIVADO' && !is2FAActive);

      return matchesSearch && matchesDepto && matchesRole && matches2FA;
    });
  }, [usuarios, searchTerm, selectedDepto, selectedRole, selected2FAFilter, optimistic2FA]);

  const departamentos = [
    'TODOS',
    ...Array.from(
      new Set([
        ...departamentosDisponiveis,
        ...(usuarios.map((u) => u.departamento).filter(Boolean) as string[]),
      ])
    ).sort((a, b) => a.localeCompare(b, 'pt-BR', { sensitivity: 'base' })),
  ];

  return (
    <div className="space-y-4">
      {/* Barra de Controle Geral 2FA (Duplo Fator para Todos os Usuários) */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/80 dark:border-emerald-500/20 dark:bg-emerald-950/15 px-4 py-3">
        <div className="flex items-start sm:items-center gap-3">
          <div className="rounded-xl border border-emerald-300 bg-white p-2 text-emerald-700 dark:border-emerald-500/25 dark:bg-emerald-500/10 dark:text-emerald-300 shrink-0">
            <ShieldCheck className="w-4 h-4" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold text-slate-900 dark:text-white">
                Duplo Fator de Autenticação (2FA — Google Authenticator)
              </span>
              <span className="rounded-full border border-emerald-300 bg-white px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300">
                {twoFactorStats.activeCount} / {twoFactorStats.total} ativos ({twoFactorStats.verifiedCount} vinculados)
              </span>
            </div>
            <p className="text-[11px] text-slate-700 dark:text-white/60 mt-0.5">
              Ative ou desative o 2FA individualmente na coluna <strong className="text-slate-900 dark:text-white/80">2FA</strong> de cada usuário ou aplique para todos os usuários do cartório.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setBulk2FAModal('enable')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-600 bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700 dark:border-emerald-500/35 dark:bg-emerald-500/15 dark:text-emerald-200 dark:hover:bg-emerald-500/25 transition-colors cursor-pointer"
          >
            <ShieldCheck className="w-3.5 h-3.5 text-white dark:text-emerald-300" />
            Ativar 2FA para Todos
          </button>
          <button
            type="button"
            onClick={() => setBulk2FAModal('disable')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-rose-300 bg-white px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50 dark:border-white/12 dark:bg-white/[0.04] dark:text-white/75 dark:hover:bg-rose-500/15 dark:hover:text-rose-200 dark:hover:border-rose-500/30 transition-colors cursor-pointer"
          >
            <ShieldOff className="w-3.5 h-3.5" />
            Desativar 2FA para Todos
          </button>
        </div>
      </div>

      {/* Barra de Pesquisa de Colaboradores e Filtros */}
      <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3 p-3 bg-slate-50 border border-slate-200 dark:bg-white/[0.02] dark:border-white/10 rounded-2xl">
        <div className="relative flex-1 min-w-[240px]">
          <Search
            className={`w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 transition-colors ${
              searchTerm.trim() ? 'text-amber-600 dark:text-amber-400' : 'text-slate-500 dark:text-white/45'
            }`}
          />
          <input
            type="text"
            aria-label="Pesquisar colaborador por nome, e-mail, CPF, cargo ou ramal"
            placeholder="Pesquisar nome do colaborador, e-mail, CPF, cargo ou ramal..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full bg-white border border-slate-300 rounded-xl pl-10 pr-9 py-2 text-xs text-slate-900 placeholder:text-slate-500 focus:outline-hidden focus:border-amber-500 focus:ring-2 focus:ring-amber-400/20 dark:bg-[#070A12] dark:border-white/12 dark:text-white dark:placeholder:text-white/40 dark:focus:border-amber-400/60 transition-all"
          />
          {searchTerm && (
            <button
              type="button"
              onClick={() => setSearchTerm('')}
              title="Limpar pesquisa por nome"
              className="absolute right-3 top-1/2 -translate-y-1/2 rounded-md p-0.5 text-slate-500 hover:text-slate-900 hover:bg-slate-200 dark:text-white/45 dark:hover:text-white dark:hover:bg-white/10 transition-colors cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 font-mono text-[11px] font-semibold ${
              hasActiveUserFilters
                ? 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-400/35 dark:bg-amber-500/10 dark:text-amber-300'
                : 'border-slate-300 bg-white text-slate-700 dark:border-white/10 dark:bg-[#070A12] dark:text-white/60'
            }`}
          >
            {hasActiveUserFilters
              ? `Exibindo ${filteredUsers.length} de ${usuarios.length}`
              : `${usuarios.length} colaboradores`}
          </span>
          <div className="flex items-center gap-1.5 bg-white border border-slate-300 rounded-xl px-3 py-1.5 text-xs dark:bg-[#070A12] dark:border-white/10">
            <Building className="w-3.5 h-3.5 text-slate-500 dark:text-white/40" />
            <select
              value={selectedDepto}
              onChange={(e) => setSelectedDepto(e.target.value)}
              className="bg-transparent text-slate-800 dark:text-white text-xs focus:outline-hidden cursor-pointer"
            >
              {departamentos.map((d) => (
                <option key={d} value={d} className="bg-white text-slate-900 dark:bg-[#0A0F1E] dark:text-white">
                  Depto: {d}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-1.5 bg-white border border-slate-300 rounded-xl px-3 py-1.5 text-xs dark:bg-[#070A12] dark:border-white/10">
            <Filter className="w-3.5 h-3.5 text-slate-500 dark:text-white/40" />
            <select
              value={selectedRole}
              onChange={(e) => setSelectedRole(e.target.value)}
              className="bg-transparent text-slate-800 dark:text-white text-xs focus:outline-hidden cursor-pointer"
            >
              <option value="TODOS" className="bg-white text-slate-900 dark:bg-[#0A0F1E] dark:text-white">Função: Todas</option>
              <option value="MASTER" className="bg-white text-slate-900 dark:bg-[#0A0F1E] dark:text-white">MASTER</option>
              <option value="ADMIN" className="bg-white text-slate-900 dark:bg-[#0A0F1E] dark:text-white">ADMIN</option>
              <option value="SUBSTITUTO" className="bg-white text-slate-900 dark:bg-[#0A0F1E] dark:text-white">SUBSTITUTO</option>
              <option value="VISITANTE" className="bg-white text-slate-900 dark:bg-[#0A0F1E] dark:text-white">VISITANTE</option>
              <option value="RH" className="bg-white text-slate-900 dark:bg-[#0A0F1E] dark:text-white">RH</option>
              <option value="USER" className="bg-white text-slate-900 dark:bg-[#0A0F1E] dark:text-white">USER</option>
              <option value="COLABORADOR" className="bg-white text-slate-900 dark:bg-[#0A0F1E] dark:text-white">COLABORADOR</option>
              <option value="FINANCEIRO" className="bg-white text-slate-900 dark:bg-[#0A0F1E] dark:text-white">FINANCEIRO</option>
            </select>
          </div>

          <div className="flex items-center gap-1.5 bg-white border border-slate-300 rounded-xl px-3 py-1.5 text-xs dark:bg-[#070A12] dark:border-white/10">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400/80" />
            <select
              value={selected2FAFilter}
              onChange={(e) =>
                setSelected2FAFilter(e.target.value as 'TODOS' | 'ATIVO' | 'DESATIVADO')
              }
              className="bg-transparent text-slate-800 dark:text-white text-xs focus:outline-hidden cursor-pointer"
            >
              <option value="TODOS" className="bg-white text-slate-900 dark:bg-[#0A0F1E] dark:text-white">2FA: Todos</option>
              <option value="ATIVO" className="bg-white text-slate-900 dark:bg-[#0A0F1E] dark:text-white">2FA: Ativo</option>
              <option value="DESATIVADO" className="bg-white text-slate-900 dark:bg-[#0A0F1E] dark:text-white">2FA: Desativado</option>
            </select>
          </div>

          {hasActiveUserFilters && (
            <button
              type="button"
              onClick={() => {
                setSearchTerm('');
                setSelectedDepto('TODOS');
                setSelectedRole('TODOS');
                setSelected2FAFilter('TODOS');
              }}
              className="inline-flex items-center gap-1 rounded-xl border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-100 dark:border-amber-400/30 dark:bg-amber-500/10 dark:text-amber-300 dark:hover:bg-amber-500/20 transition-colors cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              Limpar
            </button>
          )}
        </div>
      </div>

      {/* Tabela de Usuários */}
      <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-white/12">
        <table className="w-full min-w-[900px] border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-100 text-[11px] font-bold uppercase tracking-[0.16em] text-slate-600 dark:border-white/12 dark:bg-[#0B1020] dark:text-white/58">
              <th className="p-3 pl-5 sm:p-4">Colaborador / Nome</th>
              <th className="p-3 sm:p-4">E-mail</th>
              <th className="p-3 sm:p-4">CPF (Validação RH)</th>
              <th className="p-3 sm:p-4">Departamento</th>
              <th className="p-3 sm:p-4">Função</th>
              <th className="p-3 sm:p-4">Cargo</th>
              <th className="p-3 sm:p-4">2FA (Duplo Fator)</th>
              <th className="p-3 sm:p-4">Status</th>
              <th className="p-3 pr-5 text-right sm:p-4">Ações</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-white/8 font-medium text-slate-800 dark:text-white/80">
            {filteredUsers.length === 0 ? (
              <tr>
                <td colSpan={9} className="py-12 px-4 text-center">
                  <div className="flex flex-col items-center justify-center gap-2 text-slate-600 dark:text-white/60">
                    <Search className="w-6 h-6 text-amber-600 dark:text-amber-400/60" />
                    <p className="text-xs font-semibold text-slate-800 dark:text-white/85">
                      Nenhum colaborador encontrado{searchTerm.trim() ? ` para "${searchTerm.trim()}"` : ''}.
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-white/45">
                      Verifique a grafia do nome ou limpe os filtros ativos para visualizar todo o quadro.
                    </p>
                    {hasActiveUserFilters && (
                      <button
                        type="button"
                        onClick={() => {
                          setSearchTerm('');
                          setSelectedDepto('TODOS');
                          setSelectedRole('TODOS');
                          setSelected2FAFilter('TODOS');
                        }}
                        className="mt-1 inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-1.5 text-xs font-bold text-amber-800 hover:bg-amber-100 dark:border-amber-400/35 dark:bg-amber-500/15 dark:text-amber-300 dark:hover:bg-amber-500/25 transition-colors cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        Restaurar quadro completo ({usuarios.length})
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ) : null}
            {filteredUsers.map((u) => {
              const isMaster = u.role === 'MASTER' || u.email === 'admin@fiorix.com.br';
              const isRevealed = Boolean(revealedCpfs[u.id]);
              const twoFactor = getEffective2FA(u);
              const isTogglingThis = toggling2FAId === u.id;

              return (
                <tr key={u.id} className="hover:bg-slate-50 dark:hover:bg-white/[0.03] transition-colors">
                  <td className="p-3 pl-5 sm:p-4">
                    <div className="flex items-center gap-2.5">
                      <div className="w-7 h-7 shrink-0 rounded-full bg-indigo-100 text-indigo-800 border border-indigo-200 dark:bg-gradient-to-tr dark:from-indigo-600/40 dark:to-purple-600/40 dark:border-white/10 dark:text-white flex items-center justify-center font-bold text-xs">
                        {u.name?.charAt(0) || 'U'}
                      </div>
                      <div>
                        <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                          <span>{u.name || 'Sem nome'}</span>
                          {isMaster && (
                            <span
                              title="Usuário MASTER protegido - não pode ser alterado"
                              className="cursor-help"
                            >
                              🔒
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] text-slate-500 dark:text-white/40 flex flex-wrap items-center gap-2 font-mono mt-0.5">
                          {u.ramal && <span>Ramal: {u.ramal}</span>}
                          {u.createdAt && (
                            <span>
                              {u.updatedAt && String(u.updatedAt) !== String(u.createdAt)
                                ? `✏️ Modificado em ${new Date(u.updatedAt).toLocaleDateString('pt-BR')}`
                                : `✨ Criado em ${new Date(u.createdAt).toLocaleDateString('pt-BR')}`}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  </td>

                  <td className="p-3 sm:p-4 text-slate-600 dark:text-white/70 font-mono text-[11px]">
                    {u.email}
                  </td>

                  {/* CPF com Reveal Eye */}
                  <td className="p-3 sm:p-4 whitespace-nowrap">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs text-slate-800 dark:text-white/90">
                        {maskCpfDisplay(u.cpf, isRevealed)}
                      </span>
                      {u.cpf && (
                        <button
                          type="button"
                          onClick={() => toggleRevealCpf(u.id)}
                          className="p-1 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-white/40 dark:hover:text-white dark:hover:bg-white/10 transition-colors cursor-pointer"
                          title={isRevealed ? 'Ocultar CPF' : 'Revelar CPF'}
                        >
                          {isRevealed ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                        </button>
                      )}
                    </div>
                  </td>

                  {/* Departamento Badge */}
                  <td className="p-3 sm:p-4">
                    <span className={`px-2.5 py-0.5 rounded-full border text-[10px] font-semibold whitespace-nowrap ${getDeptoBadge(u.departamento)}`}>
                      {u.departamento || 'Geral'}
                    </span>
                  </td>

                  {/* Função */}
                  <td className="p-3 sm:p-4">
                    {isMaster ? (
                      <span
                        title="Usuário MASTER protegido - não pode ser alterado"
                        className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-300 font-extrabold text-[10px] font-mono tracking-wider"
                      >
                        <Lock className="w-3 h-3 text-amber-700 dark:text-amber-300" />
                        MASTER
                      </span>
                    ) : (
                      <select
                        value={u.role}
                        disabled={updatingRoleId === u.id}
                        onChange={(e) =>
                          onSelectRole(
                            u,
                            e.target.value as 'COLABORADOR' | 'USER' | 'RH' | 'SUBSTITUTO' | 'VISITANTE' | 'FINANCEIRO' | 'ADMIN'
                          )
                        }
                        className={`rounded-lg border px-2.5 py-1 text-xs font-semibold focus:outline-hidden focus:ring-1 focus:ring-amber-400/50 cursor-pointer ${getRoleBadge(
                          u.role
                        )}`}
                      >
                        <option value="COLABORADOR" className="bg-white text-cyan-900 dark:bg-[#121624] dark:text-cyan-300 py-1 font-medium">Colaborador</option>
                        <option value="USER" className="bg-white text-blue-900 dark:bg-[#121624] dark:text-blue-300 py-1 font-medium">Usuário</option>
                        <option value="RH" className="bg-white text-purple-900 dark:bg-[#121624] dark:text-purple-300 py-1 font-medium">RH</option>
                        <option value="SUBSTITUTO" className="bg-white text-indigo-900 dark:bg-[#121624] dark:text-indigo-300 py-1 font-bold">Substituto</option>
                        <option value="VISITANTE" className="bg-white text-teal-900 dark:bg-[#121624] dark:text-teal-300 py-1 font-semibold">Visitante</option>
                        <option value="FINANCEIRO" className="bg-white text-emerald-900 dark:bg-[#121624] dark:text-emerald-300 py-1 font-semibold">Financeiro</option>
                        <option value="ADMIN" className="bg-white text-amber-900 dark:bg-[#121624] dark:text-amber-300 py-1 font-bold">Admin</option>
                      </select>
                    )}
                  </td>

                  {/* Cargo */}
                  <td className="p-3 sm:p-4 text-slate-700 dark:text-white/70 text-xs capitalize">
                    {u.cargo || 'auxiliar'}
                  </td>

                  {/* 2FA (Duplo Fator) */}
                  <td className="p-3 sm:p-4 whitespace-nowrap">
                    {isMaster ? (
                      <span
                        title="Conta MASTER protegida com 2FA obrigatório"
                        className="inline-flex items-center gap-1.5 rounded-full border border-amber-300 bg-amber-50 px-2.5 py-1 text-[10px] font-bold text-amber-900 dark:border-amber-500/35 dark:bg-amber-500/15 dark:text-amber-300"
                      >
                        <ShieldCheck className="w-3.5 h-3.5 text-amber-700 dark:text-amber-300" />
                        Sempre Ativo
                      </span>
                    ) : (
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={isTogglingThis}
                          onClick={() => handleToggleUser2FA(u)}
                          title={
                            twoFactor.required
                              ? 'Clique para desativar o Duplo Fator (2FA) deste usuário'
                              : 'Clique para ativar o Duplo Fator (2FA) deste usuário'
                          }
                          className={`inline-flex items-center gap-2 rounded-full border px-2.5 py-1 text-[10px] font-bold transition-all cursor-pointer disabled:opacity-50 ${
                            twoFactor.required
                              ? twoFactor.enabled
                                ? 'border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-300 dark:hover:bg-emerald-500/25'
                                : 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-300 dark:hover:bg-amber-500/25'
                              : 'border-slate-300 bg-slate-100 text-slate-700 hover:border-emerald-400 hover:text-emerald-800 dark:border-white/12 dark:bg-white/[0.04] dark:text-white/55 dark:hover:border-emerald-500/35 dark:hover:text-emerald-300'
                          }`}
                        >
                          <span
                            className={`inline-flex h-3.5 w-6 items-center rounded-full p-0.5 transition-colors ${
                              twoFactor.required
                                ? twoFactor.enabled
                                  ? 'bg-emerald-600 dark:bg-emerald-500/80 justify-end'
                                  : 'bg-amber-500 dark:bg-amber-500/80 justify-end'
                                : 'bg-slate-300 dark:bg-white/20 justify-start'
                            }`}
                          >
                            <span className="h-2.5 w-2.5 rounded-full bg-white shadow-xs" />
                          </span>
                          {isTogglingThis ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : twoFactor.required ? (
                            twoFactor.enabled ? (
                              <span>Ativo · Verificado</span>
                            ) : (
                              <span>Ativo · Pendente QR</span>
                            )
                          ) : (
                            <span>Desativado</span>
                          )}
                        </button>

                        {twoFactor.required && twoFactor.enabled && (
                          <button
                            type="button"
                            disabled={isTogglingThis}
                            onClick={() => handleResetUser2FA(u)}
                            title="Redefinir QR Code 2FA (ex: colaborador trocou de celular)"
                            className="rounded-lg border border-slate-300 bg-white p-1 text-slate-500 hover:text-amber-700 hover:border-amber-400 dark:border-white/10 dark:bg-white/[0.04] dark:text-white/45 dark:hover:text-amber-300 dark:hover:border-amber-500/30 transition-colors cursor-pointer"
                          >
                            <RotateCcw className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    )}
                  </td>

                  {/* Status */}
                  <td className="p-3 sm:p-4">
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                        u.status === 'inativo'
                          ? 'bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-500/10 dark:text-rose-400 dark:border-rose-500/20'
                          : 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-400 dark:border-emerald-500/20'
                      }`}
                    >
                      <span className={`w-1.5 h-1.5 rounded-full ${u.status === 'inativo' ? 'bg-rose-500 dark:bg-rose-400' : 'bg-emerald-500 dark:bg-emerald-400'}`} />
                      {u.status === 'inativo' ? 'Inativo' : 'Ativo'}
                    </span>
                  </td>

                  {/* Ações */}
                  <td className="p-3 pr-5 text-right sm:p-4 whitespace-nowrap">
                    {isMaster ? (
                      <span
                        title="Usuário MASTER protegido - não pode ser alterado - auth.users"
                        className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-1 text-[11px] font-bold text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-300 inline-flex items-center gap-1.5"
                      >
                        <Lock className="w-3.5 h-3.5 text-amber-700 dark:text-amber-300" /> Usuário MASTER protegido
                      </span>
                    ) : (
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          onClick={() => handleOpenEditModal(u)}
                          className="rounded-lg border border-slate-300 bg-white p-1.5 text-xs text-slate-700 hover:bg-slate-100 dark:border-white/10 dark:bg-white/[0.04] dark:text-white dark:hover:bg-white/[0.08] transition-colors cursor-pointer"
                          title="Editar Nome e CPF"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => handleOpenPasswordModal(u)}
                          className="rounded-lg border border-cyan-300 bg-cyan-50 p-1.5 text-xs text-cyan-800 hover:bg-cyan-100 dark:border-cyan-500/20 dark:bg-cyan-500/10 dark:text-cyan-300 dark:hover:bg-cyan-500/20 transition-colors cursor-pointer"
                          title="Resetar Senha"
                        >
                          <Key className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => handleToggleStatus(u)}
                          className={`rounded-lg border p-1.5 text-xs transition-colors cursor-pointer ${
                            u.status === 'inativo'
                              ? 'border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:border-emerald-500/20 dark:bg-emerald-500/10 dark:text-emerald-300 dark:hover:bg-emerald-500/20'
                              : 'border-rose-300 bg-rose-50 text-rose-700 hover:bg-rose-100 dark:border-rose-500/20 dark:bg-rose-500/10 dark:text-rose-300 dark:hover:bg-rose-500/20'
                          }`}
                          title={u.status === 'inativo' ? 'Ativar Colaborador' : 'Desativar Colaborador'}
                        >
                          {u.status === 'inativo' ? <UserCheck className="w-3.5 h-3.5" /> : <UserX className="w-3.5 h-3.5" />}
                        </button>
                        {u.status === 'inativo' && (
                          <button
                            onClick={() => setDeleteConfirmUser(u)}
                            className="rounded-lg border border-rose-300 bg-rose-100 p-1.5 text-xs text-rose-800 hover:bg-rose-200 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-400 dark:hover:bg-rose-500/25 transition-colors cursor-pointer"
                            title="Excluir Usuário Inativo"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Modal Editar Colaborador Completo */}
      {editUser && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/50 dark:bg-black/80 backdrop-blur-sm p-4">
          <div className="relative w-full max-w-lg bg-white dark:bg-[#0B1020] border border-slate-200 dark:border-white/12 rounded-[24px] p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-white/8 pb-3">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Edit3 className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                Editar Colaborador
              </h3>
              <button
                onClick={() => setEditUser(null)}
                className="p-1 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-white/50 dark:hover:text-white dark:hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {modalMessage && (
              <div
                className={`p-3 rounded-xl text-xs font-semibold border ${
                  modalMessage.type === 'success'
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30'
                    : 'bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-500/30'
                }`}
              >
                {modalMessage.text}
              </div>
            )}

            <form onSubmit={handleSaveEditUser} className="space-y-4">
              <div>
                <label className="block text-[11px] font-semibold uppercase text-slate-700 dark:text-white/60 mb-1">
                  Nome Completo
                </label>
                <input
                  type="text"
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full bg-white border border-slate-300 text-slate-900 dark:bg-[#070A12] dark:border-white/12 dark:text-white rounded-xl px-3.5 py-2 text-sm focus:outline-hidden focus:border-amber-500 dark:focus:border-amber-400/50"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold uppercase text-slate-700 dark:text-white/60 mb-1">
                  E-mail
                </label>
                <input
                  type="email"
                  required
                  value={editEmail}
                  onChange={(e) => setEditEmail(e.target.value)}
                  className="w-full bg-white border border-slate-300 text-slate-900 dark:bg-[#070A12] dark:border-white/12 dark:text-white rounded-xl px-3.5 py-2 text-sm focus:outline-hidden focus:border-amber-500 dark:focus:border-amber-400/50"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold uppercase text-slate-700 dark:text-white/60 mb-1">
                  CPF (Validação 1-para-1 do RH)
                </label>
                <div className="relative">
                  <input
                    type="text"
                    placeholder="000.000.000-00"
                    value={editCpf}
                    onChange={(e) => setEditCpf(formatCpfMask(e.target.value))}
                    className={`w-full bg-white dark:bg-[#070A12] border rounded-xl px-3.5 py-2 text-sm text-slate-900 dark:text-white focus:outline-hidden font-mono pr-10 ${
                      editCpf.replace(/\D/g, '').length === 11
                        ? isValidCPF(editCpf)
                          ? 'border-emerald-500/60 focus:border-emerald-500'
                          : 'border-red-500/60 focus:border-red-500'
                        : 'border-slate-300 dark:border-white/12 focus:border-amber-500 dark:focus:border-amber-400/50'
                    }`}
                  />
                  {editCpf.replace(/\D/g, '').length === 11 && (
                    <span className={`absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold ${
                      isValidCPF(editCpf) ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'
                    }`}>
                      {isValidCPF(editCpf) ? '✓ Válido' : '✗ Inválido'}
                    </span>
                  )}
                </div>
                {editCpf.replace(/\D/g, '').length === 11 && !isValidCPF(editCpf) && (
                  <p className="text-[10px] text-red-600 dark:text-red-400/80 mt-1">Dígitos verificadores não conferem. Verifique o número.</p>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold uppercase text-slate-700 dark:text-white/60 mb-1">
                    Departamento
                  </label>
                  <select
                    value={editDepartamento}
                    onChange={(e) => setEditDepartamento(e.target.value)}
                    className="w-full bg-white border border-slate-300 text-slate-900 dark:bg-[#070A12] dark:border-white/12 dark:text-white rounded-xl px-3.5 py-2 text-sm focus:outline-hidden focus:border-amber-500 dark:focus:border-amber-400/50"
                  >
                    <option value="">Selecionar...</option>
                    {departamentos.filter(d => d !== 'TODOS').map((d) => (
                      <option key={d} value={d}>{d}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold uppercase text-slate-700 dark:text-white/60 mb-1">
                    Função (Nível de Acesso)
                  </label>
                  <select
                    value={editRole}
                    onChange={(e) => setEditRole(e.target.value)}
                    className="w-full bg-white border border-slate-300 text-slate-900 dark:bg-[#070A12] dark:border-white/12 dark:text-white rounded-xl px-3.5 py-2 text-sm focus:outline-hidden focus:border-amber-500 dark:focus:border-amber-400/50"
                  >
                    <option value="COLABORADOR" className="bg-white text-cyan-900 dark:bg-[#121624] dark:text-cyan-300 py-1">Colaborador</option>
                    <option value="USER" className="bg-white text-blue-900 dark:bg-[#121624] dark:text-blue-300 py-1">Usuário</option>
                    <option value="RH" className="bg-white text-purple-900 dark:bg-[#121624] dark:text-purple-300 py-1">RH</option>
                    <option value="SUBSTITUTO" className="bg-white text-indigo-900 dark:bg-[#121624] dark:text-indigo-300 py-1 font-bold">Substituto</option>
                    <option value="VISITANTE" className="bg-white text-teal-900 dark:bg-[#121624] dark:text-teal-300 py-1 font-semibold">Visitante</option>
                    <option value="FINANCEIRO" className="bg-white text-emerald-900 dark:bg-[#121624] dark:text-emerald-300 py-1 font-semibold">Financeiro</option>
                    <option value="ADMIN" className="bg-white text-amber-900 dark:bg-[#121624] dark:text-amber-300 py-1 font-bold">Admin</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold uppercase text-slate-700 dark:text-white/60 mb-1">
                    Cargo
                  </label>
                  <input
                    type="text"
                    value={editCargo}
                    onChange={(e) => setEditCargo(e.target.value)}
                    placeholder="Ex: Escrevente, Auxiliar..."
                    className="w-full bg-white border border-slate-300 text-slate-900 placeholder:text-slate-400 dark:bg-[#070A12] dark:border-white/12 dark:text-white rounded-xl px-3.5 py-2 text-sm focus:outline-hidden focus:border-amber-500 dark:focus:border-amber-400/50"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold uppercase text-slate-700 dark:text-white/60 mb-1">
                    Status
                  </label>
                  <select
                    value={editStatus}
                    onChange={(e) => setEditStatus(e.target.value)}
                    className="w-full bg-white border border-slate-300 text-slate-900 dark:bg-[#070A12] dark:border-white/12 dark:text-white rounded-xl px-3.5 py-2 text-sm focus:outline-hidden focus:border-amber-500 dark:focus:border-amber-400/50"
                  >
                    <option value="ativo">Ativo</option>
                    <option value="inativo">Inativo</option>
                  </select>
                </div>
              </div>

              {/* Duplo Fator de Autenticação (2FA) no Modal de Edição */}
              <div className="rounded-2xl border border-slate-200 bg-slate-50 dark:border-white/10 dark:bg-[#070A12] p-3.5 flex items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-white">
                    <ShieldCheck className={`w-4 h-4 ${editTotpRequired ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400 dark:text-white/40'}`} />
                    <span>Duplo Fator de Autenticação (2FA)</span>
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-white/55">
                    {editTotpRequired
                      ? 'Ativado: exige código de 6 dígitos do Google Authenticator (gera QR Code no 1º acesso).'
                      : 'Desativado: login realizado apenas com e-mail e senha.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setEditTotpRequired((v) => !v)}
                  className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-bold shrink-0 transition-colors cursor-pointer ${
                    editTotpRequired
                      ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-300'
                      : 'border-slate-300 bg-white text-slate-700 dark:border-white/15 dark:bg-white/[0.04] dark:text-white/60'
                  }`}
                >
                  <span
                    className={`inline-flex h-4 w-7 items-center rounded-full p-0.5 transition-colors ${
                      editTotpRequired ? 'bg-emerald-600 dark:bg-emerald-500 justify-end' : 'bg-slate-300 dark:bg-white/20 justify-start'
                    }`}
                  >
                    <span className="h-3 w-3 rounded-full bg-white" />
                  </span>
                  <span>{editTotpRequired ? 'Ativado' : 'Desativado'}</span>
                </button>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-white/8">
                <button
                  type="button"
                  onClick={() => setEditUser(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 bg-slate-100 text-slate-700 text-xs font-semibold hover:bg-slate-200 dark:border-transparent dark:bg-white/[0.05] dark:text-white/70 dark:hover:bg-white/[0.08] cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="px-5 py-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 dark:from-indigo-500 dark:to-amber-400 text-white text-xs font-bold shadow-md hover:brightness-105 disabled:opacity-50 cursor-pointer"
                >
                  {loading ? 'Salvando...' : 'Salvar Alterações'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Resetar Senha */}
      {selectedUser && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/50 dark:bg-black/80 backdrop-blur-sm p-4">
          <div className="relative w-full max-w-md bg-white dark:bg-[#0B1020] border border-slate-200 dark:border-white/12 rounded-[24px] p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-white/8 pb-3">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Key className="w-4 h-4 text-cyan-600 dark:text-cyan-400" />
                Resetar Senha de Acesso
              </h3>
              <button
                onClick={() => setSelectedUser(null)}
                className="p-1 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-white/50 dark:hover:text-white dark:hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-600 dark:text-white/70">
              Redefina a senha de acesso para o colaborador{' '}
              <strong className="text-slate-900 dark:text-white">{selectedUser.name}</strong> ({selectedUser.email}):
            </p>

            {modalMessage && (
              <div
                className={`p-3 rounded-xl text-xs font-semibold border ${
                  modalMessage.type === 'success'
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30'
                    : 'bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-500/30'
                }`}
              >
                {modalMessage.text}
              </div>
            )}

            <form onSubmit={handleSavePassword} className="space-y-4">
              <div>
                <label className="block text-[11px] font-semibold uppercase text-slate-700 dark:text-white/60 mb-1">
                  Nova Senha (Mínimo 6 caracteres)
                </label>
                <input
                  type="password"
                  required
                  placeholder="••••••••"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full bg-white border border-slate-300 text-slate-900 placeholder:text-slate-400 dark:bg-[#070A12] dark:border-white/12 dark:text-white rounded-xl px-3.5 py-2 text-sm focus:outline-hidden focus:border-cyan-500 dark:focus:border-cyan-400/50"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-white/8">
                <button
                  type="button"
                  onClick={() => setSelectedUser(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 bg-slate-100 text-slate-700 text-xs font-semibold hover:bg-slate-200 dark:border-transparent dark:bg-white/[0.05] dark:text-white/70 dark:hover:bg-white/[0.08] cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={loading || newPassword.length < 6}
                  className="px-5 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold shadow-md disabled:opacity-50 cursor-pointer"
                >
                  {loading ? 'Salvando...' : 'Confirmar Nova Senha'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Confirmação de Exclusão */}
      {deleteConfirmUser && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/50 dark:bg-black/80 backdrop-blur-sm p-4">
          <div className="relative w-full max-w-md bg-white dark:bg-[#0B1020] border border-rose-200 dark:border-rose-500/20 rounded-[24px] p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-white/8 pb-3">
              <h3 className="text-sm font-bold text-rose-700 dark:text-rose-400 flex items-center gap-2">
                <Trash2 className="w-4 h-4" />
                Excluir Usuário
              </h3>
              <button
                onClick={() => setDeleteConfirmUser(null)}
                className="p-1 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-white/50 dark:hover:text-white dark:hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 dark:bg-rose-500/10 dark:border-rose-500/20 space-y-2">
              <p className="text-sm text-slate-900 dark:text-white font-semibold">
                Tem certeza que deseja excluir permanentemente?
              </p>
              <p className="text-xs text-rose-800 dark:text-rose-300">
                <strong>{deleteConfirmUser.name}</strong> ({deleteConfirmUser.email})
              </p>
              <p className="text-[11px] text-rose-700 dark:text-rose-400/80">
                ⚠️ Esta ação é irreversível. Todos os dados deste usuário serão apagados.
              </p>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-white/8">
              <button
                onClick={() => setDeleteConfirmUser(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 bg-slate-100 text-slate-700 text-xs font-semibold hover:bg-slate-200 dark:border-transparent dark:bg-white/[0.05] dark:text-white/70 dark:hover:bg-white/[0.08] cursor-pointer"
              >
                Cancelar
              </button>
              <button
                onClick={async () => {
                  setLoading(true);
                  try {
                    const res = await deleteInactiveUser(deleteConfirmUser.id);
                    if (res.error) {
                      alert(res.error);
                    } else {
                      setDeleteConfirmUser(null);
                      window.location.reload();
                    }
                  } catch (err: unknown) {
                    alert((err instanceof Error ? (err instanceof Error ? err.message : String(err)) : undefined) || 'Erro ao excluir.');
                  } finally {
                    setLoading(false);
                  }
                }}
                disabled={loading}
                className="px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold shadow-md disabled:opacity-50 cursor-pointer"
              >
                {loading ? 'Excluindo...' : 'Confirmar Exclusão'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Confirmação 2FA em Massa */}
      {bulk2FAModal && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/50 dark:bg-black/80 backdrop-blur-sm p-4">
          <div className="relative w-full max-w-md bg-white dark:bg-[#0B1020] border border-slate-200 dark:border-white/12 rounded-[24px] p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-white/8 pb-3">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                {bulk2FAModal === 'enable' ? (
                  <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                ) : (
                  <ShieldOff className="w-4 h-4 text-rose-600 dark:text-rose-400" />
                )}
                {bulk2FAModal === 'enable'
                  ? 'Ativar 2FA para Todos os Usuários'
                  : 'Desativar 2FA para Todos os Usuários'}
              </h3>
              <button
                onClick={() => setBulk2FAModal(null)}
                className="p-1 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-white/50 dark:hover:text-white dark:hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div
              className={`p-4 rounded-xl border space-y-2 text-xs ${
                bulk2FAModal === 'enable'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900 dark:bg-emerald-500/10 dark:border-emerald-500/25 dark:text-emerald-100'
                  : 'bg-rose-50 border-rose-200 text-rose-900 dark:bg-rose-500/10 dark:border-rose-500/25 dark:text-rose-100'
              }`}
            >
              {bulk2FAModal === 'enable' ? (
                <>
                  <p className="font-semibold text-slate-900 dark:text-white">
                    Deseja ativar o Duplo Fator de Autenticação (2FA) para todos os colaboradores e usuários ativos do cartório?
                  </p>
                  <p className="text-slate-700 dark:text-white/75">
                    • Quem já possui o Google Authenticator vinculado mantém o vínculo atual.
                  </p>
                  <p className="text-slate-700 dark:text-white/75">
                    • Quem ainda não configurou receberá automaticamente o QR Code na tela de login no próximo acesso.
                  </p>
                </>
              ) : (
                <>
                  <p className="font-semibold text-slate-900 dark:text-white">
                    Deseja desativar o Duplo Fator de Autenticação (2FA) para todos os usuários do cartório?
                  </p>
                  <p className="text-slate-700 dark:text-white/75">
                    • Todos os usuários (exceto a conta MASTER protegida) passarão a acessar apenas com e-mail e senha.
                  </p>
                </>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-white/8">
              <button
                type="button"
                disabled={bulk2FALoading}
                onClick={() => setBulk2FAModal(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 bg-slate-100 text-slate-700 text-xs font-semibold hover:bg-slate-200 dark:border-transparent dark:bg-white/[0.05] dark:text-white/70 dark:hover:bg-white/[0.08] cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={bulk2FALoading}
                onClick={handleConfirmBulk2FA}
                className={`px-5 py-2 rounded-xl text-white text-xs font-bold shadow-md disabled:opacity-50 cursor-pointer ${
                  bulk2FAModal === 'enable'
                    ? 'bg-emerald-600 hover:bg-emerald-500'
                    : 'bg-rose-600 hover:bg-rose-500'
                }`}
              >
                {bulk2FALoading
                  ? 'Aplicando...'
                  : bulk2FAModal === 'enable'
                  ? 'Confirmar Ativação em Todos'
                  : 'Confirmar Desativação em Todos'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
