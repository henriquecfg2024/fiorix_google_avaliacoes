export type MapaRegistralNatureza = 'RURAL' | 'URBANO_FEDERAL';

export type MapaRegistralItemStatus =
  | 'PENDENTE_REVISAO'
  | 'APTO'
  | 'COM_PENDENCIA'
  | 'DESCARTADO';

export type MapaRegistralCompetenciaStatus =
  | 'ANTERIOR_EXIGENCIA'
  | 'MES_VIGENTE'
  | 'EM_ATRASO'
  | 'AGUARDANDO_ENVIO'
  | 'EM_REVISAO'
  | 'VALIDADO_ONR'
  | 'ENVIADO_PARCIAL'
  | 'ENVIO_RETROATIVO'
  | 'CONCLUIDO'
  | 'AUSENCIA_DECLARADA';

export type MapaRegistralExportacaoEscopo = 'RURAL' | 'URBANO' | 'AUSENCIA_ATOS';
export type MapaRegistralModoGeracao = 'OFICIAL' | 'RASCUNHO_REVISAO';
export type MapaRegistralExportacaoStatusEnvio = 'PENDENTE' | 'ENVIADO' | 'SUBSTITUIDO';

export interface OnrValidationErrorDTO {
  path: string;
  code: string;
  message: string;
  propertyIndex?: number;
  field?: string;
  expected?: string;
  received?: string;
  line?: number;
}

export interface MapaRegistralCompetenciaDTO {
  id: string;
  ano: number;
  mes: number;
  mesLabel: string;
  cns: string;
  status: MapaRegistralCompetenciaStatus;
  prazoLegal: string; // YYYY-MM-DD
  emAtraso: boolean;
  mesVigente: boolean;
  ultimaAuditoriaEm: string | null;
  qtdRurais: number;
  qtdUrbanosFederais: number;
  qtdAptos: number;
  qtdComPendencia: number;
  qtdDescartados: number;
  ausenciaDeclaradaEm: string | null;
  ausenciaDeclaradaPorNome: string | null;
  ausenciaProtocoloOnr: string | null;
  ausenciaJustificativa: string | null;
  protocolosEnvioOnr: string[];
  fechada: boolean;
  emRetificacao: boolean;
  retificacaoAbertaEm: string | null;
  retificacaoAbertaPorNome: string | null;
  retificacaoMotivo: string | null;
}

export type CarMatchFonte =
  | 'MEMORIA'
  | 'SICAR_AUTO'
  | 'SICAR_SUGESTAO'
  | 'SEM_CAR_REGIAO'
  | 'MANUAL';

export interface GeoMetadataDTO {
  utmPointsCount: number;
  sampleLatLon: Array<[number, number]>;
  centroidLatLon: [number, number] | null;
  bboxMatricula: {
    minLat: number;
    maxLat: number;
    minLon: number;
    maxLon: number;
  } | null;
  areaHaExtraida: number | null;
}

export interface CarSuggestionDTO {
  codImovel: string;
  score: number;
  numAreaHa: number;
  areaDiffPct: number | null;
  distM: number;
  inside: boolean;
  datCriacao: string | null;
  indStatus: string;
  desCondic: string | null;
  municipio: string;
  uf: string;
  matchedGroupMatriculas?: number;
  totalGroupMatriculas?: number;
  motivos: string[];
}

export interface SicarBaseStatusDTO {
  totalCarregados: number;
  ativosCount: number;
  municipios: Array<{ uf: string; municipio: string; count: number }>;
  ultimaCargaEm: string | null;
  arquivoOrigem: string | null;
  importadoPor: string | null;
}

export interface MapaRegistralItemDTO {
  id: string;
  competenciaId: string;
  recordKey: string;
  matricula: number;
  cnm: string | null;
  cnmCalculadoAutomaticamente: boolean;
  natureza: MapaRegistralNatureza;
  atoTipo: string | null;
  tipoAto: number | null;
  numeroAto: string | null;
  dataAto: string | null; // YYYY-MM-DD
  protocoloPrenotacao: number | null;
  dataProtocoloPrenotacao: string | null;
  decisaoJud: boolean;
  sinalizacaoIptu: boolean;
  sicarEstadualDetectado: string | null;
  entidadeFederalDetectada: string | null;
  status: MapaRegistralItemStatus;
  motivoDescarte: string | null;
  categoriaExclusao: string | null;
  trechoOcr: string | null;
  payloadJson: Record<string, unknown>;
  errosValidacao: OnrValidationErrorDTO[];
  qtdErrosOnr: number;
  carMatchScore: number | null;
  carMatchFonte: CarMatchFonte | null;
  carSuggestions: CarSuggestionDTO[];
  geoMetadata: GeoMetadataDTO | null;
  revisadoPorNome: string | null;
  revisadoEm: string | null;
}

