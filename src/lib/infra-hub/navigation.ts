export type InfraHubTabId = 'briefing' | 'operacoes' | 'srvsql' | 'memorial';

export interface InfraHubTabItem {
  id: InfraHubTabId;
  label: string;
  href: string;
  isMasterOnly?: boolean;
}

const ALL_INFRA_HUB_TABS: readonly (InfraHubTabItem & {
  itemId: string;
  legacyRoles: readonly string[];
})[] = [
  {
    id: 'briefing',
    label: 'Briefing Matinal',
    href: '/sistema/briefing-matinal',
    itemId: 'briefing_matinal',
    legacyRoles: ['MASTER', 'ADMIN', 'SUBSTITUTO', 'VISITANTE'],
  },
  {
    id: 'operacoes',
    label: 'Agora (Operações)',
    href: '/sistema/operacoes',
    itemId: 'central_operacoes',
    legacyRoles: ['MASTER', 'ADMIN'],
  },
  {
    id: 'srvsql',
    label: 'Performance SRVSQL',
    href: '/sistema/performance-srvsql',
    itemId: 'performance_srvsql',
    legacyRoles: ['MASTER', 'ADMIN', 'SUBSTITUTO', 'VISITANTE'],
  },
  {
    id: 'memorial',
    label: 'Memorial dos Servidores',
    href: '/master/memorial-infraestrutura',
    itemId: 'memorial_infraestrutura_7ri',
    legacyRoles: ['MASTER'],
    isMasterOnly: true,
  },
];

export function getVisibleInfraHubTabs(params: {
  role: string | null | undefined;
  allowedItemIds: string[];
  enabled: boolean;
}): InfraHubTabItem[] {
  const roleUpper = String(params.role || 'USER').toUpperCase();
  const allowedSet = new Set(params.allowedItemIds);

  return ALL_INFRA_HUB_TABS.filter((tab) => {
    if (tab.isMasterOnly) {
      return roleUpper === 'MASTER';
    }
    if (roleUpper === 'MASTER') {
      return true;
    }
    if (!tab.legacyRoles.includes(roleUpper)) {
      return false;
    }
    if (!params.enabled) {
      return true;
    }
    return allowedSet.has(tab.itemId);
  }).map(({ id, label, href, isMasterOnly }) => ({
    id,
    label,
    href,
    ...(isMasterOnly ? { isMasterOnly } : {}),
  }));
}

export function resolveInfraHubTargetHref(params: {
  requestedTab?: string | null;
  role: string | null | undefined;
  allowedItemIds: string[];
  enabled: boolean;
}): string | null {
  const tabs = getVisibleInfraHubTabs(params);
  if (tabs.length === 0) return null;

  const raw = String(params.requestedTab || '').trim().toLowerCase();
  let mappedId: InfraHubTabId | null = null;
  let preserveAlertsQuery = false;

  if (raw === 'briefing' || raw === 'briefing-matinal') {
    mappedId = 'briefing';
  } else if (raw === 'operacoes' || raw === 'agora') {
    mappedId = 'operacoes';
  } else if (raw === 'alerts' || raw === 'alertas') {
    mappedId = 'operacoes';
    preserveAlertsQuery = true;
  } else if (raw === 'srvsql' || raw === 'sql' || raw === 'performance') {
    mappedId = 'srvsql';
  } else if (raw === 'memorial') {
    mappedId = 'memorial';
  }

  if (mappedId) {
    const matched = tabs.find((t) => t.id === mappedId);
    if (matched) {
      return preserveAlertsQuery ? `${matched.href}?tab=alerts` : matched.href;
    }
  }

  return tabs[0].href;
}
