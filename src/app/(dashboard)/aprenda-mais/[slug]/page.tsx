import React from 'react';
import { notFound, redirect } from 'next/navigation';
import { requireAuth, type AuthenticatedUser } from '@/lib/auth-helpers';
import { isAprendaMaisEnabledForRole } from '@/lib/aprenda-mais/feature-flags';
import {
  canUserAccessAprendaMais,
  canUserAccessAprendaMaisGestao,
} from '@/lib/aprenda-mais/http';
import { loadTemaDetailForUser } from '@/lib/aprenda-mais/temas';
import { AprendaMaisAccessDenied } from '@/components/aprenda-mais/AprendaMaisAccessDenied';
import { AprendaMaisTemaClient } from '@/components/aprenda-mais/tema/AprendaMaisTemaClient';

export const dynamic = 'force-dynamic';

export default async function AprendaMaisTemaPage({
  params,
}: {
  params: { slug: string };
}) {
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
      />
    );
  }

  const [detail, canCurate] = await Promise.all([
    loadTemaDetailForUser({
      tenantId: user.tenantId,
      slug: params.slug,
      userId: user.id,
      role: String(user.role),
      userDepartamentoName: user.departamento,
    }),
    canUserAccessAprendaMaisGestao(user),
  ]);

  if (!detail.found) {
    notFound();
  }

  if (detail.forbidden) {
    return (
      <AprendaMaisAccessDenied
        backHref="/aprenda-mais"
        backLabel="Voltar ao Aprenda Mais"
        message="Este tema é restrito a outro departamento ou ainda está em revisão interna."
      />
    );
  }

  return (
    <AprendaMaisTemaClient
      tema={{
        ...detail.tema,
        normas: detail.tema.normas.map((n) => ({
          id: n.id,
          titulo: n.titulo,
          orgao: n.orgao,
          ementa: n.ementa,
          fonteUrl: n.fonteUrl,
          status: n.status,
          atualizadoEm: n.atualizadoEm,
          modulosChave: n.modulosChave,
          dispositivosCount: n.dispositivosCount,
          versoes: n.versoes,
        })),
      }}
      taxRates={detail.taxRates}
      canCurate={canCurate}
    />
  );
}
