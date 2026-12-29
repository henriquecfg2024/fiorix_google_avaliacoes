import sql from 'mssql';
import { z } from 'zod';

/**
 * Adaptador 100% SOMENTE LEITURA para consulta em tempo real de contraditório,
 * prioridade de protocolo e sequência de atos no `SRVSQL\WEBRI`.
 *
 * Restrições invioláveis:
 * - Pool com `readOnlyIntent: true`;
 * - Toda query inicia com `SET NOCOUNT ON; SET TRANSACTION ISOLATION LEVEL READ UNCOMMITTED; SET LOCK_TIMEOUT 2000;`;
 * - `WITH (NOLOCK)` em todas as tabelas;
 * - Zero escrita, zero `#temp`, zero `EXEC` e zero novo GRANT (usa apenas as 6 tabelas já liberadas
 *   para `[fiorix_connector]`: `tblWRIRecepcao`, `tblWRITipoPrenotacao`, `tblWRITitulos`,
 *   `tblWRITitulosReal`, `tblWRIReal`, `tblWRIAtos`).
 */

export type WebriContraditorioParam =
  | { type: 'int'; value: number }
  | { type: 'varchar'; value: string };

export interface WebriContraditorioQueryable {
  query(
    sqlText: string,
    params?: Record<string, WebriContraditorioParam>,
  ): Promise<Record<string, unknown>[]>;
}

export type SituacaoProtocoloWebri =
  | 'ABERTO'
  | 'RETIRADO_EM_EXIGENCIA'
  | 'PARALISADO_OU_JUDICIAL'
  | 'REGISTRADO'
  | 'EXPIRADO'
  | 'CANCELADO'
  | 'NAO_ENCONTRADO';

export type FaseOperacionalProtocoloWebri =
  | 'AGUARDANDO_COMPLEMENTO_DEPOSITO'
  | 'MINUTA_PRONTA_DEPOSITO_COBERTO'
  | 'MINUTA_EM_DIGITACAO'
  | 'EM_ANALISE'
  | 'REGISTRADO'
  | 'RETIRADO_EM_EXIGENCIA'
  | 'PARALISADO_OU_JUDICIAL'
  | 'EXPIRADO'
  | 'CANCELADO'
  | 'NAO_ENCONTRADO';

export interface WebriMinutaProtocoloDTO {
  atoId: number;
  matricula: number;
  seqAto: number;
  compleAto: string | null;
  dataDigitacao: string | null;
  dataVersao: string | null;
  versao: number | null;
  impresso: boolean;
  valorAtoTotal: number;
  conferido: boolean;
  verificado: boolean;
  registradoUsuario: boolean;
}

export interface WebriAtoEditorDTO {
  atoId: number;
  matricula: number;
  seqAto: number;
  compleAto: string | null;
  tipoAtoPrefix: string | null;
  codigoAto: string;
  negocioId: number | null;
  negocioNome: string | null;
  codigoSrei: string | null;
  statusRegistro: 'MINUTA_SEM_REGISTRO' | 'REGISTRADO';
  dataAto: string | null;
  dataDigitacao: string | null;
  dataVersao: string | null;
  versao: number | null;
  impresso: boolean;
  valorAtoTotal: number;
  conferido: boolean;
  verificado: boolean;
  registradoUsuario: boolean;
  textoPuro: string | null;
}

export interface WebriNotaDevolutivaDTO {
  versaoId: number;
  andamentoId: number;
  versao: number;
  numeroDevolucao: number | null;
  dataDevolucao: string | null;
  impresso: boolean;
  conferido: boolean;
  verificado: boolean;
  devolvidoUsuario: boolean;
  textoPuro: string | null;
}

export interface WebriFinanceiroProtocoloDTO {
  valorTotalDeposito: number;
  valorCredito: number;
  saldoDisponivel: number;
  valorTotalCustasLancadas: number;
  valorTotalMinutas: number;
  valorComplementoPendente: number;
  enviarCustasArisp: boolean;
  dtExpiraPgto: string | null;
}

export interface WebriResumoFilaProtocoloDTO {
  protocolo: number;
  situacao: Exclude<SituacaoProtocoloWebri, 'NAO_ENCONTRADO'>;
  faseOperacionalWebri: Exclude<FaseOperacionalProtocoloWebri, 'NAO_ENCONTRADO'>;
  qtdMinutasSemRegistro: number;
  qtdAtosRegistrados: number;
  valorTotalDeposito: number;
  saldoDisponivel: number;
  valorTotalMinutas: number;
  valorComplementoPendente: number;
  enviarCustasArisp: boolean;
  dtExpiraPrn: string | null;
  dtExpiraReentrada?: string | null;
  dataUltimaReentrada?: string | null;
  dtPrevisaoEntrega?: string | null;
  dtDevolucao: string | null;
  dataUltimoRegistro: string | null;
  matriculasWebri?: string[];
}

export type SemaforoContraditorioWebri = 'VERDE' | 'AMARELO' | 'VERMELHO';

export type NivelAlertaContraditorioWebri = 'CRITICO' | 'ATENCAO' | 'INFO';

export interface WebriContraditorioProtocoloDTO {
  protocolo: number;
  numPrenotacao: number | null;
  protocoloEntidade: string | null;
  situacao: SituacaoProtocoloWebri;
  faseOperacionalWebri: FaseOperacionalProtocoloWebri;
  financeiro: WebriFinanceiroProtocoloDTO;
  minutasEmDigitacao: WebriMinutaProtocoloDTO[];
  atosEditorWebri?: WebriAtoEditorDTO[];
  notasDevolutivasWebri?: WebriNotaDevolutivaDTO[];
  notasDevolutivasWebriPermissaoPendente?: boolean;
  tipoPrenotacao: number | null;
  tipoPrenotacaoDesc: string | null;
  nuncaExpira: boolean;
  duvida: boolean;
  dtRecep: string | null;
  dtPrenotacao: string | null;
  dtExpiraPrn: string | null;
  dtExpiraReentrada: string | null;
  dataUltimaReentrada: string | null;
  dataLimitePermanenciaContraditorio: string | null;
  dtPrevisaoEntrega: string | null;
  dtRetirada: string | null;
  dtDevolucao: string | null;
  dtDevolucaoLimite: string | null;
  dtCancelamento: string | null;
  dtParalisacao: string | null;
  obsParalisacao: string | null;
  dtEnvioJudicial: string | null;
  dtCancelJudicial: string | null;
  dataUltimoRegistro: string | null;
  flagRetirada: boolean;
  flagRegParcial: boolean;
  flagCancelamento: boolean;
  flagCancelPedParte: boolean;
  flagExpiraPrn: boolean;
  deferido: boolean;
  aptoQualificacao: boolean;
  qtdTitulosLinhas: number;
  qtdAtosTotal: number;
  qtdAndamentoMax: number;
  protocoloAnterior: number | null;
  protocoloPosterior: number | null;
}

export interface WebriContraditorioMatriculaDTO {
  matricula: number;
  complemento: string | null;
  cnm: string | null;
  situacao: number | null;
  temContrLivro: boolean;
  bloqueioAtivo: boolean;
  dataBloqueio: string | null;
  dataBloqueioImovel: string | null;
  dataCancelIndisponibilidade: string | null;
  encerrada: boolean;
  livroEncerradoData: string | null;
  ultimoSeqAtoWebri: number | null;
  ultimoCompleAtoWebri: string | null;
  ultimaDataAtoWebri: string | null;
  ultimaDataDigitacaoWebri: string | null;
  ultimoSeqAtoSiplania: number | null;
  novoAtoAposSiplania: boolean;
}

export interface WebriContraditorioConcorrenteDTO {
  matricula: number;
  protocolo: number;
  numPrenotacao: number | null;
  protocoloEntidade: string | null;
  situacao: Exclude<SituacaoProtocoloWebri, 'NAO_ENCONTRADO'>;
  ativo: boolean;
  relacaoComAtual: 'ANTERIOR_PRIORITARIO' | 'POSTERIOR_CONCORRENTE' | 'CONCORRENTE';
  tipoPrenotacao: number | null;
  tipoPrenotacaoDesc: string | null;
  tipoEspecialBloqueio: boolean;
  dtRecep: string | null;
  dtPrenotacao: string | null;
  dtExpiraPrn: string | null;
  dtExpiraReentrada?: string | null;
  dtRetirada: string | null;
  dtDevolucao: string | null;
  dataUltimoRegistro: string | null;
  entrouAposRoboSiplania: boolean;
}

export interface WebriContraditorioAlertaDTO {
  nivel: NivelAlertaContraditorioWebri;
  codigo: string;
  titulo: string;
  detalhe: string;
  matricula?: number;
  protocolo?: number;
}

export interface WebriOutroAtoEditorMatriculaDTO {
  atoId: number;
  matricula: number;
  seqAto: number;
  compleAto: string | null;
  tipoAtoPrefix: string | null;
  codigoAto: string;
  negocioNome: string | null;
  protocoloVinculado: number | null;
  dataDigitacao: string | null;
  dataVersao: string | null;
  versao: number | null;
  impresso: boolean;
}

export interface WebriContraditorioResultadoDTO {
  webriOk: boolean;
  consultadoEm: string;
  duracaoMs: number;
  semaforo: SemaforoContraditorioWebri;
  protocoloConsultado: number | null;
  siplaniaRoboAtualizadoEm: string | null;
  matriculasConsultadas: number[];
  protocoloAtual: WebriContraditorioProtocoloDTO | null;
  matriculas: WebriContraditorioMatriculaDTO[];
  concorrentes: WebriContraditorioConcorrenteDTO[];
  outrosAtosEditorMatricula?: WebriOutroAtoEditorMatriculaDTO[];
  alertas: WebriContraditorioAlertaDTO[];
  avisosDegradacao: string[];
}

const SQL_HEADER = `SET NOCOUNT ON;
SET TRANSACTION ISOLATION LEVEL READ UNCOMMITTED;
SET LOCK_TIMEOUT 2000;
`;

const MAX_MATRICULAS = 25;
const TIPOS_PRENOTACAO_BLOQUEIO = new Set<number>([4, 11, 18]);

const inputSchema = z.object({
  numeroProtocolo: z.union([z.number(), z.string(), z.null()]).optional(),
  matriculas: z.array(z.union([z.number(), z.string()])).max(100).optional(),
  siplaniaRoboAtualizadoEm: z.string().max(64).nullable().optional(),
  ultimosAtosSiplania: z.record(z.string(), z.number().nullable()).optional(),
});

function pad2(n: number): string {
  return String(Math.trunc(n)).padStart(2, '0');
}

function parsePositiveInt(raw: unknown, max = 99_999_999): number | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw)) return null;
    const t = Math.trunc(raw);
    return t > 0 && t <= max ? t : null;
  }
  const digits = String(raw).replace(/\D+/g, '');
  if (!digits) return null;
  const n = Number(digits);
  if (!Number.isFinite(n)) return null;
  const t = Math.trunc(n);
  return t > 0 && t <= max ? t : null;
}

function toValidDate(raw: unknown): Date | null {
  if (raw === null || raw === undefined || raw === '') return null;
  if (raw instanceof Date) {
    return Number.isNaN(raw.getTime()) ? null : raw;
  }
  const s = String(raw).trim();
  if (!s) return null;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
}

/**
 * Converte data do WebRI para `YYYY-MM-DD`, descartando datas sentinela (`<= 1901-12-31`, ex.: `1900-01-01`).
 */
export function sanitizeWebriDateOnly(raw: unknown): string | null {
  if (typeof raw === 'string') {
    const m = raw.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m) {
      const y = Number(m[1]);
      if (!Number.isFinite(y) || y <= 1901) return null;
      return `${m[1]}-${m[2]}-${m[3]}`;
    }
  }
  const d = toValidDate(raw);
  if (!d) return null;
  const year = d.getUTCFullYear();
  if (year <= 1901) return null;
  return `${year}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
}

/**
 * SQL Server `smalldatetime`/`datetime` armazena horário local de Brasília sem fuso,
 * e o driver `node-mssql` entrega esses componentes em UTC (`useUTC: true`).
 * Extrai os componentes UTC e anexa `-03:00` para comparação exata em epoch ms
 * contra timestamps UTC do SiplanIA (`roboAtualizadoEm`).
 */
export function sanitizeWebriDateTimeBrt(raw: unknown): string | null {
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    // Se já trouxer offset explícito diferente de 'Z', preserva como ISO normalizado quando válido.
    const explicitOffset = trimmed.match(/^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2}:\d{2})(?:\.\d+)?([+-]\d{2}:\d{2})$/);
    if (explicitOffset) {
      const y = Number(explicitOffset[1].slice(0, 4));
      if (y <= 1901) return null;
      return `${explicitOffset[1]}T${explicitOffset[2]}${explicitOffset[3]}`;
    }
    const bare = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?)?/);
    if (bare) {
      const y = Number(bare[1]);
      if (!Number.isFinite(y) || y <= 1901) return null;
      const hh = bare[4] ?? '00';
      const mm = bare[5] ?? '00';
      const ss = bare[6] ?? '00';
      return `${bare[1]}-${bare[2]}-${bare[3]}T${hh}:${mm}:${ss}-03:00`;
    }
  }
  const d = toValidDate(raw);
  if (!d) return null;
  const year = d.getUTCFullYear();
  if (year <= 1901) return null;
  return `${year}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}T${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}:${pad2(d.getUTCSeconds())}-03:00`;
}

export function normalizeCharFlag(raw: unknown): boolean {
  return String(raw ?? '').trim().toUpperCase() === 'S';
}

function toBool(raw: unknown): boolean {
  if (typeof raw === 'boolean') return raw;
  if (typeof raw === 'number') return raw !== 0;
  const s = String(raw ?? '').trim().toLowerCase();
  return s === '1' || s === 'true' || s === 's';
}

function toOptString(raw: unknown): string | null {
  if (raw === null || raw === undefined) return null;
  const s = String(raw).trim();
  return s.length > 0 ? s : null;
}

function toOptInt(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === '') return null;
  const n = Number(raw);
  return Number.isFinite(n) ? Math.trunc(n) : null;
}

export function getTodayBrtDateStr(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const y = parts.find((p) => p.type === 'year')?.value ?? '1970';
  const m = parts.find((p) => p.type === 'month')?.value ?? '01';
  const d = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${y}-${m}-${d}`;
}

