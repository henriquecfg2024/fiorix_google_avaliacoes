import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { GestaoDocumentalAbas } from '@/components/documental/GestaoDocumentalAbas';
import { PesquisaRegistralClient } from '@/components/documental/PesquisaRegistralClient';
import { BotaoVoltarTelaAnterior } from '@/components/ui/BotaoVoltarTelaAnterior';
import { PageHeader } from '@/components/ui/PageHeader';
import { requireDocumentAccess, DocumentAccessError } from '@/lib/documental/access';
import { extrairDigitosEntidade } from '@/lib/navigation/entity-links';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Pesquisa Registral Integrada — Gestão Documental | FIORIX',
};

interface PageProps {
  searchParams?:
    | Promise<Record<string, string | string[] | undefined>>
    | Record<string, string | string[] | undefined>;
}

export default async function PesquisaRegistralPage({ searchParams }: PageProps) {
  try {
    await requireDocumentAccess('/gestao-documental/pesquisa');
  } catch (err) {
    if (err instanceof DocumentAccessError) {
      if (err.status === 401) {
        redirect('/login');
      }
      return (
        <div className="min-h-screen bg-[#070A12] text-slate-100 flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-2xl border border-rose-500/30 bg-[#0D1322] p-6 text-center space-y-3">
            <h1 className="text-lg font-bold text-rose-300">Acesso restrito</h1>
            <p className="text-sm text-slate-300">{err.message}</p>
            <div className="pt-2 flex justify-center">
              <BotaoVoltarTelaAnterior />
            </div>
          </div>
        </div>
      );
    }
    throw err;
  }

  const sp = searchParams ? await Promise.resolve(searchParams) : {};
  const rawMatricula = Array.isArray(sp.matricula) ? sp.matricula[0] : sp.matricula;
  const initialMatricula = extrairDigitosEntidade(rawMatricula) || undefined;

  return (
    <div className="min-h-screen bg-[#070A12] text-white relative overflow-hidden pb-16 font-sans">
      {/* Ambient Glow (Padrão FIORIX) */}
      <div className="pointer-events-none absolute inset-0">
        <div className="absolute -top-32 left-1/2 h-72 w-[48rem] -translate-x-1/2 rounded-full bg-gradient-to-r from-blue-500/8 via-indigo-500/8 to-cyan-500/8 blur-3xl" />
        <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/10 to-transparent" />
      </div>

      <div className="relative mx-auto max-w-[1600px] p-4 md:p-6 lg:p-8 space-y-6">
        <PageHeader
          sectionLabel="GESTÃO DOCUMENTAL"
          accentClassName="text-cyan-400"
          currentLabel="PESQUISA REGISTRAL"
          srTitle="Pesquisa Registral Integrada"
          tabs={<GestaoDocumentalAbas ativa="pesquisa" />}
          showBackButton
        />

        <PesquisaRegistralClient initialMatricula={initialMatricula} />
      </div>
    </div>
  );
}
