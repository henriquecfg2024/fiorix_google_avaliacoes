import path from 'node:path';
import { promises as fs } from 'node:fs';
import mammoth from 'mammoth';
import { getDocumentProxy } from 'unpdf';
import {
  resolveAuthorizedFile,
  type DocumentRoot,
} from './document-search.js';
import { escanearDocumentosProtocoloSrvfiles } from '../db/webri-contingencia-readonly.js';

export const MAX_TITULO_FILE_BYTES = 18 * 1024 * 1024; // 18 MB
export const MAX_MULTIMODAL_PDF_BYTES = 5 * 1024 * 1024; // 5 MB (Tier 2 scanned fallback)
const MIN_NATIVE_TEXT_CHARS = 100;
const DEFAULT_MAX_DOCS = 3;
const DEFAULT_MAX_PAGINAS_PRINCIPAL = 15;
const DEFAULT_MAX_PAGINAS_ANEXO = 4;
const DEFAULT_MAX_CHARS_POR_DOC = 24_000;

const SUPPORTED_EXTS = new Set(['.pdf', '.docx']);
const REGEX_DOC_TITULO_PRINCIPAL =
  /TRASLADO|ESCRITURA|CONTRATO|INSTRUMENTO|FORMAL|CARTA_DE_SENTENCA|MINUTA|PARTILHA|QUITAC/i;
const REGEX_DOC_ANEXO_RELEVANTE =
  /VALOR_VENAL|VVR|BOLETO|GUIA|ITBI|ITCMD|DADOS_CADASTRAIS|OBITO|NASCIMENTO|CASAMENTO|PROCURAC/i;

const REGRAS_RAIZ_SRVFILES: ReadonlyArray<{ regex: RegExp; rootId: string }> = [
  {
    regex: /^(?:\\\\srvfiles\\imagens\\imagens|\\\\srvfiles\\imagens|k:\\imagens)\\titulos-visualiza\\(.+)$/i,
    rootId: 'titulos_visualiza',
  },
  {
    regex: /^(?:\\\\srvfiles\\imagens\\imagens|\\\\srvfiles\\imagens|k:\\imagens)\\titulos_online\\(.+)$/i,
    rootId: 'titulos_online',
  },
  {
    regex: /^(?:\\\\srvfiles\\imagens\\imagens|\\\\srvfiles\\imagens|k:\\imagens)\\(.+)$/i,
    rootId: 'imagens',
  },
];

export interface DocumentoPreferencialInput {
  nomeArquivo?: string | null;
  caminhoArquivo?: string | null;
  isTitulo?: boolean;
}

export interface ExtrairTextosTituloSrvfilesParams {
  numeroProtocolo?: number | string | null;
  caminhosPreferenciais?: DocumentoPreferencialInput[];
  maxDocs?: number;
  maxPaginasPrincipal?: number;
  maxPaginasAnexo?: number;
  maxCharsPorDoc?: number;
}

export interface PaginaTextoExtraidoSrvfiles {
  numeroPagina: number;
  texto: string;
}

export interface DocumentoTextoExtraidoSrvfiles {
  nomeArquivo: string;
  caminhoArquivo: string;
  isTitulo: boolean;
  tamanhoBytes: number;
  paginasLidas: number;
  totalPaginasArquivo: number;
  totalCharsOriginal: number;
  truncado: boolean;
  metodoExtracao: 'pdf_native_unpdf' | 'pdf_multimodal_base64' | 'docx_raw' | 'erro';
  texto: string;
  paginas: PaginaTextoExtraidoSrvfiles[];
  pdfBase64Fallback?: string | null;
  erro?: string | null;
}

export interface ResultadoExtracaoTituloSrvfiles {
  ok: boolean;
  numeroProtocolo: number | null;
  documentos: DocumentoTextoExtraidoSrvfiles[];
  totalCharsExtraidos: number;
  duracaoMs: number;
  coletadoEm: string;
}

