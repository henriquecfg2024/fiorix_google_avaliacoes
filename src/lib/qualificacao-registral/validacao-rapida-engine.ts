/**
 * Motor puro da Mesa de Validação Final Rápida do Escrevente Autorizado (Fase 3).
 *
 * Guia a validação final obrigatória em 3 passos lado a lado com o PDF e a imagem .KEN:
 *  1) Conferência visual do PDF original e da matrícula (.KEN);
 *  2) Confirmação do Contraditório, CNIB e Constrijud ao vivo no WebRI;
 *  3) Decisão final (Aprovar para WebRI, Enviar p/ Aprovação ou Registrar Nota Devolutiva).
 *
 * Browser + Server safe (não importa Prisma nem módulos `node:*`).
 * Espelha exatamente as travas do servidor (`/api/qualificacao-registral/gate`).
 */

import type {
  ChecklistItemQualificacao,
  ExigenciaNotaDTO,
  StatusCanonicoQualificacao,
} from '@/lib/qualificacao-registral/dossie-workspace';
import type { PreAnaliseResultadoDTO } from '@/lib/qualificacao-registral/pre-analise-engine';

export type ValidacaoRapidaPassoStatus = 'OK' | 'PENDENTE' | 'ALERTA';

export type ValidacaoRapidaRecomendacao =
  | 'APROVAR_WEBRI'
  | 'EMITIR_NOTA'
  | 'CONFERENCIA_VISUAL'
  | 'AGUARDANDO_ANALISE';

export interface ValidacaoRapidaPassoDTO {
  numero: 1 | 2 | 3;
  codigo: 'conferencia_visual_ken' | 'contraditorio_webri' | 'decisao_final';
  titulo: string;
  descricao: string;
  concluido: boolean;
  status: ValidacaoRapidaPassoStatus;
  alertaTexto: string | null;
}

export interface ValidacaoRapidaResumoDTO {
  recomendacao: ValidacaoRapidaRecomendacao;
  recomendacaoLabel: string;
  recomendacaoDescricao: string;
  passos: [ValidacaoRapidaPassoDTO, ValidacaoRapidaPassoDTO, ValidacaoRapidaPassoDTO];
  passosConcluidos: number;
  totalPassos: 3;
  percentualProgresso: number;
  podeAprovarWebri: boolean;
  bloqueiosAprovacao: string[];
  podeEnviarParaAprovacao: boolean;
  podeEmitirNota: boolean;
  bloqueiosNota: string[];
  jaFinalizado: boolean;
  metricas: {
    checklistOk: number;
    checklistPendentes: number;
    checklistImpeditivos: number;
    checklistTotal: number;
    exigenciasAtivas: number;
    atosPrevistos: number;
  };
}

