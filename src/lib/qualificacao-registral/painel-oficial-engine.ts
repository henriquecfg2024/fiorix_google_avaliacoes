/**
 * Motor puro de analytics, priorização do Gate Nominal e exportação CSV
 * para o Painel do Oficial / Substituto & Correição CGJ-SP.
 *
 * Browser + Server safe (não importa Prisma nem módulos `node:*`).
 * Protege contra CSV Formula Injection reutilizando `buildCsvUtf8Bom` / `sanitizeCsvCell`.
 */

import { buildCsvUtf8Bom, sanitizeCsvCell } from '@/lib/aprenda-mais/csv';
import type { PainelAssertividadeDTO } from '@/lib/qualificacao-registral/assertividade-engine';
import type { PainelAssertividadeRedacaoWebriDTO } from '@/lib/qualificacao-registral/atos-webri-padrao-ouro-engine';
import {
  FATORES_EXIGENCIA_META,
  STATUS_CANONICOS_QUALIFICACAO,
  statusCanonicoMeta,
  type FatorExigenciaNota,
  type StatusCanonicoQualificacao,
} from '@/lib/qualificacao-registral/dossie-workspace';

export { sanitizeCsvCell };

export type PainelOficialPeriodo = '7d' | '30d' | '90d' | 'todos';

export type UrgenciaPrazoNivel =
  | 'VENCIDO'
  | 'URGENTE_3D'
  | 'ATENCAO_7D'
  | 'NO_PRAZO'
  | 'SEM_PRAZO';

export interface PainelOficialUrgenciaDTO {
  nivel: UrgenciaPrazoNivel;
  diasRestantes: number | null;
  label: string;
  badgeClass: string;
}

export interface PainelOficialDossieItemDTO {
  id: string;
  recepcaoProcessoId: number;
  numeroProtocolo: string;
  matriculas: string[];
  naturezaTitulo: string | null;
  dataLimiteValidade: string | null;
  urgencia: PainelOficialUrgenciaDTO;
  statusCanonico: StatusCanonicoQualificacao;
  qualificadorAtualNome: string | null;
  iniciadoEm: string;
  ultimaAtividadeEm: string;
  contraditorioAoVivoConfirmado: boolean;
  contraditorioConfirmadoPorNome: string | null;
  contraditorioConfirmadoEm: string | null;
  gateDecisao: string | null;
  gateUsuarioNome: string | null;
  gatePapelRegistral: string | null;
  gateHashMinutaAprovada: string | null;
  gateJustificativa: string | null;
  gateDecididoEm: string | null;
  minutaHashSha256: string | null;
  notaDevolutivaHashSha256: string | null;
  qtdExigencias: number;
  fatoresExigencia: FatorExigenciaNota[];
  checklistOk: number;
  checklistTotal: number;
  checklistImpeditivos: number;
  qtdEventosWorm: number;
  qtdExportacoesDocx: number;
  ultimaExportacaoHash: string | null;
  ultimaExportacaoNome: string | null;
  ultimaExportacaoEm: string | null;
}

export interface PainelOficialKpisDTO {
  totalDossies: number;
  emAnaliseOuPendente: number;
  aguardandoGate: number;
  homologados: number;
  devolvidosNota: number;
  prazosCriticos: number;
  totalEventosWorm: number;
  totalExportacoesDocx: number;
  consultasBaseIaPeriodo: number;
  taxaHomologacaoPct: number;
}

export interface PainelOficialFatorCountDTO {
  fator: FatorExigenciaNota;
  label: string;
  quantidade: number;
  percentual: number;
}

export interface PainelOficialProdutividadeDTO {
  qualificadorNome: string;
  totalDossies: number;
  emAndamento: number;
  homologados: number;
  devolvidos: number;
  eventosWorm: number;
}

export interface PainelOficialModeloTopDTO {
  id: string;
  codigo: string;
  fator: FatorExigenciaNota;
  titulo: string;
  vezesUsada: number;
  statusCuradoria: string;
}

export interface PainelOficialPayloadDTO {
  periodo: PainelOficialPeriodo;
  geradoEm: string;
  tenantNome: string;
  kpis: PainelOficialKpisDTO;
  porStatus: Record<StatusCanonicoQualificacao, number>;
  devolucoesPorFator: PainelOficialFatorCountDTO[];
  produtividade: PainelOficialProdutividadeDTO[];
  topModelosNota: PainelOficialModeloTopDTO[];
  filaPrioritaria: PainelOficialDossieItemDTO[];
  qualificadoresDisponiveis: string[];
  avisosDegradacao: string[];
  assertividade?: PainelAssertividadeDTO;
  assertividadeRedacaoWebri?: PainelAssertividadeRedacaoWebriDTO | null;
}

