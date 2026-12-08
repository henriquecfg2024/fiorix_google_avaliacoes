import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type {
  MapaRegistralExportacaoDTO,
  MapaRegistralRelatorioDTO,
} from '@/lib/mapa-registral/types';
import {
  formatarDataBr,
  formatarDataHoraBr,
  formatarProtocoloOuAusenciaCompetencia,
  labelCompetenciaStatus,
  labelNatureza,
} from './mapa-registral-ui-helpers';

export function buildNomeArquivoComprovanteMapaPdf(exp: MapaRegistralExportacaoDTO): string {
  const base = (exp.nomeArquivoJson || `mapa_registral_${exp.id}.json`).replace(/[^a-zA-Z0-9._-]/g, '_');
  return base.toLowerCase().endsWith('.pdf') ? base : `${base}.pdf`;
}

export function gerarPdfComprovanteMapaRegistral(exp: MapaRegistralExportacaoDTO): Uint8Array {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const marginX = 12;
  const contentWidth = pageWidth - marginX * 2;
  const mesPad = String(exp.mes).padStart(2, '0');

  let y = 14;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `7º OFICIAL DE REGISTRO DE IMÓVEIS DE SÃO PAULO · CNS ${exp.cns} · PROV. CNJ 195/2025`,
    marginX,
    y,
  );

  y += 6;
  doc.setFontSize(14);
  doc.setTextColor(2, 6, 23);
  doc.text('COMPROVANTE MAPA REGISTRAL — ITN 003 v1.3.0 (ONR)', marginX, y);

  y += 3.5;
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.6);
  doc.line(marginX, y, pageWidth - marginX, y);

  y += 6;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(marginX, y, contentWidth, 34, 2, 2, 'FD');

  doc.setFontSize(8);
  doc.setTextColor(51, 65, 85);
  doc.text(`Competência: ${mesPad}/${exp.ano}`, marginX + 4, y + 6);
  doc.text(`Escopo: ${exp.escopo} (${exp.modoGeracao})`, marginX + contentWidth * 0.5, y + 6);
  doc.text(`Arquivo: ${exp.nomeArquivoJson}`, marginX + 4, y + 12);
  doc.text(`Responsável: ${exp.geradoPorNome || 'Operador'}`, marginX + contentWidth * 0.5, y + 12);
  doc.text(`Gerado em: ${formatarDataHoraBr(exp.geradoEm)}`, marginX + 4, y + 18);
  doc.text(
    `Validador ONR v1.3.0: ${exp.validadoOnr ? '0 erros (VÁLIDO)' : `${exp.errosOnrCount} erro(s)`}`,
    marginX + contentWidth * 0.5,
    y + 18,
  );
  doc.text(`Protocolo ONR: ${exp.protocoloOnr || 'Aguardando confirmação'}`, marginX + 4, y + 24);
  doc.setFont('courier', 'bold');
  doc.setFontSize(7.2);
  doc.text(`SHA-256: ${exp.sha256}`, marginX + 4, y + 30);

  y += 40;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text(`1. Matrículas / Atos Incluídos (${exp.qtdImoveis})`, marginX, y);

  autoTable(doc, {
    startY: y + 2,
    margin: { left: marginX, right: marginX },
    head: [['Matrícula', 'CNM', 'Ato', 'Data do Ato', 'Decisão Jud.']],
    body:
      exp.itensResumo.length > 0
        ? exp.itensResumo.map((i) => [
            String(i.matricula),
            i.cnm || '—',
            i.atoTipo || '—',
            formatarDataBr(i.dataAto),
            i.decisaoJud ? 'Sim' : 'Não',
          ])
        : [['—', '—', 'AUSÊNCIA DE ATOS', '—', '—']],
    styles: { fontSize: 8, cellPadding: 2 },
    headStyles: { fillColor: [15, 23, 42] },
  });

  const lastY = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? y + 24;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text(`2. Candidatos Descartados na Auditoria (${exp.descartadosResumo.length})`, marginX, lastY + 8);

  autoTable(doc, {
    startY: lastY + 10,
    margin: { left: marginX, right: marginX },
    head: [['Matrícula', 'Natureza', 'Ato', 'Justificativa / Motivo']],
    body:
      exp.descartadosResumo.length > 0
        ? exp.descartadosResumo.map((d) => [
            String(d.matricula),
            labelNatureza(d.natureza),
            d.atoTipo || '—',
            d.motivoDescarte || 'Descartado na conferência',
          ])
        : [['—', '—', '—', 'Nenhum candidato descartado no período']],
    styles: { fontSize: 7.8, cellPadding: 2 },
    headStyles: { fillColor: [51, 65, 85] },
  });

  return new Uint8Array(doc.output('arraybuffer'));
}

