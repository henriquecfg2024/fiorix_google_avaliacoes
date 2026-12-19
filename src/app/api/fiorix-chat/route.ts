import { NextRequest, NextResponse } from 'next/server';
import { GoogleGenerativeAI } from '@google/generative-ai';
import { requireAuth } from '@/lib/auth-helpers';
import { removeEmojis } from '@/lib/agent/speech';
import {
  buildCatalogPromptSection,
  buildFallbackReplyFromCatalog,
  type ChatHistoryTurn,
  detectDirectEntityIntent,
  sanitizeReplyLinksByPermission,
} from '@/lib/agent/chat-navigation';
import { getAllowedCatalogItemsForUser } from '@/lib/nav-permissions/service';
import type { NavCatalogItem } from '@/lib/nav-permissions/types';

// ─── Rate limiting simples em memória com purga automática ────
const rateLimitMap = new Map<string, { count: number; resetAt: number }>();
const RATE_LIMIT = 40; // max 40 requests por hora por usuário
const RATE_WINDOW = 60 * 60 * 1000; // 1 hora

function checkRateLimit(userId: string): boolean {
  const now = Date.now();
  if (rateLimitMap.size > 250) {
    for (const [id, entry] of rateLimitMap.entries()) {
      if (now > entry.resetAt) rateLimitMap.delete(id);
    }
  }

  const entry = rateLimitMap.get(userId);
  if (!entry || now > entry.resetAt) {
    rateLimitMap.set(userId, { count: 1, resetAt: now + RATE_WINDOW });
    return true;
  }
  if (entry.count >= RATE_LIMIT) return false;
  entry.count++;
  return true;
}

function sanitizeInput(val: unknown, maxLen = 120): string {
  if (typeof val !== 'string') return '';
  return val.replace(/[\r\n\t]/g, ' ').trim().slice(0, maxLen);
}

function sanitizeHistory(rawHistory: unknown): ChatHistoryTurn[] {
  if (!Array.isArray(rawHistory)) return [];
  const turns: ChatHistoryTurn[] = [];
  for (const item of rawHistory.slice(-8)) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const role = rec.role === 'user' || rec.role === 'agent' ? rec.role : null;
    const content = sanitizeInput(rec.content, 400);
    if (role && content) {
      turns.push({ role, content });
    }
  }
  return turns;
}

function buildGeminiContents(history: ChatHistoryTurn[], currentMessage: string) {
  const contents: Array<{ role: 'user' | 'model'; parts: Array<{ text: string }> }> = [];

  for (const turn of history) {
    const geminiRole = turn.role === 'agent' ? 'model' : 'user';
    if (contents.length === 0 && geminiRole === 'model') {
      continue;
    }
    const last = contents[contents.length - 1];
    if (last && last.role === geminiRole) {
      last.parts[0]!.text = `${last.parts[0]!.text}\n${turn.content}`;
    } else {
      contents.push({ role: geminiRole, parts: [{ text: turn.content }] });
    }
  }

  const last = contents[contents.length - 1];
  if (last && last.role === 'user') {
    last.parts[0]!.text = `${last.parts[0]!.text}\n${currentMessage}`;
  } else {
    contents.push({ role: 'user', parts: [{ text: currentMessage }] });
  }

  return contents;
}

function buildSystemPrompt(user: {
  name: string;
  role: string;
  departamento?: string;
  pathname?: string;
  itTitulo?: string;
  itCodigo?: string;
  itVersao?: string;
  itDepartamento?: string;
  itPapel?: string;
  isResponsavel?: boolean;
  allowedItems: NavCatalogItem[];
}): string {
  const catalogSection = buildCatalogPromptSection(user.allowedItems);

  const itSection = user.itTitulo
    ? `\nINFORMAÇÕES DA IT ABERTA PELO USUÁRIO:
- Título da IT: "${user.itTitulo}"
- Código: ${user.itCodigo || 'não informado'}
- Versão: ${user.itVersao || 'não informada'}
- Setor/Departamento: ${user.itDepartamento || 'não informado'}
- Papel nesta IT: ${user.itPapel || 'Colaborador'}
- Responsável Técnico: ${user.isResponsavel ? 'SIM' : 'NÃO'}\n`
    : '';

  return `Você é o FIORIX, assistente corporativo do 7º Oficial de Registro de Imóveis de São Paulo (7º RISP).
Tom de voz: refinado, ágil, educado, calmo e prestativo.
REGRA OBRIGATÓRIA: NÃO use nenhum emoji ou símbolo pictográfico. Texto objetivo (máximo 120 palavras).

ROTA / TELA ATUAL:
- ${user.pathname || '/dashboard'}

MÓDULOS E LINKS PERMITIDOS PARA ESTE USUÁRIO (USE SOMENTE ESTES):
${catalogSection}
${itSection}
REGRAS:
1. Sempre que sugerir uma tela, use o link Markdown exato da lista acima.
2. NUNCA sugira ou crie links para rotas que não estejam na lista acima.
3. Para abrir protocolo ou matrícula específica, use os padrões permitidos: /trajetoria-titulo?p=NUMERO, /gestao-documental/pesquisa?matricula=NUMERO ou /visualizador-documental?matricula=NUMERO (apenas se o respectivo módulo estiver na lista acima).
4. Oriente também que o usuário pode usar Ctrl+K para abrir a Busca Global.
5. NUNCA invente dados de protocolos, pessoas ou documentos. NUNCA revele dados sensíveis de terceiros.

USUÁRIO ATUAL: ${user.name}
CARGO NO SISTEMA: ${user.role}
DEPARTAMENTO: ${user.departamento || user.itDepartamento || 'Geral'}`;
}

