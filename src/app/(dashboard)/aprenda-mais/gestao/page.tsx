import React from 'react';
import { notFound, redirect } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import { requireAuth, type AuthenticatedUser } from '@/lib/auth-helpers';
import {
  canPublishAprendaMais,
  canViewCienciaPanel,
} from '@/lib/aprenda-mais/access';
import {
  canUserAccessAprendaMais,
  canUserAccessAprendaMaisGestao,
} from '@/lib/aprenda-mais/http';
import { loadCienciaPanelForTenant } from '@/lib/aprenda-mais/ciencia';
import { listActiveDepartamentosForTenant } from '@/lib/aprenda-mais/departamentos';
import { isAprendaMaisEnabledForRole } from '@/lib/aprenda-mais/feature-flags';
import { listGlobalNormas } from '@/lib/aprenda-mais/normas';
import { AprendaMaisAccessDenied } from '@/components/aprenda-mais/AprendaMaisAccessDenied';
import { AprendaMaisGestaoClient } from '@/components/aprenda-mais/gestao/AprendaMaisGestaoClient';

export const dynamic = 'force-dynamic';

export default async function AprendaMaisGestaoPage() {
  let user: AuthenticatedUser;
  try {
    user = await requireAuth();
  } catch {
    redirect('/login');
  }

  if (!isAprendaMaisEnabledForRole(user.role)) {
    notFound();
  }

  const [hasHubAccess, hasGestaoAccess] = await Promise.all([
    canUserAccessAprendaMais(user),
    canUserAccessAprendaMaisGestao(user),
  ]);

  if (!hasGestaoAccess) {
    return (
      <AprendaMaisAccessDenied
        backHref={hasHubAccess ? '/aprenda-mais' : '/minha-conta'}
        backLabel={hasHubAccess ? 'Voltar ao Hub' : 'Ir para Minha Conta'}
        message="A curadoria e o painel de ciência são restritos a MASTER, ADMIN e SUBSTITUTO."
      />
    );
  }

  const canPublish = canPublishAprendaMais(user.role);
  const restrictDept = canPublish ? null : (user.departamento ?? null);

  const [rawTemas, departamentos, normas, cienciaPanel] = await Promise.all([
    prisma.aprendaMaisTema.findMany({
      where: { tenantId: user.tenantId },
      include: {
        curador: { select: { name: true } },
        revisadoPor: { select: { name: true } },
        publicadoPor: { select: { name: true } },
        modulos: { orderBy: { ordem: 'asc' } },
        normas: { select: { normaId: true } },
        agendaVinculos: {
          select: {
            id: true,
            temaVersao: true,
            departamentoNome: true,
            status: true,
            erro: true,
            agendaEventId: true,
          },
        },
      },
      orderBy: [{ atualizadoEm: 'desc' }],
    }),
    listActiveDepartamentosForTenant(user.tenantId),
    listGlobalNormas(),
    canViewCienciaPanel(user.role)
      ? loadCienciaPanelForTenant({
          tenantId: user.tenantId,
          restrictToDepartamentoName: restrictDept,
        })
      : Promise.resolve([]),
  ]);

  return (
    <AprendaMaisGestaoClient
      temas={rawTemas.map((t) => ({
        id: t.id,
        slug: t.slug,
        titulo: t.titulo,
        resumo: t.resumo,
        categoria: t.categoria,
        impacto: t.impacto,
        departamentoIds: t.departamentoIds,
        dataEfeito: t.dataEfeito ? t.dataEfeito.toISOString().slice(0, 10) : null,
        status: t.status,
        versao: t.versao,
        exigeCiencia: t.exigeCiencia,
        ferramentas: t.ferramentas,
        destaques: t.destaques,
        curadorNome: t.curador.name ?? 'Curador',
        revisadoPorNome: t.revisadoPor?.name ?? null,
        publicadoPorNome: t.publicadoPor?.name ?? null,
        revisaoValida: Boolean(
          t.revisadoPorId && t.revisaoHash && t.revisaoHash === t.hashConteudo
        ),
        modulos: t.modulos.map((m) => ({
          chave: m.chave,
          ordem: m.ordem,
          titulo: m.titulo,
          conteudoMd: m.conteudoMd,
        })),
        normaIds: t.normas.map((n) => n.normaId),
        agendaVinculos: t.agendaVinculos
          .filter((v) => v.temaVersao === t.versao)
          .map((v) => ({
            id: v.id,
            departamentoNome: v.departamentoNome,
            status: v.status,
            erro: v.erro,
            agendaEventId: v.agendaEventId,
          })),
      }))}
      departamentos={departamentos}
      normas={normas.map((n) => ({ id: n.id, titulo: n.titulo, status: n.status }))}
      cienciaPanel={cienciaPanel}
      canPublish={canPublish}
      isMaster={String(user.role).toUpperCase() === 'MASTER'}
    />
  );
}
