import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as XLSX from 'xlsx';

const mocks = vi.hoisted(() => ({
  requireAuth: vi.fn(),
  isRouteAllowedForUser: vi.fn(),
  getAllowedNavItemsForUser: vi.fn(),
  isNavPermissionsFeatureEnabled: vi.fn(() => true),
  isSameOriginRequest: vi.fn(() => true),
  resolveEffectiveDocumentConnector: vi.fn(),
  createJob: vi.fn(),
  readSearch: vi.fn(),
  recordAuditLog: vi.fn(),
  prisma: {
    fiorixReurbRegularizacao: {
      findMany: vi.fn(),
      findUnique: vi.fn(),
      upsert: vi.fn(),
      updateMany: vi.fn(),
    },
    fiorixReurbDerivada: {
      deleteMany: vi.fn(),
      createMany: vi.fn(),
    },
    fiorixReurbPendencia: {
      deleteMany: vi.fn(),
      createMany: vi.fn(),
    },
    fiorixReurbExportacao: {
      create: vi.fn(),
      findMany: vi.fn(),
      findFirst: vi.fn(),
      update: vi.fn(),
    },
    $transaction: vi.fn(),
  },
}));

vi.mock('@/lib/auth-helpers', () => ({
  requireAuth: mocks.requireAuth,
}));

vi.mock('@/lib/nav-permissions/service', () => ({
  isRouteAllowedForUser: mocks.isRouteAllowedForUser,
  getAllowedNavItemsForUser: mocks.getAllowedNavItemsForUser,
  isNavPermissionsFeatureEnabled: mocks.isNavPermissionsFeatureEnabled,
}));

vi.mock('@/lib/documental/origin', () => ({
  isSameOriginRequest: mocks.isSameOriginRequest,
}));

vi.mock('@/lib/connector/ha-manager', () => ({
  resolveEffectiveDocumentConnector: mocks.resolveEffectiveDocumentConnector,
}));

vi.mock('@/lib/documental/store', () => ({
  createJob: mocks.createJob,
  readSearch: mocks.readSearch,
}));

vi.mock('@/lib/audit', () => ({
  recordAuditLog: mocks.recordAuditLog,
}));

vi.mock('@/lib/prisma', () => ({
  prisma: mocks.prisma,
}));

import { getDemoReurbRegularizacoes } from '@/lib/reurb/demo-fixtures';
import {
  construirJsonImportacaoOnr,
  validarRegularizacaoParaOnr,
} from '@/lib/reurb/onr-exporter';
import {
  calcularFaixaAnualReurb,
  calcularPainelReurb,
  filtrarProcessosReurb,
  hojeIsoSaoPaulo,
  isRegularizacaoAptaAtual,
  montarRelatoriosReurb,
  sanitizarDetalheRegularizacaoParaPerfil,
} from '@/lib/reurb/query-service';
import { gerarBufferExcelReurb, sanitizeSpreadsheetCell } from '@/lib/reurb/excel-export';
import {
  ReurbAccessError,
  requireReurbAccess,
  requireReurbConfirmImportAccess,
  requireReurbExportAccess,
} from '@/lib/reurb/permissions';
import {
  confirmarImportacaoOnrReurb,
  executarGeracaoJsonReurb,
} from '@/lib/reurb/export-service';
import {
  agruparPendenciasModal,
  descricaoMesFaixaAnualReurb,
  escapePrintHtml,
  estiloPillFaixaAnualReurb,
  filtrarPendenciasRelatorio,
  filtrarProcessosPainel,
  formatarPeriodoLabel,
  gerarHtmlComprovanteExportacaoReurb,
  gerarHtmlImpressaoPainel,
  hasActivePainelFilters,
  INITIAL_PAINEL_COLUMN_FILTERS,
  isExportacaoElegivelComprovante,
  labelFaixaAnualReurbStatus,
  labelStatusImportacaoOnr,
  labelTipoLocalizacao,
} from '@/components/reurb/reurb-ui-helpers';

function makeDbRowFromDto(reg: ReturnType<typeof getDemoReurbRegularizacoes>[number], idOverride?: string) {
  return {
    id: idOverride || reg.id.replace('demo-reurb-', 'db-reurb-'),
    tenantId: 'tenant-1',
    recordKey: reg.recordKey,
    prenotacao: reg.prenotacao,
    matricula: reg.matricula,
    complMatricula: reg.complMatricula,
    protocolo: reg.protocolo,
    empreendimento: reg.empreendimento,
    empreendimentoFonte: reg.empreendimentoFonte,
    empreendimentoTrechoOcr: reg.empreendimentoTrechoOcr,
    negId: reg.negId,
    classificacaoFinal: reg.classificacaoFinal,
    modalidade: reg.modalidade,
    tipoInteresse: reg.tipoInteresse,
    dataRegistro: reg.dataRegistro ? new Date(`${reg.dataRegistro}T00:00:00Z`) : null,
    dataPrenotacao: reg.dataPrenotacao ? new Date(`${reg.dataPrenotacao}T00:00:00Z`) : null,
    municipio: reg.municipio,
    distrito: reg.distrito,
    subdistrito: reg.subdistrito,
    bairro: reg.bairro,
    bairroSugerido: reg.bairroSugerido,
    tipoLocalizacao: reg.tipoLocalizacao,
    quantidadeUnidades: reg.quantidadeUnidades,
    qtdDerivadasLista: reg.qtdDerivadasLista,
    qtdAreasPublicasExcluidas: reg.qtdAreasPublicasExcluidas,
    tipoAgente: reg.tipoAgente,
    agente: reg.agente,
    situacaoValidacao: reg.situacaoValidacao,
    qtdBloqueios: reg.qtdBloqueios,
    qtdAlertas: reg.qtdAlertas,
    ehArt69: reg.ehArt69,
    fontesJson: reg.fontes,
    atosVinculadosJson: reg.atosVinculados,
    ultimaExportacaoEm: reg.ultimaExportacaoEm ? new Date(reg.ultimaExportacaoEm) : null,
    ultimaImportacaoConfirmadaEm: reg.ultimaImportacaoConfirmadaEm
      ? new Date(reg.ultimaImportacaoConfirmadaEm)
      : null,
    syncedAt: new Date('2026-11-19T12:00:00Z'),
    derivadas: reg.derivadas.map((d, idx) => ({
      id: `der-${idx}`,
      matriculaDerivada: d.matriculaDerivada,
      complMatricula: d.complMatricula,
      dataAbertura: d.dataAbertura ? new Date(`${d.dataAbertura}T00:00:00Z`) : null,
      dataRegistro: d.dataRegistro ? new Date(`${d.dataRegistro}T00:00:00Z`) : null,
      tipoInteresse: d.tipoInteresse,
      incluirNoJson: d.incluirNoJson,
      ehAreaPublica: d.ehAreaPublica,
      ehCondominioIntermediario: d.ehCondominioIntermediario,
      categoriaArea: d.categoriaArea,
      vinculoMetodo: d.vinculoMetodo,
      motivoExclusao: d.motivoExclusao,
      fonteOcr: d.fonteOcr,
    })),
    pendencias: reg.pendencias.map((p, idx) => ({
      id: `pend-${idx}`,
      matriculaDerivada: p.matriculaDerivada,
      campo: p.campo,
      severidade: p.severidade,
      motivo: p.motivo,
      fonte: p.fonte,
      acaoNecessaria: p.acaoNecessaria,
      exigeConferencia: p.exigeConferencia,
    })),
  };
}

