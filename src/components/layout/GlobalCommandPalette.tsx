'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  BookOpen,
  Clock,
  Eye,
  FileText,
  GraduationCap,
  Loader2,
  MapPin,
  Search,
  User,
  X,
} from 'lucide-react';
import { resolveNavIcon } from '@/components/fiorix/navigation';
import { abrirMatriculaLv2EmOutroMonitor } from '@/lib/documental/janelasDocumento';
import { ALL_NAV_CATALOG_ITEMS } from '@/lib/nav-permissions/catalog';
import type { NavCatalogItem } from '@/lib/nav-permissions/types';
import {
  loadCurrentUserOnce,
  loadUserNavPermissionsOnce,
} from '@/lib/navigation/client-data';
import {
  buildInstantEntityActions,
  type GlobalSearchResultItem,
  parseGlobalSearchQuery,
  rankCatalogScreens,
} from '@/lib/navigation/global-search';
import { filterNavigationByRole } from '@/lib/navigation/permissions';
import { trackAdoptionEvent } from '@/lib/telemetry/client-beacon';

const RECENT_STORAGE_KEY = 'fiorix:cmdk-recent';
const MAX_RECENTS = 5;

interface RecentEntry {
  id: string;
  label: string;
  href: string;
  groupLabel: string;
}

interface PaletteOption {
  id: string;
  section: 'Ações Rápidas' | 'Recentes' | 'Telas' | 'Registros Encontrados';
  title: string;
  subtitle: string;
  href: string;
  icon: React.ReactNode;
  matriculaDigits?: string;
  isRecentTrackable?: boolean;
  groupLabel?: string;
}

function readRecents(): RecentEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(RECENT_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((r) => r && typeof r.id === 'string' && typeof r.href === 'string' && typeof r.label === 'string')
      .slice(0, MAX_RECENTS);
  } catch {
    return [];
  }
}

function saveRecent(entry: RecentEntry): void {
  if (typeof window === 'undefined') return;
  try {
    const prev = readRecents().filter((r) => r.href !== entry.href);
    const next = [entry, ...prev].slice(0, MAX_RECENTS);
    window.localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignora bloqueio de storage
  }
}

function renderRecordIcon(category: GlobalSearchResultItem['category']) {
  switch (category) {
    case 'protocolo':
      return <MapPin className="h-4 w-4 text-amber-400 shrink-0" />;
    case 'comunicado':
      return <FileText className="h-4 w-4 text-sky-400 shrink-0" />;
    case 'it':
      return <BookOpen className="h-4 w-4 text-indigo-400 shrink-0" />;
    case 'aprenda_mais':
      return <GraduationCap className="h-4 w-4 text-emerald-400 shrink-0" />;
    case 'colaborador':
      return <User className="h-4 w-4 text-cyan-400 shrink-0" />;
    default:
      return <FileText className="h-4 w-4 text-slate-400 shrink-0" />;
  }
}

