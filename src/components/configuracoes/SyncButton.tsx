'use client';

import React, { useState } from 'react';
import { RefreshCw, CheckCircle2, AlertCircle } from 'lucide-react';

export function SyncButton() {
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [syncResult, setSyncResult] = useState<{ success: boolean; message: string } | null>(null);

  const handleSync = async () => {
    setIsSyncing(true);
    setSyncResult(null);

    try {
      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), 50_000);

      const res = await fetch('/api/sync-reviews', {
        method: 'POST',
        headers: {
          'Accept': 'application/json',
        },
        signal: controller.signal,
      });
      window.clearTimeout(timeoutId);

      let data: { error?: string; count?: number; synced?: number; message?: string; deleted?: number; restored?: number; [key: string]: unknown } = {};
      try {
        data = await res.json();
      } catch {
        throw new Error(`Servidor retornou erro ${res.status}: ${res.statusText}`);
      }

      if (res.ok && data.success !== false) {
        const count = data.count ?? 0;
        setSyncResult({
          success: true,
          message: `Sincronização concluída com sucesso! ${count} avaliações obtidas do Google.`,
        });
      } else {
        const errMsg = data?.error;
        let finalMsg = 'Erro ao comunicar com a API do Google.';
        if (typeof errMsg === 'string') {
          finalMsg = errMsg;
        } else if (errMsg && typeof errMsg === 'object') {
          finalMsg = (errMsg as { message?: string }).message || JSON.stringify(errMsg);
        }
        setSyncResult({
          success: false,
          message: finalMsg,
        });
      }
    } catch (err: unknown) {
      console.error('Sync error caught in button:', err);
      const errMsg = err instanceof Error && err.name === 'AbortError'
        ? 'A sincronização excedeu 50 segundos. O Google não respondeu a tempo; tente novamente.'
        : (err instanceof Error ? err.message : String(err));
      const finalMsg = errMsg || 'Erro de conexão ao sincronizar avaliações.';
      setSyncResult({
        success: false,
        message: finalMsg,
      });
    } finally {
      setIsSyncing(false);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={handleSync}
          disabled={isSyncing}
          className="h-9 rounded-lg border border-sky-500/35 bg-sky-500/15 hover:bg-sky-500/25 px-3.5 text-xs font-semibold text-sky-200 hover:text-white transition-colors inline-flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
        >
          <RefreshCw
            size={14}
            className={isSyncing ? 'animate-spin' : ''}
          />
          {isSyncing ? 'Sincronizando com Google...' : 'Sincronizar Avaliações Agora'}
        </button>
      </div>

      {syncResult && (
        <div
          className={`px-3 py-2 rounded-lg text-xs font-medium flex items-center gap-2 border ${
            syncResult.success
              ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30'
              : 'bg-rose-500/10 text-rose-200 border-rose-500/35'
          }`}
        >
          {syncResult.success ? <CheckCircle2 size={15} /> : <AlertCircle size={15} />}
          <span>{syncResult.message}</span>
        </div>
      )}
    </div>
  );
}
