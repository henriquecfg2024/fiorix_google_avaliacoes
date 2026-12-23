import { describe, expect, it } from 'vitest';
import {
  anonimizarTextoAtoWebri7Ri,
  compararMinutaFiorixComWebri,
  contemPiiResiduo,
  resolverSlugParaNegocioWebri,
  type PromptCatalogRef7Ri,
} from '@/lib/qualificacao-registral/atos-webri-padrao-ouro-engine';

const SAMPLE_CATALOG: PromptCatalogRef7Ri[] = [
  {
    slug: '00-compra-e-venda',
    tipoAto: 'REGISTRO',
    codigoItn004: '2.02.01.008',
    nomeModelo: 'Compra e Venda',
    webriPkIds: [],
  },
  {
    slug: '01-alteracao-cadastro-contribuintes',
    tipoAto: 'AVERBACAO',
    codigoItn004: '2.09.01.001',
    nomeModelo: 'Alteração de cadastro do imóvel',
    webriPkIds: [],
  },
  {
    slug: '02b-alteracao-do-logradouro',
    tipoAto: 'AVERBACAO',
    codigoItn004: null,
    nomeModelo: 'Alteração do logradouro',
    webriPkIds: [177],
  },
  {
    slug: '14-alienacao-fiduciaria',
    tipoAto: 'REGISTRO',
    codigoItn004: '2.04.01.001',
    nomeModelo: 'Alienação fiduciária',
    webriPkIds: [],
  },
  {
    slug: '15-extincao-alienacao-fiduciaria',
    tipoAto: 'AVERBACAO',
    codigoItn004: '2.04.04.001',
    nomeModelo: 'Extinção de alienação fiduciária',
    webriPkIds: [],
  },
  {
    slug: '17-extincao-de-hipoteca',
    tipoAto: 'AVERBACAO',
    codigoItn004: '2.04.04.003',
    nomeModelo: 'Extinção de hipoteca',
    webriPkIds: [],
  },
  {
    slug: '23-partilha-por-obito',
    tipoAto: 'REGISTRO',
    codigoItn004: '2.02.05.001',
    nomeModelo: 'Partilha por óbito',
    webriPkIds: [],
  },
];

