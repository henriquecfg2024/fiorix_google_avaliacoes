import { prisma } from '../../src/lib/prisma';
import { computeTemaContentHash } from '../../src/lib/aprenda-mais/revisao';
import { generateHash } from '../../src/lib/security/hash';

interface CliOptions {
  status: 'EM_REVISAO' | 'PUBLICADO';
  revisorEmail: string | null;
}

function parseCliArgs(argv: string[]): CliOptions {
  let status: 'EM_REVISAO' | 'PUBLICADO' = 'EM_REVISAO';
  let revisorEmail: string | null = null;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--status' && argv[i + 1]) {
      const val = argv[i + 1].toUpperCase();
      if (val === 'EM_REVISAO' || val === 'PUBLICADO') {
        status = val;
      } else {
        throw new Error(`Status inválido para --status: ${argv[i + 1]}`);
      }
      i += 1;
    } else if (arg === '--revisor' && argv[i + 1]) {
      revisorEmail = argv[i + 1].trim().toLowerCase();
      i += 1;
    }
  }

  return { status, revisorEmail };
}

const NORMAS_METADADOS = [
  {
    tipo: 'EC',
    numero: '132',
    ano: 2023,
    orgao: 'Congresso Nacional',
    esfera: 'FEDERAL',
    titulo: 'Emenda Constitucional nº 132/2023',
    ementa:
      'Altera o Sistema Tributário Nacional e institui o IBS, a CBS e as regras constitucionais de transição (2026–2033).',
    dataPublicacao: new Date('2023-12-21T00:00:00.000Z'),
    fonteUrl: 'https://www.planalto.gov.br/ccivil_03/constituicao/emendas/emc/emc132.htm',
  },
  {
    tipo: 'LC',
    numero: '214',
    ano: 2025,
    orgao: 'Presidência da República',
    esfera: 'FEDERAL',
    titulo: 'Lei Complementar nº 214/2025',
    ementa:
      'Institui o IBS, a CBS e o Imposto Seletivo; trata de base de cálculo, não cumulatividade, créditos e split payment gradual.',
    dataPublicacao: new Date('2025-01-16T00:00:00.000Z'),
    fonteUrl: 'https://www.planalto.gov.br/ccivil_03/leis/lcp/lcp214.htm',
  },
  {
    tipo: 'LEI_SP',
    numero: '11.331',
    ano: 2002,
    orgao: 'ALESP',
    esfera: 'ESTADUAL',
    titulo: 'Lei Estadual SP nº 11.331/2002',
    ementa:
      'Dispõe sobre os emolumentos relativos aos atos praticados pelos serviços notariais e de registro no Estado de São Paulo (rateio e critério de arredondamento).',
    dataPublicacao: new Date('2002-12-26T00:00:00.000Z'),
    fonteUrl: 'https://www.al.sp.gov.br/repositorio/legislacao/lei/2002/lei-11331-26.12.2002.html',
  },
] as const;

