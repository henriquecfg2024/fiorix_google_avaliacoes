import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { recordAuditLog } from '@/lib/audit';
import {
  buildAprendaMaisErrorResponse,
  handleAprendaMaisUnexpectedError,
  requireAprendaMaisSession,
} from '@/lib/aprenda-mais/http';
import {
  formatCentsBrl,
  parseMoneyInputToCents,
  parsePercentInputToPpm,
  resolveRatesForCompetencia,
  simulate7RI,
  type CompetenciaRates,
} from '@/lib/aprenda-mais/ferramentas/simulador-fiscal-7ri/taxEngine7RI';
import { simulacaoInputSchema } from '@/lib/aprenda-mais/schemas';
import { getRequestIp } from '@/lib/security/requestIp';
import { z } from 'zod';

export const dynamic = 'force-dynamic';

const saveSimulacaoBodySchema = simulacaoInputSchema.extend({
  temaId: z.string().trim().min(1).optional(),
  salvar: z.boolean().default(true),
});

const DEFAULT_JAN_2027_RATES: CompetenciaRates = {
  cbsPpm: 104_000,
  ibsUfPpm: 500,
  ibsMunPpm: 500,
  splitObrigatorio: false,
};

export async function GET() {
  try {
    const authRes = await requireAprendaMaisSession();
    if (!authRes.ok) return authRes.response;
    const { user } = authRes;

    const historico = await prisma.aprendaMaisSimulacao.findMany({
      where: { tenantId: user.tenantId, userId: user.id },
      orderBy: { criadoEm: 'desc' },
      take: 20,
      select: {
        id: true,
        temaId: true,
        ferramenta: true,
        inputs: true,
        resultado: true,
        criadoEm: true,
      },
    });

    return NextResponse.json({
      success: true,
      historico: historico.map((item) => ({
        ...item,
        criadoEm: item.criadoEm.toISOString(),
      })),
    });
  } catch (err) {
    return handleAprendaMaisUnexpectedError(err, 'GET /api/aprenda-mais/simulacoes');
  }
}

