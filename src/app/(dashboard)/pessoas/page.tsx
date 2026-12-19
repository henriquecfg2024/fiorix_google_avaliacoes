import React from "react";
import Link from "next/link";
import { auth } from "@/auth";
import { redirect } from "next/navigation";
import { isRedirectError } from "next/dist/client/components/redirect";
import { CentralResumo } from "@/components/pessoas/CentralResumo";
import { CentralPendenciasPanel } from "@/components/pendencias/CentralPendenciasPanel";
import { PageHeader } from "@/components/ui/PageHeader";
import { requireAuth } from "@/lib/auth-helpers";
import { getAllowedCatalogItemsForUser } from "@/lib/nav-permissions/service";
import {
  loadRecentCienciaReceiptsForUser,
  loadUnifiedPendenciasForUser,
} from "@/lib/pendencias/service";
import { PessoasRepository } from "@/lib/pessoas/repository";
import { getCommunicationSummaryForUser } from "@/lib/pessoas/communicationsSummary";
import { Briefcase, Upload, Send, ShieldCheck } from "lucide-react";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Minha Central | FIORIX Gestão de Qualidade",
};

export default async function PessoasDashboard() {
  let session = null;
  try {
    session = await auth();
  } catch (err) {
    if (isRedirectError(err)) throw err;
    console.error("Auth error:", err);
  }

  if (!session?.user) {
    redirect("/login");
  }

  const tenantId = session.user.tenantId || "";
  const userId = session.user.id || "";
  const userRole = session.user.role || "COLABORADOR";
  const userName = session.user.name || "Colaborador";
  const primeiroNome = userName.trim().split(" ")[0];

  const isGestorOrRh = ["ADMIN", "MASTER", "RH", "SUBSTITUTO"].includes(
    String(userRole).toUpperCase()
  );
  const canFiscalizarIts = ["ADMIN", "MASTER", "SUBSTITUTO"].includes(String(userRole).toUpperCase());

  // Saudação dinâmica conforme horário de Brasília (UTC-3)
  const now = new Date();
  const horaBrasilia = (now.getUTCHours() - 3 + 24) % 24;
  let saudacao = "Olá";
  if (horaBrasilia >= 5 && horaBrasilia < 12) {
    saudacao = "Bom dia";
  } else if (horaBrasilia >= 12 && horaBrasilia < 18) {
    saudacao = "Boa tarde";
  } else {
    saudacao = "Boa noite";
  }

  // Carregamento paralelo de comunicados, férias previstas, holerites e central de pendências
  const authUser = await requireAuth().catch(() => null);
  const [summary, feriasPrevistas, ultimoHolerite, pendenciasSummary, cienciaReceipts, navResult] =
    await Promise.all([
      getCommunicationSummaryForUser(tenantId, userId, userRole),
      tenantId && userId
        ? PessoasRepository.getFeriasPrevistas(tenantId, userId)
            .then((feriasDb) =>
              feriasDb
                ? {
                    dataInicioPrevista: feriasDb.dataInicioPrevista.toISOString(),
                    dataFimPrevista: feriasDb.dataFimPrevista?.toISOString(),
                    dias: feriasDb.dias,
                  }
                : null
            )
            .catch((error) => {
              console.error("Erro ao carregar dados de férias:", error);
              return null;
            })
        : Promise.resolve(null),
      tenantId && userId
        ? PessoasRepository.getHolerites(tenantId, userId)
            .then((holeritesDb) => {
              if (!holeritesDb || holeritesDb.length === 0) return null;
              const ult = holeritesDb[0];
              const mesNomes = [
                "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
                "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro",
                "13º Salário (1ª Parc.)", "13º Salário (2ª Parc.)",
              ];
              const nomeMes = mesNomes[ult.mes - 1] || `${ult.mes}`;
              return {
                competencia: `${nomeMes}/${ult.ano}`,
                disponivel: true,
              };
            })
            .catch((error) => {
              console.error("Erro ao carregar holerites:", error);
              return null;
            })
        : Promise.resolve(null),
      authUser
        ? loadUnifiedPendenciasForUser(authUser).catch(() => ({
            items: [],
            counts: {
              total: 0,
              cienciasTotal: 0,
              comunicados: 0,
              its: 0,
              aprendaMais: 0,
              holerites: 0,
              mensagens: 0,
              agenda: 0,
              urgentes: 0,
            },
          }))
        : Promise.resolve({
            items: [],
            counts: {
              total: 0,
              cienciasTotal: 0,
              comunicados: 0,
              its: 0,
              aprendaMais: 0,
              holerites: 0,
              mensagens: 0,
              agenda: 0,
              urgentes: 0,
            },
          }),
      tenantId && userId
        ? loadRecentCienciaReceiptsForUser(tenantId, userId).catch(() => [])
        : Promise.resolve([]),
      authUser
        ? getAllowedCatalogItemsForUser(authUser).catch(() => null)
        : Promise.resolve(null),
    ]);

  const allowedIds =
    navResult && navResult.enabled && String(userRole).toUpperCase() !== "MASTER"
      ? new Set(navResult.allowedItemIds)
      : null;
  const canRhFerias = !allowedIds || allowedIds.has("rh_ferias");
  const canRhHolerites = !allowedIds || allowedIds.has("rh_holerites");
  const canRhComunicados = !allowedIds || allowedIds.has("gestao_comunicados");
  const canRhIts = canFiscalizarIts && (!allowedIds || allowedIds.has("gestao_its"));
  const showRhPanel =
    isGestorOrRh && (canRhFerias || canRhHolerites || canRhComunicados || canRhIts);
  const rhPanelHref = canRhComunicados
    ? "/sistema/pessoas/comunicados"
    : canRhFerias
      ? "/sistema/pessoas/ferias"
      : canRhHolerites
        ? "/sistema/pessoas/holerites"
        : "/administracao/its?tab=fiscalizacao";

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#070A12] text-slate-800 dark:text-white selection:bg-amber-500/30 transition-colors duration-300 relative overflow-hidden pb-12">
      {/* Background Ambient Glows */}
      <div className="pointer-events-none absolute inset-0">
        <div className="absolute -top-32 left-1/2 h-72 w-[44rem] -translate-x-1/2 rounded-full bg-gradient-to-r from-indigo-500/5 via-purple-500/5 to-cyan-500/5 dark:from-indigo-500/12 dark:via-purple-500/10 dark:to-cyan-500/8 blur-3xl" />
        <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-slate-200 dark:via-white/10 to-transparent" />
      </div>

      <main className="relative mx-auto max-w-[1600px] px-4 py-6 lg:px-8 lg:py-8 space-y-6">
        {/* Breadcrumb automático + Header */}
        <div className="space-y-2 pb-3 border-b border-slate-200 dark:border-white/6">
          <PageHeader
            accentClassName="text-indigo-600 dark:text-indigo-400"
            showBackButton={false}
            className="px-0 pt-0 pb-2 border-b-0"
          />
          <div>
            <div className="flex items-center gap-3">
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
                {saudacao}, {primeiroNome}!
              </h1>
              <span className="rounded-full border border-indigo-500/20 bg-indigo-50 dark:bg-indigo-500/10 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-indigo-700 dark:text-indigo-300">
                MINHA CENTRAL
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Aqui está o resumo das suas atividades, documentos e pendências na Serventia.
            </p>
          </div>
        </div>

        {/* Painel de Gestão & Lançamentos de RH (Condicional ao perfil e às permissões reais) */}
        {showRhPanel && (
          <div className="rounded-[24px] border border-slate-200 dark:border-white/20 bg-white dark:bg-[#0B1020]/90 p-5 shadow-sm backdrop-blur-xl flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <div className="p-2.5 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-600 dark:bg-indigo-500/10 dark:border-indigo-500/20 dark:text-indigo-400 shrink-0">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Painel de Gestão &amp; Lançamentos de RH
                  </h3>
                  <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200 dark:bg-indigo-500/15 dark:text-indigo-300 dark:border-indigo-500/25 uppercase tracking-wider">
                    {userRole}
                  </span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Acesso direto para realizar seus lançamentos operacionais e fiscalizações:
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {canRhFerias && (
                <Link
                  href="/sistema/pessoas/ferias"
                  className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700 border border-slate-200 hover:border-slate-300 dark:bg-white/[0.04] dark:hover:bg-white/[0.08] dark:text-slate-200 dark:border-white/10 dark:hover:border-white/20 transition-all flex items-center gap-1.5 shadow-xs"
                >
                  <Briefcase className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                  <span>Lançar Férias</span>
                </Link>
              )}
              {canRhHolerites && (
                <Link
                  href="/sistema/pessoas/holerites"
                  className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700 border border-slate-200 hover:border-slate-300 dark:bg-white/[0.04] dark:hover:bg-white/[0.08] dark:text-slate-200 dark:border-white/10 dark:hover:border-white/20 transition-all flex items-center gap-1.5 shadow-xs"
                >
                  <Upload className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                  <span>Lançar Holerite</span>
                </Link>
              )}
              {canRhComunicados && (
                <Link
                  href="/sistema/pessoas/comunicados"
                  className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700 border border-slate-200 hover:border-slate-300 dark:bg-white/[0.04] dark:hover:bg-white/[0.08] dark:text-slate-200 dark:border-white/10 dark:hover:border-white/20 transition-all flex items-center gap-1.5 shadow-xs"
                >
                  <Send className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                  <span>Gestão Comunicados</span>
                </Link>
              )}
              {canRhIts ? (
                <Link
                  href="/administracao/its?tab=fiscalizacao"
                  className="px-4 py-2 rounded-xl bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 text-xs font-bold text-white shadow-md shadow-indigo-600/20 border border-indigo-400/30 transition-all flex items-center gap-1.5"
                >
                  <ShieldCheck className="w-3.5 h-3.5 text-white" />
                  <span>Fiscalizar ITs</span>
                </Link>
              ) : (
                <Link
                  href={rhPanelHref}
                  className="px-4 py-2 rounded-xl bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 text-xs font-bold text-white shadow-md shadow-indigo-600/20 border border-indigo-400/30 transition-all flex items-center gap-1.5"
                >
                  <ShieldCheck className="w-3.5 h-3.5 text-white" />
                  <span>Painel de RH</span>
                </Link>
              )}
            </div>
          </div>
        )}

        {/* Resumo de Cards (3 Cards + Rodapé de Privacidade) */}
        <CentralResumo
          summary={summary}
          ferias={feriasPrevistas}
          ultimoHolerite={ultimoHolerite}
        />

        {/* Central Unificada de Pendências e Ciências */}
        <CentralPendenciasPanel
          initialSummary={pendenciasSummary}
          receipts={cienciaReceipts}
        />
      </main>
    </div>
  );
}
