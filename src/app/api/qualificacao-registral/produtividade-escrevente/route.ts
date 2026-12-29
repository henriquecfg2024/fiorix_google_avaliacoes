import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { sanitizeNomeUsuario } from '@/lib/qualificacao-registral/dossie-server';
import {
  QualificacaoAccessError,
  requireQualificacaoAccess,
} from '@/lib/qualificacao-registral/permissions';
import {
  agregarProdutividadeEscrevente,
  normalizarPeriodoProdutividade,
  resolverJanelaProdutividadeBrt,
} from '@/lib/qualificacao-registral/produtividade-escrevente-engine';

export const dynamic = 'force-dynamic';

function parseMatriculas(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((item) => String(item)).filter(Boolean);
}

/**
 * Produtividade diária/periódica estritamente pessoal do Escrevente autenticado.
 * Anti-IDOR: jamais aceita `userId` via query string — sempre filtra por `ctx.user.id` e `ctx.tenantId`.
 */
export async function GET(req: NextRequest) {
  let ctx;
  try {
    ctx = await requireQualificacaoAccess();
  } catch (err) {
    if (err instanceof QualificacaoAccessError) {
      return NextResponse.json(
        { ok: false, error: err.message },
        { status: err.status, headers: { 'Cache-Control': 'no-store' } },
      );
    }
    return NextResponse.json(
      { ok: false, error: 'Erro de autenticação ao consultar produtividade.' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  try {
    const sp = req.nextUrl.searchParams;
    const periodo = normalizarPeriodoProdutividade(sp.get('periodo'));
    const dataRef = sp.get('data');
    const janela = resolverJanelaProdutividadeBrt({ periodo, dataRef });

    const [tenant, anotacoesRows, dossiesRows, exportacoesRows] = await Promise.all([
      prisma.tenant
        .findUnique({ where: { id: ctx.tenantId }, select: { name: true } })
        .catch(() => null),
      prisma.fiorixQualificacaoAnotacao.findMany({
        where: {
          tenantId: ctx.tenantId,
          usuarioId: ctx.user.id,
          createdAt: { gte: janela.startUtc, lte: janela.endUtc },
        },
        include: {
          dossie: {
            select: {
              id: true,
              numeroProtocolo: true,
              naturezaTitulo: true,
              matriculasJson: true,
              statusCanonico: true,
            },
          },
        },
        orderBy: { createdAt: 'desc' },
        take: 1500,
      }),
      prisma.fiorixQualificacaoDossie.findMany({
        where: {
          tenantId: ctx.tenantId,
          OR: [{ qualificadorAtualId: ctx.user.id }, { gateUsuarioId: ctx.user.id }],
          ultimaAtividadeEm: { gte: janela.startUtc, lte: janela.endUtc },
        },
        select: {
          id: true,
          numeroProtocolo: true,
          naturezaTitulo: true,
          matriculasJson: true,
          statusCanonico: true,
          qualificadorAtualId: true,
          gateUsuarioId: true,
          gateDecididoEm: true,
          ultimaAtividadeEm: true,
        },
        orderBy: { ultimaAtividadeEm: 'desc' },
        take: 500,
      }),
      prisma.fiorixQualificacaoExportacao.findMany({
        where: {
          tenantId: ctx.tenantId,
          usuarioId: ctx.user.id,
          createdAt: { gte: janela.startUtc, lte: janela.endUtc },
        },
        include: {
          dossie: {
            select: {
              id: true,
              numeroProtocolo: true,
              naturezaTitulo: true,
              matriculasJson: true,
              statusCanonico: true,
            },
          },
        },
        orderBy: { createdAt: 'desc' },
        take: 500,
      }),
    ]);

    const produtividade = agregarProdutividadeEscrevente({
      escrevente: {
        id: ctx.user.id,
        nome: sanitizeNomeUsuario(ctx.user),
        papelRegistral: ctx.papelRegistral,
        papelSistema: ctx.papelSistema,
        tenantNome: tenant?.name || '7º Oficial de Registro de Imóveis de São Paulo',
      },
      janela,
      anotacoes: anotacoesRows.map((a) => ({
        dossieId: a.dossieId,
        numeroProtocolo: a.dossie.numeroProtocolo,
        naturezaTitulo: a.dossie.naturezaTitulo ?? null,
        matriculas: parseMatriculas(a.dossie.matriculasJson),
        statusCanonico: a.dossie.statusCanonico,
        tipoAnotacao: a.tipoAnotacao,
        texto: a.texto,
        createdAt: a.createdAt,
      })),
      dossies: dossiesRows.map((d) => ({
        id: d.id,
        numeroProtocolo: d.numeroProtocolo,
        naturezaTitulo: d.naturezaTitulo ?? null,
        matriculas: parseMatriculas(d.matriculasJson),
        statusCanonico: d.statusCanonico,
        qualificadorAtualId: d.qualificadorAtualId ?? null,
        gateUsuarioId: d.gateUsuarioId ?? null,
        gateDecididoEm: d.gateDecididoEm ?? null,
        ultimaAtividadeEm: d.ultimaAtividadeEm,
      })),
      exportacoes: exportacoesRows.map((e) => ({
        dossieId: e.dossieId,
        numeroProtocolo: e.dossie.numeroProtocolo,
        naturezaTitulo: e.dossie.naturezaTitulo ?? null,
        matriculas: parseMatriculas(e.dossie.matriculasJson),
        statusCanonico: e.dossie.statusCanonico,
        tipoDocumento: e.tipoDocumento,
        createdAt: e.createdAt,
      })),
    });

    return NextResponse.json(
      { ok: true, produtividade },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : 'Falha ao consolidar produtividade do escrevente.';
    return NextResponse.json(
      { ok: false, error: msg },
      { status: 500, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
