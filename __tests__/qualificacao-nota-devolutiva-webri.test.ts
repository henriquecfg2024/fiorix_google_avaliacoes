import { describe, expect, it } from 'vitest';
import {
  anonimizarTextoNotaDevolutivaLgpd,
  classificarFatorNota7Ri,
  extrairNormasEPrecedentes,
  segmentarNotaEmExigencias,
} from '@/lib/qualificacao-registral/devolucao-acervo-parser';
import { gerarDocxNotaDevolutiva } from '@/lib/qualificacao-registral/generate-qualificacao-docx';
import {
  compararNotaFiorixComWebri,
  contemPiiSensivelNaoMascarado,
  extrairExigenciasEstruturadasDeTextoWebri,
  limparTextoNotaDevolutivaWebriParaRascunho,
} from '@/lib/qualificacao-registral/nota-devolutiva-webri-engine';
import type { ExigenciaNotaDTO } from '@/lib/qualificacao-registral/dossie-workspace';

const NOTA_WEBRI_653480 = `1. Apresentar certidão municipal que comprove a atribuição do nº 328 da rua Genaro Olavide ao imóvel da matrícula nº 36.915.
A matrícula nº 36.915 desta Serventia descreve o imóvel como terreno situado na rua Genaro Olavide, correspondente ao lote nº 22 da quadra "B" do Jardim Marilu, sem construção averbada e sem indicação de numeração predial.
A proprietária requer a inclusão do nº 328 na descrição do imóvel. Para tanto, apresentou a Comunicação de Alteração de Denominação de Logradouro e/ou Numeração Predial, segundo a qual consta a indicação de que o "s/nº" foi substituído pelo nº 328. No entanto, a Certidão de Dados Cadastrais do Imóvel ainda identifica o terreno como "s/nº".
Como o aviso é insuficiente, por si só, para comprovar que o número informado foi oficialmente atribuído ao terreno da matrícula nº 36.915, para a prática da averbação, o interessado deverá apresentar certidão expedida pelo órgão municipal competente que identifique o lote nº 22 da quadra “B” do Jardim Marilu e ateste que a ele foi atribuído o nº 328 da rua Genaro Olavide, nos termos dos arts. 167, inciso II, item 4, e 246, § 1º, da Lei nº 6.015/1973.

REGEN
São Paulo, 18 de dezembro de 2026.

Eduardo Marino Cavalhieri
Escrevente Autorizado`;

describe('Nota Devolutiva do WebRI — LGPD e classificação (caso real 653480)', () => {
  it('remove dados pessoais, matrícula, logradouro, lote/quadra, data e assinatura preservando normas e s/nº', () => {
    const anon = anonimizarTextoNotaDevolutivaLgpd(NOTA_WEBRI_653480);
    expect(anon).not.toContain('36.915');
    expect(anon).not.toContain('Genaro Olavide');
    expect(anon).not.toContain('328');
    expect(anon).not.toContain('lote nº 22');
    expect(anon).not.toContain('Jardim Marilu');
    expect(anon).not.toContain('Eduardo Marino Cavalhieri');
    expect(anon).not.toContain('REGEN');
    expect(anon).not.toContain('18 de dezembro de 2026');

    expect(anon).toContain('s/nº');
    expect(anon).toContain('Lei nº 6.015/1973');
    expect(contemPiiSensivelNaoMascarado(anon)).toBe(false);

    const extraidos = extrairNormasEPrecedentes(anon);
    expect(extraidos.normas.some((n) => n.includes('6.015/1973'))).toBe(true);
    expect(
      extraidos.normas.some((n) => /167.*item\s+4.*246/i.test(n)),
    ).toBe(true);

    expect(classificarFatorNota7Ri(anon)).toBe('ESPECIALIDADE');

    const teses = segmentarNotaEmExigencias(NOTA_WEBRI_653480, {
      nomeArquivo: 'WEBRI_653480_peticao',
      pastaOrigem: 'WEBRI_APRENDIZADO',
      ano: 2026,
    });
    expect(teses).toHaveLength(1);
    expect(teses[0]?.fator).toBe('ESPECIALIDADE');
    expect(teses[0]?.statusVigencia).toBe('ATUAL_2025_2026');
    expect(teses[0]?.conferirVigencia).toBe(false);
  });

  it('contemPiiSensivelNaoMascarado detecta CPF, CNPJ, e-mail e processo CNJ', () => {
    expect(contemPiiSensivelNaoMascarado('Texto limpo com Lei nº 6.015/1973.')).toBe(false);
    expect(contemPiiSensivelNaoMascarado('CPF 123.456.789-00 residual')).toBe(true);
    expect(contemPiiSensivelNaoMascarado('CNPJ 12.345.678/0001-99 residual')).toBe(true);
    expect(contemPiiSensivelNaoMascarado('Contato pessoa@cartorio.org.br')).toBe(true);
    expect(contemPiiSensivelNaoMascarado('Autos 0013599-19.2022.8.26.0007')).toBe(true);
  });
});

