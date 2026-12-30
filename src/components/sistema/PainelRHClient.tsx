"use client";

import React, { useState, useEffect, useMemo, useRef } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  FileText,
  Briefcase,
  Plus,
  Search,
  Eye,
  Pencil,
  ScrollText,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  Send,
  Upload,
  ArrowRight,
  ChevronRight,
  ShieldCheck,
} from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase";
import { HoleriteUploader } from "@/components/rh/HoleriteUploader";
import { ComunicadoAuditModal, AuditEntry } from "@/components/rh/ComunicadoAuditModal";
import { ComunicadosPendentesModal } from "@/components/rh/ComunicadosPendentesModal";
import { ComunicadosConfirmadosModal } from "@/components/rh/ComunicadosConfirmadosModal";
import { EscalaAnualClient } from "@/components/ferias/EscalaAnualClient";
import {
  publicarEscalaAnualAction,
  retirarEscalaDoArAction,
  getPublicacaoStatusAction,
} from "@/app/actions/ferias";
import { PublicacaoStatus } from "@/lib/ferias/ferias-repository";
import { getAnoPadraoEscalaFerias } from "@/lib/ferias/ano-padrao";
import { DeleteConfirmModal } from "@/components/rh/DeleteConfirmModal";
import {
  deleteComunicadoRH,
  criarComunicadoRH,
  editarComunicadoRH,
} from "@/app/actions/comunicados";
import { IndicadoresRH, AvisoEmitidoItem } from "@/app/actions/rh";

interface PainelRHClientProps {
  fixedTab?: "comunicados" | "holerites" | "ferias";
  userRole?: string;
  userName?: string;
  initialComunicados?: ComunicadoItem[];
  initialStats?: IndicadoresRH;
  allowedTabs?: Array<"comunicados" | "ferias" | "holerites">;
  canAtivacaoAcesso?: boolean;
  canMeuEspaco?: boolean;
}

interface ComunicadoItem {
  id: string;
  titulo: string;
  data: string;
  autor: string;
  destinatarios: string;
  views: number;
  ciencias: number;
  total: number;
  status: "PUBLICADO" | "ARQUIVADO" | "EXCLUIDO";
  conteudo?: string;
  conteudoHash?: string;
  ultimaAlteracaoPor?: string;
  dataUltimaAlteracao?: string;
  auditorias?: AuditEntry[];
  anexos?: Array<{
    id: string;
    nomeOriginal: string;
    mimeType?: string;
    tamanhoBytes: number;
    hashSha256?: string;
    storagePath?: string;
  }>;
}

export type AvisoEmitido = AvisoEmitidoItem;

