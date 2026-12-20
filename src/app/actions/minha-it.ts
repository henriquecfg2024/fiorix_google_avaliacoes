'use server';

import { prisma } from '@/lib/prisma';
import { requireAuth } from '@/lib/auth-helpers';
import { revalidatePath } from 'next/cache';
import { supabaseAdmin } from '@/lib/supabase';
import crypto from 'crypto';
import { recordAuditLog } from '@/lib/audit';
import { deveRegistrarCienciaAutomatica } from '@/lib/its/ciencia-automatica';

export interface MinhaItCustodiaItem {
  id: string;
  codigo: string;
  titulo: string;
  versao: string;
  departamento: string;
  status: string;
  /** Papel do usuário nesta IT (via fiorix_its_participants) */
  papelNaIt?: 'RESPONSAVEL_PRINCIPAL' | 'CORRESPONSAVEL' | 'LEITOR';
}

/** IT submetida pelo próprio colaborador (aguardando análise / em fluxo de aprovação) */
export interface ItEnviadaColaborador {
  id: string;
  codigo: string;
  titulo: string;
  departamento: string;
  versao: string;
  status: string; // rascunho | enviada_para_analise | correcao_solicitada | aprovada | publicada | rejeitada
  pdfUrl: string | null;
  pdfNome: string | null;
  dataEnvio: string;
  motivoCorrecao: string | null;
  responsavelAnalise: string | null;
  dataAnalise: string | null;
}

export interface EquipeCienciaItem {
  usuarioId: string;
  nome: string;
  cargo: string;
  ciente: boolean;
  cienteEm?: string | null;
  isCurrentUser: boolean;
}

export interface MinhaItDocumento {
  id: string;
  codigo: string;
  titulo: string;
  versao: string;
  departamento: string;
  status: string;
  objetivo: string;
  quandoUsar: string;
  passoAPasso: Array<{ ordem: number; titulo: string; desc?: string } | string>;
  checklist: string[];
  casosPraticos: string[];
  hashVersao: string;
  pdfPath?: string | null;
  pdfUrl?: string | null;
  updatedAt: string;
  responsavelNome: string;
  responsavelEmail: string;
  responsavelCargo: string;
  responsavelCienteEm: string | null;
  // Métricas de ciência da equipe
  adesaoPercentual: number;
  totalColaboradores: number;
  totalCientes: number;
  pendentesCount: number;
  equipeCiencias: EquipeCienciaItem[];
}

export interface MinhaItPageData {
  hasCustodia: boolean;
  /** true quando o usuário NÃO é o responsável técnico da IT (modo supervisão) */
  isSupervisao: boolean;
  /** Nome do responsável técnico real (quando em modo supervisão) */
  responsavelRealNome: string | null;
  currentUser: {
    id: string;
    name: string;
    email: string;
    role: string;
    cargo?: string;
    departamento?: string;
  };
  cartorioNome: string;
  cartorioUnidade: string;
  itsCustodia: MinhaItCustodiaItem[];
  /** ITs em que o usuário é CORRESPONSAVEL ou LEITOR (via fiorix_its_participants) */
  itsByParticipation: MinhaItCustodiaItem[];
  currentIt: MinhaItDocumento | null;
  /** IT submetida pelo colaborador (fora do fluxo de custódia tradicional) */
  colaboradorItEnviada: ItEnviadaColaborador | null;
  /** Lista de departamentos ativos disponíveis para cadastro de IT */
  departamentosDisponiveis: string[];
}

/**
 * Busca dados da IT ativa sob custódia do usuário logado (Responsável Técnico)
 */
