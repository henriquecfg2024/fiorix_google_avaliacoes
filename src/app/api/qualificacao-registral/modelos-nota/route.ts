import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { isSameOriginRequest } from '@/lib/documental/origin';
import { sanitizeNomeUsuario } from '@/lib/qualificacao-registral/dossie-server';
import {
  canCurarModelosNota,
  listarModelosNotaTenant,
  serializeModeloNota,
} from '@/lib/qualificacao-registral/modelos-nota-server';
import {
  QualificacaoAccessError,
  requireQualificacaoAccess,
} from '@/lib/qualificacao-registral/permissions';
import { listarNormasRadarQualificacao } from '@/lib/qualificacao-registral/radar-bridge';

export const dynamic = 'force-dynamic';

const fatorEnum = z.enum([
  'DISPONIBILIDADE',
  'CONTINUIDADE',
  'ESPECIALIDADE',
  'QUALIFICACAO_REPRESENTACAO',
  'FISCAL_TRIBUTARIO',
  'FORMALIDADE',
]);

const statusCuradoriaEnum = z.enum(['VIGENTE', 'REVISAO_PENDENTE', 'ARQUIVADO']);

const registrarUsoSchema = z.object({
  action: z.literal('registrar_uso'),
  id: z.string().trim().min(1).max(64),
});

const criarModeloSchema = z.object({
  action: z.literal('criar').optional(),
  codigo: z
    .string()
    .trim()
    .min(2)
    .max(24)
    .transform((v) => v.toUpperCase().replace(/[^A-Z0-9_-]/g, '')),
  fator: fatorEnum,
  titulo: z.string().trim().min(3).max(200),
  descricao: z.string().trim().min(5).max(4000),
  baseLegal: z.string().trim().max(400).optional().default(''),
  conferirVigencia: z.boolean().optional().default(true),
  normaRadarId: z.string().trim().max(64).nullable().optional(),
  statusCuradoria: statusCuradoriaEnum.optional().default('VIGENTE'),
});

const atualizarModeloSchema = z.object({
  id: z.string().trim().min(1).max(64),
  codigo: z
    .string()
    .trim()
    .min(2)
    .max(24)
    .transform((v) => v.toUpperCase().replace(/[^A-Z0-9_-]/g, ''))
    .optional(),
  fator: fatorEnum.optional(),
  titulo: z.string().trim().min(3).max(200).optional(),
  descricao: z.string().trim().min(5).max(4000).optional(),
  baseLegal: z.string().trim().max(400).optional(),
  conferirVigencia: z.boolean().optional(),
  normaRadarId: z.string().trim().max(64).nullable().optional(),
  statusCuradoria: statusCuradoriaEnum.optional(),
  ativo: z.boolean().optional(),
  reconfirmarVigencia: z.boolean().optional(),
});

const normaSelect = {
  id: true,
  tipo: true,
  numero: true,
  ano: true,
  titulo: true,
  status: true,
  hashConteudo: true,
  fonteUrl: true,
} as const;

