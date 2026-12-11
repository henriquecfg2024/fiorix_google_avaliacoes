/**
 * Fluxo de curadoria e revisão por duas pessoas do Aprenda Mais (SPEC §3.5).
 *
 * Um tema só pode ser publicado após aprovação formal de um revisor (ADMIN ou MASTER)
 * distinto do curador e do último editor, para exatamente o mesmo hash de conteúdo.
 */
import { generateHash } from '@/lib/security/hash';

export interface TemaHashPayload {
  titulo: string;
  resumo: string;
  categoria: string;
  impacto: string;
  departamentoIds: string[];
  dataEfeito: string | null;
  exigeCiencia: boolean;
  ferramentas: string[];
  destaques: string[];
  modulos: Array<{ chave: string; ordem: number; titulo: string; conteudoMd: string }>;
  faqs: Array<{
    slug: string;
    pergunta: string;
    palavrasChave: string[];
    resumoPratico: string[];
    normaIds: string[];
    exemploTipo?: string | null;
  }>;
}

export function computeTemaContentHash(payload: TemaHashPayload): string {
  const canonical = {
    titulo: payload.titulo.trim(),
    resumo: payload.resumo.trim(),
    categoria: payload.categoria,
    impacto: payload.impacto,
    departamentoIds: [...payload.departamentoIds].sort(),
    dataEfeito: payload.dataEfeito,
    exigeCiencia: payload.exigeCiencia,
    ferramentas: [...payload.ferramentas].sort(),
    destaques: payload.destaques.map((d) => d.trim()),
    modulos: [...payload.modulos]
      .sort((a, b) => a.ordem - b.ordem)
      .map((m) => ({
        chave: m.chave,
        ordem: m.ordem,
        titulo: m.titulo.trim(),
        conteudoMd: m.conteudoMd.trim(),
      })),
    faqs: [...payload.faqs]
      .sort((a, b) => a.slug.localeCompare(b.slug))
      .map((f) => ({
        slug: f.slug,
        pergunta: f.pergunta.trim(),
        palavrasChave: [...f.palavrasChave].sort(),
        resumoPratico: f.resumoPratico.map((r) => r.trim()),
        normaIds: [...f.normaIds].sort(),
        exemploTipo: f.exemploTipo ?? null,
      })),
  };

  return generateHash(canonical);
}

export function validateReviewApproval(params: {
  reviewerUserId: string;
  curadorId: string;
  ultimoEditorId?: string | null;
  status: string;
}): { ok: true } | { ok: false; reason: string } {
  if (params.status !== 'EM_REVISAO') {
    return {
      ok: false,
      reason: 'Aprovação exige que o tema esteja com status EM_REVISAO.',
    };
  }
  if (params.reviewerUserId === params.curadorId) {
    return {
      ok: false,
      reason:
        'Revisão por duas pessoas obrigatória: o curador não pode aprovar o próprio tema.',
    };
  }
  if (params.ultimoEditorId && params.reviewerUserId === params.ultimoEditorId) {
    return {
      ok: false,
      reason:
        'Revisão por duas pessoas obrigatória: o último editor não pode aprovar o tema.',
    };
  }
  return { ok: true };
}

export function canPublishTema(params: {
  status: string;
  hashConteudo: string;
  revisadoPorId?: string | null;
  revisaoHash?: string | null;
  curadorId: string;
  ultimoEditorId?: string | null;
}): { ok: true } | { ok: false; reason: string } {
  if (params.status !== 'EM_REVISAO') {
    return {
      ok: false,
      reason: 'Somente temas em EM_REVISAO com revisão aprovada podem ser publicados.',
    };
  }
  if (!params.revisadoPorId || !params.revisaoHash) {
    return {
      ok: false,
      reason: 'Publicação bloqueada: falta aprovação de revisão por segunda pessoa.',
    };
  }
  if (params.revisaoHash !== params.hashConteudo) {
    return {
      ok: false,
      reason:
        'O conteúdo foi alterado após a revisão aprovada; envie novamente para revisão.',
    };
  }
  if (
    params.revisadoPorId === params.curadorId ||
    (params.ultimoEditorId && params.revisadoPorId === params.ultimoEditorId)
  ) {
    return {
      ok: false,
      reason: 'Aprovação inválida: o revisor deve ser distinto do curador e do último editor.',
    };
  }
  return { ok: true };
}
