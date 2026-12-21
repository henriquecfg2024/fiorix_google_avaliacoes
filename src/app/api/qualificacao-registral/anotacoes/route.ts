import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { isSameOriginRequest } from '@/lib/documental/origin';
import {
  buildEventHash,
  sanitizeNomeUsuario,
  serializeAnotacao,
} from '@/lib/qualificacao-registral/dossie-server';
import {
  QualificacaoAccessError,
  requireQualificacaoAccess,
} from '@/lib/qualificacao-registral/permissions';

export const dynamic = 'force-dynamic';

const createAnotacaoSchema = z.object({
  recepcaoProcessoId: z.number().int().positive(),
  tipoAnotacao: z.enum(['CONFERENCIA', 'DUVIDA', 'EXIGENCIA', 'PARECER', 'LIBERACAO']),
  texto: z.string().trim().min(2).max(5000),
  etapaDocumento: z.string().trim().max(120).optional(),
  referenciaPaginaOuAto: z.string().trim().max(120).optional(),
  retificaAnotacaoId: z.string().trim().max(80).optional(),
});

/**
 * Endpoint estritamente append-only (WORM).
 * Não expõe PUT/PATCH/DELETE: retificações criam novo registro referenciando o anterior.
 */
export async function POST(req: Request) {
  try {
    if (!isSameOriginRequest(req)) {
      return NextResponse.json({ ok: false, error: 'Origem inválida.' }, { status: 403 });
    }
    const ctx = await requireQualificacaoAccess();
    const rawBody = await req.json().catch(() => null);
    const parsed = createAnotacaoSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, error: 'Preencha tipo e texto válido para registrar a anotação.' },
        { status: 400 },
      );
    }

    const data = parsed.data;
    const dossie = await prisma.fiorixQualificacaoDossie.findUnique({
      where: {
        tenantId_recepcaoProcessoId: {
          tenantId: ctx.tenantId,
          recepcaoProcessoId: data.recepcaoProcessoId,
        },
      },
      select: { id: true },
    });

    if (!dossie) {
      return NextResponse.json(
        { ok: false, error: 'Inicie o dossiê antes de registrar anotações.' },
        { status: 404 },
      );
    }

    if (data.retificaAnotacaoId) {
      const ref = await prisma.fiorixQualificacaoAnotacao.findFirst({
        where: {
          id: data.retificaAnotacaoId,
          dossieId: dossie.id,
          tenantId: ctx.tenantId,
        },
        select: { id: true },
      });
      if (!ref) {
        return NextResponse.json(
          { ok: false, error: 'Anotação referenciada para retificação não encontrada.' },
          { status: 400 },
        );
      }
    }

    const userNome = sanitizeNomeUsuario(ctx.user);
    const now = new Date();
    const hashEventoSha256 = buildEventHash({
      tenantId: ctx.tenantId,
      dossieId: dossie.id,
      usuarioId: ctx.user.id,
      tipoAnotacao: data.tipoAnotacao,
      texto: data.texto,
      retificaAnotacaoId: data.retificaAnotacaoId ?? null,
      timestampIso: now.toISOString(),
    });

    const created = await prisma.$transaction(async (tx) => {
      const note = await tx.fiorixQualificacaoAnotacao.create({
        data: {
          tenantId: ctx.tenantId,
          dossieId: dossie.id,
          usuarioId: ctx.user.id,
          usuarioNome: userNome,
          papelRegistral: ctx.papelRegistral,
          etapaDocumento: data.etapaDocumento || null,
          tipoAnotacao: data.tipoAnotacao,
          texto: data.texto,
          referenciaPaginaOuAto: data.referenciaPaginaOuAto || null,
          retificaAnotacaoId: data.retificaAnotacaoId || null,
          hashEventoSha256,
        },
      });
      await tx.fiorixQualificacaoDossie.update({
        where: { id: dossie.id },
        data: { ultimaAtividadeEm: now },
      });
      return note;
    });

    return NextResponse.json({
      ok: true,
      anotacao: serializeAnotacao(created),
    });
  } catch (err) {
    if (err instanceof QualificacaoAccessError) {
      return NextResponse.json({ ok: false, error: err.message }, { status: err.status });
    }
    return NextResponse.json(
      { ok: false, error: 'Erro ao registrar anotação append-only.' },
      { status: 500 },
    );
  }
}
