/**
 * Script idempotente PRONTO para migração futura Opção 1 (Storage) -> Opção 2 (Postgres FTS).
 * NÃO é executado no dia a dia. Requer:
 *   - migration opcional `prisma/optional-migrations/opcao2-lv2-ocr-postgres-fts.sql` aplicada
 *   - env vars: NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, DATABASE_URL
 *
 * Uso:
 *   node scripts/migrate-lv2-ocr-storage-to-postgres.mjs <TENANT_ID> [--only-block=00042000]
 */
import zlib from 'node:zlib';
import { createClient } from '@supabase/supabase-js';
import pg from 'pg';

const BUCKET = process.env.SUPABASE_LV2_OCR_BACKUP_BUCKET?.trim() || 'fiorix-lv2-ocr-backup';
const BATCH_SIZE = 250;

async function main() {
  const tenantId = process.argv[2]?.trim();
  const onlyBlockArg = process.argv.find((a) => a.startsWith('--only-block='));
  const onlyBlock = onlyBlockArg ? onlyBlockArg.split('=')[1].trim() : null;

  if (!tenantId || !/^[a-zA-Z0-9_-]{1,128}$/.test(tenantId)) {
    throw new Error('Informe um TENANT_ID válido como primeiro argumento.');
  }
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const databaseUrl = process.env.DATABASE_URL;
  if (!supabaseUrl || !serviceKey || !databaseUrl) {
    throw new Error('Defina NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY e DATABASE_URL.');
  }

  const supabase = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });
  const client = new pg.Client({ connectionString: databaseUrl });
  await client.connect();

  try {
    const manifestRes = await supabase.storage.from(BUCKET).download(`${tenantId}/v1/manifest.json`);
    if (manifestRes.error || !manifestRes.data) {
      throw new Error(`Manifesto não encontrado em ${BUCKET}/${tenantId}/v1/manifest.json`);
    }
    const manifest = JSON.parse(await manifestRes.data.text());
    const blocos = Object.keys(manifest.blocos || {})
      .filter((b) => !onlyBlock || b === onlyBlock)
      .sort();

    console.log(`[migrate-opcao2] Tenant=${tenantId} · ${blocos.length} bloco(s) a importar.`);
    let imported = 0;

    for (const bloco of blocos) {
      const path = `${tenantId}/v1/blocos/${bloco}.jsonl.gz`;
      const dl = await supabase.storage.from(BUCKET).download(path);
      if (dl.error || !dl.data) {
        console.warn(`[migrate-opcao2] Bloco ${bloco} ausente, pulando.`);
        continue;
      }
      const raw = zlib.gunzipSync(Buffer.from(await dl.data.arrayBuffer())).toString('utf8');
      const rows = raw
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean)
        .map((l) => JSON.parse(l))
        .filter((r) => r && r.v === 1 && Number.isInteger(r.numeroMatricula) && r.numeroMatricula > 0);

      for (let i = 0; i < rows.length; i += BATCH_SIZE) {
        const chunk = rows.slice(i, i + BATCH_SIZE);
        const values = [];
        const placeholders = chunk.map((r, idx) => {
          const base = idx * 10;
          values.push(
            tenantId,
            r.numeroMatricula,
            r.qtdPaginas || 0,
            r.updatedAt || null,
            r.sha256 || '',
            r.textoCompleto || '',
            JSON.stringify(r.paginas || []),
            JSON.stringify(r.titulares || []),
            JSON.stringify(r.indisponibilidades || []),
            JSON.stringify(r.filiacoes || []),
          );
          return `($${base + 1},$${base + 2},$${base + 3},$${base + 4}::timestamptz,$${base + 5},$${base + 6},$${base + 7}::jsonb,$${base + 8}::jsonb,$${base + 9}::jsonb,$${base + 10}::jsonb)`;
        });

        await client.query(
          `INSERT INTO fiorix_ia.ia_lv2_matricula_ocr (
             tenant_id, numero_matricula, qtd_paginas, updated_at_origem, sha256,
             texto_completo, paginas_json, titulares_json, indisponibilidades_json, filiacoes_json
           ) VALUES ${placeholders.join(',')}
           ON CONFLICT (tenant_id, numero_matricula) DO UPDATE SET
             qtd_paginas = EXCLUDED.qtd_paginas,
             updated_at_origem = EXCLUDED.updated_at_origem,
             sha256 = EXCLUDED.sha256,
             texto_completo = EXCLUDED.texto_completo,
             paginas_json = EXCLUDED.paginas_json,
             titulares_json = EXCLUDED.titulares_json,
             indisponibilidades_json = EXCLUDED.indisponibilidades_json,
             filiacoes_json = EXCLUDED.filiacoes_json,
             imported_at = now()
           WHERE fiorix_ia.ia_lv2_matricula_ocr.sha256 IS DISTINCT FROM EXCLUDED.sha256`,
          values,
        );
        imported += chunk.length;
      }
      console.log(`[migrate-opcao2] Bloco ${bloco}: ${rows.length} matrículas processadas (total=${imported}).`);
    }
    console.log(`[migrate-opcao2] Concluído! Total importado/verificado: ${imported}.`);
  } finally {
    await client.end().catch(() => {});
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
