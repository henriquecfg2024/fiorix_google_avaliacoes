import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { prisma } from '@/lib/prisma';
import { allPublicTablesExist } from '@/lib/db/ddl-guard';
import { recordAuditLog } from '@/lib/audit';
import {
  invalidateUserMetaCache,
  revokeAllUserSessions,
  type AuthenticatedUser,
} from '@/lib/auth-helpers';
import { formatCPF, isValidCPF } from '@/lib/cpf-validator';
import {
  checkLoginLockout,
  clearLoginAttempts,
  recordFailedLogin,
} from '@/lib/security/login-lockout';
import {
  EMAIL_CHANGE_TTL_HOURS,
  INVITE_TTL_HOURS,
  MASTER_PROTECTED_EMAIL,
  MAX_BATCH_INVITE_SIZE,
  MIN_MOTIVO_GESTAO_ACESSO_LENGTH,
  MIN_MOTIVO_TROCA_ATIVA_LENGTH,
  PASSWORD_RESET_TTL_HOURS,
  PAPEIS_APROVADOR_TROCA_EMAIL,
  PAPEIS_OPERADOR_ATIVACAO,
  PAPEIS_PERMITIDOS_ALVO_RH,
  avaliarElegibilidadePreparacaoContaLegada,
  avaliarPermissaoAlterarStatusAcesso,
  avaliarPermissaoAprovarTrocaEmail,
  avaliarPermissaoEnviarConviteAtivacao,
  avaliarPermissaoGestaoEmailColaborador,
  avaliarPermissaoRecuperacaoSenha,
  avaliarRateLimitRecuperacaoSenha,
  avaliarRateLimitReenvio,
  classificarEstadoAtivacaoConta,
  compararCpfCadastrado,
  mascararCpfSeguro,
  mascararEmailSeguro,
  normalizarDigitosCpf,
  normalizarEmailSeguro,
  resolverSituacaoExibicaoAcesso,
  sanitizarErroEntregaEmail,
  validarFormatoEmail,
  validarSenhaAtivacao,
  type AcaoStatusAcesso,
  type EmailChangeStatus,
  type EstadoAtivacaoConta,
  type InviteStatus,
  type ModoGestaoEmail,
  type SituacaoExibicaoAcesso,
} from './ativacao-acesso-engine';
import {
  enviarEmailAlertaSegurancaTrocaEmail,
  enviarEmailAvisoStatusAcesso,
  enviarEmailConfirmacaoTrocaEmail,
  enviarEmailConviteAtivacao,
  enviarEmailRecuperacaoSenha,
} from './ativacao-acesso-email';

const EMAIL_INDISPONIVEL_MSG =
  'Este endereço de e-mail não está disponível para cadastro. Informe outro endereço.';

let tablesEnsured = false;

function sha256Hex(raw: string): string {
  return crypto.createHash('sha256').update(raw, 'utf8').digest('hex');
}

function generateSecureToken(): { rawToken: string; tokenHash: string } {
  const rawToken = crypto.randomBytes(32).toString('base64url');
  return { rawToken, tokenHash: sha256Hex(rawToken) };
}

function toIso(raw: Date | string | null | undefined): string | null {
  if (!raw) return null;
  const d = raw instanceof Date ? raw : new Date(String(raw));
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

export async function ensureAtivacaoAcessoTables(): Promise<void> {
  if (tablesEnsured) return;
  const isTestEnv = Boolean(process.env.VITEST || process.env.NODE_ENV === 'test');
  if (isTestEnv) return;

  const tablesOk = await allPublicTablesExist([
    'fiorix_user_invites',
    'fiorix_email_change_requests',
    'fiorix_password_reset_tokens',
    'fiorix_user_access_stats',
  ]);
  const colRows = tablesOk
    ? await prisma
        .$queryRawUnsafe<Array<{ column_name: string }>>(
          `SELECT column_name
           FROM information_schema.columns
           WHERE table_schema = 'public'
             AND table_name = 'fiorix_user_invites'
             AND column_name = 'delivery_status'
           LIMIT 1`,
        )
        .catch(() => [])
    : [];

  if (tablesOk && colRows.length > 0) {
    tablesEnsured = true;
    return;
  }

  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS public.fiorix_user_invites (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      email TEXT NOT NULL,
      token_hash TEXT NOT NULL UNIQUE,
      status TEXT NOT NULL DEFAULT 'PENDING',
      expires_at TIMESTAMPTZ NOT NULL,
      created_by_id TEXT NOT NULL,
      created_by_name TEXT NOT NULL,
      revoked_at TIMESTAMPTZ NULL,
      revoked_by_id TEXT NULL,
      revoked_reason TEXT NULL,
      accepted_at TIMESTAMPTZ NULL,
      delivery_status TEXT NULL,
      delivery_error TEXT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);
  await prisma.$executeRawUnsafe(`
    ALTER TABLE public.fiorix_user_invites
      ADD COLUMN IF NOT EXISTS delivery_status TEXT NULL,
      ADD COLUMN IF NOT EXISTS delivery_error TEXT NULL;
  `);
  await prisma.$executeRawUnsafe(`
    CREATE INDEX IF NOT EXISTS idx_fiorix_user_invites_tenant_user
      ON public.fiorix_user_invites (tenant_id, user_id, created_at DESC);
  `);
  await prisma.$executeRawUnsafe(`
    CREATE INDEX IF NOT EXISTS idx_fiorix_user_invites_user_status
      ON public.fiorix_user_invites (user_id, status);
  `);

  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS public.fiorix_email_change_requests (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      old_email TEXT NOT NULL,
      new_email TEXT NOT NULL,
      motivo TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'PENDING_APPROVAL',
      token_hash TEXT NULL UNIQUE,
      expires_at TIMESTAMPTZ NULL,
      requested_by_id TEXT NOT NULL,
      requested_by_name TEXT NOT NULL,
      approved_by_id TEXT NULL,
      approved_by_name TEXT NULL,
      approved_at TIMESTAMPTZ NULL,
      confirmed_at TIMESTAMPTZ NULL,
      rejected_by_id TEXT NULL,
      rejected_reason TEXT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);
  await prisma.$executeRawUnsafe(`
    CREATE INDEX IF NOT EXISTS idx_fiorix_email_change_tenant_status
      ON public.fiorix_email_change_requests (tenant_id, status, created_at DESC);
  `);

  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS public.fiorix_password_reset_tokens (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      email TEXT NOT NULL,
      token_hash TEXT NOT NULL UNIQUE,
      status TEXT NOT NULL DEFAULT 'PENDING',
      expires_at TIMESTAMPTZ NOT NULL,
      requested_by_id TEXT NOT NULL,
      requested_by_name TEXT NOT NULL,
      motivo TEXT NOT NULL,
      delivery_status TEXT NULL,
      delivery_error TEXT NULL,
      used_at TIMESTAMPTZ NULL,
      revoked_at TIMESTAMPTZ NULL,
      revoked_reason TEXT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);
  await prisma.$executeRawUnsafe(`
    CREATE INDEX IF NOT EXISTS idx_fiorix_password_reset_tenant_user
      ON public.fiorix_password_reset_tokens (tenant_id, user_id, created_at DESC);
  `);

  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS public.fiorix_user_access_stats (
      user_id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL,
      first_login_at TIMESTAMPTZ NULL,
      last_login_at TIMESTAMPTZ NULL,
      login_count INT NOT NULL DEFAULT 0,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);
  await prisma.$executeRawUnsafe(`
    CREATE INDEX IF NOT EXISTS idx_fiorix_user_access_stats_tenant
      ON public.fiorix_user_access_stats (tenant_id);
  `);

  // RLS estrito SEM FORCE (Prisma conecta como owner postgres)
  await prisma.$executeRawUnsafe(`
    DO $$
    DECLARE
      v_tbl TEXT;
      v_pol TEXT;
    BEGIN
      FOREACH v_tbl IN ARRAY ARRAY[
        'fiorix_user_invites',
        'fiorix_email_change_requests',
        'fiorix_password_reset_tokens',
        'fiorix_user_access_stats'
      ] LOOP
        EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', v_tbl);
        EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC, anon, authenticated;', v_tbl);
        v_pol := 'rls_' || v_tbl || '_deny_external';
        IF NOT EXISTS (
          SELECT 1 FROM pg_policies
          WHERE schemaname = 'public' AND tablename = v_tbl AND policyname = v_pol
        ) THEN
          EXECUTE format(
            'CREATE POLICY %I ON public.%I FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);',
            v_pol,
            v_tbl
          );
        END IF;
      END LOOP;
    END;
    $$;
  `);

  tablesEnsured = true;
}

async function persistInviteDeliveryStatus(
  inviteId: string,
  success: boolean,
  errorMessage: string | null | undefined,
): Promise<void> {
  const safeErr = success ? null : sanitizarErroEntregaEmail(errorMessage);
  await prisma
    .$executeRawUnsafe(
      `UPDATE public.fiorix_user_invites
       SET delivery_status = $2, delivery_error = $3
       WHERE id = $1`,
      inviteId,
      success ? 'SENT' : 'FAILED',
      safeErr,
    )
    .catch(() => undefined);
}

async function checkPasswordResetRateLimit(tenantId: string, userId: string): Promise<{
  permitido: boolean;
  motivo: string | null;
}> {
  const rows = await prisma.$queryRawUnsafe<
    Array<{ ultimo_envio: Date | string | null; qtd_24h: number }>
  >(
    `SELECT
       MAX(created_at) AS ultimo_envio,
       COUNT(*) FILTER (WHERE created_at >= NOW() - INTERVAL '24 hours')::int AS qtd_24h
     FROM public.fiorix_password_reset_tokens
     WHERE tenant_id = $1 AND user_id = $2`,
    tenantId,
    userId,
  );
  const res = avaliarRateLimitRecuperacaoSenha({
    ultimoEnvioEm: rows[0]?.ultimo_envio ?? null,
    enviosUltimas24h: Number(rows[0]?.qtd_24h || 0),
  });
  return { permitido: res.permitido, motivo: res.motivo };
}

async function getTenantName(tenantId: string): Promise<string> {
  try {
    const t = await prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { name: true },
    });
    return t?.name?.trim() || 'Serventia FIORIX';
  } catch {
    return 'Serventia FIORIX';
  }
}

interface TargetUserRow {
  id: string;
  name: string | null;
  email: string;
  role: string;
  tenantId: string;
  cpf: string | null;
  departamento: string | null;
  cargo: string | null;
  status: string | null;
  passwordHash: string;
}

async function findTargetUser(userId: string): Promise<TargetUserRow | null> {
  const rows = await prisma.$queryRawUnsafe<TargetUserRow[]>(
    `SELECT
       id,
       name,
       email,
       role::text AS role,
       "tenantId",
       cpf,
       departamento,
       cargo,
       COALESCE(status, 'ativo') AS status,
       "passwordHash"
     FROM public."User"
     WHERE id = $1
     LIMIT 1`,
    userId,
  );
  return rows[0] ?? null;
}

async function carregarUsuariosComAtividadeHistorica(tenantId: string): Promise<Set<string>> {
  const [comCiencias, acessoLogs, aprendaCiencias, mensagens, auditLogs] = await Promise.all([
    prisma
      .$queryRawUnsafe<Array<{ uid: string }>>(
        `SELECT DISTINCT usuario_id AS uid
         FROM public.fiorix_comunicados_ciencia
         WHERE tenant_id = $1 AND (data_ciencia IS NOT NULL OR data_visualizacao IS NOT NULL)`,
        tenantId,
      )
      .catch(() => []),
    prisma
      .$queryRawUnsafe<Array<{ uid: string }>>(
        `SELECT DISTINCT usuario_id AS uid
         FROM public.fiorix_acesso_log
         WHERE tenant_id = $1`,
        tenantId,
      )
      .catch(() => []),
    prisma
      .$queryRawUnsafe<Array<{ uid: string }>>(
        `SELECT DISTINCT usuario_id AS uid
         FROM public.fiorix_aprenda_mais_ciencias
         WHERE tenant_id = $1 AND (data_ciencia IS NOT NULL OR data_visualizacao IS NOT NULL)`,
        tenantId,
      )
      .catch(() => []),
    prisma
      .$queryRawUnsafe<Array<{ uid: string }>>(
        `SELECT DISTINCT remetente_id AS uid
         FROM public.fiorix_mensagens
         WHERE tenant_id = $1`,
        tenantId,
      )
      .catch(() => []),
    prisma
      .$queryRawUnsafe<Array<{ uid: string }>>(
        `SELECT DISTINCT usuario_id AS uid
         FROM public.fiorix_audit_logs
         WHERE tenant_id = $1 AND usuario_id IS NOT NULL`,
        tenantId,
      )
      .catch(() => []),
  ]);

  const set = new Set<string>();
  for (const list of [comCiencias, acessoLogs, aprendaCiencias, mensagens, auditLogs]) {
    for (const row of list) {
      if (row.uid) set.add(row.uid);
    }
  }
  return set;
}

async function hasAcceptedInvite(userId: string): Promise<boolean> {
  const rows = await prisma.$queryRawUnsafe<Array<{ existe: boolean }>>(
    `SELECT EXISTS (
       SELECT 1 FROM public.fiorix_user_invites
       WHERE user_id = $1 AND status = 'ACCEPTED'
     ) AS existe`,
    userId,
  );
  return Boolean(rows[0]?.existe);
}

async function emailExistsGlobal(emailNormalized: string, excludeUserId?: string): Promise<boolean> {
  const rows = excludeUserId
    ? await prisma.$queryRawUnsafe<Array<{ id: string }>>(
        `SELECT id FROM public."User" WHERE LOWER(email) = $1 AND id <> $2 LIMIT 1`,
        emailNormalized,
        excludeUserId,
      )
    : await prisma.$queryRawUnsafe<Array<{ id: string }>>(
        `SELECT id FROM public."User" WHERE LOWER(email) = $1 LIMIT 1`,
        emailNormalized,
      );
  return rows.length > 0;
}

async function checkOperatorPassword(operatorId: string, plainPassword: string | undefined): Promise<boolean> {
  if (!plainPassword || plainPassword.length < 1) return false;
  const rows = await prisma.$queryRawUnsafe<Array<{ passwordHash: string }>>(
    `SELECT "passwordHash" FROM public."User" WHERE id = $1 LIMIT 1`,
    operatorId,
  );
  const hash = rows[0]?.passwordHash;
  if (!hash) return false;
  return bcrypt.compare(plainPassword, hash);
}

