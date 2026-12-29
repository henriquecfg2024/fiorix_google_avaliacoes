import path from 'node:path';
import { promises as fs } from 'node:fs';
import {
  consultarMatriculasProtocoloWebriReadOnly,
  consultarProtocolosPorMatriculaWebriReadOnly,
  getWebriContraditorioQueryable,
  resolverDataExpiraEfetivaWebri,
  sanitizeWebriDateOnly,
  sanitizeWebriDateTimeBrt,
  type WebriContraditorioParam,
  type WebriContraditorioQueryable,
} from './webri-contraditorio-readonly.js';
import type {
  SiplanIaAtoProcesso,
  SiplanIaDocumentoResumo,
  SiplanIaDossieCompleto,
  SiplanIaProcessoFilaItem,
} from './siplania-qualificacao-readonly.js';
import { normalizarNumeroMatriculaLv2 } from './matricula-discovery.js';

/**
 * Offset determinístico para IDs sintéticos em Modo Contingência (`WEBRI + SRVFILES`).
 * Mantém valores positivos e dentro de INT32 (`1_000_000_000 + protocolo < 2_147_483_647`).
 */
export const CONTINGENCIA_PROCESSO_ID_OFFSET = 1_000_000_000;

const SQL_HEADER = `SET NOCOUNT ON;
SET TRANSACTION ISOLATION LEVEL READ UNCOMMITTED;
SET LOCK_TIMEOUT 2000;
`;

const ALLOWED_DOC_EXTS = new Set([
  '.pdf',
  '.tif',
  '.tiff',
  '.ken',
  '.jpg',
  '.jpeg',
  '.png',
  '.docx',
  '.doc',
  '.rtf',
]);

const REGEX_HEX_HASH = /^[0-9a-f]{10,40}$/i;
const REGEX_DOC_TITULO_PRINCIPAL =
  /TRASLADO|ESCRITURA|CONTRATO|INSTRUMENTO|FORMAL|CARTA_DE_SENTENCA|MINUTA|PARTILHA|QUITAC/i;
const REGEX_DOC_AUXILIAR =
  /VALOR_VENAL|VVR|BOLETO|GUIA|ITBI|ITCMD|DADOS_CADASTRAIS|OBITO|NASCIMENTO|CASAMENTO|PROCURAC/i;

export function buildContingenciaProcessoId(protocolo: number): number {
  const n = Math.trunc(Number(protocolo));
  if (!Number.isFinite(n) || n <= 0 || n >= 1_000_000_000) {
    throw new Error('Protocolo inválido para ID sintético de contingência.');
  }
  return CONTINGENCIA_PROCESSO_ID_OFFSET + n;
}

export function extractProtocoloFromContingenciaId(
  id: number | null | undefined,
): number | null {
  if (typeof id !== 'number' || !Number.isFinite(id)) return null;
  const t = Math.trunc(id);
  if (t <= CONTINGENCIA_PROCESSO_ID_OFFSET || t >= 2_000_000_000) return null;
  return t - CONTINGENCIA_PROCESSO_ID_OFFSET;
}

function parsePositiveInt(raw: unknown, max = 99_999_999): number | null {
  if (raw === null || raw === undefined) return null;
  const digits = String(raw).replace(/\D+/g, '');
  if (!digits) return null;
  const n = Number.parseInt(digits, 10);
  return Number.isInteger(n) && n > 0 && n <= max ? n : null;
}

function limparDescricaoNatureza(
  descCompRaw: unknown,
  tipoPrenotacaoRaw: unknown,
): string {
  const descComp = String(descCompRaw ?? '').trim();
  const tipo = String(tipoPrenotacaoRaw ?? '').trim();
  if (descComp && !REGEX_HEX_HASH.test(descComp)) {
    return descComp.slice(0, 120);
  }
  if (tipo) {
    return `Prenotação WebRI · ${tipo}`;
  }
  return 'Prenotação WebRI (contingência)';
}

