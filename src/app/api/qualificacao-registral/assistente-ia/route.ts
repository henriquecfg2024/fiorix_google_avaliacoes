import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { recordAuditLog } from '@/lib/audit';
import { isSameOriginRequest } from '@/lib/documental/origin';
import { sanitizeNomeUsuario } from '@/lib/qualificacao-registral/dossie-server';
import {
  validarUrlOficialSegura,
  type StatusNormaFiorixIa,
  type TipoNormaFiorixIa,
} from '@/lib/qualificacao-registral/fiorix-ia-corpus';
import {
  atualizarStatusNormaFiorixIa,
  cadastrarMemoriaJuridica7Ri,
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
import { getRequestIp } from '@/lib/security/requestIp';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const tipoNormaEnum = z.enum([
  'LEI_FEDERAL',
  'LEI_ESTADUAL_SP',
  'LEI_MUNICIPAL_SP',
  'NSCGJ_SP',
  'PROVIMENTO_CNJ',
  'ITN_ONR',
  'DECISAO_1VRP_CSM',
  'COMUNICADO_CGJ_SP',
  'COMUNICADO_ANOREG_ARISP',
  'ENTENDIMENTO_7RI',
]);

const cadastrarMemoriaSchema = z.object({
  action: z.literal('cadastrar_memoria'),
  tipoNorma: tipoNormaEnum,
  identificacao: z.string().trim().min(3).max(140),
  titulo: z.string().trim().min(5).max(240),
  orgaoEmissor: z.string().trim().min(2).max(140),
  resumoExecutivo: z.string().trim().max(600).nullable().optional(),
  textoIntegral: z.string().trim().min(30).max(30_000),
  urlOficial: z.string().trim().max(500).nullable().optional(),
  vigenciaInicio: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional(),
  status: z.enum(['VIGENTE', 'A_VALIDAR']).optional().default('VIGENTE'),
});

const alterarStatusSchema = z.object({
  action: z.literal('alterar_status'),
  normaId: z.string().trim().min(1).max(120),
  status: z.enum(['A_VALIDAR', 'VIGENTE', 'REVOGADO', 'SUSPENSO']),
});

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

export async function POST(req: NextRequest) {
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
        limiteEmbeddings: 60,
      });
      const [stats, normas] = await Promise.all([
        obterEstatisticasFiorixIa(),
        listarNormasFiorixIa(),
      ]);
      return NextResponse.json({ ok: true, sync, stats, normas }, { status: 200 });
    }

    // Cadastro de decisão (1ª VRP-SP / CSM-SP), Comunicado CGJ-SP ou Entendimento Interno 7º RI
    if (
      rawBody &&
      typeof rawBody === 'object' &&
      (rawBody as { action?: unknown }).action === 'cadastrar_memoria'
    ) {
      if (!canCurarModelosNota(ctx)) {
        return NextResponse.json(
          {
            ok: false,
            error:
              'Apenas curadores (MASTER, ADMIN, SUBSTITUTO ou escrevente com outorga registral) podem cadastrar decisões ou entendimentos na Base Jurídica IA.',
          },
          { status: 403 },
        );
      }

      const parsedMem = cadastrarMemoriaSchema.safeParse(rawBody);
      if (!parsedMem.success) {
        return NextResponse.json(
          {
            ok: false,
            error:
              'Verifique os campos obrigatórios: identificação, título, órgão emissor e texto jurídico (mínimo 30 caracteres).',
          },
          { status: 400 },
        );
      }

      if (
        parsedMem.data.urlOficial &&
        !validarUrlOficialSegura(parsedMem.data.urlOficial)
      ) {
        return NextResponse.json(
          {
            ok: false,
            error: 'Informe uma URL oficial válida iniciando com http:// ou https://.',
          },
          { status: 400 },
        );
      }

      const resultado = await cadastrarMemoriaJuridica7Ri({
        tipoNorma: parsedMem.data.tipoNorma as TipoNormaFiorixIa,
        identificacao: parsedMem.data.identificacao,
        titulo: parsedMem.data.titulo,
        orgaoEmissor: parsedMem.data.orgaoEmissor,
        resumoExecutivo: parsedMem.data.resumoExecutivo ?? null,
        textoIntegral: parsedMem.data.textoIntegral,
        urlOficial: parsedMem.data.urlOficial ?? null,
        vigenciaInicio: parsedMem.data.vigenciaInicio ?? null,
        status: parsedMem.data.status as StatusNormaFiorixIa,
      });

      try {
        await recordAuditLog({
          modulo: 'QUALIFICACAO_REGISTRAL' as never,
          acao: 'INCLUSAO',
          registroId: resultado.normaId,
          registroDescricao: `Memória Jurídica 7º RI indexada: ${parsedMem.data.identificacao} (${resultado.chunksCriados} trecho(s))`,
          detalhes: {
            tipoNorma: parsedMem.data.tipoNorma,
            status: parsedMem.data.status,
            chunksCriados: resultado.chunksCriados,
            embeddingsGerados: resultado.embeddingsGerados,
          },
          userOverride: ctx.user,
          ipOrigem: getRequestIp(req),
        });
      } catch {
        // Auditoria secundária não reverte o cadastro já persistido
      }

      const [stats, normas] = await Promise.all([
        obterEstatisticasFiorixIa(),
        listarNormasFiorixIa(),
      ]);
      return NextResponse.json({ ok: true, resultado, stats, normas }, { status: 200 });
    }

    // Alteração rápida de vigência (VIGENTE / REVOGADO / SUSPENSO / A_VALIDAR)
    if (
      rawBody &&
      typeof rawBody === 'object' &&
      (rawBody as { action?: unknown }).action === 'alterar_status'
    ) {
      if (!canCurarModelosNota(ctx)) {
        return NextResponse.json(
          {
            ok: false,
            error:
              'Apenas curadores (MASTER, ADMIN, SUBSTITUTO ou escrevente com outorga registral) podem alterar a vigência de registros da Base Jurídica IA.',
          },
          { status: 403 },
        );
      }

      const parsedStatus = alterarStatusSchema.safeParse(rawBody);
      if (!parsedStatus.success) {
        return NextResponse.json(
          { ok: false, error: 'Parâmetros inválidos para alteração de vigência.' },
          { status: 400 },
        );
      }

      const resUpd = await atualizarStatusNormaFiorixIa({
        normaId: parsedStatus.data.normaId,
        status: parsedStatus.data.status as StatusNormaFiorixIa,
      });
      if (!resUpd.updated) {
        return NextResponse.json(
          { ok: false, error: 'Registro jurídico não encontrado.' },
          { status: 404 },
        );
      }

      try {
        await recordAuditLog({
          modulo: 'QUALIFICACAO_REGISTRAL' as never,
          acao: 'ALTERACAO',
          registroId: parsedStatus.data.normaId,
          registroDescricao: `Vigência alterada para ${parsedStatus.data.status} na Base Jurídica IA`,
          detalhes: { novoStatus: parsedStatus.data.status },
          userOverride: ctx.user,
          ipOrigem: getRequestIp(req),
        });
      } catch {
        // Não bloqueia resposta
      }

      const [stats, normas] = await Promise.all([
        obterEstatisticasFiorixIa(),
        listarNormasFiorixIa(),
      ]);
      return NextResponse.json({ ok: true, stats, normas }, { status: 200 });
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