async function checkInviteRateLimit(tenantId: string, userId: string): Promise<{
  permitido: boolean;
  motivo: string | null;
}> {
  const rows = await prisma.$queryRawUnsafe<
    Array<{ ultimo_envio: Date | string | null; qtd_24h: number }>
  >(
    `SELECT
       MAX(created_at) AS ultimo_envio,
       COUNT(*) FILTER (WHERE created_at >= NOW() - INTERVAL '24 hours')::int AS qtd_24h
     FROM public.fiorix_user_invites
     WHERE tenant_id = $1 AND user_id = $2`,
    tenantId,
    userId,
  );
  const res = avaliarRateLimitReenvio({
    ultimoEnvioEm: rows[0]?.ultimo_envio ?? null,
    enviosUltimas24h: Number(rows[0]?.qtd_24h || 0),
  });
  return { permitido: res.permitido, motivo: res.motivo };
}

export interface ColaboradorAtivacaoItemDTO {
  id: string;
  nome: string;
  email: string;
  role: string;
  departamento: string | null;
  cargo: string | null;
  cpfMascarado: string | null;
  possuiCpf: boolean;
  estadoConta: EstadoAtivacaoConta;
  situacaoExibicao: SituacaoExibicaoAcesso;
  conviteStatus: InviteStatus | null;
  conviteDeliveryStatus: 'SENT' | 'FAILED' | null;
  conviteDeliveryError: string | null;
  conviteExpiraEm: string | null;
  ultimoConviteEm: string | null;
  primeiroAcessoEm: string | null;
  ultimoAcessoEm: string | null;
  podeEnviarConvite: boolean;
  podeRecuperarSenha: boolean;
  podeSuspender: boolean;
  podeRevogar: boolean;
  podeRestabelecer: boolean;
  contaProtegida: boolean;
  elegivelPreparacaoLegada: boolean;
  elegivelAdocao: boolean;
  elegivelConvidado: boolean;
  solicitacaoTrocaAtiva: {
    id: string;
    newEmail: string;
    status: EmailChangeStatus;
    createdAt: string;
  } | null;
  permissaoEmail: {
    permitido: boolean;
    modo: ModoGestaoEmail | null;
    contaProtegida: boolean;
    motivoBloqueio: string | null;
  };
}

export interface SolicitacaoTrocaEmailDTO {
  id: string;
  userId: string;
  colaboradorNome: string;
  colaboradorRole: string;
  oldEmail: string;
  newEmail: string;
  motivo: string;
  status: EmailChangeStatus;
  requestedById: string;
  requestedByName: string;
  approvedByName: string | null;
  approvedAt: string | null;
  expiresAt: string | null;
  confirmedAt: string | null;
  rejectedReason: string | null;
  createdAt: string;
  podeAprovar: boolean;
  motivoBloqueioAprovacao: string | null;
}

export interface PainelAtivacaoAcessoDTO {
  serventiaNome: string;
  actorRole: string;
  podeAprovar: boolean;
  podePrepararLegadas: boolean;
  resumo: {
    pendentesAtivacao: number;
    naoConvidados: number;
    conviteEnviado: number;
    conviteExpirado: number;
    errosEnvio: number;
    ativadas: number;
    suspensas: number;
    revogadas: number;
    inativas: number;
    comPrimeiroAcesso: number;
    elegiveisTotal: number;
    elegiveisConvidados: number;
    elegiveisLegadasSemAcesso: number;
    aguardandoAprovacao: number;
    aguardandoConfirmacao: number;
  };
  colaboradores: ColaboradorAtivacaoItemDTO[];
  solicitacoes: SolicitacaoTrocaEmailDTO[];
}

export async function listarPainelAtivacaoAcesso(
  actor: AuthenticatedUser,
): Promise<PainelAtivacaoAcessoDTO> {
  const actorRole = String(actor.role || '').trim().toUpperCase();
  if (!PAPEIS_OPERADOR_ATIVACAO.has(actorRole)) {
    throw new Error('Acesso negado à Ativação de Acesso dos Colaboradores.');
  }

  await ensureAtivacaoAcessoTables();
  const serventiaNome = await getTenantName(actor.tenantId);

  const [users, invites, requests, accessStatsRows, atividadeSet] = await Promise.all([
    prisma.$queryRawUnsafe<
      Array<{
        id: string;
        name: string | null;
        email: string;
        role: string;
        tenantId: string;
        cpf: string | null;
        departamento: string | null;
        cargo: string | null;
        status: string | null;
        totp_ativo: boolean | null;
      }>
    >(
      `SELECT
         id,
         name,
         email,
         role::text AS role,
         "tenantId",
         cpf,
         departamento,
         cargo,
         COALESCE(status, 'ativo') AS status,
         COALESCE("totpEnabled", false) AS totp_ativo
       FROM public."User"
       WHERE "tenantId" = $1
       ORDER BY
         CASE
           WHEN COALESCE(status, 'ativo') = 'pendente_ativacao' THEN 0
           WHEN COALESCE(status, 'ativo') = 'ativo' THEN 1
           WHEN COALESCE(status, 'ativo') = 'suspenso' THEN 2
           WHEN COALESCE(status, 'ativo') = 'revogado' THEN 3
           ELSE 4
         END,
         COALESCE(name, email) ASC`,
      actor.tenantId,
    ),
    prisma.$queryRawUnsafe<
      Array<{
        user_id: string;
        status: string;
        expires_at: Date | string;
        created_at: Date | string;
        delivery_status: string | null;
        delivery_error: string | null;
      }>
    >(
      `SELECT DISTINCT ON (user_id)
         user_id, status, expires_at, created_at, delivery_status, delivery_error
       FROM public.fiorix_user_invites
       WHERE tenant_id = $1
       ORDER BY user_id, created_at DESC`,
      actor.tenantId,
    ),
    prisma.$queryRawUnsafe<
      Array<{
        id: string;
        user_id: string;
        old_email: string;
        new_email: string;
        motivo: string;
        status: string;
        requested_by_id: string;
        requested_by_name: string;
        approved_by_name: string | null;
        approved_at: Date | string | null;
        expires_at: Date | string | null;
        confirmed_at: Date | string | null;
        rejected_reason: string | null;
        created_at: Date | string;
      }>
    >(
      `SELECT
         id, user_id, old_email, new_email, motivo, status,
         requested_by_id, requested_by_name, approved_by_name,
         approved_at, expires_at, confirmed_at, rejected_reason, created_at
       FROM public.fiorix_email_change_requests
       WHERE tenant_id = $1
       ORDER BY created_at DESC
       LIMIT 100`,
      actor.tenantId,
    ),
    prisma
      .$queryRawUnsafe<
        Array<{
          user_id: string;
          first_login_at: Date | string | null;
          last_login_at: Date | string | null;
          login_count: number;
        }>
      >(
        `SELECT user_id, first_login_at, last_login_at, login_count
         FROM public.fiorix_user_access_stats
         WHERE tenant_id = $1`,
        actor.tenantId,
      )
      .catch(() => []),
    carregarUsuariosComAtividadeHistorica(actor.tenantId),
  ]);

  const acceptedRows = await prisma.$queryRawUnsafe<Array<{ user_id: string }>>(
    `SELECT DISTINCT user_id FROM public.fiorix_user_invites WHERE tenant_id = $1 AND status = 'ACCEPTED'`,
    actor.tenantId,
  );
  const acceptedSet = new Set(acceptedRows.map((r) => r.user_id));

  const accessByUser = new Map<string, (typeof accessStatsRows)[number]>();
  for (const row of accessStatsRows) {
    accessByUser.set(row.user_id, row);
  }

  const latestInviteByUser = new Map<string, (typeof invites)[number]>();
  for (const inv of invites) {
    latestInviteByUser.set(inv.user_id, inv);
  }

  const userById = new Map<string, (typeof users)[number]>();
  for (const u of users) {
    userById.set(u.id, u);
  }

  const openRequestByUser = new Map<
    string,
    { id: string; newEmail: string; status: EmailChangeStatus; createdAt: string }
  >();
  for (const r of requests) {
    if (
      (r.status === 'PENDING_APPROVAL' || r.status === 'APPROVED_AWAITING_CONFIRMATION') &&
      !openRequestByUser.has(r.user_id)
    ) {
      openRequestByUser.set(r.user_id, {
        id: r.id,
        newEmail: r.new_email,
        status: r.status as EmailChangeStatus,
        createdAt: toIso(r.created_at) ?? new Date().toISOString(),
      });
    }
  }

  let pendentesAtivacao = 0;
  let naoConvidados = 0;
  let conviteEnviado = 0;
  let conviteExpirado = 0;
  let errosEnvio = 0;
  let ativadas = 0;
  let suspensas = 0;
  let revogadas = 0;
  let inativas = 0;
  let comPrimeiroAcesso = 0;
  let elegiveisTotal = 0;
  let elegiveisConvidados = 0;
  let elegiveisLegadasSemAcesso = 0;

  const colaboradores: ColaboradorAtivacaoItemDTO[] = users.map((u) => {
    const estadoConta = classificarEstadoAtivacaoConta({
      statusUsuario: u.status,
      possuiConviteAceito: acceptedSet.has(u.id),
    });
    const latestInv = latestInviteByUser.get(u.id);
    let conviteStatus: InviteStatus | null = null;
    if (latestInv) {
      const expMs = latestInv.expires_at ? new Date(String(latestInv.expires_at)).getTime() : 0;
      if (latestInv.status === 'PENDING' && expMs > 0 && expMs <= Date.now()) {
        conviteStatus = 'EXPIRED';
      } else {
        conviteStatus = latestInv.status as InviteStatus;
      }
    }

    const rawDelivery = String(latestInv?.delivery_status ?? '').trim().toUpperCase();
    const conviteDeliveryStatus: 'SENT' | 'FAILED' | null =
      rawDelivery === 'SENT' ? 'SENT' : rawDelivery === 'FAILED' ? 'FAILED' : null;
    const conviteDeliveryError =
      conviteDeliveryStatus === 'FAILED'
        ? sanitizarErroEntregaEmail(latestInv?.delivery_error)
        : null;

    const situacaoExibicao = resolverSituacaoExibicaoAcesso({
      estadoConta,
      conviteStatus,
      ultimoConviteDeliveryStatus: conviteDeliveryStatus,
    });

    const stats = accessByUser.get(u.id);
    const primeiroAcessoEm = stats ? toIso(stats.first_login_at) : null;
    const ultimoAcessoEm = stats ? toIso(stats.last_login_at) : null;
    const possuiAtividadeHistorica = atividadeSet.has(u.id);
    const elegivelPreparacaoLegada = avaliarElegibilidadePreparacaoContaLegada({
      actorId: actor.id,
      actorRole,
      actorTenantId: actor.tenantId,
      targetId: u.id,
      targetRole: u.role,
      targetEmail: u.email,
      targetTenantId: u.tenantId,
      statusUsuario: u.status,
      possuiConviteAceito: acceptedSet.has(u.id),
      primeiroAcessoEm,
      possuiAtividadeHistorica,
      possuiTotpAtivo: Boolean(u.totp_ativo),
    }).elegivel;

    if (elegivelPreparacaoLegada) {
      elegiveisLegadasSemAcesso += 1;
    }

    const isEligible = PAPEIS_PERMITIDOS_ALVO_RH.has(String(u.role || '').toUpperCase());
    const elegivelAdocao = isEligible && estadoConta !== 'REVOGADA' && estadoConta !== 'INATIVA';
    const elegivelConvidado =
      elegivelAdocao &&
      (Boolean(latestInv) || Boolean(primeiroAcessoEm) || possuiAtividadeHistorica);
    if (elegivelAdocao) {
      elegiveisTotal += 1;
      if (elegivelConvidado) {
        elegiveisConvidados += 1;
      }
      if (primeiroAcessoEm) {
        comPrimeiroAcesso += 1;
      }
    }

    if (estadoConta === 'PENDENTE_ATIVACAO') {
      pendentesAtivacao += 1;
      if (situacaoExibicao === 'NAO_CONVIDADO') naoConvidados += 1;
      else if (situacaoExibicao === 'CONVITE_ENVIADO') conviteEnviado += 1;
      else if (situacaoExibicao === 'CONVITE_EXPIRADO') conviteExpirado += 1;
      else if (situacaoExibicao === 'ERRO_ENVIO') errosEnvio += 1;
    } else if (estadoConta === 'SUSPENSA') {
      suspensas += 1;
    } else if (estadoConta === 'REVOGADA') {
      revogadas += 1;
    } else if (estadoConta === 'INATIVA') {
      inativas += 1;
    } else {
      ativadas += 1;
    }

    const permissaoEmail = avaliarPermissaoGestaoEmailColaborador({
      actorId: actor.id,
      actorRole,
      actorTenantId: actor.tenantId,
      targetId: u.id,
      targetRole: u.role,
      targetEmail: u.email,
      targetTenantId: u.tenantId,
      estadoConta,
    });

    const permReset = avaliarPermissaoRecuperacaoSenha({
      actorId: actor.id,
      actorRole,
      actorTenantId: actor.tenantId,
      targetId: u.id,
      targetRole: u.role,
      targetEmail: u.email,
      targetTenantId: u.tenantId,
      estadoConta,
    });

    const permSuspender = avaliarPermissaoAlterarStatusAcesso({
      actorId: actor.id,
      actorRole,
      actorTenantId: actor.tenantId,
      targetId: u.id,
      targetRole: u.role,
      targetEmail: u.email,
      targetTenantId: u.tenantId,
      estadoConta,
      acao: 'SUSPENDER',
    });

    const permRevogar = avaliarPermissaoAlterarStatusAcesso({
      actorId: actor.id,
      actorRole,
      actorTenantId: actor.tenantId,
      targetId: u.id,
      targetRole: u.role,
      targetEmail: u.email,
      targetTenantId: u.tenantId,
      estadoConta,
      acao: 'REVOGAR',
    });

    const permRestabelecer = avaliarPermissaoAlterarStatusAcesso({
      actorId: actor.id,
      actorRole,
      actorTenantId: actor.tenantId,
      targetId: u.id,
      targetRole: u.role,
      targetEmail: u.email,
      targetTenantId: u.tenantId,
      estadoConta,
      acao: 'RESTABELECER',
    });

    const permConvite = avaliarPermissaoEnviarConviteAtivacao({
      actorId: actor.id,
      actorRole,
      actorTenantId: actor.tenantId,
      targetId: u.id,
      targetRole: u.role,
      targetEmail: u.email,
      targetTenantId: u.tenantId,
      estadoConta,
    });
    const contaProtegida =
      permissaoEmail.contaProtegida || permSuspender.contaProtegida || permRevogar.contaProtegida;
    const podeEnviarConvite = permConvite.permitido;

    const cpfMascarado = mascararCpfSeguro(u.cpf);

    return {
      id: u.id,
      nome: u.name?.trim() || u.email,
      email: u.email,
      role: u.role,
      departamento: u.departamento,
      cargo: u.cargo,
      cpfMascarado,
      possuiCpf: Boolean(cpfMascarado),
      estadoConta,
      situacaoExibicao,
      conviteStatus,
      conviteDeliveryStatus,
      conviteDeliveryError,
      conviteExpiraEm: latestInv ? toIso(latestInv.expires_at) : null,
      ultimoConviteEm: latestInv ? toIso(latestInv.created_at) : null,
      primeiroAcessoEm,
      ultimoAcessoEm,
      podeEnviarConvite,
      podeRecuperarSenha: permReset.permitido,
      podeSuspender: permSuspender.permitido,
      podeRevogar: permRevogar.permitido,
      podeRestabelecer: permRestabelecer.permitido,
      contaProtegida,
      elegivelPreparacaoLegada,
      elegivelAdocao,
      elegivelConvidado,
      solicitacaoTrocaAtiva: openRequestByUser.get(u.id) ?? null,
      permissaoEmail,
    };
  });

  let aguardandoAprovacao = 0;
  let aguardandoConfirmacao = 0;

  const solicitacoes: SolicitacaoTrocaEmailDTO[] = requests.map((r) => {
    const target = userById.get(r.user_id);
    const expMs = r.expires_at ? new Date(String(r.expires_at)).getTime() : 0;
    const effectiveStatus: EmailChangeStatus =
      r.status === 'APPROVED_AWAITING_CONFIRMATION' && expMs > 0 && expMs <= Date.now()
        ? 'EXPIRED'
        : (r.status as EmailChangeStatus);

    if (effectiveStatus === 'PENDING_APPROVAL') aguardandoAprovacao += 1;
    if (effectiveStatus === 'APPROVED_AWAITING_CONFIRMATION') aguardandoConfirmacao += 1;

    const permAprov =
      effectiveStatus === 'PENDING_APPROVAL' && target
        ? avaliarPermissaoAprovarTrocaEmail({
            approverId: actor.id,
            approverRole: actorRole,
            approverTenantId: actor.tenantId,
            requesterId: r.requested_by_id,
            targetRole: target.role,
            targetEmail: target.email,
            targetTenantId: target.tenantId,
          })
        : { permitido: false, motivoBloqueio: null };

    return {
      id: r.id,
      userId: r.user_id,
      colaboradorNome: target?.name?.trim() || target?.email || r.old_email,
      colaboradorRole: target?.role || '—',
      oldEmail: r.old_email,
      newEmail: r.new_email,
      motivo: r.motivo,
      status: effectiveStatus,
      requestedById: r.requested_by_id,
      requestedByName: r.requested_by_name,
      approvedByName: r.approved_by_name,
      approvedAt: toIso(r.approved_at),
      expiresAt: toIso(r.expires_at),
      confirmedAt: toIso(r.confirmed_at),
      rejectedReason: r.rejected_reason,
      createdAt: toIso(r.created_at) ?? new Date().toISOString(),
      podeAprovar: permAprov.permitido,
      motivoBloqueioAprovacao: permAprov.motivoBloqueio,
    };
  });

  return {
    serventiaNome,
    actorRole,
    podeAprovar: PAPEIS_APROVADOR_TROCA_EMAIL.has(actorRole),
    podePrepararLegadas: PAPEIS_APROVADOR_TROCA_EMAIL.has(actorRole),
    resumo: {
      pendentesAtivacao,
      naoConvidados,
      conviteEnviado,
      conviteExpirado,
      errosEnvio,
      ativadas,
      suspensas,
      revogadas,
      inativas,
      comPrimeiroAcesso,
      elegiveisTotal,
      elegiveisConvidados,
      elegiveisLegadasSemAcesso,
      aguardandoAprovacao,
      aguardandoConfirmacao,
    },
    colaboradores,
    solicitacoes,
  };
}