export function gerarPdfRelatorioCorreicaoMapaRegistral(
  relatorio: MapaRegistralRelatorioDTO,
): Uint8Array {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const marginX = 12;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `7º OFICIAL DE REGISTRO DE IMÓVEIS DE SÃO PAULO · CNS ${relatorio.cns} · RELATÓRIO DE ADIMPLÊNCIA CORREIÇÃO CGJ-SP`,
    marginX,
    13,
  );
  doc.setFontSize(14);
  doc.setTextColor(2, 6, 23);
  doc.text(
    `Mapa Registral — Consolidado ${relatorio.ano} (Provimento CNJ 195/2025 · ITN 003 v1.3.0)`,
    marginX,
    20,
  );

  autoTable(doc, {
    startY: 25,
    margin: { left: marginX, right: marginX },
    head: [[
      'Mês',
      'Status',
      'Prazo Legal',
      'Rurais',
      'Urbanos Fed.',
      'Aptos ONR',
      'Pendências',
      'Descartados',
      'Protocolo / Ausência',
    ]],
    body: relatorio.evolucaoMensal.map((c) => [
      `${String(c.mes).padStart(2, '0')} - ${c.mesLabel}`,
      labelCompetenciaStatus(c.status),
      formatarDataBr(c.prazoLegal),
      String(c.qtdRurais),
      String(c.qtdUrbanosFederais),
      String(c.qtdAptos),
      String(c.qtdComPendencia),
      String(c.qtdDescartados),
      formatarProtocoloOuAusenciaCompetencia(c),
    ]),
    styles: { fontSize: 8, cellPadding: 2 },
    headStyles: { fillColor: [15, 23, 42] },
  });

  const yAfterMonths =
    (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? 110;

  doc.setFontSize(10);
  doc.text('Lotes Gerados, Hashes SHA-256 e Protocolos de Envio ONR', marginX, yAfterMonths + 8);

  autoTable(doc, {
    startY: yAfterMonths + 11,
    margin: { left: marginX, right: marginX },
    head: [['Competência', 'Escopo', 'Arquivo', 'Imóveis', 'ONR v1.3.0', 'Protocolo ONR', 'SHA-256']],
    body:
      relatorio.exportacoes.filter((e) => e.statusEnvio !== 'SUBSTITUIDO').length > 0
        ? relatorio.exportacoes
            .filter((e) => e.statusEnvio !== 'SUBSTITUIDO')
            .map((e) => [
              `${String(e.mes).padStart(2, '0')}/${e.ano}`,
              `${e.escopo} (${e.modoGeracao})`,
              e.nomeArquivoJson,
              String(e.qtdImoveis),
              e.validadoOnr ? '0 erros' : `${e.errosOnrCount} erro(s)`,
              e.protocoloOnr || (e.enviadoEm ? 'Confirmado' : 'Aguardando envio'),
              e.sha256.slice(0, 24) + '...',
            ])
        : [['—', '—', 'Nenhuma exportação ativa registrada no período', '0', '—', '—', '—']],
    styles: { fontSize: 7.5, cellPadding: 1.8 },
    headStyles: { fillColor: [16, 185, 129] },
  });

  return new Uint8Array(doc.output('arraybuffer'));
}
