import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { recordAuditLog } from '@/lib/audit';
import { canReadAllDepartments } from '@/lib/aprenda-mais/access';
import {
  canReadTemaByDepartment,
  listActiveDepartamentosForTenant,
  matchUserDepartamento,
} from '@/lib/aprenda-mais/departamentos';
import {
  answerFromDeterministicFaq,
  type FaqCandidate,
  type NormaRef,
} from '@/lib/aprenda-mais/faq-engine';
import {
  buildAprendaMaisErrorResponse,
  handleAprendaMaisUnexpectedError,
  requireAprendaMaisSession,
} from '@/lib/aprenda-mais/http';
import { assistentePerguntaSchema } from '@/lib/aprenda-mais/schemas';
import { checkRateLimit } from '@/lib/security/rate-limit';
import { getRequestIp } from '@/lib/security/requestIp';
import type { CompetenciaRates } from '@/lib/aprenda-mais/ferramentas/simulador-fiscal-7ri/taxEngine7RI';

export const dynamic = 'force-dynamic';

function extractRatesFromRows(
  rows: Array<{ tributo: string; aliquotaPpm: number; splitObrigatorio: boolean }>
): CompetenciaRates | undefined {
  if (rows.length === 0) return undefined;
  const cbs = rows.find((r) => r.tributo === 'CBS')?.aliquotaPpm ?? 104_000;
  const ibsUf = rows.find((r) => r.tributo === 'IBS_UF')?.aliquotaPpm ?? 500;
  const ibsMun = rows.find((r) => r.tributo === 'IBS_MUN')?.aliquotaPpm ?? 500;
  const splitObrigatorio = rows.some((r) => r.splitObrigatorio);
  return { cbsPpm: cbs, ibsUfPpm: ibsUf, ibsMunPpm: ibsMun, splitObrigatorio };
}

export async function POST(req: NextRequest) {
  try {
    const authRes = await requireAprendaMaisSession();
    if (!authRes.ok) return authRes.response;
    const { user } = authRes;

    const rl = checkRateLimit(`aprenda-mais-assistente:${user.id}`, {
      windowMs: 60_000,
      max: 10,
    });
    if (!rl.ok) {
      const retryAfterSec = Math.max(1, Math.ceil((rl.retryAfterMs ?? 60_000) / 1000));
      return NextResponse.json(
        {
          success: false,
          error: 'Limite de perguntas atingido (10 por minuto). Aguarde alguns instantes.',
        },
        { status: 429, headers: { 'Retry-After': String(retryAfterSec) } }
      );
    }

    const body: unknown = await req.json().catch(() => null);
    const parsed = assistentePerguntaSchema.safeParse(body);
    if (!parsed.success) {
      return buildAprendaMaisErrorResponse(400, 'Pergunta inválida para o tira-dúvidas.', {
        issues: parsed.error.flatten(),
      });
    }

    const departamentos = await listActiveDepartamentosForTenant(user.tenantId);
    const userDept = matchUserDepartamento(user.departamento, departamentos);
    const crossDept = canReadAllDepartments(user.role);

    const temas = await prisma.aprendaMaisTema.findMany({
      where: {
        tenantId: user.tenantId,
        status: 'PUBLICADO',
        ...(parsed.data.temaId ? { id: parsed.data.temaId } : {}),
      },
      include: {
        faqs: true,
        normas: {
          include: {
            norma: {
              select: { id: true, titulo: true, fonteUrl: true, status: true },
            },
          },
        },
      },
    });

    if (parsed.data.temaId && temas.length === 0) {
      return buildAprendaMaisErrorResponse(404, 'Tema não encontrado para consulta.');
    }

    const allowedTemas = temas.filter((t) =>
      canReadTemaByDepartment({
        temaDepartamentoIds: t.departamentoIds,
        userDepartamentoId: userDept?.id ?? null,
        canCrossDepartments: crossDept,
      })
    );

    if (parsed.data.temaId && allowedTemas.length === 0) {
      return buildAprendaMaisErrorResponse(403, 'Sem acesso ao tema solicitado.');
    }

    const faqs: FaqCandidate[] = allowedTemas.flatMap((t) =>
      t.faqs.map((f) => ({
        id: f.id,
        slug: f.slug,
        pergunta: f.pergunta,
        palavrasChave: f.palavrasChave,
        resumoPratico: f.resumoPratico,
        normaIds: f.normaIds,
        exemploTipo: f.exemploTipo,
      }))
    );

    const normasMap = new Map<string, NormaRef>();
    for (const t of allowedTemas) {
      for (const tn of t.normas) {
        normasMap.set(tn.norma.id, tn.norma);
      }
    }

    const rateRows = await prisma.aprendaMaisTaxRate.findMany({
      orderBy: [{ vigenciaInicio: 'desc' }],
      take: 6,
    });

    const answer = answerFromDeterministicFaq({
      pergunta: parsed.data.pergunta,
      faqs,
      normasDisponiveis: Array.from(normasMap.values()),
      rates: extractRatesFromRows(rateRows),
    });

    // Persiste exclusivamente hash SHA-256 da pergunta mascarada e métricas — jamais texto bruto do prompt.
    await recordAuditLog({
      modulo: 'APRENDA_MAIS',
      acao: 'CONSULTA_LGPD',
      registroId: parsed.data.temaId ?? null,
      registroDescricao: 'Tira-dúvidas determinístico (somente hash)',
      detalhes: {
        perguntaHash: answer.perguntaHash,
        encontrouBase: answer.encontrouBase,
        mascarouDados: answer.mascarouDados,
        faqId: answer.faqId,
      },
      userOverride: user,
      ipOrigem: getRequestIp(req),
    });

    return NextResponse.json({ success: true, resposta: answer });
  } catch (err) {
    return handleAprendaMaisUnexpectedError(err, 'POST /api/aprenda-mais/assistente');
  }
}
