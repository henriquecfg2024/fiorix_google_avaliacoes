'use server';

import { prisma } from '@/lib/prisma';
import {
  requireRole,
  invalidateUserMetaCache,
  revokeAllUserSessions,
} from '@/lib/auth-helpers';
import bcrypt from 'bcryptjs';
import { isValidCPF, formatCPF } from '@/lib/cpf-validator';
import { revalidatePath } from 'next/cache';
import { recordAuditLog } from '@/lib/audit';
import {
  ASSIGNABLE_ROLES,
  isAssignableRole,
  type AssignableRole,
} from '@/lib/permissions';

function canModifyAdminAccount(
  currentUser: { id: string; role: string },
  targetUser: { id: string; role: string }
): boolean {
  if (
    targetUser.role === 'ADMIN' &&
    targetUser.id !== currentUser.id &&
    currentUser.role !== 'MASTER'
  ) {
    return false;
  }
  return true;
}

export async function getUsers() {
  const user = await requireRole('ADMIN', 'MASTER');

  interface AdminUserRow {
    id: string;
    name: string | null;
    email: string;
    role: string;
    createdAt: Date | string;
    updatedAt?: Date | string | null;
    cpf?: string | null;
    departamento?: string | null;
    cargo?: string | null;
    ramal?: string | null;
    podeSerTutor?: boolean;
    status?: string | null;
    totpRequired?: boolean;
    totpEnabled?: boolean;
    totpVerifiedAt?: Date | string | null;
  }
  const rows = await prisma.$queryRawUnsafe<AdminUserRow[]>(
    `SELECT 
       id, 
       name, 
       email, 
       role, 
       "createdAt", 
       "updatedAt",
       cpf, 
       departamento, 
       cargo, 
       ramal, 
       pode_ser_tutor as "podeSerTutor", 
       status,
       COALESCE("totpRequired", false) as "totpRequired",
       COALESCE("totpEnabled", false) as "totpEnabled",
       "totpVerifiedAt"
     FROM public."User"
     WHERE "tenantId" = $1
     ORDER BY 
       CASE WHEN role = 'MASTER' THEN 0 WHEN role = 'ADMIN' THEN 1 WHEN role = 'RH' THEN 2 ELSE 3 END,
       name ASC`,
    user.tenantId
  );
  return rows;
}

export async function getTenants() {
  await requireRole('MASTER');

  return prisma.tenant.findMany({
    include: {
      _count: {
        select: { users: true, reviews: true, colaboradores: true }
      }
    },
    orderBy: { createdAt: 'desc' }
  });
}

