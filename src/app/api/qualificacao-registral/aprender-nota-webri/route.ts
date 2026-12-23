import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { isSameOriginRequest } from '@/lib/documental/origin';
import {
  AprendizadoNotaWebriError,
  aprenderComNotaDevolutivaWebri,
  listarAprendizadosNotaWebriProtocolo,
} from '@/lib/qualificacao-registral/nota-devolutiva-webri-server';
import {
  QualificacaoAccessError,
  requireQualificacaoAccess,
} from '@/lib/qualificacao-registral/permissions';

export const dynamic = 'force-dynamic';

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

const postSchema = z.object({
  recepcaoProcessoId: z.number().int().positive().nullable().optional(),
  numeroProtocolo: z.union([
    z.string().trim().min(1).max(64),
    z.number().int().positive(),
  ]),
  naturezaTitulo: z.string().trim().max(300).nullable().optional(),
  origem: z.enum(['SRVSQL_AO_VIVO', 'COLAGEM_MANUAL']),
  webriVersaoId: z.number().int().positive().nullable().optional(),
  webriVersao: z.number().int().nonnegative().nullable().optional(),
  textoWebri: z.string().trim().min(30).max(40_000),
  textoFiorix: z.string().max(40_000).nullable().optional(),
  exigenciasFiorix: z.array(exigenciaSchema).max(50).optional(),
});

export async function GET(req: NextRequest) {
  try {
    const ctx = await requireQualificacaoAccess();
    const numeroProtocolo = req.nextUrl.searchParams.get('numeroProtocolo')?.trim() || '';
    if (!numeroProtocolo) {
      return NextResponse.json(
        { ok: false, error: 'Parâmetro numeroProtocolo obrigatório.' },
        { status: 400 },
      );
    }

    const aprendizados = await listarAprendizadosNotaWebriProtocolo(
      ctx.tenantId,
      numeroProtocolo,
    );
    return NextResponse.json(
      { ok: true, aprendizados },
      { headers: { 'Cache-Control': 'private, no-store' } },
    );
  } catch (err) {
    if (err instanceof QualificacaoAccessError) {
      return NextResponse.json({ ok: false, error: err.message }, { status: err.status });
    }
    return NextResponse.json(
      { ok: false, error: 'Erro ao consultar histórico de aprendizado com o WebRI.' },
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
    const parsed = postSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        {
          ok: false,
          error:
            'Parâmetros inválidos. Informe o texto da Nota Devolutiva do WebRI (mínimo de 30 caracteres).',
        },
        { status: 400 },
      );
    }

    const data = parsed.data;
    const aprendizado = await aprenderComNotaDevolutivaWebri({
      tenantId: ctx.tenantId,
      user: ctx.user,
      papelRegistral: ctx.papelRegistral,
      recepcaoProcessoId: data.recepcaoProcessoId ?? null,
      numeroProtocolo: data.numeroProtocolo,
      naturezaTitulo: data.naturezaTitulo ?? null,
      origem: data.origem,
      webriVersaoId: data.webriVersaoId ?? null,
      webriVersao: data.webriVersao ?? null,
      textoWebri: data.textoWebri,
      textoFiorix: data.textoFiorix ?? null,
      exigenciasFiorix: data.exigenciasFiorix,
    });

    return NextResponse.json(
      { ok: true, aprendizado },
      { headers: { 'Cache-Control': 'private, no-store' } },
    );
  } catch (err) {
    if (err instanceof QualificacaoAccessError) {
      return NextResponse.json({ ok: false, error: err.message }, { status: err.status });
    }
    if (err instanceof AprendizadoNotaWebriError) {
      return NextResponse.json({ ok: false, error: err.message }, { status: err.status });
    }
    return NextResponse.json(
      { ok: false, error: 'Erro interno ao processar aprendizado com a Nota Devolutiva do WebRI.' },
      { status: 500 },
    );
  }
}
