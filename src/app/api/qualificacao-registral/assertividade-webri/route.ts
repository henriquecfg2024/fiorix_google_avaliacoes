import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { isSameOriginRequest } from '@/lib/documental/origin';
import {
  buscarExemplosPadraoOuro7Ri,
  carregarResumoAssertividadeRedacaoWebri,
  listarProtocolosPendentesAssertividadeWebri,
  registrarComparacaoMinutaWebri,
} from '@/lib/qualificacao-registral/atos-webri-padrao-ouro-server';
import {
  consultarAtosEditorWebriLoteViaConnector,
  type QualificacaoWebriAtoEditorDTO,
} from '@/lib/qualificacao-registral/connector-bridge';
import {
  QualificacaoAccessError,
  canAcessarPainelOficial,
  requireQualificacaoAccess,
} from '@/lib/qualificacao-registral/permissions';

export const dynamic = 'force-dynamic';

const atoWebriSchema = z.object({
  atoId: z.number().int().positive(),
  matricula: z.number().int().positive(),
  seqAto: z.number().int().nonnegative(),
  compleAto: z.string().max(40).nullable().optional(),
  tipoAtoPrefix: z.string().max(20).nullable().optional(),
  codigoAto: z.string().min(1).max(40),
  negocioId: z.number().int().positive().nullable().optional(),
  negocioNome: z.string().max(200).nullable().optional(),
  codigoSrei: z.string().max(60).nullable().optional(),
  statusRegistro: z.enum(['MINUTA_SEM_REGISTRO', 'REGISTRADO']),
  dataAto: z.string().max(64).nullable().optional(),
  dataDigitacao: z.string().max(64).nullable().optional(),
  dataVersao: z.string().max(64).nullable().optional(),
  versao: z.number().int().nonnegative().nullable().optional(),
  impresso: z.boolean().optional().default(false),
  valorAtoTotal: z.number().nonnegative().optional().default(0),
  conferido: z.boolean().optional().default(false),
  verificado: z.boolean().optional().default(false),
  registradoUsuario: z.boolean().optional().default(false),
  textoPuro: z.string().min(1).max(30000),
});

const postSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('comparar_protocolo'),
    recepcaoProcessoId: z.number().int().positive().nullable().optional(),
    numeroProtocolo: z.union([z.string().min(1).max(40), z.number().int().positive()]),
    matricula: z.string().max(30).nullable().optional(),
    codigoAto: z.string().min(1).max(40),
    tipoAto: z.string().max(40).nullable().optional(),
    negocioNome: z.string().max(200).nullable().optional(),
    promptSlug: z.string().max(160).nullable().optional(),
    modeloLlm: z.string().max(80).nullable().optional(),
    linterScoreFiorix: z.number().int().min(0).max(100).nullable().optional(),
    textoFiorix: z.string().min(10).max(24000),
    webriAto: atoWebriSchema,
  }),
  z.object({
    action: z.literal('sincronizar_lote_webri'),
    limite: z.number().int().min(1).max(50).optional().default(40),
  }),
]);

function escolherMelhorAtoWebriParaItem(
  codigoFiorix: string,
  negocioNome: string | null,
  atosWebri: QualificacaoWebriAtoEditorDTO[],
): QualificacaoWebriAtoEditorDTO | null {
  const comTexto = atosWebri.filter((a) => Boolean(a.textoPuro && a.textoPuro.trim().length >= 30));
  if (comTexto.length === 0) return null;

  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
  const alvoCod = norm(codigoFiorix);
  if (alvoCod && alvoCod !== 'minutadossie') {
    const exact = comTexto.find((a) => norm(a.codigoAto) === alvoCod);
    if (exact) return exact;
  }

  if (negocioNome) {
    const alvoNeg = norm(negocioNome);
    const byNeg = comTexto.find(
      (a) => a.negocioNome && (norm(a.negocioNome).includes(alvoNeg) || alvoNeg.includes(norm(a.negocioNome))),
    );
    if (byNeg) return byNeg;
  }

  // Preferir ato registrado ou mais recente quando houver apenas 1 principal
  return (
    comTexto.find((a) => a.statusRegistro === 'REGISTRADO') ??
    comTexto[0] ??
    null
  );
}

export async function GET(req: NextRequest) {
  try {
    const ctx = await requireQualificacaoAccess();
    const sp = req.nextUrl.searchParams;
    const slug = sp.get('slug');
    const termo = sp.get('termo');

    const [painel, exemplos] = await Promise.all([
      carregarResumoAssertividadeRedacaoWebri(ctx.tenantId),
      slug || termo
        ? buscarExemplosPadraoOuro7Ri({ promptSlug: slug, termo, limite: 4 })
        : Promise.resolve([]),
    ]);

    return NextResponse.json(
      { ok: true, painel, exemplos },
      { headers: { 'Cache-Control': 'private, no-store' } },
    );
  } catch (err) {
    if (err instanceof QualificacaoAccessError) {
      return NextResponse.json({ ok: false, error: err.message }, { status: err.status });
    }
    return NextResponse.json(
      { ok: false, error: 'Erro interno ao consultar assertividade FIORIX × WebRI.' },
      { status: 500 },
    );
  }
}

