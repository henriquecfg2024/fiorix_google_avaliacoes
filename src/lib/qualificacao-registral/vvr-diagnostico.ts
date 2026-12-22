/**
 * Diagnóstico puro (Browser + Server safe) para consultas de Valor Venal de Referência (VVR)
 * e logs `ERRO_VVR` originados pelo robô externo do SiplanIA.
 *
 * Não substitui a conferência fiscal do escrevente e não consulta APIs externas.
 */

import type {
  QualificacaoDocumentoDTO,
  QualificacaoDossieDTO,
} from '@/lib/qualificacao-registral/connector-bridge';
import type { ExtratoContraditorioParsed } from '@/lib/qualificacao-registral/partes-extrato-parser';

export const PMSP_VVR_CONSULTA_URL =
  'https://itbi.prefeitura.sp.gov.br/valorreferencia/tvm/frm_tvm_consulta_valor.aspx';

export interface SqlContribuinteFormatado {
  digitos: string;
  formatado: string;
}

export type StatusVisualDiagnosticoVvr =
  | 'OK'
  | 'INFO_AREA_MAIOR_OU_ISENCAO'
  | 'ATENCAO_CONFERENCIA_MANUAL'
  | 'SEM_REGISTRO';

export interface DiagnosticoVvrProtocoloDTO {
  statusVisual: StatusVisualDiagnosticoVvr;
  temErroVvrRobo: boolean;
  ehAreaMaior: boolean;
  sqls: SqlContribuinteFormatado[];
  docIsencaoItbi: QualificacaoDocumentoDTO | null;
  docGuiaItbi: QualificacaoDocumentoDTO | null;
  docIptuOuVvr: QualificacaoDocumentoDTO | null;
  docFiscalPrincipal: QualificacaoDocumentoDTO | null;
  tituloCurto: string;
  explicacaoClara: string;
  mensagensBrutasRobo: string[];
}

export function formatarSqlSp(raw: string | null | undefined): SqlContribuinteFormatado | null {
  if (!raw) return null;
  const digitos = String(raw).replace(/\D+/g, '');
  if (digitos.length === 11) {
    return {
      digitos,
      formatado: `${digitos.slice(0, 3)}.${digitos.slice(3, 6)}.${digitos.slice(6, 10)}-${digitos.slice(10)}`,
    };
  }
  if (digitos.length >= 9 && digitos.length <= 12) {
    return { digitos, formatado: String(raw).trim() };
  }
  return null;
}

function extrairSqlsTexto(rawText: string): SqlContribuinteFormatado[] {
  const found: SqlContribuinteFormatado[] = [];
  const seen = new Set<string>();
  const push = (val: string) => {
    const fmt = formatarSqlSp(val);
    if (fmt && !seen.has(fmt.digitos)) {
      seen.add(fmt.digitos);
      found.push(fmt);
    }
  };

  // Formato padrão PMSP: 027.026.0025-5
  const reFmt = /\b(\d{3}\.\d{3}\.\d{4}-\d)\b/g;
  let m: RegExpExecArray | null;
  while ((m = reFmt.exec(rawText)) !== null) {
    push(m[1]);
  }

  // Formato compacto próximo de palavra-chave fiscal: SQL/contribuinte 02702600255
  const reKey = /(?:sql|contribuinte|iptu)[^0-9]{0,20}(\d{11})\b/gi;
  while ((m = reKey.exec(rawText)) !== null) {
    push(m[1]);
  }

  return found;
}