export function GlobalCommandPalette() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [allowedItems, setAllowedItems] = useState<NavCatalogItem[]>([]);
  const [allowedIds, setAllowedIds] = useState<Set<string>>(() => new Set());
  const [recents, setRecents] = useState<RecentEntry[]>([]);
  const [remoteResults, setRemoteResults] = useState<GlobalSearchResultItem[]>([]);
  const [isSearchingRemote, setIsSearchingRemote] = useState(false);

  const inputRef = useRef<HTMLInputElement>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const abortRef = useRef<AbortController | null>(null);

  const loadPermissions = useCallback(async () => {
    try {
      const [user, perms] = await Promise.all([
        loadCurrentUserOnce(),
        loadUserNavPermissionsOnce(),
      ]);
      const role = user?.role || 'USER';
      const navigable = ALL_NAV_CATALOG_ITEMS.filter(
        (item) => !item.isCapabilityOnly && !item.href.includes('#')
      );

      let resolvedAllowed: NavCatalogItem[] = [];
      if (perms?.enabled) {
        const set = new Set(perms.allowedItemIds);
        resolvedAllowed = navigable.filter((item) => set.has(item.id));
      } else {
        const groups = filterNavigationByRole(role);
        const legacyHrefs = new Set<string>();
        for (const group of Object.values(groups)) {
          if (group.href) legacyHrefs.add(group.href);
          for (const item of group.items || []) {
            legacyHrefs.add(item.href);
          }
        }
        if (['MASTER', 'ADMIN', 'SUBSTITUTO', 'VISITANTE', 'USER'].includes(role.toUpperCase())) {
          legacyHrefs.add('/dashboard');
        }
        resolvedAllowed = navigable.filter((item) => legacyHrefs.has(item.href));
      }

      setAllowedItems(resolvedAllowed);
      setAllowedIds(new Set(resolvedAllowed.map((item) => item.id)));
    } catch {
      // Mantém estado vazio seguro em caso de erro
    }
  }, []);

  // Atalho global Ctrl+K / Cmd+K e evento disparado pela Sidebar/Topbar
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen((prev) => !prev);
      }
    };
    const handleOpenEvent = () => setOpen(true);

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('fiorix:open-command-palette', handleOpenEvent);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('fiorix:open-command-palette', handleOpenEvent);
    };
  }, []);

  // Ao abrir, recarrega recentes, permissões e foca no campo de busca
  useEffect(() => {
    if (!open) {
      abortRef.current?.abort();
      setQuery('');
      setRemoteResults([]);
      setIsSearchingRemote(false);
      setSelectedIndex(0);
      return;
    }

    setRecents(readRecents());
    trackAdoptionEvent('cmdk_open');
    void loadPermissions();
    const timer = setTimeout(() => inputRef.current?.focus(), 20);
    return () => clearTimeout(timer);
  }, [open, loadPermissions]);

  // Busca remota com debounce e AbortController
  useEffect(() => {
    if (!open) return;
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      abortRef.current?.abort();
      setRemoteResults([]);
      setIsSearchingRemote(false);
      return;
    }

    const controller = new AbortController();
    abortRef.current?.abort();
    abortRef.current = controller;

    const timer = setTimeout(async () => {
      setIsSearchingRemote(true);
      try {
        const res = await fetch(`/api/search/global?q=${encodeURIComponent(trimmed)}`, {
          signal: controller.signal,
          cache: 'no-store',
        });
        if (!res.ok) {
          setRemoteResults([]);
          return;
        }
        const data = await res.json();
        if (!controller.signal.aborted && data?.success && Array.isArray(data.results)) {
          setRemoteResults(data.results);
        }
      } catch (err) {
        if (!(err instanceof DOMException && err.name === 'AbortError')) {
          setRemoteResults([]);
        }
      } finally {
        if (!controller.signal.aborted) {
          setIsSearchingRemote(false);
        }
      }
    }, 250);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [open, query]);

  const options = useMemo<PaletteOption[]>(() => {
    const trimmed = query.trim();
    const list: PaletteOption[] = [];

    if (!trimmed) {
      const allowedHrefs = new Set(allowedItems.map((i) => i.href));
      const validRecents = recents.filter((r) => allowedHrefs.has(r.href));
      for (const r of validRecents) {
        list.push({
          id: `recent-${r.id}`,
          section: 'Recentes',
          title: r.label,
          subtitle: r.groupLabel,
          href: r.href,
          icon: <Clock className="h-4 w-4 text-slate-400 shrink-0" />,
          isRecentTrackable: true,
          groupLabel: r.groupLabel,
        });
      }
      for (const item of rankCatalogScreens(allowedItems, '', 14)) {
        const Icon = resolveNavIcon(item.iconName);
        list.push({
          id: `screen-${item.id}`,
          section: 'Telas',
          title: item.label,
          subtitle: item.description ? `${item.groupLabel} • ${item.description}` : item.groupLabel,
          href: item.href,
          icon: <Icon className="h-4 w-4 text-cyan-400/90 shrink-0" />,
          isRecentTrackable: true,
          groupLabel: item.groupLabel,
        });
      }
      return list;
    }

    const parsed = parseGlobalSearchQuery(trimmed);
    for (const action of buildInstantEntityActions(parsed, allowedIds)) {
      list.push({
        id: action.id,
        section: 'Ações Rápidas',
        title: action.title,
        subtitle: action.subtitle,
        href: action.href,
        matriculaDigits: action.matriculaDigits,
        icon:
          action.kind === 'protocolo' ? (
            <MapPin className="h-4 w-4 text-amber-400 shrink-0" />
          ) : action.kind === 'matricula_lv2' ? (
            <Eye className="h-4 w-4 text-cyan-400 shrink-0" />
          ) : (
            <Search className="h-4 w-4 text-emerald-400 shrink-0" />
          ),
      });
    }

    for (const item of rankCatalogScreens(allowedItems, trimmed, 10)) {
      const Icon = resolveNavIcon(item.iconName);
      list.push({
        id: `screen-${item.id}`,
        section: 'Telas',
        title: item.label,
        subtitle: item.description ? `${item.groupLabel} • ${item.description}` : item.groupLabel,
        href: item.href,
        icon: <Icon className="h-4 w-4 text-indigo-300 shrink-0" />,
        isRecentTrackable: true,
        groupLabel: item.groupLabel,
      });
    }

    for (const r of remoteResults) {
      list.push({
        id: r.id,
        section: 'Registros Encontrados',
        title: r.title,
        subtitle: r.subtitle,
        href: r.href,
        icon: renderRecordIcon(r.category),
      });
    }

    return list;
  }, [allowedIds, allowedItems, query, recents, remoteResults]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [options.length, query]);

  useEffect(() => {
    if (!open) return;
    optionRefs.current[selectedIndex]?.scrollIntoView({ block: 'nearest' });
  }, [open, selectedIndex]);

  const executeOption = useCallback(
    (opt: PaletteOption) => {
      if (opt.section === 'Telas' || opt.section === 'Recentes') {
        trackAdoptionEvent('cmdk_select_screen');
      } else {
        trackAdoptionEvent('cmdk_select_entity');
      }

      if (opt.matriculaDigits) {
        setOpen(false);
        abrirMatriculaLv2EmOutroMonitor(opt.matriculaDigits);
        return;
      }

      if (opt.isRecentTrackable) {
        saveRecent({
          id: opt.id.replace(/^(?:screen|recent)-/, ''),
          label: opt.title,
          href: opt.href,
          groupLabel: opt.groupLabel || 'FIORIX',
        });
      }

      setOpen(false);
      router.push(opt.href);
    },
    [router]
  );

  const handleModalKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      setOpen(false);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((prev) => (options.length > 0 ? (prev + 1) % options.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((prev) =>
        options.length > 0 ? (prev - 1 + options.length) % options.length : 0
      );
    } else if (e.key === 'Enter' && options[selectedIndex]) {
      e.preventDefault();
      executeOption(options[selectedIndex]);
    }
  };

  if (!open) return null;

  let lastSection = '';

  return (
    <div
      className="fixed inset-0 z-[200] flex items-start justify-center bg-slate-900/50 dark:bg-black/70 backdrop-blur-sm px-4 pt-[12vh] print:hidden"
      role="dialog"
      aria-modal="true"
      aria-label="Busca global do FIORIX"
      onClick={() => setOpen(false)}
    >
      <div
        className="w-full max-w-2xl overflow-hidden rounded-2xl border border-slate-200 bg-white text-slate-900 shadow-2xl dark:border-white/15 dark:bg-[#0C111D]/95 dark:text-white"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleModalKeyDown}
      >
        {/* Campo de busca */}
        <div className="flex items-center gap-3 border-b border-slate-200 dark:border-white/10 px-4 py-3.5">
          <Search className="h-4.5 w-4.5 text-cyan-600 dark:text-cyan-400 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar tela, protocolo, matrícula, comunicado, IT ou colaborador..."
            className="flex-1 bg-transparent text-sm text-slate-900 placeholder:text-slate-500 dark:text-white dark:placeholder:text-slate-400 focus:outline-none"
          />
          {isSearchingRemote ? (
            <Loader2 className="h-4 w-4 animate-spin text-cyan-600 dark:text-cyan-400 shrink-0" />
          ) : null}
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Fechar busca"
            className="rounded-lg border border-slate-200 p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:border-white/10 dark:text-slate-400 dark:hover:bg-white/5 dark:hover:text-white transition cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Lista de resultados */}
        <div className="max-h-[58vh] overflow-y-auto p-2 space-y-1">
          {options.length === 0 ? (
            <div className="py-10 text-center space-y-1">
              <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">Nenhum resultado encontrado</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Tente buscar pelo nome da tela, um número de protocolo ou matrícula.
              </p>
            </div>
          ) : (
            options.map((opt, idx) => {
              const showSection = opt.section !== lastSection;
              lastSection = opt.section;
              const isSelected = idx === selectedIndex;

              return (
                <React.Fragment key={opt.id}>
                  {showSection ? (
                    <div className="px-3 pt-2.5 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      {opt.section}
                    </div>
                  ) : null}
                  <button
                    ref={(el) => {
                      optionRefs.current[idx] = el;
                    }}
                    type="button"
                    onMouseEnter={() => setSelectedIndex(idx)}
                    onClick={() => executeOption(opt)}
                    className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition cursor-pointer ${
                      isSelected
                        ? 'bg-indigo-50 text-indigo-950 border border-indigo-200 dark:bg-indigo-500/20 dark:text-white dark:border-indigo-400/35'
                        : 'text-slate-800 border border-transparent hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-white/[0.05]'
                    }`}
                  >
                    <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 dark:border-white/10 dark:bg-white/[0.03] shrink-0">
                      {opt.icon}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="truncate text-xs font-semibold">{opt.title}</div>
                      <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">{opt.subtitle}</div>
                    </div>
                    <ArrowRight
                      className={`h-3.5 w-3.5 shrink-0 transition ${
                        isSelected ? 'text-indigo-600 dark:text-cyan-300 translate-x-0.5' : 'text-slate-400 dark:text-slate-500'
                      }`}
                    />
                  </button>
                </React.Fragment>
              );
            })
          )}
        </div>

        {/* Rodapé de atalhos */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-4 py-2 text-[10.5px] text-slate-600 dark:border-white/10 dark:bg-[#080C16] dark:text-slate-400">
          <div className="flex items-center gap-3">
            <span>
              <kbd className="rounded border border-slate-300 bg-white px-1.5 py-0.5 font-mono text-[10px] text-slate-700 dark:border-white/15 dark:bg-white/5 dark:text-slate-200">
                ↑↓
              </kbd>{' '}
              navegar
            </span>
            <span>
              <kbd className="rounded border border-slate-300 bg-white px-1.5 py-0.5 font-mono text-[10px] text-slate-700 dark:border-white/15 dark:bg-white/5 dark:text-slate-200">
                Enter
              </kbd>{' '}
              abrir
            </span>
            <span>
              <kbd className="rounded border border-slate-300 bg-white px-1.5 py-0.5 font-mono text-[10px] text-slate-700 dark:border-white/15 dark:bg-white/5 dark:text-slate-200">
                Esc
              </kbd>{' '}
              fechar
            </span>
          </div>
          <span className="font-mono text-[10px] text-slate-500">FIORIX Busca Global</span>
        </div>
      </div>
    </div>
  );
}
