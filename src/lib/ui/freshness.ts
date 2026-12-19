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

export function describeFreshness(
  value: string | number | Date | null | undefined,
  options: { now?: Date; staleAfterMinutes?: number; oldAfterMinutes?: number } = {}
): FreshnessInfo {
  if (value === null || value === undefined || value === '') {
    return { level: 'unknown', label: 'Sem data de atualização', relative: '', minutesAgo: null };
  }
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) {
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
