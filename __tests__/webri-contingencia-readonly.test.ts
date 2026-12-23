import { describe, expect, it } from 'vitest';
import {
  buildContingenciaProcessoId,
  CONTINGENCIA_PROCESSO_ID_OFFSET,
  consultarDossieContingenciaWebriReadOnly,
  extractProtocoloFromContingenciaId,
  listarFilaContingenciaWebriReadOnly,
} from '../src/db/webri-contingencia-readonly.js';
import type { WebriContraditorioQueryable } from '../src/db/webri-contraditorio-readonly.js';

describe('webri-contingencia-readonly — Modo Contingência Zero-Parada', () => {
  it('gera e decodifica IDs sintéticos determinísticos dentro de INT32', () => {
    const id = buildContingenciaProcessoId(652771);
    expect(id).toBe(CONTINGENCIA_PROCESSO_ID_OFFSET + 652771);
    expect(id).toBeLessThan(2_147_483_647);
    expect(extractProtocoloFromContingenciaId(id)).toBe(652771);
    expect(extractProtocoloFromContingenciaId(2055)).toBeNull();
  });

  it('lista fila de contingência direto do WebRI ignorando hash hexadecimal na descrição', async () => {
    const sqlLog: string[] = [];
    const queryable: WebriContraditorioQueryable = {
      async query(sqlText) {
        sqlLog.push(sqlText);
        return [
          {
            protocolo: 652771,
            protocoloEntidade: 'AC017086322',
            DtRecep: '2026-12-08T08:02:00.000Z',
            DtPrenotacao: '2026-12-08T08:02:00.000Z',
            DtExpiraPrn: '2027-01-11T00:00:00.000Z',
            DtCancelamento: null,
            tipoPrenotacaoDesc: 'PRENOTADO',
            DtDevolucao: null,
            DataUltimoRegistro: null,
            QtdAtosTotal: 0,
            DescricaoComplementar: '926CF0502D0F',
          },
        ];
      },
    };

    const items = await listarFilaContingenciaWebriReadOnly({ limit: 20, apenasAbertos: true }, { queryable });
    expect(items).toHaveLength(1);
    expect(items[0].id).toBe(1_000_652_771);
    expect(items[0].numeroProtocoloExterno).toBe('652771');
    expect(items[0].roboStatus).toBe('contingencia_webri');
    expect(items[0].naturezaDescricao).toBe('Prenotação WebRI · PRENOTADO');
    expect(sqlLog[0]).toContain('READ UNCOMMITTED');
    expect(sqlLog[0]).toContain('WITH (NOLOCK)');
  });

  it('monta dossiê de contingência com matrículas LV2 e minutas de tblWRIVersoesExtratos', async () => {
    const queryable: WebriContraditorioQueryable = {
      async query(sqlText) {
        if (sqlText.includes('FROM dbo.tblWRIRecepcao rec')) {
          return [
            {
              protocolo: 652771,
              protocoloEntidade: 'AC017086322',
              DtRecep: '2026-12-08T08:02:00.000Z',
              DtPrenotacao: '2026-12-08T08:02:00.000Z',
              DtExpiraPrn: '2027-01-11T00:00:00.000Z',
              tipoPrenotacaoDesc: 'PRENOTADO',
              DescricaoComplementar: 'Escritura de Inventário',
            },
          ];
        }
        if (sqlText.includes('FROM dbo.tblWRITitulosReal tr')) {
          return [{ matricula: 42212 }];
        }
        if (sqlText.includes('FROM dbo.tblWRIAtosTitulos at') && sqlText.includes('tblWRIVersoesExtratos')) {
          return [
            {
              atoId: 555,
              matricula: 42212,
              seqAto: 6,
              compleAto: '',
              dataAto: null,
              dataVersao: '2026-12-17T03:59:51.000Z',
              textoPuro: 'R. 06 - Inventário...',
            },
          ];
        }
        return [];
      },
    };

    const dossie = await consultarDossieContingenciaWebriReadOnly(
      { recepcaoProcessoId: buildContingenciaProcessoId(652771) },
      [],
      { queryable },
    );
    expect(dossie).not.toBeNull();
    expect(dossie!.processo.numeroProtocoloExterno).toBe('652771');
    expect(dossie!.matriculas.map((m) => `${m.numeroMatricula}:${m.origem}`)).toEqual([
      '42212:webri_contingencia',
    ]);
    expect(dossie!.atos).toHaveLength(1);
    expect(dossie!.atos[0].ultimaVersaoTexto).toBe('R. 06 - Inventário...');
  });
});
