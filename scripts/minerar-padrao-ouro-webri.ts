import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import dotenv from 'dotenv';
import { prisma } from '../src/lib/prisma';
import {
  anonimizarTextoAtoWebri7Ri,
  contemPiiResiduo,
  resolverSlugParaNegocioWebri,
  type PromptCatalogRef7Ri,
} from '../src/lib/qualificacao-registral/atos-webri-padrao-ouro-engine';
import { ensureTabelasFaseBWebri } from '../src/lib/qualificacao-registral/atos-webri-padrao-ouro-server';
import { lintMinuta7Ri } from '../src/lib/qualificacao-registral/linter-7ri';

const require = createRequire(import.meta.url);

// Carrega .env local do fiorix sem imprimir segredos
dotenv.config({ path: path.resolve(process.cwd(), '.env') });

function loadSqlConfig() {
  const merged: Record<string, string> = { ...(process.env as Record<string, string>) };
  if (!merged.SQL_SERVER_HOST || !merged.SQL_SERVER_PASSWORD) {
    const connEnvPath = path.resolve(process.cwd(), '..', 'fiorix-connector', '.env.production');
    if (fs.existsSync(connEnvPath)) {
      const parsed = dotenv.parse(fs.readFileSync(connEnvPath, 'utf8'));
      for (const [k, v] of Object.entries(parsed)) {
        if (!merged[k]) merged[k] = v;
      }
    }
  }
  if (!merged.SQL_SERVER_HOST || !merged.SQL_SERVER_DATABASE || !merged.SQL_SERVER_USER || !merged.SQL_SERVER_PASSWORD) {
    throw new Error('Credenciais SQL_SERVER_* ausentes para mineração read-only do WebRI.');
  }
  return {
    server: merged.SQL_SERVER_HOST,
    database: merged.SQL_SERVER_DATABASE,
    user: merged.SQL_SERVER_USER,
    password: merged.SQL_SERVER_PASSWORD,
    options: {
      encrypt: merged.SQL_SERVER_ENCRYPT === 'true',
      trustServerCertificate: merged.SQL_SERVER_TRUST_CERT !== 'false',
      readOnlyIntent: true,
    },
    requestTimeout: 15000,
    connectionTimeout: 8000,
  };
}

function loadMssqlDriver(): any {
  try {
    return require('mssql');
  } catch {
    const altPath = path.resolve(process.cwd(), '..', 'fiorix-connector', 'node_modules', 'mssql');
    return require(altPath);
  }
}

const SQL_HEADER = `SET NOCOUNT ON;
SET TRANSACTION ISOLATION LEVEL READ UNCOMMITTED;
SET LOCK_TIMEOUT 2000;
`;

