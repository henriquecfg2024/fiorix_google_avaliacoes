/**
 * Motor puro do Redator de Nota Devolutiva 7º RI (Fase 3 — integrado ao acervo W:\DEVOLUCAO).
 *
 * Browser + Server safe (não importa Prisma nem módulos `node:*`).
 * Garante isolamento absoluto do BLOCO EXTERNO (jamais inclui anotações internas).
 */

import type { QualificacaoDossieDTO } from './connector-bridge';
import {
  FATORES_EXIGENCIA_META,
  type ExigenciaNotaDTO,
  type FatorExigenciaNota,
} from './dossie-workspace';
import type { AcervoNotaDevolutivaHitDTO } from './fiorix-ia-corpus';

export type PrecedenteAcervoNota7RiDTO = AcervoNotaDevolutivaHitDTO;

export interface ResultadoRedacaoNota7RiDTO {
  textoNotaDevolutiva: string;
  exigenciasEstruturadas: ExigenciaNotaDTO[];
  precedentesUtilizados: PrecedenteAcervoNota7RiDTO[];
  normasVerificadas: Array<{
    id: string;
    identificacao: string;
    codigoDispositivo: string;
  }>;
  modoGeracao: 'IA_ACERVO_7RI' | 'DETERMINISTICO_ACERVO_7RI';
  modeloLlm: string;
  alertasVigencia: string[];
  duracaoMs: number;
  geradoEm: string;
}

const FATORES_VALIDOS = new Set<FatorExigenciaNota>([
  'DISPONIBILIDADE',
  'CONTINUIDADE',
  'ESPECIALIDADE',
  'QUALIFICACAO_REPRESENTACAO',
  'FISCAL_TRIBUTARIO',
  'FORMALIDADE',
]);

const INTERNAL_LEAK_PATTERNS: readonly RegExp[] = [
  /bloco\s+interno/i,
  /anota[cç][aã]o\s+interna/i,
  /trilha\s+interna/i,
  /\bworm\b/i,
  /\bgate\s+(?:nominal|humano|de\s+aprova[cç][aã]o)/i,
];

