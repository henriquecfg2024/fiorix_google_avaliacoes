import { describe, expect, it } from 'vitest';
import { parseAtoRichText } from '@/lib/qualificacao-registral/ato-rtf-parser';
import type { QualificacaoDossieDTO } from '@/lib/qualificacao-registral/connector-bridge';
import {
  converterMinutaParaRtfEntry,
  extrairMarcadoresPendentesMinuta,
  normalizarMinutaPosLlm,
  planejarAtosDoProtocolo7Ri,
  resolverSlugPrompt7Ri,
} from '@/lib/qualificacao-registral/redator-atos-engine';
import { buildRtfDocument7Ri } from '@/lib/qualificacao-registral/rtf-generator-7ri';

function makeBaseDossie(overrides?: Partial<QualificacaoDossieDTO>): QualificacaoDossieDTO {
  return {
    processo: {
      id: 999,
      webriIdentificador: null,
      protocoloLocal: 651853,
      numeroProtocoloExterno: '651853',
      naturezaDescricao: 'Instrumento Particular',
      roboStatus: 'concluido',
      roboAtualizadoEm: '2026-12-21T12:00:00Z',
      dataBaseProtocolo: '2026-11-30',
      dataLimiteValidade: '2026-12-30',
      dataLimiteTemPendencia: false,
      encerradoEm: null,
      temResumoEscritura: true,
      matriculas: ['144277'],
      resumoEscrituraJson: {
        valorNegocio: 'R$ 1.050.000,00',
        texto: 'Compra e venda com alienação fiduciária em garantia (Lei 9.514/97).',
      },
      verificacoesRoboJson: null,
      resumoEscrituraExtraidoEm: '2026-12-21T12:00:00Z',
    },
    documentos: [],
    matriculas: [
      {
        numeroMatricula: '144277',
        matriculaId: 1,
        ordem: 1,
        origem: 'TITULO',
        ultimoAtoSequencia: 5,
        ultimoAtoNumeroTipo: 'Av. 05',
        totalAtos: 6,
        ultimoAtoSequenciaWebri: 5,
        dataConsultaWebri: '2026-12-21T12:00:00Z',
        titulares: [],
        indisponibilidadesAtivas: [],
        indisponibilidadesBaixadas: [],
        filiacoes: [],
      },
    ],
    contraditorios: [],
    exameMaisRecente: null,
    pendencias: [],
    atos: [],
    vvrResultados: [],
    avisosDegradacao: [],
    ...overrides,
  };
}

