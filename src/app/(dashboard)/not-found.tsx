import Link from 'next/link';
import { Compass, Home } from 'lucide-react';

export default function DashboardNotFound() {
  return (
    <div className="min-h-[70vh] bg-[#070A12] text-white flex items-center justify-center px-4 py-12">
      <div className="w-full max-w-lg rounded-2xl border border-white/12 bg-[#0B1020]/95 p-8 text-center shadow-2xl space-y-5">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-cyan-500/25 bg-cyan-500/10 text-cyan-300">
          <Compass className="h-7 w-7" />
        </div>

        <div className="space-y-2">
          <p className="font-mono text-xs font-semibold tracking-widest text-cyan-400">404</p>
          <h1 className="text-xl font-bold tracking-tight text-white">Página não encontrada</h1>
          <p className="text-sm text-slate-400 leading-relaxed">
            O endereço acessado não existe ou foi reorganizado. Use o menu lateral ou volte para a página inicial.
          </p>
        </div>

        <div className="pt-2">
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
