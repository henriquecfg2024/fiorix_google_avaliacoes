import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  MASTER_PROTECTED_EMAIL,
  MAX_DAILY_INVITES_PER_USER,
  avaliarPermissaoAprovarTrocaEmail,
  avaliarPermissaoGestaoEmailColaborador,
  avaliarRateLimitReenvio,
  classificarEstadoAtivacaoConta,
  compararCpfCadastrado,
  mascararCpfSeguro,
  mascararEmailSeguro,
  normalizarEmailSeguro,
  validarFormatoEmail,
  validarSenhaAtivacao,
} from '@/lib/rh/ativacao-acesso-engine';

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
    ]) {
      const apiSrc = fs.readFileSync(path.join(process.cwd(), rel), 'utf8');
      expect(apiSrc, rel).toContain('isSameOriginRequest');
    }
  });
});
