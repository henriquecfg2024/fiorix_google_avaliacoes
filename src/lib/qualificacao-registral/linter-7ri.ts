/**
 * Linter Determinístico do Padrão Redacional do 7º Oficial de Registro de Imóveis de São Paulo.
 *
 * Porta integralmente `B:\henrique-dev\siplan_ia\server\lib\linter.js` para TypeScript puro
 * (browser + server safe, sem imports `node:*`) e adiciona:
 *  - `lintMinuta7Ri()` para validar minutas geradas antes da colagem no Editor WebRI;
 *  - `REGRAS_ANTI_ERRO_7RI` consolidadas dos relatórios reais de QA (Eduardo-Dev, dez/2026).
 */

export interface LinterIssue7Ri {
  code: string;
  message: string;
  line?: number;
}

export interface LinterResult7Ri {
  score: number;
  valid: boolean;
  errors: LinterIssue7Ri[];
  warnings: LinterIssue7Ri[];
  stats: {
    chars: number;
    words: number;
    lines: number;
    tokens: number;
  };
}

export interface MinutaLintContext7Ri {
  /** Se verdadeiro, a parte possui RG conhecido no título/matrícula — vedado priorizar CNH. */
  temRgNoTitulo?: boolean;
  /** Fração ideal transmitida (ex.: "3/4", "75%", "1/2"). */
  fracaoIdealTransmitida?: string | null;
  /** Se verdadeiro, as partes já constam qualificadas na matrícula (evitar requalificação integral). */
  partesJaQualificadasNaMatricula?: boolean;
}

const REQUIRED_SECTIONS = [
  'PRINCÍPIOS',
  'ESTRUTURA OBRIGATÓRIA',
  'FORMATAÇÃO',
  'REGRAS DE REDAÇÃO',
  'VERIFICAÇÃO FINAL',
] as const;

/**
 * 10 regras anti-erro reais catalogadas a partir dos relatórios de QA do 7º RI
 * (`W:\DEVOLUCAO\Eduardo-Dev\RELATORIO 0912.docx`, `relatorio 0712.docx`, `relatorio.docx`).
 */
export const REGRAS_ANTI_ERRO_7RI: readonly string[] = [
  'Priorizar sempre RG e CPF; utilizar CNH somente quando não houver RG informado no título (P. 652.701).',
  'Nunca requalificar integralmente partes já qualificadas na matrícula — usar "já qualificado(s)", inclusive entre coproprietários (P. 652.617, P. 652.006, P. 651.928).',
  'Respeitar incomunicabilidade por regime de bens: jamais incluir cônjuge não-proprietário como transmitente/vendedor (P. 652.617, P. 652.260).',
  'Em alienação de fração ideal (ex.: 3/4 ou 75%), explicitar a fração exata — nunca redigir "vendeu o imóvel" como 100%, nem duplicar adquirentes (P. 652.295).',
  'Para unidade autônoma de condomínio com SQL de área maior na matrícula, redigir o contribuinte como lançado individualmente (P. 652.701).',
  'Detectar necessidade de averbação prévia de casamento (adquiriu solteiro e vende casado), atualização de profissão e atualização de RG divergente (P. 651.993, P. 651.933, P. 652.260).',
  'Lançar explicitamente o cumprimento de compromisso de compra e venda previamente registrado quando aplicável (P. 652.701).',
  'Reconhecer Compra e Venda mesmo quando decorrente de leilão particular bancário (ex.: CAIXA) quando as partes comparecerem como vendedora e compradora (P. 651.926).',
  'Citar a denominação completa do Tabelionato de Notas e evitar repetições redundantes como "casado, casado" (P. 651.933, P. 652.617).',
  'Gerar todos os atos do título na ordem legal (averbações prévias + registro principal + alienação fiduciária/garantias), nunca omitindo atos acessórios.',
] as const;

/**
 * Valida um prompt mestre conforme o padrão registral do 7º RI da Capital / SiplanIA.
 */
