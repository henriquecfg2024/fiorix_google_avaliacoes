import { describe, expect, it } from "vitest";
import {
  DEFAULT_METAS_FILTERS,
  formatPercentShare,
  hasActiveMetasFilters,
  resolveMetasCardClick,
  summarizeMetasCardsMetrics,
  type MetasCardClickContext,
  type MetasClassifiedItem,
} from "@/lib/bi/metas-cards";

const SAMPLE_ITEMS: MetasClassifiedItem[] = [
  {
    status: "Atrasado",
    statusMeta: "ATRASADO - PENDENTE",
    badgeText: "Atrasado",
    topGargaloName: "QUALIFICACAO -> CALCULO",
    topGargaloKey: "D4_D5",
    semRegistro: true,
    semDevolucao: false,
  },
  {
    status: "Entregue com Atraso",
    statusMeta: "META ESTOURADA",
    badgeText: "Entregue com atraso",
    topGargaloName: "CONTRADITORIO -> EXTRATO",
    topGargaloKey: "D2_D3",
    semRegistro: false,
    semDevolucao: true,
  },
  {
    status: "Em dia",
    statusMeta: "NO PRAZO - PENDENTE",
    badgeText: "Em dia",
    topGargaloName: "CONTRADITORIO -> EXTRATO",
    topGargaloKey: "D2_D3",
    semRegistro: false,
    semDevolucao: false,
  },
  {
    status: "Em dia",
    statusMeta: "META BATIDA",
    badgeText: "No prazo",
    topGargaloName: "Nenhum",
    topGargaloKey: "NONE",
    semRegistro: false,
    semDevolucao: false,
  },
];

function makeContext(overrides?: Partial<MetasCardClickContext>): MetasCardClickContext {
  return {
    activeTopGargaloName: "CONTRADITORIO -> EXTRATO",
    globalTopGargaloName: "CONTRADITORIO -> EXTRATO",
    countsForMetaSwitch: { atrasados: 39, entregueComAtraso: 777 },
    countsForBalcaoSwitch: { semRegistro: 1290, semDevolucao: 1043 },
    globalCounts: { atrasados: 39, entregueComAtraso: 777, semRegistro: 1290, semDevolucao: 1043 },
    ...overrides,
  };
}