describe('Central REURB — Validador & Construtor ONR v1.4', () => {
  it('gera JSON ONR v1.4 válido excluindo APMs/vias públicas e mantendo U/R como string', () => {
    const demo = getDemoReurbRegularizacoes();
    const reg900101 = demo[0]!; // 24 unidades + 2 APMs
    const val = validarRegularizacaoParaOnr(reg900101);

    expect(val.apto).toBe(true);
    expect(val.registroOnr).not.toBeNull();
    expect(val.registroOnr!.tipoLocalizacao).toBe('U');
    expect(val.registroOnr!.quantidadeUnidades).toBe(24);
    expect(val.registroOnr!.derivadas).toHaveLength(24);
    expect(val.registroOnr!.derivadas.some((d) => d.matricula === 950025 || d.matricula === 950026)).toBe(false);
  });

  it('preenche subdistrito GUAIANASES automaticamente no distrito de Guaianases, exige subdistrito nos demais distritos e aceita dataRegistro null', () => {
    const demo = getDemoReurbRegularizacoes();
    const reg900102 = demo[1]!; // distrito GUAIANASES e subdistrito null no WEBRI
    const val = validarRegularizacaoParaOnr(reg900102);

    expect(val.apto).toBe(true);
    expect(val.registroOnr!.subdistrito).toBe('GUAIANASES');

    const guaianazesZ = { ...reg900102, distrito: 'GUAIANAZES', subdistrito: null };
    const valZ = validarRegularizacaoParaOnr(guaianazesZ);
    expect(valZ.apto).toBe(true);
    expect(valZ.registroOnr!.subdistrito).toBe('GUAIANASES');

    const outroSemSub = { ...demo[4]!, distrito: 'ITAQUERA', subdistrito: null };
    const valSemSub = validarRegularizacaoParaOnr(outroSemSub);
    expect(valSemSub.apto).toBe(false);
    expect(valSemSub.bloqueios.some((b) => b.campo === 'subdistrito')).toBe(true);

    const agenteLongo = { ...reg900102, agente: 'A'.repeat(101) };
    const valAgLongo = validarRegularizacaoParaOnr(agenteLongo);
    expect(valAgLongo.apto).toBe(false);
    expect(valAgLongo.bloqueios.some((b) => b.campo === 'agente')).toBe(true);

    const untitledDer = val.registroOnr!.derivadas.find((d) => d.matricula === 951012);
    expect(untitledDer).toBeDefined();
    expect(untitledDer!.dataRegistro).toBeNull();

    const reg900105 = demo[4]!; // Oct/2026 REURB-E com 1 derivada sem dataAbertura
    const valOct = validarRegularizacaoParaOnr(reg900105);
    expect(valOct.apto).toBe(true);
    expect(valOct.avisos.some((a) => a.campo === 'derivadas.dataAbertura' && a.severidade === 'MEDIA')).toBe(true);
    const noAberturaDer = valOct.registroOnr!.derivadas.find((d) => d.matricula === 954008);
    expect(noAberturaDer).toBeDefined();
    expect('dataAbertura' in noAberturaDer!).toBe(false);
  });

  it('permite divergência entre quantidadeUnidades e total de derivadas como alerta MEDIA (Manual pág. 25)', () => {
    const demo = getDemoReurbRegularizacoes();
    const cloned = { ...demo[0]!, quantidadeUnidades: 30 };
    const val = validarRegularizacaoParaOnr(cloned);

    expect(val.apto).toBe(true);
    expect(val.avisos.some((a) => a.campo === 'quantidadeUnidades' && a.severidade === 'MEDIA')).toBe(true);
  });

  it('bloqueia bairro ausente com sugestão sem preencher automaticamente e bloqueia bairro > 30 chars sem abreviar', () => {
    const demo = getDemoReurbRegularizacoes();
    const pendenteBairro = demo[2]!;
    expect(validarRegularizacaoParaOnr(pendenteBairro).apto).toBe(false);

    const bairroLongo = {
      ...demo[0]!,
      bairro: 'PARQUE RESIDENCIAL NOME MUITO LONGO QUE EXCEDE TRINTA',
    };
    const resLongo = validarRegularizacaoParaOnr(bairroLongo);
    expect(resLongo.apto).toBe(false);
    expect(resLongo.bloqueios.some((b) => b.campo === 'bairro')).toBe(true);
  });

  it('bloqueia dataRegistro anterior a 2009-03-25 (MP 459/2009) e parametriza art. 69', () => {
    const demo = getDemoReurbRegularizacoes();
    const antiga = { ...demo[0]!, dataRegistro: '2008-12-10' };
    const resAntiga = validarRegularizacaoParaOnr(antiga);
    expect(resAntiga.apto).toBe(false);

    const art69 = demo[6]!;
    expect(validarRegularizacaoParaOnr(art69, { incluirArt69: false }).apto).toBe(false);

    const art69Liberada = {
      ...art69,
      pendencias: [],
    };
    const resArt69 = validarRegularizacaoParaOnr(art69Liberada, { incluirArt69: true });
    expect(resArt69.apto).toBe(true);
    expect(resArt69.registroOnr!.tipoInteresse).toBe(3);
    expect(resArt69.registroOnr!.derivadas.every((d) => d.tipoInteresse === 3)).toBe(true);
  });

  it('permite reexportação de regularização já exportada anteriormente', () => {
    const demo = getDemoReurbRegularizacoes();
    const jaExportada = demo[3]!; // statusImportacaoOnr = IMPORTADA_ONR
    const built = construirJsonImportacaoOnr([jaExportada]);
    expect(built.aptas).toHaveLength(1);
    expect(built.payload.regularizacoes[0]!.matricula).toBe(900104);
  });
});

