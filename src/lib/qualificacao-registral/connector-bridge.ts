import { resolveEffectiveDocumentConnector } from '@/lib/connector/ha-manager';
import { createJob, readSearch } from '@/lib/documental/store';

export interface QualificacaoJobOutcome<T> {
  ok: boolean;
  statusHttp: number;
  connectorId: string | null;
  data: T | null;
  error: string | null;
}

export interface QualificacaoRoboFalhaDTO {
  etapa: string | null;
  etapaDetalhe: string | null;
  motivo: string | null;
  mensagem: string | null;
  duracaoSegundos: number | null;
  tempoLimiteSegundos: number | null;
  tentativas: number | null;
  status: string | null;
  atualizadoEm: string | null;
}

export interface QualificacaoProcessoFilaDTO {
  id: number;
  webriIdentificador: string | null;
  protocoloLocal: number | null;
  numeroProtocoloExterno: string | null;
  naturezaDescricao: string | null;
  roboStatus: string | null;
  roboAtualizadoEm: string | null;
  dataBaseProtocolo: string | null;
  dataLimiteValidade: string | null;
  dataLimiteTemPendencia: boolean;
  prazoEstimado?: boolean;
  prazoPrevisaoWebri?: string | null;
  prazoExpiraWebri?: string | null;
  prazoOrigem?: 'WEBRI_PREVISAO' | 'WEBRI_EXPIRA' | 'SIPLANIA' | 'DOSSIE' | 'ESTIMADO';
  encerradoEm: string | null;
  temResumoEscritura: boolean;
  matriculas: string[];
  roboFalha?: QualificacaoRoboFalhaDTO | null;
  webriResumo?: QualificacaoWebriResumoFilaDTO | null;
}

export interface QualificacaoDocumentoDTO {
  id: number;
  recepcaoProcessosId: number;
  nomeArquivo: string | null;
  caminhoArquivo: string | null;
  origemArmazenamento: string | null;
  isTitulo: boolean;
  isReurb: boolean;
  entrada: number | null;
  qtdPaginasOcr: number;
}

export interface QualificacaoPaginaOcrDTO {
  id: number;
  recepcaoDocumentosId: number;
  numeroPagina: number;
  textoPagina: string | null;
  palavras: Array<[string, number, number, number, number]>;
}

export interface QualificacaoMatriculaUpstreamDTO {
  numeroMatricula: string;
  matriculaId: number | null;
  ordem: number | null;
  origem: string | null;
  ultimoAtoSequencia: number | null;
  ultimoAtoNumeroTipo: string | null;
  totalAtos: number | null;
  ultimoAtoSequenciaWebri: number | null;
  dataConsultaWebri: string | null;
  titulares: Array<{
    nome: string | null;
    documento: string | null;
    tipoDocumento: string | null;
    documentos?: Array<{ tipo: string | null; numero: string }>;
    percentual: string | null;
    dataAtualizacao: string | null;
  }>;
  indisponibilidadesAtivas: Array<{
    tipo: string | null;
    categoria: string | null;
    nomeTitular: string | null;
    descricao: string | null;
    atoReferencia: string | null;
    textoAtoCompleto: string | null;
    ativa: boolean;
    dataAtualizacao: string | null;
  }>;
  indisponibilidadesBaixadas: Array<{
    tipo: string | null;
    categoria: string | null;
    nomeTitular: string | null;
    descricao: string | null;
    atoReferencia: string | null;
    textoAtoCompleto: string | null;
    ativa: boolean;
    dataAtualizacao: string | null;
  }>;
  filiacoes: Array<{
    tipo: string | null;
    origem: string | null;
    matriculaVinculoNumero: string | null;
    ehMatricula: boolean;
    descricao: string | null;
  }>;
}

