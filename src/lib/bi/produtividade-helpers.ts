import type { MatrizHeatmap, ServicoItem } from '@/lib/bi-produtividade-benchmark';

export const CAIXAS_DIGITAIS = ['eProtocolo', 'GuilhermeM', 'Rafael', 'Intimação', 'Intimacao'];

export const normalizeNome = (valor: string) =>
  (valor || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

export const isDigital = (nome: string) =>
  CAIXAS_DIGITAIS.some((item) => normalizeNome(nome).includes(normalizeNome(item)));

export type CanalFiltro = 'todos' | 'digital' | 'presencial';
export type AbaNavegacao = 'visao_geral' | 'produtividade' | 'servicos';

export interface FiltroHorario {
  dia: string | null;
  hora: number;
  count?: number;
}

export const DIA_KEYS_POR_DOW = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

export const DIA_ALIASES: Array<[string, string]> = [
  ['segunda', 'Seg'],
  ['monday', 'Seg'],
  ['terca', 'Ter'],
  ['tuesday', 'Ter'],
  ['quarta', 'Qua'],
  ['wednesday', 'Qua'],
  ['quinta', 'Qui'],
  ['thursday', 'Qui'],
  ['sexta', 'Sex'],
  ['friday', 'Sex'],
  ['sabado', 'Sáb'],
  ['saturday', 'Sáb'],
  ['domingo', 'Dom'],
  ['sunday', 'Dom'],
];

export const DIAS_NOMES: Record<string, string> = {
  Seg: 'Segunda-feira',
  Ter: 'Terça-feira',
  Qua: 'Quarta-feira',
  Qui: 'Quinta-feira',
  Sex: 'Sexta-feira',
  Sáb: 'Sábado',
  Dom: 'Domingo',
};

export interface RawProdutividadeRow {
  [key: string]: unknown;
  DATA?: string;
  HORA_NUM?: number;
  DIA_SEMANA?: string;
  HORA?: string;
  PEDIDO?: string;
  NOME?: string;
  TIPO?: string;
  TIPO_PEDIDO?: string;
  TIPO_DETALHADO?: string;
  QUANTIDADE?: number;
}

export interface RegistroNormalizado extends ServicoItem {
  horaNum: number;
  diaKey: string | null;
  quantidade: number;
}

export type ColunaOrdenacao = 'dataHora' | 'numero' | 'colaborador' | 'canal' | 'tipoDetalhado';

export const ROTULO_COLUNA_ORDEM: Record<ColunaOrdenacao, string> = {
  dataHora: 'Data / Hora',
  numero: 'Serviço',
  colaborador: 'Colaborador',
  canal: 'Canal',
  tipoDetalhado: 'Tipo / Detalhe',
};

export const OPCOES_ITENS_PAGINA = [10, 25, 50] as const;

export const escapeHtml = (valor: string) =>
  String(valor ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

export const DIAS_HEATMAP = [
  { key: 'Seg', label: 'Seg' },
  { key: 'Ter', label: 'Ter' },
  { key: 'Qua', label: 'Qua' },
  { key: 'Qui', label: 'Qui' },
  { key: 'Sex', label: 'Sex' },
  { key: 'Sáb', label: 'Sáb' },
  { key: 'Dom', label: 'Dom' },
];

export const HORAS_HEATMAP = [8, 9, 10, 11, 12, 13, 14, 15, 16, 17];

export const formatarPct = (parte: number, total: number) =>
  total > 0 ? `${((parte / total) * 100).toFixed(1).replace('.', ',')}%` : '0%';

export const formatarDataCurta = (iso: string) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || '');
  return m ? `${m[3]}/${m[2]}/${m[1]}` : '';
};

export const resolverDiaKey = (data: string, diaSemana: unknown): string | null => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(data);
  if (m) {
    const dow = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))).getUTCDay();
    return DIA_KEYS_POR_DOW[dow] ?? null;
  }
  const texto = normalizeNome(String(diaSemana ?? ''));
  if (!texto) return null;
  for (const [alias, key] of DIA_ALIASES) {
    if (texto.includes(alias)) return key;
  }
  return null;
};

export const resolverHora = (r: RawProdutividadeRow): number => {
  if (r.HORA_NUM !== undefined && r.HORA_NUM !== null) {
    const n = Number(r.HORA_NUM);
    if (Number.isFinite(n)) return n;
  }
  const m = /(\d{1,2}):(\d{2})/.exec(String(r.HORA ?? ''));
  return m ? Number(m[1]) : -1;
};

