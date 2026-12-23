import { z } from 'zod';
import {
  conciliarMatriculasProtocolo,
  extrairMatriculas7RiDeTexto,
  extrairMatriculasDeJsonEstruturado,
  extrairSqlsDeDossie,
  normalizarNumeroMatriculaLv2,
} from './matricula-discovery.js';
import {
  getSiplaniaReadOnlyPool,
  parseSiplaniaOcrPosicoesJson,
  registrarFalhaConexaoSiplanIa,
  type SiplaniaOcrWordTuple,
} from './siplania-readonly.js';

export interface WebriMatriculaResolver {
  consultarMatriculasProtocolo(protocolo: number): Promise<{ vinculo: number[]; atos: number[] }>;
  consultarMatriculasPorSql(sqls: string[]): Promise<number[]>;
  validarMatriculasLv2Existem(candidatos: number[]): Promise<Set<number>>;
}

export type PdfTextFallbackResolver = (
  doc: Pick<SiplanIaDocumentoResumo, 'caminhoArquivo' | 'nomeArquivo'>
) => Promise<string[]>;

/**
 * Interface mínima para execução de SELECTs somente leitura no PostgreSQL
 * `SRVSIPLANIA\SiplanIA` (permite injeção de dependência em testes unitários).
 */
export interface SiplanIaQueryable {
  query(text: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>;
}

const optString = z
  .unknown()
  .transform((v) => (v === null || v === undefined ? null : String(v)));

const optNumber = z.unknown().transform((v) => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
});

const optBoolean = z.unknown().transform((v) => {
  if (v === null || v === undefined) return false;
  if (typeof v === 'boolean') return v;
  const s = String(v).trim().toLowerCase();
  return s === 'true' || s === 't' || s === '1';
});

const optIso = z.unknown().transform((v) => {
  if (v === null || v === undefined || v === '') return null;
  if (v instanceof Date) {
    return Number.isNaN(v.getTime()) ? null : v.toISOString();
  }
  const s = String(v).trim();
  return s || null;
});

const optJson = z.unknown().transform((v): unknown => {
  if (v === null || v === undefined) return null;
  if (typeof v === 'object') return v;
  if (typeof v === 'string') {
    const trimmed = v.trim();
    if (!trimmed) return null;
    try {
      return JSON.parse(trimmed);
    } catch {
      return trimmed;
    }
  }
  return v;
});

const stringArraySchema = z.unknown().transform((v): string[] => {
  if (!Array.isArray(v)) return [];
  return v.map((item) => String(item ?? '').trim()).filter(Boolean);
});

const processoFilaRowSchema = z.object({
  id: z.coerce.number().int(),
  webri_identificador: optString,
  protocolo_local: optNumber,
  numero_protocolo_externo: optString,
  natureza_siplan_ri_descricao: optString,
  robo_status: optString,
  robo_atualizado_em: optIso,
  data_base_protocolo: optIso,
  data_limite_validade: optIso,
  data_limite_tem_pendencia: optBoolean,
  encerrado_em: optIso,
  tem_resumo_escritura: optBoolean,
  matriculas: stringArraySchema,
});

const documentoRowSchema = z.object({
  id: z.coerce.number().int(),
  recepcao_processos_id: z.coerce.number().int(),
  nome_arquivo: optString,
  caminho_arquivo: optString,
  origem_armazenamento: optString,
  is_titulo: optBoolean,
  is_reurbe: optBoolean,
  entrada: optNumber,
  qtd_paginas_ocr: z.coerce.number().int().catch(0),
});

const matriculaVinculoRowSchema = z.object({
  id: z.coerce.number().int(),
  recepcao_processo_id: z.coerce.number().int(),
  matricula_id: optNumber,
  numero_matricula: optString,
  numero_matricula_normalizado: optString,
  ordem: optNumber,
  origem: optString,
  dados_complementares_json: optJson,
});

const contraditorioRowSchema = z.object({
  id: z.coerce.number().int(),
  recepcao_processo_id: z.coerce.number().int(),
  numero_protocolo: optString,
  hash_conteudo: optString,
  situacao: optString,
  resumo: optString,
  duracao_ms: optNumber,
  origem: optString,
  gravado_em: optIso,
  atualizado_em: optIso,
  conteudo_em: optIso,
});

const exameRowSchema = z.object({
  id: z.coerce.number().int(),
  data_criacao: optIso,
  data_ultima_alteracao: optIso,
  natureza_nome: optString,
  modelo_ia: optString,
  provedor_ia: optString,
  status_geral: optString,
  resumo_texto: optString,
  gerado_nota_devolutiva: optBoolean,
  gerado_nota_registro: optBoolean,
  total_perguntas: optNumber,
  perguntas_corretas: optNumber,
  perguntas_incorretas: optNumber,
  perguntas_atencao: optNumber,
  resumo_desatualizado: optBoolean,
  resumo_gerado_em: optIso,
});

const examePerguntaRowSchema = z.object({
  id: z.coerce.number().int(),
  historico_exame_id: z.coerce.number().int(),
  ordem: optNumber,
  pergunta_titulo: optString,
  pergunta_texto: optString,
  pergunta_obrigatoria: optBoolean,
  cor: optString,
  resposta_ia: optString,
  documento_encontrado: optString,
  pagina_encontrada: optNumber,
  trecho_documento: optString,
  gerar_averbacao: optBoolean,
});

const pendenciaRowSchema = z.object({
  id: z.coerce.number().int(),
  recepcao_processo_id: z.coerce.number().int(),
  arquivo_origem: optString,
  tipo: optString,
  descricao: optString,
  status: optString,
  documento_pessoa: optString,
  created_at: optIso,
  updated_at: optIso,
});

const atoProcessoRowSchema = z.object({
  id: z.coerce.number().int(),
  processo_id: z.coerce.number().int(),
  tipo_ato: optString,
  livro: optString,
  sequencia: optString,
  origem_registro: optString,
  srei_ato_catalogo_id: optNumber,
  data_registro: optIso,
  registrado_em: optIso,
  participantes: optJson,
  matricula_ref: optJson,
  custas: optJson,
  nota_registro_texto: optString,
  ultima_versao_texto: optString,
  ultima_versao_origem: optString,
  ultima_versao_em: optIso,
});

const exameMatriculaRefRowSchema = z.object({
  numero_matricula: optString,
  ultimo_ato_sequencia: optNumber,
  ultimo_ato_numero_tipo: optString,
  total_atos: optNumber,
  ultimo_ato_sequencia_webri: optNumber,
  data_consulta_webri: optIso,
});

const titularidadeRowSchema = z.object({
  numero_matricula: z.coerce.number().int(),
  matriculajson_id: optNumber.optional().default(null),
  nome: optString,
  documento: optString,
  tipo_documento: optString,
  percentual: optString,
  dataatualizacao: optIso,
});

const indisponibilidadeRowSchema = z.object({
  numero_matricula: z.coerce.number().int(),
  tipo: optString,
  categoria: optString,
  nome_titular: optString,
  descricao: optString,
  ato_referencia: optString,
  texto_ato_completo: optString,
  ativa: optBoolean,
  dataatualizacao: optIso,
});

const filiacaoRowSchema = z.object({
  numero_matricula: z.coerce.number().int(),
  tipo: optString,
  origem: optString,
  matricula_vinculo_numero: optString,
  eh_matricula: optBoolean,
  descricao: optString,
});

const vvrRowSchema = z.object({
  id: z.coerce.number().int(),
  recepcao_documentos_id: z.coerce.number().int(),
  matricula: optString,
  numer_contribuinte: optString,
  valor_venal_referencia: optString,
  endereco: optString,
  possui_erro: optBoolean,
  mensagem_erro: optString,
  data_consulta: optIso,
  tipo_vvr: optNumber,
});

const paginaOcrRowSchema = z.object({
  id: z.coerce.number().int(),
  recepcao_documentos_id: z.coerce.number().int(),
  numero_pagina: z.coerce.number().int(),
  texto_pagina: optString,
  posicoes_json: optJson,
});

const roboFalhaRowSchema = z.object({
  recepcao_processo_id: z.coerce.number().int(),
  etapa: optString,
  motivo: optString,
  mensagem: optString,
  duracao_segundos: optNumber,
  tempo_limite_segundos: optNumber,
  tentativas: optNumber,
  status: optString,
  atualizado_em: optIso,
});

const roboEtapaFalhaRowSchema = z.object({
  recepcao_processo_id: z.coerce.number().int(),
  etapa: optString,
  mensagem_erro: optString,
});

