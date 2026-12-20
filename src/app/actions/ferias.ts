'use server';

import { prisma } from '@/lib/prisma';
import { requireRole, requireAuth } from '@/lib/auth-helpers';
import { revalidatePath } from 'next/cache';
import { recordAuditLog } from '@/lib/audit';
import {
  getEscalaAnual,
  getPublicacaoStatus,
  setPublicacaoStatus,
  salvarOuAtualizarEscala,
  removerEscala,
  obterCpfCompletoColaboradorGestor,
  excluirColaboradoresDaEscalaFiorix,
  cadastrarColaboradorManualFiorix,
  NovoColaboradorManualInput,
  DadosCadastraisGestor,
  EscalaItem,
  PublicacaoStatus,
} from '@/lib/ferias/ferias-repository';
import { limparCpfReal, mascararCpfLgpd, normalizarDataIso } from '@/lib/ferias/idade-calculator';
import { validarRegrasCLTFerias } from '@/lib/ferias/clt-validator';

export interface BatchDeleteFeriasParams {
  ano: number;
  colaboradorIds?: string[];
  colaboradoresNomes?: string[];
  deleteAllYear?: boolean;
  motivo?: string;
}

/**
 * Exclui férias em lote (ou limpa o ano completo) com registro na trilha de auditoria WORM.
 */
export async function batchDeleteFerias(params: BatchDeleteFeriasParams) {
  const user = await requireRole('ADMIN', 'RH', 'MASTER', 'GESTOR');
  const { ano, colaboradorIds = [], colaboradoresNomes = [], deleteAllYear = false, motivo } = params;

  const count = deleteAllYear ? (colaboradorIds.length || 60) : colaboradorIds.length;
  const descricao = deleteAllYear
    ? `Exclusão em lote de toda a escala anual de férias do ano ${ano} (${count} colaboradores)`
    : `Exclusão em lote de ${count} colaboradores da escala de férias ${ano}`;

  try {
    if (colaboradorIds.length > 0 && !deleteAllYear) {
      await prisma.fiorixFeriasPrevista.deleteMany({
        where: {
          tenantId: user.tenantId,
          usuarioId: { in: colaboradorIds },
        },
      });
      await prisma.$executeRawUnsafe(
        `DELETE FROM public.fiorix_ferias_escala WHERE tenant_id = $1 AND ano = $2 AND usuario_id = ANY($3)`,
        user.tenantId,
        ano,
        colaboradorIds
      );
    } else if (deleteAllYear) {
      await prisma.fiorixFeriasPrevista.deleteMany({
        where: {
          tenantId: user.tenantId,
        },
      });
      await prisma.$executeRawUnsafe(
        `DELETE FROM public.fiorix_ferias_escala WHERE tenant_id = $1 AND ano = $2`,
        user.tenantId,
        ano
      );
    }
  } catch (dbErr) {
    console.warn('Erro ao deletar em lote:', dbErr);
  }

  // Grava auditoria obrigatória WORM
  await recordAuditLog({
    modulo: 'FERIAS',
    acao: 'EXCLUSAO',
    registroDescricao: descricao,
    detalhes: {
      ano,
      deleteAllYear,
      quantidade: count,
      colaboradorIds,
      colaboradoresNomes: colaboradoresNomes.slice(0, 10),
      motivo: motivo || 'Exclusão em lote solicitada pelo RH no Painel de Governança',
      operador: user.name,
      operadorEmail: user.email,
      dataHora: new Date().toISOString(),
    },
  });

  revalidatePath('/sistema/pessoas');
  revalidatePath('/sistema/pessoas/ferias');
  revalidatePath('/pessoas');
  revalidatePath('/pessoas/ferias');

  return { success: true, count };
}

export interface DeleteSingleFeriasParams {
  ano: number;
  colaboradorId: string;
  colaboradorNome: string;
  setor?: string;
  motivo?: string;
}

/**
 * Exclusão individual de escala de férias com registro na trilha WORM.
 */
