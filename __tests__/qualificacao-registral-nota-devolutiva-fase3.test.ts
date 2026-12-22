import { describe, expect, it } from 'vitest';
import type { QualificacaoDossieDTO } from '@/lib/qualificacao-registral/connector-bridge';
import type { ExigenciaNotaDTO } from '@/lib/qualificacao-registral/dossie-workspace';
import {
  converterPrecedenteAcervoParaExigencia,
  extrairAlertasVigenciaPrecedentes,
  montarConsultasAcervoParaProtocolo,
  montarNotaDevolutivaDeterministica7Ri,
  sanitizarTextoNotaDevolutivaPosLlm,
  type PrecedenteAcervoNota7RiDTO,
} from '@/lib/qualificacao-registral/redator-nota-devolutiva-engine';

function buildDossieMock(overrides?: Partial<QualificacaoDossieDTO['processo']>): QualificacaoDossieDTO {
  return {
    processo: {
      id: 9001,
      recepcaoId: 100,
      protocoloLocal: '490123',
      numeroProtocoloExterno: '490.123',
      dataRecepcao: '2026-12-20',
      dataLimiteValidade: '2027-01-19',
      naturezaDescricao: 'Escritura Pública de Compra e Venda com Alienação Fiduciária',
      statusCodigo: null,
      statusDescricao: null,
      aprovado: null,
      resumoEscrituraJson: null,
      roboAtualizadoEm: null,
      ...overrides,
    },
    matriculas: [
      {
        id: 1,
        numeroMatricula: '123456',
        textoOcr: null,
        ultimoAtoSequencia: 5,
        ultimoAtoSequenciaWebri: 5,
      },
    ],
    atos: [],
    documentos: [],
    pendencias: [],
    exameMaisRecente: {
      id: 1,
      naturezaNome: 'Compra e Venda',
      statusGeral: 'ATENCAO',
      resumoTexto: null,
      geradoNotaDevolutiva: false,
      geradoNotaRegistro: false,
      totalPerguntas: 1,
      perguntasCorretas: 0,
      perguntasIncorretas: 1,
      perguntasAtencao: 0,
      resumoDesatualizado: false,
      resumoGeradoEm: null,
      perguntas: [
        {
          id: 10,
          ordem: 1,
          perguntaTitulo: 'Outorga conjugal ausente na escritura',
          perguntaTexto: null,
          perguntaObrigatoria: true,
          cor: 'vermelho',
          respostaIa: 'Falta assinatura do cônjuge',
          documentoEncontrado: null,
          paginaEncontrado: null,
          trechoDocumento: null,
          gerarAverbacao: false,
        },
      ],
    },
    vvrResultados: [],
  } as unknown as QualificacaoDossieDTO;
}

const PRECEDENTE_ATUAL: PrecedenteAcervoNota7RiDTO = {
  id: 'nd-atual-1',
  fator: 'FISCAL_TRIBUTARIO',
  tipoTitulo: 'COMPRA_E_VENDA',
  tituloCurto: 'Ausência de guia de ITBI quitada',
  textoExigenciaAnon: 'Apresentar guia de ITBI-SP quitada com comprovante bancário ou reconhecimento de imunidade.',
  normasCitadas: ['LRP art. 289', 'Lei SP 11.331/2002'],
  precedentesCitados: ['CSM-SP Ap. 12345'],
  pastasOrigem: ['2026'],
  frequenciaTotal: 42,
  ocorrencias20252026: 18,
  primeiroAno: 2021,
  ultimoAno: 2026,
  statusVigenciaAcervo: 'ATUAL_2025_2026',
  conferirVigencia: false,
  alertaVigencia: null,
  score: 0.92,
};

const PRECEDENTE_ANTIGO: PrecedenteAcervoNota7RiDTO = {
  id: 'nd-old-1',
  fator: 'CONTINUIDADE',
  tipoTitulo: 'ESCRITURA',
  tituloCurto: 'Averbação prévia de casamento',
  textoExigenciaAnon: 'Apresentar certidão de casamento atualizada para averbação prévia.',
  normasCitadas: ['LRP art. 195', 'LRP art. 167 II 5'],
  precedentesCitados: [],
  pastasOrigem: ['2019'],
  frequenciaTotal: 11,
  ocorrencias20252026: 0,
  primeiroAno: 2018,
  ultimoAno: 2019,
  statusVigenciaAcervo: 'HISTORICA_CONFERIR_VIGENCIA',
  conferirVigencia: true,
  alertaVigencia: 'Precedente de 2019',
  score: 0.55,
};