export async function criarColaboradorComConvite(
  actor: AuthenticatedUser,
  input: {
    nome: string;
    email: string;
    cpf?: string | null;
    departamento?: string | null;
    cargo?: string | null;
    role?: string | null;
  },
  ipOrigem: string | null,
): Promise<{
  ok: boolean;
  error?: string;
  userId?: string;
  emailEnviado?: boolean;
  avisoEmail?: string | null;
}> {
  const actorRole = String(actor.role || '').trim().toUpperCase();
  if (!PAPEIS_OPERADOR_ATIVACAO.has(actorRole)) {
    return { ok: false, error: 'Sem permissão para convidar colaboradores.' };
  }

  await ensureAtivacaoAcessoTables();
  const nome = String(input.nome || '').trim();
  if (nome.length < 3) {
    return { ok: false, error: 'Informe o nome completo do colaborador.' };
  }

  const emailCheck = validarFormatoEmail(input.email);
  if (!emailCheck.valid) {
    return { ok: false, error: emailCheck.error };
  }
  if (emailCheck.normalized === MASTER_PROTECTED_EMAIL) {
    return { ok: false, error: EMAIL_INDISPONIVEL_MSG };
  }

  const requestedRole = String(input.role || 'COLABORADOR').trim().toUpperCase();
  if (actorRole === 'RH' && !PAPEIS_PERMITIDOS_ALVO_RH.has(requestedRole)) {
    return {
      ok: false,
      error: 'O perfil RH pode convidar apenas contas COLABORADOR, USER ou VISITANTE.',
    };
  }
  if (actorRole === 'ADMIN' && requestedRole === 'ADMIN') {
    return {
      ok: false,
      error: 'Apenas o MASTER da plataforma pode cadastrar contas ADMIN.',
    };
  }
  if (requestedRole === 'MASTER') {
    return { ok: false, error: 'Perfil inválido para convite.' };
  }
  const safeRole = ['COLABORADOR', 'USER', 'VISITANTE', 'RH', 'FINANCEIRO', 'SUBSTITUTO', 'ADMIN'].includes(
    requestedRole,
  )
    ? requestedRole
    : 'COLABORADOR';

  const cpfDigits = normalizarDigitosCpf(input.cpf);
  let formattedCpf: string | null = null;
  if (cpfDigits.length > 0) {
    if (!isValidCPF(cpfDigits)) {
      return { ok: false, error: 'CPF inválido. Informe 11 dígitos válidos ou deixe em branco.' };
    }
    const existingCpf = await prisma.$queryRawUnsafe<Array<{ id: string }>>(
      `SELECT id FROM public."User"
       WHERE "tenantId" = $1 AND cpf IS NOT NULL AND regexp_replace(cpf, '\\D', '', 'g') = $2
       LIMIT 1`,
      actor.tenantId,
      cpfDigits,
    );
    if (existingCpf.length > 0) {
      return { ok: false, error: 'Já existe um colaborador cadastrado com este CPF nesta serventia.' };
    }
    formattedCpf = formatCPF(cpfDigits);
  }

  if (await emailExistsGlobal(emailCheck.normalized)) {
    return { ok: false, error: EMAIL_INDISPONIVEL_MSG };
  }

  const serventiaNome = await getTenantName(actor.tenantId);
  const userId = crypto.randomUUID();
  const inviteId = crypto.randomUUID();
  const randomPass = crypto.randomBytes(32).toString('base64url');
  const passwordHash = await bcrypt.hash(randomPass, 10);
  const { rawToken, tokenHash } = generateSecureToken();
  const expiresAt = new Date(Date.now() + INVITE_TTL_HOURS * 60 * 60 * 1000);
  const dept = String(input.departamento || '').trim() || 'Atendimento';
  const cargo = String(input.cargo || '').trim() || 'Auxiliar';

  await prisma.$transaction(async (tx) => {
    await tx.$executeRawUnsafe(
      `INSERT INTO public."User" (
         id, name, email, "passwordHash", role, "tenantId",
         cpf, departamento, cargo, status, "createdAt", "updatedAt"
       )
       VALUES (
         $1, $2, $3, $4, $5::"Role", $6,
         $7, $8, $9, 'pendente_ativacao', NOW(), NOW()
       )`,
      userId,
      nome,
      emailCheck.normalized,
      passwordHash,
      safeRole,
      actor.tenantId,
      formattedCpf,
      dept,
      cargo,
    );

    await tx.$executeRawUnsafe(
      `INSERT INTO public.fiorix_user_invites (
         id, tenant_id, user_id, email, token_hash, status, expires_at,
         created_by_id, created_by_name, created_at
       )
       VALUES ($1, $2, $3, $4, $5, 'PENDING', $6::timestamptz, $7, $8, NOW())`,
      inviteId,
      actor.tenantId,
      userId,
      emailCheck.normalized,
      tokenHash,
      expiresAt.toISOString(),
      actor.id,
      actor.name || actor.email || 'Operador RH',
    );
  });

  const emailRes = await enviarEmailConviteAtivacao({
    tenantId: actor.tenantId,
    serventiaNome,
    destinatarioNome: nome,
    destinatarioEmail: emailCheck.normalized,
    rawToken,
    exigeCpf: Boolean(formattedCpf),
    expiraEm: expiresAt,
  });
  await persistInviteDeliveryStatus(inviteId, emailRes.success, emailRes.errorMessage);

  await recordAuditLog({
    modulo: 'USUARIOS',
    acao: 'INCLUSAO',
    registroId: userId,
    registroDescricao: `Colaborador "${nome}" cadastrado pendente de ativação (${emailCheck.normalized}) — serventia ${serventiaNome}`,
    detalhes: {
      evento: 'CONVITE_ATIVACAO_CRIADO',
      serventia: serventiaNome,
      targetUserId: userId,
      novoEmail: emailCheck.normalized,
      role: safeRole,
      possuiCpf: Boolean(formattedCpf),
      emailEnviado: emailRes.success,
      dataHoraIso: new Date().toISOString(),
    },
    userOverride: actor,
    ipOrigem,
  });

  return {
    ok: true,
    userId,
    emailEnviado: emailRes.success,
    avisoEmail: emailRes.success ? null : emailRes.errorMessage,
  };
}

export async function enviarOuReenviarConviteAtivacao(
  actor: AuthenticatedUser,
  userId: string,
  ipOrigem: string | null,
): Promise<{
  ok: boolean;
  status?: number;
  error?: string;
  emailEnviado?: boolean;
  avisoEmail?: string | null;
}> {
  await ensureAtivacaoAcessoTables();
  const target = await findTargetUser(userId);
  if (!target) return { ok: false, status: 404, error: 'Colaborador não encontrado.' };

  const estadoConta = classificarEstadoAtivacaoConta({
    statusUsuario: target.status,
    possuiConviteAceito: await hasAcceptedInvite(target.id),
  });
  const perm = avaliarPermissaoEnviarConviteAtivacao({
    actorId: actor.id,
    actorRole: String(actor.role),
    actorTenantId: actor.tenantId,
    targetId: target.id,
    targetRole: target.role,
    targetEmail: target.email,
    targetTenantId: target.tenantId,
    estadoConta,
  });
  if (!perm.permitido) {
    return {
      ok: false,
      status: perm.contaProtegida ? 403 : 409,
      error:
        perm.motivoBloqueio ||
        'Envio de convite permitido apenas para contas pendentes de ativação ou ativas.',
    };
  }

  const rl = await checkInviteRateLimit(actor.tenantId, target.id);
  if (!rl.permitido) {
    return { ok: false, status: 429, error: rl.motivo || 'Limite de reenvio atingido.' };
  }

  const serventiaNome = await getTenantName(actor.tenantId);
  const { rawToken, tokenHash } = generateSecureToken();
  const inviteId = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + INVITE_TTL_HOURS * 60 * 60 * 1000);

  await prisma.$transaction(async (tx) => {
    await tx.$executeRawUnsafe(
      `UPDATE public.fiorix_user_invites
       SET status = 'REVOKED',
           revoked_at = NOW(),
           revoked_by_id = $3,
           revoked_reason = 'REENVIO_CONVITE'
       WHERE tenant_id = $1 AND user_id = $2 AND status = 'PENDING'`,
      actor.tenantId,
      target.id,
      actor.id,
    );

    await tx.$executeRawUnsafe(
      `INSERT INTO public.fiorix_user_invites (
         id, tenant_id, user_id, email, token_hash, status, expires_at,
         created_by_id, created_by_name, created_at
       )
       VALUES ($1, $2, $3, $4, $5, 'PENDING', $6::timestamptz, $7, $8, NOW())`,
      inviteId,
      actor.tenantId,
      target.id,
      normalizarEmailSeguro(target.email),
      tokenHash,
      expiresAt.toISOString(),
      actor.id,
      actor.name || actor.email || 'Operador RH',
    );
  });

  const emailRes = await enviarEmailConviteAtivacao({
    tenantId: actor.tenantId,
    serventiaNome,
    destinatarioNome: target.name || target.email,
    destinatarioEmail: target.email,
    rawToken,
    exigeCpf: normalizarDigitosCpf(target.cpf).length === 11,
    expiraEm: expiresAt,
  });
  await persistInviteDeliveryStatus(inviteId, emailRes.success, emailRes.errorMessage);

  await recordAuditLog({
    modulo: 'USUARIOS',
    acao: 'ALTERACAO',
    registroId: target.id,
    registroDescricao: `Novo convite de ativação enviado para ${target.email} — serventia ${serventiaNome}`,
    detalhes: {
      evento: 'CONVITE_ATIVACAO_REENVIADO',
      serventia: serventiaNome,
      targetUserId: target.id,
      emailDestino: target.email,
      estadoConta,
      emailEnviado: emailRes.success,
      dataHoraIso: new Date().toISOString(),
    },
    userOverride: actor,
    ipOrigem,
  });

  return {
    ok: true,
    emailEnviado: emailRes.success,
    avisoEmail: emailRes.success ? null : emailRes.errorMessage,
  };
}

