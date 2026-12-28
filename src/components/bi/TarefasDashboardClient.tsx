"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { escapeCsvCell } from "@/lib/security/csv-escape";
import { ProtocoloLink } from "@/components/ui/EntityLinks";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Clock,
  Eye,
  EyeOff,
  Filter,
  Layers,
  Printer,
  RefreshCw,
  Search,
  Users,
  X,
} from "lucide-react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DataFreshness,
  EmptyState,
  ExportMenu,
  KpiCard,
} from "@/components/ui/fiorix-kit";

interface TarefaRecord {
  protocolo: number;
  seqTitulo: number;
  dataEntrada: string | null;
  dtPrevisao: string | null;
  diasParaPrevisao: number;
  statusPrevisao: string;
  nivelRisco: string;
  idServico: string | null;
  numeroServico: string | null;
  itemServico: string | null;
  dataServico: string | null;
  vencimentoServico: string | null;
  idTarefa: string;
  tarefa: string;
  dataCadastroTarefa: string | null;
  statusTarefa: string | null;
  dataAbertura: string | null;
  dataFinalizacao: string | null;
  situacaoTarefa: string;
  idUsuario: string | null;
  responsavel: string;
  tipo: string;
  natureza: string;
  dtRetirada?: string | null;
  dtDevolucao?: string | null;
}

type KpiFilter =
  | "VENCEM_HOJE"
  | "VENCEM_AMANHA"
  | "PROXIMOS_3_DIAS"
  | "ATRASADOS"
  | "RISCO_CRITICO"
  | "EM_ANDAMENTO";

type SortKey =
  | "protocolo"
  | "dtPrevisao"
  | "statusPrevisao"
  | "nivelRisco"
  | "tarefa"
  | "responsavel"
  | "situacaoTarefa"
  | "tipoNatureza";

type SortDirection = "asc" | "desc";

const tarefaCollator = new Intl.Collator("pt-BR", {
  numeric: true,
  sensitivity: "base",
});

const kpiFilterLabels: Record<KpiFilter, string> = {
  VENCEM_HOJE: "Vencem Hoje",
  VENCEM_AMANHA: "Vencem Amanhã",
  PROXIMOS_3_DIAS: "Próximos 3 Dias",
  ATRASADOS: "Atrasados",
  RISCO_CRITICO: "Risco Crítico",
  EM_ANDAMENTO: "Em Andamento",
};

function matchesKpiFilter(
  tarefa: TarefaRecord,
  filter: KpiFilter | null,
  todayStr: string,
  tomorrowStr: string,
  protocolosAbertos?: Set<number>
) {
  if (!filter) return true;

  const situacao = (tarefa.situacaoTarefa || "").trim().toUpperCase();
  const statusPrev = (tarefa.statusPrevisao || "").trim().toUpperCase();
  const risco = (tarefa.nivelRisco || "").trim().toUpperCase();
  const dtStr = tarefa.dtPrevisao?.split("T")[0] || "";
  const isAberto = !protocolosAbertos || protocolosAbertos.has(tarefa.protocolo);

  // Para filtros de prazo/risco, só considerar protocolos que ainda têm tarefas abertas
  if (filter === "VENCEM_HOJE") return isAberto && dtStr === todayStr;
  if (filter === "VENCEM_AMANHA") return isAberto && dtStr === tomorrowStr;

  if (filter === "PROXIMOS_3_DIAS") {
    if (!tarefa.dtPrevisao || !isAberto) return false;
    const dNow = new Date();
    dNow.setHours(0, 0, 0, 0);
    const d3DaysLater = new Date(dNow);
    d3DaysLater.setDate(d3DaysLater.getDate() + 3);
    const dPrev = new Date(tarefa.dtPrevisao);
    dPrev.setHours(0, 0, 0, 0);
    return dPrev >= dNow && dPrev <= d3DaysLater;
  }

  if (filter === "ATRASADOS") return isAberto && (statusPrev === "ATRASADO" || statusPrev === "ESTOURADO");
  if (filter === "RISCO_CRITICO") return isAberto && (risco === "CRITICO" || risco === "CRÍTICO" || risco === "ALTO");

  return isAberto && (situacao === "EM ANDAMENTO" || situacao === "ABERTA" || situacao === "PENDENTE" || situacao === "AGUARDANDO" || situacao !== "FINALIZADA");
}

const taskPanelClass =
  "rounded-[24px] border border-white/20 bg-[#0B1020]/90 p-6 shadow-sm backdrop-blur-xl";
const chartVisibilityStorageKey = "fiorix:tarefas:chart-visibility";

