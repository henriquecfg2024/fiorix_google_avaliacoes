import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const root = process.cwd();
const read = (rel: string) => fs.readFileSync(path.join(root, rel), 'utf8');

describe('Marca vetorial FIORIX (<FiorixBrandLogo /> e <FiorixLogoIcon />)', () => {
  it('renderiza FiorixLogoIcon em SVG vetorial com IDs únicos via useId sem PNG rasterizado', () => {
    const src = read('src/components/layout/FiorixLogoIcon.tsx');
    expect(src).toContain("'use client'");
    expect(src).toContain('useId');
    expect(src).toContain('<svg');
    expect(src).toContain('viewBox="0 0 100 100"');
    expect(src).toContain('linearGradient');
    expect(src).not.toContain('/icon-fiorix.png');
  });

  it('suporta variantes auto (claro+escuro), light e dark protegida contra overrides globais', () => {
    const src = read('src/components/layout/FiorixBrandLogo.tsx');
    expect(src).toContain('text-slate-900 dark:text-slate-50');
    expect(src).toContain('text-emerald-700 dark:text-emerald-400');
    expect(src).toContain("variant === 'dark' ? 'dark-locked' : undefined");
    expect(src).toContain('aria-label="FIORIX Gestão de Qualidade"');
    expect(src).not.toContain('/logo-fiorix.png');
  });

  it('substitui o PNG opaco /logo-fiorix.png em todos os pontos de exibição da marca', () => {
    const callSites = [
      'src/components/layout/FiorixSidebar.tsx',
      'src/components/layout/FiorixTopbar.tsx',
      'src/components/agenda/WelcomeLoginModal.tsx',
      'src/app/login/page.tsx',
    ];
    for (const rel of callSites) {
      const src = read(rel);
      expect(src, rel).toContain('FiorixBrandLogo');
      expect(src, rel).not.toContain('/logo-fiorix.png');
    }
  });
});
