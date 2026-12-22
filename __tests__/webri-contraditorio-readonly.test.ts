import { describe, expect, it } from 'vitest';
import {
  consultarContraditorioAoVivoWebriReadOnly,
  sanitizeWebriDateOnly,
  sanitizeWebriDateTimeBrt,
  type WebriContraditorioQueryable,
} from '../src/db/webri-contraditorio-readonly';

function createMockQueryable(handlers: {
  proto?: Record<string, unknown>[];
  links?: Record<string, unknown>[];
  mats?: Record<string, unknown>[];
  comp?: Record<string, unknown>[];
  failMats?: Error;
}): { queryable: WebriContraditorioQueryable; sqlLog: string[] } {
  const sqlLog: string[] = [];
  const queryable: WebriContraditorioQueryable = {
    async query(sqlText) {
      sqlLog.push(sqlText);
      if (sqlText.includes('FROM dbo.tblWRIRecepcao rec WITH (NOLOCK)')) {
        return handlers.proto ?? [];
      }
      if (sqlText.includes('SELECT DISTINCT r.PK_Num_Livro AS matricula')) {
        return handlers.links ?? [];
      }
      if (sqlText.includes('OUTER APPLY')) {
        if (handlers.failMats) throw handlers.failMats;
        return handlers.mats ?? [];
      }
      if (sqlText.includes('INNER JOIN dbo.tblWRITitulosReal tr WITH (NOLOCK)')) {
        return handlers.comp ?? [];
      }
      return [];
    },
  };
  return { queryable, sqlLog };
}

const FIXED_NOW = new Date('2026-12-21T16:00:00.000Z'); // 13:00 BRT

