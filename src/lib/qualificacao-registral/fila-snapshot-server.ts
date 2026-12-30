import { prisma } from '@/lib/prisma';

export interface FilaConferenciaSnapshotItem {
  recepcaoProcessoId: number;
  protocolo: string;
}

export interface ContagemDisponiveisConferenciaResult {
  disponiveisConferenciaCount: number;
  origem: 'SNAPSHOT_FILA' | 'FALLBACK_FILA_IA';
  atualizadoEm: string | null;
}

const MAX_SNAPSHOT_ITEMS = 200;
const SNAPSHOT_MAX_AGE_MS = 48 * 60 * 60 * 1000;
const STATUS_FINALIZADOS = ['HOMOLOGADO_PARA_WEBRI', 'CONCLUIDO_WEBRI', 'DEVOLVIDO_NOTA'];

const TAREFA_FOLD_SQL = (expr: string) =>
  `translate(UPPER(COALESCE(${expr}, '')), 'ÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇ', 'AAAAAEEEEIIIIOOOOOUUUUC')`;

let snapshotTableReady = false;

function onlyDigits(raw: string | number | null | undefined): string {
  return String(raw ?? '').replace(/\D+/g, '');
}

export function normalizarItensSnapshotFilaConferencia(
  items: ReadonlyArray<{
    id: number;
    numeroProtocoloExterno?: string | null;
    protocoloLocal?: string | number | null;
  }>,
): FilaConferenciaSnapshotItem[] {
  const seenIds = new Set<number>();
  const seenProtos = new Set<string>();
  const out: FilaConferenciaSnapshotItem[] = [];

  for (const item of items) {
    const rawId = Number(item.id);
    const recepcaoProcessoId = Number.isInteger(rawId) && rawId > 0 ? rawId : 0;
    const protocolo = onlyDigits(item.numeroProtocoloExterno ?? item.protocoloLocal);

    if (recepcaoProcessoId > 0) {
      if (seenIds.has(recepcaoProcessoId)) continue;
      seenIds.add(recepcaoProcessoId);
      if (protocolo) seenProtos.add(protocolo);
      out.push({ recepcaoProcessoId, protocolo });
    } else if (protocolo) {
      if (seenProtos.has(protocolo)) continue;
      seenProtos.add(protocolo);
      out.push({ recepcaoProcessoId: 0, protocolo });
    }

    if (out.length >= MAX_SNAPSHOT_ITEMS) break;
  }

  return out;
}

export function reconciliarDisponiveisConferenciaSnapshot(params: {
  itens: ReadonlyArray<FilaConferenciaSnapshotItem>;
  dossiesFinalizadosRecepcaoIds: ReadonlySet<number>;
  dossiesFinalizadosProtocolos: ReadonlySet<string>;
  protocolosForaFilaWebri: ReadonlySet<string>;
}): number {
  let count = 0;
  for (const item of params.itens) {
    if (
      item.recepcaoProcessoId > 0 &&
      params.dossiesFinalizadosRecepcaoIds.has(item.recepcaoProcessoId)
    ) {
      continue;
    }
    const proto = onlyDigits(item.protocolo);
    if (proto && params.dossiesFinalizadosProtocolos.has(proto)) {
      continue;
    }
    if (proto && params.protocolosForaFilaWebri.has(proto)) {
      continue;
    }
    count += 1;
  }
  return count;
}

function hasRawSqlSupport(): boolean {
  const client = prisma as unknown as {
    $queryRawUnsafe?: unknown;
    $executeRawUnsafe?: unknown;
  };
  return (
    typeof client?.$queryRawUnsafe === 'function' &&
    typeof client?.$executeRawUnsafe === 'function'
  );
}

async function ensureTabelaSnapshotFilaConferencia(): Promise<void> {
  if (snapshotTableReady || !hasRawSqlSupport()) return;
  try {
    const existsRows = await prisma.$queryRawUnsafe<Array<{ existe: boolean }>>(
      `SELECT EXISTS (
         SELECT 1
         FROM pg_class c
         JOIN pg_namespace n ON n.oid = c.relnamespace
         WHERE n.nspname = 'fiorix_ia'
           AND c.relname = 'ia_qualificacao_fila_snapshot'
       ) AS existe`,
    );
    if (existsRows[0]?.existe) {
      snapshotTableReady = true;
      return;
    }
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS fiorix_ia.ia_qualificacao_fila_snapshot (
        tenant_id TEXT PRIMARY KEY,
        disponiveis_conferencia_count INTEGER NOT NULL DEFAULT 0,
        itens_json JSONB NOT NULL DEFAULT '[]'::jsonb,
        atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);
    snapshotTableReady = true;
  } catch {
    // Best-effort: se não houver permissão DDL, o fallback continua funcionando.
  }
}

