import sql from 'mssql';
import { env } from '../config/env.js';
import { logger } from '../utils/logger.js';
import { toSqlDateTime2Local } from '../utils/sqlDateTime.js';
import { healthManager } from '../services/health.js';
import { runtimeDirective } from '../services/runtime-directive.js';

function getSqlConfig(): sql.config {
  const remoteCfg = runtimeDirective.getRemoteConfig();
  return {
    user: env.SQL_SERVER_USER,
    password: env.SQL_SERVER_PASSWORD,
    database: remoteCfg.sqlDatabase || env.SQL_SERVER_DATABASE,
    server: remoteCfg.sqlHost || env.SQL_SERVER_HOST,
    requestTimeout: 45000,
    connectionTimeout: 15000,
    pool: {
      max: 10,
      min: 0,
      idleTimeoutMillis: 30000
    },
    options: {
      encrypt: process.env.SQL_SERVER_ENCRYPT !== undefined ? process.env.SQL_SERVER_ENCRYPT === 'true' : env.SQL_SERVER_ENCRYPT,
      trustServerCertificate: process.env.SQL_SERVER_TRUST_CERT !== undefined ? process.env.SQL_SERVER_TRUST_CERT !== 'false' : env.SQL_SERVER_TRUST_CERT,
      requestTimeout: 45000,
      connectionIsolationLevel: sql.ISOLATION_LEVEL?.READ_UNCOMMITTED ?? 1
    }
  };
}

export async function executeProcedure(sourceName: string, procedureName: string) {
  logger.info(`[MSSQL] Executando procedure ${procedureName} para fonte ${sourceName}...`);
  const startTime = Date.now();
  
  let pool;
  try {
    pool = await sql.connect(getSqlConfig());
    
    // Timeout configured for 45s
    const request = pool.request();
    request.timeout = 45000;
    
    const result = await request.execute(procedureName);
    
    const durationMs = Date.now() - startTime;
    const records = result.recordset || [];
    
    logger.info(`SQL_SUCCESS: ${sourceName} processada em ${durationMs}ms. Registros: ${records.length}`);
    
    return records;
  } catch (err: any) {
    logger.error(`SQL_ERROR: Falha na procedure ${procedureName}: ${err.message}`);
    throw err;
  } finally {
    if (pool) {
      await pool.close();
    }
  }
}

export type BiIncrementalParams = {
  dataInicial: string;
  dataFinal: string;
  flag: number;
  cursorValue: string;
  overlapMinutes: number;
};

export async function executeBiIncrementalProcedure(params: BiIncrementalParams) {
  logger.info('[MSSQL] Executando procedure dbo.pr_Fiorix_BI_Incremental para fonte bi...');
  const startTime = Date.now();
  let pool;
  try {
    pool = await sql.connect(getSqlConfig());
    const request = pool.request();
    request.timeout = 45000;
    request.input('DataInicial', sql.VarChar(10), params.dataInicial);
    request.input('DataFinal', sql.VarChar(10), params.dataFinal);
    request.input('Flag', sql.Int, params.flag);
    request.input('CursorValue', sql.VarChar(23), toSqlDateTime2Local(params.cursorValue));
    request.input('OverlapMinutes', sql.Int, params.overlapMinutes);
    const result = await request.execute('dbo.pr_Fiorix_BI_Incremental');
    const durationMs = Date.now() - startTime;
    const records = result.recordset || [];
    logger.info(`SQL_SUCCESS: bi incremental processada em ${durationMs}ms. Registros: ${records.length}`);
    return { records, durationMs };
  } catch (err: any) {
    logger.error(`SQL_ERROR: Falha na procedure dbo.pr_Fiorix_BI_Incremental: ${err.message}`);

    throw err;
  } finally {
    if (pool) {
      await pool.close();
    }
  }
}

export type BiIncrementalV2Params = {

  dataInicial?: string;
  dataFinal?: string;
  flag?: number;
  lastProtocolo?: number | null;
  lastSeqTitulo?: number | null;
  cursorValue?: string;
  overlapMinutes?: number;
};

