import { prisma } from '@/lib/prisma';
import { extrairMatriculaLv2DeNumeroLivro } from '@/lib/navigation/entity-links';
import { consultarMatriculaOcrContingencia } from '@/lib/qualificacao-registral/lv2-ocr-provider';
import {
  construirResumoMatriculaDeBackupLv2,
  type MatriculaResumoBackupLv2DTO,
} from '@/lib/qualificacao-registral/lv2-hibrido-engine';

const MAX_MATRICULA_NUM = 99_999_999;

const STRICT_MATRICULA_REGEX =
  /^(?:(?:mat(?:r[íi]cula)?|lv\.?\s*2|livro\s*2)\.?\s*(?:n[º°o.]*\s*)?)?(\d[\d.\-\s]*)$/i;

export function parseMatriculaNumber(raw: string | number | null | undefined): number | null {
  if (raw === null || raw === undefined) return null;
  let text = String(raw);
  if (typeof raw === 'string') {
    try {
      text = decodeURIComponent(text);
    } catch {
      return null;
    }
  }
  const match = STRICT_MATRICULA_REGEX.exec(text.trim());
  if (!match?.[1]) return null;
  const digits = match[1].replace(/\D+/g, '');
  if (!digits || digits.length > 8) return null;
  const num = Number(digits);
  if (!Number.isSafeInteger(num) || num <= 0 || num > MAX_MATRICULA_NUM) return null;
  return num;
}

export interface MatriculaManifestacaoItem {
  id: string;
  fichaId: string;
  status: string;
  versao: number;
  numeroProcesso: string | null;
  requerente: string | null;
  escrevente: string | null;
  subdistrito: string | null;
  finalizadoEm: string | null;
  updatedAt: string;
}

export interface MatriculaMapaRegistralItem {
  id: string;
  competenciaAno: number;
  competenciaMes: number;
  competenciaStatus: string;
  cnm: string | null;
  natureza: string;
  atoTipo: string | null;
  numeroAto: string | null;
  dataAto: string | null;
  protocoloPrenotacao: number | null;
  status: string;
  qtdErrosOnr: number;
  sicarEstadualDetectado: string | null;
}

export interface MatriculaReurbMatrizItem {
  id: string;
  prenotacao: number;
  protocolo: string;
  empreendimento: string | null;
  classificacaoFinal: string;
  modalidade: string;
  situacaoValidacao: string;
  qtdBloqueios: number;
  dataRegistro: string | null;
  derivadas: Array<{ matriculaDerivada: number; categoriaArea: string; incluirNoJson: boolean }>;
}

export interface MatriculaReurbDerivadaItem {
  id: string;
  regularizacaoId: string;
  matrizMatricula: number;
  prenotacao: number;
  protocolo: string;
  empreendimento: string | null;
  categoriaArea: string;
  dataAbertura: string | null;
  incluirNoJson: boolean;
}

export interface MatriculaCvPedidoResumo {
  itemId: string;
  pedidoId: string;
  numeroPedido: string;
  protocoloExterno: string | null;
  origem: string;
  especieSolicitada: string;
  estadoOperacional: string;
  dataPedido: string;
  prenotacaoVinculada: string | null;
  naturezaDescricao: string;
  statusItem: string;
}

export interface MatriculaImpressaoResumo {
  idAndamento: string;
  numeroPrenotacao: number;
  tipoImpressao: string;
  tipoAndamento: string | null;
  numeroLivro: string | null;
  dataImpressao: string;
  operador: string | null;
}

export interface MatriculaFichaData {
  matricula: number;
  found: boolean;
  manifestacoes: MatriculaManifestacaoItem[];
  mapaRegistral: MatriculaMapaRegistralItem[];
  reurbComoMatriz: MatriculaReurbMatrizItem[];
  reurbComoDerivada: MatriculaReurbDerivadaItem[];
  cartorioVirtual: MatriculaCvPedidoResumo[];
  impressoes: MatriculaImpressaoResumo[];
  protocolosVinculados: string[];
  acervoLv2: MatriculaResumoBackupLv2DTO | null;
}

interface RawManifestacaoRow {
  id: string;
  fichaId: string;
  status: string;
  versao: number;
  numeroProcesso: string | null;
  requerente: string | null;
  escrevente: string | null;
  subdistrito: string | null;
  finalizadoEm: Date | string | null;
  updatedAt: Date | string;
}

