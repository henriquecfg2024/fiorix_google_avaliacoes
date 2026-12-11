import bcrypt from 'bcryptjs';
import { prisma } from '../../src/lib/prisma';

const TEST_USERS = [
  {
    email: 'master.teste@7ri.local',
    name: 'Master Teste (Neon)',
    role: 'MASTER' as const,
    departamento: 'Administração',
    cargo: 'Administrador Master',
  },
  {
    email: 'financeiro.teste@7ri.local',
    name: 'Financeiro Teste (Neon)',
    role: 'FINANCEIRO' as const,
    departamento: 'Financeiro',
    cargo: 'Analista Financeiro',
  },
  {
    email: 'colaborador.teste@7ri.local',
    name: 'Colaborador Registro (Neon)',
    role: 'COLABORADOR' as const,
    departamento: 'Registro',
    cargo: 'Escrevente',
  },
  {
    email: 'admin.curador@7ri.local',
    name: 'Admin Curador (Neon)',
    role: 'ADMIN' as const,
    departamento: 'Financeiro',
    cargo: 'Curador Aprenda Mais',
  },
  {
    email: 'admin.revisor@7ri.local',
    name: 'Admin Revisor (Neon)',
    role: 'ADMIN' as const,
    departamento: 'Administração',
    cargo: 'Revisor Normativo',
  },
  {
    email: 'visitante.teste@7ri.local',
    name: 'Visitante Teste (Neon)',
    role: 'VISITANTE' as const,
    departamento: null,
    cargo: 'Visitante',
  },
] as const;

async function main() {
  if (process.env.ALLOW_APRENDA_MAIS_APPLY !== 'neon') {
    console.error('ABORTADO: execute via scripts/aprenda-mais/with-neon-env.ps1.');
    process.exit(1);
  }

  const rawPassword = (process.env.NEON_TEST_USER_PASSWORD ?? '').trim();
  if (rawPassword.length < 8) {
    console.error(
      'ABORTADO: defina NEON_TEST_USER_PASSWORD (mínimo 8 caracteres) no ambiente do processo.'
    );
    process.exit(1);
  }

  let tenant = await prisma.tenant.findFirst({
    orderBy: { createdAt: 'asc' },
    select: { id: true, name: true, slug: true },
  });

  if (!tenant) {
    tenant = await prisma.tenant.create({
      data: {
        name: '7º Oficial de Registro de Imóveis (Neon Teste)',
        slug: '7ri-neon-teste',
        cidade: 'São Paulo',
        estado: 'SP',
      },
      select: { id: true, name: true, slug: true },
    });
  }

  const passwordHash = await bcrypt.hash(rawPassword, 10);

  for (const spec of TEST_USERS) {
    await prisma.user.upsert({
      where: { email: spec.email },
      update: {
        name: spec.name,
        passwordHash,
        role: spec.role,
        tenantId: tenant.id,
        departamento: spec.departamento,
        cargo: spec.cargo,
      },
      create: {
        email: spec.email,
        name: spec.name,
        passwordHash,
        role: spec.role,
        tenantId: tenant.id,
        departamento: spec.departamento,
        cargo: spec.cargo,
      },
    });
  }

  try {
    for (const readerRole of ['COLABORADOR', 'USER', 'RH']) {
      await prisma.$executeRawUnsafe(
        `INSERT INTO public.fiorix_nav_role_rules (tenant_id, role, item_id, visible, updated_by)
         VALUES ($1, $2, 'aprenda_mais_hub', true, 'seed-neon-test-users')
         ON CONFLICT (tenant_id, role, item_id)
         DO UPDATE SET visible = true, updated_at = NOW(), updated_by = 'seed-neon-test-users'`,
        tenant.id,
        readerRole
      );
    }
    for (const agendaRole of ['FINANCEIRO', 'COLABORADOR']) {
      for (const itemId of ['agenda_minha', 'agenda_calendario']) {
        await prisma.$executeRawUnsafe(
          `INSERT INTO public.fiorix_nav_role_rules (tenant_id, role, item_id, visible, updated_by)
           VALUES ($1, $2, $3, true, 'seed-neon-test-users')
           ON CONFLICT (tenant_id, role, item_id)
           DO UPDATE SET visible = true, updated_at = NOW(), updated_by = 'seed-neon-test-users'`,
          tenant.id,
          agendaRole,
          itemId
        );
      }
    }
  } catch {
    // Tabela fiorix_nav_role_rules pode não existir em instâncias mínimas
  }

  console.log(
    JSON.stringify(
      {
        status: 'OK',
        tenantId: tenant.id,
        tenantName: tenant.name,
        upsertedUsers: TEST_USERS.map((u) => ({
          email: u.email,
          role: u.role,
          departamento: u.departamento,
        })),
      },
      null,
      2
    )
  );
}

main()
  .catch((err) => {
    console.error('SEED_USERS_ERROR:', err instanceof Error ? err.message : String(err));
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
