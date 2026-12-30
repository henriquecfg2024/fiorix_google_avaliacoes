import { describe, expect, it } from 'vitest';
import {
  renderEmailConviteAtivacaoHtml,
  resolverBaseUrlEmailTransacional,
} from '@/lib/rh/ativacao-acesso-email';

describe('ativacao-acesso-email — resolução de URL e template Outlook-safe', () => {
  describe('resolverBaseUrlEmailTransacional', () => {
    it('ignora domínio legado *.vercel.app em produção e usa https://fiorix.app', () => {
      expect(
        resolverBaseUrlEmailTransacional({
          NEXT_PUBLIC_APP_URL: 'https://fiorix-omega.vercel.app',
          AUTH_URL: 'https://fiorix-omega.vercel.app',
          NEXTAUTH_URL: 'https://fiorix-omega.vercel.app',
          VERCEL_ENV: 'production',
        }),
      ).toBe('https://fiorix.app');
    });

    it('mantém https://fiorix.app quando configurado', () => {
      expect(
        resolverBaseUrlEmailTransacional({
          NEXT_PUBLIC_APP_URL: 'https://fiorix.app/',
          VERCEL_ENV: 'production',
        }),
      ).toBe('https://fiorix.app');
    });

    it('prioriza FIORIX_PUBLIC_APP_URL sobre NEXT_PUBLIC_APP_URL', () => {
      expect(
        resolverBaseUrlEmailTransacional({
          FIORIX_PUBLIC_APP_URL: 'https://fiorix.app',
          NEXT_PUBLIC_APP_URL: 'https://fiorix-omega.vercel.app',
          VERCEL_ENV: 'production',
        }),
      ).toBe('https://fiorix.app');
    });

    it('mantém http://localhost:3000 em desenvolvimento local', () => {
      expect(
        resolverBaseUrlEmailTransacional({
          NEXT_PUBLIC_APP_URL: 'http://localhost:3000',
        }),
      ).toBe('http://localhost:3000');
    });

    it('permite *.vercel.app apenas quando VERCEL_ENV=preview', () => {
      expect(
        resolverBaseUrlEmailTransacional({
          NEXT_PUBLIC_APP_URL: 'https://fiorix-preview-abc.vercel.app',
          VERCEL_ENV: 'preview',
        }),
      ).toBe('https://fiorix-preview-abc.vercel.app');
    });
  });

  describe('renderEmailConviteAtivacaoHtml', () => {
    const baseParams = {
      serventiaNome: '7º Oficial de Registro de Imóveis de São Paulo',
      destinatarioNome: 'Henrique Cesar Ferreira Gama',
      destinatarioEmail: 'henrique@7risp.com.br',
      baseUrl: 'https://fiorix.app',
      activationUrl: 'https://fiorix.app/ativar-acesso?token=abc123',
      exigeCpf: true,
      validadeLabel: '31/12/2026, 18:05',
    };

    it('gera HTML compatível com Outlook Desktop sem linear-gradient nem rgba', () => {
      const html = renderEmailConviteAtivacaoHtml(baseParams);

      expect(html).toContain('bgcolor="#0f172a"');
      expect(html).toContain('bgcolor="#4f46e5"');
      expect(html).toContain('v:roundrect');
      expect(html).toContain("'Segoe UI'");
      expect(html).toContain('henrique@7risp.com.br');
      expect(html).toContain('https://fiorix.app');
      expect(html).toContain('Ativar meu acesso');
      expect(html).toContain('1. Seguro e individual');
      expect(html).toContain('2. Senha pessoal criada por você');
      expect(html).toContain('3. Prazo de ativação (24 horas)');
      expect(html).toContain('DADOS DO SEU ACESSO');
      expect(html.toLowerCase()).not.toContain('linear-gradient');
      expect(html.toLowerCase()).not.toContain('rgba(');
    });

    it('escapa caracteres HTML maliciosos no nome do colaborador e da serventia', () => {
      const html = renderEmailConviteAtivacaoHtml({
        ...baseParams,
        serventiaNome: 'Cartório & <script>alert("xss")</script>',
        destinatarioNome: 'Ana <img src=x onerror=alert(1)> & Silva',
      });

      expect(html).not.toContain('<script>alert("xss")</script>');
      expect(html).not.toContain('<img src=x onerror=alert(1)>');
      expect(html).toContain('&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;');
      expect(html).toContain('&lt;img src=x onerror=alert(1)&gt; &amp; Silva');
    });

    it('menciona confirmação de CPF apenas quando exigeCpf=true', () => {
      const comCpf = renderEmailConviteAtivacaoHtml({ ...baseParams, exigeCpf: true });
      const semCpf = renderEmailConviteAtivacaoHtml({ ...baseParams, exigeCpf: false });

      expect(comCpf).toContain('confirmação do seu CPF cadastrado');
      expect(semCpf).not.toContain('confirmação do seu CPF cadastrado');
    });
  });
});
