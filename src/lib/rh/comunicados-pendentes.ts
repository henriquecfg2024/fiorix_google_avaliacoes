import type { AuditEntry } from "@/components/rh/ComunicadoAuditModal";
import { escapeCsvCell } from "@/lib/security/csv-escape";

export interface ComunicadoPendenteSource {
  id: string;
  titulo: string;
  data: string;
  status: "PUBLICADO" | "ARQUIVADO" | "EXCLUIDO";
  total: number;
  ciencias: number;
  auditorias?: AuditEntry[];
}

export interface PendenciaComunicadoDetalhe {
  comunicadoId: string;
  comunicadoTitulo: string;
  comunicadoData: string;
  visualizou: boolean;
}

export interface ColaboradorPendenteResumo {
  key: string;
  colaboradorNome: string;
  setor: string;
  email: string;
  totalPendencias: number;
  totalVisualizadosSemConfirmar: number;
  comunicados: PendenciaComunicadoDetalhe[];
}

export interface ResumoComunicadosPendentes {
  totalPendencias: number;
  totalColaboradores: number;
  totalComunicadosComPendencia: number;
  setores: string[];
  comunicadosOpcoes: Array<{
    id: string;
    titulo: string;
    data: string;
    pendentesCount: number;
  }>;
  colaboradores: ColaboradorPendenteResumo[];
  hasDadosPendentesSemAuditoria: boolean;
}

export interface ComunicadosPendentesFilters {
  comunicadoId?: string;
  setor?: string;
  busca?: string;
  statusVisualizacao?: "TODOS" | "VISUALIZOU" | "NAO_VISUALIZOU";
}

function isPendenciaAtiva(entry: AuditEntry): boolean {
  return !entry.dataCiencia || entry.dataCiencia === "Pendente";
}

function normalizeText(value: string): string {
  return value.trim().toLowerCase();
}

/**
 * Consolida pendências nominais de ciência agrupadas por colaborador
 * considerando estritamente comunicados vigentes (`PUBLICADO`).
 */
export function buildResumoComunicadosPendentes(
  comunicados: ComunicadoPendenteSource[],
  filters?: ComunicadosPendentesFilters
): ResumoComunicadosPendentes {
  const publicados = comunicados.filter((c) => c.status === "PUBLICADO");
  const setoresSet = new Set<string>();
  const comunicadosComPendenciaIds = new Set<string>();
  let hasDadosPendentesSemAuditoria = false;

  const comunicadosOpcoes = publicados.map((c) => {
    const auditorias = c.auditorias || [];
    const pendentesAudit = auditorias.filter(isPendenciaAtiva);
    const esperadoPendentes = Math.max(0, (c.total || 0) - (c.ciencias || 0));

    if (esperadoPendentes > 0 && auditorias.length === 0) {
      hasDadosPendentesSemAuditoria = true;
    }

    for (const entry of pendentesAudit) {
      setoresSet.add((entry.setor || "Geral").trim() || "Geral");
    }

    const pendentesCount = auditorias.length > 0 ? pendentesAudit.length : esperadoPendentes;
    if (pendentesCount > 0) {
      comunicadosComPendenciaIds.add(c.id);
    }

    return {
      id: c.id,
      titulo: c.titulo,
      data: c.data,
      pendentesCount,
    };
  });

  const comunicadoFilter = filters?.comunicadoId?.trim();
  const comunicadosFiltrados =
    comunicadoFilter && comunicadoFilter !== "TODOS"
      ? publicados.filter((c) => c.id === comunicadoFilter)
      : publicados;

  const agrupado = new Map<string, ColaboradorPendenteResumo>();

  for (const comunicado of comunicadosFiltrados) {
    for (const entry of comunicado.auditorias || []) {
      if (!isPendenciaAtiva(entry)) continue;

      const nome = (entry.colaboradorNome || entry.email || "Colaborador sem nome").trim();
      const email = (entry.email || "").trim();
      const setor = (entry.setor || "Geral").trim() || "Geral";
      const key = (email || nome).toLowerCase();

      let atual = agrupado.get(key);
      if (!atual) {
        atual = {
          key,
          colaboradorNome: nome,
          setor,
          email,
          totalPendencias: 0,
          totalVisualizadosSemConfirmar: 0,
          comunicados: [],
        };
        agrupado.set(key, atual);
      }

      const jaTemComunicado = atual.comunicados.some((item) => item.comunicadoId === comunicado.id);
      if (jaTemComunicado) continue;

      const visualizou = Boolean(entry.visualizou);
      atual.comunicados.push({
        comunicadoId: comunicado.id,
        comunicadoTitulo: comunicado.titulo,
        comunicadoData: comunicado.data,
        visualizou,
      });
      atual.totalPendencias = atual.comunicados.length;
      if (visualizou) {
        atual.totalVisualizadosSemConfirmar += 1;
      }
    }
  }

  const setorFilter = filters?.setor?.trim();
  const statusVis = filters?.statusVisualizacao || "TODOS";
  const buscaNorm = filters?.busca ? normalizeText(filters.busca) : "";

  const colaboradores: ColaboradorPendenteResumo[] = [];

  for (const colab of agrupado.values()) {
    if (setorFilter && setorFilter !== "TODOS" && colab.setor !== setorFilter) {
      continue;
    }

    const comunicadosVis =
      statusVis === "VISUALIZOU"
        ? colab.comunicados.filter((item) => item.visualizou)
        : statusVis === "NAO_VISUALIZOU"
        ? colab.comunicados.filter((item) => !item.visualizou)
        : colab.comunicados;

    if (comunicadosVis.length === 0) {
      continue;
    }

    if (buscaNorm) {
      const matchColab =
        normalizeText(colab.colaboradorNome).includes(buscaNorm) ||
        normalizeText(colab.setor).includes(buscaNorm) ||
        normalizeText(colab.email).includes(buscaNorm) ||
        comunicadosVis.some((item) => normalizeText(item.comunicadoTitulo).includes(buscaNorm));

      if (!matchColab) {
        continue;
      }
    }

    const totalVisualizadosSemConfirmar = comunicadosVis.filter((item) => item.visualizou).length;
    colaboradores.push({
      ...colab,
      comunicados: comunicadosVis,
      totalPendencias: comunicadosVis.length,
      totalVisualizadosSemConfirmar,
    });
  }

  colaboradores.sort((a, b) => {
    if (b.totalPendencias !== a.totalPendencias) {
      return b.totalPendencias - a.totalPendencias;
    }
    return a.colaboradorNome.localeCompare(b.colaboradorNome, "pt-BR");
  });

  const totalPendencias = colaboradores.reduce((acc, colab) => acc + colab.comunicados.length, 0);

  return {
    totalPendencias,
    totalColaboradores: colaboradores.length,
    totalComunicadosComPendencia: comunicadosComPendenciaIds.size,
    setores: Array.from(setoresSet).sort((a, b) => a.localeCompare(b, "pt-BR")),
    comunicadosOpcoes,
    colaboradores,
    hasDadosPendentesSemAuditoria,
  };
}

