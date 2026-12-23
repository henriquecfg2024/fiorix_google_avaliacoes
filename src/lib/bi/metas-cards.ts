export type MetasBalcaoFilter = "TODOS" | "SEM_REG" | "SEM_DEV";

export type MetasCardId =
  | "TOTAL"
  | "ATRASADOS"
  | "ENTREGUE_COM_ATRASO"
  | "GARGALO_FREQUENTE"
  | "SEM_BALCAO_REGISTRADO"
  | "SEM_BALCAO_DEVOLVIDO";

export interface MetasFiltersState {
  search: string;
  statusFilter: string;
  metaFilter: string;
  gargaloFilter: string;
  balcaoFilter: MetasBalcaoFilter;
}

export interface MetasClassifiedItem {
  status: string;
  statusMeta: string;
  badgeText: string;
  topGargaloName: string;
  topGargaloKey: string;
  semRegistro: boolean;
  semDevolucao: boolean;
}

export interface MetasCardsMetrics {
  total: number;
  atrasados: number;
  entregueComAtraso: number;
  topGargalo: { name: string; count: number };
  semRegistro: number;
  semDevolucao: number;
}

export interface MetasCardClickContext {
  activeTopGargaloName: string;
  globalTopGargaloName: string;
  countsForMetaSwitch: { atrasados: number; entregueComAtraso: number };
  countsForBalcaoSwitch: { semRegistro: number; semDevolucao: number };
  globalCounts: {
    atrasados: number;
    entregueComAtraso: number;
    semRegistro: number;
    semDevolucao: number;
  };
}

export interface MetasCardClickResolution {
  nextFilters: MetasFiltersState;
  toggledOff: boolean;
  clearedAll: boolean;
  shouldScrollToTable: boolean;
  message: string;
}

export const DEFAULT_METAS_FILTERS: MetasFiltersState = {
  search: "",
  statusFilter: "ALL",
  metaFilter: "ALL",
  gargaloFilter: "ALL",
  balcaoFilter: "TODOS",
};

export function hasActiveMetasFilters(filters: MetasFiltersState): boolean {
  return (
    filters.search.trim().length > 0 ||
    filters.statusFilter !== "ALL" ||
    filters.metaFilter !== "ALL" ||
    filters.gargaloFilter !== "ALL" ||
    filters.balcaoFilter !== "TODOS"
  );
}

export function formatPercentShare(part: number, total: number): string {
  if (!Number.isFinite(part) || !Number.isFinite(total) || total <= 0 || part <= 0) {
    return "0%";
  }
  const pct = (part / total) * 100;
  return `${pct.toLocaleString("pt-BR", {
    minimumFractionDigits: pct >= 10 || Number.isInteger(Number(pct.toFixed(1))) ? 0 : 1,
    maximumFractionDigits: 1,
  })}%`;
}

export function summarizeMetasCardsMetrics(
  items: readonly MetasClassifiedItem[]
): MetasCardsMetrics {
  let atrasados = 0;
  let entregueComAtraso = 0;
  let semRegistro = 0;
  let semDevolucao = 0;
  const gargaloCounts = new Map<string, number>();

  for (const item of items) {
    if (item.statusMeta === "ATRASADO - PENDENTE" || item.status === "Atrasado") {
      atrasados++;
    } else if (item.statusMeta === "META ESTOURADA" || item.status === "Entregue com Atraso") {
      entregueComAtraso++;
    }

    if (item.semRegistro) semRegistro++;
    if (item.semDevolucao) semDevolucao++;

    if (item.topGargaloKey !== "NONE" && item.topGargaloName && item.topGargaloName !== "Nenhum") {
      gargaloCounts.set(item.topGargaloName, (gargaloCounts.get(item.topGargaloName) || 0) + 1);
    }
  }

  let topName = "Nenhum";
  let topCount = 0;
  for (const [name, count] of gargaloCounts.entries()) {
    if (count > topCount || (count === topCount && name.localeCompare(topName, "pt-BR") < 0)) {
      topName = name;
      topCount = count;
    }
  }

  return {
    total: items.length,
    atrasados,
    entregueComAtraso,
    topGargalo: { name: topName, count: topCount },
    semRegistro,
    semDevolucao,
  };
}

