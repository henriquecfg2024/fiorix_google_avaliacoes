/**
 * Modelos Gemini ativos e estáveis utilizados pelos assistentes de IA do FIORIX.
 * Centralizado para evitar divergência e facilitar testes unitários.
 */
export const FIORIX_CHAT_GEMINI_MODELS = [
  'gemini-2.5-flash-lite',
  'gemini-2.5-flash',
] as const;

export const FIORIX_IT_GEMINI_MODELS = [
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite',
] as const;
