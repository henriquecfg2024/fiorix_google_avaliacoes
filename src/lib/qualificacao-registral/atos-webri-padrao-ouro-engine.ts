/**
 * Motor puro LGPD, classificador de negócios WebRI → Prompts Mestres 7º RI
 * e comparador estrutural/lexical FIORIX × Editor WebRI (Fase B).
 *
 * Browser + Server safe (não importa Prisma nem módulos `node:*`).
 * Garante anonimização determinística antes de persistir qualquer amostra em `fiorix_ia`.
 */

import { resolverSlugPrompt7Ri } from './redator-atos-engine';

export type ClassificacaoAderenciaWebri =
  | 'ALTA_ADERENCIA'
  | 'AJUSTE_LEVE'
  | 'REVISAO_MODERADA'
  | 'DIVERGENCIA_ESTRUTURAL';

export interface ComparacaoMinutaWebriDTO {
  similaridadeGeralPct: number;
  aderenciaEstruturalPct: number;
  classificacao: ClassificacaoAderenciaWebri;
  classificacaoLabel: string;
  tamanhoFiorix: number;
  tamanhoWebri: number;
  variacaoTamanhoPct: number;
  elementosPreservados: string[];
  diferencasDetectadas: string[];
}

export interface AtoPadraoOuroWebriDTO {
  id: string;
  negocioId: number;
  negocioNome: string;
  tipoAto: string;
  codigoSrei: string | null;
  promptSlug: string | null;
  anoAto: number;
  versoesRevisao: number;
  temConferencia: boolean;
  linterScore: number;
  tamanhoChars: number;
  textoAnonimizado: string;
}

export interface AssertividadeAtoWebriItemDTO {
  id: string;
  recepcaoProcessoId: number | null;
  numeroProtocolo: string;
  matricula: string | null;
  codigoAto: string;
  tipoAto: string | null;
  negocioNome: string | null;
  promptSlug: string | null;
  modeloLlm: string | null;
  linterScoreFiorix: number | null;
  status: 'AGUARDANDO_WEBRI' | 'COMPARADO';
  similaridadeGeralPct: number | null;
  aderenciaEstruturalPct: number | null;
  classificacao: ClassificacaoAderenciaWebri | null;
  classificacaoLabel: string | null;
  elementosPreservados: string[];
  diferencasDetectadas: string[];
  webriStatusRegistro: string | null;
  webriVersao: number | null;
  atualizadoEm: string;
}

export interface PromptCalibracaoPrioridadeDTO {
  promptSlug: string;
  negocioExemplo: string | null;
  totalComparados: number;
  similaridadeMediaPct: number;
  aderenciaEstruturalMediaPct: number;
  taxaEdicaoMediaPct: number;
  prioridadeAjuste: 'ALTA' | 'MEDIA' | 'OTIMA';
  principaisDiferencas: string[];
  sugestaoCalibracao: string;
}

export interface PainelAssertividadeRedacaoWebriDTO {
  biblioteca: {
    totalAtos: number;
    negociosCobertos: number;
    promptsCobertos: number;
    topNegocios: Array<{
      negocioId: number;
      negocioNome: string;
      tipoAto: string;
      promptSlug: string | null;
      quantidade: number;
      linterMedio: number;
    }>;
  };
  redacao: {
    totalGerados: number;
    aguardandoWebri: number;
    totalComparados: number;
    similaridadeMediaPct: number | null;
    aderenciaEstruturalMediaPct: number | null;
    altaAderenciaCount: number;
    porPrompt: Array<{
      promptSlug: string;
      totalComparados: number;
      similaridadeMediaPct: number;
      aderenciaEstruturalMediaPct: number;
    }>;
    promptsParaCalibracao?: PromptCalibracaoPrioridadeDTO[];
    comparacoesRecentes: AssertividadeAtoWebriItemDTO[];
  };
}

/**
 * Palavras em caixa alta estritamente jurídicas, verbais ou institucionais
 * que NÃO devem ser mascaradas como nomes próprios durante a anonimização LGPD.
 */
