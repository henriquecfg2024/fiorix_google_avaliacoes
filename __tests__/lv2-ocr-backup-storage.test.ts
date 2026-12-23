import zlib from 'node:zlib';
import { describe, expect, it } from 'vitest';
import {
  computeLv2BlockName,
  computeLv2BlockStoragePath,
  computeLv2ManifestStoragePath,
  parseLv2OcrBlockGzip,
  type Lv2OcrBackupManifestV1,
  type Lv2OcrBackupRecordV1,
} from '@/lib/qualificacao-registral/lv2-ocr-backup-storage';
import {
  __resetStatusBackupLv2CacheForTests,
  consultarMatriculaOcrContingencia,
  invalidateStatusBackupLv2Cache,
  obterModoOcrContingencia,
  obterStatusBackupLv2,
} from '@/lib/qualificacao-registral/lv2-ocr-provider';
import * as storageMod from '@/lib/qualificacao-registral/lv2-ocr-backup-storage';
import { vi } from 'vitest';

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

  it('calcula situacao, cobertura e alertaAtraso corretamente em obterStatusBackupLv2', async () => {
    __resetStatusBackupLv2CacheForTests();
    const fixedNow = Date.parse('2026-12-23T13:00:00.000Z');

    const baseManifest = (overrides?: Partial<Lv2OcrBackupManifestV1>): Lv2OcrBackupManifestV1 => ({
      schemaVersion: 1,
      updatedAt: '2026-12-23T12:00:00.000Z',
      lastFullScanAt: null,
      lastIncrementalAt: null,
      totalMatriculas: 1000,
      totalPaginas: 3905,
      totalBytesRaw: 15_842_289,
      totalBytesGzip: 2_804_323,
      blocos: {
        '00042000': {
          count: 1000,
          paginas: 3905,
          bytesRaw: 15_842_289,
          bytesGzip: 2_804_323,
          sha256: 'b'.repeat(64),
          updatedAt: '2026-12-23T12:00:00.000Z',
        },
      },
      ...overrides,
    });

    // 1) Sem manifesto -> AGUARDANDO_CARGA (sem falso alarme vermelho)
    const empty = await obterStatusBackupLv2('7ri_sp', {
      nowMs: fixedNow,
      manifestReader: async () => null,
    });
    expect(empty.ativo).toBe(false);
    expect(empty.situacao).toBe('AGUARDANDO_CARGA');
    expect(empty.alertaAtraso).toBe(false);
    expect(empty.coberturaPercent).toBe(0);
    expect(empty.blocosEstimadosTotal).toBe(271);
    expect(empty.limiteStorageGb).toBe(100);

    // 2) Manifesto parcial recente (1 bloco, lastFullScanAt: null) -> CARGA_PARCIAL
    const parcial = await obterStatusBackupLv2('7ri_sp', {
      nowMs: fixedNow,
      manifestReader: async () => baseManifest(),
    });
    expect(parcial.ativo).toBe(true);
    expect(parcial.situacao).toBe('CARGA_PARCIAL');
    expect(parcial.alertaAtraso).toBe(false);
    expect(parcial.totalBlocos).toBe(1);
    expect(parcial.coberturaPercent).toBe(1);
    expect(parcial.atrasadoHoras).toBe(1);

    // 3) Manifesto completo recente (lastFullScanAt há 2h) -> PROTEGIDO
    const completo = await obterStatusBackupLv2('7ri_sp', {
      nowMs: fixedNow,
      manifestReader: async () =>
        baseManifest({
          lastFullScanAt: '2026-12-23T11:00:00.000Z',
          lastIncrementalAt: '2026-12-23T11:00:00.000Z',
        }),
    });
    expect(completo.situacao).toBe('PROTEGIDO');
    expect(completo.alertaAtraso).toBe(false);
    expect(completo.coberturaPercent).toBe(100);

    // 4) Manifesto antigo (> 36h) -> ATRASADO
    const atrasado = await obterStatusBackupLv2('7ri_sp', {
      nowMs: fixedNow,
      manifestReader: async () =>
        baseManifest({
          updatedAt: '2026-12-21T10:00:00.000Z',
          lastFullScanAt: '2026-12-21T10:00:00.000Z',
          lastIncrementalAt: '2026-12-21T10:00:00.000Z',
        }),
    });
    expect(atrasado.situacao).toBe('ATRASADO');
    expect(atrasado.alertaAtraso).toBe(true);
    expect(atrasado.atrasadoHoras).toBe(51);
  });

  it('usa cache em memória de 60 s e respeita invalidateStatusBackupLv2Cache', async () => {
    __resetStatusBackupLv2CacheForTests();
    const prevKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'fake-service-role-key-for-unit-test';
    const spy = vi.spyOn(storageMod, 'readLv2OcrBackupManifest').mockResolvedValue({
      schemaVersion: 1,
      updatedAt: new Date().toISOString(),
      lastFullScanAt: new Date().toISOString(),
      lastIncrementalAt: new Date().toISOString(),
      totalMatriculas: 1000,
      totalPaginas: 3905,
      totalBytesRaw: 15_842_289,
      totalBytesGzip: 2_804_323,
      blocos: {
        '00042000': {
          count: 1000,
          paginas: 3905,
          bytesRaw: 15_842_289,
          bytesGzip: 2_804_323,
          sha256: 'c'.repeat(64),
          updatedAt: new Date().toISOString(),
        },
      },
    });
    try {
      const a = await obterStatusBackupLv2('tenant-cache-test');
      const b = await obterStatusBackupLv2('tenant-cache-test');
      expect(a.situacao).toBe('PROTEGIDO');
      expect(b.situacao).toBe('PROTEGIDO');
      expect(spy).toHaveBeenCalledTimes(1);

      invalidateStatusBackupLv2Cache('tenant-cache-test');
      await obterStatusBackupLv2('tenant-cache-test');
      expect(spy).toHaveBeenCalledTimes(2);
    } finally {
      spy.mockRestore();
      if (prevKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
      else process.env.SUPABASE_SERVICE_ROLE_KEY = prevKey;
      __resetStatusBackupLv2CacheForTests();
    }
  });
});