describe('atos-webri-padrao-ouro-engine (Fase B)', () => {
  it('anonimiza Compra e Venda real preservando linguagem registral e zero PII', () => {
    const raw = `R. 06, em 17 de dezembro de 2026- (PRENOTAÇÃO n° 652.756 de 08/12/2026).

Pelo instrumento particular de 16/11/2026, na forma da lei 4.380/64, CAIXA ECONÔMICA FEDERAL - CEF, CNPJ/MF nº 00.360.305/0001-04, já qualificada, VENDEU a VINICIUS QUEIROS MONTEIRO, brasileiro, divorciado, proprietário, RG nº 04981054408-SSP/SP e CPF/MF nº 418.555.958-50, residente nesta Capital na rua Doutor Luis Carlos, nº 1205, o imóvel matriculado sob nº 247572 (CNM 124594.2.0247572-55), pelo valor de R$ 160.300,00 (cento e sessenta mil e trezentos reais).

selo: 124594311WU001286780GD25D`;

    const { textoAnonimizado, substituicoes } = anonimizarTextoAtoWebri7Ri(raw);
    expect(substituicoes).toBeGreaterThanOrEqual(8);
    expect(contemPiiResiduo(textoAnonimizado)).toBe(false);

    // PII removida
    expect(textoAnonimizado).not.toContain('418.555.958-50');
    expect(textoAnonimizado).not.toContain('00.360.305/0001-04');
    expect(textoAnonimizado).not.toContain('04981054408');
    expect(textoAnonimizado).not.toContain('VINICIUS QUEIROS MONTEIRO');
    expect(textoAnonimizado).not.toContain('652.756');
    expect(textoAnonimizado).not.toContain('124594311WU001286780GD25D');
    expect(textoAnonimizado).not.toContain('124594.2.0247572-55');
    expect(textoAnonimizado).not.toContain('160.300,00');

    // Linguagem registral preservada
    expect(textoAnonimizado).toContain('({registro_data_extenso})');
    expect(textoAnonimizado).toContain('CAIXA ECONÔMICA FEDERAL');
    expect(textoAnonimizado).toContain('VENDEU');
    expect(textoAnonimizado).toContain('instrumento particular');
    expect(textoAnonimizado).toContain('[VALOR]');
  });

  it('anonimiza Contribuinte e Partilha e detecta PII residual fail-closed', () => {
    const contribRaw = `Av. 03, em 22 de dezembro de 2026- (PRENOTAÇÃO n° 652.613 de 07/12/2026).

À vista da Certidão de Dados Cadastrais do Imóvel - IPTU 2026, expedida pela Prefeitura desta Capital, em 18/12/2026, faço constar que o imóvel é lançado por meio do contribuinte nº 027.026.0025-5.`;
    const resC = anonimizarTextoAtoWebri7Ri(contribRaw);
    expect(contemPiiResiduo(resC.textoAnonimizado)).toBe(false);
    expect(resC.textoAnonimizado).not.toContain('027.026.0025-5');
    expect(resC.textoAnonimizado).toContain('[SQL_CONTRIBUINTE]');
    expect(resC.textoAnonimizado).toContain('IPTU 2026');

    expect(contemPiiResiduo('CPF 123.456.789-00 residual')).toBe(true);
    expect(contemPiiResiduo('e-mail teste@7ri.com.br')).toBe(true);
    expect(contemPiiResiduo('Processo 1070932-16.2025.8.26.0100')).toBe(true);
    expect(contemPiiResiduo('selo: 124594311WU001286780GD25D')).toBe(true);
  });

  it('resolve negocio WebRI para slug de Prompt Mestre por pk_id, SREI e sinonimo', () => {
    expect(
      resolverSlugParaNegocioWebri({
        negocioId: 177,
        negocioNome: 'Logradouro',
        codigoSrei: null,
        tipoAtoPrefix: 'Av.',
        catalog: SAMPLE_CATALOG,
      }),
    ).toBe('02b-alteracao-do-logradouro');

    expect(
      resolverSlugParaNegocioWebri({
        negocioId: 166,
        negocioNome: 'Hipoteca-Cancelamento',
        codigoSrei: '2.04.04.003',
        tipoAtoPrefix: 'Av.',
        catalog: SAMPLE_CATALOG,
      }),
    ).toBe('17-extincao-de-hipoteca');

    expect(
      resolverSlugParaNegocioWebri({
        negocioId: 488,
        negocioNome: 'Venda e Compra',
        codigoSrei: '2.02.01.008',
        tipoAtoPrefix: 'R.',
        catalog: SAMPLE_CATALOG,
      }),
    ).toBe('00-compra-e-venda');

    expect(
      resolverSlugParaNegocioWebri({
        negocioId: 117,
        negocioNome: 'Alienação Fiduciária-Cancelamento',
        codigoSrei: null,
        tipoAtoPrefix: 'Av.',
        catalog: SAMPLE_CATALOG,
      }),
    ).toBe('15-extincao-alienacao-fiduciaria');

    expect(
      resolverSlugParaNegocioWebri({
        negocioId: 457,
        negocioNome: 'Formal de Partilha',
        codigoSrei: null,
        tipoAtoPrefix: 'R.',
        catalog: SAMPLE_CATALOG,
      }),
    ).toBe('23-partilha-por-obito');
  });

  it('compara minuta FIORIX com texto final WebRI corretamente', () => {
    const fiorix = `R. 06, em ({registro_data_extenso}) - (PRENOTAÇÃO n° 652.756 de 08/12/2026).

Pelo instrumento particular de 16/11/2026, na forma da lei 4.380/64, CAIXA ECONÔMICA FEDERAL - CEF, já qualificada, VENDEU a VINICIUS QUEIROS MONTEIRO, brasileiro, divorciado, CPF/MF nº 418.555.958-50, o imóvel matriculado, pelo valor de R$ 160.300,00.`;

    const webri = `R. 06, em 17 de dezembro de 2026- (PRENOTAÇÃO n° 652.756 de 08/12/2026).

Pelo instrumento particular de 16/11/2026, na forma da lei 4.380/64, CAIXA ECONÔMICA FEDERAL - CEF, já qualificada, VENDEU a VINICIUS QUEIROS MONTEIRO, brasileiro, divorciado, CPF/MF nº 418.555.958-50, o imóvel matriculado, pelo valor de R$ 160.300,00.

selo: 124594311WU001286780GD25D`;

    const alto = compararMinutaFiorixComWebri({ textoFiorix: fiorix, textoWebri: webri });
    expect(alto.classificacao).toBe('ALTA_ADERENCIA');
    expect(alto.similaridadeGeralPct).toBeGreaterThanOrEqual(90);
    expect(alto.aderenciaEstruturalPct).toBe(100);

    const divergente = compararMinutaFiorixComWebri({
      textoFiorix: 'Texto provisório pendente de redação manual [NÃO INFORMADO: partes].',
      textoWebri: webri,
    });
    expect(divergente.classificacao).toBe('DIVERGENCIA_ESTRUTURAL');
    expect(divergente.similaridadeGeralPct).toBeLessThan(38);
    expect(divergente.diferencasDetectadas.length).toBeGreaterThanOrEqual(2);
  });
});
