import { describe, expect, it } from 'vitest';
import { TEMA_CATEGORIAS, TEMA_STATUSES, NORMA_STATUSES } from '@/lib/aprenda-mais/schemas';
import {
  classifyHubPillars,
  formatNormaEsfera,
  formatNormaStatus,
  formatTemaCategoria,
  formatTemaImpacto,
  formatTemaStatus,
  isJuridicoCartorarioCategoria,
  TEMA_CATEGORIA_LABELS,
} from '@/lib/aprenda-mais/labels';
import type { TemaHubCardDTO } from '@/lib/aprenda-mais/temas';

function makeTema(overrides: Partial<TemaHubCardDTO>): TemaHubCardDTO {
  return {
    id: 't-1',
    slug: 'tema-1',
    titulo: 'Tema Exemplo',
    resumo: 'Resumo do tema',
    categoria: 'REGISTRAL',
    impacto: 'ALTO',
    departamentoIds: [],
    departamentoNomes: ['Todos'],
    dataEfeito: '2027-01-01',
    status: 'PUBLICADO',
    versao: 1,
    exigeCiencia: true,
    ferramentas: [],
    destaques: [],
    publicadoEm: '2026-12-10T10:00:00.000Z',
    atualizadoEm: '2026-12-10T10:00:00.000Z',
    cienciaStatus: 'PENDENTE',
    cienciaData: null,
    normasCount: 1,
    modulosCount: 2,
    ...overrides,
  };
}

describe('Aprenda Mais — Rótulos e 3 Pilares (Estudo, Reciclagem e Novidades Jurídicas)', () => {
  it('mapeia todas as categorias e status para rótulos legíveis em português sem underscore', () => {
    for (const cat of TEMA_CATEGORIAS) {
      const label = formatTemaCategoria(cat);
      expect(TEMA_CATEGORIA_LABELS[cat]).toBeTruthy();
      expect(label).not.toContain('_');
    }

    for (const status of NORMA_STATUSES) {
      const label = formatNormaStatus(status);
      expect(label).not.toContain('_');
    }

    for (const status of TEMA_STATUSES) {
      const label = formatTemaStatus(status);
      expect(label).not.toContain('_');
    }

    expect(formatTemaImpacto('MEDIO')).toBe('Médio');
    expect(formatNormaEsfera('CNJ')).toBe('CNJ');
    expect(formatNormaEsfera('CORREGEDORIA')).toBe('Corregedoria / CGJ-SP');
    expect(formatNormaEsfera('ESTADUAL')).toBe('Estadual (SP)');
    expect(formatNormaStatus('A_VALIDAR')).toBe('A validar');
  });

  it('classifica corretamente temas para estudo, reciclagem e novidades jurídicas cartorárias', () => {
    const temaPendente = makeTema({
      id: 't-pend',
      categoria: 'NORMATIVO_CNJ_CGJ',
      cienciaStatus: 'PENDENTE',
    });
    const temaDispensado = makeTema({
      id: 't-disp',
      categoria: 'ATENDIMENTO',
      exigeCiencia: false,
      cienciaStatus: 'DISPENSADA',
    });
    const temaConcluido = makeTema({
      id: 't-ok',
      categoria: 'FISCAL',
      cienciaStatus: 'CIENTE',
      cienciaData: '2026-12-11T12:00:00.000Z',
    });
    const temaArquivado = makeTema({
      id: 't-arq',
      categoria: 'REGISTRAL',
      status: 'ARQUIVADO',
      cienciaStatus: 'CIENTE',
    });

    const normas = [
      {
        id: 'n-rev',
        titulo: 'Norma Revogada',
        orgao: 'RFB',
        esfera: 'FEDERAL',
        ementa: 'Revogada',
        status: 'REVOGADO',
        fonteUrl: 'https://www.gov.br',
        dataPublicacao: '2026-12-12',
      },
      {
        id: 'n-est',
        titulo: 'Lei Estadual SP',
        orgao: 'ALESP',
        esfera: 'ESTADUAL',
        ementa: 'Emolumentos',
        status: 'VALIDADO',
        fonteUrl: 'https://www.al.sp.gov.br',
        dataPublicacao: '2026-12-10',
      },
      {
        id: 'n-cnj',
        titulo: 'Provimento CNJ',
        orgao: 'CNJ',
        esfera: 'CNJ',
        ementa: 'Registro de imóveis',
        status: 'A_VALIDAR',
        fonteUrl: 'https://atos.cnj.jus.br',
        dataPublicacao: '2026-12-11',
      },
    ];

    const result = classifyHubPillars({
      temas: [temaConcluido, temaDispensado, temaPendente],
      arquivados: [temaArquivado],
      normas,
    });

    expect(result.paraEstudar.map((t) => t.id)).toEqual(['t-pend', 't-disp', 't-ok']);
    expect(result.pendentesOuNovosCount).toBe(2);
    expect(result.reciclagemTemas.map((t) => t.id)).toEqual(['t-ok', 't-arq']);
    expect(result.novidadesJuridicasTemas.map((t) => t.id)).toEqual(['t-ok', 't-pend']);
    expect(result.novidadesJuridicasNormas.map((n) => n.id)).toEqual(['n-cnj', 'n-est']);
    expect(isJuridicoCartorarioCategoria('NORMATIVO_CNJ_CGJ')).toBe(true);
    expect(isJuridicoCartorarioCategoria('ATENDIMENTO')).toBe(false);
  });
});
