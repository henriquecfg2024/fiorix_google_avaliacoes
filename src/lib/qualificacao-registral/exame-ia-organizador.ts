export type NivelExameIa = 'VERMELHO' | 'AMARELO' | 'VERDE';

export const ORDEM_NIVEIS_EXAME_IA: readonly NivelExameIa[] = ['VERMELHO', 'AMARELO', 'VERDE'];

export const CATEGORIAS_EXAME_IA_ORDEM: readonly string[] = [
  'Ônus, Gravames & Disponibilidade',
  'Partes & Qualificação Subjetiva',
  'Imóvel & Especialidade Objetiva',
  'Matrícula & Cadeia Dominial',
  'Aspectos Fiscais & Emolumentos',
  'Título, Forma & Certidões',
  'Outros Pontos do Exame',
];

export interface ExameIaPerguntaEntrada {
  id: number;
  ordem?: number | null;
  perguntaTitulo?: string | null;
  perguntaTexto?: string | null;
  perguntaObrigatoria?: boolean;
  cor?: string | null;
  respostaIa?: string | null;
  documentoEncontrado?: string | null;
  paginaEncontrado?: number | null;
  trechoDocumento?: string | null;
  gerarAverbacao?: boolean;
}

export interface ExameIaItemOrganizado {
  id: number;
  ordem: number;
  nivel: NivelExameIa;
  corOriginal: string;
  categoria: string;
  titulo: string;
  resumoCurto: string;
  respostaCompleta: string;
  obrigatoria: boolean;
  gerarAverbacao: boolean;
  documentoEncontrado: string | null;
  paginaEncontrado: number | null;
  trechoDocumento: string | null;
}

export interface ExameIaGrupoCategoria {
  categoria: string;
  itens: ExameIaItemOrganizado[];
}

export interface ExameIaGrupoNivel {
  nivel: NivelExameIa;
  rotulo: string;
  subtitulo: string;
  total: number;
  categorias: ExameIaGrupoCategoria[];
}

export interface ExameIaOrganizado {
  contadores: {
    total: number;
    vermelhos: number;
    amarelos: number;
    verdes: number;
  };
  gruposPorNivel: ExameIaGrupoNivel[];
  destaquesPreliminares: ExameIaItemOrganizado[];
}

const META_NIVEL: Record<NivelExameIa, { rotulo: string; subtitulo: string }> = {
  VERMELHO: {
    rotulo: 'Vermelhos · Críticos / Impeditivos',
    subtitulo: 'Exigem revisão imediata e podem impedir o registro.',
  },
  AMARELO: {
    rotulo: 'Amarelos · Atenção / Conferência',
    subtitulo: 'Pontos que requerem verificação complementar pelo escrevente.',
  },
  VERDE: {
    rotulo: 'Verdes · Conformes / OK',
    subtitulo: 'Itens validados sem divergência identificada pela IA.',
  },
};

