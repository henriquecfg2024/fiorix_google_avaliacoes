"use client";

import { useState, useEffect, useMemo, useRef, useCallback } from "react";
import { format } from "date-fns";
import { downloadCsvFile } from "@/lib/export/csv-download";
import { ExportMenu } from "@/components/ui/fiorix-kit";
import { ptBR } from "date-fns/locale";
import { 
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, LabelList
} from "recharts";
import { motion, useReducedMotion } from "framer-motion";
import { toast } from "sonner";
import { 
  Target, AlertCircle, Clock, TrendingUp, Search, Filter, Loader2,
  ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight,
  X, AlertTriangle, Calendar, Activity, ArrowUpDown, ArrowUp, ArrowDown,
  ShieldAlert, CheckCircle2, XCircle
} from "lucide-react";
import { ProtocoloLink } from "@/components/ui/EntityLinks";
import {
  DEFAULT_METAS_FILTERS,
  formatPercentShare,
  hasActiveMetasFilters,
  resolveMetasCardClick,
  summarizeMetasCardsMetrics,
  type MetasBalcaoFilter,
  type MetasCardId,
} from "@/lib/bi/metas-cards";

type SortField = 
  | "protocolo" 
  | "natureza"
  | "status" 
  | "atraso" 
  | "d1Protocolo" 
  | "d3Extrato" 
  | "d4Qualificacao" 
  | "d5Calculo" 
  | "d8Impressao" 
  | "d10Entrega" 
  | "gargalo";

type SortOrder = "asc" | "desc";
type BalcaoFilter = MetasBalcaoFilter;

type MetasData = {
  protocolo: number;
  natureza?: string;
  tipo?: string;
  dataApresentado?: string;
  dtPrevisao?: string;
  dtEntregaReal?: string;
  status?: string;
  statusMeta?: string | null;
  statusMedicao?: string | null;
  statusD1Protocolo?: string | null;
  statusD1Escaneamento?: string | null;
  statusD2Contraditorio?: string | null;
  statusD3Extrato?: string | null;
  statusD4Qualificacao?: string | null;
  statusD5Calculo?: string | null;
  statusD8Impressao?: string | null;
  statusD9Preparacao?: string | null;
  atrasoDias?: number;
  diasAtraso?: number | null;
  diasCorridos?: number | null;
  d1Protocolo?: string;
  d1Escaneamento?: string;
  d2Contraditorio?: string;
  d3Extrato?: string;
  d4Qualificacao?: string;
  d5Calculo?: string;
  d8Impressao?: string;
  d9Preparacao?: string;
  d9Conferencia?: string;
  d10Entrega?: string;
  dBalcaoRegistrado?: string;
  dBalcaoDevolvido?: string;
  hasRegistro?: boolean;
  hasDevolucao?: boolean;
  hasSaidaSetor11?: boolean;
  dtRetirada?: string | null;
  qtdRetrabalho?: number;
  diasD1D2?: number | null;
  diasD2D3?: number | null;
  diasD3D4?: number | null;
  diasD4D5?: number | null;
  diasD5D8?: number | null;
  diasD8D9?: number | null;
  [key: string]: unknown;
};

type PhaseChartDatum = {
  name: string;
  fullName: string;
  label: string;
  key: string;
  phaseName: string;
  dias: number;
  count: number;
  isBottleneck: boolean;
  status: "Principal gargalo" | "Atenção" | "Fluxo regular";
};

const formatDays = (value: number) => {
  const rounded = Number(value.toFixed(1));
  return `${rounded.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}d`;
};

function PremiumBarShape({
  x = 0,
  y = 0,
  width = 0,
  height = 0,
  payload,
  selectedPhase,
  onSelect,
}: {
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  index?: number;
  payload?: PhaseChartDatum;
  selectedPhase: string;
  reduceMotion: boolean;
  onSelect: (phaseName: string) => void;
}) {
  if (!payload || width <= 0 || height <= 0) return null;

  const isSelected = selectedPhase === payload.phaseName;
  const isBottleneck = payload.isBottleneck;
  const fillUrl = isBottleneck ? "url(#bottleneckGradient)" : "url(#phaseGradient)";

  return (
    <g
      onClick={() => onSelect(payload.phaseName)}
      className="cursor-pointer transition-opacity hover:opacity-90"
      tabIndex={0}
      role="button"
      aria-label={`${payload.label}: ${formatDays(payload.dias)}`}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onSelect(payload.phaseName);
        }
      }}
    >
      <rect
        x={x}
        y={y}
        width={width}
        height={height}
        rx={6}
        ry={6}
        fill={fillUrl}
        filter={isBottleneck ? "url(#bottleneckGlow)" : undefined}
        stroke={isSelected ? "#F59E0B" : isBottleneck ? "rgba(245, 158, 11, 0.8)" : "none"}
        strokeWidth={isSelected ? 2 : isBottleneck ? 1.5 : 0}
      />
    </g>
  );
}

function ChartValueLabel(props: {
  x?: number;
  y?: number;
  width?: number;
  value?: number;
}) {
  const { x = 0, y = 0, width = 0, value = 0 } = props;
  if (value === undefined || value === null) return null;

  return (
    <text
      x={x + width / 2}
      y={y - 8}
      className="fill-slate-700 dark:fill-white/90"
      textAnchor="middle"
      fontSize={10}
      fontWeight={700}
    >
      {formatDays(Number(value))}
    </text>
  );
}

function PremiumChartTooltip({
  active,
  payload,
  totalProtocols,
  selectedPhase,
}: {
  active?: boolean;
  payload?: Array<{ payload: PhaseChartDatum }>;
  totalProtocols: number;
  selectedPhase: string;
}) {
  if (!active || !payload || !payload.length) return null;
  const dataPoint = payload[0].payload;
  const percentage = totalProtocols > 0 ? (dataPoint.count / totalProtocols) * 100 : 0;
  const isSelected = selectedPhase === dataPoint.phaseName;

  return (
    <div className="rounded-xl border border-slate-200 bg-white/95 p-3 text-xs text-slate-800 shadow-2xl dark:border-white/12 dark:bg-[#0C1324]/95 dark:text-white backdrop-blur-xl">
      <div className="flex items-center gap-2 font-bold text-amber-600 dark:text-amber-300">
        <span>{dataPoint.label}</span>
      </div>
      <p className="mt-1 text-sm font-extrabold text-slate-900 dark:text-white">
        Média: {formatDays(dataPoint.dias)}
      </p>
      <p className="mt-1 text-slate-500 dark:text-white/65">
        {dataPoint.count.toLocaleString("pt-BR")} protocolos • Afeta {percentage.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}% da base
      </p>
      <p className="mt-2 border-t border-slate-200 dark:border-white/10 pt-2 text-[10px] text-slate-400 dark:text-white/45">
        {isSelected ? "Clique para remover o filtro" : "Clique para filtrar os protocolos desta fase"}
      </p>
    </div>
  );
}

