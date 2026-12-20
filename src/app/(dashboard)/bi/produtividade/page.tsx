"use client";

import React, { useState, useMemo, useEffect, useCallback, useRef } from "react";
import dynamic from "next/dynamic";
import {
  Check,
  Clock,
  Laptop,
  Inbox,
  RefreshCw,
  FileText,
  BarChart3,
  Layers,
  Users,
  ArrowRight,
  X,
  Info,
} from "lucide-react";
import { toast } from "sonner";
import { downloadCsvFile } from "@/lib/export/csv-download";
import { buildProdutividadeQueryUrl } from "@/lib/bi-produtividade-cache";
import {
  ANDAMENTOS_BENCHMARK,
  BENCHMARK_SERVICOS,
  DESTAQUES_BENCHMARK,
  MATRIZ_DIGITAL,
  MATRIZ_PRESENCIAL,
  MATRIZ_TODOS,
  VOLUMES_BENCHMARK,
} from "@/lib/bi-produtividade-benchmark";
import {
  DIAS_HEATMAP,
  DIAS_NOMES,
  HORAS_HEATMAP,
  agruparOrdenado,
  encontrarPico,
  formatarPct,
  montarCurva,
  montarMatrizReal,
  normalizarRegistro,
  pertenceAoCanal,
  somarQuantidade,
  somarTotais,
  type AbaNavegacao,
  type CanalFiltro,
  type ColunaOrdenacao,
  type FiltroHorario,
  type RawProdutividadeRow,
  type RegistroNormalizado,
} from "@/lib/bi/produtividade-helpers";
import { abrirImpressaoListagemProdutividade } from "@/lib/bi/produtividade-print";
import { ProdutividadeFiltrosDestaques } from "@/components/bi/ProdutividadeFiltrosDestaques";
import { FiorixSkeleton } from "@/components/fiorix/FiorixSkeleton";
import type { ProdutividadeRegistro } from "@/components/bi/ProdutividadeEquipePanel";

export type { FiltroHorario };

const ProdutividadeEquipePanel = dynamic(
  () =>
    import("@/components/bi/ProdutividadeEquipePanel").then(
      (m) => m.ProdutividadeEquipePanel
    ),
  {
    ssr: false,
    loading: () => (
      <div className="rounded-2xl border border-white/10 bg-[#0B1020]/90 p-8 text-center text-xs text-slate-400">
        Carregando painel de produtividade da equipe…
      </div>
    ),
  }
);

const ProdutividadeVisaoGeralSection = dynamic(
  () =>
    import("@/components/bi/ProdutividadeVisaoGeralSection").then(
      (m) => m.ProdutividadeVisaoGeralSection
    ),
  {
    ssr: false,
    loading: () => (
      <div className="rounded-2xl border border-white/10 bg-[#0B1020]/90 p-8 text-center text-xs text-slate-400">
        Carregando mapa de calor e evolução diária…
      </div>
    ),
  }
);

const ProdutividadeServicosSection = dynamic(
  () =>
    import("@/components/bi/ProdutividadeServicosSection").then(
      (m) => m.ProdutividadeServicosSection
    ),
  {
    ssr: false,
    loading: () => (
      <div className="rounded-2xl border border-white/10 bg-[#0B1020]/90 p-8 text-center text-xs text-slate-400">
        Carregando listagem de serviços…
      </div>
    ),
  }
);

