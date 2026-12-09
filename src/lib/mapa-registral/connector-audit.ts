import { randomUUID } from 'node:crypto';
import type { Prisma } from '@prisma/client';
import { resolveEffectiveDocumentConnector } from '@/lib/connector/ha-manager';
import { createJob, readSearch } from '@/lib/documental/store';
import { prisma } from '@/lib/prisma';
import {
  calcularPrazoLegalCompetencia,
  isCompetenciaAnteriorExigencia,
  isCompetenciaEmAtraso,
  isCompetenciaMesVigente,
  validarFormatoCarFederal,
  validarImovelIndividualOnrV130,
} from './onr-validator';
import type {
  CarMatchFonte,
  CarSuggestionDTO,
  GeoMetadataDTO,
  MapaRegistralItemDTO,
  MapaRegistralNatureza,
  OnrValidationErrorDTO,
} from './types';
import { cruzarCompetenciaComBaseSicar, parseGeoMetadataValue } from './sicar-matcher';

export interface AuditoriaConnectorCandidato {
  recordKey: string;
  matricula: number;
  cnm: string;
  cnmCalculadoAutomaticamente: boolean;
  natureza: MapaRegistralNatureza;
  atoTipo: string | null;
  tipoAto: number | null;
  numeroAto: string | null;
  dataAto: string | null;
  protocoloPrenotacao: number | null;
  dataProtocoloPrenotacao: string | null;
  decisaoJud: boolean;
  sinalizacaoIptu: boolean;
  sicarEstadualDetectado: string | null;
  entidadeFederalDetectada: string | null;
  statusInicial: 'PENDENTE_REVISAO' | 'DESCARTADO';
  motivoDescarte: string | null;
  categoriaExclusao: string | null;
  trechoOcr: string | null;
  geoMetadata?: GeoMetadataDTO | null;
  payloadJson: Record<string, unknown>;
}

export interface AuditoriaConnectorResult {
  sucesso?: boolean;
  auditadoEm?: string;
  duracaoMs?: number;
  ano?: number;
  mes?: number;
  cns?: string;
  totalCandidatosBrutos?: number;
  fontes?: { siplaniaOk?: boolean; webriOk?: boolean };
  itens?: AuditoriaConnectorCandidato[];
  erro?: string | null;
  error?: string | null;
}