const MODULOS_TEMA_1 = [
  {
    chave: 'M1',
    ordem: 1,
    titulo: '1. Segregação da Tabela SP & Padronização 2027',
    conteudoMd: [
      '# Segregação da Tabela Paulista & Base de Cálculo',
      '',
      'As serventias paulistas recebem guias com repasses legais embutidos (Lei Estadual SP nº 11.331/2002, art. 19).',
      '',
      '## Ordem padronizada das colunas em 2027 (Comunicado ANOREG/SP 11/12/2026)',
      '- Registrador / Tabelião (receita própria da serventia)',
      '- Estado',
      '- Secretaria da Fazenda',
      '- Tribunal de Justiça',
      '- Ministério Público',
      '- Fundo do Registro Civil',
      '- Santa Casa',
      '- Município (denominação em substituição a ISS; não integra base IBS/CBS)',
      '- IBS',
      '- CBS',
      '- Total',
      '',
      '## Cenários de base comparados no Simulador',
      '- **Tabela SP exceto Município (padrão Comunicado 11/12/2026):** IBS/CBS sobre todas as rubricas da tabela, exceto Município.',
      '- **Base Líquida (tese setorial):** incidência apenas sobre a parcela própria do Registrador (**A_VALIDAR**).',
      '- **Base Bruta:** incidência sobre o total da guia (análise conservadora de risco).',
      '',
      '> Atenção: segundo comunicado conjunto de 11/12/2026, está prevista tabela eletrônica provisória para 01/01 a 07/01/2027 e nova tabela com UFESP 2027 a partir de 08/01/2027, aguardando layouts do DICOGE/TJSP para transmissão a partir de 02/01/2027 (**A_VALIDAR**).',
      '',
      '## Arredondamento padrão',
      '- Na 3ª casa decimal após a vírgula, dígito `0..5` arredonda para menos e `6..9` arredonda para mais (§ 1º do art. 6º da Lei Estadual SP nº 11.331/2002 por analogia). Quando o resultado de IBS ficar abaixo de R$ 0,01 com 3ª casa `≤ 5`, arredonda para R$ 0,00.',
    ].join('\n'),
  },
  {
    chave: 'M2',
    ordem: 2,
    titulo: '2. Depósito Prévio, Prenotação e Devoluções',
    conteudoMd: [
      '# Depósito Prévio, Prenotação e Notas Devolutivas',
      '',
      'O momento exato do fato gerador sobre depósito prévio permanece configurável ("no pagamento" ou "na prática do ato") até validação normativa definitiva (**A_VALIDAR**).',
      '',
      '1. **Entrada e prenotação:** contabilizar o depósito prévio como adiantamento (passivo — valores de clientes), nunca como receita definitiva.',
      '2. **Qualificação registral:** análise dentro do prazo regulamentar da serventia.',
      '3. **Registro praticado:** reconhecer a receita, emitir a NFS-e com destaque de IBS/CBS e conciliar depósito × valor final do ato (cobrar complemento ou restituir saldo).',
      '4. **Nota devolutiva (sem registro):** como em jan/2027 **não há split payment**, nada foi retido no pagamento. Sem ato praticado e sem NFS-e, restitua o depósito integral ao apresentante (descontados eventuais atos efetivamente praticados). Se a NFS-e já tiver sido emitida, proceda ao cancelamento/ajuste do documento fiscal e da apuração (**A_VALIDAR**).',
      '5. **Emissão de NFS-e na Capital:** aguarda resposta oficial à consulta formulada à Secretaria Municipal da Fazenda de São Paulo em 09/12/2026 sobre vinculação ao CNPJ técnico (**A_VALIDAR**).',
    ].join('\n'),
  },
  {
    chave: 'M3',
    ordem: 3,
    titulo: '3. Recolhimento por Apuração & Conciliação Bancária',
    conteudoMd: [
      '# Recolhimento por Apuração (Sem Split Payment em Jan/2027)',
      '',
      '> Em janeiro/2027 o split payment **não é obrigatório**: a guia é recebida integralmente na serventia. O IBS/CBS destacado na NFS-e vai para uma **Provisão** e é recolhido pelo Oficial na apuração (débitos − créditos).',
      '',
      '| Destino financeiro | O que entra | Conciliação |',
      '| --- | --- | --- |',
      '| 1. Provisão de IBS/CBS | CBS e IBS destacados nas NFS-e emitidas | Soma dos débitos − créditos apropriados = saldo a recolher |',
      '| 2. Conta Custódia (Repasses SP) | Estado, SEFAZ, TJ, MP, Reg. Civil, Santa Casa e Município | Guias por destinatário e prazos legais |',
      '| 3. Conta Movimento (Serventia) | Parcela do Registrador (líquida do tributo se absorvido) | Livro-caixa × extrato bancário diário |',
      '',
      '## Checklist diário de fechamento',
      '- Conferir se recebido no dia = provisão IBS/CBS + repasses + receita do Oficial.',
      '- Garantir vínculo 1:1 entre pagamento recebido e NFS-e emitida.',
      '- Conferir cancelamentos e ajustes de NFS-e por notas devolutivas.',
    ].join('\n'),
  },
  {
    chave: 'M4',
    ordem: 4,
    titulo: '4. Créditos de Insumos',
    conteudoMd: [
      '# Créditos de Insumos na Apuração Mensal',
      '',
      'Os créditos de insumos **não alteram o valor de cada guia**, entrando exclusivamente no fechamento da **apuração mensal**.',
      '',
      '## Itens operacionais típicos em serventias',
      '- Softwares registrais, licenças, nuvem, data center e backup.',
      '- Papel de segurança, insumos de impressão, energia elétrica e telecomunicações.',
      '- Serviços essenciais de manutenção e segurança patrimonial.',
      '',
      '## Condição obrigatória',
      '- O aproveitamento do crédito depende da extinção do débito pelo fornecedor: guarde a nota fiscal com IBS/CBS destacados e o comprovante de pagamento.',
      '- Fornecedores do Simples Nacional limitam o crédito ao tributo efetivamente destacado conforme regime aplicável (**A_VALIDAR**).',
      '- Bens de uso e consumo pessoal não geram crédito.',
    ].join('\n'),
  },
] as const;

