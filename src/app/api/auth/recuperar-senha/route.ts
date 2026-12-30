import { NextResponse } from 'next/server';
import { z } from 'zod';
import { isSameOriginRequest } from '@/lib/documental/origin';
import {
  concluirRecuperacaoSenha,
  consultarTokenRecuperacaoSenha,
} from '@/lib/rh/ativacao-acesso-server';

export const dynamic = 'force-dynamic';

function extractClientIp(req: Request): string | null {
  const fwd = req.headers.get('x-forwarded-for');
  if (fwd) {
    const first = fwd.split(',')[0]?.trim();
    if (first) return first.slice(0, 64);
  }
  const realIp = req.headers.get('x-real-ip')?.trim();
  return realIp ? realIp.slice(0, 64) : null;
}

const resetSchema = z.object({
  token: z.string().trim().min(20).max(200),
  cpfConfirmacao: z.string().trim().max(20).optional().nullable(),
  novaSenha: z.string().min(8).max(128),
  confirmarSenha: z.string().min(8).max(128),
});

export async function GET(req: Request) {
  const url = new URL(req.url);
  const token = url.searchParams.get('token') || '';
  const result = await consultarTokenRecuperacaoSenha(token);
  if (!result.ok) {
    return NextResponse.json(result, { status: 400 });
  }
  return NextResponse.json(result);
}

export async function POST(req: Request) {
  if (!isSameOriginRequest(req)) {
    return NextResponse.json(
      { ok: false, error: 'Requisição bloqueada por validação de origem.' },
      { status: 403 },
    );
  }

  const rawBody = await req.json().catch(() => null);
  const parsed = resetSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: parsed.error.issues[0]?.message || 'Dados inválidos.' },
      { status: 400 },
    );
  }

  const ipOrigem = extractClientIp(req);
  const result = await concluirRecuperacaoSenha(
    {
      rawToken: parsed.data.token,
      cpfConfirmacao: parsed.data.cpfConfirmacao,
      novaSenha: parsed.data.novaSenha,
      confirmarSenha: parsed.data.confirmarSenha,
    },
    ipOrigem,
  );
  if (!result.ok) {
    return NextResponse.json(result, { status: result.status || 400 });
  }
  return NextResponse.json({ ok: true });
}
