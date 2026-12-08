/**
 * Adaptador Híbrido Estritamente SOMENTE LEITURA — Central Mapa Registral (Prov. CNJ 195/2025 · ITN 003 v1.3.0)
 *
 * Fontes:
 * - SRVSIPLANIA\SiplanIA (PostgreSQL 18): fiorix_reader com default_transaction_read_only = on
 *   e consultas indexadas no índice GIN (public.matricula.textotsvector).
 * - SRVSQL\WEBRI (SQL Server 2012 SP4): SET TRANSACTION ISOLATION LEVEL READ UNCOMMITTED,
 *   LOCK_TIMEOUT 2000, WITH (NOLOCK), readOnlyIntent: true (sem procedures com log de ocorrências).
 */

import { createHash } from 'node:crypto';
import sql from 'mssql';
import { env } from '../config/env.js';
import { runtimeDirective } from '../services/runtime-directive.js';
import { logger } from '../utils/logger.js';
import { getSiplaniaReadOnlyPool } from './siplania-readonly.js';

export type MapaRegistralNatureza = 'RURAL' | 'URBANO_FEDERAL';

export interface MapaRegistralCandidatoAuditado {
  recordKey: string;
  matricula: number;
  cnm: string;
  cnmCalculadoAutomaticamente: boolean;
  natureza: MapaRegistralNatureza;
  atoTipo: string | null;
  tipoAto: number | null;
  numeroAto: string | null;
  dataAto: string | null; // YYYY-MM-DD
  protocoloPrenotacao: number | null;
  dataProtocoloPrenotacao: string | null; // YYYY-MM-DD
  decisaoJud: boolean;
  sinalizacaoIptu: boolean;
  sicarEstadualDetectado: string | null;
  entidadeFederalDetectada: string | null;
  statusInicial: 'PENDENTE_REVISAO' | 'DESCARTADO';
  motivoDescarte: string | null;
  categoriaExclusao: string | null;
  trechoOcr: string | null;
  payloadJson: Record<string, unknown>;
}

export interface AuditarMapaRegistralResult {
  sucesso: boolean;
  auditadoEm: string;
  duracaoMs: number;
  ano: number;
  mes: number;
  cns: string;
  totalCandidatosBrutos: number;
  fontes: {
    siplaniaOk: boolean;
    webriOk: boolean;
  };
  itens: MapaRegistralCandidatoAuditado[];
  erro?: string | null;
}

export interface ClassificarAtoInput {
  matricula: number;
  textoCompleto: string;
  textoAtoMes?: string | null;
  dataAtoIso?: string | null;
  numeroAto?: string | null;
  tipoAto?: number | null; // 1=Registro, 2=Averbação
  protocoloPrenotacao?: number | null;
  dataProtocoloIso?: string | null;
  ano: number;
  mes: number;
  cns?: string;
}

const MESES_PT: Record<string, number> = {
  janeiro: 1,
  fevereiro: 2,
  marco: 3,
  abril: 4,
  maio: 5,
  junho: 6,
  julho: 7,
  agosto: 8,
  setembro: 9,
  outubro: 10,
  novembro: 11,
  dezembro: 12,
};

function norm(raw: string | null | undefined): string {
  return String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase();
}

export function calcularCnmOficial(cns6: string, matricula: number): string {
  const digitsCns = String(cns6 || '124594')
    .replace(/\D/g, '')
    .padStart(6, '0')
    .slice(-6);
  const mat7 = String(Math.trunc(matricula))
    .replace(/\D/g, '')
    .padStart(7, '0')
    .slice(-7);
  const dv = 98n - (BigInt(`${digitsCns}2${mat7}00`) % 97n);
  return `${digitsCns}.2.${mat7}-${String(dv).padStart(2, '0')}`;
}

export function buildMapaRecordKey(
  matricula: number,
  ano: number,
  mes: number,
  numeroAto: string | null,
  natureza: MapaRegistralNatureza,
): string {
  const atoNorm = (numeroAto || 'ABERTURA').trim().toUpperCase();
  return createHash('sha256')
    .update(`mapa:${ano}-${String(mes).padStart(2, '0')}:${matricula}:${atoNorm}:${natureza}`)
    .digest('hex')
    .slice(0, 32);
}

function pad2(n: number): string {
  return String(Math.trunc(n)).padStart(2, '0');
}

function isoToBrDate(iso: string | null | undefined): string | null {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

function brDateToIso(br: string): string | null {
  const m = br.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!m) return null;
  const dd = Number(m[1]);
  const mm = Number(m[2]);
  const yyyy = Number(m[3]);
  if (mm < 1 || mm > 12 || dd < 1 || dd > 31) return null;
  return `${yyyy}-${pad2(mm)}-${pad2(dd)}`;
}

export interface ParsedActHeader {
  start: number;
  rawLabel: string;
  numero: string;
  tipoAto: number;
  year: number;
  month: number;
  day: number;
  dataAtoIso: string;
}

const ACT_HEADER_RE =
  /(?:^|[\n\r\s])((?:AV|Av|av|R)\s*\.?\s*-?\s*(\d{1,3}))\s*[,.\-:]?\s*em\s+(?:(\d{1,2})[º°]?\s+de\s+([A-Za-zÀ-ÿ]+)\s+de\s+(\d\.?\d{3})|(\d{1,2})\/(\d{1,2})\/(\d{4}))\b/g;

/**
 * Localiza exclusivamente cabeçalhos reais de atos registrais (`Av. NN, em ...` / `R. NN, em ...`),
 * ignorando citações internas no corpo do texto (ex.: `(adquirida conforme R.10)` ou `que originou o R.14`).
 */
export function parseActHeaderMatches(texto: string): ParsedActHeader[] {
  const clean = String(texto || '').replace(/\r\n/g, '\n');
  if (!clean.trim()) return [];

  const re = new RegExp(ACT_HEADER_RE.source, 'g');
  const out: ParsedActHeader[] = [];
  let match: RegExpExecArray | null;

  while ((match = re.exec(clean)) !== null) {
    const label = match[1]!;
    const numero = match[2]!;
    const tipoAto = /^av/i.test(label.trim()) ? 2 : 1;

    let day = 0;
    let month: number | undefined;
    let year = 0;

    if (match[3] && match[4] && match[5]) {
      day = Number(match[3]);
      const mesKey = norm(match[4]).toLowerCase();
      month = MESES_PT[mesKey];
      year = Number(String(match[5]).replace(/\./g, ''));
    } else if (match[6] && match[7] && match[8]) {
      day = Number(match[6]);
      month = Number(match[7]);
      year = Number(match[8]);
    }

    if (!month || month < 1 || month > 12 || day < 1 || day > 31 || year < 1900 || year > 2100) {
      continue;
    }

    const leadWs = /^[\n\r\s]/.test(match[0]) ? 1 : 0;
    out.push({
      start: match.index + leadWs,
      rawLabel: label.trim(),
      numero,
      tipoAto,
      year,
      month,
      day,
      dataAtoIso: `${year}-${pad2(month)}-${pad2(day)}`,
    });
  }

  return out;
}

