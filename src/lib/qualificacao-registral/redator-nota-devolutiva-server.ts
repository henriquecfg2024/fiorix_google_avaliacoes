import crypto from 'node:crypto';
import { GoogleGenerativeAI } from '@google/generative-ai';
import { prisma } from '@/lib/prisma';
import type {
  QualificacaoContraditorioWebriDTO,
  QualificacaoDossieDTO,
} from './connector-bridge';
import type { ExigenciaNotaDTO, FatorExigenciaNota } from './dossie-workspace';
import {
  buscarAcervoNotasDevolutivas7Ri,
  buscarBaseVetorialHibrida,
} from './fiorix-ia-engine';
import { executarPreAnaliseTituloMatricula } from './pre-analise-engine';
import {
  extrairAlertasVigenciaPrecedentes,
  montarConsultasAcervoParaProtocolo,
  montarNotaDevolutivaDeterministica7Ri,
  sanitizarTextoNotaDevolutivaPosLlm,
  type PrecedenteAcervoNota7RiDTO,
  type ResultadoRedacaoNota7RiDTO,
} from './redator-nota-devolutiva-engine';

function getGeminiKey(): string {
  return (
    process.env.GEMINI_API_KEY ||
    process.env.GOOGLE_GENERATIVE_AI_API_KEY ||
    process.env.GOOGLE_API_KEY ||
    ''
  ).trim();
}

export async function buscarPrecedentesAcervoNota7Ri(params: {
  consulta: string;
  fator?: FatorExigenciaNota | null;
  apenasAtuais?: boolean;
  limite?: number;
}) {
  return buscarAcervoNotasDevolutivas7Ri({
    consulta: params.consulta,
    fator: params.fator ?? null,
    apenasAtuais: params.apenasAtuais ?? false,
    limite: params.limite ?? 8,
  });
}

/**
 * Redige a Nota Devolutiva oficial (BLOCO EXTERNO exclusivamente) no padrão real
 * do 7º RI-SP, cruzando exigências do protocolo com o acervo anonimizado
 * `fiorix_ia.ia_nota_devolutiva_acervo` (`W:\DEVOLUCAO`) e normas vigentes.
 *
 * Nunca consulta nem inclui `fiorix_qualificacao_anotacoes`.
 */