export async function executeBiIncrementalV2Procedure(params: BiIncrementalV2Params) {
  logger.info('[MSSQL] Executando procedure dbo.pr_Fiorix_BI_Incremental_v2 para fonte bi...');
  const startTime = Date.now();
  let pool;
  try {
    pool = await sql.connect(getSqlConfig());
    const request = pool.request();
    request.timeout = 45000;
    if (params.dataInicial) request.input('DataInicial', sql.VarChar(10), params.dataInicial);
    if (params.dataFinal) request.input('DataFinal', sql.VarChar(10), params.dataFinal);
    request.input('Flag', sql.Int, params.flag ?? 0);
    if (params.lastProtocolo !== undefined && params.lastProtocolo !== null) {
      request.input('LastProtocolo', sql.Int, params.lastProtocolo);
    }
    if (params.lastSeqTitulo !== undefined && params.lastSeqTitulo !== null) {
      request.input('LastSeqTitulo', sql.Int, params.lastSeqTitulo);
    }
    if (params.cursorValue) {
      request.input('CursorValue', sql.VarChar(23), toSqlDateTime2Local(params.cursorValue));
    }
    request.input('OverlapMinutes', sql.Int, params.overlapMinutes ?? 0);
    const result = await request.execute('dbo.pr_Fiorix_BI_Incremental_v2');
    const durationMs = Date.now() - startTime;
    const records = result.recordset || [];
    logger.info(`SQL_SUCCESS: bi incremental v2 processada em ${durationMs}ms. Registros: ${records.length}`);
    return { records, durationMs };
  } catch (err: any) {
    logger.error(`SQL_ERROR: Falha na procedure dbo.pr_Fiorix_BI_Incremental_v2: ${err.message}`);
    throw err;
  } finally {
    if (pool) {
      await pool.close();
    }
  }
}


export type ProdutividadeIncrementalParams = {
  dataInicial: string;
  dataFinal: string;
  idCaixa?: string;
  cursorValue: string;
  overlapMinutes: number;
};

export async function executeProdutividadeIncrementalProcedure(params: ProdutividadeIncrementalParams) {
  logger.info('[MSSQL] Executando procedure dbo.pr_Fiorix_BI_Produtividade_Incremental para fonte produtividade...');
  const startTime = Date.now();
  let pool;
  try {
    pool = await sql.connect(getSqlConfig());
    const request = pool.request();
    request.timeout = 45000;
    request.input('DataInicial', sql.VarChar(10), params.dataInicial);
    request.input('DataFinal', sql.VarChar(10), params.dataFinal);
    request.input('IDCaixa', sql.VarChar(3), params.idCaixa ?? '0');
    request.input('CursorValue', sql.VarChar(23), toSqlDateTime2Local(params.cursorValue));
    request.input('OverlapMinutes', sql.Int, params.overlapMinutes);
    const result = await request.execute('dbo.pr_Fiorix_BI_Produtividade_Incremental');
    const durationMs = Date.now() - startTime;
    const records = result.recordset || [];
    logger.info(`SQL_SUCCESS: produtividade incremental processada em ${durationMs}ms. Registros: ${records.length}`);
    return { records, durationMs };
  } catch (err: any) {
    logger.error(`SQL_ERROR: Falha na procedure dbo.pr_Fiorix_BI_Produtividade_Incremental: ${err.message}`);
    throw err;
  } finally {
    if (pool) {
      await pool.close();
    }
  }
}

export type TarefasIncrementalParams = {
  dataInicial?: string;
  dataFinal?: string;
  somenteAbertas?: boolean | number;
  cursorValue: string;
  overlapMinutes: number;
};

export async function executeTarefasIncrementalProcedure(params: TarefasIncrementalParams) {
  logger.info('[MSSQL] Executando procedure dbo.pr_Fiorix_BI_TAREFAS_Incremental_v2 para fonte tarefas...');
  const startTime = Date.now();
  let pool;
  try {
    pool = await sql.connect(getSqlConfig());
    const request = pool.request();
    request.timeout = 45000;
    if (params.dataInicial) request.input('DataInicial', sql.Date, params.dataInicial);
    if (params.dataFinal) request.input('DataFinal', sql.Date, params.dataFinal);
    request.input('SomenteAbertas', sql.Bit, params.somenteAbertas ?? 0);
    request.input('CursorValue', sql.VarChar(23), toSqlDateTime2Local(params.cursorValue));
    request.input('OverlapMinutes', sql.Int, params.overlapMinutes);
    const result = await request.execute('dbo.pr_Fiorix_BI_TAREFAS_Incremental_v2');
    const durationMs = Date.now() - startTime;
    const records = result.recordset || [];
    logger.info(`SQL_SUCCESS: tarefas incremental v2 processada em ${durationMs}ms. Registros: ${records.length}`);
    return { records, durationMs };
  } catch (err: any) {
    logger.error(`SQL_ERROR: Falha na procedure dbo.pr_Fiorix_BI_TAREFAS_Incremental_v2: ${err.message}`);
    throw err;
  } finally {
    if (pool) {
      await pool.close();
    }
  }
}