export async function createUserAction(
  formData: FormData
): Promise<{ success?: boolean; error?: string }> {
  try {
    const currentUser = await requireRole('ADMIN', 'MASTER');

    const name = (formData.get('name') as string)?.trim();
    const email = (formData.get('email') as string)?.trim().toLowerCase();
    const password = (formData.get('password') as string) || '';
    const rawCpf = (formData.get('cpf') as string)?.trim() || '';
    const cpfDigits = rawCpf.replace(/\D/g, '');
    const cpf = cpfDigits.length > 0 ? formatCPF(cpfDigits) : null;
    const departamento = (formData.get('departamento') as string)?.trim() || 'Atendimento';
    const cargo = (formData.get('cargo') as string)?.trim() || 'auxiliar';
    const ramal = (formData.get('ramal') as string)?.trim() || null;
    const podeSerTutor =
      formData.get('podeSerTutor') === 'true' || formData.get('podeSerTutor') === 'on';
    const totpRequired =
      formData.get('totpRequired') === 'true' || formData.get('totpRequired') === 'on';

    if (!name || !email || !password) {
      return { error: 'Nome, e-mail e senha são obrigatórios.' };
    }

    if (password.trim().length < 6) {
      return { error: 'A senha inicial deve ter no mínimo 6 caracteres.' };
    }

    // REGRA ESTRUTURAL DE FUNÇÃO: Apenas MASTER pode conceder perfil ADMIN
    let role = 'COLABORADOR';
    const requestedRole = (formData.get('role') as string) || 'COLABORADOR';
    if (requestedRole === 'ADMIN') {
      if (currentUser.role !== 'MASTER') {
        return {
          error: 'Apenas o MASTER da plataforma pode cadastrar contas com perfil ADMIN.',
        };
      }
      role = 'ADMIN';
    } else if (requestedRole === 'RH') {
      role = 'RH';
    } else if (requestedRole === 'SUBSTITUTO') {
      role = 'SUBSTITUTO';
    } else if (requestedRole === 'VISITANTE') {
      role = 'VISITANTE';
    } else if (requestedRole === 'FINANCEIRO') {
      role = 'FINANCEIRO';
    } else if (requestedRole === 'USER') {
      role = 'USER';
    } else {
      role = 'COLABORADOR';
    }

    // PROTEÇÃO MASTER
    if (email === 'admin@fiorix.com.br') {
      return { error: 'Operação negada: Usuário MASTER protegido.' };
    }

    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      return { error: 'Já existe um usuário cadastrado com este e-mail.' };
    }

    // CPF opcional: valida apenas quando preenchido
    if (cpfDigits.length > 0) {
      if (!isValidCPF(cpfDigits)) {
        return {
          error: 'CPF inválido. Informe os 11 dígitos válidos ou deixe o campo em branco.',
        };
      }
      const existingCpf = await prisma.$queryRawUnsafe<Array<{ id: string }>>(
        `SELECT id FROM public."User" WHERE "tenantId" = $2 AND cpf IS NOT NULL AND regexp_replace(cpf, '\\D', '', 'g') = $1 LIMIT 1`,
        cpfDigits,
        currentUser.tenantId
      );
      if (existingCpf.length > 0) {
        return { error: 'Já existe um colaborador cadastrado com este CPF.' };
      }
    }

    const passwordHash = await bcrypt.hash(password, 10);

    await prisma.$executeRawUnsafe(
      `
      INSERT INTO public."User" (
        id, name, email, "passwordHash", role, "tenantId", 
        cpf, departamento, cargo, ramal, pode_ser_tutor, "totpRequired", status, 
        "createdAt", "updatedAt"
      )
      VALUES (
        gen_random_uuid()::text, $1, $2, $3, $4::"Role", $5, 
        $6, $7, $8, $9, $10, $11, 'ativo', 
        NOW(), NOW()
      );
    `,
      name,
      email,
      passwordHash,
      role,
      currentUser.tenantId,
      cpf,
      departamento,
      cargo,
      ramal,
      podeSerTutor,
      totpRequired
    );

    await recordAuditLog({
      modulo: 'USUARIOS',
      acao: 'INCLUSAO',
      registroDescricao: `Colaborador/Usuário "${name}" (${email}) criado${cpf ? '' : ' (sem CPF)'}${totpRequired ? ' [2FA Ativo]' : ''}`,
      detalhes: { name, email, role, departamento, cargo, ramal, hasCpf: Boolean(cpf), totpRequired },
      userOverride: currentUser,
    });

    revalidatePath('/configuracoes/usuarios');
    revalidatePath('/configuracoes');
    revalidatePath('/sistema/pessoas');
    return { success: true };
  } catch (err: unknown) {
    console.error('Erro em createUserAction:', err);
    return {
      error: err instanceof Error ? err.message : 'Não foi possível concluir o cadastro do usuário.',
    };
  }
}

export async function createUser(formData: FormData): Promise<void> {
  await createUserAction(formData);
}

export async function createTenant(formData: FormData) {
  await requireRole('MASTER');

  const tenantName = formData.get('tenantName') as string;
  const adminEmail = formData.get('adminEmail') as string;
  const adminPassword = formData.get('adminPassword') as string;
  const adminName = formData.get('adminName') as string;

  if (!tenantName || !adminEmail || !adminPassword) {
    throw new Error('Preencha o nome do cartório, e-mail e senha do administrador.');
  }

  const existingUser = await prisma.user.findUnique({ where: { email: adminEmail } });
  if (existingUser) {
    throw new Error('E-mail do administrador já está em uso.');
  }

  const passwordHash = await bcrypt.hash(adminPassword, 10);

  await prisma.$transaction(async (tx) => {
    const tenant = await tx.tenant.create({
      data: { name: tenantName }
    });

    await tx.user.create({
      data: {
        name: adminName || 'Administrador',
        email: adminEmail,
        passwordHash,
        role: 'ADMIN',
        tenantId: tenant.id
      }
    });
  });

  revalidatePath('/configuracoes');
}