async function main() {
  const startedAt = Date.now();
  await ensureTabelasFaseBWebri();
  if (process.argv.includes('--truncate')) {
    await prisma.$executeRawUnsafe('TRUNCATE TABLE fiorix_ia.ia_ato_padrao_ouro_webri;');
  }

  // Carrega catálogo de 200 Prompts Mestres para vinculação automática
  const promptRows = await prisma.$queryRawUnsafe<
    Array<{
      slug: string;
      tipo_ato: string;
      codigo_itn004: string | null;
      nome_modelo: string;
      webri_pk_ids: number[] | null;
    }>
  >(
    `SELECT slug, tipo_ato, codigo_itn004, nome_modelo, webri_pk_ids
     FROM fiorix_ia.ia_prompt_ato_7ri
     WHERE tipo_ato <> 'BLOCO_BASE'
     ORDER BY slug ASC`,
  );
  const catalog: PromptCatalogRef7Ri[] = promptRows.map((p) => ({
    slug: p.slug,
    tipoAto: p.tipo_ato,
    codigoItn004: p.codigo_itn004,
    nomeModelo: p.nome_modelo,
    webriPkIds: Array.isArray(p.webri_pk_ids) ? p.webri_pk_ids.map(Number) : [],
  }));

  const sql = loadMssqlDriver();
  const pool = await new sql.ConnectionPool(loadSqlConfig()).connect();

  let negociosAnalisados = 0;
  let inseridosOuAtualizados = 0;
  let piiRejeitados = 0;
  let totalSubstituicoes = 0;
  let amostraAnon: { negocio: string; slug: string | null; linter: number; texto: string } | null = null;

  try {
    // 1. Seleciona os top 65 negócios mais frequentes do Livro 2 em 2024–2026
    const topNegociosRes = await pool.request().query(`${SQL_HEADER}
      SELECT TOP (65)
        n.PK_Id AS negocioId,
        LTRIM(RTRIM(ISNULL(n.Negocio, ''))) AS negocioNome,
        LTRIM(RTRIM(ISNULL(ta.Tipo, ''))) AS tipoAtoPrefix,
        NULLIF(LTRIM(RTRIM(ISNULL(n.CodigoNegocioSREI, ''))), '') AS codigoSrei,
        COUNT(*) AS qtd
      FROM dbo.tblWRIAtos a WITH (NOLOCK)
      INNER JOIN dbo.tblWRIReal r WITH (NOLOCK) ON r.PK_Id = a.FK_tblWRIReal_Id
      INNER JOIN dbo.tblWRIAtosNegocios an WITH (NOLOCK) ON an.FK_tblWRIAtos_Id = a.PK_Id
      INNER JOIN dbo.tblWRINegocios n WITH (NOLOCK) ON n.PK_Id = an.FK_tblWRINegocios_Id
      LEFT JOIN dbo.tblWRITipoAtos ta WITH (NOLOCK) ON ta.PK_Id = n.FK_tblWRITipoatos_id
      WHERE a.DataAto >= '2024-01-01'
        AND a.DataAto <= '2026-12-31'
        AND r.FK_tblWRILivro_Id = 2
        AND ISNULL(ta.Tipo, '') NOT IN ('ABM', '')
        AND LEN(LTRIM(RTRIM(ISNULL(n.Negocio, '')))) >= 3
      GROUP BY n.PK_Id, n.Negocio, ta.Tipo, n.CodigoNegocioSREI
      ORDER BY COUNT(*) DESC;
    `);

    const negocios = topNegociosRes.recordset as Array<{
      negocioId: number;
      negocioNome: string;
      tipoAtoPrefix: string;
      codigoSrei: string | null;
      qtd: number;
    }>;

    for (const neg of negocios) {
      negociosAnalisados += 1;
      const slug = resolverSlugParaNegocioWebri({
        negocioId: Number(neg.negocioId),
        negocioNome: neg.negocioNome,
        codigoSrei: neg.codigoSrei,
        tipoAtoPrefix: neg.tipoAtoPrefix,
        catalog,
      });

      const atosRes = await pool
        .request()
        .input('NegId', sql.Int, Number(neg.negocioId))
        .query(`${SQL_HEADER}
          SELECT TOP (8)
            a.PK_Id AS atoId,
            YEAR(a.DataAto) AS anoAto,
            v.Versao AS versao,
            CASE WHEN v.FK_tblWRIUsuarios_Confere IS NOT NULL THEN 1 ELSE 0 END AS temConferencia,
            LEFT(ISNULL(v.TextoPuro_NVARCHAR, N''), 4500) AS textoPuro
          FROM dbo.tblWRIAtosNegocios an WITH (NOLOCK)
          INNER JOIN dbo.tblWRIAtos a WITH (NOLOCK) ON a.PK_Id = an.FK_tblWRIAtos_Id
          INNER JOIN dbo.tblWRIReal r WITH (NOLOCK) ON r.PK_Id = a.FK_tblWRIReal_Id
          CROSS APPLY (
            SELECT TOP (1)
              ve.Versao,
              ve.FK_tblWRIUsuarios_Confere,
              ve.TextoPuro_NVARCHAR
            FROM dbo.tblWRIVersoesExtratos ve WITH (NOLOCK)
            WHERE ve.FK_tblWRIAtos_Id = a.PK_Id
            ORDER BY ve.Versao DESC, ve.PK_Id DESC
          ) v
          WHERE an.FK_tblWRINegocios_Id = @NegId
            AND a.DataAto >= '2024-01-01'
            AND a.DataAto <= '2026-12-31'
            AND r.FK_tblWRILivro_Id = 2
            AND LEN(ISNULL(v.TextoPuro_NVARCHAR, N'')) BETWEEN 180 AND 4500
          ORDER BY a.DataAto DESC, a.PK_Id DESC;
        `);

      const candidatos: Array<{
        anoAto: number;
        versao: number;
        temConferencia: boolean;
        linterScore: number;
        textoAnon: string;
        hash: string;
      }> = [];
      const seenHashes = new Set<string>();

      for (const row of atosRes.recordset as Array<{
        atoId: number;
        anoAto: number;
        versao: number;
        temConferencia: number;
        textoPuro: string;
      }>) {
        const raw = String(row.textoPuro || '').trim();
        if (raw.length < 180) continue;

        const { textoAnonimizado, substituicoes } = anonimizarTextoAtoWebri7Ri(raw);
        totalSubstituicoes += substituicoes;

        // Trava LGPD fail-closed
        if (contemPiiResiduo(textoAnonimizado)) {
          piiRejeitados += 1;
          continue;
        }

        const hash = crypto
          .createHash('sha256')
          .update(`${neg.negocioId}|${textoAnonimizado}`)
          .digest('hex');
        if (seenHashes.has(hash)) continue;
        seenHashes.add(hash);

        const linter = lintMinuta7Ri(textoAnonimizado);

        candidatos.push({
          anoAto: Number(row.anoAto) || 2025,
          versao: Number(row.versao) || 1,
          temConferencia: Number(row.temConferencia) === 1,
          linterScore: Math.round(linter.score),
          textoAnon: textoAnonimizado.slice(0, 4200),
          hash,
        });
      }

      // Seleciona os melhores até 4 exemplos distintos por negócio
      candidatos.sort(
        (a, b) =>
          Number(b.temConferencia) - Number(a.temConferencia) ||
          b.linterScore - a.linterScore ||
          b.anoAto - a.anoAto ||
          b.versao - a.versao,
      );

      for (const c of candidatos.slice(0, 4)) {
        const id = `po-${c.hash.slice(0, 20)}`;
        await prisma.$executeRawUnsafe(
          `INSERT INTO fiorix_ia.ia_ato_padrao_ouro_webri (
             id, negocio_id, negocio_nome, tipo_ato, codigo_srei, prompt_slug,
             ano_ato, versoes_revisao, tem_conferencia, linter_score,
             tamanho_chars, texto_anonimizado, hash_sha256, atualizado_em
           )
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, NOW())
           ON CONFLICT (hash_sha256) DO UPDATE SET
             prompt_slug = EXCLUDED.prompt_slug,
             codigo_srei = EXCLUDED.codigo_srei,
             linter_score = EXCLUDED.linter_score,
             tem_conferencia = EXCLUDED.tem_conferencia,
             atualizado_em = NOW()`,
          id,
          Number(neg.negocioId),
          neg.negocioNome,
          neg.tipoAtoPrefix || 'Ato',
          neg.codigoSrei ?? null,
          slug,
          c.anoAto,
          c.versao,
          c.temConferencia,
          c.linterScore,
          c.textoAnon.length,
          c.textoAnon,
          c.hash,
        );
        inseridosOuAtualizados += 1;

        if (!amostraAnon && slug === '00-compra-e-venda') {
          amostraAnon = {
            negocio: neg.negocioNome,
            slug,
            linter: c.linterScore,
            texto: c.textoAnon.slice(0, 700),
          };
        }
      }
    }

    const dbStats = await prisma.$queryRawUnsafe<
      Array<{ total_atos: number; negocios: number; prompts: number; bytes: string }>
    >(
      `SELECT COUNT(*)::int AS total_atos,
              COUNT(DISTINCT negocio_id)::int AS negocios,
              COUNT(DISTINCT prompt_slug) FILTER (WHERE prompt_slug IS NOT NULL)::int AS prompts,
              pg_total_relation_size('fiorix_ia.ia_ato_padrao_ouro_webri')::text AS bytes
       FROM fiorix_ia.ia_ato_padrao_ouro_webri`,
    );

    const s = dbStats[0];
    console.log(
      JSON.stringify(
        {
          ok: true,
          duracaoMs: Date.now() - startedAt,
          negociosAnalisados,
          inseridosOuAtualizados,
          totalSubstituicoesLgpd: totalSubstituicoes,
          piiRejeitados,
          tabelaStats: {
            totalAtos: Number(s?.total_atos ?? 0),
            negociosCobertos: Number(s?.negocios ?? 0),
            promptsCobertos: Number(s?.prompts ?? 0),
            tamanhoKb: Number((Number(s?.bytes ?? 0) / 1024).toFixed(1)),
          },
          amostraAuditada: amostraAnon,
        },
        null,
        2,
      ),
    );
  } finally {
    await pool.close().catch(() => {});
    await prisma.$disconnect().catch(() => {});
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
