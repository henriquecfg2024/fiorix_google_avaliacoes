/**
 * Formatadores e sanitizadores puros para presença em tempo real no FIORIX.
 */

export const ONLINE_WINDOW_SECONDS = 120;
export const SESSION_RESET_GAP_SECONDS = 300;

export function sanitizePresencePath(raw?: string | null): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.replace(/[\r\n\t\x00-\x1F\x7F]/g, '').trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) return null;
  const withoutQueryOrHash = trimmed.split(/[?#]/)[0]?.trim() || '';
  if (!withoutQueryOrHash.startsWith('/')) return null;
  return withoutQueryOrHash.slice(0, 120);
}

export function formatOnlineDuration(seconds: number): string {
  const s = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  if (s < 5) return 'agora';
  if (s < 60) return `${s}s`;
  if (s < 3600) {
    const m = Math.floor(s / 60);
    const remS = s % 60;
    return m < 5 && remS > 0 ? `${m}min ${remS}s` : `${m}min`;
  }
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return m === 0 ? `${h}h` : `${h}h ${m}min`;
}

const EXACT_OR_PREFIX_LABELS: Array<[string, string]> = [
  ['/qualificacao-registral/painel-oficial', 'Painel do Oficial'],
  ['/qualificacao-registral/modelos-nota', 'Modelos de Nota'],
  ['/qualificacao-registral/base-ia', 'Base Jurídica IA'],
  ['/qualificacao-registral', 'Assistente Registral'],
  ['/gestao-documental/pesquisa', 'Pesquisa Registral'],
  ['/gestao-documental/visualizador', 'Visualizador Documental'],
  ['/gestao-documental/conferencia', 'Em Conferência'],
  ['/gestao-documental/arquivo', 'Arquivo de Manifestações'],
  ['/gestao-documental/historico', 'Andamentos Documentais'],
  ['/gestao-documental', 'Manifestações'],
  ['/cartorio-virtual', 'Cartório Virtual'],
  ['/mapa-registral', 'Mapa Registral'],
  ['/reurb', 'Central REURB'],
  ['/bi', 'Gestão de Prazos (BI)'],
  ['/matricula/', 'Ficha da Matrícula'],
  ['/protocolo/', 'Ficha do Protocolo'],
  ['/sistema/briefing-matinal', 'Briefing Matinal'],
  ['/sistema/operacoes', 'Central de Operações'],
  ['/sistema/performance-srvsql', 'Performance SRVSQL'],
  ['/sistema/pessoas/ativacao-acesso', 'Ativação de Acesso'],
  ['/sistema/pessoas', 'Pessoas & RH'],
  ['/master/memorial-infraestrutura', 'Memorial de Infraestrutura'],
  ['/dashboard', 'Início (Minha Mesa)'],
  ['/mensagens', 'Mensagens'],
  ['/agenda', 'Agenda Inteligente'],
  ['/pessoas', 'Pessoas & RH'],
  ['/avaliacoes', 'Presença no Google'],
  ['/estatisticas', 'Presença no Google'],
  ['/configuracoes', 'Configurações'],
  ['/aprenda-mais', 'Aprenda Mais'],
  ['/pendencias', 'Central de Pendências'],
  ['/instrucoes-trabalho', 'Instruções de Trabalho'],
  ['/minha-it', 'Minha IT'],
  ['/minha-conta', 'Minha Conta'],
  ['/administracao/its', 'Gestão de ITs'],
  ['/administracao/mensagens', 'Gestão de Mensagens'],
  ['/controle-impressoes', 'Controle de Impressões'],
  ['/relatorios', 'Relatórios'],
  ['/trajetoria-titulo', 'Rastreio de Título'],
  ['/espera', 'Gestão de Espera'],
];

export function formatPresencePathLabel(pathname?: string | null): string {
  const clean = sanitizePresencePath(pathname);
  if (!clean) return 'FIORIX';
  for (const [prefix, label] of EXACT_OR_PREFIX_LABELS) {
    if (prefix.endsWith('/')) {
      if (clean.startsWith(prefix)) return label;
    } else if (clean === prefix || clean.startsWith(`${prefix}/`)) {
      return label;
    }
  }
  return clean;
}
