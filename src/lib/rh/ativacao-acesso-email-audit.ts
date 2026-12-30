/**
 * Motor puro de auditoria preventiva de erros de digitação de e-mail
 * e conferência cruzada com lista oficial (Zimbra / CSV / planilha).
 * Browser + server safe (sem Prisma nem `node:*`).
 *
 * IMPORTANTE: nunca altera e-mails automaticamente — apenas gera alertas e
 * sugestões para confirmação humana explícita no fluxo seguro com auditoria.
 */

import { normalizarEmailSeguro, validarFormatoEmail } from './ativacao-acesso-engine';

const FREE_EMAIL_DOMAINS: ReadonlySet<string> = new Set([
  'gmail.com',
  'gmail.com.br',
  'googlemail.com',
  'hotmail.com',
  'hotmail.com.br',
  'outlook.com',
  'outlook.com.br',
  'live.com',
  'msn.com',
  'yahoo.com',
  'yahoo.com.br',
  'uol.com.br',
  'bol.com.br',
  'terra.com.br',
  'ig.com.br',
  'globo.com',
  'icloud.com',
  'me.com',
]);

const COMMON_DOMAIN_TYPOS: Readonly<Record<string, string>> = {
  'gamil.com': 'gmail.com',
  'gmial.com': 'gmail.com',
  'gmal.com': 'gmail.com',
  'gnail.com': 'gmail.com',
  'gmail.con': 'gmail.com',
  'gmail.com.br': 'gmail.com',
  'hotmial.com': 'hotmail.com',
  'hotmal.com': 'hotmail.com',
  'hotamil.com': 'hotmail.com',
  'hotmail.con': 'hotmail.com',
  'outlok.com': 'outlook.com',
  'outllok.com': 'outlook.com',
  'outlook.con': 'outlook.com',
  'yaho.com.br': 'yahoo.com.br',
  'yahoo.com.b': 'yahoo.com.br',
  'yahoo.con.br': 'yahoo.com.br',
  'uol.com.b': 'uol.com.br',
  'uol.con.br': 'uol.com.br',
  'bol.com.b': 'bol.com.br',
  'terra.com.b': 'terra.com.br',
};

const NAME_STOPWORDS: ReadonlySet<string> = new Set([
  'da',
  'de',
  'do',
  'das',
  'dos',
  'e',
  'jr',
  'junior',
  'filho',
  'neto',
]);

export interface EmailAuditAlert {
  codigo:
    | 'FORMATO_INVALIDO'
    | 'DOMINIO_SUSPEITO'
    | 'DOMINIO_COMUM_TYPO'
    | 'GRAFIA_NOME_DIVERGENTE';
  titulo: string;
  detalhe: string;
}

export interface EmailAuditResult {
  suspeito: boolean;
  severidade: 'ALTA' | 'MEDIA' | null;
  alertas: EmailAuditAlert[];
  emailSugerido: string | null;
}

export interface EntradaEmailOficial {
  nome: string | null;
  email: string;
}

export interface ItemCruzamentoConferido {
  id: string;
  nome: string;
  email: string;
  estadoConta: string;
}

export interface ItemCruzamentoDivergente {
  id: string;
  nome: string;
  emailAtual: string;
  emailOficialSugerido: string;
  nomeOficial: string | null;
  motivoMatch: string;
  estadoConta: string;
}

export interface ItemCruzamentoNaoEncontrado {
  id: string;
  nome: string;
  email: string;
  estadoConta: string;
  motivo: string;
}

export interface ResultadoCruzamentoOficial {
  conferidos: ItemCruzamentoConferido[];
  divergentes: ItemCruzamentoDivergente[];
  naoEncontrados: ItemCruzamentoNaoEncontrado[];
  totalOficiais: number;
}