/**
 * Fluxo A — Correção direta de e-mail para conta PENDENTE DE ATIVAÇÃO.
 * Atualiza public."User", revoga convites pendentes antigos (sem DELETE) e envia novo convite.
 */
export async function corrigirEmailColaboradorPendente(
  actor: AuthenticatedUser,
  input: {
    userId: string;
    novoEmail: string;
    confirmacaoEmail: string;
    motivo?: string | null;
    enviarConvite?: boolean;
  },
  ipOrigem: string | null,
): Promise<{
  ok: boolean;
  status?: number;
  error?: string;
  emailAnterior?: string;
  novoEmail?: string;
  convitesRevogados?: number;
  emailEnviado?: boolean;
  avisoEmail?: string | null;
}> {
  await ensureAtivacaoAcessoTables();
  const serventiaNome = await getTenantName(actor.tenantId);
  const target = await findTargetUser(input.userId);
  if (!target) return { ok: false, status: 404, error: 'Colaborador não encontrado.' };

  const estadoConta = classificarEstadoAtivacaoConta({
    statusUsuario: target.status,
    possuiConviteAceito: await hasAcceptedInvite(target.id),
  });
  const perm = avaliarPermissaoGestaoEmailColaborador({
    actorId: actor.id,
    actorRole: String(actor.role),
    actorTenantId: actor.tenantId,
    targetId: target.id,
    targetRole: target.role,
    targetEmail: target.email,
    targetTenantId: target.tenantId,
    estadoConta,
  });

  if (!perm.permitido || perm.modo !== 'CORRECAO_DIRETA_PENDENTE') {
    await recordAuditLog({
      modulo: 'USUARIOS',
      acao: 'ALTERACAO',
      registroId: target.id,
      registroDescricao: `Tentativa bloqueada de correção de e-mail do colaborador ${target.name || target.id} — serventia ${serventiaNome}`,
      detalhes: {
        evento: 'CORRECAO_EMAIL_BLOQUEADA',
        serventia: serventiaNome,
        targetUserId: target.id,
        motivoBloqueio: perm.motivoBloqueio,
        estadoConta,
        dataHoraIso: new Date().toISOString(),
      },
      userOverride: actor,
      ipOrigem,
    });
    return {
      ok: false,
      status: perm.contaProtegida ? 403 : 409,
      error:
        perm.motivoBloqueio ||
        'Para contas já ativadas, utilize o fluxo de solicitação com verificação de identidade e dupla alçada.',
    };
  }

  const emailCheck = validarFormatoEmail(input.novoEmail);
  if (!emailCheck.valid) {
    return { ok: false, status: 400, error: emailCheck.error };
  }
  const confirmNormalized = normalizarEmailSeguro(input.confirmacaoEmail);
  if (confirmNormalized !== emailCheck.normalized) {
    return { ok: false, status: 400, error: 'Os endereços de e-mail informados não coincidem.' };
  }

  const oldEmail = normalizarEmailSeguro(target.email);
  if (emailCheck.normalized === oldEmail) {
    return { ok: false, status: 400, error: 'O novo e-mail deve ser diferente do e-mail atual.' };
  }
  if (
    emailCheck.normalized === MASTER_PROTECTED_EMAIL ||
    (await emailExistsGlobal(emailCheck.normalized, target.id))
  ) {
    return { ok: false, status: 409, error: EMAIL_INDISPONIVEL_MSG };
  }

  const deveEnviarConvite = input.enviarConvite !== false;
  if (deveEnviarConvite) {
    const rl = await checkInviteRateLimit(actor.tenantId, target.id);
    if (!rl.permitido) {
      return { ok: false, status: 429, error: rl.motivo || 'Limite de reenvio atingido.' };
    }
  }

  const motivo = String(input.motivo || '').trim().slice(0, 500) || 'Correção cadastral antes da ativação';
  const { rawToken, tokenHash } = generateSecureToken();
  const inviteId = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + INVITE_TTL_HOURS * 60 * 60 * 1000);

  let convitesRevogados = 0;
  await prisma.$transaction(async (tx) => {
    const updatedCount = await tx.$executeRawUnsafe(
      `UPDATE public."User"
       SET email = $1, "updatedAt" = NOW()
       WHERE id = $2 AND "tenantId" = $3 AND role::text <> 'MASTER' AND LOWER(email) <> $4`,
      emailCheck.normalized,
      target.id,
      actor.tenantId,
      MASTER_PROTECTED_EMAIL,
    );
    if (Number(updatedCount) === 0) {
      throw new Error('Falha ao atualizar o cadastro do colaborador.');
    }

    const revokedCount = await tx.$executeRawUnsafe(
      `UPDATE public.fiorix_user_invites
       SET status = 'REVOKED',
           revoked_at = NOW(),
           revoked_by_id = $3,
           revoked_reason = 'EMAIL_CORRIGIDO'
       WHERE tenant_id = $1 AND user_id = $2 AND status = 'PENDING'`,
      actor.tenantId,
      target.id,
      actor.id,
    );
    convitesRevogados = Number(revokedCount || 0);

    if (deveEnviarConvite) {
      await tx.$executeRawUnsafe(
        `INSERT INTO public.fiorix_user_invites (
           id, tenant_id, user_id, email, token_hash, status, expires_at,
           created_by_id, created_by_name, created_at
         )
         VALUES ($1, $2, $3, $4, $5, 'PENDING', $6::timestamptz, $7, $8, NOW())`,
        inviteId,
        actor.tenantId,
        target.id,
        emailCheck.normalized,
        tokenHash,
        expiresAt.toISOString(),
        actor.id,
        actor.name || actor.email || 'Operador RH',
      );
    }
  });

  invalidateUserMetaCache(target.id);
  await clearLoginAttempts(oldEmail).catch(() => undefined);

  let emailEnviado = false;
  let avisoEmail: string | null = null;
  if (deveEnviarConvite) {
    const res = await enviarEmailConviteAtivacao({
      tenantId: actor.tenantId,
      serventiaNome,
      destinatarioNome: target.name || emailCheck.normalized,
      destinatarioEmail: emailCheck.normalized,
      rawToken,
      exigeCpf: normalizarDigitosCpf(target.cpf).length === 11,
      expiraEm: expiresAt,
    });
    await persistInviteDeliveryStatus(inviteId, res.success, res.errorMessage);
    emailEnviado = res.success;
    avisoEmail = res.success ? null : res.errorMessage;
  }

  await recordAuditLog({
    modulo: 'USUARIOS',
    acao: 'ALTERACAO',
    registroId: target.id,
    registroDescricao: `E-mail de "${target.name || target.id}" corrigido de ${oldEmail} para ${emailCheck.normalized} (antes da ativação) — serventia ${serventiaNome}`,
    detalhes: {
      evento: 'EMAIL_CORRIGIDO_PENDENTE',
      serventia: serventiaNome,
      targetUserId: target.id,
      emailAnterior: oldEmail,
      novoEmail: emailCheck.normalized,
      responsavel: actor.name || actor.email,
      motivo,
      convitesRevogados,
      novoConviteEnviado: deveEnviarConvite ? emailEnviado : false,
      dataHoraIso: new Date().toISOString(),
    },
    userOverride: actor,
    ipOrigem,
  });

  return {
    ok: true,
    emailAnterior: oldEmail,
    novoEmail: emailCheck.normalized,
    convitesRevogados,
    emailEnviado,
    avisoEmail,
  };
}

/**
 * Fluxo B (Passo 1) — Solicitação de troca de e-mail para conta JÁ ATIVADA.
 * RH cria em PENDING_APPROVAL (exige 2ª alçada ADMIN/MASTER).
 * ADMIN/MASTER com reautenticação por senha pode aprovar e disparar link de confirmação imediatamente.
 */
export async function solicitarTrocaEmailContaAtivada(
  actor: AuthenticatedUser,
  input: {
    userId: string;
    novoEmail: string;
    confirmacaoEmail: string;
    cpfConfirmacao?: string | null;
    motivo: string;
    senhaOperador?: string;
  },
  ipOrigem: string | null,
): Promise<{
  ok: boolean;
  status?: number;
  error?: string;
  requestId?: string;
  aguardandoAprovacao?: boolean;
  emailEnviado?: boolean;
  avisoEmail?: string | null;
}> {
  await ensureAtivacaoAcessoTables();
  const serventiaNome = await getTenantName(actor.tenantId);
  const target = await findTargetUser(input.userId);
  if (!target) return { ok: false, status: 404, error: 'Colaborador não encontrado.' };

  const estadoConta = classificarEstadoAtivacaoConta({
    statusUsuario: target.status,
    possuiConviteAceito: await hasAcceptedInvite(target.id),
  });
  const perm = avaliarPermissaoGestaoEmailColaborador({
    actorId: actor.id,
    actorRole: String(actor.role),
    actorTenantId: actor.tenantId,
    targetId: target.id,
    targetRole: target.role,
    targetEmail: target.email,
    targetTenantId: target.tenantId,
    estadoConta,
  });

  if (
    !perm.permitido ||
    (perm.modo !== 'SOLICITACAO_DUPLA_ALCADA' &&
      perm.modo !== 'APROVACAO_DIRETA_ADMIN_CONTA_ATIVA')
  ) {
    await recordAuditLog({
      modulo: 'USUARIOS',
      acao: 'ALTERACAO',
      registroId: target.id,
      registroDescricao: `Tentativa bloqueada de troca de e-mail em conta ativada (${target.name || target.id}) — serventia ${serventiaNome}`,
      detalhes: {
        evento: 'TROCA_EMAIL_ATIVA_BLOQUEADA',
        serventia: serventiaNome,
        targetUserId: target.id,
        motivoBloqueio: perm.motivoBloqueio,
        dataHoraIso: new Date().toISOString(),
      },
      userOverride: actor,
      ipOrigem,
    });
    return {
      ok: false,
      status: perm.contaProtegida ? 403 : 409,
      error: perm.motivoBloqueio || 'Operação não permitida para esta conta.',
    };
  }

  const emailCheck = validarFormatoEmail(input.novoEmail);
  if (!emailCheck.valid) return { ok: false, status: 400, error: emailCheck.error };
  if (normalizarEmailSeguro(input.confirmacaoEmail) !== emailCheck.normalized) {
    return { ok: false, status: 400, error: 'Os endereços de e-mail informados não coincidem.' };
  }

  const oldEmail = normalizarEmailSeguro(target.email);
  if (emailCheck.normalized === oldEmail) {
    return { ok: false, status: 400, error: 'O novo e-mail deve ser diferente do e-mail atual.' };
  }

  const motivo = String(input.motivo || '').trim();
  if (motivo.length < MIN_MOTIVO_TROCA_ATIVA_LENGTH) {
    return {
      ok: false,
      status: 400,
      error: `Informe um motivo com pelo menos ${MIN_MOTIVO_TROCA_ATIVA_LENGTH} caracteres.`,
    };
  }

  if (!compararCpfCadastrado(input.cpfConfirmacao, target.cpf)) {
    return {
      ok: false,
      status: 400,
      error: 'O CPF informado não confere com o cadastro do colaborador.',
    };
  }

  if (
    emailCheck.normalized === MASTER_PROTECTED_EMAIL ||
    (await emailExistsGlobal(emailCheck.normalized, target.id))
  ) {
    return { ok: false, status: 409, error: EMAIL_INDISPONIVEL_MSG };
  }

  const aprovacaoDireta = perm.modo === 'APROVACAO_DIRETA_ADMIN_CONTA_ATIVA';
  if (aprovacaoDireta) {
    const senhaOk = await checkOperatorPassword(actor.id, input.senhaOperador);
    if (!senhaOk) {
      return {
        ok: false,
        status: 401,
        error: 'Senha do administrador incorreta. Confirme sua senha atual para autorizar a troca.',
      };
    }
  }

  const requestId = crypto.randomUUID();
  const actorLabel = actor.name || actor.email || 'Operador';
  const { rawToken, tokenHash } = generateSecureToken();
  const expiresAt = new Date(Date.now() + EMAIL_CHANGE_TTL_HOURS * 60 * 60 * 1000);

  await prisma.$transaction(async (tx) => {
    await tx.$executeRawUnsafe(
      `UPDATE public.fiorix_email_change_requests
       SET status = 'REVOKED',
           rejected_by_id = $3,
           rejected_reason = 'SUBSTITUIDA_POR_NOVA_SOLICITACAO'
       WHERE tenant_id = $1 AND user_id = $2
         AND status IN ('PENDING_APPROVAL', 'APPROVED_AWAITING_CONFIRMATION')`,
      actor.tenantId,
      target.id,
      actor.id,
    );

    if (aprovacaoDireta) {
      await tx.$executeRawUnsafe(
        `INSERT INTO public.fiorix_email_change_requests (
           id, tenant_id, user_id, old_email, new_email, motivo, status,
           token_hash, expires_at, requested_by_id, requested_by_name,
           approved_by_id, approved_by_name, approved_at, created_at
         )
         VALUES (
           $1, $2, $3, $4, $5, $6, 'APPROVED_AWAITING_CONFIRMATION',
           $7, $8::timestamptz, $9, $10,
           $9, $10, NOW(), NOW()
         )`,
        requestId,
        actor.tenantId,
        target.id,
        oldEmail,
        emailCheck.normalized,
        motivo.slice(0, 500),
        tokenHash,
        expiresAt.toISOString(),
        actor.id,
        actorLabel,
      );
    } else {
      await tx.$executeRawUnsafe(
        `INSERT INTO public.fiorix_email_change_requests (
           id, tenant_id, user_id, old_email, new_email, motivo, status,
           requested_by_id, requested_by_name, created_at
         )
         VALUES (
           $1, $2, $3, $4, $5, $6, 'PENDING_APPROVAL',
           $7, $8, NOW()
         )`,
        requestId,
        actor.tenantId,
        target.id,
        oldEmail,
        emailCheck.normalized,
        motivo.slice(0, 500),
        actor.id,
        actorLabel,
      );
    }
  });

  let emailEnviado = false;
  let avisoEmail: string | null = null;
  if (aprovacaoDireta) {
    const [resConfirm] = await Promise.all([
      enviarEmailConfirmacaoTrocaEmail({
        tenantId: actor.tenantId,
        serventiaNome,
        destinatarioNome: target.name || target.email,
        novoEmail: emailCheck.normalized,
        emailAnterior: oldEmail,
        rawToken,
        exigeCpf: normalizarDigitosCpf(target.cpf).length === 11,
        expiraEm: expiresAt,
      }),
      enviarEmailAlertaSegurancaTrocaEmail({
        tenantId: actor.tenantId,
        serventiaNome,
        destinatarioNome: target.name || target.email,
        emailAnterior: oldEmail,
        novoEmailMascarado: mascararEmailSeguro(emailCheck.normalized),
        solicitanteNome: actorLabel,
        aprovadorNome: actorLabel,
      }),
    ]);
    emailEnviado = resConfirm.success;
    avisoEmail = resConfirm.success ? null : resConfirm.errorMessage;
  }

  await recordAuditLog({
    modulo: 'USUARIOS',
    acao: 'ALTERACAO',
    registroId: target.id,
    registroDescricao: aprovacaoDireta
      ? `Troca de e-mail de "${target.name || target.id}" autorizada (${oldEmail} → ${emailCheck.normalized}), aguardando confirmação do titular — serventia ${serventiaNome}`
      : `Troca de e-mail de "${target.name || target.id}" solicitada pelo RH (${oldEmail} → ${emailCheck.normalized}), aguardando aprovação ADMIN/MASTER — serventia ${serventiaNome}`,
    detalhes: {
      evento: aprovacaoDireta
        ? 'TROCA_EMAIL_ATIVA_AUTORIZADA'
        : 'TROCA_EMAIL_ATIVA_SOLICITADA',
      requestId,
      serventia: serventiaNome,
      targetUserId: target.id,
      emailAnterior: oldEmail,
      novoEmail: emailCheck.normalized,
      responsavel: actorLabel,
      motivo,
      cpfConfirmado: normalizarDigitosCpf(target.cpf).length === 11,
      dataHoraIso: new Date().toISOString(),
    },
    userOverride: actor,
    ipOrigem,
  });

  return {
    ok: true,
    requestId,
    aguardandoAprovacao: !aprovacaoDireta,
    emailEnviado,
    avisoEmail,
  };
}

