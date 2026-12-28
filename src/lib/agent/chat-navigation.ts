import { evaluateRouteAccessFromAllowedIds } from '@/lib/nav-permissions/evaluator';
import type { NavCatalogItem } from '@/lib/nav-permissions/types';
import { normalizeSearchText, rankCatalogScreens } from '@/lib/navigation/global-search';

export interface ChatHistoryTurn {
  role: 'user' | 'agent';
  content: string;
}

export interface ChatItContext {
  itTitulo?: string;
  itVersao?: string;
  itDepartamento?: string;
  itPapel?: string;
  isResponsavel?: boolean;
}

const DIRECT_PROTOCOLO_REGEX =
  /\b(?:abrir|rastrear|consultar|ver|buscar|localizar)?\s*(?:o\s+)?(?:protocolo|prenota[çc][ãa]o|t[íi]tulo)\s*(?:n[º°o.]*\s*)?(\d{3,9})\b/i;

const DIRECT_MATRICULA_REGEX =
  /\b(?:abrir|pesquisar|consultar|ver|buscar|localizar)?\s*(?:a\s+)?(?:matr[íi]cula|lv\.?\s*2)\s*(?:n[º°o.]*\s*)?(\d{1,8})\b/i;

const INFO_MATRICULA_INTENT_REGEX =
  /\b(quem|propriet[aá]ri|titular|dono|onus|ônus|indisponib|penhora|hipoteca|usufruto|gravame|bloqueio|ultimo\s+ato|último\s+ato|resumo|consta|descrev|descri[cç][aã]o|im[oó]vel|filia[cç]|sql|contribuinte|fale\s+sobre|informe\s+sobre|dados\s+d[aeo]|qual\b)/i;

const MATRICULA_NUMBER_IN_TEXT_REGEX = /\b(?:matr[íi]cula|lv\.?\s*2)\s*(?:n[º°o.]*\s*)?(\d[\d.]{0,9})\b/i;

const MODULOS_CONSULTA_MATRICULA = [
  'pesquisa_registral_documental',
  'visualizador_documental',
  'gestao_documental',
  'qualificacao_registral_mesa',
  'mapa_registral_central',
  'reurb_central',
  'cv_visao_geral',
];

const PAPEIS_BLOQUEADOS_MATRICULA_CHAT = new Set(['RH', 'VISITANTE']);

/**
 * Detecta perguntas informacionais sobre uma matrícula específica (ex.:
 * "quem é o proprietário da matrícula 42212?", "há ônus na matrícula 36915?"),
 * sem interferir em comandos puros de navegação ("abrir matrícula 247360").
 */
export function detectInformationalMatriculaQuestion(
  message: string,
): { matricula: number } | null {
  const text = String(message || '').trim();
  if (!text) return null;
  if (!INFO_MATRICULA_INTENT_REGEX.test(text)) return null;

  const matMatch = MATRICULA_NUMBER_IN_TEXT_REGEX.exec(text);
  if (!matMatch?.[1]) return null;
  const digits = matMatch[1].replace(/\D+/g, '');
  if (!digits || digits.length > 8) return null;
  const matricula = Number.parseInt(digits, 10);
  if (!Number.isSafeInteger(matricula) || matricula <= 0) return null;
  return { matricula };
}

/**
 * Valida permissão RBAC/LGPD para leitura do Backup OCR LV2 dentro do Assistente FIORIX.
 */
export function canUserReadMatriculaInChat(params: {
  role: string;
  enabled: boolean;
  allowedIds: Set<string>;
}): boolean {
  const role = String(params.role || '').toUpperCase();
  if (PAPEIS_BLOQUEADOS_MATRICULA_CHAT.has(role)) return false;
  if (!params.enabled || role === 'MASTER' || role === 'ADMIN') return true;
  return MODULOS_CONSULTA_MATRICULA.some((id) => params.allowedIds.has(id));
}

/**
 * Gera a seção do prompt de sistema com EXCLUSIVAMENTE as telas permitidas ao usuário.
 */
export function buildCatalogPromptSection(allowedItems: NavCatalogItem[]): string {
  const navigable = allowedItems.filter((item) => !item.isCapabilityOnly && !item.href.includes('#'));
  const lines = navigable.map((item) => {
    const desc = item.description ? ` — ${item.description}` : '';
    return `- ${item.label} (${item.groupLabel}) → [${item.label}](${item.href})${desc}`;
  });
  lines.push('- Minha Conta (CONTA) → [Minha Conta](/minha-conta) — Configurações pessoais, perfil e segurança');
  return lines.join('\n');
}

/**
 * Detecta intenção direta de abrir/rastrear um protocolo ou matrícula.
 * Respeita estritamente `allowedIds` para nunca expor link não permitido.
 */
