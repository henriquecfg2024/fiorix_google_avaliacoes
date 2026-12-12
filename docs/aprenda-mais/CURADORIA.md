# Guia de Curadoria — FIORIX › Aprenda Mais

Este guia orienta a criação, revisão e publicação de novos temas internos em `/aprenda-mais/gestao` sem necessidade de alterar código-fonte (exceto novas ferramentas interativas registradas em `src/lib/aprenda-mais/ferramentas/registry.ts`).

## 1. Critérios de Impacto e Departamentos

- **Impacto `ALTO`:** alteração legal/normativa ou tributária que muda rotina operacional, cobrança, qualificação registral ou obrigações acessórias.
- **Impacto `MEDIO`:** ajuste procedimental relevante com adaptação parcial da equipe.
- **Impacto `BAIXO`:** comunicado informativo ou atualização pontual de referência.
- **Departamentos:** selecione um ou mais departamentos ativos de `fiorix_departamentos` ou deixe a lista vazia para marcar **`TODOS`** os colaboradores do cartório.

## 2. Modelo de Tema (Estrutura Mínima)

1. **Identificação:** `slug` (kebab-case `a-z0-9-`), título objetivo, resumo executivo e `dataEfeito` (`AAAA-MM-DD`).
2. **Destaques ("O que muda"):** até 12 bullets diretos respondendo o que muda na rotina.
3. **Módulos didáticos:** chave (`M1`, `M2`...), ordem e texto em Markdown seguro (sem HTML embutido; links externos apenas `https://`).
4. **FAQs do Tira-dúvidas:** pergunta, palavras-chave, passos práticos (`resumoPratico`) e `normaIds` reais vinculados ao Radar.
5. **Exigência de Ciência:** marque `exigeCiencia = true` sempre que o tema alterar procedimento operacional ou prazo legal.

## 3. Fluxo Obrigatório de Revisão por Duas Pessoas

1. **Criação / Edição (`RASCUNHO`):** `MASTER`, `ADMIN` ou `SUBSTITUTO` edita o conteúdo e vincula normas/ferramentas.
2. **Envio para Revisão (`EM_REVISAO`):** o curador submete o rascunho. Leitores comuns (`FINANCEIRO`, `COLABORADOR`, `USER`, `RH`) ainda não visualizam o tema.
3. **Aprovação por Segunda Pessoa (`ADMIN` ou `MASTER`):**
   - **Proibição de autoaprovação:** o revisor **não** pode ser o curador nem o último editor do tema.
   - O sistema grava `revisadoPorId`, `revisadoEm` e `revisaoHash` idêntico ao `hashConteudo` vigente.
   - **Devolução:** caso haja inconsistência jurídica/operacional, o revisor devolve o tema para `RASCUNHO` registrando o motivo obrigatório em auditoria.
   - Qualquer alteração posterior no texto invalida automaticamente `revisaoHash`.
4. **Publicação (`PUBLICADO`):** `ADMIN` ou `MASTER` publica o tema aprovado. Se um tema já publicado sofrer edição material, sua `versao` é incrementada (`v2`, `v3`...) e volta a `RASCUNHO` para nova revisão, exigindo nova ciência dos colaboradores após republicação.

## 4. Checklist de Revisão Jurídica e Operacional

- [ ] Nenhuma norma, artigo, data ou URL foi redigida de memória; pontos pendentes estão sinalizados com **`A_VALIDAR`**.
- [ ] Todos os links externos pertencem a portais oficiais em `HTTPS`.
- [ ] Departamentos selecionados correspondem exatamente às equipes impactadas.
- [ ] O rodapé legal padrão está preservado nas orientações internas.
