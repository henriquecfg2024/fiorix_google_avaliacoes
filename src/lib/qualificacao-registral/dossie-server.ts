import { createHash } from 'node:crypto';
import type {
  FiorixQualificacaoAnotacao,
  FiorixQualificacaoDossie,
  FiorixQualificacaoExportacao,
} from '@prisma/client';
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

export const CONCORRENCIA_JANELA_MS = 30 * 60 * 1000;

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
