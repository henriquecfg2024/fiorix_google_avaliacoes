import { createHash, randomUUID } from 'node:crypto';
import type { Prisma } from '@prisma/client';
import { recordAuditLog, type AuditAcao } from '@/lib/audit';
import { prisma } from '@/lib/prisma';
import {
  garantirCompetenciaRegistro,
  isCompetenciaRegularizadaStatus,
  mapItemRowToDto,
  recalcularCompetenciaNoBanco,
  resolverStatusCompetencia,
} from './connector-audit';
import {
  calcularCnmOficial,
  calcularPrazoLegalCompetencia,
  isCompetenciaAnteriorExigencia,
  isCompetenciaEmAtraso,
  isCompetenciaMesVigente,
  isSicarSpEstadual,
  validarFormatoCarFederal,
  validarJsonOnrV130,
  validarImovelIndividualOnrV130,
  validarSeparacaoNatureza,
} from './onr-validator';
import type { MapaRegistralAccessContext } from './permissions';
import type {
  MapaRegistralCadastroImovelDTO,
  MapaRegistralCompetenciaDTO,
  MapaRegistralCompetenciaStatus,
  MapaRegistralDescartadoResumoItem,
  MapaRegistralExportacaoDTO,
  MapaRegistralExportacaoEscopo,
  MapaRegistralExportacaoResumoItem,
  MapaRegistralExportacaoStatusEnvio,
  MapaRegistralItemDTO,
  MapaRegistralLotePreviaDTO,
  MapaRegistralModoGeracao,
  MapaRegistralNatureza,
  MapaRegistralPainelDTO,
  MapaRegistralPreviaDTO,
  MapaRegistralRelatorioDTO,
  OnrValidationErrorDTO,
} from './types';

export const MESES_NOMES_CURTOS = [
  'Jan',
  'Fev',
  'Mar',
  'Abr',
  'Mai',
  'Jun',
  'Jul',
  'Ago',
  'Set',
  'Out',
  'Nov',
  'Dez',
] as const;

const ALLOWED_PROOF_MIMES = new Set(['image/png', 'image/jpeg', 'application/pdf']);
const MAX_PROOF_BASE64_BYTES = 5_600_000; // ~4 MB binário

async function safeAudit(params: {
  ctx: MapaRegistralAccessContext;
  acao: AuditAcao;
  registroId?: string;
  registroDescricao: string;
  detalhes: Record<string, unknown>;
}) {
  try {
    await recordAuditLog({
      modulo: 'MAPA_REGISTRAL',
      acao: params.acao,
      registroId: params.registroId,
      registroDescricao: params.registroDescricao,
      detalhes: params.detalhes,
      userOverride: {
        id: params.ctx.user.id,
        name: params.ctx.user.name,
        email: params.ctx.user.email,
        role: String(params.ctx.user.role),
        tenantId: params.ctx.user.tenantId,
      },
    });
  } catch {
    // Nunca interrompe fluxo principal por falha de auditoria em ambiente parcial
  }
}

function mapCompetenciaRowToDto(
  row: {
    id: string;
    ano: number;
    mes: number;
    cns: string;
    status: string;
    prazoLegal: Date;
    ultimaAuditoriaEm: Date | null;
    qtdRurais: number;
    qtdUrbanosFederais: number;
    qtdAptos: number;
    qtdComPendencia: number;
    qtdDescartados: number;
    ausenciaDeclaradaEm: Date | null;
    ausenciaDeclaradaPorNome: string | null;
    ausenciaProtocoloOnr: string | null;
    ausenciaJustificativa: string | null;
    retificacaoAbertaEm?: Date | null;
    retificacaoAbertaPorNome?: string | null;
    retificacaoMotivo?: string | null;
  },
  protocolosEnvioOnr: string[] = [],
  resolvedStatusOverride?: MapaRegistralCompetenciaStatus,
): MapaRegistralCompetenciaDTO {
  const anteriorExigencia = isCompetenciaAnteriorExigencia(row.ano, row.mes);
  const rawStatus = resolvedStatusOverride ?? row.status;
  const status = (
    anteriorExigencia && !isCompetenciaRegularizadaStatus(rawStatus)
      ? 'ANTERIOR_EXIGENCIA'
      : rawStatus
  ) as MapaRegistralCompetenciaStatus;
  const emRetificacao = Boolean(row.retificacaoAbertaEm);
  const fechada = isCompetenciaRegularizadaStatus(status) && !emRetificacao;

  return {
    id: row.id,
    ano: row.ano,
    mes: row.mes,
    mesLabel: MESES_NOMES_CURTOS[row.mes - 1] || String(row.mes),
    cns: row.cns,
    status,
    prazoLegal: row.prazoLegal.toISOString().slice(0, 10),
    emAtraso:
      !anteriorExigencia &&
      isCompetenciaEmAtraso(row.ano, row.mes) &&
      !isCompetenciaRegularizadaStatus(status),
    mesVigente: isCompetenciaMesVigente(row.ano, row.mes),
    ultimaAuditoriaEm: row.ultimaAuditoriaEm ? row.ultimaAuditoriaEm.toISOString() : null,
    qtdRurais: row.qtdRurais,
    qtdUrbanosFederais: row.qtdUrbanosFederais,
    qtdAptos: row.qtdAptos,
    qtdComPendencia: row.qtdComPendencia,
    qtdDescartados: row.qtdDescartados,
    ausenciaDeclaradaEm: row.ausenciaDeclaradaEm
      ? row.ausenciaDeclaradaEm.toISOString()
      : null,
    ausenciaDeclaradaPorNome: row.ausenciaDeclaradaPorNome,
    ausenciaProtocoloOnr: row.ausenciaProtocoloOnr,
    ausenciaJustificativa: row.ausenciaJustificativa,
    protocolosEnvioOnr,
    fechada,
    emRetificacao,
    retificacaoAbertaEm: row.retificacaoAbertaEm ? row.retificacaoAbertaEm.toISOString() : null,
    retificacaoAbertaPorNome: row.retificacaoAbertaPorNome ?? null,
    retificacaoMotivo: row.retificacaoMotivo ?? null,
  };
}

function buildSyntheticCompetenciaDto(
  ano: number,
  mes: number,
  cns = '124594',
): MapaRegistralCompetenciaDTO {
  const anteriorExigencia = isCompetenciaAnteriorExigencia(ano, mes);
  const mesVigente = isCompetenciaMesVigente(ano, mes);
  const emAtraso = !anteriorExigencia && isCompetenciaEmAtraso(ano, mes);
  const status: MapaRegistralCompetenciaStatus = anteriorExigencia
    ? 'ANTERIOR_EXIGENCIA'
    : mesVigente
      ? 'MES_VIGENTE'
      : emAtraso
        ? 'EM_ATRASO'
        : 'AGUARDANDO_ENVIO';
  return {
    id: `virtual-${ano}-${String(mes).padStart(2, '0')}`,
    ano,
    mes,
    mesLabel: MESES_NOMES_CURTOS[mes - 1] || String(mes),
    cns,
    status,
    prazoLegal: calcularPrazoLegalCompetencia(ano, mes).toISOString().slice(0, 10),
    emAtraso,
    mesVigente,
    ultimaAuditoriaEm: null,
    qtdRurais: 0,
    qtdUrbanosFederais: 0,
    qtdAptos: 0,
    qtdComPendencia: 0,
    qtdDescartados: 0,
    ausenciaDeclaradaEm: null,
    ausenciaDeclaradaPorNome: null,
    ausenciaProtocoloOnr: null,
    ausenciaJustificativa: null,
    protocolosEnvioOnr: [],
    fechada: false,
    emRetificacao: false,
    retificacaoAbertaEm: null,
    retificacaoAbertaPorNome: null,
    retificacaoMotivo: null,
  };
}

