import { describe, expect, it } from 'vitest';
import { parseAtoRichText } from '@/lib/qualificacao-registral/ato-rtf-parser';
import {
  anonimizarTextoNotaDevolutivaLgpd,
  classificarFatorNota7Ri,
  classificarTipoTituloNota,
  classificarVigenciaAcervo,
  extrairNormasEPrecedentes,
  segmentarNotaEmExigencias,
} from '@/lib/qualificacao-registral/devolucao-acervo-parser';
import {
  REGRAS_ANTI_ERRO_7RI,
  lintMinuta7Ri,
  lintPrompt7Ri,
} from '@/lib/qualificacao-registral/linter-7ri';
import {
  buildRtfDocument7Ri,
  escapeRtfText,
  markdownInlineToRtf,
  parseExamplesFromMarkdown,
} from '@/lib/qualificacao-registral/rtf-generator-7ri';

describe('Fase 1 — Linter 7º RI (Prompts e Minutas)', () => {
  const promptValido = `
Você é redator de atos de Registro de Imóveis.

PRINCÍPIOS
1. Dado ausente: [NÃO INFORMADO: nome do dado].
2. Divergência: [PENDÊNCIA DE ANÁLISE: descrição objetiva].

ESTRUTURA OBRIGATÓRIA
Av. XX, em ({registro_data_extenso}) - (PRENOTAÇÃO n° {protocolo_externo} de {data_protocolo}).

FORMATAÇÃO
No corpo utilize indicador ordinal nº e nºs.

REGRAS DE REDAÇÃO
Sem inventar dados.

VERIFICAÇÃO FINAL
Conferir todos os campos.
`.trim();

  it('aprova prompt no padrão 7º RI com score 100', () => {
    const res = lintPrompt7Ri(promptValido);
    expect(res.valid).toBe(true);
    expect(res.score).toBe(100);
    expect(res.errors).toHaveLength(0);
    expect(REGRAS_ANTI_ERRO_7RI.length).toBeGreaterThanOrEqual(10);
  });

  it('bloqueia uso de nº no cabeçalho, marcador legado, selo real e CPF real vazado', () => {
    const ruim = `
PRINCÍPIOS
Use (Aguardando Registro).
PRENOTAÇÃO nº 123.456 de 01/01/2026.
CPF 123.456.789-00.
selo: 124594331ABCDEFGH123456
Av. 02, em 10 de abril de 2024.
6.
`;
    const res = lintPrompt7Ri(ruim);
    expect(res.valid).toBe(false);
    expect(res.score).toBeLessThan(40);
    const codes = res.errors.map((e) => e.code);
    expect(codes).toContain('LEGACY_AGUARDANDO_REGISTRO');
    expect(codes).toContain('HEADER_PRENOTACAO_ORDINAL');
    expect(codes).toContain('LEAKED_CPF');
    expect(codes).toContain('LEAKED_SELO');
    expect(codes).toContain('LEAKED_DATED_HEADER');
    expect(codes).toContain('ORPHAN_NUMBER_LINE');
  });

  it('detecta template quebrado do SiplanIA e erros de QA do Eduardo em minutas', () => {
    const quebrada =
      'R. 06, em (Aguardando Registro) - (PRENOTAÇÃO n° 651.853 de 30/11/2026).\nPela Escritura Pública do 1ºTabelião de Notas de São Paulo, datado de 25 de janeiro de 2024, em 06 de abril de 2022.';
    const resQuebrada = lintMinuta7Ri(quebrada);
    expect(resQuebrada.valid).toBe(false);
    expect(resQuebrada.errors.map((e) => e.code)).toContain('SIPLANIA_BROKEN_TEMPLATE');

    const qaMinuta =
      'R. 06, em ({registro_data_extenso}) - (PRENOTAÇÃO n° 652.701 de 01/12/2026).\nJoão, casado, casado, portador da CNH nº 12345 e CPF/MF nº 000.000.000-00, vendeu o imóvel pelo valor informado.';
    const resQa = lintMinuta7Ri(qaMinuta, {
      temRgNoTitulo: true,
      fracaoIdealTransmitida: '3/4',
      partesJaQualificadasNaMatricula: true,
    });
    expect(resQa.valid).toBe(false);
    expect(resQa.errors.map((e) => e.code)).toContain('MISSING_IDEAL_FRACTION');
    const warns = resQa.warnings.map((w) => w.code);
    expect(warns).toContain('CNH_USED_INSTEAD_OF_RG');
    expect(warns).toContain('REPEATED_ESTADO_CIVIL');
    expect(warns).toContain('POSSIBLE_REQUALIFICATION');
  });
});