export interface QualificacaoDossieDTO {
  processo: QualificacaoProcessoFilaDTO & {
    resumoEscrituraJson: unknown;
    verificacoesRoboJson: unknown;
    resumoEscrituraExtraidoEm: string | null;
  };
  documentos: QualificacaoDocumentoDTO[];
  matriculas: QualificacaoMatriculaUpstreamDTO[];
  contraditorios: Array<{
    id: number;
    situacao: string | null;
    resumo: string | null;
    origem: string | null;
    gravadoEm: string | null;
    atualizadoEm: string | null;
    conteudoEm: string | null;
  }>;
  exameMaisRecente: {
    id: number;
    naturezaNome: string | null;
    statusGeral: string | null;
    resumoTexto: string | null;
    geradoNotaDevolutiva: boolean;
    geradoNotaRegistro: boolean;
    totalPerguntas: number | null;
    perguntasCorretas: number | null;
    perguntasIncorretas: number | null;
    perguntasAtencao: number | null;
    resumoDesatualizado: boolean;
    resumoGeradoEm: string | null;
    perguntas: Array<{
      id: number;
      ordem: number | null;
      perguntaTitulo: string | null;
      perguntaTexto: string | null;
      perguntaObrigatoria: boolean;
      cor: string | null;
      respostaIa: string | null;
      documentoEncontrado: string | null;
      paginaEncontrado: number | null;
      trechoDocumento: string | null;
      gerarAverbacao: boolean;
    }>;
  } | null;
  pendencias: Array<{
    id: number;
    arquivoOrigem: string | null;
    tipo: string | null;
    descricao: string | null;
    status: string | null;
    documentoPessoa: string | null;
    criadoEm: string | null;
    atualizadoEm: string | null;
  }>;
  atos: Array<{
    id: number;
    tipoAto: string | null;
    livro: string | null;
    sequencia: string | null;
    origemRegistro: string | null;
    sreiAtoCatalogoId: number | null;
    dataRegistro: string | null;
    registradoEm: string | null;
    participantes?: unknown;
    matriculaRef?: string | null;
    custas: unknown;
    notaRegistroTexto: string | null;
    ultimaVersaoTexto: string | null;
    ultimaVersaoOrigem: string | null;
    ultimaVersaoEm: string | null;
  }>;
  vvrResultados: Array<{
    id: number;
    recepcaoDocumentosId: number;
    matricula: string | null;
    numeroContribuinte: string | null;
    valorVenalReferencia: string | null;
    endereco: string | null;
    possuiErro: boolean;
    mensagemErro: string | null;
    dataConsulta: string | null;
  }>;
  avisosDegradacao: string[];
}

export type SituacaoProtocoloWebri =
  | 'ABERTO'
  | 'RETIRADO_EM_EXIGENCIA'
  | 'PARALISADO_OU_JUDICIAL'
  | 'REGISTRADO'
  | 'EXPIRADO'
  | 'CANCELADO'
  | 'NAO_ENCONTRADO';

export type FaseOperacionalProtocoloWebri =
  | 'AGUARDANDO_COMPLEMENTO_DEPOSITO'
  | 'MINUTA_PRONTA_DEPOSITO_COBERTO'
  | 'MINUTA_EM_DIGITACAO'
  | 'EM_ANALISE'
  | 'REGISTRADO'
  | 'RETIRADO_EM_EXIGENCIA'
  | 'PARALISADO_OU_JUDICIAL'
  | 'EXPIRADO'
  | 'CANCELADO'
  | 'NAO_ENCONTRADO';

export interface QualificacaoWebriMinutaProtocoloDTO {
  atoId: number;
  matricula: number;
  seqAto: number;
  compleAto: string | null;
  dataDigitacao: string | null;
  dataVersao: string | null;
  versao: number | null;
  impresso: boolean;
  valorAtoTotal: number;
  conferido: boolean;
  verificado: boolean;
  registradoUsuario: boolean;
}

export interface QualificacaoWebriFinanceiroProtocoloDTO {
  valorTotalDeposito: number;
  valorCredito: number;
  saldoDisponivel: number;
  valorTotalCustasLancadas: number;
  valorTotalMinutas: number;
  valorComplementoPendente: number;
  enviarCustasArisp: boolean;
  dtExpiraPgto: string | null;
}

