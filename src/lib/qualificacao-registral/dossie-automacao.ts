import type {
  ChecklistItemQualificacao,
  ExigenciaNotaDTO,
  FatorExigenciaNota,
  StatusCanonicoQualificacao,
} from './dossie-workspace';
import type { PreAnaliseChecklistSugestaoDTO } from './pre-analise-engine';

/**
 * Itens que SEMPRE exigem conferência visual humana direta no PDF original ou na imagem .KEN.
 * Jamais são promovidos automaticamente de PENDENTE para OK pela IA.
 */
export const CODIGOS_CONFERENCIA_VISUAL_OBRIGATORIA = new Set<string>([
  'titulo_integridade',
  'conferencia_ken_ocr',
]);

const FATOR_POR_CHECKLIST_CODIGO: Record<string, FatorExigenciaNota> = {
  titulo_integridade: 'FORMALIDADE',
  conferencia_ken_ocr: 'FORMALIDADE',
  cadeia_continuidade: 'CONTINUIDADE',
  especialidade_obj_subj: 'ESPECIALIDADE',
  estado_civil_representacao: 'QUALIFICACAO_REPRESENTACAO',
  onus_cnib_constrijud: 'DISPONIBILIDADE',
  fiscal_emolumentos: 'FISCAL_TRIBUTARIO',
};

const STATUS_FINALIZADOS_OU_DEVOLVIDOS = new Set<StatusCanonicoQualificacao>([
  'HOMOLOGADO_PARA_WEBRI',
  'CONCLUIDO_WEBRI',
  'DEVOLVIDO_NOTA',
]);

export function checklistEstaVirgem(
  checklist: readonly ChecklistItemQualificacao[],
): boolean {
  if (!Array.isArray(checklist) || checklist.length === 0) return false;
  return checklist.every(
    (item) => item.status === 'PENDENTE' && item.observacao.trim() === '',
  );
}

const OBS_GENERICAS_SUBSTITUIVEIS = new Set<string>([
  'aguardando conferência visual do escrevente.',
  'aguardando conferencia visual do escrevente.',
]);

/**
 * Mescla sugestões do motor de Pré-Qualificação no checklist do Dossiê com travas de segurança:
 * 1) Nunca sobrescreve item já alterado manualmente pelo escrevente (`status !== 'PENDENTE'`).
 * 2) Para itens visuais (`titulo_integridade` / `conferencia_ken_ocr`), trava em `PENDENTE` sempre
 *    que `sug.exigeConferenciaVisual === true`; só aplica `OK` quando o Motor v11 comprovar
 *    integridade objetiva (`exigeConferenciaVisual === false`).
 */
export function mesclarChecklistSugeridoSeguro(
  atual: readonly ChecklistItemQualificacao[],
  sugerido: readonly PreAnaliseChecklistSugestaoDTO[],
): {
  merged: ChecklistItemQualificacao[];
  atualizados: number;
  preservados: number;
  codigosSugeridosIa: string[];
} {
  const byCode = new Map(sugerido.map((s) => [s.codigo, s]));
  let atualizados = 0;
  let preservados = 0;
  const codigosSugeridosIa: string[] = [];

  const merged = atual.map((item) => {
    const sug = byCode.get(item.codigo);
    if (!sug) {
      preservados += 1;
      return item;
    }

    if (item.status !== 'PENDENTE') {
      preservados += 1;
      return item;
    }

    const exigeVisualObrigatoria = CODIGOS_CONFERENCIA_VISUAL_OBRIGATORIA.has(item.codigo);
    const statusSeguro =
      exigeVisualObrigatoria && sug.exigeConferenciaVisual && sug.statusSugerido === 'OK'
        ? 'PENDENTE'
        : sug.statusSugerido;

    const obsAtualTrim = item.observacao.trim();
    const obsAtualEhGenerica =
      obsAtualTrim.length === 0 ||
      OBS_GENERICAS_SUBSTITUIVEIS.has(obsAtualTrim.toLowerCase());
    const novaObs = obsAtualEhGenerica
      ? (sug.observacao || '').slice(0, 1000)
      : item.observacao;

    const mudou = statusSeguro !== item.status || novaObs !== item.observacao;
    if (mudou) {
      atualizados += 1;
      codigosSugeridosIa.push(item.codigo);
      return {
        ...item,
        status: statusSeguro,
        observacao: novaObs,
      };
    }

    preservados += 1;
    return item;
  });

  return { merged, atualizados, preservados, codigosSugeridosIa };
}

export function converterChecklistImpeditivoEmExigencia(
  item: ChecklistItemQualificacao,
): ExigenciaNotaDTO {
  const fator: FatorExigenciaNota =
    FATOR_POR_CHECKLIST_CODIGO[item.codigo] ?? 'FORMALIDADE';
  const descricaoLimpa = item.observacao.trim() || item.titulo;

  return {
    id: `chk-${item.codigo}-${Date.now()}`,
    fator,
    titulo: item.titulo,
    descricao: descricaoLimpa,
    baseLegal: item.baseLegal,
    conferirVigencia: /conferir vig[eê]ncia/i.test(item.baseLegal),
  };
}

export function avaliarProntidaoChecklistDossie(params: {
  statusAtual: StatusCanonicoQualificacao;
  checklist: readonly ChecklistItemQualificacao[];
  contraditorioConfirmado: boolean;
}): {
  total: number;
  okCount: number;
  pendentesCount: number;
  impeditivosCount: number;
  prontoParaAprovacao: boolean;
} {
  let okCount = 0;
  let pendentesCount = 0;
  let impeditivosCount = 0;

  for (const item of params.checklist) {
    if (item.status === 'OK' || item.status === 'N_A') okCount += 1;
    else if (item.status === 'IMPEDITIVO') impeditivosCount += 1;
    else pendentesCount += 1;
  }

  const total = params.checklist.length;
  const prontoParaAprovacao =
    total > 0 &&
    pendentesCount === 0 &&
    impeditivosCount === 0 &&
    params.contraditorioConfirmado &&
    !STATUS_FINALIZADOS_OU_DEVOLVIDOS.has(params.statusAtual);

  return {
    total,
    okCount,
    pendentesCount,
    impeditivosCount,
    prontoParaAprovacao,
  };
}

export function montarContextoAnotacaoAutomatico(params: {
  docNome?: string | null;
  matriculaNum?: string | null;
  kenPagina?: number | null;
}): { etapaSugerida: string; refSugerida: string } {
  const docNome = (params.docNome || '').trim();
  const matDigits = (params.matriculaNum || '').replace(/\D+/g, '');

  if (docNome) {
    return {
      etapaSugerida: docNome.slice(0, 100),
      refSugerida: matDigits ? `Mat. ${matDigits}` : '',
    };
  }

  if (matDigits) {
    const fichaNum =
      typeof params.kenPagina === 'number' && params.kenPagina >= 0
        ? `Ficha ${params.kenPagina + 1}`
        : '';
    return {
      etapaSugerida: `Mat. ${matDigits} (.KEN)`,
      refSugerida: fichaNum,
    };
  }

  return { etapaSugerida: '', refSugerida: '' };
}
