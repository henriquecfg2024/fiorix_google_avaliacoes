import { GoogleGenerativeAI } from '@google/generative-ai';
import { z } from 'zod';
import {
  extrairTextoTituloSrvfilesViaConnector,
  type DocumentoTextoExtraidoSrvfilesDTO,
  type QualificacaoDossieDTO,
} from './connector-bridge';
import { consultarMatriculaOcrContingencia } from './lv2-ocr-provider';
import {
  extrairMetadadosPreRoboDoResumo,
  extrairResumoEscrituraDeterministicoDeTexto,
  extrairTitularesResumoDeOcrMatriculaLv2,
  mesclarEnriquecimentoPreRoboNoDossie,
  precisaExtracaoPreRobo,
  type EnriquecimentoPreRoboResultadoDTO,
  type MatriculaEnriquecidaBackupInput,
  type OrigemExtracaoPreRobo,
  type ResumoEscrituraPreRoboCanonical,
  type ResumoPreRoboMetadataDTO,
} from './pre-robo-extrator-engine';

const GEMINI_MODEL_PRE_ROBO = 'gemini-2.5-flash';
const TIMEOUT_LLM_TEXTO_MS = 12_000;
const TIMEOUT_LLM_MULTIMODAL_MS = 18_000;
const MAX_MATRICULAS_BACKUP = 3;

function getGeminiKey(): string {
  return (
    process.env.GEMINI_API_KEY ||
    process.env.GOOGLE_GENERATIVE_AI_API_KEY ||
    process.env.GOOGLE_API_KEY ||
    ''
  ).trim();
}

function parsePositiveMatricula(raw: unknown): number | null {
  const digits = String(raw ?? '').replace(/\D+/g, '').replace(/^0+/, '');
  if (!digits) return null;
  const n = Number.parseInt(digits, 10);
  return Number.isInteger(n) && n > 0 && n <= 99_999_999 ? n : null;
}

const documentoLlmSchema = z.object({
  Tipo: z.string().nullable().optional(),
  Numero: z.string(),
});

const pessoaLlmSchema = z.object({
  Nome: z.string().min(2),
  PapelWebRI: z.string().nullable().optional(),
  PapelPessoa: z.string().nullable().optional(),
  TipoParticipacao: z.string().nullable().optional(),
  Documentos: z.array(documentoLlmSchema).optional(),
  EstadoCivil: z.string().nullable().optional(),
  RegimeDeBensCasamento: z.string().nullable().optional(),
  CasadoCom: z.string().nullable().optional(),
  Profissao: z.string().nullable().optional(),
  PercentualTransacao: z.string().nullable().optional(),
});

const imovelLlmSchema = z.object({
  Matricula: z.string().nullable().optional(),
  TipoImovel: z.string().nullable().optional(),
  Endereco: z.string().nullable().optional(),
  NumerContribuinte: z.string().nullable().optional(),
  ValorImovel: z.string().nullable().optional(),
  AreaM2: z.string().nullable().optional(),
  Descricao: z.string().nullable().optional(),
});

const resumoLlmSchema = z.object({
  Vendedores: z.array(pessoaLlmSchema).optional().default([]),
  Compradores: z.array(pessoaLlmSchema).optional().default([]),
  Intervenientes: z.array(pessoaLlmSchema).optional().default([]),
  Imoveis: z.array(imovelLlmSchema).optional().default([]),
  NegocioJuridicoPrincipal: z.string().nullable().optional(),
  NegociosJuridicosPrincipais: z
    .array(
      z.object({
        Nome: z.string(),
        CodigoAtoSrei: z.string().nullable().optional(),
        NomeAtoSrei: z.string().nullable().optional(),
      }),
    )
    .optional(),
  ValorNegocio: z.string().nullable().optional(),
  TabelionatoOrgaoOrigem: z.string().nullable().optional(),
  DataLavratura: z.string().nullable().optional(),
  InformacoesTitulo: z
    .object({
      Livro: z.string().nullable().optional(),
      FolhaInicial: z.string().nullable().optional(),
      FolhaFinal: z.string().nullable().optional(),
      OrgaoEmissor: z.string().nullable().optional(),
      DataEmissao: z.string().nullable().optional(),
    })
    .optional(),
});

