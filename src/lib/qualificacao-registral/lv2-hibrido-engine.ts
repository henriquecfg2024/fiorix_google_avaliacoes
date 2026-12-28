/**
 * Motor puro (Browser + Server safe) para Leitura Híbrida Inteligente do
 * Backup OCR LV2 (`fiorix-lv2-ocr-backup`) com Regra de Ouro de frescor contra
 * o `SRVSQL\WEBRI`, além de sanitização LGPD para o Assistente FIORIX e a
 * Ficha Unificada da Matrícula (`/matricula/[n]`).
 */

import type { QualificacaoMatriculaUpstreamDTO } from './connector-bridge';
import type { Lv2OcrBackupRecordV1 } from './lv2-ocr-backup-storage';
import { extrairTitularesResumoDeOcrMatriculaLv2 } from './pre-robo-extrator-engine';

export type FonteBackupLv2 = 'supabase_storage_v1' | 'supabase_postgres_v2';

export type StatusFrescorLv2Webri =
  | 'CONFERIDO_AO_VIVO'
  | 'NOVO_ATO_WEBRI'
  | 'SNAPSHOT_NOTURNO';

export interface MatriculaResumoBackupLv2DTO {
  numeroMatricula: number;
  fonte: FonteBackupLv2;
  qtdPaginas: number;
  atualizadoEm: string | null;
  ultimoAtoNumeroTipo: string | null;
  ultimoAtoSequencia: number | null;
  totalAtos: number;
  titulares: Array<{
    nome: string | null;
    documento: string | null;
    tipoDocumento: string | null;
    percentual: string | null;
  }>;
  indisponibilidadesAtivas: Array<{
    tipo: string | null;
    categoria: string | null;
    nomeTitular: string | null;
    descricao: string | null;
    atoReferencia: string | null;
  }>;
  indisponibilidadesBaixadasCount: number;
  filiacoes: Array<{
    tipo: string | null;
    origem: string | null;
    matriculaVinculoNumero: string | null;
    ehMatricula: boolean;
    descricao: string | null;
  }>;
  textoPreview: string;
  paginas: Array<{ pagina: number; texto: string }>;
  statusFrescorWebri: StatusFrescorLv2Webri;
  ultimoAtoSequenciaWebri: number | null;
  avisoFrescor: string | null;
}

const MAX_PAGINAS_DTO = 40;
const MAX_CHARS_POR_PAGINA = 4_000;
const MAX_CHARS_PREVIEW = 2_200;

