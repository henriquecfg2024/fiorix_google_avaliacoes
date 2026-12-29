import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { isSameOriginRequest } from '@/lib/documental/origin';
import type {
  QualificacaoContraditorioWebriDTO,
  QualificacaoDossieDTO,
} from '@/lib/qualificacao-registral/connector-bridge';
import { sanitizeNomeUsuario } from '@/lib/qualificacao-registral/dossie-server';
import {
  QualificacaoAccessError,
  requireQualificacaoAccess,
} from '@/lib/qualificacao-registral/permissions';
import { resumirPreAnaliseParaFila } from '@/lib/qualificacao-registral/pre-analise-engine';
import {
  carregarPreQualificacaoSalva,
  executarPreAnaliseAssistida,
  executarPreQualificacaoPorProtocolo,
} from '@/lib/qualificacao-registral/pre-analise-server';
import { precisaExtracaoPreRobo } from '@/lib/qualificacao-registral/pre-robo-extrator-engine';
import { enriquecerDossiePreRoboInstantaneo } from '@/lib/qualificacao-registral/pre-robo-extrator-server';

export const dynamic = 'force-dynamic';

const porProtocoloSchema = z.object({
  mode: z.literal('por_protocolo'),
  recepcaoProcessoId: z.number().int().positive(),
  incluirWebri: z.boolean().optional().default(true),
  usarLlm: z.boolean().optional().default(false),
  permitirPreRobo: z.boolean().optional().default(true),
  forcarExecucaoManual: z.boolean().optional().default(false),
});

const preAnaliseSchema = z.object({
  dossie: z
    .object({
      processo: z
        .object({
          id: z.number().int().positive(),
        })
        .passthrough(),
      documentos: z.array(z.unknown()).optional(),
      matriculas: z.array(z.unknown()).optional(),
      contraditorios: z.array(z.unknown()).optional(),
      exameMaisRecente: z.unknown().nullable().optional(),
      pendencias: z.array(z.unknown()).optional(),
      atos: z.array(z.unknown()).optional(),
      vvrResultados: z.array(z.unknown()).optional(),
      avisosDegradacao: z.array(z.string()).optional(),
    })
    .passthrough(),
  contraditorioWebri: z.record(z.string(), z.unknown()).nullable().optional(),
});

