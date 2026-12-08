import { describe, expect, it } from 'vitest';
import {
  calcularCnmOficial,
  classificarAtoMapaRegistral,
  extrairBlocosAtosNoPeriodo,
  extrairCarFederal,
  extrairSicarEstadual,
} from '../src/db/mapa-registral-readonly.js';

describe('Mapa Registral ITN 003 v1.3.0 — Extrator & Filtro Read-Only (7º RISP CNS 124594)', () => {
  it('calcula o CNM oficial conforme Provimento CNJ 143/2023 para todas as matrículas de referência', () => {
    expect(calcularCnmOficial('124594', 6262)).toBe('124594.2.0006262-39');
    expect(calcularCnmOficial('124594', 20871)).toBe('124594.2.0020871-56');
    expect(calcularCnmOficial('124594', 7381)).toBe('124594.2.0007381-77');
    expect(calcularCnmOficial('124594', 161235)).toBe('124594.2.0161235-41');
    expect(calcularCnmOficial('124594', 209114)).toBe('124594.2.0209114-61');
    expect(calcularCnmOficial('124594', 153317)).toBe('124594.2.0153317-30');
  });

  it('Março/2026: extrai os 3 rurais por decisão judicial (6262, 7381, 20871) com flag IPTU em 20871', () => {
    const m6262 = classificarAtoMapaRegistral({
      matricula: 6262,
      ano: 2026,
      mes: 3,
      cns: '124594',
      numeroAto: '32',
      tipoAto: 2,
      dataAtoIso: '2026-03-24',
      textoCompleto:
        'MATRÍCULA Nº 6262 CNM 124594.2.0006262-39 Fazenda Santa Etelvina Gleba 2 INCRA 638.358.020.060-3. ' +
        'Av.32 em 24/03/2026 Prenotação nº 625.499 de 04/03/2026. Por mandado e sentença judicial em ação de usucapião, ' +
        'desmembrada a área de 842.848,00 m².',
    });
    expect(m6262?.natureza).toBe('RURAL');
    expect(m6262?.statusInicial).toBe('PENDENTE_REVISAO');
    expect(m6262?.decisaoJud).toBe(true);
    expect(m6262?.payloadJson.decisao_jud).toBe(true);
    expect(m6262?.payloadJson.cod_sncr).toBe('638.358.020.060-3');

    const m7381 = classificarAtoMapaRegistral({
      matricula: 7381,
      ano: 2026,
      mes: 3,
      cns: '124594',
      numeroAto: '12',
      tipoAto: 2,
      dataAtoIso: '2026-03-30',
      textoCompleto:
        'MATRÍCULA Nº 7381 CNM 124594.2.0007381-77 Gleba C - Guaianases. INCRA 638358410080. ' +
        'Av.12 em 30/03/2026 Prenotação nº 627157 de 18/03/2026. Cumprimento de sentença judicial de usucapião.',
    });
    expect(m7381?.natureza).toBe('RURAL');
    expect(m7381?.decisaoJud).toBe(true);

    const m20871 = classificarAtoMapaRegistral({
      matricula: 20871,
      ano: 2026,
      mes: 3,
      cns: '124594',
      numeroAto: '27',
      tipoAto: 2,
      dataAtoIso: '2026-03-26',
      textoCompleto:
        'MATRÍCULA Nº 20871 CNM 124594.2.0020871-56 INCRA 638.358.002.836-3. Contribuinte nº 199.001.0001-1 IPTU. ' +
        'Av.27 em 26/03/2026 Prenotação 626867 de 16/03/2026. Mandado Judicial de desmembramento.',
    });
    expect(m20871?.natureza).toBe('RURAL');
    expect(m20871?.decisaoJud).toBe(true);
    expect(m20871?.sinalizacaoIptu).toBe(true);
  });

  it('Março/2026: detecta doações Sítio Iguatemi (161235, 209114..209116) e nunca grava SICAR-SP 14 dígitos em car', () => {
    const texto =
      'MATRÍCULA Nº 161235 CNM 124594.2.0161235-41 Sítio Iguatemi INCRA 638.358.397.890-7 NIRF 2387446-5 ' +
      'SICAR-SP 35503080220810. R.44 em 30/03/2026 Prenotação nº 626.595 de 13/03/2026. Doação da fração ideal.';
    const res = classificarAtoMapaRegistral({
      matricula: 161235,
      ano: 2026,
      mes: 3,
      cns: '124594',
      numeroAto: '44',
      tipoAto: 1,
      dataAtoIso: '2026-03-30',
      textoCompleto: texto,
    });
    expect(res?.natureza).toBe('RURAL');
    expect(res?.decisaoJud).toBe(false);
    expect(res?.sicarEstadualDetectado).toBe('35503080220810');
    expect(res?.payloadJson.car).toBeNull();
    expect(res?.payloadJson.cib).toBe('2387446-5');
    expect(extrairSicarEstadual(texto)).toBe('35503080220810');
    expect(extrairCarFederal(texto)).toBeNull();

    const m153317 = classificarAtoMapaRegistral({
      matricula: 153317,
      ano: 2026,
      mes: 3,
      cns: '124594',
      numeroAto: '04',
      tipoAto: 2,
      dataAtoIso: '2026-03-27',
      textoCompleto:
        'MATRÍCULA Nº 153317 Jardim do Divino, área 2.360,45 m2. Contribuinte IPTU. ' +
        'Av.04 em 27/03/2026 Retificação do código INCRA para 638.358.512.958-3.',
    });
    expect(m153317?.natureza).toBe('RURAL');
    expect(m153317?.cnm).toBe('124594.2.0153317-30');
    expect(m153317?.cnmCalculadoAutomaticamente).toBe(true);
    expect(m153317?.sinalizacaoIptu).toBe(true);
  });

  it('Abril/2026 e Dezembro/2026: captura venda e aberturas urbanas diretas do INSS (247706, 270531, 270532)', () => {
    const m247706 = classificarAtoMapaRegistral({
      matricula: 247706,
      ano: 2026,
      mes: 4,
      cns: '124594',
      numeroAto: '03',
      tipoAto: 1,
      dataAtoIso: '2026-04-15',
      textoCompleto:
        'MATRÍCULA Nº 247706 Imóvel urbano Rua Serra de Jairé. R.03 em 15/04/2026 Venda e compra em que outorgante vendedor o INSTITUTO NACIONAL DO SEGURO SOCIAL - INSS.',
    });
    expect(m247706?.natureza).toBe('URBANO_FEDERAL');
    expect(m247706?.statusInicial).toBe('PENDENTE_REVISAO');
    expect(m247706?.entidadeFederalDetectada).toContain('INSS');
    expect(m247706?.payloadJson.tipo_imovel).toBe(1);

    const blocos270531 = extrairBlocosAtosNoPeriodo(
      'MATRÍCULA Nº 270531 Abertura em 01/12/2026. Ofício SEI nº 89/2026 do INSS - Instituto Nacional do Seguro Social requerendo abertura de matrícula de imóvel urbano.',
      2026,
      12,
    );
    expect(blocos270531).toHaveLength(1);
    const m270531 = classificarAtoMapaRegistral({
      matricula: 270531,
      ano: 2026,
      mes: 12,
      cns: '124594',
      textoCompleto: blocos270531[0]!.bloco,
      textoAtoMes: blocos270531[0]!.bloco,
      dataAtoIso: blocos270531[0]!.dataAtoIso,
    });
    expect(m270531?.natureza).toBe('URBANO_FEDERAL');
    expect(m270531?.statusInicial).toBe('PENDENTE_REVISAO');
    expect(m270531?.payloadJson.ato).toBe(1);
  });

  it('Descarta corretamente falsos positivos (ex-IAPI 186322, penhora 47785, adjudicação 150834, CND INSS, homônimos e rural urbanizado)', () => {
    // 186322: antigo IAPI vendido há décadas, ato atual entre particulares/CEF
    const m186322 = classificarAtoMapaRegistral({
      matricula: 186322,
      ano: 2026,
      mes: 3,
      cns: '124594',
      numeroAto: '08',
      tipoAto: 1,
      dataAtoIso: '2026-03-12',
      textoCompleto:
        'MATRÍCULA Nº 186322 Histórico: adquirido do antigo IAPI em 1972 e vendido a particulares. ' +
        'R.08 em 12/03/2026 Compra e venda entre João Silva e Maria Souza com financiamento da Caixa Econômica Federal.',
    });
    expect(m186322?.statusInicial).toBe('DESCARTADO');
    expect(m186322?.categoriaExclusao).toBe('FALSO_POSITIVO_URBANO_FEDERAL');

    // 47785: penhora em execução fiscal
    const m47785 = classificarAtoMapaRegistral({
      matricula: 47785,
      ano: 2026,
      mes: 11,
      cns: '124594',
      numeroAto: '05',
      tipoAto: 2,
      dataAtoIso: '2026-11-18',
      textoCompleto:
        'MATRÍCULA Nº 47785 Av.05 em 18/11/2026 Penhora em execução fiscal promovida pela Fazenda Nacional.',
    });
    expect(m47785?.statusInicial).toBe('DESCARTADO');
    expect(m47785?.categoriaExclusao).toBe('CONSTRICAO_PENHORA');

    // 150834: adjudicação entre particulares em matrícula antiga ex-INSS
    const m150834 = classificarAtoMapaRegistral({
      matricula: 150834,
      ano: 2026,
      mes: 11,
      cns: '124594',
      numeroAto: '11',
      tipoAto: 1,
      dataAtoIso: '2026-11-19',
      textoCompleto:
        'MATRÍCULA Nº 150834 R.01 Imóvel originalmente vendido pelo INSS em 1994. ' +
        'R.11 em 19/11/2026 Adjudicação compulsória entre particulares.',
    });
    expect(m150834?.statusInicial).toBe('DESCARTADO');

    // 6916 / 31368: CND do INSS em averbação de construção
    const mCnd = classificarAtoMapaRegistral({
      matricula: 6916,
      ano: 2026,
      mes: 5,
      cns: '124594',
      numeroAto: '04',
      tipoAto: 2,
      dataAtoIso: '2026-05-10',
      textoCompleto:
        'MATRÍCULA Nº 6916 Av.04 em 10/05/2026 Averbação de construção residencial. Apresentada a CND do INSS nº 00123/2026.',
    });
    expect(mCnd?.statusInicial).toBe('DESCARTADO');

    // Homônimo Residencial União + união estável -> null (não entra)
    const mHomonimo = classificarAtoMapaRegistral({
      matricula: 99999,
      ano: 2026,
      mes: 6,
      cns: '124594',
      numeroAto: '02',
      tipoAto: 2,
      dataAtoIso: '2026-06-15',
      textoCompleto:
        'MATRÍCULA Nº 99999 Condomínio Residencial União. Av.02 em 15/06/2026 Averbação de união estável e Unibanco S.A.',
    });
    expect(mHomonimo).toBeNull();

    // Rural expressamente convertido em urbano -> DESCARTADO
    const mUrbanizado = classificarAtoMapaRegistral({
      matricula: 88888,
      ano: 2026,
      mes: 7,
      cns: '124594',
      numeroAto: '09',
      tipoAto: 2,
      dataAtoIso: '2026-07-12',
      textoCompleto:
        'MATRÍCULA Nº 88888 Antigo sítio INCRA 638.000.000.000-0. Av.09 em 12/07/2026 Imóvel passou a ser urbano com descaracterização como imóvel rural e baixa no INCRA.',
    });
    expect(mUrbanizado?.statusInicial).toBe('DESCARTADO');
    expect(mUrbanizado?.categoriaExclusao).toBe('RURAL_URBANIZADO');
  });
});
