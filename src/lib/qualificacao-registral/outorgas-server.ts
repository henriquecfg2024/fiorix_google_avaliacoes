import { prisma } from '@/lib/prisma';
import {
  getEmbeddingProviderConfigurado,
  obterEstatisticasFiorixIa,
} from '@/lib/qualificacao-registral/fiorix-ia-engine';
import {
  PAPEIS_BLOQUEADOS_OUTORGA,
  PAPEIS_GESTAO_OUTORGA,
  avaliarProntidaoProducao,
  criarMapaPapelRegistralVazio,
  normalizarPapelRegistral,
  podePapelRegistralAprovarWebri,
  type OutorgaUsuarioItemDTO,
  type OutorgasPayloadDTO,
} from '@/lib/qualificacao-registral/outorgas-engine';

function isTabelaAusente(err: unknown): boolean {
  const code = (err as { code?: string })?.code;
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return (
    code === 'P2021' ||
    code === 'P2022' ||
    msg.includes('42P01') ||
    msg.includes('does not exist')
  );
}

export async function carregarOutorgasEProntidao(
  tenantId: string,
): Promise<OutorgasPayloadDTO> {
  const avisos: string[] = [];

  const [usersDb, authRows, modelosNotaAtivos, normasRadarCount, iaStats, dossiesDb] =
    await Promise.all([
      prisma.user
        .findMany({
          where: { tenantId },
          select: {
            id: true,
            name: true,
            email: true,
            role: true,
            cargo: true,
            departamento: true,
          },
          orderBy: { name: 'asc' },
        })
        .catch(() => []),
      prisma.fiorixCvAutorizacao
        .findMany({
          where: { tenantId },
          select: {
            usuarioId: true,
            papelRegistral: true,
            ativo: true,
            observacoes: true,
            atribuidoPorNome: true,
            updatedAt: true,
          },
        })
        .catch((err: unknown) => {
          if (isTabelaAusente(err)) {
            avisos.push(
              'A tabela de autorizações registrais ainda não foi aplicada neste ambiente.',
            );
            return [];
          }
          throw err;
        }),
      prisma.fiorixQualificacaoModeloNota
        .count({ where: { tenantId, ativo: true } })
        .catch(() => 0),
      prisma.aprendaMaisNorma.count().catch(() => 0),
      obterEstatisticasFiorixIa().catch(() => ({
        pgvectorInstalado: false,
        totalNormas: 0,
        normasVigentes: 0,
        normasRevogadasOuSuspensas: 0,
        totalChunks: 0,
        chunksComEmbedding: 0,
        chunksAtivos: 0,
        chunksAtivosComEmbedding: 0,
        totalConsultasAuditadas: 0,
        embeddingProviderConfigurado: null,
        llmConfigurado: false,
      })),
      prisma.fiorixQualificacaoDossie
        .findMany({
          where: { tenantId },
          select: {
            statusCanonico: true,
            contraditorioAoVivoConfirmado: true,
          },
        })
        .catch(() => []),
    ]);

  const authMap = new Map(authRows.map((row) => [row.usuarioId, row]));
  const porPapel = criarMapaPapelRegistralVazio();
  let comOutorgaAtiva = 0;
  let aptosAprovarWebri = 0;

  const usuarios: OutorgaUsuarioItemDTO[] = usersDb.map((u) => {
    const auth = authMap.get(u.id);
    const ativoRegistral = Boolean(auth?.ativo);
    const papelRegistralAtual = ativoRegistral
      ? normalizarPapelRegistral(auth?.papelRegistral)
      : 'SEM_ATRIBUICAO_REGISTRAL';
    const podeAprovarWebri = podePapelRegistralAprovarWebri(
      papelRegistralAtual,
      ativoRegistral,
    );
    const papelSistema = String(u.role || 'USER').toUpperCase();
    const bloqueadoLgpd = PAPEIS_BLOQUEADOS_OUTORGA.has(papelSistema);

    porPapel[papelRegistralAtual] += 1;
    if (ativoRegistral && papelRegistralAtual !== 'SEM_ATRIBUICAO_REGISTRAL') {
      comOutorgaAtiva += 1;
    }
    if (podeAprovarWebri) {
      aptosAprovarWebri += 1;
    }

    return {
      id: u.id,
      nome: u.name || u.email,
      email: u.email,
      cargo: u.cargo ?? null,
      departamento: u.departamento ?? null,
      papelSistema,
      papelRegistralAtual,
      ativoRegistral,
      podeAprovarWebri,
      bloqueadoLgpd,
      observacoes: auth?.observacoes ?? null,
      atribuidoPorNome: auth?.atribuidoPorNome ?? null,
      atualizadoEm: auth?.updatedAt ? auth.updatedAt.toISOString() : null,
    };
  });

  // Ordenação: aprovadores ativos → demais ativos → liderança (MASTER/ADMIN/SUBSTITUTO) → alfabética
  usuarios.sort((a, b) => {
    if (a.podeAprovarWebri !== b.podeAprovarWebri) {
      return a.podeAprovarWebri ? -1 : 1;
    }
    if (a.ativoRegistral !== b.ativoRegistral) {
      return a.ativoRegistral ? -1 : 1;
    }
    const leadA = PAPEIS_GESTAO_OUTORGA.has(a.papelSistema);
    const leadB = PAPEIS_GESTAO_OUTORGA.has(b.papelSistema);
    if (leadA !== leadB) {
      return leadA ? -1 : 1;
    }
    return a.nome.localeCompare(b.nome, 'pt-BR');
  });

  const dossiesTotal = dossiesDb.length;
  const dossiesComContraditorioConfirmado = dossiesDb.filter(
    (d) => d.contraditorioAoVivoConfirmado,
  ).length;
  const dossiesFinalizados = dossiesDb.filter(
    (d) =>
      d.statusCanonico === 'HOMOLOGADO_PARA_WEBRI' ||
      d.statusCanonico === 'CONCLUIDO_WEBRI' ||
      d.statusCanonico === 'DEVOLVIDO_NOTA',
  ).length;

  const prontidao = avaliarProntidaoProducao({
    outorgasAprovadores: aptosAprovarWebri,
    modelosNotaAtivos,
    normasRadarCount,
    iaNormasCount: iaStats.totalNormas,
    iaChunksTotal: iaStats.chunksAtivos ?? iaStats.totalChunks,
    iaChunksComVetor: iaStats.chunksAtivosComEmbedding ?? iaStats.chunksComEmbedding,
    iaProvedorConfigurado: getEmbeddingProviderConfigurado(),
    dossiesTotal,
    dossiesComContraditorioConfirmado,
    dossiesFinalizados,
  });

  return {
    usuarios,
    resumo: {
      totalUsuarios: usuarios.length,
      comOutorgaAtiva,
      aptosAprovarWebri,
      porPapel,
    },
    prontidao,
    avisos,
  };
}
