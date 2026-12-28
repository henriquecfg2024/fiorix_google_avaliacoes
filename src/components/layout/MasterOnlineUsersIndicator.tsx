'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Clock, RefreshCw, ShieldCheck, Users } from 'lucide-react';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import {
  formatOnlineDuration,
  formatPresencePathLabel,
} from '@/lib/presence/formatters';
import type { OnlineUsersSnapshot } from '@/lib/presence/presence-service';

const POLL_CLOSED_MS = 20_000;
const POLL_OPEN_MS = 15_000;

function formatTimeBrt(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleTimeString('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'America/Sao_Paulo',
  });
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'U';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function MasterOnlineUsersIndicator({
  isMaster,
  variant = 'sidebar',
}: {
  isMaster: boolean;
  variant?: 'sidebar' | 'sidebar-compact' | 'pill';
}) {
  const [open, setOpen] = useState(false);
  const [snapshot, setSnapshot] = useState<OnlineUsersSnapshot | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fetchedAtMs, setFetchedAtMs] = useState<number>(Date.now());
  const [nowTickMs, setNowTickMs] = useState<number>(Date.now());
  const mountedRef = useRef(true);

  const loadOnlineUsers = useCallback(async (manual = false) => {
    if (!isMaster) return;
    if (!manual && typeof document !== 'undefined' && document.visibilityState === 'hidden') {
      return;
    }
    if (manual) setLoading(true);
    try {
      const res = await fetch('/api/master/usuarios-online', { cache: 'no-store' });
      if (!res.ok) {
        if (mountedRef.current) {
          setError(res.status === 403 ? 'Exclusivo MASTER.' : 'Indisponível no momento.');
        }
        return;
      }
      const data = (await res.json()) as { ok?: boolean } & OnlineUsersSnapshot;
      if (mountedRef.current && data?.ok) {
        setSnapshot({
          serverNow: data.serverNow,
          onlineWindowSeconds: data.onlineWindowSeconds,
          totalOnline: data.totalOnline,
          users: Array.isArray(data.users) ? data.users : [],
        });
        const now = Date.now();
        setFetchedAtMs(now);
        setNowTickMs(now);
        setError(null);
      }
    } catch {
      if (mountedRef.current) setError('Erro de conexão.');
    } finally {
      if (mountedRef.current && manual) setLoading(false);
    }
  }, [isMaster]);

  useEffect(() => {
    mountedRef.current = true;
    if (!isMaster) return () => { mountedRef.current = false; };

    void loadOnlineUsers(false);
    const intervalId = window.setInterval(
      () => {
        void loadOnlineUsers(false);
      },
      open ? POLL_OPEN_MS : POLL_CLOSED_MS,
    );

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void loadOnlineUsers(false);
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      mountedRef.current = false;
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [isMaster, loadOnlineUsers, open]);

  // Incrementa suavemente o tempo online (1s) somente com o popover aberto e aba visível
  useEffect(() => {
    if (!isMaster || !open) return;
    setNowTickMs(Date.now());
    const ticker = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      setNowTickMs(Date.now());
    }, 1_000);
    return () => window.clearInterval(ticker);
  }, [isMaster, open]);

  if (!isMaster) return null;

  const totalOnline = snapshot?.totalOnline ?? 0;
  const elapsedSec = Math.max(0, Math.floor((nowTickMs - fetchedAtMs) / 1000));

  const triggerNode =
    variant === 'sidebar-compact' ? (
      <button
        type="button"
        title={`Online agora: ${totalOnline} usuário(s) — exclusivo MASTER`}
        aria-label={`Online agora: ${totalOnline} usuário(s)`}
        className="relative flex h-7 min-w-7 items-center justify-center gap-1 rounded-full border border-emerald-300 bg-emerald-50 px-1.5 text-[10px] font-bold text-emerald-800 transition hover:bg-emerald-100 dark:border-emerald-500/35 dark:bg-emerald-500/15 dark:text-emerald-200 dark:hover:bg-emerald-500/25 cursor-pointer"
      >
        <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
        <span className="font-mono leading-none">{snapshot ? totalOnline : '—'}</span>
      </button>
    ) : variant === 'pill' ? (
      <button
        type="button"
        title="Ver quem está online no FIORIX em tempo real (exclusivo MASTER)"
        className="inline-flex items-center gap-1.5 rounded-full border border-emerald-300 bg-emerald-50 px-2.5 py-0.5 text-[10px] font-mono font-bold text-emerald-800 transition hover:bg-emerald-100 dark:border-emerald-500/35 dark:bg-emerald-500/15 dark:text-emerald-200 dark:hover:bg-emerald-500/25 cursor-pointer"
      >
        <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
        <span>
          {snapshot ? `${totalOnline} online agora` : 'Online agora'}
        </span>
      </button>
    ) : (
      <button
        type="button"
        title="Ver quem está online no FIORIX em tempo real (exclusivo MASTER)"
        className="flex w-full items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50/80 px-2.5 py-1.5 text-left transition hover:bg-emerald-100/80 dark:border-emerald-500/25 dark:bg-emerald-500/10 dark:hover:bg-emerald-500/15 cursor-pointer"
      >
        <span className="flex items-center gap-1.5 min-w-0">
          <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse shrink-0" />
          <span className="text-[10px] font-semibold text-emerald-900 dark:text-emerald-200 truncate">
            Online agora
          </span>
        </span>
        <span className="rounded-md border border-emerald-300 bg-white px-1.5 py-0.5 font-mono text-[10px] font-bold leading-none text-emerald-800 dark:border-emerald-500/35 dark:bg-emerald-950/60 dark:text-emerald-200">
          {snapshot ? totalOnline : '—'}
        </span>
      </button>
    );

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) void loadOnlineUsers(false);
      }}
    >
      {/* @ts-expect-error Radix UI asChild type mismatch */}
      <PopoverTrigger asChild>{triggerNode}</PopoverTrigger>
      <PopoverContent
        side={variant === 'pill' ? 'bottom' : 'right'}
        align={variant === 'pill' ? 'start' : 'start'}
        sideOffset={10}
        className="z-[170] w-80 sm:w-96 rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl dark:border-white/12 dark:bg-[#0B1020] dark:text-white overflow-hidden"
      >
        <div className="flex items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-3 dark:border-white/10 dark:bg-white/[0.03]">
          <div className="flex items-center gap-2 min-w-0">
            <div className="flex h-7 w-7 items-center justify-center rounded-lg border border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-500/35 dark:bg-emerald-500/15 dark:text-emerald-300">
              <Users className="h-3.5 w-3.5" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-bold leading-tight text-slate-900 dark:text-white truncate">
                Online agora no FIORIX
              </div>
              <div className="text-[10.5px] text-slate-500 dark:text-slate-400">
                {snapshot
                  ? `${totalOnline} ${totalOnline === 1 ? 'usuário ativo' : 'usuários ativos'}`
                  : 'Carregando...'}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void loadOnlineUsers(true)}
            disabled={loading}
            title="Atualizar agora"
            aria-label="Atualizar lista de usuários online"
            className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 dark:border-white/10 dark:bg-white/5 dark:text-slate-300 dark:hover:bg-white/10 dark:hover:text-white cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>

        <div className="max-h-80 overflow-y-auto divide-y divide-slate-100 dark:divide-white/[0.06]">
          {error ? (
            <div className="px-4 py-6 text-center text-xs text-rose-600 dark:text-rose-300">
              {error}
            </div>
          ) : !snapshot ? (
            <div className="px-4 py-6 text-center text-xs text-slate-500 dark:text-slate-400">
              Consultando sessões ativas...
            </div>
          ) : snapshot.users.length === 0 ? (
            <div className="px-4 py-6 text-center text-xs text-slate-500 dark:text-slate-400">
              Nenhum usuário ativo na janela dos últimos 2 minutos.
            </div>
          ) : (
            snapshot.users.map((u) => {
              const liveDuration = u.onlineDurationSeconds + elapsedSec;
              return (
                <div
                  key={u.userId}
                  className="flex items-start justify-between gap-2.5 px-4 py-2.5 hover:bg-slate-50/80 dark:hover:bg-white/[0.025] transition"
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <div className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-slate-100 text-[10.5px] font-bold text-slate-700 dark:border-white/10 dark:bg-slate-800 dark:text-slate-200 mt-0.5">
                      {getInitials(u.name)}
                      <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-[#0B1020]" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                          {u.name}
                        </span>
                        <span className="rounded border border-slate-200 bg-slate-100 px-1 py-0.5 text-[8.5px] font-mono font-bold uppercase text-slate-600 dark:border-white/10 dark:bg-white/[0.06] dark:text-slate-300">
                          {u.role}
                        </span>
                      </div>
                      <div className="text-[10.5px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                        {formatPresencePathLabel(u.currentPath)}
                        {u.departamento ? ` · ${u.departamento}` : ''}
                      </div>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="inline-flex items-center gap-1 font-mono text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                      <Clock className="h-3 w-3 shrink-0" />
                      <span>{formatOnlineDuration(liveDuration)}</span>
                    </div>
                    <div className="text-[9.5px] font-mono text-slate-400 dark:text-slate-500 mt-0.5">
                      desde {formatTimeBrt(u.sessionStartedAt)}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-4 py-2 text-[10px] text-slate-500 dark:border-white/10 dark:bg-white/[0.02] dark:text-slate-400">
          <span className="inline-flex items-center gap-1 font-semibold">
            <ShieldCheck className="h-3 w-3 text-indigo-500" />
            Exclusivo MASTER
          </span>
          <span>Janela ativa: 2 min</span>
        </div>
      </PopoverContent>
    </Popover>
  );
}
