/**
 * Telemetria anônima agregada de adoção do Projeto FIORIX Conecta.
 *
 * Princípios LGPD:
 * - Zero dados pessoais (sem user_id, e-mail, CPF, IP, user-agent ou identificadores de protocolo/matrícula).
 * - Allowlist fechada de eventos (`ADOPTION_EVENT_KEYS`).
 * - Contadores agregados por dia (BRT / America/Sao_Paulo), evento e faixa de perfil.
 */

export const ADOPTION_EVENT_KEYS = [
  'cmdk_open',
  'cmdk_select_screen',
  'cmdk_select_entity',
  'ficha_protocolo_open',
  'ficha_matricula_open',
  'link_protocolo_click',
  'link_matricula_click',
  'minha_mesa_view',
  'pendencias_view',
  'theme_switch_light',
  'theme_switch_dark',
] as const;

export type AdoptionEventKey = (typeof ADOPTION_EVENT_KEYS)[number];

export const ADOPTION_ROLE_BUCKETS = [
  'MASTER',
  'ADMIN',
  'SUBSTITUTO',
  'VISITANTE',
  'RH',
  'FINANCEIRO',
  'USER',
  'COLABORADOR',
  'OUTRO',
] as const;

export type AdoptionRoleBucket = (typeof ADOPTION_ROLE_BUCKETS)[number];

export type AdoptionCategory =
  | 'Busca & Navegação'
  | 'Fichas 1-Clique'
  | 'Rotina & Pendências'
  | 'Experiência Visual';

export interface AdoptionEventMeta {
  label: string;
  category: AdoptionCategory;
  description: string;
}

export const ADOPTION_EVENT_META: Readonly<Record<AdoptionEventKey, AdoptionEventMeta>> = {
  cmdk_open: {
    label: 'Abertura da Busca Ctrl+K',
    category: 'Busca & Navegação',
    description: 'Usuário abriu a paleta de busca global.',
  },
  cmdk_select_screen: {
    label: 'Tela aberta via Ctrl+K',
    category: 'Busca & Navegação',
    description: 'Navegação direta para uma tela ou recente pela busca global.',
  },
  cmdk_select_entity: {
    label: 'Registro aberto via Ctrl+K',
    category: 'Busca & Navegação',
    description: 'Abertura de protocolo, matrícula ou registro pela busca global.',
  },
  ficha_protocolo_open: {
    label: 'Ficha do Protocolo aberta',
    category: 'Fichas 1-Clique',
    description: 'Visualização da ficha unificada de um protocolo.',
  },
  ficha_matricula_open: {
    label: 'Ficha da Matrícula aberta',
    category: 'Fichas 1-Clique',
    description: 'Visualização da ficha unificada de uma matrícula.',
  },
  link_protocolo_click: {
    label: 'Clique em ProtocoloLink',
    category: 'Fichas 1-Clique',
    description: 'Salto em 1 clique a partir de uma listagem para a ficha do protocolo.',
  },
  link_matricula_click: {
    label: 'Clique em MatriculaLink',
    category: 'Fichas 1-Clique',
    description: 'Salto em 1 clique a partir de uma listagem para a ficha da matrícula.',
  },
  minha_mesa_view: {
    label: 'Acesso à Minha Mesa',
    category: 'Rotina & Pendências',
    description: 'Carregamento da home personalizada por perfil.',
  },
  pendencias_view: {
    label: 'Acesso à Central de Pendências',
    category: 'Rotina & Pendências',
    description: 'Visualização do painel consolidado de ciências e avisos.',
  },
  theme_switch_light: {
    label: 'Alternância para Tema Claro',
    category: 'Experiência Visual',
    description: 'Troca voluntária da interface para o tema claro.',
  },
  theme_switch_dark: {
    label: 'Alternância para Tema Escuro',
    category: 'Experiência Visual',
    description: 'Troca voluntária da interface para o tema escuro.',
  },
};

export interface AdoptionDailyRow {
  dayBrt: string; // YYYY-MM-DD
  eventKey: string;
  roleBucket: string;
  eventCount: number;
}

export interface AdoptionByEventItem {
  eventKey: AdoptionEventKey;
  label: string;
  category: AdoptionCategory;
  description: string;
  count: number;
  percent: number;
}

export interface AdoptionByRoleItem {
  roleBucket: AdoptionRoleBucket;
  count: number;
  percent: number;
}

export interface AdoptionDailyPoint {
  dateIso: string; // YYYY-MM-DD
  dateBr: string; // DD/MM
  total: number;
  cmdk: number;
  fichas: number;
  links: number;
}

export interface AdoptionSummaryDTO {
  periodDays: 7 | 30 | 90;
  generatedAtIso: string;
  totals: {
    totalEvents: number;
    cmdkUses: number;
    fichasOpens: number;
    entityLinkClicks: number;
    minhaMesaViews: number;
    pendenciasViews: number;
    themeSwitchesLight: number;
    themeSwitchesDark: number;
  };
  byEvent: AdoptionByEventItem[];
  byRole: AdoptionByRoleItem[];
  dailySeries: AdoptionDailyPoint[];
  privacyNotice: string;
}

export const ADOPTION_PRIVACY_NOTICE =
  'Métricas 100% anônimas e agregadas por dia (BRT), funcionalidade e faixa de perfil. Nenhum CPF, nome, e-mail, IP, usuário individual ou número de protocolo/matrícula é armazenado.';

const EVENT_KEY_SET = new Set<string>(ADOPTION_EVENT_KEYS);
const ROLE_BUCKET_SET = new Set<string>(ADOPTION_ROLE_BUCKETS);

