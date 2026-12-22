export type PoloParticipacao = 'transmitente' | 'adquirente' | 'interveniente' | 'ato';

export interface DocumentoPessoaDTO {
  tipo: string | null;
  numero: string;
}

export interface ParteParticipanteDTO {
  id: string;
  nome: string;
  tipoParticipacao: string;
  papelPessoa: string | null;
  papelWebRI: string | null;
  polo: PoloParticipacao;
  origem: 'resumo_escritura' | 'ato_processo';
  documentoTipo: string | null;
  documentoNumero: string | null;
  documentos?: DocumentoPessoaDTO[];
  percentual: string | null;
  estadoCivil: string | null;
  regimeBens: string | null;
  casadoCom: string | null;
  cpfConjuge?: string | null;
  percentualOrigem?: 'resumo_escritura' | 'ato_processo' | null;
  profissao: string | null;
  atoReferencia: string | null;
}

export interface ImovelExtratoDTO {
  matricula: string | null;
  tipoImovel: string | null;
  endereco: string | null;
  contribuinteSql: string | null;
  valorImovel: string | null;
  areaM2: string | null;
  descricao: string | null;
}

export interface NegocioJuridicoExtratoDTO {
  nome: string;
  codigoAtoSrei: string | null;
  nomeAtoSrei: string | null;
}

export interface ExtratoContraditorioParsed {
  partes: ParteParticipanteDTO[];
  imoveis: ImovelExtratoDTO[];
  negocios: NegocioJuridicoExtratoDTO[];
  negocioPrincipal: string | null;
  valorNegocio: string | null;
  orgaoOrigem: string | null;
  dataLavratura: string | null;
  livroFolha: string | null;
}

const WEBRI_LABEL_MAP: Record<string, string> = {
  transmitente: 'Transmitente',
  adquirente: 'Adquirente',
  procurador: 'Procurador(a)',
  'fiduciario(a)': 'Fiduciário(a)',
  fiduciante: 'Fiduciante',
  anuente: 'Anuente',
  'doador(a)': 'Doador(a)',
  'donatario(a)': 'Donatário(a)',
  usucapiente: 'Usucapiente',
  'proprietario(a)': 'Proprietário(a)',
  contraente: 'Contraente',
  'compromissario(a) comprador(a)': 'Compromissário(a) Comprador(a)',
  'compromitente vendedor(a)': 'Compromitente Vendedor(a)',
  cedente: 'Cedente',
  cessionario: 'Cessionário(a)',
  'credor(a)': 'Credor(a)',
  requerente: 'Requerente',
  'requerido(a)': 'Requerido(a)',
  interveniente: 'Interveniente',
  emitente: 'Emitente',
  'locador(a)': 'Locador(a)',
  'locatario(a)': 'Locatário(a)',
  quitante: 'Quitante',
  conjuge: 'Cônjuge',
  expropriado: 'Expropriado(a)',
  expropriante: 'Expropriante',
  'adquirente/viúvo(a)': 'Adquirente / Viúvo(a)',
  'adquirente/viuvo(a)': 'Adquirente / Viúvo(a)',
  'representante transmitente': 'Representante Transmitente',
  'representante adquirente': 'Representante Adquirente',
  'representante credor': 'Representante Credor',
};

