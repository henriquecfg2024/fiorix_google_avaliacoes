/**
 * Motor tributário puro do 7º RI (SPEC §8.2 + Adendo Comunicado ANOREG/SP 11/12/2026).
 *
 * Zero I/O. Todos os valores monetários internos e retornados são em centavos (`bigint`).
 */
import {
  MAX_MONEY_CENTS,
  parseMoneyInputToCents,
  parsePercentInputToPpm,
} from '@/lib/aprenda-mais/schemas';

export const PPM_BASE = 1_000_000n;

export type TributoKey = 'CBS' | 'IBS_UF' | 'IBS_MUN' | 'ISS';

/** Padrão oficial 2027 do Comunicado ANOREG/SP 11/12/2026 (Lei SP 11.331/02 art. 6º § 1º) ou HALF_UP clássico. */
export type RoundingMode = 'LEI_SP_11331_3A_CASA' | 'ROUND_HALF_UP';

/** Três cenários de base de cálculo (padrão comunicado: TABELA_SP_EXCETO_MUNICIPIO). */
export type BaseCenario = 'TABELA_SP_EXCETO_MUNICIPIO' | 'LIQUIDA' | 'BRUTA';

export type CobrancaModo = 'POR_FORA' | 'ABSORVIDO';
export type CreditoModo = 'COMPRAS' | 'APROPRIADO';

export interface TaxRateRow {
  tributo: TributoKey | string;
  aliquotaPpm: number;
  vigenciaInicio: Date;
  vigenciaFim?: Date | null;
  splitObrigatorio: boolean;
}

export interface CompetenciaRates {
  cbsPpm: number;
  ibsUfPpm: number;
  ibsMunPpm: number;
  splitObrigatorio: boolean;
}

export interface TaxBreakdown {
  cbs: bigint;
  ibsUf: bigint;
  ibsMun: bigint;
  ibs: bigint;
  total: bigint;
}

export interface ColunasTabelaSP2027 {
  registrador: bigint;
  estado: bigint;
  sefaz: bigint;
  tribunalJustica: bigint;
  ministerioPublico: bigint;
  fundoRegCivil: bigint;
  santaCasa: bigint;
  municipio: bigint;
}

export interface SimulationInput {
  totalCents: bigint;
  oficialCents: bigint;
  municipioCents?: bigint;
  base: BaseCenario;
  cobranca: CobrancaModo;
  creditoModo: CreditoModo;
  creditoValorCents: bigint;
  rates: CompetenciaRates;
  roundingMode?: RoundingMode;
}

export interface SimulationResult {
  totalCents: bigint;
  oficialCents: bigint;
  municipioCents: bigint;
  baseTabelaSpExcetoMunicipioCents: bigint;
  repassesCents: bigint;
  baseTributavelCents: bigint;
  taxes: TaxBreakdown;
  usuarioPagaCents: bigint;
  caixaOficialCents: bigint;
  tributoSobreRepassesCents: bigint;
  protecaoSegregacaoCents: bigint;
  splitObrigatorio: boolean;
  splitRetidoCents: bigint;
  recolherApuracaoCents: bigint;
  credCbsCents: bigint;
  credIbsCents: bigint;
  credTotalCents: bigint;
  credIsEstimativa: boolean;
  saldoApuracaoCents: bigint;
  roundingMode: RoundingMode;
  baseCenario: BaseCenario;
  cobranca: CobrancaModo;
  rates: CompetenciaRates;
}

/**
 * Arredondamento racional exato `num / denom` em centavos:
 * - LEI_SP_11331_3A_CASA: 3ª casa decimal em reais `0..5` arredonda para menos, `6..9` para mais;
 * - ROUND_HALF_UP: metade (0,5 centavo) ou mais arredonda para cima.
 */
export function roundDivisionToCents(
  num: bigint,
  denom: bigint,
  mode: RoundingMode
): bigint {
  const quotient = num / denom;
  const remainder = num % denom;
  if (mode === 'LEI_SP_11331_3A_CASA') {
    const thirdDecimalDigit = (remainder * 10n) / denom;
    return thirdDecimalDigit >= 6n ? quotient + 1n : quotient;
  }
  return remainder * 2n >= denom ? quotient + 1n : quotient;
}

/**
 * Helper para arredondar valores expressos com 5 casas decimais em reais
 * (ex.: R$ 2,34556 = 234_556n micro-reais escala 10^-5 → 234n centavos),
 * reproduzindo literalmente os exemplos do Comunicado ANOREG/SP de 11/12/2026.
 */