export function validateAdoptionEventKey(raw: unknown): AdoptionEventKey | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!EVENT_KEY_SET.has(trimmed)) return null;
  return trimmed as AdoptionEventKey;
}

export function normalizeRoleBucket(role: unknown): AdoptionRoleBucket {
  if (typeof role !== 'string') return 'OUTRO';
  const upper = role.trim().toUpperCase();
  if (ROLE_BUCKET_SET.has(upper)) {
    return upper as AdoptionRoleBucket;
  }
  return 'OUTRO';
}

export function getBrtDateKey(date: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);

  const year = parts.find((p) => p.type === 'year')?.value ?? '1970';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${year}-${month}-${day}`;
}

export function parseAdoptionPeriodDays(raw: unknown): 7 | 30 | 90 {
  const n = Number(raw);
  if (n === 7) return 7;
  if (n === 90) return 90;
  return 30;
}

function addDaysToIsoDateKey(isoDay: string, deltaDays: number): string {
  const [y, m, d] = isoDay.split('-').map(Number);
  const dt = new Date(Date.UTC(y || 1970, (m || 1) - 1, d || 1));
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  const yy = String(dt.getUTCFullYear()).padStart(4, '0');
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export function getStartDayKeyForPeriod(periodDays: 7 | 30 | 90, now: Date = new Date()): string {
  const todayBrt = getBrtDateKey(now);
  return addDaysToIsoDateKey(todayBrt, -(periodDays - 1));
}

function formatDayKeyBr(isoDay: string): string {
  const parts = isoDay.split('-');
  if (parts.length !== 3) return isoDay;
  return `${parts[2]}/${parts[1]}`;
}

export function aggregateAdoptionRows(
  rows: AdoptionDailyRow[],
  periodDays: 7 | 30 | 90,
  now: Date = new Date()
): AdoptionSummaryDTO {
  const todayBrt = getBrtDateKey(now);
  const startDay = getStartDayKeyForPeriod(periodDays, now);

  const eventCounts = new Map<AdoptionEventKey, number>();
  for (const key of ADOPTION_EVENT_KEYS) {
    eventCounts.set(key, 0);
  }

  const roleCounts = new Map<AdoptionRoleBucket, number>();
  const dailyMap = new Map<string, AdoptionDailyPoint>();

  for (let i = 0; i < periodDays; i++) {
    const dateIso = addDaysToIsoDateKey(startDay, i);
    dailyMap.set(dateIso, {
      dateIso,
      dateBr: formatDayKeyBr(dateIso),
      total: 0,
      cmdk: 0,
      fichas: 0,
      links: 0,
    });
  }

  let totalEvents = 0;

  for (const row of rows) {
    const validKey = validateAdoptionEventKey(row.eventKey);
    if (!validKey) continue;
    const count = Math.max(0, Math.floor(Number(row.eventCount) || 0));
    if (count === 0) continue;

    const dayKey = typeof row.dayBrt === 'string' ? row.dayBrt.slice(0, 10) : '';
    if (dayKey < startDay || dayKey > todayBrt) continue;

    const roleBucket = normalizeRoleBucket(row.roleBucket);

    totalEvents += count;
    eventCounts.set(validKey, (eventCounts.get(validKey) || 0) + count);
    roleCounts.set(roleBucket, (roleCounts.get(roleBucket) || 0) + count);

    const point = dailyMap.get(dayKey);
    if (point) {
      point.total += count;
      if (validKey === 'cmdk_open' || validKey === 'cmdk_select_screen' || validKey === 'cmdk_select_entity') {
        point.cmdk += count;
      } else if (validKey === 'ficha_protocolo_open' || validKey === 'ficha_matricula_open') {
        point.fichas += count;
      } else if (validKey === 'link_protocolo_click' || validKey === 'link_matricula_click') {
        point.links += count;
      }
    }
  }

  const byEvent: AdoptionByEventItem[] = ADOPTION_EVENT_KEYS.map((eventKey) => {
    const meta = ADOPTION_EVENT_META[eventKey];
    const count = eventCounts.get(eventKey) || 0;
    const percent = totalEvents > 0 ? Math.round((count / totalEvents) * 1000) / 10 : 0;
    return {
      eventKey,
      label: meta.label,
      category: meta.category,
      description: meta.description,
      count,
      percent,
    };
  }).sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'pt-BR'));

  const byRole: AdoptionByRoleItem[] = Array.from(roleCounts.entries())
    .map(([roleBucket, count]) => ({
      roleBucket,
      count,
      percent: totalEvents > 0 ? Math.round((count / totalEvents) * 1000) / 10 : 0,
    }))
    .sort((a, b) => b.count - a.count || a.roleBucket.localeCompare(b.roleBucket));

  const getCount = (k: AdoptionEventKey) => eventCounts.get(k) || 0;

  return {
    periodDays,
    generatedAtIso: now.toISOString(),
    totals: {
      totalEvents,
      cmdkUses: getCount('cmdk_open') + getCount('cmdk_select_screen') + getCount('cmdk_select_entity'),
      fichasOpens: getCount('ficha_protocolo_open') + getCount('ficha_matricula_open'),
      entityLinkClicks: getCount('link_protocolo_click') + getCount('link_matricula_click'),
      minhaMesaViews: getCount('minha_mesa_view'),
      pendenciasViews: getCount('pendencias_view'),
      themeSwitchesLight: getCount('theme_switch_light'),
      themeSwitchesDark: getCount('theme_switch_dark'),
    },
    byEvent,
    byRole,
    dailySeries: Array.from(dailyMap.values()),
    privacyNotice: ADOPTION_PRIVACY_NOTICE,
  };
}
