/**
 * Motor único de tema claro/escuro do FIORIX (Fase 4B — Parte 2).
 * Centraliza a chave de persistência, migração da chave legada da Minha Mesa
 * e o script inline de inicialização sem flash (FOUC).
 */

export type FiorixThemeMode = 'dark' | 'light';

export const FIORIX_THEME_STORAGE_KEY = 'fiorix:theme';
export const LEGACY_MINHA_MESA_THEME_KEY = 'fiorix:minha-mesa-theme';

export function normalizeThemeMode(
  raw: unknown,
  fallback: FiorixThemeMode = 'light',
): FiorixThemeMode {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw.trim().toLowerCase();
  if (cleaned === 'light') return 'light';
  if (cleaned === 'dark') return 'dark';
  return fallback;
}

export function getNextThemeMode(current: FiorixThemeMode): FiorixThemeMode {
  return current === 'light' ? 'dark' : 'light';
}

export function resolveInitialThemeFromStorage(
  storage: Pick<Storage, 'getItem'> | null | undefined,
): FiorixThemeMode {
  if (!storage) return 'light';
  try {
    const primary = storage.getItem(FIORIX_THEME_STORAGE_KEY);
    if (primary !== null && primary.trim() !== '') {
      return normalizeThemeMode(primary, 'light');
    }
    const legacy = storage.getItem(LEGACY_MINHA_MESA_THEME_KEY);
    if (legacy !== null && legacy.trim() !== '') {
      return normalizeThemeMode(legacy, 'light');
    }
  } catch {
    // Armazenamento bloqueado (ex.: navegação privada restrita)
  }
  return 'light';
}

export const BUILD_THEME_INIT_SCRIPT = `
  try {
    var primary = localStorage.getItem('${FIORIX_THEME_STORAGE_KEY}');
    var legacy = localStorage.getItem('${LEGACY_MINHA_MESA_THEME_KEY}');
    var raw = (primary === 'light' || primary === 'dark')
      ? primary
      : ((legacy === 'light' || legacy === 'dark') ? legacy : 'light');
    var root = document.documentElement;
    root.classList.toggle('light', raw === 'light');
    root.classList.toggle('dark', raw !== 'light');
    root.style.colorScheme = raw;
    if (primary !== raw && (legacy === 'light' || legacy === 'dark')) {
      localStorage.setItem('${FIORIX_THEME_STORAGE_KEY}', raw);
    }
  } catch (e) {}
`;
