import { redirect } from 'next/navigation';
import { PainelOficialClient } from '@/components/qualificacao-registral/PainelOficialClient';
import { canGerenciarOutorgasRegistrais } from '@/lib/qualificacao-registral/outorgas-engine';
import { carregarOutorgasEProntidao } from '@/lib/qualificacao-registral/outorgas-server';
import { carregarPainelOficial } from '@/lib/qualificacao-registral/painel-oficial-server';
import {
  QualificacaoAccessError,
  canAcessarPainelOficial,
  requireQualificacaoAccess,
} from '@/lib/qualificacao-registral/permissions';

export const dynamic = 'force-dynamic';

export default async function PainelOficialPage() {
  let ctx;
  try {
    ctx = await requireQualificacaoAccess('/qualificacao-registral/painel-oficial');
  } catch (err) {
    if (err instanceof QualificacaoAccessError && err.status === 401) {
      redirect('/login');
    }
    const msg =
      err instanceof Error
        ? err.message
        : 'Acesso negado ao Painel do Oficial.';
    return (
      <div className="mx-auto max-w-xl p-8">
        <div className="rounded-2xl border border-rose-300 bg-rose-50 p-6 text-rose-900 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200">
          <h1 className="text-lg font-bold">Acesso Restrito</h1>
          <p className="mt-2 text-sm">{msg}</p>
        </div>
      </div>
    );
  }

  if (!canAcessarPainelOficial(ctx)) {
    return (
      <div className="mx-auto max-w-xl p-8">
        <div className="rounded-2xl border border-amber-300 bg-amber-50 p-6 text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
          <h1 className="text-lg font-bold">Acesso Restrito à Autoridade Registral</h1>
          <p className="mt-2 text-sm">
            O Painel do Oficial e o Relatório de Correição CGJ-SP exigem perfil{' '}
            <strong>MASTER</strong>, <strong>ADMIN</strong>, <strong>SUBSTITUTO</strong> ou
            outorga registral nominal ativa (Lei nº 8.935/1994, art. 20).
          </p>
        </div>
      </div>
    );
  }

  const [painelInicial, outorgasInicial] = await Promise.all([
    carregarPainelOficial({
      tenantId: ctx.tenantId,
      periodo: '30d',
    }),
    carregarOutorgasEProntidao(ctx.tenantId),
  ]);

  return (
    <PainelOficialClient
      painelInicial={painelInicial}
      outorgasInicial={outorgasInicial}
      podeGerenciarOutorgas={canGerenciarOutorgasRegistrais(ctx)}
      currentUserId={ctx.user.id}
      papelSistema={ctx.papelSistema}
      papelRegistral={ctx.papelRegistral}
      canHomologarGate={ctx.canHomologarGate}
    />
  );
}
