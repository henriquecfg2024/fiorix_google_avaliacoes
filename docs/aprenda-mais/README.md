# FIORIX › Aprenda Mais

Hub permanente de capacitação contínua, reciclagem de aprendizado e novidades jurídicas cartorárias do **7º Oficial de Registro de Imóveis da Capital – SP**.

## Pilares da Experiência dos Colaboradores

- **Estudar:** trilhas organizadas por módulos didáticos, filtros por área em português (`Fiscal & Tributário`, `Registral`, `Normativo CNJ / CGJ-SP`, etc.), ferramentas práticas e Tira-dúvidas, com progresso local de leitura por módulo (`localStorage`) e navegação sequencial entre módulos.
- **Reciclagem do Aprendizado:** área dedicada aos temas já concluídos (`CIENTE`) e acervo arquivado para revisão periódica, incluindo botão **Iniciar reciclagem dos módulos** dentro da página do tema sem alterar o registro formal de ciência no banco.
- **Novidades Jurídicas Cartorárias:** destaque para temas `REGISTRAL`, `NORMATIVO_CNJ_CGJ` e `FISCAL` e atos monitorados no Radar Normativo com filtros por esfera jurídica (`CNJ`, `Corregedoria / CGJ-SP`, `Estadual (SP)`, `Federal`, `Municipal`).

## Arquitetura (Entrega 1 — Base)

- **Multi-tenant & RBAC:** toda consulta e mutação no banco filtra por `tenantId` e passa por `requireAuth()`, `isAprendaMaisEnabledForRole()` e controle efetivo em `src/lib/aprenda-mais/http.ts` (`canUserAccessAprendaMais` / `canUserAccessAprendaMaisGestao`) integrado às **Permissões de Menu** (`aprenda_mais_hub` e `aprenda_mais_gestao` em `src/lib/nav-permissions/`).
  - **Hub de leitura (`/aprenda-mais`, `/aprenda-mais/[slug]`, `/aprenda-mais/radar`):** pode ser acessado por **qualquer usuário autenticado com permissão concedida** em `/configuracoes/permissoes-menu` (por perfil, departamento ou exceção individual `ALLOW`, inclusive `VISITANTE`), e bloqueado imediatamente quando revogado (`DENY`). Na ausência de regra explícita, vale a visibilidade padrão do legado (`MASTER`, `ADMIN`, `SUBSTITUTO`, `RH`, `USER`, `COLABORADOR`, `FINANCEIRO`).
  - `FINANCEIRO`: perfil de menor privilégio com acesso padrão apenas ao **Aprenda Mais** (`/aprenda-mais`) e páginas pessoais comuns (`minha-conta`, `minha-it`, `mensagens`, `comunicados`).
  - `MASTER` (no escopo atual do FIORIX): perfil administrativo máximo do cartório/SaaS — único papel habilitado a criar/validar normas globais (`AprendaMaisNorma`) e executar expurgo LGPD (`/api/aprenda-mais/retencao`).
  - `ADMIN` / `MASTER`: podem aprovar revisão e publicar/arquivar temas dentro do tenant.
  - `SUBSTITUTO`: lê todos os departamentos, cria/edita temas até `EM_REVISAO` (não aprova nem publica) e visualiza o painel de ciência restrito ao próprio departamento (desde que não tenha `DENY` em `aprenda_mais_gestao`).
- **Revisão obrigatória por duas pessoas:** `EM_REVISAO -> PUBLICADO` exige `revisadoPorId` (`ADMIN`/`MASTER`) distinto do curador e do último editor, com `revisaoHash === hashConteudo`. Qualquer edição altera `hashConteudo` e invalida a revisão anterior.
- **Motor Fiscal (`taxEngine7RI.ts`):** cálculos em centavos usando `bigint`, suportando o critério da 3ª casa decimal da Lei Estadual SP nº 11.331/2002 (§ 1º do art. 6º por analogia — Comunicado ANOREG/SP de 11/12/2026) e `ROUND_HALF_UP`, nos cenários `TABELA_SP_EXCETO_MUNICIPIO`, `LIQUIDA` e `BRUTA`.

## Feature Flags (`src/lib/aprenda-mais/feature-flags.ts`)