/**
 * Gera CSV nominal de colaboradores com ciências pendentes protegido contra CSV injection.
 */
export function buildComunicadosPendentesCsv(colaboradores: ColaboradorPendenteResumo[]): string {
  const header = "Nome,Setor,Email,Qtd Pendencias,Comunicados Pendentes,Status Visualizacao";
  const rows = colaboradores.map((colab) => {
    const titulos = colab.comunicados.map((c) => c.comunicadoTitulo).join(" | ");
    const naoAbriu = colab.totalPendencias - colab.totalVisualizadosSemConfirmar;
    const statusVisualizacao =
      colab.totalVisualizadosSemConfirmar === colab.totalPendencias
        ? `Visualizou sem confirmar (${colab.totalVisualizadosSemConfirmar}/${colab.totalPendencias})`
        : colab.totalVisualizadosSemConfirmar === 0
        ? `Não abriu (${naoAbriu}/${colab.totalPendencias})`
        : `${colab.totalVisualizadosSemConfirmar} visualizado(s), ${naoAbriu} não aberto(s)`;

    return [
      escapeCsvCell(colab.colaboradorNome),
      escapeCsvCell(colab.setor),
      escapeCsvCell(colab.email),
      escapeCsvCell(colab.totalPendencias),
      escapeCsvCell(titulos),
      escapeCsvCell(statusVisualizacao),
    ].join(",");
  });

  return [header, ...rows].join("\n");
}

export interface ConfirmacaoComunicadoDetalhe {
  comunicadoId: string;
  comunicadoTitulo: string;
  comunicadoData: string;
  dataCiencia: string;
  comprovanteHash?: string;
}

export interface ColaboradorConfirmadoResumo {
  key: string;
  colaboradorNome: string;
  setor: string;
  email: string;
  totalConfirmadas: number;
  comunicados: ConfirmacaoComunicadoDetalhe[];
}

export interface AdesaoPorComunicado {
  id: string;
  titulo: string;
  data: string;
  confirmadas: number;
  total: number;
  percentual: number;
}

export interface ResumoComunicadosConfirmados {
  totalConfirmadas: number;
  totalEsperado: number;
  taxaGeralPercent: number;
  totalColaboradores: number;
  setores: string[];
  adesaoPorComunicado: AdesaoPorComunicado[];
  colaboradores: ColaboradorConfirmadoResumo[];
}

export interface ComunicadosConfirmadosFilters {
  comunicadoId?: string;
  setor?: string;
  busca?: string;
}

/**
 * Consolida adesão por comunicado e ciências confirmadas agrupadas por colaborador
 * considerando estritamente comunicados vigentes (`PUBLICADO`).
 */
