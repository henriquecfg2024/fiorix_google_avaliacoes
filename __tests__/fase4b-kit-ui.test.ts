import { describe, expect, it } from 'vitest';
import fs from 'fs';
import path from 'path';
import { buildCsvContent, sanitizeCsvFilename } from '@/lib/export/csv-download';
import { resolveStatusVisual, STATUS_TONE_CLASSES } from '@/lib/ui/status-map';
import { describeFreshness } from '@/lib/ui/freshness';
import {
  FIORIX_THEME_STORAGE_KEY,
  LEGACY_MINHA_MESA_THEME_KEY,
  getNextThemeMode,
  normalizeThemeMode,
  resolveInitialThemeFromStorage,
} from '@/lib/ui/theme';

describe('Fase 4B — Exportação CSV segura (CWE-1236)', () => {
  it('neutraliza fórmulas, escapa aspas e preserva números negativos', () => {
    const csv = buildCsvContent(
      ['Nome', 'Valor', 'Obs'],
      [
        ['=HYPERLINK("http://x")', -42.5, 'diz "oi"'],
        ['+SOMA(A1)', '-12,30', '@cmd'],
      ]
    );
    expect(csv.startsWith('\uFEFF')).toBe(true);
    const lines = csv.slice(1).split('\r\n');
    expect(lines[0]).toBe('"Nome";"Valor";"Obs"');
    expect(lines[1]).toBe(`"'=HYPERLINK(""http://x"")";"-42.5";"diz ""oi"""`);
    expect(lines[2]).toBe(`"'+SOMA(A1)";"-12,30";"'@cmd"`);
  });

  it('respeita delimitador vírgula e opção sem BOM', () => {
    const csv = buildCsvContent(['A', 'B'], [[1, 'x']], { delimiter: ',', bom: false });
    expect(csv).toBe('"A","B"\r\n"1","x"');
  });

  it('sanitiza nomes de arquivo', () => {
    expect(sanitizeCsvFilename('Serviços Recepção/2026')).toBe('Servicos_Recepcao_2026.csv');
    expect(sanitizeCsvFilename('metas.csv')).toBe('metas.csv');
    expect(sanitizeCsvFilename('../../etc')).toBe('etc.csv');
    expect(sanitizeCsvFilename('')).toBe('exportacao.csv');
  });

  it('nenhuma das telas migradas monta CSV manualmente sem escape', () => {
    const migrated = [
      'src/app/(dashboard)/bi/produtividade/page.tsx',
      'src/app/preview-recepcao/page.tsx',
      'src/components/bi/QualidadeDashboardClient.tsx',
      'src/components/bi/MetasDashboardClient.tsx',
    ];
    for (const rel of migrated) {
      const src = fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');
      expect(src, rel).toContain('downloadCsvFile');
      expect(src, rel).not.toMatch(/data:text\/csv/);
      expect(src, rel).not.toMatch(/headers\.join\(["'][;,]["']\)/);
    }
  });
});

describe('Fase 4B — Mapa único de status', () => {
  it('resolve tons iguais para significados equivalentes', () => {
    expect(resolveStatusVisual('HEALTHY').tone).toBe('success');
    expect(resolveStatusVisual('Em dia').tone).toBe('success');
    expect(resolveStatusVisual('Entregue com Atraso').tone).toBe('warning');
    expect(resolveStatusVisual('ATTENTION').label).toBe('Atenção');
    expect(resolveStatusVisual('atrasado').tone).toBe('danger');
    expect(resolveStatusVisual('CRITICAL').tone).toBe('danger');
  });

  it('usa fallback neutro para status desconhecido ou vazio', () => {
    expect(resolveStatusVisual('XPTO')).toEqual({ tone: 'neutral', label: 'XPTO' });
    expect(resolveStatusVisual(null)).toEqual({ tone: 'neutral', label: '—' });
    expect(resolveStatusVisual('', 'Sem status')).toEqual({ tone: 'neutral', label: 'Sem status' });
    expect(Object.keys(STATUS_TONE_CLASSES)).toEqual(['success', 'warning', 'danger', 'info', 'neutral']);
  });
});

describe('Fase 4B — Selo de atualização dos dados (DataFreshness)', () => {
  const now = new Date('2026-12-19T23:30:00.000Z'); // 20:30 BRT

  it('formata no fuso de São Paulo sem virar o dia após as 21h UTC', () => {
    const info = describeFreshness('2026-12-19T23:10:00.000Z', { now });
    expect(info.label).toBe('Dados de 19/12 20:10');
    expect(info.relative).toBe('há 20 min');
    expect(info.level).toBe('fresh');
  });

  it('classifica fresco, desatualizado e antigo', () => {
    expect(describeFreshness('2026-12-19T21:00:00.000Z', { now }).level).toBe('stale');
    expect(describeFreshness('2026-12-17T12:00:00.000Z', { now }).level).toBe('old');
    expect(describeFreshness('2026-12-17T12:00:00.000Z', { now }).relative).toBe('há 2 d');
  });

  it('trata valores ausentes ou inválidos de forma honesta', () => {
    expect(describeFreshness(null).level).toBe('unknown');
    expect(describeFreshness('data-invalida').label).toBe('Sem data de atualização');
  });
});

describe('Fase 4B (Parte 2) — Tema claro/escuro unificado e adoção do Kit UI', () => {
  it('normaliza, alterna e migra a chave legada da Minha Mesa com padrão escuro', () => {
    expect(normalizeThemeMode('light')).toBe('light');
    expect(normalizeThemeMode(' DARK ')).toBe('dark');
    expect(normalizeThemeMode('sepia')).toBe('dark');
    expect(getNextThemeMode('dark')).toBe('light');
    expect(getNextThemeMode('light')).toBe('dark');

    const makeStorage = (data: Record<string, string>) => ({
      getItem: (k: string) => (k in data ? data[k] : null),
    });

    expect(resolveInitialThemeFromStorage(null)).toBe('dark');
    expect(resolveInitialThemeFromStorage(makeStorage({}))).toBe('dark');
    expect(
      resolveInitialThemeFromStorage(makeStorage({ [LEGACY_MINHA_MESA_THEME_KEY]: 'light' })),
    ).toBe('light');
    expect(
      resolveInitialThemeFromStorage(
        makeStorage({
          [FIORIX_THEME_STORAGE_KEY]: 'dark',
          [LEGACY_MINHA_MESA_THEME_KEY]: 'light',
        }),
      ),
    ).toBe('dark');
  });

  it('remove trava forcedTheme e conecta shell, gráficos, Minha Mesa e Agenda ao tema global', () => {
    const read = (rel: string) => fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');

    const provider = read('src/components/providers/ThemeProvider.tsx');
    expect(provider).not.toContain('forcedTheme');
    expect(provider).toContain('FIORIX_THEME_STORAGE_KEY');

    const rootLayout = read('src/app/layout.tsx');
    expect(rootLayout).not.toContain('forcedTheme');
    expect(rootLayout).toContain('BUILD_THEME_INIT_SCRIPT');

    const chartHook = read('src/hooks/useChartTheme.ts');
    expect(chartHook).toContain('useTheme()');

    const dashLayout = read('src/app/(dashboard)/layout.tsx');
    expect(dashLayout).toContain('data-fiorix-shell="dashboard"');
    expect(dashLayout).toContain('data-theme-surface="dark-locked"');

    expect(read('src/components/layout/FiorixSidebar.tsx')).toContain('ThemeToggleButton');
    expect(read('src/components/layout/FiorixTopbar.tsx')).toContain('ThemeToggleButton');
    expect(read('src/components/minha-mesa/MinhaMesaClient.tsx')).toContain('useTheme');
    expect(read('src/components/agenda/AgendaInteligenteClient.tsx')).toContain('useTheme');
  });

  it('garante que as 4 telas centrais usam componentes do Kit FIORIX UI', () => {
    const migratedKit = [
      'src/components/pendencias/CentralPendenciasPanel.tsx',
      'src/components/fichas/ProtocoloFichaClient.tsx',
      'src/components/fichas/MatriculaFichaClient.tsx',
      'src/components/operacoes/BriefingMatinalClient.tsx',
    ];
    for (const rel of migratedKit) {
      const src = fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');
      expect(src, rel).toContain('@/components/ui/fiorix-kit');
    }
  });
});
