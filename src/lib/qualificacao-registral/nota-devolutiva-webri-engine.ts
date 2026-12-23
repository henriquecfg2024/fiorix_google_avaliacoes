/**
 * Motor puro (Browser + Server safe) para aprender com Notas Devolutivas oficiais do WebRI:
 * - Limpeza leve de rodapé/assinatura para edição e exportação `.docx`;
 * - Estruturação de itens numerados em `ExigenciaNotaDTO[]`;
 * - Trava LGPD contra PII residual não mascarado;
 * - Comparação lexical/estrutural FIORIX × Nota Devolutiva do WebRI.
 */

import {
  classificarFatorNota7Ri,
  extrairNormasEPrecedentes,
  type FatorAcervo7Ri,
  type TipoTituloAcervo7Ri,
} from './devolucao-acervo-parser';
import type { ExigenciaNotaDTO, FatorExigenciaNota } from './dossie-workspace';

export type OrigemAprendizadoNotaWebri = 'SRVSQL_AO_VIVO' | 'COLAGEM_MANUAL';

export type ClassificacaoAderenciaNotaWebri =
  | 'ALTA_ADERENCIA'
  | 'AJUSTE_LEVE'
  | 'REVISAO_MODERADA'
  | 'DIVERGENCIA_ESTRUTURAL';

export interface ComparacaoNotaWebriDTO {
  similaridadeGeralPct: number;
  aderenciaFatoresPct: number;
  classificacao: ClassificacaoAderenciaNotaWebri;
  classificacaoLabel: string;
  fatoresFiorix: FatorAcervo7Ri[];
  fatoresWebri: FatorAcervo7Ri[];
  fatoresNaoCaptadosPeloFiorix: FatorAcervo7Ri[];
  normasWebri: string[];
  normasNovasWebri: string[];
}

export interface TeseAprendidaNotaWebriDTO {
  id: string;
  fator: FatorAcervo7Ri;
  tipoTitulo: TipoTituloAcervo7Ri;
  tituloCurto: string;
  textoExigenciaAnon: string;
  normasCitadas: string[];
  precedentesCitados: string[];
  acao: 'INSERIDA' | 'REFORCADA';
}

export interface AprendizadoNotaWebriDTO {
  id: string;
  numeroProtocolo: string;
  origem: OrigemAprendizadoNotaWebri;
  webriVersaoId: number | null;
  webriVersao: number | null;
  comparacao: ComparacaoNotaWebriDTO | null;
  tesesAprendidas: TeseAprendidaNotaWebriDTO[];
  totalInseridas: number;
  totalReforcadas: number;
  embeddingGerado: boolean;
  aprendidoEm: string;
}

const STOPWORDS_PT = new Set([
  'a', 'o', 'e', 'as', 'os', 'de', 'da', 'do', 'das', 'dos', 'em', 'no', 'na', 'nos', 'nas',
  'por', 'para', 'com', 'sem', 'sob', 'ao', 'aos', 'ou', 'um', 'uma', 'que', 'se', 'nao',
  'como', 'mais', 'pelo', 'pela', 'pelos', 'pelas', 'este', 'esta', 'esse', 'essa', 'isto',
  'isso', 'ser', 'foi', 'sao', 'sendo', 'seu', 'sua', 'seus', 'suas', 'nos', 'ter', 'ate',
  'ja', 'qual', 'quais', 'entre', 'apos', 'ainda', 'tambem', 'sobre', 'onde', 'todo', 'toda',
  'todos', 'todas', 'mesmo', 'ele', 'ela', 'eles', 'elas', 'lhe', 'lhes', 'muito', 'muita',
]);

const FOOTER_NOISE_RX =
  /^(?:regen\s*$|s[ãa]o\s+paulo\s*,\s*\d{1,2}\s+de\s+[a-zçãéíóú]+\s+de\s+\d{4}\.?\s*$|escrevente\s+autorizad[oa]|oficial\s+substitut[oa]|_+\s*$)/i;

