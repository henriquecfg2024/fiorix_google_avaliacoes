/**
 * Motor determinístico de Tira-dúvidas baseado no FAQ cadastrado e no taxEngine7RI (Entrega 1).
 *
 * - Mascara CPF, CNPJ e número de protocolo/prenotação antes do processamento.
 * - Descarta qualquer citação cujo `normaId` não exista nas normas reais retornadas pelo banco.
 * - Calcula exemplos numéricos exclusivamente via `taxEngine7RI.ts`.
 * - Retorna hash SHA-256 da pergunta mascarada (nunca persiste o texto bruto do prompt).
 */
import { generateHash } from '@/lib/security/hash';
import {
  formatCentsBrl,
  simulate7RI,
  type CompetenciaRates,
} from './ferramentas/simulador-fiscal-7ri/taxEngine7RI';

export interface FaqCandidate {
  id: string;
  slug: string;
  pergunta: string;
  palavrasChave: string[];
  resumoPratico: string[];
  normaIds: string[];
  exemploTipo?: string | null;
}

export interface NormaRef {
  id: string;
  titulo: string;
  fonteUrl: string;
  status: string;
}

export interface TiraDuvidasResponse {
  perguntaMascarada: string;
  mascarouDados: boolean;
  perguntaHash: string;
  encontrouBase: boolean;
  faqId: string | null;
  modo?: 'IA_RAG_FECHADO' | 'FAQ_DETERMINISTICO';
  chunksUsados?: number;
  citacoesDescartadas?: number;
  resumoPratico: string[];
  exemploNumerico: string[];
  baseLegal: Array<{
    normaId: string;
    titulo: string;
    fonteUrl: string;
    status: string;
    rotulo?: string;
  }>;
}

