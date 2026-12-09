import { describe, expect, it } from 'vitest';
import {
  calcularCnmOficial,
  classificarAtoMapaRegistral,
  extrairBlocosAtosNoPeriodo,
  extrairCarFederal,
  extrairGeoMetadataDoOcr,
  extrairSicarEstadual,
  utm23sToLatLon,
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

  it('usa exclusivamente a DATA DA PRÁTICA DO ATO no cabeçalho (não prenotação ou trânsito) e numero_ato do cabeçalho', () => {
    // Mat. 237997: PRENOTAÇÃO nº 627.022 de 17/03/2026, mas atos praticados em 02/04/2026 -> NÃO entra em 03/2026, entra em 04/2026
    const ocr237997 = `
      MATRÍCULA Nº 237.997 CNM: 124594.2.0237997-33
      Av. 01, em 13 de março de 2024. Imóvel considerado propriedade RURAL cadastrado no CAR-SP sob o nº 35503080341466.
      Av. 03, em 02 de abril de 2026- (PRENOTAÇÃO nº 627.022 de 17/03/2026). Alteração de estado civil.
      R. 05, em 02 de abril de 2026-(PRENOTAÇÃO nº 627.022 de 17/03/2026). Pela escritura de 05/02/2026, compra e venda.
      Av. 06, em 02 de abril de 2026- (PRENOTAÇÃO nº 627.022 de 17/03/2026). O adquirente do R.05 declarou afetação.
    `;
    expect(extrairBlocosAtosNoPeriodo(ocr237997, 2026, 3)).toHaveLength(0);
    const blocos237997Abril = extrairBlocosAtosNoPeriodo(ocr237997, 2026, 4);
    expect(blocos237997Abril.map((b) => `${b.tipoAto}:${b.numeroAto}:${b.dataAtoIso}`)).toEqual([
      '2:03:2026-04-02',
      '1:05:2026-04-02',
      '2:06:2026-04-02',
    ]);
    const item237997R05 = classificarAtoMapaRegistral({
      matricula: 237997,
      ano: 2026,
      mes: 4,
      cns: '124594',
      textoCompleto: ocr237997,
      textoAtoMes: blocos237997Abril[1]!.bloco,
      dataAtoIso: blocos237997Abril[1]!.dataAtoIso,
      numeroAto: blocos237997Abril[1]!.numeroAto,
      tipoAto: blocos237997Abril[1]!.tipoAto,
    });
    expect(item237997R05?.dataAto).toBe('2026-04-02');
    expect(item237997R05?.protocoloPrenotacao).toBe(627022);
    expect(item237997R05?.dataProtocoloPrenotacao).toBe('2026-03-17');
    expect(item237997R05?.payloadJson.data_ato).toBe('02/04/2026');
    expect(item237997R05?.payloadJson.data_protocolo_prenotacao).toBe('17/03/2026');

    // Mat. 7381: Av. 12 em 30/03/2026 com PRENOTAÇÃO nº·627.157 de 18/03/2026
    const ocr7381 = `
      MATRÍCULA Nº 7.381 CNM: 124594.2.0007381-77 Gleba C - Guaianases INCRA 638358410080.
      Av. 12, em 30 de março de 2026- (PRENOTAÇÃO nº·627.157 de 18/03/2026).
      Fica destacado por sentença judicial de usucapião.
    `;
    const blocos7381 = extrairBlocosAtosNoPeriodo(ocr7381, 2026, 3);
    expect(blocos7381).toHaveLength(1);
    const item7381 = classificarAtoMapaRegistral({
      matricula: 7381,
      ano: 2026,
      mes: 3,
      cns: '124594',
      textoCompleto: ocr7381,
      textoAtoMes: blocos7381[0]!.bloco,
      dataAtoIso: blocos7381[0]!.dataAtoIso,
      numeroAto: blocos7381[0]!.numeroAto,
      tipoAto: blocos7381[0]!.tipoAto,
    });
    expect(item7381?.dataAto).toBe('2026-03-30');
    expect(item7381?.protocoloPrenotacao).toBe(627157);
    expect(item7381?.dataProtocoloPrenotacao).toBe('2026-03-18');
    expect(item7381?.payloadJson.data_ato).toBe('30/03/2026');

    // Mat. 162231: Av. 23 em 29/05/2026 citando "transitado em julgado em 19/03/2026" -> NÃO entra em 03/2026
    const ocr162231 = `
      MATRÍCULA Nº 162.231 CNM: 124594.2.0162231-60 Sítio INCRA 638.000.111.222-3.
      Av. 23, em 29 de maio de 2026- (PRENOTAÇÃO nº 632.885 de 18/05/2026).
      Usucapião conforme sentença transitada em julgado em 19/03/2026.
    `;
    expect(extrairBlocosAtosNoPeriodo(ocr162231, 2026, 3)).toHaveLength(0);
    const blocos162231Mai = extrairBlocosAtosNoPeriodo(ocr162231, 2026, 5);
    expect(blocos162231Mai).toHaveLength(1);
    expect(blocos162231Mai[0]!.numeroAto).toBe('23');
    expect(blocos162231Mai[0]!.dataAtoIso).toBe('2026-05-29');

    // Mat. 209114: R. 14 cita "(adquirida conforme R.10)" no corpo -> deve extrair numero_ato = 14 e data 30/03/2026
    const ocr209114 = `
      MATRÍCULA Nº 209.114 CNM: 124594.2.0209114-61 Sítio Iguatemi INCRA 638.358.397.890-7.
      R. 14, em 30 de março de 2026- (PRENOTAÇÃO nº 626.595 de 13/03/2026).
      JOÃO MARCHETTI DOOU a parte ideal correspondente a 2,1585% do imóvel (adquirida conforme R.10).
    `;
    const blocos209114 = extrairBlocosAtosNoPeriodo(ocr209114, 2026, 3);
    expect(blocos209114).toHaveLength(1);
    expect(blocos209114[0]!.numeroAto).toBe('14');
    const item209114 = classificarAtoMapaRegistral({
      matricula: 209114,
      ano: 2026,
      mes: 3,
      cns: '124594',
      textoCompleto: ocr209114,
      textoAtoMes: blocos209114[0]!.bloco,
      dataAtoIso: blocos209114[0]!.dataAtoIso,
      numeroAto: blocos209114[0]!.numeroAto,
      tipoAto: blocos209114[0]!.tipoAto,
    });
    expect(item209114?.numeroAto).toBe('14');
    expect(item209114?.atoTipo).toBe('R.14');
    expect(item209114?.dataAto).toBe('2026-03-30');
    expect(item209114?.protocoloPrenotacao).toBe(626595);
    expect(item209114?.dataProtocoloPrenotacao).toBe('2026-03-13');

    // Mat. 11628: Av. 37 em 10/09/2026 cita CND (aferição) de obra perante o INSS expedida em 18/03/2026 -> NÃO entra em 03/2026 e é descartado em 09/2026
    const ocr11628 = `
      MATRÍCULA Nº 11.628 CNM: 124594.2.0011628-43
      Av. 37, em 10 de setembro de 2026- (PRENOTAÇÃO nº 641.625 de 10/08/2026).
      Construção de prédio "CONDOMÍNIO RESIDENCIAL PORTO PRÍNCIPE", estando a obra regular perante o INSS, conforme CND (aferição) nº 90.027.50758/79-001, expedida em 18/03/2026.
    `;
    expect(extrairBlocosAtosNoPeriodo(ocr11628, 2026, 3)).toHaveLength(0);
    const blocos11628Set = extrairBlocosAtosNoPeriodo(ocr11628, 2026, 9);
    expect(blocos11628Set).toHaveLength(1);
    const item11628 = classificarAtoMapaRegistral({
      matricula: 11628,
      ano: 2026,
      mes: 9,
      cns: '124594',
      textoCompleto: ocr11628,
      textoAtoMes: blocos11628Set[0]!.bloco,
      dataAtoIso: blocos11628Set[0]!.dataAtoIso,
      numeroAto: blocos11628Set[0]!.numeroAto,
      tipoAto: blocos11628Set[0]!.tipoAto,
    });
    expect(item11628?.statusInicial).toBe('DESCARTADO');
    expect(item11628?.categoriaExclusao).toBe('FALSO_POSITIVO_URBANO_FEDERAL');

    // Mat. 6262: Rural com menção histórica ao IAPI/INSS em averbação anterior não pode ser descartada como falso positivo urbano
    const ocr6262HistoricoInss = `
      MATRÍCULA Nº 6.262 CNM: 124594.2.0006262-39 Fazenda Santa Etelvina INCRA 638.358.020.060-3.
      Av. 10, em 10 de maio de 2012. Histórico antigo citando antigo IAPI / INSS.
      Av. 32, em 24 de março de 2026- (PRENOTAÇÃO nº 625.499 de 04/03/2026).
      DESMEMBRA-SE do imóvel constante desta matricula por sentença judicial de usucapião.
    `;
    const blocos6262 = extrairBlocosAtosNoPeriodo(ocr6262HistoricoInss, 2026, 3);
    expect(blocos6262).toHaveLength(1);
    const item6262 = classificarAtoMapaRegistral({
      matricula: 6262,
      ano: 2026,
      mes: 3,
      cns: '124594',
      textoCompleto: ocr6262HistoricoInss,
      textoAtoMes: blocos6262[0]!.bloco,
      dataAtoIso: blocos6262[0]!.dataAtoIso,
      numeroAto: blocos6262[0]!.numeroAto,
      tipoAto: blocos6262[0]!.tipoAto,
    });
    expect(item6262?.natureza).toBe('RURAL');
    expect(item6262?.statusInicial).toBe('PENDENTE_REVISAO');
    expect(item6262?.decisaoJud).toBe(true);
    expect(item6262?.dataAto).toBe('2026-03-24');
    expect(item6262?.dataProtocoloPrenotacao).toBe('2026-03-04');
  });

  it('preenche cib, alteracao_titularidade, valor_transacao e dados_pessoa completos em Rural (209114) e Urbano Federal (247706, 270531)', () => {
    const ocr209114Completa = `
      MATRÍCULA Nº 209.114 CNM: 124594.2.0209114-61
      São Paulo, 19 de fevereiro de 2021
      IMÓVEL: TERRENO situado na estrada do Palanque, Sítio Iguatemi, área de 312.450,16 m², INCRA 638.358.397.911-3.
      R.01 JOÃO MARCHETTI, viúvo, CPF/MF nº 003.230.398-04.
      R.05 DOMINGOS HUMBERTO URBANO MARCHETTI, CPF/MF nº 055.668.728-08, casado sob o regime da comunhão universal de bens com CARLA GOLDMAN.
      R.06 WALDEMAR MARCHETTI SOBRINHO, CPF/MF nº 048.980.598-13, casado sob o regime da comunhão parcial de bens com CLAUDIA ZAN MARCHETTI.
      R. 14, em 30 de março de 2026- (PRENOTAÇÃO nº 626.595 de 13/03/2026).
      Pela escritura de 27/11/2025, JOÃO MARCHETTI, viúvo, já qualificado, DOOU a seus filhos:
      1) DOMINGOS HUMBERTO URBANO MARCHETTI casado com CARLA GOLDMAN;
      2) WALDEMAR MARCHETTI SOBRINHO casado com CLAUDIA ZAN MARCHETTI;
      já qualificados, a parte ideal correspondente a 2,1585% do imóvel, avaliada em R$1.800,45.
    `;
    const r209114 = classificarAtoMapaRegistral({
      matricula: 209114,
      ano: 2026,
      mes: 3,
      cns: '124594',
      textoCompleto: ocr209114Completa,
    });
    expect(r209114?.payloadJson).toHaveProperty('cib', null);
    expect(r209114?.payloadJson.ato).toBe(4);
    expect(r209114?.payloadJson.alteracao_titularidade).toBe(6);
    expect(r209114?.payloadJson.valor_transacao).toBe(1800.45);
    expect(r209114?.payloadJson.valor_imposto).toBe(0);
    const p209114 = r209114?.payloadJson.dados_pessoa as Array<Record<string, unknown>>;
    expect(Array.isArray(p209114)).toBe(true);
    expect(p209114.some((p) => p.condicao_parte === 1 && p.cpf_cnpj === '00323039804')).toBe(true);
    expect(
      p209114.some(
        (p) => p.condicao_parte === 2 && p.estado_civil === 2 && typeof p.regime_bens === 'number',
      ),
    ).toBe(true);

    // Mat. 247706: venda urbana do INSS com atualização de número e compradores
    const ocr247706 = `
      MATRÍCULA Nº 247.706 CNM: 124594.2.0247706-06
      São Paulo, 26 de março de 2025
      IMOVEL: APARTAMENTO nº 407, situado na rua Padre Benedito Maria Cardoso, s/nº, encerrando a área global de 139,04m2.
      CONTRIBUINTE: 031.062.0037-5.
      PROPRIETARIA: INSTITUTO NACIONAL DO SEGURO SOCIAL - INSS, CNPJ/MF nº 29.979.036/0339-01.
      Av. 02, em 15 de abril de 2026- (PRENOTAÇÃO nº 628.765 de 02/04/2026). Atualmente é lançado pelo nº 87, da mesma rua.
      R. 03, em 15 de abril de 2026- (PRENOTAÇÃO nº 628.765 de 02/04/2026).
      Pela escritura de 10/03/2026, INSTITUTO NACIONAL DO SEGURO SOCIAL - INSS, já qualificada, VENDEU a:
      1) SUELI ALVES JOAZEIRO, brasileira, divorciada, CPF/MF nº 065.002.868-63;
      2) MÁRCIO FERNANDO ALVES JOASEIRO, brasileiro, solteiro, CPF/MF nº 379.441.358-00, convivente em união estável;
      o imóvel, pelo valor de R$ 17.203,00.
    `;
    const r247706 = classificarAtoMapaRegistral({
      matricula: 247706,
      ano: 2026,
      mes: 4,
      cns: '124594',
      numeroAto: '03',
      tipoAto: 1,
      textoCompleto: ocr247706,
    });
    expect(r247706?.payloadJson.tipo_imovel).toBe(1);
    expect(r247706?.payloadJson.cif).toBe('031.062.0037-5');
    expect(r247706?.payloadJson.ato).toBe(4);
    expect(r247706?.payloadJson.alteracao_titularidade).toBe(1);
    expect(r247706?.payloadJson.valor_transacao).toBe(17203);
    expect(r247706?.payloadJson.valor_imposto).toBe(0);
    const im247 = (r247706?.payloadJson.dados_imovel as Array<Record<string, unknown>>)[0]!;
    expect(im247.numero_logradouro).toBe('87');
    expect(im247.area_m2).toBe(139.04);
    const p247 = r247706?.payloadJson.dados_pessoa as Array<Record<string, unknown>>;
    expect(p247.some((p) => p.condicao_parte === 1 && p.estado_civil === 7)).toBe(true);
    expect(p247.some((p) => p.condicao_parte === 2 && p.cpf_cnpj === '06500286863')).toBe(true);
    expect(
      p247.some((p) => p.condicao_parte === 2 && p.estado_civil === 6 && p.regime_bens === 1),
    ).toBe(true);

    // Mat. 270531: abertura urbana do INSS com CEP, CIF e CNPJ com espaços no OCR
    const ocr270531 = `
      MATRÍCULA Nº 270.531 CNM 124594.2.0270531-13
      São Paulo, 01 de dezembro de 2026
      IMOVEL: APARTAMENTO nº 406, situado na rua Padre Benedito Maria Cardoso, nº 20, CEP 03169-060, área global de 75,53m2.
      CONTRIBUINTE nº 031 102 0102-1
      PROPRIETARIO: INSTITUTO NACIONAL DO SEGURO SOCIAL - INSS, CNPJ/MF nº 29 979 036/0339-01.
      Av. 01, em 01 de dezembro de 2026- (PRENOTAÇÃO nº 650.684 de 17/11/2026). Ofício SEI nº 89/2026 do INSS.
    `;
    const r270531 = classificarAtoMapaRegistral({
      matricula: 270531,
      ano: 2026,
      mes: 12,
      cns: '124594',
      textoCompleto: ocr270531,
    });
    expect(r270531?.payloadJson.cif).toBe('031.102.0102-1');
    const im270 = (r270531?.payloadJson.dados_imovel as Array<Record<string, unknown>>)[0]!;
    expect(im270.cep).toBe('03169-060');
    expect(im270.numero_logradouro).toBe('20');
    expect(im270.area_m2).toBe(75.53);
    const p270 = r270531?.payloadJson.dados_pessoa as Array<Record<string, unknown>>;
    expect(p270[0]?.estado_civil).toBe(7);
    expect(p270[0]?.cpf_cnpj).toBe('29979036033901');

    // Mat. 165830: Cancelamento de Arrolamento (PGFN) deve ser DESCARTADO
    const r165830 = classificarAtoMapaRegistral({
      matricula: 165830,
      ano: 2026,
      mes: 3,
      cns: '124594',
      numeroAto: '06',
      tipoAto: 2,
      textoCompleto: `
        MATRÍCULA Nº 165830
        Av. 06, em 24 de março de 2026- (PRENOTAÇÃO nº 626.702 de 13/03/2026).
        Pelo Ofício SEI Nº 12483/2026/MF, procedo a presente averbação para constar o CANCELAMENTO DO ARROLAMENTO registrado sob o nº 04.
      `,
    });
    expect(r165830?.statusInicial).toBe('DESCARTADO');
    expect(r165830?.categoriaExclusao).toBe('CONSTRICAO_CAUTELAR');
  });

  it('v2.6.39: filtra "deste Estado" do alienante (161235 R.44), descarta cláusulas restritivas (Av.45/Av.15), descarta loteamento COHAB (71003) e extrai UTM 23S', () => {
    // 1. Mat. 161235 R.44 + Av.45 reais com UTM 23S no cabeçalho
    const ocr161235 = `
      MATRÍCULA Nº 161.235 CNM: 124594.2.0161235-41
      IMÓVEL: Sítio Iguatemi, tem início no ponto 1, de coordenadas UTM 353.830.898 (X) e 7.389.888.047 (Y),
      até o ponto 2, de coordenadas UTM 353.884.035 (X) e 7.389.908.712 (Y), até o ponto 4, UTM 354.231204 (X) e 7.389.694.267 (Y);
      encerrando a área total de 402.675,33m2. INCRA 638.358.397.890-7 NIRF 2387446-5 SICAR-SP 35503080220810.
      R.40 JOÃO MARCHETTI, viúvo, CPF/MF nº 003.230.398-04.
      R. 44, em 30 de março de 2026- (PRENOTAÇÃO nº 626.595 de 13/03/2026).
      Pela escritura de 27/11/2025 (livro nº 2.464, fls. 283/296), do 1º Tabelião de Notas da Comarca de Sorocaba, deste Estado,
      JOÃO MARCHETTI, viúvo, já qualificado, DOOU a seus filhos e netas:
      1) DOMINGOS HUMBERTO URBANO MARCHETTI casado com CARLA GOLDMAN;
      2) WALDEMAR MARCHETTI SOBRINHO casado com CLAUDIA ZAN MARCHETTI;
      já qualificados, a parte ideal correspondente a 10,7925% do imóvel, avaliada em R$62.530,56.
      Av. 45, em 30 de março de 2026- (PRENOTAÇÃO nº 626.595 de 13/03/2026).
      Da escritura de 27/11/2025, que originou o R.44, verifica-se que, o doador: JOÃO MARCHETTI, viúvo, declarou que a doação é feita da parte disponível e impôs sobre a referida parte ideal as cláusulas de IMPENHORABILIDADE e INCOMUNICABILIDADE.
    `;
    const blocos161 = extrairBlocosAtosNoPeriodo(ocr161235, 2026, 3);
    expect(blocos161).toHaveLength(2);

    const r44 = classificarAtoMapaRegistral({
      matricula: 161235,
      ano: 2026,
      mes: 3,
      cns: '124594',
      textoCompleto: ocr161235,
      textoAtoMes: blocos161[0]!.bloco,
      numeroAto: blocos161[0]!.numeroAto,
      tipoAto: blocos161[0]!.tipoAto,
      dataAtoIso: blocos161[0]!.dataAtoIso,
    });
    expect(r44?.statusInicial).toBe('PENDENTE_REVISAO');
    const pessoasR44 = r44?.payloadJson.dados_pessoa as Array<Record<string, unknown>>;
    const alienantesR44 = pessoasR44.filter((p) => p.condicao_parte === 1);
    expect(alienantesR44.some((p) => p.nome_completo === 'deste Estado')).toBe(false);
    expect(alienantesR44.some((p) => String(p.nome_completo).includes('JOÃO MARCHETTI') && p.cpf_cnpj === '00323039804')).toBe(true);
    expect(r44?.geoMetadata?.utmPointsCount).toBeGreaterThanOrEqual(3);
    expect(r44?.geoMetadata?.areaHaExtraida).toBeCloseTo(40.2675, 3);

    const av45 = classificarAtoMapaRegistral({
      matricula: 161235,
      ano: 2026,
      mes: 3,
      cns: '124594',
      textoCompleto: ocr161235,
      textoAtoMes: blocos161[1]!.bloco,
      numeroAto: blocos161[1]!.numeroAto,
      tipoAto: blocos161[1]!.tipoAto,
      dataAtoIso: blocos161[1]!.dataAtoIso,
    });
    expect(av45?.statusInicial).toBe('DESCARTADO');
    expect(av45?.categoriaExclusao).toBe('CLAUSULA_RESTRITIVA');

    // 2. Mat. 71003 Av.99 e Av.100: Conjunto Habitacional Sítio dos Franças / COHAB -> DESCARTADO RURAL_URBANIZADO
    const ocr71003 = `
      MATRÍCULA Nº 71.003 CNM: 124594.2.0071003-10
      IMOVEL: UMA AREA DE TERRAS, I.N.C.R.A: No.638.358.404.195-4 (area maior).
      PROPRIETARIA: COMPANHIA METROPOLITANA DE HABITAÇÃO DE SÃO PAULO - COHAB-SP.
      Av. 99, em 19 de março de 2026- (PRENOTAÇÃO nº 626.142 de 09/03/2026).
      DESMEMBRA-SE do imóvel objeto desta matrícula, o TERRENO situado na rua Tauro, antiga rua um, constituído pelo lote nº 58 da quadra nº 01, do loteamento denominado "Conjunto Habitacional Sitio dos Franças", em virtude de transmissão feita pela proprietaria conforme R.01 da matrícula nº 260.634.
      Av. 100, em 24 de março de 2026- (PRENOTAÇÃO nº 626.143 de 09/03/2026).
      DESMEMBRA-SE do imóvel objeto desta matrícula, o TERRENO situado na rua Solange da Pureza Santos Lemos, constituído pelo lote nº 109, da quadra nº 02, do "Conjunto Habitacional Sítio dos Franças", conforme R.01 da matrícula nº 260.646.
    `;
    const blocos71 = extrairBlocosAtosNoPeriodo(ocr71003, 2026, 3);
    expect(blocos71).toHaveLength(2);
    for (const bl of blocos71) {
      const cls = classificarAtoMapaRegistral({
        matricula: 71003,
        ano: 2026,
        mes: 3,
        cns: '124594',
        textoCompleto: ocr71003,
        textoAtoMes: bl.bloco,
        numeroAto: bl.numeroAto,
        tipoAto: bl.tipoAto,
        dataAtoIso: bl.dataAtoIso,
      });
      expect(cls?.statusInicial).toBe('DESCARTADO');
      expect(cls?.categoriaExclusao).toBe('RURAL_URBANIZADO');
    }

    // 3. Conversão UTM 23S real (209114 e 209116 com OCR dupla vírgula E=355,721,44)
    const pt = utm23sToLatLon(353830.898, 7389888.047);
    expect(pt.lat).toBeCloseTo(-23.594926, 4);
    expect(pt.lon).toBeCloseTo(-46.43255, 4);
    const geoOcrErr = extrairGeoMetadataDoOcr(
      'ponto 1 N=7.389.024,50 e E=355.836,26 até ponto 5 (N=7.387.759,53 e E=355,721,44)',
      31.245,
    );
    expect(geoOcrErr.utmPointsCount).toBe(2);
    expect(geoOcrErr.areaHaExtraida).toBe(31.245);
  });

  it('v2.6.42: extrai CAR federal com pontos, descarta INCRA_CANCELADO, CONDOMINIO_INCORPORACAO_URBANA, AVERBACAO_PESSOAL_ACESSORIA e corrige 237997 R.05', () => {
    // 1. CAR Federal com pontos a cada 4 caracteres
    expect(
      extrairCarFederal('Recibo CAR nº SP-3550308-FBDC.66F4.3392.4F93.964D.804C.7963.ED3D no SICAR'),
    ).toBe('SP-3550308-FBDC66F433924F93964D804C7963ED3D');

    // 2. INCRA_CANCELADO (Av.14 cancela INCRA em 08/04/2026; Av.15/R.16 posteriores descartados)
    const ocr127237 = `
      MATRÍCULA Nº 127.237 - IMÓVEL RURAL, INCRA 638.358.000.001-0.
      Av. 14, em 08 de abril de 2026- Procede-se à presente averbação para constar que o cadastramento do imóvel matriculado junto ao INCRA sob nº 638.358.000.001-0 foi cancelado por perda das características como rural e inserção no perímetro urbano.
      R. 16, em 15 de abril de 2026- Pela escritura de venda e compra, FULANO VENDEU o imóvel a BELTRANO por R$ 500.000,00.
    `;
    for (const bl of extrairBlocosAtosNoPeriodo(ocr127237, 2026, 4)) {
      const res = classificarAtoMapaRegistral({
        matricula: 127237,
        ano: 2026,
        mes: 4,
        cns: '124594',
        textoCompleto: ocr127237,
        textoAtoMes: bl.bloco,
        numeroAto: bl.numeroAto,
        tipoAto: bl.tipoAto,
        dataAtoIso: bl.dataAtoIso,
      });
      expect(res?.statusInicial).toBe('DESCARTADO');
      expect(res?.categoriaExclusao).toBe('INCRA_CANCELADO');
      expect(res?.motivoDescarte).toContain('Av.14');
    }

    // 3. CONDOMINIO_INCORPORACAO_URBANA (MCMV privado descarta; INSS urbano mantém ativo)
    const ocr197994 = `
      MATRÍCULA Nº 197.994 - INCORPORAÇÃO IMOBILIÁRIA do Condomínio Residencial Ágata, antigo imóvel INCRA 638.000.000.000-0.
      Av. 05, em 10 de maio de 2026- DESMEMBRAMENTO DE UNIDADES AUTÔNOMAS - APARTAMENTO nº 102.
    `;
    const rCond = classificarAtoMapaRegistral({
      matricula: 197994,
      ano: 2026,
      mes: 5,
      cns: '124594',
      textoCompleto: ocr197994,
    });
    expect(rCond?.statusInicial).toBe('DESCARTADO');
    expect(rCond?.categoriaExclusao).toBe('CONDOMINIO_INCORPORACAO_URBANA');

    const ocrInss270531 = `
      MATRÍCULA Nº 270.531 - São Paulo, 04 de dezembro de 2026.
      IMÓVEL: Conjunto Residencial Vila Nova, Apartamento nº 12, Rua das Flores, nº 100.
      PROPRIETÁRIO: INSTITUTO NACIONAL DO SEGURO SOCIAL - INSS, CNPJ 29.979.036/0339-01.
    `;
    const rInss = classificarAtoMapaRegistral({
      matricula: 270531,
      ano: 2026,
      mes: 12,
      cns: '124594',
      textoCompleto: ocrInss270531,
    });
    expect(rInss?.statusInicial).toBe('PENDENTE_REVISAO');
    expect(rInss?.natureza).toBe('URBANO_FEDERAL');

    // 4. Caso real 237997: Av.03/Av.04/Av.06 -> AVERBACAO_PESSOAL_ACESSORIA; R.05 -> alienante + casal + Sítio Paiolzinho + 19,409%
    const ocr237997 = `
      MATRÍCULA Nº 237.997 - São Paulo, 10 de maio de 2010.
      IMÓVEL: Uma área de terras no Sítio Paiolzinho, no Bairro do Lajeado, com área de 56.115,82 m², dividindo com a Gleba B-3.
      PROPRIETÁRIA: MARIA DAS GRAÇAS GARCIA BUENO, brasileira, solteira, CPF/MF nº 738.567.898-04. INCRA nº 638.358.671.959-7.
      Av. 03, em 02 de abril de 2026- (PRENOTAÇÃO nº 627.022 de 17/03/2026). Faço constar a alteração do estado civil de MARIA DAS GRAÇAS GARCIA BUENO, já qualificada, em virtude de haver contraído matrimônio com NICOLAI DRAGUS, CPF/MF nº 628.488.288-20, passando ela a chamar MARIA DAS GRAÇAS GARCIA BUENO DRAGUS.
      Av. 04, em 02 de abril de 2026- (PRENOTAÇÃO nº 627.022 de 17/03/2026). À vista do termo de óbito, faço constar que o estado civil de MARIA DAS GRAÇAS GARCIA BUENO DRAGUS passou a ser o de VIÚVA.
      R. 05, em 02 de abril de 2026-(PRENOTAÇÃO nº 627.022 de 17/03/2026). Pela escritura de 05/02/2026 (livro nº 4.225, fls. 37/44), rerratificada por outra de 13/03/2026, ambas do 24º Tabelião de Notas, desta Capital, MARIA DAS GRAÇAS GARCIA BUENO DRAGUS, viúva, atualmente residente e domiciliada nesta Capital, na rua Avanhandava, nº 40, ap. 1301, já qualificada, VENDEU a ANTONIO PINHO DE AZEVEDO, português, comerciante, RG nº 3.641.705-1-SSP/SP e CPF/MF nº 231.086.308-49, casado sob o regime da comunhão de bens, antes da vigência da Lei nº 6.515/77, com ANTONIA LOPES JIMENEZ DE AZEVEDO, espanhola, do lar, RNE nº W-512.947-1-CGPI/DIREX/DPF e CPF/MF nº 065.767.928-32, residentes e domiciliados em Embu das Artes, deste Estado, na rua Planalto, nº 251, a parte ideal correspondente a 19,409% do imóvel pelo valor de R$75.000,00.
      Av. 06, em 02 de abril de 2026- (PRENOTAÇÃO nº 627.022 de 17/03/2026). Declarou que a aquisição do imóvel matriculado noticiada no citado registro, destina-se à atividade empresarial, sendo afetada ao ativo da empresa.
    `;
    const blocos237 = extrairBlocosAtosNoPeriodo(ocr237997, 2026, 4);
    expect(blocos237).toHaveLength(4);
    const cls237 = blocos237.map((bl) =>
      classificarAtoMapaRegistral({
        matricula: 237997,
        ano: 2026,
        mes: 4,
        cns: '124594',
        textoCompleto: ocr237997,
        textoAtoMes: bl.bloco,
        numeroAto: bl.numeroAto,
        tipoAto: bl.tipoAto,
        dataAtoIso: bl.dataAtoIso,
      })!,
    );
    expect(cls237[0]?.statusInicial).toBe('DESCARTADO');
    expect(cls237[0]?.categoriaExclusao).toBe('AVERBACAO_PESSOAL_ACESSORIA');
    expect(cls237[1]?.statusInicial).toBe('DESCARTADO');
    expect(cls237[1]?.categoriaExclusao).toBe('AVERBACAO_PESSOAL_ACESSORIA');
    expect(cls237[3]?.statusInicial).toBe('DESCARTADO');
    expect(cls237[3]?.categoriaExclusao).toBe('AVERBACAO_PESSOAL_ACESSORIA');

    const r05 = cls237[2]!;
    expect(r05.statusInicial).toBe('PENDENTE_REVISAO');
    expect(r05.payloadJson.nome_imovel).toBe('Sítio Paiolzinho');
    const pessoas = r05.payloadJson.dados_pessoa as Array<Record<string, unknown>>;
    expect(pessoas).toHaveLength(3);
    expect(pessoas[0]).toMatchObject({
      condicao_parte: 1,
      nome_completo: 'MARIA DAS GRAÇAS GARCIA BUENO DRAGUS',
      cpf_cnpj: '73856789804',
      percentual: 19.409,
    });
    expect(pessoas[1]).toMatchObject({
      condicao_parte: 2,
      nome_completo: 'ANTONIO PINHO DE AZEVEDO',
      cpf_cnpj: '23108630849',
      estado_civil: 2,
      regime_bens: 2,
      percentual: 9.7045,
    });
    expect(pessoas[2]).toMatchObject({
      condicao_parte: 2,
      nome_completo: 'ANTONIA LOPES JIMENEZ DE AZEVEDO',
      cpf_cnpj: '06576792832',
      estado_civil: 2,
      regime_bens: 2,
      percentual: 9.7045,
    });

    // 5. Formal de Partilha judicial com Vara da Família ativa decisao_jud = true
    const ocrPartilha = `
      MATRÍCULA Nº 12.406 - INCRA 638.358.000.001-0.
      R. 16, em 15 de julho de 2026- Pelo Formal de Partilha expedido pela 2ª Vara da Família e Sucessões (autos da ação de Inventário e Partilha nº 1002345-12.2025), partilhou-se o imóvel...
    `;
    const rPart = classificarAtoMapaRegistral({
      matricula: 12406,
      ano: 2026,
      mes: 7,
      cns: '124594',
      textoCompleto: ocrPartilha,
    });
    expect(rPart?.decisaoJud).toBe(true);
    expect(rPart?.payloadJson.decisao_jud).toBe(true);
  });
});