export interface SiplanIaRoboFalha {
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

export interface SiplanIaProcessoFilaItem {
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
  encerradoEm: string | null;
  temResumoEscritura: boolean;
  matriculas: string[];
  roboFalha?: SiplanIaRoboFalha | null;
}

export interface SiplanIaDocumentoResumo {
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

export interface SiplanIaPaginaOcr {
  id: number;
  recepcaoDocumentosId: number;
  numeroPagina: number;
  textoPagina: string | null;
  palavras: SiplaniaOcrWordTuple[];
}

export interface SiplanIaContraditorio {
  id: number;
  recepcaoProcessoId: number;
  numeroProtocolo: string | null;
  hashConteudo: string | null;
  situacao: string | null;
  resumo: string | null;
  duracaoMs: number | null;
  origem: string | null;
  gravadoEm: string | null;
  atualizadoEm: string | null;
  conteudoEm: string | null;
}

export interface SiplanIaExamePergunta {
  id: number;
  historicoExameId: number;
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
}

export interface SiplanIaExameResumo {
  id: number;
  dataCriacao: string | null;
  dataUltimaAlteracao: string | null;
  naturezaNome: string | null;
  modeloIa: string | null;
  provedorIa: string | null;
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
  perguntas: SiplanIaExamePergunta[];
}

export interface SiplanIaPendencia {
  id: number;
  recepcaoProcessoId: number;
  arquivoOrigem: string | null;
  tipo: string | null;
  descricao: string | null;
  status: string | null;
  documentoPessoa: string | null;
  criadoEm: string | null;
  atualizadoEm: string | null;
}

export interface SiplanIaAtoProcesso {
  id: number;
  processoId: number;
  tipoAto: string | null;
  livro: string | null;
  sequencia: string | null;
  origemRegistro: string | null;
  sreiAtoCatalogoId: number | null;
  dataRegistro: string | null;
  registradoEm: string | null;
  participantes: unknown;
  matriculaRef: unknown;
  custas: unknown;
  notaRegistroTexto: string | null;
  ultimaVersaoTexto: string | null;
  ultimaVersaoOrigem: string | null;
  ultimaVersaoEm: string | null;
}

export interface SiplanIaTitularDocumento {
  tipo: string | null;
  numero: string;
}

export interface SiplanIaTitular {
  nome: string | null;
  documento: string | null;
  tipoDocumento: string | null;
  documentos?: SiplanIaTitularDocumento[];
  percentual: string | null;
  dataAtualizacao: string | null;
}

export interface SiplanIaMatriculaJsonPessoaDocs {
  nome: string | null;
  documentos: SiplanIaTitularDocumento[];
}

const PREPOSICOES_TITULAR_PT = new Set(['DA', 'DE', 'DO', 'DAS', 'DOS', 'E']);

function normalizarNomeTitularSemPrep(raw: string | null | undefined): string {
  const base = String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!base) return '';
  const tokens = base.split(' ').filter(Boolean);
  const semPrep = tokens.filter((t) => !PREPOSICOES_TITULAR_PT.has(t));
  const chosen = semPrep.length >= 2 ? semPrep : tokens;
  return chosen.join(' ').replace(/\bS A$/, 'SA');
}

function normalizarTipoDocumentoTitular(
  tipoRaw: string | null | undefined,
  numeroRaw: string | null | undefined,
): string | null {
  const t = String(tipoRaw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .trim();
  if (t.includes('CNPJ')) return 'CNPJ';
  if (t.includes('CPF')) return 'CPF';
  if (t === 'RG' || t.startsWith('RG ')) return 'RG';
  if (t.includes('NIRE')) return 'NIRE';
  if (t.includes('CNH')) return 'CNH';
  if (t.includes('OAB')) return 'OAB';
  if (t.includes('RNE')) return 'RNE';
  if (t) return t;
  const digits = String(numeroRaw || '').replace(/\D+/g, '');
  if (digits.length === 14) return 'CNPJ';
  if (digits.length === 11) return 'CPF';
  if (digits.length >= 7 && digits.length <= 10) return 'RG';
  return null;
}

function normalizarRgTitularComparacao(raw: string | null | undefined): string {
  const clean = String(raw || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '')
    .replace(/^0+/, '');
  if (clean.length < 6 || clean.length > 12) return '';
  return clean;
}

function rgsTitularCoincidem(
  rgA: string | null | undefined,
  rgB: string | null | undefined,
): boolean {
  const a = normalizarRgTitularComparacao(rgA);
  const b = normalizarRgTitularComparacao(rgB);
  if (!a || !b) return false;
  if (a === b) return true;
  if (Math.abs(a.length - b.length) === 1) {
    const [shorter, longer] = a.length < b.length ? [a, b] : [b, a];
    if (shorter.length >= 7 && longer.startsWith(shorter)) return true;
  }
  return false;
}

function prioridadeTipoDocTitular(tipo: string | null): number {
  switch (tipo) {
    case 'CNPJ':
      return 1;
    case 'CPF':
      return 2;
    case 'RG':
      return 3;
    case 'CNH':
      return 4;
    case 'OAB':
      return 5;
    case 'RNE':
      return 6;
    default:
      return 9;
  }
}

function docTitularDedupKey(doc: SiplanIaTitularDocumento): string {
  const tipo = normalizarTipoDocumentoTitular(doc.tipo, doc.numero) ?? 'OUTRO';
  const digits = doc.numero.replace(/\D+/g, '');
  return `${tipo}:${digits || doc.numero.trim().toUpperCase().replace(/[^A-Z0-9]+/g, '')}`;
}

export function enriquecerTitularesComDocumentosMatriculaJson(
  titulares: ReadonlyArray<SiplanIaTitular & { matriculajsonId?: number | null }>,
  docsPorMjId: ReadonlyMap<number, readonly SiplanIaMatriculaJsonPessoaDocs[]>,
): SiplanIaTitular[] {
  return titulares.map((tit) => {
    const mjId = tit.matriculajsonId;
    const candidatos = mjId && mjId > 0 ? docsPorMjId.get(mjId) ?? [] : [];

    const docsMesclados: SiplanIaTitularDocumento[] = [];
    const seen = new Set<string>();
    const addDoc = (tipoRaw: string | null | undefined, numeroRaw: string | null | undefined) => {
      const numero = String(numeroRaw || '').trim();
      if (!numero) return;
      const tipo = normalizarTipoDocumentoTitular(tipoRaw, numero);
      const item: SiplanIaTitularDocumento = { tipo, numero };
      const key = docTitularDedupKey(item);
      if (seen.has(key)) return;
      seen.add(key);
      docsMesclados.push(item);
    };

    const nomeTitNorm = normalizarNomeTitularSemPrep(tit.nome);
    const tipoOrig = normalizarTipoDocumentoTitular(tit.tipoDocumento, tit.documento);

    for (const cand of candidatos) {
      const nomeCandNorm = normalizarNomeTitularSemPrep(cand.nome);
      const nomeBate = nomeTitNorm && nomeCandNorm && nomeTitNorm === nomeCandNorm;
      const rgBate =
        !nomeBate &&
        tipoOrig === 'RG' &&
        tit.documento &&
        cand.documentos.some(
          (d) =>
            normalizarTipoDocumentoTitular(d.tipo, d.numero) === 'RG' &&
            rgsTitularCoincidem(d.numero, tit.documento)
        );
      if (!nomeBate && !rgBate) continue;
      for (const d of cand.documentos) {
        addDoc(d.tipo, d.numero);
      }
    }

    // Preserva o documento original de titularidade_matricula_json caso não tenha vindo no JSON
    addDoc(tit.tipoDocumento, tit.documento);

    if (docsMesclados.length === 0) {
      return {
        nome: tit.nome,
        documento: tit.documento,
        tipoDocumento: tit.tipoDocumento,
        percentual: tit.percentual,
        dataAtualizacao: tit.dataAtualizacao,
      };
    }

    const melhor = [...docsMesclados].sort(
      (a, b) => prioridadeTipoDocTitular(a.tipo) - prioridadeTipoDocTitular(b.tipo)
    )[0];

    let docPrincipal = melhor.numero;
    if (melhor.tipo === 'CPF') {
      const d = melhor.numero.replace(/\D+/g, '');
      if (d.length === 11) docPrincipal = d;
    } else if (melhor.tipo === 'CNPJ') {
      const d = melhor.numero.replace(/\D+/g, '');
      if (d.length === 14) docPrincipal = d;
    }

    return {
      nome: tit.nome,
      documento: docPrincipal,
      tipoDocumento: melhor.tipo,
      documentos: docsMesclados,
      percentual: tit.percentual,
      dataAtualizacao: tit.dataAtualizacao,
    };
  });
}

async function enriquecerDocumentosTitularesMatriculaJson(
  pool: SiplanIaQueryable,
  matriculaJsonIds: readonly number[],
): Promise<Map<number, SiplanIaMatriculaJsonPessoaDocs[]>> {
  const out = new Map<number, SiplanIaMatriculaJsonPessoaDocs[]>();
  const uniqueIds = Array.from(
    new Set(matriculaJsonIds.filter((id) => Number.isInteger(id) && id > 0))
  ).slice(0, 20);
  if (uniqueIds.length === 0) return out;

  try {
    const res = await pool.query(
      `
      SELECT
        mj.id AS matriculajson_id,
        jsonb_agg(
          jsonb_build_object(
            'nome', p->>'Nome',
            'documentos', COALESCE(
              (
                SELECT jsonb_agg(jsonb_build_object('tipo', d->>'Tipo', 'numero', d->>'Numero'))
                FROM jsonb_array_elements(COALESCE(p->'Documentos', '[]'::jsonb)) d
                WHERE NULLIF(btrim(COALESCE(d->>'Numero', '')), '') IS NOT NULL
              ),
              '[]'::jsonb
            )
          )
        ) AS pessoas_docs
      FROM public.matriculajson mj
      CROSS JOIN LATERAL jsonb_array_elements(
        CASE
          WHEN mj.analise_estruturada_json IS NOT NULL
            AND left(ltrim(mj.analise_estruturada_json), 1) = '{'
          THEN COALESCE(mj.analise_estruturada_json::jsonb -> 'AnaliseMatricula' -> 'Proprietarios', '[]'::jsonb)
          ELSE '[]'::jsonb
        END
      ) prop
      CROSS JOIN LATERAL jsonb_array_elements(COALESCE(prop->'Pessoas', '[]'::jsonb)) p
      WHERE mj.id = ANY($1::int[])
      GROUP BY mj.id
      LIMIT 20
      `,
      [uniqueIds]
    );

    for (const row of res.rows) {
      const mjId = Number(row.matriculajson_id);
      if (!Number.isInteger(mjId) || mjId <= 0) continue;
      const rawArr = Array.isArray(row.pessoas_docs) ? row.pessoas_docs : [];
      const pessoas: SiplanIaMatriculaJsonPessoaDocs[] = [];
      for (const item of rawArr) {
        if (!item || typeof item !== 'object') continue;
        const obj = item as Record<string, unknown>;
        const nome = obj.nome === null || obj.nome === undefined ? null : String(obj.nome).trim() || null;
        const rawDocs = Array.isArray(obj.documentos) ? obj.documentos : [];
        const documentos: SiplanIaTitularDocumento[] = [];
        for (const d of rawDocs) {
          if (!d || typeof d !== 'object') continue;
          const dObj = d as Record<string, unknown>;
          const numero = String(dObj.numero ?? '').trim();
          if (!numero) continue;
          const tipoRaw = dObj.tipo === null || dObj.tipo === undefined ? null : String(dObj.tipo).trim() || null;
          documentos.push({ tipo: tipoRaw, numero });
        }
        if (nome || documentos.length > 0) {
          pessoas.push({ nome, documentos });
        }
      }
      if (pessoas.length > 0) {
        out.set(mjId, pessoas);
      }
    }
  } catch {
    // Degradação graciosa: mantém titularidade_matricula_json original
  }

  return out;
}

export interface SiplanIaIndisponibilidade {
  tipo: string | null;
  categoria: string | null;
  nomeTitular: string | null;
  descricao: string | null;
  atoReferencia: string | null;
  textoAtoCompleto: string | null;
  ativa: boolean;
  dataAtualizacao: string | null;
}

export interface SiplanIaFiliacao {
  tipo: string | null;
  origem: string | null;
  matriculaVinculoNumero: string | null;
  ehMatricula: boolean;
  descricao: string | null;
}

export interface SiplanIaMatriculaGemeoUpstream {
  numeroMatricula: string;
  matriculaId: number | null;
  ordem: number | null;
  origem: string | null;
  ultimoAtoSequencia: number | null;
  ultimoAtoNumeroTipo: string | null;
  totalAtos: number | null;
  ultimoAtoSequenciaWebri: number | null;
  dataConsultaWebri: string | null;
  titulares: SiplanIaTitular[];
  indisponibilidadesAtivas: SiplanIaIndisponibilidade[];
  indisponibilidadesBaixadas: SiplanIaIndisponibilidade[];
  filiacoes: SiplanIaFiliacao[];
}

export interface SiplanIaVvrResultado {
  id: number;
  recepcaoDocumentosId: number;
  matricula: string | null;
  numeroContribuinte: string | null;
  valorVenalReferencia: string | null;
  endereco: string | null;
  possuiErro: boolean;
  mensagemErro: string | null;
  dataConsulta: string | null;
  tipoVvr: number | null;
}

export interface SiplanIaDossieCompleto {
  processo: SiplanIaProcessoFilaItem & {
    resumoEscrituraJson: unknown;
    verificacoesRoboJson: unknown;
    resumoEscrituraExtraidoEm: string | null;
  };
  documentos: SiplanIaDocumentoResumo[];
  matriculas: SiplanIaMatriculaGemeoUpstream[];
  contraditorios: SiplanIaContraditorio[];
  exameMaisRecente: SiplanIaExameResumo | null;
  pendencias: SiplanIaPendencia[];
  atos: SiplanIaAtoProcesso[];
  vvrResultados: SiplanIaVvrResultado[];
  avisosDegradacao: string[];
}

export interface SiplanIaCursorResult {
  items: SiplanIaProcessoFilaItem[];
  nextAfterId: number;
  status: 'OK' | 'OK_EMPTY';
}

function sanitizeSqlError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err ?? 'Erro desconhecido');
  return raw
    .replace(/password\s*=[^;\s]+/gi, 'password=[redacted]')
    .replace(/pwd\s*=[^;\s]+/gi, 'pwd=[redacted]')
    .replace(/:\/\/([^:@\s]+):([^@\s]+)@/g, '://$1:[redacted]@')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 180);
}

