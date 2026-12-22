'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import Link from 'next/link';
import {
  Shield,
  Building2,
  Users,
  UserCheck,
  Search,
  Check,
  X,
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  Info,
  Loader2,
  Lock,
  Layers,
  Sparkles,
  Link2,
  RotateCcw,
} from 'lucide-react';
import {
  TenantContextItem,
  DepartmentContextItem,
  EligibleUserItem,
  UiTargetMode,
  ItemEffectiveState,
  NavPermissionsTreeResponse,
  NavPermissionsGroupView,
} from '@/lib/nav-permissions/types';
import { EDITABLE_ROLES } from '@/lib/nav-permissions/catalog';
import {
  clearDepartmentUsersOverridesAction,
  getDepartmentsForTenantNavAction,
  getEligibleUsersForTenantAction,
  getPermissionsForTargetAction,
  savePermissionsBatchAction,
} from '@/app/actions/nav-permissions';
import { invalidateNavPermissionsClientCache } from '@/lib/navigation/client-data';

interface PermissoesMenuClientProps {
  initialTenants: TenantContextItem[];
  featureEnabled: boolean;
}

export function PermissoesMenuClient({
  initialTenants,
  featureEnabled,
}: PermissoesMenuClientProps) {
  // 1. Organização alvo local
  const [selectedTenantId, setSelectedTenantId] = useState<string>(
    initialTenants[0]?.id || ''
  );

  // 2. Modo: PERFIL, DEPARTAMENTO ou COLABORADOR
  const [targetType, setTargetType] = useState<UiTargetMode>('PERFIL');

  // 3. Alvos selecionados
  const [selectedRole, setSelectedRole] = useState<string>('ADMIN');
  const [selectedDepartamento, setSelectedDepartamento] = useState<string>('');
  const [selectedUserId, setSelectedUserId] = useState<string>('');
  const [urlDeptoHint, setUrlDeptoHint] = useState<string | null>(null);

  // 4. Departamentos e colaboradores carregados para a organização
  const [departmentsList, setDepartmentsList] = useState<DepartmentContextItem[]>([]);
  const [loadingDepartments, setLoadingDepartments] = useState<boolean>(false);
  const [usersList, setUsersList] = useState<EligibleUserItem[]>([]);
  const [loadingUsers, setLoadingUsers] = useState<boolean>(false);
  const [userSearchTerm] = useState<string>('');

  // 5. Estado carregado do servidor
  const [treeData, setTreeData] = useState<NavPermissionsTreeResponse | null>(null);
  const [loadingTree, setLoadingTree] = useState<boolean>(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  // 6. Rascunho de edições locais (item_id -> ação pretendida)
  const [draftChanges, setDraftChanges] = useState<
    Record<string, 'HERDAR' | 'ALLOW' | 'DENY'>
  >({});

  // 7. Controle de feedback e salvamento
  const [saving, setSaving] = useState<boolean>(false);
  const [clearingDeptOverrides, setClearingDeptOverrides] = useState<boolean>(false);
  const [saveSuccessMsg, setSaveSuccessMsg] = useState<string | null>(null);
  const [saveErrorMsg, setSaveErrorMsg] = useState<string | null>(null);

  // 8. Busca de itens de menu
  const [menuSearchTerm, setMenuSearchTerm] = useState<string>('');

  // 9. Agrupadores colapsados
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});

  // 10. Diálogo de confirmação para troca com pendências
  const [pendingTargetSwitch, setPendingTargetSwitch] = useState<{
    type: 'TENANT' | 'TARGET_TYPE' | 'ROLE' | 'DEPARTMENT' | 'USER';
    newTenantId?: string;
    newTargetType?: UiTargetMode;
    newRole?: string;
    newDepartamento?: string;
    newUserId?: string;
  } | null>(null);

  const hasUnsavedChanges = Object.keys(draftChanges).length > 0;

  // Lê query string (?departamento=... ou ?modo=departamento) ao abrir a página
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const sp = new URLSearchParams(window.location.search);
    const deptoParam = sp.get('departamento');
    const modoParam = sp.get('modo');
    if (deptoParam && deptoParam.trim()) {
      setTargetType('DEPARTAMENTO');
      setUrlDeptoHint(deptoParam.trim());
    } else if (modoParam?.toLowerCase() === 'departamento') {
      setTargetType('DEPARTAMENTO');
    }
  }, []);

  // Colaborador selecionado completo
  const currentSelectedUser = useMemo(() => {
    return usersList.find((u) => u.id === selectedUserId);
  }, [usersList, selectedUserId]);

  // Departamento selecionado completo
  const currentSelectedDept = useMemo(() => {
    return departmentsList.find(
      (d) => d.nome.toLowerCase() === selectedDepartamento.toLowerCase()
    );
  }, [departmentsList, selectedDepartamento]);

  // Carrega listas de departamentos e usuários ao trocar de tenant
  useEffect(() => {
    if (!selectedTenantId) return;

    let isMounted = true;
    setLoadingDepartments(true);
    setLoadingUsers(true);

    getDepartmentsForTenantNavAction(selectedTenantId)
      .then((deptos) => {
        if (!isMounted) return;
        setDepartmentsList(deptos);
        if (deptos.length > 0) {
          const hinted = urlDeptoHint
            ? deptos.find((d) => d.nome.toLowerCase() === urlDeptoHint.toLowerCase())
            : null;
          if (hinted) {
            setSelectedDepartamento(hinted.nome);
            setUrlDeptoHint(null);
          } else {
            setSelectedDepartamento((prev) =>
              prev && deptos.some((d) => d.nome === prev) ? prev : deptos[0].nome
            );
          }
        } else {
          setSelectedDepartamento('');
        }
      })
      .catch((err) => {
        console.error('Erro ao carregar departamentos do tenant:', err);
      })
      .finally(() => {
        if (isMounted) setLoadingDepartments(false);
      });

    getEligibleUsersForTenantAction(selectedTenantId)
      .then((users) => {
        if (!isMounted) return;
        setUsersList(users);
        if (users.length > 0) {
          setSelectedUserId((prev) =>
            prev && users.some((u) => u.id === prev) ? prev : users[0].id
          );
        } else {
          setSelectedUserId('');
        }
      })
      .catch((err) => {
        console.error('Erro ao carregar colaboradores do tenant:', err);
      })
      .finally(() => {
        if (isMounted) setLoadingUsers(false);
      });

    return () => {
      isMounted = false;
    };
  }, [selectedTenantId, urlDeptoHint]);

  // Carrega permissões do alvo atual
  const fetchTree = useCallback(async () => {
    if (!selectedTenantId) return;
    if (targetType === 'DEPARTAMENTO' && !selectedDepartamento) {
      setTreeData(null);
      return;
    }
    if (targetType === 'COLABORADOR' && !selectedUserId) {
      setTreeData(null);
      return;
    }

    setLoadingTree(true);
    setLoadError(null);
    setSaveSuccessMsg(null);
    setSaveErrorMsg(null);

    try {
      const apiTargetType =
        targetType === 'PERFIL'
          ? 'ROLE'
          : targetType === 'DEPARTAMENTO'
            ? 'DEPARTMENT'
            : 'USER';
      const apiTargetId =
        targetType === 'PERFIL'
          ? selectedRole
          : targetType === 'DEPARTAMENTO'
            ? selectedDepartamento
            : selectedUserId;

      const data = await getPermissionsForTargetAction({
        tenantId: selectedTenantId,
        targetType: apiTargetType,
        targetId: apiTargetId,
        userRole: currentSelectedUser?.role,
        userDepartamento: currentSelectedUser?.departamento,
      });

      setTreeData(data);
      setDraftChanges({});
    } catch (err: unknown) {
      console.error('Erro ao carregar permissões:', err);
      setLoadError((err instanceof Error ? (err instanceof Error ? err.message : String(err)) : undefined) || 'Erro ao carregar permissões do alvo.');
      setTreeData(null);
    } finally {
      setLoadingTree(false);
    }
  }, [
    selectedTenantId,
    targetType,
    selectedRole,
    selectedDepartamento,
    selectedUserId,
    currentSelectedUser,
  ]);

  useEffect(() => {
    fetchTree();
  }, [fetchTree]);

  // Alternância segura com proteção de pendências
  const handleTenantChange = (newTenantId: string) => {
    if (newTenantId === selectedTenantId) return;
    if (hasUnsavedChanges) {
      setPendingTargetSwitch({ type: 'TENANT', newTenantId });
    } else {
      setSelectedTenantId(newTenantId);
      setDraftChanges({});
    }
  };

  const handleTargetTypeChange = (newType: UiTargetMode) => {
    if (newType === targetType) return;
    if (hasUnsavedChanges) {
      setPendingTargetSwitch({ type: 'TARGET_TYPE', newTargetType: newType });
    } else {
      setTargetType(newType);
      setDraftChanges({});
    }
  };

  const handleRoleChange = (newRole: string) => {
    if (newRole === selectedRole) return;
    if (hasUnsavedChanges) {
      setPendingTargetSwitch({ type: 'ROLE', newRole });
    } else {
      setSelectedRole(newRole);
      setDraftChanges({});
    }
  };

  const handleDepartamentoChange = (newDepartamento: string) => {
    if (newDepartamento === selectedDepartamento) return;
    if (hasUnsavedChanges) {
      setPendingTargetSwitch({ type: 'DEPARTMENT', newDepartamento });
    } else {
      setSelectedDepartamento(newDepartamento);
      setDraftChanges({});
    }
  };

  const handleUserChange = (newUserId: string) => {
    if (newUserId === selectedUserId) return;
    if (hasUnsavedChanges) {
      setPendingTargetSwitch({ type: 'USER', newUserId });
    } else {
      setSelectedUserId(newUserId);
      setDraftChanges({});
    }
  };

  // Aplicação da troca após confirmação no diálogo
  const applyPendingSwitch = () => {
    if (!pendingTargetSwitch) return;
    if (pendingTargetSwitch.type === 'TENANT' && pendingTargetSwitch.newTenantId) {
      setSelectedTenantId(pendingTargetSwitch.newTenantId);
    } else if (
      pendingTargetSwitch.type === 'TARGET_TYPE' &&
      pendingTargetSwitch.newTargetType
    ) {
      setTargetType(pendingTargetSwitch.newTargetType);
    } else if (pendingTargetSwitch.type === 'ROLE' && pendingTargetSwitch.newRole) {
      setSelectedRole(pendingTargetSwitch.newRole);
    } else if (
      pendingTargetSwitch.type === 'DEPARTMENT' &&
      pendingTargetSwitch.newDepartamento
    ) {
      setSelectedDepartamento(pendingTargetSwitch.newDepartamento);
    } else if (pendingTargetSwitch.type === 'USER' && pendingTargetSwitch.newUserId) {
      setSelectedUserId(pendingTargetSwitch.newUserId);
    }
    setDraftChanges({});
    setPendingTargetSwitch(null);
  };

  // Alteração de um item no rascunho
  const setItemDraftAction = (
    itemId: string,
    action: 'HERDAR' | 'ALLOW' | 'DENY'
  ) => {
    setDraftChanges((prev) => ({
      ...prev,
      [itemId]: action,
    }));
  };

  // Ações em lote para um grupo
  const handleBatchGroupAction = (
    items: ItemEffectiveState[],
    action: 'HERDAR' | 'ALLOW' | 'DENY'
  ) => {
    setDraftChanges((prev) => {
      const next = { ...prev };
      for (const itemState of items) {
        const item = itemState.item;
        if (action === 'ALLOW' && item.id === 'validacao_autenticidade_documental') {
          continue;
        }
        if (!itemState.isBlockedBySystem && !item.isMasterOnly && !item.isProtected) {
          next[item.id] = action;
          if (item.sharedWithId) {
            next[item.sharedWithId] = action;
          }
        }
      }
      return next;
    });
  };

  // Restaurar herança global em todos os grupos gerenciáveis (modo COLABORADOR ou DEPARTAMENTO)
  const handleRestoreAllInheritance = () => {
    if (!treeData) return;
    setDraftChanges((prev) => {
      const next = { ...prev };
      for (const itemState of treeData.itemsState) {
        const item = itemState.item;
        if (!itemState.isBlockedBySystem && !item.isMasterOnly && !item.isProtected) {
          next[item.id] = 'HERDAR';
          if (item.sharedWithId) {
            next[item.sharedWithId] = 'HERDAR';
          }
        }
      }
      return next;
    });
  };

  // Limpar exceções individuais conflitantes de todos os colaboradores do departamento selecionado
  const handleClearDepartmentUserOverrides = async () => {
    if (!selectedTenantId || !selectedDepartamento) return;
    setClearingDeptOverrides(true);
    setSaveErrorMsg(null);
    setSaveSuccessMsg(null);
    try {
      const res = await clearDepartmentUsersOverridesAction({
        tenantId: selectedTenantId,
        departamento: selectedDepartamento,
      });
      if (!res.success) {
        setSaveErrorMsg(res.message || 'Falha ao limpar exceções individuais.');
        return;
      }
      await fetchTree();
      setSaveSuccessMsg(res.message);
    } catch (err: unknown) {
      setSaveErrorMsg((err instanceof Error ? (err instanceof Error ? err.message : String(err)) : undefined) || 'Erro ao limpar exceções individuais.');
    } finally {
      setClearingDeptOverrides(false);
    }
  };

  // Saltar diretamente para um colaborador com exceção individual
  const handleJumpToCollaborator = (userId: string) => {
    if (hasUnsavedChanges) {
      setSelectedUserId(userId);
      setPendingTargetSwitch({ type: 'TARGET_TYPE', newTargetType: 'COLABORADOR' });
      return;
    }
    setSelectedUserId(userId);
    setTargetType('COLABORADOR');
    setDraftChanges({});
  };

  // Descartar rascunho
  const handleCancelDraft = () => {
    setDraftChanges({});
    setSaveErrorMsg(null);
    setSaveSuccessMsg(null);
  };

  // Salvar no servidor
  const handleSave = async (switchTargetAfterSave = false) => {
    if (!selectedTenantId || !treeData) return;

    setSaving(true);
    setSaveSuccessMsg(null);
    setSaveErrorMsg(null);

    const changes = Object.entries(draftChanges).map(([itemId, action]) => ({
      itemId,
      action,
    }));

    try {
      const apiTargetType =
        targetType === 'PERFIL'
          ? 'ROLE'
          : targetType === 'DEPARTAMENTO'
            ? 'DEPARTMENT'
            : 'USER';
      const apiTargetId =
        targetType === 'PERFIL'
          ? selectedRole
          : targetType === 'DEPARTAMENTO'
            ? selectedDepartamento
            : selectedUserId;

      const result = await savePermissionsBatchAction({
        tenantId: selectedTenantId,
        targetType: apiTargetType,
        targetId: apiTargetId,
        targetRoleForUser: currentSelectedUser?.role,
        changes,
      });

      if (!result.success) {
        setSaveErrorMsg(result.message || 'Falha ao salvar permissões.');
        return;
      }

      setSaveSuccessMsg(result.message);
      setDraftChanges({});
      invalidateNavPermissionsClientCache();

      if (switchTargetAfterSave && pendingTargetSwitch) {
        applyPendingSwitch();
      } else {
        await fetchTree();
      }
    } catch (err: unknown) {
      console.error('Erro ao salvar permissões:', err);
      setSaveErrorMsg((err instanceof Error ? (err instanceof Error ? err.message : String(err)) : undefined) || 'Erro inesperado ao salvar no servidor.');
    } finally {
      setSaving(false);
    }
  };

  // Filtragem dos itens de acordo com a busca de menus
  const filteredGroups = useMemo(() => {
    if (!treeData) return [];
    if (!menuSearchTerm.trim()) return treeData.groups;

    const term = menuSearchTerm.toLowerCase().trim();
    return treeData.groups
      .map((g: NavPermissionsGroupView) => {
        const matchingItems = g.items.filter(
          (itemState: ItemEffectiveState) =>
            itemState.item.label.toLowerCase().includes(term) ||
            itemState.item.href.toLowerCase().includes(term) ||
            (itemState.item.description &&
              itemState.item.description.toLowerCase().includes(term))
        );
        return {
          ...g,
          items: matchingItems,
        };
      })
      .filter((g: NavPermissionsGroupView) => g.items.length > 0);
  }, [treeData, menuSearchTerm]);

  // Filtragem dos colaboradores na busca
  const filteredUsers = useMemo(() => {
    if (!userSearchTerm.trim()) return usersList;
    const term = userSearchTerm.toLowerCase().trim();
    return usersList.filter(
      (u) =>
        u.name.toLowerCase().includes(term) ||
        u.email.toLowerCase().includes(term) ||
        (u.departamento && u.departamento.toLowerCase().includes(term)) ||
        u.role.toLowerCase().includes(term)
    );
  }, [usersList, userSearchTerm]);

  // Deriva a visualização do item considerando o rascunho
  const resolveDraftItemState = (itemState: ItemEffectiveState) => {
    const draft = draftChanges[itemState.item.id];
    if (draft === undefined) {
      let badge = 'Desativado';
      if (itemState.isBlockedBySystem) {
        badge = 'Bloqueado pelo sistema';
      } else if (targetType === 'PERFIL') {
        badge = itemState.effectiveAllowed ? 'Ativado' : 'Desativado';
      } else if (targetType === 'DEPARTAMENTO') {
        if (itemState.departmentOverride === 'ALLOW') {
          badge = 'Ativado · departamento';
        } else if (itemState.departmentOverride === 'DENY') {
          badge = 'Desativado · departamento';
        } else {
          badge = 'Herdado do perfil';
        }
      } else {
        // COLABORADOR
        if (itemState.effectiveStatus === 'ALLOWED_INDIVIDUAL') {
          badge = 'Ativado · individual';
        } else if (itemState.effectiveStatus === 'DENIED_INDIVIDUAL') {
          badge = 'Desativado · individual';
        } else if (itemState.effectiveStatus === 'ALLOWED_DEPARTMENT') {
          badge = 'Ativado · depto';
        } else if (itemState.effectiveStatus === 'DENIED_DEPARTMENT') {
          badge = 'Desativado · depto';
        } else if (itemState.effectiveStatus === 'ALLOWED_INHERITED') {
          badge = 'Ativado · herdado';
        } else {
          badge = 'Desativado · herdado';
        }
      }

      return {
        ...itemState,
        stateBadge: badge,
        isEffectiveVisible: itemState.effectiveAllowed,
      };
    }

    if (targetType === 'PERFIL') {
      const willBeVisible = draft === 'ALLOW';
      return {
        ...itemState,
        effectiveAllowed: willBeVisible,
        isEffectiveVisible: willBeVisible,
        stateBadge: willBeVisible ? 'Ativado' : 'Desativado',
      };
    } else if (targetType === 'DEPARTAMENTO') {
      if (draft === 'HERDAR') {
        const fallbackLegacy = itemState.legacyAllowed ?? itemState.effectiveAllowed;
        const isInheritedAllowed =
          itemState.roleRule !== null
            ? itemState.roleRule
            : fallbackLegacy;
        return {
          ...itemState,
          departmentOverride: null,
          effectiveAllowed: isInheritedAllowed,
          isEffectiveVisible: isInheritedAllowed,
          stateBadge: 'Herdado do perfil',
        };
      } else if (draft === 'ALLOW') {
        return {
          ...itemState,
          departmentOverride: 'ALLOW' as const,
          effectiveAllowed: true,
          isEffectiveVisible: true,
          stateBadge: 'Ativado · departamento',
        };
      } else {
        return {
          ...itemState,
          departmentOverride: 'DENY' as const,
          effectiveAllowed: false,
          isEffectiveVisible: false,
          stateBadge: 'Desativado · departamento',
        };
      }
    } else {
      // Modo COLABORADOR
      if (draft === 'HERDAR') {
        const fallbackLegacy = itemState.legacyAllowed ?? itemState.effectiveAllowed;
        const inheritedFromDept = itemState.departmentOverride ?? null;
        const isInheritedAllowed =
          inheritedFromDept !== null
            ? inheritedFromDept === 'ALLOW'
            : itemState.roleRule !== null
              ? itemState.roleRule
              : fallbackLegacy;
        const inheritedBadge =
          inheritedFromDept !== null
            ? inheritedFromDept === 'ALLOW'
              ? 'Ativado · depto'
              : 'Desativado · depto'
            : isInheritedAllowed
              ? 'Ativado · herdado'
              : 'Desativado · herdado';
        return {
          ...itemState,
          userOverride: null,
          effectiveAllowed: isInheritedAllowed,
          isEffectiveVisible: isInheritedAllowed,
          stateBadge: inheritedBadge,
        };
      } else if (draft === 'ALLOW') {
        return {
          ...itemState,
          userOverride: 'ALLOW' as const,
          effectiveAllowed: true,
          isEffectiveVisible: true,
          stateBadge: 'Ativado · individual',
        };
      } else {
        return {
          ...itemState,
          userOverride: 'DENY' as const,
          effectiveAllowed: false,
          isEffectiveVisible: false,
          stateBadge: 'Desativado · individual',
        };
      }
    }
  };

  return (
    <div className="space-y-6">
      {/* CABEÇALHO */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 pb-4 border-b border-slate-200 dark:border-white/10">
        <div>
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
            <Link
              href="/configuracoes"
              className="hover:text-amber-600 dark:hover:text-amber-300 transition-colors"
            >
              Configurações
            </Link>
            <span className="text-slate-400 dark:text-slate-600">/</span>
            <span className="text-amber-600 dark:text-amber-400 font-semibold">Permissões de Menu</span>
          </div>
          <div className="flex items-center gap-3 mt-1.5 flex-wrap">
            <h1 className="text-2xl lg:text-3xl font-bold tracking-tight text-slate-900 dark:text-white flex items-center gap-2.5">
              <Shield className="w-7 h-7 text-amber-500 dark:text-amber-400" />
              Permissões de Menu
            </h1>
            <span className="rounded-full border border-amber-300 bg-amber-50 px-3 py-1 font-mono text-xs font-semibold text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300">
              EXCLUSIVO MASTER
            </span>
          </div>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400 max-w-2xl">
            Configure regras personalizadas de visualização e acesso a menus e rotas
            por perfil do sistema, departamento ou colaborador.
          </p>
        </div>

        {/* Status da Feature Flag */}
        <div className="flex items-center">
          {featureEnabled ? (
            <div className="flex items-center gap-2 px-3.5 py-1.5 rounded-xl border border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300 text-xs font-semibold">
              <span className="w-2 h-2 rounded-full bg-emerald-500 dark:bg-emerald-400 animate-pulse" />
              Navegação Ativa em Produção
            </div>
          ) : (
            <div className="flex items-center gap-2 px-3.5 py-1.5 rounded-xl border border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200 text-xs">
              <Info className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
              <span>
                Regras salvas como rascunho administrativo.
                <strong className="block text-[11px] text-amber-800 dark:text-amber-300/80">
                  Regras ainda não aplicadas à navegação (Flag desativada no servidor).
                </strong>
              </span>
            </div>
          )}
        </div>
      </div>

      {/* SEÇÃO DE CONTROLES: ORGANIZAÇÃO, MODO E ALVO */}
      <section className="rounded-2xl border border-slate-200 bg-white dark:border-white/10 dark:bg-[#0B1020]/90 backdrop-blur-xl p-5 shadow-lg space-y-5">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-end">
          {/* 1. SELETOR DE ORGANIZAÇÃO LOCAL */}
          <div className="lg:col-span-3 space-y-1.5">
            <label className="text-xs font-semibold tracking-wider text-slate-700 dark:text-slate-300 flex items-center gap-1.5 uppercase">
              <Building2 className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
              Organização (Cartório)
            </label>
            <select
              value={selectedTenantId}
              onChange={(e) => handleTenantChange(e.target.value)}
              className="w-full bg-white dark:bg-[#131B31] border border-slate-300 dark:border-white/15 focus:border-amber-500 dark:focus:border-amber-400 focus:ring-1 focus:ring-amber-500 dark:focus:ring-amber-400 text-slate-900 dark:text-white rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors"
            >
              {initialTenants.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} ({(t.plano || 'STANDARD').toUpperCase()}) — {t.status}
                </option>
              ))}
            </select>
          </div>

          {/* 2. CONFIGURAR POR: PERFIL, DEPARTAMENTO OU COLABORADOR */}
          <div className="lg:col-span-5 space-y-1.5">
            <label className="text-xs font-semibold tracking-wider text-slate-700 dark:text-slate-300 flex items-center gap-1.5 uppercase">
              <Layers className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
              Configurar Por
            </label>
            <div className="grid grid-cols-3 p-1 bg-slate-100 dark:bg-[#131B31] rounded-xl border border-slate-200 dark:border-white/10 text-[11px] sm:text-xs font-bold gap-1">
              <button
                type="button"
                onClick={() => handleTargetTypeChange('PERFIL')}
                className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg transition-all cursor-pointer ${
                  targetType === 'PERFIL'
                    ? 'bg-amber-500 text-slate-950 font-bold shadow-sm'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-white/80 dark:text-slate-300 dark:hover:text-white dark:hover:bg-white/5'
                }`}
              >
                <Shield className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">PERFIL</span>
              </button>
              <button
                type="button"
                onClick={() => handleTargetTypeChange('DEPARTAMENTO')}
                className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg transition-all cursor-pointer ${
                  targetType === 'DEPARTAMENTO'
                    ? 'bg-amber-500 text-slate-950 font-bold shadow-sm'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-white/80 dark:text-slate-300 dark:hover:text-white dark:hover:bg-white/5'
                }`}
              >
                <Building2 className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">DEPARTAMENTO</span>
              </button>
              <button
                type="button"
                onClick={() => handleTargetTypeChange('COLABORADOR')}
                className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg transition-all cursor-pointer ${
                  targetType === 'COLABORADOR'
                    ? 'bg-amber-500 text-slate-950 font-bold shadow-sm'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-white/80 dark:text-slate-300 dark:hover:text-white dark:hover:bg-white/5'
                }`}
              >
                <Users className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">COLABORADOR</span>
              </button>
            </div>
          </div>

          {/* 3. ALVO ESPECÍFICO (ROLE, DEPARTAMENTO OU COLABORADOR) */}
          <div className="lg:col-span-4 space-y-1.5">
            {targetType === 'PERFIL' ? (
              <>
                <label className="text-xs font-semibold tracking-wider text-slate-700 dark:text-slate-300 flex items-center gap-1.5 uppercase">
                  <UserCheck className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                  Perfil do Sistema
                </label>
                <select
                  value={selectedRole}
                  onChange={(e) => handleRoleChange(e.target.value)}
                  className="w-full bg-white dark:bg-[#131B31] border border-slate-300 dark:border-white/15 focus:border-amber-500 dark:focus:border-amber-400 focus:ring-1 focus:ring-amber-500 dark:focus:ring-amber-400 text-slate-900 dark:text-white rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors"
                >
                  {EDITABLE_ROLES.map((r) => (
                    <option key={r.role} value={r.role}>
                      {r.label}
                    </option>
                  ))}
                </select>
              </>
            ) : targetType === 'DEPARTAMENTO' ? (
              <>
                <label className="text-xs font-semibold tracking-wider text-slate-700 dark:text-slate-300 flex items-center gap-1.5 uppercase">
                  <Building2 className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                  Departamento ({departmentsList.length} cadastrados)
                </label>
                {loadingDepartments ? (
                  <div className="flex items-center gap-2 h-[42px] px-3.5 bg-slate-50 dark:bg-[#131B31] rounded-xl border border-slate-200 dark:border-white/10 text-xs text-slate-600 dark:text-slate-400">
                    <Loader2 className="w-4 h-4 animate-spin text-amber-500 dark:text-amber-400" />
                    Carregando departamentos...
                  </div>
                ) : departmentsList.length === 0 ? (
                  <div className="h-[42px] flex items-center px-3.5 bg-red-50 dark:bg-[#131B31] rounded-xl border border-red-200 dark:border-red-500/20 text-xs text-red-700 dark:text-red-300">
                    Nenhum departamento encontrado neste cartório.
                  </div>
                ) : (
                  <select
                    value={selectedDepartamento}
                    onChange={(e) => handleDepartamentoChange(e.target.value)}
                    className="w-full bg-white dark:bg-[#131B31] border border-slate-300 dark:border-white/15 focus:border-amber-500 dark:focus:border-amber-400 focus:ring-1 focus:ring-amber-500 dark:focus:ring-amber-400 text-slate-900 dark:text-white rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors"
                  >
                    {departmentsList.map((d) => (
                      <option key={d.id} value={d.nome}>
                        {d.nome}
                        {d.sigla ? ` (${d.sigla})` : ''} — {d.totalColaboradores} colab.
                        {!d.ativo ? ' [Inativo]' : ''}
                      </option>
                    ))}
                  </select>
                )}
              </>
            ) : (
              <>
                <label className="text-xs font-semibold tracking-wider text-slate-700 dark:text-slate-300 flex items-center gap-1.5 uppercase">
                  <UserCheck className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                  Conta do Colaborador ({usersList.length} elegíveis)
                </label>
                {loadingUsers ? (
                  <div className="flex items-center gap-2 h-[42px] px-3.5 bg-slate-50 dark:bg-[#131B31] rounded-xl border border-slate-200 dark:border-white/10 text-xs text-slate-600 dark:text-slate-400">
                    <Loader2 className="w-4 h-4 animate-spin text-amber-500 dark:text-amber-400" />
                    Carregando contas...
                  </div>
                ) : usersList.length === 0 ? (
                  <div className="h-[42px] flex items-center px-3.5 bg-red-50 dark:bg-[#131B31] rounded-xl border border-red-200 dark:border-red-500/20 text-xs text-red-700 dark:text-red-300">
                    Nenhuma conta encontrada neste cartório.
                  </div>
                ) : (
                  <select
                    value={selectedUserId}
                    onChange={(e) => handleUserChange(e.target.value)}
                    className="w-full bg-white dark:bg-[#131B31] border border-slate-300 dark:border-white/15 focus:border-amber-500 dark:focus:border-amber-400 focus:ring-1 focus:ring-amber-500 dark:focus:ring-amber-400 text-slate-900 dark:text-white rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors"
                  >
                    {filteredUsers.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name} — {u.email} ({u.role}
                        {u.departamento ? ` • ${u.departamento}` : ''})
                      </option>
                    ))}
                  </select>
                )}
              </>
            )}
          </div>
        </div>

        {/* DETALHES DO DEPARTAMENTO SELECIONADO (MODO DEPARTAMENTO) */}
        {targetType === 'DEPARTAMENTO' && currentSelectedDept && (
          <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50 dark:border-white/10 dark:bg-slate-900/80 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-3">
              <div
                className="w-8 h-8 rounded-xl border border-white/20 flex items-center justify-center font-bold text-white shadow-xs"
                style={{ backgroundColor: currentSelectedDept.cor || '#6366f1' }}
              >
                {(currentSelectedDept.sigla || currentSelectedDept.nome.slice(0, 2)).toUpperCase()}
              </div>
              <div>
                <div className="font-semibold text-slate-900 dark:text-white flex items-center gap-2 flex-wrap">
                  <span>{currentSelectedDept.nome}</span>
                  {currentSelectedDept.sigla && (
                    <span className="font-mono text-[10px] px-2 py-0.5 rounded-full border border-slate-300 bg-white text-slate-700 dark:border-white/20 dark:bg-white/5 dark:text-slate-300">
                      {currentSelectedDept.sigla}
                    </span>
                  )}
                  <span className="font-mono text-[10px] px-2 py-0.5 rounded-full border border-cyan-200 bg-cyan-50 text-cyan-800 dark:border-cyan-500/30 dark:bg-cyan-500/10 dark:text-cyan-300">
                    {currentSelectedDept.totalColaboradores} colaborador(es)
                  </span>
                </div>
                <div className="text-slate-600 dark:text-slate-400 text-[11px] mt-0.5">
                  Regras aplicadas a todos os colaboradores deste departamento • Precedência:{' '}
                  <strong className="text-amber-700 dark:text-amber-300">
                    Colaborador Individual &gt; Departamento &gt; Perfil
                  </strong>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={handleRestoreAllInheritance}
                className="px-2.5 py-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-[11px] font-semibold text-slate-700 hover:text-slate-900 dark:border-white/10 dark:bg-white/5 dark:hover:bg-white/10 dark:text-slate-300 dark:hover:text-white transition-colors flex items-center gap-1.5 cursor-pointer"
                title="Marcar todos os menus deste departamento para herdar do perfil"
              >
                <RotateCcw className="w-3 h-3" />
                Restaurar Herança Geral
              </button>
              <Link
                href="/configuracoes/departamentos"
                className="px-2.5 py-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-[11px] font-semibold text-slate-700 hover:text-slate-900 dark:border-white/10 dark:bg-white/5 dark:hover:bg-white/10 dark:text-slate-300 dark:hover:text-white transition-colors"
              >
                Ver Departamentos
              </Link>
              <span
                className={`px-2.5 py-1 rounded-full text-[11px] font-semibold ${
                  currentSelectedDept.ativo
                    ? 'border border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-400'
                    : 'border border-red-300 bg-red-50 text-red-800 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-400'
                }`}
              >
                {currentSelectedDept.ativo ? 'Ativo' : 'Inativo'}
              </span>
            </div>
          </div>
        )}

        {/* ALERTA DE EXCEÇÕES INDIVIDUAIS CONFLITANTES NO DEPARTAMENTO */}
        {targetType === 'DEPARTAMENTO' &&
          (treeData?.departmentUsersWithOverrides?.length ?? 0) > 0 && (
            <div className="p-4 rounded-xl border border-amber-300 bg-amber-50 dark:border-amber-500/35 dark:bg-amber-500/10 flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-xs">
              <div className="space-y-1.5">
                <div className="flex items-center gap-2 font-bold text-amber-900 dark:text-amber-200">
                  <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                  <span>
                    {treeData!.departmentUsersWithOverrides!.length} colaborador(es) deste departamento possuem exceções individuais ativas na aba COLABORADOR
                  </span>
                </div>
                <p className="text-amber-800 dark:text-amber-100/80 text-[11px] leading-relaxed">
                  Pela hierarquia (<strong className="text-amber-900 dark:text-amber-200">Colaborador Individual &gt; Departamento &gt; Perfil</strong>), regras individuais sobrepõem as regras deste departamento. Limpe as exceções abaixo para que herdem integralmente o departamento:
                </p>
                <div className="flex flex-wrap gap-1.5 pt-0.5">
                  {treeData!.departmentUsersWithOverrides!.map((u) => (
                    <button
                      key={u.userId}
                      type="button"
                      onClick={() => handleJumpToCollaborator(u.userId)}
                      className="px-2.5 py-1 rounded-lg border border-amber-300 bg-white hover:bg-amber-100 text-amber-900 dark:border-amber-400/30 dark:bg-amber-500/15 dark:hover:bg-amber-500/25 dark:text-amber-100 font-medium text-[11px] transition-colors cursor-pointer"
                      title="Abrir regras individuais deste colaborador"
                    >
                      {u.name} ({u.allowCount} liberadas • {u.denyCount} bloqueadas)
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="button"
                onClick={handleClearDepartmentUserOverrides}
                disabled={clearingDeptOverrides}
                className="shrink-0 px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-60 text-slate-950 font-bold text-xs transition-all shadow-md shadow-amber-500/20 flex items-center justify-center gap-2 cursor-pointer"
              >
                {clearingDeptOverrides ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Limpando exceções...
                  </>
                ) : (
                  <>
                    <RotateCcw className="w-3.5 h-3.5" />
                    Limpar exceções individuais e aplicar departamento
                  </>
                )}
              </button>
            </div>
          )}

        {/* DETALHES DO COLABORADOR SELECIONADO (MODO INDIVIDUAL) */}
        {targetType === 'COLABORADOR' && currentSelectedUser && (
          <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50 dark:border-white/10 dark:bg-slate-900/80 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-full bg-amber-100 border border-amber-300 text-amber-800 dark:bg-amber-500/20 dark:border-amber-500/30 dark:text-amber-300 flex items-center justify-center font-bold">
                {currentSelectedUser.name.charAt(0).toUpperCase()}
              </div>
              <div>
                <div className="font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                  <span>{currentSelectedUser.name}</span>
                  <span className="font-mono text-[10px] px-2 py-0.5 rounded-full border border-slate-300 bg-white text-slate-700 dark:border-white/20 dark:bg-white/5 dark:text-slate-300">
                    {currentSelectedUser.email}
                  </span>
                </div>
                <div className="text-slate-600 dark:text-slate-400 text-[11px] mt-0.5">
                  Perfil:{' '}
                  <strong className="text-amber-700 dark:text-amber-300">
                    {currentSelectedUser.role}
                  </strong>{' '}
                  {currentSelectedUser.departamento && (
                    <span>• Depto: {currentSelectedUser.departamento}</span>
                  )}{' '}
                  {currentSelectedUser.cargo && (
                    <span>• Cargo: {currentSelectedUser.cargo}</span>
                  )}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={handleRestoreAllInheritance}
                className="px-2.5 py-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-[11px] font-semibold text-slate-700 hover:text-slate-900 dark:border-white/10 dark:bg-white/5 dark:hover:bg-white/10 dark:text-slate-300 dark:hover:text-white transition-colors flex items-center gap-1.5 cursor-pointer"
                title="Remover todas as exceções individuais para herdar do Departamento / Perfil"
              >
                <RotateCcw className="w-3 h-3" />
                Restaurar Herança Geral
              </button>
              <span
                className={`px-2.5 py-1 rounded-full text-[11px] font-semibold ${
                  currentSelectedUser.status === 'ativo'
                    ? 'border border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-400'
                    : 'border border-red-300 bg-red-50 text-red-800 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-400'
                }`}
              >
                {currentSelectedUser.status === 'ativo' ? 'Ativo' : 'Inativo'}
              </span>
            </div>
          </div>
        )}

        {/* CONTROLE DEDICADO: ABA VALIDAÇÃO DE AUTENTICIDADE (GESTÃO DOCUMENTAL) */}
        {(() => {
          const autRaw = treeData?.itemsState.find(
            (i) => i.item.id === 'validacao_autenticidade_documental'
          );
          if (!autRaw) return null;
          const autResolved = resolveDraftItemState(autRaw);
          const isAtiva = autResolved.isEffectiveVisible;

          return (
            <div className="p-3.5 rounded-xl border border-cyan-200 bg-cyan-50/50 dark:border-cyan-500/25 dark:bg-slate-900/80 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex items-start sm:items-center gap-3">
                <div className="w-8 h-8 rounded-xl bg-cyan-100 border border-cyan-200 text-cyan-700 dark:bg-cyan-500/15 dark:border-cyan-500/30 dark:text-cyan-400 flex items-center justify-center shrink-0">
                  <Shield className="w-4 h-4" />
                </div>
                <div>
                  <div className="font-semibold text-slate-900 dark:text-white flex items-center gap-2 flex-wrap">
                    <span>Aba: Validação de Autenticidade (Gestão Documental)</span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                        isAtiva
                          ? 'border border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-300'
                          : 'border border-slate-300 bg-slate-200/80 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                      }`}
                    >
                      {isAtiva ? 'Ativada' : 'Desativada (Padrão)'}
                    </span>
                  </div>
                  <p className="text-slate-600 dark:text-slate-400 text-[11px] mt-0.5">
                    Exibe a aba &ldquo;Validação de autenticidade&rdquo; no painel Revisão dos dados. Desativada por padrão para todos os usuários; ative apenas quando necessário.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setItemDraftAction('validacao_autenticidade_documental', 'ALLOW')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                    isAtiva
                      ? 'bg-emerald-600 text-white dark:bg-emerald-500 dark:text-slate-950 shadow-sm'
                      : 'border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:hover:bg-emerald-500/20 dark:text-emerald-300'
                  }`}
                >
                  <Check className="w-3.5 h-3.5" />
                  Ativar
                </button>
                <button
                  type="button"
                  onClick={() => setItemDraftAction('validacao_autenticidade_documental', 'DENY')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                    !isAtiva
                      ? 'bg-red-100 border border-red-300 text-red-800 dark:bg-red-500/25 dark:border-red-500/50 dark:text-red-200'
                      : 'border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 dark:border-red-500/25 dark:bg-red-500/10 dark:hover:bg-red-500/20 dark:text-red-300'
                  }`}
                >
                  <X className="w-3.5 h-3.5" />
                  Desativar
                </button>
              </div>
            </div>
          );
        })()}

        {/* BARRA DE BUSCA DE MENUS */}
        <div className="relative">
          <Search className="w-4 h-4 text-slate-500 dark:text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Buscar menu, submenu ou rota (ex: avaliacoes, mensagens, pessoas)..."
            value={menuSearchTerm}
            onChange={(e) => setMenuSearchTerm(e.target.value)}
            className="w-full bg-white dark:bg-[#131B31] border border-slate-300 dark:border-white/10 pl-10 pr-16 py-2.5 rounded-xl text-sm text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-amber-500 dark:focus:border-amber-400 focus:ring-1 focus:ring-amber-500 dark:focus:ring-amber-400"
          />
          {menuSearchTerm && (
            <button
              onClick={() => setMenuSearchTerm('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
            >
              Limpar
            </button>
          )}
        </div>
      </section>

      {/* FEEDBACK DE SUCESSO OU ERRO */}
      {saveSuccessMsg && (
        <div className="p-4 rounded-xl border border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300 text-sm flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Check className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
            <span>{saveSuccessMsg}</span>
          </div>
          <button
            onClick={() => setSaveSuccessMsg(null)}
            className="text-xs text-emerald-700 hover:text-emerald-900 dark:text-emerald-400/80 dark:hover:text-emerald-300"
          >
            ✕
          </button>
        </div>
      )}

      {saveErrorMsg && (
        <div className="p-4 rounded-xl border border-red-300 bg-red-50 text-red-800 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300 text-sm flex items-center justify-between">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-5 h-5 text-red-600 dark:text-red-400 shrink-0" />
            <span>{saveErrorMsg}</span>
          </div>
          <button
            onClick={() => setSaveErrorMsg(null)}
            className="text-xs text-red-700 hover:text-red-900 dark:text-red-400/80 dark:hover:text-red-300"
          >
            ✕
          </button>
        </div>
      )}

      {/* ÁREA CENTRAL: ÁRVORE EXPANSÍVEL DE MENUS */}
      {loadingTree ? (
        <div className="p-16 rounded-2xl border border-slate-200 bg-white dark:border-white/10 dark:bg-[#0B1020]/90 backdrop-blur-xl flex flex-col items-center justify-center gap-3 text-slate-600 dark:text-slate-400">
          <Loader2 className="w-8 h-8 text-amber-500 dark:text-amber-400 animate-spin" />
          <span className="text-sm font-medium">
            Carregando catálogo de navegação e regras...
          </span>
        </div>
      ) : loadError ? (
        <div className="p-8 rounded-2xl border border-red-300 bg-red-50 text-red-800 dark:border-red-500/30 dark:bg-red-950/20 dark:text-red-300 space-y-3">
          <div className="flex items-center gap-2 font-bold text-red-900 dark:text-red-200">
            <AlertTriangle className="w-5 h-5" />
            Erro ao carregar permissões
          </div>
          <p className="text-sm">{loadError}</p>
          <button
            onClick={fetchTree}
            className="px-4 py-2 bg-red-600 hover:bg-red-500 text-white rounded-xl text-xs font-semibold transition-colors"
          >
            Tentar Novamente
          </button>
        </div>
      ) : filteredGroups.length === 0 ? (
        <div className="p-12 rounded-2xl border border-slate-200 bg-white dark:border-white/10 dark:bg-[#0B1020]/90 text-center text-slate-600 dark:text-slate-400">
          Nenhum menu ou submenu corresponde aos termos da pesquisa.
        </div>
      ) : (
        <div className="space-y-4">
          {filteredGroups.map((group: NavPermissionsGroupView) => {
            const isCollapsed = collapsedGroups[group.id] || false;

            const itemsWithDraft = group.items.map(resolveDraftItemState);
            const activeCount = itemsWithDraft.filter(
              (i) => i.isEffectiveVisible
            ).length;
            const totalCount = itemsWithDraft.length;
            const isPartial = activeCount > 0 && activeCount < totalCount;

            return (
              <div
                key={group.id}
                className="rounded-2xl border border-slate-200 bg-white dark:border-white/10 dark:bg-[#0B1020]/90 backdrop-blur-xl overflow-hidden shadow-sm"
              >
                {/* CABEÇALHO DO GRUPO */}
                <div className="p-4 bg-slate-50 dark:bg-slate-900/80 border-b border-slate-200 dark:border-white/10 flex flex-wrap items-center justify-between gap-3">
                  <div
                    className="flex items-center gap-3 cursor-pointer select-none"
                    onClick={() =>
                      setCollapsedGroups((prev) => ({
                        ...prev,
                        [group.id]: !isCollapsed,
                      }))
                    }
                  >
                    <button
                      type="button"
                      className="text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white transition-colors"
                    >
                      {isCollapsed ? (
                        <ChevronRight className="w-5 h-5" />
                      ) : (
                        <ChevronDown className="w-5 h-5" />
                      )}
                    </button>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-sm tracking-wide text-slate-900 dark:text-white">
                          {group.label}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[11px] font-mono font-bold ${
                            activeCount === totalCount
                              ? 'border border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-400'
                              : activeCount === 0
                              ? 'border border-slate-300 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400'
                              : 'border border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300'
                          }`}
                        >
                          {activeCount}/{totalCount} ativos
                          {isPartial && ' · parcial'}
                        </span>
                      </div>
                      {group.href && (
                        <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                          {group.href}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* AÇÕES EM LOTE DO GRUPO */}
                  <div className="flex items-center gap-2 flex-wrap">
                    {targetType === 'COLABORADOR' || targetType === 'DEPARTAMENTO' ? (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                            handleBatchGroupAction(group.items, 'HERDAR')
                          }
                          className="px-2.5 py-1 text-xs font-semibold rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 dark:border-white/10 dark:bg-white/5 dark:hover:bg-white/10 dark:text-slate-300 transition-colors cursor-pointer"
                          title="Restaurar herança de todos os itens gerenciáveis deste grupo"
                        >
                          Restaurar Herança
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            handleBatchGroupAction(group.items, 'ALLOW')
                          }
                          className="px-2.5 py-1 text-xs font-semibold rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 dark:border-emerald-500/20 dark:bg-emerald-500/10 dark:hover:bg-emerald-500/20 dark:text-emerald-300 transition-colors cursor-pointer"
                        >
                          Ativar Todos
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            handleBatchGroupAction(group.items, 'DENY')
                          }
                          className="px-2.5 py-1 text-xs font-semibold rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 text-red-800 dark:border-red-500/20 dark:bg-red-500/10 dark:hover:bg-red-500/20 dark:text-red-300 transition-colors cursor-pointer"
                        >
                          Desativar Todos
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                            handleBatchGroupAction(group.items, 'ALLOW')
                          }
                          className="px-2.5 py-1 text-xs font-semibold rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 dark:border-emerald-500/20 dark:bg-emerald-500/10 dark:hover:bg-emerald-500/20 dark:text-emerald-300 transition-colors cursor-pointer"
                        >
                          Ativar Todos
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            handleBatchGroupAction(group.items, 'DENY')
                          }
                          className="px-2.5 py-1 text-xs font-semibold rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 text-red-800 dark:border-red-500/20 dark:bg-red-500/10 dark:hover:bg-red-500/20 dark:text-red-300 transition-colors cursor-pointer"
                        >
                          Desativar Todos
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {/* ITENS DO GRUPO */}
                {!isCollapsed && (
                  <div className="divide-y divide-slate-200/80 dark:divide-white/5">
                    {itemsWithDraft.map((itemState) => {
                      const item = itemState.item;
                      const hasPending = draftChanges[item.id] !== undefined;
                      const activeOverrideValue =
                        targetType === 'DEPARTAMENTO'
                          ? itemState.departmentOverride ?? null
                          : itemState.userOverride;

                      return (
                        <div
                          key={item.id}
                          className={`p-4 flex flex-col md:flex-row md:items-center justify-between gap-4 transition-colors ${
                            hasPending
                              ? 'bg-amber-50/70 dark:bg-amber-500/[0.04]'
                              : 'hover:bg-slate-50/80 dark:hover:bg-white/[0.02]'
                          }`}
                        >
                          {/* INFORMAÇÕES DO ITEM */}
                          <div className="space-y-1 max-w-xl">
                            <div className="flex items-center gap-2.5 flex-wrap">
                              <span className="font-semibold text-slate-900 dark:text-white text-sm">
                                {item.label}
                              </span>
                              <span className="text-[11px] font-mono text-slate-600 bg-slate-100 dark:text-slate-400 dark:bg-white/5 px-2 py-0.5 rounded">
                                {item.href}
                              </span>
                              {hasPending && (
                                <span className="text-[10px] font-bold text-amber-800 bg-amber-100 border border-amber-300 dark:text-amber-300 dark:bg-amber-500/20 dark:border-amber-500/30 px-2 py-0.5 rounded-full flex items-center gap-1">
                                  <Sparkles className="w-3 h-3" />
                                  Pendente
                                </span>
                              )}
                            </div>

                            {item.description && (
                              <p className="text-xs text-slate-600 dark:text-slate-400">
                                {item.description}
                              </p>
                            )}

                            {/* NOTA DE ROTA COMPARTILHADA */}
                            {item.sharedWithId && (
                              <div className="flex items-center gap-1.5 text-[11px] text-indigo-700 dark:text-indigo-300/90 pt-0.5">
                                <Link2 className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                                <span>{item.sharedNote}</span>
                              </div>
                            )}

                            {/* MOTIVO DE BLOQUEIO OU OBSERVAÇÃO ESTRUTURAL */}
                            {itemState.isBlockedBySystem ? (
                              <div className="flex items-center gap-1.5 text-[11px] text-red-700 dark:text-red-300/90 pt-0.5">
                                <Lock className="w-3.5 h-3.5 text-red-600 dark:text-red-400" />
                                <span>{itemState.blockedReason}</span>
                              </div>
                            ) : itemState.blockedReason ? (
                              <div className="flex items-center gap-1.5 text-[11px] text-amber-800 dark:text-amber-300/80 pt-0.5">
                                <Info className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                                <span>{itemState.blockedReason}</span>
                              </div>
                            ) : null}
                          </div>

                          {/* CONTROLES E BADGE DE STATUS */}
                          <div className="flex flex-wrap items-center gap-3 shrink-0">
                            {/* BADGE DE STATUS ATUAL */}
                            <div
                              className={`px-3 py-1 rounded-full text-xs font-semibold flex items-center gap-1.5 ${
                                itemState.isBlockedBySystem
                                  ? 'border border-red-300 bg-red-50 text-red-800 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300'
                                  : targetType === 'DEPARTAMENTO' &&
                                      itemState.stateBadge === 'Herdado do perfil'
                                    ? 'border border-indigo-300 bg-indigo-50 text-indigo-800 dark:border-indigo-500/25 dark:bg-indigo-500/10 dark:text-indigo-300'
                                    : itemState.isEffectiveVisible
                                      ? 'border border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-400'
                                      : 'border border-slate-300 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400'
                              }`}
                            >
                              {itemState.isBlockedBySystem ? (
                                <>
                                  <Lock className="w-3 h-3" />
                                  Bloqueado pelo sistema
                                </>
                              ) : (
                                <>
                                  {targetType === 'DEPARTAMENTO' &&
                                  itemState.stateBadge === 'Herdado do perfil' ? (
                                    <Layers className="w-3 h-3 text-indigo-600 dark:text-indigo-400" />
                                  ) : itemState.isEffectiveVisible ? (
                                    <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                                  ) : (
                                    <X className="w-3 h-3 text-slate-500 dark:text-slate-400" />
                                  )}
                                  <span>{itemState.stateBadge}</span>
                                </>
                              )}
                            </div>

                            {/* BOTÕES DE CONTROLE SE NÃO FOR BLOQUEADO PELO SISTEMA */}
                            {!itemState.isBlockedBySystem &&
                              !item.isMasterOnly &&
                              !item.isProtected && (
                                <div className="flex items-center gap-1.5">
                                  {targetType === 'COLABORADOR' ||
                                  targetType === 'DEPARTAMENTO' ? (
                                    <div className="flex items-center p-1 bg-slate-100 dark:bg-[#131B31] rounded-xl border border-slate-200 dark:border-white/10 text-xs gap-0.5">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setItemDraftAction(item.id, 'HERDAR')
                                        }
                                        className={`px-2.5 py-1.5 rounded-lg transition-colors font-medium cursor-pointer ${
                                          activeOverrideValue === null &&
                                          draftChanges[item.id] === undefined
                                            ? 'bg-white text-slate-900 shadow-xs border border-slate-300/80 font-bold dark:bg-white/15 dark:text-white dark:border-transparent'
                                            : draftChanges[item.id] === 'HERDAR'
                                            ? 'bg-amber-500 text-slate-950 font-bold'
                                            : 'text-slate-600 hover:text-slate-900 hover:bg-white/80 dark:text-slate-400 dark:hover:text-white dark:hover:bg-white/5'
                                        }`}
                                      >
                                        Herdar
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setItemDraftAction(item.id, 'ALLOW')
                                        }
                                        className={`px-2.5 py-1.5 rounded-lg transition-colors font-medium cursor-pointer ${
                                          activeOverrideValue === 'ALLOW' &&
                                          draftChanges[item.id] === undefined
                                            ? 'bg-emerald-600 text-white font-bold shadow-xs'
                                            : draftChanges[item.id] === 'ALLOW'
                                            ? 'bg-emerald-500 text-slate-950 font-bold'
                                            : 'text-slate-600 hover:text-emerald-700 hover:bg-white/80 dark:text-slate-400 dark:hover:text-emerald-300 dark:hover:bg-white/5'
                                        }`}
                                      >
                                        Ativar
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setItemDraftAction(item.id, 'DENY')
                                        }
                                        className={`px-2.5 py-1.5 rounded-lg transition-colors font-medium cursor-pointer ${
                                          activeOverrideValue === 'DENY' &&
                                          draftChanges[item.id] === undefined
                                            ? 'bg-red-600 text-white font-bold shadow-xs'
                                            : draftChanges[item.id] === 'DENY'
                                            ? 'bg-red-500 text-white dark:text-slate-950 font-bold'
                                            : 'text-slate-600 hover:text-red-700 hover:bg-white/80 dark:text-slate-400 dark:hover:text-red-300 dark:hover:bg-white/5'
                                        }`}
                                      >
                                        Desativar
                                      </button>
                                    </div>
                                  ) : (
                                    <div className="flex items-center p-1 bg-slate-100 dark:bg-[#131B31] rounded-xl border border-slate-200 dark:border-white/10 text-xs gap-0.5">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setItemDraftAction(item.id, 'ALLOW')
                                        }
                                        className={`px-3 py-1.5 rounded-lg transition-colors font-medium cursor-pointer ${
                                          itemState.isEffectiveVisible &&
                                          draftChanges[item.id] === undefined
                                            ? 'bg-emerald-600 text-white font-bold shadow-xs'
                                            : draftChanges[item.id] === 'ALLOW'
                                            ? 'bg-emerald-500 text-slate-950 font-bold'
                                            : 'text-slate-600 hover:text-emerald-700 hover:bg-white/80 dark:text-slate-400 dark:hover:text-emerald-300 dark:hover:bg-white/5'
                                        }`}
                                      >
                                        Ativado
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setItemDraftAction(item.id, 'DENY')
                                        }
                                        className={`px-3 py-1.5 rounded-lg transition-colors font-medium cursor-pointer ${
                                          !itemState.isEffectiveVisible &&
                                          draftChanges[item.id] === undefined
                                            ? 'bg-red-600 text-white font-bold shadow-xs'
                                            : draftChanges[item.id] === 'DENY'
                                            ? 'bg-red-500 text-white dark:text-slate-950 font-bold'
                                            : 'text-slate-600 hover:text-red-700 hover:bg-white/80 dark:text-slate-400 dark:hover:text-red-300 dark:hover:bg-white/5'
                                        }`}
                                      >
                                        Desativado
                                      </button>
                                    </div>
                                  )}
                                </div>
                              )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* BARRA FIXA DE AÇÃO INFERIOR QUANDO HOUVER ALTERAÇÕES PENDENTES */}
      {hasUnsavedChanges && (
        <div className="fixed bottom-4 left-4 right-4 md:left-auto md:right-8 md:max-w-xl z-50">
          <div className="p-4 rounded-2xl border border-amber-300 bg-white/95 dark:border-amber-500/30 dark:bg-[#0B1020]/95 backdrop-blur-xl shadow-2xl flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-2.5">
              <span className="w-3 h-3 rounded-full bg-amber-500 dark:bg-amber-400 animate-pulse" />
              <div className="text-xs">
                <span className="font-bold text-slate-900 dark:text-white block">
                  {Object.keys(draftChanges).length} alterações pendentes
                </span>
                <span className="text-slate-600 dark:text-slate-400">
                  Salve para aplicar ou cancele para descartar o rascunho.
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCancelDraft}
                disabled={saving}
                className="px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700 dark:border-white/10 dark:bg-white/5 dark:hover:bg-white/10 dark:text-slate-300 transition-colors cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => handleSave(false)}
                disabled={saving}
                className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold transition-all shadow-md shadow-amber-500/20 flex items-center gap-2 cursor-pointer"
              >
                {saving ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Salvando...
                  </>
                ) : (
                  <>
                    <Check className="w-4 h-4" />
                    Salvar permissões
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* DIÁLOGO MODAL DE CONFIRMAÇÃO AO TROCAR ALVO COM PENDÊNCIAS */}
      {pendingTargetSwitch && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 dark:bg-slate-950/80 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-amber-300 bg-white dark:border-amber-500/30 dark:bg-[#0B1020] p-6 shadow-2xl space-y-4">
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-xl bg-amber-100 border border-amber-300 text-amber-700 dark:bg-amber-500/10 dark:border-amber-500/20 dark:text-amber-400">
                <AlertTriangle className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-slate-900 dark:text-white">Alterações não salvas</h3>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  Você possui {Object.keys(draftChanges).length} modificações pendentes no rascunho atual.
                </p>
              </div>
            </div>

            <p className="text-sm text-slate-700 dark:text-slate-300">
              Deseja salvar as permissões antes de alternar o alvo ou prefere descartar as alterações?
            </p>

            <div className="flex flex-col sm:flex-row items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPendingTargetSwitch(null)}
                className="w-full sm:w-auto px-4 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700 dark:border-white/10 dark:bg-white/5 dark:hover:bg-white/10 dark:text-slate-300 transition-colors cursor-pointer"
              >
                Permanecer
              </button>
              <button
                type="button"
                onClick={() => applyPendingSwitch()}
                className="w-full sm:w-auto px-4 py-2.5 rounded-xl border border-red-300 bg-red-50 hover:bg-red-100 text-xs font-semibold text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:hover:bg-red-500/20 dark:text-red-300 transition-colors cursor-pointer"
              >
                Descartar
              </button>
              <button
                type="button"
                onClick={() => handleSave(true)}
                disabled={saving}
                className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold transition-all flex items-center justify-center gap-2 shadow-md shadow-amber-500/20 cursor-pointer"
              >
                {saving ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Salvando...
                  </>
                ) : (
                  <>
                    <Check className="w-4 h-4" />
                    Salvar e Prosseguir
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
