import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { CentralMapaRegistralClient } from '@/components/mapa-registral/CentralMapaRegistralClient';
import { BotaoVoltarTelaAnterior } from '@/components/ui/BotaoVoltarTelaAnterior';
import { getCompetenciaSaoPaulo } from '@/lib/mapa-registral/onr-validator';
import { parseValidAno, parseValidMes, parseValidTab } from '@/lib/navigation/url-sync';
import {
  MapaRegistralAccessError,
  requireMapaRegistralAccess,
} from '@/lib/mapa-registral/permissions';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Central Mapa Registral — Prov. CNJ 195/2025 & ITN 003 v1.3.0 | FIORIX',
};

interface PageProps {
  searchParams?:
    | Promise<Record<string, string | string[] | undefined>>
    | Record<string, string | string[] | undefined>;
}

export default async function CentralMapaRegistralPage({ searchParams }: PageProps) {
  let ctx;
  try {
    ctx = await requireMapaRegistralAccess();
  } catch (err) {
    if (err instanceof MapaRegistralAccessError) {
      if (err.status === 401) {
        redirect('/login');
      }
      return (
        <div className="min-h-screen bg-[#070A12] text-slate-100 flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-2xl border border-rose-500/30 bg-[#0D1322] p-6 text-center space-y-3">
            <h1 className="text-lg font-bold text-rose-300">Acesso restrito</h1>
            <p className="text-sm text-slate-300">{err.message}</p>
            <div className="pt-2 flex justify-center print:hidden">
              <BotaoVoltarTelaAnterior />
            </div>
          </div>
        </div>
      );
    }
    throw err;
  }

  const { ano: defaultAno, mes: defaultMes } = getCompetenciaSaoPaulo();
  const sp = searchParams ? await Promise.resolve(searchParams) : {};
  const ano = parseValidAno(sp.ano, defaultAno);
  const mes = parseValidMes(sp.mes, defaultMes);
  const initialAba = parseValidTab(
    sp.aba,
    ['painel', 'exportacoes', 'relatorios'] as const,
    'painel'
  );

  return (
    <div className="min-h-screen bg-[#070A12] text-white relative overflow-hidden pb-16 font-sans">
      <div className="pointer-events-none absolute inset-0">
        <div className="absolute -top-32 left-1/2 h-72 w-[48rem] -translate-x-1/2 rounded-full bg-gradient-to-r from-emerald-500/8 via-cyan-500/8 to-blue-500/8 blur-3xl" />
        <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/10 to-transparent" />
      </div>

      <div className="relative mx-auto max-w-[1600px] p-4 md:p-6 lg:p-8 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3 px-1 pt-1 pb-3 border-b border-white/10">
          <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
            <span className="text-slate-400 tracking-wider">GESTÃO DOCUMENTAL</span>
            <span className="text-slate-600">/</span>
            <span className="text-emerald-400 font-extrabold tracking-wider">
              CENTRAL MAPA REGISTRAL
            </span>
            <span className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
              ITN 003 v1.3.0
            </span>
            <span className="rounded-md border border-cyan-500/30 bg-cyan-500/10 px-2 py-0.5 text-[10px] font-semibold text-cyan-300">
              Prov. CNJ 195/2025
            </span>
          </div>

          <div className="print:hidden">
            <BotaoVoltarTelaAnterior />
          </div>
        </div>

        <CentralMapaRegistralClient
          initialAno={ano}
          initialMes={mes}
          initialAba={initialAba}
          permissoes={{
            canEdit: ctx.canEdit,
            canExportJson: ctx.canExportJson,
            canConfirmEnvio: ctx.canConfirmEnvio,
            isReadOnly: ctx.isReadOnly,
            isMaster: ctx.isMaster,
          }}
        />
      </div>
    </div>
  );
}
