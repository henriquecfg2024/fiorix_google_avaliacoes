/**
 * Contratos e helpers puros do Dossiê de Qualificação Registral (browser + server safe).
 * Não importa módulos exclusivos de Node (`node:crypto`, `prisma`, etc.).
 */

export type StatusCanonicoQualificacao =
  | 'AGUARDANDO_QUALIFICACAO'
  | 'EM_QUALIFICACAO'
  | 'PENDENTE_CONFERENCIA_VISUAL'
  | 'BLOQUEADO_AGUARDANDO_QUALIFICADOR'
  | 'HOMOLOGADO_PARA_WEBRI'
  | 'DEVOLVIDO_NOTA'
  | 'CONCLUIDO_WEBRI';

export const STATUS_CANONICOS_QUALIFICACAO: readonly StatusCanonicoQualificacao[] = [
  'AGUARDANDO_QUALIFICACAO',
  'EM_QUALIFICACAO',
  'PENDENTE_CONFERENCIA_VISUAL',
  'BLOQUEADO_AGUARDANDO_QUALIFICADOR',
  'HOMOLOGADO_PARA_WEBRI',
  'DEVOLVIDO_NOTA',
  'CONCLUIDO_WEBRI',
] as const;

export const STATUS_PERMITIDOS_DESISTENCIA: readonly StatusCanonicoQualificacao[] = [
  'EM_QUALIFICACAO',
  'PENDENTE_CONFERENCIA_VISUAL',
  'BLOQUEADO_AGUARDANDO_QUALIFICADOR',
] as const;

export const STATUS_PERMITIDOS_ESTORNO_CONFERIDO: readonly StatusCanonicoQualificacao[] = [
  'HOMOLOGADO_PARA_WEBRI',
  'CONCLUIDO_WEBRI',
] as const;

export const STATUS_PERMITIDOS_ESTORNO_EXIGENCIAS: readonly StatusCanonicoQualificacao[] = [
  'DEVOLVIDO_NOTA',
] as const;

export const STATUS_EDITAVEIS_SEM_GATE: readonly StatusCanonicoQualificacao[] = [
  'EM_QUALIFICACAO',
  'PENDENTE_CONFERENCIA_VISUAL',
  'BLOQUEADO_AGUARDANDO_QUALIFICADOR',
  'DEVOLVIDO_NOTA',
  'CONCLUIDO_WEBRI',
] as const;

export type AbaOperacionalFila =
  | 'todos'
  | 'sem_qualificacao'
  | 'aguardando_pagamento'
  | 'aptos'
  | 'exigencias'
  | 'encerrados_webri';

export type ChecklistStatus = 'OK' | 'PENDENTE' | 'IMPEDITIVO' | 'N_A';

export interface ChecklistItemQualificacao {
  codigo: string;
  titulo: string;
  baseLegal: string;
  status: ChecklistStatus;
  observacao: string;
}

export const CHECKLIST_REGISTRAL_PADRAO: readonly Omit<
  ChecklistItemQualificacao,
  'status' | 'observacao'
>[] = [
  {
    codigo: 'titulo_integridade',
    titulo: 'Título original/digital e integridade das páginas e anexos',
    baseLegal: 'LRP art. 194 e art. 221; NSCGJ-SP Cap. XX',
  },
  {
    codigo: 'conferencia_ken_ocr',
    titulo: 'Correspondência visual entre imagem .KEN (LV2) e OCR do SiplanIA',
    baseLegal: 'Prevalência da fonte primária registral',
  },
  {
    codigo: 'cadeia_continuidade',
    titulo: 'Cadeia dominial, continuidade e disponibilidade',
    baseLegal: 'LRP arts. 195 e 237 (conferir vigência)',
  },
  {
    codigo: 'especialidade_obj_subj',
    titulo: 'Especialidade objetiva (imóvel/SQL) e subjetiva (partes/CPF/CNPJ)',
    baseLegal: 'LRP arts. 176 e 225 (conferir vigência)',
  },
  {
    codigo: 'estado_civil_representacao',
    titulo: 'Estado civil, regime de bens, outorga/vênia e representação/procuração',
    baseLegal: 'CC arts. 1.647 e 653; NSCGJ-SP Cap. XX',
  },
  {
    codigo: 'onus_cnib_constrijud',
    titulo: 'Ônus, gravames, ações, CNIB e Constrijud em tempo real',
    baseLegal: 'Prov. CNJ 149/2023 e 224/2026 (conferir vigência)',
  },
  {
    codigo: 'fiscal_emolumentos',
    titulo: 'Recolhimentos fiscais (ITBI-SP/ITCMD/isenções) e emolumentos estaduais',
    baseLegal: 'LRP art. 289; Lei SP 11.331/2002 (conferir vigência)',
  },
] as const;

export type FatorExigenciaNota =
  | 'DISPONIBILIDADE'
  | 'CONTINUIDADE'
  | 'ESPECIALIDADE'
  | 'QUALIFICACAO_REPRESENTACAO'
  | 'FISCAL_TRIBUTARIO'
  | 'FORMALIDADE';

export const FATORES_EXIGENCIA_META: Record<
  FatorExigenciaNota,
  { label: string; badgeClass: string; order: number }
