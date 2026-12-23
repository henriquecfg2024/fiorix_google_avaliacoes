import { describe, expect, it } from 'vitest';
import {
  CONTINGENCIA_PROCESSO_ID_OFFSET,
  extractProtocoloFromContingenciaId,
  isContingenciaProcessoId,
  normalizarProtocoloChave,
} from '@/lib/qualificacao-registral/dossie-server';

describe('dossie-server — helpers de reconciliação por numeroProtocolo (Entrega 2)', () => {
  it('identifica e extrai protocolo de IDs sintéticos de contingência', () => {
    const idCont = CONTINGENCIA_PROCESSO_ID_OFFSET + 652771;
    expect(isContingenciaProcessoId(idCont)).toBe(true);
    expect(extractProtocoloFromContingenciaId(idCont)).toBe('652771');

    expect(isContingenciaProcessoId(2055)).toBe(false);
    expect(extractProtocoloFromContingenciaId(2055)).toBeNull();
    expect(isContingenciaProcessoId(null)).toBe(false);
  });

  it('normaliza chave de protocolo removendo # e pontuação', () => {
    expect(normalizarProtocoloChave('#652771')).toBe('652771');
    expect(normalizarProtocoloChave('652.771')).toBe('652771');
    expect(normalizarProtocoloChave(652771)).toBe('652771');
    expect(normalizarProtocoloChave('')).toBeNull();
    expect(normalizarProtocoloChave('0')).toBeNull();
  });
});