export async function verificarCompetenciaFechadaNoBanco(params: {
  tenantId: string;
  ano: number;
  mes: number;
  escopo?: 'RURAL' | 'URBANO';
}): Promise<{
  fechadaCompetencia: boolean;
  escopoEnviado: boolean;
  emRetificacao: boolean;
  protocoloEnviado: string | null;
}> {
  const comp = await prisma.mapaRegistralCompetencia.findUnique({
    where: {
      tenantId_ano_mes: {
        tenantId: params.tenantId,
        ano: params.ano,
        mes: params.mes,
      },
    },
    include: {
      exportacoes: {
        select: {
          escopo: true,
          modoGeracao: true,
          enviadoEm: true,
          statusEnvio: true,
          qtdImoveis: true,
          protocoloOnr: true,
        },
        orderBy: [{ enviadoEm: 'desc' }, { geradoEm: 'desc' }],
      },
    },
  });

  if (!comp) {
    return {
      fechadaCompetencia: false,
      escopoEnviado: false,
      emRetificacao: false,
      protocoloEnviado: null,
    };
  }

  const emRetificacao = Boolean(comp.retificacaoAbertaEm);
  const resolved = resolverStatusCompetencia({
    ano: comp.ano,
    mes: comp.mes,
    qtdAtivos: comp.qtdRurais + comp.qtdUrbanosFederais,
    qtdRurais: comp.qtdRurais,
    qtdUrbanosFederais: comp.qtdUrbanosFederais,
    qtdAptos: comp.qtdAptos,
    qtdComPendencia: comp.qtdComPendencia,
    prazoLegal: comp.prazoLegal,
    ausenciaDeclaradaEm: comp.ausenciaDeclaradaEm,
    exportacoes: comp.exportacoes,
  });

  const fechadaCompetencia = isCompetenciaRegularizadaStatus(resolved) && !emRetificacao;

  let escopoEnviado = false;
  let protocoloEnviado: string | null = null;
  if (params.escopo) {
    const matchExp = comp.exportacoes.find(
      (e) =>
        e.escopo === params.escopo &&
        e.modoGeracao === 'OFICIAL' &&
        e.enviadoEm !== null &&
        e.statusEnvio !== 'SUBSTITUIDO',
    );
    if (matchExp) {
      escopoEnviado = true;
      protocoloEnviado = matchExp.protocoloOnr ?? null;
    }
  }

  return { fechadaCompetencia, escopoEnviado, emRetificacao, protocoloEnviado };
}

export function mapExportacaoRowToDto(row: {
  id: string;
  competenciaId: string;
  competencia?: { ano: number; mes: number } | null;
  escopo: string;
  modoGeracao: string;
  versaoSchema: string;
  nomeArquivoJson: string;
  qtdImoveis: number;
  qtdDescartadosNaCompetencia: number;
  sha256: string;
  validadoOnr: boolean;
  errosOnrCount: number;
  errosOnrJson: unknown;
  itensResumoJson: unknown;
  descartadosResumoJson: unknown;
  geradoPorNome: string | null;
  geradoEm: Date;
  statusEnvio?: string | null;
  substituidoPorId?: string | null;
  substituidoEm?: Date | null;
  enviadoEm: Date | null;
  protocoloOnr: string | null;
  observacaoEnvio: string | null;
  comprovanteEnvioNome: string | null;
  comprovanteEnvioMime: string | null;
  confirmadoPorNome: string | null;
  jsonConteudo?: string;
}): MapaRegistralExportacaoDTO {
  let cns = '124594';
  if (row.jsonConteudo) {
    try {
      const parsed = JSON.parse(row.jsonConteudo) as { cns?: string };
      if (parsed?.cns) cns = String(parsed.cns);
    } catch {
      // ignora
    }
  }
  return {
    id: row.id,
    competenciaId: row.competenciaId,
    ano: row.competencia?.ano ?? new Date().getFullYear(),
    mes: row.competencia?.mes ?? 1,
    cns,
    escopo: row.escopo as MapaRegistralExportacaoEscopo,
    modoGeracao: row.modoGeracao as MapaRegistralModoGeracao,
    versaoSchema: row.versaoSchema,
    nomeArquivoJson: row.nomeArquivoJson,
    qtdImoveis: row.qtdImoveis,
    qtdDescartadosNaCompetencia: row.qtdDescartadosNaCompetencia,
    sha256: row.sha256,
    validadoOnr: row.validadoOnr,
    errosOnrCount: row.errosOnrCount,
    errosOnr: Array.isArray(row.errosOnrJson) ? (row.errosOnrJson as OnrValidationErrorDTO[]) : [],
    itensResumo: Array.isArray(row.itensResumoJson)
      ? (row.itensResumoJson as MapaRegistralExportacaoResumoItem[])
      : [],
    descartadosResumo: Array.isArray(row.descartadosResumoJson)
      ? (row.descartadosResumoJson as MapaRegistralDescartadoResumoItem[])
      : [],
    geradoPorNome: row.geradoPorNome,
    geradoEm: row.geradoEm.toISOString(),
    statusEnvio: (row.enviadoEm
      ? 'ENVIADO'
      : row.statusEnvio === 'SUBSTITUIDO'
        ? 'SUBSTITUIDO'
        : 'PENDENTE') as MapaRegistralExportacaoStatusEnvio,
    substituidoPorId: row.substituidoPorId ?? null,
    substituidoEm: row.substituidoEm ? row.substituidoEm.toISOString() : null,
    enviadoEm: row.enviadoEm ? row.enviadoEm.toISOString() : null,
    protocoloOnr: row.protocoloOnr,
    observacaoEnvio: row.observacaoEnvio,
    comprovanteEnvioNome: row.comprovanteEnvioNome,
    comprovanteEnvioMime: row.comprovanteEnvioMime,
    confirmadoPorNome: row.confirmadoPorNome,
  };
}

export function avaliarElegibilidadeAusenciaAtos(params: {
  ano: number;
  mes: number;
  itensAtivos: Array<{ status: string }>;
  now?: Date;
}): { podeDeclarar: boolean; motivoBloqueio: string | null } {
  if (isCompetenciaMesVigente(params.ano, params.mes, params.now)) {
    return {
      podeDeclarar: false,
      motivoBloqueio:
        'A Declaração de Ausência de Atos é bloqueada para o mês vigente; aguarde o encerramento do mês.',
    };
  }

  const naoDescartados = params.itensAtivos.filter((i) => i.status !== 'DESCARTADO');
  if (naoDescartados.length > 0) {
    return {
      podeDeclarar: false,
      motivoBloqueio: `Existem ${naoDescartados.length} ato(s) ativos no período. Para declarar ausência, todos os candidatos precisam estar descartados com justificativa formal.`,
    };
  }

  return { podeDeclarar: true, motivoBloqueio: null };
}

export async function carregarPainelMapaRegistral(params: {
  tenantId: string;
  ano: number;
  mes: number;
  busca?: string | null;
  natureza?: 'TODOS' | MapaRegistralNatureza;
}): Promise<MapaRegistralPainelDTO> {
  const { tenantId, ano, mes, busca, natureza = 'TODOS' } = params;

  const compDbList = await prisma.mapaRegistralCompetencia.findMany({
    where: { tenantId, ano },
    include: {
      exportacoes: {
        select: {
          escopo: true,
          modoGeracao: true,
          enviadoEm: true,
          statusEnvio: true,
          qtdImoveis: true,
          protocoloOnr: true,
        },
        orderBy: [{ enviadoEm: 'desc' }, { geradoEm: 'desc' }],
      },
    },
    orderBy: { mes: 'asc' },
  });

  const compByMes = new Map(compDbList.map((c) => [c.mes, c]));
  const faixaAnual: MapaRegistralCompetenciaDTO[] = [];

  for (let m = 1; m <= 12; m += 1) {
    const existing = compByMes.get(m);
    if (existing) {
      const resolvedStatus = resolverStatusCompetencia({
        ano: existing.ano,
        mes: existing.mes,
        qtdAtivos: existing.qtdRurais + existing.qtdUrbanosFederais,
        qtdRurais: existing.qtdRurais,
        qtdUrbanosFederais: existing.qtdUrbanosFederais,
        qtdAptos: existing.qtdAptos,
        qtdComPendencia: existing.qtdComPendencia,
        prazoLegal: existing.prazoLegal,
        ausenciaDeclaradaEm: existing.ausenciaDeclaradaEm,
        exportacoes: existing.exportacoes,
      }) as MapaRegistralCompetenciaStatus;

      const protocolosEnvioOnr = [
        ...new Set(
          existing.exportacoes
            .filter(
              (e) =>
                e.modoGeracao === 'OFICIAL' &&
                e.enviadoEm !== null &&
                e.statusEnvio !== 'SUBSTITUIDO',
            )
            .map((e) => e.protocoloOnr?.trim())
            .filter((p): p is string => Boolean(p)),
        ),
      ];

      faixaAnual.push(mapCompetenciaRowToDto(existing, protocolosEnvioOnr, resolvedStatus));
    } else {
      faixaAnual.push(buildSyntheticCompetenciaDto(ano, m));
    }
  }

  const compSelecionadaDb = compByMes.get(mes) || null;
  const compSelecionadaDto =
    faixaAnual.find((c) => c.mes === mes) || buildSyntheticCompetenciaDto(ano, mes);

  const allItemsDb = compSelecionadaDb
    ? await prisma.mapaRegistralItem.findMany({
        where: { tenantId, competenciaId: compSelecionadaDb.id },
        orderBy: [{ dataAto: 'desc' }, { matricula: 'asc' }],
      })
    : [];

  const allItemsDto = allItemsDb.map(mapItemRowToDto);
  const ativosBase = allItemsDto.filter((i) => i.status !== 'DESCARTADO');
  const descartadosBase = allItemsDto.filter((i) => i.status === 'DESCARTADO');

  const buscaLower = busca?.trim().toLowerCase() || '';
  const filterFn = (it: MapaRegistralItemDTO): boolean => {
    if (natureza !== 'TODOS' && it.natureza !== natureza) return false;
    if (!buscaLower) return true;
    const blob = [
      String(it.matricula),
      it.cnm || '',
      it.atoTipo || '',
      it.numeroAto || '',
      it.entidadeFederalDetectada || '',
      it.sicarEstadualDetectado || '',
      JSON.stringify(it.payloadJson || {}),
    ]
      .join(' ')
      .toLowerCase();
    return blob.includes(buscaLower);
  };

  const itens = ativosBase.filter(filterFn);
  const descartados = descartadosBase.filter(filterFn);

  return {
    ano,
    mes,
    cns: compSelecionadaDto.cns,
    competencia: compSelecionadaDto,
    faixaAnual,
    kpis: {
      ruraisPeriodo: ativosBase.filter((i) => i.natureza === 'RURAL').length,
      urbanosFederaisPeriodo: ativosBase.filter((i) => i.natureza === 'URBANO_FEDERAL').length,
      aptosExportacao: ativosBase.filter((i) => i.status === 'APTO').length,
      comPendencias: ativosBase.filter((i) => i.status !== 'APTO').length,
    },
    itens,
    descartados,
  };
}

