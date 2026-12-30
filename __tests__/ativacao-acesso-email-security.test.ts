import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/auth', () => ({ auth: vi.fn() }));
vi.mock('@/lib/prisma', () => ({ prisma: {} }));
import {
  MASTER_PROTECTED_EMAIL,
  MAX_DAILY_INVITES_PER_USER,
  MAX_DAILY_PASSWORD_RESETS_PER_USER,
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
  normalizarEmailSeguro,
  resolverSituacaoExibicaoAcesso,
  sanitizarErroEntregaEmail,
  validarFormatoEmail,
  validarSenhaAtivacao,
} from '@/lib/rh/ativacao-acesso-engine';
import { isBlockedAccountStatus } from '@/lib/auth-helpers';

describe('Ativação de Acesso & Correção de E-mail — motor puro e RBAC', () => {
  it('normaliza e valida formato de e-mail rigorosamente', () => {
    expect(normalizarEmailSeguro('  Maria.Silva@7RISP.com.br ')).toBe('maria.silva@7risp.com.br');
    expect(validarFormatoEmail('maria.silva@7risp.com.br').valid).toBe(true);
    expect(validarFormatoEmail('').valid).toBe(false);
    expect(validarFormatoEmail('sem-arroba.com').valid).toBe(false);
    expect(validarFormatoEmail('a..b@7risp.com.br').valid).toBe(false);
    expect(validarFormatoEmail('maria silva@7risp.com.br').valid).toBe(false);
    expect(validarFormatoEmail('maria@localhost').valid).toBe(false);
  });

  it('valida força mínima da senha de ativação', () => {
    expect(validarSenhaAtivacao('Abc12345').valid).toBe(true);
    expect(validarSenhaAtivacao('1234567').valid).toBe(false);
    expect(validarSenhaAtivacao('somenteletras').valid).toBe(false);
    expect(validarSenhaAtivacao('123456789').valid).toBe(false);
  });

  it('classifica corretamente estados da conta', () => {
    expect(classificarEstadoAtivacaoConta({ statusUsuario: 'inativo' })).toBe('INATIVA');
    expect(
      classificarEstadoAtivacaoConta({
        statusUsuario: 'pendente_ativacao',
        possuiConviteAceito: false,
      }),
    ).toBe('PENDENTE_ATIVACAO');
    expect(
      classificarEstadoAtivacaoConta({
        statusUsuario: 'pendente_ativacao',
        possuiConviteAceito: true,
      }),
    ).toBe('ATIVADA');
    expect(classificarEstadoAtivacaoConta({ statusUsuario: 'ativo' })).toBe('ATIVADA');
  });

  it('aplica matriz RBAC estrita: RH somente em COLABORADOR/USER/VISITANTE do mesmo tenant', () => {
    for (const targetRole of ['COLABORADOR', 'USER', 'VISITANTE']) {
      expect(
        avaliarPermissaoGestaoEmailColaborador({
          actorId: 'rh-1',
          actorRole: 'RH',
          actorTenantId: 'tenant-1',
          targetId: 'colab-1',
          targetRole,
          targetEmail: 'colab@7risp.com.br',
          targetTenantId: 'tenant-1',
          estadoConta: 'PENDENTE_ATIVACAO',
        }),
      ).toMatchObject({
        permitido: true,
        modo: 'CORRECAO_DIRETA_PENDENTE',
        contaProtegida: false,
      });

      expect(
        avaliarPermissaoGestaoEmailColaborador({
          actorId: 'rh-1',
          actorRole: 'RH',
          actorTenantId: 'tenant-1',
          targetId: 'colab-1',
          targetRole,
          targetEmail: 'colab@7risp.com.br',
          targetTenantId: 'tenant-1',
          estadoConta: 'ATIVADA',
        }),
      ).toMatchObject({
        permitido: true,
        modo: 'SOLICITACAO_DUPLA_ALCADA',
        contaProtegida: false,
      });
    }

    // Contas protegidas contra RH
    for (const targetRole of ['MASTER', 'ADMIN', 'SUBSTITUTO', 'FINANCEIRO', 'RH']) {
      expect(
        avaliarPermissaoGestaoEmailColaborador({
          actorId: 'rh-1',
          actorRole: 'RH',
          actorTenantId: 'tenant-1',
          targetId: 'prot-1',
          targetRole,
          targetEmail: 'prot@7risp.com.br',
          targetTenantId: 'tenant-1',
          estadoConta: 'PENDENTE_ATIVACAO',
        }),
      ).toMatchObject({ permitido: false, contaProtegida: true });
    }

    // MASTER protegido contra ADMIN e MASTER por esta tela
    expect(
      avaliarPermissaoGestaoEmailColaborador({
        actorId: 'admin-1',
        actorRole: 'ADMIN',
        actorTenantId: 'tenant-1',
        targetId: 'master-1',
        targetRole: 'USER',
        targetEmail: MASTER_PROTECTED_EMAIL,
        targetTenantId: 'tenant-1',
        estadoConta: 'PENDENTE_ATIVACAO',
      }),
    ).toMatchObject({ permitido: false, contaProtegida: true });

    // Cross-tenant sempre bloqueado
    expect(
      avaliarPermissaoGestaoEmailColaborador({
        actorId: 'master-1',
        actorRole: 'MASTER',
        actorTenantId: 'tenant-1',
        targetId: 'colab-2',
        targetRole: 'COLABORADOR',
        targetEmail: 'colab2@outro.com.br',
        targetTenantId: 'tenant-2',
        estadoConta: 'PENDENTE_ATIVACAO',
      }),
    ).toMatchObject({ permitido: false, contaProtegida: true });

    // Autoalteração sempre bloqueada
    expect(
      avaliarPermissaoGestaoEmailColaborador({
        actorId: 'admin-1',
        actorRole: 'ADMIN',
        actorTenantId: 'tenant-1',
        targetId: 'admin-1',
        targetRole: 'COLABORADOR',
        targetEmail: 'a@7risp.com.br',
        targetTenantId: 'tenant-1',
        estadoConta: 'ATIVADA',
      }),
    ).toMatchObject({ permitido: false, contaProtegida: true });

    // ADMIN não pode alterar outro ADMIN
    expect(
      avaliarPermissaoGestaoEmailColaborador({
        actorId: 'admin-1',
        actorRole: 'ADMIN',
        actorTenantId: 'tenant-1',
        targetId: 'admin-2',
        targetRole: 'ADMIN',
        targetEmail: 'admin2@7risp.com.br',
        targetTenantId: 'tenant-1',
        estadoConta: 'ATIVADA',
      }),
    ).toMatchObject({ permitido: false, contaProtegida: true });
  });

  it('impõe segregação de função na aprovação de troca de e-mail', () => {
    expect(
      avaliarPermissaoAprovarTrocaEmail({
        approverId: 'rh-1',
        approverRole: 'ADMIN',
        approverTenantId: 't1',
        requesterId: 'rh-1',
        targetRole: 'COLABORADOR',
        targetEmail: 'c@7risp.com.br',
        targetTenantId: 't1',
      }).permitido,
    ).toBe(false);

    expect(
      avaliarPermissaoAprovarTrocaEmail({
        approverId: 'rh-2',
        approverRole: 'RH',
        approverTenantId: 't1',
        requesterId: 'rh-1',
        targetRole: 'COLABORADOR',
        targetEmail: 'c@7risp.com.br',
        targetTenantId: 't1',
      }).permitido,
    ).toBe(false);

    expect(
      avaliarPermissaoAprovarTrocaEmail({
        approverId: 'admin-1',
        approverRole: 'ADMIN',
        approverTenantId: 't1',
        requesterId: 'rh-1',
        targetRole: 'COLABORADOR',
        targetEmail: 'c@7risp.com.br',
        targetTenantId: 't1',
      }).permitido,
    ).toBe(true);
  });

  it('valida comparação/mascaramento de CPF, mascaramento de e-mail e rate limit', () => {
    expect(compararCpfCadastrado('123.456.789-01', '12345678901')).toBe(true);
    expect(compararCpfCadastrado('12345678900', '12345678901')).toBe(false);
    expect(compararCpfCadastrado('', null)).toBe(true);
    expect(mascararCpfSeguro('12345678901')).toBe('***.456.789-**');
    expect(mascararEmailSeguro('henrique@7risp.com.br')).toBe('he***e@7risp.com.br');

    const now = Date.now();
    expect(
      avaliarRateLimitReenvio({
        ultimoEnvioEm: new Date(now - 20_000),
        enviosUltimas24h: 1,
        agoraMs: now,
      }).permitido,
    ).toBe(false);
    expect(
      avaliarRateLimitReenvio({
        ultimoEnvioEm: new Date(now - 120_000),
        enviosUltimas24h: MAX_DAILY_INVITES_PER_USER,
        agoraMs: now,
      }).permitido,
    ).toBe(false);
    expect(
      avaliarRateLimitReenvio({
        ultimoEnvioEm: new Date(now - 120_000),
        enviosUltimas24h: 2,
        agoraMs: now,
      }).permitido,
    ).toBe(true);
  });

  it('garante invariantes de segurança estáticas (hash SHA-256, RLS sem FORCE, zero DELETE, sessão revogada e 2FA preservado)', () => {
    const serverSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/lib/rh/ativacao-acesso-server.ts'),
      'utf8',
    );
    expect(serverSrc).toContain("createHash('sha256')");
    expect(serverSrc).toContain('ENABLE ROW LEVEL SECURITY');
    expect(serverSrc).not.toMatch(/FORCE\s+ROW\s+LEVEL\s+SECURITY/i);
    expect(serverSrc).toContain('REVOKE ALL ON TABLE public.%I FROM PUBLIC, anon, authenticated');
    expect(serverSrc).not.toMatch(/\.delete\s*\(/);
    expect(serverSrc).not.toMatch(/DELETE\s+FROM\s+public\.fiorix_user_invites/i);
    expect(serverSrc).toContain('revokeAllUserSessions');
    expect(serverSrc).toContain('recordAuditLog');
    expect(serverSrc).not.toMatch(/totpSecret\s*=/i);
    expect(serverSrc).not.toMatch(/totpEnabled\s*=/i);

    for (const rel of [
      'src/app/api/rh/ativacao-acesso/route.ts',
      'src/app/api/auth/ativar-acesso/route.ts',
      'src/app/api/auth/confirmar-email/route.ts',
      'src/app/api/auth/recuperar-senha/route.ts',
    ]) {
      const apiSrc = fs.readFileSync(path.join(process.cwd(), rel), 'utf8');
      expect(apiSrc, rel).toContain('isSameOriginRequest');
    }

    const authSrc = fs.readFileSync(path.join(process.cwd(), 'src/auth.ts'), 'utf8');
    expect(authSrc).toContain("accountStatus !== 'ativo'");
    expect(authSrc).toContain('fiorix_user_access_stats');

    expect(
      fs.existsSync(path.join(process.cwd(), 'src/app/recuperar-senha/page.tsx')),
    ).toBe(true);
  });

  it('cobre estados suspenso/revogado, situação de exibição, recuperação de senha, alteração de status e sanitização de erros', () => {
    expect(classificarEstadoAtivacaoConta({ statusUsuario: 'suspenso' })).toBe('SUSPENSA');
    expect(classificarEstadoAtivacaoConta({ statusUsuario: 'revogado' })).toBe('REVOGADA');
    expect(
      resolverSituacaoExibicaoAcesso({ estadoConta: 'PENDENTE_ATIVACAO', conviteStatus: null }),
    ).toBe('NAO_CONVIDADO');
    expect(
      resolverSituacaoExibicaoAcesso({
        estadoConta: 'PENDENTE_ATIVACAO',
        conviteStatus: 'PENDING',
        ultimoConviteDeliveryStatus: 'SENT',
      }),
    ).toBe('CONVITE_ENVIADO');
    expect(
      resolverSituacaoExibicaoAcesso({
        estadoConta: 'PENDENTE_ATIVACAO',
        conviteStatus: 'PENDING',
        ultimoConviteDeliveryStatus: 'FAILED',
      }),
    ).toBe('ERRO_ENVIO');
    expect(
      resolverSituacaoExibicaoAcesso({
        estadoConta: 'PENDENTE_ATIVACAO',
        conviteStatus: 'EXPIRED',
      }),
    ).toBe('CONVITE_EXPIRADO');
    expect(resolverSituacaoExibicaoAcesso({ estadoConta: 'ATIVADA' })).toBe('ATIVO');
    expect(resolverSituacaoExibicaoAcesso({ estadoConta: 'SUSPENSA' })).toBe('SUSPENSO');
    expect(resolverSituacaoExibicaoAcesso({ estadoConta: 'REVOGADA' })).toBe('REVOGADO');

    // isBlockedAccountStatus: apenas 'ativo' passa
    expect(isBlockedAccountStatus('ativo')).toBe(false);
    expect(isBlockedAccountStatus('ATIVO')).toBe(false);
    expect(isBlockedAccountStatus('inativo')).toBe(true);
    expect(isBlockedAccountStatus('suspenso')).toBe(true);
    expect(isBlockedAccountStatus('revogado')).toBe(true);
    expect(isBlockedAccountStatus('pendente_ativacao')).toBe(true);

    // Recuperação de senha
    expect(
      avaliarPermissaoRecuperacaoSenha({
        actorId: 'rh-1',
        actorRole: 'RH',
        actorTenantId: 't1',
        targetId: 'colab-1',
        targetRole: 'COLABORADOR',
        targetEmail: 'c@7risp.com.br',
        targetTenantId: 't1',
        estadoConta: 'ATIVADA',
      }).permitido,
    ).toBe(true);
    expect(
      avaliarPermissaoRecuperacaoSenha({
        actorId: 'rh-1',
        actorRole: 'RH',
        actorTenantId: 't1',
        targetId: 'colab-1',
        targetRole: 'COLABORADOR',
        targetEmail: 'c@7risp.com.br',
        targetTenantId: 't1',
        estadoConta: 'PENDENTE_ATIVACAO',
      }).permitido,
    ).toBe(false);
    expect(
      avaliarPermissaoRecuperacaoSenha({
        actorId: 'rh-1',
        actorRole: 'RH',
        actorTenantId: 't1',
        targetId: 'adm-1',
        targetRole: 'ADMIN',
        targetEmail: 'adm@7risp.com.br',
        targetTenantId: 't1',
        estadoConta: 'ATIVADA',
      }),
    ).toMatchObject({ permitido: false, contaProtegida: true });
    expect(
      avaliarPermissaoRecuperacaoSenha({
        actorId: 'adm-1',
        actorRole: 'ADMIN',
        actorTenantId: 't1',
        targetId: 'colab-2',
        targetRole: 'COLABORADOR',
        targetEmail: 'c2@outro.com.br',
        targetTenantId: 't2',
        estadoConta: 'ATIVADA',
      }),
    ).toMatchObject({ permitido: false, contaProtegida: true });

    // Alteração de status de acesso
    expect(
      avaliarPermissaoAlterarStatusAcesso({
        actorId: 'rh-1',
        actorRole: 'RH',
        actorTenantId: 't1',
        targetId: 'colab-1',
        targetRole: 'COLABORADOR',
        targetEmail: 'c@7risp.com.br',
        targetTenantId: 't1',
        estadoConta: 'ATIVADA',
        acao: 'SUSPENDER',
      }).permitido,
    ).toBe(true);
    expect(
      avaliarPermissaoAlterarStatusAcesso({
        actorId: 'rh-1',
        actorRole: 'RH',
        actorTenantId: 't1',
        targetId: 'colab-1',
        targetRole: 'COLABORADOR',
        targetEmail: 'c@7risp.com.br',
        targetTenantId: 't1',
        estadoConta: 'REVOGADA',
        acao: 'RESTABELECER',
      }).permitido,
    ).toBe(true);
    expect(
      avaliarPermissaoAlterarStatusAcesso({
        actorId: 'rh-1',
        actorRole: 'RH',
        actorTenantId: 't1',
        targetId: 'sub-1',
        targetRole: 'SUBSTITUTO',
        targetEmail: 's@7risp.com.br',
        targetTenantId: 't1',
        estadoConta: 'ATIVADA',
        acao: 'REVOGAR',
      }),
    ).toMatchObject({ permitido: false, contaProtegida: true });
    expect(
      avaliarPermissaoAlterarStatusAcesso({
        actorId: 'adm-1',
        actorRole: 'ADMIN',
        actorTenantId: 't1',
        targetId: 'adm-1',
        targetRole: 'COLABORADOR',
        targetEmail: 'a@7risp.com.br',
        targetTenantId: 't1',
        estadoConta: 'ATIVADA',
        acao: 'REVOGAR',
      }),
    ).toMatchObject({ permitido: false, contaProtegida: true });

    // Rate limit de recuperação de senha
    const now = Date.now();
    expect(
      avaliarRateLimitRecuperacaoSenha({
        ultimoEnvioEm: new Date(now - 10_000),
        enviosUltimas24h: 1,
        agoraMs: now,
      }).permitido,
    ).toBe(false);
    expect(
      avaliarRateLimitRecuperacaoSenha({
        ultimoEnvioEm: new Date(now - 120_000),
        enviosUltimas24h: MAX_DAILY_PASSWORD_RESETS_PER_USER,
        agoraMs: now,
      }).permitido,
    ).toBe(false);

    // Sanitização de erro de entrega de e-mail
    const rawErr =
      'Falha SMTP: Bearer sk_live_abc123 token=secret456 https://user:pass@smtp.example.com';
    const cleanErr = sanitizarErroEntregaEmail(rawErr) ?? '';
    expect(cleanErr).not.toContain('sk_live_abc123');
    expect(cleanErr).not.toContain('secret456');
    expect(cleanErr).not.toContain('user:pass');
    expect(cleanErr.length).toBeLessThanOrEqual(240);
  });

  it('garante elegibilidade estrita para preparação de contas legadas para 1º convite (ADMIN/MASTER)', () => {
    const base = {
      actorId: 'admin-1',
      actorRole: 'ADMIN',
      actorTenantId: 't1',
      targetId: 'colab-1',
      targetRole: 'COLABORADOR',
      targetEmail: 'colab1@7risp.com.br',
      targetTenantId: 't1',
      statusUsuario: 'ativo',
      possuiConviteAceito: false,
      primeiroAcessoEm: null,
      possuiAtividadeHistorica: false,
      possuiTotpAtivo: false,
    };

    // Permite ADMIN e MASTER em contas operacionais sem uso
    for (const actorRole of ['ADMIN', 'MASTER']) {
      for (const targetRole of ['COLABORADOR', 'USER', 'VISITANTE']) {
        expect(
          avaliarElegibilidadePreparacaoContaLegada({ ...base, actorRole, targetRole }),
        ).toEqual({ elegivel: true, motivoBloqueio: null });
      }
    }

    // Bloqueia RH e demais perfis não-aprovadores
    for (const actorRole of ['RH', 'SUBSTITUTO', 'FINANCEIRO', 'COLABORADOR', 'USER']) {
      expect(
        avaliarElegibilidadePreparacaoContaLegada({ ...base, actorRole }).elegivel,
      ).toBe(false);
    }

    // Bloqueia perfis protegidos e e-mail MASTER protegido
    for (const targetRole of ['MASTER', 'ADMIN', 'RH', 'SUBSTITUTO', 'FINANCEIRO']) {
      expect(
        avaliarElegibilidadePreparacaoContaLegada({ ...base, targetRole }).elegivel,
      ).toBe(false);
    }
    expect(
      avaliarElegibilidadePreparacaoContaLegada({
        ...base,
        targetEmail: MASTER_PROTECTED_EMAIL,
      }).elegivel,
    ).toBe(false);

    // Bloqueia cross-tenant e autoaplicação
    expect(
      avaliarElegibilidadePreparacaoContaLegada({ ...base, targetTenantId: 't2' }).elegivel,
    ).toBe(false);
    expect(
      avaliarElegibilidadePreparacaoContaLegada({ ...base, targetId: 'admin-1' }).elegivel,
    ).toBe(false);

    // Bloqueia contas com uso prévio, 2FA ou status diferente de 'ativo'
    expect(
      avaliarElegibilidadePreparacaoContaLegada({
        ...base,
        primeiroAcessoEm: '2026-12-01T10:00:00.000Z',
      }).elegivel,
    ).toBe(false);
    expect(
      avaliarElegibilidadePreparacaoContaLegada({ ...base, possuiConviteAceito: true }).elegivel,
    ).toBe(false);
    expect(
      avaliarElegibilidadePreparacaoContaLegada({ ...base, possuiAtividadeHistorica: true })
        .elegivel,
    ).toBe(false);
    expect(
      avaliarElegibilidadePreparacaoContaLegada({ ...base, possuiTotpAtivo: true }).elegivel,
    ).toBe(false);
    for (const statusUsuario of ['pendente_ativacao', 'suspenso', 'revogado', 'inativo']) {
      expect(
        avaliarElegibilidadePreparacaoContaLegada({ ...base, statusUsuario }).elegivel,
      ).toBe(false);
    }
  });

  it('permite enviar/reenviar convite para contas PENDENTE_ATIVACAO e ATIVADA respeitando RBAC', () => {
    for (const actorRole of ['RH', 'ADMIN', 'MASTER']) {
      for (const targetRole of ['COLABORADOR', 'USER', 'VISITANTE']) {
        for (const estadoConta of ['PENDENTE_ATIVACAO', 'ATIVADA'] as const) {
          expect(
            avaliarPermissaoEnviarConviteAtivacao({
              actorId: 'op-1',
              actorRole,
              actorTenantId: 't1',
              targetId: 'colab-1',
              targetRole,
              targetEmail: 'colab@7risp.com.br',
              targetTenantId: 't1',
              estadoConta,
            }),
          ).toMatchObject({ permitido: true, contaProtegida: false });
        }
      }
    }

    // Bloqueia contas suspensas, revogadas e inativas
    for (const estadoConta of ['SUSPENSA', 'REVOGADA', 'INATIVA'] as const) {
      expect(
        avaliarPermissaoEnviarConviteAtivacao({
          actorId: 'admin-1',
          actorRole: 'ADMIN',
          actorTenantId: 't1',
          targetId: 'colab-1',
          targetRole: 'COLABORADOR',
          targetEmail: 'colab@7risp.com.br',
          targetTenantId: 't1',
          estadoConta,
        }),
      ).toMatchObject({ permitido: false, contaProtegida: false });
    }

    // Bloqueia RH em perfis protegidos
    for (const targetRole of ['ADMIN', 'MASTER', 'SUBSTITUTO', 'FINANCEIRO', 'RH']) {
      expect(
        avaliarPermissaoEnviarConviteAtivacao({
          actorId: 'rh-1',
          actorRole: 'RH',
          actorTenantId: 't1',
          targetId: 'prot-1',
          targetRole,
          targetEmail: 'prot@7risp.com.br',
          targetTenantId: 't1',
          estadoConta: 'ATIVADA',
        }),
      ).toMatchObject({ permitido: false, contaProtegida: true });
    }

    // Bloqueia ADMIN em outro ADMIN/MASTER, cross-tenant, autoenvio e e-mail MASTER protegido
    expect(
      avaliarPermissaoEnviarConviteAtivacao({
        actorId: 'admin-1',
        actorRole: 'ADMIN',
        actorTenantId: 't1',
        targetId: 'admin-2',
        targetRole: 'ADMIN',
        targetEmail: 'admin2@7risp.com.br',
        targetTenantId: 't1',
        estadoConta: 'ATIVADA',
      }),
    ).toMatchObject({ permitido: false, contaProtegida: true });
    expect(
      avaliarPermissaoEnviarConviteAtivacao({
        actorId: 'admin-1',
        actorRole: 'ADMIN',
        actorTenantId: 't1',
        targetId: 'colab-2',
        targetRole: 'COLABORADOR',
        targetEmail: 'c2@outro.com.br',
        targetTenantId: 't2',
        estadoConta: 'ATIVADA',
      }),
    ).toMatchObject({ permitido: false, contaProtegida: true });
    expect(
      avaliarPermissaoEnviarConviteAtivacao({
        actorId: 'admin-1',
        actorRole: 'ADMIN',
        actorTenantId: 't1',
        targetId: 'admin-1',
        targetRole: 'COLABORADOR',
        targetEmail: 'a@7risp.com.br',
        targetTenantId: 't1',
        estadoConta: 'ATIVADA',
      }),
    ).toMatchObject({ permitido: false, contaProtegida: true });
    expect(
      avaliarPermissaoEnviarConviteAtivacao({
        actorId: 'master-1',
        actorRole: 'MASTER',
        actorTenantId: 't1',
        targetId: 'm-prot',
        targetRole: 'USER',
        targetEmail: MASTER_PROTECTED_EMAIL,
        targetTenantId: 't1',
        estadoConta: 'ATIVADA',
      }),
    ).toMatchObject({ permitido: false, contaProtegida: true });
  });
});
