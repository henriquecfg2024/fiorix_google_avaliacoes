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

export interface GeoMetadataConnector {
  utmPointsCount: number;
  sampleLatLon: Array<[number, number]>;
  centroidLatLon: [number, number] | null;
  bboxMatricula: {
    minLat: number;
    maxLat: number;
    minLon: number;
    maxLon: number;
  } | null;
  areaHaExtraida: number | null;
}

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
  geoMetadata: GeoMetadataConnector | null;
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
export function detectarExclusaoEscopoItn003(
  textoAto: string,
  tipoAto?: number | null,
): {
  excluido: boolean;
  categoriaExclusao: string | null;
  motivoDescarte: string | null;
} {
  const t = norm(textoAto);

  //Averbação acessória exclusiva de cláusulas restritivas (ex.: Av.15/Av.45 após R. de doação)
  const ehAverbacao = tipoAto === 2 || /^\s*AV\s*\.?\s*\d+/i.test(textoAto);
  const temClausulaRestritiva =
    /\b(?:IMPENHORABILIDADE|INCOMUNICABILIDADE|INALIENABILIDADE|GRAVAME\s+DA\s+IMPENHORABILIDADE)\b/.test(
      t,
    );
  const ehAtoPrincipalTransmissaoOuAlteracao =
    /\b(?:VENDEU|VENDERAM|DOOU|DOARAM|TRANSFERIU|TRANSFERIRAM|ALIENOU|ALIENARAM|PERMUTOU|PERMUTARAM|ADJUDICOU|ARREMATACAO|ARREMATOU|DESMEMBRAMENTO|DESMEMBRA-SE|UNIFICACAO|FUSAO|REMEMBRAMENTO|ABERTURA\s+DE\s+MATRICULA|USUCAPIAO|USUCAPIDO|RETIFICACAO\s+DE\s+AREA|RETIFICACAO\s+(?:PERIMETRAL|DO\s+INCRA)|GEORREFERENCIAMENTO)\b/.test(
      t,
    );
  if (ehAverbacao && temClausulaRestritiva && !ehAtoPrincipalTransmissaoOuAlteracao) {
    return {
      excluido: true,
      categoriaExclusao: 'CLAUSULA_RESTRITIVA',
      motivoDescarte:
        'Averbação acessória exclusiva de cláusulas restritivas (impenhorabilidade/incomunicabilidade/inalienabilidade) — fora do escopo da ITN 003.',
    };
  }

  // Averbações pessoais / administrativas acessórias sem transmissão nem alteração física do imóvel
  if (ehAverbacao && !ehAtoPrincipalTransmissaoOuAlteracao) {
    const ehEstadoCivil =
      /\b(?:ALTERACAO\s+DO\s+ESTADO\s+CIVIL|CONTRAIU\s+MATRIMONIO|CASAMENTO\s+CELEBRADO|TERMO\s+DE\s+OBITO|CERTIDAO\s+DE\s+(?:CASAMENTO|OBITO)|PASSOU\s+A\s+(?:SER\s+O\s+DE\s+(?:VIUV[OA]|DIVORCIAD[OA]|CASAD[OA]|SEPARAD[OA])|CHAMAR(?:-SE)?)|DIVORCIO\s+CONSENSUAL|AVERBACAO\s+DE\s+(?:CASAMENTO|OBITO|DIVORCIO))\b/.test(
        t,
      );
    if (ehEstadoCivil) {
      return {
        excluido: true,
        categoriaExclusao: 'AVERBACAO_PESSOAL_ACESSORIA',
        motivoDescarte:
          'Averbação pessoal acessória de alteração de estado civil / casamento / óbito sem transmissão imobiliária — fora do escopo da ITN 003.',
      };
    }

    const ehAfetacaoEmpresarial =
      /\b(?:DESTINA-SE\s+A\s+ATIVIDADE\s+EMPRESARIAL|AFETAD[OA]\s+AO\s+ATIVO\s+DA\s+EMPRESA|AFETACAO\s+(?:DO\s+IMOVEL\s+)?AO\s+ATIVO)\b/.test(
        t,
      );
    if (ehAfetacaoEmpresarial) {
      return {
        excluido: true,
        categoriaExclusao: 'AVERBACAO_PESSOAL_ACESSORIA',
        motivoDescarte:
          'Averbação acessória de afetação empresarial ao ativo da firma individual sem nova transmissão — fora do escopo da ITN 003.',
      };
    }

    const ehConsultaReceita =
      /\b(?:CONSULTA\s+PUBLICA\s+(?:FEITA\s+)?AO\s+CADASTRO\s+DE\s+PESSOAS?\s+FISICAS?|CONSULTA\s+PUBLICA[\s\S]{0,40}(?:RECEITA\s+FEDERAL|CPF\/MF|CNPJ\/MF))\b/.test(
        t,
      );
    if (ehConsultaReceita) {
      return {
        excluido: true,
        categoriaExclusao: 'AVERBACAO_PESSOAL_ACESSORIA',
        motivoDescarte:
          'Averbação meramente cadastral de consulta pública de CPF/CNPJ na Receita Federal — fora do escopo da ITN 003.',
      };
    }

    const ehAlteracaoContratualJucesp =
      /\b(?:JUCESP|JUNTA\s+COMERCIAL|ALTERACAO\s+CONTRATUAL|ALTERACAO\s+DE\s+DENOMINACAO\s+SOCIAL|ALTERACAO\s+DA\s+RAZAO\s+SOCIAL|ALTERACAO\s+DE\s+SEDE\s+SOCIAL)\b/.test(
        t,
      ) && !/\b(?:INTEGRALIZACAO|INCORPORACAO\s+DE\s+IMOVEL|CISAO\s+PARCIAL)\b/.test(t);
    if (ehAlteracaoContratualJucesp) {
      return {
        excluido: true,
        categoriaExclusao: 'AVERBACAO_PESSOAL_ACESSORIA',
        motivoDescarte:
          'Averbação societária acessória (JUCESP: denominação/endereço/contrato social) sem transmissão ou alteração física do imóvel — fora do escopo da ITN 003.',
      };
    }

    const ehCancelamentoClausulaResolutiva =
      /\b(?:CANCELAD[OA]\s+A\s+CLAUSULA\s+RESOLUTIVA|CANCELAMENTO\s+DA\s+CLAUSULA\s+RESOLUTIVA)\b/.test(
        t,
      );
    if (ehCancelamentoClausulaResolutiva) {
      return {
        excluido: true,
        categoriaExclusao: 'AVERBACAO_PESSOAL_ACESSORIA',
        motivoDescarte:
          'Averbação acessória de cancelamento de cláusula resolutiva por quitação — fora do escopo da ITN 003.',
      };
    }

    const ehTestamentoAcessorioPartilha =
      /\b(?:DO\s+TESTAMENTO\s+DEIXADO\s+PEL[OA]|TESTAMENTO[\s\S]{0,140}FORMAL\s+DE\s+PARTILHA)\b/.test(
        t,
      );
    if (ehTestamentoAcessorioPartilha) {
      return {
        excluido: true,
        categoriaExclusao: 'AVERBACAO_PESSOAL_ACESSORIA',
        motivoDescarte:
          'Averbação de testamento acessória ao Formal de Partilha registrado no mesmo protocolo — fora do escopo da ITN 003.',
      };
    }

    const ehArt213CircunscricaoOuErroMaterial =
      /\b213\b[\s\S]{0,30}\bI\b[\s\S]{0,15}\bA\b/.test(t) &&
      /\b(?:CIRCUNSCRICAO|DIGITO\s+(?:CONTROLE|CADASTRAL)|ERRO\s+MATERIAL)\b/.test(t) &&
      !/\b(?:RETIFICACAO\s+DE\s+AREA|AREA\s+TOTAL\s+PASSA|MEDIDAS\s+PERIMETRAIS)\b/.test(t);
    if (ehArt213CircunscricaoOuErroMaterial) {
      return {
        excluido: true,
        categoriaExclusao: 'AVERBACAO_PESSOAL_ACESSORIA',
        motivoDescarte:
          'Averbação ex officio (art. 213, I, "a") restrita a circunscrição ou erro material cadastral sem alteração física — fora do escopo da ITN 003.',
      };
    }

    const ehTransporteAverbacaoAnterior =
      /\bDAS\s+AVERBACOES\s+FEITAS\s+SOB\s+OS?\s+N[º°.\s]*\S*[\s\S]{0,140}\bNA\s+MATRICULA\s+N[º°.]*/.test(
        t,
      ) && !/\bABERTURA\s+DE\s+MATRICULA\b/.test(t);
    if (ehTransporteAverbacaoAnterior) {
      return {
        excluido: true,
        categoriaExclusao: 'AVERBACAO_PESSOAL_ACESSORIA',
        motivoDescarte:
          'Transporte meramente formal de averbação anterior na abertura da matrícula — fora do escopo da ITN 003.',
      };
    }
  }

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
      re: /\bARRESTO\b|\bSEQUESTRO\b|\bARROLAMENTO\b|\bAVERBACAO\s+PREMONITORIA\b/,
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

  return {
    excluido: false,
    categoriaExclusao: null,
    motivoDescarte: null,
  };
}