export async function getMinhaItData(codigoParam?: string): Promise<MinhaItPageData> {
  const currentUser = await requireAuth();
  const userId = currentUser.id;
  const isMaster = currentUser.role === 'MASTER';
  const tenantId = currentUser.tenantId;

  // 1. Busca os dados do tenant
  let cartorioNome = '7º Cartório de Registro de Imóveis de São Paulo';
  let cartorioUnidade = 'Unidade Paulista';

  if (currentUser.tenantId) {
    const tenant = await prisma.tenant.findUnique({
      where: { id: currentUser.tenantId },
      select: { name: true, cidade: true, estado: true },
    });
    if (tenant?.name) cartorioNome = tenant.name;
    if (tenant?.cidade) cartorioUnidade = `${tenant.cidade}${tenant.estado ? ` - ${tenant.estado}` : ''}`;
  }

  // 1b. Busca lista de departamentos ativos
  let departamentosDisponiveis: string[] = [];
  try {
    const deptRows: Array<{ nome: string }> = await prisma.$queryRawUnsafe(`
      SELECT nome FROM public.fiorix_departamentos
      WHERE (tenant_id = $1 OR $1 IS NULL)
        AND ativo = true
      ORDER BY ordem ASC, nome ASC
    `, tenantId || null);
    departamentosDisponiveis = deptRows.map((d) => String(d.nome));
  } catch (err) {
    console.warn('Aviso ao buscar departamentos disponíveis:', err);
  }
  if (departamentosDisponiveis.length === 0) {
    departamentosDisponiveis = [
      'Indisponibilidade',
      'Ofício',
      'Atendimento',
      'Registro',
      'Financeiro',
      'RH',
      'Administração',
      'TI',
      'Intimação',
      'Impressão/Arquivo',
      'Retificação',
      'Real/Pessoal',
      'Limpeza',
      'Qualificação',
      'Substituto',
      'Preparação'
    ];
  }

  // 2. Busca as ITs para exibição
  // Inclui: ITs onde é responsável técnico OU onde é autor (IT submetida pelo próprio colaborador)
  // ADMIN/MASTER veem todas (supervisão administrativa).
  interface ItCustodiaRow {
    id: string;
    codigo: string;
    titulo: string;
    versao?: string | null;
    departamento?: string | null;
    status?: string | null;
    responsavel_tecnico_id?: string | null;
  }
  let itsCustodiaRows: ItCustodiaRow[];
  let isSupervisao = false;

  if (isMaster && !tenantId) {
    // Apenas Superadmin MASTER sem tenant: carregar TODAS as ITs em modo supervisão
    itsCustodiaRows = await prisma.$queryRawUnsafe(`
      SELECT id, codigo, titulo, versao, departamento, status, responsavel_tecnico_id
      FROM public.fiorix_its
      WHERE deleted_at IS NULL
      ORDER BY titulo ASC
    `);
  } else if (isMaster || currentUser.role === 'ADMIN') {
    // ADMIN do cartório ou MASTER no contexto do tenant: apenas ITs deste tenant
    itsCustodiaRows = await prisma.$queryRawUnsafe(`
      SELECT id, codigo, titulo, versao, departamento, status, responsavel_tecnico_id
      FROM public.fiorix_its
      WHERE tenant_id = $1 AND deleted_at IS NULL
      ORDER BY titulo ASC
    `, tenantId);
  } else {
    // Demais: ITs onde é responsável técnico OU onde é autor dentro do mesmo tenant
    itsCustodiaRows = await prisma.$queryRawUnsafe(`
      SELECT id, codigo, titulo, versao, departamento, status, responsavel_tecnico_id
      FROM public.fiorix_its
      WHERE tenant_id = $1
        AND deleted_at IS NULL
        AND (responsavel_tecnico_id = $2
          OR (autor_id = $2 AND (responsavel_tecnico_id IS NULL OR responsavel_tecnico_id = $2)))
      ORDER BY titulo ASC
    `, tenantId, userId);
  }

  const itsCustodia: MinhaItCustodiaItem[] = itsCustodiaRows.map((r) => ({
    id: String(r.id),
    codigo: String(r.codigo),
    titulo: String(r.titulo),
    versao: String(r.versao || '1.0'),
    departamento: String(r.departamento || 'Geral'),
    status: String(r.status || 'vigente'),
    papelNaIt: 'RESPONSAVEL_PRINCIPAL' as const,
  }));

  itsCustodia.sort((a, b) => a.titulo.localeCompare(b.titulo, 'pt-BR', { sensitivity: 'base' }));

  // 2b. ITs via fiorix_its_participants (CORRESPONSAVEL, LEITOR, RESPONSAVEL_PRINCIPAL não cobertos acima)
  const itsByParticipation: MinhaItCustodiaItem[] = [];
  try {
    const partRows: Array<{ id: string; codigo: string; titulo: string; versao?: string | null; departamento?: string | null; status?: string | null; papel?: string | null }> = await prisma.$queryRawUnsafe(
      `SELECT i.id::text, i.codigo, i.titulo, i.versao, i.departamento, i.status, p.papel
       FROM public.fiorix_its_participants p
       JOIN public.fiorix_its i ON i.id = p.it_id
       WHERE p.usuario_id = $1
         AND (p.tenant_id = $2 OR $2 IS NULL)
         AND (i.tenant_id = $2 OR $2 IS NULL)
         AND p.status = 'ativo'
         AND i.deleted_at IS NULL
       ORDER BY p.papel ASC, i.titulo ASC`,
      userId,
      tenantId || null
    );
    // Adicionar ao itsCustodia as de RESPONSAVEL_PRINCIPAL (que não aparecem na query acima por falta de responsavel_tecnico_id)
    // e ao itsByParticipation as de CORRESPONSAVEL/LEITOR
    const custodiaIds = new Set(itsCustodia.map(i => i.id));
    for (const r of partRows) {
      const item: MinhaItCustodiaItem = {
        id: String(r.id),
        codigo: String(r.codigo),
        titulo: String(r.titulo),
        versao: String(r.versao || '1.0'),
        departamento: String(r.departamento || 'Geral'),
        status: String(r.status || 'vigente'),
        papelNaIt: r.papel as 'RESPONSAVEL_PRINCIPAL' | 'CORRESPONSAVEL' | 'LEITOR',
      };
      if (r.papel === 'RESPONSAVEL_PRINCIPAL' && !custodiaIds.has(item.id)) {
        itsCustodia.push(item);
        custodiaIds.add(item.id);
      } else if (r.papel !== 'RESPONSAVEL_PRINCIPAL' && !custodiaIds.has(item.id)) {
        itsByParticipation.push(item);
      }
    }
    itsByParticipation.sort((a, b) => a.titulo.localeCompare(b.titulo, 'pt-BR', { sensitivity: 'base' }));
  } catch (err) {
    console.warn('Aviso ao buscar itsByParticipation:', err);
  }

  // 2c. IT submetida pelo próprio autor (colaborador) sem custódia formal
  let colaboradorItEnviada: ItEnviadaColaborador | null = null;
  try {
    const autorRows: Array<{ id: string; codigo?: string | null; titulo: string; departamento?: string | null; versao?: string | null; status?: string | null; pdfUrl?: string | null; pdfPath?: string | null; dataEnvio?: Date | string | null }> = await prisma.$queryRawUnsafe(
      `SELECT id::text, codigo, titulo, departamento, versao, status,
         pdf_original_url as "pdfUrl",
         pdf_path as "pdfPath",
         created_at as "dataEnvio"
       FROM public.fiorix_its
       WHERE autor_id = $1
         AND (tenant_id = $2 OR $2 IS NULL)
         AND (responsavel_tecnico_id IS NULL OR responsavel_tecnico_id = $1)
         AND deleted_at IS NULL
       ORDER BY created_at DESC
       LIMIT 1`,
      userId,
      tenantId || null
    );
    if (autorRows.length > 0) {
      const r = autorRows[0];
      colaboradorItEnviada = {
        id: String(r.id),
        codigo: String(r.codigo || ''),
        titulo: String(r.titulo),
        departamento: String(r.departamento || 'Geral'),
        versao: String(r.versao || '1.0'),
        status: String(r.status || 'rascunho'),
        pdfUrl: r.pdfUrl || null,
        pdfNome: r.pdfPath ? String(r.pdfPath).split('/').pop() || null : null,
        dataEnvio: r.dataEnvio
          ? new Date(r.dataEnvio).toLocaleDateString('pt-BR')
          : new Date().toLocaleDateString('pt-BR'),
        motivoCorrecao: null,
        responsavelAnalise: null,
        dataAnalise: null,
      };
    }
  } catch {
    // colunas extras podem não existir ainda — silencioso
  }

  // Se não tem custódia nem permissão em nenhuma IT
  const todasItsAcessiveis = [...itsCustodia, ...itsByParticipation];

  if (todasItsAcessiveis.length === 0) {
    // Busca departamento para pré-preencher formulario do colaborador
    let userDepartamento = currentUser.departamento || '';
    if (!userDepartamento) {
      try {
        const dRows: Array<{ departamento?: string | null }> = await prisma.$queryRawUnsafe(
          `SELECT departamento FROM public."User" WHERE id = $1 LIMIT 1`,
          userId
        );
        userDepartamento = dRows[0]?.departamento || 'Geral';
      } catch { userDepartamento = 'Geral'; }
    }

    return {
      hasCustodia: false,
      isSupervisao: false,
      responsavelRealNome: null,
      currentUser: {
        id: currentUser.id,
        name: currentUser.name || 'Usuário',
        email: currentUser.email || '',
        role: currentUser.role,
        departamento: userDepartamento,
      },
      cartorioNome,
      cartorioUnidade,
      itsCustodia: [],
      itsByParticipation: [],
      currentIt: null,
      colaboradorItEnviada,
      departamentosDisponiveis,
    };
  }

  // 3. Determina a IT selecionada (por parâmetro de código ou a primeira disponível)
  let selectedItRef = itsCustodia[0] || itsByParticipation[0];
  if (codigoParam) {
    const match = todasItsAcessiveis.find((i) => i.codigo.toUpperCase() === codigoParam.toUpperCase());
    if (match) selectedItRef = match;
  }

  // 4. Busca os detalhes completos da IT selecionada
  interface ItFullRow {
    id: string;
    codigo: string;
    titulo: string;
    versao?: string | null;
    departamento?: string | null;
    status?: string | null;
    objetivo?: string | null;
    quando_usar?: string | null;
    passo_a_passo?: unknown;
    checklist?: unknown;
    erros_comuns?: unknown;
    hash_versao?: string | null;
    pdf_path?: string | null;
    pdf_original_url?: string | null;
    updated_at?: Date | string | null;
    resp_id?: string | null;
    resp_nome?: string | null;
    resp_email?: string | null;
    resp_cargo?: string | null;
  }
  const itFullRows: ItFullRow[] = await prisma.$queryRawUnsafe(`
    SELECT 
      f.id, f.codigo, f.titulo, f.versao, f.departamento, f.status,
      f.objetivo, f.quando_usar, f.passo_a_passo, f.checklist, f.erros_comuns,
      f.hash_versao, f.pdf_path, f.pdf_original_url, f.updated_at,
      u.id as resp_id, u.name as resp_nome, u.email as resp_email, u.cargo as resp_cargo
    FROM public.fiorix_its f
    LEFT JOIN public."User" u ON u.id = f.responsavel_tecnico_id
    WHERE f.id = $1::uuid AND (f.tenant_id = $2 OR $2 IS NULL) AND f.deleted_at IS NULL
    LIMIT 1
  `, selectedItRef.id, tenantId || null);

  const itRow = itFullRows[0];
  const itId = String(itRow.id);
  const versao = String(itRow.versao || '1.0');
  const depto = String(itRow.departamento || 'Atendimento');

  // Determina supervisão: apenas ADMIN/MASTER podem estar em modo supervisão
  if (isMaster || currentUser.role === 'ADMIN') {
    isSupervisao = itRow.resp_id !== userId;
  }

  // 5. Ciência automática SOMENTE para o próprio responsável principal (nunca em modo supervisão
  //    nem para leitores/corresponsáveis, que devem registrar ciência explicitamente no detalhe da IT)
  const isResponsavelPrincipal = deveRegistrarCienciaAutomatica(selectedItRef.papelNaIt, isSupervisao);
  if (isResponsavelPrincipal) {
    try {
      await prisma.$executeRawUnsafe(`
        INSERT INTO public.fiorix_its_ciencias (
          tenant_id, it_id, usuario_id, versao, status, ciente_em, created_at
        )
        VALUES ($1, $2::uuid, $3, $4, 'ciente', NOW(), NOW())
        ON CONFLICT (tenant_id, it_id, usuario_id, versao) DO NOTHING
      `, currentUser.tenantId || 'global', itId, userId, versao);
    } catch (err) {
      console.warn('Aviso ao registrar ciência automática do responsável:', err);
    }
  }

  // Busca a data/hora da ciência do responsável técnico real (não do usuário em supervisão/leitura)
  const responsavelIdCiencia: string | null = isResponsavelPrincipal
    ? userId
    : (itRow.resp_id ? String(itRow.resp_id) : null);
  let responsavelCienteEm: string | null = null;
  try {
    if (responsavelIdCiencia) {
      const respCienciaRows: Array<{ ciente_em: Date | string | null }> = await prisma.$queryRawUnsafe(`
        SELECT ciente_em 
        FROM public.fiorix_its_ciencias 
        WHERE it_id = $1::uuid AND usuario_id = $2 AND versao = $3 AND (tenant_id = $4 OR $4 IS NULL)
        LIMIT 1
      `, itId, responsavelIdCiencia, versao, tenantId || null);

      if (respCienciaRows[0]?.ciente_em) {
        responsavelCienteEm = new Date(respCienciaRows[0].ciente_em).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' });
      }
    }
  } catch (err) {
    console.warn('Aviso ao buscar data da ciência do responsável:', err);
  }

  // 6. Busca apenas os participantes vinculados a esta IT (fiorix_its_participants)
  // inclui também o próprio responsável técnico caso não esteja na tabela
  // Wrapped em subquery para ORDER BY funcionar corretamente após UNION no PostgreSQL
  let colabs: Array<{ id: string; name?: string | null; email?: string | null; departamento?: string | null; cargo?: string | null }> = [];
  try {
    colabs = await prisma.$queryRawUnsafe(`
      SELECT * FROM (
        SELECT DISTINCT u.id, u.name, u.cargo, u.departamento
        FROM public.fiorix_its_participants p
        JOIN public."User" u ON u.id = p.usuario_id
        WHERE p.it_id = $1::uuid AND (p.tenant_id = $3 OR $3 IS NULL)
        UNION
        SELECT u.id, u.name, u.cargo, u.departamento
        FROM public."User" u
        WHERE u.id = $2 AND (u."tenantId" = $3 OR $3 IS NULL)
      ) sub
      ORDER BY name ASC
    `, itId, userId, tenantId || null);
  } catch (err) {
    console.warn('Aviso ao buscar participantes da IT para ciências, usando fallback do departamento:', err);
    // Fallback: busca todos do departamento para não quebrar a tela
    colabs = await prisma.$queryRawUnsafe(`
      SELECT id, name, cargo, departamento
      FROM public."User"
      WHERE ("tenantId" = $1 OR $1 IS NULL) AND departamento ILIKE $2
      ORDER BY name ASC
      LIMIT 40
    `, tenantId || null, `%${depto}%`);
  }

  // Busca quem deu ciência para esta versão
  const cienciasRows: Array<{ usuario_id: string; ciente_em: Date }> = await prisma.$queryRawUnsafe(`
    SELECT usuario_id, ciente_em 
    FROM public.fiorix_its_ciencias 
    WHERE it_id = $1::uuid AND versao = $2 AND status = 'ciente'
  `, itId, versao);

  const cienciasMap = new Map<string, Date>();
  for (const c of cienciasRows) {
    cienciasMap.set(String(c.usuario_id), c.ciente_em);
  }

  // Constrói lista de equipe
  const equipeCiencias: EquipeCienciaItem[] = colabs.map((colab) => {
    const isMe = colab.id === userId;
    const cienteDate = cienciasMap.get(colab.id);
    const ciente = isMe || Boolean(cienteDate);

    return {
      usuarioId: String(colab.id),
      nome: isMe ? 'Você (Responsável Técnico)' : (colab.name || 'Colaborador'),
      cargo: colab.cargo || 'Colaborador',
      ciente,
      cienteEm: cienteDate ? new Date(cienteDate).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : (isMe && isResponsavelPrincipal ? responsavelCienteEm : null),
      isCurrentUser: isMe,
    };
  });

  // Ordena a lista: o próprio responsável primeiro, depois quem deu ciência, depois pendentes
  equipeCiencias.sort((a, b) => {
    if (a.isCurrentUser) return -1;
    if (b.isCurrentUser) return 1;
    if (a.ciente && !b.ciente) return -1;
    if (!a.ciente && b.ciente) return 1;
    return a.nome.localeCompare(b.nome);
  });

  const totalColaboradores = Math.max(equipeCiencias.length, 1);
  const totalCientes = equipeCiencias.filter((e) => e.ciente).length;
  const pendentesCount = Math.max(totalColaboradores - totalCientes, 0);
  const adesaoPercentual = Math.round((totalCientes / totalColaboradores) * 100);

  // Formata passos e listas
  let passoAPasso = itRow.passo_a_passo || [];
  if (typeof passoAPasso === 'string') {
    try { passoAPasso = JSON.parse(passoAPasso); } catch { passoAPasso = []; }
  }

  let checklist = itRow.checklist || [];
  if (typeof checklist === 'string') {
    try { checklist = JSON.parse(checklist); } catch { checklist = []; }
  }

  let casosPraticos = itRow.erros_comuns || [];
  if (typeof casosPraticos === 'string') {
    try { casosPraticos = JSON.parse(casosPraticos); } catch { casosPraticos = []; }
  }

  // Gera URL do PDF se houver path
  let pdfUrl = itRow.pdf_original_url || null;
  if (itRow.pdf_path) {
    const { data } = supabaseAdmin.storage.from('it-documentos').getPublicUrl(itRow.pdf_path);
    if (data?.publicUrl) pdfUrl = data.publicUrl;
  }

  const currentIt: MinhaItDocumento = {
    id: itId,
    codigo: String(itRow.codigo),
    titulo: String(itRow.titulo),
    versao,
    departamento: depto,
    status: String(itRow.status || 'vigente'),
    objetivo: String(itRow.objetivo || 'Padronizar a rotina operacional com eficiência e segurança jurídica.'),
    quandoUsar: String(itRow.quando_usar || 'Sempre que houver execução deste procedimento no expediente cartorário.'),
    passoAPasso: Array.isArray(passoAPasso) ? passoAPasso : [],
    checklist: Array.isArray(checklist) ? checklist : [
      'Conferência formal prévia de documentação',
      'Validação de competência registral e prazos legais',
      'Assinatura e lançamento imediato no sistema oficial'
    ],
    casosPraticos: Array.isArray(casosPraticos) ? casosPraticos : [
      'Documento com divergência na qualificação das partes',
      'Solicitação de prioridade com termo de urgência justificado',
      'Ausência de certidão atualizada de tributos'
    ],
    hashVersao: String(itRow.hash_versao || 'a4e1f902bc12d4e5f6a7b8c9d0e1f2a3b4c5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0'),
    pdfPath: itRow.pdf_path || null,
    pdfUrl,
    updatedAt: new Date(itRow.updated_at || Date.now()).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' }),
    responsavelNome: itRow.resp_nome || currentUser.name || 'Responsável Técnico',
    responsavelEmail: itRow.resp_email || currentUser.email || '',
    responsavelCargo: itRow.resp_cargo || 'Escrevente Técnico',
    responsavelCienteEm,
    adesaoPercentual,
    totalColaboradores,
    totalCientes,
    pendentesCount,
    equipeCiencias,
  };

  return {
    hasCustodia: true,
    isSupervisao,
    responsavelRealNome: isSupervisao ? (itRow.resp_nome || 'Responsável Técnico') : null,
    currentUser: {
      id: currentUser.id,
      name: currentUser.name || 'Usuário',
      email: currentUser.email || '',
      role: currentUser.role,
      cargo: itRow.resp_cargo || 'Responsável Técnico',
      departamento: depto,
    },
    cartorioNome,
    cartorioUnidade,
    itsCustodia,
    itsByParticipation,
    currentIt,
    colaboradorItEnviada: null,
    departamentosDisponiveis,
  };
}

