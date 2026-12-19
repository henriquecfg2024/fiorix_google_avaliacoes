import { prisma } from '@/lib/prisma';
import {
  consolidarTarefas,
  deriveTrajetoria,
  SETORES_DEF,
  toIso,
  type RawBi,
  type RawMetas,
  type RawTarefa,
  type TarefaDetalhe,
  type TrajetoriaData,
} from '@/lib/trajetoria/engine';
import { extrairMatriculaLv2DeNumeroLivro } from '@/lib/navigation/entity-links';
import {
  evaluateProtocoloPrazo,
  type ProtocoloPrazoStatus,
} from '@/lib/fichas/protocolo-prazo';

const MAX_PG_INT = 2_147_483_647;

const STRICT_PROTOCOLO_REGEX =
  /^(?:(?:prot(?:ocolo)?|prenot(?:a[çc][ãa]o)?|t[íi]tulo)\.?\s*(?:n[º°o.]*\s*)?)?(\d[\d.\-\s]*)$/i;

export function parseProtocoloNumber(raw: string | number | null | undefined): number | null {
  if (raw === null || raw === undefined) return null;
  let text = String(raw);
  if (typeof raw === 'string') {
    try {
      text = decodeURIComponent(text);
    } catch {
      return null;
    }
  }
  const match = STRICT_PROTOCOLO_REGEX.exec(text.trim());
  if (!match?.[1]) return null;
  const digits = match[1].replace(/\D+/g, '');
  if (!digits || digits.length > 10) return null;
  const num = Number(digits);
  if (!Number.isSafeInteger(num) || num <= 0 || num > MAX_PG_INT) return null;
  return num;
}

export interface ProtocoloMetasResumo {
  status: string | null;
  dataApresentado: string | null;
  dtPrevisao: string | null;
  dtEntregaReal: string | null;
  atrasoDias: number | null;
  qtdRetrabalho: number | null;
  diasD1D2: number | null;
  diasD2D3: number | null;
  diasD3D4: number | null;
  diasD4D5: number | null;
  diasD5D8: number | null;
  diasD8D9: number | null;
  d1Protocolo: string | null;
  d1Escaneamento: string | null;
  d2Contraditorio: string | null;
  d3Extrato: string | null;
  d4Qualificacao: string | null;
  d5Calculo: string | null;
  d8Impressao: string | null;
  d9Preparacao: string | null;
  d9Conferencia: string | null;
  d10Entrega: string | null;
  dBalcaoRegistrado: string | null;
  dBalcaoDevolvido: string | null;
}

export interface ProtocoloBiResumo {
  isRegistrado: boolean;
  isDevolucao: boolean;
  situacaoPrazo: string | null;
  diasPrometidos: number | null;
  diasCorridos: number | null;
  diasAtraso: number | null;
  descAndamento: string | null;
  textoNotaDevolucao: string | null;
  dtPrevisaoEntrega: string | null;
  dtAndamento: string | null;
}

export interface ProtocoloRetornoItem {
  idAndamento: string;
  tipoRetorno: string | null;
  familiaRetorno: string | null;
  classificacao: string | null;
  dataRetorno: string;
  usuarioOrigem: string | null;
  usuarioDestinoRetorno: string | null;
  observacao: string | null;
}

export interface ProtocoloImpressaoItem {
  idAndamento: string;
  tipoImpressao: string;
  tipoAndamento: string | null;
  siglaAndamento: string | null;
  numeroLivro: string | null;
  matriculaLv2: string | null;
  dataImpressao: string;
  operador: string | null;
  usuarioDestino: string | null;
  observacao: string | null;
}

export interface ProtocoloCvPedidoItemResumo {
  id: string;
  numeroPedido: string;
  protocoloExterno: string | null;
  origem: string;
  especieSolicitada: string;
  estadoOperacional: string;
  prioridade: string;
  dataPedido: string;
  prazoPrevisto: string | null;
  prenotacaoVinculada: string | null;
  matriculas: string[];
}

