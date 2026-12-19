'use client';

import React from 'react';
import Link from 'next/link';
import { RotateCcw, ShieldCheck } from 'lucide-react';
import { PageHeader } from '@/components/ui/PageHeader';

export interface QualidadeRetornosTabsProps {
  activeTab: 'qualidade' | 'retornos';
  canQualidade?: boolean;
  canRetornos?: boolean;
  actions?: React.ReactNode;
}

export function QualidadeRetornosTabs({
  activeTab,
  canQualidade = true,
  canRetornos = true,
  actions,
}: QualidadeRetornosTabsProps) {
  const showQualidade = canQualidade || activeTab === 'qualidade';
  const showRetornos = canRetornos || activeTab === 'retornos';

  const tabsNode = (
    <nav
      aria-label="Abas de Qualidade e Retornos"
      className="inline-flex items-center gap-1 rounded-xl border border-slate-200/80 dark:border-white/10 bg-slate-100/80 dark:bg-white/[0.04] p-1 print:hidden"
    >
      {showQualidade && (
        <Link
          href="/bi/qualidade"
          aria-current={activeTab === 'qualidade' ? 'page' : undefined}
          className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
            activeTab === 'qualidade'
              ? 'bg-cyan-500/20 text-cyan-700 dark:text-cyan-200 border border-cyan-500/40'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white border border-transparent'
          }`}
        >
          <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
          <span>Qualidade &amp; Limites</span>
        </Link>
      )}
      {showRetornos && (
        <Link
          href="/bi/retornos"
          aria-current={activeTab === 'retornos' ? 'page' : undefined}
          className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
            activeTab === 'retornos'
              ? 'bg-cyan-500/20 text-cyan-700 dark:text-cyan-200 border border-cyan-500/40'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white border border-transparent'
          }`}
        >
          <RotateCcw className="h-3.5 w-3.5 shrink-0" />
          <span>Retornos &amp; Observações</span>
        </Link>
      )}
    </nav>
  );

  return (
    <PageHeader
      sectionLabel="GESTÃO DE PRAZOS"
      currentLabel="QUALIDADE & RETORNOS"
      accentClassName="text-cyan-400"
      tabs={tabsNode}
      actions={actions}
      srTitle={
        activeTab === 'qualidade'
          ? 'Controle de Qualidade'
          : 'Retornos e Controle de Devoluções'
      }
      showBackButton={true}
      backFallbackHref="/bi"
    />
  );
}
