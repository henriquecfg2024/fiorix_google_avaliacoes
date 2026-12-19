import { describe, expect, it } from 'vitest';
import { CONTROLE_IMPRESSOES_VAZIO, toYmdLocal } from '@/lib/controle-impressoes/estado-inicial';
import { getAnoMesAtualSp, getCompetenciaAtualSp } from '@/lib/bi/competencia';
import { getAnoPadraoEscalaFerias, getAnosSelectEscalaFerias } from '@/lib/ferias/ano-padrao';
import {
  montarResumoVisaoGeralCartorioVirtual,
  type AnotacaoTarefaDTO,
  type LoteImpressaoResumoDTO,
} from '@/lib/cartorio-virtual/repository';
import type { PedidoCertidaoDetalheDTO } from '@/lib/cartorio-virtual/types';

function makePedido(overrides: Partial<PedidoCertidaoDetalheDTO>): PedidoCertidaoDetalheDTO {
  return {
    id: 'ped-1',
    tenantId: 'tenant-1',
    numeroPedido: '100',
    statusComparacao: 'AGUARDANDO_EQUIPE',
    estadoOperacional: 'RECEBIDO',
    conferidoPeloEscrevente: false,
    pausadoPorAtoProcessamento: false,
    ...overrides,
  } as PedidoCertidaoDetalheDTO;
}

function makeAnotacao(status: AnotacaoTarefaDTO['status']): AnotacaoTarefaDTO {
  return {
    id: `anot-${status}`,
    tenantId: 'tenant-1',
    pedidoId: 'ped-1',
    status,
  } as AnotacaoTarefaDTO;
}

function makeLote(id: string): LoteImpressaoResumoDTO {
  return { id } as LoteImpressaoResumoDTO;
}

describe('Fase 0 — Controle de Impressões (data local e estado vazio honesto)', () => {
  it('formata datas no calendário local sem pular para o dia seguinte por causa do UTC', () => {
    const noiteLocal = new Date(2026, 11, 19, 23, 30, 0);
    expect(toYmdLocal(noiteLocal)).toBe('2026-12-19');

    const primeiroDiaMes = new Date(2027, 0, 1, 0, 5, 0);
    expect(toYmdLocal(primeiroDiaMes)).toBe('2027-01-01');
  });

  it('expõe estado inicial zerado sem nenhum número fictício', () => {
    expect(CONTROLE_IMPRESSOES_VAZIO.totalRegistros).toBe(0);
    expect(CONTROLE_IMPRESSOES_VAZIO.itens).toEqual([]);
    expect(CONTROLE_IMPRESSOES_VAZIO.operadores).toEqual([]);
    expect(CONTROLE_IMPRESSOES_VAZIO.evolucaoDiaria).toEqual([]);
    expect(CONTROLE_IMPRESSOES_VAZIO.certidaoStats.demanda).toBe(0);
    expect(CONTROLE_IMPRESSOES_VAZIO.livroStats.demanda).toBe(0);
  });
});

describe('Fase 0 — Competência e anos dinâmicos (Qualidade e Férias)', () => {
  it('calcula competência atual no fuso America/Sao_Paulo mesmo após 21h BRT', () => {
    // 2027-01-01 01:30 UTC = 2026-12-31 22:30 BRT
    const viradaUtc = new Date('2027-01-01T01:30:00Z');
    expect(getCompetenciaAtualSp(viradaUtc)).toBe('2026-12');
    expect(getAnoMesAtualSp(viradaUtc)).toEqual({ ano: 2026, mes: 12 });
  });

  it('calcula o ano padrão da escala de férias dinamicamente (out–dez aponta para o próximo ano)', () => {
    const dez2026 = new Date('2026-12-19T12:00:00Z');
    expect(getAnoPadraoEscalaFerias(dez2026)).toBe(2027);
    expect(getAnosSelectEscalaFerias(dez2026)).toEqual([2026, 2027, 2028]);

    const mar2027 = new Date('2027-03-10T12:00:00Z');
    expect(getAnoPadraoEscalaFerias(mar2027)).toBe(2027);
    expect(getAnosSelectEscalaFerias(mar2027)).toEqual([2026, 2027, 2028]);

    const nov2027 = new Date('2027-11-05T12:00:00Z');
    expect(getAnoPadraoEscalaFerias(nov2027)).toBe(2028);
    expect(getAnosSelectEscalaFerias(nov2027)).toEqual([2027, 2028, 2029]);
  });
});

describe('Fase 0 — Cartório Virtual (resumo sem consulta dobrada)', () => {
  it('calcula KPIs, anotações abertas e taxa de convergência a partir dos dados já carregados', () => {
    const pedidos: PedidoCertidaoDetalheDTO[] = [
      makePedido({
        id: 'p1',
        estadoOperacional: 'RECEBIDO',
        statusComparacao: 'CONVERGENTE',
        conferidoPeloEscrevente: true,
      }),
      makePedido({
        id: 'p2',
        estadoOperacional: 'EM_REVISAO_HUMANA',
        statusComparacao: 'DIVERGENTE',
        pausadoPorAtoProcessamento: true,
      }),
      makePedido({
        id: 'p3',
        estadoOperacional: 'AGUARDANDO_ATUALIZACAO_MATRICULA',
        statusComparacao: 'CONVERGENTE',
      }),
      makePedido({
        id: 'p4',
        estadoOperacional: 'EMITIDO',
        statusComparacao: 'AGUARDANDO_EQUIPE',
        conferidoPeloEscrevente: true,
      }),
      makePedido({
        id: 'p5',
        estadoOperacional: 'EM_CONFERENCIA',
        statusComparacao: 'CONVERGENTE',
      }),
    ];

    const anotacoes: AnotacaoTarefaDTO[] = [
      makeAnotacao('ABERTA'),
      makeAnotacao('EM_ANDAMENTO'),
      makeAnotacao('RESOLVIDA'),
      makeAnotacao('ARQUIVADA'),
    ];

    const lotes: LoteImpressaoResumoDTO[] = [makeLote('l1'), makeLote('l2')];

    const resumo = montarResumoVisaoGeralCartorioVirtual({
      pedidos,
      anotacoes,
      lotes,
      migracaoPendente: false,
      ambienteSintetico: false,
    });

    expect(resumo).toEqual({
      migracaoPendente: false,
      ambienteSintetico: false,
      totalPedidos: 5,
      conferidos: 2,
      naoConferidos: 3,
      recebidos: 1,
      emAndamento: 1,
      aptosEmissao: 0,
      emRevisaoHumana: 1,
      aguardandoAtualizacaoMatricula: 1,
      pausadosAtoProcessamento: 1,
      comFalhaOuPendencia: 0,
      entreguesOuConcluidos: 1,
      anotacoesAbertas: 2,
      lotesImpressaoGerados: 2,
      comparacaoPiloto: {
        totalAvaliados: 4,
        convergentes: 3,
        divergentes: 1,
        aguardandoEquipe: 1,
        taxaConvergenciaPercentual: 75,
      },
    });
  });
});
