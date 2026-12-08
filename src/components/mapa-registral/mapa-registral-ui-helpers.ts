import type {
  MapaRegistralCompetenciaDTO,
  MapaRegistralCompetenciaStatus,
  MapaRegistralExportacaoDTO,
  MapaRegistralItemStatus,
  MapaRegistralNatureza,
} from '@/lib/mapa-registral/types';

export type MapaSituacaoFiltro = 'TODAS' | 'APTO' | 'PENDENCIA';

export const MESES_MAPA = [
  { value: 1, label: 'Janeiro' },
  { value: 2, label: 'Fevereiro' },
  { value: 3, label: 'Março' },
  { value: 4, label: 'Abril' },
  { value: 5, label: 'Maio' },
  { value: 6, label: 'Junho' },
  { value: 7, label: 'Julho' },
  { value: 8, label: 'Agosto' },
  { value: 9, label: 'Setembro' },
  { value: 10, label: 'Outubro' },
  { value: 11, label: 'Novembro' },
  { value: 12, label: 'Dezembro' },
] as const;

export function escapeHtml(raw: unknown): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function buildAnosMapa(baseYear: number): number[] {
  const top = Math.max(baseYear, new Date().getFullYear());
  const out: number[] = [];
  for (let y = top; y >= 2024; y -= 1) {
    out.push(y);
  }
  return out;
}