function mapRowToFilaItem(r: Record<string, unknown>): SiplanIaProcessoFilaItem | null {
  const protocolo = parsePositiveInt(r.protocolo);
  if (protocolo === null) return null;
  const dtRecep = sanitizeWebriDateTimeBrt(r.DtRecep);
  const dtPren = sanitizeWebriDateTimeBrt(r.DtPrenotacao);
  const dtExpiraEfetiva = resolverDataExpiraEfetivaWebri(
    sanitizeWebriDateOnly(r.DtExpiraPrn),
    sanitizeWebriDateOnly(r.DtExpiraReentrada),
  );
  const dtPrevisao = sanitizeWebriDateOnly(r.DtPrevisaoEntrega);
  const dataUltReg = sanitizeWebriDateTimeBrt(r.DataUltimoRegistro);
  const dtCancel = sanitizeWebriDateTimeBrt(r.DtCancelamento);

  return {
    id: buildContingenciaProcessoId(protocolo),
    webriIdentificador: String(r.protocoloEntidade ?? '').trim() || null,
    protocoloLocal: protocolo,
    numeroProtocoloExterno: String(protocolo),
    naturezaDescricao: limparDescricaoNatureza(r.DescricaoComplementar, r.tipoPrenotacaoDesc),
    roboStatus: 'contingencia_webri',
    roboAtualizadoEm: dtRecep ?? dtPren,
    dataBaseProtocolo: dtPren ?? dtRecep,
    dataLimiteValidade: dtPrevisao ?? dtExpiraEfetiva,
    dataLimiteTemPendencia: false,
    encerradoEm: dataUltReg ?? dtCancel ?? null,
    temResumoEscritura: false,
    matriculas: [],
  };
}

/**
 * Fila de prenotações 100% somente leitura direto do `SRVSQL\WEBRI` para Modo Contingência
 * quando o `SRVSIPLANIA` estiver offline ou em modo manual `WEBRI_ONLY`.
 */
