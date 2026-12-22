/**
 * Rótulos em português e classificação dos 3 pilares do Aprenda Mais:
 * 1) Estudar (trilhas e capacitação contínua)
 * 2) Reciclagem (revisão de temas já concluídos / arquivo)
 * 3) Novidades Jurídicas Cartorárias (CNJ, CGJ-SP, legislação registral e fiscal)
 */
import type { TemaHubCardDTO } from './temas';

export const TEMA_CATEGORIA_LABELS: Record<string, string> = {
  FISCAL: 'Fiscal & Tributário',
  REGISTRAL: 'Registral',
  NORMATIVO_CNJ_CGJ: 'Normativo CNJ / CGJ-SP',
  TECNOLOGIA: 'Tecnologia & Sistemas',
  LGPD_SEGURANCA: 'LGPD & Segurança',
  ATENDIMENTO: 'Atendimento & Balcão',
  GESTAO_PESSOAS: 'Gestão de Pessoas',
  OUTRO: 'Estudos Gerais',
};

export const TEMA_IMPACTO_LABELS: Record<string, string> = {
  ALTO: 'Alto',
  MEDIO: 'Médio',
  BAIXO: 'Baixo',
};

export const TEMA_STATUS_LABELS: Record<string, string> = {
  RASCUNHO: 'Rascunho',
  EM_REVISAO: 'Em revisão',
  PUBLICADO: 'Publicado',
  ARQUIVADO: 'Arquivado',
};

export const NORMA_ESFERA_LABELS: Record<string, string> = {
  CNJ: 'CNJ',
  CORREGEDORIA: 'Corregedoria / CGJ-SP',
  ESTADUAL: 'Estadual (SP)',
  FEDERAL: 'Federal',
  MUNICIPAL: 'Municipal',
};

export const NORMA_STATUS_LABELS: Record<string, string> = {
  VALIDADO: 'Validada',
  A_VALIDAR: 'A validar',
  REVOGADO: 'Revogada',
};

export const NORMA_TIPO_LABELS: Record<string, string> = {
  EC: 'Emenda Constitucional',
  LC: 'Lei Complementar',
  RESOLUCAO_SENADO: 'Resolução do Senado',
  IN_RFB: 'Instrução Normativa RFB',
  PORTARIA_RFB: 'Portaria RFB',
  RESOLUCAO_CGIBS: 'Resolução CGIBS',
  NT_NFSE: 'Nota Técnica NFS-e',
  LEI_SP: 'Lei Estadual (SP)',
  LEI_MUNICIPAL_SP: 'Lei Municipal (SP)',
  PROVIMENTO_CGJSP: 'Provimento CGJ-SP',
  PROVIMENTO_CNJ: 'Provimento CNJ',
  COMUNICADO_ANOREG: 'Comunicado ANOREG/SP',
  COMUNICADO_ARISP: 'Comunicado ARISP',
  COMUNICADO_CGJSP: 'Comunicado CGJ-SP',
  ITN_ONR: 'Instrução Técnica ONR (ITN)',
  DECISAO_STF_STJ: 'Decisão STF / STJ',
  OUTRO: 'Outro',
};

export const RADAR_SOURCE_LABELS: Record<string, string> = {
  EC_132_2023: 'EC 132/2023',
  LC_214_2025: 'LC 214/2025',
  LEI_SP_11331_2002: 'Lei SP 11.331/2002',
  PORTAL_NFSE_GOVBR: 'Portal NFS-e',
};

export function formatRadarSourcesList(raw: string): string {
  const parts = raw
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length === 0) return raw;
  return parts.map((key) => RADAR_SOURCE_LABELS[key] ?? key).join(' · ');
}

export function formatNormaTipo(tipo: string): string {
  return NORMA_TIPO_LABELS[tipo] ?? tipo;
}

export function formatTemaCategoria(categoria: string): string {
  return TEMA_CATEGORIA_LABELS[categoria] ?? categoria;
}

export function formatTemaImpacto(impacto: string): string {
  return TEMA_IMPACTO_LABELS[impacto] ?? impacto;
}

export function formatTemaStatus(status: string): string {
  return TEMA_STATUS_LABELS[status] ?? status;
}

export function formatNormaEsfera(esfera: string): string {
  return NORMA_ESFERA_LABELS[esfera] ?? esfera;
}

export function formatNormaStatus(status: string): string {
  return NORMA_STATUS_LABELS[status] ?? status;
}

export function isJuridicoCartorarioCategoria(categoria: string): boolean {
  return (
    categoria === 'REGISTRAL' ||
    categoria === 'NORMATIVO_CNJ_CGJ' ||
    categoria === 'FISCAL'
  );
}

export interface HubNormaSummary {
  id: string;
  titulo: string;
  orgao: string;
  esfera: string;
  ementa: string;
  status: string;
  fonteUrl: string;
  dataPublicacao: string | null;
}

export interface HubPillarsClassification {
  paraEstudar: TemaHubCardDTO[];
  pendentesOuNovosCount: number;
  reciclagemTemas: TemaHubCardDTO[];
  novidadesJuridicasTemas: TemaHubCardDTO[];
  novidadesJuridicasNormas: HubNormaSummary[];
}

const STUDY_ORDER: Record<TemaHubCardDTO['cienciaStatus'], number> = {
  PENDENTE: 0,
  DISPENSADA: 1,
  CIENTE: 2,
};

const ESFERA_PRIORITY: Record<string, number> = {
  CNJ: 0,
  CORREGEDORIA: 1,
  ESTADUAL: 2,
  FEDERAL: 3,
  MUNICIPAL: 4,
};

export function classifyHubPillars(params: {
  temas: TemaHubCardDTO[];
  arquivados: TemaHubCardDTO[];
  normas: HubNormaSummary[];
}): HubPillarsClassification {
  const paraEstudar = [...params.temas].sort(
    (a, b) => STUDY_ORDER[a.cienciaStatus] - STUDY_ORDER[b.cienciaStatus]
  );

  const pendentesOuNovosCount = params.temas.filter(
    (t) => t.cienciaStatus !== 'CIENTE'
  ).length;

  const concluidos = params.temas.filter((t) => t.cienciaStatus === 'CIENTE');
  const reciclagemTemas = [...concluidos, ...params.arquivados];

  const novidadesJuridicasTemas = params.temas.filter((t) =>
    isJuridicoCartorarioCategoria(t.categoria)
  );

  const novidadesJuridicasNormas = params.normas
    .filter((n) => n.status !== 'REVOGADO')
    .sort((a, b) => {
      const dateA = a.dataPublicacao ?? '';
      const dateB = b.dataPublicacao ?? '';
      if (dateA !== dateB) return dateB.localeCompare(dateA);
      return (ESFERA_PRIORITY[a.esfera] ?? 9) - (ESFERA_PRIORITY[b.esfera] ?? 9);
    });

  return {
    paraEstudar,
    pendentesOuNovosCount,
    reciclagemTemas,
    novidadesJuridicasTemas,
    novidadesJuridicasNormas,
  };
}
