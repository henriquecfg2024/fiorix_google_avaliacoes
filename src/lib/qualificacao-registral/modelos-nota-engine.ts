/**
 * Motor puro da Biblioteca Inteligente de Modelos de Nota Devolutiva (browser + server safe).
 * Sem imports exclusivos de Node (`prisma`, `node:crypto`, etc.).
 */
import type {
  QualificacaoContraditorioWebriDTO,
  QualificacaoDossieDTO,
} from './connector-bridge';
import type { ExigenciaNotaDTO, FatorExigenciaNota } from './dossie-workspace';

export type StatusCuradoriaModelo = 'VIGENTE' | 'REVISAO_PENDENTE' | 'ARQUIVADO';

export type VigenciaEfetivaModelo =
  | 'VIGENTE'
  | 'REVISAO_NORMATIVA'
  | 'REVISAO_PENDENTE'
  | 'ARQUIVADO';

export interface NormaRadarResumoModelo {
  id: string;
  identificacao: string;
  titulo: string;
  status: string;
  hashConteudo: string;
  fonteUrl: string;
}

export interface ModeloNotaDevolutivaDTO {
  id: string;
  codigo: string;
  fator: FatorExigenciaNota;
  titulo: string;
  descricao: string;
  baseLegal: string;
  conferirVigencia: boolean;
  normaRadarId: string | null;
  normaHashValidado: string | null;
  normaRadar: NormaRadarResumoModelo | null;
  statusCuradoria: StatusCuradoriaModelo;
  vigenciaEfetiva: VigenciaEfetivaModelo;
  motivoRevisaoNormativa: string | null;
  curadoPorNome: string | null;
  curadoEm: string | null;
  vezesUsada: number;
  ativo: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ModeloNotaSeedItem {
  codigo: string;
  fator: FatorExigenciaNota;
  titulo: string;
  descricao: string;
  baseLegal: string;
  conferirVigencia: boolean;
}

export const MODELOS_NOTA_SEED_7RI: readonly ModeloNotaSeedItem[] = [
  {
    codigo: 'DISP-001',
    fator: 'DISPONIBILIDADE',
    titulo: 'Protocolo anterior em aberto sobre a mesma matrícula (prioridade registral)',
    descricao:
      'Consta prenotação anterior em tramitação incidente sobre o mesmo imóvel, devendo o presente título aguardar a solução da prioridade legal antes da prática do ato solicitado.',
    baseLegal: 'LRP (Lei nº 6.015/1973), arts. 186 e 191',
    conferirVigencia: true,
  },
  {
    codigo: 'DISP-002',
    fator: 'DISPONIBILIDADE',
    titulo: 'Ordem de indisponibilidade, penhora ou bloqueio patrimonial ativo',
    descricao:
      'Verificou-se restrição patrimonial ativa (indisponibilidade/bloqueio/ônus impeditivo) vinculada ao imóvel ou ao titular de direito real. Apresentar ordem judicial de levantamento/cancelamento ou comprovação de baixa definitiva.',
    baseLegal: 'Prov. CNJ 149/2023 (CNN) e Prov. CNJ 224/2026',
    conferirVigencia: true,
  },
  {
    codigo: 'CONT-001',
    fator: 'CONTINUIDADE',
    titulo: 'Divergência ou ausência de averbação prévia de estado civil / alteração subjetiva',
    descricao:
      'O estado civil, nome ou qualificação da parte constante do título não coincide com o último assento da matrícula. Apresentar certidão atualizada do Registro Civil competente (ou alteração contratual registrada) para averbação prévia.',
    baseLegal: 'LRP (Lei nº 6.015/1973), arts. 195 e 237; NSCGJ-SP Cap. XX',
    conferirVigencia: true,
  },
  {
    codigo: 'CONT-002',
    fator: 'CONTINUIDADE',
    titulo: 'Transmitente não coincide com o titular de domínio inscrito na matrícula',
    descricao:
      'Para preservação da cadeia dominial contínua, faz-se necessário o registro prévio do título aquisitivo anterior em favor do atual transmitente ou a retificação do título apresentado.',
    baseLegal: 'LRP (Lei nº 6.015/1973), arts. 195 e 237',
    conferirVigencia: true,
  },
  {
    codigo: 'ESP-001',
    fator: 'ESPECIALIDADE',
    titulo: 'Divergência de descrição, área ou contribuinte municipal (SQL) do imóvel',
    descricao:
      'Os dados objetivos do imóvel informados no título (endereço, número predial, área, confrontações ou código de contribuinte IPTU/SQL) divergem da matrícula. Apresentar certidão municipal atualizada ou requerimento de averbação/retificação.',
    baseLegal: 'LRP (Lei nº 6.015/1973), arts. 176 e 225',
    conferirVigencia: true,
  },
  {
    codigo: 'ESP-002',
    fator: 'ESPECIALIDADE',
    titulo: 'Falta de identificação completa das partes (CPF/CNPJ, nacionalidade, profissão, domicílio)',
    descricao:
      'Apresentar aditamento, rerratificação ou certidões hábeis que completem a qualificação subjetiva exigida em lei para todas as partes e respectivos cônjuges, com indicação de CPF/CNPJ regular.',
    baseLegal: 'LRP (Lei nº 6.015/1973), art. 176, § 1º, III; NSCGJ-SP Cap. XX',
    conferirVigencia: true,
  },
  {
    codigo: 'QUAL-001',
    fator: 'QUALIFICACAO_REPRESENTACAO',
    titulo: 'Ausência ou insuficiência de poderes na procuração / representação societária',
    descricao:
      'Apresentar certidão atualizada do instrumento de mandato com poderes expressos e específicos para o ato pretendido, ou atos constitutivos/ata de eleição arquivados na Junta Comercial/RCPJ com certidão simplificada recente.',
    baseLegal: 'CC (Lei nº 10.406/2002), arts. 653 e 661; NSCGJ-SP Cap. XX',
    conferirVigencia: true,
  },
  {
    codigo: 'QUAL-002',
    fator: 'QUALIFICACAO_REPRESENTACAO',
    titulo: 'Ausência de outorga conjugal (vênia) ou comprovação do regime de bens',
    descricao:
      'Conforme o regime de bens adotado no casamento/união estável, é indispensável a anuência expressa do cônjuge ou a apresentação de pacto antenupcial registrado/escritura de união estável.',
    baseLegal: 'CC (Lei nº 10.406/2002), art. 1.647, I',
    conferirVigencia: true,
  },
  {
    codigo: 'FISC-001',
    fator: 'FISCAL_TRIBUTARIO',
    titulo: 'Ausência de guia de recolhimento e comprovante de quitação de ITBI-SP / ITCMD',
    descricao:
      'Apresentar a guia oficial do imposto de transmissão (ITBI do Município de São Paulo ou ITCMD estadual) devidamente quitada, ou o ato administrativo formal de reconhecimento de isenção, imunidade ou não incidência.',
    baseLegal: 'LRP (Lei nº 6.015/1973), art. 289; legislação tributária aplicável',
    conferirVigencia: true,
  },
  {
    codigo: 'FISC-002',
    fator: 'FISCAL_TRIBUTARIO',
    titulo: 'Complementação de depósito prévio / emolumentos estaduais',
    descricao:
      'Consta diferença de emolumentos e encargos legais incidentes sobre o valor venal de referência/base de cálculo legal aplicável ao ato. Solicita-se a complementação do depósito prévio na serventia.',
    baseLegal: 'Lei Estadual SP nº 11.331/2002 (tabela vigente)',
    conferirVigencia: true,
  },
  {
    codigo: 'FORM-001',
    fator: 'FORMALIDADE',
    titulo: 'Título ilegível, incompleto ou ausente de assinatura eletrônica/reconhecimento válido',
    descricao:
      'Reapresentar o título completo e legível na forma legal exigida (via original com firmas reconhecidas quando instrumento particular, ou arquivo digital assinado com certificado ICP-Brasil/padrão admitido em lei).',
    baseLegal: 'LRP (Lei nº 6.015/1973), arts. 194 e 221; NSCGJ-SP Cap. XX',
    conferirVigencia: true,
  },
  {
    codigo: 'FORM-002',
    fator: 'FORMALIDADE',
    titulo: 'Ausência de requerimento formal ou indicação de atos pretendidos',
    descricao:
      'Apresentar requerimento escrito, devidamente assinado pela parte interessada ou representante habilitado, especificando de forma clara o(s) ato(s) registral(is) requerido(s) e o número da matrícula correspondente.',
    baseLegal: 'LRP (Lei nº 6.015/1973), art. 13 (princípio da instância/rogação)',
    conferirVigencia: true,
  },
] as const;

const STATUS_NORMA_INVALIDA = new Set(['REVOGADA', 'ALTERADA', 'SUSPENSA', 'OBSOLETA']);

export function avaliarVigenciaEfetivaModelo(params: {
  ativo: boolean;
  statusCuradoria: string;
  normaHashValidado: string | null;
  normaRadar: NormaRadarResumoModelo | null;
}): {
  vigenciaEfetiva: VigenciaEfetivaModelo;
  motivoRevisaoNormativa: string | null;
} {
  const statusUpper = String(params.statusCuradoria || '').toUpperCase();
  if (!params.ativo || statusUpper === 'ARQUIVADO') {
    return { vigenciaEfetiva: 'ARQUIVADO', motivoRevisaoNormativa: null };
  }

  if (params.normaRadar) {
    const normaStatus = String(params.normaRadar.status || '').toUpperCase();
    if (STATUS_NORMA_INVALIDA.has(normaStatus)) {
      return {
        vigenciaEfetiva: 'REVISAO_NORMATIVA',
        motivoRevisaoNormativa: `Norma vinculada (${params.normaRadar.identificacao}) consta como ${normaStatus} no Radar Normativo.`,
      };
    }
    if (
      params.normaHashValidado &&
      params.normaRadar.hashConteudo &&
      params.normaHashValidado !== params.normaRadar.hashConteudo
    ) {
      return {
        vigenciaEfetiva: 'REVISAO_NORMATIVA',
        motivoRevisaoNormativa: `O conteúdo oficial de ${params.normaRadar.identificacao} mudou no Radar Normativo após a última validação desta cláusula.`,
      };
    }
  }

  if (statusUpper === 'REVISAO_PENDENTE') {
    return {
      vigenciaEfetiva: 'REVISAO_PENDENTE',
      motivoRevisaoNormativa: null,
    };
  }

  return { vigenciaEfetiva: 'VIGENTE', motivoRevisaoNormativa: null };
}

export function converterModeloParaExigencia(
  modelo: ModeloNotaDevolutivaDTO,
  idSuffix?: string,
): ExigenciaNotaDTO {
  const exigeConferencia =
    modelo.conferirVigencia || modelo.vigenciaEfetiva !== 'VIGENTE';
  return {
    id: `mod-${modelo.codigo}-${idSuffix ?? `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`}`,
    fator: modelo.fator,
    titulo: modelo.titulo,
    descricao: modelo.descricao,
    baseLegal: modelo.baseLegal,
    conferirVigencia: exigeConferencia,
  };
}

function normalizeForMatch(raw: string): string {
  return String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

export function inferirFatorExigencia(texto: string): FatorExigenciaNota {
  const norm = normalizeForMatch(texto);
  if (/(itbi|itcmd|tribut|imposto|emolument|custas|vvr|isenc|imunid|reforma)/.test(norm)) {
    return 'FISCAL_TRIBUTARIO';
  }
  if (/(indisponib|penhora|bloqueio|gravame|hipoteca|onus|contradit|protocolo anterior|preceden|cnib|constrijud)/.test(norm)) {
    return 'DISPONIBILIDADE';
  }
  if (/(cadeia|titular|propriet|continuidade|averbacao previa|obito|divorcio|inventario|herdeir)/.test(norm)) {
    return 'CONTINUIDADE';
  }
  if (/(imovel|area|contribuinte|\bsql\b|confronta|especialidade|descricao do imovel|endereco|iptu|fracao)/.test(norm)) {
    return 'ESPECIALIDADE';
  }
  if (/(procurac|poderes|representa|conjuge|venia|outorga|regime de bens|estado civil|\bcpf\b|\bcnpj\b|qualificacao|pacto)/.test(norm)) {
    return 'QUALIFICACAO_REPRESENTACAO';
  }
  return 'FORMALIDADE';
}

function dedupeSignature(fator: FatorExigenciaNota, titulo: string): string {
  return `${fator}::${normalizeForMatch(titulo).replace(/[^a-z0-9]+/g, ' ').trim().slice(0, 90)}`;
}

const CODIGOS_WEBRI_IGNORADOS_NOTA = new Set([
  'SEM_MATRICULA_LV2',
  'PROTOCOLO_NAO_ENCONTRADO',
]);

export interface ImportacaoAlertasResultado {
  novasExigencias: ExigenciaNotaDTO[];
  totalIgnoradasDuplicadas: number;
  porOrigem: {
    webri: number;
    exameIa: number;
    pendencias: number;
  };
}

/**
 * Converte alertas críticos/atenção do Contraditório ao Vivo (WebRI),
 * perguntas reprovadas/atenção do Exame IA (SiplanIA) e pendências abertas
 * em exigências estruturadas da Nota Devolutiva (sem duplicatas).
 */
export function importarAlertasParaExigencias(params: {
  dossie: QualificacaoDossieDTO;
  contraditorioWebri: QualificacaoContraditorioWebriDTO | null;
  existentes: ExigenciaNotaDTO[];
}): ImportacaoAlertasResultado {
  const seen = new Set<string>(
    params.existentes.map((e) => dedupeSignature(e.fator, e.titulo)),
  );
  const novasExigencias: ExigenciaNotaDTO[] = [];
  let totalIgnoradasDuplicadas = 0;
  const porOrigem = { webri: 0, exameIa: 0, pendencias: 0 };

  const pushIfUnique = (
    ex: ExigenciaNotaDTO,
    origem: keyof typeof porOrigem,
  ) => {
    const sig = dedupeSignature(ex.fator, ex.titulo);
    if (seen.has(sig)) {
      totalIgnoradasDuplicadas++;
      return;
    }
    seen.add(sig);
    novasExigencias.push(ex);
    porOrigem[origem]++;
  };

  // 1) Alertas ao vivo do SRVSQL\WEBRI
  if (params.contraditorioWebri) {
    for (let i = 0; i < params.contraditorioWebri.alertas.length; i++) {
      const al = params.contraditorioWebri.alertas[i];
      if (CODIGOS_WEBRI_IGNORADOS_NOTA.has(al.codigo)) continue;
      if (al.nivel !== 'CRITICO' && al.nivel !== 'ATENCAO') continue;
      const fator: FatorExigenciaNota =
        al.codigo === 'PROTOCOLO_EXPIRADO' || al.codigo === 'PROTOCOLO_CANCELADO'
          ? 'FORMALIDADE'
          : 'DISPONIBILIDADE';
      const refParts: string[] = [];
      if (al.matricula) refParts.push(`Mat. ${al.matricula}`);
      if (al.protocolo) refParts.push(`Prot. #${al.protocolo}`);

      pushIfUnique(
        {
          id: `imp-webri-${al.codigo}-${i}-${Date.now()}`,
          fator,
          titulo: al.titulo,
          descricao: al.detalhe,
          baseLegal:
            fator === 'DISPONIBILIDADE'
              ? 'LRP (Lei nº 6.015/1973), arts. 186 e 191'
              : 'LRP (Lei nº 6.015/1973), art. 205',
          conferirVigencia: true,
          referenciaPaginaOuAto: refParts.join(' · ') || undefined,
        },
        'webri',
      );
    }
  }

  // 2) Perguntas reprovadas / atenção do Exame IA (SiplanIA)
  if (params.dossie.exameMaisRecente?.perguntas) {
    for (const q of params.dossie.exameMaisRecente.perguntas) {
      const cor = normalizeForMatch(q.cor || '');
      const isAlert =
        cor.includes('vermelh') ||
        cor.includes('red') ||
        cor.includes('erro') ||
        cor.includes('incorret') ||
        cor.includes('imped') ||
        cor.includes('amarel') ||
        cor.includes('amber') ||
        cor.includes('atenc') ||
        cor.includes('warn');
      if (!isAlert) continue;

      const tituloBase = (q.perguntaTitulo || q.perguntaTexto || `Item ${q.ordem ?? q.id}`).trim();
      const descBase = (q.respostaIa || q.trechoDocumento || '').trim();
      const fator = inferirFatorExigencia(`${tituloBase} ${descBase}`);
      const refParts: string[] = [];
      if (q.documentoEncontrado) refParts.push(q.documentoEncontrado);
      if (q.paginaEncontrado) refParts.push(`pág. ${q.paginaEncontrado}`);

      pushIfUnique(
        {
          id: `imp-ia-${q.id}-${Date.now()}`,
          fator,
          titulo: tituloBase.slice(0, 180),
          descricao: descBase.slice(0, 800),
          baseLegal: '',
          conferirVigencia: true,
          referenciaPaginaOuAto: refParts.join(' · ') || undefined,
        },
        'exameIa',
      );
    }
  }

  // 3) Pendências abertas do SiplanIA
  for (const p of params.dossie.pendencias) {
    const st = normalizeForMatch(p.status || '');
    if (st.includes('resolvid') || st.includes('concluid') || st.includes('ignorad')) {
      continue;
    }
    const tituloBase = (p.tipo || p.descricao || `Pendência #${p.id}`).trim();
    const descBase = (p.descricao || '').trim();
    const fator = inferirFatorExigencia(`${tituloBase} ${descBase}`);

    pushIfUnique(
      {
        id: `imp-pend-${p.id}-${Date.now()}`,
        fator,
        titulo: tituloBase.slice(0, 180),
        descricao: descBase.slice(0, 800),
        baseLegal: '',
        conferirVigencia: true,
        referenciaPaginaOuAto: p.arquivoOrigem || undefined,
      },
      'pendencias',
    );
  }

  return { novasExigencias, totalIgnoradasDuplicadas, porOrigem };
}
