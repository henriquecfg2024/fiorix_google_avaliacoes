/**
 * Formatação do selo "dados de dd/mm hh:mm" (Kit UI — Fase 4B).
 * Sempre no fuso America/Sao_Paulo, para não virar o dia depois das 21h (UTC).
 */

export type FreshnessLevel = 'fresh' | 'stale' | 'old' | 'unknown';

export interface FreshnessInfo {
  level: FreshnessLevel;
  label: string;
  relative: string;
  minutesAgo: number | null;
}

const BRT_FORMATTER = new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'America/Sao_Paulo',
  day: '2-digit',
  month: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
});

const BR_DATE_PATTERN =
  /^(\d{2})\/(\d{2})\/(\d{4})(?:[\s,]+(?:às\s+)?(\d{2}):(\d{2})(?::(\d{2}))?)?$/i;

function parseFreshnessDate(value: string | number | Date): Date | null {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }
  if (typeof value === 'number') {
    const dt = new Date(value);
    return Number.isNaN(dt.getTime()) ? null : dt;
  }

  const trimmed = value.trim();
  if (!trimmed) return null;

  const brMatch = trimmed.match(BR_DATE_PATTERN);
  if (brMatch) {
    const [, dd, mm, yyyy, hh = '00', mi = '00', ss = '00'] = brMatch;
    const isoBrt = `${yyyy}-${mm}-${dd}T${hh}:${mi}:${ss}-03:00`;
    const dt = new Date(isoBrt);
    return Number.isNaN(dt.getTime()) ? null : dt;
  }

  const fallback = new Date(trimmed);
  return Number.isNaN(fallback.getTime()) ? null : fallback;
}

export function describeFreshness(
  value: string | number | Date | null | undefined,
  options: { now?: Date; staleAfterMinutes?: number; oldAfterMinutes?: number } = {}
): FreshnessInfo {
  if (value === null || value === undefined || value === '') {
    return { level: 'unknown', label: 'Sem data de atualização', relative: '', minutesAgo: null };
  }
  const date = parseFreshnessDate(value);
  if (!date) {
    return { level: 'unknown', label: 'Sem data de atualização', relative: '', minutesAgo: null };
  }

  const now = options.now ?? new Date();
  const staleAfter = options.staleAfterMinutes ?? 60;
  const oldAfter = options.oldAfterMinutes ?? 24 * 60;
  const minutesAgo = Math.max(0, Math.floor((now.getTime() - date.getTime()) / 60000));

  let relative: string;
  if (minutesAgo < 1) relative = 'agora';
  else if (minutesAgo < 60) relative = `há ${minutesAgo} min`;
  else if (minutesAgo < 24 * 60) relative = `há ${Math.floor(minutesAgo / 60)} h`;
  else relative = `há ${Math.floor(minutesAgo / (24 * 60))} d`;

  const level: FreshnessLevel = minutesAgo >= oldAfter ? 'old' : minutesAgo >= staleAfter ? 'stale' : 'fresh';
  const formatted = BRT_FORMATTER.format(date).replace(',', '');

  return { level, label: `Dados de ${formatted}`, relative, minutesAgo };
}