export async function carregarDetalheItemMapaRegistral(params: {
  tenantId: string;
  itemId: string;
}): Promise<{
  item: MapaRegistralItemDTO;
  cadastroMemoria: MapaRegistralCadastroImovelDTO | null;
} | null> {
  const row = await prisma.mapaRegistralItem.findFirst({
    where: { id: params.itemId, tenantId: params.tenantId },
  });
  if (!row) return null;

  const mem = await prisma.mapaRegistralCadastroImovel.findUnique({
    where: {
      tenantId_matricula: {
        tenantId: params.tenantId,
        matricula: row.matricula,
      },
    },
  });

  return {
    item: mapItemRowToDto(row),
    cadastroMemoria: mem
      ? {
          id: mem.id,
          matricula: mem.matricula,
          cnm: mem.cnm,
          naturezaConfirmada: mem.naturezaConfirmada,
          carFederal: mem.carFederal,
          sicarEstadual: mem.sicarEstadual,
          cib: mem.cib,
          codSncr: mem.codSncr,
          ccir: mem.ccir,
          certificacaoIncra: mem.certificacaoIncra,
          codigoIncra: mem.codigoIncra,
          nomeImovel: mem.nomeImovel,
          areaTotalM2: mem.areaTotalM2,
          logradouro: mem.logradouro,
          complemento: mem.complemento,
          cep: mem.cep,
          codIbgeMunicipio: mem.codIbgeMunicipio,
          uf: mem.uf,
          atualizadoPorNome: mem.atualizadoPorNome,
          updatedAt: mem.updatedAt.toISOString(),
        }
      : null,
  };
}

export async function salvarCadastroMemoriaImovel(params: {
  ctx: MapaRegistralAccessContext;
  matricula: number;
  cnm?: string | null;
  naturezaConfirmada?: string;
  carFederal?: string | null;
  sicarEstadual?: string | null;
  cib?: string | null;
  codSncr?: string | null;
  ccir?: string | null;
  certificacaoIncra?: boolean;
  codigoIncra?: string | null;
  nomeImovel?: string | null;
  areaTotalM2?: number | null;
  logradouro?: string | null;
  complemento?: string | null;
  cep?: string | null;
  codIbgeMunicipio?: number;
  uf?: number;
}): Promise<MapaRegistralCadastroImovelDTO> {
  const { ctx } = params;
  const tenantId = ctx.user.tenantId;
  const mat = Math.trunc(params.matricula);

  if (params.carFederal && params.carFederal.trim()) {
    if (isSicarSpEstadual(params.carFederal)) {
      throw new Error(
        'O código informado tem 14 dígitos (SICAR-SP estadual). O campo CAR exige o código federal de 41 caracteres (UF-0000000-32 alfanuméricos).',
      );
    }
    if (!validarFormatoCarFederal(params.carFederal)) {
      throw new Error(
        'Formato inválido para CAR Federal. Esperado: UF-0000000-<32 alfanuméricos> (41 caracteres).',
      );
    }
  }

  const saved = await prisma.mapaRegistralCadastroImovel.upsert({
    where: {
      tenantId_matricula: { tenantId, matricula: mat },
    },
    create: {
      id: randomUUID(),
      tenantId,
      matricula: mat,
      cnm: params.cnm?.trim() || null,
      naturezaConfirmada: params.naturezaConfirmada || 'RURAL',
      carFederal: params.carFederal?.trim().toUpperCase() || null,
      sicarEstadual: params.sicarEstadual?.trim() || null,
      cib: params.cib?.trim() || null,
      codSncr: params.codSncr?.trim() || null,
      ccir: params.ccir?.trim() || null,
      certificacaoIncra: Boolean(params.certificacaoIncra),
      codigoIncra: params.codigoIncra?.trim() || null,
      nomeImovel: params.nomeImovel?.trim() || null,
      areaTotalM2: params.areaTotalM2 ?? null,
      logradouro: params.logradouro?.trim() || null,
      complemento: params.complemento?.trim() || null,
      cep: params.cep?.trim() || null,
      codIbgeMunicipio: params.codIbgeMunicipio ?? 3550308,
      uf: params.uf ?? 35,
      atualizadoPorUserId: ctx.user.id,
      atualizadoPorNome: ctx.user.name || ctx.user.email,
    },
    update: {
      ...(params.cnm !== undefined ? { cnm: params.cnm?.trim() || null } : {}),
      ...(params.naturezaConfirmada ? { naturezaConfirmada: params.naturezaConfirmada } : {}),
      ...(params.carFederal !== undefined
        ? { carFederal: params.carFederal?.trim().toUpperCase() || null }
        : {}),
      ...(params.sicarEstadual !== undefined
        ? { sicarEstadual: params.sicarEstadual?.trim() || null }
        : {}),
      ...(params.cib !== undefined ? { cib: params.cib?.trim() || null } : {}),
      ...(params.codSncr !== undefined ? { codSncr: params.codSncr?.trim() || null } : {}),
      ...(params.ccir !== undefined ? { ccir: params.ccir?.trim() || null } : {}),
      ...(params.certificacaoIncra !== undefined
        ? { certificacaoIncra: Boolean(params.certificacaoIncra) }
        : {}),
      ...(params.codigoIncra !== undefined
        ? { codigoIncra: params.codigoIncra?.trim() || null }
        : {}),
      ...(params.nomeImovel !== undefined ? { nomeImovel: params.nomeImovel?.trim() || null } : {}),
      ...(params.areaTotalM2 !== undefined ? { areaTotalM2: params.areaTotalM2 ?? null } : {}),
      ...(params.logradouro !== undefined ? { logradouro: params.logradouro?.trim() || null } : {}),
      ...(params.complemento !== undefined ? { complemento: params.complemento?.trim() || null } : {}),
      ...(params.cep !== undefined ? { cep: params.cep?.trim() || null } : {}),
      atualizadoPorUserId: ctx.user.id,
      atualizadoPorNome: ctx.user.name || ctx.user.email,
    },
  });

  await safeAudit({
    ctx,
    acao: 'ALTERACAO',
    registroId: saved.id,
    registroDescricao: `Memória permanente atualizada para matrícula ${mat}`,
    detalhes: {
      matricula: mat,
      carFederalInformado: Boolean(saved.carFederal),
      cibInformado: Boolean(saved.cib),
      codSncrInformado: Boolean(saved.codSncr),
    },
  });

  return {
    id: saved.id,
    matricula: saved.matricula,
    cnm: saved.cnm,
    naturezaConfirmada: saved.naturezaConfirmada,
    carFederal: saved.carFederal,
    sicarEstadual: saved.sicarEstadual,
    cib: saved.cib,
    codSncr: saved.codSncr,
    ccir: saved.ccir,
    certificacaoIncra: saved.certificacaoIncra,
    codigoIncra: saved.codigoIncra,
    nomeImovel: saved.nomeImovel,
    areaTotalM2: saved.areaTotalM2,
    logradouro: saved.logradouro,
    complemento: saved.complemento,
    cep: saved.cep,
    codIbgeMunicipio: saved.codIbgeMunicipio,
    uf: saved.uf,
    atualizadoPorNome: saved.atualizadoPorNome,
    updatedAt: saved.updatedAt.toISOString(),
  };
}

