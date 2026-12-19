import { redirect } from 'next/navigation';
import { requireAuth } from '@/lib/auth-helpers';
import { prisma } from '@/lib/prisma';
import { getAllowedCatalogItemsForUser } from '@/lib/nav-permissions/service';
import { resolveInfraHubTargetHref } from '@/lib/infra-hub/navigation';

export const dynamic = 'force-dynamic';

interface PageProps {
  searchParams?:
    | Promise<Record<string, string | string[] | undefined>>
    | Record<string, string | string[] | undefined>;
}

export default async function CentralInfraestruturaPage({ searchParams }: PageProps) {
  let authUser;
  try {
    authUser = await requireAuth();
  } catch {
    redirect('/login');
  }

  const sp = searchParams ? await Promise.resolve(searchParams) : {};
  const rawTab = Array.isArray(sp.tab) ? sp.tab[0] : sp.tab;
  const rawAba = Array.isArray(sp.aba) ? sp.aba[0] : sp.aba;
  const requestedTab = (rawTab || rawAba || '').trim().toLowerCase() || null;

  let effectiveRole = String(authUser.role || 'USER').toUpperCase();
  if (requestedTab === 'memorial' && effectiveRole === 'MASTER') {
    const dbUser = await prisma.user
      .findUnique({
        where: { id: authUser.id },
        select: { role: true },
      })
      .catch(() => null);
    if (!dbUser || String(dbUser.role).toUpperCase() !== 'MASTER') {
      effectiveRole = 'USER';
    }
  }

  const nav = await getAllowedCatalogItemsForUser(authUser).catch(() => ({
    allowedItemIds: [] as string[],
    items: [],
    enabled: false,
  }));

  const targetHref = resolveInfraHubTargetHref({
    requestedTab,
    role: effectiveRole,
    allowedItemIds: nav.allowedItemIds,
    enabled: nav.enabled,
  });

  redirect(targetHref || '/dashboard');
}
