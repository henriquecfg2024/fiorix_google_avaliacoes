/**
 * Corpus canônico e helpers puros do motor vetorial `fiorix_ia` (browser + server safe).
 * Não importa `prisma` nem módulos exclusivos de Node.
 */
import type { FatorExigenciaNota } from './dossie-workspace';

export type TipoNormaFiorixIa =
  | 'LEI_FEDERAL'
  | 'LEI_ESTADUAL_SP'
  | 'LEI_MUNICIPAL_SP'
  | 'NSCGJ_SP'
  | 'PROVIMENTO_CNJ'
  | 'ITN_ONR'
  | 'DECISAO_1VRP_CSM'
  | 'COMUNICADO_CGJ_SP'
  | 'COMUNICADO_ANOREG_ARISP'
  | 'ENTENDIMENTO_7RI';

export type EsferaFiorixIa =
  | 'FEDERAL'
  | 'ESTADUAL_SP'
  | 'MUNICIPAL_SP'
  | 'ONR_CNJ'
  | 'SERVENTIA';

export type StatusNormaFiorixIa = 'A_VALIDAR' | 'VIGENTE' | 'REVOGADO' | 'SUSPENSO';

export const TIPO_NORMA_LABELS: Record<TipoNormaFiorixIa, string> = {
  LEI_FEDERAL: 'Lei Federal',
  LEI_ESTADUAL_SP: 'Lei Estadual SP',
  LEI_MUNICIPAL_SP: 'Lei Municipal SP',
  NSCGJ_SP: 'NSCGJ-SP',
  PROVIMENTO_CNJ: 'Provimento CNJ',
  ITN_ONR: 'ITN / ONR',
  DECISAO_1VRP_CSM: '1ª VRP-SP / CSM-SP',
  COMUNICADO_CGJ_SP: 'Comunicado CGJ-SP',
  COMUNICADO_ANOREG_ARISP: 'Comunicado ANOREG/ARISP',
  ENTENDIMENTO_7RI: 'Entendimento Interno 7º RI',
};

export interface CorpusDispositivoSeed {
  codigoDispositivo: string;
  caminhoHierarquico: string;
  textoIntegral: string;
  resumoPratico: string;
}

export interface CorpusNormaSeed {
  id: string;
  tipoNorma: TipoNormaFiorixIa;
  esfera: EsferaFiorixIa;
  identificacao: string;
  titulo: string;
  orgaoEmissor: string;
  status: StatusNormaFiorixIa;
  vigenciaInicio: string | null;
  urlOficial: string;
  resumoExecutivo: string;
  dispositivos: CorpusDispositivoSeed[];
}

export interface FiorixIaNormaResumoDTO {
  id: string;
  tipoNorma: TipoNormaFiorixIa;
  esfera: EsferaFiorixIa;
  identificacao: string;
  titulo: string;
  orgaoEmissor: string;
  status: StatusNormaFiorixIa;
  urlOficial: string | null;
  resumoExecutivo: string | null;
  aprendaMaisNormaId: string | null;
  qtdChunks: number;
  qtdEmbeddings: number;
  atualizadoEm: string;
}

export interface FiorixIaChunkCitacaoDTO {
  id: string;
  normaId: string;
  identificacao: string;
  tituloNorma: string;
  tipoNorma: TipoNormaFiorixIa;
  status: StatusNormaFiorixIa;
  codigoDispositivo: string;
  caminhoHierarquico: string | null;
  textoIntegral: string;
  resumoPratico: string | null;
  urlOficial: string | null;
  score: number;
}

export interface FiorixIaEstatisticasDTO {
  pgvectorInstalado: boolean;
  totalNormas: number;
  normasVigentes: number;
  normasRevogadasOuSuspensas: number;
  totalChunks: number;
  chunksComEmbedding: number;
  chunksAtivos?: number;
  chunksAtivosComEmbedding?: number;
  totalConsultasAuditadas: number;
  embeddingProviderConfigurado: 'GEMINI' | 'OPENAI' | null;
  llmConfigurado: boolean;
  totalPrompts7Ri?: number;
  promptsComEmbedding?: number;
  totalTesesAcervoDevolucao?: number;
  tesesAcervo20252026?: number;
  tesesAcervoComEmbedding?: number;
  arquivosDevolucaoProcessados?: number;
  arquivosDevolucaoTotal?: number;
  ultimaIngestaoStatus?: string | null;
  totalAtosPadraoOuroWebri?: number;
  negociosPadraoOuroCobertos?: number;
}