function parseIsoEpochMs(raw: string | null | undefined): number | null {
  if (!raw) return null;
  const ms = Date.parse(raw);
  return Number.isFinite(ms) ? ms : null;
}

/**
 * Resolve a data efetiva de expiração da prenotação no WebRI usando a maior data válida
 * entre `DtExpiraPrn` (1ª entrada) e `DtExpiraReentrada` (reentrada).
 */
export function resolverDataExpiraEfetivaWebri(
  dtExpiraPrn: string | null | undefined,
  dtExpiraReentrada: string | null | undefined,
): string | null {
  const prn = sanitizeWebriDateOnly(dtExpiraPrn);
  const reentrada = sanitizeWebriDateOnly(dtExpiraReentrada);
  if (prn && reentrada) {
    return reentrada > prn ? reentrada : prn;
  }
  return prn ?? reentrada ?? null;
}

function classifySituacao(input: {
  flagCancelamento: boolean;
  flagCancelPedParte: boolean;
  dtCancelamento: string | null;
  dtCancelJudicial: string | null;
  allTitulosRegistrados: boolean;
  qtdAtosTotal: number;
  flagExpiraPrn: boolean;
  nuncaExpira: boolean;
  dtExpiraPrn: string | null;
  dtExpiraReentrada?: string | null;
  dtParalisacao: string | null;
  dtEnvioJudicial: string | null;
  duvida: boolean;
  flagRetirada: boolean;
  dtRetirada: string | null;
  dtDevolucao: string | null;
  hojeBrt: string;
}): Exclude<SituacaoProtocoloWebri, 'NAO_ENCONTRADO'> {
  if (
    input.dtCancelamento ||
    input.flagCancelamento ||
    input.flagCancelPedParte ||
    input.dtCancelJudicial
  ) {
    return 'CANCELADO';
  }
  if (input.allTitulosRegistrados && input.qtdAtosTotal > 0) {
    return 'REGISTRADO';
  }
  const dtExpiraEfetiva = resolverDataExpiraEfetivaWebri(
    input.dtExpiraPrn,
    input.dtExpiraReentrada,
  );
  const reentradaVigente = Boolean(
    input.dtExpiraReentrada && input.dtExpiraReentrada >= input.hojeBrt,
  );
  if (
    !reentradaVigente &&
    (input.flagExpiraPrn ||
      (!input.nuncaExpira && dtExpiraEfetiva !== null && dtExpiraEfetiva < input.hojeBrt))
  ) {
    return 'EXPIRADO';
  }
  if (input.dtParalisacao || input.dtEnvioJudicial || input.duvida) {
    return 'PARALISADO_OU_JUDICIAL';
  }
  if (input.flagRetirada || input.dtRetirada || input.dtDevolucao) {
    return 'RETIRADO_EM_EXIGENCIA';
  }
  return 'ABERTO';
}

function pickLaterIso(a: string | null, b: string | null): string | null {
  if (!a) return b;
  if (!b) return a;
  const am = parseIsoEpochMs(a);
  const bm = parseIsoEpochMs(b);
  if (am === null) return b;
  if (bm === null) return a;
  return bm > am ? b : a;
}

function formatDateBrFromIso(iso: string | null): string {
  if (!iso) return '—';
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/);
  if (!m) return iso;
  return m[4] ? `${m[3]}/${m[2]}/${m[1]} ${m[4]}:${m[5]}` : `${m[3]}/${m[2]}/${m[1]}`;
}

let sharedPool: sql.ConnectionPool | null = null;
let sharedPoolKey = '';
let sharedPoolConnecting: Promise<sql.ConnectionPool | null> | null = null;

async function getWebriContraditorioPool(): Promise<sql.ConnectionPool | null> {
  const [{ env }, { runtimeDirective }] = await Promise.all([
    import('../config/env.js'),
    import('../services/runtime-directive.js'),
  ]);

  if (env.SHADOW_MODE) return null;

  const remoteCfg = runtimeDirective.getRemoteConfig();
  const server = remoteCfg.sqlHost || env.SQL_SERVER_HOST;
  const database = remoteCfg.sqlDatabase || env.SQL_SERVER_DATABASE;
  const encrypt =
    process.env.SQL_SERVER_ENCRYPT !== undefined
      ? process.env.SQL_SERVER_ENCRYPT === 'true'
      : env.SQL_SERVER_ENCRYPT;
  const trustServerCertificate =
    process.env.SQL_SERVER_TRUST_CERT !== undefined
      ? process.env.SQL_SERVER_TRUST_CERT !== 'false'
      : env.SQL_SERVER_TRUST_CERT;

  const key = `${server}|${database}|${env.SQL_SERVER_USER}`;
  if (sharedPool && sharedPool.connected && sharedPoolKey === key) {
    return sharedPool;
  }
  if (sharedPoolConnecting) {
    return sharedPoolConnecting;
  }

  sharedPoolConnecting = (async () => {
    try {
      if (sharedPool) {
        await sharedPool.close().catch(() => {});
        sharedPool = null;
      }
      const pool = await new sql.ConnectionPool({
        user: env.SQL_SERVER_USER,
        password: env.SQL_SERVER_PASSWORD,
        server,
        database,
        ...(process.env.SQL_SERVER_PORT ? { port: Number(process.env.SQL_SERVER_PORT) } : {}),
        connectionTimeout: 3500,
        requestTimeout: 6000,
        pool: { max: 2, min: 0, idleTimeoutMillis: 15000 },
        options: {
          encrypt,
          trustServerCertificate,
          readOnlyIntent: true,
          requestTimeout: 6000,
        },
      }).connect();
      pool.on('error', () => {
        if (sharedPool === pool) sharedPool = null;
      });
      sharedPool = pool;
      sharedPoolKey = key;
      return pool;
    } catch {
      sharedPool = null;
      return null;
    } finally {
      sharedPoolConnecting = null;
    }
  })();

  return sharedPoolConnecting;
}

function createPoolQueryable(pool: sql.ConnectionPool): WebriContraditorioQueryable {
  return {
    async query(sqlText, params) {
      const req = pool.request();
      if (params) {
        for (const [name, p] of Object.entries(params)) {
          if (p.type === 'int') req.input(name, sql.Int, p.value);
          else req.input(name, sql.VarChar, p.value);
        }
      }
      const res = await req.query(sqlText);
      return (res.recordset ?? []) as Record<string, unknown>[];
    },
  };
}

export async function getWebriContraditorioQueryable(): Promise<WebriContraditorioQueryable | null> {
  const pool = await getWebriContraditorioPool();
  return pool ? createPoolQueryable(pool) : null;
}

function sanitizeDegradacaoError(prefix: string, err: unknown): string {
  const rec = err as { number?: number; originalError?: { info?: { number?: number } }; message?: string };
  const code = rec?.number ?? rec?.originalError?.info?.number;
  if (code === 229) {
    return `${prefix}: permissão de leitura (SELECT) ausente no WEBRI.`;
  }
  if (code === 1222) {
    return `${prefix}: timeout de bloqueio (LOCK_TIMEOUT 2000 ms) no WEBRI.`;
  }
  return `${prefix}: indisponível temporariamente no SRVSQL\\WEBRI.`;
}

function toOptNumber(raw: unknown): number {
  if (raw === null || raw === undefined || raw === '') return 0;
  const n = Number(raw);
  return Number.isFinite(n) ? Number(n.toFixed(2)) : 0;
}

