import React from 'react';
import { prisma } from '@/lib/prisma';
import { redirect } from 'next/navigation';
import { isRedirectError } from 'next/dist/client/components/redirect';
import { requireAuth } from '@/lib/auth-helpers';
import {
  getAllowedCatalogItemsForUser,
  getFirstAllowedRouteForUser,
  isRouteAllowedForUser,
} from '@/lib/nav-permissions/service';
import { loadMinhaMesaData } from '@/lib/minha-mesa/service';
import { MinhaMesaClient } from '@/components/minha-mesa/MinhaMesaClient';

export const dynamic = 'force-dynamic';

export default async function Dashboard({
  searchParams,
}: {
  searchParams: { [key: string]: string | string[] | undefined };
}) {
  let user;
  try {
    user = await requireAuth();
  } catch (err) {
    if (isRedirectError(err)) throw err;
    redirect('/login');
  }

  if (!user || !user.tenantId) {
    redirect('/login');
  }
  const tenantId = user.tenantId;

  let resolvedRole = String(user.role || 'USER');
  let resolvedTenantId = tenantId;
  let resolvedDepartamento: string | null =
    (user as { departamento?: string | null }).departamento ?? null;

  if (user.role !== 'MASTER') {
    try {
      const dbUser = await prisma.user.findUnique({
        where: { id: user.id },
        select: { role: true, tenantId: true, departamento: true },
      });
      if (dbUser) {
        resolvedRole = String(dbUser.role || resolvedRole);
        resolvedTenantId = dbUser.tenantId || resolvedTenantId;
        resolvedDepartamento = dbUser.departamento ?? resolvedDepartamento;
      }
    } catch {}

    const ctx = {
      id: user.id,
      role: resolvedRole,
      tenantId: resolvedTenantId,
      departamento: resolvedDepartamento,
    };
    const canAccessInicio = await isRouteAllowedForUser('/dashboard', ctx);
    if (!canAccessInicio) {
      const fallbackRoute = await getFirstAllowedRouteForUser(ctx);
      if (fallbackRoute && fallbackRoute !== '/dashboard') {
        redirect(fallbackRoute);
      }
    }
  }

  const normalizedUser = {
    ...user,
    role: resolvedRole,
    tenantId: resolvedTenantId,
    departamento: resolvedDepartamento ?? undefined,
  };

  const { items: allowedItems } = await getAllowedCatalogItemsForUser(normalizedUser);
  const snapshot = await loadMinhaMesaData(normalizedUser, allowedItems);

  const rawSyncError = searchParams?.syncError;
  const syncError = Array.isArray(rawSyncError) ? rawSyncError[0] : rawSyncError;

  const rawSynced = searchParams?.synced;
  const syncedCount = Array.isArray(rawSynced) ? rawSynced[0] : rawSynced;

  return (
    <MinhaMesaClient
      snapshot={snapshot}
      syncError={syncError}
      syncedCount={syncedCount}
    />
  );
}
