/**
 * Motor puro de gestão de Outorgas Registrais Nominais (Lei nº 8.935/1994, art. 20)
 * e Checklist de Prontidão em Produção do 7º RI.
 *
 * Browser + Server safe (não importa Prisma nem módulos `node:*`).
 */

import type { PapelRegistral } from '@/lib/cartorio-virtual/types';

export const PAPEIS_REGISTRAIS_VALIDOS = [
  'OFICIAL',
  'OFICIAL_SUBSTITUTO',
  'ESCREVENTE_AUTORIZADO',
  'CONFERENTE',
  'AUXILIAR',
  'SEM_ATRIBUICAO_REGISTRAL',
] as const satisfies readonly PapelRegistral[];

export const PAPEIS_APROVADORES_WEBRI = new Set<PapelRegistral>([
  'OFICIAL',
  'OFICIAL_SUBSTITUTO',
  'ESCREVENTE_AUTORIZADO',
]);

export const PAPEIS_GESTAO_OUTORGA = new Set(['MASTER', 'ADMIN', 'SUBSTITUTO']);
export const PAPEIS_BLOQUEADOS_OUTORGA = new Set(['RH', 'VISITANTE']);

export function normalizarPapelRegistral(raw: string | null | undefined): PapelRegistral {
  const upper = String(raw || '').trim().toUpperCase();
  if ((PAPEIS_REGISTRAIS_VALIDOS as readonly string[]).includes(upper)) {
    return upper as PapelRegistral;
  }
  return 'SEM_ATRIBUICAO_REGISTRAL';
}

export function podePapelRegistralAprovarWebri(
  papel: string | null | undefined,
  ativo: boolean,
): boolean {
  if (!ativo) return false;
  return PAPEIS_APROVADORES_WEBRI.has(normalizarPapelRegistral(papel));
}

export function canGerenciarOutorgasRegistrais(ctx: {
  papelSistema: string;
  papelRegistral?: string | null;
}): boolean {
  if (PAPEIS_GESTAO_OUTORGA.has(String(ctx.papelSistema || '').toUpperCase())) {
    return true;
  }
  const pr = String(ctx.papelRegistral || '').toUpperCase();
  return pr === 'OFICIAL' || pr === 'OFICIAL_SUBSTITUTO';
}

export interface OutorgaUsuarioItemDTO {
  id: string;
  nome: string;
  email: string;
  cargo: string | null;
  departamento: string | null;
  papelSistema: string;
  papelRegistralAtual: PapelRegistral;
  ativoRegistral: boolean;
  podeAprovarWebri: boolean;
  bloqueadoLgpd: boolean;
  observacoes: string | null;
  atribuidoPorNome: string | null;
  atualizadoEm: string | null;
}

export interface OutorgasResumoDTO {
  totalUsuarios: number;
  comOutorgaAtiva: number;
  aptosAprovarWebri: number;
  porPapel: Record<PapelRegistral, number>;
}

export type ProntidaoMarcoStatus = 'CONCLUIDO' | 'ATENCAO' | 'PENDENTE';

export interface ProntidaoMarcoDTO {
  codigo: 'outorgas' | 'modelos' | 'base_ia' | 'ciclo_real';
  titulo: string;
  status: ProntidaoMarcoStatus;
  resumo: string;
  acaoSugerida: string | null;
}

export interface ProntidaoProducaoInput {
  outorgasAprovadores: number;
  modelosNotaAtivos: number;
  normasRadarCount: number;
  iaNormasCount: number;
  iaChunksTotal: number;
  iaChunksComVetor: number;
  iaProvedorConfigurado: 'GEMINI' | 'OPENAI' | null;
  dossiesTotal: number;
  dossiesComContraditorioConfirmado: number;
  dossiesFinalizados: number;
}

export interface ProntidaoProducaoDTO {
  percentualProntidao: number;
  concluidos: number;
  totalMarcos: number;
  iaChunksTotal: number;
  iaChunksComVetor: number;
  iaProvedorConfigurado: 'GEMINI' | 'OPENAI' | null;
  marcos: ProntidaoMarcoDTO[];
}

export interface OutorgasPayloadDTO {
  usuarios: OutorgaUsuarioItemDTO[];
  resumo: OutorgasResumoDTO;
  prontidao: ProntidaoProducaoDTO;
  avisos: string[];
}

export function criarMapaPapelRegistralVazio(): Record<PapelRegistral, number> {
  return {
    OFICIAL: 0,
    OFICIAL_SUBSTITUTO: 0,
    ESCREVENTE_AUTORIZADO: 0,
    CONFERENTE: 0,
    AUXILIAR: 0,
    SEM_ATRIBUICAO_REGISTRAL: 0,
  };
}

