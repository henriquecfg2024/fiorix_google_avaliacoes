import { describe, expect, it } from 'vitest';
import { avaliarResultadoDrDrill } from '@/lib/operacoes/dr-drill-engine';
import type { StatusBackupLv2Resumo } from '@/lib/qualificacao-registral/lv2-ocr-provider';

const STATUS_PARCIAL: StatusBackupLv2Resumo = {
  ativo: true,
  situacao: 'CARGA_PARCIAL',
  modo: 'storage_v1',
  bucket: 'fiorix-lv2-ocr-backup',
  totalMatriculas: 1000,
  totalPaginas: 3905,
  totalBlocos: 1,
  blocosEstimadosTotal: 271,
  coberturaPercent: 1,
  totalMbGzip: 2.67,
  limiteStorageGb: 100,
  atualizadoEm: '2026-12-23T13:19:13.626Z',
  lastFullScanAt: null,
  lastIncrementalAt: null,
  atrasadoHoras: 1.7,
  alertaAtraso: false,
};

describe('Fase F — DR Drill não-disruptivo', () => {
  it('aprova 4/4 em CARGA_PARCIAL e informa janelas automáticas 21:30 e 02:30 BRT', () => {
    const rel = avaliarResultadoDrDrill({
      connectorResultado: {
        ok: true,
        executadoEm: '2026-12-23T15:45:00.000Z',
        circuitoSiplaniaAberto: false,
        janelaNoturnaAtiva: false,
        filaWebri: { ok: true, qtdProtocolos: 5, primeiroProtocolo: '652771', duracaoMs: 42, erro: null },
        dossieContingencia: {
          ok: true,
          protocolo: '652771',
          qtdDocumentos: 6,
          qtdMatriculas: 1,
          temTituloPrincipal: true,
          duracaoMs: 110,
          erro: null,
        },
        extracaoSrvfiles: {
          ok: true,
          metodoExtracao: 'pdf_native_unpdf',
          paginasLidas: 3,
          totalCharsExtraidos: 7800,
          duracaoMs: 320,
          erro: null,
        },
        duracaoTotalMs: 472,
      },
      backupLeitura: {
        ok: true,
        matriculaTeste: 42212,
        fonte: 'supabase_storage_v1',
        paginas: 3,
        chars: 3645,
        duracaoMs: 190,
      },
      statusBackup: STATUS_PARCIAL,
      duracaoTotalMs: 520,
    });

    expect(rel.aprovado).toBe(true);
    expect(rel.pilaresAprovados).toBe(4);
    expect(rel.totalPilares).toBe(4);
    expect(rel.recomendacaoExecutiva).toContain('21:30');
    expect(rel.recomendacaoExecutiva).toContain('02:30');
    expect(rel.coberturaBackup.totalBlocos).toBe(1);
  });

  it('sinaliza atenção quando backup está ausente ou Connector está offline', () => {
    const rel = avaliarResultadoDrDrill({
      connectorResultado: null,
      connectorErro: 'Connector offline',
      backupLeitura: {
        ok: true,
        matriculaTeste: 42212,
        fonte: 'supabase_storage_v1',
        paginas: 3,
        chars: 3645,
        duracaoMs: 150,
      },
      statusBackup: { ...STATUS_PARCIAL, situacao: 'PROTEGIDO', totalBlocos: 271, coberturaPercent: 100 },
    });

    expect(rel.aprovado).toBe(false);
    expect(rel.pilaresAprovados).toBe(1);
    expect(rel.recomendacaoExecutiva).toContain('1/4');
    expect(rel.recomendacaoExecutiva).toContain('v2.6.57');
  });
});
