# FIORIX › Aprenda Mais

Hub permanente de capacitação e atualização normativa do **7º Oficial de Registro de Imóveis da Capital – SP**.

## Arquitetura (Entrega 1 — Base)

- **Multi-tenant & RBAC:** toda consulta e mutação no banco filtra por `tenantId` e passa por `requireAuth()`, `isAprendaMaisEnabledForRole()` e regras em `src/lib/aprenda-mais/access.ts`.
  - `FINANCEIRO`: perfil de menor privilégio com acesso apenas ao **Aprenda Mais** (`/aprenda-mais`) e páginas pessoais comuns (`minha-conta`, `minha-it`, `mensagens`, `comunicados`).
  - `MASTER` (no escopo atual do FIORIX): perfil administrativo máximo do cartório/SaaS — único papel habilitado a criar/validar normas globais (`AprendaMaisNorma`) e executar expurgo LGPD (`/api/aprenda-mais/retencao`).
  - `ADMIN` / `MASTER`: podem aprovar revisão e publicar/arquivar temas dentro do tenant.
  - `SUBSTITUTO`: lê todos os departamentos, cria/edita temas até `EM_REVISAO` (não aprova nem publica) e visualiza o painel de ciência restrito ao próprio departamento.
- **Revisão obrigatória por duas pessoas:** `EM_REVISAO -> PUBLICADO` exige `revisadoPorId` (`ADMIN`/`MASTER`) distinto do curador e do último editor, com `revisaoHash === hashConteudo`. Qualquer edição altera `hashConteudo` e invalida a revisão anterior.
- **Motor Fiscal (`taxEngine7RI.ts`):** cálculos em centavos usando `bigint`, suportando o critério da 3ª casa decimal da Lei Estadual SP nº 11.331/2002 (§ 1º do art. 6º por analogia — Comunicado ANOREG/SP de 11/12/2026) e `ROUND_HALF_UP`, nos cenários `TABELA_SP_EXCETO_MUNICIPIO`, `LIQUIDA` e `BRUTA`.

## Feature Flags (`src/lib/aprenda-mais/feature-flags.ts`)

| Variável | Valores | Efeito |
| --- | --- | --- |
| `FEATURE_APRENDA_MAIS_ENABLED` | `'true'` \| `'master'` \| `'false'` | Em produção, ausente = desligado (rotas/APIs retornam 404). Fora de produção, ativo por padrão (`'ALL'`). `'master'` restringe ao papel `MASTER`. |
| `FEATURE_APRENDA_MAIS_ASSISTENTE_ENABLED` | `'true'` \| `'false'` | Interruptor independente do assistente IA (Entrega 3). Na Entrega 1, o Tira-dúvidas usa exclusivamente o motor determinístico por FAQ + `taxEngine7RI.ts`. |

## Segurança, LGPD e Retenção

- **Markdown seguro (`markdown.ts`):** parser próprio sem `dangerouslySetInnerHTML`; aceita apenas links `https:`.
- **CSV seguro (`csv.ts`):** prefixa `'` em células iniciadas por `=`, `+`, `-`, `@`, `\t` ou `\r`.
- **Rate limit em memória (`assistente/route.ts`):** 10 perguntas/minuto por `userId` usando `checkRateLimit` (armazenamento em memória por instância serverless; cada réplica mantém contador local). Não persiste o texto bruto da pergunta, apenas hash SHA-256 e métricas.
- **Retenção LGPD (`retencao.ts`):**
  - Ciências (`AprendaMaisCiencia`) e vínculos com Agenda (`AprendaMaisAgendaVinculo`): **5 anos (1.825 dias)**.
  - Simulações salvas (`AprendaMaisSimulacao`) e logs de sincronização (`AprendaMaisSyncLog`): **12 meses (365 dias)**.
  - Expurgo acionado manualmente pelo perfil `MASTER` via `/api/aprenda-mais/retencao` (sem cron automático nesta entrega).
- **Sincronização do Radar:** na Entrega 1 as normas iniciais trazem apenas metadados com status `A_VALIDAR`; ingestão automatizada e histórico de versões chegam na Entrega 3 com disparo manual `MASTER` (sem agendamento em `vercel.json`).

---
*Ferramenta de apoio interno. Não substitui parecer jurídico/contábil.*