export function resolveMetasCardClick(
  card: MetasCardId,
  current: MetasFiltersState,
  context: MetasCardClickContext
): MetasCardClickResolution {
  switch (card) {
    case "TOTAL": {
      const hadFilters = hasActiveMetasFilters(current);
      return {
        nextFilters: { ...DEFAULT_METAS_FILTERS },
        toggledOff: false,
        clearedAll: hadFilters,
        shouldScrollToTable: true,
        message: hadFilters
          ? "Filtros limpos: exibindo todos os protocolos em esteira."
          : "Exibindo a base completa de protocolos em esteira.",
      };
    }

    case "ATRASADOS": {
      if (current.metaFilter === "ATRASADO - PENDENTE") {
        return {
          nextFilters: { ...current, metaFilter: "ALL" },
          toggledOff: true,
          clearedAll: false,
          shouldScrollToTable: false,
          message: "Filtro de protocolos atrasados removido.",
        };
      }
      if (context.countsForMetaSwitch.atrasados > 0) {
        return {
          nextFilters: {
            ...current,
            metaFilter: "ATRASADO - PENDENTE",
            statusFilter: "ALL",
          },
          toggledOff: false,
          clearedAll: false,
          shouldScrollToTable: true,
          message: `Mostrando ${context.countsForMetaSwitch.atrasados.toLocaleString("pt-BR")} protocolo(s) atrasado(s) no recorte atual.`,
        };
      }
      if (context.globalCounts.atrasados > 0) {
        return {
          nextFilters: { ...DEFAULT_METAS_FILTERS, metaFilter: "ATRASADO - PENDENTE" },
          toggledOff: false,
          clearedAll: false,
          shouldScrollToTable: true,
          message: `Alternado para ${context.globalCounts.atrasados.toLocaleString("pt-BR")} protocolo(s) atrasado(s) da base completa.`,
        };
      }
      return {
        nextFilters: current,
        toggledOff: false,
        clearedAll: false,
        shouldScrollToTable: false,
        message: "Não há protocolos atrasados no momento.",
      };
    }

    case "ENTREGUE_COM_ATRASO": {
      if (current.metaFilter === "META ESTOURADA") {
        return {
          nextFilters: { ...current, metaFilter: "ALL" },
          toggledOff: true,
          clearedAll: false,
          shouldScrollToTable: false,
          message: "Filtro de protocolos entregues com atraso removido.",
        };
      }
      if (context.countsForMetaSwitch.entregueComAtraso > 0) {
        return {
          nextFilters: {
            ...current,
            metaFilter: "META ESTOURADA",
            statusFilter: "ALL",
          },
          toggledOff: false,
          clearedAll: false,
          shouldScrollToTable: true,
          message: `Mostrando ${context.countsForMetaSwitch.entregueComAtraso.toLocaleString("pt-BR")} protocolo(s) entregue(s) com atraso no recorte atual.`,
        };
      }
      if (context.globalCounts.entregueComAtraso > 0) {
        return {
          nextFilters: { ...DEFAULT_METAS_FILTERS, metaFilter: "META ESTOURADA" },
          toggledOff: false,
          clearedAll: false,
          shouldScrollToTable: true,
          message: `Alternado para ${context.globalCounts.entregueComAtraso.toLocaleString("pt-BR")} protocolo(s) entregue(s) com atraso da base completa.`,
        };
      }
      return {
        nextFilters: current,
        toggledOff: false,
        clearedAll: false,
        shouldScrollToTable: false,
        message: "Não há protocolos entregues com atraso no momento.",
      };
    }

    case "GARGALO_FREQUENTE": {
      const target =
        context.activeTopGargaloName && context.activeTopGargaloName !== "Nenhum"
          ? context.activeTopGargaloName
          : context.globalTopGargaloName;
      if (!target || target === "Nenhum") {
        return {
          nextFilters: current,
          toggledOff: false,
          clearedAll: false,
          shouldScrollToTable: false,
          message: "Nenhum gargalo predominante identificado no recorte.",
        };
      }
      if (current.gargaloFilter === target) {
        return {
          nextFilters: { ...current, gargaloFilter: "ALL" },
          toggledOff: true,
          clearedAll: false,
          shouldScrollToTable: false,
          message: `Filtro do gargalo ${target.replace(" -> ", " → ")} removido.`,
        };
      }
      if (context.activeTopGargaloName === target) {
        return {
          nextFilters: { ...current, gargaloFilter: target },
          toggledOff: false,
          clearedAll: false,
          shouldScrollToTable: true,
          message: `Filtrando pelo gargalo mais frequente: ${target.replace(" -> ", " → ")}.`,
        };
      }
      return {
        nextFilters: { ...DEFAULT_METAS_FILTERS, gargaloFilter: target },
        toggledOff: false,
        clearedAll: false,
        shouldScrollToTable: true,
        message: `Alternado para o gargalo global: ${target.replace(" -> ", " → ")}.`,
      };
    }

    case "SEM_BALCAO_REGISTRADO": {
      if (current.balcaoFilter === "SEM_REG") {
        return {
          nextFilters: { ...current, balcaoFilter: "TODOS" },
          toggledOff: true,
          clearedAll: false,
          shouldScrollToTable: false,
          message: "Filtro de auditoria do balcão removido.",
        };
      }
      if (context.countsForBalcaoSwitch.semRegistro > 0) {
        return {
          nextFilters: { ...current, balcaoFilter: "SEM_REG" },
          toggledOff: false,
          clearedAll: false,
          shouldScrollToTable: true,
          message: `Mostrando ${context.countsForBalcaoSwitch.semRegistro.toLocaleString("pt-BR")} protocolo(s) sem BALCÃO REGISTRADO (ID 76).`,
        };
      }
      if (context.globalCounts.semRegistro > 0) {
        return {
          nextFilters: { ...DEFAULT_METAS_FILTERS, balcaoFilter: "SEM_REG" },
          toggledOff: false,
          clearedAll: false,
          shouldScrollToTable: true,
          message: `Alternado para ${context.globalCounts.semRegistro.toLocaleString("pt-BR")} protocolo(s) sem BALCÃO REGISTRADO (ID 76) da base completa.`,
        };
      }
      return {
        nextFilters: current,
        toggledOff: false,
        clearedAll: false,
        shouldScrollToTable: false,
        message: "Não há protocolos sem BALCÃO REGISTRADO (ID 76).",
      };
    }

    case "SEM_BALCAO_DEVOLVIDO": {
      if (current.balcaoFilter === "SEM_DEV") {
        return {
          nextFilters: { ...current, balcaoFilter: "TODOS" },
          toggledOff: true,
          clearedAll: false,
          shouldScrollToTable: false,
          message: "Filtro de auditoria do balcão removido.",
        };
      }
      if (context.countsForBalcaoSwitch.semDevolucao > 0) {
        return {
          nextFilters: { ...current, balcaoFilter: "SEM_DEV" },
          toggledOff: false,
          clearedAll: false,
          shouldScrollToTable: true,
          message: `Mostrando ${context.countsForBalcaoSwitch.semDevolucao.toLocaleString("pt-BR")} protocolo(s) sem BALCÃO DEVOLVIDO (ID 75).`,
        };
      }
      if (context.globalCounts.semDevolucao > 0) {
        return {
          nextFilters: { ...DEFAULT_METAS_FILTERS, balcaoFilter: "SEM_DEV" },
          toggledOff: false,
          clearedAll: false,
          shouldScrollToTable: true,
          message: `Alternado para ${context.globalCounts.semDevolucao.toLocaleString("pt-BR")} protocolo(s) sem BALCÃO DEVOLVIDO (ID 75) da base completa.`,
        };
      }
      return {
        nextFilters: current,
        toggledOff: false,
        clearedAll: false,
        shouldScrollToTable: false,
        message: "Não há protocolos sem BALCÃO DEVOLVIDO (ID 75).",
      };
    }
  }
}
