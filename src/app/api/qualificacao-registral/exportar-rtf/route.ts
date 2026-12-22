import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { isSameOriginRequest } from '@/lib/documental/origin';
import {
  buildEventHash,
  sanitizeNomeUsuario,
  sha256Hex,
} from '@/lib/qualificacao-registral/dossie-server';
import {
  QualificacaoAccessError,
  requireQualificacaoAccess,
} from '@/lib/qualificacao-registral/permissions';
import { converterMinutaParaRtfEntry } from '@/lib/qualificacao-registral/redator-atos-engine';
import { buildRtfDocument7Ri } from '@/lib/qualificacao-registral/rtf-generator-7ri';

export const dynamic = 'force-dynamic';

const exportarRtfSchema = z.object({
  recepcaoProcessoId: z.number().int().positive(),
  numeroProtocolo: z.string().trim().min(1).max(64).optional(),
  dataProtocolo: z.string().trim().max(40).nullable().optional(),
  atos: z
    .array(
      z.object({
        codigoAto: z.string().trim().max(60).nullable().optional(),
        tipoAto: z.string().trim().max(60).nullable().optional(),
        nomeNegocio: z.string().trim().max(160).nullable().optional(),
        textoMinuta: z.string().min(1).max(200_000),
      }),
    )
    .min(1)
    .max(30),
});

function sanitizeFileSegment(raw: string): string {
  return raw.replace(/[^\w.-]+/g, '_').slice(0, 48) || 'documento';
}

/**
 * Exporta exclusivamente o BLOCO EXTERNO em formato `.rtf` (Arial 11pt justificado,
 * `ansicpg1252`), pronto para colagem ou importação limpa no Editor WebRI (`SPEDT0004`).
 * Jamais inclui anotações internas do escrevente nem altera o arquivo `.KEN`.
 */
export async function POST(req: Request) {
  try {
    if (!isSameOriginRequest(req)) {
      return NextResponse.json({ ok: false, error: 'Origem inválida.' }, { status: 403 });
    }
    const ctx = await requireQualificacaoAccess();
    const rawBody = await req.json().catch(() => null);
    const parsed = exportarRtfSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, error: 'Parâmetros inválidos para exportação .rtf.' },
        { status: 400 },
      );
    }

    const data = parsed.data;
    const dossie = await prisma.fiorixQualificacaoDossie
      .findUnique({
        where: {
          tenantId_recepcaoProcessoId: {
            tenantId: ctx.tenantId,
            recepcaoProcessoId: data.recepcaoProcessoId,
          },
        },
      })
      .catch(() => null);

    const numeroProtocolo =
      dossie?.numeroProtocolo || data.numeroProtocolo || String(data.recepcaoProcessoId);
    const entries = data.atos.map((a) =>
      converterMinutaParaRtfEntry(a.textoMinuta, {
        codigoAto: a.codigoAto,
        tipoAto: a.tipoAto,
        protocoloExterno: numeroProtocolo,
        dataProtocolo: data.dataProtocolo ?? null,
      }),
    );
    const rtfContent = buildRtfDocument7Ri(entries);
    const fileHashSha256 = sha256Hex(rtfContent);
    const atoSeg =
      data.atos.length === 1 && data.atos[0]?.codigoAto
        ? `_${sanitizeFileSegment(data.atos[0].codigoAto)}`
        : data.atos.length > 1
          ? `_${data.atos.length}atos`
          : '';
    const fileName = `Minuta_${sanitizeFileSegment(numeroProtocolo)}${atoSeg}_WebRI.rtf`;
    const now = new Date();
    const userNome = sanitizeNomeUsuario(ctx.user);

    if (dossie) {
      await prisma
        .$transaction(async (tx) => {
          await tx.fiorixQualificacaoExportacao.create({
            data: {
              tenantId: ctx.tenantId,
              dossieId: dossie.id,
              tipoDocumento: 'MINUTA_ATO',
              formato: 'rtf',
              statusNoMomento: dossie.statusCanonico,
              nomeArquivo: fileName,
              hashSha256: fileHashSha256,
              usuarioId: ctx.user.id,
              usuarioNome: userNome,
            },
          });
          const textoEv = `Exportado ${fileName} (Editor WebRI · SHA-256: ${fileHashSha256.slice(0, 16)}…).`;
          await tx.fiorixQualificacaoAnotacao.create({
            data: {
              tenantId: ctx.tenantId,
              dossieId: dossie.id,
              usuarioId: ctx.user.id,
              usuarioNome: userNome,
              papelRegistral: ctx.papelRegistral,
              etapaDocumento: 'Exportação RTF WebRI',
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
        })
        .catch(() => {});
    }

    return new NextResponse(Buffer.from(rtfContent, 'latin1'), {
      status: 200,
      headers: {
        'Content-Type': 'application/rtf; charset=windows-1252',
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
      { ok: false, error: 'Erro interno ao gerar arquivo .rtf.' },
      { status: 500 },
    );
  }
}
