import { ConfirmarEmailClient } from '@/components/auth/ConfirmarEmailClient';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Confirmar Novo E-mail | FIORIX',
};

export default async function ConfirmarEmailPage({
  searchParams,
}: {
  searchParams?: Promise<{ token?: string }> | { token?: string };
}) {
  const params = searchParams ? await Promise.resolve(searchParams) : {};
  const token = typeof params?.token === 'string' ? params.token : '';
  return <ConfirmarEmailClient token={token} />;
}
