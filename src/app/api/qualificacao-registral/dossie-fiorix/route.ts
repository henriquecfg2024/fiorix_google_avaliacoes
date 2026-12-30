import { NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { isSameOriginRequest } from '@/lib/documental/origin';
import {
  buildEventHash,
  evaluateConcorrencia,
  findOrReconcileDossieFiorix,
  sanitizeNomeUsuario,
  serializeAnotacao,
  serializeDossieCompleto,
  serializeExportacao,
  sha256Hex,
} from '@/lib/qualificacao-registral/dossie-server';
import {
  STATUS_PERMITIDOS_DESISTENCIA,
  STATUS_PERMITIDOS_ESTORNO_CONFERIDO,
  STATUS_PERMITIDOS_ESTORNO_EXIGENCIAS,
  criarChecklistPadrao,
  normalizarChecklist,
  normalizarExigencias,
  podeDesistirConferenciaDossie,
  podeEstornarConferidoDossie,
  podeEstornarExigenciasDossie,
  type StatusCanonicoQualificacao,
} from '@/lib/qualificacao-registral/dossie-workspace';
import { mesclarChecklistSugeridoSeguro } from '@/lib/qualificacao-registral/dossie-automacao';
import {
  QualificacaoAccessError,
  requireQualificacaoAccess,
} from '@/lib/qualificacao-registral/permissions';
import { carregarPreQualificacaoSalva } from '@/lib/qualificacao-registral/pre-analise-server';

export const dynamic = 'force-dynamic';

const checklistItemSchema = z.object({
  codigo: z.string().min(1).max(80),
  status: z.enum(['OK', 'PENDENTE', 'IMPEDITIVO', 'N_A']),
  observacao: z.string().max(1000).optional().default(''),
});

const exigenciaSchema = z.object({
  id: z.string().min(1).max(64),
  fator: z.enum([
    'DISPONIBILIDADE',
    'CONTINUIDADE',
    'ESPECIALIDADE',
    'QUALIFICACAO_REPRESENTACAO',
    'FISCAL_TRIBUTARIO',
    'FORMALIDADE',
  ]),
  titulo: z.string().trim().min(1).max(220),
  descricao: z.string().trim().max(2000).optional().default(''),
  baseLegal: z.string().trim().max(300).optional().default(''),
  conferirVigencia: z.boolean().optional().default(true),
  referenciaPaginaOuAto: z.string().trim().max(120).optional(),
  statusReexame: z.enum(['PENDENTE', 'ATENDIDA', 'DISPENSADA']).optional(),
  observacaoReexame: z.string().trim().max(500).optional(),
  entradaOrigem: z.number().int().min(1).max(20).optional(),
  reexaminadaEm: z.string().trim().max(64).optional(),
});

const initSchema = z.object({
  recepcaoProcessoId: z.number().int().positive(),
  numeroProtocolo: z.string().trim().min(1).max(64),
  matriculas: z.array(z.string().trim().max(40)).max(50).optional().default([]),
  naturezaTitulo: z.string().trim().max(300).nullable().optional(),
  dataLimiteValidade: z.string().trim().max(64).nullable().optional(),
  minutaInicial: z.string().max(200_000).nullable().optional(),
});

const patchSchema = z.object({
  recepcaoProcessoId: z.number().int().positive(),
  acao: z.enum(['DESISTIR_CONFERENCIA', 'ESTORNAR_CONFERIDO', 'ESTORNAR_EXIGENCIAS']).optional(),
  motivoDesistencia: z.string().trim().max(500).optional(),
  motivoEstorno: z.string().trim().max(500).optional(),
  destinoEstorno: z.enum(['EM_QUALIFICACAO', 'AGUARDANDO_QUALIFICACAO']).optional(),
  statusCanonico: z
    .enum([
      'EM_QUALIFICACAO',
      'PENDENTE_CONFERENCIA_VISUAL',
      'BLOQUEADO_AGUARDANDO_QUALIFICADOR',
      'HOMOLOGADO_PARA_WEBRI',
      'DEVOLVIDO_NOTA',
      'CONCLUIDO_WEBRI',
    ])
    .optional(),
  checklist: z.array(checklistItemSchema).max(20).optional(),
  exigencias: z.array(exigenciaSchema).max(50).optional(),
  notaDevolutivaTexto: z.string().max(120_000).nullable().optional(),
  minutaTexto: z.string().max(200_000).nullable().optional(),
  contraditorioAoVivoConfirmado: z.boolean().optional(),
  eventoReexameTexto: z.string().trim().max(1000).optional(),
});

function parseOptionalDate(raw: string | null | undefined): Date | null {
  if (!raw) return null;
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? null : d;
}

export async function GET(req: Request) {
  try {
    const ctx = await requireQualificacaoAccess();
    const url = new URL(req.url);
    const rawId = Number(url.searchParams.get('recepcaoProcessoId'));
    const numeroProtocolo = url.searchParams.get('numeroProtocolo')?.trim() || null;
    if (!Number.isInteger(rawId) || rawId <= 0) {
      return NextResponse.json(
        { ok: false, error: 'Parâmetro recepcaoProcessoId inválido.' },
        { status: 400 },
      );
    }

    const base = await findOrReconcileDossieFiorix({
      tenantId: ctx.tenantId,
      recepcaoProcessoId: rawId,
      numeroProtocolo,
    });
    const dossie = base
      ? await prisma.fiorixQualificacaoDossie.findUnique({
          where: { id: base.id },
          include: {
            anotacoes: { orderBy: { createdAt: 'asc' }, take: 200 },
            exportacoes: { orderBy: { createdAt: 'desc' }, take: 30 },
          },
        })
      : null;

    if (!dossie) {
      return NextResponse.json({
        ok: true,
        dossie: null,
        anotacoes: [],
        exportacoes: [],
        outroQualificadorAtivo: false,
        avisoConcorrencia: null,
      });
    }

    const conc = evaluateConcorrencia(dossie, ctx.user.id);
    return NextResponse.json({
      ok: true,
      dossie: serializeDossieCompleto(dossie),
      anotacoes: dossie.anotacoes.map(serializeAnotacao),
      exportacoes: dossie.exportacoes.map(serializeExportacao),
      outroQualificadorAtivo: conc.outroQualificadorAtivo,
      avisoConcorrencia: conc.avisoConcorrencia,
    });
  } catch (err) {
    if (err instanceof QualificacaoAccessError) {
      return NextResponse.json({ ok: false, error: err.message }, { status: err.status });
    }
    return NextResponse.json(
      { ok: false, error: 'Erro ao carregar dossiê FIORIX.' },
      { status: 500 },
    );
  }
}

export async function POST(req: Request) {
  try {
    if (!isSameOriginRequest(req)) {
      return NextResponse.json({ ok: false, error: 'Origem inválida.' }, { status: 403 });
    }
    const ctx = await requireQualificacaoAccess();
    const rawBody = await req.json().catch(() => null);
    const parsed = initSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, error: 'Dados inválidos para iniciar qualificação.' },
        { status: 400 },
      );
    }

    const data = parsed.data;
    const userNome = sanitizeNomeUsuario(ctx.user);
    const now = new Date();

    const existing = await findOrReconcileDossieFiorix({
      tenantId: ctx.tenantId,
      recepcaoProcessoId: data.recepcaoProcessoId,
      numeroProtocolo: data.numeroProtocolo,
    });

    const preQualSalva = await carregarPreQualificacaoSalva({
      tenantId: ctx.tenantId,
      recepcaoProcessoId: data.recepcaoProcessoId,
    }).catch(() => null);
    const sugestoesChecklist = preQualSalva?.analise?.checklistSugerido ?? [];

    const conc = existing
      ? evaluateConcorrencia(existing, ctx.user.id)
      : { outroQualificadorAtivo: false, avisoConcorrencia: null };

    const minutaInicialClean = data.minutaInicial?.trim() || null;

    const dossie = await prisma.$transaction(async (tx) => {
      let row;
      const retomandoDaFila = existing?.statusCanonico === 'AGUARDANDO_QUALIFICACAO';
      if (existing) {
        const statusFinalizado =
          existing.statusCanonico === 'HOMOLOGADO_PARA_WEBRI' ||
          existing.statusCanonico === 'CONCLUIDO_WEBRI' ||
          existing.statusCanonico === 'DEVOLVIDO_NOTA';
        const checklistMesclado =
          !statusFinalizado && sugestoesChecklist.length > 0
            ? mesclarChecklistSugeridoSeguro(
                normalizarChecklist(existing.checklistJson),
                sugestoesChecklist,
              )
            : null;
        row = await tx.fiorixQualificacaoDossie.update({
          where: { id: existing.id },
          data: {
            ultimaAtividadeEm: now,
            ...(retomandoDaFila
              ? {
                  statusCanonico: 'EM_QUALIFICACAO',
                  qualificadorAtualId: ctx.user.id,
                  qualificadorAtualNome: userNome,
                }
              : existing.qualificadorAtualId
                ? {}
                : { qualificadorAtualId: ctx.user.id, qualificadorAtualNome: userNome }),
            ...(checklistMesclado && checklistMesclado.atualizados > 0
              ? {
                  checklistJson:
                    checklistMesclado.merged as unknown as Prisma.InputJsonValue,
                }
              : {}),
            ...(data.matriculas.length > 0 && Array.isArray(existing.matriculasJson) && existing.matriculasJson.length === 0
              ? { matriculasJson: data.matriculas }
              : {}),
            ...(!existing.naturezaTitulo && data.naturezaTitulo
              ? { naturezaTitulo: data.naturezaTitulo }
              : {}),
            ...(!existing.minutaTexto && minutaInicialClean
              ? {
                  minutaTexto: minutaInicialClean,
                  minutaHashSha256: sha256Hex(minutaInicialClean),
                }
              : {}),
          },
        });
      } else {
        const checklistInicial =
          sugestoesChecklist.length > 0
            ? mesclarChecklistSugeridoSeguro(criarChecklistPadrao(), sugestoesChecklist).merged
            : criarChecklistPadrao();
        row = await tx.fiorixQualificacaoDossie.create({
          data: {
            tenantId: ctx.tenantId,
            recepcaoProcessoId: data.recepcaoProcessoId,
            numeroProtocolo: data.numeroProtocolo,
            matriculasJson: data.matriculas,
            naturezaTitulo: data.naturezaTitulo ?? null,
            dataLimiteValidade: parseOptionalDate(data.dataLimiteValidade),
            statusCanonico: 'EM_QUALIFICACAO',
            qualificadorAtualId: ctx.user.id,
            qualificadorAtualNome: userNome,
            iniciadoEm: now,
            ultimaAtividadeEm: now,
            checklistJson: checklistInicial as unknown as Prisma.InputJsonValue,
            exigenciasJson: [] as unknown as Prisma.InputJsonValue,
            minutaTexto: minutaInicialClean,
            minutaHashSha256: minutaInicialClean ? sha256Hex(minutaInicialClean) : null,
          },
        });
      }

      const textoEvento = existing
        ? retomandoDaFila
          ? `Conferência retomada da fila para o protocolo #${data.numeroProtocolo} por ${userNome}.`
          : `Dossiê reaberto para continuidade de análise por ${userNome}.`
        : `Qualificação iniciada para o protocolo #${data.numeroProtocolo} por ${userNome}.`;

      await tx.fiorixQualificacaoAnotacao.create({
        data: {
          tenantId: ctx.tenantId,
          dossieId: row.id,
          usuarioId: ctx.user.id,
          usuarioNome: userNome,
          papelRegistral: ctx.papelRegistral,
          etapaDocumento: 'Abertura',
          tipoAnotacao: 'ABERTURA',
          texto: textoEvento,
          hashEventoSha256: buildEventHash({
            tenantId: ctx.tenantId,
            dossieId: row.id,
            usuarioId: ctx.user.id,
            tipoAnotacao: 'ABERTURA',
            texto: textoEvento,
            timestampIso: now.toISOString(),
          }),
        },
      });

      return tx.fiorixQualificacaoDossie.findUniqueOrThrow({
        where: { id: row.id },
        include: {
          anotacoes: { orderBy: { createdAt: 'asc' }, take: 200 },
          exportacoes: { orderBy: { createdAt: 'desc' }, take: 30 },
        },
      });
    });

    return NextResponse.json({
      ok: true,
      dossie: serializeDossieCompleto(dossie),
      anotacoes: dossie.anotacoes.map(serializeAnotacao),
      exportacoes: dossie.exportacoes.map(serializeExportacao),
      outroQualificadorAtivo: conc.outroQualificadorAtivo,
      avisoConcorrencia: conc.avisoConcorrencia,
    });
  } catch (err) {
    if (err instanceof QualificacaoAccessError) {
      return NextResponse.json({ ok: false, error: err.message }, { status: err.status });
    }
    return NextResponse.json(
      { ok: false, error: 'Erro ao iniciar dossiê de qualificação.' },
      { status: 500 },
    );
  }
}

