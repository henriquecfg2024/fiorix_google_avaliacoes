import { describe, expect, it } from 'vitest';
import {
  groupNavMenuItems,
  navigationGroups,
} from '@/components/fiorix/navigation';
import { filterNavigationByRole } from '@/lib/navigation/permissions';

describe('Menu GESTÃO DOCUMENTAL — Submenu recolhível MANIFESTAÇÕES EM PROCESSO', () => {
  it('agrupa exatamente os 6 itens de manifestação em MANIFESTAÇÕES EM PROCESSO, seguidos de REURB e MAPA REGISTRAL', () => {
    const entries = groupNavMenuItems(navigationGroups.documental.items);
    expect(entries).toHaveLength(3);

    const first = entries[0];
    expect(first.kind).toBe('subgroup');
    if (first.kind === 'subgroup') {
      expect(first.id).toBe('manifestacoes_processo');
      expect(first.label).toBe('MANIFESTAÇÕES EM PROCESSO');
      expect(first.items.map((i) => i.id)).toEqual([
        'gestao_documental',
        'pesquisa_registral_documental',
        'visualizador_documental',
        'conferencia_documental',
        'arquivo_documental',
        'historico_documental',
      ]);
    }

    expect(entries[1].kind).toBe('item');
    if (entries[1].kind === 'item') {
      expect(entries[1].item.id).toBe('reurb_central');
      expect(entries[1].item.label).toBe('REURB');
    }

    expect(entries[2].kind).toBe('item');
    if (entries[2].kind === 'item') {
      expect(entries[2].item.id).toBe('mapa_registral_central');
      expect(entries[2].item.label).toBe('MAPA REGISTRAL');
    }
  });

  it('preserva RBAC sem criar submenu vazio quando usuário só tem REURB e MAPA REGISTRAL', () => {
    const groups = filterNavigationByRole('USER', ['reurb_central', 'mapa_registral_central']);
    const entries = groupNavMenuItems(groups.documental.items);
    expect(entries.map((e) => e.kind)).toEqual(['item', 'item']);
    expect(groups.documental.items.map((i) => i.id)).toEqual([
      'reurb_central',
      'mapa_registral_central',
    ]);
  });

  it('exibe somente os itens permitidos dentro do submenu quando o acesso é parcial', () => {
    const groups = filterNavigationByRole('USER', [
      'gestao_documental',
      'arquivo_documental',
      'reurb_central',
    ]);
    const entries = groupNavMenuItems(groups.documental.items);
    expect(entries).toHaveLength(2);
    expect(entries[0].kind).toBe('subgroup');
    if (entries[0].kind === 'subgroup') {
      expect(entries[0].items.map((i) => i.id)).toEqual([
        'gestao_documental',
        'arquivo_documental',
      ]);
    }
    expect(entries[1].kind).toBe('item');
    if (entries[1].kind === 'item') {
      expect(entries[1].item.id).toBe('reurb_central');
    }
  });

  it('mantém todos os demais grupos planos (sem subgrupos não solicitados)', () => {
    for (const [key, group] of Object.entries(navigationGroups)) {
      if (key === 'documental') continue;
      const entries = groupNavMenuItems(group.items);
      expect(
        entries.every((e) => e.kind === 'item'),
        `Grupo ${key} deve permanecer plano`,
      ).toBe(true);
    }
  });
});
