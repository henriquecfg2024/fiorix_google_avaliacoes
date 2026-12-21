# Fase 1 — Qualificação Registral FIORIX (`fiorix_ia` + Leitura `SiplanIA`)

Guia prático de implantação da parceria entre o **`SRVSIPLANIA\SiplanIA`** (OCR avançado + robô horário de Contraditório, Extrato e Pré-Qualificação) e o novo banco exclusivo **`fiorix_ia`** (`PostgreSQL + pgvector`).

---

## 1. Dicionário Real Confirmado no `SRVSIPLANIA` (`10.0.0.6` · Base `SiplanIA`)

Levantamento executado em modo **100% somente leitura** (`default_transaction_read_only=on`, `statement_timeout=10000ms`) em `21/12/2026`.

- **Privilégios confirmados:** a role `fiorix_reader` já é membro de `pg_read_all_data` e `pg_read_all_stats` (**sem necessidade de novo `GRANT` pelo DBA**).
- **Extensões instaladas no `SiplanIA`:** `plpgsql 1.0`, `unaccent 1.1` (não instalar `pgvector` no `SiplanIA`).
- **Adaptador implementado:** [siplania-qualificacao-readonly.ts](file:///b:/henrique-dev/Google-avaliacoes/fiorix-connector/src/db/siplania-qualificacao-readonly.ts) (4 funções indexadas, `zod`, degradação graciosa e sem leitura de colunas `base64_*`).

| Camada | Tabelas Reais (+ Volume) | Uso no FIORIX |
|---|---|---|
| **Fila, Robô Horário & Extrato** | `public.recepcao_processos` (3.247), `public.robo_processo_etapa` (52.896), `public.arquivo_robo_processado` (16.198) | Fila, prazos, carimbo `robo_atualizado_em`, `resumo_escritura_json` |
| **PDFs & OCR por Página (Painel 1)** | `public.recepcao_documentos` (22.181), `public.pagina_documento_ocr` (103.240) | Caminho/nome do título/anexos + OCR paginado com `posicoes_json` |
| **Matrículas LV2 (Painel 2)** | `public.recepcao_processo_matriculas` (4.789), `public.matricula` (270.072), `public.matricula_pagina` (874.652) | Vínculo protocolo ↔ matrícula e apoio OCR do Livro 2 |
| **Gêmeo Pré-Extraído** | `public.titularidade_matricula_json` (4.370), `public.indisponibilidade_matricula_json` (793), `public.filiacao_matricula_json` (5.874), `public.exame_matricula_referencia` (2.327) | Titulares, indisponibilidades (`ativa`), filiação e `ultimo_ato_sequencia_webri` |
| **Contraditório & Exame IA** | `public.contraditorio_gravacao_webri` (629), `public.historico_exames` (1.556), `public.historico_exame_perguntas` (15.070), `public.protocolo_pendencia` (11.114) | Base para a 2ª Opinião Forense contra `fiorix_ia` (`pgvector`) |
| **Atos, Minutas, Custas & VVR** | `public.ato_processo` (2.482), `public.ato_processo_json` (2.482), `public.ato_processo_texto_versao` (2.498), `public.ato_processo_nota_registro` (2.453), `public.vvr_resultados` (406) | Minutas prévias, custas JSONB e VVR/ITBI-SP |
| **Espelho WebRI no Postgres** | Schema `webri_espelho.*` (`recepcoes`, `pessoas`, `reais`, `titulos_participantes`, `titulos_real`, `sinc_execucao`) | Apoio de conferência indexada |

*(O script de diagnóstico permanece em [diagnostico_siplania_robo_readonly.sql](file:///b:/henrique-dev/Google-avaliacoes/fiorix-connector/sql/diagnostico_siplania_robo_readonly.sql) para futuras auditorias de schema após updates da Siplan.)*

---

## 2. Onde Hospedar o Banco Exclusivo `fiorix_ia`

| Fase | Estratégia | Justificativa |
|---|---|---|
| **Fase 1 — Piloto (Recomendada)** | **Híbrida:** PostgreSQL 17/18 dedicado com `pgvector` na nuvem (`sa-east-1`, isolado do banco transacional do FIORIX) + **binários `.KEN`/PDF 100% locais no `SRVFILES`** (`:8765` LAN) | Lançamento rápido, latência baixa no `fiorix.app`, zero disputa de CPU/RAM com `SRVSQL`, `SRVFILES` ou `SRVSIPLANIA`. |
| **Fase 2 — Escala Total (Opcional)** | VM local dedicada **`SRVFIORIXIA`** (`10.0.0.x`, 4–8 vCPUs, 16–32 GB RAM, SSD NVMe) com `pgvector` + `pgvectorscale` (DiskANN) | Pré-indexa integralmente as ~269 mil matrículas (867 mil páginas) com tráfego 100% na LAN. |

> **Proibição arquitetural:** nunca instalar `pgvector` ou criar tabelas da IA dentro de `SRVSQL\WEBRI`, `SRVFILES` ou `SRVSIPLANIA\SiplanIA`.

---

## 3. Contrato do Futuro Adaptador `siplania-titulos-readonly.ts`

Após o mapeamento real de `Q1–Q3`, implementar no `fiorix-connector` seguindo o mesmo padrão blindado de [siplania-readonly.ts](file:///b:/henrique-dev/Google-avaliacoes/fiorix-connector/src/db/siplania-readonly.ts):

- Pool exclusivo `fiorix_reader` com `options: '-c default_transaction_read_only=on'`, `statement_timeout: 10000`, `lock_timeout: 2000`, `max: 3`.
- Leitura **apenas por cursor incremental** (`ia_siplania_sync_cursor`) ou por chave direta de protocolo — jamais *full table scan*.
- Validação de payload com **`zod`** e degradação graciosa: se uma atualização futura da Siplan alterar nome de coluna, o FIORIX continua abrindo o dossiê normalmente com aviso honesto de indisponibilidade parcial.
- Carimbo obrigatório `siplania_robo_executado_em` visível na UI para alertar sobre o *delay* de até 59 minutos do robô horário.

---

## 4. Checklist de Governança e Segurança

- [ ] **Zero escrita em `.KEN`:** toda lavratura, Selo Digital e assinatura final permanecem exclusivamente no WebRI.
- [ ] **Gate Nominal (Lei nº 8.935/1994, art. 20):** perfil técnico (`ADMIN`/`MASTER`) não concede competência registral; `HOMOLOGADO_PARA_WEBRI` exige `OFICIAL`, `OFICIAL_SUBSTITUTO` ou `ESCREVENTE_AUTORIZADO` + confirmação ao vivo de contraditório/CNIB/Constrijud.
- [ ] **LGPD & Prompt Injection:** nenhum dado pessoal em logs; texto vindo de OCR/títulos tratado sempre como dado não confiável.
- [ ] **Vigência Temporal & Alarme de Modelos:** nunca deletar dispositivos revogados; fechar `vigencia_fim`, marcar `REVOGADO` e deixar a trigger `tg_ia_norma_chunk_revogacao` marcar os modelos afetados como `REVISAO_OBRIGATORIA`.
- [ ] **Memorial dos Servidores:** registrar em [catalog.ts](file:///b:/henrique-dev/Google-avaliacoes/fiorix/src/lib/memorial-infraestrutura/catalog.ts) na mesma entrega em que qualquer `GRANT SELECT` for aplicado no `SRVSIPLANIA`.