export function removerAcentos(str: string): string {
  return String(str ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function normalizarNomeComparacao(str: string): string {
  return removerAcentos(str)
    .toLowerCase()
    .replace(/[^a-z0-9\s]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Distância Optimal String Alignment (Damerau-Levenshtein restrita):
 * trata inserção, remoção, substituição e transposição adjacente (ex.: maira <-> maria).
 */
export function distanciaDamerauLevenshtein(aRaw: string, bRaw: string): number {
  const a = String(aRaw ?? '');
  const b = String(bRaw ?? '');
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;

  const dp: number[][] = Array.from({ length: m + 1 }, () =>
    new Array<number>(n + 1).fill(0),
  );
  for (let i = 0; i <= m; i += 1) dp[i][0] = i;
  for (let j = 0; j <= n; j += 1) dp[0][j] = j;

  for (let i = 1; i <= m; i += 1) {
    for (let j = 1; j <= n; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let val = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + cost,
      );
      if (
        i > 1 &&
        j > 1 &&
        a[i - 1] === b[j - 2] &&
        a[i - 2] === b[j - 1]
      ) {
        val = Math.min(val, dp[i - 2][j - 2] + cost);
      }
      dp[i][j] = val;
    }
  }
  return dp[m][n];
}

function extrairDominio(email: string): string | null {
  const normalized = normalizarEmailSeguro(email);
  const at = normalized.indexOf('@');
  if (at <= 0 || at !== normalized.lastIndexOf('@')) return null;
  const domain = normalized.slice(at + 1);
  return domain || null;
}

function limparPossiveisErrosFormato(raw: string): string {
  return removerAcentos(String(raw ?? '').trim().toLowerCase())
    .replace(/\s+/g, '')
    .replace(/,/g, '.')
    .replace(/\.{2,}/g, '.')
    .replace(/\.@/g, '@')
    .replace(/@\./g, '@');
}

function corrigirSufixoDominioComum(domain: string): string | null {
  if (COMMON_DOMAIN_TYPOS[domain]) return COMMON_DOMAIN_TYPOS[domain];
  if (domain.endsWith('.con.br')) return `${domain.slice(0, -7)}.com.br`;
  if (domain.endsWith('.com.b')) return `${domain.slice(0, -6)}.com.br`;
  if (domain.endsWith('.cm.br')) return `${domain.slice(0, -6)}.com.br`;
  if (domain.endsWith('.co.br')) return `${domain.slice(0, -6)}.com.br`;
  if (domain.endsWith('.com.brr')) return `${domain.slice(0, -8)}.com.br`;
  return null;
}

export function detectarDominioPredominante(emails: readonly string[]): string | null {
  const counts = new Map<string, number>();
  let totalValid = 0;

  for (const raw of emails) {
    const domain = extrairDominio(raw);
    if (!domain) continue;
    totalValid += 1;
    if (FREE_EMAIL_DOMAINS.has(domain)) continue;
    counts.set(domain, (counts.get(domain) ?? 0) + 1);
  }

  if (totalValid < 3 || counts.size === 0) return null;

  let topDomain: string | null = null;
  let topCount = 0;
  for (const [domain, count] of counts.entries()) {
    if (count > topCount) {
      topDomain = domain;
      topCount = count;
    }
  }

  if (!topDomain || topCount < 3) return null;
  if (topCount / totalValid >= 0.3) return topDomain;
  return topDomain;
}

export function auditarEmailColaborador(
  colab: { nome: string; email: string },
  opts: { dominioPredominante: string | null },
): EmailAuditResult {
  const alertas: EmailAuditAlert[] = [];
  let severidade: 'ALTA' | 'MEDIA' | null = null;
  const rawEmail = String(colab.email ?? '');
  const trimmedLower = rawEmail.trim().toLowerCase();

  let workingLocal = '';
  let workingDomain = '';
  let formatChanged = false;

  const hasFormatIssue =
    /\s/.test(rawEmail.trim()) ||
    rawEmail.includes(',') ||
    rawEmail.includes('..') ||
    removerAcentos(trimmedLower) !== trimmedLower ||
    !validarFormatoEmail(trimmedLower).valid;

  if (hasFormatIssue) {
    severidade = 'ALTA';
    const cleaned = limparPossiveisErrosFormato(rawEmail);
    const cleanedValid = validarFormatoEmail(cleaned).valid;
    alertas.push({
      codigo: 'FORMATO_INVALIDO',
      titulo: 'Formato inválido',
      detalhe: 'Contém espaços, vírgula, acentos ou pontos duplicados.',
    });
    if (cleanedValid && cleaned !== trimmedLower) {
      formatChanged = true;
      const atIdx = cleaned.indexOf('@');
      workingLocal = cleaned.slice(0, atIdx);
      workingDomain = cleaned.slice(atIdx + 1);
    }
  } else {
    const atIdx = trimmedLower.indexOf('@');
    workingLocal = trimmedLower.slice(0, atIdx);
    workingDomain = trimmedLower.slice(atIdx + 1);
  }

  let suggestedLocal = workingLocal;
  let suggestedDomain = workingDomain;

  // Regra B: domínio parecido com o domínio institucional predominante da serventia
  const domPred = opts.dominioPredominante
    ? opts.dominioPredominante.trim().toLowerCase()
    : null;
  let domainFlagged = false;

  if (workingDomain && domPred && workingDomain !== domPred && !FREE_EMAIL_DOMAINS.has(workingDomain)) {
    const dist = distanciaDamerauLevenshtein(workingDomain, domPred);
    const missingBr = domPred.endsWith('.br') && workingDomain === domPred.slice(0, -3);
    const brokenSuffix = corrigirSufixoDominioComum(workingDomain) === domPred;

    if (dist <= 2 || missingBr || brokenSuffix) {
      domainFlagged = true;
      severidade = 'ALTA';
      suggestedDomain = domPred;
      alertas.push({
        codigo: 'DOMINIO_SUSPEITO',
        titulo: 'Domínio divergente',
        detalhe: missingBr
          ? `Falta ".br" em @${workingDomain} (padrão: @${domPred}).`
          : `Domínio @${workingDomain} parece erro de digitação de @${domPred}.`,
      });
    }
  }

  // Regra C: typos comuns em provedores gratuitos ou sufixos quebrados
  if (workingDomain && !domainFlagged) {
    const fixedCommon = corrigirSufixoDominioComum(workingDomain);
    if (fixedCommon && fixedCommon !== workingDomain) {
      severidade = 'ALTA';
      suggestedDomain = fixedCommon;
      alertas.push({
        codigo: 'DOMINIO_COMUM_TYPO',
        titulo: 'Erro no domínio',
        detalhe: `@${workingDomain} parece erro de digitação de @${fixedCommon}.`,
      });
    }
  }

  // Regra D: comparação leve de tokens do prefixo com palavras do nome do colaborador
  if (workingLocal) {
    const nameWords = normalizarNomeComparacao(colab.nome)
      .split(' ')
      .filter((w) => w.length >= 4 && !NAME_STOPWORDS.has(w));
    const localParts = workingLocal.split(/([._-])/);

    if (nameWords.length > 0) {
      let replacedAny = false;
      const newParts = localParts.map((part) => {
        if (part === '.' || part === '_' || part === '-' || part.length < 4) return part;
        const cleanPart = part.replace(/\d+$/g, '');
        if (cleanPart.length < 4) return part;
        // Se já é igual a uma palavra do nome ou abreviação/prefixo válido, não alerta
        if (nameWords.some((w) => w === cleanPart || w.startsWith(cleanPart))) return part;

        const matchWord = nameWords.find(
          (w) =>
            Math.abs(cleanPart.length - w.length) <= 1 &&
            distanciaDamerauLevenshtein(cleanPart, w) === 1,
        );
        if (matchWord) {
          replacedAny = true;
          const digitsSuffix = part.slice(cleanPart.length);
          alertas.push({
            codigo: 'GRAFIA_NOME_DIVERGENTE',
            titulo: 'Possível erro no nome',
            detalhe: `Possível troca de letra em "${cleanPart}" (cadastro: ${matchWord}).`,
          });
          if (!severidade) severidade = 'MEDIA';
          return `${matchWord}${digitsSuffix}`;
        }
        return part;
      });

      if (replacedAny) {
        suggestedLocal = newParts.join('');
      }
    }
  }

  const candidateEmail =
    suggestedLocal && suggestedDomain ? `${suggestedLocal}@${suggestedDomain}` : null;
  const emailSugerido =
    candidateEmail &&
    validarFormatoEmail(candidateEmail).valid &&
    (formatChanged || candidateEmail !== trimmedLower)
      ? candidateEmail
      : null;

  return {
    suspeito: alertas.length > 0,
    severidade,
    alertas,
    emailSugerido,
  };
}

function isLikelyHeaderLine(cells: string[]): boolean {
  const joined = normalizarNomeComparacao(cells.join(' '));
  return (
    (joined.includes('email') || joined.includes('e mail') || joined.includes('conta')) &&
    !cells.some((c) => c.includes('@'))
  );
}

function isLikelyCpfOrCode(cell: string): boolean {
  const cleaned = cell.replace(/[\s./-]+/g, '');
  return cleaned.length > 0 && /^\d+$/.test(cleaned);
}

export function parsearListaOficialEmails(rawText: string): {
  entradas: EntradaEmailOficial[];
  linhasIgnoradas: number;
} {
  const lines = String(rawText ?? '').split(/\r?\n/);
  const byEmail = new Map<string, EntradaEmailOficial>();
  let linhasIgnoradas = 0;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    // Separa por ; , ou tab; se não houver delimitador, trata como e-mail único
    const cells = /[;\t,]/.test(line)
      ? line.split(/[;\t,]/).map((c) => c.trim().replace(/^["']|["']$/g, ''))
      : [line.replace(/^["']|["']$/g, '')];

    if (isLikelyHeaderLine(cells)) {
      linhasIgnoradas += 1;
      continue;
    }

    let foundEmail: string | null = null;
    let foundEmailIndex = -1;
    for (let i = 0; i < cells.length; i += 1) {
      const candidate = normalizarEmailSeguro(cells[i]);
      if (candidate.includes('@') && validarFormatoEmail(candidate).valid) {
        foundEmail = candidate;
        foundEmailIndex = i;
        break;
      }
    }

    if (!foundEmail) {
      linhasIgnoradas += 1;
      continue;
    }

    let foundNome: string | null = null;
    for (let i = 0; i < cells.length; i += 1) {
      if (i === foundEmailIndex) continue;
      const cell = cells[i].trim();
      if (!cell || cell.includes('@') || isLikelyCpfOrCode(cell)) continue;
      if (cell.length >= 3 && /[a-zA-ZÀ-ÿ]/.test(cell)) {
        foundNome = cell;
        break;
      }
    }

    const existing = byEmail.get(foundEmail);
    if (!existing) {
      byEmail.set(foundEmail, { nome: foundNome, email: foundEmail });
    } else if (!existing.nome && foundNome) {
      byEmail.set(foundEmail, { nome: foundNome, email: foundEmail });
    }
  }

  return {
    entradas: Array.from(byEmail.values()),
    linhasIgnoradas,
  };
}

export function cruzarColaboradoresComListaOficial(
  colaboradores: ReadonlyArray<{
    id: string;
    nome: string;
    email: string;
    estadoConta: string;
  }>,
  entradasOficiais: ReadonlyArray<EntradaEmailOficial>,
): ResultadoCruzamentoOficial {
  const officialByEmail = new Map<string, EntradaEmailOficial>();
  const officialByName = new Map<string, EntradaEmailOficial[]>();

  for (const entry of entradasOficiais) {
    const emailNorm = normalizarEmailSeguro(entry.email);
    officialByEmail.set(emailNorm, { nome: entry.nome, email: emailNorm });
    if (entry.nome) {
      const nomeNorm = normalizarNomeComparacao(entry.nome);
      if (nomeNorm) {
        const list = officialByName.get(nomeNorm) ?? [];
        list.push({ nome: entry.nome, email: emailNorm });
        officialByName.set(nomeNorm, list);
      }
    }
  }

  const conferidos: ItemCruzamentoConferido[] = [];
  const divergentes: ItemCruzamentoDivergente[] = [];
  const naoEncontrados: ItemCruzamentoNaoEncontrado[] = [];

  for (const colab of colaboradores) {
    const emailNorm = normalizarEmailSeguro(colab.email);
    if (officialByEmail.has(emailNorm)) {
      conferidos.push({
        id: colab.id,
        nome: colab.nome,
        email: colab.email,
        estadoConta: colab.estadoConta,
      });
      continue;
    }

    const nomeNorm = normalizarNomeComparacao(colab.nome);
    let matched: EntradaEmailOficial | null = null;
    let motivoMatch = '';

    // 1. Nome exato na lista oficial
    const byNameMatches = nomeNorm ? officialByName.get(nomeNorm) : undefined;
    if (byNameMatches && byNameMatches.length === 1) {
      matched = byNameMatches[0];
      motivoMatch = 'Mesmo nome completo na lista oficial';
    }

    // 2. Similaridade de e-mail (mesmo domínio ou distância <= 2 + prefixo com distância <= 2)
    if (!matched && emailNorm.includes('@')) {
      const [local, domain] = emailNorm.split('@');
      let best: { entry: EntradaEmailOficial; score: number } | null = null;
      let tie = false;

      for (const entry of officialByEmail.values()) {
        const [offLocal, offDomain] = entry.email.split('@');
        const domDist = distanciaDamerauLevenshtein(domain, offDomain);
        const missingBr =
          (offDomain.endsWith('.br') && domain === offDomain.slice(0, -3)) ||
          (domain.endsWith('.br') && offDomain === domain.slice(0, -3));
        if (domDist > 2 && !missingBr) continue;

        const locDist = distanciaDamerauLevenshtein(local, offLocal);
        if (locDist > 2) continue;

        const score = locDist * 3 + (missingBr ? 1 : domDist);
        if (score === 0) continue;
        if (!best || score < best.score) {
          best = { entry, score };
          tie = false;
        } else if (score === best.score) {
          tie = true;
        }
      }

      if (best && !tie) {
        matched = best.entry;
        motivoMatch = 'E-mail muito próximo (possível erro de digitação)';
      }
    }

    // 3. Casamento único de primeiro + último sobrenome no prefixo do e-mail oficial
    if (!matched && nomeNorm) {
      const tokens = nomeNorm.split(' ').filter((t) => t.length >= 3 && !NAME_STOPWORDS.has(t));
      if (tokens.length >= 2) {
        const first = tokens[0];
        const last = tokens[tokens.length - 1];
        const candidates: EntradaEmailOficial[] = [];
        for (const entry of officialByEmail.values()) {
          const [offLocal] = entry.email.split('@');
          if (offLocal.includes(first) && offLocal.includes(last)) {
            candidates.push(entry);
          }
        }
        if (candidates.length === 1) {
          matched = candidates[0];
          motivoMatch = `Correspondência de nome (${first} · ${last})`;
        }
      }
    }

    if (matched) {
      divergentes.push({
        id: colab.id,
        nome: colab.nome,
        emailAtual: colab.email,
        emailOficialSugerido: matched.email,
        nomeOficial: matched.nome,
        motivoMatch,
        estadoConta: colab.estadoConta,
      });
    } else {
      naoEncontrados.push({
        id: colab.id,
        nome: colab.nome,
        email: colab.email,
        estadoConta: colab.estadoConta,
        motivo: 'E-mail não consta na lista oficial informada.',
      });
    }
  }

  return {
    conferidos,
    divergentes,
    naoEncontrados,
    totalOficiais: officialByEmail.size,
  };
}