export interface AcervoNotaDevolutivaHitDTO {
  id: string;
  fator: string;
  tipoTitulo: string;
  tituloCurto: string;
  textoExigenciaAnon: string;
  normasCitadas: string[];
  precedentesCitados: string[];
  pastasOrigem: string[];
  frequenciaTotal: number;
  ocorrencias20252026: number;
  primeiroAno: number;
  ultimoAno: number;
  statusVigenciaAcervo: 'ATUAL_2025_2026' | 'RECENTE_2022_2024' | 'HISTORICA_CONFERIR_VIGENCIA';
  conferirVigencia: boolean;
  alertaVigencia: string | null;
  score: number;
}

export interface PromptAto7RiResumoDTO {
  id: string;
  slug: string;
  codigoOrdem: string | null;
  siplanId: number | null;
  naturezaIdSiplan: number | null;
  codigoItn004: string | null;
  tipoAto: 'REGISTRO' | 'AVERBACAO' | 'BLOCO_BASE';
  nomeModelo: string;
  negocioJuridico: string;
  categoria: string | null;
  versao: string | null;
  status: string;
  webriPkIds: number[];
  blocosUtilizados: string[];
  tags: string[];
  promptMestreMd: string;
  exemplosJson: unknown;
  regrasAntiErroJson: unknown;
  linterScore: number;
  temEmbedding: boolean;
}

export interface FiorixIaSugestaoExigenciaDTO {
  fator: FatorExigenciaNota;
  titulo: string;
  descricao: string;
  baseLegal: string;
}

export interface FiorixIaRespostaAssistenteDTO {
  modoBusca: 'HIBRIDO_PGVECTOR_RRF' | 'FTS_DETERMINISTICO';
  modeloLlm: string;
  respostaObjetiva: string;
  pontosPraticos: string[];
  sugestaoExigencia: FiorixIaSugestaoExigenciaDTO | null;
  fontesCitadas: FiorixIaChunkCitacaoDTO[];
  avisoVigencia: string;
  duracaoMs: number;
}

