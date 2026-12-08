import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  calcularCnmOficial,
  calcularPrazoLegalCompetencia,
  isCompetenciaAnteriorExigencia,
  isCompetenciaEmAtraso,
  isCompetenciaMesVigente,
  isSicarSpEstadual,
  validarFormatoCarFederal,
  validarImovelIndividualOnrV130,
  validarJsonOnrV130,
  validarSeparacaoNatureza,
} from '@/lib/mapa-registral/onr-validator';

const FIXTURES_DIR = path.resolve(__dirname, 'fixtures/mapa-registral');

describe('Mapa Registral — Motor Oficial ONR ITN 003 v1.3.0 & Regras CNJ 195/2025', () => {
  it('valida itn003_2026_03_rurais_pronto_decisao_jud.json com 0 erros no validador oficial ONR', () => {
    const raw = fs.readFileSync(
      path.join(FIXTURES_DIR, 'itn003_2026_03_rurais_pronto_decisao_jud.json'),
      'utf8',
    );
    const res = validarJsonOnrV130(raw);
    expect(res.valid).toBe(true);
    expect(res.version).toBe('1.3.0');
    expect(res.propertyType).toBe('rural');
    expect(res.total).toBe(3);
    expect(res.errors).toEqual([]);
  });

  it('identifica exatamente os 5 erros de CAR obrigatório em itn003_2026_03_rurais_completo_revisao.json e aprova após preenchimento do CAR federal (41 chars)', () => {
    const raw = fs.readFileSync(
      path.join(FIXTURES_DIR, 'itn003_2026_03_rurais_completo_revisao.json'),
      'utf8',
    );
    const res = validarJsonOnrV130(raw);
    expect(res.valid).toBe(false);
    expect(res.total).toBe(8);
    expect(res.errors).toHaveLength(5);
    expect(res.errors.every((e) => e.field === 'car')).toBe(true);

    // Preenche CAR federal válido (UF-0000000-32 alfanuméricos) e garante 0 erros estruturais/ONR
    const parsed = JSON.parse(raw) as {
      version: string;
      cns: string;
      imoveis: Array<Record<string, unknown>>;
    };
    const fakeCar = 'SP-3550308-0123456789ABCDEF0123456789ABCDEF';
    expect(validarFormatoCarFederal(fakeCar)).toBe(true);
    for (const im of parsed.imoveis) {
      if (!im.decisao_jud) {
        im.car = fakeCar;
      }
    }
    const after = validarJsonOnrV130(parsed);
    expect(after.valid).toBe(true);
    expect(after.errors).toEqual([]);
  });

  it('rejeita SICAR-SP estadual de 14 dígitos e exige CAR federal de 41 caracteres', () => {
    expect(isSicarSpEstadual('35503080220810')).toBe(true);
    expect(isSicarSpEstadual('35503080220807')).toBe(true);
    expect(validarFormatoCarFederal('35503080220810')).toBe(false);
    expect(validarFormatoCarFederal('SP-3550308-ABCD1234ABCD1234ABCD1234ABCD1234')).toBe(true);
    expect(isSicarSpEstadual('SP-3550308-ABCD1234ABCD1234ABCD1234ABCD1234')).toBe(false);
  });

  it('calcula o CNM oficial conforme Provimento CNJ 143/2023 batendo 100% com o 7º RISP', () => {
    expect(calcularCnmOficial('124594', 6262)).toBe('124594.2.0006262-39');
    expect(calcularCnmOficial('124594', 20871)).toBe('124594.2.0020871-56');
    expect(calcularCnmOficial('124594', 7381)).toBe('124594.2.0007381-77');
    expect(calcularCnmOficial('124594', 161235)).toBe('124594.2.0161235-41');
    expect(calcularCnmOficial('124594', 209114)).toBe('124594.2.0209114-61');
    expect(calcularCnmOficial('124594', 153317)).toBe('124594.2.0153317-30');
  });

  it('exige separação entre imóveis rurais (tipo 2) e urbanos (tipo 1), regime_bens e coordenadas SIRGAS 2000 (nunca UTM)', () => {
    const sepMix = validarSeparacaoNatureza(
      [{ tipo_imovel: 2 }, { tipo_imovel: 1 }],
      'RURAL',
    );
    expect(sepMix.ok).toBe(false);

    // Casado (estado_civil = 2) sem regime_bens e polígono UTM devem falhar no validador oficial ONR
    const invalidUrban = validarImovelIndividualOnrV130({
      cns: '124594',
      imovel: {
        tipo_imovel: 1,
        contexto_urbano: 1,
        decisao_jud: false,
        motivo_envio: 1,
        tipo_matricula_transcricao: 1,
        numero_matricula: '247706',
        cnm: calcularCnmOficial('124594', 247706),
        situacao: '1',
        georreferenciamento: false,
        tipo_ato: 1,
        numero_ato: '3',
        ato: 4,
        alteracao_titularidade: 1,
        data_ato: '15/04/2026',
        valor_transacao: 100000,
        valor_imposto: 3000,
        dados_imovel: [
          {
            tipo_logradouro: 10,
            logradouro: 'Rua Serra de Jairé',
            cod_ibge_municipio: 3550308,
            uf: 35,
            poligono_imovel: [
              [345000, 7395000],
              [345010, 7395000],
              [345010, 7395010],
            ],
          },
        ],
        dados_pessoa: [
          {
            condicao_parte: 1,
            nome_completo: 'INSTITUTO NACIONAL DO SEGURO SOCIAL - INSS',
            estrangeiro: false,
            nao_CPF: false,
            cpf_cnpj: '29979036033901',
            relacao_juridica: 1,
            data_inicio_rel_juridica: '01/01/2010',
            data_fim_rel_juridica: '15/04/2026',
          },
          {
            condicao_parte: 2,
            nome_completo: 'ADQUIRENTE CASADO TESTE',
            estrangeiro: false,
            nao_CPF: false,
            cpf_cnpj: '05566872808',
            estado_civil: 2,
            relacao_juridica: 1,
            data_inicio_rel_juridica: '15/04/2026',
          },
        ],
      },
    });
    expect(invalidUrban.valid).toBe(false);
    const msgs = invalidUrban.errors.map((e) => `${e.path}:${e.message}`).join(' | ');
    expect(msgs.toLowerCase()).toMatch(/regime|utm|coordenada|latitude/);
  });

  it('calcula prazo legal (último dia útil do mês seguinte), mês vigente e atraso corretamente', () => {
    // Março/2026 -> Abril/2026: 30/04/2026 é quinta-feira
    const prazoMarco = calcularPrazoLegalCompetencia(2026, 3);
    expect(prazoMarco.toISOString().slice(0, 10)).toBe('2026-04-30');

    // Abril/2026 -> Maio/2026: 31/05/2026 é domingo, 30/05 é sábado -> sexta 29/05/2026
    const prazoAbril = calcularPrazoLegalCompetencia(2026, 4);
    expect(prazoAbril.toISOString().slice(0, 10)).toBe('2026-05-29');

    const refDec2026 = new Date('2026-12-08T15:00:00.000Z');
    expect(isCompetenciaAnteriorExigencia(2026, 1)).toBe(true);
    expect(isCompetenciaAnteriorExigencia(2026, 2)).toBe(true);
    expect(isCompetenciaAnteriorExigencia(2026, 3)).toBe(false);
    expect(isCompetenciaEmAtraso(2026, 1, refDec2026)).toBe(false);
    expect(isCompetenciaEmAtraso(2026, 2, refDec2026)).toBe(false);
    expect(isCompetenciaMesVigente(2026, 12, refDec2026)).toBe(true);
    expect(isCompetenciaMesVigente(2026, 11, refDec2026)).toBe(false);
    expect(isCompetenciaEmAtraso(2026, 10, refDec2026)).toBe(true); // prazo 30/11/2026 venceu
    expect(isCompetenciaEmAtraso(2026, 11, refDec2026)).toBe(false); // prazo 31/12/2026 ainda em curso em 08/12
  });

  it('valida com 0 erros no motor ONR Urbano v1.3.0 os casos reais de Abril/2026 (247706) e Dezembro/2026 (270531 e 270532)', () => {
    const urbanoVal = validarJsonOnrV130({
      version: '1.3.0',
      cns: '124594',
      imoveis: [
        {
          tipo_imovel: 1,
          contexto_urbano: 1,
          decisao_jud: false,
          motivo_envio: 1,
          tipo_matricula_transcricao: 1,
          numero_matricula: '247706',
          data_matricula: '26/03/2025',
          cnm: calcularCnmOficial('124594', 247706),
          situacao: '1',
          georreferenciamento: false,
          cif: '031.062.0037-5',
          protocolo_prenotacao: 628765,
          data_protocolo_prenotacao: '02/04/2026',
          tipo_ato: 1,
          numero_ato: '03',
          ato: 4,
          alteracao_titularidade: 1,
          valor_transacao: 17203,
          valor_imposto: 0,
          data_ato: '15/04/2026',
          dados_imovel: [
            {
              tipo_logradouro: 250,
              logradouro: 'Padre Benedito Maria Cardoso',
              numero_logradouro: '87',
              complemento: 'APARTAMENTO nº 407',
              cep: '00000000',
              cod_ibge_municipio: 3550308,
              uf: 35,
              area_m2: 139.04,
            },
          ],
          dados_pessoa: [
            {
              condicao_parte: 1,
              nome_completo: 'INSTITUTO NACIONAL DO SEGURO SOCIAL - INSS',
              estrangeiro: false,
              nao_CPF: false,
              cpf_cnpj: '29979036033901',
              estado_civil: 7,
              relacao_juridica: 1,
              data_inicio_rel_juridica: '26/03/2025',
              data_fim_rel_juridica: '15/04/2026',
              percentual: 100,
            },
            {
              condicao_parte: 2,
              nome_completo: 'SUELI ALVES JOAZEIRO',
              estrangeiro: false,
              nao_CPF: false,
              cpf_cnpj: '06500286863',
              estado_civil: 4,
              relacao_juridica: 1,
              data_inicio_rel_juridica: '15/04/2026',
              percentual: 100,
            },
          ],
        },
        {
          tipo_imovel: 1,
          contexto_urbano: 1,
          decisao_jud: false,
          motivo_envio: 1,
          tipo_matricula_transcricao: 1,
          numero_matricula: '270531',
          data_matricula: '01/12/2026',
          cnm: calcularCnmOficial('124594', 270531),
          situacao: '1',
          georreferenciamento: false,
          cif: '031.102.0102-1',
          protocolo_prenotacao: 650684,
          data_protocolo_prenotacao: '17/11/2026',
          tipo_ato: 2,
          numero_ato: '01',
          ato: 1,
          data_ato: '01/12/2026',
          dados_imovel: [
            {
              tipo_logradouro: 250,
              logradouro: 'Padre Benedito Maria Cardoso',
              numero_logradouro: '20',
              complemento: 'APARTAMENTO nº 406',
              cep: '03169-060',
              cod_ibge_municipio: 3550308,
              uf: 35,
              area_m2: 75.53,
            },
          ],
          dados_pessoa: [
            {
              nome_completo: 'INSTITUTO NACIONAL DO SEGURO SOCIAL - INSS',
              estrangeiro: false,
              nao_CPF: false,
              cpf_cnpj: '29979036033901',
              estado_civil: 7,
              relacao_juridica: 1,
              data_inicio_rel_juridica: '01/12/2026',
              percentual: 100,
            },
          ],
        },
        {
          tipo_imovel: 1,
          contexto_urbano: 1,
          decisao_jud: false,
          motivo_envio: 1,
          tipo_matricula_transcricao: 1,
          numero_matricula: '270532',
          data_matricula: '01/12/2026',
          cnm: calcularCnmOficial('124594', 270532),
          situacao: '1',
          georreferenciamento: false,
          cif: '031.062.0212-2',
          protocolo_prenotacao: 650685,
          data_protocolo_prenotacao: '17/11/2026',
          tipo_ato: 2,
          numero_ato: '01',
          ato: 1,
          data_ato: '01/12/2026',
          dados_imovel: [
            {
              tipo_logradouro: 250,
              logradouro: 'Padre Benedito Maria Cardoso',
              numero_logradouro: 'S/N',
              complemento: 'APARTAMENTO nº 408',
              cep: '03169-060',
              cod_ibge_municipio: 3550308,
              uf: 35,
              area_m2: 139.04,
            },
          ],
          dados_pessoa: [
            {
              nome_completo: 'INSTITUTO NACIONAL DO SEGURO SOCIAL - INSS',
              estrangeiro: false,
              nao_CPF: false,
              cpf_cnpj: '29979036033901',
              estado_civil: 7,
              relacao_juridica: 1,
              data_inicio_rel_juridica: '01/12/2026',
              percentual: 100,
            },
          ],
        },
      ],
    });
    expect(urbanoVal.valid).toBe(true);
    expect(urbanoVal.propertyType).toBe('urban');
    expect(urbanoVal.total).toBe(3);
    expect(urbanoVal.errors).toEqual([]);
  });
});
