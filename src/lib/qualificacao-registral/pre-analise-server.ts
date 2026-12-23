import crypto from 'node:crypto';
import { GoogleGenerativeAI } from '@google/generative-ai';
import { prisma } from '@/lib/prisma';
import {
  buscarDossieQualificacaoViaConnector,
  consultarContraditorioWebriViaConnector,
  type QualificacaoContraditorioWebriDTO,
  type QualificacaoDossieDTO,
} from '@/lib/qualificacao-registral/connector-bridge';
import type { FatorExigenciaNota } from '@/lib/qualificacao-registral/dossie-workspace';
import {
  validarCitacoesClosedBook,
  type FiorixIaChunkCitacaoDTO,
} from '@/lib/qualificacao-registral/fiorix-ia-corpus';
import {
  buscarAcervoNotasDevolutivas7Ri,
  buscarBaseVetorialHibrida,
} from '@/lib/qualificacao-registral/fiorix-ia-engine';
import { listarModelosNotaTenant } from '@/lib/qualificacao-registral/modelos-nota-server';
import { extrairExtratoContraditorio } from '@/lib/qualificacao-registral/partes-extrato-parser';
import {
  PRE_ANALISE_MOTOR_VERSAO,
  executarPreAnaliseTituloMatricula,
  resumirPreAnaliseParaFila,
  vincularModeloBiblioteca7Ri,
  type PreAnaliseDivergenciaDTO,
  type PreAnaliseResultadoDTO,
  type PreQualificacaoFilaResumoDTO,
} from '@/lib/qualificacao-registral/pre-analise-engine';
import { precisaExtracaoPreRobo } from '@/lib/qualificacao-registral/pre-robo-extrator-engine';
import { enriquecerDossiePreRoboInstantaneo } from '@/lib/qualificacao-registral/pre-robo-extrator-server';

const FATORES_VALIDOS = new Set<FatorExigenciaNota>([
  'DISPONIBILIDADE',
  'CONTINUIDADE',
  'ESPECIALIDADE',
  'QUALIFICACAO_REPRESENTACAO',
  'FISCAL_TRIBUTARIO',
  'FORMALIDADE',
]);

function getGeminiKey(): string {
  return (
    process.env.GEMINI_API_KEY ||
    process.env.GOOGLE_GENERATIVE_AI_API_KEY ||
    process.env.GOOGLE_API_KEY ||
    ''
  ).trim();
}