function formatBrlSimple(value: number): string {
  return value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function classificarFaseOperacionalWebri(
  situacao: SituacaoProtocoloWebri,
  minutas: WebriMinutaProtocoloDTO[],
  financeiro: WebriFinanceiroProtocoloDTO,
): FaseOperacionalProtocoloWebri {
  if (situacao !== 'ABERTO') return situacao;
  if (minutas.length === 0) return 'EM_ANALISE';
  if (financeiro.valorTotalMinutas > 0) {
    return financeiro.valorComplementoPendente > 0
      ? 'AGUARDANDO_COMPLEMENTO_DEPOSITO'
      : 'MINUTA_PRONTA_DEPOSITO_COBERTO';
  }
  return 'MINUTA_EM_DIGITACAO';
}

function buildProtocoloAtualDto(
  rows: Record<string, unknown>[],
  hojeBrt: string,
): WebriContraditorioProtocoloDTO {
  const first = rows[0];
  const flagRetirada = rows.some((r) => normalizeCharFlag(r.FlagRetirada));
  const flagRegParcial = rows.some((r) => normalizeCharFlag(r.FlagRegParcial));
  const flagCancelamento = rows.some((r) => normalizeCharFlag(r.FlagCancelamento));
  const flagCancelPedParte = rows.some((r) => normalizeCharFlag(r.FlagCancelPedPArte));
  const flagExpiraPrn = rows.some((r) => normalizeCharFlag(r.FlagExpiraPrn));

  const valorTotalDeposito = toOptNumber(first.VlrTotalDeposito);
  const valorCredito = toOptNumber(first.VlrCredito);
  const saldoRaw = toOptNumber(first.Saldo);
  const saldoDisponivel = Math.max(0, saldoRaw);
  const valorTotalCustasLancadas = toOptNumber(first.VlrTotCustas);
  const enviarCustasArisp = toBool(first.EnviarCustasArisp);
  const dtExpiraPgto = sanitizeWebriDateOnly(first.DtExpiraPgto);

  const financeiro: WebriFinanceiroProtocoloDTO = {
    valorTotalDeposito,
    valorCredito,
    saldoDisponivel,
    valorTotalCustasLancadas,
    valorTotalMinutas: 0,
    valorComplementoPendente: 0,
    enviarCustasArisp,
    dtExpiraPgto,
  };

  const dtRecep = sanitizeWebriDateTimeBrt(first.DtRecep);
  const dtPrenotacao = sanitizeWebriDateTimeBrt(first.DtPrenotacao);
  const dtExpiraPrn = sanitizeWebriDateOnly(first.DtExpiraPrn);
  const dtExpiraReentrada = sanitizeWebriDateOnly(first.DtExpiraReentrada);
  const dataUltimaReentrada = sanitizeWebriDateTimeBrt(first.DataUltimaReentrada);
  const dataLimitePermanenciaContraditorio = sanitizeWebriDateOnly(
    first.DataLimitePermanenciaContraditorio,
  );
  const dtCancelamento = sanitizeWebriDateTimeBrt(first.DtCancelamento);
  const dtParalisacao = sanitizeWebriDateTimeBrt(first.DtParalisacao);
  const dtEnvioJudicial = sanitizeWebriDateTimeBrt(first.DtEnvioJudicial);
  const dtCancelJudicial = sanitizeWebriDateTimeBrt(first.DtCancelJudicial);
  const nuncaExpira = toBool(first.NuncaExpira);
  const duvida = toBool(first.Duvida);

  let dtPrevisaoEntrega: string | null = null;
  let dtRetirada: string | null = null;
  let dtDevolucao: string | null = null;
  let dtDevolucaoLimite: string | null = null;
  let dataUltimoRegistro: string | null = null;
  let qtdTitulosLinhas = 0;
  let qtdAtosTotal = 0;
  let qtdAndamentoMax = 0;
  let titulosComDataReg = 0;

  for (const r of rows) {
    if (r.PK_SeqTitulo !== null && r.PK_SeqTitulo !== undefined) {
      qtdTitulosLinhas++;
      const dReg = sanitizeWebriDateTimeBrt(r.DataUltimoRegistro);
      if (dReg) {
        titulosComDataReg++;
        dataUltimoRegistro = pickLaterIso(dataUltimoRegistro, dReg);
      }
      dtPrevisaoEntrega = pickLaterIso(dtPrevisaoEntrega, sanitizeWebriDateOnly(r.DtPrevisaoEntrega));
      dtRetirada = pickLaterIso(dtRetirada, sanitizeWebriDateOnly(r.DtRetirada));
      dtDevolucao = pickLaterIso(dtDevolucao, sanitizeWebriDateOnly(r.DtDevolucao));
      dtDevolucaoLimite = pickLaterIso(dtDevolucaoLimite, sanitizeWebriDateOnly(r.DtDevolucaoLimite));
      qtdAtosTotal += Math.max(0, toOptInt(r.QtdAtos) ?? 0);
      qtdAndamentoMax = Math.max(qtdAndamentoMax, toOptInt(r.QtdAndamento) ?? 0);
    }
  }

  const allTitulosRegistrados = qtdTitulosLinhas > 0 && titulosComDataReg === qtdTitulosLinhas;

  const situacao = classifySituacao({
    flagCancelamento,
    flagCancelPedParte,
    dtCancelamento,
    dtCancelJudicial,
    allTitulosRegistrados,
    qtdAtosTotal,
    flagExpiraPrn,
    nuncaExpira,
    dtExpiraPrn,
    dtExpiraReentrada,
    dtParalisacao,
    dtEnvioJudicial,
    duvida,
    flagRetirada,
    dtRetirada,
    dtDevolucao,
    hojeBrt,
  });

  return {
    protocolo: toOptInt(first.PK_Recepcao) ?? 0,
    numPrenotacao: toOptInt(first.NumPrenotacao),
    protocoloEntidade: toOptString(first.ProtocoloEntidade),
    situacao,
    faseOperacionalWebri: classificarFaseOperacionalWebri(situacao, [], financeiro),
    financeiro,
    minutasEmDigitacao: [],
    tipoPrenotacao: toOptInt(first.TipoPrenotacao),
    tipoPrenotacaoDesc: toOptString(first.TipoPrenotacaoDesc),
    nuncaExpira,
    duvida,
    dtRecep,
    dtPrenotacao,
    dtExpiraPrn,
    dtExpiraReentrada,
    dataUltimaReentrada,
    dataLimitePermanenciaContraditorio,
    dtPrevisaoEntrega,
    dtRetirada,
    dtDevolucao,
    dtDevolucaoLimite,
    dtCancelamento,
    dtParalisacao,
    obsParalisacao: toOptString(first.ObsParalisacao),
    dtEnvioJudicial,
    dtCancelJudicial,
    dataUltimoRegistro,
    flagRetirada,
    flagRegParcial,
    flagCancelamento,
    flagCancelPedParte,
    flagExpiraPrn,
    deferido: toBool(first.Deferido),
    aptoQualificacao: toBool(first.AptoQualificacao),
    qtdTitulosLinhas,
    qtdAtosTotal,
    qtdAndamentoMax,
    protocoloAnterior: toOptInt(first.PK_RecepcaoAnterior),
    protocoloPosterior: toOptInt(first.PK_RecepcaoPosterior),
  };
}

/**
 * Consulta em tempo real (100% somente leitura) o estado do protocolo, das matrículas LV2
 * e dos protocolos concorrentes no `SRVSQL\WEBRI`, eliminando a janela cega horária do SiplanIA.
 */
export async function consultarContraditorioAoVivoWebriReadOnly(
  rawInput: unknown,
  options?: { queryable?: WebriContraditorioQueryable; now?: Date },
): Promise<WebriContraditorioResultadoDTO> {
  const startedAt = Date.now();
  const now = options?.now ?? new Date();
  const hojeBrt = getTodayBrtDateStr(now);
  const consultadoEm = now.toISOString();

  const parsed = inputSchema.safeParse(rawInput ?? {});
  const protocoloAtual = parsed.success ? parsePositiveInt(parsed.data.numeroProtocolo) : null;
  const siplaniaRoboAtualizadoEm =
    parsed.success && parsed.data.siplaniaRoboAtualizadoEm
      ? toValidDate(parsed.data.siplaniaRoboAtualizadoEm)?.toISOString() ?? null
      : null;
  const roboMs = parseIsoEpochMs(siplaniaRoboAtualizadoEm);
  const ultimosAtosSiplania = parsed.success ? (parsed.data.ultimosAtosSiplania ?? {}) : {};

  const matriculasSet = new Set<number>();
  if (parsed.success && parsed.data.matriculas) {
    for (const m of parsed.data.matriculas) {
      const n = parsePositiveInt(m, 9_999_999);
      if (n !== null) {
        matriculasSet.add(n);
        if (matriculasSet.size >= MAX_MATRICULAS) break;
      }
    }
  }

  const avisosDegradacao: string[] = [];
  const alertas: WebriContraditorioAlertaDTO[] = [];

  if (!parsed.success) {
    return {
      webriOk: false,
      consultadoEm,
      duracaoMs: Date.now() - startedAt,
      semaforo: 'AMARELO',
      protocoloConsultado: null,
      siplaniaRoboAtualizadoEm: null,
      matriculasConsultadas: [],
      protocoloAtual: null,
      matriculas: [],
      concorrentes: [],
      alertas: [],
      avisosDegradacao: ['Parâmetros inválidos para consulta ao vivo no WEBRI.'],
    };
  }

  let queryable = options?.queryable ?? null;
  if (!queryable) {
    const pool = await getWebriContraditorioPool();
    if (!pool) {
      return {
        webriOk: false,
        consultadoEm,
        duracaoMs: Date.now() - startedAt,
        semaforo: 'AMARELO',
        protocoloConsultado: protocoloAtual,
        siplaniaRoboAtualizadoEm,
        matriculasConsultadas: Array.from(matriculasSet),
        protocoloAtual: null,
        matriculas: [],
        concorrentes: [],
        alertas: [],
        avisosDegradacao: ['Conexão somente leitura com SRVSQL\\WEBRI indisponível no momento.'],
      };
    }
    queryable = createPoolQueryable(pool);
  }

  let protocoloAtualDto: WebriContraditorioProtocoloDTO | null = null;
  let webriOk = false;

  // Query 1 — Protocolo atual em tblWRIRecepcao + tblWRITipoPrenotacao + tblWRITitulos
  if (protocoloAtual !== null) {
    try {
      const protoRows = await queryable.query(
        `${SQL_HEADER}
SELECT TOP (10)
  rec.PK_FlagRecepcao, rec.PK_Recepcao, rec.NumPrenotacao,
  LTRIM(RTRIM(ISNULL(rec.ProtocoloEntidade, ''))) AS ProtocoloEntidade,
  rec.DtRecep, rec.DtPrenotacao,
  rec.FlagRetirada, rec.FlagRegParcial, rec.FlagCancelamento, rec.FlagCancelPedPArte, rec.FlagExpiraPrn,
  rec.TipoPrenotacao, tp.TipoPrenotacao AS TipoPrenotacaoDesc, tp.NuncaExpira, tp.Prenota, tp.Duvida,
  rec.DtExpiraPrn, rec.DtCancelamento, rec.DtExpiraReentrada, rec.DataUltimaReentrada,
  rec.DataLimitePermanenciaContraditorio, rec.DtParalisacao, rec.ObsParalisacao,
  rec.DtEnvioJudicial, rec.DtCancelJudicial, rec.Deferido, rec.AptoQualificacao,
  rec.PK_RecepcaoAnterior, rec.PK_RecepcaoPosterior,
  rec.VlrTotalDeposito, rec.VlrCredito, rec.Saldo, rec.VlrTotCustas, rec.EnviarCustasArisp, rec.DtExpiraPgto,
  t.PK_SeqTitulo, t.DtPrevisaoEntrega, t.DtRetirada, t.DtDevolucao, t.DtDevolucaoLimite,
  t.DataUltimoRegistro, t.QtdAtos, t.QtdAndamento
FROM dbo.tblWRIRecepcao rec WITH (NOLOCK)
LEFT JOIN dbo.tblWRITipoPrenotacao tp WITH (NOLOCK) ON tp.PK_ID = rec.TipoPrenotacao
LEFT JOIN dbo.tblWRITitulos t WITH (NOLOCK)
  ON t.FK_tblWRIRecepcaoFlagRecepcao = rec.PK_FlagRecepcao
 AND t.FK_tblWRIRecepcaoRecepcao = rec.PK_Recepcao
WHERE rec.PK_FlagRecepcao = 1 AND rec.PK_Recepcao = @Proto;`,
        { Proto: { type: 'int', value: protocoloAtual } },
      );
      webriOk = true;
      if (protoRows.length > 0) {
        protocoloAtualDto = buildProtocoloAtualDto(protoRows, hojeBrt);
      } else {
        alertas.push({
          nivel: 'ATENCAO',
          codigo: 'PROTOCOLO_NAO_ENCONTRADO',
          titulo: `Protocolo ${protocoloAtual} não localizado no WebRI`,
          detalhe: 'Verifique se o número pertence à recepção de títulos (PK_FlagRecepcao = 1).',
          protocolo: protocoloAtual,
        });
      }
    } catch (err) {
      avisosDegradacao.push(sanitizeDegradacaoError('Consulta do protocolo atual', err));
    }

    // Query 5 — Atos/minutas vinculados ao protocolo em tblWRIAtosTitulos + tblWRIAtos + tblWRIVersoesExtratos
    // (detecta minutas S/Registro e também confirma atos reais registrados quando tblWRITitulos.QtdAtos = 0, ex.: 600237/626601)
    if (protocoloAtualDto) {
      try {
        const minutaRows = await queryable.query(
          `${SQL_HEADER}
SELECT TOP (25)
  a.PK_Id AS atoId,
  r.PK_Num_Livro AS matricula,
  a.PK_SeqAto AS seqAto,
  NULLIF(LTRIM(RTRIM(ISNULL(a.CompleAto, ''))), '') AS compleAto,
  a.DataAto AS dataAto,
  a.DataDigitacao AS dataDigitacao,
  a.Impresso AS impresso,
  ISNULL(a.ValorTotAtoTotal, 0) AS valorAtoTotal,
  neg.negocioId AS negocioId,
  neg.negocioNome AS negocioNome,
  neg.tipoAtoPrefix AS tipoAtoPrefix,
  neg.codigoSrei AS codigoSrei,
  v.Versao AS versao,
  v.Data AS dataVersao,
  v.FK_tblWRIUsuarios_Confere AS usuarioConfere,
  v.FK_tblWRIUsuarios_Verifica AS usuarioVerifica,
  v.FK_tblWRIUsuarios_Registra AS usuarioRegistra,
  v.textoPuro AS textoPuro
FROM dbo.tblWRIAtosTitulos at WITH (NOLOCK)
INNER JOIN dbo.tblWRIAtos a WITH (NOLOCK) ON a.PK_Id = at.FK_tblWRIAtos_Id
INNER JOIN dbo.tblWRIReal r WITH (NOLOCK) ON r.PK_Id = a.FK_tblWRIReal_Id
OUTER APPLY (
  SELECT TOP (1)
    n.PK_Id AS negocioId,
    NULLIF(LTRIM(RTRIM(ISNULL(n.Negocio, ''))), '') AS negocioNome,
    NULLIF(LTRIM(RTRIM(ISNULL(ta.Tipo, ''))), '') AS tipoAtoPrefix,
    NULLIF(LTRIM(RTRIM(ISNULL(n.CodigoNegocioSREI, ''))), '') AS codigoSrei
  FROM dbo.tblWRIAtosNegocios an WITH (NOLOCK)
  INNER JOIN dbo.tblWRINegocios n WITH (NOLOCK) ON n.PK_Id = an.FK_tblWRINegocios_Id
  LEFT JOIN dbo.tblWRITipoAtos ta WITH (NOLOCK) ON ta.PK_Id = n.FK_tblWRITipoatos_id
  WHERE an.FK_tblWRIAtos_Id = a.PK_Id
  ORDER BY an.PK_ID ASC
) neg
OUTER APPLY (
  SELECT TOP (1)
    ve.Versao, ve.Data,
    ve.FK_tblWRIUsuarios_Confere, ve.FK_tblWRIUsuarios_Verifica, ve.FK_tblWRIUsuarios_Registra,
    LEFT(ISNULL(ve.TextoPuro_NVARCHAR, N''), 24000) AS textoPuro
  FROM dbo.tblWRIVersoesExtratos ve WITH (NOLOCK)
  WHERE ve.FK_tblWRIAtos_Id = a.PK_Id
  ORDER BY ve.Versao DESC, ve.PK_Id DESC
) v
WHERE at.FK_tblWRIRecepcaoFlagRecepcao = 1
  AND at.FK_tblWRIRecepcaoRecepcao = @Proto
ORDER BY r.PK_Num_Livro ASC, a.PK_SeqAto ASC, a.PK_Id ASC;`,
          { Proto: { type: 'int', value: protocoloAtual } },
        );

        const minutas: WebriMinutaProtocoloDTO[] = [];
        const atosEditorWebri: WebriAtoEditorDTO[] = [];
        let somaValorMinutas = 0;
        let qtdAtosRegistradosWebri = 0;
        for (const row of minutaRows) {
          const atoId = toOptInt(row.atoId);
          const matricula = parsePositiveInt(row.matricula, 9_999_999);
          const seqAto = toOptInt(row.seqAto);
          const dataAtoValid = sanitizeWebriDateTimeBrt(row.dataAto);
          if (atoId !== null && matricula !== null && seqAto !== null) {
            atosEditorWebri.push(
              mapRowToAtoEditorDto(row, atoId, matricula, seqAto, dataAtoValid),
            );
          }
          if (dataAtoValid) {
            qtdAtosRegistradosWebri += 1;
            continue;
          }
          if (atoId === null || matricula === null || seqAto === null) continue;
          const valorAtoTotal = Math.max(0, toOptNumber(row.valorAtoTotal));
          somaValorMinutas += valorAtoTotal;
          minutas.push({
            atoId,
            matricula,
            seqAto,
            compleAto: toOptString(row.compleAto),
            dataDigitacao: sanitizeWebriDateTimeBrt(row.dataDigitacao),
            dataVersao: sanitizeWebriDateTimeBrt(row.dataVersao),
            versao: toOptInt(row.versao),
            impresso: toBool(row.impresso),
            valorAtoTotal,
            conferido: toOptInt(row.usuarioConfere) !== null,
            verificado: toOptInt(row.usuarioVerifica) !== null,
            registradoUsuario: toOptInt(row.usuarioRegistra) !== null,
          });
        }

        const valorTotalMinutas = Number(somaValorMinutas.toFixed(2));
        const valorComplementoPendente = Math.max(
          0,
          Number((valorTotalMinutas - protocoloAtualDto.financeiro.saldoDisponivel).toFixed(2)),
        );
        const financeiroAtualizado: WebriFinanceiroProtocoloDTO = {
          ...protocoloAtualDto.financeiro,
          valorTotalMinutas,
          valorComplementoPendente,
        };
        const situacaoCorrigida =
          protocoloAtualDto.situacao !== 'CANCELADO' &&
          protocoloAtualDto.situacao !== 'REGISTRADO' &&
          protocoloAtualDto.dataUltimoRegistro !== null &&
          qtdAtosRegistradosWebri > 0 &&
          minutas.length === 0
            ? 'REGISTRADO'
            : protocoloAtualDto.situacao;
        const qtdAtosFinal = Math.max(protocoloAtualDto.qtdAtosTotal, qtdAtosRegistradosWebri);
        protocoloAtualDto = {
          ...protocoloAtualDto,
          situacao: situacaoCorrigida,
          qtdAtosTotal: qtdAtosFinal,
          minutasEmDigitacao: minutas,
          atosEditorWebri,
          financeiro: financeiroAtualizado,
          faseOperacionalWebri: classificarFaseOperacionalWebri(
            situacaoCorrigida,
            minutas,
            financeiroAtualizado,
          ),
        };
      } catch (err) {
        avisosDegradacao.push(sanitizeDegradacaoError('Consulta de minutas do protocolo', err));
      }
    }

    // Query 6 — Notas Devolutivas emitidas no WebRI (tblWRIAndamentos + tblWRIVersoesDevolucao)
    // Degrada silenciosamente em erro SQL 229 (SELECT pendente) sem poluir avisosDegradacao.
    if (protocoloAtualDto) {
      try {
        const notaRows = await queryable.query(
          `${SQL_HEADER}
SELECT TOP (10)
  a.PK_ID AS andamentoId,
  a.Data AS dataAndamento,
  vd.PK_Id AS versaoId,
  vd.Versao AS versao,
  vd.Numero_Devolucao AS numeroDevolucao,
  vd.Impresso AS impresso,
  vd.FK_tblWRIUsuarios_Verifica AS usuarioVerifica,
  vd.FK_tblWRIUsuarios_Confere AS usuarioConfere,
  vd.FK_tblWRIUsuarios_Devolve AS usuarioDevolve,
  LEFT(CAST(vd.TextoPuro AS NVARCHAR(MAX)), 24000) AS textoPuro,
  LEFT(CAST(vd.TextoCompletoHTML AS NVARCHAR(MAX)), 32000) AS textoCompletoHtml,
  LEFT(CAST(vd.Texto AS NVARCHAR(MAX)), 24000) AS texto
FROM dbo.tblWRIAndamentos a WITH (NOLOCK)
INNER JOIN dbo.tblWRIVersoesDevolucao vd WITH (NOLOCK)
  ON vd.FK_tblWRIAndamentos_Id = a.PK_ID
WHERE a.FK_tblWRIRecepcaoFlagRecepcao = 1
  AND a.FK_tblWRIRecepcaoRecepcao = @Proto
ORDER BY vd.Versao DESC, vd.PK_Id DESC;`,
          { Proto: { type: 'int', value: protocoloAtual } },
        );

        const seenVersoes = new Set<number>();
        const notasDevolutivasWebri: WebriNotaDevolutivaDTO[] = [];
        for (const row of notaRows) {
          const versaoId = toOptInt(row.versaoId);
          const andamentoId = toOptInt(row.andamentoId);
          if (versaoId === null || andamentoId === null || seenVersoes.has(versaoId)) continue;
          seenVersoes.add(versaoId);
          const textoLimpo = extrairTextoLimpoNotaDevolutivaWebri({
            textoPuro: toOptString(row.textoPuro),
            textoCompletoHtml: toOptString(row.textoCompletoHtml),
            texto: toOptString(row.texto),
          });
          if (!textoLimpo) continue;
          notasDevolutivasWebri.push({
            versaoId,
            andamentoId,
            versao: toOptInt(row.versao) ?? 1,
            numeroDevolucao: toOptInt(row.numeroDevolucao),
            dataDevolucao: sanitizeWebriDateTimeBrt(row.dataAndamento),
            impresso: toBool(row.impresso),
            conferido: toOptInt(row.usuarioConfere) !== null,
            verificado: toOptInt(row.usuarioVerifica) !== null,
            devolvidoUsuario: toOptInt(row.usuarioDevolve) !== null,
            textoPuro: textoLimpo.slice(0, 24000),
          });
        }

        protocoloAtualDto = {
          ...protocoloAtualDto,
          notasDevolutivasWebri,
          notasDevolutivasWebriPermissaoPendente: false,
        };
      } catch (err) {
        const sqlNumber = (err as { number?: number; originalError?: { info?: { number?: number } } })?.number
          ?? (err as { originalError?: { info?: { number?: number } } })?.originalError?.info?.number;
        const msg = err instanceof Error ? err.message : String(err ?? '');
        const isPermDenied =
          sqlNumber === 229 || /permission was denied|select permission/i.test(msg);
        if (isPermDenied) {
          protocoloAtualDto = {
            ...protocoloAtualDto,
            notasDevolutivasWebri: [],
            notasDevolutivasWebriPermissaoPendente: true,
          };
        } else {
          avisosDegradacao.push(
            sanitizeDegradacaoError('Consulta de notas devolutivas do protocolo', err),
          );
        }
      }
    }

    // Query 2 — Matrículas LV2 vinculadas ao protocolo no WebRI
    try {
      const linkRows = await queryable.query(
        `${SQL_HEADER}
SELECT DISTINCT r.PK_Num_Livro AS matricula
FROM dbo.tblWRITitulosReal tr WITH (NOLOCK)
INNER JOIN dbo.tblWRIReal r WITH (NOLOCK)
  ON r.PK_Id = tr.FK_tblWRIReal_Id
WHERE tr.FK_tblWRIRecepcaoFlagRecepcao = 1
  AND tr.FK_tblWRIRecepcaoRecepcao = @Proto
  AND r.FK_tblWRILivro_Id = 2
  AND r.PK_Num_Livro > 0;`,
        { Proto: { type: 'int', value: protocoloAtual } },
      );
      webriOk = true;
      for (const row of linkRows) {
        const mat = parsePositiveInt(row.matricula, 9_999_999);
        if (mat !== null && matriculasSet.size < MAX_MATRICULAS) {
          matriculasSet.add(mat);
        }
      }
    } catch (err) {
      avisosDegradacao.push(sanitizeDegradacaoError('Vínculo de matrículas do protocolo', err));
    }
  }

  const matriculasConsultadas = Array.from(matriculasSet);
  const matriculasDto: WebriContraditorioMatriculaDTO[] = [];
  const concorrentesDto: WebriContraditorioConcorrenteDTO[] = [];
  const outrosAtosEditorDto: WebriOutroAtoEditorMatriculaDTO[] = [];

  if (matriculasConsultadas.length > 0) {
    const matParams: Record<string, WebriContraditorioParam> = {};
    const placeholders: string[] = [];
    matriculasConsultadas.forEach((m, idx) => {
      const key = `M${idx}`;
      matParams[key] = { type: 'int', value: m };
      placeholders.push(`@${key}`);
    });
    const inClause = placeholders.join(', ');

    // Query 3 — Estado das matrículas LV2 e último ato assentado
    try {
      const matRows = await queryable.query(
        `${SQL_HEADER}
SELECT
  r.PK_Id AS pkReal,
  r.PK_Num_Livro AS matricula,
  NULLIF(LTRIM(RTRIM(ISNULL(r.PK_Compl_Num_Livro, ''))), '') AS compl,
  r.Situacao,
  r.TemContrLivro,
  r.DataBloqueio,
  r.DataBloqueioImovel,
  r.DataCancelIndisponibilidade,
  r.LivroEncerradoData,
  LTRIM(RTRIM(ISNULL(r.CodigoNacionalMatricula, ''))) AS cnm,
  ultAto.PK_SeqAto AS ultimoSeqAto,
  NULLIF(LTRIM(RTRIM(ISNULL(ultAto.CompleAto, ''))), '') AS ultimoCompleAto,
  ultAto.DataAto AS ultimaDataAto,
  ultAto.DataDigitacao AS ultimaDataDigitacao
FROM dbo.tblWRIReal r WITH (NOLOCK)
OUTER APPLY (
  SELECT TOP (1) a.PK_SeqAto, a.CompleAto, a.DataAto, a.DataDigitacao
  FROM dbo.tblWRIAtos a WITH (NOLOCK)
  WHERE a.FK_tblWRIReal_Id = r.PK_Id
    AND a.DataAto IS NOT NULL
    AND a.DataAto > '1901-12-31'
  ORDER BY a.PK_SeqAto DESC, a.CompleAto DESC, a.PK_Id DESC
) ultAto
WHERE r.FK_tblWRILivro_Id = 2
  AND r.PK_Num_Livro IN (${inClause});`,
        matParams,
      );
      webriOk = true;

      for (const r of matRows) {
        const matNum = parsePositiveInt(r.matricula, 9_999_999);
        if (matNum === null) continue;
        const dataBloqueio = sanitizeWebriDateTimeBrt(r.DataBloqueio);
        const dataBloqueioImovel = sanitizeWebriDateTimeBrt(r.DataBloqueioImovel);
        const dataCancelIndisponibilidade = sanitizeWebriDateOnly(r.DataCancelIndisponibilidade);
        const livroEncerradoData = sanitizeWebriDateTimeBrt(r.LivroEncerradoData);
        const ultimoSeqAtoWebri = toOptInt(r.ultimoSeqAto);
        const rawSiplania = ultimosAtosSiplania[String(matNum)];
        const ultimoSeqAtoSiplania =
          typeof rawSiplania === 'number' && Number.isFinite(rawSiplania)
            ? Math.trunc(rawSiplania)
            : null;
        const novoAtoAposSiplania =
          ultimoSeqAtoWebri !== null &&
          ultimoSeqAtoSiplania !== null &&
          ultimoSeqAtoWebri > ultimoSeqAtoSiplania;

        matriculasDto.push({
          matricula: matNum,
          complemento: toOptString(r.compl),
          cnm: toOptString(r.cnm),
          situacao: toOptInt(r.Situacao),
          temContrLivro: toBool(r.TemContrLivro),
          bloqueioAtivo: Boolean(dataBloqueio || dataBloqueioImovel),
          dataBloqueio,
          dataBloqueioImovel,
          dataCancelIndisponibilidade,
          encerrada: Boolean(livroEncerradoData),
          livroEncerradoData,
          ultimoSeqAtoWebri,
          ultimoCompleAtoWebri: toOptString(r.ultimoCompleAto),
          ultimaDataAtoWebri: sanitizeWebriDateTimeBrt(r.ultimaDataAto),
          ultimaDataDigitacaoWebri: sanitizeWebriDateTimeBrt(r.ultimaDataDigitacao),
          ultimoSeqAtoSiplania,
          novoAtoAposSiplania,
        });
      }
      matriculasDto.sort((a, b) => a.matricula - b.matricula);
    } catch (err) {
      avisosDegradacao.push(sanitizeDegradacaoError('Consulta de matrículas e último ato', err));
    }

    // Query 4 — Protocolos concorrentes / contraditório ao vivo
    try {
      const compParams: Record<string, WebriContraditorioParam> = {
        ...matParams,
        Proto: { type: 'int', value: protocoloAtual ?? 0 },
      };
      const compRows = await queryable.query(
        `${SQL_HEADER}
SELECT TOP (60)
  r.PK_Num_Livro AS matricula,
  rec.PK_Recepcao AS protocolo,
  rec.NumPrenotacao AS numPrenotacao,
  LTRIM(RTRIM(ISNULL(rec.ProtocoloEntidade, ''))) AS protocoloCentral,
  rec.DtRecep,
  rec.DtPrenotacao,
  rec.TipoPrenotacao,
  tp.TipoPrenotacao AS tipoPrenotacaoDesc,
  tp.NuncaExpira,
  tp.Prenota,
  tp.Duvida,
  rec.DtExpiraPrn,
  rec.DtExpiraReentrada,
  rec.DataUltimaReentrada,
  rec.DtCancelamento,
  rec.FlagCancelamento,
  rec.FlagCancelPedPArte,
  rec.FlagRetirada,
  rec.FlagExpiraPrn,
  rec.DtParalisacao,
  rec.DtEnvioJudicial,
  rec.DtCancelJudicial,
  t.DtRetirada,
  t.DtDevolucao,
  t.DataUltimoRegistro,
  t.QtdAtos
FROM dbo.tblWRIReal r WITH (NOLOCK)
INNER JOIN dbo.tblWRITitulosReal tr WITH (NOLOCK)
  ON tr.FK_tblWRIReal_Id = r.PK_Id
INNER JOIN dbo.tblWRITitulos t WITH (NOLOCK)
  ON t.FK_tblWRIRecepcaoFlagRecepcao = tr.FK_tblWRIRecepcaoFlagRecepcao
 AND t.FK_tblWRIRecepcaoRecepcao = tr.FK_tblWRIRecepcaoRecepcao
 AND t.PK_SeqTitulo = tr.PK_SeqTitulo
INNER JOIN dbo.tblWRIRecepcao rec WITH (NOLOCK)
  ON rec.PK_FlagRecepcao = t.FK_tblWRIRecepcaoFlagRecepcao
 AND rec.PK_Recepcao = t.FK_tblWRIRecepcaoRecepcao
LEFT JOIN dbo.tblWRITipoPrenotacao tp WITH (NOLOCK)
  ON tp.PK_ID = rec.TipoPrenotacao
WHERE r.FK_tblWRILivro_Id = 2
  AND r.PK_Num_Livro IN (${inClause})
  AND rec.PK_FlagRecepcao = 1
  AND (@Proto = 0 OR rec.PK_Recepcao <> @Proto)
  AND (
    (
      rec.DtCancelamento IS NULL
      AND ISNULL(rec.FlagCancelamento, 'N') <> 'S'
      AND t.DataUltimoRegistro IS NULL
      AND (
        rec.DtExpiraPrn IS NULL
        OR rec.DtExpiraPrn >= CAST(GETDATE() AS date)
        OR (rec.DtExpiraReentrada IS NOT NULL AND rec.DtExpiraReentrada >= CAST(GETDATE() AS date))
        OR ISNULL(tp.NuncaExpira, 0) = 1
      )
    )
    OR rec.DtRecep >= DATEADD(DAY, -7, GETDATE())
  )
ORDER BY rec.PK_Recepcao DESC;`,
        compParams,
      );
      webriOk = true;

      // Deduplicação obrigatória por (matricula, protocolo): tblWRITitulosReal pode retornar múltiplas linhas.
      const dedup = new Map<string, Record<string, unknown>[]>();
      for (const row of compRows) {
        const mat = parsePositiveInt(row.matricula, 9_999_999);
        const proto = parsePositiveInt(row.protocolo);
        if (mat === null || proto === null) continue;
        if (protocoloAtual !== null && proto === protocoloAtual) continue;
        const key = `${mat}:${proto}`;
        const list = dedup.get(key);
        if (list) list.push(row);
        else dedup.set(key, [row]);
      }

      for (const [key, group] of dedup.entries()) {
        const [matStr, protoStr] = key.split(':');
        const mat = Number(matStr);
        const proto = Number(protoStr);
        const first = group[0];

        const flagCancelamento = group.some((g) => normalizeCharFlag(g.FlagCancelamento));
        const flagCancelPedParte = group.some((g) => normalizeCharFlag(g.FlagCancelPedPArte));
        const flagRetirada = group.some((g) => normalizeCharFlag(g.FlagRetirada));
        const flagExpiraPrn = group.some((g) => normalizeCharFlag(g.FlagExpiraPrn));
        const nuncaExpira = toBool(first.NuncaExpira);
        const duvida = toBool(first.Duvida);
        const tipoPrenotacao = toOptInt(first.TipoPrenotacao);
        const dtRecep = sanitizeWebriDateTimeBrt(first.DtRecep);
        const dtPrenotacao = sanitizeWebriDateTimeBrt(first.DtPrenotacao);
        const dtExpiraPrn = sanitizeWebriDateOnly(first.DtExpiraPrn);
        const dtExpiraReentrada = sanitizeWebriDateOnly(first.DtExpiraReentrada);
        const dtCancelamento = sanitizeWebriDateTimeBrt(first.DtCancelamento);
        const dtParalisacao = sanitizeWebriDateTimeBrt(first.DtParalisacao);
        const dtEnvioJudicial = sanitizeWebriDateTimeBrt(first.DtEnvioJudicial);
        const dtCancelJudicial = sanitizeWebriDateTimeBrt(first.DtCancelJudicial);

        let dtRetirada: string | null = null;
        let dtDevolucao: string | null = null;
        let dataUltimoRegistro: string | null = null;
        let qtdAtosTotal = 0;
        let linhasRegistradas = 0;

        for (const g of group) {
          dtRetirada = pickLaterIso(dtRetirada, sanitizeWebriDateOnly(g.DtRetirada));
          dtDevolucao = pickLaterIso(dtDevolucao, sanitizeWebriDateOnly(g.DtDevolucao));
          const dReg = sanitizeWebriDateTimeBrt(g.DataUltimoRegistro);
          if (dReg) {
            linhasRegistradas++;
            dataUltimoRegistro = pickLaterIso(dataUltimoRegistro, dReg);
          }
          qtdAtosTotal += Math.max(0, toOptInt(g.QtdAtos) ?? 0);
        }

        // Mantém ativa se qualquer linha do título ainda não foi registrada
        const allTitulosRegistrados = linhasRegistradas === group.length && qtdAtosTotal > 0;
        const situacao = classifySituacao({
          flagCancelamento,
          flagCancelPedParte,
          dtCancelamento,
          dtCancelJudicial,
          allTitulosRegistrados,
          qtdAtosTotal,
          flagExpiraPrn,
          nuncaExpira,
          dtExpiraPrn,
          dtExpiraReentrada,
          dtParalisacao,
          dtEnvioJudicial,
          duvida,
          flagRetirada,
          dtRetirada,
          dtDevolucao,
          hojeBrt,
        });

        const ativo =
          situacao === 'ABERTO' ||
          situacao === 'RETIRADO_EM_EXIGENCIA' ||
          situacao === 'PARALISADO_OU_JUDICIAL';

        const relacaoComAtual: WebriContraditorioConcorrenteDTO['relacaoComAtual'] =
          protocoloAtual !== null
            ? proto < protocoloAtual
              ? 'ANTERIOR_PRIORITARIO'
              : 'POSTERIOR_CONCORRENTE'
            : 'CONCORRENTE';

        const dtRecepMs = parseIsoEpochMs(dtRecep);
        const entrouAposRoboSiplania = Boolean(
          roboMs !== null && dtRecepMs !== null && dtRecepMs > roboMs,
        );

        const tipoEspecialBloqueio =
          (tipoPrenotacao !== null && TIPOS_PRENOTACAO_BLOQUEIO.has(tipoPrenotacao)) ||
          duvida ||
          Boolean(dtParalisacao) ||
          Boolean(dtEnvioJudicial);

        concorrentesDto.push({
          matricula: mat,
          protocolo: proto,
          numPrenotacao: toOptInt(first.numPrenotacao),
          protocoloEntidade: toOptString(first.protocoloCentral),
          situacao,
          ativo,
          relacaoComAtual,
          tipoPrenotacao,
          tipoPrenotacaoDesc: toOptString(first.tipoPrenotacaoDesc),
          tipoEspecialBloqueio,
          dtRecep,
          dtPrenotacao,
          dtExpiraPrn,
          dtExpiraReentrada,
          dtRetirada,
          dtDevolucao,
          dataUltimoRegistro,
          entrouAposRoboSiplania,
        });
      }

      concorrentesDto.sort((a, b) => {
        if (a.ativo !== b.ativo) return a.ativo ? -1 : 1;
        if (a.entrouAposRoboSiplania !== b.entrouAposRoboSiplania) {
          return a.entrouAposRoboSiplania ? -1 : 1;
        }
        return b.protocolo - a.protocolo;
      });
    } catch (err) {
      avisosDegradacao.push(sanitizeDegradacaoError('Consulta de protocolos concorrentes', err));
    }

    // Query 7 — Outros atos em elaboração (minutas sem registro) no Editor WebRI nas matrículas consultadas
    // (100% Read-Only, sem tblWRIUsuarios, zero novos GRANTs — apenas tabelas já autorizadas nas Queries 3 e 5)
    try {
      const atosEditorParams: Record<string, WebriContraditorioParam> = {
        ...matParams,
        Proto: { type: 'int', value: protocoloAtual ?? 0 },
      };
      const outrosAtosRows = await queryable.query(
        `${SQL_HEADER}
SELECT TOP (40)
  a.PK_Id AS atoId,
  r.PK_Num_Livro AS matricula,
  a.PK_SeqAto AS seqAto,
  NULLIF(LTRIM(RTRIM(ISNULL(a.CompleAto, ''))), '') AS compleAto,
  a.DataDigitacao AS dataDigitacao,
  a.Impresso AS impresso,
  neg.negocioNome AS negocioNome,
  neg.tipoAtoPrefix AS tipoAtoPrefix,
  v.Versao AS versao,
  v.Data AS dataVersao,
  atVinculo.protocoloVinculado AS protocoloVinculado
FROM dbo.tblWRIReal r WITH (NOLOCK)
INNER JOIN dbo.tblWRIAtos a WITH (NOLOCK)
  ON a.FK_tblWRIReal_Id = r.PK_Id
OUTER APPLY (
  SELECT TOP (1)
    at.FK_tblWRIRecepcaoRecepcao AS protocoloVinculado
  FROM dbo.tblWRIAtosTitulos at WITH (NOLOCK)
  WHERE at.FK_tblWRIAtos_Id = a.PK_Id
    AND at.FK_tblWRIRecepcaoFlagRecepcao = 1
  ORDER BY at.FK_tblWRIRecepcaoRecepcao DESC
) atVinculo
OUTER APPLY (
  SELECT TOP (1)
    NULLIF(LTRIM(RTRIM(ISNULL(n.Negocio, ''))), '') AS negocioNome,
    NULLIF(LTRIM(RTRIM(ISNULL(ta.Tipo, ''))), '') AS tipoAtoPrefix
  FROM dbo.tblWRIAtosNegocios an WITH (NOLOCK)
  INNER JOIN dbo.tblWRINegocios n WITH (NOLOCK) ON n.PK_Id = an.FK_tblWRINegocios_Id
  LEFT JOIN dbo.tblWRITipoAtos ta WITH (NOLOCK) ON ta.PK_Id = n.FK_tblWRITipoatos_id
  WHERE an.FK_tblWRIAtos_Id = a.PK_Id
  ORDER BY an.PK_ID ASC
) neg
OUTER APPLY (
  SELECT TOP (1)
    ve.Versao, ve.Data
  FROM dbo.tblWRIVersoesExtratos ve WITH (NOLOCK)
  WHERE ve.FK_tblWRIAtos_Id = a.PK_Id
  ORDER BY ve.Versao DESC, ve.PK_Id DESC
) v
WHERE r.FK_tblWRILivro_Id = 2
  AND r.PK_Num_Livro IN (${inClause})
  AND (a.DataAto IS NULL OR a.DataAto <= '1901-12-31')
  AND NOT EXISTS (
    SELECT 1
    FROM dbo.tblWRIAtosTitulos atAtual WITH (NOLOCK)
    WHERE atAtual.FK_tblWRIAtos_Id = a.PK_Id
      AND atAtual.FK_tblWRIRecepcaoFlagRecepcao = 1
      AND @Proto > 0
      AND atAtual.FK_tblWRIRecepcaoRecepcao = @Proto
  )
ORDER BY r.PK_Num_Livro ASC, a.PK_SeqAto ASC, a.PK_Id ASC;`,
        atosEditorParams,
      );

      const atoIdsProprios = new Set<number>();
      for (const m of protocoloAtualDto?.minutasEmDigitacao ?? []) atoIdsProprios.add(m.atoId);
      for (const e of protocoloAtualDto?.atosEditorWebri ?? []) atoIdsProprios.add(e.atoId);
      const seenOutroAtoId = new Set<number>();

      for (const row of outrosAtosRows) {
        const atoId = toOptInt(row.atoId);
        const matricula = parsePositiveInt(row.matricula, 9_999_999);
        const seqAto = toOptInt(row.seqAto);
        if (atoId === null || matricula === null || seqAto === null) continue;
        if (seenOutroAtoId.has(atoId) || atoIdsProprios.has(atoId)) continue;
        const protocoloVinculado = parsePositiveInt(row.protocoloVinculado);
        if (protocoloAtual !== null && protocoloVinculado === protocoloAtual) continue;
        seenOutroAtoId.add(atoId);

        const compleAto = toOptString(row.compleAto);
        const tipoAtoPrefix = toOptString(row.tipoAtoPrefix);
        outrosAtosEditorDto.push({
          atoId,
          matricula,
          seqAto,
          compleAto,
          tipoAtoPrefix,
          codigoAto: formatCodigoAtoEditor(tipoAtoPrefix, seqAto, compleAto),
          negocioNome: toOptString(row.negocioNome),
          protocoloVinculado,
          dataDigitacao: sanitizeWebriDateTimeBrt(row.dataDigitacao),
          dataVersao: sanitizeWebriDateTimeBrt(row.dataVersao),
          versao: toOptInt(row.versao),
          impresso: toBool(row.impresso),
        });
      }

      outrosAtosEditorDto.sort((a, b) => {
        if (a.matricula !== b.matricula) return a.matricula - b.matricula;
        if (a.seqAto !== b.seqAto) return a.seqAto - b.seqAto;
        return a.atoId - b.atoId;
      });
    } catch (err) {
      avisosDegradacao.push(
        sanitizeDegradacaoError('Consulta de outros atos no Editor WebRI', err),
      );
    }
  }

  // Avaliação determinística do semáforo e alertas
  let hasCritico = false;
  let hasAtencao = avisosDegradacao.length > 0;

  if (protocoloAtualDto) {
    if (protocoloAtualDto.situacao === 'CANCELADO') {
      hasCritico = true;
      alertas.push({
        nivel: 'CRITICO',
        codigo: 'PROTOCOLO_CANCELADO',
        titulo: `Protocolo ${protocoloAtualDto.protocolo} está CANCELADO no WebRI`,
        detalhe: protocoloAtualDto.dtCancelamento
          ? `Cancelamento registrado em ${formatDateBrFromIso(protocoloAtualDto.dtCancelamento)}.`
          : 'Flag de cancelamento ativa no WebRI.',
        protocolo: protocoloAtualDto.protocolo,
      });
    } else if (protocoloAtualDto.situacao === 'EXPIRADO') {
      const dtExpiraEfetiva = resolverDataExpiraEfetivaWebri(
        protocoloAtualDto.dtExpiraPrn,
        protocoloAtualDto.dtExpiraReentrada,
      );
      hasCritico = true;
      alertas.push({
        nivel: 'CRITICO',
        codigo: 'PROTOCOLO_EXPIRADO',
        titulo: `Prenotação ${protocoloAtualDto.protocolo} EXPIRADA`,
        detalhe: dtExpiraEfetiva
          ? `Validade encerrada em ${formatDateBrFromIso(dtExpiraEfetiva)}.`
          : 'Flag de expiração de prenotação ativa no WebRI.',
        protocolo: protocoloAtualDto.protocolo,
      });
    } else if (protocoloAtualDto.situacao === 'REGISTRADO') {
      hasCritico = true;
      alertas.push({
        nivel: 'CRITICO',
        codigo: 'PROTOCOLO_JA_REGISTRADO',
        titulo: `Protocolo ${protocoloAtualDto.protocolo} já consta como REGISTRADO`,
        detalhe: `${protocoloAtualDto.qtdAtosTotal} ato(s) contabilizado(s)${
          protocoloAtualDto.dataUltimoRegistro
            ? ` em ${formatDateBrFromIso(protocoloAtualDto.dataUltimoRegistro)}`
            : ''
        }.`,
        protocolo: protocoloAtualDto.protocolo,
      });
    } else if (protocoloAtualDto.situacao === 'PARALISADO_OU_JUDICIAL') {
      hasAtencao = true;
      alertas.push({
        nivel: 'ATENCAO',
        codigo: 'PROTOCOLO_PARALISADO_JUDICIAL',
        titulo: `Protocolo ${protocoloAtualDto.protocolo} com paralisação ou trâmite judicial`,
        detalhe:
          protocoloAtualDto.obsParalisacao ||
          'Confira o andamento de dúvida/paralisação diretamente no WebRI antes de decidir.',
        protocolo: protocoloAtualDto.protocolo,
      });
    } else if (protocoloAtualDto.situacao === 'RETIRADO_EM_EXIGENCIA') {
      hasAtencao = true;
      alertas.push({
        nivel: 'ATENCAO',
        codigo: 'PROTOCOLO_RETIRADO_EXIGENCIA',
        titulo: `Protocolo ${protocoloAtualDto.protocolo} consta como retirado / em exigência`,
        detalhe: protocoloAtualDto.dtDevolucao
          ? `Última devolução em ${formatDateBrFromIso(protocoloAtualDto.dtDevolucao)}.`
          : 'Confirme eventual reentrada e prazo de prenotação no WebRI.',
        protocolo: protocoloAtualDto.protocolo,
      });
    } else if (protocoloAtualDto.faseOperacionalWebri === 'AGUARDANDO_COMPLEMENTO_DEPOSITO') {
      alertas.push({
        nivel: 'INFO',
        codigo: 'AGUARDANDO_COMPLEMENTO_DEPOSITO',
        titulo: 'Qualificado no WebRI — aguardando complemento de depósito (pagamento)',
        detalhe: `Custas dos atos: ${formatBrlSimple(protocoloAtualDto.financeiro.valorTotalMinutas)} · Saldo em depósito: ${formatBrlSimple(protocoloAtualDto.financeiro.saldoDisponivel)} · Complemento pendente: ${formatBrlSimple(protocoloAtualDto.financeiro.valorComplementoPendente)}.`,
        protocolo: protocoloAtualDto.protocolo,
      });
    }
  } else if (protocoloAtual !== null && webriOk) {
    hasAtencao = true;
  }

  if (matriculasConsultadas.length === 0) {
    hasAtencao = true;
    alertas.push({
      nivel: 'ATENCAO',
      codigo: 'SEM_MATRICULA_LV2',
      titulo: 'Nenhuma matrícula LV2 vinculada para checagem de contraditório',
      detalhe: 'Vincule ou informe a matrícula no WebRI para verificar protocolos concorrentes.',
    });
  }

  for (const m of matriculasDto) {
    if (m.encerrada) {
      hasCritico = true;
      alertas.push({
        nivel: 'CRITICO',
        codigo: 'MATRICULA_ENCERRADA',
        titulo: `Matrícula ${m.matricula} consta como ENCERRADA`,
        detalhe: m.livroEncerradoData
          ? `Encerramento registrado em ${formatDateBrFromIso(m.livroEncerradoData)}.`
          : 'Verifique matrícula de destino antes de prosseguir.',
        matricula: m.matricula,
      });
    }
    if (m.bloqueioAtivo) {
      hasCritico = true;
      alertas.push({
        nivel: 'CRITICO',
        codigo: 'MATRICULA_BLOQUEADA',
        titulo: `Matrícula ${m.matricula} possui BLOQUEIO ativo no WebRI`,
        detalhe: `Bloqueio em ${formatDateBrFromIso(m.dataBloqueio || m.dataBloqueioImovel)}.`,
        matricula: m.matricula,
      });
    }
    if (m.novoAtoAposSiplania) {
      hasCritico = true;
      alertas.push({
        nivel: 'CRITICO',
        codigo: 'NOVO_ATO_APOS_SIPLANIA',
        titulo: `Novo ato detectado na Matrícula ${m.matricula} após o SiplanIA`,
        detalhe: `WebRI está na sequência ${m.ultimoSeqAtoWebri} enquanto o SiplanIA registra ${m.ultimoSeqAtoSiplania}. Releia a matrícula atualizada.`,
        matricula: m.matricula,
      });
    }
    if (m.temContrLivro && !m.bloqueioAtivo) {
      hasAtencao = true;
      alertas.push({
        nivel: 'ATENCAO',
        codigo: 'MATRICULA_CONTRADITORIO_LIVRO',
        titulo: `Sinalização de contraditório no livro na Matrícula ${m.matricula}`,
        detalhe: 'Confira averbações, indisponibilidades e prenotações em curso no WebRI.',
        matricula: m.matricula,
      });
    }
  }

  for (const c of concorrentesDto) {
    if (c.entrouAposRoboSiplania && (c.ativo || c.situacao === 'REGISTRADO')) {
      hasCritico = true;
      alertas.push({
        nivel: 'CRITICO',
        codigo: 'NOVO_PROTOCOLO_POS_ROBO',
        titulo: `Protocolo ${c.protocolo} ingressou na Mat. ${c.matricula} APÓS o robô do SiplanIA`,
        detalhe: `Entrada em ${formatDateBrFromIso(c.dtRecep)} (${c.tipoPrenotacaoDesc || c.situacao}). Janela cega horária detectada ao vivo.`,
        matricula: c.matricula,
        protocolo: c.protocolo,
      });
    } else if (c.ativo && c.tipoEspecialBloqueio) {
      hasCritico = true;
      alertas.push({
        nivel: 'CRITICO',
        codigo: 'CONCORRENTE_BLOQUEIO_INDISP',
        titulo: `Bloqueio/Indisponibilidade/Dúvida ${c.protocolo} na Mat. ${c.matricula}`,
        detalhe: `${c.tipoPrenotacaoDesc || 'Restrição especial'} em aberto (entrada: ${formatDateBrFromIso(c.dtRecep)}).`,
        matricula: c.matricula,
        protocolo: c.protocolo,
      });
    } else if (c.ativo && c.relacaoComAtual === 'ANTERIOR_PRIORITARIO') {
      hasCritico = true;
      alertas.push({
        nivel: 'CRITICO',
        codigo: 'CONCORRENTE_ANTERIOR_PRIORITARIO',
        titulo: `Protocolo anterior ${c.protocolo} em aberto na Mat. ${c.matricula}`,
        detalhe: `Precedência legal (LRP arts. 186 e 191). Situação: ${c.situacao} · entrada: ${formatDateBrFromIso(c.dtRecep)}.`,
        matricula: c.matricula,
        protocolo: c.protocolo,
      });
    } else if (c.ativo && c.relacaoComAtual === 'POSTERIOR_CONCORRENTE') {
      hasAtencao = true;
      alertas.push({
        nivel: 'ATENCAO',
        codigo: 'CONCORRENTE_POSTERIOR',
        titulo: `Protocolo posterior ${c.protocolo} na fila da Mat. ${c.matricula}`,
        detalhe: `${c.tipoPrenotacaoDesc || c.situacao} · entrada em ${formatDateBrFromIso(c.dtRecep)}.`,
        matricula: c.matricula,
        protocolo: c.protocolo,
      });
    }
  }

  // Alerta estritamente informativo (INFO): jamais eleva semáforo nem impede a redação
  if (outrosAtosEditorDto.length > 0) {
    const porMatricula = new Map<number, WebriOutroAtoEditorMatriculaDTO[]>();
    for (const oa of outrosAtosEditorDto) {
      const list = porMatricula.get(oa.matricula);
      if (list) list.push(oa);
      else porMatricula.set(oa.matricula, [oa]);
    }
    for (const [matNum, lista] of porMatricula.entries()) {
      const resumoItens = lista.map((oa) => {
        const extra: string[] = [];
        if (oa.protocoloVinculado) extra.push(`Prot. ${oa.protocoloVinculado}`);
        if (oa.negocioNome) extra.push(oa.negocioNome);
        return extra.length > 0 ? `${oa.codigoAto} (${extra.join(' · ')})` : oa.codigoAto;
      });
      alertas.push({
        nivel: 'INFO',
        codigo: 'OUTROS_ATOS_EDITOR_WEBRI',
        titulo: `Há ${lista.length === 1 ? '1 outro ato' : `${lista.length} outros atos`} em elaboração no Editor WebRI na Matrícula ${matNum}`,
        detalhe: `Atos em rascunho/minuta (sem registro definitivo): ${resumoItens.join(', ')}. Atenção: estes atos em elaboração não impedem a redação nem a qualificação do texto do ato objeto desta prenotação. Antes da lavratura definitiva, confira a numeração sequencial e a ordem cronológica de prioridade das prenotações (arts. 186 e 191 da Lei nº 6.015/1973).`,
        matricula: matNum,
      });
    }
  }

  const semaforo: SemaforoContraditorioWebri = hasCritico
    ? 'VERMELHO'
    : hasAtencao || !webriOk
    ? 'AMARELO'
    : 'VERDE';

  return {
    webriOk,
    consultadoEm,
    duracaoMs: Date.now() - startedAt,
    semaforo,
    protocoloConsultado: protocoloAtual,
    siplaniaRoboAtualizadoEm,
    matriculasConsultadas,
    protocoloAtual: protocoloAtualDto,
    matriculas: matriculasDto,
    concorrentes: concorrentesDto,
    outrosAtosEditorMatricula: outrosAtosEditorDto,
    alertas,
    avisosDegradacao,
  };
}

/**
 * Consulta em lote (1 única query SQL 100% somente leitura, ~44 ms para 100 protocolos)
 * o estágio operacional real no `SRVSQL\WEBRI` para TODAS as prenotações da fila da Mesa:
 * `REGISTRADO`, `CANCELADO`, `EXPIRADO`, `PARALISADO_OU_JUDICIAL`, `RETIRADO_EM_EXIGENCIA`,
 * `AGUARDANDO_COMPLEMENTO_DEPOSITO`, `MINUTA_PRONTA_DEPOSITO_COBERTO`, `MINUTA_EM_DIGITACAO`
 * ou `EM_ANALISE`.
 */
export async function consultarSituacaoLoteWebriReadOnly(
  rawProtocolos: Array<number | string>,
  options?: { queryable?: WebriContraditorioQueryable; now?: Date },
): Promise<Record<string, WebriResumoFilaProtocoloDTO>> {
  const uniq = new Set<number>();
  for (const raw of rawProtocolos) {
    const n = parsePositiveInt(raw);
    if (n !== null) {
      uniq.add(n);
      if (uniq.size >= 120) break;
    }
  }
  const protos = Array.from(uniq);
  if (protos.length === 0) return {};

  let queryable = options?.queryable ?? null;
  if (!queryable) {
    const pool = await getWebriContraditorioPool();
    if (!pool) return {};
    queryable = createPoolQueryable(pool);
  }

  const hojeBrt = getTodayBrtDateStr(options?.now ?? new Date());
  const params: Record<string, WebriContraditorioParam> = {};
  const placeholders: string[] = [];
  protos.forEach((p, idx) => {
    const key = `P${idx}`;
    params[key] = { type: 'int', value: p };
    placeholders.push(`@${key}`);
  });

  try {
    const [rows, matRows] = await Promise.all([
      queryable.query(
        `${SQL_HEADER}
SELECT
  rec.PK_Recepcao AS protocolo,
  rec.DtExpiraPrn,
  rec.DtExpiraReentrada,
  rec.DataUltimaReentrada,
  rec.DtCancelamento,
  rec.FlagCancelamento,
  rec.FlagCancelPedPArte,
  rec.FlagRetirada,
  rec.FlagExpiraPrn,
  rec.DtParalisacao,
  rec.DtEnvioJudicial,
  rec.DtCancelJudicial,
  rec.VlrTotalDeposito,
  rec.Saldo,
  rec.EnviarCustasArisp,
  tp.NuncaExpira,
  tp.Duvida,
  tit.QtdTitulos,
  tit.QtdTitulosReg,
  tit.QtdAtosTotal,
  tit.DtPrevisaoEntrega,
  tit.DtRetirada,
  tit.DtDevolucao,
  tit.DataUltimoRegistro,
  ISNULL(mn.QtdMinutas, 0) AS QtdMinutas,
  ISNULL(mn.QtdAtosRegistrados, 0) AS QtdAtosRegistrados,
  ISNULL(mn.SomaValorMinutas, 0) AS SomaValorMinutas
FROM dbo.tblWRIRecepcao rec WITH (NOLOCK)
LEFT JOIN dbo.tblWRITipoPrenotacao tp WITH (NOLOCK) ON tp.PK_ID = rec.TipoPrenotacao
OUTER APPLY (
  SELECT
    COUNT(*) AS QtdTitulos,
    SUM(CASE WHEN t.DataUltimoRegistro IS NOT NULL AND t.DataUltimoRegistro > '1901-12-31' THEN 1 ELSE 0 END) AS QtdTitulosReg,
    SUM(ISNULL(t.QtdAtos, 0)) AS QtdAtosTotal,
    MAX(CASE WHEN t.DtPrevisaoEntrega > '1901-12-31' THEN t.DtPrevisaoEntrega END) AS DtPrevisaoEntrega,
    MAX(CASE WHEN t.DtRetirada > '1901-12-31' THEN t.DtRetirada END) AS DtRetirada,
    MAX(CASE WHEN t.DtDevolucao > '1901-12-31' THEN t.DtDevolucao END) AS DtDevolucao,
    MAX(CASE WHEN t.DataUltimoRegistro > '1901-12-31' THEN t.DataUltimoRegistro END) AS DataUltimoRegistro
  FROM dbo.tblWRITitulos t WITH (NOLOCK)
  WHERE t.FK_tblWRIRecepcaoFlagRecepcao = rec.PK_FlagRecepcao
    AND t.FK_tblWRIRecepcaoRecepcao = rec.PK_Recepcao
) tit
OUTER APPLY (
  SELECT
    SUM(CASE WHEN a.DataAto IS NULL OR a.DataAto <= '1901-12-31' THEN 1 ELSE 0 END) AS QtdMinutas,
    SUM(CASE WHEN a.DataAto IS NOT NULL AND a.DataAto > '1901-12-31' THEN 1 ELSE 0 END) AS QtdAtosRegistrados,
    SUM(CASE WHEN a.DataAto IS NULL OR a.DataAto <= '1901-12-31' THEN ISNULL(a.ValorTotAtoTotal, 0) ELSE 0 END) AS SomaValorMinutas
  FROM dbo.tblWRIAtosTitulos at WITH (NOLOCK)
  INNER JOIN dbo.tblWRIAtos a WITH (NOLOCK) ON a.PK_Id = at.FK_tblWRIAtos_Id
  WHERE at.FK_tblWRIRecepcaoFlagRecepcao = rec.PK_FlagRecepcao
    AND at.FK_tblWRIRecepcaoRecepcao = rec.PK_Recepcao
) mn
WHERE rec.PK_FlagRecepcao = 1
  AND rec.PK_Recepcao IN (${placeholders.join(', ')});`,
        params,
      ),
      queryable
        .query(
          `${SQL_HEADER}
SELECT DISTINCT tr.FK_tblWRIRecepcaoRecepcao AS protocolo, r.PK_Num_Livro AS matricula
FROM dbo.tblWRITitulosReal tr WITH (NOLOCK)
INNER JOIN dbo.tblWRIReal r WITH (NOLOCK) ON r.PK_Id = tr.FK_tblWRIReal_Id
WHERE tr.FK_tblWRIRecepcaoFlagRecepcao = 1
  AND tr.FK_tblWRIRecepcaoRecepcao IN (${placeholders.join(', ')})
  AND r.FK_tblWRILivro_Id = 2
  AND r.PK_Num_Livro > 0
UNION
SELECT DISTINCT at.FK_tblWRIRecepcaoRecepcao AS protocolo, r.PK_Num_Livro AS matricula
FROM dbo.tblWRIAtosTitulos at WITH (NOLOCK)
INNER JOIN dbo.tblWRIAtos a WITH (NOLOCK) ON a.PK_Id = at.FK_tblWRIAtos_Id
INNER JOIN dbo.tblWRIReal r WITH (NOLOCK) ON r.PK_Id = a.FK_tblWRIReal_Id
WHERE at.FK_tblWRIRecepcaoFlagRecepcao = 1
  AND at.FK_tblWRIRecepcaoRecepcao IN (${placeholders.join(', ')})
  AND r.FK_tblWRILivro_Id = 2
  AND r.PK_Num_Livro > 0;`,
          params,
        )
        .catch(() => [] as Record<string, unknown>[]),
    ]);

    const matsByProto = new Map<number, number[]>();
    for (const mr of matRows) {
      const p = parsePositiveInt(mr.protocolo);
      const m = parsePositiveInt(mr.matricula, 9_999_999);
      if (p === null || m === null) continue;
      const list = matsByProto.get(p) ?? [];
      if (!list.includes(m)) list.push(m);
      matsByProto.set(p, list);
    }
    for (const list of matsByProto.values()) {
      list.sort((a, b) => a - b);
    }

    const out: Record<string, WebriResumoFilaProtocoloDTO> = {};
    for (const r of rows) {
      const protocolo = parsePositiveInt(r.protocolo);
      if (protocolo === null) continue;
      const qtdTitulos = Math.max(0, toOptInt(r.QtdTitulos) ?? 0);
      const qtdTitulosReg = Math.max(0, toOptInt(r.QtdTitulosReg) ?? 0);
      const qtdAtosTotal = Math.max(0, toOptInt(r.QtdAtosTotal) ?? 0);
      const qtdAtosRegistrados = Math.max(0, toOptInt(r.QtdAtosRegistrados) ?? 0);
      const qtdMinutasSemRegistro = Math.max(0, toOptInt(r.QtdMinutas) ?? 0);

      const dtExpiraPrn = sanitizeWebriDateOnly(r.DtExpiraPrn);
      const dtExpiraReentrada = sanitizeWebriDateOnly(r.DtExpiraReentrada);
      const dataUltimaReentrada = sanitizeWebriDateTimeBrt(r.DataUltimaReentrada);
      const dtPrevisaoEntrega = sanitizeWebriDateOnly(r.DtPrevisaoEntrega);
      const dtDevolucao = sanitizeWebriDateOnly(r.DtDevolucao);
      const dtRetirada = sanitizeWebriDateOnly(r.DtRetirada);
      const dataUltimoRegistro = sanitizeWebriDateTimeBrt(r.DataUltimoRegistro);
      const dtCancelamento = sanitizeWebriDateTimeBrt(r.DtCancelamento);
      const dtCancelJudicial = sanitizeWebriDateTimeBrt(r.DtCancelJudicial);
      const dtParalisacao = sanitizeWebriDateTimeBrt(r.DtParalisacao);
      const dtEnvioJudicial = sanitizeWebriDateTimeBrt(r.DtEnvioJudicial);

      const situacao = classifySituacao({
        flagCancelamento: normalizeCharFlag(r.FlagCancelamento),
        flagCancelPedParte: normalizeCharFlag(r.FlagCancelPedPArte),
        dtCancelamento,
        dtCancelJudicial,
        allTitulosRegistrados: qtdTitulos > 0 && qtdTitulosReg === qtdTitulos,
        qtdAtosTotal: Math.max(qtdAtosTotal, qtdAtosRegistrados),
        flagExpiraPrn: normalizeCharFlag(r.FlagExpiraPrn),
        nuncaExpira: toBool(r.NuncaExpira),
        dtExpiraPrn,
        dtExpiraReentrada,
        dtParalisacao,
        dtEnvioJudicial,
        duvida: toBool(r.Duvida),
        flagRetirada: normalizeCharFlag(r.FlagRetirada),
        dtRetirada,
        dtDevolucao,
        hojeBrt,
      });

      const valorTotalDeposito = toOptNumber(r.VlrTotalDeposito);
      const saldoDisponivel = Math.max(0, toOptNumber(r.Saldo));
      const valorTotalMinutas = Math.max(0, toOptNumber(r.SomaValorMinutas));
      const valorComplementoPendente = Math.max(
        0,
        Number((valorTotalMinutas - saldoDisponivel).toFixed(2)),
      );
      const enviarCustasArisp = toBool(r.EnviarCustasArisp);

      let faseOperacionalWebri: Exclude<FaseOperacionalProtocoloWebri, 'NAO_ENCONTRADO'>;
      if (situacao !== 'ABERTO') {
        faseOperacionalWebri = situacao;
      } else if (qtdMinutasSemRegistro > 0) {
        if (valorTotalMinutas > 0) {
          faseOperacionalWebri =
            valorComplementoPendente > 0
              ? 'AGUARDANDO_COMPLEMENTO_DEPOSITO'
              : 'MINUTA_PRONTA_DEPOSITO_COBERTO';
        } else {
          faseOperacionalWebri = 'MINUTA_EM_DIGITACAO';
        }
      } else {
        faseOperacionalWebri = 'EM_ANALISE';
      }

      out[String(protocolo)] = {
        protocolo,
        situacao,
        faseOperacionalWebri,
        qtdMinutasSemRegistro,
        qtdAtosRegistrados: Math.max(qtdAtosTotal, qtdAtosRegistrados),
        valorTotalDeposito,
        saldoDisponivel,
        valorTotalMinutas,
        valorComplementoPendente,
        enviarCustasArisp,
        dtExpiraPrn,
        dtExpiraReentrada,
        dataUltimaReentrada,
        dtPrevisaoEntrega,
        dtDevolucao,
        dataUltimoRegistro,
        ...(matsByProto.has(protocolo)
          ? { matriculasWebri: matsByProto.get(protocolo)!.map(String) }
          : {}),
      };
    }
    return out;
  } catch {
    return {};
  }
}

/**
 * Consulta somente leitura as matrículas LV2 oficialmente vinculadas ao protocolo no `SRVSQL\WEBRI`
 * via `tblWRITitulosReal` (vínculo da recepção) e `tblWRIAtosTitulos` (minutas/atos lavrados).
 */
export async function consultarMatriculasProtocoloWebriReadOnly(
  rawProtocolo: number | string,
  options?: { queryable?: WebriContraditorioQueryable },
): Promise<{ vinculo: number[]; atos: number[] }> {
  const protocolo = parsePositiveInt(rawProtocolo);
  if (protocolo === null) return { vinculo: [], atos: [] };

  let queryable = options?.queryable ?? null;
  if (!queryable) {
    const pool = await getWebriContraditorioPool();
    if (!pool) return { vinculo: [], atos: [] };
    queryable = createPoolQueryable(pool);
  }

  try {
    const [vinculoRows, atoRows] = await Promise.all([
      queryable.query(
        `${SQL_HEADER}
SELECT DISTINCT r.PK_Num_Livro AS matricula
FROM dbo.tblWRITitulosReal tr WITH (NOLOCK)
INNER JOIN dbo.tblWRIReal r WITH (NOLOCK) ON r.PK_Id = tr.FK_tblWRIReal_Id
WHERE tr.FK_tblWRIRecepcaoFlagRecepcao = 1
  AND tr.FK_tblWRIRecepcaoRecepcao = @Proto
  AND r.FK_tblWRILivro_Id = 2
  AND r.PK_Num_Livro > 0
ORDER BY r.PK_Num_Livro ASC;`,
        { Proto: { type: 'int', value: protocolo } },
      ),
      queryable
        .query(
          `${SQL_HEADER}
SELECT DISTINCT r.PK_Num_Livro AS matricula
FROM dbo.tblWRIAtosTitulos at WITH (NOLOCK)
INNER JOIN dbo.tblWRIAtos a WITH (NOLOCK) ON a.PK_Id = at.FK_tblWRIAtos_Id
INNER JOIN dbo.tblWRIReal r WITH (NOLOCK) ON r.PK_Id = a.FK_tblWRIReal_Id
WHERE at.FK_tblWRIRecepcaoFlagRecepcao = 1
  AND at.FK_tblWRIRecepcaoRecepcao = @Proto
  AND r.FK_tblWRILivro_Id = 2
  AND r.PK_Num_Livro > 0
ORDER BY r.PK_Num_Livro ASC;`,
          { Proto: { type: 'int', value: protocolo } },
        )
        .catch(() => [] as Record<string, unknown>[]),
    ]);

    const vinculo = vinculoRows
      .map((r) => parsePositiveInt(r.matricula, 9_999_999))
      .filter((n): n is number => n !== null);
    const atos = atoRows
      .map((r) => parsePositiveInt(r.matricula, 9_999_999))
      .filter((n): n is number => n !== null);

    return {
      vinculo: Array.from(new Set(vinculo)),
      atos: Array.from(new Set(atos)),
    };
  } catch {
    return { vinculo: [], atos: [] };
  }
}

/**
 * Consulta somente leitura matrículas LV2 ativas a partir de SQL municipal de São Paulo (11 dígitos)
 * em `dbo.tblWRIImovel` + `dbo.tblWRIReal`.
 * Regra anti-área-maior: por SQL, aceita SOMENTE entre 1 e 3 matrículas distintas.
 */
export async function consultarMatriculasPorSqlWebriReadOnly(
  rawSqls: ReadonlyArray<string>,
  options?: { queryable?: WebriContraditorioQueryable },
): Promise<number[]> {
  const sqls11 = Array.from(
    new Set(
      rawSqls
        .map((s) => String(s || '').replace(/\D+/g, ''))
        .filter((d) => d.length === 11 && d !== '00000000000'),
    ),
  ).slice(0, 10);
  if (sqls11.length === 0) return [];

  let queryable = options?.queryable ?? null;
  if (!queryable) {
    const pool = await getWebriContraditorioPool();
    if (!pool) return [];
    queryable = createPoolQueryable(pool);
  }

  const params: Record<string, WebriContraditorioParam> = {};
  const placeholders: string[] = [];
  let idx = 0;
  for (const s11 of sqls11) {
    const formatted = `${s11.slice(0, 3)}.${s11.slice(3, 6)}.${s11.slice(6, 10)}-${s11.slice(10, 11)}`;
    const k1 = `S${idx++}`;
    params[k1] = { type: 'varchar', value: s11 };
    placeholders.push(`@${k1}`);
    const k2 = `S${idx++}`;
    params[k2] = { type: 'varchar', value: formatted };
    placeholders.push(`@${k2}`);
  }

  try {
    const rows = await queryable.query(
      `${SQL_HEADER}
SELECT DISTINCT
  REPLACE(REPLACE(REPLACE(LTRIM(RTRIM(ISNULL(i.Contribuinte, ''))), '.', ''), '-', ''), ' ', '') AS sqlLimpo,
  r.PK_Num_Livro AS matricula
FROM dbo.tblWRIImovel i WITH (NOLOCK)
INNER JOIN dbo.tblWRIReal r WITH (NOLOCK)
  ON r.FK_tblWRIImovelBase_Id = i.FK_tblWRIImovelBase_Id
WHERE i.Contribuinte IN (${placeholders.join(', ')})
  AND r.FK_tblWRILivro_Id = 2
  AND r.PK_Num_Livro > 0
  AND r.LivroEncerradoData IS NULL;`,
      params,
    );

    const bySql = new Map<string, Set<number>>();
    for (const r of rows) {
      const sKey = String(r.sqlLimpo ?? '').replace(/\D+/g, '');
      const mat = parsePositiveInt(r.matricula, 9_999_999);
      if (!sKey || mat === null) continue;
      const set = bySql.get(sKey) ?? new Set<number>();
      set.add(mat);
      bySql.set(sKey, set);
    }

    const out = new Set<number>();
    for (const mats of bySql.values()) {
      // Proteção anti-área-maior: descarta SQL que mapeia > 3 matrículas (ex.: condomínio/loteamento inteiro)
      if (mats.size >= 1 && mats.size <= 3) {
        for (const m of mats) out.add(m);
      }
    }
    return Array.from(out).sort((a, b) => a - b);
  } catch {
    return [];
  }
}

/**
 * Confirma em 1 única query somente leitura quais números candidatos existem efetivamente
 * no Livro 2 (`FK_tblWRILivro_Id = 2`) do `SRVSQL\WEBRI`.
 */
export async function validarMatriculasLv2ExistemWebriReadOnly(
  rawCandidatos: ReadonlyArray<number>,
  options?: { queryable?: WebriContraditorioQueryable },
): Promise<Set<number>> {
  const uniq = Array.from(
    new Set(
      rawCandidatos
        .map((n) => parsePositiveInt(n, 2_000_000))
        .filter((n): n is number => n !== null),
    ),
  ).slice(0, 50);
  if (uniq.length === 0) return new Set<number>();

  let queryable = options?.queryable ?? null;
  if (!queryable) {
    const pool = await getWebriContraditorioPool();
    if (!pool) return new Set<number>();
    queryable = createPoolQueryable(pool);
  }

  const params: Record<string, WebriContraditorioParam> = {};
  const placeholders: string[] = [];
  uniq.forEach((m, idx) => {
    const key = `V${idx}`;
    params[key] = { type: 'int', value: m };
    placeholders.push(`@${key}`);
  });

  try {
    const rows = await queryable.query(
      `${SQL_HEADER}
SELECT DISTINCT r.PK_Num_Livro AS matricula
FROM dbo.tblWRIReal r WITH (NOLOCK)
WHERE r.FK_tblWRILivro_Id = 2
  AND r.PK_Num_Livro IN (${placeholders.join(', ')});`,
      params,
    );
    const out = new Set<number>();
    for (const r of rows) {
      const mat = parsePositiveInt(r.matricula, 2_000_000);
      if (mat !== null) out.add(mat);
    }
    return out;
  } catch {
    return new Set<number>();
  }
}

/**
 * Busca os 20 protocolos mais recentes vinculados a uma matrícula LV2 no `SRVSQL\WEBRI`
 * para permitir pesquisa por número de matrícula na fila da Mesa de Qualificação.
 */
export async function consultarProtocolosPorMatriculaWebriReadOnly(
  rawMatricula: number | string,
  options?: { queryable?: WebriContraditorioQueryable },
): Promise<number[]> {
  const matricula = parsePositiveInt(rawMatricula, 2_000_000);
  if (matricula === null) return [];

  let queryable = options?.queryable ?? null;
  if (!queryable) {
    const pool = await getWebriContraditorioPool();
    if (!pool) return [];
    queryable = createPoolQueryable(pool);
  }

  try {
    const rows = await queryable.query(
      `${SQL_HEADER}
SELECT TOP (20) tr.FK_tblWRIRecepcaoRecepcao AS protocolo
FROM dbo.tblWRITitulosReal tr WITH (NOLOCK)
INNER JOIN dbo.tblWRIReal r WITH (NOLOCK) ON r.PK_Id = tr.FK_tblWRIReal_Id
WHERE r.FK_tblWRILivro_Id = 2
  AND r.PK_Num_Livro = @Mat
  AND tr.FK_tblWRIRecepcaoFlagRecepcao = 1
ORDER BY tr.FK_tblWRIRecepcaoRecepcao DESC;`,
      { Mat: { type: 'int', value: matricula } },
    );
    const out = rows
      .map((r) => parsePositiveInt(r.protocolo))
      .filter((n): n is number => n !== null);
    return Array.from(new Set(out));
  } catch {
    return [];
  }
}

function formatCodigoAtoEditor(
  tipoAtoPrefix: string | null,
  seqAto: number,
  compleAto: string | null,
): string {
  const prefix = (tipoAtoPrefix || '').trim();
  const seqStr = String(Math.max(0, Math.trunc(seqAto))).padStart(2, '0');
  const comple = (compleAto || '').trim();
  if (prefix) {
    return `${prefix} ${seqStr}${comple}`;
  }
  return `Ato ${seqStr}${comple}`;
}

function mapRowToAtoEditorDto(
  row: Record<string, unknown>,
  atoId: number,
  matricula: number,
  seqAto: number,
  dataAtoValid: string | null,
): WebriAtoEditorDTO {
  const compleAto = toOptString(row.compleAto);
  const tipoAtoPrefix = toOptString(row.tipoAtoPrefix);
  const rawTexto = toOptString(row.textoPuro);
  return {
    atoId,
    matricula,
    seqAto,
    compleAto,
    tipoAtoPrefix,
    codigoAto: formatCodigoAtoEditor(tipoAtoPrefix, seqAto, compleAto),
    negocioId: toOptInt(row.negocioId),
    negocioNome: toOptString(row.negocioNome),
    codigoSrei: toOptString(row.codigoSrei),
    statusRegistro: dataAtoValid ? 'REGISTRADO' : 'MINUTA_SEM_REGISTRO',
    dataAto: dataAtoValid,
    dataDigitacao: sanitizeWebriDateTimeBrt(row.dataDigitacao),
    dataVersao: sanitizeWebriDateTimeBrt(row.dataVersao),
    versao: toOptInt(row.versao),
    impresso: toBool(row.impresso),
    valorAtoTotal: Math.max(0, toOptNumber(row.valorAtoTotal)),
    conferido: toOptInt(row.usuarioConfere) !== null,
    verificado: toOptInt(row.usuarioVerifica) !== null,
    registradoUsuario: toOptInt(row.usuarioRegistra) !== null,
    textoPuro: rawTexto ? rawTexto.slice(0, 24000) : null,
  };
}

const NAMED_HTML_ENTITIES: Record<string, string> = {
  nbsp: ' ',
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  ordm: 'º',
  ordf: 'ª',
  sect: '§',
  deg: '°',
  ldquo: '“',
  rdquo: '”',
  lsquo: '‘',
  rsquo: '’',
  ndash: '–',
  mdash: '—',
  aacute: 'á',
  agrave: 'à',
  acirc: 'â',
  atilde: 'ã',
  auml: 'ä',
  eacute: 'é',
  egrave: 'è',
  ecirc: 'ê',
  euml: 'ë',
  iacute: 'í',
  igrave: 'ì',
  icirc: 'î',
  iuml: 'ï',
  oacute: 'ó',
  ograve: 'ò',
  ocirc: 'ô',
  otilde: 'õ',
  ouml: 'ö',
  uacute: 'ú',
  ugrave: 'ù',
  ucirc: 'û',
  uuml: 'ü',
  ccedil: 'ç',
  Aacute: 'Á',
  Agrave: 'À',
  Acirc: 'Â',
  Atilde: 'Ã',
  Auml: 'Ä',
  Eacute: 'É',
  Egrave: 'È',
  Ecirc: 'Ê',
  Euml: 'Ë',
  Iacute: 'Í',
  Igrave: 'Ì',
  Icirc: 'Î',
  Iuml: 'Ï',
  Oacute: 'Ó',
  Ograve: 'Ò',
  Ocirc: 'Ô',
  Otilde: 'Õ',
  Ouml: 'Ö',
  Uacute: 'Ú',
  Ugrave: 'Ù',
  Ucirc: 'Û',
  Uuml: 'Ü',
  Ccedil: 'Ç',
};

function decodeBasicHtmlEntities(raw: string): string {
  return raw
    .replace(/&([a-zA-Z]+);/g, (m, name: string) => NAMED_HTML_ENTITIES[name] ?? m)
    .replace(/&#(\d+);/g, (_m, dec: string) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : '';
    })
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex: string) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : '';
    });
}

