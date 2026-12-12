# Dossiê de Revisão Jurídica e Contábil (`A_VALIDAR`) — FIORIX › Aprenda Mais

> **Escopo:** Passo 1 do roteiro de produção ([PRODUCAO.md](./PRODUCAO.md)) — conferência jurídica e tributária integral das normas no Radar, alíquotas parametrizadas e conteúdo do **Tema 1** (`reforma-tributaria-jan-2027` — *Reforma Tributária — Jan/2027 (fase de adaptação)*) antes da implantação em produção.  
> **Governança:** a publicação em produção exige revisão aprovada por **segunda pessoa (`ADMIN` ou `MASTER`)** distinta do curador e do último editor (`revisaoHash === hashConteudo`). Recomenda-se concluir esta etapa até **25/12/2026** para que o aviso obrigatório `T-7 dias` antes de `01/01/2027` seja entregue na Agenda Inteligente.

---

## Bloco A — Normas Globais no Radar (`A_VALIDAR`) & Fila Manual

### A.1 Normas já cadastradas no Radar (`/aprenda-mais/radar`)

Todas as normas abaixo permanecem com status **`A_VALIDAR`** até validação explícita pelo perfil `MASTER` após conferência jurídica:

| # | Tipo / Nº / Ano | Órgão | Título | URL Oficial (Allowlist HTTPS) | Situação da Ingestão (Neon) | Decisão Jurídica |
|---|---|---|---|---|---|---|
| 1 | `EC 132/2023` | Congresso Nacional | Emenda Constitucional nº 132/2023 | https://www.planalto.gov.br/ccivil_03/constituicao/emendas/emc/emc132.htm | `0` dispositivos (timeout de 15s em `www.planalto.gov.br` — ver [CARGA_NORMAS.md](./CARGA_NORMAS.md)) | [x] **Promovida para `VALIDADO`** em 12/12/2026 (`Henrique Master`, texto integral pendente de carga manual) |
| 2 | `LC 214/2025` | Presidência da República | Lei Complementar nº 214/2025 | https://www.planalto.gov.br/ccivil_03/leis/lcp/lcp214.htm | `0` dispositivos (timeout de 15s em `www.planalto.gov.br` — ver [CARGA_NORMAS.md](./CARGA_NORMAS.md)) | [x] **Promovida para `VALIDADO`** em 12/12/2026 (`Henrique Master`, texto integral pendente de carga manual) |
| 3 | `LEI_SP 11.331/2002` | ALESP | Lei Estadual SP nº 11.331/2002 | https://www.al.sp.gov.br/repositorio/legislacao/lei/2002/lei-11331-26.12.2002.html | **92 dispositivos** (`v1`, `utf-8`) | [x] **Promovida para `VALIDADO`** em 12/12/2026 (`Henrique Master`) |
| 4 | `NT_NFSE Portal/2026` | RFB / CGNFSE | Portal da Nota Fiscal de Serviço Eletrônica Nacional (NFS-e) | https://www.gov.br/nfse | **1 dispositivo** (`v1`, `utf-8`) | [x] **Promovida para `VALIDADO`** em 12/12/2026 (`Henrique Master`) |

### A.2 Fila de normas pendentes de confirmação de URL oficial ou inclusão manual (`5` itens)

| # | Referência | Órgão | Motivo técnico da pendência | Decisão / URL oficial confirmada pelo Jurídico |
|---|---|---|---|---|
| 1 | Resolução do Senado — Alíquota de Referência 2027 (origem PRS 76/2026) | Senado Federal | Aguarda confirmação da URL oficial promulgada em `legis.senado.leg.br` / DOU. | [ ] Incluir na revisão · URL: `_________________` |
| 2 | Atos normativos da RFB sobre CBS e cronograma do split payment | Receita Federal do Brasil | Aguarda seleção e confirmação das INs/Portarias específicas em `normas.receita.fazenda.gov.br`. | [ ] Incluir na revisão · URL: `_________________` |
| 3 | Resoluções do Comitê Gestor do IBS (CGIBS) | CGIBS | Domínio oficial dedicado ainda fora da allowlist fixa até confirmação institucional. | [ ] Aguardar definição de domínio oficial |
| 4 | Leis Complementares posteriores da Reforma Tributária | Congresso Nacional / Planalto | Inclusão após promulgação oficial e validação jurídica humana (`A_VALIDAR`). | [ ] Não aplicável agora · [ ] Incluir ato: `_________` |
| 5 | NSCGJ-SP Tomo II, Cap. XX e Provimentos CNJ pertinentes | TJSP / CNJ | Atos em formato consolidado/PDF ou alteração de layouts DICOGE/Selo Digital (`02/01/2027`) para curadoria manual. | [ ] Aguarda publicação/layout DICOGE |

