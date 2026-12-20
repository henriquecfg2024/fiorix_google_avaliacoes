import { toast } from 'sonner';
import {
  DIAS_NOMES,
  ROTULO_COLUNA_ORDEM,
  escapeHtml,
  formatarDataCurta,
  type CanalFiltro,
  type ColunaOrdenacao,
  type FiltroHorario,
  type RegistroNormalizado,
} from './produtividade-helpers';

export interface ImpressaoListagemProdutividadeParams {
  escopo: 'pagina' | 'todos';
  registrosImprimir: RegistroNormalizado[];
  totalServicosTabela: number;
  paginaSeguraTabela: number;
  totalPaginasTabela: number;
  itensPorPagina: number;
  filtroCanal: CanalFiltro;
  startDate: string;
  endDate: string;
  sortBy: ColunaOrdenacao;
  sortOrder: 'asc' | 'desc';
  resumoCanal: {
    protocolos: number;
    certidoes: number;
    titulos: number;
  };
  filtroHorario: FiltroHorario | null;
  filtroTipo: string;
  filtroColaborador: string;
  buscaTabela: string;
}

export function abrirImpressaoListagemProdutividade(
  params: ImpressaoListagemProdutividadeParams
): void {
  const {
    escopo,
    registrosImprimir,
    totalServicosTabela,
    paginaSeguraTabela,
    totalPaginasTabela,
    itensPorPagina,
    filtroCanal,
    startDate,
    endDate,
    sortBy,
    sortOrder,
    resumoCanal,
    filtroHorario,
    filtroTipo,
    filtroColaborador,
    buscaTabela,
  } = params;

  if (registrosImprimir.length === 0) {
    toast.warning('Nenhum registro disponível para impressão com os filtros atuais.');
    return;
  }

  const printWin = window.open('', '_blank');
  if (!printWin) {
    toast.error('Permita pop-ups no navegador para abrir a listagem de impressão.');
    return;
  }

  const tituloCanal =
    filtroCanal === 'digital'
      ? 'Serviços Digitais · ONR'
      : filtroCanal === 'presencial'
        ? 'Serviços Presenciais · Balcão'
        : 'Todos os Canais Consolidados';

  const periodoTexto =
    startDate || endDate
      ? `${startDate ? formatarDataCurta(startDate) : 'Início'} a ${endDate ? formatarDataCurta(endDate) : 'Hoje'}`
      : 'Período integral';

  const escopoTexto =
    escopo === 'pagina'
      ? `Página ${paginaSeguraTabela} de ${totalPaginasTabela} (${registrosImprimir.length.toLocaleString('pt-BR')} registros)`
      : `Listagem completa filtrada (${registrosImprimir.length.toLocaleString('pt-BR')} registros)`;

  const ordemTexto = `${ROTULO_COLUNA_ORDEM[sortBy]} (${sortOrder === 'asc' ? 'Crescente' : 'Decrescente'})`;
  const filtrosExtras: string[] = [];
  if (filtroHorario) {
    filtrosExtras.push(
      `Horário: ${filtroHorario.dia ? `${DIAS_NOMES[filtroHorario.dia] || filtroHorario.dia} ` : ''}às ${filtroHorario.hora}h`
    );
  }
  if (filtroTipo !== 'TODOS') filtrosExtras.push(`Tipo: ${filtroTipo}`);
  if (filtroColaborador !== 'TODOS') filtrosExtras.push(`Colaborador: ${filtroColaborador}`);
  if (buscaTabela.trim()) filtrosExtras.push(`Busca: "${buscaTabela.trim()}"`);

  const emitidoEm = new Date().toLocaleString('pt-BR');
  const offsetNumeracao = escopo === 'pagina' ? (paginaSeguraTabela - 1) * itensPorPagina : 0;

  const linhasHtml = registrosImprimir
    .map((item, idx) => {
      const dataCompleta = item.data
        ? `${formatarDataCurta(item.data)} · ${item.hora}`
        : item.dataHora;
      return `
          <tr>
            <td class="col-seq">${offsetNumeracao + idx + 1}</td>
            <td class="col-data">${escapeHtml(dataCompleta)}</td>
            <td class="col-num">${escapeHtml(String(item.numero).replace(/^#/, ''))}</td>
            <td>${escapeHtml(item.colaborador)}</td>
            <td>
              <span class="badge ${item.canal === 'Digital ONR' ? 'badge-digital' : 'badge-presencial'}">
                ${escapeHtml(item.canal)}
              </span>
            </td>
            <td>${escapeHtml(item.tipoDetalhado)}</td>
          </tr>
        `;
    })
    .join('');

  printWin.document.write(`<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <title>Relatório de Recepção e Serviços — 7º RI de São Paulo</title>
  <style>
    @page { size: A4 portrait; margin: 12mm; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 16px;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif;
      color: #0f172a;
      background: #ffffff;
      font-size: 11px;
      line-height: 1.4;
    }
    .header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 16px;
      border-bottom: 2px solid #0f172a;
      padding-bottom: 10px;
      margin-bottom: 12px;
    }
    .brand {
      font-size: 10px;
      font-weight: 800;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: #0369a1;
      margin-bottom: 2px;
    }
    .title { font-size: 16px; font-weight: 800; color: #0f172a; margin: 0; }
    .subtitle { font-size: 11px; color: #475569; margin: 2px 0 0 0; }
    .meta-right { text-align: right; font-size: 10px; color: #475569; white-space: nowrap; }
    .summary-grid {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 8px;
      margin-bottom: 10px;
    }
    .summary-card {
      border: 1px solid #cbd5e1;
      border-radius: 6px;
      padding: 7px 10px;
      background: #f8fafc;
    }
    .summary-label {
      font-size: 9px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: #64748b;
    }
    .summary-val { font-size: 14px; font-weight: 800; color: #0f172a; margin-top: 2px; }
    .filters-bar {
      font-size: 10px;
      color: #334155;
      background: #f1f5f9;
      border: 1px solid #e2e8f0;
      border-radius: 6px;
      padding: 6px 10px;
      margin-bottom: 12px;
    }
    table { width: 100%; border-collapse: collapse; font-size: 10.5px; }
    thead { display: table-header-group; }
    tr { break-inside: avoid; page-break-inside: avoid; }
    th {
      background: #0f172a;
      color: #ffffff;
      font-size: 9.5px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      text-align: left;
      padding: 7px 8px;
      border: 1px solid #0f172a;
    }
    td { padding: 6px 8px; border-bottom: 1px solid #e2e8f0; vertical-align: top; color: #1e293b; }
    tbody tr:nth-child(even) td { background: #f8fafc; }
    .col-seq { width: 34px; color: #64748b; font-family: monospace; text-align: right; }
    .col-data { width: 118px; white-space: nowrap; font-family: monospace; }
    .col-num { width: 92px; font-weight: 700; font-family: monospace; color: #1d4ed8; }
    .badge {
      display: inline-block;
      padding: 1px 6px;
      border-radius: 4px;
      font-size: 9.5px;
      font-weight: 700;
      border: 1px solid transparent;
      white-space: nowrap;
    }
    .badge-digital { background: #ecfdf5; color: #047857; border-color: #a7f3d0; }
    .badge-presencial { background: #f0f9ff; color: #0369a1; border-color: #bae6fd; }
    .footer {
      margin-top: 14px;
      padding-top: 8px;
      border-top: 1px solid #cbd5e1;
      display: flex;
      justify-content: space-between;
      font-size: 9.5px;
      color: #64748b;
    }
    @media print { body { padding: 0; } }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <div class="brand">7º Oficial de Registro de Imóveis de São Paulo • Sistema FIORIX</div>
      <h1 class="title">Relatório de Recepção — ${escapeHtml(tituloCanal)}</h1>
      <p class="subtitle">Período: ${escapeHtml(periodoTexto)} • ${escapeHtml(escopoTexto)}</p>
    </div>
    <div class="meta-right">
      <div><strong>Emitido em:</strong> ${escapeHtml(emitidoEm)}</div>
      <div><strong>Ordenação:</strong> ${escapeHtml(ordemTexto)}</div>
    </div>
  </div>

  <div class="summary-grid">
    <div class="summary-card">
      <div class="summary-label">Movimentações Filtradas</div>
      <div class="summary-val">${totalServicosTabela.toLocaleString('pt-BR')}</div>
    </div>
    <div class="summary-card">
      <div class="summary-label">Protocolos Únicos</div>
      <div class="summary-val">${resumoCanal.protocolos.toLocaleString('pt-BR')}</div>
    </div>
    <div class="summary-card">
      <div class="summary-label">Certidões / Títulos</div>
      <div class="summary-val">${resumoCanal.certidoes.toLocaleString('pt-BR')} / ${resumoCanal.titulos.toLocaleString('pt-BR')}</div>
    </div>
    <div class="summary-card">
      <div class="summary-label">Registros Impressos</div>
      <div class="summary-val">${registrosImprimir.length.toLocaleString('pt-BR')}</div>
    </div>
  </div>

  <div class="filters-bar">
    <strong>Escopo ativo:</strong> Canal: ${escapeHtml(tituloCanal)} | Ordem: ${escapeHtml(ordemTexto)}${
      filtrosExtras.length > 0 ? ` | ${escapeHtml(filtrosExtras.join(' | '))}` : ''
    }
  </div>

  <table>
    <thead>
      <tr>
        <th class="col-seq">#</th>
        <th class="col-data">Data / Hora</th>
        <th class="col-num">Serviço</th>
        <th>Colaborador</th>
        <th>Canal</th>
        <th>Tipo / Detalhe</th>
      </tr>
    </thead>
    <tbody>
      ${linhasHtml}
    </tbody>
  </table>

  <div class="footer">
    <span>7º Oficial de Registro de Imóveis de São Paulo • Gestão de Qualidade e Prazos</span>
    <span>Total impresso: ${registrosImprimir.length.toLocaleString('pt-BR')} de ${totalServicosTabela.toLocaleString('pt-BR')} movimentações</span>
  </div>
</body>
</html>`);
  printWin.document.close();
  setTimeout(() => {
    try {
      printWin.focus();
      printWin.print();
    } catch {
      // Ignora bloqueio de foco do navegador
    }
  }, 220);
}
