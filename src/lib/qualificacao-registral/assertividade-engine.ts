/**
 * Motor puro de Assertividade Real & Aprendizado Contínuo do 7º RI (Fase 4).
 *
 * Compara as sugestões automáticas de pré-qualificação (`fiorix_ia.ia_pre_qualificacao_fila`)
 * com as decisões finais reais dos escreventes autorizados (`fiorix_qualificacao_dossies`).
 *
 * Browser + Server safe (não importa Prisma nem módulos `node:*`).
 * Nunca simula dados ou percentuais sem amostra real.
 */

import {
  FATORES_EXIGENCIA_META,
  type ExigenciaNotaDTO,
  type FatorExigenciaNota,
  type StatusCanonicoQualificacao,
} from '@/lib/qualificacao-registral/dossie-workspace';
import type { PreAnaliseVeredito } from '@/lib/qualificacao-registral/pre-analise-engine';

export type TipoConcordanciaAssertividade =
  | 'CONCORDANCIA_TOTAL'
  | 'ACERTO_COM_AJUSTE'
  | 'CONFERENCIA_VISUAL_CONFIRMADA'
  | 'FALSO_POSITIVO'
  | 'FALSO_NEGATIVO';

export interface AssertividadeEntradaComparacao {
  recepcaoProcessoId: number;
  numeroProtocolo: string;
  naturezaTitulo: string | null;
  statusFinal: StatusCanonicoQualificacao;
  qualificadorNome: string | null;
  decididoEm: string;
  exigenciasFinais: readonly Pick<ExigenciaNotaDTO, 'fator' | 'titulo'>[];
  vereditoIa: PreAnaliseVeredito;
  vereditoIaLabel: string;
  coberturaPct: number;
  fatoresIa: readonly FatorExigenciaNota[];
  modelos7RiIa: readonly string[];
}

export interface AssertividadePorNaturezaDTO {
  natureza: string;
  totalComparados: number;
  acertos: number;
  conferenciaVisual: number;
  falsosPositivos: number;
  falsosNegativos: number;
  taxaAssertividadePct: number | null;
}

export interface DivergenciaCalibracaoDTO {
  recepcaoProcessoId: number;
  numeroProtocolo: string;
  naturezaTitulo: string;
  classificacao: Exclude<
    TipoConcordanciaAssertividade,
    'CONCORDANCIA_TOTAL' | 'CONFERENCIA_VISUAL_CONFIRMADA'
  >;
  classificacaoLabel: string;
  vereditoIaLabel: string;
  decisaoHumanaLabel: string;
  qualificadorNome: string | null;
  decididoEm: string;
  fatoresDivergentes: string[];
  exigenciasResumo: string[];
  rascunhoEntendimento7Ri: {
    identificacao: string;
    titulo: string;
    resumoExecutivo: string;
    textoIntegral: string;
  };
}

export interface PainelAssertividadeDTO {
  totalFinalizadosNoPeriodo: number;
  totalProtocolosComparados: number;
  semPreQualificacaoCount: number;
  concordanciaTotal: number;
  acertoComAjuste: number;
  conferenciaVisualConfirmada: number;
  falsosPositivos: number;
  falsosNegativos: number;
  taxaAssertividadeGeralPct: number | null;
  taxaConcordanciaExataPct: number | null;
  taxaSemFalsoNegativoPct: number | null;
  porNatureza: AssertividadePorNaturezaDTO[];
  divergenciasRecentes: DivergenciaCalibracaoDTO[];
}

function getDecisaoHumana(
  status: StatusCanonicoQualificacao,
): 'APROVADO' | 'DEVOLVIDO' | null {
  if (status === 'HOMOLOGADO_PARA_WEBRI' || status === 'CONCLUIDO_WEBRI') {
    return 'APROVADO';
  }
  if (status === 'DEVOLVIDO_NOTA') {
    return 'DEVOLVIDO';
  }
  return null;
}

function formatarLabelClassificacao(
  cls: Exclude<
    TipoConcordanciaAssertividade,
    'CONCORDANCIA_TOTAL' | 'CONFERENCIA_VISUAL_CONFIRMADA'
  >,
): string {
  switch (cls) {
    case 'FALSO_NEGATIVO':
      return 'Exigência acrescentada pelo escrevente';
    case 'FALSO_POSITIVO':
      return 'Alerta descartado pelo escrevente';
    case 'ACERTO_COM_AJUSTE':
    default:
      return 'Acerto com ajuste de fatores';
  }
}

