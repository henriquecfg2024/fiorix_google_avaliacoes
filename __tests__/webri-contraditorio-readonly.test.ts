import { describe, expect, it } from 'vitest';
import {
  consultarAtosEditorWebriLoteReadOnly,
  consultarContraditorioAoVivoWebriReadOnly,
  consultarSituacaoLoteWebriReadOnly,
  extrairTextoLimpoNotaDevolutivaWebri,
  resolverDataExpiraEfetivaWebri,
  sanitizeWebriDateOnly,
  sanitizeWebriDateTimeBrt,
  type WebriContraditorioQueryable,
} from '../src/db/webri-contraditorio-readonly';

function createMockQueryable(handlers: {
  proto?: Record<string, unknown>[];
  minutas?: Record<string, unknown>[];
  links?: Record<string, unknown>[];
  mats?: Record<string, unknown>[];
  comp?: Record<string, unknown>[];
  outrosAtosEditor?: Record<string, unknown>[];
  failMats?: Error;
}): { queryable: WebriContraditorioQueryable; sqlLog: string[] } {
  const sqlLog: string[] = [];
  const queryable: WebriContraditorioQueryable = {
    async query(sqlText) {
      sqlLog.push(sqlText);
      if (sqlText.includes('FROM dbo.tblWRIRecepcao rec WITH (NOLOCK)')) {
        return handlers.proto ?? [];
      }
      if (sqlText.includes('atVinculo.protocoloVinculado')) {
        return handlers.outrosAtosEditor ?? [];
      }
      if (sqlText.includes('FROM dbo.tblWRIAtosTitulos at WITH (NOLOCK)')) {
        return handlers.minutas ?? [];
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

    // Auditoria estrita read-only em TODAS as queries geradas (Queries 1, 5, 6, 2, 3, 4, 7)
    expect(sqlLog.length).toBe(7);
    for (const q of sqlLog) {
      expect(q).toContain('SET TRANSACTION ISOLATION LEVEL READ UNCOMMITTED;');
      expect(q).toContain('SET LOCK_TIMEOUT 2000;');
      expect(q).toContain('WITH (NOLOCK)');
      expect(q).not.toMatch(/\b(INSERT|UPDATE|DELETE|MERGE|EXEC|EXECUTE|DROP|ALTER|CREATE|TRUNCATE)\b/i);
    }
    const query3 = sqlLog.find((q) => q.includes('FROM dbo.tblWRIReal r WITH (NOLOCK)') && q.includes('OUTER APPLY'));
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

  it('detecta 652756 como AGUARDANDO_COMPLEMENTO_DEPOSITO com semáforo VERDE quando minuta tem custas acima do saldo', async () => {
    const { queryable } = createMockQueryable({
      proto: [
        {
          PK_FlagRecepcao: 1,
          PK_Recepcao: 652756,
          NumPrenotacao: 652756,
          ProtocoloEntidade: 'AC017083892',
          FlagRetirada: 'N',
          FlagCancelamento: ' ',
          FlagCancelPedPArte: 'N',
          FlagExpiraPrn: ' ',
          TipoPrenotacao: 1,
          DtExpiraPrn: new Date('2027-01-11T00:00:00.000Z'),
          VlrTotalDeposito: 80.14,
          VlrCredito: 0,
          Saldo: 80.14,
          VlrTotCustas: 0,
          EnviarCustasArisp: true,
          PK_SeqTitulo: 1,
          QtdAtos: 0,
        },
      ],
      minutas: [
        {
          atoId: 5429081,
          matricula: 247572,
          seqAto: 6,
          compleAto: null,
          dataDigitacao: new Date('2026-12-17T09:46:00.000Z'),
          impresso: false,
          valorAtoTotal: 2001.17,
          versao: 1,
          dataVersao: new Date('2026-12-17T15:59:51.000Z'),
          usuarioConfere: null,
          usuarioVerifica: null,
          usuarioRegistra: null,
        },
      ],
      links: [{ matricula: 247572 }],
      mats: [{ matricula: 247572, ultimoSeqAto: 5, ultimaDataAto: new Date('2026-09-10T10:00:00.000Z') }],
      comp: [],
    });

    const out = await consultarContraditorioAoVivoWebriReadOnly(
      {
        numeroProtocolo: 652756,
        matriculas: [247572],
        ultimosAtosSiplania: { '247572': 5 },
      },
      { queryable, now: FIXED_NOW },
    );

    expect(out.semaforo).toBe('VERDE');
    expect(out.matriculas[0]?.novoAtoAposSiplania).toBe(false);
    expect(out.protocoloAtual?.faseOperacionalWebri).toBe('AGUARDANDO_COMPLEMENTO_DEPOSITO');
    expect(out.protocoloAtual?.financeiro.valorTotalMinutas).toBe(2001.17);
    expect(out.protocoloAtual?.financeiro.saldoDisponivel).toBe(80.14);
    expect(out.protocoloAtual?.financeiro.valorComplementoPendente).toBe(1921.03);
    expect(out.protocoloAtual?.financeiro.enviarCustasArisp).toBe(true);
    expect(out.protocoloAtual?.minutasEmDigitacao).toHaveLength(1);
    expect(out.alertas.some((a) => a.codigo === 'NOVO_ATO_APOS_SIPLANIA')).toBe(false);
    expect(out.alertas.some((a) => a.codigo === 'AGUARDANDO_COMPLEMENTO_DEPOSITO' && a.nivel === 'INFO')).toBe(true);
  });

  it('classifica MINUTA_PRONTA_DEPOSITO_COBERTO quando saldo cobre integralmente as custas', async () => {
    const { queryable } = createMockQueryable({
      proto: [
        {
          PK_FlagRecepcao: 1,
          PK_Recepcao: 654078,
          FlagRetirada: 'N',
          FlagCancelamento: ' ',
          FlagCancelPedPArte: 'N',
          FlagExpiraPrn: ' ',
          DtExpiraPrn: new Date('2027-01-21T00:00:00.000Z'),
          VlrTotalDeposito: 4559.16,
          Saldo: 4559.16,
          VlrTotCustas: 0,
          PK_SeqTitulo: 1,
          QtdAtos: 0,
        },
      ],
      minutas: [{ atoId: 9001, matricula: 100001, seqAto: 4, valorAtoTotal: 4559.16 }],
      links: [{ matricula: 100001 }],
      mats: [{ matricula: 100001, ultimoSeqAto: 3 }],
      comp: [],
    });

    const out = await consultarContraditorioAoVivoWebriReadOnly(
      { numeroProtocolo: 654078, matriculas: [100001], ultimosAtosSiplania: { '100001': 3 } },
      { queryable, now: FIXED_NOW },
    );

    expect(out.semaforo).toBe('VERDE');
    expect(out.protocoloAtual?.faseOperacionalWebri).toBe('MINUTA_PRONTA_DEPOSITO_COBERTO');
    expect(out.protocoloAtual?.financeiro.valorComplementoPendente).toBe(0);
  });

  it('classifica MINUTA_EM_DIGITACAO quando minuta existe mas custas ainda não foram calculadas', async () => {
    const { queryable } = createMockQueryable({
      proto: [
        {
          PK_FlagRecepcao: 1,
          PK_Recepcao: 653609,
          FlagRetirada: 'N',
          FlagCancelamento: ' ',
          FlagCancelPedPArte: 'N',
          FlagExpiraPrn: ' ',
          DtExpiraPrn: new Date('2027-01-18T00:00:00.000Z'),
          VlrTotalDeposito: 80.14,
          Saldo: 80.14,
          VlrTotCustas: 0,
          PK_SeqTitulo: 1,
          QtdAtos: 0,
        },
      ],
      minutas: [{ atoId: 9002, matricula: 100002, seqAto: 2, valorAtoTotal: 0 }],
      links: [{ matricula: 100002 }],
      mats: [{ matricula: 100002, ultimoSeqAto: 1 }],
      comp: [],
    });

    const out = await consultarContraditorioAoVivoWebriReadOnly(
      { numeroProtocolo: 653609, matriculas: [100002], ultimosAtosSiplania: { '100002': 1 } },
      { queryable, now: FIXED_NOW },
    );

    expect(out.semaforo).toBe('VERDE');
    expect(out.protocoloAtual?.faseOperacionalWebri).toBe('MINUTA_EM_DIGITACAO');
    expect(out.protocoloAtual?.minutasEmDigitacao).toHaveLength(1);
  });

  it('mantém VERMELHO e novoAtoAposSiplania=true quando há ato efetivamente registrado (DataAto válida)', async () => {
    const { queryable } = createMockQueryable({
      proto: [
        {
          PK_FlagRecepcao: 1,
          PK_Recepcao: 654310,
          FlagRetirada: 'N',
          FlagCancelamento: ' ',
          FlagCancelPedPArte: 'N',
          FlagExpiraPrn: ' ',
          DtExpiraPrn: new Date('2027-01-21T00:00:00.000Z'),
          PK_SeqTitulo: 1,
          QtdAtos: 0,
        },
      ],
      minutas: [],
      links: [{ matricula: 266368 }],
      mats: [
        {
          matricula: 266368,
          ultimoSeqAto: 11,
          ultimaDataAto: new Date('2026-12-14T15:00:00.000Z'),
          ultimaDataDigitacao: new Date('2026-12-14T12:00:00.000Z'),
        },
      ],
      comp: [],
    });

    const out = await consultarContraditorioAoVivoWebriReadOnly(
      { numeroProtocolo: 654310, matriculas: [266368], ultimosAtosSiplania: { '266368': 10 } },
      { queryable, now: FIXED_NOW },
    );

    expect(out.semaforo).toBe('VERMELHO');
    expect(out.matriculas[0]?.novoAtoAposSiplania).toBe(true);
    expect(out.alertas.some((a) => a.codigo === 'NOVO_ATO_APOS_SIPLANIA')).toBe(true);
  });

  it('consultarSituacaoLoteWebriReadOnly classifica corretamente todas as fases operacionais reais em 1 query', async () => {
    const sqlLog: string[] = [];
    const queryable: WebriContraditorioQueryable = {
      async query(sqlText) {
        sqlLog.push(sqlText);
        if (sqlText.includes('FROM dbo.tblWRITitulosReal tr WITH (NOLOCK)')) {
          return [
            { protocolo: 652756, matricula: 247572 },
            { protocolo: 654332, matricula: 109165 },
          ];
        }
        return [
          {
            protocolo: 652756,
            DtExpiraPrn: new Date('2027-01-11T00:00:00.000Z'),
            FlagRetirada: 'N',
            FlagCancelamento: ' ',
            FlagCancelPedPArte: 'N',
            FlagExpiraPrn: ' ',
            NuncaExpira: false,
            Duvida: false,
            VlrTotalDeposito: 80.14,
            Saldo: 80.14,
            EnviarCustasArisp: true,
            QtdTitulos: 1,
            QtdTitulosReg: 0,
            QtdAtosTotal: 0,
            QtdMinutas: 1,
            QtdAtosRegistrados: 0,
            SomaValorMinutas: 2001.17,
          },
          {
            protocolo: 654332,
            DtExpiraPrn: new Date('2027-01-26T00:00:00.000Z'),
            FlagRetirada: 'N',
            FlagCancelamento: ' ',
            FlagCancelPedPArte: 'N',
            FlagExpiraPrn: ' ',
            VlrTotalDeposito: 2049.7,
            Saldo: 2049.7,
            QtdTitulos: 1,
            QtdTitulosReg: 0,
            QtdAtosTotal: 0,
            QtdMinutas: 2,
            QtdAtosRegistrados: 0,
            SomaValorMinutas: 2041.22,
          },
          {
            protocolo: 654353,
            DtExpiraPrn: new Date('2027-01-26T00:00:00.000Z'),
            FlagRetirada: 'N',
            FlagCancelamento: ' ',
            FlagCancelPedPArte: 'N',
            FlagExpiraPrn: ' ',
            VlrTotalDeposito: 88.62,
            Saldo: 88.62,
            QtdTitulos: 1,
            QtdTitulosReg: 0,
            QtdAtosTotal: 0,
            QtdMinutas: 1,
            QtdAtosRegistrados: 0,
            SomaValorMinutas: 0,
          },
          {
            protocolo: 600237,
            DtExpiraPrn: null,
            FlagRetirada: 'N',
            FlagCancelamento: ' ',
            FlagCancelPedPArte: 'N',
            FlagExpiraPrn: ' ',
            QtdTitulos: 1,
            QtdTitulosReg: 1,
            QtdAtosTotal: 0, // WebRI às vezes deixa tblWRITitulos.QtdAtos = 0 mesmo registrado!
            QtdMinutas: 0,
            QtdAtosRegistrados: 1,
            SomaValorMinutas: 0,
            DataUltimoRegistro: new Date('2025-07-22T17:28:00.000Z'),
          },
          {
            protocolo: 654001,
            DtExpiraPrn: new Date('2027-01-10T00:00:00.000Z'),
            FlagRetirada: 'S',
            FlagCancelamento: ' ',
            FlagCancelPedPArte: 'N',
            FlagExpiraPrn: ' ',
            QtdTitulos: 1,
            QtdTitulosReg: 0,
            QtdAtosTotal: 0,
            QtdMinutas: 0,
            QtdAtosRegistrados: 0,
            SomaValorMinutas: 0,
            DtDevolucao: new Date('2026-12-19T00:00:00.000Z'),
          },
          {
            protocolo: 654999,
            DtExpiraPrn: new Date('2027-01-26T00:00:00.000Z'),
            FlagRetirada: 'N',
            FlagCancelamento: ' ',
            FlagCancelPedPArte: 'N',
            FlagExpiraPrn: ' ',
            QtdTitulos: 1,
            QtdTitulosReg: 0,
            QtdAtosTotal: 0,
            QtdMinutas: 0,
            QtdAtosRegistrados: 0,
            SomaValorMinutas: 0,
          },
        ];
      },
    };

    const map = await consultarSituacaoLoteWebriReadOnly(
      [652756, 654332, 654353, 600237, 654001, 654999],
      { queryable, now: FIXED_NOW },
    );

    expect(sqlLog).toHaveLength(2);
    for (const q of sqlLog) {
      expect(q).toContain('SET TRANSACTION ISOLATION LEVEL READ UNCOMMITTED;');
      expect(q).toContain('SET LOCK_TIMEOUT 2000;');
      expect(q).toContain('WITH (NOLOCK)');
      expect(q).not.toMatch(/\b(INSERT|UPDATE|DELETE|MERGE|EXEC|EXECUTE|DROP|ALTER|CREATE|TRUNCATE)\b/i);
    }

    expect(map['652756']?.faseOperacionalWebri).toBe('AGUARDANDO_COMPLEMENTO_DEPOSITO');
    expect(map['652756']?.valorComplementoPendente).toBe(1921.03);
    expect(map['652756']?.matriculasWebri).toEqual(['247572']);
    expect(map['654332']?.faseOperacionalWebri).toBe('MINUTA_PRONTA_DEPOSITO_COBERTO');
    expect(map['654332']?.matriculasWebri).toEqual(['109165']);
    expect(map['654353']?.faseOperacionalWebri).toBe('MINUTA_EM_DIGITACAO');
    expect(map['600237']?.faseOperacionalWebri).toBe('REGISTRADO');
    expect(map['654001']?.faseOperacionalWebri).toBe('RETIRADO_EM_EXIGENCIA');
    expect(map['654999']?.faseOperacionalWebri).toBe('EM_ANALISE');
  });

  it('preenche atosEditorWebri com textoPuro, negocioNome e statusRegistro na Query 5', async () => {
    const { queryable } = createMockQueryable({
      proto: [
        {
          PK_FlagRecepcao: 1,
          PK_Recepcao: 652756,
          NumPrenotacao: 652756,
          ProtocoloEntidade: '',
          DtRecep: new Date('2026-12-08T10:00:00.000Z'),
          DtPrenotacao: new Date('2026-12-08T10:00:00.000Z'),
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
          DtExpiraPrn: new Date('2027-01-15T00:00:00.000Z'),
          QtdAtos: 0,
        },
      ],
      minutas: [
        {
          atoId: 5429081,
          matricula: 247572,
          seqAto: 6,
          compleAto: null,
          dataAto: null,
          dataDigitacao: new Date('2026-12-17T09:46:00.000Z'),
          impresso: false,
          valorAtoTotal: 2001.17,
          negocioId: 488,
          negocioNome: 'Venda e Compra',
          tipoAtoPrefix: 'R.',
          codigoSrei: '2.02.01.008',
          versao: 1,
          dataVersao: new Date('2026-12-17T15:59:51.000Z'),
          usuarioConfere: 12,
          usuarioVerifica: null,
          usuarioRegistra: null,
          textoPuro: 'R. 06, em (aguardando registro!)- (PRENOTAÇÃO n° 652.756 de 08/12/2026). VENDEU o imóvel.',
        },
        {
          atoId: 5429082,
          matricula: 247572,
          seqAto: 7,
          compleAto: null,
          dataAto: new Date('2026-12-20T14:00:00.000Z'),
          dataDigitacao: new Date('2026-12-18T10:00:00.000Z'),
          impresso: true,
          valorAtoTotal: 150,
          negocioId: 143,
          negocioNome: 'Contribuinte',
          tipoAtoPrefix: 'Av.',
          codigoSrei: '2.09.01.001',
          versao: 2,
          dataVersao: new Date('2026-12-20T14:00:00.000Z'),
          usuarioConfere: 12,
          usuarioVerifica: 15,
          usuarioRegistra: 19,
          textoPuro: 'Av. 07, em 20 de dezembro de 2026- (PRENOTAÇÃO n° 652.756 de 08/12/2026). Contribuinte.',
        },
      ],
    });

    const res = await consultarContraditorioAoVivoWebriReadOnly(
      { numeroProtocolo: 652756, matriculas: [247572] },
      { queryable, now: FIXED_NOW },
    );

    const atos = res.protocoloAtual?.atosEditorWebri ?? [];
    expect(atos).toHaveLength(2);
    expect(atos[0]?.codigoAto).toBe('R. 06');
    expect(atos[0]?.negocioNome).toBe('Venda e Compra');
    expect(atos[0]?.statusRegistro).toBe('MINUTA_SEM_REGISTRO');
    expect(atos[0]?.conferido).toBe(true);
    expect(atos[0]?.textoPuro).toContain('VENDEU o imóvel');

    expect(atos[1]?.codigoAto).toBe('Av. 07');
    expect(atos[1]?.negocioNome).toBe('Contribuinte');
    expect(atos[1]?.statusRegistro).toBe('REGISTRADO');
    expect(atos[1]?.registradoUsuario).toBe(true);
  });

  it('consulta atos do Editor WebRI em lote mantendo cláusulas estritas READ UNCOMMITTED e NOLOCK', async () => {
    const sqlLog: string[] = [];
    const queryable: WebriContraditorioQueryable = {
      async query(sqlText) {
        sqlLog.push(sqlText);
        return [
          {
            protocolo: 652756,
            atoId: 5429081,
            matricula: 247572,
            seqAto: 6,
            compleAto: null,
            dataAto: null,
            dataDigitacao: new Date('2026-12-17T09:46:00.000Z'),
            impresso: false,
            valorAtoTotal: 2001.17,
            negocioId: 488,
            negocioNome: 'Venda e Compra',
            tipoAtoPrefix: 'R.',
            codigoSrei: '2.02.01.008',
            versao: 1,
            dataVersao: new Date('2026-12-17T15:59:51.000Z'),
            usuarioConfere: null,
            usuarioVerifica: null,
            usuarioRegistra: null,
            textoPuro: 'R. 06 texto completo',
          },
          {
            protocolo: 651235,
            atoId: 5414119,
            matricula: 108521,
            seqAto: 11,
            compleAto: null,
            dataAto: new Date('2026-12-22T17:31:00.000Z'),
            dataDigitacao: new Date('2026-12-07T10:55:00.000Z'),
            impresso: false,
            valorAtoTotal: 0,
            negocioId: 742,
            negocioNome: 'Casamento',
            tipoAtoPrefix: 'Av.',
            codigoSrei: null,
            versao: 1,
            dataVersao: new Date('2026-12-07T10:57:34.000Z'),
            usuarioConfere: 1,
            usuarioVerifica: 2,
            usuarioRegistra: 3,
            textoPuro: 'Av. 11 texto registrado',
          },
        ];
      },
    };

    const grouped = await consultarAtosEditorWebriLoteReadOnly([652756, 651235], { queryable });
    expect(sqlLog).toHaveLength(1);
    expect(sqlLog[0]).toContain('SET TRANSACTION ISOLATION LEVEL READ UNCOMMITTED;');
    expect(sqlLog[0]).toContain('SET LOCK_TIMEOUT 2000;');
    expect(sqlLog[0]).toContain('WITH (NOLOCK)');
    expect(sqlLog[0]).not.toMatch(/\b(INSERT|UPDATE|DELETE|MERGE|EXEC|EXECUTE|DROP|ALTER|CREATE|TRUNCATE)\b/i);

    expect(grouped['652756']).toHaveLength(1);
    expect(grouped['652756'][0]?.codigoAto).toBe('R. 06');
    expect(grouped['651235']).toHaveLength(1);
    expect(grouped['651235'][0]?.statusRegistro).toBe('REGISTRADO');
  });

  it('extrai texto limpo da Nota Devolutiva (TextoPuro, HTML e RTF) e trata SQL 229 silenciosamente na Query 6', async () => {
    expect(
      extrairTextoLimpoNotaDevolutivaWebri({
        textoPuro: '1. Apresentar certidão municipal de numeração predial.',
        textoCompletoHtml: '<p>ignorado</p>',
      }),
    ).toBe('1. Apresentar certidão municipal de numeração predial.');

    expect(
      extrairTextoLimpoNotaDevolutivaWebri({
        textoPuro: '',
        textoCompletoHtml: '<p>1. Apresentar <strong>certid&atilde;o</strong>&nbsp;municipal.</p><br/><p>Lei n&#186; 6.015/1973.</p>',
      }),
    ).toContain('certidão municipal.');

    expect(
      extrairTextoLimpoNotaDevolutivaWebri({
        textoPuro: null,
        textoCompletoHtml: null,
        texto: "{\\rtf1\\ansi Apresentar certid\\'e3o municipal.\\par Lei 6.015/1973.}",
      }),
    ).toContain('certidão municipal.');

    // Query 6 com erro SQL 229: degrada silenciosamente sem poluir avisosDegradacao
    const sqlLog229: string[] = [];
    const queryable229: WebriContraditorioQueryable = {
      async query(sqlText) {
        sqlLog229.push(sqlText);
        if (sqlText.includes('FROM dbo.tblWRIRecepcao rec WITH (NOLOCK)')) {
          return [
            {
              PK_FlagRecepcao: 1,
              PK_Recepcao: 653480,
              NumPrenotacao: 653480,
              FlagRetirada: 'S',
              FlagCancelamento: ' ',
              FlagCancelPedPArte: 'N',
              FlagExpiraPrn: ' ',
              TipoPrenotacao: 1,
              DtExpiraPrn: new Date('2027-01-15T00:00:00.000Z'),
              DtDevolucao: new Date('2026-12-21T00:00:00.000Z'),
              QtdAtos: 0,
            },
          ];
        }
        if (sqlText.includes('FROM dbo.tblWRIAndamentos a WITH (NOLOCK)')) {
          const permErr = new Error(
            "The SELECT permission was denied on the object 'tblWRIVersoesDevolucao', database 'WEBRI', schema 'dbo'.",
          ) as Error & { number: number };
          permErr.number = 229;
          throw permErr;
        }
        return [];
      },
    };

    const res229 = await consultarContraditorioAoVivoWebriReadOnly(
      { numeroProtocolo: 653480, matriculas: [36915] },
      { queryable: queryable229, now: FIXED_NOW },
    );
    expect(res229.protocoloAtual?.notasDevolutivasWebri).toEqual([]);
    expect(res229.protocoloAtual?.notasDevolutivasWebriPermissaoPendente).toBe(true);
    expect(res229.avisosDegradacao).toHaveLength(0);
    const q6Sql = sqlLog229.find((s) => s.includes('tblWRIVersoesDevolucao'));
    expect(q6Sql).toBeDefined();
    expect(q6Sql).toContain('WITH (NOLOCK)');
    expect(q6Sql).toContain('SET LOCK_TIMEOUT 2000;');
  });

  it('respeita DtExpiraReentrada em prenotações reentradas (ex.: 651331), lote e contraditório de matrículas', async () => {
    const nowReentrada = new Date('2026-12-29T18:45:00.000Z');

    // Helper puro: sempre escolhe a maior data válida entre DtExpiraPrn e DtExpiraReentrada
    expect(resolverDataExpiraEfetivaWebri('2026-12-23', '2027-01-05')).toBe('2027-01-05');
    expect(resolverDataExpiraEfetivaWebri('2027-01-20', '2027-01-05')).toBe('2027-01-20');
    expect(resolverDataExpiraEfetivaWebri('2026-12-23', null)).toBe('2026-12-23');
    expect(resolverDataExpiraEfetivaWebri('1900-01-01', '2027-01-05')).toBe('2027-01-05');
    expect(resolverDataExpiraEfetivaWebri(null, null)).toBeNull();

    // 1) Protocolo 651331: DtExpiraPrn já passou (23/12/2026), mas reentrou e DtExpiraReentrada = 05/01/2027
    const { queryable: q651331, sqlLog: sql651331 } = createMockQueryable({
      proto: [
        {
          PK_FlagRecepcao: 1,
          PK_Recepcao: 651331,
          NumPrenotacao: 651331,
          FlagRetirada: 'N',
          FlagCancelamento: ' ',
          FlagCancelPedPArte: 'N',
          FlagExpiraPrn: ' ',
          TipoPrenotacao: 1,
          TipoPrenotacaoDesc: 'PRENOTADO',
          NuncaExpira: false,
          Duvida: false,
          DtRecep: new Date('2026-11-25T08:02:00.000Z'),
          DtPrenotacao: new Date('2026-11-25T08:02:00.000Z'),
          DtExpiraPrn: new Date('2026-12-23T00:00:00.000Z'),
          DtExpiraReentrada: new Date('2027-01-05T16:16:00.000Z'),
          DataUltimaReentrada: new Date('2026-12-23T16:15:48.000Z'),
          DtPrevisaoEntrega: new Date('2027-01-05T16:16:00.000Z'),
          DtRetirada: null,
          DtDevolucao: null,
          QtdAtos: 0,
        },
      ],
      links: [{ matricula: 166925 }],
      mats: [
        {
          matricula: 166925,
          Situacao: 0,
          TemContrLivro: false,
          ultimoSeqAto: 5,
        },
      ],
      // Protocolo anterior concorrente válido apenas pela DtExpiraReentrada
      comp: [
        {
          matricula: 166925,
          protocolo: 651204,
          numPrenotacao: 651204,
          FlagRetirada: 'N',
          FlagCancelamento: ' ',
          FlagCancelPedPArte: 'N',
          FlagExpiraPrn: ' ',
          TipoPrenotacao: 1,
          TipoPrenotacaoDesc: 'PRENOTADO',
          NuncaExpira: false,
          Duvida: false,
          DtRecep: new Date('2026-11-24T08:01:00.000Z'),
          DtPrenotacao: new Date('2026-11-24T08:01:00.000Z'),
          DtExpiraPrn: new Date('2026-12-22T00:00:00.000Z'),
          DtExpiraReentrada: new Date('2027-01-04T11:21:00.000Z'),
          DataUltimaReentrada: new Date('2026-12-22T11:21:10.000Z'),
          DtRetirada: null,
          DtDevolucao: null,
          DataUltimoRegistro: null,
          QtdAtos: 0,
        },
      ],
    });

    const res651331 = await consultarContraditorioAoVivoWebriReadOnly(
      { numeroProtocolo: 651331, matriculas: [166925] },
      { queryable: q651331, now: nowReentrada },
    );

    expect(res651331.protocoloAtual?.situacao).toBe('ABERTO');
    expect(res651331.protocoloAtual?.faseOperacionalWebri).toBe('EM_ANALISE');
    expect(res651331.protocoloAtual?.dtExpiraReentrada).toBe('2027-01-05');
    expect(res651331.alertas.some((a) => a.codigo === 'PROTOCOLO_EXPIRADO')).toBe(false);

    // Concorrente anterior válido apenas via reentrada deve permanecer ativo e prioritário
    const conc = res651331.concorrentes.find((c) => c.protocolo === 651204);
    expect(conc?.situacao).toBe('ABERTO');
    expect(conc?.ativo).toBe(true);
    expect(conc?.dtExpiraReentrada).toBe('2027-01-04');
    expect(res651331.alertas.some((a) => a.codigo === 'CONCORRENTE_ANTERIOR_PRIORITARIO')).toBe(true);

    const q4Sql = sql651331.find((s) => s.includes('DATEADD(DAY, -7, GETDATE())'));
    expect(q4Sql).toContain('rec.DtExpiraReentrada >= CAST(GETDATE() AS date)');

    // 2) Protocolo reentrado com AMBAS as datas vencidas -> EXPIRADO citando a maior data (26/12/2026)
    const { queryable: qVencido } = createMockQueryable({
      proto: [
        {
          PK_FlagRecepcao: 1,
          PK_Recepcao: 650001,
          NumPrenotacao: 650001,
          FlagRetirada: 'N',
          FlagCancelamento: ' ',
          FlagCancelPedPArte: 'N',
          FlagExpiraPrn: ' ',
          TipoPrenotacao: 1,
          NuncaExpira: false,
          Duvida: false,
          DtExpiraPrn: new Date('2026-12-10T00:00:00.000Z'),
          DtExpiraReentrada: new Date('2026-12-26T00:00:00.000Z'),
          DataUltimaReentrada: new Date('2026-12-15T10:00:00.000Z'),
          QtdAtos: 0,
        },
      ],
    });
    const resVencido = await consultarContraditorioAoVivoWebriReadOnly(
      { numeroProtocolo: 650001, matriculas: [166925] },
      { queryable: qVencido, now: nowReentrada },
    );
    expect(resVencido.protocoloAtual?.situacao).toBe('EXPIRADO');
    const alertaExp = resVencido.alertas.find((a) => a.codigo === 'PROTOCOLO_EXPIRADO');
    expect(alertaExp?.detalhe).toContain('26/12/2026');

    // 3) Consulta em lote da fila retorna ABERTO + campos de reentrada e previsão
    const { queryable: qLote } = createMockQueryable({
      proto: [
        {
          protocolo: 651331,
          DtExpiraPrn: new Date('2026-12-23T00:00:00.000Z'),
          DtExpiraReentrada: new Date('2027-01-05T16:16:00.000Z'),
          DataUltimaReentrada: new Date('2026-12-23T16:15:48.000Z'),
          DtPrevisaoEntrega: new Date('2027-01-05T16:16:00.000Z'),
          FlagCancelamento: ' ',
          FlagCancelPedPArte: 'N',
          FlagRetirada: 'N',
          FlagExpiraPrn: ' ',
          NuncaExpira: false,
          Duvida: false,
          QtdTitulos: 1,
          QtdTitulosReg: 0,
          QtdAtosTotal: 0,
          QtdMinutas: 0,
          QtdAtosRegistrados: 0,
          SomaValorMinutas: 0,
        },
      ],
    });
    const lote = await consultarSituacaoLoteWebriReadOnly([651331], {
      queryable: qLote,
      now: nowReentrada,
    });
    expect(lote['651331']?.situacao).toBe('ABERTO');
    expect(lote['651331']?.faseOperacionalWebri).toBe('EM_ANALISE');
    expect(lote['651331']?.dtExpiraReentrada).toBe('2027-01-05');
    expect(lote['651331']?.dataUltimaReentrada).toBe('2026-12-23T16:15:48-03:00');
    expect(lote['651331']?.dtPrevisaoEntrega).toBe('2027-01-05');
  });

  it('detecta outros atos em elaboração no Editor WebRI (sem registro) como alerta INFO não bloqueante', async () => {
    const { queryable } = createMockQueryable({
      proto: [
        {
          PK_FlagRecepcao: 1,
          PK_Recepcao: 651331,
          NumPrenotacao: 651331,
          FlagRetirada: 'N',
          FlagCancelamento: ' ',
          FlagCancelPedPArte: 'N',
          FlagExpiraPrn: ' ',
          TipoPrenotacao: 1,
          NuncaExpira: false,
          Duvida: false,
          DtExpiraPrn: new Date('2027-01-05T00:00:00.000Z'),
          QtdAtos: 0,
        },
      ],
      minutas: [
        {
          atoId: 9013,
          matricula: 166925,
          seqAto: 13,
          compleAto: null,
          dataAto: null,
          dataDigitacao: new Date('2026-12-21T10:00:00.000Z'),
          impresso: false,
          valorAtoTotal: 100,
          tipoAtoPrefix: 'R.',
          versao: 1,
          dataVersao: new Date('2026-12-21T10:00:00.000Z'),
        },
      ],
      links: [{ matricula: 166925 }],
      mats: [
        {
          pkReal: 1001,
          matricula: 166925,
          compl: null,
          Situacao: 0,
          TemContrLivro: null,
          ultimoSeqAto: 12,
          ultimaDataAto: new Date('2026-10-01T10:00:00.000Z'),
        },
      ],
      outrosAtosEditor: [
        // Duplicata do próprio ato 13 (deve ser ignorada)
        {
          atoId: 9013,
          matricula: 166925,
          seqAto: 13,
          compleAto: null,
          tipoAtoPrefix: 'R.',
          protocoloVinculado: 651331,
          versao: 1,
        },
        {
          atoId: 9015,
          matricula: 166925,
          seqAto: 15,
          compleAto: null,
          tipoAtoPrefix: 'R.',
          negocioNome: 'Compra e venda',
          protocoloVinculado: 654579,
          dataDigitacao: new Date('2026-12-28T09:00:00.000Z'),
          versao: 1,
          impresso: false,
        },
        {
          atoId: 9020,
          matricula: 166925,
          seqAto: 20,
          compleAto: null,
          tipoAtoPrefix: 'Av.',
          protocoloVinculado: null,
          versao: 2,
          impresso: false,
        },
        {
          atoId: 9110,
          matricula: 166925,
          seqAto: 110,
          compleAto: null,
          tipoAtoPrefix: 'R.',
          protocoloVinculado: 655000,
          versao: 1,
          impresso: false,
        },
      ],
    });

    const res = await consultarContraditorioAoVivoWebriReadOnly(
      { numeroProtocolo: 651331, matriculas: [166925] },
      { queryable, now: FIXED_NOW },
    );

    expect(res.semaforo).toBe('VERDE');
    expect(res.outrosAtosEditorMatricula?.map((x) => x.codigoAto)).toEqual([
      'R. 15',
      'Av. 20',
      'R. 110',
    ]);
    const alerta = res.alertas.find((a) => a.codigo === 'OUTROS_ATOS_EDITOR_WEBRI');
    expect(alerta).toBeDefined();
    expect(alerta?.nivel).toBe('INFO');
    expect(alerta?.matricula).toBe(166925);
    expect(alerta?.titulo).toContain('3 outros atos em elaboração no Editor WebRI');
    expect(alerta?.detalhe).toContain('não impedem');
    expect(alerta?.detalhe).toContain('Lei nº 6.015/1973');
  });
});