export function buildResumoComunicadosConfirmados(
  comunicados: ComunicadoPendenteSource[],
  filters?: ComunicadosConfirmadosFilters
): ResumoComunicadosConfirmados {
  const publicados = comunicados.filter((c) => c.status === "PUBLICADO");
  const setoresSet = new Set<string>();

  const adesaoPorComunicado: AdesaoPorComunicado[] = publicados
    .map((c) => {
      const auditorias = c.auditorias || [];
      const confirmadasAudit = auditorias.filter((entry) => !isPendenciaAtiva(entry));
      const confirmadas = auditorias.length > 0 ? confirmadasAudit.length : c.ciencias || 0;
      const total = Math.max(c.total || 0, auditorias.length);
      const percentual = total > 0 ? Math.min(100, Math.round((confirmadas / total) * 100)) : 0;

      for (const entry of confirmadasAudit) {
        setoresSet.add((entry.setor || "Geral").trim() || "Geral");
      }

      return {
        id: c.id,
        titulo: c.titulo,
        data: c.data,
        confirmadas,
        total,
        percentual,
      };
    })
    .sort((a, b) => b.percentual - a.percentual || b.confirmadas - a.confirmadas);

  const totalConfirmadas = adesaoPorComunicado.reduce((acc, item) => acc + item.confirmadas, 0);
  const totalEsperado = adesaoPorComunicado.reduce((acc, item) => acc + item.total, 0);
  const taxaGeralPercent =
    totalEsperado > 0 ? Math.min(100, Math.round((totalConfirmadas / totalEsperado) * 100)) : 0;

  const comunicadoFilter = filters?.comunicadoId?.trim();
  const comunicadosFiltrados =
    comunicadoFilter && comunicadoFilter !== "TODOS"
      ? publicados.filter((c) => c.id === comunicadoFilter)
      : publicados;

  const agrupado = new Map<string, ColaboradorConfirmadoResumo>();

  for (const comunicado of comunicadosFiltrados) {
    for (const entry of comunicado.auditorias || []) {
      if (isPendenciaAtiva(entry)) continue;

      const nome = (entry.colaboradorNome || entry.email || "Colaborador sem nome").trim();
      const email = (entry.email || "").trim();
      const setor = (entry.setor || "Geral").trim() || "Geral";
      const key = (email || nome).toLowerCase();

      let atual = agrupado.get(key);
      if (!atual) {
        atual = {
          key,
          colaboradorNome: nome,
          setor,
          email,
          totalConfirmadas: 0,
          comunicados: [],
        };
        agrupado.set(key, atual);
      }

      if (atual.comunicados.some((item) => item.comunicadoId === comunicado.id)) {
        continue;
      }

      atual.comunicados.push({
        comunicadoId: comunicado.id,
        comunicadoTitulo: comunicado.titulo,
        comunicadoData: comunicado.data,
        dataCiencia: entry.dataCiencia,
        comprovanteHash: entry.comprovanteHash,
      });
      atual.totalConfirmadas = atual.comunicados.length;
    }
  }

  const setorFilter = filters?.setor?.trim();
  const buscaNorm = filters?.busca ? normalizeText(filters.busca) : "";
  const colaboradores: ColaboradorConfirmadoResumo[] = [];

  for (const colab of agrupado.values()) {
    if (setorFilter && setorFilter !== "TODOS" && colab.setor !== setorFilter) {
      continue;
    }

    if (buscaNorm) {
      const matchColab =
        normalizeText(colab.colaboradorNome).includes(buscaNorm) ||
        normalizeText(colab.setor).includes(buscaNorm) ||
        normalizeText(colab.email).includes(buscaNorm) ||
        colab.comunicados.some((item) =>
          normalizeText(item.comunicadoTitulo).includes(buscaNorm)
        );
      if (!matchColab) continue;
    }

    colaboradores.push(colab);
  }

  colaboradores.sort((a, b) => {
    if (b.totalConfirmadas !== a.totalConfirmadas) {
      return b.totalConfirmadas - a.totalConfirmadas;
    }
    return a.colaboradorNome.localeCompare(b.colaboradorNome, "pt-BR");
  });

  return {
    totalConfirmadas,
    totalEsperado,
    taxaGeralPercent,
    totalColaboradores: colaboradores.length,
    setores: Array.from(setoresSet).sort((a, b) => a.localeCompare(b, "pt-BR")),
    adesaoPorComunicado,
    colaboradores,
  };
}

/**
 * Gera CSV nominal de colaboradores com ciências confirmadas protegido contra CSV injection.
 */
export function buildComunicadosConfirmadosCsv(
  colaboradores: ColaboradorConfirmadoResumo[]
): string {
  const header = "Nome,Setor,Email,Qtd Confirmadas,Comunicados Confirmados";
  const rows = colaboradores.map((colab) => {
    const titulos = colab.comunicados
      .map((c) => `${c.comunicadoTitulo} (${c.dataCiencia})`)
      .join(" | ");

    return [
      escapeCsvCell(colab.colaboradorNome),
      escapeCsvCell(colab.setor),
      escapeCsvCell(colab.email),
      escapeCsvCell(colab.totalConfirmadas),
      escapeCsvCell(titulos),
    ].join(",");
  });

  return [header, ...rows].join("\n");
}
