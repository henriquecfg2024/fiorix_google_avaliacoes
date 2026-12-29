/**
 * Normalizador puro (Browser + Server safe) para o retorno do Contraditório ao Vivo
 * no `SRVSQL\WEBRI`, garantindo defesa em profundidade contra connectors legados (< v2.6.51),
 * higiene de números de protocolo (sem `#`) e consolidação do workflow de `Tarefas`.
 */

import type {
  QualificacaoContraditorioWebriDTO,
  QualificacaoWebriOutroAtoEditorMatriculaDTO,
  QualificacaoWebriResumoFilaDTO,
  QualificacaoWebriTarefaWorkflowDTO,
  QualificacaoWebriWorkflowResumoFilaDTO,
  SemaforoContraditorioWebri,
} from '@/lib/qualificacao-registral/connector-bridge';

function formatDataCurtaBr(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/);
  if (!m) return null;
  return m[4] ? `${m[3]}/${m[2]}/${m[1]} ${m[4]}:${m[5]}` : `${m[3]}/${m[2]}/${m[1]}`;
}

function stripHashAntesProtocolo(text: string): string {
  return text.replace(/#(\d{4,9})/g, '$1');
}

function foldPt(raw: string | null | undefined): string {
  return String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function ehMinutaNaoRegistrada(m: {
  ultimaDataAtoWebri: string | null;
  ultimaDataDigitacaoWebri: string | null;
}): boolean {
  return !m.ultimaDataAtoWebri && Boolean(m.ultimaDataDigitacaoWebri);
}

/**
 * Classifica o estágio operacional mais avançado de um protocolo a partir das linhas
 * de `public.fiorix_tarefas_dados` (sincronizadas da `pr_Fiorix_BI_TAREFAS_Incremental_v2`).
 */
export function classificarWorkflowTarefasWebri(
  tarefas: QualificacaoWebriTarefaWorkflowDTO[],
): QualificacaoWebriWorkflowResumoFilaDTO | null {
  if (!tarefas || tarefas.length === 0) return null;

  const sorted = [...tarefas].sort((a, b) => a.idTarefa - b.idTarefa);

  const agPgtoAberto = sorted.find(
    (t) =>
      /AGUARDAN?DO PAGAMENTO/.test(foldPt(t.tarefa)) &&
      foldPt(t.situacao) !== 'FINALIZADA',
  );
  if (agPgtoAberto) {
    return {
      faseLabel: 'WebRI: Aguard. Pagamento',
      faseCodigo: 'AGUARDANDO_PAGAMENTO',
      responsavel: agPgtoAberto.responsavel,
      atualizadoEm: agPgtoAberto.dataAbertura ?? agPgtoAberto.dataFinalizacao,
    };
  }

  const devolvido = sorted.find(
    (t) =>
      /BALCAO DEVOLVIDO|CUSTAS\/DEVOLUCAO/.test(foldPt(t.tarefa)) &&
      foldPt(t.situacao) !== 'FINALIZADA',
  );
  if (devolvido) {
    return {
      faseLabel: 'WebRI: Devolvido',
      faseCodigo: 'DEVOLVIDO',
      responsavel: devolvido.responsavel,
      atualizadoEm: devolvido.dataAbertura ?? devolvido.dataFinalizacao,
    };
  }

  const calcCustas = [...sorted]
    .reverse()
    .find((t) => /CALCULO DE CUSTAS/.test(foldPt(t.tarefa)));
  if (calcCustas && foldPt(calcCustas.situacao) === 'FINALIZADA') {
    return {
      faseLabel: 'WebRI: Custas Calculadas',
      faseCodigo: 'CALCULO_CUSTAS',
      responsavel: calcCustas.responsavel,
      atualizadoEm: calcCustas.dataFinalizacao ?? calcCustas.dataAbertura,
    };
  }

  const qualificacao = [...sorted]
    .reverse()
    .find((t) => /QUALIFICACAO/.test(foldPt(t.tarefa)));
  if (qualificacao && foldPt(qualificacao.situacao) === 'FINALIZADA') {
    return {
      faseLabel: 'WebRI: Qualificado',
      faseCodigo: 'QUALIFICADO',
      responsavel: qualificacao.responsavel,
      atualizadoEm: qualificacao.dataFinalizacao ?? qualificacao.dataAbertura,
    };
  }

  const ultima = sorted[sorted.length - 1];
  if (!ultima) return null;
  return {
    faseLabel: `WebRI: ${ultima.tarefa}`,
    faseCodigo: 'EM_TRAMITE',
    responsavel: ultima.responsavel,
    atualizadoEm: ultima.dataFinalizacao ?? ultima.dataAbertura,
    origem: 'BI_TAREFAS',
  };
}

/**
 * Unifica o estado ao vivo do `SRVSQL\WEBRI` (`webriResumo`, fonte primária)
 * com a trilha de `public.fiorix_tarefas_dados` (`tarefaResumo`, fallback/responsável).
 */
export function mesclarResumoWebriNaFila(
  webriResumo: QualificacaoWebriResumoFilaDTO | null | undefined,
  tarefaResumo: QualificacaoWebriWorkflowResumoFilaDTO | null | undefined,
): QualificacaoWebriWorkflowResumoFilaDTO | null {
  if (!webriResumo) {
    return tarefaResumo ? { ...tarefaResumo, origem: 'BI_TAREFAS' } : null;
  }

  const resp = tarefaResumo?.responsavel ?? null;

  switch (webriResumo.faseOperacionalWebri) {
    case 'REGISTRADO':
      return {
        faseLabel: 'Registrado (WebRI)',
        faseCodigo: 'REGISTRADO',
        responsavel: resp,
        atualizadoEm: webriResumo.dataUltimoRegistro ?? tarefaResumo?.atualizadoEm ?? null,
        origem: 'SRVSQL_AO_VIVO',
      };
    case 'CANCELADO':
      return {
        faseLabel: 'Cancelado (WebRI)',
        faseCodigo: 'ENCERRADO_WEBRI',
        responsavel: resp,
        atualizadoEm: tarefaResumo?.atualizadoEm ?? null,
        origem: 'SRVSQL_AO_VIVO',
      };
    case 'EXPIRADO':
      return {
        faseLabel: 'Expirado (WebRI)',
        faseCodigo: 'ENCERRADO_WEBRI',
        responsavel: resp,
        atualizadoEm: webriResumo.dtExpiraPrn ?? tarefaResumo?.atualizadoEm ?? null,
        origem: 'SRVSQL_AO_VIVO',
      };
    case 'PARALISADO_OU_JUDICIAL':
      return {
        faseLabel: 'Paralisado/Judicial (WebRI)',
        faseCodigo: 'ENCERRADO_WEBRI',
        responsavel: resp,
        atualizadoEm: tarefaResumo?.atualizadoEm ?? null,
        origem: 'SRVSQL_AO_VIVO',
      };
    case 'RETIRADO_EM_EXIGENCIA':
      return {
        faseLabel: 'Devolvido / Exigência (WebRI)',
        faseCodigo: 'DEVOLVIDO',
        responsavel: resp,
        atualizadoEm: webriResumo.dtDevolucao ?? tarefaResumo?.atualizadoEm ?? null,
        origem: 'SRVSQL_AO_VIVO',
      };
    case 'AGUARDANDO_COMPLEMENTO_DEPOSITO':
      return {
        faseLabel: 'Qualificado · Aguard. Pagamento',
        faseCodigo: 'AGUARDANDO_PAGAMENTO',
        responsavel: resp,
        atualizadoEm: tarefaResumo?.atualizadoEm ?? null,
        valorComplementoPendente: webriResumo.valorComplementoPendente,
        qtdMinutasSemRegistro: webriResumo.qtdMinutasSemRegistro,
        enviarCustasArisp: webriResumo.enviarCustasArisp,
        origem: 'SRVSQL_AO_VIVO',
      };
    case 'MINUTA_PRONTA_DEPOSITO_COBERTO':
      return {
        faseLabel: 'Qualificado · Depósito Coberto',
        faseCodigo: 'DEPOSITO_COBERTO',
        responsavel: resp,
        atualizadoEm: tarefaResumo?.atualizadoEm ?? null,
        qtdMinutasSemRegistro: webriResumo.qtdMinutasSemRegistro,
        enviarCustasArisp: webriResumo.enviarCustasArisp,
        origem: 'SRVSQL_AO_VIVO',
      };
    case 'MINUTA_EM_DIGITACAO':
      return {
        faseLabel: 'Minuta no WebRI (S/Registro)',
        faseCodigo: 'MINUTA_WEBRI',
        responsavel: resp,
        atualizadoEm: tarefaResumo?.atualizadoEm ?? null,
        qtdMinutasSemRegistro: webriResumo.qtdMinutasSemRegistro,
        origem: 'SRVSQL_AO_VIVO',
      };
    case 'EM_ANALISE':
    default:
      if (
        tarefaResumo &&
        (tarefaResumo.faseCodigo === 'AGUARDANDO_PAGAMENTO' ||
          tarefaResumo.faseCodigo === 'QUALIFICADO' ||
          tarefaResumo.faseCodigo === 'CALCULO_CUSTAS' ||
          tarefaResumo.faseCodigo === 'DEVOLVIDO')
      ) {
        return { ...tarefaResumo, origem: 'BI_TAREFAS' };
      }
      return null;
  }
}

/**
 * Normaliza o DTO de contraditório ao vivo do WebRI:
 * - Rebaixa falso `NOVO_ATO_APOS_SIPLANIA` quando a matrícula só possui minuta sem `DataAto`
 *   (defesa imediata mesmo se o connector ainda estiver na v2.6.50);
 * - Preserva 100% do alerta `CRITICO`/`VERMELHO` para atos efetivamente registrados (`ultimaDataAtoWebri != null`);
 * - Anexa e cruza a linha do tempo de `tarefasWebri` (`AGUARDANDO PAGAMENTO` -> `AGUARDANDO_COMPLEMENTO_DEPOSITO`);
 * - Remove `#` antes de números de protocolo nos textos de alerta.
 */
export function normalizarContraditorioWebri(
  raw: QualificacaoContraditorioWebriDTO,
  tarefasWebri?: QualificacaoWebriTarefaWorkflowDTO[],
): QualificacaoContraditorioWebriDTO {
  const rebaixadas = new Set<number>();

  const matriculas = raw.matriculas.map((m) => {
    if (m.novoAtoAposSiplania && ehMinutaNaoRegistrada(m)) {
      rebaixadas.add(m.matricula);
      return {
        ...m,
        novoAtoAposSiplania: false,
        possuiMinutaNaoRegistrada: true,
      };
    }
    const minutasDaMat = (raw.protocoloAtual?.minutasEmDigitacao ?? []).some(
      (min) => min.matricula === m.matricula,
    );
    if (minutasDaMat && !m.possuiMinutaNaoRegistrada) {
      return { ...m, possuiMinutaNaoRegistrada: true };
    }
    return m;
  });

  const concorrentesByKey = new Map<
    string,
    QualificacaoContraditorioWebriDTO['concorrentes'][number]
  >();
  const concorrentesByProto = new Map<
    string,
    QualificacaoContraditorioWebriDTO['concorrentes'][number]
  >();
  for (const cc of raw.concorrentes ?? []) {
    concorrentesByKey.set(`${cc.matricula}:${cc.protocolo}`, cc);
    if (!concorrentesByProto.has(String(cc.protocolo))) {
      concorrentesByProto.set(String(cc.protocolo), cc);
    }
  }

  const alertasFiltrados = raw.alertas
    .filter((al) => !(al.codigo === 'NOVO_ATO_APOS_SIPLANIA' && al.matricula && rebaixadas.has(al.matricula)))
    .map((al) => {
      if (al.codigo === 'NOVO_PROTOCOLO_POS_ROBO' && al.protocolo) {
        const cc =
          (al.matricula ? concorrentesByKey.get(`${al.matricula}:${al.protocolo}`) : undefined) ??
          concorrentesByProto.get(String(al.protocolo));
        if (
          cc &&
          cc.relacaoComAtual === 'POSTERIOR_CONCORRENTE' &&
          !cc.tipoEspecialBloqueio &&
          cc.situacao !== 'REGISTRADO'
        ) {
          return {
            ...al,
            nivel: 'ATENCAO' as const,
            codigo: 'CONCORRENTE_POSTERIOR',
            titulo: `Protocolo posterior ${cc.protocolo} na fila da Mat. ${cc.matricula}`,
            detalhe: `Entrada em ${formatDataCurtaBr(cc.dtRecep) ?? 'data recente'} (${cc.tipoPrenotacaoDesc || cc.situacao}). Protocolo posterior não impede a qualificação deste título prioritário (LRP arts. 186 e 191).`,
          };
        }
      }
      return {
        ...al,
        titulo: stripHashAntesProtocolo(al.titulo),
        detalhe: stripHashAntesProtocolo(al.detalhe),
      };
    });

  for (const matNum of rebaixadas) {
    const mm = matriculas.find((x) => x.matricula === matNum);
    const dataDig = formatDataCurtaBr(mm?.ultimaDataDigitacaoWebri);
    alertasFiltrados.push({
      nivel: 'INFO',
      codigo: 'MINUTA_NAO_REGISTRADA_WEBRI',
      titulo: `Minuta sem registro detectada na Matrícula ${matNum}`,
      detalhe: `A sequência ${mm?.ultimoSeqAtoWebri ?? '—'} foi digitada${dataDig ? ` em ${dataDig}` : ''} no Editor WebRI, mas ainda não possui data de registro (DataAto) — não bloqueia a qualificação.`,
      matricula: matNum,
    });
  }

  const tarefasOrdenadas = tarefasWebri
    ? [...tarefasWebri].sort((a, b) => a.idTarefa - b.idTarefa)
    : raw.tarefasWebri;

  let protocoloAtual = raw.protocoloAtual ? { ...raw.protocoloAtual } : null;

  if (protocoloAtual && tarefasOrdenadas && tarefasOrdenadas.length > 0) {
    const temAgPgtoAberto = tarefasOrdenadas.some(
      (t) =>
        /AGUARDAN?DO PAGAMENTO/.test(foldPt(t.tarefa)) &&
        foldPt(t.situacao) !== 'FINALIZADA',
    );
    if (
      temAgPgtoAberto &&
      protocoloAtual.situacao === 'ABERTO' &&
      protocoloAtual.faseOperacionalWebri !== 'AGUARDANDO_COMPLEMENTO_DEPOSITO'
    ) {
      protocoloAtual = {
        ...protocoloAtual,
        faseOperacionalWebri: 'AGUARDANDO_COMPLEMENTO_DEPOSITO',
      };
      const jaTemInfo = alertasFiltrados.some(
        (al) => al.codigo === 'AGUARDANDO_COMPLEMENTO_DEPOSITO',
      );
      if (!jaTemInfo) {
        alertasFiltrados.push({
          nivel: 'INFO',
          codigo: 'AGUARDANDO_COMPLEMENTO_DEPOSITO',
          titulo: 'Qualificado no WebRI — aguardando complemento de depósito (pagamento)',
          detalhe:
            'A aba Tarefas do WebRI indica etapa AGUARDANDO PAGAMENTO em aberto para este protocolo.',
          protocolo: protocoloAtual.protocolo,
        });
      }
    }
  }

  const hasCritico = alertasFiltrados.some((al) => al.nivel === 'CRITICO');
  const hasAtencao =
    alertasFiltrados.some((al) => al.nivel === 'ATENCAO') ||
    raw.avisosDegradacao.length > 0;

  const semaforo: SemaforoContraditorioWebri = hasCritico
    ? 'VERMELHO'
    : hasAtencao || !raw.webriOk
      ? 'AMARELO'
      : 'VERDE';

  const atoIdsProprios = new Set<number>();
  for (const mn of protocoloAtual?.minutasEmDigitacao ?? []) atoIdsProprios.add(mn.atoId);
  for (const ed of protocoloAtual?.atosEditorWebri ?? []) atoIdsProprios.add(ed.atoId);
  const protoAtualNum = protocoloAtual?.protocolo ?? raw.protocoloConsultado ?? null;
  const seenOutroAto = new Set<number>();
  const outrosAtosEditorMatricula: QualificacaoWebriOutroAtoEditorMatriculaDTO[] = [];
  for (const oa of raw.outrosAtosEditorMatricula ?? []) {
    if (!oa || typeof oa.atoId !== 'number') continue;
    if (seenOutroAto.has(oa.atoId) || atoIdsProprios.has(oa.atoId)) continue;
    if (protoAtualNum !== null && oa.protocoloVinculado === protoAtualNum) continue;
    seenOutroAto.add(oa.atoId);
    outrosAtosEditorMatricula.push(oa);
  }
  outrosAtosEditorMatricula.sort((a, b) => {
    if (a.matricula !== b.matricula) return a.matricula - b.matricula;
    if (a.seqAto !== b.seqAto) return a.seqAto - b.seqAto;
    return a.atoId - b.atoId;
  });

  return {
    ...raw,
    semaforo,
    protocoloAtual,
    matriculas,
    outrosAtosEditorMatricula,
    alertas: alertasFiltrados,
    ...(tarefasOrdenadas && tarefasOrdenadas.length > 0 ? { tarefasWebri: tarefasOrdenadas } : {}),
  };
}

export interface ResumoOutrosAtosEditorWebriDTO {
  totalAtos: number;
  matriculas: number[];
  titulo: string;
  avisoJuridicoDestaque: string;
  orientacaoJuridica: string;
  itens: QualificacaoWebriOutroAtoEditorMatriculaDTO[];
}

export const AVISO_JURIDICO_DESTAQUE_OUTROS_ATOS_EDITOR =
  'Estes atos em elaboração não impedem a redação nem a qualificação do texto do ato objeto desta prenotação.';

export const ORIENTACAO_JURIDICA_OUTROS_ATOS_EDITOR =
  'Antes da lavratura definitiva, confira a numeração sequencial e a ordem cronológica de prioridade das prenotações (arts. 186 e 191 da Lei nº 6.015/1973), evitando colisão de número de ato ou ofensa à continuidade registral.';

/**
 * Resume de forma objetiva e jurídica os outros atos em elaboração (sem registro definitivo)
 * encontrados no Editor WebRI nas mesmas matrículas da prenotação atual.
 */
export function descreverOutrosAtosEditorWebri(
  outrosAtos: readonly QualificacaoWebriOutroAtoEditorMatriculaDTO[] | null | undefined,
): ResumoOutrosAtosEditorWebriDTO | null {
  if (!outrosAtos || outrosAtos.length === 0) return null;
  const itens = [...outrosAtos].sort((a, b) => {
    if (a.matricula !== b.matricula) return a.matricula - b.matricula;
    if (a.seqAto !== b.seqAto) return a.seqAto - b.seqAto;
    return a.atoId - b.atoId;
  });
  const matriculas = Array.from(new Set(itens.map((i) => i.matricula))).sort((a, b) => a - b);
  const totalAtos = itens.length;
  const titulo =
    matriculas.length === 1
      ? totalAtos === 1
        ? `Há 1 outro ato em elaboração no Editor WebRI na Matrícula ${matriculas[0]}`
        : `Há ${totalAtos} outros atos em elaboração no Editor WebRI na Matrícula ${matriculas[0]}`
      : `Há ${totalAtos} outros atos em elaboração no Editor WebRI nas matrículas desta prenotação`;

  return {
    totalAtos,
    matriculas,
    titulo,
    avisoJuridicoDestaque: AVISO_JURIDICO_DESTAQUE_OUTROS_ATOS_EDITOR,
    orientacaoJuridica: ORIENTACAO_JURIDICA_OUTROS_ATOS_EDITOR,
    itens,
  };
}