function formatDataCurtaBr(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleString('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/**
 * Regra de Ouro de segurança registral:
 * - Se `ultimoAtoWebriSeq > ultimoAtoBackupSeq`, há ato mais recente lavrado no WebRI -> sinaliza `NOVO_ATO_WEBRI`.
 * - Se `ultimoAtoWebriSeq <= ultimoAtoBackupSeq`, o snapshot está íntegro frente ao WebRI -> `CONFERIDO_AO_VIVO`.
 * - Se não houver leitura ao vivo do WebRI -> `SNAPSHOT_NOTURNO` com aviso explícito.
 */
export function avaliarFrescorBackupLv2ContraWebri(params: {
  ultimoAtoBackupSeq: number | null;
  ultimoAtoWebriSeq: number | null;
  updatedAtBackup: string | null;
}): {
  status: StatusFrescorLv2Webri;
  podeUsarComoAtualizado: boolean;
  aviso: string | null;
} {
  const { ultimoAtoBackupSeq, ultimoAtoWebriSeq, updatedAtBackup } = params;
  const dataLabel = formatDataCurtaBr(updatedAtBackup);

  if (
    typeof ultimoAtoWebriSeq === 'number' &&
    Number.isFinite(ultimoAtoWebriSeq) &&
    typeof ultimoAtoBackupSeq === 'number' &&
    Number.isFinite(ultimoAtoBackupSeq)
  ) {
    if (ultimoAtoWebriSeq > ultimoAtoBackupSeq) {
      return {
        status: 'NOVO_ATO_WEBRI',
        podeUsarComoAtualizado: false,
        aviso: `Ato mais recente detectado no WebRI (seq. ${ultimoAtoWebriSeq}) acima do Backup OCR LV2 (seq. ${ultimoAtoBackupSeq}). Consulte a imagem .KEN atualizada.`,
      };
    }
    return {
      status: 'CONFERIDO_AO_VIVO',
      podeUsarComoAtualizado: true,
      aviso: null,
    };
  }

  return {
    status: 'SNAPSHOT_NOTURNO',
    podeUsarComoAtualizado: true,
    aviso: `Retrato do Backup OCR LV2${dataLabel ? ` (atualizado em ${dataLabel})` : ' (carga noturna)'}. Confirme eventual ato lavrado hoje no WebRI.`,
  };
}

/**
 * Constrói um resumo compacto e estruturado de uma matrícula a partir do registro
 * `Lv2OcrBackupRecordV1`, usando extração OCR como fallback quando titulares ou
 * indisponibilidades vierem vazios do Digital Twin.
 */
export function construirResumoMatriculaDeBackupLv2(
  record: Lv2OcrBackupRecordV1,
  fonte: FonteBackupLv2,
  opcoes?: { ultimoAtoSequenciaWebri?: number | null },
): MatriculaResumoBackupLv2DTO {
  const ocrParsed = extrairTitularesResumoDeOcrMatriculaLv2(
    record.textoCompleto || '',
    String(record.numeroMatricula),
  );

  const titulares =
    record.titulares.length > 0
      ? record.titulares.map((t) => ({
          nome: t.nome ?? null,
          documento: t.documento ?? null,
          tipoDocumento: t.tipoDocumento ?? null,
          percentual: t.percentual ?? null,
        }))
      : ocrParsed.titulares.map((t) => ({
          nome: t.nome ?? null,
          documento: t.documento ?? null,
          tipoDocumento: t.tipoDocumento ?? null,
          percentual: t.percentual ?? null,
        }));

  const indAtivasRecord = record.indisponibilidades.filter((i) => i.ativa);
  const indBaixadasRecord = record.indisponibilidades.filter((i) => !i.ativa);

  const indisponibilidadesAtivas =
    record.indisponibilidades.length > 0
      ? indAtivasRecord.map((i) => ({
          tipo: i.tipo ?? null,
          categoria: i.categoria ?? null,
          nomeTitular: i.nomeTitular ?? null,
          descricao: i.descricao ?? null,
          atoReferencia: i.atoReferencia ?? null,
        }))
      : ocrParsed.indisponibilidadesAtivas.map((i) => ({
          tipo: i.tipo ?? null,
          categoria: i.categoria ?? null,
          nomeTitular: i.nomeTitular ?? null,
          descricao: i.descricao ?? null,
          atoReferencia: i.atoReferencia ?? null,
        }));

  const indisponibilidadesBaixadasCount =
    record.indisponibilidades.length > 0
      ? indBaixadasRecord.length
      : ocrParsed.indisponibilidadesBaixadas.length;

  const ultimoAtoSequenciaWebri =
    typeof opcoes?.ultimoAtoSequenciaWebri === 'number' &&
    Number.isFinite(opcoes.ultimoAtoSequenciaWebri)
      ? opcoes.ultimoAtoSequenciaWebri
      : null;

  const frescor = avaliarFrescorBackupLv2ContraWebri({
    ultimoAtoBackupSeq: ocrParsed.ultimoAtoSequencia,
    ultimoAtoWebriSeq: ultimoAtoSequenciaWebri,
    updatedAtBackup: record.updatedAt ?? null,
  });

  const paginas = (record.paginas ?? []).slice(0, MAX_PAGINAS_DTO).map((p) => ({
    pagina: Number(p.pagina || 1),
    texto: String(p.texto || '').slice(0, MAX_CHARS_POR_PAGINA),
  }));

  const textoPreview = String(record.textoCompleto || paginas.map((p) => p.texto).join('\n\n'))
    .replace(/\r\n/g, '\n')
    .trim()
    .slice(0, MAX_CHARS_PREVIEW);

  return {
    numeroMatricula: record.numeroMatricula,
    fonte,
    qtdPaginas: Number(record.qtdPaginas || paginas.length || 0),
    atualizadoEm: record.updatedAt ?? null,
    ultimoAtoNumeroTipo: ocrParsed.ultimoAtoNumeroTipo,
    ultimoAtoSequencia: ocrParsed.ultimoAtoSequencia,
    totalAtos: ocrParsed.totalAtos,
    titulares,
    indisponibilidadesAtivas,
    indisponibilidadesBaixadasCount,
    filiacoes: (record.filiacoes ?? []).map((f) => ({
      tipo: f.tipo ?? null,
      origem: f.origem ?? null,
      matriculaVinculoNumero: f.matriculaVinculoNumero ?? null,
      ehMatricula: Boolean(f.ehMatricula),
      descricao: f.descricao ?? null,
    })),
    textoPreview,
    paginas,
    statusFrescorWebri: frescor.status,
    ultimoAtoSequenciaWebri,
    avisoFrescor: frescor.aviso,
  };
}

/**
 * Enriquece uma matrícula do dossiê de Qualificação Registral de forma híbrida e aditiva:
 * - Nunca sobrescreve dados já presentes na matrícula do SiplanIA;
 * - Aplica a Regra de Ouro: se o WebRI já possui ato mais recente que o Backup OCR LV2,
 *   NÃO sobrescreve `ultimoAtoSequencia` e devolve `avisoDesatualizado`.
 */
export function enriquecerMatriculaDossieComBackupLv2Hibrido(
  mat: QualificacaoMatriculaUpstreamDTO,
  record: Lv2OcrBackupRecordV1,
  fonte: FonteBackupLv2,
): { aplicado: boolean; avisoDesatualizado: string | null } {
  const resumo = construirResumoMatriculaDeBackupLv2(record, fonte, {
    ultimoAtoSequenciaWebri: mat.ultimoAtoSequenciaWebri ?? null,
  });

  if (resumo.statusFrescorWebri === 'NOVO_ATO_WEBRI') {
    return {
      aplicado: false,
      avisoDesatualizado: `Matrícula ${mat.numeroMatricula} possui ato mais recente no WebRI (seq. ${mat.ultimoAtoSequenciaWebri}) que o Backup OCR LV2 (seq. ${resumo.ultimoAtoSequencia}) — consulte a imagem .KEN atualizada.`,
    };
  }

  let aplicado = false;

  if (mat.titulares.length === 0 && resumo.titulares.length > 0) {
    mat.titulares = resumo.titulares.map((t) => ({
      nome: t.nome,
      documento: t.documento,
      tipoDocumento: t.tipoDocumento,
      percentual: t.percentual,
      dataAtualizacao: resumo.atualizadoEm,
    }));
    aplicado = true;
  }

  if (
    mat.indisponibilidadesAtivas.length === 0 &&
    mat.indisponibilidadesBaixadas.length === 0 &&
    (record.indisponibilidades.length > 0 || resumo.indisponibilidadesAtivas.length > 0)
  ) {
    const parsedOcr = extrairTitularesResumoDeOcrMatriculaLv2(
      record.textoCompleto || '',
      String(record.numeroMatricula),
    );
    const usarRecord = record.indisponibilidades.length > 0;
    const ativas = usarRecord
      ? record.indisponibilidades
          .filter((i) => i.ativa)
          .map((i) => ({
            tipo: i.tipo,
            categoria: i.categoria,
            nomeTitular: i.nomeTitular,
            descricao: i.descricao,
            atoReferencia: i.atoReferencia,
            textoAtoCompleto: null,
            ativa: true,
            dataAtualizacao: resumo.atualizadoEm,
          }))
      : parsedOcr.indisponibilidadesAtivas.map((i) => ({
          ...i,
          dataAtualizacao: resumo.atualizadoEm,
        }));
    const baixadas = usarRecord
      ? record.indisponibilidades
          .filter((i) => !i.ativa)
          .map((i) => ({
            tipo: i.tipo,
            categoria: i.categoria,
            nomeTitular: i.nomeTitular,
            descricao: i.descricao,
            atoReferencia: i.atoReferencia,
            textoAtoCompleto: null,
            ativa: false,
            dataAtualizacao: resumo.atualizadoEm,
          }))
      : parsedOcr.indisponibilidadesBaixadas.map((i) => ({
          ...i,
          dataAtualizacao: resumo.atualizadoEm,
        }));

    if (ativas.length > 0 || baixadas.length > 0) {
      mat.indisponibilidadesAtivas = ativas;
      mat.indisponibilidadesBaixadas = baixadas;
      aplicado = true;
    }
  }

  if (mat.filiacoes.length === 0 && resumo.filiacoes.length > 0) {
    mat.filiacoes = resumo.filiacoes.map((f) => ({
      tipo: f.tipo,
      origem: f.origem,
      matriculaVinculoNumero: f.matriculaVinculoNumero,
      ehMatricula: f.ehMatricula,
      descricao: f.descricao,
    }));
    aplicado = true;
  }

  if (mat.ultimoAtoSequencia === null && resumo.ultimoAtoSequencia !== null) {
    mat.ultimoAtoSequencia = resumo.ultimoAtoSequencia;
    aplicado = true;
  }
  if (!mat.ultimoAtoNumeroTipo && resumo.ultimoAtoNumeroTipo) {
    mat.ultimoAtoNumeroTipo = resumo.ultimoAtoNumeroTipo;
    aplicado = true;
  }
  if (mat.totalAtos === null && resumo.totalAtos > 0) {
    mat.totalAtos = resumo.totalAtos;
    aplicado = true;
  }

  return { aplicado, avisoDesatualizado: null };
}

/**
 * Mascara CPF e CNPJ para exibição segura no chat do Assistente FIORIX (LGPD).
 */
export function mascararDocumentoParaChatLgpd(doc: string | null | undefined): string | null {
  const raw = String(doc || '').trim();
  if (!raw) return null;
  const digits = raw.replace(/\D+/g, '');
  if (digits.length === 11) {
    return `***.${digits.slice(3, 6)}.${digits.slice(6, 9)}-**`;
  }
  if (digits.length === 14) {
    return `**.${digits.slice(2, 5)}.${digits.slice(5, 8)}/${digits.slice(8, 12)}-**`;
  }
  return raw.replace(/\b(\d{3})\.\d{3}\.(\d{3})-\d{2}\b/g, '***.$1.$2-**');
}

function mascararDocumentosEmTextoLivre(texto: string): string {
  return String(texto || '')
    .replace(/\b\d{3}\.(\d{3}\.\d{3})-\d{2}\b/g, '***.$1-**')
    .replace(/\b\d{2}\.(\d{3}\.\d{3}\/\d{4})-\d{2}\b/g, '**.$1-**');
}

/**
 * Gera bloco compacto closed-book (<= 1.400 chars) com documentos mascarados
 * para injeção segura no prompt do Gemini do Assistente FIORIX.
 */
export function formatarContextoMatriculaBackupLv2ParaPrompt(
  resumo: MatriculaResumoBackupLv2DTO,
): string {
  const titularesLinha =
    resumo.titulares.length > 0
      ? resumo.titulares
          .slice(0, 6)
          .map((t) => {
            const doc = mascararDocumentoParaChatLgpd(t.documento);
            const pct = t.percentual ? ` (${t.percentual})` : '';
            return `${t.nome || 'Titular sem nome'}${doc ? ` [doc ${doc}]` : ''}${pct}`;
          })
          .join('; ')
      : 'não estruturados no OCR';

  const onusLinha =
    resumo.indisponibilidadesAtivas.length > 0
      ? resumo.indisponibilidadesAtivas
          .slice(0, 5)
          .map((o) => {
            const ref = o.atoReferencia ? ` (${o.atoReferencia})` : '';
            const desc = o.descricao ? `: ${mascararDocumentosEmTextoLivre(o.descricao).slice(0, 120)}` : '';
            return `${o.tipo || o.categoria || 'Ônus'}${ref}${desc}`;
          })
          .join('; ')
      : 'nenhuma indisponibilidade ou ônus ativo identificado no OCR';

  const dataLabel = formatDataCurtaBr(resumo.atualizadoEm) || 'carga noturna';
  const trecho = mascararDocumentosEmTextoLivre(resumo.textoPreview.replace(/\s+/g, ' ').trim()).slice(0, 480);

  return [
    `MATRÍCULA Nº ${resumo.numeroMatricula} (Backup OCR LV2 · ${resumo.qtdPaginas} pág. · snapshot ${dataLabel})`,
    `- Último ato identificado no OCR: ${resumo.ultimoAtoNumeroTipo || (resumo.ultimoAtoSequencia !== null ? `seq. ${resumo.ultimoAtoSequencia}` : 'não identificado')} (${resumo.totalAtos} ato(s) detectado(s))`,
    `- Titulares: ${titularesLinha}`,
    `- Ônus/Indisponibilidades ativas (${resumo.indisponibilidadesAtivas.length} ativa(s), ${resumo.indisponibilidadesBaixadasCount} baixada(s)): ${onusLinha}`,
    `- Trecho inicial do OCR (mascarado LGPD): ${trecho || 'indisponível'}`,
  ]
    .join('\n')
    .slice(0, 1400);
}

/**
 * Resposta determinística, sem emojis e LGPD-safe para o Assistente FIORIX.
 */
export function formatarRespostaMatriculaBackupLv2ParaChat(
  resumo: MatriculaResumoBackupLv2DTO,
  linksMarkdown: string[],
): string {
  const dataLabel = formatDataCurtaBr(resumo.atualizadoEm);
  const ultimoAtoLabel =
    resumo.ultimoAtoNumeroTipo ||
    (resumo.ultimoAtoSequencia !== null ? `seq. ${resumo.ultimoAtoSequencia}` : 'a conferir no LV2');

  const lines: string[] = [
    `Resumo da **Matrícula ${resumo.numeroMatricula}** (Backup OCR LV2 · ${resumo.qtdPaginas} pág.${dataLabel ? ` · snapshot de ${dataLabel}` : ''}):`,
    '',
    `- **Último ato identificado:** ${ultimoAtoLabel}`,
  ];

  if (resumo.titulares.length > 0) {
    const lista = resumo.titulares
      .slice(0, 5)
      .map((t) => {
        const doc = mascararDocumentoParaChatLgpd(t.documento);
        const pct = t.percentual ? ` (${t.percentual})` : '';
        return `${t.nome || 'Sem nome'}${doc ? ` (${doc})` : ''}${pct}`;
      })
      .join('; ');
    lines.push(`- **Titulares:** ${lista}`);
  } else {
    lines.push('- **Titulares:** não identificados automaticamente no OCR.');
  }

  if (resumo.indisponibilidadesAtivas.length > 0) {
    const listaOnus = resumo.indisponibilidadesAtivas
      .slice(0, 3)
      .map((o) => `${o.tipo || o.categoria || 'Registro'}${o.atoReferencia ? ` (${o.atoReferencia})` : ''}`)
      .join('; ');
    lines.push(
      `- **Ônus / Indisponibilidades ativas:** ${resumo.indisponibilidadesAtivas.length} (${listaOnus}).`,
    );
  } else {
    lines.push(
      `- **Ônus / Indisponibilidades ativas:** nenhuma detectada no OCR${resumo.indisponibilidadesBaixadasCount > 0 ? ` (${resumo.indisponibilidadesBaixadasCount} baixada(s))` : ''}.`,
    );
  }

  lines.push(
    '',
    `Aviso: retrato do Backup OCR LV2 (carga noturna). Confirme eventual ato lavrado hoje na imagem oficial do Livro 2 ou no WebRI.`,
  );

  if (linksMarkdown.length > 0) {
    lines.push('', ...linksMarkdown);
  }

  return lines.join('\n');
}