function foldDocName(raw: string | null | undefined): string {
  return String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

export function diagnosticarVvrDoProtocolo(
  dossie: QualificacaoDossieDTO,
  extrato?: ExtratoContraditorioParsed | null,
): DiagnosticoVvrProtocoloDTO {
  const seenSql = new Set<string>();
  const sqls: SqlContribuinteFormatado[] = [];
  const addSql = (raw: string | null | undefined) => {
    const f = formatarSqlSp(raw);
    if (f && !seenSql.has(f.digitos)) {
      seenSql.add(f.digitos);
      sqls.push(f);
    }
  };

  for (const im of extrato?.imoveis ?? []) {
    addSql(im.contribuinteSql);
  }
  for (const v of dossie.vvrResultados ?? []) {
    addSql(v.numeroContribuinte);
  }
  const resumoRaw = JSON.stringify(dossie.processo.resumoEscrituraJson ?? '');
  if (sqls.length === 0 && resumoRaw) {
    for (const s of extrairSqlsTexto(resumoRaw)) {
      if (!seenSql.has(s.digitos)) {
        seenSql.add(s.digitos);
        sqls.push(s);
      }
    }
  }

  const textoAreaMaior = [
    ...(extrato?.imoveis ?? []).map((i) => `${i.contribuinteSql || ''} ${i.endereco || ''}`),
    resumoRaw.slice(0, 12000),
    ...(dossie.exameMaisRecente?.perguntas ?? []).map(
      (p) => `${p.perguntaTitulo || ''} ${p.respostaIa || ''} ${p.trechoDocumento || ''}`,
    ),
  ].join(' ');
  const ehAreaMaior = /(?:a|á)rea\s+maior|maior\s+por[cç][aã]o|sql\s+englobad/i.test(textoAreaMaior);

  let docIsencaoItbi: QualificacaoDocumentoDTO | null = null;
  let docGuiaItbi: QualificacaoDocumentoDTO | null = null;
  let docIptuOuVvr: QualificacaoDocumentoDTO | null = null;

  for (const doc of dossie.documentos ?? []) {
    const name = foldDocName(doc.nomeArquivo);
    if (!name) continue;
    if (
      !docIsencaoItbi &&
      /(isencao.*itbi|itbi.*isencao|declaracao_isencao_itbi|isencao.*iv)/.test(name)
    ) {
      docIsencaoItbi = doc;
      continue;
    }
    if (!docGuiaItbi && /(\bitbi\b|guia.*itbi|damsp.*itbi)/.test(name)) {
      docGuiaItbi = doc;
      continue;
    }
    if (!docIptuOuVvr && /(\biptu\b|\bvvr\b|valor.*venal)/.test(name)) {
      docIptuOuVvr = doc;
    }
  }

  const docFiscalPrincipal = docIsencaoItbi ?? docGuiaItbi ?? docIptuOuVvr;

  const vvrValidos = (dossie.vvrResultados ?? []).filter(
    (v) => !v.possuiErro && Boolean(v.valorVenalReferencia),
  );
  const vvrComErro = (dossie.vvrResultados ?? []).filter((v) => v.possuiErro);
  const pendenciasErroVvr = (dossie.pendencias ?? []).filter(
    (p) => String(p.tipo || '').trim().toUpperCase() === 'ERRO_VVR',
  );

  const mensagensBrutasSet = new Set<string>();
  for (const p of pendenciasErroVvr) {
    const msg = (p.descricao || '').trim();
    if (msg) mensagensBrutasSet.add(msg);
  }
  for (const v of vvrComErro) {
    const msg = (v.mensagemErro || '').trim();
    if (msg) mensagensBrutasSet.add(msg);
  }
  const mensagensBrutasRobo = Array.from(mensagensBrutasSet);
  const temErroVvrRobo = pendenciasErroVvr.length > 0 || vvrComErro.length > 0;

  let statusVisual: StatusVisualDiagnosticoVvr = 'SEM_REGISTRO';
  if (vvrValidos.length > 0) {
    statusVisual = 'OK';
  } else if (temErroVvrRobo) {
    statusVisual =
      ehAreaMaior || docIsencaoItbi || docGuiaItbi
        ? 'INFO_AREA_MAIOR_OU_ISENCAO'
        : 'ATENCAO_CONFERENCIA_MANUAL';
  }

  const sqlTexto =
    sqls.length > 0
      ? `SQL ${sqls.map((s) => s.formatado).join(', ')}${ehAreaMaior ? ' (área maior)' : ''}`
      : ehAreaMaior
        ? 'SQL em área maior'
        : 'SQL não identificado automaticamente';

  let tituloCurto = 'VVR / ITBI-SP';
  let explicacaoClara =
    'Nenhuma consulta ou pendência de VVR registrada pelo robô SiplanIA para este protocolo.';

  if (statusVisual === 'OK') {
    tituloCurto = 'VVR consultado com sucesso';
    explicacaoClara = `Valor Venal de Referência obtido automaticamente (${sqlTexto}).`;
  } else if (statusVisual === 'INFO_AREA_MAIOR_OU_ISENCAO') {
    tituloCurto = docIsencaoItbi
      ? 'Consulta automática VVR indisponível · Isenção ITBI-IV anexada'
      : ehAreaMaior
        ? 'Consulta automática VVR indisponível · SQL em área maior'
        : 'Consulta automática VVR indisponível · Guia ITBI anexada';

    const partes: string[] = [
      'Aviso técnico externo do robô SiplanIA (não é erro do FIORIX): o portal VVR da Prefeitura de SP costuma falhar em consultas automatizadas.',
    ];
    if (ehAreaMaior) {
      partes.push(
        `O imóvel utiliza ${sqlTexto}, que normalmente ainda não possui desdobramento fiscal individual no portal.`,
      );
    } else if (sqls.length > 0) {
      partes.push(`Contribuinte identificado: ${sqlTexto}.`);
    }
    if (docIsencaoItbi) {
      partes.push(
        `Há Declaração de Isenção de ITBI-IV anexada (${docIsencaoItbi.nomeArquivo || 'anexo fiscal'}) — confira os requisitos e o valor da transação diretamente no documento.`,
      );
    } else if (docGuiaItbi) {
      partes.push(
        `Há anexo de ITBI no protocolo (${docGuiaItbi.nomeArquivo || 'anexo fiscal'}) — confira a base de cálculo diretamente no documento.`,
      );
    }
    explicacaoClara = partes.join(' ');
  } else if (statusVisual === 'ATENCAO_CONFERENCIA_MANUAL') {
    tituloCurto = 'Consulta automática VVR indisponível · Conferir manualmente';
    explicacaoClara = `Aviso técnico externo do robô SiplanIA (não é erro do FIORIX): a consulta automática do Valor Venal de Referência falhou. ${sqlTexto}. Copie o SQL e confira no portal oficial da Prefeitura de SP para validar a base de cálculo do ITBI e dos emolumentos.`;
  }

  return {
    statusVisual,
    temErroVvrRobo,
    ehAreaMaior,
    sqls,
    docIsencaoItbi,
    docGuiaItbi,
    docIptuOuVvr,
    docFiscalPrincipal,
    tituloCurto,
    explicacaoClara,
    mensagensBrutasRobo,
  };
}