export async function resetUserPassword(userId: string, newPassword: string) {
  const currentUser = await requireRole('ADMIN', 'MASTER');

  if (!userId || !newPassword || newPassword.trim().length < 6) {
    return { error: 'A nova senha deve ter no mínimo 6 caracteres.' };
  }

  const targetUser = await prisma.user.findUnique({ where: { id: userId } });
  if (!targetUser) return { error: 'Usuário não encontrado.' };

  // REGRA CRÍTICA - PROTEÇÃO MASTER
  if (targetUser.email === 'admin@fiorix.com.br' || targetUser.role === 'MASTER') {
    return { error: 'Usuário MASTER protegido - não pode ser alterado sob nenhuma circunstância.' };
  }

  if (currentUser.role !== 'MASTER' && targetUser.tenantId !== currentUser.tenantId) {
    return { error: 'Não autorizado a alterar este usuário.' };
  }

  if (!canModifyAdminAccount(currentUser, targetUser)) {
    return { error: 'Apenas o MASTER da plataforma pode redefinir a senha de outra conta ADMIN.' };
  }

  const passwordHash = await bcrypt.hash(newPassword, 10);
  await prisma.$executeRawUnsafe(
    `
    UPDATE public."User"
    SET "passwordHash" = $1, "updatedAt" = NOW()
    WHERE id = $2 AND "tenantId" = $3 AND role != 'MASTER' AND email != 'admin@fiorix.com.br';
  `,
    passwordHash,
    userId,
    targetUser.tenantId
  );

  await revokeAllUserSessions(userId, { reason: 'admin_password_reset' });

  await recordAuditLog({
    modulo: 'USUARIOS',
    acao: 'ALTERACAO',
    registroId: userId,
    registroDescricao: `Senha de "${targetUser.name}" (${targetUser.email}) redefinida administrativamente`,
    userOverride: currentUser,
  });

  revalidatePath('/configuracoes/usuarios');
  return { success: true };
}

export async function updateUserRole(
  userId: string,
  newRole: AssignableRole
) {
  const currentUser = await requireRole('ADMIN', 'MASTER');

  if (!isAssignableRole(newRole)) {
    return { error: 'Função inválida fornecida.' };
  }

  const targetUser = await prisma.user.findUnique({ where: { id: userId } });
  if (!targetUser) return { error: 'Usuário não encontrado.' };

  // REGRA CRÍTICA - PROTEÇÃO MASTER
  if (targetUser.email === 'admin@fiorix.com.br' || targetUser.role === 'MASTER') {
    return { error: 'Usuário MASTER protegido - não pode ser alterado sob nenhuma circunstância.' };
  }

  if (currentUser.role !== 'MASTER' && targetUser.tenantId !== currentUser.tenantId) {
    return { error: 'Não autorizado a alterar este usuário.' };
  }

  if (!canModifyAdminAccount(currentUser, targetUser)) {
    return { error: 'Apenas o MASTER da plataforma pode alterar a função de uma conta ADMIN.' };
  }

  if (
    (newRole === 'ADMIN' || targetUser.role === 'ADMIN') &&
    targetUser.role !== newRole &&
    currentUser.role !== 'MASTER'
  ) {
    return {
      error: 'Apenas o MASTER da plataforma pode conceder ou revogar o perfil ADMIN.',
    };
  }

  try {
    const oldRole = targetUser.role;

    await prisma.$executeRawUnsafe(
      `
      UPDATE public."User"
      SET role = $1::"Role", "updatedAt" = NOW()
      WHERE id = $2 AND "tenantId" = $3 AND role != 'MASTER' AND email != 'admin@fiorix.com.br';
    `,
      newRole,
      userId,
      targetUser.tenantId
    );
    invalidateUserMetaCache(userId);

    await recordAuditLog({
      modulo: 'USUARIOS',
      acao: 'ALTERACAO',
      registroId: targetUser.id,
      registroDescricao: `Função de "${targetUser.name}" alterada de ${oldRole} para ${newRole}`,
      detalhes: { oldRole, newRole },
      userOverride: currentUser,
    });

    revalidatePath('/configuracoes/usuarios');
    return { success: true };
  } catch (err: unknown) {
    console.error('Erro em updateUserRole:', err);
    return { error: err instanceof Error ? err.message : 'Falha ao atualizar função no banco de dados.' };
  }
}

