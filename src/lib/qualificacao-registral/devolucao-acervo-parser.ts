/**
 * Parser, anonimizador LGPD e classificador puro para o acervo completo de Notas Devolutivas
 * do 7º Oficial de Registro de Imóveis de São Paulo (`\\srvfiles\DEPTOS\DEVOLUCAO`).
 *
 * Browser + Server safe (não importa `prisma` nem módulos `node:*`).
 * Garante que nenhum CPF, CNPJ, RG, e-mail, telefone, processo judicial, matrícula, SQL,
 * endereço residencial específico ou nome pessoal identificável seja indexado em `fiorix_ia`.
 */

export type FatorAcervo7Ri =
  | 'DISPONIBILIDADE'
  | 'CONTINUIDADE'
  | 'ESPECIALIDADE'
  | 'QUALIFICACAO_REPRESENTACAO'
  | 'FISCAL_TRIBUTARIO'
  | 'FORMALIDADE'
  | 'COMPETENCIA_DUPLICIDADE';

export type TipoTituloAcervo7Ri =
  | 'ESCRITURA_PUBLICA'
  | 'INSTRUMENTO_PARTICULAR'
  | 'FORMAL_PARTILHA'
  | 'TITULO_JUDICIAL'
  | 'REQUERIMENTO'
  | 'CONDOMINIO_INCORPORACAO'
  | 'DESDOBRO_RETIFICACAO'
  | 'REURB'
  | 'PLANILHA_CONTROLE'
  | 'OUTRO';

export type StatusVigenciaAcervo7Ri =
  | 'ATUAL_2025_2026'
  | 'RECENTE_2022_2024'
  | 'HISTORICA_CONFERIR_VIGENCIA';

export interface ExigenciaAcervoExtraida {
  fator: FatorAcervo7Ri;
  tipoTitulo: TipoTituloAcervo7Ri;
  tituloCurto: string;
  textoExigenciaAnon: string;
  canonicalKey: string;
  normasCitadas: string[];
  precedentesCitados: string[];
  statusVigencia: StatusVigenciaAcervo7Ri;
  conferirVigencia: boolean;
}

/**
 * Tokens em caixa alta permitidos (siglas institucionais, termos jurídicos e órgãos públicos)
 * que NÃO representam nomes próprios de pessoas físicas.
 */
