/**
 * Catálogo tipado (registry) de ferramentas plugáveis dos temas do Aprenda Mais (SPEC §3.1).
 */

export type FerramentaKey = 'SIMULADOR_FISCAL_7RI';

export interface FerramentaMeta {
  key: FerramentaKey;
  titulo: string;
  descricao: string;
  abaRotulo: string;
}

export const FERRAMENTAS_REGISTRY: Record<FerramentaKey, FerramentaMeta> = {
  SIMULADOR_FISCAL_7RI: {
    key: 'SIMULADOR_FISCAL_7RI',
    titulo: 'Simulador Fiscal 7º RI (Jan/2027)',
    descricao:
      'Calcula segregação da Tabela Paulista (Lei SP 11.331/02), bases comparativas, regra da 3ª casa decimal e provisão/apuração sem split em jan/2027.',
    abaRotulo: 'Simulador 7º RI (Jan/2027)',
  },
};

export function isValidFerramentaKey(value: string): value is FerramentaKey {
  return Object.prototype.hasOwnProperty.call(FERRAMENTAS_REGISTRY, value);
}

export function getRegisteredFerramentas(keys: string[]): FerramentaMeta[] {
  return keys.filter(isValidFerramentaKey).map((k) => FERRAMENTAS_REGISTRY[k]);
}
