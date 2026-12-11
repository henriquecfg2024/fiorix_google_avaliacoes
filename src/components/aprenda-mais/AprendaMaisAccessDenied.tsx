import React from 'react';
import Link from 'next/link';
import { ShieldAlert } from 'lucide-react';

export function AprendaMaisAccessDenied({
  title = '403 — Acesso não autorizado',
  message = 'Seu perfil ou departamento não possui permissão para visualizar este conteúdo do Aprenda Mais.',
  backHref = '/aprenda-mais',
  backLabel = 'Voltar',
}: {
  title?: string;
  message?: string;
  backHref?: string;
  backLabel?: string;
}) {
  return (
    <div className="max-w-xl mx-auto my-12 rounded-2xl border border-rose-500/30 bg-rose-500/10 p-8 text-center space-y-4">
      <div className="w-12 h-12 rounded-2xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-center mx-auto text-rose-600 dark:text-rose-400">
        <ShieldAlert className="w-6 h-6" aria-hidden="true" />
      </div>
      <h1 className="text-lg font-bold text-rose-700 dark:text-rose-300">{title}</h1>
      <p className="text-sm text-slate-600 dark:text-slate-300">{message}</p>
      <Link
        href={backHref}
        className="inline-flex items-center px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
      >
        {backLabel}
      </Link>
    </div>
  );
}