function safeIso(v: Date | string | null | undefined): string | null {
  if (!v) return null;
  if (v instanceof Date) return v.toISOString();
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? String(v) : d.toISOString();
}

export async function loadMatriculaFicha(
  tenantId: string,
  matriculaNum: number
): Promise<MatriculaFichaData> {
  const matStr = String(matriculaNum);

  const [
    manifestacoesRows,
    mapaRows,
    reurbMatrizRows,
    reurbDerivadaRows,
    cvItensRows,
    impressoesRaw,
    backupLv2Outcome,
  ] = await Promise.all([
    prisma
      .$queryRawUnsafe<RawManifestacaoRow[]>(
        `SELECT "id", "fichaId", "status", "versao", "numeroProcesso",
                "requerente", "escrevente", "subdistrito", "finalizadoEm", "updatedAt"
         FROM public."DocumentManifestacao"
         WHERE "tenantId" = $1
           AND regexp_replace(COALESCE("matricula", ''), '\\D', '', 'g') = $2
         ORDER BY "updatedAt" DESC
         LIMIT 25`,
        tenantId,
        matStr
      )
      .catch(() => [] as RawManifestacaoRow[]),
    prisma.mapaRegistralItem
      .findMany({
        where: { tenantId, matricula: matriculaNum },
        include: {
          competencia: {
            select: { ano: true, mes: true, status: true },
          },
        },
        orderBy: { dataAto: 'desc' },
        take: 30,
      })
      .catch(() => []),
    prisma.fiorixReurbRegularizacao
      .findMany({
        where: { tenantId, matricula: matriculaNum },
        include: {
          derivadas: {
            select: { matriculaDerivada: true, categoriaArea: true, incluirNoJson: true },
            orderBy: { matriculaDerivada: 'asc' },
            take: 50,
          },
        },
        take: 10,
      })
      .catch(() => []),
    prisma.fiorixReurbDerivada
      .findMany({
        where: { tenantId, matriculaDerivada: matriculaNum },
        include: {
          regularizacao: {
            select: {
              id: true,
              matricula: true,
              prenotacao: true,
              protocolo: true,
              empreendimento: true,
            },
          },
        },
        take: 10,
      })
      .catch(() => []),
    prisma.fiorixCvPedidoItem
      .findMany({
        where: { tenantId, numeroMatricula: matriculaNum },
        include: {
          pedido: {
            select: {
              id: true,
              numeroPedido: true,
              protocoloExterno: true,
              origem: true,
              especieSolicitada: true,
              estadoOperacional: true,
              dataPedido: true,
              prenotacaoVinculada: true,
            },
          },
        },
        orderBy: { createdAt: 'desc' },
        take: 30,
      })
      .catch(() => []),
    prisma.fiorixImpressoesDados
      .findMany({
        where: {
          tenantId,
          numeroLivro: { contains: matStr },
        },
        orderBy: { dataImpressao: 'desc' },
        take: 40,
      })
      .catch(() => []),
    consultarMatriculaOcrContingencia(tenantId, matriculaNum).catch(() => null),
  ]);

  const impressoes: MatriculaImpressaoResumo[] = impressoesRaw
    .filter((r) => extrairMatriculaLv2DeNumeroLivro(r.numeroLivro) === matStr)
    .map((r) => ({
      idAndamento: String(r.idAndamento),
      numeroPrenotacao: r.numeroPrenotacao,
      tipoImpressao: r.tipoImpressao,
      tipoAndamento: r.tipoAndamento ?? null,
      numeroLivro: r.numeroLivro ?? null,
      dataImpressao: r.dataImpressao.toISOString(),
      operador: r.operador ?? null,
    }));

  const manifestacoes: MatriculaManifestacaoItem[] = manifestacoesRows.map((m) => ({
    id: String(m.id),
    fichaId: String(m.fichaId),
    status: String(m.status),
    versao: Number(m.versao || 1),
    numeroProcesso: m.numeroProcesso ?? null,
    requerente: m.requerente ?? null,
    escrevente: m.escrevente ?? null,
    subdistrito: m.subdistrito ?? null,
    finalizadoEm: safeIso(m.finalizadoEm),
    updatedAt: safeIso(m.updatedAt) || new Date().toISOString(),
  }));

  const mapaRegistral: MatriculaMapaRegistralItem[] = mapaRows.map((m) => ({
    id: m.id,
    competenciaAno: m.competencia.ano,
    competenciaMes: m.competencia.mes,
    competenciaStatus: m.competencia.status,
    cnm: m.cnm ?? null,
    natureza: m.natureza,
    atoTipo: m.atoTipo ?? null,
    numeroAto: m.numeroAto ?? null,
    dataAto: m.dataAto ? m.dataAto.toISOString() : null,
    protocoloPrenotacao: m.protocoloPrenotacao ?? null,
    status: m.status,
    qtdErrosOnr: m.qtdErrosOnr,
    sicarEstadualDetectado: m.sicarEstadualDetectado ?? null,
  }));

  const reurbComoMatriz: MatriculaReurbMatrizItem[] = reurbMatrizRows.map((r) => ({
    id: r.id,
    prenotacao: r.prenotacao,
    protocolo: r.protocolo,
    empreendimento: r.empreendimento ?? null,
    classificacaoFinal: r.classificacaoFinal,
    modalidade: r.modalidade,
    situacaoValidacao: r.situacaoValidacao,
    qtdBloqueios: r.qtdBloqueios,
    dataRegistro: r.dataRegistro ? r.dataRegistro.toISOString() : null,
    derivadas: r.derivadas.map((d) => ({
      matriculaDerivada: d.matriculaDerivada,
      categoriaArea: d.categoriaArea,
      incluirNoJson: d.incluirNoJson,
    })),
  }));

  const reurbComoDerivada: MatriculaReurbDerivadaItem[] = reurbDerivadaRows.map((d) => ({
    id: d.id,
    regularizacaoId: d.regularizacaoId,
    matrizMatricula: d.regularizacao.matricula,
    prenotacao: d.regularizacao.prenotacao,
    protocolo: d.regularizacao.protocolo,
    empreendimento: d.regularizacao.empreendimento ?? null,
    categoriaArea: d.categoriaArea,
    dataAbertura: d.dataAbertura ? d.dataAbertura.toISOString() : null,
    incluirNoJson: d.incluirNoJson,
  }));

  const cartorioVirtual: MatriculaCvPedidoResumo[] = cvItensRows.map((item) => ({
    itemId: item.id,
    pedidoId: item.pedido.id,
    numeroPedido: item.pedido.numeroPedido,
    protocoloExterno: item.pedido.protocoloExterno ?? null,
    origem: item.pedido.origem,
    especieSolicitada: item.pedido.especieSolicitada,
    estadoOperacional: item.pedido.estadoOperacional,
    dataPedido: item.pedido.dataPedido.toISOString(),
    prenotacaoVinculada: item.pedido.prenotacaoVinculada ?? null,
    naturezaDescricao: item.naturezaDescricao,
    statusItem: item.statusItem,
  }));

  const protSet = new Set<string>();
  const addProt = (val: string | number | null | undefined) => {
    if (val === null || val === undefined) return;
    const digits = String(val).replace(/\D+/g, '');
    if (digits.length >= 3 && digits.length <= 9) protSet.add(digits);
  };

  for (const m of mapaRegistral) addProt(m.protocoloPrenotacao);
  for (const r of reurbComoMatriz) {
    addProt(r.prenotacao);
    addProt(r.protocolo);
  }
  for (const d of reurbComoDerivada) {
    addProt(d.prenotacao);
    addProt(d.protocolo);
  }
  for (const cv of cartorioVirtual) addProt(cv.prenotacaoVinculada);
  for (const imp of impressoes) addProt(imp.numeroPrenotacao);
  for (const mf of manifestacoes) addProt(mf.numeroProcesso);

  const acervoLv2: MatriculaResumoBackupLv2DTO | null =
    backupLv2Outcome?.record && backupLv2Outcome.fonte !== 'nenhuma'
      ? construirResumoMatriculaDeBackupLv2(backupLv2Outcome.record, backupLv2Outcome.fonte)
      : null;

  const found =
    Boolean(acervoLv2) ||
    manifestacoes.length > 0 ||
    mapaRegistral.length > 0 ||
    reurbComoMatriz.length > 0 ||
    reurbComoDerivada.length > 0 ||
    cartorioVirtual.length > 0 ||
    impressoes.length > 0;

  return {
    matricula: matriculaNum,
    found,
    manifestacoes,
    mapaRegistral,
    reurbComoMatriz,
    reurbComoDerivada,
    cartorioVirtual,
    impressoes,
    protocolosVinculados: Array.from(protSet).sort((a, b) => Number(b) - Number(a)),
    acervoLv2,
  };
}
