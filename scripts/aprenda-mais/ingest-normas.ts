/**
 * Script de ingestão oficial das normas do Aprenda Mais (SPEC §9.4 & §10.3).
 *
 * Modos:
 *   --dry-run  (padrão: apenas coleta, divide em dispositivos e relata sem gravar no banco)
 *   --apply    (persiste no Neon; requer ALLOW_APRENDA_MAIS_APPLY=neon via with-neon-env.ps1)
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { prisma } from '../../src/lib/prisma';
import {
  RADAR_OFFICIAL_SOURCES,
  runNormativeRadarSync,
  type RadarSyncReport,
} from '../../src/lib/aprenda-mais/normativeRadar';

function hasFlag(argv: string[], flag: string): boolean {
  return argv.includes(flag);
}

async function ensureTemaNormaLinks(dryRun: boolean) {
  if (dryRun) return 0;

  const temas = await prisma.aprendaMaisTema.findMany({
    where: { slug: 'reforma-tributaria-jan-2027' },
    select: { id: true },
  });
  if (temas.length === 0) return 0;

  let linked = 0;
  for (const src of RADAR_OFFICIAL_SOURCES) {
    if (src.vincularAoTemaSlug !== 'reforma-tributaria-jan-2027') continue;
    const norma = await prisma.aprendaMaisNorma.findUnique({
      where: {
        tipo_numero_ano_orgao: {
          tipo: src.tipo,
          numero: src.numero,
          ano: src.ano,
          orgao: src.orgao,
        },
      },
      select: { id: true, textoIntegral: true },
    });
    if (!norma || norma.textoIntegral.trim().length === 0) continue;

    for (const tema of temas) {
      await prisma.aprendaMaisTemaNorma.upsert({
        where: {
          temaId_normaId: {
            temaId: tema.id,
            normaId: norma.id,
          },
        },
        update: { modulosChave: src.modulosChave ?? [] },
        create: {
          temaId: tema.id,
          normaId: norma.id,
          modulosChave: src.modulosChave ?? [],
        },
      });
      linked += 1;
    }
  }
  return linked;
}

function buildCargaMarkdownReport(report: RadarSyncReport, linksCount: number): string {
  const lines: string[] = [
    '# Carga Oficial de Normas — FIORIX › Aprenda Mais',
    '',
    `- **Última execução:** ${report.finalizadoEm} (${report.dryRun ? 'DRY-RUN' : 'APLICADA NO NEON'})`,
    `- **Resumo:** ${report.novas} nova(s) · ${report.alteradas} alterada(s) · ${report.inalteradas} inalterada(s) · ${report.bloqueadas} bloqueada(s) · ${report.erros} erro(s)`,
    `- **Total de dispositivos indexados na coleta:** ${report.totalDispositivos}`,
    `- **Vínculos confirmados com o Tema 1:** ${linksCount}`,
    '',
    '## Fontes Oficiais Consultadas (Allowlist HTTPS)',
    '',
    '| Chave | Norma | URL | Resultado | Dispositivos | Versão | Charset | Observação |',
    '|---|---|---|---|---:|---:|---|---|',
  ];

  for (const item of report.items) {
    lines.push(
      `| \`${item.key}\` | ${item.titulo} | ${item.fonteUrl} | **${item.outcome}** | ${item.dispositivosCount} | ${item.versao ?? '—'} | ${item.charset ?? '—'} | ${item.detail ?? 'OK (status A_VALIDAR)'} |`
    );
  }

  lines.push(
    '',
    '## Fila para Inclusão e Curadoria Manual (sem URL oficial automática confirmada)',
    '',
    '| Referência | Órgão | Motivo |',
    '|---|---|---|'
  );
  for (const m of report.manualQueue) {
    lines.push(`| ${m.referencia} | ${m.orgao} | ${m.motivo} |`);
  }

  lines.push(
    '',
    '> Todas as normas carregadas permanecem com selo **`A_VALIDAR`** até conferência humana explícita pelo perfil `MASTER` em `/aprenda-mais/radar`.'
  );

  return `${lines.join('\n')}\n`;
}

async function main() {
  const argv = process.argv.slice(2);
  const applyMode = hasFlag(argv, '--apply');
  const dryRun = !applyMode;

  if (applyMode && process.env.ALLOW_APRENDA_MAIS_APPLY !== 'neon') {
    console.error('ABORTADO: execute --apply exclusivamente via scripts/aprenda-mais/with-neon-env.ps1.');
    process.exit(1);
  }

  const report = await runNormativeRadarSync({ dryRun });
  const linksCount = await ensureTemaNormaLinks(dryRun);

  if (applyMode) {
    const outPath = path.resolve(process.cwd(), 'docs/aprenda-mais/CARGA_NORMAS.md');
    await fs.writeFile(outPath, buildCargaMarkdownReport(report, linksCount), 'utf8');
  }

  console.log(
    JSON.stringify(
      {
        status: 'OK',
        mode: dryRun ? 'DRY_RUN' : 'APPLY',
        novas: report.novas,
        alteradas: report.alteradas,
        inalteradas: report.inalteradas,
        bloqueadas: report.bloqueadas,
        erros: report.erros,
        totalDispositivos: report.totalDispositivos,
        linksTema1: linksCount,
        items: report.items,
      },
      null,
      2
    )
  );
}

main()
  .catch((err) => {
    console.error('INGEST_NORMAS_ERROR:', err instanceof Error ? err.message : String(err));
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