const UTM_WGS84_A = 6378137.0;
const UTM_WGS84_F = 1 / 298.257223563;
const UTM_WGS84_E2 = 2 * UTM_WGS84_F - UTM_WGS84_F * UTM_WGS84_F;
const UTM_WGS84_EP2 = UTM_WGS84_E2 / (1 - UTM_WGS84_E2);
const UTM_K0_23 = 0.9996;
const UTM_FE_23 = 500000.0;
const UTM_FN_23S = 10000000.0;
const UTM_23_LON0 = (-45 * Math.PI) / 180;

export function utm23sToLatLon(easting: number, northing: number): { lat: number; lon: number } {
  const x = easting - UTM_FE_23;
  const y = northing - UTM_FN_23S;
  const m = y / UTM_K0_23;
  const mu =
    m /
    (UTM_WGS84_A *
      (1 -
        UTM_WGS84_E2 / 4 -
        (3 * UTM_WGS84_E2 * UTM_WGS84_E2) / 64 -
        (5 * Math.pow(UTM_WGS84_E2, 3)) / 256));
  const sqrtOneMinusE2 = Math.sqrt(1 - UTM_WGS84_E2);
  const e1 = (1 - sqrtOneMinusE2) / (1 + sqrtOneMinusE2);
  const phi1 =
    mu +
    ((3 * e1) / 2 - (27 * Math.pow(e1, 3)) / 32) * Math.sin(2 * mu) +
    ((21 * e1 * e1) / 16 - (55 * Math.pow(e1, 4)) / 32) * Math.sin(4 * mu) +
    ((151 * Math.pow(e1, 3)) / 96) * Math.sin(6 * mu) +
    ((1097 * Math.pow(e1, 4)) / 512) * Math.sin(8 * mu);

  const sinP = Math.sin(phi1);
  const cosP = Math.cos(phi1);
  const tanP = Math.tan(phi1);
  const n1 = UTM_WGS84_A / Math.sqrt(1 - UTM_WGS84_E2 * sinP * sinP);
  const t1 = tanP * tanP;
  const c1 = UTM_WGS84_EP2 * cosP * cosP;
  const r1 = (UTM_WGS84_A * (1 - UTM_WGS84_E2)) / Math.pow(1 - UTM_WGS84_E2 * sinP * sinP, 1.5);
  const d = x / (n1 * UTM_K0_23);

  const latRad =
    phi1 -
    ((n1 * tanP) / r1) *
      ((d * d) / 2 -
        ((5 + 3 * t1 + 10 * c1 - 4 * c1 * c1 - 9 * UTM_WGS84_EP2) * Math.pow(d, 4)) / 24 +
        ((61 + 90 * t1 + 298 * c1 + 45 * t1 * t1 - 252 * UTM_WGS84_EP2 - 3 * c1 * c1) *
          Math.pow(d, 6)) /
          720);
  const lonRad =
    UTM_23_LON0 +
    (d -
      ((1 + 2 * t1 + c1) * Math.pow(d, 3)) / 6 +
      ((5 - 2 * c1 + 28 * t1 - 3 * c1 * c1 + 8 * UTM_WGS84_EP2 + 24 * t1 * t1) *
        Math.pow(d, 5)) /
        120) /
      cosP;

  return {
    lat: Number(((latRad * 180) / Math.PI).toFixed(7)),
    lon: Number(((lonRad * 180) / Math.PI).toFixed(7)),
  };
}

function parseUtmNumberConnector(raw: string, expectedIntDigits: 6 | 7): number | null {
  const s = String(raw || '').trim().replace(/\s+/g, '');
  if (!s) return null;
  const digitsOnly = s.replace(/\D/g, '');
  if (digitsOnly.length < expectedIntDigits) return null;
  if (s.includes(',')) {
    const lastComma = s.lastIndexOf(',');
    const intPart = s.slice(0, lastComma).replace(/\D/g, '');
    const decPart = s.slice(lastComma + 1).replace(/\D/g, '');
    if (intPart.length === expectedIntDigits) {
      const val = Number(`${intPart}.${decPart || '0'}`);
      return Number.isFinite(val) ? val : null;
    }
  }
  const intPart = digitsOnly.slice(0, expectedIntDigits);
  const decPart = digitsOnly.slice(expectedIntDigits);
  const val = Number(`${intPart}.${decPart || '0'}`);
  return Number.isFinite(val) ? val : null;
}

