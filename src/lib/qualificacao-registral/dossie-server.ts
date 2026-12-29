import { createHash } from 'node:crypto';
import type {
  FiorixQualificacaoAnotacao,
  FiorixQualificacaoDossie,
  FiorixQualificacaoExportacao,
} from '@prisma/client';
import { prisma } from '@/lib/prisma';
import {
  normalizarChecklist,
  normalizarExigencias,
  type AnotacaoQualificacaoDTO,
  type DossieFiorixCompletoDTO,
  type DossieFiorixResumoFilaDTO,
  type ExportacaoQualificacaoDTO,
  type StatusCanonicoQualificacao,
  type TipoAnotacaoQualificacao,
} from '@/lib/qualificacao-registral/dossie-workspace';
import { normalizarNaturezaTitulo } from '@/lib/qualificacao-registral/fila-sort';

export const CONCORRENCIA_JANELA_MS = 30 * 60 * 1000;
export const CONTINGENCIA_PROCESSO_ID_OFFSET = 1_000_000_000;

export function isContingenciaProcessoId(id: number | null | undefined): boolean {
  if (typeof id !== 'number' || !Number.isFinite(id)) return false;
  const t = Math.trunc(id);
  return t > CONTINGENCIA_PROCESSO_ID_OFFSET && t < 2_000_000_000;
}

export function extractProtocoloFromContingenciaId(
  id: number | null | undefined,
): string | null {
  if (!isContingenciaProcessoId(id)) return null;
  return String(Math.trunc(id!) - CONTINGENCIA_PROCESSO_ID_OFFSET);
}

export function normalizarProtocoloChave(raw: string | number | null | undefined): string | null {
  if (raw === null || raw === undefined) return null;
  const digits = String(raw).replace(/\D+/g, '');
  if (!digits) return null;
  const n = Number.parseInt(digits, 10);
  return Number.isInteger(n) && n > 0 && n < 1_000_000_000 ? String(n) : null;
}

/**
 * Localiza o dossiê FIORIX priorizando `recepcaoProcessoId` e reconciliando automaticamente
 * por `numeroProtocolo` (chave imutável do WebRI) quando o protocolo foi aberto em Modo Contingência
 * ou quando o banco do SRVSIPLANIA foi recriado com novos IDs.
 */
export async function findOrReconcileDossieFiorix(params: {
  tenantId: string;
  recepcaoProcessoId: number;
  numeroProtocolo?: string | null;
}): Promise<FiorixQualificacaoDossie | null> {
  const byId = await prisma.fiorixQualificacaoDossie.findUnique({
    where: {
      tenantId_recepcaoProcessoId: {
        tenantId: params.tenantId,
        recepcaoProcessoId: params.recepcaoProcessoId,
      },
    },
  });
  if (byId) return byId;

  const protoChave =
    normalizarProtocoloChave(params.numeroProtocolo) ??
    extractProtocoloFromContingenciaId(params.recepcaoProcessoId);
  if (!protoChave) return null;

  const byProto = await prisma.fiorixQualificacaoDossie.findFirst({
    where: {
      tenantId: params.tenantId,
      numeroProtocolo: protoChave,
    },
    orderBy: { updatedAt: 'desc' },
  });
  if (!byProto) return null;

  // Se o dossiê foi criado em contingência e agora recebemos um ID real do SiplanIA, reconcilia automaticamente
  if (
    isContingenciaProcessoId(byProto.recepcaoProcessoId) &&
    !isContingenciaProcessoId(params.recepcaoProcessoId)
  ) {
    try {
      return await prisma.fiorixQualificacaoDossie.update({
        where: { id: byProto.id },
        data: { recepcaoProcessoId: params.recepcaoProcessoId },
      });
    } catch {
      return byProto;
    }
  }

  return byProto;
}

export function sha256Hex(content: string | Uint8Array): string {
  return createHash('sha256').update(content).digest('hex');
}

export function buildEventHash(params: {
  tenantId: string;
  dossieId: string;
  usuarioId: string;
  tipoAnotacao: string;
  texto: string;
  retificaAnotacaoId?: string | null;
  timestampIso: string;
}): string {
  return sha256Hex(
    [
      params.tenantId,
      params.dossieId,
      params.usuarioId,
      params.tipoAnotacao,
      params.retificaAnotacaoId || '',
      params.timestampIso,
      params.texto,
    ].join('|'),
  );
}