function foldPt(raw: string): string {
  return String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function mapFatorAcervoParaNota(fator: FatorAcervo7Ri): FatorExigenciaNota {
  if (fator === 'COMPETENCIA_DUPLICIDADE') return 'FORMALIDADE';
  return fator;
}

/**
 * Remove apenas linhas puramente de assinatura/rodapé institucional (`REGEN`,
 * data extensa e nome + cargo do escrevente/substituto), preservando intacto
 * o corpo real das exigências da Nota Devolutiva do WebRI.
 */
export function limparTextoNotaDevolutivaWebriParaRascunho(raw: string): string {
  const lines = String(raw || '').replace(/\r\n/g, '\n').replace(/\u00a0/g, ' ').split('\n');
  const out: string[] = [];

  for (let i = 0; i < lines.length; i += 1) {
    const trimmed = lines[i].trim();
    if (!trimmed) {
      if (out.length > 0 && out[out.length - 1] !== '') out.push('');
      continue;
    }
    if (FOOTER_NOISE_RX.test(trimmed)) continue;
    const nextTrimmed = (lines[i + 1] ?? '').trim();
    if (/^(?:escrevente\s+autorizad[oa]|oficial\s+substitut[oa])/i.test(nextTrimmed) && trimmed.length <= 80) {
      continue;
    }
    out.push(trimmed);
  }

  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

function splitItensNumerados(texto: string): string[] {
  const clean = texto.trim();
  if (!clean) return [];

  const splitRegex =
    /(?:^|\n)(?=(?:\d{1,2}\s*[.)\-–]|\b(?:I|II|III|IV|V|VI|VII|VIII)\s*[.)\-–])\s+[A-ZÁÀÂÃÉÈÊÍÌÓÒÔÕÚÙÇ[])/;
  const rawSegments = clean
    .split(splitRegex)
    .map((s) => s.trim())
    .filter((s) => s.length >= 25);

  if (rawSegments.length >= 2 && rawSegments.length <= 20) {
    const filtered: string[] = [];
    for (const seg of rawSegments) {
      if (
        filtered.length === 0 &&
        !/^(?:\d{1,2}|I|II|III|IV|V|VI|VII|VIII)\s*[.)\-–]/.test(seg) &&
        seg.length < 180
      ) {
        continue;
      }
      filtered.push(seg);
    }
    if (filtered.length > 0) return filtered;
  }

  return [clean];
}

function buildTituloCurtoItem(segmento: string): string {
  const semPrefixo = segmento.replace(/^(?:\d{1,2}|I|II|III|IV|V|VI|VII|VIII)\s*[.)\-–]\s*/, '').trim();
  const primeiraLinha = semPrefixo.split('\n')[0]?.trim() || semPrefixo;
  const frase = primeiraLinha.match(/^(.{12,175}?[.!?:])(?:\s|$)/)?.[1] ?? primeiraLinha;
  return frase.length > 180 ? `${frase.slice(0, 177).trim()}...` : frase;
}

/**
 * Converte o texto bruto da Nota Devolutiva do WebRI em lista estruturada de
 * `ExigenciaNotaDTO` pronta para edição na aba `Nota Dev.` e exportação `.docx`.
 */
export function extrairExigenciasEstruturadasDeTextoWebri(
  textoBruto: string,
  opcoes?: { versao?: number | null },
): ExigenciaNotaDTO[] {
  const limpo = limparTextoNotaDevolutivaWebriParaRascunho(textoBruto);
  if (limpo.length < 20) return [];

  const itens = splitItensNumerados(limpo);
  const versaoLabel =
    typeof opcoes?.versao === 'number' && opcoes.versao > 0
      ? `WebRI · Nota Dev. v${opcoes.versao}`
      : 'WebRI · Nota Devolutiva';

  return itens.map((seg, idx) => {
    const fatorAcervo = classificarFatorNota7Ri(seg);
    const { normas, precedentes } = extrairNormasEPrecedentes(seg);
    const baseLegal = [...normas, ...precedentes].slice(0, 5).join('; ');
    const semPrefixo = seg
      .replace(/^(?:\d{1,2}|I|II|III|IV|V|VI|VII|VIII)\s*[.)\-–]\s*/, '')
      .trim();

    return {
      id: `webri-nd-${idx + 1}-${Math.max(1, semPrefixo.length)}`,
      fator: mapFatorAcervoParaNota(fatorAcervo),
      titulo: buildTituloCurtoItem(seg),
      descricao: semPrefixo.slice(0, 1950),
      baseLegal: baseLegal.slice(0, 290),
      conferirVigencia: false,
      referenciaPaginaOuAto: versaoLabel,
      statusReexame: 'PENDENTE',
    };
  });
}

/**
 * Trava de segurança LGPD: detecta qualquer PII sensível residual (CPF, CNPJ,
 * e-mail ou processo CNJ) que eventualmente tenha escapado da anonimização.
 */
export function contemPiiSensivelNaoMascarado(textoAnon: string): boolean {
  const t = String(textoAnon || '');
  if (!t) return false;
  if (/\b\d{3}\.\d{3}\.\d{3}-\d{2}\b/.test(t)) return true;
  if (/\b\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}\b/.test(t)) return true;
  if (/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/.test(t)) return true;
  if (/\b\d{7}-\d{2}\.\d{4}\.\d\.\d{2}\.\d{4}\b/.test(t)) return true;
  return false;
}