export const PAINEL_OFICIAL_PERIODOS: readonly { value: PainelOficialPeriodo; label: string }[] = [
  { value: '7d', label: '7 dias' },
  { value: '30d', label: '30 dias' },
  { value: '90d', label: '90 dias' },
  { value: 'todos', label: 'Todo período' },
] as const;

const PAPEIS_PAINEL_OFICIAL = new Set(['MASTER', 'ADMIN', 'SUBSTITUTO']);

/**
 * Define quem pode acessar o Cockpit do Oficial / Substituto e o Relatório de Correição CGJ-SP:
 * perfis de liderança registral/administrativa (MASTER, ADMIN, SUBSTITUTO) ou escreventes com
 * outorga registral nominal ativa (`canHomologarGate`).
 */
export function canAcessarPainelOficial(ctx: {
  papelSistema: string;
  canHomologarGate: boolean;
}): boolean {
  return (
    PAPEIS_PAINEL_OFICIAL.has(String(ctx.papelSistema || '').toUpperCase()) ||
    Boolean(ctx.canHomologarGate)
  );
}

const PESO_STATUS_FILA_GATE: Record<StatusCanonicoQualificacao, number> = {
  BLOQUEADO_AGUARDANDO_QUALIFICADOR: 0,
  PENDENTE_CONFERENCIA_VISUAL: 1,
  EM_QUALIFICACAO: 2,
  AGUARDANDO_QUALIFICACAO: 3,
  DEVOLVIDO_NOTA: 4,
  HOMOLOGADO_PARA_WEBRI: 5,
  CONCLUIDO_WEBRI: 6,
};

const TODOS_FATORES_ORDER = (Object.keys(FATORES_EXIGENCIA_META) as FatorExigenciaNota[]).sort(
  (a, b) => FATORES_EXIGENCIA_META[a].order - FATORES_EXIGENCIA_META[b].order,
);

const MS_PER_DAY = 86_400_000;

export function normalizarPeriodoPainel(
  raw: string | null | undefined,
): PainelOficialPeriodo {
  const v = String(raw || '').trim().toLowerCase();
  if (v === '7d' || v === '30d' || v === '90d' || v === 'todos') {
    return v;
  }
  return '30d';
}

export function matchesStatusFiltroPainel(
  statusCanonico: StatusCanonicoQualificacao,
  filtro: string | null | undefined,
): boolean {
  const f = String(filtro || '').trim().toUpperCase();
  if (!f || f === 'TODOS') return true;
  if (f === 'GRUPO_EM_ANDAMENTO') {
    return (
      statusCanonico === 'EM_QUALIFICACAO' ||
      statusCanonico === 'PENDENTE_CONFERENCIA_VISUAL' ||
      statusCanonico === 'BLOQUEADO_AGUARDANDO_QUALIFICADOR'
    );
  }
  if (f === 'GRUPO_HOMOLOGADOS') {
    return (
      statusCanonico === 'HOMOLOGADO_PARA_WEBRI' ||
      statusCanonico === 'CONCLUIDO_WEBRI'
    );
  }
  return statusCanonico === f;
}

export function calcularInicioPeriodo(
  periodo: PainelOficialPeriodo,
  now: Date = new Date(),
): Date | null {
  if (periodo === 'todos') return null;
  const dias = periodo === '7d' ? 7 : periodo === '90d' ? 90 : 30;
  return new Date(now.getTime() - dias * MS_PER_DAY);
}

/**
 * Classifica urgência do prazo de prenotação comparando datas calendário UTC
 * para evitar desvios de ±1 dia causados por fuso horário.
 */
