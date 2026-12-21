import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { recordAuditLog } from '@/lib/audit';
import { obterMatrizPadraoPapelRegistral } from '@/lib/cartorio-virtual/permissions-core';
import { prisma } from '@/lib/prisma';
import { sanitizeNomeUsuario } from '@/lib/qualificacao-registral/dossie-server';
import {
  PAPEIS_BLOQUEADOS_OUTORGA,
  PAPEIS_REGISTRAIS_VALIDOS,
  canGerenciarOutorgasRegistrais,
} from '@/lib/qualificacao-registral/outorgas-engine';
import { carregarOutorgasEProntidao } from '@/lib/qualificacao-registral/outorgas-server';
import {
  QualificacaoAccessError,
  canAcessarPainelOficial,
  requireQualificacaoAccess,
} from '@/lib/qualificacao-registral/permissions';
import { getRequestIp } from '@/lib/security/requestIp';

export const dynamic = 'force-dynamic';

const outorgaSchema = z.object({
  usuarioId: z.string().trim().min(1),
  papelRegistral: z.enum(PAPEIS_REGISTRAIS_VALIDOS),
  observacoes: z.string().trim().max(400).optional().nullable(),
});

export async function GET() {
  let ctx;
  try {
    ctx = await requireQualificacaoAccess('/qualificacao-registral/painel-oficial');
  } catch (err) {
    if (err instanceof QualificacaoAccessError) {
      return NextResponse.json(
        { ok: false, error: err.message },
        { status: err.status, headers: { 'Cache-Control': 'no-store' } },
      );
    }
    return NextResponse.json(
      { ok: false, error: 'Erro de autenticação ao consultar outorgas.' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  if (!canAcessarPainelOficial(ctx)) {
    return NextResponse.json(
      {
        ok: false,
        error:
          'Acesso restrito ao Oficial, Substituto, Administradores ou escreventes com outorga registral nominal.',
      },
      { status: 403, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  try {
    const data = await carregarOutorgasEProntidao(ctx.tenantId);
    return NextResponse.json(
      { ok: true, podeGerenciar: canGerenciarOutorgasRegistrais(ctx), ...data },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : 'Falha ao carregar equipe autorizada e etapas de ativação.';
    return NextResponse.json(
      { ok: false, error: msg },
      { status: 500, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}

export async function POST(req: NextRequest) {
  let ctx;
  try {
    ctx = await requireQualificacaoAccess('/qualificacao-registral/painel-oficial');
  } catch (err) {
    if (err instanceof QualificacaoAccessError) {
      return NextResponse.json(
        { ok: false, error: err.message },
        { status: err.status, headers: { 'Cache-Control': 'no-store' } },
      );
    }
    return NextResponse.json(
      { ok: false, error: 'Erro de autenticação ao atualizar outorga.' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  if (!canGerenciarOutorgasRegistrais(ctx)) {
    return NextResponse.json(
      {
        ok: false,
        error:
          'Acesso restrito ao Oficial, Substituto ou Administrador para atribuir outorgas registrais.',
      },
      { status: 403, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const rawBody: unknown = await req.json().catch(() => null);
  const parsed = outorgaSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: 'Dados inválidos para atribuição de outorga registral.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const { usuarioId, papelRegistral, observacoes } = parsed.data;

  try {
    const targetUser = await prisma.user.findFirst({
      where: { id: usuarioId, tenantId: ctx.tenantId },
      select: { id: true, name: true, email: true, role: true },
    });

    if (!targetUser) {
      return NextResponse.json(
        { ok: false, error: 'Colaborador não encontrado nesta serventia.' },
        { status: 404, headers: { 'Cache-Control': 'no-store' } },
      );
    }

    const roleUpper = String(targetUser.role || '').toUpperCase();
    if (
      PAPEIS_BLOQUEADOS_OUTORGA.has(roleUpper) &&
      papelRegistral !== 'SEM_ATRIBUICAO_REGISTRAL'
    ) {
      return NextResponse.json(
        {
          ok: false,
          error:
            'Contas com perfil RH ou VISITANTE não podem receber outorga registral ativa por política LGPD.',
        },
        { status: 400, headers: { 'Cache-Control': 'no-store' } },
      );
    }

    const anterior = await prisma.fiorixCvAutorizacao
      .findUnique({
        where: {
          tenantId_usuarioId: {
            tenantId: ctx.tenantId,
            usuarioId: targetUser.id,
          },
        },
        select: { papelRegistral: true, ativo: true },
      })
      .catch(() => null);

    const matriz = obterMatrizPadraoPapelRegistral(papelRegistral);
    const ativo = papelRegistral !== 'SEM_ATRIBUICAO_REGISTRAL';
    const targetNome = targetUser.name || targetUser.email;
    const gestorNome = sanitizeNomeUsuario(ctx.user);

    await prisma.fiorixCvAutorizacao.upsert({
      where: {
        tenantId_usuarioId: {
          tenantId: ctx.tenantId,
          usuarioId: targetUser.id,
        },
      },
      create: {
        tenantId: ctx.tenantId,
        usuarioId: targetUser.id,
        usuarioNome: targetNome,
        papelRegistral,
        ativo,
        podeConsultar: matriz.podeConsultar,
        podeConferir: matriz.podeConferir,
        podeAnotar: matriz.podeAnotar,
        podeSolicitarAtualiz: matriz.podeSolicitarAtualizacao,
        podeAprovarRevisao: matriz.podeAprovarRevisao,
        podeImprimir: matriz.podeImprimir,
        podeSolicitarAssin: matriz.podeSolicitarAssinatura,
        podeConfigurarRegras: matriz.podeConfigurarRegras,
        podeAuditarHistorico: matriz.podeAuditarHistorico,
        observacoes: observacoes || null,
        atribuidoPorId: ctx.user.id,
        atribuidoPorNome: gestorNome,
      },
      update: {
        usuarioNome: targetNome,
        papelRegistral,
        ativo,
        podeConsultar: matriz.podeConsultar,
        podeConferir: matriz.podeConferir,
        podeAnotar: matriz.podeAnotar,
        podeSolicitarAtualiz: matriz.podeSolicitarAtualizacao,
        podeAprovarRevisao: matriz.podeAprovarRevisao,
        podeImprimir: matriz.podeImprimir,
        podeSolicitarAssin: matriz.podeSolicitarAssinatura,
        podeConfigurarRegras: matriz.podeConfigurarRegras,
        podeAuditarHistorico: matriz.podeAuditarHistorico,
        observacoes: observacoes || null,
        atribuidoPorId: ctx.user.id,
        atribuidoPorNome: gestorNome,
      },
    });

    try {
      await recordAuditLog({
        modulo: 'QUALIFICACAO_REGISTRAL' as never,
        acao: 'ALTERACAO',
        registroId: targetUser.id,
        registroDescricao: `Outorga registral de ${targetNome}: ${anterior?.ativo ? anterior.papelRegistral : 'SEM_ATRIBUICAO_REGISTRAL'} → ${papelRegistral}`,
        detalhes: {
          papelAnterior: anterior?.ativo ? anterior.papelRegistral : 'SEM_ATRIBUICAO_REGISTRAL',
          papelNovo: papelRegistral,
          observacoes: observacoes || null,
        },
        userOverride: ctx.user,
        ipOrigem: getRequestIp(req),
      });
    } catch {
      // Falha secundária de log não reverte a outorga já persistida
    }

    const data = await carregarOutorgasEProntidao(ctx.tenantId);
    return NextResponse.json(
      { ok: true, podeGerenciar: true, ...data },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : 'Erro interno ao salvar outorga registral.';
    return NextResponse.json(
      { ok: false, error: msg },
      { status: 500, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