export interface MapaRegistralCadastroImovelDTO {
  id: string;
  matricula: number;
  cnm: string | null;
  naturezaConfirmada: string;
  carFederal: string | null;
  sicarEstadual: string | null;
  cib: string | null;
  codSncr: string | null;
  ccir: string | null;
  certificacaoIncra: boolean;
  codigoIncra: string | null;
  nomeImovel: string | null;
  areaTotalM2: number | null;
  logradouro: string | null;
  complemento: string | null;
  cep: string | null;
  codIbgeMunicipio: number;
  uf: number;
  atualizadoPorNome: string | null;
  updatedAt: string;
}

export interface MapaRegistralExportacaoResumoItem {
  matricula: number;
  cnm: string | null;
  natureza: string;
  atoTipo: string | null;
  dataAto: string | null;
  decisaoJud: boolean;
}

export interface MapaRegistralDescartadoResumoItem {
  matricula: number;
  natureza: string;
  atoTipo: string | null;
  dataAto: string | null;
  categoriaExclusao: string | null;
  motivoDescarte: string | null;
}

export interface MapaRegistralExportacaoDTO {
  id: string;
  competenciaId: string;
  ano: number;
  mes: number;
  cns: string;
  escopo: MapaRegistralExportacaoEscopo;
  modoGeracao: MapaRegistralModoGeracao;
  versaoSchema: string;
  nomeArquivoJson: string;
  qtdImoveis: number;
  qtdDescartadosNaCompetencia: number;
  sha256: string;
  validadoOnr: boolean;
  errosOnrCount: number;
  errosOnr: OnrValidationErrorDTO[];
  itensResumo: MapaRegistralExportacaoResumoItem[];
  descartadosResumo: MapaRegistralDescartadoResumoItem[];
  geradoPorNome: string | null;
  geradoEm: string;
  statusEnvio: MapaRegistralExportacaoStatusEnvio;
  substituidoPorId: string | null;
  substituidoEm: string | null;
  enviadoEm: string | null;
  protocoloOnr: string | null;
  observacaoEnvio: string | null;
  comprovanteEnvioNome: string | null;
  comprovanteEnvioMime: string | null;
  confirmadoPorNome: string | null;
}

export interface MapaRegistralPainelDTO {
  ano: number;
  mes: number;
  cns: string;
  competencia: MapaRegistralCompetenciaDTO;
  faixaAnual: MapaRegistralCompetenciaDTO[];
  kpis: {
    ruraisPeriodo: number;
    urbanosFederaisPeriodo: number;
    aptosExportacao: number;
    comPendencias: number;
  };
  itens: MapaRegistralItemDTO[];
  descartados: MapaRegistralItemDTO[];
}

export interface MapaRegistralLotePreviaDTO {
  escopo: 'RURAL' | 'URBANO';
  qtdItensTotal: number;
  qtdAptos: number;
  qtdComPendencia: number;
  apenasPendenciaCarExterno: boolean;
  podeGerarOficial: boolean;
  podeGerarRascunho: boolean;
  validadoOnr: boolean;
  errosOnr: OnrValidationErrorDTO[];
  matriculas: number[];
  enviadoOficial: boolean;
  protocoloEnviado: string | null;
  enviadoEm: string | null;
  bloqueadoPorEnvio: boolean;
}

export interface MapaRegistralPreviaDTO {
  ano: number;
  mes: number;
  cns: string;
  competencia: MapaRegistralCompetenciaDTO;
  rural: MapaRegistralLotePreviaDTO;
  urbano: MapaRegistralLotePreviaDTO;
  podeDeclararAusencia: boolean;
  motivoBloqueioAusencia: string | null;
  descartadosCount: number;
}

export interface MapaRegistralRelatorioDTO {
  ano: number;
  mes: number | 'todos';
  cns: string;
  totais: {
    rurais: number;
    urbanosFederais: number;
    aptos: number;
    comPendencias: number;
    descartados: number;
    lotesEnviados: number;
    mesesEmAtraso: number;
  };
  evolucaoMensal: MapaRegistralCompetenciaDTO[];
  exportacoes: MapaRegistralExportacaoDTO[];
  itens: MapaRegistralItemDTO[];
}
