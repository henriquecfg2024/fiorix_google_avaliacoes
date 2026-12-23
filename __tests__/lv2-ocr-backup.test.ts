import zlib from 'node:zlib';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  computeLv2BlockName,
  exportarBlocoLv2CompactadoReadOnly,
  isJanelaNoturnaSegura,
  listarBlocosParaBackupLv2ReadOnly,
  type Lv2OcrQueryable,
} from '../src/db/lv2-ocr-backup-exporter.js';
import { executarSyncNoturnoLv2OcrBackup } from '../src/services/lv2-ocr-backup-sync.js';
import {
  getSiplanIaCircuitStatus,
  isSiplanIaCircuitOpen,
  registrarFalhaConexaoSiplanIa,
  resetSiplaniaReadOnlyForTests,
} from '../src/db/siplania-readonly.js';

describe('lv2-ocr-backup & circuit breaker do SRVSIPLANIA', () => {
  beforeEach(() => {
    resetSiplaniaReadOnlyForTests();
  });

  it('abre o Circuit Breaker por 60 s em erros de rede/conexão e reseta corretamente', () => {
    expect(isSiplanIaCircuitOpen()).toBe(false);
    expect(registrarFalhaConexaoSiplanIa(new Error('syntax error at or near SELECT'))).toBe(false);
    expect(isSiplanIaCircuitOpen()).toBe(false);

    const opened = registrarFalhaConexaoSiplanIa(Object.assign(new Error('connect ETIMEDOUT 10.0.0.6:5432'), { code: 'ETIMEDOUT' }));
    expect(opened).toBe(true);
    expect(isSiplanIaCircuitOpen()).toBe(true);
    const st = getSiplanIaCircuitStatus();
    expect(st.open).toBe(true);
    expect(st.cooldownRemainingMs).toBeGreaterThan(50_000);
    expect(st.cooldownUntilIso).toBeTruthy();

    resetSiplaniaReadOnlyForTests();
    expect(isSiplanIaCircuitOpen()).toBe(false);
  });

  it('calcula nome do bloco LV2 e respeita janela noturna 21:00–06:40 BRT', () => {
    expect(computeLv2BlockName(42212)).toBe('00042000');
    expect(computeLv2BlockName(1)).toBe('00000000');
    expect(computeLv2BlockName(266433)).toBe('00266000');

    // BRT = UTC-3
    expect(isJanelaNoturnaSegura(new Date('2026-12-23T05:30:00.000Z'))).toBe(true);  // 02:30 BRT
    expect(isJanelaNoturnaSegura(new Date('2026-12-23T00:15:00.000Z'))).toBe(true);  // 21:15 BRT
    expect(isJanelaNoturnaSegura(new Date('2026-12-23T09:30:00.000Z'))).toBe(true);  // 06:30 BRT
    expect(isJanelaNoturnaSegura(new Date('2026-12-23T09:50:00.000Z'))).toBe(false); // 06:50 BRT
    expect(isJanelaNoturnaSegura(new Date('2026-12-23T13:00:00.000Z'))).toBe(false); // 10:00 BRT
  });

  it('exporta bloco JSONL gzip v1 sem ocr_posicoes_json nem texto_corrido', async () => {
    const queries: string[] = [];
    const mockPool: Lv2OcrQueryable = {
      async query(sqlText) {
        queries.push(sqlText);
        if (sqlText.includes('FROM public.matricula m')) {
          return {
            rows: [
              {
                id: 99,
                numero: 42212,
                texto: 'Matrícula 42.212 Rua Pasqual Solda 5',
                qtdpaginas: 2,
                datainclusao: '2026-01-10T10:00:00.000Z',
                dataalteracao: '2026-12-20T12:00:00.000Z',
              },
            ],
          };
        }
        if (sqlText.includes('FROM public.matricula_pagina')) {
          return {
            rows: [
              { matricula_id: 99, pagina: '1', texto: 'Ficha 1 frente' },
              { matricula_id: 99, pagina: '2', texto: 'Ficha 1 verso' },
            ],
          };
        }
        if (sqlText.includes('FROM public.titularidade_matricula_json')) {
          return {
            rows: [
              {
                numero_matricula: 42212,
                nome: 'MARIA COSTA',
                documento: '32190700868',
                tipo_documento: 'CPF',
                percentual: '100',
              },
            ],
          };
        }
        if (sqlText.includes('FROM public.indisponibilidade_matricula_json')) {
          return { rows: [] };
        }
        if (sqlText.includes('FROM public.filiacao_matricula_json')) {
          return { rows: [] };
        }
        return { rows: [] };
      },
    };

    const payload = await exportarBlocoLv2CompactadoReadOnly(42000, mockPool);
    expect(payload.bloco).toBe('00042000');
    expect(payload.count).toBe(1);
    expect(payload.paginas).toBe(2);
    expect(payload.sha256).toMatch(/^[a-f0-9]{64}$/);
    for (const q of queries) {
      expect(q.toLowerCase()).not.toContain('ocr_posicoes_json');
      expect(q.toLowerCase()).not.toContain('texto_corrido');
    }

    const decoded = zlib.gunzipSync(payload.bufferGzip).toString('utf8');
    const obj = JSON.parse(decoded);
    expect(obj.v).toBe(1);
    expect(obj.numeroMatricula).toBe(42212);
    expect(obj.paginas).toHaveLength(2);
    expect(obj.titulares[0].nome).toBe('MARIA COSTA');
  });

  it('retoma carga inicial pulando blocos já presentes no manifesto', async () => {
    const mockPool: Lv2OcrQueryable = {
      async query() {
        return { rows: [{ min_num: 1, max_num: 3500 }] };
      },
    };
    const blocos = await listarBlocosParaBackupLv2ReadOnly(
      {
        sinceIso: null,
        manifest: {
          schemaVersion: 1,
          updatedAt: '2026-12-23T05:00:00.000Z',
          lastFullScanAt: null,
          lastIncrementalAt: null,
          totalMatriculas: 2000,
          totalPaginas: 4000,
          totalBytesRaw: 1000,
          totalBytesGzip: 300,
          blocos: {
            '00000000': { count: 1000, paginas: 2000, bytesRaw: 500, bytesGzip: 150, sha256: 'a'.repeat(64), updatedAt: '2026-12-23T05:00:00.000Z' },
            '00002000': { count: 1000, paginas: 2000, bytesRaw: 500, bytesGzip: 150, sha256: 'b'.repeat(64), updatedAt: '2026-12-23T05:00:00.000Z' },
          },
        },
      },
      mockPool,
    );
    expect(blocos).toEqual([1000, 3000]);
  });

  it('bloqueia sync noturno fora da janela 21:00–06:40 BRT (ex.: 12:40 BRT) e libera 21:30/02:30 BRT', async () => {
    expect(isJanelaNoturnaSegura(new Date('2026-12-23T00:30:00.000Z'))).toBe(true);  // 21:30 BRT
    expect(isJanelaNoturnaSegura(new Date('2026-12-23T05:30:00.000Z'))).toBe(true);  // 02:30 BRT
    expect(isJanelaNoturnaSegura(new Date('2026-12-23T15:40:00.000Z'))).toBe(false); // 12:40 BRT

    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date('2026-12-23T15:40:00.000Z')); // 12:40 BRT
      const res = await executarSyncNoturnoLv2OcrBackup();
      expect(res.skipped).toBe(true);
      expect(res.reason).toBe('FORA_JANELA_NOTURNA_21H_06H40');
      expect(res.blocosProcessados).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });
});
