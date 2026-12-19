/**
 * Helpers puros para normalização e construção de links entre entidades do FIORIX
 * (Protocolos/Prenotações e Matrículas Livro 2).
 */

export function extrairDigitosEntidade(valor: string | number | null | undefined): string {
  if (valor === null || valor === undefined) return '';
  return String(valor).replace(/\D+/g, '');
}

export function construirUrlRastreioProtocolo(
  protocolo: string | number | null | undefined
): string | null {
  const digitos = extrairDigitosEntidade(protocolo);
  if (!digitos) return null;
  return `/trajetoria-titulo?p=${encodeURIComponent(digitos)}`;
}

export function construirUrlPesquisaMatricula(
  matricula: string | number | null | undefined
): string | null {
  const digitos = extrairDigitosEntidade(matricula);
  if (!digitos) return null;
  return `/gestao-documental/pesquisa?matricula=${encodeURIComponent(digitos)}`;
}

export function construirUrlFichaProtocolo(
  protocolo: string | number | null | undefined
): string | null {
  const digitos = extrairDigitosEntidade(protocolo);
  if (!digitos) return null;
  return `/protocolo/${encodeURIComponent(digitos)}`;
}

export function construirUrlFichaMatricula(
  matricula: string | number | null | undefined
): string | null {
  const digitos = extrairDigitosEntidade(matricula);
  if (!digitos) return null;
  return `/matricula/${encodeURIComponent(digitos)}`;
}

const OUTROS_LIVROS_REGEX = /\b(lv\.?\s*[1345]|livro\s*[1345]|auxiliar|transcri|hipoteca|penhor)/i;
const NUMERO_PURO_REGEX = /^\d{1,8}$/;
const PREFIXO_LV2_REGEX = /^(?:mat(?:r[íi]cula)?\.?|lv\.?\s*2|l\.?\s*2|livro\s*2)\s*(?:n[º°o.]*\s*)?(\d{1,8})$/i;

/**
 * Extrai os dígitos da matrícula apenas quando o campo representa claramente
 * uma matrícula do Livro 2 (LV2). Retorna null para outros livros ou textos genéricos.
 */
export function extrairMatriculaLv2DeNumeroLivro(
  valor: string | number | null | undefined
): string | null {
  if (valor === null || valor === undefined) return null;
  const texto = String(valor).trim();
  if (!texto) return null;

  if (OUTROS_LIVROS_REGEX.test(texto)) {
    return null;
  }

  if (NUMERO_PURO_REGEX.test(texto)) {
    return texto;
  }

  const matchPrefixo = PREFIXO_LV2_REGEX.exec(texto);
  if (matchPrefixo?.[1]) {
    return matchPrefixo[1];
  }

  return null;
}
