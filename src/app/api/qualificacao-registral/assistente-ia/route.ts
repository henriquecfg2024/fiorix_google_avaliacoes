import { NextResponse } from 'next/server';
import { z } from 'zod';
import { isSameOriginRequest } from '@/lib/documental/origin';
import { sanitizeNomeUsuario } from '@/lib/qualificacao-registral/dossie-server';
import type { TipoNormaFiorixIa } from '@/lib/qualificacao-registral/fiorix-ia-corpus';
import {
  consultarAssistenteRegistralFiorixIa,
  garantirSeedBaseFiorixIa,
  listarNormasFiorixIa,
  obterEstatisticasFiorixIa,
  sincronizarEIndexarFiorixIa,
} from '@/lib/qualificacao-registral/fiorix-ia-engine';
import { canCurarModelosNota } from '@/lib/qualificacao-registral/modelos-nota-server';
import {
  QualificacaoAccessError,
  requireQualificacaoAccess,
} from '@/lib/qualificacao-registral/permissions';

export const dynamic = 'force-dynamic';

const tipoNormaEnum = z.enum([
  'LEI_FEDERAL',
  'LEI_ESTADUAL_SP',
  'LEI_MUNICIPAL_SP',
  'NSCGJ_SP',
  'PROVIMENTO_CNJ',
  'ITN_ONR',
  'DECISAO_1VRP_CSM',
  'COMUNICADO_ANOREG_ARISP',
]);

const consultaSchema = z.object({
  action: z.literal('consultar').optional(),
  pergunta: z.string().trim().min(3).max(600),
  protocoloRef: z.string().trim().max(40).nullable().optional(),
  contextoProtocolo: z.string().trim().max(600).nullable().optional(),
  tipoNorma: tipoNormaEnum.nullable().optional(),
  incluirRevogadas: z.boolean().optional().default(false),
});

export async function GET() {
  try {
    const ctx = await requireQualificacaoAccess('/qualificacao-registral/base-ia');
    await garantirSeedBaseFiorixIa();
    const [stats, normas] = await Promise.all([
      obterEstatisticasFiorixIa(),
      listarNormasFiorixIa(),
    ]);

    return NextResponse.json(
      {
        ok: true,
        stats,
        normas,
        canSincronizar: canCurarModelosNota(ctx),
      },
      { status: 200 },
    );
  } catch (err) {
    if (err instanceof QualificacaoAccessError) {
      return NextResponse.json({ ok: false, error: err.message }, { status: err.status });
    }
    return NextResponse.json(
      { ok: false, error: 'Erro ao carregar a base jurídica vetorial fiorix_ia.' },
      { status: 500 },
    );
  }
}

export async function POST(req: Request) {
  try {
    if (!isSameOriginRequest(req)) {
      return NextResponse.json({ ok: false, error: 'Origem inválida.' }, { status: 403 });
    }
    const ctx = await requireQualificacaoAccess('/qualificacao-registral');
    const rawBody = await req.json().catch(() => null);

    // Sincronização manual Radar -> fiorix_ia + geração de embeddings pendentes
    if (
      rawBody &&
      typeof rawBody === 'object' &&
      (rawBody as { action?: unknown }).action === 'sincronizar'
    ) {
      if (!canCurarModelosNota(ctx)) {
        return NextResponse.json(
          {
            ok: false,
            error:
              'Apenas curadores (MASTER, ADMIN, SUBSTITUTO ou escrevente com outorga registral) podem sincronizar e reindexar a base fiorix_ia.',
          },
          { status: 403 },
        );
      }

      const sync = await sincronizarEIndexarFiorixIa({
        gerarEmbeddings: true,
        limiteEmbeddings: 40,
      });
      const [stats, normas] = await Promise.all([
        obterEstatisticasFiorixIa(),
        listarNormasFiorixIa(),
      ]);
      return NextResponse.json({ ok: true, sync, stats, normas }, { status: 200 });
    }

    const parsed = consultaSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, error: 'Informe uma pergunta jurídica válida (mínimo de 3 caracteres).' },
        { status: 400 },
      );
    }

    const resposta = await consultarAssistenteRegistralFiorixIa({
      tenantId: ctx.tenantId,
      usuarioId: ctx.user.id,
      usuarioNome: sanitizeNomeUsuario(ctx.user),
      pergunta: parsed.data.pergunta,
      protocoloRef: parsed.data.protocoloRef ?? null,
      contextoProtocolo: parsed.data.contextoProtocolo ?? null,
      tipoNorma: (parsed.data.tipoNorma ?? null) as TipoNormaFiorixIa | null,
      incluirRevogadas: parsed.data.incluirRevogadas,
    });

    return NextResponse.json({ ok: true, resposta }, { status: 200 });
  } catch (err) {
    if (err instanceof QualificacaoAccessError) {
      return NextResponse.json({ ok: false, error: err.message }, { status: err.status });
    }
    return NextResponse.json(
      { ok: false, error: 'Erro interno ao consultar o assistente jurídico fiorix_ia.' },
      { status: 500 },
    );
  }
}
