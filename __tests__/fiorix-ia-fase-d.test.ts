import { describe, expect, it } from 'vitest';
import {
  CORPUS_CANONICO_7RI,
  TOTAL_DISPOSITIVOS_CANONICOS_7RI,
  combinarRankingRrf,
  validarUrlOficialSegura,
} from '@/lib/qualificacao-registral/fiorix-ia-corpus';

describe('Fase D — Corpus Canônico expandido & ranking híbrido RRF (fiorix_ia)', () => {
  it('contém ao menos 12 normas canônicas e 48 dispositivos sem duplicidades', () => {
    expect(CORPUS_CANONICO_7RI.length).toBeGreaterThanOrEqual(12);
    expect(TOTAL_DISPOSITIVOS_CANONICOS_7RI).toBeGreaterThanOrEqual(48);

    const normaIds = new Set<string>();
    let somaDispositivos = 0;

    for (const norma of CORPUS_CANONICO_7RI) {
      expect(normaIds.has(norma.id)).toBe(false);
      normaIds.add(norma.id);

      const codigos = new Set<string>();
      for (const disp of norma.dispositivos) {
        expect(codigos.has(disp.codigoDispositivo)).toBe(false);
        codigos.add(disp.codigoDispositivo);
        expect(disp.textoIntegral.length).toBeGreaterThan(40);
        somaDispositivos += 1;
      }

      expect(validarUrlOficialSegura(norma.urlOficial)).not.toBeNull();
    }

    expect(somaDispositivos).toBe(TOTAL_DISPOSITIVOS_CANONICOS_7RI);
  });

  it('cobre explicitamente os principais diplomas registrais do 7º RI-SP', () => {
    const idents = CORPUS_CANONICO_7RI.map((n) => n.identificacao);
    const todosCodigos = CORPUS_CANONICO_7RI.flatMap((n) =>
      n.dispositivos.map((d) => d.codigoDispositivo),
    );

    expect(idents).toContain('Lei nº 9.514/1997');
    expect(idents).toContain('Lei nº 4.591/1964');
    expect(idents).toContain('NSCGJ-SP Cap. XX');
    expect(idents).toContain('Provimento CNJ nº 149/2023');
    expect(idents).toContain('Provimento CNJ nº 224/2026');

    expect(todosCodigos).toContain('Art. 213');
    expect(todosCodigos).toContain('Art. 216-A');
    expect(todosCodigos).toContain('Art. 246');
    expect(todosCodigos).toContain('Art. 25');
    expect(todosCodigos).toContain('Art. 32');
  });

  it('combinarRankingRrf prioriza item relevante tanto no FTS quanto no pgvector', () => {
    const scores = combinarRankingRrf({
      ftsIds: ['only-fts', 'both-hit', 'fts-3'],
      vectorIds: ['only-vec', 'both-hit', 'vec-3'],
      k: 60,
    });

    expect(scores.get('both-hit')!).toBeGreaterThan(scores.get('only-fts')!);
    expect(scores.get('both-hit')!).toBeGreaterThan(scores.get('only-vec')!);
  });
});
