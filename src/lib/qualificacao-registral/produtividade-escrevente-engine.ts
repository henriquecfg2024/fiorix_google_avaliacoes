/**
 * Motor puro de produtividade diária e periódica do Escrevente na Qualificação Registral.
 * Browser + Server safe (não importa Prisma nem módulos exclusivos de Node).
 */

import {
  statusCanonicoMeta,
  type StatusCanonicoQualificacao,
} from '@/lib/qualificacao-registral/dossie-workspace';

export type PeriodoProdutividadeEscrevente =
  | 'hoje'
  | '7d'
  | '15d'
  | '30d'
  | 'mes_atual'
  | 'data';

export interface PontoGraficoProdutividadeDTO {
  chave: string;
  label: string;
  conferidos: number;
  notasDevolutivas: number;
  emAnalise: number;
  total: number;
}

export interface DistribuicaoStatusProdutividadeDTO {
  chave: string;
  label: string;
  quantidade: number;
  percentual: number;
  corHex: string;
}

export interface ProtocoloProdutividadeItemDTO {
  numeroProtocolo: string;
  naturezaTitulo: string | null;
  matriculas: string[];
  statusCanonico: StatusCanonicoQualificacao;
  statusLabel: string;
  acoesNoPeriodo: number;
  ultimaAcaoTipo: string;
  ultimaAcaoEmIso: string;
  observacaoResumo: string | null;
}

export interface ProdutividadeEscreventeDTO {
  escrevente: {
    id: string;
    nome: string;
    papelRegistral: string;
    papelRegistralLabel: string;
    papelSistema: string;
    tenantNome: string;
  };
  periodo: {
    codigo: PeriodoProdutividadeEscrevente;
    dataRef: string;
    label: string;
    geradoEmIso: string;
    modoGrafico: 'HORARIO' | 'DIARIO';
  };
  kpis: {
    protocolosTrabalhados: number;
    conferidosHomologados: number;
    notasDevolutivas: number;
    emAndamento: number;
    documentosExportados: number;
    totalEventos: number;
    taxaConclusaoPct: number;
    mediaDiaria: number;
  };
  serieGrafico: PontoGraficoProdutividadeDTO[];
  distribuicaoStatus: DistribuicaoStatusProdutividadeDTO[];
  protocolosDetalhados: ProtocoloProdutividadeItemDTO[];
}

export interface AnotacaoProdutividadeInput {
  dossieId: string;
  numeroProtocolo: string;
  naturezaTitulo: string | null;
  matriculas: string[];
  statusCanonico: string;
  tipoAnotacao: string;
  texto: string;
  createdAt: Date;
}

export interface DossieProdutividadeInput {
  id: string;
  numeroProtocolo: string;
  naturezaTitulo: string | null;
  matriculas: string[];
  statusCanonico: string;
  qualificadorAtualId: string | null;
  gateUsuarioId: string | null;
  gateDecididoEm: Date | null;
  ultimaAtividadeEm: Date;
}

export interface ExportacaoProdutividadeInput {
  dossieId: string;
  numeroProtocolo: string;
  naturezaTitulo: string | null;
  matriculas: string[];
  statusCanonico: string;
  tipoDocumento: string;
  createdAt: Date;
}

const BRT_OFFSET_MS = 3 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

const MESES_PT = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
] as const;

export function formatarPapelRegistralAmigavel(papel: string | null | undefined): string {
  switch (String(papel || '').trim().toUpperCase()) {
    case 'OFICIAL':
      return 'Oficial';
    case 'OFICIAL_SUBSTITUTO':
      return 'Oficial Substituto';
    case 'ESCREVENTE_AUTORIZADO':
      return 'Escrevente Autorizado';
    default:
      return 'Escrevente / Apoio à Qualificação';
  }
}

export function normalizarPeriodoProdutividade(
  raw: string | null | undefined,
): PeriodoProdutividadeEscrevente {
  const v = String(raw || '').trim().toLowerCase();
  if (v === '7d' || v === '15d' || v === '30d' || v === 'mes_atual' || v === 'data') {
    return v;
  }
  return 'hoje';
}