export async function updateUserName(userId: string, newName: string) {
  const currentUser = await requireRole('ADMIN', 'MASTER');

  const targetUser = await prisma.user.findUnique({ where: { id: userId } });
  if (!targetUser) return { error: 'Usuário não encontrado.' };

  // REGRA CRÍTICA - PROTEÇÃO MASTER
  if (targetUser.email === 'admin@fiorix.com.br' || targetUser.role === 'MASTER') {
    return { error: 'Usuário MASTER protegido - não pode ser alterado sob nenhuma circunstância.' };
  }

  if (currentUser.role !== 'MASTER' && targetUser.tenantId !== currentUser.tenantId) {
    return { error: 'Não autorizado a alterar este usuário.' };
  }

  if (!canModifyAdminAccount(currentUser, targetUser)) {
    return { error: 'Apenas o MASTER da plataforma pode alterar outra conta ADMIN.' };
  }

  await prisma.$executeRawUnsafe(
    `
    UPDATE public."User"
    SET name = $1, "updatedAt" = NOW()
    WHERE id = $2 AND "tenantId" = $3 AND role != 'MASTER' AND email != 'admin@fiorix.com.br';
  `,
    newName.trim(),
    userId,
    targetUser.tenantId
  );

  await recordAuditLog({
    modulo: 'USUARIOS',
    acao: 'ALTERACAO',
    registroId: userId,
    registroDescricao: `Nome alterado de "${targetUser.name}" para "${newName.trim()}"`,
    userOverride: currentUser,
  });

  revalidatePath('/configuracoes/usuarios');
  return { success: true };
}

export async function updateUserCpf(userId: string, newCpf: string) {
  const currentUser = await requireRole('ADMIN', 'MASTER');

  const targetUser = await prisma.user.findUnique({ where: { id: userId } });
  if (!targetUser) return { error: 'Usuário não encontrado.' };

  // REGRA CRÍTICA - PROTEÇÃO MASTER
  if (targetUser.email === 'admin@fiorix.com.br' || targetUser.role === 'MASTER') {
    return { error: 'Usuário MASTER protegido - não pode ser alterado sob nenhuma circunstância.' };
  }

  if (currentUser.role !== 'MASTER' && targetUser.tenantId !== currentUser.tenantId) {
    return { error: 'Não autorizado a alterar este usuário.' };
  }

  if (!canModifyAdminAccount(currentUser, targetUser)) {
    return { error: 'Apenas o MASTER da plataforma pode alterar outra conta ADMIN.' };
  }

  const cpfDigits = (newCpf || '').replace(/\D/g, '');
  const cleanCpf = cpfDigits.length > 0 ? formatCPF(cpfDigits) : '';
  if (cpfDigits.length > 0) {
    if (!isValidCPF(cpfDigits)) {
      return { error: 'CPF inválido. Verifique os dígitos ou deixe o campo em branco.' };
    }
    const existing = await prisma.$queryRawUnsafe<Array<{ id: string }>>(
      `SELECT id FROM public."User" WHERE "tenantId" = $3 AND cpf IS NOT NULL AND regexp_replace(cpf, '\\D', '', 'g') = $1 AND id != $2 LIMIT 1`,
      cpfDigits,
      userId,
      targetUser.tenantId
    );
    if (existing.length > 0) {
      return { error: 'Este CPF já está cadastrado para outro colaborador.' };
    }
  }

  await prisma.$executeRawUnsafe(
    `
    UPDATE public."User"
    SET cpf = $1, "updatedAt" = NOW()
    WHERE id = $2 AND "tenantId" = $3 AND role != 'MASTER' AND email != 'admin@fiorix.com.br';
  `,
    cleanCpf || null,
    userId,
    targetUser.tenantId
  );

  await recordAuditLog({
    modulo: 'USUARIOS',
    acao: 'ALTERACAO',
    registroId: userId,
    registroDescricao: `CPF de "${targetUser.name}" atualizado`,
    userOverride: currentUser,
  });

  revalidatePath('/configuracoes/usuarios');
  return { success: true };
}