/**
 * Extrai a data de abertura de matrícula (cabeçalho inicial) dentro de `ano/mes`,
 * aceitando apenas marcadores explícitos de abertura (`São Paulo, ...`, `Abertura em ...`, `Data ...`).
 */
export function extrairDataAberturaNoPeriodo(
  texto: string,
  ano: number,
  mes: number,
): string | null {
  const mmStr = pad2(mes);
  const normalized = norm(texto).toLowerCase();
  const mesNome = Object.entries(MESES_PT).find(([, n]) => n === mes)?.[0];

  const reNum = new RegExp(
    `(?:sao\\s+pa[un]lo|abertura(?:\\s+em)?|data(?:\\s+de\\s+abertura)?)[^\\d\\n\\r]{0,30}\\b(\\d{1,2})\\/${mmStr}\\/(${ano})\\b`,
    'i',
  );
  const mNum = reNum.exec(normalized);
  if (mNum) {
    return `${ano}-${mmStr}-${pad2(Number(mNum[1]))}`;
  }

  if (mesNome) {
    const reExt = new RegExp(
      `(?:sao\\s+pa[un]lo|abertura(?:\\s+em)?|data(?:\\s+de\\s+abertura)?)[^\\d\\n\\r]{0,30}\\b(\\d{1,2})[º°]?\\s+de\\s+${mesNome}\\s+de\\s+${ano}\\b`,
      'i',
    );
    const mExt = reExt.exec(normalized);
    if (mExt) {
      return `${ano}-${mmStr}-${pad2(Number(mExt[1]))}`;
    }
  }

  return null;
}

/**
 * Extrai a primeira data dentro do mês/ano informada no trecho (DD/MM/YYYY ou extensa pt-BR).
 */
export function extrairDataNoPeriodo(
  texto: string,
  ano: number,
  mes: number,
): string | null {
  const header = parseActHeaderMatches(texto).find((h) => h.year === ano && h.month === mes);
  if (header) return header.dataAtoIso;

  const abertura = extrairDataAberturaNoPeriodo(texto, ano, mes);
  if (abertura) return abertura;

  const mmStr = pad2(mes);
  const reNum = new RegExp(`\\b(\\d{1,2})\\/${mmStr}\\/(${ano})\\b`, 'g');
  const mNum = reNum.exec(texto);
  if (mNum) {
    return `${ano}-${mmStr}-${pad2(Number(mNum[1]))}`;
  }

  const normalized = norm(texto).toLowerCase();
  const mesNome = Object.entries(MESES_PT).find(([, n]) => n === mes)?.[0];
  if (mesNome) {
    const reExt = new RegExp(`\\b(\\d{1,2})\\s+de\\s+${mesNome}\\s+de\\s+${ano}\\b`, 'i');
    const mExt = reExt.exec(normalized);
    if (mExt) {
      return `${ano}-${mmStr}-${pad2(Number(mExt[1]))}`;
    }
  }
  return null;
}

/**
 * Segmenta o texto OCR em blocos de atos (`R.xx`, `Av.xx`, `Abertura`) e devolve exclusivamente
 * os blocos cuja DATA DA PRÁTICA DO ATO no cabeçalho pertence a `ano/mes` (jamais pela data da prenotação).
 */
export function extrairBlocosAtosNoPeriodo(
  textoCompleto: string,
  ano: number,
  mes: number,
): Array<{
  bloco: string;
  numeroAto: string | null;
  tipoAto: number | null;
  dataAtoIso: string;
  ehAbertura: boolean;
}> {
  const clean = String(textoCompleto || '').replace(/\r\n/g, '\n');
  if (!clean.trim()) return [];

  const allHeaders = parseActHeaderMatches(clean);
  const resultados: Array<{
    bloco: string;
    numeroAto: string | null;
    tipoAto: number | null;
    dataAtoIso: string;
    ehAbertura: boolean;
  }> = [];

  if (allHeaders.length > 0) {
    const cabecalho = clean.slice(0, allHeaders[0]!.start).trim();
    const dtCab = extrairDataAberturaNoPeriodo(cabecalho, ano, mes);
    if (dtCab && /MATR[IÍ]CULA|REGISTRO\s+GERAL|OF[IÍ]CIO\s+SEI/i.test(cabecalho)) {
      resultados.push({
        bloco: cabecalho,
        numeroAto: null,
        tipoAto: 1,
        dataAtoIso: dtCab,
        ehAbertura: true,
      });
    }

    for (let i = 0; i < allHeaders.length; i += 1) {
      const hdr = allHeaders[i]!;
      const start = hdr.start;
      const end = i + 1 < allHeaders.length ? allHeaders[i + 1]!.start : clean.length;
      if (hdr.year === ano && hdr.month === mes) {
        const bloco = clean.slice(start, end).trim();
        resultados.push({
          bloco,
          numeroAto: hdr.numero,
          tipoAto: hdr.tipoAto,
          dataAtoIso: hdr.dataAtoIso,
          ehAbertura: false,
        });
      }
    }
  } else {
    const dt = extrairDataAberturaNoPeriodo(clean, ano, mes);
    if (dt) {
      resultados.push({
        bloco: clean,
        numeroAto: null,
        tipoAto: 1,
        dataAtoIso: dt,
        ehAbertura: true,
      });
    }
  }

  return resultados;
}

/**
 * Identifica atos expressamente excluídos do escopo da ITN 003
 * (garantias reais e constrições/gravames cautelares e seus cancelamentos).
 */
