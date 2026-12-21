import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import type {
  QualificacaoContraditorioWebriDTO,
  QualificacaoDossieDTO,
} from '@/lib/qualificacao-registral/connector-bridge';
import { sanitizeNomeUsuario } from '@/lib/qualificacao-registral/dossie-server';
import {
  QualificacaoAccessError,
  requireQualificacaoAccess,
} from '@/lib/qualificacao-registral/permissions';
import { executarPreAnaliseAssistida } from '@/lib/qualificacao-registral/pre-analise-server';

export const dynamic = 'force-dynamic';

const preAnaliseSchema = z.object({
  dossie: z
    .object({
      processo: z
        .object({
          id: z.number().int().positive(),
        })
        .passthrough(),
      documentos: z.array(z.unknown()).optional(),
      matriculas: z.array(z.unknown()).optional(),
      contraditorios: z.array(z.unknown()).optional(),
      exameMaisRecente: z.unknown().nullable().optional(),
      pendencias: z.array(z.unknown()).optional(),
      atos: z.array(z.unknown()).optional(),
      vvrResultados: z.array(z.unknown()).optional(),
      avisosDegradacao: z.array(z.string()).optional(),
    })
    .passthrough(),
  contraditorioWebri: z.record(z.string(), z.unknown()).nullable().optional(),
});

export async function POST(req: NextRequest) {
  let ctx;
  try {
    ctx = await requireQualificacaoAccess('/qualificacao-registral');
  } catch (err) {
    if (err instanceof QualificacaoAccessError) {
      return NextResponse.json(
        { ok: false, error: err.message },
        { status: err.status, headers: { 'Cache-Control': 'no-store' } },
      );
    }
    return NextResponse.json(
      { ok: false, error: 'Erro de autenticação ao executar pré-análise.' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const rawBody: unknown = await req.json().catch(() => null);
  const parsed = preAnaliseSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: 'Dados inválidos para pré-análise Título × Matrícula.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  try {
    const analise = await executarPreAnaliseAssistida({
      tenantId: ctx.tenantId,
      usuarioId: ctx.user.id,
      usuarioNome: sanitizeNomeUsuario(ctx.user),
      dossie: parsed.data.dossie as unknown as QualificacaoDossieDTO,
      contraditorioWebri:
        (parsed.data.contraditorioWebri as unknown as QualificacaoContraditorioWebriDTO | null) ??
        null,
    });

    return NextResponse.json(
      { ok: true, analise },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : 'Falha ao executar pré-análise Título × Matrícula.';
    return NextResponse.json(
      { ok: false, error: msg },
      { status: 500, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