---

## Bloco B — Parâmetros Tributários (`AprendaMaisTaxRate` e `taxEngine7RI.ts`)

Valores semeados em `scripts/aprenda-mais/seed-tema-reforma-2027.ts` para vigência inicial **`2027-01-01`**:

| Parâmetro | Valor atual no sistema | Base / Observação atual (`A_VALIDAR`) | Decisão Contábil / Jurídica |
|---|---|---|---|
| `CBS` (`aliquotaPpm`) | `104.000 ppm` (**10,4%**) | Premissa de referência de `10,5%` (PRS 76/2026) menos `0,1 p.p.` de transição em 2027–2028. Comunicado ANOREG/SP de 11/12/2026 menciona `10,5%` sobre as tabelas de 2027 (`A_VALIDAR`). | [x] **Manter `10,4%`** (aprovado em 12/12/2026, mantendo referência `10,5% A_VALIDAR`) |
| `IBS_UF` (`aliquotaPpm`) | `500 ppm` (**0,05%**) | Parcela estadual de transição em 2027–2028 (`EC 132/2023`). | [x] **Confirmado `0,05%`** (12/12/2026) |
| `IBS_MUN` (`aliquotaPpm`) | `500 ppm` (**0,05%**) | Parcela municipal de transição em 2027–2028 (`EC 132/2023`). | [x] **Confirmado `0,05%`** (12/12/2026) |
| `splitObrigatorio` | `false` (desligado) | Sem *split payment* obrigatório em jan/2027; recolhimento por apuração do Oficial (débitos − créditos). | [x] **Confirmado `false` para jan/2027** (12/12/2026) |
| Cenário de base padrão no Simulador | `TABELA_SP_EXCETO_MUNICIPIO` (comparável a `LIQUIDA` e `BRUTA`) | Alinhado ao Comunicado conjunto de 11/12/2026 (exclui apenas rubrica `Município`/ISS), mantendo comparação com tese setorial `LIQUIDA` (`A_VALIDAR`) e `BRUTA`. | [x] **Confirmado cenário padrão `TABELA_SP_EXCETO_MUNICIPIO`** (12/12/2026) |
| Regra de arredondamento padrão | `LEI_SP_11331_3A_CASA` (3ª casa `≤ 5` para menos; `≥ 6` para mais; `IBS < R$ 0,01` com 3ª casa `≤ 5` → `R$ 0,00`) | Adotado por analogia ao § 1º do art. 6º da Lei Estadual SP nº 11.331/2002 conforme Comunicado ANOREG/SP de 11/12/2026 (mantendo `ROUND_HALF_UP` para comparação). | [x] **Confirmado critério Lei SP 11.331** (12/12/2026) |

---

## Bloco C — Matriz de Decisão dos Pontos `A_VALIDAR` do Tema 1 (`RV-01` a `RV-08`)