/**
 * Fluxo B (Passo 2) — Aprovação ou rejeição pela 2ª alçada (ADMIN/MASTER).
 */
export async function decidirSolicitacaoTrocaEmail(
  approver: AuthenticatedUser,
  input: {
    requestId: string;
    decisao: 'APROVAR' | 'REJEITAR';
    senhaAprovador?: string;
    motivoRejeicao?: string | null;
  },
  ipOrigem: string | null,
): Promise<{
  ok: boolean;
  status?: number;
  error?: string;
  emailEnviado?: boolean;
  avisoEmail?: string | null;
}> {
  await ensureAtivacaoAcessoTables();
  const serventiaNome = await getTenantName(approver.tenantId);

  const reqRows = await prisma.$queryRawUnsafe<
    Array<{
      id: string;
      tenant_id: string;
      user_id: string;
      old_email: string;
      new_email: string;
      motivo: string;
      status: string;
      requested_by_id: string;
      requested_by_name: string;
    }>
  >(
    `SELECT id, tenant_id, user_id, old_email, new_email, motivo, status,
            requested_by_id, requested_by_name
     FROM public.fiorix_email_change_requests
     WHERE id = $1 AND tenant_id = $2
     LIMIT 1`,
    input.requestId,
    approver.tenantId,
  );
  const reqRow = reqRows[0];
  if (!reqRow) return { ok: false, status: 404, error: 'Solicitação não encontrada.' };
  if (reqRow.status !== 'PENDING_APPROVAL') {
    return { ok: false, status: 409, error: 'Esta solicitação não está mais aguardando aprovação.' };
  }

  const target = await findTargetUser(reqRow.user_id);
  if (!target) return { ok: false, status: 404, error: 'Colaborador não encontrado.' };

  const perm = avaliarPermissaoAprovarTrocaEmail({
    approverId: approver.id,
    approverRole: String(approver.role),
    approverTenantId: approver.tenantId,
    requesterId: reqRow.requested_by_id,
    targetRole: target.role,
    targetEmail: target.email,
    targetTenantId: target.tenantId,
  });
  if (!perm.permitido) {
    return { ok: false, status: 403, error: perm.motivoBloqueio || 'Sem permissão para aprovar.' };
  }

  const approverLabel = approver.name || approver.email || 'Administrador';

  if (input.decisao === 'REJEITAR') {
    const motivoRej = String(input.motivoRejeicao || '').trim().slice(0, 500) || 'Rejeitada pela administração';
    await prisma.$executeRawUnsafe(
      `UPDATE public.fiorix_email_change_requests
       SET status = 'REJECTED',
           rejected_by_id = $3,
           rejected_reason = $4
       WHERE id = $1 AND tenant_id = $2 AND status = 'PENDING_APPROVAL'`,
      reqRow.id,
      approver.tenantId,
      approver.id,
      motivoRej,
    );

    await recordAuditLog({
      modulo: 'USUARIOS',
      acao: 'REJEICAO',
      registroId: target.id,
      registroDescricao: `Solicitação de troca de e-mail de "${target.name || target.id}" rejeitada por ${approverLabel} — serventia ${serventiaNome}`,
      detalhes: {
        evento: 'TROCA_EMAIL_ATIVA_REJEITADA',
        requestId: reqRow.id,
        serventia: serventiaNome,
        targetUserId: target.id,
        emailAnterior: reqRow.old_email,
        novoEmail: reqRow.new_email,
        responsavel: approverLabel,
        motivoRejeicao: motivoRej,
        dataHoraIso: new Date().toISOString(),
      },
      userOverride: approver,
      ipOrigem,
    });

    return { ok: true };
  }

  const senhaOk = await checkOperatorPassword(approver.id, input.senhaAprovador);
  if (!senhaOk) {
    return {
      ok: false,
      status: 401,
      error: 'Senha do aprovador incorreta. Confirme sua senha atual para aprovar.',
    };
  }

  if (
    reqRow.new_email === MASTER_PROTECTED_EMAIL ||
    (await emailExistsGlobal(reqRow.new_email, target.id))
  ) {
    return { ok: false, status: 409, error: EMAIL_INDISPONIVEL_MSG };
  }

  const { rawToken, tokenHash } = generateSecureToken();
  const expiresAt = new Date(Date.now() + EMAIL_CHANGE_TTL_HOURS * 60 * 60 * 1000);

  const updated = await prisma.$executeRawUnsafe(
    `UPDATE public.fiorix_email_change_requests
     SET status = 'APPROVED_AWAITING_CONFIRMATION',
         token_hash = $3,
         expires_at = $4::timestamptz,
         approved_by_id = $5,
         approved_by_name = $6,
         approved_at = NOW()
     WHERE id = $1 AND tenant_id = $2 AND status = 'PENDING_APPROVAL'`,
    reqRow.id,
    approver.tenantId,
    tokenHash,
    expiresAt.toISOString(),
    approver.id,
    approverLabel,
  );
  if (Number(updated) === 0) {
    return { ok: false, status: 409, error: 'Solicitação já foi processada por outro administrador.' };
  }

  const [resConfirm] = await Promise.all([
    enviarEmailConfirmacaoTrocaEmail({
      tenantId: approver.tenantId,
      serventiaNome,
      destinatarioNome: target.name || target.email,
      novoEmail: reqRow.new_email,
      emailAnterior: reqRow.old_email,
      rawToken,
      exigeCpf: normalizarDigitosCpf(target.cpf).length === 11,
      expiraEm: expiresAt,
    }),
    enviarEmailAlertaSegurancaTrocaEmail({
      tenantId: approver.tenantId,
      serventiaNome,
      destinatarioNome: target.name || target.email,
      emailAnterior: reqRow.old_email,
      novoEmailMascarado: mascararEmailSeguro(reqRow.new_email),
      solicitanteNome: reqRow.requested_by_name,
      aprovadorNome: approverLabel,
    }),
  ]);

  await recordAuditLog({
    modulo: 'USUARIOS',
    acao: 'APROVACAO',
    registroId: target.id,
    registroDescricao: `Troca de e-mail de "${target.name || target.id}" aprovada (${reqRow.old_email} → ${reqRow.new_email}) por ${approverLabel} — serventia ${serventiaNome}`,
    detalhes: {
      evento: 'TROCA_EMAIL_ATIVA_APROVADA',
      requestId: reqRow.id,
      serventia: serventiaNome,
      targetUserId: target.id,
      emailAnterior: reqRow.old_email,
      novoEmail: reqRow.new_email,
      solicitante: reqRow.requested_by_name,
      aprovador: approverLabel,
      emailEnviado: resConfirm.success,
      dataHoraIso: new Date().toISOString(),
    },
    userOverride: approver,
    ipOrigem,
  });

  return {
    ok: true,
    emailEnviado: resConfirm.success,
    avisoEmail: resConfirm.success ? null : resConfirm.errorMessage,
  };
}

export async function cancelarSolicitacaoTrocaEmail(
  actor: AuthenticatedUser,
  requestId: string,
  ipOrigem: string | null,
): Promise<{ ok: boolean; status?: number; error?: string }> {
  const actorRole = String(actor.role || '').trim().toUpperCase();
  if (!PAPEIS_OPERADOR_ATIVACAO.has(actorRole)) {
    return { ok: false, status: 403, error: 'Sem permissão para cancelar solicitações.' };
  }
  await ensureAtivacaoAcessoTables();
  const serventiaNome = await getTenantName(actor.tenantId);

  const rows = await prisma.$queryRawUnsafe<
    Array<{ id: string; user_id: string; old_email: string; new_email: string; status: string; requested_by_id: string }>
  >(
    `SELECT id, user_id, old_email, new_email, status, requested_by_id
     FROM public.fiorix_email_change_requests
     WHERE id = $1 AND tenant_id = $2
     LIMIT 1`,
    requestId,
    actor.tenantId,
  );
  const row = rows[0];
  if (!row) return { ok: false, status: 404, error: 'Solicitação não encontrada.' };
  if (row.status !== 'PENDING_APPROVAL' && row.status !== 'APPROVED_AWAITING_CONFIRMATION') {
    return { ok: false, status: 409, error: 'Esta solicitação não pode mais ser cancelada.' };
  }
  if (
    actorRole === 'RH' &&
    row.requested_by_id !== actor.id
  ) {
    return { ok: false, status: 403, error: 'O perfil RH pode cancelar apenas solicitações criadas por ele.' };
  }

  await prisma.$executeRawUnsafe(
    `UPDATE public.fiorix_email_change_requests
     SET status = 'REVOKED',
         rejected_by_id = $3,
         rejected_reason = 'CANCELADA_PELO_OPERADOR'
     WHERE id = $1 AND tenant_id = $2`,
    row.id,
    actor.tenantId,
    actor.id,
  );

  await recordAuditLog({
    modulo: 'USUARIOS',
    acao: 'DESATIVACAO',
    registroId: row.user_id,
    registroDescricao: `Solicitação de troca de e-mail cancelada (${row.old_email} → ${row.new_email}) — serventia ${serventiaNome}`,
    detalhes: {
      evento: 'TROCA_EMAIL_CANCELADA',
      requestId: row.id,
      serventia: serventiaNome,
      emailAnterior: row.old_email,
      novoEmail: row.new_email,
      dataHoraIso: new Date().toISOString(),
    },
    userOverride: actor,
    ipOrigem,
  });

  return { ok: true };
}

/**
 * Endpoints públicos — Ativação de Acesso (/ativar-acesso)
 */
export async function consultarTokenAtivacao(rawToken: string): Promise<{
  ok: boolean;
  error?: string;
  colaboradorNome?: string;
  emailMascarado?: string;
  serventiaNome?: string;
  exigeCpf?: boolean;
  expiraEm?: string | null;
}> {
  const token = String(rawToken || '').trim();
  if (token.length < 20) {
    return { ok: false, error: 'Link de ativação inválido.' };
  }

  await ensureAtivacaoAcessoTables();
  const tokenHash = sha256Hex(token);
  const rows = await prisma.$queryRawUnsafe<
    Array<{
      id: string;
      tenant_id: string;
      user_id: string;
      email: string;
      status: string;
      expires_at: Date | string;
    }>
  >(
    `SELECT id, tenant_id, user_id, email, status, expires_at
     FROM public.fiorix_user_invites
     WHERE token_hash = $1
     LIMIT 1`,
    tokenHash,
  );
  const invite = rows[0];
  if (!invite) return { ok: false, error: 'Link de ativação inválido ou não encontrado.' };
  if (invite.status === 'REVOKED') {
    return {
      ok: false,
      error: 'Este convite foi invalidado porque um novo e-mail ou convite foi emitido.',
    };
  }
  if (invite.status === 'ACCEPTED') {
    return { ok: false, error: 'Este convite já foi utilizado. Acesse o sistema pela tela de login.' };
  }
  const expMs = new Date(String(invite.expires_at)).getTime();
  if (!Number.isFinite(expMs) || expMs <= Date.now()) {
    return { ok: false, error: 'Este link de ativação expirou. Solicite um novo convite ao RH.' };
  }

  const target = await findTargetUser(invite.user_id);
  if (!target || target.tenantId !== invite.tenant_id) {
    return { ok: false, error: 'Cadastro associado não encontrado.' };
  }
  const targetStatus = String(target.status ?? 'ativo').trim().toLowerCase();
  if (targetStatus === 'suspenso' || targetStatus === 'revogado' || targetStatus === 'inativo') {
    return {
      ok: false,
      error: 'Esta conta está suspensa, revogada ou inativa. Procure o RH.',
    };
  }
  if (normalizarEmailSeguro(target.email) !== normalizarEmailSeguro(invite.email)) {
    return { ok: false, error: 'Este convite foi invalidado após atualização de e-mail.' };
  }

  const serventiaNome = await getTenantName(invite.tenant_id);
  return {
    ok: true,
    colaboradorNome: target.name?.trim() || 'Colaborador',
    emailMascarado: mascararEmailSeguro(target.email),
    serventiaNome,
    exigeCpf: normalizarDigitosCpf(target.cpf).length === 11,
    expiraEm: toIso(invite.expires_at),
  };
}