export const CORPUS_CANONICO_7RI: readonly CorpusNormaSeed[] = [
  {
    id: 'seed-lrp-6015-1973',
    tipoNorma: 'LEI_FEDERAL',
    esfera: 'FEDERAL',
    identificacao: 'Lei nº 6.015/1973 (LRP)',
    titulo: 'Lei de Registros Públicos — Registro de Imóveis',
    orgaoEmissor: 'Congresso Nacional',
    status: 'VIGENTE',
    vigenciaInicio: '1976-01-01',
    urlOficial: 'https://www.planalto.gov.br/ccivil_03/leis/l6015compilada.htm',
    resumoExecutivo:
      'Disciplina os princípios registrais, prenotação, prioridade, continuidade, especialidade, qualificação e nota devolutiva no Registro de Imóveis.',
    dispositivos: [
      {
        codigoDispositivo: 'Art. 13',
        caminhoHierarquico: 'Título I > Princípio da Instância / Rogação',
        textoIntegral:
          'Os atos do registro serão praticados por ordem judicial, a requerimento verbal ou escrito dos interessados, ou a requerimento do Ministério Público, quando a lei autorizar.',
        resumoPratico:
          'A serventia não atua de ofício fora das hipóteses legais; exigir requerimento claro dos atos pretendidos.',
      },
      {
        codigoDispositivo: 'Art. 176',
        caminhoHierarquico: 'Título V > Matrícula e Especialidade',
        textoIntegral:
          'Cada imóvel terá matrícula própria com identificação precisa (características, confrontações, localização, área e contribuinte municipal/SQL), além da qualificação completa de todas as partes (nome, CPF/CNPJ, estado civil, regime de bens, profissão e domicílio).',
        resumoPratico:
          'Verificar especialidade objetiva (imóvel/SQL) e subjetiva (CPF/CNPJ, estado civil e regime de bens) antes de qualificar como apto.',
      },
      {
        codigoDispositivo: 'Arts. 186 e 191',
        caminhoHierarquico: 'Título V > Prioridade e Prenotação',
        textoIntegral:
          'O número de ordem determina a prioridade do título, e esta a preferência dos direitos reais. Prevalecerão, para efeito de prioridade, os títulos apresentados anteriormente em relação aos contraditórios posteriores.',
        resumoPratico:
          'Havendo protocolo anterior em aberto sobre a mesma matrícula (ex.: sinal vermelho no WebRI ao Vivo), o título posterior aguarda solução da prioridade legal.',
      },
      {
        codigoDispositivo: 'Arts. 188 e 205',
        caminhoHierarquico: 'Título V > Prazos de Qualificação e Prenotação',
        textoIntegral:
          'Protocolizado o título, proceder-se-á ao registro ou à emissão de nota de exigências dentro do prazo legal vigente. Cessarão automaticamente os efeitos da prenotação se, decorrido o prazo legal da prenotação, o título não tiver sido registrado por omissão do interessado.',
        resumoPratico:
          'Conferir sempre a data de expiração da prenotação no WebRI (`DtExpiraPrn`) e prazos diferenciados (REURB, usucapião, dúvida).',
      },
      {
        codigoDispositivo: 'Arts. 195 e 237',
        caminhoHierarquico: 'Título V > Princípio da Continuidade',
        textoIntegral:
          'Se o imóvel não estiver matriculado ou registrado em nome do outorgante, exigir-se-á a prévia matrícula e o registro do título anterior. Ainda que o imóvel esteja matriculado, não se fará registro que dependa da apresentação de título anterior, a fim de que se preserve a continuidade do registro.',
        resumoPratico:
          'O transmitente deve coincidir exatamente com o titular inscrito na matrícula; alterações de estado civil ou nome exigem averbação prévia.',
      },
      {
        codigoDispositivo: 'Art. 198',
        caminhoHierarquico: 'Título V > Nota Devolutiva e Dúvida Registral',
        textoIntegral:
          'Se houver exigência a ser satisfeita, ela será indicada por escrito em uma única nota devolutiva clara, objetiva e fundamentada. Não se conformando o apresentante com a exigência ou não a podendo satisfazer, o título poderá ser remetido ao juízo competente em procedimento de dúvida.',
        resumoPratico:
          'Agrupar todas as exigências por fator em nota única, em linguagem cortês, sem misturar anotações internas do escrevente.',
      },
      {
        codigoDispositivo: 'Arts. 221 e 225',
        caminhoHierarquico: 'Título V > Títulos Admitidos e Especialidade Objetiva',
        textoIntegral:
          'Somente são admitidos registro de escrituras públicas, instrumentos particulares previstos em lei, atos autênticos de países estrangeiros legalizados, cartas de sentença/mandados judiciais e contratos/termos administrativos. Os tabeliães e juízes farão com que nos títulos os imóveis sejam identificados conforme a matrícula.',
        resumoPratico:
          'Validar forma legal do título, integridade das páginas, assinaturas/reconhecimentos e aderência integral da descrição ao LV2.',
      },
      {
        codigoDispositivo: 'Art. 289',
        caminhoHierarquico: 'Título V > Fiscalização Tributária',
        textoIntegral:
          'No exercício de suas funções, cumpre aos oficiais de registro fazer rigorosa fiscalização do pagamento dos impostos devidos por força dos atos que lhes forem apresentados em razão do ofício.',
        resumoPratico:
          'Conferir recolhimento quitado ou reconhecimento formal de isenção/imunidade de ITBI-SP/ITCMD antes da homologação.',
      },
    ],
  },
  {
    id: 'seed-lei-8935-1994',
    tipoNorma: 'LEI_FEDERAL',
    esfera: 'FEDERAL',
    identificacao: 'Lei nº 8.935/1994',
    titulo: 'Lei dos Notários e Registradores — Competência e Outorga',
    orgaoEmissor: 'Congresso Nacional',
    status: 'VIGENTE',
    vigenciaInicio: '1994-11-21',
    urlOficial: 'https://www.planalto.gov.br/ccivil_03/leis/l8935.htm',
    resumoExecutivo:
      'Regulamenta o exercício da fé pública e exige outorga nominal (Oficial, Substituto ou Escrevente Autorizado) para prática e homologação de atos.',
    dispositivos: [
      {
        codigoDispositivo: 'Art. 20',
        caminhoHierarquico: 'Título I > Prepostos e Fé Pública',
        textoIntegral:
          'Os notários e os oficiais de registro poderão, para o desempenho de suas funções, contratar escreventes, dentre eles escolhendo os substitutos. Os substitutos poderão praticar todos os atos que o oficial entender necessários, inclusive homologação e qualificação final.',
        resumoPratico:
          'Perfis técnicos (`ADMIN`/`MASTER`) sem outorga registral nominal não substituem a aprovação humana de qualificação no FIORIX.',
      },
    ],
  },
  {
    id: 'seed-codigo-civil-10406-2002',
    tipoNorma: 'LEI_FEDERAL',
    esfera: 'FEDERAL',
    identificacao: 'Lei nº 10.406/2002 (CC)',
    titulo: 'Código Civil — Mandato, Propriedade e Outorga Conjugal',
    orgaoEmissor: 'Congresso Nacional',
    status: 'VIGENTE',
    vigenciaInicio: '2003-01-11',
    urlOficial: 'https://www.planalto.gov.br/ccivil_03/leis/2002/l10406compilada.htm',
    resumoExecutivo:
      'Rege representação por procuração, transmissão da propriedade imóvel pelo registro e exigência de outorga/vênia conjugal.',
    dispositivos: [
      {
        codigoDispositivo: 'Arts. 653 e 661',
        caminhoHierarquico: 'Direito das Obrigações > Mandato e Procuração',
        textoIntegral:
          'O mandato em termos gerais só confere poderes de administração. Para alienar, hipotecar, transigir ou praticar atos que exorbitem da administração ordinária, depende a procuração de poderes especiais e expressos.',
        resumoPratico:
          'Conferir poderes específicos, prazo de validade, substabelecimentos e identificação do imóvel na procuração.',
      },
      {
        codigoDispositivo: 'Art. 1.245',
        caminhoHierarquico: 'Direito das Coisas > Aquisição pelo Registro',
        textoIntegral:
          'Transfere-se entre vivos a propriedade mediante o registro do título translativo no Registro de Imóveis. Enquanto não se registrar o título translativo, o alienante continua a ser havido como dono do imóvel.',
        resumoPratico:
          'Garante que a disponibilidade permanece com o titular registral até a efetiva lavratura no WebRI.',
      },
      {
        codigoDispositivo: 'Art. 1.647',
        caminhoHierarquico: 'Direito de Família > Outorga Conjugal',
        textoIntegral:
          'Ressalvado o disposto no art. 1.648, nenhum dos cônjuges pode, sem autorização do outro, exceto no regime da separação absoluta, alienar ou gravar de ônus real os bens imóveis.',
        resumoPratico:
          'Validar regime de bens (inclusive pacto antenupcial registrado) e assinatura/anuência do cônjuge quando exigida.',
      },
    ],
  },
  {
    id: 'seed-nscgj-sp-cap-xx',
    tipoNorma: 'NSCGJ_SP',
    esfera: 'ESTADUAL_SP',
    identificacao: 'NSCGJ-SP Cap. XX',
    titulo: 'Normas de Serviço da Corregedoria Geral da Justiça de SP — Registro de Imóveis',
    orgaoEmissor: 'CGJ-SP / TJSP',
    status: 'VIGENTE',
    vigenciaInicio: '2019-01-01',
    urlOficial: 'https://www.tjsp.jus.br/Corregedoria/Comunicados/NormasExtrajudiciais',
    resumoExecutivo:
      'Disciplina qualificação registral paulista, exame visual do acervo (Livro 2), redação da nota devolutiva e conferência de indisponibilidades.',
    dispositivos: [
      {
        codigoDispositivo: 'Cap. XX — Qualificação',
        caminhoHierarquico: 'Tomo II > Capítulo XX > Seção II',
        textoIntegral:
          'O Oficial realizará a qualificação registral conferindo o título diretamente com os assentamentos oficiais do Livro 2. O texto OCR ou resumos automatizados constituem apoio operacional, prevalecendo sempre a imagem original da matrícula (.KEN).',
        resumoPratico:
          'Sempre confirmar rasuras, carimbos, averbações manuscritas e assinaturas diretamente na imagem .KEN do Painel 2.',
      },
      {
        codigoDispositivo: 'Cap. XX — Nota Devolutiva',
        caminhoHierarquico: 'Tomo II > Capítulo XX > Exigências',
        textoIntegral:
          'Havendo óbices ao registro, as exigências devem ser formuladas de maneira clara, objetiva, ordenada e fundamentada em uma única nota devolutiva, indicando precisamente o que deverá ser apresentado para reexame dentro do prazo da prenotação.',
        resumoPratico:
          'Utilizar exclusivamente o Bloco Externo da aba `Nota Dev.` para exportação `.docx`, sem vazar notas internas.',
      },
    ],
  },
  {
    id: 'seed-prov-cnj-149-2023',
    tipoNorma: 'PROVIMENTO_CNJ',
    esfera: 'ONR_CNJ',
    identificacao: 'Provimento CNJ nº 149/2023',
    titulo: 'Código Nacional de Normas do CNJ — Foro Extrajudicial (SREI/ONR/CNIB)',
    orgaoEmissor: 'CNJ',
    status: 'VIGENTE',
    vigenciaInicio: '2023-08-30',
    urlOficial: 'https://atos.cnj.jus.br/atos/detalhar/5243',
    resumoExecutivo:
      'Consolida as regras nacionais do Sistema de Registro Eletrônico de Imóveis (SREI), Central Nacional de Indisponibilidade de Bens (CNIB) e interoperabilidade ONR.',
    dispositivos: [
      {
        codigoDispositivo: 'CNN — CNIB e SREI',
        caminhoHierarquico: 'Livro II > Registro de Imóveis Eletrônico',
        textoIntegral:
          'Antes de efetuar qualquer registro de alienação ou oneração, os oficiais devem consultar a Central Nacional de Indisponibilidade de Bens (CNIB) e observar a interoperabilidade eletrônica do SREI/ONR. Conferir redação atualizada no portal de atos do CNJ.',
        resumoPratico:
          'A confirmação de CNIB em tempo real permanece obrigatória antes da homologação final no WebRI.',
      },
    ],
  },
  {
    id: 'seed-prov-cnj-224-2026',
    tipoNorma: 'PROVIMENTO_CNJ',
    esfera: 'ONR_CNJ',
    identificacao: 'Provimento CNJ nº 224/2026',
    titulo: 'Atualização Nacional de Consulta CNIB e Constrijud (Conferir Vigência)',
    orgaoEmissor: 'CNJ',
    status: 'A_VALIDAR',
    vigenciaInicio: '2026-01-01',
    urlOficial: 'https://atos.cnj.jus.br',
    resumoExecutivo:
      'Referência operacional para conferência em tempo real de constrições eletrônicas (CNIB/Constrijud) antes da lavratura. Validar inteiro teor vigente no CNJ.',
    dispositivos: [
      {
        codigoDispositivo: 'Diretriz CNIB/Constrijud',
        caminhoHierarquico: 'Constrições Eletrônicas > Tempo Real',
        textoIntegral:
          'Exige-se consulta atualizada de indisponibilidades e constrições eletrônicas (CNIB e Constrijud) antes da efetivação de atos de disposição ou oneração. Conferir vigência e eventuais alterações no portal oficial do CNJ.',
        resumoPratico:
          'Mesmo com o semáforo `VERDE` do `SRVSQL\\WEBRI`, o escrevente deve confirmar CNIB e Constrijud antes da aprovação final.',
      },
    ],
  },
  {
    id: 'seed-onr-itn-001-004',
    tipoNorma: 'ITN_ONR',
    esfera: 'ONR_CNJ',
    identificacao: 'ITNs ONR 001 a 004',
    titulo: 'Instruções Técnicas de Normalização ONR (001, 002, 003 v1.3.0 e 004)',
    orgaoEmissor: 'ONR / SAEC',
    status: 'VIGENTE',
    vigenciaInicio: '2025-01-01',
    urlOficial: 'https://www.onr.org.br',
    resumoExecutivo:
      'Padroniza intercâmbio eletrônico estruturado, certidões/CNM, Mapa Registral georreferenciado (Prov. CNJ 195/2025) e tabela de atos LNA-SREI.',
    dispositivos: [
      {
        codigoDispositivo: 'ITN 001',
        caminhoHierarquico: 'ONR > Interoperabilidade > Extrato Estruturado',
        textoIntegral:
          'Estabelece o padrão de estruturação eletrônica de títulos, partes, imóveis e extratos XML/JSON para tramitação entre serventias e o Operador Nacional do Registro.',
        resumoPratico:
          'Conferir aderência das partes e participações extraídas do título aos campos estruturados do protocolo.',
      },
      {
        codigoDispositivo: 'ITN 002',
        caminhoHierarquico: 'ONR > Certidões e CNM',
        textoIntegral:
          'Disciplina a padronização das certidões eletrônicas e do Código Nacional de Matrícula (CNM) no formato CNS.Livro.Matrícula-DV (módulo 97).',
        resumoPratico:
          'No 7º RI-SP (CNS 124594), validar o CNM exibido no sinal WebRI ao Vivo contra a imagem .KEN.',
      },
      {
        codigoDispositivo: 'ITN 003 v1.3.0',
        caminhoHierarquico: 'ONR > Mapa Registral > Prov. CNJ 195/2025',
        textoIntegral:
          'Define o leiaute JSON e regras de reporte mensal para o Mapa Registral de imóveis rurais (CAR/SICAR) e urbanos federais, com confirmação oficial de envio.',
        resumoPratico:
          'Identificar imóveis rurais ou federais já na qualificação para alimentar corretamente a Central Mapa Registral.',
      },
      {
        codigoDispositivo: 'ITN 004',
        caminhoHierarquico: 'ONR > Classificação de Atos > LNA-SREI',
        textoIntegral:
          'Institui a Lista Nacional de Atos do SREI (códigos LNA-SREI) para classificação uniforme de Registros (R.) e Averbações (Av.) e segregação de atos múltiplos.',
        resumoPratico:
          'Validar o código de ato SREI exibido no Painel 3 (ex.: `2.01.01.001` Compra e Venda) antes da lavratura.',
      },
    ],
  },
  {
    id: 'seed-reforma-tributaria-2027',
    tipoNorma: 'LEI_FEDERAL',
    esfera: 'FEDERAL',
    identificacao: 'EC 132/2023 e LC 214/2025',
    titulo: 'Reforma Tributária 2027 — IBS, CBS, CIB e SINTER',
    orgaoEmissor: 'Congresso Nacional',
    status: 'VIGENTE',
    vigenciaInicio: '2025-01-16',
    urlOficial: 'https://www.planalto.gov.br/ccivil_03/leis/lcp/lcp214.htm',
    resumoExecutivo:
      'Disciplina a transição tributária (IBS/CBS), a obrigatoriedade do Cadastro Imobiliário Brasileiro (CIB/SINTER) e a separação entre minuta registral e ficha fiscal.',
    dispositivos: [
      {
        codigoDispositivo: 'LC 214/2025 — CIB/SINTER e IBS/CBS',
        caminhoHierarquico: 'Reforma Tributária > Operações Imobiliárias > 2027',
        textoIntegral:
          'Prevê identificação cadastral unificada dos imóveis via CIB/SINTER e adequação progressiva das obrigações acessórias relativas a IBS e CBS nas operações imobiliárias. A ficha tributária/emolumentos deve permanecer segregada da minuta do assento registral.',
        resumoPratico:
          'Não misturar cálculos de IBS/CBS/ITBI na redação limpa do assento; conferir regulamentação vigente no portal da RFB/CGIBS.',
      },
    ],
  },
  {
    id: 'seed-lei-sp-11331-2002',
    tipoNorma: 'LEI_ESTADUAL_SP',
    esfera: 'ESTADUAL_SP',
    identificacao: 'Lei Estadual SP nº 11.331/2002',
    titulo: 'Emolumentos dos Serviços Notariais e de Registro de São Paulo',
    orgaoEmissor: 'ALESP',
    status: 'VIGENTE',
    vigenciaInicio: '2003-01-01',
    urlOficial: 'https://www.al.sp.gov.br/repositorio/legislacao/lei/2002/lei-11331-26.12.2002.html',
    resumoExecutivo:
      'Estabelece critérios de base de cálculo, cobrança, isenções e recolhimento de emolumentos e encargos estaduais no Estado de São Paulo.',
    dispositivos: [
      {
        codigoDispositivo: 'Base de Cálculo e Emolumentos',
        caminhoHierarquico: 'Lei SP 11.331/2002 > Tabela II — Registro de Imóveis',
        textoIntegral:
          'Os emolumentos devidos pelo registro e averbação são apurados segundo a tabela anual vigente em São Paulo, considerando o maior valor entre o declarado, o valor venal/VVR ou a base legal aplicável, além de eventuais isenções legais.',
        resumoPratico:
          'Conferir guia de VVR e custas na aba `VVR/Log` da Mesa de Qualificação; manter a ficha de fechamento separada da minuta.',
      },
    ],
  },
  {
    id: 'seed-juris-1vrp-csm-sp',
    tipoNorma: 'DECISAO_1VRP_CSM',
    esfera: 'ESTADUAL_SP',
    identificacao: '1ª VRP-SP / CSM-SP',
    titulo: 'Diretrizes Referenciais — Qualificação de Títulos Judiciais e Continuidade',
    orgaoEmissor: 'TJSP — 1ª VRP / CSM',
    status: 'VIGENTE',
    vigenciaInicio: '2020-01-01',
    urlOficial: 'https://www.tjsp.jus.br',
    resumoExecutivo:
      'Consolida orientação administrativa paulista sobre qualificação formal de títulos judiciais (sem reexame de mérito) e observância estrita dos princípios registrais.',
    dispositivos: [
      {
        codigoDispositivo: 'Títulos Judiciais e Princípios',
        caminhoHierarquico: 'Jurisprudência Administrativa > SP > Qualificação',
        textoIntegral:
          'Os títulos judiciais também se submetem à qualificação registral quanto aos requisitos extrínsecos e princípios registrários (especialidade objetiva e subjetiva, continuidade, disponibilidade e prioridade), vedado ao registrador reexaminar o mérito da decisão judicial.',
        resumoPratico:
          'Mesmo diante de mandado ou carta de sentença, verificar titularidade inscrita, descrição do imóvel e recolhimentos fiscais.',
      },
    ],
  },
] as const;

