import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { isSameOriginRequest } from '@/lib/documental/origin';
import {
  buildEventHash,
  findOrReconcileDossieFiorix,
  sanitizeNomeUsuario,
  sha256Hex,
} from '@/lib/qualificacao-registral/dossie-server';
import { normalizarExigencias } from '@/lib/qualificacao-registral/dossie-workspace';
import {
  gerarDocxMinutaQualificacao,
  gerarDocxNotaDevolutiva,
} from '@/lib/qualificacao-registral/generate-qualificacao-docx';
import { filtrarExigenciasPendentesReexame } from '@/lib/qualificacao-registral/reexame-engine';
import {
  QualificacaoAccessError,
  requireQualificacaoAccess,
} from '@/lib/qualificacao-registral/permissions';

export const dynamic = 'force-dynamic';

const exigenciaOverrideSchema = z.object({
  id: z.string().min(1).max(64),
  fator: z.enum([
    'DISPONIBILIDADE',
    'CONTINUIDADE',
    'ESPECIALIDADE',
    'QUALIFICACAO_REPRESENTACAO',
    'FISCAL_TRIBUTARIO',
    'FORMALIDADE',
  ]),
  titulo: z.string().trim().min(1).max(220),
  descricao: z.string().trim().max(2000).optional().default(''),
  baseLegal: z.string().trim().max(300).optional().default(''),
  conferirVigencia: z.boolean().optional().default(true),
  referenciaPaginaOuAto: z.string().trim().max(120).optional(),
  statusReexame: z.enum(['PENDENTE', 'ATENDIDA', 'DISPENSADA']).optional(),
  observacaoReexame: z.string().trim().max(500).optional(),
  entradaOrigem: z.number().int().min(1).max(20).optional(),
  reexaminadaEm: z.string().trim().max(64).optional(),
});

const exportSchema = z.object({
  recepcaoProcessoId: z.number().int().positive(),
  tipoDocumento: z.enum(['MINUTA_ATO', 'NOTA_DEVOLUTIVA']),
  numeroProtocolo: z.string().trim().min(1).max(64).optional(),
  matriculas: z.array(z.string().trim().max(40)).max(50).optional(),
  naturezaTitulo: z.string().trim().max(300).nullable().optional(),
  dataLimiteValidade: z.string().trim().max(64).nullable().optional(),
  codigoAto: z.string().trim().max(60).optional(),
  tipoAto: z.string().trim().max(60).optional(),
  textoOverride: z.string().max(200_000).optional(),
  exigenciasOverride: z.array(exigenciaOverrideSchema).max(50).optional(),
  partesAto: z
    .array(
      z.object({
        nome: z.string().max(240),
        tipoParticipacao: z.string().max(120),
        documento: z.string().max(80).nullable().optional(),
      }),
    )
    .max(60)
    .optional(),
  atos: z
    .array(
      z.object({
        codigoAto: z.string().trim().max(60).nullable().optional(),
        tipoAto: z.string().trim().max(60).nullable().optional(),
        nomeNegocio: z.string().trim().max(160).nullable().optional(),
        matricula: z.string().trim().max(40).nullable().optional(),
        textoOuRtf: z.string().max(200_000),
        templateIncompleto: z.boolean().optional(),
        partesAto: z
          .array(
            z.object({
              nome: z.string().max(240),
              tipoParticipacao: z.string().max(120),
              documento: z.string().max(80).nullable().optional(),
            }),
          )
          .max(60)
          .optional(),
      }),
    )
    .max(30)
    .optional(),
});

function sanitizeFileSegment(raw: string): string {
  return raw.replace(/[^\w.-]+/g, '_').slice(0, 48) || 'documento';
}

/**
 * Exporta exclusivamente o BLOCO EXTERNO em .docx (OOXML nativo com logo do 7º RI-SP).
 * Nunca consulta nem inclui `fiorix_qualificacao_anotacoes`.
 */