export async function redigirNotaDevolutiva7Ri(params: {
  tenantId: string;
  usuarioId: string;
  usuarioNome: string;
  dossie: QualificacaoDossieDTO;
  contraditorioWebri?: QualificacaoContraditorioWebriDTO | null;
  exigencias: ExigenciaNotaDTO[];
  modoReexame?: boolean;
  preferenciaModelo?: 'PRO' | 'RAPIDO';
  instrucaoAdicional?: string | null;
}): Promise<ResultadoRedacaoNota7RiDTO> {
  const startedAt = Date.now();
  const modoReexame = Boolean(params.modoReexame);

  let exigenciasEfetivas = params.exigencias;
  if (exigenciasEfetivas.length === 0) {
    const pre = executarPreAnaliseTituloMatricula({
      dossie: params.dossie,
      contraditorioWebri: params.contraditorioWebri ?? null,
    });
    exigenciasEfetivas = pre.exigenciasSugeridas;
  }

  const exigenciasAtivas = modoReexame
    ? exigenciasEfetivas.filter((e) => (e.statusReexame ?? 'PENDENTE') === 'PENDENTE')
    : exigenciasEfetivas;

  const consultas = montarConsultasAcervoParaProtocolo({
    dossie: params.dossie,
    exigencias: exigenciasEfetivas,
  });

  // Busca paralela: precedentes reais do acervo W:\DEVOLUCAO + normas vigentes
  const consultaNormas = consultas
    .map((c) => c.consulta)
    .join(' ')
    .slice(0, 350);

  const [acervoLotes, normasRes] = await Promise.all([
    Promise.all(
      consultas.map((c) =>
        buscarAcervoNotasDevolutivas7Ri({
          consulta: c.consulta,
          fator: c.fator ?? null,
          apenasAtuais: false,
          limite: 4,
        }).catch(() => ({ modoBusca: 'FTS_DETERMINISTICO' as const, hits: [] })),
      ),
    ),
    buscarBaseVetorialHibrida({
      consulta: consultaNormas || 'LRP NSCGJ nota devolutiva exigência',
      limite: 6,
    }).catch(() => ({ modoBusca: 'FTS_DETERMINISTICO' as const, chunks: [] })),
  ]);

  // Deduplica precedentes por id priorizando 2025-2026 e score
  const byId = new Map<string, PrecedenteAcervoNota7RiDTO>();
  for (const lote of acervoLotes) {
    for (const h of lote.hits) {
      const prev = byId.get(h.id);
      if (!prev || h.score > prev.score) {
        byId.set(h.id, h);
      }
    }
  }
  const precedentesUtilizados = Array.from(byId.values())
    .sort((a, b) => {
      const aAtual = a.statusVigenciaAcervo === 'ATUAL_2025_2026' ? 1 : 0;
      const bAtual = b.statusVigenciaAcervo === 'ATUAL_2025_2026' ? 1 : 0;
      if (aAtual !== bAtual) return bAtual - aAtual;
      return b.score - a.score;
    })
    .slice(0, 8);

  const normasVerificadas = normasRes.chunks.slice(0, 6).map((c) => ({
    id: c.id,
    identificacao: c.identificacao,
    codigoDispositivo: c.codigoDispositivo,
  }));

  const alertasVigencia = extrairAlertasVigenciaPrecedentes(precedentesUtilizados);

  const numeroProtocolo = String(
    params.dossie.processo.numeroProtocoloExterno ||
      params.dossie.processo.protocoloLocal ||
      params.dossie.processo.id,
  );
  const matriculas = params.dossie.matriculas
    .map((m) => String(m.numeroMatricula || '').trim())
    .filter(Boolean);

  let textoNota = '';
  let modoGeracao: ResultadoRedacaoNota7RiDTO['modoGeracao'] = 'DETERMINISTICO_ACERVO_7RI';
  let modeloLlm = 'deterministico-acervo-7ri';

  const geminiKey = getGeminiKey();
  if (geminiKey && exigenciasAtivas.length > 0) {
    const blocoExigencias = exigenciasAtivas
      .map(
        (ex, i) =>
          `${i + 1}. [${ex.fator}] ${ex.titulo}\n   Detalhe: ${ex.descricao || 'Não detalhado'}\n   Base legal informada: ${ex.baseLegal || 'A fundamentar com as normas recuperadas'}`,
      )
      .join('\n\n');

    const blocoPrecedentes =
      precedentesUtilizados.length > 0
        ? precedentesUtilizados
            .slice(0, 6)
            .map(
              (p, i) =>
                `[ACERVO ${i + 1} · ${p.fator} · ${p.ultimoAno} · ${p.frequenciaTotal}x] ${p.tituloCurto}\nRedação padrão anonimizada: ${p.textoExigenciaAnon.slice(0, 480)}\nNormas citadas: ${p.normasCitadas.join(', ') || 'não especificadas'}${p.precedentesCitados.length > 0 ? ` | Precedentes: ${p.precedentesCitados.join(', ')}` : ''}`,
            )
            .join('\n\n')
        : '(nenhum precedente específico recuperado — utilize estritamente as exigências e as normas vigentes abaixo).';

    const blocoNormas =
      normasRes.chunks.length > 0
        ? normasRes.chunks
            .slice(0, 6)
            .map(
              (c) =>
                `- ${c.identificacao} (${c.codigoDispositivo}): ${c.resumoPratico || c.textoIntegral.slice(0, 260)}`,
            )
            .join('\n')
        : '(sem trechos normativos adicionais recuperados).';

    const systemInstruction = `Você é escrevente qualificador sênior do 7º Oficial de Registro de Imóveis da Capital (São Paulo/SP).
Redija EXCLUSIVAMENTE o BLOCO EXTERNO da Nota Devolutiva oficial a ser entregue ao apresentante/parte.

REGRAS ABSOLUTAS:
1. Retorne apenas o texto formal da Nota Devolutiva (sem cercas markdown \`\`\`, sem preâmbulos e sem explicações).
2. Padrão obrigatório:
   - Cabeçalho institucional: "7º OFICIAL DE REGISTRO DE IMÓVEIS DA CAPITAL — SÃO PAULO/SP" e título ("NOTA DEVOLUTIVA — EXIGÊNCIAS REGISTRAIS" ou "NOTA DEVOLUTIVA DE REEXAME (2ª ENTRADA) — EXIGÊNCIAS PENDENTES").
   - Identificação do Protocolo, Matrícula(s), Natureza do Título e Prazo da Prenotação (se informado).
   - Itens numerados por ordem lógica/jurídica, em tom respeitoso, técnico, objetivo e claro para que a parte saiba exatamente qual documento apresentar ou providência adotar.
   - Fechamento orientando o cumprimento no prazo legal da prenotação (LRP, art. 205) e informando a faculdade de suscitação de dúvida (LRP, art. 198).
3. ZERO INVENÇÃO: utilize exclusivamente os dados do protocolo, as exigências listadas, as normas recuperadas e o estilo técnico dos precedentes anonimizados do acervo do 7º RI. Nunca copie nomes, CPFs, datas ou números de protocolo de precedentes.
4. Se alguma exigência ou precedente tiver sinalização de conferência de vigência (ou for anterior a 2025), inclua discretamente "[conferir vigência normativa atual]" ao lado da referência.
5. Nunca mencione termos internos do sistema (ex.: "gate", "WORM", "bloco interno", "anotação interna").`;

    const instrucaoExtra = params.instrucaoAdicional?.trim()
      ? `\nORIENTAÇÃO ADICIONAL DO QUALIFICADOR:\n${params.instrucaoAdicional.trim().slice(0, 500)}\n`
      : '';

    const userPrompt = `DADOS DO PROTOCOLO:
- Protocolo nº: ${numeroProtocolo}
- Data do protocolo: ${params.dossie.processo.dataBaseProtocolo || 'não informada'}
- Matrícula(s): ${matriculas.join(', ') || 'a conferir'}
- Natureza do título: ${params.dossie.processo.naturezaDescricao || 'não informada'}
- Validade da prenotação: ${params.dossie.processo.dataLimiteValidade || 'a conferir'}
- Modo: ${modoReexame ? 'Reexame (2ª Entrada — somente exigências pendentes)' : '1ª Qualificação'}
${instrucaoExtra}
EXIGÊNCIAS ESTRUTURADAS DO PROTOCOLO:
${blocoExigencias}

PRECEDENTES REAIS ANONIMIZADOS DO ACERVO DO 7º RI (APENAS REFERÊNCIA DE ESTILO E FUNDAMENTAÇÃO):
${blocoPrecedentes}

NORMAS VIGENTES RECUPERADAS:
${blocoNormas}

Redija agora a Nota Devolutiva oficial completa:`;

    const modelOrder =
      (params.preferenciaModelo ?? 'PRO') === 'RAPIDO'
        ? ['gemini-2.5-flash', 'gemini-2.5-pro']
        : ['gemini-2.5-pro', 'gemini-2.5-flash'];

    const genAI = new GoogleGenerativeAI(geminiKey);
    for (const modelName of modelOrder) {
      try {
        const model = genAI.getGenerativeModel({
          model: modelName,
          systemInstruction,
          generationConfig: {
            temperature: 0.1,
            maxOutputTokens: 2800,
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
        if (raw && raw.length >= 120) {
          textoNota = sanitizarTextoNotaDevolutivaPosLlm(raw);
          modoGeracao = 'IA_ACERVO_7RI';
          modeloLlm = `gemini:${modelName}`;
          break;
        }
      } catch {
        // Fallback para próximo modelo ou texto determinístico
      }
    }
  }

  if (!textoNota) {
    textoNota = montarNotaDevolutivaDeterministica7Ri({
      numeroProtocolo,
      dataProtocolo: params.dossie.processo.dataBaseProtocolo,
      matriculas,
      naturezaTitulo: params.dossie.processo.naturezaDescricao,
      dataLimiteValidade: params.dossie.processo.dataLimiteValidade,
      exigencias: exigenciasEfetivas,
      precedentes: precedentesUtilizados,
      modoReexame,
    });
  }

  const duracaoMs = Date.now() - startedAt;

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
        ${numeroProtocolo},
        ${`[REDATOR NOTA DEVOLUTIVA 7RI] ${exigenciasAtivas.length} exigência(s) | ${precedentesUtilizados.length} precedente(s)`.slice(0, 600)},
        ${precedentesUtilizados.length > 0 ? 'HIBRIDO_ACERVO_7RI' : 'FTS_DETERMINISTICO'},
        ${modeloLlm},
        ${JSON.stringify([
          ...normasVerificadas.map((n) => ({
            id: n.id,
            ref: `${n.identificacao} — ${n.codigoDispositivo}`,
          })),
          ...precedentesUtilizados.slice(0, 4).map((p) => ({
            id: p.id,
            ref: `Acervo 7º RI (${p.ultimoAno}, ${p.frequenciaTotal}x) — ${p.tituloCurto}`,
          })),
        ])}::jsonb,
        ${duracaoMs}
      );
    `;
  } catch {
    // Não bloqueia resposta ao escrevente
  }

  return {
    textoNotaDevolutiva: textoNota,
    exigenciasEstruturadas: exigenciasEfetivas,
    precedentesUtilizados,
    normasVerificadas,
    modoGeracao,
    modeloLlm,
    alertasVigencia,
    duracaoMs,
    geradoEm: new Date().toISOString(),
  };
}