function normalizarTexto(valor?: string | null): string {
  return String(valor || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .trim();
}

export function classificarNivelExameIa(cor?: string | null): NivelExameIa {
  const norm = normalizarTexto(cor);
  if (!norm) return 'AMARELO';

  if (
    norm.includes('VERMELH') ||
    norm.includes('RED') ||
    norm.includes('REPROVAD') ||
    norm.includes('CRITIC') ||
    norm.includes('IMPEDITIV') ||
    norm.includes('ERRO') ||
    norm.includes('FALH') ||
    norm.includes('BLOQUEI') ||
    norm.includes('INCORRET') ||
    norm.includes('DIVERGENT')
  ) {
    return 'VERMELHO';
  }

  if (
    norm.includes('VERD') ||
    norm.includes('GREEN') ||
    norm.includes('APROVAD') ||
    norm.includes('CONFORM') ||
    norm.includes('REGULAR') ||
    norm.includes('CORRET') ||
    norm.includes('VALID') ||
    norm === 'OK' ||
    norm.includes('SEM_RESSALVA')
  ) {
    return 'VERDE';
  }

  return 'AMARELO';
}

function classificarPorPalavrasChave(norm: string): string | null {
  if (
    /\b(ONUS|GRAVAME|HIPOTECA|PENHORA|ALIENACAO FIDUCIARIA|INDISPONIBILIDADE|CNIB|CONSTRIJUD|DISPONIBILIDADE|BLOQUEIO|SEQUESTRO|ARRESTO)\b/.test(
      norm,
    )
  ) {
    return 'Ônus, Gravames & Disponibilidade';
  }

  if (
    /\b(ADQUIRENTE|OUTORGADO|OUTORGANTE|TRANSMITENTE|VENDEDOR|COMPRADOR|PARTE|PARTES|CPF|CNPJ|ESTADO CIVIL|CONJUGE|UNIAO ESTAVEL|QUALIFICACAO|PROCURACAO|REPRESENTACAO|OUTORGA|VENIA|SECAO D)\b/.test(
      norm,
    )
  ) {
    return 'Partes & Qualificação Subjetiva';
  }

  if (
    /\b(IMOVEL|ESPECIALIDADE OBJETIVA|LOGRADOURO|ENDERECO|AREA PRIVATIVA|AREA COMUM|AREA TOTAL|FRACAO IDEAL|CONFRONTAC|SQL|CADASTRO|UNITARIEDADE|SECAO E)\b/.test(
      norm,
    )
  ) {
    return 'Imóvel & Especialidade Objetiva';
  }

  if (
    /\b(MATRICULA|CADEIA DOMINIAL|CONTINUIDADE|TRIAGEM|PROPRIETARI|REGISTRO ANTERIOR|ORIGEM REGISTRARIA|ABERTURA|INDICADOR|SECAO A)\b/.test(
      norm,
    )
  ) {
    return 'Matrícula & Cadeia Dominial';
  }

  if (
    /\b(ITBI|ITCMD|VVR|VALOR VENAL|EMOLUMENTO|CUSTA|TRIBUT|FISCAL|GUIA|RECOLHIMENTO|ISENCAO|LAUDEMIO|FORO|SECAO F)\b/.test(
      norm,
    )
  ) {
    return 'Aspectos Fiscais & Emolumentos';
  }

  if (
    /\b(ESCRITURA|TITULO|CERTIDAO|CERTIDOES|ASSINATURA|FORMA|INTRINSEC|EXTRINSEC|NOTARIAL|INSTRUMENTO|SECAO B|SECAO C)\b/.test(
      norm,
    )
  ) {
    return 'Título, Forma & Certidões';
  }

  return null;
}

export function extrairCategoriaExameIa(titulo?: string | null, texto?: string | null): string {
  const tituloNorm = normalizarTexto(titulo);
  const categoriaTitulo = classificarPorPalavrasChave(tituloNorm);
  if (categoriaTitulo) return categoriaTitulo;

  const textoNorm = normalizarTexto(texto);
  const categoriaTexto = classificarPorPalavrasChave(textoNorm);
  if (categoriaTexto) return categoriaTexto;

  return 'Outros Pontos do Exame';
}

export function limparTituloExameIa(titulo?: string | null, fallback = 'Item do exame'): string {
  const raw = String(titulo || '').replace(/\s+/g, ' ').trim();
  if (!raw) return fallback;

  const semPrefixoSecao = raw.replace(/^.*?\b(SE[ÇC][ÃA]O\s+[A-Z0-9]+\b)/i, '$1').trim();
  return semPrefixoSecao || raw;
}

const REGEX_INDICIO_PENDENCIA =
  /(diverg|nao consta|falta|imped|onus|hipoteca|penhora|indisponibil|penden|reprov|erro|incorret|inconsist|ausenc|atenc)/i;

function truncarNoLimitePalavra(texto: string, maxLen: number): string {
  if (texto.length <= maxLen) return texto;
  const corte = texto.slice(0, maxLen).trimEnd();
  const ultimoEspaco = corte.lastIndexOf(' ');
  const base = ultimoEspaco > Math.floor(maxLen * 0.6) ? corte.slice(0, ultimoEspaco) : corte;
  return `${base.replace(/[,;:\s]+$/, '')}…`;
}

export function resumirTextoExameIa(texto?: string | null, maxLen = 190): string {
  const bruto = String(texto || '').replace(/\s+/g, ' ').trim();
  if (!bruto) return 'Sem detalhamento informado pela IA.';

  const segmentos = bruto
    .split('|')
    .map((s) => s.trim())
    .filter(Boolean);

  if (segmentos.length <= 1) {
    return truncarNoLimitePalavra(bruto, maxLen);
  }

  const uteis = segmentos.filter((seg) => !/^n[aã]o\s+se\s+aplica\b/i.test(seg));
  const candidatos = uteis.length > 0 ? uteis : segmentos;

  const prioritarios = candidatos.filter((seg) => {
    const norm = normalizarTexto(seg);
    return REGEX_INDICIO_PENDENCIA.test(norm);
  });

  const textoEscolhido = (prioritarios.length > 0 ? prioritarios : candidatos).join(' · ');
  return truncarNoLimitePalavra(textoEscolhido, maxLen);
}

export function organizarExameIa(
  perguntas: readonly ExameIaPerguntaEntrada[],
): ExameIaOrganizado {
  const itens: ExameIaItemOrganizado[] = perguntas.map((q) => {
    const ordem = q.ordem ?? q.id;
    const nivel = classificarNivelExameIa(q.cor);
    const tituloBase = q.perguntaTitulo || q.perguntaTexto || `Item ${ordem}`;
    const respostaCompleta = String(q.respostaIa || '').trim();
    return {
      id: q.id,
      ordem,
      nivel,
      corOriginal: String(q.cor || 'INFO').trim() || 'INFO',
      categoria: extrairCategoriaExameIa(tituloBase, respostaCompleta),
      titulo: limparTituloExameIa(tituloBase, `Item ${ordem}`),
      resumoCurto: resumirTextoExameIa(respostaCompleta),
      respostaCompleta,
      obrigatoria: Boolean(q.perguntaObrigatoria),
      gerarAverbacao: Boolean(q.gerarAverbacao),
      documentoEncontrado: q.documentoEncontrado ?? null,
      paginaEncontrado: q.paginaEncontrado ?? null,
      trechoDocumento: q.trechoDocumento ?? null,
    };
  });

  const contadores = {
    total: itens.length,
    vermelhos: itens.filter((i) => i.nivel === 'VERMELHO').length,
    amarelos: itens.filter((i) => i.nivel === 'AMARELO').length,
    verdes: itens.filter((i) => i.nivel === 'VERDE').length,
  };

  const gruposPorNivel: ExameIaGrupoNivel[] = ORDEM_NIVEIS_EXAME_IA.map((nivel) => {
    const itensDoNivel = itens
      .filter((i) => i.nivel === nivel)
      .sort((a, b) => a.ordem - b.ordem || a.id - b.id);

    const mapaCategorias = new Map<string, ExameIaItemOrganizado[]>();
    for (const item of itensDoNivel) {
      const lista = mapaCategorias.get(item.categoria) ?? [];
      lista.push(item);
      mapaCategorias.set(item.categoria, lista);
    }

    const categorias: ExameIaGrupoCategoria[] = CATEGORIAS_EXAME_IA_ORDEM.filter((cat) =>
      mapaCategorias.has(cat),
    ).map((categoria) => ({
      categoria,
      itens: mapaCategorias.get(categoria) ?? [],
    }));

    return {
      nivel,
      rotulo: META_NIVEL[nivel].rotulo,
      subtitulo: META_NIVEL[nivel].subtitulo,
      total: itensDoNivel.length,
      categorias,
    };
  });

  const destaquesPreliminares = [
    ...itens.filter((i) => i.nivel === 'VERMELHO').sort((a, b) => a.ordem - b.ordem || a.id - b.id),
    ...itens.filter((i) => i.nivel === 'AMARELO').sort((a, b) => a.ordem - b.ordem || a.id - b.id),
  ];

  return {
    contadores,
    gruposPorNivel,
    destaquesPreliminares,
  };
}

export function ordenarDivergenciasPreAnalise<T extends { severidade: string }>(
  divergencias: readonly T[],
): T[] {
  const peso = (severidade: string): number => {
    const norm = normalizarTexto(severidade);
    if (norm === 'CRITICO' || norm === 'VERMELHO' || norm === 'IMPEDITIVO') return 0;
    if (norm === 'ATENCAO' || norm === 'AMARELO' || norm === 'ALERTA') return 1;
    return 2;
  };

  return divergencias
    .map((item, idx) => ({ item, idx, p: peso(item.severidade) }))
    .sort((a, b) => a.p - b.p || a.idx - b.idx)
    .map((entry) => entry.item);
}