function stripMarkupPreserveLines(raw: string): string {
  let text = raw
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(?:p|div|li|tr|h[1-6])>/gi, '\n')
    .replace(/<[^>]+>/g, '');

  // Fallback simples para conteúdo RTF caso TextoPuro e HTML estejam vazios
  if (/^\s*\{\\rtf/i.test(raw)) {
    text = raw
      .replace(/\\par[d]?\b/gi, '\n')
      .replace(/\\line\b/gi, '\n')
      .replace(/\\'([0-9a-f]{2})/gi, (_m, hex: string) => {
        const code = Number.parseInt(hex, 16);
        return Number.isFinite(code) ? Buffer.from([code]).toString('latin1') : '';
      })
      .replace(/\{\\(?:fonttbl|colortbl|stylesheet|info|header|footer|listtable|\*)[^{}]*(?:\{[^{}]*\}[^{}]*)*\}/gi, '')
      .replace(/\\[a-z]+-?\d*\s?/gi, '')
      .replace(/[{}]/g, '');
  }

  return decodeBasicHtmlEntities(text)
    .replace(/\r\n/g, '\n')
    .replace(/\u00a0/g, ' ')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n[ \t]+/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Extrai o texto limpo da Nota Devolutiva do WebRI priorizando `TextoPuro`,
 * com fallback para `TextoCompletoHTML` e `Texto` (HTML ou RTF).
 */
