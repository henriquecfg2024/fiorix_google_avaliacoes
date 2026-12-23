import { NextResponse } from 'next/server';
import { z } from 'zod';
import { isSameOriginRequest } from '@/lib/documental/origin';
import {
  buscarDossieQualificacaoViaConnector,
  type QualificacaoContraditorioWebriDTO,
  type QualificacaoDossieDTO,
} from '@/lib/qualificacao-registral/connector-bridge';
import { sanitizeNomeUsuario } from '@/lib/qualificacao-registral/dossie-server';
import {
  QualificacaoAccessError,
  requireQualificacaoAccess,
} from '@/lib/qualificacao-registral/permissions';
import { resumirPreAnaliseParaFila } from '@/lib/qualificacao-registral/pre-analise-engine';
import { executarPreAnaliseAssistida } from '@/lib/qualificacao-registral/pre-analise-server';
import { enriquecerDossiePreRoboInstantaneo } from '@/lib/qualificacao-registral/pre-robo-extrator-server';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const extrairPreRoboSchema = z.object({
  recepcaoProcessoId: z.number().int().positive(),
  numeroProtocolo: z.string().max(32).nullable().optional(),
  siplaniaMode: z.enum(['AUTO', 'WEBRI_ONLY']).optional().default('AUTO'),
  forcarReextracao: z.boolean().optional().default(false),
  usarLlm: z.boolean().optional().default(true),
  executarPreAnaliseApos: z.boolean().optional().default(true),
  contraditorioWebri: z.record(z.string(), z.unknown()).nullable().optional(),
  dossieSnapshot: z.record(z.string(), z.unknown()).nullable().optional(),
});

/**
 * Fase C — Qualificação Instantânea "Pré-Robô" (zero espera do `SRVSIPLANIA`):
 * Extrai texto nativo de PDF/DOCX direto no `SRVFILES` via Connector `v2.6.56` (`unpdf`),
 * cruza com o Backup OCR LV2 (`fiorix-lv2-ocr-backup`) e opcionalmente já dispara a
 * Pré-Análise Título × Matrícula (Motor v7).
 */
export async function POST(req: Request) {
  try {
    if (!isSameOriginRequest(req)) {
      return NextResponse.json(
        { ok: false, error: 'Origem inválida.' },
        { status: 403, headers: { 'Cache-Control': 'no-store' } },
      );
    }

    const ctx = await requireQualificacaoAccess('/qualificacao-registral');
    const rawBody: unknown = await req.json().catch(() => null);
    const parsed = extrairPreRoboSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, error: 'Parâmetros inválidos para extração Pré-Robô.' },
        { status: 400, headers: { 'Cache-Control': 'no-store' } },
      );
    }

    const data = parsed.data;
    let dossie: QualificacaoDossieDTO | null = null;

    if (
      data.dossieSnapshot &&
      typeof data.dossieSnapshot === 'object' &&
      'processo' in data.dossieSnapshot &&
      'atos' in data.dossieSnapshot
    ) {
      const snap = data.dossieSnapshot as unknown as QualificacaoDossieDTO;
      if (Number(snap.processo?.id) === data.recepcaoProcessoId) {
        dossie = snap;
      }
    }

    if (!dossie) {
      const outcome = await buscarDossieQualificacaoViaConnector({
        tenantId: ctx.tenantId,
        userId: ctx.user.id,
        recepcaoProcessoId: data.recepcaoProcessoId,
        numeroProtocolo: data.numeroProtocolo ?? undefined,
        siplaniaMode: data.siplaniaMode,
      });
      if (!outcome.ok || !outcome.data?.dossie) {
        return NextResponse.json(
          {
            ok: false,
            error: outcome.error || 'Não foi possível carregar o dossiê do protocolo no Connector.',
          },
          { status: outcome.statusHttp || 503, headers: { 'Cache-Control': 'no-store' } },
        );
      }
      dossie = outcome.data.dossie;
    }

    const enr = await enriquecerDossiePreRoboInstantaneo({
      tenantId: ctx.tenantId,
      userId: ctx.user.id,
      dossie,
      forcarReextracao: data.forcarReextracao,
      usarLlm: data.usarLlm,
    });

    const contraditorioWebri =
      (data.contraditorioWebri as unknown as QualificacaoContraditorioWebriDTO | null) ?? null;
    const usuarioNome = sanitizeNomeUsuario(ctx.user);

    let preAnalise = null;
    let preAnaliseResumo = null;
    let avisoPreAnalise: string | null = null;

    if (data.executarPreAnaliseApos) {
      try {
        preAnalise = await executarPreAnaliseAssistida({
          tenantId: ctx.tenantId,
          usuarioId: ctx.user.id,
          usuarioNome,
          dossie: enr.dossieEnriquecido,
          contraditorioWebri,
          usarLlm: data.usarLlm,
        });
        const protoRef = String(
          enr.dossieEnriquecido.processo.numeroProtocoloExterno ||
            enr.dossieEnriquecido.processo.protocoloLocal ||
            enr.dossieEnriquecido.processo.id,
        );
        preAnaliseResumo = resumirPreAnaliseParaFila({
          recepcaoProcessoId: enr.dossieEnriquecido.processo.id,
          numeroProtocolo: protoRef,
          roboAtualizadoEm: enr.dossieEnriquecido.processo.roboAtualizadoEm ?? null,
          webriSemaforo: contraditorioWebri?.webriOk ? contraditorioWebri.semaforo : null,
          usuarioNome,
          analise: preAnalise,
        });
      } catch (err) {
        avisoPreAnalise =
          err instanceof Error
            ? `Pré-Robô concluído, mas a Pré-Análise falhou: ${err.message}`
            : 'Pré-Robô concluído, mas não foi possível rodar a Pré-Análise automática.';
      }
    }

    return NextResponse.json(
      {
        ok: true,
        aplicado: enr.aplicado,
        dossieEnriquecido: enr.dossieEnriquecido,
        resumoPreRobo: enr.resumoPreRobo,
        preAnalise,
        preAnaliseResumo,
        avisoPreAnalise,
      },
      { status: 200, headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (err) {
    if (err instanceof QualificacaoAccessError) {
      return NextResponse.json(
        { ok: false, error: err.message },
        { status: err.status, headers: { 'Cache-Control': 'no-store' } },
      );
    }
    return NextResponse.json(
      { ok: false, error: 'Erro interno na extração instantânea Pré-Robô.' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