> = {
  DISPONIBILIDADE: {
    label: 'Disponibilidade',
    badgeClass:
      'border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300',
    order: 1,
  },
  CONTINUIDADE: {
    label: 'Continuidade',
    badgeClass:
      'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300',
    order: 2,
  },
  ESPECIALIDADE: {
    label: 'Especialidade',
    badgeClass:
      'border-indigo-200 bg-indigo-50 text-indigo-800 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-200',
    order: 3,
  },
  QUALIFICACAO_REPRESENTACAO: {
    label: 'Qualificação / Representação',
    badgeClass:
      'border-sky-300 bg-sky-50 text-sky-800 dark:border-sky-500/30 dark:bg-sky-500/15 dark:text-sky-300',
    order: 4,
  },
  FISCAL_TRIBUTARIO: {
    label: 'Fiscal / Tributário',
    badgeClass:
      'border-purple-300 bg-purple-50 text-purple-800 dark:border-purple-500/30 dark:bg-purple-500/15 dark:text-purple-300',
    order: 5,
  },
  FORMALIDADE: {
    label: 'Formalidade',
    badgeClass:
      'border-slate-300 bg-slate-100 text-slate-700 dark:border-white/15 dark:bg-white/5 dark:text-slate-300',
    order: 6,
  },
};

export type StatusReexameExigencia = 'PENDENTE' | 'ATENDIDA' | 'DISPENSADA';

export interface ExigenciaNotaDTO {
  id: string;
  fator: FatorExigenciaNota;
  titulo: string;
  descricao: string;
  baseLegal: string;
  conferirVigencia: boolean;
  referenciaPaginaOuAto?: string;
  statusReexame?: StatusReexameExigencia;
  observacaoReexame?: string;
  entradaOrigem?: number;
  reexaminadaEm?: string;
}

export type TipoAnotacaoQualificacao =
  | 'ABERTURA'
  | 'DESISTENCIA'
  | 'ESTORNO'
  | 'CONFERENCIA'
  | 'DUVIDA'
  | 'EXIGENCIA'
  | 'PARECER'
  | 'LIBERACAO'
  | 'BLOQUEIO'
  | 'EXPORTACAO_DOCX';

export const TIPO_ANOTACAO_META: Record<
  TipoAnotacaoQualificacao,
  { label: string; badgeClass: string }
> = {
  ABERTURA: {
    label: 'Abertura',
    badgeClass:
      'border-indigo-200 bg-indigo-50 text-indigo-800 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-200',
  },
  DESISTENCIA: {
    label: 'Desistência',
    badgeClass:
      'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300',
  },
  ESTORNO: {
    label: 'Estorno',
    badgeClass:
      'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300',
  },
  CONFERENCIA: {
    label: 'Conferência',
    badgeClass:
      'border-sky-300 bg-sky-50 text-sky-800 dark:border-sky-500/30 dark:bg-sky-500/15 dark:text-sky-300',
  },
  DUVIDA: {
    label: 'Dúvida',
    badgeClass:
      'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300',
  },
  EXIGENCIA: {
    label: 'Exigência',
    badgeClass:
      'border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300',
  },
  PARECER: {
    label: 'Parecer',
    badgeClass:
      'border-purple-300 bg-purple-50 text-purple-800 dark:border-purple-500/30 dark:bg-purple-500/15 dark:text-purple-300',
  },
  LIBERACAO: {
    label: 'Homologação',
    badgeClass:
      'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300',
  },
  BLOQUEIO: {
    label: 'Bloqueio',
    badgeClass:
      'border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300',
  },
  EXPORTACAO_DOCX: {
    label: 'Export. DOCX',
    badgeClass:
      'border-slate-300 bg-slate-100 text-slate-700 dark:border-white/15 dark:bg-white/5 dark:text-slate-300',
  },
};

export interface DossieFiorixResumoFilaDTO {
  id: string;
  recepcaoProcessoId: number;
  statusCanonico: StatusCanonicoQualificacao;
  qualificadorAtualId?: string | null;
  qualificadorAtualNome: string | null;
  ultimaAtividadeEm: string;
  contraditorioAoVivoConfirmado: boolean;
  gateDecisao: string | null;
  gateUsuarioId?: string | null;
  gateUsuarioNome?: string | null;
  qtdExigencias: number;
}

export interface DossieFiorixCompletoDTO {
  id: string;
  recepcaoProcessoId: number;
  numeroProtocolo: string;
  matriculas: string[];
  naturezaTitulo: string | null;
  dataLimiteValidade: string | null;
  statusCanonico: StatusCanonicoQualificacao;
  qualificadorAtualId: string | null;
  qualificadorAtualNome: string | null;
  iniciadoEm: string;
  ultimaAtividadeEm: string;
  checklist: ChecklistItemQualificacao[];
  exigencias: ExigenciaNotaDTO[];
  notaDevolutivaTexto: string | null;
  notaDevolutivaHashSha256: string | null;
  minutaTexto: string | null;
  minutaHashSha256: string | null;
  contraditorioAoVivoConfirmado: boolean;
  contraditorioConfirmadoPorNome: string | null;
  contraditorioConfirmadoEm: string | null;
  gateDecisao: string | null;
  gateUsuarioId?: string | null;
  gateUsuarioNome: string | null;
  gatePapelRegistral: string | null;
  gateHashMinutaAprovada: string | null;
  gateJustificativa: string | null;
  gateDecididoEm: string | null;
}

export interface AnotacaoQualificacaoDTO {
  id: string;
  usuarioId: string;
  usuarioNome: string;
  papelRegistral: string;
  etapaDocumento: string | null;
  tipoAnotacao: TipoAnotacaoQualificacao;
  texto: string;
  referenciaPaginaOuAto: string | null;
  retificaAnotacaoId: string | null;
  hashEventoSha256: string;
  createdAt: string;
}

