/**
 * Motor puro de Pré-Qualificação Assistida — Fase 1 (Motor Determinístico 2.0).
 *
 * Cruza de forma determinística:
 *  - Validação matemática de CPF/CNPJ (Receita Federal) para detectar erros de OCR;
 *  - Disponibilidade quantitativa (fração transmitida × fração do titular e soma de cotas);
 *  - Prioridade, bloqueios e sequência real de atos no SRVSQL\WEBRI ao vivo;
 *  - Especialidade objetiva (Matrícula × SQL/Contribuinte × Valor × VVR);
 *  - Continuidade subjetiva, estado civil, outorga conjugal, pacto antenupcial e procuração;
 *  - Documentos obrigatórios por natureza (ITBI / ITCMD / integridade OCR);
 *  - Vínculo automático à Biblioteca de Modelos de Nota do 7º RI;
 *  - Checklist Registral pré-preenchido (7 itens) e nível de cobertura automática.
 *
 * Browser + Server safe (não importa Prisma nem módulos `node:*`).
 * Não grava em `.KEN` e não substitui a validação final do escrevente qualificador.
 */

import { formatAtoMetadata, resolverNomeAtoSrei } from '@/lib/qualificacao-registral/ato-rtf-parser';
import type {
  QualificacaoContraditorioWebriDTO,
  QualificacaoDossieDTO,
  QualificacaoProcessoFilaDTO,
} from '@/lib/qualificacao-registral/connector-bridge';
import { classifyRoboStatusBucket } from '@/lib/qualificacao-registral/fila-sort';
import {
  CHECKLIST_REGISTRAL_PADRAO,
  FATORES_EXIGENCIA_META,
  SITUACOES_WEBRI_FINALIZADAS_SEM_IA,
  isReentradaAbertaAposDossie,
  type ChecklistItemQualificacao,
  type ChecklistStatus,
  type ExigenciaNotaDTO,
  type FatorExigenciaNota,
} from '@/lib/qualificacao-registral/dossie-workspace';
import type { FiorixIaChunkCitacaoDTO } from '@/lib/qualificacao-registral/fiorix-ia-corpus';
import type { PrecedenteAcervoNota7RiDTO } from '@/lib/qualificacao-registral/redator-nota-devolutiva-engine';
import {
  MODELOS_NOTA_SEED_7RI,
  inferirFatorExigencia,
  type ModeloNotaDevolutivaDTO,
  type VigenciaEfetivaModelo,
} from '@/lib/qualificacao-registral/modelos-nota-engine';
import {
  extrairExtratoContraditorio,
  type ExtratoContraditorioParsed,
  type ParteParticipanteDTO,
} from '@/lib/qualificacao-registral/partes-extrato-parser';
import { diagnosticarPendenciasAtosRobo } from '@/lib/qualificacao-registral/atos-pendente-diagnostico';
import { diagnosticarVvrDoProtocolo } from '@/lib/qualificacao-registral/vvr-diagnostico';

/**
 * Versão do motor determinístico de pré-análise Título × Matrícula.
 * Incrementar sempre que regras de correspondência/continuidade mudarem para
 * invalidar automaticamente caches salvos de versões anteriores.
 */
export const PRE_ANALISE_MOTOR_VERSAO = 11;

export type PreAnaliseVeredito =
  | 'APTO_PARA_REVISAO'
  | 'EXIGENCIAS_DETECTADAS'
  | 'BLOQUEIO_PRIORIDADE_OU_ONUS'
  | 'PENDENTE_CONFERENCIA_VISUAL';

export type PreAnaliseSeveridade = 'CRITICO' | 'ATENCAO' | 'OK';

export type PreAnaliseOrigem =
  | 'WEBRI_AO_VIVO'
  | 'TITULO_X_MATRICULA'
  | 'EXAME_IA'
  | 'PENDENCIA_DOCUMENTAL'
  | 'FISCAL_VVR'
  | 'ROBO_SIPLANIA'
  | 'AUDITORIA_IA_JURIDICA';

export interface PreAnaliseDivergenciaDTO {
  id: string;
  fator: FatorExigenciaNota;
  severidade: PreAnaliseSeveridade;
  origem: PreAnaliseOrigem;
  origemLabel: string;
  titulo: string;
  detalhe: string;
  baseLegalSugerida: string;
  referencia?: string;
  incluirNaNota: boolean;
  codigoModelo7Ri?: string | null;
  vigenciaModelo?: VigenciaEfetivaModelo | null;
}

export interface PreAnaliseAtoSugeridoDTO {
  tipo: 'REGISTRO' | 'AVERBACAO';
  codigoPrevisto: string;
  matricula: string | null;
  descricao: string;
  motivo: string;
  origem: 'SIPLANIA' | 'EXAME_IA_AVERBACAO';
}

export interface PreAnaliseChecklistSugestaoDTO {
  codigo: string;
  titulo: string;
  baseLegal: string;
  statusSugerido: ChecklistStatus;
  observacao: string;
  evidencia: string | null;
  exigeConferenciaVisual: boolean;
}

export interface PreAnaliseConfiancaDTO {
  percentual: number;
  faixa: 'ALTA' | 'MEDIA' | 'BAIXA';
  label: string;
  itensVerificadosAuto: number;
  itensTotal: number;
  motivosReducao: string[];
}

export interface PreAnaliseBaseDTO {
  motorVersao?: number;
  veredito: PreAnaliseVeredito;
  vereditoLabel: string;
  vereditoResumo: string;
  divergencias: PreAnaliseDivergenciaDTO[];
  checagensOk: PreAnaliseDivergenciaDTO[];
  atosSugeridos: PreAnaliseAtoSugeridoDTO[];
  exigenciasSugeridas: ExigenciaNotaDTO[];
  checklistSugerido: PreAnaliseChecklistSugestaoDTO[];
  nivelConfianca: PreAnaliseConfiancaDTO;
  modelos7RiVinculados: string[];
  consultaBaseIaSugerida: string;
  contadores: {
    criticos: number;
    atencao: number;
    ok: number;
    atos: number;
  };
}

export interface PreAnaliseResultadoDTO extends PreAnaliseBaseDTO {
  modoAnalise: 'IA_CLOSED_BOOK' | 'DETERMINISTICO';
  modoBuscaBaseIa: 'HIBRIDO_PGVECTOR_RRF' | 'FTS_DETERMINISTICO';
  modeloLlm: string;
  sinteseExecutiva: string;
  proximosPassos: string[];
  fontesVerificadas: FiorixIaChunkCitacaoDTO[];
  precedentesAcervo7Ri?: PrecedenteAcervoNota7RiDTO[];
  avisoVigencia: string;
  duracaoMs: number;
  geradoEm: string;
}

const ORIGEM_LABEL: Record<PreAnaliseOrigem, string> = {
  WEBRI_AO_VIVO: 'WebRI ao vivo',
  TITULO_X_MATRICULA: 'Título × Matrícula',
  EXAME_IA: 'Exame IA',
  PENDENCIA_DOCUMENTAL: 'Pendência doc.',
  FISCAL_VVR: 'Fiscal / VVR',
  ROBO_SIPLANIA: 'Robô SiplanIA',
  AUDITORIA_IA_JURIDICA: 'Auditoria IA 7º RI',
};

const KEYWORDS_FATOR_IA: Record<FatorExigenciaNota, string> = {
  DISPONIBILIDADE: 'prioridade prenotacao indisponibilidade CNIB LRP',
  CONTINUIDADE: 'continuidade cadeia dominial titular LRP art 195',
  ESPECIALIDADE: 'especialidade objetiva subjetiva matricula LRP art 176',
  QUALIFICACAO_REPRESENTACAO: 'outorga conjugal procuracao estado civil CC 1647',
  FISCAL_TRIBUTARIO: 'ITBI ITCMD emolumentos Reforma Tributaria 2027',
  FORMALIDADE: 'formalidades titulo qualificacao prazo prenotacao NSCGJ',
};

export interface ModeloBibliotecaCandidato {
  codigo: string;
  fator: FatorExigenciaNota;
  titulo: string;
  descricao: string;
  baseLegal: string;
  conferirVigencia: boolean;
  vigenciaEfetiva: VigenciaEfetivaModelo;
}

export function normalizarDocumentoDigitos(raw: string | null | undefined): string {
  const digits = String(raw || '').replace(/\D+/g, '');
  return digits.length >= 11 ? digits : '';
}

export function normalizarNomeComparacao(raw: string | null | undefined): string {
  return String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const PREPOSICOES_NOME_PT = new Set(['DA', 'DE', 'DO', 'DAS', 'DOS', 'E']);

/**
 * Normaliza nomes brasileiros removendo preposições/conectivos (DA, DE, DO, DAS, DOS, E)
 * quando restarem ao menos 2 tokens, e unifica sufixo final "S A" -> "SA".
 */
export function normalizarNomeSemPreposicoes(raw: string | null | undefined): string {
  const base = normalizarNomeComparacao(raw);
  if (!base) return '';
  const tokens = base.split(' ').filter(Boolean);
  const semPrep = tokens.filter((t) => !PREPOSICOES_NOME_PT.has(t));
  const escolhidos = semPrep.length >= 2 ? semPrep : tokens;
  return escolhidos.join(' ').replace(/\bS A$/, 'SA');
}

/**
 * Normaliza a cor retornada pelo Exame IA do SiplanIA (aceita masculino, feminino e inglês).
 */
export function normalizarCorExameIa(
  raw: string | null | undefined,
): 'VERMELHO' | 'AMARELO' | 'VERDE' | null {
  const norm = String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .trim();
  if (!norm) return null;
  if (norm === 'VERMELHO' || norm === 'VERMELHA' || norm === 'RED') return 'VERMELHO';
  if (norm === 'AMARELO' || norm === 'AMARELA' || norm === 'YELLOW') return 'AMARELO';
  if (norm === 'VERDE' || norm === 'GREEN') return 'VERDE';
  return null;
}

const REGEX_UNIDADE_AUTONOMA =
  /(FUTURA UNIDADE AUTONOMA|UNIDADE AUTONOMA|APARTAMENTO\s*N\b|APTO\s*N\b|TORRE\s*[A-Z0-9]|SUBCONDOMINIO|BLOCO\s*[0-9A-Z])/;
const REGEX_EMPREENDIMENTO_COLETIVO =
  /(EMPREENDIMENTO|INCORPORACAO|CONDOMINIO|SUBCONDOMINIO|TORRE)/;
const REGEX_ATO_GLOBAL_INCORPORACAO =
  /(INCORPORACAO|INSTITUICAO DE CONDOMINIO|ESPECIFICACAO|CONVENCAO DE CONDOMINIO|RETIFICACAO DE AREA|LOTEAMENTO|DESMEMBRAMENTO)/;
const REGEX_ONUS_MULT_UNIDADES =
  /(UNIDADES AUTONOMAS|FRACOES IDEAIS DAS \d+|CANCELAMENTO PARCIAL.*APARTAMENTO|EMPREENDIMENTO)/;
const REGEX_EXAME_INCORPORACAO_MAE =
  /(INCORPORACAO IMOBILIARIA|ABERTURA DAS MATRICULAS DAS UNIDADES|EMPREENDIMENTO DENOMINADO)/;

/**
 * Detecta de forma conservadora se uma matrícula é matrícula-mãe de incorporação/empreendimento
 * em um título de unidade autônoma específica (nunca ativa para atos globais).
 */
export function ehMatriculaMaeIncorporacao(params: {
  numeroMatricula: string;
  dossie: QualificacaoDossieDTO;
  extrato: ExtratoContraditorioParsed;
}): boolean {
  const { numeroMatricula, dossie, extrato } = params;
  const naturezaNorm = normalizarNomeComparacao(dossie.processo.naturezaDescricao);
  if (REGEX_ATO_GLOBAL_INCORPORACAO.test(naturezaNorm)) {
    return false;
  }

  const perguntasSecaoE = (dossie.exameMaisRecente?.perguntas || [])
    .filter((p) => {
      const t = normalizarNomeComparacao(p.perguntaTitulo || p.perguntaTexto);
      return t.includes('SECAO E') || t.includes('IMOVEL');
    })
    .map((p) => p.respostaIa || '')
    .join(' ');

  const imovelCorpus = normalizarNomeComparacao(
    [
      ...extrato.imoveis.map((im) => `${im.descricao || ''} ${im.endereco || ''} ${im.tipoImovel || ''}`),
      perguntasSecaoE,
    ].join(' '),
  );

  if (
    !REGEX_UNIDADE_AUTONOMA.test(imovelCorpus) ||
    !REGEX_EMPREENDIMENTO_COLETIVO.test(imovelCorpus)
  ) {
    return false;
  }

  const matChave = normalizarMatriculaChave(numeroMatricula);
  const mat = (dossie.matriculas || []).find(
    (m) => normalizarMatriculaChave(m.numeroMatricula) === matChave,
  );
  if (!mat) return false;

  // Sinal 1: lista extensa de titulares fracionários (ex.: matrícula-mãe com dezenas/centenas de unidades vendidas)
  const titulares = mat.titulares || [];
  if (titulares.length >= 20) {
    const pcts = titulares
      .map((t) => parsePercentualNumerico(t.percentual))
      .filter((v): v is number => v !== null);
    if (pcts.length > 0) {
      const fracionarios = pcts.filter((v) => v <= 5).length;
      if (fracionarios / pcts.length >= 0.7) {
        return true;
      }
    }
  }

  // Sinal 2: ônus/hipoteca/averbação coletiva de empreendimento ou cancelamento parcial por unidade
  const todosOnus = [
    ...(mat.indisponibilidadesAtivas || []),
    ...(mat.indisponibilidadesBaixadas || []),
  ];
  if (
    todosOnus.some((ind) =>
      REGEX_ONUS_MULT_UNIDADES.test(
        normalizarNomeComparacao(`${ind.tipo || ''} ${ind.categoria || ''} ${ind.descricao || ''} ${ind.textoAtoCompleto || ''}`),
      ),
    )
  ) {
    return true;
  }

  // Sinal 3: último ato elevado ou confirmação expressa no Exame IA (Seções C/E/F)
  if ((mat.ultimoAtoSequencia ?? 0) >= 50) {
    return true;
  }

  const exameSecoesCef = (dossie.exameMaisRecente?.perguntas || []).filter((p) => {
    const t = normalizarNomeComparacao(p.perguntaTitulo || p.perguntaTexto);
    return (
      t.includes('SECAO C') ||
      t.includes('SECAO E') ||
      t.includes('SECAO F') ||
      t.includes('ALIENANTE') ||
      t.includes('IMOVEL') ||
      t.includes('ONUS')
    );
  });
  const exameCefCorpus = exameSecoesCef
    .map((p) => p.respostaIa || '')
    .join(' ');
  const exameCefNorm = normalizarNomeComparacao(exameCefCorpus);
  const mencionaEstaMat =
    dossie.matriculas.length === 1 ||
    (matChave.length > 0 &&
      exameCefCorpus.replace(/\D+/g, ' ').includes(matChave));
  if (mencionaEstaMat && REGEX_EXAME_INCORPORACAO_MAE.test(exameCefNorm)) {
    return true;
  }

  return false;
}

const REGEX_EXAME_SECAO_C_TITULO = /(SECAO C|ALIENANTE|CONTINUIDADE)/;
const REGEX_EXAME_PROPRIEDADE_POS =
  /(PROPRIETARI|TITULAR DO DOMINIO|ENCADEAMENTO.*PERFEITO|FIGURA COMO PROPRIET|CONSTA COMO PROPRIET|ESTA EM NOME D)/;
const REGEX_EXAME_PROPRIEDADE_NEG =
  /(NAO LOCALIZADO|NAO CONSTA COMO PROPRIET|QUEBRA DE CONTINUIDADE|REPROVAD)/;

function contextoRotulaNaoAlienante(textoNorm: string, matchIdx: number): boolean {
  if (matchIdx <= 0) return false;
  const janela = textoNorm.slice(Math.max(0, matchIdx - 70), matchIdx);
  const idxNaoAlienante = Math.max(
    janela.lastIndexOf('CONSTRUTORA'),
    janela.lastIndexOf('FIADORA'),
    janela.lastIndexOf('PROCURADOR'),
    janela.lastIndexOf('REPRESENTAD'),
    janela.lastIndexOf('REPRESENTANTE'),
    janela.lastIndexOf('INTERVENIENTE'),
  );
  if (idxNaoAlienante < 0) return false;
  const apos = janela.slice(idxNaoAlienante);
  return !/(ALIENANTE|PROPRIETARI|VENDEDOR|INCORPORADOR)/.test(apos);
}

function confirmarAlienanteNoExameSecaoCVerde(
  tr: Pick<ParteParticipanteDTO, 'nome' | 'documentos' | 'documentoTipo' | 'documentoNumero'>,
  dossie: QualificacaoDossieDTO,
): boolean {
  const perguntasC = (dossie.exameMaisRecente?.perguntas || []).filter((p) => {
    if (normalizarCorExameIa(p.cor) !== 'VERDE') return false;
    const t = normalizarNomeComparacao(p.perguntaTitulo || p.perguntaTexto);
    return REGEX_EXAME_SECAO_C_TITULO.test(t);
  });
  if (perguntasC.length === 0) return false;

  const docsTr = coletarDocumentosParte(tr)
    .filter((d) => d.tipo === 'CPF' || d.tipo === 'CNPJ')
    .map((d) => normalizarDocumentoDigitos(d.digitos))
    .filter(Boolean);
  const nomeTrSemPrep = normalizarNomeSemPreposicoes(tr.nome);
  const temNomeMinimo = nomeTrSemPrep.split(' ').filter(Boolean).length >= 2;

  for (const p of perguntasC) {
    const segmentos = (p.respostaIa || '').split('|');
    for (const segRaw of segmentos) {
      const respRaw = segRaw.trim();
      if (!respRaw) continue;
      const respNorm = normalizarNomeComparacao(respRaw);
      if (!REGEX_EXAME_PROPRIEDADE_POS.test(respNorm)) continue;
      if (REGEX_EXAME_PROPRIEDADE_NEG.test(respNorm)) continue;

      // 1) Verifica match exato de CPF/CNPJ na resposta da Seção C (ignorando se rotulado como construtora/fiadora/procurador)
      if (docsTr.length > 0) {
        const regexDoc = /\d[\d./-]{9,17}\d/g;
        let matchDoc: RegExpExecArray | null;
        while ((matchDoc = regexDoc.exec(respRaw)) !== null) {
          const dig = matchDoc[0].replace(/\D+/g, '');
          if ((dig.length === 11 || dig.length === 14) && docsTr.includes(dig)) {
            const prefixoNorm = normalizarNomeComparacao(
              respRaw.slice(Math.max(0, matchDoc.index - 80), matchDoc.index),
            );
            if (!contextoRotulaNaoAlienante(prefixoNorm, prefixoNorm.length)) {
              return true;
            }
          }
        }
      }

      // 2) Verifica match exato da razão social / nome completo (sem preposições), ignorando contexto de não alienante
      if (temNomeMinimo) {
        const respSemPrep = normalizarNomeSemPreposicoes(respRaw);
        let searchFrom = 0;
        while (searchFrom < respSemPrep.length) {
          const idx = respSemPrep.indexOf(nomeTrSemPrep, searchFrom);
          if (idx < 0) break;
          if (!contextoRotulaNaoAlienante(respSemPrep, idx)) {
            return true;
          }
          searchFrom = idx + nomeTrSemPrep.length;
        }
      }
    }
  }

  return false;
}

function temExameSecaoCVerdeGlobal(dossie: QualificacaoDossieDTO): boolean {
  return (dossie.exameMaisRecente?.perguntas || []).some((p) => {
    if (normalizarCorExameIa(p.cor) !== 'VERDE') return false;
    const t = normalizarNomeComparacao(p.perguntaTitulo || p.perguntaTexto);
    if (!REGEX_EXAME_SECAO_C_TITULO.test(t)) return false;
    return (p.respostaIa || '').split('|').some((seg) => {
      const respNorm = normalizarNomeComparacao(seg);
      return (
        REGEX_EXAME_PROPRIEDADE_POS.test(respNorm) &&
        !REGEX_EXAME_PROPRIEDADE_NEG.test(respNorm)
      );
    });
  });
}

export type TipoDocumentoPessoaClassificado = 'CPF' | 'CNPJ' | 'RG' | 'OUTRO';

export function classificarTipoDocumentoPessoa(
  tipo: string | null | undefined,
  numero: string | null | undefined,
): TipoDocumentoPessoaClassificado {
  const t = normalizarNomeComparacao(tipo);
  if (t.includes('CNPJ')) return 'CNPJ';
  if (t.includes('CPF')) return 'CPF';
  if (t === 'RG' || t.startsWith('RG ')) return 'RG';
  if (t.includes('CNH') || t.includes('OAB') || t.includes('RNE')) return 'OUTRO';

  const digits = String(numero || '').replace(/\D+/g, '');
  if (digits.length === 14) return 'CNPJ';
  if (digits.length === 11) return 'CPF';
  if (digits.length >= 7 && digits.length <= 10) return 'RG';
  return 'OUTRO';
}

export function normalizarRgComparacao(raw: string | null | undefined): string {
  const clean = String(raw || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '')
    .replace(/^0+/, '');
  if (clean.length < 6 || clean.length > 12) return '';
  return clean;
}

/**
 * Compara dois RGs tolerando omissão do dígito verificador final (ex.: 23635770 vs 236357700).
 */
export function rgsCoincidem(
  rgA: string | null | undefined,
  rgB: string | null | undefined,
): boolean {
  const a = normalizarRgComparacao(rgA);
  const b = normalizarRgComparacao(rgB);
  if (!a || !b) return false;
  if (a === b) return true;
  if (Math.abs(a.length - b.length) === 1) {
    const [shorter, longer] = a.length < b.length ? [a, b] : [b, a];
    if (shorter.length >= 7 && longer.startsWith(shorter)) {
      return true;
    }
  }
  return false;
}

export interface TitularMatriculaCandidato {
  matricula: string;
  nome?: string | null;
  documento?: string | null;
  tipoDocumento?: string | null;
  documentos?: Array<{ tipo: string | null; numero: string }>;
  percentual?: string | null;
}

export type TipoMatchTitularidade =
  | 'CPF_CNPJ_EXATO'
  | 'CPF_CNPJ_NOME_DIVERGENTE'
  | 'NOME_EXATO_OU_PREPOSICAO'
  | 'RG_COMPAGINADO'
  | 'NOME_SUBCONJUNTO_SOBRENOME';

export interface ResultadoMatchTitularidade<T extends TitularMatriculaCandidato> {
  titular: T;
  tipoMatch: TipoMatchTitularidade;
  cpfCnpjDivergente: boolean;
}

function coletarDocumentosParte(tr: Pick<ParteParticipanteDTO, 'documentos' | 'documentoTipo' | 'documentoNumero'>): Array<{
  tipo: TipoDocumentoPessoaClassificado;
  numero: string;
  digitos: string;
}> {
  const rawList: Array<{ tipo: string | null; numero: string }> = [];
  if (Array.isArray(tr.documentos)) {
    for (const d of tr.documentos) {
      if (d?.numero) rawList.push({ tipo: d.tipo ?? null, numero: d.numero });
    }
  }
  if (tr.documentoNumero) {
    rawList.push({ tipo: tr.documentoTipo ?? null, numero: tr.documentoNumero });
  }
  const out: Array<{ tipo: TipoDocumentoPessoaClassificado; numero: string; digitos: string }> = [];
  const seen = new Set<string>();
  for (const item of rawList) {
    const tipo = classificarTipoDocumentoPessoa(item.tipo, item.numero);
    const digitos = String(item.numero).replace(/\D+/g, '');
    const key = `${tipo}:${digitos || item.numero.toUpperCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ tipo, numero: item.numero, digitos });
  }
  return out;
}

function coletarDocumentosTitular(
  titular: Pick<TitularMatriculaCandidato, 'documentos' | 'tipoDocumento' | 'documento'>,
): Array<{
  tipo: TipoDocumentoPessoaClassificado;
  numero: string;
  digitos: string;
}> {
  const rawList: Array<{ tipo: string | null; numero: string }> = [];
  if (Array.isArray(titular.documentos)) {
    for (const d of titular.documentos) {
      if (d?.numero) rawList.push({ tipo: d.tipo ?? null, numero: d.numero });
    }
  }
  if (titular.documento) {
    rawList.push({ tipo: titular.tipoDocumento ?? null, numero: titular.documento });
  }
  const out: Array<{ tipo: TipoDocumentoPessoaClassificado; numero: string; digitos: string }> = [];
  const seen = new Set<string>();
  for (const item of rawList) {
    const tipo = classificarTipoDocumentoPessoa(item.tipo, item.numero);
    const digitos = String(item.numero).replace(/\D+/g, '');
    const key = `${tipo}:${digitos || item.numero.toUpperCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ tipo, numero: item.numero, digitos });
  }
  return out;
}