export function detectarExclusaoEscopoItn003(textoAto: string): {
  excluido: boolean;
  categoriaExclusao: string | null;
  motivoDescarte: string | null;
} {
  const t = norm(textoAto);
  const regras: Array<{ re: RegExp; categoria: string; motivo: string }> = [
    {
      re: /\bPENHORA\b|\bAUTO\s+DE\s+PENHORA\b/,
      categoria: 'CONSTRICAO_PENHORA',
      motivo: 'Ato de penhora ou seu cancelamento está excluído do escopo da ITN 003.',
    },
    {
      re: /\bEXECUCAO\s+FISCAL\b/,
      categoria: 'EXECUCAO_FISCAL',
      motivo: 'Constrição oriunda de execução fiscal está fora do escopo da ITN 003.',
    },
    {
      re: /\bINDISPONIBILIDADE\b|\bCNIB\b/,
      categoria: 'INDISPONIBILIDADE_CNIB',
      motivo: 'Ordem de indisponibilidade de bens (CNIB) ou cancelamento está excluída da ITN 003.',
    },
    {
      re: /\bHIPOTECA\b|\bCEDULA\s+HIPOTECARIA\b/,
      categoria: 'GARANTIA_HIPOTECA',
      motivo: 'Garantia real de hipoteca ou seu cancelamento está excluída da ITN 003.',
    },
    {
      re: /\bPENHOR\b(?!A)/,
      categoria: 'GARANTIA_PENHOR',
      motivo: 'Garantia real de penhor está excluída do escopo da ITN 003.',
    },
    {
      re: /\bANTICRESE\b/,
      categoria: 'GARANTIA_ANTICRESE',
      motivo: 'Anticrese está excluída do escopo da ITN 003.',
    },
    {
      re: /\bCAUCAO\b/,
      categoria: 'GARANTIA_CAUCAO',
      motivo: 'Caução real/fidejussória está excluída do escopo da ITN 003.',
    },
    {
      re: /\bARRESTO\b|\bSEQUESTRO\b|\bARROLAMENTO\s+DE\s+BENS\b|\bAVERBACAO\s+PREMONITORIA\b/,
      categoria: 'CONSTRICAO_CAUTELAR',
      motivo: 'Medida cautelar (arresto, sequestro, arrolamento ou premonitória) está excluída da ITN 003.',
    },
    {
      re: /\bBLOQUEIO\s+(?:DE\s+)?MATRICULA\b|\bBLOQUEIO\s+JUDICIAL\b/,
      categoria: 'BLOQUEIO_MATRICULA',
      motivo: 'Bloqueio judicial de matrícula está excluído da ITN 003.',
    },
    {
      re: /\bFALENCIA\b|\bRECUPERACAO\s+JUDICIAL\b/,
      categoria: 'INSOLVENCIA',
      motivo: 'Averbação de falência ou recuperação judicial está excluída da ITN 003.',
    },
  ];

  // Se o ato também contiver transmissão/aquisição/abertura real principal (ex.: arrematação ou venda), não exclui por menção lateral
  const hasRealPropertyEvent =
    /\b(?:VENDA\s+E\s+COMPRA|COMPRA\s+E\s+VENDA|DOACAO|DESMEMBRAMENTO|ABERTURA\s+DE\s+MATRICULA|USUCAPIAO|ADJUDICACAO|RETIFICACAO\s+DE\s+AREA|RETIFICACAO\s+(?:DO\s+)?INCRA)\b/.test(
      t,
    );

  for (const r of regras) {
    if (r.re.test(t) && !hasRealPropertyEvent) {
      return {
        excluido: true,
        categoriaExclusao: r.categoria,
        motivoDescarte: r.motivo,
      };
    }
  }

  return { excluido: false, categoriaExclusao: null, motivoDescarte: null };
}

export function extrairCarFederal(texto: string): string | null {
  const m = texto.toUpperCase().match(/\b([A-Z]{2}-\d{7}-[A-Z0-9]{32})\b/);
  return m ? m[1]! : null;
}

export function extrairSicarEstadual(texto: string): string | null {
  const t = String(texto || '');
  const m =
    t.match(/\b(?:SICAR(?:-SP)?|CAR\s*(?:ESTADUAL|SP)?)\s*(?:N[º°.]*|COD(?:IGO)?)?[:\s-]*(\d{14})\b/i) ||
    t.match(/\b(35\d{12})\b/);
  return m ? m[1]! : null;
}

export function extrairCodSncr(texto: string): string | null {
  const mDot = texto.match(/\b(\d{3}\.\d{3}\.\d{3}\.\d{3}-\d)\b/);
  if (mDot) return mDot[1]!;
  const mPlain = texto.match(/\b(?:INCRA|CCIR|SNCR)[^\d]{0,30}(\d{12,13})\b/i);
  return mPlain ? mPlain[1]! : null;
}

export function extrairCibNirf(texto: string): string | null {
  const m = texto.match(/\b(?:CIB|NIRF)\s*(?:N[º°.]*)?[:\s-]*(\d{7}-\d|\d{8})\b/i);
  return m ? m[1]! : null;
}

function extrairNomeImovelRural(texto: string): string | null {
  const m = texto.match(
    /\b((?:SITIO|FAZENDA|GLEBA|CHACARA|ESTANCIA)\s+[A-ZÀ-Ú0-9][A-ZÀ-Úa-zà-ú0-9\s-]{2,50})/,
  );
  if (!m) return null;
  return m[1]!.replace(/\s+/g, ' ').trim().slice(0, 120);
}

function extrairAreaM2(texto: string): number | null {
  const m = texto.match(/([0-9]{1,3}(?:\.[0-9]{3})*,[0-9]{1,4}|[0-9]+(?:\.[0-9]+)?)\s*(?:m2|m²|metros\s+quadrados)/i);
  if (!m) return null;
  const raw = m[1]!;
  const normalized = raw.includes(',') ? raw.replace(/\./g, '').replace(',', '.') : raw;
  const val = Number(normalized);
  return Number.isFinite(val) && val > 0 ? val : null;
}

function extrairPrenotacao(textoAto: string): { protocolo: number | null; dataBr: string | null; dataIso: string | null } {
  const m = norm(textoAto).match(
    /(?:\bPRENOTAD[OA]|\bPROTOCOLO(?:\s+DE\s+PRENOTACAO)?|\bPRENOTACAO)\s*(?:SOB\s+O?\s*)?(?:N[º°.\s·]*[:\s·]*)?(\d{3}[.\s]\d{3}|\d{5,8})\b[^\d]{0,40}(\d{1,2}\/\d{1,2}\/\d{4})/,
  );
  if (!m) return { protocolo: null, dataBr: null, dataIso: null };
  const num = Number(m[1]!.replace(/[.\s]/g, ''));
  const dataIso = brDateToIso(m[2]!);
  return {
    protocolo: Number.isInteger(num) && num > 0 ? num : null,
    dataBr: dataIso ? isoToBrDate(dataIso) : m[2]!,
    dataIso,
  };
}