| Variável | Valores | Efeito |
| --- | --- | --- |
| `FEATURE_APRENDA_MAIS_ENABLED` | `'true'` \| `'master'` \| `'false'` | Em produção, ausente = desligado (rotas/APIs retornam 404). Fora de produção, ativo por padrão (`'ALL'`). `'master'` restringe ao papel `MASTER`. |
| `FEATURE_APRENDA_MAIS_ASSISTENTE_ENABLED` | `'true'` \| `'false'` | Interruptor independente do assistente IA RAG Fechado (Entrega 3). Quando desligado (ou sem chave Gemini/erro), o Tira-dúvidas usa exclusivamente o motor determinístico por FAQ + `taxEngine7RI.ts`. |
| `FEATURE_AGENDA_APRENDA_MAIS_LINK_ENABLED` | `'true'` \| `'false'` | Integração do Aprenda Mais com a Agenda Inteligente (Entrega 2). Gera eventos `SETORIAL`/`INSTITUCIONAL` e lembretes exclusivamente `POPUP`. |

## Segurança, LGPD e Retenção

- **Markdown seguro (`markdown.ts`):** parser próprio sem `dangerouslySetInnerHTML`; aceita apenas links `https:`.
- **CSV seguro (`csv.ts`):** prefixa `'` em células iniciadas por `=`, `+`, `-`, `@`, `\t` ou `\r`.
- **Rate limit em memória (`assistente/route.ts`):** 10 perguntas/minuto por `userId` usando `checkRateLimit` (armazenamento em memória por instância serverless; cada réplica mantém contador local). Não persiste o texto bruto da pergunta, apenas hash SHA-256 e métricas.
- **Retenção LGPD (`retencao.ts`):**
  - Ciências (`AprendaMaisCiencia`) e vínculos com Agenda (`AprendaMaisAgendaVinculo`): **5 anos (1.825 dias)**.
  - Simulações salvas (`AprendaMaisSimulacao`) e logs de sincronização (`AprendaMaisSyncLog`): **12 meses (365 dias)**.
  - Expurgo acionado manualmente pelo perfil `MASTER` via `/api/aprenda-mais/retencao` (sem cron automático nesta entrega).
- **Sincronização do Radar Anti-SSRF (`normativeRadar.ts`):**
  - Allowlist HTTPS fixa (`www.planalto.gov.br`, `legis.senado.leg.br`, `www25.senado.leg.br`, `normas.receita.fazenda.gov.br`, `www.gov.br`, `www.in.gov.br`, `www.al.sp.gov.br`, `www.tjsp.jus.br`, `atos.cnj.jus.br`), validação DNS prévia contra IPs privados/reservados, bloqueio de redirect externo, limite de 5 MB, timeout de 15 s, 1 req/s por host, respeito a `robots.txt` e detecção passiva de bloqueios/CAPTCHA (sem contorno).
  - Histórico de versões (`AprendaMaisNormaVersao`) gerado somente quando o `hashConteudo` muda, alimentando o selo **"Atualizado agora"** (72 h) nos módulos e o bloco **"O que mudou desde a sua ciência"** na página do tema.
  - Disparo manual pelo perfil `MASTER` (`POST /api/aprenda-mais/sync`) ou endpoint protegido `/api/cron/aprenda-mais-sync` (`CRON_SECRET`), **sem agendamento em `vercel.json`** até aprovação operacional explícita.
- **Assistente RAG Fechado (`assistente.ts`):** recuperação top-8 sobre módulos, FAQs e dispositivos autorizados; mascaramento prévio de CPF/CNPJ/protocolo; delimitação em `<DADOS_NAO_CONFIAVEIS>`; saída JSON validada por `zod` com descarte de qualquer `normaId` inexistente; exemplos numéricos calculados exclusivamente por `taxEngine7RI.ts`.
- **Documentação operacional, revisão e carga:** veja [CARGA_NORMAS.md](./CARGA_NORMAS.md), [REVISAO_JURIDICA_A_VALIDAR.md](./REVISAO_JURIDICA_A_VALIDAR.md) e [PRODUCAO.md](./PRODUCAO.md).

---
*Ferramenta de apoio interno. Não substitui parecer jurídico/contábil.*
