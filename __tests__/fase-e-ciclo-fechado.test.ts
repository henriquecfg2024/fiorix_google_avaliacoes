import { describe, expect, it } from 'vitest';
import { ranquearPromptsParaCalibracao7Ri } from '@/lib/qualificacao-registral/atos-webri-padrao-ouro-engine';
import type { QualificacaoProcessoFilaDTO } from '@/lib/qualificacao-registral/connector-bridge';
import {
  montarTextoNotaDevolutivaLimpa,
  type ExigenciaNotaDTO,
} from '@/lib/qualificacao-registral/dossie-workspace';
import { selecionarCandidatosTriagemLote } from '@/lib/qualificacao-registral/pre-analise-engine';
import {
  analisarCumprimentoExigenciasDeterministico,
  atualizarStatusReexameItem,
  identificarDocumentosReentrada,
} from '@/lib/qualificacao-registral/reexame-engine';

function buildFilaItem(
  id: number,
  roboStatus: string,
  naturezaDescricao = 'Escritura Pública de Venda e Compra',
): QualificacaoProcessoFilaDTO {
  return {
    id,
    webriIdentificador: null,
    protocoloLocal: id,
    numeroProtocoloExterno: String(id),
    naturezaDescricao,
    roboStatus,
    roboAtualizadoEm: null,
    dataBaseProtocolo: '2026-12-23T12:00:00.000Z',
    dataLimiteValidade: '2027-01-15',
    dataLimiteTemPendencia: false,
    encerradoEm: null,
    temResumoEscritura: roboStatus === 'concluido',
    matriculas: ['42212'],
  };
}

