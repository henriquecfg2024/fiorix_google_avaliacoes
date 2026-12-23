import type {
  DocumentoTextoExtraidoSrvfilesDTO,
  QualificacaoDossieDTO,
  QualificacaoMatriculaUpstreamDTO,
} from './connector-bridge';
import { extrairExtratoContraditorio } from './partes-extrato-parser';

export type OrigemExtracaoPreRobo =
  | 'PRE_ROBO_SRVFILES_LLM'
  | 'PRE_ROBO_SRVFILES_DETERMINISTICO'
  | 'PRE_ROBO_SRVFILES_MULTIMODAL_LLM';

export interface ResumoPreRoboMetadataDTO {
  origem: OrigemExtracaoPreRobo;
  extraidoEm: string;
  documentosLidos: number;
  paginasLidas: number;
  matriculasBackupLidas: number;
  matriculasDescobertas: string[];
  modeloLlm: string | null;
  avisos: string[];
  duracaoMs: number;
}

export interface ResumoEscrituraPreRoboCanonical {
  Vendedores: Array<Record<string, unknown>>;
  Compradores: Array<Record<string, unknown>>;
  Intervenientes: Array<Record<string, unknown>>;
  Imoveis: Array<Record<string, unknown>>;
  NegociosJuridicosPrincipais: Array<{
    Nome: string;
    CodigoAtoSrei: string | null;
    NomeAtoSrei: string | null;
  }>;
  NegocioJuridicoPrincipal: string | null;
  ValorNegocio: string | null;
  TabelionatoOrgaoOrigem: string | null;
  DataLavratura: string | null;
  InformacoesTitulo: {
    Livro: string | null;
    FolhaInicial: string | null;
    FolhaFinal: string | null;
    OrgaoEmissor: string | null;
    DataEmissao: string | null;
  };
  _origemFiorixPreRobo?: ResumoPreRoboMetadataDTO;
  _textoTituloTrecho?: string;
  _textoMatriculasBackup?: string;
}

export interface MatriculaEnriquecidaBackupInput {
  numeroMatricula: string;
  qtdPaginas: number;
  textoCompleto: string;
  titulares: QualificacaoMatriculaUpstreamDTO['titulares'];
  indisponibilidadesAtivas: QualificacaoMatriculaUpstreamDTO['indisponibilidadesAtivas'];
  indisponibilidadesBaixadas: QualificacaoMatriculaUpstreamDTO['indisponibilidadesBaixadas'];
  filiacoes: QualificacaoMatriculaUpstreamDTO['filiacoes'];
  ultimoAtoNumeroTipo?: string | null;
  ultimoAtoSequencia?: number | null;
  totalAtos?: number | null;
  fonteBackup: 'supabase_storage_v1' | 'supabase_postgres_v2';
}

export interface EnriquecimentoPreRoboResultadoDTO {
  aplicado: boolean;
  resumoEscrituraJson: ResumoEscrituraPreRoboCanonical;
  matriculasEnriquecidas: MatriculaEnriquecidaBackupInput[];
  paginasPorDocumentoNome: Record<string, number>;
  metadados: ResumoPreRoboMetadataDTO;
}

const REGEX_NOISE_PESSOA =
  /\b(tabeli[aã]o|escrevente|substitut[oa]|docautentico|certificad[oa]|assinado\s+digitalmente|selo\s+digital|oficial\s+de\s+registro|registro\s+de\s+im[oó]veis|prefeitura|secretaria|emolumentos|custas)\b/i;

const REGEX_NEGOCIOS_CONHECIDOS: ReadonlyArray<{ regex: RegExp; label: string }> = [
  { regex: /invent[aá]rio\s+e\s+partilha|escritura\s+p[uú]blica\s+de\s+invent[aá]rio/i, label: 'Inventário e Partilha' },
  { regex: /formal\s+de\s+partilha/i, label: 'Formal de Partilha' },
  { regex: /adjudica[cç][aã]o\s+compuls[oó]ria/i, label: 'Adjudicação Compulsória' },
  { regex: /carta\s+de\s+adjudica[cç][aã]o|adjudica[cç][aã]o/i, label: 'Adjudicação' },
  { regex: /compra\s+e\s+venda\s+com\s+aliena[cç][aã]o\s+fiduci[aá]ria|venda\s+e\s+compra\s+com\s+aliena[cç][aã]o\s+fiduci[aá]ria/i, label: 'Venda e Compra com Alienação Fiduciária' },
  { regex: /(?:cancelamento|extin[cç][aã]o|quita[cç][aã]o)\s+(?:de|da)\s+aliena[cç][aã]o\s+fiduci[aá]ria/i, label: 'Extinção de Alienação Fiduciária' },
  { regex: /aliena[cç][aã]o\s+fiduci[aá]ria/i, label: 'Alienação Fiduciária' },
  { regex: /venda\s+e\s+compra|compra\s+e\s+venda/i, label: 'Venda e Compra' },
  { regex: /escritura\s+(?:p[uú]blica\s+)?de\s+doa[cç][aã]o|doa[cç][aã]o\s+com\s+reserva/i, label: 'Doação' },
  { regex: /escritura\s+(?:p[uú]blica\s+)?de\s+permuta/i, label: 'Permuta' },
  { regex: /cess[aã]o\s+de\s+direitos\s+heredit[aá]rios/i, label: 'Cessão de Direitos Hereditários' },
  { regex: /cess[aã]o\s+de\s+direitos/i, label: 'Cessão de Direitos' },
  { regex: /pacto\s+antenupcial/i, label: 'Pacto Antenupcial' },
  { regex: /uni[aã]o\s+est[aá]vel/i, label: 'União Estável' },
  { regex: /div[oó]rcio\s+e\s+partilha|escritura\s+de\s+div[oó]rcio/i, label: 'Divórcio e Partilha' },
  { regex: /da[cç][aã]o\s+em\s+pagamento/i, label: 'Dação em Pagamento' },
  { regex: /usucapi[aã]o/i, label: 'Usucapião' },
  { regex: /institui[cç][aã]o\s+de\s+condom[ií]nio/i, label: 'Instituição de Condomínio' },
  { regex: /hipoteca/i, label: 'Hipoteca' },
];