export async function toggleUserStatus(userId: string) {
  const currentUser = await requireRole('ADMIN', 'MASTER');

  const targetUser = await prisma.user.findUnique({ where: { id: userId } });
  if (!targetUser) return { error: 'Usuário não encontrado.' };

  // REGRA CRÍTICA - PROTEÇÃO MASTER
  if (targetUser.email === 'admin@fiorix.com.br' || targetUser.role === 'MASTER') {
    return { error: 'Usuário MASTER protegido - não pode ser alterado sob nenhuma circunstância.' };
  }

  if (currentUser.role !== 'MASTER' && targetUser.tenantId !== currentUser.tenantId) {
    return { error: 'Não autorizado a alterar este usuário.' };
  }

  if (targetUser.id === currentUser.id) {
    return { error: 'Você não pode desativar sua própria conta.' };
  }

  if (!canModifyAdminAccount(currentUser, targetUser)) {
    return { error: 'Apenas o MASTER da plataforma pode alterar o status de outra conta ADMIN.' };
  }

  const rows = await prisma.$queryRawUnsafe<Array<{ status?: string | null }>>(
    `SELECT status FROM public."User" WHERE id = $1 AND "tenantId" = $2`,
    userId,
    targetUser.tenantId
  );
  const currentStatus = rows[0]?.status || 'ativo';
  const newStatus = currentStatus === 'ativo' ? 'inativo' : 'ativo';

  await prisma.$executeRawUnsafe(
    `
    UPDATE public."User"
    SET status = $1, "updatedAt" = NOW()
    WHERE id = $2 AND "tenantId" = $3 AND role != 'MASTER' AND email != 'admin@fiorix.com.br';
  `,
    newStatus,
    userId,
    targetUser.tenantId
  );
  invalidateUserMetaCache(userId);
  if (newStatus === 'inativo') {
    await revokeAllUserSessions(userId, { reason: 'user_deactivated' });
  }

  await recordAuditLog({
    modulo: 'USUARIOS',
    acao: newStatus === 'ativo' ? 'ALTERACAO' : 'DESATIVACAO',
    registroId: userId,
    registroDescricao: `Status de "${targetUser.name}" alterado para ${newStatus.toUpperCase()}`,
    userOverride: currentUser,
  });

  revalidatePath('/configuracoes/usuarios');
  return { success: true, newStatus };
}

