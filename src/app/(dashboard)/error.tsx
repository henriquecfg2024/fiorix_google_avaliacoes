'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { AlertTriangle, Home, RotateCw } from 'lucide-react';

export default function DashboardError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('Erro inesperado na área autenticada:', error);
  }, [error]);

  return (
    <div className="min-h-[70vh] bg-[#070A12] text-white flex items-center justify-center px-4 py-12">
      <div className="w-full max-w-lg rounded-2xl border border-rose-500/25 bg-[#0B1020]/95 p-8 text-center shadow-2xl space-y-5">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-rose-500/30 bg-rose-500/10 text-rose-300">
          <AlertTriangle className="h-7 w-7" />
        </div>

        <div className="space-y-2">
          <h1 className="text-xl font-bold tracking-tight text-white">
            Não foi possível exibir esta tela
          </h1>
          <p className="text-sm text-slate-400 leading-relaxed">
            Ocorreu uma falha inesperada ao carregar as informações. Tente recarregar ou volte para a página inicial.
          </p>
          {error?.digest && (
            <p className="pt-1 font-mono text-[11px] text-slate-500">
              Código de referência: {error.digest}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <button
            type="button"
            onClick={() => reset()}
            className="inline-flex items-center gap-2 rounded-xl border border-cyan-500/40 bg-cyan-500/15 px-4 py-2.5 text-xs font-semibold text-cyan-200 transition-colors hover:bg-cyan-500/25 cursor-pointer"
          >
            <RotateCw className="h-3.5 w-3.5" />
            <span>Tentar novamente</span>
          </button>

          <Link
            href="/dashboard"
            className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-4 py-2.5 text-xs font-semibold text-slate-200 transition-colors hover:bg-white/10"
          >
            <Home className="h-3.5 w-3.5" />
            <span>Voltar ao Início</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
