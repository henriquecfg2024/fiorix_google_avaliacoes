import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { recordAuditLog } from '@/lib/audit';
import { requireRole } from '@/lib/auth-helpers';
import { isSameOriginRequest } from '@/lib/documental/origin';
import { avaliarResultadoDrDrill } from '@/lib/operacoes/dr-drill-engine';
import { executarDrDrillContingenciaViaConnector } from '@/lib/qualificacao-registral/connector-bridge';
import {
  consultarMatriculaOcrContingencia,
  obterStatusBackupLv2,
} from '@/lib/qualificacao-registral/lv2-ocr-provider';
import { getRequestIp } from '@/lib/security/requestIp';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const drDrillSchema = z.object({
  numeroProtocoloTeste: z.string().regex(/^\d{1,12}$/).optional().default('652771'),
  numeroMatriculaTeste: z.number().int().positive().max(99_999_999).optional().default(42212),
});

/**
 * Fase F — DR Drill não-disruptivo (100% Read-Only).
 * Valida em paralelo: Fila WebRI, Dossiê Contingência, unpdf no SRVFILES e Backup OCR LV2,
 * sem alterar `siplaniaContingencyMode` da Mesa dos escreventes.
 */
export async function POST(req: NextRequest) {
  if (!isSameOriginRequest(req)) {
    return NextResponse.json(
      { ok: false, error: 'Origem inválida.' },
      { status: 403, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  let user;
  try {
    user = await requireRole('MASTER', 'ADMIN');
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : String(error);
    if (msg.includes('Acesso negado') || msg.includes('Não autorizado') || msg.includes('Sessão')) {
      return NextResponse.json(
        { ok: false, error: 'Não autorizado.' },
        { status: 403, headers: { 'Cache-Control': 'no-store' } },
      );
    }
    return NextResponse.json(
      { ok: false, error: 'Falha de autenticação.' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const tenantId = user.tenantId;
  if (!tenantId) {
    return NextResponse.json(
      { ok: false, error: 'Tenant não identificado.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const rawBody: unknown = await req.json().catch(() => ({}));
  const parsed = drDrillSchema.safeParse(rawBody ?? {});
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: 'Parâmetros inválidos para o DR Drill.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const { numeroProtocoloTeste, numeroMatriculaTeste } = parsed.data;
  const startedAt = Date.now();

  const [connRes, backupReadRes, statusBackup] = await Promise.all([
    executarDrDrillContingenciaViaConnector({
      tenantId,
      userId: user.id,
      numeroProtocoloTeste,
    }).catch((err: unknown) => ({
      ok: false,
      statusHttp: 503,
      connectorId: null,
      data: null,
      error: err instanceof Error ? err.message : 'Falha ao executar DR Drill no Connector.',
    })),
    (async () => {
      const t0 = Date.now();
      try {
        const res = await consultarMatriculaOcrContingencia(tenantId, numeroMatriculaTeste);
        return {
          ok: Boolean(res.record && res.fonte !== 'nenhuma'),
          matriculaTeste: numeroMatriculaTeste,
          fonte: res.fonte,
          paginas: res.record?.qtdPaginas ?? 0,
          chars: res.record?.textoCompleto?.length ?? 0,
          duracaoMs: Date.now() - t0,
          erro: null as string | null,
        };
      } catch (err) {
        return {
          ok: false,
          matriculaTeste: numeroMatriculaTeste,
          fonte: 'nenhuma' as const,
          paginas: 0,
          chars: 0,
          duracaoMs: Date.now() - t0,
          erro: err instanceof Error ? err.message.slice(0, 160) : 'Falha ao ler backup LV2.',
        };
      }
    })(),
    obterStatusBackupLv2(tenantId, { bypassCache: true }),
  ]);

  const relatorio = avaliarResultadoDrDrill({
    connectorResultado: connRes.ok ? connRes.data : null,
    connectorErro: connRes.ok ? null : connRes.error,
    backupLeitura: backupReadRes,
    statusBackup,
    duracaoTotalMs: Date.now() - startedAt,
  });

  await recordAuditLog({
    modulo: 'SISTEMA' as never,
    acao: 'INCLUSAO',
    registroId: 'infraestrutura:srvsiplania_dr',
    registroDescricao: `DR Drill não-disruptivo Fase F: ${relatorio.pilaresAprovados}/${relatorio.totalPilares} pilares aprovados (${relatorio.duracaoTotalMs} ms)`,
    detalhes: {
      evento: 'DR_DRILL_CONTINGENCIA_EXECUTADO',
      aprovado: relatorio.aprovado,
      pilaresAprovados: relatorio.pilaresAprovados,
      totalPilares: relatorio.totalPilares,
      duracaoTotalMs: relatorio.duracaoTotalMs,
      totalBlocos: relatorio.coberturaBackup.totalBlocos,
      situacaoBackup: relatorio.coberturaBackup.situacao,
    },
    userOverride: user,
    ipOrigem: getRequestIp(req),
  }).catch(() => {});

  return NextResponse.json(
    { ok: true, relatorio },
    { status: 200, headers: { 'Cache-Control': 'no-store' } },
  );
}
