import {
  validatePropertyImport,
  type OnrOfficialValidationError,
} from './onr-v1_3_0/official-validator-engine.mjs';

export interface OnrValidationErrorItem {
  path: string;
  code: string;
  message: string;
  propertyIndex?: number;
  field?: string;
  expected?: string;
  received?: string;
  line?: number;
}

export interface OnrValidationResult {
  valid: boolean;
  version: string | null;
  propertyType: 'rural' | 'urbano' | string | null;
  total: number;
  errors: OnrValidationErrorItem[];
}

const CAR_FEDERAL_RE = /^[A-Z]{2}-\d{7}-[A-Za-z0-9]{32}$/;
const SICAR_SP_ESTADUAL_RE = /^\d{14}$/;
const UTF8_ENCODER = new TextEncoder();

const FERIADOS_NACIONAIS_FIXOS_MM_DD = new Set([
  '01-01', // Confraternização Universal
  '04-21', // Tiradentes
  '05-01', // Dia do Trabalho
  '09-07', // Independência do Brasil
  '10-12', // Nossa Senhora Aparecida
  '11-02', // Finados
  '11-15', // Proclamação da República
  '11-20', // Dia Nacional de Zumbi e da Consciência Negra
  '12-25', // Natal
]);

function normalizeErrorItem(err: OnrOfficialValidationError): OnrValidationErrorItem {
  return {
    path: String(err.path || '$'),
    code: String(err.code || 'invalid'),
    message: String(err.message || 'Erro de validação ONR'),
    ...(typeof err.propertyIndex === 'number' ? { propertyIndex: err.propertyIndex } : {}),
    ...(typeof err.field === 'string' ? { field: err.field } : {}),
    ...(typeof err.expected === 'string' ? { expected: err.expected } : {}),
    ...(typeof err.received === 'string' ? { received: err.received } : {}),
    ...(typeof err.line === 'number' ? { line: err.line } : {}),
  };
}

function toUtf8Bytes(input: string | Uint8Array | Record<string, unknown>): Uint8Array {
  if (input instanceof Uint8Array) {
    return input;
  }
  const text = typeof input === 'string' ? input : JSON.stringify(input, null, 2);
  return UTF8_ENCODER.encode(text);
}

/**
 * Executa o motor oficial offline do ONR (ITN 003 Anexo IV v1.3.0)
 * sobre o arquivo JSON completo (`wizard: true`), garantindo 100% de paridade
 * com a validação realizada na importação pelo Portal Mapa ONR.
 */
export function validarJsonOnrV130(
  input: string | Uint8Array | Record<string, unknown>,
): OnrValidationResult {
  const bytes = toUtf8Bytes(input);
  const raw = validatePropertyImport(bytes, { wizard: true });
  return {
    valid: Boolean(raw.valid) && Array.isArray(raw.errors) && raw.errors.length === 0,
    version: raw.version ?? null,
    propertyType: raw.propertyType ?? null,
    total: Number(raw.total ?? 0),
    errors: Array.isArray(raw.errors) ? raw.errors.map(normalizeErrorItem) : [],
  };
}

/**
 * Valida um imóvel individual (envolto no envelope oficial v1.3.0) pelo motor do ONR.
 */
export function validarImovelIndividualOnrV130(params: {
  cns: string;
  imovel: Record<string, unknown>;
}): OnrValidationResult {
  const envelope = {
    version: '1.3.0',
    cns: params.cns || '124594',
    imoveis: [params.imovel],
  };
  return validarJsonOnrV130(envelope);
}

/**
 * Garante a regra estrita da ITN 003 v1.3.0: arquivos de imóveis rurais (`tipo_imovel: 2`)
 * e imóveis urbanos (`tipo_imovel: 1`) devem ser gerados separadamente.
 */
export function validarSeparacaoNatureza(
  imoveis: Array<Record<string, unknown>>,
  escopo: 'RURAL' | 'URBANO',
): {
  ok: boolean;
  motivo?: string;
} {
  const expectedTipo = escopo === 'RURAL' ? 2 : 1;
  for (let i = 0; i < imoveis.length; i += 1) {
    const item = imoveis[i];
    const tipo = Number(item?.tipo_imovel);
    if (tipo !== expectedTipo) {
      return {
        ok: false,
        motivo: `Imóvel #${i + 1} possui tipo_imovel=${String(item?.tipo_imovel)} incompatível com o lote ${escopo} (esperado ${expectedTipo}). A ITN 003 v1.3.0 proíbe misturar rurais e urbanos no mesmo JSON.`,
      };
    }
  }
  return { ok: true };
}