| ID | Onde aparece | Redação / Premissa atual sinalizada | Questão objetiva para parecer jurídico/contábil | Decisão |
|---|---|---|---|---|
| **RV-01** | `M1`, `Destaques`, `FAQ base-calculo-repasses-sp` | Base `TABELA_SP_EXCETO_MUNICIPIO` vs. tese setorial de `Base Líquida` apenas sobre a parcela do Registrador (`A_VALIDAR`) vs. `Base Bruta`. | Qual orientação institucional o 7º RI adotará em `01/01/2027` para apuração e destaque fiscal nas guias e NFS-e? | [x] **Aprovado texto atual** (padrão `TABELA_SP_EXCETO_MUNICIPIO`, mantendo `Base Líquida A_VALIDAR` e `Base Bruta` no Simulador — 12/12/2026) |
| **RV-02** | `M1`, `FAQ arredondamento-tabela-11-12-2026` | Tabela eletrônica provisória de `01/01` a `07/01/2027`, nova tabela com UFESP 2027 em `08/01/2027`, adequação de layouts DICOGE/Selo Digital/Portal TJSP a partir de `02/01/2027` (`A_VALIDAR`) e arredondamento na 3ª casa decimal (§ 1º art. 6º Lei SP 11.331/2002 por analogia). | Confirmar os marcos do Comunicado de 11/12/2026 e eventual publicação do layout oficial pelo DICOGE/TJSP antes do go-live. | [x] **Aprovado texto atual** (mantendo `A_VALIDAR` para a espera dos layouts DICOGE/TJSP de 02/01/2027 — 12/12/2026) |
| **RV-03** | `M2` (item 0 / premissa) | Momento exato do fato gerador sobre depósito prévio configurável (`"no pagamento"` ou `"na prática do ato"`) até validação normativa definitiva (`A_VALIDAR`). | Definir orientação padrão para a equipe do Financeiro e recepção em jan/2027. | [x] **Manter `A_VALIDAR`** (configurável `"no pagamento"` ou `"na prática do ato"` até definição normativa final — 12/12/2026) |
| **RV-04** | `M2` (item 4), `FAQ estorno-nota-devolutiva` | Em nota devolutiva sem ato e sem NFS-e emitida: restituição integral; se a NFS-e já tiver sido emitida, cancelar/ajustar o documento fiscal e o débito na apuração (`A_VALIDAR`). | Confirmar procedimento fiscal/contábil municipal para cancelamento ou substituição de NFS-e na Prefeitura de São Paulo após devolução do título. | [x] **Aprovado texto atual** (mantendo `A_VALIDAR` para o procedimento de cancelamento/substituição de NFS-e na Prefeitura de SP — 12/12/2026) |
| **RV-05** | `M2` (item 5), `Destaques` | Consulta formulada em `09/12/2026` à Secretaria Municipal da Fazenda de São Paulo sobre emissão de NFS-e vinculando CPF do titular a CNPJ técnico de natureza jurídica `303-4` ou `413-8` (`A_VALIDAR`); ISS incidente por dentro na Capital sem integrar base IBS/CBS. | Registrar resposta oficial da Prefeitura de SP e instrução operacional de emissão da NFS-e no CNPJ técnico/CPF. | [x] **Aprovado texto atual** (mantendo `A_VALIDAR` enquanto aguarda resposta oficial da SEFAZ-SP à consulta de 09/12/2026 — 12/12/2026) |
| **RV-06** | `Destaques`, `FAQ aliquotas-referencia-2027` | CBS `10,4%` (`10,5%` referência `A_VALIDAR` − `0,1 p.p.`) + IBS `0,1%` (`0,05%` + `0,05%`), sem split payment em jan/2027. | Confirmar se o texto exibido à equipe explicará expressamente `10,4%` (com transição) ou `10,5%` conforme tabela provisória da entidade de classe. | [x] **Mantido `CBS 10,4%`** (`10,5%` referência `A_VALIDAR` − `0,1 p.p.`) + `IBS 0,1%`, sem split em jan/2027 (12/12/2026) |
| **RV-07** | `M4` | Créditos de insumos com fornecedores do Simples Nacional limitados ao tributo efetivamente destacado conforme regime aplicável (`A_VALIDAR`). | Validar orientação aos lançamentos contábeis sobre comprovação de recolhimento pelo fornecedor (nota + comprovante de pagamento) e regras do Simples Nacional. | [x] **Aprovado texto atual em `M4`** (créditos na apuração mensal mediante nota + comprovante; Simples Nacional mantido como `A_VALIDAR` — 12/12/2026) |
| **RV-08** | `M1` | Ordem padronizada de 11 colunas na tabela 2027 (`Registrador / Tabelião` → `Estado` → `Secretaria da Fazenda` → `Tribunal de Justiça` → `Ministério Público` → `Fundo do Registro Civil` → `Santa Casa` → `Município` → `IBS` → `CBS` → `Total`). | Confirmar nomenclatura e exibição nos demonstrativos internos e espelhos de guia da serventia. | [x] **Aprovada integralmente** a ordem padronizada de 11 colunas em `M1` (Comunicado ANOREG/SP 11/12/2026 — 12/12/2026) |

---

## Bloco D — Textos Integrais Atuais do Tema 1 para Conferência Direta

*(Transcrição fiel de `scripts/aprenda-mais/seed-tema-reforma-2027.ts` — `reforma-tributaria-jan-2027`, departamento `Financeiro`, impacto `ALTO`, vigência `2027-01-01`, `exigeCiencia = true`.)*

### D.1 Destaques ("O que muda")
1. CBS 10,4% devida: referência de 10,5% (`A_VALIDAR`) menos 0,1 p.p. de transição em 2027–2028.
2. IBS 0,1% em 2027–2028: 0,05% estadual + 0,05% municipal.
3. Sem split payment em jan/2027: recebimento integral da guia e recolhimento por apuração.
4. NFS-e com destaque de IBS/CBS e consulta sobre CNPJ técnico na Capital (`A_VALIDAR`).
5. ISS / rubrica Município mantido integralmente em 2027 (não integra base IBS/CBS).
6. Créditos de insumos na apuração mensal mediante guarda de nota fiscal e comprovante.

### D.2 Módulos (`M1`–`M4`)