export interface ResolvedTituloPath {
  absPath: string;
  rootId: string;
  relativePath: string;
}

export interface PdfNativeExtractionResult {
  totalPages: number;
  pages: PaginaTextoExtraidoSrvfiles[];
}

export interface ExtrairTituloSrvfilesDeps {
  resolvePath?: (
    rawPath: string | null | undefined,
    activeRoots: ReadonlyArray<DocumentRoot>,
  ) => Promise<ResolvedTituloPath | null>;
  stat?: (absPath: string) => Promise<{ isFile(): boolean; size: number }>;
  extractPdfNative?: (absPath: string, maxPages: number) => Promise<PdfNativeExtractionResult>;
  readFileBuffer?: (absPath: string) => Promise<Buffer>;
  extractDocxRawText?: (absPath: string) => Promise<string>;
  escanearProtocolo?: typeof escanearDocumentosProtocoloSrvfiles;
}

function clampInt(val: unknown, fallback: number, min: number, max: number): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.trunc(n)));
}

function parsePositiveProtocolo(raw: unknown): number | null {
  if (raw === null || raw === undefined) return null;
  const digits = String(raw).replace(/\D+/g, '');
  if (!digits) return null;
  const n = Number.parseInt(digits, 10);
  return Number.isInteger(n) && n > 0 && n < 1_000_000_000 ? n : null;
}

/**
 * Resolve com proteção estrita anti-traversal um caminho de título no `SRVFILES`
 * contra as raízes autorizadas do Connector (`titulos_visualiza`, `titulos_online`, `imagens`).
 */