export interface ExportacaoQualificacaoDTO {
  id: string;
  tipoDocumento: 'MINUTA_ATO' | 'NOTA_DEVOLUTIVA';
  formato: string;
  statusNoMomento: string;
  nomeArquivo: string;
  hashSha256: string;
  usuarioNome: string;
  createdAt: string;
}

export const FASES_WEBRI_FORA_FILA_PADRAO = new Set([
  'REGISTRADO',
  'DEVOLVIDO',
  'ENCERRADO_WEBRI',
  'AGUARDANDO_PAGAMENTO',
  'QUALIFICADO',
  'DEPOSITO_COBERTO',
]);

export const SITUACOES_WEBRI_FINALIZADAS_SEM_IA = new Set([
  'REGISTRADO',
  'RETIRADO_EM_EXIGENCIA',
  'CANCELADO',
  'EXPIRADO',
  'PARALISADO_OU_JUDICIAL',
]);

export const STATUS_CANONICOS_FORA_FILA_PADRAO = new Set([
  'HOMOLOGADO_PARA_WEBRI',
  'CONCLUIDO_WEBRI',
  'DEVOLVIDO_NOTA',
]);

/**
 * Identifica se um protocolo que constava como `DEVOLVIDO_NOTA` no FIORIX
 * reentrou no WebRI e voltou a ficar `ABERTO` após a última atividade do dossiê.
 */
export function isReentradaAbertaAposDossie(params: {
  statusCanonico?: string | null;
  webriSituacao?: string | null;
  webriDataUltimaReentrada?: string | null;
  dossieUltimaAtividadeEm?: string | null;
}): boolean {
  const s = String(params.statusCanonico || '').trim().toUpperCase();
  if (s !== 'DEVOLVIDO_NOTA') return false;
  const sit = String(params.webriSituacao || '').trim().toUpperCase();
  if (sit !== 'ABERTO') return false;
  if (!params.webriDataUltimaReentrada) return false;
  const reentradaMs = Date.parse(params.webriDataUltimaReentrada);
  if (!Number.isFinite(reentradaMs)) return false;
  if (!params.dossieUltimaAtividadeEm) return true;
  const atividadeMs = Date.parse(params.dossieUltimaAtividadeEm);
  if (!Number.isFinite(atividadeMs)) return true;
  return reentradaMs > atividadeMs;
}

/**
 * Define se um protocolo já está finalizado/devolvido/encerrado no WebRI ou FIORIX
 * e deve ficar fora da fila padrão (`Apenas abertos`) e da IA automática do FIORIX.
 * Se houver Reentrada aberta no WebRI, o WebRI retorna situação `ABERTO`, fazendo
 * o protocolo voltar automaticamente para a fila e para a pré-qualificação.
 */
export function deveOcultarNaFilaPadraoAberta(params: {
  statusCanonico?: string | null;
  webriFaseCodigo?: string | null;
  webriSituacao?: string | null;
  webriDataUltimaReentrada?: string | null;
  dossieUltimaAtividadeEm?: string | null;
}): boolean {
  const s = String(params.statusCanonico || '').trim().toUpperCase();
  const reentradaAberta = isReentradaAbertaAposDossie(params);
  if (s && STATUS_CANONICOS_FORA_FILA_PADRAO.has(s) && !reentradaAberta) return true;
  const wf = String(params.webriFaseCodigo || '').trim().toUpperCase();
  if (wf && FASES_WEBRI_FORA_FILA_PADRAO.has(wf)) return true;
  const sit = String(params.webriSituacao || '').trim().toUpperCase();
  if (sit && SITUACOES_WEBRI_FINALIZADAS_SEM_IA.has(sit)) return true;
  return false;
}

export function classificarAbaOperacional(
  statusCanonico: string | null | undefined,
  webriFaseCodigo?: string | null,
): Exclude<AbaOperacionalFila, 'todos'> {
  const s = String(statusCanonico || '').trim().toUpperCase();
  if (s === 'HOMOLOGADO_PARA_WEBRI' || s === 'CONCLUIDO_WEBRI') {
    return 'aptos';
  }
  if (s === 'DEVOLVIDO_NOTA') {
    return 'exigencias';
  }
  const wf = String(webriFaseCodigo || '').trim().toUpperCase();
  if (wf === 'AGUARDANDO_PAGAMENTO') {
    return 'aguardando_pagamento';
  }
  if (wf === 'DEPOSITO_COBERTO' || wf === 'REGISTRADO' || wf === 'QUALIFICADO' || wf === 'CALCULO_CUSTAS') {
    return 'aptos';
  }
  if (wf === 'DEVOLVIDO') {
    return 'exigencias';
  }
  if (wf === 'ENCERRADO_WEBRI') {
    return 'encerrados_webri';
  }
  return 'sem_qualificacao';
}

