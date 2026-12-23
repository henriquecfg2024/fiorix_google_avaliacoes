import 'dotenv/config';
import { exportarBlocoLv2CompactadoReadOnly } from '../src/db/lv2-ocr-backup-exporter.js';
import { getSiplaniaReadOnlyPool } from '../src/db/siplania-readonly.js';
import { executarSyncNoturnoLv2OcrBackup } from '../src/services/lv2-ocr-backup-sync.js';

/**
 * Executa sob demanda o backup compactado de OCR LV2 (`fiorix-lv2-ocr-backup`).
 * Flags suportadas:
 *   --dry-run                Não faz upload nem grava manifesto (apenas mede 100% read-only)
 *   --only-block=42000       Processa somente o bloco informado
 *   --max-blocks=5           Limita a quantidade de blocos nesta execução
 *   --allow-daytime          Ignora trava de janela noturna (use apenas em --dry-run ou manutenção)
 */
async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes('--dry-run');
  const allowDaytime = args.includes('--allow-daytime') || dryRun;
  const onlyBlockArg = args.find((a) => a.startsWith('--only-block='));
  const maxBlocksArg = args.find((a) => a.startsWith('--max-blocks='));

  const onlyBlock = onlyBlockArg ? Number(onlyBlockArg.split('=')[1]) : undefined;
  const maxBlocks = maxBlocksArg ? Number(maxBlocksArg.split('=')[1]) : undefined;

  if (dryRun && typeof onlyBlock === 'number' && Number.isFinite(onlyBlock)) {
    const t0 = Date.now();
    try {
      const res = await exportarBlocoLv2CompactadoReadOnly(onlyBlock);
      console.log(
        JSON.stringify(
          {
            mode: 'DRY_RUN_SINGLE_BLOCK',
            bloco: res.bloco,
            count: res.count,
            paginas: res.paginas,
            bytesRaw: res.bytesRaw,
            bytesGzip: res.bytesGzip,
            ratio: res.bytesRaw > 0 ? Number((res.bytesGzip / res.bytesRaw).toFixed(3)) : 0,
            sha256: res.sha256,
            duracaoMs: Date.now() - t0,
          },
          null,
          2,
        ),
      );
    } finally {
      const p = await getSiplaniaReadOnlyPool();
      if (p) await p.end().catch(() => {});
    }
    return;
  }

  try {
    const result = await executarSyncNoturnoLv2OcrBackup({
      dryRun,
      forceAllowOutsideNightWindow: allowDaytime,
      onlyBlock,
      maxBlocks,
      pauseMs: dryRun ? 0 : 500,
    });
    console.log(JSON.stringify(result, null, 2));
  } finally {
    const p = await getSiplaniaReadOnlyPool();
    if (p) await p.end().catch(() => {});
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
