/**
 * Motor puro do Redator Multi-Ato do 7º Oficial de Registro de Imóveis de São Paulo (Fase 2).
 *
 * Browser + Server safe (não importa Prisma nem módulos `node:*`).
 * Responsável por:
 *  - Mapear negócios jurídicos aos 200 Prompts Mestres de `fiorix_ia.ia_prompt_ato_7ri`;
 *  - Planejar todos os atos do protocolo na ordem legal (Av. prévias -> R. principal -> R. garantia);
 *  - Detectar templates quebrados do SiplanIA e atos faltantes no modo Pré-WebRI;
 *  - Montar o contexto factual objetivo + `MinutaLintContext7Ri`;
 *  - Normalizar minutas pós-LLM, extrair marcadores `[NÃO INFORMADO:]` / `[PENDÊNCIA DE ANÁLISE:]`
 *    e converter para `RtfAtoEntry7Ri` pronto para o Editor WebRI (`SPEDT0004`).
 */

import {
  formatAtoMetadata,
  isTemplateIncompletoSiplania,
  parseAtoRichText,
  resolverNomeAtoSrei,
  resolverSequenciaAtosComWebri,
} from './ato-rtf-parser';
import type {
  QualificacaoContraditorioWebriDTO,
  QualificacaoDossieDTO,
} from './connector-bridge';
import type { LinterResult7Ri, MinutaLintContext7Ri } from './linter-7ri';
import { extrairExtratoContraditorio } from './partes-extrato-parser';
import { perguntaExameIndicaAverbacaoConcreta } from './pre-analise-engine';
import type { RtfAtoEntry7Ri } from './rtf-generator-7ri';

export type OrigemAtoPlanejado7Ri =
  | 'SIPLANIA_EXISTENTE'
  | 'EXAME_AVERBACAO_PREVIA'
  | 'INFERIDO_TITULO_PRE_WEBRI';

export interface AtoPlanejado7RiDTO {
  chaveLocal: string;
  atoSiplaniaId: number | null;
  ordem: number;
  tipoAto: 'REGISTRO' | 'AVERBACAO';
  codigoPrevisto: string;
  matricula: string | null;
  nomeNegocio: string;
  motivo: string;
  origem: OrigemAtoPlanejado7Ri;
  templateIncompletoOriginal: boolean;
  promptSlugPreferido: string | null;
  termoBuscaPrompt: string;
}

export interface AtoGerado7RiDTO {
  chaveLocal: string;
  atoSiplaniaId: number | null;
  ordem: number;
  tipoAto: 'REGISTRO' | 'AVERBACAO';
  codigoPrevisto: string;
  matricula: string | null;
  nomeNegocio: string;
  motivo: string;
  origem: OrigemAtoPlanejado7Ri;
  promptSlugUtilizado: string | null;
  promptNomeUtilizado: string | null;
  codigoItn004: string | null;
  modeloLlm: string;
  textoMinuta: string;
  rtfPronto: string;
  linter: LinterResult7Ri;
  pendenciasMarcadas: string[];
  naoInformadosMarcados: string[];
  geradoEm: string;
}

export interface ResultadoRedacaoMultiAto7RiDTO {
  atosGerados: AtoGerado7RiDTO[];
  planoTotal: AtoPlanejado7RiDTO[];
  modeloPrincipal: string;
  promptsUtilizados: string[];
  scoreMedioLinter: number;
  duracaoMs: number;
  geradoEm: string;
}

