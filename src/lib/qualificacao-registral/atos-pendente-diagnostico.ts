/**
 * Diagnóstico puro (Browser + Server safe) para logs `ATOS_PENDENTE` e
 * `CONFERIR_CONTRADITORIO` ("Matrícula não resolvida pelo robô") emitidos
 * pelo robô externo do SiplanIA.
 *
 * Princípios invioláveis:
 *  - 100% somente leitura (zero escrita em SRVSIPLANIA, SRVSQL\WEBRI ou .KEN);
 *  - Nunca suprime riscos registrais reais (ex.: frações divididas igualmente,
 *    WebRI indisponível, matrícula não resolvida nem no WebRI ou logs desconhecidos);
 *  - Preserva o log técnico bruto original para rastreabilidade completa.
 */

import type {
  QualificacaoContraditorioWebriDTO,
  QualificacaoDossieDTO,
} from '@/lib/qualificacao-registral/connector-bridge';

export type StatusVisualAtosPendente =
  | 'SUPRIDO_PELO_FIORIX'
  | 'ACAO_ASSISTIDA_FIORIX'
  | 'ATENCAO_CONFERENCIA';

export type CategoriaAtosPendente =
  | 'WEBRI_SEQUENCIA'
  | 'GERACAO_ATO_MODELO'
  | 'LIMITE_REGISTROS_ROBO'
  | 'CONTRADITORIO_FINALIZADO_WEBRI'
  | 'MODELO_NOTA_AUSENTE'
  | 'PERCENTUAL_DIVIDIDO'
  | 'MATRICULA_NAO_RESOLVIDA'
  | 'OUTRO_ATOS_PENDENTE';

export type AcaoSugeridaAtosPendente =
  | 'ABRIR_CONTRADITORIO'
  | 'ABRIR_ATOS'
  | 'ABRIR_NOTA'
  | 'REVALIDAR_WEBRI'
  | null;

export interface DescarteOcrMatricula {
  ocrDescartado: string;
  webriCorreta: string;
}

export interface ItemDiagnosticoAtosRoboDTO {
  id: string;
  pendenciaId: number;
  tipoOriginal: string;
  categoria: CategoriaAtosPendente;
  statusVisual: StatusVisualAtosPendente;
  suprido: boolean;
  badgeLabel: string;
  tituloCurto: string;
  explicacaoClara: string;
  acaoSugerida: AcaoSugeridaAtosPendente;
  acaoLabel: string | null;
  mensagemBruta: string;
}

export interface DiagnosticoPendenciasAtosRoboDTO {
  itens: ItemDiagnosticoAtosRoboDTO[];
  pendenciaIdsTratados: number[];
  totalSupridos: number;
  totalAcaoAssistida: number;
  totalAtencao: number;
  descartesOcr: DescarteOcrMatricula[];
}

const REGEX_MATRICULA_NAO_RESOLVIDA = /matr[ií]cula\s+n[aã]o\s+resolvida\s+pelo\s+rob[oô]/i;
const REGEX_WEBRI_SEQUENCIA = /webri\s+indispon[ií]vel\s+para\s+conferir\s+a\s+sequ[êe]ncia/i;
const REGEX_GERACAO_ATO_MODELO =
  /gera[cç][aã]o\s+autom[aá]tica\s+de\s+atos\s+n[aã]o\s+conclu[ií]da|falha\s+ao\s+gerar\s+automaticamente\s+a\s+averba[cç][aã]o/i;