export function classificarUrgenciaPrazo(
  dataLimiteIso: string | null | undefined,
  now: Date = new Date(),
): PainelOficialUrgenciaDTO {
  if (!dataLimiteIso) {
    return {
      nivel: 'SEM_PRAZO',
      diasRestantes: null,
      label: 'Sem prazo',
      badgeClass:
        'border-slate-200 bg-slate-100 text-slate-600 dark:border-white/10 dark:bg-white/5 dark:text-slate-400',
    };
  }

  const parsed = new Date(dataLimiteIso);
  if (Number.isNaN(parsed.getTime())) {
    return {
      nivel: 'SEM_PRAZO',
      diasRestantes: null,
      label: 'Sem prazo',
      badgeClass:
        'border-slate-200 bg-slate-100 text-slate-600 dark:border-white/10 dark:bg-white/5 dark:text-slate-400',
    };
  }

  const targetDayMs = Date.UTC(
    parsed.getUTCFullYear(),
    parsed.getUTCMonth(),
    parsed.getUTCDate(),
  );
  const todayDayMs = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate(),
  );
  const diasRestantes = Math.round((targetDayMs - todayDayMs) / MS_PER_DAY);

  if (diasRestantes < 0) {
    return {
      nivel: 'VENCIDO',
      diasRestantes,
      label: `Vencido há ${Math.abs(diasRestantes)}d`,
      badgeClass:
        'border-rose-300 bg-rose-100 text-rose-900 dark:border-rose-500/30 dark:bg-rose-500/20 dark:text-rose-200',
    };
  }

  if (diasRestantes <= 3) {
    return {
      nivel: 'URGENTE_3D',
      diasRestantes,
      label: diasRestantes === 0 ? 'Vence hoje' : `Vence em ${diasRestantes}d`,
      badgeClass:
        'border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300',
    };
  }

  if (diasRestantes <= 7) {
    return {
      nivel: 'ATENCAO_7D',
      diasRestantes,
      label: `Vence em ${diasRestantes}d`,
      badgeClass:
        'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300',
    };
  }

  return {
    nivel: 'NO_PRAZO',
    diasRestantes,
    label: `${diasRestantes}d restantes`,
    badgeClass:
      'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300',
  };
}

/**
 * Ordena a fila prioritária do Gate Nominal:
 * 1) Status que exigem atuação imediata do qualificador/oficial primeiro;
 * 2) Menor `dataLimiteValidade` válida primeiro (nulos por último);
 * 3) `ultimaAtividadeEm` mais recente primeiro.
 */
export function ordenarFilaGatePrioritaria(
  items: readonly PainelOficialDossieItemDTO[],
): PainelOficialDossieItemDTO[] {
  return [...items].sort((a, b) => {
    const pesoA = PESO_STATUS_FILA_GATE[a.statusCanonico] ?? 99;
    const pesoB = PESO_STATUS_FILA_GATE[b.statusCanonico] ?? 99;
    if (pesoA !== pesoB) return pesoA - pesoB;

    const prazoA = a.dataLimiteValidade ? new Date(a.dataLimiteValidade).getTime() : Number.NaN;
    const prazoB = b.dataLimiteValidade ? new Date(b.dataLimiteValidade).getTime() : Number.NaN;
    const validA = Number.isFinite(prazoA);
    const validB = Number.isFinite(prazoB);

    if (validA && validB && prazoA !== prazoB) {
      return prazoA - prazoB;
    }
    if (validA && !validB) return -1;
    if (!validA && validB) return 1;

    const atvA = new Date(a.ultimaAtividadeEm).getTime();
    const atvB = new Date(b.ultimaAtividadeEm).getTime();
    const safeAtvA = Number.isFinite(atvA) ? atvA : 0;
    const safeAtvB = Number.isFinite(atvB) ? atvB : 0;
    return safeAtvB - safeAtvA;
  });
}

export function agregarDevolucoesPorFator(
  fatoresTodasExigencias: readonly FatorExigenciaNota[],
): PainelOficialFatorCountDTO[] {
  const counts = new Map<FatorExigenciaNota, number>();
  for (const fator of TODOS_FATORES_ORDER) {
    counts.set(fator, 0);
  }
  for (const fator of fatoresTodasExigencias) {
    if (counts.has(fator)) {
      counts.set(fator, (counts.get(fator) ?? 0) + 1);
    }
  }
  const total = fatoresTodasExigencias.length;

  return TODOS_FATORES_ORDER.map((fator) => {
    const quantidade = counts.get(fator) ?? 0;
    return {
      fator,
      label: FATORES_EXIGENCIA_META[fator].label,
      quantidade,
      percentual: total > 0 ? Math.round((quantidade / total) * 100) : 0,
    };
  }).sort((a, b) => {
    if (b.quantidade !== a.quantidade) return b.quantidade - a.quantidade;
    return FATORES_EXIGENCIA_META[a.fator].order - FATORES_EXIGENCIA_META[b.fator].order;
  });
}

