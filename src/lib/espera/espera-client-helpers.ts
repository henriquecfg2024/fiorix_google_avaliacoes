import { isWeekend } from '@/lib/espera/historical-generator';

export type Periodo = 'hoje' | '7d' | 'mes';

export type Aba =
  | 'visao_geral'
  | 'ao_vivo'
  | 'atendimentos'
  | 'pico'
  | 'agentes';

export type SortField =
  | 'emissao'
  | 'chamada'
  | 'tempoEsperaMin'
  | 'tempoAtendimentoMin'
  | 'senha'
  | 'atendente'
  | 'servico'
  | 'fila'
  | 'guiche'
  | 'situacao';

export interface SenhaRecord {
  id: string;
  senha: string;
  servico: string;
  fila: string;
  data?: string;
  emissao: string;
  chamada: string;
  inicioAtendimento?: string;
  fimAtendimento?: string;
  tempoEsperaMin: number | null;
  tempoAtendimentoMin?: number | null;
  guiche: string;
  atendente: string;
  cliente?: string;
  avaliacao?: string;
  situacao: string;
}

export interface KPIs {
  slaGeralPerc: number;
  slaEsperaPerc: number;
  mediaEsperaMin: number;
  slaAtendimentoPerc: number;
  mediaAtendimentoMin: number;
  totalSenhas: number;
  totalAtendidas: number;
  totalDesistencias: number;
  csatMediaPerc: number | null;
  totalAgendamentos: number;
}

export interface HorarioPico {
  hora: string;
  total: number;
  dentroSla: number;
  foraSla: number;
  mediaEsperaMin: number;
}

export interface PerformanceAgente {
  atendente: string;
  totalAtendimentos: number;
  mediaEsperaMin: number;
  mediaAtendimentoMin: number;
  dentroSlaPerc: number;
  desistencias: number;
  csatScore: number | null;
}

export interface Suspensao {
  id: string;
  atendente: string;
  motivo: string;
  inicio: string;
  fim: string;
  duracaoMin: number | null;
  emAndamento: boolean;
}

export interface Agendamento {
  id: string;
  cliente: string;
  servico: string;
  horario: string;
  status: string;
  senha: string;
}

export interface RealtimeData {
  fila: SenhaRecord[];
  emAtendimento: SenhaRecord[];
}

export function sortRecordsList(
  records: SenhaRecord[],
  field: SortField,
  dir: 'asc' | 'desc'
): SenhaRecord[] {
  return [...records].sort((a, b) => {
    let comparison = 0;
    switch (field) {
      case 'emissao': {
        const valA = a.emissao !== '—' ? a.emissao : '';
        const valB = b.emissao !== '—' ? b.emissao : '';
        comparison = valA.localeCompare(valB);
        break;
      }
      case 'chamada': {
        const valA = a.chamada !== '—' ? a.chamada : '';
        const valB = b.chamada !== '—' ? b.chamada : '';
        comparison = valA.localeCompare(valB);
        break;
      }
      case 'tempoEsperaMin': {
        const valA = a.tempoEsperaMin ?? -1;
        const valB = b.tempoEsperaMin ?? -1;
        comparison = valA - valB;
        break;
      }
      case 'tempoAtendimentoMin': {
        const valA = a.tempoAtendimentoMin ?? -1;
        const valB = b.tempoAtendimentoMin ?? -1;
        comparison = valA - valB;
        break;
      }
      case 'senha': {
        comparison = a.senha.localeCompare(b.senha, undefined, { numeric: true, sensitivity: 'base' });
        break;
      }
      case 'atendente': {
        const valA = a.atendente !== '—' ? a.atendente : '';
        const valB = b.atendente !== '—' ? b.atendente : '';
        comparison = valA.localeCompare(valB);
        break;
      }
      case 'servico': {
        comparison = a.servico.localeCompare(b.servico);
        break;
      }
      case 'fila': {
        comparison = a.fila.localeCompare(b.fila);
        break;
      }
      case 'guiche': {
        comparison = a.guiche.localeCompare(b.guiche, undefined, { numeric: true, sensitivity: 'base' });
        break;
      }
      case 'situacao': {
        comparison = a.situacao.localeCompare(b.situacao);
        break;
      }
      default:
        comparison = 0;
    }
    return dir === 'desc' ? -comparison : comparison;
  });
}