function extrairTokensJuridicos(texto: string): Set<string> {
  const folded = foldPt(texto).replace(/[^a-z0-9\s]/g, ' ');
  const words = folded
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !STOPWORDS_PT.has(w) && !/^\d+$/.test(w));

  const out = new Set<string>(words);
  for (let i = 0; i < words.length - 1; i += 1) {
    out.add(`${words[i]} ${words[i + 1]}`);
  }
  return out;
}

function calcularDicePct(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let inter = 0;
  for (const tok of a) {
    if (b.has(tok)) inter += 1;
  }
  return Math.round(((2 * inter) / (a.size + b.size)) * 100);
}

function classificarAderenciaNota(scorePct: number): {
  codigo: ClassificacaoAderenciaNotaWebri;
  label: string;
} {
  if (scorePct >= 75) return { codigo: 'ALTA_ADERENCIA', label: 'Alta aderência' };
  if (scorePct >= 55) return { codigo: 'AJUSTE_LEVE', label: 'Ajuste leve' };
  if (scorePct >= 35) return { codigo: 'REVISAO_MODERADA', label: 'Revisão moderada' };
  return { codigo: 'DIVERGENCIA_ESTRUTURAL', label: 'Divergência estrutural' };
}

function normalizarNormaKey(norma: string): string {
  return foldPt(norma).replace(/[^a-z0-9]/g, '');
}

/**
 * Compara a Nota Devolutiva rascunhada/sugerida pelo FIORIX com o texto oficial
 * do WebRI para medir aderência lexical, fatores cobertos e normas novas.
 */
export function compararNotaFiorixComWebri(params: {
  textoFiorix?: string | null;
  exigenciasFiorix?: ExigenciaNotaDTO[];
  textoWebri: string;
}): ComparacaoNotaWebriDTO | null {
  const exigenciasFiorix = params.exigenciasFiorix ?? [];
  const textoExigencias = exigenciasFiorix
    .map((e) => `${e.titulo} ${e.descricao} ${e.baseLegal}`)
    .join('\n');
  const baseFiorix = `${params.textoFiorix ?? ''}\n${textoExigencias}`.trim();
  const baseWebri = limparTextoNotaDevolutivaWebriParaRascunho(params.textoWebri);

  if (baseFiorix.length < 25 || baseWebri.length < 25) {
    return null;
  }

  const tokensFiorix = extrairTokensJuridicos(baseFiorix);
  const tokensWebri = extrairTokensJuridicos(baseWebri);
  const similaridadeGeralPct = calcularDicePct(tokensFiorix, tokensWebri);

  const fatoresFiorixSet = new Set<FatorAcervo7Ri>();
  for (const e of exigenciasFiorix) {
    fatoresFiorixSet.add(e.fator);
  }
  if ((params.textoFiorix ?? '').trim().length >= 30) {
    for (const seg of splitItensNumerados(params.textoFiorix!.trim())) {
      fatoresFiorixSet.add(classificarFatorNota7Ri(seg));
    }
  }

  const fatoresWebriSet = new Set<FatorAcervo7Ri>();
  for (const seg of splitItensNumerados(baseWebri)) {
    fatoresWebriSet.add(classificarFatorNota7Ri(seg));
  }

  const fatoresFiorix = Array.from(fatoresFiorixSet);
  const fatoresWebri = Array.from(fatoresWebriSet);
  const fatoresNaoCaptadosPeloFiorix = fatoresWebri.filter((f) => !fatoresFiorixSet.has(f));

  const acertosFator = fatoresWebri.length - fatoresNaoCaptadosPeloFiorix.length;
  const aderenciaFatoresPct =
    fatoresWebri.length > 0 ? Math.round((acertosFator / fatoresWebri.length) * 100) : 0;

  const normasFiorixKeys = new Set(
    extrairNormasEPrecedentes(baseFiorix).normas.map(normalizarNormaKey),
  );
  const normasWebri = extrairNormasEPrecedentes(baseWebri).normas;
  const normasNovasWebri = normasWebri.filter(
    (n) => !normasFiorixKeys.has(normalizarNormaKey(n)),
  );

  const scoreCombinado = Math.round(similaridadeGeralPct * 0.65 + aderenciaFatoresPct * 0.35);
  const classif = classificarAderenciaNota(scoreCombinado);

  return {
    similaridadeGeralPct,
    aderenciaFatoresPct,
    classificacao: classif.codigo,
    classificacaoLabel: classif.label,
    fatoresFiorix,
    fatoresWebri,
    fatoresNaoCaptadosPeloFiorix,
    normasWebri,
    normasNovasWebri,
  };
}