export async function concluirAtivacaoConta(
  input: {
    rawToken: string;
    cpfConfirmacao?: string | null;
    novaSenha: string;
    confirmarSenha: string;
  },
  ipOrigem: string | null,
): Promise<{ ok: boolean; status?: number; error?: string }> {
  const rateKey = `invite-activate:${ipOrigem || 'unknown'}`;
  const lockout = await checkLoginLockout(rateKey);
  if (lockout.isLocked) {
    return {
      ok: false,
      status: 429,
      error: `Muitas tentativas inválidas. Aguarde ${lockout.remainingMinutes ?? 15} minuto(s).`,
    };
  }

  const token = String(input.rawToken || '').trim();
  if (token.length < 20) {
    await recordFailedLogin(rateKey);
    return { ok: false, status: 400, error: 'Link de ativação inválido.' };
  }

  const passCheck = validarSenhaAtivacao(input.novaSenha);
  if (!passCheck.valid) return { ok: false, status: 400, error: passCheck.error };
  if (input.novaSenha !== input.confirmarSenha) {
    return { ok: false, status: 400, error: 'As senhas informadas não coincidem.' };
  }

  await ensureAtivacaoAcessoTables();
  const tokenHash = sha256Hex(token);
  const rows = await prisma.$queryRawUnsafe<
    Array<{
      id: string;
      tenant_id: string;
      user_id: string;
      email: string;
      status: string;
      expires_at: Date | string;
    }>
  >(
    `SELECT id, tenant_id, user_id, email, status, expires_at
     FROM public.fiorix_user_invites
     WHERE token_hash = $1
     LIMIT 1`,
    tokenHash,
  );
  const invite = rows[0];
  if (!invite || invite.status !== 'PENDING') {
    await recordFailedLogin(rateKey);
    return { ok: false, status: 400, error: 'Este convite não está mais válido.' };
  }
  if (new Date(String(invite.expires_at)).getTime() <= Date.now()) {
    await recordFailedLogin(rateKey);
    return { ok: false, status: 400, error: 'Este convite expirou. Solicite novo envio ao RH.' };
  }

  const target = await findTargetUser(invite.user_id);
  if (!target || target.tenantId !== invite.tenant_id) {
    return { ok: false, status: 404, error: 'Cadastro não encontrado.' };
  }
  const targetStatusAntes = String(target.status ?? 'ativo').trim().toLowerCase();
  if (
    targetStatusAntes === 'suspenso' ||
    targetStatusAntes === 'revogado' ||
    targetStatusAntes === 'inativo'
  ) {
    return {
      ok: false,
      status: 403,
      error: 'Esta conta está suspensa, revogada ou inativa. Procure o RH.',
    };
  }
  if (normalizarEmailSeguro(target.email) !== normalizarEmailSeguro(invite.email)) {
    return { ok: false, status: 409, error: 'Este convite foi invalidado após atualização de e-mail.' };
  }

  if (!compararCpfCadastrado(input.cpfConfirmacao, target.cpf)) {
    await recordFailedLogin(rateKey);
    return { ok: false, status: 400, error: 'O CPF informado não confere com o cadastro.' };
  }

  const passwordHash = await bcrypt.hash(input.novaSenha, 12);
  const serventiaNome = await getTenantName(invite.tenant_id);

  await prisma.$transaction(async (tx) => {
    await tx.$executeRawUnsafe(
      `UPDATE public."User"
       SET "passwordHash" = $1, status = 'ativo', "updatedAt" = NOW()
       WHERE id = $2 AND "tenantId" = $3`,
      passwordHash,
      target.id,
      target.tenantId,
    );

    await tx.$executeRawUnsafe(
      `UPDATE public.fiorix_user_invites
       SET status = 'ACCEPTED', accepted_at = NOW()
       WHERE id = $1 AND status = 'PENDING'`,
      invite.id,
    );

    await tx.$executeRawUnsafe(
      `UPDATE public.fiorix_user_invites
       SET status = 'REVOKED',
           revoked_at = NOW(),
           revoked_reason = 'CONTA_ATIVADA'
       WHERE tenant_id = $1 AND user_id = $2 AND id <> $3 AND status = 'PENDING'`,
      invite.tenant_id,
      target.id,
      invite.id,
    );
  });

  if (targetStatusAntes === 'ativo') {
    await revokeAllUserSessions(target.id, { reason: 'password_updated_via_invite' });
  }
  await clearLoginAttempts(rateKey).catch(() => undefined);
  await clearLoginAttempts(target.email).catch(() => undefined);
  invalidateUserMetaCache(target.id);

  await recordAuditLog({
    modulo: 'USUARIOS',
    acao: 'ALTERACAO',
    registroId: target.id,
    registroDescricao: `Conta de "${target.name || target.email}" ativada pelo próprio titular — serventia ${serventiaNome}`,
    detalhes: {
      evento: 'CONTA_ATIVADA_PELO_TITULAR',
      serventia: serventiaNome,
      targetUserId: target.id,
      email: target.email,
      dataHoraIso: new Date().toISOString(),
    },
    userOverride: {
      id: target.id,
      name: target.name,
      email: target.email,
      role: target.role,
      tenantId: target.tenantId,
    },
    ipOrigem,
  });

  return { ok: true };
}

/**
 * Endpoints públicos — Confirmação de Troca de E-mail (/confirmar-email)
 */
export async function consultarTokenConfirmacaoEmail(rawToken: string): Promise<{
  ok: boolean;
  error?: string;
  colaboradorNome?: string;
  novoEmailMascarado?: string;
  serventiaNome?: string;
  exigeCpf?: boolean;
  expiraEm?: string | null;
}> {
  const token = String(rawToken || '').trim();
  if (token.length < 20) return { ok: false, error: 'Link de confirmação inválido.' };

  await ensureAtivacaoAcessoTables();
  const tokenHash = sha256Hex(token);
  const rows = await prisma.$queryRawUnsafe<
    Array<{
      id: string;
      tenant_id: string;
      user_id: string;
      new_email: string;
      status: string;
      expires_at: Date | string | null;
    }>
  >(
    `SELECT id, tenant_id, user_id, new_email, status, expires_at
     FROM public.fiorix_email_change_requests
     WHERE token_hash = $1
     LIMIT 1`,
    tokenHash,
  );
  const reqRow = rows[0];
  if (!reqRow) return { ok: false, error: 'Link de confirmação inválido ou não encontrado.' };
  if (reqRow.status === 'CONFIRMED') {
    return { ok: false, error: 'Esta alteração de e-mail já foi confirmada anteriormente.' };
  }
  if (reqRow.status !== 'APPROVED_AWAITING_CONFIRMATION') {
    return { ok: false, error: 'Esta solicitação foi cancelada ou substituída.' };
  }
  const expMs = reqRow.expires_at ? new Date(String(reqRow.expires_at)).getTime() : 0;
  if (!Number.isFinite(expMs) || expMs <= Date.now()) {
    return { ok: false, error: 'Este link de confirmação expirou. Solicite uma nova alteração ao RH.' };
  }

  const target = await findTargetUser(reqRow.user_id);
  if (!target || target.tenantId !== reqRow.tenant_id) {
    return { ok: false, error: 'Cadastro associado não encontrado.' };
  }
  const serventiaNome = await getTenantName(reqRow.tenant_id);
  return {
    ok: true,
    colaboradorNome: target.name?.trim() || 'Colaborador',
    novoEmailMascarado: mascararEmailSeguro(reqRow.new_email),
    serventiaNome,
    exigeCpf: normalizarDigitosCpf(target.cpf).length === 11,
    expiraEm: toIso(reqRow.expires_at),
  };
}

export async function concluirConfirmacaoTrocaEmail(
  input: {
    rawToken: string;
    cpfConfirmacao?: string | null;
  },
  ipOrigem: string | null,
): Promise<{ ok: boolean; status?: number; error?: string; novoEmail?: string }> {
  const rateKey = `email-confirm:${ipOrigem || 'unknown'}`;
  const lockout = await checkLoginLockout(rateKey);
  if (lockout.isLocked) {
    return {
      ok: false,
      status: 429,
      error: `Muitas tentativas inválidas. Aguarde ${lockout.remainingMinutes ?? 15} minuto(s).`,
    };
  }

  const token = String(input.rawToken || '').trim();
  if (token.length < 20) {
    await recordFailedLogin(rateKey);
    return { ok: false, status: 400, error: 'Link de confirmação inválido.' };
  }

  await ensureAtivacaoAcessoTables();
  const tokenHash = sha256Hex(token);
  const rows = await prisma.$queryRawUnsafe<
    Array<{
      id: string;
      tenant_id: string;
      user_id: string;
      old_email: string;
      new_email: string;
      status: string;
      expires_at: Date | string | null;
      requested_by_name: string;
      approved_by_name: string | null;
    }>
  >(
    `SELECT id, tenant_id, user_id, old_email, new_email, status, expires_at,
            requested_by_name, approved_by_name
     FROM public.fiorix_email_change_requests
     WHERE token_hash = $1
     LIMIT 1`,
    tokenHash,
  );
  const reqRow = rows[0];
  if (!reqRow || reqRow.status !== 'APPROVED_AWAITING_CONFIRMATION') {
    await recordFailedLogin(rateKey);
    return { ok: false, status: 400, error: 'Link de confirmação inválido ou já utilizado.' };
  }
  const expMs = reqRow.expires_at ? new Date(String(reqRow.expires_at)).getTime() : 0;
  if (!Number.isFinite(expMs) || expMs <= Date.now()) {
    await recordFailedLogin(rateKey);
    return { ok: false, status: 400, error: 'Este link de confirmação expirou.' };
  }

  const target = await findTargetUser(reqRow.user_id);
  if (!target || target.tenantId !== reqRow.tenant_id) {
    return { ok: false, status: 404, error: 'Cadastro não encontrado.' };
  }
  if (target.role === 'MASTER' || normalizarEmailSeguro(target.email) === MASTER_PROTECTED_EMAIL) {
    return { ok: false, status: 403, error: 'Conta MASTER protegida.' };
  }

  if (!compararCpfCadastrado(input.cpfConfirmacao, target.cpf)) {
    await recordFailedLogin(rateKey);
    return { ok: false, status: 400, error: 'O CPF informado não confere com o cadastro.' };
  }

  if (
    reqRow.new_email === MASTER_PROTECTED_EMAIL ||
    (await emailExistsGlobal(reqRow.new_email, target.id))
  ) {
    return { ok: false, status: 409, error: EMAIL_INDISPONIVEL_MSG };
  }

  const serventiaNome = await getTenantName(reqRow.tenant_id);
  const oldEmail = normalizarEmailSeguro(target.email);

  // Atualiza SOMENTE email e updatedAt — preserva senha, papel e 2FA (TOTP) intactos
  await prisma.$transaction(async (tx) => {
    const updatedUser = await tx.$executeRawUnsafe(
      `UPDATE public."User"
       SET email = $1, "updatedAt" = NOW()
       WHERE id = $2 AND "tenantId" = $3 AND role::text <> 'MASTER' AND LOWER(email) <> $4`,
      reqRow.new_email,
      target.id,
      reqRow.tenant_id,
      MASTER_PROTECTED_EMAIL,
    );
    if (Number(updatedUser) === 0) {
      throw new Error('Não foi possível atualizar o e-mail da conta.');
    }

    await tx.$executeRawUnsafe(
      `UPDATE public.fiorix_email_change_requests
       SET status = 'CONFIRMED', confirmed_at = NOW()
       WHERE id = $1 AND status = 'APPROVED_AWAITING_CONFIRMATION'`,
      reqRow.id,
    );

    await tx.$executeRawUnsafe(
      `UPDATE public.fiorix_user_invites
       SET status = 'REVOKED',
           revoked_at = NOW(),
           revoked_reason = 'EMAIL_ALTERADO_CONTA_ATIVA'
       WHERE tenant_id = $1 AND user_id = $2 AND status = 'PENDING'`,
      reqRow.tenant_id,
      target.id,
    );
  });

  await revokeAllUserSessions(target.id, { reason: 'email_changed' });
  invalidateUserMetaCache(target.id);
  await clearLoginAttempts(oldEmail).catch(() => undefined);
  await clearLoginAttempts(rateKey).catch(() => undefined);

  await recordAuditLog({
    modulo: 'USUARIOS',
    acao: 'ALTERACAO',
    registroId: target.id,
    registroDescricao: `E-mail de conta ativada alterado com confirmação do titular (${oldEmail} → ${reqRow.new_email}) — serventia ${serventiaNome}`,
    detalhes: {
      evento: 'TROCA_EMAIL_ATIVA_CONFIRMADA',
      requestId: reqRow.id,
      serventia: serventiaNome,
      targetUserId: target.id,
      emailAnterior: oldEmail,
      novoEmail: reqRow.new_email,
      solicitante: reqRow.requested_by_name,
      aprovador: reqRow.approved_by_name,
      sessoesRevogadas: true,
      totpPreservado: true,
      dataHoraIso: new Date().toISOString(),
    },
    userOverride: {
      id: target.id,
      name: target.name,
      email: reqRow.new_email,
      role: target.role,
      tenantId: target.tenantId,
    },
    ipOrigem,
  });

  return { ok: true, novoEmail: reqRow.new_email };
}

/**
 * Envio de convites de ativação em lote (máx. MAX_BATCH_INVITE_SIZE por requisição).
 * Reutiliza integralmente RBAC, isolamento multi-tenant, revogação e rate-limit de enviarOuReenviarConviteAtivacao.
 */