export const executeTarefasIncrementalV2Procedure = executeTarefasIncrementalProcedure;

export type RetornosProcedureParams = {
  dataInicial?: string;
  dataFinal?: string;
  cursorIdAndamento?: number | string | null;
};

export async function executeRetornosProcedure(params?: RetornosProcedureParams) {
  logger.info('[MSSQL] Executando procedure dbo.pr_Fiorix_BI_Retornos para fonte retornos...');
  const startTime = Date.now();
  let pool;
  try {
    pool = await sql.connect(getSqlConfig());
    const request = pool.request();
    request.timeout = 45000;
    if (params?.dataInicial) request.input('DataInicial', sql.Date, params.dataInicial);
    if (params?.dataFinal) request.input('DataFinal', sql.Date, params.dataFinal);
    if (params?.cursorIdAndamento !== undefined && params?.cursorIdAndamento !== null) {
      request.input('CursorIdAndamento', sql.BigInt, params.cursorIdAndamento);
    }

    let result;
    try {
      result = await request.execute('dbo.pr_Fiorix_BI_Retornos');
    } catch (execErr: any) {
      // Fallback transparente se a procedure no banco ainda não tiver o parâmetro @CursorIdAndamento
      if (params?.cursorIdAndamento !== undefined && params?.cursorIdAndamento !== null &&
          (execErr.number === 8145 || execErr.message?.includes('not a parameter') || execErr.message?.includes('too many arguments') || execErr.message?.includes('muitos argumentos'))) {
        logger.warn('[MSSQL] Procedure dbo.pr_Fiorix_BI_Retornos ainda sem parâmetro @CursorIdAndamento. Executando fallback sem parâmetro (filtragem em memória)...');
        const fallbackReq = pool.request();
        fallbackReq.timeout = 45000;
        if (params?.dataInicial) fallbackReq.input('DataInicial', sql.Date, params.dataInicial);
        if (params?.dataFinal) fallbackReq.input('DataFinal', sql.Date, params.dataFinal);
        result = await fallbackReq.execute('dbo.pr_Fiorix_BI_Retornos');
      } else {
        throw execErr;
      }
    }

    const durationMs = Date.now() - startTime;
    const records = result.recordset || [];
    logger.info(`SQL_SUCCESS: retornos processada em ${durationMs}ms. Registros: ${records.length}`);
    return { records, durationMs };
  } catch (err: any) {
    logger.error(`SQL_ERROR: Falha na procedure dbo.pr_Fiorix_BI_Retornos: ${err.message}`);
    throw err;
  } finally {
    if (pool) {
      await pool.close();
    }
  }
}

export type ImpressoesProcedureParams = {
  dataInicial?: string;
  dataFinal?: string;
  cursorIdAndamento?: number | string | null;
};

