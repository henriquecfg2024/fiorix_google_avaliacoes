import { describe, expect, it } from 'vitest';
import {
  calcularPrazoEstimadoPrenotacao,
  enriquecerPrazoFilaItem,
  sortFilaQualificacao,
} from '../fila-sort';

describe('fila-prazo-enriquecimento', () => {
  it('calcula prazo estimado +30 dias corridos com segurança', () => {
    expect(calcularPrazoEstimadoPrenotacao('2026-12-28T14:30:00.000Z', 30)).toBe(
      '2027-01-27T00:00:00.000Z',
    );
    expect(calcularPrazoEstimadoPrenotacao(null, 30)).toBeNull();
    expect(calcularPrazoEstimadoPrenotacao('data-invalida', 30)).toBeNull();
  });

  it('respeita a hierarquia de preenchimento de prazo', () => {
    const base = {
      id: 1,
      dataLimiteValidade: null as string | null,
      dataBaseProtocolo: '2026-12-10T10:00:00.000Z' as string | null,
    };

    // 1. Mantém oficial do SiplanIA
    expect(
      enriquecerPrazoFilaItem(
        { ...base, dataLimiteValidade: '2027-01-05T00:00:00.000Z' },
        {
          dossieDataLimite: '2027-01-08T00:00:00.000Z',
          tarefaDataAberturaMaisAntiga: '2026-12-01T00:00:00.000Z',
        },
      ),
    ).toMatchObject({
      dataLimiteValidade: '2027-01-05T00:00:00.000Z',
      prazoEstimado: false,
    });

    // 2. Usa dossiê FIORIX se SiplanIA vier vazio
    expect(
      enriquecerPrazoFilaItem(base, {
        dossieDataLimite: new Date('2027-01-08T00:00:00.000Z'),
        tarefaDataAberturaMaisAntiga: '2026-12-01T00:00:00.000Z',
      }),
    ).toMatchObject({
      dataLimiteValidade: '2027-01-08T00:00:00.000Z',
      prazoEstimado: false,
    });

    // 3. Estima +30d por dataBaseProtocolo se ambos estiverem ausentes
    expect(
      enriquecerPrazoFilaItem(base, {
        dossieDataLimite: null,
        tarefaDataAberturaMaisAntiga: '2026-12-01T00:00:00.000Z',
      }),
    ).toMatchObject({
      dataLimiteValidade: '2027-01-09T00:00:00.000Z',
      prazoEstimado: true,
    });

    // 4. Estima +30d por tarefaDataAberturaMaisAntiga como fallback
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
      prazoEstimado: true,
    });

    // 5. Sem nenhuma fonte, mantém null
    expect(
      enriquecerPrazoFilaItem({ ...base, dataBaseProtocolo: null }, {}),
    ).toMatchObject({
      dataLimiteValidade: null,
    });
  });

  it('ordena por prazo mais urgente (asc) mantendo nulos ao final', () => {
    const items = [
      {
        id: 10,
        numeroProtocoloExterno: '654660',
        protocoloLocal: 654660,
        roboStatus: 'AGUARDANDO',
        roboAtualizadoEm: null,
        matriculas: [],
        naturezaDescricao: null,
        dataLimiteValidade: '2027-01-27T00:00:00.000Z',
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
        dataLimiteValidade: '2027-01-03T00:00:00.000Z',
        dataLimiteTemPendencia: false,
      },
    ];

    expect(
      sortFilaQualificacao(items, { key: 'prazo', dir: 'asc' }).map((i) => i.id),
    ).toEqual([12, 10, 11]);
  });
});