export function detectDirectEntityIntent(
  message: string,
  allowedIds: Set<string>
): { reply: string; actionHref?: string } | null {
  const text = String(message || '').trim();
  if (!text) return null;

  const protMatch = DIRECT_PROTOCOLO_REGEX.exec(text);
  if (protMatch?.[1]) {
    const numero = protMatch[1];
    if (!allowedIds.has('rastreio')) {
      return {
        reply: `O seu perfil atual não possui acesso ao módulo de Rastreio para consultar o protocolo ${numero}. Caso precise dessa consulta, solicite liberação ao administrador do cartório.`,
      };
    }
    const href = `/protocolo/${encodeURIComponent(numero)}`;
    return {
      reply: `Localizei a ação direta para o protocolo **${numero}**. Clique abaixo para abrir a Ficha do Protocolo completa (trajetória, metas, tarefas, retornos e impressões):\n\n[Abrir Ficha do Protocolo ${numero}](${href})`,
      actionHref: href,
    };
  }

  const matMatch = DIRECT_MATRICULA_REGEX.exec(text);
  if (matMatch?.[1]) {
    const numero = matMatch[1];
    const links: string[] = [];
    let actionHref: string | undefined;

    const canViewFicha = [
      'pesquisa_registral_documental',
      'visualizador_documental',
      'gestao_documental',
      'mapa_registral_central',
      'reurb_central',
      'cv_visao_geral',
    ].some((id) => allowedIds.has(id));

    if (canViewFicha) {
      const fichaHref = `/matricula/${encodeURIComponent(numero)}`;
      links.push(`• [Ficha da Matrícula ${numero}](${fichaHref})`);
      actionHref = fichaHref;
    }
    if (allowedIds.has('pesquisa_registral_documental')) {
      const pesqHref = `/gestao-documental/pesquisa?matricula=${encodeURIComponent(numero)}`;
      links.push(`• [Pesquisar Matrícula ${numero}](${pesqHref})`);
      if (!actionHref) actionHref = pesqHref;
    }
    if (allowedIds.has('visualizador_documental')) {
      const visHref = `/visualizador-documental?matricula=${encodeURIComponent(numero)}`;
      links.push(`• [Abrir Matrícula ${numero} no Visualizador LV2](${visHref})`);
      if (!actionHref) actionHref = visHref;
    }

    if (links.length === 0) {
      return {
        reply: `O seu perfil atual não possui acesso à Pesquisa Registral ou ao Visualizador para consultar a matrícula ${numero}. Caso precise desse acesso, fale com a administração do cartório.`,
      };
    }

    return {
      reply: `Preparei os atalhos para a matrícula **${numero}**:\n\n${links.join('\n')}`,
      actionHref,
    };
  }

  return null;
}

/**
 * Remove links Markdown internos cuja rota não seja permitida ao usuário.
 * Links proibidos são convertidos para texto simples `[Label](/rota)` → `Label`.
 */
export function sanitizeReplyLinksByPermission(
  reply: string,
  params: { role: string; enabled: boolean; allowedItemIds: string[] }
): string {
  const { role, enabled, allowedItemIds } = params;
  return String(reply || '').replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (full, label: string, rawHref: string) => {
    const href = String(rawHref || '').trim();
    if (!href.startsWith('/')) {
      return full;
    }
    const check = evaluateRouteAccessFromAllowedIds({
      pathname: href,
      role,
      enabled,
      allowedItemIds,
    });
    return check.allowed ? full : label;
  });
}

/**
 * Fallback determinístico e seguro baseado exclusivamente no catálogo permitido ao usuário.
 */
export function buildFallbackReplyFromCatalog(
  question: string,
  allowedItems: NavCatalogItem[],
  context?: ChatItContext
): string {
  const allowedIds = new Set(allowedItems.map((i) => i.id));
  const direct = detectDirectEntityIntent(question, allowedIds);
  if (direct) return direct.reply;

  const q = normalizeSearchText(question);

  if (q.includes('nome') && (q.includes('it') || q.includes('minha'))) {
    if (context?.itTitulo) {
      const versao = context.itVersao ? ` (versão ${context.itVersao})` : '';
      const dept = context.itDepartamento ? ` do setor ${context.itDepartamento}` : '';
      const link = allowedIds.has('minha_it') ? '\n\n[Ir para Minha IT](/minha-it)' : '';
      return `A IT aberta nesta página é **${context.itTitulo}**${versao}${dept}.${link}`;
    }
    if (allowedIds.has('minha_it')) {
      return 'Para consultar o título e a versão da sua Instrução de Trabalho oficial, abra a tela Minha IT:\n\n[Ir para Minha IT](/minha-it)';
    }
    return 'Não há uma Instrução de Trabalho aberta nesta página e o módulo Minha IT não está habilitado para o seu perfil.';
  }

  if (q.includes('responsavel') && context?.itTitulo) {
    const link = allowedIds.has('minha_it') ? '\n\n[Gerenciar Minha IT](/minha-it)' : '';
    if (context.isResponsavel) {
      return `Sim. Você é o Responsável Técnico da IT **${context.itTitulo}**.${link}`;
    }
    return `Nesta IT (**${context.itTitulo}**), seu papel atual é **${context.itPapel || 'Colaborador'}**.${link}`;
  }

  if (q.includes('ciencia') && allowedIds.has('minha_it')) {
    return 'A **ciência** confirma formalmente que o colaborador leu e compreendeu a versão vigente de um documento ou instrução. Sempre que houver nova versão, uma nova ciência é solicitada.\n\n[Ir para Minha IT](/minha-it)';
  }

  const matched = rankCatalogScreens(allowedItems, question, 5);
  if (matched.length > 0 && q.length >= 2) {
    const bullets = matched.map((item) => `• [${item.label}](${item.href})`).join('\n');
    return `Encontrei estas telas disponíveis para o seu perfil:\n\n${bullets}\n\nVocê também pode usar **Ctrl+K** para abrir a busca rápida a qualquer momento.`;
  }

  const defaults = allowedItems.filter((item) => !item.isCapabilityOnly && !item.href.includes('#')).slice(0, 5);
  if (defaults.length === 0) {
    return 'Posso te ajudar a navegar pelo FIORIX. Acesse [Minha Conta](/minha-conta) ou pressione **Ctrl+K** para buscar.';
  }
  const defaultBullets = defaults.map((item) => `• [${item.label}](${item.href})`).join('\n');
  return `Como copiloto do FIORIX, posso direcionar você para os módulos liberados ao seu perfil ou abrir protocolos e matrículas (ex.: "abrir protocolo 644354"):\n\n${defaultBullets}`;
}