async function main() {
  if (process.env.ALLOW_APRENDA_MAIS_APPLY !== 'neon') {
    console.error('ABORTADO: execute via scripts/aprenda-mais/with-neon-env.ps1.');
    process.exit(1);
  }

  const cli = parseCliArgs(process.argv.slice(2));

  // 1) Upsert global norms (metadata-only, TEXTO vazio até Entrega 3, status A_VALIDAR)
  const normaByKey = new Map<string, string>();
  for (const n of NORMAS_METADADOS) {
    const hashConteudo = generateHash(`${n.tipo}:${n.numero}:${n.ano}:${n.orgao}:${n.ementa}`);
    const saved = await prisma.aprendaMaisNorma.upsert({
      where: {
        tipo_numero_ano_orgao: {
          tipo: n.tipo,
          numero: n.numero,
          ano: n.ano,
          orgao: n.orgao,
        },
      },
      update: {
        esfera: n.esfera,
        titulo: n.titulo,
        ementa: n.ementa,
        dataPublicacao: n.dataPublicacao,
        fonteUrl: n.fonteUrl,
        hashConteudo,
      },
      create: {
        tipo: n.tipo,
        numero: n.numero,
        ano: n.ano,
        orgao: n.orgao,
        esfera: n.esfera,
        titulo: n.titulo,
        ementa: n.ementa,
        dataPublicacao: n.dataPublicacao,
        fonteUrl: n.fonteUrl,
        hashConteudo,
        textoIntegral: '',
        status: 'A_VALIDAR',
      },
    });
    normaByKey.set(`${n.tipo}:${n.numero}`, saved.id);
  }

  const ec132Id = normaByKey.get('EC:132')!;
  const lc214Id = normaByKey.get('LC:214')!;
  const leiSpId = normaByKey.get('LEI_SP:11.331')!;

  // 2) Upsert Jan/2027 tax rates
  const vigenciaJan2027 = new Date('2027-01-01T00:00:00.000Z');
  const taxRatesSpec = [
    { tributo: 'CBS', aliquotaPpm: 104_000, fonteNormaId: lc214Id },
    { tributo: 'IBS_UF', aliquotaPpm: 500, fonteNormaId: ec132Id },
    { tributo: 'IBS_MUN', aliquotaPpm: 500, fonteNormaId: ec132Id },
  ] as const;

  for (const rate of taxRatesSpec) {
    await prisma.aprendaMaisTaxRate.upsert({
      where: {
        tributo_vigenciaInicio: {
          tributo: rate.tributo,
          vigenciaInicio: vigenciaJan2027,
        },
      },
      update: {
        aliquotaPpm: rate.aliquotaPpm,
        splitObrigatorio: false,
        fonteNormaId: rate.fonteNormaId,
      },
      create: {
        tributo: rate.tributo,
        aliquotaPpm: rate.aliquotaPpm,
        vigenciaInicio: vigenciaJan2027,
        splitObrigatorio: false,
        fonteNormaId: rate.fonteNormaId,
      },
    });
  }

  // 3) Resolve curator, tenant e departamento Financeiro
  const curator =
    (await prisma.user.findFirst({
      where: { email: 'admin.curador@7ri.local' },
      select: { id: true, tenantId: true, email: true },
    })) ??
    (await prisma.user.findFirst({
      where: { role: { in: ['MASTER', 'ADMIN'] } },
      orderBy: { createdAt: 'asc' },
      select: { id: true, tenantId: true, email: true },
    }));

  if (!curator) {
    throw new Error(
      'Nenhum usuário ADMIN/MASTER encontrado no Neon. Execute seed-neon-test-users.ts primeiro.'
    );
  }

  const deptRows = await prisma.$queryRaw<Array<{ id: string; nome: string }>>`
    SELECT id::text AS id, nome
    FROM public.fiorix_departamentos
    WHERE tenant_id = ${curator.tenantId}
      AND LOWER(TRIM(nome)) = 'financeiro'
      AND COALESCE(ativo, true) = true
    LIMIT 1
  `;

  const financeiroDept = deptRows[0] ?? null;
  const departamentoIds = financeiroDept ? [financeiroDept.id] : [];

  let revisadoPorId: string | null = null;
  let revisadoEm: Date | null = null;
  let publicadoPorId: string | null = null;
  let publicadoEm: Date | null = null;

  if (cli.status === 'PUBLICADO') {
    if (!cli.revisorEmail) {
      throw new Error('Uso com --status PUBLICADO exige --revisor <email>.');
    }
    const revisor = await prisma.user.findFirst({
      where: {
        tenantId: curator.tenantId,
        email: cli.revisorEmail,
        role: { in: ['ADMIN', 'MASTER'] },
      },
      select: { id: true, email: true },
    });
    if (!revisor) {
      throw new Error(`Revisor ADMIN/MASTER não encontrado neste tenant: ${cli.revisorEmail}`);
    }
    if (revisor.id === curator.id) {
      throw new Error('O revisor deve ser diferente do curador do tema.');
    }
    revisadoPorId = revisor.id;
    revisadoEm = new Date();
    publicadoPorId = revisor.id;
    publicadoEm = new Date();
  }

  const destaques = [
    'CBS 10,4% devida: referência de 10,5% (A_VALIDAR) menos 0,1 p.p. de transição em 2027–2028.',
    'IBS 0,1% em 2027–2028: 0,05% estadual + 0,05% municipal.',
    'Sem split payment em jan/2027: recebimento integral da guia e recolhimento por apuração.',
    'NFS-e com destaque de IBS/CBS e consulta sobre CNPJ técnico na Capital (A_VALIDAR).',
    'ISS / rubrica Município mantido integralmente em 2027 (não integra base IBS/CBS).',
    'Créditos de insumos na apuração mensal mediante guarda de nota fiscal e comprovante.',
  ];

  const faqs = [
    {
      slug: 'estorno-nota-devolutiva',
      pergunta: 'Como funciona o estorno quando o título é devolvido com nota devolutiva?',
      palavrasChave: ['estorno', 'devolvido', 'devolutiva', 'restituicao', 'devolucao'],
      resumoPratico: [
        'Em jan/2027 não há split payment: nada é retido automaticamente no pagamento.',
        'Sem ato praticado e sem NFS-e emitida, restitua o depósito prévio ao apresentante.',
        'Se a NFS-e já tiver sido emitida, cancele ou ajuste o documento fiscal e o débito na apuração (A_VALIDAR).',
      ],
      normaIds: [lc214Id],
      exemploTipo: 'ESTORNO',
    },
    {
      slug: 'split-payment-jan-2027',
      pergunta: 'Existe split payment obrigatório em janeiro de 2027?',
      palavrasChave: ['split', 'retencao', 'retido', 'pix', 'boleto', 'liquidacao'],
      resumoPratico: [
        'Não há split payment obrigatório em janeiro de 2027.',
        'A guia é recebida integralmente; o IBS/CBS destacado na NFS-e vai para provisão.',
        'O saldo (débitos menos créditos) é recolhido pelo Oficial na apuração do período.',
      ],
      normaIds: [lc214Id],
      exemploTipo: 'SPLIT',
    },
    {
      slug: 'base-calculo-repasses-sp',
      pergunta: 'Qual a base de cálculo entre parcela do Oficial e repasses da Tabela SP?',
      palavrasChave: ['base', 'repasse', 'segrega', 'tabela', '11.331', 'calculo'],
      resumoPratico: [
        'Pelo comunicado ANOREG/SP de 11/12/2026, a base padrão exclui apenas a coluna Município (ISS).',
        'A tese setorial de base líquida considera apenas a parcela própria do Registrador (A_VALIDAR).',
        'Use o simulador para comparar Tabela SP exceto Município, Líquida Oficial e Bruta Total.',
      ],
      normaIds: [leiSpId, lc214Id],
      exemploTipo: 'BASE',
    },
    {
      slug: 'creditos-insumos-cbs',
      pergunta: 'Como aproveitar créditos de insumos na apuração mensal?',
      palavrasChave: ['credito', 'insumo', 'simples', '10,4', 'abater', 'fornecedor'],
      resumoPratico: [
        'Guarde a nota fiscal com destaque de IBS/CBS e o comprovante de pagamento ao fornecedor.',
        'Os créditos entram na apuração mensal e não alteram o valor cobrado na guia.',
        'Em fornecedores do Simples Nacional, observe o limite informado no documento.',
      ],
      normaIds: [lc214Id],
      exemploTipo: 'CREDITOS',
    },
    {
      slug: 'deposito-previo-conciliacao',
      pergunta: 'Como conciliar depósito prévio recebido na prenotação?',
      palavrasChave: ['deposito', 'prenotacao', 'concilia', 'adiantamento'],
      resumoPratico: [
        'Na prenotação, registre o depósito prévio no passivo (adiantamento de clientes).',
        'Na prática do ato, emita a NFS-e e concilie valor final vs. depósito.',
        'Cobre complemento ou restitua o saldo remanescente documentado.',
      ],
      normaIds: [leiSpId],
      exemploTipo: 'DEPOSITO',
    },
    {
      slug: 'aliquotas-referencia-2027',
      pergunta: 'Quais alíquotas de CBS e IBS vigem em janeiro de 2027?',
      palavrasChave: ['aliquota', '2027', '10,4', '10,5', 'ibs', 'cbs'],
      resumoPratico: [
        'CBS efetiva de referência considerada para simulação: 10,4% (A_VALIDAR conforme norma definitiva).',
        'IBS estadual 0,05% + IBS municipal 0,05% (total 0,1%).',
        'ISS / rubrica Município integralmente mantido em 2027.',
      ],
      normaIds: [ec132Id, lc214Id],
      exemploTipo: 'ALIQUOTA',
    },
    {
      slug: 'arredondamento-tabela-11-12-2026',
      pergunta: 'Como funciona o arredondamento e a exclusão do Município no comunicado de 11/12/2026?',
      palavrasChave: ['11/12/2026', 'arredondamento', 'municipio', 'terceira', 'casa', 'anoreg'],
      resumoPratico: [
        'Aplica-se o critério do § 1º do art. 6º da Lei Estadual SP nº 11.331/2002 na 3ª casa decimal: ≤ 5 para menos, ≥ 6 para mais.',
        'Exemplo oficial: R$ 2,34556 → R$ 2,34; R$ 2,34656 → R$ 2,35.',
        'A coluna Município (antigo ISS) não compõe a base de incidência de IBS/CBS.',
      ],
      normaIds: [leiSpId, lc214Id],
      exemploTipo: 'TABELA_11_12_2026',
    },
  ];

  const dataEfeitoStr = '2027-01-01';
  const titulo = 'Reforma Tributária — Jan/2027 (fase de adaptação)';
  const resumo =
    'Regras práticas de adaptação fiscal para jan/2027 no 7º RI: CBS 10,4%, IBS 0,1%, recolhimento por apuração sem split payment, padronização da Tabela Paulista 2027 (Comunicado ANOREG/SP 11/12/2026) e Simulador Fiscal integrado.';
  const slug = 'reforma-tributaria-jan-2027';

  const hashConteudo = computeTemaContentHash({
    titulo,
    resumo,
    categoria: 'FISCAL',
    impacto: 'ALTO',
    departamentoIds,
    dataEfeito: dataEfeitoStr,
    exigeCiencia: true,
    ferramentas: ['SIMULADOR_FISCAL_7RI'],
    destaques,
    modulos: MODULOS_TEMA_1.map((m) => ({
      chave: m.chave,
      ordem: m.ordem,
      titulo: m.titulo,
      conteudoMd: m.conteudoMd,
    })),
    faqs: faqs.map((f) => ({
      slug: f.slug,
      pergunta: f.pergunta,
      palavrasChave: f.palavrasChave,
      resumoPratico: f.resumoPratico,
      normaIds: f.normaIds,
      exemploTipo: f.exemploTipo,
    })),
  });

  const existingTema = await prisma.aprendaMaisTema.findUnique({
    where: {
      tenantId_slug: {
        tenantId: curator.tenantId,
        slug,
      },
    },
    select: { id: true, versao: true },
  });

  const temaId = await prisma.$transaction(async (tx) => {
    if (existingTema) {
      await tx.aprendaMaisModulo.deleteMany({ where: { temaId: existingTema.id } });
      await tx.aprendaMaisFaq.deleteMany({ where: { temaId: existingTema.id } });
      await tx.aprendaMaisTemaNorma.deleteMany({ where: { temaId: existingTema.id } });

      const updated = await tx.aprendaMaisTema.update({
        where: { id: existingTema.id },
        data: {
          titulo,
          resumo,
          categoria: 'FISCAL',
          impacto: 'ALTO',
          departamentoIds,
          dataEfeito: new Date(`${dataEfeitoStr}T00:00:00.000Z`),
          status: cli.status,
          hashConteudo,
          exigeCiencia: true,
          curadorId: curator.id,
          ultimoEditorId: curator.id,
          revisadoPorId,
          revisadoEm,
          revisaoHash: revisadoPorId ? hashConteudo : null,
          publicadoPorId,
          publicadoEm,
          ferramentas: ['SIMULADOR_FISCAL_7RI'],
          destaques,
          modulos: { create: [...MODULOS_TEMA_1] },
          faqs: { create: faqs },
          normas: {
            create: [
              { normaId: ec132Id, modulosChave: ['M1', 'M3'] },
              { normaId: lc214Id, modulosChave: ['M1', 'M2', 'M3', 'M4'] },
              { normaId: leiSpId, modulosChave: ['M1'] },
            ],
          },
        },
        select: { id: true },
      });
      return updated.id;
    }

    const created = await tx.aprendaMaisTema.create({
      data: {
        tenantId: curator.tenantId,
        slug,
        titulo,
        resumo,
        categoria: 'FISCAL',
        impacto: 'ALTO',
        departamentoIds,
        dataEfeito: new Date(`${dataEfeitoStr}T00:00:00.000Z`),
        status: cli.status,
        versao: 1,
        hashConteudo,
        exigeCiencia: true,
        curadorId: curator.id,
        ultimoEditorId: curator.id,
        revisadoPorId,
        revisadoEm,
        revisaoHash: revisadoPorId ? hashConteudo : null,
        publicadoPorId,
        publicadoEm,
        ferramentas: ['SIMULADOR_FISCAL_7RI'],
        destaques,
        modulos: { create: [...MODULOS_TEMA_1] },
        faqs: { create: faqs },
        normas: {
          create: [
            { normaId: ec132Id, modulosChave: ['M1', 'M3'] },
            { normaId: lc214Id, modulosChave: ['M1', 'M2', 'M3', 'M4'] },
            { normaId: leiSpId, modulosChave: ['M1'] },
          ],
        },
      },
      select: { id: true },
    });
    return created.id;
  });

  console.log(
    JSON.stringify(
      {
        status: 'OK',
        temaId,
        slug,
        temaStatus: cli.status,
        tenantId: curator.tenantId,
        financeiroDepartamentoEncontrado: Boolean(financeiroDept),
        financeiroDepartamentoId: financeiroDept?.id ?? null,
        normasMetadados: NORMAS_METADADOS.length,
        modulos: MODULOS_TEMA_1.length,
        faqs: faqs.length,
        taxRates: taxRatesSpec.length,
      },
      null,
      2
    )
  );
}

main()
  .catch((err) => {
    console.error('SEED_TEMA_ERROR:', err instanceof Error ? err.message : String(err));
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