export function classificarConcordanciaItem(
  item: AssertividadeEntradaComparacao,
): TipoConcordanciaAssertividade | null {
  const humano = getDecisaoHumana(item.statusFinal);
  if (!humano) return null;

  if (item.vereditoIa === 'PENDENTE_CONFERENCIA_VISUAL') {
    return 'CONFERENCIA_VISUAL_CONFIRMADA';
  }

  if (item.vereditoIa === 'APTO_PARA_REVISAO') {
    return humano === 'APROVADO' ? 'CONCORDANCIA_TOTAL' : 'FALSO_NEGATIVO';
  }

  // IA sinalizou EXIGENCIAS_DETECTADAS ou BLOQUEIO_PRIORIDADE_OU_ONUS
  if (humano === 'APROVADO') {
    return 'FALSO_POSITIVO';
  }

  if (item.exigenciasFinais.length === 0) {
    return 'CONCORDANCIA_TOTAL';
  }

  const fatoresIaSet = new Set(item.fatoresIa);
  const todosCobertos = item.exigenciasFinais.every((ex) =>
    fatoresIaSet.has(ex.fator),
  );
  return todosCobertos ? 'CONCORDANCIA_TOTAL' : 'ACERTO_COM_AJUSTE';
}

function buildRascunhoEntendimento(params: {
  item: AssertividadeEntradaComparacao;
  classificacao: Exclude<
    TipoConcordanciaAssertividade,
    'CONCORDANCIA_TOTAL' | 'CONFERENCIA_VISUAL_CONFIRMADA'
  >;
  fatoresDivergentesLabels: string[];
  exigenciasResumo: string[];
}): DivergenciaCalibracaoDTO['rascunhoEntendimento7Ri'] {
  const nat = (params.item.naturezaTitulo || 'Título registral').trim();
  const proto = params.item.numeroProtocolo;
  const ano = (params.item.decididoEm || '').slice(0, 4) || String(new Date().getUTCFullYear());
  const fatoresTxt =
    params.fatoresDivergentesLabels.length > 0
      ? params.fatoresDivergentesLabels.join(', ')
      : 'Qualificação registral';

  const identificacao = `Entendimento 7º RI — Prot. #${proto}/${ano}`.slice(0, 140);
  const titulo =
    params.classificacao === 'FALSO_NEGATIVO'
      ? `${nat}: exigência complementar (${fatoresTxt})`.slice(0, 240)
      : params.classificacao === 'FALSO_POSITIVO'
        ? `${nat}: hipótese de dispensa de alerta automático (${fatoresTxt})`.slice(0, 240)
        : `${nat}: critérios de conferência em ${fatoresTxt}`.slice(0, 240);

  const resumoExecutivo =
    params.classificacao === 'FALSO_NEGATIVO'
      ? `Calibração interna a partir do protocolo #${proto}: o escrevente acrescentou exigência em ${fatoresTxt}.`
      : params.classificacao === 'FALSO_POSITIVO'
        ? `Calibração interna a partir do protocolo #${proto}: o alerta automático foi afastado na conferência final do escrevente.`
        : `Calibração interna a partir do protocolo #${proto}: complementação de fatores na Nota Devolutiva.`;

  const linhas = [
    `Orientação interna do 7º Oficial de Registro de Imóveis de São Paulo (referência: protocolo #${proto}, natureza: ${nat}).`,
    `Contexto da calibração: sugestão automática "${params.item.vereditoIaLabel}" vs decisão final "${getDecisaoHumana(params.item.statusFinal) === 'APROVADO' ? 'Aprovado para WebRI' : 'Devolvido com Nota de Exigências'}".`,
  ];
  if (params.fatoresDivergentesLabels.length > 0) {
    linhas.push(`Fatores jurídicos envolvidos: ${params.fatoresDivergentesLabels.join('; ')}.`);
  }
  if (params.exigenciasResumo.length > 0) {
    linhas.push('Exigências registradas na Nota Devolutiva (sem anotações internas):');
    for (const ex of params.exigenciasResumo.slice(0, 5)) {
      linhas.push(`- ${ex}`);
    }
  } else {
    linhas.push(
      'Critério prático: [Descrever objetivamente a razão pela qual o alerta automático foi afastado ou mantido, indicando a base legal aplicável e conferida na vigência atual].',
    );
  }
  linhas.push(
    'Fundamento normativo: conferir vigência atual da Lei nº 6.015/1973, NSCGJ-SP Cap. XX e provimentos do CNJ antes de consolidar.',
  );

  return {
    identificacao,
    titulo,
    resumoExecutivo: resumoExecutivo.slice(0, 600),
    textoIntegral: linhas.join('\n'),
  };
}

