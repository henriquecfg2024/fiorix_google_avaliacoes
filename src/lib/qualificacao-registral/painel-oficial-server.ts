import { prisma } from '@/lib/prisma';
import {
  calcularPainelAssertividade,
  type AssertividadeEntradaComparacao,
} from '@/lib/qualificacao-registral/assertividade-engine';
import { carregarResumoAssertividadeRedacaoWebri } from '@/lib/qualificacao-registral/atos-webri-padrao-ouro-server';
import {
  FATORES_EXIGENCIA_META,
  normalizarChecklist,
  normalizarExigencias,
  type FatorExigenciaNota,
  type StatusCanonicoQualificacao,
} from '@/lib/qualificacao-registral/dossie-workspace';
import type { PreAnaliseVeredito } from '@/lib/qualificacao-registral/pre-analise-engine';
import {
  agregarDevolucoesPorFator,
  agregarProdutividadeQualificadores,
  calcularInicioPeriodo,
  classificarUrgenciaPrazo,
  criarMapaStatusVazio,
  matchesStatusFiltroPainel,
  normalizarPeriodoPainel,
  ordenarFilaGatePrioritaria,
  type PainelOficialDossieItemDTO,
  type PainelOficialModeloTopDTO,
  type PainelOficialPayloadDTO,
  type PainelOficialPeriodo,
} from '@/lib/qualificacao-registral/painel-oficial-engine';

const FATORES_VALIDOS = new Set<string>(Object.keys(FATORES_EXIGENCIA_META));

function isTabelaAusente(err: unknown): boolean {
  const code = (err as { code?: string })?.code;
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return (
    code === 'P2021' ||
    code === 'P2022' ||
    msg.includes('42P01') ||
    msg.includes('does not exist')
  );
}

async function contarConsultasBaseIa(
  tenantId: string,
  inicioPeriodo: Date | null,
): Promise<{ total: number; aviso: string | null }> {
  try {
    const rows = inicioPeriodo
      ? await prisma.$queryRaw<Array<{ total: bigint | number }>>`
          SELECT COUNT(*)::bigint AS total
          FROM fiorix_ia.ia_consulta_auditoria
          WHERE tenant_id = ${tenantId}
            AND criado_em >= ${inicioPeriodo}
        `
      : await prisma.$queryRaw<Array<{ total: bigint | number }>>`
          SELECT COUNT(*)::bigint AS total
          FROM fiorix_ia.ia_consulta_auditoria
          WHERE tenant_id = ${tenantId}
        `;
    const raw = rows[0]?.total ?? 0;
    return { total: Number(raw) || 0, aviso: null };
  } catch (err) {
    if (isTabelaAusente(err)) {
      return {
        total: 0,
        aviso: 'Auditoria da base fiorix_ia ainda não inicializada neste ambiente.',
      };
    }
    return {
      total: 0,
      aviso: 'Não foi possível consultar a contagem de auditoria da base fiorix_ia.',
    };
  }
}