export function agregarProdutividadeQualificadores(
  dossies: readonly PainelOficialDossieItemDTO[],
  anotacoesPorUsuario: ReadonlyMap<string, number>,
): PainelOficialProdutividadeDTO[] {
  const map = new Map<string, PainelOficialProdutividadeDTO>();

  const ensure = (nomeRaw: string | null | undefined): PainelOficialProdutividadeDTO => {
    const nome = (nomeRaw || '').trim() || 'Não atribuído';
    let row = map.get(nome);
    if (!row) {
      row = {
        qualificadorNome: nome,
        totalDossies: 0,
        emAndamento: 0,
        homologados: 0,
        devolvidos: 0,
        eventosWorm: 0,
      };
      map.set(nome, row);
    }
    return row;
  };

  for (const d of dossies) {
    const row = ensure(d.qualificadorAtualNome);
    row.totalDossies += 1;
    if (
      d.statusCanonico === 'EM_QUALIFICACAO' ||
      d.statusCanonico === 'PENDENTE_CONFERENCIA_VISUAL' ||
      d.statusCanonico === 'BLOQUEADO_AGUARDANDO_QUALIFICADOR'
    ) {
      row.emAndamento += 1;
    } else if (
      d.statusCanonico === 'HOMOLOGADO_PARA_WEBRI' ||
      d.statusCanonico === 'CONCLUIDO_WEBRI'
    ) {
      row.homologados += 1;
    } else if (d.statusCanonico === 'DEVOLVIDO_NOTA') {
      row.devolvidos += 1;
    }
  }

  for (const [usuarioNome, qtd] of anotacoesPorUsuario.entries()) {
    if (qtd <= 0) continue;
    const row = ensure(usuarioNome);
    row.eventosWorm += qtd;
  }

  return Array.from(map.values()).sort((a, b) => {
    if (b.totalDossies !== a.totalDossies) return b.totalDossies - a.totalDossies;
    if (b.eventosWorm !== a.eventosWorm) return b.eventosWorm - a.eventosWorm;
    return a.qualificadorNome.localeCompare(b.qualificadorNome, 'pt-BR');
  });
}

export function criarMapaStatusVazio(): Record<StatusCanonicoQualificacao, number> {
  const out = {} as Record<StatusCanonicoQualificacao, number>;
  for (const status of STATUS_CANONICOS_QUALIFICACAO) {
    out[status] = 0;
  }
  return out;
}

/**
 * Gera relatório CSV UTF-8 BOM (separador `;` compatível com Excel PT-BR) para Correição CGJ-SP.
 * - Sanitiza todas as células contra Formula Injection (`=`, `+`, `-`, `@`, `\t`, `\r`).
 * - NÃO inclui texto livre de anotações privadas internas (apenas contadores WORM e hashes SHA-256).
 */
export function gerarCsvCorreicaoCgjSp(
  items: readonly PainelOficialDossieItemDTO[],
): string {
  const headers: string[] = [
    'Protocolo',
    'ID Processo SiplanIA',
    'Matrículas LV2',
    'Natureza do Título',
    'Situação Atual',
    'Qualificador Atual',
    'Prazo Prenotação',
    'Urgência Prazo',
    'Iniciado Em (ISO)',
    'Última Atividade (ISO)',
    'Contraditório Ao Vivo WebRI',
    'Contraditório Confirmado Por',
    'Decisão de Aprovação',
    'Responsável pela Aprovação',
    'Cargo / Papel Registral',
    'Data da Aprovação (ISO)',
    'Hash Minuta SHA-256',
    'Hash Nota Devolutiva SHA-256',
    'Qtd Exigências',
    'Motivos de Exigência',
    'Registros de Auditoria',
    'Exportações DOCX',
    'Último Hash DOCX SHA-256',
  ];

  const rows: Array<Array<string | number>> = [headers];

  for (const item of items) {
    const fatoresLabels = item.fatoresExigencia
      .map((f) => FATORES_EXIGENCIA_META[f]?.label ?? f)
      .join(' | ');

    rows.push([
      item.numeroProtocolo,
      item.recepcaoProcessoId,
      item.matriculas.join(', '),
      item.naturezaTitulo ?? '',
      statusCanonicoMeta(item.statusCanonico).label,
      item.qualificadorAtualNome ?? 'Não atribuído',
      item.dataLimiteValidade ? item.dataLimiteValidade.slice(0, 10) : '',
      item.urgencia.label,
      item.iniciadoEm,
      item.ultimaAtividadeEm,
      item.contraditorioAoVivoConfirmado ? 'CONFIRMADO' : 'PENDENTE',
      item.contraditorioConfirmadoPorNome ?? '',
      item.gateDecisao ?? 'PENDENTE',
      item.gateUsuarioNome ?? '',
      item.gatePapelRegistral ?? '',
      item.gateDecididoEm ?? '',
      item.minutaHashSha256 ?? '',
      item.notaDevolutivaHashSha256 ?? '',
      item.qtdExigencias,
      fatoresLabels,
      item.qtdEventosWorm,
      item.qtdExportacoesDocx,
      item.ultimaExportacaoHash ?? '',
    ]);
  }

  return buildCsvUtf8Bom(rows);
}