export async function deleteSingleFerias(params: DeleteSingleFeriasParams) {
  const user = await requireRole('ADMIN', 'RH', 'MASTER', 'GESTOR');
  const { ano, colaboradorId, colaboradorNome, setor, motivo } = params;

  try {
    await prisma.fiorixFeriasPrevista.deleteMany({
      where: {
        tenantId: user.tenantId,
        usuarioId: colaboradorId,
      },
    });
    await removerEscala(user.tenantId, colaboradorId, ano);
  } catch (err) {
    console.warn('Erro ao deletar previsão individual no banco:', err);
  }

  await recordAuditLog({
    modulo: 'FERIAS',
    acao: 'EXCLUSAO',
    registroId: colaboradorId,
    registroDescricao: `Exclusão de férias ${ano} - ${colaboradorNome} (${setor || 'Geral'})`,
    detalhes: {
      ano,
      colaboradorId,
      colaboradorNome,
      setor,
      motivo: motivo || 'Exclusão individual de escala de férias pelo RH',
      operador: user.name,
      operadorEmail: user.email,
      dataHora: new Date().toISOString(),
    },
  });

  revalidatePath('/sistema/pessoas');
  revalidatePath('/sistema/pessoas/ferias');
  revalidatePath('/pessoas');
  revalidatePath('/pessoas/ferias');

  return { success: true };
}

/**
 * Busca a escala anual de férias do ano solicitado.
 * - Gestores/RH veem todos os colaboradores.
 * - Colaboradores só veem suas próprias férias se a escala estiver PUBLICADA.
 */
export async function getEscalaAnualAction(params: { ano: number }): Promise<{
  publicacao: PublicacaoStatus;
  colaboradores: EscalaItem[];
}> {
  const user = await requireAuth();
  return getEscalaAnual(user.tenantId, params.ano, user.id, user.role);
}

export interface MinhasFeriasResponse {
  publicacao: PublicacaoStatus;
  ferias: EscalaItem | null;
}

/**
 * Consulta segura e isolada das férias do colaborador autenticado (Anti-IDOR / Zero Leakage).
 * - Identidade obtida estritamente da sessão.
 * - Se a escala estiver em RASCUNHO e o usuário for colaborador comum, retorna ferias: null.
 * - Sanitiza o histórico para remover dados internos de auditoria/operadores.
 */
