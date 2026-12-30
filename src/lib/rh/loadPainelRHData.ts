import { redirect } from "next/navigation";
import { requireAuth } from "@/lib/auth-helpers";
import { getComunicadosRH, type ComunicadoItem } from "@/app/actions/comunicados";
import { getIndicadoresRH, IndicadoresRH } from "@/app/actions/rh";
import { getAllowedCatalogItemsForUser } from "@/lib/nav-permissions/service";

const ALLOWED_ROLES = ["ADMIN", "RH", "MASTER", "GESTOR", "SUBSTITUTO", "VISITANTE"];

export type RhHubTabId = "comunicados" | "ferias" | "holerites";

export async function loadPainelRHData(options?: { skipComunicados?: boolean }) {
  let currentUser;
  try {
    currentUser = await requireAuth();
  } catch (err) {
    const msg = err instanceof Error ? err.message : "";
    if (
      msg.includes("Sessão encerrada") ||
      msg.includes("Sessão expirada") ||
      msg.includes("revog")
    ) {
      redirect("/login?reason=session_revoked");
    }
    redirect("/login");
  }

  const userRole = currentUser.role || "USER";

  if (!ALLOWED_ROLES.includes(userRole)) {
    redirect("/pessoas");
  }

  let initialComunicados: ComunicadoItem[] = [];
  let initialStats: IndicadoresRH = {
    totalColaboradores: 0,
    holerites: {
      totalProcessados: 0,
      colaboradoresAtendidos: 0,
      hashesValidos: 0,
    },
    ferias: {
      totalProgramadas: 0,
      pendentesProgramacao: 0,
      conflitosLotacao: 0,
      totalAvisosEmitidos: 0,
      avisos: [],
    },
  };

  let allowedTabs: RhHubTabId[] = ["comunicados", "ferias", "holerites"];
  const isRhOperator = ["RH", "ADMIN", "MASTER"].includes(String(userRole).toUpperCase());
  let canAtivacaoAcesso = isRhOperator;
  let canMeuEspaco = true;

  try {
    const [comunicadosRes, statsRes, navRes] = await Promise.allSettled([
      options?.skipComunicados ? Promise.resolve([]) : getComunicadosRH(),
      getIndicadoresRH(),
      getAllowedCatalogItemsForUser({
        id: currentUser.id,
        role: userRole,
        tenantId: currentUser.tenantId || "",
        departamento: currentUser.departamento || null,
      }),
    ]);
    if (comunicadosRes.status === "fulfilled") {
      initialComunicados = comunicadosRes.value || [];
    } else {
      console.error("Erro ao carregar comunicados do banco:", comunicadosRes.reason);
    }
    if (statsRes.status === "fulfilled" && statsRes.value) {
      initialStats = statsRes.value;
    } else if (statsRes.status === "rejected") {
      console.error("Erro ao carregar indicadores RH do banco:", statsRes.reason);
    }
    if (navRes.status === "fulfilled" && navRes.value.enabled && userRole !== "MASTER") {
      const allowedSet = new Set(navRes.value.allowedItemIds);
      const nextTabs: RhHubTabId[] = [];
      if (allowedSet.has("gestao_comunicados")) nextTabs.push("comunicados");
      if (allowedSet.has("rh_ferias")) nextTabs.push("ferias");
      if (allowedSet.has("rh_holerites")) nextTabs.push("holerites");
      allowedTabs = nextTabs;
      canAtivacaoAcesso = isRhOperator && allowedSet.has("rh_ativacao_acesso");
      canMeuEspaco = [
        "minha_central",
        "comunicados",
        "minha_it",
        "ferias",
        "holerites",
      ].some((id) => allowedSet.has(id));
    }
  } catch (err) {
    console.error("Erro ao carregar dados de RH do banco:", err);
  }

  return {
    session: { user: currentUser },
    userRole,
    userName: currentUser.name || "Administrador",
    initialComunicados,
    initialStats,
    allowedTabs,
    canAtivacaoAcesso,
    canMeuEspaco,
  };
}