export async function PATCH(req: Request) {
  try {
    if (!isSameOriginRequest(req)) {
      return NextResponse.json({ ok: false, error: 'Origem inválida.' }, { status: 403 });
    }
    const ctx = await requireQualificacaoAccess();
    const rawBody = await req.json().catch(() => null);
    const parsed = patchSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, error: 'Payload inválido para atualização do dossiê.' },
        { status: 400 },
      );
    }

    const data = parsed.data;
    if (data.statusCanonico === 'HOMOLOGADO_PARA_WEBRI') {
      return NextResponse.json(
        {
          ok: false,
          error:
            'A aprovação final exige validação pela ação de aprovação do qualificador.',
        },
        { status: 403 },
      );
    }

    const existing = await findOrReconcileDossieFiorix({
      tenantId: ctx.tenantId,
      recepcaoProcessoId: data.recepcaoProcessoId,
    });

    if (!existing) {
      return NextResponse.json(
        { ok: false, error: 'Dossiê ainda não iniciado para este protocolo.' },
        { status: 404 },
      );
    }

    const userNome = sanitizeNomeUsuario(ctx.user);
    const now = new Date();

    if (data.acao === 'DESISTIR_CONFERENCIA') {
      const check = podeDesistirConferenciaDossie({
        statusCanonico: existing.statusCanonico,
        qualificadorAtualId: existing.qualificadorAtualId,
        usuarioAtualId: ctx.user.id,
        papelSistema: ctx.papelSistema,
        papelRegistral: ctx.papelRegistral,
      });

      if (!check.permitido) {
        const statusBloqueado = !STATUS_PERMITIDOS_DESISTENCIA.includes(
          String(existing.statusCanonico || '').toUpperCase() as StatusCanonicoQualificacao,
        );
        return NextResponse.json(
          { ok: false, error: check.motivoBloqueio || 'Operação não permitida.' },
          { status: statusBloqueado ? 409 : 403 },
        );
      }

      const motivoLimpo = data.motivoDesistencia?.trim() || '';
      const partesTexto = [
        check.ehLiberacaoGerencial
          ? `Protocolo #${existing.numeroProtocolo} liberado para a fila por ${userNome} (estava atribuído a ${existing.qualificadorAtualNome || 'outro colaborador'}).`
          : `${userNome} desistiu da conferência registral do protocolo #${existing.numeroProtocolo} e devolveu-o para a fila.`,
      ];
      if (motivoLimpo) {
        partesTexto.push(`Motivo informado: ${motivoLimpo}.`);
      }
      if (existing.contraditorioAoVivoConfirmado) {
        partesTexto.push(
          'Confirmação anterior do contraditório ao vivo foi zerada para nova verificação pelo próximo colaborador.',
        );
      }
      const textoDesistencia = partesTexto.join(' ');

      const updatedDesistencia = await prisma.$transaction(async (tx) => {
        await tx.fiorixQualificacaoDossie.update({
          where: { id: existing.id },
          data: {
            statusCanonico: 'AGUARDANDO_QUALIFICACAO',
            qualificadorAtualId: null,
            qualificadorAtualNome: null,
            ultimaAtividadeEm: now,
            ...(existing.contraditorioAoVivoConfirmado
              ? {
                  contraditorioAoVivoConfirmado: false,
                  contraditorioConfirmadoPorId: null,
                  contraditorioConfirmadoPorNome: null,
                  contraditorioConfirmadoEm: null,
                }
              : {}),
          },
        });

        await tx.fiorixQualificacaoAnotacao.create({
          data: {
            tenantId: ctx.tenantId,
            dossieId: existing.id,
            usuarioId: ctx.user.id,
            usuarioNome: userNome,
            papelRegistral: ctx.papelRegistral,
            etapaDocumento: 'Desistência da Conferência',
            tipoAnotacao: 'DESISTENCIA',
            texto: textoDesistencia,
            hashEventoSha256: buildEventHash({
              tenantId: ctx.tenantId,
              dossieId: existing.id,
              usuarioId: ctx.user.id,
              tipoAnotacao: 'DESISTENCIA',
              texto: textoDesistencia,
              timestampIso: now.toISOString(),
            }),
          },
        });

        return tx.fiorixQualificacaoDossie.findUniqueOrThrow({
          where: { id: existing.id },
          include: {
            anotacoes: { orderBy: { createdAt: 'asc' }, take: 200 },
            exportacoes: { orderBy: { createdAt: 'desc' }, take: 30 },
          },
        });
      });

      return NextResponse.json({
        ok: true,
        dossie: serializeDossieCompleto(updatedDesistencia),
        anotacoes: updatedDesistencia.anotacoes.map(serializeAnotacao),
        exportacoes: updatedDesistencia.exportacoes.map(serializeExportacao),
        outroQualificadorAtivo: false,
        avisoConcorrencia: null,
      });
    }

    if (data.acao === 'ESTORNAR_CONFERIDO') {
      const check = podeEstornarConferidoDossie({
        statusCanonico: existing.statusCanonico,
        qualificadorAtualId: existing.qualificadorAtualId,
        gateUsuarioId: existing.gateUsuarioId,
        usuarioAtualId: ctx.user.id,
        papelSistema: ctx.papelSistema,
        papelRegistral: ctx.papelRegistral,
        canHomologarGate: ctx.canHomologarGate,
      });

      if (!check.permitido) {
        const statusBloqueado = !STATUS_PERMITIDOS_ESTORNO_CONFERIDO.includes(
          String(existing.statusCanonico || '').toUpperCase() as StatusCanonicoQualificacao,
        );
        return NextResponse.json(
          { ok: false, error: check.motivoBloqueio || 'Operação não permitida.' },
          { status: statusBloqueado ? 409 : 403 },
        );
      }

      const novoStatus: StatusCanonicoQualificacao =
        data.destinoEstorno === 'AGUARDANDO_QUALIFICACAO'
          ? 'AGUARDANDO_QUALIFICACAO'
          : 'EM_QUALIFICACAO';
      const motivoLimpo = data.motivoEstorno?.trim() || '';
      const statusAnterior = String(existing.statusCanonico || '').toUpperCase();
      const partesTexto = [
        `Status Conferido (${statusAnterior}) do protocolo #${existing.numeroProtocolo} estornado por ${userNome} (${ctx.papelRegistral}).`,
      ];
      if (existing.gateUsuarioNome) {
        partesTexto.push(
          `Aprovação anterior registrada por ${existing.gateUsuarioNome}${existing.gatePapelRegistral ? ` (${existing.gatePapelRegistral})` : ''}.`,
        );
      }
      if (existing.gateHashMinutaAprovada) {
        partesTexto.push(
          `Hash SHA-256 da minuta anterior: ${existing.gateHashMinutaAprovada.slice(0, 16)}….`,
        );
      }
      if (motivoLimpo) {
        partesTexto.push(`Motivo informado: ${motivoLimpo}.`);
      }
      partesTexto.push(
        novoStatus === 'AGUARDANDO_QUALIFICACAO'
          ? 'Protocolo devolvido para a fila em aberto.'
          : 'Protocolo reaberto em qualificação para nova análise.',
      );
      partesTexto.push(
        'Confirmação anterior do contraditório ao vivo foi zerada para nova verificação antes de nova homologação.',
      );
      const textoEstorno = partesTexto.join(' ');

      const updatedEstorno = await prisma.$transaction(async (tx) => {
        await tx.fiorixQualificacaoDossie.update({
          where: { id: existing.id },
          data: {
            statusCanonico: novoStatus,
            qualificadorAtualId:
              novoStatus === 'AGUARDANDO_QUALIFICACAO' ? null : ctx.user.id,
            qualificadorAtualNome:
              novoStatus === 'AGUARDANDO_QUALIFICACAO' ? null : userNome,
            gateDecisao: null,
            gateUsuarioId: null,
            gateUsuarioNome: null,
            gatePapelRegistral: null,
            gateHashMinutaAprovada: null,
            gateJustificativa: null,
            gateDecididoEm: null,
            contraditorioAoVivoConfirmado: false,
            contraditorioConfirmadoPorId: null,
            contraditorioConfirmadoPorNome: null,
            contraditorioConfirmadoEm: null,
            ultimaAtividadeEm: now,
          },
        });

        await tx.fiorixQualificacaoAnotacao.create({
          data: {
            tenantId: ctx.tenantId,
            dossieId: existing.id,
            usuarioId: ctx.user.id,
            usuarioNome: userNome,
            papelRegistral: ctx.papelRegistral,
            etapaDocumento: 'Estorno de Conferência',
            tipoAnotacao: 'ESTORNO',
            texto: textoEstorno,
            hashEventoSha256: buildEventHash({
              tenantId: ctx.tenantId,
              dossieId: existing.id,
              usuarioId: ctx.user.id,
              tipoAnotacao: 'ESTORNO',
              texto: textoEstorno,
              timestampIso: now.toISOString(),
            }),
          },
        });

        return tx.fiorixQualificacaoDossie.findUniqueOrThrow({
          where: { id: existing.id },
          include: {
            anotacoes: { orderBy: { createdAt: 'asc' }, take: 200 },
            exportacoes: { orderBy: { createdAt: 'desc' }, take: 30 },
          },
        });
      });

      return NextResponse.json({
        ok: true,
        dossie: serializeDossieCompleto(updatedEstorno),
        anotacoes: updatedEstorno.anotacoes.map(serializeAnotacao),
        exportacoes: updatedEstorno.exportacoes.map(serializeExportacao),
        outroQualificadorAtivo: false,
        avisoConcorrencia: null,
      });
    }

    if (data.acao === 'ESTORNAR_EXIGENCIAS') {
      const check = podeEstornarExigenciasDossie({
        statusCanonico: existing.statusCanonico,
        qualificadorAtualId: existing.qualificadorAtualId,
        gateUsuarioId: existing.gateUsuarioId,
        usuarioAtualId: ctx.user.id,
        papelSistema: ctx.papelSistema,
        papelRegistral: ctx.papelRegistral,
        canHomologarGate: ctx.canHomologarGate,
      });

      if (!check.permitido) {
        const statusBloqueado = !STATUS_PERMITIDOS_ESTORNO_EXIGENCIAS.includes(
          String(existing.statusCanonico || '').toUpperCase() as StatusCanonicoQualificacao,
        );
        return NextResponse.json(
          { ok: false, error: check.motivoBloqueio || 'Operação não permitida.' },
          { status: statusBloqueado ? 409 : 403 },
        );
      }

      const novoStatus: StatusCanonicoQualificacao =
        data.destinoEstorno === 'AGUARDANDO_QUALIFICACAO'
          ? 'AGUARDANDO_QUALIFICACAO'
          : 'EM_QUALIFICACAO';
      const motivoLimpo = data.motivoEstorno?.trim() || '';
      const statusAnterior = String(existing.statusCanonico || '').toUpperCase();
      const partesTexto = [
        `Status de Exigências (${statusAnterior}) do protocolo #${existing.numeroProtocolo} estornado por ${userNome} (${ctx.papelRegistral}).`,
      ];
      if (existing.gateUsuarioNome) {
        partesTexto.push(
          `Decisão anterior registrada por ${existing.gateUsuarioNome}${existing.gatePapelRegistral ? ` (${existing.gatePapelRegistral})` : ''}.`,
        );
      }
      if (motivoLimpo) {
        partesTexto.push(`Motivo informado: ${motivoLimpo}.`);
      }
      partesTexto.push(
        novoStatus === 'AGUARDANDO_QUALIFICACAO'
          ? 'Protocolo devolvido para a fila em aberto.'
          : 'Protocolo reaberto em qualificação para nova análise.',
      );
      partesTexto.push(
        'Exigências, rascunho da nota e checklist anteriores foram preservados para revisão. Confirmação do contraditório ao vivo foi zerada para nova verificação.',
      );
      const textoEstorno = partesTexto.join(' ');

      const updatedEstorno = await prisma.$transaction(async (tx) => {
        await tx.fiorixQualificacaoDossie.update({
          where: { id: existing.id },
          data: {
            statusCanonico: novoStatus,
            qualificadorAtualId:
              novoStatus === 'AGUARDANDO_QUALIFICACAO' ? null : ctx.user.id,
            qualificadorAtualNome:
              novoStatus === 'AGUARDANDO_QUALIFICACAO' ? null : userNome,
            gateDecisao: null,
            gateUsuarioId: null,
            gateUsuarioNome: null,
            gatePapelRegistral: null,
            gateHashMinutaAprovada: null,
            gateJustificativa: null,
            gateDecididoEm: null,
            contraditorioAoVivoConfirmado: false,
            contraditorioConfirmadoPorId: null,
            contraditorioConfirmadoPorNome: null,
            contraditorioConfirmadoEm: null,
            ultimaAtividadeEm: now,
          },
        });

        await tx.fiorixQualificacaoAnotacao.create({
          data: {
            tenantId: ctx.tenantId,
            dossieId: existing.id,
            usuarioId: ctx.user.id,
            usuarioNome: userNome,
            papelRegistral: ctx.papelRegistral,
            etapaDocumento: 'Estorno de Nota de Exigências',
            tipoAnotacao: 'ESTORNO',
            texto: textoEstorno,
            hashEventoSha256: buildEventHash({
              tenantId: ctx.tenantId,
              dossieId: existing.id,
              usuarioId: ctx.user.id,
              tipoAnotacao: 'ESTORNO',
              texto: textoEstorno,
              timestampIso: now.toISOString(),
            }),
          },
        });

        return tx.fiorixQualificacaoDossie.findUniqueOrThrow({
          where: { id: existing.id },
          include: {
            anotacoes: { orderBy: { createdAt: 'asc' }, take: 200 },
            exportacoes: { orderBy: { createdAt: 'desc' }, take: 30 },
          },
        });
      });

      return NextResponse.json({
        ok: true,
        dossie: serializeDossieCompleto(updatedEstorno),
        anotacoes: updatedEstorno.anotacoes.map(serializeAnotacao),
        exportacoes: updatedEstorno.exportacoes.map(serializeExportacao),
        outroQualificadorAtivo: false,
        avisoConcorrencia: null,
      });
    }

    const updateData: Prisma.FiorixQualificacaoDossieUpdateInput = {
      ultimaAtividadeEm: now,
    };

    const autoNotes: Array<{ tipo: string; etapa: string; texto: string }> = [];

    if (existing.statusCanonico === 'AGUARDANDO_QUALIFICACAO') {
      const novoStatus = data.statusCanonico ?? 'EM_QUALIFICACAO';
      updateData.statusCanonico = novoStatus;
      updateData.qualificadorAtualId = ctx.user.id;
      updateData.qualificadorAtualNome = userNome;
      autoNotes.push({
        tipo: 'CONFERENCIA',
        etapa: 'Status do Dossiê',
        texto: `Conferência reassumida por ${userNome}.`,
      });
    } else if (data.statusCanonico && data.statusCanonico !== existing.statusCanonico) {
      updateData.statusCanonico = data.statusCanonico;
      // Alterar status a partir de HOMOLOGADO_PARA_WEBRI revoga a decisão anterior
      if (existing.statusCanonico === 'HOMOLOGADO_PARA_WEBRI') {
        updateData.gateDecisao = null;
        updateData.gateHashMinutaAprovada = null;
      }
      autoNotes.push({
        tipo: data.statusCanonico === 'DEVOLVIDO_NOTA' ? 'EXIGENCIA' : 'CONFERENCIA',
        etapa: 'Status do Dossiê',
        texto: `Status atualizado de ${existing.statusCanonico} para ${data.statusCanonico}.`,
      });
    }

    if (data.checklist !== undefined) {
      const normalized = normalizarChecklist(data.checklist);
      updateData.checklistJson = normalized as unknown as Prisma.InputJsonValue;
    }

    if (data.exigencias !== undefined) {
      const normalized = normalizarExigencias(data.exigencias);
      updateData.exigenciasJson = normalized as unknown as Prisma.InputJsonValue;
    }

    if (data.notaDevolutivaTexto !== undefined) {
      const clean = data.notaDevolutivaTexto?.trim() || null;
      updateData.notaDevolutivaTexto = clean;
      updateData.notaDevolutivaHashSha256 = clean ? sha256Hex(clean) : null;
    }

    if (data.minutaTexto !== undefined) {
      const clean = data.minutaTexto?.trim() || null;
      updateData.minutaTexto = clean;
      updateData.minutaHashSha256 = clean ? sha256Hex(clean) : null;
      if (
        existing.gateHashMinutaAprovada &&
        clean &&
        sha256Hex(clean) !== existing.gateHashMinutaAprovada
      ) {
        updateData.gateDecisao = null;
        updateData.gateHashMinutaAprovada = null;
        updateData.statusCanonico = 'BLOQUEADO_AGUARDANDO_QUALIFICADOR';
        autoNotes.push({
          tipo: 'BLOQUEIO',
          etapa: 'Integridade da Minuta',
          texto: 'Minuta alterada após aprovação anterior; nova aprovação exigida automaticamente.',
        });
      }
    }

    if (
      data.contraditorioAoVivoConfirmado !== undefined &&
      data.contraditorioAoVivoConfirmado !== existing.contraditorioAoVivoConfirmado
    ) {
      updateData.contraditorioAoVivoConfirmado = data.contraditorioAoVivoConfirmado;
      if (data.contraditorioAoVivoConfirmado) {
        updateData.contraditorioConfirmadoPorId = ctx.user.id;
        updateData.contraditorioConfirmadoPorNome = userNome;
        updateData.contraditorioConfirmadoEm = now;
        autoNotes.push({
          tipo: 'CONFERENCIA',
          etapa: 'Contraditório WebRI',
          texto: `Contraditório, CNIB e Constrijud confirmados ao vivo no WebRI por ${userNome}.`,
        });
      } else {
        updateData.contraditorioConfirmadoPorId = null;
        updateData.contraditorioConfirmadoPorNome = null;
        updateData.contraditorioConfirmadoEm = null;
        autoNotes.push({
          tipo: 'BLOQUEIO',
          etapa: 'Contraditório WebRI',
          texto: `Confirmação de contraditório ao vivo desmarcada por ${userNome}.`,
        });
      }
    }

    if (data.eventoReexameTexto && data.eventoReexameTexto.trim()) {
      autoNotes.push({
        tipo: 'CONFERENCIA',
        etapa: 'Reexame (2ª Entrada)',
        texto: data.eventoReexameTexto.trim(),
      });
    }

    const updated = await prisma.$transaction(async (tx) => {
      await tx.fiorixQualificacaoDossie.update({
        where: { id: existing.id },
        data: updateData,
      });

      for (const note of autoNotes) {
        await tx.fiorixQualificacaoAnotacao.create({
          data: {
            tenantId: ctx.tenantId,
            dossieId: existing.id,
            usuarioId: ctx.user.id,
            usuarioNome: userNome,
            papelRegistral: ctx.papelRegistral,
            etapaDocumento: note.etapa,
            tipoAnotacao: note.tipo,
            texto: note.texto,
            hashEventoSha256: buildEventHash({
              tenantId: ctx.tenantId,
              dossieId: existing.id,
              usuarioId: ctx.user.id,
              tipoAnotacao: note.tipo,
              texto: note.texto,
              timestampIso: now.toISOString(),
            }),
          },
        });
      }

      return tx.fiorixQualificacaoDossie.findUniqueOrThrow({
        where: { id: existing.id },
        include: {
          anotacoes: { orderBy: { createdAt: 'asc' }, take: 200 },
          exportacoes: { orderBy: { createdAt: 'desc' }, take: 30 },
        },
      });
    });

    const conc = evaluateConcorrencia(updated, ctx.user.id);
    return NextResponse.json({
      ok: true,
      dossie: serializeDossieCompleto(updated),
      anotacoes: updated.anotacoes.map(serializeAnotacao),
      exportacoes: updated.exportacoes.map(serializeExportacao),
      outroQualificadorAtivo: conc.outroQualificadorAtivo,
      avisoConcorrencia: conc.avisoConcorrencia,
    });
  } catch (err) {
    if (err instanceof QualificacaoAccessError) {
      return NextResponse.json({ ok: false, error: err.message }, { status: err.status });
    }
    return NextResponse.json(
      { ok: false, error: 'Erro ao atualizar dossiê de qualificação.' },
      { status: 500 },
    );
  }
}