export async function getMinhasFeriasAction(params: { ano: number }): Promise<MinhasFeriasResponse> {
  const user = await requireAuth();
  const ano = Number(params.ano);
  if (![2026, 2027, 2028].includes(ano)) {
    throw new Error('Ano inválido para consulta de férias');
  }

  const isManager = ['ADMIN', 'RH', 'MASTER', 'GESTOR'].includes(user.role);
  const publicacao = await getPublicacaoStatus(user.tenantId, ano);

  // Se colaborador comum e a escala ainda não foi publicada, não expõe rascunho
  if (!isManager && publicacao.status !== 'PUBLICADA') {
    return {
      publicacao,
      ferias: null,
    };
  }

  // Busca estritamente o registro do próprio usuário autenticado
  interface FeriasSelfRow {
    id: string;
    usuario_id: string;
    ano: number;
    nome: string;
    email?: string | null;
    setor?: string | null;
    cargo?: string | null;
    p1_inicio?: string | null;
    p1_fim?: string | null;
    p1_dias?: number | string | null;
    p2_inicio?: string | null;
    p2_fim?: string | null;
    p2_dias?: number | string | null;
    p3_inicio?: string | null;
    p3_fim?: string | null;
    p3_dias?: number | string | null;
    total_dias?: number | string | null;
    status?: string | null;
    observacao?: string | null;
    historico?: string | Array<{ data?: string; de?: string; para?: string; por?: string; motivo?: string }> | null;
  }
  const rows = await prisma.$queryRawUnsafe<FeriasSelfRow[]>(
    `SELECT id, usuario_id, ano, nome, email, setor, cargo,
            p1_inicio, p1_fim, p1_dias,
            p2_inicio, p2_fim, p2_dias,
            p3_inicio, p3_fim, p3_dias,
            total_dias, status, observacao, historico
     FROM public.fiorix_ferias_escala
     WHERE tenant_id = $1 AND ano = $2 AND usuario_id = $3
     LIMIT 1`,
    user.tenantId,
    ano,
    user.id
  );

  if (!rows || rows.length === 0) {
    return { publicacao, ferias: null };
  }

  const r = rows[0];
  let p1Inicio = r.p1_inicio;
  let p1Fim = r.p1_fim;
  let p1Dias = Number(r.p1_dias || 0);
  let totalDias = Number(r.total_dias || 0);
  let status = (r.status as 'programado' | 'conflito' | 'pendente') || 'programado';
  const historicoRaw = typeof r.historico === 'string' ? JSON.parse(r.historico) : r.historico || [];

  // Defesa em profundidade: se p1Inicio estiver vazio mas o histórico possuir agendamento cadastrado
  if ((!p1Inicio || p1Inicio === '') && Array.isArray(historicoRaw) && historicoRaw.length > 0) {
    const lastEv = historicoRaw[historicoRaw.length - 1];
    const match = lastEv?.para?.match(/(\d{4}-\d{2}-\d{2})\s+a\s+(\d{4}-\d{2}-\d{2})\s*\((\d+)d\)/);
    if (match) {
      p1Inicio = match[1];
      p1Fim = match[2];
      p1Dias = parseInt(match[3], 10);
      totalDias = p1Dias;
      if (status === 'pendente') status = 'programado';
    }
  }

  // Sanitização do histórico para visualização amigável do colaborador
  const historicoSanitizado = Array.isArray(historicoRaw)
    ? historicoRaw.map((h: { data?: string; de?: string; para?: string; por?: string; motivo?: string }, i: number) => ({
        id: `ev-${i}`,
        data: h.data || '',
        titulo: `Férias de ${ano} programadas`,
        por: 'Atualizado por RH',
        motivo: h.motivo || `Programação inicial para ${ano}`,
        para: h.para || '',
        de: h.de || '',
      })).reverse()
    : [];

  return {
    publicacao,
    ferias: {
      id: r.id,
      usuarioId: r.usuario_id,
      ano: r.ano,
      nome: r.nome,
      email: r.email ?? undefined,
      setor: r.setor || 'Geral',
      cargo: r.cargo ?? undefined,
      p1Inicio: p1Inicio ?? undefined,
      p1Fim: p1Fim ?? undefined,
      p1Dias,
      p2Inicio: r.p2_inicio ?? undefined,
      p2Fim: r.p2_fim ?? undefined,
      p2Dias: Number(r.p2_dias || 0),
      p3Inicio: r.p3_inicio ?? undefined,
      p3Fim: r.p3_fim ?? undefined,
      p3Dias: Number(r.p3_dias || 0),
      totalDias,
      status,
      observacao: r.observacao ?? undefined,
      historico: historicoSanitizado,
    },
  };
}

/**
 * Consulta apenas o status de publicação da escala do ano.
 */
export async function getPublicacaoStatusAction(params: { ano: number }): Promise<PublicacaoStatus> {
  const user = await requireAuth();
  return getPublicacaoStatus(user.tenantId, params.ano);
}

/**
 * Publica a escala anual de férias no Painel de RH.
 */
export async function publicarEscalaAnualAction(params: { ano: number }): Promise<{ success: boolean; status: PublicacaoStatus }> {
  const user = await requireRole('ADMIN', 'RH', 'MASTER');
  const { ano } = params;

  const anterior = await getPublicacaoStatus(user.tenantId, ano);
  const status = await setPublicacaoStatus(user.tenantId, ano, 'PUBLICADA', user.id);

  await recordAuditLog({
    modulo: 'FERIAS',
    acao: 'ALTERACAO',
    registroDescricao: `Publicação da Escala Anual de Férias ${ano} homologada pelo RH`,
    detalhes: {
      ano,
      statusAnterior: anterior.status,
      statusNovo: 'PUBLICADA',
      operador: user.name,
      operadorEmail: user.email,
      dataHora: new Date().toISOString(),
    },
  });

  revalidatePath('/sistema/pessoas');
  revalidatePath('/sistema/pessoas/ferias');
  revalidatePath('/pessoas');
  revalidatePath('/pessoas/ferias');

  return { success: true, status };
}

/**
 * Retira a escala anual do ar no Painel de RH (reverte para rascunho sem excluir dados).
 */