function extrairLogradouroBasico(texto: string): { logradouro: string; complemento?: string } {
  const m = texto.match(
    /\b((?:Avenida|Av\.|Rua|Estrada|Rodovia|Alameda|Travessa|Gleba|S[íi]tio)\s+[^\n,;.]{3,90})/i,
  );
  const logradouro = m ? m[1]!.replace(/\s+/g, ' ').trim().slice(0, 150) : 'Endereço a confirmar no OCR';
  return { logradouro };
}

function detectarEntidadeFederalDireta(
  textoAtoMes: string,
  textoCompleto: string,
): { encontrada: boolean; entidade: string | null; motivoFalsoPositivo: string | null } {
  const ato = norm(textoAtoMes);
  const full = norm(textoCompleto);

  // 1. Falsos positivos clássicos de menções indiretas (CND de obra / regularidade previdenciária perante o INSS)
  const mencaoCndObraInss =
    /\b(?:CND\s+(?:DO\s+)?INSS|CND\s*\(\s*AFERICAO\s*\)|CONFORME\s+CND|CERTIDAO\s+NEGATIVA\s+DE\s+DEBITO|CERTIDAO\s+POSITIVA\s+COM\s+EFEITO\s+DE\s+NEGATIVA|REGULARIDADE\s+PREVIDENCIARIA|REGULAR(?:IDADE)?\s+PERANTE\s+O\s+INSS|OBRA\s+REGULAR\s+PERANTE\s+O\s+INSS|DISPENSA\s+(?:DE\s+)?CND|APRESENTADA\s+A\s+CND)\b/.test(
      ato,
    );
  const inssParteDireta =
    /\b(?:OUTORGANTE|VENDEDOR|COMPRADOR|ADQUIRENTE|REQUERENTE|PROPRIETARIO|PROPRIETARIA|TRANSMITENTE|OFICIO\s+SEI)\b[\s\S]{0,100}\b(?:INSS|INSTITUTO\s+NACIONAL\s+DO\s+SEGURO\s+SOCIAL)\b/.test(
      ato,
    ) ||
    /\b(?:INSS|INSTITUTO\s+NACIONAL\s+DO\s+SEGURO\s+SOCIAL)\b[\s\S]{0,60}\b(?:VENDEU|DOOU|TRANSFERIU|ALIENOU|OUTORGOU|ADQUIRIU)\b/.test(
      ato,
    );
  if (mencaoCndObraInss && !inssParteDireta) {
    return {
      encontrada: false,
      entidade: null,
      motivoFalsoPositivo: 'Menção exclusiva a CND/certidão previdenciária do INSS em obra/regularização particular.',
    };
  }

  // Ex-IAPI / ex-INSS alienado décadas atrás cujo ato atual é só entre particulares/CEF/bancos privados
  const temHistoricoExIapi = /\b(?:IAPI|IAPAS|INSTITUTO\s+DE\s+APOSENTADORIA)\b/.test(full);
  const atoMencionaFederal = /\b(?:UNIAO\s+FEDERAL|FAZENDA\s+NACIONAL|SPU|PATRIMONIO\s+DA\s+UNIAO|INSS|INSTITUTO\s+NACIONAL\s+DO\s+SEGURO\s+SOCIAL|RFFSA|DNIT|IBAMA|FUNAI|UNIFESP|IFSP|OFICIO\s+SEI)\b/.test(
    ato,
  );
  if (temHistoricoExIapi && !atoMencionaFederal) {
    return {
      encontrada: false,
      entidade: null,
      motivoFalsoPositivo: 'Imóvel antigo ex-IAPI/INSS alienado anteriormente a particulares; ato atual envolve apenas particulares.',
    };
  }
  if (
    /\b(?:ADJUDICACAO|COMPRA\s+E\s+VENDA|VENDA\s+E\s+COMPRA|FINANCIAMENTO|ALIENACAO\s+FIDUCIARIA)\b/.test(
      ato,
    ) &&
    /\bCAIXA\s+ECONOMICA\s+FEDERAL\b/.test(ato) &&
    !/\b(?:INSS|UNIAO\s+FEDERAL|SPU|PATRIMONIO\s+DA\s+UNIAO|FAZENDA\s+NACIONAL)\b/.test(ato)
  ) {
    return {
      encontrada: false,
      entidade: null,
      motivoFalsoPositivo: 'Operação envolvendo apenas particulares / Caixa Econômica Federal sem ente federal da União/autarquia no escopo.',
    };
  }

  // Homônimos comuns para a palavra "União"
  const atoSemHomonimos = ato
    .replace(/\b(?:RESIDENCIAL|EDIFICIO|CONDOMINIO|VILA|PARQUE|JARDIM|RUA|AVENIDA|PRACA)\s+UNIAO\b/g, '')
    .replace(/\bUNIAO\s+(?:DE\s+BANCOS\s+BRASILEIROS|CENTRAL|ESTAVEL|PAULISTA|COMERCIAL)\b/g, '')
    .replace(/\bIGREJA\s+ADVENTISTA[^.;\n]{0,40}\b/g, '')
    .replace(/\bDIARIO\s+OFICIAL\s+DA\s+UNIAO\b/g, '');

  const entidades: Array<{ re: RegExp; nome: string }> = [
    { re: /\b(?:INSS|INSTITUTO\s+NACIONAL\s+DO\s+SEGURO\s+SOCIAL)\b/, nome: 'INSS (Instituto Nacional do Seguro Social)' },
    { re: /\b(?:UNIAO\s+FEDERAL|SUPERINTENDENCIA\s+DO\s+PATRIMONIO\s+DA\s+UNIAO|PATRIMONIO\s+DA\s+UNIAO|\bSPU\b)\b/, nome: 'União Federal / SPU' },
    { re: /\bFAZENDA\s+NACIONAL\b/, nome: 'Fazenda Nacional' },
    { re: /\bTERRENOS?\s+DE\s+MARINHA\b|\bAFORAMENTO\b/, nome: 'Terreno de Marinha / Aforamento (SPU)' },
    { re: /\bRFFSA\b|\bREDE\s+FERROVIARIA\s+FEDERAL\b/, nome: 'RFFSA / União' },
    { re: /\bDNIT\b|\bIBAMA\b|\bFUNAI\b|\bUNIFESP\b|\bIFSP\b/, nome: 'Autarquia / Fundação Federal' },
    { re: /\bOFICIO\s+SEI\b/, nome: 'Ente Federal (Ofício SEI)' },
  ];

  for (const ent of entidades) {
    if (ent.re.test(atoSemHomonimos)) {
      return { encontrada: true, entidade: ent.nome, motivoFalsoPositivo: null };
    }
  }

  // Caso ex-INSS sem menção ao INSS no ato do mês (ex.: matrícula antiga com INSS no histórico, mas ato atual só particulares)
  if (
    /\b(?:INSS|INSTITUTO\s+NACIONAL\s+DO\s+SEGURO\s+SOCIAL)\b/.test(full) &&
    !/\b(?:INSS|INSTITUTO\s+NACIONAL\s+DO\s+SEGURO\s+SOCIAL)\b/.test(atoSemHomonimos)
  ) {
    return {
      encontrada: false,
      entidade: null,
      motivoFalsoPositivo: 'INSS citado apenas no histórico anterior da matrícula; ato da competência não tem autarquia federal como parte.',
    };
  }

  return { encontrada: false, entidade: null, motivoFalsoPositivo: null };
}