describe('Fase E — Ciclo Fechado IA (Calibração + Pré-Robô em Lote + Reexame Assistido)', () => {
  it('ranquearPromptsParaCalibracao7Ri prioriza prompts com maior taxa de edição e sugere ajuste objetivo', () => {
    const ranked = ranquearPromptsParaCalibracao7Ri([
      {
        promptSlug: '00-compra-e-venda',
        negocioNome: 'Venda e Compra',
        similaridadeGeralPct: 92,
        aderenciaEstruturalPct: 95,
        diferencasDetectadas: [],
      },
      {
        promptSlug: '15-extincao-alienacao-fiduciaria',
        negocioNome: 'Extinção de Alienação Fiduciária',
        similaridadeGeralPct: 58,
        aderenciaEstruturalPct: 70,
        diferencasDetectadas: [
          '2 marcador(es) [NÃO INFORMADO] preenchido(s) pelo escrevente no WebRI',
        ],
      },
      {
        promptSlug: '15-extincao-alienacao-fiduciaria',
        negocioNome: 'Extinção de Alienação Fiduciária',
        similaridadeGeralPct: 64,
        aderenciaEstruturalPct: 74,
        diferencasDetectadas: [
          '2 marcador(es) [NÃO INFORMADO] preenchido(s) pelo escrevente no WebRI',
        ],
      },
      {
        promptSlug: '14-alienacao-fiduciaria',
        negocioNome: 'Alienação Fiduciária',
        similaridadeGeralPct: 78,
        aderenciaEstruturalPct: 84,
        diferencasDetectadas: ['Minuta FIORIX 40% mais extensa que a versão do WebRI'],
      },
    ]);

    expect(ranked).toHaveLength(3);
    expect(ranked[0].promptSlug).toBe('15-extincao-alienacao-fiduciaria');
    expect(ranked[0].prioridadeAjuste).toBe('ALTA');
    expect(ranked[0].taxaEdicaoMediaPct).toBe(39);
    expect(ranked[0].sugestaoCalibracao).toContain('Pré-Robô');

    expect(ranked[1].promptSlug).toBe('14-alienacao-fiduciaria');
    expect(ranked[1].prioridadeAjuste).toBe('MEDIA');

    expect(ranked[2].promptSlug).toBe('00-compra-e-venda');
    expect(ranked[2].prioridadeAjuste).toBe('OTIMA');
  });

  it('selecionarCandidatosTriagemLote inclui aguardando/contingência somente quando incluirPreRoboAguardando=true', () => {
    const fila: QualificacaoProcessoFilaDTO[] = [
      buildFilaItem(652770, 'concluido'),
      buildFilaItem(652771, 'aguardando'),
      buildFilaItem(652772, 'contingencia_webri'),
      buildFilaItem(652773, 'aguardando', 'Certidão de Inteiro Teor'),
    ];

    const somenteConcluidos = selecionarCandidatosTriagemLote({
      fila,
      dossiesPorProcesso: {},
      preQualPorProcesso: {},
      ocultarCertidoes: true,
    });
    expect(somenteConcluidos.map((i) => i.id)).toEqual([652770]);

    const comPreRobo = selecionarCandidatosTriagemLote({
      fila,
      dossiesPorProcesso: {},
      preQualPorProcesso: {},
      ocultarCertidoes: true,
      incluirPreRoboAguardando: true,
    });
    expect(comPreRobo.map((i) => i.id)).toEqual([652770, 652771, 652772]);
  });

  it('identificarDocumentosReentrada prioriza maior entrada e anexos comprobatórios', () => {
    const res = identificarDocumentosReentrada(
      [
        {
          nomeArquivo: 'TRASLADO_INICIAL.pdf',
          caminhoArquivo: '\\\\SRVFILES\\imagens\\IMAGENS\\TITULOS-VISUALIZA\\1\\TRASLADO_INICIAL.pdf',
          isTitulo: true,
          entrada: 1,
        },
        {
          nomeArquivo: '42212.ken',
          caminhoArquivo: '\\\\SRVFILES\\imagens\\IMAGENS\\LV2\\42212.ken',
          entrada: 2,
        },
        {
          nomeArquivo: 'GUIA_ITBI_QUITADA_SP.pdf',
          caminhoArquivo: '\\\\SRVFILES\\imagens\\IMAGENS\\TITULOS-VISUALIZA\\1\\GUIA_ITBI_QUITADA_SP.pdf',
          entrada: 2,
        },
      ],
      2,
    );

    expect(res.maiorEntrada).toBe(2);
    expect(res.novosDocumentosCount).toBe(1);
    expect(res.documentosPriorizados[0]?.nomeArquivo).toBe('GUIA_ITBI_QUITADA_SP.pdf');
    expect(res.documentosPriorizados[0]?.ehNovaEntrada).toBe(true);
  });

  it('analisarCumprimentoExigenciasDeterministico classifica itens sem vazar justificativa interna na Nota Devolutiva', () => {
    const exigencias: ExigenciaNotaDTO[] = [
      {
        id: 'ex-itbi',
        fator: 'FISCAL_TRIBUTARIO',
        titulo: 'Apresentar guia de recolhimento do ITBI quitada',
        descricao: 'Comprovar o pagamento integral do imposto municipal ITBI referente ao imóvel.',
        baseLegal: 'LRP, art. 289',
        conferirVigencia: false,
        statusReexame: 'PENDENTE',
      },
      {
        id: 'ex-cnd',
        fator: 'ESPECIALIDADE',
        titulo: 'Apresentar Habite-se e CND/INSS da construção',
        descricao: 'Juntar auto de conclusão e certidão previdenciária da obra.',
        baseLegal: 'LRP, art. 246',
        conferirVigencia: false,
        statusReexame: 'PENDENTE',
      },
    ];

    const analise = analisarCumprimentoExigenciasDeterministico({
      exigencias,
      maiorEntrada: 2,
      textosDocumentos: [
        {
          nomeArquivo: 'GUIA_ITBI_QUITADA_SP.pdf',
          entrada: 2,
          texto: 'PREFEITURA DE SAO PAULO - GUIA DE RECOLHIMENTO ITBI QUITADA integralmente.',
        },
      ],
    });

    const sugItbi = analise.sugestoes.find((s) => s.exigenciaId === 'ex-itbi');
    const sugCnd = analise.sugestoes.find((s) => s.exigenciaId === 'ex-cnd');

    expect(sugItbi?.statusSugerido).toBe('CUMPRIDA_PROVAVEL');
    expect(sugItbi?.statusReexameAlvo).toBe('ATENDIDA');
    expect(sugItbi?.confiancaPct).toBeGreaterThanOrEqual(72);

    expect(sugCnd?.statusSugerido).toBe('PENDENTE_SEM_EVIDENCIA');
    expect(sugCnd?.statusReexameAlvo).toBe('PENDENTE');

    // Aplica observação interna do reexame e garante que NÃO vaza na Nota Devolutiva externa
    const atualizadas = atualizarStatusReexameItem(
      exigencias,
      'ex-itbi',
      'ATENDIDA',
      sugItbi!.justificativaInterna,
    );
    const notaExterna = montarTextoNotaDevolutivaLimpa({
      numeroProtocolo: '652771',
      matriculas: ['42212'],
      naturezaTitulo: 'Venda e Compra',
      dataLimiteValidade: '2027-01-15',
      exigencias: atualizadas,
      modoReexame: true,
    });
    expect(notaExterna).not.toContain('GUIA_ITBI_QUITADA_SP.pdf');
    expect(notaExterna).not.toContain('Conferir visualmente antes de confirmar');
    expect(notaExterna).toContain('Habite-se');
  });
});