function clampInt(val: number | undefined, fallback: number, min: number, max: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(val)));
}

function normalizeMatriculaInt(raw: string | null): number | null {
  if (!raw) return null;
  const digits = raw.replace(/\D/g, '');
  if (!digits) return null;
  const n = Number(digits);
  if (!Number.isInteger(n) || n <= 0 || n > 2_147_483_647) return null;
  return n;
}

async function resolvePool(poolOverride?: SiplanIaQueryable | null): Promise<SiplanIaQueryable | null> {
  if (poolOverride) return poolOverride;
  return getSiplaniaReadOnlyPool();
}

function mapProcessoFilaRow(row: Record<string, unknown>): SiplanIaProcessoFilaItem | null {
  const parsed = processoFilaRowSchema.safeParse(row);
  if (!parsed.success) return null;
  const r = parsed.data;
  return {
    id: r.id,
    webriIdentificador: r.webri_identificador,
    protocoloLocal: r.protocolo_local,
    numeroProtocoloExterno: r.numero_protocolo_externo,
    naturezaDescricao: r.natureza_siplan_ri_descricao,
    roboStatus: r.robo_status,
    roboAtualizadoEm: r.robo_atualizado_em,
    dataBaseProtocolo: r.data_base_protocolo,
    dataLimiteValidade: r.data_limite_validade,
    dataLimiteTemPendencia: r.data_limite_tem_pendencia,
    encerradoEm: r.encerrado_em,
    temResumoEscritura: r.tem_resumo_escritura,
    matriculas: r.matriculas,
  };
}

async function enriquecerFalhasRoboSiplanIa(
  pool: SiplanIaQueryable,
  processoIds: number[]
): Promise<Map<number, SiplanIaRoboFalha>> {
  const result = new Map<number, SiplanIaRoboFalha>();
  const uniqueIds = Array.from(
    new Set(processoIds.filter((id) => Number.isInteger(id) && id > 0))
  ).slice(0, 100);
  if (uniqueIds.length === 0) return result;

  const [falhaSettled, etapaSettled] = await Promise.allSettled([
    pool.query(
      `
      SELECT DISTINCT ON (recepcao_processo_id)
        recepcao_processo_id,
        etapa,
        motivo,
        mensagem,
        duracao_segundos,
        tempo_limite_segundos,
        tentativas,
        status,
        COALESCE(atualizado_em, criado_em) AS atualizado_em
      FROM public.robo_falha_processamento
      WHERE recepcao_processo_id = ANY($1::bigint[])
      ORDER BY recepcao_processo_id, id DESC
      `,
      [uniqueIds]
    ),
    pool.query(
      `
      SELECT DISTINCT ON (recepcao_processo_id)
        recepcao_processo_id,
        etapa,
        mensagem_erro
      FROM public.robo_processo_etapa
      WHERE recepcao_processo_id = ANY($1::bigint[])
        AND LOWER(COALESCE(status, '')) IN ('falha', 'erro')
      ORDER BY recepcao_processo_id, id DESC
      `,
      [uniqueIds]
    ),
  ]);

  if (falhaSettled.status === 'fulfilled') {
    for (const row of falhaSettled.value.rows) {
      const p = roboFalhaRowSchema.safeParse(row);
      if (!p.success) continue;
      result.set(p.data.recepcao_processo_id, {
        etapa: p.data.etapa,
        etapaDetalhe: null,
        motivo: p.data.motivo,
        mensagem: p.data.mensagem,
        duracaoSegundos: p.data.duracao_segundos,
        tempoLimiteSegundos: p.data.tempo_limite_segundos,
        tentativas: p.data.tentativas,
        status: p.data.status,
        atualizadoEm: p.data.atualizado_em,
      });
    }
  }

  if (etapaSettled.status === 'fulfilled') {
    for (const row of etapaSettled.value.rows) {
      const p = roboEtapaFalhaRowSchema.safeParse(row);
      if (!p.success) continue;
      const existing = result.get(p.data.recepcao_processo_id);
      if (existing) {
        existing.etapaDetalhe = p.data.etapa;
        if (!existing.mensagem && p.data.mensagem_erro) {
          existing.mensagem = p.data.mensagem_erro;
        }
      } else {
        result.set(p.data.recepcao_processo_id, {
          etapa: p.data.etapa,
          etapaDetalhe: p.data.etapa,
          motivo: null,
          mensagem: p.data.mensagem_erro,
          duracaoSegundos: null,
          tempoLimiteSegundos: null,
          tentativas: null,
          status: 'falha',
          atualizadoEm: null,
        });
      }
    }
  }

  return result;
}

