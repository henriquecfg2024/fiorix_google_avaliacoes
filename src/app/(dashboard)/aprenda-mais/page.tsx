import React from 'react';
import { notFound, redirect } from 'next/navigation';
import { requireAuth, type AuthenticatedUser } from '@/lib/auth-helpers';
import {
  canReadAllDepartments,
} from '@/lib/aprenda-mais/access';
import { isAprendaMaisEnabledForRole } from '@/lib/aprenda-mais/feature-flags';
import {
  canUserAccessAprendaMais,
  canUserAccessAprendaMaisGestao,
} from '@/lib/aprenda-mais/http';
import { listGlobalNormas } from '@/lib/aprenda-mais/normas';
import { loadHubDataForUser } from '@/lib/aprenda-mais/temas';
import { AprendaMaisAccessDenied } from '@/components/aprenda-mais/AprendaMaisAccessDenied';
import { AprendaMaisHubClient } from '@/components/aprenda-mais/hub/AprendaMaisHubClient';

export const dynamic = 'force-dynamic';

export default async function AprendaMaisHubPage() {
  let user: AuthenticatedUser;
  try {
    user = await requireAuth();
  } catch {
    redirect('/login');
  }

  if (!isAprendaMaisEnabledForRole(user.role)) {
    notFound();
  }

  if (!(await canUserAccessAprendaMais(user))) {
    return (
      <AprendaMaisAccessDenied
        backHref="/minha-conta"
        backLabel="Ir para Minha Conta"
        message="Você ainda não possui permissão concedida para acessar o hub Aprenda Mais. Solicite a liberação em Permissões de Menu."
      />
    );
  }

  const [hub, normas, canCurate] = await Promise.all([
    loadHubDataForUser({
      tenantId: user.tenantId,
      userId: user.id,
      role: String(user.role),
      userDepartamentoName: user.departamento,
      includeAllDepartments: false,
    }),
    listGlobalNormas(),
    canUserAccessAprendaMaisGestao(user),
  ]);

  return (
    <AprendaMaisHubClient
      initialHub={hub}
      initialNormas={normas.map((n) => ({
        id: n.id,
        titulo: n.titulo,
        orgao: n.orgao,
        esfera: n.esfera,
        ementa: n.ementa,
        status: n.status,
        fonteUrl: n.fonteUrl,
        dataPublicacao: n.dataPublicacao,
      }))}
      canCurate={canCurate}
      canCrossDepartments={canReadAllDepartments(user.role)}
    />
  );
}