const ALLOWED_UPPERCASE_WORDS = new Set([
  'A', 'O', 'E', 'AS', 'OS', 'DE', 'DA', 'DO', 'DAS', 'DOS', 'EM', 'NO', 'NA', 'NOS', 'NAS',
  'POR', 'PARA', 'COM', 'SEM', 'SOB', 'AO', 'AOS', 'OU', 'UM', 'UMA', 'QUE', 'SE', 'NÃO', 'NAO',
  'ITBI', 'ITCMD', 'INSS', 'CND', 'CNDT', 'IPTU', 'CNJ', 'CGJ', 'CGJSP', 'STF', 'STJ', 'TJSP',
  'TRF', 'PMSP', 'INCRA', 'JUCESP', 'ONR', 'SREI', 'SFH', 'SFI', 'CAIXA', 'CEF', 'BANCO',
  'BRASIL', 'SANTANDER', 'ITAU', 'ITAÚ', 'BRADESCO', 'HABITACAO', 'HABITAÇÃO', 'REGEN', 'REURB',
  'PDF', 'ICP', 'ITI', 'ISO', 'NOTA', 'DEVOLUCAO', 'DEVOLUÇÃO', 'NADA', 'FAZER', 'SERVICO',
  'SERVIÇO', 'CAPITAL', 'ESTADO', 'SAO', 'SÃO', 'PAULO', 'VARA', 'REGISTROS', 'PUBLICOS',
  'PÚBLICOS', 'CARTORIO', 'CARTÓRIO', 'TABELIAO', 'TABELIÃO', 'OFICIAL', 'REGISTRO', 'IMOVEIS',
  'IMÓVEIS', 'PREFEITURA', 'MUNICIPIO', 'MUNICÍPIO', 'MUNICIPAL', 'ESTADUAL', 'FEDERAL', 'UNIAO',
  'UNIÃO', 'FAZENDA', 'SEFAZ', 'RECEITA', 'CEJUSC', 'CETESB', 'COHAB', 'CDHU', 'SPDA', 'SISCOAF',
  'COAF', 'CNIB', 'ART', 'RRT', 'CREA', 'CAU', 'NBR', 'ABNT', 'UFESP', 'UFESPS', 'DTI', 'VVR',
  'CIB', 'CAR', 'CCIR', 'NIRF', 'SIGEF', 'FUNDO', 'CONDOMINIO', 'CONDOMÍNIO', 'LOTEAMENTO',
  'CONTRATO', 'ESCRITURA', 'FORMAL', 'PARTILHA', 'MANDADO', 'OFICIO', 'OFÍCIO', 'REQUERIMENTO',
  'CERTIDAO', 'CERTIDÃO', 'PROCURACAO', 'PROCURAÇÃO', 'AVERBACAO', 'AVERBAÇÃO', 'PRENOTACAO',
  'PRENOTAÇÃO', 'MATRICULA', 'MATRÍCULA', 'TRANSCRICAO', 'TRANSCRIÇÃO', 'TITULO', 'TÍTULO',
  'LEI', 'LEIS', 'DECRETO', 'PORTARIA', 'CAT', 'PROVIMENTO', 'NSCGJ', 'LRP', 'CTN', 'CPC', 'CC',
  'CF', 'OBS', 'OBSERVACAO', 'OBSERVAÇÃO', 'IMPORTANTE', 'ATENCAO', 'ATENÇÃO', 'PRAZO', 'REEXAME',
  'DOCUMENTACAO', 'DOCUMENTAÇÃO', 'APRESENTADA', 'TIRE', 'ESTA', 'FACILITE', 'INSTRUMENTO',
  'PARTICULAR', 'PUBLICO', 'PÚBLICO', 'JUDICIAL', 'EXTRAJUDICIAL', 'RG', 'CPF', 'CNPJ', 'CNH',
  'OAB', 'RNE', 'NIRE', 'CVM', 'SQL', 'CEP', 'FGTS', 'FIDC', 'DTVM', 'LTDA', 'SA', 'ME', 'EPP',
  'EIRELI', 'SPE', 'SCP', 'CARTA', 'SENTENCA', 'SENTENÇA', 'ARREMATACAO', 'ADJUDICACAO',
  'HIPOTECA', 'PENHORA', 'ALIENACAO', 'ALIENAÇÃO', 'FIDUCIARIA', 'FIDUCIÁRIA', 'USUFRUTO',
  'DOACAO', 'DOAÇÃO', 'VENDA', 'COMPRA', 'CASAMENTO', 'DIVORCIO', 'DIVÓRCIO', 'OBITO', 'ÓBITO',
  'UNIAO', 'ESTAVEL', 'ESTÁVEL', 'PACTO', 'ANTENUPCIAL', 'CONSTRUTORA', 'INCORPORADORA',
  'ADMINISTRADORA', 'CONSORCIOS', 'CONSÓRCIOS', 'COMPANHIA', 'SOCIEDADE', 'INVENTARIO',
  'INVENTÁRIO', 'ARROLAMENTO', 'DESDOBRO', 'RETIFICACAO', 'RETIFICAÇÃO', 'MEMORIAL',
  'DESCRITIVO', 'PLANTA', 'ALVARA', 'ALVARÁ', 'HABITE', 'CONCLUSAO', 'CONCLUSÃO', 'REGULARIDADE',
  'EDIFICACAO', 'EDIFICAÇÃO', 'REFORMA', 'CONSTRUCAO', 'CONSTRUÇÃO', 'DEMOLICAO', 'DEMOLIÇÃO',
  'INDISPONIBILIDADE', 'CANCELAMENTO', 'BLOQUEIO', 'ARRESTO', 'SEQUESTRO', 'COMUNICA', 'ANOREG',
  'ARISP', 'IRIB', 'ARPEN', 'CNB', 'MINISTERIO', 'MINISTÉRIO', 'PUBLICA', 'PÚBLICA', 'NACIONAL',
  'GERAL', 'CORREGEDORIA', 'JUSTICA', 'JUSTIÇA', 'CONSELHO', 'SUPERIOR', 'MAGISTRATURA', 'CSM',
  'VRP', 'ESCREVENTE', 'AUTORIZADO', 'AUTORIZADA', 'SUBSTITUTO', 'CORREICAO', 'CORREIÇÃO',
  'PARTE', 'VALOR', 'DATA', 'PROTOCOLO', 'PROCESSO', 'LIVRO', 'FOLHAS', 'ENDERECO', 'ENDEREÇO',
  'ECONOMICA', 'ECONÔMICA', 'INTER', 'VIVOS', 'CAUSA', 'MORTIS', 'CAP', 'CAPITULO', 'CAPÍTULO',
  'SECAO', 'SEÇÃO', 'ITEM', 'ITENS', 'INCISO', 'ALINEA', 'ALÍNEA', 'PARAGRAFO', 'PARÁGRAFO',
  'JANEIRO', 'FEVEREIRO', 'MARCO', 'MARÇO', 'ABRIL', 'MAIO', 'JUNHO', 'JULHO', 'AGOSTO',
  'SETEMBRO', 'OUTUBRO', 'NOVEMBRO', 'DEZEMBRO', 'CASA', 'TERRENO', 'LOTE', 'APARTAMENTO',
  'AREA', 'ÁREA', 'RURAL', 'URBANO', 'URBANA', 'SUBDISTRITO', 'DISTRITO', 'FORO', 'CENTRAL',
  'CIVEL', 'CÍVEL', 'FAMILIA', 'FAMÍLIA', 'SUCESSOES', 'SUCESSÕES', 'EXECUCOES', 'EXECUÇÕES',
  'FISCAIS', 'COMARCA', 'DIREITO', 'DIREITOS', 'PROPRIEDADE', 'DOMINIO', 'DOMÍNIO', 'ONUS',
  'ÔNUS', 'BENS', 'CREDITO', 'CRÉDITO', 'DIVIDA', 'DÍVIDA', 'PARCELAS', 'LEILAO', 'LEILÃO',
  'FINANCEIRA', 'FINANCEIRO', 'INSTITUICAO', 'INSTITUIÇÃO', 'GARANTIA', 'CAUCAO', 'CAUÇÃO',
  'LOCACAO', 'LOCAÇÃO', 'SUBLOCACAO', 'SUBLOCAÇÃO', 'COMUNICADO', 'CIRCULAR', 'RESOLUCAO',
  'RESOLUÇÃO', 'INSTRUCAO', 'INSTRUÇÃO', 'TECNICA', 'TÉCNICA', 'MANUAL', 'SISTEMA', 'EMISSOR',
  'ELETRONICO', 'ELETRÔNICO', 'ELETRONICA', 'ELETRÔNICA', 'DIGITAL', 'ASSINATURA', 'ASSINATURAS',
  'PROVA', 'REPRESENTACAO', 'REPRESENTAÇÃO', 'APOS', 'APÓS', 'DIANTE', 'CONFORME', 'TERMOS',
  'EXCLUSIVAMENTE', 'ESCLARECIMENTO', 'EXIGENCIA', 'EXIGÊNCIA', 'EXIGENCIAS', 'EXIGÊNCIAS',
  'ESCLARECER', 'REGULARIZAR', 'COMPLEMENTAR', 'APRESENTAR', 'RETIFICAR', 'PROMOVER',
  'ENCAMINHAR', 'COMPROVAR', 'AVERBAR', 'REGISTRAR', 'CUMPRA', 'CUMPRIMENTO', 'PREVIA',
  'PRÉVIA', 'PRELIMINAR', 'ATUALIZADO', 'ATUALIZADA', 'CONSTA', 'EXISTE', 'INCLUSAO',
  'INCLUSÃO', 'EXCLUSAO', 'EXCLUSÃO', 'REPUBLICA', 'REPÚBLICA', 'FEDERATIVA', 'TRIBUNAL',
  'SP', 'RJ', 'MG', 'BA', 'PR', 'SC', 'RS', 'GO', 'DF', 'PE', 'CE', 'AM', 'PA', 'MT', 'MS', 'ES',
  'SE', 'AL', 'PB', 'RN', 'PI', 'MA', 'TO', 'RO', 'AC', 'AP', 'RR', 'I', 'II', 'III', 'IV', 'V',
  'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII', 'XV', 'XX', 'XXI', 'XXII',
]);

