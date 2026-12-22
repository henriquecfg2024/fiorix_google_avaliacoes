/**
 * Schemas Zod de validação de entrada para todo o módulo Aprenda Mais (SPEC §7).
 */
import { z } from 'zod';

export const MAX_MONEY_CENTS = 10_000_000_000n; // R$ 100.000.000,00

export const APRENDA_MAIS_ALLOWLIST_HOSTS = [
  'www.planalto.gov.br',
  'planalto.gov.br',
  'legis.senado.leg.br',
  'www25.senado.leg.br',
  'www.camara.leg.br',
  'www2.camara.leg.br',
  'normas.receita.fazenda.gov.br',
  'www.gov.br',
  'gov.br',
  'www.in.gov.br',
  'in.gov.br',
  'www.al.sp.gov.br',
  'al.sp.gov.br',
  'www.tjsp.jus.br',
  'esaj.tjsp.jus.br',
  'dje.tjsp.jus.br',
  'atos.cnj.jus.br',
  'www.cnj.jus.br',
  'cnj.jus.br',
  'www.stf.jus.br',
  'portal.stf.jus.br',
  'www.stj.jus.br',
  'processo.stj.jus.br',
  'www.anoregsp.org.br',
  'anoregsp.org.br',
  'www.anoreg.org.br',
  'anoreg.org.br',
  'www.arisp.com.br',
  'arisp.com.br',
  'www.onr.org.br',
  'onr.org.br',
  'registradores.onr.org.br',
  'www.irib.org.br',
  'irib.org.br',
  'www.cnbsp.org.br',
  'cnbsp.org.br',
  'www.arpensp.org.br',
  'arpensp.org.br',
  'legislacao.prefeitura.sp.gov.br',
  'www.prefeitura.sp.gov.br',
  'capital.sp.gov.br',
  'legislacao.fazenda.sp.gov.br',
  'portal.fazenda.sp.gov.br',
  'www.nfse.gov.br',
  'nfse.gov.br',
  'www.producaorestrita.nfse.gov.br',
] as const;

export const TEMA_CATEGORIAS = [
  'FISCAL',
  'REGISTRAL',
  'NORMATIVO_CNJ_CGJ',
  'TECNOLOGIA',
  'LGPD_SEGURANCA',
  'ATENDIMENTO',
  'GESTAO_PESSOAS',
  'OUTRO',
] as const;

export const TEMA_IMPACTOS = ['ALTO', 'MEDIO', 'BAIXO'] as const;

export const TEMA_STATUSES = ['RASCUNHO', 'EM_REVISAO', 'PUBLICADO', 'ARQUIVADO'] as const;

export const NORMA_TIPOS = [
  'EC',
  'LC',
  'RESOLUCAO_SENADO',
  'IN_RFB',
  'PORTARIA_RFB',
  'RESOLUCAO_CGIBS',
  'NT_NFSE',
  'LEI_SP',
  'LEI_MUNICIPAL_SP',
  'PROVIMENTO_CGJSP',
  'PROVIMENTO_CNJ',
  'COMUNICADO_ANOREG',
  'COMUNICADO_ARISP',
  'COMUNICADO_CGJSP',
  'ITN_ONR',
  'DECISAO_STF_STJ',
  'OUTRO',
] as const;

export const NORMA_STATUSES = ['A_VALIDAR', 'VALIDADO', 'REVOGADO'] as const;

export const slugSchema = z
  .string()
  .trim()
  .regex(/^[a-z0-9-]{3,80}$/, 'Slug deve ter 3 a 80 caracteres (a-z, 0-9 e hífen).');

/**
 * Converte string monetária pt-BR ou US (`1.234,56`, `1234,56`, `1234.56`, `R$ 5.000,00`)
 * em centavos `bigint`, rejeitando fórmulas, texto arbitrário e valores > R$ 100 mi.
 */