function buildPromptExtracaoJson(params: {
  numeroProtocolo: string;
  naturezaDescricao: string | null;
  textoDocumentos: string;
  ehMultimodal: boolean;
}): string {
  return [
    'Você é especialista em Qualificação Registral do 7º Oficial de Registro de Imóveis de São Paulo.',
    params.ehMultimodal
      ? 'Leia cuidadosamente o PDF anexado (título digitalizado) e extraia EXCLUSIVAMENTE os fatos presentes no documento.'
      : 'Leia o texto extraído diretamente do título no SRVFILES e extraia EXCLUSIVAMENTE os fatos presentes no texto.',
    'NUNCA invente nomes, CPFs, CNPJs, matrículas, valores ou datas. Se não constar, retorne null ou array vazio.',
    `Protocolo: ${params.numeroProtocolo} | Natureza informada no sistema: ${params.naturezaDescricao || 'não informada'}.`,
    'Retorne SOMENTE um objeto JSON válido com exatamente estas chaves:',
    JSON.stringify({
      Vendedores: [
        {
          Nome: 'NOME COMPLETO',
          PapelWebRI: 'Transmitente',
          Documentos: [{ Tipo: 'CPF', Numero: '000.000.000-00' }],
          EstadoCivil: null,
          RegimeDeBensCasamento: null,
          CasadoCom: null,
          Profissao: null,
          PercentualTransacao: null,
        },
      ],
      Compradores: [
        {
          Nome: 'NOME COMPLETO',
          PapelWebRI: 'Adquirente',
          Documentos: [{ Tipo: 'CPF', Numero: '000.000.000-00' }],
          EstadoCivil: null,
          RegimeDeBensCasamento: null,
          CasadoCom: null,
          Profissao: null,
          PercentualTransacao: null,
        },
      ],
      Intervenientes: [],
      Imoveis: [
        {
          Matricula: '42212',
          TipoImovel: 'Prédio Residencial',
          Endereco: '...',
          NumerContribuinte: '000.000.0000-0',
          ValorImovel: 'R$ 0,00',
          AreaM2: '0,00 m²',
          Descricao: '...',
        },
      ],
      NegocioJuridicoPrincipal: 'Ex.: Inventário e Partilha / Venda e Compra',
      NegociosJuridicosPrincipais: [
        { Nome: '...', CodigoAtoSrei: null, NomeAtoSrei: null },
      ],
      ValorNegocio: 'R$ 0,00',
      TabelionatoOrgaoOrigem: '...',
      DataLavratura: 'DD/MM/AAAA',
      InformacoesTitulo: {
        Livro: null,
        FolhaInicial: null,
        FolhaFinal: null,
        OrgaoEmissor: null,
        DataEmissao: null,
      },
    }),
    params.ehMultimodal ? '' : `\nTEXTO DOS DOCUMENTOS:\n${params.textoDocumentos.slice(0, 18_000)}`,
  ]
    .filter(Boolean)
    .join('\n');
}

