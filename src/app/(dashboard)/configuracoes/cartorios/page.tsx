import { auth } from '@/auth';
import { redirect } from 'next/navigation';

/**
 * Rota legada mantida apenas para compatibilidade com favoritos e inventário RBAC.
 * A gestão oficial multi-tenant de cartórios fica unificada em /master/tenants.
 */
export default async function CartoriosConfigPage() {
  const session = await auth();
  if (!session?.user?.role || session.user.role !== 'MASTER') {
    redirect('/dashboard');
  }
  redirect('/master/tenants');
}