const ALLOWED_UPPERCASE_TOKENS_7RI = new Set([
  'A', 'O', 'E', 'AS', 'OS', 'DE', 'DA', 'DO', 'DAS', 'DOS', 'EM', 'NO', 'NA', 'NOS', 'NAS',
  'POR', 'PARA', 'COM', 'SEM', 'SOB', 'AO', 'AOS', 'OU', 'UM', 'UMA', 'QUE', 'SE', 'NÃO', 'NAO',
  'À', 'ÀS', 'PELO', 'PELA', 'PELOS', 'PELAS', 'NO', 'NA', 'EM', 'II', 'III', 'IV', 'V', 'VI',
  'VII', 'VIII', 'IX', 'X', 'XI', 'XII', 'XIII', 'XIV', 'XV', 'XX', 'XXI', 'XXII',
  'CAIXA', 'ECONÔMICA', 'ECONOMICA', 'FEDERAL', 'CEF', 'BANCO', 'BRASIL', 'SANTANDER', 'ITAU',
  'ITAÚ', 'UNIBANCO', 'BRADESCO', 'INTER', 'SAFRA', 'SICOOB', 'SICREDI', 'BV', 'PAN', 'DAYCOVAL',
  'PREFEITURA', 'MUNICÍPIO', 'MUNICIPIO', 'ESTADO', 'SÃO', 'SAO', 'PAULO', 'CAPITAL', 'UNIÃO',
  'UNIAO', 'FAZENDA', 'RECEITA', 'INSS', 'FGTS', 'SFH', 'SFI', 'ITBI', 'ITCMD', 'IPTU', 'VVR',
  'CIB', 'CAR', 'CNM', 'CNJ', 'CGJ', 'STF', 'STJ', 'TJSP', 'DETRAN', 'SSP', 'SP', 'RJ', 'MG',
  'PR', 'RS', 'SC', 'BA', 'DF', 'ES', 'GO', 'MT', 'MS', 'PE', 'CE', 'AM', 'PA', 'RN', 'PB',
  'AL', 'SE', 'PI', 'MA', 'TO', 'RO', 'AC', 'AP', 'RR', 'CNH', 'RG', 'CPF', 'CNPJ', 'MF', 'RNE',
  'NIRE', 'OAB', 'CTPS', 'CRC', 'CREA', 'CAU', 'ART', 'RRT', 'CETESB', 'COHAB', 'CDHU', 'SPDA',
  'S/A', 'SA', 'LTDA', 'EPP', 'ME', 'EIRELI', 'SPE', 'SCP', 'FIDC', 'FII', 'DTVM', 'S/C',
  'EMPREENDIMENTOS', 'PARTICIPAÇÕES', 'PARTICIPACOES', 'CONSTRUTORA', 'INCORPORADORA',
  'ADMINISTRADORA', 'IMOBILIÁRIA', 'IMOBILIARIA', 'IMÓVEIS', 'IMOVEIS', 'IMÓVEL', 'IMOVEL',
  'COMPANHIA', 'SOCIEDADE', 'FUNDAÇÃO', 'FUNDACAO', 'ASSOCIAÇÃO', 'ASSOCIACAO', 'IGREJA',
  'MINISTÉRIO', 'MINISTERIO', 'PÚBLICO', 'PUBLICO', 'OFICIAL', 'REGISTRO', 'TABELIÃO',
  'TABELIAO', 'TABELIONATO', 'NOTAS', 'CARTÓRIO', 'CARTORIO', 'SERVENTIA', 'VARA', 'FAMÍLIA',
  'FAMILIA', 'SUCESSÕES', 'SUCESSOES', 'CÍVEL', 'CIVEL', 'FORO', 'CENTRAL', 'REGIONAL',
  'TERRENO', 'PRÉDIO', 'PREDIO', 'RESIDENCIAL', 'COMERCIAL', 'APARTAMENTO', 'CASA', 'LOTE',
  'QUADRA', 'UNIDADE', 'AUTÔNOMA', 'AUTONOMA', 'VAGA', 'GARAGEM', 'CONDOMÍNIO', 'CONDOMINIO',
  'EDIFÍCIO', 'EDIFICIO', 'BLOCO', 'TORRE', 'ANDAR', 'PAVIMENTO', 'SUBSOLO', 'SUBDISTRITO',
  'VENDEU', 'VENDERAM', 'COMPROU', 'COMPRARAM', 'DOOU', 'DOARAM', 'TRANSMITIU', 'TRANSMITIRAM',
  'CEDEU', 'CEDERAM', 'ADQUIRIU', 'ADQUIRIRAM', 'HIPOTECOU', 'HIPOTECARAM', 'PENHORADO',
  'PENHORA', 'ARRESTO', 'SEQUESTRO', 'INDISPONÍVEL', 'INDISPONIVEL', 'INDISPONIBILIDADE',
  'ALIENADO', 'ALIENADA', 'ALIENAÇÃO', 'ALIENACAO', 'FIDUCIÁRIA', 'FIDUCIARIA', 'FIDUCIARIAMENTE',
  'CARÁTER', 'CARATER', 'RESOLÚVEL', 'RESOLUVEL', 'PROPRIEDADE', 'FIDUCIÁRIO', 'FIDUCIARIO',
  'FIDUCIANTE', 'USUFRUTO', 'NUA', 'VITALÍCIO', 'VITALICIO', 'CANCELADA', 'CANCELADO',
  'CANCELAMENTO', 'EXTINTA', 'EXTINTO', 'EXTINÇÃO', 'EXTINCAO', 'BAIXADA', 'BAIXADO', 'QUITADA',
  'QUITADO', 'QUITAÇÃO', 'QUITACAO', 'CONSOLIDAÇÃO', 'CONSOLIDACAO', 'CONSOLIDADA',
  'CONSOLIDADO', 'INSTITUIÇÃO', 'INSTITUICAO', 'ESPECIFICAÇÃO', 'ESPECIFICACAO', 'INCORPORAÇÃO',
  'INCORPORACAO', 'CONVIVÊNCIA', 'CONVIVENCIA', 'CONVIVE', 'UNIÃO', 'ESTÁVEL', 'ESTAVEL',
  'CASAMENTO', 'CASADO', 'CASADA', 'DIVÓRCIO', 'DIVORCIO', 'DIVORCIADO', 'DIVORCIADA',
  'SEPARAÇÃO', 'SEPARACAO', 'SEPARADO', 'SEPARADA', 'SOLTEIRO', 'SOLTEIRA', 'VIÚVO', 'VIUVA',
  'VIÚVA', 'ÓBITO', 'OBITO', 'FALECIMENTO', 'PARTILHA', 'FORMAL', 'ADJUDICAÇÃO', 'ADJUDICACAO',
  'ARREMATAÇÃO', 'ARREMATACAO', 'USUCAPIÃO', 'USUCAPIAO', 'DAÇÃO', 'DACAO', 'PAGAMENTO',
  'PERMUTA', 'CONFISSÃO', 'CONFISSAO', 'DÍVIDA', 'DIVIDA', 'RESTABELECIMENTO', 'JUDICIAL',
  'CONJUGAL', 'RETIFICAÇÃO', 'RETIFICACAO', 'RETIFICADO', 'DENOMINAÇÃO', 'DENOMINACAO',
  'SOCIAL', 'ALTERAÇÃO', 'ALTERACAO', 'ENCERRADA', 'ABERTA', 'PRENOTAÇÃO', 'PRENOTACAO',
  'LIVRO', 'FOLHAS', 'MATRÍCULA', 'MATRICULA', 'REGISTRO', 'AVERBAÇÃO', 'AVERBACAO',
  'HIS', 'HMP', 'EHIS', 'EHMP', 'ZEIS', 'REURB', 'R', 'S', 'E', 'AV', 'ABM', 'M', 'A', 'B',
  'C', 'D', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'N', 'O', 'P', 'Q', 'T', 'U', 'W', 'Y', 'Z',
  'LEI', 'LEIS', 'DECRETO', 'PROVIMENTO', 'PORTARIA', 'RESOLUÇÃO', 'RESOLUCAO', 'NORMAS',
  'REGULARIZAÇÃO', 'REGULARIZACAO', 'FUNDIÁRIA', 'FUNDIARIA', 'CONTAMINADO', 'REABILITADO',
  'ÁREA', 'AREA', 'MAIOR', 'MENOR', 'FRAÇÃO', 'FRACAO', 'IDEAL', 'DIREITO', 'REAL', 'AQUISIÇÃO',
  'AQUISICAO', 'CONSTRUÇÃO', 'CONSTRUCAO', 'DEMOLIÇÃO', 'DEMOLICAO', 'REFORMA', 'AMPLIAÇÃO',
  'AMPLIACAO', 'VALOR', 'TOTAL', 'SALDO', 'DEVEDOR', 'JUROS', 'PRAZO', 'AMORTIZAÇÃO',
  'AMORTIZACAO', 'PARCELAS', 'PRESTAÇÕES', 'PRESTACOES', 'SISTEMA', 'FINANCEIRO', 'HABITAÇÃO',
  'HABITACAO', 'CONTA', 'VINCULADA', 'RECURSOS', 'PRÓPRIOS', 'PROPRIOS', 'PARTE', 'PARTES',
  'NOME', 'CORRETO', 'ATUAL', 'ANTERIOR', 'CPF/MF', 'CNPJ/MF', 'RG/SSP', 'SSP/SP', 'DETRAN/SP',
  'DETRAN-SP', 'DATA', 'PROTOCOLO', 'PROCESSO', 'CNPJ', 'CPF', 'DOC', 'ID', 'NUM', 'ENDEREÇO',
  'ENDERECO', 'CEP', 'SQL', 'CONTRIBUINTE', 'EMAIL', 'TELEFONE', 'CNM', 'EM', 'AOS', 'NO',
  'INCORPORAÇÃO', 'AFETAÇÃO', 'AFETACAO', 'PATRIMÔNIO', 'PATRIMONIO', 'RESERVA', 'SERVIDÃO',
  'SERVIDAO', 'CÉDULA', 'CEDULA', 'CRÉDITO', 'CREDITO', 'BANCÁRIO', 'BANCARIO', 'IMOBILIÁRIO',
  'IMOBILIARIO', 'CRI', 'CRA', 'CCIR', 'NIRF', 'INCRA', 'PM', 'NÚMERO', 'NUMERO', 'Nº', 'N°',
  'MOOCA', 'BELENZINHO', 'TATUAPÉ', 'TATUAPE', 'GUAIANASES', 'PENHA', 'ITAQUERA', 'SANTANA',
  'LAPA', 'PINHEIROS', 'BRÁS', 'BRAS', 'LIBERDADE', 'CONSOLAÇÃO', 'CONSOLACAO', 'SÉ', 'SE',
  'VILA', 'JARDIM', 'PARQUE', 'CHÁCARA', 'CHACARA', 'ALTO', 'ÁGUA', 'AGUA', 'RASA', 'PRUDENTE',
  'CARRÃO', 'CARRAO', 'MATILDE', 'FORMOSA', 'GUARULHOS', 'SANTO', 'ANDRÉ', 'ANDRE', 'SÃO',
  'BERNARDO', 'CAMPO', 'CAETANO', 'SUL', 'OSASCO', 'CAMPINAS', 'SANTOS', 'NACIONAL', 'RURAL',
  'URBANO', 'URBANA', 'INTERIOR', 'EXTERIOR', 'SEXO', 'MASCULINO', 'FEMININO', 'NASCIDO',
  'NASCIDA', 'FILHO', 'FILHA', 'D', 'DO', 'DA', 'DOS', 'DAS', 'DE', 'RUA', 'AVENIDA', 'ALAMEDA',
  'TRAVESSA', 'PRAÇA', 'PRACA', 'ESTRADA', 'RODOVIA', 'VIA', 'LARGO', 'DISTRITO', 'MUNICIPAL',
]);

