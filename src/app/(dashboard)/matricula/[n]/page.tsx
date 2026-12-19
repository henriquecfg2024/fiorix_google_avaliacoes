import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { isRedirectError } from 'next/dist/client/components/redirect';
import { requireAuth } from '@/lib/auth-helpers';
import { isRouteAllowedForUser } from '@/lib/nav-permissions/service';
import { loadMatriculaFicha, parseMatriculaNumber } from '@/lib/fichas/matricula-service';
import { MatriculaFichaClient } from '@/components/fichas/MatriculaFichaClient';

export const dynamic = 'force-dynamic';

export function generateMetadata({ params }: { params: { n: string } }): Metadata {
  const mat = parseMatriculaNumber(params.n);
  return {
    title: mat ? `Matrícula ${mat} • Ficha Unificada | FIORIX` : 'Ficha da Matrícula | FIORIX',
    description:
      'Ficha unificada da matrícula com manifestações, Mapa Registral, REURB, Cartório Virtual, impressões e protocolos vinculados.',
  };
}

export default async function MatriculaFichaPage({
  params,
  searchParams,
}: {
  params: { n: string };
  searchParams?: { aba?: string };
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

  const matriculaNum = parseMatriculaNumber(params.n);
  if (!matriculaNum) {
    redirect('/gestao-documental/pesquisa');
  }

  const allowed = await isRouteAllowedForUser(`/matricula/${matriculaNum}`, {
    id: user.id,
    role: String(user.role || 'USER'),
    tenantId: user.tenantId,
    departamento: (user as { departamento?: string | null }).departamento ?? null,
  });

  if (!allowed) {
    redirect('/sem-acesso');
  }

  const initialData = await loadMatriculaFicha(user.tenantId, matriculaNum);

  return (
    <MatriculaFichaClient
      initialData={initialData}
      initialTab={typeof searchParams?.aba === 'string' ? searchParams.aba : undefined}
    />
  );
}