function detectarContextoRural(textoCompleto: string, textoAtoMes: string): {
  ehRural: boolean;
  descartadoPorUrbanizacao: boolean;
  motivoDescarte: string | null;
  sinalizacaoIptu: boolean;
} {
  const full = norm(textoCompleto);
  const ato = norm(textoAtoMes);

  const fullSemGenericos = full
    .replace(/\b(?:PRODUTOR|TRABALHADOR|CREDITO|BANCO|CEDULA)\s+RURAL\b/g, '')
    .replace(/\bCEDULA\s+DE\s+CREDITO\s+RURAL\b/g, '');

  const temIndicadorRural =
    /\b(?:INCRA|CCIR|NIRF|SIGEF|CADASTRO\s+AMBIENTAL\s+RURAL|TERRENO\s+RURAL|IMOVEL\s+RURAL|PROPRIEDADE\s+RURAL)\b/.test(
      fullSemGenericos,
    ) ||
    (/\bCAR\b/.test(fullSemGenericos) && /\b(?:SICAR|CADASTRO\s+AMBIENTAL|IMOVEL\s+RURAL|GLEBA|INCRA)\b/.test(fullSemGenericos)) ||
    /\bCIB\b/.test(fullSemGenericos);

  if (!temIndicadorRural) {
    return {
      ehRural: false,
      descartadoPorUrbanizacao: false,
      motivoDescarte: null,
      sinalizacaoIptu: false,
    };
  }

  const expressamenteUrbanizado =
    /\b(?:PASSOU\s+A\s+SER\s+URBANO|CONVERTID[OA]\s+(?:EM|PARA)\s+(?:IMOVEL\s+)?URBANO|DESCARACTERIZAC[AO]\s+(?:COMO\s+)?IMOVEL\s+RURAL|PERIMETRO\s+URBANO\s+COM\s+BAIXA\s+NO\s+INCRA|BAIXA\s+CADASTRAL\s+NO\s+INCRA)\b/.test(
      full,
    ) ||
    (/\b(?:LOTEAMENTO\s+URBANO|INCORPORACAO\s+IMOBILIARIA|CONDOMINIO\s+EDILICIO)\b/.test(full) &&
      !/\b(?:RETIFICACAO\s+(?:DO\s+)?INCRA|AREA\s+REMANESCENTE\s+RURAL)\b/.test(ato));

  const sinalizacaoIptu = /\b(?:IPTU|CONTRIBUINTE\s*(?:MUNICIPAL)?\s*N[º°.]*|SQL\s*\d{3})\b/.test(full);

  if (expressamenteUrbanizado) {
    return {
      ehRural: false,
      descartadoPorUrbanizacao: true,
      motivoDescarte: 'Imóvel expressamente convertido para zona urbana / descaracterizado no INCRA.',
      sinalizacaoIptu,
    };
  }

  return {
    ehRural: true,
    descartadoPorUrbanizacao: false,
    motivoDescarte: null,
    sinalizacaoIptu,
  };
}

function inferirCodigoAtoItn003(textoAto: string, ehAbertura: boolean): number {
  const t = norm(textoAto);
  if (ehAbertura || /\bABERTURA\s+DE\s+MATRICULA\b/.test(t)) return 1;
  if (
    /\b(?:COMPRA\s+E\s+VENDA|VENDA\s+E\s+COMPRA|DOACAO|PERMUTA|DACAO|ARREMATACAO|ADJUDICACAO|TRANSMISSAO)\b/.test(
      t,
    )
  ) {
    return 4;
  }
  return 5;
}

/**
 * Função pura de classificação e extração estruturada ITN 003 v1.3.0.
 */
