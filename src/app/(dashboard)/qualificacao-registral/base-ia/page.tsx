import { redirect } from 'next/navigation';
import { BaseJuridicaIaClient } from '@/components/qualificacao-registral/BaseJuridicaIaClient';
import {
  garantirSeedBaseFiorixIa,
  listarNormasFiorixIa,
  obterEstatisticasFiorixIa,
} from '@/lib/qualificacao-registral/fiorix-ia-engine';
import { canCurarModelosNota } from '@/lib/qualificacao-registral/modelos-nota-server';
import {
  QualificacaoAccessError,
  requireQualificacaoAccess,
} from '@/lib/qualificacao-registral/permissions';

export const dynamic = 'force-dynamic';

export default async function BaseJuridicaIaPage() {
  let ctx;
  try {
    ctx = await requireQualificacaoAccess('/qualificacao-registral/base-ia');
  } catch (err) {
    if (err instanceof QualificacaoAccessError && err.status === 401) {
      redirect('/login');
    }
    const msg =
      err instanceof Error
        ? err.message
        : 'Acesso negado à Base Jurídica IA.';
    return (
      <div className="mx-auto max-w-xl p-8">
        <div className="rounded-2xl border border-rose-300 bg-rose-50 p-6 text-rose-900 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200">
          <h1 className="text-lg font-bold">Acesso Restrito</h1>
          <p className="mt-2 text-sm">{msg}</p>
        </div>
      </div>
    );
  }

  await garantirSeedBaseFiorixIa();
  const [stats, normas] = await Promise.all([
    obterEstatisticasFiorixIa(),
    listarNormasFiorixIa(),
  ]);

  return (
    <BaseJuridicaIaClient
      statsIniciais={stats}
      normasIniciais={normas}
      canSincronizar={canCurarModelosNota(ctx)}
    />
  );
}
