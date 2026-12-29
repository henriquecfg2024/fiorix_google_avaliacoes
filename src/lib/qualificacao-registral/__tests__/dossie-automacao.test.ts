import { describe, expect, it } from 'vitest';
import {
  avaliarProntidaoChecklistDossie,
  checklistEstaVirgem,
  CODIGOS_CONFERENCIA_VISUAL_OBRIGATORIA,
  converterChecklistImpeditivoEmExigencia,
  mesclarChecklistSugeridoSeguro,
  montarContextoAnotacaoAutomatico,
} from '@/lib/qualificacao-registral/dossie-automacao';
import {
  CHECKLIST_REGISTRAL_PADRAO,
  criarChecklistPadrao,
  type ChecklistItemQualificacao,
} from '@/lib/qualificacao-registral/dossie-workspace';
import type { PreAnaliseChecklistSugestaoDTO } from '@/lib/qualificacao-registral/pre-analise-engine';

describe('dossie-automacao — 5 automações seguras da aba Dossiê', () => {
  it('trava titulo_integridade/conferencia_ken_ocr em PENDENTE quando exigeConferenciaVisual=true e libera OK seguro quando false', () => {
    expect(CODIGOS_CONFERENCIA_VISUAL_OBRIGATORIA.has('titulo_integridade')).toBe(true);
    expect(CODIGOS_CONFERENCIA_VISUAL_OBRIGATORIA.has('conferencia_ken_ocr')).toBe(true);

    const atual = criarChecklistPadrao();
    atual[0] = { ...atual[0], observacao: 'Aguardando conferência visual do escrevente.' };
    const sugerido: PreAnaliseChecklistSugestaoDTO[] = [
      {
        codigo: 'titulo_integridade',
        titulo: CHECKLIST_REGISTRAL_PADRAO[0].titulo,
        baseLegal: CHECKLIST_REGISTRAL_PADRAO[0].baseLegal,
        statusSugerido: 'OK',
        observacao: 'PDF encontrado com OCR íntegro.',
        evidencia: 'titulo.pdf',
        exigeConferenciaVisual: false,
      },
      {
        codigo: 'conferencia_ken_ocr',
        titulo: CHECKLIST_REGISTRAL_PADRAO[1].titulo,
        baseLegal: CHECKLIST_REGISTRAL_PADRAO[1].baseLegal,
        statusSugerido: 'OK',
        observacao: 'Confirme visualmente.',
        evidencia: 'Mat. 123',
        exigeConferenciaVisual: true,
      },
      {
        codigo: 'onus_cnib_constrijud',
        titulo: CHECKLIST_REGISTRAL_PADRAO[5].titulo,
        baseLegal: CHECKLIST_REGISTRAL_PADRAO[5].baseLegal,
        statusSugerido: 'IMPEDITIVO',
        observacao: 'Hipoteca ativa encontrada.',
        evidencia: 'Av.1',
        exigeConferenciaVisual: false,
      },
    ];

    const res = mesclarChecklistSugeridoSeguro(atual, sugerido);
    const item1 = res.merged.find((i) => i.codigo === 'titulo_integridade')!;
    const item2 = res.merged.find((i) => i.codigo === 'conferencia_ken_ocr')!;
    const item6 = res.merged.find((i) => i.codigo === 'onus_cnib_constrijud')!;

    expect(item1.status).toBe('OK');
    expect(item1.observacao).toBe('PDF encontrado com OCR íntegro.');
    expect(item2.status).toBe('PENDENTE');
    expect(item6.status).toBe('IMPEDITIVO');
    expect(item6.observacao).toBe('Hipoteca ativa encontrada.');
    expect(res.codigosSugeridosIa).toEqual([
      'titulo_integridade',
      'conferencia_ken_ocr',
      'onus_cnib_constrijud',
    ]);
  });

  it('permite IMPEDITIVO em conferência visual e preserva itens já alterados pelo escrevente', () => {
    const atual = criarChecklistPadrao();
    atual[5] = { ...atual[5], status: 'OK', observacao: 'Conferido manualmente' };

    const res = mesclarChecklistSugeridoSeguro(atual, [
      {
        codigo: 'conferencia_ken_ocr',
        titulo: atual[1].titulo,
        baseLegal: atual[1].baseLegal,
        statusSugerido: 'IMPEDITIVO',
        observacao: 'Novo ato no WebRI após o robô.',
        evidencia: 'WebRI',
        exigeConferenciaVisual: true,
      },
      {
        codigo: 'onus_cnib_constrijud',
        titulo: atual[5].titulo,
        baseLegal: atual[5].baseLegal,
        statusSugerido: 'IMPEDITIVO',
        observacao: 'Sugestão antiga',
        evidencia: null,
        exigeConferenciaVisual: false,
      },
    ]);

    expect(res.merged[1].status).toBe('IMPEDITIVO');
    expect(res.merged[5].status).toBe('OK');
    expect(res.merged[5].observacao).toBe('Conferido manualmente');
  });

  it('detecta corretamente quando o checklist está virgem', () => {
    const virgem = criarChecklistPadrao();
    expect(checklistEstaVirgem(virgem)).toBe(true);

    const comObs = criarChecklistPadrao();
    comObs[0].observacao = 'Em análise';
    expect(checklistEstaVirgem(comObs)).toBe(false);

    const comOk = criarChecklistPadrao();
    comOk[2].status = 'OK';
    expect(checklistEstaVirgem(comOk)).toBe(false);
  });

  it('converte cada item IMPEDITIVO do checklist no fator jurídico correto', () => {
    const base: ChecklistItemQualificacao = {
      codigo: 'fiscal_emolumentos',
      titulo: 'Recolhimentos fiscais',
      baseLegal: 'LRP art. 289',
      status: 'IMPEDITIVO',
      observacao: 'Falta guia ITBI quitada.',
    };
    expect(converterChecklistImpeditivoEmExigencia(base)).toMatchObject({
      fator: 'FISCAL_TRIBUTARIO',
      titulo: 'Recolhimentos fiscais',
      descricao: 'Falta guia ITBI quitada.',
      baseLegal: 'LRP art. 289',
      conferirVigencia: false,
    });

    expect(
      converterChecklistImpeditivoEmExigencia({ ...base, codigo: 'onus_cnib_constrijud' }).fator,
    ).toBe('DISPONIBILIDADE');
    expect(
      converterChecklistImpeditivoEmExigencia({ ...base, codigo: 'cadeia_continuidade' }).fator,
    ).toBe('CONTINUIDADE');
    expect(
      converterChecklistImpeditivoEmExigencia({ ...base, codigo: 'especialidade_obj_subj' }).fator,
    ).toBe('ESPECIALIDADE');
    expect(
      converterChecklistImpeditivoEmExigencia({ ...base, codigo: 'estado_civil_representacao' }).fator,
    ).toBe('QUALIFICACAO_REPRESENTACAO');
    expect(
      converterChecklistImpeditivoEmExigencia({ ...base, codigo: 'conferencia_ken_ocr' }).fator,
    ).toBe('FORMALIDADE');
  });

  it('avalia prontidão para aprovação somente com 7/7 OK/N_A e contraditório confirmado', () => {
    const todosOk = criarChecklistPadrao().map((c, idx) => ({
      ...c,
      status: (idx === 6 ? 'N_A' : 'OK') as ChecklistItemQualificacao['status'],
    }));

    expect(
      avaliarProntidaoChecklistDossie({
        statusAtual: 'EM_QUALIFICACAO',
        checklist: todosOk,
        contraditorioConfirmado: true,
      }),
    ).toMatchObject({ okCount: 7, pendentesCount: 0, impeditivosCount: 0, prontoParaAprovacao: true });

    expect(
      avaliarProntidaoChecklistDossie({
        statusAtual: 'EM_QUALIFICACAO',
        checklist: todosOk,
        contraditorioConfirmado: false,
      }).prontoParaAprovacao,
    ).toBe(false);

    expect(
      avaliarProntidaoChecklistDossie({
        statusAtual: 'HOMOLOGADO_PARA_WEBRI',
        checklist: todosOk,
        contraditorioConfirmado: true,
      }).prontoParaAprovacao,
    ).toBe(false);
  });

  it('gera contexto automático de anotação a partir do PDF ou matrícula .KEN', () => {
    expect(
      montarContextoAnotacaoAutomatico({
        docNome: '653480_titulo.pdf',
        matriculaNum: '36915',
        kenPagina: 2,
      }),
    ).toEqual({ etapaSugerida: '653480_titulo.pdf', refSugerida: 'Mat. 36915' });

    expect(
      montarContextoAnotacaoAutomatico({
        docNome: null,
        matriculaNum: 'Mat. 42.212',
        kenPagina: 0,
      }),
    ).toEqual({ etapaSugerida: 'Mat. 42212 (.KEN)', refSugerida: 'Ficha 1' });

    expect(montarContextoAnotacaoAutomatico({})).toEqual({
      etapaSugerida: '',
      refSugerida: '',
    });
  });
});