export async function resolveTituloPathOnSrvfiles(
  rawPath: string | null | undefined,
  activeRoots: ReadonlyArray<DocumentRoot>,
): Promise<ResolvedTituloPath | null> {
  const normalized = String(rawPath ?? '').trim().replace(/\//g, '\\');
  if (!normalized || normalized.includes('\0')) return null;

  for (const regra of REGRAS_RAIZ_SRVFILES) {
    const match = regra.regex.exec(normalized);
    if (!match) continue;
    const rel = match[1].replace(/^\\+|\\+$/g, '');
    if (!rel || rel.includes('..') || rel.includes(':') || rel.includes('\0')) return null;
    try {
      const absPath = await resolveAuthorizedFile([...activeRoots], regra.rootId, rel);
      return { absPath, rootId: regra.rootId, relativePath: rel };
    } catch {
      return null;
    }
  }
  return null;
}

/**
 * Extrai texto nativo de PDFs digitais em Node.js puro usando `unpdf` (zero binário externo,
 * zero worker separado). Fecha sempre o proxy `pdf.destroy()` no `finally` para evitar vazamento de memória.
 */
export async function extractPdfPagesTextNative(
  absPath: string,
  maxPages: number,
): Promise<PdfNativeExtractionResult> {
  const buf = await fs.readFile(absPath);
  const limit = Math.max(1, Math.min(40, Math.trunc(maxPages)));
  const pdf = await getDocumentProxy(new Uint8Array(buf));
  try {
    const totalPages = Number(pdf.numPages || 0);
    const pagesToRead = Math.min(totalPages, limit);
    const pages: PaginaTextoExtraidoSrvfiles[] = [];

    for (let pageNum = 1; pageNum <= pagesToRead; pageNum++) {
      const page = await pdf.getPage(pageNum);
      try {
        const content = await page.getTextContent();
        const chunks: string[] = [];
        for (const rawItem of content.items ?? []) {
          if (rawItem && typeof rawItem === 'object' && 'str' in rawItem) {
            const item = rawItem as { str?: unknown; hasEOL?: boolean };
            const str = String(item.str ?? '');
            if (str) chunks.push(str);
            chunks.push(item.hasEOL ? '\n' : ' ');
          }
        }
        const texto = chunks
          .join('')
          .replace(/[ \t]+\n/g, '\n')
          .replace(/\n{3,}/g, '\n\n')
          .replace(/[ \t]{2,}/g, ' ')
          .trim();
        if (texto) {
          pages.push({ numeroPagina: pageNum, texto });
        }
      } finally {
        const cleanable = page as unknown as { cleanup?: () => void };
        if (typeof cleanable.cleanup === 'function') {
          cleanable.cleanup();
        }
      }
    }

    return { totalPages, pages };
  } finally {
    const destroyable = pdf as unknown as { destroy?: () => Promise<void> };
    if (typeof destroyable.destroy === 'function') {
      await destroyable.destroy().catch(() => {});
    }
  }
}

function calcularPrioridadeDocumento(doc: DocumentoPreferencialInput): number {
  const nome = String(doc.nomeArquivo || path.basename(String(doc.caminhoArquivo || ''))).trim();
  const isAnexo = REGEX_DOC_ANEXO_RELEVANTE.test(nome);
  const isPrincipalPorNome = REGEX_DOC_TITULO_PRINCIPAL.test(nome) && !isAnexo;
  if (doc.isTitulo) return 0;
  if (isPrincipalPorNome) return 1;
  if (isAnexo) return 2;
  return 3;
}

function truncarTextoPreservandoExtremos(raw: string, maxChars: number): { texto: string; truncado: boolean } {
  const clean = raw.replace(/\r\n/g, '\n').replace(/[ \t]{2,}/g, ' ').trim();
  if (clean.length <= maxChars) {
    return { texto: clean, truncado: false };
  }
  const headLen = Math.floor(maxChars * 0.75);
  const marker = '\n\n[... trecho intermediário omitido pelo limite de leitura ...]\n\n';
  const tailLen = Math.max(0, maxChars - headLen - marker.length);
  return {
    texto: `${clean.slice(0, headLen).trimEnd()}${marker}${clean.slice(clean.length - tailLen).trimStart()}`,
    truncado: true,
  };
}

/**
 * Extrai texto em modo 100% somente leitura direto dos PDFs/DOCX do `SRVFILES`,
 * sem tocar em `SRVSQL\WEBRI` nem `SRVSIPLANIA`.
 * Para PDFs digitais usa `unpdf` nativo; para o título principal puramente escaneado
 * (<= 5 MB e < 100 chars úteis) inclui `pdfBase64Fallback` para leitura multimodal segura no SaaS.
 */
export async function extrairTextosTituloSrvfilesReadOnly(
  params: ExtrairTextosTituloSrvfilesParams,
  activeRoots: ReadonlyArray<DocumentRoot>,
  deps?: ExtrairTituloSrvfilesDeps,
): Promise<ResultadoExtracaoTituloSrvfiles> {
  const startedAt = Date.now();
  const numeroProtocolo = parsePositiveProtocolo(params.numeroProtocolo);
  const maxDocs = clampInt(params.maxDocs, DEFAULT_MAX_DOCS, 1, 3);
  const maxPaginasPrincipal = clampInt(params.maxPaginasPrincipal, DEFAULT_MAX_PAGINAS_PRINCIPAL, 1, 15);
  const maxPaginasAnexo = clampInt(params.maxPaginasAnexo, DEFAULT_MAX_PAGINAS_ANEXO, 1, 6);
  const maxCharsPorDoc = clampInt(params.maxCharsPorDoc, DEFAULT_MAX_CHARS_POR_DOC, 2_000, 24_000);

  const resolveFn = deps?.resolvePath ?? resolveTituloPathOnSrvfiles;
  const statFn = deps?.stat ?? ((absPath: string) => fs.stat(absPath));
  const pdfNativeFn = deps?.extractPdfNative ?? extractPdfPagesTextNative;
  const readBufFn = deps?.readFileBuffer ?? ((absPath: string) => fs.readFile(absPath));
  const docxRawFn =
    deps?.extractDocxRawText ??
    (async (absPath: string) => {
      const res = await mammoth.extractRawText({ path: absPath });
      return String(res?.value || '');
    });
  const scanFn = deps?.escanearProtocolo ?? escanearDocumentosProtocoloSrvfiles;

  const filtrarSuportados = (lista: DocumentoPreferencialInput[]): DocumentoPreferencialInput[] => {
    const seen = new Set<string>();
    const out: DocumentoPreferencialInput[] = [];
    for (const item of lista) {
      const cam = String(item?.caminhoArquivo ?? '').trim();
      if (!cam) continue;
      const key = cam.replace(/\//g, '\\').toLowerCase();
      if (seen.has(key)) continue;
      const ext = path.extname(String(item?.nomeArquivo || cam)).toLowerCase();
      if (!SUPPORTED_EXTS.has(ext)) continue;
      seen.add(key);
      out.push(item);
    }
    return out.sort((a, b) => calcularPrioridadeDocumento(a) - calcularPrioridadeDocumento(b));
  };

  let candidatos = filtrarSuportados(
    Array.isArray(params.caminhosPreferenciais) ? params.caminhosPreferenciais : [],
  );

  // Tenta resolver os preferenciais; se nenhum resolver no disco e houver protocolo, varre o SRVFILES
  const resolvidos: Array<{ doc: DocumentoPreferencialInput; resolved: ResolvedTituloPath }> = [];
  for (const doc of candidatos) {
    if (resolvidos.length >= maxDocs) break;
    const resolved = await resolveFn(doc.caminhoArquivo, activeRoots);
    if (resolved) {
      resolvidos.push({ doc, resolved });
    }
  }

  if (resolvidos.length === 0 && numeroProtocolo !== null) {
    const escaneados = await scanFn(numeroProtocolo, activeRoots).catch(() => []);
    candidatos = filtrarSuportados(
      escaneados.map((d) => ({
        nomeArquivo: d.nomeArquivo,
        caminhoArquivo: d.caminhoArquivo,
        isTitulo: d.isTitulo,
      })),
    );
    for (const doc of candidatos) {
      if (resolvidos.length >= maxDocs) break;
      const resolved = await resolveFn(doc.caminhoArquivo, activeRoots);
      if (resolved) {
        resolvidos.push({ doc, resolved });
      }
    }
  }

  const documentos: DocumentoTextoExtraidoSrvfiles[] = [];
  let totalCharsExtraidos = 0;

  for (let idx = 0; idx < resolvidos.length; idx++) {
    const { doc, resolved } = resolvidos[idx];
    const nomeArquivo =
      String(doc.nomeArquivo || path.basename(resolved.relativePath)).trim() ||
      path.basename(resolved.absPath);
    const caminhoArquivo = String(doc.caminhoArquivo || '').trim();
    const isTitulo = Boolean(doc.isTitulo) || idx === 0;
    const ext = path.extname(nomeArquivo).toLowerCase();
    const maxPags = isTitulo ? maxPaginasPrincipal : maxPaginasAnexo;

    try {
      const st = await statFn(resolved.absPath);
      if (!st.isFile()) {
        documentos.push({
          nomeArquivo,
          caminhoArquivo,
          isTitulo,
          tamanhoBytes: 0,
          paginasLidas: 0,
          totalPaginasArquivo: 0,
          totalCharsOriginal: 0,
          truncado: false,
          metodoExtracao: 'erro',
          texto: '',
          paginas: [],
          erro: 'Arquivo não encontrado ou não é um arquivo regular.',
        });
        continue;
      }

      if (st.size > MAX_TITULO_FILE_BYTES) {
        documentos.push({
          nomeArquivo,
          caminhoArquivo,
          isTitulo,
          tamanhoBytes: st.size,
          paginasLidas: 0,
          totalPaginasArquivo: 0,
          totalCharsOriginal: 0,
          truncado: false,
          metodoExtracao: 'erro',
          texto: '',
          paginas: [],
          erro: `Arquivo excede o limite de 18 MB (${Math.round(st.size / (1024 * 1024))} MB).`,
        });
        continue;
      }

      if (ext === '.docx') {
        const rawDocx = String((await docxRawFn(resolved.absPath)) || '').trim();
        const { texto, truncado } = truncarTextoPreservandoExtremos(rawDocx, maxCharsPorDoc);
        totalCharsExtraidos += texto.length;
        documentos.push({
          nomeArquivo,
          caminhoArquivo,
          isTitulo,
          tamanhoBytes: st.size,
          paginasLidas: texto ? 1 : 0,
          totalPaginasArquivo: texto ? 1 : 0,
          totalCharsOriginal: rawDocx.length,
          truncado,
          metodoExtracao: 'docx_raw',
          texto,
          paginas: texto ? [{ numeroPagina: 1, texto }] : [],
        });
        continue;
      }

      // PDF digital: extração nativa ultra-rápida via `unpdf` (zero binário externo)
      const nativeRes = await pdfNativeFn(resolved.absPath, maxPags);
      const paginas = (nativeRes.pages ?? [])
        .map((p) => ({
          numeroPagina: Number(p.numeroPagina),
          texto: String(p.texto ?? '').trim(),
        }))
        .filter((p) => p.texto.length > 0);

      const textoBruto = paginas
        .map((p) => `--- Página ${p.numeroPagina} ---\n${p.texto}`)
        .join('\n\n');
      const charsUteis = textoBruto.replace(/\s+/g, '').length;

      // Tier 2 (PDF escaneado sem camada de texto): apenas título principal até 5 MB envia base64 multimodal
      if (charsUteis < MIN_NATIVE_TEXT_CHARS && isTitulo && st.size > 0 && st.size <= MAX_MULTIMODAL_PDF_BYTES) {
        const buf = await readBufFn(resolved.absPath);
        const { texto, truncado } = truncarTextoPreservandoExtremos(textoBruto, maxCharsPorDoc);
        totalCharsExtraidos += texto.length;
        documentos.push({
          nomeArquivo,
          caminhoArquivo,
          isTitulo,
          tamanhoBytes: st.size,
          paginasLidas: paginas.length,
          totalPaginasArquivo: Number(nativeRes.totalPages || paginas.length || 0),
          totalCharsOriginal: textoBruto.length,
          truncado,
          metodoExtracao: 'pdf_multimodal_base64',
          texto,
          paginas: truncado ? paginas.slice(0, maxPags) : paginas,
          pdfBase64Fallback: buf.toString('base64'),
        });
        continue;
      }

      const { texto, truncado } = truncarTextoPreservandoExtremos(textoBruto, maxCharsPorDoc);
      totalCharsExtraidos += texto.length;

      documentos.push({
        nomeArquivo,
        caminhoArquivo,
        isTitulo,
        tamanhoBytes: st.size,
        paginasLidas: paginas.length,
        totalPaginasArquivo: Number(nativeRes.totalPages || paginas.length || 0),
        totalCharsOriginal: textoBruto.length,
        truncado,
        metodoExtracao: 'pdf_native_unpdf',
        texto,
        paginas: truncado ? paginas.slice(0, maxPags) : paginas,
      });
    } catch (err: any) {
      documentos.push({
        nomeArquivo,
        caminhoArquivo,
        isTitulo,
        tamanhoBytes: 0,
        paginasLidas: 0,
        totalPaginasArquivo: 0,
        totalCharsOriginal: 0,
        truncado: false,
        metodoExtracao: 'erro',
        texto: '',
        paginas: [],
        erro: String(err?.message || err)
          .replace(/[A-Za-z]:\\[^\s"']+/g, '[caminho-protegido]')
          .slice(0, 180),
      });
    }
  }

  return {
    ok: true,
    numeroProtocolo,
    documentos,
    totalCharsExtraidos,
    duracaoMs: Date.now() - startedAt,
    coletadoEm: new Date().toISOString(),
  };
}