function formatDateBrSimple(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const s = String(raw).trim();
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[3]}/${iso[2]}/${iso[1]}`;
  if (/^\d{2}\/\d{2}\/\d{4}$/.test(s)) return s;
  return null;
}

function foldCompact(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Converte uma tese real anonimizada do acervo `W:\DEVOLUCAO` em item estruturado de Nota Devolutiva.
 */
export function converterPrecedenteAcervoParaExigencia(
  hit: PrecedenteAcervoNota7RiDTO,
): ExigenciaNotaDTO {
  const fatorRaw = String(hit.fator || '').toUpperCase() as FatorExigenciaNota;
  const fator: FatorExigenciaNota = FATORES_VALIDOS.has(fatorRaw)
    ? fatorRaw
    : 'FORMALIDADE';

  const refs: string[] = [
    ...(Array.isArray(hit.normasCitadas) ? hit.normasCitadas.slice(0, 4) : []),
    ...(Array.isArray(hit.precedentesCitados) ? hit.precedentesCitados.slice(0, 2) : []),
  ]
    .map((s) => String(s || '').trim())
    .filter(Boolean);

  const baseLegal =
    refs.length > 0
      ? refs.join('; ').slice(0, 320)
      : 'LRP (Lei nº 6.015/1973) e NSCGJ-SP Cap. XX (conferir vigência)';

  const conferirVigencia =
    Boolean(hit.conferirVigencia) || hit.statusVigenciaAcervo !== 'ATUAL_2025_2026';

  return {
    id: `acervo-${hit.id}`,
    fator,
    titulo: String(hit.tituloCurto || 'Exigência do acervo do 7º RI').trim().slice(0, 180),
    descricao: String(hit.textoExigenciaAnon || '').trim().slice(0, 1200),
    baseLegal,
    conferirVigencia,
    referenciaPaginaOuAto: `Acervo 7º RI (${hit.ultimoAno}, ${hit.frequenciaTotal}x)`,
    statusReexame: 'PENDENTE',
  };
}

/**
 * Gera até 4 consultas deduplicadas para buscar precedentes reais em `ia_nota_devolutiva_acervo`.
 */
export function montarConsultasAcervoParaProtocolo(params: {
  dossie: QualificacaoDossieDTO;
  exigencias: ExigenciaNotaDTO[];
}): Array<{ fator?: FatorExigenciaNota; consulta: string }> {
  const consultas: Array<{ fator?: FatorExigenciaNota; consulta: string }> = [];
  const seen = new Set<string>();
  const natureza = String(params.dossie.processo.naturezaDescricao || '').trim();

  const pushUnique = (consulta: string, fator?: FatorExigenciaNota) => {
    const clean = consulta.replace(/\s+/g, ' ').trim().slice(0, 220);
    if (clean.length < 4) return;
    const key = `${fator ?? 'ALL'}|${foldCompact(clean).slice(0, 80)}`;
    if (seen.has(key)) return;
    seen.add(key);
    consultas.push({ fator, consulta: clean });
  };

  if (params.exigencias.length > 0) {
    // Agrupa por fator preservando a ordem canônica dos 6 fatores
    const porFator = new Map<FatorExigenciaNota, ExigenciaNotaDTO[]>();
    for (const ex of params.exigencias) {
      if ((ex.statusReexame ?? 'PENDENTE') !== 'PENDENTE') continue;
      const list = porFator.get(ex.fator) ?? [];
      list.push(ex);
      porFator.set(ex.fator, list);
    }

    const fatoresOrdenados = Array.from(porFator.keys()).sort(
      (a, b) => FATORES_EXIGENCIA_META[a].order - FATORES_EXIGENCIA_META[b].order,
    );

    for (const fator of fatoresOrdenados) {
      const items = porFator.get(fator) ?? [];
      const snippet = items
        .slice(0, 2)
        .map((i) => `${i.titulo} ${i.descricao.slice(0, 80)}`)
        .join(' ');
      pushUnique(`${natureza} ${snippet}`, fator);
      if (consultas.length >= 4) break;
    }
  }

  // Fallback quando não há exigências pendentes estruturadas ainda
  if (consultas.length === 0) {
    if (natureza) {
      pushUnique(natureza);
    }
    const perguntasAlerta = (params.dossie.exameMaisRecente?.perguntas ?? [])
      .filter((p) => {
        const cor = String(p.cor || '').toLowerCase();
        return (
          cor === 'vermelho' ||
          cor === 'red' ||
          cor === 'amarelo' ||
          cor === 'yellow' ||
          cor === 'laranja' ||
          Boolean(p.gerarAverbacao)
        );
      })
      .slice(0, 2)
      .map((p) => String(p.perguntaTitulo || '').trim())
      .filter(Boolean);

    for (const perg of perguntasAlerta) {
      pushUnique(`${natureza} ${perg}`);
      if (consultas.length >= 4) break;
    }

    const pendencias = (params.dossie.pendencias ?? [])
      .slice(0, 2)
      .map((p) => String(p.descricao || '').trim())
      .filter(Boolean);
    for (const pend of pendencias) {
      pushUnique(`${natureza} ${pend}`);
      if (consultas.length >= 4) break;
    }
  }

  if (consultas.length === 0) {
    pushUnique('qualificação registral exigência escritura certidão');
  }

  return consultas.slice(0, 4);
}

/**
 * Gera alertas objetivos de vigência apenas para precedentes anteriores a 2025.
 */
export function extrairAlertasVigenciaPrecedentes(
  precedentes: PrecedenteAcervoNota7RiDTO[],
): string[] {
  const alerts: string[] = [];
  const seen = new Set<string>();
  for (const p of precedentes) {
    if (p.statusVigenciaAcervo === 'ATUAL_2025_2026') continue;
    const msg = `Precedente "${p.tituloCurto}" (último uso em ${p.ultimoAno}): conferir vigência normativa atual antes de expedir a nota.`;
    if (seen.has(msg)) continue;
    seen.add(msg);
    alerts.push(msg);
  }
  return alerts;
}

/**
 * Sanitiza saída da LLM para garantir que apenas o Bloco Externo formal chegue à Nota Devolutiva.
 */
export function sanitizarTextoNotaDevolutivaPosLlm(raw: string): string {
  const withoutFences = String(raw || '')
    .replace(/^```(?:markdown|md|text|txt)?\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();

  const lines = withoutFences.split(/\r?\n/);
  const filtered: string[] = [];
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i] ?? '';
    const trimmed = line.trim();

    if (
      i === 0 &&
      /^(segue|abaixo\s+est[aá]|aqui\s+est[aá])\b.*nota\s+devolutiva/i.test(trimmed)
    ) {
      continue;
    }
    if (INTERNAL_LEAK_PATTERNS.some((re) => re.test(trimmed))) {
      continue;
    }
    filtered.push(line);
  }

  return filtered
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Monta Nota Devolutiva determinística completa no padrão oficial do 7º RI-SP.
 */