function temConflitoCpfCnpj(
  docsTr: ReturnType<typeof coletarDocumentosParte>,
  titular: TitularMatriculaCandidato,
): boolean {
  const docsTit = coletarDocumentosTitular(titular);
  for (const tipoChecar of ['CPF', 'CNPJ'] as const) {
    const titDocsTipo = docsTit.filter(
      (d) => d.tipo === tipoChecar && Boolean(normalizarDocumentoDigitos(d.digitos)),
    );
    const trDocsTipo = docsTr.filter(
      (d) => d.tipo === tipoChecar && Boolean(normalizarDocumentoDigitos(d.digitos)),
    );
    if (titDocsTipo.length === 0 || trDocsTipo.length === 0) continue;
    const algumBate = trDocsTipo.some((trD) =>
      titDocsTipo.some(
        (titD) =>
          normalizarDocumentoDigitos(trD.digitos) ===
          normalizarDocumentoDigitos(titD.digitos),
      ),
    );
    if (!algumBate) return true;
  }
  return false;
}

/**
 * Cruza um transmitente do título com os titulares da matrícula LV2 respeitando:
 *  1. CPF/CNPJ exato (mesmo tipo documental — nunca compara CPF contra RG);
 *  2. Nome normalizado sem preposições brasileiras (DA/DE/DO/DAS/DOS/E);
 *  3. RG coincidente (tolerando DV final omitido no OCR/título);
 *  4. Subconjunto de sobrenomes (alteração de estado civil / nome do meio omitido).
 */
export function corresponderTransmitenteComTitular<T extends TitularMatriculaCandidato>(
  tr: Pick<ParteParticipanteDTO, 'nome' | 'documentos' | 'documentoTipo' | 'documentoNumero'>,
  titulares: readonly T[],
): ResultadoMatchTitularidade<T> | null {
  if (titulares.length === 0) return null;
  const docsTr = coletarDocumentosParte(tr);
  const nomeTrSemPrep = normalizarNomeSemPreposicoes(tr.nome);
  const tokensTr = nomeTrSemPrep ? nomeTrSemPrep.split(' ').filter(Boolean) : [];

  // 1) Match exato de CPF ou CNPJ (mesmo tipo documental, incluindo documentos[] enriquecidos)
  for (const docTr of docsTr) {
    if (docTr.tipo !== 'CPF' && docTr.tipo !== 'CNPJ') continue;
    const digTr = normalizarDocumentoDigitos(docTr.digitos);
    if (!digTr) continue;
    const found = titulares.find((t) =>
      coletarDocumentosTitular(t).some(
        (dt) => dt.tipo === docTr.tipo && normalizarDocumentoDigitos(dt.digitos) === digTr,
      ),
    );
    if (found) {
      const nomeTitSemPrep = normalizarNomeSemPreposicoes(found.nome);
      const nomeCoincide = !nomeTrSemPrep || !nomeTitSemPrep || nomeTrSemPrep === nomeTitSemPrep;
      return {
        titular: found,
        tipoMatch: nomeCoincide ? 'CPF_CNPJ_EXATO' : 'CPF_CNPJ_NOME_DIVERGENTE',
        cpfCnpjDivergente: false,
      };
    }
  }

  // 2) Match exato de nome (ignorando preposições DA/DE/DO/DAS/DOS/E)
  if (nomeTrSemPrep) {
    const foundByName = titulares.find(
      (t) => normalizarNomeSemPreposicoes(t.nome) === nomeTrSemPrep,
    );
    if (foundByName) {
      const divergente = temConflitoCpfCnpj(docsTr, foundByName);
      return {
        titular: foundByName,
        tipoMatch: 'NOME_EXATO_OU_PREPOSICAO',
        cpfCnpjDivergente: divergente,
      };
    }
  }

  // 3) Match por RG (tolerando DV final omitido no OCR/título, incluindo documentos[] enriquecidos)
  const rgsTr = docsTr.filter((d) => d.tipo === 'RG');
  if (rgsTr.length > 0) {
    for (const t of titulares) {
      const rgsTit = coletarDocumentosTitular(t).filter((dt) => dt.tipo === 'RG');
      if (rgsTit.length === 0) continue;
      const rgBate = rgsTr.some((d) => rgsTit.some((rt) => rgsCoincidem(d.numero, rt.numero)));
      if (!rgBate) continue;

      const nomeTitSemPrep = normalizarNomeSemPreposicoes(t.nome);
      const tokensTit = nomeTitSemPrep ? nomeTitSemPrep.split(' ').filter(Boolean) : [];
      const mesmoPrimeiroNome =
        tokensTr.length > 0 && tokensTit.length > 0 && tokensTr[0] === tokensTit[0];
      const setTit = new Set(tokensTit);
      const tokensEmComum = tokensTr.filter((tk) => setTit.has(tk)).length;
      const rgExato = rgsTr.some((d) =>
        rgsTit.some((rt) => {
          const a = normalizarRgComparacao(d.numero);
          const b = normalizarRgComparacao(rt.numero);
          return a.length >= 7 && a === b;
        }),
      );

      if (mesmoPrimeiroNome || tokensEmComum >= 2 || rgExato) {
        const divergente = temConflitoCpfCnpj(docsTr, t);
        return {
          titular: t,
          tipoMatch:
            nomeTrSemPrep && nomeTitSemPrep && nomeTrSemPrep === nomeTitSemPrep
              ? 'NOME_EXATO_OU_PREPOSICAO'
              : 'RG_COMPAGINADO',
          cpfCnpjDivergente: divergente,
        };
      }
    }
  }

  // 4) Match por subconjunto de sobrenomes (casada/solteira ou nome do meio omitido)
  if (tokensTr.length >= 2) {
    for (const t of titulares) {
      const nomeTitSemPrep = normalizarNomeSemPreposicoes(t.nome);
      const tokensTit = nomeTitSemPrep ? nomeTitSemPrep.split(' ').filter(Boolean) : [];
      if (tokensTit.length < 2) continue;
      if (tokensTr[0] !== tokensTit[0]) continue;
      if (temConflitoCpfCnpj(docsTr, t)) continue;

      const [shorter, longer] =
        tokensTr.length <= tokensTit.length ? [tokensTr, tokensTit] : [tokensTit, tokensTr];
      const longerSet = new Set(longer);
      const todosContidos = shorter.every((tk) => longerSet.has(tk));
      if (todosContidos && shorter.length >= 2) {
        return {
          titular: t,
          tipoMatch: 'NOME_SUBCONJUNTO_SOBRENOME',
          cpfCnpjDivergente: false,
        };
      }
    }
  }

  return null;
}

export function normalizarSqlDigitos(raw: string | null | undefined): string {
  const digits = String(raw || '').replace(/\D+/g, '');
  if (!digits) return '';
  return digits.replace(/^0+/, '') || '0';
}

function normalizarMatriculaChave(raw: string | null | undefined): string {
  const digits = String(raw || '').replace(/\D+/g, '');
  if (!digits) return '';
  return digits.replace(/^0+/, '') || '0';
}

/**
 * Validação matemática oficial de CPF (Receita Federal — DV1 e DV2).
 */
export function validarCpfMatematico(raw: string | null | undefined): boolean {
  const digits = String(raw || '').replace(/\D+/g, '');
  if (digits.length !== 11) return false;
  if (/^(\d)\1{10}$/.test(digits)) return false;

  let sum1 = 0;
  for (let i = 0; i < 9; i += 1) {
    sum1 += Number(digits[i]) * (10 - i);
  }
  let dv1 = (sum1 * 10) % 11;
  if (dv1 === 10) dv1 = 0;
  if (dv1 !== Number(digits[9])) return false;

  let sum2 = 0;
  for (let i = 0; i < 10; i += 1) {
    sum2 += Number(digits[i]) * (11 - i);
  }
  let dv2 = (sum2 * 10) % 11;
  if (dv2 === 10) dv2 = 0;
  return dv2 === Number(digits[10]);
}

/**
 * Validação matemática oficial de CNPJ (Receita Federal — DV1 e DV2).
 */
export function validarCnpjMatematico(raw: string | null | undefined): boolean {
  const digits = String(raw || '').replace(/\D+/g, '');
  if (digits.length !== 14) return false;
  if (/^(\d)\1{13}$/.test(digits)) return false;

  const w1 = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  let sum1 = 0;
  for (let i = 0; i < 12; i += 1) {
    sum1 += Number(digits[i]) * w1[i];
  }
  const rem1 = sum1 % 11;
  const dv1 = rem1 < 2 ? 0 : 11 - rem1;
  if (dv1 !== Number(digits[12])) return false;

  const w2 = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  let sum2 = 0;
  for (let i = 0; i < 13; i += 1) {
    sum2 += Number(digits[i]) * w2[i];
  }
  const rem2 = sum2 % 11;
  const dv2 = rem2 < 2 ? 0 : 11 - rem2;
  return dv2 === Number(digits[13]);
}

/**
 * Converte strings como "100%", "50,00%", "33.33%", "1/2", "1/4" em número (0, 100].
 */
export function parsePercentualNumerico(raw: string | null | undefined): number | null {
  const s = String(raw || '').trim();
  if (!s) return null;

  const fracMatch = s.match(/(\d+(?:[.,]\d+)?)\s*\/\s*(\d+(?:[.,]\d+)?)/);
  if (fracMatch) {
    const num = Number(fracMatch[1].replace(',', '.'));
    const den = Number(fracMatch[2].replace(',', '.'));
    if (Number.isFinite(num) && Number.isFinite(den) && den > 0 && num > 0) {
      const pct = (num / den) * 100;
      if (pct > 0 && pct <= 100.5) return Number(pct.toFixed(4));
    }
    return null;
  }

  const cleaned = s.replace(/%/g, '').replace(/\s+/g, '');
  if (!cleaned) return null;
  let numStr = cleaned;
  if (cleaned.includes(',') && cleaned.includes('.')) {
    numStr = cleaned.replace(/\./g, '').replace(',', '.');
  } else if (cleaned.includes(',')) {
    numStr = cleaned.replace(',', '.');
  }
  const n = Number(numStr);
  if (!Number.isFinite(n) || n <= 0 || n > 1000) return null;
  return Number(n.toFixed(4));
}

/**
 * Converte valores monetários BR/EN ("R$ 850.000,00", "850000.00", "850.000,00") em float > 0.
 */
export function parseValorMonetarioBr(raw: string | null | undefined): number | null {
  const s = String(raw || '')
    .replace(/R\$/gi, '')
    .replace(/\s+/g, '')
    .trim();
  if (!s) return null;

  let normalized = s;
  if (s.includes(',') && s.includes('.')) {
    const lastComma = s.lastIndexOf(',');
    const lastDot = s.lastIndexOf('.');
    if (lastComma > lastDot) {
      normalized = s.replace(/\./g, '').replace(',', '.');
    } else {
      normalized = s.replace(/,/g, '');
    }
  } else if (s.includes(',')) {
    const parts = s.split(',');
    if (parts.length === 2 && parts[1].length <= 2) {
      normalized = `${parts[0]}.${parts[1]}`;
    } else {
      normalized = s.replace(/,/g, '');
    }
  } else if (s.includes('.')) {
    const parts = s.split('.');
    if (parts.length > 2 || (parts.length === 2 && parts[1].length === 3)) {
      normalized = s.replace(/\./g, '');
    }
  }

  const num = Number(normalized);
  if (!Number.isFinite(num) || num <= 0) return null;
  return Number(num.toFixed(2));
}

function normalizeDedupKey(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .slice(0, 90);
}