export function classificarAtoMapaRegistral(
  input: ClassificarAtoInput,
): MapaRegistralCandidatoAuditado | null {
  const cns = (input.cns || '124594').replace(/\D/g, '').padStart(6, '0').slice(-6);
  const textoCompleto = String(input.textoCompleto || '');
  let textoAto = String(input.textoAtoMes || '').trim();
  let matchingBloco: ReturnType<typeof extrairBlocosAtosNoPeriodo>[number] | undefined;

  if (!textoAto) {
    const blocos = extrairBlocosAtosNoPeriodo(textoCompleto, input.ano, input.mes);
    matchingBloco =
      (input.numeroAto
        ? blocos.find((b) => b.numeroAto !== null && Number(b.numeroAto) === Number(input.numeroAto))
        : undefined) || blocos[0];
    textoAto = matchingBloco ? matchingBloco.bloco : textoCompleto;
  }

  const headerFromTextoAto = parseActHeaderMatches(textoAto)[0] ?? null;

  const exclusao = detectarExclusaoEscopoItn003(textoAto);
  const rural = detectarContextoRural(textoCompleto, textoAto);
  const federal = detectarEntidadeFederalDireta(textoAto, textoCompleto);

  let natureza: MapaRegistralNatureza | null = null;
  if (rural.ehRural) natureza = 'RURAL';
  else if (federal.encontrada) natureza = 'URBANO_FEDERAL';
  else if (rural.descartadoPorUrbanizacao) natureza = 'RURAL';
  else if (federal.motivoFalsoPositivo) natureza = 'URBANO_FEDERAL';

  if (!natureza) {
    return null;
  }

  const dataAtoIso =
    input.dataAtoIso ||
    matchingBloco?.dataAtoIso ||
    headerFromTextoAto?.dataAtoIso ||
    extrairDataAberturaNoPeriodo(textoAto, input.ano, input.mes) ||
    `${input.ano}-${pad2(input.mes)}-01`;
  const numeroAtoResolvido =
    input.numeroAto !== undefined
      ? input.numeroAto
        ? String(input.numeroAto)
        : null
      : matchingBloco
        ? matchingBloco.numeroAto
        : headerFromTextoAto
          ? headerFromTextoAto.numero
          : null;
  const ehAbertura = numeroAtoResolvido
    ? false
    : matchingBloco
      ? matchingBloco.ehAbertura
      : input.tipoAto === 1 || /\bABERTURA\s+DE\s+MATRICULA|MATR[IÍ]CULA\s+N[º°.]*/i.test(textoAto);
  const tipoAto =
    input.tipoAto ??
    matchingBloco?.tipoAto ??
    headerFromTextoAto?.tipoAto ??
    (ehAbertura ? 1 : /^av/i.test(String(numeroAtoResolvido || '')) ? 2 : 1);
  const numeroAto = numeroAtoResolvido;
  const atoCode = inferirCodigoAtoItn003(textoAto, ehAbertura);
  const decisaoJud =
    /\b(?:SENTENCA|DECISAO\s+JUDICIAL|MANDADO\s+JUDICIAL|USUCAPIAO|JUIZ(?:A)?\s+DE\s+DIREITO|VARA\s+CIVEL|OFICIO\s+JUDICIAL)\b/.test(
      norm(textoAto),
    );

  const cnmMatch = textoCompleto.match(/\b(\d{6}\.\d\.\d{7}-\d{2})\b/);
  const cnmCalculadoAutomaticamente = !cnmMatch;
  const cnm = cnmMatch ? cnmMatch[1]! : calcularCnmOficial(cns, input.matricula);

  const prenInfo = extrairPrenotacao(textoAto);
  const protocoloPrenotacao = input.protocoloPrenotacao ?? prenInfo.protocolo;
  const dataProtocoloIso = input.dataProtocoloIso ?? prenInfo.dataIso;
  const sicarEstadual = extrairSicarEstadual(textoCompleto);
  const carFederal = extrairCarFederal(textoCompleto);
  const codSncr = extrairCodSncr(textoCompleto);
  const cib = extrairCibNirf(textoCompleto);
  const nomeImovel = natureza === 'RURAL' ? extrairNomeImovelRural(textoCompleto) : null;
  const areaM2 = extrairAreaM2(textoCompleto);
  const addr = extrairLogradouroBasico(textoCompleto);

  let statusInicial: 'PENDENTE_REVISAO' | 'DESCARTADO' = 'PENDENTE_REVISAO';
  let motivoDescarte: string | null = null;
  let categoriaExclusao: string | null = null;

  if (exclusao.excluido) {
    statusInicial = 'DESCARTADO';
    motivoDescarte = exclusao.motivoDescarte;
    categoriaExclusao = exclusao.categoriaExclusao;
  } else if (rural.descartadoPorUrbanizacao) {
    statusInicial = 'DESCARTADO';
    motivoDescarte = rural.motivoDescarte;
    categoriaExclusao = 'RURAL_URBANIZADO';
  } else if (natureza === 'URBANO_FEDERAL' && !federal.encontrada && federal.motivoFalsoPositivo) {
    statusInicial = 'DESCARTADO';
    motivoDescarte = federal.motivoFalsoPositivo;
    categoriaExclusao = 'FALSO_POSITIVO_URBANO_FEDERAL';
  }

  const dataAtoBr = isoToBrDate(dataAtoIso) || `01/${String(input.mes).padStart(2, '0')}/${input.ano}`;
  const dataProtocoloBr = isoToBrDate(dataProtocoloIso);
  const dataMatMatch = textoCompleto.match(/\b(?:S[ãa]o Paulo|Data)[^\d]{0,20}(\d{2}\/\d{2}\/\d{4})/i);

  const payloadJson: Record<string, unknown> =
    natureza === 'RURAL'
      ? {
          tipo_imovel: 2,
          contexto_rural: 1,
          decisao_jud: decisaoJud,
          motivo_envio: 1,
          tipo_matricula_transcricao: 1,
          numero_matricula: String(input.matricula),
          data_matricula: dataMatMatch ? dataMatMatch[1]! : null,
          cnm,
          situacao: '1',
          georreferenciamento: false,
          certificacao_incra: /\bCERTIFICAC[AO]\s+INCRA|SIGEF\b/.test(norm(textoCompleto)),
          imovel_possui_nome: Boolean(nomeImovel),
          ...(nomeImovel ? { nome_imovel: nomeImovel } : {}),
          ...(codSncr ? { cod_sncr: codSncr } : {}),
          ...(cib ? { cib } : {}),
          ...(!decisaoJud ? { car: carFederal } : {}),
          ...(protocoloPrenotacao ? { protocolo_prenotacao: protocoloPrenotacao } : {}),
          ...(dataProtocoloBr ? { data_protocolo_prenotacao: dataProtocoloBr } : {}),
          tipo_ato: tipoAto,
          ...(numeroAto ? { numero_ato: numeroAto } : {}),
          ato: atoCode,
          ...(atoCode === 5 ? { alteracao_imovel: 4 } : {}),
          data_ato: dataAtoBr,
          ...(areaM2 ? { area_terreno_total: { valor: areaM2, unidade: 1 } } : {}),
          dados_imovel: [
            {
              logradouro: addr.logradouro,
              ...(addr.complemento ? { complemento: addr.complemento } : {}),
              cod_ibge_municipio: 3550308,
              uf: 35,
            },
          ],
        }
      : {
          tipo_imovel: 1,
          contexto_urbano: 1,
          decisao_jud: decisaoJud,
          motivo_envio: 1,
          tipo_matricula_transcricao: 1,
          numero_matricula: String(input.matricula),
          data_matricula: dataMatMatch ? dataMatMatch[1]! : null,
          cnm,
          situacao: '1',
          georreferenciamento: false,
          ...(protocoloPrenotacao ? { protocolo_prenotacao: protocoloPrenotacao } : {}),
          ...(dataProtocoloBr ? { data_protocolo_prenotacao: dataProtocoloBr } : {}),
          tipo_ato: tipoAto,
          ...(numeroAto ? { numero_ato: numeroAto } : {}),
          ato: atoCode,
          data_ato: dataAtoBr,
          ...(areaM2 ? { area_terreno_total: { valor: areaM2, unidade: 1 } } : {}),
          dados_imovel: [
            {
              tipo_logradouro: 10,
              logradouro: addr.logradouro,
              cod_ibge_municipio: 3550308,
              uf: 35,
            },
          ],
        };

  return {
    recordKey: buildMapaRecordKey(input.matricula, input.ano, input.mes, numeroAto, natureza),
    matricula: input.matricula,
    cnm,
    cnmCalculadoAutomaticamente,
    natureza,
    atoTipo: ehAbertura ? 'ABERTURA' : tipoAto === 2 ? `Av.${numeroAto || ''}` : `R.${numeroAto || ''}`,
    tipoAto,
    numeroAto,
    dataAto: dataAtoIso,
    protocoloPrenotacao,
    dataProtocoloPrenotacao: dataProtocoloIso,
    decisaoJud,
    sinalizacaoIptu: rural.sinalizacaoIptu,
    sicarEstadualDetectado: sicarEstadual,
    entidadeFederalDetectada: federal.entidade,
    statusInicial,
    motivoDescarte,
    categoriaExclusao,
    trechoOcr: textoAto.replace(/\s+/g, ' ').trim().slice(0, 4000),
    payloadJson,
  };
}