/**
 * Lista a fila de processos/protocolos processados pelo robô do `SiplanIA`
 * usando exclusivamente índices existentes (`pkey`, `numero_protocolo_externo`,
 * `protocolo_local`, `robo_status`). Nunca executa full table scan nem lê base64.
 */
export async function listarFilaProcessosSiplanIaReadOnly(
  params: {
    limit?: number;
    cursorId?: number | null;
    apenasAbertos?: boolean;
    roboStatus?: string | null;
    searchProtocolo?: string | null;
    protocolosPorMatricula?: number[] | null;
  } = {},
  poolOverride?: SiplanIaQueryable | null
): Promise<SiplanIaProcessoFilaItem[]> {
  const pool = await resolvePool(poolOverride);
  if (!pool) return [];

  const limit = clampInt(params.limit, 30, 1, 100);
  const where: string[] = [];
  const values: unknown[] = [];

  if (params.apenasAbertos) {
    where.push('p.encerrado_em IS NULL');
  }
  if (typeof params.cursorId === 'number' && Number.isFinite(params.cursorId) && params.cursorId > 0) {
    values.push(Math.trunc(params.cursorId));
    where.push(`p.id < $${values.length}`);
  }
  if (params.roboStatus && params.roboStatus.trim()) {
    values.push(params.roboStatus.trim());
    where.push(`p.robo_status = $${values.length}`);
  }
  if (Array.isArray(params.protocolosPorMatricula) && params.protocolosPorMatricula.length > 0) {
    const protosNums = Array.from(
      new Set(
        params.protocolosPorMatricula
          .map((n) => Math.trunc(n))
          .filter((n) => Number.isInteger(n) && n > 0 && n <= 2_147_483_647)
      )
    ).slice(0, 30);
    if (protosNums.length > 0) {
      const protosStrs = protosNums.map(String);
      values.push(protosStrs);
      const extArrIdx = values.length;
      values.push(protosNums);
      const locArrIdx = values.length;
      where.push(`(p.numero_protocolo_externo = ANY($${extArrIdx}::text[]) OR p.protocolo_local = ANY($${locArrIdx}::int[]))`);
    }
  } else if (params.searchProtocolo && params.searchProtocolo.trim()) {
    const rawProt = params.searchProtocolo.trim();
    const digits = rawProt.replace(/\D/g, '');
    values.push(rawProt);
    const extIdx = values.length;
    if (digits && Number(digits) > 0 && Number(digits) <= 2_147_483_647) {
      values.push(Number(digits));
      const locIdx = values.length;
      where.push(`(p.numero_protocolo_externo = $${extIdx} OR p.protocolo_local = $${locIdx})`);
    } else {
      where.push(`p.numero_protocolo_externo = $${extIdx}`);
    }
  }

  values.push(limit);
  const limitIdx = values.length;
  const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';

  let res: { rows: Record<string, unknown>[] };
  try {
    res = await pool.query(
      `
      SELECT
        p.id,
        p.webri_identificador,
        p.protocolo_local,
        p.numero_protocolo_externo,
        p.natureza_siplan_ri_descricao,
        p.robo_status,
        p.robo_atualizado_em,
        p.data_base_protocolo,
        p.data_limite_validade,
        p.data_limite_tem_pendencia,
        p.encerrado_em,
        (p.resumo_escritura_json IS NOT NULL AND length(p.resumo_escritura_json) > 2) AS tem_resumo_escritura,
        COALESCE(
          (
            SELECT array_agg(rpm.numero_matricula ORDER BY rpm.ordem NULLS LAST, rpm.id)
            FROM public.recepcao_processo_matriculas rpm
            WHERE rpm.recepcao_processo_id = p.id
              AND rpm.numero_matricula IS NOT NULL
          ),
          ARRAY[]::text[]
        ) AS matriculas
      FROM public.recepcao_processos p
      ${whereSql}
      ORDER BY p.id DESC
      LIMIT $${limitIdx}
      `,
      values
    );
  } catch (err) {
    registrarFalhaConexaoSiplanIa(err);
    throw err;
  }

  const items = res.rows
    .map(mapProcessoFilaRow)
    .filter((item): item is SiplanIaProcessoFilaItem => item !== null);

  const erroIds = items
    .filter((item) => /ERRO|FALHA/i.test(String(item.roboStatus || '')))
    .map((item) => item.id);

  if (erroIds.length > 0) {
    try {
      const falhasMap = await enriquecerFalhasRoboSiplanIa(pool, erroIds);
      for (const item of items) {
        const falha = falhasMap.get(item.id);
        if (falha) {
          item.roboFalha = falha;
        }
      }
    } catch {
      // Degradação graciosa: mantém fila intacta mesmo se as tabelas de log falharem.
    }
  }

  return items;
}

/**
 * Avança o cursor incremental estrito (`id > afterId`) sobre `public.recepcao_processos`
 * para sincronização leve com o banco dedicado `fiorix_ia`.
 */
export async function avancarCursorProcessosSiplanIaReadOnly(
  params: { afterId: number; limit?: number },
  poolOverride?: SiplanIaQueryable | null
): Promise<SiplanIaCursorResult> {
  const afterId = Math.max(0, Math.trunc(params.afterId || 0));
  const pool = await resolvePool(poolOverride);
  if (!pool) {
    return { items: [], nextAfterId: afterId, status: 'OK_EMPTY' };
  }

  const limit = clampInt(params.limit, 50, 1, 100);
  const res = await pool.query(
    `
    SELECT
      p.id,
      p.webri_identificador,
      p.protocolo_local,
      p.numero_protocolo_externo,
      p.natureza_siplan_ri_descricao,
      p.robo_status,
      p.robo_atualizado_em,
      p.data_base_protocolo,
      p.data_limite_validade,
      p.data_limite_tem_pendencia,
      p.encerrado_em,
      (p.resumo_escritura_json IS NOT NULL AND length(p.resumo_escritura_json) > 2) AS tem_resumo_escritura,
      COALESCE(
        (
          SELECT array_agg(rpm.numero_matricula ORDER BY rpm.ordem NULLS LAST, rpm.id)
          FROM public.recepcao_processo_matriculas rpm
          WHERE rpm.recepcao_processo_id = p.id
            AND rpm.numero_matricula IS NOT NULL
        ),
        ARRAY[]::text[]
      ) AS matriculas
    FROM public.recepcao_processos p
    WHERE p.id > $1
    ORDER BY p.id ASC
    LIMIT $2
    `,
    [afterId, limit]
  );

  const items = res.rows
    .map(mapProcessoFilaRow)
    .filter((item): item is SiplanIaProcessoFilaItem => item !== null);
  const nextAfterId = items.length > 0 ? items[items.length - 1].id : afterId;

  return {
    items,
    nextAfterId,
    status: items.length > 0 ? 'OK' : 'OK_EMPTY',
  };
}

/**
 * Consulta paginada do OCR de um documento do título (`public.pagina_documento_ocr`),
 * convertendo `posicoes_json` para tuplas normalizadas `[texto, x, y, w, h]`.
 */
export async function consultarPaginasOcrDocumentoSiplanIaReadOnly(
  params: { recepcaoDocumentoId: number; paginaInicial?: number; limitePaginas?: number },
  poolOverride?: SiplanIaQueryable | null
): Promise<SiplanIaPaginaOcr[]> {
  const docId = Math.trunc(params.recepcaoDocumentoId);
  if (!Number.isFinite(docId) || docId <= 0) return [];

  const pool = await resolvePool(poolOverride);
  if (!pool) return [];

  const paginaInicial = clampInt(params.paginaInicial, 1, 1, 5000);
  const limitePaginas = clampInt(params.limitePaginas, 10, 1, 25);

  const res = await pool.query(
    `
    SELECT
      id,
      recepcao_documentos_id,
      numero_pagina,
      texto_pagina,
      posicoes_json
    FROM public.pagina_documento_ocr
    WHERE recepcao_documentos_id = $1
      AND numero_pagina >= $2
    ORDER BY numero_pagina ASC
    LIMIT $3
    `,
    [docId, paginaInicial, limitePaginas]
  );

  const pages: SiplanIaPaginaOcr[] = [];
  for (const row of res.rows) {
    const parsed = paginaOcrRowSchema.safeParse(row);
    if (!parsed.success) continue;
    pages.push({
      id: parsed.data.id,
      recepcaoDocumentosId: parsed.data.recepcao_documentos_id,
      numeroPagina: parsed.data.numero_pagina,
      textoPagina: parsed.data.texto_pagina,
      palavras: parseSiplaniaOcrPosicoesJson(parsed.data.posicoes_json),
    });
  }
  return pages;
}

/**
 * Busca protocolos no SiplanIA vinculados a uma matrícula em `recepcao_processo_matriculas`
 * (usado como fallback de pesquisa reversa por matrícula na fila).
 */