export function lintPrompt7Ri(promptText: string | null | undefined): LinterResult7Ri {
  const normalized = String(promptText ?? '').replace(/\r\n/g, '\n');
  const lines = normalized.split('\n');

  const errors: LinterIssue7Ri[] = [];
  const warnings: LinterIssue7Ri[] = [];

  if (!normalized.trim()) {
    errors.push({
      code: 'EMPTY_PROMPT',
      message: 'O texto do prompt está vazio.',
    });
    return {
      score: 0,
      valid: false,
      errors,
      warnings,
      stats: { chars: 0, words: 0, lines: 0, tokens: 0 },
    };
  }

  // 1. Verificar ordem e presença das seções obrigatórias
  let lastIndex = -1;
  for (const section of REQUIRED_SECTIONS) {
    const regex = new RegExp(`(^|\\n)\\s*${section}\\b`, 'm');
    const match = regex.exec(normalized);
    if (!match) {
      errors.push({
        code: 'MISSING_SECTION',
        message: `Seção obrigatória ausente: "${section}".`,
      });
    } else {
      if (match.index < lastIndex) {
        errors.push({
          code: 'SECTION_ORDER',
          message: `Seção "${section}" está fora da ordem obrigatória.`,
        });
      }
      lastIndex = match.index;
    }
  }

  // 2. Verificar regras do cabeçalho
  if (!normalized.includes('({registro_data_extenso})')) {
    errors.push({
      code: 'HEADER_REGISTRO_DATA_EXTENSO',
      message: 'Cabeçalho deve conter a expressão literal "({registro_data_extenso})".',
    });
  }

  if (normalized.includes('(Aguardando Registro)')) {
    errors.push({
      code: 'LEGACY_AGUARDANDO_REGISTRO',
      message:
        'Marcador legado "(Aguardando Registro)" encontrado. Substitua por "({registro_data_extenso})".',
    });
  }

  if (!normalized.includes('({registro_data_extenso}) - (')) {
    errors.push({
      code: 'HEADER_HYPHEN_SPACING',
      message:
        'Cabeçalho deve conter " - " (espaço antes e depois do hífen) antes de "(PRENOTAÇÃO".',
    });
  }

  if (/PRENOTA[ÇC][ÃA]O\s+nº/i.test(normalized)) {
    errors.push({
      code: 'HEADER_PRENOTACAO_ORDINAL',
      message:
        'Uso incorreto de "nº" (U+00BA) em "PRENOTAÇÃO". No cabeçalho é obrigatório usar "n°" (símbolo de grau U+00B0).',
    });
  }

  if (!/PRENOTA[ÇC][ÃA]O\s+n°/.test(normalized)) {
    errors.push({
      code: 'HEADER_PRENOTACAO_MISSING',
      message: 'Falta "PRENOTAÇÃO n°" (com símbolo de grau U+00B0) na definição do cabeçalho.',
    });
  }

  if (!normalized.includes('{protocolo_externo}') || !normalized.includes('{data_protocolo}')) {
    warnings.push({
      code: 'HEADER_SYSTEM_VARS',
      message:
        'Recomenda-se referenciar explicitamente {protocolo_externo} e {data_protocolo} nas instruções do cabeçalho.',
    });
  }

  // 3. Verificar marcadores obrigatórios de ausência e divergência
  if (!normalized.includes('[NÃO INFORMADO:')) {
    errors.push({
      code: 'MISSING_NAO_INFORMADO',
      message: 'Regra obrigatória "[NÃO INFORMADO: ...]" não encontrada no prompt.',
    });
  }

  if (!normalized.includes('[PENDÊNCIA DE ANÁLISE:')) {
    errors.push({
      code: 'MISSING_PENDENCIA_ANALISE',
      message: 'Regra obrigatória "[PENDÊNCIA DE ANÁLISE: ...]" não encontrada no prompt.',
    });
  }

  // 4. Uso de n° (grau) fora do cabeçalho / citação de regra e linhas órfãs
  lines.forEach((line, idx) => {
    if (line.includes('n°')) {
      const allowed =
        /PRENOTA[ÇC][ÃA]O\s+n°/.test(line) ||
        /símbolo de grau/.test(line) ||
        /"n°"/.test(line) ||
        /Av\.\s*\[número/.test(line) ||
        /R\.\s*\[número/.test(line);
      if (!allowed) {
        warnings.push({
          code: 'DEGREE_SIGN_IN_BODY',
          line: idx + 1,
          message: `Linha ${idx + 1}: encontrado "n°" (grau) fora do cabeçalho. No corpo do ato prefira "nº" (indicador ordinal U+00BA).`,
        });
      }
    }

    if (/^\s*\d+\.\s*$/.test(line)) {
      errors.push({
        code: 'ORPHAN_NUMBER_LINE',
        line: idx + 1,
        message: `Linha ${idx + 1}: item numerado vazio/órfão ("${line.trim()}").`,
      });
    }
  });

  // 5. Detectar vazamento de selos digitais reais, datas fixas ou CPFs reais
  if (
    /124594331[A-Z0-9]{10,}/.test(normalized) ||
    /(^|\n)\s*selo:\s*[A-Z0-9]{10,}/i.test(normalized)
  ) {
    errors.push({
      code: 'LEAKED_SELO',
      message:
        'Possível código de selo digital real detectado no prompt. Selos não podem ser copiados de exemplos.',
    });
  }

  if (/(^|\n)\s*Av\.\s*\d{2},\s*em\s+\d{2}\s+de\s+[a-zç]+\s+de\s+\d{4}/i.test(normalized)) {
    errors.push({
      code: 'LEAKED_DATED_HEADER',
      message:
        'Detectado cabeçalho com data fixa de registro copiada de exemplo ("Av. XX, em DD de ..."). Nunca inclua data de registro.',
    });
  }

  const cpfMatches = normalized.match(/\b\d{3}\.\d{3}\.\d{3}-\d{2}\b/g) || [];
  const realCpfs = cpfMatches.filter((c) => !/^0{3}\.0{3}\.0{3}-0{2}$/.test(c));
  if (realCpfs.length > 0) {
    errors.push({
      code: 'LEAKED_CPF',
      message: `CPF concreto detectado no texto do prompt (${realCpfs.join(', ')}). Use apenas placeholders genéricos.`,
    });
  }

  // 6. Verificar uso de nº (indicador ordinal) no corpo
  if (!normalized.includes('nº')) {
    warnings.push({
      code: 'ORDINAL_NO_MISSING',
      message: 'Nenhum uso de "nº" (indicador ordinal U+00BA) detectado no corpo do prompt.',
    });
  }

  const chars = normalized.length;
  const words = normalized.trim().split(/\s+/).filter(Boolean).length;
  const lineCount = lines.length;
  const tokens = Math.ceil(chars / 4);
  const rawScore = 100 - errors.length * 20 - warnings.length * 5;

  return {
    score: Math.max(0, Math.min(100, rawScore)),
    valid: errors.length === 0,
    errors,
    warnings,
    stats: { chars, words, lines: lineCount, tokens },
  };
}

/**
 * Valida uma minuta concreta de ato registral (`R. XX` / `Av. XX`) antes da colagem no Editor WebRI.
 */
export function lintMinuta7Ri(
  minutaText: string | null | undefined,
  ctx?: MinutaLintContext7Ri,
): LinterResult7Ri {
  const normalized = String(minutaText ?? '').replace(/\r\n/g, '\n').trim();
  const lines = normalized ? normalized.split('\n') : [];

  const errors: LinterIssue7Ri[] = [];
  const warnings: LinterIssue7Ri[] = [];

  if (!normalized) {
    errors.push({
      code: 'EMPTY_MINUTA',
      message: 'A minuta do ato está vazia.',
    });
    return {
      score: 0,
      valid: false,
      errors,
      warnings,
      stats: { chars: 0, words: 0, lines: 0, tokens: 0 },
    };
  }

  const folded = normalized
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

  // 1. Detectar modelo quebrado do SiplanIA
  if (
    (folded.includes('06 de abril de 2022') && folded.includes('25 de janeiro de 2024')) ||
    folded.includes('1otabeliao de notas de sao paulo, datado de 25 de janeiro de 2024') ||
    folded.includes('1ºtabeliao de notas de sao paulo, datado de 25 de janeiro de 2024')
  ) {
    errors.push({
      code: 'SIPLANIA_BROKEN_TEMPLATE',
      message:
        'Detectado modelo genérico quebrado do SiplanIA ("06 de abril de 2022 / 25 de janeiro de 2024").',
    });
  }

  // 2. Cabeçalho padrão R. XX / Av. XX + PRENOTAÇÃO n°
  const hasActHeader = /^(?:R\.|Av\.)\s*(?:\d{1,3}|XX)\s*,/im.test(normalized);
  if (!hasActHeader) {
    errors.push({
      code: 'MINUTA_HEADER_MISSING',
      message: 'Cabeçalho obrigatório ausente (esperado "R. XX, em ..." ou "Av. XX, em ...").',
    });
  }

  if (/PRENOTA[ÇC][ÃA]O\s+nº/i.test(normalized)) {
    errors.push({
      code: 'HEADER_PRENOTACAO_ORDINAL',
      message: 'No cabeçalho da minuta use "PRENOTAÇÃO n°" (símbolo de grau U+00B0), não "nº".',
    });
  } else if (!/PRENOTA[ÇC][ÃA]O\s+n°/i.test(normalized)) {
    warnings.push({
      code: 'HEADER_PRENOTACAO_MISSING',
      message: 'Cabeçalho sem indicação explícita de "PRENOTAÇÃO n° ...".',
    });
  }

  // 3. Uso indevido de n° (grau) no corpo
  lines.forEach((line, idx) => {
    const semPrenot = line.replace(/PRENOTA[ÇC][ÃA]O\s+n°/gi, '');
    if (semPrenot.includes('n°')) {
      warnings.push({
        code: 'DEGREE_SIGN_IN_BODY',
        line: idx + 1,
        message: `Linha ${idx + 1}: encontrado "n°" no corpo da minuta; padronize para "nº"/"nºs".`,
      });
    }
  });

  // 4. Selo digital real copiado indevidamente
  if (
    /124594331[A-Z0-9]{10,}/.test(normalized) ||
    /(^|\n)\s*selo:\s*[A-Z0-9]{10,}/i.test(normalized)
  ) {
    errors.push({
      code: 'LEAKED_SELO',
      message: 'Possível código de selo digital real detectado na minuta antes da lavratura.',
    });
  }

  // 5. Regras anti-erro do Eduardo (QA 7º RI dez/2026)
  if (ctx?.temRgNoTitulo && /\bCNH\b/i.test(normalized)) {
    warnings.push({
      code: 'CNH_USED_INSTEAD_OF_RG',
      message:
        'A minuta menciona CNH mesmo havendo RG disponível no título. Padrão 7º RI: priorize sempre RG e CPF (P. 652.701).',
    });
  }

  if (ctx?.fracaoIdealTransmitida) {
    const fracNorm = ctx.fracaoIdealTransmitida.trim().toLowerCase();
    const corpoSemCabecalho = folded
      .replace(/^[^\n]*\n?/, '')
      .replace(/\b\d{1,2}\s*\/\s*\d{1,2}\s*\/\s*\d{4}\b/g, ' ');
    const mentionsFraction =
      corpoSemCabecalho.includes(fracNorm) ||
      /\b(fracao\s+ideal|parte\s+ideal|quota\s+parte|\d{1,2}\s*\/\s*\d{1,3}|\d+(?:[.,]\d+)?\s*%)\b/.test(
        corpoSemCabecalho,
      );
    if (/\bvendeu\s+o\s+im[óo]vel\b/i.test(normalized) && !mentionsFraction) {
      errors.push({
        code: 'MISSING_IDEAL_FRACTION',
        message: `O título transmite fração ideal (${ctx.fracaoIdealTransmitida}), mas a minuta diz "vendeu o imóvel" sem indicar a fração (P. 652.295).`,
      });
    }
  }

  if (/\bcasad[oa]\s*,\s*casad[oa]\b/i.test(normalized) || /\bcasad[oa]\s+casad[oa]\b/i.test(normalized)) {
    warnings.push({
      code: 'REPEATED_ESTADO_CIVIL',
      message: 'Repetição redundante de "casado/casada" detectada na minuta (P. 652.617).',
    });
  }

  if (
    ctx?.partesJaQualificadasNaMatricula &&
    !/j[áa]\s+qualificad[oa]s?/i.test(normalized) &&
    /\b(CPF\/MF|RG\s+n[º°])\b/i.test(normalized)
  ) {
    warnings.push({
      code: 'POSSIBLE_REQUALIFICATION',
      message:
        'Partes já constam qualificadas na matrícula; confirme se não houve requalificação integral desnecessária (use "já qualificado(s)").',
    });
  }

  const chars = normalized.length;
  const words = normalized.split(/\s+/).filter(Boolean).length;
  const lineCount = lines.length;
  const tokens = Math.ceil(chars / 4);
  const rawScore = 100 - errors.length * 20 - warnings.length * 5;

  return {
    score: Math.max(0, Math.min(100, rawScore)),
    valid: errors.length === 0,
    errors,
    warnings,
    stats: { chars, words, lines: lineCount, tokens },
  };
}