describe("BI Metas — 06 Cards Clicáveis e Dinâmicos", () => {
  it("calcula dinamicamente todos os 6 KPIs e desempata gargalo de forma determinística", () => {
    const metrics = summarizeMetasCardsMetrics(SAMPLE_ITEMS);
    expect(metrics).toEqual({
      total: 4,
      atrasados: 1,
      entregueComAtraso: 1,
      topGargalo: { name: "CONTRADITORIO -> EXTRATO", count: 2 },
      semRegistro: 1,
      semDevolucao: 1,
    });

    const tie = summarizeMetasCardsMetrics([
      {
        status: "Em dia",
        statusMeta: "NO PRAZO - PENDENTE",
        badgeText: "Em dia",
        topGargaloName: "QUALIFICACAO -> CALCULO",
        topGargaloKey: "D4_D5",
        semRegistro: false,
        semDevolucao: false,
      },
      {
        status: "Em dia",
        statusMeta: "NO PRAZO - PENDENTE",
        badgeText: "Em dia",
        topGargaloName: "CALCULO -> IMPRESSAO",
        topGargaloKey: "D5_D8",
        semRegistro: false,
        semDevolucao: false,
      },
    ]);
    expect(tie.topGargalo).toEqual({ name: "CALCULO -> IMPRESSAO", count: 1 });
  });

  it("formata percentuais com segurança contra divisão por zero e detecta filtros ativos", () => {
    expect(formatPercentShare(0, 0)).toBe("0%");
    expect(formatPercentShare(0, 100)).toBe("0%");
    expect(formatPercentShare(39, 4587)).toBe("0,9%");
    expect(formatPercentShare(777, 4587)).toBe("16,9%");
    expect(formatPercentShare(10, 10)).toBe("100%");

    expect(hasActiveMetasFilters(DEFAULT_METAS_FILTERS)).toBe(false);
    expect(hasActiveMetasFilters({ ...DEFAULT_METAS_FILTERS, search: "   " })).toBe(false);
    expect(hasActiveMetasFilters({ ...DEFAULT_METAS_FILTERS, metaFilter: "META ESTOURADA" })).toBe(true);
    expect(hasActiveMetasFilters({ ...DEFAULT_METAS_FILTERS, balcaoFilter: "SEM_REG" })).toBe(true);
  });

  it("faz ativação, toggle off e drill-down combinado sem perder filtros quando interseção > 0", () => {
    const step1 = resolveMetasCardClick("ATRASADOS", DEFAULT_METAS_FILTERS, makeContext());
    expect(step1.nextFilters.metaFilter).toBe("ATRASADO - PENDENTE");
    expect(step1.nextFilters.statusFilter).toBe("ALL");
    expect(step1.shouldScrollToTable).toBe(true);

    const step2 = resolveMetasCardClick(
      "SEM_BALCAO_REGISTRADO",
      step1.nextFilters,
      makeContext({ countsForBalcaoSwitch: { semRegistro: 12, semDevolucao: 4 } })
    );
    expect(step2.nextFilters.metaFilter).toBe("ATRASADO - PENDENTE");
    expect(step2.nextFilters.balcaoFilter).toBe("SEM_REG");

    const step3 = resolveMetasCardClick("ATRASADOS", step2.nextFilters, makeContext());
    expect(step3.toggledOff).toBe(true);
    expect(step3.nextFilters.metaFilter).toBe("ALL");
    expect(step3.nextFilters.balcaoFilter).toBe("SEM_REG");
  });

  it("faz troca limpa (anti-tela-vazia) quando a interseção seria zero e reseta tudo no card TOTAL", () => {
    const current = {
      search: "654",
      statusFilter: "Em dia",
      metaFilter: "ATRASADO - PENDENTE",
      gargaloFilter: "QUALIFICACAO -> CALCULO",
      balcaoFilter: "SEM_REG" as const,
    };

    const switched = resolveMetasCardClick(
      "ENTREGUE_COM_ATRASO",
      current,
      makeContext({ countsForMetaSwitch: { atrasados: 0, entregueComAtraso: 0 } })
    );
    expect(switched.nextFilters).toEqual({
      ...DEFAULT_METAS_FILTERS,
      metaFilter: "META ESTOURADA",
    });

    const switchedBalcao = resolveMetasCardClick(
      "SEM_BALCAO_DEVOLVIDO",
      current,
      makeContext({ countsForBalcaoSwitch: { semRegistro: 0, semDevolucao: 0 } })
    );
    expect(switchedBalcao.nextFilters).toEqual({
      ...DEFAULT_METAS_FILTERS,
      balcaoFilter: "SEM_DEV",
    });

    const reset = resolveMetasCardClick("TOTAL", current, makeContext());
    expect(reset.clearedAll).toBe(true);
    expect(reset.nextFilters).toEqual(DEFAULT_METAS_FILTERS);
  });

  it("aciona o card GARGALO_FREQUENTE com drill-down, toggle e fallback global", () => {
    const applied = resolveMetasCardClick("GARGALO_FREQUENTE", DEFAULT_METAS_FILTERS, makeContext());
    expect(applied.nextFilters.gargaloFilter).toBe("CONTRADITORIO -> EXTRATO");

    const toggled = resolveMetasCardClick("GARGALO_FREQUENTE", applied.nextFilters, makeContext());
    expect(toggled.toggledOff).toBe(true);
    expect(toggled.nextFilters.gargaloFilter).toBe("ALL");

    const globalFallback = resolveMetasCardClick(
      "GARGALO_FREQUENTE",
      { ...DEFAULT_METAS_FILTERS, search: "999999" },
      makeContext({ activeTopGargaloName: "Nenhum", globalTopGargaloName: "CALCULO -> IMPRESSAO" })
    );
    expect(globalFallback.nextFilters).toEqual({
      ...DEFAULT_METAS_FILTERS,
      gargaloFilter: "CALCULO -> IMPRESSAO",
    });
  });
});