export async function atualizarItemMapaRegistral(params: {
  ctx: MapaRegistralAccessContext;
  itemId: string;
  patch: {
    acao?: 'SALVAR' | 'DESCARTAR' | 'REATIVAR';
    motivoDescarte?: string | null;
    categoriaExclusao?: string | null;
    decisaoJud?: boolean;
    sinalizacaoIptu?: boolean;
    payloadJson?: Record<string, unknown>;
    salvarMemoria?: boolean;
    aplicarMesmoSicar?: boolean;
    recalcularCnm?: boolean;
  };
}): Promise<{
  ok: boolean;
  statusHttp: number;
  item?: MapaRegistralItemDTO;
  loteSicarAtualizados?: number;
  error?: string;
}> {
  const { ctx, itemId, patch } = params;
  const tenantId = ctx.user.tenantId;

  const existing = await prisma.mapaRegistralItem.findFirst({
    where: { id: itemId, tenantId },
    include: {
      competencia: {
        select: {
          ano: true,
          mes: true,
          cns: true,
          retificacaoAbertaEm: true,
        },
      },
    },
  });
  if (!existing) {
    return { ok: false, statusHttp: 404, error: 'Ato não encontrado no Mapa Registral.' };
  }

  if (existing.competencia) {
    const escopoItem: 'RURAL' | 'URBANO' = existing.natureza === 'RURAL' ? 'RURAL' : 'URBANO';
    const lock = await verificarCompetenciaFechadaNoBanco({
      tenantId,
      ano: existing.competencia.ano,
      mes: existing.competencia.mes,
      escopo: escopoItem,
    });
    if ((lock.fechadaCompetencia || lock.escopoEnviado) && !lock.emRetificacao) {
      return {
        ok: false,
        statusHttp: 423,
        error:
          'Competência/escopo já enviado e regularizado no Mapa ONR. Para editar ou descartar atos, solicite ao perfil MASTER a reabertura para retificação.',
      };
    }
  }

  const acao = patch.acao || 'SALVAR';
  const cns = existing.competencia?.cns || '124594';

  if (acao === 'DESCARTAR') {
    const motivo = patch.motivoDescarte?.trim() || '';
    if (motivo.length < 5) {
      return {
        ok: false,
        statusHttp: 400,
        error: 'Informe uma justificativa com pelo menos 5 caracteres para descartar este item.',
      };
    }
    const updated = await prisma.mapaRegistralItem.update({
      where: { id: existing.id },
      data: {
        status: 'DESCARTADO',
        motivoDescarte: motivo,
        categoriaExclusao: patch.categoriaExclusao?.trim() || 'DESCARTE_MANUAL',
        revisadoPorUserId: ctx.user.id,
        revisadoPorNome: ctx.user.name || ctx.user.email,
        revisadoEm: new Date(),
      },
    });
    await recalcularCompetenciaNoBanco(tenantId, existing.competenciaId);
    await safeAudit({
      ctx,
      acao: 'EXCLUSAO',
      registroId: existing.id,
      registroDescricao: `Matrícula ${existing.matricula} descartada (${motivo.slice(0, 80)})`,
      detalhes: { matricula: existing.matricula, motivo },
    });
    return { ok: true, statusHttp: 200, item: mapItemRowToDto(updated) };
  }

  const basePayload =
    existing.payloadJson && typeof existing.payloadJson === 'object' && !Array.isArray(existing.payloadJson)
      ? ({ ...(existing.payloadJson as Record<string, unknown>) })
      : {};
  const nextPayload: Record<string, unknown> = patch.payloadJson
    ? { ...basePayload, ...patch.payloadJson }
    : basePayload;

  if (typeof patch.decisaoJud === 'boolean') {
    nextPayload.decisao_jud = patch.decisaoJud;
  }
  if (patch.recalcularCnm) {
    nextPayload.cnm = calcularCnmOficial(cns, existing.matricula);
  }

  // Rejeita SICAR-SP 14 dígitos colocado indevidamente no campo `car`
  if (typeof nextPayload.car === 'string' && nextPayload.car.trim()) {
    const rawCar = nextPayload.car.trim();
    if (isSicarSpEstadual(rawCar)) {
      return {
        ok: false,
        statusHttp: 422,
        error:
          'Código SICAR-SP estadual (14 dígitos) não pode ser salvo no campo `car`. Informe o código CAR federal de 41 caracteres (UF-0000000-32 alfanuméricos).',
      };
    }
  }

  const val = validarImovelIndividualOnrV130({
    cns,
    imovel: nextPayload,
  });

  const nextStatus = val.valid ? 'APTO' : 'COM_PENDENCIA';
  const nextCnm = typeof nextPayload.cnm === 'string' ? nextPayload.cnm : existing.cnm;

  const carNext =
    typeof nextPayload.car === 'string' && validarFormatoCarFederal(nextPayload.car)
      ? nextPayload.car.trim().toUpperCase()
      : null;

  const updated = await prisma.mapaRegistralItem.update({
    where: { id: existing.id },
    data: {
      payloadJson: nextPayload as Prisma.InputJsonValue,
      cnm: nextCnm,
      cnmCalculadoAutomaticamente: patch.recalcularCnm ? true : existing.cnmCalculadoAutomaticamente,
      decisaoJud: Boolean(nextPayload.decisao_jud),
      sinalizacaoIptu:
        typeof patch.sinalizacaoIptu === 'boolean'
          ? patch.sinalizacaoIptu
          : existing.sinalizacaoIptu,
      status: nextStatus,
      motivoDescarte: acao === 'REATIVAR' ? null : existing.motivoDescarte,
      categoriaExclusao: acao === 'REATIVAR' ? null : existing.categoriaExclusao,
      errosValidacaoJson: val.errors as unknown as Prisma.InputJsonValue,
      qtdErrosOnr: val.errors.length,
      ...(carNext
        ? {
            carMatchScore: 100,
            carMatchFonte: patch.salvarMemoria ? 'MEMORIA' : 'MANUAL',
          }
        : existing.natureza === 'RURAL'
          ? { carMatchScore: null, carMatchFonte: null }
          : {}),
      revisadoPorUserId: ctx.user.id,
      revisadoPorNome: ctx.user.name || ctx.user.email,
      revisadoEm: new Date(),
    },
  });

  if (patch.salvarMemoria) {
    const dadosImovelArr = Array.isArray(nextPayload.dados_imovel)
      ? (nextPayload.dados_imovel as Array<Record<string, unknown>>)
      : [];
    const end0 = dadosImovelArr[0] || {};
    const areaObj =
      nextPayload.area_terreno_total && typeof nextPayload.area_terreno_total === 'object'
        ? (nextPayload.area_terreno_total as Record<string, unknown>)
        : null;

    await salvarCadastroMemoriaImovel({
      ctx,
      matricula: existing.matricula,
      cnm: nextCnm,
      naturezaConfirmada: existing.natureza,
      carFederal: typeof nextPayload.car === 'string' ? nextPayload.car : null,
      sicarEstadual: existing.sicarEstadualDetectado,
      cib: typeof nextPayload.cib === 'string' ? nextPayload.cib : null,
      codSncr: typeof nextPayload.cod_sncr === 'string' ? nextPayload.cod_sncr : null,
      certificacaoIncra: Boolean(nextPayload.certificacao_incra),
      nomeImovel: typeof nextPayload.nome_imovel === 'string' ? nextPayload.nome_imovel : null,
      areaTotalM2: areaObj && typeof areaObj.valor === 'number' ? areaObj.valor : null,
      logradouro: typeof end0.logradouro === 'string' ? end0.logradouro : null,
      complemento: typeof end0.complemento === 'string' ? end0.complemento : null,
      cep: typeof end0.cep === 'string' && end0.cep.trim() ? end0.cep.trim() : null,
    });
  }

  let loteSicarAtualizados = 0;
  const carInformado =
    typeof nextPayload.car === 'string' ? nextPayload.car.trim().toUpperCase() : '';
  const sncrOrigNorm =
    typeof nextPayload.cod_sncr === 'string'
      ? nextPayload.cod_sncr.replace(/\D/g, '')
      : '';
  if (
    patch.aplicarMesmoSicar &&
    (existing.sicarEstadualDetectado || sncrOrigNorm.length >= 12) &&
    carInformado &&
    validarFormatoCarFederal(carInformado)
  ) {
    const candidatosIrmaos = await prisma.mapaRegistralItem.findMany({
      where: {
        tenantId,
        natureza: 'RURAL',
        decisaoJud: false,
        status: { not: 'DESCARTADO' },
        id: { not: existing.id },
      },
      include: {
        competencia: {
          select: {
            cns: true,
            status: true,
            retificacaoAbertaEm: true,
            exportacoes: {
              where: { modoGeracao: 'OFICIAL', escopo: 'RURAL', enviadoEm: { not: null } },
              select: { id: true },
            },
          },
        },
      },
    });

    const irmaos = candidatosIrmaos.filter((irmao) => {
      // Nunca propagar para competência já encerrada/enviada (ex.: 03/2026)
      const compIrmao = irmao.competencia;
      if (compIrmao) {
        const fechadaIrmao =
          !compIrmao.retificacaoAbertaEm &&
          (isCompetenciaRegularizadaStatus(compIrmao.status) ||
            (compIrmao.exportacoes?.length ?? 0) > 0);
        if (fechadaIrmao) return false;
      }

      if (
        existing.sicarEstadualDetectado &&
        irmao.sicarEstadualDetectado === existing.sicarEstadualDetectado
      ) {
        return true;
      }
      if (sncrOrigNorm.length >= 12) {
        const pObj =
          irmao.payloadJson && typeof irmao.payloadJson === 'object' && !Array.isArray(irmao.payloadJson)
            ? (irmao.payloadJson as Record<string, unknown>)
            : null;
        const sncrIrmao =
          typeof pObj?.cod_sncr === 'string' ? pObj.cod_sncr.replace(/\D/g, '') : '';
        return sncrIrmao === sncrOrigNorm;
      }
      return false;
    });

    const competenciasAfetadas = new Set<string>();
    const matriculasMemorizadas = new Set<number>([existing.matricula]);

    for (const irmao of irmaos) {
      const pIrmao: Record<string, unknown> =
        irmao.payloadJson && typeof irmao.payloadJson === 'object' && !Array.isArray(irmao.payloadJson)
          ? { ...(irmao.payloadJson as Record<string, unknown>), car: carInformado }
          : { car: carInformado };
      const cnsIrmao = irmao.competencia?.cns || cns;
      const valIrmao = validarImovelIndividualOnrV130({
        cns: cnsIrmao,
        imovel: pIrmao,
      });

      await prisma.mapaRegistralItem.update({
        where: { id: irmao.id },
        data: {
          payloadJson: pIrmao as Prisma.InputJsonValue,
          status: valIrmao.valid ? 'APTO' : 'COM_PENDENCIA',
          errosValidacaoJson: valIrmao.errors as unknown as Prisma.InputJsonValue,
          qtdErrosOnr: valIrmao.errors.length,
          carMatchScore: 100,
          carMatchFonte: 'MEMORIA',
          revisadoPorUserId: ctx.user.id,
          revisadoPorNome: ctx.user.name || ctx.user.email,
          revisadoEm: new Date(),
        },
      });
      competenciasAfetadas.add(irmao.competenciaId);
      loteSicarAtualizados += 1;

      if (!matriculasMemorizadas.has(irmao.matricula)) {
        matriculasMemorizadas.add(irmao.matricula);
        const sncrIrmaoStr =
          typeof pIrmao.cod_sncr === 'string'
            ? pIrmao.cod_sncr
            : typeof nextPayload.cod_sncr === 'string'
              ? nextPayload.cod_sncr
              : null;
        await salvarCadastroMemoriaImovel({
          ctx,
          matricula: irmao.matricula,
          cnm: irmao.cnm,
          naturezaConfirmada: irmao.natureza,
          carFederal: carInformado,
          sicarEstadual: irmao.sicarEstadualDetectado ?? existing.sicarEstadualDetectado,
          codSncr: sncrIrmaoStr,
        });
      }
    }

    for (const compId of competenciasAfetadas) {
      if (compId !== existing.competenciaId) {
        await recalcularCompetenciaNoBanco(tenantId, compId);
      }
    }
  }

  await recalcularCompetenciaNoBanco(tenantId, existing.competenciaId);

  return { ok: true, statusHttp: 200, item: mapItemRowToDto(updated), loteSicarAtualizados };
}