export async function listarFilaContingenciaWebriReadOnly(
  params: {
    limit?: number;
    cursorId?: number | null;
    apenasAbertos?: boolean;
    searchProtocolo?: string | null;
  } = {},
  options?: { queryable?: WebriContraditorioQueryable; now?: Date },
): Promise<SiplanIaProcessoFilaItem[]> {
  const queryable = options?.queryable ?? (await getWebriContraditorioQueryable());
  if (!queryable) return [];

  const limit = Math.max(1, Math.min(100, Math.trunc(params.limit ?? 40)));
  const where: string[] = ['rec.PK_FlagRecepcao = 1'];
  const sqlParams: Record<string, WebriContraditorioParam> = {};

  const rawTerm = String(params.searchProtocolo ?? '').trim();
  if (rawTerm) {
    const protoNum = parsePositiveInt(rawTerm);
    if (protoNum !== null) {
      sqlParams.Proto = { type: 'int', value: protoNum };
      where.push('rec.PK_Recepcao = @Proto');
    } else {
      sqlParams.Ent = { type: 'varchar', value: rawTerm };
      where.push('LTRIM(RTRIM(ISNULL(rec.ProtocoloEntidade, \'\'))) = @Ent');
    }
  } else {
    const cursorProto = extractProtocoloFromContingenciaId(params.cursorId ?? null);
    if (cursorProto !== null) {
      sqlParams.CursorProto = { type: 'int', value: cursorProto };
      where.push('rec.PK_Recepcao < @CursorProto');
    }
    if (params.apenasAbertos !== false) {
      where.push('rec.DtCancelamento IS NULL');
      where.push("ISNULL(rec.FlagCancelamento, 'N') <> 'S'");
      where.push("ISNULL(rec.FlagCancelPedPArte, 'N') <> 'S'");
      where.push('tit.DataUltimoRegistro IS NULL');
      where.push(
        '(rec.DtExpiraPrn IS NULL OR rec.DtExpiraPrn >= CAST(GETDATE() AS date) OR (rec.DtExpiraReentrada IS NOT NULL AND rec.DtExpiraReentrada >= CAST(GETDATE() AS date)) OR ISNULL(tp.NuncaExpira, 0) = 1)',
      );
    }
  }

  const runQuery = async (extraWhere: string[]): Promise<SiplanIaProcessoFilaItem[]> => {
    const rows = await queryable.query(
      `${SQL_HEADER}
SELECT TOP (${limit})
  rec.PK_Recepcao AS protocolo,
  LTRIM(RTRIM(ISNULL(rec.ProtocoloEntidade, ''))) AS protocoloEntidade,
  rec.DtRecep,
  rec.DtPrenotacao,
  rec.DtExpiraPrn,
  rec.DtExpiraReentrada,
  rec.DataUltimaReentrada,
  rec.DtCancelamento,
  tp.TipoPrenotacao AS tipoPrenotacaoDesc,
  tit.DtPrevisaoEntrega,
  tit.DtDevolucao,
  tit.DataUltimoRegistro,
  tit.QtdAtosTotal,
  tit.DescricaoComplementar
FROM dbo.tblWRIRecepcao rec WITH (NOLOCK)
LEFT JOIN dbo.tblWRITipoPrenotacao tp WITH (NOLOCK) ON tp.PK_ID = rec.TipoPrenotacao
OUTER APPLY (
  SELECT
    MAX(CASE WHEN t.DtPrevisaoEntrega > '1901-12-31' THEN t.DtPrevisaoEntrega END) AS DtPrevisaoEntrega,
    MAX(CASE WHEN t.DtDevolucao > '1901-12-31' THEN t.DtDevolucao END) AS DtDevolucao,
    MAX(CASE WHEN t.DataUltimoRegistro > '1901-12-31' THEN t.DataUltimoRegistro END) AS DataUltimoRegistro,
    SUM(ISNULL(t.QtdAtos, 0)) AS QtdAtosTotal,
    MAX(NULLIF(LTRIM(RTRIM(ISNULL(t.DescricaoComplementarDoTitulo, ''))), '')) AS DescricaoComplementar
  FROM dbo.tblWRITitulos t WITH (NOLOCK)
  WHERE t.FK_tblWRIRecepcaoFlagRecepcao = rec.PK_FlagRecepcao
    AND t.FK_tblWRIRecepcaoRecepcao = rec.PK_Recepcao
) tit
WHERE ${extraWhere.join(' AND ')}
ORDER BY rec.PK_Recepcao DESC;`,
      sqlParams,
    );
    return rows
      .map(mapRowToFilaItem)
      .filter((item): item is SiplanIaProcessoFilaItem => item !== null);
  };

  let items = await runQuery(where);

  // Fallback de busca reversa por número de matrícula no próprio WebRI
  if (items.length === 0 && rawTerm && /^[0-9.\s]{3,9}$/.test(rawTerm)) {
    const matNum = normalizarNumeroMatriculaLv2(rawTerm);
    if (matNum !== null) {
      const protos = await consultarProtocolosPorMatriculaWebriReadOnly(matNum, { queryable });
      if (protos.length > 0) {
        const pParams: Record<string, WebriContraditorioParam> = {};
        const placeholders: string[] = [];
        protos.slice(0, 20).forEach((p, i) => {
          const key = `PM${i}`;
          pParams[key] = { type: 'int', value: p };
          placeholders.push(`@${key}`);
        });
        const rows = await queryable.query(
          `${SQL_HEADER}
SELECT TOP (${limit})
  rec.PK_Recepcao AS protocolo,
  LTRIM(RTRIM(ISNULL(rec.ProtocoloEntidade, ''))) AS protocoloEntidade,
  rec.DtRecep,
  rec.DtPrenotacao,
  rec.DtExpiraPrn,
  rec.DtExpiraReentrada,
  rec.DataUltimaReentrada,
  rec.DtCancelamento,
  tp.TipoPrenotacao AS tipoPrenotacaoDesc,
  tit.DtPrevisaoEntrega,
  tit.DtDevolucao,
  tit.DataUltimoRegistro,
  tit.QtdAtosTotal,
  tit.DescricaoComplementar
FROM dbo.tblWRIRecepcao rec WITH (NOLOCK)
LEFT JOIN dbo.tblWRITipoPrenotacao tp WITH (NOLOCK) ON tp.PK_ID = rec.TipoPrenotacao
OUTER APPLY (
  SELECT
    MAX(CASE WHEN t.DtPrevisaoEntrega > '1901-12-31' THEN t.DtPrevisaoEntrega END) AS DtPrevisaoEntrega,
    MAX(CASE WHEN t.DtDevolucao > '1901-12-31' THEN t.DtDevolucao END) AS DtDevolucao,
    MAX(CASE WHEN t.DataUltimoRegistro > '1901-12-31' THEN t.DataUltimoRegistro END) AS DataUltimoRegistro,
    SUM(ISNULL(t.QtdAtos, 0)) AS QtdAtosTotal,
    MAX(NULLIF(LTRIM(RTRIM(ISNULL(t.DescricaoComplementarDoTitulo, ''))), '')) AS DescricaoComplementar
  FROM dbo.tblWRITitulos t WITH (NOLOCK)
  WHERE t.FK_tblWRIRecepcaoFlagRecepcao = rec.PK_FlagRecepcao
    AND t.FK_tblWRIRecepcaoRecepcao = rec.PK_Recepcao
) tit
WHERE rec.PK_FlagRecepcao = 1
  AND rec.PK_Recepcao IN (${placeholders.join(', ')})
ORDER BY rec.PK_Recepcao DESC;`,
          pParams,
        );
        items = rows
          .map(mapRowToFilaItem)
          .filter((item): item is SiplanIaProcessoFilaItem => item !== null);
      }
    }
  }

  return items;
}