export function calcularPainelAssertividade(params: {
  comparacoes: readonly AssertividadeEntradaComparacao[];
  totalFinalizadosNoPeriodo: number;
}): PainelAssertividadeDTO {
  let concordanciaTotal = 0;
  let acertoComAjuste = 0;
  let conferenciaVisualConfirmada = 0;
  let falsosPositivos = 0;
  let falsosNegativos = 0;

  const porNaturezaMap = new Map<
    string,
    {
      natureza: string;
      totalComparados: number;
      acertos: number;
      conferenciaVisual: number;
      falsosPositivos: number;
      falsosNegativos: number;
    }
  >();

  const divergenciasRecentes: DivergenciaCalibracaoDTO[] = [];

  for (const item of params.comparacoes) {
    const cls = classificarConcordanciaItem(item);
    if (!cls) continue;

    const nat = (item.naturezaTitulo || '').trim() || 'Não classificada';
    let natRow = porNaturezaMap.get(nat);
    if (!natRow) {
      natRow = {
        natureza: nat,
        totalComparados: 0,
        acertos: 0,
        conferenciaVisual: 0,
        falsosPositivos: 0,
        falsosNegativos: 0,
      };
      porNaturezaMap.set(nat, natRow);
    }
    natRow.totalComparados += 1;

    if (cls === 'CONCORDANCIA_TOTAL') {
      concordanciaTotal += 1;
      natRow.acertos += 1;
      continue;
    }
    if (cls === 'CONFERENCIA_VISUAL_CONFIRMADA') {
      conferenciaVisualConfirmada += 1;
      natRow.conferenciaVisual += 1;
      continue;
    }
    if (cls === 'ACERTO_COM_AJUSTE') {
      acertoComAjuste += 1;
      natRow.acertos += 1;
    } else if (cls === 'FALSO_POSITIVO') {
      falsosPositivos += 1;
      natRow.falsosPositivos += 1;
    } else {
      falsosNegativos += 1;
      natRow.falsosNegativos += 1;
    }

    const fatoresIaSet = new Set(item.fatoresIa);
    const fatoresDiv =
      cls === 'FALSO_POSITIVO'
        ? Array.from(fatoresIaSet)
        : Array.from(
            new Set(
              item.exigenciasFinais
                .map((e) => e.fator)
                .filter((f) => cls === 'FALSO_NEGATIVO' || !fatoresIaSet.has(f)),
            ),
          );
    const fatoresDivLabels = fatoresDiv.map(
      (f) => FATORES_EXIGENCIA_META[f]?.label ?? f,
    );
    const exigenciasResumo = item.exigenciasFinais
      .map((e) => e.titulo.trim())
      .filter(Boolean)
      .slice(0, 6);

    divergenciasRecentes.push({
      recepcaoProcessoId: item.recepcaoProcessoId,
      numeroProtocolo: item.numeroProtocolo,
      naturezaTitulo: nat,
      classificacao: cls,
      classificacaoLabel: formatarLabelClassificacao(cls),
      vereditoIaLabel: item.vereditoIaLabel,
      decisaoHumanaLabel:
        getDecisaoHumana(item.statusFinal) === 'APROVADO'
          ? 'Aprovado para WebRI'
          : 'Devolvido com Nota de Exigências',
      qualificadorNome: item.qualificadorNome,
      decididoEm: item.decididoEm,
      fatoresDivergentes: fatoresDivLabels,
      exigenciasResumo,
      rascunhoEntendimento7Ri: buildRascunhoEntendimento({
        item,
        classificacao: cls,
        fatoresDivergentesLabels: fatoresDivLabels,
        exigenciasResumo,
      }),
    });
  }

  const totalProtocolosComparados =
    concordanciaTotal +
    acertoComAjuste +
    conferenciaVisualConfirmada +
    falsosPositivos +
    falsosNegativos;

  const baseDirecional =
    concordanciaTotal + acertoComAjuste + falsosPositivos + falsosNegativos;

  const porNatureza: AssertividadePorNaturezaDTO[] = Array.from(
    porNaturezaMap.values(),
  )
    .map((r) => {
      const base = r.acertos + r.falsosPositivos + r.falsosNegativos;
      return {
        ...r,
        taxaAssertividadePct: base > 0 ? Math.round((r.acertos / base) * 100) : null,
      };
    })
    .sort((a, b) => b.totalComparados - a.totalComparados);

  divergenciasRecentes.sort((a, b) => {
    const tA = new Date(a.decididoEm).getTime() || 0;
    const tB = new Date(b.decididoEm).getTime() || 0;
    return tB - tA;
  });

  return {
    totalFinalizadosNoPeriodo: params.totalFinalizadosNoPeriodo,
    totalProtocolosComparados,
    semPreQualificacaoCount: Math.max(
      0,
      params.totalFinalizadosNoPeriodo - totalProtocolosComparados,
    ),
    concordanciaTotal,
    acertoComAjuste,
    conferenciaVisualConfirmada,
    falsosPositivos,
    falsosNegativos,
    taxaAssertividadeGeralPct:
      baseDirecional > 0
        ? Math.round(((concordanciaTotal + acertoComAjuste) / baseDirecional) * 100)
        : null,
    taxaConcordanciaExataPct:
      baseDirecional > 0
        ? Math.round((concordanciaTotal / baseDirecional) * 100)
        : null,
    taxaSemFalsoNegativoPct:
      baseDirecional > 0
        ? Math.round(((baseDirecional - falsosNegativos) / baseDirecional) * 100)
        : null,
    porNatureza,
    divergenciasRecentes: divergenciasRecentes.slice(0, 12),
  };
}
