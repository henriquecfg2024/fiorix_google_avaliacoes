import crypto from 'node:crypto';
import { GoogleGenerativeAI } from '@google/generative-ai';
import { prisma } from '@/lib/prisma';
import type {
  QualificacaoContraditorioWebriDTO,
  QualificacaoDossieDTO,
} from '@/lib/qualificacao-registral/connector-bridge';
import {
  validarCitacoesClosedBook,
  type FiorixIaChunkCitacaoDTO,
} from '@/lib/qualificacao-registral/fiorix-ia-corpus';
import { buscarBaseVetorialHibrida } from '@/lib/qualificacao-registral/fiorix-ia-engine';
import {
  executarPreAnaliseTituloMatricula,
  type PreAnaliseResultadoDTO,
} from '@/lib/qualificacao-registral/pre-analise-engine';

function getGeminiKey(): string {
  return (
    process.env.GEMINI_API_KEY ||
    process.env.GOOGLE_GENERATIVE_AI_API_KEY ||
    process.env.GOOGLE_API_KEY ||
    ''
  ).trim();
}

function buildFallbackSintese(base: ReturnType<typeof executarPreAnaliseTituloMatricula>): {
  sinteseExecutiva: string;
  proximosPassos: string[];
} {
  const passos: string[] = [];

  if (base.veredito === 'PENDENTE_CONFERENCIA_VISUAL') {
    passos.push('Conferir visualmente todas as páginas do PDF original e da matrícula (.KEN).');
  }
  if (base.veredito === 'BLOQUEIO_PRIORIDADE_OU_ONUS') {
    passos.push('Analisar os protocolos anteriores prioritários, bloqueios ou indisponibilidades ativas antes de lavrar qualquer ato.');
  }
  if (base.exigenciasSugeridas.length > 0) {
    passos.push(
      `Revisar e importar as ${base.exigenciasSugeridas.length} exigência(s) sugerida(s) para a aba Nota Dev., se procedentes.`,
    );
  }
  if (base.atosSugeridos.length > 0) {
    passos.push(
      `Conferir a ordem e o motivo dos ${base.atosSugeridos.length} ato(s) previsto(s) (${base.atosSugeridos.slice(0, 3).map((a) => a.codigoPrevisto).join(', ')}).`,
    );
  }
  if (passos.length === 0) {
    passos.push('Concluir a conferência visual final e o checklist antes de registrar a aprovação final.');
  }

  return {
    sinteseExecutiva: base.vereditoResumo,
    proximosPassos: passos.slice(0, 4),
  };
}

