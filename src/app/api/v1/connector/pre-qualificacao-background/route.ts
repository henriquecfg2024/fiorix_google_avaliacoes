import { NextResponse } from 'next/server';
import { z } from 'zod';
import { authenticateConnector } from '@/lib/connectorAuth';
import {
  AGENTE_NOTURNO_USER_ID,
  AGENTE_NOTURNO_USER_NAME,
  isJanelaNoturnaQualificacaoBrt,
} from '@/lib/qualificacao-registral/agente-noturno-engine';
import { executarCicloAgenteNoturnoQualificacao } from '@/lib/qualificacao-registral/agente-noturno-server';
import { executarCicloPreQualificacaoBackground } from '@/lib/qualificacao-registral/pre-analise-server';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const reply = (value: unknown, status = 200) =>
  NextResponse.json(value, {
    status,
    headers: { 'Cache-Control': 'private, no-store' },
  });

const requestSchema = z.object({
  connectorId: z.string().min(1).max(128),
  limitFila: z.number().int().min(1).max(100).optional(),
  maxItensPorCiclo: z.number().int().min(1).max(10).optional(),
});

export async function POST(req: Request) {
  const secret = req.headers.get('authorization')?.match(/^Bearer (.+)$/)?.[1];
  if (!secret) {
    return reply({ ok: false, error: 'Não autorizado: secret ausente no header.' }, 401);
  }

  try {
    const raw = await req.text();
    if (raw.length > 64 * 1024) {
      return reply({ ok: false, error: 'Payload excede o limite de 64 KB.' }, 413);
    }

    let body: unknown;
    try {
      body = JSON.parse(raw);
    } catch {
      return reply({ ok: false, error: 'JSON inválido.' }, 400);
    }

    const parsed = requestSchema.safeParse(body);
    if (!parsed.success) {
      return reply(
        { ok: false, error: 'Requisição inválida.', details: parsed.error.issues },
        400,
      );
    }

    const auth = await authenticateConnector(parsed.data.connectorId, secret);
    if (!auth.success || !auth.connector || !auth.tenant) {
      return reply(
        { ok: false, error: `Não autorizado: ${auth.error || 'falha de autenticação'}` },
        401,
      );
    }

    if (isJanelaNoturnaQualificacaoBrt()) {
      const nocturnalResult = await executarCicloAgenteNoturnoQualificacao({
        tenantId: auth.tenant.id,
        modo: 'NOTURNO_AUTOMATICO',
        acionadoPorId: AGENTE_NOTURNO_USER_ID,
        acionadoPorNome: AGENTE_NOTURNO_USER_NAME,
        limitFila: parsed.data.limitFila ?? 100,
        maxItensPorCiclo: Math.min(parsed.data.maxItensPorCiclo ?? 2, 3),
        maxTempoMs: 42_000,
      });
      return reply(
        {
          ...nocturnalResult,
          modoAgente: 'NOTURNO_AUTOMATICO' as const,
        },
        200,
      );
    }

    const result = await executarCicloPreQualificacaoBackground({
      tenantId: auth.tenant.id,
      limitFila: parsed.data.limitFila,
      maxItensPorCiclo: parsed.data.maxItensPorCiclo,
    });

    return reply(
      {
        ...result,
        modoAgente: 'DIURNO_PRE_QUALIFICACAO' as const,
      },
      200,
    );
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : 'Falha interna ao executar ciclo de pré-qualificação.';
    return reply({ ok: false, error: msg }, 500);
  }
}