function getWebriReadOnlySqlConfig(): sql.config {
  const remoteCfg = runtimeDirective.getRemoteConfig();
  return {
    user: env.SQL_SERVER_USER,
    password: env.SQL_SERVER_PASSWORD,
    database: remoteCfg.sqlDatabase || env.SQL_SERVER_DATABASE || 'WEBRI',
    server: remoteCfg.sqlHost || env.SQL_SERVER_HOST,
    port: Number(process.env.SQL_SERVER_PORT || 1433),
    requestTimeout: 20_000,
    connectionTimeout: 8_000,
    pool: { max: 2, min: 0, idleTimeoutMillis: 10_000 },
    options: {
      encrypt:
        process.env.SQL_SERVER_ENCRYPT !== undefined
          ? process.env.SQL_SERVER_ENCRYPT === 'true'
          : env.SQL_SERVER_ENCRYPT,
      trustServerCertificate:
        process.env.SQL_SERVER_TRUST_CERT !== undefined
          ? process.env.SQL_SERVER_TRUST_CERT !== 'false'
          : env.SQL_SERVER_TRUST_CERT,
      readOnlyIntent: true,
    },
  };
}

/**
 * Audita uma competência (`ano`/`mes`) em modo 100% somente leitura no `SiplanIA` (índice GIN)
 * e enriquece opcionalmente no `SRVSQL\WEBRI` (`READ UNCOMMITTED`, `NOLOCK`, `LOCK_TIMEOUT 2000`).
 */
