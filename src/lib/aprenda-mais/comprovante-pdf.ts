/**
 * Gerador de Comprovante de Ciência em PDF (jspdf + qrcode) — SPEC §7.
 */
import { jsPDF } from 'jspdf';
import QRCode from 'qrcode';

export interface ComprovanteCienciaPdfInput {
  tenantNome: string;
  temaTitulo: string;
  temaSlug: string;
  temaVersao: number;
  temaHash: string;
  colaboradorNome: string;
  colaboradorEmail: string;
  departamento: string;
  dataCienciaIso: string;
  comprovanteHash: string;
  qrCodeUrl?: string | null;
}

export async function generateComprovanteCienciaPdfBuffer(
  input: ComprovanteCienciaPdfInput
): Promise<Uint8Array> {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const margin = 48;
  let y = 56;

  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, 595, 92, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text('FIORIX · APRENDA MAIS', margin, 42);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text(`Comprovante Oficial de Ciência de Leitura — ${input.tenantNome}`, margin, 62);

  y = 128;
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text('Registro de Confirmação de Ciência', margin, y);
  y += 24;

  const rows: Array<[string, string]> = [
    ['Tema', input.temaTitulo],
    ['Identificador (slug / versão)', `${input.temaSlug} · v${input.temaVersao}`],
    ['Colaborador', `${input.colaboradorNome} (${input.colaboradorEmail})`],
    ['Departamento', input.departamento || 'Não informado'],
    [
      'Data/Hora da Ciência (BRT)',
      new Date(input.dataCienciaIso).toLocaleString('pt-BR', {
        timeZone: 'America/Sao_Paulo',
      }),
    ],
    ['Hash do Conteúdo (SHA-256)', input.temaHash],
    ['Hash do Comprovante (SHA-256)', input.comprovanteHash],
  ];

  doc.setFontSize(10);
  for (const [label, value] of rows) {
    doc.setFont('helvetica', 'bold');
    doc.text(`${label}:`, margin, y);
    doc.setFont('helvetica', 'normal');
    const wrapped = doc.splitTextToSize(value, 355);
    doc.text(wrapped, margin + 150, y);
    y += Math.max(18, wrapped.length * 14);
  }

  y += 14;
  if (input.qrCodeUrl) {
    try {
      const qrDataUrl = await QRCode.toDataURL(input.qrCodeUrl, { margin: 1, width: 120 });
      doc.addImage(qrDataUrl, 'PNG', margin, y, 110, 110);
      doc.setFontSize(9);
      doc.setTextColor(71, 85, 105);
      doc.text('Verificação pública de autenticidade (sem expor dados pessoais sensíveis):', margin + 126, y + 26);
      const urlLines = doc.splitTextToSize(input.qrCodeUrl, 310);
      doc.text(urlLines, margin + 126, y + 44);
    } catch {
      // Fallback sem QR caso o ambiente não suporte canvas/PNG
    }
  }

  doc.setFontSize(8.5);
  doc.setTextColor(100, 116, 139);
  doc.text(
    'Ferramenta de apoio interno. Não substitui parecer jurídico/contábil. Documento gerado automaticamente pelo FIORIX.',
    margin,
    802
  );

  const arrayBuffer = doc.output('arraybuffer');
  return new Uint8Array(arrayBuffer);
}