export function serializeDossieCompleto(
  row: FiorixQualificacaoDossie,
): DossieFiorixCompletoDTO {
  const matriculas = Array.isArray(row.matriculasJson)
    ? row.matriculasJson.map((m) => String(m)).filter(Boolean)
    : [];

  return {
    id: row.id,
    recepcaoProcessoId: row.recepcaoProcessoId,
    numeroProtocolo: row.numeroProtocolo,
    matriculas,
    naturezaTitulo: row.naturezaTitulo ?? null,
    dataLimiteValidade: row.dataLimiteValidade
      ? row.dataLimiteValidade.toISOString()
      : null,
    statusCanonico: row.statusCanonico as StatusCanonicoQualificacao,
    qualificadorAtualId: row.qualificadorAtualId ?? null,
    qualificadorAtualNome: row.qualificadorAtualNome ?? null,
    iniciadoEm: row.iniciadoEm.toISOString(),
    ultimaAtividadeEm: row.ultimaAtividadeEm.toISOString(),
    checklist: normalizarChecklist(row.checklistJson),
    exigencias: normalizarExigencias(row.exigenciasJson),
    notaDevolutivaTexto: row.notaDevolutivaTexto ?? null,
    notaDevolutivaHashSha256: row.notaDevolutivaHashSha256 ?? null,
    minutaTexto: row.minutaTexto ?? null,
    minutaHashSha256: row.minutaHashSha256 ?? null,
    contraditorioAoVivoConfirmado: row.contraditorioAoVivoConfirmado,
    contraditorioConfirmadoPorNome: row.contraditorioConfirmadoPorNome ?? null,
    contraditorioConfirmadoEm: row.contraditorioConfirmadoEm
      ? row.contraditorioConfirmadoEm.toISOString()
      : null,
    gateDecisao: row.gateDecisao ?? null,
    gateUsuarioId: row.gateUsuarioId ?? null,
    gateUsuarioNome: row.gateUsuarioNome ?? null,
    gatePapelRegistral: row.gatePapelRegistral ?? null,
    gateHashMinutaAprovada: row.gateHashMinutaAprovada ?? null,
    gateJustificativa: row.gateJustificativa ?? null,
    gateDecididoEm: row.gateDecididoEm ? row.gateDecididoEm.toISOString() : null,
  };
}

export function serializeDossieResumoFila(
  row: FiorixQualificacaoDossie,
): DossieFiorixResumoFilaDTO {
  const exigencias = normalizarExigencias(row.exigenciasJson);
  return {
    id: row.id,
    recepcaoProcessoId: row.recepcaoProcessoId,
    statusCanonico: row.statusCanonico as StatusCanonicoQualificacao,
    qualificadorAtualId: row.qualificadorAtualId ?? null,
    qualificadorAtualNome: row.qualificadorAtualNome ?? null,
    ultimaAtividadeEm: row.ultimaAtividadeEm.toISOString(),
    contraditorioAoVivoConfirmado: row.contraditorioAoVivoConfirmado,
    gateDecisao: row.gateDecisao ?? null,
    gateUsuarioId: row.gateUsuarioId ?? null,
    gateUsuarioNome: row.gateUsuarioNome ?? null,
    qtdExigencias: exigencias.length,
  };
}

export function serializeAnotacao(
  row: FiorixQualificacaoAnotacao,
): AnotacaoQualificacaoDTO {
  return {
    id: row.id,
    usuarioId: row.usuarioId,
    usuarioNome: row.usuarioNome,
    papelRegistral: row.papelRegistral,
    etapaDocumento: row.etapaDocumento ?? null,
    tipoAnotacao: row.tipoAnotacao as TipoAnotacaoQualificacao,
    texto: row.texto,
    referenciaPaginaOuAto: row.referenciaPaginaOuAto ?? null,
    retificaAnotacaoId: row.retificaAnotacaoId ?? null,
    hashEventoSha256: row.hashEventoSha256,
    createdAt: row.createdAt.toISOString(),
  };
}

export function serializeExportacao(
  row: FiorixQualificacaoExportacao,
): ExportacaoQualificacaoDTO {
  return {
    id: row.id,
    tipoDocumento:
      row.tipoDocumento === 'NOTA_DEVOLUTIVA' ? 'NOTA_DEVOLUTIVA' : 'MINUTA_ATO',
    formato: row.formato,
    statusNoMomento: row.statusNoMomento,
    nomeArquivo: row.nomeArquivo,
    hashSha256: row.hashSha256,
    usuarioNome: row.usuarioNome,
    createdAt: row.createdAt.toISOString(),
  };
}

