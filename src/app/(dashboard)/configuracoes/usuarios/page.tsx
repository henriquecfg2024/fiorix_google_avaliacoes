import React from 'react';
import { getUsers } from '@/app/actions/admin';
import { listarNomesDepartamentos } from '@/app/actions/departamentos';
import Link from 'next/link';
import { UserListTable } from '@/components/configuracoes/UserListTable';
import { CreateUserForm } from '@/components/configuracoes/CreateUserForm';
import { auth } from '@/auth';
import { ArrowLeft, Users, CheckCircle2, Info } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';

export default async function UsuariosConfigPage() {
  const session = await auth();
  const currentUserRole = session?.user?.role || 'USER';
  const usuarios = await getUsers();
  let departamentosDb: string[] = [];
  try {
    departamentosDb = await listarNomesDepartamentos();
  } catch {
    // Fallback: usar departamentos dos próprios usuários
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 selection:bg-amber-500/30 dark:bg-[#070A12] dark:text-white transition-colors duration-300 relative overflow-hidden">
      <div className="pointer-events-none absolute inset-0">
        <div className="absolute -top-32 left-1/2 h-72 w-[44rem] -translate-x-1/2 rounded-full bg-gradient-to-r from-indigo-500/12 via-amber-500/10 to-cyan-500/8 blur-3xl" />
        <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-slate-200 to-transparent dark:via-white/10" />
      </div>

      <main className="relative mx-auto max-w-[1600px] px-4 py-6 lg:px-8 lg:py-8 space-y-6">
        {/* Cabeçalho */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-2 border-b border-slate-200 dark:border-white/6">
          <div>
            <div className="flex items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-400">
              <Link href="/configuracoes" className="hover:text-amber-700 dark:hover:text-amber-300 transition-colors">
                Configurações
              </Link>
              <span className="text-slate-400 dark:text-slate-600">/</span>
              <span className="font-semibold text-amber-700 dark:text-amber-300">Usuários</span>
            </div>
            <div className="flex items-center gap-3 mt-1">
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
                Gestão de Usuários do Cartório
              </h1>
              <Badge className="rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-amber-800 dark:border-amber-500/20 dark:bg-amber-500/10 dark:text-amber-300">
                FONTE ÚNICA 7º RI
              </Badge>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link href="/sistema/pessoas/ativacao-acesso">
              <Button variant="outline" className="gap-2 border-indigo-300 bg-indigo-50 text-indigo-800 hover:bg-indigo-100 dark:border-indigo-400/30 dark:bg-indigo-500/10 dark:text-indigo-200 dark:hover:bg-indigo-500/20 text-xs font-semibold">
                Ativação de Acesso
              </Button>
            </Link>
            <Link href="/configuracoes">
              <Button variant="outline" className="gap-2 border-slate-300 bg-white text-slate-700 hover:bg-slate-100 dark:border-white/12 dark:bg-white/[0.04] dark:text-white dark:hover:bg-white/[0.08] text-xs font-semibold">
                <ArrowLeft className="h-3.5 w-3.5" />
                Voltar para Configurações
              </Button>
            </Link>
          </div>
        </div>

        {/* Card Informativo Origem dos Dados */}
        <div className="p-4 rounded-2xl border border-indigo-200 bg-indigo-50/90 text-xs text-slate-700 dark:border-indigo-500/25 dark:bg-indigo-950/25 dark:text-slate-300 flex items-start gap-3">
          <Info className="w-5 h-5 text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5" />
          <div>
            <strong className="text-slate-900 dark:text-white block font-semibold mb-0.5">Origem Oficial de Dados do Cartório</strong>
            Todos os colaboradores cadastrados nesta tela são automaticamente sincronizados e utilizados pelo RH para{' '}
            <strong className="text-indigo-800 dark:text-indigo-300">Comunicados Internos</strong>,{' '}
            <strong className="text-indigo-800 dark:text-indigo-300">Validação 1-para-1 de Holerites por CPF</strong>,{' '}
            <strong className="text-indigo-800 dark:text-indigo-300">Planejamento de Férias</strong> e na{' '}
            <strong className="text-indigo-800 dark:text-indigo-300">Matriz de Polivalência de ITs</strong>.
          </div>
        </div>

        {/* Formulário Cadastrar Novo Usuário */}
        <CreateUserForm departamentosDb={departamentosDb} />

        {/* Tabela de Usuários Cadastrados */}
        <div className="rounded-[24px] border border-slate-200 bg-white p-6 shadow-sm dark:border-white/20 dark:bg-[#0B1020]/90 backdrop-blur-xl space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Users className="h-5 w-5 text-cyan-700 dark:text-cyan-300" />
              <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
                Quadro Oficial de Colaboradores & Usuários ({usuarios.length})
              </h2>
            </div>
          </div>

          <UserListTable usuarios={usuarios} currentUserRole={currentUserRole} departamentosDisponiveis={departamentosDb} />
        </div>

        {/* Card Verde Final */}
        <div className="p-4 rounded-2xl border border-emerald-200 bg-emerald-50/90 text-xs text-emerald-900 dark:border-emerald-500/25 dark:bg-emerald-950/20 dark:text-emerald-300 flex items-center gap-3">
          <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
          <div>
            <strong className="text-emerald-950 dark:text-white">Base Única Oficial (7º RI SP):</strong> Estes colaboradores constituem a base fidedigna integrada para o Painel de Governança RH, Instruções de Trabalho (ITs) e Matriz de Polivalência.
          </div>
        </div>
      </main>
    </div>
  );
}
