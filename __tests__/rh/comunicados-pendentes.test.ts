import { describe, expect, it } from "vitest";
import {
  buildComunicadosPendentesCsv,
  buildResumoComunicadosPendentes,
  type ComunicadoPendenteSource,
} from "@/lib/rh/comunicados-pendentes";

const SAMPLE_COMUNICADOS: ComunicadoPendenteSource[] = [
  {
    id: "com-1",
    titulo: "Edição 47 - Setembro/Outubro 2026",
    data: "16/11/2026, 17:20",
    status: "PUBLICADO",
    total: 3,
    ciencias: 1,
    auditorias: [
      {
        id: "com-1-u1",
        colaboradorNome: "Ana Souza",
        setor: "Atendimento",
        email: "ana@7risp.com.br",
        visualizou: true,
        dataCiencia: "17/11/2026, 09:00:00",
        ipMascarado: "10.0.0.x",
      },
      {
        id: "com-1-u2",
        colaboradorNome: "Bruno Lima",
        setor: "Registro",
        email: "bruno@7risp.com.br",
        visualizou: true,
        dataCiencia: "Pendente",
        ipMascarado: "10.0.0.x",
      },
      {
        id: "com-1-u3",
        colaboradorNome: "Carla Dias",
        setor: "TI",
        email: "carla@7risp.com.br",
        visualizou: false,
        dataCiencia: "Pendente",
        ipMascarado: "—",
      },
    ],
  },
  {
    id: "com-2",
    titulo: "Novembro Azul - 2026",
    data: "04/11/2026, 19:43",
    status: "PUBLICADO",
    total: 3,
    ciencias: 2,
    auditorias: [
      {
        id: "com-2-u1",
        colaboradorNome: "Ana Souza",
        setor: "Atendimento",
        email: "ana@7risp.com.br",
        visualizou: true,
        dataCiencia: "05/11/2026, 08:15:00",
        ipMascarado: "10.0.0.x",
      },
      {
        id: "com-2-u2",
        colaboradorNome: "Bruno Lima",
        setor: "Registro",
        email: "bruno@7risp.com.br",
        visualizou: false,
        dataCiencia: "Pendente",
        ipMascarado: "—",
      },
      {
        id: "com-2-u3",
        colaboradorNome: "Carla Dias",
        setor: "TI",
        email: "carla@7risp.com.br",
        visualizou: true,
        dataCiencia: "06/11/2026, 10:00:00",
        ipMascarado: "10.0.0.x",
      },
    ],
  },
  {
    id: "com-3",
    titulo: "Edição 46 - Julho/Agosto 2026",
    data: "07/10/2026, 22:46",
    status: "PUBLICADO",
    total: 3,
    ciencias: 2,
    auditorias: [
      {
        id: "com-3-u2",
        colaboradorNome: "Bruno Lima",
        setor: "Registro",
        email: "bruno@7risp.com.br",
        visualizou: false,
        dataCiencia: "Pendente",
        ipMascarado: "—",
      },
    ],
  },
  {
    id: "com-arq",
    titulo: "Comunicado Arquivado",
    data: "01/09/2026, 10:00",
    status: "ARQUIVADO",
    total: 3,
    ciencias: 0,
    auditorias: [
      {
        id: "com-arq-u1",
        colaboradorNome: "Ana Souza",
        setor: "Atendimento",
        email: "ana@7risp.com.br",
        visualizou: false,
        dataCiencia: "Pendente",
        ipMascarado: "—",
      },
    ],
  },
  {
    id: "com-exc",
    titulo: "Comunicado Excluído",
    data: "01/08/2026, 10:00",
    status: "EXCLUIDO",
    total: 3,
    ciencias: 0,
    auditorias: [
      {
        id: "com-exc-u1",
        colaboradorNome: "Ana Souza",
        setor: "Atendimento",
        email: "ana@7risp.com.br",
        visualizou: false,
        dataCiencia: "Pendente",
        ipMascarado: "—",
      },
    ],
  },
];

