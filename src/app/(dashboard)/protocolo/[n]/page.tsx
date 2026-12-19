import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { isRedirectError } from 'next/dist/client/components/redirect';
import { requireAuth } from '@/lib/auth-helpers';
import { isRouteAllowedForUser } from '@/lib/nav-permissions/service';
import { loadProtocoloFicha, parseProtocoloNumber } from '@/lib/fichas/protocolo-service';
import { ProtocoloFichaClient } from '@/components/fichas/ProtocoloFichaClient';

export const dynamic = 'force-dynamic';

export function generateMetadata({ params }: { params: { n: string } }): Metadata {
  const prot = parseProtocoloNumber(params.n);
  return {
    title: prot ? `Protocolo ${prot} • Ficha Unificada | FIORIX` : 'Ficha do Protocolo | FIORIX',
    description:
      'Ficha unificada do protocolo com trajetória, metas, tarefas, retornos, impressões, Cartório Virtual, Mapa Registral e REURB.',
  };
}

export default async function ProtocoloFichaPage({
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

  const protocoloNum = parseProtocoloNumber(params.n);
  if (!protocoloNum) {
    redirect('/trajetoria-titulo');
  }

  const allowed = await isRouteAllowedForUser(`/protocolo/${protocoloNum}`, {
    id: user.id,
    role: String(user.role || 'USER'),
    tenantId: user.tenantId,
    departamento: (user as { departamento?: string | null }).departamento ?? null,
  });

  if (!allowed) {
    redirect('/sem-acesso');
  }

  const initialData = await loadProtocoloFicha(user.tenantId, protocoloNum);

  return (
    <ProtocoloFichaClient
      initialData={initialData}
      initialTab={typeof searchParams?.aba === 'string' ? searchParams.aba : undefined}
    />
  );
}
