import { redirect } from 'next/navigation';
import { isRedirectError } from 'next/dist/client/components/redirect';
import type { Metadata } from 'next';
import { requireRole } from '@/lib/auth-helpers';
import { loadInfraBriefingDashboard } from '@/lib/infra-briefing/store';
import { getAllowedCatalogItemsForUser } from '@/lib/nav-permissions/service';
import { getVisibleInfraHubTabs } from '@/lib/infra-hub/navigation';
import { InfraHubTabs } from '@/components/operacoes/InfraHubTabs';
import { BriefingMatinalClient } from '@/components/operacoes/BriefingMatinalClient';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Briefing Matinal da Infraestrutura — SRVSQL · SRVFILES · SRVSIPLANIA | FIORIX',
  description:
    'Briefing diário consolidado às 07:15 BRT com saúde de SQL Server, WebRI IIS, SrvFiles/Connector e Portal SiplanIA / PostgreSQL.',
};

export default async function BriefingMatinalPage() {
  let user;
  try {
    user = await requireRole('MASTER', 'ADMIN', 'SUBSTITUTO', 'VISITANTE');
  } catch (err) {
    if (isRedirectError(err)) throw err;
    redirect('/dashboard');
  }

  if (!user || !user.tenantId) {
    redirect('/dashboard');
  }

  const [initialData, nav] = await Promise.all([
    loadInfraBriefingDashboard(user.tenantId),
    getAllowedCatalogItemsForUser(user).catch(() => ({
      allowedItemIds: [] as string[],
      items: [],
      enabled: false,
    })),
  ]);

  const infraTabs = getVisibleInfraHubTabs({
    role: user.role,
    allowedItemIds: nav.allowedItemIds,
    enabled: nav.enabled,
  });

  return (
    <div className="min-h-screen bg-[#060911]">
      <div className="max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8 pt-4">
        <InfraHubTabs activeTab="briefing" tabs={infraTabs} />
      </div>
      <BriefingMatinalClient
        initialData={initialData}
        userName={user.name || 'Administrador'}
        userRole={user.role || 'ADMIN'}
      />
    </div>
  );
}
