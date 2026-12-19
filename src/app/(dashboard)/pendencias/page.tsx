import React from 'react';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { isRedirectError } from 'next/dist/client/components/redirect';
import { requireAuth } from '@/lib/auth-helpers';
import { PageHeader } from '@/components/ui/PageHeader';
import { CentralPendenciasPanel } from '@/components/pendencias/CentralPendenciasPanel';
import {
  loadRecentCienciaReceiptsForUser,
  loadUnifiedPendenciasForUser,
} from '@/lib/pendencias/service';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Central de Pendências | FIORIX Gestão de Qualidade',
  description: 'Acompanhamento pessoal de ciências, mensagens, lembretes e comprovantes SHA-256.',
};

export default async function PendenciasPage() {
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

  const [pendenciasSummary, cienciaReceipts] = await Promise.all([
    loadUnifiedPendenciasForUser(user).catch(() => ({
      items: [],
      counts: {
        total: 0,
        cienciasTotal: 0,
        comunicados: 0,
        its: 0,
        aprendaMais: 0,
        holerites: 0,
        mensagens: 0,
        agenda: 0,
        urgentes: 0,
      },
    })),
    loadRecentCienciaReceiptsForUser(user.tenantId, user.id).catch(() => []),
  ]);

  return (
    <div className="min-h-screen bg-[#070A12] text-white relative overflow-hidden pb-12">
      <div className="pointer-events-none absolute inset-0">
        <div className="absolute -top-32 left-1/2 h-72 w-[44rem] -translate-x-1/2 rounded-full bg-gradient-to-r from-indigo-500/12 via-purple-500/10 to-cyan-500/8 blur-3xl" />
        <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/10 to-transparent" />
      </div>

      <main className="relative mx-auto max-w-[1600px] px-4 py-6 lg:px-8 lg:py-8 space-y-6">
        <PageHeader
          sectionLabel="CONTA"
          currentLabel="CENTRAL DE PENDÊNCIAS"
          accentClassName="text-amber-400"
          showBackButton={false}
          srTitle="Central de Pendências"
        />

        <CentralPendenciasPanel
          initialSummary={pendenciasSummary}
          receipts={cienciaReceipts}
        />
      </main>
    </div>
  );
}