export async function buscarProtocolosPorMatriculaSiplanIaReadOnly(
  rawMatricula: number | string,
  poolOverride?: SiplanIaQueryable | null
): Promise<number[]> {
  const matNum = normalizarNumeroMatriculaLv2(rawMatricula);
  if (matNum === null) return [];
  const pool = await resolvePool(poolOverride);
  if (!pool) return [];

  try {
    const res = await pool.query(
      `
      SELECT DISTINCT
        COALESCE(NULLIF(regexp_replace(COALESCE(p.numero_protocolo_externo, ''), '[^0-9]', '', 'g'), '')::int, p.protocolo_local) AS proto
      FROM public.recepcao_processo_matriculas rpm
      INNER JOIN public.recepcao_processos p ON p.id = rpm.recepcao_processo_id
      WHERE rpm.numero_matricula_normalizado = $1
         OR rpm.numero_matricula = $1
      ORDER BY proto DESC NULLS LAST
      LIMIT 20
      `,
      [String(matNum)]
    );
    return res.rows
      .map((r) => Number(r.proto))
      .filter((n) => Number.isInteger(n) && n > 0 && n <= 2_147_483_647);
  } catch {
    return [];
  }
}

/**
 * Carrega o dossiê pré-processado completo de um protocolo a partir do `SiplanIA`
 * (documentos sem base64, matrículas conciliadas em 4 camadas + titularidade/indisponibilidade/filiação,
 * contraditório, exame IA + perguntas, pendências, atos e VVR), com degradação
 * graciosa por subconsulta em `avisosDegradacao`.
 */
