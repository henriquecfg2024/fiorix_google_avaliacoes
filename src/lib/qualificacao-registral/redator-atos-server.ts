import crypto from 'node:crypto';
import { GoogleGenerativeAI } from '@google/generative-ai';
import { prisma } from '@/lib/prisma';
import {
  buscarExemplosPadraoOuro7Ri,
  registrarMinutasGeradasParaAssertividade,
} from './atos-webri-padrao-ouro-server';
import type {
  QualificacaoContraditorioWebriDTO,
  QualificacaoDossieDTO,
} from './connector-bridge';
import type { PromptAto7RiResumoDTO } from './fiorix-ia-corpus';
import { buscarPromptAto7Ri } from './fiorix-ia-engine';
import { REGRAS_ANTI_ERRO_7RI, lintMinuta7Ri } from './linter-7ri';
import {
  converterMinutaParaRtfEntry,
  extrairMarcadoresPendentesMinuta,
  montarContextoFactualRedacao7Ri,
  normalizarMinutaPosLlm,
  planejarAtosDoProtocolo7Ri,
  type AtoGerado7RiDTO,
  type AtoPlanejado7RiDTO,
  type ResultadoRedacaoMultiAto7RiDTO,
} from './redator-atos-engine';
import { buildRtfDocument7Ri } from './rtf-generator-7ri';

function getGeminiKey(): string {
  return (
    process.env.GEMINI_API_KEY ||
    process.env.GOOGLE_GENERATIVE_AI_API_KEY ||
    process.env.GOOGLE_API_KEY ||
    ''
  ).trim();
}

function formatExemplosParaPrompt(exemplosJson: unknown): string {
  if (!Array.isArray(exemplosJson) || exemplosJson.length === 0) {
    return '(nenhum exemplo vinculado — siga estritamente as regras do prompt mestre e dos blocos base).';
  }
  const top = exemplosJson.slice(0, 2);
  return top
    .map((ex, idx) => {
      const obj = ex as { prefix?: string; avNum?: string; bodyMarkdown?: string };
      const body = String(obj?.bodyMarkdown || '').trim().slice(0, 1200);
      if (!body) return '';
      return `EXEMPLO ANONIMIZADO ${idx + 1} (${obj.prefix || 'Av.'} ${obj.avNum || 'XX'} — APENAS ESTILO, NUNCA COPIE DADOS):\n${body}`;
    })
    .filter(Boolean)
    .join('\n\n');
}

function buildSkeletonDeterministico(
  ato: AtoPlanejado7RiDTO,
  protocoloExterno: string,
  dataProtocolo: string,
  motivo: string,
): string {
  return [
    `${ato.codigoPrevisto}, em ({registro_data_extenso}) - (PRENOTAÇÃO n° ${protocoloExterno} de ${dataProtocolo}).`,
    `[PENDÊNCIA DE ANÁLISE: ${motivo}] Ato previsto: ${ato.nomeNegocio} (${ato.tipoAto}). Dados do título: [NÃO INFORMADO: conferir e completar a redação no Editor WebRI com base no título original e na matrícula ${ato.matricula || '[MATRÍCULA]'}].`,
  ].join('\n\n');
}

