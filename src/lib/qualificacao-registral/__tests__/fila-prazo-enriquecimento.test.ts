import { describe, expect, it } from 'vitest';
import {
  calcularPrazoEstimadoPrenotacao,
  enriquecerPrazoFilaItem,
  normalizarDataIsoSomenteDia,
  normalizarNaturezaTitulo,
  resolverNaturezaTituloFila,
  sortFilaQualificacao,
} from '../fila-sort';

describe('fila-prazo-enriquecimento', () => {
  it('normaliza datas YYYY-MM-DD e descarta datas sentinela do SQL Server legado', () => {
    expect(normalizarDataIsoSomenteDia('2027-01-15')).toBe('2027-01-15');
    expect(normalizarDataIsoSomenteDia('2027-01-15T00:00:00.000Z')).toBe('2027-01-15');
    expect(normalizarDataIsoSomenteDia(new Date('2027-01-22T00:00:00.000Z'))).toBe('2027-01-22');
    expect(normalizarDataIsoSomenteDia('1900-01-01T00:00:00.000Z')).toBeNull();
    expect(normalizarDataIsoSomenteDia('1901-12-31')).toBeNull();
    expect(normalizarDataIsoSomenteDia('data-invalida')).toBeNull();
    expect(normalizarDataIsoSomenteDia(null)).toBeNull();
  });

  it('calcula prazo estimado +30 dias corridos com segurança', () => {
    expect(calcularPrazoEstimadoPrenotacao('2026-12-28T14:30:00.000Z', 30)).toBe(
      '2027-01-27T00:00:00.000Z',
    );
    expect(calcularPrazoEstimadoPrenotacao(null, 30)).toBeNull();
    expect(calcularPrazoEstimadoPrenotacao('data-invalida', 30)).toBeNull();
  });

  it('respeita a hierarquia oficial do WebRI (Previsão > Expira > SiplanIA > Dossiê > Estimado)', () => {
    const base = {
      id: 654215,
      dataLimiteValidade: null as string | null,
      dataBaseProtocolo: '2026-12-21T13:01:00.000Z' as string | null,
    };

    // 1. Data Previsão WebRI (15/01/2027) sobrescreve SiplanIA (27/01/2027) e mantém Expira (22/01/2027)
    expect(
      enriquecerPrazoFilaItem(
        { ...base, dataLimiteValidade: '2027-01-27T00:00:00.000Z' },
        {
          webriDtPrevisao: '2027-01-15',
          webriDtExpira: '2027-01-22',
          dossieDataLimite: '2027-01-27T00:00:00.000Z',
          tarefaDataAberturaMaisAntiga: '2026-12-21T00:00:00.000Z',
        },
      ),
    ).toMatchObject({
      dataLimiteValidade: '2027-01-15',
      prazoPrevisaoWebri: '2027-01-15',
      prazoExpiraWebri: '2027-01-22',
      prazoOrigem: 'WEBRI_PREVISAO',
      prazoEstimado: false,
    });

    // 2. Sem Previsão WebRI, Data Expira WebRI sobrescreve SiplanIA (27/01/2027)
    expect(
      enriquecerPrazoFilaItem(
        { ...base, dataLimiteValidade: '2027-01-27T00:00:00.000Z' },
        {
          webriDtPrevisao: null,
          webriDtExpira: '2027-01-22',
          dossieDataLimite: '2027-01-27T00:00:00.000Z',
        },
      ),
    ).toMatchObject({
      dataLimiteValidade: '2027-01-22',
      prazoPrevisaoWebri: null,
      prazoExpiraWebri: '2027-01-22',
      prazoOrigem: 'WEBRI_EXPIRA',
      prazoEstimado: false,
    });

    // 3. Sem datas WebRI, mantém SiplanIA
    expect(
      enriquecerPrazoFilaItem(
        { ...base, dataLimiteValidade: '2027-01-05T00:00:00.000Z' },
        {
          webriDtPrevisao: '1900-01-01',
          webriDtExpira: null,
          dossieDataLimite: '2027-01-08T00:00:00.000Z',
        },
      ),
    ).toMatchObject({
      dataLimiteValidade: '2027-01-05T00:00:00.000Z',
      prazoPrevisaoWebri: null,
      prazoExpiraWebri: null,
      prazoOrigem: 'SIPLANIA',
      prazoEstimado: false,
    });

    // 4. Usa dossiê FIORIX se WebRI e SiplanIA vierem vazios
    expect(
      enriquecerPrazoFilaItem(base, {
        dossieDataLimite: new Date('2027-01-08T00:00:00.000Z'),
        tarefaDataAberturaMaisAntiga: '2026-12-01T00:00:00.000Z',
      }),
    ).toMatchObject({
      dataLimiteValidade: '2027-01-08T00:00:00.000Z',
      prazoOrigem: 'DOSSIE',
      prazoEstimado: false,
    });

    // 5. Estima +30d por dataBaseProtocolo se não houver fontes oficiais
    expect(
      enriquecerPrazoFilaItem(
        { ...base, dataBaseProtocolo: '2026-12-10T10:00:00.000Z' },
        {
          dossieDataLimite: null,
          tarefaDataAberturaMaisAntiga: '2026-12-01T00:00:00.000Z',
        },
      ),
    ).toMatchObject({
      dataLimiteValidade: '2027-01-09T00:00:00.000Z',
      prazoOrigem: 'ESTIMADO',
      prazoEstimado: true,
    });

    // 6. Estima +30d por tarefaDataAberturaMaisAntiga como fallback
    expect(
      enriquecerPrazoFilaItem(
        { ...base, dataBaseProtocolo: null },
        {
          dossieDataLimite: null,
          tarefaDataAberturaMaisAntiga: '2026-12-01T00:00:00.000Z',
        },
      ),
    ).toMatchObject({
      dataLimiteValidade: '2026-12-31T00:00:00.000Z',
      prazoOrigem: 'ESTIMADO',
      prazoEstimado: true,
    });

    // 7. Sem nenhuma fonte, mantém null
    expect(
      enriquecerPrazoFilaItem({ ...base, dataBaseProtocolo: null }, {}),
    ).toMatchObject({
      dataLimiteValidade: null,
    });
  });

  it('ordena por prazo mais urgente (asc) suportando YYYY-MM-DD e mantendo nulos ao final', () => {
    const items = [
      {
        id: 10,
        numeroProtocoloExterno: '654660',
        protocoloLocal: 654660,
        roboStatus: 'AGUARDANDO',
        roboAtualizadoEm: null,
        matriculas: [],
        naturezaDescricao: null,
        dataLimiteValidade: '2027-01-22',
        dataLimiteTemPendencia: true,
      },
      {
        id: 11,
        numeroProtocoloExterno: '654600',
        protocoloLocal: 654600,
        roboStatus: 'CONCLUIDO',
        roboAtualizadoEm: null,
        matriculas: [],
        naturezaDescricao: 'Escritura',
        dataLimiteValidade: null,
        dataLimiteTemPendencia: false,
      },
      {
        id: 12,
        numeroProtocoloExterno: '654610',
        protocoloLocal: 654610,
        roboStatus: 'CONCLUIDO',
        roboAtualizadoEm: null,
        matriculas: [],
        naturezaDescricao: 'Compra e Venda',
        dataLimiteValidade: '2027-01-15',
        dataLimiteTemPendencia: false,
      },
    ];

    expect(
      sortFilaQualificacao(items, { key: 'prazo', dir: 'asc' }).map((i) => i.id),
    ).toEqual([12, 10, 11]);
  });

  it('normaliza e resolve natureza do título com fallback do WebRI sem sobrescrever SiplanIA', () => {
    // Normalização de espaços internos e placeholders
    expect(normalizarNaturezaTitulo('  Venda   e  Compra  ')).toBe('Venda e Compra');
    expect(normalizarNaturezaTitulo('—')).toBeNull();
    expect(normalizarNaturezaTitulo('-')).toBeNull();
    expect(normalizarNaturezaTitulo('–')).toBeNull();
    expect(normalizarNaturezaTitulo('n/a')).toBeNull();
    expect(normalizarNaturezaTitulo('NA')).toBeNull();
    expect(normalizarNaturezaTitulo('   ')).toBeNull();
    expect(normalizarNaturezaTitulo(null)).toBeNull();

    // Fallback para WebRI quando SiplanIA estiver vazio/placeholder
    expect(resolverNaturezaTituloFila(null, 'Escritura')).toBe('Escritura');
    expect(resolverNaturezaTituloFila('', 'Escritura')).toBe('Escritura');
    expect(resolverNaturezaTituloFila('   ', 'Escritura')).toBe('Escritura');
    expect(resolverNaturezaTituloFila('—', 'Escritura')).toBe('Escritura');
    expect(resolverNaturezaTituloFila('-', 'Escritura')).toBe('Escritura');

    // Preserva natureza já informada pelo SiplanIA
    expect(
      resolverNaturezaTituloFila(
        'Incorporação Imobiliária',
        'Instrumento Particular - Condomínios',
      ),
    ).toBe('Incorporação Imobiliária');

    // Ambos vazios ou placeholders retornam null
    expect(resolverNaturezaTituloFila('—', 'N/A')).toBeNull();
    expect(resolverNaturezaTituloFila(undefined, '')).toBeNull();
  });
});