export function statusCanonicoMeta(
  status: string | null | undefined,
): { label: string; shortLabel: string; badgeClass: string } {
  switch (String(status || '').toUpperCase()) {
    case 'AGUARDANDO_QUALIFICACAO':
      return {
        label: 'Aguardando conferência (liberado para fila)',
        shortLabel: 'Aguardando',
        badgeClass:
          'border-slate-300 bg-slate-100 text-slate-700 dark:border-white/15 dark:bg-white/10 dark:text-slate-300',
      };
    case 'EM_QUALIFICACAO':
      return {
        label: 'Em qualificação',
        shortLabel: 'Em análise',
        badgeClass:
          'border-sky-300 bg-sky-50 text-sky-800 dark:border-sky-500/30 dark:bg-sky-500/15 dark:text-sky-300',
      };
    case 'PENDENTE_CONFERENCIA_VISUAL':
      return {
        label: 'Pendente conferência visual (.KEN)',
        shortLabel: 'Conf. visual',
        badgeClass:
          'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300',
      };
    case 'BLOQUEADO_AGUARDANDO_QUALIFICADOR':
      return {
        label: 'Bloqueado — aguardando qualificador',
        shortLabel: 'Aguard. aprovação',
        badgeClass:
          'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300',
      };
    case 'HOMOLOGADO_PARA_WEBRI':
      return {
        label: 'Homologado para lavratura no WebRI',
        shortLabel: 'Homologado',
        badgeClass:
          'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300',
      };
    case 'DEVOLVIDO_NOTA':
      return {
        label: 'Devolvido — Nota de Exigências',
        shortLabel: 'Nota devolutiva',
        badgeClass:
          'border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300',
      };
    case 'CONCLUIDO_WEBRI':
      return {
        label: 'Concluído no WebRI',
        shortLabel: 'Concluído',
        badgeClass:
          'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300',
      };
    default:
      return {
        label: 'Sem qualificação iniciada',
        shortLabel: 'Não iniciado',
        badgeClass:
          'border-slate-200 bg-slate-100 text-slate-600 dark:border-white/10 dark:bg-white/5 dark:text-slate-400',
      };
  }
}

export const MOTIVOS_DESISTENCIA_SUGERIDOS: readonly string[] = [
  'Aberto por engano',
  'Erro no robô SiplanIA',
  'Redistribuir na equipe',
  'Aguardando conferência posterior',
] as const;

const PAPEIS_SISTEMA_LIBERACAO_GERENCIAL = new Set(['MASTER', 'ADMIN', 'SUBSTITUTO']);
const PAPEIS_REGISTRAIS_LIBERACAO_GERENCIAL = new Set(['OFICIAL', 'OFICIAL_SUBSTITUTO']);

export function podeDesistirConferenciaDossie(params: {
  statusCanonico: string | null | undefined;
  qualificadorAtualId: string | null | undefined;
  usuarioAtualId: string | null | undefined;
  papelSistema: string | null | undefined;
  papelRegistral?: string | null | undefined;
}): {
  permitido: boolean;
  motivoBloqueio: string | null;
  ehLiberacaoGerencial: boolean;
} {
  const status = String(params.statusCanonico || '').trim().toUpperCase();
  if (status === 'AGUARDANDO_QUALIFICACAO') {
    return {
      permitido: false,
      motivoBloqueio: 'Este protocolo já foi liberado e está aguardando na fila.',
      ehLiberacaoGerencial: false,
    };
  }
  if (!STATUS_PERMITIDOS_DESISTENCIA.includes(status as StatusCanonicoQualificacao)) {
    return {
      permitido: false,
      motivoBloqueio:
        'Não é possível desistir de um protocolo já homologado, devolvido com Nota Devolutiva ou concluído no WebRI.',
      ehLiberacaoGerencial: false,
    };
  }

  const qualificadorId = (params.qualificadorAtualId || '').trim();
  const userId = (params.usuarioAtualId || '').trim();

  if (!qualificadorId || (userId && qualificadorId === userId)) {
    return {
      permitido: true,
      motivoBloqueio: null,
      ehLiberacaoGerencial: false,
    };
  }

  const papelSys = String(params.papelSistema || '').trim().toUpperCase();
  const papelReg = String(params.papelRegistral || '').trim().toUpperCase();
  if (
    PAPEIS_SISTEMA_LIBERACAO_GERENCIAL.has(papelSys) ||
    PAPEIS_REGISTRAIS_LIBERACAO_GERENCIAL.has(papelReg)
  ) {
    return {
      permitido: true,
      motivoBloqueio: null,
      ehLiberacaoGerencial: true,
    };
  }

  return {
    permitido: false,
    motivoBloqueio:
      'Apenas o colaborador responsável por esta conferência (ou Oficial/Substituto/Admin) pode devolvê-la à fila.',
    ehLiberacaoGerencial: false,
  };
}

export const MOTIVOS_ESTORNO_CONFERIDO_SUGERIDOS: readonly string[] = [
  'Homologado por engano',
  'Ajuste necessário na minuta/ato',
  'Alteração ou reentrada do título',
  'Emissão de Nota Devolutiva',
] as const;

