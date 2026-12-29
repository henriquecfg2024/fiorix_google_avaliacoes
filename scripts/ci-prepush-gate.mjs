#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

const STEPS = [
  { label: 'Higiene, segredos e workflows', script: 'ci:hygiene' },
  { label: 'TypeScript typecheck', script: 'typecheck' },
  { label: 'ESLint de segurança (--max-warnings=0)', script: 'lint:security' },
  { label: 'Suítes de segurança, autorização e inventário de rotas', script: 'test:security' },
];

const totalStart = Date.now();
console.log('[ci:prepush] Iniciando gate preventivo FIORIX (sem next build)...');

for (let i = 0; i < STEPS.length; i += 1) {
  const step = STEPS[i];
  const stepStart = Date.now();
  console.log(`\n[ci:prepush] (${i + 1}/${STEPS.length}) ${step.label} — npm run ${step.script}`);

  const result = spawnSync('npm', ['run', step.script], {
    cwd: repoRoot,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });

  const elapsedSec = ((Date.now() - stepStart) / 1000).toFixed(1);

  if (result.error) {
    console.error(`\n[ci:prepush] FALHOU ao executar npm run ${step.script}: ${result.error.message}`);
    process.exit(1);
  }

  if (result.status !== 0) {
    console.error(`\n[ci:prepush] FALHOU na etapa "${step.label}" (${elapsedSec}s). Push bloqueado até correção.`);
    process.exit(result.status ?? 1);
  }

  console.log(`[ci:prepush] OK: ${step.script} (${elapsedSec}s)`);
}

const totalSec = ((Date.now() - totalStart) / 1000).toFixed(1);
console.log(`\n[ci:prepush] APROVADO: todas as ${STEPS.length} etapas passaram em ${totalSec}s.`);