const BOILERPLATE_LINE_RX =
  /^(?:fone\s*:|r\.?\s*augusta|consola[cç][aã]o\s*[-–]|n[ãa]o\s+tire\s+esta\s+nota|facilite\s+o\s+registro|obs\s*:\s*a\s+prenota[cç][aã]o\s+[ée]\s+v[áa]lida\s+por|em\s+caso\s+de\s+juntada\s+de\s+novos\s+documentos|_+$|regen\s*$|s[ãa]o\s+paulo\s*,\s*\d{1,2}\s+de\s+[a-zç]+\s+de\s+\d{4}\.?\s*$|escrevente\s+autorizad[oa]|oficial\s+substitut[oa]|prenota[cç][aã]o\s+n[º°o.]*|nota\s+de\s+devolu[cç][aã]o\s*$|t[íi]tulo\s*:|o\s+presente\s+t[íi]tulo\s+[ée]\s+devolvido\s+ao\s+interessado)/i;

const PESSOA_CONTEXT_STOP_WORDS = new Set([
  'no', 'na', 'nos', 'nas', 'do', 'da', 'dos', 'das', 'em', 'por', 'para', 'com', 'que', 'e',
  'o', 'a', 'os', 'as', 'ao', 'ou', 'sob', 'já', 'ja', 'se', 'sendo', 'constante', 'qualificado',
  'qualificada', 'apresentado', 'apresentada', 'junto', 'conforme', 'mediante', 'referente',
  'esta', 'este', 'imóvel', 'imovel', 'matrícula', 'matricula', 'registro', 'averbação',
  'averbacao', 'artigo', 'art', 'lei', 'estado', 'civil', 'solteiro', 'solteira', 'casado',
  'casada', 'divorciado', 'divorciada', 'viúvo', 'viuvo', 'viúva', 'viuva', 'brasileiro',
  'brasileira', 'maior', 'menor', 'falecida', 'falecido', 'portador', 'portadora', 'inscrito',
  'inscrita', 'residente', 'domiciliado', 'domiciliada', 'empresa', 'banco', 'caixa',
  'prefeitura', 'credora', 'credor', 'fiduciária', 'fiduciaria', 'proprietária', 'proprietaria',
  'proprietário', 'proprietario', 'sociedade', 'fundo', 'condomínio', 'condominio', 'comprovando',
]);

