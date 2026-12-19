import { Metadata } from 'next';

import { auth } from '@/auth';
import { redirect } from 'next/navigation';
import { isRedirectError } from 'next/dist/client/components/redirect';
import { PageHeader } from '@/components/ui/PageHeader';
import { TrajetoriaClient } from '@/components/trajetoria/TrajetoriaClient';
import { extrairDigitosEntidade } from '@/lib/navigation/entity-links';

export const metadata: Metadata = {
  title: 'Rastreio • FIORIX Gestão de Qualidade',
  description:
    'Consulte a situação e a última localização conhecida de um protocolo no Cartório.',
};

export default async function LocalizacaoTitulosPage({
  searchParams,
}: {
  searchParams?: { p?: string; protocolo?: string; modo?: string };
}) {
  let session = null;
  try {
    session = await auth();
  } catch (err) {
    if (isRedirectError(err)) throw err;
  }

  if (!session?.user) {
    redirect('/login');
  }

  const role = session.user.role ?? 'USER';
  if (role === 'RH' && process.env.FEATURE_NAV_PERMISSIONS_V1_ENABLED !== 'true') {
    redirect('/sistema/pessoas');
  }

  const initialProtocolo =
    searchParams?.protocolo || searchParams?.p || '';
  const digits = extrairDigitosEntidade(initialProtocolo);
  if (digits && searchParams?.modo !== 'classico') {
    redirect(`/protocolo/${encodeURIComponent(digits)}`);
  }

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#070A12] text-slate-800 dark:text-white relative overflow-hidden pb-16 font-sans">
      {/* Ambient Glow */}
      <div className="pointer-events-none absolute inset-0">
        <div className="absolute -top-32 left-1/2 h-72 w-[48rem] -translate-x-1/2 rounded-full bg-gradient-to-r from-blue-500/5 via-indigo-500/5 to-cyan-500/5 dark:from-blue-500/12 dark:via-indigo-500/10 dark:to-cyan-500/8 blur-3xl" />
        <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-slate-200 dark:via-white/10 to-transparent" />
      </div>

      <div className="relative mx-auto max-w-[1600px] p-4 md:p-6 lg:p-8 space-y-6">
        <PageHeader
          accentClassName="text-cyan-400"
          showBackButton={false}
          currentLabel="RASTREIO"
          srTitle="Rastreio e Localização de Protocolos"
        />

        {/* ── Client component ── */}
        <TrajetoriaClient initialProtocolo={initialProtocolo} />
      </div>
    </div>
  );
}