export function podeEstornarConferidoDossie(params: {
  statusCanonico: string | null | undefined;
  qualificadorAtualId?: string | null | undefined;
  gateUsuarioId?: string | null | undefined;
  usuarioAtualId: string | null | undefined;
  papelSistema: string | null | undefined;
  papelRegistral?: string | null | undefined;
  canHomologarGate?: boolean | null | undefined;
}): {
  permitido: boolean;
  motivoBloqueio: string | null;
  ehEstornoGerencial: boolean;
} {
  const status = String(params.statusCanonico || '').trim().toUpperCase();
  if (
    !STATUS_PERMITIDOS_ESTORNO_CONFERIDO.includes(
      status as StatusCanonicoQualificacao,
    )
  ) {
    return {
      permitido: false,
      motivoBloqueio:
        'Apenas protocolos com status Conferido/Homologado podem ser estornados.',
      ehEstornoGerencial: false,
    };
  }

  const userId = (params.usuarioAtualId || '').trim();
  const gateId = (params.gateUsuarioId || '').trim();
  const qualifId = (params.qualificadorAtualId || '').trim();

  if (
    userId &&
    ((gateId && gateId === userId) || (!gateId && qualifId && qualifId === userId))
  ) {
    return {
      permitido: true,
      motivoBloqueio: null,
      ehEstornoGerencial: false,
    };
  }

  const papelSys = String(params.papelSistema || '').trim().toUpperCase();
  const papelReg = String(params.papelRegistral || '').trim().toUpperCase();
  if (
    PAPEIS_SISTEMA_LIBERACAO_GERENCIAL.has(papelSys) ||
    PAPEIS_REGISTRAIS_LIBERACAO_GERENCIAL.has(papelReg) ||
    Boolean(params.canHomologarGate)
  ) {
    return {
      permitido: true,
      motivoBloqueio: null,
      ehEstornoGerencial: true,
    };
  }

  return {
    permitido: false,
    motivoBloqueio:
      'Apenas o responsável pela homologação ou usuário com outorga/perfil gerencial pode estornar o status Conferido.',
    ehEstornoGerencial: false,
  };
}

export const MOTIVOS_ESTORNO_EXIGENCIAS_SUGERIDOS: readonly string[] = [
  'Devolvido por engano',
  'Exigências já cumpridas / título apto',
  'Revisão da Nota Devolutiva',
  'Reentrada do título',
] as const;

export function podeEstornarExigenciasDossie(params: {
  statusCanonico: string | null | undefined;
  qualificadorAtualId?: string | null | undefined;
  gateUsuarioId?: string | null | undefined;
  usuarioAtualId: string | null | undefined;
  papelSistema: string | null | undefined;
  papelRegistral?: string | null | undefined;
  canHomologarGate?: boolean | null | undefined;
}): {
  permitido: boolean;
  motivoBloqueio: string | null;
  ehEstornoGerencial: boolean;
} {
  const status = String(params.statusCanonico || '').trim().toUpperCase();
  if (
    !STATUS_PERMITIDOS_ESTORNO_EXIGENCIAS.includes(
      status as StatusCanonicoQualificacao,
    )
  ) {
    return {
      permitido: false,
      motivoBloqueio:
        'Apenas protocolos devolvidos com Nota de Exigências podem ter as exigências estornadas.',
      ehEstornoGerencial: false,
    };
  }

  const userId = (params.usuarioAtualId || '').trim();
  const gateId = (params.gateUsuarioId || '').trim();
  const qualifId = (params.qualificadorAtualId || '').trim();

  if (
    userId &&
    ((gateId && gateId === userId) || (!gateId && qualifId && qualifId === userId))
  ) {
    return {
      permitido: true,
      motivoBloqueio: null,
      ehEstornoGerencial: false,
    };
  }

  const papelSys = String(params.papelSistema || '').trim().toUpperCase();
  const papelReg = String(params.papelRegistral || '').trim().toUpperCase();
  if (
    PAPEIS_SISTEMA_LIBERACAO_GERENCIAL.has(papelSys) ||
    PAPEIS_REGISTRAIS_LIBERACAO_GERENCIAL.has(papelReg) ||
    Boolean(params.canHomologarGate)
  ) {
    return {
      permitido: true,
      motivoBloqueio: null,
      ehEstornoGerencial: true,
    };
  }

  return {
    permitido: false,
    motivoBloqueio:
      'Apenas o responsável pela nota de exigências, escrevente autorizado ou Oficial/Substituto/Admin pode estornar este status.',
    ehEstornoGerencial: false,
  };
}

export function podeEstornarDecisaoDossie(params: {
  statusCanonico: string | null | undefined;
  qualificadorAtualId?: string | null | undefined;
  gateUsuarioId?: string | null | undefined;
  usuarioAtualId: string | null | undefined;
  papelSistema: string | null | undefined;
  papelRegistral?: string | null | undefined;
  canHomologarGate?: boolean | null | undefined;
}): {
  permitido: boolean;
  motivoBloqueio: string | null;
  ehEstornoGerencial: boolean;
  tipoEstorno: 'CONFERIDO' | 'EXIGENCIAS' | null;
} {
  const status = String(params.statusCanonico || '').trim().toUpperCase();
  if (
    STATUS_PERMITIDOS_ESTORNO_CONFERIDO.includes(
      status as StatusCanonicoQualificacao,
    )
  ) {
    return {
      ...podeEstornarConferidoDossie(params),
      tipoEstorno: 'CONFERIDO',
    };
  }
  if (
    STATUS_PERMITIDOS_ESTORNO_EXIGENCIAS.includes(
      status as StatusCanonicoQualificacao,
    )
  ) {
    return {
      ...podeEstornarExigenciasDossie(params),
      tipoEstorno: 'EXIGENCIAS',
    };
  }
  return {
    permitido: false,
    motivoBloqueio:
      'Apenas protocolos conferidos ou devolvidos com exigências podem ser estornados.',
    ehEstornoGerencial: false,
    tipoEstorno: null,
  };
}