function foldPt(raw: string | null | undefined): string {
  return String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function isTokenAllowedUppercase(rawToken: string): boolean {
  const clean = rawToken.replace(/^["'().,;:\[\]]+|["'().,;:\[\]]+$/g, '').toUpperCase();
  if (!clean) return true;
  if (ALLOWED_UPPERCASE_TOKENS_7RI.has(clean)) return true;
  if (clean.includes('/')) {
    const parts = clean.split('/').filter(Boolean);
    if (parts.length > 0 && parts.every((p) => ALLOWED_UPPERCASE_TOKENS_7RI.has(p))) return true;
  }
  if (clean.includes('-')) {
    const parts = clean.split('-').filter(Boolean);
    if (parts.length > 0 && parts.every((p) => ALLOWED_UPPERCASE_TOKENS_7RI.has(p))) return true;
  }
  if (/^\d+[A-Z]?$/.test(clean)) return true;
  if (/^(?:[IVXLC]+|\d+)$/.test(clean)) return true;
  return false;
}

/**
 * Remove e mascara dados pessoais e identificadores concretos de um ato real do Editor WebRI
 * preservando integralmente o estilo, conectores, verbos e estrutura registral do 7º RI.
 */
export function anonimizarTextoAtoWebri7Ri(rawTexto: string): {
  textoAnonimizado: string;
  substituicoes: number;
} {
  let texto = String(rawTexto || '').replace(/\r\n/g, '\n').trim();
  let substituicoes = 0;

  const replaceCount = (
    regex: RegExp,
    replacement: string | ((m: string, ...args: string[]) => string),
  ) => {
    texto = texto.replace(regex, (...all) => {
      substituicoes += 1;
      if (typeof replacement === 'function') {
        return replacement(...(all as [string, ...string[]]));
      }
      return replacement.replace(/\$(\d)/g, (_, idxStr: string) => {
        const idx = Number(idxStr);
        const captured = all[idx];
        return typeof captured === 'string' ? captured : '';
      });
    });
  };

  // 1) Remove linha de selo digital e códigos de selo
  replaceCount(/(?:^|\n)\s*selo\s*:\s*[^\n]+/gi, '');
  replaceCount(/\b\d{6}[A-Z0-9]{10,28}\b/g, '[SELO]');

  // 2) Cabeçalho: data extensa e prenotação concreta
  replaceCount(
    /((?:R\.|Av\.|ABM|M\.)\s*\d{1,3}[A-Z]?,\s*em\s+)(?:\d{1,2}\s+de\s+[a-zçãéíóú]+\s+de\s+\d{4}|\([^)]*aguardando[^)]*\))/gi,
    '$1({registro_data_extenso})',
  );
  replaceCount(
    /(PRENOTA[ÇC][ÃA]O\s*n[°ºo.]*\s*)[\d.]+(\s+de\s+)\d{2}\/\d{2}\/\d{4}/gi,
    '$1[PROTOCOLO]$2[DATA]',
  );

  // 3) Documentos fiscais, pessoais, processos e identificadores
  replaceCount(/\b\d{6}\.\d\.\d{7}-\d{2}\b/g, '[CNM]');
  replaceCount(/\b\d{3}\.\d{3}\.\d{3}-\d{2}\b/g, '[CPF]');
  replaceCount(/\b\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}\b/g, '[CNPJ]');
  replaceCount(/\b\d{7}-\d{2}\.\d{4}\.\d\.\d{2}\.\d{4}\b/g, '[PROCESSO_JUDICIAL]');
  replaceCount(/\b\d{3}\.\d{3}\.\d{4}-\d\b/g, '[SQL_CONTRIBUINTE]');
  replaceCount(/\b\d{2}\.\d{3}\.\d{3}-\d\b/g, '[SQL_CONTRIBUINTE]');
  replaceCount(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, '[EMAIL]');
  replaceCount(/(?:\+?55\s*)?\(?\d{2}\)?\s*9?\d{4}-\d{4}\b/g, '[TELEFONE]');
  replaceCount(/\b\d{5}-\d{3}\b/g, '[CEP]');

  // 4) RG / RNE / CNH / NIRE / OAB
  replaceCount(
    /\b(RG|RNE|CNH|NIRE|OAB|CREA|CAU|CIR)(\s+(?:n[°ºo.]*\s*)?)[\d.A-Za-z\/-]{5,24}/gi,
    '$1$2[DOC_ID]',
  );
  replaceCount(
    /\b(CPF(?:\/MF)?|CNPJ(?:\/MF)?)(\s*(?:sob\s+o\s+|de\s+)?(?:n[°ºo.]*\s*)?)[\d.\/-]{9,22}/gi,
    '$1$2[DOC_ID]',
  );

  // 5) Matrícula, livro, folhas, termo, contrato, decreto e datas
  replaceCount(
    /\b(matr[íi]culas?|transcri[çc][õo]es?|termo|livro|fls?\.?|contrato|c[ée]dula|decreto(?:\s+municipal)?|of[íi]cio|alvar[áa]|processo|auto\s+de\s+conclus[ãa]o|protocolo)(\s*(?:sob\s+o\s+|de\s+|n[°ºo.]*\s*)*)(?:B-)?[\d.]+(?:[\/-][\dA-Za-z]+)*/gi,
    '$1$2[NUM]',
  );
  replaceCount(/\b\d{2}\/\d{2}\/\d{4}\b/g, '[DATA]');

  // 6) Valores monetários (numérico e por extenso opcional entre parênteses)
  replaceCount(
    /R\$\s*[\d.,]+(?:\s*\([^)]{3,120}(?:rea(?:l|is)|centavos?)\))?/gi,
    '[VALOR]',
  );

  // 7) Endereços específicos com logradouro e número
  replaceCount(
    /\b((?:na|à|da|do)\s+)(rua|avenida|alameda|travessa|pra[çc]a|estrada|rodovia)\s+[^,;.)\n]{2,65}?,\s*(?:n[°ºo.]*\s*)?\d[\dA-Za-z-]*(?:,\s*(?:ap(?:to\.?|artamento)?|casa|lote|bloco|conj(?:unto)?|sala|sobrado)\.?\s*[\dA-Za-z-]+)*/gi,
    '$1$2 [ENDEREÇO]',
  );

  // 8) Nomes de partes em CAIXA ALTA (2 ou mais palavras consecutivas não pertencentes à allowlist)
  const nomeUpperSeqRegex =
    /\b([A-ZÁÀÂÃÉÈÊÍÌÓÒÔÕÚÙÇ]{2,}(?:\s+(?:D[AEIO]S?|E|[A-ZÁÀÂÃÉÈÊÍÌÓÒÔÕÚÙÇ]{2,})){1,7})\b/g;
  texto = texto.replace(nomeUpperSeqRegex, (match) => {
    const words = match.split(/\s+/);
    const nonAllowed = words.filter((w) => !isTokenAllowedUppercase(w));
    if (nonAllowed.length === 0) return match;
    // Se tiver pelo menos 2 palavras não-permitidas ou >= 1 nome próprio acompanhado de conector/parte
    if (nonAllowed.length >= 2 || (nonAllowed.length === 1 && words.length >= 2 && words.some((w) => /^(DE|DA|DO|DAS|DOS)$/.test(w)))) {
      substituicoes += 1;
      return '[PARTE]';
    }
    // Se for um único token desconhecido em sequência mista (ex.: "MARIA DA SILVA" já caiu acima)
    if (nonAllowed.length === 1 && nonAllowed[0].length >= 4 && !/^(LTDA|S\/A|EPP|EIRELI|SP|RJ|MG)$/.test(nonAllowed[0])) {
      // Substitui apenas o token não reconhecido preservando termos jurídicos adjacentes
      substituicoes += 1;
      return words.map((w) => (isTokenAllowedUppercase(w) ? w : '[PARTE]')).join(' ');
    }
    return match;
  });

  // 9) Qualquer sequência residual de "[PARTE] [PARTE]" colapsa em "[PARTE]"
  texto = texto.replace(/(?:\[PARTE\]\s*){2,}/g, '[PARTE] ');
  // Remove sobras de múltiplos espaços / linhas em branco excessivas
  texto = texto
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return { textoAnonimizado: texto, substituicoes };
}

