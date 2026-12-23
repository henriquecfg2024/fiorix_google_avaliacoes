import { NextResponse } from 'next/server';
import { z } from 'zod';
import { isSameOriginRequest } from '@/lib/documental/origin';
import { extrairTextoTituloSrvfilesViaConnector } from '@/lib/qualificacao-registral/connector-bridge';
import { normalizarExigencias } from '@/lib/qualificacao-registral/dossie-workspace';
import {
  QualificacaoAccessError,
  requireQualificacaoAccess,
} from '@/lib/qualificacao-registral/permissions';
import {
  analisarCumprimentoExigenciasDeterministico,
  identificarDocumentosReentrada,
} from '@/lib/qualificacao-registral/reexame-engine';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const documentoSchema = z.object({
  nomeArquivo: z.string().max(260).nullable().optional(),
  caminhoArquivo: z.string().max(600).nullable().optional(),
  isTitulo: z.boolean().optional(),
  entrada: z.number().int().min(1).max(99).nullable().optional(),
});

const reexameAssistidoSchema = z.object({
  recepcaoProcessoId: z.number().int().positive(),
  numeroProtocolo: z.string().max(32).nullable().optional(),
  exigencias: z.array(z.unknown()).min(1).max(40),
  documentos: z.array(documentoSchema).max(80).optional().default([]),
});

/**
 * Fase E — Reexame Assistido Automático (100% read-only · zero custo LLM):
 * Cruza documentos de reentrada no `SRVFILES` contra as exigências pendentes da
 * Nota Devolutiva e devolve sugestões estritamente para o Bloco Interno.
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
    const parsed = reexameAssistidoSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, error: 'Parâmetros inválidos para análise de reexame.' },
        { status: 400, headers: { 'Cache-Control': 'no-store' } },
      );
    }

    const data = parsed.data;
    const exigencias = normalizarExigencias(data.exigencias);
    const exigenciasPendentes = exigencias.filter(
      (e) => (e.statusReexame ?? 'PENDENTE') === 'PENDENTE',
    );
    if (exigenciasPendentes.length === 0) {
      return NextResponse.json(
        {
          ok: true,
          resultado: {
            analisadoEm: new Date().toISOString(),
            documentosAnalisados: 0,
            novosDocumentosDetectados: 0,
            maiorEntradaDetectada: 1,
            sugestoes: [],
            resumoContagem: {
              cumpridasProvaveis: 0,
              parciaisConferir: 0,
              pendentesSemEvidencia: 0,
            },
            modeloLlm: null,
            avisos: ['Nenhuma exigência pendente para reexame.'],
          },
        },
        { status: 200, headers: { 'Cache-Control': 'no-store' } },
      );
    }

    const { maiorEntrada, documentosPriorizados } = identificarDocumentosReentrada(
      data.documentos.map((d) => ({
        nomeArquivo: d.nomeArquivo ?? null,
        caminhoArquivo: d.caminhoArquivo ?? null,
        isTitulo: d.isTitulo,
        entrada: d.entrada ?? null,
      })),
      3,
    );

    const avisos: string[] = [];
    const textosDocumentos: Array<{ nomeArquivo: string; entrada: number; texto: string }> = [];

    if (documentosPriorizados.length > 0 || data.numeroProtocolo) {
      const srvRes = await extrairTextoTituloSrvfilesViaConnector({
        tenantId: ctx.tenantId,
        userId: ctx.user.id,
        numeroProtocolo: data.numeroProtocolo ?? null,
        caminhosPreferenciais: documentosPriorizados.map((d) => ({
          nomeArquivo: d.nomeArquivo,
          caminhoArquivo: d.caminhoArquivo,
          isTitulo: d.isTitulo,
        })),
        maxDocs: 3,
        maxPaginasPrincipal: 8,
        maxPaginasAnexo: 4,
        maxCharsPorDoc: 16_000,
      }).catch((err: unknown) => ({
        ok: false,
        statusHttp: 503,
        connectorId: null,
        data: null,
        error: err instanceof Error ? err.message : 'Falha ao consultar SRVFILES via Connector.',
      }));

      if (srvRes.ok && srvRes.data?.documentos) {
        for (const doc of srvRes.data.documentos) {
          if (doc.metodoExtracao === 'erro') {
            if (doc.erro) avisos.push(`${doc.nomeArquivo}: ${doc.erro}`);
            continue;
          }
          const matchedMeta = documentosPriorizados.find(
            (p) => p.nomeArquivo.toLowerCase() === doc.nomeArquivo.toLowerCase(),
          );
          textosDocumentos.push({
            nomeArquivo: doc.nomeArquivo,
            entrada: matchedMeta?.entrada ?? 1,
            texto: doc.texto || '',
          });
        }
      } else if (srvRes.error) {
        avisos.push(`SRVFILES: ${srvRes.error.slice(0, 140)}`);
      }
    } else {
      avisos.push('Nenhum anexo PDF/DOCX listado neste protocolo para análise de reexame.');
    }

    const resultado = analisarCumprimentoExigenciasDeterministico({
      exigencias,
      textosDocumentos,
      maiorEntrada,
      avisos,
    });

    return NextResponse.json(
      { ok: true, resultado },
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
      { ok: false, error: 'Erro interno na análise assistida de reexame.' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
