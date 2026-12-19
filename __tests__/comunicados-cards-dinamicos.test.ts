import { describe, expect, it } from 'vitest';
import {
  buildComunicadosConfirmadosCsv,
  buildResumoComunicadosConfirmados,
  buildResumoComunicadosPendentes,
  type ComunicadoPendenteSource,
} from '@/lib/rh/comunicados-pendentes';

const SAMPLE_COMUNICADOS: ComunicadoPendenteSource[] = [
  {
    id: 'com-1',
    titulo: 'Novembro Azul - 2026',
    data: '04/11/2026',
    status: 'PUBLICADO',
    total: 3,
    ciencias: 2,
    auditorias: [
      {
        id: 'a1',
        colaboradorNome: 'Ana Silva',
        setor: 'Atendimento',
        email: 'ana@7risp.com.br',
        visualizou: true,
        dataCiencia: '05/11/2026 09:10',
        ipMascarado: '10.0.0.x',
      },
      {
        id: 'a2',
        colaboradorNome: 'Bruno Costa',
        setor: 'TI',
        email: 'bruno@7risp.com.br',
        visualizou: true,
        dataCiencia: '05/11/2026 10:00',
        ipMascarado: '10.0.0.x',
      },
      {
        id: 'a3',
        colaboradorNome: 'Carla Dias',
        setor: 'Registro',
        email: 'carla@7risp.com.br',
        visualizou: false,
        dataCiencia: 'Pendente',
        ipMascarado: '—',
      },
    ],
  },
  {
    id: 'com-2',
    titulo: 'Edição 47 - 2026',
    data: '16/11/2026',
    status: 'PUBLICADO',
    total: 2,
    ciencias: 1,
    auditorias: [
      {
        id: 'b1',
        colaboradorNome: 'Ana Silva',
        setor: 'Atendimento',
        email: 'ana@7risp.com.br',
        visualizou: true,
        dataCiencia: '17/11/2026 08:30',
        ipMascarado: '10.0.0.x',
      },
      {
        id: 'b2',
        colaboradorNome: 'Bruno Costa',
        setor: 'TI',
        email: 'bruno@7risp.com.br',
        visualizou: true,
        dataCiencia: 'Pendente',
        ipMascarado: '—',
      },
    ],
  },
  {
    id: 'com-arq',
    titulo: 'Comunicado Arquivado',
    data: '01/01/2026',
    status: 'ARQUIVADO',
    total: 5,
    ciencias: 5,
    auditorias: [],
  },
];

describe('Comunicados — Cards Dinâmicos (Adesão e Pendências)', () => {
  it('calcula adesão geral e agrupa ciências confirmadas apenas de comunicados publicados', () => {
    const resumo = buildResumoComunicadosConfirmados(SAMPLE_COMUNICADOS);

    expect(resumo.totalConfirmadas).toBe(3);
    expect(resumo.totalEsperado).toBe(5);
    expect(resumo.taxaGeralPercent).toBe(60);
    expect(resumo.totalColaboradores).toBe(2);
    expect(resumo.adesaoPorComunicado.map((c) => c.id)).toEqual(['com-1', 'com-2']);
    expect(resumo.adesaoPorComunicado[0]?.percentual).toBe(67);
    expect(resumo.adesaoPorComunicado[1]?.percentual).toBe(50);

    // Ana confirmou 2 comunicados, Bruno confirmou 1
    expect(resumo.colaboradores[0]?.colaboradorNome).toBe('Ana Silva');
    expect(resumo.colaboradores[0]?.totalConfirmadas).toBe(2);
    expect(resumo.colaboradores[1]?.colaboradorNome).toBe('Bruno Costa');
    expect(resumo.colaboradores[1]?.totalConfirmadas).toBe(1);
  });

  it('filtra confirmados por comunicado, setor e busca', () => {
    const porComunicado = buildResumoComunicadosConfirmados(SAMPLE_COMUNICADOS, {
      comunicadoId: 'com-2',
    });
    expect(porComunicado.totalColaboradores).toBe(1);
    expect(porComunicado.colaboradores[0]?.colaboradorNome).toBe('Ana Silva');

    const porSetor = buildResumoComunicadosConfirmados(SAMPLE_COMUNICADOS, {
      setor: 'TI',
    });
    expect(porSetor.totalColaboradores).toBe(1);
    expect(porSetor.colaboradores[0]?.colaboradorNome).toBe('Bruno Costa');

    const porBusca = buildResumoComunicadosConfirmados(SAMPLE_COMUNICADOS, {
      busca: 'silva',
    });
    expect(porBusca.totalColaboradores).toBe(1);
    expect(porBusca.colaboradores[0]?.colaboradorNome).toBe('Ana Silva');
  });

  it('gera CSV de confirmados protegido contra formula injection', () => {
    const csv = buildComunicadosConfirmadosCsv([
      {
        key: 'x',
        colaboradorNome: '=SUM(A1:A2)',
        setor: 'TI',
        email: 'x@7risp.com.br',
        totalConfirmadas: 1,
        comunicados: [
          {
            comunicadoId: 'com-1',
            comunicadoTitulo: 'Aviso +Teste',
            comunicadoData: '04/11/2026',
            dataCiencia: '05/11/2026 09:00',
          },
        ],
      },
    ]);
    expect(csv.startsWith('Nome,Setor,Email,Qtd Confirmadas,Comunicados Confirmados')).toBe(true);
    expect(csv).toContain("\"'=SUM(A1:A2)\"");
  });

  it('mantém regressão intacta em buildResumoComunicadosPendentes', () => {
    const pendentes = buildResumoComunicadosPendentes(SAMPLE_COMUNICADOS);
    expect(pendentes.totalPendencias).toBe(2);
    expect(pendentes.totalColaboradores).toBe(2);
    expect(pendentes.totalComunicadosComPendencia).toBe(2);
  });
});