export const normalizarRegistro = (r: RawProdutividadeRow, idx: number): RegistroNormalizado => {
  const nome = String(r.NOME || '').trim() || 'Não informado';
  const canalDigital = isDigital(nome);
  const data = r.DATA ? String(r.DATA).slice(0, 10) : '';
  const horaNum = resolverHora(r);
  const horaMatch = /(\d{1,2}):(\d{2})/.exec(String(r.HORA ?? ''));
  const hora = horaMatch
    ? `${horaMatch[1].padStart(2, '0')}:${horaMatch[2]}`
    : horaNum >= 0
      ? `${String(horaNum).padStart(2, '0')}:00`
      : '--:--';
  const dataFormatada = data ? `${data.slice(8, 10)}/${data.slice(5, 7)}` : '--/--';

  return {
    id: String(idx + 1),
    numero: String(r.PEDIDO ?? '').replace(/^#/, '').trim() || '—',
    dataHora: `${dataFormatada} · ${hora}`,
    data,
    hora,
    horaNum,
    diaKey: resolverDiaKey(data, r.DIA_SEMANA),
    diaSemana: undefined,
    colaborador: nome,
    canal: canalDigital ? 'Digital ONR' : 'Presencial',
    tipo: String(r.TIPO || '').toUpperCase() === 'CERTIDÃO' ? 'CERTIDÃO' : 'TÍTULO',
    tipoServico: String(r.TIPO_PEDIDO || (canalDigital ? 'Digital ONR' : 'Presencial')),
    tipoDetalhado: String(r.TIPO_DETALHADO || r.TIPO_PEDIDO || 'Serviço cartorário'),
    quantidade: Number(r.QUANTIDADE) > 0 ? Number(r.QUANTIDADE) : 1,
  };
};

export const pertenceAoCanal = (canal: RegistroNormalizado['canal'], filtro: CanalFiltro) =>
  filtro === 'todos' || (filtro === 'digital' ? canal === 'Digital ONR' : canal === 'Presencial');

export const somarQuantidade = (lista: RegistroNormalizado[]) =>
  lista.reduce((acc, r) => acc + r.quantidade, 0);

export const somarTotais = (lista: RegistroNormalizado[]) => {
  let digital = 0;
  let presencial = 0;
  lista.forEach((r) => {
    if (r.canal === 'Digital ONR') digital += r.quantidade;
    else presencial += r.quantidade;
  });
  const total = digital + presencial;
  return {
    total,
    digital,
    presencial,
    digitalPct: formatarPct(digital, total),
    presencialPct: formatarPct(presencial, total),
  };
};

export const agruparOrdenado = (
  lista: RegistroNormalizado[],
  chaveDe: (r: RegistroNormalizado) => string
) => {
  const grupos = new Map<string, { chave: string; total: number; amostra: RegistroNormalizado }>();
  lista.forEach((r) => {
    const chave = chaveDe(r);
    const atual = grupos.get(chave);
    if (atual) atual.total += r.quantidade;
    else grupos.set(chave, { chave, total: r.quantidade, amostra: r });
  });
  return Array.from(grupos.values()).sort((a, b) => b.total - a.total);
};

export const encontrarPico = (lista: RegistroNormalizado[]) => {
  const contagem = new Map<string, { diaKey: string; hora: number; count: number }>();
  lista.forEach((r) => {
    if (!r.diaKey || r.horaNum < 0) return;
    const chave = `${r.diaKey}|${r.horaNum}`;
    const atual = contagem.get(chave);
    if (atual) atual.count += r.quantidade;
    else contagem.set(chave, { diaKey: r.diaKey, hora: r.horaNum, count: r.quantidade });
  });
  let pico: { diaKey: string; hora: number; count: number } | null = null;
  contagem.forEach((c) => {
    if (!pico || c.count > pico.count) pico = c;
  });
  return pico as { diaKey: string; hora: number; count: number } | null;
};

export const montarMatrizReal = (lista: RegistroNormalizado[]) => {
  const matriz: MatrizHeatmap = {};
  DIAS_HEATMAP.forEach((d) => {
    matriz[d.key] = {};
    HORAS_HEATMAP.forEach((h) => {
      matriz[d.key][h] = { level: 0, count: 0 };
    });
  });

  let fora = 0;
  lista.forEach((r) => {
    const cell = r.diaKey ? matriz[r.diaKey]?.[r.horaNum] : undefined;
    if (cell) cell.count += r.quantidade;
    else fora += r.quantidade;
  });

  const celulas = Object.values(matriz).flatMap((linha) => Object.values(linha));
  const max = Math.max(0, ...celulas.map((c) => c.count));
  celulas.forEach((c) => {
    if (c.count === 0) c.level = 0;
    else if (c.count === max) c.level = 4;
    else {
      const razao = c.count / max;
      c.level = razao >= 0.6 ? 3 : razao >= 0.3 ? 2 : 1;
    }
  });

  return { matrizHeatmapAtiva: matriz, entradasForaDoMapa: fora };
};

export const CURVA_X0 = 30;
export const CURVA_X1 = 490;
export const CURVA_Y_BASE = 100;
export const CURVA_ALTURA = 90;

export const xDaHora = (indice: number, total: number) =>
  CURVA_X0 + (indice * (CURVA_X1 - CURVA_X0)) / Math.max(1, total - 1);

export const montarCurva = (valores: number[], max: number) => {
  const pontos = valores.map((v, i) => [
    xDaHora(i, valores.length),
    CURVA_Y_BASE - (v / max) * CURVA_ALTURA,
  ]);
  let linha = `M ${pontos[0][0].toFixed(1)} ${pontos[0][1].toFixed(1)}`;
  for (let i = 1; i < pontos.length; i++) {
    const [x0, y0] = pontos[i - 1];
    const [x1, y1] = pontos[i];
    const xm = ((x0 + x1) / 2).toFixed(1);
    linha += ` C ${xm} ${y0.toFixed(1)}, ${xm} ${y1.toFixed(1)}, ${x1.toFixed(1)} ${y1.toFixed(1)}`;
  }
  return {
    linha,
    area: `${linha} L ${CURVA_X1} ${CURVA_Y_BASE} L ${CURVA_X0} ${CURVA_Y_BASE} Z`,
  };
};