export function montarNotaDevolutivaDeterministica7Ri(params: {
  numeroProtocolo: string;
  dataProtocolo?: string | null;
  matriculas: string[];
  naturezaTitulo?: string | null;
  dataLimiteValidade?: string | null;
  exigencias: ExigenciaNotaDTO[];
  precedentes: PrecedenteAcervoNota7RiDTO[];
  modoReexame?: boolean;
}): string {
  const filtradas = (params.exigencias ?? []).filter((ex) =>
    params.modoReexame ? (ex.statusReexame ?? 'PENDENTE') === 'PENDENTE' : true,
  );
  const ordenadas = [...filtradas].sort(
    (a, b) =>
      (FATORES_EXIGENCIA_META[a.fator]?.order ?? 99) -
      (FATORES_EXIGENCIA_META[b.fator]?.order ?? 99),
  );

  const matsLabel =
    params.matriculas.length > 0 ? params.matriculas.join(', ') : 'A conferir';
  const dataProtoBr = formatDateBrSimple(params.dataProtocolo);
  const validadeBr = formatDateBrSimple(params.dataLimiteValidade);

  const headerLines = [
    '7º OFICIAL DE REGISTRO DE IMÓVEIS DA CAPITAL — SÃO PAULO/SP',
    params.modoReexame
      ? 'NOTA DEVOLUTIVA DE REEXAME (2ª ENTRADA) — EXIGÊNCIAS PENDENTES'
      : 'NOTA DEVOLUTIVA — EXIGÊNCIAS REGISTRAIS',
    '',
    `Protocolo nº ${params.numeroProtocolo}${dataProtoBr ? ` (prenotado em ${dataProtoBr})` : ''}`,
    `Matrícula(s): ${matsLabel}`,
  ];
  if (params.naturezaTitulo?.trim()) {
    headerLines.push(`Natureza do Título: ${params.naturezaTitulo.trim()}`);
  }
  if (validadeBr) {
    headerLines.push(`Prazo da Prenotação: ${validadeBr}`);
  }

  const intro = params.modoReexame
    ? 'Após reexame do título reapresentado, nos termos da Lei nº 6.015/1973 e das Normas de Serviço da Corregedoria Geral da Justiça de São Paulo (Cap. XX), permanecem pendentes as exigências abaixo relacionadas:'
    : 'Submetido o título apresentado à qualificação registral, nos termos da Lei nº 6.015/1973 e das Normas de Serviço da Corregedoria Geral da Justiça de São Paulo (Cap. XX), solicitamos o cumprimento das seguintes exigências para viabilizar o ato pretendido:';

  const bodyLines: string[] = [];
  if (ordenadas.length === 0) {
    bodyLines.push(
      '1. Nenhuma exigência pendente foi estruturada para este protocolo. Revise o checklist e, se cabível, inclua as cláusulas ou precedentes do acervo antes de expedir a Nota Devolutiva.',
    );
  } else {
    ordenadas.forEach((ex, idx) => {
      const fatorLabel = FATORES_EXIGENCIA_META[ex.fator]?.label ?? ex.fator;
      const itemLines = [
        `${idx + 1}. [${fatorLabel}] ${ex.titulo.trim()}`,
      ];
      if (ex.descricao?.trim()) {
        itemLines.push(`   ${ex.descricao.trim()}`);
      }
      if (ex.baseLegal?.trim()) {
        const vigNota = ex.conferirVigencia ? ' [conferir vigência normativa atual]' : '';
        itemLines.push(`   Fundamentação: ${ex.baseLegal.trim()}${vigNota}`);
      }

      const precMesmoFator = params.precedentes.find((p) => p.fator === ex.fator);
      if (precMesmoFator && !ex.referenciaPaginaOuAto?.startsWith('Acervo 7º RI')) {
        const extraNormas = precMesmoFator.normasCitadas.slice(0, 2).join(', ');
        if (extraNormas) {
          itemLines.push(
            `   Referência complementar do padrão do 7º RI (${precMesmoFator.ultimoAno}): ${extraNormas}.`,
          );
        }
      }

      bodyLines.push(itemLines.join('\n'));
    });
  }

  const footer = [
    'As exigências acima deverão ser cumpridas integralmente no prazo legal de validade da prenotação (Lei nº 6.015/1973, art. 205), mediante reapresentação do título acompanhado da documentação pertinente.',
    'Não se conformando o interessado com qualquer das exigências formuladas, é-lhe facultado requerer a suscitação de dúvida ao Juízo competente da 1ª Vara de Registros Públicos da Capital (Lei nº 6.015/1973, art. 198).',
    '',
    'São Paulo/SP, ___ de ______________ de ______.',
    '7º Oficial de Registro de Imóveis da Capital',
  ].join('\n\n');

  return [
    headerLines.join('\n'),
    intro,
    bodyLines.join('\n\n'),
    footer,
  ].join('\n\n');
}
