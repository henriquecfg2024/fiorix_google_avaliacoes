/**
 * Motor puro de Pré-Qualificação Assistida ("Analisar Título × Matrícula").
 *
 * Cruza de forma determinística:
 *  - Extrato de partes, imóveis e negócios do título (SiplanIA);
 *  - Titulares, ônus e indisponibilidades da matrícula (LV2);
 *  - Contraditório e prioridade em tempo real do SRVSQL\WEBRI;
 *  - Perguntas reprovadas/em atenção do Exame IA, pendências documentais e erros do robô/VVR.
 *
 * Browser + Server safe (não importa Prisma nem módulos `node:*`).
 * Não grava em `.KEN` e não substitui a aprovação final do escrevente qualificador.
 */

import { formatAtoMetadata } from '@/lib/qualificacao-registral/ato-rtf-parser';
import type {
  QualificacaoContraditorioWebriDTO,
  QualificacaoDossieDTO,
} from '@/lib/qualificacao-registral/connector-bridge';
import {
  FATORES_EXIGENCIA_META,
  type ExigenciaNotaDTO,
  type FatorExigenciaNota,
} from '@/lib/qualificacao-registral/dossie-workspace';
import type { FiorixIaChunkCitacaoDTO } from '@/lib/qualificacao-registral/fiorix-ia-corpus';
import { inferirFatorExigencia } from '@/lib/qualificacao-registral/modelos-nota-engine';
import { extrairExtratoContraditorio } from '@/lib/qualificacao-registral/partes-extrato-parser';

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
  | 'ROBO_SIPLANIA';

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
}

export interface PreAnaliseAtoSugeridoDTO {
  tipo: 'REGISTRO' | 'AVERBACAO';
  codigoPrevisto: string;
  matricula: string | null;
  descricao: string;
  motivo: string;
  origem: 'SIPLANIA' | 'EXAME_IA_AVERBACAO';
}

export interface PreAnaliseBaseDTO {
  veredito: PreAnaliseVeredito;
  vereditoLabel: string;
  vereditoResumo: string;
  divergencias: PreAnaliseDivergenciaDTO[];
  checagensOk: PreAnaliseDivergenciaDTO[];
  atosSugeridos: PreAnaliseAtoSugeridoDTO[];
  exigenciasSugeridas: ExigenciaNotaDTO[];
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
};

const KEYWORDS_FATOR_IA: Record<FatorExigenciaNota, string> = {
  DISPONIBILIDADE: 'prioridade prenotacao indisponibilidade CNIB LRP',
  CONTINUIDADE: 'continuidade cadeia dominial titular LRP art 195',
  ESPECIALIDADE: 'especialidade objetiva subjetiva matricula LRP art 176',
  QUALIFICACAO_REPRESENTACAO: 'outorga conjugal procuracao estado civil CC 1647',
  FISCAL_TRIBUTARIO: 'ITBI ITCMD emolumentos Reforma Tributaria 2027',
  FORMALIDADE: 'formalidades titulo qualificacao prazo prenotacao NSCGJ',
};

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

