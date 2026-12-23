/**
 * Motor puro do Fluxo de Reexame de Títulos Devolvidos (2ª Entrada).
 *
 * - Controla status item a item das exigências (`PENDENTE` | `ATENDIDA` | `DISPENSADA`);
 * - Prioriza prazo legal real de reentrada / prenotação do SRVSQL\WEBRI (LRP art. 205);
 * - Mantém observações de reexame estritamente no Bloco Interno (nunca saem na Nota Devolutiva).
 *
 * Browser + Server safe (não importa Prisma nem módulos `node:*`).
 */

import type { QualificacaoContraditorioWebriDTO } from '@/lib/qualificacao-registral/connector-bridge';
import type {
  ExigenciaNotaDTO,
  StatusCanonicoQualificacao,
  StatusReexameExigencia,
} from '@/lib/qualificacao-registral/dossie-workspace';
import {
  classificarUrgenciaPrazo,
  type PainelOficialUrgenciaDTO,
} from '@/lib/qualificacao-registral/painel-oficial-engine';

export interface ResumoReexameDTO {
  emReexame: boolean;
  origemSinalReexame: 'WEBRI_REENTRADA' | 'DOSSIE_DEVOLVIDO' | 'EXIGENCIAS_ATIVAS' | null;
  dataUltimaReentrada: string | null;
  dataDevolucaoAnterior: string | null;
  prazoLegalIso: string | null;
  prazoFonteLabel: string;
  urgenciaPrazo: PainelOficialUrgenciaDTO;
  totalExigencias: number;
  pendentes: number;
  atendidas: number;
  dispensadas: number;
  todasSanadas: boolean;
  percentualSanado: number;
}

export function avaliarResumoReexame(params: {
  statusCanonico?: StatusCanonicoQualificacao | null;
  exigencias: readonly ExigenciaNotaDTO[];
  dataLimiteValidade?: string | null;
  contraditorioWebri?: QualificacaoContraditorioWebriDTO | null;
  now?: Date;
}): ResumoReexameDTO {
  const now = params.now ?? new Date();
  const proto = params.contraditorioWebri?.protocoloAtual ?? null;

  let prazoLegalIso: string | null = null;
  let prazoFonteLabel = 'Prazo da prenotação (referência)';

  if (proto?.dtExpiraReentrada) {
    prazoLegalIso = proto.dtExpiraReentrada;
    prazoFonteLabel = 'Prazo de reentrada (WebRI · LRP art. 205)';
  } else if (proto?.dtExpiraPrn) {
    prazoLegalIso = proto.dtExpiraPrn;
    prazoFonteLabel = 'Validade da prenotação (WebRI · LRP art. 205)';
  } else if (params.dataLimiteValidade) {
    prazoLegalIso = params.dataLimiteValidade;
    prazoFonteLabel = 'Prazo de prenotação (referência SiplanIA)';
  }

  const urgenciaPrazo = classificarUrgenciaPrazo(prazoLegalIso, now);

  let pendentes = 0;
  let atendidas = 0;
  let dispensadas = 0;
  for (const ex of params.exigencias) {
    const st = ex.statusReexame ?? 'PENDENTE';
    if (st === 'ATENDIDA') atendidas += 1;
    else if (st === 'DISPENSADA') dispensadas += 1;
    else pendentes += 1;
  }

  const totalExigencias = params.exigencias.length;
  const sanadas = atendidas + dispensadas;
  const todasSanadas = totalExigencias > 0 && pendentes === 0;
  const percentualSanado =
    totalExigencias > 0 ? Math.round((sanadas / totalExigencias) * 100) : 0;

  const sinalWebri = Boolean(
    proto?.dataUltimaReentrada ||
      proto?.situacao === 'RETIRADO_EM_EXIGENCIA' ||
      proto?.dtDevolucao,
  );
  const sinalDossie = params.statusCanonico === 'DEVOLVIDO_NOTA';
  const sinalItens = sanadas > 0;

  const origemSinalReexame: ResumoReexameDTO['origemSinalReexame'] = sinalWebri
    ? 'WEBRI_REENTRADA'
    : sinalDossie
      ? 'DOSSIE_DEVOLVIDO'
      : sinalItens
        ? 'EXIGENCIAS_ATIVAS'
        : null;

  return {
    emReexame: Boolean(origemSinalReexame),
    origemSinalReexame,
    dataUltimaReentrada: proto?.dataUltimaReentrada ?? null,
    dataDevolucaoAnterior: proto?.dtDevolucao ?? null,
    prazoLegalIso,
    prazoFonteLabel,
    urgenciaPrazo,
    totalExigencias,
    pendentes,
    atendidas,
    dispensadas,
    todasSanadas,
    percentualSanado,
  };
}

