'use server';

import { prisma } from '@/lib/prisma';
import { requireRole } from '@/lib/auth-helpers';
import { obterColaboradoresAtivosUnificadosServentia } from '@/lib/holerites/holerites-governance-repository';

export interface AvisoEmitidoItem {
  id: string;
  colaborador: string;
  setor: string;
  periodoGozo: string;
  dataAviso: string;
  antecedenciaDias: number;
  arquivo: string;
  status: 'Entregue' | 'Visualizado' | 'Ciente';
}

export interface IndicadoresRH {
  totalColaboradores: number;
  holerites: {
    totalProcessados: number;
    colaboradoresAtendidos: number;
    hashesValidos: number;
  };
  ferias: {
    totalProgramadas: number;
    pendentesProgramacao: number;
    conflitosLotacao: number;
    totalAvisosEmitidos: number;
    avisos: AvisoEmitidoItem[];
  };
}

/**
 * Consulta estatísticas reais e consolidadas de RH no banco de dados para o tenant autenticado.
 * Usa a base ativa unificada GESTOR + FIORIX para manter 100% de paridade entre Painel Geral, Férias e Holerites.
 */
export async function getIndicadoresRH(): Promise<IndicadoresRH> {
  const user = await requireRole('ADMIN', 'RH', 'MASTER', 'GESTOR', 'SUBSTITUTO');
  const tenantId = user.tenantId;

  try {
    // Executa consultas independentes em paralelo para reduzir latência do Painel de RH
    const [
      colaboradoresUnificados,
      totalProcessados,
      distinctUsuariosHolerite,
      hashesValidos,
      totalProgramadas,
      avisosDB,
    ] = await Promise.all([
      obterColaboradoresAtivosUnificadosServentia(tenantId).catch(() => []),
      prisma.fiorixHolerite.count({
        where: { tenantId },
      }),
      prisma.fiorixHolerite.findMany({
        where: { tenantId },
        select: { usuarioId: true },
        distinct: ['usuarioId'],
      }),
      prisma.fiorixHolerite.count({
        where: {
          tenantId,
          arquivoHash: { not: '' },
        },
      }),
      prisma.fiorixFeriasPrevista.count({
        where: { tenantId },
      }),
      prisma.fiorixFeriasAviso.findMany({
        where: { tenantId },
        include: {
          usuario: {
            select: { name: true, email: true },
          },
        },
        orderBy: { dataInicio: 'desc' },
      }),
    ]);

    const totalColaboradores =
      colaboradoresUnificados.length > 0
        ? colaboradoresUnificados.length
        : await prisma.user.count({ where: { tenantId } });

    const colaboradoresAtendidos = distinctUsuariosHolerite.length;

    const avisos: AvisoEmitidoItem[] = avisosDB.map((a) => ({
      id: a.id,
      colaborador: a.usuario?.name || 'Colaborador',
      setor: 'Geral',
      periodoGozo: `${new Date(a.dataInicio).toLocaleDateString('pt-BR')} a ${new Date(a.dataFim).toLocaleDateString('pt-BR')}`,
      dataAviso: new Date(a.dataAviso).toLocaleDateString('pt-BR'),
      antecedenciaDias: a.antecedenciaDias,
      arquivo: a.storagePath ? a.storagePath.split('/').pop() || 'Aviso_Ferias.pdf' : 'Aviso_Ferias.pdf',
      status: a.status === 'CIENTE' ? 'Ciente' : a.status === 'VISUALIZADO' ? 'Visualizado' : 'Entregue',
    }));

    const pendentesProgramacao = totalProgramadas > 0
      ? Math.max(0, totalColaboradores - totalProgramadas)
      : 0;

    return {
      totalColaboradores,
      holerites: {
        totalProcessados,
        colaboradoresAtendidos,
        hashesValidos,
      },
      ferias: {
        totalProgramadas,
        pendentesProgramacao,
        conflitosLotacao: 0,
        totalAvisosEmitidos: avisos.length,
        avisos,
      },
    };
  } catch (err) {
    console.error('Erro ao buscar indicadores reais de RH:', err);
    return {
      totalColaboradores: 0,
      holerites: {
        totalProcessados: 0,
        colaboradoresAtendidos: 0,
        hashesValidos: 0,
      },
      ferias: {
        totalProgramadas: 0,
        pendentesProgramacao: 0,
        conflitosLotacao: 0,
        totalAvisosEmitidos: 0,
        avisos: [],
      },
    };
  }
}
