'use client';

import { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';
import { sanitizePresencePath } from '@/lib/presence/formatters';

const HEARTBEAT_INTERVAL_MS = 45_000;
const MIN_PATH_SEND_GAP_MS = 15_000;

function sendPresence(payload: { currentPath?: string | null; offline?: boolean }, keepalive = false) {
  try {
    void fetch('/api/presenca/heartbeat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      keepalive,
    }).catch(() => {});
  } catch {
    // Ignora falhas de rede transitórias
  }
}

/**
 * Rastreador invisível de presença do usuário autenticado.
 * Envia heartbeat a cada 45s enquanto a aba estiver visível e avisa saída em `pagehide`.
 */
export function GlobalPresenceHeartbeat() {
  const pathname = usePathname();
  const lastSentAtRef = useRef<number>(0);
  const lastPathRef = useRef<string | null>(null);

  useEffect(() => {
    const cleanPath = sanitizePresencePath(pathname);
    lastPathRef.current = cleanPath;

    const sendIfVisible = (force = false) => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      const now = Date.now();
      if (!force && now - lastSentAtRef.current < MIN_PATH_SEND_GAP_MS) return;
      lastSentAtRef.current = now;
      sendPresence({ currentPath: lastPathRef.current });
    };

    sendIfVisible(true);

    const intervalId = window.setInterval(() => {
      sendIfVisible(true);
    }, HEARTBEAT_INTERVAL_MS);

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        sendIfVisible(false);
      }
    };

    const handlePageHide = () => {
      sendPresence({ offline: true }, true);
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('pagehide', handlePageHide);

    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('pagehide', handlePageHide);
    };
  }, [pathname]);

  return null;
}