export interface ProtocoloReurbResumo {
  id: string;
  prenotacao: number;
  protocolo: string;
  matricula: number;
  empreendimento: string | null;
  classificacaoFinal: string;
  modalidade: string;
  situacaoValidacao: string;
  qtdBloqueios: number;
  dataRegistro: string | null;
  derivadas: number[];
}

export interface ProtocoloMapaRegistralItem {
  id: string;
  matricula: number;
  cnm: string | null;
  natureza: string;
  atoTipo: string | null;
  numeroAto: string | null;
  dataAto: string | null;
  status: string;
  qtdErrosOnr: number;
  sicarEstadualDetectado: string | null;
  competenciaAno: number;
  competenciaMes: number;
  competenciaStatus: string;
}

export interface ProtocoloFichaData {
  protocolo: number;
  found: boolean;
  prazo: ProtocoloPrazoStatus;
  trajetoria: TrajetoriaData | null;
  metas: ProtocoloMetasResumo | null;
  bi: ProtocoloBiResumo | null;
  tarefas: TarefaDetalhe[];
  retornos: ProtocoloRetornoItem[];
  impressoes: ProtocoloImpressaoItem[];
  cartorioVirtual: ProtocoloCvPedidoItemResumo[];
  reurb: ProtocoloReurbResumo[];
  mapaRegistral: ProtocoloMapaRegistralItem[];
  matriculasVinculadas: string[];
}

interface RawMetasExtended extends RawMetas {
  dt_previsao: string | Date | null;
  dt_entrega_real: string | Date | null;
  atraso_dias: number | null;
  dias_d1_d2: number | null;
  dias_d2_d3: number | null;
  dias_d3_d4: number | null;
  dias_d4_d5: number | null;
  dias_d5_d8: number | null;
  dias_d8_d9: number | null;
}

interface RawBiExtended extends RawBi {
  DiasPrometidos: number | null;
  DiasCorridos: number | null;
  DiasAtraso: number | null;
  DescAndamento: string | null;
  TextoNotaDevolucao: string | null;
  DtPrevisaoEntrega: string | Date | null;
  DtAndamento: string | Date | null;
}

export function extractLinkedMatriculasFromProtocoloSources(sources: {
  impressoes: Array<{ numeroLivro: string | null }>;
  cartorioVirtual: Array<{ matriculas: string[] }>;
  reurb: Array<{ matricula: number; derivadas: number[] }>;
  mapaRegistral: Array<{ matricula: number }>;
}): string[] {
  const set = new Set<string>();
  for (const imp of sources.impressoes) {
    const mat = extrairMatriculaLv2DeNumeroLivro(imp.numeroLivro);
    if (mat) set.add(mat);
  }
  for (const cv of sources.cartorioVirtual) {
    for (const m of cv.matriculas) {
      const clean = String(m || '').replace(/\D+/g, '');
      if (clean) set.add(clean);
    }
  }
  for (const r of sources.reurb) {
    if (r.matricula > 0) set.add(String(r.matricula));
  }
  for (const m of sources.mapaRegistral) {
    if (m.matricula > 0) set.add(String(m.matricula));
  }
  return Array.from(set).sort((a, b) => Number(a) - Number(b));
}

