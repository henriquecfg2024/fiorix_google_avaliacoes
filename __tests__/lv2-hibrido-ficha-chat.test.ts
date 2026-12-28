import { describe, expect, it } from 'vitest';
import {
  canUserReadMatriculaInChat,
  detectDirectEntityIntent,
  detectInformationalMatriculaQuestion,
} from '@/lib/agent/chat-navigation';
import type { QualificacaoMatriculaUpstreamDTO } from '@/lib/qualificacao-registral/connector-bridge';
import type { Lv2OcrBackupRecordV1 } from '@/lib/qualificacao-registral/lv2-ocr-backup-storage';
import {
  avaliarFrescorBackupLv2ContraWebri,
  construirResumoMatriculaDeBackupLv2,
  enriquecerMatriculaDossieComBackupLv2Hibrido,
  formatarContextoMatriculaBackupLv2ParaPrompt,
  formatarRespostaMatriculaBackupLv2ParaChat,
  mascararDocumentoParaChatLgpd,
} from '@/lib/qualificacao-registral/lv2-hibrido-engine';

const RECORD_MOCK: Lv2OcrBackupRecordV1 = {
  v: 1,
  numeroMatricula: 42212,
  qtdPaginas: 2,
  updatedAt: '2026-12-28T05:30:00.000Z',
  sha256: 'a'.repeat(64),
  textoCompleto:
    'MATRÍCULA Nº 42.212\nImóvel urbano situado na Capital/SP.\nR. 01 em 10/01/2015 - Compra e venda.\nAv. 02 em 15/02/2020 - Indisponibilidade judicial.\nAv. 03 em 20/05/2023 - Averbação de casamento.',
  paginas: [
    { pagina: 1, texto: 'MATRÍCULA Nº 42.212\nR. 01 em 10/01/2015 - Compra e venda.' },
    { pagina: 2, texto: 'Av. 02 em 15/02/2020 - Indisponibilidade.\nAv. 03 - Casamento.' },
  ],
  titulares: [
    {
      nome: 'MARIA DE SOUZA',
      documento: '123.456.789-00',
      tipoDocumento: 'CPF',
      percentual: '100%',
    },
  ],
  indisponibilidades: [
    {
      tipo: 'INDISPONIBILIDADE',
      categoria: 'CNIB',
      nomeTitular: 'MARIA DE SOUZA',
      descricao: 'Ordem judicial CPF 123.456.789-00',
      atoReferencia: 'Av. 02',
      ativa: true,
    },
  ],
  filiacoes: [
    {
      tipo: 'ORIGEM',
      origem: 'LV2',
      matriculaVinculoNumero: '10200',
      ehMatricula: true,
      descricao: 'Destacada da Matrícula 10200',
    },
  ],
};

function buildEmptyMatriculaDto(overrides?: Partial<QualificacaoMatriculaUpstreamDTO>): QualificacaoMatriculaUpstreamDTO {
  return {
    numeroMatricula: '42212',
    matriculaId: null,
    ordem: 1,
    origem: 'WEBRI',
    ultimoAtoSequencia: null,
    ultimoAtoNumeroTipo: null,
    totalAtos: null,
    ultimoAtoSequenciaWebri: null,
    dataConsultaWebri: null,
    titulares: [],
    indisponibilidadesAtivas: [],
    indisponibilidadesBaixadas: [],
    filiacoes: [],
    ...overrides,
  };
}