describe('Central REURB — Faixa Anual (calendário Jan–Dez)', () => {
  it('gera 12 meses com contagem pela data de registro e status pela situação real (hoje = 17/12/2026)', () => {
    const demo = getDemoReurbRegularizacoes();
    const faixa = calcularFaixaAnualReurb(demo, 2026, '2026-12-17');

    expect(faixa).toHaveLength(12);
    expect(faixa.map((m) => m.mesLabel)).toEqual([
      'Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez',
    ]);

    // Jan–Ago sem registros (900107 é de 2025 e não entra em 2026)
    for (let i = 0; i < 8; i += 1) {
      expect(faixa[i]!.registradas).toBe(0);
      expect(faixa[i]!.status).toBe('SEM_REGISTROS');
    }

    // Set: 900106 apta e não exportada
    expect(faixa[8]).toMatchObject({ registradas: 1, aptas: 1, naoExportadas: 1, status: 'APTAS_NAO_EXPORTADAS' });

    // Out: 900104 importada + 900105 apta não exportada
    expect(faixa[9]).toMatchObject({
      registradas: 2,
      importadasOnr: 1,
      naoExportadas: 1,
      comPendencias: 0,
      status: 'APTAS_NAO_EXPORTADAS',
    });

    // Nov: mesmos números do KPI (3 registradas, 2 aptas, 1 pendência) → pendência prevalece
    const painelNov = calcularPainelReurb(demo, 2026, 11, true);
    expect(faixa[10]!.registradas).toBe(painelNov.kpis.registradas);
    expect(faixa[10]!.aptas).toBe(painelNov.kpis.aptasExportacao);
    expect(faixa[10]!.comPendencias).toBe(painelNov.kpis.comPendencias);
    expect(faixa[10]!.aguardandoConfirmacao).toBe(1);
    expect(faixa[10]!.status).toBe('COM_PENDENCIAS');

    // Dez: mês corrente sem registros
    expect(faixa[11]).toMatchObject({ registradas: 0, mesVigente: true, status: 'MES_VIGENTE' });

    // Soma anual = KPI do ano inteiro
    const painelAno = calcularPainelReurb(demo, 2026, 'todos', true);
    expect(faixa.reduce((acc, m) => acc + m.registradas, 0)).toBe(painelAno.kpis.registradas);
  });

  it('aplica prioridades de status, inclusive no mês vigente e em anos passados', () => {
    const demo = getDemoReurbRegularizacoes();
    const importada = demo[3]!; // 900104 IMPORTADA_ONR (27/10/2026)
    const aguardando = demo[1]!; // 900102 EXPORTADA_AGUARDANDO_CONFIRMACAO (09/11/2026)
    const naoExportada = demo[0]!; // 900101 apta NAO_EXPORTADA (12/11/2026)

    // Mês passado só com aguardando confirmação
    const soAguardando = calcularFaixaAnualReurb([aguardando], 2026, '2026-12-17');
    expect(soAguardando[10]!.status).toBe('AGUARDANDO_CONFIRMACAO');

    // Mês passado 100% importado
    const soImportada = calcularFaixaAnualReurb([importada], 2026, '2026-12-17');
    expect(soImportada[9]!.status).toBe('IMPORTADO_ONR');

    // Mês vigente (Nov) com apta não exportada → MES_VIGENTE; 100% importado → IMPORTADO_ONR
    expect(calcularFaixaAnualReurb([naoExportada], 2026, '2026-11-20')[10]!.status).toBe('MES_VIGENTE');
    const novImportada = { ...importada, dataRegistro: '2026-11-03' };
    expect(calcularFaixaAnualReurb([novImportada], 2026, '2026-11-20')[10]!.status).toBe('IMPORTADO_ONR');

    // Mês vigente com pendência continua visível como COM_PENDENCIAS
    expect(calcularFaixaAnualReurb([demo[2]!], 2026, '2026-11-20')[10]!.status).toBe('COM_PENDENCIAS');

    // Ano passado (2025): nenhum mês vigente; 900107 pendente em Nov/2025
    const faixa2025 = calcularFaixaAnualReurb(demo, 2025, '2026-12-17');
    expect(faixa2025.some((m) => m.mesVigente)).toBe(false);
    expect(faixa2025[10]).toMatchObject({ registradas: 1, status: 'COM_PENDENCIAS' });

    // Registros sem data de registro são ignorados
    const semData = calcularFaixaAnualReurb([{ ...naoExportada, dataRegistro: null }], 2026, '2026-12-17');
    expect(semData.every((m) => m.registradas === 0)).toBe(true);
  });

  it('usa o fuso America/Sao_Paulo para definir o mês vigente e expõe rótulos/estilos/dicas', () => {
    // 01/01/2027 01:30 UTC = 31/12/2026 22:30 em São Paulo
    expect(hojeIsoSaoPaulo(new Date('2027-01-01T01:30:00Z'))).toBe('2026-12-31');

    expect(labelFaixaAnualReurbStatus('APTAS_NAO_EXPORTADAS')).toBe('Aptas p/ Exportar');
    expect(labelFaixaAnualReurbStatus('SEM_REGISTROS')).toBe('Sem registros');
    expect(estiloPillFaixaAnualReurb('COM_PENDENCIAS', true)).toContain('ring-cyan-400');
    expect(estiloPillFaixaAnualReurb('IMPORTADO_ONR', false)).toContain('emerald');

    const demo = getDemoReurbRegularizacoes();
    const nov = calcularFaixaAnualReurb(demo, 2026, '2026-12-17')[10]!;
    expect(descricaoMesFaixaAnualReurb(nov, 2026)).toContain('11/2026 · 3 registrada(s)');
    const dez = calcularFaixaAnualReurb(demo, 2026, '2026-12-17')[11]!;
    expect(descricaoMesFaixaAnualReurb(dez, 2026)).toContain('mês em andamento');
  });
});

