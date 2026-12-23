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
  normalizarExigencias,
  type FatorExigenciaNota,
} from '@/lib/qualificacao-registral/dossie-workspace';
import {
  QualificacaoAccessError,
  requireQualificacaoAccess,
} from '@/lib/qualificacao-registral/permissions';
import {
  buscarPrecedentesAcervoNota7Ri,
  redigirNotaDevolutiva7Ri,
} from '@/lib/qualificacao-registral/redator-nota-devolutiva-server';
import { precisaExtracaoPreRobo } from '@/lib/qualificacao-registral/pre-robo-extrator-engine';
import { enriquecerDossiePreRoboInstantaneo } from '@/lib/qualificacao-registral/pre-robo-extrator-server';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const FATORES_VALIDOS = new Set<FatorExigenciaNota>([
  'DISPONIBILIDADE',
  'CONTINUIDADE',
  'ESPECIALIDADE',
  'QUALIFICACAO_REPRESENTACAO',
  'FISCAL_TRIBUTARIO',
  'FORMALIDADE',
]);

const redigirNotaSchema = z.object({
  recepcaoProcessoId: z.number().int().positive(),
  exigencias: z.array(z.unknown()).max(40).optional().default([]),
  modoReexame: z.boolean().optional().default(false),
  preferenciaModelo: z.enum(['PRO', 'RAPIDO']).optional().default('PRO'),
  instrucaoAdicional: z.string().max(500).nullable().optional(),
  contraditorioWebri: z.record(z.string(), z.unknown()).nullable().optional(),
  dossieSnapshot: z.record(z.string(), z.unknown()).nullable().optional(),
});

/**
 * Busca precedentes reais anonimizados do acervo `W:\DEVOLUCAO` (`fiorix_ia.ia_nota_devolutiva_acervo`).
 */
export async function GET(req: Request) {
  try {
    await requireQualificacaoAccess();
    const { searchParams } = new URL(req.url);
    const q = (searchParams.get('q') || '').trim().slice(0, 240);
    if (q.length < 2) {
      return NextResponse.json(
        { ok: false, error: 'Informe ao menos 2 caracteres para buscar no acervo do 7º RI.' },
        { status: 400 },
      );
    }

    const fatorRaw = (searchParams.get('fator') || '').trim().toUpperCase();
    const fator = FATORES_VALIDOS.has(fatorRaw as FatorExigenciaNota)
      ? (fatorRaw as FatorExigenciaNota)
      : null;
    const apenasAtuaisParam = (searchParams.get('apenasAtuais') || '').toLowerCase();
    const apenasAtuais = apenasAtuaisParam === 'true' || apenasAtuaisParam === '1';
    const limiteRaw = Number.parseInt(searchParams.get('limite') || '8', 10);
    const limite = Number.isFinite(limiteRaw) ? Math.max(1, Math.min(15, limiteRaw)) : 8;

    const result = await buscarPrecedentesAcervoNota7Ri({
      consulta: q,
      fator,
      apenasAtuais,
      limite,
    });

    return NextResponse.json({ ok: true, ...result }, { status: 200 });
  } catch (err) {
    if (err instanceof QualificacaoAccessError) {
      return NextResponse.json({ ok: false, error: err.message }, { status: err.status });
    }
    return NextResponse.json(
      { ok: false, error: 'Erro interno ao consultar o acervo de Notas Devolutivas.' },
      { status: 500 },
    );
  }
}

/**
 * Redige a Nota Devolutiva oficial (BLOCO EXTERNO) no padrão do 7º RI-SP,
 * fundamentada no acervo real anonimizado (`W:\DEVOLUCAO`) e em normas vigentes.
 */
export async function POST(req: Request) {
  try {
    if (!isSameOriginRequest(req)) {
      return NextResponse.json({ ok: false, error: 'Origem inválida.' }, { status: 403 });
    }
    const ctx = await requireQualificacaoAccess();
    const rawBody = await req.json().catch(() => null);
    const parsed = redigirNotaSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, error: 'Parâmetros inválidos para redação de Nota Devolutiva.' },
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

    const exigencias = normalizarExigencias(data.exigencias);

    const resultado = await redigirNotaDevolutiva7Ri({
      tenantId: ctx.tenantId,
      usuarioId: ctx.user.id,
      usuarioNome: sanitizeNomeUsuario(ctx.user),
      dossie,
      contraditorioWebri:
        (data.contraditorioWebri as QualificacaoContraditorioWebriDTO | null) ?? null,
      exigencias,
      modoReexame: data.modoReexame,
      preferenciaModelo: data.preferenciaModelo,
      instrucaoAdicional: data.instrucaoAdicional ?? null,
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
      { ok: false, error: 'Erro interno ao redigir Nota Devolutiva com IA 7º RI.' },
      { status: 500 },
    );
  }
}