export function cleanServiceName(name: string): string {
  if (!name || name === '—') return name;
  const upper = name.trim().toUpperCase();

  if (upper === 'PRIORIDADE' || upper.includes('PRIORIDADE')) {
    return 'PRIORIDADE';
  }

  if (
    upper === 'RETIRADA DE CERTIDÃO' ||
    upper === 'RETIRADA DE CERTIDAO' ||
    upper === 'CERTIDÕES PRONTAS' ||
    upper === 'CERTIDOES PRONTAS' ||
    upper === 'CERTIDÕES NA HORA' ||
    upper === 'CERTIDOES NA HORA' ||
    upper.includes('CERTIDÕES PRONTAS') ||
    upper.includes('CERTIDOES PRONTAS') ||
    upper.includes('CERTIDÕES NA HORA') ||
    upper.includes('CERTIDOES NA HORA') ||
    upper.includes('NA HORA') ||
    upper.includes('PRONTAS') ||
    (upper.includes('RETIRADA') && upper.includes('CERTID'))
  ) {
    return 'RETIRADA DE CERTIDÃO';
  }

  if (
    upper === 'PEDIDO DE CERTIDÃO' ||
    upper === 'PEDIDO DE CERTIDAO' ||
    upper === 'CERTIDÃO' ||
    upper === 'CERTIDAO' ||
    upper === 'CERTIDÕES' ||
    upper === 'CERTIDOES' ||
    upper.includes('PEDIDO DE CERTID') ||
    upper.includes('CERTID')
  ) {
    return 'PEDIDO DE CERTIDÃO';
  }

  if (
    upper === 'RETIRADA' ||
    upper === 'RETIRDA' ||
    upper === 'RETIRADA DE TÍTULOS' ||
    upper === 'RETIRADA DE TITULOS' ||
    upper === 'RETIRDA DE TÍTULOS' ||
    upper === 'RETIRDA DE TITULOS' ||
    upper.includes('RETIRADA') ||
    upper.includes('RETIRDA')
  ) {
    return 'RETIRADA DE TÍTULOS';
  }

  if (
    upper === 'TÍTULO' ||
    upper === 'TITULO' ||
    upper === 'PROTOCOLO' ||
    upper === 'PROTOCOLOS' ||
    upper === 'PROTOCOLO DE TÍTULOS' ||
    upper === 'PROTOCOLO DE TITULOS' ||
    upper === 'PROTOCOLOS DE TÍTULOS' ||
    upper === 'PROTOCOLOS DE TITULOS' ||
    upper === 'NÃO AGENDADO' ||
    upper === 'NAO AGENDADO' ||
    upper === 'NÃO-AGENDADO' ||
    upper === 'NAO-AGENDADO' ||
    upper.includes('NÃO AGENDADO') ||
    upper.includes('NAO AGENDADO') ||
    upper.includes('PROTOCOLO') ||
    upper.includes('TÍTULO') ||
    upper.includes('TITULO')
  ) {
    return 'PROTOCOLO DE TÍTULOS';
  }

  return name.trim();
}

export function sanitizeRecord(r: SenhaRecord): SenhaRecord {
  return {
    ...r,
    servico: cleanServiceName(r.servico),
    fila: cleanServiceName(r.fila),
  };
}

export function sanitizeRecords(records: SenhaRecord[]): SenhaRecord[] {
  return (records || []).map(sanitizeRecord);
}

export function isRealtimeRecordExpired(
  r: { data?: string | null; emissao?: string; chamada?: string; inicioAtendimento?: string },
  isQueue = false
): boolean {
  const now = Date.now();
  const nowSpTime = new Date(now).toLocaleTimeString('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
  });
  const todayStr = new Date(now).toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
  const isWeekendToday = isWeekend(todayStr);

  const [currH, currM] = nowSpTime.split(':').map(Number);
  const currentMinuteOfDay = (currH || 0) * 60 + (currM || 0);

  if (isWeekendToday || currentMinuteOfDay >= 18 * 60 || currentMinuteOfDay < 7 * 60 + 30) {
    return true;
  }

  const isPosRecepcao = currentMinuteOfDay >= 17 * 60 + 15;
  if (isQueue && isPosRecepcao) {
    return true;
  }

  const timeStr = isQueue
    ? r.emissao && r.emissao !== '—'
      ? r.emissao
      : null
    : r.inicioAtendimento && r.inicioAtendimento !== '—'
      ? r.inicioAtendimento
      : r.chamada && r.chamada !== '—'
        ? r.chamada
        : r.emissao !== '—'
          ? r.emissao
          : null;

  if (timeStr && /^\d{2}:\d{2}/.test(timeStr)) {
    const dStr = r.data || todayStr;
    const timeMs = new Date(`${dStr}T${timeStr.substring(0, 5)}:00-03:00`).getTime();
    if (!isNaN(timeMs)) {
      const elapsedMinutes = (now - timeMs) / 60000;
      if (isPosRecepcao && elapsedMinutes > 15) {
        return true;
      }
      const maxAllowed = isQueue ? 90 : 60;
      if (elapsedMinutes > maxAllowed) {
        return true;
      }
    }
  } else if (isPosRecepcao) {
    return true;
  }

  return false;
}

export function sanitizeRealtime(rt: RealtimeData): RealtimeData {
  return {
    fila: (rt?.fila || []).map(sanitizeRecord).filter((r) => !isRealtimeRecordExpired(r, true)),
    emAtendimento: (rt?.emAtendimento || [])
      .map(sanitizeRecord)
      .filter((r) => !isRealtimeRecordExpired(r, false)),
  };
}