describe('Central REURB — Engine Compartilhada (Painel, Consulta, Relatórios e Excel)', () => {
  it('calcula exatamente Nov/2026 (3 registradas, 84 derivadas com cross-month, 2 aptas, 1 pendência) com consistência Painel <-> Consulta <-> Relatórios', () => {
    const demo = getDemoReurbRegularizacoes();
    const painel = calcularPainelReurb(demo, 2026, 11, true);

    expect(painel.kpis.registradas).toBe(3);
    expect(painel.kpis.derivadasAbertas).toBe(84);
    expect(painel.kpis.aptasExportacao).toBe(2);
    expect(painel.kpis.comPendencias).toBe(1);
    expect(painel.derivadasPeriodoResumo.derivadasDeOutroMes).toBe(30);

    const consultaReg = filtrarProcessosReurb(demo, { ano: 2026, mes: 11, tipoData: 'registro' });
    const consultaAptas = filtrarProcessosReurb(demo, {
      ano: 2026,
      mes: 11,
      tipoData: 'registro',
      situacao: 'APTO',
    });
    const consultaPend = filtrarProcessosReurb(demo, {
      ano: 2026,
      mes: 11,
      tipoData: 'registro',
      situacao: 'PENDENTE',
    });
    const consultaDeriv = filtrarProcessosReurb(demo, {
      ano: 2026,
      mes: 11,
      tipoData: 'abertura_derivada',
    });

    expect(consultaReg.total).toBe(painel.kpis.registradas);
    expect(consultaAptas.total).toBe(painel.kpis.aptasExportacao);
    expect(consultaPend.total).toBe(painel.kpis.comPendencias);
    expect(consultaDeriv.itens.some((i) => i.matricula === 900106)).toBe(true);

    const rel = montarRelatoriosReurb(demo, 2026, 11, true);
    expect(rel.totais.registradas).toBe(painel.kpis.registradas);
    expect(rel.totais.derivadasAbertas).toBe(painel.kpis.derivadasAbertas);
    expect(rel.totais.aptas).toBe(painel.kpis.aptasExportacao);
    expect(rel.totais.comPendencias).toBe(painel.kpis.comPendencias);
    expect(rel.evolucaoMensal[10]!.derivadasAbertas).toBe(84);

    // Busca por derivada de matriz antiga
    const buscaDer = filtrarProcessosReurb(demo, { busca: '955016' });
    expect(buscaDer.total).toBe(1);
    expect(buscaDer.itens[0]!.matricula).toBe(900106);
  });

  it('gera Excel (.xlsx) válido e neutraliza formula injection nas células', () => {
    expect(sanitizeSpreadsheetCell('=SUM(A1:A5)')).toBe("'=SUM(A1:A5)");
    expect(sanitizeSpreadsheetCell('+cmd|calc')).toBe("'+cmd|calc");
    expect(sanitizeSpreadsheetCell('-1+1')).toBe("'-1+1");
    expect(sanitizeSpreadsheetCell('@HYPERLINK')).toBe("'@HYPERLINK");
    expect(sanitizeSpreadsheetCell('Jardim Aurora')).toBe('Jardim Aurora');

    const demo = getDemoReurbRegularizacoes();
    const poisoned = [{ ...demo[0]!, empreendimento: '=HYPERLINK("http://x","clic")' }];
    const painel = calcularPainelReurb(poisoned, 2026, 11, false);
    const rel = montarRelatoriosReurb(poisoned, 2026, 11, false);
    const buf = gerarBufferExcelReurb({ relatorio: rel, painel, processos: poisoned });

    expect(buf[0]).toBe(0x50); // 'P'
    expect(buf[1]).toBe(0x4b); // 'K'
    const wb = XLSX.read(buf, { type: 'buffer' });
    expect(wb.SheetNames).toContain('Resumo por Modalidade');
    expect(wb.SheetNames).toContain('Processos e Pendencias');
    const procSheet = XLSX.utils.sheet_to_json<Record<string, unknown>>(
      wb.Sheets['Processos e Pendencias']!
    );
    expect(String(procSheet[0]!.Empreendimento)).toMatch(/^'=HYPERLINK/);
  });
});

describe('Central REURB — RBAC, Exportação e Revalidação Fail-Closed', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.isNavPermissionsFeatureEnabled.mockReturnValue(true);
    mocks.isSameOriginRequest.mockReturnValue(true);
    mocks.isRouteAllowedForUser.mockResolvedValue(true);
  });

  it('garante VISITANTE estritamente somente leitura e rejeita 401/403 nas mutações', async () => {
    mocks.requireAuth.mockRejectedValueOnce(new Error('Não autorizado'));
    await expect(requireReurbAccess()).rejects.toMatchObject({ status: 401 });

    mocks.requireAuth.mockResolvedValue({
      id: 'u-vis',
      tenantId: 'tenant-1',
      role: 'VISITANTE',
      name: 'Visitante',
      email: 'v@cartorio.br',
    });
    const ctxVis = await requireReurbAccess();
    expect(ctxVis.isReadOnly).toBe(true);
    expect(ctxVis.canExportJson).toBe(false);
    expect(ctxVis.canConfirmImport).toBe(false);

    await expect(requireReurbExportAccess()).rejects.toBeInstanceOf(ReurbAccessError);
    await expect(requireReurbConfirmImportAccess()).rejects.toMatchObject({ status: 403 });

    mocks.requireAuth.mockResolvedValue({
      id: 'u-col',
      tenantId: 'tenant-1',
      role: 'COLABORADOR',
      name: 'Escrevente',
      email: 'e@cartorio.br',
    });
    mocks.isRouteAllowedForUser.mockResolvedValueOnce(false);
    await expect(requireReurbAccess()).rejects.toMatchObject({ status: 403 });

    mocks.isRouteAllowedForUser.mockResolvedValue(true);
    mocks.getAllowedNavItemsForUser.mockResolvedValue({
      enabled: true,
      allowedItemIds: ['reurb_central', 'reurb_exportar_json'],
    });
    const ctxCol = await requireReurbAccess();
    expect(ctxCol.canExportJson).toBe(true);
    expect(ctxCol.canConfirmImport).toBe(false);
    expect(isRegularizacaoAptaAtual(getDemoReurbRegularizacoes()[0]!)).toBe(true);
  });

  it('bloqueia geração (fail-closed 503) e persiste FALHA quando Connector está offline', async () => {
    const dbRow = makeDbRowFromDto(getDemoReurbRegularizacoes()[0]!, 'db-900101');
    mocks.prisma.fiorixReurbRegularizacao.findMany.mockResolvedValue([dbRow]);
    mocks.resolveEffectiveDocumentConnector.mockResolvedValue(null);
    mocks.prisma.fiorixReurbExportacao.create.mockResolvedValue({ id: 'exp-fail-1' });

    const res = await executarGeracaoJsonReurb({
      ctx: {
        user: { id: 'u-1', tenantId: 'tenant-1', role: 'ADMIN', name: 'Admin' },
        canView: true,
        canExportJson: true,
        canConfirmImport: true,
        isReadOnly: false,
      },
      ids: ['db-900101'],
      tipo: 'UNITARIA',
    });

    expect(res.ok).toBe(false);
    expect(res.statusHttp).toBe(503);
    expect(mocks.prisma.fiorixReurbExportacao.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          statusGeracao: 'FALHA',
          statusImportacaoOnr: 'NAO_GERADO',
        }),
      })
    );
  });

  it('executa lote misto (409 antes da confirmação, 200 após confirmarMisto), zero apto (422) e confirmação ONR separada', async () => {
    const demo = getDemoReurbRegularizacoes();
    const rowApta = makeDbRowFromDto(demo[0]!, 'db-900101');
    const rowPend = makeDbRowFromDto(demo[2]!, 'db-900103');

    mocks.prisma.fiorixReurbRegularizacao.findMany.mockResolvedValue([rowApta, rowPend]);
    mocks.resolveEffectiveDocumentConnector.mockResolvedValue({
      connectorId: 'conn-1',
      lastSeenAt: new Date(),
      version: 'v2.6.24',
    });
    // Retorna string jobId conforme comportamento real do createJob()
    mocks.createJob.mockResolvedValue('job-reval-uuid-1');
    mocks.readSearch.mockResolvedValue({
      id: 'job-reval-uuid-1',
      type: 'reurb_revalidar',
      query: '{}',
      status: 'complete',
      result: {
        sucesso: true,
        ocrConsultado: true,
        revalidadoEm: '2026-11-19T19:00:00.000Z',
        registros: [demo[0]!, demo[2]!],
      },
      expiresAt: new Date(Date.now() + 60_000),
    });

    mocks.prisma.$transaction.mockImplementation(
      async (fn: (tx: typeof mocks.prisma) => Promise<unknown>) => fn(mocks.prisma)
    );
    mocks.prisma.fiorixReurbRegularizacao.findUnique.mockResolvedValue({ id: 'db-900101' });
    mocks.prisma.fiorixReurbRegularizacao.upsert.mockResolvedValue({ id: 'db-900101' });
    mocks.prisma.fiorixReurbExportacao.create.mockImplementation(
      async ({
        data,
      }: {
        data: Record<string, unknown> & { itens: { create: Array<Record<string, unknown>> } };
      }) => ({
        ...data,
        createdAt: new Date('2026-11-19T19:00:00Z'),
        itens: data.itens.create.map((it) => ({ ...it })),
      })
    );

    const ctx = {
      user: { id: 'u-1', tenantId: 'tenant-1', role: 'ADMIN', name: 'Admin' },
      canView: true,
      canExportJson: true,
      canConfirmImport: true,
      isReadOnly: false,
    };

    // 1) Somente pendente -> 422 sem gerar JSON
    const resZero = await executarGeracaoJsonReurb({
      ctx,
      ids: ['db-900103'],
      tipo: 'LOTE',
    });
    expect(resZero.ok).toBe(false);
    expect(resZero.statusHttp).toBe(422);

    // 2) Misto sem confirmarMisto -> 409
    const resMisto409 = await executarGeracaoJsonReurb({
      ctx,
      ids: ['db-900101', 'db-900103'],
      tipo: 'LOTE',
      confirmarMisto: false,
    });
    expect(resMisto409.ok).toBe(false);
    expect(resMisto409.statusHttp).toBe(409);

    // 3) Misto com confirmarMisto=true -> 200 apenas com os aptos e status ONR pendente de confirmação
    const resMisto200 = await executarGeracaoJsonReurb({
      ctx,
      ids: ['db-900101', 'db-900103'],
      tipo: 'LOTE',
      confirmarMisto: true,
    });
    expect(resMisto200.ok).toBe(true);
    if (resMisto200.ok) {
      expect(resMisto200.payload.regularizacoes).toHaveLength(1);
      expect(resMisto200.exportacao.statusImportacaoOnr).toBe('PENDENTE_CONFIRMACAO');
      expect(resMisto200.exportacao.ocrConsultado).toBe(true);
    }

    // 4) Confirmação manual no ONR registrada separadamente
    mocks.prisma.fiorixReurbExportacao.findFirst.mockResolvedValue({
      id: 'exp-1',
      statusGeracao: 'GERADO',
      nomeArquivoJson: 'reurb.json',
      qtdAptasGeradas: 1,
      itens: [{ incluidaNoJson: true, regularizacaoId: 'db-900101' }],
    });
    mocks.prisma.fiorixReurbExportacao.update.mockResolvedValue({
      id: 'exp-1',
      tipo: 'LOTE',
      statusGeracao: 'GERADO',
      statusImportacaoOnr: 'CONFIRMADA_ONR',
      nomeArquivoJson: 'reurb.json',
      nomeArquivoPendencias: null,
      qtdSolicitadas: 1,
      qtdAptasGeradas: 1,
      qtdBarradas: 0,
      qtdDerivadasIncluidas: 24,
      jsonSha256: 'abc',
      erroDetalhe: null,
      revalidacaoConnectorId: 'conn-1',
      revalidadoEm: new Date(),
      ocrConsultado: true,
      geradoPorNome: 'Admin',
      confirmadoImportacaoEm: new Date(),
      confirmadoPorNome: 'Admin',
      protocoloOnrExterno: 'ONR-999',
      observacaoConfirmacao: 'Protocolado',
      createdAt: new Date(),
      itens: [],
    });

    const conf = await confirmarImportacaoOnrReurb({
      ctx,
      exportacaoId: 'exp-1',
      protocoloOnrExterno: 'ONR-999',
      observacao: 'Protocolado',
    });
    expect(conf.ok).toBe(true);
    if (conf.ok) {
      expect(conf.exportacao.statusImportacaoOnr).toBe('CONFIRMADA_ONR');
    }
  });

  it('bloqueia revalidação fail-closed (503) e preserva o banco quando ocrConsultado retorna false', async () => {
    const dbRow = makeDbRowFromDto(getDemoReurbRegularizacoes()[0]!, 'db-900101');
    mocks.prisma.fiorixReurbRegularizacao.findMany.mockResolvedValue([dbRow]);
    mocks.resolveEffectiveDocumentConnector.mockResolvedValue({
      connectorId: 'conn-1',
      lastSeenAt: new Date(),
      version: 'v2.6.27',
    });
    mocks.createJob.mockResolvedValue('job-no-ocr-1');
    mocks.readSearch.mockResolvedValue({
      id: 'job-no-ocr-1',
      type: 'reurb_revalidar',
      query: '{}',
      status: 'complete',
      result: {
        sucesso: true,
        ocrConsultado: false,
        ocrErro: 'ECONNREFUSED 10.0.0.6:5432',
        revalidadoEm: '2026-11-23T13:30:00.000Z',
        registros: [],
      },
      expiresAt: new Date(Date.now() + 60_000),
    });
    mocks.prisma.fiorixReurbExportacao.create.mockResolvedValue({ id: 'exp-no-ocr-1' });

    const res = await executarGeracaoJsonReurb({
      ctx: {
        user: { id: 'u-1', tenantId: 'tenant-1', role: 'ADMIN', name: 'Admin' },
        canView: true,
        canExportJson: true,
        canConfirmImport: true,
        isReadOnly: false,
      },
      ids: ['db-900101'],
      tipo: 'UNITARIA',
    });

    expect(res.ok).toBe(false);
    expect(res.statusHttp).toBe(503);
    expect(res.error).toContain('SRVSIPLANIA');
    expect(mocks.prisma.fiorixReurbRegularizacao.upsert).not.toHaveBeenCalled();
    expect(mocks.prisma.fiorixReurbExportacao.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          statusGeracao: 'FALHA',
          ocrConsultado: false,
        }),
      })
    );
  });

  it('gera arquivos JSON individuais por matrícula quando individuais=true no modo LOTE', async () => {
    const demoA = getDemoReurbRegularizacoes()[0]!;
    const demoB = {
      ...demoA,
      id: 'demo-reurb-900102',
      recordKey: '600102|900102',
      matricula: 900102,
      protocolo: '600102',
      prenotacao: 600102,
      derivadas: demoA.derivadas.slice(0, 2),
    };
    const rowA = makeDbRowFromDto(demoA, 'db-900101');
    const rowB = makeDbRowFromDto(demoB, 'db-900102');

    mocks.prisma.fiorixReurbRegularizacao.findMany.mockResolvedValue([rowA, rowB]);
    mocks.resolveEffectiveDocumentConnector.mockResolvedValue({
      connectorId: 'conn-1',
      lastSeenAt: new Date(),
      version: 'v2.6.27',
    });
    mocks.createJob.mockResolvedValue('job-ind-1');
    mocks.readSearch.mockResolvedValue({
      id: 'job-ind-1',
      type: 'reurb_revalidar',
      query: '{}',
      status: 'complete',
      result: {
        sucesso: true,
        ocrConsultado: true,
        revalidadoEm: '2026-11-24T18:30:00.000Z',
        registros: [demoA, demoB],
      },
      expiresAt: new Date(Date.now() + 60_000),
    });
    mocks.prisma.$transaction.mockImplementation(
      async (fn: (tx: typeof mocks.prisma) => Promise<unknown>) => fn(mocks.prisma)
    );
    mocks.prisma.fiorixReurbRegularizacao.findUnique.mockResolvedValue({ id: 'db-900101' });
    mocks.prisma.fiorixReurbRegularizacao.upsert.mockResolvedValue({ id: 'db-900101' });
    mocks.prisma.fiorixReurbExportacao.create.mockImplementation(
      async ({
        data,
      }: {
        data: Record<string, unknown> & { itens: { create: Array<Record<string, unknown>> } };
      }) => ({
        ...data,
        createdAt: new Date('2026-11-24T18:30:00Z'),
        itens: data.itens.create.map((it) => ({ ...it })),
      })
    );

    const res = await executarGeracaoJsonReurb({
      ctx: {
        user: { id: 'u-1', tenantId: 'tenant-1', role: 'ADMIN', name: 'Admin' },
        canView: true,
        canExportJson: true,
        canConfirmImport: true,
        isReadOnly: false,
      },
      ids: ['db-900101', 'db-900102'],
      tipo: 'LOTE',
      individuais: true,
    });

    expect(mocks.createJob).toHaveBeenCalledTimes(1);
    expect(mocks.prisma.fiorixReurbExportacao.create).toHaveBeenCalledTimes(2);
    expect(res.ok).toBe(true);
    if (res.ok && res.arquivos && res.arquivos.length > 0) {
      expect(res.arquivos).toHaveLength(2);
      const mats = res.arquivos.map((a) => a.payload.regularizacoes[0]?.matricula);
      expect(mats).toEqual([demoA.matricula, 900102]);
      expect(res.arquivos[0]!.payload.regularizacoes).toHaveLength(1);
      expect(res.arquivos[1]!.payload.regularizacoes).toHaveLength(1);
      expect(res.arquivos[0]!.exportacao.tipo).toBe('UNITARIA');
      expect(res.arquivos[0]!.exportacao.nomeArquivoJson).toMatch(
        new RegExp(`^reurb_onr_mat_${demoA.matricula}_\\d{14}\\.json$`)
      );
      expect(res.arquivos[1]!.exportacao.nomeArquivoJson).toMatch(
        /^reurb_onr_mat_900102_\d{14}\.json$/
      );
      expect(res.arquivos[0]!.exportacao.jsonSha256).not.toBe(
        res.arquivos[1]!.exportacao.jsonSha256
      );
      expect(isExportacaoElegivelComprovante(res.arquivos[0]!.exportacao)).toBe(true);
      expect(isExportacaoElegivelComprovante(res.arquivos[1]!.exportacao)).toBe(true);
    } else {
      throw new Error('Esperava resposta com arquivos individuais');
    }
  });
});