export interface AuditCompetenciaOutcome {
  ok: boolean;
  statusHttp: number;
  connectorId: string | null;
  auditadoEm: string | null;
  totalCandidatosBrutos: number;
  inseridosOuAtualizados: number;
  siplaniaOk: boolean;
  webriOk: boolean;
  error?: string;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function parseSqlDateOnly(raw: string | null | undefined): Date | null {
  if (!raw) return null;
  const iso = String(raw).trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const d = new Date(`${iso}T00:00:00.000Z`);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function isCompetenciaRegularizadaStatus(status: string): boolean {
  return status === 'CONCLUIDO' || status === 'ENVIO_RETROATIVO' || status === 'AUSENCIA_DECLARADA';
}

function toSaoPauloDateStr(d: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d);
}

export function resolverStatusCompetencia(params: {
  ano: number;
  mes: number;
  qtdAtivos: number;
  qtdRurais?: number;
  qtdUrbanosFederais?: number;
  qtdAptos: number;
  qtdComPendencia: number;
  prazoLegal?: Date | null;
  ausenciaDeclaradaEm: Date | null;
  exportacoes: Array<{
    escopo: string;
    modoGeracao: string;
    enviadoEm: Date | null;
    statusEnvio?: string | null;
    qtdImoveis?: number | null;
  }>;
}): string {
  const {
    ano,
    mes,
    qtdAtivos,
    qtdRurais,
    qtdUrbanosFederais,
    qtdAptos,
    qtdComPendencia,
    prazoLegal,
    ausenciaDeclaradaEm,
    exportacoes,
  } = params;

  if (ausenciaDeclaradaEm) {
    return 'AUSENCIA_DECLARADA';
  }

  // Ignora lotes SUBSTITUIDO ou ainda em "Aguardando upload" (`enviadoEm === null`)
  const oficiaisEnviadas = exportacoes.filter(
    (e) =>
      e.modoGeracao === 'OFICIAL' &&
      e.enviadoEm !== null &&
      e.statusEnvio !== 'SUBSTITUIDO',
  );

  if (isCompetenciaAnteriorExigencia(ano, mes)) {
    return oficiaisEnviadas.length > 0 ? 'CONCLUIDO' : 'ANTERIOR_EXIGENCIA';
  }

  if (oficiaisEnviadas.length > 0) {
    const ruraisCount = qtdRurais ?? qtdAtivos;
    const urbanosCount = qtdUrbanosFederais ?? 0;
    const precisaRural = ruraisCount > 0;
    const precisaUrbano = urbanosCount > 0;

    const ruralEnviados = oficiaisEnviadas.filter((e) => e.escopo === 'RURAL');
    const urbanoEnviados = oficiaisEnviadas.filter((e) => e.escopo === 'URBANO');

    const ruralCoberto =
      !precisaRural ||
      (ruralEnviados.length > 0 &&
        ruralEnviados.some((e) => e.qtdImoveis == null || e.qtdImoveis >= ruraisCount));
    const urbanoCoberto =
      !precisaUrbano ||
      (urbanoEnviados.length > 0 &&
        urbanoEnviados.some((e) => e.qtdImoveis == null || e.qtdImoveis >= urbanosCount));

    const todosEscoposCobertos =
      (qtdAtivos === 0 && oficiaisEnviadas.length > 0) ||
      (ruralCoberto && urbanoCoberto && qtdComPendencia === 0);

    if (todosEscoposCobertos) {
      const prazoDate = prazoLegal ?? calcularPrazoLegalCompetencia(ano, mes);
      const prazoStr = prazoDate.toISOString().slice(0, 10);
      const maxEnviadoMs = Math.max(
        ...oficiaisEnviadas.map((e) => (e.enviadoEm ? e.enviadoEm.getTime() : 0)),
      );
      const enviadoStr = toSaoPauloDateStr(new Date(maxEnviadoMs));
      return enviadoStr > prazoStr ? 'ENVIO_RETROATIVO' : 'CONCLUIDO';
    }

    return 'ENVIADO_PARCIAL';
  }

  if (isCompetenciaMesVigente(ano, mes)) {
    return 'MES_VIGENTE';
  }

  if (qtdAtivos > 0 && qtdComPendencia === 0 && qtdAptos === qtdAtivos) {
    return 'VALIDADO_ONR';
  }

  if (qtdAtivos > 0) {
    return isCompetenciaEmAtraso(ano, mes) ? 'EM_ATRASO' : 'EM_REVISAO';
  }

  return isCompetenciaEmAtraso(ano, mes) ? 'EM_ATRASO' : 'AGUARDANDO_ENVIO';
}

export async function recalcularCompetenciaNoBanco(
  tenantId: string,
  competenciaId: string,
): Promise<void> {
  const comp = await prisma.mapaRegistralCompetencia.findFirst({
    where: { id: competenciaId, tenantId },
    include: {
      exportacoes: {
        select: {
          escopo: true,
          modoGeracao: true,
          enviadoEm: true,
          statusEnvio: true,
          qtdImoveis: true,
        },
      },
    },
  });
  if (!comp) return;

  const itens = await prisma.mapaRegistralItem.findMany({
    where: { tenantId, competenciaId },
    select: { natureza: true, status: true, errosValidacaoJson: true },
  });

  const ativos = itens.filter((it) => it.status !== 'DESCARTADO');
  const qtdRurais = ativos.filter((it) => it.natureza === 'RURAL').length;
  const qtdUrbanosFederais = ativos.filter((it) => it.natureza === 'URBANO_FEDERAL').length;
  const qtdAptos = ativos.filter((it) => it.status === 'APTO').length;
  const qtdComPendencia = ativos.filter((it) => it.status !== 'APTO').length;
  const qtdDescartados = itens.filter((it) => it.status === 'DESCARTADO').length;

  const nextStatus = resolverStatusCompetencia({
    ano: comp.ano,
    mes: comp.mes,
    qtdAtivos: ativos.length,
    qtdRurais,
    qtdUrbanosFederais,
    qtdAptos,
    qtdComPendencia,
    prazoLegal: comp.prazoLegal,
    ausenciaDeclaradaEm: comp.ausenciaDeclaradaEm,
    exportacoes: comp.exportacoes,
  });

  await prisma.mapaRegistralCompetencia.update({
    where: { id: competenciaId },
    data: {
      qtdRurais,
      qtdUrbanosFederais,
      qtdAptos,
      qtdComPendencia,
      qtdDescartados,
      status: nextStatus,
    },
  });
}

function normalizeSncrDigits(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const digits = raw.replace(/\D/g, '');
  return digits.length >= 12 ? digits : null;
}

const JACU_PESSEGO_ALT_CAR = 'SP-3550308-C1BD2C2692CA434C91709C706ADF19FB';
const JACU_PESSEGO_PRIMARY_CAR = 'SP-3550308-C135C799B7F3480EBC471AA5146E9B92';

export async function garantirCompetenciaRegistro(params: {
  tenantId: string;
  ano: number;
  mes: number;
  cns?: string;
}) {
  const { tenantId, ano, mes, cns = '124594' } = params;
  const existente = await prisma.mapaRegistralCompetencia.findUnique({
    where: {
      tenantId_ano_mes: { tenantId, ano, mes },
    },
  });
  if (existente) return existente;

  return prisma.mapaRegistralCompetencia.create({
    data: {
      id: randomUUID(),
      tenantId,
      ano,
      mes,
      cns,
      status: isCompetenciaAnteriorExigencia(ano, mes)
        ? 'ANTERIOR_EXIGENCIA'
        : isCompetenciaMesVigente(ano, mes)
          ? 'MES_VIGENTE'
          : isCompetenciaEmAtraso(ano, mes)
            ? 'EM_ATRASO'
            : 'AGUARDANDO_ENVIO',
      prazoLegal: calcularPrazoLegalCompetencia(ano, mes),
    },
  });
}

export async function persistirResultadoAuditoriaCompetencia(params: {
  tenantId: string;
  ano: number;
  mes: number;
  cns: string;
  auditadoEm: string;
  candidatos: AuditoriaConnectorCandidato[];
}): Promise<number> {
  const comp = await garantirCompetenciaRegistro({
    tenantId: params.tenantId,
    ano: params.ano,
    mes: params.mes,
    cns: params.cns,
  });

  // Carrega memória permanente e exportações oficiais já enviadas desta competência
  const mats = [...new Set(params.candidatos.map((c) => c.matricula))];
  const [memoriaList, memoriaAllCars, exportacoesEnviadas, baseSicarCount, jacuAltCarRow] =
    await Promise.all([
      mats.length > 0
        ? prisma.mapaRegistralCadastroImovel.findMany({
            where: { tenantId: params.tenantId, matricula: { in: mats } },
          })
        : Promise.resolve([]),
      prisma.mapaRegistralCadastroImovel.findMany({
        where: {
          tenantId: params.tenantId,
          carFederal: { not: null },
        },
        select: { sicarEstadual: true, codSncr: true, carFederal: true },
      }),
      prisma.mapaRegistralExportacao.findMany({
        where: {
          tenantId: params.tenantId,
          competenciaId: comp.id,
          modoGeracao: 'OFICIAL',
          enviadoEm: { not: null },
        },
        select: { escopo: true },
      }),
      prisma.mapaRegistralCarBase.count(),
      prisma.mapaRegistralCarBase.findUnique({
        where: { codImovel: JACU_PESSEGO_ALT_CAR },
        select: {
          codImovel: true,
          numAreaHa: true,
          datCriacao: true,
          indStatus: true,
          desCondic: true,
          municipio: true,
          uf: true,
        },
      }),
    ]);
  const memoriaByMat = new Map(memoriaList.map((m) => [m.matricula, m]));
  const carBySicarMem = new Map<string, string>();
  const carBySncrMem = new Map<string, string>();
  for (const m of memoriaAllCars) {
    if (!m.carFederal) continue;
    if (m.sicarEstadual?.trim() && !carBySicarMem.has(m.sicarEstadual.trim())) {
      carBySicarMem.set(m.sicarEstadual.trim(), m.carFederal);
    }
    const sncrNorm = normalizeSncrDigits(m.codSncr);
    if (sncrNorm && !carBySncrMem.has(sncrNorm)) {
      carBySncrMem.set(sncrNorm, m.carFederal);
    }
  }
  const compFechadaSemRetif =
    !comp.retificacaoAbertaEm && isCompetenciaRegularizadaStatus(comp.status);
  const enviouRural = compFechadaSemRetif || exportacoesEnviadas.some((e) => e.escopo === 'RURAL');
  const enviouUrbano = compFechadaSemRetif || exportacoesEnviadas.some((e) => e.escopo === 'URBANO');

  const protectedNaturezas: MapaRegistralNatureza[] = [];
  if (enviouRural) protectedNaturezas.push('RURAL');
  if (enviouUrbano) protectedNaturezas.push('URBANO_FEDERAL');

  let count = 0;
  for (const cand of params.candidatos) {
    if (protectedNaturezas.includes(cand.natureza)) {
      continue;
    }

    const memoria = memoriaByMat.get(cand.matricula);
    const carBySicar = cand.sicarEstadualDetectado
      ? carBySicarMem.get(cand.sicarEstadualDetectado.trim())
      : undefined;
    const sncrCand = normalizeSncrDigits(cand.payloadJson?.cod_sncr ?? memoria?.codSncr);
    const carBySncr = sncrCand ? carBySncrMem.get(sncrCand) : undefined;
    const payload: Record<string, unknown> = { ...(cand.payloadJson || {}) };

    const ocrCar =
      typeof payload.car === 'string' && validarFormatoCarFederal(payload.car)
        ? payload.car.trim().toUpperCase()
        : null;
    if (ocrCar) {
      payload.car = ocrCar;
    }

    const carFromMem = memoria?.carFederal || carBySicar || carBySncr || null;
    if (memoria || carFromMem) {
      if (memoria?.cnm) payload.cnm = memoria.cnm;
      if (!ocrCar && carFromMem && cand.natureza === 'RURAL' && !cand.decisaoJud) {
        payload.car = carFromMem;
      }
      if (memoria?.cib && !payload.cib) payload.cib = memoria.cib;
      if (memoria?.codSncr && !payload.cod_sncr) payload.cod_sncr = memoria.codSncr;
      if (memoria?.nomeImovel && !payload.nome_imovel) {
        payload.imovel_possui_nome = true;
        payload.nome_imovel = memoria.nomeImovel;
      }
      if (memoria?.certificacaoIncra) payload.certificacao_incra = true;

      const dadosImov = Array.isArray(payload.dados_imovel)
        ? (payload.dados_imovel as Array<Record<string, unknown>>)
        : [];
      if (memoria && dadosImov[0]) {
        if (memoria.logradouro && (!dadosImov[0].logradouro || dadosImov[0].logradouro === 'Endereço a confirmar no OCR')) {
          dadosImov[0].logradouro = memoria.logradouro;
        }
        if (memoria.complemento && !dadosImov[0].complemento) {
          dadosImov[0].complemento = memoria.complemento;
        }
        if (memoria.cep && (!dadosImov[0].cep || dadosImov[0].cep === '00000000')) {
          dadosImov[0].cep = memoria.cep;
        }
        if (memoria.areaTotalM2 && cand.natureza === 'URBANO_FEDERAL' && !dadosImov[0].area_m2) {
          dadosImov[0].area_m2 = memoria.areaTotalM2;
        }
      }
    }

    const isJacuPessego =
      cand.natureza === 'RURAL' &&
      !cand.decisaoJud &&
      (cand.sicarEstadualDetectado === '35503080318542' || sncrCand === '6383580114871') &&
      payload.car === JACU_PESSEGO_PRIMARY_CAR;
    const extraSuggestions: CarSuggestionDTO[] | null =
      isJacuPessego && jacuAltCarRow
        ? [
            {
              codImovel: jacuAltCarRow.codImovel,
              score: 86,
              numAreaHa: jacuAltCarRow.numAreaHa,
              areaDiffPct: null,
              distM: 0,
              inside: true,
              datCriacao: jacuAltCarRow.datCriacao,
              indStatus: jacuAltCarRow.indStatus,
              desCondic: jacuAltCarRow.desCondic,
              municipio: jacuAltCarRow.municipio,
              uf: jacuAltCarRow.uf,
              motivos: [
                'Alternativa oficial GPKG SICAR no mesmo SNCR (gleba retificada de ~3,85 ha)',
              ],
            },
          ]
        : null;

    const val = validarImovelIndividualOnrV130({
      cns: params.cns,
      imovel: payload,
    });
    const erros: OnrValidationErrorDTO[] = val.errors;

    const existingItem = await prisma.mapaRegistralItem.findUnique({
      where: {
        tenantId_competenciaId_recordKey: {
          tenantId: params.tenantId,
          competenciaId: comp.id,
          recordKey: cand.recordKey,
        },
      },
      select: { id: true, status: true, revisadoEm: true },
    });

    // Preserva revisão manual já feita pelo operador; caso contrário calcula status pelo validador ONR
    if (existingItem && existingItem.revisadoEm) {
      count += 1;
      continue;
    }

    const status =
      cand.statusInicial === 'DESCARTADO'
        ? 'DESCARTADO'
        : erros.length === 0
          ? 'APTO'
          : 'COM_PENDENCIA';

    const carAppliedFromMem = Boolean(!ocrCar && carFromMem && cand.natureza === 'RURAL' && !cand.decisaoJud);

    await prisma.mapaRegistralItem.upsert({
      where: {
        tenantId_competenciaId_recordKey: {
          tenantId: params.tenantId,
          competenciaId: comp.id,
          recordKey: cand.recordKey,
        },
      },
      create: {
        id: randomUUID(),
        tenantId: params.tenantId,
        competenciaId: comp.id,
        recordKey: cand.recordKey,
        matricula: cand.matricula,
        cnm: (typeof payload.cnm === 'string' ? payload.cnm : cand.cnm) || null,
        cnmCalculadoAutomaticamente: memoria?.cnm ? false : cand.cnmCalculadoAutomaticamente,
        natureza: cand.natureza,
        atoTipo: cand.atoTipo,
        tipoAto: cand.tipoAto,
        numeroAto: cand.numeroAto,
        dataAto: parseSqlDateOnly(cand.dataAto),
        protocoloPrenotacao: cand.protocoloPrenotacao,
        dataProtocoloPrenotacao: parseSqlDateOnly(cand.dataProtocoloPrenotacao),
        decisaoJud: cand.decisaoJud,
        sinalizacaoIptu: cand.sinalizacaoIptu,
        sicarEstadualDetectado: cand.sicarEstadualDetectado,
        entidadeFederalDetectada: cand.entidadeFederalDetectada,
        status,
        motivoDescarte: cand.motivoDescarte,
        categoriaExclusao: cand.categoriaExclusao,
        trechoOcr: cand.trechoOcr,
        payloadJson: payload as Prisma.InputJsonValue,
        errosValidacaoJson: erros as unknown as Prisma.InputJsonValue,
        qtdErrosOnr: erros.length,
        carMatchScore: carAppliedFromMem ? 100 : null,
        carMatchFonte: carAppliedFromMem ? 'MEMORIA' : null,
        ...(extraSuggestions
          ? { carSuggestionsJson: extraSuggestions as unknown as Prisma.InputJsonValue }
          : {}),
        geoMetadataJson: cand.geoMetadata
          ? (cand.geoMetadata as unknown as Prisma.InputJsonValue)
          : undefined,
      },
      update: {
        cnm: (typeof payload.cnm === 'string' ? payload.cnm : cand.cnm) || null,
        cnmCalculadoAutomaticamente: memoria?.cnm ? false : cand.cnmCalculadoAutomaticamente,
        atoTipo: cand.atoTipo,
        tipoAto: cand.tipoAto,
        numeroAto: cand.numeroAto,
        dataAto: parseSqlDateOnly(cand.dataAto),
        protocoloPrenotacao: cand.protocoloPrenotacao,
        dataProtocoloPrenotacao: parseSqlDateOnly(cand.dataProtocoloPrenotacao),
        decisaoJud: cand.decisaoJud,
        sinalizacaoIptu: cand.sinalizacaoIptu,
        sicarEstadualDetectado: cand.sicarEstadualDetectado,
        entidadeFederalDetectada: cand.entidadeFederalDetectada,
        status,
        motivoDescarte: cand.motivoDescarte,
        categoriaExclusao: cand.categoriaExclusao,
        trechoOcr: cand.trechoOcr,
        payloadJson: payload as Prisma.InputJsonValue,
        errosValidacaoJson: erros as unknown as Prisma.InputJsonValue,
        qtdErrosOnr: erros.length,
        ...(carAppliedFromMem
          ? { carMatchScore: 100, carMatchFonte: 'MEMORIA' }
          : {}),
        ...(extraSuggestions
          ? { carSuggestionsJson: extraSuggestions as unknown as Prisma.InputJsonValue }
          : {}),
        ...(cand.geoMetadata
          ? { geoMetadataJson: cand.geoMetadata as unknown as Prisma.InputJsonValue }
          : {}),
      },
    });
    count += 1;
  }

  // Remove itens não revisados manualmente e sem lote oficial já enviado que deixaram de fazer parte da competência
  const currentRecordKeys = params.candidatos.map((c) => c.recordKey);

  if (protectedNaturezas.length < 2) {
    await prisma.mapaRegistralItem.deleteMany({
      where: {
        tenantId: params.tenantId,
        competenciaId: comp.id,
        revisadoEm: null,
        ...(protectedNaturezas.length > 0 ? { natureza: { notIn: protectedNaturezas } } : {}),
        ...(currentRecordKeys.length > 0 ? { recordKey: { notIn: currentRecordKeys } } : {}),
      },
    });
  }

  await prisma.mapaRegistralCompetencia.update({
    where: { id: comp.id },
    data: {
      ultimaAuditoriaEm: new Date(params.auditadoEm || Date.now()),
    },
  });

  if (baseSicarCount > 0) {
    await cruzarCompetenciaComBaseSicar({
      tenantId: params.tenantId,
      ano: params.ano,
      mes: params.mes,
      apenasPendentes: true,
    });
  } else {
    await recalcularCompetenciaNoBanco(params.tenantId, comp.id);
  }
  return count;
}

export async function auditarCompetenciaViaConnector(params: {
  tenantId: string;
  userId: string;
  ano: number;
  mes: number;
  cns?: string;
  maxWaitMs?: number;
  pollIntervalMs?: number;
}): Promise<AuditCompetenciaOutcome> {
  const { tenantId, userId, ano, mes, cns = '124594' } = params;
  const effective = await resolveEffectiveDocumentConnector(tenantId);
  if (!effective) {
    return {
      ok: false,
      statusHttp: 503,
      connectorId: null,
      auditadoEm: null,
      totalCandidatosBrutos: 0,
      inseridosOuAtualizados: 0,
      siplaniaOk: false,
      webriOk: false,
      error:
        'Auditoria bloqueada: nenhum Connector ATIVO online disponível para consultar SRVSIPLANIA\\SiplanIA e SRVSQL\\WEBRI.',
    };
  }

  const created = await createJob(tenantId, userId, effective.connectorId, {
    type: 'mapa_registral_auditar',
    query: JSON.stringify({ ano, mes, cns }),
    forceFresh: true,
  });

  if (!created) {
    return {
      ok: false,
      statusHttp: 503,
      connectorId: effective.connectorId,
      auditadoEm: null,
      totalCandidatosBrutos: 0,
      inseridosOuAtualizados: 0,
      siplaniaOk: false,
      webriOk: false,
      error: 'Não foi possível enfileirar a auditoria no Connector (fila ocupada ou rate-limit).',
    };
  }

  const jobId = typeof created === 'string' ? created : created.id;
  if (!jobId) {
    return {
      ok: false,
      statusHttp: 503,
      connectorId: effective.connectorId,
      auditadoEm: null,
      totalCandidatosBrutos: 0,
      inseridosOuAtualizados: 0,
      siplaniaOk: false,
      webriOk: false,
      error: 'Identificador da tarefa de auditoria não retornado.',
    };
  }

  const maxWaitMs = params.maxWaitMs ?? 55_000;
  const pollIntervalMs = params.pollIntervalMs ?? 600;
  const startedAt = Date.now();

  let currentStatus: 'queued' | 'running' | 'complete' | 'failed' =
    typeof created === 'string' ? 'queued' : created.status;
  let currentResult: unknown = typeof created === 'string' ? null : (created.result ?? null);

  while (currentStatus !== 'complete' && currentStatus !== 'failed') {
    if (Date.now() - startedAt >= maxWaitMs) {
      return {
        ok: false,
        statusHttp: 504,
        connectorId: effective.connectorId,
        auditadoEm: null,
        totalCandidatosBrutos: 0,
        inseridosOuAtualizados: 0,
        siplaniaOk: false,
        webriOk: false,
        error: 'Tempo limite excedido aguardando auditoria read-only no SRVSIPLANIA\\SiplanIA.',
      };
    }
    await sleep(pollIntervalMs);
    const fetched = await readSearch(jobId, tenantId, userId);
    if (!fetched) {
      return {
        ok: false,
        statusHttp: 503,
        connectorId: effective.connectorId,
        auditadoEm: null,
        totalCandidatosBrutos: 0,
        inseridosOuAtualizados: 0,
        siplaniaOk: false,
        webriOk: false,
        error: 'Tarefa de auditoria expirou durante a execução.',
      };
    }
    currentStatus = fetched.status;
    currentResult = fetched.result;
  }

  const res = (currentResult || {}) as AuditoriaConnectorResult;
  if (currentStatus === 'failed' || res.sucesso === false) {
    return {
      ok: false,
      statusHttp: 503,
      connectorId: effective.connectorId,
      auditadoEm: res.auditadoEm ?? null,
      totalCandidatosBrutos: Number(res.totalCandidatosBrutos || 0),
      inseridosOuAtualizados: 0,
      siplaniaOk: Boolean(res.fontes?.siplaniaOk),
      webriOk: Boolean(res.fontes?.webriOk),
      error: res.erro || res.error || 'Falha reportada pelo Connector na auditoria da competência.',
    };
  }

  const candidatos = Array.isArray(res.itens) ? res.itens : [];
  const auditadoEm = res.auditadoEm || new Date().toISOString();
  const count = await persistirResultadoAuditoriaCompetencia({
    tenantId,
    ano,
    mes,
    cns: res.cns || cns,
    auditadoEm,
    candidatos,
  });

  return {
    ok: true,
    statusHttp: 200,
    connectorId: effective.connectorId,
    auditadoEm,
    totalCandidatosBrutos: Number(res.totalCandidatosBrutos || candidatos.length),
    inseridosOuAtualizados: count,
    siplaniaOk: Boolean(res.fontes?.siplaniaOk ?? true),
    webriOk: Boolean(res.fontes?.webriOk),
  };
}

export function mapItemRowToDto(row: {
  id: string;
  competenciaId: string;
  recordKey: string;
  matricula: number;
  cnm: string | null;
  cnmCalculadoAutomaticamente: boolean;
  natureza: string;
  atoTipo: string | null;
  tipoAto: number | null;
  numeroAto: string | null;
  dataAto: Date | null;
  protocoloPrenotacao: number | null;
  dataProtocoloPrenotacao: Date | null;
  decisaoJud: boolean;
  sinalizacaoIptu: boolean;
  sicarEstadualDetectado: string | null;
  entidadeFederalDetectada: string | null;
  status: string;
  motivoDescarte: string | null;
  categoriaExclusao: string | null;
  trechoOcr: string | null;
  payloadJson: unknown;
  errosValidacaoJson: unknown;
  qtdErrosOnr: number;
  carMatchScore?: number | null;
  carMatchFonte?: string | null;
  carSuggestionsJson?: unknown;
  geoMetadataJson?: unknown;
  revisadoPorNome: string | null;
  revisadoEm: Date | null;
}): MapaRegistralItemDTO {
  const payloadObj =
    row.payloadJson && typeof row.payloadJson === 'object' && !Array.isArray(row.payloadJson)
      ? (row.payloadJson as Record<string, unknown>)
      : {};
  return {
    id: row.id,
    competenciaId: row.competenciaId,
    recordKey: row.recordKey,
    matricula: row.matricula,
    cnm: row.cnm,
    cnmCalculadoAutomaticamente: row.cnmCalculadoAutomaticamente,
    natureza: (row.natureza === 'URBANO_FEDERAL' ? 'URBANO_FEDERAL' : 'RURAL') as MapaRegistralNatureza,
    atoTipo: row.atoTipo,
    tipoAto: row.tipoAto,
    numeroAto: row.numeroAto,
    dataAto: row.dataAto ? row.dataAto.toISOString().slice(0, 10) : null,
    protocoloPrenotacao: row.protocoloPrenotacao,
    dataProtocoloPrenotacao: row.dataProtocoloPrenotacao
      ? row.dataProtocoloPrenotacao.toISOString().slice(0, 10)
      : null,
    decisaoJud: row.decisaoJud,
    sinalizacaoIptu: row.sinalizacaoIptu,
    sicarEstadualDetectado: row.sicarEstadualDetectado,
    entidadeFederalDetectada: row.entidadeFederalDetectada,
    status: row.status as MapaRegistralItemDTO['status'],
    motivoDescarte: row.motivoDescarte,
    categoriaExclusao: row.categoriaExclusao,
    trechoOcr: row.trechoOcr,
    payloadJson: payloadObj,
    errosValidacao: Array.isArray(row.errosValidacaoJson)
      ? (row.errosValidacaoJson as OnrValidationErrorDTO[])
      : [],
    qtdErrosOnr: row.qtdErrosOnr,
    carMatchScore: typeof row.carMatchScore === 'number' ? row.carMatchScore : null,
    carMatchFonte: (row.carMatchFonte as CarMatchFonte | null) ?? null,
    carSuggestions: Array.isArray(row.carSuggestionsJson)
      ? (row.carSuggestionsJson as CarSuggestionDTO[])
      : [],
    geoMetadata: parseGeoMetadataValue(row.geoMetadataJson, payloadObj, row.trechoOcr),
    revisadoPorNome: row.revisadoPorNome,
    revisadoEm: row.revisadoEm ? row.revisadoEm.toISOString() : null,
  };
}