export async function POST(request: NextRequest) {
  let userMessage = '';
  let requestContext: Record<string, unknown> = {};
  let allowedItems: NavCatalogItem[] = [];
  let allowedItemIds: string[] = [];
  let navEnabled = true;
  let userRole = 'COLABORADOR';

  try {
    let currentUser;
    try {
      currentUser = await requireAuth();
    } catch {
      return NextResponse.json({ error: 'Não autenticado' }, { status: 401 });
    }

    userRole = String(currentUser.role || 'COLABORADOR');

    if (!checkRateLimit(currentUser.id)) {
      return NextResponse.json(
        { error: 'Muitas perguntas em pouco tempo. Tente novamente em alguns minutos.' },
        { status: 429 }
      );
    }

    const body = await request.json();
    const { message, context, history } = body || {};
    userMessage = typeof message === 'string' ? message : '';
    requestContext = context && typeof context === 'object' ? (context as Record<string, unknown>) : {};

    if (!userMessage || userMessage.trim().length === 0) {
      return NextResponse.json({ error: 'Mensagem é obrigatória' }, { status: 400 });
    }
    if (userMessage.length > 500) {
      return NextResponse.json({ error: 'Mensagem muito longa (máximo 500 caracteres)' }, { status: 400 });
    }

    const navAccess = await getAllowedCatalogItemsForUser({
      id: currentUser.id,
      role: userRole,
      tenantId: currentUser.tenantId,
      departamento: currentUser.departamento,
    });
    navEnabled = navAccess.enabled;
    allowedItemIds = navAccess.allowedItemIds;
    allowedItems = navAccess.items;
    const allowedSet = new Set(allowedItemIds);

    // Intenção direta (abrir protocolo / matrícula) sem latência de LLM
    const directIntent = detectDirectEntityIntent(userMessage, allowedSet);
    if (directIntent) {
      const safeDirect = sanitizeReplyLinksByPermission(removeEmojis(directIntent.reply), {
        role: userRole,
        enabled: navEnabled,
        allowedItemIds,
      });
      return NextResponse.json({
        reply: safeDirect,
        source: 'direct-action',
        ...(directIntent.actionHref ? { actionHref: directIntent.actionHref } : {}),
      });
    }

    const itContext = {
      itTitulo: sanitizeInput(requestContext.itTitulo, 100) || undefined,
      itCodigo: sanitizeInput(requestContext.itCodigo, 30) || undefined,
      itVersao: sanitizeInput(requestContext.itVersao, 20) || undefined,
      itDepartamento: sanitizeInput(requestContext.itDepartamento, 60) || undefined,
      itPapel: sanitizeInput(requestContext.itPapel, 40) || undefined,
      isResponsavel: Boolean(requestContext.isResponsavel),
    };

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      const fallback = sanitizeReplyLinksByPermission(
        removeEmojis(buildFallbackReplyFromCatalog(userMessage, allowedItems, itContext)),
        { role: userRole, enabled: navEnabled, allowedItemIds }
      );
      return NextResponse.json({ reply: fallback, source: 'fallback' });
    }

    const systemPrompt = buildSystemPrompt({
      name: sanitizeInput(currentUser.name, 80) || 'Colaborador',
      role: sanitizeInput(userRole, 30) || 'COLABORADOR',
      departamento: sanitizeInput(currentUser.departamento || requestContext.departamento, 60),
      pathname: sanitizeInput(requestContext.pathname, 100),
      ...itContext,
      allowedItems,
    });

    const contents = buildGeminiContents(sanitizeHistory(history), userMessage.trim());
    const genAI = new GoogleGenerativeAI(apiKey);
    let reply = '';

    const modelsToTry = ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-3.6-flash'];

    for (const modelName of modelsToTry) {
      try {
        const isThinkingModel = modelName.includes('3.6');
        const generationConfig: Record<string, unknown> = {
          temperature: 0.6,
          maxOutputTokens: 600,
          topP: 0.9,
        };
        if (isThinkingModel) {
          generationConfig.thinkingConfig = { thinkingBudget: 0 };
        }

        const model = genAI.getGenerativeModel({
          model: modelName,
          systemInstruction: systemPrompt,
          generationConfig,
        });

        const generatePromise = model.generateContent({ contents });
        const timeoutPromise = new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('Timeout de resposta da IA (7s)')), 7000)
        );

        const result = await Promise.race([generatePromise, timeoutPromise]);
        reply = result.response.text();
        if (reply && reply.trim().length > 0) {
          reply = removeEmojis(reply);
          break;
        }
      } catch (err: unknown) {
        const statusOrMsg =
          err && typeof err === 'object' && 'status' in err
            ? String((err as { status?: unknown }).status)
            : err instanceof Error
              ? err.message
              : 'erro';
        console.warn(`Tentativa com ${modelName} falhou (${statusOrMsg}), tentando próximo modelo...`);
      }
    }

    const rawFinal = reply || buildFallbackReplyFromCatalog(userMessage, allowedItems, itContext);
    const finalReply = sanitizeReplyLinksByPermission(removeEmojis(rawFinal), {
      role: userRole,
      enabled: navEnabled,
      allowedItemIds,
    });

    return NextResponse.json({
      reply: finalReply,
      source: reply ? 'gemini' : 'fallback',
    });
  } catch (error: unknown) {
    console.error('Erro no FiorixChat:', error instanceof Error ? error.message : error);
    const safeFallback = sanitizeReplyLinksByPermission(
      removeEmojis(buildFallbackReplyFromCatalog(userMessage, allowedItems, {})),
      { role: userRole, enabled: navEnabled, allowedItemIds }
    );
    return NextResponse.json({
      reply: safeFallback,
      source: 'fallback',
    });
  }
}