describe('Central REURB — Filtros de Coluna e Impressão do Painel', () => {
  it('filtra simultaneamente por todas as colunas da tabela de regularizações do período', () => {
    const demo = getDemoReurbRegularizacoes();
    const semNome = { ...demo[2]!, empreendimento: null };
    const lista = [demo[0]!, demo[1]!, semNome, demo[4]!];

    expect(hasActivePainelFilters(INITIAL_PAINEL_COLUMN_FILTERS)).toBe(false);

    // 1) Matrícula / Protocolo
    const byMat = filtrarProcessosPainel(lista, {
      ...INITIAL_PAINEL_COLUMN_FILTERS,
      matriculaProtocolo: String(demo[1]!.matricula),
    });
    expect(byMat.map((r) => r.matricula)).toEqual([demo[1]!.matricula]);

    const byProt = filtrarProcessosPainel(lista, {
      ...INITIAL_PAINEL_COLUMN_FILTERS,
      matriculaProtocolo: demo[0]!.protocolo.slice(-4),
    });
    expect(byProt.some((r) => r.matricula === demo[0]!.matricula)).toBe(true);

    // 2) Empreendimento (sem acento, fallback "Não informado" e modalidade)
    const byEmpSemAcento = filtrarProcessosPainel(lista, {
      ...INITIAL_PAINEL_COLUMN_FILTERS,
      empreendimento: 'nao informado',
    });
    expect(byEmpSemAcento.map((r) => r.matricula)).toEqual([semNome.matricula]);

    const byModalidade = filtrarProcessosPainel(lista, {
      ...INITIAL_PAINEL_COLUMN_FILTERS,
      empreendimento: 'reurb-e',
    });
    expect(byModalidade.every((r) => r.modalidade === 'REURB_E')).toBe(true);
    expect(byModalidade.length).toBeGreaterThan(0);

    // 3) Registro (data formatada dd/mm/aaaa e parcial mm/aaaa)
    const regAlvo = demo[4]!;
    const [yyyy, mm, dd] = String(regAlvo.dataRegistro).slice(0, 10).split('-');
    const byRegistro = filtrarProcessosPainel(lista, {
      ...INITIAL_PAINEL_COLUMN_FILTERS,
      registro: `${dd}/${mm}/${yyyy}`,
    });
    expect(byRegistro.some((r) => r.matricula === regAlvo.matricula)).toBe(true);

    // 4) Derivadas JSON (exato, operadores e faixa min-max)
    const exactQtd = demo[0]!.qtdDerivadasLista;
    const byDerExact = filtrarProcessosPainel(lista, {
      ...INITIAL_PAINEL_COLUMN_FILTERS,
      derivadasJson: String(exactQtd),
    });
    expect(byDerExact.every((r) => r.qtdDerivadasLista === exactQtd)).toBe(true);

    const byDerGte = filtrarProcessosPainel(lista, {
      ...INITIAL_PAINEL_COLUMN_FILTERS,
      derivadasJson: '>= 10',
    });
    expect(byDerGte.every((r) => r.qtdDerivadasLista >= 10)).toBe(true);

    const byDerRange = filtrarProcessosPainel(lista, {
      ...INITIAL_PAINEL_COLUMN_FILTERS,
      derivadasJson: '1-30',
    });
    expect(byDerRange.every((r) => r.qtdDerivadasLista >= 1 && r.qtdDerivadasLista <= 30)).toBe(
      true
    );

    // Operador incompleto enquanto digita não zera resultados
    const byDerTyping = filtrarProcessosPainel(lista, {
      ...INITIAL_PAINEL_COLUMN_FILTERS,
      derivadasJson: '>=',
    });
    expect(byDerTyping).toHaveLength(lista.length);

    // 5) Situação + combinação multi-coluna
    const combinado = filtrarProcessosPainel(lista, {
      matriculaProtocolo: '',
      empreendimento: demo[0]!.empreendimento || '',
      registro: `${mm}/${yyyy}`,
      derivadasJson: '>=1',
      situacao: 'APTO',
    });
    expect(hasActivePainelFilters({
      ...INITIAL_PAINEL_COLUMN_FILTERS,
      situacao: 'APTO',
    })).toBe(true);
    expect(combinado.every((r) => r.situacaoValidacao === 'APTO')).toBe(true);
  });

  it('gera HTML de impressão somente com os registros filtrados, sem coluna Ação e com escape XSS', () => {
    const demo = getDemoReurbRegularizacoes();
    const registroXss = {
      ...demo[0]!,
      protocolo: '644354<script>alert(1)</script>',
      empreendimento: 'Vila "Teste" & <img src=x onerror=alert(2)>',
      qtdDerivadasLista: 17,
      situacaoValidacao: 'APTO' as const,
    };
    const registroFora = {
      ...demo[1]!,
      matricula: 999888,
      protocolo: '999888-EXCLUIDO',
      qtdDerivadasLista: 42,
      situacaoValidacao: 'PENDENTE' as const,
    };

    const filters = {
      ...INITIAL_PAINEL_COLUMN_FILTERS,
      empreendimento: 'Vila',
      situacao: 'APTO' as const,
    };
    const totalLista = [registroXss, registroFora];
    const filtrados = filtrarProcessosPainel(totalLista, filters);
    expect(filtrados).toHaveLength(1);
    const html = gerarHtmlImpressaoPainel({
      ano: 2026,
      mes: 10,
      processos: filtrados,
      totalPeriodo: totalLista.length,
      filters,
      emitidoEm: new Date('2026-11-23T14:00:00Z'),
    });

    expect(escapePrintHtml('<a&"b">')).toBe('&lt;a&amp;&quot;b&quot;&gt;');
    expect(formatarPeriodoLabel(null, 'todos')).toBe('Todos os anos');
    expect(html).toContain('Outubro / 2026');
    expect(html).toContain('1 de 2');
    expect(html).toContain('17 (1 apta(s) · 0 pend.)');
    expect(html).toContain('Empreendimento: &quot;Vila&quot;');
    expect(html).toContain('Situação: Apto');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).not.toContain('999888-EXCLUIDO');
    expect(html).not.toContain('>Ação<');
    expect(html).not.toContain('>Detalhes<');

    const htmlTodosAnos = gerarHtmlImpressaoPainel({
      ano: null,
      mes: 'todos',
      processos: filtrados,
      totalPeriodo: totalLista.length,
      filters,
      emitidoEm: new Date('2026-11-23T14:00:00Z'),
    });
    expect(htmlTodosAnos).toContain('Todos os anos');
  });

  it('separa bloqueios, conferência recomendada e agrupa avisos INFO repetitivos no modal de detalhes', () => {
    const grouped = agruparPendenciasModal([
      {
        campo: 'bairro',
        severidade: 'BLOQUEIA',
        motivo: 'Bairro não comprovado',
        fonte: 'WEBRI',
        acaoNecessaria: 'Informar',
        matriculaDerivada: null,
        exigeConferencia: true,
      },
      {
        campo: 'bairro',
        severidade: 'MEDIA',
        motivo: 'Bairro obtido do logradouro',
        fonte: 'WEBRI',
        acaoNecessaria: 'Conferir',
        matriculaDerivada: null,
        exigeConferencia: true,
      },
      {
        campo: 'agente',
        severidade: 'INFO',
        motivo: 'Agente obtido do OCR',
        fonte: 'SiplanIA',
        acaoNecessaria: null,
        matriculaDerivada: null,
        exigeConferencia: false,
      },
      {
        campo: 'dataRegistro',
        severidade: 'INFO',
        motivo: 'Derivada sem ato de titulação REURB; enviada com null',
        fonte: 'WEBRI',
        acaoNecessaria: null,
        matriculaDerivada: 270006,
        exigeConferencia: false,
      },
      {
        campo: 'dataRegistro',
        severidade: 'INFO',
        motivo: 'Derivada sem ato de titulação REURB; enviada com null',
        fonte: 'WEBRI',
        acaoNecessaria: null,
        matriculaDerivada: 270008,
        exigeConferencia: false,
      },
    ]);

    expect(grouped.bloqueios).toHaveLength(1);
    expect(grouped.alertasConferencia).toHaveLength(1);
    expect(grouped.qtdDerivadasSemTitulacao).toBe(2);
    expect(grouped.outrosInformativos).toHaveLength(1);
    expect(grouped.totalInformativos).toBe(3);
  });

  it('valida elegibilidade e gera HTML do comprovante de geração JSON aprovado sem pendências', () => {
    const baseExp = {
      id: 'exp-ok-1',
      tipo: 'LOTE' as const,
      statusGeracao: 'GERADO' as const,
      statusImportacaoOnr: 'PENDENTE_CONFIRMACAO' as const,
      nomeArquivoJson: 'reurb_onr_lote_20261123160000.json',
      nomeArquivoPendencias: null,
      qtdSolicitadas: 2,
      qtdAptasGeradas: 2,
      qtdBarradas: 0,
      qtdDerivadasIncluidas: 33,
      jsonSha256: 'c4f9b2e819a07d43e881a5bc29047e1fa368d2104b9e7612f3840ac192837465',
      erroDetalhe: null,
      revalidacaoConnectorId: 'conn-1',
      revalidadoEm: '2026-11-23T16:00:00Z',
      ocrConsultado: true,
      geradoPorNome: 'Henrique <Master>',
      confirmadoImportacaoEm: null,
      confirmadoPorNome: null,
      protocoloOnrExterno: null,
      observacaoConfirmacao: null,
      createdAt: '2026-11-23T16:00:00Z',
      itens: [
        {
          id: 'it-1',
          regularizacaoId: 'reg-1',
          prenotacao: 644354,
          matricula: 268815,
          protocolo: '644354',
          empreendimento: 'CRISPIN <script>alert(1)</script>',
          modalidade: 'REURB_S',
          incluidaNoJson: true,
          situacaoNoMomento: 'APTO',
          qtdDerivadasIncluidas: 28,
          motivosBloqueio: [],
        },
        {
          id: 'it-2',
          regularizacaoId: 'reg-2',
          prenotacao: 644354,
          matricula: 268818,
          protocolo: '644354',
          empreendimento: 'CRISPIN GONÇALVES',
          modalidade: 'REURB_S',
          incluidaNoJson: true,
          situacaoNoMomento: 'APTO',
          qtdDerivadasIncluidas: 5,
          motivosBloqueio: [],
        },
        {
          id: 'it-3',
          regularizacaoId: 'reg-3',
          prenotacao: 644354,
          matricula: 999000,
          protocolo: '644354',
          empreendimento: 'NAO INCLUIDA',
          modalidade: 'REURB_S',
          incluidaNoJson: false,
          situacaoNoMomento: 'PENDENTE',
          qtdDerivadasIncluidas: 0,
          motivosBloqueio: [],
        },
      ],
    };

    expect(isExportacaoElegivelComprovante(baseExp)).toBe(true);
    expect(labelStatusImportacaoOnr('IMPORTADA_ONR')).toBe('Importada no Ofício Eletrônico');
    expect(labelStatusImportacaoOnr('CONFIRMADA_ONR')).toBe('Importada no Ofício Eletrônico');
    expect(isExportacaoElegivelComprovante({ ...baseExp, qtdBarradas: 1 })).toBe(false);
    expect(isExportacaoElegivelComprovante({ ...baseExp, statusGeracao: 'FALHA' })).toBe(false);
    expect(isExportacaoElegivelComprovante({ ...baseExp, ocrConsultado: false })).toBe(false);
    expect(isExportacaoElegivelComprovante({ ...baseExp, jsonSha256: null })).toBe(false);

    const htmlPendente = gerarHtmlComprovanteExportacaoReurb(baseExp, {
      emitidoEm: new Date('2026-11-23T19:00:00Z'),
    });
    expect(htmlPendente).toContain('COMPROVANTE DE GERAÇÃO DE ARQUIVO JSON');
    expect(htmlPendente).toContain('@media screen');
    expect(htmlPendente).not.toContain('CENTRAL REURB (ONR v1.4)');
    expect(htmlPendente).not.toContain('Validação Estrita');
    expect(htmlPendente).not.toContain('Evidência de Revalidação ao Vivo');
    expect(htmlPendente).toContain('C4F9B2E819A07D43');
    expect(htmlPendente).toContain('Total incluído no arquivo (2 regularizações)');
    expect(htmlPendente).toContain('100% aptas · 0 pendências');
    expect(htmlPendente).toContain('Prot. 644354');
    expect(htmlPendente).not.toContain('(Pren. 644354)');
    expect(htmlPendente).toContain(
      'JSON gerado e validado no FIORIX — deverá sempre ser realizada a importação manual do JSON no portal do OFÍCIO ELETRÔNICO.'
    );
    expect(htmlPendente).toContain(
      'Documento comprobatório de geração íntegra e sem pendências segundo o Manual do Ofício Eletrônico v1.4.'
    );
    expect(htmlPendente).not.toContain('Manual ONR v1.4');
    expect(htmlPendente).toContain(
      'Documento comprobatório de geração íntegra e sem pendências segundo o Manual do Ofício Eletrônico v1.4.'
    );
    expect(htmlPendente).not.toContain('Manual ONR v1.4');
    expect(htmlPendente).not.toContain('não substituindo o recibo oficial');
    expect(htmlPendente).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(htmlPendente).not.toContain('<script>alert(1)</script>');
    expect(htmlPendente).not.toContain('NAO INCLUIDA');

    const htmlConfirmada = gerarHtmlComprovanteExportacaoReurb({
      ...baseExp,
      tipo: 'UNITARIA',
      statusImportacaoOnr: 'CONFIRMADA_ONR',
      confirmadoImportacaoEm: '2026-11-23T16:10:00Z',
      confirmadoPorNome: 'Henrique',
      protocoloOnrExterno: 'OFICIO-2026-77',
      observacaoConfirmacao: 'Protocolado OK',
    });
    expect(htmlConfirmada).toContain(
      'Importação confirmada manualmente no Portal do Ofício Eletrônico'
    );
    expect(htmlConfirmada).toContain('Protocolo: OFICIO-2026-77');
    expect(htmlConfirmada).toContain('Observação: Protocolado OK');
    expect(htmlConfirmada).not.toContain('Ofício Eletrônico (ONR)');
    expect(htmlConfirmada).not.toContain('Ofício Eletrônico ONR');
    expect(htmlConfirmada).not.toContain('Protocolo ONR:');

    const htmlConfirmadaSemProtocolo = gerarHtmlComprovanteExportacaoReurb({
      ...baseExp,
      tipo: 'LOTE',
      statusImportacaoOnr: 'CONFIRMADA_ONR',
      confirmadoImportacaoEm: '2026-11-23T16:42:00Z',
      confirmadoPorNome: 'David Coutinho da Silva',
      protocoloOnrExterno: null,
      observacaoConfirmacao: null,
    });
    expect(htmlConfirmadaSemProtocolo).toContain('Confirmado em ');
    expect(htmlConfirmadaSemProtocolo).not.toContain('Não informado');
    expect(htmlConfirmadaSemProtocolo).not.toContain('Protocolo:');
  });

  it('restringe campos técnicos (OCR, atos WEBRI, INFO e vínculo) ao perfil MASTER', () => {
    const demo = getDemoReurbRegularizacoes();
    const base = {
      ...demo[2]!,
      pendencias: [
        {
          campo: 'bairro',
          severidade: 'BLOQUEIA' as const,
          motivo: 'Bairro ausente',
          fonte: 'WEBRI',
          acaoNecessaria: 'Informar bairro',
          matriculaDerivada: null,
          exigeConferencia: true,
        },
        {
          campo: 'dataRegistro',
          severidade: 'INFO' as const,
          motivo: 'Sem titulação',
          fonte: 'WEBRI',
          acaoNecessaria: null,
          matriculaDerivada: 950001,
          exigeConferencia: false,
        },
      ],
    };

    const masterView = sanitizarDetalheRegularizacaoParaPerfil(base, true);
    expect(masterView.fontes.length).toBe(base.fontes.length);
    expect(masterView.atosVinculados.length).toBe(base.atosVinculados.length);
    expect(masterView.pendencias.some((p) => p.severidade === 'INFO')).toBe(true);
    expect(masterView.derivadas[0]?.vinculoMetodo).toBe(base.derivadas[0]?.vinculoMetodo);

    const commonView = sanitizarDetalheRegularizacaoParaPerfil(base, false);
    expect(commonView.empreendimentoFonte).toBeNull();
    expect(commonView.empreendimentoTrechoOcr).toBeNull();
    expect(commonView.fontes).toEqual([]);
    expect(commonView.atosVinculados).toEqual([]);
    expect(commonView.pendencias).toHaveLength(1);
    expect(commonView.pendencias[0]?.severidade).toBe('BLOQUEIA');
    expect(commonView.pendencias[0]?.fonte).toBe('');
    expect(commonView.derivadas.every((d) => d.vinculoMetodo === null && d.fonteOcr === null)).toBe(
      true
    );

    expect(labelTipoLocalizacao('U')).toBe('Urbana');
    expect(labelTipoLocalizacao('R')).toBe('Rural');
  });

  it('filtra pendências e alertas na aba Relatórios por tipo e busca sem acento', () => {
    const itens = [
      {
        id: 'p-1',
        matricula: 187029,
        protocolo: '643703',
        empreendimento: 'JARDIM MARPU',
        modalidade: 'REURB_S' as const,
        dataRegistro: '2026-10-13',
        qtdBloqueios: 0,
        qtdAlertas: 2,
        motivoPrincipal: 'bairro: Bairro majoritário confirmado via logradouro',
      },
      {
        id: 'p-2',
        matricula: 900103,
        protocolo: '600103',
        empreendimento: 'VILA AURORA',
        modalidade: 'REURB_E' as const,
        dataRegistro: '2026-11-10',
        qtdBloqueios: 1,
        qtdAlertas: 0,
        motivoPrincipal: 'bairro: Bairro não comprovado na matrícula',
      },
    ];

    expect(filtrarPendenciasRelatorio(itens, 'TODAS', '')).toHaveLength(2);
    expect(filtrarPendenciasRelatorio(itens, 'BLOQUEIO', '').map((i) => i.id)).toEqual(['p-2']);
    expect(filtrarPendenciasRelatorio(itens, 'CONFERENCIA', '').map((i) => i.id)).toEqual(['p-1']);
    expect(filtrarPendenciasRelatorio(itens, 'TODAS', 'majoritario').map((i) => i.id)).toEqual([
      'p-1',
    ]);
    expect(filtrarPendenciasRelatorio(itens, 'BLOQUEIO', '900103').map((i) => i.id)).toEqual([
      'p-2',
    ]);
    expect(filtrarPendenciasRelatorio(itens, 'BLOQUEIO', '187029')).toHaveLength(0);
  });
});