export function parseMoneyInputToCents(raw: string): bigint | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim().replace(/^R\$\s*/i, '').replace(/\s+/g, '');
  if (!cleaned) return null;

  let intPart = '';
  let decPart = '';
  if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(cleaned) || /^\d{1,9}(,\d{1,2})?$/.test(cleaned)) {
    const parts = cleaned.replace(/\./g, '').split(',');
    intPart = parts[0] ?? '';
    decPart = parts[1] ?? '';
  } else if (/^\d{1,9}\.\d{1,2}$/.test(cleaned)) {
    const parts = cleaned.split('.');
    intPart = parts[0] ?? '';
    decPart = parts[1] ?? '';
  } else {
    return null;
  }

  if (intPart.length > 9) return null;
  const cents = BigInt(intPart) * 100n + BigInt((decPart + '00').slice(0, 2));
  if (cents < 0n || cents > MAX_MONEY_CENTS) return null;
  return cents;
}

/**
 * Converte percentual (`0` a `100`, até 4 casas decimais) em ppm (`1% = 10_000`).
 */
export function parsePercentInputToPpm(raw: string): number | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim().replace(/%$/, '').trim();
  if (!/^\d{1,3}([.,]\d{1,4})?$/.test(cleaned)) return null;
  const [intPart = '0', decPart = ''] = cleaned.split(/[.,]/);
  const ppm = Number(intPart) * 10_000 + Number((decPart + '0000').slice(0, 4));
  if (!Number.isSafeInteger(ppm) || ppm < 0 || ppm > 1_000_000) return null;
  return ppm;
}

export const moneyStringSchema = z
  .string()
  .trim()
  .max(24)
  .refine((v) => parseMoneyInputToCents(v) !== null, {
    message: 'Valor monetário inválido (máx. R$ 100.000.000,00, até 2 casas decimais).',
  });

export const percentStringSchema = z
  .string()
  .trim()
  .max(12)
  .refine((v) => parsePercentInputToPpm(v) !== null, {
    message: 'Percentual inválido (0 a 100%, até 4 casas decimais).',
  });

export function isAllowedOfficialHttpsUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    return (APRENDA_MAIS_ALLOWLIST_HOSTS as readonly string[]).includes(
      parsed.hostname.toLowerCase()
    );
  } catch {
    return false;
  }
}

export const officialHttpsUrlSchema = z
  .string()
  .trim()
  .url('URL inválida.')
  .max(1000, 'URL excede o limite de 1000 caracteres.')
  .superRefine((v, ctx) => {
    let parsed: URL;
    try {
      parsed = new URL(v);
    } catch {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'URL inválida.',
      });
      return;
    }
    if (parsed.protocol !== 'https:') {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'URL deve usar protocolo HTTPS.',
      });
      return;
    }
    const hostname = parsed.hostname.toLowerCase();
    if (!(APRENDA_MAIS_ALLOWLIST_HOSTS as readonly string[]).includes(hostname)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `Domínio "${hostname}" não está na allowlist oficial HTTPS.`,
      });
    }
  });

export const moduloInputSchema = z.object({
  chave: z.string().trim().regex(/^[A-Z0-9_-]{2,20}$/),
  ordem: z.number().int().min(1).max(100),
  titulo: z.string().trim().min(3).max(160),
  conteudoMd: z.string().trim().min(10).max(50_000),
});

export const faqInputSchema = z.object({
  slug: slugSchema,
  pergunta: z.string().trim().min(5).max(300),
  palavrasChave: z.array(z.string().trim().min(2).max(50)).min(1).max(20),
  resumoPratico: z.array(z.string().trim().min(5).max(600)).min(1).max(12),
  normaIds: z.array(z.string().trim().min(1).max(80)).max(20),
  exemploTipo: z.string().trim().max(60).nullable().optional(),
});