describe('Fase 3 — Redator de Nota Devolutiva 7º RI (motor puro)', () => {
  it('converte precedente atual e histórico preservando fator, normas e alerta de vigência', () => {
    const atual = converterPrecedenteAcervoParaExigencia(PRECEDENTE_ATUAL);
    expect(atual.fator).toBe('FISCAL_TRIBUTARIO');
    expect(atual.baseLegal).toContain('LRP art. 289');
    expect(atual.baseLegal).toContain('CSM-SP Ap. 12345');
    expect(atual.conferirVigencia).toBe(false);
    expect(atual.referenciaPaginaOuAto).toBe('Acervo 7º RI (2026, 42x)');
    expect(atual.statusReexame).toBe('PENDENTE');

    const antigo = converterPrecedenteAcervoParaExigencia(PRECEDENTE_ANTIGO);
    expect(antigo.fator).toBe('CONTINUIDADE');
    expect(antigo.conferirVigencia).toBe(true);
    expect(antigo.referenciaPaginaOuAto).toBe('Acervo 7º RI (2019, 11x)');
  });

  it('gera alertas de vigência apenas para precedentes anteriores a 2025', () => {
    const alertas = extrairAlertasVigenciaPrecedentes([PRECEDENTE_ATUAL, PRECEDENTE_ANTIGO]);
    expect(alertas).toHaveLength(1);
    expect(alertas[0]).toContain('Averbação prévia de casamento');
    expect(alertas[0]).toContain('2019');
  });

  it('monta consultas deduplicadas por fator e usa fallback quando não há exigências', () => {
    const dossie = buildDossieMock();
    const semEx = montarConsultasAcervoParaProtocolo({ dossie, exigencias: [] });
    expect(semEx.length).toBeGreaterThanOrEqual(2);
    expect(semEx[0]?.consulta).toContain('Compra e Venda');
    expect(semEx.some((c) => c.consulta.includes('Outorga conjugal'))).toBe(true);

    const comEx: ExigenciaNotaDTO[] = [
      {
        id: 'e1',
        fator: 'FISCAL_TRIBUTARIO',
        titulo: 'Falta guia ITBI',
        descricao: 'Apresentar guia quitada.',
        baseLegal: 'LRP art. 289',
        conferirVigencia: false,
        statusReexame: 'PENDENTE',
      },
      {
        id: 'e2',
        fator: 'CONTINUIDADE',
        titulo: 'Casamento não averbado',
        descricao: 'Averbar certidão.',
        baseLegal: 'LRP art. 195',
        conferirVigencia: true,
        statusReexame: 'ATENDIDA',
      },
    ];
    const consultas = montarConsultasAcervoParaProtocolo({ dossie, exigencias: comEx });
    expect(consultas).toHaveLength(1);
    expect(consultas[0]?.fator).toBe('FISCAL_TRIBUTARIO');
  });

  it('monta Nota Devolutiva formal do 7º RI, respeita ordenação por fator e modoReexame', () => {
    const exigencias: ExigenciaNotaDTO[] = [
      {
        id: 'e-fisc',
        fator: 'FISCAL_TRIBUTARIO',
        titulo: 'Apresentar ITBI quitado',
        descricao: 'Juntar guia paga.',
        baseLegal: 'LRP art. 289',
        conferirVigencia: false,
        statusReexame: 'PENDENTE',
      },
      {
        id: 'e-cont',
        fator: 'CONTINUIDADE',
        titulo: 'Averbar casamento',
        descricao: 'Apresentar certidão atualizada.',
        baseLegal: 'LRP art. 195',
        conferirVigencia: true,
        statusReexame: 'ATENDIDA',
      },
    ];

    const nota1 = montarNotaDevolutivaDeterministica7Ri({
      numeroProtocolo: '490.123',
      dataProtocolo: '2026-12-20',
      matriculas: ['123456'],
      naturezaTitulo: 'Compra e Venda',
      dataLimiteValidade: '2027-01-19',
      exigencias,
      precedentes: [PRECEDENTE_ATUAL, PRECEDENTE_ANTIGO],
      modoReexame: false,
    });
    expect(nota1).toContain('7º OFICIAL DE REGISTRO DE IMÓVEIS DA CAPITAL');
    expect(nota1).toContain('NOTA DEVOLUTIVA — EXIGÊNCIAS REGISTRAIS');
    expect(nota1).toContain('art. 205');
    expect(nota1).toContain('art. 198');
    // Continuidade (order 2) vem antes de Fiscal (order 5)
    expect(nota1.indexOf('Averbar casamento')).toBeLessThan(
      nota1.indexOf('Apresentar ITBI quitado'),
    );
    expect(nota1).toContain('[conferir vigência normativa atual]');

    const notaReexame = montarNotaDevolutivaDeterministica7Ri({
      numeroProtocolo: '490.123',
      matriculas: ['123456'],
      exigencias,
      precedentes: [PRECEDENTE_ATUAL],
      modoReexame: true,
    });
    expect(notaReexame).toContain('REEXAME (2ª ENTRADA)');
    expect(notaReexame).not.toContain('Averbar casamento');
    expect(notaReexame).toContain('Apresentar ITBI quitado');
  });

  it('sanitiza markdown e remove qualquer vazamento de termos internos na saída da LLM', () => {
    const raw = `\`\`\`text
Segue a nota devolutiva:
7º OFICIAL DE REGISTRO DE IMÓVEIS DA CAPITAL
BLOCO INTERNO: anotação secreta do escrevente
Gate Nominal aprovado na trilha WORM
1. [Fiscal] Apresentar guia ITBI quitada.
\`\`\``;

    const clean = sanitizarTextoNotaDevolutivaPosLlm(raw);
    expect(clean).not.toContain('```');
    expect(clean).not.toContain('Segue a nota devolutiva');
    expect(clean).not.toContain('BLOCO INTERNO');
    expect(clean).not.toContain('WORM');
    expect(clean).not.toContain('Gate Nominal');
    expect(clean).toContain('7º OFICIAL DE REGISTRO DE IMÓVEIS DA CAPITAL');
    expect(clean).toContain('1. [Fiscal] Apresentar guia ITBI quitada.');
  });
});