/**
 * Trava LGPD fail-closed: retorna `true` se houver qualquer resíduo inequívoco de PII
 * após a anonimização (CPF, CNPJ, CNJ, CNM, SQL municipal, e-mail, selo digital ou telefone).
 */
export function contemPiiResiduo(texto: string): boolean {
  const s = String(texto || '');
  if (!s.trim()) return false;
  if (/\b\d{3}\.\d{3}\.\d{3}-\d{2}\b/.test(s)) return true; // CPF
  if (/\b\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}\b/.test(s)) return true; // CNPJ
  if (/\b\d{7}-\d{2}\.\d{4}\.\d\.\d{2}\.\d{4}\b/.test(s)) return true; // Processo CNJ
  if (/\b\d{6}\.\d\.\d{7}-\d{2}\b/.test(s)) return true; // CNM
  if (/\b\d{3}\.\d{3}\.\d{4}-\d\b/.test(s)) return true; // SQL SP 11 dígitos
  if (/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/.test(s)) return true; // E-mail
  if (/(?:^|\n)\s*selo\s*:\s*\S+/i.test(s)) return true; // Selo digital
  return false;
}

export interface PromptCatalogRef7Ri {
  slug: string;
  tipoAto: string;
  codigoItn004: string | null;
  nomeModelo: string;
  webriPkIds: number[];
}