function buildLotePrevia(params: {
  escopo: 'RURAL' | 'URBANO';
  cns: string;
  itens: MapaRegistralItemDTO[];
  enviadoInfo?: {
    enviadoOficial: boolean;
    protocoloEnviado: string | null;
    enviadoEm: string | null;
    emRetificacao: boolean;
  };
}): MapaRegistralLotePreviaDTO {
  const { escopo, cns, itens, enviadoInfo } = params;
  const enviadoOficial = Boolean(enviadoInfo?.enviadoOficial);
  const emRetificacao = Boolean(enviadoInfo?.emRetificacao);
  const bloqueadoPorEnvio = enviadoOficial && !emRetificacao;
  const protocoloEnviado = enviadoInfo?.protocoloEnviado ?? null;
  const enviadoEm = enviadoInfo?.enviadoEm ?? null;

  if (itens.length === 0) {
    return {
      escopo,
      qtdItensTotal: 0,
      qtdAptos: 0,
      qtdComPendencia: 0,
      apenasPendenciaCarExterno: false,
      podeGerarOficial: false,
      podeGerarRascunho: false,
      validadoOnr: false,
      errosOnr: [],
      matriculas: [],
      enviadoOficial,
      protocoloEnviado,
      enviadoEm,
      bloqueadoPorEnvio,
    };
  }

  const imoveis = itens.map((i) => i.payloadJson);
  const sep = validarSeparacaoNatureza(imoveis, escopo);
  const val = validarJsonOnrV130({
    version: '1.3.0',
    cns,
    imoveis,
  });

  const erros = sep.ok
    ? val.errors
    : [
        {
          path: '$.imoveis',
          code: 'mixed_property_type',
          message: sep.motivo || 'Mistura proibida de tipos de imóvel no lote.',
        },
        ...val.errors,
      ];

  const qtdAptos = itens.filter((i) => i.status === 'APTO').length;
  const qtdComPendencia = itens.length - qtdAptos;
  const apenasPendenciaCarExterno =
    escopo === 'RURAL' &&
    erros.length > 0 &&
    erros.every((e) => e.field === 'car' || String(e.path).endsWith('.car'));

  return {
    escopo,
    qtdItensTotal: itens.length,
    qtdAptos,
    qtdComPendencia,
    apenasPendenciaCarExterno,
    podeGerarOficial: !bloqueadoPorEnvio && val.valid && sep.ok && itens.length > 0,
    podeGerarRascunho: !bloqueadoPorEnvio && apenasPendenciaCarExterno,
    validadoOnr: val.valid && sep.ok,
    errosOnr: erros,
    matriculas: itens.map((i) => i.matricula),
    enviadoOficial,
    protocoloEnviado,
    enviadoEm,
    bloqueadoPorEnvio,
  };
}