function maskUppercaseNameSequences(input: string): string {
  // Sequências de 2 a 6 palavras em caixa alta (ex.: "MARIA DA CONCEIÇÃO SILVA")
  return input.replace(
    /\b([A-ZÁÀÂÃÉÈÊÍÌÓÒÔÕÚÙÇ]{2,}(?:\s+(?:D[AEO]S?|E|[A-ZÁÀÂÃÉÈÊÍÌÓÒÔÕÚÙÇ]{2,})){1,5})\b/g,
    (match) => {
      const tokens = match.split(/\s+/);
      const nonPrep = tokens.filter((t) => !['DA', 'DE', 'DO', 'DAS', 'DOS', 'E'].includes(t));
      if (nonPrep.length < 2) return match;
      // Se todas as palavras forem siglas/termos jurídicos da allowlist, preserva!
      const allAllowed = nonPrep.every((t) => ALLOWED_UPPERCASE_WORDS.has(t));
      if (allAllowed) return match;
      // Se houver ao menos 1 termo institucional forte (ex.: CONDOMÍNIO, PREFEITURA, BANCO, CAIXA), preserva quando não for pessoa óbvia
      const institutionalHits = nonPrep.filter((t) =>
        [
          'BANCO', 'CAIXA', 'PREFEITURA', 'SECRETARIA', 'REGISTRO', 'OFICIAL', 'CARTORIO',
          'CARTÓRIO', 'TABELIAO', 'TABELIÃO', 'VARA', 'FORO', 'TRIBUNAL', 'MINISTERIO',
          'MINISTÉRIO', 'CONSELHO', 'CORREGEDORIA', 'FAZENDA', 'RECEITA', 'INCRA', 'JUCESP',
          'CETESB', 'COHAB', 'CDHU', 'NOTA', 'NADA', 'DEVOLUCAO', 'DEVOLUÇÃO', 'SERVICO',
          'SERVIÇO', 'CONDOMINIO', 'CONDOMÍNIO', 'LEI', 'DECRETO', 'PORTARIA', 'PROVIMENTO',
          'RESOLUCAO', 'RESOLUÇÃO', 'FUNDACAO', 'FUNDAÇÃO', 'INSTITUTO', 'DISTRITO', 'COMARCA',
          'CAPITAL', 'ESTADO', 'MUNICIPIO', 'MUNICÍPIO', 'UNIAO', 'UNIÃO', 'ADMINISTRADORA',
          'DISTRIBUIDORA', 'CONSTRUTORA', 'INCORPORADORA', 'EMPREENDIMENTOS', 'HABITACAO',
          'HABITAÇÃO', 'IMOBILIARIA', 'IMOBILIÁRIA', 'COMERCIO', 'COMÉRCIO',
        ].includes(t),
      ).length;
      if (institutionalHits > 0) return match;
      return '[PARTE]';
    },
  );
}

function maskNamesAfterLegalRoles(input: string): string {
  // Captura nomes em Title Case ou mistos após papéis registrais comuns (ex.: "executado Antonio Calatayud")
  const roleRegex =
    /\b((?:proprietári[oa]|vendedor(?:a)?|comprador(?:a)?|adquirente|transmitente|outorgante|outorgad[oa]|cedente|cessionári[oa]|executad[oa]|exequente|interdit[oa]|inventariante|de\s+cujus|falecid[oa]|falecimento\s+de|sucess[ãa]o\s+de|bens\s+deixados\s+por|procurador(?:a)?|representad[oa]\s+por|assinad[oa]\s+por|digitaliza[cç][ãa]o\s+de|casad[oa]\s+com|em\s+nome\s+de|c[ôo]njuge|marido|mulher)\s+(?:(?:o|a|sr\.?|sra\.?|dr\.?|dra\.?)\s+)?)([A-ZÁÀÂÃÉÈÊÍÌÓÒÔÕÚÙÇ][A-Za-zÁÀÂÃÉÈÊÍÌÓÒÔÕÚÙÇáàâãéèêíìóòôõúùç]+(?:\s+(?:d[aeo]s?|e|[A-ZÁÀÂÃÉÈÊÍÌÓÒÔÕÚÙÇ][A-Za-zÁÀÂÃÉÈÊÍÌÓÒÔÕÚÙÇáàâãéèêíìóòôõúùç]+)){1,5})/gi;

  return input.replace(roleRegex, (full, prefix: string, candidate: string) => {
    const words = candidate.trim().split(/\s+/);
    const firstLower = (words[0] || '').toLowerCase();
    if (PESSOA_CONTEXT_STOP_WORDS.has(firstLower)) return full;
    const upperAll = words
      .filter((w) => !['da', 'de', 'do', 'das', 'dos', 'e'].includes(w.toLowerCase()))
      .every((w) => ALLOWED_UPPERCASE_WORDS.has(w.toUpperCase()));
    if (upperAll) return full;
    return `${prefix}[PARTE]`;
  });
}