export async function POST(req: Request) {
  try {
    if (!isSameOriginRequest(req)) {
      return NextResponse.json({ ok: false, error: 'Origem inválida.' }, { status: 403 });
    }
    const ctx = await requireQualificacaoAccess();
    const rawBody = await req.json().catch(() => null);
    const parsed = exportSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, error: 'Parâmetros inválidos para exportação .docx.' },
        { status: 400 },
      );
    }

    const data = parsed.data;
    const [dossie, tenant] = await Promise.all([
      findOrReconcileDossieFiorix({
        tenantId: ctx.tenantId,
        recepcaoProcessoId: data.recepcaoProcessoId,
        numeroProtocolo: data.numeroProtocolo,
      }),
      prisma.tenant
        .findUnique({
          where: { id: ctx.tenantId },
          select: { name: true },
        })
        .catch(() => null),
    ]);

    const tenantNome = tenant?.name || '7º Oficial de Registro de Imóveis de São Paulo';
    const numeroProtocolo =
      dossie?.numeroProtocolo || data.numeroProtocolo || String(data.recepcaoProcessoId);
    const matriculas =
      data.matriculas && data.matriculas.length > 0
        ? data.matriculas
        : Array.isArray(dossie?.matriculasJson)
          ? dossie.matriculasJson.map((m) => String(m)).filter(Boolean)
          : [];
    const now = new Date();
    const statusGateLabel =
      dossie?.statusCanonico === 'HOMOLOGADO_PARA_WEBRI'
        ? 'HOMOLOGADO_PARA_WEBRI'
        : 'MINUTA / AGUARDANDO_QUALIFICADOR';

    let bytes: Uint8Array;
    let fileName: string;
    let contentHash: string;

    if (data.tipoDocumento === 'MINUTA_ATO') {
      const hasMultiAtos = Boolean(data.atos && data.atos.length > 0);
      if (hasMultiAtos && data.atos) {
        contentHash = sha256Hex(
          data.atos
            .map((a) => `${a.codigoAto ?? ''}|${a.nomeNegocio ?? ''}|${a.textoOuRtf}`)
            .join('\n---\n'),
        );
        bytes = gerarDocxMinutaQualificacao({
          tenantNome,
          numeroProtocolo,
          matriculas,
          codigoAto: data.codigoAto,
          tipoAto: data.tipoAto,
          statusGateLabel,
          hashSha256Conteudo: contentHash,
          emitidoEm: now,
          textoOuRtf: '',
          atos: data.atos,
        });
        const atoSeg = data.codigoAto ? `_${sanitizeFileSegment(data.codigoAto)}` : '';
        fileName =
          data.atos.length > 1 && !data.codigoAto
            ? `Minuta_${sanitizeFileSegment(numeroProtocolo)}_${data.atos.length}atos.docx`
            : `Minuta_${sanitizeFileSegment(numeroProtocolo)}${atoSeg}.docx`;
      } else {
        const texto = (data.textoOverride ?? dossie?.minutaTexto ?? '').trim();
        if (!texto) {
          return NextResponse.json(
            { ok: false, error: 'Não há texto de minuta disponível para exportação.' },
            { status: 400 },
          );
        }
        contentHash = sha256Hex(texto);
        bytes = gerarDocxMinutaQualificacao({
          tenantNome,
          numeroProtocolo,
          matriculas,
          codigoAto: data.codigoAto,
          tipoAto: data.tipoAto,
          statusGateLabel,
          hashSha256Conteudo: contentHash,
          emitidoEm: now,
          textoOuRtf: texto,
          partesAto: data.partesAto,
        });
        const atoSeg = data.codigoAto ? `_${sanitizeFileSegment(data.codigoAto)}` : '';
        fileName = `Minuta_${sanitizeFileSegment(numeroProtocolo)}${atoSeg}.docx`;
      }
    } else {
      const exigenciasOrigem =
        Array.isArray(data.exigenciasOverride) && data.exigenciasOverride.length > 0
          ? data.exigenciasOverride
          : dossie?.exigenciasJson;
      const exigencias = normalizarExigencias(exigenciasOrigem);
      const pendentesReexame = filtrarExigenciasPendentesReexame(exigencias);
      const temResolvidas = exigencias.some(
        (e) => e.statusReexame === 'ATENDIDA' || e.statusReexame === 'DISPENSADA',
      );
      // Em reexame com pendências restantes, o Bloco Externo lista somente as exigências pendentes
      const exigenciasParaDocx =
        temResolvidas && pendentesReexame.length > 0 ? pendentesReexame : exigencias;
      const textoLivre = (data.textoOverride ?? dossie?.notaDevolutivaTexto ?? '').trim() || null;
      if (!textoLivre && exigenciasParaDocx.length === 0) {
        return NextResponse.json(
          { ok: false, error: 'Adicione ao menos uma exigência ou redija o texto da Nota Devolutiva.' },
          { status: 400 },
        );
      }
      contentHash = sha256Hex(textoLivre || JSON.stringify(exigenciasParaDocx));
      bytes = gerarDocxNotaDevolutiva({
        tenantNome,
        numeroProtocolo,
        matriculas,
        naturezaTitulo: data.naturezaTitulo ?? dossie?.naturezaTitulo ?? null,
        dataLimiteValidade:
          data.dataLimiteValidade ??
          (dossie?.dataLimiteValidade ? dossie.dataLimiteValidade.toISOString() : null),
        exigencias: exigenciasParaDocx,
        textoLivreExterno: textoLivre,
        hashSha256Conteudo: contentHash,
        emitidoEm: now,
      });
      fileName = `NotaDevolutiva_${sanitizeFileSegment(numeroProtocolo)}.docx`;
    }

    const fileHashSha256 = sha256Hex(bytes);
    const userNome = sanitizeNomeUsuario(ctx.user);

    if (dossie) {
      await prisma.$transaction(async (tx) => {
        await tx.fiorixQualificacaoExportacao.create({
          data: {
            tenantId: ctx.tenantId,
            dossieId: dossie.id,
            tipoDocumento: data.tipoDocumento,
            formato: 'docx',
            statusNoMomento: dossie.statusCanonico,
            nomeArquivo: fileName,
            hashSha256: fileHashSha256,
            usuarioId: ctx.user.id,
            usuarioNome: userNome,
          },
        });
        const textoEv = `Exportado ${fileName} (SHA-256: ${fileHashSha256.slice(0, 16)}…).`;
        await tx.fiorixQualificacaoAnotacao.create({
          data: {
            tenantId: ctx.tenantId,
            dossieId: dossie.id,
            usuarioId: ctx.user.id,
            usuarioNome: userNome,
            papelRegistral: ctx.papelRegistral,
            etapaDocumento: 'Exportação DOCX',
            tipoAnotacao: 'EXPORTACAO_DOCX',
            texto: textoEv,
            hashEventoSha256: buildEventHash({
              tenantId: ctx.tenantId,
              dossieId: dossie.id,
              usuarioId: ctx.user.id,
              tipoAnotacao: 'EXPORTACAO_DOCX',
              texto: textoEv,
              timestampIso: now.toISOString(),
            }),
          },
        });
      }).catch(() => {});
    }

    return new NextResponse(Buffer.from(bytes), {
      status: 200,
      headers: {
        'Content-Type':
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'Content-Disposition': `attachment; filename="${fileName}"`,
        'X-Fiorix-Doc-Sha256': fileHashSha256,
        'Cache-Control': 'private, no-store',
      },
    });
  } catch (err) {
    if (err instanceof QualificacaoAccessError) {
      return NextResponse.json({ ok: false, error: err.message }, { status: err.status });
    }
    return NextResponse.json(
      { ok: false, error: 'Erro interno ao gerar arquivo .docx.' },
      { status: 500 },
    );
  }
}