export async function enviarConvitesEmLote(
  actor: AuthenticatedUser,
  userIdsRaw: string[],
  ipOrigem: string | null,
): Promise<{
  ok: boolean;
  status?: number;
  error?: string;
  enviados?: number;
  falhasEntrega?: number;
  ignorados?: number;
  detalhes?: Array<{
    userId: string;
    nome: string;
    email: string;
    status: 'ENVIADO' | 'FALHA_ENTREGA' | 'IGNORADO';
    mensagem: string;
  }>;
}> {
  const actorRole = String(actor.role || '').trim().toUpperCase();
  if (!PAPEIS_OPERADOR_ATIVACAO.has(actorRole)) {
    return { ok: false, status: 403, error: 'Sem permissão para enviar convites em lote.' };
  }

  const uniqueIds = Array.from(
    new Set(userIdsRaw.map((id) => String(id ?? '').trim()).filter(Boolean)),
  );
  if (uniqueIds.length === 0) {
    return { ok: false, status: 400, error: 'Selecione ao menos um colaborador.' };
  }
  if (uniqueIds.length > MAX_BATCH_INVITE_SIZE) {
    return {
      ok: false,
      status: 400,
      error: `Limite máximo de ${MAX_BATCH_INVITE_SIZE} convites por lote para proteção do servidor de e-mail.`,
    };
  }

  await ensureAtivacaoAcessoTables();
  const serventiaNome = await getTenantName(actor.tenantId);

  let enviados = 0;
  let falhasEntrega = 0;
  let ignorados = 0;
  const detalhes: Array<{
    userId: string;
    nome: string;
    email: string;
    status: 'ENVIADO' | 'FALHA_ENTREGA' | 'IGNORADO';
    mensagem: string;
  }> = [];

  for (const userId of uniqueIds) {
    const target = await findTargetUser(userId);
    const nome = target?.name?.trim() || target?.email || userId;
    const email = target?.email || '—';

    if (!target || target.tenantId !== actor.tenantId) {
      ignorados += 1;
      detalhes.push({
        userId,
        nome,
        email,
        status: 'IGNORADO',
        mensagem: 'Colaborador não encontrado nesta serventia.',
      });
      continue;
    }

    const res = await enviarOuReenviarConviteAtivacao(actor, userId, ipOrigem);
    if (!res.ok) {
      ignorados += 1;
      detalhes.push({
        userId,
        nome,
        email,
        status: 'IGNORADO',
        mensagem: res.error || 'Não elegível para envio.',
      });
    } else if (res.emailEnviado) {
      enviados += 1;
      detalhes.push({
        userId,
        nome,
        email,
        status: 'ENVIADO',
        mensagem: 'Convite enviado com sucesso.',
      });
    } else {
      falhasEntrega += 1;
      detalhes.push({
        userId,
        nome,
        email,
        status: 'FALHA_ENTREGA',
        mensagem:
          sanitizarErroEntregaEmail(res.avisoEmail) || 'Falha na entrega pelo servidor de e-mail.',
      });
    }
  }

  await recordAuditLog({
    modulo: 'USUARIOS',
    acao: 'ALTERACAO',
    registroId: actor.tenantId,
    registroDescricao: `Envio de convites em lote concluído (${enviados} enviados, ${falhasEntrega} falhas de entrega, ${ignorados} ignorados) — serventia ${serventiaNome}`,
    detalhes: {
      evento: 'CONVITES_ATIVACAO_LOTE',
      serventia: serventiaNome,
      totalSolicitados: uniqueIds.length,
      enviados,
      falhasEntrega,
      ignorados,
      dataHoraIso: new Date().toISOString(),
    },
    userOverride: actor,
    ipOrigem,
  });

  return { ok: true, enviados, falhasEntrega, ignorados, detalhes };
}

/**
 * Envia link individual de recuperação de senha (uso único, 4h) para contas ativas.
 * Nunca envia senha por e-mail; bloqueia contas protegidas contra RH.
 */
export async function enviarLinkRecuperacaoSenha(
  actor: AuthenticatedUser,
  input: { userId: string; motivo: string },
  ipOrigem: string | null,
): Promise<{
  ok: boolean;
  status?: number;
  error?: string;
  emailEnviado?: boolean;
  avisoEmail?: string | null;
}> {
  const motivo = String(input.motivo || '').trim();
  if (motivo.length < MIN_MOTIVO_GESTAO_ACESSO_LENGTH) {
    return {
      ok: false,
      status: 400,
      error: `Informe uma justificativa com pelo menos ${MIN_MOTIVO_GESTAO_ACESSO_LENGTH} caracteres.`,
    };
  }

  await ensureAtivacaoAcessoTables();
  const target = await findTargetUser(input.userId);
  if (!target) return { ok: false, status: 404, error: 'Colaborador não encontrado.' };

  const estadoConta = classificarEstadoAtivacaoConta({
    statusUsuario: target.status,
    possuiConviteAceito: await hasAcceptedInvite(target.id),
  });
  const perm = avaliarPermissaoRecuperacaoSenha({
    actorId: actor.id,
    actorRole: String(actor.role),
    actorTenantId: actor.tenantId,
    targetId: target.id,
    targetRole: target.role,
    targetEmail: target.email,
    targetTenantId: target.tenantId,
    estadoConta,
  });
  if (!perm.permitido) {
    return {
      ok: false,
      status: perm.contaProtegida ? 403 : 409,
      error: perm.motivoBloqueio || 'Operação não permitida para este colaborador.',
    };
  }

  const rl = await checkPasswordResetRateLimit(actor.tenantId, target.id);
  if (!rl.permitido) {
    return { ok: false, status: 429, error: rl.motivo || 'Limite de envio atingido.' };
  }

  const serventiaNome = await getTenantName(actor.tenantId);
  const { rawToken, tokenHash } = generateSecureToken();
  const resetId = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + PASSWORD_RESET_TTL_HOURS * 60 * 60 * 1000);

  await prisma.$transaction(async (tx) => {
    await tx.$executeRawUnsafe(
      `UPDATE public.fiorix_password_reset_tokens
       SET status = 'REVOKED',
           revoked_at = NOW(),
           revoked_reason = 'NOVO_LINK_SOLICITADO'
       WHERE tenant_id = $1 AND user_id = $2 AND status = 'PENDING'`,
      actor.tenantId,
      target.id,
    );

    await tx.$executeRawUnsafe(
      `INSERT INTO public.fiorix_password_reset_tokens (
         id, tenant_id, user_id, email, token_hash, status, expires_at,
         requested_by_id, requested_by_name, motivo, created_at
       )
       VALUES ($1, $2, $3, $4, $5, 'PENDING', $6::timestamptz, $7, $8, $9, NOW())`,
      resetId,
      actor.tenantId,
      target.id,
      normalizarEmailSeguro(target.email),
      tokenHash,
      expiresAt.toISOString(),
      actor.id,
      actor.name || actor.email || 'Operador RH',
      motivo,
    );
  });

  const emailRes = await enviarEmailRecuperacaoSenha({
    tenantId: actor.tenantId,
    serventiaNome,
    destinatarioNome: target.name || target.email,
    destinatarioEmail: target.email,
    rawToken,
    exigeCpf: normalizarDigitosCpf(target.cpf).length === 11,
    expiraEm: expiresAt,
    solicitadoPorNome: actor.name || actor.email || 'RH',
  });

  await prisma
    .$executeRawUnsafe(
      `UPDATE public.fiorix_password_reset_tokens
       SET delivery_status = $2, delivery_error = $3
       WHERE id = $1`,
      resetId,
      emailRes.success ? 'SENT' : 'FAILED',
      emailRes.success ? null : sanitizarErroEntregaEmail(emailRes.errorMessage),
    )
    .catch(() => undefined);

  await recordAuditLog({
    modulo: 'USUARIOS',
    acao: 'ALTERACAO',
    registroId: target.id,
    registroDescricao: `Link de recuperação de senha enviado para ${target.email} — serventia ${serventiaNome}`,
    detalhes: {
      evento: 'RECUPERACAO_SENHA_SOLICITADA',
      serventia: serventiaNome,
      targetUserId: target.id,
      emailDestino: target.email,
      motivo,
      emailEnviado: emailRes.success,
      dataHoraIso: new Date().toISOString(),
    },
    userOverride: actor,
    ipOrigem,
  });

  return {
    ok: true,
    emailEnviado: emailRes.success,
    avisoEmail: emailRes.success ? null : emailRes.errorMessage,
  };
}

/**
 * Endpoints públicos — Recuperação de Senha (/recuperar-senha)
 */
export async function consultarTokenRecuperacaoSenha(rawToken: string): Promise<{
  ok: boolean;
  error?: string;
  colaboradorNome?: string;
  emailMascarado?: string;
  serventiaNome?: string;
  exigeCpf?: boolean;
  expiraEm?: string | null;
}> {
  const token = String(rawToken || '').trim();
  if (token.length < 20) {
    return { ok: false, error: 'Link de recuperação inválido.' };
  }

  await ensureAtivacaoAcessoTables();
  const tokenHash = sha256Hex(token);
  const rows = await prisma.$queryRawUnsafe<
    Array<{
      id: string;
      tenant_id: string;
      user_id: string;
      email: string;
      status: string;
      expires_at: Date | string;
    }>
  >(
    `SELECT id, tenant_id, user_id, email, status, expires_at
     FROM public.fiorix_password_reset_tokens
     WHERE token_hash = $1
     LIMIT 1`,
    tokenHash,
  );
  const resetRow = rows[0];
  if (!resetRow || resetRow.status !== 'PENDING') {
    return { ok: false, error: 'Este link de recuperação já foi utilizado ou invalidado.' };
  }
  if (new Date(String(resetRow.expires_at)).getTime() <= Date.now()) {
    return { ok: false, error: 'Este link de recuperação expirou. Solicite um novo ao RH.' };
  }

  const target = await findTargetUser(resetRow.user_id);
  if (!target || target.tenantId !== resetRow.tenant_id) {
    return { ok: false, error: 'Cadastro associado não encontrado.' };
  }
  if (String(target.status || 'ativo').trim().toLowerCase() !== 'ativo') {
    return { ok: false, error: 'Esta conta não está ativa para redefinição de senha.' };
  }
  if (normalizarEmailSeguro(target.email) !== normalizarEmailSeguro(resetRow.email)) {
    return { ok: false, error: 'Este link foi invalidado após alteração de e-mail.' };
  }

  const serventiaNome = await getTenantName(resetRow.tenant_id);
  return {
    ok: true,
    colaboradorNome: target.name?.trim() || 'Colaborador',
    emailMascarado: mascararEmailSeguro(target.email),
    serventiaNome,
    exigeCpf: normalizarDigitosCpf(target.cpf).length === 11,
    expiraEm: toIso(resetRow.expires_at),
  };
}

export async function concluirRecuperacaoSenha(
  input: {
    rawToken: string;
    cpfConfirmacao?: string | null;
    novaSenha: string;
    confirmarSenha: string;
  },
  ipOrigem: string | null,
): Promise<{ ok: boolean; status?: number; error?: string }> {
  const rateKey = `password-reset:${ipOrigem || 'unknown'}`;
  const lockout = await checkLoginLockout(rateKey);
  if (lockout.isLocked) {
    return {
      ok: false,
      status: 429,
      error: `Muitas tentativas inválidas. Aguarde ${lockout.remainingMinutes ?? 15} minuto(s).`,
    };
  }

  const token = String(input.rawToken || '').trim();
  if (token.length < 20) {
    await recordFailedLogin(rateKey);
    return { ok: false, status: 400, error: 'Link de recuperação inválido.' };
  }

  const passCheck = validarSenhaAtivacao(input.novaSenha);
  if (!passCheck.valid) return { ok: false, status: 400, error: passCheck.error };
  if (input.novaSenha !== input.confirmarSenha) {
    return { ok: false, status: 400, error: 'As senhas informadas não coincidem.' };
  }

  await ensureAtivacaoAcessoTables();
  const tokenHash = sha256Hex(token);
  const rows = await prisma.$queryRawUnsafe<
    Array<{
      id: string;
      tenant_id: string;
      user_id: string;
      email: string;
      status: string;
      expires_at: Date | string;
    }>
  >(
    `SELECT id, tenant_id, user_id, email, status, expires_at
     FROM public.fiorix_password_reset_tokens
     WHERE token_hash = $1
     LIMIT 1`,
    tokenHash,
  );
  const resetRow = rows[0];
  if (!resetRow || resetRow.status !== 'PENDING') {
    await recordFailedLogin(rateKey);
    return { ok: false, status: 400, error: 'Este link de recuperação não está mais válido.' };
  }
  if (new Date(String(resetRow.expires_at)).getTime() <= Date.now()) {
    await recordFailedLogin(rateKey);
    return { ok: false, status: 400, error: 'Este link expirou. Solicite um novo ao RH.' };
  }

  const target = await findTargetUser(resetRow.user_id);
  if (!target || target.tenantId !== resetRow.tenant_id) {
    return { ok: false, status: 404, error: 'Cadastro não encontrado.' };
  }
  if (String(target.status || 'ativo').trim().toLowerCase() !== 'ativo') {
    return { ok: false, status: 409, error: 'Esta conta não está ativa para redefinição de senha.' };
  }
  if (normalizarEmailSeguro(target.email) !== normalizarEmailSeguro(resetRow.email)) {
    return { ok: false, status: 409, error: 'Este link foi invalidado após alteração de e-mail.' };
  }

  if (!compararCpfCadastrado(input.cpfConfirmacao, target.cpf)) {
    await recordFailedLogin(rateKey);
    return { ok: false, status: 400, error: 'O CPF informado não confere com o cadastro.' };
  }

  const passwordHash = await bcrypt.hash(input.novaSenha, 12);
  const serventiaNome = await getTenantName(resetRow.tenant_id);

  await prisma.$transaction(async (tx) => {
    await tx.$executeRawUnsafe(
      `UPDATE public."User"
       SET "passwordHash" = $1, "updatedAt" = NOW()
       WHERE id = $2 AND "tenantId" = $3`,
      passwordHash,
      target.id,
      target.tenantId,
    );

    await tx.$executeRawUnsafe(
      `UPDATE public.fiorix_password_reset_tokens
       SET status = 'USED', used_at = NOW()
       WHERE id = $1 AND status = 'PENDING'`,
      resetRow.id,
    );

    await tx.$executeRawUnsafe(
      `UPDATE public.fiorix_password_reset_tokens
       SET status = 'REVOKED',
           revoked_at = NOW(),
           revoked_reason = 'SENHA_REDEFINIDA'
       WHERE tenant_id = $1 AND user_id = $2 AND id <> $3 AND status = 'PENDING'`,
      resetRow.tenant_id,
      target.id,
      resetRow.id,
    );
  });

  await revokeAllUserSessions(target.id, { reason: 'password_reset' });
  await clearLoginAttempts(rateKey).catch(() => undefined);
  await clearLoginAttempts(target.email).catch(() => undefined);
  invalidateUserMetaCache(target.id);

  await recordAuditLog({
    modulo: 'USUARIOS',
    acao: 'ALTERACAO',
    registroId: target.id,
    registroDescricao: `Senha redefinida pelo titular via link de recuperação — serventia ${serventiaNome}`,
    detalhes: {
      evento: 'RECUPERACAO_SENHA_CONCLUIDA',
      serventia: serventiaNome,
      targetUserId: target.id,
      email: target.email,
      sessoesRevogadas: true,
      totpPreservado: true,
      dataHoraIso: new Date().toISOString(),
    },
    userOverride: {
      id: target.id,
      name: target.name,
      email: target.email,
      role: target.role,
      tenantId: target.tenantId,
    },
    ipOrigem,
  });

  return { ok: true };
}

