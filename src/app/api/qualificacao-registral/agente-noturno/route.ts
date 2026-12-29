import { NextResponse } from 'next/server';
import { z } from 'zod';
import { isSameOriginRequest } from '@/lib/documental/origin';
import {
  AGENTE_NOTURNO_TETO_DIARIO_PADRAO,
} from '@/lib/qualificacao-registral/agente-noturno-engine';
import {
  executarCicloAgenteNoturnoQualificacao,
  obterStatusAgenteNoturno,
} from '@/lib/qualificacao-registral/agente-noturno-server';
import { sanitizeNomeUsuario } from '@/lib/qualificacao-registral/dossie-server';
import {
  QualificacaoAccessError,
  requireQualificacaoAccess,
  type QualificacaoAccessContext,
} from '@/lib/qualificacao-registral/permissions';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const PAPEIS_SISTEMA_AUTORIZADOS = new Set(['MASTER', 'ADMIN']);
const PAPEIS_REGISTRAIS_AUTORIZADOS = new Set(['OFICIAL', 'OFICIAL_SUBSTITUTO']);

function canGerenciarAgenteNoturno(ctx: QualificacaoAccessContext): boolean {
  return (
    PAPEIS_SISTEMA_AUTORIZADOS.has(ctx.papelSistema) ||
    PAPEIS_REGISTRAIS_AUTORIZADOS.has(ctx.papelRegistral)
  );
}

const postSchema = z
  .object({
    maxItensPorCiclo: z.number().int().min(1).max(3).optional(),
  })
  .optional();

export async function GET() {
  try {
    const ctx = await requireQualificacaoAccess();
    if (!canGerenciarAgenteNoturno(ctx)) {
      return NextResponse.json(
        { ok: false, error: 'Acesso restrito a MASTER, ADMIN, Oficial ou Oficial Substituto.' },
        { status: 403 },
      );
    }

    const status = await obterStatusAgenteNoturno(
      ctx.tenantId,
      AGENTE_NOTURNO_TETO_DIARIO_PADRAO,
    );
    return NextResponse.json(
      { ok: true, status },
      { headers: { 'Cache-Control': 'private, no-store' } },
    );
  } catch (err) {
    if (err instanceof QualificacaoAccessError) {
      return NextResponse.json({ ok: false, error: err.message }, { status: err.status });
    }
    return NextResponse.json(
      { ok: false, error: 'Erro ao consultar status do Agente Noturno.' },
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
    if (!canGerenciarAgenteNoturno(ctx)) {
      return NextResponse.json(
        { ok: false, error: 'Acesso restrito a MASTER, ADMIN, Oficial ou Oficial Substituto.' },
        { status: 403 },
      );
    }

    const rawBody = await req.json().catch(() => undefined);
    const parsed = postSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, error: 'Parâmetros inválidos para execução do Agente Noturno.' },
        { status: 400 },
      );
    }

    const resultado = await executarCicloAgenteNoturnoQualificacao({
      tenantId: ctx.tenantId,
      modo: 'MANUAL_SOB_DEMANDA',
      acionadoPorId: ctx.user.id,
      acionadoPorNome: sanitizeNomeUsuario(ctx.user),
      limitFila: 100,
      maxItensPorCiclo: parsed.data?.maxItensPorCiclo ?? 2,
      maxTempoMs: 44_000,
      tetoDiarioLlm: AGENTE_NOTURNO_TETO_DIARIO_PADRAO,
    });

    const status = await obterStatusAgenteNoturno(
      ctx.tenantId,
      AGENTE_NOTURNO_TETO_DIARIO_PADRAO,
    );

    return NextResponse.json(
      { ok: true, resultado, status },
      { headers: { 'Cache-Control': 'private, no-store' } },
    );
  } catch (err) {
    if (err instanceof QualificacaoAccessError) {
      return NextResponse.json({ ok: false, error: err.message }, { status: err.status });
    }
    return NextResponse.json(
      { ok: false, error: 'Erro ao executar lote do Agente Noturno.' },
      { status: 500 },
    );
  }
}
