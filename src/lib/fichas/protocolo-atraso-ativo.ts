import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';

export interface ProtocoloAtrasoAtivoItem {
  protocolo: string;
  natureza: string | null;
  tipo: string | null;
  diasAtraso: number;
  situacaoPrazo: string | null;
}

export interface ProtocoloAtrasoAtivoSummary {
  total: number;
  items: ProtocoloAtrasoAtivoItem[];
}

export async function queryProtocolosEmAtrasoAtivo(
  tenantId: string,
  options?: { limit?: number }
): Promise<ProtocoloAtrasoAtivoSummary> {
  const limit = Math.min(50, Math.max(1, Math.trunc(options?.limit ?? 5)));

  try {
    const rows = await prisma.$queryRaw<
      Array<{
        protocolo: number;
        natureza: string | null;
        tipo: string | null;
        atraso_dias: number;
        status: string | null;
        total_ativos: number;
      }>
    >(
      Prisma.sql`
        WITH ativos AS (
          SELECT
            m.protocolo,
            m.natureza,
            m.tipo,
            m.atraso_dias,
            m.status
          FROM public.fiorix_metas_dados m
          WHERE m.tenant_id = ${tenantId}
            AND m.atraso_dias > 0
            AND UPPER(COALESCE(TRIM(m.status), '')) NOT IN (
              'FINALIZADO',
              'REGISTRADO',
              'DEVOLVIDO',
              'ENTREGUE',
              'CONCLUIDO',
              'CONCLUÍDO',
              'CANCELADO'
            )
            AND m.dt_entrega_real IS NULL
            AND m.d10_entrega IS NULL
            AND m.d_balcao_registrado IS NULL
            AND m.d_balcao_devolvido IS NULL
            AND m.d8_impressao IS NULL
            AND m.d9_preparacao IS NULL
            AND m.d9_conferencia IS NULL
            AND NOT EXISTS (
              SELECT 1
              FROM public.fiorix_bi_data b
              WHERE b.tenant_id = m.tenant_id
                AND b."Protocolo" = m.protocolo::text
                AND (
                  b."IsRegistrado" = true
                  OR b."IsDevolucao" = true
                  OR b."CodProcessamento" IN (5, 6)
                )
            )
            AND NOT EXISTS (
              SELECT 1
              FROM public.fiorix_tarefas_dados t
              WHERE t.tenant_id = m.tenant_id
                AND t.protocolo = m.protocolo
                AND (
                  t.dt_retirada IS NOT NULL
                  OR t.dt_devolucao IS NOT NULL
                  OR UPPER(COALESCE(t.tarefa, '')) LIKE '%SAÍDA%'
                  OR UPPER(COALESCE(t.tarefa, '')) LIKE '%SAIDA%'
                  OR UPPER(COALESCE(t.tarefa, '')) LIKE '%ENTREGA%'
                  OR UPPER(COALESCE(t.tarefa, '')) LIKE '%BALCÃO REGISTRADO%'
                  OR UPPER(COALESCE(t.tarefa, '')) LIKE '%BALCAO REGISTRADO%'
                  OR UPPER(COALESCE(t.tarefa, '')) LIKE '%BALCÃO DEVOLVIDO%'
                  OR UPPER(COALESCE(t.tarefa, '')) LIKE '%BALCAO DEVOLVIDO%'
                  OR (
                    UPPER(TRIM(COALESCE(t.tarefa, ''))) = 'REGISTRO'
                    AND (
                      UPPER(COALESCE(t.situacao_tarefa, '')) IN (
                        'FINALIZADA',
                        'CONCLUÍDA',
                        'CONCLUIDA'
                      )
                      OR t.data_finalizacao IS NOT NULL
                    )
                  )
                )
            )
            AND NOT EXISTS (
              SELECT 1
              FROM public.fiorix_produtividade_dados p
              WHERE p.tenant_id = m.tenant_id
                AND p.pedido = m.protocolo
                AND (
                  p.tipo_detalhado ILIKE 'Saída de Título%'
                  OR p.tipo_detalhado ILIKE 'Saida de Titulo%'
                  OR p.tipo_detalhado ILIKE '%Registrado%'
                )
                AND NOT EXISTS (
                  SELECT 1
                  FROM public.fiorix_produtividade_dados p2
                  WHERE p2.tenant_id = p.tenant_id
                    AND p2.pedido = p.pedido
                    AND p2.tipo_detalhado ILIKE '%Reentrada%'
                    AND (
                      p2.data > p.data
                      OR (
                        p2.data = p.data
                        AND COALESCE(p2.hora, '') > COALESCE(p.hora, '')
                      )
                    )
                )
            )
        )
        SELECT
          protocolo,
          natureza,
          tipo,
          atraso_dias,
          status,
          COUNT(*) OVER()::int AS total_ativos
        FROM ativos
        ORDER BY atraso_dias DESC, protocolo DESC
        LIMIT ${limit}
      `
    );

    if (rows.length === 0) {
      return { total: 0, items: [] };
    }

    return {
      total: Number(rows[0].total_ativos ?? rows.length),
      items: rows.map((row) => ({
        protocolo: String(row.protocolo),
        natureza: row.natureza ?? null,
        tipo: row.tipo ?? null,
        diasAtraso: Math.max(0, Number(row.atraso_dias ?? 0)),
        situacaoPrazo: row.status ?? null,
      })),
    };
  } catch {
    return { total: 0, items: [] };
  }
}