export function criarChecklistPadrao(): ChecklistItemQualificacao[] {
  return CHECKLIST_REGISTRAL_PADRAO.map((item) => ({
    ...item,
    status: 'PENDENTE',
    observacao: '',
  }));
}

export function normalizarChecklist(raw: unknown): ChecklistItemQualificacao[] {
  const arr = Array.isArray(raw) ? raw : [];
  const byCode = new Map<string, { status: ChecklistStatus; observacao: string }>();

  for (const entry of arr) {
    if (!entry || typeof entry !== 'object') continue;
    const obj = entry as Record<string, unknown>;
    const codigo = typeof obj.codigo === 'string' ? obj.codigo.trim() : '';
    if (!codigo) continue;
    const statusRaw = String(obj.status || 'PENDENTE').toUpperCase();
    const status: ChecklistStatus =
      statusRaw === 'OK' ||
      statusRaw === 'PENDENTE' ||
      statusRaw === 'IMPEDITIVO' ||
      statusRaw === 'N_A'
        ? statusRaw
        : 'PENDENTE';
    const observacao =
      typeof obj.observacao === 'string' ? obj.observacao.slice(0, 1000) : '';
    byCode.set(codigo, { status, observacao });
  }

  return CHECKLIST_REGISTRAL_PADRAO.map((def) => {
    const saved = byCode.get(def.codigo);
    return {
      ...def,
      status: saved?.status ?? 'PENDENTE',
      observacao: saved?.observacao ?? '',
    };
  });
}

const FATORES_VALIDOS = new Set<string>(Object.keys(FATORES_EXIGENCIA_META));

export function normalizarExigencias(raw: unknown): ExigenciaNotaDTO[] {
  if (!Array.isArray(raw)) return [];
  const out: ExigenciaNotaDTO[] = [];

  for (let i = 0; i < raw.length; i += 1) {
    const entry = raw[i];
    if (!entry || typeof entry !== 'object') continue;
    const obj = entry as Record<string, unknown>;
    const titulo = String(obj.titulo || '').trim();
    const descricao = String(obj.descricao || '').trim();
    if (!titulo && !descricao) continue;

    const fatorRaw = String(obj.fator || 'FORMALIDADE').toUpperCase();
    const fator: FatorExigenciaNota = FATORES_VALIDOS.has(fatorRaw)
      ? (fatorRaw as FatorExigenciaNota)
      : 'FORMALIDADE';

    const statusReexameRaw = String(obj.statusReexame || '').toUpperCase();
    const statusReexame: StatusReexameExigencia | undefined =
      statusReexameRaw === 'PENDENTE' ||
      statusReexameRaw === 'ATENDIDA' ||
      statusReexameRaw === 'DISPENSADA'
        ? statusReexameRaw
        : undefined;
    const observacaoReexame =
      typeof obj.observacaoReexame === 'string' && obj.observacaoReexame.trim()
        ? obj.observacaoReexame.trim().slice(0, 500)
        : undefined;
    const entradaOrigemRaw = Number(obj.entradaOrigem);
    const entradaOrigem =
      Number.isInteger(entradaOrigemRaw) && entradaOrigemRaw >= 1 && entradaOrigemRaw <= 20
        ? entradaOrigemRaw
        : undefined;
    const reexaminadaEm =
      typeof obj.reexaminadaEm === 'string' && obj.reexaminadaEm.trim()
        ? obj.reexaminadaEm.trim().slice(0, 64)
        : undefined;

    out.push({
      id:
        typeof obj.id === 'string' && obj.id.trim()
          ? obj.id.trim().slice(0, 64)
          : `ex-${i + 1}`,
      fator,
      titulo: (titulo || 'Exigência registral').slice(0, 220),
      descricao: descricao.slice(0, 2000),
      baseLegal: String(obj.baseLegal || '').trim().slice(0, 300),
      conferirVigencia: obj.conferirVigencia !== false,
      referenciaPaginaOuAto:
        typeof obj.referenciaPaginaOuAto === 'string' && obj.referenciaPaginaOuAto.trim()
          ? obj.referenciaPaginaOuAto.trim().slice(0, 120)
          : undefined,
      ...(statusReexame ? { statusReexame } : {}),
      ...(observacaoReexame ? { observacaoReexame } : {}),
      ...(entradaOrigem ? { entradaOrigem } : {}),
      ...(reexaminadaEm ? { reexaminadaEm } : {}),
    });
  }

  return out;
}

/**
 * Monta o texto limpo do BLOCO EXTERNO da Nota Devolutiva, agrupado por fator legal.
 * Jamais inclui anotações internas do escrevente.
 */