function normalizeDedupKey(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .slice(0, 90);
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

export function executarPreAnaliseTituloMatricula(params: {
  dossie: QualificacaoDossieDTO;
  contraditorioWebri?: QualificacaoContraditorioWebriDTO | null;
}): PreAnaliseBaseDTO {
  const { dossie, contraditorioWebri } = params;
  const divergencias: PreAnaliseDivergenciaDTO[] = [];
  const checagensOk: PreAnaliseDivergenciaDTO[] = [];
  let seqId = 1;
  let exigeConferenciaVisual = false;

  const pushDiv = (
    item: Omit<PreAnaliseDivergenciaDTO, 'id' | 'origemLabel'>,
  ) => {
    divergencias.push({
      ...item,
      id: `pre-${seqId++}`,
      origemLabel: ORIGEM_LABEL[item.origem],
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

  // 1) DISPONIBILIDADE & PRIORIDADE (WebRI ao vivo + Indisponibilidades LV2)
  let totalIndisponibilidadesAtivas = 0;
  for (const mat of dossie.matriculas) {
    const ativas = mat.indisponibilidadesAtivas || [];
    totalIndisponibilidadesAtivas += ativas.length;
    for (const ind of ativas) {
      pushDiv({
        fator: 'DISPONIBILIDADE',
        severidade: 'CRITICO',
        origem: 'TITULO_X_MATRICULA',
        titulo: `Ônus/Indisponibilidade ativa na Mat. ${mat.numeroMatricula}`,
        detalhe:
          [ind.tipo || ind.categoria, ind.nomeTitular, ind.descricao]
            .filter(Boolean)
            .join(' · ') || 'Consta registro de ônus ou indisponibilidade ativa na matrícula.',
        baseLegalSugerida: 'Prov. CNJ 149/2023 e 224/2026; LRP art. 237',
        referencia: ind.atoReferencia
          ? `Mat. ${mat.numeroMatricula} · ${ind.atoReferencia}`
          : `Mat. ${mat.numeroMatricula}`,
        incluirNaNota: true,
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
          ? `Protocolo #${proto.protocolo} em suscitação de dúvida`
          : `Protocolo #${proto.protocolo} em situação impeditiva (${proto.situacao})`,
        detalhe:
          proto.obsParalisacao ||
          'Confira a situação oficial da prenotação no WebRI antes de dar prosseguimento.',
        baseLegalSugerida: 'LRP arts. 198 e 205',
        referencia: `Prot. #${proto.protocolo}`,
        incluirNaNota: false,
      });
    }

    for (const conc of contraditorioWebri.concorrentes || []) {
      if (conc.relacaoComAtual === 'ANTERIOR_PRIORITARIO' && conc.ativo) {
        pushDiv({
          fator: 'DISPONIBILIDADE',
          severidade: 'CRITICO',
          origem: 'WEBRI_AO_VIVO',
          titulo: `Protocolo anterior #${conc.protocolo} em aberto na Mat. ${conc.matricula}`,
          detalhe:
            'Há título anterior ainda ativo sobre a mesma matrícula. Deve ser respeitada a ordem de prioridade da prenotação.',
          baseLegalSugerida: 'LRP arts. 186 e 191',
          referencia: `Mat. ${conc.matricula} · Prot. #${conc.protocolo}`,
          incluirNaNota: true,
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
        });
      }
      if (mWeb.novoAtoAposSiplania) {
        exigeConferenciaVisual = true;
        pushDiv({
          fator: 'FORMALIDADE',
          severidade: 'CRITICO',
          origem: 'WEBRI_AO_VIVO',
          titulo: `Matrícula ${mWeb.matricula} recebeu novo ato após a última leitura do robô`,
          detalhe: `Sequência no WebRI (${mWeb.ultimoSeqAtoWebri ?? '—'}) está à frente do SiplanIA (${mWeb.ultimoSeqAtoSiplania ?? '—'}). Conferência visual na imagem .KEN obrigatória.`,
          baseLegalSugerida: 'Prevalência da matrícula original (.KEN)',
          referencia: `Mat. ${mWeb.matricula}`,
          incluirNaNota: false,
        });
      }
    }

    if (
      contraditorioWebri.semaforo === 'VERDE' &&
      totalIndisponibilidadesAtivas === 0 &&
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

  // 2) CONTINUIDADE & ESPECIALIDADE SUBJETIVA (Título × Matrícula LV2)
  const extrato = extrairExtratoContraditorio(
    dossie.processo.resumoEscrituraJson,
    dossie.atos,
  );
  const transmitentes = extrato.partes.filter((p) => p.polo === 'transmitente');
  const titulares = dossie.matriculas.flatMap((m) =>
    (m.titulares || []).map((t) => ({ ...t, matricula: m.numeroMatricula })),
  );

  if (transmitentes.length > 0 && titulares.length > 0) {
    let divergenciasTitularidade = 0;

    for (const tr of transmitentes) {
      const docTr = normalizarDocumentoDigitos(tr.documentoNumero);
      const nomeTr = normalizarNomeComparacao(tr.nome);

      const matchDoc = docTr
        ? titulares.find((t) => normalizarDocumentoDigitos(t.documento) === docTr)
        : undefined;
      const matchNome = nomeTr
        ? titulares.find((t) => normalizarNomeComparacao(t.nome) === nomeTr)
        : undefined;

      if (matchDoc) {
        continue;
      }

      if (matchNome) {
        const docTit = normalizarDocumentoDigitos(matchNome.documento);
        if (docTr && docTit && docTr !== docTit) {
          divergenciasTitularidade += 1;
          pushDiv({
            fator: 'ESPECIALIDADE',
            severidade: 'CRITICO',
            origem: 'TITULO_X_MATRICULA',
            titulo: `CPF/CNPJ divergente para ${tr.nome}`,
            detalhe: `No título consta documento ${tr.documentoNumero}, mas na Mat. ${matchNome.matricula} consta ${matchNome.documento}. Confira visualmente o documento e a matrícula.`,
            baseLegalSugerida: 'LRP art. 176 § 1º, III, 2',
            referencia: `Mat. ${matchNome.matricula}`,
            incluirNaNota: true,
          });
        }
        continue;
      }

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
      });
    }

    if (divergenciasTitularidade === 0) {
      pushOk({
        fator: 'CONTINUIDADE',
        origem: 'TITULO_X_MATRICULA',
        titulo: 'Cadeia dominial coerente com a matrícula',
        detalhe: `${transmitentes.length} transmitente(s) conferem com os titulares atuais da matrícula LV2.`,
        baseLegalSugerida: 'LRP arts. 195 e 237',
      });
    }
  }

  // Qualificação documental e estado civil / outorga conjugal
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
      });
    }
    if (parte.polo === 'transmitente') {
      const ecNorm = normalizarNomeComparacao(parte.estadoCivil);
      const regNorm = normalizarNomeComparacao(parte.regimeBens);
      const ehCasadoOuUniao =
        ecNorm.includes('CASAD') || ecNorm.includes('UNIAO ESTAVEL');
      const ehSeparacaoAbsoluta =
        regNorm.includes('SEPARACAO ABSOLUTA') ||
        regNorm.includes('SEPARACAO TOTAL');
      if (ehCasadoOuUniao && !ehSeparacaoAbsoluta && !parte.casadoCom) {
        pushDiv({
          fator: 'QUALIFICACAO_REPRESENTACAO',
          severidade: 'ATENCAO',
          origem: 'TITULO_X_MATRICULA',
          titulo: `Conferir outorga conjugal de ${parte.nome}`,
          detalhe: `Estado civil "${parte.estadoCivil}" sem cônjuge/companheiro(a) informado no extrato. Confirme anuência ou regime de separação absoluta.`,
          baseLegalSugerida: 'CC art. 1.647',
          incluirNaNota: true,
        });
      }
    }
  }

  // 3) EXAME IA, PENDÊNCIAS, FISCAL/VVR E ERRO DO ROBÔ
  const exame = dossie.exameMaisRecente;
  if (exame?.perguntas) {
    for (const p of exame.perguntas) {
      const cor = String(p.cor || '').toLowerCase();
      if (cor !== 'vermelho' && cor !== 'amarelo') continue;
      const tituloBase = (p.perguntaTitulo || p.perguntaTexto || 'Item do exame').trim();
      const fator = inferirFatorExigencia(`${tituloBase} ${p.respostaIa || ''}`);
      const refParts: string[] = [];
      if (p.documentoEncontrado) refParts.push(p.documentoEncontrado);
      if (p.paginaEncontrado) refParts.push(`pág. ${p.paginaEncontrado}`);
      pushDiv({
        fator,
        severidade: cor === 'vermelho' ? 'CRITICO' : 'ATENCAO',
        origem: 'EXAME_IA',
        titulo: tituloBase.slice(0, 180),
        detalhe: (p.respostaIa || 'Ponto sinalizado no exame prévio para conferência.').slice(0, 600),
        baseLegalSugerida: formatarBaseLegalPadrao(fator),
        referencia: refParts.length > 0 ? refParts.join(', ') : undefined,
        incluirNaNota: true,
      });
    }
  }

  for (const pend of dossie.pendencias || []) {
    const st = String(pend.status || '').toUpperCase();
    if (st === 'RESOLVIDA' || st === 'CONCLUIDA' || st === 'FECHADA') continue;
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

  for (const vvr of dossie.vvrResultados || []) {
    if (!vvr.possuiErro) continue;
    pushDiv({
      fator: 'FISCAL_TRIBUTARIO',
      severidade: 'ATENCAO',
      origem: 'FISCAL_VVR',
      titulo: `Consulta VVR com falha${vvr.numeroContribuinte ? ` (SQL ${vvr.numeroContribuinte})` : ''}`,
      detalhe:
        vvr.mensagemErro ||
        'Não foi possível obter automaticamente o Valor Venal de Referência. Confira manualmente a base de cálculo do ITBI.',
      baseLegalSugerida: 'LRP art. 289; legislação municipal ITBI-SP',
      referencia: vvr.matricula ? `Mat. ${vvr.matricula}` : undefined,
      incluirNaNota: false,
    });
  }

  if (dossie.processo.roboFalha) {
    exigeConferenciaVisual = true;
    const rf = dossie.processo.roboFalha;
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

  // 4) ATOS SUGERIDOS (R. / Av.) COM SEQUÊNCIA REAL DO WEBRI
  const seqPorMatricula = new Map<string, number>();
  for (const m of dossie.matriculas) {
    const seqBase = m.ultimoAtoSequenciaWebri ?? m.ultimoAtoSequencia;
    if (typeof seqBase === 'number' && Number.isFinite(seqBase) && seqBase >= 0) {
      seqPorMatricula.set(m.numeroMatricula, seqBase);
    }
  }
  for (const mw of contraditorioWebri?.matriculas || []) {
    if (typeof mw.ultimoSeqAtoWebri === 'number' && Number.isFinite(mw.ultimoSeqAtoWebri)) {
      seqPorMatricula.set(String(mw.matricula), mw.ultimoSeqAtoWebri);
    }
  }

  const atosSugeridos: PreAnaliseAtoSugeridoDTO[] = [];
  for (const ato of dossie.atos || []) {
    const meta = formatAtoMetadata(ato);
    const ehAverbacao = meta.tipoRotulo.toLowerCase().includes('averb');
    const matKey = meta.matriculaNumero || dossie.matriculas[0]?.numeroMatricula || null;
    let codigoPrevisto = meta.codigoAto;
    if (matKey && seqPorMatricula.has(matKey)) {
      const nextSeq = (seqPorMatricula.get(matKey) ?? 0) + 1;
      seqPorMatricula.set(matKey, nextSeq);
      codigoPrevisto = `${ehAverbacao ? 'Av' : 'R'}.${pad2(nextSeq)}`;
    }
    atosSugeridos.push({
      tipo: ehAverbacao ? 'AVERBACAO' : 'REGISTRO',
      codigoPrevisto,
      matricula: matKey,
      descricao:
        extrato.negocioPrincipal ||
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
    const matKey = dossie.matriculas[0]?.numeroMatricula || null;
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

  // 5) EXIGÊNCIAS SUGERIDAS DEDUPLICADAS
  const exigenciasSugeridas: ExigenciaNotaDTO[] = [];
  const seenExKeys = new Set<string>();
  for (const div of divergencias) {
    if (!div.incluirNaNota) continue;
    const key = normalizeDedupKey(div.titulo);
    if (!key || seenExKeys.has(key)) continue;
    seenExKeys.add(key);
    exigenciasSugeridas.push({
      id: `pre-ex-${exigenciasSugeridas.length + 1}`,
      fator: div.fator,
      titulo: div.titulo.slice(0, 220),
      descricao: div.detalhe.slice(0, 2000),
      baseLegal: div.baseLegalSugerida,
      conferirVigencia: true,
      referenciaPaginaOuAto: div.referencia,
    });
  }

  // 6) VEREDITO & CONTADORES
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
      'Há desatualização ou análise automática incompleta. A conferência visual integral do título e da matrícula original (.KEN) é indispensável.';
  } else if (temBloqueioDisponibilidade) {
    veredito = 'BLOQUEIO_PRIORIDADE_OU_ONUS';
    vereditoLabel = 'Bloqueio por prioridade ou ônus';
    vereditoResumo =
      'Foram detectados protocolo anterior prioritário, bloqueio ou indisponibilidade ativa sobre a matrícula.';
  } else if (temExigenciaNota) {
    veredito = 'EXIGENCIAS_DETECTADAS';
    vereditoLabel = 'Exigências detectadas';
    vereditoResumo = `Foram encontrados ${criticos} ponto(s) crítico(s) e ${atencao} ponto(s) de atenção. Revise e importe os itens aplicáveis para a Nota Devolutiva.`;
  }

  // 7) CONSULTA SUGERIDA À BASE JURÍDICA IA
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
    veredito,
    vereditoLabel,
    vereditoResumo,
    divergencias,
    checagensOk,
    atosSugeridos,
    exigenciasSugeridas,
    consultaBaseIaSugerida: partesConsulta.join(' ').slice(0, 260),
    contadores: {
      criticos,
      atencao,
      ok,
      atos: atosSugeridos.length,
    },
  };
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
    `Resumo: ${resultado.sinteseExecutiva}`,
    `Indicadores: ${resultado.contadores.criticos} crítico(s), ${resultado.contadores.atencao} atenção, ${resultado.contadores.ok} OK, ${resultado.contadores.atos} ato(s) previsto(s).`,
  ];

  if (resultado.divergencias.length > 0) {
    lines.push('Principais pontos:');
    for (const d of resultado.divergencias.slice(0, 5)) {
      lines.push(`- [${d.severidade}] ${FATORES_EXIGENCIA_META[d.fator].label}: ${d.titulo}`);
    }
  }

  if (resultado.atosSugeridos.length > 0) {
    lines.push('Atos previstos:');
    for (const a of resultado.atosSugeridos.slice(0, 5)) {
      lines.push(`- ${a.codigoPrevisto}${a.matricula ? ` (Mat. ${a.matricula})` : ''}: ${a.descricao}`);
    }
  }

  lines.push('Observação: análise de apoio revisável. Decisão final depende da conferência do escrevente qualificador.');
  return lines.join('\n').slice(0, 2800);
}