/**
 * Localiza os arquivos originais do protocolo diretamente no `SRVFILES`
 * (`TITULOS-VISUALIZA\<bloco8>\<protocolo>` e `TITULOS_ONLINE\<bloco8>\<protocolo>`).
 */
export async function escanearDocumentosProtocoloSrvfiles(
  rawProtocolo: number,
  activeRoots: ReadonlyArray<{ id: string; path: string }>,
): Promise<SiplanIaDocumentoResumo[]> {
  const protocolo = Math.trunc(Number(rawProtocolo));
  if (!Number.isFinite(protocolo) || protocolo <= 0 || protocolo >= 1_000_000_000) {
    return [];
  }

  const bloco8 = String(Math.floor(protocolo / 1000) * 1000).padStart(8, '0');
  const protoStr = String(protocolo);
  const targetRoots = activeRoots.filter(
    (r) => r.id === 'titulos_visualiza' || r.id === 'titulos_online',
  );

  const docs: SiplanIaDocumentoResumo[] = [];
  let syntheticDocId = protocolo * 100;

  for (const root of targetRoots) {
    const dirAbs = path.join(root.path, bloco8, protoStr);
    // Proteção anti-traversal
    const resolvedRoot = path.resolve(root.path);
    const resolvedDir = path.resolve(dirAbs);
    if (!resolvedDir.toLowerCase().startsWith(resolvedRoot.toLowerCase())) continue;

    let entries: string[] = [];
    try {
      const dirents = await fs.readdir(resolvedDir, { withFileTypes: true });
      entries = dirents
        .filter((d) => d.isFile())
        .map((d) => d.name)
        .filter((name) => ALLOWED_DOC_EXTS.has(path.extname(name).toLowerCase()))
        .sort((a, b) => a.localeCompare(b, 'pt-BR'));
    } catch {
      continue;
    }

    const canonicalBase =
      root.id === 'titulos_visualiza'
        ? `\\\\SRVFILES\\imagens\\IMAGENS\\TITULOS-VISUALIZA\\${bloco8}\\${protoStr}`
        : `\\\\SRVFILES\\imagens\\IMAGENS\\TITULOS_ONLINE\\${bloco8}\\${protoStr}`;

    for (const fileName of entries) {
      if (docs.length >= 80) break;
      syntheticDocId += 1;
      docs.push({
        id: syntheticDocId,
        recepcaoProcessosId: buildContingenciaProcessoId(protocolo),
        nomeArquivo: fileName,
        caminhoArquivo: `${canonicalBase}\\${fileName}`,
        origemArmazenamento: `srvfiles_${root.id}`,
        isTitulo: false,
        isReurb: false,
        entrada: 1,
        qtdPaginasOcr: 0,
      });
    }
  }

  if (docs.length > 0) {
    const pdfTituloReal = docs.find(
      (d) =>
        /\.pdf$/i.test(d.nomeArquivo || '') &&
        REGEX_DOC_TITULO_PRINCIPAL.test(d.nomeArquivo || '') &&
        !REGEX_DOC_AUXILIAR.test(d.nomeArquivo || ''),
    );
    const fallbackPdf = docs.find((d) => /\.pdf$/i.test(d.nomeArquivo || ''));
    const chosen = pdfTituloReal ?? fallbackPdf ?? docs[0];
    chosen.isTitulo = true;
  }

  return docs;
}

