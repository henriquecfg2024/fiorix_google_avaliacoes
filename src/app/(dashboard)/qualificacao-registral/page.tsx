import { redirect } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import { MesaQualificacaoClient } from '@/components/qualificacao-registral/MesaQualificacaoClient';
import {
  QualificacaoAccessError,
  requireQualificacaoAccess,
} from '@/lib/qualificacao-registral/permissions';
import { listarNormasRadarQualificacao } from '@/lib/qualificacao-registral/radar-bridge';

export const dynamic = 'force-dynamic';

export default async function QualificacaoRegistralPage() {
  let ctx;
  try {
    ctx = await requireQualificacaoAccess();
  } catch (err) {
    if (err instanceof QualificacaoAccessError && err.status === 401) {
      redirect('/login');
    }
    const msg =
      err instanceof Error
        ? err.message
        : 'Acesso negado à Mesa de Qualificação Registral.';
    return (
      <div className="mx-auto max-w-xl p-8">
        <div className="rounded-2xl border border-rose-300 bg-rose-50 p-6 text-rose-900 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200">
          <h1 className="text-lg font-bold">Acesso Restrito</h1>
          <p className="mt-2 text-sm">{msg}</p>
        </div>
      </div>
    );
  }

  let tenantNome = '7º RI São Paulo';
  try {
    const t = await prisma.tenant.findUnique({
      where: { id: ctx.tenantId },
      select: { name: true },
    });
    if (t?.name) tenantNome = t.name;
  } catch {
    // Mantém rótulo padrão resiliente
  }

  const normasIniciais = await listarNormasRadarQualificacao();

  return (
    <MesaQualificacaoClient
      tenantNome={tenantNome}
      currentUserId={ctx.user.id}
      papelSistema={ctx.papelSistema}
      papelRegistral={ctx.papelRegistral}
      canHomologarGate={ctx.canHomologarGate}
      normasIniciais={normasIniciais}
    />
  );
}