describe('Fase 1 — Gerador RTF 7º RI (compatível Editor WebRI / SiplanIA)', () => {
  it('faz escape correto, converte Markdown inline e preserva placeholders no round-trip', () => {
    expect(escapeRtfText('ação {protocolo_externo}')).toBe("a\\'e7\\'e3o \\{protocolo_externo\\}");
    expect(markdownInlineToRtf('**VENDERAM** o <u>imóvel</u> _em garantia_')).toBe(
      "{\\b VENDERAM} o {\\ul im\\'f3vel} {\\i em garantia}",
    );

    const md = `
# Exemplos
## Exemplo 1 — Compra e venda
**R. 05, em 10 de maio de 2024.**
Pela escritura de 01/05/2024, **JOÃO** e **MARIA** <u>VENDERAM</u> o imóvel nº 10 (livro n° 100).
selo: 124594331ABCD123456
`;
    const entries = parseExamplesFromMarkdown(md);
    expect(entries).toHaveLength(1);
    expect(entries[0]?.prefix).toBe('R.');
    expect(entries[0]?.avNum).toBe('05');
    expect(entries[0]?.bodyMarkdown).toContain('livro nº 100');
    expect(entries[0]?.bodyMarkdown).not.toContain('124594331');

    const rtf = buildRtfDocument7Ri(entries);
    expect(rtf).toContain('{\\rtf1\\ansi\\ansicpg1252');
    expect(rtf).toContain("PRENOTA\\'c7\\'c3O n\\'b0");
    expect(rtf).toContain('\\{registro_data_extenso\\}');
    expect(rtf).toContain('\\{protocolo_externo\\}');
    expect(rtf).toContain('\\{data_protocolo\\}');

    const roundTrip = parseAtoRichText(rtf);
    expect(roundTrip.isRtf).toBe(true);
    expect(roundTrip.plainText).toContain('R. 05');
    expect(roundTrip.plainText).toContain('PRENOTAÇÃO n°');
    expect(roundTrip.plainText).toContain('VENDERAM');
  });
});

