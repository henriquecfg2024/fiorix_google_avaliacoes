import { prisma } from '../../src/lib/prisma';

async function main() {
  if (process.env.ALLOW_APRENDA_MAIS_APPLY !== 'neon') {
    console.error('ABORTADO: execute via scripts/aprenda-mais/with-neon-env.ps1.');
    process.exit(1);
  }

  const [roleRow] = await prisma.$queryRawUnsafe<Array<{ exists: boolean }>>(
    `SELECT EXISTS (
       SELECT 1
       FROM pg_type t
       JOIN pg_namespace n ON n.oid = t.typnamespace
       WHERE n.nspname = 'public' AND t.typname = 'Role' AND t.typtype = 'e'
     ) AS exists`
  );

  const [finRow] = await prisma.$queryRawUnsafe<Array<{ exists: boolean }>>(
    `SELECT EXISTS (
       SELECT 1
       FROM pg_enum e
       JOIN pg_type t ON t.oid = e.enumtypid
       JOIN pg_namespace n ON n.oid = t.typnamespace
       WHERE n.nspname = 'public' AND t.typname = 'Role' AND e.enumlabel = 'FINANCEIRO'
     ) AS exists`
  );

  const tablesRows = await prisma.$queryRawUnsafe<Array<{ tablename: string }>>(
    `SELECT tablename
     FROM pg_tables
     WHERE schemaname = 'public'
       AND tablename IN ('User', 'Tenant', 'fiorix_departamentos')`
  );
  const existing = new Set(tablesRows.map((r) => r.tablename));

  const aprendaRows = await prisma.$queryRawUnsafe<Array<{ tablename: string }>>(
    `SELECT tablename
     FROM pg_tables
     WHERE schemaname = 'public'
       AND tablename LIKE 'fiorix_aprenda_mais_%'
     ORDER BY tablename`
  );

  const rolesRows = await prisma.$queryRawUnsafe<Array<{ rolname: string }>>(
    `SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated') ORDER BY rolname`
  );

  const [dbRow] = await prisma.$queryRawUnsafe<Array<{ db: string }>>(
    `SELECT current_database() AS db`
  );

  const userCols = await prisma.$queryRawUnsafe<Array<{ column_name: string }>>(
    `SELECT column_name
     FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'User'
     ORDER BY ordinal_position`
  );

  const allTables = await prisma.$queryRawUnsafe<Array<{ tablename: string }>>(
    `SELECT tablename
     FROM pg_tables
     WHERE schemaname = 'public'
     ORDER BY tablename`
  );

  let departamentosCount = 0;
  let financeiroDepartamentoExists = false;
  if (existing.has('fiorix_departamentos')) {
    const [depStats] = await prisma.$queryRawUnsafe<Array<{ total: number; has_fin: boolean }>>(
      `SELECT
         COUNT(*)::int AS total,
         BOOL_OR(LOWER(TRIM(nome)) = 'financeiro' AND COALESCE(ativo, true)) AS has_fin
       FROM public.fiorix_departamentos`
    );
    departamentosCount = Number(depStats?.total ?? 0);
    financeiroDepartamentoExists = Boolean(depStats?.has_fin);
  }

  console.log(
    JSON.stringify(
      {
        database: dbRow?.db ?? null,
        enumRoleExists: Boolean(roleRow?.exists),
        enumRoleHasFinanceiro: Boolean(finRow?.exists),
        userTableExists: existing.has('User'),
        tenantTableExists: existing.has('Tenant'),
        departamentosTableExists: existing.has('fiorix_departamentos'),
        departamentosCount,
        financeiroDepartamentoExists,
        aprendaMaisTablesCount: aprendaRows.length,
        aprendaMaisTables: aprendaRows.map((r) => r.tablename),
        agendaTables: allTables
          .map((r) => r.tablename)
          .filter((t) => t.startsWith('agenda_') || t.startsWith('Agenda')),
        supabaseRolesPresent: rolesRows.map((r) => r.rolname),
        userColumns: userCols.map((c) => c.column_name),
        publicTablesCount: allTables.length,
      },
      null,
      2
    )
  );
}

main()
  .catch((err) => {
    console.error('CHECK_NEON_ERROR:', err instanceof Error ? err.message : String(err));
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
