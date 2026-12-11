/**
 * Aprenda Mais — matriz de permissões por papel (SPEC §3.4 e §3.5).
 *
 * Negar por padrão: qualquer papel fora das listas abaixo (inclusive VISITANTE)
 * não tem acesso. Este arquivo é puro (sem I/O) para ser usado no servidor,
 * no cliente e nos testes.
 */
import { isAprendaMaisEnabledForRole } from './feature-flags';

type Env = Record<string, string | undefined>;

/** Ler o hub e os temas publicados do próprio departamento (ou "TODOS") e dar ciência. */
export const APRENDA_MAIS_READ_ROLES = [
  'MASTER',
  'ADMIN',
  'SUBSTITUTO',
  'RH',
  'USER',
  'COLABORADOR',
  'FINANCEIRO',
] as const;

/** Ler temas publicados de qualquer departamento. */
export const APRENDA_MAIS_CROSS_DEPARTMENT_ROLES = ['MASTER', 'ADMIN', 'SUBSTITUTO'] as const;

/** Criar/editar temas, módulos e FAQ (SUBSTITUTO só leva até EM_REVISAO). */
export const APRENDA_MAIS_CURATOR_ROLES = ['MASTER', 'ADMIN', 'SUBSTITUTO'] as const;

/** Aprovar revisão (segunda pessoa), publicar e arquivar. */
export const APRENDA_MAIS_PUBLISHER_ROLES = ['MASTER', 'ADMIN'] as const;

/** Painel de ciência (SUBSTITUTO restrito ao próprio departamento). */
export const APRENDA_MAIS_CIENCIA_PANEL_ROLES = ['MASTER', 'ADMIN', 'SUBSTITUTO'] as const;

/** Radar Normativo global: cadastrar, validar e sincronizar normas. */
export const APRENDA_MAIS_RADAR_WRITE_ROLES = ['MASTER'] as const;

function normalizeRole(role: string | null | undefined): string {
  return String(role ?? '')
    .trim()
    .toUpperCase();
}

function hasRole(list: readonly string[], role: string | null | undefined): boolean {
  return list.includes(normalizeRole(role));
}

export function canReadAprendaMais(role: string | null | undefined, env: Env = process.env): boolean {
  return isAprendaMaisEnabledForRole(role, env) && hasRole(APRENDA_MAIS_READ_ROLES, role);
}

export function canReadAllDepartments(role: string | null | undefined, env: Env = process.env): boolean {
  return canReadAprendaMais(role, env) && hasRole(APRENDA_MAIS_CROSS_DEPARTMENT_ROLES, role);
}

export function canCurateAprendaMais(role: string | null | undefined, env: Env = process.env): boolean {
  return canReadAprendaMais(role, env) && hasRole(APRENDA_MAIS_CURATOR_ROLES, role);
}

export function canPublishAprendaMais(role: string | null | undefined, env: Env = process.env): boolean {
  return canReadAprendaMais(role, env) && hasRole(APRENDA_MAIS_PUBLISHER_ROLES, role);
}

export function canViewCienciaPanel(role: string | null | undefined, env: Env = process.env): boolean {
  return canReadAprendaMais(role, env) && hasRole(APRENDA_MAIS_CIENCIA_PANEL_ROLES, role);
}

export function canWriteRadar(role: string | null | undefined, env: Env = process.env): boolean {
  return canReadAprendaMais(role, env) && hasRole(APRENDA_MAIS_RADAR_WRITE_ROLES, role);
}
