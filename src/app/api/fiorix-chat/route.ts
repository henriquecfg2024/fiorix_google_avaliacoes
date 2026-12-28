import { NextRequest, NextResponse } from 'next/server';
import { GoogleGenerativeAI } from '@google/generative-ai';
import { requireAuth } from '@/lib/auth-helpers';
import { isSameOriginRequest } from '@/lib/documental/origin';
import { FIORIX_CHAT_GEMINI_MODELS } from '@/lib/agent/gemini-models';
import { removeEmojis } from '@/lib/agent/speech';
import {
  buildCatalogPromptSection,
  buildFallbackReplyFromCatalog,
  canUserReadMatriculaInChat,
  type ChatHistoryTurn,
  detectDirectEntityIntent,
  detectInformationalMatriculaQuestion,
  sanitizeReplyLinksByPermission,
} from '@/lib/agent/chat-navigation';
import { consultarMatriculaOcrContingencia } from '@/lib/qualificacao-registral/lv2-ocr-provider';
import {
  construirResumoMatriculaDeBackupLv2,
  formatarContextoMatriculaBackupLv2ParaPrompt,
  formatarRespostaMatriculaBackupLv2ParaChat,
} from '@/lib/qualificacao-registral/lv2-hibrido-engine';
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
  if (!isSameOriginRequest(request)) {
    return NextResponse.json(
      { error: 'Origem da requisição não permitida.' },
      { status: 403 }
    );
  }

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

    // Consulta informacional sobre matrícula específica via Backup OCR LV2 (RBAC + LGPD)
    const infoMat = detectInformationalMatriculaQuestion(userMessage);
    let lv2PromptContext = '';
    let lv2ActionHref: string | undefined;
    let lv2FallbackReply = '';
    if (infoMat) {
      if (
        !canUserReadMatriculaInChat({
          role: userRole,
          enabled: navEnabled,
          allowedIds: allowedSet,
        })
      ) {
        return NextResponse.json({
          reply: `O seu perfil atual não possui permissão para consultar dados de matrículas no acervo (matrícula ${infoMat.matricula}). Caso precise desse acesso, solicite liberação ao administrador do cartório.`,
          source: 'rbac-blocked',
        });
      }

      const bk = await consultarMatriculaOcrContingencia(
        currentUser.tenantId,
        infoMat.matricula,
      ).catch(() => null);

      if (bk?.record && bk.fonte !== 'nenhuma') {
        const resumoLv2 = construirResumoMatriculaDeBackupLv2(bk.record, bk.fonte);
        const linksLv2: string[] = [];
        const fichaHref = `/matricula/${encodeURIComponent(String(infoMat.matricula))}`;
        linksLv2.push(`- [Ficha da Matrícula ${infoMat.matricula}](${fichaHref})`);
        lv2ActionHref = fichaHref;
        if (allowedSet.has('visualizador_documental') || !navEnabled || userRole === 'MASTER' || userRole === 'ADMIN') {
          linksLv2.push(
            `- [Abrir Matrícula ${infoMat.matricula} no Visualizador LV2](/visualizador-documental?matricula=${encodeURIComponent(String(infoMat.matricula))})`,
          );
        }
        if (allowedSet.has('pesquisa_registral_documental') || !navEnabled || userRole === 'MASTER' || userRole === 'ADMIN') {
          linksLv2.push(
            `- [Pesquisar Matrícula ${infoMat.matricula}](/gestao-documental/pesquisa?matricula=${encodeURIComponent(String(infoMat.matricula))})`,
          );
        }

        lv2FallbackReply = formatarRespostaMatriculaBackupLv2ParaChat(resumoLv2, linksLv2);
        lv2PromptContext = `\n\nDADOS REAIS DO BACKUP OCR LV2 (USAR EXCLUSIVAMENTE ESTES DADOS — NUNCA INVENTAR):\n${formatarContextoMatriculaBackupLv2ParaPrompt(resumoLv2)}\nLINKS PERMITIDOS PARA INCLUIR NO FINAL:\n${linksLv2.join('\n')}\nResponda de forma objetiva, sem emojis, respeitando os documentos mascarados (LGPD) e avisando que se trata de snapshot noturno (confirmar ato lavrado hoje no LV2/WebRI).`;
      }
    }

    // Intenção direta (abrir protocolo / matrícula) sem latência de LLM
    const directIntent = lv2PromptContext ? null : detectDirectEntityIntent(userMessage, allowedSet);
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
      const rawNoKey =
        lv2FallbackReply || buildFallbackReplyFromCatalog(userMessage, allowedItems, itContext);
      const fallback = sanitizeReplyLinksByPermission(removeEmojis(rawNoKey), {
        role: userRole,
        enabled: navEnabled,
        allowedItemIds,
      });
      return NextResponse.json({
        reply: fallback,
        source: lv2FallbackReply ? 'lv2-backup-deterministico' : 'fallback',
        ...(lv2ActionHref ? { actionHref: lv2ActionHref } : {}),
      });
    }

    const systemPrompt =
      buildSystemPrompt({
        name: sanitizeInput(currentUser.name, 80) || 'Colaborador',
        role: sanitizeInput(userRole, 30) || 'COLABORADOR',
        departamento: sanitizeInput(currentUser.departamento || requestContext.departamento, 60),
        pathname: sanitizeInput(requestContext.pathname, 100),
        ...itContext,
        allowedItems,
      }) + lv2PromptContext;

    const contents = buildGeminiContents(sanitizeHistory(history), userMessage.trim());
    const genAI = new GoogleGenerativeAI(apiKey);
    let reply = '';

    for (const modelName of FIORIX_CHAT_GEMINI_MODELS) {
      try {
        const generationConfig = {
          temperature: 0.6,
          maxOutputTokens: 600,
          topP: 0.9,
        };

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

    const rawFinal =
      reply || lv2FallbackReply || buildFallbackReplyFromCatalog(userMessage, allowedItems, itContext);
    const finalReply = sanitizeReplyLinksByPermission(removeEmojis(rawFinal), {
      role: userRole,
      enabled: navEnabled,
      allowedItemIds,
    });

    return NextResponse.json({
      reply: finalReply,
      source: reply
        ? lv2PromptContext
          ? 'gemini-lv2-backup'
          : 'gemini'
        : lv2FallbackReply
          ? 'lv2-backup-deterministico'
          : 'fallback',
      ...(lv2ActionHref ? { actionHref: lv2ActionHref } : {}),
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