/**
 * Suspender, Revogar ou Restabelecer acesso pelo RH/ADMIN/MASTER com justificativa obrigatória,
 * revogação imediata de sessões e trilha de auditoria.
 */
export async function alterarStatusAcessoColaborador(
  actor: AuthenticatedUser,
  input: {
    userId: string;
    acao: AcaoStatusAcesso;
    motivo: string;
    autorizacaoRef?: string | null;
  },
  ipOrigem: string | null,
): Promise<{
  ok: boolean;
  status?: number;
  error?: string;
  novoStatus?: string;
}> {
  const actorRole = String(actor.role || '').trim().toUpperCase();
  const motivo = String(input.motivo || '').trim();
  const autorizacaoRef = String(input.autorizacaoRef || '').trim() || null;

  if (motivo.length < MIN_MOTIVO_GESTAO_ACESSO_LENGTH) {
    return {
      ok: false,
      status: 400,
      error: `Informe uma justificativa com pelo menos ${MIN_MOTIVO_GESTAO_ACESSO_LENGTH} caracteres.`,
    };
  }

  await ensureAtivacaoAcessoTables();
  const target = await findTargetUser(input.userId);
  if (!target) return { ok: false, status: 404, error: 'Colaborador não encontrado.' };

  const statusAnterior = String(target.status || 'ativo').trim().toLowerCase();
  const possuiConviteAceito = await hasAcceptedInvite(target.id);
  const estadoConta = classificarEstadoAtivacaoConta({
    statusUsuario: statusAnterior,
    possuiConviteAceito,
  });

  const perm = avaliarPermissaoAlterarStatusAcesso({
    actorId: actor.id,
    actorRole,
    actorTenantId: actor.tenantId,
    targetId: target.id,
    targetRole: target.role,
    targetEmail: target.email,
    targetTenantId: target.tenantId,
    estadoConta,
    acao: input.acao,
  });
  if (!perm.permitido) {
    return {
      ok: false,
      status: perm.contaProtegida ? 403 : 409,
      error: perm.motivoBloqueio || 'Operação não permitida para este colaborador.',
    };
  }

  // Para restabelecer após revogação/inativação, RH precisa informar referência de autorização
  if (
    input.acao === 'RESTABELECER' &&
    (estadoConta === 'REVOGADA' || estadoConta === 'INATIVA') &&
    actorRole === 'RH' &&
    (!autorizacaoRef || autorizacaoRef.length < 3)
  ) {
    return {
      ok: false,
      status: 400,
      error: 'Informe o responsável ou referência da autorização para restabelecer acesso revogado/inativo.',
    };
  }

  let novoStatus: string;
  if (input.acao === 'SUSPENDER') {
    novoStatus = 'suspenso';
  } else if (input.acao === 'REVOGAR') {
    novoStatus = 'revogado';
  } else {
    // RESTABELECER: nunca ativa diretamente quem foi convidado mas nunca definiu senha
    const [invRows, statsRows] = await Promise.all([
      prisma
        .$queryRawUnsafe<Array<{ existe: boolean }>>(
          `SELECT EXISTS (
             SELECT 1 FROM public.fiorix_user_invites
             WHERE tenant_id = $1 AND user_id = $2
           ) AS existe`,
          actor.tenantId,
          target.id,
        )
        .catch(() => [{ existe: false }]),
      prisma
        .$queryRawUnsafe<Array<{ first_login_at: Date | string | null }>>(
          `SELECT first_login_at FROM public.fiorix_user_access_stats WHERE user_id = $1 LIMIT 1`,
          target.id,
        )
        .catch(() => []),
    ]);
    const jaTeveConvite = Boolean(invRows[0]?.existe);
    const jaFezLogin = Boolean(statsRows[0]?.first_login_at);
    novoStatus =
      possuiConviteAceito || jaFezLogin || !jaTeveConvite ? 'ativo' : 'pendente_ativacao';
  }

  const serventiaNome = await getTenantName(actor.tenantId);

  await prisma.$transaction(async (tx) => {
    await tx.$executeRawUnsafe(
      `UPDATE public."User"
       SET status = $1, "updatedAt" = NOW()
       WHERE id = $2 AND "tenantId" = $3`,
      novoStatus,
      target.id,
      target.tenantId,
    );

    if (input.acao === 'SUSPENDER' || input.acao === 'REVOGAR') {
      const reasonCode =
        input.acao === 'SUSPENDER' ? 'CONTA_SUSPENSA' : 'CONTA_REVOGADA';
      await tx.$executeRawUnsafe(
        `UPDATE public.fiorix_user_invites
         SET status = 'REVOKED',
             revoked_at = NOW(),
             revoked_by_id = $3,
             revoked_reason = $4
         WHERE tenant_id = $1 AND user_id = $2 AND status = 'PENDING'`,
        actor.tenantId,
        target.id,
        actor.id,
        reasonCode,
      );
      await tx.$executeRawUnsafe(
        `UPDATE public.fiorix_password_reset_tokens
         SET status = 'REVOKED',
             revoked_at = NOW(),
             revoked_reason = $3
         WHERE tenant_id = $1 AND user_id = $2 AND status = 'PENDING'`,
        actor.tenantId,
        target.id,
        reasonCode,
      );
    }
  });

  if (input.acao === 'SUSPENDER' || input.acao === 'REVOGAR') {
    await revokeAllUserSessions(target.id, {
      reason: input.acao === 'SUSPENDER' ? 'account_suspended' : 'account_revoked',
    });
  }
  invalidateUserMetaCache(target.id);

  // Notificação informativa best-effort (não bloqueia a alteração de status)
  void enviarEmailAvisoStatusAcesso({
    tenantId: actor.tenantId,
    serventiaNome,
    destinatarioNome: target.name || target.email,
    destinatarioEmail: target.email,
    acao: input.acao,
  }).catch(() => undefined);

  await recordAuditLog({
    modulo: 'USUARIOS',
    acao: 'ALTERACAO',
    registroId: target.id,
    registroDescricao: `Acesso de "${target.name || target.email}" alterado (${statusAnterior} → ${novoStatus}, ação ${input.acao}) — serventia ${serventiaNome}`,
    detalhes: {
      evento: 'STATUS_ACESSO_ALTERADO',
      serventia: serventiaNome,
      targetUserId: target.id,
      email: target.email,
      acao: input.acao,
      statusAnterior,
      novoStatus,
      motivo,
      autorizacaoRef,
      sessoesRevogadas: input.acao === 'SUSPENDER' || input.acao === 'REVOGAR',
      dataHoraIso: new Date().toISOString(),
    },
    userOverride: actor,
    ipOrigem,
  });

  return { ok: true, novoStatus };
}

export async function prepararContasLegadasParaConvite(
  actor: AuthenticatedUser,
  input: { senhaOperador: string; userIds?: string[] },
  ipOrigem: string | null,
): Promise<{
  ok: boolean;
  status?: number;
  error?: string;
  preparadasCount?: number;
  colaboradoresPreparados?: Array<{ id: string; nome: string; email: string }>;
}> {
  const actorRole = String(actor.role || '').trim().toUpperCase();
  if (!PAPEIS_APROVADOR_TROCA_EMAIL.has(actorRole)) {
    return {
      ok: false,
      status: 403,
      error: 'Apenas ADMIN ou MASTER podem preparar contas legadas para o 1º convite.',
    };
  }

  const senhaOk = await checkOperatorPassword(actor.id, input.senhaOperador);
  if (!senhaOk) {
    return {
      ok: false,
      status: 403,
      error: 'Senha do administrador inválida. Confirme sua senha atual para prosseguir.',
    };
  }

  await ensureAtivacaoAcessoTables();

  const [users, acceptedRows, accessStatsRows, atividadeSet] = await Promise.all([
    prisma.$queryRawUnsafe<
      Array<{
        id: string;
        name: string | null;
        email: string;
        role: string;
        tenantId: string;
        status: string | null;
        totp_ativo: boolean | null;
      }>
    >(
      `SELECT
         id,
         name,
         email,
         role::text AS role,
         "tenantId",
         COALESCE(status, 'ativo') AS status,
         COALESCE("totpEnabled", false) AS totp_ativo
       FROM public."User"
       WHERE "tenantId" = $1`,
      actor.tenantId,
    ),
    prisma.$queryRawUnsafe<Array<{ user_id: string }>>(
      `SELECT DISTINCT user_id
       FROM public.fiorix_user_invites
       WHERE tenant_id = $1 AND status = 'ACCEPTED'`,
      actor.tenantId,
    ),
    prisma
      .$queryRawUnsafe<Array<{ user_id: string; first_login_at: Date | string | null }>>(
        `SELECT user_id, first_login_at
         FROM public.fiorix_user_access_stats
         WHERE tenant_id = $1 AND first_login_at IS NOT NULL`,
        actor.tenantId,
      )
      .catch(() => []),
    carregarUsuariosComAtividadeHistorica(actor.tenantId),
  ]);

  const acceptedSet = new Set(acceptedRows.map((r) => r.user_id));
  const firstLoginMap = new Map<string, Date | string | null>();
  for (const row of accessStatsRows) {
    firstLoginMap.set(row.user_id, row.first_login_at);
  }
  const filtroIds =
    input.userIds && input.userIds.length > 0 ? new Set(input.userIds) : null;

  const candidatas = users.filter((u) => {
    if (filtroIds && !filtroIds.has(u.id)) return false;
    return avaliarElegibilidadePreparacaoContaLegada({
      actorId: actor.id,
      actorRole,
      actorTenantId: actor.tenantId,
      targetId: u.id,
      targetRole: u.role,
      targetEmail: u.email,
      targetTenantId: u.tenantId,
      statusUsuario: u.status,
      possuiConviteAceito: acceptedSet.has(u.id),
      primeiroAcessoEm: firstLoginMap.get(u.id) ?? null,
      possuiAtividadeHistorica: atividadeSet.has(u.id),
      possuiTotpAtivo: Boolean(u.totp_ativo),
    }).elegivel;
  });

  if (candidatas.length === 0) {
    return {
      ok: false,
      status: 400,
      error: 'Nenhuma conta legada elegível encontrada para preparação.',
    };
  }

  // Gera hashes aleatórios fortes fora da transação (sem senha previsível antes da ativação)
  const preparacao = await Promise.all(
    candidatas.map(async (u) => ({
      user: u,
      randomPasswordHash: await bcrypt.hash(crypto.randomBytes(32).toString('base64url'), 10),
    })),
  );

  const efetivamentePreparadas: Array<{
    id: string;
    nome: string;
    email: string;
    role: string;
  }> = [];

  await prisma.$transaction(async (tx) => {
    for (const item of preparacao) {
      const updatedCount = await tx.$executeRawUnsafe(
        `UPDATE public."User"
         SET status = 'pendente_ativacao',
             "passwordHash" = $1,
             "updatedAt" = NOW()
         WHERE id = $2
           AND "tenantId" = $3
           AND LOWER(COALESCE(status, 'ativo')) = 'ativo'`,
        item.randomPasswordHash,
        item.user.id,
        actor.tenantId,
      );

      if (Number(updatedCount) > 0) {
        await tx.$executeRawUnsafe(
          `UPDATE public.fiorix_user_invites
           SET status = 'REVOKED',
               revoked_at = NOW(),
               revoked_by_id = $3,
               revoked_reason = 'PREPARACAO_CONTA_LEGADA'
           WHERE tenant_id = $1 AND user_id = $2 AND status = 'PENDING'`,
          actor.tenantId,
          item.user.id,
          actor.id,
        );
        efetivamentePreparadas.push({
          id: item.user.id,
          nome: item.user.name?.trim() || item.user.email,
          email: item.user.email,
          role: item.user.role,
        });
      }
    }
  });

  if (efetivamentePreparadas.length === 0) {
    return {
      ok: false,
      status: 400,
      error: 'Nenhuma conta pôde ser preparada no momento. Atualize a lista e tente novamente.',
    };
  }

  for (const u of efetivamentePreparadas) {
    await revokeAllUserSessions(u.id, { reason: 'legacy_account_prepared_for_invite' });
    invalidateUserMetaCache(u.id);
  }

  const serventiaNome = await getTenantName(actor.tenantId);

  await recordAuditLog({
    modulo: 'USUARIOS',
    acao: 'ALTERACAO',
    registroId: actor.tenantId,
    registroDescricao: `${efetivamentePreparadas.length} conta(s) legada(s) preparada(s) para 1º convite — serventia ${serventiaNome}`,
    detalhes: {
      evento: 'CONTAS_LEGADAS_PREPARADAS_CONVITE',
      serventia: serventiaNome,
      quantidade: efetivamentePreparadas.length,
      usuariosAfetados: efetivamentePreparadas.map((u) => ({
        id: u.id,
        email: u.email,
        role: u.role,
      })),
      dataHoraIso: new Date().toISOString(),
    },
    userOverride: actor,
    ipOrigem,
  });

  return {
    ok: true,
    preparadasCount: efetivamentePreparadas.length,
    colaboradoresPreparados: efetivamentePreparadas.map((u) => ({
      id: u.id,
      nome: u.nome,
      email: u.email,
    })),
  };
}
