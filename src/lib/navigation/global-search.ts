import type { NavCatalogItem } from '@/lib/nav-permissions/types';

export interface ParsedGlobalQuery {
  raw: string;
  normalized: string;
  digits: string;
  explicitIntent: 'protocolo' | 'matricula' | null;
  isPureDigits: boolean;
}

export interface GlobalInstantAction {
  id: string;
  kind: 'protocolo' | 'matricula_ficha' | 'matricula_lv2' | 'matricula_pesquisa';
  title: string;
  subtitle: string;
  href: string;
  matriculaDigits?: string;
}

export type GlobalSearchResultCategory =
  | 'protocolo'
  | 'comunicado'
  | 'it'
  | 'aprenda_mais'
  | 'colaborador';

export interface GlobalSearchResultItem {
  id: string;
  category: GlobalSearchResultCategory;
  title: string;
  subtitle: string;
  href: string;
}

const PROTOCOLO_PREFIX_REGEX = /^(?:prot(?:ocolo)?|prenot(?:a[çc][ãa]o)?|t[íi]tulo)\.?\s*(?:n[º°o.]*\s*)?(\d[\d.\-\s]*)$/i;
const MATRICULA_PREFIX_REGEX = /^(?:mat(?:r[íi]cula)?|lv\.?\s*2|im[óo]vel)\.?\s*(?:n[º°o.]*\s*)?(\d[\d.\-\s]*)$/i;

export function normalizeSearchText(value: string): string {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function parseGlobalSearchQuery(raw: string): ParsedGlobalQuery {
  const trimmed = String(raw || '').trim();
  const normalized = normalizeSearchText(trimmed);
  const digits = trimmed.replace(/\D+/g, '');

  let explicitIntent: ParsedGlobalQuery['explicitIntent'] = null;
  if (PROTOCOLO_PREFIX_REGEX.test(trimmed)) {
    explicitIntent = 'protocolo';
  } else if (MATRICULA_PREFIX_REGEX.test(trimmed)) {
    explicitIntent = 'matricula';
  }

  const isPureDigits = Boolean(trimmed && /^[\d.\-\s]+$/.test(trimmed) && digits.length > 0);

  return {
    raw: trimmed,
    normalized,
    digits,
    explicitIntent,
    isPureDigits,
  };
}

export function rankCatalogScreens(
  items: NavCatalogItem[],
  query: string,
  limit = 12
): NavCatalogItem[] {
  const navigable = items.filter((item) => !item.isCapabilityOnly && !item.href.includes('#'));
  const normQuery = normalizeSearchText(query);
  if (!normQuery) {
    return navigable.slice(0, limit);
  }

  const tokens = normQuery.split(/\s+/).filter(Boolean);
  const scored: Array<{ item: NavCatalogItem; score: number }> = [];

  for (const item of navigable) {
    const label = normalizeSearchText(item.label);
    const groupLabel = normalizeSearchText(item.groupLabel);
    const description = normalizeSearchText(item.description || '');
    const href = normalizeSearchText(item.href);
    const keywords = (item.keywords || []).map(normalizeSearchText);

    let score = 0;

    if (label === normQuery) {
      score += 120;
    } else if (label.startsWith(normQuery)) {
      score += 90;
    } else if (label.includes(normQuery)) {
      score += 60;
    }

    for (const kw of keywords) {
      if (kw === normQuery) score += 85;
      else if (kw.startsWith(normQuery)) score += 55;
      else if (kw.includes(normQuery)) score += 35;
    }

    if (groupLabel.includes(normQuery)) score += 20;
    if (description.includes(normQuery)) score += 18;
    if (href.includes(normQuery)) score += 15;

    if (score === 0 && tokens.length > 1) {
      const haystack = `${label} ${groupLabel} ${description} ${keywords.join(' ')} ${href}`;
      const matchedAll = tokens.every((t) => haystack.includes(t));
      if (matchedAll) score = 25;
    }

    if (score > 0) {
      scored.push({ item, score });
    }
  }

  scored.sort((a, b) => b.score - a.score || a.item.label.localeCompare(b.item.label, 'pt-BR'));
  return scored.slice(0, limit).map((entry) => entry.item);
}

export function buildInstantEntityActions(
  parsed: ParsedGlobalQuery,
  allowedIds: Set<string>
): GlobalInstantAction[] {
  const actions: GlobalInstantAction[] = [];
  const { digits, explicitIntent } = parsed;
  if (!digits) return actions;

  if (digits.length >= 1 && digits.length <= 9 && explicitIntent !== 'matricula' && allowedIds.has('rastreio')) {
    actions.push({
      id: `instant-prot-${digits}`,
      kind: 'protocolo',
      title: `Ficha do Protocolo nº ${digits}`,
      subtitle: 'Trajetória, metas, tarefas, retornos, impressões e matrícula vinculada',
      href: `/protocolo/${encodeURIComponent(digits)}`,
    });
  }

  if (digits.length >= 1 && digits.length <= 8 && explicitIntent !== 'protocolo') {
    const canViewFichaMatricula = [
      'pesquisa_registral_documental',
      'visualizador_documental',
      'gestao_documental',
      'mapa_registral_central',
      'reurb_central',
      'cv_visao_geral',
    ].some((id) => allowedIds.has(id));

    if (canViewFichaMatricula) {
      actions.push({
        id: `instant-mat-ficha-${digits}`,
        kind: 'matricula_ficha',
        title: `Ficha da Matrícula nº ${digits}`,
        subtitle: 'Manifestações, Mapa Registral, REURB, Cartório Virtual e protocolos',
        href: `/matricula/${encodeURIComponent(digits)}`,
        matriculaDigits: digits,
      });
    }
    if (allowedIds.has('visualizador_documental')) {
      actions.push({
        id: `instant-mat-lv2-${digits}`,
        kind: 'matricula_lv2',
        title: `Abrir Matrícula nº ${digits} (Livro 2)`,
        subtitle: 'Visualizador de Matrículas em janela separada / outro monitor',
        href: `/visualizador-documental?matricula=${encodeURIComponent(digits)}`,
        matriculaDigits: digits,
      });
    }
    if (allowedIds.has('pesquisa_registral_documental')) {
      actions.push({
        id: `instant-mat-pesq-${digits}`,
        kind: 'matricula_pesquisa',
        title: `Pesquisar Matrícula nº ${digits}`,
        subtitle: 'Pesquisa Registral Integrada (WEBRI + SiplanIA)',
        href: `/gestao-documental/pesquisa?matricula=${encodeURIComponent(digits)}`,
      });
    }
  }

  return actions;
}