export async function loadProtocoloFicha(
  tenantId: string,
  protocoloNum: number
): Promise<ProtocoloFichaData> {
  const protStr = String(protocoloNum);

  const [
    metasRows,
    biRows,
    tarefasRows,
    retornosRows,
    impressoesRows,
    cvRows,
    reurbRows,
    mapaRows,
    produtividadeRows,
  ] = await Promise.all([
    prisma
      .$queryRawUnsafe<RawMetasExtended[]>(
        `SELECT protocolo, natureza, tipo, status,
                data_apresentado, dt_previsao, dt_entrega_real, atraso_dias,
                d1_protocolo, d1_escaneamento,
                d2_contraditorio, d3_extrato, d4_qualificacao,
                d5_calculo, d8_impressao, d9_preparacao, d9_conferencia,
                d10_entrega, d_balcao_registrado, d_balcao_devolvido, qtd_retrabalho,
                dias_d1_d2, dias_d2_d3, dias_d3_d4, dias_d4_d5, dias_d5_d8, dias_d8_d9
         FROM public.fiorix_metas_dados
         WHERE protocolo = $1 AND tenant_id = $2
         LIMIT 1`,
        protocoloNum,
        tenantId
      )
      .catch(() => [] as RawMetasExtended[]),
    prisma
      .$queryRawUnsafe<RawBiExtended[]>(
        `SELECT "IsRegistrado", "IsDevolucao", "SituacaoPrazo",
                "DiasPrometidos", "DiasCorridos", "DiasAtraso",
                "DescAndamento", "TextoNotaDevolucao", "DtPrevisaoEntrega", "DtAndamento"
         FROM public.fiorix_bi_data
         WHERE "Protocolo" = $1 AND tenant_id = $2
         ORDER BY "DtAndamento" DESC NULLS LAST
         LIMIT 1`,
        protStr,
        tenantId
      )
      .catch(() => [] as RawBiExtended[]),
    prisma
      .$queryRawUnsafe<RawTarefa[]>(
        `SELECT id, tarefa, data_finalizacao, data_abertura, data_cadastro_tarefa,
                data_servico, data_entrada, situacao_tarefa, responsavel,
                natureza, tipo, status_previsao, dt_devolucao, dt_retirada
         FROM public.fiorix_tarefas_dados
         WHERE protocolo = $1 AND tenant_id = $2
         ORDER BY data_servico ASC, data_cadastro_tarefa ASC, id ASC`,
        protocoloNum,
        tenantId
      )
      .catch(() => [] as RawTarefa[]),
    prisma.fiorixRetornosDados
      .findMany({
        where: { tenantId, numeroPrenotacao: protocoloNum },
        orderBy: { dataRetorno: 'desc' },
        take: 30,
      })
      .catch(() => []),
    prisma.fiorixImpressoesDados
      .findMany({
        where: { tenantId, numeroPrenotacao: protocoloNum },
        orderBy: { dataImpressao: 'desc' },
        take: 30,
      })
      .catch(() => []),
    prisma.fiorixCvPedido
      .findMany({
        where: {
          tenantId,
          OR: [
            { prenotacaoVinculada: protStr },
            { numeroPedido: protStr },
            { protocoloExterno: protStr },
          ],
        },
        include: {
          itens: {
            select: { numeroMatricula: true },
          },
        },
        orderBy: { dataPedido: 'desc' },
        take: 15,
      })
      .catch(() => []),
    prisma.fiorixReurbRegularizacao
      .findMany({
        where: {
          tenantId,
          OR: [{ prenotacao: protocoloNum }, { protocolo: protStr }],
        },
        include: {
          derivadas: {
            select: { matriculaDerivada: true },
            orderBy: { matriculaDerivada: 'asc' },
            take: 25,
          },
        },
        take: 10,
      })
      .catch(() => []),
    prisma.mapaRegistralItem
      .findMany({
        where: { tenantId, protocoloPrenotacao: protocoloNum },
        include: {
          competencia: {
            select: { ano: true, mes: true, status: true },
          },
        },
        orderBy: { dataAto: 'desc' },
        take: 20,
      })
      .catch(() => []),
    prisma
      .$queryRawUnsafe<
        Array<{ data: string | Date | null; hora: string | null; tipo_detalhado: string | null }>
      >(
        `SELECT data, hora, tipo_detalhado
         FROM public.fiorix_produtividade_dados
         WHERE pedido = $1 AND tenant_id = $2
         ORDER BY data ASC, hora ASC, id ASC`,
        protocoloNum,
        tenantId
      )
      .catch(() => []),
  ]);

  let hasProdutividadeSaida = false;
  let hasProdutividadeRegistrado = false;
  let produtividadeSaidaData: string | null = null;
  for (const row of produtividadeRows) {
    const tipoDet = String(row.tipo_detalhado || '');
    if (/reentrada/i.test(tipoDet)) {
      hasProdutividadeSaida = false;
      hasProdutividadeRegistrado = false;
      produtividadeSaidaData = null;
      continue;
    }
    if (/sa[ií]da de t[ií]tulo/i.test(tipoDet)) {
      hasProdutividadeSaida = true;
      produtividadeSaidaData = toIso(row.data);
    }
    if (/registrado/i.test(tipoDet)) {
      hasProdutividadeRegistrado = true;
    }
  }

  const metasRaw = metasRows[0] ?? null;
  const biRaw = biRows[0] ?? null;

  const hasAny =
    Boolean(metasRaw) ||
    Boolean(biRaw) ||
    tarefasRows.length > 0 ||
    retornosRows.length > 0 ||
    impressoesRows.length > 0 ||
    cvRows.length > 0 ||
    reurbRows.length > 0 ||
    mapaRows.length > 0;

  let trajetoria: TrajetoriaData | null = null;
  let tarefasDetalhes: TarefaDetalhe[] = [];

  if (metasRaw || biRaw || tarefasRows.length > 0) {
    const tarefasConsolidadas = consolidarTarefas(tarefasRows);
    const houveDevolucaoPassada = tarefasConsolidadas.some(
      (t) =>
        t.tarefa === 'BALCÃO DEVOLVIDO' ||
        Boolean(t.dt_devolucao) ||
        (t.tarefa === 'CUSTAS/DEVOLUÇÃO' &&
          ((t.situacao_tarefa || '').toUpperCase() === 'FINALIZADA' || Boolean(t.data_finalizacao)))
    );

    const { setores, ultimoSetorNum, ultimoSetorEvidencia, desfecho } = deriveTrajetoria(
      metasRaw,
      biRaw,
      tarefasConsolidadas
    );

    const temReingresso =
      (metasRaw?.qtd_retrabalho ?? 0) > 0 ||
      (houveDevolucaoPassada && desfecho !== 'DEVOLVIDO');

    const ultimoSetorDef = SETORES_DEF.find((s) => s.num === ultimoSetorNum);
    const ultimoSetorLabel = ultimoSetorDef
      ? [ultimoSetorDef.label, ultimoSetorDef.sublabel].filter(Boolean).join(' ')
      : 'Não identificado';

    const tarefaComNatureza = tarefasConsolidadas.find((t) => t.natureza && t.natureza.trim() !== '');
    const tarefaComTipo = tarefasConsolidadas.find((t) => t.tipo && t.tipo.trim() !== '');
    const tarefaComDevolucao = tarefasConsolidadas.find((t) => t.dt_devolucao);
    const tarefaComRetirada = tarefasConsolidadas.find((t) => t.dt_retirada);
    const primeiraTarefaComData = tarefasConsolidadas.find((t) => t.data_entrada || t.data_servico);

    const naturezaFinal = metasRaw?.natureza || tarefaComNatureza?.natureza || 'Não informada';
    const tipoFinal = metasRaw?.tipo || tarefaComTipo?.tipo || '';
    const statusFinal =
      desfecho === 'REGISTRADO'
        ? 'REGISTRADO'
        : desfecho === 'DEVOLVIDO'
          ? 'DEVOLVIDO'
          : metasRaw?.status || biRaw?.SituacaoPrazo || 'EM ANDAMENTO';

    const dataEntradaFinal =
      toIso(metasRaw?.data_apresentado) ||
      toIso(metasRaw?.d1_protocolo) ||
      toIso(primeiraTarefaComData?.data_servico) ||
      toIso(primeiraTarefaComData?.data_entrada);

    const dtDevolucaoFinal =
      toIso(tarefaComDevolucao?.dt_devolucao) || toIso(metasRaw?.d_balcao_devolvido);
    const dtRetiradaFinal =
      toIso(tarefaComRetirada?.dt_retirada) ||
      toIso(metasRaw?.d10_entrega) ||
      produtividadeSaidaData;

    tarefasDetalhes = tarefasConsolidadas
      .filter((t) => t.tarefa)
      .map((t) => {
        const nome = t.tarefa || '';
        const upper = nome.toUpperCase();
        let setorNum: number | undefined;
        if (upper.includes('SCANNER') || upper.includes('ESCANE')) setorNum = 2;
        else if (upper.includes('CONTRADIT')) setorNum = 3;
        else if (upper.includes('EXTRATO')) setorNum = 4;
        else if (upper.includes('QUALIFICA')) setorNum = 5;
        else if (upper.includes('CÁLCULO') || upper.includes('CALCULO') || upper.includes('CUSTAS'))
          setorNum = 6;
        else if (upper === 'REGISTRO') setorNum = 7;
        else if (upper.includes('DEVOLV') || upper.includes('DEVOLU')) setorNum = 8;
        else if (upper.includes('IMPRESS')) setorNum = 9;
        else if (upper.includes('PREPAR') || upper.includes('CONFER')) setorNum = 10;
        else if (upper.includes('SAÍDA') || upper.includes('SAIDA') || upper.includes('ENTREGA'))
          setorNum = 11;

        return {
          tarefa: nome,
          responsavel: t.responsavel || null,
          data: toIso(t.data_finalizacao) || toIso(t.data_abertura) || toIso(t.data_cadastro_tarefa),
          situacao: t.situacao_tarefa || (t.data_finalizacao ? 'FINALIZADA' : 'AGUARDANDO'),
          setorNum,
        };
      });

    trajetoria = {
      protocolo: protocoloNum,
      natureza: naturezaFinal,
      tipo: tipoFinal,
      status: statusFinal,
      desfecho,
      dataEntrada: dataEntradaFinal,
      dtDevolucao: dtDevolucaoFinal,
      dtRetirada: dtRetiradaFinal,
      ultimoSetorNum,
      ultimoSetorLabel,
      ultimoSetorEvidencia,
      temReingresso,
      setores,
      tarefas: tarefasDetalhes,
    };
  }

  const metas: ProtocoloMetasResumo | null = metasRaw
    ? {
        status: metasRaw.status ?? null,
        dataApresentado: toIso(metasRaw.data_apresentado),
        dtPrevisao: toIso(metasRaw.dt_previsao),
        dtEntregaReal: toIso(metasRaw.dt_entrega_real),
        atrasoDias: metasRaw.atraso_dias ?? null,
        qtdRetrabalho: metasRaw.qtd_retrabalho ?? null,
        diasD1D2: metasRaw.dias_d1_d2 ?? null,
        diasD2D3: metasRaw.dias_d2_d3 ?? null,
        diasD3D4: metasRaw.dias_d3_d4 ?? null,
        diasD4D5: metasRaw.dias_d4_d5 ?? null,
        diasD5D8: metasRaw.dias_d5_d8 ?? null,
        diasD8D9: metasRaw.dias_d8_d9 ?? null,
        d1Protocolo: toIso(metasRaw.d1_protocolo),
        d1Escaneamento: toIso(metasRaw.d1_escaneamento),
        d2Contraditorio: toIso(metasRaw.d2_contraditorio),
        d3Extrato: toIso(metasRaw.d3_extrato),
        d4Qualificacao: toIso(metasRaw.d4_qualificacao),
        d5Calculo: toIso(metasRaw.d5_calculo),
        d8Impressao: toIso(metasRaw.d8_impressao),
        d9Preparacao: toIso(metasRaw.d9_preparacao),
        d9Conferencia: toIso(metasRaw.d9_conferencia),
        d10Entrega: toIso(metasRaw.d10_entrega),
        dBalcaoRegistrado: toIso(metasRaw.d_balcao_registrado),
        dBalcaoDevolvido: toIso(metasRaw.d_balcao_devolvido),
      }
    : null;

  const bi: ProtocoloBiResumo | null = biRaw
    ? {
        isRegistrado: Boolean(biRaw.IsRegistrado),
        isDevolucao: Boolean(biRaw.IsDevolucao),
        situacaoPrazo: biRaw.SituacaoPrazo ?? null,
        diasPrometidos: biRaw.DiasPrometidos ?? null,
        diasCorridos: biRaw.DiasCorridos ?? null,
        diasAtraso: biRaw.DiasAtraso ?? null,
        descAndamento: biRaw.DescAndamento ?? null,
        textoNotaDevolucao: biRaw.TextoNotaDevolucao ?? null,
        dtPrevisaoEntrega: toIso(biRaw.DtPrevisaoEntrega),
        dtAndamento: toIso(biRaw.DtAndamento),
      }
    : null;

  const retornos: ProtocoloRetornoItem[] = retornosRows.map((r) => ({
    idAndamento: String(r.idAndamento),
    tipoRetorno: r.tipoRetorno ?? null,
    familiaRetorno: r.familiaRetorno ?? null,
    classificacao: r.classificacao ?? null,
    dataRetorno: r.dataRetorno.toISOString(),
    usuarioOrigem: r.usuarioOrigem ?? null,
    usuarioDestinoRetorno: r.usuarioDestinoRetorno ?? null,
    observacao: r.observacao ?? null,
  }));

  const impressoes: ProtocoloImpressaoItem[] = impressoesRows.map((imp) => ({
    idAndamento: String(imp.idAndamento),
    tipoImpressao: imp.tipoImpressao,
    tipoAndamento: imp.tipoAndamento ?? null,
    siglaAndamento: imp.siglaAndamento ?? null,
    numeroLivro: imp.numeroLivro ?? null,
    matriculaLv2: extrairMatriculaLv2DeNumeroLivro(imp.numeroLivro),
    dataImpressao: imp.dataImpressao.toISOString(),
    operador: imp.operador ?? null,
    usuarioDestino: imp.usuarioDestino ?? null,
    observacao: imp.observacao ?? null,
  }));

  const cartorioVirtual: ProtocoloCvPedidoItemResumo[] = cvRows.map((p) => ({
    id: p.id,
    numeroPedido: p.numeroPedido,
    protocoloExterno: p.protocoloExterno ?? null,
    origem: p.origem,
    especieSolicitada: p.especieSolicitada,
    estadoOperacional: p.estadoOperacional,
    prioridade: p.prioridade,
    dataPedido: p.dataPedido.toISOString(),
    prazoPrevisto: p.prazoPrevisto ? p.prazoPrevisto.toISOString() : null,
    prenotacaoVinculada: p.prenotacaoVinculada ?? null,
    matriculas: Array.from(
      new Set(
        p.itens
          .map((i) => i.numeroMatricula)
          .filter((m): m is number => typeof m === 'number' && m > 0)
          .map(String)
      )
    ),
  }));

  const reurb: ProtocoloReurbResumo[] = reurbRows.map((r) => ({
    id: r.id,
    prenotacao: r.prenotacao,
    protocolo: r.protocolo,
    matricula: r.matricula,
    empreendimento: r.empreendimento ?? null,
    classificacaoFinal: r.classificacaoFinal,
    modalidade: r.modalidade,
    situacaoValidacao: r.situacaoValidacao,
    qtdBloqueios: r.qtdBloqueios,
    dataRegistro: r.dataRegistro ? r.dataRegistro.toISOString() : null,
    derivadas: r.derivadas.map((d) => d.matriculaDerivada),
  }));

  const mapaRegistral: ProtocoloMapaRegistralItem[] = mapaRows.map((m) => ({
    id: m.id,
    matricula: m.matricula,
    cnm: m.cnm ?? null,
    natureza: m.natureza,
    atoTipo: m.atoTipo ?? null,
    numeroAto: m.numeroAto ?? null,
    dataAto: m.dataAto ? m.dataAto.toISOString() : null,
    status: m.status,
    qtdErrosOnr: m.qtdErrosOnr,
    sicarEstadualDetectado: m.sicarEstadualDetectado ?? null,
    competenciaAno: m.competencia.ano,
    competenciaMes: m.competencia.mes,
    competenciaStatus: m.competencia.status,
  }));

  const matriculasVinculadas = extractLinkedMatriculasFromProtocoloSources({
    impressoes,
    cartorioVirtual,
    reurb,
    mapaRegistral,
  });

  const prazo = evaluateProtocoloPrazo({
    trajetoria,
    metas,
    bi,
    tarefas: tarefasDetalhes,
    hasProdutividadeSaida,
    hasProdutividadeRegistrado,
  });

  return {
    protocolo: protocoloNum,
    found: hasAny,
    prazo,
    trajetoria,
    metas,
    bi,
    tarefas: tarefasDetalhes,
    retornos,
    impressoes,
    cartorioVirtual,
    reurb,
    mapaRegistral,
    matriculasVinculadas,
  };
}
