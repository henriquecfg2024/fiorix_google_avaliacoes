import { prisma } from '@/lib/prisma';

export interface QualificacaoRadarNormaDTO {
  id: string;
  identificacao: string;
  titulo: string;
  ementa: string;
  orgao: string;
  esfera: string;
  status: string;
  fonteUrl: string;
  dataPublicacao: string | null;
  atualizadoEm: string;
}

/**
 * Carrega normas reais do Radar Normativo do FIORIX (`/aprenda-mais/radar`)
 * para exibição contextual na Mesa de Qualificação Registral.
 */
export async function listarNormasRadarQualificacao(): Promise<QualificacaoRadarNormaDTO[]> {
  try {
    const rows = await prisma.aprendaMaisNorma.findMany({
      take: 12,
      orderBy: [{ status: 'asc' }, { atualizadoEm: 'desc' }],
      select: {
        id: true,
        tipo: true,
        numero: true,
        ano: true,
        orgao: true,
        esfera: true,
        titulo: true,
        ementa: true,
        status: true,
        fonteUrl: true,
        dataPublicacao: true,
        atualizadoEm: true,
      },
    });
    return rows.map((r) => ({
      id: r.id,
      identificacao: `${r.tipo.replace(/_/g, ' ')} ${r.numero}/${r.ano}`,
      titulo: r.titulo,
      ementa: r.ementa,
      orgao: r.orgao,
      esfera: r.esfera,
      status: r.status,
      fonteUrl: r.fonteUrl,
      dataPublicacao: r.dataPublicacao ? r.dataPublicacao.toISOString().slice(0, 10) : null,
      atualizadoEm: r.atualizadoEm.toISOString(),
    }));
  } catch {
    return [];
  }
}