export async function executeImpressoesProcedure(params?: ImpressoesProcedureParams) {
  logger.info('[MSSQL] Executando procedure dbo.pr_Fiorix_BI_Impressoes para fonte impressoes...');
  const startTime = Date.now();
  let pool;
  try {
    pool = await sql.connect(getSqlConfig());
    const request = pool.request();
    request.timeout = 45000;
    if (params?.dataInicial) request.input('DataInicial', sql.Date, params.dataInicial);
    if (params?.dataFinal) request.input('DataFinal', sql.Date, params.dataFinal);
    if (params?.cursorIdAndamento !== undefined && params?.cursorIdAndamento !== null) {
      request.input('CursorIdAndamento', sql.BigInt, params.cursorIdAndamento);
    }

    let result;
    try {
      result = await request.execute('dbo.pr_Fiorix_BI_Impressoes');
    } catch (execErr: any) {
      if (params?.cursorIdAndamento !== undefined && params?.cursorIdAndamento !== null &&
          (execErr.number === 8145 || execErr.message?.includes('not a parameter') || execErr.message?.includes('too many arguments') || execErr.message?.includes('muitos argumentos'))) {
        logger.warn('[MSSQL] Procedure dbo.pr_Fiorix_BI_Impressoes ainda sem parâmetro @CursorIdAndamento. Executando fallback sem parâmetro...');
        const fallbackReq = pool.request();
        fallbackReq.timeout = 45000;
        if (params?.dataInicial) fallbackReq.input('DataInicial', sql.Date, params.dataInicial);
        if (params?.dataFinal) fallbackReq.input('DataFinal', sql.Date, params.dataFinal);
        result = await fallbackReq.execute('dbo.pr_Fiorix_BI_Impressoes');
      } else {
        throw execErr;
      }
    }

    const durationMs = Date.now() - startTime;
    const records = result.recordset || [];
    logger.info(`SQL_SUCCESS: impressoes processada em ${durationMs}ms. Registros: ${records.length}`);
    return { records, durationMs };
  } catch (err: any) {
    logger.error(`SQL_ERROR: Falha na procedure dbo.pr_Fiorix_BI_Impressoes: ${err.message}`);
    throw err;
  } finally {
    if (pool) {
      await pool.close();
    }
  }
}

export async function executeTarefasIncrementalV1FallbackProcedure(params: TarefasIncrementalParams) {
  logger.warn('[MSSQL] Executando procedure fallback dbo.pr_Fiorix_BI_TAREFAS_Incremental para fonte tarefas...');
  const startTime = Date.now();
  let pool;
  try {
    pool = await sql.connect(getSqlConfig());
    const request = pool.request();
    request.timeout = 45000;
    if (params.dataInicial) request.input('DataInicial', sql.Date, params.dataInicial);
    if (params.dataFinal) request.input('DataFinal', sql.Date, params.dataFinal);
    request.input('SomenteAbertas', sql.Bit, params.somenteAbertas ?? 1);
    request.input('CursorValue', sql.VarChar(23), toSqlDateTime2Local(params.cursorValue));
    request.input('OverlapMinutes', sql.Int, params.overlapMinutes);
    const result = await request.execute('dbo.pr_Fiorix_BI_TAREFAS_Incremental');
    const durationMs = Date.now() - startTime;
    const records = result.recordset || [];
    logger.info(`SQL_SUCCESS: tarefas incremental v1 fallback processada em ${durationMs}ms. Registros: ${records.length}`);
    return { records, durationMs };
  } catch (err: any) {
    logger.error(`SQL_ERROR: Falha na procedure fallback dbo.pr_Fiorix_BI_TAREFAS_Incremental: ${err.message}`);
    throw err;
  } finally {
    if (pool) {
      await pool.close();
    }
  }
}

export async function resetSqlServerPool(): Promise<boolean> {
  logger.info('[MSSQL] Executando reconexão matinal: recriando e validando pool de conexão com SQL Server (WEBRI)...');
  let pool;
  try {
    try {
      if (typeof (sql as any).close === 'function') {
        await (sql as any).close();
      }
    } catch {
      // Ignora erro se não houver pool global conectado
    }

    pool = await sql.connect(getSqlConfig());
    const request = pool.request();
    (request as any).timeout = 15000;
    const result = await request.query('SELECT 1 AS ping, DB_NAME() AS db');
    const dbName = result.recordset?.[0]?.db || env.SQL_SERVER_DATABASE;
    
    healthManager.recordDbQuerySuccess();
    logger.info(`[MSSQL] Pool de conexão do SQL Server (${dbName}) recriado e testado com sucesso.`);
    return true;
  } catch (err: any) {
    healthManager.recordDbFailure();
    logger.error(`[MSSQL] Erro ao recriar pool de conexão SQL Server (WEBRI): ${err.message}`);
    return false;
  } finally {
    if (pool) {
      try {
        await pool.close();
      } catch {
        // Ignora erro no fechamento
      }
    }
  }
}