export function roundLeiSp11331FromScale5(valueIn10e5Reais: bigint): bigint {
  return roundDivisionToCents(valueIn10e5Reais, 1_000n, 'LEI_SP_11331_3A_CASA');
}

export function mulPpmRound(
  cents: bigint,
  ppm: number,
  mode: RoundingMode = 'LEI_SP_11331_3A_CASA'
): bigint {
  return roundDivisionToCents(cents * BigInt(ppm), PPM_BASE, mode);
}

export function calcTaxes(
  baseCents: bigint,
  rates: CompetenciaRates,
  mode: RoundingMode = 'LEI_SP_11331_3A_CASA'
): TaxBreakdown {
  const cbs = mulPpmRound(baseCents, rates.cbsPpm, mode);
  const ibsUf = mulPpmRound(baseCents, rates.ibsUfPpm, mode);
  const ibsMun = mulPpmRound(baseCents, rates.ibsMunPpm, mode);
  const ibs = ibsUf + ibsMun;
  return {
    cbs,
    ibsUf,
    ibsMun,
    ibs,
    total: cbs + ibs,
  };
}

/**
 * Resolve as alíquotas vigentes (CBS, IBS_UF, IBS_MUN) na tabela de vigências para a competência.
 * Lança erro explícito se qualquer um dos 3 tributos estiver sem vigência ativa.
 */
export function resolveRatesForCompetencia(
  rows: TaxRateRow[],
  competenciaDate: Date
): CompetenciaRates {
  const targetMs = competenciaDate.getTime();
  const active = rows.filter((r) => {
    const startMs = r.vigenciaInicio.getTime();
    const endMs = r.vigenciaFim ? r.vigenciaFim.getTime() : Number.POSITIVE_INFINITY;
    return targetMs >= startMs && targetMs <= endMs;
  });

  const cbs = active.find((r) => r.tributo === 'CBS');
  const ibsUf = active.find((r) => r.tributo === 'IBS_UF');
  const ibsMun = active.find((r) => r.tributo === 'IBS_MUN');

  if (!cbs || !ibsUf || !ibsMun) {
    throw new Error(
      `Alíquotas de IBS/CBS não encontradas para a competência ${competenciaDate.toISOString().slice(0, 10)}.`
    );
  }

  return {
    cbsPpm: cbs.aliquotaPpm,
    ibsUfPpm: ibsUf.aliquotaPpm,
    ibsMunPpm: ibsMun.aliquotaPpm,
    splitObrigatorio: Boolean(cbs.splitObrigatorio || ibsUf.splitObrigatorio || ibsMun.splitObrigatorio),
  };
}

/**
 * Calcula base tributável e tributos de uma parcela nos modos POR_FORA e ABSORVIDO.
 * No modo ABSORVIDO:
 *   1. base0 = arred(parcela ÷ (1 + soma das alíquotas))
 *   2. tributos = calcTaxes(base0)
 *   3. base = parcela - tributos.total  (garante fechamento exato: base + tributos = parcela)
 */
export function taxScenario(
  parcelaCents: bigint,
  cobranca: CobrancaModo,
  rates: CompetenciaRates,
  mode: RoundingMode = 'LEI_SP_11331_3A_CASA'
): { base: bigint; taxes: TaxBreakdown } {
  if (cobranca === 'POR_FORA') {
    return {
      base: parcelaCents,
      taxes: calcTaxes(parcelaCents, rates, mode),
    };
  }

  const sumPpm = BigInt(rates.cbsPpm + rates.ibsUfPpm + rates.ibsMunPpm);
  const base0 = roundDivisionToCents(parcelaCents * PPM_BASE, PPM_BASE + sumPpm, mode);
  const taxes = calcTaxes(base0, rates, mode);
  const base = parcelaCents - taxes.total;
  return { base, taxes };
}

export function sumColunasTabelaSP(cols: ColunasTabelaSP2027): {
  totalCents: bigint;
  oficialCents: bigint;
  municipioCents: bigint;
  baseExcetoMunicipioCents: bigint;
} {
  const totalCents =
    cols.registrador +
    cols.estado +
    cols.sefaz +
    cols.tribunalJustica +
    cols.ministerioPublico +
    cols.fundoRegCivil +
    cols.santaCasa +
    cols.municipio;
  return {
    totalCents,
    oficialCents: cols.registrador,
    municipioCents: cols.municipio,
    baseExcetoMunicipioCents: totalCents - cols.municipio,
  };
}