export async function POST(req: Request) {
  try {
    if (!isSameOriginRequest(req)) {
      return NextResponse.json({ ok: false, error: 'Origem inválida.' }, { status: 403 });
    }
    const ctx = await requireQualificacaoAccess();

    const rawBody = await req.json().catch(() => null);
    const parsed = postSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, error: 'Parâmetros inválidos para assertividade FIORIX × WebRI.' },
        { status: 400 },
      );
    }

    if (parsed.data.action === 'comparar_protocolo') {
      const p = parsed.data;
      const webriAto: QualificacaoWebriAtoEditorDTO = {
        atoId: p.webriAto.atoId,
        matricula: p.webriAto.matricula,
        seqAto: p.webriAto.seqAto,
        compleAto: p.webriAto.compleAto ?? null,
        tipoAtoPrefix: p.webriAto.tipoAtoPrefix ?? null,
        codigoAto: p.webriAto.codigoAto,
        negocioId: p.webriAto.negocioId ?? null,
        negocioNome: p.webriAto.negocioNome ?? null,
        codigoSrei: p.webriAto.codigoSrei ?? null,
        statusRegistro: p.webriAto.statusRegistro,
        dataAto: p.webriAto.dataAto ?? null,
        dataDigitacao: p.webriAto.dataDigitacao ?? null,
        dataVersao: p.webriAto.dataVersao ?? null,
        versao: p.webriAto.versao ?? null,
        impresso: p.webriAto.impresso ?? false,
        valorAtoTotal: p.webriAto.valorAtoTotal ?? 0,
        conferido: p.webriAto.conferido ?? false,
        verificado: p.webriAto.verificado ?? false,
        registradoUsuario: p.webriAto.registradoUsuario ?? false,
        textoPuro: p.webriAto.textoPuro,
      };

      const comparacao = await registrarComparacaoMinutaWebri({
        tenantId: ctx.tenantId,
        recepcaoProcessoId: p.recepcaoProcessoId ?? null,
        numeroProtocolo: String(p.numeroProtocolo),
        matricula: p.matricula ?? String(webriAto.matricula),
        codigoAto: p.codigoAto,
        tipoAto: p.tipoAto ?? null,
        negocioNome: p.negocioNome ?? webriAto.negocioNome,
        promptSlug: p.promptSlug ?? null,
        modeloLlm: p.modeloLlm ?? null,
        linterScoreFiorix: p.linterScoreFiorix ?? null,
        textoFiorix: p.textoFiorix,
        webriAto,
      });

      const painel = await carregarResumoAssertividadeRedacaoWebri(ctx.tenantId);
      return NextResponse.json(
        { ok: true, comparacao, painel },
        { headers: { 'Cache-Control': 'private, no-store' } },
      );
    }

    // action === 'sincronizar_lote_webri'
    if (!canAcessarPainelOficial(ctx)) {
      return NextResponse.json(
        { ok: false, error: 'Ação restrita ao Oficial, Substituto ou Administrador.' },
        { status: 403 },
      );
    }

    const pendentes = await listarProtocolosPendentesAssertividadeWebri(
      ctx.tenantId,
      parsed.data.limite,
    );
    const protocolosUnicos = Array.from(
      new Set(pendentes.map((p) => Number.parseInt(p.numeroProtocolo, 10)).filter((n) => n > 0)),
    );

    if (protocolosUnicos.length === 0) {
      const painel = await carregarResumoAssertividadeRedacaoWebri(ctx.tenantId);
      return NextResponse.json({
        ok: true,
        protocolosVerificados: 0,
        comparacoesAtualizadas: 0,
        painel,
      });
    }

    const res = await consultarAtosEditorWebriLoteViaConnector({
      tenantId: ctx.tenantId,
      userId: ctx.user.id,
      protocolos: protocolosUnicos,
    });

    if (!res.ok) {
      return NextResponse.json(
        { ok: false, error: res.error || 'Connector indisponível para sincronizar atos do WebRI.' },
        { status: res.statusHttp || 503 },
      );
    }

    if (!res.data?.atosPorProtocolo) {
      return NextResponse.json(
        {
          ok: false,
          connectorUpdateRequired: true,
          error:
            'O FIORIX Connector precisa estar em v2.6.55+ para ler atos em lote do Editor WebRI.',
        },
        { status: 503 },
      );
    }

    let comparacoesAtualizadas = 0;
    for (const item of pendentes) {
      const atosWebri = res.data.atosPorProtocolo[item.numeroProtocolo];
      if (!Array.isArray(atosWebri) || atosWebri.length === 0) continue;
      const match = escolherMelhorAtoWebriParaItem(item.codigoAto, item.negocioNome, atosWebri);
      if (!match || !match.textoPuro) continue;

      await registrarComparacaoMinutaWebri({
        tenantId: ctx.tenantId,
        recepcaoProcessoId: item.recepcaoProcessoId,
        numeroProtocolo: item.numeroProtocolo,
        matricula: item.matricula ?? String(match.matricula),
        codigoAto: item.codigoAto === 'MINUTA_DOSSIE' ? match.codigoAto : item.codigoAto,
        tipoAto: item.tipoAto,
        negocioNome: item.negocioNome ?? match.negocioNome,
        promptSlug: item.promptSlug,
        modeloLlm: item.modeloLlm,
        linterScoreFiorix: item.linterScoreFiorix,
        textoFiorix: item.fiorixTexto,
        webriAto: match,
      });
      comparacoesAtualizadas += 1;
    }

    const painel = await carregarResumoAssertividadeRedacaoWebri(ctx.tenantId);
    return NextResponse.json(
      {
        ok: true,
        protocolosVerificados: protocolosUnicos.length,
        comparacoesAtualizadas,
        painel,
      },
      { headers: { 'Cache-Control': 'private, no-store' } },
    );
  } catch (err) {
    if (err instanceof QualificacaoAccessError) {
      return NextResponse.json({ ok: false, error: err.message }, { status: err.status });
    }
    return NextResponse.json(
      { ok: false, error: 'Erro interno ao processar assertividade FIORIX × WebRI.' },
      { status: 500 },
    );
  }
}