- **M1 — `1. Segregação da Tabela SP & Padronização 2027`**
  - Cita `Lei Estadual SP nº 11.331/2002, art. 19` quanto aos repasses legais embutidos nas guias paulistas.
  - Lista a ordem de 11 colunas do Comunicado ANOREG/SP de 11/12/2026 (`Município` em substituição a ISS, sem integrar base IBS/CBS).
  - Compara cenários `Tabela SP exceto Município`, `Base Líquida` (`A_VALIDAR`) e `Base Bruta`.
  - Registra tabela eletrônica provisória `01/01–07/01/2027`, tabela com UFESP 2027 a partir de `08/01/2027` e espera por layouts DICOGE/TJSP para `02/01/2027` (`A_VALIDAR`).
  - Define arredondamento padrão na 3ª casa decimal (§ 1º do art. 6º da Lei Estadual SP nº 11.331/2002 por analogia), zerando IBS abaixo de `R$ 0,01` quando a 3ª casa for `≤ 5`.
- **M2 — `2. Depósito Prévio, Prenotação e Devoluções`**
  - Mantém configurável o fato gerador sobre depósito prévio (`A_VALIDAR`).
  - Descreve o fluxo: passivo na prenotação → qualificação → emissão de NFS-e e conciliação no registro → restituição integral em nota devolutiva sem ato (e cancelamento/ajuste se NFS-e já tiver sido emitida, `A_VALIDAR`) → aguardando resposta da Fazenda Municipal da Capital à consulta de 09/12/2026 sobre CNPJ técnico (`A_VALIDAR`).
- **M3 — `3. Recolhimento por Apuração & Conciliação Bancária`**
  - Explica ausência de *split payment* obrigatório em jan/2027, segregação financeira entre `Provisão de IBS/CBS`, `Conta Custódia (Repasses SP)` e `Conta Movimento (Serventia)` e checklist diário de fechamento (guia × NFS-e × devoluções).
- **M4 — `4. Créditos de Insumos`**
  - Explica que créditos não alteram cada guia e entram apenas na apuração mensal; exemplifica insumos típicos da serventia; exige extinção do débito pelo fornecedor (nota + comprovante de pagamento) e sinaliza limite em fornecedores do Simples Nacional (`A_VALIDAR`).

### D.3 FAQs do Tira-Dúvidas (`7` perguntas)
1. `estorno-nota-devolutiva` — *Como funciona o estorno quando o título é devolvido com nota devolutiva?* (`ESTORNO`)
2. `split-payment-jan-2027` — *Existe split payment obrigatório em janeiro de 2027?* (`SPLIT`)
3. `base-calculo-repasses-sp` — *Qual a base de cálculo entre parcela do Oficial e repasses da Tabela SP?* (`BASE`)
4. `creditos-insumos-cbs` — *Como aproveitar créditos de insumos na apuração mensal?* (`CREDITOS`)
5. `deposito-previo-conciliacao` — *Como conciliar depósito prévio recebido na prenotação?* (`DEPOSITO`)
6. `aliquotas-referencia-2027` — *Quais alíquotas de CBS e IBS vigem em janeiro de 2027?* (`ALIQUOTA`)
7. `arredondamento-tabela-11-12-2026` — *Como funciona o arredondamento e a exclusão do Município no comunicado de 11/12/2026?* (`TABELA_11_12_2026`)

---

## Bloco E — Termo de Revisão e Próximo Passo Operacional

1. **Após decisão jurídica/contábil sobre `RV-01` a `RV-08`:**
   - Caso haja ajuste de texto ou alíquotas antes da implantação, refletir em `/aprenda-mais/gestao` (ou no script de carga oficial quando autorizado) e em `AprendaMaisTaxRate`.
   - No Radar (`/aprenda-mais/radar`), o perfil `MASTER` promove para `VALIDADO` somente as normas integralmente conferidas.
   - A aprovação do Tema 1 (`EM_REVISAO → PUBLICADO`) será efetuada por `ADMIN` ou `MASTER` **diferente** do curador, somente quando o roteiro de [PRODUCAO.md](./PRODUCAO.md) atingir o **Passo 7** (preferencialmente até **25/12/2026**).

| Papel | Nome | Assinatura / Registro | Data |
|---|---|---|---|
| **Curadoria / Conteúdo** | Henrique Master *(conferência inicial em produção aprovada)* | Aprovado via revisão guiada | 12/12/2026 |
| **Parecer Jurídico** | ________________________ | ________________________ | ____/____/2026 |
| **Parecer Contábil / Fiscal** | ________________________ | ________________________ | ____/____/2026 |
| **Revisor `ADMIN`/`MASTER` (2ª pessoa)** | ________________________ | *(Aprovar e Publicar em `/aprenda-mais/gestao`)* | ____/____/2026 |

---
*Ferramenta de apoio interno. Não substitui parecer jurídico/contábil.*
