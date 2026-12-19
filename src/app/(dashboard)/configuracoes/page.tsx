import Link from 'next/link';
import { redirect } from 'next/navigation';
import {
  ArrowRight,
  Building,
  Building2,
  FolderArchive,
  Globe,
  KeyRound,
  Landmark,
  Lock,
  Settings,
  Shield,
  ShieldCheck,
  SlidersHorizontal,
  UserCog,
  Users,
} from 'lucide-react';
import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { ensureSyncLogTable } from '@/lib/sync-log-db';
import { GoogleAuthButton } from '@/components/configuracoes/GoogleAuthButton';
import { PasswordForm } from '@/components/configuracoes/PasswordForm';
import { SyncButton } from '@/components/configuracoes/SyncButton';

export default async function ConfiguracoesPage({
  searchParams,
}: {
  searchParams: { [key: string]: string | string[] | undefined };
}) {
  const session = await auth();
  const tenantId = session?.user?.tenantId as string | undefined;
  const userRole = session?.user?.role as string | undefined;

  if (!userRole) {
    redirect('/dashboard');
  }

  const isUserOnly = userRole === 'USER';
  const canAccessOperacoes = ['MASTER', 'ADMIN'].includes(userRole.toUpperCase());

  let connection = null;
  if (tenantId && !isUserOnly) {
    try {
      await ensureSyncLogTable();
      connection = await prisma.googleConnection.findFirst({
        where: { tenantId },
      });
    } catch (e) {
      console.error('Error fetching google connection:', e);
    }
  }

  const isConnected = !!connection;
  const rawErrorMsg = searchParams?.error;
  const errorMsg = Array.isArray(rawErrorMsg) ? rawErrorMsg[0] : rawErrorMsg;

  const rawDetails = searchParams?.details;
  const errorDetails = Array.isArray(rawDetails) ? rawDetails[0] : rawDetails;

  return (
    <div className="min-h-screen bg-[#060911] text-[#F1F5F9] pb-16 font-sans">
      <main className="mx-auto max-w-[1600px] px-4 sm:px-6 lg:px-8 pt-6 space-y-6">
        {/* TRILHA & CABEÇALHO */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-800/80">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-mono">
              {canAccessOperacoes ? (
                <Link href="/sistema/operacoes" className="text-slate-400 hover:text-white transition-colors tracking-wider">
                  SISTEMA &amp; TECNOLOGIA
                </Link>
              ) : (
                <span className="text-slate-400 tracking-wider">SISTEMA &amp; TECNOLOGIA</span>
              )}
              <span className="text-slate-600">/</span>
              <span className="text-sky-400 font-bold tracking-wider">CONFIGURAÇÕES</span>
            </div>
            <div className="flex items-center gap-2.5">
              <Settings className="h-6 w-6 text-slate-300" />
              <h1 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
                Configurações do Sistema
              </h1>
            </div>
            <p className="text-xs text-slate-400">
              Painel de governança, integrações, controle de acesso e segurança da conta
            </p>
          </div>

          <span className="self-start sm:self-center inline-flex items-center gap-1.5 rounded-md border border-slate-800 bg-[#0C111D] px-2.5 py-1 text-[11px] font-mono font-semibold uppercase tracking-wider text-slate-300">
            <ShieldCheck className="h-3.5 w-3.5 text-sky-400" />
            Perfil: {userRole}
          </span>
        </div>

        {isUserOnly ? (
          <section className="rounded-xl border border-slate-800/90 border-l-2 border-l-sky-400/80 bg-[#0C111D] p-5 space-y-4">
            <div>
              <h2 className="text-base font-bold text-white flex items-center gap-2">
                <KeyRound className="h-4 w-4 text-sky-400" />
                <span>Segurança e Alteração de Senha</span>
              </h2>
              <p className="mt-1 text-xs text-slate-400">
                Atualize a sua senha de acesso ao painel do FIORIX a qualquer momento.
              </p>
            </div>

            <div>
              <PasswordForm />
            </div>
          </section>
        ) : (
          <>
            {/* GRUPO 1: INTEGRAÇÃO EXTERNA */}
            <div className="space-y-2.5">
              <div className="text-[10px] font-mono font-semibold uppercase tracking-wider text-slate-400">
                INTEGRAÇÃO EXTERNA
              </div>
              <section
                className={`rounded-xl border border-slate-800/90 border-l-2 ${
                  isConnected ? 'border-l-emerald-500' : 'border-l-amber-400'
                } bg-[#0C111D] p-5 space-y-4`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-base font-bold text-white flex items-center gap-2">
                      <Globe className="h-4 w-4 text-sky-400" />
                      <span>Integração com Google Meu Negócio</span>
                    </h2>
                    <p className="mt-1 text-xs text-slate-400">
                      Conecte sua conta do Google para buscar avaliações automaticamente e permitir respostas diretas pelo painel do FIORIX.
                    </p>
                  </div>

                  <span
                    className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-mono font-semibold shrink-0 ${
                      isConnected
                        ? 'border-emerald-500/30 bg-emerald-500/12 text-emerald-300'
                        : 'border-amber-500/35 bg-amber-500/12 text-amber-300'
                    }`}
                  >
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        isConnected ? 'bg-emerald-400' : 'bg-amber-400'
                      }`}
                    />
                    {isConnected ? 'Conectado' : 'Não conectado'}
                  </span>
                </div>

                {errorMsg && (
                  <div className="rounded-lg border border-rose-500/35 border-l-2 border-l-rose-500 bg-rose-500/[0.07] p-3 text-xs text-rose-200">
                    <strong>Erro na autenticação:</strong> {typeof errorMsg === 'string' ? errorMsg : JSON.stringify(errorMsg)}
                    {errorDetails && (
                      <div className="mt-1 text-[11px] text-rose-200/80 font-mono">
                        {typeof errorDetails === 'string' ? errorDetails : JSON.stringify(errorDetails)}
                      </div>
                    )}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2.5 pt-1">
                  {isConnected ? (
                    <>
                      <SyncButton />
                      {userRole === 'MASTER' ? (
                        <GoogleAuthButton label="Reconectar Conta Google" />
                      ) : (
                        <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 bg-[#090D17] px-3 py-2 text-xs text-slate-400">
                          <Lock className="h-3.5 w-3.5 text-slate-400" />
                          Conexão gerenciada pelo MASTER
                        </span>
                      )}
                    </>
                  ) : userRole === 'MASTER' ? (
                    <GoogleAuthButton label="Conectar Conta Google" />
                  ) : (
                    <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 bg-[#090D17] px-3 py-2 text-xs text-slate-400">
                      <Lock className="h-3.5 w-3.5 text-slate-400" />
                      Conexão gerenciada pelo MASTER
                    </span>
                  )}
                </div>
              </section>
            </div>

            {/* GRUPO 2: OPERAÇÃO, PARÂMETROS & GOVERNANÇA */}
            <div className="space-y-2.5">
              <div className="text-[10px] font-mono font-semibold uppercase tracking-wider text-slate-400">
                OPERAÇÃO, PARÂMETROS &amp; GOVERNANÇA
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                <section className="rounded-xl border border-slate-800/90 border-t-2 border-t-sky-400/75 bg-[#0C111D] p-5 flex flex-col justify-between gap-4 hover:border-slate-700/90 transition-colors">
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <h2 className="text-sm font-bold text-white flex items-center gap-2">
                        <SlidersHorizontal className="h-4 w-4 text-sky-400 shrink-0" />
                        <span>Parâmetros</span>
                      </h2>
                      <span className="rounded border border-slate-800 bg-[#090D17] px-2 py-0.5 font-mono text-[10px] font-semibold uppercase text-slate-400 shrink-0">
                        Organização
                      </span>
                    </div>
                    <p className="text-xs text-slate-400 leading-relaxed">
                      Gerencie integrações, credenciais e parâmetros operacionais da sua organização.
                    </p>
                  </div>

                  <Link
                    href="/configuracoes/parametros"
                    className="inline-flex items-center gap-2 rounded-lg border border-slate-800 bg-[#090D17] hover:bg-[#111827] hover:border-sky-500/40 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:text-white transition-colors w-fit"
                  >
                    <span>Gerenciar Parâmetros</span>
                    <ArrowRight className="h-3.5 w-3.5 text-sky-400" />
                  </Link>
                </section>

                {['MASTER', 'ADMIN'].includes(userRole || '') && (
                  <section className="rounded-xl border border-slate-800/90 border-t-2 border-t-indigo-400/75 bg-[#0C111D] p-5 flex flex-col justify-between gap-4 hover:border-slate-700/90 transition-colors">
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <h2 className="text-sm font-bold text-white flex items-center gap-2">
                          <Landmark className="h-4 w-4 text-indigo-400 shrink-0" />
                          <span>Governança Técnica do Cartório Virtual (Piloto 7º RI)</span>
                        </h2>
                        <span className="rounded border border-slate-800 bg-[#090D17] px-2 py-0.5 font-mono text-[10px] font-semibold uppercase text-slate-400 shrink-0">
                          Sistema &amp; Tecnologia
                        </span>
                      </div>
                      <p className="text-xs text-slate-400 leading-relaxed">
                        Configure autorizações e papéis registrais da serventia, agentes virtuais determinísticos, modelos/regras versionados e diagnóstico somente leitura das integrações WEBRI/Connector.
                      </p>
                    </div>

                    <Link
                      href="/configuracoes/cartorio-virtual"
                      className="inline-flex items-center gap-2 rounded-lg border border-slate-800 bg-[#090D17] hover:bg-[#111827] hover:border-sky-500/40 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:text-white transition-colors w-fit"
                    >
                      <span>Configurar Cartório Virtual</span>
                      <ArrowRight className="h-3.5 w-3.5 text-sky-400" />
                    </Link>
                  </section>
                )}

                {['MASTER', 'ADMIN'].includes(userRole || '') && (
                  <section className="rounded-xl border border-slate-800/90 border-t-2 border-t-teal-400/75 bg-[#0C111D] p-5 flex flex-col justify-between gap-4 hover:border-slate-700/90 transition-colors">
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <h2 className="text-sm font-bold text-white flex items-center gap-2">
                          <FolderArchive className="h-4 w-4 text-teal-400 shrink-0" />
                          <span>Cadastro de Sessões do Acervo</span>
                        </h2>
                        <span className="rounded border border-slate-800 bg-[#090D17] px-2 py-0.5 font-mono text-[10px] font-semibold uppercase text-slate-400 shrink-0">
                          Siplan Oficial · Master/Admin
                        </span>
                      </div>
                      <p className="text-xs text-slate-400 leading-relaxed">
                        Gerencie as sessões de documentos, caminhos de rede UNC (
                        <code className="rounded border border-slate-800 bg-[#090D17] px-1.5 py-0.5 font-mono text-[11px] text-sky-300">
                          \\SRVFILES\imagens\IMAGENS
                        </code>
                        ), drive local mapeado e padrões de localização do acervo.
                      </p>
                    </div>

                    <Link
                      href="/configuracoes/sessoes"
                      className="inline-flex items-center gap-2 rounded-lg border border-slate-800 bg-[#090D17] hover:bg-[#111827] hover:border-sky-500/40 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:text-white transition-colors w-fit"
                    >
                      <span>Gerenciar Sessões</span>
                      <ArrowRight className="h-3.5 w-3.5 text-sky-400" />
                    </Link>
                  </section>
                )}
              </div>
            </div>

            {/* GRUPO 3: EQUIPE, ACESSO (RBAC) & MULTI-TENANCY */}
            <div className="space-y-2.5">
              <div className="text-[10px] font-mono font-semibold uppercase tracking-wider text-slate-400">
                EQUIPE, ACESSO (RBAC) &amp; MULTI-TENANCY
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                <section className="rounded-xl border border-slate-800/90 border-t-2 border-t-slate-600 bg-[#0C111D] p-5 flex flex-col justify-between gap-4 hover:border-slate-700/90 transition-colors">
                  <div className="space-y-2">
                    <h2 className="text-sm font-bold text-white flex items-center gap-2">
                      <Users className="h-4 w-4 text-slate-300 shrink-0" />
                      <span>Gestão de Colaboradores</span>
                    </h2>
                    <p className="text-xs text-slate-400 leading-relaxed">
                      Cadastre os colaboradores do cartório e seus respectivos apelidos/variações de nome para monitoramento e análise de menções em resenhas.
                    </p>
                  </div>

                  <Link
                    href="/configuracoes/colaboradores"
                    className="inline-flex items-center gap-2 rounded-lg border border-slate-800 bg-[#090D17] hover:bg-[#111827] hover:border-sky-500/40 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:text-white transition-colors w-fit"
                  >
                    <span>Gerenciar Colaboradores</span>
                    <ArrowRight className="h-3.5 w-3.5 text-sky-400" />
                  </Link>
                </section>

                <section className="rounded-xl border border-slate-800/90 border-t-2 border-t-slate-600 bg-[#0C111D] p-5 flex flex-col justify-between gap-4 hover:border-slate-700/90 transition-colors">
                  <div className="space-y-2">
                    <h2 className="text-sm font-bold text-white flex items-center gap-2">
                      <Building2 className="h-4 w-4 text-slate-300 shrink-0" />
                      <span>Gestão de Departamentos</span>
                    </h2>
                    <p className="text-xs text-slate-400 leading-relaxed">
                      Cadastre, edite e organize os departamentos da sua organização. Os departamentos são utilizados para lotação de colaboradores e vinculação de Instruções de Trabalho.
                    </p>
                  </div>

                  <Link
                    href="/configuracoes/departamentos"
                    className="inline-flex items-center gap-2 rounded-lg border border-slate-800 bg-[#090D17] hover:bg-[#111827] hover:border-sky-500/40 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:text-white transition-colors w-fit"
                  >
                    <span>Gerenciar Departamentos</span>
                    <ArrowRight className="h-3.5 w-3.5 text-sky-400" />
                  </Link>
                </section>

                <section className="rounded-xl border border-slate-800/90 border-t-2 border-t-sky-400/75 bg-[#0C111D] p-5 flex flex-col justify-between gap-4 hover:border-slate-700/90 transition-colors">
                  <div className="space-y-2">
                    <h2 className="text-sm font-bold text-white flex items-center gap-2">
                      <UserCog className="h-4 w-4 text-sky-400 shrink-0" />
                      <span>Gestão de Usuários do Cartório</span>
                    </h2>
                    <p className="text-xs text-slate-400 leading-relaxed">
                      Cadastre novos usuários (funcionários/equipe) para acessar o painel do FIORIX neste cartório.
                    </p>
                  </div>

                  <Link
                    href="/configuracoes/usuarios"
                    className="inline-flex items-center gap-2 rounded-lg border border-slate-800 bg-[#090D17] hover:bg-[#111827] hover:border-sky-500/40 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:text-white transition-colors w-fit"
                  >
                    <span>Gerenciar Usuários</span>
                    <ArrowRight className="h-3.5 w-3.5 text-sky-400" />
                  </Link>
                </section>

                {userRole === 'MASTER' && (
                  <>
                    <section className="rounded-xl border border-slate-800/90 border-t-2 border-t-sky-400/75 bg-[#0C111D] p-5 flex flex-col justify-between gap-4 hover:border-slate-700/90 transition-colors">
                      <div className="space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <h2 className="text-sm font-bold text-white flex items-center gap-2">
                            <Shield className="h-4 w-4 text-sky-400 shrink-0" />
                            <span>Permissões de Menu</span>
                          </h2>
                          <span className="rounded border border-slate-800 bg-[#090D17] px-2 py-0.5 font-mono text-[10px] font-semibold uppercase text-slate-400 shrink-0">
                            Exclusivo MASTER · RBAC
                          </span>
                        </div>
                        <p className="text-xs text-slate-400 leading-relaxed">
                          Gerencie o acesso aos menus e submenus por colaborador ou perfil.
                        </p>
                      </div>

                      <Link
                        href="/configuracoes/permissoes-menu"
                        className="inline-flex items-center gap-2 rounded-lg border border-slate-800 bg-[#090D17] hover:bg-[#111827] hover:border-sky-500/40 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:text-white transition-colors w-fit"
                      >
                        <span>Gerenciar Permissões</span>
                        <ArrowRight className="h-3.5 w-3.5 text-sky-400" />
                      </Link>
                    </section>

                    <section className="rounded-xl border border-slate-800/90 border-t-2 border-t-emerald-500/75 bg-[#0C111D] p-5 flex flex-col justify-between gap-4 hover:border-slate-700/90 transition-colors">
                      <div className="space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <h2 className="text-sm font-bold text-white flex items-center gap-2">
                            <Building className="h-4 w-4 text-emerald-400 shrink-0" />
                            <span>Gestão de Cartórios Clientes</span>
                          </h2>
                          <span className="rounded border border-slate-800 bg-[#090D17] px-2 py-0.5 font-mono text-[10px] font-semibold uppercase text-slate-400 shrink-0">
                            Exclusivo MASTER · SaaS
                          </span>
                        </div>
                        <p className="text-xs text-slate-400 leading-relaxed">
                          Cadastre novos cartórios (tenants) no sistema SaaS e defina a conta de usuário administrador de cada um.
                        </p>
                      </div>

                      <Link
                        href="/master/tenants"
                        className="inline-flex items-center gap-2 rounded-lg border border-slate-800 bg-[#090D17] hover:bg-[#111827] hover:border-sky-500/40 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:text-white transition-colors w-fit"
                      >
                        <span>Cadastrar Novos Cartórios</span>
                        <ArrowRight className="h-3.5 w-3.5 text-sky-400" />
                      </Link>
                    </section>
                  </>
                )}
              </div>
            </div>

            {/* GRUPO 4: SEGURANÇA DA CONTA */}
            <div className="space-y-2.5">
              <div className="text-[10px] font-mono font-semibold uppercase tracking-wider text-slate-400">
                SEGURANÇA DA CONTA
              </div>
              <section className="rounded-xl border border-slate-800/90 border-l-2 border-l-sky-400/80 bg-[#0C111D] p-5 space-y-4">
                <div>
                  <h2 className="text-base font-bold text-white flex items-center gap-2">
                    <KeyRound className="h-4 w-4 text-sky-400" />
                    <span>Segurança e Alteração de Senha</span>
                  </h2>
                  <p className="mt-1 text-xs text-slate-400">
                    Atualize a sua senha de acesso ao painel do FIORIX a qualquer momento.
                  </p>
                </div>

                <div>
                  <PasswordForm />
                </div>
              </section>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