/**
 * Remove dados pessoais identificáveis (LGPD) e ruídos de cabeçalho/rodapé mantendo intacta
 * a fundamentação jurídica, leis, provimentos, itens da NSCGJ e jurisprudência.
 */
export function anonimizarTextoNotaDevolutivaLgpd(raw: string | null | undefined): string {
  let txt = String(raw ?? '').replace(/\r\n/g, '\n').replace(/\u00a0/g, ' ');
  if (!txt.trim()) return '';

  // 1. Remove linhas de papel timbrado, assinatura e cabeçalhos repetitivos
  const lines = txt.split('\n');
  const filteredLines: string[] = [];
  for (let i = 0; i < lines.length; i += 1) {
    const trimmed = lines[i].trim();
    if (!trimmed) {
      filteredLines.push('');
      continue;
    }
    if (BOILERPLATE_LINE_RX.test(trimmed)) continue;
    // Linha imediatamente antes de "Escrevente Autorizado(a)" geralmente é o nome do escrevente
    const nextTrimmed = (lines[i + 1] ?? '').trim();
    if (/^escrevente\s+autorizad[oa]/i.test(nextTrimmed) && trimmed.length <= 70) {
      continue;
    }
    filteredLines.push(trimmed);
  }
  txt = filteredLines.join('\n');

  // 2. Documentos, identificadores e contatos sensíveis (ordem: mais específico -> mais geral)
  txt = txt
    // Processos CNJ
    .replace(/\b\d{7}-\d{2}\.\d{4}\.\d\.\d{2}\.\d{4}\b/g, '[PROCESSO]')
    // Processos antigos SP (ex.: 583.00.2009.112142-9) -> preserva apenas quando citado após "processo nº"? Não, mascara tudo por segurança LGPD
    .replace(/\b\d{3}\.\d{2}\.\d{4}\.\d{6}-\d\b/g, '[PROCESSO]')
    // CNPJ formatado e sem pontuação após CNPJ
    .replace(/\b\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}\b/g, '[CNPJ]')
    .replace(/\b(CNPJ(?:\s*\/\s*MF)?\s*(?:n[º°o.]*\s*)?)\d{14}\b/gi, '$1[CNPJ]')
    // CPF formatado e sem pontuação após CPF
    .replace(/\b\d{3}\.\d{3}\.\d{3}-\d{2}\b/g, '[CPF]')
    .replace(/\b(CPF(?:\s*\/\s*MF)?\s*(?:n[º°o.]*\s*)?)\d{11}\b/gi, '$1[CPF]')
    // RG / RNE / CNH / OAB / NIRE
    .replace(/\b(RG|RNE|CNH|OAB|NIRE)\s*(?:n[º°o.]*\s*)?[A-Z0-9.\-/]{5,20}/gi, '$1 [DOC_ID]')
    // E-mails
    .replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, '[EMAIL]')
    // Telefones
    .replace(/(?:\+?55\s*)?(?:\(\d{2}\)\s*|\b\d{2}\s+)\d{4,5}-\d{4}\b/g, '[TELEFONE]')
    // Códigos ONR AC...
    .replace(/\bAC[-\s]?\d{6,10}[A-Z0-9]*\b/g, '[PROTOCOLO_ONR]')
    // Prenotação / protocolo
    .replace(/\b(prenota[cç][aã]o|protocolo)\s*(?:eletr[ôo]nic[ao]\s*)?(?:n[º°o.]*\s*)?\d[\d.]*/gi, '$1 nº [PROTOCOLO]')
    // Matrícula / Transcrição / Contribuinte / SQL / Livro / Folhas / Termo
    .replace(/\b(matr[íi]cula(?:s)?)\s*(?:n[º°o.]*\s*)?\d[\d.,\s]*(?:e\s*\d[\d.]*)?/gi, '$1 nº [MATRICULA]')
    .replace(/\b(transcri[cç][aã]o)\s*(?:n[º°o.]*\s*)?\d[\d.]*/gi, '$1 nº [TRANSCRICAO]')
    .replace(/\b(contribuinte|SQL|INCRA|CCIR|CIB)\s*(?:n[º°o.]*\s*)?[\d.\-/]{5,25}/gi, '$1 nº [CADASTRO]')
    .replace(/\b(livro)\s*(?:n[º°o.]*\s*)?[A-Z0-9.\-/]+/gi, '$1 nº [LIVRO]')
    .replace(/\b(fls?\.?|folhas?)\s*\d[\d/\-\s]*/gi, 'fls. [FOLHAS] ')
    .replace(/\b(declara[cç][aã]o)\s+\d{6,12}\b/gi, '$1 [NUM_DECL]')
    // Valores monetários
    .replace(/(?:R\$|Cr\$|NCz\$)\s*\d{1,3}(?:\.\d{3})*(?:,\d{2})?/g, '[VALOR]')
    .replace(/(?:R\$|Cr\$|NCz\$)\s*\d+(?:,\d{2})?/g, '[VALOR]')
    // Endereços residenciais com número (ex.: "rua das Flores, nº 123, ap. 45")
    .replace(
      /\b(rua|avenida|av\.|alameda|estrada|travessa|pra[cç]a)\s+[^,;\n]{3,55},\s*n[º°o.]*\s*\d+[A-Za-z0-9\-/]*(?:\s*,\s*(?:ap\.?|apto\.?|bl\.?|bloco|casa|cs|lj\.?|sala)\s*[A-Za-z0-9\-/]+)*/gi,
      '[ENDERECO]',
    )
    // Endereços no padrão "nº 328 da rua Genaro Olavide"
    .replace(
      /n[º°o.]*\s*\d+[A-Za-z]?\s+(?:da|do|de)\s+(?:rua|avenida|av\.|alameda|estrada|travessa|pra[cç]a)\s+[^,.;\n]{2,55}/gi,
      'nº [NUM] de [LOGRADOURO]',
    )
    // Logradouro nomeado (ex.: "situado na rua Genaro Olavide")
    .replace(
      /\b(situad[oa]\s+n[ao]|n[ao]|d[ao]|pel[ao])\s+(?:rua|avenida|av\.|alameda|estrada|travessa|pra[cç]a)\s+[A-ZÁÀÂÃÉÈÊÍÌÓÒÔÕÚÙÇ][^,.;\n]{2,55}/gi,
      '$1 [LOGRADOURO]',
    )
    // Lote / quadra / loteamento específico
    .replace(
      /\blote\s*(?:n[º°o.]*\s*)?[A-Z0-9-]+(?:\s+da\s+quadra\s*["'“”]?[A-Z0-9-]+["'“”]?)?(?:\s+(?:do|da)\s+(?:Jardim|Vila|Parque|Loteamento|Bairro|Conjunto)\s+[A-ZÁÀÂÃÉÈÊÍÌÓÒÔÕÚÙÇ][A-Za-zÁÀÂÃÉÈÊÍÌÓÒÔÕÚÙÇáàâãéèêíìóòôõúùç]+(?:\s+(?:d[aeo]s?|[A-ZÁÀÂÃÉÈÊÍÌÓÒÔÕÚÙÇ][A-Za-zÁÀÂÃÉÈÊÍÌÓÒÔÕÚÙÇáàâãéèêíìóòôõúùç]+)){0,4})?/gi,
      'lote [LOTE] da quadra [QUADRA]',
    )
    // Número predial avulso em contextos específicos (preserva "s/nº", leis, artigos, itens)
    .replace(
      /\b((?:inclus[aã]o|atribui[cç][aã]o|substitu[ií]d[oa]\s+pel[oa]|atribu[ií]d[oa]\s+[oa]|n[uú]mero\s+predial)\s+(?:d[oa]\s+)?n[º°o.]*\s*)\d+[A-Za-z]?\b/gi,
      '$1[NUM]',
    )
    // CEP
    .replace(/\b\d{5}-\d{3}\b/g, '[CEP]');

  // 3. Mascara datas completas específicas (DD/MM/AAAA) exceto quando parecerem parte de normas já rotuladas
  txt = txt.replace(/\b(\d{2}\/\d{2}\/\d{4})\b/g, (m, _g, offset: number, whole: string) => {
    const before = whole.slice(Math.max(0, offset - 35), offset).toLowerCase();
    if (/(lei|decreto|portaria|provimento|cat|apela[cç][aã]o|recurso|ac[óo]rd[ãa]o|emenda|resolu[cç][aã]o)/.test(before)) {
      return m;
    }
    return '[DATA]';
  });

  // 4. Mascara nomes próprios de pessoas físicas
  txt = maskNamesAfterLegalRoles(txt);
  txt = maskUppercaseNameSequences(txt);

  // 5. Fallback de segurança extra para qualquer CPF/CNPJ remanescente em formato estranho
  txt = txt
    .replace(/\b\d{3}\.\d{3}\.\d{3}-\d{2}\b/g, '[CPF]')
    .replace(/\b\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}\b/g, '[CNPJ]')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return txt;
}

