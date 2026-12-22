/**
 * Motor puro e determinístico de descoberta, saneamento e conciliação de matrículas LV2 (7º RI/SP)
 * para TODAS as prenotações da Mesa de Qualificação Registral.
 *
 * Camadas de precedência:
 *  1. Vínculo oficial do WebRI (`tblWRITitulosReal` / `tblWRIAtosTitulos` + `tblWRIReal`, Livro 2)
 *  2. SiplanIA (`recepcao_processo_matriculas` + JSON estruturado) saneado contra truncamento/OCR ruim
 *  3. SQL municipal SP (11 dígitos) -> `dbo.tblWRIImovel` -> `dbo.tblWRIReal` (regra anti-área-maior: 1..3 mats)
 *  4. Texto OCR / PDF do título validado contra existência real em `tblWRIReal` (rejeita RCPN 32 dígitos e outros cartórios)
 */

export type OrigemMatriculaConciliada =
  | 'webri+siplania'
  | 'webri_vinculo'
  | 'webri_ato'
  | 'siplania_rpm'
  | 'siplania_estruturado'
  | 'webri_sql'
  | 'ocr_titulo_webri'
  | 'pdf_titulo_webri';

export interface MatriculaExtraidaTexto {
  matricula: number;
  confianca: 'ALTA' | 'MEDIA';
  motivo: string;
  ehRegistroAnterior: boolean;
}

export interface MatriculaDescartadaOcr {
  matricula: number;
  motivo: string;
}

export interface MatriculaConciliada {
  matricula: number;
  numeroMatricula: string;
  origem: OrigemMatriculaConciliada;
}

export interface ResultadoConciliacaoMatriculas {
  matriculas: MatriculaConciliada[];
  descartadasOcr: MatriculaDescartadaOcr[];
}

const MAX_MATRICULA_LV2 = 2_000_000;

/**
 * Normaliza qualquer representação de matrícula do Livro 2 do 7º RI/SP para inteiro positivo.
 * Rejeita CNJ de 32 dígitos (RCPN), CPF/CNPJ/SQL de 11–14 dígitos (quando não for CNM 124594.2.*)
 * e valores fora de 1..2.000.000.
 */
export function normalizarNumeroMatriculaLv2(raw: unknown): number | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw)) return null;
    const t = Math.trunc(raw);
    return t > 0 && t <= MAX_MATRICULA_LV2 ? t : null;
  }

  const s = String(raw).trim();
  if (!s) return null;

  // CNM do 7º RI/SP (CNS 124594, Livro 2)
  const cnmMatch = s.match(/124594\s*\.?\s*2\s*\.?\s*0*(\d{1,7})\s*-\s*\d{2}/);
  if (cnmMatch) {
    const n = Number.parseInt(cnmMatch[1], 10);
    return Number.isInteger(n) && n > 0 && n <= MAX_MATRICULA_LV2 ? n : null;
  }

  // Rejeita CNJ de 32 dígitos de Registro Civil (ex.: "111286 01 55 2019 4 00077 244 0019182-53")
  if (/\b\d{6}\s+\d{2}[,\s]+\d{2}\s+(?:19|20)\d{2}\b/.test(s)) {
    return null;
  }

  // Remove prefixos comuns ("Mat.", "Matrícula nº", "LV2")
  const semPrefixo = s
    .replace(/^(?:matr[ií]cula|mat\.?|lv\.?\s*2|livro\s*2)\s*(?:sob\s+o?\s*)?(?:n[°ºo\.\s]*|n[uú]mero\s*)?/i, '')
    .trim();

  // Extrai somente dígitos (preservando ponto de milhar como "42.212" -> "42212")
  const matchNum = semPrefixo.match(/^(\d{1,3}(?:\.\d{3})+|\d{1,7})(?:\s*[-/]\s*[A-Za-z0-9]{1,3})?$/);
  if (!matchNum) {
    // Fallback controlado: string só com dígitos/pontos/espaços e comprimento compatível
    const onlyDigits = semPrefixo.replace(/\D+/g, '');
    if (!onlyDigits || onlyDigits.length > 7) return null;
    if (/[a-zA-Z]{3,}/.test(semPrefixo)) return null;
    const n = Number.parseInt(onlyDigits, 10);
    return Number.isInteger(n) && n > 0 && n <= MAX_MATRICULA_LV2 ? n : null;
  }

  const digits = matchNum[1].replace(/\D+/g, '');
  if (!digits || digits.length > 7) return null;
  const n = Number.parseInt(digits, 10);
  return Number.isInteger(n) && n > 0 && n <= MAX_MATRICULA_LV2 ? n : null;
}