function parseSnapshotItems(raw: unknown): FilaConferenciaSnapshotItem[] {
  let parsed: unknown = raw;
  if (typeof raw === 'string') {
    try {
      parsed = JSON.parse(raw);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(parsed)) return [];
  const out: FilaConferenciaSnapshotItem[] = [];
  for (const entry of parsed) {
    if (!entry || typeof entry !== 'object') continue;
    const obj = entry as Record<string, unknown>;
    const rawId = Number(obj.recepcaoProcessoId ?? obj.id ?? 0);
    const recepcaoProcessoId = Number.isInteger(rawId) && rawId > 0 ? rawId : 0;
    const protocolo = onlyDigits(
      typeof obj.protocolo === 'string' || typeof obj.protocolo === 'number'
        ? obj.protocolo
        : null,
    );
    if (recepcaoProcessoId > 0 || protocolo) {
      out.push({ recepcaoProcessoId, protocolo });
    }
    if (out.length >= MAX_SNAPSHOT_ITEMS) break;
  }
  return out;
}

export async function salvarSnapshotFilaAbertaConferencia(params: {
  tenantId: string;
  items: ReadonlyArray<{
    id: number;
    numeroProtocoloExterno?: string | null;
    protocoloLocal?: string | number | null;
  }>;
}): Promise<void> {
  if (!params.tenantId || !hasRawSqlSupport()) return;
  try {
    await ensureTabelaSnapshotFilaConferencia();
    const itens = normalizarItensSnapshotFilaConferencia(params.items);
    await prisma.$executeRawUnsafe(
      `INSERT INTO fiorix_ia.ia_qualificacao_fila_snapshot (
         tenant_id,
         disponiveis_conferencia_count,
         itens_json,
         atualizado_em
       )
       VALUES ($1, $2::int, $3::jsonb, NOW())
       ON CONFLICT (tenant_id) DO UPDATE SET
         disponiveis_conferencia_count = EXCLUDED.disponiveis_conferencia_count,
         itens_json = EXCLUDED.itens_json,
         atualizado_em = NOW()`,
      params.tenantId,
      itens.length,
      JSON.stringify(itens),
    );
  } catch {
    // Best-effort: nunca interrompe a resposta da fila nem do agente noturno.
  }
}

export async function contarProtocolosDisponiveisConferencia(
  tenantId: string,
): Promise<ContagemDisponiveisConferenciaResult> {
  if (!tenantId || !hasRawSqlSupport()) {
    return {
      disponiveisConferenciaCount: 0,
      origem: 'FALLBACK_FILA_IA',
      atualizadoEm: null,
    };
  }

  try {
    await ensureTabelaSnapshotFilaConferencia();
    const snapRows = await prisma.$queryRawUnsafe<
      Array<{
        disponiveis_conferencia_count: number;
        itens_json: unknown;
        atualizado_em: Date | string;
      }>
    >(
      `SELECT disponiveis_conferencia_count, itens_json, atualizado_em
       FROM fiorix_ia.ia_qualificacao_fila_snapshot
       WHERE tenant_id = $1
       LIMIT 1`,
      tenantId,
    );

    const snap = snapRows[0];
    if (snap) {
      const updatedDate =
        snap.atualizado_em instanceof Date
          ? snap.atualizado_em
          : new Date(String(snap.atualizado_em));
      const updatedMs = updatedDate.getTime();
      const isFresh =
        Number.isFinite(updatedMs) && Date.now() - updatedMs <= SNAPSHOT_MAX_AGE_MS;

      if (isFresh) {
        const atualizadoEm = updatedDate.toISOString();
        const itens = parseSnapshotItems(snap.itens_json);
        if (itens.length === 0 && Number(snap.disponiveis_conferencia_count || 0) === 0) {
          return {
            disponiveisConferenciaCount: 0,
            origem: 'SNAPSHOT_FILA',
            atualizadoEm,
          };
        }

        if (itens.length > 0) {
          const recepcaoIds = Array.from(
            new Set(itens.map((i) => i.recepcaoProcessoId).filter((n) => n > 0)),
          );
          const protoStrs = Array.from(
            new Set(itens.map((i) => onlyDigits(i.protocolo)).filter(Boolean)),
          );
          const protoInts = protoStrs
            .map((p) => Number.parseInt(p, 10))
            .filter((n) => Number.isInteger(n) && n > 0 && n <= 2_147_483_647);

          const [dossiesFinRows, webriSaidaRows] = await Promise.all([
            recepcaoIds.length > 0 || protoStrs.length > 0
              ? prisma
                  .$queryRawUnsafe<
                    Array<{
                      recepcao_processo_id: number | null;
                      numero_protocolo: string | null;
                    }>
                  >(
                    `SELECT recepcao_processo_id, numero_protocolo
                     FROM public.fiorix_qualificacao_dossies
                     WHERE tenant_id = $1
                       AND status_canonico = ANY($2::text[])
                       AND ultima_atividade_em > $3::timestamptz
                       AND (
                         (array_length($4::int[], 1) IS NOT NULL AND recepcao_processo_id = ANY($4::int[]))
                         OR (array_length($5::text[], 1) IS NOT NULL AND numero_protocolo = ANY($5::text[]))
                       )`,
                    tenantId,
                    STATUS_FINALIZADOS,
                    atualizadoEm,
                    recepcaoIds,
                    protoStrs,
                  )
                  .catch(() => [])
              : Promise.resolve([]),
            protoInts.length > 0
              ? prisma
                  .$queryRawUnsafe<Array<{ protocolo: number }>>(
                    `SELECT DISTINCT t.protocolo
                     FROM public.fiorix_tarefas_dados t
                     WHERE t.tenant_id = $1
                       AND t.protocolo = ANY($2::int[])
                       AND COALESCE(t.data_finalizacao, t.data_abertura) > $3::timestamptz
                       AND (
                         (
                           ${TAREFA_FOLD_SQL('t.tarefa')} ~ 'AGUARDAN?DO PAGAMENTO|BALCAO DEVOLVIDO|CUSTAS/DEVOLUCAO'
                           AND UPPER(COALESCE(t.situacao_tarefa, '')) <> 'FINALIZADA'
                         )
                         OR (
                           ${TAREFA_FOLD_SQL('t.tarefa')} ~ 'QUALIFICACAO'
                           AND UPPER(COALESCE(t.situacao_tarefa, '')) = 'FINALIZADA'
                         )
                       )`,
                    tenantId,
                    protoInts,
                    atualizadoEm,
                  )
                  .catch(() => [])
              : Promise.resolve([]),
          ]);

          const dossiesFinalizadosRecepcaoIds = new Set<number>();
          const dossiesFinalizadosProtocolos = new Set<string>();
          for (const row of dossiesFinRows) {
            const rid = Number(row.recepcao_processo_id || 0);
            if (rid > 0) dossiesFinalizadosRecepcaoIds.add(rid);
            const p = onlyDigits(row.numero_protocolo);
            if (p) dossiesFinalizadosProtocolos.add(p);
          }
          const protocolosForaFilaWebri = new Set<string>(
            webriSaidaRows.map((r) => onlyDigits(r.protocolo)).filter(Boolean),
          );

          return {
            disponiveisConferenciaCount: reconciliarDisponiveisConferenciaSnapshot({
              itens,
              dossiesFinalizadosRecepcaoIds,
              dossiesFinalizadosProtocolos,
              protocolosForaFilaWebri,
            }),
            origem: 'SNAPSHOT_FILA',
            atualizadoEm,
          };
        }
      }
    }
  } catch {
    // Segue para fallback resiliente em ia_pre_qualificacao_fila
  }

  try {
    const rows = await prisma.$queryRawUnsafe<Array<{ cnt: number }>>(
      `SELECT COUNT(*)::int AS cnt
       FROM fiorix_ia.ia_pre_qualificacao_fila pq
       LEFT JOIN public.fiorix_qualificacao_dossies d
         ON d.tenant_id = pq.tenant_id
        AND d.recepcao_processo_id = pq.recepcao_processo_id
       WHERE pq.tenant_id = $1
         AND COALESCE(d.status_canonico, '') NOT IN ('HOMOLOGADO_PARA_WEBRI', 'CONCLUIDO_WEBRI', 'DEVOLVIDO_NOTA')
         AND COALESCE(pq.resultado_json->'resumoWebri'->>'situacao', '') NOT IN (
           'REGISTRADO',
           'CANCELADO',
           'EXPIRADO',
           'RETIRADO_EM_EXIGENCIA',
           'PARALISADO_OU_JUDICIAL'
         )
         AND NOT EXISTS (
           SELECT 1
           FROM public.fiorix_tarefas_dados t
           WHERE t.tenant_id = pq.tenant_id
             AND t.protocolo::text = NULLIF(regexp_replace(COALESCE(pq.numero_protocolo, ''), '[^0-9]', '', 'g'), '')
             AND (
               (
                 ${TAREFA_FOLD_SQL('t.tarefa')} ~ 'AGUARDAN?DO PAGAMENTO|BALCAO DEVOLVIDO|CUSTAS/DEVOLUCAO'
                 AND UPPER(COALESCE(t.situacao_tarefa, '')) <> 'FINALIZADA'
               )
               OR (
                 ${TAREFA_FOLD_SQL('t.tarefa')} ~ 'QUALIFICACAO'
                 AND UPPER(COALESCE(t.situacao_tarefa, '')) = 'FINALIZADA'
               )
             )
         )`,
      tenantId,
    );
    return {
      disponiveisConferenciaCount: Math.max(0, Number(rows[0]?.cnt || 0)),
      origem: 'FALLBACK_FILA_IA',
      atualizadoEm: null,
    };
  } catch {
    return {
      disponiveisConferenciaCount: 0,
      origem: 'FALLBACK_FILA_IA',
      atualizadoEm: null,
    };
  }
}