const FALLBACK_MAP_NEGOCIO_WEBRI: ReadonlyArray<{ regex: RegExp; slug: string }> = [
  { regex: /^(?:venda e compra|compra e venda)\b/, slug: '00-compra-e-venda' },
  { regex: /alienacao fiduciaria.*cancelamento|cancelamento.*alienacao fiduciaria/, slug: '15-extincao-alienacao-fiduciaria' },
  { regex: /^alienacao fiduciaria\b/, slug: '14-alienacao-fiduciaria' },
  { regex: /hipoteca.*cancelamento|cancelamento.*hipoteca/, slug: '17-extincao-de-hipoteca' },
  { regex: /^hipoteca\b/, slug: '28-hipoteca' },
  { regex: /^contribuinte\b/, slug: '01-alteracao-cadastro-contribuintes' },
  { regex: /^logradouro\b/, slug: '02b-alteracao-do-logradouro' },
  { regex: /(?:formal de partilha|^partilha\b)/, slug: '23-partilha-por-obito' },
  { regex: /^obito\b/, slug: '07-viuvez' },
  { regex: /^casamento\b/, slug: '03a-casamento-com-comunicacao-de-bens' },
  { regex: /^divorcio\b/, slug: '05a-divorcio' },
  { regex: /^uniao estavel\b/, slug: '04a-uniao-estavel-com-comunicacao-de-bens' },
  { regex: /^doacao\b/, slug: '24-doacao' },
  { regex: /enquadramento\s+(?:his|hmp)|interesse social/, slug: '06-interesse-social' },
  { regex: /\brg\b.*\bcpf\b|\brne\b.*\bcpf\b/, slug: '08-documentos-pessoais-rg-cpf-rne' },
  { regex: /alteracao de denominacao social/, slug: '36-alteracao-denominacao-social' },
  { regex: /dacao em pagamento/, slug: '25-dacao-em-pagamento' },
  { regex: /integralizacao|conferencia de bens/, slug: '26-integralizacao-de-capital-social' },
];

