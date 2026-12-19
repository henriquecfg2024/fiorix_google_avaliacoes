'use client';

import type { AdoptionEventKey } from './adoption';

const DEBOUNCE_WINDOW_MS = 800;
const lastSentByKey = new Map<AdoptionEventKey, number>();

/**
 * Envia um evento anônimo de adoção (zero PII) de forma não bloqueante.
 * Silencia qualquer falha de rede ou ambiente sem `sendBeacon`/`fetch`.
 */
export function trackAdoptionEvent(eventKey: AdoptionEventKey): void {
  if (typeof window === 'undefined') return;

  try {
    const now = Date.now();
    const prev = lastSentByKey.get(eventKey) ?? 0;
    if (now - prev < DEBOUNCE_WINDOW_MS) return;
    lastSentByKey.set(eventKey, now);

    const payload = JSON.stringify({ eventKey });

    if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
      const blob = new Blob([payload], { type: 'application/json' });
      const queued = navigator.sendBeacon('/api/telemetry/adoption', blob);
      if (queued) return;
    }

    if (typeof fetch === 'function') {
      void fetch('/api/telemetry/adoption', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: payload,
        keepalive: true,
      }).catch(() => {
        // Silencioso: telemetria nunca pode impactar a experiência do usuário
      });
    }
  } catch {
    // Ignora erros de ambiente
  }
}