export async function montarPreviaExportacaoMapaRegistral(params: {
  tenantId: string;
  ano: number;
  mes: number;
}): Promise<MapaRegistralPreviaDTO> {
  const { tenantId, ano, mes } = params;
  const [painel, expEnviadas] = await Promise.all([
    carregarPainelMapaRegistral({ tenantId, ano, mes }),
    prisma.mapaRegistralExportacao.findMany({
      where: {
        tenantId,
        competencia: { ano, mes },
        modoGeracao: 'OFICIAL',
        enviadoEm: { not: null },
        statusEnvio: { not: 'SUBSTITUIDO' },
      },
      orderBy: [{ enviadoEm: 'desc' }, { geradoEm: 'desc' }],
      select: { escopo: true, protocoloOnr: true, enviadoEm: true },
    }),
  ]);

  const ruralSent = expEnviadas.find((e) => e.escopo === 'RURAL');
  const urbanoSent = expEnviadas.find((e) => e.escopo === 'URBANO');
  const emRetificacao = painel.competencia.emRetificacao;

  const rurais = painel.itens.filter((i) => i.natureza === 'RURAL');
  const urbanos = painel.itens.filter((i) => i.natureza === 'URBANO_FEDERAL');
  const ausencia = avaliarElegibilidadeAusenciaAtos({
    ano,
    mes,
    itensAtivos: painel.itens,
  });

  return {
    ano,
    mes,
    cns: painel.cns,
    competencia: painel.competencia,
    rural: buildLotePrevia({
      escopo: 'RURAL',
      cns: painel.cns,
      itens: rurais,
      enviadoInfo: {
        enviadoOficial: Boolean(ruralSent),
        protocoloEnviado: ruralSent?.protocoloOnr ?? null,
        enviadoEm: ruralSent?.enviadoEm ? ruralSent.enviadoEm.toISOString() : null,
        emRetificacao,
      },
    }),
    urbano: buildLotePrevia({
      escopo: 'URBANO',
      cns: painel.cns,
      itens: urbanos,
      enviadoInfo: {
        enviadoOficial: Boolean(urbanoSent),
        protocoloEnviado: urbanoSent?.protocoloOnr ?? null,
        enviadoEm: urbanoSent?.enviadoEm ? urbanoSent.enviadoEm.toISOString() : null,
        emRetificacao,
      },
    }),
    podeDeclararAusencia: ausencia.podeDeclarar,
    motivoBloqueioAusencia: ausencia.motivoBloqueio,
    descartadosCount: painel.descartados.length,
  };
}

export async function gerarExportacaoMapaRegistral(params: {
  ctx: MapaRegistralAccessContext;
  ano: number;
  mes: number;
  escopo: 'RURAL' | 'URBANO';
  modoGeracao?: MapaRegistralModoGeracao;
  apenasAptos?: boolean;
}): Promise<{
  ok: boolean;
  statusHttp: number;
  exportacao?: MapaRegistralExportacaoDTO;
  error?: string;
}> {
  const { ctx, ano, mes, escopo, modoGeracao = 'OFICIAL', apenasAptos = false } = params;
  const tenantId = ctx.user.tenantId;

  const lock = await verificarCompetenciaFechadaNoBanco({ tenantId, ano, mes, escopo });
  if ((lock.escopoEnviado || lock.fechadaCompetencia) && !lock.emRetificacao) {
    return {
      ok: false,
      statusHttp: 423,
      error: `O escopo ${escopo === 'RURAL' ? 'Rural' : 'Urbano Federal'} desta competência já foi enviado ao ONR${lock.protocoloEnviado ? ` (Protocolo ${lock.protocoloEnviado})` : ''}. Para gerar um lote retificador, o perfil MASTER deve acionar "Reabrir para retificação".`,
    };
  }

  const comp = await garantirCompetenciaRegistro({ tenantId, ano, mes });
  const allItemsDb = await prisma.mapaRegistralItem.findMany({
    where: { tenantId, competenciaId: comp.id },
    orderBy: [{ dataAto: 'desc' }, { matricula: 'asc' }],
  });
  const allItems = allItemsDb.map(mapItemRowToDto);
  const targetNatureza: MapaRegistralNatureza = escopo === 'RURAL' ? 'RURAL' : 'URBANO_FEDERAL';
  const descartados = allItems.filter((i) => i.status === 'DESCARTADO');
  let selecionados = allItems.filter(
    (i) => i.status !== 'DESCARTADO' && i.natureza === targetNatureza,
  );
  if (apenasAptos) {
    selecionados = selecionados.filter((i) => i.status === 'APTO');
  }

  if (selecionados.length === 0) {
    return {
      ok: false,
      statusHttp: 422,
      error: `Nenhum imóvel ${escopo === 'RURAL' ? 'Rural' : 'Urbano Federal'} elegível encontrado nesta competência.`,
    };
  }

  const imoveisPayload = selecionados.map((i) => i.payloadJson);
  const sep = validarSeparacaoNatureza(imoveisPayload, escopo);
  if (!sep.ok) {
    return { ok: false, statusHttp: 422, error: sep.motivo };
  }

  const jsonObj = {
    version: '1.3.0',
    cns: comp.cns,
    imoveis: imoveisPayload,
  };
  const jsonString = JSON.stringify(jsonObj, null, 2);
  const validacao = validarJsonOnrV130(jsonString);

  if (modoGeracao === 'OFICIAL' && !validacao.valid) {
    return {
      ok: false,
      statusHttp: 422,
      error: `Geração oficial bloqueada pelo Validador ONR v1.3.0 (${validacao.errors.length} erro(s)). Corrija as pendências ou use apenas os imóveis aptos.`,
    };
  }

  if (modoGeracao === 'RASCUNHO_REVISAO') {
    const hasNonCarErrors = validacao.errors.some(
      (e) => e.field !== 'car' && !String(e.path).endsWith('.car'),
    );
    if (hasNonCarErrors) {
      return {
        ok: false,
        statusHttp: 422,
        error:
          'Rascunho de revisão só é permitido quando a única pendência for o código CAR federal externo. Corrija primeiro os demais erros do schema ONR.',
      };
    }
  }

  const sha256 = createHash('sha256').update(jsonString, 'utf8').digest('hex');
  const mesPad = String(mes).padStart(2, '0');
  const escopoSlug = escopo === 'RURAL' ? 'rurais' : 'urbanos_federais';
  const suffix = modoGeracao === 'RASCUNHO_REVISAO' ? '_RASCUNHO_REVISAO' : '';
  const nomeArquivoJson = `itn003_${ano}_${mesPad}_${escopoSlug}${suffix}.json`;

  const itensResumo: MapaRegistralExportacaoResumoItem[] = selecionados.map((i) => ({
    matricula: i.matricula,
    cnm: i.cnm,
    natureza: i.natureza,
    atoTipo: i.atoTipo,
    dataAto: i.dataAto,
    decisaoJud: i.decisaoJud,
  }));

  const descartadosResumo: MapaRegistralDescartadoResumoItem[] = descartados.map((d) => ({
    matricula: d.matricula,
    natureza: d.natureza,
    atoTipo: d.atoTipo,
    dataAto: d.dataAto,
    categoriaExclusao: d.categoriaExclusao,
    motivoDescarte: d.motivoDescarte,
  }));

  const saved = await prisma.mapaRegistralExportacao.create({
    data: {
      id: randomUUID(),
      tenantId,
      competenciaId: comp.id,
      escopo,
      modoGeracao,
      versaoSchema: '1.3.0',
      nomeArquivoJson,
      qtdImoveis: selecionados.length,
      qtdDescartadosNaCompetencia: descartados.length,
      sha256,
      jsonConteudo: jsonString,
      itensResumoJson: itensResumo as unknown as Prisma.InputJsonValue,
      descartadosResumoJson: descartadosResumo as unknown as Prisma.InputJsonValue,
      validadoOnr: validacao.valid,
      errosOnrCount: validacao.errors.length,
      errosOnrJson: validacao.errors as unknown as Prisma.InputJsonValue,
      geradoPorUserId: ctx.user.id,
      geradoPorNome: ctx.user.name || ctx.user.email,
      statusEnvio: 'PENDENTE',
    },
    include: {
      competencia: { select: { ano: true, mes: true } },
    },
  });

  await recalcularCompetenciaNoBanco(tenantId, comp.id);
  await safeAudit({
    ctx,
    acao: 'EXPORTACAO_JSON',
    registroId: saved.id,
    registroDescricao: `${nomeArquivoJson} (${selecionados.length} imóveis, ${modoGeracao})`,
    detalhes: {
      competencia: `${ano}-${mesPad}`,
      escopo,
      modoGeracao,
      sha256,
      validadoOnr: validacao.valid,
      errosOnrCount: validacao.errors.length,
    },
  });

  return { ok: true, statusHttp: 201, exportacao: mapExportacaoRowToDto(saved) };
}