export async function updateUserProfile(
  userId: string,
  data: {
    name?: string;
    email?: string;
    cpf?: string;
    departamento?: string;
    cargo?: string;
    role?: string;
    status?: string;
    totpRequired?: boolean;
  }
) {
  const currentUser = await requireRole('ADMIN', 'MASTER');

  const targetUser = await prisma.user.findUnique({ where: { id: userId } });
  if (!targetUser) return { error: 'Usuário não encontrado.' };

  // REGRA CRÍTICA - PROTEÇÃO MASTER
  if (targetUser.email === 'admin@fiorix.com.br' || targetUser.role === 'MASTER') {
    return { error: 'Usuário MASTER protegido - não pode ser alterado sob nenhuma circunstância.' };
  }

  if (currentUser.role !== 'MASTER' && targetUser.tenantId !== currentUser.tenantId) {
    return { error: 'Não autorizado a alterar este usuário.' };
  }

  if (!canModifyAdminAccount(currentUser, targetUser)) {
    return { error: 'Apenas o MASTER da plataforma pode editar outra conta ADMIN.' };
  }

  if (data.status === 'inativo' && targetUser.id === currentUser.id) {
    return { error: 'Você não pode desativar sua própria conta.' };
  }

  // Validar e-mail único
  if (data.email && data.email.trim() !== targetUser.email) {
    const existingEmail = await prisma.$queryRawUnsafe<Array<{ id: string }>>(
      `SELECT id FROM public."User" WHERE email = $1 AND id != $2 LIMIT 1`,
      data.email.trim().toLowerCase(),
      userId
    );
    if (existingEmail.length > 0) {
      return { error: 'Este e-mail já está cadastrado para outro usuário.' };
    }
  }

  // Validar CPF único (opcional)
  const cpfDigits = (data.cpf || '').replace(/\D/g, '');
  const cleanCpf = cpfDigits.length > 0 ? formatCPF(cpfDigits) : '';
  if (cpfDigits.length > 0) {
    if (!isValidCPF(cpfDigits)) {
      return { error: 'CPF inválido. Verifique os dígitos ou deixe o campo em branco.' };
    }
    const existingCpf = await prisma.$queryRawUnsafe<Array<{ id: string }>>(
      `SELECT id FROM public."User" WHERE "tenantId" = $3 AND cpf IS NOT NULL AND regexp_replace(cpf, '\\D', '', 'g') = $1 AND id != $2 LIMIT 1`,
      cpfDigits,
      userId,
      targetUser.tenantId
    );
    if (existingCpf.length > 0) {
      return { error: 'Este CPF já está cadastrado para outro colaborador.' };
    }
  }

  // Validar role e prerrogativa estrutural de ADMIN
  if (data.role && !(ASSIGNABLE_ROLES as readonly string[]).includes(data.role)) {
    return { error: 'Função inválida.' };
  }
  if (
    data.role &&
    (data.role === 'ADMIN' || targetUser.role === 'ADMIN') &&
    data.role !== targetUser.role &&
    currentUser.role !== 'MASTER'
  ) {
    return {
      error: 'Apenas o MASTER da plataforma pode conceder ou revogar o perfil ADMIN.',
    };
  }

  // Construir SET dinâmico
  const sets: string[] = [];
  const params: unknown[] = [];
  let paramIdx = 1;

  if (data.name !== undefined) {
    sets.push(`name = $${paramIdx++}`);
    params.push(data.name.trim());
  }
  if (data.email !== undefined) {
    sets.push(`email = $${paramIdx++}`);
    params.push(data.email.trim().toLowerCase());
  }
  if (data.cpf !== undefined) {
    sets.push(`cpf = $${paramIdx++}`);
    params.push(cleanCpf || null);
  }
  if (data.departamento !== undefined) {
    sets.push(`departamento = $${paramIdx++}`);
    params.push(data.departamento.trim() || null);
  }
  if (data.cargo !== undefined) {
    sets.push(`cargo = $${paramIdx++}`);
    params.push(data.cargo.trim() || null);
  }
  if (data.role !== undefined) {
    sets.push(`role = $${paramIdx++}::"Role"`);
    params.push(data.role);
  }
  if (data.status !== undefined) {
    sets.push(`status = $${paramIdx++}`);
    params.push(data.status);
  }
  if (data.totpRequired !== undefined) {
    if (data.totpRequired) {
      sets.push(
        `"totpRequired" = true`,
        `"totpSecret" = CASE WHEN "totpEnabled" = true THEN "totpSecret" ELSE NULL END`
      );
    } else {
      sets.push(
        `"totpRequired" = false`,
        `"totpEnabled" = false`,
        `"totpSecret" = NULL`,
        `"totpVerifiedAt" = NULL`
      );
    }
  }

  if (sets.length === 0) {
    return { error: 'Nenhum campo para atualizar.' };
  }

  sets.push(`"updatedAt" = NOW()`);
  params.push(userId, targetUser.tenantId);

  const query = `
    UPDATE public."User"
    SET ${sets.join(', ')}
    WHERE id = $${paramIdx} AND "tenantId" = $${paramIdx + 1} AND role != 'MASTER' AND email != 'admin@fiorix.com.br';
  `;

  await prisma.$executeRawUnsafe(query, ...params);
  invalidateUserMetaCache(userId);

  const totpChanged =
    data.totpRequired !== undefined &&
    Boolean(data.totpRequired) !== Boolean((targetUser as { totpRequired?: boolean | null }).totpRequired);
  if (data.status === 'inativo' || (totpChanged && userId !== currentUser.id)) {
    await revokeAllUserSessions(userId, { reason: 'admin_profile_security_change' });
  }

  await recordAuditLog({
    modulo: 'USUARIOS',
    acao: 'ALTERACAO',
    registroId: userId,
    registroDescricao: `Perfil de "${data.name || targetUser.name}" atualizado`,
    detalhes: data,
    userOverride: currentUser,
  });

  revalidatePath('/configuracoes/usuarios');
  revalidatePath('/sistema/pessoas');
  return { success: true };
}

