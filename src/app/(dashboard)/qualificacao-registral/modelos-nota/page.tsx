import { redirect } from 'next/navigation';
import { ModelosNotaClient } from '@/components/qualificacao-registral/ModelosNotaClient';
import {
  canCurarModelosNota,
  listarModelosNotaTenant,
} from '@/lib/qualificacao-registral/modelos-nota-server';
import {
  QualificacaoAccessError,
  requireQualificacaoAccess,
} from '@/lib/qualificacao-registral/permissions';
import { listarNormasRadarQualificacao } from '@/lib/qualificacao-registral/radar-bridge';

export const dynamic = 'force-dynamic';

export default async function ModelosNotaPage() {
  let ctx;
  try {
    ctx = await requireQualificacaoAccess('/qualificacao-registral/modelos-nota');
  } catch (err) {
    if (err instanceof QualificacaoAccessError && err.status === 401) {
      redirect('/login');
    }
    const msg =
      err instanceof Error
        ? err.message
        : 'Acesso negado à Biblioteca de Modelos de Nota Devolutiva.';
    return (
      <div className="mx-auto max-w-xl p-8">
        <div className="rounded-2xl border border-rose-300 bg-rose-50 p-6 text-rose-900 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200">
          <h1 className="text-lg font-bold">Acesso Restrito</h1>
          <p className="mt-2 text-sm">{msg}</p>
        </div>
      </div>
    );
  }

  const [modelos, normasRadar] = await Promise.all([
    listarModelosNotaTenant(ctx.tenantId, { incluirArquivados: true }),
    listarNormasRadarQualificacao(),
  ]);

  return (
    <ModelosNotaClient
      modelosIniciais={modelos}
      normasRadar={normasRadar}
      canCurar={canCurarModelosNota(ctx)}
    />
  );
}