async function redigirUmAto(params: {
  ato: AtoPlanejado7RiDTO;
  blocosBaseResumo: string;
  dossie: QualificacaoDossieDTO;
  contraditorioWebri?: QualificacaoContraditorioWebriDTO | null;
  preferenciaModelo: 'PRO' | 'RAPIDO';
  geminiKey: string;
}): Promise<AtoGerado7RiDTO> {
  const { ato, blocosBaseResumo, dossie, contraditorioWebri, preferenciaModelo, geminiKey } = params;
  const { contextoTexto, lintCtx, protocoloExterno, dataProtocolo } =
    montarContextoFactualRedacao7Ri({ dossie, contraditorioWebri, atoPlanejado: ato });

  // Busca o prompt mestre exato (por slug) ou fallback por FTS em `ia_prompt_ato_7ri`
  let promptRec: PromptAto7RiResumoDTO | null = null;
  try {
    if (ato.promptSlugPreferido) {
      const exact = await buscarPromptAto7Ri({ slug: ato.promptSlugPreferido, limite: 1 });
      promptRec = exact[0] ?? null;
    }
    if (!promptRec) {
      const fts = await buscarPromptAto7Ri({ termo: ato.termoBuscaPrompt, limite: 1 });
      promptRec = fts[0] ?? null;
    }
  } catch {
    promptRec = null;
  }

  // Fase B: Referências reais anonimizadas Padrão Ouro 7º RI (2024–2026) do Editor WebRI
  const exemplosPadraoOuro = await buscarExemplosPadraoOuro7Ri({
    promptSlug: promptRec?.slug ?? ato.promptSlugPreferido ?? null,
    termo: ato.nomeNegocio,
    limite: 2,
  }).catch(() => []);
  const blocoPadraoOuroTexto =
    exemplosPadraoOuro.length > 0
      ? exemplosPadraoOuro
          .map(
            (ex, idx) =>
              `REFERÊNCIA REAL PADRÃO OURO ${idx + 1} (${ex.negocioNome}, ${ex.anoAto}, anonimizada — APENAS ESTILO, NUNCA COPIE DADOS):\n${ex.textoAnonimizado.slice(0, 1100)}`,
          )
          .join('\n\n')
      : '';

  let textoMinuta = '';
  let modeloLlm = 'deterministico-esqueleto';

  if (!geminiKey) {
    textoMinuta = buildSkeletonDeterministico(
      ato,
      protocoloExterno,
      dataProtocolo,
      'Chave Gemini não configurada neste ambiente',
    );
  } else {
    const promptMestreTexto = promptRec
      ? promptRec.promptMestreMd.slice(0, 7500)
      : `Você é redator sênior do 7º Registro de Imóveis de São Paulo (Capital). Redija o ato de ${ato.tipoAto} referente a "${ato.nomeNegocio}" no padrão estrito do Livro 2 do 7º RI.`;
    const exemplosTexto = promptRec ? formatExemplosParaPrompt(promptRec.exemplosJson) : '';
    const regrasEduardo = REGRAS_ANTI_ERRO_7RI.map((r, i) => `${i + 1}. ${r}`).join('\n');

    const systemInstruction = `Você é redator sênior oficial do 7º Oficial de Registro de Imóveis de São Paulo (Capital).
Sua saída será colada diretamente no Editor WebRI (SPEDT0004).

REGRAS ABSOLUTAS E INVIOLÁVEIS:
1. Retorne EXCLUSIVAMENTE o texto final da minuta do ato (sem explicações, sem comentários, sem cercas \`\`\` e sem linha "selo:").
2. Cabeçalho obrigatório na 1ª linha: "${ato.codigoPrevisto}, em ({registro_data_extenso}) - (PRENOTAÇÃO n° ${protocoloExterno} de ${dataProtocolo})."
   - No cabeçalho, use "n°" (símbolo de grau). No corpo do ato, use "nº" / "nºs" (indicador ordinal).
3. ZERO INVENÇÃO: use exclusivamente os fatos presentes no CONTEXTO FACTUAL. Se faltar qualquer dado obrigatório, escreva [NÃO INFORMADO: nome do dado]. Se houver divergência ou dúvida registral, escreva [PENDÊNCIA DE ANÁLISE: descrição objetiva].
4. Aplique integralmente as 10 REGRAS ANTI-ERRO DO 7º RI:
${regrasEduardo}

${blocosBaseResumo ? `BLOCOS BASE DO 7º RI:\n${blocosBaseResumo}\n` : ''}
PROMPT MESTRE DO ATO (${promptRec?.slug || ato.nomeNegocio}):
${promptMestreTexto}`;

    const userPrompt = `${exemplosTexto ? `${exemplosTexto}\n\n` : ''}${blocoPadraoOuroTexto ? `${blocoPadraoOuroTexto}\n\n` : ''}CONTEXTO FACTUAL DO PROTOCOLO E MATRÍCULA:\n${contextoTexto}\n\nRedija agora apenas o ato ${ato.codigoPrevisto} (${ato.nomeNegocio}):`;

    const modelOrder =
      preferenciaModelo === 'RAPIDO'
        ? ['gemini-2.5-flash', 'gemini-2.5-pro']
        : ['gemini-2.5-pro', 'gemini-2.5-flash'];

    const genAI = new GoogleGenerativeAI(geminiKey);
    for (const modelName of modelOrder) {
      try {
        const model = genAI.getGenerativeModel({
          model: modelName,
          systemInstruction,
          generationConfig: {
            temperature: 0.08,
            maxOutputTokens: 2048,
          },
        });
        const res = await Promise.race([
          model.generateContent({
            contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
          }),
          new Promise<never>((_, reject) =>
            setTimeout(() => reject(new Error(`Timeout Gemini (${modelName})`)), 25_000),
          ),
        ]);
        const raw = res.response.text()?.trim();
        if (raw && raw.length >= 40) {
          textoMinuta = normalizarMinutaPosLlm(raw, ato, protocoloExterno, dataProtocolo);
          modeloLlm = `gemini:${modelName}`;
          break;
        }
      } catch {
        // Tenta próximo modelo da lista
      }
    }

    if (!textoMinuta) {
      textoMinuta = buildSkeletonDeterministico(
        ato,
        protocoloExterno,
        dataProtocolo,
        'Falha ou timeout na chamada à IA durante a geração deste ato',
      );
    }
  }

  const linter = lintMinuta7Ri(textoMinuta, lintCtx);
  const { naoInformados, pendencias } = extrairMarcadoresPendentesMinuta(textoMinuta);
  const rtfEntry = converterMinutaParaRtfEntry(textoMinuta, {
    codigoAto: ato.codigoPrevisto,
    tipoAto: ato.tipoAto,
    protocoloExterno,
    dataProtocolo,
  });
  const rtfPronto = buildRtfDocument7Ri([rtfEntry]);

  return {
    chaveLocal: ato.chaveLocal,
    atoSiplaniaId: ato.atoSiplaniaId,
    ordem: ato.ordem,
    tipoAto: ato.tipoAto,
    codigoPrevisto: ato.codigoPrevisto,
    matricula: ato.matricula,
    nomeNegocio: ato.nomeNegocio,
    motivo: ato.motivo,
    origem: ato.origem,
    promptSlugUtilizado: promptRec?.slug ?? null,
    promptNomeUtilizado: promptRec?.nomeModelo ?? null,
    codigoItn004: promptRec?.codigoItn004 ?? null,
    modeloLlm,
    textoMinuta,
    rtfPronto,
    linter,
    pendenciasMarcadas: pendencias,
    naoInformadosMarcados: naoInformados,
    geradoEm: new Date().toISOString(),
  };
}