export function validarDataRefIso(raw: string | null | undefined): string | null {
  const s = String(raw || '').trim();
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (!Number.isInteger(y) || y < 2020 || y > 2100) return null;
  if (!Number.isInteger(mo) || mo < 1 || mo > 12) return null;
  if (!Number.isInteger(d) || d < 1 || d > 31) return null;
  const check = new Date(Date.UTC(y, mo - 1, d));
  if (
    check.getUTCFullYear() !== y ||
    check.getUTCMonth() !== mo - 1 ||
    check.getUTCDate() !== d
  ) {
    return null;
  }
  return s;
}

function pad2(n: number): string {
  return String(Math.trunc(n)).padStart(2, '0');
}

function getBrtParts(date: Date): {
  year: number;
  month: number;
  day: number;
  hour: number;
  dateIso: string;
} {
  const shifted = new Date(date.getTime() - BRT_OFFSET_MS);
  const year = shifted.getUTCFullYear();
  const month = shifted.getUTCMonth() + 1;
  const day = shifted.getUTCDate();
  const hour = shifted.getUTCHours();
  return {
    year,
    month,
    day,
    hour,
    dateIso: `${year}-${pad2(month)}-${pad2(day)}`,
  };
}

function brtDateStartUtc(dateIso: string): Date {
  const [y, m, d] = dateIso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d, 0, 0, 0, 0) + BRT_OFFSET_MS);
}

function brtDateEndUtc(dateIso: string): Date {
  const [y, m, d] = dateIso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d, 23, 59, 59, 999) + BRT_OFFSET_MS);
}

function addDaysIso(dateIso: string, delta: number): string {
  const [y, m, d] = dateIso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d) + delta * DAY_MS);
  return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
}

function formatBrDate(dateIso: string): string {
  const [y, m, d] = dateIso.split('-');
  return `${d}/${m}/${y}`;
}

function formatBrShortDate(dateIso: string): string {
  const [, m, d] = dateIso.split('-');
  return `${d}/${m}`;
}

export interface JanelaProdutividadeBrt {
  periodo: PeriodoProdutividadeEscrevente;
  dataRef: string;
  startUtc: Date;
  endUtc: Date;
  diasNoPeriodo: number;
  modoGrafico: 'HORARIO' | 'DIARIO';
  label: string;
  chavesBuckets: string[];
}

export function resolverJanelaProdutividadeBrt(params: {
  periodo: PeriodoProdutividadeEscrevente;
  dataRef?: string | null;
  now?: Date;
}): JanelaProdutividadeBrt {
  const now = params.now ?? new Date();
  const hojeBrt = getBrtParts(now);
  const dataValida = validarDataRefIso(params.dataRef);

  if (params.periodo === 'data' && dataValida) {
    return {
      periodo: 'data',
      dataRef: dataValida,
      startUtc: brtDateStartUtc(dataValida),
      endUtc: brtDateEndUtc(dataValida),
      diasNoPeriodo: 1,
      modoGrafico: 'HORARIO',
      label:
        dataValida === hojeBrt.dateIso
          ? `Hoje (${formatBrDate(dataValida)})`
          : `Dia ${formatBrDate(dataValida)}`,
      chavesBuckets: Array.from({ length: 12 }, (_, idx) => pad2(idx + 8)),
    };
  }

  if (params.periodo === 'hoje' || params.periodo === 'data') {
    return {
      periodo: 'hoje',
      dataRef: hojeBrt.dateIso,
      startUtc: brtDateStartUtc(hojeBrt.dateIso),
      endUtc: brtDateEndUtc(hojeBrt.dateIso),
      diasNoPeriodo: 1,
      modoGrafico: 'HORARIO',
      label: `Hoje (${formatBrDate(hojeBrt.dateIso)})`,
      chavesBuckets: Array.from({ length: 12 }, (_, idx) => pad2(idx + 8)),
    };
  }

  if (params.periodo === 'mes_atual') {
    const startIso = `${hojeBrt.year}-${pad2(hojeBrt.month)}-01`;
    const endIso = hojeBrt.dateIso;
    const dias = Math.max(1, hojeBrt.day);
    const chaves: string[] = [];
    for (let i = 0; i < dias; i++) {
      chaves.push(addDaysIso(startIso, i));
    }
    const nomeMes = MESES_PT[hojeBrt.month - 1] ?? String(hojeBrt.month);
    return {
      periodo: 'mes_atual',
      dataRef: endIso,
      startUtc: brtDateStartUtc(startIso),
      endUtc: brtDateEndUtc(endIso),
      diasNoPeriodo: dias,
      modoGrafico: 'DIARIO',
      label: `Mês atual (${nomeMes}/${hojeBrt.year})`,
      chavesBuckets: chaves,
    };
  }

  const totalDias = params.periodo === '7d' ? 7 : params.periodo === '15d' ? 15 : 30;
  const startIso = addDaysIso(hojeBrt.dateIso, -(totalDias - 1));
  const endIso = hojeBrt.dateIso;
  const chaves: string[] = [];
  for (let i = 0; i < totalDias; i++) {
    chaves.push(addDaysIso(startIso, i));
  }

  return {
    periodo: params.periodo,
    dataRef: endIso,
    startUtc: brtDateStartUtc(startIso),
    endUtc: brtDateEndUtc(endIso),
    diasNoPeriodo: totalDias,
    modoGrafico: 'DIARIO',
    label: `Últimos ${totalDias} dias (${formatBrShortDate(startIso)} a ${formatBrDate(endIso)})`,
    chavesBuckets: chaves,
  };
}