export function avaliarProntidaoValidacaoFinal(params: {
  dossieIniciado: boolean;
  statusCanonico: StatusCanonicoQualificacao | null | undefined;
  canHomologar: boolean;
  contraditorioAoVivoConfirmado: boolean;
  webriSemaforo: 'VERDE' | 'AMARELO' | 'VERMELHO' | null | undefined;
  kenVisualConfirmado: boolean;
  checklist: readonly ChecklistItemQualificacao[];
  exigencias: readonly ExigenciaNotaDTO[];
  temMinutaPrincipal: boolean;
  atosPrevistosCount?: number;
  preAnalise: Pick<
    PreAnaliseResultadoDTO,
    'veredito' | 'exigenciasSugeridas' | 'atosSugeridos'
  > | null;
}): ValidacaoRapidaResumoDTO {
  const status = String(params.statusCanonico || '').toUpperCase();
  const jaFinalizado =
    status === 'HOMOLOGADO_PARA_WEBRI' ||
    status === 'CONCLUIDO_WEBRI' ||
    status === 'DEVOLVIDO_NOTA';

  const checklistTotal = params.checklist.length;
  const checklistOk = params.checklist.filter((i) => i.status === 'OK').length;
  const checklistImpeditivos = params.checklist.filter(
    (i) => i.status === 'IMPEDITIVO',
  ).length;
  const checklistPendentes = params.checklist.filter(
    (i) => i.status === 'PENDENTE',
  ).length;

  const exigenciasAtivas = params.exigencias.filter(
    (e) => (e.statusReexame ?? 'PENDENTE') === 'PENDENTE',
  ).length;

  const atosPrevistos =
    params.atosPrevistosCount ?? params.preAnalise?.atosSugeridos?.length ?? 0;

  // Passo 1 — Conferência visual do PDF e da matrícula (.KEN)
  const alertaVisual =
    params.preAnalise?.veredito === 'PENDENTE_CONFERENCIA_VISUAL' &&
    !params.kenVisualConfirmado
      ? 'A pré-análise apontou desatualização, dado inválido ou falha de leitura. Confira o PDF e a imagem .KEN com atenção.'
      : null;

  const passo1: ValidacaoRapidaPassoDTO = {
    numero: 1,
    codigo: 'conferencia_visual_ken',
    titulo: 'Conferir PDF original e imagem da matrícula (.KEN)',
    descricao:
      'Compare nomes, CPF/CNPJ, frações, assinaturas e os últimos atos assentados na matrícula.',
    concluido: params.kenVisualConfirmado || jaFinalizado,
    status:
      params.kenVisualConfirmado || jaFinalizado
        ? 'OK'
        : alertaVisual
          ? 'ALERTA'
          : 'PENDENTE',
    alertaTexto: jaFinalizado ? null : alertaVisual,
  };

  // Passo 2 — Contraditório ao vivo no WebRI
  let passo2Status: ValidacaoRapidaPassoStatus = 'PENDENTE';
  let passo2Alerta: string | null = null;
  if (params.webriSemaforo === 'VERMELHO') {
    passo2Status = 'ALERTA';
    passo2Alerta =
      'O WebRI ao vivo sinalizou pendência de prioridade anterior, ônus ou bloqueio ativo nesta matrícula. Confira na aba Contrad. antes de confirmar.';
  } else if (params.webriSemaforo === 'AMARELO' && !params.contraditorioAoVivoConfirmado) {
    passo2Status = 'ALERTA';
    passo2Alerta =
      'O WebRI ao vivo sinalizou ponto de atenção. Revise na aba Contrad. antes de confirmar.';
  } else if (params.contraditorioAoVivoConfirmado || jaFinalizado) {
    passo2Status = 'OK';
  }

  const passo2: ValidacaoRapidaPassoDTO = {
    numero: 2,
    codigo: 'contraditorio_webri',
    titulo: 'Confirmar Contraditório, CNIB e Constrijud ao vivo no WebRI',
    descricao:
      'Elimina a janela horária do robô SiplanIA e valida prioridade e sequência real dos atos.',
    concluido: params.contraditorioAoVivoConfirmado || jaFinalizado,
    status: passo2Status,
    alertaTexto: jaFinalizado ? null : passo2Alerta,
  };

  // Passo 3 — Decisão final do escrevente autorizado
  const passo3: ValidacaoRapidaPassoDTO = {
    numero: 3,
    codigo: 'decisao_final',
    titulo: 'Registrar decisão final do escrevente autorizado',
    descricao:
      'Aprove para lavratura no WebRI (com código de autenticidade SHA-256) ou registre a Nota Devolutiva.',
    concluido: jaFinalizado,
    status: jaFinalizado ? 'OK' : 'PENDENTE',
    alertaTexto: null,
  };

  const bloqueiosAprovacao: string[] = [];
  if (!params.dossieIniciado) {
    bloqueiosAprovacao.push('Inicie ou assuma a conferência do protocolo antes de aprovar.');
  }
  if (!params.canHomologar) {
    bloqueiosAprovacao.push(
      'Seu perfil está em Modo Apoio (sem outorga registral para aprovação final).',
    );
  }
  if (!params.kenVisualConfirmado) {
    bloqueiosAprovacao.push('Confirme o Passo 1 (conferência visual do PDF e da matrícula .KEN).');
  }
  if (!params.contraditorioAoVivoConfirmado) {
    bloqueiosAprovacao.push(
      'Confirme o Passo 2 (Contraditório, CNIB e Constrijud ao vivo no WebRI).',
    );
  }
  if (checklistImpeditivos > 0) {
    bloqueiosAprovacao.push(
      `Existem ${checklistImpeditivos} item(ns) impeditivo(s) no checklist registral.`,
    );
  }
  if (!params.temMinutaPrincipal) {
    bloqueiosAprovacao.push(
      'Nenhuma minuta de ato disponível para vincular o código de autenticidade.',
    );
  }

  const podeAprovarWebri = !jaFinalizado && bloqueiosAprovacao.length === 0;
  const podeEnviarParaAprovacao =
    params.dossieIniciado &&
    !jaFinalizado &&
    !params.canHomologar &&
    params.kenVisualConfirmado &&
    params.contraditorioAoVivoConfirmado &&
    checklistImpeditivos === 0;

  const bloqueiosNota: string[] = [];
  if (
    exigenciasAtivas === 0 &&
    (params.preAnalise?.exigenciasSugeridas.length ?? 0) === 0
  ) {
    bloqueiosNota.push('Adicione ao menos uma exigência para emitir a Nota Devolutiva.');
  }
  const podeEmitirNota = !jaFinalizado && exigenciasAtivas > 0;

  // Recomendação objetiva para guiar o escrevente
  let recomendacao: ValidacaoRapidaRecomendacao = 'AGUARDANDO_ANALISE';
  let recomendacaoLabel = 'Aguardando pré-análise';
  let recomendacaoDescricao =
    'Execute a pré-análise Título × Matrícula ou revise as abas para orientar a decisão final.';

  if (params.preAnalise?.veredito === 'PENDENTE_CONFERENCIA_VISUAL') {
    recomendacao = 'CONFERENCIA_VISUAL';
    recomendacaoLabel = 'Conferência visual recomendada';
    recomendacaoDescricao =
      'Há alerta que exige leitura direta do PDF original e da imagem .KEN antes de decidir.';
  } else if (
    exigenciasAtivas > 0 ||
    checklistImpeditivos > 0 ||
    params.preAnalise?.veredito === 'EXIGENCIAS_DETECTADAS' ||
    params.preAnalise?.veredito === 'BLOQUEIO_PRIORIDADE_OU_ONUS'
  ) {
    recomendacao = 'EMITIR_NOTA';
    recomendacaoLabel =
      exigenciasAtivas === 0 &&
      checklistImpeditivos === 0 &&
      params.preAnalise?.veredito === 'BLOQUEIO_PRIORIDADE_OU_ONUS'
        ? 'Pendências para conferir'
        : 'Indício de Nota Devolutiva';
    recomendacaoDescricao =
      'Foram identificadas pendências de prioridade, ônus ou exigências. Confira a observação abaixo antes de aprovar ou devolver ao apresentante.';
  } else if (params.preAnalise?.veredito === 'APTO_PARA_REVISAO') {
    recomendacao = 'APROVAR_WEBRI';
    recomendacaoLabel = 'Pronto para validação final';
    recomendacaoDescricao =
      'Nenhum impedimento crítico detectado automaticamente. Conclua os passos 1 e 2 para aprovar.';
  }

  const passos: [
    ValidacaoRapidaPassoDTO,
    ValidacaoRapidaPassoDTO,
    ValidacaoRapidaPassoDTO,
  ] = [passo1, passo2, passo3];
  const passosConcluidos = passos.filter((p) => p.concluido).length;

  return {
    recomendacao,
    recomendacaoLabel,
    recomendacaoDescricao,
    passos,
    passosConcluidos,
    totalPassos: 3,
    percentualProgresso: Math.round((passosConcluidos / 3) * 100),
    podeAprovarWebri,
    bloqueiosAprovacao,
    podeEnviarParaAprovacao,
    podeEmitirNota,
    bloqueiosNota,
    jaFinalizado,
    metricas: {
      checklistOk,
      checklistPendentes,
      checklistImpeditivos,
      checklistTotal,
      exigenciasAtivas,
      atosPrevistos,
    },
  };
}
