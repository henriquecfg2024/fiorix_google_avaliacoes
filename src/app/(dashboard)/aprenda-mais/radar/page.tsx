import React from 'react';
import { notFound, redirect } from 'next/navigation';
import { requireAuth, type AuthenticatedUser } from '@/lib/auth-helpers';
import {
  canWriteRadar,
} from '@/lib/aprenda-mais/access';
import { isAprendaMaisEnabledForRole } from '@/lib/aprenda-mais/feature-flags';
import {
  canUserAccessAprendaMais,
  canUserAccessAprendaMaisGestao,
} from '@/lib/aprenda-mais/http';
import { listGlobalNormas, listRecentSyncLogs } from '@/lib/aprenda-mais/normas';
import { RADAR_MANUAL_QUEUE_REFERENCES } from '@/lib/aprenda-mais/normativeRadar';
import { AprendaMaisAccessDenied } from '@/components/aprenda-mais/AprendaMaisAccessDenied';
import { AprendaMaisRadarClient } from '@/components/aprenda-mais/radar/AprendaMaisRadarClient';

export const dynamic = 'force-dynamic';

export default async function AprendaMaisRadarPage() {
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

  const [normas, syncLogs, canCurate] = await Promise.all([
    listGlobalNormas(),
    listRecentSyncLogs(10),
    canUserAccessAprendaMaisGestao(user),
  ]);

  return (
    <AprendaMaisRadarClient
      normas={normas.map((n) => ({
        id: n.id,
        tipo: n.tipo,
        numero: n.numero,
        ano: n.ano,
        orgao: n.orgao,
        esfera: n.esfera,
        titulo: n.titulo,
        ementa: n.ementa,
        dataPublicacao: n.dataPublicacao,
        fonteUrl: n.fonteUrl,
        status: n.status,
        dispositivosCount: n.dispositivosCount,
        versoes: n.versoes,
        temas: n.temas.map((t) => ({
          temaId: t.temaId,
          slug: t.slug,
          titulo: t.titulo,
        })),
      }))}
      syncLogs={syncLogs}
      manualQueue={[...RADAR_MANUAL_QUEUE_REFERENCES]}
      canCurate={canCurate}
      isMaster={canWriteRadar(user.role)}
    />
  );
}
