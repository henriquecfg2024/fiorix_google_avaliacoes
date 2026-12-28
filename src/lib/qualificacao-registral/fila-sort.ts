import type { QualificacaoProcessoFilaDTO } from '@/lib/qualificacao-registral/connector-bridge';

export type FilaSortKey = 'protocolo' | 'status' | 'matricula' | 'natureza' | 'prazo';
export type SortDirection = 'asc' | 'desc';

export interface FilaSortState {
  key: FilaSortKey;
  dir: SortDirection;
}

export type RoboSortBucket = 'concluido' | 'em_andamento' | 'erro' | 'aguardando';

export const ROBO_SORT_ORDER: Record<RoboSortBucket, number> = {
  concluido: 0,
  em_andamento: 1,
  erro: 2,
  aguardando: 3,
};

export function classifyRoboStatusBucket(status: string | null | undefined): RoboSortBucket {
  const s = String(status || '').trim().toUpperCase();
  if (!s) return 'aguardando';
  if (s.includes('CONCLU') || s.includes('OK') || s.includes('FINALIZ')) return 'concluido';
  if (s.includes('ANDAMENT') || s.includes('PROCESS') || s.includes('FILA')) return 'em_andamento';
  if (s.includes('ERRO') || s.includes('FALHA')) return 'erro';
  return 'aguardando';
}

export function getDefaultSortDirection(key: FilaSortKey): SortDirection {
  return key === 'protocolo' ? 'desc' : 'asc';
}

type SortableFilaItem = Pick<
  QualificacaoProcessoFilaDTO,
  | 'id'
  | 'numeroProtocoloExterno'
  | 'protocoloLocal'
  | 'roboStatus'
  | 'roboAtualizadoEm'
  | 'matriculas'
  | 'naturezaDescricao'
  | 'dataLimiteValidade'
  | 'dataLimiteTemPendencia'
>;

const ptBrCollator = new Intl.Collator('pt-BR', { sensitivity: 'base', numeric: true });

function parseProtocoloNumero(item: SortableFilaItem): { num: number | null; text: string } {
  const raw = String(item.numeroProtocoloExterno || item.protocoloLocal || item.id || '').trim();
  const digits = raw.replace(/\D+/g, '');
  if (digits) {
    const n = Number.parseInt(digits, 10);
    if (Number.isFinite(n)) return { num: n, text: raw };
  }
  return { num: null, text: raw };
}