export default function ProdutividadePage() {
  // Estados da página
  const [activeTab, setActiveTab] = useState<AbaNavegacao>("visao_geral");
  const [filtroCanal, setFiltroCanal] = useState<CanalFiltro>("digital"); // Inicia em Digital ONR
  const [filtroHorario, setFiltroHorario] = useState<FiltroHorario | null>(null); // Filtro clicável no Heatmap
  // Período preenchido a partir dos dados (mês da data mais recente); vazio = sem limite
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [buscaTabela, setBuscaTabela] = useState("");
  const [isMaisFiltrosOpen, setIsMaisFiltrosOpen] = useState(false);
  const [filtroTipo, setFiltroTipo] = useState("TODOS");
  const [filtroColaborador, setFiltroColaborador] = useState("TODOS");
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [isFetchingPeriod, setIsFetchingPeriod] = useState(false);
  const [hasTenantData, setHasTenantData] = useState(false);
  const [isTruncated, setIsTruncated] = useState(false);
  const [erroCarga, setErroCarga] = useState<string | null>(null);
  const [dbRows, setDbRows] = useState<RawProdutividadeRow[]>([]);
  const lastFetchedRangeRef = useRef<{ startDate: string; endDate: string; initialized: boolean }>({
    startDate: "",
    endDate: "",
    initialized: false,
  });
  const abortControllerRef = useRef<AbortController | null>(null);
  const [sortBy, setSortBy] = useState<ColunaOrdenacao>("dataHora");
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("desc");
  const [paginaAtual, setPaginaAtual] = useState(1);
  const [itensPorPagina, setItensPorPagina] = useState<number>(10);

  useEffect(() => {
    setPaginaAtual(1);
  }, [
    activeTab,
    filtroCanal,
    filtroHorario,
    startDate,
    endDate,
    filtroTipo,
    filtroColaborador,
    buscaTabela,
    sortBy,
    sortOrder,
    itensPorPagina,
  ]);

  // Carregar dados reais da API com recorte de período no servidor (Fase 4C)
  const fetchData = useCallback(
    async (opts?: { startDate?: string; endDate?: string; forceRefresh?: boolean }) => {
      abortControllerRef.current?.abort();
      const controller = new AbortController();
      abortControllerRef.current = controller;

      const isInitial = !lastFetchedRangeRef.current.initialized;
      if (isInitial) {
        setLoading(true);
      } else {
        setIsFetchingPeriod(true);
      }
      setErroCarga(null);

      try {
        const reqStart = opts?.startDate ?? "";
        const reqEnd = opts?.endDate ?? "";
        const url = buildProdutividadeQueryUrl({
          startDate: reqStart,
          endDate: reqEnd,
          forceRefresh: opts?.forceRefresh,
        });
        const dataRes = await fetch(url, { signal: controller.signal });
        if (!dataRes.ok) throw new Error(`HTTP ${dataRes.status}`);

        const result = await dataRes.json();
        if (controller.signal.aborted) return;

        if (result.success && Array.isArray(result.data)) {
          const validRows = result.data.filter(Boolean) as RawProdutividadeRow[];
          setDbRows(validRows);
          const tenantHasAny =
            typeof result.hasAnyTenantData === "boolean"
              ? result.hasAnyTenantData
              : validRows.length > 0;
          setHasTenantData((prev) => prev || tenantHasAny);
          setIsTruncated(Boolean(result.truncated));

          const apiStart =
            typeof result.periodo?.dataInicio === "string" ? result.periodo.dataInicio : "";
          const apiEnd =
            typeof result.periodo?.dataFim === "string" ? result.periodo.dataFim : "";

          if (!reqStart && !reqEnd && (apiStart || apiEnd)) {
            lastFetchedRangeRef.current = {
              startDate: apiStart,
              endDate: apiEnd,
              initialized: true,
            };
            setStartDate(apiStart);
            setEndDate(apiEnd);
          } else if (!reqStart && !reqEnd && validRows.length > 0) {
            const latestDate = typeof validRows[0]?.DATA === "string" ? validRows[0].DATA : "";
            const fallbackStart = latestDate ? `${latestDate.slice(0, 7)}-01` : "";
            lastFetchedRangeRef.current = {
              startDate: fallbackStart,
              endDate: latestDate,
              initialized: true,
            };
            if (fallbackStart) setStartDate(fallbackStart);
            if (latestDate) setEndDate(latestDate);
          } else {
            lastFetchedRangeRef.current = {
              startDate: reqStart,
              endDate: reqEnd,
              initialized: true,
            };
          }
        } else {
          setDbRows([]);
          lastFetchedRangeRef.current.initialized = true;
        }
      } catch (error) {
        if ((error as { name?: string })?.name === "AbortError") return;
        console.warn("Falha ao carregar dados reais da Recepção:", error);
        setErroCarga("Não foi possível carregar os dados da Recepção agora.");
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
          setIsFetchingPeriod(false);
        }
      }
    },
    []
  );

  useEffect(() => {
    void fetchData();
    return () => {
      abortControllerRef.current?.abort();
    };
  }, [fetchData]);

  useEffect(() => {
    if (!lastFetchedRangeRef.current.initialized) return;
    if (
      startDate === lastFetchedRangeRef.current.startDate &&
      endDate === lastFetchedRangeRef.current.endDate
    ) {
      return;
    }
    const isoRe = /^\d{4}-\d{2}-\d{2}$/;
    if ((startDate && !isoRe.test(startDate)) || (endDate && !isoRe.test(endDate))) {
      return;
    }
    if (startDate && endDate && startDate > endDate) {
      return;
    }
    const timer = setTimeout(() => {
      void fetchData({ startDate, endDate });
    }, 250);
    return () => clearTimeout(timer);
  }, [startDate, endDate, fetchData]);

  const handleRefresh = async () => {
    setIsRefreshing(true);
    toast.info("Atualizando dados da Recepção...");
    await fetchData({ startDate, endDate, forceRefresh: true });
    setTimeout(() => {
      setIsRefreshing(false);
      toast.success("Indicadores atualizados com sucesso!");
    }, 500);
  };

  // Manipulador de clique nos cards de canal com notificação interativa
  const handleSelecionarCanal = (novoCanal: CanalFiltro) => {
    setFiltroCanal(novoCanal);
    const rotulos = {
      todos: "Todos os serviços consolidados",
      digital: "Canal Digital ONR",
      presencial: "Canal Balcão Presencial",
    };
    toast.success(`Filtro inteligente aplicado: ${rotulos[novoCanal]}`);
  };

  // Limpar filtros secundários
  const handleLimparFiltros = () => {
    setFiltroTipo("TODOS");
    setFiltroColaborador("TODOS");
    setBuscaTabela("");
    setFiltroHorario(null);
    toast.success("Filtros complementares restaurados.");
  };

  // Totais computados (reais se o tenant possuir dados no banco; período vazio mantém zeros reais sem voltar ao benchmark)
  const hasRealData = hasTenantData || dbRows.length > 0;

  // Registros normalizados: dia da semana derivado da DATA, hora numérica e canal resolvidos uma única vez
  const registrosBase: RegistroNormalizado[] = useMemo(() => {
    if (!hasRealData) {
      return BENCHMARK_SERVICOS.map((s) => ({
        ...s,
        horaNum: parseInt(s.hora.split(":")[0], 10),
        diaKey: s.diaSemana ?? null,
        quantidade: 1,
      }));
    }
    return dbRows.map(normalizarRegistro);
  }, [hasRealData, dbRows]);

  // Período (Data inicial / Data final) aplicado a todos os cards do painel
  const registrosPeriodo = useMemo(() => {
    if (!hasRealData) return registrosBase;
    return registrosBase.filter((r) => {
      if (startDate && (!r.data || r.data < startDate)) return false;
      if (endDate && (!r.data || r.data > endDate)) return false;
      return true;
    });
  }, [hasRealData, registrosBase, startDate, endDate]);

  // Se o usuário restringir o período para datas que não contêm o dia da semana filtrado no heatmap (ex: 04/11 a 05/11 sem Terça-feira), remove o filtro órfão
  useEffect(() => {
    if (!filtroHorario?.dia || registrosPeriodo.length === 0) return;
    const diaExisteNoPeriodo = registrosPeriodo.some((r) => r.diaKey === filtroHorario.dia);
    if (!diaExisteNoPeriodo) {
      setFiltroHorario(null);
    }
  }, [registrosPeriodo, filtroHorario]);

  // Período + filtros secundários (tipo e colaborador): base comum de cards, heatmap e tabela
  const registrosSegmentados = useMemo(
    () =>
      registrosPeriodo.filter(
        (r) =>
          (filtroTipo === "TODOS" || r.tipo === filtroTipo) &&
          (filtroColaborador === "TODOS" || r.colaborador === filtroColaborador)
      ),
    [registrosPeriodo, filtroTipo, filtroColaborador]
  );

  // Registros do canal ativo
  const registrosCanal = useMemo(
    () => registrosSegmentados.filter((r) => pertenceAoCanal(r.canal, filtroCanal)),
    [registrosSegmentados, filtroCanal]
  );

  // Regra única do filtro de horário (sem fallback para outros dias)
  const correspondeHorario = useCallback(
    (r: RegistroNormalizado) =>
      !filtroHorario ||
      (r.horaNum === filtroHorario.hora && (!filtroHorario.dia || r.diaKey === filtroHorario.dia)),
    [filtroHorario]
  );

  // Registros do canal no horário selecionado: fonte única de destaques, andamentos, volumes e tabela
  const registrosFoco = useMemo(
    () => registrosCanal.filter(correspondeHorario),
    [registrosCanal, correspondeHorario]
  );

  const totaisGerais = useMemo(() => {
    if (!hasRealData) {
      return {
        total: 6722,
        digital: 4549,
        presencial: 2173,
        digitalPct: "67,7%",
        presencialPct: "32,3%",
      };
    }
    return somarTotais(registrosSegmentados);
  }, [hasRealData, registrosSegmentados]);

  // Heatmap: contagem real por dia/hora no canal ativo (matrizes ilustrativas apenas sem dados)
  const { matrizHeatmapAtiva, entradasForaDoMapa } = useMemo(() => {
    if (!hasRealData) {
      const matriz =
        filtroCanal === "digital"
          ? MATRIZ_DIGITAL
          : filtroCanal === "presencial"
          ? MATRIZ_PRESENCIAL
          : MATRIZ_TODOS;
      return { matrizHeatmapAtiva: matriz, entradasForaDoMapa: 0 };
    }
    return montarMatrizReal(registrosCanal);
  }, [hasRealData, filtroCanal, registrosCanal]);

  // Manipulador de clique nos cards/células do Heatmap
  const handleToggleHorario = (diaKey: string, hora: number, count: number) => {
    if (count === 0) {
      toast.warning(`Nenhuma entrada registrada em ${DIAS_NOMES[diaKey] || diaKey} às ${hora}h.`);
      return;
    }
    if (filtroHorario?.dia === diaKey && filtroHorario?.hora === hora) {
      setFiltroHorario(null);
      toast.info("Filtro de horário removido. Exibindo todos os horários.");
    } else {
      setFiltroHorario({ dia: diaKey, hora, count });
      toast.success(
        `Filtro inteligente ativado: ${DIAS_NOMES[diaKey] || diaKey} às ${hora}h (${count} entradas) · Todos os cards foram atualizados`
      );
    }
  };

  // Manipulador de clique no cabeçalho da coluna de horário
  const handleToggleColunaHora = (hora: number) => {
    if (filtroHorario?.dia === null && filtroHorario?.hora === hora) {
      setFiltroHorario(null);
      toast.info("Filtro de horário removido. Exibindo todos os horários.");
    } else {
      let countHora = 0;
      DIAS_HEATMAP.forEach((d) => {
        countHora += matrizHeatmapAtiva[d.key]?.[hora]?.count || 0;
      });

      setFiltroHorario({ dia: null, hora, count: countHora });
      toast.success(
        `Filtro inteligente ativado: Faixa das ${hora}h em todos os dias (${countHora} entradas) · Todos os cards foram atualizados`
      );
    }
  };

  // Totais reativos ao filtro de horário (mesma base do heatmap e da tabela)
  const totaisExibidos = useMemo(() => {
    if (!filtroHorario) {
      return totaisGerais;
    }

    if (hasRealData) {
      return somarTotais(registrosSegmentados.filter(correspondeHorario));
    }

    // Benchmark: calcular exatamente a partir das matrizes do heatmap
    let total = 0;
    let digital = 0;
    let presencial = 0;

    if (filtroHorario.dia) {
      total = MATRIZ_TODOS[filtroHorario.dia]?.[filtroHorario.hora]?.count || 0;
      digital = MATRIZ_DIGITAL[filtroHorario.dia]?.[filtroHorario.hora]?.count || 0;
      presencial = MATRIZ_PRESENCIAL[filtroHorario.dia]?.[filtroHorario.hora]?.count || 0;
    } else {
      DIAS_HEATMAP.forEach((d) => {
        total += MATRIZ_TODOS[d.key]?.[filtroHorario.hora]?.count || 0;
        digital += MATRIZ_DIGITAL[d.key]?.[filtroHorario.hora]?.count || 0;
        presencial += MATRIZ_PRESENCIAL[d.key]?.[filtroHorario.hora]?.count || 0;
      });
    }

    return {
      total,
      digital,
      presencial,
      digitalPct: formatarPct(digital, total),
      presencialPct: formatarPct(presencial, total),
    };
  }, [filtroHorario, hasRealData, registrosSegmentados, correspondeHorario, totaisGerais]);

  // Volume do canal ativo no recorte atual (mesmo número da célula do heatmap e da tabela)
  const volumeCanalExibido =
    filtroCanal === "digital"
      ? totaisExibidos.digital
      : filtroCanal === "presencial"
      ? totaisExibidos.presencial
      : totaisExibidos.total;

  // Destaques ilustrativos (usados apenas sem dados reais)
  const destaquesAtivos = DESTAQUES_BENCHMARK[filtroCanal];
  const andamentosAtivos = ANDAMENTOS_BENCHMARK[filtroCanal];
  const volumesAtivos = VOLUMES_BENCHMARK[filtroCanal];

  // Registros para a aba Produtividade (respeitam o período selecionado)
  const registrosProdutividade: ProdutividadeRegistro[] = useMemo(
    () =>
      registrosPeriodo.map((r) => ({
        nome: r.colaborador,
        canal: r.canal,
        tipo: r.tipo,
        hora: r.horaNum,
        diaKey: r.diaKey,
        data: r.data || null,
        quantidade: r.quantidade,
      })),
    [registrosPeriodo]
  );

  // Colaboradores disponíveis no filtro "Mais filtros" (derivados dos registros, respeitando o canal)
  const colaboradoresDisponiveis = useMemo(() => {
    const nomes = new Map<string, "Digital ONR" | "Presencial">();
    registrosProdutividade.forEach((r) => {
      if (filtroCanal === "digital" && r.canal !== "Digital ONR") return;
      if (filtroCanal === "presencial" && r.canal !== "Presencial") return;
      if (!nomes.has(r.nome)) nomes.set(r.nome, r.canal);
    });
    return Array.from(nomes.entries()).sort((a, b) => a[0].localeCompare(b[0], "pt-BR"));
  }, [registrosProdutividade, filtroCanal]);

  // Seleção de colaborador a partir do ranking (alterna seleção e sincroniza com a tabela)
  const handleSelecionarColaborador = (nome: string) => {
    if (filtroColaborador === nome) {
      setFiltroColaborador("TODOS");
      toast.info("Seleção de colaborador removida.");
    } else {
      setFiltroColaborador(nome);
      toast.success(`Colaborador selecionado: ${nome} · Tabela de serviços filtrada`);
    }
  };

  const destaquesExibidos = useMemo(() => {
    const diaNome = filtroHorario
      ? filtroHorario.dia
        ? DIAS_NOMES[filtroHorario.dia] || filtroHorario.dia
        : "Todos os dias"
      : "";

    if (!hasRealData) {
      if (!filtroHorario) return destaquesAtivos;
      const volCanal = volumeCanalExibido;
      return {
        pico: {
          titulo: `${diaNome} · ${filtroHorario.hora}h00`,
          detalhe: `${volCanal} entradas registradas neste horário (${formatarPct(volCanal, totaisExibidos.total)})`,
          badge: `Horário ${filtroHorario.hora}h ativo`,
        },
        usuario: {
          ...destaquesAtivos.usuario,
          detalhe: `${Math.max(1, Math.round(volCanal * 0.42))} entradas às ${filtroHorario.hora}h (ilustrativo)`,
        },
        servico: {
          ...destaquesAtivos.servico,
          detalhe: `${Math.max(1, Math.round(volCanal * 0.45))} registros às ${filtroHorario.hora}h (ilustrativo)`,
        },
      };
    }

    const rotuloCanal =
      filtroCanal === "digital" ? "Digital ONR" : filtroCanal === "presencial" ? "Balcão presencial" : "Todos os canais";
    const escopo = filtroCanal === "todos" ? "do total" : "do canal";
    const sufixoHora = filtroHorario ? ` às ${filtroHorario.hora}h` : "";
    const volFoco = somarQuantidade(registrosFoco);

    let pico: { titulo: string; detalhe: string; badge: string };
    if (filtroHorario) {
      pico = {
        titulo: `${diaNome} · ${filtroHorario.hora}h00`,
        detalhe: `${volumeCanalExibido.toLocaleString("pt-BR")} entradas registradas neste horário (${formatarPct(volumeCanalExibido, totaisExibidos.total)} do total)`,
        badge: `Horário ${filtroHorario.hora}h ativo`,
      };
    } else {
      const picoReal = encontrarPico(registrosCanal);
      pico = picoReal
        ? {
            titulo: `${DIAS_NOMES[picoReal.diaKey] || picoReal.diaKey} · ${picoReal.hora}h00`,
            detalhe: `${picoReal.count.toLocaleString("pt-BR")} entradas no pico · ${rotuloCanal}`,
            badge: `Pico às ${picoReal.hora}h`,
          }
        : {
            titulo: "Sem entradas no período",
            detalhe: "Ajuste o período, o canal ou os filtros",
            badge: "Sem dados",
          };
    }

    const topUsuario = agruparOrdenado(registrosFoco, (r) => r.colaborador)[0];
    const usuario = topUsuario
      ? {
          nome: topUsuario.chave,
          detalhe: `${topUsuario.total.toLocaleString("pt-BR")} entradas${sufixoHora} · ${formatarPct(topUsuario.total, volFoco)} ${escopo}`,
          rotulo: topUsuario.amostra.canal === "Digital ONR" ? "CANAL DIGITAL ONR" : "ATENDENTE DE BALCÃO",
        }
      : { nome: "—", detalhe: "Nenhuma entrada para os filtros atuais", rotulo: "SEM DADOS" };

    const topServico = agruparOrdenado(registrosFoco, (r) => r.tipoDetalhado)[0];
    const servico = topServico
      ? {
          nome: topServico.chave,
          detalhe: `${topServico.total.toLocaleString("pt-BR")} registros${sufixoHora} · ${formatarPct(topServico.total, volFoco)} ${escopo}`,
          rotulo: `${topServico.amostra.tipo === "CERTIDÃO" ? "CERTIDÃO" : "TÍTULO"} ${
            topServico.amostra.canal === "Digital ONR" ? "DIGITAL" : "PRESENCIAL"
          }`,
        }
      : { nome: "—", detalhe: "Nenhum serviço para os filtros atuais", rotulo: "SEM DADOS" };

    return { pico, usuario, servico };
  }, [
    filtroHorario,
    hasRealData,
    destaquesAtivos,
    volumeCanalExibido,
    totaisExibidos,
    filtroCanal,
    registrosFoco,
    registrosCanal,
  ]);

  const andamentosExibidos = useMemo(() => {
    if (!hasRealData) {
      if (!filtroHorario) return andamentosAtivos;
      const volCanal = volumeCanalExibido;
      const pesos = [0.42, 0.3, 0.18, 0.1];
      const maxVol = Math.max(1, Math.round(volCanal * pesos[0]));
      return andamentosAtivos.map((item, idx) => {
        const volNum = Math.max(1, Math.round(volCanal * (pesos[idx] || 0.1)));
        return {
          nome: item.nome,
          volume: volNum.toLocaleString("pt-BR"),
          pct: volCanal > 0 ? formatarPct(volNum, volCanal) : item.pct,
          barPct: idx === 0 ? "100%" : `${Math.min(100, Math.round((volNum / maxVol) * 100))}%`,
        };
      });
    }

    const volFoco = somarQuantidade(registrosFoco);
    const grupos = agruparOrdenado(registrosFoco, (r) => r.tipoDetalhado);
    const principais: Array<{ chave: string; total: number }> = grupos.slice(0, 4);
    const restante = grupos.slice(4).reduce((acc, g) => acc + g.total, 0);
    if (restante > 0) principais.push({ chave: "Outros serviços", total: restante });
    const maxVol = Math.max(1, ...principais.map((g) => g.total));

    return principais.map((g) => ({
      nome: g.chave,
      volume: g.total.toLocaleString("pt-BR"),
      pct: formatarPct(g.total, volFoco),
      barPct: `${Math.min(100, Math.max(2, Math.round((g.total / maxVol) * 100)))}%`,
    }));
  }, [hasRealData, filtroHorario, andamentosAtivos, volumeCanalExibido, registrosFoco]);

  const volumesExibidos = useMemo(() => {
    if (!hasRealData) {
      if (!filtroHorario) return volumesAtivos;
      const cert = Math.max(1, Math.round(volumeCanalExibido * 0.48));
      const tit = Math.max(1, volumeCanalExibido - cert);
      return { certidoes: cert.toLocaleString("pt-BR"), titulos: tit.toLocaleString("pt-BR") };
    }

    let certidoes = 0;
    let titulos = 0;
    registrosFoco.forEach((r) => {
      if (r.tipo === "CERTIDÃO") certidoes += r.quantidade;
      else titulos += r.quantidade;
    });
    return { certidoes: certidoes.toLocaleString("pt-BR"), titulos: titulos.toLocaleString("pt-BR") };
  }, [hasRealData, filtroHorario, volumesAtivos, volumeCanalExibido, registrosFoco]);

  // Curva real de volume por hora (8h às 17h); com dia selecionado mostra o perfil daquele dia
  const curvaVolume = useMemo(() => {
    if (!hasRealData) return null;
    const base = filtroHorario?.dia
      ? registrosCanal.filter((r) => r.diaKey === filtroHorario.dia)
      : registrosCanal;
    const cert = HORAS_HEATMAP.map(() => 0);
    const tit = HORAS_HEATMAP.map(() => 0);
    base.forEach((r) => {
      const i = HORAS_HEATMAP.indexOf(r.horaNum);
      if (i < 0) return;
      if (r.tipo === "CERTIDÃO") cert[i] += r.quantidade;
      else tit[i] += r.quantidade;
    });
    const max = Math.max(1, ...cert, ...tit);
    return { certidoes: montarCurva(cert, max), titulos: montarCurva(tit, max), max };
  }, [hasRealData, filtroHorario, registrosCanal]);

  const correspondeBusca = useCallback(
    (item: RegistroNormalizado) => {
      const query = buscaTabela.trim().toLowerCase();
      if (!query) return true;
      return (
        item.numero.toLowerCase().includes(query) ||
        item.colaborador.toLowerCase().includes(query) ||
        item.tipoDetalhado.toLowerCase().includes(query) ||
        item.canal.toLowerCase().includes(query)
      );
    },
    [buscaTabela]
  );

  // Tabela de serviços: filtra sobre todos os registros do recorte, ordena por coluna e pagina (Padrão FIORIX)
  const servicosFiltrados = useMemo(
    () => registrosFoco.filter(correspondeBusca),
    [registrosFoco, correspondeBusca]
  );

  const handleOrdenarColuna = useCallback(
    (coluna: ColunaOrdenacao) => {
      if (sortBy === coluna) {
        setSortOrder((prev) => (prev === "asc" ? "desc" : "asc"));
      } else {
        setSortBy(coluna);
        setSortOrder(coluna === "dataHora" ? "desc" : "asc");
      }
      setPaginaAtual(1);
    },
    [sortBy]
  );

  const servicosOrdenados = useMemo(() => {
    const fator = sortOrder === "asc" ? 1 : -1;
    const copia = [...servicosFiltrados];
    copia.sort((a, b) => {
      let cmp = 0;
      if (sortBy === "dataHora") {
        const chaveA = `${a.data || "0000-00-00"} ${a.hora || "00:00"}`;
        const chaveB = `${b.data || "0000-00-00"} ${b.hora || "00:00"}`;
        cmp = chaveA.localeCompare(chaveB);
      } else if (sortBy === "numero") {
        cmp = String(a.numero || "").localeCompare(String(b.numero || ""), "pt-BR", {
          numeric: true,
          sensitivity: "base",
        });
      } else if (sortBy === "colaborador") {
        cmp = a.colaborador.localeCompare(b.colaborador, "pt-BR", { sensitivity: "base" });
      } else if (sortBy === "canal") {
        cmp = a.canal.localeCompare(b.canal, "pt-BR", { sensitivity: "base" });
      } else if (sortBy === "tipoDetalhado") {
        cmp = a.tipoDetalhado.localeCompare(b.tipoDetalhado, "pt-BR", { sensitivity: "base" });
      }
      if (cmp !== 0) return cmp * fator;
      const desempateData = `${b.data || ""} ${b.hora || ""}`.localeCompare(`${a.data || ""} ${a.hora || ""}`);
      if (desempateData !== 0) return desempateData;
      return Number(a.id) - Number(b.id);
    });
    return copia;
  }, [servicosFiltrados, sortBy, sortOrder]);

  const totalServicosTabela = servicosOrdenados.length;
  const totalPaginasTabela = Math.max(1, Math.ceil(totalServicosTabela / itensPorPagina));
  const paginaSeguraTabela = Math.min(paginaAtual, totalPaginasTabela);
  const indiceInicioTabela = totalServicosTabela === 0 ? 0 : (paginaSeguraTabela - 1) * itensPorPagina + 1;
  const indiceFimTabela = Math.min(paginaSeguraTabela * itensPorPagina, totalServicosTabela);

  const servicosPaginados = useMemo(
    () =>
      servicosOrdenados.slice(
        (paginaSeguraTabela - 1) * itensPorPagina,
        paginaSeguraTabela * itensPorPagina
      ),
    [servicosOrdenados, paginaSeguraTabela, itensPorPagina]
  );

  // Paginação padronizada FIORIX (10 / 25 / 50 + navegação compacta igual à Espera)

  // ───────────────────────────────────────────────────────────────────────────
  // MÉTRICAS DINÂMICAS DOS 3 CARDS SUPERIORES E SUB-DESTAQUES POR ABA ATIVA
  // ───────────────────────────────────────────────────────────────────────────

  // 1) Base da aba Visão Geral: mix Certidões x Títulos no recorte atual
  const mixVisaoGeral = useMemo(() => {
    const base = registrosSegmentados.filter(correspondeHorario);
    let certidoes = 0;
    let titulos = 0;
    base.forEach((r) => {
      if (r.tipo === "CERTIDÃO") certidoes += r.quantidade;
      else titulos += r.quantidade;
    });
    if (!hasRealData && !filtroHorario) {
      return { certidoes: 3898, titulos: 2824 };
    }
    return { certidoes, titulos };
  }, [registrosSegmentados, correspondeHorario, hasRealData, filtroHorario]);

  // 2) Base da aba Produtividade: média por operador, operadores ativos e ritmo diário por canal
  const metricasProdutividadeCanais = useMemo(() => {
    const base = registrosPeriodo.filter(
      (r) =>
        (filtroTipo === "TODOS" || r.tipo === filtroTipo) &&
        (filtroColaborador === "TODOS" || r.colaborador === filtroColaborador) &&
        correspondeHorario(r)
    );

    const resumir = (lista: RegistroNormalizado[]) => {
      const ops = new Map<string, { total: number; dias: Set<string>; canal: "Digital ONR" | "Presencial" }>();
      const diasSet = new Set<string>();
      let volume = 0;

      lista.forEach((r) => {
        volume += r.quantidade;
        if (r.data) diasSet.add(r.data);
        let op = ops.get(r.colaborador);
        if (!op) {
          op = { total: 0, dias: new Set<string>(), canal: r.canal };
          ops.set(r.colaborador, op);
        }
        op.total += r.quantidade;
        if (r.data) op.dias.add(r.data);
      });

      const operadores = ops.size;
      const dias = diasSet.size;
      const mediaColab = operadores > 0 ? Math.round(volume / operadores) : 0;
      const mediaDia = dias > 0 ? Math.round(volume / dias) : 0;
      const ranking = Array.from(ops.entries())
        .map(([nome, v]) => ({
          nome,
          total: v.total,
          dias: v.dias.size,
          canal: v.canal,
        }))
        .sort((a, b) => b.total - a.total || a.nome.localeCompare(b.nome, "pt-BR"));

      return { volume, operadores, dias, mediaColab, mediaDia, ranking };
    };

    if (!hasRealData && !filtroHorario) {
      return {
        todos: {
          volume: 6722,
          operadores: 22,
          dias: 5,
          mediaColab: 306,
          mediaDia: 1344,
          ranking: [{ nome: "eProtocolo", total: 2890, dias: 5, canal: "Digital ONR" as const }],
          pctVolume: "100%",
          barCss: "100%",
        },
        digital: {
          volume: 4549,
          operadores: 4,
          dias: 5,
          mediaColab: 1137,
          mediaDia: 910,
          ranking: [{ nome: "eProtocolo", total: 2890, dias: 5, canal: "Digital ONR" as const }],
          pctVolume: "67,7%",
          barCss: "67.7%",
        },
        presencial: {
          volume: 2173,
          operadores: 18,
          dias: 5,
          mediaColab: 121,
          mediaDia: 435,
          ranking: [{ nome: "Mariana", total: 312, dias: 5, canal: "Presencial" as const }],
          pctVolume: "32,3%",
          barCss: "32.3%",
        },
      };
    }

    const todos = resumir(base);
    const digital = resumir(base.filter((r) => r.canal === "Digital ONR"));
    const presencial = resumir(base.filter((r) => r.canal === "Presencial"));
    const pctDigNum = todos.volume > 0 ? (digital.volume / todos.volume) * 100 : 0;
    const pctPresNum = todos.volume > 0 ? (presencial.volume / todos.volume) * 100 : 0;

    return {
      todos: { ...todos, pctVolume: "100%", barCss: todos.volume > 0 ? "100%" : "0%" },
      digital: {
        ...digital,
        pctVolume: formatarPct(digital.volume, todos.volume),
        barCss: `${pctDigNum.toFixed(1)}%`,
      },
      presencial: {
        ...presencial,
        pctVolume: formatarPct(presencial.volume, todos.volume),
        barCss: `${pctPresNum.toFixed(1)}%`,
      },
    };
  }, [registrosPeriodo, filtroTipo, filtroColaborador, correspondeHorario, hasRealData, filtroHorario]);

  // 3) Base da aba Serviços: protocolos únicos (descontando reentradas do mesmo pedido) e reativa à busca
  const metricasServicosCanais = useMemo(() => {
    const base = registrosSegmentados.filter(correspondeHorario).filter(correspondeBusca);

    const resumir = (lista: RegistroNormalizado[]) => {
      const protocolosSet = new Set<string>();
      const naturezasMap = new Map<string, number>();
      let movimentacoes = 0;
      let certidoes = 0;
      let titulos = 0;

      lista.forEach((r) => {
        const chavePedido = r.numero && r.numero !== "—" ? r.numero : `row_${r.id}`;
        protocolosSet.add(chavePedido);
        if (r.tipoDetalhado) {
          naturezasMap.set(r.tipoDetalhado, (naturezasMap.get(r.tipoDetalhado) || 0) + r.quantidade);
        }
        movimentacoes += r.quantidade;
        if (r.tipo === "CERTIDÃO") certidoes += r.quantidade;
        else titulos += r.quantidade;
      });

      const naturezasLista = Array.from(naturezasMap.entries())
        .map(([nome, qtd]) => ({ nome, qtd }))
        .sort((a, b) => b.qtd - a.qtd || a.nome.localeCompare(b.nome, "pt-BR"));

      return {
        protocolos: protocolosSet.size,
        movimentacoes,
        certidoes,
        titulos,
        naturezas: naturezasLista.length,
        naturezasLista,
      };
    };

    if (!hasRealData && !filtroHorario && !buscaTabela.trim()) {
      return {
        todos: {
          protocolos: 5980,
          movimentacoes: 6722,
          certidoes: 3898,
          titulos: 2824,
          naturezas: 12,
          naturezasLista: [] as Array<{ nome: string; qtd: number }>,
          pct: "100%",
          barCss: "100%",
        },
        digital: {
          protocolos: 3912,
          movimentacoes: 4549,
          certidoes: 2610,
          titulos: 1939,
          naturezas: 8,
          naturezasLista: [
            { nome: "Depósito de Certidões", qtd: 800 },
            { nome: "Saída de Certidão com Saldo a Receber", qtd: 711 },
            { nome: "Complemento de Depósito de Títulos", qtd: 377 },
            { nome: "Saída de Títulos com Saldo Zerado", qtd: 305 },
            { nome: "Depósito de Títulos", qtd: 275 },
            { nome: "Depósito de Reentrada de Títulos", qtd: 11 },
            { nome: "Saída de Título c Exigência com Saldo a Devolver", qtd: 2 },
            { nome: "Saída de Título Registrado com Saldo a Devolver", qtd: 1 },
          ],
          pct: "65,4%",
          barCss: "65.4%",
        },
        presencial: {
          protocolos: 2068,
          movimentacoes: 2173,
          certidoes: 1288,
          titulos: 885,
          naturezas: 11,
          naturezasLista: [
            { nome: "Depósito de Certidões", qtd: 415 },
            { nome: "Depósito de Títulos", qtd: 181 },
            { nome: "Saída de Títulos com Saldo Zerado", qtd: 133 },
            { nome: "Complemento de Depósito de Títulos", qtd: 101 },
            { nome: "Saída de Certidão com Saldo a Devolver", qtd: 56 },
            { nome: "Saída de Título c Exigência com Saldo a Devolver", qtd: 20 },
            { nome: "Saída de Título Registrado com Saldo a Devolver", qtd: 12 },
            { nome: "Saída de Título Registrado com Saldo a Receber", qtd: 7 },
            { nome: "Depósito de Reentrada de Títulos", qtd: 5 },
            { nome: "Complemento de Depósito de Certidões", qtd: 4 },
            { nome: "Saída de Certidões com Saldo Zerado", qtd: 1 },
          ],
          pct: "34,6%",
          barCss: "34.6%",
        },
      };
    }

    const todos = resumir(base);
    const digital = resumir(base.filter((r) => r.canal === "Digital ONR"));
    const presencial = resumir(base.filter((r) => r.canal === "Presencial"));
    const pctDigNum = todos.protocolos > 0 ? (digital.protocolos / todos.protocolos) * 100 : 0;
    const pctPresNum = todos.protocolos > 0 ? (presencial.protocolos / todos.protocolos) * 100 : 0;

    return {
      todos: { ...todos, pct: "100%", barCss: todos.protocolos > 0 ? "100%" : "0%" },
      digital: {
        ...digital,
        pct: formatarPct(digital.protocolos, todos.protocolos),
        barCss: `${pctDigNum.toFixed(1)}%`,
      },
      presencial: {
        ...presencial,
        pct: formatarPct(presencial.protocolos, todos.protocolos),
        barCss: `${pctPresNum.toFixed(1)}%`,
      },
    };
  }, [registrosSegmentados, correspondeHorario, correspondeBusca, hasRealData, filtroHorario, buscaTabela]);

  // Configuração visual dos 3 cards superiores de acordo com a aba ativa
  const heroCardsAba = useMemo(() => {
    if (activeTab === "produtividade") {
      const p = metricasProdutividadeCanais;
      return {
        orientacao: "Produtividade média por colaborador em cada canal · Clique em um card para filtrar a equipe",
        todos: {
          titulo: "PRODUTIVIDADE GERAL",
          valor: p.todos.mediaColab.toLocaleString("pt-BR"),
          sufixo: "serv./colab.",
          subtitulo: `${p.todos.operadores} colaboradores ativos · ${p.todos.mediaDia.toLocaleString("pt-BR")}/dia · ${p.todos.volume.toLocaleString("pt-BR")} entradas`,
          barCss: p.todos.barCss,
          ctaAtivo: `Exibindo toda a equipe (${p.todos.operadores})`,
          ctaInativo: `Ver toda a equipe (${p.todos.operadores})`,
          resumoSelect: `Todos os canais (${p.todos.mediaColab.toLocaleString("pt-BR")}/colab · ${p.todos.operadores} ativos)`,
        },
        digital: {
          titulo: "DIGITAL ONR · PRODUTIVIDADE",
          valor: p.digital.mediaColab.toLocaleString("pt-BR"),
          sufixo: "serv./caixa",
          subtitulo: `${p.digital.operadores} caixas digitais · ${p.digital.mediaDia.toLocaleString("pt-BR")}/dia · ${p.digital.volume.toLocaleString("pt-BR")} entradas (${p.digital.pctVolume})`,
          barCss: p.digital.barCss,
          ctaAtivo: `Exibindo equipe Digital ONR (${p.digital.operadores})`,
          ctaInativo: `Ver equipe Digital ONR (${p.digital.operadores})`,
          resumoSelect: `Digital ONR (${p.digital.mediaColab.toLocaleString("pt-BR")}/caixa · ${p.digital.operadores} ativos)`,
        },
        presencial: {
          titulo: "PRESENCIAL · PRODUTIVIDADE",
          valor: p.presencial.mediaColab.toLocaleString("pt-BR"),
          sufixo: "serv./atend.",
          subtitulo: `${p.presencial.operadores} atendentes de balcão · ${p.presencial.mediaDia.toLocaleString("pt-BR")}/dia · ${p.presencial.volume.toLocaleString("pt-BR")} entradas (${p.presencial.pctVolume})`,
          barCss: p.presencial.barCss,
          ctaAtivo: `Exibindo equipe Presencial (${p.presencial.operadores})`,
          ctaInativo: `Ver equipe Presencial (${p.presencial.operadores})`,
          resumoSelect: `Presencial (${p.presencial.mediaColab.toLocaleString("pt-BR")}/atend · ${p.presencial.operadores} ativos)`,
        },
      };
    }

    if (activeTab === "servicos") {
      const s = metricasServicosCanais;
      const termo = buscaTabela.trim();
      return {
        orientacao: "Protocolos únicos atendidos por canal (descontando reentradas) · Reage também à busca da tabela",
        todos: {
          titulo: "PROTOCOLOS ÚNICOS",
          valor: s.todos.protocolos.toLocaleString("pt-BR"),
          sufixo: "protocolos",
          subtitulo: termo
            ? `Busca "${termo}" · ${s.todos.movimentacoes.toLocaleString("pt-BR")} movimentações encontradas`
            : `${s.todos.movimentacoes.toLocaleString("pt-BR")} movimentações · ${s.todos.certidoes.toLocaleString("pt-BR")} certidões · ${s.todos.titulos.toLocaleString("pt-BR")} títulos`,
          barCss: s.todos.barCss,
          ctaAtivo: "Exibindo todos os protocolos",
          ctaInativo: "Ver todos os protocolos",
          resumoSelect: `Todos os canais (${s.todos.protocolos.toLocaleString("pt-BR")} protocolos)`,
        },
        digital: {
          titulo: "DIGITAL ONR · PROTOCOLOS",
          valor: s.digital.protocolos.toLocaleString("pt-BR"),
          sufixo: s.digital.pct,
          subtitulo: `${s.digital.movimentacoes.toLocaleString("pt-BR")} movimentações ONR · ${s.digital.naturezas} tipos de serviço`,
          tiposLista: s.digital.naturezasLista,
          barCss: s.digital.barCss,
          ctaAtivo: "Exibindo protocolos digitais",
          ctaInativo: "Ver protocolos digitais",
          resumoSelect: `Digital ONR (${s.digital.protocolos.toLocaleString("pt-BR")} protocolos)`,
        },
        presencial: {
          titulo: "PRESENCIAL · PROTOCOLOS",
          valor: s.presencial.protocolos.toLocaleString("pt-BR"),
          sufixo: s.presencial.pct,
          subtitulo: `${s.presencial.movimentacoes.toLocaleString("pt-BR")} movimentações no balcão · ${s.presencial.naturezas} tipos de serviço`,
          tiposLista: s.presencial.naturezasLista,
          barCss: s.presencial.barCss,
          ctaAtivo: "Exibindo protocolos presenciais",
          ctaInativo: "Ver protocolos presenciais",
          resumoSelect: `Presencial (${s.presencial.protocolos.toLocaleString("pt-BR")} protocolos)`,
        },
      };
    }

    const digPctNum = totaisExibidos.total > 0 ? (totaisExibidos.digital / totaisExibidos.total) * 100 : 0;
    const presPctNum = totaisExibidos.total > 0 ? (totaisExibidos.presencial / totaisExibidos.total) * 100 : 0;

    return {
      orientacao: "Selecione um card para consultar o fluxo de entradas por canal",
      todos: {
        titulo: "TOTAL DE ENTRADAS",
        valor: totaisExibidos.total.toLocaleString("pt-BR"),
        sufixo: null as string | null,
        subtitulo: filtroHorario
          ? `Entradas filtradas às ${filtroHorario.hora}h · Geral`
          : `${mixVisaoGeral.certidoes.toLocaleString("pt-BR")} certidões · ${mixVisaoGeral.titulos.toLocaleString("pt-BR")} títulos recebidos`,
        barCss: totaisExibidos.total > 0 ? "100%" : "0%",
        ctaAtivo: "Exibindo todos os serviços",
        ctaInativo: "Ver todos os serviços",
        resumoSelect: `Todos os canais (${totaisExibidos.total.toLocaleString("pt-BR")})`,
      },
      digital: {
        titulo: "DIGITAL ONR",
        valor: totaisExibidos.digital.toLocaleString("pt-BR"),
        sufixo: totaisExibidos.digitalPct,
        subtitulo: filtroHorario
          ? `Volume ONR filtrado às ${filtroHorario.hora}h`
          : "Clique para consultar entradas eletrônicas do ONR",
        barCss: `${digPctNum.toFixed(1)}%`,
        ctaAtivo: "Exibindo serviços digitais",
        ctaInativo: "Ver serviços digitais",
        resumoSelect: `Digital ONR (${totaisExibidos.digital.toLocaleString("pt-BR")})`,
      },
      presencial: {
        titulo: "PRESENCIAL",
        valor: totaisExibidos.presencial.toLocaleString("pt-BR"),
        sufixo: totaisExibidos.presencialPct,
        subtitulo: filtroHorario
          ? `Volume Balcão filtrado às ${filtroHorario.hora}h`
          : "Clique para consultar entradas presenciais do balcão",
        barCss: `${presPctNum.toFixed(1)}%`,
        ctaAtivo: "Exibindo serviços presenciais",
        ctaInativo: "Ver serviços presenciais",
        resumoSelect: `Presencial (${totaisExibidos.presencial.toLocaleString("pt-BR")})`,
      },
    };
  }, [
    activeTab,
    metricasProdutividadeCanais,
    metricasServicosCanais,
    buscaTabela,
    totaisExibidos,
    filtroHorario,
    mixVisaoGeral,
  ]);

  // Sub-faixa de 3 destaques contextualizada para cada aba
  const destaquesPorAba = useMemo(() => {
    if (activeTab === "produtividade") {
      const recorte = metricasProdutividadeCanais[filtroCanal];
      const lider = recorte.ranking[0];
      const top3Vol = recorte.ranking.slice(0, 3).reduce((acc, item) => acc + item.total, 0);
      const top3Pct = formatarPct(top3Vol, recorte.volume);
      const mediaLiderDia = lider && lider.dias > 0 ? Math.round(lider.total / lider.dias) : 0;

      return {
        card1: {
          label: "RITMO DIÁRIO DA EQUIPE",
          badge: recorte.dias > 0 ? `${recorte.dias} dia${recorte.dias > 1 ? "s" : ""} ativo${recorte.dias > 1 ? "s" : ""}` : "Sem datas",
          titulo: recorte.dias > 0 ? `${recorte.mediaDia.toLocaleString("pt-BR")} serviços / dia` : "Sem ritmo calculado",
          detalhe: `${recorte.volume.toLocaleString("pt-BR")} entradas distribuídas entre ${recorte.operadores} operador${recorte.operadores === 1 ? "" : "es"}`,
        },
        card2: {
          label: "LÍDER DE PRODUTIVIDADE",
          badge: lider ? (lider.canal === "Digital ONR" ? "1º · DIGITAL ONR" : "1º · BALCÃO") : "SEM DADOS",
          titulo: lider ? lider.nome : "—",
          detalhe: lider
            ? `${mediaLiderDia > 0 ? `${mediaLiderDia.toLocaleString("pt-BR")}/dia · ` : ""}${lider.total.toLocaleString("pt-BR")} serviços (${formatarPct(lider.total, recorte.volume)})`
            : "Nenhum operador encontrado para os filtros atuais",
        },
        card3: {
          label: "CONCENTRAÇÃO TOP 3",
          badge: `${recorte.operadores} OPERADORES`,
          titulo: recorte.volume > 0 ? `${top3Pct} do volume` : "0,0%",
          detalhe:
            recorte.volume > 0
              ? `${top3Vol.toLocaleString("pt-BR")} serviços concentrados nos 3 maiores operadores`
              : "Sem volume registrado no recorte",
        },
      };
    }

    if (activeTab === "servicos") {
      const recorte = metricasServicosCanais[filtroCanal];
      const reentradas = Math.max(0, recorte.movimentacoes - recorte.protocolos);
      const razao =
        recorte.protocolos > 0
          ? (recorte.movimentacoes / recorte.protocolos).toFixed(2).replace(".", ",")
          : "0,00";
      const topNatureza = agruparOrdenado(servicosFiltrados, (r) => r.tipoDetalhado)[0];

      return {
        card1: {
          label: "REENTRADAS DE PROTOCOLO",
          badge: `${razao} mov./pedido`,
          titulo:
            reentradas > 0
              ? `${reentradas.toLocaleString("pt-BR")} movimentações complementares`
              : "1 movimentação por protocolo",
          detalhe: `${recorte.protocolos.toLocaleString("pt-BR")} protocolos únicos em ${recorte.movimentacoes.toLocaleString("pt-BR")} registros`,
        },
        card2: {
          label: "MIX DOCUMENTAL",
          badge: "CERTIDÕES × TÍTULOS",
          titulo: `${formatarPct(recorte.certidoes, recorte.movimentacoes)} Certidões · ${formatarPct(recorte.titulos, recorte.movimentacoes)} Títulos`,
          detalhe: `${recorte.certidoes.toLocaleString("pt-BR")} certidões e ${recorte.titulos.toLocaleString("pt-BR")} títulos listados`,
        },
        card3: {
          label: "NATUREZA PREDOMINANTE",
          badge: `${recorte.naturezas} TIPOS ATIVOS`,
          titulo: topNatureza ? topNatureza.chave : "—",
          detalhe: topNatureza
            ? `${topNatureza.total.toLocaleString("pt-BR")} registros (${formatarPct(topNatureza.total, recorte.movimentacoes)} da listagem)`
            : "Nenhum serviço encontrado na busca atual",
        },
      };
    }

    return {
      card1: {
        label: "PICO DE ENTRADAS",
        badge: destaquesExibidos.pico.badge,
        titulo: destaquesExibidos.pico.titulo,
        detalhe: destaquesExibidos.pico.detalhe,
      },
      card2: {
        label: "USUÁRIO EM DESTAQUE",
        badge: destaquesExibidos.usuario.rotulo,
        titulo: destaquesExibidos.usuario.nome,
        detalhe: destaquesExibidos.usuario.detalhe,
      },
      card3: {
        label: "SERVIÇO EM DESTAQUE",
        badge: destaquesExibidos.servico.rotulo,
        titulo: destaquesExibidos.servico.nome,
        detalhe: destaquesExibidos.servico.detalhe,
      },
    };
  }, [
    activeTab,
    metricasProdutividadeCanais,
    metricasServicosCanais,
    filtroCanal,
    servicosFiltrados,
    destaquesExibidos,
  ]);

  // Exportar CSV (respeitando a ordenação ativa da tabela)
  const handleExportCSV = () => {
    if (servicosOrdenados.length === 0) {
      toast.warning("Nenhum serviço para exportar com os filtros atuais.");
      return;
    }
    downloadCsvFile(
      `servicos_recepcao_${filtroCanal}_${new Date().toISOString().split("T")[0]}`,
      ["Data/Hora", "Serviço", "Colaborador", "Canal", "Tipo/Detalhe"],
      servicosOrdenados.map((p) => [p.dataHora, p.numero, p.colaborador, p.canal, p.tipoDetalhado])
    );
    toast.success(`Exportados ${servicosOrdenados.length.toLocaleString("pt-BR")} serviços em formato CSV.`);
  };

  // Impressão Oficial da Listagem — delegada ao helper puro (Bloco 4C Parte 2)
  const handleImprimirListagem = (escopo: "pagina" | "todos") => {
    abrirImpressaoListagemProdutividade({
      escopo,
      registrosImprimir: escopo === "pagina" ? servicosPaginados : servicosOrdenados,
      totalServicosTabela,
      paginaSeguraTabela,
      totalPaginasTabela,
      itensPorPagina,
      filtroCanal,
      startDate,
      endDate,
      sortBy,
      sortOrder,
      resumoCanal: metricasServicosCanais[filtroCanal],
      filtroHorario,
      filtroTipo,
      filtroColaborador,
      buscaTabela,
    });
  };

  // Nunca exibir números ilustrativos como se fossem reais: sem dados reais, mostra carregamento ou estado vazio honesto
  if (!hasRealData) {
    return (
      <div className="min-h-screen bg-[#070A12] text-white relative overflow-hidden">
        <div className="relative mx-auto max-w-[1600px] px-4 py-6 lg:px-8 lg:py-8 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-1 pt-1 pb-2 border-b border-white/8">
            <div className="flex items-center gap-2 text-xs font-mono">
              <span className="text-slate-400 tracking-wider">GESTÃO DE PRAZOS</span>
              <span className="text-slate-600">/</span>
              <span className="text-cyan-400 font-extrabold tracking-wider">RECEPÇÃO</span>
              <h1 className="sr-only">Recepção</h1>
            </div>
            <button
              type="button"
              onClick={handleRefresh}
              disabled={isRefreshing || loading}
              className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl bg-[#0B1020] border border-white/15 hover:border-white/30 text-white text-xs font-semibold transition-all hover:bg-white/5 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-cyan-400 ${isRefreshing || loading ? "animate-spin" : ""}`} />
              <span>Atualizar</span>
            </button>
          </div>

          <div
            role={erroCarga ? "alert" : "status"}
            className={`rounded-2xl border p-8 text-center ${
              erroCarga ? "border-rose-500/30 bg-rose-500/10" : "border-white/10 bg-[#0B1020]/80"
            }`}
          >
            <p className="text-sm font-semibold text-white">
              {loading
                ? "Carregando os dados da Recepção…"
                : erroCarga ?? "Ainda não há dados de Recepção sincronizados."}
            </p>
            {!loading && (
              <p className="mt-2 text-xs text-slate-400">
                Os indicadores aparecem assim que a sincronização com o WEBRI trouxer registros. Use “Atualizar” para tentar de novo.
              </p>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#070A12] text-white selection:bg-cyan-500/30 relative overflow-hidden">
      {/* Background Glow Atmospheric Effect (Padrão Espera) */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="absolute -top-32 left-1/2 h-80 w-[52rem] -translate-x-1/2 rounded-full bg-gradient-to-r from-indigo-500/12 via-purple-500/10 to-cyan-500/8 blur-3xl" />
        <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/10 to-transparent" />
      </div>

      <div className="relative mx-auto max-w-[1600px] px-4 py-6 lg:px-8 lg:py-8 space-y-6">
        {/* ───────────────────────────────────────────────────────────── */}
        {/* CABEÇALHO COMPACTO EM LINHA ÚNICA (PADRÃO FIORIX)             */}
        {/* ───────────────────────────────────────────────────────────── */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-1 pt-1 pb-2 border-b border-white/8">
          <div className="flex items-center gap-2 text-xs font-mono">
            <span className="text-slate-400 tracking-wider">GESTÃO DE PRAZOS</span>
            <span className="text-slate-600">/</span>
            <span className="text-cyan-400 font-extrabold tracking-wider">RECEPÇÃO</span>
            <h1 className="sr-only">Recepção</h1>
          </div>

          <div className="flex items-center gap-3">
            {isFetchingPeriod && (
              <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-cyan-300/90">
                <RefreshCw className="w-3 h-3 animate-spin" />
                Atualizando período...
              </span>
            )}
            <button
              type="button"
              onClick={handleRefresh}
              disabled={isRefreshing}
              className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl bg-[#0B1020] border border-white/15 hover:border-white/30 text-white text-xs font-semibold shadow-lg shadow-black/40 transition-all hover:bg-white/5 active:scale-95 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-cyan-400 ${isRefreshing ? "animate-spin" : ""}`} />
              <span>Atualizar</span>
            </button>
          </div>
        </div>

        {/* ───────────────────────────────────────────────────────────── */}
        {/* MENU DE ABAS EM DESTAQUE MÁXIMO (ALTO RECONHECIMENTO VISUAL)  */}
        {/* ───────────────────────────────────────────────────────────── */}
        <div className="relative rounded-2xl border border-indigo-500/40 bg-[#0B1020]/95 backdrop-blur-2xl p-2.5 shadow-2xl shadow-indigo-950/40">
          <div className="flex items-center gap-2 overflow-x-auto scrollbar-none w-full p-0.5">
            {(
              [
                {
                  key: "visao_geral",
                  label: "Visão geral",
                  icon: Layers,
                },
                {
                  key: "produtividade",
                  label: "Produtividade",
                  icon: BarChart3,
                },
                {
                  key: "servicos",
                  label: "Serviços",
                  icon: FileText,
                },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => {
                    setActiveTab(tab.key);
                    toast.info(`Módulo ativado: ${tab.label}`);
                  }}
                  className={`group relative inline-flex items-center gap-2.5 px-4 py-2.5 rounded-xl text-xs font-bold transition-all duration-200 cursor-pointer whitespace-nowrap select-none border ${
                    isActive
                      ? "bg-gradient-to-r from-indigo-600 to-indigo-500 text-white shadow-lg shadow-indigo-600/40 border-indigo-400/80 ring-2 ring-indigo-400/30 scale-[1.02]"
                      : "bg-[#080D1A]/90 hover:bg-white/[0.08] text-slate-300 hover:text-white border-white/10 hover:border-indigo-400/40 hover:shadow-md"
                  }`}
                >
                  <div
                    className={`p-1 rounded-lg transition-colors ${
                      isActive
                        ? "bg-white/20 text-cyan-200"
                        : "bg-white/5 text-slate-400 group-hover:bg-white/10 group-hover:text-cyan-300"
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                  </div>

                  <span className="font-extrabold tracking-wide text-xs">{tab.label}</span>

                  {isActive && (
                    <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 animate-pulse ml-0.5" />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Texto de orientação dos cards de canal */}
        <div className="px-1 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="text-xs text-slate-200 font-medium flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-cyan-400 animate-ping" />
            <span>
              {heroCardsAba.orientacao} ·{" "}
              <strong className="text-cyan-300">Todos os cards abaixo interagem com o filtro selecionado</strong>
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#0E1528] border border-cyan-500/30 text-xs">
              <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400">Canal ativo:</span>
              <span className="font-bold text-cyan-300">{heroCardsAba[filtroCanal].resumoSelect}</span>
            </div>

            {filtroHorario && (
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-cyan-500/20 border border-cyan-400/50 text-cyan-300 text-xs font-semibold shadow-[0_0_12px_rgba(6,182,212,0.35)] animate-in fade-in">
                <Clock className="w-3.5 h-3.5 text-cyan-400" />
                <span>
                  Horário:{" "}
                  <strong>
                    {filtroHorario.dia ? `${DIAS_NOMES[filtroHorario.dia]} ` : ""}às {filtroHorario.hora}h
                  </strong>
                  {` (${volumeCanalExibido.toLocaleString("pt-BR")})`}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setFiltroHorario(null);
                    toast.info("Filtro de horário removido. Exibindo todos os horários.");
                  }}
                  className="p-0.5 rounded-full hover:bg-white/20 text-cyan-200 hover:text-white transition-colors cursor-pointer"
                  title="Remover filtro de horário"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>
        </div>

        {/* ───────────────────────────────────────────────────────────── */}
        {/* CARDS PRINCIPAIS CLICÁVEIS (DINÂMICOS CONFORME A ABA ATIVA)   */}
        {/* ───────────────────────────────────────────────────────────── */}
        <div className="relative z-30 grid grid-cols-1 md:grid-cols-3 gap-4">
          {/* CARD 1: TODOS OS CANAIS */}
          <div
            role="button"
            tabIndex={0}
            aria-pressed={filtroCanal === "todos"}
            onClick={() => handleSelecionarCanal("todos")}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                handleSelecionarCanal("todos");
              }
            }}
            className={`group relative flex flex-col justify-between rounded-[24px] border p-6 transition-all duration-300 cursor-pointer backdrop-blur-xl outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
              filtroCanal === "todos"
                ? "border-cyan-400/90 bg-[#0B1020] shadow-[0_0_28px_rgba(6,182,212,0.25)] ring-2 ring-cyan-400/60 scale-[1.01]"
                : "border-white/10 bg-[#0B1020]/80 hover:border-white/30 hover:bg-[#0B1020] hover:scale-[1.008]"
            }`}
          >
            <div className="flex items-center justify-between mb-4">
              <span className="text-xs font-black uppercase tracking-wider text-slate-300">
                {heroCardsAba.todos.titulo}
              </span>
              <div className="flex items-center gap-2">
                {filtroHorario && (
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-cyan-500/20 border border-cyan-400/50 text-cyan-300 font-bold">
                    ⏰ {filtroHorario.dia ? `${filtroHorario.dia} ` : ""}{filtroHorario.hora}h
                  </span>
                )}
                <div
                  className={`p-2 rounded-xl border transition-colors ${
                    filtroCanal === "todos"
                      ? "bg-cyan-500/20 border-cyan-400/50 text-cyan-300"
                      : "bg-white/[0.04] border-white/8 text-slate-300 group-hover:text-white"
                  }`}
                >
                  <Inbox className="w-4 h-4" />
                </div>
              </div>
            </div>

            <div className="space-y-1 mb-6">
              <div className="flex items-baseline gap-2">
                <span className="text-4xl font-black text-white font-mono tracking-tight">
                  {heroCardsAba.todos.valor}
                </span>
                {heroCardsAba.todos.sufixo && (
                  <span className="text-xs font-bold text-cyan-300 font-mono">
                    {heroCardsAba.todos.sufixo}
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-300">{heroCardsAba.todos.subtitulo}</p>
            </div>

            <div className="w-full bg-white/5 rounded-full h-1.5 mb-4 overflow-hidden">
              <div
                className="bg-indigo-500 h-1.5 rounded-full transition-all duration-300"
                style={{ width: heroCardsAba.todos.barCss }}
              />
            </div>

            <div
              className={`pt-2 border-t flex items-center justify-between text-xs font-bold transition-colors ${
                filtroCanal === "todos"
                  ? "border-cyan-400/30 text-cyan-300"
                  : "border-white/8 text-indigo-400 group-hover:text-indigo-300"
              }`}
            >
              <span>
                {filtroCanal === "todos" ? heroCardsAba.todos.ctaAtivo : heroCardsAba.todos.ctaInativo}
              </span>
              {filtroCanal === "todos" ? (
                <span className="flex items-center gap-1 text-[11px] font-mono px-2 py-0.5 rounded-md bg-cyan-500/20 border border-cyan-400/40 text-cyan-300">
                  <Check className="w-3.5 h-3.5" /> Ativo
                </span>
              ) : (
                <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1" />
              )}
            </div>
          </div>

          {/* CARD 2: DIGITAL ONR */}
          <div
            role="button"
            tabIndex={0}
            aria-pressed={filtroCanal === "digital"}
            onClick={() => handleSelecionarCanal("digital")}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                handleSelecionarCanal("digital");
              }
            }}
            className={`group relative hover:z-40 focus-visible:z-40 flex flex-col justify-between rounded-[24px] border p-6 transition-all duration-300 cursor-pointer backdrop-blur-xl outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 ${
              filtroCanal === "digital"
                ? "border-emerald-400/90 bg-[#0B1020] shadow-[0_0_28px_rgba(52,211,153,0.25)] ring-2 ring-emerald-400/60 scale-[1.01]"
                : "border-white/10 bg-[#0B1020]/80 hover:border-white/30 hover:bg-[#0B1020] hover:scale-[1.008]"
            }`}
          >
            <div className="flex items-center justify-between mb-4">
              <span className="text-xs font-black uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
                <span>{heroCardsAba.digital.titulo}</span>
                {activeTab === "servicos" && (
                  <Info className="w-3.5 h-3.5 text-emerald-400/70 group-hover:text-emerald-300 transition-colors" />
                )}
              </span>
              <div className="flex items-center gap-2">
                {filtroHorario && (
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/50 text-emerald-300 font-bold">
                    ⏰ {filtroHorario.dia ? `${filtroHorario.dia} ` : ""}{filtroHorario.hora}h
                  </span>
                )}
                <div
                  className={`p-2 rounded-xl border transition-colors ${
                    filtroCanal === "digital"
                      ? "bg-emerald-500/20 border-emerald-400/50 text-emerald-300"
                      : "bg-emerald-500/10 border-emerald-500/20 text-emerald-400"
                  }`}
                >
                  <Laptop className="w-4 h-4" />
                </div>
              </div>
            </div>

            <div className="space-y-1 mb-6">
              <div className="flex items-baseline gap-2">
                <span className="text-4xl font-black text-white font-mono tracking-tight">
                  {heroCardsAba.digital.valor}
                </span>
                {heroCardsAba.digital.sufixo && (
                  <span className="text-xs font-bold text-emerald-400 font-mono">
                    {heroCardsAba.digital.sufixo}
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-300">{heroCardsAba.digital.subtitulo}</p>
            </div>

            {activeTab === "servicos" &&
              "tiposLista" in heroCardsAba.digital &&
              Array.isArray(heroCardsAba.digital.tiposLista) &&
              heroCardsAba.digital.tiposLista.length > 0 && (
                <div
                  role="tooltip"
                  className="pointer-events-none invisible opacity-0 translate-y-1.5 group-hover:visible group-hover:opacity-100 group-hover:translate-y-0 group-focus-visible:visible group-focus-visible:opacity-100 group-focus-visible:translate-y-0 transition-all duration-200 absolute left-0 right-0 top-full mt-2.5 z-50 rounded-2xl border border-emerald-400/40 bg-[#080D1C]/98 backdrop-blur-2xl p-4 shadow-[0_24px_60px_rgba(0,0,0,0.85)]"
                >
                  <div className="flex items-center justify-between gap-2 pb-2 mb-2 border-b border-emerald-500/20">
                    <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-emerald-300">
                      {heroCardsAba.digital.tiposLista.length} Tipos de Serviço · Digital ONR
                    </span>
                    <span className="text-[10px] font-mono text-slate-400">Movimentações</span>
                  </div>
                  <ul className="space-y-1">
                    {heroCardsAba.digital.tiposLista.map((t, idx) => (
                      <li
                        key={t.nome}
                        className="flex items-center justify-between gap-3 text-[11px] py-0.5 border-b border-white/[0.04] last:border-0"
                      >
                        <span className="text-slate-200 truncate">
                          <span className="text-emerald-400/80 font-mono mr-1.5">{idx + 1}.</span>
                          {t.nome}
                        </span>
                        <span className="font-mono font-bold text-emerald-300 shrink-0">
                          {t.qtd.toLocaleString("pt-BR")}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

            <div className="w-full bg-white/5 rounded-full h-1.5 mb-4 overflow-hidden">
              <div
                className="bg-emerald-500 h-1.5 rounded-full transition-all duration-300"
                style={{ width: heroCardsAba.digital.barCss }}
              />
            </div>

            <div
              className={`pt-2 border-t flex items-center justify-between text-xs font-bold transition-colors ${
                filtroCanal === "digital"
                  ? "border-emerald-400/30 text-emerald-300"
                  : "border-white/8 text-emerald-400 group-hover:text-emerald-300"
              }`}
            >
              <span>
                {filtroCanal === "digital" ? heroCardsAba.digital.ctaAtivo : heroCardsAba.digital.ctaInativo}
              </span>
              {filtroCanal === "digital" ? (
                <span className="flex items-center gap-1 text-[11px] font-mono px-2 py-0.5 rounded-md bg-emerald-500/20 border border-emerald-400/40 text-emerald-300">
                  <Check className="w-3.5 h-3.5" /> Ativo
                </span>
              ) : (
                <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1" />
              )}
            </div>
          </div>

          {/* CARD 3: PRESENCIAL */}
          <div
            role="button"
            tabIndex={0}
            aria-pressed={filtroCanal === "presencial"}
            onClick={() => handleSelecionarCanal("presencial")}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                handleSelecionarCanal("presencial");
              }
            }}
            className={`group relative hover:z-40 focus-visible:z-40 flex flex-col justify-between rounded-[24px] border p-6 transition-all duration-300 cursor-pointer backdrop-blur-xl outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
              filtroCanal === "presencial"
                ? "border-sky-400/90 bg-[#0B1020] shadow-[0_0_28px_rgba(56,189,248,0.25)] ring-2 ring-sky-400/60 scale-[1.01]"
                : "border-white/10 bg-[#0B1020]/80 hover:border-white/30 hover:bg-[#0B1020] hover:scale-[1.008]"
            }`}
          >
            <div className="flex items-center justify-between mb-4">
              <span className="text-xs font-black uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
                <span>{heroCardsAba.presencial.titulo}</span>
                {activeTab === "servicos" && (
                  <Info className="w-3.5 h-3.5 text-sky-400/70 group-hover:text-sky-300 transition-colors" />
                )}
              </span>
              <div className="flex items-center gap-2">
                {filtroHorario && (
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-sky-500/20 border border-sky-400/50 text-sky-300 font-bold">
                    ⏰ {filtroHorario.dia ? `${filtroHorario.dia} ` : ""}{filtroHorario.hora}h
                  </span>
                )}
                <div
                  className={`p-2 rounded-xl border transition-colors ${
                    filtroCanal === "presencial"
                      ? "bg-sky-500/20 border-sky-400/50 text-sky-300"
                      : "bg-sky-500/10 border-sky-500/20 text-sky-400"
                  }`}
                >
                  <Users className="w-4 h-4" />
                </div>
              </div>
            </div>

            <div className="space-y-1 mb-6">
              <div className="flex items-baseline gap-2">
                <span className="text-4xl font-black text-white font-mono tracking-tight">
                  {heroCardsAba.presencial.valor}
                </span>
                {heroCardsAba.presencial.sufixo && (
                  <span className="text-xs font-bold text-sky-400 font-mono">
                    {heroCardsAba.presencial.sufixo}
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-300">{heroCardsAba.presencial.subtitulo}</p>
            </div>

            {activeTab === "servicos" &&
              "tiposLista" in heroCardsAba.presencial &&
              Array.isArray(heroCardsAba.presencial.tiposLista) &&
              heroCardsAba.presencial.tiposLista.length > 0 && (
                <div
                  role="tooltip"
                  className="pointer-events-none invisible opacity-0 translate-y-1.5 group-hover:visible group-hover:opacity-100 group-hover:translate-y-0 group-focus-visible:visible group-focus-visible:opacity-100 group-focus-visible:translate-y-0 transition-all duration-200 absolute left-0 right-0 top-full mt-2.5 z-50 rounded-2xl border border-sky-400/40 bg-[#080D1C]/98 backdrop-blur-2xl p-4 shadow-[0_24px_60px_rgba(0,0,0,0.85)]"
                >
                  <div className="flex items-center justify-between gap-2 pb-2 mb-2 border-b border-sky-500/20">
                    <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-sky-300">
                      {heroCardsAba.presencial.tiposLista.length} Tipos de Serviço · Presencial
                    </span>
                    <span className="text-[10px] font-mono text-slate-400">Movimentações</span>
                  </div>
                  <ul className="space-y-1">
                    {heroCardsAba.presencial.tiposLista.map((t, idx) => (
                      <li
                        key={t.nome}
                        className="flex items-center justify-between gap-3 text-[11px] py-0.5 border-b border-white/[0.04] last:border-0"
                      >
                        <span className="text-slate-200 truncate">
                          <span className="text-sky-400/80 font-mono mr-1.5">{idx + 1}.</span>
                          {t.nome}
                        </span>
                        <span className="font-mono font-bold text-sky-300 shrink-0">
                          {t.qtd.toLocaleString("pt-BR")}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

            <div className="w-full bg-white/5 rounded-full h-1.5 mb-4 overflow-hidden">
              <div
                className="bg-sky-500 h-1.5 rounded-full transition-all duration-300"
                style={{ width: heroCardsAba.presencial.barCss }}
              />
            </div>

            <div
              className={`pt-2 border-t flex items-center justify-between text-xs font-bold transition-colors ${
                filtroCanal === "presencial"
                  ? "border-sky-400/30 text-sky-300"
                  : "border-white/8 text-sky-400 group-hover:text-sky-300"
              }`}
            >
              <span>
                {filtroCanal === "presencial"
                  ? heroCardsAba.presencial.ctaAtivo
                  : heroCardsAba.presencial.ctaInativo}
              </span>
              {filtroCanal === "presencial" ? (
                <span className="flex items-center gap-1 text-[11px] font-mono px-2 py-0.5 rounded-md bg-sky-500/20 border border-sky-400/40 text-sky-300">
                  <Check className="w-3.5 h-3.5" /> Ativo
                </span>
              ) : (
                <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1" />
              )}
            </div>
          </div>
        </div>

        <ProdutividadeFiltrosDestaques
          activeTab={activeTab}
          startDate={startDate}
          endDate={endDate}
          filtroCanal={filtroCanal}
          filtroTipo={filtroTipo}
          filtroColaborador={filtroColaborador}
          isMaisFiltrosOpen={isMaisFiltrosOpen}
          resumosSelectCanal={{
            todos: heroCardsAba.todos.resumoSelect,
            digital: heroCardsAba.digital.resumoSelect,
            presencial: heroCardsAba.presencial.resumoSelect,
          }}
          colaboradoresDisponiveis={colaboradoresDisponiveis}
          destaquesPorAba={destaquesPorAba}
          onChangeStartDate={(value) => {
            setStartDate(value);
            if (filtroHorario) setFiltroHorario(null);
          }}
          onChangeEndDate={(value) => {
            setEndDate(value);
            if (filtroHorario) setFiltroHorario(null);
          }}
          onSelecionarCanal={handleSelecionarCanal}
          onToggleMaisFiltros={() => setIsMaisFiltrosOpen(!isMaisFiltrosOpen)}
          onChangeFiltroTipo={setFiltroTipo}
          onChangeFiltroColaborador={setFiltroColaborador}
          onLimparFiltros={handleLimparFiltros}
        />

        {/* LOADING PLACEHOLDER */}
        {loading && <FiorixSkeleton />}

        {/* ───────────────────────────────────────────────────────────── */}
        {/* SEÇÕES ANALÍTICAS DA VISÃO GERAL (FLUXO DE ENTRADAS)          */}
        {/* ───────────────────────────────────────────────────────────── */}
        {!loading && activeTab === "visao_geral" && (
          <ProdutividadeVisaoGeralSection
            filtroCanal={filtroCanal}
            filtroHorario={filtroHorario}
            volumeCanalExibido={volumeCanalExibido}
            picoBadge={destaquesExibidos.pico.badge}
            matrizHeatmapAtiva={matrizHeatmapAtiva}
            hasRealData={hasRealData}
            startDate={startDate}
            endDate={endDate}
            isTruncated={isTruncated}
            entradasForaDoMapa={entradasForaDoMapa}
            andamentosExibidos={andamentosExibidos}
            totaisExibidos={totaisExibidos}
            curvaVolume={curvaVolume}
            volumesExibidos={volumesExibidos}
            onClearFiltroHorario={() => setFiltroHorario(null)}
            onToggleColunaHora={handleToggleColunaHora}
            onToggleHorario={handleToggleHorario}
          />
        )}

        {/* ───────────────────────────────────────────────────────────── */}
        {/* ABA PRODUTIVIDADE: INDICADORES, RANKING E PERFIL DA EQUIPE    */}
        {/* ───────────────────────────────────────────────────────────── */}
        {!loading && activeTab === "produtividade" && (
          <ProdutividadeEquipePanel
            registros={registrosProdutividade}
            filtroCanal={filtroCanal}
            filtroHorario={filtroHorario}
            filtroTipo={filtroTipo}
            colaboradorSelecionado={filtroColaborador}
            onSelecionarColaborador={handleSelecionarColaborador}
            isIlustrativo={!hasRealData}
          />
        )}

        {/* ───────────────────────────────────────────────────────────── */}
        {/* CARD PADRÃO FIORIX (1:1 ESPERA): LISTAGEM DE SERVIÇOS         */}
        {/* ───────────────────────────────────────────────────────────── */}
        {!loading && (activeTab === "visao_geral" || activeTab === "servicos") && (
          <ProdutividadeServicosSection
            filtroCanal={filtroCanal}
            filtroHorario={filtroHorario}
            protocolosNoCanal={metricasServicosCanais[filtroCanal].protocolos}
            servicosFiltradosCount={servicosFiltrados.length}
            servicosPaginados={servicosPaginados}
            totalServicosTabela={totalServicosTabela}
            paginaSeguraTabela={paginaSeguraTabela}
            totalPaginasTabela={totalPaginasTabela}
            indiceInicioTabela={indiceInicioTabela}
            indiceFimTabela={indiceFimTabela}
            itensPorPagina={itensPorPagina}
            buscaTabela={buscaTabela}
            filtroTipo={filtroTipo}
            filtroColaborador={filtroColaborador}
            colaboradoresDisponiveis={colaboradoresDisponiveis}
            sortBy={sortBy}
            sortOrder={sortOrder}
            onChangeBuscaTabela={setBuscaTabela}
            onChangeFiltroTipo={setFiltroTipo}
            onChangeFiltroColaborador={setFiltroColaborador}
            onChangeSort={(col, ord) => {
              setSortBy(col);
              setSortOrder(ord);
            }}
            onOrdenarColuna={handleOrdenarColuna}
            onChangeItensPorPagina={setItensPorPagina}
            onChangePagina={setPaginaAtual}
            onLimparFiltros={handleLimparFiltros}
            onExportCsv={handleExportCSV}
            onImprimirListagem={handleImprimirListagem}
          />
        )}

        {/* Rodapé Informativo */}
        <div className="text-center pt-4 pb-8 text-[11px] text-slate-400">
          Painel de Recepção do 7º RI de São Paulo · Gestão de fluxos por canal com filtros inteligentes e sincronização contínua
        </div>
      </div>
    </div>
  );
}
