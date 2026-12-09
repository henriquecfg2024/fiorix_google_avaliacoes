import { randomUUID } from 'node:crypto';
import { prisma } from '@/lib/prisma';

interface VerifiedMemorySeed {
  matriculas: number[];
  carFederal: string;
  sicarEstadual: string;
  codSncr?: string | null;
  nomeImovel?: string | null;
  areaTotalM2?: number | null;
}

const VERIFIED_GPKG_SEEDS: VerifiedMemorySeed[] = [
  {
    matriculas: [237997, 237998, 252162, 252163],
    carFederal: 'SP-3550308-F9E2C6E4D8F14FA894A9FABFBE169116',
    sicarEstadual: '35503080341466',
    nomeImovel: 'Sítio Paiolzinho',
    areaTotalM2: 197164,
  },
  {
    matriculas: [123039, 261602, 266266, 201742, 268925],
    carFederal: 'SP-3550308-C135C799B7F3480EBC471AA5146E9B92',
    sicarEstadual: '35503080318542',
    codSncr: '638.358.011.487-1',
    nomeImovel: 'Av. Jacu Pêssego',
  },
  {
    matriculas: [12406, 12407],
    carFederal: 'SP-3550308-BC4CEF9641514999B8E02773AA607798',
    sicarEstadual: '35503080237366',
  },
  {
    matriculas: [28211],
    carFederal: 'SP-3550308-B748049C88E64E7EA953E0ADCF56071D',
    sicarEstadual: '35503080237365',
  },
];

async function main() {
  const tenants = await prisma.mapaRegistralCompetencia.findMany({
    distinct: ['tenantId'],
    select: { tenantId: true },
  });
  const tenantIds = tenants.map((t) => t.tenantId);
  if (tenantIds.length === 0) {
    console.log('Nenhum tenant com Mapa Registral encontrado.');
    return;
  }

  let upserted = 0;
  for (const tenantId of tenantIds) {
    for (const seed of VERIFIED_GPKG_SEEDS) {
      for (const matricula of seed.matriculas) {
        const existing = await prisma.mapaRegistralCadastroImovel.findUnique({
          where: { tenantId_matricula: { tenantId, matricula } },
        });
        if (existing?.carFederal && existing.atualizadoPorNome !== 'AUDITORIA_GPKG_VERIFICADA') {
          continue;
        }
        await prisma.mapaRegistralCadastroImovel.upsert({
          where: { tenantId_matricula: { tenantId, matricula } },
          create: {
            id: randomUUID(),
            tenantId,
            matricula,
            naturezaConfirmada: 'RURAL',
            carFederal: seed.carFederal,
            sicarEstadual: seed.sicarEstadual,
            codSncr: seed.codSncr ?? null,
            nomeImovel: seed.nomeImovel ?? null,
            areaTotalM2: seed.areaTotalM2 ?? null,
            atualizadoPorNome: 'AUDITORIA_GPKG_VERIFICADA',
          },
          update: {
            carFederal: seed.carFederal,
            sicarEstadual: seed.sicarEstadual,
            ...(seed.codSncr ? { codSncr: seed.codSncr } : {}),
            ...(seed.nomeImovel ? { nomeImovel: seed.nomeImovel } : {}),
            ...(seed.areaTotalM2 ? { areaTotalM2: seed.areaTotalM2 } : {}),
            atualizadoPorNome: 'AUDITORIA_GPKG_VERIFICADA',
          },
        });
        upserted += 1;
      }
    }
  }

  console.log(`SEED_MEMORIA_GPKG_OK: ${upserted} registros garantidos para ${tenantIds.join(', ')}`);
}

main()
  .catch((err) => {
    console.error('SEED_MEMORIA_GPKG_ERR:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
