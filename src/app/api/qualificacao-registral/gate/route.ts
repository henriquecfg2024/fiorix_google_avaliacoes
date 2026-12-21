import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { isSameOriginRequest } from '@/lib/documental/origin';
import {
  buildEventHash,
  sanitizeNomeUsuario,
  serializeAnotacao,
  serializeDossieCompleto,
  serializeExportacao,
  sha256Hex,
} from '@/lib/qualificacao-registral/dossie-server';
import { normalizarChecklist } from '@/lib/qualificacao-registral/dossie-workspace';
import {
  QualificacaoAccessError,
  requireQualificacaoAccess,
} from '@/lib/qualificacao-registral/permissions';

export const dynamic = 'force-dynamic';

const gateSchema = z.object({
  recepcaoProcessoId: z.number().int().positive(),
  decisao: z.enum(['HOMOLOGADO_PARA_WEBRI', 'BLOQUEADO']),
  minutaTexto: z.string().max(200_000).optional(),
  justificativa: z.string().trim().max(2000).optional(),
  conferenciaVisualKenConfirmada: z.boolean().optional().default(false),
});

/**
 * Gate Humano Nominal (Lei nº 8.935/1994, art. 20).
 * Nunca grava no arquivo `.KEN`: apenas registra a decisão rastreável para lavratura no WebRI.
 */