export interface PublicarNovaVersaoParams {
  itId: string;
  codigo: string;
  novaVersao: string;
  pdfPath: string;
  hashSha256: string;
  resumoMudancas: string;
  titulo?: string;
}

/**
 * Publica nova versão da IT pelo Responsável Técnico:
 * - Incrementa a versão no banco
 * - Atualiza pdf_path, hash_versao e opcionalmente titulo (em maiúsculas)
 * - Registra no histórico fiorix_its_versoes com detalhes da renomeação se houver
 * - Reseta ciências da equipe (nova versão começa com 0% exceto responsável ciente)
 */
export async function publicarNovaVersaoIT(params: PublicarNovaVersaoParams) {
  try {
    const currentUser = await requireAuth();
    const userId = currentUser.id;
    const tenantId = currentUser.tenantId;
    if (!tenantId) {
      return { success: false, error: 'Organização não identificada na sessão.' };
    }

    if (
      params.pdfPath &&
      !params.pdfPath.startsWith(`uploads/${tenantId}_`) &&
      !params.pdfPath.startsWith(`${tenantId}/`) &&
      currentUser.role !== 'MASTER'
    ) {
      return { success: false, error: 'Caminho do arquivo PDF inválido para esta organização.' };
    }

    // 1. Busca a IT atual para verificação de permissão e histórico (com isolamento multi-tenant estrito)
    interface ItCurrentRow {
      id: string;
      codigo: string;
      titulo: string;
      versao?: string | null;
      responsavel_tecnico_id?: string | null;
      guardiao_id?: string | null;
      autor_id?: string | null;
      substituto_id?: string | null;
      substituto_ate?: Date | string | null;
      objetivo?: string | null;
      quando_usar?: string | null;
      passo_a_passo?: unknown;
      checklist?: unknown;
      erros_comuns?: unknown;
      hash_versao?: string | null;
    }
    const currentRows: ItCurrentRow[] = await prisma.$queryRawUnsafe(`
      SELECT id, codigo, titulo, versao, responsavel_tecnico_id, guardiao_id, autor_id, substituto_id, substituto_ate, objetivo, quando_usar, passo_a_passo, checklist, erros_comuns, hash_versao
      FROM public.fiorix_its
      WHERE id = $1::uuid AND tenant_id = $2 AND deleted_at IS NULL
      LIMIT 1
    `, params.itId, tenantId);

    if (currentRows.length === 0) {
      return { success: false, error: 'Instrução de trabalho não encontrada ou acesso não autorizado.' };
    }

    const current = currentRows[0];
    const todayIso = new Date().toISOString().slice(0, 10);
    const subAteIso = current.substituto_ate
      ? new Date(current.substituto_ate).toISOString().slice(0, 10)
      : null;
    const isSubstitutoAtivo =
      String(current.substituto_id || '') === String(userId) &&
      (!subAteIso || subAteIso >= todayIso);

    // Verifica se o usuário é o responsável técnico (campo direto na tabela),
    // guardião, substituto ativo, autor, ou RESPONSAVEL_PRINCIPAL / CORRESPONSAVEL em fiorix_its_participants, ou ADMIN/SUBSTITUTO/MASTER
    let autorizado = String(current.responsavel_tecnico_id || '') === String(userId)
      || String(current.guardiao_id || '') === String(userId)
      || String(current.autor_id || '') === String(userId)
      || isSubstitutoAtivo
      || currentUser.role === 'MASTER'
      || currentUser.role === 'ADMIN'
      || currentUser.role === 'SUBSTITUTO';

    if (!autorizado) {
      // Verifica na tabela fiorix_its_participants
      try {
        const participRows: Array<Record<string, unknown>> = await prisma.$queryRawUnsafe(`
          SELECT 1 FROM public.fiorix_its_participants
          WHERE it_id = $1::uuid
            AND usuario_id = $2
            AND tenant_id = $3
            AND papel IN ('RESPONSAVEL_PRINCIPAL', 'CORRESPONSAVEL')
            AND status = 'ativo'
          LIMIT 1
        `, params.itId, String(userId), tenantId);
        if (participRows.length > 0) autorizado = true;
      } catch (err) {
        console.warn('Aviso ao checar fiorix_its_participants:', err);
      }
    }

    if (!autorizado) {
      return { success: false, error: 'Apenas o Responsável Técnico ou Administrador pode atualizar esta instrução.' };
    }

    const novoTitulo = params.titulo?.trim() ? params.titulo.trim().toUpperCase() : current.titulo;
    const tituloAlterado = novoTitulo && novoTitulo !== current.titulo;

    let alteracoesRegistro = params.resumoMudancas || 'Atualização de versão pelo Responsável Técnico';
    if (tituloAlterado) {
      alteracoesRegistro = `Título alterado de "${current.titulo}" para "${novoTitulo}". ${alteracoesRegistro}`;
    }

    // 2. Registra versão anterior em fiorix_its_versoes
    try {
      await prisma.$executeRawUnsafe(`
        INSERT INTO public.fiorix_its_versoes (
          id, it_id, versao, conteudo_snapshot, alteracoes, autor_id, hash_versao, created_at, tenant_id
        )
        VALUES (
          gen_random_uuid(), $1::uuid, $2, $3::jsonb, $4, $5, $6, NOW(), $7
        );
      `,
        current.id,
        current.versao,
        JSON.stringify({
          tituloAnterior: current.titulo,
          novoTitulo,
          objetivo: current.objetivo,
          quando_usar: current.quando_usar,
          passo_a_passo: current.passo_a_passo,
          checklist: current.checklist,
        }),
        alteracoesRegistro,
        userId,
        current.hash_versao,
        tenantId
      );
    } catch (err) {
      console.warn('Aviso ao registrar histórico de versão:', err);
    }

    // 3. Atualiza fiorix_its com a nova versão garantindo isolamento por tenant
    let publicUrl = null;
    if (params.pdfPath) {
      try {
        const { data } = supabaseAdmin.storage.from('it-documentos').getPublicUrl(params.pdfPath);
        publicUrl = data?.publicUrl || null;
      } catch (e) {
        console.warn('Aviso ao gerar publicUrl:', e);
      }
    }

    await prisma.$executeRawUnsafe(`
      UPDATE public.fiorix_its
      SET 
        versao = $1,
        hash_versao = $2,
        pdf_path = $3,
        pdf_original_url = $4,
        titulo = $5,
        updated_at = NOW()
      WHERE id = $6::uuid AND tenant_id = $7 AND deleted_at IS NULL
    `,
      params.novaVersao,
      params.hashSha256,
      params.pdfPath,
      publicUrl,
      novoTitulo,
      params.itId,
      tenantId
    );

    // 4. Registra ciência automática imediata para o próprio Responsável Técnico na nova versão
    try {
      await prisma.$executeRawUnsafe(`
        INSERT INTO public.fiorix_its_ciencias (
          tenant_id, it_id, usuario_id, versao, status, ciente_em, created_at
        )
        VALUES ($1, $2::uuid, $3, $4, 'ciente', NOW(), NOW())
        ON CONFLICT (tenant_id, it_id, usuario_id, versao) DO UPDATE SET
          status = 'ciente',
          ciente_em = NOW();
      `, tenantId, params.itId, userId, params.novaVersao);
    } catch (err) {
      console.warn('Aviso ao registrar ciência automática do responsável na nova versão:', err);
    }

    // 5. Trilha de auditoria imutável (WORM)
    const auditHash = crypto.createHash('sha256').update(
      JSON.stringify({
        itId: params.itId,
        versaoAnterior: current.versao,
        versaoNova: params.novaVersao,
        hashSha256: params.hashSha256,
        autor: userId,
        timestamp: new Date().toISOString()
      })
    ).digest('hex');

    try {
      await prisma.$executeRawUnsafe(
        `INSERT INTO public.fiorix_its_audit_log (
           tenant_id, it_id, versao_anterior, versao_nova, autor_id, motivo, diff_snapshot, hash_sha256, created_at
         ) VALUES (
           $1, $2::uuid, $3, $4, $5, $6, $7::jsonb, $8, NOW()
         )`,
        tenantId,
        params.itId,
        current.versao || '1.0',
        params.novaVersao,
        userId,
        alteracoesRegistro,
        JSON.stringify({ resumoMudancas: params.resumoMudancas, hashVersao: params.hashSha256 }),
        auditHash
      );
    } catch (auditErr) {
      console.warn('Aviso ao registrar fiorix_its_audit_log:', auditErr);
    }

    await recordAuditLog({
      modulo: 'ITS',
      acao: 'REVISAO',
      registroId: params.itId,
      registroDescricao: `Nova versão ${params.novaVersao} da IT "${current.codigo} - ${novoTitulo}"`,
      detalhes: { versaoAnterior: current.versao, versaoNova: params.novaVersao, motivo: alteracoesRegistro, hashSha256: params.hashSha256 },
      userOverride: currentUser,
    });

    try {
      revalidatePath('/minha-it');
      revalidatePath(`/minha-it/${params.codigo}`);
      revalidatePath('/administracao/its');
    } catch (e) {
      console.warn('Aviso ao revalidar cache:', e);
    }

    return { success: true, versao: params.novaVersao };
  } catch (err: unknown) {
    console.error('Erro em publicarNovaVersaoIT:', err);
    return { success: false, error: err instanceof Error ? err.message : 'Falha ao processar publicação da nova versão.' };
  }
}