type CategoriaResultado = 'CONFERIDO' | 'NOTA_DEVOLUTIVA' | 'EM_ANALISE';

function mapearTipoAcaoRotulo(tipo: string): string {
  switch (String(tipo || '').toUpperCase()) {
    case 'LIBERACAO':
      return 'Homologado';
    case 'EXIGENCIA':
      return 'Exigência / Nota Dev.';
    case 'ABERTURA':
      return 'Abertura de análise';
    case 'CONFERENCIA':
      return 'Conferência';
    case 'PARECER':
      return 'Parecer';
    case 'DUVIDA':
      return 'Dúvida registrada';
    case 'BLOQUEIO':
      return 'Encaminhado p/ bloqueio';
    case 'DESISTENCIA':
      return 'Devolvido à fila';
    case 'ESTORNO':
      return 'Conferido estornado';
    case 'EXPORTACAO_DOCX':
      return 'Documento exportado';
    case 'NOTA_DEVOLUTIVA':
      return 'Nota Devolutiva exportada';
    case 'MINUTA_ATO':
      return 'Minuta exportada';
    default:
      return 'Atividade registrada';
  }
}

function resumirObservacao(raw: string | null | undefined): string | null {
  const s = String(raw || '').replace(/\s+/g, ' ').trim();
  if (!s) return null;
  return s.length > 140 ? `${s.slice(0, 137)}...` : s;
}

function classificarStatusProtocolo(
  statusRaw: string,
  ev: { ultimaDecisaoEvento?: 'LIBERACAO' | 'ESTORNO' | 'DEVOLVIDO' | null },
): CategoriaResultado {
  const s = String(statusRaw || '').trim().toUpperCase();
  if (ev.ultimaDecisaoEvento === 'ESTORNO') {
    if (s === 'DEVOLVIDO_NOTA') return 'NOTA_DEVOLUTIVA';
    return 'EM_ANALISE';
  }
  if (s === 'HOMOLOGADO_PARA_WEBRI' || s === 'CONCLUIDO_WEBRI') {
    return 'CONFERIDO';
  }
  if (s === 'DEVOLVIDO_NOTA') {
    return 'NOTA_DEVOLUTIVA';
  }
  if (ev.ultimaDecisaoEvento === 'LIBERACAO') {
    return 'CONFERIDO';
  }
  if (ev.ultimaDecisaoEvento === 'DEVOLVIDO') {
    return 'NOTA_DEVOLUTIVA';
  }
  return 'EM_ANALISE';
}

function prioridadeCategoria(cat: CategoriaResultado): number {
  if (cat === 'CONFERIDO') return 3;
  if (cat === 'NOTA_DEVOLUTIVA') return 2;
  return 1;
}