export function extrairTextoLimpoNotaDevolutivaWebri(row: {
  textoPuro?: string | null;
  textoCompletoHtml?: string | null;
  texto?: string | null;
}): string | null {
  const puro = (row.textoPuro ?? '').replace(/\r\n/g, '\n').replace(/\u00a0/g, ' ').trim();
  if (puro.length >= 10) return puro;

  const html = (row.textoCompletoHtml ?? '').trim();
  if (html) {
    const clean = stripMarkupPreserveLines(html);
    if (clean.length >= 10) return clean;
  }

  const rawTexto = (row.texto ?? '').trim();
  if (rawTexto) {
    const clean = stripMarkupPreserveLines(rawTexto);
    if (clean.length >= 10) return clean;
  }

  return null;
}

/**
 * Consulta em lote (até 50 protocolos) os textos finais mais recentes do Editor WebRI
 * (`tblWRIVersoesExtratos.TextoPuro_NVARCHAR`) + negócio jurídico (`tblWRIAtosNegocios` /
 * `tblWRINegocios` / `tblWRITipoAtos`) em modo 100% SOMENTE LEITURA para calibração e
 * assertividade real (FIORIX × WebRI).
 */
export async function consultarAtosEditorWebriLoteReadOnly(
  rawProtocolos: ReadonlyArray<number | string>,
  options?: { queryable?: WebriContraditorioQueryable },
): Promise<Record<string, WebriAtoEditorDTO[]>> {
  const uniq = Array.from(
    new Set(
      rawProtocolos
        .map((p) => parsePositiveInt(p))
        .filter((n): n is number => n !== null),
    ),
  ).slice(0, 50);

  if (uniq.length === 0) return {};

  let queryable = options?.queryable ?? null;
  if (!queryable) {
    const pool = await getWebriContraditorioPool();
    if (!pool) return {};
    queryable = createPoolQueryable(pool);
  }

  const params: Record<string, WebriContraditorioParam> = {};
  const placeholders: string[] = [];
  uniq.forEach((p, idx) => {
    const key = `P${idx}`;
    params[key] = { type: 'int', value: p };
    placeholders.push(`@${key}`);
  });

  const rows = await queryable.query(
    `${SQL_HEADER}
SELECT TOP (200)
  at.FK_tblWRIRecepcaoRecepcao AS protocolo,
  a.PK_Id AS atoId,
  r.PK_Num_Livro AS matricula,
  a.PK_SeqAto AS seqAto,
  NULLIF(LTRIM(RTRIM(ISNULL(a.CompleAto, ''))), '') AS compleAto,
  a.DataAto AS dataAto,
  a.DataDigitacao AS dataDigitacao,
  a.Impresso AS impresso,
  ISNULL(a.ValorTotAtoTotal, 0) AS valorAtoTotal,
  neg.negocioId AS negocioId,
  neg.negocioNome AS negocioNome,
  neg.tipoAtoPrefix AS tipoAtoPrefix,
  neg.codigoSrei AS codigoSrei,
  v.Versao AS versao,
  v.Data AS dataVersao,
  v.FK_tblWRIUsuarios_Confere AS usuarioConfere,
  v.FK_tblWRIUsuarios_Verifica AS usuarioVerifica,
  v.FK_tblWRIUsuarios_Registra AS usuarioRegistra,
  v.textoPuro AS textoPuro
FROM dbo.tblWRIAtosTitulos at WITH (NOLOCK)
INNER JOIN dbo.tblWRIAtos a WITH (NOLOCK) ON a.PK_Id = at.FK_tblWRIAtos_Id
INNER JOIN dbo.tblWRIReal r WITH (NOLOCK) ON r.PK_Id = a.FK_tblWRIReal_Id
OUTER APPLY (
  SELECT TOP (1)
    n.PK_Id AS negocioId,
    NULLIF(LTRIM(RTRIM(ISNULL(n.Negocio, ''))), '') AS negocioNome,
    NULLIF(LTRIM(RTRIM(ISNULL(ta.Tipo, ''))), '') AS tipoAtoPrefix,
    NULLIF(LTRIM(RTRIM(ISNULL(n.CodigoNegocioSREI, ''))), '') AS codigoSrei
  FROM dbo.tblWRIAtosNegocios an WITH (NOLOCK)
  INNER JOIN dbo.tblWRINegocios n WITH (NOLOCK) ON n.PK_Id = an.FK_tblWRINegocios_Id
  LEFT JOIN dbo.tblWRITipoAtos ta WITH (NOLOCK) ON ta.PK_Id = n.FK_tblWRITipoatos_id
  WHERE an.FK_tblWRIAtos_Id = a.PK_Id
  ORDER BY an.PK_ID ASC
) neg
OUTER APPLY (
  SELECT TOP (1)
    ve.Versao, ve.Data,
    ve.FK_tblWRIUsuarios_Confere, ve.FK_tblWRIUsuarios_Verifica, ve.FK_tblWRIUsuarios_Registra,
    LEFT(ISNULL(ve.TextoPuro_NVARCHAR, N''), 24000) AS textoPuro
  FROM dbo.tblWRIVersoesExtratos ve WITH (NOLOCK)
  WHERE ve.FK_tblWRIAtos_Id = a.PK_Id
  ORDER BY ve.Versao DESC, ve.PK_Id DESC
) v
WHERE at.FK_tblWRIRecepcaoFlagRecepcao = 1
  AND at.FK_tblWRIRecepcaoRecepcao IN (${placeholders.join(', ')})
ORDER BY at.FK_tblWRIRecepcaoRecepcao DESC, r.PK_Num_Livro ASC, a.PK_SeqAto ASC, a.PK_Id ASC;`,
    params,
  );

  const grouped: Record<string, WebriAtoEditorDTO[]> = {};
  for (const row of rows) {
    const proto = parsePositiveInt(row.protocolo);
    const atoId = toOptInt(row.atoId);
    const matricula = parsePositiveInt(row.matricula, 9_999_999);
    const seqAto = toOptInt(row.seqAto);
    if (proto === null || atoId === null || matricula === null || seqAto === null) continue;
    const key = String(proto);
    const dataAtoValid = sanitizeWebriDateTimeBrt(row.dataAto);
    const list = grouped[key] ?? [];
    list.push(mapRowToAtoEditorDto(row, atoId, matricula, seqAto, dataAtoValid));
    grouped[key] = list;
  }

  return grouped;
}