export async function retirarEscalaDoArAction(params: { ano: number; motivo?: string }): Promise<{ success: boolean; status: PublicacaoStatus }> {
  const user = await requireRole('ADMIN', 'RH', 'MASTER');
  const { ano, motivo } = params;

  const anterior = await getPublicacaoStatus(user.tenantId, ano);
  const status = await setPublicacaoStatus(user.tenantId, ano, 'RASCUNHO', user.id);

  await recordAuditLog({
    modulo: 'FERIAS',
    acao: 'ALTERACAO',
    registroDescricao: `Retirada do ar da Escala Anual de Férias ${ano} pelo RH (Retorno para Rascunho)`,
    detalhes: {
      ano,
      statusAnterior: anterior.status,
      statusNovo: 'RASCUNHO',
      motivo: motivo || 'Ajustes na programação de férias pelo RH',
      operador: user.name,
      operadorEmail: user.email,
      dataHora: new Date().toISOString(),
    },
  });

  revalidatePath('/sistema/pessoas');
  revalidatePath('/sistema/pessoas/ferias');
  revalidatePath('/pessoas');
  revalidatePath('/pessoas/ferias');

  return { success: true, status };
}

/**
 * Salva ou atualiza um lançamento individual de férias com validação CLT e auditoria WORM.
 */
export async function salvarLancamentoFeriasAction(params: {
  usuarioId: string;
  ano: number;
  nome: string;
  setor: string;
  cargo?: string;
  p1Inicio?: string;
  p1Fim?: string;
  p1Dias: number;
  p2Inicio?: string;
  p2Fim?: string;
  p2Dias?: number;
  p3Inicio?: string;
  p3Fim?: string;
  p3Dias?: number;
  status: 'programado' | 'conflito' | 'pendente';
  observacao?: string;
}): Promise<{ success: boolean; item?: EscalaItem; erro?: string }> {
  const user = await requireRole('ADMIN', 'RH', 'MASTER', 'GESTOR');

  // Validação CLT
  const periodos = [
    { inicio: params.p1Inicio || '', fim: params.p1Fim || '', dias: params.p1Dias },
    { inicio: params.p2Inicio || '', fim: params.p2Fim || '', dias: params.p2Dias || 0 },
    { inicio: params.p3Inicio || '', fim: params.p3Fim || '', dias: params.p3Dias || 0 },
  ].filter((p) => p.inicio && p.fim && p.dias > 0);

  if (periodos.length > 0) {
    const cltVal = validarRegrasCLTFerias(periodos);
    if (!cltVal.valido) {
      return { success: false, erro: cltVal.erros.join(' ') };
    }
  }

  const item = await salvarOuAtualizarEscala(user.tenantId, params, user.name || 'Gestor RH');

  await recordAuditLog({
    modulo: 'FERIAS',
    acao: 'ALTERACAO',
    registroId: params.usuarioId,
    registroDescricao: `Programação de férias ${params.ano} - ${params.nome} (${params.setor})`,
    detalhes: {
      ano: params.ano,
      colaborador: params.nome,
      setor: params.setor,
      p1Inicio: params.p1Inicio,
      p1Fim: params.p1Fim,
      p1Dias: params.p1Dias,
      totalDias: item.totalDias,
      status: params.status,
      operador: user.name,
      operadorEmail: user.email,
      dataHora: new Date().toISOString(),
    },
  });

  revalidatePath('/sistema/pessoas');
  revalidatePath('/sistema/pessoas/ferias');
  revalidatePath('/pessoas');
  revalidatePath('/pessoas/ferias');

  return { success: true, item };
}

/**
 * Remove um lançamento de férias com auditoria.
 */
export async function removerLancamentoFeriasAction(params: {
  usuarioId: string;
  nome: string;
  ano: number;
  motivo?: string;
}): Promise<{ success: boolean }> {
  const user = await requireRole('ADMIN', 'RH', 'MASTER', 'GESTOR');
  const { usuarioId, nome, ano, motivo } = params;

  await removerEscala(user.tenantId, usuarioId, ano);

  await recordAuditLog({
    modulo: 'FERIAS',
    acao: 'EXCLUSAO',
    registroId: usuarioId,
    registroDescricao: `Exclusão de programação de férias ${ano} - ${nome}`,
    detalhes: {
      ano,
      usuarioId,
      colaborador: nome,
      motivo: motivo || 'Exclusão solicitada pelo RH',
      operador: user.name,
      operadorEmail: user.email,
      dataHora: new Date().toISOString(),
    },
  });

  revalidatePath('/sistema/pessoas');
  revalidatePath('/sistema/pessoas/ferias');
  revalidatePath('/pessoas');
  revalidatePath('/pessoas/ferias');

  return { success: true };
}