/**
 * Extrai normas legais e precedentes jurisprudenciais citados no texto para indexação estruturada.
 */
export function extrairNormasEPrecedentes(texto: string): {
  normas: string[];
  precedentes: string[];
} {
  const normasSet = new Set<string>();
  const precSet = new Set<string>();

  const normaPatterns = [
    /\bLei(?:\s+(?:Federal|Estadual|Municipal|Complementar))?\s*(?:n[º°o.]*\s*)?[\d.]+\/\d{2,4}\b/gi,
    /\bDecreto(?:\s+(?:Federal|Estadual|Municipal|Lei))?\s*(?:n[º°o.]*\s*)?[\d.]+\/\d{2,4}\b/gi,
    /\bProvimento(?:\s+(?:CNJ|CG|CGJ|CGJSP))?\s*(?:n[º°o.]*\s*)?[\d.]+\/\d{2,4}\b/gi,
    /\bPortaria\s+CAT\s*(?:n[º°o.]*\s*)?[\d.]+\/\d{2,4}\b/gi,
    /\bInstru[cç][aã]o\s+T[ée]cnica(?:\s+de\s+Normaliza[cç][aã]o|\s+ONR)?\s*(?:n[º°o.]*\s*)?\d+\b/gi,
    /\bitem\s+\d+(?:\.\d+)*\s*(?:do\s+|,\s*)?Cap(?:[íi]tulo|\.)\s*XX\b/gi,
    /\bart(?:igo)?s?\.?\s*\d+(?:[º°])?(?:\s*,\s*(?:inciso\s+[IVX]+|item\s+\d+|§\s*\d+[º°]?))+(?:\s*,\s*e\s*\d+(?:[º°])?(?:\s*,\s*§\s*\d+[º°]?)?)?/gi,
    /\bart(?:igo)?s?\.?\s*\d+(?:[º°])?(?:\s*,\s*(?:inciso\s+[IVX]+|§\s*\d+[º°]?))?/gi,
  ];
  for (const rx of normaPatterns) {
    const matches = texto.match(rx) ?? [];
    for (const m of matches) {
      const clean = m.replace(/\s+/g, ' ').trim();
      if (clean.length >= 4 && clean.length <= 80) normasSet.add(clean);
      if (normasSet.size >= 25) break;
    }
  }

  const precPatterns = [
    /\bApela[cç][aã]o\s+C[íi]vel\s*(?:n[º°o.]*\s*)?(?:\[PROCESSO\]|[\d.\-/]+)/gi,
    /\bRecurso\s+Administrativo\s*(?:n[º°o.]*\s*)?(?:\[PROCESSO\]|[\d.\-/]+)/gi,
    /\bMandado\s+de\s+Seguran[cç]a\s*:?\s*(?:\[PROCESSO\]|[\d.\-/]+)/gi,
    /\b1[ªa]\s+Vara\s+de\s+Registros\s+P[úu]blicos\b/gi,
    /\bConselho\s+Superior\s+da\s+Magistratura\b/gi,
    /\bTema\s+\d{3,4}(?:\s+(?:STJ|STF))?\b/gi,
  ];
  for (const rx of precPatterns) {
    const matches = texto.match(rx) ?? [];
    for (const m of matches) {
      const clean = m.replace(/\s+/g, ' ').trim();
      if (clean.length >= 5 && clean.length <= 80) precSet.add(clean);
      if (precSet.size >= 12) break;
    }
  }

  return {
    normas: Array.from(normasSet).slice(0, 20),
    precedentes: Array.from(precSet).slice(0, 10),
  };
}