export function filtrarExigenciasPendentesReexame(
  exigencias: readonly ExigenciaNotaDTO[],
): ExigenciaNotaDTO[] {
  return exigencias.filter((ex) => (ex.statusReexame ?? 'PENDENTE') === 'PENDENTE');
}

export function atualizarStatusReexameItem(
  exigencias: readonly ExigenciaNotaDTO[],
  id: string,
  status: StatusReexameExigencia,
  observacaoReexame?: string,
  nowIso: string = new Date().toISOString(),
): ExigenciaNotaDTO[] {
  return exigencias.map((ex) => {
    if (ex.id !== id) return ex;
    return {
      ...ex,
      statusReexame: status,
      observacaoReexame:
        observacaoReexame !== undefined
          ? observacaoReexame.slice(0, 500)
          : ex.observacaoReexame,
      reexaminadaEm: nowIso,
    };
  });
}

export function formatarEventoReexameParaTrilha(params: {
  tipo: 'REENTRADA' | 'CONCLUIDO_APTO' | 'SEGUNDA_NOTA';
  resumo: ResumoReexameDTO;
}): string {
  const { tipo, resumo } = params;
  const contagens = `${resumo.atendidas} atendida(s), ${resumo.dispensadas} dispensada(s), ${resumo.pendentes} pendente(s) de ${resumo.totalExigencias}.`;

  if (tipo === 'REENTRADA') {
    return `Reentrada (2ª entrada) registrada para reexame das exigências anteriores. Situação atual: ${contagens}`;
  }
  if (tipo === 'CONCLUIDO_APTO') {
    return `Todas as exigências anteriores foram sanadas no reexame (${contagens}) Dossiê retomado para conferência e aprovação final.`;
  }
  return `Nota Devolutiva complementar (reexame) gerada somente com exigências pendentes. Situação atual: ${contagens}`;
}

// ─── Fase E: Reexame Assistido Automático (100% puro · Bloco Interno) ─────────

export type StatusSugeridoReexame =
  | 'CUMPRIDA_PROVAVEL'
  | 'PARCIAL_CONFERIR'
  | 'PENDENTE_SEM_EVIDENCIA';

export interface DocumentoEntradaReexame {
  nomeArquivo: string | null;
  caminhoArquivo: string | null;
  isTitulo?: boolean;
  entrada?: number | null;
}

export interface EvidenciaDocumentoReexameDTO {
  nomeArquivo: string;
  entrada: number;
  ehNovaEntrada: boolean;
  trechoRelevante: string | null;
  termosEncontrados: string[];
}

export interface SugestaoReexameItemDTO {
  exigenciaId: string;
  statusSugerido: StatusSugeridoReexame;
  statusReexameAlvo: StatusReexameExigencia;
  confiancaPct: number;
  justificativaInterna: string;
  evidencias: EvidenciaDocumentoReexameDTO[];
}

export interface ResultadoReexameAssistidoDTO {
  analisadoEm: string;
  documentosAnalisados: number;
  novosDocumentosDetectados: number;
  maiorEntradaDetectada: number;
  sugestoes: SugestaoReexameItemDTO[];
  resumoContagem: {
    cumpridasProvaveis: number;
    parciaisConferir: number;
    pendentesSemEvidencia: number;
  };
  modeloLlm: string | null;
  avisos: string[];
}

const REGEX_ANEXO_COMPROBATORIO =
  /ITBI|ITCMD|VVR|GUIA|DARE|COMPROVANTE|CERTID|CASAMENTO|OBITO|NASCIMENTO|PROCURA|SUBSTABELEC|CND|INSS|HABITE|QUITAC|CANCEL|RETIFIC|ADITAMENTO|RERRATIFIC|REQUERIMENTO|DECLARAC|CONDOMINIO|CONTRATO_SOCIAL|JUCESP|CNIB|PACT/i;

const STOPWORDS_REEXAME = new Set([
  'para', 'como', 'mais', 'pelo', 'pela', 'pelos', 'pelas', 'sobre', 'entre',
  'onde', 'qual', 'quais', 'que', 'com', 'sem', 'dos', 'das', 'nos', 'nas',
  'uma', 'uns', 'umas', 'artigo', 'item', 'nota', 'favor', 'apresentar',
  'apresentacao', 'juntar', 'juntada', 'comprovar', 'conforme', 'devera',
  'deve', 'deste', 'desta', 'documento', 'documentos', 'numero', 'dados',
  'titulo', 'matricula', 'imovel', 'parte', 'partes', 'outorgante', 'outorgado',
]);