/**
 * Monta um Dossiê completo em Modo Contingência combinando `SRVSQL\WEBRI`
 * (protocolo, matrículas LV2, minutas/atos `tblWRIVersoesExtratos`) e `SRVFILES`
 * (PDFs originais), sem tocar no `SRVSIPLANIA`.
 */
export async function consultarDossieContingenciaWebriReadOnly(
  params: { recepcaoProcessoId?: number; numeroProtocolo?: string },
  activeRoots: ReadonlyArray<{ id: string; path: string }>,
  options?: { queryable?: WebriContraditorioQueryable },
): Promise<SiplanIaDossieCompleto | null> {
  const protocolo =
    parsePositiveInt(params.numeroProtocolo) ??
    extractProtocoloFromContingenciaId(params.recepcaoProcessoId ?? null);

  if (protocolo === null) return null;

  const queryable = options?.queryable ?? (await getWebriContraditorioQueryable());
  if (!queryable) return null;

  const [protoRows, matRes, atoRows, documentos] = await Promise.all([
    queryable
      .query(
        `${SQL_HEADER}
SELECT TOP (1)
  rec.PK_Recepcao AS protocolo,
  LTRIM(RTRIM(ISNULL(rec.ProtocoloEntidade, ''))) AS protocoloEntidade,
  rec.DtRecep,
  rec.DtPrenotacao,
  rec.DtExpiraPrn,
  rec.DtCancelamento,
  tp.TipoPrenotacao AS tipoPrenotacaoDesc,
  tit.DataUltimoRegistro,
  tit.DescricaoComplementar
FROM dbo.tblWRIRecepcao rec WITH (NOLOCK)
LEFT JOIN dbo.tblWRITipoPrenotacao tp WITH (NOLOCK) ON tp.PK_ID = rec.TipoPrenotacao
OUTER APPLY (
  SELECT
    MAX(CASE WHEN t.DataUltimoRegistro > '1901-12-31' THEN t.DataUltimoRegistro END) AS DataUltimoRegistro,
    MAX(NULLIF(LTRIM(RTRIM(ISNULL(t.DescricaoComplementarDoTitulo, ''))), '')) AS DescricaoComplementar
  FROM dbo.tblWRITitulos t WITH (NOLOCK)
  WHERE t.FK_tblWRIRecepcaoFlagRecepcao = rec.PK_FlagRecepcao
    AND t.FK_tblWRIRecepcaoRecepcao = rec.PK_Recepcao
) tit
WHERE rec.PK_FlagRecepcao = 1
  AND rec.PK_Recepcao = @Proto;`,
        { Proto: { type: 'int', value: protocolo } },
      )
      .catch(() => [] as Record<string, unknown>[]),
    consultarMatriculasProtocoloWebriReadOnly(protocolo, { queryable }),
    queryable
      .query(
        `${SQL_HEADER}
SELECT TOP (15)
  a.PK_Id AS atoId,
  r.PK_Num_Livro AS matricula,
  a.PK_SeqAto AS seqAto,
  NULLIF(LTRIM(RTRIM(ISNULL(a.CompleAto, ''))), '') AS compleAto,
  a.DataAto AS dataAto,
  v.Data AS dataVersao,
  LEFT(ISNULL(v.TextoPuro_NVARCHAR, ''), 30000) AS textoPuro
FROM dbo.tblWRIAtosTitulos at WITH (NOLOCK)
INNER JOIN dbo.tblWRIAtos a WITH (NOLOCK) ON a.PK_Id = at.FK_tblWRIAtos_Id
INNER JOIN dbo.tblWRIReal r WITH (NOLOCK) ON r.PK_Id = a.FK_tblWRIReal_Id
OUTER APPLY (
  SELECT TOP (1) ve.Data, ve.TextoPuro_NVARCHAR
  FROM dbo.tblWRIVersoesExtratos ve WITH (NOLOCK)
  WHERE ve.FK_tblWRIAtos_Id = a.PK_Id
  ORDER BY ve.Versao DESC, ve.PK_Id DESC
) v
WHERE at.FK_tblWRIRecepcaoFlagRecepcao = 1
  AND at.FK_tblWRIRecepcaoRecepcao = @Proto
ORDER BY r.PK_Num_Livro ASC, a.PK_SeqAto ASC, a.PK_Id ASC;`,
        { Proto: { type: 'int', value: protocolo } },
      )
      .catch(() => [] as Record<string, unknown>[]),
    escanearDocumentosProtocoloSrvfiles(protocolo, activeRoots),
  ]);

  if (protoRows.length === 0) return null;

  const baseItem = mapRowToFilaItem(protoRows[0]);
  if (!baseItem) return null;

  const matNums = Array.from(new Set([...matRes.vinculo, ...matRes.atos])).sort((a, b) => a - b);
  const atos: SiplanIaAtoProcesso[] = atoRows.map((r) => {
    const atoId = Math.trunc(Number(r.atoId) || 0);
    const seq = r.seqAto !== null && r.seqAto !== undefined ? String(r.seqAto) : null;
    const comple = String(r.compleAto ?? '').trim();
    const texto = String(r.textoPuro ?? '').trim() || null;
    return {
      id: atoId,
      processoId: baseItem.id,
      tipoAto: comple ? `${seq ?? ''}${comple}` : seq,
      livro: 'LV2',
      sequencia: seq,
      origemRegistro: 'webri_contingencia',
      sreiAtoCatalogoId: null,
      dataRegistro: sanitizeWebriDateTimeBrt(r.dataAto),
      registradoEm: sanitizeWebriDateTimeBrt(r.dataAto),
      participantes: null,
      matriculaRef: r.matricula !== null && r.matricula !== undefined ? String(r.matricula) : null,
      custas: null,
      notaRegistroTexto: null,
      ultimaVersaoTexto: texto,
      ultimaVersaoOrigem: texto ? 'webri_versao_extrato' : null,
      ultimaVersaoEm: sanitizeWebriDateTimeBrt(r.dataVersao),
    };
  });

  return {
    processo: {
      ...baseItem,
      matriculas: matNums.map(String),
      resumoEscrituraJson: null,
      verificacoesRoboJson: null,
      resumoEscrituraExtraidoEm: null,
    },
    documentos,
    matriculas: matNums.map((num, idx) => ({
      numeroMatricula: String(num),
      matriculaId: null,
      ordem: idx,
      origem: 'webri_contingencia',
      ultimoAtoSequencia: null,
      ultimoAtoNumeroTipo: null,
      totalAtos: null,
      ultimoAtoSequenciaWebri: null,
      dataConsultaWebri: new Date().toISOString(),
      titulares: [],
      indisponibilidadesAtivas: [],
      indisponibilidadesBaixadas: [],
      filiacoes: [],
    })),
    contraditorios: [],
    exameMaisRecente: null,
    pendencias: [],
    atos,
    vvrResultados: [],
    avisosDegradacao: [
      'Modo Contingência ativo (WebRI + SRVFILES): dossiê montado sem depender do SRVSIPLANIA.',
    ],
  };
}
