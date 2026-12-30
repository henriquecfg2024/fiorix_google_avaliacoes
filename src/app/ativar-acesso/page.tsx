import { AtivarAcessoClient } from '@/components/auth/AtivarAcessoClient';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Ativar Acesso | FIORIX',
};

export default async function AtivarAcessoPage({
  searchParams,
}: {
  searchParams?: Promise<{ token?: string }> | { token?: string };
}) {
  const params = searchParams ? await Promise.resolve(searchParams) : {};
  const token = typeof params?.token === 'string' ? params.token : '';
  return <AtivarAcessoClient token={token} />;
}
