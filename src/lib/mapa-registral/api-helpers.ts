import { NextResponse } from 'next/server';
import { getCompetenciaSaoPaulo } from './onr-validator';
import { MapaRegistralAccessError } from './permissions';
import type { MapaRegistralNatureza } from './types';

export function mapaJsonReply(data: unknown, status = 200): NextResponse {
  return NextResponse.json(data, {
    status,
    headers: { 'Cache-Control': 'private, no-store' },
  });
}

export function handleMapaApiError(error: unknown): NextResponse {
  if (error instanceof MapaRegistralAccessError) {
    return mapaJsonReply({ error: error.message }, error.status);
  }
  const msg = error instanceof Error ? error.message : 'Erro interno na Central Mapa Registral.';
  return mapaJsonReply({ error: msg }, 500);
}

export function parseCompetenciaFromUrl(reqUrl: string): { ano: number; mes: number } {
  const sp = new URL(reqUrl).searchParams;
  const def = getCompetenciaSaoPaulo();
  const anoRaw = Number(sp.get('ano'));
  const mesRaw = Number(sp.get('mes'));

  const ano =
    Number.isInteger(anoRaw) && anoRaw >= 2009 && anoRaw <= 2100 ? anoRaw : def.ano;
  const mes =
    Number.isInteger(mesRaw) && mesRaw >= 1 && mesRaw <= 12 ? mesRaw : def.mes;

  return { ano, mes };
}

export function parseRelatorioPeriodoFromUrl(reqUrl: string): {
  ano: number;
  mes: number | 'todos';
} {
  const sp = new URL(reqUrl).searchParams;
  const def = getCompetenciaSaoPaulo();
  const anoRaw = Number(sp.get('ano'));
  const mesStr = sp.get('mes');

  const ano =
    Number.isInteger(anoRaw) && anoRaw >= 2009 && anoRaw <= 2100 ? anoRaw : def.ano;

  if (mesStr === 'todos' || mesStr === 'ALL') {
    return { ano, mes: 'todos' };
  }
  const mesRaw = Number(mesStr);
  const mes =
    Number.isInteger(mesRaw) && mesRaw >= 1 && mesRaw <= 12 ? mesRaw : def.mes;
  return { ano, mes };
}

export function parseNaturezaFilter(
  raw: string | null,
): 'TODOS' | MapaRegistralNatureza {
  if (raw === 'RURAL' || raw === 'URBANO_FEDERAL') return raw;
  return 'TODOS';
}
