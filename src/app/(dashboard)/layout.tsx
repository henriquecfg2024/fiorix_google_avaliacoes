'use client';

import React, { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { FiorixSidebar } from '@/components/layout/FiorixSidebar';
import { FiorixTopbar } from '@/components/layout/FiorixTopbar';
import { GlobalCommandPalette } from '@/components/layout/GlobalCommandPalette';
import { NavigationProgress } from '@/components/layout/NavigationProgress';

import { FiorixAgent } from '@/components/agent/FiorixAgent';
import { GlobalMessagingListener } from '@/components/mensagens/GlobalMessagingListener';
import { GlobalAgendaReminderHost } from '@/components/agenda/GlobalAgendaReminderHost';
import { GlobalPresenceHeartbeat } from '@/components/layout/GlobalPresenceHeartbeat';

import { RouteAccessGuard } from '@/components/layout/RouteAccessGuard';
import { VisitorAccessBanner } from '@/components/layout/VisitorAccessBanner';

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();

  useEffect(() => {
    document.body.classList.remove('t1', 't2', 't3', 't4');
  }, [pathname]);

  if (pathname?.includes('visualizador')) {
    return (
      <div
        data-fiorix-shell="dashboard"
        className="h-dvh w-screen overflow-hidden bg-slate-50 text-slate-900 dark:bg-[#070A12] dark:text-white flex flex-col"
      >
        <VisitorAccessBanner variant="compact" />
        <GlobalPresenceHeartbeat />
        <div className="flex-1 min-h-0 overflow-hidden">{children}</div>
      </div>
    );
  }

  return (
    <div
      data-fiorix-shell="dashboard"
      className="flex h-screen bg-slate-50 text-slate-900 dark:bg-[#070A12] dark:text-white overflow-hidden print:h-auto print:overflow-visible print:bg-white print:block"
    >
      {/* Barra de progresso no topo (estilo YouTube) */}
      <div className="print:hidden">
        <NavigationProgress />
      </div>

      {/* Sidebar - Desktop Only */}
      <div className="print:hidden">
        <FiorixSidebar />
      </div>

      <div className="flex-1 min-w-0 flex flex-col overflow-hidden print:h-auto print:overflow-visible print:w-full print:block">
        <div className="print:hidden">
          <FiorixTopbar />
        </div>

        <main className="flex-1 overflow-y-auto overflow-x-hidden relative print:h-auto print:overflow-visible print:block print:p-0">
          <RouteAccessGuard>
            {children}
          </RouteAccessGuard>
        </main>
      </div>

      {/* Ouvinte global de mensagens em tempo real com alertas na área de trabalho e som */}
      <div className="print:hidden">
        <GlobalMessagingListener />
      </div>

      {/* Assistente FIORIX • IA — global em todas as páginas */}
      <div className="print:hidden">
        <FiorixAgent />
      </div>

      {/* Boas-Vindas Inteligentes no login + Pop-ups globais de lembretes */}
      <div className="print:hidden">
        <GlobalAgendaReminderHost />
      </div>

      {/* Busca Global Ctrl+K */}
      <GlobalCommandPalette />

      {/* Presença em tempo real (heartbeat silencioso; consulta exclusiva MASTER) */}
      <GlobalPresenceHeartbeat />
    </div>
  );
}