export function agregarProdutividadeEscrevente(params: {
  escrevente: {
    id: string;
    nome: string;
    papelRegistral: string;
    papelSistema: string;
    tenantNome: string;
  };
  janela: JanelaProdutividadeBrt;
  anotacoes: readonly AnotacaoProdutividadeInput[];
  dossies: readonly DossieProdutividadeInput[];
  exportacoes: readonly ExportacaoProdutividadeInput[];
  now?: Date;
}): ProdutividadeEscreventeDTO {
  const now = params.now ?? new Date();
  const { janela } = params;

  interface AccProto {
    dossieId: string;
    numeroProtocolo: string;
    naturezaTitulo: string | null;
    matriculas: string[];
    statusCanonico: string;
    acoesNoPeriodo: number;
    exportacoesNoPeriodo: number;
    ultimaAcaoTipo: string;
    ultimaAcaoTipoRaw: string;
    ultimaAcaoAt: Date;
    observacaoResumo: string | null;
    ultimaDecisaoEvento: 'LIBERACAO' | 'ESTORNO' | 'DEVOLVIDO' | null;
    ultimaDecisaoAt: number;
    buckets: Map<string, CategoriaResultado>;
  }

  const protoMap = new Map<string, AccProto>();

  const ensureProto = (item: {
    dossieId: string;
    numeroProtocolo: string;
    naturezaTitulo: string | null;
    matriculas: string[];
    statusCanonico: string;
    refDate: Date;
  }): AccProto => {
    const key = item.dossieId || item.numeroProtocolo;
    let acc = protoMap.get(key);
    if (!acc) {
      acc = {
        dossieId: item.dossieId,
        numeroProtocolo: item.numeroProtocolo,
        naturezaTitulo: item.naturezaTitulo,
        matriculas: item.matriculas,
        statusCanonico: item.statusCanonico,
        acoesNoPeriodo: 0,
        exportacoesNoPeriodo: 0,
        ultimaAcaoTipo: 'Atividade registrada',
        ultimaAcaoTipoRaw: '',
        ultimaAcaoAt: item.refDate,
        observacaoResumo: null,
        ultimaDecisaoEvento: null,
        ultimaDecisaoAt: 0,
        buckets: new Map(),
      };
      protoMap.set(key, acc);
    } else {
      if (!acc.naturezaTitulo && item.naturezaTitulo) acc.naturezaTitulo = item.naturezaTitulo;
      if (acc.matriculas.length === 0 && item.matriculas.length > 0) acc.matriculas = item.matriculas;
      if (item.statusCanonico) acc.statusCanonico = item.statusCanonico;
    }
    return acc;
  };

  const bucketForDate = (dt: Date): string => {
    const parts = getBrtParts(dt);
    return janela.modoGrafico === 'HORARIO' ? pad2(parts.hour) : parts.dateIso;
  };

  const markBucket = (acc: AccProto, dt: Date, cat: CategoriaResultado) => {
    const bk = bucketForDate(dt);
    const prev = acc.buckets.get(bk);
    if (!prev || prioridadeCategoria(cat) > prioridadeCategoria(prev)) {
      acc.buckets.set(bk, cat);
    }
  };

  // Ordena cronologicamente para avaliar sequência LIBERACAO -> ESTORNO corretamente
  const anotacoesOrdenadas = [...params.anotacoes].sort(
    (a, b) => a.createdAt.getTime() - b.createdAt.getTime(),
  );

  for (const an of anotacoesOrdenadas) {
    const acc = ensureProto({
      dossieId: an.dossieId,
      numeroProtocolo: an.numeroProtocolo,
      naturezaTitulo: an.naturezaTitulo,
      matriculas: an.matriculas,
      statusCanonico: an.statusCanonico,
      refDate: an.createdAt,
    });
    acc.acoesNoPeriodo += 1;

    const tipoUpper = String(an.tipoAnotacao || '').toUpperCase();
    const ts = an.createdAt.getTime();
    let catEvento: CategoriaResultado = 'EM_ANALISE';
    if (tipoUpper === 'LIBERACAO') {
      if (ts >= acc.ultimaDecisaoAt) {
        acc.ultimaDecisaoEvento = 'LIBERACAO';
        acc.ultimaDecisaoAt = ts;
      }
      catEvento = 'CONFERIDO';
    } else if (tipoUpper === 'ESTORNO') {
      if (ts >= acc.ultimaDecisaoAt) {
        acc.ultimaDecisaoEvento = 'ESTORNO';
        acc.ultimaDecisaoAt = ts;
      }
      catEvento = 'EM_ANALISE';
    } else if (tipoUpper === 'EXIGENCIA' && String(an.statusCanonico).toUpperCase() === 'DEVOLVIDO_NOTA') {
      if (ts >= acc.ultimaDecisaoAt) {
        acc.ultimaDecisaoEvento = 'DEVOLVIDO';
        acc.ultimaDecisaoAt = ts;
      }
      catEvento = 'NOTA_DEVOLUTIVA';
    }
    markBucket(acc, an.createdAt, catEvento);

    if (ts >= acc.ultimaAcaoAt.getTime()) {
      acc.ultimaAcaoAt = an.createdAt;
      acc.ultimaAcaoTipoRaw = tipoUpper;
      acc.ultimaAcaoTipo = mapearTipoAcaoRotulo(tipoUpper);
      acc.observacaoResumo = resumirObservacao(an.texto);
    }
  }

  for (const d of params.dossies) {
    const refDt = d.gateDecididoEm && d.gateUsuarioId === params.escrevente.id
      ? d.gateDecididoEm
      : d.ultimaAtividadeEm;
    const inWindow =
      refDt.getTime() >= janela.startUtc.getTime() &&
      refDt.getTime() <= janela.endUtc.getTime();
    if (!inWindow) continue;

    const acc = ensureProto({
      dossieId: d.id,
      numeroProtocolo: d.numeroProtocolo,
      naturezaTitulo: d.naturezaTitulo,
      matriculas: d.matriculas,
      statusCanonico: d.statusCanonico,
      refDate: refDt,
    });
    if (acc.acoesNoPeriodo === 0) {
      acc.acoesNoPeriodo = 1;
      acc.ultimaAcaoTipo = statusCanonicoMeta(d.statusCanonico).shortLabel;
      acc.ultimaAcaoAt = refDt;
    }
    const cat = classificarStatusProtocolo(d.statusCanonico, {
      ultimaDecisaoEvento: acc.ultimaDecisaoEvento,
    });
    markBucket(acc, refDt, cat);
  }

  for (const exp of params.exportacoes) {
    const acc = ensureProto({
      dossieId: exp.dossieId,
      numeroProtocolo: exp.numeroProtocolo,
      naturezaTitulo: exp.naturezaTitulo,
      matriculas: exp.matriculas,
      statusCanonico: exp.statusCanonico,
      refDate: exp.createdAt,
    });
    acc.acoesNoPeriodo += 1;
    acc.exportacoesNoPeriodo += 1;
    const cat =
      String(exp.tipoDocumento || '').toUpperCase() === 'NOTA_DEVOLUTIVA'
        ? 'NOTA_DEVOLUTIVA'
        : classificarStatusProtocolo(exp.statusCanonico, {
            ultimaDecisaoEvento: acc.ultimaDecisaoEvento,
          });
    markBucket(acc, exp.createdAt, cat);
    if (exp.createdAt.getTime() >= acc.ultimaAcaoAt.getTime()) {
      acc.ultimaAcaoAt = exp.createdAt;
      acc.ultimaAcaoTipoRaw = String(exp.tipoDocumento || '').toUpperCase();
      acc.ultimaAcaoTipo = mapearTipoAcaoRotulo(exp.tipoDocumento);
    }
  }

  // Exclui do relatório protocolos estornados ou devolvidos/desistidos para a fila
  const deveExcluirDaProdutividade = (acc: AccProto): boolean => {
    const statusUpper = String(acc.statusCanonico || '').trim().toUpperCase();
    if (statusUpper === 'AGUARDANDO_QUALIFICACAO') return true;
    if (acc.ultimaAcaoTipoRaw === 'ESTORNO') return true;
    if (acc.ultimaAcaoTipoRaw === 'DESISTENCIA') return true;
    return false;
  };

  let conferidosHomologados = 0;
  let notasDevolutivas = 0;
  let emAndamento = 0;
  let documentosExportados = 0;
  let totalEventos = 0;

  const bucketStats = new Map<
    string,
    { conferidos: number; notasDevolutivas: number; emAnalise: number }
  >();
  for (const ch of janela.chavesBuckets) {
    bucketStats.set(ch, { conferidos: 0, notasDevolutivas: 0, emAnalise: 0 });
  }

  const protocolosDetalhados: ProtocoloProdutividadeItemDTO[] = [];

  for (const acc of protoMap.values()) {
    if (deveExcluirDaProdutividade(acc)) continue;

    documentosExportados += acc.exportacoesNoPeriodo;
    totalEventos += acc.acoesNoPeriodo;

    const cat = classificarStatusProtocolo(acc.statusCanonico, {
      ultimaDecisaoEvento: acc.ultimaDecisaoEvento,
    });
    if (cat === 'CONFERIDO') conferidosHomologados += 1;
    else if (cat === 'NOTA_DEVOLUTIVA') notasDevolutivas += 1;
    else emAndamento += 1;

    // Aloca no bucket da última ação registrada no período (sem duplicar o protocolo no mesmo gráfico)
    const primaryBucketKey = bucketForDate(acc.ultimaAcaoAt);
    let bs = bucketStats.get(primaryBucketKey);
    if (!bs) {
      bs = { conferidos: 0, notasDevolutivas: 0, emAnalise: 0 };
      bucketStats.set(primaryBucketKey, bs);
    }
    if (cat === 'CONFERIDO') bs.conferidos += 1;
    else if (cat === 'NOTA_DEVOLUTIVA') bs.notasDevolutivas += 1;
    else bs.emAnalise += 1;

    const statusMeta = statusCanonicoMeta(acc.statusCanonico);
    protocolosDetalhados.push({
      numeroProtocolo: acc.numeroProtocolo,
      naturezaTitulo: acc.naturezaTitulo,
      matriculas: acc.matriculas,
      statusCanonico: acc.statusCanonico as StatusCanonicoQualificacao,
      statusLabel: statusMeta.shortLabel,
      acoesNoPeriodo: acc.acoesNoPeriodo,
      ultimaAcaoTipo: acc.ultimaAcaoTipo,
      ultimaAcaoEmIso: acc.ultimaAcaoAt.toISOString(),
      observacaoResumo: acc.observacaoResumo,
    });
  }

  protocolosDetalhados.sort((a, b) =>
    b.ultimaAcaoEmIso.localeCompare(a.ultimaAcaoEmIso),
  );

  const chavesOrdenadas = Array.from(bucketStats.keys()).sort();
  const serieGrafico: PontoGraficoProdutividadeDTO[] = chavesOrdenadas.map((chave) => {
    const st = bucketStats.get(chave) ?? {
      conferidos: 0,
      notasDevolutivas: 0,
      emAnalise: 0,
    };
    const total = st.conferidos + st.notasDevolutivas + st.emAnalise;
    const label = janela.modoGrafico === 'HORARIO' ? `${chave}h` : formatBrShortDate(chave);
    return {
      chave,
      label,
      conferidos: st.conferidos,
      notasDevolutivas: st.notasDevolutivas,
      emAnalise: st.emAnalise,
      total,
    };
  });

  const protocolosTrabalhados = protocolosDetalhados.length;
  const concluidos = conferidosHomologados + notasDevolutivas;
  const taxaConclusaoPct =
    protocolosTrabalhados > 0 ? Math.round((concluidos / protocolosTrabalhados) * 100) : 0;
  const mediaDiaria = Number(
    (protocolosTrabalhados / Math.max(1, janela.diasNoPeriodo)).toFixed(1),
  );

  const pct = (qtd: number) =>
    protocolosTrabalhados > 0 ? Math.round((qtd / protocolosTrabalhados) * 100) : 0;

  const distribuicaoStatus: DistribuicaoStatusProdutividadeDTO[] = [
    {
      chave: 'conferidos',
      label: 'Conferidos / Homologados',
      quantidade: conferidosHomologados,
      percentual: pct(conferidosHomologados),
      corHex: '#059669',
    },
    {
      chave: 'notas_devolutivas',
      label: 'Notas Devolutivas',
      quantidade: notasDevolutivas,
      percentual: pct(notasDevolutivas),
      corHex: '#E11D48',
    },
    {
      chave: 'em_analise',
      label: 'Em análise / Andamento',
      quantidade: emAndamento,
      percentual: pct(emAndamento),
      corHex: '#2563EB',
    },
  ];

  return {
    escrevente: {
      id: params.escrevente.id,
      nome: params.escrevente.nome,
      papelRegistral: params.escrevente.papelRegistral,
      papelRegistralLabel: formatarPapelRegistralAmigavel(params.escrevente.papelRegistral),
      papelSistema: params.escrevente.papelSistema,
      tenantNome: params.escrevente.tenantNome,
    },
    periodo: {
      codigo: janela.periodo,
      dataRef: janela.dataRef,
      label: janela.label,
      geradoEmIso: now.toISOString(),
      modoGrafico: janela.modoGrafico,
    },
    kpis: {
      protocolosTrabalhados,
      conferidosHomologados,
      notasDevolutivas,
      emAndamento,
      documentosExportados,
      totalEventos,
      taxaConclusaoPct,
      mediaDiaria,
    },
    serieGrafico,
    distribuicaoStatus,
    protocolosDetalhados: protocolosDetalhados.slice(0, 100),
  };
}
