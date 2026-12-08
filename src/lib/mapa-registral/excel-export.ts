import * as XLSX from 'xlsx';
import type { MapaRegistralRelatorioDTO } from './types';

const FORMULA_INJECTION_RE = /^[=+\-@\t\r]/;

export function sanitizeSpreadsheetCell(value: unknown): string | number | boolean {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : '';
  }
  if (typeof value === 'boolean') {
    return value ? 'Sim' : 'Não';
  }
  const str = String(value);
  if (FORMULA_INJECTION_RE.test(str)) {
    return `'${str}`;
  }
  return str;
}

function sanitizeRow(row: Record<string, unknown>): Record<string, string | number | boolean> {
  const out: Record<string, string | number | boolean> = {};
  for (const [k, v] of Object.entries(row)) {
    out[k] = sanitizeSpreadsheetCell(v);
  }
  return out;
}

export function gerarBufferExcelMapaRegistral(relatorio: MapaRegistralRelatorioDTO): Buffer {
  const wb = XLSX.utils.book_new();

  const adimplenciaRows = relatorio.evolucaoMensal.map((c) => {
    const protocolos = [
      ...(Array.isArray(c.protocolosEnvioOnr) ? c.protocolosEnvioOnr : []),
      ...(c.ausenciaProtocoloOnr ? [c.ausenciaProtocoloOnr] : []),
    ]
      .map((p) => String(p || '').trim())
      .filter(Boolean);
    const protocoloCol = [...new Set(protocolos)].join(' · ');

    return sanitizeRow({
      Ano: c.ano,
      Mes: `${String(c.mes).padStart(2, '0')} - ${c.mesLabel}`,
      Status: c.status === 'CONCLUIDO' ? 'ENVIADO' : c.status,
      'Em Atraso': c.emAtraso,
      'Prazo Legal': c.prazoLegal,
      'Rurais Ativos': c.qtdRurais,
      'Urbanos Federais': c.qtdUrbanosFederais,
      'Aptos ONR': c.qtdAptos,
      'Com Pendências': c.qtdComPendencia,
      Descartados: c.qtdDescartados,
      'Última Auditoria': c.ultimaAuditoriaEm || '',
      'Protocolo / Ausência': protocoloCol,
    });
  });
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(adimplenciaRows),
    'Adimplencia Mensal',
  );

  const ativos = relatorio.itens.filter((i) => i.status !== 'DESCARTADO');
  const atosRows =
    ativos.length > 0
      ? ativos.map((i) =>
          sanitizeRow({
            Matrícula: i.matricula,
            CNM: i.cnm || '',
            'CNM Automático': i.cnmCalculadoAutomaticamente,
            Natureza: i.natureza,
            Ato: i.atoTipo || '',
            'Data do Ato': i.dataAto || '',
            'Decisão Judicial': i.decisaoJud,
            'Sinalização IPTU': i.sinalizacaoIptu,
            'CAR Federal': typeof i.payloadJson.car === 'string' ? i.payloadJson.car : '',
            'SICAR-SP Detectado': i.sicarEstadualDetectado || '',
            'Entidade Federal': i.entidadeFederalDetectada || '',
            Status: i.status,
            'Qtd Erros ONR': i.qtdErrosOnr,
            'Erro Principal': i.errosValidacao[0]?.message || '0 erros ONR',
          }),
        )
      : [sanitizeRow({ Aviso: 'Nenhum ato elegível localizado no período.' })];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(atosRows), 'Atos Elegiveis');

  const exportacoesRows =
    relatorio.exportacoes.length > 0
      ? relatorio.exportacoes.map((e) =>
          sanitizeRow({
            Competência: `${String(e.mes).padStart(2, '0')}/${e.ano}`,
            Escopo: e.escopo,
            Modo: e.modoGeracao,
            Arquivo: e.nomeArquivoJson,
            Imóveis: e.qtdImoveis,
            Descartados: e.qtdDescartadosNaCompetencia,
            'Validador ONR': e.validadoOnr ? '0 erros (VÁLIDO)' : `${e.errosOnrCount} erro(s)`,
            'SHA-256': e.sha256,
            'Gerado Por': e.geradoPorNome || '',
            'Gerado Em': e.geradoEm,
            'Enviado Em':
              e.enviadoEm ||
              (e.statusEnvio === 'SUBSTITUIDO' ? 'Substituído' : 'Pendente envio ONR'),
            'Protocolo ONR': e.protocoloOnr || '',
          }),
        )
      : [sanitizeRow({ Aviso: 'Nenhuma exportação gerada no período.' })];
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(exportacoesRows),
    'Exportacoes e Hashes',
  );

  const descartados = relatorio.itens.filter((i) => i.status === 'DESCARTADO');
  const descRows =
    descartados.length > 0
      ? descartados.map((d) =>
          sanitizeRow({
            Matrícula: d.matricula,
            Natureza: d.natureza,
            Ato: d.atoTipo || '',
            'Data do Ato': d.dataAto || '',
            Categoria: d.categoriaExclusao || '',
            Justificativa: d.motivoDescarte || '',
          }),
        )
      : [sanitizeRow({ Aviso: 'Nenhum item descartado no período.' })];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(descRows), 'Descartados Auditoria');

  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
}
