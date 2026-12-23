import {
  Activity,
  BarChart3,
  BookOpen,
  Briefcase,
  Building2,
  Calendar,
  CalendarDays,
  ClipboardCheck,
  Clock3,
  Crown,
  Eye,
  FileCheck2,
  FileText,
  FolderArchive,
  GraduationCap,
  History,
  Home,
  Landmark,
  LayoutDashboard,
  type LucideIcon,
  MapPin,
  MessageCircle,
  MessageSquare,
  PieChart,
  Printer,
  RotateCcw,
  Scale,
  Search,
  Settings,
  Settings2,
  ShieldCheck,
  Sparkles,
  Star,
  Sunrise,
  Target,
  TrendingUp,
  Upload,
  Users,
} from "lucide-react";
import { NAV_CATALOG_GROUPS } from "@/lib/nav-permissions/catalog";
import type { NavCatalogItem, NavIconName } from "@/lib/nav-permissions/types";

export const NAV_ICON_REGISTRY: Record<NavIconName, LucideIcon> = {
  Home,
  Landmark,
  LayoutDashboard,
  Printer,
  History,
  FileText,
  Search,
  Eye,
  Clock3,
  FolderArchive,
  Building2,
  MapPin,
  PieChart,
  Star,
  TrendingUp,
  Briefcase,
  Users,
  BarChart3,
  Target,
  RotateCcw,
  ShieldCheck,
  Scale,
  Sparkles,
  BookOpen,
  MessageSquare,
  CalendarDays,
  Calendar,
  Settings2,
  GraduationCap,
  ClipboardCheck,
  FileCheck2,
  Upload,
  Settings,
  Activity,
  Sunrise,
  MessageCircle,
  Crown,
};

export function resolveNavIcon(iconName?: NavIconName): LucideIcon {
  if (!iconName) return FileText;
  return NAV_ICON_REGISTRY[iconName] || FileText;
}

export interface NavMenuItem {
  id: string;
  label: string;
  href: string;
  icon: LucideIcon;
  description?: string;
  badgeKey?: string;
  badgeVariant?: "amber" | "destructive" | "default";
  isMasterOnly?: boolean;
  subGroupId?: string;
  subGroupLabel?: string;
  subGroupIcon?: LucideIcon;
}

export type NavMenuEntry =
  | { kind: "item"; item: NavMenuItem }
  | { kind: "subgroup"; id: string; label: string; icon: LucideIcon; items: NavMenuItem[] };

export function groupNavMenuItems(items: readonly NavMenuItem[]): NavMenuEntry[] {
  const entries: NavMenuEntry[] = [];
  for (const item of items) {
    if (item.subGroupId && item.subGroupLabel) {
      const last = entries[entries.length - 1];
      if (last && last.kind === "subgroup" && last.id === item.subGroupId) {
        last.items.push(item);
      } else {
        entries.push({
          kind: "subgroup",
          id: item.subGroupId,
          label: item.subGroupLabel,
          icon: item.subGroupIcon || item.icon,
          items: [item],
        });
      }
    } else {
      entries.push({ kind: "item", item });
    }
  }
  return entries;
}

export interface NavMenuGroup {
  label: string;
  icon: LucideIcon;
  href?: string;
  items: NavMenuItem[];
}

export type NavMenuGroupKey =
  | "cartorioVirtual"
  | "qualificacaoRegistral"
  | "documental"
  | "gestao"
  | "operacional"
  | "governancaIts"
  | "comunicacaoInterna"
  | "agendaInteligente"
  | "aprendaMais"
  | "trabalho"
  | "pessoas"
  | "sistema"
  | "master";

function mapCatalogItemToMenuItem(item: NavCatalogItem): NavMenuItem {
  return {
    id: item.id,
    label: item.label,
    href: item.href,
    icon: resolveNavIcon(item.iconName),
    ...(item.description ? { description: item.description } : {}),
    ...(item.badgeKey ? { badgeKey: item.badgeKey } : {}),
    ...(item.badgeVariant ? { badgeVariant: item.badgeVariant } : {}),
    ...(item.isMasterOnly ? { isMasterOnly: true } : {}),
    ...(item.subGroupId && item.subGroupLabel
      ? {
          subGroupId: item.subGroupId,
          subGroupLabel: item.subGroupLabel,
          subGroupIcon: resolveNavIcon(item.subGroupIconName),
        }
      : {}),
  };
}

function buildMenuGroup(groupId: NavMenuGroupKey): NavMenuGroup {
  const group = NAV_CATALOG_GROUPS.find((g) => g.id === groupId);
  if (!group) {
    throw new Error(`Grupo de navegação não encontrado no catálogo único: ${groupId}`);
  }
  return {
    label: group.label,
    icon: resolveNavIcon(group.iconName),
    ...(group.href ? { href: group.href } : {}),
    items: group.items
      .filter((item) => !item.isCapabilityOnly && !item.href.includes("#"))
      .map(mapCatalogItemToMenuItem),
  };
}

/**
 * Grupos de menu gerados automaticamente a partir do catálogo único (`NAV_CATALOG_GROUPS`).
 */
export const navigationGroups: Record<NavMenuGroupKey, NavMenuGroup> = {
  cartorioVirtual: buildMenuGroup("cartorioVirtual"),
  qualificacaoRegistral: buildMenuGroup("qualificacaoRegistral"),
  documental: buildMenuGroup("documental"),
  gestao: buildMenuGroup("gestao"),
  operacional: buildMenuGroup("operacional"),
  governancaIts: buildMenuGroup("governancaIts"),
  comunicacaoInterna: buildMenuGroup("comunicacaoInterna"),
  agendaInteligente: buildMenuGroup("agendaInteligente"),
  aprendaMais: buildMenuGroup("aprendaMais"),
  trabalho: buildMenuGroup("trabalho"),
  pessoas: buildMenuGroup("pessoas"),
  sistema: buildMenuGroup("sistema"),
  master: buildMenuGroup("master"),
};