export function montarTextoNotaDevolutivaLimpa(params: {
  numeroProtocolo: string;
  matriculas: string[];
  naturezaTitulo?: string | null;
  dataLimiteValidade?: string | null;
  exigencias: ExigenciaNotaDTO[];
  modoReexame?: boolean;
}): string {
  const matLabel =
    params.matriculas.length > 0
      ? params.matriculas.join(', ')
      : 'a conferir no ingresso';
  const prazoLabel = params.dataLimiteValidade
    ? params.dataLimiteValidade.slice(0, 10)
    : 'conforme prazo legal da prenotação';

  const resolvidasCount = params.exigencias.filter(
    (e) => e.statusReexame === 'ATENDIDA' || e.statusReexame === 'DISPENSADA',
  ).length;
  const ehReexame = Boolean(params.modoReexame) || resolvidasCount > 0;
  const exigenciasAtivas = ehReexame
    ? params.exigencias.filter((e) => (e.statusReexame ?? 'PENDENTE') === 'PENDENTE')
    : params.exigencias;

  const lines: string[] = [
    ehReexame
      ? `NOTA DEVOLUTIVA COMPLEMENTAR (REEXAME) — EXIGÊNCIAS PENDENTES`
      : `NOTA DEVOLUTIVA — EXIGÊNCIAS REGISTRAIS`,
    `Protocolo / Prenotação: ${params.numeroProtocolo}`,
    `Matrícula(s): ${matLabel}`,
    ...(params.naturezaTitulo ? [`Natureza do título: ${params.naturezaTitulo}`] : []),
    `Prazo de prenotação (referência): ${prazoLabel}`,
    '',
    'Prezado(a) apresentante,',
    '',
    ehReexame && resolvidasCount > 0
      ? `Em reexame do título nos termos da Lei nº 6.015/1973 e das Normas de Serviço da Corregedoria Geral da Justiça de São Paulo (NSCGJ-SP), registramos que ${resolvidasCount} exigência(s) anterior(es) já foi(ram) atendida(s) ou dispensada(s). Permanecem pendentes, para prosseguimento do ato, exclusivamente as seguintes exigências:`
      : 'Submetido o título à qualificação registral nos termos da Lei nº 6.015/1973 e das Normas de Serviço da Corregedoria Geral da Justiça de São Paulo (NSCGJ-SP), para prosseguimento do registro ou averbação solicitamos o atendimento das seguintes exigências:',
    '',
  ];

  if (exigenciasAtivas.length === 0) {
    lines.push(
      ehReexame && params.exigencias.length > 0
        ? 'Nenhuma exigência pendente remanescente.'
        : '1. [Inserir exigência objetiva para atendimento pelo apresentante]',
    );
  } else {
    const grouped = new Map<FatorExigenciaNota, ExigenciaNotaDTO[]>();
    for (const ex of exigenciasAtivas) {
      const list = grouped.get(ex.fator) ?? [];
      list.push(ex);
      grouped.set(ex.fator, list);
    }

    const orderedKeys = Array.from(grouped.keys()).sort(
      (a, b) => FATORES_EXIGENCIA_META[a].order - FATORES_EXIGENCIA_META[b].order,
    );

    let counter = 1;
    for (const fator of orderedKeys) {
      lines.push(`[${FATORES_EXIGENCIA_META[fator].label.toUpperCase()}]`);
      for (const ex of grouped.get(fator) ?? []) {
        const refPart = ex.referenciaPaginaOuAto ? ` (${ex.referenciaPaginaOuAto})` : '';
        lines.push(`${counter}. ${ex.titulo}${refPart}`);
        if (ex.descricao) lines.push(`   ${ex.descricao}`);
        if (ex.baseLegal) {
          const vigenciaNote = ex.conferirVigencia
            ? ' [conferir vigência normativa atual]'
            : '';
          lines.push(`   Fundamento legal: ${ex.baseLegal}${vigenciaNote}`);
        }
        counter += 1;
      }
      lines.push('');
    }
  }

  lines.push(
    'Para reexame, reapresente o título acompanhado dos documentos comprobatórios acima indicados.',
    'Observação: a presente devolução não altera a matrícula nem implica deferimento automático; os efeitos e o prazo da prenotação observam a legislação vigente (Lei nº 6.015/1973, art. 205 — conferir vigência atual). Caso discorde das exigências, é assegurado o direito de requerer suscitação de dúvida (Lei nº 6.015/1973, art. 198).',
  );

  return lines.join('\n').trim();
}

const SELO_COR_SLATE =
  'border-slate-300 bg-slate-100 text-slate-700 dark:border-white/15 dark:bg-white/10 dark:text-slate-300';
const SELO_COR_ROSE =
  'border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300';
const SELO_COR_EMERALD =
  'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300';
const SELO_COR_ORANGE =
  'border-orange-300 bg-orange-50 text-orange-800 dark:border-orange-500/30 dark:bg-orange-500/15 dark:text-orange-300';
const SELO_COR_AMBER =
  'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300';
const SELO_COR_SKY =
  'border-sky-300 bg-sky-50 text-sky-800 dark:border-sky-500/30 dark:bg-sky-500/15 dark:text-sky-300';
const SELO_COR_PURPLE =
  'border-purple-300 bg-purple-50 text-purple-800 dark:border-purple-500/30 dark:bg-purple-500/15 dark:text-purple-300';

/**
 * Resolve classes Tailwind semânticas de selo/badge de acordo com o significado real
 * do texto exibido (cor explícita ou status em português), com suporte a tema claro/escuro.
 */