function tokenizePalavrasChave(text: string): Set<string> {
  const normalized = text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ');
  return new Set(
    normalized
      .split(' ')
      .filter((t) => t.length >= 4),
  );
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function formatarBaseLegalPadrao(fator: FatorExigenciaNota): string {
  switch (fator) {
    case 'DISPONIBILIDADE':
      return 'LRP arts. 186, 191 e 237; Prov. CNJ 149/2023';
    case 'CONTINUIDADE':
      return 'LRP arts. 195 e 237';
    case 'ESPECIALIDADE':
      return 'LRP arts. 176 e 225';
    case 'QUALIFICACAO_REPRESENTACAO':
      return 'LRP art. 176 § 1º; CC art. 1.647';
    case 'FISCAL_TRIBUTARIO':
      return 'LRP art. 289; Lei SP 11.331/2002';
    default:
      return 'NSCGJ-SP Cap. XX; LRP art. 198';
  }
}

function buildModelosCatalog(
  modelos?: readonly ModeloNotaDevolutivaDTO[],
): ModeloBibliotecaCandidato[] {
  if (modelos && modelos.length > 0) {
    return modelos
      .filter((m) => m.ativo !== false && m.vigenciaEfetiva !== 'ARQUIVADO')
      .map((m) => ({
        codigo: m.codigo,
        fator: m.fator,
        titulo: m.titulo,
        descricao: m.descricao,
        baseLegal: m.baseLegal,
        conferirVigencia: m.conferirVigencia,
        vigenciaEfetiva: m.vigenciaEfetiva,
      }));
  }
  return MODELOS_NOTA_SEED_7RI.map((s) => ({
    codigo: s.codigo,
    fator: s.fator,
    titulo: s.titulo,
    descricao: s.descricao,
    baseLegal: s.baseLegal,
    conferirVigencia: s.conferirVigencia,
    vigenciaEfetiva: 'VIGENTE',
  }));
}

/**
 * Vincula uma divergência ou achado à cláusula ativa correspondente da Biblioteca do 7º RI.
 */
export function vincularModeloBiblioteca7Ri(params: {
  fator: FatorExigenciaNota;
  titulo: string;
  detalhe: string;
  codigoPreferido?: string | null;
  modelos?: readonly ModeloNotaDevolutivaDTO[];
}): ModeloBibliotecaCandidato | null {
  const catalog = buildModelosCatalog(params.modelos);
  if (catalog.length === 0) return null;

  if (params.codigoPreferido) {
    const exact = catalog.find(
      (m) => m.codigo.toUpperCase() === params.codigoPreferido?.toUpperCase(),
    );
    if (exact) return exact;
  }

  const sameFactor = catalog.filter((m) => m.fator === params.fator);
  if (sameFactor.length === 0) return null;

  const queryTokens = tokenizePalavrasChave(`${params.titulo} ${params.detalhe}`);
  if (queryTokens.size === 0) return null;

  let best: ModeloBibliotecaCandidato | null = null;
  let bestScore = 0;

  for (const mod of sameFactor) {
    const modTokens = tokenizePalavrasChave(`${mod.titulo} ${mod.descricao}`);
    let score = 0;
    for (const tk of queryTokens) {
      if (modTokens.has(tk)) score += 1;
    }
    if (score > bestScore) {
      bestScore = score;
      best = mod;
    }
  }

  return bestScore >= 2 ? best : sameFactor.length === 1 ? sameFactor[0] : null;
}

const TIPOS_PENDENCIA_OPERACIONAL_ROBO = new Set([
  'CONFERIR_CONTRADITORIO',
  'CONFERIR_PAPEL_CONTRADITORIO',
  'PESSOA_SO_CITADA',
  'ERRO_PROCESSAMENTO',
  'ATOS_PENDENTE',
  'EXAME_PENDENTE',
  'DOCUMENTO_NOVO_PROTOCOLO',
  'VERSAO_TITULO_AMBIGUA',
  'ENVIO_CONTRADITORIO',
  'MATRICULA_BARRADA',
]);

export type ClassificacaoOnusAtivo =
  | 'IMPEDITIVO_JUDICIAL'
  | 'GRAVAME_REAL_CONFERENCIA'
  | 'ONUS_NAO_IMPEDITIVO';

export function classificarOnusAtivoMatricula(ind: {
  tipo?: string | null;
  categoria?: string | null;
  descricao?: string | null;
}): {
  classificacao: ClassificacaoOnusAtivo;
  severidade: 'CRITICO' | 'ATENCAO';
  incluirNaNota: boolean;
  codigoModelo7Ri: string | null;
  tituloPrefixo: string;
} {
  const texto = normalizarNomeComparacao(
    `${ind.tipo || ''} ${ind.categoria || ''} ${ind.descricao || ''}`,
  );

  // Indisponibilidades, penhoras, arrestos, bloqueios judiciais e cláusulas de inalienabilidade SEMPRE bloqueiam
  if (
    /(INDISPONIB|BLOQUEIO|PENHORA|ARRESTO|SEQUESTRO|INALIENAB|IMPENHORAB|CAUTELAR|ORDEM JUDICIAL|\bCNIB\b|CONSTRIJUD)/.test(
      texto,
    )
  ) {
    return {
      classificacao: 'IMPEDITIVO_JUDICIAL',
      severidade: 'CRITICO',
      incluirNaNota: true,
      codigoModelo7Ri: 'DISP-002',
      tituloPrefixo: 'Ônus/Indisponibilidade ativa',
    };
  }

  // Servidão administrativa (ex.: SABESP), convenção, tombamento e reserva legal acompanham o imóvel
  if (/(SERVIDAO|CONVENCAO|TOMBAMENTO|RESERVA LEGAL)/.test(texto)) {
    return {
      classificacao: 'ONUS_NAO_IMPEDITIVO',
      severidade: 'ATENCAO',
      incluirNaNota: false,
      codigoModelo7Ri: null,
      tituloPrefixo: 'Ônus não impeditivo',
    };
  }

  // Gravames reais (hipoteca, alienação fiduciária, usufruto etc.) exigem conferência de anuência/quitação
  if (
    /(HIPOTECA|ALIENACAO FIDUCIARIA|USUFRUTO|\bPENHOR\b|ANTICRESE|CLAUSULA RESOLUTIVA)/.test(
      texto,
    )
  ) {
    return {
      classificacao: 'GRAVAME_REAL_CONFERENCIA',
      severidade: 'ATENCAO',
      incluirNaNota: false,
      codigoModelo7Ri: 'DISP-002',
      tituloPrefixo: 'Gravame real ativo',
    };
  }

  // Tipo não reconhecido: postura conservadora de segurança registral
  return {
    classificacao: 'IMPEDITIVO_JUDICIAL',
    severidade: 'CRITICO',
    incluirNaNota: true,
    codigoModelo7Ri: 'DISP-002',
    tituloPrefixo: 'Ônus/Indisponibilidade ativa',
  };
}

const REGEX_SECAO_F_TITULO = /(SECAO F|ONUS E GRAVAMES|\bONUS\b|\bGRAVAMES\b)/;
const REGEX_SECAO_F_GRAVAME_CONTRATUAL_QUITACAO =
  /(ALIENACAO FIDUCIARIA|PROPRIEDADE FIDUCIARIA|CREDOR FIDUCIARIO|INTERVENIENTE QUITANTE|HIPOTECA CONVENCIONAL|HIPOTECA ESPECIAL|CANCELAMENTO.*R\.?\s*0?\d|TERMO DE QUITACAO|ARTS\.?\s*250)/;
const REGEX_SECAO_F_IMPEDITIVO_JUDICIAL =
  /(INDISPONIBILIDADE|\bCNIB\b|CONSTRIJUD|PENHORA|ARRESTO|SEQUESTRO|BLOQUEIO JUDICIAL|ORDEM JUDICIAL|INALIENABILIDADE|IMPENHORABILIDADE|HIPOTECA CEDULAR|HIPOTECA DO SFH|CONSOLIDACAO DA PROPRIEDADE|INTIMACAO.*CONSOLIDACAO|LEILAO|PROMESSA DE COMPRA E VENDA REGISTRADA)/;
const REGEX_SECAO_F_NEGACAO_PREVIA =
  /(NAO LOCALIZAD|NAO HA\b|NAO FORAM LOCALIZAD|NAO CONSTA|NAO SE ENQUADRA|INEXIST|LIVRE DE|SEM AVERBACAO DE|CANCELAD[AO]S?\b)/;

/**
 * Verifica de forma estritamente conservadora se uma pergunta vermelha da Seção F
 * (Ônus e Gravames) trata apenas de gravame real contratual/quitação (ex.: AF com
 * interveniente quitante ou hipoteca em cancelamento), sem nenhum ônus judicial
 * impeditivo afirmado em qualquer oração da resposta.
 */
export function ehExameSecaoFApenasGravameRealQuitacao(params: {
  titulo: string;
  respostaIa: string | null | undefined;
  totalIndisponibilidadesImpeditivas: number;
}): boolean {
  if (params.totalIndisponibilidadesImpeditivas > 0) {
    return false;
  }

  const tituloNorm = normalizarNomeComparacao(params.titulo);
  if (!REGEX_SECAO_F_TITULO.test(tituloNorm)) {
    return false;
  }

  const respostaRaw = String(params.respostaIa || '').trim();
  if (!respostaRaw) {
    return false;
  }

  const respNorm = normalizarNomeComparacao(respostaRaw);
  if (!REGEX_SECAO_F_GRAVAME_CONTRATUAL_QUITACAO.test(respNorm)) {
    return false;
  }

  const frases = respostaRaw
    .split(/[|\n;]+|(?<=[.!?])\s+(?=[A-ZÁÀÂÃÉÊÍÓÔÕÚÇ])/g)
    .map((f) => f.trim())
    .filter(Boolean);

  for (const frase of frases) {
    const fraseNorm = normalizarNomeComparacao(frase);
    if (!fraseNorm) continue;
    const clausulas = fraseNorm
      .split(/,?\s+\b(?:MAS|POREM|CONTUDO|ENTRETANTO|TODAVIA|EXCETO|SALVO|RESSALVADO)\b\s*/g)
      .map((c) => c.trim())
      .filter(Boolean);

    for (const clausula of clausulas) {
      const impMatch = REGEX_SECAO_F_IMPEDITIVO_JUDICIAL.exec(clausula);
      if (!impMatch) continue;
      const negMatch = REGEX_SECAO_F_NEGACAO_PREVIA.exec(clausula);
      if (!negMatch || negMatch.index >= impMatch.index) {
        return false;
      }
    }
  }

  return true;
}

function ehMinutaNaoRegistradaWebri(
  mw: Pick<
    NonNullable<QualificacaoContraditorioWebriDTO['matriculas']>[number],
    'ultimaDataAtoWebri' | 'ultimaDataDigitacaoWebri'
  >,
): boolean {
  return !mw.ultimaDataAtoWebri && Boolean(mw.ultimaDataDigitacaoWebri);
}

function formatarDataCurtaBr(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const m = String(raw).trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  return `${m[3]}/${m[2]}/${m[1]}`;
}

const REGEX_SECAO_A_TITULO = /(SECAO A|TRIAGEM E ANALISE PREVIA)/;
const REGEX_SECAO_A_DILIGENCIA_INTERNA =
  /(INDICADOR PESSOAL|CNIB\.CONSULTADA\s*=\s*FALSE|CNIB NAO FOI CONSULTADA|DILIGENCIA.*INTERNAMENTE|LIVRO N.*1.*PROTOCOLO|PRAZOPROTOCOLO|CONSULTADA\s*=\s*FALSE)/;
const REGEX_SECAO_A_DEFEITO_REAL =
  /(FORA DA CIRCUNSCRICAO|INCOMPETENCIA TERRITORIAL|ORIGEM REGISTRARIA NAO VERIFICAVEL|INDISPONIBILIDADE LOCALIZADA|CONSTA INDISPONIBILIDADE|MATRICULA ENCERRADA|MATRICULA BLOQUEADA)/;

/**
 * Detecta se uma pergunta AMARELA da Seção A trata exclusivamente de diligências
 * internas da serventia (ex.: CNIB/Indicador Pessoal/Livro 1 ainda não anexados),
 * sem qualquer defeito impeditivo real (ex.: competência ou indisponibilidade localizada).
 */
export function ehExameSecaoAApenasDiligenciaInterna(params: {
  titulo: string;
  respostaIa: string | null | undefined;
}): boolean {
  const tituloNorm = normalizarNomeComparacao(params.titulo);
  if (!REGEX_SECAO_A_TITULO.test(tituloNorm)) {
    return false;
  }
  const respNorm = normalizarNomeComparacao(params.respostaIa);
  if (!respNorm) return false;
  if (REGEX_SECAO_A_DEFEITO_REAL.test(respNorm)) {
    return false;
  }
  return REGEX_SECAO_A_DILIGENCIA_INTERNA.test(respNorm);
}

const REGEX_CUSTAS_TITULO =
  /(CALCULO DE CUSTAS|LEVANTAMENTO PARA CALCULO|CUSTAS E EMOLUMENTOS|EMOLUMENTOS INTERNOS)/;
const REGEX_CUSTAS_GRAVE =
  /(NAO RECOLHID|INCOMPLETO.*IMPOSTO|FRAUDE|IRREGULARIDADE GRAVE)/;

/**
 * Motor v9 (Ajuste 3): itens operacionais de levantamento/cálculo de custas não
 * devem gerar exigência de Nota Devolutiva nem impedir `APTO_PARA_REVISAO`.
 */
export function ehExameItemOperacionalCustas(params: {
  titulo: string;
  respostaIa: string | null | undefined;
}): boolean {
  const tituloNorm = normalizarNomeComparacao(params.titulo);
  if (!REGEX_CUSTAS_TITULO.test(tituloNorm)) return false;
  const respNorm = normalizarNomeComparacao(params.respostaIa);
  if (REGEX_CUSTAS_GRAVE.test(respNorm)) return false;
  return true;
}

const REGEX_NATUREZA_CANCELAMENTO =
  /(CANCELAMENTO|BAIXA DE HIPOTECA|BAIXA DE ALIENACAO|QUITACAO)/;
const REGEX_DEFEITO_MATERIAL_OBJETIVO =
  /(DIVERGENCIA|AUSENCIA DE|FALTA DE|NAO CONSTA ASSINATURA|FIRMA NAO RECONHECIDA|SEM PODERES|INDISPONIBILIDADE|PENHORA|BLOQUEIO|QUEBRA DE CONTINUIDADE|NAO E TITULAR|MATRICULA ENCERRADA)/;

/**
 * Motor v9 (Ajuste 3): alertas amarelos meramente operacionais/informativos
 * (incluindo Cancelamentos sem defeito material objetivo) permanecem visíveis
 * em amarelo no Exame IA, sem virar exigência automática de Nota Devolutiva.
 */
export function ehExameAmareloApenasConferenciaInformativa(params: {
  titulo: string;
  respostaIa: string | null | undefined;
  naturezaDescricao?: string | null;
}): boolean {
  if (ehExameItemOperacionalCustas(params)) return true;
  if (ehExameSecaoAApenasDiligenciaInterna(params)) return true;
  const natNorm = normalizarNomeComparacao(params.naturezaDescricao);
  if (!REGEX_NATUREZA_CANCELAMENTO.test(natNorm)) return false;
  const respNorm = normalizarNomeComparacao(params.respostaIa);
  return !REGEX_DEFEITO_MATERIAL_OBJETIVO.test(respNorm);
}

const REGEX_SECAO_H_TITULO = /(SECAO H|TRIBUTO|ITBI)/;
const REGEX_SECAO_H_DECLARADO_NO_TITULO =
  /(DECLARA.*RECOLH|DECLARA.*QUITAC|DECLARA.*APRESENT|DECLARA.*ISENC|CONST[AO]U? NO TITULO|CONSTA NO CONTRATO|CONSTA NA ESCRITURA|MENCIONA.*ITBI|COMPROVANTE.*MENCIONADO|GUIA.*MENCIONAD|ITBI.*QUITAD|RECOLHIDO.*ITBI|ISENTO DE ITBI|NAO INCIDENCIA)/;
const REGEX_SECAO_H_GUIA_NAO_LOCALIZADA_OCR =
  /(NAO LOCALIZAD|NAO FOI LOCALIZAD|NAO ANEXAD|NAO FOI JUNTAD|SEM GUIA ANEX|AUSENCIA DA GUIA|NAO CONSTA NOS ANEXOS|CONFERIR GUIA|ANEXAR GUIA)/;
const REGEX_SECAO_H_DEFICIENCIA_FISCAL_REAL =
  /(NAO FOI RECOLHIDO|FALTA DE PAGAMENTO|VALOR INFERIOR|RECOLHIMENTO A MENOR|DIFERENCA DE ITBI|GUIA VENCIDA|DEBITO FISCAL)/;

/**
 * Motor v9 (Ajuste 4): na Seção H (Tributos/ITBI), quando o próprio título declara
 * apresentação/quitação/isenção do ITBI e apenas a guia não foi localizada pelo OCR
 * nos anexos, rebaixa de CRITICO/exigência para ATENCAO/conferência interna.
 */
export function ehExameSecaoHItbiDeclaradoNoTitulo(params: {
  titulo: string;
  respostaIa: string | null | undefined;
}): boolean {
  const tituloNorm = normalizarNomeComparacao(params.titulo);
  if (!REGEX_SECAO_H_TITULO.test(tituloNorm)) return false;
  const respNorm = normalizarNomeComparacao(params.respostaIa);
  if (!respNorm) return false;
  if (REGEX_SECAO_H_DEFICIENCIA_FISCAL_REAL.test(respNorm)) return false;
  return (
    REGEX_SECAO_H_DECLARADO_NO_TITULO.test(respNorm) &&
    REGEX_SECAO_H_GUIA_NAO_LOCALIZADA_OCR.test(respNorm)
  );
}

const REGEX_AVERB_SEG_NEGADO =
  /^(?:NAO SE APLICA|NAO APLICAVEL|NAO CONSTA|NAO HA\b|NAO LOCALIZAD|NAO EXISTE|SEM NECESSIDADE)\b/;
const REGEX_AVERB_CONCRETA =
  /(AVERBACAO PREVIA|PENDENTE DE AVERBACAO|NECESSARIA AVERBACAO|NECESSARIO AVERBAR|DEVE SER AVERBAD|REQUER AVERBACAO|AVERBAR\s+(?:O\s+|A\s+)?(?:CASAMENTO|DIVORCIO|OBITO|CONSTRUCAO|DEMOLICAO|ALTERACAO|CONTRIBUINTE|ENDERECO|LOGRA|RETIFICACAO|CANCELAMENTO))/;

/**
 * Filtra falsos positivos de `gerarAverbacao: true` em perguntas do Exame IA onde
 * todos os segmentos respondem "NÃO APLICÁVEL"/"NÃO CONSTA" ou apenas descrevem atos existentes.
 */
export function perguntaExameIndicaAverbacaoConcreta(
  respostaIa: string | null | undefined,
): boolean {
  const raw = String(respostaIa || '').trim();
  if (!raw) return false;
  const segmentos = raw
    .split('|')
    .map((s) => normalizarNomeComparacao(s))
    .filter(Boolean);
  for (const seg of segmentos) {
    if (REGEX_AVERB_SEG_NEGADO.test(seg)) continue;
    if (REGEX_AVERB_CONCRETA.test(seg)) return true;
  }
  return false;
}

export function executarPreAnaliseTituloMatricula(params: {
  dossie: QualificacaoDossieDTO;
  contraditorioWebri?: QualificacaoContraditorioWebriDTO | null;
  modelosBiblioteca?: readonly ModeloNotaDevolutivaDTO[];
}): PreAnaliseBaseDTO {
  const { dossie, contraditorioWebri, modelosBiblioteca } = params;
  const divergencias: PreAnaliseDivergenciaDTO[] = [];
  const checagensOk: PreAnaliseDivergenciaDTO[] = [];
  let seqId = 1;
  let exigeConferenciaVisual = false;

  const pushDiv = (
    item: Omit<PreAnaliseDivergenciaDTO, 'id' | 'origemLabel'>,
  ) => {
    const modelo = vincularModeloBiblioteca7Ri({
      fator: item.fator,
      titulo: item.titulo,
      detalhe: item.detalhe,
      codigoPreferido: item.codigoModelo7Ri ?? null,
      modelos: modelosBiblioteca,
    });
    divergencias.push({
      ...item,
      id: `pre-${seqId++}`,
      origemLabel: ORIGEM_LABEL[item.origem],
      codigoModelo7Ri: modelo?.codigo ?? item.codigoModelo7Ri ?? null,
      vigenciaModelo: modelo?.vigenciaEfetiva ?? null,
      baseLegalSugerida:
        modelo?.baseLegal && modelo.baseLegal.trim()
          ? modelo.baseLegal
          : item.baseLegalSugerida,
    });
  };

  const pushOk = (
    item: Omit<PreAnaliseDivergenciaDTO, 'id' | 'severidade' | 'origemLabel' | 'incluirNaNota'>,
  ) => {
    checagensOk.push({
      ...item,
      id: `ok-${seqId++}`,
      severidade: 'OK',
      origemLabel: ORIGEM_LABEL[item.origem],
      incluirNaNota: false,
    });
  };

  const docsTextoCorpus = (dossie.documentos || [])
    .map((d) => `${d.nomeArquivo || ''} ${d.caminhoArquivo || ''}`)
    .join(' ')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

  const perguntasVerdesTexto = (dossie.exameMaisRecente?.perguntas || [])
    .filter((p) => normalizarCorExameIa(p.cor) === 'VERDE')
    .map((p) => `${p.perguntaTitulo || ''} ${p.respostaIa || ''} ${p.documentoEncontrado || ''}`)
    .join(' ')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

  const naturezaNorm = normalizarNomeComparacao(dossie.processo.naturezaDescricao);
  const ehEscrituraPublica =
    naturezaNorm.includes('ESCRITURA') || naturezaNorm.includes('ATA NOTARIAL');
  const ehInstrumentoParticular =
    naturezaNorm.includes('INSTRUMENTO PARTICULAR') ||
    naturezaNorm.includes('INST PARTICULAR') ||
    naturezaNorm.includes('PARTICULAR') ||
    naturezaNorm.includes('CONTRATO') ||
    naturezaNorm.includes('REQUERIMENTO');

  // Extrai antecipadamente o extrato estruturado para reutilizar na detecção de matrícula-mãe e continuidade
  const extrato = extrairExtratoContraditorio(
    dossie.processo.resumoEscrituraJson,
    dossie.atos,
  );

  // 1) DISPONIBILIDADE & PRIORIDADE (WebRI ao vivo + Indisponibilidades LV2)
  let totalIndisponibilidadesImpeditivas = 0;
  for (const mat of dossie.matriculas) {
    const ativas = mat.indisponibilidadesAtivas || [];
    for (const ind of ativas) {
      const clsOnus = classificarOnusAtivoMatricula(ind);
      if (clsOnus.classificacao === 'IMPEDITIVO_JUDICIAL') {
        totalIndisponibilidadesImpeditivas += 1;
      }
      const tituloOnus =
        clsOnus.classificacao === 'ONUS_NAO_IMPEDITIVO'
          ? `Ônus não impeditivo na Mat. ${mat.numeroMatricula} (acompanha o imóvel)`
          : clsOnus.classificacao === 'GRAVAME_REAL_CONFERENCIA'
            ? `Gravame real ativo na Mat. ${mat.numeroMatricula} (conferir anuência/quitação)`
            : `Ônus/Indisponibilidade ativa na Mat. ${mat.numeroMatricula}`;

      pushDiv({
        fator: 'DISPONIBILIDADE',
        severidade: clsOnus.severidade,
        origem: 'TITULO_X_MATRICULA',
        titulo: tituloOnus,
        detalhe:
          [ind.tipo || ind.categoria, ind.nomeTitular, ind.descricao]
            .filter(Boolean)
            .join(' · ') || 'Consta registro de ônus ou indisponibilidade ativa na matrícula.',
        baseLegalSugerida:
          clsOnus.classificacao === 'ONUS_NAO_IMPEDITIVO'
            ? 'LRP art. 167, I (publicidade / acompanha o imóvel)'
            : 'Prov. CNJ 149/2023 e 224/2026; LRP art. 237',
        referencia: ind.atoReferencia
          ? `Mat. ${mat.numeroMatricula} · ${ind.atoReferencia}`
          : `Mat. ${mat.numeroMatricula}`,
        incluirNaNota: clsOnus.incluirNaNota,
        codigoModelo7Ri: clsOnus.codigoModelo7Ri,
      });
    }
  }

  if (!contraditorioWebri || !contraditorioWebri.webriOk) {
    pushDiv({
      fator: 'DISPONIBILIDADE',
      severidade: 'ATENCAO',
      origem: 'WEBRI_AO_VIVO',
      titulo: 'Contraditório ao vivo no WebRI ainda não confirmado',
      detalhe:
        'Execute a revalidação no WebRI para confirmar prioridade de prenotações, bloqueios e sequência real dos atos antes de aprovar.',
      baseLegalSugerida: 'LRP arts. 186 e 191',
      incluirNaNota: false,
    });
  } else {
    const proto = contraditorioWebri.protocoloAtual;
    if (proto?.faseOperacionalWebri === 'AGUARDANDO_COMPLEMENTO_DEPOSITO') {
      const fin = proto.financeiro;
      const minutasDesc = (proto.minutasEmDigitacao ?? [])
        .map((m) => `Ato ${m.seqAto}${m.compleAto || ''} (Mat. ${m.matricula})`)
        .join(', ');
      const detalheFin = fin
        ? `Custas dos atos: ${fin.valorTotalMinutas.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })} · Saldo em depósito: ${fin.saldoDisponivel.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })} · Complemento pendente: ${fin.valorComplementoPendente.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}.`
        : 'Aba Tarefas do WebRI indica AGUARDANDO PAGAMENTO em aberto.';
      pushOk({
        fator: 'FORMALIDADE',
        origem: 'WEBRI_AO_VIVO',
        titulo: 'Qualificação concluída no WebRI — aguardando complemento de depósito',
        detalhe: `${minutasDesc ? `Minuta(s): ${minutasDesc}. ` : ''}${detalheFin}`,
        baseLegalSugerida: 'LRP art. 14; Tabela de Custas SP',
        referencia: `Prot. ${proto.protocolo}`,
      });
    }
    if (
      proto &&
      (['CANCELADO', 'EXPIRADO', 'PARALISADO_OU_JUDICIAL'].includes(proto.situacao) ||
        proto.duvida)
    ) {
      pushDiv({
        fator: 'FORMALIDADE',
        severidade: 'CRITICO',
        origem: 'WEBRI_AO_VIVO',
        titulo: proto.duvida
          ? `Protocolo ${proto.protocolo} em suscitação de dúvida`
          : `Protocolo ${proto.protocolo} em situação impeditiva (${proto.situacao})`,
        detalhe:
          proto.obsParalisacao ||
          'Confira a situação oficial da prenotação no WebRI antes de dar prosseguimento.',
        baseLegalSugerida: 'LRP arts. 198 e 205',
        referencia: `Prot. ${proto.protocolo}`,
        incluirNaNota: false,
      });
    }

    // Consolida protocolos anteriores prioritários por matrícula (evita explosão de 50+ alertas repetidos)
    const anterioresPorMat = new Map<
      number,
      Array<NonNullable<QualificacaoContraditorioWebriDTO['concorrentes']>[number]>
    >();
    for (const conc of contraditorioWebri.concorrentes || []) {
      if (conc.relacaoComAtual === 'ANTERIOR_PRIORITARIO' && conc.ativo) {
        const list = anterioresPorMat.get(conc.matricula) ?? [];
        if (!list.some((item) => item.protocolo === conc.protocolo)) {
          list.push(conc);
        }
        anterioresPorMat.set(conc.matricula, list);
      }
    }
    for (const [matNum, concs] of anterioresPorMat.entries()) {
      const ordenados = [...concs].map((c) => c.protocolo).sort((a, b) => b - a);
      const amostra = ordenados.slice(0, 3).map((p) => String(p)).join(', ');
      const restante = ordenados.length > 3 ? ` e mais ${ordenados.length - 3}` : '';
      const temBloqueioEspecial = concs.some((c) => c.tipoEspecialBloqueio);
      const ehMaeIncorporacao =
        !temBloqueioEspecial &&
        ehMatriculaMaeIncorporacao({
          numeroMatricula: String(matNum),
          dossie,
          extrato,
        });

      if (ehMaeIncorporacao) {
        pushDiv({
          fator: 'DISPONIBILIDADE',
          severidade: 'ATENCAO',
          origem: 'WEBRI_AO_VIVO',
          titulo:
            ordenados.length === 1
              ? `1 protocolo anterior em aberto na matrícula-mãe ${matNum} (conferir se é de outra unidade)`
              : `${ordenados.length} protocolos anteriores em aberto na matrícula-mãe ${matNum} (conferir se são de outras unidades)`,
          detalhe: `A Mat. ${matNum} é matrícula-mãe de incorporação/empreendimento com múltiplas unidades autônomas. Confirme no WebRI que nenhum dos protocolos anteriores (${amostra}${restante}) recai sobre a mesma unidade autônoma nem constitui ato global impeditivo.`,
          baseLegalSugerida: 'LRP arts. 186 e 191',
          referencia:
            ordenados.length === 1
              ? `Mat. ${matNum} · Prot. ${ordenados[0]}`
              : `Mat. ${matNum} (${ordenados.length} prot.)`,
          incluirNaNota: false,
          codigoModelo7Ri: 'DISP-001',
        });
      } else {
        const matsTituloMap = new Map<string, string>();
        for (const m of dossie.matriculas || []) {
          const k = normalizarMatriculaChave(m.numeroMatricula);
          if (k && !matsTituloMap.has(k)) matsTituloMap.set(k, m.numeroMatricula);
        }
        for (const im of extrato.imoveis || []) {
          const k = normalizarMatriculaChave(im.matricula);
          if (k && im.matricula && !matsTituloMap.has(k)) matsTituloMap.set(k, im.matricula);
        }
        const matChaveWebri = normalizarMatriculaChave(String(matNum));
        const avisoVinculoDivergente =
          matsTituloMap.size > 0 && !matsTituloMap.has(matChaveWebri)
            ? ` Atenção: a Mat. ${matNum} consta vinculada ao protocolo no WebRI, mas não figura no dossiê/extrato do título (${Array.from(matsTituloMap.values()).join(', ')}). Confira na recepção do WebRI se houve vínculo indevido de matrícula antes de liberar a prioridade.`
            : '';

        pushDiv({
          fator: 'DISPONIBILIDADE',
          severidade: 'CRITICO',
          origem: 'WEBRI_AO_VIVO',
          titulo:
            ordenados.length === 1
              ? `Protocolo anterior ${ordenados[0]} em aberto na Mat. ${matNum}`
              : `${ordenados.length} protocolos anteriores em aberto na Mat. ${matNum}`,
          detalhe:
            (ordenados.length === 1
              ? 'Há título anterior ainda ativo sobre a mesma matrícula. Deve ser respeitada a ordem de prioridade da prenotação.'
              : `Há ${ordenados.length} títulos anteriores ativos sobre a mesma matrícula (${amostra}${restante}). Deve ser respeitada a ordem de prioridade da prenotação.`) +
            avisoVinculoDivergente,
          baseLegalSugerida: 'LRP arts. 186 e 191',
          referencia:
            ordenados.length === 1
              ? `Mat. ${matNum} · Prot. ${ordenados[0]}`
              : `Mat. ${matNum} (${ordenados.length} prot.)`,
          incluirNaNota: true,
          codigoModelo7Ri: 'DISP-001',
        });
      }
    }

    for (const mWeb of contraditorioWebri.matriculas || []) {
      if (mWeb.bloqueioAtivo || mWeb.encerrada) {
        pushDiv({
          fator: 'DISPONIBILIDADE',
          severidade: 'CRITICO',
          origem: 'WEBRI_AO_VIVO',
          titulo: mWeb.encerrada
            ? `Matrícula ${mWeb.matricula} encerrada no WebRI`
            : `Matrícula ${mWeb.matricula} com bloqueio ativo no WebRI`,
          detalhe: mWeb.encerrada
            ? 'A matrícula figura como encerrada. Verifique eventual transporte ou abertura de nova matrícula.'
            : 'Existe bloqueio ativo na matrícula no WebRI que impede prática de atos até regularização.',
          baseLegalSugerida: 'LRP arts. 214 e 237',
          referencia: `Mat. ${mWeb.matricula}`,
          incluirNaNota: true,
          codigoModelo7Ri: 'DISP-002',
        });
      }
      if (mWeb.novoAtoAposSiplania) {
        if (ehMinutaNaoRegistradaWebri(mWeb)) {
          const pertenceAoProtocoloAtual = (proto?.minutasEmDigitacao ?? []).some(
            (min) => min.matricula === mWeb.matricula,
          );
          const dataDig = formatarDataCurtaBr(mWeb.ultimaDataDigitacaoWebri);
          if (pertenceAoProtocoloAtual) {
            pushOk({
              fator: 'FORMALIDADE',
              origem: 'WEBRI_AO_VIVO',
              titulo: `Minuta da Mat. ${mWeb.matricula} já lavrada para este protocolo (S/Registro)`,
              detalhe: `A sequência ${mWeb.ultimoSeqAtoWebri ?? '—'} foi digitada${dataDig ? ` em ${dataDig}` : ''} no Editor WebRI para este próprio protocolo e aguarda registro definitivo.`,
              baseLegalSugerida: 'Conferência operacional interna',
              referencia: `Mat. ${mWeb.matricula}`,
            });
          } else {
            pushDiv({
              fator: 'FORMALIDADE',
              severidade: 'ATENCAO',
              origem: 'WEBRI_AO_VIVO',
              titulo: `Matrícula ${mWeb.matricula} possui minuta/ato em digitação no Editor WebRI`,
              detalhe: `A sequência ${mWeb.ultimoSeqAtoWebri ?? '—'} foi digitada${dataDig ? ` em ${dataDig}` : ''}, mas ainda não possui data de registro (DataAto) no WebRI — não constitui ato registrado nem bloqueia a pré-análise.`,
              baseLegalSugerida: 'Conferência operacional interna',
              referencia: `Mat. ${mWeb.matricula}`,
              incluirNaNota: false,
            });
          }
        } else {
          exigeConferenciaVisual = true;
          const dataAtoBr = formatarDataCurtaBr(mWeb.ultimaDataAtoWebri);
          pushDiv({
            fator: 'FORMALIDADE',
            severidade: 'CRITICO',
            origem: 'WEBRI_AO_VIVO',
            titulo: `Matrícula ${mWeb.matricula} recebeu novo ato após a última leitura do robô`,
            detalhe: `Sequência registrada no WebRI (${mWeb.ultimoSeqAtoWebri ?? '—'}${dataAtoBr ? `, em ${dataAtoBr}` : ''}) está à frente do SiplanIA (${mWeb.ultimoSeqAtoSiplania ?? '—'}). Conferência visual na imagem .KEN obrigatória — atualize a Mat. ${mWeb.matricula} no SiplanIA para destravar com segurança.`,
            baseLegalSugerida: 'Prevalência da matrícula original (.KEN)',
            referencia: `Mat. ${mWeb.matricula}`,
            incluirNaNota: false,
          });
        }
      }
    }

    if (
      contraditorioWebri.semaforo === 'VERDE' &&
      totalIndisponibilidadesImpeditivas === 0 &&
      !divergencias.some((d) => d.origem === 'WEBRI_AO_VIVO' && d.severidade === 'CRITICO')
    ) {
      pushOk({
        fator: 'DISPONIBILIDADE',
        origem: 'WEBRI_AO_VIVO',
        titulo: 'Prioridade e disponibilidade livres no WebRI',
        detalhe: 'Nenhum protocolo anterior prioritário, bloqueio ou indisponibilidade ativa foi encontrado.',
        baseLegalSugerida: 'LRP arts. 186 e 191',
      });
    }
  }

  // 2) PARTES, CPF/CNPJ MATEMÁTICO, CONTINUIDADE E FRAÇÕES IDEAIS
  const transmitentes = extrato.partes.filter((p) => p.polo === 'transmitente');
  const adquirentes = extrato.partes.filter((p) => p.polo === 'adquirente');
  const titulares = dossie.matriculas.flatMap((m) =>
    (m.titulares || []).map((t) => ({ ...t, matricula: m.numeroMatricula })),
  );

  // 2A) Validação matemática oficial de CPF / CNPJ (detecta erro de OCR ou dígito inválido)
  let docsValidadosCount = 0;
  let docsInvalidosCount = 0;
  for (const parte of extrato.partes) {
    if (parte.polo === 'ato') continue;
    const rawDoc = parte.documentoNumero;
    if (!rawDoc) continue;
    const digits = rawDoc.replace(/\D+/g, '');
    const tipoUpper = String(parte.documentoTipo || '').toUpperCase();
    const isCpf = tipoUpper === 'CPF' || (!tipoUpper && digits.length === 11);
    const isCnpj = tipoUpper === 'CNPJ' || (!tipoUpper && digits.length === 14);

    if (isCpf && digits.length === 11) {
      if (validarCpfMatematico(digits)) {
        docsValidadosCount += 1;
      } else {
        docsInvalidosCount += 1;
        exigeConferenciaVisual = true;
        pushDiv({
          fator: 'ESPECIALIDADE',
          severidade: 'CRITICO',
          origem: 'TITULO_X_MATRICULA',
          titulo: `CPF com dígito verificador inválido para ${parte.nome}`,
          detalhe: `O CPF "${rawDoc}" informado para ${parte.tipoParticipacao} falhou na validação matemática oficial. Pode haver erro de leitura OCR ou digitação no título.`,
          baseLegalSugerida: 'LRP art. 176, § 1º, III; NSCGJ-SP Cap. XX',
          referencia: rawDoc,
          incluirNaNota: true,
          codigoModelo7Ri: 'ESP-002',
        });
      }
    } else if (isCnpj && digits.length === 14) {
      if (validarCnpjMatematico(digits)) {
        docsValidadosCount += 1;
      } else {
        docsInvalidosCount += 1;
        exigeConferenciaVisual = true;
        pushDiv({
          fator: 'ESPECIALIDADE',
          severidade: 'CRITICO',
          origem: 'TITULO_X_MATRICULA',
          titulo: `CNPJ com dígito verificador inválido para ${parte.nome}`,
          detalhe: `O CNPJ "${rawDoc}" informado para ${parte.tipoParticipacao} falhou na validação matemática oficial. Confira visualmente o título original.`,
          baseLegalSugerida: 'LRP art. 176, § 1º, III; NSCGJ-SP Cap. XX',
          referencia: rawDoc,
          incluirNaNota: true,
          codigoModelo7Ri: 'ESP-002',
        });
      }
    }
  }
  if (docsValidadosCount > 0 && docsInvalidosCount === 0) {
    pushOk({
      fator: 'ESPECIALIDADE',
      origem: 'TITULO_X_MATRICULA',
      titulo: 'CPFs/CNPJs matematicamente válidos',
      detalhe: `${docsValidadosCount} documento(s) das partes passaram na validação oficial de dígitos verificadores.`,
      baseLegalSugerida: 'LRP art. 176, § 1º, III',
    });
  }

  // 2B) Continuidade subjetiva e disponibilidade quantitativa (frações ideais)
  if (transmitentes.length > 0 && titulares.length > 0) {
    let divergenciasTitularidade = 0;
    const ehCadeiaSucessoriaOuAquisitivaEspecial =
      /(PARTILHA|INVENTARIO|SOBREPARTILHA|USUCAPIAO|ADJUDICACAO)/.test(naturezaNorm);

    const avaliacoes = transmitentes.map((tr) => ({
      tr,
      match: corresponderTransmitenteComTitular(tr, titulares),
    }));

    const nomesTransmitentesCasadosComTitular = new Set<string>();
    const conjugesDeTransmitentesComTitular = new Set<string>();
    for (const av of avaliacoes) {
      if (!av.match) continue;
      const nomeAv = normalizarNomeSemPreposicoes(av.tr.nome);
      if (nomeAv) nomesTransmitentesCasadosComTitular.add(nomeAv);
      const conjAv = normalizarNomeSemPreposicoes(av.tr.casadoCom);
      if (conjAv) conjugesDeTransmitentesComTitular.add(conjAv);
    }

    const semMatchCadeiaEspecial: string[] = [];
    const semMatchRemanescentes: ParteParticipanteDTO[] = [];
    const temProprietarioDireto100 = avaliacoes.some(({ match }) => {
      if (!match) return false;
      const pctTit = parsePercentualNumerico(match.titular.percentual);
      const mesmaMatTits = titulares.filter((t) => t.matricula === match.titular.matricula);
      return (pctTit !== null && pctTit >= 99.9) || mesmaMatTits.length === 1;
    });
    const existeMatriculaListaFracionaria = dossie.matriculas.some((m) => {
      const tits = m.titulares || [];
      if (tits.length < 20) return false;
      const pcts = tits
        .map((t) => parsePercentualNumerico(t.percentual))
        .filter((v): v is number => v !== null);
      return pcts.length > 0 && pcts.filter((v) => v <= 5).length / pcts.length >= 0.7;
    });
    let temIncorporadoraConfirmadaSecaoC = false;

    for (const { tr, match } of avaliacoes) {
      if (match) {
        const titularAlvo = match.titular;

        if (match.cpfCnpjDivergente) {
          divergenciasTitularidade += 1;
          pushDiv({
            fator: 'ESPECIALIDADE',
            severidade: 'CRITICO',
            origem: 'TITULO_X_MATRICULA',
            titulo: `CPF/CNPJ divergente para ${tr.nome}`,
            detalhe: `No título consta documento ${tr.documentoNumero}, mas na Mat. ${titularAlvo.matricula} consta ${titularAlvo.documento}. Confira visualmente o documento e a matrícula.`,
            baseLegalSugerida: 'LRP art. 176 § 1º, III, 2',
            referencia: `Mat. ${titularAlvo.matricula}`,
            incluirNaNota: true,
            codigoModelo7Ri: 'ESP-002',
          });
        } else if (
          match.tipoMatch === 'CPF_CNPJ_NOME_DIVERGENTE' ||
          match.tipoMatch === 'RG_COMPAGINADO' ||
          match.tipoMatch === 'NOME_SUBCONJUNTO_SOBRENOME'
        ) {
          pushDiv({
            fator: 'CONTINUIDADE',
            severidade: 'ATENCAO',
            origem: 'TITULO_X_MATRICULA',
            titulo: `Conferir divergência de grafia/alteração de nome de "${tr.nome}" em relação ao titular "${titularAlvo.nome}" na Mat. ${titularAlvo.matricula}`,
            detalhe:
              'Foi identificada provável correspondência documental ou de sobrenome com o titular registrado na matrícula. Confirme se trata de erro de grafia ou alteração de nome pendente de averbação.',
            baseLegalSugerida: 'LRP arts. 195 e 237; NSCGJ-SP Cap. XX',
            referencia: `Mat. ${titularAlvo.matricula}`,
            incluirNaNota: false,
            codigoModelo7Ri: 'CONT-002',
          });
        }

        // Disponibilidade quantitativa: fração transmitida > fração do titular na matrícula
        const pctTr = parsePercentualNumerico(tr.percentual);
        const pctTit = parsePercentualNumerico(titularAlvo.percentual);
        if (pctTr !== null && pctTit !== null && pctTr > pctTit + 0.05) {
          // 1) Verifica se a fração excedente pertence ao cônjuge co-titular na mesma matrícula (meação / casal)
          const trCpfConjDig = normalizarDocumentoDigitos(tr.cpfConjuge);
          const trConjNomeSemPrep = normalizarNomeSemPreposicoes(tr.casadoCom);
          const trNomeSemPrepLocal = normalizarNomeSemPreposicoes(tr.nome);
          const trCpfDig = normalizarDocumentoDigitos(tr.documentoNumero);
          const ecTrNorm = normalizarNomeComparacao(tr.estadoCivil);
          const ehViuvoOuCasado = ecTrNorm.includes('VIUV') || ecTrNorm.includes('CASAD');

          const titConj = titulares.find((t) => {
            if (t.matricula !== titularAlvo.matricula || t === titularAlvo) return false;
            const docsT = coletarDocumentosTitular(t);
            const tNomeSemPrep = normalizarNomeSemPreposicoes(t.nome);

            const matchDiretoCpfConj =
              Boolean(trCpfConjDig) &&
              docsT.some((d) => d.tipo === 'CPF' && normalizarDocumentoDigitos(d.digitos) === trCpfConjDig);
            const matchDiretoNomeConj =
              Boolean(trConjNomeSemPrep) &&
              Boolean(tNomeSemPrep) &&
              tNomeSemPrep === trConjNomeSemPrep;
            const matchReversoParte = extrato.partes.some((p) => {
              if (p.polo === 'ato') return false;
              const pCpfConj = normalizarDocumentoDigitos(p.cpfConjuge);
              const pConjNome = normalizarNomeSemPreposicoes(p.casadoCom);
              const apontaParaTr =
                (Boolean(trCpfDig) && pCpfConj === trCpfDig) ||
                (Boolean(trNomeSemPrepLocal) && pConjNome === trNomeSemPrepLocal);
              if (!apontaParaTr) return false;
              const matchP = corresponderTransmitenteComTitular(p, [t]);
              return Boolean(matchP);
            });

            if (!matchDiretoCpfConj && !matchDiretoNomeConj && !matchReversoParte) {
              return false;
            }

            // Garante vínculo no título OU sucessão de viúvo(a)/casado(a)
            const conjNoTitulo = extrato.partes.some((p) => {
              if (p.polo === 'ato') return false;
              return Boolean(corresponderTransmitenteComTitular(p, [t]));
            });
            return conjNoTitulo || (ehCadeiaSucessoriaOuAquisitivaEspecial && ehViuvoOuCasado);
          });

          const pctConj = titConj ? parsePercentualNumerico(titConj.percentual) : null;
          if (titConj && pctConj !== null && pctTr <= pctTit + pctConj + 0.05) {
            const pctCasal = pctTit + pctConj;
            pushOk({
              fator: 'DISPONIBILIDADE',
              origem: 'TITULO_X_MATRICULA',
              titulo: `Fração transmitida (${pctTr}%) compatível com a soma do casal na Mat. ${titularAlvo.matricula}`,
              detalhe: `${tr.nome} (${pctTit}%) + cônjuge ${titConj.nome} (${pctConj}%) totalizam ${Number(pctCasal.toFixed(2))}% na matrícula.`,
              baseLegalSugerida: 'LRP arts. 195 e 237 (meação / disponibilidade do casal)',
              referencia: `Mat. ${titularAlvo.matricula}`,
            });
          } else if (
            tr.percentualOrigem === 'ato_processo' &&
            pctTr >= 99.9 &&
            pctTit > 0 &&
            pctTit < 100
          ) {
            // 2) Percentual "100%" sintetizado apenas no rascunho de ato_processo (ex.: doação de 50% sem percentual explícito no resumo)
            pushDiv({
              fator: 'DISPONIBILIDADE',
              severidade: 'ATENCAO',
              origem: 'TITULO_X_MATRICULA',
              titulo: `Conferir fração ideal transmitida por ${tr.nome} na Mat. ${titularAlvo.matricula} (titular detém ${pctTit}%)`,
              detalhe: `O percentual de ${pctTr}% constou apenas no rascunho de ato gerado pelo robô — representando a totalidade da cota objeto do negócio — e não foi informado explicitamente no resumo estruturado. Confirme no título a fração transmitida frente aos ${pctTit}% registrados na matrícula.`,
              baseLegalSugerida: 'LRP arts. 195 e 237 (disponibilidade quantitativa)',
              referencia: `Mat. ${titularAlvo.matricula}`,
              incluirNaNota: false,
              codigoModelo7Ri: 'CONT-002',
            });
          } else {
            divergenciasTitularidade += 1;
            pushDiv({
              fator: 'DISPONIBILIDADE',
              severidade: 'CRITICO',
              origem: 'TITULO_X_MATRICULA',
              titulo: `Fração transmitida (${pctTr}%) excede a fração de ${tr.nome} na Mat. ${titularAlvo.matricula} (${pctTit}%)`,
              detalhe: `O transmitente pretende dispor de ${pctTr}% do imóvel, mas consta como titular de apenas ${pctTit}% na matrícula LV2. Verifique aquisição intermediária ou erro de percentual.`,
              baseLegalSugerida: 'LRP arts. 195 e 237 (disponibilidade quantitativa)',
              referencia: `Mat. ${titularAlvo.matricula}`,
              incluirNaNota: true,
              codigoModelo7Ri: 'CONT-002',
            });
          }
        }
        continue;
      }

      // Fix 3A: Incorporadora/proprietária em matrícula-mãe com dezenas de compradores fracionários confirmada no Exame Seção C Verde
      if (
        !temProprietarioDireto100 &&
        existeMatriculaListaFracionaria &&
        confirmarAlienanteNoExameSecaoCVerde(tr, dossie)
      ) {
        temIncorporadoraConfirmadaSecaoC = true;
        pushOk({
          fator: 'CONTINUIDADE',
          origem: 'TITULO_X_MATRICULA',
          titulo: `Incorporadora/proprietária "${tr.nome}" confirmada na matrícula-mãe`,
          detalhe:
            'A lista resumida de titulares LV2 exibe adquirentes fracionários, e a propriedade/incorporação da alienante está expressamente confirmada na análise da matrícula (Exame Seção C Verde).',
          baseLegalSugerida: 'LRP arts. 195 e 237',
          referencia: tr.documentoNumero || undefined,
        });
        continue;
      }

      // Cônjuge anuente (outorga conjugal): não quebra continuidade
      const nomeTrSemPrep = normalizarNomeSemPreposicoes(tr.nome);
      const conjTrSemPrep = normalizarNomeSemPreposicoes(tr.casadoCom);
      const ehConjugeAnuente =
        (conjTrSemPrep && nomesTransmitentesCasadosComTitular.has(conjTrSemPrep)) ||
        (nomeTrSemPrep && conjugesDeTransmitentesComTitular.has(nomeTrSemPrep));
      if (ehConjugeAnuente) {
        pushDiv({
          fator: 'QUALIFICACAO_REPRESENTACAO',
          severidade: 'ATENCAO',
          origem: 'TITULO_X_MATRICULA',
          titulo: `Cônjuge anuente "${tr.nome}": conferir outorga conjugal ou averbação prévia de casamento na matrícula`,
          detalhe:
            'Parte vinculada por casamento a titular da matrícula. Confirme a necessidade de averbação prévia do casamento/regime de bens antes do registro.',
          baseLegalSugerida: 'CC art. 1.647, I; LRP art. 167, II, 5',
          referencia: tr.documentoNumero || undefined,
          incluirNaNota: false,
          codigoModelo7Ri: 'QUAL-002',
        });
        continue;
      }

      // Partilha / Inventário / Sobrepartilha / Usucapião / Adjudicação: consolida em aviso de cadeia sucessória/aquisitiva
      if (ehCadeiaSucessoriaOuAquisitivaEspecial) {
        semMatchCadeiaEspecial.push(tr.nome);
        continue;
      }

      semMatchRemanescentes.push(tr);
    }

    // Fix 3B: Construtora/fiadora/procurador classificado indevidamente pelo SiplanIA em Vendedores[] quando a proprietária 100%/incorporadora já está confirmada
    const temProprietarioConfirmadoNoPolo =
      temProprietarioDireto100 || temIncorporadoraConfirmadaSecaoC;
    const exameSecaoCVerdeGlobal = temExameSecaoCVerdeGlobal(dossie);
    const corpusContextoSfh = normalizarNomeComparacao(
      [
        dossie.processo.naturezaDescricao || '',
        ...extrato.imoveis.map((im) => im.descricao || ''),
        ...(dossie.exameMaisRecente?.perguntas || []).map((p) => p.respostaIa || ''),
      ].join(' '),
    );
    const temCredorOuFiduciario = extrato.partes.some((p) => {
      const lbl = normalizarNomeComparacao(`${p.tipoParticipacao} ${p.papelPessoa || ''} ${p.papelWebRI || ''}`);
      return lbl.includes('CREDOR') || lbl.includes('FIDUCIARI');
    });
    const contextoIncorporacaoOuSfh =
      dossie.matriculas.some((m) =>
        ehMatriculaMaeIncorporacao({ numeroMatricula: m.numeroMatricula, dossie, extrato }),
      ) ||
      /(SFH|SFI|MINHA CASA|CAIXA ECONOMICA|FUTURA UNIDADE|INCORPORACAO|CONSTRUTORA|FIADORA)/.test(
        corpusContextoSfh,
      ) ||
      temCredorOuFiduciario;

    for (const tr of semMatchRemanescentes) {
      if (
        temProprietarioConfirmadoNoPolo &&
        exameSecaoCVerdeGlobal &&
        contextoIncorporacaoOuSfh
      ) {
        pushDiv({
          fator: 'QUALIFICACAO_REPRESENTACAO',
          severidade: 'ATENCAO',
          origem: 'TITULO_X_MATRICULA',
          titulo: `Conferir papel de "${tr.nome}" no polo transmitente (provável construtora, fiadora ou procurador)`,
          detalhe:
            'A proprietária/incorporadora já está presente no polo transmitente e confirmada na matrícula e no Exame Seção C. Ajuste o papel desta parte no Editor/Contraditório caso não figure como alienante.',
          baseLegalSugerida: 'LRP arts. 195 e 237; qualificação de partes',
          referencia: tr.documentoNumero || undefined,
          incluirNaNota: false,
        });
      } else {
        divergenciasTitularidade += 1;
        pushDiv({
          fator: 'CONTINUIDADE',
          severidade: 'CRITICO',
          origem: 'TITULO_X_MATRICULA',
          titulo: `Transmitente "${tr.nome}" não localizado entre os titulares da matrícula`,
          detalhe:
            'Verifique se há transmissão intermediária não registrada, procuração, sucessão ou alteração de nome/razão social pendente de averbação prévia.',
          baseLegalSugerida: 'LRP arts. 195 e 237',
          referencia: tr.documentoNumero || undefined,
          incluirNaNota: true,
          codigoModelo7Ri: 'CONT-002',
        });
      }
    }

    if (semMatchCadeiaEspecial.length > 0) {
      pushDiv({
        fator: 'CONTINUIDADE',
        severidade: 'ATENCAO',
        origem: 'TITULO_X_MATRICULA',
        titulo: `Conferir cadeia sucessória/aquisitiva de ${semMatchCadeiaEspecial.length} outorgante(s) na ${dossie.processo.naturezaDescricao || 'natureza especial'}`,
        detalhe: `Outorgante(s) sem correspondência direta no rol atual de titulares (${semMatchCadeiaEspecial.join(', ')}). Em títulos de partilha, inventário, usucapião ou adjudicação, confira o vínculo sucessório/aquisitivo no título e na matrícula.`,
        baseLegalSugerida: 'LRP arts. 195 e 237',
        incluirNaNota: false,
        codigoModelo7Ri: 'CONT-002',
      });
    }

    if (divergenciasTitularidade === 0 && semMatchCadeiaEspecial.length === 0) {
      pushOk({
        fator: 'CONTINUIDADE',
        origem: 'TITULO_X_MATRICULA',
        titulo: 'Cadeia dominial coerente com a matrícula',
        detalhe: `${transmitentes.length} transmitente(s) conferem com os titulares atuais da matrícula LV2.`,
        baseLegalSugerida: 'LRP arts. 195 e 237',
      });
    }
  }

  // Soma de frações dos transmitentes e adquirentes
  const pctsTransmitentes = transmitentes.map((p) => parsePercentualNumerico(p.percentual));
  if (
    transmitentes.length > 0 &&
    pctsTransmitentes.every((p): p is number => p !== null)
  ) {
    const somaTr = pctsTransmitentes.reduce((acc, v) => acc + v, 0);
    if (somaTr > 100.05) {
      pushDiv({
        fator: 'DISPONIBILIDADE',
        severidade: 'CRITICO',
        origem: 'TITULO_X_MATRICULA',
        titulo: `Soma das frações transmitidas ultrapassa 100% (${somaTr.toFixed(2)}%)`,
        detalhe:
          'As frações ideais somadas entre os transmitentes superam a totalidade do imóvel. Confira os percentuais no título antes do registro.',
        baseLegalSugerida: 'LRP arts. 195 e 237',
        incluirNaNota: true,
        codigoModelo7Ri: 'CONT-002',
      });
    }
  }

  const pctsAdquirentes = adquirentes.map((p) => parsePercentualNumerico(p.percentual));
  if (
    adquirentes.length > 0 &&
    pctsAdquirentes.every((p): p is number => p !== null)
  ) {
    const somaAdq = pctsAdquirentes.reduce((acc, v) => acc + v, 0);
    if (somaAdq > 100.05) {
      pushDiv({
        fator: 'ESPECIALIDADE',
        severidade: 'CRITICO',
        origem: 'TITULO_X_MATRICULA',
        titulo: `Soma das frações adquiridas ultrapassa 100% (${somaAdq.toFixed(2)}%)`,
        detalhe:
          'Os percentuais adquiridos no título somam mais de 100%. Confira a divisão correta das cotas entre os adquirentes.',
        baseLegalSugerida: 'LRP arts. 176 e 225',
        incluirNaNota: true,
        codigoModelo7Ri: 'ESP-001',
      });
    }
  }

  // 2C) Especialidade objetiva: Matrícula do título × LV2 e SQL/Valor × VVR
  const matriculasLv2Set = new Set(
    dossie.matriculas
      .map((m) => normalizarMatriculaChave(m.numeroMatricula))
      .filter(Boolean),
  );
  if (extrato.imoveis.length > 0 && matriculasLv2Set.size > 0) {
    for (const imovel of extrato.imoveis) {
      const matKey = normalizarMatriculaChave(imovel.matricula);
      if (matKey && !matriculasLv2Set.has(matKey)) {
        pushDiv({
          fator: 'ESPECIALIDADE',
          severidade: 'CRITICO',
          origem: 'TITULO_X_MATRICULA',
          titulo: `Matrícula ${imovel.matricula} citada no título não está vinculada ao dossiê LV2`,
          detalhe:
            'O extrato do título referencia uma matrícula diferente das matrículas carregadas na recepção. Confira o vínculo e a competência territorial.',
          baseLegalSugerida: 'LRP arts. 176 e 225',
          referencia: `Mat. ${imovel.matricula}`,
          incluirNaNota: true,
          codigoModelo7Ri: 'ESP-001',
        });
      }
    }
  }

  const vvrValidos = (dossie.vvrResultados || []).filter((v) => !v.possuiErro);
  if (extrato.imoveis.length > 0 && vvrValidos.length > 0) {
    let sqlConferiu = false;
    let sqlDivergiu = false;
    for (const imovel of extrato.imoveis) {
      const sqlImovel = normalizarSqlDigitos(imovel.contribuinteSql);
      if (!sqlImovel) continue;
      const matKey = normalizarMatriculaChave(imovel.matricula);
      const vvrMatch = matKey
        ? vvrValidos.find((v) => normalizarMatriculaChave(v.matricula) === matKey)
        : extrato.imoveis.length === 1 && vvrValidos.length === 1
          ? vvrValidos[0]
          : undefined;
      if (!vvrMatch) continue;
      const sqlVvr = normalizarSqlDigitos(vvrMatch.numeroContribuinte);
      if (!sqlVvr) continue;
      if (sqlImovel !== sqlVvr) {
        sqlDivergiu = true;
        pushDiv({
          fator: 'ESPECIALIDADE',
          severidade: 'CRITICO',
          origem: 'FISCAL_VVR',
          titulo: `Contribuinte municipal (SQL) divergente entre título e VVR`,
          detalhe: `No título consta SQL ${imovel.contribuinteSql}, mas na consulta VVR consta ${vvrMatch.numeroContribuinte}. Confira qual contribuinte corresponde ao imóvel.`,
          baseLegalSugerida: 'LRP arts. 176 e 225',
          referencia: imovel.matricula ? `Mat. ${imovel.matricula}` : undefined,
          incluirNaNota: true,
          codigoModelo7Ri: 'ESP-001',
        });
      } else {
        sqlConferiu = true;
      }
    }
    if (sqlConferiu && !sqlDivergiu) {
      pushOk({
        fator: 'ESPECIALIDADE',
        origem: 'FISCAL_VVR',
        titulo: 'Contribuinte (SQL) coerente com o VVR',
        detalhe: 'O número de contribuinte municipal informado no título confere com a consulta oficial do VVR.',
        baseLegalSugerida: 'LRP arts. 176 e 225',
      });
    }
  }

  // Comparação Valor do Negócio × VVR (alerta interno, respeitando STF Tema 1.113)
  const valorNegocioNum = parseValorMonetarioBr(
    extrato.valorNegocio ?? extrato.imoveis[0]?.valorImovel,
  );
  if (valorNegocioNum !== null && vvrValidos.length > 0) {
    const maiorVvr = vvrValidos
      .map((v) => parseValorMonetarioBr(v.valorVenalReferencia))
      .filter((n): n is number => n !== null)
      .sort((a, b) => b - a)[0];
    if (maiorVvr !== undefined && valorNegocioNum < maiorVvr * 0.99) {
      const fmtBr = (v: number) =>
        v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
      pushDiv({
        fator: 'FISCAL_TRIBUTARIO',
        severidade: 'ATENCAO',
        origem: 'FISCAL_VVR',
        titulo: 'Valor declarado abaixo do Valor Venal de Referência (VVR)',
        detalhe: `Valor do negócio (${fmtBr(valorNegocioNum)}) é inferior ao VVR consultado (${fmtBr(maiorVvr)}). Confira a base de cálculo do ITBI e dos emolumentos conforme legislação vigente.`,
        baseLegalSugerida: 'LRP art. 289; Lei Estadual SP nº 11.331/2002',
        incluirNaNota: false,
        codigoModelo7Ri: 'FISC-002',
      });
    }
  }

  // 2D) Qualificação documental, estado civil, outorga conjugal, pacto antenupcial e procuração
  for (const parte of extrato.partes) {
    if (parte.polo !== 'transmitente' && parte.polo !== 'adquirente') continue;
    const doc = normalizarDocumentoDigitos(parte.documentoNumero);
    if (!doc) {
      pushDiv({
        fator: 'QUALIFICACAO_REPRESENTACAO',
        severidade: 'ATENCAO',
        origem: 'TITULO_X_MATRICULA',
        titulo: `Falta CPF/CNPJ de ${parte.nome} (${parte.tipoParticipacao})`,
        detalhe: 'A qualificação subjetiva exige identificação documental completa das partes.',
        baseLegalSugerida: 'LRP art. 176 § 1º, III, 2',
        incluirNaNota: true,
        codigoModelo7Ri: 'ESP-002',
      });
    }
    if (parte.polo === 'transmitente') {
      const ecNorm = normalizarNomeComparacao(parte.estadoCivil);
      const regNorm = normalizarNomeComparacao(parte.regimeBens);
      const ehCasadoOuUniao =
        ecNorm.includes('CASAD') || ecNorm.includes('UNIAO ESTAVEL');
      const ehSeparacaoAbsoluta =
        regNorm.includes('SEPARACAO ABSOLUTA') ||
        regNorm.includes('SEPARACAO TOTAL') ||
        regNorm.includes('SEPARACAO CONVENCIONAL');
      if (ehCasadoOuUniao && !ehSeparacaoAbsoluta && !parte.casadoCom) {
        pushDiv({
          fator: 'QUALIFICACAO_REPRESENTACAO',
          severidade: 'ATENCAO',
          origem: 'TITULO_X_MATRICULA',
          titulo: `Conferir outorga conjugal de ${parte.nome}`,
          detalhe: `Estado civil "${parte.estadoCivil}" sem cônjuge/companheiro(a) informado no extrato. Confirme anuência ou regime de separação absoluta.`,
          baseLegalSugerida: 'CC art. 1.647, I',
          incluirNaNota: true,
          codigoModelo7Ri: 'QUAL-002',
        });
      }
    }
  }

  // Pacto antenupcial quando o regime exigir
  const parteExigePacto = extrato.partes.find((p) => {
    if (p.polo !== 'transmitente' && p.polo !== 'adquirente') return false;
    const reg = normalizarNomeComparacao(p.regimeBens);
    return (
      reg.includes('SEPARACAO CONVENCIONAL') ||
      reg.includes('SEPARACAO TOTAL') ||
      reg.includes('SEPARACAO ABSOLUTA') ||
      reg.includes('COMUNHAO UNIVERSAL') ||
      reg.includes('PARTICIPACAO FINAL')
    );
  });
  if (parteExigePacto) {
    const temPactoNosAnexos =
      /(pacto|antenupcial|livro\s*3)/.test(docsTextoCorpus) ||
      /(pacto|antenupcial|livro\s*3)/.test(perguntasVerdesTexto);
    if (!temPactoNosAnexos) {
      pushDiv({
        fator: 'QUALIFICACAO_REPRESENTACAO',
        severidade: 'ATENCAO',
        origem: 'TITULO_X_MATRICULA',
        titulo: `Conferir registro de pacto antenupcial (${parteExigePacto.regimeBens})`,
        detalhe:
          'Conferir registro de pacto antenupcial (Livro 3) ou data do casamento anterior a 26/12/1977 (vigência da Lei nº 6.515/1977).',
        baseLegalSugerida: 'CC art. 1.647, I; LRP art. 167, I, 12',
        incluirNaNota: false,
        codigoModelo7Ri: 'QUAL-002',
      });
    }
  }

  // Representação / Procuração
  const temProcuradorOuRep = extrato.partes.some((p) => {
    const lbl = normalizarNomeComparacao(`${p.tipoParticipacao} ${p.papelWebRI || ''} ${p.papelPessoa || ''}`);
    return lbl.includes('PROCURADOR') || lbl.includes('REPRESENTANTE');
  });
  if (temProcuradorOuRep && dossie.documentos.length > 0) {
    const temAnexoRep =
      /(procura|mandato|substabelec|contrato\s*social|estatuto|\bata\b|simplificada)/.test(
        docsTextoCorpus,
      ) ||
      /(procura|mandato|representacao)/.test(perguntasVerdesTexto);
    if (!temAnexoRep) {
      const exigirNaNota = ehInstrumentoParticular || !ehEscrituraPublica;
      pushDiv({
        fator: 'QUALIFICACAO_REPRESENTACAO',
        severidade: 'ATENCAO',
        origem: 'PENDENCIA_DOCUMENTAL',
        titulo: exigirNaNota
          ? 'Procuração ou atos constitutivos não localizados nos anexos'
          : 'Conferir representação / fé pública notarial na escritura',
        detalhe: exigirNaNota
          ? 'O título envolve procurador ou representante legal, mas não foi identificado anexo de procuração/mandato ou ato societário. Apresente documento com poderes específicos.'
          : 'Há procurador/representante na escritura pública. Confirme a menção notarial de conferência da procuração/atos societários.',
        baseLegalSugerida: 'CC arts. 653 e 661; NSCGJ-SP Cap. XX',
        incluirNaNota: exigirNaNota,
        codigoModelo7Ri: 'QUAL-001',
      });
    }
  }

  // 2E) Conferência documental obrigatória por natureza (ITBI, ITCMD, integridade OCR)
  if (dossie.documentos.length === 0 && !dossie.processo.temResumoEscritura && !dossie.exameMaisRecente) {
    exigeConferenciaVisual = true;
    pushDiv({
      fator: 'FORMALIDADE',
      severidade: 'CRITICO',
      origem: 'PENDENCIA_DOCUMENTAL',
      titulo: 'Nenhum documento ou resumo extraído disponível para análise',
      detalhe:
        'Não foram localizados arquivos anexados, resumo estruturado nem exame prévio para este protocolo. Faça conferência manual integral.',
      baseLegalSugerida: 'LRP arts. 194 e 221; NSCGJ-SP Cap. XX',
      incluirNaNota: false,
      codigoModelo7Ri: 'FORM-001',
    });
  } else if (dossie.documentos.length > 0) {
    const titulosSemOcr = dossie.documentos.filter((d) => d.isTitulo && d.qtdPaginasOcr === 0);
    if (titulosSemOcr.length > 0) {
      exigeConferenciaVisual = true;
      pushDiv({
        fator: 'FORMALIDADE',
        severidade: 'ATENCAO',
        origem: 'PENDENCIA_DOCUMENTAL',
        titulo: `Título principal sem texto OCR extraído (${titulosSemOcr.length} arquivo(s))`,
        detalhe: `O arquivo "${titulosSemOcr[0].nomeArquivo || 'título'}" ainda não possui páginas OCR. A leitura visual do PDF original é indispensável.`,
        baseLegalSugerida: 'LRP arts. 194 e 221; NSCGJ-SP Cap. XX',
        referencia: titulosSemOcr[0].nomeArquivo || undefined,
        incluirNaNota: false,
        codigoModelo7Ri: 'FORM-001',
      });
    }

    const ehAtoOneroso =
      /(COMPRA E VENDA|VENDA E COMPRA|PERMUTA|DACAO EM PAGAMENTO|ARREMATACAO|ADJUDICACAO|CESSAO ONEROSA)/.test(
        naturezaNorm,
      );
    const ehAtoGratuito =
      /(PARTILHA|INVENTARIO|DOACAO|SOBREPARTILHA|FORMAL DE PARTILHA)/.test(naturezaNorm);

    const exameTemPendenciaTributaria = (dossie.exameMaisRecente?.perguntas || []).some((p) => {
      const corNorm = normalizarCorExameIa(p.cor);
      if (corNorm !== 'VERMELHO' && corNorm !== 'AMARELO') return false;
      const titNorm = normalizarNomeComparacao(`${p.perguntaTitulo || ''} ${p.perguntaTexto || ''}`);
      return /(SECAO H|TRIBUTO|ITBI|ITCMD)/.test(titNorm);
    });

    if (ehAtoOneroso) {
      if (!exameTemPendenciaTributaria) {
        const perguntaSecaoHVerde = (dossie.exameMaisRecente?.perguntas || []).find((p) => {
          if (normalizarCorExameIa(p.cor) !== 'VERDE') return false;
          const titNorm = normalizarNomeComparacao(`${p.perguntaTitulo || ''} ${p.perguntaTexto || ''}`);
          return /(SECAO H|TRIBUTO)/.test(titNorm);
        });
        const respHNorm = normalizarNomeComparacao(perguntaSecaoHVerde?.respostaIa);
        const secaoHVerdeComNegacaoItbi =
          Boolean(perguntaSecaoHVerde) &&
          /(^NAO LOCALIZADO\b|NAO FOI JUNTAD|SEM COMPROVANTE DE RECOLHIMENTO)/.test(respHNorm);
        const temItbi = /\bitbi\b/.test(docsTextoCorpus) || /\bitbi\b/.test(perguntasVerdesTexto);

        if (secaoHVerdeComNegacaoItbi) {
          pushDiv({
            fator: 'FISCAL_TRIBUTARIO',
            severidade: 'ATENCAO',
            origem: 'PENDENCIA_DOCUMENTAL',
            titulo: 'Conferir guia ou reconhecimento de isenção de ITBI no arquivo original',
            detalhe:
              'A seção tributária do exame aponta ausência de guia quitada anexada em apartado (verifique eventual declaração de isenção ou comprovante dentro do contrato).',
            baseLegalSugerida: 'LRP art. 289; legislação municipal ITBI-SP',
            incluirNaNota: false,
            codigoModelo7Ri: 'FISC-001',
          });
        } else if (!temItbi) {
          pushDiv({
            fator: 'FISCAL_TRIBUTARIO',
            severidade: 'ATENCAO',
            origem: 'PENDENCIA_DOCUMENTAL',
            titulo: 'Guia/comprovante de ITBI não identificado nos anexos do ingresso',
            detalhe:
              'Em atos onerosos de transmissão imobiliária, é obrigatória a conferência da guia quitada de ITBI-SP ou declaração formal de isenção/imunidade.',
            baseLegalSugerida: 'LRP art. 289; legislação municipal ITBI-SP',
            incluirNaNota: true,
            codigoModelo7Ri: 'FISC-001',
          });
        } else {
          pushOk({
            fator: 'FISCAL_TRIBUTARIO',
            origem: 'PENDENCIA_DOCUMENTAL',
            titulo: 'Guia/comprovante de ITBI identificado no ingresso',
            detalhe: 'Foi localizado documento ou validação referente ao ITBI. Confira a quitação e o valor no arquivo original.',
            baseLegalSugerida: 'LRP art. 289',
          });
        }
      }
    } else if (ehAtoGratuito) {
      if (!exameTemPendenciaTributaria) {
        const temItcmd =
          /(itcmd|\bdare\b|isenc)/.test(docsTextoCorpus) ||
          /(itcmd|\bdare\b|isenc)/.test(perguntasVerdesTexto);
        if (!temItcmd) {
          pushDiv({
            fator: 'FISCAL_TRIBUTARIO',
            severidade: 'ATENCAO',
            origem: 'PENDENCIA_DOCUMENTAL',
            titulo: 'Comprovante ou declaração de ITCMD não identificado nos anexos',
            detalhe:
              'Em partilhas, inventários ou doações, apresente guia DARE/ITCMD quitada ou declaração formal de isenção/reconhecimento da SEFAZ-SP.',
            baseLegalSugerida: 'LRP art. 289; legislação estadual ITCMD-SP',
            incluirNaNota: true,
            codigoModelo7Ri: 'FISC-001',
          });
        } else {
          pushOk({
            fator: 'FISCAL_TRIBUTARIO',
            origem: 'PENDENCIA_DOCUMENTAL',
            titulo: 'Comprovante/declaração de ITCMD identificado no ingresso',
            detalhe: 'Foi localizado documento ou validação referente ao ITCMD/DARE. Confira a quitação no arquivo original.',
            baseLegalSugerida: 'LRP art. 289',
          });
        }
      }
    }
  }

  // 3) EXAME IA, PENDÊNCIAS, FISCAL/VVR E ERRO DO ROBÔ
  const exame = dossie.exameMaisRecente;
  if (exame?.perguntas) {
    for (const p of exame.perguntas) {
      const corNorm = normalizarCorExameIa(p.cor);
      if (corNorm !== 'VERMELHO' && corNorm !== 'AMARELO') continue;
      const tituloBase = (p.perguntaTitulo || p.perguntaTexto || 'Item do exame').trim();
      const fator = inferirFatorExigencia(`${tituloBase} ${p.respostaIa || ''}`);
      const refParts: string[] = [];
      if (p.documentoEncontrado) refParts.push(p.documentoEncontrado);
      if (p.paginaEncontrado) refParts.push(`pág. ${p.paginaEncontrado}`);
      const apenasGravameRealQuitacao =
        corNorm === 'VERMELHO' &&
        fator === 'DISPONIBILIDADE' &&
        ehExameSecaoFApenasGravameRealQuitacao({
          titulo: tituloBase,
          respostaIa: p.respostaIa,
          totalIndisponibilidadesImpeditivas,
        });
      const secaoAApenasInterna =
        corNorm === 'AMARELO' &&
        ehExameSecaoAApenasDiligenciaInterna({
          titulo: tituloBase,
          respostaIa: p.respostaIa,
        });
      const itemOperacionalCustas = ehExameItemOperacionalCustas({
        titulo: tituloBase,
        respostaIa: p.respostaIa,
      });
      const secaoHItbiDeclarado = ehExameSecaoHItbiDeclaradoNoTitulo({
        titulo: tituloBase,
        respostaIa: p.respostaIa,
      });
      const amareloInformativo =
        corNorm === 'AMARELO' &&
        ehExameAmareloApenasConferenciaInformativa({
          titulo: tituloBase,
          respostaIa: p.respostaIa,
          naturezaDescricao: dossie.processo.naturezaDescricao,
        });
      const detalheBase = (p.respostaIa || 'Ponto sinalizado no exame prévio para conferência.').trim();
      const detalheFinal = secaoHItbiDeclarado
        ? `Conferir guia ITBI no arquivo/Prefeitura — ${detalheBase}`.slice(0, 600)
        : detalheBase.slice(0, 600);
      pushDiv({
        fator,
        severidade:
          corNorm === 'VERMELHO' &&
          !apenasGravameRealQuitacao &&
          !itemOperacionalCustas &&
          !secaoHItbiDeclarado
            ? 'CRITICO'
            : 'ATENCAO',
        origem: 'EXAME_IA',
        titulo: tituloBase.slice(0, 180),
        detalhe: detalheFinal,
        baseLegalSugerida: formatarBaseLegalPadrao(fator),
        referencia: refParts.length > 0 ? refParts.join(', ') : undefined,
        incluirNaNota:
          !secaoAApenasInterna &&
          !itemOperacionalCustas &&
          !secaoHItbiDeclarado &&
          !amareloInformativo,
      });
    }
  }

  // Separa avisos internos operacionais do robô SiplanIA das exigências reais de Nota Devolutiva
  const avisosRoboAgrupados = new Map<string, string[]>();
  const diagVvr = diagnosticarVvrDoProtocolo(dossie, extrato);
  let erroVvrTratado = false;

  const registrarDiagnosticoErroVvr = (referencia?: string, mensagemFallback?: string) => {
    if (erroVvrTratado) return;
    erroVvrTratado = true;
    const sqlInfo =
      diagVvr.sqls.length > 0
        ? `SQL ${diagVvr.sqls.map((s) => s.formatado).join(', ')}${diagVvr.ehAreaMaior ? ' (área maior)' : ''}`
        : diagVvr.ehAreaMaior
          ? 'SQL em área maior'
          : null;

    if (
      diagVvr.docIsencaoItbi ||
      diagVvr.ehAtoSemIncidenciaItbi ||
      Boolean(diagVvr.docIptuOuVvr) ||
      (diagVvr.ehAreaMaior && diagVvr.docGuiaItbi)
    ) {
      pushOk({
        fator: 'FISCAL_TRIBUTARIO',
        origem: 'FISCAL_VVR',
        titulo: diagVvr.ehAtoSemIncidenciaItbi
          ? 'Consulta automática VVR dispensada · Ato sem incidência típica de ITBI'
          : diagVvr.docIsencaoItbi
            ? 'Consulta automática VVR indisponível no robô · Isenção ITBI-IV anexada'
            : diagVvr.docIptuOuVvr
              ? 'Consulta automática VVR indisponível no robô · IPTU / VVR anexado'
              : 'Consulta automática VVR indisponível no robô · Guia ITBI anexada (área maior)',
        detalhe: diagVvr.explicacaoClara,
        baseLegalSugerida: 'LRP art. 289; legislação municipal ITBI-SP',
        referencia: referencia || sqlInfo || undefined,
      });
      return;
    }

    pushDiv({
      fator: 'FISCAL_TRIBUTARIO',
      severidade: 'ATENCAO',
      origem: 'FISCAL_VVR',
      titulo: `Consulta automática do VVR falhou no robô${sqlInfo ? ` (${sqlInfo})` : ''}`,
      detalhe:
        mensagemFallback && !diagVvr.sqls.length && !diagVvr.ehAreaMaior
          ? `${mensagemFallback} (aviso interno do robô SiplanIA — não incluído na Nota Devolutiva).`
          : `${diagVvr.explicacaoClara} (aviso interno — não incluído na Nota Devolutiva).`,
      baseLegalSugerida: 'LRP art. 289; legislação municipal ITBI-SP',
      referencia: referencia || sqlInfo || undefined,
      incluirNaNota: false,
      codigoModelo7Ri: 'FISC-002',
    });
  };

  const diagAtosRobo = diagnosticarPendenciasAtosRobo({
    dossie,
    contraditorioWebri,
  });
  const idsTratadosAtosRobo = new Set(diagAtosRobo.pendenciaIdsTratados);

  for (const pend of dossie.pendencias || []) {
    const st = String(pend.status || '').toUpperCase();
    if (st === 'RESOLVIDA' || st === 'CONCLUIDA' || st === 'FECHADA') continue;
    if (idsTratadosAtosRobo.has(pend.id)) continue;
    const tipoNorm = String(pend.tipo || '').trim().toUpperCase();
    if (TIPOS_PENDENCIA_OPERACIONAL_ROBO.has(tipoNorm)) {
      const lista = avisosRoboAgrupados.get(tipoNorm) ?? [];
      const desc = (pend.descricao || pend.tipo || '').trim();
      if (desc) lista.push(desc);
      avisosRoboAgrupados.set(tipoNorm, lista);
      continue;
    }
    if (tipoNorm === 'ERRO_VVR') {
      registrarDiagnosticoErroVvr(pend.arquivoOrigem || undefined);
      continue;
    }
    const tituloBase = (pend.tipo || pend.descricao || 'Pendência documental').trim();
    const fator = inferirFatorExigencia(`${tituloBase} ${pend.descricao || ''}`);
    pushDiv({
      fator,
      severidade: 'ATENCAO',
      origem: 'PENDENCIA_DOCUMENTAL',
      titulo: tituloBase.slice(0, 180),
      detalhe: (pend.descricao || pend.tipo || 'Conferir documentação complementar no ingresso.').slice(
        0,
        600,
      ),
      baseLegalSugerida: formatarBaseLegalPadrao(fator),
      referencia: pend.arquivoOrigem || undefined,
      incluirNaNota: true,
    });
  }
  const itensAtosSupridos = diagAtosRobo.itens.filter((i) => i.suprido);
  if (itensAtosSupridos.length > 0) {
    pushOk({
      fator: 'FORMALIDADE',
      origem: 'ROBO_SIPLANIA',
      titulo: 'Avisos técnicos do robô SiplanIA já supridos pelo FIORIX / WebRI ao vivo',
      detalhe: itensAtosSupridos.map((i) => i.tituloCurto).join(' • '),
      baseLegalSugerida: 'Conferência operacional interna',
    });
  }
  for (const item of diagAtosRobo.itens) {
    if (item.suprido) continue;
    pushDiv({
      fator: 'FORMALIDADE',
      severidade: 'ATENCAO',
      origem: 'ROBO_SIPLANIA',
      titulo: item.tituloCurto,
      detalhe: `${item.explicacaoClara} (apenas conferência interna — não incluída na Nota Devolutiva).`,
      baseLegalSugerida: 'Conferência operacional interna',
      incluirNaNota: false,
    });
  }

  for (const [tipoNorm, descricoes] of avisosRoboAgrupados.entries()) {
    const exemplo = descricoes[0] ? descricoes[0].slice(0, 260) : 'Aviso operacional interno do robô.';
    const sufixoQtd = descricoes.length > 1 ? ` (${descricoes.length}x)` : '';
    pushDiv({
      fator: 'FORMALIDADE',
      severidade: 'ATENCAO',
      origem: 'ROBO_SIPLANIA',
      titulo: `Avisos internos do robô SiplanIA: ${tipoNorm}${sufixoQtd}`,
      detalhe:
        descricoes.length > 1
          ? `${exemplo} (+${descricoes.length - 1} ocorrência(s) semelhante(s) apenas para conferência interna — não incluídas na Nota Devolutiva).`
          : `${exemplo} (apenas conferência interna — não incluída na Nota Devolutiva).`,
      baseLegalSugerida: 'Conferência operacional interna',
      incluirNaNota: false,
    });
  }

  for (const vvr of dossie.vvrResultados || []) {
    if (!vvr.possuiErro) continue;
    registrarDiagnosticoErroVvr(
      vvr.matricula ? `Mat. ${vvr.matricula}` : undefined,
      vvr.mensagemErro || undefined,
    );
  }

  if (dossie.processo.roboFalha) {
    const rf = dossie.processo.roboFalha;
    const contingencia = avaliarContingenciaErroRoboSiplanIa({
      roboStatus: dossie.processo.roboStatus || 'erro',
      temResumoEscritura: Boolean(
        dossie.processo.temResumoEscritura || dossie.processo.resumoEscrituraJson,
      ),
      matriculas: dossie.matriculas.map((m) => m.numeroMatricula),
      roboFalha: rf,
      temDocumentos: dossie.documentos.length > 0,
    });
    if (contingencia.elegivel) {
      pushDiv({
        fator: 'FORMALIDADE',
        severidade: 'ATENCAO',
        origem: 'ROBO_SIPLANIA',
        titulo: `Robô SiplanIA expirou em ${contingencia.etapaFalha} — contingência FIORIX ativa`,
        detalhe:
          'OCR, resumo do título e matrícula já estão disponíveis. O FIORIX assumiu a pré-análise, a redação de atos (200 prompts) e a Nota Devolutiva sem depender do robô do SiplanIA.',
        baseLegalSugerida: 'Conferência visual obrigatória (.KEN)',
        incluirNaNota: false,
      });
    } else {
      exigeConferenciaVisual = true;
      pushDiv({
        fator: 'FORMALIDADE',
        severidade: 'ATENCAO',
        origem: 'ROBO_SIPLANIA',
        titulo: `Análise automática incompleta (${rf.etapaDetalhe || rf.etapa || 'robô'})`,
        detalhe:
          rf.motivo ||
          rf.mensagem ||
          'O processamento automático foi interrompido. Realize conferência integral visual do PDF e da matrícula (.KEN).',
        baseLegalSugerida: 'Conferência visual obrigatória (.KEN)',
        incluirNaNota: false,
      });
    }
  }

  // 4) ATOS SUGERIDOS (R. / Av.) COM SEQUÊNCIA REAL DO WEBRI
  const seqPorMatricula = new Map<string, number>();
  for (const m of dossie.matriculas) {
    const seqBase = m.ultimoAtoSequenciaWebri ?? m.ultimoAtoSequencia;
    if (typeof seqBase === 'number' && Number.isFinite(seqBase) && seqBase >= 0) {
      seqPorMatricula.set(m.numeroMatricula, seqBase);
    }
  }
  for (const mw of contraditorioWebri?.matriculas || []) {
    if (
      typeof mw.ultimoSeqAtoWebri === 'number' &&
      Number.isFinite(mw.ultimoSeqAtoWebri) &&
      !ehMinutaNaoRegistradaWebri(mw)
    ) {
      seqPorMatricula.set(String(mw.matricula), mw.ultimoSeqAtoWebri);
    }
  }

  const atosSugeridos: PreAnaliseAtoSugeridoDTO[] = [];
  for (let atoIdx = 0; atoIdx < (dossie.atos || []).length; atoIdx += 1) {
    const ato = dossie.atos[atoIdx];
    const meta = formatAtoMetadata(ato);
    const ehAverbacao = meta.tipoRotulo.toLowerCase().includes('averb');
    const matKey = meta.matriculaNumero || dossie.matriculas[0]?.numeroMatricula || null;
    let codigoPrevisto = meta.codigoAto;
    if (matKey && seqPorMatricula.has(matKey)) {
      const nextSeq = (seqPorMatricula.get(matKey) ?? 0) + 1;
      seqPorMatricula.set(matKey, nextSeq);
      codigoPrevisto = `${ehAverbacao ? 'Av' : 'R'}.${pad2(nextSeq)}`;
    }
    const nomeAtoSrei = resolverNomeAtoSrei(
      ato.sreiAtoCatalogoId,
      extrato.negocios[atoIdx]?.nome ?? extrato.negocioPrincipal,
    );
    atosSugeridos.push({
      tipo: ehAverbacao ? 'AVERBACAO' : 'REGISTRO',
      codigoPrevisto,
      matricula: matKey,
      descricao:
        nomeAtoSrei ||
        dossie.processo.naturezaDescricao ||
        meta.tipoRotulo,
      motivo: ehAverbacao
        ? 'Alteração, anotação ou extinção correlata prevista na análise do título.'
        : 'Transmissão ou constituição de direito real sobre o imóvel conforme o título.',
      origem: 'SIPLANIA',
    });
  }

  for (const p of exame?.perguntas || []) {
    if (!p.gerarAverbacao) continue;
    if (!perguntaExameIndicaAverbacaoConcreta(p.respostaIa)) continue;
    const matKey = dossie.matriculas[0]?.numeroMatricula || dossie.processo.matriculas[0] || null;
    let codigoPrevisto = 'Av. (prévia)';
    if (matKey && seqPorMatricula.has(matKey)) {
      const nextSeq = (seqPorMatricula.get(matKey) ?? 0) + 1;
      seqPorMatricula.set(matKey, nextSeq);
      codigoPrevisto = `Av.${pad2(nextSeq)}`;
    }
    atosSugeridos.push({
      tipo: 'AVERBACAO',
      codigoPrevisto,
      matricula: matKey,
      descricao: (p.perguntaTitulo || 'Averbação prévia sugerida').slice(0, 140),
      motivo: 'Apontamento automático do exame indicando necessidade de averbação conexa.',
      origem: 'EXAME_IA_AVERBACAO',
    });
  }

  // 5) EXIGÊNCIAS SUGERIDAS DEDUPLICADAS (VINCULADAS AOS MODELOS 7º RI)
  const exigenciasSugeridas: ExigenciaNotaDTO[] = [];
  const seenExKeys = new Set<string>();
  const modelosVinculadosSet = new Set<string>();

  for (const div of divergencias) {
    if (div.codigoModelo7Ri) {
      modelosVinculadosSet.add(div.codigoModelo7Ri);
    }
    if (!div.incluirNaNota) continue;
    const key = normalizeDedupKey(div.titulo);
    if (!key || seenExKeys.has(key)) continue;
    seenExKeys.add(key);

    const modelo = vincularModeloBiblioteca7Ri({
      fator: div.fator,
      titulo: div.titulo,
      detalhe: div.detalhe,
      codigoPreferido: div.codigoModelo7Ri ?? null,
      modelos: modelosBiblioteca,
    });
    const descricaoCombinada =
      modelo && !div.detalhe.toLowerCase().includes(modelo.descricao.slice(0, 30).toLowerCase())
        ? `${div.detalhe} (${modelo.codigo}: ${modelo.descricao})`
        : div.detalhe;

    exigenciasSugeridas.push({
      id: `pre-ex-${exigenciasSugeridas.length + 1}`,
      fator: div.fator,
      titulo: div.titulo.slice(0, 220),
      descricao: descricaoCombinada.slice(0, 2000),
      baseLegal: modelo?.baseLegal || div.baseLegalSugerida,
      conferirVigencia: modelo ? modelo.conferirVigencia || modelo.vigenciaEfetiva !== 'VIGENTE' : true,
      referenciaPaginaOuAto: div.referencia,
    });
  }

  // 6) CHECKLIST REGISTRAL PRÉ-PREENCHIDO (7 ITENS)
  const checklistSugerido = construirChecklistSugerido({
    dossie,
    contraditorioWebri,
    divergencias,
    checagensOk,
    exigeConferenciaVisual,
    temTransmitentesETitulares: transmitentes.length > 0 && titulares.length > 0,
  });

  // 7) NÍVEL DE COBERTURA / CONFIANÇA AUTOMÁTICA
  const nivelConfianca = calcularNivelConfianca({
    dossie,
    contraditorioWebri,
    exigeConferenciaVisual,
  });

  // Motor v9 (Ajuste 1): a flag genérica `dataLimiteTemPendencia` do SiplanIA não rebaixa
  // `APTO_PARA_REVISAO` (o prazo oficial já vem do WebRI); mantém apenas a trava se o robô não concluiu.
  const roboAindaNaoConcluiu =
    !dossie.exameMaisRecente &&
    classifyRoboStatusBucket(dossie.processo.roboStatus) !== 'concluido';

  // 8) VEREDITO & CONTADORES
  const criticos = divergencias.filter((d) => d.severidade === 'CRITICO').length;
  const atencao = divergencias.filter((d) => d.severidade === 'ATENCAO').length;
  const ok = checagensOk.length;

  const temBloqueioDisponibilidade = divergencias.some(
    (d) => d.severidade === 'CRITICO' && d.fator === 'DISPONIBILIDADE',
  );
  const temExigenciaNota = divergencias.some(
    (d) => (d.severidade === 'CRITICO' || d.severidade === 'ATENCAO') && d.incluirNaNota,
  );

  let veredito: PreAnaliseVeredito = 'APTO_PARA_REVISAO';
  let vereditoLabel = 'Apto para revisão final';
  let vereditoResumo =
    'Nenhuma divergência crítica ou exigência impeditiva foi detectada automaticamente. Faça a conferência visual final no PDF e na matrícula (.KEN).';

  if (exigeConferenciaVisual) {
    veredito = 'PENDENTE_CONFERENCIA_VISUAL';
    vereditoLabel = 'Pendente conferência visual';
    vereditoResumo =
      'Há desatualização, dado documental inválido ou análise automática incompleta. A conferência visual integral do título e da matrícula original (.KEN) é indispensável.';
  } else if (temBloqueioDisponibilidade) {
    veredito = 'BLOQUEIO_PRIORIDADE_OU_ONUS';
    vereditoLabel = 'Pendências de prioridade ou disponibilidade';
    vereditoResumo =
      'Foram detectadas pendências de prioridade anterior, ônus, indisponibilidade ou fração sobre a matrícula. Confira a observação na Validação Final Rápida antes de decidir.';
  } else if (temExigenciaNota) {
    veredito = 'EXIGENCIAS_DETECTADAS';
    vereditoLabel = 'Exigências detectadas';
    vereditoResumo = `Foram encontrados ${criticos} ponto(s) crítico(s) e ${atencao} ponto(s) de atenção. Revise e importe os itens aplicáveis para a Nota Devolutiva.`;
  } else if (roboAindaNaoConcluiu) {
    veredito = 'PENDENTE_CONFERENCIA_VISUAL';
    vereditoLabel = 'Pré-análise parcial · Conferir';
    vereditoResumo =
      'O robô SiplanIA ainda não concluiu a leitura completa deste protocolo. O resultado é preliminar e exige conferência visual integral.';
  }

  // 9) CONSULTA SUGERIDA À BASE JURÍDICA IA
  const fatoresPresentes = Array.from(new Set(divergencias.map((d) => d.fator)));
  const partesConsulta: string[] = [];
  if (dossie.processo.naturezaDescricao) {
    partesConsulta.push(dossie.processo.naturezaDescricao);
  }
  for (const f of fatoresPresentes.slice(0, 3)) {
    partesConsulta.push(KEYWORDS_FATOR_IA[f]);
  }
  if (partesConsulta.length === 0) {
    partesConsulta.push('qualificacao registral continuidade especialidade LRP');
  }

  return {
    motorVersao: PRE_ANALISE_MOTOR_VERSAO,
    veredito,
    vereditoLabel,
    vereditoResumo,
    divergencias,
    checagensOk,
    atosSugeridos,
    exigenciasSugeridas,
    checklistSugerido,
    nivelConfianca,
    modelos7RiVinculados: Array.from(modelosVinculadosSet),
    consultaBaseIaSugerida: partesConsulta.join(' ').slice(0, 260),
    contadores: {
      criticos,
      atencao,
      ok,
      atos: atosSugeridos.length,
    },
  };
}

const REGEX_ATO_SEM_TRANSMISSAO_FISCAL =
  /(RETIFICAC|RERRATIFICAC|CANCELAMENTO|BAIXA|AVERBAC|CASAMENTO|OBITO|DIVORCIO|SEPARAC|CONSTRUC|DEMOLIC|NUMERAC|CERTIDAO|ALTERACAO DE DENOMINAC|PACT[OA] ANTENUPCIAL)/;
const REGEX_ATO_COM_TRANSMISSAO_FISCAL =
  /(VENDA|COMPRA|DOACAO|PERMUTA|PARTILHA|ADJUDICAC|ARREMATAC|DACAO|CESSAO DE DIREITOS|INTEGRALIZAC|INCORPORAC)/;

function ehAtoSemIncidenciaTipicaItbiItcmd(dossie: QualificacaoDossieDTO): boolean {
  const texto = [
    dossie.processo.naturezaDescricao || '',
    ...dossie.atos.map((a) => `${a.tipoAto || ''} ${a.sequencia || ''}`),
  ]
    .join(' ')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .trim();
  if (!texto) return false;
  return (
    REGEX_ATO_SEM_TRANSMISSAO_FISCAL.test(texto) &&
    !REGEX_ATO_COM_TRANSMISSAO_FISCAL.test(texto)
  );
}

function construirChecklistSugerido(params: {
  dossie: QualificacaoDossieDTO;
  contraditorioWebri?: QualificacaoContraditorioWebriDTO | null;
  divergencias: readonly PreAnaliseDivergenciaDTO[];
  checagensOk: readonly PreAnaliseDivergenciaDTO[];
  exigeConferenciaVisual: boolean;
  temTransmitentesETitulares: boolean;
}): PreAnaliseChecklistSugestaoDTO[] {
  const {
    dossie,
    contraditorioWebri,
    divergencias,
    checagensOk,
    exigeConferenciaVisual,
  } = params;

  const hasCrit = (pred: (d: PreAnaliseDivergenciaDTO) => boolean) =>
    divergencias.find((d) => d.severidade === 'CRITICO' && pred(d));
  const hasWarn = (pred: (d: PreAnaliseDivergenciaDTO) => boolean) =>
    divergencias.find((d) => d.severidade === 'ATENCAO' && pred(d));
  const hasOk = (pred: (d: PreAnaliseDivergenciaDTO) => boolean) =>
    checagensOk.find(pred);

  const temResumoOuAtos = dossie.processo.temResumoEscritura || dossie.atos.length > 0;
  const atoSemIncidenciaFiscal = ehAtoSemIncidenciaTipicaItbiItcmd(dossie);

  return CHECKLIST_REGISTRAL_PADRAO.map((def) => {
    let statusSugerido: ChecklistStatus = 'PENDENTE';
    let observacao = 'Aguardando conferência visual do escrevente.';
    let evidencia: string | null = null;
    let exigeVisual = false;

    switch (def.codigo) {
      case 'titulo_integridade': {
        const crit = hasCrit((d) => d.fator === 'FORMALIDADE' && d.origem === 'PENDENCIA_DOCUMENTAL');
        const warn = hasWarn(
          (d) =>
            (d.fator === 'FORMALIDADE' && d.origem === 'PENDENCIA_DOCUMENTAL') ||
            d.origem === 'ROBO_SIPLANIA',
        );
        const temOcrIntegro = dossie.documentos.some((d) => (d.qtdPaginasOcr ?? 0) > 0);
        if (crit) {
          statusSugerido = 'IMPEDITIVO';
          observacao = crit.titulo;
          evidencia = crit.referencia ?? crit.origemLabel;
          exigeVisual = true;
        } else if (warn) {
          statusSugerido = 'PENDENTE';
          observacao = warn.titulo;
          evidencia = warn.referencia ?? warn.origemLabel;
          exigeVisual = true;
        } else if (dossie.documentos.length > 0 && !dossie.processo.roboFalha && temOcrIntegro) {
          statusSugerido = 'OK';
          observacao = `${dossie.documentos.length} arquivo(s) localizado(s) com OCR íntegro. Revisão visual final mantida no Passo 1.`;
          evidencia = dossie.documentos[0].nomeArquivo ?? null;
          exigeVisual = false;
        } else {
          statusSugerido = 'PENDENTE';
          observacao =
            dossie.documentos.length === 0
              ? 'Nenhum arquivo do título localizado para verificação automática.'
              : dossie.processo.roboFalha
                ? 'Processamento do robô com falha — confira os arquivos originais no Passo 1.'
                : 'Arquivos localizados sem páginas OCR legíveis — confira manualmente no PDF original.';
          evidencia = dossie.documentos[0]?.nomeArquivo ?? null;
          exigeVisual = true;
        }
        break;
      }

      case 'conferencia_ken_ocr': {
        const webriAvancou = divergencias.find(
          (d) => d.origem === 'WEBRI_AO_VIVO' && d.titulo.includes('novo ato'),
        );
        const matImpeditiva = (contraditorioWebri?.matriculas ?? []).find(
          (m) => m.encerrada || m.bloqueioAtivo || m.novoAtoAposSiplania,
        );
        const matsWebri = contraditorioWebri?.matriculas ?? [];
        const matSemSeq = matsWebri.find((m) => m.ultimoSeqAtoWebri === null);

        if (webriAvancou) {
          statusSugerido = 'IMPEDITIVO';
          observacao = webriAvancou.titulo;
          evidencia = webriAvancou.referencia ?? 'WebRI ao vivo';
          exigeVisual = true;
        } else if (matImpeditiva) {
          statusSugerido = 'IMPEDITIVO';
          observacao = matImpeditiva.encerrada
            ? `Matrícula ${matImpeditiva.matricula} consta como encerrada no WebRI ao vivo.`
            : matImpeditiva.bloqueioAtivo
              ? `Matrícula ${matImpeditiva.matricula} possui bloqueio ativo no WebRI ao vivo.`
              : `Novo ato detectado na Matrícula ${matImpeditiva.matricula} após o OCR do SiplanIA.`;
          evidencia = `Mat. ${matImpeditiva.matricula} (WebRI ao vivo)`;
          exigeVisual = true;
        } else if (!contraditorioWebri?.webriOk) {
          statusSugerido = 'PENDENTE';
          observacao = 'WebRI ao vivo ainda não validado — revalide o contraditório e confira a imagem .KEN.';
          evidencia = 'Imagem .KEN (LV2)';
          exigeVisual = true;
        } else if (exigeConferenciaVisual) {
          statusSugerido = 'PENDENTE';
          observacao = 'Conferência visual obrigatória na imagem .KEN e no PDF original.';
          evidencia = 'Imagem .KEN (LV2)';
          exigeVisual = true;
        } else if (dossie.matriculas.length === 0 || matsWebri.length === 0) {
          statusSugerido = 'PENDENTE';
          observacao = 'Sem matrícula LV2 confirmada no WebRI ao vivo — vincule/confira manualmente a imagem .KEN.';
          evidencia = 'Imagem .KEN (LV2)';
          exigeVisual = true;
        } else if (matSemSeq) {
          statusSugerido = 'PENDENTE';
          observacao = `Última sequência de ato indisponível no WebRI para a Matrícula ${matSemSeq.matricula} — confira visualmente a imagem .KEN.`;
          evidencia = `Mat. ${matSemSeq.matricula} (.KEN)`;
          exigeVisual = true;
        } else {
          statusSugerido = 'OK';
          observacao =
            'WebRI ao vivo confirma último ato compatível com o OCR/Gêmeo Digital (sem novos atos posteriores). Conferência visual da imagem .KEN mantida obrigatória no Gate de Aprovação.';
          evidencia = 'WebRI ao vivo + .KEN (LV2)';
          exigeVisual = false;
        }
        break;
      }

      case 'cadeia_continuidade': {
        const crit = hasCrit((d) => d.fator === 'CONTINUIDADE');
        const warn = hasWarn((d) => d.fator === 'CONTINUIDADE');
        const okItem = hasOk((d) => d.fator === 'CONTINUIDADE');
        if (crit) {
          statusSugerido = 'IMPEDITIVO';
          observacao = crit.titulo;
          evidencia = crit.referencia ?? crit.origemLabel;
        } else if (warn) {
          statusSugerido = 'PENDENTE';
          observacao = warn.titulo;
          evidencia = warn.referencia ?? warn.origemLabel;
        } else if (okItem) {
          statusSugerido = 'OK';
          observacao = okItem.detalhe;
          evidencia = okItem.origemLabel;
        } else if (dossie.matriculas.length > 0 && temResumoOuAtos) {
          statusSugerido = 'OK';
          observacao =
            'Cadeia dominial e continuidade verificadas sem divergências automáticas no cruzamento Título × Matrícula.';
          evidencia = 'Título × Matrícula';
        }
        break;
      }

      case 'especialidade_obj_subj': {
        const crit = hasCrit((d) => d.fator === 'ESPECIALIDADE');
        const warn = hasWarn((d) => d.fator === 'ESPECIALIDADE');
        const oks = checagensOk.filter((d) => d.fator === 'ESPECIALIDADE');
        if (crit) {
          statusSugerido = 'IMPEDITIVO';
          observacao = crit.titulo;
          evidencia = crit.referencia ?? crit.origemLabel;
          exigeVisual = crit.titulo.includes('dígito verificador');
        } else if (warn) {
          statusSugerido = 'PENDENTE';
          observacao = warn.titulo;
          evidencia = warn.referencia ?? warn.origemLabel;
        } else if (oks.length > 0) {
          statusSugerido = 'OK';
          observacao = oks.map((o) => o.titulo).join(' · ');
          evidencia = oks[0].origemLabel;
        } else if (dossie.matriculas.length > 0 && temResumoOuAtos) {
          statusSugerido = 'OK';
          observacao =
            'Especialidade objetiva (matrícula/imóvel) e subjetiva (partes/CPF/CNPJ) sem divergências automáticas.';
          evidencia = 'Título × Matrícula';
        }
        break;
      }

      case 'estado_civil_representacao': {
        const crit = hasCrit((d) => d.fator === 'QUALIFICACAO_REPRESENTACAO');
        const warn = hasWarn((d) => d.fator === 'QUALIFICACAO_REPRESENTACAO');
        if (crit) {
          statusSugerido = 'IMPEDITIVO';
          observacao = crit.titulo;
          evidencia = crit.referencia ?? crit.origemLabel;
        } else if (warn) {
          statusSugerido = 'PENDENTE';
          observacao = warn.titulo;
          evidencia = warn.referencia ?? warn.origemLabel;
        } else if (temResumoOuAtos) {
          statusSugerido = 'OK';
          observacao =
            'Sem pendências automáticas de estado civil, regime de bens, outorga conjugal ou representação.';
          evidencia = 'Extrato do título';
        }
        break;
      }

      case 'onus_cnib_constrijud': {
        const crit = hasCrit((d) => d.fator === 'DISPONIBILIDADE');
        const warn = hasWarn((d) => d.fator === 'DISPONIBILIDADE');
        const okItem = hasOk((d) => d.fator === 'DISPONIBILIDADE');
        if (crit) {
          statusSugerido = 'IMPEDITIVO';
          observacao = crit.titulo;
          evidencia = crit.referencia ?? crit.origemLabel;
        } else if (warn || !contraditorioWebri?.webriOk) {
          statusSugerido = 'PENDENTE';
          observacao = warn?.titulo ?? 'Revalide o contraditório ao vivo no WebRI (prioridade, bloqueios e CNIB).';
          evidencia = 'WebRI ao vivo';
        } else {
          statusSugerido = 'OK';
          observacao =
            okItem?.detalhe ||
            'Contraditório ao vivo no SRVSQL\\WEBRI livre de bloqueios, indisponibilidades ou protocolos anteriores prioritários.';
          evidencia = 'WebRI ao vivo';
        }
        break;
      }

      case 'fiscal_emolumentos': {
        const crit = hasCrit((d) => d.fator === 'FISCAL_TRIBUTARIO');
        const warn = hasWarn((d) => d.fator === 'FISCAL_TRIBUTARIO');
        const okItem = hasOk((d) => d.fator === 'FISCAL_TRIBUTARIO');
        if (crit) {
          statusSugerido = 'IMPEDITIVO';
          observacao = crit.titulo;
          evidencia = crit.referencia ?? crit.origemLabel;
        } else if (warn) {
          statusSugerido = 'PENDENTE';
          observacao = warn.titulo;
          evidencia = warn.referencia ?? warn.origemLabel;
        } else if (okItem) {
          statusSugerido = 'OK';
          observacao = okItem.detalhe;
          evidencia = okItem.origemLabel;
        } else if (atoSemIncidenciaFiscal) {
          statusSugerido = 'N_A';
          observacao =
            'Ato sem incidência típica de ITBI/ITCMD identificada automaticamente (conferir emolumentos estaduais).';
          evidencia = 'Natureza do título';
        } else {
          statusSugerido = 'PENDENTE';
          observacao =
            'Conferir recolhimento/guia de ITBI ou ITCMD, VVR e emolumentos estaduais no título.';
          evidencia = 'Fiscal / VVR';
        }
        break;
      }

      default:
        break;
    }

    return {
      codigo: def.codigo,
      titulo: def.titulo,
      baseLegal: def.baseLegal,
      statusSugerido,
      observacao,
      evidencia,
      exigeConferenciaVisual: exigeVisual,
    };
  });
}

function calcularNivelConfianca(params: {
  dossie: QualificacaoDossieDTO;
  contraditorioWebri?: QualificacaoContraditorioWebriDTO | null;
  exigeConferenciaVisual: boolean;
}): PreAnaliseConfiancaDTO {
  const { dossie, contraditorioWebri, exigeConferenciaVisual } = params;
  let score = 0;
  const itensTotal = 5;
  let itensVerificadosAuto = 0;
  const motivosReducao: string[] = [];

  if (contraditorioWebri?.webriOk) {
    score += 25;
    itensVerificadosAuto += 1;
  } else {
    motivosReducao.push('Contraditório ao vivo no WebRI ainda não consultado.');
  }

  if (dossie.processo.temResumoEscritura || dossie.atos.length > 0) {
    score += 20;
    itensVerificadosAuto += 1;
  } else {
    motivosReducao.push('Extrato estruturado do título ainda indisponível.');
  }

  if (dossie.matriculas.some((m) => (m.titulares || []).length > 0)) {
    score += 20;
    itensVerificadosAuto += 1;
  } else {
    motivosReducao.push('Titulares da matrícula LV2 ainda não carregados.');
  }

  if (dossie.documentos.length > 0) {
    score += 15;
    itensVerificadosAuto += 1;
  } else {
    motivosReducao.push('Lista de anexos do ingresso ainda não foi lida.');
  }

  if (dossie.exameMaisRecente && !dossie.processo.roboFalha) {
    score += 20;
    itensVerificadosAuto += 1;
  } else if (dossie.processo.roboFalha) {
    motivosReducao.push('Processamento do robô SiplanIA foi interrompido.');
  } else {
    motivosReducao.push('Exame prévio automático ainda não foi concluído.');
  }

  if (exigeConferenciaVisual) {
    score = Math.min(score, 65);
    motivosReducao.push('Há alerta que exige conferência visual direta no PDF ou .KEN.');
  }

  const percentual = Math.max(0, Math.min(100, Math.round(score)));
  const faixa: 'ALTA' | 'MEDIA' | 'BAIXA' =
    percentual >= 80 ? 'ALTA' : percentual >= 55 ? 'MEDIA' : 'BAIXA';
  const label = formatarSeloFontesLidas({
    percentual,
    faixa,
    itensVerificadosAuto,
    itensTotal,
  });

  return {
    percentual,
    faixa,
    label,
    itensVerificadosAuto,
    itensTotal,
    motivosReducao,
  };
}

export function formatarSeloFontesLidas(nc: {
  percentual: number;
  faixa: 'ALTA' | 'MEDIA' | 'BAIXA';
  itensVerificadosAuto?: number;
  itensTotal?: number;
}): string {
  const pct = Math.max(0, Math.min(100, Math.round(Number(nc.percentual) || 0)));
  const fracao =
    typeof nc.itensTotal === 'number' &&
    nc.itensTotal > 0 &&
    typeof nc.itensVerificadosAuto === 'number'
      ? ` (${nc.itensVerificadosAuto}/${nc.itensTotal})`
      : '';
  if (nc.faixa === 'ALTA') return `Fontes lidas: ${pct}%${fracao}`;
  if (nc.faixa === 'MEDIA') return `Fontes lidas: ${pct}% · parcial`;
  return `Fontes lidas: ${pct}% · incompleto`;
}

/**
 * Mescla sugestões de checklist sem jamais sobrescrever itens já marcados manualmente pelo escrevente.
 */
export function mesclarChecklistSugerido(
  atual: readonly ChecklistItemQualificacao[],
  sugerido: readonly PreAnaliseChecklistSugestaoDTO[],
): { merged: ChecklistItemQualificacao[]; atualizados: number; preservados: number } {
  const byCode = new Map(sugerido.map((s) => [s.codigo, s]));
  let atualizados = 0;
  let preservados = 0;

  const merged = atual.map((item) => {
    const sug = byCode.get(item.codigo);
    if (!sug) {
      preservados += 1;
      return item;
    }

    // Se o escrevente já mudou manualmente de PENDENTE para OK/IMPEDITIVO/N_A, preserva!
    if (item.status !== 'PENDENTE') {
      preservados += 1;
      return item;
    }

    const novaObs = item.observacao.trim()
      ? item.observacao
      : sug.observacao.slice(0, 1000);
    const mudou = sug.statusSugerido !== item.status || novaObs !== item.observacao;
    if (mudou) {
      atualizados += 1;
      return {
        ...item,
        status: sug.statusSugerido,
        observacao: novaObs,
      };
    }

    preservados += 1;
    return item;
  });

  return { merged, atualizados, preservados };
}

export function mesclarExigenciasSemDuplicar(
  existentes: readonly ExigenciaNotaDTO[],
  novas: readonly ExigenciaNotaDTO[],
): { merged: ExigenciaNotaDTO[]; adicionadas: number; ignoradas: number } {
  const seen = new Set(existentes.map((e) => normalizeDedupKey(e.titulo)));
  const merged = [...existentes];
  let adicionadas = 0;
  let ignoradas = 0;

  for (const ex of novas) {
    const key = normalizeDedupKey(ex.titulo);
    if (!key || seen.has(key)) {
      ignoradas += 1;
      continue;
    }
    seen.add(key);
    merged.push({
      ...ex,
      id: `pre-${Date.now()}-${adicionadas + 1}`,
    });
    adicionadas += 1;
  }

  return { merged, adicionadas, ignoradas };
}

export function formatarResumoParecerParaTrilha(
  resultado: PreAnaliseResultadoDTO,
): string {
  const lines: string[] = [
    `Pré-análise Título × Matrícula — ${resultado.vereditoLabel}`,
    `Cobertura automática: ${resultado.nivelConfianca.label} (${resultado.nivelConfianca.itensVerificadosAuto}/${resultado.nivelConfianca.itensTotal} fontes)`,
    `Resumo: ${resultado.sinteseExecutiva}`,
    `Indicadores: ${resultado.contadores.criticos} crítico(s), ${resultado.contadores.atencao} atenção, ${resultado.contadores.ok} OK, ${resultado.contadores.atos} ato(s) previsto(s).`,
  ];

  if (resultado.modelos7RiVinculados.length > 0) {
    lines.push(`Modelos 7º RI vinculados: ${resultado.modelos7RiVinculados.join(', ')}`);
  }

  if (resultado.divergencias.length > 0) {
    lines.push('Principais pontos:');
    for (const d of resultado.divergencias.slice(0, 5)) {
      const modTag = d.codigoModelo7Ri ? ` [${d.codigoModelo7Ri}]` : '';
      lines.push(`- [${d.severidade}] ${FATORES_EXIGENCIA_META[d.fator].label}${modTag}: ${d.titulo}`);
    }
  }

  if (resultado.atosSugeridos.length > 0) {
    lines.push('Atos previstos:');
    for (const a of resultado.atosSugeridos.slice(0, 5)) {
      lines.push(`- ${a.codigoPrevisto}${a.matricula ? ` (Mat. ${a.matricula})` : ''}: ${a.descricao}`);
    }
  }

  const chkOk = resultado.checklistSugerido.filter((c) => c.statusSugerido === 'OK').length;
  const chkImp = resultado.checklistSugerido.filter((c) => c.statusSugerido === 'IMPEDITIVO').length;
  const chkPend = resultado.checklistSugerido.filter((c) => c.statusSugerido === 'PENDENTE').length;
  lines.push(`Checklist sugerido: ${chkOk} OK · ${chkPend} pendente(s) · ${chkImp} impeditivo(s).`);

  lines.push('Observação: análise de apoio revisável. Decisão final depende da conferência do escrevente qualificador.');
  return lines.join('\n').slice(0, 2800);
}

// ============================================================================
// FASE 2 — Pré-Qualificação Automática em Lote na Fila (helpers puros)
// ============================================================================

export type FiltroPreQualificacaoFila =
  | 'todos'
  | 'pre_apto'
  | 'pre_exigencia'
  | 'bloqueio'
  | 'conf_visual'
  | 'nao_analisado';

export interface PreQualificacaoFilaResumoDTO {
  motorVersao?: number;
  recepcaoProcessoId: number;
  numeroProtocolo: string;
  roboAtualizadoEm: string | null;
  veredito: PreAnaliseVeredito;
  vereditoLabel: string;
  coberturaPct: number;
  coberturaFaixa: 'ALTA' | 'MEDIA' | 'BAIXA';
  criticos: number;
  atencao: number;
  ok: number;
  exigencias: number;
  atos: number;
  webriSemaforo: string | null;
  modelos7Ri: string[];
  executadoPorNome: string;
  geradoEm: string;
}

const STATUS_FINAIS_EXCLUIDOS_TRIAGEM = new Set([
  'HOMOLOGADO_PARA_WEBRI',
  'CONCLUIDO_WEBRI',
  'DEVOLVIDO_NOTA',
]);

export function resumirPreAnaliseParaFila(params: {
  recepcaoProcessoId: number;
  numeroProtocolo: string;
  roboAtualizadoEm: string | null | undefined;
  webriSemaforo: string | null | undefined;
  usuarioNome: string;
  analise: PreAnaliseResultadoDTO;
}): PreQualificacaoFilaResumoDTO {
  return {
    motorVersao: params.analise.motorVersao ?? PRE_ANALISE_MOTOR_VERSAO,
    recepcaoProcessoId: params.recepcaoProcessoId,
    numeroProtocolo: params.numeroProtocolo,
    roboAtualizadoEm: params.roboAtualizadoEm ?? null,
    veredito: params.analise.veredito,
    vereditoLabel: params.analise.vereditoLabel,
    coberturaPct: params.analise.nivelConfianca.percentual,
    coberturaFaixa: params.analise.nivelConfianca.faixa,
    criticos: params.analise.contadores.criticos,
    atencao: params.analise.contadores.atencao,
    ok: params.analise.contadores.ok,
    exigencias: params.analise.exigenciasSugeridas.length,
    atos: params.analise.contadores.atos,
    webriSemaforo: params.webriSemaforo ?? null,
    modelos7Ri: params.analise.modelos7RiVinculados,
    executadoPorNome: params.usuarioNome,
    geradoEm: params.analise.geradoEm,
  };
}

export function preQualificacaoVereditoMeta(
  veredito: PreAnaliseVeredito,
): {
  shortLabel: string;
  badgeClass: string;
  dotClass: string;
  tooltipBase: string;
} {
  switch (veredito) {
    case 'APTO_PARA_REVISAO':
      return {
        shortLabel: 'Apto',
        badgeClass:
          'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300',
        dotClass: 'bg-emerald-500',
        tooltipBase: 'Sugestão automática sem divergências críticas — exige validação final do escrevente autorizado.',
      };
    case 'BLOQUEIO_PRIORIDADE_OU_ONUS':
      return {
        shortLabel: 'Exigência',
        badgeClass:
          'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-500/35 dark:bg-amber-500/15 dark:text-amber-200',
        dotClass: 'bg-amber-500',
        tooltipBase: 'Pendências de prioridade, ônus ou disponibilidade detectadas — confira a observação em Validação Final Rápida.',
      };
    case 'PENDENTE_CONFERENCIA_VISUAL':
      return {
        shortLabel: 'Exigência',
        badgeClass:
          'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-200',
        dotClass: 'bg-amber-500',
        tooltipBase: 'Exige conferência visual direta do PDF original e da imagem .KEN.',
      };
    case 'EXIGENCIAS_DETECTADAS':
    default:
      return {
        shortLabel: 'Exigência',
        badgeClass:
          'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-200',
        dotClass: 'bg-amber-500',
        tooltipBase: 'Possíveis exigências detectadas automaticamente — revise antes de emitir Nota Devolutiva.',
      };
  }
}

/**
 * Proteção de coerência para exibição/filtro na Fila (Motor v9):
 * não exibe `Apto` se o robô SiplanIA ainda não concluiu a leitura do protocolo.
 * A flag genérica `dataLimiteTemPendencia` não rebaixa mais o veredito.
 */
export function resolverVereditoEfetivoFila(
  resumo: PreQualificacaoFilaResumoDTO | null | undefined,
  item: { dataLimiteTemPendencia?: boolean; roboStatus?: string | null },
): PreAnaliseVeredito | null {
  if (!resumo) return null;
  if (
    resumo.veredito === 'APTO_PARA_REVISAO' &&
    classifyRoboStatusBucket(item.roboStatus) !== 'concluido'
  ) {
    return 'PENDENTE_CONFERENCIA_VISUAL';
  }
  return resumo.veredito;
}

export function classificarFiltroPreQualificacao(
  resumo: PreQualificacaoFilaResumoDTO | null | undefined,
): Exclude<FiltroPreQualificacaoFila, 'todos'> {
  if (!resumo) return 'nao_analisado';
  switch (resumo.veredito) {
    case 'APTO_PARA_REVISAO':
      return 'pre_apto';
    case 'BLOQUEIO_PRIORIDADE_OU_ONUS':
      return 'bloqueio';
    case 'PENDENTE_CONFERENCIA_VISUAL':
      return 'conf_visual';
    case 'EXIGENCIAS_DETECTADAS':
    default:
      return 'pre_exigencia';
  }
}

export function isPreQualificacaoDesatualizada(
  resumo: PreQualificacaoFilaResumoDTO | null | undefined,
  roboAtualizadoEmAtual: string | null | undefined,
  dataUltimaReentrada?: string | null,
): boolean {
  if (!resumo) return false;
  if (
    typeof resumo.motorVersao === 'number' &&
    resumo.motorVersao < PRE_ANALISE_MOTOR_VERSAO
  ) {
    return true;
  }
  if (dataUltimaReentrada) {
    const reentradaMs = Date.parse(dataUltimaReentrada);
    const geradoMs = resumo.geradoEm ? Date.parse(resumo.geradoEm) : Number.NaN;
    if (Number.isFinite(reentradaMs) && (!Number.isFinite(geradoMs) || reentradaMs > geradoMs)) {
      return true;
    }
  }
  if (!roboAtualizadoEmAtual) return false;
  if (!resumo.roboAtualizadoEm) return true;
  return resumo.roboAtualizadoEm !== roboAtualizadoEmAtual;
}

export interface ContingenciaErroRoboResult {
  elegivel: boolean;
  etapaFalha: string | null;
  motivoCurto: string;
  detalhe: string;
}

/**
 * Avalia se um protocolo cujo robô SiplanIA falhou/expirou pode ser qualificado
 * integralmente em contingência pelo próprio FIORIX (100% Read-Only), por já
 * possuir OCR, resumo do título e matrícula(s) disponíveis.
 */
export function avaliarContingenciaErroRoboSiplanIa(
  item: Pick<
    QualificacaoProcessoFilaDTO,
    'roboStatus' | 'temResumoEscritura' | 'matriculas' | 'roboFalha'
  > & { temDocumentos?: boolean },
): ContingenciaErroRoboResult {
  if (classifyRoboStatusBucket(item.roboStatus) !== 'erro') {
    return {
      elegivel: false,
      etapaFalha: null,
      motivoCurto: '',
      detalhe: '',
    };
  }

  const temInsumosBase =
    Boolean(item.temResumoEscritura) &&
    Array.isArray(item.matriculas) &&
    item.matriculas.length > 0 &&
    item.temDocumentos !== false;

  if (!temInsumosBase) {
    return {
      elegivel: false,
      etapaFalha: item.roboFalha?.etapaDetalhe || item.roboFalha?.etapa || null,
      motivoCurto: 'Insumos incompletos',
      detalhe:
        'Falta resumo do título, documentos ou matrícula vinculada para qualificação em contingência.',
    };
  }

  const macroUpper = String(item.roboFalha?.etapa || '').trim().toUpperCase();
  const detUpper = String(item.roboFalha?.etapaDetalhe || '').trim().toUpperCase();
  const etapaCombinada = `${macroUpper} ${detUpper}`.trim();

  const falhaEmExtracaoBase =
    /(^|[\s_(])(DOCUMENTOS_PERSISTIDOS|DOCUMENTOS|OCR|RESUMO_GERADO|RESUMO|RESOLVER_MATRICULA)([\s_)]|$)/.test(
      etapaCombinada,
    );
  const falhaPosExtracao =
    !etapaCombinada ||
    /EXAME_E_ATOS|MATRICULA_REFERENCIA|ATOS_REGISTRO|NOTA/.test(etapaCombinada);

  if (falhaEmExtracaoBase || !falhaPosExtracao) {
    return {
      elegivel: false,
      etapaFalha: item.roboFalha?.etapaDetalhe || item.roboFalha?.etapa || null,
      motivoCurto: 'Falha antes da extração',
      detalhe:
        'A falha ocorreu antes da conclusão do OCR/Resumo/Matrícula. Confira os PDFs originais ou solicite reprocessamento no SiplanIA.',
    };
  }

  return {
    elegivel: true,
    etapaFalha: item.roboFalha?.etapaDetalhe || item.roboFalha?.etapa || 'EXAME_E_ATOS',
    motivoCurto: 'Pronto no FIORIX (contingência)',
    detalhe:
      'OCR, resumo do título e matrícula já concluídos — qualifique, redija atos (200 prompts) ou gere Nota Devolutiva diretamente no FIORIX.',
  };
}

const FASES_WEBRI_EXCLUIDAS_TRIAGEM = new Set([
  'AGUARDANDO_PAGAMENTO',
  'DEPOSITO_COBERTO',
  'REGISTRADO',
  'DEVOLVIDO',
  'ENCERRADO_WEBRI',
]);

export function selecionarCandidatosTriagemLote(params: {
  fila: readonly QualificacaoProcessoFilaDTO[];
  dossiesPorProcesso: Readonly<
    Record<
      number,
      { statusCanonico?: string | null; ultimaAtividadeEm?: string | null } | undefined
    >
  >;
  preQualPorProcesso: Readonly<Record<number, PreQualificacaoFilaResumoDTO | undefined>>;
  webriWorkflowPorProtocolo?: Readonly<Record<string, { faseCodigo?: string | null } | undefined>>;
  ocultarCertidoes?: boolean;
  reprocessarTodos?: boolean;
  incluirPreRoboAguardando?: boolean;
  maxItens?: number;
}): QualificacaoProcessoFilaDTO[] {
  const maxItens = Math.max(1, Math.min(50, params.maxItens ?? 25));
  const out: QualificacaoProcessoFilaDTO[] = [];

  for (const item of params.fila) {
    const bucket = classifyRoboStatusBucket(item.roboStatus);
    const podeContingencia =
      bucket === 'erro' && avaliarContingenciaErroRoboSiplanIa(item).elegivel;
    const podePreRobo =
      Boolean(params.incluirPreRoboAguardando) &&
      (bucket === 'aguardando' ||
        String(item.roboStatus || '').toLowerCase().includes('contingencia'));
    if (bucket !== 'concluido' && !podeContingencia && !podePreRobo) continue;
    if (
      params.ocultarCertidoes &&
      /^certid[aã]o\b/i.test((item.naturezaDescricao || '').trim())
    ) {
      continue;
    }

    const dossieRef = params.dossiesPorProcesso[item.id];
    const dossieStatus = String(dossieRef?.statusCanonico || '').toUpperCase();
    const reentradaAberta = isReentradaAbertaAposDossie({
      statusCanonico: dossieRef?.statusCanonico,
      webriSituacao: item.webriResumo?.situacao,
      webriDataUltimaReentrada: item.webriResumo?.dataUltimaReentrada,
      dossieUltimaAtividadeEm: dossieRef?.ultimaAtividadeEm,
    });
    if (STATUS_FINAIS_EXCLUIDOS_TRIAGEM.has(dossieStatus) && !reentradaAberta) continue;

    const sitWebri = String(item.webriResumo?.situacao || '').trim().toUpperCase();
    const faseWebriResumo = String(item.webriResumo?.faseOperacionalWebri || '').trim().toUpperCase();
    if (
      (sitWebri && SITUACOES_WEBRI_FINALIZADAS_SEM_IA.has(sitWebri)) ||
      (faseWebriResumo && SITUACOES_WEBRI_FINALIZADAS_SEM_IA.has(faseWebriResumo))
    ) {
      continue;
    }

    if (params.webriWorkflowPorProtocolo) {
      const protoKey = String(item.numeroProtocoloExterno || item.protocoloLocal || '').replace(
        /\D+/g,
        '',
      );
      const webriFase = protoKey
        ? String(params.webriWorkflowPorProtocolo[protoKey]?.faseCodigo || '').toUpperCase()
        : '';
      if (webriFase && FASES_WEBRI_EXCLUIDAS_TRIAGEM.has(webriFase)) continue;
    }

    if (!params.reprocessarTodos) {
      const existente = params.preQualPorProcesso[item.id];
      if (
        existente &&
        !isPreQualificacaoDesatualizada(
          existente,
          item.roboAtualizadoEm,
          item.webriResumo?.dataUltimaReentrada,
        )
      ) {
        continue;
      }
    }

    out.push(item);
    if (out.length >= maxItens) break;
  }

  return out;
}
