import { describe, expect, it } from 'vitest';
import {
  calcTaxes,
  formatCentsBrl,
  formatPpmPercent,
  mulPpmRound,
  resolveRatesForCompetencia,
  roundLeiSp11331FromScale5,
  simulate7RI,
  sumColunasTabelaSP,
  taxScenario,
  type CompetenciaRates,
  type TaxRateRow,
} from '@/lib/aprenda-mais/ferramentas/simulador-fiscal-7ri/taxEngine7RI';
import {
  moneyStringSchema,
  parseMoneyInputToCents,
  parsePercentInputToPpm,
  percentStringSchema,
  simulacaoInputSchema,
} from '@/lib/aprenda-mais/schemas';

const RATES_TRANSICAO_2027: CompetenciaRates = {
  cbsPpm: 104_000, // 10,4%
  ibsUfPpm: 500, // 0,05%
  ibsMunPpm: 500, // 0,05%
  splitObrigatorio: false,
};

const RATES_COMUNICADO_2027: CompetenciaRates = {
  cbsPpm: 105_000, // 10,5%
  ibsUfPpm: 500, // 0,05%
  ibsMunPpm: 500, // 0,05%
  splitObrigatorio: false,
};

describe('taxEngine7RI — SPEC §8.2 e Adendo ANOREG/SP 11/12/2026', () => {
  it('reproduz exatamente a guia de R$ 5.000,00 (62,5% Oficial, LIQUIDA, POR_FORA, jan/2027)', () => {
    const res = simulate7RI({
      totalCents: 500_000n,
      oficialCents: 312_500n,
      base: 'LIQUIDA',
      cobranca: 'POR_FORA',
      creditoModo: 'COMPRAS',
      creditoValorCents: 12_000n, // R$ 120,00
      rates: RATES_TRANSICAO_2027,
      roundingMode: 'ROUND_HALF_UP',
    });

    expect(res.repassesCents).toBe(187_500n); // R$ 1.875,00
    expect(res.baseTributavelCents).toBe(312_500n); // R$ 3.125,00
    expect(res.taxes.cbs).toBe(32_500n); // R$ 325,00
    expect(res.taxes.ibsUf).toBe(156n); // R$ 1,56
    expect(res.taxes.ibsMun).toBe(156n); // R$ 1,56
    expect(res.taxes.ibs).toBe(312n); // R$ 3,12
    expect(res.taxes.total).toBe(32_812n); // R$ 328,12
    expect(res.recolherApuracaoCents).toBe(32_812n);
    expect(res.splitObrigatorio).toBe(false);
    expect(res.splitRetidoCents).toBe(0n);
    expect(res.usuarioPagaCents).toBe(532_812n); // R$ 5.328,12
    expect(res.caixaOficialCents).toBe(312_500n); // R$ 3.125,00
    expect(res.protecaoSegregacaoCents).toBe(19_688n); // R$ 196,88
    expect(res.tributoSobreRepassesCents).toBe(19_688n);

    // Créditos compras R$ 120,00 → CBS 12,48 + IBS 0,12 = 12,60 → saldo R$ 315,52
    expect(res.credIsEstimativa).toBe(true);
    expect(res.credCbsCents).toBe(1_248n);
    expect(res.credIbsCents).toBe(12n);
    expect(res.credTotalCents).toBe(1_260n);
    expect(res.saldoApuracaoCents).toBe(31_552n); // R$ 315,52
  });

  it('reproduz exatamente o modo ABSORVIDO na guia de R$ 5.000,00 (base R$ 2.828,06)', () => {
    const res = simulate7RI({
      totalCents: 500_000n,
      oficialCents: 312_500n,
      base: 'LIQUIDA',
      cobranca: 'ABSORVIDO',
      creditoModo: 'APROPRIADO',
      creditoValorCents: 5_000n,
      rates: RATES_TRANSICAO_2027,
      roundingMode: 'ROUND_HALF_UP',
    });

    expect(res.baseTributavelCents).toBe(282_806n); // R$ 2.828,06
    expect(res.taxes.cbs).toBe(29_412n); // R$ 294,12
    expect(res.taxes.ibsUf).toBe(141n); // R$ 1,41
    expect(res.taxes.ibsMun).toBe(141n); // R$ 1,41
    expect(res.baseTributavelCents + res.taxes.total).toBe(312_500n);
    expect(res.caixaOficialCents).toBe(282_806n);
    expect(res.credIsEstimativa).toBe(false);
    expect(res.credCbsCents).toBe(5_000n);
    expect(res.saldoApuracaoCents).toBe(res.taxes.total - 5_000n);
  });

  it('garante fechamento exato base + tributos = parcela de 0 a R$ 2.000,00 em passos de 7 centavos (ambos modos de arredondamento)', () => {
    for (const mode of ['LEI_SP_11331_3A_CASA', 'ROUND_HALF_UP'] as const) {
      for (let p = 0n; p <= 200_000n; p += 7n) {
        const res = taxScenario(p, 'ABSORVIDO', RATES_TRANSICAO_2027, mode);
        expect(res.base + res.taxes.total).toBe(p);
      }
    }
  });

  it('aplica a regra oficial da 3ª casa decimal da Lei SP 11.331/02 (ANOREG/SP 11/12/2026)', () => {
    // Exemplos literais do comunicado: 2,34556 -> 2,34 e 2,34656 -> 2,35
    expect(roundLeiSp11331FromScale5(234_556n)).toBe(234n);
    expect(roundLeiSp11331FromScale5(234_656n)).toBe(235n);

    // IBS abaixo de R$ 0,01: 0,1% (500 ppm UF + 500 ppm Mun) sobre R$ 10,00 (1000 cents):
    // cada fração = 1000 * 500 / 1_000_000 = 0,5 centavo (3ª casa = 5 -> arredonda para R$ 0,00!)
    const ibsBaixo = calcTaxes(1_000n, RATES_COMUNICADO_2027, 'LEI_SP_11331_3A_CASA');
    expect(ibsBaixo.ibsUf).toBe(0n);
    expect(ibsBaixo.ibsMun).toBe(0n);
    expect(ibsBaixo.cbs).toBe(105n); // 10,5% de R$ 10,00 = R$ 1,05

    // Comparação direta com ROUND_HALF_UP no mesmo caso (0,5 centavo sobe para R$ 0,01)
    const ibsHalfUp = calcTaxes(1_000n, RATES_COMUNICADO_2027, 'ROUND_HALF_UP');
    expect(ibsHalfUp.ibsUf).toBe(1n);
    expect(ibsHalfUp.ibsMun).toBe(1n);
  });

  it('calcula o cenário TABELA_SP_EXCETO_MUNICIPIO e BRUTA com todas as rubricas 2027', () => {
    const cols = sumColunasTabelaSP({
      registrador: 300_000n,
      estado: 60_000n,
      sefaz: 40_000n,
      tribunalJustica: 30_000n,
      ministerioPublico: 10_000n,
      fundoRegCivil: 30_000n,
      santaCasa: 10_000n,
      municipio: 20_000n,
    });
    expect(cols.totalCents).toBe(500_000n);
    expect(cols.baseExcetoMunicipioCents).toBe(480_000n);

    const resExcetoMun = simulate7RI({
      totalCents: cols.totalCents,
      oficialCents: cols.oficialCents,
      municipioCents: cols.municipioCents,
      base: 'TABELA_SP_EXCETO_MUNICIPIO',
      cobranca: 'POR_FORA',
      creditoModo: 'APROPRIADO',
      creditoValorCents: 0n,
      rates: RATES_COMUNICADO_2027,
      roundingMode: 'LEI_SP_11331_3A_CASA',
    });
    expect(resExcetoMun.baseTributavelCents).toBe(480_000n);
    expect(resExcetoMun.protecaoSegregacaoCents).toBeGreaterThan(0n);

    const resBruta = simulate7RI({
      totalCents: cols.totalCents,
      oficialCents: cols.oficialCents,
      municipioCents: cols.municipioCents,
      base: 'BRUTA',
      cobranca: 'POR_FORA',
      creditoModo: 'APROPRIADO',
      creditoValorCents: 0n,
      rates: RATES_COMUNICADO_2027,
    });
    expect(resBruta.baseTributavelCents).toBe(500_000n);
    expect(resBruta.protecaoSegregacaoCents).toBe(0n);
  });

  it('trata bordas (zero, 1 centavo, 100% Oficial, split ativo) e rejeita entradas inválidas', () => {
    const zero = simulate7RI({
      totalCents: 0n,
      oficialCents: 0n,
      base: 'LIQUIDA',
      cobranca: 'POR_FORA',
      creditoModo: 'APROPRIADO',
      creditoValorCents: 0n,
      rates: RATES_TRANSICAO_2027,
    });
    expect(zero.taxes.total).toBe(0n);

    const oneCent = simulate7RI({
      totalCents: 1n,
      oficialCents: 1n,
      base: 'LIQUIDA',
      cobranca: 'POR_FORA',
      creditoModo: 'APROPRIADO',
      creditoValorCents: 0n,
      rates: RATES_TRANSICAO_2027,
    });
    expect(oneCent.usuarioPagaCents).toBe(1n);

    const fullOficialWithSplit = simulate7RI({
      totalCents: 100_000n,
      oficialCents: 100_000n,
      base: 'LIQUIDA',
      cobranca: 'POR_FORA',
      creditoModo: 'APROPRIADO',
      creditoValorCents: 0n,
      rates: { ...RATES_TRANSICAO_2027, splitObrigatorio: true },
    });
    expect(fullOficialWithSplit.repassesCents).toBe(0n);
    expect(fullOficialWithSplit.splitObrigatorio).toBe(true);
    expect(fullOficialWithSplit.splitRetidoCents).toBe(fullOficialWithSplit.taxes.total);
    expect(fullOficialWithSplit.recolherApuracaoCents).toBe(0n);

    // Erros explícitos do motor
    expect(() =>
      simulate7RI({
        totalCents: 100n,
        oficialCents: 200n,
        base: 'LIQUIDA',
        cobranca: 'POR_FORA',
        creditoModo: 'APROPRIADO',
        creditoValorCents: 0n,
        rates: RATES_TRANSICAO_2027,
      })
    ).toThrow(/Oficial/);

    expect(() =>
      simulate7RI({
        totalCents: -1n,
        oficialCents: 0n,
        base: 'LIQUIDA',
        cobranca: 'POR_FORA',
        creditoModo: 'APROPRIADO',
        creditoValorCents: 0n,
        rates: RATES_TRANSICAO_2027,
      })
    ).toThrow(/limites/);

    expect(() =>
      simulate7RI({
        totalCents: 100n,
        oficialCents: 50n,
        municipioCents: 200n,
        base: 'TABELA_SP_EXCETO_MUNICIPIO',
        cobranca: 'POR_FORA',
        creditoModo: 'APROPRIADO',
        creditoValorCents: 0n,
        rates: RATES_TRANSICAO_2027,
      })
    ).toThrow(/Município/);

    expect(() =>
      simulate7RI({
        totalCents: 100n,
        oficialCents: 80n,
        municipioCents: 50n,
        base: 'TABELA_SP_EXCETO_MUNICIPIO',
        cobranca: 'POR_FORA',
        creditoModo: 'APROPRIADO',
        creditoValorCents: 0n,
        rates: RATES_TRANSICAO_2027,
      })
    ).toThrow(/soma/);

    expect(() =>
      simulate7RI({
        totalCents: 100n,
        oficialCents: 50n,
        base: 'LIQUIDA',
        cobranca: 'POR_FORA',
        creditoModo: 'APROPRIADO',
        creditoValorCents: -1n,
        rates: RATES_TRANSICAO_2027,
      })
    ).toThrow(/créditos/);
  });

  it('resolve alíquotas por competência e falha sem vigência; valida Zod e formatadores', () => {
    const rows: TaxRateRow[] = [
      {
        tributo: 'CBS',
        aliquotaPpm: 104_000,
        vigenciaInicio: new Date('2027-01-01T00:00:00.000Z'),
        vigenciaFim: new Date('2027-12-31T23:59:59.000Z'),
        splitObrigatorio: false,
      },
      {
        tributo: 'IBS_UF',
        aliquotaPpm: 500,
        vigenciaInicio: new Date('2027-01-01T00:00:00.000Z'),
        vigenciaFim: null,
        splitObrigatorio: false,
      },
      {
        tributo: 'IBS_MUN',
        aliquotaPpm: 500,
        vigenciaInicio: new Date('2027-01-01T00:00:00.000Z'),
        vigenciaFim: null,
        splitObrigatorio: false,
      },
    ];
    expect(resolveRatesForCompetencia(rows, new Date('2027-01-15T12:00:00.000Z'))).toEqual(
      RATES_TRANSICAO_2027
    );
    expect(() => resolveRatesForCompetencia(rows, new Date('2026-12-15T12:00:00.000Z'))).toThrow(
      /não encontradas/
    );

    expect(parseMoneyInputToCents('R$ 5.000,00')).toBe(500_000n);
    expect(parseMoneyInputToCents('120.50')).toBe(12_050n);
    expect(parseMoneyInputToCents('100000000,00')).toBe(10_000_000_000n);
    expect(parseMoneyInputToCents('100000000,01')).toBeNull();
    expect(parseMoneyInputToCents('abc')).toBeNull();
    expect(parseMoneyInputToCents('=1+1')).toBeNull();

    expect(parsePercentInputToPpm('62,5')).toBe(625_000);
    expect(parsePercentInputToPpm('100%')).toBe(1_000_000);
    expect(parsePercentInputToPpm('100,01')).toBeNull();
    expect(parsePercentInputToPpm('abc')).toBeNull();

    expect(moneyStringSchema.safeParse('abc').success).toBe(false);
    expect(moneyStringSchema.safeParse('=1+1').success).toBe(false);
    expect(moneyStringSchema.safeParse('150000000,00').success).toBe(false);
    expect(percentStringSchema.safeParse('105').success).toBe(false);
    expect(
      simulacaoInputSchema.safeParse({
        totalStr: '5.000,00',
        percentOficialStr: '62,5',
        rateioModo: 'ESTIMATIVA',
        baseCenario: 'TABELA_SP_EXCETO_MUNICIPIO',
        cobrancaModo: 'POR_FORA',
        creditoModo: 'COMPRAS',
        creditoStr: '120,00',
      }).success
    ).toBe(true);

    expect(mulPpmRound(500_000n, 625_000)).toBe(312_500n);
    expect(formatCentsBrl(312_500n)).toBe('R$ 3.125,00');
    expect(formatCentsBrl(-1_260n)).toBe('-R$ 12,60');
    expect(formatPpmPercent(104_000)).toContain('10,4%');
  });
});