function safeParseJsonObject(raw: unknown): Record<string, unknown> | null {
  if (!raw) return null;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    try {
      const parsed: unknown = JSON.parse(trimmed);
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

function safeParseJsonArray(raw: unknown): unknown[] {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return [];
    try {
      const parsed: unknown = JSON.parse(trimmed);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}

function cleanStr(val: unknown): string | null {
  if (val === null || val === undefined) return null;
  const s = String(val).trim();
  return s ? s : null;
}

function normalizeKeyText(val: string): string {
  return val
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function onlyDigits(val: string | null | undefined): string {
  return String(val || '').replace(/\D+/g, '');
}

export function formatarDocumentoPessoa(
  tipo: string | null | undefined,
  numero: string | null | undefined,
): string | null {
  const num = cleanStr(numero);
  if (!num) return null;
  const t = cleanStr(tipo)?.toUpperCase() || '';
  const digits = onlyDigits(num);

  if ((t === 'CPF' || (!t && digits.length === 11)) && digits.length === 11) {
    return `CPF ${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6, 9)}-${digits.slice(9, 11)}`;
  }
  if ((t === 'CNPJ' || (!t && digits.length === 14)) && digits.length === 14) {
    return `CNPJ ${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(5, 8)}/${digits.slice(8, 12)}-${digits.slice(12, 14)}`;
  }
  if (t) {
    return `${t} ${num}`;
  }
  return num;
}

function titleCasePt(raw: string): string {
  return raw
    .trim()
    .replace(/\s+/g, ' ')
    .split(' ')
    .map((word, idx) => {
      const lower = word.toLowerCase();
      if (idx > 0 && (lower === 'de' || lower === 'da' || lower === 'do' || lower === 'e')) {
        return lower;
      }
      return lower.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join(' ');
}

export function normalizarRotuloParticipacao(
  papelWebRI: string | null | undefined,
  papelPessoa: string | null | undefined,
  fallback: string,
): string {
  const webri = cleanStr(papelWebRI);
  if (webri) {
    const mapped = WEBRI_LABEL_MAP[webri.toLowerCase()];
    return mapped || titleCasePt(webri);
  }
  const pessoa = cleanStr(papelPessoa);
  if (pessoa) {
    if (pessoa.toLowerCase() === 'outro' && fallback && fallback !== 'Interveniente') {
      return fallback;
    }
    return pessoa;
  }
  return fallback;
}

function docDedupKey(doc: DocumentoPessoaDTO): string {
  const tipo = (doc.tipo || '').trim().toUpperCase();
  const num = onlyDigits(doc.numero) || doc.numero.trim().toUpperCase().replace(/[^A-Z0-9]+/g, '');
  return `${tipo}:${num}`;
}

function mergeDocumentosLista(
  existing: DocumentoPessoaDTO[] | undefined,
  incoming: DocumentoPessoaDTO[] | undefined,
): DocumentoPessoaDTO[] {
  const out: DocumentoPessoaDTO[] = [];
  const seen = new Set<string>();
  for (const list of [existing, incoming]) {
    if (!list) continue;
    for (const d of list) {
      if (!d || !d.numero) continue;
      const key = docDedupKey(d);
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ tipo: d.tipo, numero: d.numero });
    }
  }
  return out;
}

function extractAllDocuments(rawDocs: unknown): DocumentoPessoaDTO[] {
  const docs = safeParseJsonArray(rawDocs);
  if (docs.length === 0) return [];

  const candidates = docs
    .map((d) => {
      if (!d || typeof d !== 'object') return null;
      const obj = d as Record<string, unknown>;
      const tipo = cleanStr(obj.Tipo ?? obj.tipo);
      const numero = cleanStr(obj.Numero ?? obj.numero);
      if (!numero) return null;
      return { tipo, numero };
    })
    .filter((d): d is DocumentoPessoaDTO => d !== null);

  return mergeDocumentosLista(candidates, undefined);
}

function pickPrimaryDocument(docs: DocumentoPessoaDTO[]): {
  tipo: string | null;
  numero: string | null;
} {
  if (docs.length === 0) return { tipo: null, numero: null };

  const priority = ['CNPJ', 'CPF', 'OAB', 'RG', 'CNH', 'RNE'];
  for (const p of priority) {
    const found = docs.find((c) => c.tipo?.toUpperCase() === p);
    if (found) return found;
  }
  return docs[0];
}

function formatPercentual(val: unknown): string | null {
  if (val === null || val === undefined || val === '') return null;
  const raw = String(val).trim();
  if (!raw) return null;
  if (raw.includes('%')) return raw;
  const n = Number(raw.replace(',', '.'));
  if (Number.isFinite(n)) {
    return `${n.toLocaleString('pt-BR', { maximumFractionDigits: 4 })}%`;
  }
  return raw;
}

function inferPoloFromLabel(label: string): PoloParticipacao {
  const n = normalizeKeyText(label);
  if (
    n.includes('transmitente') ||
    n.includes('outorgante') ||
    n.includes('vendedor') ||
    n.includes('doador') ||
    n.includes('cedente') ||
    n.includes('devedor') ||
    n.includes('fiduciante') ||
    n.includes('locador') ||
    n.includes('proprietario') ||
    n.includes('expropriado')
  ) {
    return 'transmitente';
  }
  if (
    n.includes('adquirente') ||
    n.includes('outorgado') ||
    n.includes('comprador') ||
    n.includes('donatario') ||
    n.includes('cessionario') ||
    n.includes('credor') ||
    n.includes('fiduciario') ||
    n.includes('locatario') ||
    n.includes('usucapiente') ||
    n.includes('requerente') ||
    n.includes('expropriante')
  ) {
    return 'adquirente';
  }
  return 'interveniente';
}

function mapPersonObject(
  raw: unknown,
  opts: {
    idPrefix: string;
    index: number;
    polo: PoloParticipacao;
    fallbackLabel: string;
    origem: 'resumo_escritura' | 'ato_processo';
    atoReferencia?: string | null;
  },
): ParteParticipanteDTO | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const nome = cleanStr(obj.Nome ?? obj.nome);
  if (!nome) return null;

  const papelWebRI = cleanStr(obj.PapelWebRI ?? obj.papelWebRI);
  const papelPessoa = cleanStr(
    obj.PapelPessoa ?? obj.papelPessoa ?? obj.TipoParticipacao ?? obj.tipoParticipacao,
  );
  const tipoParticipacao = normalizarRotuloParticipacao(
    papelWebRI,
    papelPessoa,
    opts.fallbackLabel,
  );
  const documentos = extractAllDocuments(obj.Documentos ?? obj.documentos);
  const doc = pickPrimaryDocument(documentos);
  const percentual = formatPercentual(obj.PercentualTransacao ?? obj.percentualTransacao);
  const poloEfetivo =
    opts.origem === 'ato_processo' ? inferPoloFromLabel(tipoParticipacao) : opts.polo;

  return {
    id: `${opts.idPrefix}-${opts.index}-${normalizeKeyText(nome).slice(0, 24)}`,
    nome,
    tipoParticipacao,
    papelPessoa,
    papelWebRI,
    polo: poloEfetivo,
    origem: opts.origem,
    documentoTipo: doc.tipo,
    documentoNumero: doc.numero,
    documentos,
    percentual,
    percentualOrigem: percentual ? opts.origem : null,
    estadoCivil: cleanStr(obj.EstadoCivilWebRI ?? obj.EstadoCivil ?? obj.estadoCivil),
    regimeBens: cleanStr(obj.RegimeDeBensCasamento ?? obj.regimeDeBensCasamento),
    casadoCom: cleanStr(obj.CasadoCom ?? obj.casadoCom),
    cpfConjuge: cleanStr(obj.CPFConjuge ?? obj.cpfConjuge),
    profissao: cleanStr(obj.Profissao ?? obj.profissao),
    atoReferencia: cleanStr(opts.atoReferencia),
  };
}

/**
 * Faz parse seguro do campo `ato_processo_json.participantes` (array ou string JSON).
 */
export function parseParticipantesAto(
  rawParticipantes: unknown,
  atoReferencia?: string | null,
): ParteParticipanteDTO[] {
  const arr = safeParseJsonArray(rawParticipantes);
  const out: ParteParticipanteDTO[] = [];
  for (let i = 0; i < arr.length; i += 1) {
    const mapped = mapPersonObject(arr[i], {
      idPrefix: `ato-${atoReferencia || 'x'}`,
      index: i,
      polo: 'ato',
      fallbackLabel: 'Participante do Ato',
      origem: 'ato_processo',
      atoReferencia,
    });
    if (mapped) out.push(mapped);
  }
  return out;
}

function splitFallbackNames(raw: unknown): string[] {
  const s = cleanStr(raw);
  if (!s) return [];
  return s
    .split(/[;\n]+/)
    .map((part) => part.trim())
    .filter((part) => part.length >= 2);
}

function polosCompativeisParaMerge(a: PoloParticipacao, b: PoloParticipacao): boolean {
  if (a === b) return true;
  return a === 'ato' || b === 'ato';
}

function findMatchingParteIndex(
  list: ParteParticipanteDTO[],
  candidate: ParteParticipanteDTO,
): number {
  const candDigits = onlyDigits(candidate.documentoNumero);
  const candName = normalizeKeyText(candidate.nome);
  const candIsCpfCnpj =
    candDigits.length === 11 || candDigits.length === 14;

  return list.findIndex((existing) => {
    if (!polosCompativeisParaMerge(existing.polo, candidate.polo)) return false;
    if (candIsCpfCnpj) {
      const exDigits = onlyDigits(existing.documentoNumero);
      if (exDigits && exDigits === candDigits) return true;
    }
    return normalizeKeyText(existing.nome) === candName;
  });
}

function formatLivroFolha(infoObj: Record<string, unknown> | null): string | null {
  if (!infoObj) return null;
  const livro = cleanStr(infoObj.Livro);
  const flIni = cleanStr(infoObj.FolhaInicial ?? infoObj.Folha);
  const flFim = cleanStr(infoObj.FolhaFinal);
  const parts: string[] = [];
  if (livro) parts.push(`Livro ${livro}`);
  if (flIni && flFim && flFim !== flIni) {
    parts.push(`fls. ${flIni}–${flFim}`);
  } else if (flIni) {
    parts.push(`fl. ${flIni}`);
  }
  return parts.length > 0 ? parts.join(' · ') : null;
}

export function extrairExtratoContraditorio(
  resumoEscrituraJson: unknown,
  atos?: ReadonlyArray<{
    id: number;
    tipoAto?: string | null;
    sequencia?: string | null;
    participantes?: unknown;
  }>,
): ExtratoContraditorioParsed {
  const resumo = safeParseJsonObject(resumoEscrituraJson);
  const partes: ParteParticipanteDTO[] = [];

  if (resumo) {
    const groups: Array<{
      key: string;
      polo: PoloParticipacao;
      fallbackLabel: string;
    }> = [
      { key: 'Vendedores', polo: 'transmitente', fallbackLabel: 'Outorgante / Transmitente' },
      { key: 'Compradores', polo: 'adquirente', fallbackLabel: 'Outorgado / Adquirente' },
      { key: 'Intervenientes', polo: 'interveniente', fallbackLabel: 'Interveniente' },
    ];

    for (const g of groups) {
      const arr = safeParseJsonArray(resumo[g.key]);
      for (let i = 0; i < arr.length; i += 1) {
        const mapped = mapPersonObject(arr[i], {
          idPrefix: g.key.toLowerCase(),
          index: i,
          polo: g.polo,
          fallbackLabel: g.fallbackLabel,
          origem: 'resumo_escritura',
        });
        if (!mapped) continue;
        const idx = findMatchingParteIndex(partes, mapped);
        if (idx < 0) {
          partes.push(mapped);
        } else {
          // Mantém o primeiro registro e complementa documento/percentual se faltarem
          const existing = partes[idx];
          existing.documentos = mergeDocumentosLista(existing.documentos, mapped.documentos);
          if (!existing.documentoNumero && mapped.documentoNumero) {
            existing.documentoTipo = mapped.documentoTipo;
            existing.documentoNumero = mapped.documentoNumero;
          }
          if (!existing.percentual && mapped.percentual) {
            existing.percentual = mapped.percentual;
            existing.percentualOrigem = mapped.percentualOrigem ?? 'resumo_escritura';
          }
          if (!existing.cpfConjuge && mapped.cpfConjuge) {
            existing.cpfConjuge = mapped.cpfConjuge;
          }
        }
      }
    }

    // Fallback textual caso os arrays principais estejam vazios
    if (partes.length === 0) {
      const outorgantes = splitFallbackNames(resumo.Outorgantes);
      outorgantes.forEach((nome, idx) => {
        partes.push({
          id: `outorgante-${idx}-${normalizeKeyText(nome).slice(0, 24)}`,
          nome,
          tipoParticipacao: 'Outorgante / Transmitente',
          papelPessoa: 'Outorgante',
          papelWebRI: null,
          polo: 'transmitente',
          origem: 'resumo_escritura',
          documentoTipo: null,
          documentoNumero: null,
          percentual: null,
          percentualOrigem: null,
          estadoCivil: null,
          regimeBens: null,
          casadoCom: null,
          cpfConjuge: null,
          profissao: null,
          atoReferencia: null,
        });
      });
      const outorgados = splitFallbackNames(resumo.Outorgados);
      outorgados.forEach((nome, idx) => {
        partes.push({
          id: `outorgado-${idx}-${normalizeKeyText(nome).slice(0, 24)}`,
          nome,
          tipoParticipacao: 'Outorgado / Adquirente',
          papelPessoa: 'Outorgado',
          papelWebRI: null,
          polo: 'adquirente',
          origem: 'resumo_escritura',
          documentoTipo: null,
          documentoNumero: null,
          percentual: null,
          percentualOrigem: null,
          estadoCivil: null,
          regimeBens: null,
          casadoCom: null,
          cpfConjuge: null,
          profissao: null,
          atoReferencia: null,
        });
      });
    }
  }

  // Merge inteligente com os participantes de `ato_processo_json.participantes`
  if (Array.isArray(atos)) {
    for (const ato of atos) {
      const ref = cleanStr(ato.sequencia) || cleanStr(ato.tipoAto) || `Ato #${ato.id}`;
      const atoPartes = parseParticipantesAto(ato.participantes, ref);
      for (const ap of atoPartes) {
        const idx = findMatchingParteIndex(partes, ap);
        if (idx < 0) {
          partes.push(ap);
        } else {
          const existing = partes[idx];
          existing.documentos = mergeDocumentosLista(existing.documentos, ap.documentos);
          if (!existing.documentoNumero && ap.documentoNumero) {
            existing.documentoTipo = ap.documentoTipo;
            existing.documentoNumero = ap.documentoNumero;
          }
          if (!existing.percentual && ap.percentual) {
            existing.percentual = ap.percentual;
            existing.percentualOrigem = 'ato_processo';
          }
          if (!existing.cpfConjuge && ap.cpfConjuge) {
            existing.cpfConjuge = ap.cpfConjuge;
          }
          if (
            (!existing.papelWebRI && existing.tipoParticipacao === 'Outro') ||
            !existing.tipoParticipacao
          ) {
            existing.tipoParticipacao = ap.tipoParticipacao;
          }
          if (!existing.atoReferencia) {
            existing.atoReferencia = ap.atoReferencia;
          }
        }
      }
    }
  }

  const imoveis: ImovelExtratoDTO[] = [];
  if (resumo) {
    const rawImoveis = safeParseJsonArray(resumo.Imoveis);
    for (const rawIm of rawImoveis) {
      if (!rawIm || typeof rawIm !== 'object' || Array.isArray(rawIm)) continue;
      const im = rawIm as Record<string, unknown>;
      imoveis.push({
        matricula: cleanStr(im.Matricula ?? im.matricula),
        tipoImovel: cleanStr(im.TipoImovel ?? im.tipoImovel),
        endereco: cleanStr(im.Endereco ?? im.endereco),
        contribuinteSql: cleanStr(
          im.NumerContribuinte ?? im.NumeroContribuinte ?? im.numeroContribuinte,
        ),
        valorImovel: cleanStr(im.ValorImovel ?? im.valorImovel),
        areaM2: cleanStr(im.AreaM2 ?? im.areaM2),
        descricao: cleanStr(im.Descricao ?? im.descricao),
      });
    }
  }

  const negocios: NegocioJuridicoExtratoDTO[] = [];
  if (resumo) {
    const rawNegs = safeParseJsonArray(resumo.NegociosJuridicosPrincipais);
    for (const rawNeg of rawNegs) {
      if (!rawNeg || typeof rawNeg !== 'object' || Array.isArray(rawNeg)) continue;
      const neg = rawNeg as Record<string, unknown>;
      const nome = cleanStr(neg.Nome ?? neg.nome);
      if (!nome) continue;
      negocios.push({
        nome,
        codigoAtoSrei: cleanStr(neg.CodigoAtoSrei ?? neg.codigoAtoSrei),
        nomeAtoSrei: cleanStr(neg.NomeAtoSrei ?? neg.nomeAtoSrei),
      });
    }
  }

  const infoTitulo = resumo ? safeParseJsonObject(resumo.InformacoesTitulo) : null;

  return {
    partes,
    imoveis,
    negocios,
    negocioPrincipal: resumo ? cleanStr(resumo.NegocioJuridicoPrincipal) : null,
    valorNegocio: resumo ? cleanStr(resumo.ValorNegocio) : null,
    orgaoOrigem: resumo
      ? cleanStr(resumo.TabelionatoOrgaoOrigem ?? infoTitulo?.OrgaoEmissor)
      : null,
    dataLavratura: resumo
      ? cleanStr(resumo.DataLavratura ?? infoTitulo?.DataEmissao)
      : null,
    livroFolha: formatLivroFolha(infoTitulo),
  };
}
