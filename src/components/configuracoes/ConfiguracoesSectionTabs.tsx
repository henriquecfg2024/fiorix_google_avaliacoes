'use client';

import React from 'react';
import Link from 'next/link';
import {
  Building2,
  FolderArchive,
  Globe,
  LayoutGrid,
  Shield,
} from 'lucide-react';
import {
  CONFIG_SECTIONS_META,
  type ConfigConcreteSectionId,
  type ConfigSectionId,
} from '@/lib/configuracoes/sections';

const SECTION_ICON: Record<
  ConfigSectionId,
  React.ComponentType<{ className?: string }>
> = {
  todas: LayoutGrid,
  organizacao: Building2,
  acesso: Shield,
  integracoes: Globe,
  acervo: FolderArchive,
};

export interface ConfiguracoesSectionTabsProps {
  activeSection: ConfigSectionId;
  visibleSections: ConfigConcreteSectionId[];
}

export function ConfiguracoesSectionTabs({
  activeSection,
  visibleSections,
}: ConfiguracoesSectionTabsProps) {
  if (visibleSections.length <= 1) return null;

  const items: Array<{ id: ConfigSectionId; label: string; href: string }> = [
    { id: 'todas', label: 'Todas as Seções', href: '/configuracoes' },
    ...visibleSections.map((id) => ({
      id,
      label: CONFIG_SECTIONS_META[id].label,
      href: `/configuracoes?secao=${id}`,
    })),
  ];

  return (
    <nav
      aria-label="Seções de Configurações"
      className="flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-800/80 bg-[#0C111D] p-1.5"
    >
      {items.map((item) => {
        const Icon = SECTION_ICON[item.id];
        const isActive = item.id === activeSection;
        return (
          <Link
            key={item.id}
            href={item.href}
            aria-current={isActive ? 'page' : undefined}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
              isActive
                ? 'bg-sky-500/15 text-sky-300 border border-sky-500/40'
                : 'text-slate-400 hover:text-white hover:bg-slate-800/60 border border-transparent'
            }`}
          >
            <Icon className="h-3.5 w-3.5 shrink-0" />
            <span>{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
