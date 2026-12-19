import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth-helpers';
import { canUserAccessAprendaMais } from '@/lib/aprenda-mais/http';
import { getAllowedCatalogItemsForUser } from '@/lib/nav-permissions/service';
import {
  type GlobalSearchResultItem,
  parseGlobalSearchQuery,
} from '@/lib/navigation/global-search';
import { evaluateProtocoloPrazo } from '@/lib/fichas/protocolo-prazo';
import { prisma } from '@/lib/prisma';

export const dynamic = 'force-dynamic';

const MAX_PER_CATEGORY = 5;

export async function GET(req: NextRequest) {
  try {
    let authUser;
    try {
      authUser = await requireAuth();
    } catch {
      return NextResponse.json({ success: false, error: 'Não autenticado.' }, { status: 401 });
    }

    const rawQ = (req.nextUrl.searchParams.get('q') || '').trim().slice(0, 80);
    if (rawQ.length < 2) {
      return NextResponse.json({ success: true, results: [] });
    }

    const { tenantId, id: userId, role } = authUser;
    const roleStr = String(role);
    const { allowedItemIds } = await getAllowedCatalogItemsForUser(authUser);
    const allowedSet = new Set(allowedItemIds);
    const parsed = parseGlobalSearchQuery(rawQ);

    const searchProtocolos = async (): Promise<GlobalSearchResultItem[]> => {
      if (!allowedSet.has('rastreio') || parsed.digits.length < 3 || parsed.explicitIntent === 'matricula') {
        return [];
      }
      const digits = parsed.digits;
      const numericId = Number(digits);
      const canQueryInt = Number.isSafeInteger(numericId) && numericId > 0 && numericId <= 2_147_483_647;

      const [metaExact, biRows] = await Promise.all([
        canQueryInt
          ? prisma.fiorixMetasDados
              .findFirst({
                where: { tenantId, protocolo: numericId },
                select: {
                  protocolo: true,
                  status: true,
                  natureza: true,
                  atrasoDias: true,
                  dtEntregaReal: true,
                  d8Impressao: true,
                  d9Preparacao: true,
                  d9Conferencia: true,
                  d10Entrega: true,
                  dBalcaoRegistrado: true,
                  dBalcaoDevolvido: true,
                },
              })
              .catch(() => null)
          : Promise.resolve(null),
        prisma.fiorixBiData
          .findMany({
            where: { tenantId, protocolo: { startsWith: digits } },
            select: {
              protocolo: true,
              tipoSolicitacao: true,
              descAndamento: true,
              isRegistrado: true,
              isDevolucao: true,
            },
            distinct: ['protocolo'],
            take: MAX_PER_CATEGORY,
          })
          .catch(() => []),
      ]);

      const byProt = new Map<string, GlobalSearchResultItem>();
      if (metaExact) {
        const key = String(metaExact.protocolo);
        const matchedBi = biRows.find(
          (row) => String(row.protocolo || '').replace(/\D+/g, '') === key
        );
        const prazo = evaluateProtocoloPrazo({
          metas: metaExact,
          bi: matchedBi
            ? {
                isRegistrado: matchedBi.isRegistrado,
                isDevolucao: matchedBi.isDevolucao,
              }
            : null,
        });
        const parts = [
          prazo.isConcluido && matchedBi?.isRegistrado
            ? 'REGISTRADO'
            : metaExact.status || null,
          metaExact.natureza || null,
          prazo.emAtrasoAtivo ? `${prazo.atrasoAtivoDias}d atraso` : null,
        ].filter(Boolean);
        byProt.set(key, {
          id: `prot-${key}`,
          category: 'protocolo',
          title: `Protocolo ${key}`,
          subtitle: parts.length > 0 ? parts.join(' • ') : 'Abrir Ficha do Protocolo',
          href: `/protocolo/${encodeURIComponent(key)}`,
        });
      }

      for (const row of biRows) {
        const key = String(row.protocolo || '').replace(/\D+/g, '');
        if (!key || byProt.has(key)) continue;
        const parts = [row.tipoSolicitacao, row.descAndamento].filter(Boolean);
        byProt.set(key, {
          id: `prot-${key}`,
          category: 'protocolo',
          title: `Protocolo ${key}`,
          subtitle: parts.length > 0 ? parts.join(' • ') : 'Abrir Ficha do Protocolo',
          href: `/protocolo/${encodeURIComponent(key)}`,
        });
      }

      return Array.from(byProt.values()).slice(0, MAX_PER_CATEGORY);
    };

    const searchComunicados = async (): Promise<GlobalSearchResultItem[]> => {
      if (parsed.isPureDigits) return [];
      if (!allowedSet.has('comunicados') && !allowedSet.has('gestao_comunicados')) return [];

      const rows = await prisma.fiorixComunicado
        .findMany({
          where: {
            tenantId,
            status: 'PUBLICADO',
            OR: [
              { destinatarios: { has: 'TODOS' } },
              { destinatarios: { has: roleStr } },
              { destinatarios: { has: userId } },
            ],
            titulo: { contains: rawQ, mode: 'insensitive' as const },
          },
          select: { id: true, titulo: true, prioridade: true },
          orderBy: { dataPublicacao: 'desc' },
          take: MAX_PER_CATEGORY,
        })
        .catch(() => []);

      return rows.map((c) => ({
        id: `com-${c.id}`,
        category: 'comunicado' as const,
        title: c.titulo,
        subtitle: c.prioridade ? `Comunicado • Prioridade ${c.prioridade}` : 'Comunicado interno',
        href: `/pessoas/comunicados?tab=todos&id=${encodeURIComponent(c.id)}`,
      }));
    };

    const searchIts = async (): Promise<GlobalSearchResultItem[]> => {
      if (parsed.isPureDigits) return [];
      const canManageAll = allowedSet.has('gestao_its');
      const canViewOwn = allowedSet.has('minha_it');
      if (!canManageAll && !canViewOwn) return [];

      const pattern = `%${rawQ}%`;
      const rows = await prisma
        .$queryRawUnsafe<
          Array<{ id: string; codigo: string; titulo: string; departamento: string }>
        >(
          canManageAll
            ? `SELECT i.id::text AS id, i.codigo, i.titulo, i.departamento
               FROM public.fiorix_its i
               WHERE i.tenant_id = $1
                 AND i.deleted_at IS NULL
                 AND i.status IN ('vigente', 'ativa', 'publicada')
                 AND (i.titulo ILIKE $2 OR i.codigo ILIKE $2 OR i.departamento ILIKE $2)
               ORDER BY i.updated_at DESC NULLS LAST
               LIMIT 5`
            : `SELECT i.id::text AS id, i.codigo, i.titulo, i.departamento
               FROM public.fiorix_its i
               WHERE i.tenant_id = $1
                 AND i.deleted_at IS NULL
                 AND i.status IN ('vigente', 'ativa', 'publicada')
                 AND (i.titulo ILIKE $2 OR i.codigo ILIKE $2 OR i.departamento ILIKE $2)
                 AND (
                   i.responsavel_tecnico_id::text = $3
                   OR EXISTS (
                     SELECT 1 FROM public.fiorix_its_participants p
                     WHERE p.it_id = i.id
                       AND p.tenant_id = $1
                       AND p.usuario_id::text = $3
                       AND p.status = 'ativo'
                   )
                 )
               ORDER BY i.updated_at DESC NULLS LAST
               LIMIT 5`,
          ...(canManageAll ? [tenantId, pattern] : [tenantId, pattern, userId])
        )
        .catch(() => []);

      return rows.map((row) => ({
        id: `it-${row.id}`,
        category: 'it' as const,
        title: row.titulo,
        subtitle: [row.codigo, row.departamento].filter(Boolean).join(' • ') || 'Instrução de Trabalho',
        href: `/instrucoes-trabalho/${encodeURIComponent(row.id)}`,
      }));
    };

    const searchAprendaMais = async (): Promise<GlobalSearchResultItem[]> => {
      if (parsed.isPureDigits) return [];
      if (!allowedSet.has('aprenda_mais_hub')) return [];
      const allowed = await canUserAccessAprendaMais(authUser).catch(() => false);
      if (!allowed) return [];

      const rows = await prisma.aprendaMaisTema
        .findMany({
          where: {
            tenantId,
            status: 'PUBLICADO',
            OR: [
              { titulo: { contains: rawQ, mode: 'insensitive' as const } },
              { resumo: { contains: rawQ, mode: 'insensitive' as const } },
            ],
          },
          select: { id: true, slug: true, titulo: true, categoria: true },
          take: MAX_PER_CATEGORY,
        })
        .catch(() => []);

      return rows.map((t) => ({
        id: `am-${t.id}`,
        category: 'aprenda_mais' as const,
        title: t.titulo,
        subtitle: t.categoria ? `Aprenda Mais • ${t.categoria}` : 'Tema publicado no Aprenda Mais',
        href: `/aprenda-mais/${encodeURIComponent(t.slug)}`,
      }));
    };

    const searchColaboradores = async (): Promise<GlobalSearchResultItem[]> => {
      if (parsed.isPureDigits) return [];
      const canSearch =
        allowedSet.has('avaliacoes') ||
        allowedSet.has('configuracoes') ||
        allowedSet.has('mensagens');
      if (!canSearch) return [];

      const rows = await prisma.user
        .findMany({
          where: {
            tenantId,
            name: { contains: rawQ, mode: 'insensitive' as const },
          },
          select: { id: true, name: true, departamento: true, cargo: true },
          orderBy: { name: 'asc' },
          take: MAX_PER_CATEGORY,
        })
        .catch(() => []);

      return rows.map((u) => {
        const displayName = u.name || 'Colaborador';
        const href = allowedSet.has('avaliacoes')
          ? `/avaliacoes?colaborador=${encodeURIComponent(displayName)}`
          : allowedSet.has('configuracoes')
            ? '/sistema/pessoas/usuarios'
            : '/mensagens';
        const subtitle = [u.cargo, u.departamento].filter(Boolean).join(' • ') || 'Colaborador';
        return {
          id: `colab-${u.id}`,
          category: 'colaborador' as const,
          title: displayName,
          subtitle,
          href,
        };
      });
    };

    const [protocolos, comunicados, its, aprendaMais, colaboradores] = await Promise.all([
      searchProtocolos(),
      searchComunicados(),
      searchIts(),
      searchAprendaMais(),
      searchColaboradores(),
    ]);

    const results: GlobalSearchResultItem[] = [
      ...protocolos,
      ...comunicados,
      ...its,
      ...aprendaMais,
      ...colaboradores,
    ];

    return NextResponse.json({ success: true, results });
  } catch (error: unknown) {
    console.error('[GlobalSearch] Erro:', error);
    return NextResponse.json(
      { success: false, error: 'Erro ao executar busca global.' },
      { status: 500 }
    );
  }
}