export function mapearStatusRadarParaIa(statusRadar: string): StatusNormaFiorixIa {
  const s = String(statusRadar || '').toUpperCase().trim();
  if (s === 'VALIDADO' || s === 'VIGENTE') return 'VIGENTE';
  if (s === 'REVOGADA' || s === 'REVOGADO' || s === 'OBSOLETA') return 'REVOGADO';
  if (s === 'SUSPENSA' || s === 'SUSPENSO') return 'SUSPENSO';
  return 'A_VALIDAR';
}

export function mapearTipoRadarParaIa(
  tipoRadar: string,
  esfera: string,
): TipoNormaFiorixIa {
  const t = String(tipoRadar || '').toUpperCase();
  const e = String(esfera || '').toUpperCase();
  if (t.includes('COMUN') && t.includes('CGJ')) return 'COMUNICADO_CGJ_SP';
  if (t.includes('COMUN')) return 'COMUNICADO_ANOREG_ARISP';
  if (t.includes('PROV')) return 'PROVIMENTO_CNJ';
  if (t.includes('NSCGJ') || t.includes('NORMAS')) return 'NSCGJ_SP';
  if (t.includes('ITN')) return 'ITN_ONR';
  if (t.includes('VRP') || t.includes('CSM') || t.includes('DECIS')) return 'DECISAO_1VRP_CSM';
  if (t.includes('LEI_SP') || e === 'ESTADUAL') return 'LEI_ESTADUAL_SP';
  if (e === 'MUNICIPAL') return 'LEI_MUNICIPAL_SP';
  return 'LEI_FEDERAL';
}