export async function registrarAusenciaAtosCompetencia(params: {
  ctx: MapaRegistralAccessContext;
  ano: number;
  mes: number;
  justificativa: string;
  protocoloOnr?: string | null;
}): Promise<{
  ok: boolean;
  statusHttp: number;
  exportacao?: MapaRegistralExportacaoDTO;
  error?: string;
}> {
  const { ctx, ano, mes, justificativa, protocoloOnr } = params;
  const tenantId = ctx.user.tenantId;

  const justClean = justificativa.trim();
  if (justClean.length < 10) {
    return {
      ok: false,
      statusHttp: 400,
      error: 'Informe justificativa formal com pelo menos 10 caracteres para declarar ausência de atos.',
    };
  }

  const comp = await garantirCompetenciaRegistro({ tenantId, ano, mes });
  const itens = await prisma.mapaRegistralItem.findMany({
    where: { tenantId, competenciaId: comp.id },
  });

  const elig = avaliarElegibilidadeAusenciaAtos({ ano, mes, itensAtivos: itens });
  if (!elig.podeDeclarar) {
    return { ok: false, statusHttp: 422, error: elig.motivoBloqueio || 'Ausência bloqueada.' };
  }

  const descartadosResumo: MapaRegistralDescartadoResumoItem[] = itens.map((d) => ({
    matricula: d.matricula,
    natureza: d.natureza,
    atoTipo: d.atoTipo,
    dataAto: d.dataAto ? d.dataAto.toISOString().slice(0, 10) : null,
    categoriaExclusao: d.categoriaExclusao,
    motivoDescarte: d.motivoDescarte,
  }));

  const doc = {
    tipo: 'DECLARACAO_AUSENCIA_ATOS_ITN003',
    versao: '1.3.0',
    cns: comp.cns,
    competencia: `${ano}-${String(mes).padStart(2, '0')}`,
    justificativa: justClean,
    protocoloOnr: protocoloOnr?.trim() || null,
    itensAuditadosDescartados: descartadosResumo,
  };
  const jsonString = JSON.stringify(doc, null, 2);
  const sha256 = createHash('sha256').update(jsonString, 'utf8').digest('hex');
  const mesPad = String(mes).padStart(2, '0');

  const now = new Date();
  await prisma.mapaRegistralCompetencia.update({
    where: { id: comp.id },
    data: {
      ausenciaDeclaradaEm: now,
      ausenciaDeclaradaPorUserId: ctx.user.id,
      ausenciaDeclaradaPorNome: ctx.user.name || ctx.user.email,
      ausenciaProtocoloOnr: protocoloOnr?.trim() || null,
      ausenciaJustificativa: justClean,
      status: 'AUSENCIA_DECLARADA',
    },
  });

  const exp = await prisma.mapaRegistralExportacao.create({
    data: {
      id: randomUUID(),
      tenantId,
      competenciaId: comp.id,
      escopo: 'AUSENCIA_ATOS',
      modoGeracao: 'OFICIAL',
      versaoSchema: '1.3.0',
      nomeArquivoJson: `itn003_${ano}_${mesPad}_declaracao_ausencia.json`,
      qtdImoveis: 0,
      qtdDescartadosNaCompetencia: descartadosResumo.length,
      sha256,
      jsonConteudo: jsonString,
      itensResumoJson: [],
      descartadosResumoJson: descartadosResumo as unknown as Prisma.InputJsonValue,
      validadoOnr: true,
      errosOnrCount: 0,
      errosOnrJson: [],
      geradoPorUserId: ctx.user.id,
      geradoPorNome: ctx.user.name || ctx.user.email,
      statusEnvio: protocoloOnr?.trim() ? 'ENVIADO' : 'PENDENTE',
      enviadoEm: protocoloOnr?.trim() ? now : null,
      protocoloOnr: protocoloOnr?.trim() || null,
      confirmadoPorUserId: protocoloOnr?.trim() ? ctx.user.id : null,
      confirmadoPorNome: protocoloOnr?.trim() ? ctx.user.name || ctx.user.email : null,
    },
    include: { competencia: { select: { ano: true, mes: true } } },
  });

  await safeAudit({
    ctx,
    acao: 'DECLARACAO_AUSENCIA_ONR',
    registroId: exp.id,
    registroDescricao: `Ausência de atos declarada para ${mesPad}/${ano}`,
    detalhes: {
      competencia: `${ano}-${mesPad}`,
      qtdDescartadosJustificados: descartadosResumo.length,
      protocoloOnr: protocoloOnr?.trim() || null,
    },
  });

  return { ok: true, statusHttp: 201, exportacao: mapExportacaoRowToDto(exp) };
}

export async function confirmarEnvioExportacaoMapaRegistral(params: {
  ctx: MapaRegistralAccessContext;
  exportacaoId: string;
  protocoloOnr?: string | null;
  observacaoEnvio?: string | null;
  comprovanteNome?: string | null;
  comprovanteMime?: string | null;
  comprovanteBase64?: string | null;
}): Promise<{
  ok: boolean;
  statusHttp: number;
  exportacao?: MapaRegistralExportacaoDTO;
  substituidosCount?: number;
  error?: string;
}> {
  const { ctx, exportacaoId } = params;
  const tenantId = ctx.user.tenantId;

  const existing = await prisma.mapaRegistralExportacao.findFirst({
    where: { id: exportacaoId, tenantId },
    include: { competencia: { select: { ano: true, mes: true } } },
  });
  if (!existing) {
    return { ok: false, statusHttp: 404, error: 'Lote de exportação não encontrado.' };
  }

  if (existing.modoGeracao === 'RASCUNHO_REVISAO') {
    return {
      ok: false,
      statusHttp: 422,
      error: 'Lotes em modo Rascunho de Revisão não podem ser confirmados como envio oficial ao Mapa ONR.',
    };
  }

  if (existing.statusEnvio === 'SUBSTITUIDO' && !existing.enviadoEm) {
    return {
      ok: false,
      statusHttp: 422,
      error: 'Este lote foi substituído por uma remessa oficial já enviada para esta competência e escopo.',
    };
  }

  if (params.comprovanteBase64) {
    if (!params.comprovanteMime || !ALLOWED_PROOF_MIMES.has(params.comprovanteMime)) {
      return {
        ok: false,
        statusHttp: 400,
        error: 'Tipo de comprovante inválido. Envie apenas PNG, JPEG ou PDF.',
      };
    }
    if (params.comprovanteBase64.length > MAX_PROOF_BASE64_BYTES) {
      return {
        ok: false,
        statusHttp: 400,
        error: 'Arquivo de comprovante excede o limite de 4 MB.',
      };
    }
  }

  const enviadoEmEfetivo = existing.enviadoEm ?? new Date();
  const saved = await prisma.mapaRegistralExportacao.update({
    where: { id: existing.id },
    data: {
      statusEnvio: 'ENVIADO',
      enviadoEm: enviadoEmEfetivo,
      protocoloOnr:
        params.protocoloOnr !== undefined
          ? params.protocoloOnr?.trim() || null
          : existing.protocoloOnr,
      observacaoEnvio:
        params.observacaoEnvio !== undefined
          ? params.observacaoEnvio?.trim() || null
          : existing.observacaoEnvio,
      ...(params.comprovanteBase64
        ? {
            comprovanteEnvioNome: params.comprovanteNome?.slice(0, 180) || 'comprovante_onr',
            comprovanteEnvioMime: params.comprovanteMime || 'application/octet-stream',
            comprovanteEnvioBase64: params.comprovanteBase64,
          }
        : {}),
      confirmadoPorUserId: ctx.user.id,
      confirmadoPorNome: ctx.user.name || ctx.user.email,
    },
    include: { competencia: { select: { ano: true, mes: true } } },
  });

  // Marca lotes anteriores ainda em "Aguardando upload" da mesma competência+escopo como SUBSTITUIDO
  let substituidosCount = 0;
  if (saved.modoGeracao === 'OFICIAL') {
    const sup = await prisma.mapaRegistralExportacao.updateMany({
      where: {
        tenantId,
        competenciaId: saved.competenciaId,
        escopo: saved.escopo,
        id: { not: saved.id },
        enviadoEm: null,
        statusEnvio: { not: 'SUBSTITUIDO' },
        geradoEm: { lte: saved.geradoEm },
      },
      data: {
        statusEnvio: 'SUBSTITUIDO',
        substituidoPorId: saved.id,
        substituidoEm: enviadoEmEfetivo,
      },
    });
    substituidosCount = sup.count;

    // Fecha modo retificação após confirmação do novo lote oficial enviado
    await prisma.mapaRegistralCompetencia.updateMany({
      where: {
        id: saved.competenciaId,
        tenantId,
        retificacaoAbertaEm: { not: null },
      },
      data: {
        retificacaoAbertaEm: null,
        retificacaoAbertaPorUserId: null,
        retificacaoAbertaPorNome: null,
        retificacaoMotivo: null,
      },
    });
  }

  await recalcularCompetenciaNoBanco(tenantId, existing.competenciaId);
  await safeAudit({
    ctx,
    acao: 'CONFIRMACAO_IMPORTACAO_ONR',
    registroId: saved.id,
    registroDescricao: `${existing.enviadoEm ? 'Atualizado protocolo/comprovante' : 'Confirmado envio'} de ${saved.nomeArquivoJson} ao Mapa ONR`,
    detalhes: {
      escopo: saved.escopo,
      protocoloOnr: saved.protocoloOnr,
      temComprovante: Boolean(saved.comprovanteEnvioNome),
      substituidosCount,
    },
  });

  return {
    ok: true,
    statusHttp: 200,
    exportacao: mapExportacaoRowToDto(saved),
    substituidosCount,
  };
}