export async function POST(req: NextRequest) {
  try {
    const authRes = await requireAprendaMaisSession();
    if (!authRes.ok) return authRes.response;
    const { user } = authRes;

    const body: unknown = await req.json().catch(() => null);
    const parsed = saveSimulacaoBodySchema.safeParse(body);
    if (!parsed.success) {
      return buildAprendaMaisErrorResponse(400, 'Parâmetros inválidos para simulação.', {
        issues: parsed.error.flatten(),
      });
    }

    const totalCents = parseMoneyInputToCents(parsed.data.totalStr);
    if (totalCents === null) {
      return buildAprendaMaisErrorResponse(400, 'Valor total da guia inválido.');
    }

    const municipioCents = parsed.data.municipioStr
      ? (parseMoneyInputToCents(parsed.data.municipioStr) ?? 0n)
      : 0n;

    let oficialCents = 0n;
    if (parsed.data.rateioModo === 'POR_COLUNA') {
      const explicitOficial = parsed.data.oficialStr
        ? parseMoneyInputToCents(parsed.data.oficialStr)
        : null;
      if (explicitOficial === null) {
        return buildAprendaMaisErrorResponse(400, 'Valor da parcela do Oficial inválido.');
      }
      oficialCents = explicitOficial;
    } else {
      const pctPpm = parsed.data.percentOficialStr
        ? parsePercentInputToPpm(parsed.data.percentOficialStr)
        : 625_000;
      if (pctPpm === null) {
        return buildAprendaMaisErrorResponse(400, 'Percentual do Oficial inválido.');
      }
      oficialCents = (totalCents * BigInt(pctPpm)) / 1_000_000n;
    }

    const creditoValorCents = parseMoneyInputToCents(parsed.data.creditoStr) ?? 0n;

    const rateRows = await prisma.aprendaMaisTaxRate.findMany({
      orderBy: [{ vigenciaInicio: 'desc' }],
    });
    const compDate = new Date(`${parsed.data.competencia}T00:00:00.000Z`);
    let rates: CompetenciaRates = DEFAULT_JAN_2027_RATES;
    if (rateRows.length > 0) {
      try {
        rates = resolveRatesForCompetencia(rateRows, compDate);
      } catch {
        rates = DEFAULT_JAN_2027_RATES;
      }
    }

    const result = simulate7RI({
      totalCents,
      oficialCents,
      municipioCents,
      base: parsed.data.baseCenario,
      cobranca: parsed.data.cobrancaModo,
      creditoModo: parsed.data.creditoModo,
      creditoValorCents,
      rates,
      roundingMode: parsed.data.roundingMode,
    });

    const serializedResult = {
      totalBrl: formatCentsBrl(result.totalCents),
      oficialBrl: formatCentsBrl(result.oficialCents),
      municipioBrl: formatCentsBrl(result.municipioCents),
      repassesBrl: formatCentsBrl(result.repassesCents),
      baseTributavelBrl: formatCentsBrl(result.baseTributavelCents),
      cbsBrl: formatCentsBrl(result.taxes.cbs),
      ibsUfBrl: formatCentsBrl(result.taxes.ibsUf),
      ibsMunBrl: formatCentsBrl(result.taxes.ibsMun),
      ibsTotalBrl: formatCentsBrl(result.taxes.ibs),
      tributosTotalBrl: formatCentsBrl(result.taxes.total),
      usuarioPagaBrl: formatCentsBrl(result.usuarioPagaCents),
      caixaOficialBrl: formatCentsBrl(result.caixaOficialCents),
      protecaoSegregacaoBrl: formatCentsBrl(result.protecaoSegregacaoCents),
      splitObrigatorio: result.splitObrigatorio,
      recolherApuracaoBrl: formatCentsBrl(result.recolherApuracaoCents),
      credTotalBrl: formatCentsBrl(result.credTotalCents),
      saldoApuracaoBrl: formatCentsBrl(result.saldoApuracaoCents),
      roundingMode: result.roundingMode,
      baseCenario: result.baseCenario,
      cobranca: result.cobranca,
    };

    let simulacaoId: string | null = null;
    if (parsed.data.salvar) {
      let targetTemaId = parsed.data.temaId;
      if (targetTemaId) {
        const exists = await prisma.aprendaMaisTema.findFirst({
          where: { id: targetTemaId, tenantId: user.tenantId },
          select: { id: true },
        });
        if (!exists) targetTemaId = undefined;
      }
      if (!targetTemaId) {
        const firstTema = await prisma.aprendaMaisTema.findFirst({
          where: { tenantId: user.tenantId },
          orderBy: { criadoEm: 'asc' },
          select: { id: true },
        });
        targetTemaId = firstTema?.id;
      }

      if (targetTemaId) {
        const saved = await prisma.aprendaMaisSimulacao.create({
          data: {
            tenantId: user.tenantId,
            userId: user.id,
            temaId: targetTemaId,
            ferramenta: 'SIMULADOR_FISCAL_7RI',
            inputs: {
              totalStr: parsed.data.totalStr,
              baseCenario: parsed.data.baseCenario,
              cobrancaModo: parsed.data.cobrancaModo,
              roundingMode: parsed.data.roundingMode,
              competencia: parsed.data.competencia,
            },
            resultado: serializedResult,
          },
          select: { id: true },
        });
        simulacaoId = saved.id;

        await recordAuditLog({
          modulo: 'APRENDA_MAIS',
          acao: 'INCLUSAO',
          registroId: saved.id,
          registroDescricao: 'Simulação fiscal salva (Simulador 7º RI)',
          detalhes: {
            baseCenario: parsed.data.baseCenario,
            cobrancaModo: parsed.data.cobrancaModo,
            roundingMode: parsed.data.roundingMode,
          },
          userOverride: user,
          ipOrigem: getRequestIp(req),
        });
      }
    }

    return NextResponse.json({
      success: true,
      simulacaoId,
      resultado: serializedResult,
    });
  } catch (err) {
    if (err instanceof Error && err.message.includes('parcela')) {
      return buildAprendaMaisErrorResponse(400, err.message);
    }
    return handleAprendaMaisUnexpectedError(err, 'POST /api/aprenda-mais/simulacoes');
  }
}
