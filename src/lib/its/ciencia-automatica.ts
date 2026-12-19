/**
 * Regra da ciência automática ao abrir a Minha IT.
 *
 * Só o próprio responsável principal ganha ciência automática da versão vigente.
 * Em modo supervisão (ADMIN/MASTER vendo IT de outra pessoa) e para leitores ou
 * corresponsáveis, a ciência precisa ser registrada explicitamente no detalhe da IT.
 */
export type PapelNaItCiencia = 'RESPONSAVEL_PRINCIPAL' | 'CORRESPONSAVEL' | 'LEITOR';

export function deveRegistrarCienciaAutomatica(
  papelNaIt: PapelNaItCiencia | null | undefined,
  isSupervisao: boolean
): boolean {
  return papelNaIt === 'RESPONSAVEL_PRINCIPAL' && !isSupervisao;
}