export function evaluateConcorrencia(
  row: FiorixQualificacaoDossie,
  currentUserId: string,
): { outroQualificadorAtivo: boolean; avisoConcorrencia: string | null } {
  const outroId = row.qualificadorAtualId;
  if (!outroId || outroId === currentUserId) {
    return { outroQualificadorAtivo: false, avisoConcorrencia: null };
  }
  const idadeMs = Date.now() - row.ultimaAtividadeEm.getTime();
  if (idadeMs <= CONCORRENCIA_JANELA_MS) {
    const mins = Math.max(1, Math.round(idadeMs / 60_000));
    const nome = row.qualificadorAtualNome || 'Outro escrevente';
    return {
      outroQualificadorAtivo: true,
      avisoConcorrencia: `${nome} registrou atividade neste dossiê há ${mins} min. Suas anotações serão adicionadas sem sobrescrever as dele.`,
    };
  }
  return { outroQualificadorAtivo: false, avisoConcorrencia: null };
}

export function sanitizeNomeUsuario(user: {
  name?: string | null;
  email?: string | null;
  id: string;
}): string {
  const n = (user.name || '').trim();
  if (n) return n.slice(0, 140);
  const e = (user.email || '').trim();
  if (e) return e.slice(0, 140);
  return user.id;
}

/**
 * Resolve a Natureza do Título para protocolos com campo em branco no dossiê,
 * consultando em ordem de confiabilidade:
 *  1) `public.fiorix_tarefas_dados`
 *  2) `public.fiorix_metas_dados`
 *  3) `public.fiorix_bi_data`
 *  4) `fiorix_ia.ia_pre_qualificacao_fila` (`atosSugeridos[0].descricao`)
 */
export async function enriquecerNaturezasEmBrancoPorProtocolo(
  tenantId: string,
  protocolosBrutos: readonly string[],
): Promise<Map<string, string>> {
  const protoStrs = Array.from(
    new Set(
      protocolosBrutos
        .map((p) => String(p || '').replace(/\D+/g, ''))
        .filter((p) => p.length > 0),
    ),
  );
  const protoInts = protoStrs
    .map((p) => Number.parseInt(p, 10))
    .filter((n) => Number.isInteger(n) && n > 0 && n < 1_000_000_000);

  const out = new Map<string, string>();
  if (protoStrs.length === 0) return out;

  const [tarefaRows, metasRows, biRows, preQualRows] = await Promise.all([
    protoInts.length > 0
      ? prisma
          .$queryRawUnsafe<Array<{ protocolo: number; natureza: string | null }>>(
            `SELECT protocolo, natureza
             FROM public.fiorix_tarefas_dados
             WHERE tenant_id = $1 AND protocolo = ANY($2::int[]) AND natureza IS NOT NULL
             ORDER BY id_tarefa DESC`,
            tenantId,
            protoInts,
          )
          .catch(() => [])
      : Promise.resolve([]),
    protoInts.length > 0
      ? prisma
          .$queryRawUnsafe<Array<{ protocolo: number; natureza: string | null }>>(
            `SELECT protocolo, natureza
             FROM public.fiorix_metas_dados
             WHERE tenant_id = $1 AND protocolo = ANY($2::int[]) AND natureza IS NOT NULL`,
            tenantId,
            protoInts,
          )
          .catch(() => [])
      : Promise.resolve([]),
    prisma
      .$queryRawUnsafe<Array<{ protocolo: string; natureza: string | null }>>(
        `SELECT "Protocolo" AS protocolo, "Natureza" AS natureza
         FROM public.fiorix_bi_data
         WHERE tenant_id = $1 AND "Protocolo" = ANY($2::text[]) AND "Natureza" IS NOT NULL
         ORDER BY "DtAndamento" DESC NULLS LAST`,
        tenantId,
        protoStrs,
      )
      .catch(() => []),
    prisma
      .$queryRawUnsafe<Array<{ protocolo: string; natureza: string | null }>>(
        `SELECT numero_protocolo AS protocolo,
                resultado_json->'atosSugeridos'->0->>'descricao' AS natureza
         FROM fiorix_ia.ia_pre_qualificacao_fila
         WHERE tenant_id = $1 AND numero_protocolo = ANY($2::text[])`,
        tenantId,
        protoStrs,
      )
      .catch(() => []),
  ]);

  const registrar = (rows: ReadonlyArray<{ protocolo: string | number; natureza: string | null }>) => {
    for (const row of rows) {
      const key = String(row.protocolo ?? '').replace(/\D+/g, '');
      if (!key || out.has(key)) continue;
      const nat = normalizarNaturezaTitulo(row.natureza);
      if (nat) out.set(key, nat);
    }
  };

  registrar(tarefaRows);
  registrar(metasRows);
  registrar(biRows);
  registrar(preQualRows);

  return out;
}