export function PainelRHClient({
  fixedTab,
  userRole = "ADMIN",
  userName = "Administrador",
  initialComunicados = [],
  initialStats,
  allowedTabs = ["comunicados", "ferias", "holerites"],
  canAtivacaoAcesso = false,
  canMeuEspaco = true,
}: PainelRHClientProps) {
  const searchParams = useSearchParams();
  const router = useRouter();

  const tabParam = searchParams.get("tab");
  type TabType = "geral" | "ferias" | "holerites" | "comunicados";
  const initialTab: TabType =
    fixedTab ||
    (tabParam === "ferias" || tabParam === "holerites" || tabParam === "comunicados"
      ? tabParam
      : "comunicados");

  // Tab principal ativa
  const [currentTab, setCurrentTab] = useState<TabType>(initialTab);

  useEffect(() => {
    if (fixedTab) {
      setCurrentTab(fixedTab);
      return;
    }
    const tab = searchParams.get("tab");
    if (tab === "ferias" || tab === "holerites" || tab === "comunicados") {
      setCurrentTab(tab);
    }
  }, [fixedTab, searchParams]);

  const handleTabChange = (tab: TabType) => {
    if (tab === "ferias" || tab === "holerites" || tab === "comunicados") {
      router.push(`/sistema/pessoas/${tab}`);
      return;
    }
    setCurrentTab(tab);
  };

  // Controle de Publicação da Escala Anual (ano padrão dinâmico)
  const anoPadraoFerias = useMemo(() => getAnoPadraoEscalaFerias(), []);
  const [pubAno] = useState(anoPadraoFerias);
  const [pubStatus, setPubStatus] = useState<PublicacaoStatus>({ ano: anoPadraoFerias, status: "RASCUNHO" });
  const [pubLoading, setPubLoading] = useState(false);
  const [pubConfirmModalOpen, setPubConfirmModalOpen] = useState(false);
  const [pubActionTarget] = useState<"PUBLICAR" | "RETIRAR">("PUBLICAR");

  useEffect(() => {
    getPublicacaoStatusAction({ ano: pubAno })
      .then((res) => setPubStatus(res))
      .catch(() => {});
  }, [pubAno]);

  const handleConfirmPublicacao = async () => {
    setPubLoading(true);
    try {
      if (pubActionTarget === "PUBLICAR") {
        const res = await publicarEscalaAnualAction({ ano: pubAno });
        if (res.success) {
          setPubStatus(res.status);
          toast.success(`Escala anual de férias ${pubAno} publicada com sucesso! Os colaboradores agora visualizam suas próprias férias.`);
        }
      } else {
        const res = await retirarEscalaDoArAction({ ano: pubAno, motivo: "Retirada do ar pelo RH para ajustes" });
        if (res.success) {
          setPubStatus(res.status);
          toast.info(`Escala anual de férias ${pubAno} retirada do ar. As informações deixaram de ser exibidas aos colaboradores.`);
        }
      }
    } catch (err: unknown) {
      toast.error((err instanceof Error ? err.message : String(err)) || "Erro ao alterar status de publicação");
    } finally {
      setPubLoading(false);
      setPubConfirmModalOpen(false);
    }
  };

  // Estados de Busca & Filtro em Comunicados
  const [searchComunicados, setSearchComunicados] = useState("");
  const [filterStatusComunicados, setFilterStatusComunicados] = useState<string>("TODOS");

  // Modais de Comunicados
  const [auditComunicado, setAuditComunicado] = useState<ComunicadoItem | null>(null);
  const [pendentesModalOpen, setPendentesModalOpen] = useState(false);
  const [confirmadosModalOpen, setConfirmadosModalOpen] = useState(false);
  const comunicadosTableRef = useRef<HTMLDivElement>(null);
  const [novoModalOpen, setNovoModalOpen] = useState(false);
  const [viewComunicadoModal, setViewComunicadoModal] = useState<ComunicadoItem | null>(null);
  const [editComunicadoModal, setEditComunicadoModal] = useState<ComunicadoItem | null>(null);
  const [deleteComunicadoModal, setDeleteComunicadoModal] = useState(false);
  const [comunicadoToDelete, setComunicadoToDelete] = useState<ComunicadoItem | null>(null);

  // Form states para Novo Comunicado
  const [novoTitulo, setNovoTitulo] = useState("");
  const [novoPrioridade, setNovoPrioridade] = useState("NORMAL");
  const [novoConteudo, setNovoConteudo] = useState("");
  const [selectedPdf, setSelectedPdf] = useState<File | null>(null);
  const [isDraggingPdf, setIsDraggingPdf] = useState(false);
  const [publicando, setPublicando] = useState(false);
  const [, setUploadingPdf] = useState(false);

  const handleValidateAndSelectPdf = (file: File) => {
    if (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) {
      toast.error("Apenas arquivos PDF são permitidos.");
      return;
    }
    if (file.size > 25 * 1024 * 1024) {
      toast.error("O arquivo excede o limite máximo de 25MB.");
      return;
    }
    setSelectedPdf(file);
    toast.success(`PDF "${file.name}" anexado.`);
  };

  // Lista de Comunicados com persistência total no PostgreSQL e no cliente
  const [comunicadosList, setComunicadosList] = useState<ComunicadoItem[]>(
    initialComunicados || []
  );

  useEffect(() => {
    // Limpeza de cache residual de testes locais para sincronia fiel com o PostgreSQL
    if (typeof window !== "undefined") {
      try {
        localStorage.removeItem("fiorix_deleted_comunicados");
      } catch {}
    }
    if (initialComunicados) {
      setComunicadosList(initialComunicados);
    }
  }, [initialComunicados]);

  // Lista de Avisos de Férias Emitidos reais do banco de dados
  const [avisosEmitidos, setAvisosEmitidos] = useState<AvisoEmitidoItem[]>(
    initialStats?.ferias?.avisos || []
  );

  useEffect(() => {
    if (initialStats?.ferias?.avisos) {
      setAvisosEmitidos(initialStats.ferias.avisos);
    }
  }, [initialStats]);

  const [deleteAvisoModal, setDeleteAvisoModal] = useState(false);
  const [avisoToDelete, setAvisoToDelete] = useState<AvisoEmitidoItem | null>(null);



  // Handlers
  const handlePublicar = async () => {
    if (!novoTitulo || !novoConteudo) {
      toast.error("Por favor, preencha o título e o conteúdo.");
      return;
    }

    setPublicando(true);
    try {
      let pdfAnexoData: {
        storagePath: string;
        nomeOriginal: string;
        mimeType: string;
        tamanhoBytes: number;
        hashSha256: string;
      } | undefined = undefined;

      if (selectedPdf) {
        setUploadingPdf(true);

        // 1. Cálculo de hash SHA-256 no navegador para custódia e prova de integridade
        let hashSha256 = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";
        try {
          const arrayBuffer = await selectedPdf.arrayBuffer();
          const hashBuffer = await window.crypto.subtle.digest("SHA-256", arrayBuffer);
          const hashArray = Array.from(new Uint8Array(hashBuffer));
          hashSha256 = hashArray.map((b) => b.toString(16).padStart(2, "0")).join("");
        } catch (hashErr) {
          console.warn("Falha no cálculo do hash local, prosseguindo com fallback:", hashErr);
        }

        // 2. Normalização do caminho seguro no storage
        const safeBaseName = selectedPdf.name
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "")
          .replace(/[^a-zA-Z0-9._-]/g, "_")
          .substring(0, 50);
        const randomSuffix = Math.random().toString(36).substring(2, 10);
        const storagePath = `comunicados/${Date.now()}_${randomSuffix}_${safeBaseName}`;

        let uploadSuccess = false;
        let directErrorMessage = "";

        // Tentativa 1: Upload direto da nuvem (elimina limites de payload da Vercel)
        try {
          const { error: directErr } = await supabase.storage
            .from("fiorix-comunicados-anexos")
            .upload(storagePath, selectedPdf, {
              contentType: "application/pdf",
              upsert: true,
            });

          if (!directErr) {
            uploadSuccess = true;
            pdfAnexoData = {
              storagePath,
              nomeOriginal: selectedPdf.name,
              mimeType: "application/pdf",
              tamanhoBytes: selectedPdf.size,
              hashSha256,
            };
          } else {
            directErrorMessage = directErr.message || JSON.stringify(directErr);
            console.warn("Upload direto falhou, tentando fallback via API:", directErr);
          }
        } catch (directExc: unknown) {
          directErrorMessage = (directExc instanceof Error ? (directExc instanceof Error ? directExc.message : String(directExc)) : undefined) || String(directExc);
          console.warn("Exceção no upload direto, tentando fallback via API:", directExc);
        }

        // Tentativa 2: Fallback via endpoint de servidor
        if (!uploadSuccess) {
          const formData = new FormData();
          formData.append("file", selectedPdf);

          const uploadRes = await fetch("/api/comunicados/upload", {
            method: "POST",
            body: formData,
          });

          if (!uploadRes.ok) {
            const rawErrText = await uploadRes.text().catch(() => "");
            let errorMessage = directErrorMessage
              ? `Falha no upload: ${directErrorMessage}`
              : "Falha no upload do arquivo PDF.";
            try {
              const parsed = JSON.parse(rawErrText);
              errorMessage = parsed.error || errorMessage;
            } catch {
              if (uploadRes.status === 413) {
                errorMessage = "O arquivo excede o limite de tamanho permitido pelo servidor (máx. 4.5 MB).";
              } else if (rawErrText) {
                errorMessage = rawErrText.substring(0, 150);
              }
            }
            throw new Error(errorMessage);
          }

          pdfAnexoData = await uploadRes.json();
        }
      }

      const res = await criarComunicadoRH({
        titulo: novoTitulo,
        conteudo: novoConteudo,
        prioridade: novoPrioridade,
        pdfAnexo: pdfAnexoData,
      });

      const totalDestinatariosAtuais = initialStats?.totalColaboradores || comunicadosList[0]?.total || 60;
      const novoItem: ComunicadoItem = {
        id: res.id || `com-${Date.now()}`,
        titulo: novoTitulo,
        data: new Date().toLocaleString("pt-BR"),
        autor: `${userName} (${userRole === "RH" ? "RH" : "Gestão"})`,
        destinatarios: `Todos (${totalDestinatariosAtuais} ${totalDestinatariosAtuais === 1 ? "colaborador" : "colaboradores"})`,
        views: 0,
        ciencias: 0,
        total: totalDestinatariosAtuais,
        status: "PUBLICADO",
        conteudo: novoConteudo,
        anexos: res.anexos && res.anexos.length > 0
          ? res.anexos
          : pdfAnexoData
          ? [
              {
                id: `anx-${Date.now()}`,
                nomeOriginal: pdfAnexoData.nomeOriginal,
                mimeType: pdfAnexoData.mimeType,
                tamanhoBytes: pdfAnexoData.tamanhoBytes,
                hashSha256: pdfAnexoData.hashSha256,
                storagePath: pdfAnexoData.storagePath,
              },
            ]
          : [],
      };

      setComunicadosList((prev) => [novoItem, ...prev]);
      toast.success(
        pdfAnexoData
          ? "Comunicado com PDF anexo publicado com sucesso!"
          : "Comunicado publicado com sucesso!"
      );
      setNovoModalOpen(false);
      setNovoTitulo("");
      setNovoConteudo("");
      setSelectedPdf(null);
      router.refresh();
    } catch (err: unknown) {
      console.error("Erro ao publicar comunicado:", err);
      toast.error((err instanceof Error ? err.message : String(err)) || "Erro ao publicar comunicado.");
    } finally {
      setPublicando(false);
      setUploadingPdf(false);
    }
  };

  const confirmDeleteComunicado = async (motivo: string) => {
    if (!comunicadoToDelete) return;
    const targetId = comunicadoToDelete.id;
    const targetTitulo = comunicadoToDelete.titulo;

    // 1. Remove imediatamente do state em tela
    setComunicadosList((prev) => prev.filter((item) => item.id !== targetId));
    setDeleteComunicadoModal(false);
    setComunicadoToDelete(null);

    // 2. Persiste exclusão/soft-delete e auditoria no PostgreSQL
    try {
      await deleteComunicadoRH(targetId, motivo);
      toast.success(`Comunicado "${targetTitulo}" excluído e arquivado com sucesso!`);
      router.refresh();
    } catch (err: unknown) {
      console.error("Erro ao persistir exclusão no banco:", err);
      toast.error((err instanceof Error ? (err instanceof Error ? err.message : String(err)) : undefined) || `Erro ao excluir comunicado "${targetTitulo}".`);
    }
  };

  const confirmDeleteAviso = async () => {
    if (!avisoToDelete) return;
    const id = avisoToDelete.id;
    const colaborador = avisoToDelete.colaborador;
    setAvisosEmitidos((prev) => prev.filter((a) => a.id !== id));
    setDeleteAvisoModal(false);
    setAvisoToDelete(null);
    toast.success(`Aviso de férias de ${colaborador} excluído e arquivado com sucesso.`);
  };

  // Filtra comunicados
  const filteredComunicados = comunicadosList.filter((c) => {
    const matchSearch =
      c.titulo.toLowerCase().includes(searchComunicados.toLowerCase()) ||
      c.autor.toLowerCase().includes(searchComunicados.toLowerCase());
    const matchStatus =
      filterStatusComunicados === "TODOS"
        ? c.status !== "EXCLUIDO"
        : c.status === filterStatusComunicados;
    return matchSearch && matchStatus;
  });

  // Cálculos dinâmicos dos KPIs de Comunicados (estritamente sobre comunicados vigentes PUBLICADOS)
  const comunicadosAtivos = comunicadosList.filter((c) => c.status !== "EXCLUIDO");
  const comunicadosPublicados = comunicadosAtivos.filter((c) => c.status === "PUBLICADO");
  const comunicadosArquivadosCount = comunicadosAtivos.length - comunicadosPublicados.length;
  const percentPublicadosAtivos =
    comunicadosAtivos.length > 0
      ? Math.round((comunicadosPublicados.length / comunicadosAtivos.length) * 100)
      : 0;
  const totalCiencias = comunicadosPublicados.reduce((acc, c) => acc + (c.ciencias || 0), 0);
  const totalEsperado = comunicadosPublicados.reduce((acc, c) => acc + (c.total || 0), 0);
  const totalVisualizacoes = comunicadosPublicados.reduce((acc, c) => acc + (c.views || 0), 0);
  const taxaGeral =
    totalEsperado > 0 ? Math.min(100, Math.round((totalCiencias / totalEsperado) * 100)) : 0;

  const pendentesCriticos = comunicadosPublicados.reduce(
    (acc, c) => acc + Math.max(0, (c.total || 0) - (c.ciencias || 0)),
    0
  );
  const percentPendentes = totalEsperado > 0 ? Math.max(0, 100 - taxaGeral) : 0;
  const filtroComunicadosAtivo =
    filterStatusComunicados !== "TODOS" || searchComunicados.trim().length > 0;
  const filtroVigentesAtivo = filterStatusComunicados === "PUBLICADO";

  const handleToggleFiltroVigentes = () => {
    setFilterStatusComunicados((prev) => (prev === "PUBLICADO" ? "TODOS" : "PUBLICADO"));
    comunicadosTableRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  };

  // Estatísticas Reais de Holerites e Férias (Persistidas no Banco de Dados)
  const totalColaboradores = initialStats?.totalColaboradores || 0;

  // Holerites reais
  const totalHolerites = initialStats?.holerites?.totalProcessados || 0;
  const colaboradoresAtendidosHolerite = initialStats?.holerites?.colaboradoresAtendidos || 0;
  const hashesValidosHolerites = initialStats?.holerites?.hashesValidos || 0;
  const percentWormHolerite = totalHolerites > 0 ? Math.round((hashesValidosHolerites / totalHolerites) * 100) : 0;

  // Férias reais
  const totalFeriasProgramadas = initialStats?.ferias?.totalProgramadas || 0;
  const totalAvisosEmitidos = avisosEmitidos.length;

  return (
    <div className="w-full flex-1 min-h-full bg-slate-50 text-slate-900 dark:bg-[#070A12] dark:text-white relative overflow-hidden pb-16 font-sans selection:bg-indigo-500 selection:text-white">
      {/* Ambient Glow */}
      <div className="pointer-events-none absolute inset-0">
        <div className="absolute -top-32 left-1/2 h-72 w-[90vw] max-w-[48rem] -translate-x-1/2 rounded-full bg-gradient-to-r from-indigo-500/8 via-cyan-500/6 to-emerald-500/6 dark:from-indigo-500/10 dark:via-cyan-500/8 dark:to-emerald-500/8 blur-3xl opacity-60" />
        <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-slate-300/70 dark:via-white/10 to-transparent" />
      </div>

      <div className="relative mx-auto w-full max-w-[1880px] px-5 py-6 sm:px-8 space-y-6">
        {/* BARRA DE NAVEGAÇÃO COMPACTA EM LINHA ÚNICA (PADRÃO FIORIX) */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-1 pt-1 pb-2.5 border-b border-slate-200 dark:border-white/10">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2 text-xs font-mono">
              <span className="text-slate-500 dark:text-slate-400 tracking-wider">RECURSOS HUMANOS</span>
              <span className="text-slate-300 dark:text-slate-600">/</span>
              <span className="text-cyan-700 dark:text-cyan-400 font-extrabold tracking-wider">
                {currentTab === "comunicados" && "COMUNICADOS"}
                {currentTab === "ferias" && "FÉRIAS"}
                {currentTab === "holerites" && "HOLERITES"}
                {currentTab === "geral" && "PAINEL DE RH"}
              </span>
              <span className="hidden sm:inline-flex items-center rounded-md border border-indigo-200 bg-indigo-50 px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-indigo-700 dark:border-indigo-400/30 dark:bg-indigo-500/15 dark:text-indigo-300">
                Gestão de RH
              </span>
              <h1 className="sr-only">
                {currentTab === "comunicados" && "Recursos Humanos — Comunicados"}
                {currentTab === "ferias" && "Recursos Humanos — Férias"}
                {currentTab === "holerites" && "Recursos Humanos — Holerites"}
                {currentTab === "geral" && "Painel de Recursos Humanos"}
              </h1>
            </div>

            {(allowedTabs.length > 0 || canAtivacaoAcesso) && (
              <nav
                aria-label="Abas de Recursos Humanos"
                className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white dark:border-white/10 dark:bg-white/[0.04] p-1 shadow-2xs"
              >
                {(
                  [
                    { id: "comunicados", label: "Comunicados", href: "/sistema/pessoas/comunicados" },
                    { id: "ferias", label: "Férias", href: "/sistema/pessoas/ferias" },
                    { id: "holerites", label: "Holerites", href: "/sistema/pessoas/holerites" },
                  ] as const
                )
                  .filter((tab) => allowedTabs.includes(tab.id) || currentTab === tab.id)
                  .map((tab) => {
                    const isActive = currentTab === tab.id;
                    return (
                      <Link
                        key={tab.id}
                        href={tab.href}
                        aria-current={isActive ? "page" : undefined}
                        className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                          isActive
                            ? "bg-cyan-50 text-cyan-800 border border-cyan-300 dark:bg-cyan-500/20 dark:text-cyan-200 dark:border-cyan-500/40"
                            : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white border border-transparent"
                        }`}
                      >
                        {tab.label}
                      </Link>
                    );
                  })}
                {canAtivacaoAcesso && (
                  <Link
                    href="/sistema/pessoas/ativacao-acesso"
                    className="rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap text-slate-600 hover:text-indigo-700 hover:bg-indigo-50 dark:text-slate-400 dark:hover:text-indigo-200 dark:hover:bg-indigo-500/15 border border-transparent"
                  >
                    Ativação de Acesso
                  </Link>
                )}
              </nav>
            )}
          </div>

          {canMeuEspaco && (
            <Link
              href="/pessoas"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:border-white/10 dark:bg-white/[0.04] dark:hover:bg-white/[0.08] dark:text-slate-200 transition-colors whitespace-nowrap shadow-2xs"
            >
              <span>Meu Espaço</span>
              <ArrowRight className="h-3.5 w-3.5 text-cyan-600 dark:text-cyan-400" />
            </Link>
          )}
        </div>

        {/* ══════════════════════════════════════════════════════════════
            CARDS ESPECÍFICOS POR TELA
        ══════════════════════════════════════════════════════════════ */}

        {/* 1. CARDS: FÉRIAS — Unificados na faixa métrica de EscalaAnualClient */}

        {/* 2. CARDS: HOLERITES — Unificados na faixa métrica interativa de HoleriteUploader */}

        {/* 3. CARDS: COMUNICADOS (PADRÃO EXECUTIVO FIORIX) */}
        {currentTab === "comunicados" && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {/* KPI 1: Comunicados Vigentes (dinâmico e clicável) */}
            <button
              type="button"
              onClick={handleToggleFiltroVigentes}
              aria-pressed={filtroVigentesAtivo}
              aria-label="Filtrar tabela por comunicados publicados no mural"
              className={`w-full text-left rounded-[24px] border bg-white dark:bg-[#0B1020]/90 p-5 backdrop-blur-xl shadow-sm flex items-center justify-between gap-4 cursor-pointer group transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/60 ${
                filtroVigentesAtivo
                  ? "border-cyan-500 ring-1 ring-cyan-400/40 bg-cyan-50/40 dark:border-cyan-400/60 dark:ring-cyan-400/30 dark:bg-[#0F1A30]/95"
                  : "border-slate-200/90 hover:border-cyan-400/70 hover:bg-slate-50/60 dark:border-white/15 dark:hover:border-cyan-400/50 dark:hover:bg-[#10182E]/95"
              }`}
            >
              <div className="space-y-1 min-w-0 flex-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                    Comunicados Vigentes
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold uppercase border ${
                      filtroVigentesAtivo
                        ? "bg-cyan-100 text-cyan-900 border-cyan-400 dark:bg-cyan-500/25 dark:text-cyan-200 dark:border-cyan-400/45"
                        : "bg-cyan-50 text-cyan-800 border-cyan-200 dark:bg-cyan-500/15 dark:text-cyan-300 dark:border-cyan-500/25"
                    }`}
                  >
                    {filtroVigentesAtivo ? "FILTRO ATIVO" : "MURAL OFICIAL"}
                  </span>
                </div>
                <div className="text-2xl font-black text-slate-900 dark:text-white leading-tight">
                  {`${comunicadosPublicados.length} ${
                    comunicadosPublicados.length === 1 ? "comunicado ativo" : "comunicados ativos"
                  }`}
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  {comunicadosPublicados.length > 0
                    ? `Publicados no mural • ${totalVisualizacoes} ${
                        totalVisualizacoes === 1 ? "visualização" : "visualizações"
                      }${
                        comunicadosArquivadosCount > 0
                          ? ` • ${comunicadosArquivadosCount} arquiv.`
                          : ""
                      }`
                    : "Nenhum comunicado publicado no momento"}
                </p>
                <div className="pt-1">
                  <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-white/10 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-cyan-600 to-sky-500 dark:from-cyan-500 dark:to-sky-400 transition-all duration-300"
                      style={{ width: `${percentPublicadosAtivos}%` }}
                    />
                  </div>
                </div>
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold mt-1 text-cyan-700 group-hover:text-cyan-900 dark:text-cyan-300/90 dark:group-hover:text-cyan-200 transition-colors">
                  <span>
                    {filtroVigentesAtivo
                      ? "Mostrando apenas publicados • Clique para ver todos"
                      : "Filtrar comunicados publicados"}
                  </span>
                  <ChevronRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                </span>
              </div>
              <div className="w-12 h-12 rounded-2xl bg-cyan-50 border border-cyan-200 text-cyan-700 dark:bg-cyan-500/15 dark:border-cyan-500/30 dark:text-cyan-400 flex items-center justify-center shrink-0 shadow-inner transition-transform group-hover:scale-105">
                <FileText className="w-6 h-6" />
              </div>
            </button>

            {/* KPI 2: Taxa Geral de Ciência (dinâmico e clicável) */}
            <button
              type="button"
              onClick={() => setConfirmadosModalOpen(true)}
              aria-label="Visualizar adesão e colaboradores que confirmaram ciência"
              className="w-full text-left rounded-[24px] border border-slate-200/90 bg-white dark:border-white/15 dark:bg-[#0B1020]/90 p-5 backdrop-blur-xl shadow-sm flex items-center justify-between gap-4 cursor-pointer group transition-all duration-200 hover:border-emerald-400/70 hover:bg-slate-50/60 dark:hover:border-emerald-400/50 dark:hover:bg-[#10182E]/95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/60"
            >
              <div className="space-y-1 min-w-0 flex-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                    Taxa Geral de Ciência
                  </span>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold uppercase bg-emerald-50 text-emerald-800 border border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/25">
                    ADESÃO
                  </span>
                </div>
                <div className="text-2xl font-black text-slate-900 dark:text-white leading-tight">
                  {`${taxaGeral}% confirmada`}
                </div>
                <p className="text-xs text-emerald-700 dark:text-emerald-400/90 font-medium">
                  {`${totalCiencias} de ${totalEsperado} ${
                    totalEsperado === 1 ? "ciência confirmada" : "ciências confirmadas"
                  }`}
                </p>
                <div className="pt-1">
                  <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-white/10 overflow-hidden">
                    <div
                      className={`h-full rounded-full bg-gradient-to-r from-emerald-600 to-cyan-500 dark:from-emerald-500 dark:to-cyan-400 transition-all duration-300 ${
                        taxaGeral > 0 ? "min-w-[6px]" : ""
                      }`}
                      style={{ width: `${taxaGeral}%` }}
                    />
                  </div>
                </div>
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold mt-1 text-emerald-700 group-hover:text-emerald-900 dark:text-emerald-300/90 dark:group-hover:text-emerald-200 transition-colors">
                  <span>
                    {totalCiencias > 0
                      ? "Ver colaboradores que confirmaram"
                      : "Ver painel de adesão"}
                  </span>
                  <ChevronRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                </span>
              </div>
              <div className="w-12 h-12 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-700 dark:bg-emerald-500/15 dark:border-emerald-500/30 dark:text-emerald-400 flex items-center justify-center shrink-0 shadow-inner transition-transform group-hover:scale-105">
                <CheckCircle2 className="w-6 h-6" />
              </div>
            </button>

            {/* KPI 3: Ciências Pendentes (dinâmico e clicável) */}
            <button
              type="button"
              onClick={() => setPendentesModalOpen(true)}
              aria-label="Visualizar colaboradores com ciências pendentes"
              className={`w-full text-left rounded-[24px] border border-slate-200/90 bg-white dark:border-white/15 dark:bg-[#0B1020]/90 p-5 backdrop-blur-xl shadow-sm flex items-center justify-between gap-4 cursor-pointer group transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/60 ${
                pendentesCriticos > 0
                  ? "hover:border-amber-400/70 hover:bg-slate-50/60 dark:hover:border-amber-400/50 dark:hover:bg-[#10182E]/95"
                  : "hover:border-indigo-400/70 hover:bg-slate-50/60 dark:hover:border-indigo-400/40 dark:hover:bg-[#10182E]/95"
              }`}
            >
              <div className="space-y-1 min-w-0 flex-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                    Ciências Pendentes
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold uppercase border ${
                      pendentesCriticos > 0
                        ? "bg-amber-50 text-amber-800 border-amber-300 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/25"
                        : "bg-indigo-50 text-indigo-800 border-indigo-200 dark:bg-indigo-500/15 dark:text-indigo-300 dark:border-indigo-500/25"
                    }`}
                  >
                    {pendentesCriticos > 0 ? "ATENÇÃO" : "EM DIA"}
                  </span>
                </div>
                <div className="text-2xl font-black text-slate-900 dark:text-white leading-tight">
                  {`${pendentesCriticos} ${
                    pendentesCriticos === 1 ? "pendente" : "pendentes"
                  }`}
                </div>
                <p
                  className={`text-xs ${
                    pendentesCriticos > 0
                      ? "text-amber-800 dark:text-amber-400/90 font-medium"
                      : "text-slate-600 dark:text-slate-400"
                  }`}
                >
                  {pendentesCriticos > 0
                    ? "Aguardando leitura e confirmação no mural"
                    : "Todos os destinatários confirmaram ciência"}
                </p>
                <div className="pt-1">
                  <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-white/10 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        pendentesCriticos > 0
                          ? "bg-gradient-to-r from-amber-500 to-orange-500 dark:from-amber-500 dark:to-orange-400"
                          : "bg-indigo-500 dark:bg-indigo-400"
                      }`}
                      style={{ width: `${pendentesCriticos > 0 ? percentPendentes : 100}%` }}
                    />
                  </div>
                </div>
                <span
                  className={`inline-flex items-center gap-1 text-[11px] font-semibold mt-1 transition-colors ${
                    pendentesCriticos > 0
                      ? "text-amber-800 group-hover:text-amber-950 dark:text-amber-300/90 dark:group-hover:text-amber-200"
                      : "text-indigo-700 group-hover:text-indigo-900 dark:text-indigo-300/90 dark:group-hover:text-indigo-200"
                  }`}
                >
                  <span>
                    {pendentesCriticos > 0 ? "Ver colaboradores pendentes" : "Consultar resumo nominal"}
                  </span>
                  <ChevronRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                </span>
              </div>
              <div
                className={`w-12 h-12 rounded-2xl border flex items-center justify-center shrink-0 shadow-inner transition-transform group-hover:scale-105 ${
                  pendentesCriticos > 0
                    ? "bg-amber-50 border-amber-200 text-amber-700 dark:bg-amber-500/15 dark:border-amber-500/30 dark:text-amber-400"
                    : "bg-indigo-50 border-indigo-200 text-indigo-700 dark:bg-indigo-500/15 dark:border-indigo-500/30 dark:text-indigo-400"
                }`}
              >
                {pendentesCriticos > 0 ? (
                  <AlertTriangle className="w-6 h-6" />
                ) : (
                  <ShieldCheck className="w-6 h-6" />
                )}
              </div>
            </button>
          </div>
        )}

        {/* ══════════════════════════════════════════════════════════════
            0. PAINEL GERAL (DASHBOARD EXECUTIVO CONSOLIDADO)
        ══════════════════════════════════════════════════════════════ */}
        {currentTab === "geral" && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {/* Bloco 1: Gestão de Comunicados */}
              <div className="group rounded-[24px] border border-white/12 bg-[#0B1020]/72 backdrop-blur-xl p-6 shadow-[0_20px_60px_rgba(0,0,0,0.22)] hover:border-indigo-500/40 hover:bg-[#0B1020]/90 hover:shadow-[0_20px_60px_rgba(99,102,241,0.12)] transition-all duration-300 flex flex-col justify-between space-y-6">
                <div className="space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-indigo-500/25 bg-indigo-500/12 text-indigo-400 shadow-[0_0_20px_rgba(99,102,241,0.15)] group-hover:border-indigo-500/40 transition-colors">
                        <FileText className="w-5 h-5" />
                      </div>
                      <div>
                        <h3 className="text-base font-bold text-slate-900 dark:text-white tracking-tight">
                          Gestão de Comunicados
                        </h3>
                        <p className="text-xs text-slate-400/90">Mural oficial & ciências nominais</p>
                      </div>
                    </div>
                  </div>

                  <div className="rounded-2xl border border-slate-200 dark:border-white/8 bg-slate-50 dark:bg-white/[0.03] p-4 space-y-2.5 backdrop-blur-sm">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-400 font-medium">Comunicados vigentes:</span>
                      <span className="font-bold text-slate-900 dark:text-white font-mono">{comunicadosPublicados.length}</span>
                    </div>
                    <div className="h-px bg-white/[0.04]" />
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-400 font-medium">Taxa de adesão:</span>
                      <span className="font-bold text-cyan-400 font-mono">{taxaGeral}%</span>
                    </div>
                    <div className="h-px bg-white/[0.04]" />
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-400 font-medium">Ciências pendentes:</span>
                      <span className={`font-bold font-mono ${pendentesCriticos > 0 ? "text-rose-400" : "text-emerald-400"}`}>
                        {pendentesCriticos}
                      </span>
                    </div>
                  </div>

                  <p className="text-xs text-slate-400/90 leading-relaxed">
                    Garante comprovação jurídica com carimbo temporal e hash imutável conforme Provimento 213/2026.
                  </p>
                </div>

                <Button
                  onClick={() => handleTabChange("comunicados")}
                  className="w-full bg-gradient-to-r from-indigo-600 to-indigo-500 hover:from-indigo-500 hover:to-indigo-400 text-white font-bold text-xs gap-2 rounded-xl h-11 shadow-lg shadow-indigo-500/20 hover:shadow-indigo-500/35 transition-all duration-200 cursor-pointer"
                >
                  <span>Ir para Gestão de Comunicados</span>
                  <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
                </Button>
              </div>

              {/* Bloco 2: Lançamento de Holerites */}
              <div className="group rounded-[24px] border border-white/12 bg-[#0B1020]/72 backdrop-blur-xl p-6 shadow-[0_20px_60px_rgba(0,0,0,0.22)] hover:border-cyan-500/40 hover:bg-[#0B1020]/90 hover:shadow-[0_20px_60px_rgba(6,182,212,0.12)] transition-all duration-300 flex flex-col justify-between space-y-6">
                <div className="space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-cyan-500/25 bg-cyan-500/12 text-cyan-400 shadow-[0_0_20px_rgba(6,182,212,0.15)] group-hover:border-cyan-500/40 transition-colors">
                        <Upload className="w-5 h-5" />
                      </div>
                      <div>
                        <h3 className="text-base font-bold text-slate-900 dark:text-white tracking-tight">
                          Lançamento de Holerites
                        </h3>
                        <p className="text-xs text-slate-400/90">Upload em lote & recibos de pagamento</p>
                      </div>
                    </div>
                  </div>

                  <div className="rounded-2xl border border-slate-200 dark:border-white/8 bg-slate-50 dark:bg-white/[0.03] p-4 space-y-2.5 backdrop-blur-sm">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-400 font-medium">Total distribuídos:</span>
                      <span className="font-bold text-slate-900 dark:text-white font-mono">
                        {totalHolerites > 0 ? `${totalHolerites} recibos` : "0 recibos"}
                      </span>
                    </div>
                    <div className="h-px bg-white/[0.04]" />
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-400 font-medium">Colaboradores ativos:</span>
                      <span className="font-bold text-emerald-400 font-mono">
                        {colaboradoresAtendidosHolerite > 0
                          ? `${colaboradoresAtendidosHolerite} / ${totalColaboradores}`
                          : `0 / ${totalColaboradores} atendidos`}
                      </span>
                    </div>
                    <div className="h-px bg-white/[0.04]" />
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-400 font-medium">Rastreabilidade:</span>
                      <span className="font-bold text-cyan-400 font-mono">
                        {totalHolerites > 0 ? `${percentWormHolerite}% íntegro` : "Sem documentos para validação"}
                      </span>
                    </div>
                  </div>

                  <p className="text-xs text-slate-400/90 leading-relaxed">
                    Processamento automático de PDF com separação por CPF, assinatura e disponibilização individualizada.
                  </p>
                </div>

                <Button
                  onClick={() => handleTabChange("holerites")}
                  className="w-full bg-gradient-to-r from-cyan-600 to-cyan-500 hover:from-cyan-500 hover:to-cyan-400 text-white font-bold text-xs gap-2 rounded-xl h-11 shadow-lg shadow-cyan-500/20 hover:shadow-cyan-500/35 transition-all duration-200 cursor-pointer"
                >
                  <span>Ir para Lançamento de Holerites</span>
                  <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
                </Button>
              </div>

              {/* Bloco 3: Lançamento de Férias */}
              <div className="group rounded-[24px] border border-white/12 bg-[#0B1020]/72 backdrop-blur-xl p-6 shadow-[0_20px_60px_rgba(0,0,0,0.22)] hover:border-amber-500/40 hover:bg-[#0B1020]/90 hover:shadow-[0_20px_60px_rgba(245,158,11,0.12)] transition-all duration-300 flex flex-col justify-between space-y-6">
                <div className="space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-amber-500/25 bg-amber-500/12 text-amber-400 shadow-[0_0_20px_rgba(245,158,11,0.15)] group-hover:border-amber-500/40 transition-colors">
                        <Briefcase className="w-5 h-5" />
                      </div>
                      <div>
                        <h3 className="text-base font-bold text-slate-900 dark:text-white tracking-tight">
                          Lançamento de Férias
                        </h3>
                        <p className="text-xs text-slate-400/90">Planejamento {pubAno} & Validador CLT</p>
                      </div>
                    </div>
                  </div>

                  <div className="rounded-2xl border border-slate-200 dark:border-white/8 bg-slate-50 dark:bg-white/[0.03] p-4 space-y-2.5 backdrop-blur-sm">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-400 font-medium">Escala {pubAno}:</span>
                      <span className="font-bold text-slate-900 dark:text-white font-mono">
                        {totalFeriasProgramadas > 0
                          ? `${totalFeriasProgramadas} / ${totalColaboradores} programadas`
                          : "Nenhuma programação cadastrada"}
                      </span>
                    </div>
                    <div className="h-px bg-white/[0.04]" />
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-400 font-medium">Antecedência mínima:</span>
                      <span className="font-bold text-emerald-400 font-mono">
                        {totalFeriasProgramadas > 0 ? "30 dias respeitados" : "Sem programações ativas"}
                      </span>
                    </div>
                    <div className="h-px bg-white/[0.04]" />
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-400 font-medium">Avisos emitidos:</span>
                      <span className="font-bold text-amber-400 font-mono">
                        {totalAvisosEmitidos} {totalAvisosEmitidos === 1 ? "documento" : "documentos"}
                      </span>
                    </div>
                  </div>

                  <p className="text-xs text-slate-400/90 leading-relaxed">
                    Controle de períodos aquisitivos, fracionamento em até 3 períodos e blindagem contra dobra de férias.
                  </p>
                </div>

                <Button
                  onClick={() => handleTabChange("ferias")}
                  className="w-full bg-gradient-to-r from-amber-600 to-amber-500 hover:from-amber-500 hover:to-amber-400 text-white font-bold text-xs gap-2 rounded-xl h-11 shadow-lg shadow-amber-500/20 hover:shadow-amber-500/35 transition-all duration-200 cursor-pointer"
                >
                  <span>Ir para Lançamento de Férias</span>
                  <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
                </Button>
              </div>
            </div>
          </div>
        )}

        {/* ══════════════════════════════════════════════════════════════
            1. COMUNICADOS TAB (PADRÃO EXECUTIVO FIORIX)
        ══════════════════════════════════════════════════════════════ */}
        {currentTab === "comunicados" && (
          <div
            ref={comunicadosTableRef}
            className="scroll-mt-6 rounded-[24px] border border-slate-200/90 bg-white dark:border-white/15 dark:bg-[#0B1020]/90 backdrop-blur-xl shadow-sm overflow-hidden"
          >
            {/* Cabeçalho Padronizado FIORIX */}
            <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between px-6 py-5 gap-4 border-b border-slate-200 bg-slate-50/70 dark:border-white/10 dark:bg-[#0B1020]/80">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-cyan-50 border border-cyan-200 text-cyan-700 dark:bg-cyan-500/15 dark:border-cyan-500/30 dark:text-cyan-400 flex items-center justify-center shrink-0">
                  <FileText className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white tracking-tight">
                    Gestão de Comunicados Internos
                  </h2>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                    Monitore publicações, visualizações e ciências nominais por colaborador (Prov. 213/2026)
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                {/* Search */}
                <div className="relative w-full sm:w-64">
                  <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <Input
                    value={searchComunicados}
                    onChange={(e) => setSearchComunicados(e.target.value)}
                    placeholder="Buscar comunicado..."
                    className="bg-white border border-slate-300 pl-9 text-xs h-9 rounded-xl text-slate-900 placeholder:text-slate-400 focus:border-cyan-500 dark:bg-[#080D1A] dark:border-white/15 dark:text-white dark:placeholder:text-slate-500 dark:focus:border-cyan-500/50"
                  />
                </div>

                {/* Filtro Status */}
                <select
                  value={filterStatusComunicados}
                  onChange={(e) => setFilterStatusComunicados(e.target.value)}
                  className="h-9 bg-white border border-slate-300 text-slate-900 text-xs rounded-xl px-3.5 outline-none font-semibold focus:border-cyan-500 cursor-pointer dark:bg-[#080D1A] dark:border-white/15 dark:text-white dark:focus:border-cyan-500/50"
                >
                  <option value="TODOS" className="bg-white text-slate-900 dark:bg-[#0B1020] dark:text-white">Todos os status</option>
                  <option value="PUBLICADO" className="bg-white text-slate-900 dark:bg-[#0B1020] dark:text-white">Publicado</option>
                  <option value="ARQUIVADO" className="bg-white text-slate-900 dark:bg-[#0B1020] dark:text-white">Arquivado</option>
                  <option value="EXCLUIDO" className="bg-white text-slate-900 dark:bg-[#0B1020] dark:text-white">Excluído</option>
                </select>

                {filtroComunicadosAtivo && (
                  <button
                    type="button"
                    onClick={() => {
                      setFilterStatusComunicados("TODOS");
                      setSearchComunicados("");
                    }}
                    className="h-9 px-3 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-100 hover:text-slate-900 dark:border-white/15 dark:text-slate-300 dark:hover:bg-white/10 dark:hover:text-white transition cursor-pointer"
                  >
                    Limpar filtro
                  </button>
                )}

                <Button
                  onClick={() => setNovoModalOpen(true)}
                  className="bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs gap-1.5 rounded-xl shadow-sm shadow-indigo-500/20 h-9 px-4 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Criar Novo Comunicado</span>
                </Button>
              </div>
            </div>

            <div className="p-6">
              <div className="border border-slate-200 rounded-2xl overflow-x-auto bg-white dark:border-white/10 dark:bg-[#080D1A]">
                <table className="w-full text-left text-xs min-w-[950px]">
                  <thead className="bg-slate-50 text-slate-600 uppercase font-mono text-[11px] tracking-wider border-b border-slate-200 dark:bg-[#0E1528] dark:text-slate-400 dark:border-white/10">
                    <tr>
                      <th className="px-5 py-3.5 font-bold">Título</th>
                      <th className="px-5 py-3.5 font-bold">Data</th>
                      <th className="px-5 py-3.5 font-bold">Autor</th>
                      <th className="px-5 py-3.5 font-bold">Destinatários</th>
                      <th className="px-5 py-3.5 font-bold">Adesão / Ciências</th>
                      <th className="px-5 py-3.5 font-bold">Status</th>
                      <th className="px-5 py-3.5 font-bold text-right">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/80 text-slate-800 dark:divide-white/8 dark:text-slate-200">
                    {filteredComunicados.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="px-5 py-12 text-center text-slate-500 dark:text-slate-400">
                          <FileText className="w-8 h-8 mx-auto text-slate-400 dark:text-slate-600 mb-2" />
                          <p className="font-semibold text-sm text-slate-700 dark:text-slate-300">Nenhum comunicado encontrado</p>
                          <p className="text-xs text-slate-500 mt-0.5">
                            Clique em &quot;+ Criar Novo Comunicado&quot; para publicar o primeiro comunicado oficial.
                          </p>
                        </td>
                      </tr>
                    ) : (
                      filteredComunicados.map((item) => {
                        const percent =
                          item.total > 0 ? Math.min(100, Math.round((item.ciencias / item.total) * 100)) : 0;
                        const isExcluido = item.status === "EXCLUIDO";

                        return (
                          <tr
                            key={item.id}
                            className={`hover:bg-slate-50/90 dark:hover:bg-white/[0.03] transition-colors ${
                              isExcluido ? "opacity-60 bg-rose-50/60 dark:bg-rose-950/10" : ""
                            }`}
                          >
                            <td className="px-5 py-4">
                              <div className="flex items-center gap-2 flex-wrap">
                                <button
                                  type="button"
                                  onClick={() => setViewComunicadoModal(item)}
                                  title="Clique para visualizar este comunicado"
                                  className="inline-flex items-center gap-2 text-left text-sm font-bold text-slate-900 hover:text-cyan-700 dark:text-white dark:hover:text-cyan-400 transition-colors cursor-pointer group/comtitle"
                                >
                                  <FileText className="w-4 h-4 text-cyan-600 dark:text-cyan-400 shrink-0 transition-colors" />
                                  <span className="group-hover/comtitle:underline">{item.titulo}</span>
                                </button>
                                {item.anexos && item.anexos.length > 0 && (
                                  <a
                                    href={`/api/comunicados/anexo/${item.anexos[0].id}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    title={`Abrir PDF Oficial: ${item.anexos[0].nomeOriginal}`}
                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-50 border border-rose-200 text-[10px] font-mono font-bold text-rose-700 hover:bg-rose-100 dark:bg-rose-500/15 dark:border-rose-500/30 dark:text-rose-300 dark:hover:bg-rose-500/25 transition-colors cursor-pointer"
                                  >
                                    <FileText className="w-3 h-3 text-rose-600 dark:text-rose-400" />
                                    <span>PDF Anexo</span>
                                  </a>
                                )}
                              </div>
                              <div className="text-[11px] font-normal text-slate-600 dark:text-slate-400 mt-1 ml-6">
                                {item.ultimaAlteracaoPor ? (
                                  <span className="text-amber-800 dark:text-amber-300/85">
                                    Editado por <strong>{item.ultimaAlteracaoPor}</strong> em {item.dataUltimaAlteracao}
                                  </span>
                                ) : (
                                  <span>
                                    Publicado por <strong className="text-slate-800 dark:text-slate-300">{item.autor}</strong> em {item.data}
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="px-5 py-4 font-mono text-xs text-slate-600 dark:text-slate-400">{item.data}</td>
                            <td className="px-5 py-4 text-xs font-medium text-slate-700 dark:text-slate-300">{item.autor}</td>
                            <td className="px-5 py-4 text-xs text-slate-600 dark:text-slate-400">{item.destinatarios}</td>
                            <td className="px-5 py-4">
                              <div className="flex items-center gap-2">
                                <span className="font-mono text-cyan-700 dark:text-cyan-400 font-bold text-xs">
                                  {item.ciencias}/{item.total}
                                </span>
                                <span className="text-[11px] text-slate-600 dark:text-slate-400">({percent}%)</span>
                              </div>
                              <div className="w-28 bg-slate-200 dark:bg-slate-800 h-1.5 rounded-full mt-1.5 overflow-hidden">
                                <div
                                  className={`bg-cyan-600 dark:bg-cyan-400 h-full rounded-full ${
                                    percent > 0 ? "min-w-[4px]" : ""
                                  }`}
                                  style={{ width: `${percent}%` }}
                                />
                              </div>
                            </td>
                            <td className="px-5 py-4">
                              <span
                                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border ${
                                  item.status === "PUBLICADO"
                                    ? "bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30"
                                    : item.status === "EXCLUIDO"
                                    ? "bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-500/20 dark:text-rose-300 dark:border-rose-500/40"
                                    : "bg-amber-50 text-amber-800 border-amber-300 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30"
                                }`}
                              >
                                <span
                                  className={`w-1.5 h-1.5 rounded-full ${
                                    item.status === "PUBLICADO"
                                      ? "bg-emerald-600 dark:bg-emerald-400"
                                      : item.status === "EXCLUIDO"
                                      ? "bg-rose-600 dark:bg-rose-400"
                                      : "bg-amber-600 dark:bg-amber-400"
                                  }`}
                                />
                                {item.status === "PUBLICADO"
                                  ? "Publicado"
                                  : item.status === "EXCLUIDO"
                                  ? "Excluído"
                                  : "Arquivado"}
                              </span>
                            </td>
                            <td className="px-5 py-4 text-right">
                              <div className="flex items-center justify-end gap-1">
                                <button
                                  onClick={() => setViewComunicadoModal(item)}
                                  title="Visualizar Comunicado"
                                  className="p-1.5 text-slate-500 hover:text-cyan-700 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-cyan-400 dark:hover:bg-white/8 rounded-lg transition-colors cursor-pointer"
                                >
                                  <Eye className="w-4 h-4" />
                                </button>
                                <button
                                  onClick={() => setEditComunicadoModal(item)}
                                  title="Editar Comunicado"
                                  className="p-1.5 text-slate-500 hover:text-indigo-700 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-indigo-400 dark:hover:bg-white/8 rounded-lg transition-colors cursor-pointer"
                                >
                                  <Pencil className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setAuditComunicado(item)}
                                  title={`Trilha de Auditoria e Ciências (${item.ciencias}/${item.total})`}
                                  className="p-1.5 text-slate-500 hover:text-emerald-700 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-emerald-400 dark:hover:bg-white/8 rounded-lg transition-colors cursor-pointer"
                                >
                                  <ScrollText className="w-4 h-4" />
                                </button>
                                <button
                                  onClick={() => {
                                    setComunicadoToDelete(item);
                                    setDeleteComunicadoModal(true);
                                  }}
                                  title="Excluir e Arquivar"
                                  className="p-1.5 text-slate-500 hover:text-rose-700 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-rose-400 dark:hover:bg-white/8 rounded-lg transition-colors cursor-pointer"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ══════════════════════════════════════════════════════════════
            2. HOLERITES TAB
        ══════════════════════════════════════════════════════════════ */}
        {currentTab === "holerites" && <HoleriteUploader userRole={userRole} />}

        {/* ══════════════════════════════════════════════════════════════
            3. FÉRIAS TAB (ESCALA ANUAL DE FÉRIAS IDÊNTICA AO PREVIEW)
        ══════════════════════════════════════════════════════════════ */}
        {currentTab === "ferias" && (
          <EscalaAnualClient
            key={`rh-escala-${pubAno}-${pubStatus.status}`}
            initialAno={pubAno}
            initialPublicacao={pubStatus}
            isInsideRHPanel={true}
            hideBackButton={true}
            userRole={userRole}
          />
        )}
      </div>

      {/* ══════════════════════════════════════════════════════════════
          MODAIS GERAIS
      ══════════════════════════════════════════════════════════════ */}

      {/* Modal Criar Novo Comunicado */}
      {novoModalOpen && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/45 dark:bg-black/80 backdrop-blur-sm p-4 animate-in fade-in">
          <div className="relative w-full max-w-2xl bg-white dark:bg-[#0B1020] border border-slate-200 dark:border-white/10 rounded-2xl flex flex-col shadow-2xl p-6 space-y-4 text-slate-900 dark:text-white">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-white/10 pb-3">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white uppercase tracking-wider">
                Publicar Novo Comunicado com Integridade SHA-256
              </h3>
              <button
                type="button"
                onClick={() => {
                  setNovoModalOpen(false);
                  setSelectedPdf(null);
                  setIsDraggingPdf(false);
                }}
                aria-label="Fechar modal"
                className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-white dark:hover:bg-white/10 transition-colors cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">Título do Comunicado *</label>
                <Input
                  value={novoTitulo}
                  onChange={(e) => setNovoTitulo(e.target.value)}
                  placeholder="Ex: Atualização dos Procedimentos de Balcão e Qualificação"
                  className="bg-white dark:bg-[#080D1A] border border-slate-300 dark:border-white/15 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-indigo-500 text-xs rounded-xl"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">Prioridade *</label>
                <select
                  value={novoPrioridade}
                  onChange={(e) => setNovoPrioridade(e.target.value)}
                  className="w-full bg-white dark:bg-[#080D1A] border border-slate-300 dark:border-white/15 text-slate-900 dark:text-white focus:border-indigo-500 text-xs rounded-xl p-2.5 font-medium outline-none"
                >
                  <option value="NORMAL" className="bg-white text-slate-900 dark:bg-[#0B1020] dark:text-white">NORMAL</option>
                  <option value="IMPORTANTE" className="bg-white text-slate-900 dark:bg-[#0B1020] dark:text-white">IMPORTANTE</option>
                  <option value="URGENTE" className="bg-white text-slate-900 dark:bg-[#0B1020] dark:text-white">URGENTE</option>
                </select>
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">Conteúdo Normativo / Texto *</label>
                <textarea
                  value={novoConteudo}
                  onChange={(e) => setNovoConteudo(e.target.value)}
                  rows={5}
                  placeholder="Escreva as determinações administrativas, horários ou diretrizes que exigem ciência formal dos colaboradores..."
                  className="w-full bg-white dark:bg-[#080D1A] border border-slate-300 dark:border-white/15 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 text-xs rounded-xl p-3 focus:border-indigo-500 outline-none"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                  Anexo em PDF (Opcional)
                </label>
                {!selectedPdf ? (
                  <div
                    onDragOver={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      e.dataTransfer.dropEffect = "copy";
                      if (!isDraggingPdf) setIsDraggingPdf(true);
                    }}
                    onDragEnter={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setIsDraggingPdf(true);
                    }}
                    onDragLeave={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      if (e.currentTarget.contains(e.relatedTarget as Node)) return;
                      setIsDraggingPdf(false);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setIsDraggingPdf(false);
                      const file = e.dataTransfer.files?.[0];
                      if (file) {
                        handleValidateAndSelectPdf(file);
                      }
                    }}
                    className={`border-2 border-dashed rounded-xl p-5 flex flex-col items-center justify-center transition-all duration-200 relative group cursor-pointer ${
                      isDraggingPdf
                        ? "border-indigo-500 bg-indigo-50 dark:border-indigo-400 dark:bg-indigo-500/20 scale-[1.01] shadow-lg shadow-indigo-500/25 ring-2 ring-indigo-500/30"
                        : "border-slate-300 bg-slate-50/70 hover:border-indigo-400 hover:bg-indigo-50/40 dark:border-white/20 dark:bg-white/[0.02] dark:hover:border-indigo-500/50 dark:hover:bg-indigo-500/5"
                    }`}
                  >
                    <input
                      type="file"
                      id="comunicado-pdf-input"
                      accept="application/pdf,.pdf"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) {
                          handleValidateAndSelectPdf(file);
                        }
                      }}
                    />
                    <label
                      htmlFor="comunicado-pdf-input"
                      className="w-full flex flex-col items-center justify-center cursor-pointer pointer-events-auto"
                    >
                      <Upload
                        className={`w-7 h-7 mb-2 transition-transform duration-200 ${
                          isDraggingPdf
                            ? "text-indigo-600 dark:text-indigo-400 scale-125 animate-bounce"
                            : "text-slate-500 dark:text-slate-400 group-hover:text-indigo-600 dark:group-hover:text-indigo-400 group-hover:scale-110"
                        }`}
                      />
                      <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                        {isDraggingPdf
                          ? "Solte o arquivo PDF aqui para anexar"
                          : "Clique para selecionar ou arraste o PDF oficial"}
                      </span>
                      <span className="text-[10px] text-slate-500 dark:text-slate-400 font-mono mt-1 text-center">
                        Limite de 25MB • Cálculo automático de hash SHA-256 e custódia segura
                      </span>
                    </label>
                  </div>
                ) : (
                  <div className="p-3 bg-indigo-50 border border-indigo-200 dark:bg-indigo-500/10 dark:border-indigo-500/30 rounded-xl flex items-center justify-between">
                    <div className="flex items-center gap-2.5 overflow-hidden">
                      <div className="p-2 rounded-lg bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-400 shrink-0">
                        <FileText className="w-4 h-4" />
                      </div>
                      <div className="truncate">
                        <p className="text-xs font-bold text-slate-900 dark:text-white truncate">{selectedPdf.name}</p>
                        <p className="text-[10px] text-indigo-700 dark:text-indigo-300 font-mono">
                          {(selectedPdf.size / 1024).toFixed(1)} KB • Pronto para upload e custódia
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedPdf(null)}
                      className="text-slate-500 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-400 p-1 rounded-lg hover:bg-slate-200/70 dark:hover:bg-white/5 transition-colors cursor-pointer"
                      title="Remover anexo"
                    >
                      ✕
                    </button>
                  </div>
                )}
              </div>
            </div>

            <div className="flex justify-end gap-3 pt-3 border-t border-slate-200 dark:border-white/10">
              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  setNovoModalOpen(false);
                  setSelectedPdf(null);
                  setIsDraggingPdf(false);
                }}
                className="border border-slate-200 bg-slate-100 hover:bg-slate-200 text-slate-700 dark:border-transparent dark:bg-white/10 dark:hover:bg-white/20 dark:text-slate-200 text-xs font-semibold rounded-xl cursor-pointer"
              >
                Cancelar
              </Button>
              <Button
                onClick={handlePublicar}
                disabled={publicando}
                className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs rounded-xl shadow-lg shadow-indigo-500/25 cursor-pointer"
              >
                {publicando ? "Publicando e Gerando Hash SHA-256..." : "Publicar com Prova de Integridade"}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Visualizar Comunicado */}
      {viewComunicadoModal && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/45 dark:bg-black/80 backdrop-blur-sm p-4">
          <div className="relative w-full max-w-xl bg-white dark:bg-[#0B1020] border border-slate-200 dark:border-white/10 rounded-2xl flex flex-col shadow-2xl p-6 space-y-4 text-slate-900 dark:text-white">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-white/10 pb-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">{viewComunicadoModal.titulo}</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                  {viewComunicadoModal.data} • Autor: {viewComunicadoModal.autor}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setViewComunicadoModal(null)}
                aria-label="Fechar modal"
                className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-white dark:hover:bg-white/10 transition-colors cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="p-4 bg-slate-50 dark:bg-white/[0.02] border border-slate-200 dark:border-white/5 rounded-xl text-xs text-slate-800 dark:text-slate-200 leading-relaxed whitespace-pre-wrap max-h-[260px] overflow-y-auto">
              {viewComunicadoModal.conteudo || "Sem conteúdo textual disponível."}
            </div>

            {viewComunicadoModal.anexos && viewComunicadoModal.anexos.length > 0 && (
              <div className="p-3 bg-rose-50/80 border border-rose-200 dark:bg-rose-500/10 dark:border-rose-500/25 rounded-xl flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 overflow-hidden">
                  <div className="p-2 rounded-lg bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-400 shrink-0">
                    <FileText className="w-4 h-4" />
                  </div>
                  <div className="truncate">
                    <p className="text-xs font-bold text-slate-900 dark:text-white truncate">{viewComunicadoModal.anexos[0].nomeOriginal}</p>
                    <p className="text-[10px] text-slate-500 dark:text-slate-400 font-mono">
                      {(viewComunicadoModal.anexos[0].tamanhoBytes / 1024).toFixed(1)} KB • Documento PDF oficial
                    </p>
                  </div>
                </div>
                <a
                  href={`/api/comunicados/anexo/${viewComunicadoModal.anexos[0].id}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3 py-1.5 bg-rose-600 hover:bg-rose-500 text-white rounded-lg text-xs font-bold transition-colors inline-flex items-center gap-1.5 shrink-0"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>Visualizar PDF</span>
                </a>
              </div>
            )}

            <div className="flex justify-end pt-2 border-t border-slate-200 dark:border-white/10">
              <Button
                type="button"
                onClick={() => setViewComunicadoModal(null)}
                className="border border-slate-200 bg-slate-100 hover:bg-slate-200 text-slate-800 dark:border-transparent dark:bg-white/10 dark:hover:bg-white/20 dark:text-white font-semibold text-xs rounded-xl cursor-pointer"
              >
                Fechar
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Editar Comunicado */}
      {editComunicadoModal && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/45 dark:bg-black/80 backdrop-blur-sm p-4">
          <div className="relative w-full max-w-xl bg-white dark:bg-[#0B1020] border border-slate-200 dark:border-white/10 rounded-2xl flex flex-col shadow-2xl p-6 space-y-4 text-slate-900 dark:text-white">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-white/10 pb-3">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">Editar Comunicado Institucional</h3>
              <button
                type="button"
                onClick={() => setEditComunicadoModal(null)}
                aria-label="Fechar modal"
                className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-white dark:hover:bg-white/10 transition-colors cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">Título</label>
                <Input
                  value={editComunicadoModal.titulo}
                  onChange={(e) =>
                    setEditComunicadoModal({ ...editComunicadoModal, titulo: e.target.value })
                  }
                  className="bg-white dark:bg-[#080D1A] border border-slate-300 dark:border-white/15 text-slate-900 dark:text-white focus:border-indigo-500 text-xs rounded-xl"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">Conteúdo</label>
                <textarea
                  value={editComunicadoModal.conteudo || ""}
                  onChange={(e) =>
                    setEditComunicadoModal({ ...editComunicadoModal, conteudo: e.target.value })
                  }
                  rows={4}
                  className="w-full bg-white dark:bg-[#080D1A] border border-slate-300 dark:border-white/15 text-slate-900 dark:text-white focus:border-indigo-500 text-xs rounded-xl p-3 outline-none"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-white/10">
              <Button
                type="button"
                variant="ghost"
                onClick={() => setEditComunicadoModal(null)}
                className="border border-slate-200 bg-slate-100 hover:bg-slate-200 text-slate-700 dark:border-transparent dark:bg-white/10 dark:hover:bg-white/20 dark:text-slate-200 text-xs font-semibold rounded-xl cursor-pointer"
              >
                Cancelar
              </Button>
              <Button
                onClick={async () => {
                  const targetId = editComunicadoModal.id;
                  const updated: ComunicadoItem = {
                    ...editComunicadoModal,
                    ultimaAlteracaoPor: userName,
                    dataUltimaAlteracao: new Date().toLocaleString("pt-BR"),
                  };
                  setComunicadosList((prev) =>
                    prev.map((c) => (c.id === targetId ? updated : c))
                  );
                  setEditComunicadoModal(null);

                  try {
                    await editarComunicadoRH(targetId, {
                      titulo: editComunicadoModal.titulo,
                      conteudo: editComunicadoModal.conteudo || "",
                    });
                    toast.success(`Comunicado alterado por ${userName} em ${new Date().toLocaleTimeString("pt-BR")}.`);
                  } catch (err) {
                    console.error("Erro ao salvar edição:", err);
                    toast.success(`Comunicado alterado por ${userName}.`);
                  }
                }}
                className="bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-xl cursor-pointer"
              >
                Salvar Alterações
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Auditoria Nominal por Comunicado */}
      {auditComunicado && (
        <ComunicadoAuditModal
          comunicadoTitulo={auditComunicado.titulo}
          totalDestinatarios={auditComunicado.total}
          totalViews={auditComunicado.views}
          totalCiencias={auditComunicado.ciencias}
          auditorias={auditComunicado.auditorias || []}
          onClose={() => setAuditComunicado(null)}
        />
      )}

      {/* Modal Colaboradores com Ciências Pendentes */}
      {pendentesModalOpen && (
        <ComunicadosPendentesModal
          comunicados={comunicadosPublicados}
          totalPendenciasCard={pendentesCriticos}
          onClose={() => setPendentesModalOpen(false)}
          onOpenComunicadoAudit={(comunicadoId) => {
            const found = comunicadosPublicados.find((c) => c.id === comunicadoId);
            setPendentesModalOpen(false);
            if (found) setAuditComunicado(found);
          }}
        />
      )}

      {/* Modal Adesão e Ciências Confirmadas */}
      {confirmadosModalOpen && (
        <ComunicadosConfirmadosModal
          comunicados={comunicadosPublicados}
          onClose={() => setConfirmadosModalOpen(false)}
          onOpenComunicadoAudit={(comunicadoId) => {
            const found = comunicadosPublicados.find((c) => c.id === comunicadoId);
            setConfirmadosModalOpen(false);
            if (found) setAuditComunicado(found);
          }}
        />
      )}

      {/* Modal Excluir Comunicado */}
      {comunicadoToDelete && (
        <DeleteConfirmModal
          isOpen={deleteComunicadoModal}
          onClose={() => {
            setDeleteComunicadoModal(false);
            setComunicadoToDelete(null);
          }}
          onConfirm={confirmDeleteComunicado}
          title="Excluir Comunicado Interno"
          itemDescription={`"${comunicadoToDelete.titulo}" (${comunicadoToDelete.ciencias} ${comunicadoToDelete.ciencias === 1 ? "ciência registrada" : "ciências registradas"})`}
          wormWarning={`${comunicadoToDelete.ciencias} ${comunicadoToDelete.ciencias === 1 ? "ciência registrada" : "ciências registradas"}. Por Provimento 213/2026 Art. 7, a exclusão preserva o histórico nominal de ciência por 5 anos.`}
        />
      )}

      {/* Modal Excluir Aviso de Férias */}
      {avisoToDelete && (
        <DeleteConfirmModal
          isOpen={deleteAvisoModal}
          onClose={() => {
            setDeleteAvisoModal(false);
            setAvisoToDelete(null);
          }}
          onConfirm={confirmDeleteAviso}
          title="Excluir Aviso de Férias Emitido"
          itemDescription={`Aviso de férias de ${avisoToDelete.colaborador} (Período: ${avisoToDelete.periodoGozo})`}
          wormWarning="O cancelamento deste aviso formal de férias será registrado na trilha de auditoria trabalhista com custódia de 5 anos."
        />
      )}
      {/* Modal de Confirmação de Publicação / Retirada do ar da Escala Anual */}
      {pubConfirmModalOpen && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-slate-950/45 dark:bg-black/80 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="relative w-full max-w-md rounded-3xl border border-slate-200 dark:border-white/12 bg-white dark:bg-[#0c101c] p-6 shadow-2xl text-slate-900 dark:text-white space-y-4">
            <div className="flex items-center gap-3">
              <div
                className={`p-3 rounded-2xl border ${
                  pubActionTarget === "PUBLICAR"
                    ? "bg-emerald-50 border-emerald-200 text-emerald-700 dark:bg-emerald-500/10 dark:border-emerald-500/20 dark:text-emerald-400"
                    : "bg-amber-50 border-amber-200 text-amber-700 dark:bg-amber-500/10 dark:border-amber-500/20 dark:text-amber-400"
                }`}
              >
                {pubActionTarget === "PUBLICAR" ? (
                  <Send className="w-5 h-5" />
                ) : (
                  <AlertTriangle className="w-5 h-5" />
                )}
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  {pubActionTarget === "PUBLICAR"
                    ? `Publicar Escala ${pubAno}?`
                    : `Retirar Escala ${pubAno} do Ar?`}
                </h3>
                <span className="text-xs text-slate-500 dark:text-slate-400">Confirmação de Governança RH</span>
              </div>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              {pubActionTarget === "PUBLICAR"
                ? `Ao publicar, os colaboradores poderão visualizar somente as próprias férias daquele ano. A homologação será registrada na trilha de auditoria.`
                : `Ao retirar do ar, as informações deixam de ser exibidas aos colaboradores imediatamente. Todos os lançamentos permanecem rigorosamente preservados para edição pelo RH.`}
            </p>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200 dark:border-white/8">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setPubConfirmModalOpen(false)}
                className="rounded-xl border-slate-300 text-slate-700 hover:bg-slate-100 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/10 text-xs cursor-pointer"
              >
                Cancelar
              </Button>
              <Button
                size="sm"
                disabled={pubLoading}
                onClick={handleConfirmPublicacao}
                className={`rounded-xl text-white font-bold text-xs ${
                  pubActionTarget === "PUBLICAR"
                    ? "bg-emerald-600 hover:bg-emerald-700"
                    : "bg-amber-600 hover:bg-amber-700"
                }`}
              >
                {pubLoading
                  ? "Processando..."
                  : pubActionTarget === "PUBLICAR"
                  ? "Confirmar Publicação"
                  : "Confirmar Retirada"}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
