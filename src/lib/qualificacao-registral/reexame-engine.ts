/**
 * Motor puro do Fluxo de Reexame de Títulos Devolvidos (2ª Entrada).
 *
 * - Controla status item a item das exigências (`PENDENTE` | `ATENDIDA` | `DISPENSADA`);
 * - Prioriza prazo legal real de reentrada / prenotação do SRVSQL\WEBRI (LRP art. 205);
 * - Mantém observações de reexame estritamente no Bloco Interno (nunca saem na Nota Devolutiva).
 *
 * Browser + Server safe (não importa Prisma nem módulos `node:*`).
 */

import type { QualificacaoContraditorioWebriDTO } from '@/lib/qualificacao-registral/connector-bridge';
import type {
  ExigenciaNotaDTO,
  StatusCanonicoQualificacao,
  StatusReexameExigencia,
} from '@/lib/qualificacao-registral/dossie-workspace';
import {
  classificarUrgenciaPrazo,
  type PainelOficialUrgenciaDTO,
} from '@/lib/qualificacao-registral/painel-oficial-engine';

export interface ResumoReexameDTO {
  emReexame: boolean;
  origemSinalReexame: 'WEBRI_REENTRADA' | 'DOSSIE_DEVOLVIDO' | 'EXIGENCIAS_ATIVAS' | null;
  dataUltimaReentrada: string | null;
  dataDevolucaoAnterior: string | null;
  prazoLegalIso: string | null;
  prazoFonteLabel: string;
  urgenciaPrazo: PainelOficialUrgenciaDTO;
  totalExigencias: number;
  pendentes: number;
  atendidas: number;
  dispensadas: number;
  todasSanadas: boolean;
  percentualSanado: number;
}

export function avaliarResumoReexame(params: {
  statusCanonico?: StatusCanonicoQualificacao | null;
  exigencias: readonly ExigenciaNotaDTO[];
  dataLimiteValidade?: string | null;
  contraditorioWebri?: QualificacaoContraditorioWebriDTO | null;
  now?: Date;
}): ResumoReexameDTO {
  const now = params.now ?? new Date();
  const proto = params.contraditorioWebri?.protocoloAtual ?? null;

  let prazoLegalIso: string | null = null;
  let prazoFonteLabel = 'Prazo da prenotação (referência)';

  if (proto?.dtExpiraReentrada) {
    prazoLegalIso = proto.dtExpiraReentrada;
    prazoFonteLabel = 'Prazo de reentrada (WebRI · LRP art. 205)';
  } else if (proto?.dtExpiraPrn) {
    prazoLegalIso = proto.dtExpiraPrn;
    prazoFonteLabel = 'Validade da prenotação (WebRI · LRP art. 205)';
  } else if (params.dataLimiteValidade) {
    prazoLegalIso = params.dataLimiteValidade;
    prazoFonteLabel = 'Prazo de prenotação (referência SiplanIA)';
  }

  const urgenciaPrazo = classificarUrgenciaPrazo(prazoLegalIso, now);

  let pendentes = 0;
  let atendidas = 0;
  let dispensadas = 0;
  for (const ex of params.exigencias) {
    const st = ex.statusReexame ?? 'PENDENTE';
    if (st === 'ATENDIDA') atendidas += 1;
    else if (st === 'DISPENSADA') dispensadas += 1;
    else pendentes += 1;
  }

  const totalExigencias = params.exigencias.length;
  const sanadas = atendidas + dispensadas;
  const todasSanadas = totalExigencias > 0 && pendentes === 0;
  const percentualSanado =
    totalExigencias > 0 ? Math.round((sanadas / totalExigencias) * 100) : 0;

  const sinalWebri = Boolean(
    proto?.dataUltimaReentrada ||
      proto?.situacao === 'RETIRADO_EM_EXIGENCIA' ||
      proto?.dtDevolucao,
  );
  const sinalDossie = params.statusCanonico === 'DEVOLVIDO_NOTA';
  const sinalItens = sanadas > 0;

  const origemSinalReexame: ResumoReexameDTO['origemSinalReexame'] = sinalWebri
    ? 'WEBRI_REENTRADA'
    : sinalDossie
      ? 'DOSSIE_DEVOLVIDO'
      : sinalItens
        ? 'EXIGENCIAS_ATIVAS'
        : null;

  return {
    emReexame: Boolean(origemSinalReexame),
    origemSinalReexame,
    dataUltimaReentrada: proto?.dataUltimaReentrada ?? null,
    dataDevolucaoAnterior: proto?.dtDevolucao ?? null,
    prazoLegalIso,
    prazoFonteLabel,
    urgenciaPrazo,
    totalExigencias,
    pendentes,
    atendidas,
    dispensadas,
    todasSanadas,
    percentualSanado,
  };
}

export function filtrarExigenciasPendentesReexame(
  exigencias: readonly ExigenciaNotaDTO[],
): ExigenciaNotaDTO[] {
  return exigencias.filter((ex) => (ex.statusReexame ?? 'PENDENTE') === 'PENDENTE');
}

export function atualizarStatusReexameItem(
  exigencias: readonly ExigenciaNotaDTO[],
  id: string,
  status: StatusReexameExigencia,
  observacaoReexame?: string,
  nowIso: string = new Date().toISOString(),
): ExigenciaNotaDTO[] {
  return exigencias.map((ex) => {
    if (ex.id !== id) return ex;
    return {
      ...ex,
      statusReexame: status,
      observacaoReexame:
        observacaoReexame !== undefined
          ? observacaoReexame.slice(0, 500)
          : ex.observacaoReexame,
      reexaminadaEm: nowIso,
    };
  });
}

export function formatarEventoReexameParaTrilha(params: {
  tipo: 'REENTRADA' | 'CONCLUIDO_APTO' | 'SEGUNDA_NOTA';
  resumo: ResumoReexameDTO;
}): string {
  const { tipo, resumo } = params;
  const contagens = `${resumo.atendidas} atendida(s), ${resumo.dispensadas} dispensada(s), ${resumo.pendentes} pendente(s) de ${resumo.totalExigencias}.`;

  if (tipo === 'REENTRADA') {
    return `Reentrada (2ª entrada) registrada para reexame das exigências anteriores. Situação atual: ${contagens}`;
  }
  if (tipo === 'CONCLUIDO_APTO') {
    return `Todas as exigências anteriores foram sanadas no reexame (${contagens}) Dossiê retomado para conferência e aprovação final.`;
  }
  return `Nota Devolutiva complementar (reexame) gerada somente com exigências pendentes. Situação atual: ${contagens}`;
}