/**
 * Lista os colaboradores reais disponíveis no tenant para preenchimento de modais.
 */
export async function getColaboradoresDisponiveisAction(): Promise<
  Array<{
    id: string;
    name: string;
    email: string;
    setor?: string | null;
    cargo?: string | null;
    dadosGestor?: DadosCadastraisGestor;
  }>
> {
  const user = await requireRole('ADMIN', 'RH', 'MASTER', 'GESTOR');
  const users = await prisma.user.findMany({
    where: { tenantId: user.tenantId },
    select: { id: true, name: true, email: true, departamento: true, cargo: true },
    orderBy: { name: 'asc' },
  });

  interface GestorColabExtRow {
    id: string;
    registro_gestor?: number | string | null;
    usuario_id?: string | null;
    nome?: string | null;
    apelido?: string | null;
    cpf?: string | null;
    data_nascimento?: string | Date | null;
    sexo?: string | null;
    estado_civil?: string | null;
    naturalidade?: string | null;
    uf?: string | null;
    nacionalidade?: string | null;
    data_admissao?: string | Date | null;
    cargo?: string | null;
    setor?: string | null;
    ativo?: boolean | null;
    origem_manual?: boolean | null;
    synced_at?: string | Date | null;
  }
  const gestorByUser = new Map<string, GestorColabExtRow>();
  const gestorByName = new Map<string, GestorColabExtRow>();
  let allGestorRows: GestorColabExtRow[] = [];
  const exclUsers = new Set<string>();
  const exclNames = new Set<string>();

  try {
    const exclRows = await prisma.$queryRawUnsafe<Array<{ usuario_id?: string | null; nome_normalizado?: string | null }>>(
      `SELECT usuario_id, nome_normalizado FROM public.fiorix_ferias_colaboradores_excluidos WHERE tenant_id = $1`,
      user.tenantId
    );
    if (Array.isArray(exclRows)) {
      for (const ex of exclRows) {
        if (ex.usuario_id) exclUsers.add(String(ex.usuario_id));
        if (ex.nome_normalizado) exclNames.add(String(ex.nome_normalizado));
      }
    }
  } catch {}

  try {
    const gestorRows = await prisma.$queryRawUnsafe<GestorColabExtRow[]>(
      `SELECT id, registro_gestor, usuario_id, nome, apelido, cpf, data_nascimento,
              sexo, estado_civil, naturalidade, uf, nacionalidade, data_admissao, cargo, setor, ativo, origem_manual, synced_at
       FROM public.fiorix_rh_colaboradores_gestor
       WHERE tenant_id = $1 AND ativo = TRUE AND COALESCE(excluido_fiorix, FALSE) = FALSE`,
      user.tenantId
    );
    if (Array.isArray(gestorRows)) {
      allGestorRows = gestorRows;
      for (const gr of gestorRows) {
        if (gr.usuario_id) gestorByUser.set(String(gr.usuario_id), gr);
        if (gr.nome) gestorByName.set(String(gr.nome).toLowerCase().trim(), gr);
      }
    }
  } catch {
    // Tabela opcional em ambientes de teste
  }

  const matchedGestorIds = new Set<string>();
  const normBasic = (s: string) =>
    (s || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

  const result = users
    .filter((u) => !exclUsers.has(u.id) && !exclNames.has(normBasic(u.name || '')))
    .map((u) => {
      const nome = u.name || 'Sem nome';
      const match = gestorByUser.get(u.id) || gestorByName.get(nome.toLowerCase().trim());
      if (match?.id) matchedGestorIds.add(String(match.id));
      const cpfLimpo = match ? limparCpfReal(match.cpf) : null;
      return {
        id: u.id,
        name: nome,
        email: u.email,
        setor: u.departamento || match?.setor || null,
        cargo: u.cargo || match?.cargo || null,
        dadosGestor: match
          ? {
              registro: match.registro_gestor != null ? Number(match.registro_gestor) : null,
              apelido: match.apelido || null,
              cpfMascarado: mascararCpfLgpd(cpfLimpo),
              temCpfCadastrado: Boolean(cpfLimpo),
              dataNascimento: normalizarDataIso(match.data_nascimento),
              sexo: match.sexo || null,
              estadoCivil: match.estado_civil || null,
              naturalidade: match.naturalidade || null,
              uf: match.uf || null,
              nacionalidade: match.nacionalidade || null,
              dataAdmissao: normalizarDataIso(match.data_admissao),
              ativo: match.ativo !== false,
              origemManual: Boolean(match.origem_manual),
              syncedAt: match.synced_at ? new Date(match.synced_at).toISOString() : null,
            }
          : undefined,
      };
    });

  // Inclui colaboradores ativos vindos do GESTOR ou cadastrados manualmente sem User correspondente
  for (const gr of allGestorRows) {
    if (gr.id && matchedGestorIds.has(String(gr.id))) continue;
    const syntheticId = String(gr.usuario_id || `gestor_${gr.registro_gestor || gr.id}`);
    if (exclUsers.has(syntheticId) || exclNames.has(normBasic(String(gr.nome || '')))) continue;
    if (result.some((r) => r.id === syntheticId)) continue;
    const cpfLimpo = limparCpfReal(gr.cpf);
    result.push({
      id: syntheticId,
      name: String(gr.nome),
      email: gr.registro_gestor ? `Reg. #${gr.registro_gestor}` : 'Cadastro RH',
      setor: gr.setor || 'Atendimento',
      cargo: gr.cargo || null,
      dadosGestor: {
        registro: gr.registro_gestor != null ? Number(gr.registro_gestor) : null,
        apelido: gr.apelido || null,
        cpfMascarado: mascararCpfLgpd(cpfLimpo),
        temCpfCadastrado: Boolean(cpfLimpo),
        dataNascimento: normalizarDataIso(gr.data_nascimento),
        sexo: gr.sexo || null,
        estadoCivil: gr.estado_civil || null,
        naturalidade: gr.naturalidade || null,
        uf: gr.uf || null,
        nacionalidade: gr.nacionalidade || null,
        dataAdmissao: normalizarDataIso(gr.data_admissao),
        ativo: gr.ativo !== false,
        origemManual: Boolean(gr.origem_manual),
        syncedAt: gr.synced_at ? new Date(gr.synced_at).toISOString() : null,
      },
    });
  }

  return result.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
}

/**
 * Revela individualmente o CPF completo de um colaborador na tela de Férias,
 * restrito estritamente a RH, ADMIN e MASTER, com registro em FiorixAcessoLog (LGPD / Prov. 213/2026).
 */
export async function revelarCpfColaboradorFeriasAction(params: {
  usuarioId?: string;
  registroGestor?: number | null;
  nome: string;
}): Promise<{ success: boolean; cpf?: string | null; erro?: string }> {
  const user = await requireRole('ADMIN', 'RH', 'MASTER');

  const cpfFormatado = await obterCpfCompletoColaboradorGestor(user.tenantId, {
    usuarioId: params.usuarioId,
    registroGestor: params.registroGestor,
    nome: params.nome,
  });

  if (!cpfFormatado) {
    return { success: false, erro: 'CPF ainda não sincronizado a partir do GESTOR.' };
  }

  try {
    await prisma.fiorixAcessoLog.create({
      data: {
        tenantId: user.tenantId,
        usuarioId: user.id,
        alvoUsuarioId: params.usuarioId && !params.usuarioId.startsWith('gestor_') ? params.usuarioId : null,
        tipo: 'ferias_cpf_reveal',
        recursoId: params.registroGestor ? String(params.registroGestor) : params.usuarioId || null,
        metadata: {
          modulo: 'FERIAS_RH',
          colaboradorNome: params.nome,
          registroGestor: params.registroGestor ?? null,
          operadorNome: user.name,
          operadorRole: user.role,
        },
      },
    });
  } catch (logErr) {
    console.warn('Aviso ao gravar FiorixAcessoLog de revelação de CPF:', logErr);
  }

  await recordAuditLog({
    modulo: 'FERIAS',
    acao: 'CONSULTA_LGPD',
    registroId: params.usuarioId || String(params.registroGestor || ''),
    registroDescricao: `Revelação auditada de CPF na Escala de Férias — ${params.nome}`,
    detalhes: {
      colaborador: params.nome,
      registroGestor: params.registroGestor ?? null,
      operador: user.name,
      operadorEmail: user.email,
      dataHora: new Date().toISOString(),
    },
  });

  return { success: true, cpf: cpfFormatado };
}


/**
 * Remove definitivamente 1 ou vários colaboradores desligados da tela de Férias do FIORIX,
 * impedindo que voltem nas próximas sincronizações do GESTOR, com registro na trilha WORM.
 */
export async function removerColaboradoresDaTelaFeriasAction(params: {
  itens: Array<{
    usuarioId?: string;
    nome: string;
    registroGestor?: number | null;
    setor?: string;
  }>;
  motivo?: string;
}): Promise<{ success: boolean; removidos: number; erro?: string }> {
  const user = await requireRole('ADMIN', 'RH', 'MASTER', 'GESTOR');
  if (!params.itens || params.itens.length === 0) {
    return { success: false, removidos: 0, erro: 'Nenhum colaborador selecionado.' };
  }

  const { removidos } = await excluirColaboradoresDaEscalaFiorix(
    user.tenantId,
    params.itens,
    user.name || 'Gestor RH',
    params.motivo
  );

  await recordAuditLog({
    modulo: 'FERIAS',
    acao: 'DESATIVACAO',
    registroDescricao:
      params.itens.length === 1
        ? `Remoção de colaborador desligado da Escala do FIORIX — ${params.itens[0].nome}`
        : `Remoção em lote de ${removidos} colaboradores desligados da Escala do FIORIX`,
    detalhes: {
      quantidade: removidos,
      colaboradores: params.itens.map((i) => ({
        nome: i.nome,
        registroGestor: i.registroGestor ?? null,
        setor: i.setor ?? null,
      })),
      motivo: params.motivo || 'Colaborador desligado / não trabalha mais na Serventia',
      operador: user.name,
      operadorEmail: user.email,
      dataHora: new Date().toISOString(),
    },
  });

  revalidatePath('/sistema/pessoas');
  revalidatePath('/sistema/pessoas/ferias');
  revalidatePath('/pessoas');
  revalidatePath('/pessoas/ferias');

  return { success: true, removidos };
}

/**
 * Cadastra manualmente um novo colaborador diretamente na tela de Férias do FIORIX.
 */
export async function criarColaboradorManualFeriasAction(
  params: NovoColaboradorManualInput
): Promise<{ success: boolean; item?: EscalaItem; erro?: string }> {
  const user = await requireRole('ADMIN', 'RH', 'MASTER', 'GESTOR');

  const nome = (params.nome || '').trim();
  if (nome.length < 3) {
    return { success: false, erro: 'Informe o nome completo do colaborador (mínimo 3 caracteres).' };
  }

  if (params.cpf && params.cpf.trim() !== '') {
    const cpfDigits = params.cpf.replace(/\D/g, '');
    if (cpfDigits.length !== 11 || !limparCpfReal(cpfDigits)) {
      return { success: false, erro: 'O CPF informado é inválido (deve conter 11 dígitos válidos).' };
    }
  }

  if (params.p1Inicio && params.p1Fim && (params.p1Dias || 0) > 0) {
    const cltVal = validarRegrasCLTFerias([
      { inicio: params.p1Inicio, fim: params.p1Fim, dias: Number(params.p1Dias) },
    ]);
    if (!cltVal.valido) {
      return { success: false, erro: cltVal.erros.join(' ') };
    }
  }

  const item = await cadastrarColaboradorManualFiorix(
    user.tenantId,
    params,
    user.name || 'Gestor RH'
  );

  await recordAuditLog({
    modulo: 'FERIAS',
    acao: 'INCLUSAO',
    registroId: item.usuarioId,
    registroDescricao: `Inclusão manual de colaborador na Escala de Férias — ${item.nome} (${item.setor})`,
    detalhes: {
      nome: item.nome,
      setor: item.setor,
      cargo: item.cargo ?? null,
      registroGestor: item.dadosGestor?.registro ?? null,
      ano: params.ano,
      operador: user.name,
      operadorEmail: user.email,
      dataHora: new Date().toISOString(),
    },
  });

  revalidatePath('/sistema/pessoas');
  revalidatePath('/sistema/pessoas/ferias');
  revalidatePath('/pessoas');
  revalidatePath('/pessoas/ferias');

  return { success: true, item };
}
