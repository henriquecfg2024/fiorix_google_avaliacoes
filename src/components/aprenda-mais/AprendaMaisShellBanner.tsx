'use client';

import React from 'react';
import Link from 'next/link';
import { BookOpen, ClipboardCheck, GraduationCap, Radio } from 'lucide-react';

interface AprendaMaisShellBannerProps {
  title: string;
  subtitle: string;
  activeSection: 'hub' | 'tema' | 'gestao' | 'radar';
  canCurate?: boolean;
  rightSlot?: React.ReactNode;
}

export function AprendaMaisShellBanner({
  title,
  subtitle,
  activeSection,
  canCurate = false,
  rightSlot,
}: AprendaMaisShellBannerProps) {
  return (
    <div
      role="banner"
      className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-5 shadow-sm"
    >
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-1.5 min-w-0">
          <nav
            aria-label="Navegação do módulo Aprenda Mais"
            className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400"
          >
            <span className="font-semibold text-blue-600 dark:text-blue-400 inline-flex items-center gap-1">
              <GraduationCap className="w-3.5 h-3.5" aria-hidden="true" />
              APRENDA MAIS
            </span>
            <span aria-hidden="true">/</span>
            <span>7º Oficial de Registro de Imóveis – SP</span>
          </nav>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            {title}
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 max-w-3xl leading-relaxed">
            {subtitle}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {rightSlot}
          <Link
            href="/aprenda-mais"
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-medium transition-colors ${
              activeSection === 'hub'
                ? 'border-blue-500/40 bg-blue-500/10 text-blue-700 dark:text-blue-300'
                : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
            Estudo & Reciclagem
          </Link>
          <Link
            href="/aprenda-mais/radar"
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-medium transition-colors ${
              activeSection === 'radar'
                ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Radio className="w-3.5 h-3.5" aria-hidden="true" />
            Novidades Jurídicas
          </Link>
          {canCurate && (
            <Link
              href="/aprenda-mais/gestao"
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-medium transition-colors ${
                activeSection === 'gestao'
                  ? 'border-purple-500/40 bg-purple-500/10 text-purple-700 dark:text-purple-300'
                  : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <ClipboardCheck className="w-3.5 h-3.5" aria-hidden="true" />
              Curadoria & Ciência
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}

export function AprendaMaisLegalFooter() {
  return (
    <footer className="text-center text-xs text-slate-500 dark:text-slate-400 pt-4 mt-6 border-t border-slate-200 dark:border-slate-800">
      Ferramenta de apoio interno. Não substitui parecer jurídico/contábil. • Normas com selo{' '}
      <span className="font-mono text-amber-600 dark:text-amber-400">A_VALIDAR</span> aguardam
      conferência humana.
    </footer>
  );
}