export async function consultarDossieQualificacaoSiplanIaReadOnly(
  params: { recepcaoProcessoId?: number; numeroProtocolo?: string },
  poolOverride?: SiplanIaQueryable | null,
  options?: {
    webriResolver?: WebriMatriculaResolver | null;
    pdfTextFallbackResolver?: PdfTextFallbackResolver | null;
  }
): Promise<SiplanIaDossieCompleto | null> {
  const pool = await resolvePool(poolOverride);
  if (!pool) return null;

  let procRow: Record<string, unknown> | undefined;
  try {
    if (typeof params.recepcaoProcessoId === 'number' && Number.isFinite(params.recepcaoProcessoId) && params.recepcaoProcessoId > 0) {
      const r = await pool.query(
        `
        SELECT
          id, webri_identificador, protocolo_local, numero_protocolo_externo,
          natureza_siplan_ri_descricao, robo_status, robo_atualizado_em,
          data_base_protocolo, data_limite_validade, data_limite_tem_pendencia,
          encerrado_em, resumo_escritura_json, verificacoes_robo_json,
          resumo_escritura_extraido_em
        FROM public.recepcao_processos
        WHERE id = $1
        LIMIT 1
        `,
        [Math.trunc(params.recepcaoProcessoId)]
      );
      procRow = r.rows[0];
    } else if (params.numeroProtocolo && params.numeroProtocolo.trim()) {
      const rawProt = params.numeroProtocolo.trim();
      const digits = rawProt.replace(/\D/g, '');
      const values: unknown[] = [rawProt];
      let cond = 'numero_protocolo_externo = $1';
      if (digits && Number(digits) > 0 && Number(digits) <= 2_147_483_647) {
        values.push(Number(digits));
        cond = '(numero_protocolo_externo = $1 OR protocolo_local = $2)';
      }
      const r = await pool.query(
        `
        SELECT
          id, webri_identificador, protocolo_local, numero_protocolo_externo,
          natureza_siplan_ri_descricao, robo_status, robo_atualizado_em,
          data_base_protocolo, data_limite_validade, data_limite_tem_pendencia,
          encerrado_em, resumo_escritura_json, verificacoes_robo_json,
          resumo_escritura_extraido_em
        FROM public.recepcao_processos
        WHERE ${cond}
        ORDER BY id DESC
        LIMIT 1
        `,
        values
      );
      procRow = r.rows[0];
    } else {
      return null;
    }
  } catch (err) {
    registrarFalhaConexaoSiplanIa(err);
    throw err;
  }

  if (!procRow) return null;

  const parsedProc = processoFilaRowSchema
    .extend({
      resumo_escritura_json: optJson,
      verificacoes_robo_json: optJson,
      resumo_escritura_extraido_em: optIso,
      tem_resumo_escritura: z.unknown().optional(),
      matriculas: z.unknown().optional(),
    })
    .safeParse(procRow);

  if (!parsedProc.success) return null;

  const processoId = parsedProc.data.id;
  const avisosDegradacao: string[] = [];

  const [
    docsSettled,
    matsSettled,
    contraSettled,
    exameSettled,
    pendSettled,
    atosSettled,
    exameMatRefSettled,
  ] = await Promise.allSettled([
    pool.query(
      `
      SELECT
        d.id,
        d.recepcao_processos_id,
        d.nome_arquivo,
        d.caminho_arquivo,
        d.origem_armazenamento,
        d.is_titulo,
        d.is_reurbe,
        d.entrada,
        (
          SELECT COUNT(*)::int
          FROM public.pagina_documento_ocr p
          WHERE p.recepcao_documentos_id = d.id
        ) AS qtd_paginas_ocr
      FROM public.recepcao_documentos d
      WHERE d.recepcao_processos_id = $1
      ORDER BY d.is_titulo DESC NULLS LAST, d.entrada NULLS LAST, d.id ASC
      LIMIT 100
      `,
      [processoId]
    ),
    pool.query(
      `
      SELECT
        id, recepcao_processo_id, matricula_id, numero_matricula,
        numero_matricula_normalizado, ordem, origem, dados_complementares_json
      FROM public.recepcao_processo_matriculas
      WHERE recepcao_processo_id = $1
      ORDER BY ordem NULLS LAST, id ASC
      LIMIT 50
      `,
      [processoId]
    ),
    pool.query(
      `
      SELECT
        id, recepcao_processo_id, numero_protocolo, hash_conteudo,
        situacao, resumo, duracao_ms, origem,
        gravado_em, atualizado_em, conteudo_em
      FROM public.contraditorio_gravacao_webri
      WHERE recepcao_processo_id = $1
      ORDER BY atualizado_em DESC NULLS LAST, id DESC
      LIMIT 10
      `,
      [processoId]
    ),
    pool.query(
      `
      SELECT
        id, data_criacao, data_ultima_alteracao, natureza_nome,
        modelo_ia, provedor_ia, status_geral, resumo_texto,
        gerado_nota_devolutiva, gerado_nota_registro,
        total_perguntas, perguntas_corretas, perguntas_incorretas,
        perguntas_atencao, resumo_desatualizado, resumo_gerado_em
      FROM public.historico_exames
      WHERE recepcao_processo_id = $1
      ORDER BY id DESC
      LIMIT 1
      `,
      [processoId]
    ),
    pool.query(
      `
      SELECT
        id, recepcao_processo_id, arquivo_origem, tipo, descricao,
        status, documento_pessoa, created_at, updated_at
      FROM public.protocolo_pendencia
      WHERE recepcao_processo_id = $1
      ORDER BY id DESC
      LIMIT 100
      `,
      [processoId]
    ),
    pool.query(
      `
      SELECT
        a.id,
        a.processo_id,
        a.tipo_ato,
        a.livro,
        a.sequencia,
        a.origem_registro,
        a.srei_ato_catalogo_id,
        a.data_registro,
        a.registrado_em,
        j.participantes,
        j.matricula AS matricula_ref,
        j.custas,
        n.texto AS nota_registro_texto,
        tv.texto AS ultima_versao_texto,
        tv.origem AS ultima_versao_origem,
        tv.criado_em AS ultima_versao_em
      FROM public.ato_processo a
      LEFT JOIN public.ato_processo_json j ON j.id = a.ato_processo_json_id
      LEFT JOIN public.ato_processo_nota_registro n ON n.id = a.ato_processo_nota_registro_id
      LEFT JOIN LATERAL (
        SELECT texto, origem, criado_em
        FROM public.ato_processo_texto_versao
        WHERE ato_processo_id = a.id
        ORDER BY id DESC
        LIMIT 1
      ) tv ON true
      WHERE a.processo_id = $1
      ORDER BY a.id ASC
      LIMIT 50
      `,
      [processoId]
    ),
    pool.query(
      `
      SELECT
        numero_matricula, ultimo_ato_sequencia, ultimo_ato_numero_tipo,
        total_atos, ultimo_ato_sequencia_webri, data_consulta_webri
      FROM public.exame_matricula_referencia
      WHERE recepcao_processo_id = $1
      LIMIT 50
      `,
      [processoId]
    ),
  ]);

  const documentos: SiplanIaDocumentoResumo[] = [];
  if (docsSettled.status === 'fulfilled') {
    for (const row of docsSettled.value.rows) {
      const p = documentoRowSchema.safeParse(row);
      if (!p.success) continue;
      documentos.push({
        id: p.data.id,
        recepcaoProcessosId: p.data.recepcao_processos_id,
        nomeArquivo: p.data.nome_arquivo,
        caminhoArquivo: p.data.caminho_arquivo,
        origemArmazenamento: p.data.origem_armazenamento,
        isTitulo: p.data.is_titulo,
        isReurb: p.data.is_reurbe,
        entrada: p.data.entrada,
        qtdPaginasOcr: p.data.qtd_paginas_ocr,
      });
    }
  } else {
    avisosDegradacao.push(`recepcao_documentos indisponível: ${sanitizeSqlError(docsSettled.reason)}`);
  }

  const matVincRows =
    matsSettled.status === 'fulfilled'
      ? matsSettled.value.rows
          .map((row) => matriculaVinculoRowSchema.safeParse(row))
          .filter((r) => r.success)
          .map((r) => r.data)
      : (avisosDegradacao.push(`recepcao_processo_matriculas indisponível: ${sanitizeSqlError(matsSettled.reason)}`), []);

  const exameMatRefMap = new Map<number, z.infer<typeof exameMatriculaRefRowSchema>>();
  if (exameMatRefSettled.status === 'fulfilled') {
    for (const row of exameMatRefSettled.value.rows) {
      const p = exameMatriculaRefRowSchema.safeParse(row);
      if (!p.success) continue;
      const numInt = normalizeMatriculaInt(p.data.numero_matricula);
      if (numInt !== null) exameMatRefMap.set(numInt, p.data);
    }
  } else {
    avisosDegradacao.push(`exame_matricula_referencia indisponível: ${sanitizeSqlError(exameMatRefSettled.reason)}`);
  }

  const contraditorios: SiplanIaContraditorio[] = [];
  if (contraSettled.status === 'fulfilled') {
    for (const row of contraSettled.value.rows) {
      const p = contraditorioRowSchema.safeParse(row);
      if (!p.success) continue;
      contraditorios.push({
        id: p.data.id,
        recepcaoProcessoId: p.data.recepcao_processo_id,
        numeroProtocolo: p.data.numero_protocolo,
        hashConteudo: p.data.hash_conteudo,
        situacao: p.data.situacao,
        resumo: p.data.resumo,
        duracaoMs: p.data.duracao_ms,
        origem: p.data.origem,
        gravadoEm: p.data.gravado_em,
        atualizadoEm: p.data.atualizado_em,
        conteudoEm: p.data.conteudo_em,
      });
    }
  } else {
    avisosDegradacao.push(`contraditorio_gravacao_webri indisponível: ${sanitizeSqlError(contraSettled.reason)}`);
  }

  let exameMaisRecente: SiplanIaExameResumo | null = null;
  if (exameSettled.status === 'fulfilled') {
    const exameRow = exameSettled.value.rows[0];
    if (exameRow) {
      const pe = exameRowSchema.safeParse(exameRow);
      if (pe.success) {
        const perguntas: SiplanIaExamePergunta[] = [];
        try {
          const pergRes = await pool.query(
            `
            SELECT
              id, historico_exame_id, ordem, pergunta_titulo, pergunta_texto,
              pergunta_obrigatoria, cor, resposta_ia, documento_encontrado,
              pagina_encontrada, trecho_documento, gerar_averbacao
            FROM public.historico_exame_perguntas
            WHERE historico_exame_id = $1
            ORDER BY ordem ASC NULLS LAST, id ASC
            LIMIT 200
            `,
            [pe.data.id]
          );
          for (const pr of pergRes.rows) {
            const pp = examePerguntaRowSchema.safeParse(pr);
            if (!pp.success) continue;
            perguntas.push({
              id: pp.data.id,
              historicoExameId: pp.data.historico_exame_id,
              ordem: pp.data.ordem,
              perguntaTitulo: pp.data.pergunta_titulo,
              perguntaTexto: pp.data.pergunta_texto,
              perguntaObrigatoria: pp.data.pergunta_obrigatoria,
              cor: pp.data.cor,
              respostaIa: pp.data.resposta_ia,
              documentoEncontrado: pp.data.documento_encontrado,
              paginaEncontrado: pp.data.pagina_encontrada,
              trechoDocumento: pp.data.trecho_documento,
              gerarAverbacao: pp.data.gerar_averbacao,
            });
          }
        } catch (err) {
          avisosDegradacao.push(`historico_exame_perguntas indisponível: ${sanitizeSqlError(err)}`);
        }

        exameMaisRecente = {
          id: pe.data.id,
          dataCriacao: pe.data.data_criacao,
          dataUltimaAlteracao: pe.data.data_ultima_alteracao,
          naturezaNome: pe.data.natureza_nome,
          modeloIa: pe.data.modelo_ia,
          provedorIa: pe.data.provedor_ia,
          statusGeral: pe.data.status_geral,
          resumoTexto: pe.data.resumo_texto,
          geradoNotaDevolutiva: pe.data.gerado_nota_devolutiva,
          geradoNotaRegistro: pe.data.gerado_nota_registro,
          totalPerguntas: pe.data.total_perguntas,
          perguntasCorretas: pe.data.perguntas_corretas,
          perguntasIncorretas: pe.data.perguntas_incorretas,
          perguntasAtencao: pe.data.perguntas_atencao,
          resumoDesatualizado: pe.data.resumo_desatualizado,
          resumoGeradoEm: pe.data.resumo_gerado_em,
          perguntas,
        };
      }
    }
  } else {
    avisosDegradacao.push(`historico_exames indisponível: ${sanitizeSqlError(exameSettled.reason)}`);
  }

  const pendencias: SiplanIaPendencia[] = [];
  if (pendSettled.status === 'fulfilled') {
    for (const row of pendSettled.value.rows) {
      const p = pendenciaRowSchema.safeParse(row);
      if (!p.success) continue;
      pendencias.push({
        id: p.data.id,
        recepcaoProcessoId: p.data.recepcao_processo_id,
        arquivoOrigem: p.data.arquivo_origem,
        tipo: p.data.tipo,
        descricao: p.data.descricao,
        status: p.data.status,
        documentoPessoa: p.data.documento_pessoa,
        criadoEm: p.data.created_at,
        atualizadoEm: p.data.updated_at,
      });
    }
  } else {
    avisosDegradacao.push(`protocolo_pendencia indisponível: ${sanitizeSqlError(pendSettled.reason)}`);
  }

  const atos: SiplanIaAtoProcesso[] = [];
  if (atosSettled.status === 'fulfilled') {
    for (const row of atosSettled.value.rows) {
      const p = atoProcessoRowSchema.safeParse(row);
      if (!p.success) continue;
      atos.push({
        id: p.data.id,
        processoId: p.data.processo_id,
        tipoAto: p.data.tipo_ato,
        livro: p.data.livro,
        sequencia: p.data.sequencia,
        origemRegistro: p.data.origem_registro,
        sreiAtoCatalogoId: p.data.srei_ato_catalogo_id,
        dataRegistro: p.data.data_registro,
        registradoEm: p.data.registrado_em,
        participantes: p.data.participantes,
        matriculaRef: p.data.matricula_ref,
        custas: p.data.custas,
        notaRegistroTexto: p.data.nota_registro_texto,
        ultimaVersaoTexto: p.data.ultima_versao_texto,
        ultimaVersaoOrigem: p.data.ultima_versao_origem,
        ultimaVersaoEm: p.data.ultima_versao_em,
      });
    }
  } else {
    avisosDegradacao.push(`ato_processo indisponível: ${sanitizeSqlError(atosSettled.reason)}`);
  }

  // Consultas de VVR dependem apenas de docIds (necessárias antes da descoberta SQL de matrículas)
  const docIds = documentos.slice(0, 50).map((d) => d.id);
  const vvrSettled = await Promise.allSettled([
    docIds.length > 0
      ? pool.query(
          `
          SELECT
            id, recepcao_documentos_id, matricula, numer_contribuinte,
            valor_venal_referencia, endereco, possui_erro, mensagem_erro,
            data_consulta, tipo_vvr
          FROM public.vvr_resultados
          WHERE recepcao_documentos_id = ANY($1::bigint[])
          ORDER BY id DESC
          LIMIT 20
          `,
          [docIds]
        )
      : Promise.resolve({ rows: [] as Record<string, unknown>[] }),
  ]).then((arr) => arr[0]);

  const vvrResultados: SiplanIaVvrResultado[] = [];
  if (vvrSettled.status === 'fulfilled') {
    for (const row of vvrSettled.value.rows) {
      const p = vvrRowSchema.safeParse(row);
      if (!p.success) continue;
      vvrResultados.push({
        id: p.data.id,
        recepcaoDocumentosId: p.data.recepcao_documentos_id,
        matricula: p.data.matricula,
        numeroContribuinte: p.data.numer_contribuinte,
        valorVenalReferencia: p.data.valor_venal_referencia,
        endereco: p.data.endereco,
        possuiErro: p.data.possui_erro,
        mensagemErro: p.data.mensagem_erro,
        dataConsulta: p.data.data_consulta,
        tipoVvr: p.data.tipo_vvr,
      });
    }
  } else {
    avisosDegradacao.push(`vvr_resultados indisponível: ${sanitizeSqlError(vvrSettled.reason)}`);
  }

  // Motor Universal em 4 camadas para descoberta, saneamento e conciliação de matrículas LV2
  const webriResolver = options?.webriResolver ?? null;
  const pdfTextFallbackResolver = options?.pdfTextFallbackResolver ?? null;
  const protoNumForWebri = normalizeMatriculaInt(
    String(parsedProc.data.numero_protocolo_externo || parsedProc.data.protocolo_local || '')
  );

  // Camada 1: WebRI oficial (tblWRITitulosReal + tblWRIAtosTitulos)
  let webriVinculo: number[] = [];
  let webriAtos: number[] = [];
  if (webriResolver && protoNumForWebri !== null) {
    try {
      const wRes = await webriResolver.consultarMatriculasProtocolo(protoNumForWebri);
      webriVinculo = wRes.vinculo;
      webriAtos = wRes.atos;
    } catch {
      webriVinculo = [];
      webriAtos = [];
    }
  }

  // Camada 2: SiplanIA (recepcao_processo_matriculas + JSON estruturado)
  const siplaniaRpmEntries: Array<{
    matricula: number;
    origem?: string | null;
    temGemeo?: boolean;
  }> = [];
  const matVincByInt = new Map<number, (typeof matVincRows)[number]>();
  for (const m of matVincRows) {
    const n = normalizarNumeroMatriculaLv2(m.numero_matricula_normalizado || m.numero_matricula);
    if (n === null) continue;
    if (!matVincByInt.has(n)) matVincByInt.set(n, m);
    const refMat = exameMatRefMap.get(n);
    const temGemeoReal = Boolean(
      refMat && ((refMat.total_atos ?? 0) > 0 || refMat.ultimo_ato_sequencia !== null)
    );
    siplaniaRpmEntries.push({
      matricula: n,
      origem: m.origem,
      temGemeo: temGemeoReal,
    });
  }

  const siplaniaEstruturado = extrairMatriculasDeJsonEstruturado({
    resumoEscrituraJson: parsedProc.data.resumo_escritura_json,
    exameMatRefs: Array.from(exameMatRefMap.keys()).map(String),
    vvrResultados,
    atos,
  });

  const webriSet = new Set([...webriVinculo, ...webriAtos]);
  const siplaniaExtras = Array.from(
    new Set([...siplaniaRpmEntries.map((r) => r.matricula), ...siplaniaEstruturado])
  ).filter((n) => !webriSet.has(n));

  let existentesWebriLv2: ReadonlySet<number> | undefined;
  const existentesAcumulados = new Set<number>(webriSet);
  let webriValidacaoExecutada = false;

  const validarNoWebri = async (candidatos: number[]) => {
    if (!webriResolver || candidatos.length === 0) return;
    const faltam = candidatos.filter((n) => !existentesAcumulados.has(n));
    if (faltam.length === 0) return;
    try {
      const okSet = await webriResolver.validarMatriculasLv2Existem(faltam);
      webriValidacaoExecutada = true;
      for (const n of okSet) existentesAcumulados.add(n);
      existentesWebriLv2 = existentesAcumulados;
    } catch {
      // Degradação graciosa: mantém candidatos sem filtro de existência quando WebRI oscilar
    }
  };

  if (webriResolver && siplaniaExtras.length > 0) {
    await validarNoWebri(siplaniaExtras);
  }

  const siplaniaTemValida =
    siplaniaRpmEntries.some((r) => !existentesWebriLv2 || existentesWebriLv2.has(r.matricula)) ||
    siplaniaEstruturado.some((n) => !existentesWebriLv2 || existentesWebriLv2.has(n));

  // Camada 3: SQL municipal SP -> dbo.tblWRIImovel -> dbo.tblWRIReal (somente se Camadas 1+2 vazias)
  let webriPorSql: number[] = [];
  const sqlsTentados = new Set<string>();
  if (webriResolver && webriSet.size === 0 && !siplaniaTemValida) {
    const sqls = extrairSqlsDeDossie({
      resumoEscrituraJson: parsedProc.data.resumo_escritura_json,
      vvrResultados,
    });
    for (const s of sqls) sqlsTentados.add(s);
    if (sqls.length > 0) {
      try {
        webriPorSql = await webriResolver.consultarMatriculasPorSql(sqls);
        for (const m of webriPorSql) existentesAcumulados.add(m);
      } catch {
        webriPorSql = [];
      }
    }
  }

  // Camada 4: Texto OCR / PDF do título validado contra existência real no Livro 2 do WebRI
  const textoValidadoWebri: Array<{
    matricula: number;
    origem: 'ocr_titulo_webri' | 'pdf_titulo_webri';
  }> = [];
  if (webriSet.size === 0 && !siplaniaTemValida && webriPorSql.length === 0 && documentos.length > 0) {
    const REGEX_DOC_TITULO = /TRASLADO|ESCRITURA|CONTRATO|INSTRUMENTO|FORMAL|CARTA|PARTILHA|INVENT[AÁ]RIO|T[IÍ]TULO|MINUTA|QUITAC[AÃ]O/i;
    const docsOrdenados = [...documentos].sort((a, b) => {
      const aNomeTit = REGEX_DOC_TITULO.test(a.nomeArquivo || '') ? 1 : 0;
      const bNomeTit = REGEX_DOC_TITULO.test(b.nomeArquivo || '') ? 1 : 0;
      if (aNomeTit !== bNomeTit) return bNomeTit - aNomeTit;
      if (a.isTitulo !== b.isTitulo) return a.isTitulo ? -1 : 1;
      return a.id - b.id;
    });

    const docIdsPrioritarios = docsOrdenados.slice(0, 12).map((d) => d.id);
    const textosOcr: string[] = [];
    if (docIdsPrioritarios.length > 0) {
      try {
        const ocrRes = await pool.query(
          `
          SELECT recepcao_documentos_id, numero_pagina, texto_pagina
          FROM public.pagina_documento_ocr
          WHERE recepcao_documentos_id = ANY($1::bigint[])
            AND texto_pagina IS NOT NULL
          ORDER BY recepcao_documentos_id ASC, numero_pagina ASC
          LIMIT 40
          `,
          [docIdsPrioritarios]
        );
        const byDoc = new Map<number, string[]>();
        for (const r of ocrRes.rows) {
          const did = Number(r.recepcao_documentos_id);
          const arr = byDoc.get(did) ?? [];
          arr.push(String(r.texto_pagina || ''));
          byDoc.set(did, arr);
        }
        for (const did of docIdsPrioritarios) {
          const arr = byDoc.get(did);
          if (arr && arr.length > 0) {
            textosOcr.push(arr.join('\n'));
          }
        }
      } catch {
        // Degradação graciosa
      }
    }

    const candidatosOcr: number[] = [];
    for (const txt of textosOcr) {
      for (const hit of extrairMatriculas7RiDeTexto(txt)) {
        if (!candidatosOcr.includes(hit.matricula)) {
          candidatosOcr.push(hit.matricula);
        }
      }
    }

    // Tenta também SQLs extraídos do texto OCR caso ainda não tenham sido testados
    if (candidatosOcr.length === 0 && webriResolver && textosOcr.length > 0) {
      const sqlsOcr = extrairSqlsDeDossie({ textosOcr }).filter((s) => !sqlsTentados.has(s));
      if (sqlsOcr.length > 0) {
        try {
          webriPorSql = await webriResolver.consultarMatriculasPorSql(sqlsOcr);
          for (const m of webriPorSql) existentesAcumulados.add(m);
        } catch {
          webriPorSql = [];
        }
      }
    }

    if (webriPorSql.length === 0 && candidatosOcr.length > 0) {
      if (webriResolver) {
        await validarNoWebri(candidatosOcr);
      }
      for (const n of candidatosOcr) {
        if (!webriResolver || !webriValidacaoExecutada || existentesAcumulados.has(n)) {
          textoValidadoWebri.push({ matricula: n, origem: 'ocr_titulo_webri' });
        }
      }
    }

    // Fallback final: leitura direta de PDF de título no SRVFILES quando OCR tiver <= 2 páginas
    if (webriPorSql.length === 0 && textoValidadoWebri.length === 0 && pdfTextFallbackResolver) {
      const pdfsTitulo = docsOrdenados
        .filter(
          (d) =>
            /\.pdf$/i.test(d.nomeArquivo || d.caminhoArquivo || '') &&
            REGEX_DOC_TITULO.test(d.nomeArquivo || '') &&
            d.qtdPaginasOcr <= 2
        )
        .slice(0, 2);

      const candidatosPdf: number[] = [];
      for (const docPdf of pdfsTitulo) {
        try {
          const paginas = await pdfTextFallbackResolver({
            caminhoArquivo: docPdf.caminhoArquivo,
            nomeArquivo: docPdf.nomeArquivo,
          });
          const joined = paginas.join('\n');
          for (const hit of extrairMatriculas7RiDeTexto(joined)) {
            if (!candidatosPdf.includes(hit.matricula)) {
              candidatosPdf.push(hit.matricula);
            }
          }
          if (candidatosPdf.length > 0) break;
        } catch {
          // Degradação graciosa
        }
      }

      if (candidatosPdf.length > 0) {
        if (webriResolver) {
          await validarNoWebri(candidatosPdf);
        }
        for (const n of candidatosPdf) {
          if (!webriResolver || !webriValidacaoExecutada || existentesAcumulados.has(n)) {
            textoValidadoWebri.push({ matricula: n, origem: 'pdf_titulo_webri' });
          }
        }
      }
    }
  }

  const conciliacao = conciliarMatriculasProtocolo({
    webriVinculo,
    webriAtos,
    siplaniaRpm: siplaniaRpmEntries,
    siplaniaEstruturado,
    webriPorSql,
    textoValidadoWebri,
    matriculasExistentesWebriLv2: webriValidacaoExecutada ? existentesWebriLv2 : undefined,
  });

  if (conciliacao.descartadasOcr.length > 0) {
    const descTxt = conciliacao.descartadasOcr
      .slice(0, 4)
      .map((d) => `${d.matricula} (${d.motivo})`)
      .join(', ');
    avisosDegradacao.push(`OCR do SiplanIA descartado em favor do WebRI: ${descTxt}.`);
  }

  // Consultas secundárias baseadas nas matrículas conciliadas (limitadas a 10 matrículas)
  const matInts = conciliacao.matriculas.slice(0, 10).map((m) => m.matricula);

  const [titSettled, indispSettled, filSettled] = await Promise.allSettled([
    matInts.length > 0
      ? pool.query(
          `
          SELECT numero_matricula, matriculajson_id, nome, documento, tipo_documento, percentual, dataatualizacao
          FROM public.titularidade_matricula_json
          WHERE numero_matricula = ANY($1::int[])
          ORDER BY numero_matricula, id
          LIMIT 200
          `,
          [matInts]
        )
      : Promise.resolve({ rows: [] as Record<string, unknown>[] }),
    matInts.length > 0
      ? pool.query(
          `
          SELECT
            numero_matricula, tipo, categoria, nome_titular, descricao,
            ato_referencia, texto_ato_completo, ativa, dataatualizacao
          FROM public.indisponibilidade_matricula_json
          WHERE numero_matricula = ANY($1::int[])
          ORDER BY numero_matricula, ativa DESC NULLS LAST, id DESC
          LIMIT 200
          `,
          [matInts]
        )
      : Promise.resolve({ rows: [] as Record<string, unknown>[] }),
    matInts.length > 0
      ? pool.query(
          `
          SELECT numero_matricula, tipo, origem, matricula_vinculo_numero, eh_matricula, descricao
          FROM public.filiacao_matricula_json
          WHERE numero_matricula = ANY($1::int[])
          ORDER BY numero_matricula, id
          LIMIT 200
          `,
          [matInts]
        )
      : Promise.resolve({ rows: [] as Record<string, unknown>[] }),
  ]);

  const titRawByMat = new Map<number, Array<SiplanIaTitular & { matriculajsonId: number | null }>>();
  const mjIdsPrecisamEnriquecer: number[] = [];
  if (titSettled.status === 'fulfilled') {
    for (const row of titSettled.value.rows) {
      const p = titularidadeRowSchema.safeParse(row);
      if (!p.success) continue;
      const list = titRawByMat.get(p.data.numero_matricula) ?? [];
      const mjId =
        typeof p.data.matriculajson_id === 'number' && Number.isInteger(p.data.matriculajson_id) && p.data.matriculajson_id > 0
          ? p.data.matriculajson_id
          : null;
      const tipoNorm = normalizarTipoDocumentoTitular(p.data.tipo_documento, p.data.documento);
      if (mjId && (!p.data.documento || (tipoNorm !== 'CPF' && tipoNorm !== 'CNPJ'))) {
        mjIdsPrecisamEnriquecer.push(mjId);
      }
      list.push({
        nome: p.data.nome,
        documento: p.data.documento,
        tipoDocumento: p.data.tipo_documento,
        percentual: p.data.percentual,
        dataAtualizacao: p.data.dataatualizacao,
        matriculajsonId: mjId,
      });
      titRawByMat.set(p.data.numero_matricula, list);
    }
  } else {
    avisosDegradacao.push(`titularidade_matricula_json indisponível: ${sanitizeSqlError(titSettled.reason)}`);
  }

  const docsPorMjId =
    mjIdsPrecisamEnriquecer.length > 0
      ? await enriquecerDocumentosTitularesMatriculaJson(pool, mjIdsPrecisamEnriquecer)
      : new Map<number, SiplanIaMatriculaJsonPessoaDocs[]>();

  const titByMat = new Map<number, SiplanIaTitular[]>();
  for (const [matNum, rawList] of titRawByMat.entries()) {
    titByMat.set(matNum, enriquecerTitularesComDocumentosMatriculaJson(rawList, docsPorMjId));
  }

  const indAtivasByMat = new Map<number, SiplanIaIndisponibilidade[]>();
  const indBaixadasByMat = new Map<number, SiplanIaIndisponibilidade[]>();
  if (indispSettled.status === 'fulfilled') {
    for (const row of indispSettled.value.rows) {
      const p = indisponibilidadeRowSchema.safeParse(row);
      if (!p.success) continue;
      const mapped: SiplanIaIndisponibilidade = {
        tipo: p.data.tipo,
        categoria: p.data.categoria,
        nomeTitular: p.data.nome_titular,
        descricao: p.data.descricao,
        atoReferencia: p.data.ato_referencia,
        textoAtoCompleto: p.data.texto_ato_completo,
        ativa: p.data.ativa,
        dataAtualizacao: p.data.dataatualizacao,
      };
      const targetMap = mapped.ativa ? indAtivasByMat : indBaixadasByMat;
      const list = targetMap.get(p.data.numero_matricula) ?? [];
      list.push(mapped);
      targetMap.set(p.data.numero_matricula, list);
    }
  } else {
    avisosDegradacao.push(`indisponibilidade_matricula_json indisponível: ${sanitizeSqlError(indispSettled.reason)}`);
  }

  const filByMat = new Map<number, SiplanIaFiliacao[]>();
  if (filSettled.status === 'fulfilled') {
    for (const row of filSettled.value.rows) {
      const p = filiacaoRowSchema.safeParse(row);
      if (!p.success) continue;
      const list = filByMat.get(p.data.numero_matricula) ?? [];
      list.push({
        tipo: p.data.tipo,
        origem: p.data.origem,
        matriculaVinculoNumero: p.data.matricula_vinculo_numero,
        ehMatricula: p.data.eh_matricula,
        descricao: p.data.descricao,
      });
      filByMat.set(p.data.numero_matricula, list);
    }
  } else {
    avisosDegradacao.push(`filiacao_matricula_json indisponível: ${sanitizeSqlError(filSettled.reason)}`);
  }

  const matriculas: SiplanIaMatriculaGemeoUpstream[] = conciliacao.matriculas.map((mc) => {
    const vinc = matVincByInt.get(mc.matricula);
    const ref = exameMatRefMap.get(mc.matricula);
    return {
      numeroMatricula: mc.numeroMatricula,
      matriculaId: vinc?.matricula_id ?? null,
      ordem: vinc?.ordem ?? null,
      origem: mc.origem,
      ultimoAtoSequencia: ref?.ultimo_ato_sequencia ?? null,
      ultimoAtoNumeroTipo: ref?.ultimo_ato_numero_tipo ?? null,
      totalAtos: ref?.total_atos ?? null,
      ultimoAtoSequenciaWebri: ref?.ultimo_ato_sequencia_webri ?? null,
      dataConsultaWebri: ref?.data_consulta_webri ?? null,
      titulares: titByMat.get(mc.matricula) ?? [],
      indisponibilidadesAtivas: indAtivasByMat.get(mc.matricula) ?? [],
      indisponibilidadesBaixadas: indBaixadasByMat.get(mc.matricula) ?? [],
      filiacoes: filByMat.get(mc.matricula) ?? [],
    };
  });

  const resumoRaw = parsedProc.data.resumo_escritura_json;
  const temResumo =
    resumoRaw !== null &&
    resumoRaw !== undefined &&
    (typeof resumoRaw !== 'string' || resumoRaw.trim().length > 2);

  let roboFalha: SiplanIaRoboFalha | null = null;
  if (/ERRO|FALHA/i.test(String(parsedProc.data.robo_status || ''))) {
    try {
      const falhasMap = await enriquecerFalhasRoboSiplanIa(pool, [processoId]);
      roboFalha = falhasMap.get(processoId) ?? null;
    } catch {
      roboFalha = null;
    }
  }

  return {
    processo: {
      id: parsedProc.data.id,
      webriIdentificador: parsedProc.data.webri_identificador,
      protocoloLocal: parsedProc.data.protocolo_local,
      numeroProtocoloExterno: parsedProc.data.numero_protocolo_externo,
      naturezaDescricao: parsedProc.data.natureza_siplan_ri_descricao,
      roboStatus: parsedProc.data.robo_status,
      roboAtualizadoEm: parsedProc.data.robo_atualizado_em,
      dataBaseProtocolo: parsedProc.data.data_base_protocolo,
      dataLimiteValidade: parsedProc.data.data_limite_validade,
      dataLimiteTemPendencia: parsedProc.data.data_limite_tem_pendencia,
      encerradoEm: parsedProc.data.encerrado_em,
      temResumoEscritura: temResumo,
      matriculas: matriculas.map((m) => m.numeroMatricula).filter(Boolean),
      roboFalha,
      resumoEscrituraJson: resumoRaw,
      verificacoesRoboJson: parsedProc.data.verificacoes_robo_json,
      resumoEscrituraExtraidoEm: parsedProc.data.resumo_escritura_extraido_em,
    },
    documentos,
    matriculas,
    contraditorios,
    exameMaisRecente,
    pendencias,
    atos,
    vvrResultados,
    avisosDegradacao,
  };
}