function foldPt(raw: string | null | undefined): string {
  return String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function pad2(n: number): string {
  return String(Math.max(1, Math.trunc(n))).padStart(2, '0');
}

function formatDateBrSimple(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const s = String(raw).trim();
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[3]}/${iso[2]}/${iso[1]}`;
  if (/^\d{2}\/\d{2}\/\d{4}$/.test(s)) return s;
  return null;
}

/**
 * Mapeia o nome do ato/negócio jurídico ao slug exato dos 200 Prompts Mestres em `fiorix_ia.ia_prompt_ato_7ri`.
 * Quando não houver slug exato mapeado, retorna `null` para acionar busca FTS/vetorial no acervo.
 */
export function resolverSlugPrompt7Ri(
  nomeNegocio: string | null | undefined,
  tipoAto: 'REGISTRO' | 'AVERBACAO',
): string | null {
  const f = foldPt(nomeNegocio);
  if (!f) return null;

  // Cancelamentos / extinções (sempre checar ANTES dos atos constitutivos!)
  if (/(extincao|cancelamento|baixa|quitacao).*(alienacao fiduciaria|\baf\b)/.test(f)) {
    return '15-extincao-alienacao-fiduciaria';
  }
  if (/(extincao|cancelamento|baixa|quitacao).*hipoteca/.test(f)) {
    return '17-extincao-de-hipoteca';
  }
  if (/(extincao|cancelamento).*usufruto/.test(f)) {
    return '10-cancelamento-usufruto';
  }

  // Alienação fiduciária / garantias
  if (/leilao negativo/.test(f)) {
    return '19-leilao-negativo-quitacao-divida';
  }
  if (/consolidacao.*(propriedade|fiduciaria)/.test(f)) {
    return '18-consolidacao-propriedade-fiducaria';
  }
  if (/alienacao fiduciaria/.test(f)) {
    return '14-alienacao-fiduciaria';
  }
  if (/\bhipoteca\b/.test(f)) {
    return '28-hipoteca';
  }

  // Transmissões e aquisições principais
  if (/(compra e venda|venda e compra)/.test(f)) {
    return '00-compra-e-venda';
  }
  if (/partilha.*(obito|sucessao|causa mortis|arrolamento|inventario)|\bpartilha\b/.test(f)) {
    return '23-partilha-por-obito';
  }
  if (/\bdoacao\b/.test(f)) {
    return '24-doacao';
  }
  if (/dacao em pagamento/.test(f)) {
    return '25-dacao-em-pagamento';
  }
  if (/integralizacao.*capital|conferencia de bens/.test(f)) {
    return '26-integralizacao-de-capital-social';
  }

  // Averbações cadastrais do imóvel
  if (/(contribuinte|\bsql\b|cadastro do imovel|iptu)/.test(f)) {
    return '01-alteracao-cadastro-contribuintes';
  }
  if (/(logradouro|denominacao de rua|mudanca de nome de rua)/.test(f)) {
    return '02b-alteracao-do-logradouro';
  }
  if (/(endereco|numeracao predial|dados do imovel)/.test(f)) {
    return '02-alteracao-dados-imovel-endereco';
  }
  if (/demolicao/.test(f)) {
    return '12-demolicao';
  }
  if (/reforma/.test(f)) {
    return '13b-reforma';
  }
  if (/(construcao|edificacao|habite-se|auto de conclusao)/.test(f)) {
    return '13a-construcao';
  }

  // Estado civil e qualificação subjetiva
  if (/dissolucao.*uniao estavel/.test(f)) {
    return '04c-dissolucao-de-uniao-estavel';
  }
  if (/uniao estavel.*sem comunicacao/.test(f)) {
    return '04b-uniao-estavel-sem-comunicacao-de-bens';
  }
  if (/uniao estavel/.test(f)) {
    return '04a-uniao-estavel-com-comunicacao-de-bens';
  }
  if (/casamento.*sem comunicacao|separacao total|separacao obrigatoria/.test(f)) {
    return '03b-casamento-sem-comunicacao-de-bens';
  }
  if (/casamento/.test(f)) {
    return '03a-casamento-com-comunicacao-de-bens';
  }
  if (/divorcio/.test(f)) {
    return '05a-divorcio';
  }
  if (/separacao/.test(f)) {
    return '05b-separacao';
  }
  if (/(obito|viuvez|falecimento)/.test(f)) {
    return '07-viuvez';
  }
  if (/(documentos pessoais|\brg\b|\bcpf\b|\brne\b|qualificacao pessoa fisica|retificacao de nome)/.test(f)) {
    return '08-documentos-pessoais-rg-cpf-rne';
  }

  // Fallback para averbação/registro quando não mapeado explicitamente
  return tipoAto === 'AVERBACAO' ? null : null;
}

function extrairMaiorSequencia(
  dossie: QualificacaoDossieDTO,
  contraditorioWebri: QualificacaoContraditorioWebriDTO | null | undefined,
): number {
  let maxWebriRegistrado: number | null = null;
  if (contraditorioWebri) {
    for (const m of contraditorioWebri.matriculas) {
      const ehMinutaSemRegistro = !m.ultimaDataAtoWebri && Boolean(m.ultimaDataDigitacaoWebri);
      if (
        !ehMinutaSemRegistro &&
        typeof m.ultimoSeqAtoWebri === 'number' &&
        Number.isFinite(m.ultimoSeqAtoWebri) &&
        m.ultimoSeqAtoWebri >= 0
      ) {
        if (maxWebriRegistrado === null || m.ultimoSeqAtoWebri > maxWebriRegistrado) {
          maxWebriRegistrado = Math.trunc(m.ultimoSeqAtoWebri);
        }
      }
    }
  }
  // Quando o SRVSQL\WEBRI ao vivo informa o último ato efetivamente registrado (DataAto != null),
  // ele prevalece sobre sequências poluídas do SiplanIA (ex.: rascunho 110 R. sem registro).
  if (maxWebriRegistrado !== null) {
    return maxWebriRegistrado;
  }

  let maxSeq = 0;
  for (const m of dossie.matriculas) {
    if (typeof m.ultimoAtoSequencia === 'number' && m.ultimoAtoSequencia > maxSeq) {
      maxSeq = m.ultimoAtoSequencia;
    }
    if (typeof m.ultimoAtoSequenciaWebri === 'number' && m.ultimoAtoSequenciaWebri > maxSeq) {
      maxSeq = m.ultimoAtoSequenciaWebri;
    }
  }
  if (contraditorioWebri) {
    for (const m of contraditorioWebri.matriculas) {
      if (typeof m.ultimoSeqAtoSiplania === 'number' && m.ultimoSeqAtoSiplania > maxSeq) {
        maxSeq = m.ultimoSeqAtoSiplania;
      }
    }
  }
  for (const a of dossie.atos) {
    const n = Number.parseInt(String(a.sequencia || '').replace(/\D+/g, ''), 10);
    if (Number.isFinite(n) && n > maxSeq) maxSeq = n;
  }
  return maxSeq;
}

function inferirNomeAverbacaoDaPergunta(perguntaTitulo: string | null, respostaIa: string | null): {
  nome: string;
  motivo: string;
} {
  const txt = foldPt(`${perguntaTitulo || ''} ${respostaIa || ''}`);
  if (/(casamento|estado civil)/.test(txt)) {
    return {
      nome: 'Casamento / alteração de estado civil',
      motivo: 'Averbação prévia para adequação subjetiva e continuidade (LRP arts. 167 II 5 e 195).',
    };
  }
  if (/divorcio/.test(txt)) {
    return {
      nome: 'Divórcio',
      motivo: 'Averbação prévia de dissolução do vínculo conjugal.',
    };
  }
  if (/(obito|falecimento|viuvez)/.test(txt)) {
    return {
      nome: 'Óbito / viuvez',
      motivo: 'Averbação prévia de falecimento de titular/cônjuge.',
    };
  }
  if (/(contribuinte|\bsql\b|iptu)/.test(txt)) {
    return {
      nome: 'Alteração de cadastro do imóvel (contribuinte/SQL)',
      motivo: 'Atualização cadastral municipal para especialidade objetiva (LRP art. 176).',
    };
  }
  if (/(endereco|numeracao|logradouro)/.test(txt)) {
    return {
      nome: 'Alteração de dados do imóvel / endereço',
      motivo: 'Atualização de logradouro ou numeração predial conforme certidão municipal.',
    };
  }
  if (/(rg|cpf|nome|qualificacao)/.test(txt)) {
    return {
      nome: 'Alteração de dados de qualificação pessoal (RG/CPF)',
      motivo: 'Complementação/atualização documental para especialidade subjetiva.',
    };
  }
  return {
    nome: (perguntaTitulo || 'Averbação prévia indicada no exame').slice(0, 120),
    motivo: 'Averbação prévia sinalizada na conferência do título.',
  };
}

function detectarIndicioAlienacaoFiduciariaNoDossie(
  dossie: QualificacaoDossieDTO,
  extratoNegociosTexto: string,
): boolean {
  const cabecalho = foldPt(`${dossie.processo.naturezaDescricao || ''} ${extratoNegociosTexto}`);
  const combinedRaw = foldPt(
    `${dossie.processo.naturezaDescricao || ''} ${extratoNegociosTexto} ${JSON.stringify(
      dossie.processo.resumoEscrituraJson ?? '',
    ).slice(0, 8000)}`,
  );
  // Remove expressões que geram falso positivo (ex.: "SEM FINANCIAMENTO, COM ... FUNDO DE GARANTIA ... - FGTS")
  const sanitizado = combinedRaw
    .replace(/fundo de garantia(?: do tempo de servico)?/g, 'fgts')
    .replace(/sem\s+alienacao\s+fiduciaria/g, '')
    .replace(/sem\s+garantia\s+fiduciaria/g, '')
    .replace(/sem\s+financiamento/g, '');

  const temMencaoExplicitaAf =
    /(alienacao fiduciaria|9\.514|9514\/97|credor fiduciario|devedor fiduciante|propriedade resoluvel|leilao publico)/.test(
      sanitizado,
    );
  const temFinanciamentoComGarantia =
    /financiamento\s+(?:imobiliario|habitacional|bancario|sfh|sfi)?\s*(?:com|mediante|sob)\s+garantia\s+(?:fiduciaria|real|de alienacao fiduciaria)/.test(
      sanitizado,
    );

  if (/\bsem financiamento\b/.test(cabecalho) && !temMencaoExplicitaAf) {
    return false;
  }

  return temMencaoExplicitaAf || temFinanciamentoComGarantia;
}

/**
 * Planeja todos os atos registrais do protocolo na ordem legal:
 *  1) Averbações prévias do exame (quando ainda não existem em `dossie.atos`);
 *  2) Atos já existentes em `dossie.atos` (preservando ordem e detectando template quebrado SiplanIA);
 *  3) Atos principais inferidos em modo Pré-WebRI (ex.: `dossie.atos = []` ou Compra e Venda sem Alienação Fiduciária).
 */
export function planejarAtosDoProtocolo7Ri(params: {
  dossie: QualificacaoDossieDTO;
  contraditorioWebri?: QualificacaoContraditorioWebriDTO | null;
}): AtoPlanejado7RiDTO[] {
  const { dossie, contraditorioWebri } = params;
  const extrato = extrairExtratoContraditorio(dossie.processo.resumoEscrituraJson, dossie.atos);
  const matriculaPrincipal =
    dossie.matriculas[0]?.numeroMatricula ||
    dossie.processo.matriculas[0] ||
    null;

  const baseSeqExistente = extrairMaiorSequencia(dossie, contraditorioWebri);
  const resolucaoSeq = resolverSequenciaAtosComWebri(dossie.atos, {
    matriculasWebri: contraditorioWebri?.matriculas ?? null,
    minutasProtocoloWebri: contraditorioWebri?.protocoloAtual?.minutasEmDigitacao ?? null,
    matriculaFallback: matriculaPrincipal,
  });
  let maxSeqAtribuida = baseSeqExistente;
  for (const res of Object.values(resolucaoSeq)) {
    const n = res.sequenciaEfetiva ? Number.parseInt(res.sequenciaEfetiva, 10) : NaN;
    if (Number.isFinite(n) && n > maxSeqAtribuida) maxSeqAtribuida = n;
  }
  let nextSeq = maxSeqAtribuida + 1;

  const protocoloRealDigitos = String(
    dossie.processo.numeroProtocoloExterno || dossie.processo.protocoloLocal || '',
  ).replace(/\D+/g, '');

  const existentesKeys = new Set<string>();
  const atosExistentes: AtoPlanejado7RiDTO[] = dossie.atos.map((ato, idx) => {
    const resSeq = resolucaoSeq[ato.id];
    const meta = formatAtoMetadata(
      resSeq?.sequenciaEfetiva ? { ...ato, sequencia: resSeq.sequenciaEfetiva } : ato,
    );
    const tipoAto: 'REGISTRO' | 'AVERBACAO' =
      meta.tipoRotulo === 'Averbação' ? 'AVERBACAO' : 'REGISTRO';
    const nomeNegocio =
      resolverNomeAtoSrei(
        ato.sreiAtoCatalogoId,
        extrato.negocios[idx]?.nome ?? null,
      ) || (tipoAto === 'AVERBACAO' ? 'Averbação' : 'Registro');
    const rawText = ato.ultimaVersaoTexto || ato.notaRegistroTexto || '';
    let templateIncompletoOriginal = isTemplateIncompletoSiplania(rawText);
    if (!templateIncompletoOriginal && protocoloRealDigitos && rawText) {
      const plainText = parseAtoRichText(rawText).plainText || '';
      const prenMatch = plainText.match(/PRENOTA[ÇC][ÃA]O\s*n[º°o]?\s*(\d{4,9})/i);
      if (prenMatch && prenMatch[1] !== protocoloRealDigitos) {
        templateIncompletoOriginal = true;
      }
    }
    const promptSlugPreferido = resolverSlugPrompt7Ri(nomeNegocio, tipoAto);
    existentesKeys.add(foldPt(nomeNegocio));
    if (promptSlugPreferido) existentesKeys.add(promptSlugPreferido);

    return {
      chaveLocal: `ato-siplania-${ato.id}`,
      atoSiplaniaId: ato.id,
      ordem: idx + 1,
      tipoAto,
      codigoPrevisto: meta.codigoAto,
      matricula: meta.matriculaNumero || matriculaPrincipal,
      nomeNegocio,
      motivo:
        tipoAto === 'AVERBACAO'
          ? 'Averbação vinculada ao título para atualização/publicidade da matrícula.'
          : 'Ato principal de constituição ou transmissão de direito real conforme o título.',
      origem: 'SIPLANIA_EXISTENTE',
      templateIncompletoOriginal,
      promptSlugPreferido,
      termoBuscaPrompt: nomeNegocio,
    };
  });

  const averbacoesPrevias: AtoPlanejado7RiDTO[] = [];
  const perguntasAv = (dossie.exameMaisRecente?.perguntas ?? []).filter(
    (p) => p.gerarAverbacao && perguntaExameIndicaAverbacaoConcreta(p.respostaIa),
  );
  for (let i = 0; i < perguntasAv.length; i += 1) {
    const p = perguntasAv[i];
    const inf = inferirNomeAverbacaoDaPergunta(p.perguntaTitulo, p.respostaIa);
    const slug = resolverSlugPrompt7Ri(inf.nome, 'AVERBACAO');
    if ((slug && existentesKeys.has(slug)) || existentesKeys.has(foldPt(inf.nome))) {
      continue;
    }
    if (slug) existentesKeys.add(slug);
    existentesKeys.add(foldPt(inf.nome));

    const seqNum = nextSeq;
    nextSeq += 1;
    averbacoesPrevias.push({
      chaveLocal: `av-previa-${p.id ?? i}`,
      atoSiplaniaId: null,
      ordem: 0,
      tipoAto: 'AVERBACAO',
      codigoPrevisto: `Av. ${pad2(seqNum)}`,
      matricula: matriculaPrincipal,
      nomeNegocio: inf.nome,
      motivo: inf.motivo,
      origem: 'EXAME_AVERBACAO_PREVIA',
      templateIncompletoOriginal: true,
      promptSlugPreferido: slug,
      termoBuscaPrompt: inf.nome,
    });
  }

  const inferidosPreWebri: AtoPlanejado7RiDTO[] = [];
  const negociosTexto = extrato.negocios.map((n) => n.nome).join(' | ');
  const naturezaFold = foldPt(`${dossie.processo.naturezaDescricao || ''} ${negociosTexto}`);
  const temAfNoDossie = atosExistentes.some(
    (a) =>
      a.promptSlugPreferido === '14-alienacao-fiduciaria' ||
      /alienacao fiduciaria/.test(foldPt(a.nomeNegocio)),
  );
  const temCvNoDossie = atosExistentes.some(
    (a) =>
      a.promptSlugPreferido === '00-compra-e-venda' ||
      /(compra e venda|venda e compra)/.test(foldPt(a.nomeNegocio)),
  );

  // Modo Pré-WebRI: quando o SiplanIA ainda não criou atos no `ato_processo`
  if (atosExistentes.length === 0) {
    if (/(partilha|arrolamento|inventario)/.test(naturezaFold)) {
      const seqNum = nextSeq;
      nextSeq += 1;
      inferidosPreWebri.push({
        chaveLocal: 'prewebri-partilha',
        atoSiplaniaId: null,
        ordem: 0,
        tipoAto: 'REGISTRO',
        codigoPrevisto: `R. ${pad2(seqNum)}`,
        matricula: matriculaPrincipal,
        nomeNegocio: 'Partilha por óbito',
        motivo: 'Transmissão causa mortis conforme formal/escritura de partilha.',
        origem: 'INFERIDO_TITULO_PRE_WEBRI',
        templateIncompletoOriginal: true,
        promptSlugPreferido: '23-partilha-por-obito',
        termoBuscaPrompt: 'Partilha por óbito',
      });
    } else if (/doacao/.test(naturezaFold)) {
      const seqNum = nextSeq;
      nextSeq += 1;
      inferidosPreWebri.push({
        chaveLocal: 'prewebri-doacao',
        atoSiplaniaId: null,
        ordem: 0,
        tipoAto: 'REGISTRO',
        codigoPrevisto: `R. ${pad2(seqNum)}`,
        matricula: matriculaPrincipal,
        nomeNegocio: 'Doação',
        motivo: 'Transmissão gratuita de domínio conforme escritura/instrumento de doação.',
        origem: 'INFERIDO_TITULO_PRE_WEBRI',
        templateIncompletoOriginal: true,
        promptSlugPreferido: '24-doacao',
        termoBuscaPrompt: 'Doação',
      });
    } else if (/dacao em pagamento/.test(naturezaFold)) {
      const seqNum = nextSeq;
      nextSeq += 1;
      inferidosPreWebri.push({
        chaveLocal: 'prewebri-dacao',
        atoSiplaniaId: null,
        ordem: 0,
        tipoAto: 'REGISTRO',
        codigoPrevisto: `R. ${pad2(seqNum)}`,
        matricula: matriculaPrincipal,
        nomeNegocio: 'Dação em pagamento',
        motivo: 'Transmissão de domínio para extinção de obrigação.',
        origem: 'INFERIDO_TITULO_PRE_WEBRI',
        templateIncompletoOriginal: true,
        promptSlugPreferido: '25-dacao-em-pagamento',
        termoBuscaPrompt: 'Dação em pagamento',
      });
    } else if (/(extincao|cancelamento).*alienacao fiduciaria/.test(naturezaFold)) {
      const seqNum = nextSeq;
      nextSeq += 1;
      inferidosPreWebri.push({
        chaveLocal: 'prewebri-ext-af',
        atoSiplaniaId: null,
        ordem: 0,
        tipoAto: 'AVERBACAO',
        codigoPrevisto: `Av. ${pad2(seqNum)}`,
        matricula: matriculaPrincipal,
        nomeNegocio: 'Extinção de alienação fiduciária',
        motivo: 'Cancelamento da propriedade fiduciária mediante termo de quitação.',
        origem: 'INFERIDO_TITULO_PRE_WEBRI',
        templateIncompletoOriginal: true,
        promptSlugPreferido: '15-extincao-alienacao-fiduciaria',
        termoBuscaPrompt: 'Extinção de alienação fiduciária',
      });
    } else if (/(compra e venda|venda e compra|escritura|instrumento particular)/.test(naturezaFold) || !temCvNoDossie) {
      const seqNum = nextSeq;
      nextSeq += 1;
      inferidosPreWebri.push({
        chaveLocal: 'prewebri-cv',
        atoSiplaniaId: null,
        ordem: 0,
        tipoAto: 'REGISTRO',
        codigoPrevisto: `R. ${pad2(seqNum)}`,
        matricula: matriculaPrincipal,
        nomeNegocio: 'Compra e venda',
        motivo: 'Transmissão onerosa de propriedade imobiliária conforme o título.',
        origem: 'INFERIDO_TITULO_PRE_WEBRI',
        templateIncompletoOriginal: true,
        promptSlugPreferido: '00-compra-e-venda',
        termoBuscaPrompt: 'Compra e venda',
      });
    }
  }

  // Se houver indício inequívoco de Alienação Fiduciária sem o ato correspondente
  if (!temAfNoDossie && detectarIndicioAlienacaoFiduciariaNoDossie(dossie, negociosTexto)) {
    const seqNum = nextSeq;
    nextSeq += 1;
    inferidosPreWebri.push({
      chaveLocal: 'prewebri-af',
      atoSiplaniaId: null,
      ordem: 0,
      tipoAto: 'REGISTRO',
      codigoPrevisto: `R. ${pad2(seqNum)}`,
      matricula: matriculaPrincipal,
      nomeNegocio: 'Alienação fiduciária',
      motivo: 'Constituição de propriedade fiduciária em garantia (Lei nº 9.514/1997).',
      origem: 'INFERIDO_TITULO_PRE_WEBRI',
      templateIncompletoOriginal: true,
      promptSlugPreferido: '14-alienacao-fiduciaria',
      termoBuscaPrompt: 'Alienação fiduciária',
    });
  }

  // Se havia atos existentes no SiplanIA, mantém numeração das averbações prévias como "[PRÉVIA]" antes dos R.
  const combined = [...averbacoesPrevias, ...atosExistentes, ...inferidosPreWebri];
  return combined.map((item, idx) => ({
    ...item,
    ordem: idx + 1,
  }));
}

/**
 * Constrói o contexto factual objetivo (sem alucinação) para redação de um ato específico
 * e devolve o contexto determinístico para validação no `lintMinuta7Ri()`.
 */
export function montarContextoFactualRedacao7Ri(params: {
  dossie: QualificacaoDossieDTO;
  contraditorioWebri?: QualificacaoContraditorioWebriDTO | null;
  atoPlanejado: AtoPlanejado7RiDTO;
}): {
  contextoTexto: string;
  lintCtx: MinutaLintContext7Ri;
  protocoloExterno: string;
  dataProtocolo: string;
} {
  const { dossie, contraditorioWebri, atoPlanejado } = params;
  const extrato = extrairExtratoContraditorio(dossie.processo.resumoEscrituraJson, dossie.atos);
  const protocoloExterno =
    dossie.processo.numeroProtocoloExterno ||
    (dossie.processo.protocoloLocal ? String(dossie.processo.protocoloLocal) : String(dossie.processo.id));
  const dataProtocolo =
    formatDateBrSimple(contraditorioWebri?.protocoloAtual?.dtPrenotacao) ||
    formatDateBrSimple(dossie.processo.dataBaseProtocolo) ||
    '[DATA_PROTOCOLO]';

  let temRgNoTitulo = false;
  let fracaoIdealTransmitida: string | null = null;

  const linhasPartes: string[] = [];
  for (const p of extrato.partes) {
    if (p.polo === 'ato') continue;
    const docsList =
      Array.isArray(p.documentos) && p.documentos.length > 0
        ? p.documentos.map((d) => `${d.tipo || 'DOC'}: ${d.numero}`).join(', ')
        : p.documentoNumero
          ? `${p.documentoTipo || 'DOC'}: ${p.documentoNumero}`
          : 'não informado';
    if (/\bRG\b/i.test(docsList)) temRgNoTitulo = true;
    if (p.polo === 'transmitente' && p.percentual && !/^100(?:[.,]0+)?%?$/.test(p.percentual.trim())) {
      fracaoIdealTransmitida = p.percentual.trim();
    }
    linhasPartes.push(
      `- [${p.tipoParticipacao}] ${p.nome} | Docs: ${docsList}` +
        `${p.estadoCivil ? ` | Estado civil: ${p.estadoCivil}` : ''}` +
        `${p.regimeBens ? ` | Regime: ${p.regimeBens}` : ''}` +
        `${p.percentual ? ` | Fração: ${p.percentual}` : ''}`,
    );
  }

  const linhasTitulares: string[] = [];
  for (const mat of dossie.matriculas.slice(0, 3)) {
    for (const t of mat.titulares.slice(0, 8)) {
      const docs =
        Array.isArray(t.documentos) && t.documentos.length > 0
          ? t.documentos.map((d) => `${d.tipo || 'DOC'}: ${d.numero}`).join(', ')
          : t.documento
            ? `${t.tipoDocumento || 'DOC'}: ${t.documento}`
            : 'sem documento';
      linhasTitulares.push(
        `- Mat. ${mat.numeroMatricula}: ${t.nome || 'Sem nome'} (${docs})${t.percentual ? ` · ${t.percentual}` : ''}`,
      );
    }
  }

  const linhasVvr = dossie.vvrResultados
    .slice(0, 4)
    .map(
      (v) =>
        `- Mat. ${v.matricula || '?'} | SQL: ${v.numeroContribuinte || 'N/I'} | VVR: ${v.valorVenalReferencia || 'N/I'}${v.endereco ? ` | Endereço: ${v.endereco}` : ''}`,
    );

  const resumoObj =
    dossie.processo.resumoEscrituraJson &&
    typeof dossie.processo.resumoEscrituraJson === 'object' &&
    !Array.isArray(dossie.processo.resumoEscrituraJson)
      ? (dossie.processo.resumoEscrituraJson as Record<string, unknown>)
      : null;
  const textoTituloPreRobo =
    typeof resumoObj?._textoTituloTrecho === 'string' && resumoObj._textoTituloTrecho.trim()
      ? resumoObj._textoTituloTrecho.trim().slice(0, 5500)
      : '';
  const textoMatriculasBackup =
    typeof resumoObj?._textoMatriculasBackup === 'string' && resumoObj._textoMatriculasBackup.trim()
      ? resumoObj._textoMatriculasBackup.trim().slice(0, 3500)
      : '';

  const resumoBruto = dossie.processo.resumoEscrituraJson
    ? typeof dossie.processo.resumoEscrituraJson === 'string'
      ? dossie.processo.resumoEscrituraJson
      : JSON.stringify(dossie.processo.resumoEscrituraJson, (k, v) =>
          k === '_textoTituloTrecho' || k === '_textoMatriculasBackup' ? undefined : v,
        )
    : '';
  const resumoLimitado = resumoBruto.slice(0, 4200);

  const partesJaQualificadasNaMatricula = linhasTitulares.length > 0 && extrato.partes.some((t) => {
    if (t.polo !== 'transmitente') return false;
    const tName = foldPt(t.nome);
    return dossie.matriculas.some((m) =>
      m.titulares.some((mt) => mt.nome && foldPt(mt.nome) === tName),
    );
  });

  const contextoTexto = [
    `ATO SOLICITADO: ${atoPlanejado.codigoPrevisto} — ${atoPlanejado.tipoAto} — ${atoPlanejado.nomeNegocio}`,
    `MOTIVO REGISTRAL: ${atoPlanejado.motivo}`,
    `PROTOCOLO/PRENOTAÇÃO: ${protocoloExterno} de ${dataProtocolo}`,
    `MATRÍCULA ALVO: ${atoPlanejado.matricula || 'não informada'}`,
    `NATUREZA NO SISTEMA: ${dossie.processo.naturezaDescricao || 'não informada'}`,
    `VALOR DO NEGÓCIO (EXTRATO): ${extrato.valorNegocio || 'não informado'}`,
    '',
    'TITULARES ATUAIS NA MATRÍCULA (LV2 — REFERÊNCIA PARA "JÁ QUALIFICADO(S)"): ',
    linhasTitulares.join('\n') || '(nenhum titular estruturado carregado)',
    '',
    'PARTES DO TÍTULO (EXTRATO):',
    linhasPartes.join('\n') || '(nenhuma parte estruturada no extrato)',
    '',
    'DADOS FISCAIS / SQL / VVR:',
    linhasVvr.join('\n') || '(nenhuma consulta VVR disponível)',
    '',
    'RESUMO ESTRUTURADO DO TÍTULO (FONTE FACTUAL):',
    resumoLimitado || '(resumo do título indisponível — sinalize dados faltantes com [NÃO INFORMADO: ...])',
    ...(textoTituloPreRobo
      ? ['', 'TRECHO DIRETO DO TÍTULO EXTRAÍDO DO SRVFILES (PRÉ-ROBÔ):', textoTituloPreRobo]
      : []),
    ...(textoMatriculasBackup
      ? ['', 'OCR DA MATRÍCULA EM BACKUP LV2 (CONTINGÊNCIA):', textoMatriculasBackup]
      : []),
  ].join('\n');

  return {
    contextoTexto,
    lintCtx: {
      temRgNoTitulo,
      fracaoIdealTransmitida,
      partesJaQualificadasNaMatricula,
    },
    protocoloExterno,
    dataProtocolo,
  };
}

/**
 * Higieniza e padroniza o texto devolvido pelo modelo de IA para o padrão do 7º RI.
 */
export function normalizarMinutaPosLlm(
  textoBruto: string,
  atoPlanejado: AtoPlanejado7RiDTO,
  protocoloExterno: string,
  dataProtocolo: string,
): string {
  let txt = String(textoBruto || '')
    .replace(/\r\n/g, '\n')
    .replace(/^```(?:text|markdown|md|rtf)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  // Remove qualquer linha de selo digital inventada ou copiada
  txt = txt
    .split('\n')
    .filter((line) => !/^\s*selo\s*:/i.test(line))
    .join('\n')
    .trim();

  // Garante n° (grau) em PRENOTAÇÃO no cabeçalho
  txt = txt.replace(/PRENOTA[ÇC][ÃA]O\s+nº/gi, 'PRENOTAÇÃO n°');
  txt = txt.replace(/\(Aguardando\s+Registro\)/gi, '({registro_data_extenso})');

  // Garante cabeçalho oficial caso o modelo tenha omitido
  if (!/^(?:R\.|Av\.)\s*(?:\d{1,3}|XX)\s*,/im.test(txt)) {
    const header = `${atoPlanejado.codigoPrevisto}, em ({registro_data_extenso}) - (PRENOTAÇÃO n° ${protocoloExterno} de ${dataProtocolo}).`;
    txt = `${header}\n\n${txt}`;
  }

  return txt.trim();
}