describe('Nota Devolutiva do WebRI — estruturação e comparação FIORIX × WebRI', () => {
  it('limpa assinatura/rodapé e estrutura exigências numeradas prontas para edição e DOCX', () => {
    const limpo = limparTextoNotaDevolutivaWebriParaRascunho(NOTA_WEBRI_653480);
    expect(limpo).toContain('Apresentar certidão municipal');
    expect(limpo).not.toContain('REGEN');
    expect(limpo).not.toContain('Eduardo Marino Cavalhieri');
    expect(limpo).not.toContain('Escrevente Autorizado');

    const exigencias = extrairExigenciasEstruturadasDeTextoWebri(NOTA_WEBRI_653480, {
      versao: 1,
    });
    expect(exigencias).toHaveLength(1);
    expect(exigencias[0]?.fator).toBe('ESPECIALIDADE');
    expect(exigencias[0]?.referenciaPaginaOuAto).toBe('WebRI · Nota Dev. v1');
    expect(exigencias[0]?.baseLegal).toContain('Lei nº 6.015/1973');
    expect(exigencias[0]?.statusReexame).toBe('PENDENTE');
  });

  it('compara rascunho FIORIX com Nota do WebRI e retorna null quando não há base FIORIX', () => {
    expect(
      compararNotaFiorixComWebri({
        textoFiorix: '',
        exigenciasFiorix: [],
        textoWebri: NOTA_WEBRI_653480,
      }),
    ).toBeNull();

    const exigenciasFiorix: ExigenciaNotaDTO[] = [
      {
        id: 'ex-1',
        fator: 'FISCAL_TRIBUTARIO',
        titulo: 'Apresentar guia de ITBI-SP quitada',
        descricao: 'Guia de recolhimento do imposto nos termos da Lei nº 11.331/2002.',
        baseLegal: 'Lei nº 11.331/2002',
        conferirVigencia: false,
      },
    ];
    const cmp = compararNotaFiorixComWebri({
      exigenciasFiorix,
      textoWebri: NOTA_WEBRI_653480,
    });
    expect(cmp).not.toBeNull();
    expect(cmp?.fatoresWebri).toContain('ESPECIALIDADE');
    expect(cmp?.fatoresNaoCaptadosPeloFiorix).toContain('ESPECIALIDADE');
    expect(cmp?.normasNovasWebri.some((n) => n.includes('6.015/1973'))).toBe(true);
  });
});

describe('Exportação DOCX de Nota Devolutiva', () => {
  it('gera arquivo OOXML válido (PK\\x03\\x04) tanto com texto livre quanto apenas com exigências não salvas', () => {
    const comTexto = gerarDocxNotaDevolutiva({
      tenantNome: '7º Oficial de Registro de Imóveis de São Paulo',
      numeroProtocolo: '653480',
      matriculas: ['36915'],
      naturezaTitulo: 'Petição',
      dataLimiteValidade: '2027-01-13',
      exigencias: [],
      textoLivreExterno: limparTextoNotaDevolutivaWebriParaRascunho(NOTA_WEBRI_653480),
      hashSha256Conteudo: 'abc123def456',
      emitidoEm: new Date('2026-12-23T19:00:00.000Z'),
    });
    expect(comTexto.byteLength).toBeGreaterThan(2000);
    expect(Array.from(comTexto.slice(0, 4))).toEqual([0x50, 0x4b, 0x03, 0x04]);

    const exigir = extrairExigenciasEstruturadasDeTextoWebri(NOTA_WEBRI_653480, {
      versao: 1,
    });
    const comExigencias = gerarDocxNotaDevolutiva({
      tenantNome: '7º Oficial de Registro de Imóveis de São Paulo',
      numeroProtocolo: '653480',
      matriculas: ['36915'],
      naturezaTitulo: 'Petição',
      dataLimiteValidade: '2027-01-13',
      exigencias: exigir,
      textoLivreExterno: null,
      hashSha256Conteudo: 'def456abc123',
      emitidoEm: new Date('2026-12-23T19:00:00.000Z'),
    });
    expect(comExigencias.byteLength).toBeGreaterThan(2000);
    expect(Array.from(comExigencias.slice(0, 4))).toEqual([0x50, 0x4b, 0x03, 0x04]);
  });
});
