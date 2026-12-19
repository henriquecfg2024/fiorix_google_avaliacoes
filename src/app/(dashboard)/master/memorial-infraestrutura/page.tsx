import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ShieldCheck } from 'lucide-react';
import { requireAuth } from '@/lib/auth-helpers';
import { prisma } from '@/lib/prisma';
import { getMemorialInfraSnapshot } from '@/lib/memorial-infraestrutura/store';
import { MemorialInfraestruturaClient } from '@/components/operacoes/MemorialInfraestruturaClient';
import { BotaoVoltarTelaAnterior } from '@/components/ui/BotaoVoltarTelaAnterior';
import { parseValidTab } from '@/lib/navigation/url-sync';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Memorial dos Servidores 7º RI (Exclusivo MASTER) | FIORIX',
  description:
    'Documentação contínua, governança e métricas Antes vs. Depois dos servidores SRVSQL, SRVFILES e SRVSIPLANIA.',
};

interface PageProps {
  searchParams?:
    | Promise<Record<string, string | string[] | undefined>>
    | Record<string, string | string[] | undefined>;
}

export default async function MemorialInfraestruturaPage({ searchParams }: PageProps) {
  let sessionUser;
  try {
    sessionUser = await requireAuth();
  } catch {
    redirect('/login');
  }

  const dbUser = await prisma.user.findUnique({
    where: { id: sessionUser.id },
    select: { id: true, role: true, tenantId: true, name: true, email: true },
  });

  if (!dbUser || dbUser.role !== 'MASTER' || sessionUser.role !== 'MASTER') {
    redirect('/dashboard');
  }

  const effectiveTenantId = sessionUser.tenantId || dbUser.tenantId;
  const snapshot = await getMemorialInfraSnapshot(effectiveTenantId);
  const masterName = dbUser.name || dbUser.email || 'MASTER';
  const sp = searchParams ? await Promise.resolve(searchParams) : {};
  const initialTab = parseValidTab(
    sp.tab,
    ['timeline', 'comparativo', 'governanca', 'automacao'] as const,
    'timeline'
  );
  const rawServidor = Array.isArray(sp.servidor) ? sp.servidor[0] : sp.servidor;
  const initialServerFilter = parseValidTab(
    rawServidor?.toUpperCase(),
    ['TODOS', 'SRVSQL', 'SRVFILES', 'SRVSIPLANIA', 'GERAL'] as const,
    'TODOS'
  );

  return (
    <div className="min-h-screen bg-[#060911] text-[#F1F5F9] pb-16 font-sans">
      <div className="mx-auto max-w-[1600px] px-4 sm:px-6 lg:px-8 pt-6 space-y-5">
        {/* Barra compacta em linha única (div para evitar conflito com regra global header de globals.css) */}
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-800/80">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2 text-xs font-mono">
              <Link href="/sistema/operacoes" className="text-slate-400 hover:text-white transition-colors tracking-wider">
                SISTEMA &amp; TECNOLOGIA
              </Link>
              <span className="text-slate-600">/</span>
              <span className="text-sky-400 font-bold tracking-wider">MEMORIAL DOS SERVIDORES</span>
              <h1 className="sr-only">Memorial Técnico e Executivo dos Servidores do 7º RI</h1>
            </div>

            <span className="inline-flex items-center gap-1.5 rounded-md border border-slate-800 bg-[#0C111D] px-2.5 py-0.5 text-[11px] font-mono font-semibold uppercase tracking-wider text-slate-300">
              <ShieldCheck className="h-3.5 w-3.5 text-sky-400" />
              Exclusivo MASTER
            </span>
          </div>

          <BotaoVoltarTelaAnterior fallbackHref="/sistema/briefing-matinal" />
        </div>

        <MemorialInfraestruturaClient
          initialSnapshot={snapshot}
          masterName={masterName}
          initialTab={initialTab}
          initialServerFilter={initialServerFilter}
        />
      </div>
    </div>
  );
}