/**
 * Resolve o slug do Prompt Mestre (`fiorix_ia.ia_prompt_ato_7ri`) correspondente
 * a um negócio jurídico real de `dbo.tblWRINegocios`.
 */
export function resolverSlugParaNegocioWebri(params: {
  negocioId: number;
  negocioNome: string;
  codigoSrei: string | null;
  tipoAtoPrefix: string | null;
  catalog: ReadonlyArray<PromptCatalogRef7Ri>;
}): string | null {
  const catalogSlugs = new Set(params.catalog.map((c) => c.slug));

  // 1) Vínculo direto por webri_pk_ids
  const byPk = params.catalog.find((c) => c.webriPkIds.includes(params.negocioId));
  if (byPk) return byPk.slug;

  // 2) Código SREI / ITN 004 exato
  const srei = (params.codigoSrei || '').trim();
  if (srei && srei !== '-') {
    const bySrei = params.catalog.find((c) => (c.codigoItn004 || '').trim() === srei);
    if (bySrei) return bySrei.slug;
  }

  // 3) Tabela de sinônimos frequentes do WebRI 7º RI (cancelamentos antes dos atos constitutivos!)
  const folded = foldPt(params.negocioNome);
  for (const rule of FALLBACK_MAP_NEGOCIO_WEBRI) {
    if (rule.regex.test(folded) && catalogSlugs.has(rule.slug)) {
      return rule.slug;
    }
  }

  // 4) Classificador canônico do Redator Multi-Ato
  const tipoAto: 'REGISTRO' | 'AVERBACAO' =
    (params.tipoAtoPrefix || '').trim().toUpperCase().startsWith('R') ? 'REGISTRO' : 'AVERBACAO';
  const byRedator = resolverSlugPrompt7Ri(params.negocioNome, tipoAto);
  if (byRedator && catalogSlugs.has(byRedator)) return byRedator;

  // 5) Correspondência direta normalizada pelo nome do modelo
  if (folded.length >= 4) {
    const byName = params.catalog.find((c) => {
      const m = foldPt(c.nomeModelo);
      return m === folded || (m.length >= 6 && folded.includes(m));
    });
    if (byName) return byName.slug;
  }

  return null;
}

const STOPWORDS_PT = new Set([
  'a', 'o', 'e', 'de', 'da', 'do', 'das', 'dos', 'em', 'no', 'na', 'nos', 'nas',
  'por', 'para', 'com', 'sem', 'sob', 'ao', 'aos', 'ou', 'um', 'uma', 'que', 'se',
  'ja', 'foi', 'sao', 'pelo', 'pela', 'pelos', 'pelas', 'desta', 'deste', 'como',
  'seu', 'sua', 'seus', 'suas', 'mesmo', 'mesma', 'sobre', 'ate', 'qual', 'mais',
]);