export async function deleteInactiveUser(userId: string) {
  const currentUser = await requireRole('ADMIN', 'MASTER');

  const targetUser = await prisma.user.findUnique({ where: { id: userId } });
  if (!targetUser) return { error: 'Usuário não encontrado.' };

  if (targetUser.email === 'admin@fiorix.com.br' || targetUser.role === 'MASTER') {
    return { error: 'Usuário MASTER protegido - não pode ser excluído.' };
  }

  if (currentUser.role !== 'MASTER' && targetUser.tenantId !== currentUser.tenantId) {
    return { error: 'Não autorizado.' };
  }

  if (!canModifyAdminAccount(currentUser, targetUser)) {
    return { error: 'Apenas o MASTER da plataforma pode excluir uma conta ADMIN.' };
  }

  // Verificar se está inativo
  const rows = await prisma.$queryRawUnsafe<Array<{ status?: string | null }>>(
    `SELECT status FROM public."User" WHERE id = $1 AND "tenantId" = $2`,
    userId,
    targetUser.tenantId
  );
  if ((rows[0]?.status || 'ativo') !== 'inativo') {
    return { error: 'Somente usuários com status INATIVO podem ser excluídos.' };
  }

  try {
    await prisma.pushSubscription.deleteMany({
      where: { usuarioId: userId, tenantId: targetUser.tenantId },
    });
  } catch {
    // Best-effort em bancos sem tabela de push
  }

  try {
    await prisma.$executeRawUnsafe(
      `DELETE FROM public."User" WHERE id = $1 AND "tenantId" = $2 AND role != 'MASTER' AND email != 'admin@fiorix.com.br'`,
      userId,
      targetUser.tenantId
    );
  } catch (delErr: unknown) {
    const e = delErr as { code?: string; meta?: { code?: string }; message?: string } | null;
    const code = e?.code || e?.meta?.code || '';
    const msg = String(e?.message || '');
    if (code === '23503' || code === 'P2003' || msg.includes('foreign key constraint')) {
      return {
        error:
          'Este usuário possui histórico auditável vinculado (mensagens, comunicados ou documentos) e não pode ser removido fisicamente. Mantenha o status como INATIVO para bloquear o acesso preservando a trilha de auditoria.',
      };
    }
    throw delErr;
  }
  invalidateUserMetaCache(userId);
  await revokeAllUserSessions(userId, { reason: 'user_deleted' });

  await recordAuditLog({
    modulo: 'USUARIOS',
    acao: 'EXCLUSAO',
    registroId: userId,
    registroDescricao: `Usuário "${targetUser.name}" (${targetUser.email}) excluído permanentemente`,
    userOverride: currentUser,
  });

  revalidatePath('/configuracoes/usuarios');
  revalidatePath('/sistema/pessoas');
  return { success: true };
}

export async function toggleUser2FA(userId: string, enable: boolean) {
  try {
    const currentUser = await requireRole('ADMIN', 'MASTER');

    const targetUser = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        tenantId: true,
        totpEnabled: true,
      },
    });
    if (!targetUser) return { error: 'Usuário não encontrado.' };

    if (targetUser.email === 'admin@fiorix.com.br' || targetUser.role === 'MASTER') {
      return { error: 'Usuário MASTER protegido — o 2FA permanece obrigatoriamente ativo.' };
    }

    if (currentUser.role !== 'MASTER' && targetUser.tenantId !== currentUser.tenantId) {
      return { error: 'Não autorizado a alterar este usuário.' };
    }

    if (!canModifyAdminAccount(currentUser, targetUser)) {
      return { error: 'Apenas o MASTER da plataforma pode alterar o 2FA de outra conta ADMIN.' };
    }

    if (enable) {
      await prisma.$executeRawUnsafe(
        `
        UPDATE public."User"
        SET "totpRequired" = true,
            "totpSecret" = CASE WHEN "totpEnabled" = true THEN "totpSecret" ELSE NULL END,
            "updatedAt" = NOW()
        WHERE id = $1 AND "tenantId" = $2 AND role != 'MASTER' AND email != 'admin@fiorix.com.br';
      `,
        userId,
        targetUser.tenantId
      );
    } else {
      await prisma.$executeRawUnsafe(
        `
        UPDATE public."User"
        SET "totpRequired" = false,
            "totpEnabled" = false,
            "totpSecret" = NULL,
            "totpVerifiedAt" = NULL,
            "updatedAt" = NOW()
        WHERE id = $1 AND "tenantId" = $2 AND role != 'MASTER' AND email != 'admin@fiorix.com.br';
      `,
        userId,
        targetUser.tenantId
      );
    }

    invalidateUserMetaCache(userId);
    if (userId !== currentUser.id) {
      await revokeAllUserSessions(userId, {
        reason: enable ? 'admin_2fa_enabled' : 'admin_2fa_disabled',
      });
    }

    await recordAuditLog({
      modulo: 'USUARIOS',
      acao: 'ALTERACAO',
      registroId: userId,
      registroDescricao: `Duplo fator (2FA) ${enable ? 'ATIVADO' : 'DESATIVADO'} para "${targetUser.name}" (${targetUser.email})`,
      detalhes: { enable, email: targetUser.email, role: targetUser.role },
      userOverride: currentUser,
    });

    revalidatePath('/configuracoes/usuarios');
    revalidatePath('/sistema/pessoas');
    return {
      success: true,
      totpRequired: enable,
      totpEnabled: enable ? Boolean(targetUser.totpEnabled) : false,
    };
  } catch (err: unknown) {
    console.error('Erro em toggleUser2FA:', err);
    return { error: err instanceof Error ? err.message : 'Não foi possível atualizar o status do 2FA.' };
  }
}