export const createOrUpdateTemaSchema = z.object({
  id: z.string().trim().min(1).optional(),
  slug: slugSchema,
  titulo: z.string().trim().min(5).max(200),
  resumo: z.string().trim().min(10).max(2000),
  categoria: z.enum(TEMA_CATEGORIAS),
  impacto: z.enum(TEMA_IMPACTOS),
  departamentoIds: z.array(z.string().uuid('ID de departamento inválido.')).max(50),
  dataEfeito: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional(),
  exigeCiencia: z.boolean().default(true),
  ferramentas: z.array(z.string().trim().min(2).max(80)).max(10),
  destaques: z.array(z.string().trim().min(3).max(400)).max(12),
  modulos: z.array(moduloInputSchema).min(1).max(20),
  faqs: z.array(faqInputSchema).max(30).default([]),
  normaVinculos: z
    .array(
      z.object({
        normaId: z.string().trim().min(1),
        modulosChave: z.array(z.string().trim().min(1)).max(20),
      })
    )
    .max(50)
    .default([]),
});

export const workflowActionSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('SUBMIT_REVIEW'),
    temaId: z.string().trim().min(1),
  }),
  z.object({
    action: z.literal('APPROVE_REVIEW'),
    temaId: z.string().trim().min(1),
  }),
  z.object({
    action: z.literal('REJECT_REVIEW'),
    temaId: z.string().trim().min(1),
    motivo: z.string().trim().min(5).max(500),
  }),
  z.object({
    action: z.literal('PUBLISH'),
    temaId: z.string().trim().min(1),
  }),
  z.object({
    action: z.literal('ARCHIVE'),
    temaId: z.string().trim().min(1),
  }),
  z.object({
    action: z.literal('RESEND_AGENDA'),
    temaId: z.string().trim().min(1),
  }),
]);

export const cienciaActionSchema = z.object({
  temaId: z.string().trim().min(1),
  action: z.enum(['VIEW', 'CONFIRM']),
  scrollPercent: z.number().int().min(0).max(100).optional(),
});

export const createNormaSchema = z.object({
  tipo: z.enum(NORMA_TIPOS),
  numero: z.string().trim().regex(/^[\w./ -]{1,30}$/, 'Número de norma inválido.'),
  ano: z.number().int().min(1940).max(2100),
  orgao: z.string().trim().min(2).max(100),
  esfera: z.enum(['FEDERAL', 'ESTADUAL', 'MUNICIPAL', 'CORREGEDORIA', 'CNJ']),
  titulo: z.string().trim().min(5).max(250),
  ementa: z.string().trim().min(10).max(2000),
  dataPublicacao: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional(),
  fonteUrl: officialHttpsUrlSchema,
  textoIntegral: z.string().max(500_000).default(''),
});

export const updateNormaSchema = createNormaSchema.extend({
  id: z.string().trim().min(1, 'ID da norma obrigatório.'),
  status: z.enum(NORMA_STATUSES).optional(),
  textoIntegral: z.string().max(500_000).optional(),
});

export const validateNormaSchema = z.object({
  normaId: z.string().trim().min(1),
  status: z.enum(NORMA_STATUSES),
});

export const assistentePerguntaSchema = z.object({
  temaId: z.string().trim().min(1).optional(),
  pergunta: z.string().trim().min(3).max(500),
});

export const simulacaoInputSchema = z.object({
  totalStr: moneyStringSchema,
  oficialStr: moneyStringSchema.optional(),
  municipioStr: moneyStringSchema.optional(),
  percentOficialStr: percentStringSchema.optional(),
  rateioModo: z.enum(['ESTIMATIVA', 'POR_COLUNA']),
  baseCenario: z.enum(['TABELA_SP_EXCETO_MUNICIPIO', 'LIQUIDA', 'BRUTA']),
  cobrancaModo: z.enum(['POR_FORA', 'ABSORVIDO']),
  roundingMode: z.enum(['LEI_SP_11331_3A_CASA', 'ROUND_HALF_UP']).default('LEI_SP_11331_3A_CASA'),
  creditoModo: z.enum(['COMPRAS', 'APROPRIADO']),
  creditoStr: moneyStringSchema,
  competencia: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).default('2027-01-01'),
});

export const exportCsvSchema = z.object({
  tipo: z.enum(['SIMULACAO', 'CIENCIA_TEMA']),
  temaId: z.string().trim().min(1).optional(),
  rows: z.array(z.array(z.string().max(500)).min(1).max(20)).max(500).optional(),
});
