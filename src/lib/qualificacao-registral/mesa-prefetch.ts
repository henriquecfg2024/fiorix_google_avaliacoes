/**
 * Helpers puros para pré-carregamento paralelo de matrícula (.KEN) na Mesa de Qualificação Registral.
 */

export function normalizarDigitosMatricula(valor?: string | null): string {
  if (!valor) return '';
  const digits = String(valor).replace(/\D+/g, '').replace(/^0+/, '');
  return digits;
}

/**
 * Indica se, após receber o dossiê completo do SiplanIA/WebRI, é necessário recarregar
 * a primeira matrícula (.KEN) porque o pré-carregamento usou outra matrícula ou não ocorreu.
 */
export function deveRecarregarMatriculaAposDossie(
  preFetchedMatricula: string | null,
  matriculaCarregada: string | null,
): boolean {
  const carregadaNorm = normalizarDigitosMatricula(matriculaCarregada);
  if (!carregadaNorm) return false;
  const preNorm = normalizarDigitosMatricula(preFetchedMatricula);
  return carregadaNorm !== preNorm;
}
