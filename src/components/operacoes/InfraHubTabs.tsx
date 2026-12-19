'use client';

import React from 'react';
import Link from 'next/link';
import { Activity, Database, Server, ShieldCheck, Sunrise } from 'lucide-react';
import type { InfraHubTabId, InfraHubTabItem } from '@/lib/infra-hub/navigation';

const TAB_ICON: Record<InfraHubTabId, React.ComponentType<{ className?: string }>> = {
  briefing: Sunrise,
  operacoes: Activity,
  srvsql: Database,
  memorial: ShieldCheck,
};

export interface InfraHubTabsProps {
  activeTab: InfraHubTabId;
  tabs: InfraHubTabItem[];
  className?: string;
}

export function InfraHubTabs({ activeTab, tabs, className = '' }: InfraHubTabsProps) {
  if (!tabs || tabs.length === 0) return null;

  return (
    <div
      className={`rounded-xl border border-slate-800/80 bg-[#0C111D] px-3 py-2 flex flex-wrap items-center justify-between gap-2 print:hidden ${className}`}
    >
      <div className="flex items-center gap-2 text-[10px] font-mono font-semibold uppercase tracking-wider text-slate-400 px-1 shrink-0">
        <Server className="h-3.5 w-3.5 text-sky-400" />
        <span>Central de Infraestrutura</span>
      </div>

      <nav
        aria-label="Abas da Central de Infraestrutura"
        className="flex flex-wrap items-center gap-1"
      >
        {tabs.map((tab) => {
          const Icon = TAB_ICON[tab.id];
          const isActive = tab.id === activeTab;
          return (
            <Link
              key={tab.id}
              href={tab.href}
              aria-current={isActive ? 'page' : undefined}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                isActive
                  ? 'bg-sky-500/15 text-sky-300 border border-sky-500/40'
                  : 'text-slate-400 hover:text-white hover:bg-slate-800/60 border border-transparent'
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" />
              <span>{tab.label}</span>
              {tab.isMasterOnly && (
                <span className="rounded border border-sky-500/30 bg-sky-500/10 px-1 py-0.2 font-mono text-[9px] uppercase text-sky-300">
                  MASTER
                </span>
              )}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