export async function GET(req: NextRequest) {
  let ctx;
  try {
    ctx = await requireQualificacaoAccess('/qualificacao-registral');
  } catch (err) {
    if (err instanceof QualificacaoAccessError) {
      return NextResponse.json(
        { ok: false, error: err.message },
        { status: err.status, headers: { 'Cache-Control': 'no-store' } },
      );
    }
    return NextResponse.json(
      { ok: false, error: 'Erro de autenticação ao consultar pré-qualificação salva.' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const rawId = Number(new URL(req.url).searchParams.get('recepcaoProcessoId'));
  if (!Number.isInteger(rawId) || rawId <= 0) {
    return NextResponse.json(
      { ok: false, error: 'Parâmetro recepcaoProcessoId inválido.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const saved = await carregarPreQualificacaoSalva({
    tenantId: ctx.tenantId,
    recepcaoProcessoId: rawId,
  });

  return NextResponse.json(
    {
      ok: true,
      resumo: saved?.resumo ?? null,
      analise: saved?.analise ?? null,
      motorDesatualizado: saved?.motorDesatualizado ?? false,
    },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}

export async function POST(req: NextRequest) {
  if (!isSameOriginRequest(req)) {
    return NextResponse.json(
      { ok: false, error: 'Origem inválida.' },
      { status: 403, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  let ctx;
  try {
    ctx = await requireQualificacaoAccess('/qualificacao-registral');
  } catch (err) {
    if (err instanceof QualificacaoAccessError) {
      return NextResponse.json(
        { ok: false, error: err.message },
        { status: err.status, headers: { 'Cache-Control': 'no-store' } },
      );
    }
    return NextResponse.json(
      { ok: false, error: 'Erro de autenticação ao executar pré-análise.' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const rawBody: unknown = await req.json().catch(() => null);
  const usuarioNome = sanitizeNomeUsuario(ctx.user);

  // Modo Fase 2: pré-qualificação por protocolo (triagem em lote na Fila)
  if (
    rawBody &&
    typeof rawBody === 'object' &&
    (rawBody as { mode?: unknown }).mode === 'por_protocolo'
  ) {
    const parsedProto = porProtocoloSchema.safeParse(rawBody);
    if (!parsedProto.success) {
      return NextResponse.json(
        { ok: false, error: 'Parâmetros inválidos para pré-qualificação do protocolo.' },
        { status: 400, headers: { 'Cache-Control': 'no-store' } },
      );
    }
    try {
      const outcome = await executarPreQualificacaoPorProtocolo({
        tenantId: ctx.tenantId,
        userId: ctx.user.id,
        usuarioNome,
        recepcaoProcessoId: parsedProto.data.recepcaoProcessoId,
        incluirWebri: parsedProto.data.incluirWebri,
        usarLlm: parsedProto.data.usarLlm,
        permitirPreRobo: parsedProto.data.permitirPreRobo,
        permitirEmFinalizadoWebri: parsedProto.data.forcarExecucaoManual,
      });
      if (!outcome.ok) {
        return NextResponse.json(
          { ok: false, error: outcome.error },
          { status: outcome.statusHttp, headers: { 'Cache-Control': 'no-store' } },
        );
      }
      return NextResponse.json(
        {
          ok: true,
          skipped: Boolean(outcome.skipped),
          motivoSkip: outcome.motivoSkip ?? null,
          analise: outcome.analise,
          resumo: outcome.resumo,
          usadoPreRobo: outcome.usadoPreRobo,
        },
        { headers: { 'Cache-Control': 'no-store' } },
      );
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Falha ao pré-qualificar protocolo.';
      return NextResponse.json(
        { ok: false, error: msg },
        { status: 500, headers: { 'Cache-Control': 'no-store' } },
      );
    }
  }

  const parsed = preAnaliseSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: 'Dados inválidos para pré-análise Título × Matrícula.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  try {
    let dossie = parsed.data.dossie as unknown as QualificacaoDossieDTO;
    let resumoPreRobo = null;
    let dossieEnriquecido: QualificacaoDossieDTO | undefined;
    if (precisaExtracaoPreRobo(dossie)) {
      const enr = await enriquecerDossiePreRoboInstantaneo({
        tenantId: ctx.tenantId,
        userId: ctx.user.id,
        dossie,
        usarLlm: true,
      }).catch(() => null);
      if (enr?.aplicado) {
        dossie = enr.dossieEnriquecido;
        dossieEnriquecido = enr.dossieEnriquecido;
        resumoPreRobo = enr.resumoPreRobo;
      }
    }
    const contraditorioWebri =
      (parsed.data.contraditorioWebri as unknown as QualificacaoContraditorioWebriDTO | null) ??
      null;
    const analise = await executarPreAnaliseAssistida({
      tenantId: ctx.tenantId,
      usuarioId: ctx.user.id,
      usuarioNome,
      dossie,
      contraditorioWebri,
    });
    const protoRef = String(
      dossie.processo.numeroProtocoloExterno ||
        dossie.processo.protocoloLocal ||
        dossie.processo.id,
    );
    const resumo = resumirPreAnaliseParaFila({
      recepcaoProcessoId: dossie.processo.id,
      numeroProtocolo: protoRef,
      roboAtualizadoEm: dossie.processo.roboAtualizadoEm ?? null,
      webriSemaforo: contraditorioWebri?.webriOk ? contraditorioWebri.semaforo : null,
      usuarioNome,
      analise,
    });

    return NextResponse.json(
      {
        ok: true,
        analise,
        resumo,
        ...(dossieEnriquecido ? { dossieEnriquecido } : {}),
        ...(resumoPreRobo ? { resumoPreRobo } : {}),
      },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : 'Falha ao executar pré-análise Título × Matrícula.';
    return NextResponse.json(
      { ok: false, error: msg },
      { status: 500, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
