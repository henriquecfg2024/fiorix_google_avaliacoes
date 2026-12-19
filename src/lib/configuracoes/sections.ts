export type ConfigSectionId =
  | 'todas'
  | 'organizacao'
  | 'acesso'
  | 'integracoes'
  | 'acervo';

export type ConfigConcreteSectionId = Exclude<ConfigSectionId, 'todas'>;

export interface ConfigSectionMeta {
  id: ConfigConcreteSectionId;
  label: string;
  shortLabel: string;
  description: string;
}

export const CONFIG_SECTIONS_META: Readonly<
  Record<ConfigConcreteSectionId, ConfigSectionMeta>
> = {
  organizacao: {
    id: 'organizacao',
    label: '1. Organização',
    shortLabel: 'Organização',
    description: 'Parâmetros, departamentos, colaboradores e cartórios clientes',
  },
  acesso: {
    id: 'acesso',
    label: '2. Acesso & Segurança',
    shortLabel: 'Acesso & Segurança',
    description: 'Usuários, permissões RBAC, 2FA e alteração de senha',
  },
  integracoes: {
    id: 'integracoes',
    label: '3. Integrações & Alertas',
    shortLabel: 'Integrações & Alertas',
    description: 'Google Meu Negócio, alertas do Connector e infraestrutura',
  },
  acervo: {
    id: 'acervo',
    label: '4. Acervo & Cartório Virtual',
    shortLabel: 'Acervo & CV',
    description: 'Governança técnica do Cartório Virtual e sessões do acervo',
  },
};

export const VALID_CONFIG_SECTIONS = new Set<ConfigSectionId>([
  'todas',
  'organizacao',
  'acesso',
  'integracoes',
  'acervo',
]);

export function parseConfigSection(
  raw: string | string[] | undefined
): ConfigSectionId {
  const first = Array.isArray(raw) ? raw[0] : raw;
  const norm = String(first || '').trim().toLowerCase() as ConfigSectionId;
  return VALID_CONFIG_SECTIONS.has(norm) ? norm : 'todas';
}

export function getVisibleConfigSectionIds(params: {
  role: string | null | undefined;
  canOperacoes?: boolean;
  canInfra?: boolean;
}): ConfigConcreteSectionId[] {
  const roleUpper = String(params.role || 'USER').toUpperCase();
  if (roleUpper === 'USER') {
    return ['acesso'];
  }
  if (roleUpper === 'MASTER' || roleUpper === 'ADMIN') {
    return ['organizacao', 'acesso', 'integracoes', 'acervo'];
  }
  return ['organizacao', 'acesso', 'integracoes'];
}