export interface QualificacaoWebriTarefaWorkflowDTO {
  idTarefa: number;
  tarefa: string;
  situacao: string;
  responsavel: string | null;
  dataAbertura: string | null;
  dataFinalizacao: string | null;
}

export interface QualificacaoWebriResumoFilaDTO {
  protocolo: number;
  situacao: Exclude<SituacaoProtocoloWebri, 'NAO_ENCONTRADO'>;
  faseOperacionalWebri: Exclude<FaseOperacionalProtocoloWebri, 'NAO_ENCONTRADO'>;
  qtdMinutasSemRegistro: number;
  qtdAtosRegistrados: number;
  valorTotalDeposito: number;
  saldoDisponivel: number;
  valorTotalMinutas: number;
  valorComplementoPendente: number;
  enviarCustasArisp: boolean;
  dtExpiraPrn: string | null;
  dtExpiraReentrada?: string | null;
  dataUltimaReentrada?: string | null;
  dtPrevisaoEntrega?: string | null;
  dtDevolucao: string | null;
  dataUltimoRegistro: string | null;
  matriculasWebri?: string[];
}

export interface QualificacaoWebriWorkflowResumoFilaDTO {
  faseLabel: string;
  faseCodigo:
    | 'AGUARDANDO_PAGAMENTO'
    | 'DEPOSITO_COBERTO'
    | 'MINUTA_WEBRI'
    | 'QUALIFICADO'
    | 'CALCULO_CUSTAS'
    | 'REGISTRADO'
    | 'DEVOLVIDO'
    | 'ENCERRADO_WEBRI'
    | 'EM_TRAMITE';
  responsavel: string | null;
  atualizadoEm: string | null;
  valorComplementoPendente?: number;
  qtdMinutasSemRegistro?: number;
  enviarCustasArisp?: boolean;
  origem?: 'SRVSQL_AO_VIVO' | 'BI_TAREFAS';
}

export type SemaforoContraditorioWebri = 'VERDE' | 'AMARELO' | 'VERMELHO';

export interface QualificacaoWebriAtoEditorDTO {
  atoId: number;
  matricula: number;
  seqAto: number;
  compleAto: string | null;
  tipoAtoPrefix: string | null;
  codigoAto: string;
  negocioId: number | null;
  negocioNome: string | null;
  codigoSrei: string | null;
  statusRegistro: 'MINUTA_SEM_REGISTRO' | 'REGISTRADO';
  dataAto: string | null;
  dataDigitacao: string | null;
  dataVersao: string | null;
  versao: number | null;
  impresso: boolean;
  valorAtoTotal: number;
  conferido: boolean;
  verificado: boolean;
  registradoUsuario: boolean;
  textoPuro: string | null;
}

export interface QualificacaoWebriNotaDevolutivaDTO {
  versaoId: number;
  andamentoId: number;
  versao: number;
  numeroDevolucao: number | null;
  dataDevolucao: string | null;
  impresso: boolean;
  conferido: boolean;
  verificado: boolean;
  devolvidoUsuario: boolean;
  textoPuro: string | null;
}

export interface QualificacaoContraditorioWebriProtocoloDTO {
  protocolo: number;
  numPrenotacao: number | null;
  protocoloEntidade: string | null;
  situacao: SituacaoProtocoloWebri;
  faseOperacionalWebri?: FaseOperacionalProtocoloWebri;
  financeiro?: QualificacaoWebriFinanceiroProtocoloDTO;
  minutasEmDigitacao?: QualificacaoWebriMinutaProtocoloDTO[];
  atosEditorWebri?: QualificacaoWebriAtoEditorDTO[];
  notasDevolutivasWebri?: QualificacaoWebriNotaDevolutivaDTO[];
  notasDevolutivasWebriPermissaoPendente?: boolean;
  tipoPrenotacao: number | null;
  tipoPrenotacaoDesc: string | null;
  nuncaExpira: boolean;
  duvida: boolean;
  dtRecep: string | null;
  dtPrenotacao: string | null;
  dtExpiraPrn: string | null;
  dtExpiraReentrada: string | null;
  dataUltimaReentrada: string | null;
  dataLimitePermanenciaContraditorio: string | null;
  dtPrevisaoEntrega: string | null;
  dtRetirada: string | null;
  dtDevolucao: string | null;
  dtDevolucaoLimite: string | null;
  dtCancelamento: string | null;
  dtParalisacao: string | null;
  obsParalisacao: string | null;
  dtEnvioJudicial: string | null;
  dtCancelJudicial: string | null;
  dataUltimoRegistro: string | null;
  flagRetirada: boolean;
  flagRegParcial: boolean;
  flagCancelamento: boolean;
  flagCancelPedParte: boolean;
  flagExpiraPrn: boolean;
  deferido: boolean;
  aptoQualificacao: boolean;
  qtdTitulosLinhas: number;
  qtdAtosTotal: number;
  qtdAndamentoMax: number;
  protocoloAnterior: number | null;
  protocoloPosterior: number | null;
}

