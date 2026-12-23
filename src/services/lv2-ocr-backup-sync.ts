import { logger } from '../utils/logger.js';
import {
  exportarBlocoLv2CompactadoReadOnly,
  isJanelaNoturnaSegura,
  listarBlocosParaBackupLv2ReadOnly,
  type Lv2OcrBackupManifestV1,
} from '../db/lv2-ocr-backup-exporter.js';
import { postLv2OcrBackupAction, uploadBinaryToSignedUrl } from './api.js';
import { runtimeDirective } from './runtime-directive.js';

export interface Lv2OcrBackupSyncResult {
  skipped: boolean;
  reason?: string;
  interrompidoCedo?: boolean;
  blocosProcessados: number;
  blocosComErro: number;
  matriculasEnviadas: number;
  paginasEnviadas: number;
  bytesGzipEnviados: number;
  duracaoMs: number;
}

let inFlight = false;

function recalcManifestTotals(manifest: Lv2OcrBackupManifestV1): Lv2OcrBackupManifestV1 {
  let totalMatriculas = 0;
  let totalPaginas = 0;
  let totalBytesRaw = 0;
  let totalBytesGzip = 0;
  for (const b of Object.values(manifest.blocos)) {
    totalMatriculas += b.count;
    totalPaginas += b.paginas;
    totalBytesRaw += b.bytesRaw;
    totalBytesGzip += b.bytesGzip;
  }
  return {
    ...manifest,
    updatedAt: new Date().toISOString(),
    totalMatriculas,
    totalPaginas,
    totalBytesRaw,
    totalBytesGzip,
  };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function emptyManifest(): Lv2OcrBackupManifestV1 {
  return {
    schemaVersion: 1,
    updatedAt: new Date().toISOString(),
    lastFullScanAt: null,
    lastIncrementalAt: null,
    totalMatriculas: 0,
    totalPaginas: 0,
    totalBytesRaw: 0,
    totalBytesGzip: 0,
    blocos: {},
  };
}

/**
 * Executa o sync noturno 100% somente leitura dos textos OCR LV2 (sem `ocr_posicoes_json`)
 * para o bucket privado `fiorix-lv2-ocr-backup` no Supabase Storage (Opção 1 · US$ 0,00/mês).
 *
 * Em caso de interrupção, retoma exatamente do último bloco salvo no manifesto.
 */
export async function executarSyncNoturnoLv2OcrBackup(options?: {
  forceAllowOutsideNightWindow?: boolean;
  maxBlocks?: number;
  onlyBlock?: number;
  pauseMs?: number;
  dryRun?: boolean;
}): Promise<Lv2OcrBackupSyncResult> {
  const startedAt = Date.now();
  if (inFlight) {
    return {
      skipped: true,
      reason: 'SYNC_JA_EM_ANDAMENTO',
      blocosProcessados: 0,
      blocosComErro: 0,
      matriculasEnviadas: 0,
      paginasEnviadas: 0,
      bytesGzipEnviados: 0,
      duracaoMs: 0,
    };
  }

  if (!options?.forceAllowOutsideNightWindow && !isJanelaNoturnaSegura()) {
    return {
      skipped: true,
      reason: 'FORA_JANELA_NOTURNA_21H_06H40',
      blocosProcessados: 0,
      blocosComErro: 0,
      matriculasEnviadas: 0,
      paginasEnviadas: 0,
      bytesGzipEnviados: 0,
      duracaoMs: 0,
    };
  }

  if (!options?.dryRun && runtimeDirective.isPaused()) {
    return {
      skipped: true,
      reason: 'CONNECTOR_PAUSADO',
      blocosProcessados: 0,
      blocosComErro: 0,
      matriculasEnviadas: 0,
      paginasEnviadas: 0,
      bytesGzipEnviados: 0,
      duracaoMs: 0,
    };
  }

  inFlight = true;
  const pauseMs = Math.max(0, Math.min(5000, Math.trunc(options?.pauseMs ?? 500)));
  let blocosProcessados = 0;
  let blocosComErro = 0;
  let matriculasEnviadas = 0;
  let paginasEnviadas = 0;
  let bytesGzipEnviados = 0;

  try {
    let manifest: Lv2OcrBackupManifestV1 = emptyManifest();
    let mode: 'incremental' | 'initial_or_resume' = 'initial_or_resume';

    if (!options?.dryRun) {
      const mRes = await postLv2OcrBackupAction({ action: 'get_manifest' });
      if (mRes?.manifest && typeof mRes.manifest === 'object') {
        manifest = {
          ...emptyManifest(),
          ...(mRes.manifest as Lv2OcrBackupManifestV1),
          blocos: ((mRes.manifest as Lv2OcrBackupManifestV1).blocos ?? {}),
        };
      }
    }

    let blocosAlvo: number[];
    if (typeof options?.onlyBlock === 'number' && Number.isFinite(options.onlyBlock)) {
      blocosAlvo = [options.onlyBlock];
    } else if (manifest.lastFullScanAt) {
      mode = 'incremental';
      // Janela de segurança de 24h atrás do último sync incremental/full
      const baseMs = Date.parse(manifest.lastIncrementalAt || manifest.lastFullScanAt);
      const sinceIso = Number.isFinite(baseMs)
        ? new Date(baseMs - 24 * 60 * 60 * 1000).toISOString()
        : null;
      blocosAlvo = await listarBlocosParaBackupLv2ReadOnly({
        sinceIso,
        manifest,
        maxBlocks: options?.maxBlocks ?? 100,
      });
    } else {
      mode = 'initial_or_resume';
      blocosAlvo = await listarBlocosParaBackupLv2ReadOnly({
        sinceIso: null,
        manifest,
        maxBlocks: options?.maxBlocks ?? 300,
      });
    }

    logger.info(
      `LV2_OCR_BACKUP: Iniciando (${options?.dryRun ? 'DRY-RUN' : mode}) · ${blocosAlvo.length} bloco(s) na fila.`,
    );

    let unsavedCount = 0;
    let interrompidoCedo = false;
    for (const blocoInicio of blocosAlvo) {
      if (!options?.forceAllowOutsideNightWindow && !isJanelaNoturnaSegura()) {
        interrompidoCedo = true;
        logger.info('LV2_OCR_BACKUP: Janela noturna encerrada (06:40 BRT); pausando para retomada na próxima madrugada.');
        break;
      }
      if (!options?.dryRun && runtimeDirective.isPaused()) {
        interrompidoCedo = true;
        logger.info('LV2_OCR_BACKUP: Connector pausado pelo operador; encerrando ciclo com segurança.');
        break;
      }

      try {
        const payload = await exportarBlocoLv2CompactadoReadOnly(blocoInicio);
        blocosProcessados += 1;
        matriculasEnviadas += payload.count;
        paginasEnviadas += payload.paginas;
        bytesGzipEnviados += payload.bytesGzip;

        if (!options?.dryRun && payload.count > 0) {
          const prep = await postLv2OcrBackupAction({
            action: 'prepare_block_upload',
            bloco: payload.bloco,
            sizeBytes: payload.bytesGzip,
          });
          const signedUrl = typeof prep?.signedUploadUrl === 'string' ? prep.signedUploadUrl : '';
          if (!signedUrl) {
            throw new Error(`Signed URL ausente para bloco ${payload.bloco}`);
          }
          await uploadBinaryToSignedUrl(signedUrl, payload.bufferGzip, 'application/gzip');
          manifest.blocos[payload.bloco] = {
            count: payload.count,
            paginas: payload.paginas,
            bytesRaw: payload.bytesRaw,
            bytesGzip: payload.bytesGzip,
            sha256: payload.sha256,
            updatedAt: new Date().toISOString(),
          };
          unsavedCount += 1;
          if (unsavedCount >= 10) {
            manifest = recalcManifestTotals(manifest);
            await postLv2OcrBackupAction({ action: 'commit_manifest', manifest });
            unsavedCount = 0;
          }
        }
      } catch (err: any) {
        blocosComErro += 1;
        logger.warn(`LV2_OCR_BACKUP: Falha no bloco ${blocoInicio}: ${err?.message || err}`);
      }

      if (pauseMs > 0) {
        await sleep(pauseMs);
      }
    }

    if (!options?.dryRun && (unsavedCount > 0 || (blocosComErro === 0 && !interrompidoCedo && blocosAlvo.length >= 0))) {
      const nowIso = new Date().toISOString();
      if (
        !interrompidoCedo &&
        blocosComErro === 0 &&
        typeof options?.onlyBlock !== 'number' &&
        !options?.maxBlocks &&
        blocosAlvo.length < 300
      ) {
        if (mode === 'initial_or_resume') manifest.lastFullScanAt = nowIso;
        manifest.lastIncrementalAt = nowIso;
      }
      manifest = recalcManifestTotals(manifest);
      await postLv2OcrBackupAction({ action: 'commit_manifest', manifest });
    }

    const duracaoMs = Date.now() - startedAt;
    logger.info(
      `LV2_OCR_BACKUP: Finalizado em ${duracaoMs} ms · blocos=${blocosProcessados} (erros=${blocosComErro}, interrompido=${interrompidoCedo}) · mats=${matriculasEnviadas} · pags=${paginasEnviadas} · gzip=${(bytesGzipEnviados / (1024 * 1024)).toFixed(2)} MB.`,
    );

    return {
      skipped: false,
      interrompidoCedo,
      blocosProcessados,
      blocosComErro,
      matriculasEnviadas,
      paginasEnviadas,
      bytesGzipEnviados,
      duracaoMs,
    };
  } finally {
    inFlight = false;
  }
}