export async function GET(req: Request) {
  try {
    const ctx = await requireQualificacaoAccess('/qualificacao-registral/modelos-nota');
    const url = new URL(req.url);
    const incluirArquivados = url.searchParams.get('incluirArquivados') === '1';

    const [modelos, normasRadar] = await Promise.all([
      listarModelosNotaTenant(ctx.tenantId, { incluirArquivados }),
      listarNormasRadarQualificacao(),
    ]);

    return NextResponse.json(
      {
        ok: true,
        modelos,
        normasRadar,
        canCurar: canCurarModelosNota(ctx),
      },
      { status: 200 },
    );
  } catch (err) {
    if (err instanceof QualificacaoAccessError) {
      return NextResponse.json({ ok: false, error: err.message }, { status: err.status });
    }
    return NextResponse.json(
      { ok: false, error: 'Erro ao carregar a biblioteca de modelos de Nota Devolutiva.' },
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

    // Registro leve de uso (permitido a qualquer escrevente autorizado na Mesa)
    if (rawBody && typeof rawBody === 'object' && (rawBody as { action?: unknown }).action === 'registrar_uso') {
      const parsedUso = registrarUsoSchema.safeParse(rawBody);
      if (!parsedUso.success) {
        return NextResponse.json({ ok: false, error: 'ID de modelo inválido.' }, { status: 400 });
      }
      const updated = await prisma.fiorixQualificacaoModeloNota.updateMany({
        where: { id: parsedUso.data.id, tenantId: ctx.tenantId },
        data: { vezesUsada: { increment: 1 } },
      });
      if (updated.count === 0) {
        return NextResponse.json({ ok: false, error: 'Modelo não encontrado.' }, { status: 404 });
      }
      return NextResponse.json({ ok: true }, { status: 200 });
    }

    // Criação exige curadoria (MASTER, ADMIN, SUBSTITUTO ou outorga registral ativa)
    if (!canCurarModelosNota(ctx)) {
      return NextResponse.json(
        {
          ok: false,
          error:
            'Apenas curadores (ADMIN, SUBSTITUTO, MASTER ou escrevente com outorga registral) podem criar modelos de Nota Devolutiva.',
        },
        { status: 403 },
      );
    }

    const parsed = criarModeloSchema.safeParse(rawBody);
    if (!parsed.success || !parsed.data.codigo) {
      return NextResponse.json(
        { ok: false, error: 'Verifique os campos obrigatórios (código, fator, título e redação).' },
        { status: 400 },
      );
    }

    const data = parsed.data;
    let normaRadarId: string | null = null;
    let normaHashValidado: string | null = null;

    if (data.normaRadarId) {
      const norma = await prisma.aprendaMaisNorma.findUnique({
        where: { id: data.normaRadarId },
        select: { id: true, hashConteudo: true },
      });
      if (!norma) {
        return NextResponse.json(
          { ok: false, error: 'Norma do Radar selecionada não encontrada.' },
          { status: 404 },
        );
      }
      normaRadarId = norma.id;
      normaHashValidado = norma.hashConteudo;
    }

    const userNome = sanitizeNomeUsuario(ctx.user);
    const created = await prisma.fiorixQualificacaoModeloNota.create({
      data: {
        tenantId: ctx.tenantId,
        codigo: data.codigo,
        fator: data.fator,
        titulo: data.titulo,
        descricao: data.descricao,
        baseLegal: data.baseLegal,
        conferirVigencia: data.conferirVigencia,
        normaRadarId,
        normaHashValidado,
        statusCuradoria: data.statusCuradoria,
        curadoPorId: ctx.user.id,
        curadoPorNome: userNome,
        curadoEm: new Date(),
        ativo: data.statusCuradoria !== 'ARQUIVADO',
      },
      include: { normaRadar: { select: normaSelect } },
    });

    return NextResponse.json({ ok: true, modelo: serializeModeloNota(created) }, { status: 201 });
  } catch (err) {
    if (err instanceof QualificacaoAccessError) {
      return NextResponse.json({ ok: false, error: err.message }, { status: err.status });
    }
    const code = (err as { code?: string })?.code;
    if (code === 'P2002') {
      return NextResponse.json(
        { ok: false, error: 'Já existe um modelo com esse código nesta serventia.' },
        { status: 409 },
      );
    }
    return NextResponse.json(
      { ok: false, error: 'Erro interno ao salvar modelo de Nota Devolutiva.' },
      { status: 500 },
    );
  }
}

export async function PATCH(req: Request) {
  try {
    if (!isSameOriginRequest(req)) {
      return NextResponse.json({ ok: false, error: 'Origem inválida.' }, { status: 403 });
    }
    const ctx = await requireQualificacaoAccess('/qualificacao-registral/modelos-nota');
    if (!canCurarModelosNota(ctx)) {
      return NextResponse.json(
        {
          ok: false,
          error:
            'Apenas curadores (ADMIN, SUBSTITUTO, MASTER ou escrevente com outorga registral) podem editar modelos de Nota Devolutiva.',
        },
        { status: 403 },
      );
    }

    const rawBody = await req.json().catch(() => null);
    const parsed = atualizarModeloSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, error: 'Parâmetros inválidos para atualização do modelo.' },
        { status: 400 },
      );
    }

    const data = parsed.data;
    const existing = await prisma.fiorixQualificacaoModeloNota.findFirst({
      where: { id: data.id, tenantId: ctx.tenantId },
    });
    if (!existing) {
      return NextResponse.json({ ok: false, error: 'Modelo não encontrado.' }, { status: 404 });
    }

    const nextNormaId =
      data.normaRadarId !== undefined ? data.normaRadarId : existing.normaRadarId;
    let nextNormaHash = existing.normaHashValidado;

    if (data.normaRadarId === null) {
      nextNormaHash = null;
    } else if (
      nextNormaId &&
      (data.normaRadarId !== undefined || data.reconfirmarVigencia === true)
    ) {
      const norma = await prisma.aprendaMaisNorma.findUnique({
        where: { id: nextNormaId },
        select: { id: true, hashConteudo: true },
      });
      if (!norma) {
        return NextResponse.json(
          { ok: false, error: 'Norma do Radar selecionada não encontrada.' },
          { status: 404 },
        );
      }
      nextNormaHash = norma.hashConteudo;
    }

    const userNome = sanitizeNomeUsuario(ctx.user);
    const nextStatus = data.reconfirmarVigencia
      ? 'VIGENTE'
      : (data.statusCuradoria ?? existing.statusCuradoria);
    const nextAtivo =
      data.ativo !== undefined
        ? data.ativo
        : nextStatus === 'ARQUIVADO'
        ? false
        : existing.ativo;

    const updated = await prisma.fiorixQualificacaoModeloNota.update({
      where: { id: existing.id },
      data: {
        ...(data.codigo !== undefined ? { codigo: data.codigo } : {}),
        ...(data.fator !== undefined ? { fator: data.fator } : {}),
        ...(data.titulo !== undefined ? { titulo: data.titulo } : {}),
        ...(data.descricao !== undefined ? { descricao: data.descricao } : {}),
        ...(data.baseLegal !== undefined ? { baseLegal: data.baseLegal } : {}),
        ...(data.conferirVigencia !== undefined
          ? { conferirVigencia: data.conferirVigencia }
          : {}),
        normaRadarId: nextNormaId,
        normaHashValidado: nextNormaHash,
        statusCuradoria: nextStatus,
        ativo: nextAtivo,
        curadoPorId: ctx.user.id,
        curadoPorNome: userNome,
        curadoEm: new Date(),
      },
      include: { normaRadar: { select: normaSelect } },
    });

    return NextResponse.json({ ok: true, modelo: serializeModeloNota(updated) }, { status: 200 });
  } catch (err) {
    if (err instanceof QualificacaoAccessError) {
      return NextResponse.json({ ok: false, error: err.message }, { status: err.status });
    }
    const code = (err as { code?: string })?.code;
    if (code === 'P2002') {
      return NextResponse.json(
        { ok: false, error: 'Já existe um modelo com esse código nesta serventia.' },
        { status: 409 },
      );
    }
    return NextResponse.json(
      { ok: false, error: 'Erro interno ao atualizar modelo de Nota Devolutiva.' },
      { status: 500 },
    );
  }
}