export interface QualificacaoContraditorioWebriMatriculaDTO {
  matricula: number;
  complemento: string | null;
  cnm: string | null;
  situacao: number | null;
  temContrLivro: boolean;
  bloqueioAtivo: boolean;
  dataBloqueio: string | null;
  dataBloqueioImovel: string | null;
  dataCancelIndisponibilidade: string | null;
  encerrada: boolean;
  livroEncerradoData: string | null;
  ultimoSeqAtoWebri: number | null;
  ultimoCompleAtoWebri: string | null;
  ultimaDataAtoWebri: string | null;
  ultimaDataDigitacaoWebri: string | null;
  ultimoSeqAtoSiplania: number | null;
  novoAtoAposSiplania: boolean;
  possuiMinutaNaoRegistrada?: boolean;
}

export interface QualificacaoContraditorioWebriConcorrenteDTO {
  matricula: number;
  protocolo: number;
  numPrenotacao: number | null;
  protocoloEntidade: string | null;
  situacao: Exclude<SituacaoProtocoloWebri, 'NAO_ENCONTRADO'>;
  ativo: boolean;
  relacaoComAtual: 'ANTERIOR_PRIORITARIO' | 'POSTERIOR_CONCORRENTE' | 'CONCORRENTE';
  tipoPrenotacao: number | null;
  tipoPrenotacaoDesc: string | null;
  tipoEspecialBloqueio: boolean;
  dtRecep: string | null;
  dtPrenotacao: string | null;
  dtExpiraPrn: string | null;
  dtExpiraReentrada?: string | null;
  dtRetirada: string | null;
  dtDevolucao: string | null;
  dataUltimoRegistro: string | null;
  entrouAposRoboSiplania: boolean;
}

export interface QualificacaoContraditorioWebriAlertaDTO {
  nivel: 'CRITICO' | 'ATENCAO' | 'INFO';
  codigo: string;
  titulo: string;
  detalhe: string;
  matricula?: number;
  protocolo?: number;
}

export interface QualificacaoWebriOutroAtoEditorMatriculaDTO {
  atoId: number;
  matricula: number;
  seqAto: number;
  compleAto: string | null;
  tipoAtoPrefix: string | null;
  codigoAto: string;
  negocioNome: string | null;
  protocoloVinculado: number | null;
  dataDigitacao: string | null;
  dataVersao: string | null;
  versao: number | null;
  impresso: boolean;
}