const CATEGORIAS_COMPROBATORIAS: ReadonlyArray<{
  id: string;
  label: string;
  exigenciaRegex: RegExp;
  docRegex: RegExp;
}> = [
  {
    id: 'ITBI_ITCMD_VVR',
    label: 'Guia fiscal (ITBI/ITCMD/VVR)',
    exigenciaRegex: /\b(itbi|itcmd|vvr|imposto|dare|valor\s+venal|isen[cç][aã]o\s+fiscal|guia\s+de\s+recolhimento)\b/i,
    docRegex: /\b(itbi|itcmd|vvr|dare|guia|arrecada[cç][aã]o|sefaz|tribut)\b/i,
  },
  {
    id: 'CERTIDAO_CIVIL',
    label: 'Certidão civil atualizada',
    exigenciaRegex: /\b(casamento|nascimento|[oó]bito|estado\s+civil|div[oó]rcio|averba[cç][aã]o\s+de\s+casamento|certid[aã]o\s+civil)\b/i,
    docRegex: /\b(casamento|nascimento|[oó]bito|averb|certid[aã]o\s+de\s+(?:casamento|[oó]bito|nascimento))\b/i,
  },
  {
    id: 'PROCURACAO',
    label: 'Procuração / substabelecimento',
    exigenciaRegex: /\b(procura[cç][aã]o|substabelecimento|mandato|poderes\s+especiais|representa[cç][aã]o)\b/i,
    docRegex: /\b(procura[cç][aã]o|substabelecimento|mandato|traslado\s+de\s+procura)\b/i,
  },
  {
    id: 'QUITACAO_AF',
    label: 'Termo de quitação / cancelamento',
    exigenciaRegex: /\b(quita[cç][aã]o|cancelamento|baixa\s+de\s+aliena[cç][aã]o|extin[cç][aã]o|libera[cç][aã]o\s+de\s+hipoteca|penhora)\b/i,
    docRegex: /\b(quita[cç][aã]o|termo\s+de\s+quita|cancelamento|baixa|autoriza[cç][aã]o\s+de\s+cancelamento)\b/i,
  },
  {
    id: 'CONSTRUCAO_CND',
    label: 'Habite-se / CND INSS',
    exigenciaRegex: /\b(habite-se|habite|cnd|inss|previdenci[aá]ri|constru[cç][aã]o|demoli[cç][aã]o|auto\s+de\s+conclus[aã]o|sero|cno)\b/i,
    docRegex: /\b(habite|cnd|inss|previdenci|conclus[aã]o|receita\s+federal|sero|cno)\b/i,
  },
  {
    id: 'RETIFICACAO_ADITAMENTO',
    label: 'Escritura / termo de retificação',
    exigenciaRegex: /\b(aditamento|rerratifica[cç][aã]o|retifica[cç][aã]o|memorial\s+descritivo|art|rrt|planta)\b/i,
    docRegex: /\b(aditamento|rerratifica|retifica|memorial|art|rrt|planta)\b/i,
  },
  {
    id: 'SOCIETARIO',
    label: 'Ato societário / JUCESP',
    exigenciaRegex: /\b(contrato\s+social|estatuto|ata\s+de\s+assembleia|jucesp|ficha\s+cadastral|poderes\s+societ[aá]rios)\b/i,
    docRegex: /\b(contrato\s+social|estatuto|ata|jucesp|junta\s+comercial|ficha\s+cadastral)\b/i,
  },
  {
    id: 'QUALIFICACAO_PESSOA',
    label: 'Documento de identificação / CPF',
    exigenciaRegex: /\b(cpf|rg|cnh|identidade|rne|qualifica[cç][aã]o\s+completa|comprovante\s+de\s+resid[eê]ncia)\b/i,
    docRegex: /\b(cpf|rg|cnh|identidade|rne|documento\s+pessoal)\b/i,
  },
  {
    id: 'REQUERIMENTO',
    label: 'Requerimento / declaração',
    exigenciaRegex: /\b(requerimento|declara[cç][aã]o|firma\s+reconhecida|anu[eê]ncia)\b/i,
    docRegex: /\b(requerimento|declara[cç][aã]o|anu[eê]ncia|termo\s+de\s+responsabilidade)\b/i,
  },
];

