import { navigationGroups } from "@/components/fiorix/navigation";
import { isAprendaMaisEnabledForRole } from "@/lib/aprenda-mais/feature-flags";

export type Role = string;

type NavGroup = (typeof navigationGroups)[keyof typeof navigationGroups];

/**
 * Aprenda Mais no menu LEGADO (Permissões de Menu V1 desligado): o grupo aparece para
 * FINANCEIRO e para os perfis de curadoria. Os demais perfis de leitura (USER, RH,
 * COLABORADOR) recebem o item pelo motor de Permissões de Menu (allowedItemIds),
 * que é o modo padrão em produção; no legado preservamos os menus já homologados.
 */
const APRENDA_MAIS_LEGACY_MENU_ROLES = ["FINANCEIRO", "ADMIN", "MASTER", "SUBSTITUTO"];
const APRENDA_MAIS_CURATOR_MENU_ROLES = ["ADMIN", "MASTER", "SUBSTITUTO"];

export function filterNavigationByRole(
  role: Role = "USER",
  allowedItemIds?: string[]
) {
  // Se allowedItemIds foi fornecido dinamicamente (Feature Flag ativa no servidor)
  if (Array.isArray(allowedItemIds)) {
    const isMaster = role === "MASTER";
    const allowedSet = new Set(allowedItemIds);
    const filteredGroups: Record<string, NavGroup> = {};

    for (const [key, group] of Object.entries(navigationGroups)) {
      if (key === "master" && !isMaster) continue;

      const visibleItems = group.items.filter((item: { id?: string; isMasterOnly?: boolean }) => {
        if (!item.id) return false;
        if (item.isMasterOnly && !isMaster) return false;
        return allowedSet.has(item.id);
      });

      const isGroupHrefAllowed = (group as { href?: string }).href
        ? allowedSet.has(key) || visibleItems.length > 0
        : false;

      if (visibleItems.length > 0 || isGroupHrefAllowed) {
        filteredGroups[key] = {
          ...group,
          items: visibleItems,
        };
      }
    }

    return filteredGroups;
  }

  const isColaborador = role === "COLABORADOR";
  const isRH = role === "RH";
  const isSubstituto = role === "SUBSTITUTO" || role === "VISITANTE";
  const isUser = role === "USER";
  const isFinanceiro = role === "FINANCEIRO";

  const filteredGroups: Record<string, NavGroup> = {};

  for (const [key, group] of Object.entries(navigationGroups)) {
    // MASTER: Apenas o MASTER vê o grupo 'master'
    if (key === "master" && role !== "MASTER") continue;

    // APRENDA MAIS: tratado de forma isolada (menor privilégio + feature flag do módulo)
    if (key === "aprendaMais") {
      if (!APRENDA_MAIS_LEGACY_MENU_ROLES.includes(role) || !isAprendaMaisEnabledForRole(role)) continue;
      const aprendaItems = group.items.filter(
        (item) =>
          (item as { id?: string }).id !== "aprenda_mais_gestao" ||
          APRENDA_MAIS_CURATOR_MENU_ROLES.includes(role)
      );
      if (aprendaItems.length > 0) {
        filteredGroups[key] = { ...group, items: aprendaItems };
      }
      continue;
    }

    // FINANCEIRO: somente APRENDA MAIS (acima), COMUNICAÇÃO INTERNA e MEU ESPAÇO pessoal
    if (isFinanceiro) {
      if (key !== "comunicacaoInterna" && key !== "pessoas") continue;
      const financeiroItems = group.items.filter((item) => {
        if (key === "pessoas") {
          return (
            item.href === "/pessoas" ||
            item.href.startsWith("/pessoas/comunicados") ||
            item.href === "/minha-it" ||
            item.href.startsWith("/pessoas/ferias") ||
            item.href.startsWith("/pessoas/holerites")
          );
        }
        return item.href === "/mensagens";
      });
      if (financeiroItems.length > 0) {
        filteredGroups[key] = { ...group, items: financeiroItems };
      }
      continue;
    }
    if (key === "documental" && !["ADMIN", "MASTER", "SUBSTITUTO", "VISITANTE"].includes(role)) continue;
    if (key === "agendaInteligente" && !["ADMIN", "MASTER", "SUBSTITUTO", "VISITANTE"].includes(role)) continue;
    if (key === "cartorioVirtual" && !["ADMIN", "MASTER", "SUBSTITUTO", "VISITANTE", "COLABORADOR"].includes(role)) continue;
    if (key === "qualificacaoRegistral" && !["ADMIN", "MASTER", "SUBSTITUTO", "COLABORADOR"].includes(role)) continue;

    // COLABORADOR: vê 'operacional', 'comunicacaoInterna', 'agendaInteligente' e 'pessoas' (MEU ESPAÇO)
    if (
      isColaborador &&
      key !== "cartorioVirtual" &&
      key !== "qualificacaoRegistral" &&
      key !== "pessoas" &&
      key !== "comunicacaoInterna" &&
      key !== "agendaInteligente" &&
      key !== "operacional"
    )
      continue;

    // RH: vê 'comunicacaoInterna', 'agendaInteligente', 'trabalho' (RECURSOS HUMANOS: Comunicados, Férias, Holerites) e 'pessoas' (MEU ESPAÇO)
    if (
      isRH &&
      key !== "pessoas" &&
      key !== "comunicacaoInterna" &&
      key !== "agendaInteligente" &&
      key !== "trabalho"
    )
      continue;

    // SUBSTITUTO / VISITANTE: não vê sistema
    if (isSubstituto && key === "sistema") continue;

    // USER: não vê SISTEMA & TECNOLOGIA, INSTRUÇÕES DE TRABALHO nem RECURSOS HUMANOS (gestão)
    if (isUser && (key === "sistema" || key === "governancaIts" || key === "trabalho")) continue;

    const visibleItems = group.items.filter((item) => {
      if ((item as { isMasterOnly?: boolean }).isMasterOnly && role !== "MASTER") {
        return false;
      }
      // Itens de gestão em RECURSOS HUMANOS ('trabalho')
      if (key === "trabalho") {
        if (isRH || role === "ADMIN" || role === "MASTER" || role === "GESTOR") {
          return true;
        }
        if (isSubstituto) {
          return (item as { id?: string }).id === "gestao_comunicados";
        }
        return false;
      }

      // Rastreio oculto para RH
      if (isRH && (item.href === "/trajetoria-titulo" || item.label === "Rastreio" || item.label === "Rastreio do Título")) {
        return false;
      }

      // COLABORADOR: em 'operacional' vê Rastreio, Impressões e Espera; em 'pessoas' vê todo MEU ESPAÇO
      if (isColaborador) {
        if (key === "qualificacaoRegistral") {
          return (item as { id?: string }).id !== "qualificacao_painel_oficial";
        }
        if (key === "operacional") {
          return (
            item.href === "/trajetoria-titulo" ||
            item.href === "/controle-impressoes" ||
            item.href === "/espera"
          );
        }
        if (key === "pessoas") {
          return (
            item.href === "/pessoas" ||
            item.href.startsWith("/pessoas/comunicados") ||
            item.href === "/minha-it" ||
            item.href.startsWith("/pessoas/ferias") ||
            item.href.startsWith("/pessoas/holerites")
          );
        }
      }

      if (isRH) {
        return true;
      }
      if (isSubstituto) {
        return true;
      }
      // Espera oculto para perfil USER (exclusivo para liderança e colaboradores)
      if (isUser && item.href === "/espera") {
        return false;
      }

      if (isUser) {
        if (
          item.href === "/espera" ||
          item.href === "/bi/importacoes" ||
          item.href === "/configuracoes" ||
          item.href.startsWith("/administracao") ||
          item.href.startsWith("/sistema") ||
          item.href.startsWith("/configuracoes")
        ) {
          return false;
        }
        return true;
      }
      return true;
    });

    if (visibleItems.length > 0 || Boolean((group as { href?: string }).href)) {
      filteredGroups[key] = {
        ...group,
        items: visibleItems,
      };
    }
  }

  return filteredGroups;
}