export function simulate7RI(input: SimulationInput): SimulationResult {
  const roundingMode: RoundingMode = input.roundingMode ?? 'LEI_SP_11331_3A_CASA';
  const municipioCents = input.municipioCents ?? 0n;

  if (input.totalCents < 0n || input.totalCents > MAX_MONEY_CENTS) {
    throw new Error('Valor total da guia fora dos limites permitidos (0 a R$ 100.000.000,00).');
  }
  if (input.oficialCents < 0n || input.oficialCents > input.totalCents) {
    throw new Error('A parcela do Oficial não pode ser negativa nem maior que o total da guia.');
  }
  if (municipioCents < 0n || municipioCents > input.totalCents) {
    throw new Error('A parcela do Município (ISS) não pode ser negativa nem maior que o total da guia.');
  }
  if (input.oficialCents + municipioCents > input.totalCents) {
    throw new Error('A soma das parcelas do Oficial e do Município não pode exceder o total da guia.');
  }
  if (input.creditoValorCents < 0n || input.creditoValorCents > MAX_MONEY_CENTS) {
    throw new Error('Valor de créditos fora dos limites permitidos.');
  }

  const baseTabelaSpExcetoMunicipioCents = input.totalCents - municipioCents;
  const repassesCents = input.totalCents - input.oficialCents;

  const liq = taxScenario(input.oficialCents, input.cobranca, input.rates, roundingMode);
  const excetoMun = taxScenario(
    baseTabelaSpExcetoMunicipioCents,
    input.cobranca,
    input.rates,
    roundingMode
  );
  const bru = taxScenario(input.totalCents, input.cobranca, input.rates, roundingMode);

  const main =
    input.base === 'LIQUIDA'
      ? liq
      : input.base === 'TABELA_SP_EXCETO_MUNICIPIO'
        ? excetoMun
        : bru;

  const tributoSobreRepassesCents = bru.taxes.total - liq.taxes.total;
  const protecaoSegregacaoCents =
    input.base === 'BRUTA' ? 0n : bru.taxes.total - main.taxes.total;

  const usuarioPagaCents =
    input.cobranca === 'POR_FORA' ? input.totalCents + main.taxes.total : input.totalCents;

  const caixaOficialCents =
    input.cobranca === 'POR_FORA'
      ? input.oficialCents
      : input.oficialCents - main.taxes.total;

  let credCbsCents = 0n;
  let credIbsCents = 0n;
  const credIsEstimativa = input.creditoModo === 'COMPRAS';
  if (credIsEstimativa) {
    credCbsCents = mulPpmRound(input.creditoValorCents, input.rates.cbsPpm, roundingMode);
    credIbsCents =
      mulPpmRound(input.creditoValorCents, input.rates.ibsUfPpm, roundingMode) +
      mulPpmRound(input.creditoValorCents, input.rates.ibsMunPpm, roundingMode);
  } else {
    credCbsCents = input.creditoValorCents;
  }

  const credTotalCents = credCbsCents + credIbsCents;
  const splitObrigatorio = input.rates.splitObrigatorio;
  const splitRetidoCents = splitObrigatorio ? main.taxes.total : 0n;
  const recolherApuracaoCents = splitObrigatorio ? 0n : main.taxes.total;
  const saldoApuracaoCents = recolherApuracaoCents - credTotalCents;

  return {
    totalCents: input.totalCents,
    oficialCents: input.oficialCents,
    municipioCents,
    baseTabelaSpExcetoMunicipioCents,
    repassesCents,
    baseTributavelCents: main.base,
    taxes: main.taxes,
    usuarioPagaCents,
    caixaOficialCents,
    tributoSobreRepassesCents,
    protecaoSegregacaoCents,
    splitObrigatorio,
    splitRetidoCents,
    recolherApuracaoCents,
    credCbsCents,
    credIbsCents,
    credTotalCents,
    credIsEstimativa,
    saldoApuracaoCents,
    roundingMode,
    baseCenario: input.base,
    cobranca: input.cobranca,
    rates: input.rates,
  };
}

export function formatCentsBrl(cents: bigint): string {
  const negative = cents < 0n;
  const abs = negative ? -cents : cents;
  const whole = abs / 100n;
  const frac = (abs % 100n).toString().padStart(2, '0');
  const wholeFormatted = whole.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${negative ? '-R$' : 'R$'} ${wholeFormatted},${frac}`;
}

export function formatPpmPercent(ppm: number): string {
  return `${(ppm / 10_000).toLocaleString('pt-BR', { maximumFractionDigits: 4 })}%`;
}

export { parseMoneyInputToCents, parsePercentInputToPpm };