const REGEX_MODELO_NOTA_AUSENTE =
  /nenhum\s+modelo\s+de\s+['"]?nota\s+devolutiva['"]?/i;
const REGEX_PERCENTUAL_DIVIDIDO =
  /percentual\s+dividido\s+igualmente|sem\s+base\s+no\s+t[ií]tulo/i;
const REGEX_LIMITE_REGISTROS_ROBO =
  /acima\s+do\s+limite\s+de\s+\d+\s+registro(?:\(s\))?\s+autom[aá]tico(?:\(s\))?|nenhum\s+foi\s+gerado\.\s*escolha\s+na\s+gera[cç][aã]o\s+de\s+atos/i;
const REGEX_CONTRADITORIO_JA_FINALIZADO_HUMANO =
  /(?:tarefa\s+de\s+contradit[oó]rio.*j[aá]\s+foi\s+finalizada|contradit[oó]rio\s+n[aã]o\s+gravado\s+pelo\s+rob[oô].*j[aá]\s+foi\s+finalizada)/i;
const REGEX_TODAS_PESSOAS_MATRICULAS_NO_TITULO =
  /todas\s+as\s+pessoas\s+e\s+matr[ií]culas\s+do\s+resumo\s+j[aá]\s+constam\s+no\s+t[ií]tulo/i;

const FASES_WEBRI_ENCERRADAS_OU_DEVOLVIDAS = new Set([
  'REGISTRADO',
  'RETIRADO_EM_EXIGENCIA',
  'CANCELADO',
  'EXPIRADO',
]);

function rotuloFaseWebri(fase: string | null | undefined): string {
  switch (fase) {
    case 'REGISTRADO':
      return 'registrada';
    case 'RETIRADO_EM_EXIGENCIA':
      return 'retirada / devolvida em exigência';
    case 'CANCELADO':
      return 'cancelada';
    case 'EXPIRADO':
      return 'expirada';
    default:
      return 'em trâmite';
  }
}

/**
 * Extrai pares `{ ocrDescartado, webriCorreta }` dos avisos de degradação quando o
 * conector descarta uma matrícula com erro de OCR do SiplanIA em favor da oficial do WebRI.
 */
export function extrairDescartesOcr(avisos: readonly string[]): DescarteOcrMatricula[] {
  const out: DescarteOcrMatricula[] = [];
  const seen = new Set<string>();
  const re =
    /OCR\s+do\s+SiplanIA\s+descartado\s+em\s+favor\s+do\s+WebRI:\s*(\d+)[^0-9]{0,60}?(?:em\s+vez\s+de|→|->)\s*(\d+)/gi;

  for (const raw of avisos) {
    if (!raw) continue;
    re.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(raw)) !== null) {
      const ocrDescartado = m[1];
      const webriCorreta = m[2];
      const key = `${ocrDescartado}->${webriCorreta}`;
      if (!seen.has(key)) {
        seen.add(key);
        out.push({ ocrDescartado, webriCorreta });
      }
    }
  }
  return out;
}

function extrairMatriculaTexto(texto: string): string | null {
  const m = texto.match(/matr[ií]cula\s*(?:n[ºo°]?\s*)?(\d{2,9})/i);
  return m ? m[1] : null;
}

function extrairModeloEntreAspas(texto: string): string | null {
  const m = texto.match(/['"“]([^'"”]{3,120})['"”]/);
  return m ? m[1].trim() : null;
}

function normalizarNumMatricula(raw: string | number | null | undefined): string {
  return String(raw ?? '').replace(/\D+/g, '');
}