export interface QualificacaoContraditorioWebriDTO {
  webriOk: boolean;
  consultadoEm: string;
  duracaoMs: number;
  semaforo: SemaforoContraditorioWebri;
  protocoloConsultado: number | null;
  siplaniaRoboAtualizadoEm: string | null;
  matriculasConsultadas: number[];
  protocoloAtual: QualificacaoContraditorioWebriProtocoloDTO | null;
  matriculas: QualificacaoContraditorioWebriMatriculaDTO[];
  concorrentes: QualificacaoContraditorioWebriConcorrenteDTO[];
  outrosAtosEditorMatricula?: QualificacaoWebriOutroAtoEditorMatriculaDTO[];
  alertas: QualificacaoContraditorioWebriAlertaDTO[];
  avisosDegradacao: string[];
  tarefasWebri?: QualificacaoWebriTarefaWorkflowDTO[];
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function executarJobQualificacaoViaConnector<T>(params: {
  tenantId: string;
  userId: string;
  type:
    | 'qualificacao_fila'
    | 'qualificacao_dossie'
    | 'qualificacao_documento_ocr'
    | 'qualificacao_contraditorio_webri'
    | 'qualificacao_atos_webri_lote'
    | 'qualificacao_extrair_titulo_srvfiles'
    | 'qualificacao_dr_drill';
  payload: Record<string, unknown>;
  maxWaitMs?: number;
  pollIntervalMs?: number;
}): Promise<QualificacaoJobOutcome<T>> {
  const effective = await resolveEffectiveDocumentConnector(params.tenantId);
  if (!effective) {
    return {
      ok: false,
      statusHttp: 503,
      connectorId: null,
      data: null,
      error:
        'Nenhum Connector ATIVO online disponível para consultar SRVSIPLANIA\\SiplanIA em modo somente leitura.',
    };
  }

  const created = await createJob(params.tenantId, params.userId, effective.connectorId, {
    type: params.type,
    query: JSON.stringify(params.payload),
    forceFresh: true,
  });

  if (!created) {
    return {
      ok: false,
      statusHttp: 503,
      connectorId: effective.connectorId,
      data: null,
      error: 'Não foi possível enfileirar a consulta no Connector (fila ocupada ou rate-limit).',
    };
  }

  const jobId = typeof created === 'string' ? created : created.id;
  if (!jobId) {
    return {
      ok: false,
      statusHttp: 503,
      connectorId: effective.connectorId,
      data: null,
      error: 'Identificador da consulta não retornado pelo servidor.',
    };
  }

  const maxWaitMs = params.maxWaitMs ?? 25_000;
  const pollIntervalMs = params.pollIntervalMs ?? 350;
  const startedAt = Date.now();

  let currentJobId = jobId;
  let retryCount = 0;
  let status: 'queued' | 'running' | 'complete' | 'failed' =
    typeof created === 'string' ? 'queued' : created.status;
  let result: unknown = typeof created === 'string' ? null : (created.result ?? null);

  while (status !== 'complete' && status !== 'failed') {
    if (Date.now() - startedAt >= maxWaitMs) {
      return {
        ok: false,
        statusHttp: 504,
        connectorId: effective.connectorId,
        data: null,
        error:
          'Tempo limite aguardando o Connector. Verifique se o FIORIX Connector está atualizado com suporte aos jobs de Qualificação Registral.',
      };
    }
    await sleep(pollIntervalMs);
    const fetched = await readSearch(currentJobId, params.tenantId, params.userId);
    if (!fetched) {
      if (retryCount === 0 && Date.now() - startedAt < maxWaitMs - 3_000) {
        retryCount += 1;
        const retried = await createJob(params.tenantId, params.userId, effective.connectorId, {
          type: params.type,
          query: JSON.stringify(params.payload),
          forceFresh: true,
        });
        const retryJobId = retried ? (typeof retried === 'string' ? retried : retried.id) : null;
        if (retryJobId) {
          currentJobId = retryJobId;
          status = retried && typeof retried !== 'string' ? retried.status : 'queued';
          result = retried && typeof retried !== 'string' ? (retried.result ?? null) : null;
          continue;
        }
      }
      return {
        ok: false,
        statusHttp: 503,
        connectorId: effective.connectorId,
        data: null,
        error: 'A tarefa expirou antes de concluir no Connector.',
      };
    }
    status = fetched.status;
    result = fetched.result;
  }

  if (status === 'failed') {
    const errText =
      result && typeof result === 'object' && 'error' in (result as Record<string, unknown>)
        ? String((result as Record<string, unknown>).error ?? 'Falha na consulta ao SiplanIA.')
        : 'Falha na consulta somente leitura ao SRVSIPLANIA\\SiplanIA.';
    return {
      ok: false,
      statusHttp: 503,
      connectorId: effective.connectorId,
      data: null,
      error: errText,
    };
  }

  return {
    ok: true,
    statusHttp: 200,
    connectorId: effective.connectorId,
    data: result as T,
    error: null,
  };
}

export function buscarFilaQualificacaoViaConnector(params: {
  tenantId: string;
  userId: string;
  limit?: number;
  cursorId?: number | null;
  apenasAbertos?: boolean;
  roboStatus?: string | null;
  searchProtocolo?: string | null;
  siplaniaMode?: 'AUTO' | 'WEBRI_ONLY';
}) {
  return executarJobQualificacaoViaConnector<{
    ok: boolean;
    items: QualificacaoProcessoFilaDTO[];
    modoContingencia?: boolean;
    origemFila?: string;
    motivoContingencia?: string | null;
    coletadoEm: string;
  }>({
    tenantId: params.tenantId,
    userId: params.userId,
    type: 'qualificacao_fila',
    payload: {
      limit: params.limit ?? 30,
      cursorId: params.cursorId ?? null,
      apenasAbertos: Boolean(params.apenasAbertos),
      roboStatus: params.roboStatus ?? null,
      searchProtocolo: params.searchProtocolo ?? null,
      siplaniaMode: params.siplaniaMode ?? 'AUTO',
    },
  });
}

export function buscarDossieQualificacaoViaConnector(params: {
  tenantId: string;
  userId: string;
  recepcaoProcessoId?: number;
  numeroProtocolo?: string;
  siplaniaMode?: 'AUTO' | 'WEBRI_ONLY';
}) {
  return executarJobQualificacaoViaConnector<{
    ok: boolean;
    dossie: QualificacaoDossieDTO | null;
    modoContingencia?: boolean;
    origemDossie?: string;
    motivoContingencia?: string | null;
    coletadoEm: string;
  }>({
    tenantId: params.tenantId,
    userId: params.userId,
    type: 'qualificacao_dossie',
    payload: {
      recepcaoProcessoId: params.recepcaoProcessoId,
      numeroProtocolo: params.numeroProtocolo,
      siplaniaMode: params.siplaniaMode ?? 'AUTO',
    },
  });
}

export function buscarPaginasOcrDocumentoViaConnector(params: {
  tenantId: string;
  userId: string;
  recepcaoDocumentoId: number;
  paginaInicial?: number;
  limitePaginas?: number;
}) {
  return executarJobQualificacaoViaConnector<{
    ok: boolean;
    paginas: QualificacaoPaginaOcrDTO[];
    coletadoEm: string;
  }>({
    tenantId: params.tenantId,
    userId: params.userId,
    type: 'qualificacao_documento_ocr',
    payload: {
      recepcaoDocumentoId: params.recepcaoDocumentoId,
      paginaInicial: params.paginaInicial ?? 1,
      limitePaginas: params.limitePaginas ?? 10,
    },
  });
}

export function consultarContraditorioWebriViaConnector(params: {
  tenantId: string;
  userId: string;
  numeroProtocolo?: number | string | null;
  matriculas: Array<number | string>;
  siplaniaRoboAtualizadoEm?: string | null;
  ultimosAtosSiplania?: Record<string, number | null>;
}) {
  return executarJobQualificacaoViaConnector<{
    ok?: boolean;
    contraditorioWebri?: QualificacaoContraditorioWebriDTO;
    coletadoEm?: string;
    files?: unknown;
  }>({
    tenantId: params.tenantId,
    userId: params.userId,
    type: 'qualificacao_contraditorio_webri',
    maxWaitMs: 15_000,
    pollIntervalMs: 250,
    payload: {
      numeroProtocolo: params.numeroProtocolo ?? null,
      matriculas: params.matriculas,
      siplaniaRoboAtualizadoEm: params.siplaniaRoboAtualizadoEm ?? null,
      ultimosAtosSiplania: params.ultimosAtosSiplania ?? {},
    },
  });
}

export function consultarAtosEditorWebriLoteViaConnector(params: {
  tenantId: string;
  userId: string;
  protocolos: Array<number | string>;
}) {
  return executarJobQualificacaoViaConnector<{
    ok?: boolean;
    atosPorProtocolo?: Record<string, QualificacaoWebriAtoEditorDTO[]>;
    coletadoEm?: string;
  }>({
    tenantId: params.tenantId,
    userId: params.userId,
    type: 'qualificacao_atos_webri_lote',
    maxWaitMs: 20_000,
    pollIntervalMs: 300,
    payload: {
      protocolos: params.protocolos.slice(0, 50),
    },
  });
}

export interface DocumentoTextoExtraidoSrvfilesDTO {
  nomeArquivo: string;
  caminhoArquivo: string;
  isTitulo: boolean;
  tamanhoBytes: number;
  paginasLidas: number;
  totalPaginasArquivo: number;
  totalCharsOriginal: number;
  truncado: boolean;
  metodoExtracao: 'pdf_native_unpdf' | 'pdf_multimodal_base64' | 'docx_raw' | 'erro';
  texto: string;
  paginas: Array<{ numeroPagina: number; texto: string }>;
  pdfBase64Fallback?: string | null;
  erro?: string | null;
}

export interface ResultadoExtracaoTituloSrvfilesDTO {
  ok: boolean;
  numeroProtocolo: number | null;
  documentos: DocumentoTextoExtraidoSrvfilesDTO[];
  totalCharsExtraidos: number;
  duracaoMs: number;
  coletadoEm: string;
}

export function extrairTextoTituloSrvfilesViaConnector(params: {
  tenantId: string;
  userId: string;
  numeroProtocolo?: number | string | null;
  caminhosPreferenciais?: Array<{
    nomeArquivo?: string | null;
    caminhoArquivo?: string | null;
    isTitulo?: boolean;
  }>;
  maxDocs?: number;
  maxPaginasPrincipal?: number;
  maxPaginasAnexo?: number;
  maxCharsPorDoc?: number;
}) {
  return executarJobQualificacaoViaConnector<ResultadoExtracaoTituloSrvfilesDTO>({
    tenantId: params.tenantId,
    userId: params.userId,
    type: 'qualificacao_extrair_titulo_srvfiles',
    maxWaitMs: 30_000,
    pollIntervalMs: 300,
    payload: {
      numeroProtocolo: params.numeroProtocolo ?? null,
      caminhosPreferenciais: (params.caminhosPreferenciais ?? []).slice(0, 12),
      maxDocs: params.maxDocs ?? 3,
      maxPaginasPrincipal: params.maxPaginasPrincipal ?? 15,
      maxPaginasAnexo: params.maxPaginasAnexo ?? 4,
      maxCharsPorDoc: params.maxCharsPorDoc ?? 24_000,
    },
  });
}

export interface ResultadoDrDrillConnectorDTO {
  ok: boolean;
  executadoEm: string;
  circuitoSiplaniaAberto: boolean;
  janelaNoturnaAtiva: boolean;
  filaWebri: {
    ok: boolean;
    qtdProtocolos: number;
    primeiroProtocolo: string | null;
    duracaoMs: number;
    erro: string | null;
  };
  dossieContingencia: {
    ok: boolean;
    protocolo: string;
    qtdDocumentos: number;
    qtdMatriculas: number;
    temTituloPrincipal: boolean;
    duracaoMs: number;
    erro: string | null;
  };
  extracaoSrvfiles: {
    ok: boolean;
    metodoExtracao: string | null;
    paginasLidas: number;
    totalCharsExtraidos: number;
    duracaoMs: number;
    erro: string | null;
  };
  duracaoTotalMs: number;
}

export function executarDrDrillContingenciaViaConnector(params: {
  tenantId: string;
  userId: string;
  numeroProtocoloTeste?: string | number | null;
}) {
  return executarJobQualificacaoViaConnector<ResultadoDrDrillConnectorDTO>({
    tenantId: params.tenantId,
    userId: params.userId,
    type: 'qualificacao_dr_drill',
    maxWaitMs: 25_000,
    pollIntervalMs: 300,
    payload: {
      numeroProtocoloTeste: params.numeroProtocoloTeste ?? '652771',
    },
  });
}
