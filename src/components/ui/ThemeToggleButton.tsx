'use client';

import React, { useEffect, useState } from 'react';
import { useTheme } from 'next-themes';
import { Moon, Sun } from 'lucide-react';
import { getNextThemeMode, type FiorixThemeMode } from '@/lib/ui/theme';
import { trackAdoptionEvent } from '@/lib/telemetry/client-beacon';

export interface ThemeToggleButtonProps {
  variant?: 'compact' | 'row' | 'pill';
  className?: string;
}

export function ThemeToggleButton({
  variant = 'pill',
  className = '',
}: ThemeToggleButtonProps) {
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const currentMode: FiorixThemeMode = !mounted
    ? 'dark'
    : resolvedTheme === 'light'
      ? 'light'
      : 'dark';
  const isDark = currentMode === 'dark';
  const nextMode = getNextThemeMode(currentMode);
  const ariaLabel = isDark ? 'Ativar tema claro global' : 'Ativar tema escuro global';
  const titleText = isDark ? 'Mudar para Tema Claro' : 'Mudar para Tema Escuro';

  const handleToggle = () => {
    setTheme(nextMode);
    trackAdoptionEvent(nextMode === 'light' ? 'theme_switch_light' : 'theme_switch_dark');
  };

  if (variant === 'compact') {
    return (
      <button
        type="button"
        onClick={handleToggle}
        aria-label={ariaLabel}
        title={titleText}
        className={`flex h-7 w-7 items-center justify-center rounded-full border border-slate-300 bg-white text-slate-700 transition hover:border-cyan-500/50 hover:bg-slate-100 dark:border-white/12 dark:bg-white/[0.04] dark:text-slate-200 dark:hover:bg-white/[0.08] cursor-pointer shrink-0 ${className}`}
      >
        {isDark ? (
          <Sun className="h-3.5 w-3.5 text-amber-400" strokeWidth={1.9} />
        ) : (
          <Moon className="h-3.5 w-3.5 text-slate-700" strokeWidth={1.9} />
        )}
      </button>
    );
  }

  if (variant === 'row') {
    return (
      <button
        type="button"
        onClick={handleToggle}
        aria-label={ariaLabel}
        title={titleText}
        className={`flex w-full items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 transition hover:border-cyan-500/40 hover:bg-slate-100 dark:border-white/[0.06] dark:bg-white/[0.02] dark:text-slate-300 dark:hover:bg-white/[0.06] cursor-pointer ${className}`}
      >
        <span className="truncate">Aparência</span>
        <span className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-700 dark:border-white/10 dark:bg-white/[0.05] dark:text-slate-200 shrink-0">
          {isDark ? (
            <>
              <Sun className="h-3 w-3 text-amber-400" />
              <span>Claro</span>
            </>
          ) : (
            <>
              <Moon className="h-3 w-3 text-indigo-600" />
              <span>Escuro</span>
            </>
          )}
        </span>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={handleToggle}
      aria-label={ariaLabel}
      title={titleText}
      className={`inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 shadow-2xs transition hover:bg-slate-50 dark:border-white/15 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10 cursor-pointer ${className}`}
    >
      {isDark ? (
        <Sun className="h-4 w-4 text-amber-400" />
      ) : (
        <Moon className="h-4 w-4 text-slate-700" />
      )}
      <span>{isDark ? 'Tema Claro' : 'Tema Escuro'}</span>
    </button>
  );
}
