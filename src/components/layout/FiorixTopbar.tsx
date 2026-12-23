"use client";

import React, { useCallback, useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter, usePathname } from "next/navigation";
import { Menu, LogOut, Building2, Home, Loader2, Search } from "lucide-react";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { handleSignOut } from "@/app/actions/auth";
import { filterNavigationByRole, Role } from "@/lib/navigation/permissions";
import { groupNavMenuItems } from "@/components/fiorix/navigation";
import { getHomeRouteForRole } from "@/lib/permissions";
import {
  clearClientSessionCaches,
  loadCurrentUserOnce,
  loadUserNavPermissionsOnce,
  fetchNavigationStatsFresh,
  type NavigationStats,
} from "@/lib/navigation/client-data";
import { GlobalNotificationBell } from "@/components/layout/GlobalNotificationBell";
import { ThemeToggleButton } from "@/components/ui/ThemeToggleButton";

export function FiorixTopbar() {
  const router = useRouter();
  const pathname = usePathname();
  const [pendingCount, setPendingCount] = useState<number>(0);
  const [allowedItemIds, setAllowedItemIds] = useState<string[] | undefined>(undefined);
  const [firstAllowedHref, setFirstAllowedHref] = useState<string | undefined>(undefined);
  const [currentUser, setCurrentUser] = useState<{
    name: string;
    email: string;
    role: string;
  } | null>(null);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [navigationStats, setNavigationStats] = useState<NavigationStats>({});
  const [navigatingTo, setNavigatingTo] = useState<string | null>(null);

  const refreshStats = useCallback((force = false) => {
    fetchNavigationStatsFresh(force)
      .then((stats) => {
        setNavigationStats(stats);
        setPendingCount(Number(stats.pendingReviewsCount || 0));
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    loadCurrentUserOnce()
      .then((user) => {
        if (user) setCurrentUser(user);
      })
      .catch(() => {});

    loadUserNavPermissionsOnce()
      .then((res) => {
        if (res && res.enabled) {
          setAllowedItemIds(res.allowedItemIds);
          if (res.firstAllowedHref) setFirstAllowedHref(res.firstAllowedHref);
        }
      })
      .catch(() => {});

    refreshStats();
  }, [refreshStats]);

  useEffect(() => {
    const handleStatsUpdated = () => refreshStats(true);
    window.addEventListener("fiorix:navigation-stats-updated", handleStatsUpdated);
    return () => window.removeEventListener("fiorix:navigation-stats-updated", handleStatsUpdated);
  }, [refreshStats]);

  useEffect(() => {
    refreshStats(false);
  }, [pathname, refreshStats]);

  useEffect(() => {
    setIsMobileMenuOpen(false);
    setNavigatingTo(null);
  }, [pathname]);

  useEffect(() => {
    if (!navigatingTo) return;
    const timer = setTimeout(() => {
      setNavigatingTo(null);
    }, 2500);
    return () => clearTimeout(timer);
  }, [navigatingTo]);

  const handleNavClick = useCallback((href: string) => {
    const baseHref = href.split("?")[0];
    if (baseHref === pathname) return;
    setNavigatingTo(href);
  }, [pathname]);

  const isNavigating = navigatingTo !== null;

  const getInitials = (name?: string) => {
    if (!name) return "U";
    const parts = name.trim().split(" ").filter(Boolean);
    if (parts.length === 1) return parts[0].substring(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  };

  const isActive = (href: string) => {
    if (href === "/dashboard" && pathname === "/dashboard") return true;
    if (
      href === "/cartorio-virtual" ||
      href === "/gestao-documental" ||
      href === "/agenda" ||
      href === "/pessoas"
    ) {
      return pathname === href;
    }
    if (href !== "/dashboard" && pathname?.startsWith(href)) return true;
    return false;
  };

  const badgeColorClass = (badgeVariant?: string, isNew?: boolean) => {
    if (isNew) return "bg-emerald-100 text-emerald-800 border border-emerald-300 dark:bg-emerald-500/20 dark:text-emerald-400 dark:border-emerald-500/30";
    if (badgeVariant === "destructive") return "bg-red-100 text-red-800 border border-red-300 dark:bg-red-500/20 dark:text-red-400 dark:border-red-500/30";
    if (badgeVariant === "amber") return "bg-amber-100 text-amber-800 border border-amber-300 dark:bg-amber-500/20 dark:text-amber-400 dark:border-amber-500/30";
    return "bg-slate-200 text-slate-800 border border-slate-300 dark:bg-white/10 dark:text-white/90 dark:border-white/20";
  };

  const role = (currentUser?.role as Role) || "USER";
  const isVisitor = String(role).toUpperCase() === "VISITANTE";
  const visibleGroups = filterNavigationByRole(role, allowedItemIds);
  const defaultHomeRoute = getHomeRouteForRole(role);
  const showInicioLink =
    role === "MASTER"
      ? true
      : allowedItemIds !== undefined
        ? allowedItemIds.includes("inicio")
        : !["COLABORADOR", "RH", "FINANCEIRO"].includes(String(role).toUpperCase());
  const homeRoute = allowedItemIds !== undefined ? "/dashboard" : defaultHomeRoute;
  const logoHref = showInicioLink ? homeRoute : firstAllowedHref || "/minha-conta";
  const canViewReviews = ["MASTER", "ADMIN", "SUBSTITUTO", "VISITANTE"].includes(role.toUpperCase());

  // No Desktop (lg:), todas as informações ficam no card do menu lateral (FiorixSidebar),
  // eliminando a primeira linha horizontal para aproveitar 100% da altura da tela.
  // No Mobile (< lg), um botão compacto flutuante abre o Card do Menu com todas as informações.
  return (
    <div className="lg:hidden print:hidden">
      <Sheet open={isMobileMenuOpen} onOpenChange={setIsMobileMenuOpen}>
        <SheetTrigger asChild>
          <button
            type="button"
            className="fixed top-2.5 right-3 z-50 inline-flex items-center gap-1.5 rounded-full border border-slate-300 bg-white/95 px-2.5 py-1.5 text-slate-700 shadow-lg backdrop-blur-md transition hover:border-slate-400 hover:bg-slate-100 dark:border-white/12 dark:bg-[#080A12]/90 dark:text-slate-200 dark:hover:border-white/25 dark:hover:bg-[#121626] cursor-pointer"
            aria-label="Abrir menu do FIORIX"
            title="Abrir menu (7º RI São Paulo • Perfil e Navegação)"
          >
            <Menu className="h-4 w-4 text-slate-600 dark:text-slate-300" strokeWidth={1.75} />
            <span className="relative flex h-6 w-6 items-center justify-center rounded-full border border-slate-300 bg-slate-100 text-[10px] font-semibold tracking-wider text-slate-800 dark:border-white/12 dark:bg-gradient-to-b dark:from-slate-800/90 dark:to-slate-900/95 dark:text-slate-200 shadow-2xs">
              {getInitials(currentUser?.name)}
              {Number(navigationStats.totalPendencias || 0) > 0 && (
                <span className="absolute -top-0.5 -right-0.5 h-2 w-2 rounded-full bg-amber-400 ring-2 ring-white dark:ring-[#080A12]" />
              )}
            </span>
          </button>
        </SheetTrigger>
        <SheetContent
          side="left"
          className="w-80 bg-white border-slate-200 text-slate-900 dark:bg-[#080A12] dark:border-white/10 dark:text-white p-0 flex flex-col justify-between"
        >
          <div className="flex-1 overflow-y-auto">
            <SheetHeader className="p-4 border-b border-slate-200 dark:border-white/10 text-left">
              <SheetTitle className="text-slate-900 dark:text-white flex items-center justify-between">
                <Link
                  href={logoHref}
                  onClick={() => setIsMobileMenuOpen(false)}
                  className="flex items-center"
                >
                  <Image
                    src="/logo-fiorix.png"
                    alt="FIORIX Gestão de Qualidade"
                    width={190}
                    height={32}
                    unoptimized
                    className="h-8 w-auto max-w-[190px] object-contain select-none"
                    draggable={false}
                  />
                </Link>
              </SheetTitle>
            </SheetHeader>

            {/* Card Elegante da Serventia (7º RI São Paulo) + Usuário (CF) + Badges no Menu Mobile */}
            <div className="px-4 pt-3 pb-2 border-b border-slate-200 dark:border-white/[0.07]">
              <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/90 p-3 dark:border-white/[0.07] dark:bg-white/[0.02]">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 flex-1 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 dark:border-white/[0.07] dark:bg-slate-900/60 dark:text-slate-300">
                    <Building2 className="h-3.5 w-3.5 shrink-0 text-slate-500 dark:text-slate-400" strokeWidth={1.75} />
                    <span className="truncate">7º RI São Paulo</span>
                  </div>
                  <GlobalNotificationBell
                    totalPendencias={Number(navigationStats.totalPendencias || 0)}
                    compact
                    onNavigate={() => setIsMobileMenuOpen(false)}
                  />
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-slate-300 bg-slate-100 text-[11px] font-semibold tracking-wider text-slate-800 shadow-xs dark:border-white/12 dark:bg-gradient-to-b dark:from-slate-800/90 dark:to-slate-900/95 dark:text-slate-200">
                    {getInitials(currentUser?.name)}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 px-1">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-xs font-semibold text-slate-900 dark:text-slate-200">
                      {currentUser?.name || "Usuário"}
                    </div>
                    <div className="truncate text-[10px] text-slate-600 dark:text-slate-400/75">
                      {currentUser?.email}
                    </div>
                  </div>
                  <span className="shrink-0 rounded-md border border-slate-200 bg-slate-100 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-slate-700 dark:border-white/10 dark:bg-white/[0.04] dark:text-slate-300">
                    {currentUser?.role || "USER"}
                  </span>
                </div>

                <ThemeToggleButton variant="row" />

                {isVisitor && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsMobileMenuOpen(false);
                      window.dispatchEvent(new CustomEvent("fiorix:toggle-visitor-banner"));
                    }}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-amber-400/60 bg-amber-50 px-2.5 py-1 text-[10px] font-extrabold tracking-wide text-amber-800 dark:border-amber-400/40 dark:bg-gradient-to-r dark:from-amber-500/15 dark:via-amber-400/10 dark:to-teal-500/15 dark:text-amber-200 cursor-pointer"
                  >
                    <span className="h-1.5 w-1.5 rounded-full bg-amber-400 animate-pulse" />
                    <span>VISITANTE • ACESSO PROVISÓRIO</span>
                  </button>
                )}

                {canViewReviews && pathname?.startsWith("/avaliacoes") && (
                  <Link
                    prefetch={false}
                    href="/avaliacoes?status=PENDING"
                    onClick={() => setIsMobileMenuOpen(false)}
                    className={`inline-flex w-full items-center justify-center gap-1.5 rounded-lg border px-2.5 py-1 text-[10.5px] font-bold transition-all ${
                      pendingCount > 0
                        ? "border-red-300 bg-red-50 text-red-700 dark:border-red-500/20 dark:bg-red-500/10 dark:text-red-400"
                        : "border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-500/20 dark:bg-emerald-500/10 dark:text-emerald-400"
                    }`}
                  >
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        pendingCount > 0 ? "bg-red-500 animate-pulse" : "bg-emerald-500"
                      }`}
                    />
                    <span>{pendingCount > 0 ? `${pendingCount} pendentes` : "✓ Todas respondidas"}</span>
                  </Link>
                )}
              </div>
            </div>

            <div className="p-4 flex flex-col gap-2">
              <button
                type="button"
                onClick={() => {
                  setIsMobileMenuOpen(false);
                  window.dispatchEvent(new CustomEvent("fiorix:open-command-palette"));
                }}
                className="flex w-full items-center justify-between gap-2 rounded-xl border border-cyan-500/40 bg-cyan-50 px-3.5 py-2.5 text-xs font-semibold text-slate-800 hover:border-cyan-500/70 hover:bg-cyan-100/70 dark:border-cyan-400/40 dark:bg-[#0E172A] dark:bg-gradient-to-r dark:from-cyan-500/15 dark:via-blue-500/10 dark:to-indigo-500/15 dark:text-slate-100 dark:hover:border-cyan-300/70 dark:hover:bg-[#13203A] dark:hover:from-cyan-500/22 dark:hover:to-indigo-500/22 dark:hover:text-white transition cursor-pointer shadow-sm"
              >
                <span className="flex items-center gap-2">
                  <Search className="h-3.5 w-3.5 text-cyan-700 dark:text-cyan-300" />
                  <span>Busca rápida...</span>
                </span>
                <kbd className="rounded border border-cyan-500/40 bg-cyan-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-cyan-800 dark:border-cyan-400/40 dark:bg-cyan-950/90 dark:text-cyan-200">
                  Ctrl K
                </kbd>
              </button>

              {showInicioLink && (
                <Link
                  href={homeRoute}
                  onClick={() => { handleNavClick(homeRoute); setIsMobileMenuOpen(false); }}
                  className={`flex items-center gap-3 px-4 py-3 rounded-xl text-xs font-bold transition-all duration-200 ${
                    navigatingTo === homeRoute
                      ? "bg-indigo-50 text-indigo-700 border border-indigo-200 dark:bg-indigo-500/15 dark:text-indigo-300 dark:border-indigo-500/30 pointer-events-none"
                      : isActive(homeRoute)
                      ? "bg-indigo-50 text-indigo-700 border border-indigo-200 dark:bg-white/[0.08] dark:text-white dark:border-white/10"
                      : isNavigating
                      ? "text-slate-400 dark:text-white/40 pointer-events-none border border-transparent"
                      : "text-slate-700 hover:bg-slate-100 hover:text-slate-900 dark:text-white/70 dark:hover:bg-white/5 dark:hover:text-white border border-transparent"
                  }`}
                >
                  {navigatingTo === homeRoute ? (
                    <Loader2 className="w-4 h-4 animate-spin text-indigo-600 dark:text-indigo-400" />
                  ) : (
                    <Home className="w-4 h-4 opacity-75" />
                  )}
                  <span>Início</span>
                </Link>
              )}

              {/* @ts-expect-error Radix UI type mismatch */}
              <Accordion type="single" collapsible className="space-y-1 mt-1">
                {Object.entries(visibleGroups).map(([key, group]) => {
                  const GroupIcon = group.icon;
                  const directHref = (group as { href?: string }).href;
                  if (directHref) {
                    const active = isActive(directHref);
                    return (
                      <Link
                        key={key}
                        href={directHref}
                        onClick={() => {
                          handleNavClick(directHref);
                          setIsMobileMenuOpen(false);
                        }}
                        className={`flex items-center gap-2 px-4 py-3 rounded-xl text-xs font-bold transition-all duration-200 ${
                          navigatingTo === directHref
                            ? "bg-indigo-50 text-indigo-700 border border-indigo-200 dark:bg-indigo-500/15 dark:text-indigo-300 dark:border-indigo-500/30 pointer-events-none"
                            : active
                            ? "bg-indigo-50 text-indigo-700 border border-indigo-200 dark:bg-white/[0.08] dark:text-white dark:border-white/10"
                            : isNavigating
                            ? "text-slate-400 dark:text-white/40 pointer-events-none border border-transparent"
                            : "text-slate-700 hover:bg-slate-100 hover:text-slate-900 dark:text-white/70 dark:hover:bg-white/5 dark:hover:text-white border border-transparent"
                        }`}
                      >
                        {navigatingTo === directHref ? (
                          <Loader2 className="w-4 h-4 animate-spin text-indigo-600 dark:text-indigo-400" />
                        ) : (
                          <GroupIcon className="w-4 h-4 opacity-75" />
                        )}
                        <span>{group.label}</span>
                      </Link>
                    );
                  }
                  return (
                    <AccordionItem key={key} value={key} className="border-none">
                      <AccordionTrigger className="flex items-center justify-between px-4 py-3 rounded-xl text-xs font-bold text-slate-700 hover:bg-slate-100 hover:text-slate-900 dark:text-white/70 dark:hover:bg-white/5 dark:hover:text-white hover:no-underline [&_[data-slot=accordion-trigger-icon]]:text-slate-500 dark:[&_[data-slot=accordion-trigger-icon]]:text-white/60 [&[data-state=open]>svg]:rotate-90">
                        <div className="flex items-center gap-2">
                          <GroupIcon className="w-4 h-4 opacity-75" />
                          <span>{group.label}</span>
                        </div>
                      </AccordionTrigger>
                      <AccordionContent className="pt-1 pb-2 pl-6 pr-4 space-y-1">
                        {groupNavMenuItems(group.items).map((entry, entryIdx, allEntries) => {
                          const prevWasSubgroup = entryIdx > 0 && allEntries[entryIdx - 1]?.kind === "subgroup";
                          const renderMobileLink = (
                            item: typeof group.items[number] & { isNew?: boolean; badge?: string }
                          ) => {
                            const active = isActive(item.href);
                            const ItemIcon = item.icon;
                            const resolvedBadge =
                              (item.badgeKey ? navigationStats[item.badgeKey] : undefined) || item.badge;
                            return (
                              <Link
                                key={item.href}
                                href={item.href}
                                onClick={() => { handleNavClick(item.href); setIsMobileMenuOpen(false); }}
                                className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-xs font-semibold transition-all duration-200 ${
                                  navigatingTo === item.href
                                    ? "bg-indigo-50 text-indigo-700 border border-indigo-200 dark:bg-indigo-500/15 dark:text-indigo-300 dark:border-indigo-500/30"
                                    : active
                                    ? "bg-slate-100 text-slate-900 border border-slate-200 dark:bg-white/[0.08] dark:text-white dark:border-transparent"
                                    : isNavigating
                                    ? "text-slate-400 dark:text-white/30 pointer-events-none"
                                    : "text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-white/60 dark:hover:bg-white/[0.04] dark:hover:text-white"
                                }`}
                              >
                                {navigatingTo === item.href ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-600 dark:text-indigo-400" />
                                ) : (
                                  <ItemIcon className="w-3.5 h-3.5 opacity-75" />
                                )}
                                <div className="flex-1 min-w-0 flex items-center justify-between gap-2">
                                  <span className="truncate">{item.label}</span>
                                  {item.isNew && (
                                    <span className="px-1.5 py-0.2 bg-emerald-100 text-emerald-800 border border-emerald-300 dark:bg-emerald-500/20 dark:text-emerald-400 dark:border-emerald-500/30 text-[8px] font-black rounded-md uppercase tracking-wide leading-none shrink-0">
                                      NOVO
                                    </span>
                                  )}
                                  {!item.isNew && Boolean(resolvedBadge) && (
                                    <span
                                      className={`px-1.5 py-0.2 text-[8px] font-black rounded-md uppercase tracking-wide leading-none shrink-0 ${badgeColorClass(
                                        item.badgeVariant
                                      )}`}
                                    >
                                      {resolvedBadge}
                                    </span>
                                  )}
                                </div>
                              </Link>
                            );
                          };

                          if (entry.kind === "subgroup") {
                            const SubIcon = entry.icon;
                            const isSubActive = entry.items.some((subItem) => isActive(subItem.href));
                            return (
                              <Accordion
                                key={entry.id}
                                defaultValue={isSubActive ? [entry.id] : []}
                              >
                                <AccordionItem value={entry.id} className="border-none">
                                  <AccordionTrigger
                                    className={`flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg text-[11px] font-bold uppercase tracking-wide text-left leading-tight hover:no-underline transition-colors [&_[data-slot=accordion-trigger-icon]]:size-3.5 ${
                                      isSubActive
                                        ? "bg-indigo-50/70 text-indigo-800 dark:bg-white/[0.06] dark:text-white"
                                        : "text-slate-700 dark:text-white/80 hover:bg-slate-100 dark:hover:bg-white/[0.04]"
                                    }`}
                                  >
                                    <span className="flex items-center gap-2 min-w-0">
                                      <SubIcon className="w-3.5 h-3.5 opacity-75 shrink-0" />
                                      <span className="truncate">{entry.label}</span>
                                    </span>
                                  </AccordionTrigger>
                                  <AccordionContent className="pt-1 pb-1 ml-2 pl-2.5 border-l border-slate-200 dark:border-white/10 space-y-1">
                                    {entry.items.map((subItem) => renderMobileLink(subItem))}
                                  </AccordionContent>
                                </AccordionItem>
                              </Accordion>
                            );
                          }

                          return (
                            <div
                              key={entry.item.id}
                              className={
                                prevWasSubgroup
                                  ? "mt-1.5 pt-1.5 border-t border-slate-200 dark:border-white/10"
                                  : undefined
                              }
                            >
                              {renderMobileLink(entry.item)}
                            </div>
                          );
                        })}
                      </AccordionContent>
                    </AccordionItem>
                  );
                })}
              </Accordion>
            </div>
          </div>

          {/* Mobile Drawer Footer */}
          <div className="p-4 border-t border-slate-200 bg-slate-50 dark:border-white/10 dark:bg-[#12141F] space-y-2.5 shrink-0">
            <button
              onClick={() => {
                setIsMobileMenuOpen(false);
                router.push("/minha-conta");
              }}
              className="w-full bg-white hover:bg-slate-100 text-slate-800 font-bold px-4 py-2 rounded-xl text-xs transition-colors flex items-center justify-center gap-2 border border-slate-300 shadow-2xs dark:bg-white/5 dark:hover:bg-white/10 dark:text-white dark:border-white/10 cursor-pointer"
            >
              <span>👤 Minha Conta</span>
            </button>

            <form action={handleSignOut} onSubmit={() => clearClientSessionCaches()}>
              <button
                type="submit"
                className="w-full bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold px-4 py-2 rounded-xl text-xs transition-colors flex items-center justify-center gap-2 border border-rose-200 dark:bg-red-500/10 dark:hover:bg-red-500/15 dark:text-red-300 dark:border-red-500/20 cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                <span>Sair</span>
              </button>
            </form>
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}