function escapePrintValue(value: unknown) {
  return String(value ?? "-")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function formatDisplayDate(dateStr: string | null | undefined): string {
  if (!dateStr) return "-";
  const clean = String(dateStr).trim();
  const datePart = clean.split("T")[0].split(" ")[0];
  if (/^\d{4}-\d{2}-\d{2}$/.test(datePart)) {
    const [y, m, d] = datePart.split("-");
    return `${d}/${m}/${y}`;
  }
  return clean;
}

export function TarefasDashboardClient() {
  const currentYear = useMemo(() => new Date().getFullYear(), []);
  const cutoffOldYear = currentYear - 2;
  const [tarefas, setTarefas] = useState<TarefaRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedAno, setSelectedAno] = useState<string>("ALL");
  const [selectedTipoAto, setSelectedTipoAto] = useState<string>("ALL");
  const [filterRangeDays, setFilterRangeDays] = useState<number>(15);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedTarefa, setSelectedTarefa] = useState<string>("ALL");
  const [selectedResponsavel, setSelectedResponsavel] = useState<string>("ALL");
  const [selectedPrevisao, setSelectedPrevisao] = useState<string>("ALL");
  const [selectedRisco, setSelectedRisco] = useState<string>("ALL");
  const [selectedStatusPrevisao, setSelectedStatusPrevisao] = useState<string>("ALL");
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [activeKpiFilter, setActiveKpiFilter] = useState<KpiFilter | null>(null);
  const [sortConfig, setSortConfig] = useState<{
    key: SortKey;
    direction: SortDirection;
  } | null>(null);
  const [isPrintPreviewOpen, setIsPrintPreviewOpen] = useState(false);
  const [printPreviewGeneratedAt, setPrintPreviewGeneratedAt] = useState<Date | null>(null);
  const [visibleCharts, setVisibleCharts] = useState({
    previsao: true,
    cargaTarefa: true,
  });
  const [lastLoadedAt, setLastLoadedAt] = useState<string | null>(null);
  const lastLoadedAtMsRef = useRef<number>(0);

  const fetchData = useCallback(async () => {
    if (typeof document !== "undefined" && document.visibilityState === "hidden") return;

    setIsLoading(true);
    try {
      const res = await fetch("/api/bi/tarefas/data");
      const data = await res.json();
      if (data.success) {
        setTarefas(data.tarefas || []);
        const now = Date.now();
        lastLoadedAtMsRef.current = now;
        setLastLoadedAt(new Date(now).toISOString());
      } else {
        toast.error("Erro ao carregar dados de tarefas: " + (data.error || ""));
      }
    } catch (err: unknown) {
      toast.error("Falha ao comunicar com o servidor: " + (err instanceof Error ? err.message : "Erro desconhecido."));
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
    const intervalId = window.setInterval(fetchData, 300000);
    const handleVisibilityChange = () => {
      if (
        document.visibilityState === "visible" &&
        Date.now() - lastLoadedAtMsRef.current >= 300000
      ) {
        void fetchData();
      }
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [fetchData]);

  useEffect(() => {
    try {
      const savedVisibility = window.localStorage.getItem(chartVisibilityStorageKey);
      if (!savedVisibility) return;

      const parsedVisibility = JSON.parse(savedVisibility) as Partial<typeof visibleCharts>;
      setVisibleCharts({
        previsao: parsedVisibility.previsao !== false,
        cargaTarefa: parsedVisibility.cargaTarefa !== false,
      });
    } catch {
      // Mantém os dois gráficos visíveis quando a preferência não puder ser lida.
    }
  }, []);

  const toggleChartVisibility = (chart: keyof typeof visibleCharts) => {
    setVisibleCharts((current) => {
      const next = { ...current, [chart]: !current[chart] };
      window.localStorage.setItem(chartVisibilityStorageKey, JSON.stringify(next));
      return next;
    });
  };

  // Datas de referência
  const todayStr = useMemo(() => new Date().toISOString().split("T")[0], []);
  const tomorrowStr = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return d.toISOString().split("T")[0];
  }, []);

  // Funções auxiliares para escopo de análise
  const getTarefaYear = (t: TarefaRecord): number | null => {
    const dStr = t.dataEntrada || t.dataCadastroTarefa || t.dataAbertura || t.dtPrevisao;
    if (!dStr) return null;
    const match = dStr.match(/^(\d{4})/);
    if (match) return parseInt(match[1], 10);
    const d = new Date(dStr);
    return isNaN(d.getFullYear()) ? null : d.getFullYear();
  };

  const isPrenotacaoAto = (t: TarefaRecord): boolean => {
    const tipo = (t.tipo || "").toUpperCase();
    return tipo.startsWith("PRENOTAD");
  };

  // Base escopada por Ano e Tipo de Ato (Alinhamento Metas x Tarefas)
  const tarefasEscopadas = useMemo(() => {
    return tarefas.filter((t) => {
      if (selectedAno !== "ALL") {
        const year = getTarefaYear(t);
        if (selectedAno === "ANTERIORES") {
          if (year === null || year >= cutoffOldYear) return false;
        } else if (String(year) !== selectedAno) {
          return false;
        }
      }

      if (selectedTipoAto !== "ALL") {
        const isPrenot = isPrenotacaoAto(t);
        if (selectedTipoAto === "PRENOTACAO" && !isPrenot) return false;
        if (selectedTipoAto === "ATOS_ESPECIAIS" && isPrenot) return false;
        if (selectedTipoAto !== "PRENOTACAO" && selectedTipoAto !== "ATOS_ESPECIAIS") {
          if ((t.tipo || "").trim().toUpperCase() !== selectedTipoAto.toUpperCase()) return false;
        }
      }

      return true;
    });
  }, [tarefas, selectedAno, selectedTipoAto, cutoffOldYear]);

  // Lista de Tipos de Atos Únicos para filtro
  const listaTiposUnicos = useMemo(() => {
    const setTipo = new Set<string>();
    tarefas.forEach((t) => {
      const tipo = (t.tipo || "").trim().toUpperCase();
      if (tipo && !tipo.startsWith("PRENOTAD")) {
        setTipo.add(tipo);
      }
    });
    return Array.from(setTipo).sort();
  }, [tarefas]);

  // Pré-computar quais protocolos ainda estão pendentes (sem retirada no balcão)
  // Um protocolo com dtRetirada (DTRetirda) já foi retirado e NÃO deve constar nos atrasados nem tarefas pendentes
  const protocolosAbertos = useMemo(() => {
    const protocolosRetirados = new Set<number>();
    tarefasEscopadas.forEach((t) => {
      if (t.dtRetirada) {
        protocolosRetirados.add(t.protocolo);
      }
    });

    const set = new Set<number>();
    tarefasEscopadas.forEach((t) => {
      if (!protocolosRetirados.has(t.protocolo)) {
        set.add(t.protocolo);
      }
    });
    return set;
  }, [tarefasEscopadas]);

  // Métricas dos 6 KPI Cards
  const kpis = useMemo(() => {
    const hojeProtSet = new Set<number>();
    const amanhaProtSet = new Set<number>();
    const prox3DiasProtSet = new Set<number>();
    const atrasadosProtSet = new Set<number>();
    const riscoCriticoProtSet = new Set<number>();
    let tarefasEmAndamentoCount = 0;

    const dNow = new Date();
    dNow.setHours(0, 0, 0, 0);

    const d3DaysLater = new Date(dNow);
    d3DaysLater.setDate(d3DaysLater.getDate() + 3);

    tarefasEscopadas.forEach((t) => {
      const p = t.protocolo;
      const situacao = (t.situacaoTarefa || "").trim().toUpperCase();
      const statusPrev = (t.statusPrevisao || "").trim().toUpperCase();
      const risco = (t.nivelRisco || "").trim().toUpperCase();
      const isAberto = protocolosAbertos.has(p);

      if (situacao === "EM ANDAMENTO" || situacao === "ABERTA" || situacao === "PENDENTE" || situacao === "AGUARDANDO" || situacao !== "FINALIZADA") {
        tarefasEmAndamentoCount++;
      }

      // Só conta atrasado/risco se o protocolo tem tarefas ainda abertas
      if (isAberto && (statusPrev === "ATRASADO" || statusPrev === "ESTOURADO")) {
        if (p > 0) atrasadosProtSet.add(p);
      }

      if (isAberto && (risco === "CRITICO" || risco === "CRÍTICO" || risco === "ALTO")) {
        if (p > 0) riscoCriticoProtSet.add(p);
      }

      if (t.dtPrevisao && isAberto) {
        const dtStr = t.dtPrevisao.split("T")[0];
        if (dtStr === todayStr && p > 0) hojeProtSet.add(p);
        if (dtStr === tomorrowStr && p > 0) amanhaProtSet.add(p);

        const dPrev = new Date(t.dtPrevisao);
        dPrev.setHours(0, 0, 0, 0);
        if (dPrev >= dNow && dPrev <= d3DaysLater && p > 0) {
          prox3DiasProtSet.add(p);
        }
      }
    });

    return {
      vencemHoje: hojeProtSet.size,
      vencemAmanha: amanhaProtSet.size,
      prox3Dias: prox3DiasProtSet.size,
      atrasados: atrasadosProtSet.size,
      riscoCritico: riscoCriticoProtSet.size,
      tarefasEmAndamento: tarefasEmAndamentoCount,
    };
  }, [tarefasEscopadas, todayStr, tomorrowStr, protocolosAbertos]);

  // Gráfico 1: Previsão de Protocolos por Dia
  const chartPrevisaoPorDia = useMemo(() => {
    const mapDays: Record<string, Set<number>> = {};
    const dNow = new Date();
    dNow.setHours(0, 0, 0, 0);

    for (let i = 0; i < filterRangeDays; i++) {
      const d = new Date(dNow);
      d.setDate(d.getDate() + i);
      const key = d.toISOString().split("T")[0];
      mapDays[key] = new Set<number>();
    }

    tarefasEscopadas.forEach((t) => {
      if (t.dtPrevisao && t.protocolo > 0) {
        const dtKey = t.dtPrevisao.split("T")[0];
        if (mapDays[dtKey]) {
          mapDays[dtKey].add(t.protocolo);
        }
      }
    });

    return Object.entries(mapDays).map(([dateStr, protSet]) => {
      const [, m, d] = dateStr.split("-");
      return {
        dataLabel: `${d}/${m}`,
        fullDate: dateStr,
        protocolos: protSet.size,
      };
    });
  }, [tarefasEscopadas, filterRangeDays]);

  // Gráfico 2: Carga Atual por Tarefa
  const chartCargaPorTarefa = useMemo(() => {
    const mapTarefas: Record<string, { tarefasCount: number; protSet: Set<number> }> = {};

    tarefasEscopadas.forEach((t) => {
      const name = (t.tarefa || "Outros").trim().toUpperCase();
      if (!mapTarefas[name]) {
        mapTarefas[name] = { tarefasCount: 0, protSet: new Set<number>() };
      }
      mapTarefas[name].tarefasCount++;
      if (t.protocolo > 0) mapTarefas[name].protSet.add(t.protocolo);
    });

    return Object.entries(mapTarefas)
      .map(([nome, val]) => ({
        nome,
        tarefasCount: val.tarefasCount,
        protocolos: val.protSet.size,
      }))
      .sort((a, b) => b.tarefasCount - a.tarefasCount)
      .slice(0, 10);
  }, [tarefasEscopadas]);

  // Lista de Opções para Filtros
  const listaTarefasUnicas = useMemo(() => {
    const setT = new Set<string>();
    tarefasEscopadas.forEach((t) => t.tarefa && setT.add(t.tarefa.trim().toUpperCase()));
    return Array.from(setT).sort();
  }, [tarefasEscopadas]);

  const listaResponsaveisUnicos = useMemo(() => {
    const setR = new Set<string>();
    tarefasEscopadas.forEach((t) => t.responsavel && setR.add(t.responsavel.trim()));
    return Array.from(setR).sort();
  }, [tarefasEscopadas]);

  const listaPrevisoesUnicas = useMemo(() => {
    const setP = new Set<string>();
    tarefasEscopadas.forEach((t) => {
      if (selectedResponsavel !== "ALL" && t.responsavel.trim() !== selectedResponsavel) return;
      const previsao = t.dtPrevisao?.split("T")[0];
      if (previsao) setP.add(previsao);
    });
    return Array.from(setP).sort();
  }, [tarefasEscopadas, selectedResponsavel]);

  // Tabela Sintética: Carga por Responsável
  const cargaPorResponsavel = useMemo(() => {
    const mapResp: Record<
      string,
      {
        responsavel: string;
        tarefasCount: number;
        protSet: Set<number>;
        vencemHoje: Set<number>;
        vencemAmanha: Set<number>;
        riscoCritico: Set<number>;
      }
    > = {};

    tarefasEscopadas.filter((t) => matchesKpiFilter(t, activeKpiFilter, todayStr, tomorrowStr, protocolosAbertos)).forEach((t) => {
      const resp = (t.responsavel || "Não Atribuído").trim();
      if (!mapResp[resp]) {
        mapResp[resp] = {
          responsavel: resp,
          tarefasCount: 0,
          protSet: new Set<number>(),
          vencemHoje: new Set<number>(),
          vencemAmanha: new Set<number>(),
          riscoCritico: new Set<number>(),
        };
      }

      mapResp[resp].tarefasCount++;
      if (t.protocolo > 0) {
        mapResp[resp].protSet.add(t.protocolo);
        if (t.dtPrevisao) {
          const dtStr = t.dtPrevisao.split("T")[0];
          if (dtStr === todayStr) mapResp[resp].vencemHoje.add(t.protocolo);
          if (dtStr === tomorrowStr) mapResp[resp].vencemAmanha.add(t.protocolo);
        }
        const risco = (t.nivelRisco || "").toUpperCase();
        if (risco === "CRITICO" || risco === "CRÍTICO" || risco === "ALTO") {
          mapResp[resp].riscoCritico.add(t.protocolo);
        }
      }
    });

    return Object.values(mapResp)
      .map((r) => ({
        responsavel: r.responsavel,
        tarefasCount: r.tarefasCount,
        protocolos: r.protSet.size,
        vencemHoje: r.vencemHoje.size,
        vencemAmanha: r.vencemAmanha.size,
        riscoCritico: r.riscoCritico.size,
      }))
      .sort((a, b) => b.tarefasCount - a.tarefasCount);
  }, [tarefasEscopadas, todayStr, tomorrowStr, activeKpiFilter, protocolosAbertos]);

  const responsaveisExibidos = activeKpiFilter ? cargaPorResponsavel : cargaPorResponsavel.slice(0, 10);

  // Tabela Filtrada de Tarefas
  const tarefasFiltradas = useMemo(() => {
    return tarefasEscopadas.filter((t) => {
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const protStr = String(t.protocolo);
        const respStr = (t.responsavel || "").toLowerCase();
        const tarStr = (t.tarefa || "").toLowerCase();
        const natStr = (t.natureza || "").toLowerCase();
        const tipoStr = (t.tipo || "").toLowerCase();

        if (
          !protStr.includes(q) &&
          !respStr.includes(q) &&
          !tarStr.includes(q) &&
          !natStr.includes(q) &&
          !tipoStr.includes(q)
        ) {
          return false;
        }
      }

      if (selectedTarefa !== "ALL" && t.tarefa.trim().toUpperCase() !== selectedTarefa) {
        return false;
      }

      if (selectedResponsavel !== "ALL" && t.responsavel.trim() !== selectedResponsavel) {
        return false;
      }

      if (selectedPrevisao !== "ALL" && t.dtPrevisao?.split("T")[0] !== selectedPrevisao) {
        return false;
      }

      if (selectedRisco !== "ALL") {
        const r = (t.nivelRisco || "").toUpperCase();
        if (selectedRisco === "CRITICO" && !r.includes("CRITIC")) return false;
        if (selectedRisco === "NORMAL" && r.includes("CRITIC")) return false;
      }

      if (selectedStatusPrevisao !== "ALL") {
        const s = (t.statusPrevisao || "").toUpperCase();
        if (selectedStatusPrevisao === "ATRASADO" && !s.includes("ATRASAD")) return false;
        if (selectedStatusPrevisao === "NO_PRAZO" && s.includes("ATRASAD")) return false;
      }

      if (!matchesKpiFilter(t, activeKpiFilter, todayStr, tomorrowStr, protocolosAbertos)) return false;

      return true;
    });
  }, [
    tarefasEscopadas,
    searchQuery,
    selectedTarefa,
    selectedResponsavel,
    selectedPrevisao,
    selectedRisco,
    selectedStatusPrevisao,
    activeKpiFilter,
    todayStr,
    tomorrowStr,
    protocolosAbertos,
  ]);

  const tarefasOrdenadas = useMemo(() => {
    if (!sortConfig) return tarefasFiltradas;

    const getSortValue = (tarefa: TarefaRecord): string | number | null => {
      switch (sortConfig.key) {
        case "protocolo":
          return tarefa.protocolo;
        case "dtPrevisao": {
          if (!tarefa.dtPrevisao) return null;
          const timestamp = new Date(tarefa.dtPrevisao).getTime();
          return Number.isNaN(timestamp) ? null : timestamp;
        }
        case "statusPrevisao":
          return (tarefa.statusPrevisao || "").toUpperCase().includes("ATRASAD")
            ? "ATRASADO"
            : "NO PRAZO";
        case "nivelRisco":
          return (tarefa.nivelRisco || "").toUpperCase().includes("CRITIC")
            ? "CRITICO"
            : "NORMAL";
        case "tarefa":
          return tarefa.tarefa;
        case "responsavel":
          return tarefa.responsavel;
        case "situacaoTarefa":
          return tarefa.situacaoTarefa;
        case "tipoNatureza":
          return `${tarefa.tipo || ""} ${tarefa.natureza || ""}`.trim();
      }
    };

    return tarefasFiltradas
      .map((tarefa, originalIndex) => ({ tarefa, originalIndex }))
      .sort((a, b) => {
        const valueA = getSortValue(a.tarefa);
        const valueB = getSortValue(b.tarefa);

        const isEmptyA = valueA === null || valueA === "";
        const isEmptyB = valueB === null || valueB === "";
        if (isEmptyA && isEmptyB) return a.originalIndex - b.originalIndex;
        if (isEmptyA) return 1;
        if (isEmptyB) return -1;

        const comparison =
          typeof valueA === "number" && typeof valueB === "number"
            ? valueA - valueB
            : tarefaCollator.compare(String(valueA), String(valueB));

        if (comparison === 0) return a.originalIndex - b.originalIndex;
        return sortConfig.direction === "asc" ? comparison : -comparison;
      })
      .map(({ tarefa }) => tarefa);
  }, [tarefasFiltradas, sortConfig]);

  const totalPages = Math.max(1, Math.ceil(tarefasOrdenadas.length / pageSize));
  const safeCurrentPage = Math.min(currentPage, totalPages);
  const startItem = tarefasOrdenadas.length > 0 ? (safeCurrentPage - 1) * pageSize + 1 : 0;
  const endItem = Math.min(safeCurrentPage * pageSize, tarefasOrdenadas.length);
  const tarefasPaginadas = useMemo(
    () => tarefasOrdenadas.slice((safeCurrentPage - 1) * pageSize, safeCurrentPage * pageSize),
    [tarefasOrdenadas, safeCurrentPage, pageSize]
  );

  const handleSort = (key: SortKey) => {
    setSortConfig((current) => ({
      key,
      direction: current?.key === key && current.direction === "asc" ? "desc" : "asc",
    }));
    setCurrentPage(1);
  };

  const renderSortIcon = (key: SortKey) => {
    if (sortConfig?.key !== key) {
      return <ArrowUpDown className="h-3.5 w-3.5 text-white/30" aria-hidden="true" />;
    }

    return sortConfig.direction === "asc" ? (
      <ArrowUp className="h-3.5 w-3.5 text-purple-300" aria-hidden="true" />
    ) : (
      <ArrowDown className="h-3.5 w-3.5 text-purple-300" aria-hidden="true" />
    );
  };

  const getAriaSort = (key: SortKey): "ascending" | "descending" | "none" => {
    if (sortConfig?.key !== key) return "none";
    return sortConfig.direction === "asc" ? "ascending" : "descending";
  };

  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, selectedTarefa, selectedResponsavel, selectedPrevisao, selectedRisco, selectedStatusPrevisao, activeKpiFilter, pageSize]);

  const handleKpiFilter = (filter: KpiFilter) => {
    const nextFilter = activeKpiFilter === filter ? null : filter;
    setActiveKpiFilter(nextFilter);
    if (nextFilter) {
      setSearchQuery("");
      setSelectedTarefa("ALL");
      setSelectedResponsavel("ALL");
      setSelectedPrevisao("ALL");
      setSelectedRisco("ALL");
      setSelectedStatusPrevisao("ALL");
    }
    setCurrentPage(1);
    window.requestAnimationFrame(() => {
      document.getElementById("tarefas-detalhamento")?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  };

  // Exportação CSV
  const handleExportCSV = () => {
    if (tarefasFiltradas.length === 0) {
      toast.error("Nenhum registro para exportar.");
      return;
    }

    const headers = [
      "PROTOCOLO",
      "SEQ_TITULO",
      "DT_PREVISAO",
      "STATUS_PREVISAO",
      "NIVEL_RISCO",
      "TAREFA",
      "RESPONSAVEL",
      "SITUACAO_TAREFA",
      "DATA_ABERTURA",
      "TIPO",
      "NATUREZA",
    ];

    const csvRows = [
      headers.join(";"),
      ...tarefasOrdenadas.map((r) =>
        [
          r.protocolo,
          r.seqTitulo,
          escapeCsvCell(formatDisplayDate(r.dtPrevisao)),
          escapeCsvCell(r.statusPrevisao),
          escapeCsvCell(r.nivelRisco),
          escapeCsvCell(r.tarefa || ""),
          escapeCsvCell(r.responsavel || ""),
          escapeCsvCell(r.situacaoTarefa),
          escapeCsvCell(formatDisplayDate(r.dataAbertura)),
          escapeCsvCell(r.tipo || ""),
          escapeCsvCell(r.natureza || ""),
        ].join(";")
      ),
    ];

    const blob = new Blob([csvRows.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `fiorix_tarefas_${new Date().toISOString().split("T")[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success("Relatório CSV de Tarefas exportado com sucesso!");
  };

  const printCriticality =
    activeKpiFilter === "RISCO_CRITICO" || selectedRisco === "CRITICO"
      ? "Crítico / Alto"
      : selectedRisco === "NORMAL"
        ? "Normal / Baixo"
        : "Todas as criticidades";
  const printResponsavel = selectedResponsavel === "ALL" ? "Todos" : selectedResponsavel;
  const printPrevisao =
    selectedPrevisao === "ALL"
      ? "Todas"
      : formatDisplayDate(selectedPrevisao);

  const handleOpenPrintPreview = () => {
    if (tarefasFiltradas.length === 0) {
      toast.error("Nenhum registro para visualizar com os filtros atuais.");
      return;
    }

    setPrintPreviewGeneratedAt(new Date());
    setIsPrintPreviewOpen(true);
  };

  const handlePrintReport = () => {
    if (tarefasFiltradas.length === 0) {
      toast.error("Nenhum registro para imprimir com os filtros atuais.");
      return;
    }

    const generatedAt = printPreviewGeneratedAt || new Date();
    const rows = tarefasOrdenadas
      .map(
        (row) => `<tr>
          <td>${escapePrintValue(row.protocolo)}</td>
          <td>${escapePrintValue(formatDisplayDate(row.dtPrevisao))}</td>
          <td>${escapePrintValue(row.statusPrevisao)}</td>
          <td>${escapePrintValue(row.nivelRisco)}</td>
          <td>${escapePrintValue(row.tarefa)}</td>
          <td>${escapePrintValue(row.responsavel)}</td>
          <td>${escapePrintValue(row.situacaoTarefa)}</td>
          <td>${escapePrintValue(`${row.tipo}${row.natureza ? ` • ${row.natureza}` : ""}`)}</td>
        </tr>`
      )
      .join("");

    const printWindow = window.open("", "_blank", "width=1400,height=900");
    if (!printWindow) {
      toast.error("Permita pop-ups para imprimir o relatório.");
      return;
    }

    printWindow.document.write(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8" />
      <title>Relatório de Tarefas — ${escapePrintValue(printCriticality)}</title>
      <style>
        @page { size: landscape; margin: 12mm; }
        * { box-sizing: border-box; }
        body { margin: 0; color: #111827; font: 10px Arial, sans-serif; }
        h1 { margin: 0 0 4px; font-size: 18px; }
        p { margin: 0 0 14px; color: #4b5563; font-size: 11px; }
        table { width: 100%; border-collapse: collapse; }
        th { padding: 7px 6px; border: 1px solid #cbd5e1; background: #e5e7eb; text-align: left; font-size: 9px; text-transform: uppercase; }
        td { padding: 6px; border: 1px solid #e5e7eb; vertical-align: top; }
        tr:nth-child(even) { background: #f8fafc; }
        footer { margin-top: 12px; color: #64748b; font-size: 9px; }
      </style></head><body>
      <h1>Relatório de Tarefas por Criticidade</h1>
      <p>Responsável: <strong>${escapePrintValue(printResponsavel)}</strong> · Previsão: <strong>${escapePrintValue(printPrevisao)}</strong> · Criticidade: <strong>${escapePrintValue(printCriticality)}</strong> · ${tarefasFiltradas.length.toLocaleString("pt-BR")} registros · Gerado em ${escapePrintValue(generatedAt.toLocaleString("pt-BR"))}</p>
      <table><thead><tr><th>Protocolo</th><th>Previsão</th><th>Status</th><th>Nível de risco</th><th>Tarefa</th><th>Responsável</th><th>Situação</th><th>Tipo / Natureza</th></tr></thead><tbody>${rows}</tbody></table>
      <footer>FIORIX · Relatório gerado a partir dos filtros aplicados na tela Tarefas.</footer>
      </body></html>`);
    printWindow.document.close();
    printWindow.focus();
    setIsPrintPreviewOpen(false);
    window.setTimeout(() => {
      printWindow.print();
      printWindow.close();
    }, 250);
  };

  return (
    <div className="space-y-6">
      {/* Barra de Escopo de Visualização / Filtro de Cohort (Ano e Tipo de Ato) */}
      <div className="flex flex-col gap-4 rounded-[24px] border border-white/20 bg-[#0B1020]/90 p-5 shadow-sm backdrop-blur-xl md:flex-row md:items-center md:justify-between text-white">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-purple-500/30 bg-purple-500/15 text-purple-400">
            <Filter className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold text-white tracking-tight">Escopo do Estoque</h3>
              {(selectedAno !== "ALL" || selectedTipoAto !== "ALL") && (
                <Badge className="border-purple-500/30 bg-purple-500/20 text-[10px] text-purple-200">
                  Filtro Ativo ({tarefasEscopadas.length} tarefas)
                </Badge>
              )}
            </div>
            <p className="text-xs text-white/60">
              {selectedAno === String(currentYear) && selectedTipoAto === "PRENOTACAO"
                ? `🎯 Amostragem alinhada com o universo do BI METAS (${currentYear} • Prenotações)`
                : "Alinhe a amostragem com o METAS ou visualize todo o estoque ativo do cartório."}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Seletor Ano de Entrada */}
          <div className="flex items-center gap-2">
            <span className="text-xs font-medium text-white/60">Ano:</span>
            <select
              value={selectedAno}
              onChange={(e) => setSelectedAno(e.target.value)}
              className="h-9 rounded-xl border border-white/20 bg-[#080D1A] px-3 text-xs font-medium text-white shadow-sm transition-colors hover:border-white/30 focus:border-purple-500 focus:outline-none"
            >
              <option value="ALL" className="bg-[#0B1020] text-white">Todos os Anos (Estoque Total)</option>
              <option value={String(currentYear)} className="bg-[#0B1020] text-white">{currentYear} (Ano Atual • Padrão Metas)</option>
              <option value={String(currentYear - 1)} className="bg-[#0B1020] text-white">{currentYear - 1}</option>
              <option value={String(currentYear - 2)} className="bg-[#0B1020] text-white">{currentYear - 2}</option>
              <option value="ANTERIORES" className="bg-[#0B1020] text-white">{currentYear - 3} e Anteriores (Histórico)</option>
            </select>
          </div>

          {/* Seletor Tipo de Ato */}
          <div className="flex items-center gap-2">
            <span className="text-xs font-medium text-white/60">Tipo de Ato:</span>
            <select
              value={selectedTipoAto}
              onChange={(e) => setSelectedTipoAto(e.target.value)}
              className="h-9 rounded-xl border border-white/20 bg-[#080D1A] px-3 text-xs font-medium text-white shadow-sm transition-colors hover:border-white/30 focus:border-purple-500 focus:outline-none"
            >
              <option value="ALL" className="bg-[#0B1020] text-white">Todos os Tipos de Atos</option>
              <option value="PRENOTACAO" className="bg-[#0B1020] text-white">Apenas Prenotações (Padrão Metas)</option>
              <option value="ATOS_ESPECIAIS" className="bg-[#0B1020] text-white">Atos Especiais (Indisponibilidade, Reurb, etc.)</option>
              {listaTiposUnicos.map((tipo) => (
                <option key={tipo} value={tipo} className="bg-[#0B1020] text-white">
                  {tipo}
                </option>
              ))}
            </select>
          </div>

          {(selectedAno !== "ALL" || selectedTipoAto !== "ALL") && (
            <Button
              onClick={() => {
                setSelectedAno("ALL");
                setSelectedTipoAto("ALL");
              }}
              variant="ghost"
              size="sm"
              className="h-9 gap-1 text-xs text-white/60 hover:text-white hover:bg-white/10 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
              Limpar
            </Button>
          )}

          <DataFreshness
            value={lastLoadedAt}
            onRefresh={fetchData}
            refreshing={isLoading}
          />
          <Button
            onClick={fetchData}
            disabled={isLoading}
            variant="outline"
            className="h-9 gap-2 rounded-xl border border-white/20 bg-[#080D1A] text-xs font-medium text-white shadow-sm hover:bg-white/[0.08] cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? "animate-spin" : ""}`} />
            Atualizar Previsões
          </Button>
        </div>
      </div>

      {/* 6 KPI Cards no Padrão Oficial FIORIX UI */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-6">
        <KpiCard
          title="Vencem Hoje"
          value={kpis.vencemHoje}
          subtitle="Protocolos com previsão de entrega hoje"
          tone="warning"
          icon={Clock}
          onClick={() => handleKpiFilter("VENCEM_HOJE")}
          active={activeKpiFilter === "VENCEM_HOJE"}
        />
        <KpiCard
          title="Vencem Amanhã"
          value={kpis.vencemAmanha}
          subtitle="Protocolos com previsão de entrega amanhã"
          tone="info"
          icon={Calendar}
          onClick={() => handleKpiFilter("VENCEM_AMANHA")}
          active={activeKpiFilter === "VENCEM_AMANHA"}
        />
        <KpiCard
          title="Próximos 3 Dias"
          value={kpis.prox3Dias}
          subtitle="Protocolos com entrega nos próximos 3 dias"
          tone="info"
          icon={Layers}
          onClick={() => handleKpiFilter("PROXIMOS_3_DIAS")}
          active={activeKpiFilter === "PROXIMOS_3_DIAS"}
        />
        <KpiCard
          title="Atrasados"
          value={kpis.atrasados}
          subtitle="Protocolos com previsão de entrega estourada"
          tone="danger"
          icon={AlertTriangle}
          onClick={() => handleKpiFilter("ATRASADOS")}
          active={activeKpiFilter === "ATRASADOS"}
        />
        <KpiCard
          title="Risco Crítico"
          value={kpis.riscoCritico}
          subtitle="Tarefas com nível de risco crítico"
          tone="danger"
          icon={AlertTriangle}
          onClick={() => handleKpiFilter("RISCO_CRITICO")}
          active={activeKpiFilter === "RISCO_CRITICO"}
        />
        <KpiCard
          title="Em Andamento"
          value={kpis.tarefasEmAndamento}
          subtitle="Total de tarefas operacionais ativas"
          tone="success"
          icon={CheckCircle2}
          onClick={() => handleKpiFilter("EM_ANDAMENTO")}
          active={activeKpiFilter === "EM_ANDAMENTO"}
        />
      </div>

      {/* Controles de Visibilidade dos Gráficos */}
      <div className="flex flex-col gap-3 rounded-[20px] border border-white/20 bg-[#080D1A] px-4 py-3 sm:flex-row sm:items-center sm:justify-between text-white">
        <div>
          <p className="text-xs font-semibold text-white">Exibição dos gráficos</p>
          <p className="text-[11px] text-white/50">Habilite ou desabilite cada gráfico conforme necessário.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => toggleChartVisibility("previsao")}
            aria-pressed={visibleCharts.previsao}
            className={`inline-flex h-9 items-center gap-2 rounded-lg border px-3 text-xs font-medium transition-colors cursor-pointer ${
              visibleCharts.previsao
                ? "border-purple-400/40 bg-purple-500/20 text-purple-200 hover:bg-purple-500/25"
                : "border-white/20 bg-[#0B1020] text-white/60 hover:bg-white/[0.08] hover:text-white"
            }`}
          >
            {visibleCharts.previsao ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
            Previsão por dia
          </button>
          <button
            type="button"
            onClick={() => toggleChartVisibility("cargaTarefa")}
            aria-pressed={visibleCharts.cargaTarefa}
            className={`inline-flex h-9 items-center gap-2 rounded-lg border px-3 text-xs font-medium transition-colors cursor-pointer ${
              visibleCharts.cargaTarefa
                ? "border-cyan-400/40 bg-cyan-500/20 text-cyan-200 hover:bg-cyan-500/25"
                : "border-white/20 bg-[#0B1020] text-white/60 hover:bg-white/[0.08] hover:text-white"
            }`}
          >
            {visibleCharts.cargaTarefa ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
            Carga por tarefa
          </button>
        </div>
      </div>

      {/* Painel Duplo de Gráficos Analíticos */}
      {(visibleCharts.previsao || visibleCharts.cargaTarefa) && (
      <div
        className={`grid grid-cols-1 gap-4 ${
          visibleCharts.previsao && visibleCharts.cargaTarefa ? "lg:grid-cols-2" : ""
        }`}
      >
        {/* Gráfico 1: Previsão por Dia */}
        {visibleCharts.previsao && (
        <section className={`${taskPanelClass} space-y-4`}>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="flex items-center gap-2 text-base font-bold text-white tracking-tight">
                <Calendar className="h-4 w-4 text-purple-400" />
                Previsão de Protocolos por Dia
              </h2>
              <p className="text-xs text-white/60">Volume previsto de entregas de recepção</p>
            </div>

            <div className="flex items-center gap-1 rounded-xl border border-white/20 bg-[#080D1A] p-1">
              {[7, 15, 30].map((days) => (
                <button
                  key={days}
                  onClick={() => setFilterRangeDays(days)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition-all cursor-pointer ${
                    filterRangeDays === days
                      ? "bg-purple-500/25 text-purple-200 shadow-sm border border-purple-400/30"
                      : "text-white/60 hover:bg-white/[0.06] hover:text-white"
                  }`}
                >
                  {days}d
                </button>
              ))}
            </div>
          </div>

          <div className="h-64 w-full min-w-0 pt-4">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartPrevisaoPorDia}>
                <defs>
                  <linearGradient id="purpleGradient" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#8B5CF6" stopOpacity={0.6} />
                    <stop offset="95%" stopColor="#8B5CF6" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#ffffff10" vertical={false} />
                <XAxis dataKey="dataLabel" stroke="#ffffff50" fontSize={11} tickLine={false} />
                <YAxis stroke="#ffffff50" fontSize={11} tickLine={false} axisLine={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#0B1020",
                    borderColor: "rgba(255,255,255,0.2)",
                    borderRadius: "12px",
                    color: "#fff",
                  }}
                  formatter={(val) => [`${val ?? 0} protocolos`, "Quantidade"]}
                  labelFormatter={(label, payload) => payload?.[0]?.payload?.fullDate || label}
                />
                <Area
                  type="monotone"
                  dataKey="protocolos"
                  stroke="#8B5CF6"
                  strokeWidth={3}
                  fillOpacity={1}
                  fill="url(#purpleGradient)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </section>
        )}

        {/* Gráfico 2: Carga por Tarefa */}
        {visibleCharts.cargaTarefa && (
        <section className={`${taskPanelClass} space-y-4`}>
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold text-white tracking-tight">
              <Layers className="h-4 w-4 text-cyan-400" />
              Carga Atual por Tarefa
            </h2>
            <p className="text-xs text-white/60">Distribuição de tarefas abertas por fase</p>
          </div>

          <div className="h-64 w-full min-w-0 pt-4">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartCargaPorTarefa} layout="horizontal">
                <CartesianGrid strokeDasharray="3 3" stroke="#ffffff10" vertical={false} />
                <XAxis dataKey="nome" stroke="#ffffff50" fontSize={10} tickLine={false} interval={0} angle={-15} textAnchor="end" />
                <YAxis stroke="#ffffff50" fontSize={11} tickLine={false} axisLine={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#0B1020",
                    borderColor: "rgba(255,255,255,0.2)",
                    borderRadius: "12px",
                    color: "#fff",
                  }}
                  formatter={(val) => [`${val ?? 0} tarefas`, "Quantidade"]}
                />
                <Bar dataKey="tarefasCount" fill="#06B6D4" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
        )}
      </div>
      )}

      {/* Seção Sintética: Carga por Responsável */}
      <section className={`${taskPanelClass} space-y-4`}>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2">
            <Users className="mt-0.5 h-4 w-4 text-amber-300" />
            <div>
              <h2 className="text-base font-bold text-white tracking-tight">Carga por Responsável</h2>
              {activeKpiFilter && (
                <p className="mt-0.5 text-xs text-white/60">
                  {cargaPorResponsavel.length.toLocaleString("pt-BR")} responsáveis afetados pelo filtro selecionado
                </p>
              )}
            </div>
          </div>
          {activeKpiFilter && (
            <span className="self-start rounded-full border border-amber-400/20 bg-amber-400/10 px-2.5 py-1 text-[10px] font-semibold text-amber-300 sm:self-auto">
              {kpiFilterLabels[activeKpiFilter]}
            </span>
          )}
        </div>

        <div className="overflow-x-auto rounded-xl border border-white/20 bg-[#080D1A]">
          <table className="w-full text-left text-xs">
            <thead className="select-none border-b border-white/10 bg-[#080D1A] text-[11px] uppercase tracking-wider text-white/70">
              <tr>
                <th className="px-4 py-3.5 font-semibold">Responsável</th>
                <th className="px-4 py-3.5 text-center font-semibold">Tarefas Abertas</th>
                <th className="px-4 py-3.5 text-center font-semibold">Protocolos Distintos</th>
                <th className="px-4 py-3.5 text-center font-semibold">Vencem Hoje</th>
                <th className="px-4 py-3.5 text-center font-semibold">Vencem Amanhã</th>
                <th className="px-4 py-3.5 text-center font-semibold">Risco Crítico</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5 text-white/80">
              {responsaveisExibidos.map((row, idx) => (
                <tr key={idx} className="transition-colors hover:bg-white/[0.04]">
                  <td className="py-3 px-4 font-semibold text-white">{row.responsavel}</td>
                  <td className="py-3 px-4 text-center font-bold text-cyan-300">{row.tarefasCount}</td>
                  <td className="py-3 px-4 text-center text-purple-300">{row.protocolos}</td>
                  <td className="py-3 px-4 text-center">
                    {row.vencemHoje > 0 ? (
                      <Badge className="bg-amber-500/20 text-amber-300 border-amber-500/30">{row.vencemHoje}</Badge>
                    ) : (
                      "-"
                    )}
                  </td>
                  <td className="py-3 px-4 text-center">
                    {row.vencemAmanha > 0 ? (
                      <Badge className="bg-cyan-500/20 text-cyan-300 border-cyan-500/30">{row.vencemAmanha}</Badge>
                    ) : (
                      "-"
                    )}
                  </td>
                  <td className="py-3 px-4 text-center">
                    {row.riscoCritico > 0 ? (
                      <Badge className="bg-red-600/30 text-red-200 border-red-500">{row.riscoCritico}</Badge>
                    ) : (
                      "-"
                    )}
                  </td>
                </tr>
              ))}
              {responsaveisExibidos.length === 0 && (
                <tr>
                  <td colSpan={6} className="p-4">
                    <EmptyState
                      title="Nenhum responsável afetado"
                      description="Nenhum colaborador corresponde ao filtro rápido selecionado."
                    />
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Tabela Detalhada com Filtros */}
      <section
        id="tarefas-detalhamento"
        className="scroll-mt-24 overflow-hidden rounded-[24px] border border-white/20 bg-[#0B1020]/90 shadow-sm backdrop-blur-xl"
      >
        <div className="flex flex-col gap-4 border-b border-white/10 px-6 py-5 md:flex-row md:items-center md:justify-between text-white">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold text-white tracking-tight">
              <Filter className="h-4 w-4 text-purple-400" />
              Detalhamento de Tarefas e Previsões
            </h2>
            <div className="mt-0.5 flex flex-wrap items-center gap-2">
              <p className="text-xs text-white/60">
                Exibindo {tarefasFiltradas.length.toLocaleString("pt-BR")} de {tarefas.length.toLocaleString("pt-BR")} tarefas encontradas
              </p>
              {activeKpiFilter && (
                <button
                  type="button"
                  onClick={() => setActiveKpiFilter(null)}
                  className="inline-flex items-center gap-1 rounded-full border border-purple-400/30 bg-purple-400/10 px-2 py-0.5 text-[10px] font-semibold text-purple-200 transition-colors hover:bg-purple-400/20 cursor-pointer"
                  title="Remover filtro rápido"
                >
                  Filtro: {kpiFilterLabels[activeKpiFilter]}
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 self-start md:self-auto">
            <ExportMenu
              label="Exportar"
              options={[
                {
                  id: "csv",
                  label: "Exportar Filtrados (CSV)",
                  description: "Planilha protegida (CWE-1236)",
                  kind: "csv",
                  onSelect: handleExportCSV,
                },
                {
                  id: "print",
                  label: "Visualizar Impressão A4",
                  description: "Pré-visualização para impressão/PDF",
                  kind: "print",
                  onSelect: handleOpenPrintPreview,
                },
              ]}
            />
          </div>
        </div>

        {/* Barra de Filtros */}
        <div className="grid grid-cols-1 gap-3 border-b border-white/10 bg-[#080D1A] px-6 py-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          {/* Busca por Protocolo / Texto */}
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-white/40" />
            <input
              type="text"
              placeholder="Buscar protocolo, responsável..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="h-10 w-full rounded-xl border border-white/20 bg-[#0B1020] pl-9 pr-3 text-xs text-white shadow-sm placeholder:text-white/40 focus:border-purple-500/50 focus:ring-2 focus:ring-purple-500/20 focus:outline-none"
            />
          </div>

          {/* Filtro por Tarefa */}
          <select
            value={selectedTarefa}
            onChange={(e) => setSelectedTarefa(e.target.value)}
            className="h-10 w-full rounded-xl border border-white/20 bg-[#0B1020] px-3 text-xs text-white shadow-sm focus:border-purple-500/50 focus:ring-2 focus:ring-purple-500/20 focus:outline-none"
          >
            <option value="ALL" className="bg-[#0B1020] text-white">Todas as Tarefas</option>
            {listaTarefasUnicas.map((tar) => (
              <option key={tar} value={tar} className="bg-[#0B1020] text-white">
                {tar}
              </option>
            ))}
          </select>

          {/* Filtro por Responsável */}
          <select
            value={selectedResponsavel}
            onChange={(e) => {
              setSelectedResponsavel(e.target.value);
              setSelectedPrevisao("ALL");
            }}
            className="h-10 w-full rounded-xl border border-white/20 bg-[#0B1020] px-3 text-xs text-white shadow-sm focus:border-purple-500/50 focus:ring-2 focus:ring-purple-500/20 focus:outline-none"
          >
            <option value="ALL" className="bg-[#0B1020] text-white">Todos os Responsáveis</option>
            {listaResponsaveisUnicos.map((resp) => (
              <option key={resp} value={resp} className="bg-[#0B1020] text-white">
                {resp}
              </option>
            ))}
          </select>

          {/* Filtro por Data de Previsão */}
          <select
            value={selectedPrevisao}
            onChange={(e) => setSelectedPrevisao(e.target.value)}
            aria-label="Filtrar por data de previsão"
            className="h-10 w-full rounded-xl border border-white/20 bg-[#0B1020] px-3 text-xs text-white shadow-sm focus:border-purple-500/50 focus:ring-2 focus:ring-purple-500/20 focus:outline-none"
          >
            <option value="ALL" className="bg-[#0B1020] text-white">Todas as Previsões</option>
            {listaPrevisoesUnicas.map((previsao) => (
              <option key={previsao} value={previsao} className="bg-[#0B1020] text-white">
                {formatDisplayDate(previsao)}
              </option>
            ))}
          </select>

          {/* Filtro por Status Previsão */}
          <select
            value={selectedStatusPrevisao}
            onChange={(e) => setSelectedStatusPrevisao(e.target.value)}
            className="h-10 w-full rounded-xl border border-white/20 bg-[#0B1020] px-3 text-xs text-white shadow-sm focus:border-purple-500/50 focus:ring-2 focus:ring-purple-500/20 focus:outline-none"
          >
            <option value="ALL" className="bg-[#0B1020] text-white">Todos os Status</option>
            <option value="ATRASADO" className="bg-[#0B1020] text-white">Somente Atrasados</option>
            <option value="NO_PRAZO" className="bg-[#0B1020] text-white">No Prazo</option>
          </select>

          {/* Filtro por Risco */}
          <select
            value={selectedRisco}
            onChange={(e) => setSelectedRisco(e.target.value)}
            className="h-10 w-full rounded-xl border border-white/20 bg-[#0B1020] px-3 text-xs text-white shadow-sm focus:border-purple-500/50 focus:ring-2 focus:ring-purple-500/20 focus:outline-none"
          >
            <option value="ALL" className="bg-[#0B1020] text-white">Todos os Riscos</option>
            <option value="CRITICO" className="bg-[#0B1020] text-white">Risco Crítico / Alto</option>
            <option value="NORMAL" className="bg-[#0B1020] text-white">Normal / Baixo</option>
          </select>
        </div>

        {/* Tabela de Dados */}
        <div className="max-h-[600px] overflow-auto bg-transparent [scrollbar-color:rgba(255,255,255,0.2)_transparent] [scrollbar-width:thin]">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 z-10 select-none border-b border-white/10 bg-[#080D1A] text-[11px] uppercase tracking-wider text-white/70">
              <tr>
                <th className="px-2 py-1.5 font-semibold" aria-sort={getAriaSort("protocolo")}>
                  <button type="button" onClick={() => handleSort("protocolo")} className="flex w-full items-center gap-1.5 rounded-md px-2 py-2 text-left transition-colors hover:bg-white/[0.06] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-400/70 cursor-pointer" title="Ordenar por protocolo">
                    Protocolo {renderSortIcon("protocolo")}
                  </button>
                </th>
                <th className="px-2 py-1.5 font-semibold" aria-sort={getAriaSort("dtPrevisao")}>
                  <button type="button" onClick={() => handleSort("dtPrevisao")} className="flex w-full items-center gap-1.5 rounded-md px-2 py-2 text-left transition-colors hover:bg-white/[0.06] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-400/70 cursor-pointer" title="Ordenar por previsão">
                    Previsão {renderSortIcon("dtPrevisao")}
                  </button>
                </th>
                <th className="px-2 py-1.5 font-semibold" aria-sort={getAriaSort("statusPrevisao")}>
                  <button type="button" onClick={() => handleSort("statusPrevisao")} className="flex w-full items-center justify-center gap-1.5 rounded-md px-2 py-2 text-center transition-colors hover:bg-white/[0.06] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-400/70 cursor-pointer" title="Ordenar por status da previsão">
                    Status Previsão {renderSortIcon("statusPrevisao")}
                  </button>
                </th>
                <th className="px-2 py-1.5 font-semibold" aria-sort={getAriaSort("nivelRisco")}>
                  <button type="button" onClick={() => handleSort("nivelRisco")} className="flex w-full items-center justify-center gap-1.5 rounded-md px-2 py-2 text-center transition-colors hover:bg-white/[0.06] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-400/70 cursor-pointer" title="Ordenar por nível de risco">
                    Nível Risco {renderSortIcon("nivelRisco")}
                  </button>
                </th>
                <th className="px-2 py-1.5 font-semibold" aria-sort={getAriaSort("tarefa")}>
                  <button type="button" onClick={() => handleSort("tarefa")} className="flex w-full items-center gap-1.5 rounded-md px-2 py-2 text-left transition-colors hover:bg-white/[0.06] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-400/70 cursor-pointer" title="Ordenar por tarefa">
                    Tarefa {renderSortIcon("tarefa")}
                  </button>
                </th>
                <th className="px-2 py-1.5 font-semibold" aria-sort={getAriaSort("responsavel")}>
                  <button type="button" onClick={() => handleSort("responsavel")} className="flex w-full items-center gap-1.5 rounded-md px-2 py-2 text-left transition-colors hover:bg-white/[0.06] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-400/70 cursor-pointer" title="Ordenar por responsável">
                    Responsável {renderSortIcon("responsavel")}
                  </button>
                </th>
                <th className="px-2 py-1.5 font-semibold" aria-sort={getAriaSort("situacaoTarefa")}>
                  <button type="button" onClick={() => handleSort("situacaoTarefa")} className="flex w-full items-center gap-1.5 rounded-md px-2 py-2 text-left transition-colors hover:bg-white/[0.06] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-400/70 cursor-pointer" title="Ordenar por situação">
                    Situação {renderSortIcon("situacaoTarefa")}
                  </button>
                </th>
                <th className="px-2 py-1.5 font-semibold" aria-sort={getAriaSort("tipoNatureza")}>
                  <button type="button" onClick={() => handleSort("tipoNatureza")} className="flex w-full items-center gap-1.5 rounded-md px-2 py-2 text-left transition-colors hover:bg-white/[0.06] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-400/70 cursor-pointer" title="Ordenar por tipo e natureza">
                    Tipo / Natureza {renderSortIcon("tipoNatureza")}
                  </button>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5 text-white/80">
              {isLoading ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-white/50">
                    <RefreshCw className="h-5 w-5 animate-spin mx-auto mb-2 text-purple-400" />
                    Carregando dados de previsão de tarefas...
                  </td>
                </tr>
              ) : tarefasFiltradas.length === 0 ? (
                <tr>
                  <td colSpan={8} className="p-4">
                    <EmptyState
                      title="Nenhuma tarefa encontrada"
                      description="Ajuste o ano, tipo de ato, busca ou filtros rápidos para visualizar outras previsões."
                    />
                  </td>
                </tr>
              ) : (
                tarefasPaginadas.map((row, idx) => {
                  const isAtrasado = (row.statusPrevisao || "").toUpperCase().includes("ATRASAD");
                  const isCritico = (row.nivelRisco || "").toUpperCase().includes("CRITIC");

                  return (
                    <tr key={`${row.idTarefa}-${row.protocolo}-${idx}`} className="transition-colors hover:bg-white/[0.04]">
                      <td className="py-3 px-4 font-bold text-white">
                        <ProtocoloLink protocolo={row.protocolo} variante="dark" />
                      </td>
                      <td className="py-3 px-4 font-medium text-white/70">
                        {formatDisplayDate(row.dtPrevisao)}
                      </td>
                      <td className="py-3 px-4 text-center">
                        {isAtrasado ? (
                          <Badge className="bg-rose-500/20 text-rose-300 border-rose-500/30">
                            ATRASADO
                          </Badge>
                        ) : (
                          <Badge className="bg-emerald-500/10 text-emerald-300 border-emerald-500/20">
                            NO PRAZO
                          </Badge>
                        )}
                      </td>
                      <td className="py-3 px-4 text-center">
                        {isCritico ? (
                          <Badge className="border-red-500/30 bg-red-500/15 font-semibold text-red-200">
                            CRÍTICO
                          </Badge>
                        ) : (
                          <Badge className="bg-white/[0.06] text-white/70 border-white/15">
                            NORMAL
                          </Badge>
                        )}
                      </td>
                      <td className="py-3 px-4 font-semibold text-purple-300">{row.tarefa}</td>
                      <td className="py-3 px-4 text-white/80">{row.responsavel}</td>
                      <td className="py-3 px-4 text-white/60">{row.situacaoTarefa}</td>
                      <td className="py-3 px-4 text-white/60 text-[11px]">
                        {row.tipo} {row.natureza ? `• ${row.natureza}` : ""}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        <div className="flex flex-col items-center justify-between gap-4 border-t border-white/10 bg-[#080D1A] px-6 py-4 text-xs text-white sm:flex-row">
          <span className="text-center sm:text-left text-white/60">
            Exibindo <strong className="text-white">{startItem.toLocaleString("pt-BR")}</strong> a{" "}
            <strong className="text-white">{endItem.toLocaleString("pt-BR")}</strong> de{" "}
            <strong className="text-white">{tarefasFiltradas.length.toLocaleString("pt-BR")}</strong> registros
          </span>

          <div className="flex flex-wrap items-center justify-center gap-4 sm:justify-end">
            <div className="flex items-center gap-1.5 text-white/60">
              <span>Exibir:</span>
              <div className="flex items-center gap-1 rounded-lg border border-white/20 bg-[#0B1020] p-0.5">
                {[10, 20, 50, 100].map((size) => (
                  <button
                    key={size}
                    type="button"
                    onClick={() => setPageSize(size)}
                    className={`rounded-md px-2 py-0.5 text-[11px] font-medium transition-all cursor-pointer ${
                      pageSize === size
                        ? "bg-gradient-to-r from-indigo-500 to-amber-400 text-white shadow-xs font-semibold"
                        : "text-white/60 hover:text-white"
                    }`}
                  >
                    {size}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-1">
              <Button
                variant="outline"
                size="icon"
                className="h-8 w-8 rounded-lg border border-white/20 bg-[#0B1020] text-white hover:bg-white/[0.08] cursor-pointer"
                disabled={safeCurrentPage <= 1}
                onClick={() => setCurrentPage(1)}
                title="Primeira página"
              >
                <ChevronsLeft className="h-3.5 w-3.5" />
              </Button>
              <Button
                variant="outline"
                size="icon"
                className="h-8 w-8 rounded-lg border border-white/20 bg-[#0B1020] text-white hover:bg-white/[0.08] cursor-pointer"
                disabled={safeCurrentPage <= 1}
                onClick={() => setCurrentPage((page) => Math.max(1, page - 1))}
                title="Página anterior"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </Button>
              <span className="min-w-[90px] px-2 text-center font-medium text-white">
                Página {safeCurrentPage.toLocaleString("pt-BR")} de {totalPages.toLocaleString("pt-BR")}
              </span>
              <Button
                variant="outline"
                size="icon"
                className="h-8 w-8 rounded-lg border border-white/20 bg-[#0B1020] text-white hover:bg-white/[0.08] cursor-pointer"
                disabled={safeCurrentPage >= totalPages}
                onClick={() => setCurrentPage((page) => Math.min(totalPages, page + 1))}
                title="Próxima página"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </Button>
              <Button
                variant="outline"
                size="icon"
                className="h-8 w-8 rounded-lg border border-white/20 bg-[#0B1020] text-white hover:bg-white/[0.08] cursor-pointer"
                disabled={safeCurrentPage >= totalPages}
                onClick={() => setCurrentPage(totalPages)}
                title="Última página"
              >
                <ChevronsRight className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>
        </div>
      </section>

      <Dialog open={isPrintPreviewOpen} onOpenChange={setIsPrintPreviewOpen}>
        <DialogContent className="h-[92vh] w-[calc(100vw-2rem)] max-w-none grid-rows-[auto_minmax(0,1fr)_auto] gap-4 border border-white/20 bg-[#0B1020] p-6 text-white shadow-2xl sm:max-w-[95vw] rounded-[24px]">
          <DialogHeader className="pr-10 border-b border-white/10 pb-3">
            <DialogTitle className="flex items-center gap-2 text-lg font-bold text-white">
              <Eye className="h-5 w-5 text-purple-400" />
              Pré-visualização da impressão
            </DialogTitle>
            <DialogDescription className="text-xs text-white/60">
              Confira abaixo os {tarefasOrdenadas.length.toLocaleString("pt-BR")} registros que serão impressos, respeitando os filtros e a ordenação atuais.
            </DialogDescription>
          </DialogHeader>

          <div className="min-h-0 overflow-auto rounded-xl bg-slate-200 p-3 [scrollbar-color:rgba(71,85,105,0.6)_transparent] [scrollbar-width:thin] sm:p-6">
            <article className="mx-auto min-w-[1100px] bg-white p-8 text-slate-900 shadow-lg rounded-xl">
              <h3 className="mb-1 text-xl font-bold">Relatório de Tarefas por Criticidade</h3>
              <p className="mb-4 text-xs text-slate-600">
                Responsável: <strong>{printResponsavel}</strong> · Previsão: <strong>{printPrevisao}</strong> · Criticidade: <strong>{printCriticality}</strong> · {tarefasOrdenadas.length.toLocaleString("pt-BR")} registros · Gerado em {printPreviewGeneratedAt?.toLocaleString("pt-BR")}
              </p>

              <table className="w-full border-collapse text-[10px]">
                <thead className="sticky top-0 bg-slate-200 text-left text-[9px] uppercase">
                  <tr>
                    <th className="border border-slate-300 px-1.5 py-2">Protocolo</th>
                    <th className="border border-slate-300 px-1.5 py-2">Previsão</th>
                    <th className="border border-slate-300 px-1.5 py-2">Status</th>
                    <th className="border border-slate-300 px-1.5 py-2">Nível de risco</th>
                    <th className="border border-slate-300 px-1.5 py-2">Tarefa</th>
                    <th className="border border-slate-300 px-1.5 py-2">Responsável</th>
                    <th className="border border-slate-300 px-1.5 py-2">Situação</th>
                    <th className="border border-slate-300 px-1.5 py-2">Tipo / Natureza</th>
                  </tr>
                </thead>
                <tbody>
                  {tarefasOrdenadas.map((row, idx) => (
                    <tr key={`preview-${row.idTarefa}-${row.protocolo}-${idx}`} className="even:bg-slate-50">
                      <td className="border border-slate-200 px-1.5 py-1.5 font-semibold">{row.protocolo}</td>
                      <td className="border border-slate-200 px-1.5 py-1.5">
                        {row.dtPrevisao ? new Date(row.dtPrevisao).toLocaleDateString("pt-BR") : "-"}
                      </td>
                      <td className="border border-slate-200 px-1.5 py-1.5">{row.statusPrevisao || "-"}</td>
                      <td className="border border-slate-200 px-1.5 py-1.5">{row.nivelRisco || "-"}</td>
                      <td className="border border-slate-200 px-1.5 py-1.5">{row.tarefa || "-"}</td>
                      <td className="border border-slate-200 px-1.5 py-1.5">{row.responsavel || "-"}</td>
                      <td className="border border-slate-200 px-1.5 py-1.5">{row.situacaoTarefa || "-"}</td>
                      <td className="border border-slate-200 px-1.5 py-1.5">
                        {row.tipo || "-"}{row.natureza ? ` • ${row.natureza}` : ""}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <p className="mt-3 text-[9px] text-slate-500">
                FIORIX · Relatório gerado a partir dos filtros aplicados na tela Tarefas.
              </p>
            </article>
          </div>

          <DialogFooter className="-mx-6 -mb-6 border-t border-white/10 bg-[#080D1A] px-6 py-4">
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsPrintPreviewOpen(false)}
              className="rounded-xl border border-white/20 bg-[#0B1020] text-white hover:bg-white/[0.08] cursor-pointer"
            >
              Voltar
            </Button>
            <Button
              type="button"
              onClick={handlePrintReport}
              className="gap-2 rounded-xl bg-purple-600 text-white hover:bg-purple-500 cursor-pointer"
            >
              <Printer className="h-4 w-4" />
              Imprimir agora
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