export function formatarDataBr(iso: string | null | undefined): string {
  if (!iso) return '—';
  const clean = String(iso).slice(0, 10);
  const parts = clean.split('-');
  if (parts.length !== 3) return iso;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

export function formatarDataHoraBr(iso: string | null | undefined): string {
  if (!iso) return '—';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return dt.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function labelNatureza(n: MapaRegistralNatureza | string): string {
  return n === 'URBANO_FEDERAL' ? 'Urbano Federal' : 'Rural';
}

export function labelItemStatus(status: MapaRegistralItemStatus | string): string {
  if (status === 'APTO') return 'Apto ONR';
  if (status === 'COM_PENDENCIA') return 'Com Pendência';
  if (status === 'DESCARTADO') return 'Descartado';
  return 'Pendente Revisão';
}

export function labelCompetenciaStatus(status: MapaRegistralCompetenciaStatus | string): string {
  switch (status) {
    case 'ANTERIOR_EXIGENCIA':
      return 'Anterior à exigência';
    case 'CONCLUIDO':
      return 'Enviado';
    case 'ENVIO_RETROATIVO':
      return 'Envio Retroativo';
    case 'AUSENCIA_DECLARADA':
      return 'Ausência Declarada';
    case 'ENVIADO_PARCIAL':
      return 'Enviado Parcial';
    case 'VALIDADO_ONR':
      return 'Validado ONR (0 erros)';
    case 'EM_REVISAO':
      return 'Em Revisão';
    case 'EM_ATRASO':
      return 'Em Atraso';
    case 'MES_VIGENTE':
      return 'Mês Vigente';
    default:
      return 'Aguardando Envio';
  }
}

export function formatarProtocoloOuAusenciaCompetencia(c: MapaRegistralCompetenciaDTO): string {
  const protList = [
    ...(Array.isArray(c.protocolosEnvioOnr) ? c.protocolosEnvioOnr : []),
    ...(c.ausenciaProtocoloOnr ? [c.ausenciaProtocoloOnr] : []),
  ]
    .map((p) => String(p || '').trim())
    .filter(Boolean);
  const unicos = [...new Set(protList)];
  return unicos.length > 0 ? unicos.join(' · ') : '—';
}

export function triggerDownloadBlob(
  content: string | Blob,
  fileName: string,
  mime = 'application/json',
) {
  const blob =
    content instanceof Blob
      ? content
      : new Blob([content], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function imprimirHtmlA4(html: string): () => void {
  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);

  const doc = iframe.contentWindow?.document;
  if (doc) {
    doc.open();
    doc.write(html);
    doc.close();
    setTimeout(() => {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    }, 200);
  }

  return () => {
    if (iframe.parentNode) {
      iframe.parentNode.removeChild(iframe);
    }
  };
}

export function gerarHtmlComprovanteMapaRegistral(exp: MapaRegistralExportacaoDTO): string {
  const mesPad = String(exp.mes).padStart(2, '0');
  const escopoLabel =
    exp.escopo === 'AUSENCIA_ATOS'
      ? 'Declaração de Ausência de Atos'
      : exp.escopo === 'RURAL'
        ? 'Imóveis Rurais (tipo_imovel = 2)'
        : 'Imóveis Urbanos Federais (tipo_imovel = 1)';
  const seloValidacao = exp.validadoOnr
    ? 'Validador ONR v1.3.0: VÁLIDO (0 erros)'
    : `Rascunho de Revisão · ${exp.errosOnrCount} erro(s) pendente(s)`;

  const linhasItens =
    exp.itensResumo.length > 0
      ? exp.itensResumo
          .map(
            (it) => `<tr>
              <td>${escapeHtml(it.matricula)}</td>
              <td>${escapeHtml(it.cnm || '—')}</td>
              <td>${escapeHtml(it.atoTipo || '—')}</td>
              <td>${escapeHtml(formatarDataBr(it.dataAto))}</td>
              <td>${it.decisaoJud ? 'Sim (Decisão Jud.)' : 'Não'}</td>
            </tr>`,
          )
          .join('')
      : `<tr><td colspan="5">Nenhum imóvel incluído (Declaração formal de ausência de atos).</td></tr>`;

  const linhasDescartados =
    exp.descartadosResumo.length > 0
      ? exp.descartadosResumo
          .map(
            (d) => `<tr>
              <td>${escapeHtml(d.matricula)}</td>
              <td>${escapeHtml(labelNatureza(d.natureza))}</td>
              <td>${escapeHtml(d.atoTipo || '—')}</td>
              <td>${escapeHtml(d.motivoDescarte || 'Descartado na auditoria')}</td>
            </tr>`,
          )
          .join('')
      : `<tr><td colspan="4">Nenhum candidato descartado nesta competência.</td></tr>`;

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8" />
<title>Comprovante ITN 003 v1.3.0 — ${escapeHtml(exp.nomeArquivoJson)}</title>
<style>
  @page { size: A4; margin: 14mm; }
  body { font-family: Arial, sans-serif; color: #0f172a; font-size: 11px; line-height: 1.45; }
  .header { border-bottom: 2px solid #0f172a; padding-bottom: 8px; margin-bottom: 14px; }
  .sub { font-size: 9px; color: #475569; font-weight: bold; letter-spacing: 0.05em; }
  h1 { font-size: 16px; margin: 4px 0 0; }
  .box { border: 1px solid #cbd5e1; background: #f8fafc; border-radius: 6px; padding: 10px; margin-bottom: 12px; }
  .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
  .lbl { font-size: 9px; text-transform: uppercase; color: #64748b; font-weight: bold; }
  .val { font-size: 11px; font-weight: bold; color: #0f172a; word-break: break-all; }
  .mono { font-family: Consolas, monospace; font-size: 10px; }
  .selo { display: inline-block; padding: 4px 8px; border-radius: 4px; font-weight: bold; font-size: 10px;
    background: ${exp.validadoOnr ? '#ecfdf5' : '#fffbeb'};
    color: ${exp.validadoOnr ? '#065f46' : '#92400e'};
    border: 1px solid ${exp.validadoOnr ? '#a7f3d0' : '#fde68a'}; }
  table { width: 100%; border-collapse: collapse; margin-top: 6px; margin-bottom: 12px; }
  th, td { border: 1px solid #cbd5e1; padding: 5px 6px; text-align: left; font-size: 10px; }
  th { background: #e2e8f0; font-weight: bold; }
  h2 { font-size: 12px; margin: 10px 0 4px; color: #1e293b; }
</style>
</head>
<body>
  <div class="header">
    <div class="sub">7º OFICIAL DE REGISTRO DE IMÓVEIS DE SÃO PAULO · CNS ${escapeHtml(exp.cns)} · PROV. CNJ 195/2025</div>
    <h1>COMPROVANTE DE EXPORTAÇÃO / CONFORMIDADE — MAPA REGISTRAL (ITN 003 v1.3.0)</h1>
  </div>

  <div class="box grid">
    <div><div class="lbl">Competência</div><div class="val">${escapeHtml(mesPad)}/${escapeHtml(exp.ano)}</div></div>
    <div><div class="lbl">Escopo</div><div class="val">${escapeHtml(escopoLabel)}</div></div>
    <div><div class="lbl">Arquivo Gerado</div><div class="val mono">${escapeHtml(exp.nomeArquivoJson)}</div></div>
    <div><div class="lbl">Gerado em / Responsável</div><div class="val">${escapeHtml(formatarDataHoraBr(exp.geradoEm))} · ${escapeHtml(exp.geradoPorNome || 'Operador')}</div></div>
    <div><div class="lbl">Protocolo ONR</div><div class="val">${escapeHtml(exp.protocoloOnr || 'Aguardando confirmação manual')}</div></div>
    <div><div class="lbl">Selo de Validação</div><div class="selo">${escapeHtml(seloValidacao)}</div></div>
  </div>

  <div class="box">
    <div class="lbl">Assinatura de Integridade (SHA-256)</div>
    <div class="val mono">${escapeHtml(exp.sha256)}</div>
  </div>

  <h2>1. Relação de Matrículas / Atos Incluídos (${exp.qtdImoveis})</h2>
  <table>
    <thead><tr><th>Matrícula</th><th>CNM</th><th>Ato</th><th>Data do Ato</th><th>Decisão Judicial</th></tr></thead>
    <tbody>${linhasItens}</tbody>
  </table>

  <h2>2. Relação de Candidatos Descartados na Auditoria com Justificativa (${exp.descartadosResumo.length})</h2>
  <table>
    <thead><tr><th>Matrícula</th><th>Natureza</th><th>Ato</th><th>Motivo / Justificativa</th></tr></thead>
    <tbody>${linhasDescartados}</tbody>
  </table>
</body>
</html>`;
}