describe("buildResumoComunicadosPendentes", () => {
  it("ignora comunicados arquivados/excluídos e agrupa pendências nominais por colaborador", () => {
    const resumo = buildResumoComunicadosPendentes(SAMPLE_COMUNICADOS);

    expect(resumo.totalPendencias).toBe(4);
    expect(resumo.totalColaboradores).toBe(2);
    expect(resumo.totalComunicadosComPendencia).toBe(3);
    expect(resumo.hasDadosPendentesSemAuditoria).toBe(false);
    expect(resumo.setores).toEqual(["Registro", "TI"]);

    expect(resumo.colaboradores.map((c) => c.colaboradorNome)).toEqual([
      "Bruno Lima",
      "Carla Dias",
    ]);
    expect(resumo.colaboradores[0].totalPendencias).toBe(3);
    expect(resumo.colaboradores[0].totalVisualizadosSemConfirmar).toBe(1);
    expect(resumo.colaboradores[1].totalPendencias).toBe(1);
    expect(resumo.colaboradores[1].totalVisualizadosSemConfirmar).toBe(0);
  });

  it("ordena alfabeticamente em pt-BR quando há empate no número de pendências", () => {
    const resumo = buildResumoComunicadosPendentes([
      {
        id: "c1",
        titulo: "Aviso A",
        data: "10/12/2026",
        status: "PUBLICADO",
        total: 2,
        ciencias: 0,
        auditorias: [
          {
            id: "1",
            colaboradorNome: "Zelia Alves",
            setor: "Financeiro",
            email: "zelia@7risp.com.br",
            visualizou: false,
            dataCiencia: "Pendente",
            ipMascarado: "—",
          },
          {
            id: "2",
            colaboradorNome: "Ágata Mendes",
            setor: "Atendimento",
            email: "agata@7risp.com.br",
            visualizou: false,
            dataCiencia: "Pendente",
            ipMascarado: "—",
          },
        ],
      },
    ]);

    expect(resumo.colaboradores.map((c) => c.colaboradorNome)).toEqual([
      "Ágata Mendes",
      "Zelia Alves",
    ]);
  });

  it("filtra corretamente por comunicadoId, setor, busca e statusVisualizacao", () => {
    const porComunicado = buildResumoComunicadosPendentes(SAMPLE_COMUNICADOS, {
      comunicadoId: "com-2",
    });
    expect(porComunicado.totalPendencias).toBe(1);
    expect(porComunicado.colaboradores[0].colaboradorNome).toBe("Bruno Lima");

    const porSetor = buildResumoComunicadosPendentes(SAMPLE_COMUNICADOS, {
      setor: "TI",
    });
    expect(porSetor.totalColaboradores).toBe(1);
    expect(porSetor.colaboradores[0].colaboradorNome).toBe("Carla Dias");

    const porBuscaEmail = buildResumoComunicadosPendentes(SAMPLE_COMUNICADOS, {
      busca: "CARLA@7RISP",
    });
    expect(porBuscaEmail.colaboradores).toHaveLength(1);

    const porBuscaTitulo = buildResumoComunicadosPendentes(SAMPLE_COMUNICADOS, {
      busca: "Novembro Azul",
    });
    expect(porBuscaTitulo.colaboradores.map((c) => c.colaboradorNome)).toEqual(["Bruno Lima"]);

    const apenasVisualizou = buildResumoComunicadosPendentes(SAMPLE_COMUNICADOS, {
      statusVisualizacao: "VISUALIZOU",
    });
    expect(apenasVisualizou.totalColaboradores).toBe(1);
    expect(apenasVisualizou.totalPendencias).toBe(1);
    expect(apenasVisualizou.colaboradores[0].comunicados[0].comunicadoId).toBe("com-1");

    const naoVisualizou = buildResumoComunicadosPendentes(SAMPLE_COMUNICADOS, {
      statusVisualizacao: "NAO_VISUALIZOU",
    });
    expect(naoVisualizou.totalColaboradores).toBe(2);
    expect(naoVisualizou.totalPendencias).toBe(3);
  });

  it("sinaliza hasDadosPendentesSemAuditoria quando comunicado publicado tem pendência sem lista nominal", () => {
    const resumo = buildResumoComunicadosPendentes([
      {
        id: "com-novo",
        titulo: "Novo Comunicado",
        data: "15/12/2026",
        status: "PUBLICADO",
        total: 60,
        ciencias: 0,
      },
    ]);

    expect(resumo.hasDadosPendentesSemAuditoria).toBe(true);
    expect(resumo.totalColaboradores).toBe(0);
    expect(resumo.comunicadosOpcoes[0].pendentesCount).toBe(60);
  });
});

describe("buildComunicadosPendentesCsv", () => {
  it("sanitiza células contra CSV injection (=, +, -, @)", () => {
    const csv = buildComunicadosPendentesCsv([
      {
        key: "x",
        colaboradorNome: "=CMD('calc')",
        setor: "+TI",
        email: "@evil",
        totalPendencias: 1,
        totalVisualizadosSemConfirmar: 0,
        comunicados: [
          {
            comunicadoId: "c1",
            comunicadoTitulo: "-Malicious",
            comunicadoData: "15/12/2026",
            visualizou: false,
          },
        ],
      },
    ]);

    const lines = csv.split("\n");
    expect(lines[0]).toBe("Nome,Setor,Email,Qtd Pendencias,Comunicados Pendentes,Status Visualizacao");
    expect(lines[1]).toContain("\"'=CMD('calc')\"");
    expect(lines[1]).toContain("\"'+TI\"");
    expect(lines[1]).toContain("\"'@evil\"");
    expect(lines[1]).toContain("\"'-Malicious\"");
  });
});
