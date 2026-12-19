import Link from 'next/link';
import { redirect } from 'next/navigation';
import {
  Activity,
  ArrowRight,
  Bell,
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
  UserCheck,
  UserCog,
  Users,
} from 'lucide-react';
import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { ensureSyncLogTable } from '@/lib/sync-log-db';
import { getAllowedCatalogItemsForUser } from '@/lib/nav-permissions/service';
import {
  CONFIG_SECTIONS_META,
  getVisibleConfigSectionIds,
  parseConfigSection,
} from '@/lib/configuracoes/sections';
import { ConfiguracoesSectionTabs } from '@/components/configuracoes/ConfiguracoesSectionTabs';
import { GoogleAuthButton } from '@/components/configuracoes/GoogleAuthButton';
import { PasswordForm } from '@/components/configuracoes/PasswordForm';
import { SyncButton } from '@/components/configuracoes/SyncButton';
import { PageHeader } from '@/components/ui/PageHeader';

export const dynamic = 'force-dynamic';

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

  const roleUpper = userRole.toUpperCase();
  const isUserOnly = roleUpper === 'USER';
  const isMaster = roleUpper === 'MASTER';
  const isMasterOrAdmin = roleUpper === 'MASTER' || roleUpper === 'ADMIN';

  let canAccessOperacoes = isMasterOrAdmin;
  let canAccessInfra = ['MASTER', 'ADMIN', 'SUBSTITUTO', 'VISITANTE'].includes(roleUpper);

  if (session?.user?.id && tenantId && !isMaster && !isUserOnly) {
    const nav = await getAllowedCatalogItemsForUser({
      id: session.user.id,
      role: roleUpper,
      tenantId,
      departamento: (session.user as { departamento?: string | null }).departamento || null,
    }).catch(() => null);

    if (nav && nav.enabled) {
      const allowedSet = new Set(nav.allowedItemIds);
      canAccessOperacoes = isMasterOrAdmin && allowedSet.has('central_operacoes');
      canAccessInfra = [
        'briefing_matinal',
        'central_operacoes',
        'performance_srvsql',
        'memorial_infraestrutura_7ri',
      ].some((id) => allowedSet.has(id));
    }
  }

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

  const visibleSections = getVisibleConfigSectionIds({
    role: roleUpper,
    canOperacoes: canAccessOperacoes,
    canInfra: canAccessInfra,
  });
  const requestedSection = parseConfigSection(searchParams?.secao);
  const activeSection =
    requestedSection === 'todas' || visibleSections.includes(requestedSection)
      ? requestedSection
      : 'todas';
  const showSection = (id: 'organizacao' | 'acesso' | 'integracoes' | 'acervo') =>
    visibleSections.includes(id) && (activeSection === 'todas' || activeSection === id);

  return (
    <div className="min-h-screen bg-[#060911] text-[#F1F5F9] pb-16 font-sans">
      <main className="mx-auto max-w-[1600px] px-4 sm:px-6 lg:px-8 pt-6 space-y-6">
        <PageHeader
          sectionHref={canAccessOperacoes ? '/sistema/operacoes' : undefined}
          accentClassName="text-sky-400"
          currentLabel="CONFIGURAÇÕES"
          srTitle="Configurações do Sistema"
          badges={
            <span className="inline-flex items-center gap-1.5 rounded-md border border-slate-800 bg-[#0C111D] px-2.5 py-0.5 text-[11px] font-mono font-semibold uppercase tracking-wider text-slate-300">
              <ShieldCheck className="h-3.5 w-3.5 text-sky-400" />
              Perfil: {userRole}
            </span>
          }
          className="px-0 pt-0 border-slate-800/80"
        />

        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2.5">
              <Settings className="h-6 w-6 text-slate-300" />
              <h1 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
                Configurações do Sistema
              </h1>
            </div>
            <p className="text-xs text-slate-400">
              Organizadas em 4 seções: Organização, Acesso &amp; Segurança, Integrações &amp; Alertas e Acervo &amp; Cartório Virtual
            </p>
          </div>
        </div>

        <ConfiguracoesSectionTabs
          activeSection={activeSection}
          visibleSections={visibleSections}
        />

        {isUserOnly ? (
          <div className="space-y-4">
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
              <PasswordForm />
            </section>
            <Link
              href="/minha-conta"
              className="inline-flex items-center gap-2 rounded-lg border border-slate-800 bg-[#0C111D] hover:border-sky-500/40 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:text-white transition-colors"
            >
              <UserCheck className="h-3.5 w-3.5 text-sky-400" />
              <span>Abrir Minha Conta &amp; 2FA</span>
              <ArrowRight className="h-3.5 w-3.5 text-sky-400" />
            </Link>
          </div>
        ) : (
          <>
            {/* 1. ORGANIZAÇÃO */}
            {showSection('organizacao') && (
              <section className="space-y-3">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h2 className="text-xs font-mono font-bold uppercase tracking-wider text-sky-300">
                    {CONFIG_SECTIONS_META.organizacao.label}
                  </h2>
                  <span className="text-[11px] text-slate-400">
                    {CONFIG_SECTIONS_META.organizacao.description}
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  <div className="rounded-xl border border-slate-800/90 border-t-2 border-t-sky-400/75 bg-[#0C111D] p-5 flex flex-col justify-between gap-4 hover:border-slate-700/90 transition-colors">
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="text-sm font-bold text-white flex items-center gap-2">
                          <SlidersHorizontal className="h-4 w-4 text-sky-400 shrink-0" />
                          <span>Parâmetros da Serventia</span>
                        </h3>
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
                  </div>

                  <div className="rounded-xl border border-slate-800/90 border-t-2 border-t-slate-600 bg-[#0C111D] p-5 flex flex-col justify-between gap-4 hover:border-slate-700/90 transition-colors">
                    <div className="space-y-2">
                      <h3 className="text-sm font-bold text-white flex items-center gap-2">
                        <Building2 className="h-4 w-4 text-slate-300 shrink-0" />
                        <span>Gestão de Departamentos</span>
                      </h3>
                      <p className="text-xs text-slate-400 leading-relaxed">
                        Cadastre, edite e organize os departamentos utilizados na lotação de colaboradores e vinculação de ITs.
                      </p>
                    </div>
                    <Link
                      href="/configuracoes/departamentos"
                      className="inline-flex items-center gap-2 rounded-lg border border-slate-800 bg-[#090D17] hover:bg-[#111827] hover:border-sky-500/40 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:text-white transition-colors w-fit"
                    >
                      <span>Gerenciar Departamentos</span>
                      <ArrowRight className="h-3.5 w-3.5 text-sky-400" />
                    </Link>
                  </div>

                  <div className="rounded-xl border border-slate-800/90 border-t-2 border-t-slate-600 bg-[#0C111D] p-5 flex flex-col justify-between gap-4 hover:border-slate-700/90 transition-colors">
                    <div className="space-y-2">
                      <h3 className="text-sm font-bold text-white flex items-center gap-2">
                        <Users className="h-4 w-4 text-slate-300 shrink-0" />
                        <span>Colaboradores &amp; Menções</span>
                      </h3>
                      <p className="text-xs text-slate-400 leading-relaxed">
                        Cadastre os colaboradores do cartório e seus apelidos/variações de nome para análise de menções nas avaliações.
                      </p>
                    </div>
                    <Link
                      href="/configuracoes/colaboradores"
                      className="inline-flex items-center gap-2 rounded-lg border border-slate-800 bg-[#090D17] hover:bg-[#111827] hover:border-sky-500/40 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:text-white transition-colors w-fit"
                    >
                      <span>Gerenciar Colaboradores</span>
                      <ArrowRight className="h-3.5 w-3.5 text-sky-400" />
                    </Link>
                  </div>

                  {isMaster && (
                    <div className="rounded-xl border border-slate-800/90 border-t-2 border-t-emerald-500/75 bg-[#0C111D] p-5 flex flex-col justify-between gap-4 hover:border-slate-700/90 transition-colors">
                      <div className="space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="text-sm font-bold text-white flex items-center gap-2">
                            <Building className="h-4 w-4 text-emerald-400 shrink-0" />
                            <span>Cartórios Clientes (SaaS)</span>
                          </h3>
                          <span className="rounded border border-slate-800 bg-[#090D17] px-2 py-0.5 font-mono text-[10px] font-semibold uppercase text-slate-400 shrink-0">
                            MASTER
                          </span>
                        </div>
                        <p className="text-xs text-slate-400 leading-relaxed">
                          Gestão oficial multi-tenant de cartórios clientes e contas administradoras (unificada em /master/tenants).
                        </p>
                      </div>
                      <Link
                        href="/master/tenants"
                        className="inline-flex items-center gap-2 rounded-lg border border-slate-800 bg-[#090D17] hover:bg-[#111827] hover:border-sky-500/40 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:text-white transition-colors w-fit"
                      >
                        <span>Gerenciar Cartórios</span>
                        <ArrowRight className="h-3.5 w-3.5 text-sky-400" />
                      </Link>
                    </div>
                  )}
                </div>
              </section>
            )}

            {/* 2. ACESSO & SEGURANÇA */}
            {showSection('acesso') && (
              <section className="space-y-3">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h2 className="text-xs font-mono font-bold uppercase tracking-wider text-sky-300">
                    {CONFIG_SECTIONS_META.acesso.label}
                  </h2>
                  <span className="text-[11px] text-slate-400">
                    {CONFIG_SECTIONS_META.acesso.description}
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  <div className="rounded-xl border border-slate-800/90 border-t-2 border-t-sky-400/75 bg-[#0C111D] p-5 flex flex-col justify-between gap-4 hover:border-slate-700/90 transition-colors">
                    <div className="space-y-2">
                      <h3 className="text-sm font-bold text-white flex items-center gap-2">
                        <UserCog className="h-4 w-4 text-sky-400 shrink-0" />
                        <span>Usuários do Cartório</span>
                      </h3>
                      <p className="text-xs text-slate-400 leading-relaxed">
                        Cadastre novos usuários (funcionários/equipe) e gerencie papéis de acesso ao painel do FIORIX.
                      </p>
                    </div>
                    <Link
                      href="/configuracoes/usuarios"
                      className="inline-flex items-center gap-2 rounded-lg border border-slate-800 bg-[#090D17] hover:bg-[#111827] hover:border-sky-500/40 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:text-white transition-colors w-fit"
                    >
                      <span>Gerenciar Usuários</span>
                      <ArrowRight className="h-3.5 w-3.5 text-sky-400" />
                    </Link>
                  </div>

                  {isMaster && (
                    <div className="rounded-xl border border-slate-800/90 border-t-2 border-t-sky-400/75 bg-[#0C111D] p-5 flex flex-col justify-between gap-4 hover:border-slate-700/90 transition-colors">
                      <div className="space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="text-sm font-bold text-white flex items-center gap-2">
                            <Shield className="h-4 w-4 text-sky-400 shrink-0" />
                            <span>Permissões de Menu (RBAC)</span>
                          </h3>
                          <span className="rounded border border-slate-800 bg-[#090D17] px-2 py-0.5 font-mono text-[10px] font-semibold uppercase text-slate-400 shrink-0">
                            MASTER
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
                    </div>
                  )}

                  <div className="rounded-xl border border-slate-800/90 border-t-2 border-t-emerald-500/70 bg-[#0C111D] p-5 flex flex-col justify-between gap-4 hover:border-slate-700/90 transition-colors">
                    <div className="space-y-2">
                      <h3 className="text-sm font-bold text-white flex items-center gap-2">
                        <UserCheck className="h-4 w-4 text-emerald-400 shrink-0" />
                        <span>Minha Conta &amp; 2FA (TOTP)</span>
                      </h3>
                      <p className="text-xs text-slate-400 leading-relaxed">
                        Configure autenticação em dois fatores (TOTP) e preferências de segurança da sua própria conta.
                      </p>
                    </div>
                    <Link
                      href="/minha-conta"
                      className="inline-flex items-center gap-2 rounded-lg border border-slate-800 bg-[#090D17] hover:bg-[#111827] hover:border-sky-500/40 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:text-white transition-colors w-fit"
                    >
                      <span>Abrir Minha Conta</span>
                      <ArrowRight className="h-3.5 w-3.5 text-sky-400" />
                    </Link>
                  </div>
                </div>

                <div className="rounded-xl border border-slate-800/90 border-l-2 border-l-sky-400/80 bg-[#0C111D] p-5 space-y-4">
                  <div>
                    <h3 className="text-sm font-bold text-white flex items-center gap-2">
                      <KeyRound className="h-4 w-4 text-sky-400" />
                      <span>Segurança e Alteração de Senha</span>
                    </h3>
                    <p className="mt-1 text-xs text-slate-400">
                      Atualize a sua senha de acesso ao painel do FIORIX a qualquer momento.
                    </p>
                  </div>
                  <PasswordForm />
                </div>
              </section>
            )}

            {/* 3. INTEGRAÇÕES & ALERTAS */}
            {showSection('integracoes') && (
              <section className="space-y-3">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h2 className="text-xs font-mono font-bold uppercase tracking-wider text-sky-300">
                    {CONFIG_SECTIONS_META.integracoes.label}
                  </h2>
                  <span className="text-[11px] text-slate-400">
                    {CONFIG_SECTIONS_META.integracoes.description}
                  </span>
                </div>

                <div
                  className={`rounded-xl border border-slate-800/90 border-l-2 ${
                    isConnected ? 'border-l-emerald-500' : 'border-l-amber-400'
                  } bg-[#0C111D] p-5 space-y-4`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-base font-bold text-white flex items-center gap-2">
                        <Globe className="h-4 w-4 text-sky-400" />
                        <span>Integração com Google Meu Negócio</span>
                      </h3>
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
                      <strong>Erro na autenticação:</strong>{' '}
                      {typeof errorMsg === 'string' ? errorMsg : JSON.stringify(errorMsg)}
                      {errorDetails && (
                        <div className="mt-1 text-[11px] text-rose-200/80 font-mono">
                          {typeof errorDetails === 'string'
                            ? errorDetails
                            : JSON.stringify(errorDetails)}
                        </div>
                      )}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-2.5 pt-1">
                    {isConnected ? (
                      <>
                        <SyncButton />
                        {isMaster ? (
                          <GoogleAuthButton label="Reconectar Conta Google" />
                        ) : (
                          <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 bg-[#090D17] px-3 py-2 text-xs text-slate-400">
                            <Lock className="h-3.5 w-3.5 text-slate-400" />
                            Conexão gerenciada pelo MASTER
                          </span>
                        )}
                      </>
                    ) : isMaster ? (
                      <GoogleAuthButton label="Conectar Conta Google" />
                    ) : (
                      <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 bg-[#090D17] px-3 py-2 text-xs text-slate-400">
                        <Lock className="h-3.5 w-3.5 text-slate-400" />
                        Conexão gerenciada pelo MASTER
                      </span>
                    )}
                  </div>
                </div>

                {(canAccessOperacoes || canAccessInfra) && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {canAccessOperacoes && (
                      <div className="rounded-xl border border-slate-800/90 border-t-2 border-t-amber-400/75 bg-[#0C111D] p-5 flex flex-col justify-between gap-4 hover:border-slate-700/90 transition-colors">
                        <div className="space-y-2">
                          <h3 className="text-sm font-bold text-white flex items-center gap-2">
                            <Bell className="h-4 w-4 text-amber-400 shrink-0" />
                            <span>Alertas &amp; Saúde do Connector</span>
                          </h3>
                          <p className="text-xs text-slate-400 leading-relaxed">
                            Configure regras de alerta, canais de notificação e acompanhe incidentes em tempo real.
                          </p>
                        </div>
                        <Link
                          href="/sistema/operacoes?tab=alerts"
                          className="inline-flex items-center gap-2 rounded-lg border border-slate-800 bg-[#090D17] hover:bg-[#111827] hover:border-sky-500/40 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:text-white transition-colors w-fit"
                        >
                          <span>Configurar Alertas</span>
                          <ArrowRight className="h-3.5 w-3.5 text-sky-400" />
                        </Link>
                      </div>
                    )}

                    {canAccessInfra && (
                      <div className="rounded-xl border border-slate-800/90 border-t-2 border-t-sky-400/75 bg-[#0C111D] p-5 flex flex-col justify-between gap-4 hover:border-slate-700/90 transition-colors">
                        <div className="space-y-2">
                          <h3 className="text-sm font-bold text-white flex items-center gap-2">
                            <Activity className="h-4 w-4 text-sky-400 shrink-0" />
                            <span>Central de Infraestrutura</span>
                          </h3>
                          <p className="text-xs text-slate-400 leading-relaxed">
                            Acesso unificado ao Briefing Matinal, Operações, Performance SRVSQL e Memorial (exclusivo MASTER).
                          </p>
                        </div>
                        <Link
                          href="/sistema/infraestrutura"
                          className="inline-flex items-center gap-2 rounded-lg border border-slate-800 bg-[#090D17] hover:bg-[#111827] hover:border-sky-500/40 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:text-white transition-colors w-fit"
                        >
                          <span>Abrir Central</span>
                          <ArrowRight className="h-3.5 w-3.5 text-sky-400" />
                        </Link>
                      </div>
                    )}
                  </div>
                )}
              </section>
            )}

            {/* 4. ACERVO & CARTÓRIO VIRTUAL */}
            {showSection('acervo') && (
              <section className="space-y-3">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h2 className="text-xs font-mono font-bold uppercase tracking-wider text-sky-300">
                    {CONFIG_SECTIONS_META.acervo.label}
                  </h2>
                  <span className="text-[11px] text-slate-400">
                    {CONFIG_SECTIONS_META.acervo.description}
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="rounded-xl border border-slate-800/90 border-t-2 border-t-indigo-400/75 bg-[#0C111D] p-5 flex flex-col justify-between gap-4 hover:border-slate-700/90 transition-colors">
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="text-sm font-bold text-white flex items-center gap-2">
                          <Landmark className="h-4 w-4 text-indigo-400 shrink-0" />
                          <span>Governança do Cartório Virtual</span>
                        </h3>
                        <span className="rounded border border-slate-800 bg-[#090D17] px-2 py-0.5 font-mono text-[10px] font-semibold uppercase text-slate-400 shrink-0">
                          Piloto 7º RI
                        </span>
                      </div>
                      <p className="text-xs text-slate-400 leading-relaxed">
                        Configure autorizações e papéis registrais, agentes determinísticos, regras versionadas e diagnóstico somente leitura WEBRI/Connector.
                      </p>
                    </div>
                    <Link
                      href="/configuracoes/cartorio-virtual"
                      className="inline-flex items-center gap-2 rounded-lg border border-slate-800 bg-[#090D17] hover:bg-[#111827] hover:border-sky-500/40 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:text-white transition-colors w-fit"
                    >
                      <span>Configurar Cartório Virtual</span>
                      <ArrowRight className="h-3.5 w-3.5 text-sky-400" />
                    </Link>
                  </div>

                  <div className="rounded-xl border border-slate-800/90 border-t-2 border-t-teal-400/75 bg-[#0C111D] p-5 flex flex-col justify-between gap-4 hover:border-slate-700/90 transition-colors">
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="text-sm font-bold text-white flex items-center gap-2">
                          <FolderArchive className="h-4 w-4 text-teal-400 shrink-0" />
                          <span>Sessões do Acervo Documental</span>
                        </h3>
                        <span className="rounded border border-slate-800 bg-[#090D17] px-2 py-0.5 font-mono text-[10px] font-semibold uppercase text-slate-400 shrink-0">
                          Siplan Oficial
                        </span>
                      </div>
                      <p className="text-xs text-slate-400 leading-relaxed">
                        Gerencie as sessões de documentos, caminhos UNC (
                        <code className="rounded border border-slate-800 bg-[#090D17] px-1.5 py-0.5 font-mono text-[11px] text-sky-300">
                          \\SRVFILES\imagens\IMAGENS
                        </code>
                        ), drive mapeado e padrões de localização.
                      </p>
                    </div>
                    <Link
                      href="/configuracoes/sessoes"
                      className="inline-flex items-center gap-2 rounded-lg border border-slate-800 bg-[#090D17] hover:bg-[#111827] hover:border-sky-500/40 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:text-white transition-colors w-fit"
                    >
                      <span>Gerenciar Sessões</span>
                      <ArrowRight className="h-3.5 w-3.5 text-sky-400" />
                    </Link>
                  </div>
                </div>
              </section>
            )}
          </>
        )}
      </main>
    </div>
  );
}