function mergeResumoLlmComDeterministico(
  det: ResumoEscrituraPreRoboCanonical,
  llm: z.infer<typeof resumoLlmSchema>,
): ResumoEscrituraPreRoboCanonical {
  const matSet = new Set<string>();
  const imoveisMerged: Array<Record<string, unknown>> = [];

  for (const im of llm.Imoveis ?? []) {
    const matDigits = im.Matricula ? im.Matricula.replace(/\D+/g, '').replace(/^0+/, '') : '';
    if (matDigits) matSet.add(matDigits);
    imoveisMerged.push({
      Matricula: matDigits || im.Matricula || null,
      TipoImovel: im.TipoImovel ?? null,
      Endereco: im.Endereco ?? null,
      NumerContribuinte: im.NumerContribuinte ?? null,
      ValorImovel: im.ValorImovel ?? null,
      AreaM2: im.AreaM2 ?? null,
      Descricao: im.Descricao ?? null,
    });
  }

  // Preserva sempre matrículas/IPTU descobertos deterministicamente
  for (const dim of det.Imoveis ?? []) {
    const matStr = String(dim.Matricula ?? '').replace(/\D+/g, '').replace(/^0+/, '');
    if (matStr && !matSet.has(matStr)) {
      matSet.add(matStr);
      imoveisMerged.push(dim);
    } else if (matStr && matSet.has(matStr)) {
      const target = imoveisMerged.find(
        (x) => String(x.Matricula ?? '').replace(/\D+/g, '').replace(/^0+/, '') === matStr,
      );
      if (target) {
        if (!target.NumerContribuinte && dim.NumerContribuinte) {
          target.NumerContribuinte = dim.NumerContribuinte;
        }
        if (!target.ValorImovel && dim.ValorImovel) target.ValorImovel = dim.ValorImovel;
        if (!target.AreaM2 && dim.AreaM2) target.AreaM2 = dim.AreaM2;
        if (!target.Endereco && dim.Endereco) target.Endereco = dim.Endereco;
      }
    }
  }

  const negocioPrincipal = llm.NegocioJuridicoPrincipal || det.NegocioJuridicoPrincipal;
  const negociosArr =
    llm.NegociosJuridicosPrincipais && llm.NegociosJuridicosPrincipais.length > 0
      ? llm.NegociosJuridicosPrincipais.map((n) => ({
          Nome: n.Nome,
          CodigoAtoSrei: n.CodigoAtoSrei ?? null,
          NomeAtoSrei: n.NomeAtoSrei ?? null,
        }))
      : negocioPrincipal
        ? [{ Nome: negocioPrincipal, CodigoAtoSrei: null, NomeAtoSrei: null }]
        : det.NegociosJuridicosPrincipais;

  return {
    Vendedores:
      llm.Vendedores && llm.Vendedores.length > 0
        ? (llm.Vendedores as unknown as Array<Record<string, unknown>>)
        : det.Vendedores,
    Compradores:
      llm.Compradores && llm.Compradores.length > 0
        ? (llm.Compradores as unknown as Array<Record<string, unknown>>)
        : det.Compradores,
    Intervenientes:
      llm.Intervenientes && llm.Intervenientes.length > 0
        ? (llm.Intervenientes as unknown as Array<Record<string, unknown>>)
        : det.Intervenientes,
    Imoveis: imoveisMerged.length > 0 ? imoveisMerged : det.Imoveis,
    NegociosJuridicosPrincipais: negociosArr,
    NegocioJuridicoPrincipal: negocioPrincipal,
    ValorNegocio: llm.ValorNegocio || det.ValorNegocio,
    TabelionatoOrgaoOrigem: llm.TabelionatoOrgaoOrigem || det.TabelionatoOrgaoOrigem,
    DataLavratura: llm.DataLavratura || det.DataLavratura,
    InformacoesTitulo: {
      Livro: llm.InformacoesTitulo?.Livro ?? det.InformacoesTitulo.Livro,
      FolhaInicial: llm.InformacoesTitulo?.FolhaInicial ?? det.InformacoesTitulo.FolhaInicial,
      FolhaFinal: llm.InformacoesTitulo?.FolhaFinal ?? det.InformacoesTitulo.FolhaFinal,
      OrgaoEmissor: llm.InformacoesTitulo?.OrgaoEmissor ?? det.InformacoesTitulo.OrgaoEmissor,
      DataEmissao: llm.InformacoesTitulo?.DataEmissao ?? det.InformacoesTitulo.DataEmissao,
    },
    ...(det._textoTituloTrecho ? { _textoTituloTrecho: det._textoTituloTrecho } : {}),
    ...(det._textoMatriculasBackup ? { _textoMatriculasBackup: det._textoMatriculasBackup } : {}),
  };
}