/**
 * Calcula o Código Nacional de Matrícula (CNM) oficial conforme Provimento CNJ nº 143/2023.
 * Fórmula: `dv = 98 - (BigInt(cns6 + "2" + mat7 + "00") % 97n)`
 * Formato retornado: `CCCCCC.2.MMMMMMM-DD`
 */
export function calcularCnmOficial(cns6: string, matricula: string | number): string {
  const digitsCns = String(cns6 || '124594')
    .replace(/\D/g, '')
    .padStart(6, '0')
    .slice(-6);
  const matDigits = String(matricula || '')
    .replace(/\D/g, '');
  if (!matDigits || matDigits === '0') {
    throw new Error('Número de matrícula inválido para cálculo de CNM.');
  }
  const mat7 = matDigits.padStart(7, '0').slice(-7);
  const baseNum = BigInt(`${digitsCns}2${mat7}00`);
  const dv = 98n - (baseNum % 97n);
  const dvStr = String(dv).padStart(2, '0');
  return `${digitsCns}.2.${mat7}-${dvStr}`;
}

/**
 * Valida se o código CAR segue estritamente o padrão federal de 41 caracteres:
 * `UF-0000000-<32 alfanuméricos>`.
 */
export function validarFormatoCarFederal(car: string | null | undefined): boolean {
  if (!car) return false;
  return CAR_FEDERAL_RE.test(String(car).trim());
}

/**
 * Detecta código SICAR-SP estadual de 14 dígitos (não aceito pelo validador ONR no campo `car`).
 */
export function isSicarSpEstadual(val: string | null | undefined): boolean {
  if (!val) return false;
  return SICAR_SP_ESTADUAL_RE.test(String(val).replace(/\D/g, '')) && !CAR_FEDERAL_RE.test(String(val).trim());
}

/**
 * Retorna ano/mês/dia correntes no fuso `America/Sao_Paulo`.
 */
export function getCompetenciaSaoPaulo(now: Date = new Date()): {
  ano: number;
  mes: number;
  dia: number;
} {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);

  const ano = Number(parts.find((p) => p.type === 'year')?.value || now.getUTCFullYear());
  const mes = Number(parts.find((p) => p.type === 'month')?.value || now.getUTCMonth() + 1);
  const dia = Number(parts.find((p) => p.type === 'day')?.value || now.getUTCDate());
  return { ano, mes, dia };
}

/**
 * Calcula o prazo legal de envio da ITN 003 para uma competência:
 * último dia útil do mês subsequente ao da competência.
 */
export function calcularPrazoLegalCompetencia(ano: number, mes: number): Date {
  const targetYear = mes === 12 ? ano + 1 : ano;
  const targetMonth = mes === 12 ? 1 : mes + 1; // 1..12
  // Último dia do mês subsequente em UTC (dia 0 do mês seguinte)
  const cursor = new Date(Date.UTC(targetYear, targetMonth, 0));

  for (let i = 0; i < 10; i += 1) {
    const dow = cursor.getUTCDay();
    const mm = String(cursor.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(cursor.getUTCDate()).padStart(2, '0');
    const isHoliday = FERIADOS_NACIONAIS_FIXOS_MM_DD.has(`${mm}-${dd}`);
    if (dow !== 0 && dow !== 6 && !isHoliday) {
      return cursor;
    }
    cursor.setUTCDate(cursor.getUTCDate() - 1);
  }
  return cursor;
}

/**
 * Início oficial da exigibilidade do Mapa Registral (ITN 003 / Prov. CNJ 195/2025): Março/2026.
 */
export function isCompetenciaAnteriorExigencia(ano: number, mes: number): boolean {
  return ano < 2026 || (ano === 2026 && mes < 3);
}

/**
 * Verifica se a competência é o mês vigente (ou futuro) em `America/Sao_Paulo`.
 */
export function isCompetenciaMesVigente(
  ano: number,
  mes: number,
  now: Date = new Date(),
): boolean {
  const sp = getCompetenciaSaoPaulo(now);
  return ano > sp.ano || (ano === sp.ano && mes >= sp.mes);
}

/**
 * Verifica se o prazo legal da competência já venceu em `America/Sao_Paulo`.
 */
export function isCompetenciaEmAtraso(
  ano: number,
  mes: number,
  now: Date = new Date(),
): boolean {
  if (isCompetenciaAnteriorExigencia(ano, mes)) return false;
  if (isCompetenciaMesVigente(ano, mes, now)) return false;
  const sp = getCompetenciaSaoPaulo(now);
  const todayUtc = Date.UTC(sp.ano, sp.mes - 1, sp.dia);
  const prazo = calcularPrazoLegalCompetencia(ano, mes).getTime();
  return todayUtc > prazo;
}
