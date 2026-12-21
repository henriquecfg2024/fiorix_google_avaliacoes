import {
  baixarPdfEmBlocosViaHttps,
  resolverPdfParaNavegador,
} from '@/lib/documental/pdfTransfer';

export type OrigemDocumentoKind = 'pdf' | 'ken_tif' | 'image' | 'doc' | 'unsupported';

export type ConnectorRootId =
  | 'titulos_visualiza'
  | 'titulos_online'
  | 'livro2'
  | 'imagens'
  | 'processos'
  | 'minutas';

export interface AlvoArquivoConnector {
  rootId: ConnectorRootId;
  relativePath: string;
  fileName: string;
  extension: string;
  kind: OrigemDocumentoKind;
}

export type DocumentoOriginalCarregado =
  | {
      kind: 'pdf';
      fileName: string;
      size: number;
      blobUrl: string;
      connectorId: string;
      rootId: ConnectorRootId;
      relativePath: string;
    }
  | {
      kind: 'ken_tif';
      fileName: string;
      size: number;
      pages: string[];
      pageCount: number;
      connectorId: string;
      rootId: ConnectorRootId;
      relativePath: string;
    }
  | {
      kind: 'image';
      fileName: string;
      size: number;
      blobUrl: string;
      connectorId: string;
      rootId: ConnectorRootId;
      relativePath: string;
    }
  | {
      kind: 'doc';
      fileName: string;
      size: number;
      html: string;
      text: string;
      connectorId: string;
      rootId: ConnectorRootId;
      relativePath: string;
    };

