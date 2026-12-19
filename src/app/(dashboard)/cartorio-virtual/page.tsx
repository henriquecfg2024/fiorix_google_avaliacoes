import React from "react";
import { exigirAcessoRotaCartorioVirtual } from "@/lib/cartorio-virtual/permissions";
import {
  listarPedidosCartorioVirtual,
  montarResumoVisaoGeralCartorioVirtual,
  obterResumoAuxiliarVisaoGeralCartorioVirtual,
} from "@/lib/cartorio-virtual/repository";
import type { FiltroConferenciaEscrevente } from "@/lib/cartorio-virtual/types";
import {
  VisaoGeralDinamicaClient,
  type FiltroKpiVisaoGeral,
} from "@/components/cartorio-virtual/VisaoGeralDinamicaClient";

const KPI_VALIDOS = new Set<string>(["TODOS", "REVISAO", "ATUALIZACAO", "DEVOLVIDO"]);

export default async function CartorioVirtualVisaoGeralPage({
  searchParams,
}: {
  searchParams?:
    | Promise<Record<string, string | string[] | undefined>>
    | Record<string, string | string[] | undefined>;
}) {
  const ctx = await exigirAcessoRotaCartorioVirtual("/cartorio-virtual");
  const sp = searchParams ? await Promise.resolve(searchParams) : {};

  const kpiParam = typeof sp.kpi === "string" ? sp.kpi.toUpperCase() : "TODOS";
  const kpiInicial: FiltroKpiVisaoGeral = KPI_VALIDOS.has(kpiParam)
    ? (kpiParam as FiltroKpiVisaoGeral)
    : "TODOS";

  const confParam = typeof sp.conferencia === "string" ? sp.conferencia.toUpperCase() : "TODOS";
  const conferenciaInicial: FiltroConferenciaEscrevente =
    confParam === "CONFERIDO" || confParam === "NAO_CONFERIDO" || confParam === "DEVOLVIDO"
      ? confParam
      : "TODOS";

  const buscaInicial = typeof sp.busca === "string" ? sp.busca : "";

  const [{ pedidos, migracaoPendente, ambienteSintetico }, auxiliar] = await Promise.all([
    listarPedidosCartorioVirtual(ctx.tenantId),
    obterResumoAuxiliarVisaoGeralCartorioVirtual(ctx.tenantId),
  ]);

  const resumo = montarResumoVisaoGeralCartorioVirtual({
    pedidos,
    anotacoesAbertas: auxiliar.anotacoesAbertas,
    lotesImpressaoGerados: auxiliar.lotesImpressaoGerados,
    migracaoPendente,
    ambienteSintetico,
  });

  return (
    <VisaoGeralDinamicaClient
      resumo={resumo}
      pedidos={pedidos}
      contagemAnotacoesPorPedido={auxiliar.contagemAnotacoesPorPedido}
      kpiInicial={kpiInicial}
      conferenciaInicial={conferenciaInicial}
      buscaInicial={buscaInicial}
    />
  );
}
