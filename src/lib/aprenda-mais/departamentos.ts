/**
 * Resolução de departamentos do Aprenda Mais (SPEC §3.2).
 *
 * `public.fiorix_departamentos` não é model do Prisma: lê-se com `$queryRaw`
 * parametrizado sempre filtrando `tenant_id`. `User.departamento` guarda o NOME.
 */
import { prisma } from '@/lib/prisma';

export interface DepartamentoRecord {
  id: string;
  nome: string;
  sigla: string | null;
  cor: string;
  ativo: boolean;
  ordem: number;
}

export function normalizeDepartmentName(value: string | null | undefined): string {
  return String(value ?? '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ');
}

export async function listActiveDepartamentosForTenant(
  tenantId: string
): Promise<DepartamentoRecord[]> {
  try {
    const rows = await prisma.$queryRaw<
      Array<{
        id: string;
        nome: string;
        sigla: string | null;
        cor: string | null;
        ativo: boolean | null;
        ordem: number | null;
      }>
    >`
      SELECT id::text AS id, nome, sigla, cor, ativo, ordem
      FROM public.fiorix_departamentos
      WHERE tenant_id = ${tenantId} AND COALESCE(ativo, true) = true
      ORDER BY COALESCE(ordem, 0) ASC, LOWER(nome) ASC
    `;
    return rows.map((r) => ({
      id: r.id,
      nome: r.nome,
      sigla: r.sigla,
      cor: r.cor || '#6366f1',
      ativo: r.ativo ?? true,
      ordem: Number(r.ordem || 0),
    }));
  } catch {
    return [];
  }
}

export function matchUserDepartamento(
  userDepartamento: string | null | undefined,
  activeDepartamentos: DepartamentoRecord[]
): DepartamentoRecord | null {
  const norm = normalizeDepartmentName(userDepartamento);
  if (!norm) return null;
  return activeDepartamentos.find((d) => normalizeDepartmentName(d.nome) === norm) ?? null;
}

/**
 * Valida na gravação do tema que todos os UUIDs informados existem e estão ativos no tenant.
 * Lista vazia representa "TODOS".
 */
export async function validateDepartamentoIdsForTenant(
  tenantId: string,
  departamentoIds: string[]
): Promise<{ valid: boolean; invalidIds: string[]; resolved: DepartamentoRecord[] }> {
  if (departamentoIds.length === 0) {
    return { valid: true, invalidIds: [], resolved: [] };
  }
  const active = await listActiveDepartamentosForTenant(tenantId);
  const byId = new Map(active.map((d) => [d.id, d]));
  const invalidIds: string[] = [];
  const resolved: DepartamentoRecord[] = [];
  const seen = new Set<string>();

  for (const id of departamentoIds) {
    if (seen.has(id)) continue;
    seen.add(id);
    const found = byId.get(id);
    if (!found) {
      invalidIds.push(id);
    } else {
      resolved.push(found);
    }
  }

  return { valid: invalidIds.length === 0, invalidIds, resolved };
}

/**
 * Verifica se um usuário sem acesso cross-department pode visualizar um tema por departamento.
 * Usuário sem departamento ou cujo nome não casa vê exclusivamente temas "TODOS" (lista vazia).
 */
export function canReadTemaByDepartment(params: {
  temaDepartamentoIds: string[];
  userDepartamentoId: string | null;
  canCrossDepartments: boolean;
}): boolean {
  if (params.canCrossDepartments) return true;
  if (params.temaDepartamentoIds.length === 0) return true; // TODOS
  if (!params.userDepartamentoId) return false;
  return params.temaDepartamentoIds.includes(params.userDepartamentoId);
}

export function resolveDepartamentoNames(
  temaDepartamentoIds: string[],
  activeDepartamentos: DepartamentoRecord[]
): string[] {
  if (temaDepartamentoIds.length === 0) return ['Todos os departamentos'];
  const byId = new Map(activeDepartamentos.map((d) => [d.id, d.nome]));
  return temaDepartamentoIds.map((id) => byId.get(id) ?? 'Departamento inativo');
}