export function classificarExtensaoDocumento(fileNameOrPath: string): {
  extension: string;
  kind: OrigemDocumentoKind;
} {
  const clean = String(fileNameOrPath || '').trim().split(/[?#]/)[0];
  const lastDot = clean.lastIndexOf('.');
  const lastSlash = Math.max(clean.lastIndexOf('/'), clean.lastIndexOf('\\'));
  if (lastDot <= lastSlash || lastDot < 0) {
    return { extension: '', kind: 'unsupported' };
  }
  const extension = clean.slice(lastDot).toLowerCase();
  if (extension === '.pdf') return { extension, kind: 'pdf' };
  if (extension === '.ken' || extension === '.tif' || extension === '.tiff') {
    return { extension, kind: 'ken_tif' };
  }
  if (
    extension === '.jpg' ||
    extension === '.jpeg' ||
    extension === '.png' ||
    extension === '.webp'
  ) {
    return { extension, kind: 'image' };
  }
  if (
    extension === '.doc' ||
    extension === '.docx' ||
    extension === '.rtf' ||
    extension === '.txt'
  ) {
    return { extension, kind: 'doc' };
  }
  return { extension, kind: 'unsupported' };
}

function isRelativePathSafe(rel: string): boolean {
  if (!rel || rel.includes('\0')) return false;
  if (/^[\\/]/.test(rel)) return false;
  if (/^[a-zA-Z]:/.test(rel) || rel.includes(':')) return false;
  const parts = rel.split(/[\\/]+/);
  return parts.every((p) => p !== '' && p !== '..' && p !== '.');
}

function extractBaseName(rel: string): string {
  const parts = rel.split(/[\\/]+/).filter(Boolean);
  return parts[parts.length - 1] || rel;
}

const PREFIX_RULES: Array<{ regex: RegExp; rootId: ConnectorRootId }> = [
  {
    regex:
      /^(?:\\\\srvfiles\\imagens\\imagens|\\\\srvfiles\\imagens|k:\\imagens)\\titulos-visualiza\\(.+)$/i,
    rootId: 'titulos_visualiza',
  },
  {
    regex:
      /^(?:\\\\srvfiles\\imagens\\imagens|\\\\srvfiles\\imagens|k:\\imagens)\\titulos_online\\(.+)$/i,
    rootId: 'titulos_online',
  },
  {
    regex:
      /^(?:\\\\srvfiles\\imagens\\imagens|\\\\srvfiles\\imagens|k:\\imagens)\\lv2\\(.+)$/i,
    rootId: 'livro2',
  },
  {
    regex:
      /^(?:\\\\srvfiles\\imagens\\imagens|\\\\srvfiles\\imagens|k:\\imagens)\\(.+)$/i,
    rootId: 'imagens',
  },
  {
    regex: /^h:\\processos - enviados por e-mail\\(.+)$/i,
    rootId: 'processos',
  },
  {
    regex: /^w:\\usucapiao\\(.+)$/i,
    rootId: 'minutas',
  },
];

/**
 * Mapeia caminhos UNC/drive gravados pelo SiplanIA em `recepcao_documentos.caminho_arquivo`
 * para o par `(rootId, relativePath)` autorizado pelo `fiorix-connector`.
 * Retorna `null` para caminhos fora das raízes liberadas ou com path traversal.
 */
export function mapearCaminhoSiplanParaConnector(
  caminhoArquivo: string | null | undefined,
  nomeArquivo?: string | null,
): AlvoArquivoConnector | null {
  if (!caminhoArquivo || typeof caminhoArquivo !== 'string') return null;
  if (caminhoArquivo.includes('\0')) return null;

  const trimmed = caminhoArquivo.trim().replace(/\//g, '\\');
  if (!trimmed) return null;

  for (const rule of PREFIX_RULES) {
    const match = rule.regex.exec(trimmed);
    if (!match) continue;
    const relativePath = match[1].replace(/^\\+|\\+$/g, '');
    if (!isRelativePathSafe(relativePath)) return null;

    const fileName = (nomeArquivo || '').trim() || extractBaseName(relativePath);
    const { extension, kind } = classificarExtensaoDocumento(relativePath || fileName);
    return {
      rootId: rule.rootId,
      relativePath,
      fileName,
      extension,
      kind,
    };
  }

  return null;
}

/**
 * Calcula o bloco e o caminho relativo de uma matrícula no Livro 2 (`K:\IMAGENS\LV2\<bloco>\<matricula8>.KEN`).
 */
export function mapearMatriculaLv2ParaConnector(
  numeroMatricula: string | number | null | undefined,
): (AlvoArquivoConnector & { numeroLimpo: string; bloco: string }) | null {
  if (numeroMatricula === null || numeroMatricula === undefined) return null;
  const digits = String(numeroMatricula).replace(/\D+/g, '');
  if (!digits) return null;
  const num = Number.parseInt(digits, 10);
  if (!Number.isInteger(num) || num <= 0 || num > 99_999_999) return null;

  const pad8 = String(num).padStart(8, '0');
  const bloco = String(Math.floor(num / 1000) * 1000).padStart(8, '0');
  const fileName = `${pad8}.KEN`;
  return {
    rootId: 'livro2',
    relativePath: `${bloco}\\${fileName}`,
    fileName,
    extension: '.ken',
    kind: 'ken_tif',
    numeroLimpo: String(num),
    bloco,
  };
}

function createAbortError(): Error {
  if (typeof DOMException !== 'undefined') {
    return new DOMException('Operação cancelada.', 'AbortError');
  }
  const err = new Error('Operação cancelada.');
  err.name = 'AbortError';
  return err;
}

function waitWithSignal(ms: number, signal?: AbortSignal): Promise<void> {
  if (!signal) return new Promise((resolve) => setTimeout(resolve, ms));
  if (signal.aborted) return Promise.reject(createAbortError());
  return new Promise((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer);
      reject(createAbortError());
    };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

function mimeForImageExtension(extension: string): string {
  switch (extension.toLowerCase()) {
    case '.png':
      return 'image/png';
    case '.webp':
      return 'image/webp';
    default:
      return 'image/jpeg';
  }
}

export async function executarJobDocumental<T>(
  payload: Record<string, unknown>,
  options?: {
    signal?: AbortSignal;
    timeoutMs?: number;
    errorFallback?: string;
  },
): Promise<{ result: T; connectorId: string }> {
  const signal = options?.signal;
  const timeoutMs = options?.timeoutMs ?? 60_000;
  const errorFallback =
    options?.errorFallback ?? 'Falha ao carregar o arquivo original via Connector do cartório.';

  if (signal?.aborted) throw createAbortError();

  const postRes = await fetch('/api/gestao-documental', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ connectorId: 'auto', ...payload }),
    signal,
  });

  const postBody = (await postRes.json()) as {
    id?: string;
    status?: string;
    result?: T;
    error?: string;
    connectorId?: string;
  };

  if (!postRes.ok) {
    throw new Error(postBody?.error || errorFallback);
  }

  const connectorId = (postBody?.connectorId || '').trim() || 'auto';
  if (postBody.status === 'complete' && postBody.result !== undefined) {
    return { result: postBody.result, connectorId };
  }

  if (!postBody.id) {
    throw new Error(errorFallback);
  }

  const deadline = Date.now() + timeoutMs;
  let attempt = 0;
  while (Date.now() < deadline) {
    await waitWithSignal(attempt === 0 ? 180 : 420, signal);
    attempt += 1;
    const pollRes = await fetch(
      `/api/gestao-documental?id=${encodeURIComponent(postBody.id)}`,
      { cache: 'no-store', signal },
    );
    const pollBody = (await pollRes.json()) as {
      status?: string;
      result?: T & { error?: string };
      error?: string;
    };
    if (!pollRes.ok) {
      throw new Error(pollBody?.error || errorFallback);
    }
    if (pollBody.status === 'complete' && pollBody.result !== undefined) {
      return { result: pollBody.result, connectorId };
    }
    if (pollBody.status === 'failed') {
      throw new Error(pollBody?.result?.error || pollBody?.error || errorFallback);
    }
  }

  throw new Error('Tempo limite excedido aguardando o arquivo original no Connector do cartório.');
}

interface RawReadDocumentResult {
  fileName?: string;
  extension?: string;
  size?: number;
  html?: string;
  text?: string;
  pdfDataUrl?: string;
  localUrl?: string;
  signedUrl?: string;
  signedUrlExpiresAt?: string;
  pages?: string[];
  pageCount?: number;
}

interface RawStageResult {
  signedUrl?: string;
  fallbackToChunk?: boolean;
}

/**
 * Carrega o arquivo original (PDF, .KEN/.TIF, imagem ou DOC/DOCX) somente leitura via `fiorix-connector`.
 */
export async function carregarArquivoOriginalViaConnector(
  alvo: AlvoArquivoConnector,
  opts?: {
    signal?: AbortSignal;
    forceFresh?: boolean;
    pageStart?: number;
    pageEnd?: number;
    onProgress?: (recebido: number, total: number) => void;
  },
): Promise<DocumentoOriginalCarregado> {
  const signal = opts?.signal;

  if (alvo.kind === 'unsupported') {
    throw new Error(`Formato de arquivo não suportado para visualização direta (${alvo.extension || 'sem extensão'}).`);
  }

  if (alvo.kind === 'pdf') {
    const { result, connectorId } = await executarJobDocumental<RawReadDocumentResult>(
      {
        type: 'read_document_text',
        rootId: alvo.rootId,
        relativePath: alvo.relativePath,
        ...(opts?.forceFresh ? { forceFresh: true } : {}),
      },
      {
        signal,
        timeoutMs: 60_000,
        errorFallback: 'Não foi possível localizar ou abrir este PDF no SRVFILES.',
      },
    );

    const resolvido = await resolverPdfParaNavegador(
      {
        pdfDataUrl: result.pdfDataUrl,
        localUrl: result.localUrl,
        signedUrl: result.signedUrl,
        signedUrlExpiresAt: result.signedUrlExpiresAt,
        size: result.size,
      },
      {
        connectorId,
        rootId: alvo.rootId,
        relativePath: alvo.relativePath,
        tamanhoEsperado: result.size,
        onProgress: opts?.onProgress,
        signal,
      },
    );

    if (!resolvido?.url) {
      throw new Error('O Connector não retornou conteúdo visualizável para este PDF.');
    }

    return {
      kind: 'pdf',
      fileName: result.fileName || alvo.fileName,
      size: result.size || resolvido.blob?.size || 0,
      blobUrl: resolvido.url,
      connectorId,
      rootId: alvo.rootId,
      relativePath: alvo.relativePath,
    };
  }

  if (alvo.kind === 'ken_tif') {
    const { result, connectorId } = await executarJobDocumental<RawReadDocumentResult>(
      {
        type: 'read_document_text',
        rootId: alvo.rootId,
        relativePath: alvo.relativePath,
        pageStart: opts?.pageStart ?? 1,
        pageEnd: opts?.pageEnd ?? 4,
        ...(opts?.forceFresh ? { forceFresh: true } : {}),
      },
      {
        signal,
        timeoutMs: 60_000,
        errorFallback: 'Não foi possível carregar as imagens desta folha (.KEN / .TIF) no SRVFILES.',
      },
    );

    const pages = Array.isArray(result.pages) ? result.pages : [];
    if (pages.length === 0) {
      throw new Error(
        result.text || 'Arquivo localizado, porém sem páginas decodificadas para exibição.',
      );
    }

    return {
      kind: 'ken_tif',
      fileName: result.fileName || alvo.fileName,
      size: result.size || 0,
      pages,
      pageCount: result.pageCount || pages.length,
      connectorId,
      rootId: alvo.rootId,
      relativePath: alvo.relativePath,
    };
  }

  if (alvo.kind === 'image') {
    const mimeType = mimeForImageExtension(alvo.extension);
    let connectorId = 'auto';
    let blobResult: { blob: Blob; url: string } | null = null;

    try {
      const staged = await executarJobDocumental<RawStageResult>(
        {
          type: 'stage_document_file',
          rootId: alvo.rootId,
          relativePath: alvo.relativePath,
        },
        {
          signal,
          timeoutMs: 45_000,
          errorFallback: 'Falha ao preparar imagem original.',
        },
      );
      connectorId = staged.connectorId;
      if (staged.result?.signedUrl && !staged.result?.fallbackToChunk) {
        const imgRes = await fetch(staged.result.signedUrl, {
          cache: 'no-store',
          credentials: 'omit',
          referrerPolicy: 'no-referrer',
          signal,
        });
        if (imgRes.ok) {
          const rawBlob = await imgRes.blob();
          const typedBlob =
            rawBlob.type === mimeType ? rawBlob : new Blob([rawBlob], { type: mimeType });
          opts?.onProgress?.(typedBlob.size, typedBlob.size);
          blobResult = { blob: typedBlob, url: URL.createObjectURL(typedBlob) };
        }
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') throw err;
      blobResult = null;
    }

    if (!blobResult) {
      blobResult = await baixarPdfEmBlocosViaHttps({
        connectorId,
        rootId: alvo.rootId,
        relativePath: alvo.relativePath,
        mimeType,
        onProgress: opts?.onProgress,
        signal,
      });
    }

    return {
      kind: 'image',
      fileName: alvo.fileName,
      size: blobResult.blob.size,
      blobUrl: blobResult.url,
      connectorId,
      rootId: alvo.rootId,
      relativePath: alvo.relativePath,
    };
  }

  // Documento editável (.doc / .docx / .rtf / .txt)
  const { result, connectorId } = await executarJobDocumental<RawReadDocumentResult>(
    {
      type: 'read_document_text',
      rootId: alvo.rootId,
      relativePath: alvo.relativePath,
      ...(opts?.forceFresh ? { forceFresh: true } : {}),
    },
    {
      signal,
      timeoutMs: 60_000,
      errorFallback: 'Não foi possível ler este documento no SRVFILES.',
    },
  );

  return {
    kind: 'doc',
    fileName: result.fileName || alvo.fileName,
    size: result.size || 0,
    html: result.html || '',
    text: result.text || '',
    connectorId,
    rootId: alvo.rootId,
    relativePath: alvo.relativePath,
  };
}

/**
 * Carrega lotes adicionais de fichas `.KEN`/`.TIF` em segundo plano.
 */
export async function carregarLotePaginasKenTif(params: {
  rootId: ConnectorRootId;
  relativePath: string;
  pageStart: number;
  pageEnd: number;
  signal?: AbortSignal;
}): Promise<string[]> {
  const { result } = await executarJobDocumental<RawReadDocumentResult>(
    {
      type: 'read_document_text',
      rootId: params.rootId,
      relativePath: params.relativePath,
      pageStart: params.pageStart,
      pageEnd: params.pageEnd,
    },
    {
      signal: params.signal,
      timeoutMs: 60_000,
      errorFallback: 'Falha ao carregar fichas adicionais da matrícula.',
    },
  );
  return Array.isArray(result.pages) ? result.pages : [];
}