export async function auditarCompetenciaMapaRegistralReadOnly(params: {
  ano: number;
  mes: number;
  cns?: string;
}): Promise<AuditarMapaRegistralResult> {
  const startedAt = Date.now();
  const ano = Number(params.ano);
  const mes = Number(params.mes);
  const cns = (params.cns || '124594').replace(/\D/g, '').padStart(6, '0').slice(-6);

  if (!Number.isInteger(ano) || ano < 2009 || ano > 2100 || !Number.isInteger(mes) || mes < 1 || mes > 12) {
    return {
      sucesso: false,
      auditadoEm: new Date().toISOString(),
      duracaoMs: 0,
      ano,
      mes,
      cns,
      totalCandidatosBrutos: 0,
      fontes: { siplaniaOk: false, webriOk: false },
      itens: [],
      erro: 'Competência (ano/mês) inválida para auditoria.',
    };
  }

  const pgPool = await getSiplaniaReadOnlyPool();
  if (!pgPool) {
    return {
      sucesso: false,
      auditadoEm: new Date().toISOString(),
      duracaoMs: Date.now() - startedAt,
      ano,
      mes,
      cns,
      totalCandidatosBrutos: 0,
      fontes: { siplaniaOk: false, webriOk: false },
      itens: [],
      erro: 'Pool somente leitura do SRVSIPLANIA\\SiplanIA indisponível no momento.',
    };
  }

  const itens: MapaRegistralCandidatoAuditado[] = [];
  const seenKeys = new Set<string>();
  let totalCandidatosBrutos = 0;
  let webriOk = false;

  try {
    const mmStr = String(mes).padStart(2, '0');
    const dateToken = `/${mmStr}/${ano}`;
    const mesNome = Object.entries(MESES_PT).find(([, n]) => n === mes)?.[0] || '';
    const mesPhrase = mesNome ? `${mesNome} de ${ano}` : String(ano);

    const candsRes = await pgPool.query<{ id: number; numero: number }>(
      `
      WITH rural_cands AS MATERIALIZED (
        SELECT m.id::bigint AS id, m.numero::int AS numero
        FROM public.matricula m
        WHERE (m.tipos_de_documentos_id = 1 OR m.tipos_de_documentos_id IS NULL)
          AND m.numero BETWEEN 1 AND 99999999
          AND m.textotsvector @@ (
            to_tsquery('portuguese', 'INCRA | CCIR | NIRF | CIB | SIGEF | rural')
            && phraseto_tsquery('portuguese', $4)
          )
        LIMIT 300
      ),
      rural_filtered AS (
        SELECT r.id, r.numero
        FROM rural_cands r
        WHERE EXISTS (
          SELECT 1
          FROM public.matricula_pagina mp
          WHERE mp.matricula_id = r.id
            AND mp.texto IS NOT NULL
            AND (
              mp.texto LIKE '%' || $1 || '%'
              OR ($2 <> '' AND lower(unaccent(mp.texto)) LIKE '%' || $2 || '%' AND mp.texto LIKE '%' || $3 || '%')
            )
        )
      ),
      fed_cands AS MATERIALIZED (
        SELECT m.id::bigint AS id, m.numero::int AS numero
        FROM public.matricula m
        WHERE (m.tipos_de_documentos_id = 1 OR m.tipos_de_documentos_id IS NULL)
          AND m.numero BETWEEN 1 AND 99999999
          AND m.textotsvector @@ (
            to_tsquery(
              'portuguese',
              '(uniao & federal) | (patrimonio & uniao) | INSS | (seguro & social) | (fazenda & nacional) | SPU | RFFSA | DNIT | IBAMA | FUNAI | marinha | aforamento'
            )
            && phraseto_tsquery('portuguese', $4)
          )
        LIMIT 600
      ),
      fed_filtered AS (
        SELECT f.id, f.numero
        FROM fed_cands f
        WHERE EXISTS (
          SELECT 1
          FROM public.matricula_pagina mp
          WHERE mp.matricula_id = f.id
            AND mp.texto IS NOT NULL
            AND (
              mp.texto LIKE '%' || $1 || '%'
              OR ($2 <> '' AND lower(unaccent(mp.texto)) LIKE '%' || $2 || '%' AND mp.texto LIKE '%' || $3 || '%')
            )
            AND lower(unaccent(mp.texto)) ~ '(uniao\\s+federal|patrimonio\\s+da\\s+uniao|\\binss\\b|seguro\\s+social|fazenda\\s+nacional|\\bspu\\b|rffsa|dnit|ibama|funai|marinha|aforamento|oficio\\s+sei)'
        )
      ),
      uniao AS (
        SELECT id, numero FROM rural_filtered
        UNION
        SELECT id, numero FROM fed_filtered
      )
      SELECT u.id, u.numero
      FROM uniao u
      ORDER BY u.numero ASC
      LIMIT 300
      `,
      [dateToken, mesNome ? `de ${mesNome} de ${ano}` : '', String(ano), mesPhrase],
    );

    const candRows = candsRes.rows || [];
    totalCandidatosBrutos = candRows.length;

    if (candRows.length > 0) {
      const ids = candRows.map((r) => Number(r.id));
      const numById = new Map(candRows.map((r) => [Number(r.id), Number(r.numero)]));

      const pagesRes = await pgPool.query<{
        matricula_id: number;
        pagina_num: number;
        texto: string;
      }>(
        `
        SELECT
          mp.matricula_id::bigint AS matricula_id,
          CASE WHEN mp.pagina ~ '^[0-9]+$' THEN mp.pagina::int ELSE 1 END AS pagina_num,
          COALESCE(mp.texto, '') AS texto
        FROM public.matricula_pagina mp
        WHERE mp.matricula_id = ANY($1::bigint[])
          AND mp.texto IS NOT NULL
        ORDER BY mp.matricula_id ASC,
                 CASE WHEN mp.pagina ~ '^[0-9]+$' THEN mp.pagina::int ELSE 999999 END ASC
        `,
        [ids],
      );

      const textoPorMatriculaId = new Map<number, string>();
      for (const row of pagesRes.rows || []) {
        const mId = Number(row.matricula_id);
        const prev = textoPorMatriculaId.get(mId) || '';
        textoPorMatriculaId.set(mId, prev ? `${prev}\n${row.texto}` : row.texto);
      }

      // Enriquecimento opcional somente leitura no SRVSQL\WEBRI
      let sqlPool: sql.ConnectionPool | null = null;
      const webriAberturaMap = new Map<number, string>();
      try {
        if (env.SQL_SERVER_HOST && env.SQL_SERVER_USER) {
          sqlPool = await new sql.ConnectionPool(getWebriReadOnlySqlConfig()).connect();
          const matNums = candRows.map((c) => Number(c.numero)).filter((n) => n > 0).slice(0, 300);
          if (matNums.length > 0) {
            const req = sqlPool.request();
            const qRes = await req.query<{ Matricula: number; DataAbertura: Date | null }>(`
              SET TRANSACTION ISOLATION LEVEL READ UNCOMMITTED;
              SET LOCK_TIMEOUT 2000;
              SELECT TOP 300
                CAST(m.MatNumero AS INT) AS Matricula,
                m.MatData AS DataAbertura
              FROM dbo.tblMatriculas m WITH (NOLOCK)
              WHERE m.MatNumero IN (${matNums.join(',')});
            `);
            webriOk = true;
            for (const row of qRes.recordset || []) {
              if (row.DataAbertura instanceof Date && !Number.isNaN(row.DataAbertura.getTime())) {
                webriAberturaMap.set(Number(row.Matricula), row.DataAbertura.toISOString().slice(0, 10));
              }
            }
          }
        }
      } catch (sqlErr) {
        logger.warn(`[MAPA_REGISTRAL_RO] Aviso ao enriquecer no WEBRI: ${(sqlErr as Error)?.message}`);
      } finally {
        if (sqlPool) {
          await sqlPool.close().catch(() => {});
        }
      }

      for (const mId of ids) {
        const matricula = numById.get(mId) || 0;
        const textoCompleto = textoPorMatriculaId.get(mId) || '';
        if (!matricula || !textoCompleto) continue;

        const blocos = extrairBlocosAtosNoPeriodo(textoCompleto, ano, mes);
        if (blocos.length === 0) continue;

        for (const bloco of blocos) {
          const item = classificarAtoMapaRegistral({
            matricula,
            textoCompleto,
            textoAtoMes: bloco.bloco,
            dataAtoIso: bloco.dataAtoIso,
            numeroAto: bloco.numeroAto,
            tipoAto: bloco.tipoAto,
            ano,
            mes,
            cns,
          });
          if (!item) continue;

          const dataMatWebri = webriAberturaMap.get(matricula);
          if (dataMatWebri && !item.payloadJson.data_matricula) {
            item.payloadJson.data_matricula = isoToBrDate(dataMatWebri);
          }

          if (!seenKeys.has(item.recordKey)) {
            seenKeys.add(item.recordKey);
            itens.push(item);
          }
        }
      }
    }

    return {
      sucesso: true,
      auditadoEm: new Date().toISOString(),
      duracaoMs: Date.now() - startedAt,
      ano,
      mes,
      cns,
      totalCandidatosBrutos,
      fontes: { siplaniaOk: true, webriOk },
      itens,
      erro: null,
    };
  } catch (err: any) {
    logger.warn(`[MAPA_REGISTRAL_RO] Erro na auditoria ${ano}/${mes}: ${err?.message || err}`);
    return {
      sucesso: false,
      auditadoEm: new Date().toISOString(),
      duracaoMs: Date.now() - startedAt,
      ano,
      mes,
      cns,
      totalCandidatosBrutos,
      fontes: { siplaniaOk: false, webriOk },
      itens,
      erro: String(err?.message || err).slice(0, 220),
    };
  }
}