describe('webri-contraditorio-readonly — SRVSQL\\WEBRI 100% Read-Only', () => {
  it('sanitiza datas sentinela 1900-01-01 e converte datetime do SQL Server para offset -03:00', () => {
    expect(sanitizeWebriDateOnly(new Date('1900-01-01T00:00:00.000Z'))).toBeNull();
    expect(sanitizeWebriDateOnly('1900-01-01')).toBeNull();
    expect(sanitizeWebriDateOnly(new Date('2027-01-22T00:00:00.000Z'))).toBe('2027-01-22');

    expect(sanitizeWebriDateTimeBrt(new Date('1900-01-01T00:00:00.000Z'))).toBeNull();
    expect(sanitizeWebriDateTimeBrt(new Date('2026-12-21T11:30:00.000Z'))).toBe(
      '2026-12-21T11:30:00-03:00',
    );
  });

  it('retorna VERDE quando protocolo está aberto, matrícula livre, sequência igual e sem concorrentes', async () => {
    const { queryable, sqlLog } = createMockQueryable({
      proto: [
        {
          PK_FlagRecepcao: 1,
          PK_Recepcao: 654142,
          NumPrenotacao: 654142,
          ProtocoloEntidade: 'AC017233856',
          DtRecep: new Date('2026-12-21T10:00:00.000Z'), // 10:00 BRT
          DtPrenotacao: null,
          FlagRetirada: 'N',
          FlagRegParcial: ' ',
          FlagCancelamento: ' ',
          FlagCancelPedPArte: 'N',
          FlagExpiraPrn: ' ',
          TipoPrenotacao: 1,
          TipoPrenotacaoDesc: 'PRENOTADO',
          NuncaExpira: false,
          Prenota: true,
          Duvida: false,
          DtExpiraPrn: new Date('2027-01-22T00:00:00.000Z'),
          DtCancelamento: null,
          DtExpiraReentrada: new Date('1900-01-01T00:00:00.000Z'),
          DataUltimaReentrada: null,
          DataLimitePermanenciaContraditorio: new Date('2027-01-26T00:00:00.000Z'),
          DtParalisacao: null,
          ObsParalisacao: null,
          DtEnvioJudicial: null,
          DtCancelJudicial: null,
          Deferido: false,
          AptoQualificacao: false,
          PK_SeqTitulo: 1,
          DtPrevisaoEntrega: new Date('2027-01-15T00:00:00.000Z'),
          DtRetirada: null,
          DtDevolucao: null,
          DtDevolucaoLimite: new Date('2027-01-15T00:00:00.000Z'),
          DataUltimoRegistro: null,
          QtdAtos: 0,
          QtdAndamento: 0,
        },
      ],
      links: [{ matricula: 266433 }],
      mats: [
        {
          pkReal: 3064112,
          matricula: 266433,
          compl: null,
          Situacao: 0,
          TemContrLivro: null,
          DataBloqueio: null,
          DataBloqueioImovel: null,
          DataCancelIndisponibilidade: null,
          LivroEncerradoData: null,
          cnm: '124594.2.0266433-85',
          ultimoSeqAto: 7,
          ultimoCompleAto: null,
          ultimaDataAto: new Date('2026-11-09T09:26:00.000Z'),
          ultimaDataDigitacao: new Date('2026-11-05T14:33:00.000Z'),
        },
      ],
      comp: [],
    });

    const out = await consultarContraditorioAoVivoWebriReadOnly(
      {
        numeroProtocolo: 654142,
        matriculas: ['266433'],
        siplaniaRoboAtualizadoEm: '2026-12-21T15:00:00.000Z', // 12:00 BRT
        ultimosAtosSiplania: { '266433': 7 },
      },
      { queryable, now: FIXED_NOW },
    );

    expect(out.webriOk).toBe(true);
    expect(out.semaforo).toBe('VERDE');
    expect(out.alertas).toHaveLength(0);
    expect(out.protocoloAtual?.situacao).toBe('ABERTO');
    expect(out.protocoloAtual?.dtExpiraReentrada).toBeNull();
    expect(out.matriculas[0]?.novoAtoAposSiplania).toBe(false);

    // Auditoria estrita read-only em TODAS as queries geradas
    expect(sqlLog.length).toBe(4);
    for (const q of sqlLog) {
      expect(q).toContain('SET TRANSACTION ISOLATION LEVEL READ UNCOMMITTED;');
      expect(q).toContain('SET LOCK_TIMEOUT 2000;');
      expect(q).toContain('WITH (NOLOCK)');
      expect(q).not.toMatch(/\b(INSERT|UPDATE|DELETE|MERGE|EXEC|EXECUTE|DROP|ALTER|CREATE|TRUNCATE)\b/i);
    }
    const query3 = sqlLog.find((q) => q.includes('OUTER APPLY'));
    expect(query3).toContain('a.DataAto IS NOT NULL');
    expect(query3).toContain("a.DataAto > '1901-12-31'");
  });

  it('retorna VERMELHO quando concorrente entrou APÓS o robô horário do SiplanIA (conversão BRT -03:00)', async () => {
    const { queryable } = createMockQueryable({
      proto: [
        {
          PK_FlagRecepcao: 1,
          PK_Recepcao: 654142,
          FlagRetirada: 'N',
          FlagCancelamento: ' ',
          FlagCancelPedPArte: 'N',
          FlagExpiraPrn: ' ',
          TipoPrenotacao: 1,
          TipoPrenotacaoDesc: 'PRENOTADO',
          NuncaExpira: false,
          Duvida: false,
          DtRecep: new Date('2026-12-21T10:00:00.000Z'), // 10:00 BRT
          DtExpiraPrn: new Date('2027-01-22T00:00:00.000Z'),
          PK_SeqTitulo: 1,
          QtdAtos: 0,
        },
      ],
      links: [{ matricula: 266433 }],
      mats: [{ matricula: 266433, ultimoSeqAto: 7 }],
      comp: [
        {
          matricula: 266433,
          protocolo: 654199,
          numPrenotacao: 654199,
          protocoloCentral: 'AC017239999',
          // 12:15 BRT (15:15 UTC) — posterior ao robô em 15:00 UTC (12:00 BRT)
          DtRecep: new Date('2026-12-21T12:15:00.000Z'),
          TipoPrenotacao: 1,
          tipoPrenotacaoDesc: 'PRENOTADO',
          NuncaExpira: false,
          Duvida: false,
          DtExpiraPrn: new Date('2027-01-22T00:00:00.000Z'),
          FlagCancelamento: ' ',
          FlagRetirada: 'N',
          FlagExpiraPrn: ' ',
          QtdAtos: 0,
        },
      ],
    });

    const out = await consultarContraditorioAoVivoWebriReadOnly(
      {
        numeroProtocolo: 654142,
        matriculas: [266433],
        siplaniaRoboAtualizadoEm: '2026-12-21T15:00:00.000Z', // 12:00 BRT
        ultimosAtosSiplania: { '266433': 7 },
      },
      { queryable, now: FIXED_NOW },
    );

    expect(out.semaforo).toBe('VERMELHO');
    expect(out.concorrentes).toHaveLength(1);
    expect(out.concorrentes[0]?.entrouAposRoboSiplania).toBe(true);
    expect(out.concorrentes[0]?.dtRecep).toBe('2026-12-21T12:15:00-03:00');
    expect(out.alertas.some((a) => a.codigo === 'NOVO_PROTOCOLO_POS_ROBO')).toBe(true);
  });

  it('deduplica linhas duplicadas de tblWRITitulosReal e marca protocolo anterior como ANTERIOR_PRIORITARIO', async () => {
    const dupRow = {
      matricula: 266433,
      protocolo: 653832,
      numPrenotacao: 653832,
      protocoloCentral: '',
      DtRecep: new Date('2026-12-16T15:04:00.000Z'), // 15:04 BRT (anterior ao robô)
      TipoPrenotacao: 1,
      tipoPrenotacaoDesc: 'PRENOTADO',
      NuncaExpira: false,
      Duvida: false,
      DtExpiraPrn: new Date('2027-01-19T00:00:00.000Z'),
      FlagCancelamento: ' ',
      FlagRetirada: 'N',
      FlagExpiraPrn: ' ',
      QtdAtos: 0,
    };

    const { queryable } = createMockQueryable({
      proto: [
        {
          PK_FlagRecepcao: 1,
          PK_Recepcao: 654142,
          FlagRetirada: 'N',
          FlagCancelamento: ' ',
          FlagCancelPedPArte: 'N',
          FlagExpiraPrn: ' ',
          TipoPrenotacao: 1,
          DtExpiraPrn: new Date('2027-01-22T00:00:00.000Z'),
          PK_SeqTitulo: 1,
          QtdAtos: 0,
        },
      ],
      links: [{ matricula: 266433 }],
      mats: [{ matricula: 266433, ultimoSeqAto: 7 }],
      comp: [dupRow, dupRow],
    });

    const out = await consultarContraditorioAoVivoWebriReadOnly(
      {
        numeroProtocolo: 654142,
        matriculas: [266433],
        siplaniaRoboAtualizadoEm: '2026-12-21T15:00:00.000Z',
        ultimosAtosSiplania: { '266433': 7 },
      },
      { queryable, now: FIXED_NOW },
    );

    expect(out.concorrentes).toHaveLength(1);
    expect(out.concorrentes[0]?.relacaoComAtual).toBe('ANTERIOR_PRIORITARIO');
    expect(out.concorrentes[0]?.entrouAposRoboSiplania).toBe(false);
    expect(out.semaforo).toBe('VERMELHO');
    expect(out.alertas.some((a) => a.codigo === 'CONCORRENTE_ANTERIOR_PRIORITARIO')).toBe(true);
  });

  it('sinaliza VERMELHO para novo ato após SiplanIA, bloqueio ou protocolo cancelado', async () => {
    const { queryable } = createMockQueryable({
      proto: [
        {
          PK_FlagRecepcao: 1,
          PK_Recepcao: 654142,
          FlagRetirada: 'N',
          FlagCancelamento: 'S',
          FlagCancelPedPArte: 'N',
          FlagExpiraPrn: ' ',
          DtCancelamento: new Date('2026-12-21T11:00:00.000Z'),
          PK_SeqTitulo: 1,
          QtdAtos: 0,
        },
      ],
      links: [{ matricula: 266433 }],
      mats: [
        {
          matricula: 266433,
          ultimoSeqAto: 9,
          DataBloqueio: new Date('2026-12-20T09:00:00.000Z'),
          LivroEncerradoData: new Date('1900-01-01T00:00:00.000Z'), // sentinela
        },
      ],
      comp: [],
    });

    const out = await consultarContraditorioAoVivoWebriReadOnly(
      {
        numeroProtocolo: 654142,
        matriculas: [266433],
        ultimosAtosSiplania: { '266433': 7 },
      },
      { queryable, now: FIXED_NOW },
    );

    expect(out.semaforo).toBe('VERMELHO');
    expect(out.matriculas[0]?.encerrada).toBe(false);
    expect(out.matriculas[0]?.bloqueioAtivo).toBe(true);
    expect(out.matriculas[0]?.novoAtoAposSiplania).toBe(true);
    expect(out.alertas.map((a) => a.codigo)).toEqual(
      expect.arrayContaining([
        'PROTOCOLO_CANCELADO',
        'MATRICULA_BLOQUEADA',
        'NOVO_ATO_APOS_SIPLANIA',
      ]),
    );
  });

  it('retorna AMARELO com degradação graciosa quando protocolo está em exigência ou subconsulta falha', async () => {
    const { queryable } = createMockQueryable({
      proto: [
        {
          PK_FlagRecepcao: 1,
          PK_Recepcao: 654142,
          FlagRetirada: 'S',
          FlagCancelamento: ' ',
          FlagCancelPedPArte: 'N',
          FlagExpiraPrn: ' ',
          DtExpiraPrn: new Date('2027-01-22T00:00:00.000Z'),
          DtDevolucao: new Date('2026-12-20T00:00:00.000Z'),
          PK_SeqTitulo: 1,
          QtdAtos: 0,
        },
      ],
      links: [{ matricula: 266433 }],
      failMats: Object.assign(new Error('permission denied'), { number: 229 }),
      comp: [],
    });

    const out = await consultarContraditorioAoVivoWebriReadOnly(
      { numeroProtocolo: 654142, matriculas: [266433] },
      { queryable, now: FIXED_NOW },
    );

    expect(out.webriOk).toBe(true);
    expect(out.semaforo).toBe('AMARELO');
    expect(out.protocoloAtual?.situacao).toBe('RETIRADO_EM_EXIGENCIA');
    expect(out.avisosDegradacao.length).toBeGreaterThan(0);
    expect(out.avisosDegradacao[0]).toContain('permissão de leitura');
  });
});
