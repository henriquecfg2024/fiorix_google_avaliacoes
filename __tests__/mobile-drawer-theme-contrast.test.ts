import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = process.cwd();

function readComponent(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

describe('Contraste e Tema Claro/Escuro — Drawer Mobile e Portais de Navegação', () => {
  it('FiorixTopbar.tsx não deixa bg-[#12141F] sem prefixo dark: e define contraste claro explícito', () => {
    const src = readComponent('src/components/layout/FiorixTopbar.tsx');

    // Nenhum fundo escuro fixo no rodapé do drawer sem dark:
    expect(src).not.toMatch(/(?<!dark:)bg-\[#12141F\]/);
    expect(src).toContain('dark:bg-[#12141F]');

    // Card de serventia e usuário com contraste claro + dark:
    expect(src).toContain('bg-slate-50/90');
    expect(src).toContain('text-slate-900 dark:text-slate-200');
    expect(src).toContain('text-slate-600 dark:text-slate-400/75');

    // Botão Busca rápida (Ctrl+K) com superfície clara explícita
    expect(src).toContain('border-cyan-500/40 bg-cyan-50');
    expect(src).toContain('text-cyan-700 dark:text-cyan-300');

    // Itens de navegação (Início, triggers de grupo e sub-itens) com contraste claro
    expect(src).toContain('text-slate-700 hover:bg-slate-100 hover:text-slate-900 dark:text-white/70');
    expect(src).toContain('text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-white/60');

    // Rodapé Minha Conta e Sair em tema claro + dark:
    expect(src).toContain('border-slate-200 bg-slate-50 dark:border-white/10 dark:bg-[#12141F]');
    expect(src).toContain('bg-white hover:bg-slate-100 text-slate-800');
    expect(src).toContain('bg-rose-50 hover:bg-rose-100 text-rose-700');
  });

  it('GlobalNotificationBell.tsx usa opacidades válidas no Tailwind v3.4 e superfícies claras', () => {
    const src = readComponent('src/components/layout/GlobalNotificationBell.tsx');

    expect(src).not.toMatch(/\/98\b/);
    expect(src).not.toMatch(/(?<!dark:)bg-\[#0B0F1A\]/);
    expect(src).toContain('bg-white');
    expect(src).toContain('dark:bg-[#0B0F1A]');
    expect(src).toContain('text-slate-900 dark:text-white');
    expect(src).toContain('border-slate-300 bg-white text-slate-700');
  });

  it('GlobalCommandPalette.tsx não deixa bg-[#0C111D] ou bg-[#080C16] sem prefixo dark:', () => {
    const src = readComponent('src/components/layout/GlobalCommandPalette.tsx');

    expect(src).not.toMatch(/(?<!dark:)bg-\[#0C111D\]/);
    expect(src).not.toMatch(/(?<!dark:)bg-\[#080C16\]/);
    expect(src).toContain('bg-white text-slate-900 shadow-2xl dark:border-white/15 dark:bg-[#0C111D]/95');
    expect(src).toContain('bg-slate-50 px-4 py-2 text-[10.5px] text-slate-600 dark:border-white/10 dark:bg-[#080C16]');
  });

  it('globals.css protege todos os portais Base UI no tema claro (html.light)', () => {
    const css = readComponent('src/app/globals.css');

    for (const slot of [
      '[data-slot="popover-content"]',
      '[data-slot="dialog-content"]',
      '[data-slot="sheet-content"]',
      '[data-slot="dropdown-menu-content"]',
      '[data-slot="select-content"]',
    ]) {
      expect(css).toContain(slot);
    }
    expect(css).toContain('html.light :is([data-slot="popover-content"]');
  });

  it('FiorixSidebar.tsx não deixa bg-[#12141F] sem prefixo dark: no popover recolhido', () => {
    const src = readComponent('src/components/layout/FiorixSidebar.tsx');

    expect(src).not.toMatch(/(?<!dark:)bg-\[#12141F\]/);
    expect(src).toContain('dark:bg-[#12141F]/95');
    expect(src).toContain('bg-white/95 border-slate-200 text-slate-900');
    expect(src).toContain('text-slate-900 dark:text-slate-200');
  });
});