function parseFirstMatriculaNumero(item: SortableFilaItem): number | null {
  const first = item.matriculas?.[0];
  if (!first) return null;
  const digits = String(first).replace(/\D+/g, '');
  if (!digits) return null;
  const n = Number.parseInt(digits, 10);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function parseTimestamp(raw: string | null | undefined): number | null {
  if (!raw) return null;
  const ms = Date.parse(raw);
  return Number.isFinite(ms) ? ms : null;
}

/**
 * Ordena a fila de protocolos sem mutar o array de origem.
 * Valores vazios/nulos são sempre posicionados ao final, tanto em `asc` quanto em `desc`.
 */
export function sortFilaQualificacao<T extends SortableFilaItem>(
  items: readonly T[],
  state: FilaSortState,
): T[] {
  const factor = state.dir === 'asc' ? 1 : -1;

  return [...items].sort((a, b) => {
    let cmp = 0;

    if (state.key === 'protocolo') {
      const pa = parseProtocoloNumero(a);
      const pb = parseProtocoloNumero(b);
      if (pa.num !== null && pb.num !== null) {
        cmp = (pa.num - pb.num) * factor;
      } else {
        cmp = ptBrCollator.compare(pa.text, pb.text) * factor;
      }
    } else if (state.key === 'status') {
      const ra = ROBO_SORT_ORDER[classifyRoboStatusBucket(a.roboStatus)];
      const rb = ROBO_SORT_ORDER[classifyRoboStatusBucket(b.roboStatus)];
      cmp = (ra - rb) * factor;
      if (cmp === 0) {
        const ta = parseTimestamp(a.roboAtualizadoEm);
        const tb = parseTimestamp(b.roboAtualizadoEm);
        if (ta !== null && tb !== null) {
          cmp = tb - ta;
        } else if (ta !== null) {
          cmp = -1;
        } else if (tb !== null) {
          cmp = 1;
        }
      }
    } else if (state.key === 'matricula') {
      const ma = parseFirstMatriculaNumero(a);
      const mb = parseFirstMatriculaNumero(b);
      if (ma === null && mb === null) cmp = 0;
      else if (ma === null) return 1;
      else if (mb === null) return -1;
      else cmp = (ma - mb) * factor;
    } else if (state.key === 'natureza') {
      const na = (a.naturezaDescricao || '').trim();
      const nb = (b.naturezaDescricao || '').trim();
      if (!na && !nb) cmp = 0;
      else if (!na) return 1;
      else if (!nb) return -1;
      else cmp = ptBrCollator.compare(na, nb) * factor;
    } else if (state.key === 'prazo') {
      const da = parseTimestamp(a.dataLimiteValidade);
      const db = parseTimestamp(b.dataLimiteValidade);
      if (da === null && db === null) cmp = 0;
      else if (da === null) return 1;
      else if (db === null) return -1;
      else cmp = (da - db) * factor;
      if (cmp === 0 && a.dataLimiteTemPendencia !== b.dataLimiteTemPendencia) {
        cmp = a.dataLimiteTemPendencia ? -1 : 1;
      }
    }

    if (cmp !== 0) return cmp;
    return b.id - a.id;
  });
}

/**
 * Monta os parâmetros de consulta para `/api/qualificacao-registral/fila`.
 * Na busca direta por número/matrícula (`searchProtocolo`), omite `apenasAbertos=1`
 * para localizar o protocolo mesmo que esteja encerrado ou devolvido.
 */
export function buildFilaQueryParams(params: {
  limit: number;
  apenasAbertos: boolean;
  searchProtocolo?: string | null;
  cursorId?: number | null;
}): URLSearchParams {
  const qs = new URLSearchParams();
  qs.set('limit', String(params.limit));
  const term = (params.searchProtocolo ?? '').trim();
  if (term) {
    qs.set('searchProtocolo', term);
  } else if (params.apenasAbertos) {
    qs.set('apenasAbertos', '1');
  }
  if (typeof params.cursorId === 'number' && Number.isInteger(params.cursorId) && params.cursorId > 0) {
    qs.set('cursorId', String(params.cursorId));
  }
  return qs;
}

/**
 * Garante que a barra de filtros de Pré-Qualificação permaneça visível sempre que
 * houver um filtro ativo, evitando que protocolos fiquem ocultos por estado invisível.
 */
export function shouldShowPreQualFilterBar(
  totalAnalisados: number,
  filtroPreQual: string,
): boolean {
  return totalAnalisados > 0 || filtroPreQual !== 'todos';
}

/**
 * Estima o prazo legal da prenotação (LRP art. 205 = 30 dias corridos por padrão)
 * a partir de uma data base válida (data do protocolo ou abertura da tarefa).
 */
export function calcularPrazoEstimadoPrenotacao(
  dataBase: string | Date | null | undefined,
  dias = 30,
): string | null {
  if (!dataBase) return null;
  const d = dataBase instanceof Date ? new Date(dataBase.getTime()) : new Date(dataBase);
  if (Number.isNaN(d.getTime())) return null;
  const utcMs = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  const alvo = new Date(utcMs + dias * 86_400_000);
  return alvo.toISOString();
}

/**
 * Complementa `dataLimiteValidade` ausente no SiplanIA respeitando a hierarquia:
 * 1. `item.dataLimiteValidade` (oficial SiplanIA — `prazoEstimado: false`)
 * 2. `fontes.dossieDataLimite` (salva no dossiê FIORIX — `prazoEstimado: false`)
 * 3. `item.dataBaseProtocolo` + 30 dias (`prazoEstimado: true`)
 * 4. `fontes.tarefaDataAberturaMaisAntiga` + 30 dias (`prazoEstimado: true`)
 */
export function enriquecerPrazoFilaItem<
  T extends {
    dataLimiteValidade: string | null;
    dataBaseProtocolo: string | null;
    prazoEstimado?: boolean;
  },
>(
  item: T,
  fontes: {
    dossieDataLimite?: string | Date | null;
    tarefaDataAberturaMaisAntiga?: string | null;
  },
): T {
  if (item.dataLimiteValidade && !Number.isNaN(Date.parse(item.dataLimiteValidade))) {
    return { ...item, prazoEstimado: false };
  }

  if (fontes.dossieDataLimite) {
    const raw =
      fontes.dossieDataLimite instanceof Date
        ? fontes.dossieDataLimite.toISOString()
        : String(fontes.dossieDataLimite);
    if (!Number.isNaN(Date.parse(raw))) {
      return { ...item, dataLimiteValidade: raw, prazoEstimado: false };
    }
  }

  const estBase = calcularPrazoEstimadoPrenotacao(item.dataBaseProtocolo, 30);
  if (estBase) {
    return { ...item, dataLimiteValidade: estBase, prazoEstimado: true };
  }

  const estTarefa = calcularPrazoEstimadoPrenotacao(fontes.tarefaDataAberturaMaisAntiga, 30);
  if (estTarefa) {
    return { ...item, dataLimiteValidade: estTarefa, prazoEstimado: true };
  }

  return item;
}