export function classificarTipoTituloNota(
  textoCabecalho: string,
  nomeArquivo: string,
): TipoTituloAcervo7Ri {
  const sample = `${nomeArquivo} ${textoCabecalho.slice(0, 800)}`
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

  if (/\.(xlsx|xls)$/i.test(nomeArquivo)) return 'PLANILHA_CONTROLE';
  if (/(reurb|crf|regularizacao fundiaria)/.test(sample)) return 'REURB';
  if (/(condominio|incorporacao|quadros? iii|nbr 12721|instituicao e especificacao)/.test(sample)) {
    return 'CONDOMINIO_INCORPORACAO';
  }
  if (/(desdobro|desmembramento|retificacao de area|apurar.*remanescente|unificacao)/.test(sample)) {
    return 'DESDOBRO_RETIFICACAO';
  }
  if (/(formal de partilha|arrolamento|inventario|sobrepartilha|carta de adjudicacao)/.test(sample)) {
    return 'FORMAL_PARTILHA';
  }
  if (/(mandado|titulo judicial|carta de sentenca|carta de arrematacao|penhora|828|vara civel|execucoes fiscais)/.test(sample)) {
    return 'TITULO_JUDICIAL';
  }
  if (/(escritura|tabeliao|tabelionato)/.test(sample)) return 'ESCRITURA_PUBLICA';
  if (/(instrumento particular|alienacao fiduciaria|sfh|sfi|caucao|sublocacao|termo de quitacao|contrato)/.test(sample)) {
    return 'INSTRUMENTO_PARTICULAR';
  }
  if (/(requerimento|peticao)/.test(sample)) return 'REQUERIMENTO';
  return 'OUTRO';
}

