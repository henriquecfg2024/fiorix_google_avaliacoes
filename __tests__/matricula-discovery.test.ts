import { describe, expect, it } from 'vitest';
import {
  conciliarMatriculasProtocolo,
  extrairMatriculas7RiDeTexto,
  extrairMatriculasDeJsonEstruturado,
  extrairSqlsDeDossie,
  formatarSqlSpMascara,
  normalizarNumeroMatriculaLv2,
  normalizarSqlSp11,
} from '../src/db/matricula-discovery.js';

describe('matricula-discovery — motor universal em 4 camadas', () => {
  it('normaliza formatos válidos e rejeita RCPN 32 dígitos / SQL / lixo', () => {
    expect(normalizarNumeroMatriculaLv2(42212)).toBe(42212);
    expect(normalizarNumeroMatriculaLv2('42.212')).toBe(42212);
    expect(normalizarNumeroMatriculaLv2('Mat. 42.212')).toBe(42212);
    expect(normalizarNumeroMatriculaLv2('124594.2.0042212-53')).toBe(42212);
    expect(normalizarNumeroMatriculaLv2('111286 01 55 2019 4 00077 244 0019182-53')).toBeNull();
    expect(normalizarNumeroMatriculaLv2('02902300484')).toBeNull();
    expect(normalizarNumeroMatriculaLv2('0')).toBeNull();
    expect(normalizarNumeroMatriculaLv2('')).toBeNull();
  });

  it('extrai matrícula 42212 de escritura do 5º Tabelião de Santo André (sem falso descarte pelo tabelião)', () => {
    const texto = `
      5º TABELIÃO DE NOTAS DE SANTO ANDRÉ
      PRÉDIO RESIDENCIAL sob nº 5 da Rua Pasqual Solda, no 10º SUBDISTRITO BELENZINHO,
      na cidade de São Paulo/SP, minuciosamente descrito e caracterizado na
      matrícula n.º 42.212 do 7º Oficial de Registro de Imóveis de São Paulo/SP.
      IPTU sob o nº 029.023.0048-4.
    `;
    const hits = extrairMatriculas7RiDeTexto(texto);
    expect(hits).toHaveLength(1);
    expect(hits[0].matricula).toBe(42212);
    expect(hits[0].confianca).toBe('ALTA');
    expect(hits[0].ehRegistroAnterior).toBe(false);
  });

  it('extrai CNM do 7º RI com confiança ALTA', () => {
    const hits = extrairMatriculas7RiDeTexto('Imóvel identificado pelo CNM 124594.2.0042212-53.');
    expect(hits).toEqual([
      {
        matricula: 42212,
        confianca: 'ALTA',
        motivo: 'CNM do 7º RI/SP (124594.2.*)',
        ehRegistroAnterior: false,
      },
    ]);
  });

  it('rejeita matrículas de certidões civis (nascimento/casamento/óbito CNJ 32 dígitos)', () => {
    const texto = `
      Nome MARIA COSTA Número do CPF 321.907.008-68
      Matrícula 111286 01 55 2019 4 00077 244 0019182-53 Data do falecimento...
      conforme certidão de nascimento matrícula nº 122721 01 55 1957 1 00047 103 0040221 40
      conforme certidão de casamento matrícula nº 115295 01 55 1979 3 00002 130 0000726-96
      matricula no122747 01,55, *VALIDO EM TODO TERRITORIO NACIONAL
    `;
    expect(extrairMatriculas7RiDeTexto(texto)).toEqual([]);
  });

  it('rejeita imóveis/matrículas de outro cartório ou outra comarca/UF (Cuiabá/MT, Aparecida/SP, 2º RI)', () => {
    const cuiaba = `
      lote de terreno situado na Avenida Joaquim Louzada, Cuiabá/MT,
      objeto da matrícula nº 35.891 do Cartório do Sétimo Ofício - Registro de Imóveis da Quarta Circunscrição Imobiliária de Cuiabá/MT, CNM 063792.2.0035891-44.
      Página 2: Termo de Quitação e Liberação de Alienação Fiduciária - Matrícula 35.891 Página 2 de 2.
    `;
    const aparecida = `
      MATRÍCULA nº 12.292, do Registro de Imóveis de Aparecida;
      MATRÍCULA nº 12.291, do Registro de Imóveis de Aparecida;
      MATRÍCULAS 12.292 - 12.291 - 12293 e 12294, no Cartório de Registro Imóveis de Aparecida - SP.
    `;
    const outroOficial = `
      imóvel objeto da matrícula nº 88.412 do 2º Oficial de Registro de Imóveis de São Paulo/SP.
    `;
    expect(extrairMatriculas7RiDeTexto(cuiaba)).toEqual([]);
    expect(extrairMatriculas7RiDeTexto(aparecida)).toEqual([]);
    expect(extrairMatriculas7RiDeTexto(outroOficial)).toEqual([]);
  });

  it('prioriza matrícula atual e descarta registro anterior quando ambos aparecem', () => {
    const texto = `
      Imóvel objeto da matrícula nº 247.572 do 7º Oficial de Registro de Imóveis de São Paulo.
      Registro anterior: R. 149 da matrícula nº 7.234.
    `;
    const hits = extrairMatriculas7RiDeTexto(texto);
    expect(hits.map((h) => h.matricula)).toEqual([247572]);
  });

  it('extrai matrículas estruturadas e SQLs normalizados', () => {
    expect(
      extrairMatriculasDeJsonEstruturado({
        resumoEscrituraJson: {
          Imoveis: [{ Matricula: '42.212' }, { matricula: '' }],
          Matriculas: ['109.258', '109259'],
        },
        exameMatRefs: ['109259'],
        vvrResultados: [{ matricula: '42212' }],
        atos: [{ matriculaRef: { Numero: '247572' } }],
      }),
    ).toEqual([42212, 109258, 109259, 247572]);

    expect(normalizarSqlSp11('029.023.0048.4')).toBe('02902300484');
    expect(formatarSqlSpMascara('02902300484')).toBe('029.023.0048-4');
    expect(
      extrairSqlsDeDossie({
        resumoEscrituraJson: { Imoveis: [{ NumerContribuinte: '029.023.0048-4' }] },
        vvrResultados: [{ numeroContribuinte: '028.072.0026-5' }],
        textosOcr: ['Contribuinte IPTU 029.036.0021-1 nesta Capital.'],
      }),
    ).toEqual(['02902300484', '02807200265', '02903600211']);
  });

  it('concilia casos reais de produção: 652771, truncamentos OCR, typo e múltiplos imóveis', () => {
    // Caso 652771: SiplanIA vazio, WebRI tem 42212
    const c652771 = conciliarMatriculasProtocolo({ webriVinculo: [42212] });
    expect(c652771.matriculas).toEqual([
      { matricula: 42212, numeroMatricula: '42212', origem: 'webri_vinculo' },
    ]);

    // Caso 654222: SiplanIA truncou 59.341 -> 59
    const c654222 = conciliarMatriculasProtocolo({
      webriVinculo: [59341],
      siplaniaRpm: [{ matricula: 59 }],
    });
    expect(c654222.matriculas.map((m) => m.numeroMatricula)).toEqual(['59341']);
    expect(c654222.descartadasOcr).toEqual([
      { matricula: 59, motivo: 'truncamento de 59341' },
    ]);

    // Caso 654165: SiplanIA leu 29245 em vez de 28245 (Hamming = 1)
    const c654165 = conciliarMatriculasProtocolo({
      webriVinculo: [28245],
      siplaniaRpm: [{ matricula: 29245 }],
    });
    expect(c654165.matriculas.map((m) => m.numeroMatricula)).toEqual(['28245']);
    expect(c654165.descartadasOcr).toEqual([
      { matricula: 29245, motivo: 'erro provável de OCR em vez de 28245' },
    ]);

    // Caso 654166: SiplanIA leu 339 e 311 (números curtos sem Gêmeo) vs WebRI 157219
    const c654166 = conciliarMatriculasProtocolo({
      webriVinculo: [157219],
      siplaniaRpm: [{ matricula: 339 }, { matricula: 311 }],
    });
    expect(c654166.matriculas.map((m) => m.numeroMatricula)).toEqual(['157219']);
    expect(c654166.descartadasOcr).toHaveLength(2);

    // Caso 654179: SiplanIA tem 238595, WebRI tem 238595 + 238616
    const c654179 = conciliarMatriculasProtocolo({
      webriVinculo: [238595, 238616],
      siplaniaRpm: [{ matricula: 238595 }],
    });
    expect(c654179.matriculas).toEqual([
      { matricula: 238595, numeroMatricula: '238595', origem: 'webri+siplania' },
      { matricula: 238616, numeroMatricula: '238616', origem: 'webri_vinculo' },
    ]);

    // Caso 654288: sem WebRI e sem SiplanIA -> recuperado via SQL
    const c654288 = conciliarMatriculasProtocolo({
      webriVinculo: [],
      siplaniaRpm: [],
      webriPorSql: [65628],
    });
    expect(c654288.matriculas).toEqual([
      { matricula: 65628, numeroMatricula: '65628', origem: 'webri_sql' },
    ]);

    // Caso texto OCR validado no WebRI
    const cOcr = conciliarMatriculasProtocolo({
      webriVinculo: [],
      siplaniaRpm: [],
      webriPorSql: [],
      textoValidadoWebri: [{ matricula: 42212, origem: 'pdf_titulo_webri' }],
      matriculasExistentesWebriLv2: new Set([42212]),
    });
    expect(cOcr.matriculas).toEqual([
      { matricula: 42212, numeroMatricula: '42212', origem: 'pdf_titulo_webri' },
    ]);
  });
});