export function formatarVectorSqlLiteral(vec: number[], expectedDim = 768): string | null {
  if (!Array.isArray(vec) || vec.length !== expectedDim) return null;
  const parts = new Array<string>(expectedDim);
  for (let i = 0; i < expectedDim; i++) {
    const val = vec[i];
    if (typeof val !== 'number' || !Number.isFinite(val)) return null;
    parts[i] = val.toFixed(6);
  }
  return `[${parts.join(',')}]`;
}

/**
 * Reciprocal Rank Fusion (RRF): combina ranking lexical (FTS/BM25) com ranking vetorial (pgvector).
 */
export function combinarRankingRrf(params: {
  ftsIds: string[];
  vectorIds: string[];
  k?: number;
}): Map<string, number> {
  const k = params.k ?? 60;
  const scores = new Map<string, number>();

  params.ftsIds.forEach((id, idx) => {
    scores.set(id, (scores.get(id) ?? 0) + 1 / (k + idx + 1));
  });
  params.vectorIds.forEach((id, idx) => {
    scores.set(id, (scores.get(id) ?? 0) + 1 / (k + idx + 1));
  });

  return scores;
}

/**
 * Trava Closed-Book: mantém exclusivamente citações cujo ID exista no conjunto recuperado.
 */
export function validarCitacoesClosedBook(
  citacoesInformadas: string[],
  chunksDisponiveis: FiorixIaChunkCitacaoDTO[],
): FiorixIaChunkCitacaoDTO[] {
  const byId = new Map(chunksDisponiveis.map((c) => [c.id, c]));
  const out: FiorixIaChunkCitacaoDTO[] = [];
  const seen = new Set<string>();
  for (const id of citacoesInformadas) {
    const hit = byId.get(id);
    if (hit && !seen.has(hit.id)) {
      seen.add(hit.id);
      out.push(hit);
    }
  }
  return out;
}