function normalizeDedup(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .slice(0, 80);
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
    passos.push('Analisar os protocolos anteriores prioritários, bloqueios, frações ou indisponibilidades ativas antes de lavrar qualquer ato.');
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

interface AchadoIaRaw {
  fator?: string;
  severidade?: string;
  titulo?: string;
  detalhe?: string;
  citacaoId?: string;
  incluirNaNota?: boolean;
}

export async function executarPreAnaliseAssistida(params: {
  tenantId: string;
  usuarioId: string;
  usuarioNome: string;
  dossie: QualificacaoDossieDTO;
  contraditorioWebri?: QualificacaoContraditorioWebriDTO | null;
  usarLlm?: boolean;
}): Promise<PreAnaliseResultadoDTO> {
  const startedAt = Date.now();

  // 1) Carrega Biblioteca de Modelos do 7º RI para vincular cláusulas vigentes
  const modelosBiblioteca = await listarModelosNotaTenant(params.tenantId).catch(() => []);

  const base = executarPreAnaliseTituloMatricula({
    dossie: params.dossie,
    contraditorioWebri: params.contraditorioWebri ?? null,
    modelosBiblioteca,
  });

  // 2) Busca paralela na Base Jurídica IA e no acervo real anonimizado (W:\DEVOLUCAO)
  let modoBuscaBaseIa: 'HIBRIDO_PGVECTOR_RRF' | 'FTS_DETERMINISTICO' = 'FTS_DETERMINISTICO';
  let chunks: FiorixIaChunkCitacaoDTO[] = [];
  const [searchRes, acervoRes] = await Promise.all([
    buscarBaseVetorialHibrida({
      consulta: base.consultaBaseIaSugerida,
      limite: 8,
    }).catch(() => ({ modoBusca: 'FTS_DETERMINISTICO' as const, chunks: [] as FiorixIaChunkCitacaoDTO[] })),
    buscarAcervoNotasDevolutivas7Ri({
      consulta: base.consultaBaseIaSugerida,
      limite: 4,
    }).catch(() => ({ modoBusca: 'FTS_DETERMINISTICO' as const, hits: [] })),
  ]);
  modoBuscaBaseIa = searchRes.modoBusca;
  chunks = searchRes.chunks;

  // 3) Síntese determinística padrão
  const fallback = buildFallbackSintese(base);
  let modoAnalise: 'IA_CLOSED_BOOK' | 'DETERMINISTICO' = 'DETERMINISTICO';
  let modeloLlm = 'deterministico-7ri';
  let sinteseExecutiva = fallback.sinteseExecutiva;
  let proximosPassos = fallback.proximosPassos;
  let fontesVerificadas: FiorixIaChunkCitacaoDTO[] = chunks.slice(0, 4);

  const divergencias = [...base.divergencias];
  const exigenciasSugeridas = [...base.exigenciasSugeridas];
  const modelos7RiVinculados = new Set(base.modelos7RiVinculados);
  let veredito = base.veredito;
  let vereditoLabel = base.vereditoLabel;
  let vereditoResumo = base.vereditoResumo;

  // 4) Segunda camada opcional com Gemini Closed-Book (auditoria jurídica nos 7 princípios)
  const geminiKey = params.usarLlm === false ? '' : getGeminiKey();
  if (geminiKey && chunks.length > 0) {
    const extrato = extrairExtratoContraditorio(
      params.dossie.processo.resumoEscrituraJson,
      params.dossie.atos,
    );

    const contextBlock = chunks
      .map(
        (c) =>
          `[ID=${c.id}] ${c.identificacao} (${c.codigoDispositivo}): ${c.resumoPratico || c.textoIntegral.slice(0, 360)}`,
      )
      .join('\n');

    const resumoPartes = extrato.partes
      .filter((p) => p.polo !== 'ato')
      .slice(0, 10)
      .map(
        (p) =>
          `- ${p.tipoParticipacao}: ${p.nome}${p.estadoCivil ? ` (${p.estadoCivil}${p.regimeBens ? `, ${p.regimeBens}` : ''})` : ''}${p.percentual ? ` · ${p.percentual}` : ''}`,
      )
      .join('\n');

    const resumoDivergencias =
      divergencias.length > 0
        ? divergencias
            .slice(0, 10)
            .map((d) => `- [${d.severidade}] ${d.titulo}: ${d.detalhe}`)
            .join('\n')
        : 'Nenhuma divergência determinística crítica encontrada.';

    const resumoAnexos =
      params.dossie.documentos.length > 0
        ? params.dossie.documentos
            .slice(0, 10)
            .map((d) => `- ${d.nomeArquivo || 'arquivo'}${d.isTitulo ? ' (Título)' : ''} (${d.qtdPaginasOcr} págs OCR)`)
            .join('\n')
        : 'Nenhum anexo listado.';

    const codigosBiblioteca = modelosBiblioteca
      .slice(0, 14)
      .map((m) => `${m.codigo} (${m.fator})`)
      .join(', ');

    const systemInstruction = `Você é auditor jurídico sênior de apoio do 7º Registro de Imóveis de São Paulo.
Regras rígidas:
- Use APENAS os fatos informados abaixo e os trechos oficiais listados em [ID=...]. Nunca invente fatos, datas, nomes ou artigos.
- Não repita divergências já listadas pelo motor determinístico.
- Escreva em português claro e objetivo, sem usar as palavras "gate" ou "WORM".
- Retorne exclusivamente JSON válido com:
  - sinteseExecutiva: string (até 3 frases diretas)
  - proximosPassos: string[] (máximo 4 ações práticas)
  - citacoesIds: string[] (somente IDs exatos presentes em [ID=...])
  - achadosJuridicosAdicionais: array (máximo 3 itens) apenas para riscos jurídicos reais NÃO detectados pelo motor determinístico (ex.: cláusula restritiva, usufruto, Reforma Tributária 2027, entendimento da 1ª VRP-SP/CSM-SP), onde cada item tem:
      { fator: "DISPONIBILIDADE"|"CONTINUIDADE"|"ESPECIALIDADE"|"QUALIFICACAO_REPRESENTACAO"|"FISCAL_TRIBUTARIO"|"FORMALIDADE", severidade: "CRITICO"|"ATENCAO", titulo: string, detalhe: string, citacaoId: string (OBRIGATÓRIO estar em [ID=...]), incluirNaNota: boolean }`;

    const userPrompt = `Protocolo: ${params.dossie.processo.numeroProtocoloExterno || params.dossie.processo.protocoloLocal || params.dossie.processo.id}
Natureza: ${params.dossie.processo.naturezaDescricao || 'Não informada'}
Valor do negócio: ${extrato.valorNegocio || 'Não informado'}
Veredito determinístico: ${base.vereditoLabel}
Cobertura automática: ${base.nivelConfianca.label}

PARTES EXTRAÍDAS:
${resumoPartes || 'Nenhuma parte estruturada.'}

ANEXOS DO INGRESSO:
${resumoAnexos}

DIVERGÊNCIAS DETERMINÍSTICAS JÁ DETECTADAS:
${resumoDivergencias}

CÓDIGOS DA BIBLIOTECA DO 7º RI: ${codigosBiblioteca || 'Padrão seed'}

TRECHOS OFICIAIS RECUPERADOS (fiorix_ia):
${contextBlock}`;

    try {
      const genAI = new GoogleGenerativeAI(geminiKey);
      for (const modelName of ['gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemini-2.0-flash']) {
        try {
          const model = genAI.getGenerativeModel({
            model: modelName,
            systemInstruction,
            generationConfig: {
              temperature: 0.05,
              maxOutputTokens: 1100,
              responseMimeType: 'application/json',
            },
          });
          const res = await Promise.race([
            model.generateContent({
              contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
            }),
            new Promise<never>((_, reject) =>
              setTimeout(() => reject(new Error('Timeout LLM (10s)')), 10000),
            ),
          ]);
          const rawText = res.response.text()?.trim();
          if (!rawText) continue;
          const cleaned = rawText.replace(/^```(?:json)?\s*/i, '').replace(/```$/i, '').trim();
          const parsed = JSON.parse(cleaned) as {
            sinteseExecutiva?: string;
            proximosPassos?: string[];
            citacoesIds?: string[];
            achadosJuridicosAdicionais?: AchadoIaRaw[];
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

            // Filtro anti-alucinação rígido para achados adicionais da IA
            const existingTitles = new Set(divergencias.map((d) => normalizeDedup(d.titulo)));
            const achadosRaw = Array.isArray(parsed.achadosJuridicosAdicionais)
              ? parsed.achadosJuridicosAdicionais.slice(0, 3)
              : [];

            let adicionouCriticoIa = false;
            for (let i = 0; i < achadosRaw.length; i += 1) {
              const ach = achadosRaw[i];
              if (!ach || typeof ach !== 'object') continue;
              const titulo = String(ach.titulo || '').trim();
              const detalhe = String(ach.detalhe || '').trim();
              const citacaoId = String(ach.citacaoId || '').trim();
              if (!titulo || !detalhe || !citacaoId) continue;

              // Só aceita achado se citar exatamente um chunk oficial de fiorix_ia
              const citacaoValida = validarCitacoesClosedBook([citacaoId], chunks)[0];
              if (!citacaoValida) continue;

              const key = normalizeDedup(titulo);
              if (!key || existingTitles.has(key)) continue;
              existingTitles.add(key);

              const fatorRaw = String(ach.fator || 'FORMALIDADE').toUpperCase() as FatorExigenciaNota;
              const fator: FatorExigenciaNota = FATORES_VALIDOS.has(fatorRaw)
                ? fatorRaw
                : 'FORMALIDADE';
              const severidade: 'CRITICO' | 'ATENCAO' =
                String(ach.severidade || '').toUpperCase() === 'CRITICO' ? 'CRITICO' : 'ATENCAO';

              const modelo = vincularModeloBiblioteca7Ri({
                fator,
                titulo,
                detalhe,
                modelos: modelosBiblioteca,
              });
              if (modelo) modelos7RiVinculados.add(modelo.codigo);

              const novoAchado: PreAnaliseDivergenciaDTO = {
                id: `ia-jur-${i + 1}`,
                fator,
                severidade,
                origem: 'AUDITORIA_IA_JURIDICA',
                origemLabel: 'Auditoria IA 7º RI',
                titulo: titulo.slice(0, 180),
                detalhe: detalhe.slice(0, 600),
                baseLegalSugerida: `${citacaoValida.identificacao} — ${citacaoValida.codigoDispositivo}`,
                referencia: citacaoValida.identificacao,
                incluirNaNota: Boolean(ach.incluirNaNota),
                codigoModelo7Ri: modelo?.codigo ?? null,
                vigenciaModelo: modelo?.vigenciaEfetiva ?? null,
              };
              divergencias.push(novoAchado);

              if (novoAchado.incluirNaNota) {
                exigenciasSugeridas.push({
                  id: `ia-ex-${exigenciasSugeridas.length + 1}`,
                  fator,
                  titulo: novoAchado.titulo,
                  descricao: novoAchado.detalhe,
                  baseLegal: novoAchado.baseLegalSugerida,
                  conferirVigencia: true,
                  referenciaPaginaOuAto: novoAchado.referencia,
                });
              }

              if (severidade === 'CRITICO') {
                adicionouCriticoIa = true;
              }
            }

            // Nunca rebaixa bloqueio/crítico determinístico; só eleva de APTO para EXIGENCIAS se IA achar crítico com fonte oficial
            if (adicionouCriticoIa && veredito === 'APTO_PARA_REVISAO') {
              veredito = 'EXIGENCIAS_DETECTADAS';
              vereditoLabel = 'Exigências detectadas';
              vereditoResumo =
                'A auditoria jurídica identificou ponto crítico fundamentado na Base Jurídica IA. Revise antes de aprovar.';
            }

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

  const resultadoFinal: PreAnaliseResultadoDTO = {
    ...base,
    veredito,
    vereditoLabel,
    vereditoResumo,
    divergencias,
    exigenciasSugeridas,
    modelos7RiVinculados: Array.from(modelos7RiVinculados),
    contadores: {
      criticos: divergencias.filter((d) => d.severidade === 'CRITICO').length,
      atencao: divergencias.filter((d) => d.severidade === 'ATENCAO').length,
      ok: base.checagensOk.length,
      atos: base.atosSugeridos.length,
    },
    modoAnalise,
    modoBuscaBaseIa,
    modeloLlm,
    sinteseExecutiva,
    proximosPassos,
    fontesVerificadas,
    precedentesAcervo7Ri: acervoRes.hits,
    avisoVigencia:
      'Conferir vigência normativa atual na fonte oficial antes de emitir Nota Devolutiva ou aprovar o registro.',
    duracaoMs,
    geradoEm: new Date().toISOString(),
  };

  // Persistência compartilhada não bloqueante para exibir selo na Fila
  await salvarPreQualificacaoFila({
    tenantId: params.tenantId,
    recepcaoProcessoId: params.dossie.processo.id,
    numeroProtocolo: protoRef,
    roboAtualizadoEm: params.dossie.processo.roboAtualizadoEm ?? null,
    webriSemaforo: params.contraditorioWebri?.webriOk
      ? params.contraditorioWebri.semaforo
      : null,
    usuarioId: params.usuarioId,
    usuarioNome: params.usuarioNome,
    analise: resultadoFinal,
  }).catch(() => null);

  return resultadoFinal;
}

// ============================================================================
// FASE 2 — Persistência & Orquestração por Protocolo (fiorix_ia)
// ============================================================================

interface RawPreQualRow {
  recepcao_processo_id: number;
  numero_protocolo: string;
  robo_atualizado_em: string | null;
  veredito: string;
  veredito_label: string;
  cobertura_pct: number;
  cobertura_faixa: string;
  criticos_count: number;
  atencao_count: number;
  ok_count: number;
  exigencias_count: number;
  atos_count: number;
  webri_semaforo: string | null;
  modelos_7ri_json: unknown;
  executado_por_nome: string;
  gerado_em: Date | string;
  motor_versao?: number | null;
  resultado_json?: unknown;
}

function isTabelaPreQualAusente(err: unknown): boolean {
  const code = (err as { code?: string })?.code;
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return code === 'P2021' || msg.includes('42P01') || msg.includes('does not exist');
}

function mapRawPreQualResumo(row: RawPreQualRow): PreQualificacaoFilaResumoDTO {
  const modelos = Array.isArray(row.modelos_7ri_json)
    ? row.modelos_7ri_json.map((m) => String(m)).filter(Boolean)
    : [];
  const faixaRaw = String(row.cobertura_faixa || 'MEDIA').toUpperCase();
  const coberturaFaixa: 'ALTA' | 'MEDIA' | 'BAIXA' =
    faixaRaw === 'ALTA' || faixaRaw === 'BAIXA' ? faixaRaw : 'MEDIA';

  return {
    motorVersao:
      typeof row.motor_versao === 'number'
        ? row.motor_versao
        : Number(row.motor_versao) || 1,
    recepcaoProcessoId: Number(row.recepcao_processo_id),
    numeroProtocolo: String(row.numero_protocolo || ''),
    roboAtualizadoEm: row.robo_atualizado_em ?? null,
    veredito: row.veredito as PreAnaliseResultadoDTO['veredito'],
    vereditoLabel: String(row.veredito_label || ''),
    coberturaPct: Number(row.cobertura_pct) || 0,
    coberturaFaixa,
    criticos: Number(row.criticos_count) || 0,
    atencao: Number(row.atencao_count) || 0,
    ok: Number(row.ok_count) || 0,
    exigencias: Number(row.exigencias_count) || 0,
    atos: Number(row.atos_count) || 0,
    webriSemaforo: row.webri_semaforo ?? null,
    modelos7Ri: modelos,
    executadoPorNome: String(row.executado_por_nome || ''),
    geradoEm:
      row.gerado_em instanceof Date
        ? row.gerado_em.toISOString()
        : String(row.gerado_em || ''),
  };
}

export async function salvarPreQualificacaoFila(params: {
  tenantId: string;
  recepcaoProcessoId: number;
  numeroProtocolo: string;
  roboAtualizadoEm: string | null;
  webriSemaforo: string | null;
  usuarioId: string;
  usuarioNome: string;
  analise: PreAnaliseResultadoDTO;
}): Promise<PreQualificacaoFilaResumoDTO | null> {
  const resumo = resumirPreAnaliseParaFila({
    recepcaoProcessoId: params.recepcaoProcessoId,
    numeroProtocolo: params.numeroProtocolo,
    roboAtualizadoEm: params.roboAtualizadoEm,
    webriSemaforo: params.webriSemaforo,
    usuarioNome: params.usuarioNome,
    analise: params.analise,
  });

  try {
    const id = `pq-${params.tenantId.slice(0, 8)}-${params.recepcaoProcessoId}`;
    await prisma.$executeRaw`
      INSERT INTO fiorix_ia.ia_pre_qualificacao_fila (
        id, tenant_id, recepcao_processo_id, numero_protocolo, robo_atualizado_em,
        veredito, veredito_label, cobertura_pct, cobertura_faixa,
        criticos_count, atencao_count, ok_count, exigencias_count, atos_count,
        webri_semaforo, modelos_7ri_json, resultado_json,
        executado_por_id, executado_por_nome, duracao_ms, gerado_em, atualizado_em
      )
      VALUES (
        ${id},
        ${params.tenantId},
        ${params.recepcaoProcessoId},
        ${params.numeroProtocolo},
        ${params.roboAtualizadoEm},
        ${resumo.veredito},
        ${resumo.vereditoLabel},
        ${resumo.coberturaPct},
        ${resumo.coberturaFaixa},
        ${resumo.criticos},
        ${resumo.atencao},
        ${resumo.ok},
        ${resumo.exigencias},
        ${resumo.atos},
        ${resumo.webriSemaforo},
        ${JSON.stringify(resumo.modelos7Ri)}::jsonb,
        ${JSON.stringify(params.analise)}::jsonb,
        ${params.usuarioId},
        ${params.usuarioNome},
        ${params.analise.duracaoMs},
        now(),
        now()
      )
      ON CONFLICT (tenant_id, recepcao_processo_id) DO UPDATE SET
        numero_protocolo = EXCLUDED.numero_protocolo,
        robo_atualizado_em = EXCLUDED.robo_atualizado_em,
        veredito = EXCLUDED.veredito,
        veredito_label = EXCLUDED.veredito_label,
        cobertura_pct = EXCLUDED.cobertura_pct,
        cobertura_faixa = EXCLUDED.cobertura_faixa,
        criticos_count = EXCLUDED.criticos_count,
        atencao_count = EXCLUDED.atencao_count,
        ok_count = EXCLUDED.ok_count,
        exigencias_count = EXCLUDED.exigencias_count,
        atos_count = EXCLUDED.atos_count,
        webri_semaforo = EXCLUDED.webri_semaforo,
        modelos_7ri_json = EXCLUDED.modelos_7ri_json,
        resultado_json = EXCLUDED.resultado_json,
        executado_por_id = EXCLUDED.executado_por_id,
        executado_por_nome = EXCLUDED.executado_por_nome,
        duracao_ms = EXCLUDED.duracao_ms,
        gerado_em = now(),
        atualizado_em = now();
    `;
    return resumo;
  } catch (err) {
    if (isTabelaPreQualAusente(err)) return null;
    throw err;
  }
}

export async function listarPreQualificacoesFila(params: {
  tenantId: string;
  recepcaoProcessoIds: readonly number[];
}): Promise<Record<number, PreQualificacaoFilaResumoDTO>> {
  const ids = params.recepcaoProcessoIds.filter((n) => Number.isInteger(n) && n > 0);
  if (ids.length === 0) return {};

  try {
    const rows = await prisma.$queryRaw<RawPreQualRow[]>`
      SELECT
        recepcao_processo_id, numero_protocolo, robo_atualizado_em,
        veredito, veredito_label, cobertura_pct, cobertura_faixa,
        criticos_count, atencao_count, ok_count, exigencias_count, atos_count,
        webri_semaforo, modelos_7ri_json, executado_por_nome, gerado_em,
        COALESCE((resultado_json->>'motorVersao')::int, 1) AS motor_versao
      FROM fiorix_ia.ia_pre_qualificacao_fila
      WHERE tenant_id = ${params.tenantId}
        AND recepcao_processo_id = ANY(${ids}::int[]);
    `;
    const out: Record<number, PreQualificacaoFilaResumoDTO> = {};
    for (const r of rows) {
      out[Number(r.recepcao_processo_id)] = mapRawPreQualResumo(r);
    }
    return out;
  } catch (err) {
    if (isTabelaPreQualAusente(err)) return {};
    return {};
  }
}

export async function carregarPreQualificacaoSalva(params: {
  tenantId: string;
  recepcaoProcessoId: number;
}): Promise<{
  resumo: PreQualificacaoFilaResumoDTO;
  analise: PreAnaliseResultadoDTO;
  motorDesatualizado: boolean;
} | null> {
  try {
    const rows = await prisma.$queryRaw<RawPreQualRow[]>`
      SELECT
        recepcao_processo_id, numero_protocolo, robo_atualizado_em,
        veredito, veredito_label, cobertura_pct, cobertura_faixa,
        criticos_count, atencao_count, ok_count, exigencias_count, atos_count,
        webri_semaforo, modelos_7ri_json, executado_por_nome, gerado_em,
        COALESCE((resultado_json->>'motorVersao')::int, 1) AS motor_versao,
        resultado_json
      FROM fiorix_ia.ia_pre_qualificacao_fila
      WHERE tenant_id = ${params.tenantId}
        AND recepcao_processo_id = ${params.recepcaoProcessoId}
      LIMIT 1;
    `;
    const row = rows[0];
    if (!row || !row.resultado_json || typeof row.resultado_json !== 'object') {
      return null;
    }
    const resumo = mapRawPreQualResumo(row);
    return {
      resumo,
      analise: row.resultado_json as PreAnaliseResultadoDTO,
      motorDesatualizado: (resumo.motorVersao ?? 1) < PRE_ANALISE_MOTOR_VERSAO,
    };
  } catch (err) {
    if (isTabelaPreQualAusente(err)) return null;
    return null;
  }
}

export async function executarPreQualificacaoPorProtocolo(params: {
  tenantId: string;
  userId: string;
  usuarioNome: string;
  recepcaoProcessoId: number;
  incluirWebri?: boolean;
  usarLlm?: boolean;
  permitirPreRobo?: boolean;
}): Promise<
  | {
      ok: true;
      statusHttp: 200;
      analise: PreAnaliseResultadoDTO;
      resumo: PreQualificacaoFilaResumoDTO;
      usadoPreRobo: boolean;
    }
  | {
      ok: false;
      statusHttp: number;
      error: string;
    }
> {
  const dossieRes = await buscarDossieQualificacaoViaConnector({
    tenantId: params.tenantId,
    userId: params.userId,
    recepcaoProcessoId: params.recepcaoProcessoId,
  });

  if (!dossieRes.ok || !dossieRes.data?.dossie) {
    return {
      ok: false,
      statusHttp: dossieRes.statusHttp || 503,
      error: dossieRes.error || 'Dossiê não encontrado no SiplanIA.',
    };
  }

  let dossie = dossieRes.data.dossie;
  let usadoPreRobo = false;
  if (params.permitirPreRobo !== false && precisaExtracaoPreRobo(dossie)) {
    const enr = await enriquecerDossiePreRoboInstantaneo({
      tenantId: params.tenantId,
      userId: params.userId,
      dossie,
      usarLlm: Boolean(params.usarLlm),
    }).catch(() => null);
    if (enr?.aplicado) {
      dossie = enr.dossieEnriquecido;
      usadoPreRobo = true;
    }
  }
  let contraditorioWebri: QualificacaoContraditorioWebriDTO | null = null;
  const protoRaw =
    dossie.processo.numeroProtocoloExterno ||
    dossie.processo.protocoloLocal ||
    null;

  if (params.incluirWebri !== false && (dossie.matriculas.length > 0 || Boolean(protoRaw))) {
    const ultimosAtosSiplania: Record<string, number | null> = {};
    for (const m of dossie.matriculas) {
      ultimosAtosSiplania[m.numeroMatricula] = m.ultimoAtoSequencia ?? null;
    }
    const webriRes = await consultarContraditorioWebriViaConnector({
      tenantId: params.tenantId,
      userId: params.userId,
      numeroProtocolo: protoRaw,
      matriculas: dossie.matriculas.map((m) => m.numeroMatricula),
      siplaniaRoboAtualizadoEm: dossie.processo.roboAtualizadoEm ?? null,
      ultimosAtosSiplania,
    }).catch(() => null);

    if (webriRes?.ok && webriRes.data?.contraditorioWebri) {
      contraditorioWebri = webriRes.data.contraditorioWebri;
      if (
        dossie.matriculas.length === 0 &&
        Array.isArray(contraditorioWebri.matriculasConsultadas) &&
        contraditorioWebri.matriculasConsultadas.length > 0
      ) {
        const descobertas = contraditorioWebri.matriculasConsultadas.map((num) => String(num));
        dossie.matriculas = descobertas.map((numeroMatricula, idx) => ({
          numeroMatricula,
          matriculaId: null,
          ordem: idx,
          origem: 'webri_ao_vivo',
          ultimoAtoSequencia: null,
          ultimoAtoNumeroTipo: null,
          totalAtos: null,
          ultimoAtoSequenciaWebri: null,
          dataConsultaWebri: contraditorioWebri?.consultadoEm ?? null,
          titulares: [],
          indisponibilidadesAtivas: [],
          indisponibilidadesBaixadas: [],
          filiacoes: [],
        }));
        dossie.processo.matriculas = descobertas;
      }
    }
  }

  const analise = await executarPreAnaliseAssistida({
    tenantId: params.tenantId,
    usuarioId: params.userId,
    usuarioNome: params.usuarioNome,
    dossie,
    contraditorioWebri,
    usarLlm: params.usarLlm ?? false,
  });

  const protoRef = String(
    dossie.processo.numeroProtocoloExterno ||
      dossie.processo.protocoloLocal ||
      dossie.processo.id,
  );
  const resumo = resumirPreAnaliseParaFila({
    recepcaoProcessoId: dossie.processo.id,
    numeroProtocolo: protoRef,
    roboAtualizadoEm: dossie.processo.roboAtualizadoEm ?? null,
    webriSemaforo: contraditorioWebri?.webriOk ? contraditorioWebri.semaforo : null,
    usuarioNome: params.usuarioNome,
    analise,
  });

  return {
    ok: true,
    statusHttp: 200,
    analise,
    resumo,
    usadoPreRobo,
  };
}
