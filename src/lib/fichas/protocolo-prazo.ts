export const CONCLUDED_PROTOCOLO_STATUSES = new Set([
  'FINALIZADO',
  'REGISTRADO',
  'DEVOLVIDO',
  'ENTREGUE',
  'CONCLUIDO',
  'CONCLUÍDO',
  'CANCELADO',
]);

export function isStatusConcluido(status: string | null | undefined): boolean {
  if (!status) return false;
  const upper = String(status).trim().toUpperCase();
  return CONCLUDED_PROTOCOLO_STATUSES.has(upper);
}

export function isTarefaDeConclusaoOuSaida(tarefa: {
  tarefa?: string | null;
  situacao?: string | null;
  situacao_tarefa?: string | null;
  setorNum?: number;
  data_finalizacao?: string | Date | null;
}): boolean {
  if (tarefa.setorNum === 11) return true;
  const upper = String(tarefa.tarefa ?? '').trim().toUpperCase();
  if (!upper) return false;

  if (
    upper.includes('SAÍDA') ||
    upper.includes('SAIDA') ||
    upper.includes('ENTREGA') ||
    upper.includes('BALCÃO REGISTRADO') ||
    upper.includes('BALCAO REGISTRADO') ||
    upper.includes('BALCÃO DEVOLVIDO') ||
    upper.includes('BALCAO DEVOLVIDO')
  ) {
    return true;
  }

  if (upper === 'REGISTRO') {
    const sit = String(tarefa.situacao ?? tarefa.situacao_tarefa ?? '').trim().toUpperCase();
    return (
      sit === 'FINALIZADA' ||
      sit === 'CONCLUÍDA' ||
      sit === 'CONCLUIDA' ||
      Boolean(tarefa.data_finalizacao)
    );
  }

  return false;
}

export interface EvaluateProtocoloPrazoInput {
  trajetoria?: {
    desfecho?: string | null;
    status?: string | null;
    ultimoSetorNum?: number | null;
    dtRetirada?: string | null;
    dtDevolucao?: string | null;
  } | null;
  metas?: {
    status?: string | null;
    atrasoDias?: number | null;
    dtEntregaReal?: string | Date | null;
    d8Impressao?: string | Date | null;
    d9Preparacao?: string | Date | null;
    d9Conferencia?: string | Date | null;
    d10Entrega?: string | Date | null;
    dBalcaoRegistrado?: string | Date | null;
    dBalcaoDevolvido?: string | Date | null;
  } | null;
  bi?: {
    isRegistrado?: boolean | null;
    isDevolucao?: boolean | null;
    diasAtraso?: number | null;
  } | null;
  tarefas?: Array<{
    tarefa?: string | null;
    situacao?: string | null;
    situacao_tarefa?: string | null;
    setorNum?: number;
    data_finalizacao?: string | Date | null;
  }> | null;
  hasProdutividadeSaida?: boolean;
  hasProdutividadeRegistrado?: boolean;
}

export interface ProtocoloPrazoStatus {
  isConcluido: boolean;
  motivoConclusao:
    | 'REGISTRADO_SETOR_11'
    | 'SETOR_11'
    | 'REGISTRADO'
    | 'DEVOLVIDO'
    | 'FINALIZADO'
    | null;
  emAtrasoAtivo: boolean;
  atrasoAtivoDias: number;
  atrasoHistoricoDias: number | null;
  badgeLabel: string;
}

export function evaluateProtocoloPrazo(
  input: EvaluateProtocoloPrazoInput
): ProtocoloPrazoStatus {
  const {
    trajetoria,
    metas,
    bi,
    tarefas,
    hasProdutividadeSaida,
    hasProdutividadeRegistrado,
  } = input;

  const isSetor11 =
    trajetoria?.ultimoSetorNum === 11 ||
    Boolean(metas?.d10Entrega || metas?.dtEntregaReal || trajetoria?.dtRetirada) ||
    Boolean(hasProdutividadeSaida) ||
    (tarefas ?? []).some(
      (t) => t.setorNum === 11 || /SA[IÍ]DA|ENTREGA/i.test(t.tarefa ?? '')
    );

  const isRegistrado =
    trajetoria?.desfecho === 'REGISTRADO' ||
    bi?.isRegistrado === true ||
    Boolean(hasProdutividadeRegistrado) ||
    Boolean(
      metas?.dBalcaoRegistrado ||
        metas?.d8Impressao ||
        metas?.d9Preparacao ||
        metas?.d9Conferencia
    ) ||
    String(metas?.status ?? '').trim().toUpperCase() === 'REGISTRADO' ||
    (tarefas ?? []).some(
      (t) =>
        isTarefaDeConclusaoOuSaida(t) &&
        /REGISTRO|BALC[AÃ]O REGISTRADO/i.test(t.tarefa ?? '')
    );

  const isDevolvido =
    !isRegistrado &&
    (trajetoria?.desfecho === 'DEVOLVIDO' ||
      bi?.isDevolucao === true ||
      Boolean(metas?.dBalcaoDevolvido || trajetoria?.dtDevolucao) ||
      String(metas?.status ?? '').trim().toUpperCase() === 'DEVOLVIDO');

  const isStatusFinal =
    isStatusConcluido(metas?.status) || isStatusConcluido(trajetoria?.status);

  const isConcluido = isSetor11 || isRegistrado || isDevolvido || isStatusFinal;

  const rawAtraso = metas?.atrasoDias ?? bi?.diasAtraso ?? null;
  const positiveRaw =
    typeof rawAtraso === 'number' && Number.isFinite(rawAtraso) && rawAtraso > 0
      ? Math.trunc(rawAtraso)
      : 0;

  if (isConcluido) {
    let motivoConclusao: ProtocoloPrazoStatus['motivoConclusao'];
    let badgeLabel: string;

    if (isRegistrado && isSetor11) {
      motivoConclusao = 'REGISTRADO_SETOR_11';
      badgeLabel = 'Concluído (Setor 11) · Sem atraso';
    } else if (isSetor11) {
      motivoConclusao = 'SETOR_11';
      badgeLabel = 'Setor 11 (Saída) · Sem atraso';
    } else if (isRegistrado) {
      motivoConclusao = 'REGISTRADO';
      badgeLabel = 'Registrado · Sem atraso';
    } else if (isDevolvido) {
      motivoConclusao = 'DEVOLVIDO';
      badgeLabel = 'Devolvido · Sem atraso';
    } else {
      motivoConclusao = 'FINALIZADO';
      badgeLabel = 'Finalizado · Sem atraso';
    }

    return {
      isConcluido: true,
      motivoConclusao,
      emAtrasoAtivo: false,
      atrasoAtivoDias: 0,
      atrasoHistoricoDias: positiveRaw > 0 ? positiveRaw : null,
      badgeLabel,
    };
  }

  return {
    isConcluido: false,
    motivoConclusao: null,
    emAtrasoAtivo: positiveRaw > 0,
    atrasoAtivoDias: positiveRaw,
    atrasoHistoricoDias: null,
    badgeLabel:
      positiveRaw > 0 ? `${positiveRaw}d de atraso` : 'Sem atraso registrado',
  };
}
