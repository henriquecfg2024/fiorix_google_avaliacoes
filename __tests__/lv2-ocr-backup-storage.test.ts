import zlib from 'node:zlib';
import { describe, expect, it } from 'vitest';
import {
  computeLv2BlockName,
  computeLv2BlockStoragePath,
  computeLv2ManifestStoragePath,
  parseLv2OcrBlockGzip,
  type Lv2OcrBackupRecordV1,
} from '@/lib/qualificacao-registral/lv2-ocr-backup-storage';
import {
  consultarMatriculaOcrContingencia,
  obterModoOcrContingencia,
} from '@/lib/qualificacao-registral/lv2-ocr-provider';

const SAMPLE_RECORD: Lv2OcrBackupRecordV1 = {
  v: 1,
  numeroMatricula: 42212,
  qtdPaginas: 2,
  updatedAt: '2026-12-20T12:00:00.000Z',
  sha256: 'a'.repeat(64),
  textoCompleto: 'PRÉDIO RESIDENCIAL sob nº 5 da Rua Pasqual Solda',
  paginas: [
    { pagina: 1, texto: 'Ficha 1 frente' },
    { pagina: 2, texto: 'Ficha 1 verso' },
  ],
  titulares: [{ nome: 'MARIA COSTA', documento: '32190700868', tipoDocumento: 'CPF', percentual: '100' }],
  indisponibilidades: [],
  filiacoes: [],
};

describe('lv2-ocr-backup-storage & provider (Opção 1 pronta para Opção 2)', () => {
  it('valida nomes de blocos e bloqueia path traversal em tenantId/bloco', () => {
    expect(computeLv2BlockName(42212)).toBe('00042000');
    expect(computeLv2BlockStoragePath('7ri_sp', '00042000')).toBe('7ri_sp/v1/blocos/00042000.jsonl.gz');
    expect(computeLv2ManifestStoragePath('7ri_sp')).toBe('7ri_sp/v1/manifest.json');

    expect(() => computeLv2BlockStoragePath('../etc', '00042000')).toThrow();
    expect(() => computeLv2BlockStoragePath('7ri_sp', '42000')).toThrow();
    expect(() => computeLv2BlockStoragePath('7ri_sp', '../../x')).toThrow();
  });

  it('descompacta bloco .jsonl.gz e localiza a matrícula exata ignorando linha corrompida', () => {
    const raw = [JSON.stringify(SAMPLE_RECORD), '{linha_invalida', ''].join('\n');
    const gz = zlib.gzipSync(Buffer.from(raw, 'utf8'));
    const map = parseLv2OcrBlockGzip(gz);
    expect(map.size).toBe(1);
    expect(map.get(42212)?.titulares[0].nome).toBe('MARIA COSTA');
    expect(map.get(42212)?.paginas).toHaveLength(2);
  });

  it('usa storage_v1 como padrão e faz fallback automático quando postgres_v2 não tiver registro', async () => {
    const prev = process.env.LV2_OCR_CONTINGENCY_MODE;
    delete process.env.LV2_OCR_CONTINGENCY_MODE;
    try {
      expect(obterModoOcrContingencia()).toBe('storage_v1');

      const r1 = await consultarMatriculaOcrContingencia('7ri_sp', 42212, {
        modoOverride: 'storage_v1',
        storageReader: async () => SAMPLE_RECORD,
        postgresReader: async () => {
          throw new Error('não deveria chamar postgres no modo storage_v1');
        },
      });
      expect(r1.fonte).toBe('supabase_storage_v1');
      expect(r1.record?.numeroMatricula).toBe(42212);

      const r2 = await consultarMatriculaOcrContingencia('7ri_sp', 42212, {
        modoOverride: 'postgres_v2',
        postgresReader: async () => null,
        storageReader: async () => SAMPLE_RECORD,
      });
      expect(r2.fonte).toBe('supabase_storage_v1');
      expect(r2.record?.numeroMatricula).toBe(42212);

      const r3 = await consultarMatriculaOcrContingencia('7ri_sp', 42212, {
        modoOverride: 'postgres_v2',
        postgresReader: async () => SAMPLE_RECORD,
        storageReader: async () => null,
      });
      expect(r3.fonte).toBe('supabase_postgres_v2');
    } finally {
      if (prev === undefined) delete process.env.LV2_OCR_CONTINGENCY_MODE;
      else process.env.LV2_OCR_CONTINGENCY_MODE = prev;
    }
  });
});