export async function executeColaboradoresRhQuery(): Promise<{
  records: any[];
  durationMs: number;
  skippedNoPermission?: boolean;
}> {
  logger.info('[MSSQL] Consultando cadastro oficial de colaboradores (GESTOR / pr_Fiorix_RH_Colaboradores)...');
  const startTime = Date.now();
  let pool;
  try {
    pool = await sql.connect(getSqlConfig());
    const probeReq = pool.request();
    (probeReq as any).timeout = 15000;
    const probe = await probeReq.query(`
      SELECT
        OBJECT_ID('dbo.pr_Fiorix_RH_Colaboradores', 'P') AS procId,
        HAS_DBACCESS('GESTOR') AS canGestor
    `);
    const row = probe.recordset?.[0] || {};

    if (row.procId != null) {
      const execReq = pool.request();
      (execReq as any).timeout = 45000;
      const result = await execReq.execute('dbo.pr_Fiorix_RH_Colaboradores');
      const durationMs = Date.now() - startTime;
      const records = result.recordset || [];
      logger.info(`SQL_SUCCESS: colaboradores_rh via procedure processada em ${durationMs}ms. Registros: ${records.length}`);
      return { records, durationMs };
    }

    if (row.canGestor === 1) {
      const directReq = pool.request();
      (directReq as any).timeout = 45000;
      const directResult = await directReq.query(`
        SELECT
            c.Registro AS Registro,
            LTRIM(RTRIM(c.Nome)) AS Nome,
            NULLIF(LTRIM(RTRIM(c.Apelido)), '') AS Apelido,
            NULLIF(LTRIM(RTRIM(c.CPF)), '') AS CPF,
            CONVERT(VARCHAR(10), c.DataNascimento, 23) AS DataNascimento,
            CONVERT(VARCHAR(10), c.DataAdmissao, 23) AS DataAdmissao,
            LTRIM(RTRIM(sx.Sexo)) AS Sexo,
            LTRIM(RTRIM(ec.EstadoCivil)) AS EstadoCivil,
            LTRIM(RTRIM(cid.Cidade)) AS Naturalidade,
            LTRIM(RTRIM(cid.FK_tblGESEstado_Id)) AS UF,
            LTRIM(RTRIM(nac.Nacionalidade)) AS Nacionalidade,
            LTRIM(RTRIM(cg.Cargo)) AS Cargo,
            LTRIM(RTRIM(st.Setor)) AS Setor,
            c.Ativo AS Ativo
        FROM GESTOR.dbo.tblColaborador AS c WITH (NOLOCK)
        LEFT JOIN GESTOR.dbo.tblGESSexo AS sx WITH (NOLOCK)
            ON sx.PK_Id = c.FK_tblGESSexo_Id
        LEFT JOIN GESTOR.dbo.tblGESEstadoCivil AS ec WITH (NOLOCK)
            ON ec.PK_Id = c.FK_tblGESEstadoCivil_Id
        LEFT JOIN GESTOR.dbo.tblGESCidade AS cid WITH (NOLOCK)
            ON cid.PK_Id = c.FK_tblGESCidadeNaturalidade_Id
        LEFT JOIN GESTOR.dbo.tblGESNacionalidade AS nac WITH (NOLOCK)
            ON nac.PK_Id = c.FK_tblGESNacionalidade_Id
        LEFT JOIN GESTOR.dbo.tblGESCargo AS cg WITH (NOLOCK)
            ON cg.PK_Id = c.FK_tblGESCargo_Id
        LEFT JOIN GESTOR.dbo.tblGESSetor AS st WITH (NOLOCK)
            ON st.PK_Id = c.FK_tblGESSetor_Id
        WHERE c.Nome IS NOT NULL
          AND LTRIM(RTRIM(c.Nome)) <> ''
        ORDER BY c.Registro ASC
      `);
      const durationMs = Date.now() - startTime;
      const records = directResult.recordset || [];
      logger.info(`SQL_SUCCESS: colaboradores_rh via leitura direta GESTOR em ${durationMs}ms. Registros: ${records.length}`);
      return { records, durationMs };
    }

    const durationMs = Date.now() - startTime;
    logger.info('[MSSQL] Banco GESTOR / dbo.pr_Fiorix_RH_Colaboradores aguardando GRANT SELECT no SQL Server (veja sql/pr_Fiorix_RH_Colaboradores.sql). Ciclo ignorado sem falha.');
    return { records: [], durationMs, skippedNoPermission: true };
  } catch (err: any) {
    logger.error(`SQL_ERROR: Falha na consulta de colaboradores_rh: ${err.message}`);
    throw err;
  } finally {
    if (pool) {
      await pool.close();
    }
  }
}