export async function POST(req: Request) {
  try {
    if (!isSameOriginRequest(req)) {
      return NextResponse.json({ ok: false, error: 'Origem inválida.' }, { status: 403 });
    }
    const ctx = await requireQualificacaoAccess();
    const rawBody = await req.json().catch(() => null);
    const parsed = gateSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, error: 'Parâmetros inválidos para a aprovação.' },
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
    });

    if (!dossie) {
      return NextResponse.json(
        { ok: false, error: 'Inicie o dossiê antes de registrar a aprovação ou bloqueio.' },
        { status: 404 },
      );
    }

    const userNome = sanitizeNomeUsuario(ctx.user);
    const now = new Date();

    if (data.decisao === 'BLOQUEADO') {
      const textoEvento = data.justificativa
        ? `Dossiê bloqueado para aprovação por ${userNome}: ${data.justificativa}`
        : `Dossiê bloqueado por ${userNome}, aguardando aprovação do qualificador.`;

      const updated = await prisma.$transaction(async (tx) => {
        await tx.fiorixQualificacaoDossie.update({
          where: { id: dossie.id },
          data: {
            statusCanonico: 'BLOQUEADO_AGUARDANDO_QUALIFICADOR',
            gateDecisao: 'BLOQUEADO',
            gateUsuarioId: ctx.user.id,
            gateUsuarioNome: userNome,
            gatePapelRegistral: ctx.papelRegistral,
            gateHashMinutaAprovada: null,
            gateJustificativa: data.justificativa || null,
            gateDecididoEm: now,
            ultimaAtividadeEm: now,
          },
        });
        await tx.fiorixQualificacaoAnotacao.create({
          data: {
            tenantId: ctx.tenantId,
            dossieId: dossie.id,
            usuarioId: ctx.user.id,
            usuarioNome: userNome,
            papelRegistral: ctx.papelRegistral,
            etapaDocumento: 'Aprovação Final',
            tipoAnotacao: 'BLOQUEIO',
            texto: textoEvento,
            hashEventoSha256: buildEventHash({
              tenantId: ctx.tenantId,
              dossieId: dossie.id,
              usuarioId: ctx.user.id,
              tipoAnotacao: 'BLOQUEIO',
              texto: textoEvento,
              timestampIso: now.toISOString(),
            }),
          },
        });
        return tx.fiorixQualificacaoDossie.findUniqueOrThrow({
          where: { id: dossie.id },
          include: {
            anotacoes: { orderBy: { createdAt: 'asc' }, take: 200 },
            exportacoes: { orderBy: { createdAt: 'desc' }, take: 30 },
          },
        });
      });

      return NextResponse.json({
        ok: true,
        dossie: serializeDossieCompleto(updated),
        anotacoes: updated.anotacoes.map(serializeAnotacao),
        exportacoes: updated.exportacoes.map(serializeExportacao),
      });
    }

    // HOMOLOGADO_PARA_WEBRI — travas rígidas no servidor
    if (!ctx.canHomologarGate) {
      return NextResponse.json(
        {
          ok: false,
          error:
            'Apenas usuários com outorga registral ativa (OFICIAL, OFICIAL_SUBSTITUTO ou ESCREVENTE_AUTORIZADO) podem aprovar para o WebRI (Lei nº 8.935/1994, art. 20).',
        },
        { status: 403 },
      );
    }

    if (!data.conferenciaVisualKenConfirmada) {
      return NextResponse.json(
        {
          ok: false,
          error: 'Confirme a conferência visual na imagem .KEN antes de homologar.',
        },
        { status: 400 },
      );
    }

    if (!dossie.contraditorioAoVivoConfirmado) {
      return NextResponse.json(
        {
          ok: false,
          error:
            'Confirme o contraditório, CNIB e Constrijud ao vivo no WebRI (aba Contraditório) antes de homologar.',
        },
        { status: 409 },
      );
    }

    const checklist = normalizarChecklist(dossie.checklistJson);
    const impeditivos = checklist.filter((i) => i.status === 'IMPEDITIVO');
    if (impeditivos.length > 0) {
      return NextResponse.json(
        {
          ok: false,
          error: `Existem ${impeditivos.length} item(ns) IMPEDITIVO(s) no checklist registral. Resolva ou emita Nota Devolutiva antes de homologar.`,
        },
        { status: 409 },
      );
    }

    const minutaFinal = (data.minutaTexto ?? dossie.minutaTexto ?? '').trim();
    if (!minutaFinal) {
      return NextResponse.json(
        {
          ok: false,
          error: 'Não há texto de minuta vinculado para calcular o hash SHA-256 da homologação.',
        },
        { status: 400 },
      );
    }

    const hashMinuta = sha256Hex(minutaFinal);
    const textoEvento = `Homologado para lavratura no WebRI por ${userNome} (${ctx.papelRegistral}). SHA-256 da minuta: ${hashMinuta.slice(0, 16)}…${data.justificativa ? ` · Obs.: ${data.justificativa}` : ''}`;

    const updated = await prisma.$transaction(async (tx) => {
      await tx.fiorixQualificacaoDossie.update({
        where: { id: dossie.id },
        data: {
          statusCanonico: 'HOMOLOGADO_PARA_WEBRI',
          minutaTexto: minutaFinal,
          minutaHashSha256: hashMinuta,
          gateDecisao: 'HOMOLOGADO_PARA_WEBRI',
          gateUsuarioId: ctx.user.id,
          gateUsuarioNome: userNome,
          gatePapelRegistral: ctx.papelRegistral,
          gateHashMinutaAprovada: hashMinuta,
          gateJustificativa: data.justificativa || null,
          gateDecididoEm: now,
          ultimaAtividadeEm: now,
        },
      });
      await tx.fiorixQualificacaoAnotacao.create({
        data: {
          tenantId: ctx.tenantId,
          dossieId: dossie.id,
          usuarioId: ctx.user.id,
          usuarioNome: userNome,
          papelRegistral: ctx.papelRegistral,
          etapaDocumento: 'Aprovação Final',
          tipoAnotacao: 'LIBERACAO',
          texto: textoEvento,
          hashEventoSha256: buildEventHash({
            tenantId: ctx.tenantId,
            dossieId: dossie.id,
            usuarioId: ctx.user.id,
            tipoAnotacao: 'LIBERACAO',
            texto: textoEvento,
            timestampIso: now.toISOString(),
          }),
        },
      });
      return tx.fiorixQualificacaoDossie.findUniqueOrThrow({
        where: { id: dossie.id },
        include: {
          anotacoes: { orderBy: { createdAt: 'asc' }, take: 200 },
          exportacoes: { orderBy: { createdAt: 'desc' }, take: 30 },
        },
      });
    });

    return NextResponse.json({
      ok: true,
      dossie: serializeDossieCompleto(updated),
      anotacoes: updated.anotacoes.map(serializeAnotacao),
      exportacoes: updated.exportacoes.map(serializeExportacao),
    });
  } catch (err) {
    if (err instanceof QualificacaoAccessError) {
      return NextResponse.json({ ok: false, error: err.message }, { status: err.status });
    }
    return NextResponse.json(
      { ok: false, error: 'Erro interno ao registrar a decisão de aprovação.' },
      { status: 500 },
    );
  }
}
