/**
 * Helpers puros de competência/período no fuso horário America/Sao_Paulo.
 */

export function getCompetenciaAtualSp(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(now);

  const year = parts.find((p) => p.type === 'year')?.value ?? String(now.getFullYear());
  const month =
    parts.find((p) => p.type === 'month')?.value ??
    String(now.getMonth() + 1).padStart(2, '0');

  return `${year}-${month}`;
}

export function getAnoMesAtualSp(now: Date = new Date()): { ano: number; mes: number } {
  const [anoStr, mesStr] = getCompetenciaAtualSp(now).split('-');
  return {
    ano: Number(anoStr),
    mes: Number(mesStr),
  };
}