describe('Leitura Híbrida Inteligente — Backup OCR LV2 × WebRI', () => {
  it('avalia corretamente CONFERIDO_AO_VIVO, NOVO_ATO_WEBRI e SNAPSHOT_NOTURNO', () => {
    const ok = avaliarFrescorBackupLv2ContraWebri({
      ultimoAtoBackupSeq: 3,
      ultimoAtoWebriSeq: 3,
      updatedAtBackup: '2026-12-28T05:30:00.000Z',
    });
    expect(ok.status).toBe('CONFERIDO_AO_VIVO');
    expect(ok.podeUsarComoAtualizado).toBe(true);
    expect(ok.aviso).toBeNull();

    const stale = avaliarFrescorBackupLv2ContraWebri({
      ultimoAtoBackupSeq: 3,
      ultimoAtoWebriSeq: 4,
      updatedAtBackup: '2026-12-28T05:30:00.000Z',
    });
    expect(stale.status).toBe('NOVO_ATO_WEBRI');
    expect(stale.podeUsarComoAtualizado).toBe(false);
    expect(stale.aviso).toContain('seq. 4');

    const snap = avaliarFrescorBackupLv2ContraWebri({
      ultimoAtoBackupSeq: 3,
      ultimoAtoWebriSeq: null,
      updatedAtBackup: '2026-12-28T05:30:00.000Z',
    });
    expect(snap.status).toBe('SNAPSHOT_NOTURNO');
    expect(snap.podeUsarComoAtualizado).toBe(true);
    expect(snap.aviso).toContain('Backup OCR LV2');
  });

  it('enriquece matrícula em modo híbrido e respeita a Regra de Ouro contra ato novo no WebRI', () => {
    const matAtual = buildEmptyMatriculaDto({ ultimoAtoSequenciaWebri: 3 });
    const okRes = enriquecerMatriculaDossieComBackupLv2Hibrido(
      matAtual,
      RECORD_MOCK,
      'supabase_storage_v1',
    );
    expect(okRes.aplicado).toBe(true);
    expect(okRes.avisoDesatualizado).toBeNull();
    expect(matAtual.titulares).toHaveLength(1);
    expect(matAtual.indisponibilidadesAtivas).toHaveLength(1);
    expect(matAtual.filiacoes).toHaveLength(1);
    expect(matAtual.ultimoAtoSequencia).toBe(3);

    const matDefasada = buildEmptyMatriculaDto({ ultimoAtoSequenciaWebri: 5 });
    const staleRes = enriquecerMatriculaDossieComBackupLv2Hibrido(
      matDefasada,
      RECORD_MOCK,
      'supabase_storage_v1',
    );
    expect(staleRes.aplicado).toBe(false);
    expect(staleRes.avisoDesatualizado).toContain('seq. 5');
    expect(matDefasada.ultimoAtoSequencia).toBeNull();
    expect(matDefasada.titulares).toHaveLength(0);
  });

  it('mascara CPF/CNPJ (LGPD) e formata respostas/contexto sem vazar documento completo', () => {
    expect(mascararDocumentoParaChatLgpd('123.456.789-00')).toBe('***.456.789-**');
    expect(mascararDocumentoParaChatLgpd('12.345.678/0001-99')).toBe('**.345.678/0001-**');

    const resumo = construirResumoMatriculaDeBackupLv2(RECORD_MOCK, 'supabase_storage_v1');
    const promptCtx = formatarContextoMatriculaBackupLv2ParaPrompt(resumo);
    expect(promptCtx).not.toContain('123.456.789-00');
    expect(promptCtx).toContain('***.456.789-**');
    expect(promptCtx).toContain('MARIA DE SOUZA');

    const reply = formatarRespostaMatriculaBackupLv2ParaChat(resumo, [
      '- [Ficha da Matrícula 42212](/matricula/42212)',
    ]);
    expect(reply).not.toContain('123.456.789-00');
    expect(reply).toContain('***.456.789-**');
    expect(reply).toContain('carga noturna');
    expect(reply).toContain('/matricula/42212');
  });
});

describe('Assistente FIORIX — Detecção de perguntas sobre Matrícula e RBAC', () => {
  it('diferencia perguntas informacionais de comandos puros de navegação', () => {
    expect(
      detectInformationalMatriculaQuestion('Quem é o proprietário da matrícula 42212?'),
    ).toEqual({ matricula: 42212 });
    expect(
      detectInformationalMatriculaQuestion('Existe ônus ou indisponibilidade na matrícula 36.915?'),
    ).toEqual({ matricula: 36915 });
    expect(
      detectInformationalMatriculaQuestion('Me dê um resumo da lv2 10200'),
    ).toEqual({ matricula: 10200 });

    // Comando de navegação pura continua indo para detectDirectEntityIntent
    expect(detectInformationalMatriculaQuestion('abrir matrícula 247360')).toBeNull();
    expect(
      detectDirectEntityIntent('abrir matrícula 247360', new Set(['visualizador_documental']))
        ?.actionHref,
    ).toBe('/matricula/247360');
  });

  it('bloqueia RH e VISITANTE mesmo com navPermissions desativadas', () => {
    expect(
      canUserReadMatriculaInChat({
        role: 'RH',
        enabled: false,
        allowedIds: new Set(['pesquisa_registral_documental']),
      }),
    ).toBe(false);
    expect(
      canUserReadMatriculaInChat({
        role: 'VISITANTE',
        enabled: false,
        allowedIds: new Set(['visualizador_documental']),
      }),
    ).toBe(false);
    expect(
      canUserReadMatriculaInChat({
        role: 'COLABORADOR',
        enabled: true,
        allowedIds: new Set(['minha_it']),
      }),
    ).toBe(false);
    expect(
      canUserReadMatriculaInChat({
        role: 'COLABORADOR',
        enabled: true,
        allowedIds: new Set(['qualificacao_registral_mesa']),
      }),
    ).toBe(true);
    expect(
      canUserReadMatriculaInChat({
        role: 'MASTER',
        enabled: true,
        allowedIds: new Set(),
      }),
    ).toBe(true);
  });
});