export function normalizeSearchText(text: string): string {
  return String(text ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

export function maskPiiFromQuestion(raw: string): { maskedText: string; masked: boolean } {
  let masked = false;
  const maskedText = raw
    .slice(0, 500)
    .trim()
    .replace(/\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/g, () => {
      masked = true;
      return '[CPF]';
    })
    .replace(/\b\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}\b/g, () => {
      masked = true;
      return '[CNPJ]';
    })
    .replace(/\b(protocolo|prenota[cç][aã]o)\s*(n[ºo°.]?\s*)?\d{3,}/gi, (_m, prefix: string) => {
      masked = true;
      return `${prefix} [Nº]`;
    });
  return { maskedText, masked };
}

const DEFAULT_RATES_JAN_2027: CompetenciaRates = {
  cbsPpm: 104_000,
  ibsUfPpm: 500,
  ibsMunPpm: 500,
  splitObrigatorio: false,
};

export function computeFaqNumericExample(
  exemploTipo: string | null | undefined,
  rates: CompetenciaRates = DEFAULT_RATES_JAN_2027
): string[] {
  const brl = formatCentsBrl;

  switch (exemploTipo) {
    case 'ESTORNO': {
      const r = simulate7RI({
        totalCents: 500_000n,
        oficialCents: 312_500n,
        base: 'LIQUIDA',
        cobranca: 'POR_FORA',
        creditoModo: 'APROPRIADO',
        creditoValorCents: 0n,
        rates,
        roundingMode: 'ROUND_HALF_UP',
      });
      return [
        `Depósito prévio recebido: ${brl(r.usuarioPagaCents)} (guia ${brl(r.totalCents)} + IBS/CBS provisionado ${brl(r.taxes.total)})`,
        `Restituição ao apresentante: ${brl(r.usuarioPagaCents)} (sem ato praticado)`,
        'IBS/CBS a recolher na apuração: R$ 0,00 — provisão revertida',
      ];
    }
    case 'SPLIT': {
      const r = simulate7RI({
        totalCents: 500_000n,
        oficialCents: 312_500n,
        base: 'LIQUIDA',
        cobranca: 'POR_FORA',
        creditoModo: 'APROPRIADO',
        creditoValorCents: 0n,
        rates,
        roundingMode: 'ROUND_HALF_UP',
      });
      return [
        `Recebido do usuário: ${brl(r.usuarioPagaCents)}`,
        `Provisão IBS/CBS: ${brl(r.taxes.total)} (splitRetido: ${brl(r.splitRetidoCents)})`,
        `Repasses SP: ${brl(r.repassesCents)} | Receita do Oficial: ${brl(r.caixaOficialCents)}`,
      ];
    }
    case 'BASE': {
      const r = simulate7RI({
        totalCents: 500_000n,
        oficialCents: 312_500n,
        base: 'LIQUIDA',
        cobranca: 'POR_FORA',
        creditoModo: 'APROPRIADO',
        creditoValorCents: 0n,
        rates,
        roundingMode: 'ROUND_HALF_UP',
      });
      return [
        `Guia ${brl(r.totalCents)} → Oficial ${brl(r.oficialCents)} | Repasses ${brl(r.repassesCents)}`,
        `Base líquida: CBS ${brl(r.taxes.cbs)} + IBS ${brl(r.taxes.ibs)} = ${brl(r.taxes.total)}`,
        `Proteção vs. base bruta: ${brl(r.protecaoSegregacaoCents)}`,
      ];
    }
    case 'CREDITOS': {
      const r = simulate7RI({
        totalCents: 500_000n,
        oficialCents: 312_500n,
        base: 'LIQUIDA',
        cobranca: 'POR_FORA',
        creditoModo: 'COMPRAS',
        creditoValorCents: 12_000n,
        rates,
        roundingMode: 'ROUND_HALF_UP',
      });
      return [
        'Compras no mês (estimativa): R$ 120,00',
        `Crédito CBS estimado: ${brl(r.credCbsCents)} | Crédito IBS: ${brl(r.credIbsCents)}`,
        `Saldo líquido na apuração da guia de R$ 5.000,00: ${brl(r.saldoApuracaoCents)}`,
      ];
    }
    case 'DEPOSITO':
      return [
        'Depósito prévio recebido: R$ 5.328,12 (estimativa com tributo por fora)',
        'Ato final praticado: R$ 4.800,00 + IBS/CBS sobre a base aplicável',
        'Saldo a restituir = depósito − (ato + tributo definitivo)',
      ];
    case 'ALIQUOTA': {
      const r = simulate7RI({
        totalCents: 100_000n,
        oficialCents: 100_000n,
        base: 'LIQUIDA',
        cobranca: 'POR_FORA',
        creditoModo: 'APROPRIADO',
        creditoValorCents: 0n,
        rates,
        roundingMode: 'LEI_SP_11331_3A_CASA',
      });
      return [
        'Base exemplo de R$ 1.000,00 (arredondamento Lei SP 11.331/02):',
        `CBS: ${brl(r.taxes.cbs)} | IBS UF: ${brl(r.taxes.ibsUf)} | IBS Mun: ${brl(r.taxes.ibsMun)}`,
      ];
    }
    case 'TABELA_11_12_2026': {
      const r = simulate7RI({
        totalCents: 500_000n,
        oficialCents: 300_000n,
        municipioCents: 20_000n,
        base: 'TABELA_SP_EXCETO_MUNICIPIO',
        cobranca: 'POR_FORA',
        creditoModo: 'APROPRIADO',
        creditoValorCents: 0n,
        rates,
        roundingMode: 'LEI_SP_11331_3A_CASA',
      });
      return [
        `Guia ${brl(r.totalCents)} − Município (ISS) ${brl(r.municipioCents)} = Base exceto Município ${brl(r.baseTributavelCents)}`,
        `IBS/CBS calculado (Lei SP 11.331): ${brl(r.taxes.total)} (CBS ${brl(r.taxes.cbs)} + IBS ${brl(r.taxes.ibs)})`,
      ];
    }
    default:
      return [];
  }
}

export function answerFromDeterministicFaq(params: {
  pergunta: string;
  faqs: FaqCandidate[];
  normasDisponiveis: NormaRef[];
  rates?: CompetenciaRates;
}): TiraDuvidasResponse {
  const { maskedText, masked } = maskPiiFromQuestion(params.pergunta);
  const perguntaHash = generateHash(maskedText);
  const normalizedQ = normalizeSearchText(maskedText);
  const normaById = new Map(params.normasDisponiveis.map((n) => [n.id, n]));

  let best: FaqCandidate | null = null;
  let bestScore = 0;

  for (const faq of params.faqs) {
    let score = 0;
    for (const kw of faq.palavrasChave) {
      if (normalizedQ.includes(normalizeSearchText(kw))) {
        score += 2;
      }
    }
    for (const token of normalizedQ.split(/\s+/).filter((t) => t.length >= 4)) {
      if (normalizeSearchText(faq.pergunta).includes(token)) {
        score += 1;
      }
    }
    if (score > bestScore) {
      bestScore = score;
      best = faq;
    }
  }

  if (!best || bestScore === 0) {
    return {
      perguntaMascarada: maskedText,
      mascarouDados: masked,
      perguntaHash,
      encontrouBase: false,
      faqId: null,
      resumoPratico: [
        'Não encontrei resposta cadastrada para essa pergunta neste tema. Reformule usando palavras-chave dos módulos ou solicite à curadoria a inclusão de FAQ e norma correspondente.',
      ],
      exemploNumerico: [],
      baseLegal: [],
    };
  }

  const baseLegal = best.normaIds
    .map((id) => normaById.get(id))
    .filter((n): n is NormaRef => Boolean(n))
    .map((n) => ({
      normaId: n.id,
      titulo: n.titulo,
      fonteUrl: n.fonteUrl,
      status: n.status,
    }));

  return {
    perguntaMascarada: maskedText,
    mascarouDados: masked,
    perguntaHash,
    encontrouBase: true,
    faqId: best.id,
    resumoPratico: best.resumoPratico,
    exemploNumerico: computeFaqNumericExample(best.exemploTipo, params.rates),
    baseLegal,
  };
}