export function statusSeloCorClasses(status: string | null | undefined): string {
  const s = String(status ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // 1. Vazio ou neutro explícito
  if (
    !s ||
    s === 'N/A' ||
    s === 'N A' ||
    s === 'NAO SE APLICA' ||
    s === 'SEM SITUACAO' ||
    s.includes('CINZA') ||
    /\bGRAY\b/.test(s) ||
    /\bGREY\b/.test(s) ||
    s.includes('NEUTRO') ||
    s.includes('NEUTRA') ||
    s.includes('INATIVO') ||
    s.includes('INATIVA') ||
    s.includes('ARQUIVADO') ||
    s.includes('ARQUIVADA') ||
    s.includes('DISPENSADO') ||
    s.includes('DISPENSADA') ||
    s.includes('OBSOLETO') ||
    s.includes('OBSOLETA') ||
    s.includes('IGNORADO') ||
    s.includes('IGNORADA')
  ) {
    return SELO_COR_SLATE;
  }

  // 2. Nomes explícitos de cor (prioridade máxima)
  if (s.includes('VERMELH') || /\bRED\b/.test(s) || s.includes('RUBI')) {
    return SELO_COR_ROSE;
  }
  if (s.includes('VERDE') || /\bGREEN\b/.test(s) || s.includes('ESMERALD')) {
    return SELO_COR_EMERALD;
  }
  if (s.includes('LARANJ') || /\bORANGE\b/.test(s)) {
    return SELO_COR_ORANGE;
  }
  if (s.includes('AMAREL') || /\bYELLOW\b/.test(s) || /\bAMBER\b/.test(s) || s.includes('AMBAR')) {
    return SELO_COR_AMBER;
  }
  if (s.includes('AZUL') || /\bBLUE\b/.test(s) || s.includes('CELESTE')) {
    return SELO_COR_SKY;
  }
  if (s.includes('ROX') || s.includes('VIOLET') || s.includes('LILAS') || /\bPURPLE\b/.test(s)) {
    return SELO_COR_PURPLE;
  }

  // 3. Ausência explícita de problema
  if (/\bSEM\s+(ERRO|FALHA|IMPED|EXIGENC|PENDENC|ONUS|BLOQUE|RESTRIC|DIVERGENC)/.test(s)) {
    return SELO_COR_EMERALD;
  }

  // 4. Status negativos / críticos / impeditivos (ANTES dos positivos)
  if (
    /\bNAO\s+(APTO|CONCLU|VALID|CONFORME|APROVAD|ATENDID|REGULAR)/.test(s) ||
    s.includes('ERRO') ||
    s.includes('FALHA') ||
    s.includes('IMPED') ||
    s.includes('REPROVAD') ||
    s.includes('INAPTO') ||
    s.includes('INVALID') ||
    s.includes('INCORRET') ||
    s.includes('INCONFORM') ||
    s.includes('INDEFERID') ||
    s.includes('IRREGULAR') ||
    s.includes('BLOQUE') ||
    s.includes('CRITIC') ||
    s.includes('REVOGAD') ||
    s.includes('CANCELAD') ||
    s.includes('EXPIRAD') ||
    s.includes('VENCID') ||
    s.includes('NEGAD') ||
    s.includes('DEVOLVID') ||
    s.includes('EXIGENCIA') ||
    s.includes('RECUSAD') ||
    s.includes('DESQUALIFICAD') ||
    s.includes('SUSPENS')
  ) {
    return SELO_COR_ROSE;
  }

  // 5. Aprovação parcial / com ressalva / pendência (ANTES dos positivos)
  if (
    s.includes('RESSALVA') ||
    s.includes('PARCIAL') ||
    /\bCOM\s+(PENDENC|ALERTA|DIVERGENC|ATENCAO)/.test(s)
  ) {
    return SELO_COR_AMBER;
  }

  // 6. Status positivos / conformes
  if (
    /\bOK\b/.test(s) ||
    s.includes('CONCLU') ||
    s.includes('APTO') ||
    s.includes('APROVAD') ||
    s.includes('VALIDAD') ||
    /\bVALID[OA]S?\b/.test(s) ||
    s.includes('VIGENTE') ||
    s.includes('CONFORME') ||
    s.includes('CORRET') ||
    s.includes('LIVRE') ||
    s.includes('HOMOLOG') ||
    s.includes('REGULAR') ||
    s.includes('SUCESSO') ||
    s.includes('EM DIA') ||
    s.includes('ATENDID') ||
    s.includes('DEFERID') ||
    s.includes('REGISTRAD') ||
    s.includes('ASSENTAD') ||
    s.includes('GRAVAD') ||
    s.includes('LIBERAD') ||
    s.includes('POSITIV') ||
    /\bSIM\b/.test(s)
  ) {
    return SELO_COR_EMERALD;
  }

  // 7. Conferência visual
  if (
    s.includes('CONFERENCIA VISUAL') ||
    s.includes('CONF VISUAL') ||
    s.includes('CONFERIR KEN')
  ) {
    return SELO_COR_ORANGE;
  }

  // 8. Atenção / pendência / alerta
  if (
    s.includes('ATENCAO') ||
    s.includes('ALERTA') ||
    s.includes('PENDENT') ||
    s.includes('AGUARDAND') ||
    s.includes('REVISAO') ||
    s.includes('ALTERAD') ||
    s.includes('A VALIDAR') ||
    s.includes('DUVIDA') ||
    s.includes('DIVERGENC') ||
    s.includes('PREVIA') ||
    s.includes('AVISO')
  ) {
    return SELO_COR_AMBER;
  }

  // 9. Informativo / em andamento
  if (
    /\bINFO\b/.test(s) ||
    s.includes('INFORMATIV') ||
    s.includes('EM ANDAMENTO') ||
    s.includes('EM ANALISE') ||
    s.includes('EM QUALIFICACAO') ||
    s.includes('PROCESSAND') ||
    s.includes('ANALISAND') ||
    s.includes('ABERTO') ||
    s.includes('ABERTA') ||
    /\bATIV[OA]S?\b/.test(s)
  ) {
    return SELO_COR_SKY;
  }

  // 10. Fallback padrão neutro
  return SELO_COR_SLATE;
}