export async function resetUser2FA(userId: string) {
  try {
    const currentUser = await requireRole('ADMIN', 'MASTER');

    const targetUser = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, name: true, email: true, role: true, tenantId: true },
    });
    if (!targetUser) return { error: 'Usuário não encontrado.' };

    if (targetUser.email === 'admin@fiorix.com.br' || targetUser.role === 'MASTER') {
      return { error: 'Usuário MASTER protegido.' };
    }

    if (currentUser.role !== 'MASTER' && targetUser.tenantId !== currentUser.tenantId) {
      return { error: 'Não autorizado a alterar este usuário.' };
    }

    if (!canModifyAdminAccount(currentUser, targetUser)) {
      return { error: 'Apenas o MASTER da plataforma pode redefinir o 2FA de outra conta ADMIN.' };
    }

    await prisma.$executeRawUnsafe(
      `
      UPDATE public."User"
      SET "totpRequired" = true,
          "totpEnabled" = false,
          "totpSecret" = NULL,
          "totpVerifiedAt" = NULL,
          "updatedAt" = NOW()
      WHERE id = $1 AND "tenantId" = $2 AND role != 'MASTER' AND email != 'admin@fiorix.com.br';
    `,
      userId,
      targetUser.tenantId
    );

    invalidateUserMetaCache(userId);
    if (userId !== currentUser.id) {
      await revokeAllUserSessions(userId, { reason: 'admin_2fa_reset' });
    }

    await recordAuditLog({
      modulo: 'USUARIOS',
      acao: 'ALTERACAO',
      registroId: userId,
      registroDescricao: `Vínculo QR Code 2FA redefinido para "${targetUser.name}" (${targetUser.email})`,
      userOverride: currentUser,
    });

    revalidatePath('/configuracoes/usuarios');
    return { success: true };
  } catch (err: unknown) {
    console.error('Erro em resetUser2FA:', err);
    return { error: err instanceof Error ? err.message : 'Não foi possível redefinir o QR Code 2FA.' };
  }
}

export async function bulkToggleUsers2FA(enable: boolean) {
  try {
    const currentUser = await requireRole('ADMIN', 'MASTER');

    let affectedCount = 0;
    if (enable) {
      affectedCount = await prisma.$executeRawUnsafe(
        `
        UPDATE public."User"
        SET "totpRequired" = true,
            "totpSecret" = CASE WHEN "totpEnabled" = true THEN "totpSecret" ELSE NULL END,
            "updatedAt" = NOW()
        WHERE "tenantId" = $1
          AND role != 'MASTER'
          AND (role != 'ADMIN' OR $2 = 'MASTER' OR id = $3)
          AND email != 'admin@fiorix.com.br';
      `,
        currentUser.tenantId,
        currentUser.role,
        currentUser.id
      );
    } else {
      affectedCount = await prisma.$executeRawUnsafe(
        `
        UPDATE public."User"
        SET "totpRequired" = false,
            "totpEnabled" = false,
            "totpSecret" = NULL,
            "totpVerifiedAt" = NULL,
            "updatedAt" = NOW()
        WHERE "tenantId" = $1
          AND role != 'MASTER'
          AND (role != 'ADMIN' OR $2 = 'MASTER' OR id = $3)
          AND email != 'admin@fiorix.com.br';
      `,
        currentUser.tenantId,
        currentUser.role,
        currentUser.id
      );
    }

    await recordAuditLog({
      modulo: 'USUARIOS',
      acao: 'ALTERACAO',
      registroDescricao: `Duplo fator (2FA) ${enable ? 'ATIVADO EM MASSA' : 'DESATIVADO EM MASSA'} (${affectedCount} usuários)`,
      detalhes: { enable, affectedCount },
      userOverride: currentUser,
    });

    revalidatePath('/configuracoes/usuarios');
    revalidatePath('/sistema/pessoas');
    return { success: true, affectedCount };
  } catch (err: unknown) {
    console.error('Erro em bulkToggleUsers2FA:', err);
    return { error: err instanceof Error ? err.message : 'Não foi possível alterar o 2FA em massa.' };
  }
}
