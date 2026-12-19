import { redirect } from 'next/navigation';
import { isRedirectError } from 'next/dist/client/components/redirect';
import type { Metadata } from 'next';
import { requireRole } from '@/lib/auth-helpers';
import { loadSrvsqlPerformanceSnapshot } from '@/lib/srvsql-performance/store';
import { PerformanceSrvsqlClient } from '@/components/operacoes/PerformanceSrvsqlClient';
import { parseValidTab } from '@/lib/navigation/url-sync';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Performance do SRVSQL — WEBRI · SQL Server · Serviços do Windows | FIORIX',
  description:
    'Monitoramento, diagnóstico com evidências, cadeias de bloqueio SQL Server, métricas do Windows e dossiê para a SIPLAN.',
};

interface PageProps {
  searchParams?:
    | Promise<Record<string, string | string[] | undefined>>
    | Record<string, string | string[] | undefined>;
}

export default async function PerformanceSrvsqlPage({ searchParams }: PageProps) {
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

  const initialSnapshot = await loadSrvsqlPerformanceSnapshot(
    user.tenantId,
    'LIVE_OR_REAL',
    '30m',
  );

  const sp = searchParams ? await Promise.resolve(searchParams) : {};
  const initialTab = parseValidTab(
    sp.tab,
    ['visao_geral', 'sql_bloqueios', 'servicos', 'incidentes', 'coleta_acesso'] as const,
    'visao_geral'
  );

  return (
    <PerformanceSrvsqlClient
      initialSnapshot={initialSnapshot}
      initialTab={initialTab}
      userName={user.name || 'Administrador'}
      userRole={user.role || 'ADMIN'}
    />
  );
}