function foldReexame(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function extrairTermosChave(texto: string): string[] {
  const folded = foldReexame(texto).replace(/[^a-z0-9]+/g, ' ');
  const seen = new Set<string>();
  const out: string[] = [];
  for (const tok of folded.split(' ')) {
    if (tok.length < 4 || STOPWORDS_REEXAME.has(tok) || /^\d+$/.test(tok)) continue;
    if (seen.has(tok)) continue;
    seen.add(tok);
    out.push(tok);
    if (out.length >= 12) break;
  }
  return out;
}

/**
 * Seleciona até `maxDocs` documentos mais relevantes para análise de reexame,
 * priorizando arquivos de reentrada (`entrada > 1` / `maiorEntrada`) e anexos comprobatórios.
 */
export function identificarDocumentosReentrada(
  documentos: ReadonlyArray<DocumentoEntradaReexame>,
  maxDocs = 3,
): {
  maiorEntrada: number;
  novosDocumentosCount: number;
  documentosPriorizados: Array<{
    nomeArquivo: string;
    caminhoArquivo: string;
    isTitulo: boolean;
    entrada: number;
    ehNovaEntrada: boolean;
  }>;
} {
  let maiorEntrada = 1;
  for (const d of documentos) {
    const ent = typeof d.entrada === 'number' && Number.isFinite(d.entrada) && d.entrada > 0
      ? Math.trunc(d.entrada)
      : 1;
    if (ent > maiorEntrada) maiorEntrada = ent;
  }

  const suportados = documentos
    .map((d) => {
      const nome = String(d.nomeArquivo || '').trim();
      const caminho = String(d.caminhoArquivo || '').trim();
      const ent = typeof d.entrada === 'number' && Number.isFinite(d.entrada) && d.entrada > 0
        ? Math.trunc(d.entrada)
        : 1;
      const ehNovaEntrada = maiorEntrada > 1 && ent === maiorEntrada;
      return {
        nomeArquivo: nome,
        caminhoArquivo: caminho,
        isTitulo: Boolean(d.isTitulo),
        entrada: ent,
        ehNovaEntrada,
      };
    })
    .filter((d) => d.caminhoArquivo.length > 0 && /\.(pdf|docx)$/i.test(d.nomeArquivo || d.caminhoArquivo));

  const novosDocumentosCount = suportados.filter((d) => d.entrada > 1).length;

  suportados.sort((a, b) => {
    // 1. Nova entrada primeiro
    if (a.ehNovaEntrada !== b.ehNovaEntrada) return a.ehNovaEntrada ? -1 : 1;
    // 2. Maior número de entrada
    if (b.entrada !== a.entrada) return b.entrada - a.entrada;
    // 3. Anexo comprobatório antes de título genérico
    const aAnexo = REGEX_ANEXO_COMPROBATORIO.test(a.nomeArquivo);
    const bAnexo = REGEX_ANEXO_COMPROBATORIO.test(b.nomeArquivo);
    if (aAnexo !== bAnexo) return aAnexo ? -1 : 1;
    return a.nomeArquivo.localeCompare(b.nomeArquivo, 'pt-BR');
  });

  return {
    maiorEntrada,
    novosDocumentosCount,
    documentosPriorizados: suportados.slice(0, Math.max(1, Math.min(5, maxDocs))),
  };
}

/**
 * Cruza de forma determinística (zero custo LLM) exigências pendentes contra os
 * textos extraídos do `SRVFILES` e gera sugestões restritas ao Bloco Interno.
 */
export function analisarCumprimentoExigenciasDeterministico(params: {
  exigencias: ReadonlyArray<ExigenciaNotaDTO>;
  textosDocumentos: ReadonlyArray<{
    nomeArquivo: string;
    entrada?: number;
    texto: string;
  }>;
  maiorEntrada: number;
  avisos?: string[];
}): ResultadoReexameAssistidoDTO {
  const sugestoes: SugestaoReexameItemDTO[] = [];
  let cumpridasProvaveis = 0;
  let parciaisConferir = 0;
  let pendentesSemEvidencia = 0;

  const docsPrep = params.textosDocumentos.map((d) => {
    const entrada = typeof d.entrada === 'number' && d.entrada > 0 ? Math.trunc(d.entrada) : 1;
    const ehNovaEntrada = params.maiorEntrada > 1 && entrada === params.maiorEntrada;
    const texto = String(d.texto || '');
    return {
      nomeArquivo: d.nomeArquivo,
      entrada,
      ehNovaEntrada,
      texto,
      foldedCombined: foldReexame(`${d.nomeArquivo} ${texto}`),
      foldedName: foldReexame(d.nomeArquivo),
    };
  });

  for (const ex of params.exigencias) {
    if ((ex.statusReexame ?? 'PENDENTE') !== 'PENDENTE') continue;

    const exTexto = `${ex.titulo} ${ex.descricao || ''} ${ex.baseLegal || ''}`;
    const termos = extrairTermosChave(exTexto);
    const catsExigidas = CATEGORIAS_COMPROBATORIAS.filter((c) => c.exigenciaRegex.test(exTexto));

    let melhorScore = 0;
    const evidencias: EvidenciaDocumentoReexameDTO[] = [];

    for (const doc of docsPrep) {
      let scoreDoc = 0;
      const encontrados: string[] = [];

      for (const termo of termos) {
        if (doc.foldedCombined.includes(termo)) {
          encontrados.push(termo);
          scoreDoc += doc.foldedName.includes(termo) ? 16 : 9;
        }
      }

      let catBateu = false;
      for (const cat of catsExigidas) {
        if (cat.docRegex.test(doc.nomeArquivo)) {
          scoreDoc += 46;
          catBateu = true;
        } else if (cat.docRegex.test(doc.texto)) {
          scoreDoc += 26;
          catBateu = true;
        }
      }

      if (doc.ehNovaEntrada && (encontrados.length > 0 || catBateu)) {
        scoreDoc += 16;
      }

      if (scoreDoc >= 22) {
        let trechoRelevante: string | null = null;
        if (doc.texto.trim().length > 0 && encontrados.length > 0) {
          const foldedTexto = foldReexame(doc.texto);
          const idx = foldedTexto.indexOf(encontrados[0]);
          if (idx >= 0) {
            const start = Math.max(0, idx - 45);
            trechoRelevante = doc.texto
              .slice(start, Math.min(doc.texto.length, idx + 115))
              .replace(/\s+/g, ' ')
              .trim();
          }
        }
        evidencias.push({
          nomeArquivo: doc.nomeArquivo,
          entrada: doc.entrada,
          ehNovaEntrada: doc.ehNovaEntrada,
          trechoRelevante,
          termosEncontrados: encontrados.slice(0, 6),
        });
      }

      if (scoreDoc > melhorScore) melhorScore = scoreDoc;
    }

    const confiancaPct = Math.min(96, Math.round(melhorScore));
    evidencias.sort((a, b) => (a.ehNovaEntrada === b.ehNovaEntrada ? 0 : a.ehNovaEntrada ? -1 : 1));
    const topEv = evidencias[0] ?? null;

    let statusSugerido: StatusSugeridoReexame;
    let statusReexameAlvo: StatusReexameExigencia;
    let justificativaInterna: string;

    if (confiancaPct >= 72 && topEv) {
      statusSugerido = 'CUMPRIDA_PROVAVEL';
      statusReexameAlvo = 'ATENDIDA';
      cumpridasProvaveis += 1;
      justificativaInterna = `Evidência localizada em "${topEv.nomeArquivo}"${topEv.ehNovaEntrada ? ` (entrada ${topEv.entrada})` : ''}${
        topEv.termosEncontrados.length > 0 ? ` · termos: ${topEv.termosEncontrados.slice(0, 4).join(', ')}` : ''
      }. Conferir visualmente antes de confirmar.`;
    } else if (confiancaPct >= 40 && topEv) {
      statusSugerido = 'PARCIAL_CONFERIR';
      statusReexameAlvo = 'PENDENTE';
      parciaisConferir += 1;
      justificativaInterna = `Indício parcial em "${topEv.nomeArquivo}" (${confiancaPct}%). Recomenda-se conferência visual do conteúdo no Painel 1.`;
    } else {
      statusSugerido = 'PENDENTE_SEM_EVIDENCIA';
      statusReexameAlvo = 'PENDENTE';
      pendentesSemEvidencia += 1;
      justificativaInterna =
        'Nenhuma evidência documental inequívoca encontrada nos arquivos analisados do SRVFILES.';
    }

    sugestoes.push({
      exigenciaId: ex.id,
      statusSugerido,
      statusReexameAlvo,
      confiancaPct,
      justificativaInterna: justificativaInterna.slice(0, 260),
      evidencias: evidencias.slice(0, 2),
    });
  }

  return {
    analisadoEm: new Date().toISOString(),
    documentosAnalisados: docsPrep.length,
    novosDocumentosDetectados: docsPrep.filter((d) => d.entrada > 1).length,
    maiorEntradaDetectada: params.maiorEntrada,
    sugestoes,
    resumoContagem: {
      cumpridasProvaveis,
      parciaisConferir,
      pendentesSemEvidencia,
    },
    modeloLlm: null,
    avisos: params.avisos ?? [],
  };
}
