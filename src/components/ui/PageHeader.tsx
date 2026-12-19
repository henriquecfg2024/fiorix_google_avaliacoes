'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { BotaoVoltarTelaAnterior } from '@/components/ui/BotaoVoltarTelaAnterior';
import { resolveNavigationBreadcrumb } from '@/lib/navigation/breadcrumbs';

export interface PageHeaderProps {
  sectionLabel?: string;
  sectionHref?: string;
  currentLabel?: string;
  accentClassName?: string;
  badges?: React.ReactNode;
  tabs?: React.ReactNode;
  actions?: React.ReactNode;
  showBackButton?: boolean;
  backFallbackHref?: string;
  srTitle?: string;
  className?: string;
}

/**
 * Barra superior compacta em linha única (padrão FIORIX) com breadcrumb automático
 * derivado do catálogo único de navegação. Usa <div> para respeitar globals.css.
 */
export function PageHeader({
  sectionLabel,
  sectionHref,
  currentLabel,
  accentClassName = 'text-cyan-700 dark:text-cyan-400',
  badges,
  tabs,
  actions,
  showBackButton = true,
  backFallbackHref,
  srTitle,
  className = '',
}: PageHeaderProps) {
  const pathname = usePathname();
  const resolved = resolveNavigationBreadcrumb(pathname);

  const effectiveSectionLabel = (sectionLabel ?? resolved.groupLabel).toUpperCase();
  const effectiveCurrentLabel = (currentLabel ?? resolved.itemLabel).toUpperCase();

  return (
    <div
      className={`flex flex-wrap items-center justify-between gap-3 px-1 pt-1 pb-3 border-b border-slate-200 dark:border-white/10 ${className}`}
    >
      <div className="flex flex-wrap items-center gap-3 min-w-0">
        <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
          {sectionHref ? (
            <Link
              href={sectionHref}
              className="text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white transition-colors tracking-wider"
            >
              {effectiveSectionLabel}
            </Link>
          ) : (
            <span className="text-slate-500 dark:text-slate-400 tracking-wider">{effectiveSectionLabel}</span>
          )}
          <span className="text-slate-300 dark:text-slate-600">/</span>
          <span className={`font-extrabold tracking-wider ${accentClassName}`}>
            {effectiveCurrentLabel}
          </span>
          {srTitle ? <h1 className="sr-only">{srTitle}</h1> : null}
          {badges}
        </div>
        {tabs}
      </div>

      <div
        className={`flex items-center gap-2 print:hidden ${
          showBackButton || actions ? 'max-lg:pr-24' : ''
        }`}
      >
        {actions}
        {showBackButton ? (
          <BotaoVoltarTelaAnterior fallbackHref={backFallbackHref} />
        ) : null}
      </div>
    </div>
  );
}
