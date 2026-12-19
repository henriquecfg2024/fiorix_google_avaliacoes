export {
  CAUSAS_CONFIG,
  CATEGORIAS_OFICIAIS_SET,
  classificarCausa,
  type CausaConfigItem,
} from '@/lib/qualidade/classificarCausa';

export interface FamiliaRetornoOficial {
  key: 'RECEPCAO' | 'REAL' | 'PESSOAL';
  codigo: 292 | 293 | 294;
  label: string;
  shortLabel: string;
}

export const FAMILIAS_RETORNO_OFICIAIS: Record<
  'RECEPCAO' | 'REAL' | 'PESSOAL',
  FamiliaRetornoOficial
> = {
  RECEPCAO: {
    key: 'RECEPCAO',
    codigo: 292,
    label: 'Tela Recepção',
    shortLabel: 'Recepção',
  },
  REAL: {
    key: 'REAL',
    codigo: 293,
    label: 'Indicador Real',
    shortLabel: 'Real',
  },
  PESSOAL: {
    key: 'PESSOAL',
    codigo: 294,
    label: 'Indicador Pessoal',
    shortLabel: 'Pessoal',
  },
};

export const FAMILIAS_RETORNO_LIST: readonly FamiliaRetornoOficial[] = [
  FAMILIAS_RETORNO_OFICIAIS.RECEPCAO,
  FAMILIAS_RETORNO_OFICIAIS.REAL,
  FAMILIAS_RETORNO_OFICIAIS.PESSOAL,
];

export function formatFamiliaRetornoLabel(
  raw: string | number | null | undefined
): string {
  if (raw === null || raw === undefined) return 'Não classificado';
  if (raw === 292 || raw === '292') return FAMILIAS_RETORNO_OFICIAIS.RECEPCAO.label;
  if (raw === 293 || raw === '293') return FAMILIAS_RETORNO_OFICIAIS.REAL.label;
  if (raw === 294 || raw === '294') return FAMILIAS_RETORNO_OFICIAIS.PESSOAL.label;

  const norm = String(raw)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toUpperCase();

  if (!norm) return 'Não classificado';
  if (norm === 'RECEPCAO' || norm === 'TELA RECEPCAO' || norm === 'TELA DE RECEPCAO') {
    return FAMILIAS_RETORNO_OFICIAIS.RECEPCAO.label;
  }
  if (norm === 'REAL' || norm === 'INDICADOR REAL') {
    return FAMILIAS_RETORNO_OFICIAIS.REAL.label;
  }
  if (norm === 'PESSOAL' || norm === 'INDICADOR PESSOAL') {
    return FAMILIAS_RETORNO_OFICIAIS.PESSOAL.label;
  }

  return String(raw).trim();
}