describe('Fase 1 — Parser e Anonimizador LGPD do Acervo W:\\DEVOLUCAO', () => {
  const notaExemplo = `
Fone: 3256.2280 - R. Augusta nº 356
PRENOTAÇÃO nº 651.945 de 01/12/2026 – AC017049418.
TÍTULO: Formal de Partilha expedido em 01/07/2026 (processo nº 0013599-19.2022.8.26.0007) – Matrícula nº 144.279.
NOTA DE DEVOLUÇÃO
O presente título é devolvido ao interessado, para que sejam atendidas as seguintes exigências:

1. Apresentar a declaração do ITCMD referente à sucessão de HORÁCIO EURIPEDES ALVARENGA.
O interessado deverá apresentar a declaração 97857978 do Imposto sobre Transmissão Causa Mortis e Doação (ITCMD), CPF 123.456.789-00, RG nº 23.635.770-0, CNPJ 12.345.678/0001-99, e-mail teste@exemplo.com.br, telefone (11) 98765-4321, imóvel na rua das Flores, nº 123, ap. 45, contribuinte nº 230.133.1370-4, valor R$ 245.527,77, conforme Portaria CAT nº 89/2020, Lei nº 10.705/2000 e artigo 289 da Lei nº 6.015/1973.

2. Apresentar certidão de casamento atualizada do executado Antonio Calatayud para averbação prévia.
Consoante item 120.3 do Cap. XX das Normas de Serviço da Corregedoria Geral da Justiça e Apelação Cível nº 1066698-25.2024.8.26.0100, necessário cumprir a continuidade (artigo 195 da Lei nº 6.015/1973).

REGEN
São Paulo, 15 de dezembro de 2026.
Fulano de Tal
Escrevente Autorizado
`;

  it('remove 100% de dados pessoais identificáveis mantendo normas e jurisprudência', () => {
    const anon = anonimizarTextoNotaDevolutivaLgpd(notaExemplo);
    expect(anon).not.toMatch(/\b\d{3}\.\d{3}\.\d{3}-\d{2}\b/);
    expect(anon).not.toMatch(/\b\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}\b/);
    expect(anon).not.toContain('23.635.770-0');
    expect(anon).not.toContain('teste@exemplo.com.br');
    expect(anon).not.toContain('98765-4321');
    expect(anon).not.toContain('0013599-19.2022.8.26.0007');
    expect(anon).not.toContain('1066698-25.2024.8.26.0100');
    expect(anon).not.toContain('144.279');
    expect(anon).not.toContain('230.133.1370-4');
    expect(anon).not.toContain('245.527,77');
    expect(anon).not.toContain('HORÁCIO EURIPEDES ALVARENGA');
    expect(anon).not.toContain('Antonio Calatayud');
    expect(anon).not.toContain('rua das Flores, nº 123');
    expect(anon).not.toContain('Fulano de Tal');
    expect(anon).not.toContain('AC017049418');
    expect(anon).not.toContain('Fone: 3256.2280');

    // Preserva fundamentos jurídicos
    expect(anon).toContain('Portaria CAT nº 89/2020');
    expect(anon).toContain('Lei nº 10.705/2000');
    expect(anon).toContain('Lei nº 6.015/1973');
    expect(anon).toContain('ITCMD');

    const extraidos = extrairNormasEPrecedentes(anon);
    expect(extraidos.normas.some((n) => n.includes('89/2020'))).toBe(true);
    expect(extraidos.normas.some((n) => n.includes('6.015/1973'))).toBe(true);
    expect(extraidos.precedentes.some((p) => /Apela[cç][aã]o C[íi]vel/i.test(p))).toBe(true);
  });

  it('segmenta exigências múltiplas e classifica fator, tipo de título e vigência', () => {
    const items = segmentarNotaEmExigencias(notaExemplo, {
      nomeArquivo: '651945 - Formal de Partilha - itcmd.docx',
      pastaOrigem: 'Diego M',
      ano: 2026,
    });
    expect(items).toHaveLength(2);
    expect(items[0]?.tipoTitulo).toBe('FORMAL_PARTILHA');
    expect(items[0]?.fator).toBe('FISCAL_TRIBUTARIO');
    expect(items[0]?.statusVigencia).toBe('ATUAL_2025_2026');
    expect(items[0]?.conferirVigencia).toBe(false);
    expect(items[1]?.fator).toBe('CONTINUIDADE');

    expect(classificarFatorNota7Ri('NADA A FAZER - duplicidade já prenotado art. 169 LRP')).toBe(
      'COMPETENCIA_DUPLICIDADE',
    );
    expect(classificarTipoTituloNota('QUALIFICACAO | INDISPONIBILIDADES', 'QUALIFICAcaO.xlsx')).toBe(
      'PLANILHA_CONTROLE',
    );
    expect(classificarVigenciaAcervo(2023)).toEqual({
      status: 'RECENTE_2022_2024',
      conferirVigencia: true,
    });
    expect(classificarVigenciaAcervo(2019)).toEqual({
      status: 'HISTORICA_CONFERIR_VIGENCIA',
      conferirVigencia: true,
    });
  });
});
