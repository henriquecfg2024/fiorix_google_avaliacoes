import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getTenantConnectorSettings } from '@/lib/connector/ha-manager';
import {
  buscarFilaQualificacaoViaConnector,
  type QualificacaoWebriTarefaWorkflowDTO,
  type QualificacaoWebriWorkflowResumoFilaDTO,
} from '@/lib/qualificacao-registral/connector-bridge';
import { serializeDossieResumoFila } from '@/lib/qualificacao-registral/dossie-server';
import {
  deveOcultarNaFilaPadraoAberta,
  type DossieFiorixResumoFilaDTO,
} from '@/lib/qualificacao-registral/dossie-workspace';
import {
  enriquecerPrazoFilaItem,
  normalizarDataIsoSomenteDia,
  normalizarNaturezaTitulo,
  resolverNaturezaTituloFila,
} from '@/lib/qualificacao-registral/fila-sort';
import { salvarSnapshotFilaAbertaConferencia } from '@/lib/qualificacao-registral/fila-snapshot-server';
import {
  QualificacaoAccessError,
  requireQualificacaoAccess,
} from '@/lib/qualificacao-registral/permissions';
import type { PreQualificacaoFilaResumoDTO } from '@/lib/qualificacao-registral/pre-analise-engine';
import { listarPreQualificacoesFila } from '@/lib/qualificacao-registral/pre-analise-server';
import { listarNormasRadarQualificacao } from '@/lib/qualificacao-registral/radar-bridge';
import {
  classificarWorkflowTarefasWebri,
  mesclarResumoWebriNaFila,
} from '@/lib/qualificacao-registral/webri-contraditorio-normalizer';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  try {
    const ctx = await requireQualificacaoAccess();
    const url = new URL(req.url);
    const limitRaw = Number(url.searchParams.get('limit') || 30);
    const cursorRaw = url.searchParams.get('cursorId');
    const apenasAbertos = url.searchParams.get('apenasAbertos') === '1' || url.searchParams.get('apenasAbertos') === 'true';
    const roboStatus = url.searchParams.get('roboStatus')?.trim() || null;
    const searchProtocolo = url.searchParams.get('searchProtocolo')?.trim() || null;

    const haSettings = await getTenantConnectorSettings(ctx.tenantId).catch(() => null);
    const siplaniaMode: 'AUTO' | 'WEBRI_ONLY' =
      haSettings?.siplaniaContingencyMode === 'WEBRI_ONLY' ? 'WEBRI_ONLY' : 'AUTO';

    const [filaRes, normas] = await Promise.all([
      buscarFilaQualificacaoViaConnector({
        tenantId: ctx.tenantId,
        userId: ctx.user.id,
        limit: Number.isFinite(limitRaw) ? Math.min(100, Math.max(1, Math.trunc(limitRaw))) : 30,
        cursorId: cursorRaw && Number.isFinite(Number(cursorRaw)) ? Math.trunc(Number(cursorRaw)) : null,
        apenasAbertos,
        roboStatus,
        searchProtocolo,
        siplaniaMode,
      }),
      listarNormasRadarQualificacao(),
    ]);

    let filaItems = filaRes.data?.items ?? [];
    const dossiesPorProcesso: Record<number, DossieFiorixResumoFilaDTO> = {};
    const resumoDossiesTenant: Record<string, number> = {};
    const webriWorkflowPorProtocolo: Record<string, QualificacaoWebriWorkflowResumoFilaDTO> = {};
    let preQualificacoesPorProcesso: Record<number, PreQualificacaoFilaResumoDTO> = {};

    try {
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
      const [rows, grouped, preQualMap, tarefaRows, metasPrevisaoRows, biPrevisaoRows] =
        await Promise.all([
          ids.length > 0 || protoStrs.length > 0
            ? prisma.fiorixQualificacaoDossie.findMany({
                where: {
                  tenantId: ctx.tenantId,
                  OR: [
                    ...(ids.length > 0 ? [{ recepcaoProcessoId: { in: ids } }] : []),
                    ...(protoStrs.length > 0 ? [{ numeroProtocolo: { in: protoStrs } }] : []),
                  ],
                },
              })
            : Promise.resolve([]),
          prisma.fiorixQualificacaoDossie.groupBy({
            by: ['statusCanonico'],
            where: { tenantId: ctx.tenantId },
            _count: { _all: true },
          }),
          listarPreQualificacoesFila({
            tenantId: ctx.tenantId,
            recepcaoProcessoIds: ids,
          }),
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
                    dt_previsao: Date | string | null;
                    natureza: string | null;
                  }>
                >(
                  `SELECT protocolo, id_tarefa, tarefa, situacao_tarefa, responsavel, data_abertura, data_finalizacao, dt_previsao, natureza
                   FROM public.fiorix_tarefas_dados
                   WHERE tenant_id = $1 AND protocolo = ANY($2::int[])
                   ORDER BY protocolo ASC, id_tarefa ASC`,
                  ctx.tenantId,
                  protoInts,
                )
                .catch(() => [])
            : Promise.resolve([]),
          protoInts.length > 0
            ? prisma
                .$queryRawUnsafe<
                  Array<{
                    protocolo: number;
                    dt_previsao: Date | string | null;
                    natureza: string | null;
                  }>
                >(
                  `SELECT protocolo, dt_previsao, natureza
                   FROM public.fiorix_metas_dados
                   WHERE tenant_id = $1 AND protocolo = ANY($2::int[]) AND (dt_previsao IS NOT NULL OR natureza IS NOT NULL)`,
                  ctx.tenantId,
                  protoInts,
                )
                .catch(() => [])
            : Promise.resolve([]),
          protoStrs.length > 0
            ? prisma
                .$queryRawUnsafe<
                  Array<{
                    protocolo: string;
                    dt_previsao: Date | string | null;
                    natureza: string | null;
                  }>
                >(
                  `SELECT "Protocolo" AS protocolo, "DtPrevisaoEntrega" AS dt_previsao, "Natureza" AS natureza
                   FROM public.fiorix_bi_data
                   WHERE tenant_id = $1 AND "Protocolo" = ANY($2::text[]) AND ("DtPrevisaoEntrega" IS NOT NULL OR "Natureza" IS NOT NULL)
                   ORDER BY "DtAndamento" DESC NULLS LAST`,
                  ctx.tenantId,
                  protoStrs,
                )
                .catch(() => [])
            : Promise.resolve([]),
        ]);
      const dossieDataLimitePorProcesso = new Map<number, Date | string | null>();
      const rowByProto = new Map<string, (typeof rows)[number]>();
      for (const row of rows) {
        dossiesPorProcesso[row.recepcaoProcessoId] = serializeDossieResumoFila(row);
        if (row.dataLimiteValidade) {
          dossieDataLimitePorProcesso.set(row.recepcaoProcessoId, row.dataLimiteValidade);
        }
        if (row.numeroProtocolo) {
          rowByProto.set(String(row.numeroProtocolo).replace(/\D+/g, ''), row);
        }
      }
      // Reconcilia dossiês na fila mesmo quando o ID for sintético (Modo Contingência)
      for (const item of filaItems) {
        if (dossiesPorProcesso[item.id]) continue;
        const pKey = String(item.numeroProtocoloExterno || item.protocoloLocal || '').replace(/\D+/g, '');
        const matched = pKey ? rowByProto.get(pKey) : undefined;
        if (matched) {
          dossiesPorProcesso[item.id] = serializeDossieResumoFila(matched);
          if (matched.dataLimiteValidade) {
            dossieDataLimitePorProcesso.set(item.id, matched.dataLimiteValidade);
          }
        }
      }
      for (const g of grouped) {
        resumoDossiesTenant[g.statusCanonico] = g._count._all;
      }
      preQualificacoesPorProcesso = preQualMap;

      const tarefasPorProto = new Map<string, QualificacaoWebriTarefaWorkflowDTO[]>();
      const earliestAberturaByProto = new Map<string, string>();
      const dtPrevisaoByProto = new Map<string, string>();
      const naturezaWebriByProto = new Map<string, string>();
      for (const tr of tarefaRows) {
        const pKeyPrevisao = String(tr.protocolo);
        const prevTarefaIso = normalizarDataIsoSomenteDia(tr.dt_previsao);
        if (prevTarefaIso) {
          dtPrevisaoByProto.set(pKeyPrevisao, prevTarefaIso);
        }
        if (!naturezaWebriByProto.has(pKeyPrevisao)) {
          const natTarefa = normalizarNaturezaTitulo(tr.natureza);
          if (natTarefa) {
            naturezaWebriByProto.set(pKeyPrevisao, natTarefa);
          }
        }
        const aberturaIso =
          tr.data_abertura instanceof Date
            ? tr.data_abertura.toISOString()
            : tr.data_abertura
              ? String(tr.data_abertura)
              : null;
        if (aberturaIso && !Number.isNaN(Date.parse(aberturaIso))) {
          const pKey = String(tr.protocolo);
          const atual = earliestAberturaByProto.get(pKey);
          if (!atual || Date.parse(aberturaIso) < Date.parse(atual)) {
            earliestAberturaByProto.set(pKey, aberturaIso);
          }
        }
        if (!tr.tarefa) continue;
        const key = String(tr.protocolo);
        const list = tarefasPorProto.get(key) ?? [];
        list.push({
          idTarefa: Number(tr.id_tarefa),
          tarefa: String(tr.tarefa).trim(),
          situacao: String(tr.situacao_tarefa || 'AGUARDANDO').trim(),
          responsavel: tr.responsavel ? String(tr.responsavel).trim() : null,
          dataAbertura: aberturaIso,
          dataFinalizacao:
            tr.data_finalizacao instanceof Date
              ? tr.data_finalizacao.toISOString()
              : tr.data_finalizacao
                ? String(tr.data_finalizacao)
                : null,
        });
        tarefasPorProto.set(key, list);
      }
      for (const mr of metasPrevisaoRows) {
        const pKey = String(mr.protocolo).replace(/\D+/g, '');
        if (!pKey) continue;
        if (!dtPrevisaoByProto.has(pKey)) {
          const prevMetaIso = normalizarDataIsoSomenteDia(mr.dt_previsao);
          if (prevMetaIso) {
            dtPrevisaoByProto.set(pKey, prevMetaIso);
          }
        }
        if (!naturezaWebriByProto.has(pKey)) {
          const natMeta = normalizarNaturezaTitulo(mr.natureza);
          if (natMeta) {
            naturezaWebriByProto.set(pKey, natMeta);
          }
        }
      }
      for (const br of biPrevisaoRows) {
        const pKey = String(br.protocolo || '').replace(/\D+/g, '');
        if (!pKey) continue;
        if (!dtPrevisaoByProto.has(pKey)) {
          const prevBiIso = normalizarDataIsoSomenteDia(br.dt_previsao);
          if (prevBiIso) {
            dtPrevisaoByProto.set(pKey, prevBiIso);
          }
        }
        if (!naturezaWebriByProto.has(pKey)) {
          const natBi = normalizarNaturezaTitulo(br.natureza);
          if (natBi) {
            naturezaWebriByProto.set(pKey, natBi);
          }
        }
      }
      const tarefasResumoPorProto = new Map<string, QualificacaoWebriWorkflowResumoFilaDTO>();
      for (const [protoKey, list] of tarefasPorProto.entries()) {
        const resumo = classificarWorkflowTarefasWebri(list);
        if (resumo) {
          tarefasResumoPorProto.set(protoKey, resumo);
        }
      }

      for (const item of filaItems) {
        const key = String(item.numeroProtocoloExterno || item.protocoloLocal || '').replace(
          /\D+/g,
          '',
        );
        if (!key) continue;
        const merged = mesclarResumoWebriNaFila(
          item.webriResumo ?? null,
          tarefasResumoPorProto.get(key) ?? null,
        );
        if (merged) {
          webriWorkflowPorProtocolo[key] = merged;
        }
      }
      for (const [protoKey, resumo] of tarefasResumoPorProto.entries()) {
        if (!webriWorkflowPorProtocolo[protoKey]) {
          webriWorkflowPorProtocolo[protoKey] = { ...resumo, origem: 'BI_TAREFAS' };
        }
      }

      filaItems = filaItems.map((item) => {
        const protoKey = String(item.numeroProtocoloExterno || item.protocoloLocal || '').replace(
          /\D+/g,
          '',
        );
        const expReentrada = normalizarDataIsoSomenteDia(
          item.webriResumo?.dtExpiraReentrada ?? null,
        );
        const expPrn = normalizarDataIsoSomenteDia(item.webriResumo?.dtExpiraPrn ?? null);
        const webriDtExpiraMax =
          expReentrada && expPrn
            ? expReentrada > expPrn
              ? expReentrada
              : expPrn
            : expReentrada ?? expPrn ?? null;
        const enriquecido = enriquecerPrazoFilaItem(item, {
          webriDtPrevisao:
            item.webriResumo?.dtPrevisaoEntrega ??
            (protoKey ? dtPrevisaoByProto.get(protoKey) ?? null : null),
          webriDtExpira: webriDtExpiraMax,
          dossieDataLimite: dossieDataLimitePorProcesso.get(item.id) ?? null,
          tarefaDataAberturaMaisAntiga: protoKey ? earliestAberturaByProto.get(protoKey) ?? null : null,
        });
        return {
          ...enriquecido,
          naturezaDescricao: resolverNaturezaTituloFila(
            enriquecido.naturezaDescricao,
            protoKey ? naturezaWebriByProto.get(protoKey) ?? null : null,
          ),
        };
      });

      if (apenasAbertos && !searchProtocolo) {
        filaItems = filaItems.filter((item) => {
          const protoKey = String(item.numeroProtocoloExterno || item.protocoloLocal || '').replace(
            /\D+/g,
            '',
          );
          const wf = protoKey ? webriWorkflowPorProtocolo[protoKey] : undefined;
          return !deveOcultarNaFilaPadraoAberta({
            statusCanonico: dossiesPorProcesso[item.id]?.statusCanonico,
            webriFaseCodigo: wf?.faseCodigo,
            webriSituacao: item.webriResumo?.situacao,
            webriDataUltimaReentrada: item.webriResumo?.dataUltimaReentrada ?? null,
            dossieUltimaAtividadeEm: dossiesPorProcesso[item.id]?.ultimaAtividadeEm ?? null,
          });
        });

        if (filaRes.ok && !cursorRaw && !roboStatus) {
          await salvarSnapshotFilaAbertaConferencia({
            tenantId: ctx.tenantId,
            items: filaItems,
          }).catch(() => undefined);
        }
      }
    } catch {
      // Fallback resiliente caso a migration ainda não esteja aplicada no ambiente
    }

    return NextResponse.json(
      {
        ok: filaRes.ok,
        connectorOnline: filaRes.ok,
        connectorId: filaRes.connectorId,
        modoContingencia: Boolean(filaRes.data?.modoContingencia),
        origemFila: filaRes.data?.origemFila ?? 'SIPLANIA',
        motivoContingencia: filaRes.data?.motivoContingencia ?? null,
        siplaniaContingencyMode: siplaniaMode,
        fila: filaItems,
        dossiesPorProcesso,
        resumoDossiesTenant,
        preQualificacoesPorProcesso,
        webriWorkflowPorProtocolo,
        coletadoEm: filaRes.data?.coletadoEm ?? null,
        normas,
        acesso: {
          usuarioId: ctx.user.id,
          papelSistema: ctx.papelSistema,
          papelRegistral: ctx.papelRegistral,
          canHomologarGate: ctx.canHomologarGate,
        },
        aviso: filaRes.error,
      },
      { status: 200 },
    );
  } catch (err) {
    if (err instanceof QualificacaoAccessError) {
      return NextResponse.json({ ok: false, error: err.message }, { status: err.status });
    }
    return NextResponse.json(
      { ok: false, error: 'Erro interno ao consultar a fila de Qualificação Registral.' },
      { status: 500 },
    );
  }
}