async function extrairComGeminiFlash(params: {
  geminiKey: string;
  prompt: string;
  pdfBase64?: string | null;
  timeoutMs: number;
}): Promise<z.infer<typeof resumoLlmSchema> | null> {
  const client = new GoogleGenerativeAI(params.geminiKey);
  const model = client.getGenerativeModel({
    model: GEMINI_MODEL_PRE_ROBO,
    generationConfig: {
      temperature: 0.0,
      maxOutputTokens: 4096,
      responseMimeType: 'application/json',
    },
  });

  const parts: Array<string | { inlineData: { mimeType: string; data: string } }> = [
    params.prompt,
  ];
  if (params.pdfBase64) {
    parts.push({
      inlineData: {
        mimeType: 'application/pdf',
        data: params.pdfBase64,
      },
    });
  }

  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    const response = await Promise.race([
      model.generateContent(parts),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('timeout_gemini_pre_robo')), params.timeoutMs);
      }),
    ]);
    const rawText = response.response.text().trim();
    const cleaned = rawText
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();
    const parsedJson: unknown = JSON.parse(cleaned);
    const validated = resumoLlmSchema.safeParse(parsedJson);
    return validated.success ? validated.data : null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function carregarMatriculasDoBackup(
  tenantId: string,
  numeros: number[],
): Promise<MatriculaEnriquecidaBackupInput[]> {
  if (numeros.length === 0) return [];
  const results = await Promise.all(
    numeros.map(async (matNum): Promise<MatriculaEnriquecidaBackupInput | null> => {
      try {
        const res = await consultarMatriculaOcrContingencia(tenantId, matNum);
        if (!res.record || res.fonte === 'nenhuma') return null;
        const rec = res.record;
        const temTitularesOrigem = Array.isArray(rec.titulares) && rec.titulares.length > 0;
        const fallbackOcr =
          !temTitularesOrigem && rec.textoCompleto
            ? extrairTitularesResumoDeOcrMatriculaLv2(rec.textoCompleto, String(matNum))
            : null;

        const titulares: MatriculaEnriquecidaBackupInput['titulares'] = temTitularesOrigem
          ? rec.titulares.map((t) => ({
              nome: t.nome ?? null,
              documento: t.documento ?? null,
              tipoDocumento: t.tipoDocumento ?? null,
              documentos: t.documento ? [{ tipo: t.tipoDocumento ?? null, numero: t.documento }] : [],
              percentual: t.percentual ?? null,
              dataAtualizacao: null,
            }))
          : (fallbackOcr?.titulares ?? []);

        const indispOrigem = Array.isArray(rec.indisponibilidades) ? rec.indisponibilidades : [];
        const indispAtivasOrigem = indispOrigem
          .filter((i) => i.ativa !== false)
          .map((i) => ({
            tipo: i.tipo ?? null,
            categoria: i.categoria ?? null,
            nomeTitular: i.nomeTitular ?? null,
            descricao: i.descricao ?? null,
            atoReferencia: i.atoReferencia ?? null,
            textoAtoCompleto: null,
            ativa: true,
            dataAtualizacao: null,
          }));
        const indispBaixadasOrigem = indispOrigem
          .filter((i) => i.ativa === false)
          .map((i) => ({
            tipo: i.tipo ?? null,
            categoria: i.categoria ?? null,
            nomeTitular: i.nomeTitular ?? null,
            descricao: i.descricao ?? null,
            atoReferencia: i.atoReferencia ?? null,
            textoAtoCompleto: null,
            ativa: false,
            dataAtualizacao: null,
          }));

        const filiacoes = Array.isArray(rec.filiacoes)
          ? rec.filiacoes.map((f) => ({
              tipo: f.tipo ?? null,
              origem: f.origem ?? null,
              matriculaVinculoNumero: f.matriculaVinculoNumero ?? null,
              ehMatricula: Boolean(f.ehMatricula),
              descricao: null,
            }))
          : [];

        return {
          numeroMatricula: String(matNum),
          qtdPaginas: Number(rec.qtdPaginas || 0),
          textoCompleto: String(rec.textoCompleto || ''),
          titulares,
          indisponibilidadesAtivas:
            indispAtivasOrigem.length > 0
              ? indispAtivasOrigem
              : (fallbackOcr?.indisponibilidadesAtivas ?? []),
          indisponibilidadesBaixadas:
            indispBaixadasOrigem.length > 0
              ? indispBaixadasOrigem
              : (fallbackOcr?.indisponibilidadesBaixadas ?? []),
          filiacoes,
          ultimoAtoNumeroTipo: fallbackOcr?.ultimoAtoNumeroTipo ?? null,
          ultimoAtoSequencia: fallbackOcr?.ultimoAtoSequencia ?? null,
          totalAtos: fallbackOcr?.totalAtos ?? null,
          fonteBackup: res.fonte,
        };
      } catch {
        return null;
      }
    }),
  );

  return results.filter((r): r is MatriculaEnriquecidaBackupInput => r !== null);
}

