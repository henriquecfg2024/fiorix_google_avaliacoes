import { describe, expect, it } from 'vitest';
import {
  classificarNivelExameIa,
  extrairCategoriaExameIa,
  limparTituloExameIa,
  ordenarDivergenciasPreAnalise,
  organizarExameIa,
  resumirTextoExameIa,
} from '../exame-ia-organizador';

describe('exame-ia-organizador', () => {
  describe('classificarNivelExameIa', () => {
    it('classifica vermelhos, amarelos e verdes com acentos e caixa mista', () => {
      expect(classificarNivelExameIa('Vermelho')).toBe('VERMELHO');
      expect(classificarNivelExameIa('REPROVADO')).toBe('VERMELHO');
      expect(classificarNivelExameIa('Crítico')).toBe('VERMELHO');
      expect(classificarNivelExameIa('impeditivo')).toBe('VERMELHO');
      expect(classificarNivelExameIa('ERRO')).toBe('VERMELHO');
      expect(classificarNivelExameIa('red')).toBe('VERMELHO');

      expect(classificarNivelExameIa('Verde')).toBe('VERDE');
      expect(classificarNivelExameIa('aprovado')).toBe('VERDE');
      expect(classificarNivelExameIa('Conforme')).toBe('VERDE');
      expect(classificarNivelExameIa('OK')).toBe('VERDE');
      expect(classificarNivelExameIa('green')).toBe('VERDE');

      expect(classificarNivelExameIa('Amarelo')).toBe('AMARELO');
      expect(classificarNivelExameIa('Atenção')).toBe('AMARELO');
      expect(classificarNivelExameIa('PENDENTE')).toBe('AMARELO');
      expect(classificarNivelExameIa('INFO')).toBe('AMARELO');
      expect(classificarNivelExameIa(null)).toBe('AMARELO');
      expect(classificarNivelExameIa(undefined)).toBe('AMARELO');
    });
  });

  describe('extrairCategoriaExameIa', () => {
    it('categoriza títulos reais do SiplanIA', () => {
      expect(extrairCategoriaExameIa('Compra e Venda - SEÇÃO A — TRIAGEM E ANÁLISE PRÉVIA DA MATRÍCULA')).toBe(
        'Matrícula & Cadeia Dominial',
      );
      expect(extrairCategoriaExameIa('Compra e Venda - SEÇÃO D — ADQUIRENTE')).toBe(
        'Partes & Qualificação Subjetiva',
      );
      expect(extrairCategoriaExameIa('Compra e Venda - SEÇÃO E — IMÓVEL (ESPECIALIDADE OBJETIVA)')).toBe(
        'Imóvel & Especialidade Objetiva',
      );
      expect(extrairCategoriaExameIa('Conferência de ITBI / VVR')).toBe('Aspectos Fiscais & Emolumentos');
      expect(extrairCategoriaExameIa('Verificação de Hipoteca e CNIB')).toBe(
        'Ônus, Gravames & Disponibilidade',
      );
      expect(extrairCategoriaExameIa('Escritura Pública - Forma')).toBe('Título, Forma & Certidões');
      expect(extrairCategoriaExameIa('Observação genérica', 'Sem termos específicos')).toBe(
        'Outros Pontos do Exame',
      );
    });
  });

  describe('limparTituloExameIa', () => {
    it('remove prefixo repetitivo de natureza antes de SEÇÃO X', () => {
      expect(limparTituloExameIa('Compra e Venda - SEÇÃO D — ADQUIRENTE')).toBe('SEÇÃO D — ADQUIRENTE');
      expect(limparTituloExameIa('Hipoteca - Seção E — Imóvel')).toBe('Seção E — Imóvel');
      expect(limparTituloExameIa('Título comum')).toBe('Título comum');
      expect(limparTituloExameIa('')).toBe('Item do exame');
    });
  });

  describe('resumirTextoExameIa', () => {
    it('descarta segmentos "Não se aplica" e prioriza trechos com divergência ou pendência', () => {
      const texto =
        'Não se aplica. | Não se aplica ao caso. | Não constam estado civil, profissão e endereço do adquirente. | Não se aplica. O imóvel é urbano.';
      const resumo = resumirTextoExameIa(texto, 160);
      expect(resumo).toContain('Não constam estado civil');
      expect(resumo).not.toMatch(/^Não se aplica/i);
    });

    it('trunca no limite de palavra quando ultrapassa maxLen', () => {
      const longo =
        'Descrição muito extensa da divergência encontrada na matrícula com diversas informações complementares sobre o registro anterior e averbações.';
      const resumo = resumirTextoExameIa(longo, 60);
      expect(resumo.length).toBeLessThanOrEqual(61);
      expect(resumo.endsWith('…')).toBe(true);
    });
  });

  describe('organizarExameIa', () => {
    it('ordena estritamente Vermelhos → Amarelos → Verdes e agrupa por categorias', () => {
      const organizado = organizarExameIa([
        { id: 1, ordem: 1, perguntaTitulo: 'SEÇÃO A — MATRÍCULA', cor: 'Verde', respostaIa: 'Matrícula regular.' },
        { id: 2, ordem: 2, perguntaTitulo: 'ITBI e VVR', cor: 'Amarelo', respostaIa: 'Atenção ao cálculo do VVR.' },
        {
          id: 3,
          ordem: 3,
          perguntaTitulo: 'Compra e Venda - SEÇÃO D — ADQUIRENTE',
          cor: 'Vermelho',
          respostaIa: 'Não consta estado civil.',
          perguntaObrigatoria: true,
        },
        {
          id: 4,
          ordem: 4,
          perguntaTitulo: 'Hipoteca ativa',
          cor: 'Reprovado',
          respostaIa: 'Hipoteca pendente de baixa.',
        },
        { id: 5, ordem: 5, perguntaTitulo: 'SEÇÃO E — IMÓVEL', cor: 'Conforme', respostaIa: 'Endereço OK.' },
      ]);

      expect(organizado.contadores).toEqual({
        total: 5,
        vermelhos: 2,
        amarelos: 1,
        verdes: 2,
      });

      expect(organizado.gruposPorNivel.map((g) => g.nivel)).toEqual(['VERMELHO', 'AMARELO', 'VERDE']);
      expect(organizado.gruposPorNivel[0].categorias.map((c) => c.categoria)).toEqual([
        'Ônus, Gravames & Disponibilidade',
        'Partes & Qualificação Subjetiva',
      ]);
      expect(organizado.gruposPorNivel[0].categorias[1].itens[0].titulo).toBe('SEÇÃO D — ADQUIRENTE');
      expect(organizado.gruposPorNivel[0].categorias[1].itens[0].obrigatoria).toBe(true);

      // Destaques preliminares só incluem vermelhos seguidos de amarelos (sem verdes)
      expect(organizado.destaquesPreliminares.map((d) => d.id)).toEqual([3, 4, 2]);
      expect(organizado.destaquesPreliminares.every((d) => d.nivel !== 'VERDE')).toBe(true);
    });
  });

  describe('ordenarDivergenciasPreAnalise', () => {
    it('ordena CRITICO antes de ATENCAO preservando ordem relativa estável', () => {
      const lista = [
        { id: 'a1', severidade: 'ATENCAO' },
        { id: 'c1', severidade: 'CRITICO' },
        { id: 'a2', severidade: 'ATENCAO' },
        { id: 'c2', severidade: 'CRITICO' },
      ];
      expect(ordenarDivergenciasPreAnalise(lista).map((x) => x.id)).toEqual(['c1', 'c2', 'a1', 'a2']);
    });
  });
});
