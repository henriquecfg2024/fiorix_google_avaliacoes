import { redirect } from 'next/navigation';
import { auth } from '@/auth';
import { requireRole } from '@/lib/auth-helpers';
import {
  isNavPermissionsFeatureEnabled,
  isRouteAllowedForUser,
} from '@/lib/nav-permissions/service';
import { listarNomesDepartamentos } from '@/app/actions/departamentos';
import { listarPainelAtivacaoAcesso } from '@/lib/rh/ativacao-acesso-server';
import { AtivacaoAcessoClient } from '@/components/rh/AtivacaoAcessoClient';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Ativação de Acesso | Recursos Humanos | FIORIX',
};

export default async function AtivacaoAcessoPage() {
  const session = await auth();
  if (!session?.user) {
    redirect('/login');
  }

  let user;
  try {
    user = await requireRole('RH', 'ADMIN', 'MASTER');
  } catch {
    redirect('/dashboard');
  }

  if (isNavPermissionsFeatureEnabled() && String(user.role).toUpperCase() !== 'MASTER') {
    const allowed = await isRouteAllowedForUser('/sistema/pessoas/ativacao-acesso', {
      id: user.id,
      role: String(user.role),
      tenantId: user.tenantId,
      departamento: user.departamento ?? null,
    });
    if (!allowed) {
      return (
        <div className="mx-auto max-w-xl p-8">
          <div className="rounded-2xl border border-rose-300 bg-rose-50 p-6 text-rose-900 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200">
            <h1 className="text-lg font-bold">Acesso Restrito</h1>
            <p className="mt-2 text-sm">
              Você não possui permissão para acessar a Ativação de Acesso dos Colaboradores.
              Solicite liberação ao administrador em Permissões de Menu.
            </p>
          </div>
        </div>
      );
    }
  }

  const [painelInicial, departamentos] = await Promise.all([
    listarPainelAtivacaoAcesso(user),
    listarNomesDepartamentos().catch(() => [] as string[]),
  ]);

  return (
    <AtivacaoAcessoClient
      painelInicial={painelInicial}
      departamentos={departamentos}
    />
  );
}
