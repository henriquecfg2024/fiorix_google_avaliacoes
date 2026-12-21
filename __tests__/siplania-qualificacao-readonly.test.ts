import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  avancarCursorProcessosSiplanIaReadOnly,
  consultarDossieQualificacaoSiplanIaReadOnly,
  consultarPaginasOcrDocumentoSiplanIaReadOnly,
  enriquecerTitularesComDocumentosMatriculaJson,
  listarFilaProcessosSiplanIaReadOnly,
  type SiplanIaQueryable,
} from '../src/db/siplania-qualificacao-readonly.js';

describe('siplania-qualificacao-readonly (SRVSIPLANIA somente leitura)', () => {
  it('1. listarFilaProcessosSiplanIaReadOnly limita o teto em 100 e busca por protocolo indexado', async () => {
    const query = vi.fn().mockResolvedValue({
      rows: [
        {
          id: '1500',
          webri_identificador: 'W-1',
          protocolo_local: 654812,
          numero_protocolo_externo: '654812',
          natureza_siplan_ri_descricao: 'Compra e Venda',
          robo_status: 'CONCLUIDO',
          robo_atualizado_em: new Date('2026-12-21T12:00:00Z'),
          data_base_protocolo: '2026-12-10',
          data_limite_validade: '2026-12-28',
          data_limite_tem_pendencia: false,
          encerrado_em: null,
          tem_resumo_escritura: true,
          matriculas: ['272277'],
        },
      ],
    });
    const fakePool: SiplanIaQueryable = { query };

    const rows = await listarFilaProcessosSiplanIaReadOnly(
      { limit: 999, apenasAbertos: true, searchProtocolo: '654.812' },
      fakePool
    );

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      id: 1500,
      protocoloLocal: 654812,
      temResumoEscritura: true,
      matriculas: ['272277'],
    });
    const [sql, params] = query.mock.calls[0];
    expect(sql).toContain('p.encerrado_em IS NULL');
    expect(sql).toContain('p.numero_protocolo_externo = $1 OR p.protocolo_local = $2');
    expect(params).toEqual(['654.812', 654812, 100]);
  });

  it('2. consultarDossieQualificacaoSiplanIaReadOnly monta dossiê completo sem base64 e separa indisponibilidades', async () => {
    const queriesExecuted: string[] = [];
    const fakePool: SiplanIaQueryable = {
      query: vi.fn(async (sql: string) => {
        queriesExecuted.push(sql);
        if (sql.includes('FROM public.recepcao_processos')) {
          return {
            rows: [
              {
                id: '10',
                webri_identificador: 'W-10',
                protocolo_local: 654812,
                numero_protocolo_externo: '654812',
                natureza_siplan_ri_descricao: 'Compra e Venda',
                robo_status: 'CONCLUIDO',
                robo_atualizado_em: '2026-12-21T12:00:00Z',
                data_base_protocolo: '2026-12-10',
                data_limite_validade: '2026-12-28',
                data_limite_tem_pendencia: false,
                encerrado_em: null,
                resumo_escritura_json: '{"ato":"compra_e_venda"}',
                verificacoes_robo_json: { ok: true },
                resumo_escritura_extraido_em: '2026-12-21T12:01:00Z',
              },
            ],
          };
        }
        if (sql.includes('FROM public.recepcao_documentos')) {
          return {
            rows: [
              {
                id: '20',
                recepcao_processos_id: '10',
                nome_arquivo: 'Escritura.pdf',
                caminho_arquivo: '\\\\SrvFiles\\TITULOS\\654812.pdf',
                origem_armazenamento: 'SMB',
                is_titulo: true,
                is_reurbe: false,
                entrada: 1,
                qtd_paginas_ocr: 4,
              },
            ],
          };
        }
        if (sql.includes('FROM public.recepcao_processo_matriculas')) {
          return {
            rows: [
              {
                id: '30',
                recepcao_processo_id: '10',
                matricula_id: '40',
                numero_matricula: '272277',
                numero_matricula_normalizado: '272277',
                ordem: 1,
                origem: 'TITULO',
                dados_complementares_json: null,
              },
            ],
          };
        }
        if (sql.includes('FROM public.contraditorio_gravacao_webri')) {
          return {
            rows: [
              {
                id: 50,
                recepcao_processo_id: '10',
                numero_protocolo: '654812',
                hash_conteudo: 'abc123',
                situacao: 'OK',
                resumo: 'Sem contraditório',
                duracao_ms: 120,
                origem: 'ROBO',
                gravado_em: '2026-12-21T12:00:00Z',
                atualizado_em: '2026-12-21T12:00:00Z',
                conteudo_em: '2026-12-21T11:59:00Z',
              },
            ],
          };
        }
        if (sql.includes('FROM public.historico_exames')) {
          return {
            rows: [
              {
                id: '60',
                data_criacao: '2026-12-21T12:02:00Z',
                data_ultima_alteracao: '2026-12-21T12:02:00Z',
                natureza_nome: 'Compra e Venda',
                modelo_ia: 'modelo-x',
                provedor_ia: 'siplan',
                status_geral: 'APTO',
                resumo_texto: 'Resumo do exame',
                gerado_nota_devolutiva: false,
                gerado_nota_registro: true,
                total_perguntas: 1,
                perguntas_corretas: 1,
                perguntas_incorretas: 0,
                perguntas_atencao: 0,
                resumo_desatualizado: false,
                resumo_gerado_em: '2026-12-21T12:02:00Z',
              },
            ],
          };
        }
        if (sql.includes('FROM public.historico_exame_perguntas')) {
          return {
            rows: [
              {
                id: '61',
                historico_exame_id: '60',
                ordem: 1,
                pergunta_titulo: 'ITBI quitado?',
                pergunta_texto: 'Verificar guia',
                pergunta_obrigatoria: true,
                cor: 'VERDE',
                resposta_ia: 'Sim',
                documento_encontrado: 'Escritura.pdf',
                pagina_encontrada: 3,
                trecho_documento: 'ITBI quitado',
                gerar_averbacao: false,
              },
            ],
          };
        }
        if (sql.includes('FROM public.protocolo_pendencia')) {
          return { rows: [] };
        }
        if (sql.includes('FROM public.ato_processo')) {
          return {
            rows: [
              {
                id: '70',
                processo_id: '10',
                tipo_ato: 'REGISTRO',
                livro: '2',
                sequencia: 'R.09',
                origem_registro: 'IA',
                srei_ato_catalogo_id: 1,
                data_registro: null,
                registrado_em: null,
                participantes: '[]',
                matricula_ref: '272277',
                custas: { total: 100 },
                nota_registro_texto: 'Minuta R.09',
                ultima_versao_texto: 'Minuta v2',
                ultima_versao_origem: 'ESCREVENTE',
                ultima_versao_em: '2026-12-21T12:05:00Z',
              },
            ],
          };
        }
        if (sql.includes('FROM public.exame_matricula_referencia')) {
          return {
            rows: [
              {
                numero_matricula: '272277',
                ultimo_ato_sequencia: 7,
                ultimo_ato_numero_tipo: 'Av.07',
                total_atos: 7,
                ultimo_ato_sequencia_webri: 7,
                data_consulta_webri: '2026-12-21T12:00:00Z',
              },
            ],
          };
        }
        if (sql.includes('FROM public.titularidade_matricula_json')) {
          return {
            rows: [
              {
                numero_matricula: 272277,
                nome: 'TITULAR EXEMPLO',
                documento: '00000000000',
                tipo_documento: 'CPF',
                percentual: '100%',
                dataatualizacao: '2026-12-01T10:00:00Z',
              },
            ],
          };
        }
        if (sql.includes('FROM public.indisponibilidade_matricula_json')) {
          return {
            rows: [
              {
                numero_matricula: 272277,
                tipo: 'ONUS',
                categoria: 'AF',
                nome_titular: 'TITULAR EXEMPLO',
                descricao: 'AF ativa',
                ato_referencia: 'Av.07',
                texto_ato_completo: 'Alienação fiduciária',
                ativa: true,
                dataatualizacao: '2026-12-01T10:00:00Z',
              },
              {
                numero_matricula: 272277,
                tipo: 'ONUS',
                categoria: 'HIPOTECA',
                nome_titular: 'TITULAR EXEMPLO',
                descricao: 'Hipoteca cancelada',
                ato_referencia: 'Av.04',
                texto_ato_completo: 'Cancelada na Av.05',
                ativa: false,
                dataatualizacao: '2019-06-14T10:00:00Z',
              },
            ],
          };
        }
        if (sql.includes('FROM public.filiacao_matricula_json')) {
          return { rows: [] };
        }
        if (sql.includes('FROM public.vvr_resultados')) {
          return {
            rows: [
              {
                id: '80',
                recepcao_documentos_id: '20',
                matricula: '272277',
                numer_contribuinte: '00104200891',
                valor_venal_referencia: '950000,00',
                endereco: 'Rua Exemplo',
                possui_erro: false,
                mensagem_erro: null,
                data_consulta: '2026-12-21T12:00:00Z',
                tipo_vvr: 1,
              },
            ],
          };
        }
        return { rows: [] };
      }),
    };

    const dossie = await consultarDossieQualificacaoSiplanIaReadOnly(
      { recepcaoProcessoId: 10 },
      fakePool
    );

    expect(dossie).not.toBeNull();
    expect(dossie?.avisosDegradacao).toEqual([]);
    expect(dossie?.documentos[0].qtdPaginasOcr).toBe(4);
    expect(dossie?.matriculas[0].ultimoAtoNumeroTipo).toBe('Av.07');
    expect(dossie?.matriculas[0].indisponibilidadesAtivas).toHaveLength(1);
    expect(dossie?.matriculas[0].indisponibilidadesBaixadas).toHaveLength(1);
    expect(dossie?.exameMaisRecente?.perguntas[0].perguntaTitulo).toBe('ITBI quitado?');
    expect(dossie?.atos[0].ultimaVersaoTexto).toBe('Minuta v2');
    expect(dossie?.vvrResultados[0].numeroContribuinte).toBe('00104200891');

    // Nunca busca colunas pesadas base64
    for (const q of queriesExecuted) {
      expect(q).not.toMatch(/\bbase64_arquivo\b/i);
      expect(q).not.toMatch(/\bbase64_documento\b/i);
    }
  });

  it('3. degrada graciosamente quando subconsultas auxiliares falham', async () => {
    const fakePool: SiplanIaQueryable = {
      query: vi.fn(async (sql: string) => {
        if (sql.includes('FROM public.recepcao_processos')) {
          return {
            rows: [
              {
                id: '10',
                webri_identificador: null,
                protocolo_local: 100,
                numero_protocolo_externo: '100',
                natureza_siplan_ri_descricao: null,
                robo_status: 'PENDENTE',
                robo_atualizado_em: null,
                data_base_protocolo: null,
                data_limite_validade: null,
                data_limite_tem_pendencia: false,
                encerrado_em: null,
                resumo_escritura_json: null,
                verificacoes_robo_json: null,
                resumo_escritura_extraido_em: null,
              },
            ],
          };
        }
        if (sql.includes('FROM public.recepcao_documentos')) {
          return {
            rows: [
              {
                id: '20',
                recepcao_processos_id: '10',
                nome_arquivo: 'Doc.pdf',
                caminho_arquivo: null,
                origem_armazenamento: null,
                is_titulo: true,
                is_reurbe: false,
                entrada: 1,
                qtd_paginas_ocr: 1,
              },
            ],
          };
        }
        if (sql.includes('FROM public.historico_exames') || sql.includes('FROM public.vvr_resultados')) {
          throw new Error('column renamed password=secret');
        }
        return { rows: [] };
      }),
    };

    const dossie = await consultarDossieQualificacaoSiplanIaReadOnly(
      { numeroProtocolo: '100' },
      fakePool
    );

    expect(dossie).not.toBeNull();
    expect(dossie?.exameMaisRecente).toBeNull();
    expect(dossie?.vvrResultados).toEqual([]);
    expect(dossie?.avisosDegradacao.length).toBeGreaterThanOrEqual(2);
    expect(dossie?.avisosDegradacao.join(' ')).not.toContain('secret');
    expect(dossie?.avisosDegradacao.join(' ')).toContain('[redacted]');
  });

  it('4. consultarPaginasOcrDocumentoSiplanIaReadOnly converte posicoes_json em tuplas normalizadas', async () => {
    const fakePool: SiplanIaQueryable = {
      query: vi.fn().mockResolvedValue({
        rows: [
          {
            id: '1',
            recepcao_documentos_id: '20',
            numero_pagina: 2,
            texto_pagina: 'ITBI QUITADO',
            posicoes_json: {
              Largura: 1000,
              Altura: 1000,
              Palavras: [{ Texto: 'ITBI', X: 100, Y: 200, Largura: 100, Altura: 50 }],
            },
          },
        ],
      }),
    };

    const pages = await consultarPaginasOcrDocumentoSiplanIaReadOnly(
      { recepcaoDocumentoId: 20, paginaInicial: 2, limitePaginas: 99 },
      fakePool
    );

    expect(pages).toHaveLength(1);
    expect(pages[0].palavras).toEqual([['ITBI', 0.1, 0.2, 0.1, 0.05]]);
  });

  it('5. avancarCursorProcessosSiplanIaReadOnly retorna OK e OK_EMPTY corretamente', async () => {
    const emptyPool: SiplanIaQueryable = { query: vi.fn().mockResolvedValue({ rows: [] }) };
    const rEmpty = await avancarCursorProcessosSiplanIaReadOnly({ afterId: 50 }, emptyPool);
    expect(rEmpty).toEqual({ items: [], nextAfterId: 50, status: 'OK_EMPTY' });

    const dataPool: SiplanIaQueryable = {
      query: vi.fn().mockResolvedValue({
        rows: [
          {
            id: '52',
            webri_identificador: null,
            protocolo_local: 52,
            numero_protocolo_externo: '52',
            natureza_siplan_ri_descricao: 'Ato',
            robo_status: 'CONCLUIDO',
            robo_atualizado_em: null,
            data_base_protocolo: null,
            data_limite_validade: null,
            data_limite_tem_pendencia: false,
            encerrado_em: null,
            tem_resumo_escritura: false,
            matriculas: [],
          },
        ],
      }),
    };
    const rOk = await avancarCursorProcessosSiplanIaReadOnly({ afterId: 50 }, dataPool);
    expect(rOk.status).toBe('OK');
    expect(rOk.nextAfterId).toBe(52);
  });

  it('6. adaptador contém zero instruções SQL de escrita ou DDL', () => {
    const src = fs.readFileSync(
      path.resolve(process.cwd(), 'src/db/siplania-qualificacao-readonly.ts'),
      'utf8'
    );
    expect(src).not.toMatch(/\b(INSERT\s+INTO|UPDATE\s+public\.|DELETE\s+FROM|DROP\s+TABLE|ALTER\s+TABLE|TRUNCATE\s+TABLE)\b/i);
  });

  it('7. listarFilaProcessosSiplanIaReadOnly enriquece roboFalha apenas quando há status erro/falha', async () => {
    // Sem erro -> zero queries extras
    const okQuery = vi.fn().mockResolvedValue({
      rows: [
        {
          id: '100',
          webri_identificador: null,
          protocolo_local: 654168,
          numero_protocolo_externo: '654168',
          natureza_siplan_ri_descricao: 'Escritura',
          robo_status: 'concluido',
          robo_atualizado_em: '2026-12-21T14:47:00Z',
          data_base_protocolo: null,
          data_limite_validade: null,
          data_limite_tem_pendencia: false,
          encerrado_em: null,
          tem_resumo_escritura: true,
          matriculas: ['124230'],
        },
      ],
    });
    const okItems = await listarFilaProcessosSiplanIaReadOnly({}, { query: okQuery });
    expect(okQuery).toHaveBeenCalledTimes(1);
    expect(okItems[0].roboFalha).toBeUndefined();

    // Com erro -> combina robo_falha_processamento + robo_processo_etapa
    const errQuery = vi.fn(async (sql: string) => {
      if (sql.includes('FROM public.recepcao_processos')) {
        return {
          rows: [
            {
              id: '3292',
              webri_identificador: null,
              protocolo_local: null,
              numero_protocolo_externo: '654182',
              natureza_siplan_ri_descricao: 'Venda e Compra Simples - Escritura',
              robo_status: 'erro',
              robo_atualizado_em: '2026-12-21T19:10:01Z',
              data_base_protocolo: null,
              data_limite_validade: null,
              data_limite_tem_pendencia: false,
              encerrado_em: null,
              tem_resumo_escritura: true,
              matriculas: ['13552', '13553'],
            },
          ],
        };
      }
      if (sql.includes('FROM public.robo_falha_processamento')) {
        return {
          rows: [
            {
              recepcao_processo_id: '3292',
              etapa: 'EXAME_E_ATOS',
              motivo: 'tempo_excedido',
              mensagem: 'Tempo máximo de 22 min excedido na etapa EXAME_E_ATOS.',
              duracao_segundos: 1296,
              tempo_limite_segundos: 1296,
              tentativas: 1,
              status: 'aberta',
              atualizado_em: '2026-12-21T19:10:01Z',
            },
          ],
        };
      }
      if (sql.includes('FROM public.robo_processo_etapa')) {
        return {
          rows: [
            {
              recepcao_processo_id: '3292',
              etapa: 'ATOS_REGISTRO',
              mensagem_erro: 'Tempo máximo excedido.',
            },
          ],
        };
      }
      return { rows: [] };
    });

    const errItems = await listarFilaProcessosSiplanIaReadOnly({}, { query: errQuery });
    expect(errQuery).toHaveBeenCalledTimes(3);
    expect(errItems[0].roboFalha).toMatchObject({
      etapa: 'EXAME_E_ATOS',
      etapaDetalhe: 'ATOS_REGISTRO',
      motivo: 'tempo_excedido',
      duracaoSegundos: 1296,
      tempoLimiteSegundos: 1296,
    });

    // Degradação graciosa se robo_falha_processamento falhar
    const degradedQuery = vi.fn(async (sql: string) => {
      if (sql.includes('FROM public.robo_falha_processamento')) {
        throw new Error('permission denied');
      }
      if (sql.includes('FROM public.robo_processo_etapa')) {
        return {
          rows: [
            {
              recepcao_processo_id: '3292',
              etapa: 'ATOS_REGISTRO',
              mensagem_erro: 'Falha na minuta.',
            },
          ],
        };
      }
      return {
        rows: [
          {
            id: '3292',
            webri_identificador: null,
            protocolo_local: null,
            numero_protocolo_externo: '654182',
            natureza_siplan_ri_descricao: 'Escritura',
            robo_status: 'erro',
            robo_atualizado_em: '2026-12-21T19:10:01Z',
            data_base_protocolo: null,
            data_limite_validade: null,
            data_limite_tem_pendencia: false,
            encerrado_em: null,
            tem_resumo_escritura: false,
            matriculas: [],
          },
        ],
      };
    });
    const degradedItems = await listarFilaProcessosSiplanIaReadOnly({}, { query: degradedQuery });
    expect(degradedItems[0].roboFalha).toMatchObject({
      etapa: 'ATOS_REGISTRO',
      etapaDetalhe: 'ATOS_REGISTRO',
      mensagem: 'Falha na minuta.',
    });
  });

  it('enriquece titulares com CPF/CNPJ de public.matriculajson e degrada graciosamente em falha', async () => {
    const enriquecidos = enriquecerTitularesComDocumentosMatriculaJson(
      [
        {
          nome: 'FABIANA DE OMENA DEOGENES PESSOA',
          documento: '236357700',
          tipoDocumento: 'RG',
          percentual: '50%',
          dataAtualizacao: '2026-12-01T11:29:16.318Z',
          matriculajsonId: 690,
        },
        {
          nome: 'EDUARDO PIERETTI PESSOA',
          documento: '185826684',
          tipoDocumento: 'RG',
          percentual: '50%',
          dataAtualizacao: '2026-12-01T11:29:16.318Z',
          matriculajsonId: 690,
        },
      ],
      new Map([
        [
          690,
          [
            {
              nome: 'FABIANA DE OMENA DEOGENES PESSOA',
              documentos: [
                { tipo: 'RG', numero: '23.635.770-0-SSP/SP' },
                { tipo: 'CPF/MF', numero: '194.806.208-98' },
              ],
            },
            {
              nome: 'EDUARDO PIERETTI PESSOA',
              documentos: [
                { tipo: 'RG', numero: '18.582.668-4-SSP/SP' },
                { tipo: 'CPF/MF', numero: '115.811.578-43' },
              ],
            },
          ],
        ],
      ])
    );

    expect(enriquecidos[0]).toMatchObject({
      nome: 'FABIANA DE OMENA DEOGENES PESSOA',
      tipoDocumento: 'CPF',
      documento: '19480620898',
    });
    expect(enriquecidos[0].documentos).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ tipo: 'CPF', numero: '194.806.208-98' }),
        expect.objectContaining({ tipo: 'RG', numero: '23.635.770-0-SSP/SP' }),
      ])
    );
    expect(enriquecidos[1]).toMatchObject({
      tipoDocumento: 'CPF',
      documento: '11581157843',
    });

    // Degradação graciosa no fluxo completo de consultarDossieQualificacaoSiplanIaReadOnly
    const fakePool: SiplanIaQueryable = {
      query: vi.fn(async (sql: string) => {
        if (sql.includes('FROM public.recepcao_processos')) {
          return {
            rows: [
              {
                id: 1051,
                webri_identificador: null,
                protocolo_local: 651853,
                numero_protocolo_externo: '651853',
                natureza_siplan_ri_descricao: 'Escritura',
                robo_status: 'concluido',
                robo_atualizado_em: '2026-12-16T14:04:06.200Z',
                data_base_protocolo: null,
                data_limite_validade: null,
                data_limite_tem_pendencia: false,
                encerrado_em: null,
                resumo_escritura_json: null,
                verificacoes_robo_json: null,
                resumo_escritura_extraido_em: null,
              },
            ],
          };
        }
        if (sql.includes('FROM public.recepcao_processo_matriculas')) {
          return {
            rows: [
              {
                id: '30',
                recepcao_processo_id: '1051',
                numero_matricula: '144277',
                numero_matricula_normalizado: '144277',
                matricula_id: '144277',
                ordem: 1,
                origem: 'TITULO',
                dados_complementares_json: null,
              },
            ],
          };
        }
        if (sql.includes('FROM public.titularidade_matricula_json')) {
          return {
            rows: [
              {
                numero_matricula: 144277,
                matriculajson_id: 690,
                nome: 'FABIANA DE OMENA DEOGENES PESSOA',
                documento: '236357700',
                tipo_documento: 'RG',
                percentual: '50%',
                dataatualizacao: '2026-12-01T11:29:16.318Z',
              },
            ],
          };
        }
        if (sql.includes('FROM public.matriculajson mj')) {
          throw new Error('simulated jsonb error');
        }
        return { rows: [] };
      }),
    };

    const dossie = await consultarDossieQualificacaoSiplanIaReadOnly(
      { recepcaoProcessoId: 1051 },
      fakePool
    );
    expect(dossie?.matriculas[0].titulares[0]).toMatchObject({
      nome: 'FABIANA DE OMENA DEOGENES PESSOA',
      tipoDocumento: 'RG',
      documento: '236357700',
    });
  });
});
