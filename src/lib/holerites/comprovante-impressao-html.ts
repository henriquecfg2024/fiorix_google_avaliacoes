import type { HoleriteArmazenadoRHItem } from '@/app/actions/holerites';

function escapeHtml(v: string | number | null | undefined): string {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function gerarHtmlComprovanteIndividualA4(item: HoleriteArmazenadoRHItem): string {
  const emitidoAgora = new Date().toLocaleString('pt-BR');
  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <title>Comprovante Individual de Entrega e Ciência de Holerite — ${escapeHtml(item.colaborador)} (${escapeHtml(item.mesAno)})</title>
  <style>
    @page { size: A4 portrait; margin: 14mm; }
    body { font-family: "Segoe UI", Arial, sans-serif; color: #0f172a; margin: 0; padding: 12px; font-size: 11.5px; line-height: 1.45; }
    .header { border-bottom: 2px solid #0f172a; padding-bottom: 10px; margin-bottom: 14px; display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; }
    .title { font-size: 15px; font-weight: 800; text-transform: uppercase; margin: 0; }
    .subtitle { font-size: 10.5px; color: #334155; margin: 3px 0 0 0; }
    .badge { display: inline-block; padding: 3px 8px; border: 1px solid #0f172a; border-radius: 4px; font-weight: 700; font-size: 10px; text-transform: uppercase; }
    .section { border: 1px solid #cbd5e1; border-radius: 6px; padding: 10px 12px; margin-bottom: 12px; background: #ffffff; }
    .section h2 { font-size: 11px; text-transform: uppercase; letter-spacing: 0.04em; color: #0f172a; margin: 0 0 8px 0; border-bottom: 1px solid #e2e8f0; padding-bottom: 4px; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 6px 16px; }
    .mono { font-family: Consolas, monospace; font-size: 10px; word-break: break-all; background: #f8fafc; padding: 6px 8px; border: 1px solid #e2e8f0; border-radius: 4px; margin-top: 4px; }
    .note { border-left: 3px solid #0f172a; background: #f8fafc; padding: 9px 12px; font-size: 10.5px; color: #334155; margin-top: 10px; }
    .signatures { margin-top: 28px; display: flex; justify-content: space-around; text-align: center; }
    .sig { width: 240px; border-top: 1px solid #0f172a; padding-top: 5px; font-size: 10px; }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <p class="title">7º Oficial de Registro de Imóveis de São Paulo</p>
      <p class="subtitle">CERTIDÃO INTERNA DE DISPONIBILIZAÇÃO, ACESSO NOMINAL E CIÊNCIA ELETRÔNICA DE HOLERITE</p>
      <p class="subtitle">Fundamento Legal: CLT Art. 459, § 1º e Art. 464 • MP nº 2.200-2/2001, Art. 10, § 2º • Provimento CNJ nº 213/2026 • LGPD</p>
    </div>
    <div style="text-align:right;font-size:10px">
      <div><span class="badge">STATUS: ${escapeHtml(item.status)}</span></div>
      <div style="margin-top:4px">Emissão: <strong>${escapeHtml(emitidoAgora)}</strong></div>
      <div>Competência: <strong>${escapeHtml(item.mesAno)}</strong></div>
    </div>
  </div>

  <div class="section">
    <h2>1. Identificação do Colaborador Titular e Competência</h2>
    <div class="grid">
      <div><strong>Colaborador:</strong> ${escapeHtml(item.colaborador)}</div>
      <div><strong>Registro GESTOR:</strong> ${item.registroGestor != null ? `#${item.registroGestor}` : '—'}</div>
      <div><strong>CPF (Protegido LGPD):</strong> ${escapeHtml(item.cpfMascarado)}</div>
      <div><strong>Setor / Cargo:</strong> ${escapeHtml([item.setor, item.cargo].filter(Boolean).join(' • ') || '—')}</div>
      <div><strong>Competência Salarial:</strong> ${escapeHtml(item.competenciaTitulo)}</div>
      <div><strong>Natureza da Folha:</strong> ${escapeHtml(item.tipoFolha)}</div>
    </div>
  </div>

  <div class="section">
    <h2>2. Tempestividade Legal Trabalhista (CLT) e Custódia do Documento</h2>
    <div class="grid">
      <div><strong>Data-Limite Legal (CLT):</strong> ${escapeHtml(item.prazoLegalCltBr)}</div>
      <div><strong>Disponibilizado no Portal em:</strong> ${escapeHtml(item.dataUpload)}</div>
      <div><strong>Conformidade de Prazo:</strong> ${item.entregueNoPrazoClt ? 'ENTREGUE NO PRAZO LEGAL CLT' : `ENTREGUE APÓS O PRAZO (+${item.diasAtrasoClt} dia(s))`}</div>
      <div><strong>Responsável pelo Envio:</strong> ${escapeHtml(item.uploadedBy)}</div>
      <div><strong>Arquivo Custodiado:</strong> ${escapeHtml(item.arquivoNome)}</div>
      <div><strong>Isolamento de Acesso:</strong> Autenticação individual Anti-IDOR</div>
    </div>
    ${item.justificativaAtraso ? `<div style="margin-top:6px"><strong>Justificativa Registrada:</strong> ${escapeHtml(item.justificativaAtraso)}</div>` : ''}
    <div style="margin-top:8px"><strong>Hash Criptográfico SHA-256 do PDF Original Armazenado:</strong>
      <div class="mono">${escapeHtml(item.hash)}</div>
    </div>
  </div>

  <div class="section">
    <h2>3. Rastreabilidade de Entrega, Abertura pelo Titular e Ciência Eletrônica</h2>
    <div class="grid">
      <div><strong>Acessos / Downloads do Próprio Titular:</strong> ${item.acessosTitular} acesso(s) autenticado(s)</div>
      <div><strong>Inspeções Técnicas do RH (Separadas):</strong> ${item.inspecoesRh} conferência(s)</div>
      <div><strong>1ª Visualização / Download pelo Titular:</strong> ${escapeHtml(item.primeiraVisualizacaoBr || 'Aguardando abertura pelo titular')}</div>
      <div><strong>Ciência Eletrônica Expressa (Botão Ciente):</strong> ${escapeHtml(item.cienciaConfirmadaEmBr || 'Pendente de confirmação expressa')}</div>
      <div><strong>Endereço IP da Ciência:</strong> ${escapeHtml(item.cienciaIp || '—')}</div>
      <div><strong>Situação Probatória:</strong> <strong>${escapeHtml(item.status)}</strong></div>
    </div>
    <div style="margin-top:8px"><strong>Protocolo Criptográfico SHA-256 da Ciência Eletrônica (MP nº 2.200-2/2001, art. 10, § 2º):</strong>
      <div class="mono">${escapeHtml(item.cienciaComprovanteHash || 'Aguardando confirmação expressa pelo colaborador titular no Meu Espaço (disponibilização e logs de abertura já auditados na trilha WORM).')}</div>
    </div>
  </div>

  <div class="note">
    <strong>Nota Jurídica para Fiscalização (MTE / Corregedoria CGJ-SP & CNJ):</strong> Nos termos do <strong>art. 464, parágrafo único, da CLT</strong>, o comprovante de depósito bancário em conta-corrente/salário aberta em nome do empregado possui força legal de recibo de quitação salarial, servindo o presente registro criptográfico WORM como prova plena da tempestiva disponibilização individualizada do demonstrativo de pagamento (holerite) e de sua ciência eletrônica pelo colaborador.
  </div>

  <div class="signatures">
    <div class="sig">Departamento Pessoal / Recursos Humanos<br/>7º Oficial de Registro de Imóveis de São Paulo</div>
    <div class="sig">Administração / Auditoria Interna<br/>Verificação Trilha Imutável WORM</div>
  </div>

  <script>window.onload = function() { setTimeout(function() { window.print(); }, 250); };</script>
</body>
</html>`;
}

export function abrirComprovanteIndividualA4(item: HoleriteArmazenadoRHItem): boolean {
  const win = window.open('', '_blank', 'width=920,height=860');
  if (!win) return false;
  win.document.open();
  win.document.write(gerarHtmlComprovanteIndividualA4(item));
  win.document.close();
  return true;
}