export function MetasDashboardClient() {
  const prefersReducedMotion = useReducedMotion();
  const [data, setData] = useState<MetasData[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [metaFilter, setMetaFilter] = useState("ALL");
  const [gargaloFilter, setGargaloFilter] = useState("ALL");
  const [balcaoFilter, setBalcaoFilter] = useState<BalcaoFilter>("TODOS");
  const [sortField, setSortField] = useState<SortField>("protocolo");
  const [sortOrder, setSortOrder] = useState<SortOrder>("desc");

  // Drawer/Modal State
  const [selectedProtocol, setSelectedProtocol] = useState<MetasData | null>(null);

  // Pagination states
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(50);
  const tableRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    async function fetchData() {
      try {
        const res = await fetch("/api/bi/metas/data");
        if (!res.ok) {
          console.warn("Metas API HTTP error:", res.status);
          setData([]);
          return;
        }
        const json = await res.json();
        if (json && json.success && Array.isArray(json.data)) {
          setData(json.data);
        } else {
          console.warn("Metas API returned non-array:", json);
          setData([]);
        }
      } catch (error) {
        console.error("Failed to load metas data:", error);
        setData([]);
      } finally {
        setLoading(false);
      }
    }
    fetchData();
  }, []);

  const safeData = useMemo(() => (Array.isArray(data) ? data : []), [data]);

  // Reset page when filters or sorting change
  useEffect(() => {
    setCurrentPage(1);
  }, [search, statusFilter, metaFilter, gargaloFilter, balcaoFilter, itemsPerPage, sortField, sortOrder]);

  // Helper universal para pegar valor ignorando casing e aliases
  const getVal = useCallback((record: Record<string, unknown> | null | undefined, ...keys: string[]) => {
    if (!record) return null;
    for (const k of keys) {
      if (record[k] !== undefined && record[k] !== null) return record[k];
    }
    return null;
  }, []);

  const parseDateSafe = useCallback((value: unknown): Date | null => {
    if (!value) return null;
    if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;

    const str = String(value).trim();
    if (!str || str.toUpperCase() === "NULL" || str === "undefined") return null;

    if (str.includes("/")) {
      const parts = str.split(" ");
      const dateParts = parts[0].split("/");
      const timePart = parts[1] || "00:00:00";
      if (dateParts.length === 3) {
        const isoStr = `${dateParts[2]}-${dateParts[1].padStart(2, "0")}-${dateParts[0].padStart(2, "0")}T${timePart}`;
        const dt = new Date(isoStr);
        if (!Number.isNaN(dt.getTime())) return dt;
      }
    }

    const dt = new Date(str);
    return Number.isNaN(dt.getTime()) ? null : dt;
  }, []);

  // Helper para determinar se uma etapa está NAO REGISTRADA, CONCLUIDA ou PENDENTE (Regras 4, 6 e 8)
  const getStepStatusInfo = useCallback((record: MetasData, stepIdx: number) => {
    const dates = [
      getVal(record, "d1Protocolo", "D1_PROTOCOLO", "D1_PROT"),
      getVal(record, "d1Escaneamento", "D1_ESCANEAMENTO", "D1_ESCAN"),
      getVal(record, "d2Contraditorio", "D2_CONTRADITORIO", "D2_CONTRAD"),
      getVal(record, "d3Extrato", "D3_EXTRATO", "D3_EXTR"),
      getVal(record, "d4Qualificacao", "D4_QUALIFICACAO", "D4_QUALI"),
      getVal(record, "d5Calculo", "D5_CALCULO", "D5_CALC", "CALCULO_DE_CUSTAS", "CALCULO", "d5Custas", "D5_CUSTAS", "CALCULO_CUSTAS", "calculo_custas"),
      getVal(record, "d8Impressao", "D8_IMPRESSAO", "D8_IMP"),
      getVal(record, "d9Preparacao", "D9_PREPARACAO", "D9_PREP"),
      getVal(record, "d9Conferencia", "D9_CONFERENCIA", "D9_CONF"),
      getVal(record, "d10Entrega", "D10_ENTREGA", "D10_ENT", "dtEntregaReal", "DT_ENTREGA_REAL")
    ];

    const procStatuses = [
      getVal(record, "statusD1Protocolo", "STATUS_D1_PROTOCOLO"),
      getVal(record, "statusD1Escaneamento", "STATUS_D1_ESCANEAMENTO"),
      getVal(record, "statusD2Contraditorio", "STATUS_D2_CONTRADITORIO"),
      getVal(record, "statusD3Extrato", "STATUS_D3_EXTRATO"),
      getVal(record, "statusD4Qualificacao", "STATUS_D4_QUALIFICACAO"),
      getVal(record, "statusD5Calculo", "STATUS_D5_CALCULO"),
      getVal(record, "statusD8Impressao", "STATUS_D8_IMPRESSAO"),
      getVal(record, "statusD9Preparacao", "STATUS_D9_PREPARACAO"),
      null,
      null
    ];

    // Regra 6: Respeitar status fornecido pela procedure se indicar NAO REGISTRADA
    const procStatus = procStatuses[stepIdx];
    if (procStatus && String(procStatus).toUpperCase().includes("NAO REGISTRADA")) {
      return "NAO REGISTRADA";
    }

    const currentDate = dates[stepIdx];
    if (currentDate) {
      return "CONCLUIDA";
    }

    // Regra 4 & Regra 8: Se a etapa estiver sem data, mas existir QUALQUER etapa posterior (stepIdx + 1 até 9) preenchida -> NAO REGISTRADA
    const hasSubsequentFilledDate = dates.slice(stepIdx + 1).some(d => Boolean(d));
    if (hasSubsequentFilledDate) {
      return "NAO REGISTRADA";
    }

    // Verificar se a medição já finalizou (D9, D9C ou D10 preenchido ou statusMedicao = FINALIZADA)
    const isMedicaoFinalizada = Boolean(dates[7] || dates[8] || dates[9]) || 
      String(getVal(record, "statusMedicao", "STATUS_MEDICAO") || "").toUpperCase().includes("FINALIZAD");

    if (isMedicaoFinalizada) {
      return "NAO REGISTRADA";
    }

    // Apenas a primeira etapa não alcançada pode ser considerada PENDENTE
    const firstUnfilledIdx = dates.findIndex((d, idx) => !d && !(procStatuses[idx] && String(procStatuses[idx]).toUpperCase().includes("NAO REGISTRADA")));
    if (firstUnfilledIdx === stepIdx) {
      return "PENDENTE";
    }

    return "SEM_DATA";
  }, [getVal]);

  // Lógica principal de recalcular Status e Atraso com mapeamento oficial da procedure pr_Fiorix_BI_METAS
  const getMetasStatusAndAtraso = useCallback((record: MetasData) => {
    const rawStatusMeta = String(getVal(record, "statusMeta", "STATUS_META", "status_meta") || "").trim().toUpperCase();
    const statusMedicao = String(getVal(record, "statusMedicao", "STATUS_MEDICAO", "status_medicao") || "").trim().toUpperCase();
    const diasAtrasoVal = getVal(record, "diasAtraso", "DIAS_ATRASO", "atrasoDias", "ATRASO_DIAS");
    const parsedAtraso = diasAtrasoVal !== null && diasAtrasoVal !== undefined ? Number(diasAtrasoVal) : null;

    const rawStatus = String(getVal(record, "status", "STATUS") || "").trim().toUpperCase();
    const d8 = getVal(record, "d8Impressao", "D8_IMPRESSAO", "D8_IMP");
    const d9 = getVal(record, "d9Preparacao", "D9_PREPARACAO", "D9_PREP");
    const d9C = getVal(record, "d9Conferencia", "D9_CONFERENCIA", "D9_CONF");
    const d10 = getVal(record, "d10Entrega", "D10_ENTREGA", "D10_ENT", "dtEntregaReal", "DT_ENTREGA_REAL");
    const dBalcaoRegistrado = getVal(record, "dBalcaoRegistrado", "D_BALCAO_REGISTRADO");
    const dBalcaoDevolvido = getVal(record, "dBalcaoDevolvido", "D_BALCAO_DEVOLVIDO");
    const hasRegistro = Boolean(getVal(record, "hasRegistro", "has_registro"));
    const hasDevolucao = Boolean(getVal(record, "hasDevolucao", "has_devolucao"));
    const hasSaidaSetor11 = Boolean(getVal(record, "hasSaidaSetor11", "has_saida_setor11"));
    const isStatusConcluidoLocal = [
      "FINALIZADO",
      "REGISTRADO",
      "DEVOLVIDO",
      "ENTREGUE",
      "CONCLUIDO",
      "CONCLUÍDO",
      "CANCELADO",
    ].includes(rawStatus);

    // Regra 8 + proteção cross-base: concluído/registrado/devolvido ou Setor 11 (Saída) não é atraso em aberto
    const isMedicaoFinalizada =
      Boolean(d9 || d9C || d10) ||
      statusMedicao.includes("FINALIZAD") ||
      statusMedicao.includes("CONCLUID");
    const isConcluido =
      isMedicaoFinalizada ||
      hasRegistro ||
      hasDevolucao ||
      hasSaidaSetor11 ||
      Boolean(d8 || dBalcaoRegistrado || dBalcaoDevolvido) ||
      isStatusConcluidoLocal;

    if (rawStatusMeta === "NO PRAZO - PENDENTE") {
      if (isConcluido) {
        return {
          status: "Em dia",
          statusMeta: "META BATIDA",
          atrasoDias: 0,
          badge: { text: "No prazo", bgClass: "bg-cyan-500/10 text-cyan-300 border border-cyan-500/20 backdrop-blur-md" }
        };
      }
      return {
        status: "Em dia",
        statusMeta: "NO PRAZO - PENDENTE",
        atrasoDias: parsedAtraso !== null && parsedAtraso < 0 ? parsedAtraso : 0,
        badge: { text: "Em dia", bgClass: "bg-emerald-500/10 text-emerald-300 border border-emerald-500/20 backdrop-blur-md" }
      };
    }

    if (rawStatusMeta === "ATRASADO - PENDENTE") {
      if (isConcluido) {
        return {
          status: "Em dia",
          statusMeta: "META BATIDA",
          atrasoDias: 0,
          badge: { text: "Concluído", bgClass: "bg-emerald-500/10 text-emerald-300 border border-emerald-500/20 backdrop-blur-md" }
        };
      }
      return {
        status: "Atrasado",
        statusMeta: "ATRASADO - PENDENTE",
        atrasoDias: parsedAtraso !== null && parsedAtraso > 0 ? parsedAtraso : 1,
        badge: { text: "Atrasado", bgClass: "bg-red-500/10 text-red-300 border border-red-500/20 backdrop-blur-md" }
      };
    }

    if (rawStatusMeta === "META ESTOURADA") {
      return {
        status: "Entregue com Atraso",
        statusMeta: "META ESTOURADA",
        atrasoDias: parsedAtraso !== null && parsedAtraso > 0 ? parsedAtraso : 1,
        badge: { text: "Entregue com atraso", bgClass: "bg-amber-500/10 text-amber-300 border border-amber-500/20 backdrop-blur-md" }
      };
    }

    if (rawStatusMeta === "META BATIDA") {
      return {
        status: "Em dia",
        statusMeta: "META BATIDA",
        atrasoDias: parsedAtraso !== null && parsedAtraso < 0 ? parsedAtraso : 0,
        badge: { text: "No prazo", bgClass: "bg-cyan-500/10 text-cyan-300 border border-cyan-500/20 backdrop-blur-md" }
      };
    }

    // Fallback gracioso para cargas sem STATUS_META
    const dtPrev = getVal(record, "dtPrevisao", "DT_PREVISAO", "dt_previsao", "DtPrevisaoEntrega");
    const prevDate = parseDateSafe(dtPrev);
    const hoje = new Date();
    hoje.setHours(0, 0, 0, 0);

    if (isConcluido) {
      return {
        status: "Em dia",
        statusMeta: "META BATIDA",
        atrasoDias: 0,
        badge: { text: "Concluído", bgClass: "bg-emerald-500/10 text-emerald-300 border border-emerald-500/20 backdrop-blur-md" }
      };
    }

    if (prevDate) {
      prevDate.setHours(0, 0, 0, 0);
      const diffDias = Math.floor((hoje.getTime() - prevDate.getTime()) / (1000 * 60 * 60 * 24));
      if (diffDias > 0) {
        return {
          status: "Atrasado",
          statusMeta: "ATRASADO - PENDENTE",
          atrasoDias: diffDias,
          badge: { text: "Atrasado", bgClass: "bg-red-500/10 text-red-300 border border-red-500/20 backdrop-blur-md" }
        };
      }
    }

    return {
      status: "Em dia",
      statusMeta: "NO PRAZO - PENDENTE",
      atrasoDias: 0,
      badge: { text: "Em dia", bgClass: "bg-emerald-500/10 text-emerald-300 border border-emerald-500/20 backdrop-blur-md" }
    };
  }, [getVal, parseDateSafe]);

  const getBalcaoAuditState = useCallback((record: MetasData) => {
    const d8Impressao = getVal(record, "d8Impressao", "D8_IMPRESSAO", "D8_IMP");
    const d10Entrega = getVal(record, "d10Entrega", "D10_ENTREGA", "D10_ENT");
    const dBalcaoRegistrado = getVal(record, "dBalcaoRegistrado", "D_BALCAO_REGISTRADO");
    const dBalcaoDevolvido = getVal(record, "dBalcaoDevolvido", "D_BALCAO_DEVOLVIDO");
    const hasRegistro = Boolean(getVal(record, "hasRegistro", "has_registro"));
    const hasDevolucao = Boolean(getVal(record, "hasDevolucao", "has_devolucao"));
    const isAtrasado = getMetasStatusAndAtraso(record).status === "Atrasado";

    return {
      dBalcaoRegistrado,
      dBalcaoDevolvido,
      semRegistro: hasRegistro
        ? !dBalcaoRegistrado
        : isAtrasado && Boolean(d8Impressao) && !d10Entrega && !dBalcaoRegistrado,
      semDevolucao: hasDevolucao && !dBalcaoDevolvido,
    };
  }, [getMetasStatusAndAtraso, getVal]);

  const formatDateFull = (val: unknown) => {
    if (!val) return "-";
    try {
      const d = parseDateSafe(val);
      if (!d || isNaN(d.getTime())) return "-";
      return format(d, "dd/MM/yyyy HH:mm:ss", { locale: ptBR });
    } catch {
      return "-";
    }
  };

  const formatDate = (val: unknown) => {
    if (!val) return "-";
    try {
      const d = parseDateSafe(val);
      if (!d || isNaN(d.getTime())) return "-";
      return format(d, "dd/MM/yyyy", { locale: ptBR });
    } catch {
      return "-";
    }
  };

  // Safe diff calculation in days (com Math.max(0, ...) para evitar dias negativos por datas invertidas)
  const calculateDaysBetween = useCallback((startVal: unknown, endVal: unknown, givenDaysVal: unknown, isLastActivePhase: boolean = false) => {
    if (givenDaysVal !== null && givenDaysVal !== undefined) {
      return Math.max(0, Number(givenDaysVal));
    }
    if (!startVal) return null;
    
    try {
      const dStart = new Date(String(startVal)).getTime();
      if (isNaN(dStart)) return null;

      if (endVal) {
        const dEnd = new Date(String(endVal)).getTime();
        if (isNaN(dEnd)) return null;
        return Math.max(0, Math.floor((dEnd - dStart) / (1000 * 60 * 60 * 24)));
      }

      if (isLastActivePhase) {
        const now = new Date().getTime();
        return Math.max(0, Math.floor((now - dStart) / (1000 * 60 * 60 * 24)));
      }

      return null;
    } catch {
      return null;
    }
  }, []);

  // Determine all 9 phase transitions & bottleneck for a given record (Regras 1, 3, 4, 7)
  const getPhasesForRecord = useCallback((record: MetasData) => {
    if (!record) {
      return {
        phases: [],
        topGargalo: { key: "NONE", label: "-", name: "Nenhum", dias: 0 }
      };
    }

    const dates = [
      getVal(record, "d1Protocolo", "D1_PROTOCOLO", "D1_PROT"),
      getVal(record, "d1Escaneamento", "D1_ESCANEAMENTO", "D1_ESCAN"),
      getVal(record, "d2Contraditorio", "D2_CONTRADITORIO", "D2_CONTRAD"),
      getVal(record, "d3Extrato", "D3_EXTRATO", "D3_EXTR"),
      getVal(record, "d4Qualificacao", "D4_QUALIFICACAO", "D4_QUALI"),
      getVal(record, "d5Calculo", "D5_CALCULO", "D5_CALC"),
      getVal(record, "d8Impressao", "D8_IMPRESSAO", "D8_IMP"),
      getVal(record, "d9Preparacao", "D9_PREPARACAO", "D9_PREP"),
      getVal(record, "d9Conferencia", "D9_CONFERENCIA", "D9_CONF"),
      getVal(record, "d10Entrega", "D10_ENTREGA", "D10_ENT", "dtEntregaReal", "DT_ENTREGA_REAL")
    ];

    const givenDays = [
      getVal(record, "diasD1D1E", "DIAS_D1_D1ESCAN"),
      getVal(record, "diasD1ED2", "DIAS_D1ESCAN_D2"),
      getVal(record, "diasD2D3", "DIAS_D2_D3"),
      getVal(record, "diasD3D4", "DIAS_D3_D4"),
      getVal(record, "diasD4D5", "DIAS_D4_D5"),
      getVal(record, "diasD5D8", "DIAS_D5_D8"),
      getVal(record, "diasD8D9", "DIAS_D8_D9"),
      getVal(record, "diasD9D9C", "DIAS_D9PREP_D9CONF"),
      getVal(record, "diasD9CD10", "DIAS_D9CONF_D10")
    ];

    const stepStatuses = dates.map((_, idx) => getStepStatusInfo(record, idx));

    const phaseDefs = [
      { key: "D1_D1E", label: "Prot. -> Escan.", name: "PROTOCOLO -> ESCANEAMENTO", startIdx: 0, endIdx: 1, official: true },
      { key: "D1E_D2", label: "Escan. -> Contrad.", name: "ESCANEAMENTO -> CONTRADITORIO", startIdx: 1, endIdx: 2, official: true },
      { key: "D2_D3", label: "Contrad. -> Extr.", name: "CONTRADITORIO -> EXTRATO", startIdx: 2, endIdx: 3, official: true },
      { key: "D3_D4", label: "Extr. -> Qualif.", name: "EXTRATO -> QUALIFICACAO", startIdx: 3, endIdx: 4, official: true },
      { key: "D4_D5", label: "Qualif. -> Calc.", name: "QUALIFICACAO -> CALCULO", startIdx: 4, endIdx: 5, official: true },
      { key: "D5_D8", label: "Calc. -> Impres.", name: "CALCULO -> IMPRESSAO", startIdx: 5, endIdx: 6, official: true },
      { key: "D8_D9", label: "Impres. -> Prep.", name: "IMPRESSAO -> PREPARACAO", startIdx: 6, endIdx: 7, official: true },
      { key: "D9_D9C", label: "Prep. -> Conf.", name: "PREPARACAO -> CONFERENCIA", startIdx: 7, endIdx: 8, official: false },
      { key: "D9C_D10", label: "Conf. -> Entrega", name: "CONFERENCIA -> ENTREGA", startIdx: 8, endIdx: 9, official: false }
    ];

    const isMedicaoFinalizada = Boolean(dates[7] || dates[8] || dates[9]) || 
      String(getVal(record, "statusMedicao", "STATUS_MEDICAO") || "").toUpperCase().includes("FINALIZAD");

    const phases = phaseDefs.map((def, idx) => {
      const startVal = dates[def.startIdx];
      const endVal = dates[def.endIdx];
      const startStatus = stepStatuses[def.startIdx];
      const endStatus = stepStatuses[def.endIdx];

      // Regra 3 & 7: Se a etapa final ou inicial for NAO REGISTRADA, a fase é ignorada em gargalos/atrasos
      if (endStatus === "NAO REGISTRADA" || startStatus === "NAO REGISTRADA") {
        return {
          key: def.key,
          label: def.label,
          name: def.name,
          dias: null,
          official: def.official,
          status: "NAO REGISTRADA"
        };
      }

      // Se ambas as datas existem
      if (startVal && endVal) {
        const d = calculateDaysBetween(startVal, endVal, givenDays[idx], false);
        return {
          key: def.key,
          label: def.label,
          name: def.name,
          dias: d,
          official: def.official,
          status: "CONCLUIDA"
        };
      }

      // Se a data inicial existe, mas a final é NULL e é uma etapa pendente válida
      if (startVal && !endVal && endStatus === "PENDENTE" && !isMedicaoFinalizada && def.official) {
        const d = calculateDaysBetween(startVal, null, givenDays[idx], true);
        return {
          key: def.key,
          label: def.label,
          name: def.name,
          dias: d,
          official: def.official,
          status: "PENDENTE"
        };
      }

      return {
        key: def.key,
        label: def.label,
        name: def.name,
        dias: null,
        official: def.official,
        status: endStatus
      };
    });

    // Regra 1, 3, 4, 7: O gargalo é calculado APENAS sobre as fases oficiais (D1_D1E até D8_D9)
    // E APENAS para fases que NÃO são "NAO REGISTRADA" e possuem dias > 0
    let max = { key: "NONE", label: "-", name: "Nenhum", dias: 0 };
    for (const phase of phases) {
      if (phase.official && phase.dias !== null && phase.dias > (max.dias || 0)) {
        max = { key: phase.key, label: phase.label, name: phase.name, dias: phase.dias };
      }
    }
    return { phases, topGargalo: max };
  }, [calculateDaysBetween, getStepStatusInfo, getVal]);

  const getGargaloForRecord = useCallback((record: MetasData) => {
    return getPhasesForRecord(record)?.topGargalo || { key: "NONE", label: "-", name: "Nenhum", dias: 0 };
  }, [getPhasesForRecord]);

  // Pré-classifica toda a base uma única vez para que os 6 cards, o gráfico e a tabela fiquem 100% sincronizados.
  const { classifiedRows, statuses, gargaloTypes } = useMemo(() => {
    const statusSet = new Set<string>();
    const gargaloSet = new Set<string>();

    const rows = safeData
      .filter((item): item is MetasData => Boolean(item))
      .map((item) => {
        const metaInfo = getMetasStatusAndAtraso(item);
        const { phases, topGargalo } = getPhasesForRecord(item);
        const balcao = getBalcaoAuditState(item);
        if (metaInfo.badge && metaInfo.badge.text) {
          statusSet.add(metaInfo.badge.text);
        }
        if (topGargalo && topGargalo.name && topGargalo.key !== "NONE") {
          gargaloSet.add(topGargalo.name);
        }
        return {
          item,
          prot: String(getVal(item, "protocolo", "PROTOCOLO") || ""),
          natLower: String(getVal(item, "natureza", "NATUREZA") || "").toLowerCase(),
          status: metaInfo.status,
          statusMeta: metaInfo.statusMeta,
          atrasoDias: metaInfo.atrasoDias,
          badge: metaInfo.badge,
          badgeText: metaInfo.badge.text,
          phases,
          topGargalo,
          topGargaloName: topGargalo.name,
          topGargaloKey: topGargalo.key,
          balcao,
          semRegistro: balcao.semRegistro,
          semDevolucao: balcao.semDevolucao,
        };
      });

    return {
      classifiedRows: rows,
      statuses: Array.from(statusSet).sort(),
      gargaloTypes: Array.from(gargaloSet).sort(),
    };
  }, [safeData, getBalcaoAuditState, getMetasStatusAndAtraso, getPhasesForRecord, getVal]);

  const currentFilters = useMemo(
    () => ({ search, statusFilter, metaFilter, gargaloFilter, balcaoFilter }),
    [search, statusFilter, metaFilter, gargaloFilter, balcaoFilter]
  );

  const anyFilterActive = useMemo(() => hasActiveMetasFilters(currentFilters), [currentFilters]);

  const searchLower = search.trim().toLowerCase();

  const matchesSearch = useCallback(
    (row: (typeof classifiedRows)[number]) =>
      searchLower ? row.prot.includes(searchLower) || row.natLower.includes(searchLower) : true,
    [searchLower]
  );

  const matchesStatus = useCallback(
    (row: (typeof classifiedRows)[number]) =>
      statusFilter !== "ALL" ? row.badgeText === statusFilter : true,
    [statusFilter]
  );

  const matchesMeta = useCallback(
    (row: (typeof classifiedRows)[number]) =>
      metaFilter !== "ALL" ? row.statusMeta === metaFilter : true,
    [metaFilter]
  );

  const matchesGargalo = useCallback(
    (row: (typeof classifiedRows)[number]) =>
      gargaloFilter !== "ALL" ? row.topGargaloName === gargaloFilter : true,
    [gargaloFilter]
  );

  const matchesBalcao = useCallback(
    (row: (typeof classifiedRows)[number]) =>
      balcaoFilter === "SEM_REG"
        ? row.semRegistro
        : balcaoFilter === "SEM_DEV"
          ? row.semDevolucao
          : true,
    [balcaoFilter]
  );

  const globalMetrics = useMemo(
    () => summarizeMetasCardsMetrics(classifiedRows),
    [classifiedRows]
  );

  const rowsWithoutMeta = useMemo(
    () =>
      classifiedRows.filter(
        (r) => matchesSearch(r) && matchesGargalo(r) && matchesBalcao(r)
      ),
    [classifiedRows, matchesBalcao, matchesGargalo, matchesSearch]
  );

  const rowsWithoutBalcao = useMemo(
    () =>
      classifiedRows.filter(
        (r) => matchesSearch(r) && matchesStatus(r) && matchesMeta(r) && matchesGargalo(r)
      ),
    [classifiedRows, matchesGargalo, matchesMeta, matchesSearch, matchesStatus]
  );

  const chartSourceRows = useMemo(
    () =>
      classifiedRows.filter(
        (r) => matchesSearch(r) && matchesStatus(r) && matchesMeta(r) && matchesBalcao(r)
      ),
    [classifiedRows, matchesBalcao, matchesMeta, matchesSearch, matchesStatus]
  );

  const filteredRows = useMemo(
    () => chartSourceRows.filter((r) => matchesGargalo(r)),
    [chartSourceRows, matchesGargalo]
  );

  const dynamicMetrics = useMemo(
    () => summarizeMetasCardsMetrics(filteredRows),
    [filteredRows]
  );

  const countsForMetaSwitch = useMemo(() => {
    const m = summarizeMetasCardsMetrics(rowsWithoutMeta);
    return { atrasados: m.atrasados, entregueComAtraso: m.entregueComAtraso };
  }, [rowsWithoutMeta]);

  const countsForBalcaoSwitch = useMemo(() => {
    const m = summarizeMetasCardsMetrics(rowsWithoutBalcao);
    return { semRegistro: m.semRegistro, semDevolucao: m.semDevolucao };
  }, [rowsWithoutBalcao]);

  // Gráfico dinâmico considerando o recorte atual (sem filtrar por gargalo para manter as 9 barras clicáveis)
  const chartData = useMemo(() => {
    if (chartSourceRows.length === 0) return [];

    const phaseSums: Record<string, { sum: number; count: number }> = {
      D1_D1E: { sum: 0, count: 0 },
      D1E_D2: { sum: 0, count: 0 },
      D2_D3: { sum: 0, count: 0 },
      D3_D4: { sum: 0, count: 0 },
      D4_D5: { sum: 0, count: 0 },
      D5_D8: { sum: 0, count: 0 },
      D8_D9: { sum: 0, count: 0 },
      D9_D9C: { sum: 0, count: 0 },
      D9C_D10: { sum: 0, count: 0 },
    };

    chartSourceRows.forEach((row) => {
      (row.phases || []).forEach((p) => {
        if (p && p.dias !== null && p.dias !== undefined && phaseSums[p.key]) {
          phaseSums[p.key].sum += Math.max(0, p.dias);
          phaseSums[p.key].count++;
        }
      });
    });

    const chartBase = [
      { name: "D1->D1E", fullName: "Prot.->Escan.", label: "Protocolo -> Escaneamento", key: "D1_D1E", phaseName: "PROTOCOLO -> ESCANEAMENTO", official: true },
      { name: "D1E->D2", fullName: "Escan.->Contrad.", label: "Escaneamento -> Contraditório", key: "D1E_D2", phaseName: "ESCANEAMENTO -> CONTRADITORIO", official: true },
      { name: "D2->D3", fullName: "Contrad.->Extr.", label: "Contraditório -> Extrato", key: "D2_D3", phaseName: "CONTRADITORIO -> EXTRATO", official: true },
      { name: "D3->D4", fullName: "Extr.->Qualif.", label: "Extrato -> Qualificação", key: "D3_D4", phaseName: "EXTRATO -> QUALIFICACAO", official: true },
      { name: "D4->D5", fullName: "Qualif.->Calc.", label: "Qualificação -> Cálculo", key: "D4_D5", phaseName: "QUALIFICACAO -> CALCULO", official: true },
      { name: "D5->D8", fullName: "Calc.->Impres.", label: "Cálculo -> Impressão", key: "D5_D8", phaseName: "CALCULO -> IMPRESSAO", official: true },
      { name: "D8->D9", fullName: "Impres.->Prep.", label: "Impressão -> Preparação", key: "D8_D9", phaseName: "IMPRESSAO -> PREPARACAO", official: true },
      { name: "D9->D9C", fullName: "Prep.->Conf.", label: "Preparação -> Conferência (Histórico)", key: "D9_D9C", phaseName: "PREPARACAO -> CONFERENCIA", official: false },
      { name: "D9C->D10", fullName: "Conf.->Entrega", label: "Conferência -> Entrega (Histórico)", key: "D9C_D10", phaseName: "CONFERENCIA -> ENTREGA", official: false },
    ].map((item) => {
      const stats = phaseSums[item.key] || { sum: 0, count: 0 };
      const dias = stats.count > 0 ? stats.sum / stats.count : 0;
      return {
        ...item,
        dias: Number(dias.toFixed(1)),
        count: stats.count,
      };
    });

    const officialChartBase = chartBase.filter((i) => i.official);
    const bottleneck = officialChartBase.reduce(
      (prev, curr) => (curr.dias > prev.dias ? curr : prev),
      officialChartBase[0] || chartBase[0]
    );

    const attentionThreshold = bottleneck ? bottleneck.dias * 0.5 : 0;
    const chart: PhaseChartDatum[] = chartBase.map((item) => ({
      ...item,
      isBottleneck: item.official && bottleneck && item.key === bottleneck.key && bottleneck.dias > 0,
      status:
        item.official && bottleneck && item.key === bottleneck.key && bottleneck.dias > 0
          ? "Principal gargalo"
          : item.official && item.dias >= attentionThreshold && item.dias > 0
            ? "Atenção"
            : "Fluxo regular",
    }));

    return chart;
  }, [chartSourceRows]);

  const chartBottleneck = useMemo(
    () => chartData.find((item) => item.isBottleneck) || null,
    [chartData]
  );

  const displayedTopGargalo = useMemo(
    () =>
      dynamicMetrics.topGargalo.name !== "Nenhum"
        ? dynamicMetrics.topGargalo
        : globalMetrics.topGargalo,
    [dynamicMetrics.topGargalo, globalMetrics.topGargalo]
  );

  const applyFilters = useCallback((next: typeof DEFAULT_METAS_FILTERS) => {
    setSearch(next.search);
    setStatusFilter(next.statusFilter);
    setMetaFilter(next.metaFilter);
    setGargaloFilter(next.gargaloFilter);
    setBalcaoFilter(next.balcaoFilter);
  }, []);

  const handleCardClick = useCallback(
    (cardId: MetasCardId) => {
      const resolution = resolveMetasCardClick(cardId, currentFilters, {
        activeTopGargaloName: dynamicMetrics.topGargalo.name,
        globalTopGargaloName: globalMetrics.topGargalo.name,
        countsForMetaSwitch,
        countsForBalcaoSwitch,
        globalCounts: {
          atrasados: globalMetrics.atrasados,
          entregueComAtraso: globalMetrics.entregueComAtraso,
          semRegistro: globalMetrics.semRegistro,
          semDevolucao: globalMetrics.semDevolucao,
        },
      });
      applyFilters(resolution.nextFilters);
      toast.info(resolution.message);
      if (resolution.shouldScrollToTable) {
        window.setTimeout(
          () => tableRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }),
          50
        );
      }
    },
    [
      applyFilters,
      countsForBalcaoSwitch,
      countsForMetaSwitch,
      currentFilters,
      dynamicMetrics.topGargalo.name,
      globalMetrics,
    ]
  );

  const handleResetAllFilters = useCallback(() => {
    applyFilters(DEFAULT_METAS_FILTERS);
    toast.info("Filtros limpos: exibindo todos os protocolos em esteira.");
  }, [applyFilters]);

  const handleChartClick = (phaseName: string) => {
    if (!phaseName) return;
    if (gargaloFilter === phaseName) {
      setGargaloFilter("ALL");
    } else {
      setGargaloFilter(phaseName);
      if (tableRef.current) {
        tableRef.current.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    }
  };

  // Sorting sobre a base já filtrada
  const filteredData = useMemo(() => {
    const sorted = [...filteredRows].sort((a, b) => {
      let valA: unknown = null;
      let valB: unknown = null;

      switch (sortField) {
        case "protocolo":
          valA = Number(getVal(a.item, "protocolo", "PROTOCOLO")) || 0;
          valB = Number(getVal(b.item, "protocolo", "PROTOCOLO")) || 0;
          break;
        case "natureza":
          valA = getVal(a.item, "natureza", "NATUREZA") || "";
          valB = getVal(b.item, "natureza", "NATUREZA") || "";
          break;
        case "atraso":
          valA = a.atrasoDias;
          valB = b.atrasoDias;
          break;
        case "status":
          valA = a.badgeText;
          valB = b.badgeText;
          break;
        case "gargalo":
          valA = a.topGargaloName;
          valB = b.topGargaloName;
          break;
        case "d1Protocolo":
          valA = getVal(a.item, "d1Protocolo", "D1_PROTOCOLO", "DATA_APRESENTADO");
          valB = getVal(b.item, "d1Protocolo", "D1_PROTOCOLO", "DATA_APRESENTADO");
          break;
        case "d3Extrato":
          valA = getVal(a.item, "d3Extrato", "D3_EXTRATO");
          valB = getVal(b.item, "d3Extrato", "D3_EXTRATO");
          break;
        case "d4Qualificacao":
          valA = getVal(a.item, "d4Qualificacao", "D4_QUALIFICACAO");
          valB = getVal(b.item, "d4Qualificacao", "D4_QUALIFICACAO");
          break;
        case "d5Calculo":
          valA = getVal(a.item, "d5Calculo", "D5_CALCULO");
          valB = getVal(b.item, "d5Calculo", "D5_CALCULO");
          break;
        case "d8Impressao":
          valA = getVal(a.item, "d8Impressao", "D8_IMPRESSAO");
          valB = getVal(b.item, "d8Impressao", "D8_IMPRESSAO");
          break;
        case "d10Entrega":
          valA = getVal(a.item, "d10Entrega", "D10_ENTREGA");
          valB = getVal(b.item, "d10Entrega", "D10_ENTREGA");
          break;
        default:
          valA = getVal(a.item, sortField);
          valB = getVal(b.item, sortField);
      }

      if (valA === valB) return 0;
      if (valA === null || valA === undefined || valA === "") return 1;
      if (valB === null || valB === undefined || valB === "") return -1;

      let res = 0;
      if (typeof valA === "number" && typeof valB === "number") {
        res = valA - valB;
      } else {
        res = String(valA).localeCompare(String(valB), "pt-BR", { numeric: true });
      }

      return sortOrder === "asc" ? res : -res;
    });

    return sorted.map((r) => r.item);
  }, [filteredRows, sortField, sortOrder, getVal]);

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortOrder(prev => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortField(field);
      setSortOrder(field === "atraso" || field === "protocolo" || field.startsWith("d") ? "desc" : "asc");
    }
  };

  const renderSortIcon = (field: SortField) => {
    if (sortField !== field) {
      return <ArrowUpDown className="h-3 w-3 text-white/30 group-hover:text-white/70 transition-colors inline ml-1" />;
    }
    return sortOrder === "asc" ? (
      <ArrowUp className="h-3 w-3 text-amber-300 inline ml-1" />
    ) : (
      <ArrowDown className="h-3 w-3 text-amber-300 inline ml-1" />
    );
  };

  // Pagination Calculations
  const totalFiltered = filteredData.length;
  const totalPages = Math.ceil(totalFiltered / itemsPerPage) || 1;
  const startIndex = (currentPage - 1) * itemsPerPage;
  const endIndex = Math.min(startIndex + itemsPerPage, totalFiltered);
  
  const paginatedData = useMemo(() => {
    return filteredData.slice(startIndex, endIndex);
  }, [filteredData, startIndex, endIndex]);

  const handlePageChange = (newPage: number) => {
    if (newPage < 1 || newPage > totalPages) return;
    setCurrentPage(newPage);
    if (tableRef.current) {
      tableRef.current.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  // CSV Export Helper
  const handleExportCSV = (exportList: MetasData[], filename: string) => {
    if (exportList.length === 0) return;

    const headers = [
      "PROTOCOLO", "NATUREZA", "STATUS_META", "STATUS", "DIAS_ATRASO", "DIAS_CORRIDOS", "DATA_APRESENTADO", "DT_PREVISAO", 
      "D10_ENTREGA", "D1_PROTOCOLO", "D3_EXTRATO", "D4_QUALIFICACAO", 
      "D5_CALCULO", "D8_IMPRESSAO", "D_BALCAO_REGISTRADO",
      "D_BALCAO_DEVOLVIDO", "GARGALO", "DIAS_GARGALO"
    ];

    const rows = exportList.map(item => {
      const g = getGargaloForRecord(item);
      const prot = getVal(item, "protocolo", "PROTOCOLO");
      const nat = getVal(item, "natureza", "NATUREZA") || "";
      const { status, statusMeta, atrasoDias } = getMetasStatusAndAtraso(item);
      const diasCorridosVal = getVal(item, "diasCorridos", "DIAS_CORRIDOS");
      const d10Val = getVal(item, "d10Entrega", "D10_ENTREGA", "D10_ENT", "dtEntregaReal", "DT_ENTREGA_REAL");

      return [
        prot,
        nat,
        statusMeta || "",
        status,
        atrasoDias !== undefined && atrasoDias !== null ? atrasoDias : 0,
        diasCorridosVal !== null && diasCorridosVal !== undefined ? diasCorridosVal : "",
        getVal(item, "dataApresentado", "DATA_APRESENTADO") || "",
        getVal(item, "dtPrevisao", "DT_PREVISAO") || "",
        d10Val || "",
        getVal(item, "d1Protocolo", "D1_PROTOCOLO", "D1_PROT") || "",
        getVal(item, "d3Extrato", "D3_EXTRATO", "D3_EXTR") || "",
        getVal(item, "d4Qualificacao", "D4_QUALIFICACAO", "D4_QUALI") || "",
        getVal(item, "d5Calculo", "D5_CALCULO", "D5_CALC") || "",
        getVal(item, "d8Impressao", "D8_IMPRESSAO", "D8_IMP") || "",
        getVal(item, "dBalcaoRegistrado", "D_BALCAO_REGISTRADO") || "",
        getVal(item, "dBalcaoDevolvido", "D_BALCAO_DEVOLVIDO") || "",
        g.name,
        g.dias !== null ? g.dias : 0,
      ];
    });

    downloadCsvFile(filename, headers, rows, { delimiter: "," });
  };

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center text-white/50">
        <Loader2 className="w-8 h-8 animate-spin" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      
      {/* 06 Cards Clicáveis e Dinâmicos (4 KPIs + 2 Auditoria de Balcão) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Card 1: TOTAL */}
        <button
          type="button"
          onClick={() => handleCardClick("TOTAL")}
          aria-pressed={!anyFilterActive}
          className={`group relative flex flex-col justify-between overflow-hidden rounded-[28px] border p-5 text-left shadow-sm backdrop-blur-xl transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
            anyFilterActive
              ? "border-cyan-500/60 bg-cyan-500/[0.06] dark:bg-[#0B1020]/90 ring-1 ring-cyan-500/30 hover:border-cyan-400"
              : "border-slate-200 dark:border-white/20 bg-white/95 dark:bg-[#0B1020]/90 hover:border-cyan-400/70 dark:hover:border-cyan-400/50 hover:shadow-md"
          }`}
        >
          <div className="flex w-full items-start justify-between gap-2">
            <p className="mb-1 flex items-center gap-2 text-xs sm:text-[13px] font-bold uppercase tracking-wider text-slate-700 dark:text-white/85">
              <Target className="w-4 h-4 text-cyan-600 dark:text-cyan-300" /> TOTAL
            </p>
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider border ${
                anyFilterActive
                  ? "border-cyan-500/40 bg-cyan-500/15 text-cyan-700 dark:text-cyan-200"
                  : "border-slate-200 dark:border-white/10 bg-slate-100 dark:bg-white/[0.05] text-slate-500 dark:text-white/60"
              }`}
            >
              {anyFilterActive ? "Filtrado" : "Base completa"}
            </span>
          </div>
          <h3 className="text-3xl sm:text-4xl font-extrabold text-slate-900 dark:text-white tracking-tight tabular-nums">
            {dynamicMetrics.total.toLocaleString("pt-BR")}
          </h3>
          <p className="text-xs sm:text-[13px] font-medium text-slate-500 dark:text-gray-300 mt-2">
            {anyFilterActive
              ? `de ${globalMetrics.total.toLocaleString("pt-BR")} em esteira · Clique para ver todos`
              : "Protocolos em esteira"}
          </p>
        </button>

        {/* Card 2: ATRASADOS */}
        <button
          type="button"
          onClick={() => handleCardClick("ATRASADOS")}
          aria-pressed={metaFilter === "ATRASADO - PENDENTE"}
          className={`group relative flex flex-col justify-between overflow-hidden rounded-[28px] border p-5 text-left shadow-sm backdrop-blur-xl transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400 ${
            metaFilter === "ATRASADO - PENDENTE"
              ? "border-rose-500/70 bg-rose-500/[0.09] dark:bg-rose-500/[0.12] ring-2 ring-rose-500/40 shadow-md"
              : "border-slate-200 dark:border-white/20 bg-white/95 dark:bg-[#0B1020]/90 hover:border-rose-400/70 dark:hover:border-rose-400/50 hover:shadow-md"
          }`}
        >
          <div className="flex w-full items-start justify-between gap-2">
            <p className="mb-1 flex items-center gap-2 text-xs sm:text-[13px] font-bold uppercase tracking-wider text-rose-600 dark:text-rose-300">
              <AlertCircle className="w-4 h-4" /> ATRASADOS
            </p>
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider border ${
                metaFilter === "ATRASADO - PENDENTE"
                  ? "border-rose-500/50 bg-rose-500/20 text-rose-700 dark:text-rose-100"
                  : "border-rose-200/80 dark:border-rose-400/20 bg-rose-50 dark:bg-rose-500/10 text-rose-600 dark:text-rose-200"
              }`}
            >
              {metaFilter === "ATRASADO - PENDENTE"
                ? "Filtro ativo"
                : formatPercentShare(dynamicMetrics.atrasados, dynamicMetrics.total)}
            </span>
          </div>
          <h3 className="text-3xl sm:text-4xl font-extrabold text-slate-900 dark:text-white tracking-tight tabular-nums">
            {dynamicMetrics.atrasados.toLocaleString("pt-BR")}
          </h3>
          <p className="text-xs sm:text-[13px] font-medium text-rose-600/90 dark:text-rose-300/85 mt-2">
            Prazo legal excedido
            {anyFilterActive && dynamicMetrics.atrasados !== globalMetrics.atrasados
              ? ` (${globalMetrics.atrasados.toLocaleString("pt-BR")} no total)`
              : ""}
          </p>
        </button>

        {/* Card 3: ENTREGUE COM ATRASO */}
        <button
          type="button"
          onClick={() => handleCardClick("ENTREGUE_COM_ATRASO")}
          aria-pressed={metaFilter === "META ESTOURADA"}
          className={`group relative flex flex-col justify-between overflow-hidden rounded-[28px] border p-5 text-left shadow-sm backdrop-blur-xl transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 ${
            metaFilter === "META ESTOURADA"
              ? "border-emerald-500/70 bg-emerald-500/[0.09] dark:bg-emerald-500/[0.12] ring-2 ring-emerald-500/40 shadow-md"
              : "border-slate-200 dark:border-white/20 bg-white/95 dark:bg-[#0B1020]/90 hover:border-emerald-400/70 dark:hover:border-emerald-400/50 hover:shadow-md"
          }`}
        >
          <div className="flex w-full items-start justify-between gap-2">
            <p className="mb-1 flex items-center gap-2 text-xs sm:text-[13px] font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-300">
              <Clock className="w-4 h-4" /> ENTREGUE COM ATRASO
            </p>
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider border ${
                metaFilter === "META ESTOURADA"
                  ? "border-emerald-500/50 bg-emerald-500/20 text-emerald-700 dark:text-emerald-100"
                  : "border-emerald-200/80 dark:border-emerald-400/20 bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-200"
              }`}
            >
              {metaFilter === "META ESTOURADA"
                ? "Filtro ativo"
                : formatPercentShare(dynamicMetrics.entregueComAtraso, dynamicMetrics.total)}
            </span>
          </div>
          <h3 className="text-3xl sm:text-4xl font-extrabold text-slate-900 dark:text-white tracking-tight tabular-nums">
            {dynamicMetrics.entregueComAtraso.toLocaleString("pt-BR")}
          </h3>
          <p className="text-xs sm:text-[13px] font-medium text-emerald-700/90 dark:text-emerald-300/85 mt-2">
            Concluídos fora do prazo
            {anyFilterActive && dynamicMetrics.entregueComAtraso !== globalMetrics.entregueComAtraso
              ? ` (${globalMetrics.entregueComAtraso.toLocaleString("pt-BR")} no total)`
              : ""}
          </p>
        </button>

        {/* Card 4: GARGALO MAIS FREQUENTE */}
        <button
          type="button"
          onClick={() => handleCardClick("GARGALO_FREQUENTE")}
          aria-pressed={gargaloFilter !== "ALL" && gargaloFilter === displayedTopGargalo.name}
          className={`group relative flex flex-col justify-between overflow-hidden rounded-[28px] border p-5 text-left shadow-sm backdrop-blur-xl transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
            gargaloFilter !== "ALL" && gargaloFilter === displayedTopGargalo.name
              ? "border-amber-500/70 bg-amber-500/[0.09] dark:bg-amber-500/[0.12] ring-2 ring-amber-500/40 shadow-md"
              : "border-slate-200 dark:border-white/20 bg-white/95 dark:bg-[#0B1020]/90 hover:border-amber-400/70 dark:hover:border-amber-400/50 hover:shadow-md"
          }`}
        >
          <div className="flex w-full items-start justify-between gap-2">
            <p className="mb-1 flex items-center gap-2 text-xs sm:text-[13px] font-bold uppercase tracking-wider text-amber-600 dark:text-amber-300" title="Fase com maior volume de protocolos retidos">
              <TrendingUp className="w-4 h-4" /> GARGALO MAIS FREQUENTE
            </p>
            {gargaloFilter !== "ALL" && gargaloFilter === displayedTopGargalo.name && (
              <span className="shrink-0 rounded-full border border-amber-500/50 bg-amber-500/20 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-800 dark:text-amber-100">
                Filtro ativo
              </span>
            )}
          </div>
          <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white mt-2 leading-snug line-clamp-2" title={displayedTopGargalo.name}>
            {displayedTopGargalo.name ? displayedTopGargalo.name.replace(" -> ", " → ") : "-"}
          </h3>
          <p className="text-xs sm:text-[13px] text-amber-700/90 dark:text-amber-300/90 font-medium mt-2">
            Afeta <strong className="font-bold tabular-nums">{displayedTopGargalo.count.toLocaleString("pt-BR")} protocolos</strong> ({formatPercentShare(displayedTopGargalo.count, dynamicMetrics.total || globalMetrics.total)})
          </p>
        </button>
      </div>

      {/* Cards 5 e 6: Auditoria de Balcão (ID 76 e ID 75) */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <button
          type="button"
          onClick={() => handleCardClick("SEM_BALCAO_REGISTRADO")}
          aria-pressed={balcaoFilter === "SEM_REG"}
          className={`min-h-[104px] w-full rounded-[28px] border p-4 text-left transition-all cursor-pointer shadow-sm backdrop-blur-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
            balcaoFilter === "SEM_REG"
              ? "border-amber-500/70 bg-amber-500/[0.1] dark:bg-amber-500/[0.12] ring-2 ring-amber-500/40 shadow-md"
              : "border-slate-200 dark:border-white/20 bg-white/95 dark:bg-[#0B1020]/90 hover:border-amber-400/70 dark:hover:border-amber-400/50 hover:shadow-md"
          }`}
        >
          <div className="flex items-center justify-between gap-4">
            <div className="flex min-w-0 items-center gap-4">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-amber-400/30 bg-amber-400/10 text-amber-600 dark:text-amber-300">
                <AlertTriangle className="h-5 w-5" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-sm font-bold uppercase tracking-wider text-amber-600 dark:text-amber-300">Sem Balcão Registrado</p>
                  <span className="rounded border border-amber-400/30 bg-amber-400/10 px-2 py-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-200">ID 76</span>
                  {balcaoFilter === "SEM_REG" && (
                    <span className="rounded-full border border-amber-500/50 bg-amber-500/20 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-800 dark:text-amber-100">
                      Filtro ativo
                    </span>
                  )}
                </div>
                <p className="mt-1 text-xs sm:text-[13px] font-medium text-slate-600 dark:text-gray-300">
                  Protocolos atrasados e impressos sem baixa
                  {anyFilterActive && dynamicMetrics.semRegistro !== globalMetrics.semRegistro
                    ? ` (${globalMetrics.semRegistro.toLocaleString("pt-BR")} no total)`
                    : ""}
                </p>
              </div>
            </div>
            <div className="shrink-0 text-right">
              <p className="text-3xl font-bold text-slate-900 dark:text-amber-100 tabular-nums">{dynamicMetrics.semRegistro.toLocaleString("pt-BR")}</p>
              <p className="mt-1 text-xs font-semibold text-amber-600 dark:text-amber-300/80">protocolos</p>
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => handleCardClick("SEM_BALCAO_DEVOLVIDO")}
          aria-pressed={balcaoFilter === "SEM_DEV"}
          className={`min-h-[104px] w-full rounded-[28px] border p-4 text-left transition-all cursor-pointer shadow-sm backdrop-blur-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400 ${
            balcaoFilter === "SEM_DEV"
              ? "border-rose-500/70 bg-rose-500/[0.1] dark:bg-rose-500/[0.12] ring-2 ring-rose-500/40 shadow-md"
              : "border-slate-200 dark:border-white/20 bg-white/95 dark:bg-[#0B1020]/90 hover:border-rose-400/70 dark:hover:border-rose-400/50 hover:shadow-md"
          }`}
        >
          <div className="flex items-center justify-between gap-4">
            <div className="flex min-w-0 items-center gap-4">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-rose-400/30 bg-rose-400/10 text-rose-600 dark:text-rose-300">
                <ShieldAlert className="h-5 w-5" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-sm font-bold uppercase tracking-wider text-rose-600 dark:text-rose-300">Sem Balcão Devolvido</p>
                  <span className="rounded border border-rose-400/30 bg-rose-400/10 px-2 py-0.5 text-[10px] font-bold text-rose-700 dark:text-rose-200">ID 75</span>
                  {balcaoFilter === "SEM_DEV" && (
                    <span className="rounded-full border border-rose-500/50 bg-rose-500/20 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-rose-800 dark:text-rose-100">
                      Filtro ativo
                    </span>
                  )}
                </div>
                <p className="mt-1 text-xs sm:text-[13px] font-medium text-slate-600 dark:text-gray-300">
                  Registrados e atrasados sem baixa de retirada
                  {anyFilterActive && dynamicMetrics.semDevolucao !== globalMetrics.semDevolucao
                    ? ` (${globalMetrics.semDevolucao.toLocaleString("pt-BR")} no total)`
                    : ""}
                </p>
              </div>
            </div>
            <div className="shrink-0 text-right">
              <p className="text-3xl font-bold text-slate-900 dark:text-rose-100 tabular-nums">{dynamicMetrics.semDevolucao.toLocaleString("pt-BR")}</p>
              <p className="mt-1 text-xs font-semibold text-rose-600 dark:text-rose-300/80">protocolos</p>
            </div>
          </div>
        </button>
      </div>

      <motion.section
        className="overflow-hidden rounded-[28px] border border-white/20 bg-[#0B1020]/90 p-5 shadow-sm backdrop-blur-xl sm:p-6"
        initial={prefersReducedMotion ? false : { opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: prefersReducedMotion ? 0 : 0.35 }}
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white sm:text-base">Média de Dias por Fase</h3>
              <span className="rounded-md border border-slate-200 dark:border-white/8 bg-slate-100 dark:bg-white/[0.05] px-2 py-1 text-[10px] font-semibold uppercase text-slate-600 dark:text-white/55">
                9 Transições de Esteira
              </span>
            </div>
            <p className="mt-2 text-xs text-slate-500 dark:text-white/40">
              Clique em qualquer barra do gráfico para filtrar a lista de protocolos na tabela abaixo.
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2">
            {chartBottleneck && (
              <div className="inline-flex items-center gap-2 rounded-lg border border-amber-400/30 bg-amber-400/10 px-3 py-2 text-[10px] font-semibold uppercase text-amber-700 dark:text-amber-200 shadow-[0_10px_30px_rgba(0,0,0,0.08)]">
                <span className={`h-1.5 w-1.5 rounded-full bg-amber-400 ${prefersReducedMotion ? "" : "animate-pulse"}`} />
                <span>Maior tempo médio: <strong>{chartBottleneck.label} ({chartBottleneck.dias}d)</strong></span>
                <span className="text-slate-400 dark:text-white/35">•</span>
                <span className="normal-case text-slate-600 dark:text-white/70">
                  {chartBottleneck.count.toLocaleString("pt-BR")} protocolos
                </span>
              </div>
            )}

            {gargaloFilter !== "ALL" && (
            <div className="flex items-center gap-2 rounded-lg border border-cyan-400/30 bg-cyan-500/10 px-3 py-2 text-[10px] text-cyan-700 dark:text-cyan-200 font-semibold">
                <span>Filtrado por: <strong>{gargaloFilter}</strong></span>
                <button
                  type="button"
                  onClick={() => setGargaloFilter("ALL")}
                  className="rounded p-0.5 transition-colors hover:bg-slate-200 dark:hover:bg-white/10 hover:text-slate-900 dark:hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300"
                  title="Remover filtro do gráfico"
                  aria-label="Remover filtro do gráfico"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </div>
        </div>

        <div className="mt-5 overflow-x-auto pb-2">
          <div className="h-[310px] min-w-[820px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 34, right: 16, left: -12, bottom: 6 }}>
                <defs>
                  <linearGradient id="phaseGradient" x1="0" y1="1" x2="0" y2="0">
                    <stop offset="0%" stopColor="#14B8A6" />
                    <stop offset="55%" stopColor="#38BDF8" />
                    <stop offset="100%" stopColor="#F59E0B" />
                  </linearGradient>
                  <linearGradient id="bottleneckGradient" x1="0" y1="1" x2="0" y2="0">
                    <stop offset="0%" stopColor="#F97316" />
                    <stop offset="100%" stopColor="#F59E0B" />
                  </linearGradient>
                  <filter id="bottleneckGlow" x="-60%" y="-30%" width="220%" height="180%">
                    <feDropShadow dx="0" dy="0" stdDeviation="5" floodColor="#F59E0B" floodOpacity="0.45" />
                  </filter>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.18)" vertical={false} />
                <XAxis
                  dataKey="fullName"
                  stroke="rgba(148,163,184,0.8)"
                  fontSize={10}
                  fontWeight={500}
                  interval={0}
                  tickLine={false}
                  axisLine={false}
                  tickMargin={10}
                />
                <YAxis
                  stroke="rgba(148,163,184,0.8)"
                  fontSize={10}
                  tickLine={false}
                  axisLine={false}
                  tickFormatter={(value) => `${Math.round(Number(value))}d`}
                />
                <Tooltip
                  cursor={{ fill: "rgba(148,163,184,0.06)", radius: 8 }}
                  content={(
                    <PremiumChartTooltip
                      totalProtocols={chartSourceRows.length}
                      selectedPhase={gargaloFilter}
                    />
                  )}
                />
                <Bar
                  dataKey="dias"
                  maxBarSize={52}
                  isAnimationActive={false}
                  shape={(shapeProps) => (
                    <PremiumBarShape
                      x={Number(shapeProps.x) || 0}
                      y={Number(shapeProps.y) || 0}
                      width={Number(shapeProps.width) || 0}
                      height={Number(shapeProps.height) || 0}
                      index={Number(shapeProps.index) || 0}
                      payload={shapeProps.payload as PhaseChartDatum}
                      selectedPhase={gargaloFilter}
                      reduceMotion={Boolean(prefersReducedMotion)}
                      onSelect={handleChartClick}
                    />
                  )}
                >
                  <LabelList dataKey="dias" content={<ChartValueLabel />} />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </motion.section>

      {/* Tabela Container */}
      <div ref={tableRef} className="flex flex-col overflow-hidden rounded-2xl border border-white/20 bg-[#0B1020]/90 text-slate-900 dark:text-white shadow-sm backdrop-blur-xl scroll-mt-24">

        {/* Toolbar de Busca, Filtros e Exportação CSV */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/8 bg-slate-50/50 dark:bg-white/[0.01] p-4">
          <div className="relative max-w-xs w-full">
            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
              <Search className="h-4 w-4 text-slate-400 dark:text-white/40" />
            </div>
            <input
              type="text"
              placeholder="Buscar por Protocolo..."
              className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0C1323] pl-10 pr-4 py-2 text-sm text-slate-900 dark:text-white transition-all placeholder:text-slate-400 dark:placeholder:text-white/30 focus:outline-none focus:border-amber-400 focus:ring-1 focus:ring-amber-400"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <div className="flex flex-wrap gap-3 items-center">
            {search.trim().length > 0 && (
              <button
                type="button"
                onClick={() => setSearch("")}
                className="flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-white/20 bg-slate-100 dark:bg-white/[0.08] px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-white transition-colors hover:bg-slate-200 dark:hover:bg-white/[0.14]"
              >
                Busca: &quot;{search.trim()}&quot;
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}

            {metaFilter !== "ALL" && (
              <button
                type="button"
                onClick={() => setMetaFilter("ALL")}
                className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                  metaFilter === "ATRASADO - PENDENTE"
                    ? "border-rose-400/40 bg-rose-500/12 text-rose-700 dark:text-rose-200 hover:bg-rose-500/20"
                    : metaFilter === "META ESTOURADA"
                      ? "border-emerald-400/40 bg-emerald-500/12 text-emerald-700 dark:text-emerald-200 hover:bg-emerald-500/20"
                      : "border-cyan-400/40 bg-cyan-500/12 text-cyan-700 dark:text-cyan-200 hover:bg-cyan-500/20"
                }`}
              >
                {metaFilter === "ATRASADO - PENDENTE"
                  ? "Atrasados"
                  : metaFilter === "META ESTOURADA"
                    ? "Entregue com atraso"
                    : metaFilter}
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}

            {statusFilter !== "ALL" && (
              <button
                type="button"
                onClick={() => setStatusFilter("ALL")}
                className="flex items-center gap-1.5 rounded-lg border border-cyan-400/35 bg-cyan-500/10 px-3 py-1.5 text-xs font-medium text-cyan-700 dark:text-cyan-200 transition-colors hover:bg-cyan-500/20"
              >
                Status: {statusFilter}
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}

            {gargaloFilter !== "ALL" && (
              <button
                type="button"
                onClick={() => setGargaloFilter("ALL")}
                className="flex items-center gap-1.5 rounded-lg border border-amber-400/40 bg-amber-500/12 px-3 py-1.5 text-xs font-medium text-amber-800 dark:text-amber-200 transition-colors hover:bg-amber-500/20"
              >
                Gargalo: {gargaloFilter.replace(" -> ", " → ")}
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}

            {balcaoFilter !== "TODOS" && (
              <button
                type="button"
                onClick={() => setBalcaoFilter("TODOS")}
                className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                  balcaoFilter === "SEM_REG"
                    ? "border-amber-400/40 bg-amber-400/12 text-amber-800 dark:text-amber-200 hover:bg-amber-400/20"
                    : "border-rose-400/40 bg-rose-400/12 text-rose-700 dark:text-rose-200 hover:bg-rose-400/20"
                }`}
              >
                {balcaoFilter === "SEM_REG" ? "Sem registro ID 76" : "Sem devolução ID 75"}
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}

            {anyFilterActive && (
              <button
                type="button"
                onClick={handleResetAllFilters}
                className="flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-white/20 bg-white dark:bg-white/[0.06] px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-white/90 transition-colors hover:bg-slate-100 dark:hover:bg-white/[0.12] cursor-pointer"
              >
                Limpar filtros
              </button>
            )}

            {/* Filtro Status */}
            <div className="flex items-center gap-2 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0C1323] px-3 py-1.5">
              <Filter className="h-3.5 w-3.5 text-slate-400 dark:text-white/40" />
              <select 
                className="bg-transparent text-sm text-slate-800 dark:text-white focus:outline-none appearance-none pr-4"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
              >
                <option value="ALL">Todos os Status</option>
                {statuses.map(s => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>

            {/* Filtro Meta (STATUS_META) */}
            <div className="flex items-center gap-2 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0C1323] px-3 py-1.5">
              <Target className="h-3.5 w-3.5 text-cyan-600 dark:text-cyan-300" />
              <select 
                className="bg-transparent text-sm text-slate-800 dark:text-white focus:outline-none appearance-none pr-4 max-w-[170px] truncate"
                value={metaFilter}
                onChange={(e) => setMetaFilter(e.target.value)}
              >
                <option value="ALL">Todas as Metas</option>
                <option value="NO PRAZO - PENDENTE">No Prazo (Pendente)</option>
                <option value="ATRASADO - PENDENTE">Atrasado (Pendente)</option>
                <option value="META BATIDA">Meta Batida</option>
                <option value="META ESTOURADA">Meta Estourada</option>
              </select>
            </div>

            {/* Filtro Gargalo */}
            <div className="flex items-center gap-2 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0C1323] px-3 py-1.5">
              <Filter className="h-3.5 w-3.5 text-slate-400 dark:text-white/40" />
              <select 
                className="bg-transparent text-sm text-slate-800 dark:text-white focus:outline-none appearance-none pr-4 max-w-[150px] truncate"
                value={gargaloFilter}
                onChange={(e) => setGargaloFilter(e.target.value)}
              >
                <option value="ALL">Qualquer Gargalo</option>
                {gargaloTypes.map(g => <option key={g} value={g}>{g}</option>)}
              </select>
            </div>

            {/* Ordenação */}
            <div className="flex items-center gap-2 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0C1323] px-3 py-1.5">
              <ArrowUpDown className="h-3.5 w-3.5 text-amber-600 dark:text-amber-300" />
              <select 
                className="bg-transparent text-sm text-slate-800 dark:text-white focus:outline-none appearance-none pr-4 max-w-[170px] truncate"
                value={`${sortField}-${sortOrder}`}
                onChange={(e) => {
                  const [field, order] = e.target.value.split("-") as [SortField, SortOrder];
                  setSortField(field);
                  setSortOrder(order);
                }}
              >
                <option value="protocolo-desc">Protocolo (Decrescente)</option>
                <option value="protocolo-asc">Protocolo (Crescente)</option>
                <option value="natureza-asc">Natureza (A-Z)</option>
                <option value="natureza-desc">Natureza (Z-A)</option>
                <option value="atraso-desc">Maior Atraso</option>
                <option value="atraso-asc">Menor Atraso</option>
                <option value="d1Protocolo-desc">D1 Prot (Mais Recente)</option>
                <option value="d1Protocolo-asc">D1 Prot (Mais Antigo)</option>
                <option value="status-asc">Status (A-Z)</option>
                <option value="status-desc">Status (Z-A)</option>
                <option value="gargalo-asc">Gargalo (A-Z)</option>
              </select>
            </div>

            {/* Botões Exportar CSV */}
            <ExportMenu
              label="Exportar CSV"
              options={[
                {
                  id: "pagina",
                  kind: "csv",
                  label: "Página atual",
                  description: `${paginatedData.length} registro(s) visíveis`,
                  disabled: paginatedData.length === 0,
                  onSelect: () => handleExportCSV(paginatedData, `metas_pagina_${currentPage}`),
                },
                {
                  id: "filtrados",
                  kind: "csv",
                  label: "Todos os filtrados",
                  description: `${filteredData.length} registro(s) com os filtros atuais`,
                  disabled: filteredData.length === 0,
                  onSelect: () => handleExportCSV(filteredData, "metas_filtradas"),
                },
              ]}
            />
          </div>
        </div>

        {/* Tabela de Dados */}
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="select-none bg-slate-50 dark:bg-white/[0.03] text-xs uppercase text-slate-600 dark:text-white/60 border-b border-white/8">
              <tr>
                <th 
                  onClick={() => handleSort("protocolo")}
                  className="group cursor-pointer px-4 py-3 font-semibold transition-colors hover:bg-slate-100 dark:hover:bg-white/[0.05] hover:text-slate-900 dark:hover:text-white"
                >
                  <div className="flex items-center gap-1">
                    Protocolo {renderSortIcon("protocolo")}
                  </div>
                </th>
                <th 
                  onClick={() => handleSort("natureza")}
                  className="group cursor-pointer px-4 py-3 font-semibold transition-colors hover:bg-white/[0.05] hover:text-white"
                >
                  <div className="flex items-center gap-1">
                    Natureza {renderSortIcon("natureza")}
                  </div>
                </th>
                <th 
                  onClick={() => handleSort("status")}
                  className="group cursor-pointer px-4 py-3 font-semibold transition-colors hover:bg-white/[0.05] hover:text-white"
                >
                  <div className="flex items-center gap-1">
                    Status {renderSortIcon("status")}
                  </div>
                </th>
                <th 
                  onClick={() => handleSort("atraso")}
                  className="group cursor-pointer px-4 py-3 font-semibold transition-colors hover:bg-white/[0.05] hover:text-white"
                >
                  <div className="flex items-center gap-1">
                    Atraso {renderSortIcon("atraso")}
                  </div>
                </th>
                <th 
                  onClick={() => handleSort("d1Protocolo")}
                  className="group cursor-pointer bg-white/[0.01] px-4 py-3 text-center font-semibold transition-colors hover:bg-white/[0.05] hover:text-white"
                >
                  <div className="flex items-center justify-center gap-1">
                    D1 Prot {renderSortIcon("d1Protocolo")}
                  </div>
                </th>
                <th 
                  onClick={() => handleSort("d3Extrato")}
                  className="group cursor-pointer bg-white/[0.01] px-4 py-3 text-center font-semibold transition-colors hover:bg-white/[0.05] hover:text-white"
                >
                  <div className="flex items-center justify-center gap-1">
                    D3 Extr {renderSortIcon("d3Extrato")}
                  </div>
                </th>
                <th 
                  onClick={() => handleSort("d4Qualificacao")}
                  className="group cursor-pointer bg-white/[0.01] px-4 py-3 text-center font-semibold transition-colors hover:bg-white/[0.05] hover:text-white"
                >
                  <div className="flex items-center justify-center gap-1">
                    D4 Quali {renderSortIcon("d4Qualificacao")}
                  </div>
                </th>
                <th 
                  onClick={() => handleSort("d5Calculo")}
                  className="group cursor-pointer bg-white/[0.01] px-4 py-3 text-center font-semibold transition-colors hover:bg-white/[0.05] hover:text-white"
                >
                  <div className="flex items-center justify-center gap-1">
                    D5 Calc {renderSortIcon("d5Calculo")}
                  </div>
                </th>
                <th 
                  onClick={() => handleSort("d8Impressao")}
                  className="group cursor-pointer bg-white/[0.01] px-4 py-3 text-center font-semibold transition-colors hover:bg-white/[0.05] hover:text-white"
                >
                  <div className="flex items-center justify-center gap-1">
                    D8 Imp {renderSortIcon("d8Impressao")}
                  </div>
                </th>
                <th 
                  onClick={() => handleSort("d10Entrega")}
                  className="group cursor-pointer bg-white/[0.01] px-4 py-3 text-center font-semibold transition-colors hover:bg-white/8 hover:text-white"
                >
                  <div className="flex items-center justify-center gap-1">
                    D10 Ent {renderSortIcon("d10Entrega")}
                  </div>
                </th>
                <th className="px-4 py-3 font-semibold text-center bg-white/[0.01] whitespace-nowrap">
                  Balcão Reg. <span className="text-amber-300/70">(76)</span>
                </th>
                <th className="px-4 py-3 font-semibold text-center bg-white/[0.01] whitespace-nowrap">
                  Balcão Dev. <span className="text-rose-300/70">(75)</span>
                </th>
                <th 
                  onClick={() => handleSort("gargalo")}
                  className="group cursor-pointer px-4 py-3 font-semibold transition-colors hover:bg-white/[0.05] hover:text-white"
                >
                  <div className="flex items-center gap-1">
                    Gargalo {renderSortIcon("gargalo")}
                  </div>
                </th>
              </tr>
            </thead>
            <tbody>
              {paginatedData.map((row) => {
                const prot = String(getVal(row, "protocolo", "PROTOCOLO") || "");
                const natVal = String(getVal(row, "natureza", "NATUREZA", "TIPO_DETALHADO", "tipo_detalhado") || "");
                const { atrasoDias, badge, statusMeta } = getMetasStatusAndAtraso(row);

                const gargalo = getGargaloForRecord(row);
                
                const d1Val = getVal(row, "d1Protocolo", "D1_PROTOCOLO", "D1_PROT");
                const d3Val = getVal(row, "d3Extrato", "D3_EXTRATO", "D3_EXTR");
                const d4Val = getVal(row, "d4Qualificacao", "D4_QUALIFICACAO", "D4_QUALI");
                const d5Val = getVal(row, "d5Calculo", "D5_CALCULO", "D5_CALC", "CALCULO_DE_CUSTAS", "CALCULO", "d5Custas", "D5_CUSTAS", "CALCULO_CUSTAS", "calculo_custas");
                const d8Val = getVal(row, "d8Impressao", "D8_IMPRESSAO", "D8_IMP");
                const d10Val = getVal(row, "d10Entrega", "D10_ENTREGA", "D10_ENT", "dtEntregaReal", "DT_ENTREGA_REAL");
                const balcao = getBalcaoAuditState(row);
                const hasAuditPending = balcao.semRegistro || balcao.semDevolucao;

                return (
                  <tr 
                    key={prot} 
                    onClick={() => setSelectedProtocol(row)}
                    title="Clique para ver o detalhamento completo do protocolo"
                    className={`cursor-pointer border-b border-slate-100 dark:border-white/5 transition-colors ${
                      hasAuditPending ? "bg-amber-500/[0.08] dark:bg-amber-500/[0.045] hover:bg-amber-500/[0.12] dark:hover:bg-amber-500/[0.08]" : "hover:bg-slate-50/80 dark:hover:bg-white/[0.045]"
                    }`}
                  >
                    <td className="px-4 py-3 font-medium text-amber-700 dark:text-amber-300">
                      <ProtocoloLink protocolo={prot} variante="amber" />
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-700 dark:text-white/80 max-w-[160px] truncate" title={natVal || "-"}>
                      {natVal || "-"}
                    </td>
                    <td className="px-4 py-3">
                      <span 
                        className={`px-2.5 py-1 rounded-full text-[10px] font-bold ${badge.bgClass}`}
                        title={statusMeta ? `Status ERP: ${statusMeta}` : `Status: ${badge.text}`}
                      >
                        {badge.text}
                      </span>
                    </td>
                    <td className={`px-4 py-3 font-medium ${atrasoDias > 0 ? 'text-red-500 dark:text-red-400 font-bold' : 'text-emerald-600 dark:text-emerald-400 font-medium'}`}>
                      {atrasoDias > 0 ? `${atrasoDias}d` : '0d'}
                    </td>
                    <td className="px-4 py-3 text-[11px] text-slate-600 dark:text-white/70 text-center bg-slate-50/40 dark:bg-white/[0.01]" title={d1Val ? formatDateFull(d1Val) : "-"}>{formatDate(d1Val)}</td>
                    <td className="px-4 py-3 text-[11px] text-slate-600 dark:text-white/70 text-center bg-slate-50/40 dark:bg-white/[0.01]" title={d3Val ? formatDateFull(d3Val) : "-"}>{formatDate(d3Val)}</td>
                    <td className={`px-4 py-3 text-[11px] text-center bg-slate-50/40 dark:bg-white/[0.01] ${gargalo.name.includes("EXTRATO -> QUALIFICACAO") ? "text-orange-600 dark:text-orange-400 font-bold" : "text-slate-600 dark:text-white/70"}`} title={d4Val ? formatDateFull(d4Val) : "-"}>
                      {formatDate(d4Val)}
                    </td>
                    <td className="px-4 py-3 text-[11px] text-slate-600 dark:text-white/70 text-center bg-slate-50/40 dark:bg-white/[0.01]" title={d5Val ? formatDateFull(d5Val) : "-"}>{formatDate(d5Val)}</td>
                    <td className="px-4 py-3 text-[11px] text-slate-600 dark:text-white/70 text-center bg-slate-50/40 dark:bg-white/[0.01]" title={d8Val ? formatDateFull(d8Val) : "-"}>{formatDate(d8Val)}</td>
                    <td className={`px-4 py-3 text-[11px] text-center bg-slate-50/40 dark:bg-white/[0.01] ${d10Val ? "text-slate-900 dark:text-white/90 font-medium" : "text-slate-400 dark:text-white/30"}`} title={d10Val ? formatDateFull(d10Val) : "-"}>
                      {d10Val ? formatDate(d10Val) : "-"}
                    </td>
                    <td className="px-4 py-3 text-[11px] text-center bg-slate-50/40 dark:bg-white/[0.01]">
                      {balcao.dBalcaoRegistrado ? (
                        <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-emerald-600 dark:text-emerald-300">
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> {formatDate(balcao.dBalcaoRegistrado)}
                        </span>
                      ) : (
                        <span className={`inline-flex items-center gap-1.5 whitespace-nowrap ${balcao.semRegistro ? "font-semibold text-amber-600 dark:text-amber-300" : "text-slate-400 dark:text-white/35"}`}>
                          <XCircle className="h-3.5 w-3.5" aria-hidden="true" /> Pendente
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-[11px] text-center bg-slate-50/40 dark:bg-white/[0.01]">
                      {balcao.dBalcaoDevolvido ? (
                        <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-emerald-600 dark:text-emerald-300">
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> {formatDate(balcao.dBalcaoDevolvido)}
                        </span>
                      ) : (
                        <span className={`inline-flex items-center gap-1.5 whitespace-nowrap ${balcao.semDevolucao ? "font-semibold text-rose-600 dark:text-rose-300" : "text-slate-400 dark:text-white/35"}`}>
                          <XCircle className="h-3.5 w-3.5" aria-hidden="true" /> Pendente
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-[11px] font-medium text-amber-700 dark:text-amber-200">
                      {gargalo.name} ({gargalo.dias !== null ? `${gargalo.dias}d` : '0d'})
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          {filteredData.length === 0 && (
            <div className="p-8 text-center text-slate-500 dark:text-white/50">
              Nenhum protocolo encontrado com os filtros atuais.
            </div>
          )}
        </div>

        {/* Rodapé com Barra de Paginação Completa */}
        <div className="flex flex-col items-center justify-between gap-4 border-t border-slate-200 dark:border-white/8 bg-slate-50 dark:bg-white/[0.03] px-6 py-3.5 sm:flex-row">
          {/* Informação de intervalo */}
          <div className="text-xs text-slate-500 dark:text-white/60 text-center sm:text-left">
            Exibindo <strong className="text-slate-900 dark:text-white">{totalFiltered > 0 ? (startIndex + 1).toLocaleString("pt-BR") : "0"}</strong> a{" "}
            <strong className="text-slate-900 dark:text-white">{endIndex.toLocaleString("pt-BR")}</strong> de{" "}
            <strong className="text-slate-900 dark:text-white">{totalFiltered.toLocaleString("pt-BR")}</strong> registros
          </div>

          {/* Controles de Paginação & Itens Por Página */}
          <div className="flex items-center gap-4 flex-wrap justify-center sm:justify-end">
            {/* Seletor de Tamanho de Página */}
            <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-white/60">
              <span>Exibir:</span>
              <div className="flex items-center gap-1 rounded-lg border border-slate-200 dark:border-white/8 bg-white dark:bg-white/[0.04] p-0.5">
                {[10, 20, 50, 100].map((size) => (
                  <button
                    key={size}
                    onClick={() => { setItemsPerPage(size); setCurrentPage(1); }}
                    className={`px-2 py-0.5 rounded-md text-[11px] font-medium transition-all ${
                      itemsPerPage === size
                        ? "bg-gradient-to-r from-indigo-500 to-amber-400 font-semibold text-white shadow-xs"
                        : "text-slate-600 dark:text-white/60 hover:text-slate-900 dark:hover:text-white"
                    }`}
                  >
                    {size}
                  </button>
                ))}
              </div>
            </div>

            {/* Navegação de Páginas */}
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => handlePageChange(1)}
                disabled={currentPage <= 1}
                title="Primeira Página"
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 dark:border-white/8 bg-white dark:bg-white/[0.04] text-slate-700 dark:text-white transition-all hover:bg-slate-100 dark:hover:bg-white/[0.08] disabled:cursor-not-allowed disabled:opacity-30"
              >
                <ChevronsLeft size={15} />
              </button>

              <button
                type="button"
                onClick={() => handlePageChange(currentPage - 1)}
                disabled={currentPage <= 1}
                title="Página Anterior"
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 dark:border-white/8 bg-white dark:bg-white/[0.04] text-slate-700 dark:text-white transition-all hover:bg-slate-100 dark:hover:bg-white/[0.08] disabled:cursor-not-allowed disabled:opacity-30"
              >
                <ChevronLeft size={15} />
              </button>

              <span className="text-xs px-2 font-medium text-slate-700 dark:text-white min-w-[90px] text-center">
                Página {currentPage.toLocaleString("pt-BR")} de {totalPages.toLocaleString("pt-BR")}
              </span>

              <button
                type="button"
                onClick={() => handlePageChange(currentPage + 1)}
                disabled={currentPage >= totalPages}
                title="Próxima Página"
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 dark:border-white/8 bg-white dark:bg-white/[0.04] text-slate-700 dark:text-white transition-all hover:bg-slate-100 dark:hover:bg-white/[0.08] disabled:cursor-not-allowed disabled:opacity-30"
              >
                <ChevronRight size={15} />
              </button>

              <button
                type="button"
                onClick={() => handlePageChange(totalPages)}
                disabled={currentPage >= totalPages}
                title="Última Página"
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 dark:border-white/8 bg-white dark:bg-white/[0.04] text-slate-700 dark:text-white transition-all hover:bg-slate-100 dark:hover:bg-white/[0.08] disabled:cursor-not-allowed disabled:opacity-30"
              >
                <ChevronsRight size={15} />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* MODAL / DRAWER LATERAL DIREITO - DETALHAMENTO DO PROTOCOLO */}
      {selectedProtocol && (() => {
        const protNum = String(getVal(selectedProtocol, "protocolo", "PROTOCOLO") || "-");
        const { atrasoDias, badge } = getMetasStatusAndAtraso(selectedProtocol);
        const retrabalho = Number(getVal(selectedProtocol, "qtdRetrabalho", "QTD_RETRABALHO", "qtd_retrabalho") || 0);

        // Seção 1: Mapeamento de Datas das 10 Fases
        const datesMap = [
          { label: "D1_PROTOCOLO", val: getVal(selectedProtocol, "d1Protocolo", "D1_PROTOCOLO", "D1_PROT") },
          { label: "D1_ESCANEAMENTO", val: getVal(selectedProtocol, "d1Escaneamento", "D1_ESCANEAMENTO", "D1_ESCAN") },
          { label: "D2_CONTRADITORIO", val: getVal(selectedProtocol, "d2Contraditorio", "D2_CONTRADITORIO", "D2_CONTRAD") },
          { label: "D3_EXTRATO", val: getVal(selectedProtocol, "d3Extrato", "D3_EXTRATO", "D3_EXTR") },
          { label: "D4_QUALIFICACAO", val: getVal(selectedProtocol, "d4Qualificacao", "D4_QUALIFICACAO", "D4_QUALI") },
          { label: "D5_CALCULO", val: getVal(selectedProtocol, "d5Calculo", "D5_CALCULO", "D5_CALC", "CALCULO_DE_CUSTAS", "CALCULO", "d5Custas", "D5_CUSTAS", "CALCULO_CUSTAS", "calculo_custas") },
          { label: "D8_IMPRESSAO", val: getVal(selectedProtocol, "d8Impressao", "D8_IMPRESSAO", "D8_IMP") },
          { label: "D9_PREPARACAO", val: getVal(selectedProtocol, "d9Preparacao", "D9_PREPARACAO", "D9_PREP") },
          { label: "D9_CONFERENCIA", val: getVal(selectedProtocol, "d9Conferencia", "D9_CONFERENCIA", "D9_CONF") },
          { label: "D10_ENTREGA", val: getVal(selectedProtocol, "d10Entrega", "D10_ENTREGA", "D10_ENT") },
        ];

        // Seção 2: Cálculo dos Dias pelas 9 Transições (Medição oficial considera apenas fases oficiais)
        const { phases } = getPhasesForRecord(selectedProtocol);
        let totalDiasSoma = 0;
        let temAlgumDia = false;
        phases.forEach(p => {
          if (p.official && p.dias !== null && p.dias !== undefined) {
            totalDiasSoma += Math.max(0, p.dias);
            temAlgumDia = true;
          }
        });

        return (
          <div className="fixed inset-0 z-50 flex justify-end">
            {/* Backdrop */}
            <div 
              className="fixed inset-0 bg-slate-900/60 dark:bg-[#05070D]/75 backdrop-blur-sm transition-opacity animate-in fade-in"
              onClick={() => setSelectedProtocol(null)}
            />

            {/* Painel Lateral */}
            <div className="relative z-10 flex h-full w-full max-w-lg flex-col overflow-hidden border-l border-white/20 bg-[#0B1020]/90 text-slate-900 dark:text-white shadow-2xl shadow-black/20 dark:shadow-black/30 animate-in slide-in-from-right duration-300">
              
              {/* Header do Drawer */}
              <div className="flex items-center justify-between border-b border-slate-200 dark:border-white/10 bg-slate-50/50 dark:bg-white/[0.025] p-6">
                <div>
                  <h2 className="flex items-center gap-2 text-xl font-bold text-slate-900 dark:text-white">
                    Protocolo <span className="text-amber-600 dark:text-amber-300 font-bold">{protNum}</span>
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-white/50">Linha do Tempo e Detalhamento por Fase</p>
                </div>

                <button
                  onClick={() => setSelectedProtocol(null)}
                  className="cursor-pointer rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-white/[0.05] dark:hover:bg-white/[0.1] p-2 text-slate-500 hover:text-slate-900 dark:text-white/70 dark:hover:text-white transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Conteúdo com Scroll */}
              <div className="flex-1 space-y-6 overflow-y-auto p-6">
                
                {/* Badges de Status & Atraso Sem Duplicidade */}
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-white/8 bg-slate-50 dark:bg-white/[0.04] p-4">
                  <div>
                    <p className="text-[10px] font-semibold text-slate-500 dark:text-white/40 uppercase tracking-wider mb-1">Status do Pedido</p>
                    <span className={`px-3 py-1 rounded-full text-xs font-bold ${badge.bgClass}`}>
                      {badge.text}
                    </span>
                  </div>

                  <div className="text-right">
                    <p className="text-[10px] font-semibold text-slate-500 dark:text-white/40 uppercase tracking-wider mb-1">Dias de Atraso</p>
                    <span className={`text-sm font-bold ${atrasoDias > 0 ? 'text-rose-600 dark:text-rose-300' : 'text-emerald-600 dark:text-emerald-400'}`}>
                      {atrasoDias > 0 ? `${atrasoDias}d` : '0d'}
                    </span>
                  </div>
                </div>

                {/* Alerta de Retrabalho */}
                {retrabalho > 0 && (
                  <div className="p-4 bg-yellow-500/10 border border-yellow-500/30 rounded-xl flex items-center gap-3 text-yellow-800 dark:text-yellow-300 text-xs font-medium">
                    <AlertTriangle className="w-5 h-5 shrink-0 text-yellow-600 dark:text-yellow-400" />
                    <div>
                      <p className="font-bold">Atenção: Retrabalho Registrado ({retrabalho})</p>
                      <p className="text-yellow-700/80 dark:text-yellow-300/80 text-[11px] mt-0.5">
                        Este protocolo passou por {retrabalho} reanálise(s) de retrabalho.
                      </p>
                    </div>
                  </div>
                )}

                {/* Seção 1 - Datas das Fases (10 Fases) */}
                <div className="space-y-3">
                  <h3 className="text-xs font-bold text-slate-700 dark:text-white/70 uppercase tracking-wider flex items-center gap-2">
                    <Calendar className="w-4 h-4 text-blue-500 dark:text-blue-400" /> Seção 1 - Datas das Fases
                  </h3>
                  
                  <div className="bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 rounded-xl divide-y divide-slate-200 dark:divide-white/5 text-xs">
                    {datesMap.map((d, idx) => {
                      const stepStatus = getStepStatusInfo(selectedProtocol, idx);
                      const isUnregistered = stepStatus === "NAO REGISTRADA";

                      return (
                        <div key={idx} className="p-3 flex justify-between items-center">
                          <span className="text-slate-500 dark:text-white/60 font-mono">{d.label}:</span>
                          {d.val ? (
                            <span className="font-medium text-slate-900 dark:text-white">
                              {formatDate(d.val)}
                            </span>
                          ) : isUnregistered ? (
                            <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-slate-200/60 dark:bg-white/10 text-slate-600 dark:text-white/50 border border-slate-300/60 dark:border-white/10">
                              Não registrada
                            </span>
                          ) : (
                            <span className="font-medium text-slate-400 dark:text-white/30">
                              -
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Seção 2 - Quadro de Dias por Fase (9 Transições) */}
                <div className="space-y-3">
                  <h3 className="text-xs font-bold text-slate-700 dark:text-white/70 uppercase tracking-wider flex items-center gap-2">
                    <Activity className="w-4 h-4 text-purple-600 dark:text-purple-400" /> Seção 2 - Quadro de Dias por Fase
                  </h3>

                  <div className="bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 rounded-xl p-4 space-y-3 text-xs">
                    {phases.map((phase, idx) => {
                      const hasDays = phase.dias !== null && phase.dias !== undefined;
                      const isGargalo = phase.official && hasDays && (phase.dias ?? 0) > 3;
                      const isUnregistered = phase.status === "NAO REGISTRADA";

                      return (
                        <div key={idx} className="flex items-center justify-between p-2 rounded-lg bg-white dark:bg-white/[0.02] border border-slate-200/60 dark:border-transparent">
                          <div className="flex items-center gap-2">
                            <span className="text-slate-700 dark:text-white/70 font-medium">{phase.label}</span>
                            {!phase.official && (
                              <span className="text-[9px] text-slate-500 dark:text-white/40 border border-slate-300 dark:border-white/10 px-1.5 py-0.2 rounded">Demonstrativo</span>
                            )}
                          </div>
                          <div className="flex items-center gap-2">
                            {isUnregistered ? (
                              <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-slate-200/60 dark:bg-white/10 text-slate-600 dark:text-white/50 border border-slate-300/60 dark:border-white/10">
                                Não registrada
                              </span>
                            ) : (
                              <span className={`font-bold ${isGargalo ? "text-rose-600 dark:text-rose-300" : hasDays ? "text-slate-900 dark:text-white" : "text-slate-400 dark:text-white/30"}`}>
                                {hasDays ? `${phase.dias}d` : "-"}
                              </span>
                            )}
                            {isGargalo && (
                              <span className="px-2 py-0.5 rounded-md bg-rose-500/20 text-rose-600 dark:text-rose-300 border border-rose-500/30 text-[10px] font-bold">
                                Gargalo
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}

                    {/* TOTAL */}
                    <div className="pt-3 border-t border-slate-200 dark:border-white/10 flex items-center justify-between font-bold text-sm text-slate-900 dark:text-white">
                      <span className="text-purple-700 dark:text-purple-300">TOTAL DE DIAS NA ESTEIRA (OFICIAL):</span>
                      <span className="text-purple-700 dark:text-purple-400 bg-purple-50 dark:bg-purple-500/10 border border-purple-200 dark:border-purple-500/30 px-3 py-1 rounded-lg">
                        {temAlgumDia ? `${totalDiasSoma} dias` : '-'}
                      </span>
                    </div>
                  </div>
                </div>

              </div>

              {/* Footer do Drawer */}
              <div className="p-4 border-t border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.02] flex justify-end">
                <button
                  onClick={() => setSelectedProtocol(null)}
                  className="px-4 py-2 bg-slate-200 hover:bg-slate-300 dark:bg-white/10 dark:hover:bg-white/20 text-slate-800 dark:text-white rounded-xl text-xs font-semibold transition-colors cursor-pointer"
                >
                  Fechar
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}