describe('Fase 2 — Motor Redator Multi-Ato 7º RI (Pré-WebRI)', () => {
  it('mapeia corretamente os principais negócios jurídicos para os slugs dos 200 prompts', () => {
    expect(resolverSlugPrompt7Ri('Compra e venda', 'REGISTRO')).toBe('00-compra-e-venda');
    expect(resolverSlugPrompt7Ri('Alienação fiduciária', 'REGISTRO')).toBe(
      '14-alienacao-fiduciaria',
    );
    expect(resolverSlugPrompt7Ri('Extinção de alienação fiduciária', 'AVERBACAO')).toBe(
      '15-extincao-alienacao-fiduciaria',
    );
    expect(resolverSlugPrompt7Ri('Alteração de cadastro de contribuinte (SQL)', 'AVERBACAO')).toBe(
      '01-alteracao-cadastro-contribuintes',
    );
    expect(resolverSlugPrompt7Ri('Casamento com comunicação de bens', 'AVERBACAO')).toBe(
      '03a-casamento-com-comunicacao-de-bens',
    );
    expect(resolverSlugPrompt7Ri('Divórcio', 'AVERBACAO')).toBe('05a-divorcio');
    expect(resolverSlugPrompt7Ri('Partilha por óbito', 'REGISTRO')).toBe('23-partilha-por-obito');
    expect(resolverSlugPrompt7Ri('Doação', 'REGISTRO')).toBe('24-doacao');
  });

  it('detecta template quebrado do SiplanIA na Alienação Fiduciária (cenário #651853)', () => {
    const dossie = makeBaseDossie({
      atos: [
        {
          id: 101,
          tipoAto: 'Registro',
          livro: '144277',
          sequencia: '6',
          origemRegistro: 'IA',
          sreiAtoCatalogoId: 10,
          dataRegistro: null,
          registradoEm: null,
          custas: null,
          notaRegistroTexto: null,
          ultimaVersaoTexto:
            'R. 06, em ({registro_data_extenso}) - (PRENOTAÇÃO n° 651853 de 30/11/2026). VENDERAM o imóvel.',
          ultimaVersaoOrigem: 'IA',
          ultimaVersaoEm: null,
        },
        {
          id: 102,
          tipoAto: 'Registro',
          livro: '144277',
          sequencia: '7',
          origemRegistro: 'IA',
          sreiAtoCatalogoId: 63,
          dataRegistro: null,
          registradoEm: null,
          custas: null,
          notaRegistroTexto: null,
          ultimaVersaoTexto:
            'Em 06 de abril de 2022 Pela Escritura Pública do 1ºTabelião de Notas de São Paulo, datado de 25 de janeiro de 2024.',
          ultimaVersaoOrigem: 'IA',
          ultimaVersaoEm: null,
        },
      ],
    });

    const plano = planejarAtosDoProtocolo7Ri({ dossie });
    expect(plano).toHaveLength(2);
    expect(plano[0]?.promptSlugPreferido).toBe('00-compra-e-venda');
    expect(plano[0]?.templateIncompletoOriginal).toBe(false);
    expect(plano[1]?.promptSlugPreferido).toBe('14-alienacao-fiduciaria');
    expect(plano[1]?.templateIncompletoOriginal).toBe(true);
  });

  it('planeja Av. prévia + Compra e Venda + Alienação Fiduciária em modo Pré-WebRI (atos = [])', () => {
    const dossie = makeBaseDossie({
      atos: [],
      exameMaisRecente: {
        id: 1,
        naturezaNome: 'Compra e venda com alienação fiduciária',
        statusGeral: 'ok',
        resumoTexto: null,
        geradoNotaDevolutiva: false,
        geradoNotaRegistro: false,
        totalPerguntas: 1,
        perguntasCorretas: 1,
        perguntasIncorretas: 0,
        perguntasAtencao: 0,
        resumoDesatualizado: false,
        resumoGeradoEm: null,
        perguntas: [
          {
            id: 50,
            ordem: 1,
            perguntaTitulo: 'Averbação de casamento',
            perguntaTexto: 'Vendedores compraram solteiros e vendem casados?',
            perguntaObrigatoria: true,
            cor: 'amarelo',
            respostaIa: 'Necessária averbação prévia de casamento.',
            documentoEncontrado: null,
            paginaEncontrado: null,
            trechoDocumento: null,
            gerarAverbacao: true,
          },
        ],
      },
    });

    const plano = planejarAtosDoProtocolo7Ri({ dossie });
    expect(plano.map((p) => p.codigoPrevisto)).toEqual(['Av. 06', 'R. 07', 'R. 08']);
    expect(plano.map((p) => p.promptSlugPreferido)).toEqual([
      '03a-casamento-com-comunicacao-de-bens',
      '00-compra-e-venda',
      '14-alienacao-fiduciaria',
    ]);
    expect(plano.every((p) => p.atoSiplaniaId === null)).toBe(true);
  });

  it('normaliza saída LLM, extrai marcadores e faz round-trip RTF válido para Editor WebRI', () => {
    const bruto = `\`\`\`text
R. 07, em (Aguardando Registro) - (PRENOTAÇÃO nº 651853 de 30/11/2026).
Pelo instrumento, **VIVIANE** e **VAGNO** ALIENARAM FIDUCIARIAMENTE o imóvel ao **BANCO SANTANDER** com prazo [NÃO INFORMADO: carência] e [PENDÊNCIA DE ANÁLISE: conferir ITBI].
selo: 124594331FAKE123456
\`\`\``;
    const norm = normalizarMinutaPosLlm(
      bruto,
      {
        chaveLocal: 'prewebri-af',
        atoSiplaniaId: null,
        ordem: 2,
        tipoAto: 'REGISTRO',
        codigoPrevisto: 'R. 07',
        matricula: '144277',
        nomeNegocio: 'Alienação fiduciária',
        motivo: 'Garantia',
        origem: 'INFERIDO_TITULO_PRE_WEBRI',
        templateIncompletoOriginal: true,
        promptSlugPreferido: '14-alienacao-fiduciaria',
        termoBuscaPrompt: 'Alienação fiduciária',
      },
      '651853',
      '30/11/2026',
    );
    expect(norm).toContain('({registro_data_extenso})');
    expect(norm).toContain('PRENOTAÇÃO n° 651853');
    expect(norm).not.toContain('selo:');
    expect(norm).not.toContain('```');

    const marc = extrairMarcadoresPendentesMinuta(norm);
    expect(marc.naoInformados).toEqual(['[NÃO INFORMADO: carência]']);
    expect(marc.pendencias).toEqual(['[PENDÊNCIA DE ANÁLISE: conferir ITBI]']);

    const entry = converterMinutaParaRtfEntry(norm, {
      codigoAto: 'R. 07',
      tipoAto: 'REGISTRO',
      protocoloExterno: '651853',
      dataProtocolo: '30/11/2026',
    });
    const rtf = buildRtfDocument7Ri([entry]);
    const parsed = parseAtoRichText(rtf);
    expect(parsed.isRtf).toBe(true);
    expect(parsed.plainText).toContain('R. 07');
    expect(parsed.plainText).toContain('PRENOTAÇÃO n° 651853');
    expect(parsed.plainText).toContain('BANCO SANTANDER');
  });
});