export function inferirEsferaPorTipoNorma(tipo: TipoNormaFiorixIa): EsferaFiorixIa {
  switch (tipo) {
    case 'ENTENDIMENTO_7RI':
      return 'SERVENTIA';
    case 'DECISAO_1VRP_CSM':
    case 'COMUNICADO_CGJ_SP':
    case 'NSCGJ_SP':
    case 'LEI_ESTADUAL_SP':
    case 'COMUNICADO_ANOREG_ARISP':
      return 'ESTADUAL_SP';
    case 'LEI_MUNICIPAL_SP':
      return 'MUNICIPAL_SP';
    case 'PROVIMENTO_CNJ':
    case 'ITN_ONR':
      return 'ONR_CNJ';
    default:
      return 'FEDERAL';
  }
}

export function validarUrlOficialSegura(raw: string | null | undefined): string | null {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

const MARCADOR_JURIDICO_REGEX =
  /^(Art\.?\s*\d+[º°oA-Za-z-]*|Enunciado\s*\d+[º°oA-Za-z-]*|Item\s*[\d.]+[A-Za-z-]*|EMENTA|DECISÃO|DECISAO|CONCLUSÃO|CONCLUSAO|VOTO)(?=\s|[:.;-]|$)/i;

function extrairPrimeiraFraseCurta(texto: string): string {
  const clean = texto.replace(/\s+/g, ' ').trim();
  if (clean.length <= 240) return clean;
  const match = clean.match(/^(.{40,235}?[.!?])(?:\s|$)/);
  if (match) return match[1].trim();
  return `${clean.slice(0, 237).trim()}…`;
}

function fatiarBlocoLongo(texto: string, maxChars: number): string[] {
  const clean = texto.trim();
  if (clean.length <= maxChars) return [clean];
  const partes: string[] = [];
  let cursor = 0;
  while (cursor < clean.length) {
    if (clean.length - cursor <= maxChars) {
      partes.push(clean.slice(cursor).trim());
      break;
    }
    const slice = clean.slice(cursor, cursor + maxChars);
    let breakAt = Math.max(slice.lastIndexOf('. '), slice.lastIndexOf('\n'), slice.lastIndexOf('; '));
    if (breakAt < Math.floor(maxChars * 0.4)) {
      breakAt = slice.lastIndexOf(' ');
    }
    if (breakAt < Math.floor(maxChars * 0.3)) {
      breakAt = maxChars;
    } else {
      breakAt += 1;
    }
    partes.push(clean.slice(cursor, cursor + breakAt).trim());
    cursor += breakAt;
  }
  return partes.filter(Boolean);
}

/**
 * Particiona ementas, decisões, comunicados ou entendimentos internos em dispositivos/trechos
 * indexáveis para busca lexical e vetorial (`fiorix_ia.ia_norma_dispositivo_chunk`).
 */
export function particionarTextoEmDispositivos(
  textoBruto: string,
  opts?: {
    prefixoCodigo?: string;
    caminhoBase?: string;
    maxCharsPorTrecho?: number;
    maxTrechos?: number;
  },
): CorpusDispositivoSeed[] {
  const normalized = String(textoBruto || '')
    .replace(/\r\n/g, '\n')
    .replace(/\u00a0/g, ' ')
    .trim();
  if (!normalized) return [];

  const maxChars = Math.max(250, Math.min(2400, opts?.maxCharsPorTrecho ?? 900));
  const maxTrechos = Math.max(1, Math.min(40, opts?.maxTrechos ?? 20));
  const prefixo = (opts?.prefixoCodigo || 'Trecho').trim();
  const caminhoBase = (opts?.caminhoBase || 'Memória Jurídica 7º RI').trim();

  // Divide por parágrafos duplos ou linhas que iniciem por marcador jurídico
  const rawParagraphs = normalized
    .split(/\n{2,}/)
    .flatMap((block) => {
      const lines = block.split('\n').map((l) => l.trim()).filter(Boolean);
      const sub: string[] = [];
      for (const line of lines) {
        if (sub.length > 0 && MARCADOR_JURIDICO_REGEX.test(line)) {
          sub.push(line);
        } else if (sub.length > 0) {
          sub[sub.length - 1] = `${sub[sub.length - 1]}\n${line}`;
        } else {
          sub.push(line);
        }
      }
      return sub;
    })
    .map((p) => p.trim())
    .filter(Boolean);

  // Agrupa parágrafos curtos sem marcador até maxChars
  const grouped: Array<{ codigoHint: string | null; texto: string }> = [];
  for (const para of rawParagraphs) {
    const markerMatch = para.match(MARCADOR_JURIDICO_REGEX);
    const hint = markerMatch ? markerMatch[1].replace(/\s+/g, ' ').trim() : null;
    const prev = grouped[grouped.length - 1];
    if (!hint && prev && !prev.codigoHint && prev.texto.length + para.length + 2 <= maxChars) {
      prev.texto = `${prev.texto}\n\n${para}`;
    } else {
      grouped.push({ codigoHint: hint, texto: para });
    }
  }

  // Fatia blocos que excedam maxChars
  const expanded: Array<{ codigoHint: string | null; texto: string }> = [];
  for (const g of grouped) {
    const fatias = fatiarBlocoLongo(g.texto, maxChars);
    fatias.forEach((f, idx) => {
      expanded.push({
        codigoHint: g.codigoHint
          ? fatias.length > 1
            ? `${g.codigoHint} (${idx + 1})`
            : g.codigoHint
          : null,
        texto: f,
      });
    });
  }

  const limited = expanded.slice(0, maxTrechos);
  const usedCodes = new Map<string, number>();

  return limited.map((item, idx) => {
    const baseCode = item.codigoHint || `${prefixo} ${String(idx + 1).padStart(2, '0')}`;
    const count = (usedCodes.get(baseCode) ?? 0) + 1;
    usedCodes.set(baseCode, count);
    const codigoDispositivo = count === 1 ? baseCode : `${baseCode} (${count})`;

    return {
      codigoDispositivo,
      caminhoHierarquico: `${caminhoBase} > ${codigoDispositivo}`,
      textoIntegral: item.texto,
      resumoPratico: extrairPrimeiraFraseCurta(item.texto),
    };
  });
}
