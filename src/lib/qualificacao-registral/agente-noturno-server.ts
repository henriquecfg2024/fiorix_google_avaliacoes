import crypto from 'node:crypto';
import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { getTenantConnectorSettings } from '@/lib/connector/ha-manager';
import {
  AGENTE_NOTURNO_JANELA_LABEL,
  AGENTE_NOTURNO_TETO_DIARIO_PADRAO,
  AGENTE_NOTURNO_USER_ID,
  AGENTE_NOTURNO_USER_NAME,
  calcularCicloNoiteBrt,
  calcularLimiteDiarioRestante,
  converterChecklistSugeridoParaDossie,
  dossieJaPreparadoParaVersao,
  isJanelaNoturnaQualificacaoBrt,
  montarTextoMinutaConsolidadaAgente,
  podePrepararDossieAutomaticamente,
  type AgenteNoturnoItemResultadoDTO,
  type AgenteNoturnoModo,
  type AgenteNoturnoRunResumoDTO,
  type AgenteNoturnoStatusDTO,
  type CicloAgenteNoturnoResult,
} from './agente-noturno-engine';
import {
  buscarFilaQualificacaoViaConnector,
  type QualificacaoWebriTarefaWorkflowDTO,
  type QualificacaoWebriWorkflowResumoFilaDTO,
} from './connector-bridge';
import {
  buildEventHash,
  findOrReconcileDossieFiorix,
  normalizarProtocoloChave,
  sha256Hex,
} from './dossie-server';
import { deveOcultarNaFilaPadraoAberta } from './dossie-workspace';
import { salvarSnapshotFilaAbertaConferencia } from './fila-snapshot-server';
import { classifyRoboStatusBucket } from './fila-sort';
import {
  PRE_ANALISE_MOTOR_VERSAO,
  type PreQualificacaoFilaResumoDTO,
} from './pre-analise-engine';
import {
  executarPreQualificacaoPorProtocolo,
  listarPreQualificacoesFila,
} from './pre-analise-server';
import { planejarAtosDoProtocolo7Ri } from './redator-atos-engine';
import { gerarMinutasMultiAto7Ri } from './redator-atos-server';
import { montarNotaDevolutivaDeterministica7Ri } from './redator-nota-devolutiva-engine';
import { redigirNotaDevolutiva7Ri } from './redator-nota-devolutiva-server';
import {
  classificarWorkflowTarefasWebri,
  mesclarResumoWebriNaFila,
} from './webri-contraditorio-normalizer';

const CUSTO_ESTIMADO_CHAMADA_FLASH_USD = 0.002;

let ensureTablePromise: Promise<void> | null = null;