export async function executarPreAnaliseAssistida(params: {
  tenantId: string;
  usuarioId: string;
  usuarioNome: string;
  dossie: QualificacaoDossieDTO;
  contraditorioWebri?: QualificacaoContraditorioWebriDTO | null;
}): Promise<PreAnaliseResultadoDTO> {
  const startedAt = Date.now();
  const base = executarPreAnaliseTituloMatricula({
    dossie: params.dossie,
    contraditorioWebri: params.contraditorioWebri ?? null,
  });

  // 1) Busca híbrida na Base Jurídica IA (resiliente)
  let modoBuscaBaseIa: 'HIBRIDO_PGVECTOR_RRF' | 'FTS_DETERMINISTICO' = 'FTS_DETERMINISTICO';
  let chunks: FiorixIaChunkCitacaoDTO[] = [];
  try {
    const search = await buscarBaseVetorialHibrida({
      consulta: base.consultaBaseIaSugerida,
      limite: 5,
    });
    modoBuscaBaseIa = search.modoBusca;
    chunks = search.chunks;
  } catch {
    chunks = [];
  }

  // 2) Síntese determinística padrão
  const fallback = buildFallbackSintese(base);
  let modoAnalise: 'IA_CLOSED_BOOK' | 'DETERMINISTICO' = 'DETERMINISTICO';
  let modeloLlm = 'deterministico-7ri';
  let sinteseExecutiva = fallback.sinteseExecutiva;
  let proximosPassos = fallback.proximosPassos;
  let fontesVerificadas: FiorixIaChunkCitacaoDTO[] = chunks.slice(0, 4);

  // 3) Enriquecimento opcional com Gemini Closed-Book quando chave estiver presente
  const geminiKey = getGeminiKey();
  if (geminiKey && chunks.length > 0) {
    const contextBlock = chunks
      .map(
        (c) =>
          `[ID=${c.id}] ${c.identificacao} (${c.codigoDispositivo}): ${c.resumoPratico || c.textoIntegral.slice(0, 320)}`,
      )
      .join('\n');

    const resumoDivergencias =
      base.divergencias.length > 0
        ? base.divergencias
            .slice(0, 8)
            .map((d) => `- [${d.severidade}] ${d.titulo}: ${d.detalhe}`)
            .join('\n')
        : 'Nenhuma divergência crítica encontrada.';

    const systemInstruction = `Você é assistente técnico de pré-qualificação do 7º Registro de Imóveis de São Paulo.
Regras rígidas:
- Use APENAS os dados do resumo e os trechos oficiais listados em [ID=...]. Nunca invente fatos, datas, nomes ou artigos.
- Escreva em português simples e objetivo, sem usar as palavras "gate" ou "WORM".
- Retorne exclusivamente JSON válido com:
  - sinteseExecutiva: string (até 3 frases diretas)
  - proximosPassos: string[] (máximo 4 ações práticas)
  - citacoesIds: string[] (somente IDs exatos presentes em [ID=...])`;

    const userPrompt = `Protocolo: ${params.dossie.processo.numeroProtocoloExterno || params.dossie.processo.protocoloLocal || params.dossie.processo.id}
Natureza: ${params.dossie.processo.naturezaDescricao || 'Não informada'}
Veredito determinístico: ${base.vereditoLabel}
Divergências encontradas:
${resumoDivergencias}

TRECHOS OFICIAIS RECUPERADOS:
${contextBlock}`;

    try {
      const genAI = new GoogleGenerativeAI(geminiKey);
      for (const modelName of ['gemini-2.5-flash-lite', 'gemini-2.0-flash']) {
        try {
          const model = genAI.getGenerativeModel({
            model: modelName,
            systemInstruction,
            generationConfig: {
              temperature: 0.1,
              maxOutputTokens: 550,
              responseMimeType: 'application/json',
            },
          });
          const res = await Promise.race([
            model.generateContent({
              contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
            }),
            new Promise<never>((_, reject) =>
              setTimeout(() => reject(new Error('Timeout LLM (8s)')), 8000),
            ),
          ]);
          const rawText = res.response.text()?.trim();
          if (!rawText) continue;
          const cleaned = rawText.replace(/^```(?:json)?\s*/i, '').replace(/```$/i, '').trim();
          const parsed = JSON.parse(cleaned) as {
            sinteseExecutiva?: string;
            proximosPassos?: string[];
            citacoesIds?: string[];
          };
          if (parsed.sinteseExecutiva && typeof parsed.sinteseExecutiva === 'string') {
            const citadas = validarCitacoesClosedBook(
              Array.isArray(parsed.citacoesIds) ? parsed.citacoesIds : [],
              chunks,
            );
            modoAnalise = 'IA_CLOSED_BOOK';
            modeloLlm = `gemini:${modelName}`;
            sinteseExecutiva = parsed.sinteseExecutiva.slice(0, 1200);
            proximosPassos = Array.isArray(parsed.proximosPassos)
              ? parsed.proximosPassos.slice(0, 4).map((p) => String(p).slice(0, 300))
              : fallback.proximosPassos;
            fontesVerificadas = citadas.length > 0 ? citadas : chunks.slice(0, 3);
            break;
          }
        } catch {
          // Tenta próximo modelo ou mantém fallback determinístico
        }
      }
    } catch {
      // Mantém fallback determinístico
    }
  }

  const duracaoMs = Date.now() - startedAt;
  const protoRef = String(
    params.dossie.processo.numeroProtocoloExterno ||
      params.dossie.processo.protocoloLocal ||
      params.dossie.processo.id,
  );

  // Auditoria não bloqueante em fiorix_ia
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
        ${protoRef},
        ${`[PRE-ANALISE TITULO x MATRICULA] ${base.consultaBaseIaSugerida}`.slice(0, 600)},
        ${modoBuscaBaseIa},
        ${modeloLlm},
        ${JSON.stringify(fontesVerificadas.map((f) => ({ id: f.id, ref: `${f.identificacao} — ${f.codigoDispositivo}` })))}::jsonb,
        ${duracaoMs}
      );
    `;
  } catch {
    // Não bloqueia resposta ao escrevente
  }

  return {
    ...base,
    modoAnalise,
    modoBuscaBaseIa,
    modeloLlm,
    sinteseExecutiva,
    proximosPassos,
    fontesVerificadas,
    avisoVigencia:
      'Conferir vigência normativa atual na fonte oficial antes de emitir Nota Devolutiva ou aprovar o registro.',
    duracaoMs,
    geradoEm: new Date().toISOString(),
  };
}