export function diagnosticarPendenciasAtosRobo(params: {
  dossie: QualificacaoDossieDTO;
  contraditorioWebri?: QualificacaoContraditorioWebriDTO | null;
  temMinutaFiorix?: boolean;
}): DiagnosticoPendenciasAtosRoboDTO {
  const { dossie, contraditorioWebri } = params;
  const webriOk = Boolean(contraditorioWebri?.webriOk);
  const faseWebri = contraditorioWebri?.protocoloAtual?.faseOperacionalWebri ?? null;
  const protocoloEncerradoOuDevolvido = Boolean(
    faseWebri && FASES_WEBRI_ENCERRADAS_OU_DEVOLVIDAS.has(faseWebri),
  );

  const descartesOcr = extrairDescartesOcr([
    ...(dossie.avisosDegradacao ?? []),
    ...(contraditorioWebri?.avisosDegradacao ?? []),
  ]);
  const descartesMap = new Map<string, string>();
  for (const d of descartesOcr) {
    descartesMap.set(normalizarNumMatricula(d.ocrDescartado), d.webriCorreta);
  }

  const matriculasWebri = contraditorioWebri?.matriculas ?? [];
  const matriculasConsultadas = (contraditorioWebri?.matriculasConsultadas ?? [])
    .map((n) => String(n))
    .filter(Boolean);
  const listaMatsResolvidas =
    matriculasWebri.length > 0
      ? matriculasWebri.map((m) => String(m.matricula))
      : matriculasConsultadas;

  const temMinutaExistente =
    Boolean(params.temMinutaFiorix) ||
    (contraditorioWebri?.protocoloAtual?.minutasEmDigitacao?.length ?? 0) > 0 ||
    (contraditorioWebri?.protocoloAtual?.qtdAtosTotal ?? 0) > 0 ||
    (dossie.atos?.length ?? 0) > 0;

  const itens: ItemDiagnosticoAtosRoboDTO[] = [];
  const pendenciaIdsTratados: number[] = [];

  for (const pend of dossie.pendencias ?? []) {
    const st = String(pend.status || '').toUpperCase();
    if (st === 'RESOLVIDA' || st === 'CONCLUIDA' || st === 'FECHADA') continue;

    const tipoNorm = String(pend.tipo || '').trim().toUpperCase();
    const desc = String(pend.descricao || pend.arquivoOrigem || '').trim();

    const ehAtosPendente = tipoNorm === 'ATOS_PENDENTE';
    const ehMatNaoResolvida =
      tipoNorm === 'CONFERIR_CONTRADITORIO' && REGEX_MATRICULA_NAO_RESOLVIDA.test(desc);
    const ehContraditorioJaFinalizado =
      tipoNorm === 'CONFERIR_CONTRADITORIO' &&
      REGEX_CONTRADITORIO_JA_FINALIZADO_HUMANO.test(desc);

    if (!ehAtosPendente && !ehMatNaoResolvida && !ehContraditorioJaFinalizado) continue;

    pendenciaIdsTratados.push(pend.id);

    if (ehContraditorioJaFinalizado) {
      if (webriOk && REGEX_TODAS_PESSOAS_MATRICULAS_NO_TITULO.test(desc)) {
        itens.push({
          id: `diag-atos-${pend.id}`,
          pendenciaId: pend.id,
          tipoOriginal: tipoNorm,
          categoria: 'CONTRADITORIO_FINALIZADO_WEBRI',
          statusVisual: 'SUPRIDO_PELO_FIORIX',
          suprido: true,
          badgeLabel: 'Contraditório finalizado no WebRI',
          tituloCurto:
            'Contraditório já finalizado por escrevente no WebRI (pessoas e matrículas conferem)',
          explicacaoClara:
            'Aviso histórico do robô SiplanIA já superado: a tarefa de contraditório foi finalizada manualmente no WebRI, todas as pessoas e matrículas do resumo já constam no título e o FIORIX validou o contraditório ao vivo no SRVSQL\\WEBRI.',
          acaoSugerida: 'ABRIR_CONTRADITORIO',
          acaoLabel: 'Ver Contraditório ao vivo',
          mensagemBruta: desc,
        });
      } else {
        itens.push({
          id: `diag-atos-${pend.id}`,
          pendenciaId: pend.id,
          tipoOriginal: tipoNorm,
          categoria: 'CONTRADITORIO_FINALIZADO_WEBRI',
          statusVisual: 'ATENCAO_CONFERENCIA',
          suprido: false,
          badgeLabel: 'Conferir Contraditório',
          tituloCurto: 'Conferir pessoas e matrículas no contraditório do WebRI',
          explicacaoClara: desc,
          acaoSugerida: 'ABRIR_CONTRADITORIO',
          acaoLabel: 'Ver Contraditório ao vivo',
          mensagemBruta: desc,
        });
      }
      continue;
    }

    if (ehMatNaoResolvida) {
      if (webriOk && listaMatsResolvidas.length > 0) {
        const matsTxt = listaMatsResolvidas.map((m) => `Mat. ${m}`).join(', ');
        const descarteTxt =
          descartesOcr.length > 0
            ? ` O número lido pelo OCR (${descartesOcr.map((d) => `${d.ocrDescartado} → ${d.webriCorreta}`).join(', ')}) foi descartado automaticamente em favor do WebRI.`
            : '';
        itens.push({
          id: `diag-atos-${pend.id}`,
          pendenciaId: pend.id,
          tipoOriginal: tipoNorm,
          categoria: 'MATRICULA_NAO_RESOLVIDA',
          statusVisual: 'SUPRIDO_PELO_FIORIX',
          suprido: true,
          badgeLabel: 'Resolvida pelo WebRI ao vivo',
          tituloCurto: `Matrícula confirmada ao vivo no WebRI (${matsTxt})`,
          explicacaoClara: `Aviso histórico do robô SiplanIA já superado: a consulta em tempo real ao SRVSQL\\WEBRI identificou oficialmente ${matsTxt}.${descarteTxt}`,
          acaoSugerida: 'ABRIR_CONTRADITORIO',
          acaoLabel: 'Ver Contraditório ao vivo',
          mensagemBruta: desc,
        });
      } else {
        itens.push({
          id: `diag-atos-${pend.id}`,
          pendenciaId: pend.id,
          tipoOriginal: tipoNorm,
          categoria: 'MATRICULA_NAO_RESOLVIDA',
          statusVisual: 'ATENCAO_CONFERENCIA',
          suprido: false,
          badgeLabel: 'Conferir Matrícula',
          tituloCurto: 'Matrícula ainda não confirmada no robô nem no WebRI',
          explicacaoClara:
            'Revalide a consulta ao vivo no WebRI ou confira manualmente a matrícula no PDF original antes de prosseguir.',
          acaoSugerida: 'REVALIDAR_WEBRI',
          acaoLabel: 'Revalidar WebRI agora',
          mensagemBruta: desc,
        });
      }
      continue;
    }

    // 1) WebRI indisponível para conferir sequência da matrícula
    if (REGEX_WEBRI_SEQUENCIA.test(desc)) {
      const matLog = extrairMatriculaTexto(desc);
      const matLogNorm = normalizarNumMatricula(matLog);
      const matCorrigida = matLogNorm ? descartesMap.get(matLogNorm) ?? null : null;
      const matAlvo = matCorrigida ?? matLog;
      const infoWebri = matAlvo
        ? matriculasWebri.find(
            (m) => normalizarNumMatricula(m.matricula) === normalizarNumMatricula(matAlvo),
          )
        : matriculasWebri[0];
      const temNaLista = Boolean(
        infoWebri ||
          (matAlvo &&
            listaMatsResolvidas.some(
              (n) => normalizarNumMatricula(n) === normalizarNumMatricula(matAlvo),
            )),
      );

      if (webriOk && temNaLista) {
        const matFinal = infoWebri ? String(infoWebri.matricula) : matAlvo || listaMatsResolvidas[0];
        const detalheSeq =
          infoWebri && typeof infoWebri.ultimoSeqAtoWebri === 'number'
            ? ` Último ato confirmado no WebRI: seq. ${infoWebri.ultimoSeqAtoWebri}.`
            : '';
        const detalheOcr = matCorrigida
          ? ` A leitura antiga de OCR (${matLog}) foi descartada automaticamente em favor da matrícula oficial ${matCorrigida}.`
          : '';
        itens.push({
          id: `diag-atos-${pend.id}`,
          pendenciaId: pend.id,
          tipoOriginal: tipoNorm,
          categoria: 'WEBRI_SEQUENCIA',
          statusVisual: 'SUPRIDO_PELO_FIORIX',
          suprido: true,
          badgeLabel: 'Suprido pelo WebRI ao vivo',
          tituloCurto: matCorrigida
            ? `Sequência confirmada na Mat. ${matFinal} (OCR ${matLog} descartado)`
            : `Sequência da Mat. ${matFinal} confirmada ao vivo no WebRI`,
          explicacaoClara: `Aviso histórico externo do robô SiplanIA (não é erro do FIORIX): a consulta direta ao SRVSQL\\WEBRI já está disponível e confirmou a Mat. ${matFinal}.${detalheOcr}${detalheSeq}`,
          acaoSugerida: 'ABRIR_CONTRADITORIO',
          acaoLabel: 'Ver Contraditório ao vivo',
          mensagemBruta: desc,
        });
      } else {
        itens.push({
          id: `diag-atos-${pend.id}`,
          pendenciaId: pend.id,
          tipoOriginal: tipoNorm,
          categoria: 'WEBRI_SEQUENCIA',
          statusVisual: 'ATENCAO_CONFERENCIA',
          suprido: false,
          badgeLabel: 'Revalidar WebRI',
          tituloCurto: matLog
            ? `Conferir sequência da Mat. ${matLog} no WebRI ao vivo`
            : 'Conferir sequência da matrícula no WebRI ao vivo',
          explicacaoClara:
            'A consulta ao vivo ao SRVSQL\\WEBRI ainda não confirmou a sequência desta matrícula. Revalide agora para evitar divergência de numeração de atos.',
          acaoSugerida: 'REVALIDAR_WEBRI',
          acaoLabel: 'Revalidar WebRI agora',
          mensagemBruta: desc,
        });
      }
      continue;
    }

    // 2) Percentual dividido igualmente sem base no título — SEMPRE exige conferência real!
    if (REGEX_PERCENTUAL_DIVIDIDO.test(desc)) {
      itens.push({
        id: `diag-atos-${pend.id}`,
        pendenciaId: pend.id,
        tipoOriginal: tipoNorm,
        categoria: 'PERCENTUAL_DIVIDIDO',
        statusVisual: 'ATENCAO_CONFERENCIA',
        suprido: false,
        badgeLabel: 'Conferir Frações',
        tituloCurto: 'Conferir frações/percentuais das partes no título e na matrícula',
        explicacaoClara:
          'O robô SiplanIA dividiu percentuais igualmente sem base confirmada no título nem na matrícula. Confira obrigatoriamente as frações reais antes de aprovar o ato.',
        acaoSugerida: 'ABRIR_ATOS',
        acaoLabel: 'Conferir em Atos/Aprovação',
        mensagemBruta: desc,
      });
      continue;
    }

    // 3) Falta de modelo de nota devolutiva no SiplanIA — suprido pela Biblioteca 7º RI do FIORIX
    if (REGEX_MODELO_NOTA_AUSENTE.test(desc)) {
      itens.push({
        id: `diag-atos-${pend.id}`,
        pendenciaId: pend.id,
        tipoOriginal: tipoNorm,
        categoria: 'MODELO_NOTA_AUSENTE',
        statusVisual: 'SUPRIDO_PELO_FIORIX',
        suprido: true,
        badgeLabel: 'Suprido pela Biblioteca 7º RI',
        tituloCurto: 'Geração de Nota Devolutiva coberta pela Biblioteca do 7º RI',
        explicacaoClara:
          'Aviso técnico do robô externo SiplanIA (sem modelo cadastrado lá). No FIORIX, você pode gerar e editar a Nota Devolutiva diretamente com a Biblioteca de Modelos do 7º RI.',
        acaoSugerida: 'ABRIR_NOTA',
        acaoLabel: 'Abrir Nota Devolutiva',
        mensagemBruta: desc,
      });
      continue;
    }

    // 4) Geração automática de atos / averbação não concluída no robô SiplanIA
    if (REGEX_GERACAO_ATO_MODELO.test(desc)) {
      const modeloNome = extrairModeloEntreAspas(desc);
      const refModelo = modeloNome ? `“${modeloNome}”` : 'solicitado';

      if (protocoloEncerradoOuDevolvido || temMinutaExistente) {
        const motivo = protocoloEncerradoOuDevolvido
          ? `A prenotação já consta como ${rotuloFaseWebri(faseWebri)} no WebRI ao vivo.`
          : 'Já existe minuta/ato disponível para revisão na aba Atos/Aprovação.';
        itens.push({
          id: `diag-atos-${pend.id}`,
          pendenciaId: pend.id,
          tipoOriginal: tipoNorm,
          categoria: 'GERACAO_ATO_MODELO',
          statusVisual: 'SUPRIDO_PELO_FIORIX',
          suprido: true,
          badgeLabel: protocoloEncerradoOuDevolvido
            ? 'Protocolo já tramitado no WebRI'
            : 'Suprido · Minuta disponível',
          tituloCurto: `Ato ${refModelo} não gerado pelo robô antigo (aviso histórico)`,
          explicacaoClara: `Aviso técnico do robô externo SiplanIA (não entra na Nota Devolutiva). ${motivo} Caso precise redigir ou conferir o ato, utilize o Redator 7º RI do FIORIX com a matrícula oficial do WebRI.`,
          acaoSugerida: 'ABRIR_ATOS',
          acaoLabel: 'Ir para Atos/Aprovação',
          mensagemBruta: desc,
        });
      } else {
        itens.push({
          id: `diag-atos-${pend.id}`,
          pendenciaId: pend.id,
          tipoOriginal: tipoNorm,
          categoria: 'GERACAO_ATO_MODELO',
          statusVisual: 'ACAO_ASSISTIDA_FIORIX',
          suprido: false,
          badgeLabel: 'Redator 7º RI disponível',
          tituloCurto: `Gerar minuta de ${refModelo} no Redator 7º RI`,
          explicacaoClara: `O robô externo do SiplanIA não concluiu a geração automática do modelo ${refModelo}. Gere a minuta diretamente na aba Atos/Aprovação usando o Redator de Atos 7º RI (200 prompts) com a matrícula e sequência reais do WebRI.`,
          acaoSugerida: 'ABRIR_ATOS',
          acaoLabel: 'Gerar Minuta em Atos/Aprovação',
          mensagemBruta: desc,
        });
      }
      continue;
    }

    // 4b) Limite de registros automáticos do robô SiplanIA (ex.: acima de 2 registros)
    if (REGEX_LIMITE_REGISTROS_ROBO.test(desc)) {
      if (protocoloEncerradoOuDevolvido || temMinutaExistente) {
        const qtdMinutasWebri =
          contraditorioWebri?.protocoloAtual?.minutasEmDigitacao?.length ?? 0;
        itens.push({
          id: `diag-atos-${pend.id}`,
          pendenciaId: pend.id,
          tipoOriginal: tipoNorm,
          categoria: 'LIMITE_REGISTROS_ROBO',
          statusVisual: 'SUPRIDO_PELO_FIORIX',
          suprido: true,
          badgeLabel: protocoloEncerradoOuDevolvido
            ? 'Protocolo já tramitado no WebRI'
            : 'Suprido · Minutas disponíveis',
          tituloCurto:
            qtdMinutasWebri > 0
              ? `Limite de 2 registros do robô antigo já suprido (${qtdMinutasWebri} minuta(s) no WebRI)`
              : 'Limite de 2 registros do robô antigo já suprido (minuta disponível)',
          explicacaoClara:
            'Aviso técnico do robô externo SiplanIA (não entra na Nota Devolutiva): o protocolo já possui minuta(s)/ato(s) disponíveis no WebRI/FIORIX.',
          acaoSugerida: 'ABRIR_ATOS',
          acaoLabel: 'Ir para Atos/Aprovação',
          mensagemBruta: desc,
        });
      } else {
        itens.push({
          id: `diag-atos-${pend.id}`,
          pendenciaId: pend.id,
          tipoOriginal: tipoNorm,
          categoria: 'LIMITE_REGISTROS_ROBO',
          statusVisual: 'ACAO_ASSISTIDA_FIORIX',
          suprido: false,
          badgeLabel: 'Redator 7º RI disponível',
          tituloCurto: 'Gerar múltiplos atos no Redator 7º RI (sem limite de 2 registros)',
          explicacaoClara:
            'O robô externo do SiplanIA possui limite de 2 registros automáticos. Gere todos os atos previstos na aba Atos/Aprovação usando o Redator Multi-Ato 7º RI com a sequência real do WebRI.',
          acaoSugerida: 'ABRIR_ATOS',
          acaoLabel: 'Gerar Minutas em Atos/Aprovação',
          mensagemBruta: desc,
        });
      }
      continue;
    }

    // 5) Qualquer outro ATOS_PENDENTE desconhecido: postura 100% conservadora
    itens.push({
      id: `diag-atos-${pend.id}`,
      pendenciaId: pend.id,
      tipoOriginal: tipoNorm,
      categoria: 'OUTRO_ATOS_PENDENTE',
      statusVisual: 'ATENCAO_CONFERENCIA',
      suprido: false,
      badgeLabel: 'Log externo SiplanIA',
      tituloCurto: 'Pendência de geração automática de ato no SiplanIA',
      explicacaoClara: desc || 'Confira os atos gerados na aba Atos/Aprovação antes de concluir.',
      acaoSugerida: 'ABRIR_ATOS',
      acaoLabel: 'Conferir em Atos/Aprovação',
      mensagemBruta: desc,
    });
  }

  let totalSupridos = 0;
  let totalAcaoAssistida = 0;
  let totalAtencao = 0;
  for (const item of itens) {
    if (item.statusVisual === 'SUPRIDO_PELO_FIORIX') totalSupridos += 1;
    else if (item.statusVisual === 'ACAO_ASSISTIDA_FIORIX') totalAcaoAssistida += 1;
    else totalAtencao += 1;
  }

  return {
    itens,
    pendenciaIdsTratados,
    totalSupridos,
    totalAcaoAssistida,
    totalAtencao,
    descartesOcr,
  };
}