function ensureTabelaAgenteNoturnoRuns(): Promise<void> {
  if (ensureTablePromise) return ensureTablePromise;
  ensureTablePromise = (async () => {
    try {
      await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS fiorix_ia.ia_agente_noturno_runs (
          id text PRIMARY KEY,
          tenant_id text NOT NULL,
          ciclo_noite_brt text NOT NULL,
          modo text NOT NULL,
          acionado_por_id text NOT NULL,
          acionado_por_nome text NOT NULL,
          iniciado_em timestamptz NOT NULL DEFAULT now(),
          concluido_em timestamptz NOT NULL DEFAULT now(),
          duracao_ms integer NOT NULL DEFAULT 0,
          total_fila integer NOT NULL DEFAULT 0,
          pendentes_antes integer NOT NULL DEFAULT 0,
          processados integer NOT NULL DEFAULT 0,
          concluidos integer NOT NULL DEFAULT 0,
          aptos_com_minuta integer NOT NULL DEFAULT 0,
          exigencias_com_nota integer NOT NULL DEFAULT 0,
          pulados_humano integer NOT NULL DEFAULT 0,
          pulados_finalizados_webri integer NOT NULL DEFAULT 0,
          pulados_ja_preparados integer NOT NULL DEFAULT 0,
          chamadas_llm integer NOT NULL DEFAULT 0,
          falhas integer NOT NULL DEFAULT 0,
          restantes_estimados integer NOT NULL DEFAULT 0,
          custo_estimado_usd double precision NOT NULL DEFAULT 0,
          teto_restante_dia integer NOT NULL DEFAULT 0,
          itens_json jsonb NOT NULL DEFAULT '[]'::jsonb
        );
      `);
      await prisma.$executeRawUnsafe(`
        CREATE INDEX IF NOT EXISTS idx_ia_agente_noturno_runs_tenant_noite
        ON fiorix_ia.ia_agente_noturno_runs (tenant_id, ciclo_noite_brt, iniciado_em DESC);
      `);
    } catch {
      // Não bloqueia execução caso schema fiorix_ia esteja sem permissão DDL ou temporariamente degradado.
      ensureTablePromise = null;
    }
  })();
  return ensureTablePromise;
}

function parseOptionalDate(raw: string | null | undefined): Date | null {
  if (!raw) return null;
  const s = String(raw).trim();
  if (!s) return null;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
}

function isCertidaoNatureza(natureza: string | null | undefined): boolean {
  return /^certid[aã]o\b/i.test(String(natureza || '').trim());
}

interface RawRunRow {
  id: string;
  ciclo_noite_brt: string;
  modo: string;
  acionado_por_nome: string;
  iniciado_em: Date | string;
  concluido_em: Date | string;
  duracao_ms: number;
  total_fila: number;
  pendentes_antes: number;
  processados: number;
  concluidos: number;
  aptos_com_minuta: number;
  exigencias_com_nota: number;
  pulados_humano: number;
  pulados_finalizados_webri: number;
  pulados_ja_preparados: number;
  chamadas_llm: number;
  falhas: number;
  restantes_estimados: number;
  custo_estimado_usd: number;
  teto_restante_dia: number;
}

function mapRawRunResumo(r: RawRunRow): AgenteNoturnoRunResumoDTO {
  return {
    id: String(r.id),
    cicloNoiteBrt: String(r.ciclo_noite_brt),
    modo:
      r.modo === 'MANUAL_SOB_DEMANDA' ? 'MANUAL_SOB_DEMANDA' : 'NOTURNO_AUTOMATICO',
    acionadoPorNome: String(r.acionado_por_nome || AGENTE_NOTURNO_USER_NAME),
    iniciadoEm:
      r.iniciado_em instanceof Date ? r.iniciado_em.toISOString() : String(r.iniciado_em),
    concluidoEm:
      r.concluido_em instanceof Date ? r.concluido_em.toISOString() : String(r.concluido_em),
    duracaoMs: Number(r.duracao_ms) || 0,
    totalFila: Number(r.total_fila) || 0,
    pendentesAntes: Number(r.pendentes_antes) || 0,
    processados: Number(r.processados) || 0,
    concluidos: Number(r.concluidos) || 0,
    aptosComMinuta: Number(r.aptos_com_minuta) || 0,
    exigenciasComNota: Number(r.exigencias_com_nota) || 0,
    puladosHumano: Number(r.pulados_humano) || 0,
    puladosFinalizadosWebri: Number(r.pulados_finalizados_webri) || 0,
    puladosJaPreparados: Number(r.pulados_ja_preparados) || 0,
    chamadasLlm: Number(r.chamadas_llm) || 0,
    falhas: Number(r.falhas) || 0,
    restantesEstimados: Number(r.restantes_estimados) || 0,
    custoEstimadoUsd: Number(r.custo_estimado_usd) || 0,
    tetoRestanteDia: Number(r.teto_restante_dia) || 0,
  };
}

async function lerTotaisCicloNoite(
  tenantId: string,
  cicloNoiteBrt: string,
): Promise<{
  processados: number;
  aptosComMinuta: number;
  exigenciasComNota: number;
  puladosHumano: number;
  chamadasLlm: number;
  falhas: number;
  custoEstimadoUsd: number;
}> {
  await ensureTabelaAgenteNoturnoRuns();
  try {
    const rows = await prisma.$queryRaw<
      Array<{
        processados: bigint | number | null;
        aptos_com_minuta: bigint | number | null;
        exigencias_com_nota: bigint | number | null;
        pulados_humano: bigint | number | null;
        chamadas_llm: bigint | number | null;
        falhas: bigint | number | null;
        custo_estimado_usd: number | null;
      }>
    >`
      SELECT
        COALESCE(SUM(processados), 0) AS processados,
        COALESCE(SUM(aptos_com_minuta), 0) AS aptos_com_minuta,
        COALESCE(SUM(exigencias_com_nota), 0) AS exigencias_com_nota,
        COALESCE(SUM(pulados_humano), 0) AS pulados_humano,
        COALESCE(SUM(chamadas_llm), 0) AS chamadas_llm,
        COALESCE(SUM(falhas), 0) AS falhas,
        COALESCE(SUM(custo_estimado_usd), 0) AS custo_estimado_usd
      FROM fiorix_ia.ia_agente_noturno_runs
      WHERE tenant_id = ${tenantId}
        AND ciclo_noite_brt = ${cicloNoiteBrt};
    `;
    const row = rows[0];
    return {
      processados: Number(row?.processados ?? 0) || 0,
      aptosComMinuta: Number(row?.aptos_com_minuta ?? 0) || 0,
      exigenciasComNota: Number(row?.exigencias_com_nota ?? 0) || 0,
      puladosHumano: Number(row?.pulados_humano ?? 0) || 0,
      chamadasLlm: Number(row?.chamadas_llm ?? 0) || 0,
      falhas: Number(row?.falhas ?? 0) || 0,
      custoEstimadoUsd: Number(row?.custo_estimado_usd ?? 0) || 0,
    };
  } catch {
    return {
      processados: 0,
      aptosComMinuta: 0,
      exigenciasComNota: 0,
      puladosHumano: 0,
      chamadasLlm: 0,
      falhas: 0,
      custoEstimadoUsd: 0,
    };
  }
}

export async function obterStatusAgenteNoturno(
  tenantId: string,
  tetoDiarioLlm: number = AGENTE_NOTURNO_TETO_DIARIO_PADRAO,
): Promise<AgenteNoturnoStatusDTO> {
  await ensureTabelaAgenteNoturnoRuns();
  const now = new Date();
  const cicloNoiteAtualBrt = calcularCicloNoiteBrt(now);
  const [totais, rows] = await Promise.all([
    lerTotaisCicloNoite(tenantId, cicloNoiteAtualBrt),
    prisma
      .$queryRaw<RawRunRow[]>`
        SELECT
          id, ciclo_noite_brt, modo, acionado_por_nome,
          iniciado_em, concluido_em, duracao_ms,
          total_fila, pendentes_antes, processados, concluidos,
          aptos_com_minuta, exigencias_com_nota,
          pulados_humano, pulados_finalizados_webri, pulados_ja_preparados,
          chamadas_llm, falhas, restantes_estimados,
          custo_estimado_usd, teto_restante_dia
        FROM fiorix_ia.ia_agente_noturno_runs
        WHERE tenant_id = ${tenantId}
        ORDER BY iniciado_em DESC
        LIMIT 6;
      `
      .catch(() => [] as RawRunRow[]),
  ]);

  const ultimasExecucoes = rows.map(mapRawRunResumo);
  const tetoRestanteDia = calcularLimiteDiarioRestante(totais.chamadasLlm, tetoDiarioLlm);

  return {
    janelaLabel: AGENTE_NOTURNO_JANELA_LABEL,
    emJanelaNoturna: isJanelaNoturnaQualificacaoBrt(now),
    cicloNoiteAtualBrt,
    motorVersao: PRE_ANALISE_MOTOR_VERSAO,
    tetoDiarioLlm,
    usadosCicloAtualLlm: totais.chamadasLlm,
    tetoRestanteDia,
    resumoCicloAtual: {
      processados: totais.processados,
      aptosComMinuta: totais.aptosComMinuta,
      exigenciasComNota: totais.exigenciasComNota,
      puladosHumano: totais.puladosHumano,
      falhas: totais.falhas,
      custoEstimadoUsd: Number(totais.custoEstimadoUsd.toFixed(4)),
    },
    ultimaExecucao: ultimasExecucoes[0] ?? null,
    ultimasExecucoes,
  };
}

function montarEsqueletoMinutaSemLlm(params: {
  numeroProtocolo: string;
  dataBaseProtocolo: string | null;
  naturezaDescricao: string | null;
  dossie: Parameters<typeof planejarAtosDoProtocolo7Ri>[0]['dossie'];
  contraditorioWebri: Parameters<typeof planejarAtosDoProtocolo7Ri>[0]['contraditorioWebri'];
}): string {
  const plano = planejarAtosDoProtocolo7Ri({
    dossie: params.dossie,
    contraditorioWebri: params.contraditorioWebri,
  });
  const dataBr = params.dataBaseProtocolo
    ? String(params.dataBaseProtocolo).slice(0, 10)
    : 'data pendente';

  if (plano.length === 0) {
    return [
      `R.01, em ({registro_data_extenso}) - (PRENOTAÇÃO n° ${params.numeroProtocolo} de ${dataBr}).`,
      `[PREPARADO PELO AGENTE NOTURNO FIORIX — Motor v${PRE_ANALISE_MOTOR_VERSAO}] Protocolo classificado como Apto para revisão final (${params.naturezaDescricao || 'natureza a confirmar'}). Confira os dados no título original e na matrícula (.KEN) antes de lavrar no Editor WebRI.`,
    ].join('\n\n');
  }

  return plano
    .map((ato) => {
      const matSuffix = ato.matricula ? ` — Matrícula ${ato.matricula}` : '';
      return [
        `ATO ${ato.ordem}: ${ato.codigoPrevisto}${matSuffix}`,
        `${ato.codigoPrevisto}, em ({registro_data_extenso}) - (PRENOTAÇÃO n° ${params.numeroProtocolo} de ${dataBr}).`,
        `[PENDÊNCIA DE ANÁLISE: Minuta preparada em modo econômico determinístico] Ato previsto: ${ato.nomeNegocio} (${ato.tipoAto}). Complete os dados objetivos a partir do título original e da matrícula ${ato.matricula || '[MATRÍCULA]'}.`,
      ].join('\n');
    })
    .join('\n\n---\n\n');
}

/**
 * Executa um lote seguro do Agente Noturno de Qualificação 100% Automatizada.
 * Nunca sobrescreve trabalho humano, nunca homologa juridicamente e nunca escreve
 * em SRVSQL\WEBRI, .KEN ou SRVSIPLANIA.
 */
export async function executarCicloAgenteNoturnoQualificacao(params: {
  tenantId: string;
  modo: AgenteNoturnoModo;
  acionadoPorId?: string;
  acionadoPorNome?: string;
  limitFila?: number;
  maxItensPorCiclo?: number;
  maxTempoMs?: number;
  tetoDiarioLlm?: number;
}): Promise<CicloAgenteNoturnoResult> {
  const startedAtDate = new Date();
  const startedAt = startedAtDate.getTime();
  const cicloNoiteBrt = calcularCicloNoiteBrt(startedAtDate);
  const acionadoPorId = params.acionadoPorId || AGENTE_NOTURNO_USER_ID;
  const acionadoPorNome = params.acionadoPorNome || AGENTE_NOTURNO_USER_NAME;
  const limitFila = Math.min(100, Math.max(1, Math.trunc(params.limitFila ?? 100)));
  const maxItensPorCiclo = Math.min(5, Math.max(1, Math.trunc(params.maxItensPorCiclo ?? 2)));
  const maxTempoMs = Math.min(48_000, Math.max(10_000, Math.trunc(params.maxTempoMs ?? 42_000)));
  const tetoDiarioLlm = Math.max(
    0,
    Math.trunc(params.tetoDiarioLlm ?? AGENTE_NOTURNO_TETO_DIARIO_PADRAO),
  );

  await ensureTabelaAgenteNoturnoRuns();
  const totaisAntes = await lerTotaisCicloNoite(params.tenantId, cicloNoiteBrt);
  let llmRestantes = calcularLimiteDiarioRestante(totaisAntes.chamadasLlm, tetoDiarioLlm);

  const haSettings = await getTenantConnectorSettings(params.tenantId).catch(() => null);
  const siplaniaMode: 'AUTO' | 'WEBRI_ONLY' =
    haSettings?.siplaniaContingencyMode === 'WEBRI_ONLY' ? 'WEBRI_ONLY' : 'AUTO';

  const filaRes = await buscarFilaQualificacaoViaConnector({
    tenantId: params.tenantId,
    userId: AGENTE_NOTURNO_USER_ID,
    limit: limitFila,
    apenasAbertos: true,
    siplaniaMode,
  }).catch(() => null);

  const filaItems = filaRes?.data?.items ?? [];
  if (!filaRes?.ok || filaItems.length === 0) {
    return {
      ok: true,
      skipped: true,
      reason: !filaRes?.ok ? 'fila_indisponivel' : 'fila_vazia',
      modo: params.modo,
      cicloNoiteBrt,
      totalFila: 0,
      pendentesAntes: 0,
      processados: 0,
      concluidos: 0,
      aptosComMinuta: 0,
      exigenciasComNota: 0,
      puladosHumano: 0,
      puladosFinalizadosWebri: 0,
      puladosJaPreparados: 0,
      chamadasLlm: 0,
      falhas: 0,
      usadosPreRobo: 0,
      restantesEstimados: 0,
      custoEstimadoUsd: 0,
      tetoRestanteDia: llmRestantes,
      duracaoMs: Date.now() - startedAt,
      itens: [],
    };
  }

  const ids = filaItems.map((i) => i.id).filter((n) => Number.isInteger(n) && n > 0);
  const protoInts = Array.from(
    new Set(
      filaItems
        .map((i) => {
          const digits = String(i.numeroProtocoloExterno || i.protocoloLocal || '').replace(
            /\D+/g,
            '',
          );
          const n = digits ? Number.parseInt(digits, 10) : 0;
          return Number.isInteger(n) && n > 0 ? n : 0;
        })
        .filter((n) => n > 0),
    ),
  );
  const protoStrs = protoInts.map(String);

  const [dossieRows, preQualMap, tarefaRows] = await Promise.all([
    ids.length > 0 || protoStrs.length > 0
      ? prisma.fiorixQualificacaoDossie
          .findMany({
            where: {
              tenantId: params.tenantId,
              OR: [
                ...(ids.length > 0 ? [{ recepcaoProcessoId: { in: ids } }] : []),
                ...(protoStrs.length > 0 ? [{ numeroProtocolo: { in: protoStrs } }] : []),
              ],
            },
          })
          .catch(() => [])
      : Promise.resolve([]),
    listarPreQualificacoesFila({
      tenantId: params.tenantId,
      recepcaoProcessoIds: ids,
    }).catch(() => ({} as Record<number, PreQualificacaoFilaResumoDTO>)),
    protoInts.length > 0
      ? prisma
          .$queryRawUnsafe<
            Array<{
              protocolo: number;
              id_tarefa: number | bigint;
              tarefa: string | null;
              situacao_tarefa: string | null;
              responsavel: string | null;
              data_abertura: Date | string | null;
              data_finalizacao: Date | string | null;
            }>
          >(
            `SELECT protocolo, id_tarefa, tarefa, situacao_tarefa, responsavel, data_abertura, data_finalizacao
             FROM public.fiorix_tarefas_dados
             WHERE tenant_id = $1 AND protocolo = ANY($2::int[])
             ORDER BY protocolo ASC, id_tarefa ASC`,
            params.tenantId,
            protoInts,
          )
          .catch(() => [])
      : Promise.resolve([]),
  ]);

  const dossieById = new Map<number, (typeof dossieRows)[number]>();
  const dossieByProto = new Map<string, (typeof dossieRows)[number]>();
  for (const row of dossieRows) {
    dossieById.set(row.recepcaoProcessoId, row);
    const key = normalizarProtocoloChave(row.numeroProtocolo);
    if (key) dossieByProto.set(key, row);
  }

  const tarefasPorProto = new Map<string, QualificacaoWebriTarefaWorkflowDTO[]>();
  for (const tr of tarefaRows) {
    if (!tr.tarefa) continue;
    const key = String(tr.protocolo);
    const list = tarefasPorProto.get(key) ?? [];
    list.push({
      idTarefa: Number(tr.id_tarefa),
      tarefa: String(tr.tarefa).trim(),
      situacao: String(tr.situacao_tarefa || 'AGUARDANDO').trim(),
      responsavel: tr.responsavel ? String(tr.responsavel).trim() : null,
      dataAbertura:
        tr.data_abertura instanceof Date
          ? tr.data_abertura.toISOString()
          : tr.data_abertura
            ? String(tr.data_abertura)
            : null,
      dataFinalizacao:
        tr.data_finalizacao instanceof Date
          ? tr.data_finalizacao.toISOString()
          : tr.data_finalizacao
            ? String(tr.data_finalizacao)
            : null,
    });
    tarefasPorProto.set(key, list);
  }

  const webriWorkflowPorProtocolo: Record<string, QualificacaoWebriWorkflowResumoFilaDTO> = {};
  for (const item of filaItems) {
    const key = normalizarProtocoloChave(item.numeroProtocoloExterno || item.protocoloLocal);
    if (!key) continue;
    const tarefasList = tarefasPorProto.get(key);
    const resumoTarefas = tarefasList ? classificarWorkflowTarefasWebri(tarefasList) : null;
    const merged = mesclarResumoWebriNaFila(item.webriResumo ?? null, resumoTarefas);
    if (merged) {
      webriWorkflowPorProtocolo[key] = merged;
    }
  }

  const itensAbertosConferencia = filaItems.filter((item) => {
    const protoKey = normalizarProtocoloChave(
      item.numeroProtocoloExterno || item.protocoloLocal,
    );
    const existing =
      dossieById.get(item.id) ?? (protoKey ? dossieByProto.get(protoKey) : undefined) ?? null;
    const wf = protoKey ? webriWorkflowPorProtocolo[protoKey] : undefined;

    return !deveOcultarNaFilaPadraoAberta({
      statusCanonico: existing?.statusCanonico as
        | Parameters<typeof deveOcultarNaFilaPadraoAberta>[0]['statusCanonico']
        | undefined,
      webriFaseCodigo: wf?.faseCodigo,
      webriSituacao: item.webriResumo?.situacao,
      webriDataUltimaReentrada: item.webriResumo?.dataUltimaReentrada ?? null,
      dossieUltimaAtividadeEm: existing?.ultimaAtividadeEm?.toISOString() ?? null,
    });
  });

  await salvarSnapshotFilaAbertaConferencia({
    tenantId: params.tenantId,
    items: itensAbertosConferencia,
  }).catch(() => undefined);

  let puladosHumano = 0;
  let puladosFinalizadosWebri = 0;
  let puladosJaPreparados = 0;

  const candidatos = filaItems
    .filter((item) => {
      const protoKey = normalizarProtocoloChave(
        item.numeroProtocoloExterno || item.protocoloLocal,
      );
      const existing =
        dossieById.get(item.id) ?? (protoKey ? dossieByProto.get(protoKey) : undefined) ?? null;
      const wf = protoKey ? webriWorkflowPorProtocolo[protoKey] : undefined;

      if (
        deveOcultarNaFilaPadraoAberta({
          statusCanonico: existing?.statusCanonico as
            | Parameters<typeof deveOcultarNaFilaPadraoAberta>[0]['statusCanonico']
            | undefined,
          webriFaseCodigo: wf?.faseCodigo,
          webriSituacao: item.webriResumo?.situacao,
          webriDataUltimaReentrada: item.webriResumo?.dataUltimaReentrada ?? null,
          dossieUltimaAtividadeEm: existing?.ultimaAtividadeEm?.toISOString() ?? null,
        })
      ) {
        puladosFinalizadosWebri += 1;
        return false;
      }

      if (isCertidaoNatureza(item.naturezaDescricao)) {
        return false;
      }

      if (!podePrepararDossieAutomaticamente(existing).permitido) {
        puladosHumano += 1;
        return false;
      }

      if (
        dossieJaPreparadoParaVersao({
          dossie: existing,
          preQualResumo: preQualMap[item.id] ?? null,
          motorVersaoAtual: PRE_ANALISE_MOTOR_VERSAO,
          roboAtualizadoEm: item.roboAtualizadoEm ?? null,
          dataUltimaReentrada: item.webriResumo?.dataUltimaReentrada ?? null,
        })
      ) {
        puladosJaPreparados += 1;
        return false;
      }

      return true;
    })
    .sort((a, b) => {
      const aDone = classifyRoboStatusBucket(a.roboStatus) === 'concluido' ? 0 : 1;
      const bDone = classifyRoboStatusBucket(b.roboStatus) === 'concluido' ? 0 : 1;
      return aDone - bDone;
    });

  let processados = 0;
  let concluidos = 0;
  let aptosComMinuta = 0;
  let exigenciasComNota = 0;
  let chamadasLlm = 0;
  let falhas = 0;
  let usadosPreRobo = 0;
  const itensResultado: AgenteNoturnoItemResultadoDTO[] = [];

  for (let i = 0; i < candidatos.length && processados < maxItensPorCiclo; i += 1) {
    if (Date.now() - startedAt >= maxTempoMs) break;
    const item = candidatos[i];
    processados += 1;

    try {
      const outcome = await executarPreQualificacaoPorProtocolo({
        tenantId: params.tenantId,
        userId: AGENTE_NOTURNO_USER_ID,
        usuarioNome: AGENTE_NOTURNO_USER_NAME,
        recepcaoProcessoId: item.id,
        incluirWebri: true,
        usarLlm: false,
        permitirPreRobo: true,
        permitirEmFinalizadoWebri: false,
      });

      if (!outcome.ok) {
        falhas += 1;
        continue;
      }
      if (outcome.skipped || !outcome.analise || !outcome.dossie) {
        puladosFinalizadosWebri += 1;
        continue;
      }
      if (outcome.usadoPreRobo) usadosPreRobo += 1;

      const dossieSiplania = outcome.dossie;
      const analise = outcome.analise;
      const protoRef =
        normalizarProtocoloChave(
          dossieSiplania.processo.numeroProtocoloExterno ||
            dossieSiplania.processo.protocoloLocal ||
            item.numeroProtocoloExterno ||
            item.protocoloLocal,
        ) || String(dossieSiplania.processo.id);

      // Revalidação anti-corrida: nunca sobrescreve se um escrevente assumiu durante a análise
      const freshExisting = await findOrReconcileDossieFiorix({
        tenantId: params.tenantId,
        recepcaoProcessoId: dossieSiplania.processo.id,
        numeroProtocolo: protoRef,
      });
      if (!podePrepararDossieAutomaticamente(freshExisting).permitido) {
        puladosHumano += 1;
        continue;
      }

      const checklistPreparado = converterChecklistSugeridoParaDossie(
        analise.checklistSugerido,
      );
      const matriculasLista = dossieSiplania.matriculas
        .map((m) => String(m.numeroMatricula || '').trim())
        .filter(Boolean);
      const now = new Date();
      const ehApto = analise.veredito === 'APTO_PARA_REVISAO';

      let minutaTexto: string | null = null;
      let notaDevolutivaTexto: string | null = null;
      let exigenciasJson: Prisma.InputJsonValue = [];
      let modeloRedacao = 'deterministico';
      let usouLlmNesteItem = false;

      if (ehApto) {
        if (llmRestantes > 0) {
          try {
            const red = await gerarMinutasMultiAto7Ri({
              tenantId: params.tenantId,
              usuarioId: AGENTE_NOTURNO_USER_ID,
              usuarioNome: AGENTE_NOTURNO_USER_NAME,
              dossie: dossieSiplania,
              contraditorioWebri: outcome.contraditorioWebri ?? null,
              preferenciaModelo: 'RAPIDO',
            });
            minutaTexto = montarTextoMinutaConsolidadaAgente(red.atosGerados);
            modeloRedacao = red.modeloPrincipal || 'deterministico-esqueleto';
            if (modeloRedacao.startsWith('gemini:')) {
              usouLlmNesteItem = true;
              chamadasLlm += 1;
              llmRestantes = Math.max(0, llmRestantes - 1);
            }
          } catch {
            minutaTexto = null;
          }
        }
        if (!minutaTexto || !minutaTexto.trim()) {
          minutaTexto = montarEsqueletoMinutaSemLlm({
            numeroProtocolo: protoRef,
            dataBaseProtocolo: dossieSiplania.processo.dataBaseProtocolo,
            naturezaDescricao: dossieSiplania.processo.naturezaDescricao,
            dossie: dossieSiplania,
            contraditorioWebri: outcome.contraditorioWebri ?? null,
          });
          modeloRedacao = 'deterministico-esqueleto';
        }
      } else {
        exigenciasJson = analise.exigenciasSugeridas as unknown as Prisma.InputJsonValue;
        if (llmRestantes > 0) {
          try {
            const redNota = await redigirNotaDevolutiva7Ri({
              tenantId: params.tenantId,
              usuarioId: AGENTE_NOTURNO_USER_ID,
              usuarioNome: AGENTE_NOTURNO_USER_NAME,
              dossie: dossieSiplania,
              contraditorioWebri: outcome.contraditorioWebri ?? null,
              exigencias: analise.exigenciasSugeridas,
              preferenciaModelo: 'RAPIDO',
            });
            notaDevolutivaTexto = redNota.textoNotaDevolutiva;
            modeloRedacao = redNota.modeloLlm || 'DETERMINISTICO_ACERVO_7RI';
            if (modeloRedacao.startsWith('gemini:')) {
              usouLlmNesteItem = true;
              chamadasLlm += 1;
              llmRestantes = Math.max(0, llmRestantes - 1);
            }
          } catch {
            notaDevolutivaTexto = null;
          }
        }
        if (!notaDevolutivaTexto || !notaDevolutivaTexto.trim()) {
          notaDevolutivaTexto = montarNotaDevolutivaDeterministica7Ri({
            numeroProtocolo: protoRef,
            dataProtocolo: dossieSiplania.processo.dataBaseProtocolo,
            matriculas: matriculasLista,
            naturezaTitulo: dossieSiplania.processo.naturezaDescricao,
            dataLimiteValidade: dossieSiplania.processo.dataLimiteValidade,
            exigencias: analise.exigenciasSugeridas,
            precedentes: [],
            modoReexame: false,
          });
          modeloRedacao = 'DETERMINISTICO_SEM_LLM';
        }
      }

      const tipoAnotacao = ehApto ? 'CONFERENCIA' : 'EXIGENCIA';
      const textoAnotacao = ehApto
        ? `Agente Noturno FIORIX (Motor v${PRE_ANALISE_MOTOR_VERSAO}): protocolo classificado como Apto para revisão final. Checklist e minuta(s) de ato(s) salvos automaticamente (${modeloRedacao}). Aguardando conferência visual (Passo 1 e 2) e homologação pelo Escrevente Autorizado (Lei 8.935/94 art. 20).`
        : `Agente Noturno FIORIX (Motor v${PRE_ANALISE_MOTOR_VERSAO}): protocolo preparado com ${analise.exigenciasSugeridas.length} exigência(s) sugerida(s). Checklist e rascunho de Nota Devolutiva salvos automaticamente (${modeloRedacao}). Aguardando conferência visual e decisão pelo Escrevente Autorizado (Lei 8.935/94 art. 20).`;

      await prisma.$transaction(async (tx) => {
        const payloadComum = {
          matriculasJson: matriculasLista,
          naturezaTitulo: dossieSiplania.processo.naturezaDescricao ?? null,
          dataLimiteValidade: parseOptionalDate(dossieSiplania.processo.dataLimiteValidade),
          statusCanonico: 'AGUARDANDO_QUALIFICACAO',
          qualificadorAtualId: null,
          qualificadorAtualNome: null,
          ultimaAtividadeEm: now,
          checklistJson: checklistPreparado as unknown as Prisma.InputJsonValue,
          exigenciasJson,
          contraditorioAoVivoConfirmado: false,
          gateDecisao: null,
          ...(ehApto && minutaTexto
            ? {
                minutaTexto,
                minutaHashSha256: sha256Hex(minutaTexto),
              }
            : {}),
          ...(!ehApto && notaDevolutivaTexto
            ? {
                notaDevolutivaTexto,
                notaDevolutivaHashSha256: sha256Hex(notaDevolutivaTexto),
              }
            : {}),
        };

        const row = freshExisting
          ? await tx.fiorixQualificacaoDossie.update({
              where: { id: freshExisting.id },
              data: payloadComum,
            })
          : await tx.fiorixQualificacaoDossie.create({
              data: {
                tenantId: params.tenantId,
                recepcaoProcessoId: dossieSiplania.processo.id,
                numeroProtocolo: protoRef,
                iniciadoEm: now,
                ...payloadComum,
              },
            });

        await tx.fiorixQualificacaoAnotacao.create({
          data: {
            tenantId: params.tenantId,
            dossieId: row.id,
            usuarioId: AGENTE_NOTURNO_USER_ID,
            usuarioNome: AGENTE_NOTURNO_USER_NAME,
            papelRegistral: 'SISTEMA_IA',
            etapaDocumento: 'Agente Noturno',
            tipoAnotacao,
            texto: textoAnotacao,
            hashEventoSha256: buildEventHash({
              tenantId: params.tenantId,
              dossieId: row.id,
              usuarioId: AGENTE_NOTURNO_USER_ID,
              tipoAnotacao,
              texto: textoAnotacao,
              timestampIso: now.toISOString(),
            }),
          },
        });
      });

      concluidos += 1;
      if (ehApto) {
        aptosComMinuta += 1;
      } else {
        exigenciasComNota += 1;
      }
      itensResultado.push({
        recepcaoProcessoId: dossieSiplania.processo.id,
        numeroProtocolo: protoRef,
        veredito: analise.veredito,
        acao: ehApto ? 'APTO_COM_MINUTA' : 'EXIGENCIA_COM_NOTA',
        modeloRedacao,
        usouLlm: usouLlmNesteItem,
      });
    } catch {
      falhas += 1;
    }

    if (i < candidatos.length - 1 && processados < maxItensPorCiclo) {
      await new Promise((resolve) => setTimeout(resolve, 150));
    }
  }

  const concluidoEmDate = new Date();
  const duracaoMs = Date.now() - startedAt;
  const restantesEstimados = Math.max(0, candidatos.length - concluidos);
  const custoEstimadoUsd = Number(
    (chamadasLlm * CUSTO_ESTIMADO_CHAMADA_FLASH_USD).toFixed(4),
  );

  // Persiste histórico da execução (não bloqueante)
  try {
    await prisma.$executeRaw`
      INSERT INTO fiorix_ia.ia_agente_noturno_runs (
        id, tenant_id, ciclo_noite_brt, modo,
        acionado_por_id, acionado_por_nome,
        iniciado_em, concluido_em, duracao_ms,
        total_fila, pendentes_antes, processados, concluidos,
        aptos_com_minuta, exigencias_com_nota,
        pulados_humano, pulados_finalizados_webri, pulados_ja_preparados,
        chamadas_llm, falhas, restantes_estimados,
        custo_estimado_usd, teto_restante_dia, itens_json
      )
      VALUES (
        ${crypto.randomUUID()},
        ${params.tenantId},
        ${cicloNoiteBrt},
        ${params.modo},
        ${acionadoPorId},
        ${acionadoPorNome},
        ${startedAtDate},
        ${concluidoEmDate},
        ${duracaoMs},
        ${filaItems.length},
        ${candidatos.length},
        ${processados},
        ${concluidos},
        ${aptosComMinuta},
        ${exigenciasComNota},
        ${puladosHumano},
        ${puladosFinalizadosWebri},
        ${puladosJaPreparados},
        ${chamadasLlm},
        ${falhas},
        ${restantesEstimados},
        ${custoEstimadoUsd},
        ${llmRestantes},
        ${JSON.stringify(itensResultado)}::jsonb
      );
    `;
  } catch {
    // Telemetria não bloqueia resultado
  }

  return {
    ok: true,
    skipped: false,
    modo: params.modo,
    cicloNoiteBrt,
    totalFila: filaItems.length,
    pendentesAntes: candidatos.length,
    processados,
    concluidos,
    aptosComMinuta,
    exigenciasComNota,
    puladosHumano,
    puladosFinalizadosWebri,
    puladosJaPreparados,
    chamadasLlm,
    falhas,
    usadosPreRobo,
    restantesEstimados,
    custoEstimadoUsd,
    tetoRestanteDia: llmRestantes,
    duracaoMs,
    itens: itensResultado,
  };
}