function safeParseJsonObject(raw: unknown): Record<string, unknown> | null {
  if (!raw) return null;
  if (typeof raw === 'object' && !Array.isArray(raw)) {
    return raw as Record<string, unknown>;
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed || !trimmed.startsWith('{')) return null;
    try {
      const parsed: unknown = JSON.parse(trimmed);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : null;
    } catch {
      return null;
    }
  }
  return null;
}

/**
 * Extrai números de matrícula de fontes estruturadas do SiplanIA
 * (`resumo_escritura_json.Imoveis[].Matricula`, `.Matriculas[]`, `exame_matricula_referencia`,
 * `vvr_resultados[].matricula` e `ato_processo_json.matricula`).
 */
export function extrairMatriculasDeJsonEstruturado(params: {
  resumoEscrituraJson?: unknown;
  exameMatRefs?: ReadonlyArray<string | null | undefined>;
  vvrResultados?: ReadonlyArray<{ matricula?: string | null | undefined }>;
  atos?: ReadonlyArray<{ matriculaRef?: unknown }>;
}): number[] {
  const out = new Set<number>();
  const add = (raw: unknown) => {
    const n = normalizarNumeroMatriculaLv2(raw);
    if (n !== null) out.add(n);
  };

  const resumo = safeParseJsonObject(params.resumoEscrituraJson);
  if (resumo) {
    if (Array.isArray(resumo.Imoveis)) {
      for (const im of resumo.Imoveis) {
        if (!im || typeof im !== 'object' || Array.isArray(im)) continue;
        const obj = im as Record<string, unknown>;
        add(obj.Matricula ?? obj.matricula);
      }
    }
    if (Array.isArray(resumo.Matriculas)) {
      for (const item of resumo.Matriculas) {
        if (item && typeof item === 'object' && !Array.isArray(item)) {
          const obj = item as Record<string, unknown>;
          add(obj.Numero ?? obj.numero ?? obj.Matricula ?? obj.matricula);
        } else {
          add(item);
        }
      }
    }
  }

  for (const ref of params.exameMatRefs ?? []) add(ref);
  for (const vvr of params.vvrResultados ?? []) add(vvr.matricula);
  for (const ato of params.atos ?? []) {
    const mRef = ato.matriculaRef;
    if (mRef && typeof mRef === 'object' && !Array.isArray(mRef)) {
      const obj = mRef as Record<string, unknown>;
      add(obj.Numero ?? obj.numero ?? obj.Matricula ?? obj.matricula ?? obj.NumeroMatricula);
    } else {
      add(mRef);
    }
  }

  return Array.from(out);
}

/**
 * Normaliza SQL municipal de São Paulo para 11 dígitos (ex.: `029.023.0048-4` -> `02902300484`).
 */
export function normalizarSqlSp11(raw: unknown): string | null {
  if (raw === null || raw === undefined) return null;
  const digits = String(raw).replace(/\D+/g, '');
  if (digits.length === 11 && digits !== '00000000000') return digits;
  return null;
}

