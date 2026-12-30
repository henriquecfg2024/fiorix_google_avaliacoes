import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireRole } from '@/lib/auth-helpers';
import { isSameOriginRequest } from '@/lib/documental/origin';
import {
  isNavPermissionsFeatureEnabled,
  isRouteAllowedForUser,
} from '@/lib/nav-permissions/service';
import {
  alterarStatusAcessoColaborador,
  cancelarSolicitacaoTrocaEmail,
  corrigirEmailColaboradorPendente,
  criarColaboradorComConvite,
  decidirSolicitacaoTrocaEmail,
  enviarConvitesEmLote,
  enviarLinkRecuperacaoSenha,
  enviarOuReenviarConviteAtivacao,
  listarPainelAtivacaoAcesso,
  prepararContasLegadasParaConvite,
  solicitarTrocaEmailContaAtivada,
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

async function authorizeRhOperator() {
  const user = await requireRole('RH', 'ADMIN', 'MASTER');
  if (isNavPermissionsFeatureEnabled() && String(user.role).toUpperCase() !== 'MASTER') {
    const allowed = await isRouteAllowedForUser('/sistema/pessoas/ativacao-acesso', {
      id: user.id,
      role: String(user.role),
      tenantId: user.tenantId,
      departamento: user.departamento ?? null,
    });
    if (!allowed) {
      throw new Error('Acesso negado: Solicite habilitação ao administrador em Permissões de Menu.');
    }
  }
  return user;
}

function handleAuthError(err: unknown) {
  const msg = err instanceof Error ? err.message : 'Erro interno.';
  if (msg.includes('Não autorizado')) {
    return NextResponse.json({ ok: false, error: msg }, { status: 401 });
  }
  if (msg.includes('Acesso negado')) {
    return NextResponse.json({ ok: false, error: msg }, { status: 403 });
  }
  console.error('[api/rh/ativacao-acesso]', err);
  return NextResponse.json(
    { ok: false, error: 'Erro interno ao processar ativação de acesso.' },
    { status: 500 },
  );
}

const postSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('criar_colaborador_convite'),
    nome: z.string().trim().min(3).max(160),
    email: z.string().trim().min(3).max(254),
    cpf: z.string().trim().max(20).optional().nullable(),
    departamento: z.string().trim().max(120).optional().nullable(),
    cargo: z.string().trim().max(120).optional().nullable(),
    role: z.string().trim().max(32).optional().nullable(),
  }),
  z.object({
    action: z.literal('reenviar_convite'),
    userId: z.string().trim().min(1).max(120),
  }),
  z.object({
    action: z.literal('corrigir_email_pendente'),
    userId: z.string().trim().min(1).max(120),
    novoEmail: z.string().trim().min(3).max(254),
    confirmacaoEmail: z.string().trim().min(3).max(254),
    motivo: z.string().trim().max(500).optional().nullable(),
    enviarConvite: z.boolean().optional(),
  }),
  z.object({
    action: z.literal('solicitar_troca_email_ativa'),
    userId: z.string().trim().min(1).max(120),
    novoEmail: z.string().trim().min(3).max(254),
    confirmacaoEmail: z.string().trim().min(3).max(254),
    cpfConfirmacao: z.string().trim().max(20).optional().nullable(),
    motivo: z.string().trim().min(10).max(500),
    senhaOperador: z.string().max(128).optional(),
  }),
  z.object({
    action: z.literal('decidir_troca_email'),
    requestId: z.string().trim().min(1).max(120),
    decisao: z.enum(['APROVAR', 'REJEITAR']),
    senhaAprovador: z.string().max(128).optional(),
    motivoRejeicao: z.string().trim().max(500).optional().nullable(),
  }),
  z.object({
    action: z.literal('cancelar_solicitacao'),
    requestId: z.string().trim().min(1).max(120),
  }),
  z.object({
    action: z.literal('enviar_convites_lote'),
    userIds: z.array(z.string().trim().min(1).max(120)).min(1).max(25),
  }),
  z.object({
    action: z.literal('enviar_recuperacao_senha'),
    userId: z.string().trim().min(1).max(120),
    motivo: z.string().trim().min(10).max(500),
  }),
  z.object({
    action: z.literal('alterar_status_acesso'),
    userId: z.string().trim().min(1).max(120),
    acao: z.enum(['SUSPENDER', 'REVOGAR', 'RESTABELECER']),
    motivo: z.string().trim().min(10).max(500),
    autorizacaoRef: z.string().trim().max(200).optional().nullable(),
  }),
  z.object({
    action: z.literal('preparar_contas_legadas_convite'),
    senhaOperador: z.string().min(1).max(128),
    userIds: z.array(z.string().trim().min(1).max(120)).max(250).optional(),
  }),
]);