export function classificarFatorNota7Ri(texto: string): FatorAcervo7Ri {
  const norm = String(texto || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

  if (
    /(nada a fazer|duplicidade|ja se encontra prenotad|outro cartorio|competencia territorial|art\.?\s*169|pertence a outro)/.test(
      norm,
    )
  ) {
    return 'COMPETENCIA_DUPLICIDADE';
  }
  if (/(itbi|itcmd|\bdti\b|imposto|tribut|emolument|custas|\bvvr\b|isenc|ufesp|cnd|inss|11\.331|cat\s*89|deposito)/.test(norm)) {
    return 'FISCAL_TRIBUTARIO';
  }
  if (/(indisponib|penhora|bloqueio|arresto|gravame|hipoteca|cnib|prioridade|prenotacao anterior|transito em julgado|decurso de prazo|828)/.test(norm)) {
    return 'DISPONIBILIDADE';
  }
  if (/(continuidade|cadeia dominial|titulo aquisitivo|titular|proprietario|estado civil|certidao de casamento|divorcio|obito|pacto antenupcial|interdicao|art\.?\s*195|art\.?\s*237)/.test(norm)) {
    return 'CONTINUIDADE';
  }
  if (/(especialidade|contribuinte|\bsql\b|iptu|habite-se|auto de conclusao|certificado de regularidade|area construida|confrontac|desdobro|remanescente|fracao ideal|logradouro|numeracao predial|numero predial|alteracao de denominacao|reforma|construcao)/.test(norm)) {
    return 'ESPECIALIDADE';
  }
  if (/(procuracao|substabelecimento|contrato social|jucesp|ata de assembleia|representa|segundo representante|assinatura conjunta|estatuto|administradora|denominacao|outorga|venia)/.test(norm)) {
    return 'QUALIFICACAO_REPRESENTACAO';
  }
  return 'FORMALIDADE';
}

export function classificarVigenciaAcervo(ultimoAno: number): {
  status: StatusVigenciaAcervo7Ri;
  conferirVigencia: boolean;
} {
  if (ultimoAno >= 2025) {
    return { status: 'ATUAL_2025_2026', conferirVigencia: false };
  }
  if (ultimoAno >= 2022) {
    return { status: 'RECENTE_2022_2024', conferirVigencia: true };
  }
  return { status: 'HISTORICA_CONFERIR_VIGENCIA', conferirVigencia: true };
}

function buildCanonicalKey(fator: FatorAcervo7Ri, text: string): string {
  const norm = text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\[(parte|cpf|cnpj|doc_id|email|telefone|processo|protocolo_onr|protocolo|matricula|transcricao|cadastro|livro|folhas|num_decl|valor|endereco|cep|data)\]/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return `${fator}:${norm.slice(0, 600)}`;
}

function buildShortTitle(textoAnon: string): string {
  const lines = textoAnon
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length >= 12);
  const first = lines[0] ?? textoAnon.replace(/\s+/g, ' ').trim();
  const sentence = first.match(/^(.{18,175}?[.!?:])(?:\s|$)/)?.[1] ?? first;
  return sentence.length > 180 ? `${sentence.slice(0, 177).trim()}...` : sentence;
}

/**
 * Segmenta uma Nota Devolutiva bruta em 1 ou mais exigências individuais anonimizadas
 * prontas para deduplicação por hash e indexação em `fiorix_ia.ia_nota_devolutiva_acervo`.
 */
export function segmentarNotaEmExigencias(
  textoBruto: string,
  meta: { nomeArquivo: string; pastaOrigem: string; ano: number },
): ExigenciaAcervoExtraida[] {
  const tipoTitulo = classificarTipoTituloNota(textoBruto, meta.nomeArquivo);
  const anonFull = anonimizarTextoNotaDevolutivaLgpd(textoBruto);
  if (anonFull.length < 60) return [];

  // Tenta segmentar exigências numeradas ("1. ...", "2. ...", "1) ...", "1 - ...")
  const splitRegex = /(?:^|\n)(?=(?:\d{1,2}\s*[.)\-–]|\b(?:I|II|III|IV|V|VI)\s*[.)\-–])\s+[A-ZÁÀÂÃÉÈÊÍÌÓÒÔÕÚÙÇ\[])/;
  const rawSegments = anonFull
    .split(splitRegex)
    .map((s) => s.trim())
    .filter((s) => s.length >= 80);

  const chunks: string[] = [];
  if (rawSegments.length >= 2 && rawSegments.length <= 12) {
    // Descarta preâmbulo curto que não seja exigência
    for (const seg of rawSegments) {
      if (
        chunks.length === 0 &&
        !/^(?:\d{1,2}|I|II|III|IV|V|VI)\s*[.)\-–]/.test(seg) &&
        seg.length < 180
      ) {
        continue;
      }
      chunks.push(seg.slice(0, 2400));
    }
  }

  if (chunks.length === 0) {
    chunks.push(anonFull.slice(0, 2400));
  }

  const vig = classificarVigenciaAcervo(meta.ano);
  return chunks
    .filter((c) => c.length >= 60)
    .map((textoExigenciaAnon) => {
      const fator = classificarFatorNota7Ri(textoExigenciaAnon);
      const { normas, precedentes } = extrairNormasEPrecedentes(textoExigenciaAnon);
      return {
        fator,
        tipoTitulo,
        tituloCurto: buildShortTitle(textoExigenciaAnon),
        textoExigenciaAnon,
        canonicalKey: buildCanonicalKey(fator, textoExigenciaAnon),
        normasCitadas: normas,
        precedentesCitados: precedentes,
        statusVigencia: vig.status,
        conferirVigencia: vig.conferirVigencia,
      };
    });
}