export function avaliarProntidaoProducao(
  input: ProntidaoProducaoInput,
): ProntidaoProducaoDTO {
  const marcos: ProntidaoMarcoDTO[] = [];

  // 1. Outorgas nominais
  marcos.push({
    codigo: 'outorgas',
    titulo: 'Outorgas Nominais (Lei nº 8.935/1994, art. 20)',
    status: input.outorgasAprovadores >= 1 ? 'CONCLUIDO' : 'PENDENTE',
    resumo:
      input.outorgasAprovadores >= 1
        ? `${input.outorgasAprovadores} colaborador(es) habilitado(s) para aprovação final no WebRI.`
        : 'Nenhum colaborador habilitado ainda. Todos estão em Modo Apoio (apenas consulta).',
    acaoSugerida:
      input.outorgasAprovadores >= 1
        ? null
        : 'Atribua ao menos um Oficial, Substituto ou Escrevente Autorizado abaixo.',
  });

  // 2. Biblioteca de Modelos de Nota
  marcos.push({
    codigo: 'modelos',
    titulo: 'Biblioteca de Modelos de Nota (7º RI)',
    status: input.modelosNotaAtivos >= 1 ? 'CONCLUIDO' : 'PENDENTE',
    resumo:
      input.modelosNotaAtivos >= 1
        ? `${input.modelosNotaAtivos} cláusula(s) ativa(s) vinculada(s) a ${input.normasRadarCount} norma(s) do Radar.`
        : 'Nenhuma cláusula ativa cadastrada na biblioteca da serventia.',
    acaoSugerida:
      input.modelosNotaAtivos >= 1
        ? null
        : 'Acesse Modelos de Nota para ativar ou revisar as cláusulas padrão.',
  });

  // 3. Base Jurídica IA (busca semântica)
  let baseIaStatus: ProntidaoMarcoStatus = 'PENDENTE';
  let baseIaResumo = 'Base Jurídica IA ainda sem normas indexadas.';
  let baseIaAcao: string | null = 'Clique em "Atualizar Base Jurídica IA" para indexar a base.';

  if (input.iaNormasCount >= 1) {
    if (input.iaChunksTotal > 0 && input.iaChunksComVetor >= input.iaChunksTotal) {
      baseIaStatus = 'CONCLUIDO';
      baseIaResumo = `${input.iaNormasCount} norma(s) e ${input.iaChunksComVetor}/${input.iaChunksTotal} trecho(s) com busca semântica ativa.`;
      baseIaAcao = null;
    } else {
      baseIaStatus = 'ATENCAO';
      const provedorInfo = input.iaProvedorConfigurado
        ? `Provedor ${input.iaProvedorConfigurado} disponível.`
        : 'Nenhuma chave de IA detectada neste ambiente (executável na produção Vercel).';
      baseIaResumo = `${input.iaNormasCount} norma(s) carregada(s), mas ${input.iaChunksComVetor}/${input.iaChunksTotal} trecho(s) pronto(s) para busca inteligente. ${provedorInfo}`;
      baseIaAcao =
        'Use o botão "Atualizar Base Jurídica IA" para ativar a busca semântica completa.';
    }
  }

  marcos.push({
    codigo: 'base_ia',
    titulo: 'Base Jurídica IA com Busca Semântica',
    status: baseIaStatus,
    resumo: baseIaResumo,
    acaoSugerida: baseIaAcao,
  });

  // 4. Primeiro ciclo completo
  let cicloStatus: ProntidaoMarcoStatus = 'PENDENTE';
  let cicloResumo = 'Nenhum dossiê iniciado ainda na Mesa de Qualificação.';
  let cicloAcao: string | null = 'Abra um protocolo real na Mesa de Qualificação para validar o fluxo completo.';

  if (input.dossiesComContraditorioConfirmado >= 1 && input.dossiesFinalizados >= 1) {
    cicloStatus = 'CONCLUIDO';
    cicloResumo = `${input.dossiesFinalizados} dossiê(s) concluído(s) ou devolvido(s) com contraditório confirmado (${input.dossiesTotal} no total).`;
    cicloAcao = null;
  } else if (input.dossiesTotal >= 1) {
    cicloStatus = 'ATENCAO';
    cicloResumo = `${input.dossiesTotal} dossiê(s) em acompanhamento (${input.dossiesComContraditorioConfirmado} com contraditório confirmado · ${input.dossiesFinalizados} finalizado(s)).`;
    cicloAcao =
      'Conclua um protocolo real confirmando o contraditório no WebRI e registrando a decisão final ou Nota Devolutiva.';
  }

  marcos.push({
    codigo: 'ciclo_real',
    titulo: 'Primeiro Ciclo Completo de Qualificação',
    status: cicloStatus,
    resumo: cicloResumo,
    acaoSugerida: cicloAcao,
  });

  const concluidos = marcos.filter((m) => m.status === 'CONCLUIDO').length;
  const totalMarcos = marcos.length;

  return {
    percentualProntidao: Math.round((concluidos / totalMarcos) * 100),
    concluidos,
    totalMarcos,
    iaChunksTotal: input.iaChunksTotal,
    iaChunksComVetor: input.iaChunksComVetor,
    iaProvedorConfigurado: input.iaProvedorConfigurado,
    marcos,
  };
}