export async function GET() {
  try {
    const user = await authorizeRhOperator();
    const painel = await listarPainelAtivacaoAcesso(user);
    return NextResponse.json({ ok: true, painel });
  } catch (err) {
    return handleAuthError(err);
  }
}

export async function POST(req: Request) {
  if (!isSameOriginRequest(req)) {
    return NextResponse.json(
      { ok: false, error: 'Requisição bloqueada por validação de origem.' },
      { status: 403 },
    );
  }

  try {
    const user = await authorizeRhOperator();
    const ipOrigem = extractClientIp(req);
    const rawBody = await req.json().catch(() => null);
    const parsed = postSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, error: parsed.error.issues[0]?.message || 'Dados inválidos.' },
        { status: 400 },
      );
    }

    const data = parsed.data;
    if (data.action === 'criar_colaborador_convite') {
      const res = await criarColaboradorComConvite(user, data, ipOrigem);
      if (!res.ok) return NextResponse.json(res, { status: 400 });
      return NextResponse.json(res);
    }
    if (data.action === 'reenviar_convite') {
      const res = await enviarOuReenviarConviteAtivacao(user, data.userId, ipOrigem);
      if (!res.ok) return NextResponse.json(res, { status: res.status || 400 });
      return NextResponse.json(res);
    }
    if (data.action === 'corrigir_email_pendente') {
      const res = await corrigirEmailColaboradorPendente(user, data, ipOrigem);
      if (!res.ok) return NextResponse.json(res, { status: res.status || 400 });
      return NextResponse.json(res);
    }
    if (data.action === 'solicitar_troca_email_ativa') {
      const res = await solicitarTrocaEmailContaAtivada(user, data, ipOrigem);
      if (!res.ok) return NextResponse.json(res, { status: res.status || 400 });
      return NextResponse.json(res);
    }
    if (data.action === 'decidir_troca_email') {
      const res = await decidirSolicitacaoTrocaEmail(user, data, ipOrigem);
      if (!res.ok) return NextResponse.json(res, { status: res.status || 400 });
      return NextResponse.json(res);
    }
    if (data.action === 'cancelar_solicitacao') {
      const res = await cancelarSolicitacaoTrocaEmail(user, data.requestId, ipOrigem);
      if (!res.ok) return NextResponse.json(res, { status: res.status || 400 });
      return NextResponse.json(res);
    }
    if (data.action === 'enviar_convites_lote') {
      const res = await enviarConvitesEmLote(user, data.userIds, ipOrigem);
      if (!res.ok) return NextResponse.json(res, { status: res.status || 400 });
      return NextResponse.json(res);
    }
    if (data.action === 'enviar_recuperacao_senha') {
      const res = await enviarLinkRecuperacaoSenha(user, data, ipOrigem);
      if (!res.ok) return NextResponse.json(res, { status: res.status || 400 });
      return NextResponse.json(res);
    }
    if (data.action === 'alterar_status_acesso') {
      const res = await alterarStatusAcessoColaborador(user, data, ipOrigem);
      if (!res.ok) return NextResponse.json(res, { status: res.status || 400 });
      return NextResponse.json(res);
    }
    if (data.action === 'preparar_contas_legadas_convite') {
      const res = await prepararContasLegadasParaConvite(user, data, ipOrigem);
      if (!res.ok) return NextResponse.json(res, { status: res.status || 400 });
      return NextResponse.json(res);
    }

    return NextResponse.json({ ok: false, error: 'Ação não suportada.' }, { status: 400 });
  } catch (err) {
    return handleAuthError(err);
  }
}
