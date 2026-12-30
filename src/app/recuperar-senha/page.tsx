import { RecuperarSenhaClient } from '@/components/auth/RecuperarSenhaClient';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Redefinir Senha | FIORIX',
};

export default async function RecuperarSenhaPage({
  searchParams,
}: {
  searchParams?: Promise<{ token?: string }> | { token?: string };
}) {
  const params = searchParams ? await Promise.resolve(searchParams) : {};
  const token = typeof params?.token === 'string' ? params.token : '';
  return <RecuperarSenhaClient token={token} />;
}