export function formatarSqlSpMascara(sql11: string): string {
  const d = sql11.replace(/\D+/g, '');
  if (d.length !== 11) return sql11;
  return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 10)}-${d.slice(10, 11)}`;
}

/**
 * Extrai contribuintes municipais SQL (11 dígitos SP) do resumo estruturado, VVR e textos OCR.
 */
export function extrairSqlsDeDossie(params: {
  resumoEscrituraJson?: unknown;
  vvrResultados?: ReadonlyArray<{ numeroContribuinte?: string | null | undefined }>;
  textosOcr?: ReadonlyArray<string>;
}): string[] {
  const out = new Set<string>();
  const add = (raw: unknown) => {
    if (out.size >= 10) return;
    const s = normalizarSqlSp11(raw);
    if (s) out.add(s);
  };

  const resumo = safeParseJsonObject(params.resumoEscrituraJson);
  if (resumo && Array.isArray(resumo.Imoveis)) {
    for (const im of resumo.Imoveis) {
      if (!im || typeof im !== 'object' || Array.isArray(im)) continue;
      const obj = im as Record<string, unknown>;
      add(obj.NumerContribuinte ?? obj.NumeroContribuinte ?? obj.numeroContribuinte ?? obj.Contribuinte);
    }
  }

  for (const vvr of params.vvrResultados ?? []) add(vvr.numeroContribuinte);

  const sqlRegex = /\b(\d{3}\.\d{3}\.\d{4}[-.]\d)\b/g;
  for (const txt of params.textosOcr ?? []) {
    if (!txt || out.size >= 10) break;
    let m: RegExpExecArray | null;
    sqlRegex.lastIndex = 0;
    while ((m = sqlRegex.exec(txt)) !== null) {
      add(m[1]);
      if (out.size >= 10) break;
    }
  }

  return Array.from(out);
}

const REGEX_CNM_7RI = /\b124594\s*\.?\s*2\s*\.?\s*0*(\d{1,7})\s*-\s*\d{2}\b/g;
const REGEX_CNM_OUTRO_CARTORIO = /\b(?!124594\b)(\d{6})\s*\.?\s*2\s*\.?\s*0*(\d{1,7})\s*-\s*\d{2}\b/g;
const REGEX_MATRICULA_BLOCO =
  /matr[ií]cula(?:s)?(?:\s+imobili[aá]ria(?:s)?)?(?:\s+sob\s+o?s?)?(?:\s+de)?\s*(?:n[°ºo\.\s]*s?\.?|n[uú]mero)?\s*[:.]?\s*((?:\d{1,3}(?:\.\d{3})+|\d{3,6})(?:\s*(?:,|;|\be\b|-|–)\s*(?:\d{1,3}(?:\.\d{3})+|\d{3,6}))*)/gi;

const REGEX_RCPN_CONTINUACAO = /^\s*\d{2}[,\s]+\d{2}\s+(?:19|20)\d{2}\b/;
const REGEX_RCPN_CONTEXTO_ANTES = /certid[aã]o\s+de\s+(?:nascimento|casamento|[oó]bito|registro\s+civil)/i;

const REGEX_7RI_EXPLICITO =
  /(?:7[°ºo]\s*|s[eé]timo\s+)(?:oficial|cart[oó]rio|of[ií]cio|circunscri[cç][aã]o)?\s*(?:-\s*)?(?:de\s+)?registro\s+(?:de\s+)?im[oó]veis|7[°ºo]\s*r\.?\s*i\.?(?:\s*(?:da\s+capital|de\s+s[aã]o\s+paulo|\/sp))?/i;

const REGEX_OUTRO_OFICIAL_RI =
  /\b(?:[1-689]|1[0-8])[°ºo]\s*(?:oficial|cart[oó]rio|of[ií]cio|circunscri[cç][aã]o)\s+(?:de\s+)?registro\s+(?:de\s+)?im[oó]veis|\b(?:primeiro|segundo|terceiro|quarto|quinto|sexto|oitavo|nono|d[eé]cimo(?:\s+\w+)?)\s+(?:oficial|cart[oó]rio|of[ií]cio|circunscri[cç][aã]o)\s+(?:de\s+)?registro\s+(?:de\s+)?im[oó]veis/i;

const REGEX_RI_OUTRA_COMARCA =
  /registro\s+(?:de\s+)?im[oó]veis\s+(?:da\s+[a-záéíóúâêôãõç]+\s+circunscri[cç][aã]o(?:\s+imobili[aá]ria)?\s+d[eoa]\s+|da\s+comarca\s+d[eoa]\s+|d[eoa]\s+)(?!s[aã]o\s+paulo\b|capital\b|7[°ºo]\b|s[eé]timo\b)([a-záéíóúâêôãõç]{3,})/i;

const REGEX_OUTRA_UF =
  /(?:\/|\s-\s)(?:AC|AL|AP|AM|BA|CE|DF|ES|GO|MA|MT|MS|MG|PA|PB|PR|PE|PI|RJ|RN|RS|RO|RR|SC|SE|TO)\b/;

const REGEX_REGISTRO_ANTERIOR =
  /registro\s+anterior|oriund[oa]\s+da|destacad[oa]\s+da|desmembrad[oa]\s+da|matr[ií]cula[- ]m[aã]e|transcri[cç][aã]o\s+n/i;

function parseListaNumeros(bloco: string): number[] {
  const tokens = bloco.match(/\d{1,3}(?:\.\d{3})+|\d{3,6}/g) ?? [];
  const out: number[] = [];
  for (const tok of tokens) {
    // Evita anos (1900..2099) quando aparecerem sozinhos sem ponto de milhar
    const hasDot = tok.includes('.');
    const n = Number.parseInt(tok.replace(/\D+/g, ''), 10);
    if (!Number.isInteger(n) || n <= 0 || n > MAX_MATRICULA_LV2) continue;
    if (!hasDot && n >= 1900 && n <= 2099) continue;
    out.push(n);
  }
  return out;
}

/**
 * Extrai números de matrícula do 7º RI/SP a partir de texto OCR ou PDF de um título,
 * rejeitando matrículas de 32 dígitos de Registro Civil (nascimento/casamento/óbito),
 * outros Oficiais de RI e imóveis de outras comarcas/UFs.
 *
 * Não descarta quando o TABELIÃO é de outra cidade de SP (ex.: 5º Tabelião de Santo André)
 * lavrando ato sobre imóvel da matrícula do 7º RI de São Paulo/SP.
 */
export function extrairMatriculas7RiDeTexto(texto: string): MatriculaExtraidaTexto[] {
  if (!texto || texto.length < 6) return [];

  const encontrados = new Map<number, MatriculaExtraidaTexto & { ordem: number }>();
  const rejeitadasOutroCartorio = new Set<number>();
  const confirmadas7RiCnm = new Set<number>();
  let ordemSeq = 0;

  const registrar = (item: MatriculaExtraidaTexto) => {
    const prev = encontrados.get(item.matricula);
    if (!prev) {
      encontrados.set(item.matricula, { ...item, ordem: ordemSeq++ });
      return;
    }
    // Promove se a nova ocorrência for melhor (não anterior ou maior confiança)
    if (
      (prev.ehRegistroAnterior && !item.ehRegistroAnterior) ||
      (prev.ehRegistroAnterior === item.ehRegistroAnterior &&
        prev.confianca === 'MEDIA' &&
        item.confianca === 'ALTA')
    ) {
      encontrados.set(item.matricula, { ...item, ordem: prev.ordem });
    }
  };

  // 0) CNMs de OUTROS cartórios (CNS != 124594) -> marca número como rejeitado em todo o texto
  REGEX_CNM_OUTRO_CARTORIO.lastIndex = 0;
  let outroCnmMatch: RegExpExecArray | null;
  while ((outroCnmMatch = REGEX_CNM_OUTRO_CARTORIO.exec(texto)) !== null) {
    const n = Number.parseInt(outroCnmMatch[2], 10);
    if (Number.isInteger(n) && n > 0 && n <= MAX_MATRICULA_LV2) {
      rejeitadasOutroCartorio.add(n);
    }
  }

  // 1) CNM explícito do 7º RI/SP (CNS 124594.2.*)
  REGEX_CNM_7RI.lastIndex = 0;
  let cnmMatch: RegExpExecArray | null;
  while ((cnmMatch = REGEX_CNM_7RI.exec(texto)) !== null) {
    const n = Number.parseInt(cnmMatch[1], 10);
    if (Number.isInteger(n) && n > 0 && n <= MAX_MATRICULA_LV2) {
      confirmadas7RiCnm.add(n);
      registrar({
        matricula: n,
        confianca: 'ALTA',
        motivo: 'CNM do 7º RI/SP (124594.2.*)',
        ehRegistroAnterior: false,
      });
    }
  }

  // 2) Padrão textual "matrícula nº 42.212..."
  REGEX_MATRICULA_BLOCO.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = REGEX_MATRICULA_BLOCO.exec(texto)) !== null) {
    const startIdx = m.index;
    const endIdx = startIdx + m[0].length;
    const blocoNum = m[1] || '';

    const tailImediato = texto.slice(endIdx, endIdx + 32);
    const antes90 = texto.slice(Math.max(0, startIdx - 90), startIdx);

    // Bloqueio 1: Registro Civil (CNJ 32 dígitos)
    if (REGEX_RCPN_CONTINUACAO.test(tailImediato) || REGEX_RCPN_CONTEXTO_ANTES.test(antes90)) {
      continue;
    }

    const janelaAntes = texto.slice(Math.max(0, startIdx - 120), startIdx);
    const janelaDepois = texto.slice(endIdx, Math.min(texto.length, endIdx + 160));
    const janelaAmpla = texto.slice(
      Math.max(0, startIdx - 140),
      Math.min(texto.length, endIdx + 180),
    );

    const nums = parseListaNumeros(blocoNum);
    const temOutraComarcaOuUf =
      REGEX_OUTRO_OFICIAL_RI.test(janelaDepois) ||
      REGEX_OUTRO_OFICIAL_RI.test(janelaAntes.slice(-60)) ||
      REGEX_RI_OUTRA_COMARCA.test(janelaDepois) ||
      REGEX_OUTRA_UF.test(janelaDepois) ||
      REGEX_OUTRA_UF.test(janelaAmpla);

    const cita7RiSp =
      !temOutraComarcaOuUf &&
      (REGEX_7RI_EXPLICITO.test(janelaDepois) || REGEX_7RI_EXPLICITO.test(janelaAntes.slice(-40)));

    // Bloqueio 2: Outro cartório / outra comarca / outra UF (inclui "Sétimo Ofício de Cuiabá/MT")
    if (temOutraComarcaOuUf && !cita7RiSp) {
      for (const num of nums) {
        if (!confirmadas7RiCnm.has(num)) {
          rejeitadasOutroCartorio.add(num);
        }
      }
      continue;
    }

    const antes80 = texto.slice(Math.max(0, startIdx - 80), startIdx);
    const ehRegistroAnterior = REGEX_REGISTRO_ANTERIOR.test(antes80);

    for (const num of nums) {
      registrar({
        matricula: num,
        confianca: cita7RiSp ? 'ALTA' : 'MEDIA',
        motivo: cita7RiSp
          ? 'Citada expressamente no 7º Oficial de Registro de Imóveis de São Paulo'
          : 'Citada no texto do título sem menção a outro cartório',
        ehRegistroAnterior,
      });
    }
  }

  const all = Array.from(encontrados.values()).filter(
    (x) => confirmadas7RiCnm.has(x.matricula) || !rejeitadasOutroCartorio.has(x.matricula),
  );
  const naoAnteriores = all.filter((x) => !x.ehRegistroAnterior);
  const selecionados = naoAnteriores.length > 0 ? naoAnteriores : all;

  selecionados.sort((a, b) => {
    if (a.ehRegistroAnterior !== b.ehRegistroAnterior) {
      return a.ehRegistroAnterior ? 1 : -1;
    }
    if (a.confianca !== b.confianca) {
      return a.confianca === 'ALTA' ? -1 : 1;
    }
    return a.ordem - b.ordem;
  });

  return selecionados.map(({ matricula, confianca, motivo, ehRegistroAnterior }) => ({
    matricula,
    confianca,
    motivo,
    ehRegistroAnterior,
  }));
}

function distanciaHammingIgualLen(a: string, b: string): number {
  if (a.length !== b.length) return Number.POSITIVE_INFINITY;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) diff += 1;
  }
  return diff;
}

/**
 * Concilia as matrículas de uma prenotação combinando WebRI (autoridade máxima),
 * SiplanIA (com saneamento de truncamento/OCR), SQL municipal e texto do título.
 */
export function conciliarMatriculasProtocolo(params: {
  webriVinculo: ReadonlyArray<number>;
  webriAtos?: ReadonlyArray<number>;
  siplaniaRpm?: ReadonlyArray<{
    matricula: number;
    origem?: string | null;
    temGemeo?: boolean;
  }>;
  siplaniaEstruturado?: ReadonlyArray<number>;
  webriPorSql?: ReadonlyArray<number>;
  textoValidadoWebri?: ReadonlyArray<{
    matricula: number;
    origem: 'ocr_titulo_webri' | 'pdf_titulo_webri';
  }>;
  matriculasExistentesWebriLv2?: ReadonlySet<number>;
}): ResultadoConciliacaoMatriculas {
  const webriVinculoSet = new Set(
    params.webriVinculo.filter((n) => Number.isInteger(n) && n > 0 && n <= MAX_MATRICULA_LV2),
  );
  const webriAtosSet = new Set(
    (params.webriAtos ?? []).filter((n) => Number.isInteger(n) && n > 0 && n <= MAX_MATRICULA_LV2),
  );
  const webriTodos = Array.from(new Set([...webriVinculoSet, ...webriAtosSet]));

  const rpmEntries = (params.siplaniaRpm ?? []).filter(
    (r) => Number.isInteger(r.matricula) && r.matricula > 0 && r.matricula <= MAX_MATRICULA_LV2,
  );
  const rpmSet = new Set(rpmEntries.map((r) => r.matricula));
  const rpmTemGemeo = new Map<number, boolean>();
  for (const r of rpmEntries) {
    if (r.temGemeo) rpmTemGemeo.set(r.matricula, true);
  }

  const estruturadoList = Array.from(
    new Set(
      (params.siplaniaEstruturado ?? []).filter(
        (n) => Number.isInteger(n) && n > 0 && n <= MAX_MATRICULA_LV2,
      ),
    ),
  );

  const existentes = params.matriculasExistentesWebriLv2;
  const descartadasOcr: MatriculaDescartadaOcr[] = [];
  const adicionadas = new Set<number>();
  const matriculas: MatriculaConciliada[] = [];

  const push = (matricula: number, origem: OrigemMatriculaConciliada) => {
    if (adicionadas.has(matricula)) return;
    adicionadas.add(matricula);
    matriculas.push({
      matricula,
      numeroMatricula: String(matricula),
      origem,
    });
  };

  // Camada 1: WebRI oficial (autoridade primária)
  if (webriTodos.length > 0) {
    for (const mat of webriTodos) {
      if (rpmSet.has(mat)) {
        push(mat, 'webri+siplania');
      } else if (webriVinculoSet.has(mat)) {
        push(mat, 'webri_vinculo');
      } else {
        push(mat, 'webri_ato');
      }
    }

    // Saneamento de extras vindos do SiplanIA quando o WebRI já possui matrícula(s)
    const webriStrs = webriTodos.map(String);
    const candidatosExtra = Array.from(
      new Set([...rpmEntries.map((r) => r.matricula), ...estruturadoList]),
    ).filter((n) => !adicionadas.has(n));

    for (const cand of candidatosExtra) {
      const candStr = String(cand);

      const prefixoDe = webriStrs.find((w) => w.length > candStr.length && w.startsWith(candStr));
      if (prefixoDe) {
        descartadasOcr.push({ matricula: cand, motivo: `truncamento de ${prefixoDe}` });
        continue;
      }

      const typoDe =
        candStr.length >= 4
          ? webriStrs.find((w) => w.length === candStr.length && distanciaHammingIgualLen(w, candStr) === 1)
          : undefined;
      if (typoDe) {
        descartadasOcr.push({ matricula: cand, motivo: `erro provável de OCR em vez de ${typoDe}` });
        continue;
      }

      if (cand < 1000 && !rpmTemGemeo.get(cand)) {
        descartadasOcr.push({ matricula: cand, motivo: 'número curto (< 1000) sem Gêmeo Digital' });
        continue;
      }

      if (existentes && !existentes.has(cand)) {
        descartadasOcr.push({ matricula: cand, motivo: 'inexistente no Livro 2 do WebRI' });
        continue;
      }

      push(cand, rpmSet.has(cand) ? 'siplania_rpm' : 'siplania_estruturado');
    }

    return { matriculas, descartadasOcr };
  }

  // Sem vínculo no WebRI -> Camada 2: SiplanIA (validado contra Livro 2 quando disponível)
  for (const r of rpmEntries) {
    if (existentes && !existentes.has(r.matricula)) {
      descartadasOcr.push({ matricula: r.matricula, motivo: 'inexistente no Livro 2 do WebRI' });
      continue;
    }
    push(r.matricula, 'siplania_rpm');
  }
  for (const mat of estruturadoList) {
    if (adicionadas.has(mat)) continue;
    if (existentes && !existentes.has(mat)) {
      descartadasOcr.push({ matricula: mat, motivo: 'inexistente no Livro 2 do WebRI' });
      continue;
    }
    push(mat, 'siplania_estruturado');
  }
  if (matriculas.length > 0) {
    return { matriculas, descartadasOcr };
  }

  // Camada 3: SQL municipal SP -> WebRI (tblWRIImovel)
  for (const mat of params.webriPorSql ?? []) {
    if (Number.isInteger(mat) && mat > 0 && mat <= MAX_MATRICULA_LV2) {
      push(mat, 'webri_sql');
    }
  }
  if (matriculas.length > 0) {
    return { matriculas, descartadasOcr };
  }

  // Camada 4: Texto OCR / PDF do título validado no WebRI
  for (const item of params.textoValidadoWebri ?? []) {
    if (!Number.isInteger(item.matricula) || item.matricula <= 0 || item.matricula > MAX_MATRICULA_LV2) {
      continue;
    }
    if (existentes && !existentes.has(item.matricula)) continue;
    push(item.matricula, item.origem);
  }

  return { matriculas, descartadasOcr };
}