/**
 * Redige múltiplos atos de um protocolo na ordem legal usando os 200 Prompts Mestres
 * de `fiorix_ia.ia_prompt_ato_7ri`, valida cada minuta no Linter 7º RI e gera o RTF pronto.
 */
export async function gerarMinutasMultiAto7Ri(params: {
  tenantId: string;
  usuarioId: string;
  usuarioNome: string;
  dossie: QualificacaoDossieDTO;
  contraditorioWebri?: QualificacaoContraditorioWebriDTO | null;
  atoIdsAlvo?: number[];
  apenasIncompletosOuNovos?: boolean;
  preferenciaModelo?: 'PRO' | 'RAPIDO';
}): Promise<ResultadoRedacaoMultiAto7RiDTO> {
  const startedAt = Date.now();
  const planoTotal = planejarAtosDoProtocolo7Ri({
    dossie: params.dossie,
    contraditorioWebri: params.contraditorioWebri ?? null,
  });

  let alvos = planoTotal;
  if (Array.isArray(params.atoIdsAlvo) && params.atoIdsAlvo.length > 0) {
    const idSet = new Set(params.atoIdsAlvo);
    alvos = planoTotal.filter((a) => a.atoSiplaniaId !== null && idSet.has(a.atoSiplaniaId));
  } else if (params.apenasIncompletosOuNovos) {
    alvos = planoTotal.filter((a) => a.templateIncompletoOriginal || a.atoSiplaniaId === null);
  }

  // Carrega resumo compacto dos 5 Blocos Base do 7º RI
  let blocosBaseResumo = '';
  try {
    const rows = await prisma.$queryRaw<Array<{ nome_modelo: string; prompt_mestre_md: string }>>`
      SELECT nome_modelo, LEFT(prompt_mestre_md, 600) AS prompt_mestre_md
      FROM fiorix_ia.ia_prompt_ato_7ri
      WHERE tipo_ato = 'BLOCO_BASE'
      ORDER BY slug ASC
      LIMIT 5;
    `;
    blocosBaseResumo = rows
      .map((r) => `### ${r.nome_modelo}\n${r.prompt_mestre_md.trim()}`)
      .join('\n\n')
      .slice(0, 2600);
  } catch {
    blocosBaseResumo = '';
  }

  const geminiKey = getGeminiKey();
  const preferenciaModelo = params.preferenciaModelo ?? 'PRO';
  const atosGerados: AtoGerado7RiDTO[] = [];

  // Executa em lotes de até 3 atos em paralelo para respeitar timeout/quota
  for (let i = 0; i < alvos.length; i += 3) {
    const chunk = alvos.slice(i, i + 3);
    const resChunk = await Promise.all(
      chunk.map((ato) =>
        redigirUmAto({
          ato,
          blocosBaseResumo,
          dossie: params.dossie,
          contraditorioWebri: params.contraditorioWebri ?? null,
          preferenciaModelo,
          geminiKey,
        }),
      ),
    );
    atosGerados.push(...resChunk);
  }

  const scoreMedioLinter =
    atosGerados.length > 0
      ? Math.round(atosGerados.reduce((acc, a) => acc + a.linter.score, 0) / atosGerados.length)
      : 0;
  const promptsUtilizados = Array.from(
    new Set(atosGerados.map((a) => a.promptSlugUtilizado).filter((s): s is string => Boolean(s))),
  );
  const modeloPrincipal =
    atosGerados.find((a) => a.modeloLlm.startsWith('gemini:'))?.modeloLlm ||
    'deterministico-esqueleto';
  const duracaoMs = Date.now() - startedAt;
  const geradoEm = new Date().toISOString();

  const protoRef =
    params.dossie.processo.numeroProtocoloExterno ||
    (params.dossie.processo.protocoloLocal
      ? String(params.dossie.processo.protocoloLocal)
      : String(params.dossie.processo.id));

  // Fase B: Registra as minutas geradas para futura comparação automática FIORIX × WebRI
  if (atosGerados.length > 0) {
    await registrarMinutasGeradasParaAssertividade({
      tenantId: params.tenantId,
      recepcaoProcessoId: Number(params.dossie.processo.id) || null,
      numeroProtocolo: protoRef,
      atosGerados,
    }).catch(() => {});
  }

  // Trilha de auditoria não bloqueante
  try {
    await prisma.$executeRaw`
      INSERT INTO fiorix_ia.ia_consulta_auditoria (
        id, tenant_id, usuario_id, usuario_nome, protocolo_ref,
        pergunta, modo_busca, modelo_llm, fontes_citadas_json, duracao_ms
      )
      VALUES (
        ${crypto.randomUUID()},
        ${params.tenantId},
        ${params.usuarioId},
        ${params.usuarioNome},
        ${protoRef.slice(0, 40)},
        ${`Redação multi-ato (${atosGerados.length} ato(s): ${atosGerados.map((a) => a.codigoPrevisto).join(', ')})`.slice(0, 600)},
        ${'REDATOR_MULTI_ATO_7RI'},
        ${modeloPrincipal},
        ${JSON.stringify(atosGerados.map((a) => ({ codigo: a.codigoPrevisto, prompt: a.promptSlugUtilizado, score: a.linter.score })))}::jsonb,
        ${duracaoMs}
      );
    `;
  } catch {
    // Não bloqueia resposta
  }

  return {
    atosGerados,
    planoTotal,
    modeloPrincipal,
    promptsUtilizados,
    scoreMedioLinter,
    duracaoMs,
    geradoEm,
  };
}
