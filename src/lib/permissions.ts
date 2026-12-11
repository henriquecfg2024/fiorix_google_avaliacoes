/**
 * Centralized RBAC & Permissions Engine for FIORIX
 * Supported Roles: MASTER, ADMIN, SUBSTITUTO, USER, RH, COLABORADOR, VISITANTE, FINANCEIRO
 */

export type AppRole =
  | 'MASTER'
  | 'ADMIN'
  | 'SUBSTITUTO'
  | 'VISITANTE'
  | 'USER'
  | 'RH'
  | 'COLABORADOR'
  | 'FINANCEIRO';

/** Papéis que ADMIN/MASTER podem atribuir na gestão de usuários (MASTER nunca é atribuível). */
export type AssignableRole = Exclude<AppRole, 'MASTER'>;

export const ASSIGNABLE_ROLES: readonly AssignableRole[] = [
  'COLABORADOR',
  'USER',
  'RH',
  'SUBSTITUTO',
  'VISITANTE',
  'ADMIN',
  'FINANCEIRO',
];

export function isAssignableRole(value: unknown): value is AssignableRole {
  return typeof value === 'string' && (ASSIGNABLE_ROLES as readonly string[]).includes(value);
}

export interface UserLike {
  role?: string | null;
  tenantId?: string | null;
  id?: string | null;
}

export const ROLE_LABELS: Record<AppRole, string> = {
  MASTER: 'Master',
  ADMIN: 'Administrador',
  SUBSTITUTO: 'Substituto',
  VISITANTE: 'Visitante',
  RH: 'RH',
  USER: 'Usuário',
  COLABORADOR: 'Colaborador',
  FINANCEIRO: 'Financeiro',
};

export const ROLE_DESCRIPTIONS: Record<AppRole, string> = {
  COLABORADOR: 'Acesso somente a Comunicados, Férias e Holerites pessoais.',
  USER: 'Acesso operacional padrão do FIORIX.',
  RH: 'Gerenciamento de Comunicados, Férias e Holerites.',
  SUBSTITUTO: 'Governança de ITs, supervisão operacional e gestão de comunicados.',
  VISITANTE: 'Perfil externo/teste controlado em Gerenciar Permissões.',
  ADMIN: 'Acesso administrativo da organização.',
  MASTER: 'Acesso irrestrito ao sistema.',
  FINANCEIRO: 'Departamento Financeiro: Aprenda Mais (temas e ferramentas fiscais) e Meu Espaço.',
};

/**
 * Returns the canonical landing/home route by role
 */
export function getHomeRouteForRole(userOrRole?: UserLike | string | null): string {
  const role = typeof userOrRole === 'string' ? userOrRole : userOrRole?.role;
  switch (role) {
    case 'COLABORADOR':
      return '/minha-it';
    case 'RH':
      return '/sistema/pessoas';
    case 'SUBSTITUTO':
      return '/administracao/its';
    case 'FINANCEIRO':
      return '/aprenda-mais';
    case 'VISITANTE':
    case 'USER':
    case 'ADMIN':
    case 'MASTER':
      return '/dashboard';
    default:
      return '/dashboard';
  }
}

/**
 * Checks if the user is MASTER
 */
export function isMaster(userOrRole?: UserLike | string | null): boolean {
  const role = typeof userOrRole === 'string' ? userOrRole : userOrRole?.role;
  return role === 'MASTER';
}

/**
 * Checks if the user is ADMIN or MASTER
 */
export function isAdmin(userOrRole?: UserLike | string | null): boolean {
  const role = typeof userOrRole === 'string' ? userOrRole : userOrRole?.role;
  return role === 'ADMIN' || role === 'MASTER';
}

/**
 * Checks if the user can manage People (Comunicados, Férias, Holerites da organização)
 * Allowed: RH, ADMIN, MASTER
 */
export function canManagePeople(userOrRole?: UserLike | string | null): boolean {
  const role = typeof userOrRole === 'string' ? userOrRole : userOrRole?.role;
  return role === 'RH' || role === 'ADMIN' || role === 'MASTER';
}

/**
 * Checks if the user can manage Communications
 * Allowed: RH, ADMIN, MASTER, SUBSTITUTO
 */
export function canManageComunicados(userOrRole?: UserLike | string | null): boolean {
  const role = typeof userOrRole === 'string' ? userOrRole : userOrRole?.role;
  return role === 'RH' || role === 'ADMIN' || role === 'MASTER' || role === 'SUBSTITUTO' || role === 'VISITANTE';
}

/**
 * Checks if the user can manage Users in Settings
 * Allowed: ADMIN, MASTER
 */
export function canManageUsers(userOrRole?: UserLike | string | null): boolean {
  return isAdmin(userOrRole);
}

/**
 * Checks if the user can access global settings
 * Allowed: ADMIN, MASTER
 */
export function canAccessSettings(userOrRole?: UserLike | string | null): boolean {
  return isAdmin(userOrRole);
}

/**
 * Checks if the user can access Operational BI modules
 * Allowed: USER, ADMIN, MASTER (COLABORADOR and RH are restricted to Pessoas)
 */
export function canAccessBi(userOrRole?: UserLike | string | null): boolean {
  const role = typeof userOrRole === 'string' ? userOrRole : userOrRole?.role;
  return role === 'USER' || role === 'ADMIN' || role === 'MASTER' || role === 'SUBSTITUTO' || role === 'VISITANTE';
}

/**
 * Checks if the user can access Management modules (Avaliações, Estatísticas, Relatórios)
 * Allowed: USER, ADMIN, MASTER
 */
export function canAccessGestao(userOrRole?: UserLike | string | null): boolean {
  const role = typeof userOrRole === 'string' ? userOrRole : userOrRole?.role;
  return role === 'USER' || role === 'ADMIN' || role === 'MASTER' || role === 'SUBSTITUTO' || role === 'VISITANTE';
}

/**
 * Comprehensive permission matrix verification
 */
export function canAccess(userOrRole: UserLike | string | null, resource: string): boolean {
  const role = typeof userOrRole === 'string' ? userOrRole : userOrRole?.role;
  if (!role) return false;
  if (role === 'MASTER') return true;

  switch (resource) {
    case 'people.read_self':
    case 'people.communications.read':
    case 'people.communications.ack':
    case 'people.payroll.read_self':
    case 'people.vacations.read_self':
      return true;

    case 'people.communications.manage':
      return role === 'RH' || role === 'ADMIN' || role === 'MASTER' || role === 'SUBSTITUTO';

    case 'people.payroll.manage':
    case 'people.vacations.manage':
    case 'people.audit.read':
      return role === 'RH' || role === 'ADMIN' || role === 'MASTER';

    case 'users.manage':
    case 'organization.manage':
    case 'system.settings':
      return role === 'ADMIN' || role === 'MASTER';

    case 'bi.read':
    case 'reviews.read':
    case 'reports.read':
      return role === 'USER' || role === 'ADMIN' || role === 'MASTER';

    default:
      return false;
  }
}