/**
 * Executa a Fase C (Qualificação Instantânea "Pré-Robô"):
 * - Extrai texto nativo dos PDFs/DOCX direto no `SRVFILES` via Connector `v2.6.56` (`unpdf`);
 * - Lê matrículas LV2 no Backup Storage `v1` (`fiorix-lv2-ocr-backup`) em paralelo (US$ 0,00/mês);
 * - Gera `resumoEscrituraJson` canônico determinístico + refinamento opcional com Gemini `2.5-flash`
 *   (incluindo Tier 2 multimodal quando o título principal for PDF escaneado <= 5 MB).
 * Nunca persiste `pdfBase64Fallback` e nunca escreve em `.KEN`, `SRVFILES`, `SRVSQL` ou `SRVSIPLANIA`.
 */
export async function enriquecerDossiePreRoboInstantaneo(params: {
  tenantId: string;
  userId: string;
  dossie: QualificacaoDossieDTO;
  forcarReextracao?: boolean;
  usarLlm?: boolean;
}): Promise<{
  aplicado: boolean;
  dossieEnriquecido: QualificacaoDossieDTO;
  resumoPreRobo: ResumoPreRoboMetadataDTO | null;
}> {
  if (!params.forcarReextracao && !precisaExtracaoPreRobo(params.dossie)) {
    return {
      aplicado: false,
      dossieEnriquecido: params.dossie,
      resumoPreRobo: extrairMetadadosPreRoboDoResumo(params.dossie.processo.resumoEscrituraJson),
    };
  }

  const startedAt = Date.now();
  const avisos: string[] = [];
  const numeroProtocolo =
    params.dossie.processo.numeroProtocoloExterno ||
    (params.dossie.processo.protocoloLocal
      ? String(params.dossie.processo.protocoloLocal)
      : null);

  const caminhosPreferenciais = (params.dossie.documentos ?? [])
    .slice(0, 12)
    .map((d) => ({
      nomeArquivo: d.nomeArquivo,
      caminhoArquivo: d.caminhoArquivo,
      isTitulo: Boolean(d.isTitulo),
    }));

  const matsIniciaisSet = new Set<number>();
  for (const m of params.dossie.matriculas ?? []) {
    const n = parsePositiveMatricula(m.numeroMatricula);
    if (n && matsIniciaisSet.size < MAX_MATRICULAS_BACKUP) matsIniciaisSet.add(n);
  }
  for (const m of params.dossie.processo.matriculas ?? []) {
    const n = parsePositiveMatricula(m);
    if (n && matsIniciaisSet.size < MAX_MATRICULAS_BACKUP) matsIniciaisSet.add(n);
  }
  const matsIniciais = Array.from(matsIniciaisSet);

  // Rodada 1 em paralelo: texto direto do SRVFILES + backup OCR das matrículas já conhecidas
  const [srvfilesRes, backupRodada1] = await Promise.all([
    extrairTextoTituloSrvfilesViaConnector({
      tenantId: params.tenantId,
      userId: params.userId,
      numeroProtocolo,
      caminhosPreferenciais,
      maxDocs: 3,
      maxPaginasPrincipal: 15,
      maxPaginasAnexo: 4,
      maxCharsPorDoc: 24_000,
    }).catch((err: unknown) => ({
      ok: false,
      statusHttp: 503,
      connectorId: null,
      data: null,
      error: err instanceof Error ? err.message : 'Falha ao consultar SRVFILES via Connector.',
    })),
    carregarMatriculasDoBackup(params.tenantId, matsIniciais),
  ]);

  let docsExtraidos: DocumentoTextoExtraidoSrvfilesDTO[] = [];
  if (srvfilesRes.ok && srvfilesRes.data?.documentos) {
    docsExtraidos = srvfilesRes.data.documentos;
  } else if (srvfilesRes.error) {
    avisos.push(`SRVFILES: ${srvfilesRes.error.slice(0, 140)}`);
  }

  for (const d of docsExtraidos) {
    if (d.metodoExtracao === 'erro' && d.erro) {
      avisos.push(`${d.nomeArquivo}: ${d.erro}`);
    }
  }

  // Separa eventual base64 multimodal (nunca será persistido nem devolvido)
  const docPrincipalMultimodal = docsExtraidos.find(
    (d) => d.isTitulo && d.metodoExtracao === 'pdf_multimodal_base64' && Boolean(d.pdfBase64Fallback),
  );
  const pdfBase64Multimodal = docPrincipalMultimodal?.pdfBase64Fallback ?? null;

  // Sanitiza documentos removendo o campo binário base64 antes de qualquer processamento de resumo
  const docsLimpos: DocumentoTextoExtraidoSrvfilesDTO[] = docsExtraidos.map((d) => ({
    ...d,
    pdfBase64Fallback: undefined,
  }));

  // Se nenhum texto foi obtido E não há PDF multimodal E não há backup OCR, não aplica vazio
  const totalCharsDocs = docsLimpos.reduce((acc, d) => acc + (d.texto?.length || 0), 0);
  if (totalCharsDocs === 0 && !pdfBase64Multimodal && backupRodada1.length === 0) {
    return {
      aplicado: false,
      dossieEnriquecido: params.dossie,
      resumoPreRobo: {
        origem: 'PRE_ROBO_SRVFILES_DETERMINISTICO',
        extraidoEm: new Date().toISOString(),
        documentosLidos: docsLimpos.length,
        paginasLidas: 0,
        matriculasBackupLidas: 0,
        matriculasDescobertas: [],
        modeloLlm: null,
        avisos:
          avisos.length > 0
            ? avisos
            : ['Nenhum PDF textual acessível encontrado no SRVFILES para este protocolo.'],
        duracaoMs: Date.now() - startedAt,
      },
    };
  }

  // Extração determinística inicial (também revela matrículas citadas no título!)
  const resumoDetPreliminar = extrairResumoEscrituraDeterministicoDeTexto({
    documentos: docsLimpos,
    naturezaFallback: params.dossie.processo.naturezaDescricao,
    matriculasConhecidas: matsIniciais.map(String),
  });

  // Rodada 2: busca no backup OCR as matrículas recém-descobertas no texto do título (até 3 no total)
  const novasMatsParaBackup: number[] = [];
  for (const im of resumoDetPreliminar.Imoveis) {
    const n = parsePositiveMatricula(im.Matricula);
    if (
      n &&
      !matsIniciaisSet.has(n) &&
      !novasMatsParaBackup.includes(n) &&
      matsIniciaisSet.size + novasMatsParaBackup.length < MAX_MATRICULAS_BACKUP
    ) {
      novasMatsParaBackup.push(n);
    }
  }
  const backupRodada2 =
    novasMatsParaBackup.length > 0
      ? await carregarMatriculasDoBackup(params.tenantId, novasMatsParaBackup)
      : [];
  const todasMatriculasBackup = [...backupRodada1, ...backupRodada2];

  const textoMatriculasBackup = todasMatriculasBackup
    .map((m) => `[MATRÍCULA LV2 ${m.numeroMatricula} — BACKUP OCR]\n${m.textoCompleto.slice(0, 2_200)}`)
    .join('\n\n')
    .slice(0, 6_000);

  let resumoFinal = extrairResumoEscrituraDeterministicoDeTexto({
    documentos: docsLimpos,
    naturezaFallback: params.dossie.processo.naturezaDescricao,
    matriculasConhecidas: Array.from(
      new Set([...matsIniciais.map(String), ...todasMatriculasBackup.map((m) => m.numeroMatricula)]),
    ),
    textoMatriculasBackup,
  });

  // Enriquecimento opcional com Gemini 2.5-Flash (texto nativo ou Tier 2 multimodal)
  let origem: OrigemExtracaoPreRobo = 'PRE_ROBO_SRVFILES_DETERMINISTICO';
  let modeloLlm: string | null = null;
  const geminiKey = getGeminiKey();

  if (params.usarLlm !== false && geminiKey && (totalCharsDocs >= 120 || Boolean(pdfBase64Multimodal))) {
    const ehMultimodal = Boolean(pdfBase64Multimodal && totalCharsDocs < 120);
    const prompt = buildPromptExtracaoJson({
      numeroProtocolo: numeroProtocolo || String(params.dossie.processo.id),
      naturezaDescricao: params.dossie.processo.naturezaDescricao,
      textoDocumentos: resumoFinal._textoTituloTrecho || docsLimpos.map((d) => d.texto).join('\n\n'),
      ehMultimodal,
    });

    try {
      const llmParsed = await extrairComGeminiFlash({
        geminiKey,
        prompt,
        pdfBase64: ehMultimodal ? pdfBase64Multimodal : null,
        timeoutMs: ehMultimodal ? TIMEOUT_LLM_MULTIMODAL_MS : TIMEOUT_LLM_TEXTO_MS,
      });
      if (llmParsed) {
        resumoFinal = mergeResumoLlmComDeterministico(resumoFinal, llmParsed);
        origem = ehMultimodal ? 'PRE_ROBO_SRVFILES_MULTIMODAL_LLM' : 'PRE_ROBO_SRVFILES_LLM';
        modeloLlm = GEMINI_MODEL_PRE_ROBO;
      } else {
        avisos.push('Resposta estruturada da IA não passou na validação; aplicado parser determinístico.');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'erro desconhecido';
      avisos.push(
        msg.includes('timeout_gemini_pre_robo')
          ? 'IA excedeu o tempo limite; aplicado parser determinístico instantâneo.'
          : 'IA indisponível no momento; aplicado parser determinístico instantâneo.',
      );
    }
  } else if (params.usarLlm !== false && !geminiKey && pdfBase64Multimodal) {
    avisos.push('Título escaneado sem texto nativo e chave Gemini ausente para leitura multimodal.');
  }

  // Se o LLM descobriu uma matrícula nova ainda não lida do backup, faz leitura rápida
  const matsJaLidasBackup = new Set(todasMatriculasBackup.map((m) => m.numeroMatricula));
  const extrasLlm: number[] = [];
  for (const im of resumoFinal.Imoveis) {
    const n = parsePositiveMatricula(im.Matricula);
    if (
      n &&
      !matsJaLidasBackup.has(String(n)) &&
      todasMatriculasBackup.length + extrasLlm.length < MAX_MATRICULAS_BACKUP &&
      !extrasLlm.includes(n)
    ) {
      extrasLlm.push(n);
    }
  }
  if (extrasLlm.length > 0) {
    const extraBackup = await carregarMatriculasDoBackup(params.tenantId, extrasLlm);
    todasMatriculasBackup.push(...extraBackup);
  }

  const matriculasDescobertas = Array.from(
    new Set(
      [
        ...resumoFinal.Imoveis.map((im) => parsePositiveMatricula(im.Matricula)),
        ...todasMatriculasBackup.map((m) => parsePositiveMatricula(m.numeroMatricula)),
      ]
        .filter((n): n is number => n !== null)
        .map(String),
    ),
  );

  const paginasPorDocumentoNome: Record<string, number> = {};
  let totalPaginasLidas = 0;
  for (const d of docsLimpos) {
    totalPaginasLidas += d.paginasLidas || 0;
    if (d.nomeArquivo && d.paginasLidas > 0) {
      paginasPorDocumentoNome[d.nomeArquivo.trim().toLowerCase()] = d.paginasLidas;
    }
  }

  const metadados: ResumoPreRoboMetadataDTO = {
    origem,
    extraidoEm: new Date().toISOString(),
    documentosLidos: docsLimpos.filter((d) => d.metodoExtracao !== 'erro').length,
    paginasLidas: totalPaginasLidas,
    matriculasBackupLidas: todasMatriculasBackup.length,
    matriculasDescobertas,
    modeloLlm,
    avisos,
    duracaoMs: Date.now() - startedAt,
  };

  const resumoComMeta: ResumoEscrituraPreRoboCanonical = {
    ...resumoFinal,
    _origemFiorixPreRobo: metadados,
  };

  const enriquecimento: EnriquecimentoPreRoboResultadoDTO = {
    aplicado: true,
    resumoEscrituraJson: resumoComMeta,
    matriculasEnriquecidas: todasMatriculasBackup,
    paginasPorDocumentoNome,
    metadados,
  };

  return {
    aplicado: true,
    dossieEnriquecido: mesclarEnriquecimentoPreRoboNoDossie(params.dossie, enriquecimento),
    resumoPreRobo: metadados,
  };
}