/**
 * Permite que qualquer colaborador autenticado cadastre sua propria IT e a
 * envie para analise. O documento NAO e publicado automaticamente.
 * Status resultante: 'enviada_para_analise'.
 */
export async function submeterItColaborador(params: {
  titulo: string;
  objetivo: string;
  pdfPath: string;
  pdfUrl: string;
  departamento?: string;
}): Promise<{ success: boolean; itId?: string; error?: string }> {
  try {
    const currentUser = await requireAuth();
    const tenantId = currentUser.tenantId;
    if (!tenantId) {
      return { success: false, error: 'Organização não identificada na sessão.' };
    }

    if (!params.titulo?.trim()) {
      return { success: false, error: 'O título da Instrução de Trabalho é obrigatório.' };
    }
    if (!params.pdfPath?.trim()) {
      return { success: false, error: 'O arquivo PDF é obrigatório.' };
    }
    if (
      !params.pdfPath.startsWith(`uploads/${tenantId}_`) &&
      !params.pdfPath.startsWith(`${tenantId}/`) &&
      currentUser.role !== 'MASTER'
    ) {
      return { success: false, error: 'Caminho do arquivo PDF inválido para esta organização.' };
    }

    // Determina o departamento informado ou padrão do usuário
    let departamento = params.departamento?.trim() || currentUser.departamento || '';
    if (!departamento) {
      try {
        const uRows: Array<{ departamento?: string | null }> = await prisma.$queryRawUnsafe(
          `SELECT departamento FROM public."User" WHERE id = $1 LIMIT 1`,
          currentUser.id
        );
        departamento = uRows[0]?.departamento || 'Geral';
      } catch { departamento = 'Geral'; }
    }

    // Evitar duplicatas acidentais para o mesmo departamento (no mesmo tenant)
    const existentes: Array<{ id: string }> = await prisma.$queryRawUnsafe(
      `SELECT id FROM public.fiorix_its
       WHERE autor_id = $1
         AND tenant_id = $2
         AND departamento ILIKE $3
         AND status IN ('enviada_para_analise', 'rascunho', 'correcao_solicitada')
         AND deleted_at IS NULL
       LIMIT 1`,
      currentUser.id,
      tenantId,
      departamento
    );
    if (existentes.length > 0) {
      return {
        success: false,
        error: `Você já possui uma IT em análise para o departamento "${departamento}". Aguarde a conclusão antes de enviar outra para este setor.`,
      };
    }

    const codigoTemp = `COL-${currentUser.id.substring(0, 6).toUpperCase()}-${Date.now().toString(36).toUpperCase()}`;

    const result: Array<{ id: string }> = await prisma.$queryRawUnsafe(
      `INSERT INTO public.fiorix_its (
         tenant_id, codigo, titulo, departamento, versao, status,
         objetivo, quando_usar, responsavel_raci, passo_a_passo,
         checklist, erros_comuns, hash_versao, autor_id,
         responsavel_tecnico_id,
         pdf_original_url, pdf_path, created_at, updated_at
       ) VALUES (
         $1, $2, $3, $4, '1.0', 'enviada_para_analise',
         $5, '', '{}'::jsonb, '[]'::jsonb,
         '[]'::jsonb, '[]'::jsonb, '', $6,
         $6,
         $7, $8, NOW(), NOW()
       )
       RETURNING id::text`,
      tenantId, codigoTemp, params.titulo.trim().toUpperCase(), departamento,
      params.objetivo?.trim() || '', currentUser.id, params.pdfUrl, params.pdfPath
    );

    const itId = result[0]?.id;
    if (!itId) throw new Error('Falha ao criar registro da IT.');

    // Registra o colaborador como RESPONSAVEL_PRINCIPAL na tabela de participantes
    try {
      await prisma.$executeRawUnsafe(
        `INSERT INTO public.fiorix_its_participants (
           tenant_id, it_id, usuario_id, papel, status, incluido_por,
           pode_colaborar_rascunho, created_at, updated_at
         ) VALUES (
           $1, $2::uuid, $3, 'RESPONSAVEL_PRINCIPAL', 'ativo', $3, true, NOW(), NOW()
         )
         ON CONFLICT DO NOTHING`,
        tenantId, itId, currentUser.id
      );
    } catch (e) {
      console.warn('Aviso ao registrar responsavel_principal em participants:', e);
    }

    try {
      await prisma.$executeRawUnsafe(
        `INSERT INTO public.fiorix_its_versoes (
           id, it_id, versao, conteudo_snapshot, alteracoes, autor_id, hash_versao, created_at, tenant_id
         ) VALUES (
           gen_random_uuid(), $1::uuid, '1.0', '{}'::jsonb,
           'Cadastro inicial enviado para analise pelo colaborador', $2, '', NOW(), $3
         )`,
        itId, currentUser.id, tenantId
      );
    } catch (e) {
      console.warn('Aviso ao registrar historico da IT do colaborador:', e);
    }

    // Registra evento de auditoria
    await recordAuditLog({
      modulo: 'ITS',
      acao: 'INCLUSAO',
      registroId: itId,
      registroDescricao: `Submissão de nova IT para análise: "${params.titulo.trim().toUpperCase()}"`,
      detalhes: { codigoTemp, departamento, pdfPath: params.pdfPath },
      userOverride: currentUser,
    });

    revalidatePath('/minha-it');
    return { success: true, itId };
  } catch (err: unknown) {
    console.error('Erro em submeterItColaborador:', err);
    return { success: false, error: err instanceof Error ? err.message : 'Erro ao submeter a Instrucao de Trabalho.' };
  }
}