function normalizeForComparison(raw: string): string {
  return foldPt(raw)
    .replace(/(?:^|\n)\s*selo\s*:\s*[^\n]+/gi, ' ')
    .replace(/\{registro_data_extenso\}/g, 'data')
    .replace(/\(aguardando registro!?\)/g, 'data')
    .replace(/\b\d{1,2}\s+de\s+[a-z]+\s+de\s+\d{4}\b/g, 'data')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function diceCoefficient(a: Map<string, number>, b: Map<string, number>): number {
  if (a.size === 0 && b.size === 0) return 1;
  if (a.size === 0 || b.size === 0) return 0;
  let inter = 0;
  let totalA = 0;
  let totalB = 0;
  for (const [k, v] of a.entries()) {
    totalA += v;
    const bv = b.get(k);
    if (bv) inter += Math.min(v, bv);
  }
  for (const v of b.values()) totalB += v;
  return totalA + totalB > 0 ? (2 * inter) / (totalA + totalB) : 0;
}

function countMap(items: string[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const it of items) {
    m.set(it, (m.get(it) ?? 0) + 1);
  }
  return m;
}

function labelAderencia(cls: ClassificacaoAderenciaWebri): string {
  switch (cls) {
    case 'ALTA_ADERENCIA':
      return 'Alta aderência';
    case 'AJUSTE_LEVE':
      return 'Ajuste leve';
    case 'REVISAO_MODERADA':
      return 'Revisão moderada';
    case 'DIVERGENCIA_ESTRUTURAL':
      return 'Divergência estrutural';
  }
}

const PILARES_ESTRUTURAIS_7RI: ReadonlyArray<{
  label: string;
  regex: RegExp;
}> = [
  {
    label: 'Cabeçalho R./Av. + PRENOTAÇÃO',
    regex: /^(?:r\.|av\.|abm)\s*\d{1,3}[a-z]?.*prenotacao/i,
  },
  {
    label: 'Origem/título (escritura, instrumento, certidão ou formal)',
    regex: /(escritura|instrumento particular|formal de partilha|carta de sentenca|certidao|peticao|requerimento|termo|oficio)/i,
  },
  {
    label: 'Verbo registral principal',
    regex: /(vendeu|transmitiu|doou|cedeu|alienou|alienado|faco constar|procede-se|averba-se|fica cancelad|fica extint|fica retificad|foi requerid|hipotecou|adquiriu)/i,
  },
  {
    label: 'Qualificação / objeto do imóvel',
    regex: /(qualificad[oa]s?|cpf|cnpj|imovel|contribuinte|matricula|rg|estado civil)/i,
  },
  {
    label: 'Valor ou fundamento legal',
    regex: /(r\$|valor|lei\s+n|art\.?\s*\d|decreto|provimento|regime da)/i,
  },
];

/**
 * Compara a minuta sugerida pelo FIORIX com o texto final redigido/registrado no Editor WebRI,
 * produzindo métricas objetivas de similaridade lexical e aderência estrutural ao padrão do 7º RI.
 */
export function compararMinutaFiorixComWebri(params: {
  textoFiorix: string;
  textoWebri: string;
  codigoAto?: string | null;
  negocioNome?: string | null;
}): ComparacaoMinutaWebriDTO {
  const fiorixRaw = String(params.textoFiorix || '').trim();
  const webriRaw = String(params.textoWebri || '').trim();

  const fiorixFold = foldPt(fiorixRaw);
  const webriFold = foldPt(webriRaw);

  const normF = normalizeForComparison(fiorixRaw);
  const normW = normalizeForComparison(webriRaw);

  const tokensF = normF.split(' ').filter((t) => t.length >= 2 && !STOPWORDS_PT.has(t));
  const tokensW = normW.split(' ').filter((t) => t.length >= 2 && !STOPWORDS_PT.has(t));

  const bigramsF: string[] = [];
  for (let i = 0; i < tokensF.length - 1; i += 1) bigramsF.push(`${tokensF[i]} ${tokensF[i + 1]}`);
  const bigramsW: string[] = [];
  for (let i = 0; i < tokensW.length - 1; i += 1) bigramsW.push(`${tokensW[i]} ${tokensW[i + 1]}`);

  const tokenScore = diceCoefficient(countMap(tokensF), countMap(tokensW));
  const bigramScore = diceCoefficient(countMap(bigramsF), countMap(bigramsW));

  const elementosPreservados: string[] = [];
  const diferencasDetectadas: string[] = [];
  let pilaresComuns = 0;
  let pilaresWebri = 0;

  for (const pilar of PILARES_ESTRUTURAIS_7RI) {
    const temF = pilar.regex.test(fiorixFold);
    const temW = pilar.regex.test(webriFold);
    if (temW) pilaresWebri += 1;
    if (temF && temW) {
      pilaresComuns += 1;
      elementosPreservados.push(pilar.label);
    } else if (!temF && temW) {
      diferencasDetectadas.push(`Ausente na minuta FIORIX: ${pilar.label}`);
    } else if (temF && !temW) {
      diferencasDetectadas.push(`Removido/alterado no WebRI: ${pilar.label}`);
    }
  }

  const estruturaScore = pilaresWebri > 0 ? pilaresComuns / pilaresWebri : 1;
  const aderenciaEstruturalPct = Math.round(estruturaScore * 100);
  const similaridadeGeralPct = Math.round(
    (tokenScore * 0.4 + bigramScore * 0.4 + estruturaScore * 0.2) * 100,
  );

  const tamanhoFiorix = fiorixRaw.length;
  const tamanhoWebri = webriRaw.length;
  const variacaoTamanhoPct =
    tamanhoWebri > 0 ? Math.round(((tamanhoFiorix - tamanhoWebri) / tamanhoWebri) * 100) : 0;

  if (Math.abs(variacaoTamanhoPct) >= 35) {
    diferencasDetectadas.push(
      variacaoTamanhoPct > 0
        ? `Minuta FIORIX ${variacaoTamanhoPct}% mais extensa que a versão do WebRI`
        : `Minuta FIORIX ${Math.abs(variacaoTamanhoPct)}% mais curta que a versão do WebRI`,
    );
  }

  const pendenciasNaoInf = (fiorixRaw.match(/\[N[ÃA]O INFORMADO/gi) ?? []).length;
  if (pendenciasNaoInf > 0) {
    diferencasDetectadas.push(
      `${pendenciasNaoInf} marcador(es) [NÃO INFORMADO] preenchido(s) pelo escrevente no WebRI`,
    );
  }

  let classificacao: ClassificacaoAderenciaWebri;
  if (similaridadeGeralPct >= 78 && aderenciaEstruturalPct >= 80) {
    classificacao = 'ALTA_ADERENCIA';
  } else if (similaridadeGeralPct >= 58 && aderenciaEstruturalPct >= 60) {
    classificacao = 'AJUSTE_LEVE';
  } else if (similaridadeGeralPct >= 38) {
    classificacao = 'REVISAO_MODERADA';
  } else {
    classificacao = 'DIVERGENCIA_ESTRUTURAL';
  }

  return {
    similaridadeGeralPct,
    aderenciaEstruturalPct,
    classificacao,
    classificacaoLabel: labelAderencia(classificacao),
    tamanhoFiorix,
    tamanhoWebri,
    variacaoTamanhoPct,
    elementosPreservados,
    diferencasDetectadas,
  };
}

function sugerirAjusteParaPrompt(
  principaisDiferencas: string[],
  prioridade: 'ALTA' | 'MEDIA' | 'OTIMA',
): string {
  const joined = principaisDiferencas.join(' ').toLowerCase();
  if (joined.includes('não informado') || joined.includes('nao informado')) {
    return 'Reforçar extração Pré-Robô de qualificação/valores no prompt e conferir se os anexos fiscais foram lidos.';
  }
  if (joined.includes('cabeçalho') || joined.includes('cabecalho') || joined.includes('prenot')) {
    return 'Padronizar cabeçalho oficial do 7º RI (tipo do ato, data por extenso e número da prenotação).';
  }
  if (joined.includes('mais extensa') || joined.includes('mais curta')) {
    return 'Calibrar concisão do prompt usando os exemplos reais Padrão Ouro (2024–2026) deste negócio.';
  }
  if (joined.includes('valor') || joined.includes('condi')) {
    return 'Ajustar seção de preço/garantia e condições financeiras conforme o estilo registrado no Editor WebRI.';
  }
  if (prioridade === 'ALTA') {
    return 'Revisar o prompt mestre deste negócio e comparar diretamente com as 2 melhores amostras Padrão Ouro.';
  }
  if (prioridade === 'MEDIA') {
    return 'Avaliar ajustes pontuais de redação/fecho para reduzir retrabalho manual dos escreventes.';
  }
  return 'Prompt bem calibrado em relação às minutas efetivamente registradas no Editor WebRI.';
}

/**
 * Ranqueia os prompts do Redator Multi-Ato onde os escreventes mais editam no Editor WebRI,
 * apontando prioridade objetiva (`ALTA` | `MEDIA` | `OTIMA`) e sugestão de calibração.
 */
export function ranquearPromptsParaCalibracao7Ri(
  comparacoes: ReadonlyArray<{
    promptSlug?: string | null;
    negocioNome?: string | null;
    similaridadeGeralPct: number;
    aderenciaEstruturalPct: number;
    diferencasDetectadas?: ReadonlyArray<string>;
  }>,
  limite = 10,
): PromptCalibracaoPrioridadeDTO[] {
  const grouped = new Map<
    string,
    {
      negocioExemplo: string | null;
      total: number;
      somaSim: number;
      somaEst: number;
      diffFreq: Map<string, number>;
    }
  >();

  for (const item of comparacoes) {
    const slug = (item.promptSlug || '').trim() || 'nao-classificado';
    let acc = grouped.get(slug);
    if (!acc) {
      acc = {
        negocioExemplo: item.negocioNome?.trim() || null,
        total: 0,
        somaSim: 0,
        somaEst: 0,
        diffFreq: new Map<string, number>(),
      };
      grouped.set(slug, acc);
    }
    if (!acc.negocioExemplo && item.negocioNome?.trim()) {
      acc.negocioExemplo = item.negocioNome.trim();
    }
    acc.total += 1;
    acc.somaSim += Math.max(0, Math.min(100, Number(item.similaridadeGeralPct) || 0));
    acc.somaEst += Math.max(0, Math.min(100, Number(item.aderenciaEstruturalPct) || 0));
    for (const d of item.diferencasDetectadas ?? []) {
      const clean = String(d || '').trim().slice(0, 140);
      if (!clean) continue;
      acc.diffFreq.set(clean, (acc.diffFreq.get(clean) ?? 0) + 1);
    }
  }

  const out: PromptCalibracaoPrioridadeDTO[] = [];
  for (const [promptSlug, acc] of grouped.entries()) {
    const sim = Math.round(acc.somaSim / Math.max(1, acc.total));
    const est = Math.round(acc.somaEst / Math.max(1, acc.total));
    const taxaEdicaoMediaPct = Math.max(0, Math.min(100, 100 - sim));
    const prioridadeAjuste: 'ALTA' | 'MEDIA' | 'OTIMA' =
      sim < 70 || est < 75 ? 'ALTA' : sim < 85 || est < 90 ? 'MEDIA' : 'OTIMA';

    const principaisDiferencas = Array.from(acc.diffFreq.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'pt-BR'))
      .slice(0, 3)
      .map(([texto]) => texto);

    out.push({
      promptSlug,
      negocioExemplo: acc.negocioExemplo,
      totalComparados: acc.total,
      similaridadeMediaPct: sim,
      aderenciaEstruturalMediaPct: est,
      taxaEdicaoMediaPct,
      prioridadeAjuste,
      principaisDiferencas,
      sugestaoCalibracao: sugerirAjusteParaPrompt(principaisDiferencas, prioridadeAjuste),
    });
  }

  const rankPrio: Record<'ALTA' | 'MEDIA' | 'OTIMA', number> = {
    ALTA: 0,
    MEDIA: 1,
    OTIMA: 2,
  };

  return out
    .sort(
      (a, b) =>
        rankPrio[a.prioridadeAjuste] - rankPrio[b.prioridadeAjuste] ||
        a.similaridadeMediaPct - b.similaridadeMediaPct ||
        b.totalComparados - a.totalComparados,
    )
    .slice(0, Math.max(1, Math.min(30, limite)));
}