export async function carregarPainelOficial(params: {
  tenantId: string;
  periodo?: PainelOficialPeriodo | string | null;
  statusFiltro?: string | null;
  qualificadorFiltro?: string | null;
  busca?: string | null;
}): Promise<PainelOficialPayloadDTO> {
  const now = new Date();
  const periodo = normalizarPeriodoPainel(params.periodo);
  const inicioPeriodo = calcularInicioPeriodo(periodo, now);
  const avisosDegradacao: string[] = [];

  let tenantNome = '7º RI São Paulo';
  try {
    const tenant = await prisma.tenant.findUnique({
      where: { id: params.tenantId },
      select: { name: true },
    });
    if (tenant?.name) tenantNome = tenant.name;
  } catch {
    // Mantém rótulo padrão resiliente
  }

  let dossieRows: Array<{
    id: string;
    recepcaoProcessoId: number;
    numeroProtocolo: string;
    matriculasJson: unknown;
    naturezaTitulo: string | null;
    dataLimiteValidade: Date | null;
    statusCanonico: string;
    qualificadorAtualNome: string | null;
    iniciadoEm: Date;
    ultimaAtividadeEm: Date;
    checklistJson: unknown;
    exigenciasJson: unknown;
    notaDevolutivaHashSha256: string | null;
    minutaHashSha256: string | null;
    contraditorioAoVivoConfirmado: boolean;
    contraditorioConfirmadoPorNome: string | null;
    contraditorioConfirmadoEm: Date | null;
    gateDecisao: string | null;
    gateUsuarioNome: string | null;
    gatePapelRegistral: string | null;
    gateHashMinutaAprovada: string | null;
    gateJustificativa: string | null;
    gateDecididoEm: Date | null;
    _count: { anotacoes: number; exportacoes: number };
    exportacoes: Array<{ hashSha256: string; nomeArquivo: string; createdAt: Date }>;
  }> = [];

  let anotacoesGroup: Array<{ usuarioNome: string; _count: { _all: number } }> = [];
  let modelosRows: Array<{
    id: string;
    codigo: string;
    fator: string;
    titulo: string;
    vezesUsada: number;
    statusCuradoria: string;
  }> = [];

  const [dossiesRes, anotacoesRes, modelosRes, iaRes, assertividadeRedacaoWebri] = await Promise.all([
    prisma.fiorixQualificacaoDossie
      .findMany({
        where: {
          tenantId: params.tenantId,
          ...(inicioPeriodo ? { ultimaAtividadeEm: { gte: inicioPeriodo } } : {}),
        },
        include: {
          _count: { select: { anotacoes: true, exportacoes: true } },
          exportacoes: {
            orderBy: { createdAt: 'desc' },
            take: 1,
            select: { hashSha256: true, nomeArquivo: true, createdAt: true },
          },
        },
        orderBy: { ultimaAtividadeEm: 'desc' },
        take: 500,
      })
      .catch((err: unknown) => {
        if (isTabelaAusente(err)) {
          avisosDegradacao.push(
            'Tabela fiorix_qualificacao_dossies ainda não aplicada neste ambiente.',
          );
          return [];
        }
        throw err;
      }),
    prisma.fiorixQualificacaoAnotacao
      .groupBy({
        by: ['usuarioNome'],
        where: {
          tenantId: params.tenantId,
          ...(inicioPeriodo ? { createdAt: { gte: inicioPeriodo } } : {}),
        },
        _count: { _all: true },
      })
      .catch((err: unknown) => {
        if (isTabelaAusente(err)) return [];
        throw err;
      }),
    prisma.fiorixQualificacaoModeloNota
      .findMany({
        where: {
          tenantId: params.tenantId,
          ativo: true,
        },
        orderBy: [{ vezesUsada: 'desc' }, { codigo: 'asc' }],
        take: 8,
        select: {
          id: true,
          codigo: true,
          fator: true,
          titulo: true,
          vezesUsada: true,
          statusCuradoria: true,
        },
      })
      .catch((err: unknown) => {
        if (isTabelaAusente(err)) {
          avisosDegradacao.push(
            'Biblioteca fiorix_qualificacao_modelos_nota ainda não aplicada neste ambiente.',
          );
          return [];
        }
        throw err;
      }),
    contarConsultasBaseIa(params.tenantId, inicioPeriodo),
    carregarResumoAssertividadeRedacaoWebri(params.tenantId).catch(() => null),
  ]);

  dossieRows = dossiesRes;
  anotacoesGroup = anotacoesRes as Array<{ usuarioNome: string; _count: { _all: number } }>;
  modelosRows = modelosRes;
  if (iaRes.aviso) avisosDegradacao.push(iaRes.aviso);

  const porStatus = criarMapaStatusVazio();
  const todasExigenciasFatores: FatorExigenciaNota[] = [];
  const qualificadoresSet = new Set<string>();

  let totalEventosWorm = 0;
  let totalExportacoesDocx = 0;
  let prazosCriticos = 0;

  const todosDossies: PainelOficialDossieItemDTO[] = dossieRows.map((row) => {
    const statusCanonico = (
      row.statusCanonico in porStatus ? row.statusCanonico : 'EM_QUALIFICACAO'
    ) as StatusCanonicoQualificacao;
    porStatus[statusCanonico] += 1;

    const matriculas = Array.isArray(row.matriculasJson)
      ? row.matriculasJson.map((m) => String(m)).filter(Boolean)
      : [];

    const checklist = normalizarChecklist(row.checklistJson);
    const checklistOk = checklist.filter((i) => i.status === 'OK').length;
    const checklistImpeditivos = checklist.filter((i) => i.status === 'IMPEDITIVO').length;

    const exigencias = normalizarExigencias(row.exigenciasJson);
    const fatoresSet = new Set<FatorExigenciaNota>();
    for (const ex of exigencias) {
      todasExigenciasFatores.push(ex.fator);
      fatoresSet.add(ex.fator);
    }
    const fatoresExigencia = Array.from(fatoresSet).sort(
      (a, b) => FATORES_EXIGENCIA_META[a].order - FATORES_EXIGENCIA_META[b].order,
    );

    const dataLimiteIso = row.dataLimiteValidade
      ? row.dataLimiteValidade.toISOString()
      : null;
    const urgencia = classificarUrgenciaPrazo(dataLimiteIso, now);

    const isEncerrado =
      statusCanonico === 'HOMOLOGADO_PARA_WEBRI' ||
      statusCanonico === 'CONCLUIDO_WEBRI';
    if (!isEncerrado && (urgencia.nivel === 'VENCIDO' || urgencia.nivel === 'URGENTE_3D')) {
      prazosCriticos += 1;
    }

    if (row.qualificadorAtualNome && row.qualificadorAtualNome.trim()) {
      qualificadoresSet.add(row.qualificadorAtualNome.trim());
    }

    const qtdEventosWorm = row._count.anotacoes;
    const qtdExportacoesDocx = row._count.exportacoes;
    totalEventosWorm += qtdEventosWorm;
    totalExportacoesDocx += qtdExportacoesDocx;

    const ultimaExp = row.exportacoes[0] ?? null;

    return {
      id: row.id,
      recepcaoProcessoId: row.recepcaoProcessoId,
      numeroProtocolo: row.numeroProtocolo,
      matriculas,
      naturezaTitulo: row.naturezaTitulo ?? null,
      dataLimiteValidade: dataLimiteIso,
      urgencia,
      statusCanonico,
      qualificadorAtualNome: row.qualificadorAtualNome ?? null,
      iniciadoEm: row.iniciadoEm.toISOString(),
      ultimaAtividadeEm: row.ultimaAtividadeEm.toISOString(),
      contraditorioAoVivoConfirmado: row.contraditorioAoVivoConfirmado,
      contraditorioConfirmadoPorNome: row.contraditorioConfirmadoPorNome ?? null,
      contraditorioConfirmadoEm: row.contraditorioConfirmadoEm
        ? row.contraditorioConfirmadoEm.toISOString()
        : null,
      gateDecisao: row.gateDecisao ?? null,
      gateUsuarioNome: row.gateUsuarioNome ?? null,
      gatePapelRegistral: row.gatePapelRegistral ?? null,
      gateHashMinutaAprovada: row.gateHashMinutaAprovada ?? null,
      gateJustificativa: row.gateJustificativa ?? null,
      gateDecididoEm: row.gateDecididoEm ? row.gateDecididoEm.toISOString() : null,
      minutaHashSha256: row.minutaHashSha256 ?? null,
      notaDevolutivaHashSha256: row.notaDevolutivaHashSha256 ?? null,
      qtdExigencias: exigencias.length,
      fatoresExigencia,
      checklistOk,
      checklistTotal: checklist.length,
      checklistImpeditivos,
      qtdEventosWorm,
      qtdExportacoesDocx,
      ultimaExportacaoHash: ultimaExp?.hashSha256 ?? null,
      ultimaExportacaoNome: ultimaExp?.nomeArquivo ?? null,
      ultimaExportacaoEm: ultimaExp?.createdAt ? ultimaExp.createdAt.toISOString() : null,
    };
  });

  const anotacoesPorUsuario = new Map<string, number>();
  for (const grp of anotacoesGroup) {
    const nome = (grp.usuarioNome || '').trim() || 'Não atribuído';
    anotacoesPorUsuario.set(nome, (anotacoesPorUsuario.get(nome) ?? 0) + (grp._count._all || 0));
  }

  const homologados =
    porStatus.HOMOLOGADO_PARA_WEBRI + porStatus.CONCLUIDO_WEBRI;
  const devolvidosNota = porStatus.DEVOLVIDO_NOTA;
  const decisoesFinais = homologados + devolvidosNota;

  const statusFiltro = String(params.statusFiltro || '').trim().toUpperCase();
  const qualificadorFiltro = String(params.qualificadorFiltro || '').trim().toLowerCase();
  const busca = String(params.busca || '').trim().toLowerCase();

  const filtrados = todosDossies.filter((item) => {
    if (!matchesStatusFiltroPainel(item.statusCanonico, statusFiltro)) {
      return false;
    }
    if (qualificadorFiltro && qualificadorFiltro !== 'todos') {
      const qNome = (item.qualificadorAtualNome || 'não atribuído').toLowerCase();
      if (qNome !== qualificadorFiltro) return false;
    }
    if (busca) {
      const hay = [
        item.numeroProtocolo,
        String(item.recepcaoProcessoId),
        item.matriculas.join(' '),
        item.naturezaTitulo ?? '',
        item.qualificadorAtualNome ?? '',
      ]
        .join(' ')
        .toLowerCase();
      if (!hay.includes(busca)) return false;
    }
    return true;
  });

  const topModelosNota: PainelOficialModeloTopDTO[] = modelosRows.map((m) => ({
    id: m.id,
    codigo: m.codigo,
    fator: (FATORES_VALIDOS.has(m.fator) ? m.fator : 'FORMALIDADE') as FatorExigenciaNota,
    titulo: m.titulo,
    vezesUsada: m.vezesUsada,
    statusCuradoria: m.statusCuradoria,
  }));

  // Fase 4: Cruza decisões finais reais com pré-qualificações salvas em fiorix_ia
  const finalizadosRows = dossieRows.filter(
    (r) =>
      r.statusCanonico === 'HOMOLOGADO_PARA_WEBRI' ||
      r.statusCanonico === 'CONCLUIDO_WEBRI' ||
      r.statusCanonico === 'DEVOLVIDO_NOTA',
  );
  const comparacoes: AssertividadeEntradaComparacao[] = [];

  if (finalizadosRows.length > 0) {
    const finIds = finalizadosRows
      .map((r) => r.recepcaoProcessoId)
      .filter((n) => Number.isInteger(n) && n > 0);
    if (finIds.length > 0) {
      const preRows = await prisma
        .$queryRaw<
          Array<{
            recepcao_processo_id: number;
            veredito: string;
            veredito_label: string;
            cobertura_pct: number;
            modelos_7ri_json: unknown;
            resultado_json: unknown;
          }>
        >`
          SELECT
            recepcao_processo_id, veredito, veredito_label,
            cobertura_pct, modelos_7ri_json, resultado_json
          FROM fiorix_ia.ia_pre_qualificacao_fila
          WHERE tenant_id = ${params.tenantId}
            AND recepcao_processo_id = ANY(${finIds}::int[]);
        `
        .catch(() => []);

      const preMap = new Map(
        preRows.map((p) => [Number(p.recepcao_processo_id), p]),
      );

      for (const row of finalizadosRows) {
        const pre = preMap.get(row.recepcaoProcessoId);
        if (!pre) continue;

        const fatoresIaSet = new Set<FatorExigenciaNota>();
        const resObj =
          pre.resultado_json && typeof pre.resultado_json === 'object'
            ? (pre.resultado_json as Record<string, unknown>)
            : null;
        if (resObj && Array.isArray(resObj.divergencias)) {
          for (const d of resObj.divergencias) {
            if (d && typeof d === 'object') {
              const f = String((d as Record<string, unknown>).fator || '');
              if (FATORES_VALIDOS.has(f)) {
                fatoresIaSet.add(f as FatorExigenciaNota);
              }
            }
          }
        }
        if (resObj && Array.isArray(resObj.exigenciasSugeridas)) {
          for (const ex of resObj.exigenciasSugeridas) {
            if (ex && typeof ex === 'object') {
              const f = String((ex as Record<string, unknown>).fator || '');
              if (FATORES_VALIDOS.has(f)) {
                fatoresIaSet.add(f as FatorExigenciaNota);
              }
            }
          }
        }

        const exigenciasFinais = normalizarExigencias(row.exigenciasJson).map((e) => ({
          fator: e.fator,
          titulo: e.titulo,
        }));
        const modelos7RiIa = Array.isArray(pre.modelos_7ri_json)
          ? pre.modelos_7ri_json.map((m) => String(m)).filter(Boolean)
          : [];

        comparacoes.push({
          recepcaoProcessoId: row.recepcaoProcessoId,
          numeroProtocolo: row.numeroProtocolo,
          naturezaTitulo: row.naturezaTitulo ?? null,
          statusFinal: row.statusCanonico as StatusCanonicoQualificacao,
          qualificadorNome: row.qualificadorAtualNome ?? null,
          decididoEm: (row.gateDecididoEm ?? row.ultimaAtividadeEm).toISOString(),
          exigenciasFinais,
          vereditoIa: pre.veredito as PreAnaliseVeredito,
          vereditoIaLabel: String(pre.veredito_label || pre.veredito),
          coberturaPct: Number(pre.cobertura_pct) || 0,
          fatoresIa: Array.from(fatoresIaSet),
          modelos7RiIa,
        });
      }
    }
  }

  const assertividade = calcularPainelAssertividade({
    comparacoes,
    totalFinalizadosNoPeriodo: finalizadosRows.length,
  });

  return {
    periodo,
    geradoEm: now.toISOString(),
    tenantNome,
    kpis: {
      totalDossies: todosDossies.length,
      emAnaliseOuPendente:
        porStatus.EM_QUALIFICACAO + porStatus.PENDENTE_CONFERENCIA_VISUAL,
      aguardandoGate: porStatus.BLOQUEADO_AGUARDANDO_QUALIFICADOR,
      homologados,
      devolvidosNota,
      prazosCriticos,
      totalEventosWorm,
      totalExportacoesDocx,
      consultasBaseIaPeriodo: iaRes.total,
      taxaHomologacaoPct:
        decisoesFinais > 0 ? Math.round((homologados / decisoesFinais) * 100) : 0,
    },
    porStatus,
    devolucoesPorFator: agregarDevolucoesPorFator(todasExigenciasFatores),
    produtividade: agregarProdutividadeQualificadores(todosDossies, anotacoesPorUsuario),
    topModelosNota,
    filaPrioritaria: ordenarFilaGatePrioritaria(filtrados),
    qualificadoresDisponiveis: Array.from(qualificadoresSet).sort((a, b) =>
      a.localeCompare(b, 'pt-BR'),
    ),
    avisosDegradacao,
    assertividade,
    assertividadeRedacaoWebri,
  };
}