export function extrairGeoMetadataDoOcr(
  textoCompleto: string,
  areaHaExtraida?: number | null,
): GeoMetadataConnector {
  const clean = String(textoCompleto || '').replace(/\r\n/g, '\n');
  const points: Array<[number, number]> = [];
  const dedup = new Set<string>();

  const pushPt = (lat: number, lon: number) => {
    if (
      !Number.isFinite(lat) ||
      !Number.isFinite(lon) ||
      lat < -24.1 ||
      lat > -23.2 ||
      lon < -47.0 ||
      lon > -46.1
    ) {
      return;
    }
    const latR = Number(lat.toFixed(6));
    const lonR = Number(lon.toFixed(6));
    const key = `${latR}|${lonR}`;
    if (dedup.has(key)) return;
    dedup.add(key);
    points.push([latR, lonR]);
  };

  const reNE =
    /\b(?:N|Y)\s*[:=]?\s*(7[.,]\d{3}[.,]\d{3}(?:[.,]\d{1,4})?)[\s,.;eEyYnNxX/()=:-]{1,22}\b(?:E|X)\s*[:=]?\s*(3\d{2}[.,]?\d{3}(?:[.,]\d{1,6}|\d{1,4})?)/gi;
  for (const m of clean.matchAll(reNE)) {
    const n = parseUtmNumberConnector(m[1]!, 7);
    const e = parseUtmNumberConnector(m[2]!, 6);
    if (n && e && n >= 7_320_000 && n <= 7_450_000 && e >= 290_000 && e <= 420_000) {
      const { lat, lon } = utm23sToLatLon(e, n);
      pushPt(lat, lon);
    }
  }

  const reEN =
    /(?:\b(?:E|X)\s*[:=]?\s*|\bUTM\s+)(3\d{2}[.,]?\d{3}(?:[.,]\d{1,6}|\d{1,4})?)[\s,.;eEyYnNxX/()=:-]{1,24}(7[.,]\d{3}[.,]\d{3}(?:[.,]\d{1,6})?)/gi;
  for (const m of clean.matchAll(reEN)) {
    const e = parseUtmNumberConnector(m[1]!, 6);
    const n = parseUtmNumberConnector(m[2]!, 7);
    if (n && e && n >= 7_320_000 && n <= 7_450_000 && e >= 290_000 && e <= 420_000) {
      const { lat, lon } = utm23sToLatLon(e, n);
      pushPt(lat, lon);
    }
  }

  const reLatLon = /(-23\.\d{4,7})\s*[,;\s/]\s*(-46\.\d{4,7})/g;
  for (const m of clean.matchAll(reLatLon)) {
    pushPt(Number(m[1]), Number(m[2]));
  }

  const reDms =
    /(2[34])[°º]\s*(\d{1,2})['′]\s*(\d{1,2}(?:[.,]\d+)?)["″]?\s*S[^\n\r]{0,30}?(4[67])[°º]\s*(\d{1,2})['′]\s*(\d{1,2}(?:[.,]\d+)?)["″]?\s*[WO]/gi;
  for (const m of clean.matchAll(reDms)) {
    const lat = -(Number(m[1]) + Number(m[2]) / 60 + Number(String(m[3]).replace(',', '.')) / 3600);
    const lon = -(Number(m[4]) + Number(m[5]) / 60 + Number(String(m[6]).replace(',', '.')) / 3600);
    pushPt(lat, lon);
  }

  let sampleLatLon: Array<[number, number]> = points;
  if (points.length > 40) {
    const step = points.length / 40;
    const sampled: Array<[number, number]> = [];
    for (let i = 0; i < 40; i += 1) {
      sampled.push(points[Math.min(points.length - 1, Math.floor(i * step))]!);
    }
    sampleLatLon = sampled;
  }

  let centroidLatLon: [number, number] | null = null;
  let bboxMatricula: GeoMetadataConnector['bboxMatricula'] = null;
  if (points.length > 0) {
    let sumLat = 0;
    let sumLon = 0;
    let minLat = Infinity;
    let maxLat = -Infinity;
    let minLon = Infinity;
    let maxLon = -Infinity;
    for (const [lat, lon] of points) {
      sumLat += lat;
      sumLon += lon;
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
      if (lon < minLon) minLon = lon;
      if (lon > maxLon) maxLon = lon;
    }
    centroidLatLon = [
      Number((sumLat / points.length).toFixed(6)),
      Number((sumLon / points.length).toFixed(6)),
    ];
    bboxMatricula = { minLat, maxLat, minLon, maxLon };
  }

  return {
    utmPointsCount: points.length,
    sampleLatLon,
    centroidLatLon,
    bboxMatricula,
    areaHaExtraida: areaHaExtraida ?? null,
  };
}

export function extrairCarFederal(texto: string): string | null {
  const compact = String(texto || '').replace(/\r?\n/g, ' ').toUpperCase();
  const m = compact.match(
    /\b([A-Z]{2})[\s\-]*(\d{7})[\s\-]*((?:[A-Z0-9]{4}[.\s]?){7}[A-Z0-9]{4})\b/,
  );
  if (!m) return null;
  const hash32 = m[3]!.replace(/[^A-Z0-9]/g, '');
  if (hash32.length !== 32 || !/[0-9]/.test(hash32)) return null;
  return `${m[1]!}-${m[2]!}-${hash32}`;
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
  const clean = String(texto || '').replace(/\r?\n/g, ' ').replace(/\s+/g, ' ');
  const stripTrailing = (raw: string) =>
    raw
      .replace(
        /\s*(?:,|;|\(|desta\s+Capital|deste\s+Estado|situad[oa]|localizad[oa]|no\s+bairro|no\s+munic[íi]pio|confrontando|com\s+[áa]rea|inscrit[oa]).*$/i,
        '',
      )
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 100);

  const mPrioridade = clean.match(
    /\b((?:S[ÍI]TIO|FAZENDA|CH[ÁA]CARA|EST[ÂA]NCIA)\s+(?:DENOMINAD[OA]\s+)?["“]?[A-ZÀ-Ú0-9][A-ZÀ-Úa-zà-ú0-9\s-]{2,60}["”]?)/i,
  );
  if (mPrioridade) {
    const cleaned = stripTrailing(mPrioridade[1]!.replace(/denominad[oa]\s+/i, '').replace(/["“”]/g, ''));
    if (cleaned.length >= 4) return cleaned;
  }

  // Fallback para Gleba apenas quando não for citação de confrontante ("dividindo com a Gleba ...")
  const glebaRe =
    /\b(GLEBA\s+[A-ZÀ-Ú0-9][A-ZÀ-Úa-zà-ú0-9\s-]{1,50})/gi;
  let gm: RegExpExecArray | null;
  while ((gm = glebaRe.exec(clean)) !== null) {
    const prev = clean.slice(Math.max(0, gm.index - 45), gm.index);
    if (/\b(?:confronta(?:ndo)?|divid(?:e|indo)|divisa|com\s+a|com\s+o|ao\s+norte|ao\s+sul|a\s+leste|a\s+oeste)\b/i.test(prev)) {
      continue;
    }
    const cleaned = stripTrailing(gm[1]!);
    if (cleaned.length >= 4) return cleaned;
  }
  return null;
}

function parseBrDecimal(raw: string): number | null {
  const cleaned = raw.trim();
  const normalized = cleaned.includes(',') ? cleaned.replace(/\./g, '').replace(',', '.') : cleaned;
  const val = Number(normalized);
  return Number.isFinite(val) && val > 0 ? Math.round(val * 10000) / 10000 : null;
}

function extrairAreaRuralOuUrbana(
  textoAto: string,
  textoCompleto: string,
): { areaM2: number | null; areaRural: { valor: number; unidade: number } | null } {
  const fontes = [textoAto, textoCompleto];
  for (const src of fontes) {
    const mGlobal = src.match(
      /(?:[áa]rea\s+(?:global|total|constru[íi]da)|encerrando\s+a\s+[áa]rea\s+(?:global|total))\s+(?:de\s+)?([0-9]{1,3}(?:\.[0-9]{3})*,[0-9]{1,4}|[0-9]+(?:\.[0-9]+)?)\s*(?:m2|m²|metros\s+quadrados)/i,
    );
    if (mGlobal) {
      const val = parseBrDecimal(mGlobal[1]!);
      if (val) return { areaM2: val, areaRural: { valor: val, unidade: 1 } };
    }
  }
  for (const src of fontes) {
    const mM2 = src.match(
      /([0-9]{1,3}(?:\.[0-9]{3})*,[0-9]{1,4}|[0-9]+(?:\.[0-9]+)?)\s*(?:m2|m²|metros\s+quadrados)/i,
    );
    if (mM2) {
      const val = parseBrDecimal(mM2[1]!);
      if (val) return { areaM2: val, areaRural: { valor: val, unidade: 1 } };
    }
  }
  for (const src of fontes) {
    const mHa = src.match(
      /\b([0-9]{1,3}(?:\.[0-9]{3})*,[0-9]{1,4}|[0-9]+(?:\.[0-9]+)?)\s*(?:ha|hectares?)\b/i,
    );
    if (mHa) {
      const val = parseBrDecimal(mHa[1]!);
      if (val) return { areaM2: null, areaRural: { valor: val, unidade: 2 } };
    }
    const mHaIncra = src.match(
      /em\s+hectares\s*:?\s*[áa]rea\s+total\s*[;:]\s*([0-9]{1,3}(?:\.[0-9]{3})*,[0-9]{1,4})/i,
    );
    if (mHaIncra) {
      const val = parseBrDecimal(mHaIncra[1]!);
      if (val) return { areaM2: null, areaRural: { valor: val, unidade: 2 } };
    }
  }
  return { areaM2: null, areaRural: null };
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

function inferirTipoLogradouro(raw: string): { codigo: number; nomeLimpo: string } {
  const clean = raw.replace(/\s+/g, ' ').trim();
  const rules: Array<{ re: RegExp; codigo: number }> = [
    { re: /^(?:avenida|av\.?)\s+/i, codigo: 26 },
    { re: /^(?:rua|r\.?)\s+/i, codigo: 250 },
    { re: /^(?:alameda|al\.?)\s+/i, codigo: 10 },
    { re: /^(?:estrada|estr\.?)\s+/i, codigo: 91 },
    { re: /^(?:rodovia|rod\.?)\s+/i, codigo: 246 },
    { re: /^(?:pra[çc]a|p[çc]\.?)\s+/i, codigo: 208 },
    { re: /^(?:travessa|tv\.?)\s+/i, codigo: 289 },
    { re: /^(?:largo|lgo\.?)\s+/i, codigo: 143 },
  ];
  for (const r of rules) {
    if (r.re.test(clean)) {
      const stripped = clean.replace(r.re, '').trim();
      return {
        codigo: r.codigo,
        nomeLimpo: (stripped || clean).slice(0, 150),
      };
    }
  }
  return {
    codigo: 250,
    nomeLimpo: (clean || 'Endereço a confirmar no OCR').slice(0, 150),
  };
}

function extrairEnderecoCompleto(
  textoCompleto: string,
  textoAto?: string,
): {
  tipo_logradouro: number;
  logradouro: string;
  numero_logradouro: string;
  complemento?: string;
  cep: string | null;
} {
  const full = String(textoCompleto || '').replace(/\s+/g, ' ');
  const ato = String(textoAto || '').replace(/\s+/g, ' ');

  const cepMatch =
    ato.match(/\bCEP[:\s]*(\d{5})[\s.-]?(\d{3})\b/i) ||
    full.match(/\bCEP[:\s]*(\d{5})[\s.-]?(\d{3})\b/i);
  const cep = cepMatch ? `${cepMatch[1]}-${cepMatch[2]}` : null;

  const numAtualMatch = full.match(
    /atualmente\s+(?:[ée]\s+)?lan[çc]ado\s+pelo\s+n[º°.]*\s*(\d{1,8}[A-Za-z]?)/i,
  );

  const imovelBlockMatch = full.match(
    /IM[ÓO]VEL\s*:?\s*[\s\S]{0,420}?((?:Avenida|Av\.|Rua|Estrada|Rodovia|Alameda|Travessa|Pra[çc]a|Gleba|S[íi]tio)\s+[^,;\n(]{3,80})(?:[^;\n]{0,60}?(?:n[º°.]*\s*(\d{1,6}[A-Za-z]?)|(s\/n[º°]?)))?/i,
  );

  let rawStreet = imovelBlockMatch?.[1] || '';
  let capturedNum = imovelBlockMatch?.[2] || (imovelBlockMatch?.[3] ? 'S/N' : '');

  if (!rawStreet) {
    const basicMatch = full.match(
      /\b((?:Avenida|Av\.|Rua|Estrada|Rodovia|Alameda|Travessa|Gleba|S[íi]tio)\s+[^\n,;.]{3,90})/i,
    );
    rawStreet = basicMatch?.[1] || 'Endereço a confirmar no OCR';
  }

  rawStreet = rawStreet
    .replace(/,?\s*(?:s\/n[º°]?|n[º°.]*\s*\d{1,6}[A-Za-z]?)\s*$/i, '')
    .trim();

  if (!capturedNum) {
    const snCheck = full.slice(0, 600).match(/\bs\/n[º°]?\b/i);
    const numCheck = full.slice(0, 600).match(/(?:Rua|Avenida|Av\.|Estrada|Alameda)[^,;\n]{2,60},\s*n[º°.]*\s*(\d{1,6}[A-Za-z]?)/i);
    capturedNum = numCheck ? numCheck[1]! : snCheck ? 'S/N' : 'S/N';
  }

  const { codigo, nomeLimpo } = inferirTipoLogradouro(rawStreet);
  const numeroLogradouro = (numAtualMatch?.[1] || capturedNum || 'S/N')
    .replace(/\s+/g, '')
    .slice(0, 10);

  const aptMatch = full.slice(0, 600).match(/\b(APARTAMENTO\s+n[º°.]*\s*\d{1,5}|LOJA\s+n[º°.]*\s*\d{1,5})\b/i);
  const complemento = aptMatch ? aptMatch[1]!.replace(/\s+/g, ' ').trim().slice(0, 100) : undefined;

  return {
    tipo_logradouro: codigo,
    logradouro: nomeLimpo,
    numero_logradouro: numeroLogradouro,
    ...(complemento ? { complemento } : {}),
    cep,
  };
}

function extrairCifContribuinte(textoCompleto: string): string {
  const m = String(textoCompleto || '').match(
    /\bCONTRIBUINTE(?:\s+MUNICIPAL)?\s*(?:N[º°.]*)?[:\s]*(\d{3}[.\s]\d{3}[.\s]\d{4}[\s-]?\d)\b/i,
  );
  if (!m) return '';
  const digits = m[1]!.replace(/\D/g, '');
  if (digits.length !== 11) return m[1]!.trim().slice(0, 25);
  return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6, 10)}-${digits.slice(10)}`;
}

function extrairDataMatricula(textoCompleto: string): string | null {
  const head = String(textoCompleto || '').slice(0, 700);
  const numMatch = head.match(
    /\b(?:S[ãa]o\s+Pa[un]lo|Abertura|Data)[^\d\n\r]{0,20}(\d{2}\/\d{2}\/\d{4})/i,
  );
  if (numMatch) return numMatch[1]!;

  const extMatch = norm(head)
    .toLowerCase()
    .match(
      /(?:sao\s+pa[un]lo|abertura)[^0-9a-z\n]{0,20}[\s\r\n]{0,15}(\d{1,2})[º°]?\s+de\s+([a-z]+)\s+de\s+(\d\.?\d{3})/,
    );
  if (extMatch) {
    const day = Number(extMatch[1]);
    const month = MESES_PT[extMatch[2]!];
    const year = Number(extMatch[3]!.replace(/\./g, ''));
    if (month && day >= 1 && day <= 31 && year >= 1900 && year <= 2100) {
      return `${pad2(day)}/${pad2(month)}/${year}`;
    }
  }
  return null;
}

function extrairCodigoIncraValido(textoCompleto: string): { certificacaoIncra: boolean; codigoIncra: string | null } {
  const mSigef = textoCompleto.match(/\b(?:SIGEF|CERTIFICAC[ÃA]O\s+INCRA)[^A-Za-z0-9]{0,25}([A-Za-z0-9]{32})\b/i);
  if (mSigef) return { certificacaoIncra: true, codigoIncra: mSigef[1]! };
  const mSnci = textoCompleto.match(/\b(?:SNCI|CERTIFICAC[ÃA]O\s+INCRA)[^\d]{0,25}(\d{14})\b/i);
  if (mSnci) return { certificacaoIncra: true, codigoIncra: mSnci[1]! };
  return { certificacaoIncra: false, codigoIncra: null };
}

function extrairValorMonetario(textoAto: string): number {
  const clean = String(textoAto || '').replace(/\s+/g, ' ');
  const mRs = clean.match(/R\$\s*([0-9]{1,3}(?:\.[0-9]{3})*,[0-9]{2}|[0-9]+,[0-9]{2})/);
  if (mRs) {
    return parseBrDecimal(mRs[1]!) ?? 0;
  }
  const mOld = clean.match(/(?:Cr|Cz|NCz)\$\s*([0-9]{1,3}(?:\.[0-9]{3})*,[0-9]{2}|[0-9]+,[0-9]{2})/i);
  if (mOld) {
    return parseBrDecimal(mOld[1]!) ?? 0;
  }
  return 0;
}

function inferirAlteracaoTitularidade(textoAto: string): number {
  const t = norm(textoAto);
  if (/\b(?:DOACAO|DOOU|DOARAM|DONATARIO)\b/.test(t)) return 6;
  if (/\b(?:USUCAPIAO|USUCAPIDO)\b/.test(t)) return 18;
  if (/\b(?:PARTILHA|INVENTARIO|HERANCA|SUCESSAO|OBITO)\b/.test(t)) return 9;
  if (/\b(?:PERMUTA|PERMUTOU|DACAO|ADJUDICACAO|ADJUDICOU|ARREMATACAO|INCORPORACAO)\b/.test(t)) return 17;
  return 1;
}

function inferirAlteracaoImovel(textoAto: string): number {
  const t = norm(textoAto);
  if (/\b(?:DESMEMBRAMENTO|DESMEMBRA|DESTACA|DESTACADO)\b/.test(t)) return 4;
  if (/\b(?:RETIFICACAO|RETIFICA)\b/.test(t)) return 10;
  if (/\b(?:UNIFICACAO|FUSAO|REMEMBRAMENTO)\b/.test(t)) return 11;
  return 12;
}

export interface OnrPessoaPayload {
  condicao_parte?: number;
  nome_completo: string;
  estrangeiro: boolean;
  nao_CPF: boolean;
  cpf_cnpj: string | null;
  estado_civil: number;
  regime_bens?: number;
  relacao_juridica: number;
  data_inicio_rel_juridica: string;
  data_fim_rel_juridica?: string;
  percentual: number;
}

function extractCpfCnpjDigitsFromSnippet(snippet: string): string | null {
  const clean = String(snippet || '').replace(/\s+/g, ' ');
  const mCnpjDot = clean.match(/\b(\d{2}[.\s]\d{3}[.\s]\d{3}\s*\/\s*\d{4}[\s-]\d{2})\b/);
  if (mCnpjDot) {
    const d = mCnpjDot[1]!.replace(/\D/g, '');
    if (d.length === 14) return d;
  }
  const mCpfDot = clean.match(/\b(\d{3}[.\s]\d{3}[.\s]\d{3}[\s-]\d{2})\b/);
  if (mCpfDot) {
    const d = mCpfDot[1]!.replace(/\D/g, '');
    if (d.length === 11) return d;
  }
  const mPlain = clean.match(/(?:CNPJ|CPF)(?:\/MF)?\s*(?:N[º°.]*)?[:\s]*(\d{11}|\d{14})\b/i);
  if (mPlain) return mPlain[1]!;
  return null;
}

function inferirEstadoCivilERegimeFromSnippet(
  snippet: string,
  isPj: boolean,
): { estado_civil: number; regime_bens?: number } {
  if (isPj) return { estado_civil: 7 };
  const t = norm(snippet);
  let estado_civil = 1;
  if (/\b(?:UNIAO\s+ESTAVEL|CONVIVENTE)\b/.test(t)) estado_civil = 6;
  else if (/\bCASAD[OA]\b/.test(t)) estado_civil = 2;
  else if (/\bDIVORCIAD[OA]\b/.test(t)) estado_civil = 4;
  else if (/\bVIUV[OA]\b/.test(t)) estado_civil = 5;
  else if (/\bSEPARAD[OA]\s+(?:JUDICIAL|EXTRAJUDICIAL)\b/.test(t)) estado_civil = 3;
  else if (/\bSOLTEIR[OA]\b/.test(t)) estado_civil = 1;

  if (estado_civil === 2 || estado_civil === 6) {
    let regime_bens = 1;
    if (/\b(?:COMUNHAO\s+UNIVERSAL|COMUNHAO\s+DE\s+BENS[^\n.;]{0,30}ANTES\s+(?:DA\s+VIGENCIA\s+)?DA\s+LEI|ANTES\s+(?:DA\s+VIGENCIA\s+)?DA\s+LEI\s*(?:N[º°.\s]*)?6\.?515)\b/.test(t)) regime_bens = 2;
    else if (/\bSEPARACAO\s+(?:OBRIGATORIA|LEGAL)\b/.test(t)) regime_bens = 5;
    else if (/\bSEPARACAO\s+(?:TOTAL|CONVENCIONAL|DE\s+BENS)\b/.test(t)) regime_bens = 3;
    else if (/\bPARTICIPACAO\s+FINAL\b/.test(t)) regime_bens = 4;
    else if (/\b(?:COMUNHAO\s+PARCIAL|VIGENCIA\s+DA\s+LEI\s*(?:N[º°.\s]*)?6\.?515)\b/.test(t)) regime_bens = 1;
    return { estado_civil, regime_bens };
  }
  return { estado_civil };
}

function isStopPhrasePersonName(nome: string): boolean {
  const n = norm(nome);
  if (!n || n.length < 3) return true;
  if (
    /^(?:DESTE\s+ESTADO|DESTA\s+CAPITAL|DESTA\s+COMARCA|DESTE\s+MUNICIPIO|NESTA\s+CAPITAL|NESTA\s+CIDADE|COMARCA\s+DE\b|ESTADO\s+DE\b|TABELIAO\s+DE\s+NOTAS|OFICIAL\s+DE\s+REGISTRO)/.test(
      n,
    )
  ) {
    return true;
  }
  if (
    /^(?:RUA|AVENIDA|NA\s+RUA|A\s+RUA|NA\s+AVENIDA|A\s+AVENIDA|ATUALMENTE\s+RESIDENTE|RESIDENTE|JA\s+QUALIFICAD|CPF|CNPJ|RG|RNE|DOADOR|DONATARIO|OUTORGANTE|OUTORGAD)/.test(
      n,
    )
  ) {
    return true;
  }
  return false;
}

function cleanParsedPersonName(raw: string): string {
  return raw
    .replace(/^\d+\)\s*/, '')
    .replace(
      /\b(?:j[áa]\s+qualificad[oa]s?|acima\s+qualificad[oa]s?|atualmente\s+residente\b|residente\s+e?\s*domiciliad[oa]?|solteir[oa]s?|casad[oa]s?|divorciad[oa]s?|vi[úu]v[oa]s?|brasileir[oa]s?|portugu[êe]s(?:a)?|espanhol(?:a)?|maior(?:es)?|empres[áa]ri[oa]s?|comerciante|do\s+lar|autarquia\s+federal).*$/i,
      '',
    )
    .replace(/^[^A-Za-zÀ-ÿ0-9]+|[^A-Za-zÀ-ÿ0-9]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 150);
}

interface ParsedDirEntry {
  nome: string;
  cpfCnpj: string | null;
  estado_civil: number;
  regime_bens?: number;
  estrangeiro: boolean;
}

function buildPersonDirectory(textoCompleto: string): Map<string, ParsedDirEntry> {
  const dir = new Map<string, ParsedDirEntry>();
  const clean = String(textoCompleto || '')
    .replace(/-\s*\n\s*/g, '-')
    .replace(/\s+/g, ' ');

  const inssMatch = clean.match(
    /(INSTITUTO\s+NACIONAL\s+DO\s+SEGURO\s+SOCIAL(?:\s*-\s*INSS)?)[\s\S]{0,180}/i,
  );
  if (inssMatch) {
    const cpfCnpj = extractCpfCnpjDigitsFromSnippet(inssMatch[0]) || '29979036033901';
    const nome = 'INSTITUTO NACIONAL DO SEGURO SOCIAL - INSS';
    dir.set(norm(nome), {
      nome,
      cpfCnpj,
      estado_civil: 7,
      estrangeiro: false,
    });
    dir.set('INSS', dir.get(norm(nome))!);
  }

  // Padrões com CPF/CNPJ explícito precedidos de nome em maiúsculas (sem invadir o registro seguinte)
  const docRe =
    /(?:^|[\n.;:\s])(?:\d+\)\s*)?([A-ZÀ-Ú][A-ZÀ-Ú\s.'-]{3,75}?),\s*([^;\n]{0,160}?(?:CPF|CNPJ)[^;\n]{0,40}?(?:\d{3}[.\s]\d{3}[.\s]\d{3}[\s-]\d{2}|\d{2}[.\s]\d{3}[.\s]\d{3}\s*\/\s*\d{4}[\s-]\d{2}|\b\d{11}\b|\b\d{14}\b)[^.;\n]{0,110})/g;
  let m: RegExpExecArray | null;
  while ((m = docRe.exec(clean)) !== null) {
    const rawName = m[1]!.replace(/^(?:Av|R)\s*\.?\s*\d+\s*/i, '');
    const nome = cleanParsedPersonName(rawName);
    if (nome.length < 4) continue;
    const snippet = m[2]!;
    const cpfCnpj = extractCpfCnpjDigitsFromSnippet(snippet);
    const isPj =
      Boolean(cpfCnpj && cpfCnpj.length === 14) ||
      /\b(?:LTDA|S\/A|S\.A\.|EIRELI|AUTARQUIA|INSTITUTO|UNIAO\s+FEDERAL|FAZENDA\s+NACIONAL|FUNDACAO)\b/.test(
        norm(`${nome} ${snippet}`),
      );
    const ec = inferirEstadoCivilERegimeFromSnippet(snippet, isPj);
    const estr = !/\bBRASILEIR[OA]\b/.test(norm(snippet)) && /\bESTRANGEIR[OA]\b/.test(norm(snippet));
    const entry: ParsedDirEntry = {
      nome,
      cpfCnpj,
      estado_civil: ec.estado_civil,
      ...(ec.regime_bens ? { regime_bens: ec.regime_bens } : {}),
      estrangeiro: estr,
    };
    const key = norm(nome);
    const prev = dir.get(key);
    if (!prev || (!prev.cpfCnpj && entry.cpfCnpj)) {
      dir.set(key, entry);
    }
  }

  // Padrão de qualificação de cônjuges / proprietário: NOME, estado civil, regime...
  const propRe =
    /(?:PROPRIET[ÁA]RI[OA](?:S)?|ADQUIRENTE(?:S)?|OUTORGANTE(?:S)?)\s*:\s*([^;\n]{8,220})/gi;
  let pm: RegExpExecArray | null;
  while ((pm = propRe.exec(clean)) !== null) {
    const rawSeg = pm[1]!;
    const nomePart = rawSeg.split(',')[0] || '';
    const nome = cleanParsedPersonName(nomePart);
    if (nome.length < 4) continue;
    const cpfCnpj = extractCpfCnpjDigitsFromSnippet(rawSeg);
    const isPj =
      Boolean(cpfCnpj && cpfCnpj.length === 14) ||
      /\b(?:INSS|LTDA|S\/A|AUTARQUIA|UNIAO\s+FEDERAL)\b/.test(norm(rawSeg));
    const ec = inferirEstadoCivilERegimeFromSnippet(rawSeg, isPj);
    const entry: ParsedDirEntry = {
      nome,
      cpfCnpj,
      estado_civil: ec.estado_civil,
      ...(ec.regime_bens ? { regime_bens: ec.regime_bens } : {}),
      estrangeiro: false,
    };
    const key = norm(nome);
    if (!dir.has(key)) dir.set(key, entry);
  }

  return dir;
}

function lookupDir(dir: Map<string, ParsedDirEntry>, nome: string): ParsedDirEntry | undefined {
  const key = norm(nome);
  if (dir.has(key)) return dir.get(key);
  for (const [k, v] of dir.entries()) {
    if (k.includes(key) || key.includes(k)) return v;
  }
  return undefined;
}

function parsePartySegment(
  seg: string,
  dir: Map<string, ParsedDirEntry>,
  condicaoParte: number | undefined,
  dataInicio: string,
  dataFim: string | undefined,
  percentual: number,
): OnrPessoaPayload | null {
  const clean = seg.replace(/\s+/g, ' ').trim();
  if (clean.length < 3) return null;

  const isInss = /\b(?:INSS|INSTITUTO\s+NACIONAL\s+DO\s+SEGURO\s+SOCIAL)\b/.test(norm(clean));
  if (isInss) {
    const inssEntry = dir.get('INSS');
    return {
      ...(condicaoParte ? { condicao_parte: condicaoParte } : {}),
      nome_completo: inssEntry?.nome || 'INSTITUTO NACIONAL DO SEGURO SOCIAL - INSS',
      estrangeiro: false,
      nao_CPF: false,
      cpf_cnpj: inssEntry?.cpfCnpj || '29979036033901',
      estado_civil: 7,
      relacao_juridica: 1,
      data_inicio_rel_juridica: dataInicio,
      ...(dataFim ? { data_fim_rel_juridica: dataFim } : {}),
      percentual,
    };
  }

  const nameBeforeComma = clean.split(/,|\b(?:casad[oa]|solteir[oa]|divorciad[oa]|vi[úu]v[oa]|brasileir[oa]|convivente|j[áa]\s+qualificad)/i)[0] || clean;
  const nome = cleanParsedPersonName(nameBeforeComma);
  if (nome.length < 3 || isStopPhrasePersonName(nome)) return null;

  const foundDir = lookupDir(dir, nome);
  const cpfLocal = extractCpfCnpjDigitsFromSnippet(clean);
  const cpfCnpj = cpfLocal || foundDir?.cpfCnpj || null;
  const isPj =
    Boolean(cpfCnpj && cpfCnpj.length === 14) ||
    foundDir?.estado_civil === 7 ||
    /\b(?:LTDA|S\/A|S\.A\.|AUTARQUIA|UNIAO\s+FEDERAL|FAZENDA\s+NACIONAL|FUNDACAO|EMPRESA)\b/.test(norm(clean));
  const ecLocal = inferirEstadoCivilERegimeFromSnippet(clean, isPj);
  const estado_civil = isPj
    ? 7
    : ecLocal.estado_civil !== 1 || /\bSOLTEIR[OA]\b/.test(norm(clean))
      ? ecLocal.estado_civil
      : foundDir?.estado_civil ?? ecLocal.estado_civil;
  const regime_bens =
    estado_civil === 2 || estado_civil === 6
      ? ecLocal.regime_bens ?? foundDir?.regime_bens ?? 1
      : undefined;

  return {
    ...(condicaoParte ? { condicao_parte: condicaoParte } : {}),
    nome_completo: nome,
    estrangeiro: foundDir?.estrangeiro ?? false,
    nao_CPF: !cpfCnpj,
    cpf_cnpj: cpfCnpj,
    estado_civil,
    ...(regime_bens ? { regime_bens } : {}),
    relacao_juridica: 1,
    data_inicio_rel_juridica: dataInicio,
    ...(dataFim ? { data_fim_rel_juridica: dataFim } : {}),
    percentual,
  };
}

function splitNumberedItems(text: string): string[] {
  const normalized = text.replace(/\s+/g, ' ').trim();
  const hasNum = /\b1\)\s*/.test(normalized);
  if (hasNum) {
    return normalized
      .split(/(?:^|\s|;\s*e\s+|\s+e\s+)(?=\d+\)\s*)/)
      .map((s) => s.replace(/^\d+\)\s*/, '').trim())
      .filter((s) => s.length >= 3);
  }
  const bySpouseCom = normalized.split(
    /(?:,\s*|\s+)com\s+(?:sua\s+(?:esposa|mulher)\s+|seu\s+(?:marido|esposo)\s+)?(?=[A-ZÀ-Ú]{2,}(?:\s+[A-ZÀ-Ú]{2,})+)/,
  );
  const out: string[] = [];
  for (const part of bySpouseCom) {
    const subParts = part.split(
      /\s+e\s+(?!(?:CPF|CNPJ|RG|R\.?G\.?|RNE|CNH|OAB|SSP|NIRE|DETRAN|CRECI|RESIDENTE|DOMICILIAD|INSCRIT|PORTADOR|CASAD|VIUV|DIVORCIAD|SOLTEIR)\b)(?=[A-ZÀ-Ú]{2,}(?:\s+[A-ZÀ-Ú]{2,})+)/i,
    );
    for (const s of subParts) {
      const t = s.trim();
      if (t.length >= 3) out.push(t);
    }
  }
  return out;
}

function extrairPercentualIdeal(textoAto: string): number {
  const m = String(textoAto || '').match(
    /(?:parte|fra[çc][ãa]o)\s+ideal\s+(?:de\s+|correspondente\s+a\s+)?(\d{1,3}(?:,\d{1,6})?)\s*%/i,
  );
  if (!m) return 100;
  const parsed = Number(m[1]!.replace(',', '.'));
  if (!Number.isFinite(parsed) || parsed <= 0 || parsed > 100) return 100;
  return Math.round(parsed * 10000) / 10000;
}

function deduplicatePersons(list: OnrPessoaPayload[]): OnrPessoaPayload[] {
  const seenDocs = new Set<string>();
  const seenNames = new Set<string>();
  const out: OnrPessoaPayload[] = [];
  for (const p of list) {
    const docKey = p.cpf_cnpj ? p.cpf_cnpj.replace(/\D/g, '') : '';
    const nameKey = `${p.condicao_parte ?? 0}:${norm(p.nome_completo)}`;
    if (docKey) {
      if (seenDocs.has(docKey)) continue;
      seenDocs.add(docKey);
    }
    if (seenNames.has(nameKey)) continue;
    seenNames.add(nameKey);
    out.push(p);
  }
  return out;
}

function extrairDadosPessoaDoOcr(params: {
  textoAto: string;
  textoCompleto: string;
  atoCode: number;
  dataAtoBr: string;
  dataMatriculaBr: string | null;
  entidadeFederal?: string | null;
}): OnrPessoaPayload[] {
  const { textoAto, textoCompleto, atoCode, dataAtoBr, dataMatriculaBr, entidadeFederal } = params;
  const dir = buildPersonDirectory(textoCompleto);
  const atoClean = String(textoAto || '')
    .replace(/-\s*\n\s*/g, '-')
    .replace(/\s+/g, ' ')
    .replace(/selo:\s*[A-Z0-9]+.*$/i, '')
    .trim();

  if (atoCode === 4) {
    const verbMatch = atoClean.match(
      /\b(?:VENDEU|VENDERAM|DOOU|DOARAM|TRANSFERIU|TRANSFERIRAM|ALIENOU|ALIENARAM|CEDEU|CEDERAM|PERMUTOU|PERMUTARAM|ADJUDICOU)\b/i,
    );
    if (verbMatch && verbMatch.index !== undefined) {
      let beforeRaw = atoClean.slice(0, verbMatch.index).trim();
      beforeRaw = beforeRaw
        .replace(/^(?:Av|R)\s*\.?\s*\d+\s*[,.\-:]?\s*em\s+[^\n()]{5,60}(?:\([^)]*\))?\.?\s*/i, '')
        .replace(
          /^(?:Pela|Por|Da|Conforme|Nos\s+termos)\s+(?:escritura|instrumento|senten[çc]a|formal|carta|alvar[áa])[\s\S]{0,240}?(?:Tabeli[ãa]o\s+de\s+Notas(?:\s+d[ao]\s+Comarca\s+de\s+[^,]{2,40})?|Comarca\s+de\s+[^,]{2,40}|desta\s+Capital|deste\s+Estado|desta\s+Comarca|deste\s+Munic[íi]pio)\s*[,.;:\-]?\s*/i,
          '',
        )
        .replace(/^(?:Pela|Da|Conforme)\s+(?:escritura|instrumento|senten[çc]a)[^,]{0,140},\s*/i, '')
        .replace(/^(?:o\s+doador|a\s+doadora|os\s+doadores|o\s+outorgante|a\s+outorgante)[:\s]+/i, '')
        .trim();

      while (
        /^(?:desta\s+Capital|deste\s+Estado|desta\s+Comarca|deste\s+Munic[íi]pio|nesta\s+Capital|nesta\s+Cidade|Comarca\s+de\s+[^,]{2,40}|Estado\s+d[eo]\s+[^,]{2,40}|amb[oa]s\s+d[aoe]\s+[^,]{2,40})\b/i.test(
          beforeRaw,
        )
      ) {
        beforeRaw = beforeRaw.replace(/^[^,.;:]{2,50}[,.;:]\s*/, '').trim();
      }

      if (!/\b1\)\s*/.test(beforeRaw)) {
        beforeRaw = beforeRaw
          .replace(/,?\s*\b(?:atualmente\s+)?residente(?:\s+e\s+domiciliad[oa])?\b[\s\S]*$/i, '')
          .trim();
      }

      let afterRaw = atoClean.slice(verbMatch.index + verbMatch[0].length).trim();
      afterRaw = afterRaw
        .replace(/^(?:a|ao|à|aos|às|para)\s*:?\s*/i, '')
        .replace(/^[^:;.\n]{0,80}:\s*(?=1\))/, '');
      const stopIdx = afterRaw.search(
        /\b(?:a\s+parte\s+ideal|a\s+fra[çc][ãa]o\s+ideal|pelo\s+valor|o\s+im[óo]vel|avaliad[oa]\s+em|em\s+cumprimento|residentes\s+e\s+domiciliad[oa]s?)\b/i,
      );
      if (stopIdx > 0) {
        afterRaw = afterRaw.slice(0, stopIdx).trim();
      }

      const percentualTotal = extrairPercentualIdeal(atoClean);
      const grantorsRaw = splitNumberedItems(beforeRaw);
      const granteesRaw = splitNumberedItems(afterRaw);

      const grantors: OnrPessoaPayload[] = [];
      for (const g of grantorsRaw) {
        const parsed = parsePartySegment(
          g,
          dir,
          1,
          dataMatriculaBr || dataAtoBr,
          dataAtoBr,
          grantorsRaw.length === 1
            ? percentualTotal
            : Math.round((percentualTotal / grantorsRaw.length) * 10000) / 10000,
        );
        if (parsed) grantors.push(parsed);
      }

      const regimeCasalPre = inferirEstadoCivilERegimeFromSnippet(afterRaw, false);
      const hasCasalAfter =
        granteesRaw.length > 1 &&
        /\b(?:casad[oa]|regime\s+da\s+comunh|convivente|uni[ãa]o\s+est[áa]vel)\b/i.test(afterRaw);

      const grantees: OnrPessoaPayload[] = [];
      for (const g of granteesRaw) {
        const parsed = parsePartySegment(
          g,
          dir,
          2,
          dataAtoBr,
          undefined,
          granteesRaw.length === 1
            ? percentualTotal
            : Math.round((percentualTotal / granteesRaw.length) * 10000) / 10000,
        );
        if (parsed) {
          if (hasCasalAfter && parsed.estado_civil === 1) {
            parsed.estado_civil = regimeCasalPre.estado_civil === 6 ? 6 : 2;
            parsed.regime_bens = regimeCasalPre.regime_bens ?? 1;
          }
          grantees.push(parsed);
        }
      }

      const combined = deduplicatePersons([...grantors, ...grantees]);
      if (combined.length > 0) return combined;
    }
  }

  // Para ato 1 (abertura) ou ato 5 (alteração): proprietários atuais da matrícula ou partes citadas no ato
  const fromDir: OnrPessoaPayload[] = [];
  if (entidadeFederal && dir.has('INSS')) {
    const inss = dir.get('INSS')!;
    fromDir.push({
      nome_completo: inss.nome,
      estrangeiro: false,
      nao_CPF: false,
      cpf_cnpj: inss.cpfCnpj,
      estado_civil: 7,
      relacao_juridica: 1,
      data_inicio_rel_juridica: dataMatriculaBr || dataAtoBr,
      percentual: 100,
    });
  } else {
    // Tenta extrair partes citadas no próprio ato
    const atoDirs = buildPersonDirectory(atoClean);
    const pool = atoDirs.size > 0 ? [...atoDirs.values()] : [...dir.values()].slice(0, 2);
    const count = Math.max(1, pool.length);
    for (const entry of pool) {
      fromDir.push({
        nome_completo: entry.nome,
        estrangeiro: entry.estrangeiro,
        nao_CPF: !entry.cpfCnpj,
        cpf_cnpj: entry.cpfCnpj,
        estado_civil: entry.estado_civil,
        ...(entry.regime_bens ? { regime_bens: entry.regime_bens } : {}),
        relacao_juridica: 1,
        data_inicio_rel_juridica: dataMatriculaBr || dataAtoBr,
        percentual: count === 1 ? 100 : Math.round((100 / count) * 100) / 100,
      });
    }
  }

  return deduplicatePersons(fromDir);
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

export function detectarCancelamentoIncraNaMatricula(
  textoCompleto: string,
  dataAtoIso: string,
  numeroAto?: string | null,
): { cancelado: boolean; avCancelamento: string | null } {
  const reCancel =
    /\b(?:CADASTRAMENTO\s+DO\s+IMOVEL[\s\S]{0,60}?(?:JUNTO\s+AO\s+)?INCRA[\s\S]{0,60}?FOI\s+CANCELAD[OA]|CADASTRO\s+DO\s+IMOVEL[\s\S]{0,60}?(?:JUNTO\s+AO\s+)?INCRA[\s\S]{0,60}?FOI\s+CANCELAD[OA]|CANCELAD[OA][\s\S]{0,60}?(?:CADASTRO|CADASTRAMENTO)[\s\S]{0,40}?INCRA|CANCELAMENTO\s+DO\s+CADASTRO[\s\S]{0,40}?INCRA|PERDA\s+DAS\s+CARACTERISTICAS\s+(?:COMO|DE)\s+(?:IMOVEL\s+)?RURAL|ALTERACAO\s+DA\s+(?:SUA\s+)?DESTINACAO\s+DE\s+RURAL\s+PARA\s+URBAN[OA])\b/;

  const clean = String(textoCompleto || '').replace(/\r\n/g, '\n');
  const headers = parseActHeaderMatches(clean);
  if (headers.length > 0) {
    for (let i = 0; i < headers.length; i += 1) {
      const hdr = headers[i]!;
      const end = i + 1 < headers.length ? headers[i + 1]!.start : clean.length;
      const bloco = clean.slice(hdr.start, end);
      if (!reCancel.test(norm(bloco))) continue;

      const actNum = numeroAto ? Number(numeroAto) : NaN;
      const cancelNum = Number(hdr.numero);
      const ehPosteriorOuMesmo =
        dataAtoIso > hdr.dataAtoIso ||
        (dataAtoIso === hdr.dataAtoIso &&
          (Number.isNaN(actNum) || Number.isNaN(cancelNum) || actNum >= cancelNum));
      if (ehPosteriorOuMesmo) {
        return {
          cancelado: true,
          avCancelamento: `${hdr.tipoAto === 2 ? 'Av.' : 'R.'}${hdr.numero}`,
        };
      }
    }
    return { cancelado: false, avCancelamento: null };
  }

  return reCancel.test(norm(clean))
    ? { cancelado: true, avCancelamento: null }
    : { cancelado: false, avCancelamento: null };
}

export function detectarCondominioIncorporacaoUrbana(
  textoCompleto: string,
  textoAtoMes: string,
  temEnteFederalDireto: boolean,
): boolean {
  if (temEnteFederalDireto) return false;
  const full = norm(textoCompleto);
  const ato = norm(textoAtoMes);
  if (/\b(?:RETIFICACAO\s+(?:DO\s+)?INCRA|AREA\s+REMANESCENTE\s+RURAL)\b/.test(ato)) {
    return false;
  }
  const reCond =
    /\b(?:INCORPORACAO\s+IMOBILIARIA|CONVENCAO\s+CONDOMINIAL|CONVENCAO\s+DE\s+CONDOMINIO|UNIDADES?\s+AUTONOMAS?|CONDOMINIO\s+EDILICIO|CONJUNTO\s+RESIDENCIAL|CONJUNTO\s+HABITACIONAL)\b/;
  const reApt = /\b(?:DESMEMBRAMENTO|DESMEMBRA-SE|INSTITUICAO|ATRIBUICAO)[\s\S]{0,120}\bAPARTAMENTO\s+N[º°.\s]*\d+/;
  return reCond.test(full) || reApt.test(ato);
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
    /\b(?:I\.?N\.?C\.?R\.?A|CCIR|NIRF|SIGEF|CADASTRO\s+AMBIENTAL\s+RURAL|TERRENO\s+RURAL|IMOVEL\s+RURAL|PROPRIEDADE\s+RURAL)\b/.test(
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
    (/\b(?:LOTEAMENTO\s+URBANO)\b/.test(full) &&
      !/\b(?:RETIFICACAO\s+(?:DO\s+)?INCRA|AREA\s+REMANESCENTE\s+RURAL)\b/.test(ato)) ||
    (/\b(?:DESMEMBRA(?:-SE)?|DESMEMBRAMENTO)\b/.test(ato) &&
      (/\bCONJUNTO\s+HABITACIONAL\b/.test(ato) ||
        /\bLOTE\s+N[º°.\s]*\d+[^\n]{0,40}QUADRA\s+N[º°.\s]*\d+[^\n]{0,80}\bLOTEAMENTO\b/.test(ato) ||
        /\b(?:COHAB(?:-SP)?|COMPANHIA\s+METROPOLITANA\s+DE\s+HABITACAO|CDHU|PREFEITURA\s+DO\s+MUNICIPIO)\b/.test(
          `${ato} ${full}`,
        ) &&
          /\b(?:LOTE\s+N|CONJUNTO\s+HABITACIONAL|LOTEAMENTO)\b/.test(ato)) &&
      !/\b(?:RETIFICACAO\s+(?:DO\s+)?INCRA|AREA\s+REMANESCENTE\s+RURAL)\b/.test(ato));

  const sinalizacaoIptu = /\b(?:IPTU|CONTRIBUINTE\s*(?:MUNICIPAL)?\s*N[º°.]*|SQL\s*\d{3})\b/.test(full);

  if (expressamenteUrbanizado) {
    const ehLoteamentoConjHab = /\b(?:DESMEMBRA|CONJUNTO\s+HABITACIONAL|COHAB|CDHU|LOTE\s+N)\b/.test(ato);
    return {
      ehRural: false,
      descartadoPorUrbanizacao: true,
      motivoDescarte: ehLoteamentoConjHab
        ? 'Imóvel urbanizado / loteamento urbano de ente municipal — fora do escopo da ITN 003.'
        : 'Imóvel expressamente convertido para zona urbana / descaracterizado no INCRA.',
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

function inferirCodigoAtoItn003(textoAto: string, ehAbertura: boolean, tipoAto?: number | null): number {
  const t = norm(textoAto);
  if (ehAbertura || /\bABERTURA\s+DE\s+MATRICULA\b/.test(t)) return 1;
  if (/\b(?:CLAUSULAS?\s+DE\s+IMPENHORABILIDADE|INCOMUNICABILIDADE|INALIENABILIDADE)\b/.test(t)) {
    return 5;
  }
  if (
    tipoAto !== 2 &&
    /\b(?:COMPRA\s+E\s+VENDA|VENDA\s+E\s+COMPRA|VENDEU|VENDERAM|DOACAO|DOOU|DOARAM|PERMUTA|PERMUTOU|DACAO|ARREMATACAO|ADJUDICACAO|ADJUDICOU|TRANSMISSAO|TRANSFERIU|TRANSFERIRAM|ALIENOU|ALIENARAM)\b/.test(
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
  const blocosPeriodo = extrairBlocosAtosNoPeriodo(textoCompleto, input.ano, input.mes);

  if (!textoAto) {
    matchingBloco =
      (input.numeroAto
        ? blocosPeriodo.find((b) => b.numeroAto !== null && Number(b.numeroAto) === Number(input.numeroAto))
        : undefined) || blocosPeriodo[0];
    textoAto = matchingBloco ? matchingBloco.bloco : textoCompleto;
  }

  const headerFromTextoAto = parseActHeaderMatches(textoAto)[0] ?? null;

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

  const exclusao = detectarExclusaoEscopoItn003(textoAto, tipoAto);
  const rural = detectarContextoRural(textoCompleto, textoAto);
  const federal = detectarEntidadeFederalDireta(textoAto, textoCompleto);
  const condominioUrbano = detectarCondominioIncorporacaoUrbana(
    textoCompleto,
    textoAto,
    federal.encontrada,
  );

  let natureza: MapaRegistralNatureza | null = null;
  if (rural.ehRural) natureza = 'RURAL';
  else if (federal.encontrada) natureza = 'URBANO_FEDERAL';
  else if (rural.descartadoPorUrbanizacao) natureza = 'RURAL';
  else if (federal.motivoFalsoPositivo) natureza = 'URBANO_FEDERAL';
  else if (condominioUrbano) natureza = 'URBANO_FEDERAL';

  if (!natureza) {
    return null;
  }

  const dataAtoIso =
    input.dataAtoIso ||
    matchingBloco?.dataAtoIso ||
    headerFromTextoAto?.dataAtoIso ||
    extrairDataAberturaNoPeriodo(textoAto, input.ano, input.mes) ||
    `${input.ano}-${pad2(input.mes)}-01`;
  const numeroAto = numeroAtoResolvido;
  const atoCode = inferirCodigoAtoItn003(textoAto, ehAbertura, tipoAto);
  const decisaoJud =
    /\b(?:SENTENCA|DECISAO\s+JUDICIAL|MANDADO\s+JUDICIAL|USUCAPIAO|USUCAPID[OA]|CARTA\s+DE\s+ADJUDICACAO|CARTA\s+DE\s+ARREMATACAO|AUTO\s+DE\s+ARREMATACAO|FORMAL\s+DE\s+PARTILHA|ALVARA\s+JUDICIAL|JUIZ(?:A)?\s+DE\s+DIREITO|VARA\s+(?:CIVEL|DA\s+FAMILIA|DE\s+REGISTROS\s+PUBLICOS|(?:DA|DE)\s+FAZENDA\s+PUBLICA|DAS\s+EXECUCOES\s+FISCAIS)|OFICIO\s+JUDICIAL|AUTOS\s+DA\s+ACAO\s+DE\s+INVENTARIO)\b/.test(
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
  const { areaM2, areaRural } = extrairAreaRuralOuUrbana(textoAto, textoCompleto);
  const addr = extrairEnderecoCompleto(textoCompleto, textoAto);
  const cifContribuinte = extrairCifContribuinte(textoCompleto);
  const { certificacaoIncra, codigoIncra } = extrairCodigoIncraValido(textoCompleto);
  const valorTransacao = atoCode === 4 ? extrairValorMonetario(textoAto) : 0;
  const alteracaoTitularidade = atoCode === 4 ? inferirAlteracaoTitularidade(textoAto) : undefined;
  const alteracaoImovel = atoCode === 5 ? inferirAlteracaoImovel(textoAto) : undefined;

  const incraCancelado =
    !federal.encontrada
      ? detectarCancelamentoIncraNaMatricula(textoCompleto, dataAtoIso, numeroAto)
      : { cancelado: false, avCancelamento: null };

  // Averbação simples de recibo/inscrição do CAR acompanhada de ato principal na mesma prenotação/mês
  const atoNorm = norm(textoAto);
  const ehSimplesReciboCar =
    (tipoAto === 2 || /^\s*AV\s*\.?\s*\d+/i.test(textoAto)) &&
    /\b(?:RECIBO\s+(?:DE\s+INSCRICAO\s+)?NO\s+(?:CAR|SICAR)|INSCRICAO\s+NO\s+(?:CAR|SICAR)|CADASTRO\s+AMBIENTAL\s+RURAL)\b/.test(
      atoNorm,
    ) &&
    !/\b(?:VENDEU|DOOU|DESMEMBRAMENTO|DESMEMBRA|UNIFICACAO|ABERTURA\s+DE\s+MATRICULA|USUCAPIAO|RETIFICACAO\s+DE\s+AREA)\b/.test(
      atoNorm,
    ) &&
    blocosPeriodo.some((b) => {
      if (b.numeroAto === numeroAto && !b.ehAbertura) return false;
      const bPren = extrairPrenotacao(b.bloco).protocolo;
      const mesmaPrenotacao = protocoloPrenotacao !== null && bPren === protocoloPrenotacao;
      const outroAtoPrincipal =
        b.ehAbertura ||
        b.tipoAto === 1 ||
        /\b(?:RETIFICACAO\s+DE\s+AREA|DESMEMBRAMENTO|UNIFICACAO)\b/.test(norm(b.bloco));
      return (mesmaPrenotacao && outroAtoPrincipal) || (!protocoloPrenotacao && b.ehAbertura);
    });

  let statusInicial: 'PENDENTE_REVISAO' | 'DESCARTADO' = 'PENDENTE_REVISAO';
  let motivoDescarte: string | null = null;
  let categoriaExclusao: string | null = null;

  if (exclusao.excluido) {
    statusInicial = 'DESCARTADO';
    motivoDescarte = exclusao.motivoDescarte;
    categoriaExclusao = exclusao.categoriaExclusao;
  } else if (incraCancelado.cancelado) {
    statusInicial = 'DESCARTADO';
    motivoDescarte = incraCancelado.avCancelamento
      ? `Cadastro INCRA expressamente cancelado (${incraCancelado.avCancelamento}) por perda das características rurais e inserção em perímetro urbano. Imóvel urbano particular — fora do escopo da ITN 003.`
      : 'Cadastro INCRA expressamente cancelado por perda das características rurais e inserção em perímetro urbano. Imóvel urbano particular — fora do escopo da ITN 003.';
    categoriaExclusao = 'INCRA_CANCELADO';
  } else if (rural.descartadoPorUrbanizacao) {
    statusInicial = 'DESCARTADO';
    motivoDescarte = rural.motivoDescarte;
    categoriaExclusao = 'RURAL_URBANIZADO';
  } else if (condominioUrbano) {
    statusInicial = 'DESCARTADO';
    motivoDescarte =
      'Imóvel urbano submetido a incorporação imobiliária, condomínio edilício ou conjunto habitacional sem ente federal como parte — fora do escopo da ITN 003.';
    categoriaExclusao = 'CONDOMINIO_INCORPORACAO_URBANA';
  } else if (ehSimplesReciboCar) {
    statusInicial = 'DESCARTADO';
    motivoDescarte =
      'Averbação acessória exclusiva de recibo/inscrição no CAR acompanhando ato principal registrado na mesma prenotação — fora do escopo autônomo da ITN 003.';
    categoriaExclusao = 'AVERBACAO_PESSOAL_ACESSORIA';
  } else if (natureza === 'URBANO_FEDERAL' && !federal.encontrada && federal.motivoFalsoPositivo) {
    statusInicial = 'DESCARTADO';
    motivoDescarte = federal.motivoFalsoPositivo;
    categoriaExclusao = 'FALSO_POSITIVO_URBANO_FEDERAL';
  }

  const dataAtoBr = isoToBrDate(dataAtoIso) || `01/${String(input.mes).padStart(2, '0')}/${input.ano}`;
  const dataProtocoloBr = isoToBrDate(dataProtocoloIso);
  const dataMatriculaBr = extrairDataMatricula(textoCompleto) || dataAtoBr;
  const dadosPessoa = extrairDadosPessoaDoOcr({
    textoAto,
    textoCompleto,
    atoCode,
    dataAtoBr,
    dataMatriculaBr,
    entidadeFederal: federal.entidade,
  });

  const ehContextoUniaoSpu =
    natureza === 'URBANO_FEDERAL' &&
    /\b(?:UNIAO\s+FEDERAL|SPU|PATRIMONIO\s+DA\s+UNIAO|TERRENOS?\s+DE\s+MARINHA|AFORAMENTO)\b/.test(
      norm(textoAto),
    );

  const payloadJson: Record<string, unknown> =
    natureza === 'RURAL'
      ? {
          tipo_imovel: 2,
          contexto_rural: 1,
          decisao_jud: decisaoJud,
          motivo_envio: 1,
          tipo_matricula_transcricao: 1,
          numero_matricula: String(input.matricula),
          data_matricula: dataMatriculaBr,
          cnm,
          situacao: '1',
          georreferenciamento: false,
          certificacao_incra: certificacaoIncra,
          ...(certificacaoIncra && codigoIncra ? { codigo_incra: codigoIncra } : {}),
          imovel_possui_nome: Boolean(nomeImovel),
          ...(nomeImovel ? { nome_imovel: nomeImovel } : {}),
          ...(codSncr ? { cod_sncr: codSncr } : {}),
          cib: cib ?? null,
          ...(!decisaoJud ? { car: carFederal ?? null } : {}),
          ...(protocoloPrenotacao ? { protocolo_prenotacao: protocoloPrenotacao } : {}),
          ...(dataProtocoloBr ? { data_protocolo_prenotacao: dataProtocoloBr } : {}),
          tipo_ato: tipoAto,
          numero_ato: numeroAto || '1',
          ato: atoCode,
          ...(atoCode === 4
            ? {
                alteracao_titularidade: alteracaoTitularidade,
                valor_transacao: valorTransacao,
                valor_imposto: 0,
              }
            : {}),
          ...(atoCode === 5 ? { alteracao_imovel: alteracaoImovel ?? 4 } : {}),
          data_ato: dataAtoBr,
          ...(areaRural ? { area_terreno_total: areaRural } : {}),
          dados_imovel: [
            {
              logradouro: addr.logradouro,
              ...(addr.complemento ? { complemento: addr.complemento } : {}),
              ...(addr.cep ? { cep: addr.cep } : {}),
              cod_ibge_municipio: 3550308,
              uf: 35,
            },
          ],
          ...(dadosPessoa.length > 0 ? { dados_pessoa: dadosPessoa } : {}),
        }
      : {
          tipo_imovel: 1,
          contexto_urbano: ehContextoUniaoSpu ? 2 : 1,
          decisao_jud: decisaoJud,
          motivo_envio: 1,
          tipo_matricula_transcricao: 1,
          numero_matricula: String(input.matricula),
          data_matricula: dataMatriculaBr,
          cnm,
          situacao: '1',
          georreferenciamento: false,
          cif: cifContribuinte || '',
          ...(ehContextoUniaoSpu
            ? {
                imovel_possui_nome: false,
                regime_utilizacao: 1,
                area_terreno_total: { valor: areaM2 ?? 0, unidade: 1 },
                area_terreno_uniao: { valor: areaM2 ?? 0, unidade: 1 },
              }
            : {}),
          ...(protocoloPrenotacao ? { protocolo_prenotacao: protocoloPrenotacao } : {}),
          ...(dataProtocoloBr ? { data_protocolo_prenotacao: dataProtocoloBr } : {}),
          tipo_ato: tipoAto,
          numero_ato: numeroAto || '1',
          ato: atoCode,
          ...(atoCode === 4
            ? {
                alteracao_titularidade: alteracaoTitularidade,
                valor_transacao: valorTransacao,
                valor_imposto: 0,
              }
            : {}),
          ...(atoCode === 5 ? { alteracao_imovel: alteracaoImovel ?? 12 } : {}),
          data_ato: dataAtoBr,
          dados_imovel: [
            {
              tipo_logradouro: addr.tipo_logradouro,
              logradouro: addr.logradouro,
              numero_logradouro: addr.numero_logradouro,
              ...(addr.complemento ? { complemento: addr.complemento } : {}),
              cep: addr.cep || '00000000',
              cod_ibge_municipio: 3550308,
              uf: 35,
              ...(areaM2 ? { area_m2: areaM2 } : {}),
            },
          ],
          ...(dadosPessoa.length > 0 ? { dados_pessoa: dadosPessoa } : {}),
        };

  const areaHaParaGeo = areaRural
    ? areaRural.unidade === 1
      ? Number((areaRural.valor / 10_000).toFixed(4))
      : areaRural.valor
    : areaM2
      ? Number((areaM2 / 10_000).toFixed(4))
      : null;
  const geoMetadata =
    natureza === 'RURAL' ? extrairGeoMetadataDoOcr(textoCompleto, areaHaParaGeo) : null;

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
    geoMetadata,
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