/**
 * Extrai todos os marcadores `[NÃO INFORMADO: ...]` e `[PENDÊNCIA DE ANÁLISE: ...]` da minuta.
 */
export function extrairMarcadoresPendentesMinuta(texto: string): {
  naoInformados: string[];
  pendencias: string[];
} {
  const naoInformadosSet = new Set<string>();
  const pendenciasSet = new Set<string>();

  const niMatches = texto.match(/\[N[ÃA]O INFORMADO:\s*[^\]]+\]/gi) ?? [];
  for (const m of niMatches) naoInformadosSet.add(m.trim());

  const paMatches = texto.match(/\[PEND[ÊE]NCIA DE AN[ÁA]LISE:\s*[^\]]+\]/gi) ?? [];
  for (const m of paMatches) pendenciasSet.add(m.trim());

  return {
    naoInformados: Array.from(naoInformadosSet).slice(0, 20),
    pendencias: Array.from(pendenciasSet).slice(0, 20),
  };
}

/**
 * Converte uma minuta de texto plano/markdown para `RtfAtoEntry7Ri` compatível com `buildRtfDocument7Ri()`.
 */
export function converterMinutaParaRtfEntry(
  textoMinuta: string,
  meta?: {
    codigoAto?: string | null;
    tipoAto?: string | null;
    protocoloExterno?: string | null;
    dataProtocolo?: string | null;
  },
): RtfAtoEntry7Ri {
  const clean = String(textoMinuta || '').replace(/\r\n/g, '\n').trim();
  const lines = clean.split('\n').map((l) => l.trim()).filter(Boolean);

  let prefix: 'R.' | 'Av.' =
    foldPt(meta?.tipoAto).includes('averba') || /^av\./i.test(meta?.codigoAto || '')
      ? 'Av.'
      : 'R.';
  let avNum = String(meta?.codigoAto || '').replace(/\D+/g, '') || '01';
  let bodyLines = lines;

  const first = lines[0] ?? '';
  const hdrMatch = first.match(/^(R\.|Av\.)\s*(\d{1,3})\s*,/i);
  if (hdrMatch) {
    prefix = hdrMatch[1].toUpperCase() === 'AV.' ? 'Av.' : 'R.';
    avNum = hdrMatch[2].padStart(2, '0');
    bodyLines = lines.slice(1);
  }

  return {
    prefix,
    avNum,
    bodyMarkdown: bodyLines.join(' ').trim() || clean,
    protocoloExterno: meta?.protocoloExterno || null,
    dataProtocolo: meta?.dataProtocolo || null,
  };
}
