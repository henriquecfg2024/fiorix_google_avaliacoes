/**
 * Gerador executivo de Relatório de Produtividade do Escrevente em PDF (A4 vetorial).
 * Renderiza gráficos vetoriais nítidos (barras empilhadas e barras de distribuição)
 * usando jsPDF + jspdf-autotable diretamente no navegador.
 */

import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { ProdutividadeEscreventeDTO } from '@/lib/qualificacao-registral/produtividade-escrevente-engine';

function pdfSafe(raw: string | null | undefined): string {
  return String(raw ?? '')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2022|\u00B7/g, ' - ')
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/\u2026/g, '...')
    .replace(/[^\t\n\r\x20-\x7E\u00A0-\u00FF]/g, '');
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return [79, 70, 229];
  return [
    Number.parseInt(clean.slice(0, 2), 16),
    Number.parseInt(clean.slice(2, 4), 16),
    Number.parseInt(clean.slice(4, 6), 16),
  ];
}

function formatDateTimeBr(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function sanitizeFilePart(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 36);
}

export function gerarRelatorioProdutividadePdf(
  dados: ProdutividadeEscreventeDTO,
  opcoes?: { destinatarioGestor?: string; observacaoEscrevente?: string },
): string {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = 210;
  const pageH = 297;
  const margin = 14;
  const contentW = pageW - margin * 2; // 182 mm

  // --- CABEÇALHO INSTITUCIONAL ---
  doc.setFillColor(15, 23, 42); // Slate 900
  doc.rect(0, 0, pageW, 29, 'F');
  doc.setFillColor(79, 70, 229); // Indigo 600
  doc.rect(0, 29, pageW, 1.8, 'F');

  doc.setTextColor(199, 210, 254); // Indigo 200
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.text(
    pdfSafe(`${dados.escrevente.tenantNome.toUpperCase()}  |  FIORIX - ASSISTENTE REGISTRAL`),
    margin,
    10,
  );

  const isDiario = dados.periodo.codigo === 'hoje' || dados.periodo.codigo === 'data';
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14.5);
  doc.text(
    isDiario
      ? 'RELATÓRIO DE PRODUTIVIDADE DIÁRIA'
      : 'RELATÓRIO DE PRODUTIVIDADE DO ESCREVENTE',
    margin,
    19,
  );

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(203, 213, 225);
  doc.text(pdfSafe(`Emitido em ${formatDateTimeBr(dados.periodo.geradoEmIso)} (BRT)`), margin, 25);

  // Pill de período no canto direito do cabeçalho
  const pillText = pdfSafe(dados.periodo.label);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  const pillW = Math.min(72, Math.max(36, doc.getTextWidth(pillText) + 10));
  const pillX = pageW - margin - pillW;
  doc.setFillColor(55, 48, 163); // Indigo 800
  doc.roundedRect(pillX, 11.5, pillW, 9, 2.5, 2.5, 'F');
  doc.setTextColor(255, 255, 255);
  doc.text(pillText, pillX + pillW / 2, 17.2, { align: 'center', maxWidth: pillW - 4 });

  // --- BLOCO DE IDENTIFICAÇÃO ---
  let y = 35;
  const dest = opcoes?.destinatarioGestor?.trim() || '';
  const idBoxH = dest ? 21 : 16.5;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  doc.roundedRect(margin, y, contentW, idBoxH, 2.2, 2.2, 'FD');

  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.setFont('helvetica', 'bold');
  doc.text('ESCREVENTE', margin + 4, y + 5.5);
  doc.text('FUNÇÃO / OUTORGA', margin + 96, y + 5.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text(pdfSafe(dados.escrevente.nome), margin + 4, y + 11, { maxWidth: 88 });
  doc.text(pdfSafe(dados.escrevente.papelRegistralLabel), margin + 96, y + 11, { maxWidth: 82 });

  if (dest) {
    doc.setFontSize(8);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(100, 116, 139);
    doc.text('DESTINATÁRIO (GESTOR):', margin + 4, y + 17.2);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(15, 23, 42);
    doc.text(pdfSafe(dest), margin + 46, y + 17.2, { maxWidth: contentW - 50 });
  }

  y += idBoxH + 5;

  // --- 4 CARDS DE INDICADORES (KPIs) ---
  const kpiGap = 4;
  const kpiW = (contentW - kpiGap * 3) / 4;
  const kpiH = 22;
  const kpis = [
    {
      label: 'PROTOCOLOS TRABALHADOS',
      value: String(dados.kpis.protocolosTrabalhados),
      sub: `Média: ${dados.kpis.mediaDiaria.toLocaleString('pt-BR')} / dia`,
      accent: '#4F46E5',
    },
    {
      label: 'CONFERIDOS / HOMOLOGADOS',
      value: String(dados.kpis.conferidosHomologados),
      sub: 'Prontos para o WebRI',
      accent: '#059669',
    },
    {
      label: 'NOTAS DEVOLUTIVAS',
      value: String(dados.kpis.notasDevolutivas),
      sub: `Em análise: ${dados.kpis.emAndamento}`,
      accent: '#E11D48',
    },
    {
      label: 'TAXA DE CONCLUSÃO',
      value: `${dados.kpis.taxaConclusaoPct}%`,
      sub: `Docs exportados: ${dados.kpis.documentosExportados}`,
      accent: '#D97706',
    },
  ];

  kpis.forEach((k, idx) => {
    const x = margin + idx * (kpiW + kpiGap);
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.3);
    doc.roundedRect(x, y, kpiW, kpiH, 2.2, 2.2, 'FD');

    const [r, g, b] = hexToRgb(k.accent);
    doc.setFillColor(r, g, b);
    doc.rect(x, y, kpiW, 2.2, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.2);
    doc.setTextColor(100, 116, 139);
    doc.text(pdfSafe(k.label), x + 3.5, y + 6.8, { maxWidth: kpiW - 7 });

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(16);
    doc.setTextColor(15, 23, 42);
    doc.text(k.value, x + 3.5, y + 14.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.8);
    doc.setTextColor(71, 85, 105);
    doc.text(pdfSafe(k.sub), x + 3.5, y + 19.2, { maxWidth: kpiW - 7 });
  });

  y += kpiH + 5;

  // --- DOIS GRÁFICOS VETORIAIS LADO A LADO ---
  const chartH = 58;
  const leftW = 114;
  const rightX = margin + leftW + 4;
  const rightW = contentW - leftW - 4; // 64 mm

  // Card esquerdo: Gráfico de Barras Empilhadas
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(margin, y, leftW, chartH, 2.2, 2.2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  doc.text(
    dados.periodo.modoGrafico === 'HORARIO'
      ? 'Evolução da Produtividade por Hora'
      : 'Evolução Diária de Protocolos',
    margin + 4,
    y + 6.5,
  );

  // Legenda compacta
  const legends = [
    { label: 'Conferidos', color: '#059669' },
    { label: 'Notas Dev.', color: '#E11D48' },
    { label: 'Em análise', color: '#2563EB' },
  ];
  let legX = margin + 4;
  doc.setFontSize(6.5);
  doc.setFont('helvetica', 'normal');
  for (const lg of legends) {
    const [r, g, b] = hexToRgb(lg.color);
    doc.setFillColor(r, g, b);
    doc.circle(legX + 1.2, y + 10.6, 1.1, 'F');
    doc.setTextColor(71, 85, 105);
    doc.text(lg.label, legX + 3.4, y + 11.4);
    legX += doc.getTextWidth(lg.label) + 7.5;
  }

  const plotX = margin + 10;
  const plotY = y + 16;
  const plotW = leftW - 14;
  const plotH = chartH - 25;
  const maxTotal = Math.max(1, ...dados.serieGrafico.map((p) => p.total));
  const yMax = Math.max(4, Math.ceil(maxTotal / 2) * 2);

  // Grid horizontal
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.2);
  const ticks = 4;
  for (let t = 0; t <= ticks; t++) {
    const val = Math.round((yMax / ticks) * t);
    const ty = plotY + plotH - (plotH * t) / ticks;
    doc.line(plotX, ty, plotX + plotW, ty);
    doc.setFontSize(6);
    doc.setTextColor(100, 116, 139);
    doc.text(String(val), plotX - 1.8, ty + 1, { align: 'right' });
  }

  const n = Math.max(1, dados.serieGrafico.length);
  const slotW = plotW / n;
  const barW = Math.min(7.5, Math.max(1.8, slotW * 0.66));
  const labelStep = n > 20 ? 3 : n > 14 ? 2 : 1;

  if (dados.kpis.protocolosTrabalhados === 0) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(7.5);
    doc.setTextColor(148, 163, 184);
    doc.text(
      'Nenhuma movimentação registrada neste período.',
      plotX + plotW / 2,
      plotY + plotH / 2,
      { align: 'center' },
    );
  } else {
    dados.serieGrafico.forEach((pt, idx) => {
      const bx = plotX + idx * slotW + (slotW - barW) / 2;
      let currentTop = plotY + plotH;

      const drawSeg = (qty: number, hex: string) => {
        if (qty <= 0) return;
        const h = (qty / yMax) * plotH;
        const [r, g, b] = hexToRgb(hex);
        doc.setFillColor(r, g, b);
        doc.rect(bx, currentTop - h, barW, h, 'F');
        currentTop -= h;
      };

      drawSeg(pt.conferidos, '#059669');
      drawSeg(pt.notasDevolutivas, '#E11D48');
      drawSeg(pt.emAnalise, '#2563EB');

      if (pt.total > 0 && n <= 16) {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(5.5);
        doc.setTextColor(30, 41, 59);
        doc.text(String(pt.total), bx + barW / 2, currentTop - 1, { align: 'center' });
      }
    });
  }

  // Labels eixo X
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(5.5);
  doc.setTextColor(71, 85, 105);
  dados.serieGrafico.forEach((pt, idx) => {
    if (idx % labelStep !== 0 && idx !== n - 1) return;
    const lx = plotX + idx * slotW + slotW / 2;
    doc.text(pt.label, lx, plotY + plotH + 3.8, { align: 'center' });
  });

  // Card direito: Distribuição por Resultado
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(rightX, y, rightW, chartH, 2.2, 2.2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  doc.text('Distribuição por Resultado', rightX + 4, y + 6.5);

  let dy = y + 14.5;
  for (const dist of dados.distribuicaoStatus) {
    const [r, g, b] = hexToRgb(dist.corHex);
    doc.setFillColor(r, g, b);
    doc.circle(rightX + 5.2, dy - 1, 1.1, 'F');

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.8);
    doc.setTextColor(30, 41, 59);
    doc.text(pdfSafe(dist.label), rightX + 7.5, dy, { maxWidth: rightW - 22 });

    doc.setFont('helvetica', 'bold');
    doc.text(`${dist.quantidade} (${dist.percentual}%)`, rightX + rightW - 4, dy, {
      align: 'right',
    });

    // Barra proporcional
    const trkX = rightX + 4;
    const trkW = rightW - 8;
    doc.setFillColor(241, 245, 249);
    doc.roundedRect(trkX, dy + 1.8, trkW, 2.8, 1, 1, 'F');
    if (dist.percentual > 0) {
      const fillW = Math.max(2, (trkW * Math.min(100, dist.percentual)) / 100);
      doc.setFillColor(r, g, b);
      doc.roundedRect(trkX, dy + 1.8, fillW, 2.8, 1, 1, 'F');
    }
    dy += 10.2;
  }

  // Resumo rápido no rodapé do card direito
  doc.setDrawColor(226, 232, 240);
  doc.line(rightX + 4, y + chartH - 12.5, rightX + rightW - 4, y + chartH - 12.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.8);
  doc.setTextColor(71, 85, 105);
  doc.text(`Total de eventos auditados:`, rightX + 4, y + chartH - 7.8);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text(String(dados.kpis.totalEventos), rightX + rightW - 4, y + chartH - 7.8, {
    align: 'right',
  });
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(71, 85, 105);
  doc.text(`Docs exportados (.docx/.rtf):`, rightX + 4, y + chartH - 3.6);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text(String(dados.kpis.documentosExportados), rightX + rightW - 4, y + chartH - 3.6, {
    align: 'right',
  });

  y += chartH + 5;

  // --- OBSERVAÇÃO OPCIONAL DO ESCREVENTE ---
  const obs = opcoes?.observacaoEscrevente?.trim() || '';
  if (obs) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    const wrapped = doc.splitTextToSize(pdfSafe(obs), contentW - 8) as string[];
    const obsH = Math.max(12, 8 + wrapped.length * 3.6);
    doc.setFillColor(238, 242, 255); // Indigo 50
    doc.setDrawColor(199, 210, 254);
    doc.roundedRect(margin, y, contentW, obsH, 2, 2, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(55, 48, 163);
    doc.text('OBSERVAÇÕES DO ESCREVENTE', margin + 4, y + 4.8);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(30, 41, 59);
    doc.text(wrapped, margin + 4, y + 8.8);
    y += obsH + 4.5;
  }

  // --- TABELA DETALHADA DE PROTOCOLOS ---
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(15, 23, 42);
  doc.text(
    `Detalhamento dos Protocolos Trabalhados (${dados.protocolosDetalhados.length})`,
    margin,
    y + 3,
  );
  y += 5;

  if (dados.protocolosDetalhados.length === 0) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text('Nenhum protocolo trabalhado no período selecionado.', margin, y + 6);
  } else {
    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin, bottom: 18 },
      head: [['Protocolo', 'Natureza do Título', 'Matrícula(s)', 'Situação', 'Ações', 'Última Atividade']],
      body: dados.protocolosDetalhados.map((p) => [
        pdfSafe(p.numeroProtocolo),
        pdfSafe(p.naturezaTitulo || 'Não informada'),
        pdfSafe(p.matriculas.length > 0 ? p.matriculas.slice(0, 3).join(', ') : '-'),
        pdfSafe(p.statusLabel),
        String(p.acoesNoPeriodo),
        pdfSafe(formatDateTimeBr(p.ultimaAcaoEmIso)),
      ]),
      theme: 'striped',
      headStyles: {
        fillColor: [30, 41, 59],
        textColor: [255, 255, 255],
        fontSize: 7.5,
        fontStyle: 'bold',
        cellPadding: 2.2,
      },
      bodyStyles: {
        fontSize: 7.2,
        textColor: [30, 41, 59],
        cellPadding: 2,
      },
      alternateRowStyles: {
        fillColor: [248, 250, 252],
      },
      columnStyles: {
        0: { cellWidth: 20, fontStyle: 'bold' },
        1: { cellWidth: 58 },
        2: { cellWidth: 24 },
        3: { cellWidth: 30 },
        4: { cellWidth: 14, halign: 'center' },
        5: { cellWidth: 36 },
      },
    });
  }

  // --- RODAPÉ EM TODAS AS PÁGINAS ---
  const totalPages = doc.getNumberOfPages();
  const emitidoStr = formatDateTimeBr(dados.periodo.geradoEmIso);
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.25);
    doc.line(margin, pageH - 12, pageW - margin, pageH - 12);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.8);
    doc.setTextColor(100, 116, 139);
    doc.text(
      pdfSafe('FIORIX - Relatorio de Produtividade do Escrevente (dados pessoais e auditaveis)'),
      margin,
      pageH - 7.8,
    );
    doc.text(
      pdfSafe(`Pagina ${p} de ${totalPages}  |  Emitido em ${emitidoStr}`),
      pageW - margin,
      pageH - 7.8,
      { align: 'right' },
    );
  }

  const nomeSlug = sanitizeFilePart(dados.escrevente.nome) || 'Escrevente';
  const fileName = `Produtividade_${nomeSlug}_${dados.periodo.dataRef}.pdf`;
  doc.save(fileName);
  return fileName;
}
