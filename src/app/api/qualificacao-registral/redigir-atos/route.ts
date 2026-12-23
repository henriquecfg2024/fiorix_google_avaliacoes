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
import { gerarMinutasMultiAto7Ri } from '@/lib/qualificacao-registral/redator-atos-server';
import { precisaExtracaoPreRobo } from '@/lib/qualificacao-registral/pre-robo-extrator-engine';
import { enriquecerDossiePreRoboInstantaneo } from '@/lib/qualificacao-registral/pre-robo-extrator-server';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const redigirSchema = z.object({
  recepcaoProcessoId: z.number().int().positive(),
  atoIdsAlvo: z.array(z.number().int().positive()).max(30).optional(),
  apenasIncompletosOuNovos: z.boolean().optional().default(false),
  preferenciaModelo: z.enum(['PRO', 'RAPIDO']).optional().default('PRO'),
  contraditorioWebri: z.record(z.string(), z.unknown()).nullable().optional(),
  dossieSnapshot: z.record(z.string(), z.unknown()).nullable().optional(),
});

/**
 * Redige minutas de múltiplos atos na ordem legal usando os 200 Prompts Mestres
 * de `fiorix_ia.ia_prompt_ato_7ri`, valida no Linter 7º RI e retorna RTF pronto.
 * Não altera o arquivo `.KEN` nem o banco do WebRI/SiplanIA.
 */
export async function POST(req: Request) {
  try {
    if (!isSameOriginRequest(req)) {
      return NextResponse.json({ ok: false, error: 'Origem inválida.' }, { status: 403 });
    }
    const ctx = await requireQualificacaoAccess();
    const rawBody = await req.json().catch(() => null);
    const parsed = redigirSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, error: 'Parâmetros inválidos para redação de atos.' },
        { status: 400 },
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
      });
      if (!outcome.ok || !outcome.data?.dossie) {
        return NextResponse.json(
          {
            ok: false,
            error: outcome.error || 'Não foi possível carregar o dossiê do protocolo no Connector.',
          },
          { status: outcome.statusHttp || 503 },
        );
      }
      dossie = outcome.data.dossie;
    }

    let resumoPreRobo = null;
    if (precisaExtracaoPreRobo(dossie)) {
      const enr = await enriquecerDossiePreRoboInstantaneo({
        tenantId: ctx.tenantId,
        userId: ctx.user.id,
        dossie,
        usarLlm: true,
      }).catch(() => null);
      if (enr?.aplicado) {
        dossie = enr.dossieEnriquecido;
        resumoPreRobo = enr.resumoPreRobo;
      }
    }

    const resultado = await gerarMinutasMultiAto7Ri({
      tenantId: ctx.tenantId,
      usuarioId: ctx.user.id,
      usuarioNome: sanitizeNomeUsuario(ctx.user),
      dossie,
      contraditorioWebri: (data.contraditorioWebri as QualificacaoContraditorioWebriDTO | null) ?? null,
      atoIdsAlvo: data.atoIdsAlvo,
      apenasIncompletosOuNovos: data.apenasIncompletosOuNovos,
      preferenciaModelo: data.preferenciaModelo,
    });

    return NextResponse.json(
      { ok: true, ...resultado, ...(resumoPreRobo ? { resumoPreRobo } : {}) },
      { status: 200 },
    );
  } catch (err) {
    if (err instanceof QualificacaoAccessError) {
      return NextResponse.json({ ok: false, error: err.message }, { status: err.status });
    }
    return NextResponse.json(
      { ok: false, error: 'Erro interno ao redigir atos com IA 7º RI.' },
      { status: 500 },
    );
  }
}
