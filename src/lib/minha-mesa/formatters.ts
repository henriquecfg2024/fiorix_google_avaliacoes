/**
 * Formatadores puros para exibição legível na tela INÍCIO / Minha Mesa.
 */

const MAPA_REGISTRAL_STATUS_LABELS: Record<string, string> = {
  MES_VIGENTE: 'Mês vigente',
  CONCLUIDO: 'Concluído',
  VALIDADO_ONR: 'Validado ONR',
  ENVIADO_PARCIAL: 'Enviado parcial',
  ENVIO_RETROATIVO: 'Envio retroativo',
  AUSENCIA_DECLARADA: 'Ausência declarada',
  ANTERIOR_EXIGENCIA: 'Anterior à exigência',
  PENDENTE: 'Pendente',
  EM_ABERTO: 'Pendente',
};

export function formatMapaRegistralStatus(status: string | null | undefined): string {
  if (!status) return '—';
  const normalized = status.trim().toUpperCase();
  if (!normalized) return '—';
  const mapped = MAPA_REGISTRAL_STATUS_LABELS[normalized];
  if (mapped) return mapped;
  const cleaned = normalized.replace(/_/g, ' ').toLowerCase();
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}