export async function excluirExportacaoNaoEnviadaMapaRegistral(params: {
  ctx: MapaRegistralAccessContext;
  exportacaoId: string;
}): Promise<{
  ok: boolean;
  statusHttp: number;
  error?: string;
}> {
  const { ctx, exportacaoId } = params;
  if (!ctx.isMaster) {
    return {
      ok: false,
      statusHttp: 403,
      error: 'Apenas o perfil MASTER pode excluir lotes de exportação ainda não enviados.',
    };
  }

  const tenantId = ctx.user.tenantId;
  const existing = await prisma.mapaRegistralExportacao.findFirst({
    where: { id: exportacaoId, tenantId },
    select: {
      id: true,
      competenciaId: true,
      nomeArquivoJson: true,
      escopo: true,
      modoGeracao: true,
      statusEnvio: true,
      enviadoEm: true,
    },
  });

  if (!existing) {
    return { ok: false, statusHttp: 404, error: 'Lote de exportação não encontrado.' };
  }

  if (existing.enviadoEm !== null || existing.statusEnvio === 'ENVIADO') {
    return {
      ok: false,
      statusHttp: 422,
      error: 'Lotes já enviados ao Mapa ONR não podem ser excluídos — preservação obrigatória da trilha de auditoria.',
    };
  }

  await prisma.mapaRegistralExportacao.delete({
    where: { id: existing.id },
  });

  await recalcularCompetenciaNoBanco(tenantId, existing.competenciaId);
  await safeAudit({
    ctx,
    acao: 'EXCLUSAO',
    registroId: existing.id,
    registroDescricao: `Descartado lote não enviado ${existing.nomeArquivoJson} (${existing.escopo} · ${existing.modoGeracao})`,
    detalhes: {
      escopo: existing.escopo,
      modoGeracao: existing.modoGeracao,
      statusEnvioAnterior: existing.statusEnvio,
    },
  });

  return { ok: true, statusHttp: 200 };
}

export async function alterarRetificacaoCompetenciaMapaRegistral(params: {
  ctx: MapaRegistralAccessContext;
  ano: number;
  mes: number;
  acao: 'REABRIR' | 'FECHAR';
  motivo?: string | null;
}): Promise<{
  ok: boolean;
  statusHttp: number;
  competencia?: MapaRegistralCompetenciaDTO;
  error?: string;
}> {
  const { ctx, ano, mes, acao, motivo } = params;
  if (!ctx.isMaster) {
    return {
      ok: false,
      statusHttp: 403,
      error: 'Apenas o perfil MASTER pode reabrir ou encerrar retificação de competência.',
    };
  }

  const tenantId = ctx.user.tenantId;
  const comp = await prisma.mapaRegistralCompetencia.findUnique({
    where: { tenantId_ano_mes: { tenantId, ano, mes } },
  });
  if (!comp) {
    return { ok: false, statusHttp: 404, error: 'Competência não encontrada.' };
  }

  const mesPad = String(mes).padStart(2, '0');
  if (acao === 'REABRIR') {
    const cleanMotivo = String(motivo || '').trim();
    if (cleanMotivo.length < 10) {
      return {
        ok: false,
        statusHttp: 400,
        error: 'Informe uma justificativa com pelo menos 10 caracteres para reabrir para retificação.',
      };
    }

    const now = new Date();
    const updated = await prisma.mapaRegistralCompetencia.update({
      where: { id: comp.id },
      data: {
        retificacaoAbertaEm: now,
        retificacaoAbertaPorUserId: ctx.user.id,
        retificacaoAbertaPorNome: ctx.user.name || ctx.user.email,
        retificacaoMotivo: cleanMotivo,
      },
    });

    await safeAudit({
      ctx,
      acao: 'ALTERACAO',
      registroId: comp.id,
      registroDescricao: `Reaberta competência ${mesPad}/${ano} para retificação (${cleanMotivo.slice(0, 80)})`,
      detalhes: { ano, mes, acao: 'REABRIR_RETIFICACAO', motivo: cleanMotivo },
    });

    return {
      ok: true,
      statusHttp: 200,
      competencia: mapCompetenciaRowToDto(updated),
    };
  }

  const updated = await prisma.mapaRegistralCompetencia.update({
    where: { id: comp.id },
    data: {
      retificacaoAbertaEm: null,
      retificacaoAbertaPorUserId: null,
      retificacaoAbertaPorNome: null,
      retificacaoMotivo: null,
    },
  });

  await safeAudit({
    ctx,
    acao: 'ALTERACAO',
    registroId: comp.id,
    registroDescricao: `Encerrada retificação da competência ${mesPad}/${ano}`,
    detalhes: { ano, mes, acao: 'FECHAR_RETIFICACAO' },
  });

  return {
    ok: true,
    statusHttp: 200,
    competencia: mapCompetenciaRowToDto(updated),
  };
}

export async function listarExportacoesMapaRegistral(params: {
  tenantId: string;
  ano?: number;
  mes?: number | 'todos';
}): Promise<MapaRegistralExportacaoDTO[]> {
  const where: Prisma.MapaRegistralExportacaoWhereInput = { tenantId: params.tenantId };
  if (params.ano) {
    where.competencia = {
      ano: params.ano,
      ...(params.mes && params.mes !== 'todos' ? { mes: params.mes } : {}),
    };
  }
  const rows = await prisma.mapaRegistralExportacao.findMany({
    where,
    include: { competencia: { select: { ano: true, mes: true } } },
    orderBy: { geradoEm: 'desc' },
    take: 100,
  });
  return rows.map(mapExportacaoRowToDto);
}

export async function obterDownloadExportacaoMapaRegistral(params: {
  tenantId: string;
  exportacaoId: string;
}): Promise<{
  nomeArquivoJson: string;
  jsonConteudo: string;
} | null> {
  const row = await prisma.mapaRegistralExportacao.findFirst({
    where: { id: params.exportacaoId, tenantId: params.tenantId },
    select: { nomeArquivoJson: true, jsonConteudo: true },
  });
  return row;
}

export async function montarRelatorioMapaRegistral(params: {
  tenantId: string;
  ano: number;
  mes: number | 'todos';
}): Promise<MapaRegistralRelatorioDTO> {
  const { tenantId, ano, mes } = params;
  const mesRef = mes === 'todos' ? 12 : mes;
  const painelRef = await carregarPainelMapaRegistral({ tenantId, ano, mes: mesRef });
  const exportacoes = await listarExportacoesMapaRegistral({ tenantId, ano, mes });

  const itensDb = await prisma.mapaRegistralItem.findMany({
    where: {
      tenantId,
      competencia: {
        ano,
        ...(mes !== 'todos' ? { mes } : {}),
      },
    },
    orderBy: [{ dataAto: 'desc' }, { matricula: 'asc' }],
  });
  const itens = itensDb.map(mapItemRowToDto);

  const mesesAlvo =
    mes === 'todos'
      ? painelRef.faixaAnual
      : painelRef.faixaAnual.filter((c) => c.mes === mes);

  return {
    ano,
    mes,
    cns: painelRef.cns,
    totais: {
      rurais: mesesAlvo.reduce((acc, c) => acc + c.qtdRurais, 0),
      urbanosFederais: mesesAlvo.reduce((acc, c) => acc + c.qtdUrbanosFederais, 0),
      aptos: mesesAlvo.reduce((acc, c) => acc + c.qtdAptos, 0),
      comPendencias: mesesAlvo.reduce((acc, c) => acc + c.qtdComPendencia, 0),
      descartados: mesesAlvo.reduce((acc, c) => acc + c.qtdDescartados, 0),
      lotesEnviados: exportacoes.filter((e) => Boolean(e.enviadoEm)).length,
      mesesEmAtraso: painelRef.faixaAnual.filter((c) => c.emAtraso).length,
    },
    evolucaoMensal: painelRef.faixaAnual,
    exportacoes,
    itens,
  };
}