const REGEX_ONUS_KEYWORDS =
  /\b(indisponibilidade|penhora|hipoteca|aliena[cç][aã]o\s+fiduci[aá]ria|usufruto|arresto|sequestro|bloqueio|inalienabilidade|impenhorabilidade|incomunicabilidade)\b/i;

const REGEX_BAIXA_KEYWORDS =
  /\b(cancelad[oa]|cancelamento|baixa|extin[cç][aã]o|extint[oa]|quita[cç][aã]o|quitad[oa]|levantamento|desonera[cç][aã]o|liberado)\b/i;

function foldPt(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function onlyDigits(value: string): string {
  return value.replace(/\D+/g, '');
}

function normalizeMatriculaDigits(raw: string): string | null {
  const digits = raw.replace(/\D+/g, '').replace(/^0+/, '');
  if (!digits) return null;
  const n = Number.parseInt(digits, 10);
  if (!Number.isInteger(n) || n <= 0 || n > 99_999_999) return null;
  return String(n);
}

function parseObjectSafe(raw: unknown): Record<string, unknown> | null {
  if (!raw) return null;
  if (typeof raw === 'string') {
    const t = raw.trim();
    if (!t) return null;
    try {
      const parsed: unknown = JSON.parse(t);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : null;
    } catch {
      return null;
    }
  }
  if (typeof raw === 'object' && !Array.isArray(raw)) {
    return raw as Record<string, unknown>;
  }
  return null;
}

function cleanNomePessoa(raw: string): string | null {
  const cleaned = raw
    .replace(/^[\s,;:\-–•*]+/, '')
    .replace(/[\s,;:\-–]+$/, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
  if (cleaned.length < 5 || cleaned.length > 110) return null;
  if (REGEX_NOISE_PESSOA.test(cleaned)) return null;
  if (/^\d+$/.test(cleaned)) return null;
  // Deve conter pelo menos 2 palavras alfabéticas
  const words = cleaned.split(' ').filter((w) => /[A-Za-zÀ-ÿ]{2,}/.test(w));
  if (words.length < 2) return null;
  return cleaned;
}

/**
 * Avalia se o dossiê ainda está sem `resumoEscrituraJson` útil (ex.: protocolo recém-prenotado
 * em `Aguardando robô` ou aberto em `Modo Contingência`), elegível para extração Pré-Robô.
 */
export function precisaExtracaoPreRobo(
  dossie: QualificacaoDossieDTO | null | undefined,
): boolean {
  if (!dossie) return false;
  const obj = parseObjectSafe(dossie.processo?.resumoEscrituraJson);
  if (!obj) return true;
  if (Object.keys(obj).length === 0) return true;

  const extrato = extrairExtratoContraditorio(obj, []);
  return (
    extrato.partes.length === 0 &&
    extrato.imoveis.length === 0 &&
    extrato.negocios.length === 0
  );
}

/**
 * Lê com segurança os metadados `_origemFiorixPreRobo` do `resumoEscrituraJson`, se presentes.
 */
export function extrairMetadadosPreRoboDoResumo(
  resumoEscrituraJson: unknown,
): ResumoPreRoboMetadataDTO | null {
  const obj = parseObjectSafe(resumoEscrituraJson);
  const meta = obj?._origemFiorixPreRobo;
  if (!meta || typeof meta !== 'object' || Array.isArray(meta)) return null;
  const m = meta as Record<string, unknown>;
  const origemRaw = String(m.origem || '');
  const origem: OrigemExtracaoPreRobo =
    origemRaw === 'PRE_ROBO_SRVFILES_LLM' ||
    origemRaw === 'PRE_ROBO_SRVFILES_MULTIMODAL_LLM' ||
    origemRaw === 'PRE_ROBO_SRVFILES_DETERMINISTICO'
      ? origemRaw
      : 'PRE_ROBO_SRVFILES_DETERMINISTICO';
  return {
    origem,
    extraidoEm: String(m.extraidoEm || ''),
    documentosLidos: Number(m.documentosLidos || 0),
    paginasLidas: Number(m.paginasLidas || 0),
    matriculasBackupLidas: Number(m.matriculasBackupLidas || 0),
    matriculasDescobertas: Array.isArray(m.matriculasDescobertas)
      ? m.matriculasDescobertas.map((x) => String(x)).filter(Boolean)
      : [],
    modeloLlm: m.modeloLlm ? String(m.modeloLlm) : null,
    avisos: Array.isArray(m.avisos) ? m.avisos.map((x) => String(x)).filter(Boolean) : [],
    duracaoMs: Number(m.duracaoMs || 0),
  };
}

/**
 * Extrai proprietários, documentos e ônus/gravames (ativos vs. baixados) a partir do
 * texto OCR bruto de uma matrícula LV2 (ex.: `fiorix-lv2-ocr-backup` quando `titulares[]`
 * veio vazio do Digital Twin, como na Matrícula `42212`).
 */
export function extrairTitularesResumoDeOcrMatriculaLv2(
  textoOcr: string,
  numeroMatricula: string,
): {
  titulares: QualificacaoMatriculaUpstreamDTO['titulares'];
  indisponibilidadesAtivas: QualificacaoMatriculaUpstreamDTO['indisponibilidadesAtivas'];
  indisponibilidadesBaixadas: QualificacaoMatriculaUpstreamDTO['indisponibilidadesBaixadas'];
  ultimoAtoNumeroTipo: string | null;
  ultimoAtoSequencia: number | null;
  totalAtos: number;
} {
  const clean = String(textoOcr || '').replace(/\r\n/g, '\n').trim();
  if (!clean) {
    return {
      titulares: [],
      indisponibilidadesAtivas: [],
      indisponibilidadesBaixadas: [],
      ultimoAtoNumeroTipo: null,
      ultimoAtoSequencia: null,
      totalAtos: 0,
    };
  }

  // Separa atos (R. xx / Av. xx) para identificar último ato e ônus ativos vs. baixados
  const atoRegex = /(?:^|\n|\s)((?:R|Av)\.?\s*0*(\d{1,4}))(?:\s*[-–,]|\s+em\s+|\s+de\s+)/gi;
  const atosEncontrados: Array<{
    rotulo: string;
    tipo: 'R' | 'Av';
    seq: number;
    startIdx: number;
    texto: string;
  }> = [];
  const matches = Array.from(clean.matchAll(atoRegex));
  for (let i = 0; i < matches.length; i++) {
    const m = matches[i];
    const startIdx = m.index ?? 0;
    const endIdx = i + 1 < matches.length ? (matches[i + 1].index ?? clean.length) : clean.length;
    const seq = Number.parseInt(m[2], 10);
    if (!Number.isFinite(seq) || seq <= 0) continue;
    const isAv = /^av/i.test(m[1]);
    atosEncontrados.push({
      rotulo: `${isAv ? 'Av.' : 'R.'} ${String(seq).padStart(2, '0')}`,
      tipo: isAv ? 'Av' : 'R',
      seq,
      startIdx,
      texto: clean.slice(startIdx, endIdx).trim(),
    });
  }

  let ultimoAtoNumeroTipo: string | null = null;
  let ultimoAtoSequencia: number | null = null;
  if (atosEncontrados.length > 0) {
    let maior = atosEncontrados[0];
    for (const a of atosEncontrados) {
      if (a.seq >= maior.seq) maior = a;
    }
    ultimoAtoNumeroTipo = maior.rotulo;
    ultimoAtoSequencia = maior.seq;
  }

  // Extrai proprietários/adquirentes
  const titulares: QualificacaoMatriculaUpstreamDTO['titulares'] = [];
  const seenTitulares = new Set<string>();
  const addTitular = (nomeRaw: string, snippet: string) => {
    const nome = cleanNomePessoa(nomeRaw);
    if (!nome) return;
    const cpfMatch = snippet.match(/\b(\d{3}\.\d{3}\.\d{3}-\d{2})\b/);
    const cnpjMatch = snippet.match(/\b(\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2})\b/);
    const docNum = cpfMatch?.[1] ?? cnpjMatch?.[1] ?? null;
    const docTipo = cpfMatch ? 'CPF' : cnpjMatch ? 'CNPJ' : null;
    const pctMatch = snippet.match(/(\d{1,3}(?:[.,]\d{1,4})?\s*%)/);
    const dedupKey = docNum ? onlyDigits(docNum) : foldPt(nome);
    if (seenTitulares.has(dedupKey)) return;
    seenTitulares.add(dedupKey);
    titulares.push({
      nome,
      documento: docNum,
      tipoDocumento: docTipo,
      documentos: docNum ? [{ tipo: docTipo, numero: docNum }] : [],
      percentual: pctMatch?.[1]?.replace(/\s+/g, '') ?? null,
      dataAtualizacao: null,
    });
  };

  // Padrão 1: "PROPRIETÁRIO(A/S): NOME, brasileir..."
  const propMatches = clean.matchAll(
    /PROPRIET[AÁ]RI[OA]S?(?:\(A\)|\(S\))?\s*[:\-]\s*([A-ZÀ-Ÿ][A-ZÀ-Ÿa-zà-ÿ\s'.]{4,95}?)(?=,|\s+(?:brasileir|solteir|casad|divorciad|vi[uú]v|CPF|CNPJ|RG|portador|inscrit))/gi,
  );
  for (const pm of propMatches) {
    const ctx = clean.slice(pm.index ?? 0, (pm.index ?? 0) + 280);
    addTitular(pm[1], ctx);
  }

  // Padrão 2: "ADQUIRENTE(S): NOME, ..."
  const adqMatches = clean.matchAll(
    /(?:ADQUIRENTE(?:S)?|COMPRADOR(?:ES|A)?|DONAT[AÁ]RI[OA]S?|HERDEIR[OA]S?)\s*[:\-]\s*([A-ZÀ-Ÿ][A-ZÀ-Ÿa-zà-ÿ\s'.]{4,95}?)(?=,|\s+(?:brasileir|solteir|casad|divorciad|vi[uú]v|CPF|CNPJ|RG|portador|inscrit))/gi,
  );
  for (const am of adqMatches) {
    const ctx = clean.slice(am.index ?? 0, (am.index ?? 0) + 280);
    addTitular(am[1], ctx);
  }

  // Padrão 3: Fallback "transmitido/vendido a NOME"
  if (titulares.length === 0) {
    const trMatches = clean.matchAll(
      /(?:vendid[oa]|transmitid[oa]|doad[oa]|adjudicad[oa])\s+(?:a|para)\s+([A-ZÀ-Ÿ][A-ZÀ-Ÿa-zà-ÿ\s'.]{4,95}?)(?=,|\s+(?:brasileir|solteir|casad|divorciad|vi[uú]v|CPF|CNPJ|RG|inscrit))/gi,
    );
    for (const tm of trMatches) {
      const ctx = clean.slice(tm.index ?? 0, (tm.index ?? 0) + 260);
      addTitular(tm[1], ctx);
    }
  }

  // Detecta ônus/gravames e verifica se alguma averbação posterior cancelou/baixou o ato ou ônus
  const indisponibilidadesAtivas: QualificacaoMatriculaUpstreamDTO['indisponibilidadesAtivas'] = [];
  const indisponibilidadesBaixadas: QualificacaoMatriculaUpstreamDTO['indisponibilidadesBaixadas'] = [];

  const baixasReferencias = new Set<string>();
  const baixasTipos = new Set<string>();
  for (const ato of atosEncontrados) {
    if (!REGEX_BAIXA_KEYWORDS.test(ato.texto)) continue;
    const refs = ato.texto.matchAll(/\b(?:R|Av)\.?\s*0*(\d{1,4})\b/gi);
    for (const rm of refs) {
      const refNum = Number.parseInt(rm[1], 10);
      if (Number.isFinite(refNum) && refNum !== ato.seq) {
        baixasReferencias.add(String(refNum));
      }
    }
    const tipoMatch = ato.texto.match(REGEX_ONUS_KEYWORDS);
    if (tipoMatch) {
      baixasTipos.add(foldPt(tipoMatch[1]));
    }
  }

  for (const ato of atosEncontrados) {
    const onusMatch = ato.texto.match(REGEX_ONUS_KEYWORDS);
    if (!onusMatch) continue;
    // Se o próprio ato for exclusivamente de cancelamento/extinção/baixa, registra como baixado
    const ehAtoDeBaixa =
      REGEX_BAIXA_KEYWORDS.test(ato.texto.slice(0, 260)) &&
      !/alienad[oa]\s+fiduciariamente\s+(?:a|à|ao|em\s+favor)/i.test(ato.texto.slice(0, 260));
    const onusTipoFold = foldPt(onusMatch[1]);
    const baixadoPorPosterior =
      baixasReferencias.has(String(ato.seq)) ||
      (atosEncontrados.some((other) => other.seq > ato.seq && REGEX_BAIXA_KEYWORDS.test(other.texto)) &&
        baixasTipos.has(onusTipoFold));

    const item = {
      tipo: onusMatch[1].toUpperCase(),
      categoria: 'ONUS_OCR_BACKUP_LV2',
      nomeTitular: titulares[0]?.nome ?? null,
      descricao: `Mat. ${numeroMatricula} · ${ato.rotulo}: ${ato.texto.replace(/\s+/g, ' ').slice(0, 220)}`,
      atoReferencia: ato.rotulo,
      textoAtoCompleto: ato.texto.slice(0, 900),
      ativa: !(ehAtoDeBaixa || baixadoPorPosterior),
      dataAtualizacao: null,
    };

    if (item.ativa) {
      indisponibilidadesAtivas.push(item);
    } else {
      indisponibilidadesBaixadas.push(item);
    }
  }

  return {
    titulares: titulares.slice(0, 12),
    indisponibilidadesAtivas: indisponibilidadesAtivas.slice(0, 12),
    indisponibilidadesBaixadas: indisponibilidadesBaixadas.slice(0, 12),
    ultimoAtoNumeroTipo,
    ultimoAtoSequencia,
    totalAtos: atosEncontrados.length,
  };
}

function extrairMatriculasDoTexto(texto: string, conhecidas: string[]): string[] {
  const out = new Set<string>();
  for (const c of conhecidas) {
    const n = normalizeMatriculaDigits(c);
    if (n) out.add(n);
  }
  const regex = /matr[ií]cula\s*(?:n[º°o.]*\s*)?(\d{1,3}(?:\.\d{3})+|\d{2,7})/gi;
  for (const m of texto.matchAll(regex)) {
    const n = normalizeMatriculaDigits(m[1]);
    if (n) out.add(n);
  }
  return Array.from(out).slice(0, 10);
}

function extrairPartesDeterministicas(texto: string): {
  vendedores: Array<Record<string, unknown>>;
  compradores: Array<Record<string, unknown>>;
  intervenientes: Array<Record<string, unknown>>;
} {
  const vendedores: Array<Record<string, unknown>> = [];
  const compradores: Array<Record<string, unknown>> = [];
  const intervenientes: Array<Record<string, unknown>> = [];
  const seen = new Set<string>();

  const registrar = (
    destino: Array<Record<string, unknown>>,
    nomeRaw: string,
    papel: string,
    ctx: string,
  ) => {
    const nome = cleanNomePessoa(nomeRaw);
    if (!nome) return;
    const cpf = ctx.match(/\b(\d{3}\.\d{3}\.\d{3}-\d{2})\b/)?.[1] ?? null;
    const cnpj = ctx.match(/\b(\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2})\b/)?.[1] ?? null;
    const rg = ctx.match(/\bRG\s*(?:n[º°o.]?\s*)?([\d.\-X]{6,15})/i)?.[1] ?? null;
    const dedup = cpf ? `cpf:${onlyDigits(cpf)}` : cnpj ? `cnpj:${onlyDigits(cnpj)}` : `n:${foldPt(nome)}`;
    if (seen.has(dedup)) return;
    seen.add(dedup);

    const estadoCivil =
      ctx.match(/\b(solteir[oa]|casad[oa]|divorciad[oa]|vi[uú]v[oa]|separad[oa]\s+judicialmente)\b/i)?.[1] ??
      null;
    const regimeBens =
      ctx.match(/\b(comunh[aã]o\s+parcial(?:\s+de\s+bens)?|comunh[aã]o\s+universal(?:\s+de\s+bens)?|separa[cç][aã]o\s+total(?:\s+de\s+bens)?|separa[cç][aã]o\s+obrigat[oó]ria(?:\s+de\s+bens)?)\b/i)?.[1] ??
      null;

    const documentos: Array<{ Tipo: string; Numero: string }> = [];
    if (cpf) documentos.push({ Tipo: 'CPF', Numero: cpf });
    if (cnpj) documentos.push({ Tipo: 'CNPJ', Numero: cnpj });
    if (rg) documentos.push({ Tipo: 'RG', Numero: rg });

    destino.push({
      Nome: nome,
      PapelWebRI: papel,
      PapelPessoa: papel,
      TipoParticipacao: papel,
      Documentos: documentos,
      EstadoCivil: estadoCivil,
      RegimeDeBensCasamento: regimeBens,
      CasadoCom: null,
      Profissao: null,
      PercentualTransacao: null,
    });
  };

  const padroes: ReadonlyArray<{
    regex: RegExp;
    target: 'v' | 'c' | 'i';
    papel: string;
  }> = [
    {
      regex: /(?:OUTORGANTE(?:S)?|VENDEDOR(?:A|ES)?|TRANSMITENTE(?:S)?|DOADOR(?:A|ES)?|DE\s+CUJUS|AUTOR(?:A)?\s+DA\s+HERAN[CÇ]A|FALECID[OA])\s*[:\-]\s*([A-ZÀ-Ÿ][A-ZÀ-Ÿa-zà-ÿ\s'.]{4,95}?)(?=,|\s+(?:brasileir|solteir|casad|divorciad|vi[uú]v|CPF|CNPJ|RG|portador|inscrit))/gi,
      target: 'v',
      papel: 'Transmitente',
    },
    {
      regex: /(?:OUTORGAD[OA](?:S)?|COMPRADOR(?:A|ES)?|ADQUIRENTE(?:S)?|DONAT[AÁ]RI[OA]S?|HERDEIR[OA]S?|MEEIR[OA]|VI[UÚ]V[OA]\s+MEEIR[OA]|ADJUDICANTE(?:S)?|CESSION[AÁ]RI[OA]S?)\s*[:\-]\s*([A-ZÀ-Ÿ][A-ZÀ-Ÿa-zà-ÿ\s'.]{4,95}?)(?=,|\s+(?:brasileir|solteir|casad|divorciad|vi[uú]v|CPF|CNPJ|RG|portador|inscrit))/gi,
      target: 'c',
      papel: 'Adquirente',
    },
    {
      regex: /(?:INTERVENIENTE(?:S)?|CREDOR(?:A)?\s+FIDUCI[AÁ]RI[OA]|ANUENTE(?:S)?|PROCURADOR(?:A)?)\s*[:\-]\s*([A-ZÀ-Ÿ][A-ZÀ-Ÿa-zà-ÿ\s'.]{4,95}?)(?=,|\s+(?:brasileir|solteir|casad|divorciad|vi[uú]v|CPF|CNPJ|RG|portador|inscrit))/gi,
      target: 'i',
      papel: 'Interveniente',
    },
  ];

  for (const p of padroes) {
    for (const m of texto.matchAll(p.regex)) {
      const ctx = texto.slice(m.index ?? 0, (m.index ?? 0) + 320);
      const dest = p.target === 'v' ? vendedores : p.target === 'c' ? compradores : intervenientes;
      if (dest.length >= 10) continue;
      registrar(dest, m[1], p.papel, ctx);
    }
  }

  return { vendedores, compradores, intervenientes };
}

function buildTrechoTituloParaLlm(documentos: DocumentoTextoExtraidoSrvfilesDTO[], maxChars = 10_000): string {
  const parts: string[] = [];
  for (const d of documentos) {
    if (!d.texto || !d.texto.trim()) continue;
    const cap = d.isTitulo ? 7_500 : 1_800;
    let trecho = d.texto.trim();
    if (trecho.length > cap) {
      const head = Math.floor(cap * 0.72);
      const tail = Math.max(0, cap - head - 30);
      trecho = `${trecho.slice(0, head)}\n[...]\n${trecho.slice(trecho.length - tail)}`;
    }
    parts.push(`[${d.isTitulo ? 'TÍTULO' : 'ANEXO'}: ${d.nomeArquivo}]\n${trecho}`);
  }
  const joined = parts.join('\n\n');
  return joined.length > maxChars ? `${joined.slice(0, maxChars)}\n[...]` : joined;
}

/**
 * Extrai de forma determinística (zero custo de LLM) um `resumoEscrituraJson` no contrato
 * canônico esperado por `partes-extrato-parser.ts`, Motor v7 e Redatores IA do 7º RI.
 */
export function extrairResumoEscrituraDeterministicoDeTexto(params: {
  documentos: DocumentoTextoExtraidoSrvfilesDTO[];
  naturezaFallback?: string | null;
  matriculasConhecidas?: string[];
  textoMatriculasBackup?: string;
}): ResumoEscrituraPreRoboCanonical {
  const textoUnificado = params.documentos
    .map((d) => d.texto || '')
    .filter(Boolean)
    .join('\n\n');

  // 1) Negócio jurídico principal
  let negocioPrincipal: string | null = null;
  for (const entry of REGEX_NEGOCIOS_CONHECIDOS) {
    if (entry.regex.test(textoUnificado)) {
      negocioPrincipal = entry.label;
      break;
    }
  }
  if (!negocioPrincipal && params.naturezaFallback?.trim()) {
    negocioPrincipal = params.naturezaFallback.trim();
  }

  // 2) Tabelião / órgão de origem
  const tabeliaoMatch = textoUnificado.match(
    /(\d+[º°oª]?\s*(?:Tabeli[aã]o\s+de\s+Notas|Of[ií]cio\s+de\s+Notas|Cart[oó]rio\s+de\s+Notas|Vara\s+[A-Za-zÀ-ÿ\s]{2,25})(?:\s+d[eoa]\s+[A-ZÀ-Ÿ][A-Za-zÀ-ÿ\s]{2,30})?)/i,
  );
  const tabelionatoOrgaoOrigem = tabeliaoMatch?.[1]?.replace(/\s{2,}/g, ' ').trim() ?? null;

  // 3) Livro / Folhas / Data de lavratura
  const livroMatch = textoUnificado.match(/\bLivro\s*(?:n[º°o.]?\s*)?([A-Za-z0-9.\-/]{1,12})/i);
  const folhasMatch = textoUnificado.match(
    /\b(?:folhas?|fls?\.?)\s*(?:n[º°o.]?\s*)?(\d{1,4})(?:\s*(?:a|e|[-–/])\s*(\d{1,4}))?/i,
  );
  const dataLavraturaMatch = textoUnificado.match(
    /\b(?:lavrad[oa]|em\s+data\s+de|data\s+de\s+emiss[aã]o)\s*(?:em|de)?\s*(\d{2}\/\d{2}\/\d{4})/i,
  );
  const dataQualquerMatch =
    dataLavraturaMatch?.[1] ??
    textoUnificado.match(/\b(\d{2}\/\d{2}\/20\d{2})\b/)?.[1] ??
    null;

  // 4) Valor monetário principal
  const valorVenalMatch = textoUnificado.match(
    /valor\s+(?:venal(?:\s+de\s+refer[eê]ncia)?|d[ao]\s+(?:neg[oó]cio|venda|transa[cç][aã]o|im[oó]vel|avalia[cç][aã]o|partilha|monte))[^R$]{0,90}?(R\$\s*[\d.]+,\d{2})/i,
  );
  const primeiroValorMatch = textoUnificado.match(/(R\$\s*[\d.]+,\d{2})/);
  const valorNegocio = (valorVenalMatch?.[1] ?? primeiroValorMatch?.[1] ?? null)
    ?.replace(/\s+/g, ' ')
    .trim() ?? null;

  // 5) Imóveis (matrículas, SQL/IPTU, área, endereço)
  const matriculas = extrairMatriculasDoTexto(
    textoUnificado,
    params.matriculasConhecidas ?? [],
  );
  const sqlIptu =
    textoUnificado.match(/\b(\d{3}\.\d{3}\.\d{4}-\d)\b/)?.[1] ??
    textoUnificado.match(/\bcontribuinte[^0-9]{0,25}(\d{10,11})\b/i)?.[1] ??
    null;
  const areaMatch = textoUnificado.match(
    /[aá]rea\s+(?:total\s+|privativa\s+|de\s+|constru[ií]da\s+)?(?:de\s+)?(\d{1,6}[.,]\d{1,2}\s*m[²2])/i,
  );
  const tipoImovelMatch = textoUnificado.match(
    /\b(pr[eé]dio\s+residencial|apartamento|casa\s+residencial|lote\s+de\s+terreno|terreno|vaga\s+de\s+garagem|sala\s+comercial|loja|im[oó]vel\s+comercial)\b/i,
  );
  const enderecoMatch = textoUnificado.match(
    /\b((?:Rua|Avenida|Av\.|Alameda|Travessa|Pra[cç]a)\s+[A-ZÀ-Ÿ][A-Za-zÀ-ÿ\s'.]{3,60}?,?\s*n[º°o.]?\s*\d{1,6}[A-Za-z0-9\-/]*)/i,
  );

  const imoveis: Array<Record<string, unknown>> = [];
  if (matriculas.length > 0) {
    matriculas.forEach((mat, idx) => {
      imoveis.push({
        Matricula: mat,
        TipoImovel: idx === 0 ? (tipoImovelMatch?.[1] ?? null) : null,
        Endereco: idx === 0 ? (enderecoMatch?.[1]?.replace(/\s{2,}/g, ' ').trim() ?? null) : null,
        NumerContribuinte: idx === 0 ? sqlIptu : null,
        ValorImovel: idx === 0 ? valorNegocio : null,
        AreaM2: idx === 0 ? (areaMatch?.[1] ?? null) : null,
        Descricao: idx === 0 ? `Identificado automaticamente no título (${mat}).` : null,
      });
    });
  } else if (sqlIptu || enderecoMatch) {
    imoveis.push({
      Matricula: null,
      TipoImovel: tipoImovelMatch?.[1] ?? null,
      Endereco: enderecoMatch?.[1]?.replace(/\s{2,}/g, ' ').trim() ?? null,
      NumerContribuinte: sqlIptu,
      ValorImovel: valorNegocio,
      AreaM2: areaMatch?.[1] ?? null,
      Descricao: null,
    });
  }

  // 6) Partes
  const { vendedores, compradores, intervenientes } = extrairPartesDeterministicas(textoUnificado);

  const textoTituloTrecho = buildTrechoTituloParaLlm(params.documentos, 10_000);
  const textoMatriculasBackup = params.textoMatriculasBackup
    ? params.textoMatriculasBackup.slice(0, 6_000)
    : undefined;

  return {
    Vendedores: vendedores,
    Compradores: compradores,
    Intervenientes: intervenientes,
    Imoveis: imoveis,
    NegociosJuridicosPrincipais: negocioPrincipal
      ? [{ Nome: negocioPrincipal, CodigoAtoSrei: null, NomeAtoSrei: null }]
      : [],
    NegocioJuridicoPrincipal: negocioPrincipal,
    ValorNegocio: valorNegocio,
    TabelionatoOrgaoOrigem: tabelionatoOrgaoOrigem,
    DataLavratura: dataQualquerMatch,
    InformacoesTitulo: {
      Livro: livroMatch?.[1] ?? null,
      FolhaInicial: folhasMatch?.[1] ?? null,
      FolhaFinal: folhasMatch?.[2] ?? null,
      OrgaoEmissor: tabelionatoOrgaoOrigem,
      DataEmissao: dataQualquerMatch,
    },
    ...(textoTituloTrecho ? { _textoTituloTrecho: textoTituloTrecho } : {}),
    ...(textoMatriculasBackup ? { _textoMatriculasBackup: textoMatriculasBackup } : {}),
  };
}

/**
 * Mescla de forma imutável o resultado Pré-Robô dentro do `QualificacaoDossieDTO`,
 * atualizando `resumoEscrituraJson`, `matriculas` e `qtdPaginasOcr` sem mutar o original.
 */
export function mesclarEnriquecimentoPreRoboNoDossie(
  dossie: QualificacaoDossieDTO,
  enriquecimento: EnriquecimentoPreRoboResultadoDTO,
): QualificacaoDossieDTO {
  if (!enriquecimento.aplicado) return dossie;

  const matsSet = new Set<string>();
  for (const m of dossie.processo.matriculas ?? []) {
    const n = normalizeMatriculaDigits(String(m));
    if (n) matsSet.add(n);
  }
  for (const m of enriquecimento.metadados.matriculasDescobertas ?? []) {
    const n = normalizeMatriculaDigits(String(m));
    if (n) matsSet.add(n);
  }
  for (const m of enriquecimento.matriculasEnriquecidas ?? []) {
    const n = normalizeMatriculaDigits(m.numeroMatricula);
    if (n) matsSet.add(n);
  }

  const matsAtualizadas: QualificacaoMatriculaUpstreamDTO[] = dossie.matriculas.map((m) => ({
    ...m,
  }));

  for (const enr of enriquecimento.matriculasEnriquecidas) {
    const numNorm = normalizeMatriculaDigits(enr.numeroMatricula);
    if (!numNorm) continue;
    const idx = matsAtualizadas.findIndex(
      (m) => normalizeMatriculaDigits(m.numeroMatricula) === numNorm,
    );
    if (idx >= 0) {
      const existing = matsAtualizadas[idx];
      matsAtualizadas[idx] = {
        ...existing,
        titulares:
          existing.titulares && existing.titulares.length > 0
            ? existing.titulares
            : enr.titulares,
        indisponibilidadesAtivas:
          existing.indisponibilidadesAtivas && existing.indisponibilidadesAtivas.length > 0
            ? existing.indisponibilidadesAtivas
            : enr.indisponibilidadesAtivas,
        indisponibilidadesBaixadas:
          existing.indisponibilidadesBaixadas && existing.indisponibilidadesBaixadas.length > 0
            ? existing.indisponibilidadesBaixadas
            : enr.indisponibilidadesBaixadas,
        filiacoes:
          existing.filiacoes && existing.filiacoes.length > 0 ? existing.filiacoes : enr.filiacoes,
        ultimoAtoNumeroTipo: existing.ultimoAtoNumeroTipo ?? enr.ultimoAtoNumeroTipo ?? null,
        ultimoAtoSequencia: existing.ultimoAtoSequencia ?? enr.ultimoAtoSequencia ?? null,
        totalAtos: existing.totalAtos ?? enr.totalAtos ?? null,
      };
    } else {
      matsAtualizadas.push({
        numeroMatricula: numNorm,
        matriculaId: null,
        ordem: matsAtualizadas.length,
        origem: `backup_${enr.fonteBackup}`,
        ultimoAtoSequencia: enr.ultimoAtoSequencia ?? null,
        ultimoAtoNumeroTipo: enr.ultimoAtoNumeroTipo ?? null,
        totalAtos: enr.totalAtos ?? null,
        ultimoAtoSequenciaWebri: null,
        dataConsultaWebri: null,
        titulares: enr.titulares,
        indisponibilidadesAtivas: enr.indisponibilidadesAtivas,
        indisponibilidadesBaixadas: enr.indisponibilidadesBaixadas,
        filiacoes: enr.filiacoes,
      });
    }
  }

  // Garante entrada mínima para matrículas descobertas no título mesmo sem backup ainda
  for (const numNorm of matsSet) {
    if (!matsAtualizadas.some((m) => normalizeMatriculaDigits(m.numeroMatricula) === numNorm)) {
      matsAtualizadas.push({
        numeroMatricula: numNorm,
        matriculaId: null,
        ordem: matsAtualizadas.length,
        origem: 'pre_robo_srvfiles_titulo',
        ultimoAtoSequencia: null,
        ultimoAtoNumeroTipo: null,
        totalAtos: null,
        ultimoAtoSequenciaWebri: null,
        dataConsultaWebri: null,
        titulares: [],
        indisponibilidadesAtivas: [],
        indisponibilidadesBaixadas: [],
        filiacoes: [],
      });
    }
  }

  const docsAtualizados = dossie.documentos.map((d) => {
    const key = String(d.nomeArquivo || '').trim().toLowerCase();
    const paginasLidas = key ? enriquecimento.paginasPorDocumentoNome[key] : undefined;
    if (paginasLidas && paginasLidas > (d.qtdPaginasOcr || 0)) {
      return { ...d, qtdPaginasOcr: paginasLidas };
    }
    return d;
  });

  return {
    ...dossie,
    processo: {
      ...dossie.processo,
      resumoEscrituraJson: enriquecimento.resumoEscrituraJson,
      temResumoEscritura: true,
      resumoEscrituraExtraidoEm: enriquecimento.metadados.extraidoEm,
      matriculas: Array.from(matsSet),
    },
    documentos: docsAtualizados,
    matriculas: matsAtualizadas,
  };
}
