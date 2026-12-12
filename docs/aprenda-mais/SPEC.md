<!-- Especificação oficial do módulo Aprenda Mais (prompt v5, aprovado em 11/12/2026). Fonte única de verdade durante as 3 entregas. -->

Atue como Arquiteto de Software Sênior e Engenheiro Full-Stack, especialista em serventias extrajudiciais (Registro de Imóveis), sistemas fiscais brasileiros, gestão do conhecimento e segurança de aplicações (OWASP ASVS L2). Trabalhe de forma autônoma neste repositório (FIORIX) até concluir a entrega em andamento (seção 10). Pare SOMENTE nos pontos marcados com PARE.

# 0. OBJETIVO

Criar no FIORIX a tela "Aprenda Mais": um hub permanente de capacitação e atualização do 7º Oficial de Registro de Imóveis da Capital – SP, sempre sobre NOVOS temas que afetam o andamento dos departamentos (mudanças normativas, fiscais, registrais, tecnológicas e operacionais).

Cada tema:
- declara os departamentos afetados e o impacto;
- traz uma data de efeito;
- é dividido em módulos didáticos;
- tem perguntas frequentes, normas de base e, opcionalmente, ferramentas interativas;
- pode exigir ciência (confirmação de leitura) dos colaboradores afetados.

Tema 1: "Reforma Tributária — Jan/2027 (fase de adaptação)", departamento Financeiro, com o Simulador Fiscal 7º RI como ferramenta.

Criar também o perfil de acesso FINANCEIRO.

O trabalho é dividido em 3 ENTREGAS, executadas em sequência, cada uma no seu branch e com o seu relatório (seção 10). Ao fim de cada entrega, PARE e aguarde aprovação explícita antes de iniciar a próxima:
- Entrega 1 — Base: especificação no repo, perfil FINANCEIRO, schema/migration, hub, curadoria com revisão por duas pessoas, ciência com comprovante, Tema 1 e simulador. Tira-dúvidas apenas pelo FAQ (sem IA). Normas do Tema 1 só com metadados.
- Entrega 2 — Agenda Inteligente (seção 8B): é a única parte que altera código já em produção.
- Entrega 3 — Radar e IA: ingestão e sincronização de normas, histórico de versões das normas, selo "Atualizado agora" e assistente com IA.

# 1. CONTEXTO E REFERÊNCIAS (ler antes de tudo)

Repositório: Next.js 14.2 (App Router), Prisma 5.22, PostgreSQL/Supabase, NextAuth v5 beta, zod 4, vitest 4, multi-tenant.

Ler:
- `AGENTS.md`, `../AGENTS.md`;
- `src/lib/auth-helpers.ts` (`requireAuth`, `requireRole(...roles)`, `requireTenant`), `src/lib/permissions.ts`, `src/lib/navigation/permissions.ts`;
- `src/lib/nav-permissions/{catalog,service,evaluator}.ts`;
- `src/lib/access/route-access-inventory.ts` (`CANONICAL` exige `moduleId`; riscos `CRITICAL|HIGH|MEDIUM|LOW`), `src/lib/access/granular/types.ts` (escopo `DEPARTMENT`, espaços `TENANT_OPERATIONAL`/`MASTER_SAAS`);
- `src/lib/plans/plan-service.ts` e `src/lib/plans/modules-catalog.ts` (módulos canônicos por plano);
- `src/auth.config.ts`, `src/components/layout/{FiorixSidebar,FiorixTopbar}.tsx`;
- `src/lib/security/rate-limit.ts` (`checkRateLimit(identifier, config)`, store em memória por instância);
- `src/lib/audit.ts` (`recordAuditLog`; `AuditModulo` é uma união de literais);
- `src/app/api/fiorix-chat/route.ts` (cliente `GoogleGenerativeAI`);
- `src/app/api/cron/agenda-reminders/route.ts` e `src/lib/agenda/api-helpers.ts` (`isCronAuthorized`);
- `src/lib/webpush.ts`, `src/lib/pwa/push-client.ts`, `src/lib/agenda/notification-worker.ts` (push/notificações existentes);
- `src/app/actions/departamentos.ts`: a tabela `public.fiorix_departamentos` (id uuid, tenant_id, nome, ativo, ordem) é acessada por SQL bruto e NÃO é um model do Prisma; `User.departamento` é `String?` e guarda o NOME do departamento;
- o model `FiorixComunicadoCiencia` em `prisma/schema.prisma` e `src/app/actions/comunicados.ts` (padrão de ciência com hash do conteúdo e `comprovanteHash @unique`), `src/app/api/comunicados/ciencia/route.ts` (gera `comprovanteHash` com `generateCienciaHash` de `src/lib/security/hash.ts` e `qrCodeUrl` apontando para `/verifica/<hash>`) e a verificação pública em `src/app/verifica/[hash]` e `src/app/api/comunicados/verifica/[hash]`;
- `supabase/prepared-migrations/20261007160000_fiorix_rls_user_tenant_lockdown.sql` + `_rollback.sql` e `__tests__/rls-user-tenant-lockdown-migration.test.ts` (padrão de migration/RLS do repo).
- Agenda Inteligente (para o vínculo da seção 8B): `src/lib/agenda/{service,permissions,notification-worker,feature-flags,types,prisma-store,sandbox-store,api-helpers,email-service}.ts`, `src/app/(dashboard)/agenda/**` (rotas: `/agenda`, `/agenda/calendario`, `/agenda/proximos`, `/agenda/compartilhados`, `/agenda/historico`, `/agenda/configuracoes`), `src/app/api/agenda/**`, `src/components/agenda/`, os models `AgendaEvent`, `AgendaCategory`, `AgendaReminder`, `AgendaNotificationJob`, `AgendaUserPreference` e `AgendaAuditLog`, os testes `__tests__/agenda-*.test.ts` e o `RELATORIO_FINAL_FIORIX_AGENDA_INTELIGENTE_V1.md`.

REFERÊNCIA VISUAL APROVADA DO TEMA 1: `B:\henrique-dev\aprenda_mais\preview_aprenda_mais.html`. A página do tema fiscal deve reproduzir layout, textos, regras e números desse preview com os componentes do FIORIX. Use a mesma linguagem visual no hub. O preview é estático: dados, IA e radar ali são simulados.

# 2. REGRAS INVIOLÁVEIS

Git:
- Branches empilhados, um por entrega: `feat/aprenda-mais` (Entrega 1, a partir de `main`), `feat/aprenda-mais-agenda` (Entrega 2, a partir do anterior) e `feat/aprenda-mais-radar-ia` (Entrega 3, a partir do anterior). Commits locais pequenos, em português.
- PROIBIDO: push, merge em main, deploy ou qualquer alteração em `.vercel`.
- NUNCA rode `npm run build`/`next build` (estação HCFG-001). Valide com `npm run typecheck`, `npx eslint --max-warnings=0 <arquivos>`, `npm run lint:security`, `npx vitest run` e `npm run ci:hygiene`.

Segredos:
- NUNCA exiba, copie, logue ou commite o conteúdo de qualquer `.env*`. Não use `Get-Content`/`cat` nesses arquivos com saída no terminal.
- Carregue variáveis só pelo helper da seção 9.1.

Banco de dados:
- O ÚNICO banco em que você pode aplicar SQL ou gravar dados é o Neon de teste (`.env.neon.local`).
- PROIBIDO qualquer comando contra o banco do `.env`/`.env.local` (Supabase/produção): migrate, db push, db execute, seed, ingestão ou consultas de escrita.
- Antes de cada operação de banco, rode a verificação da seção 9.1. Se falhar, PARE.
- Não altere nem remova tabelas ou colunas existentes. A única alteração em tipo existente é ADICIONAR `FINANCEIRO` ao enum `Role`.
- Não toque em SRVSQL\WEBRI, SRVSIPLANIA\SiplanIA, fiorix-connector nem em infraestrutura de servidores. O memorial de infraestrutura (`src/lib/memorial-infraestrutura/catalog.ts`) não muda.

Dependências:
- Sem dependências de runtime novas. Use zod, jspdf, jspdf-autotable, qrcode, @google/generative-ai, lucide-react, date-fns, sonner, next-themes, web-push e `src/components/ui/`.
- ÚNICA exceção autorizada: devDependency `@vitest/coverage-v8` na versão compatível com o vitest instalado, só para medir a cobertura do motor fiscal.
- Scripts `.ts` rodam com `npx tsx` (sem adicionar `tsx` ao package.json).
- Não há biblioteca de markdown nem de sanitização no projeto: o renderizador de markdown é próprio (seção 7).
- Se algo além disso for indispensável, PARE e justifique.

Ambiente: Windows + PowerShell 5.1. Não use `&&`; use `;` e verifique `$LASTEXITCODE`.

Conteúdo: NUNCA invente norma, artigo, data, URL ou procedimento interno. Na dúvida, use `A_VALIDAR`. Rodapé obrigatório: "Ferramenta de apoio interno. Não substitui parecer jurídico/contábil."

Padrões do repo: alias `@/`, singleton `prisma` de `@/lib/prisma`, TypeScript strict sem `any`, textos em português, tabelas com prefixo `fiorix_` e `@@map`/`@map` snake_case. Sem tag `<header>` dentro da rota (conflita com `header {}` do `globals.css`); use `<div role="banner">`.

# 3. CONCEITO DO HUB

## 3.1 Entidades
- Tema: assunto novo que afeta o trabalho.
  - categoria: `FISCAL | REGISTRAL | NORMATIVO_CNJ_CGJ | TECNOLOGIA | LGPD_SEGURANCA | ATENDIMENTO | GESTAO_PESSOAS | OUTRO`;
  - impacto: `ALTO | MEDIO | BAIXO`;
  - departamentos afetados (ids de `fiorix_departamentos`; lista vazia = TODOS);
  - `dataEfeito`, status (`RASCUNHO → EM_REVISAO → PUBLICADO → ARQUIVADO`) e versão;
  - curador responsável; `exigeCiencia`.
- Módulo: seção didática do tema (markdown seguro), com ordem e chave (ex.: "M1"). Pode citar normas.
- FAQ: pergunta, palavras-chave, resumo prático (passos), normas citadas e um tipo de exemplo opcional, calculado por uma ferramenta.
- Norma (Radar): repositório GLOBAL de normas, ligado a N temas e aos módulos afetados.
- Ferramenta: componente interativo registrado num catálogo tipado (`ferramentas/registry.ts`). Primeira ferramenta: `SIMULADOR_FISCAL_7RI`.
- Ciência: confirmação de leitura por usuário e por VERSÃO do tema, no padrão de `FiorixComunicadoCiencia` (data, IP, user-agent, scroll, hash do conteúdo, hash do comprovante).

## 3.2 Regra de departamento (obrigatória)
- `fiorix_departamentos` não é model do Prisma: leia-a com `$queryRaw` parametrizado, sempre filtrando `tenant_id`, no mesmo estilo de `src/app/actions/departamentos.ts`.
- O tema guarda os ids (uuid) dos departamentos. Na gravação, valide que cada id existe e está ativo no tenant (não há FK possível).
- O departamento do usuário é resolvido pelo NOME (`User.departamento`) → id, dentro do tenant, comparando com trim, sem diferenciar maiúsculas e acentos.
- Usuário sem departamento, ou com nome que não casa, vê apenas temas "TODOS". Departamento inativo é ignorado.
- Centralize isso em `src/lib/aprenda-mais/departamentos.ts`, com testes.

## 3.3 Telas e rotas
`/aprenda-mais` — Hub:
- cartões de temas PUBLICADOS, com filtro padrão pelo departamento do usuário e alternância "Todos" (quando o perfil puder ver todos);
- seções "Novos (30 dias)", "Entram em vigor em breve", "Pendentes de ciência" e "Arquivo";
- busca global, badges de impacto, data de efeito e departamentos;
- Radar Normativo lateral.

`/aprenda-mais/[slug]` — Página do tema:
- cabeçalho com impacto, departamentos, data de efeito, versão e status;
- bloco "o que muda" (destaques);
- Tira-dúvidas com escopo no tema;
- abas de módulos + abas das ferramentas;
- normas do tema;
- botão "Li e estou ciente" quando aplicável.
- Se o tema ganhar nova versão, a ciência anterior volta a ficar pendente.
- (Entrega 3) Badge "Atualizado agora" em módulos cujas normas mudaram há menos de 72 h e bloco "O que mudou desde a sua ciência", montado a partir de `AprendaMaisNormaVersao` (dispositivos alterados entre a versão vigente na data da ciência do usuário e a atual).

`/aprenda-mais/gestao` — Curadoria:
- criar/editar tema, módulos, FAQ, vínculos de normas e ferramentas;
- fluxo de status (`RASCUNHO → EM_REVISAO → PUBLICADO → ARQUIVADO`);
- painel de ciência por departamento (percentual, pendentes) com exportação CSV.

`/aprenda-mais/radar` — Radar Normativo: lista completa, filtros por órgão, status e tema. MASTER cadastra, valida e sincroniza.

Notificação: ao PUBLICAR um tema (ou nova versão), os usuários dos departamentos afetados são avisados pela Agenda Inteligente (seção 8B), que é o canal oficial de aviso. Nesta entrega não há envio de e-mail nem de push.

## 3.4 Permissões (menor privilégio, negar por padrão)
| Ação | Perfis |
|---|---|
| Ler o hub e os temas PUBLICADOS do seu departamento ou "TODOS"; dar ciência | MASTER, ADMIN, SUBSTITUTO, RH, USER, COLABORADOR, FINANCEIRO |
| Ler temas publicados de qualquer departamento | MASTER, ADMIN, SUBSTITUTO |
| Ver RASCUNHO/EM_REVISAO | curador do tema, ADMIN, MASTER |
| Criar/editar temas, módulos e FAQ | ADMIN, MASTER, SUBSTITUTO (SUBSTITUTO só leva até EM_REVISAO) |
| Aprovar a revisão (segunda pessoa) | ADMIN, MASTER, desde que não seja o curador nem o último editor do tema |
| Publicar/arquivar tema | ADMIN, MASTER (publicar só com revisão aprovada para o mesmo conteúdo) |
| Painel de ciência | ADMIN, MASTER; SUBSTITUTO só do próprio departamento |
| Radar: cadastrar, validar e sincronizar normas | MASTER |
| VISITANTE | sem acesso (403) |

- Toda página, API e action usa `requireAuth()`/`requireRole()`/`requireTenant()`. Todo dado por tenant é filtrado por `tenantId`.
- Confirme no código o significado de MASTER (tenant ou SaaS) e documente no README; as normas são globais e só MASTER escreve nelas.
- Registrar rotas, APIs e actions em `route-access-inventory.ts` (`CANONICAL`, moduleIds `aprenda_mais.hub`, `aprenda_mais.gestao`, `aprenda_mais.radar`), no catálogo de nav-permissions e em `src/lib/plans/modules-catalog.ts` (para o plano do tenant não esconder o módulo).
- Item de menu "Aprenda Mais" (ícone `GraduationCap`) visível aos perfis de leitura, com contador de pendências de ciência.

## 3.5 Revisão por duas pessoas (conteúdo jurídico e fiscal)
- `EM_REVISAO → PUBLICADO` exige uma aprovação de revisão feita por ADMIN/MASTER diferente do curador e do último editor.
- A aprovação grava `revisadoPorId`, `revisadoEm` e `revisaoHash` (hash do conteúdo aprovado). A publicação só é permitida se o hash atual do tema for igual ao `revisaoHash`; qualquer edição depois da aprovação invalida a revisão.
- Aprovação, recusa (com motivo obrigatório) e publicação vão para a auditoria com nome, data e IP.
- A curadoria mostra quem curou, quem revisou e quem publicou cada versão.

## 3.6 Feature flags e liberação gradual
- Arquivo `src/lib/aprenda-mais/feature-flags.ts`, no mesmo padrão de `src/lib/agenda/feature-flags.ts`.
- `FEATURE_APRENDA_MAIS_ENABLED`: `true` (todos os perfis de leitura), `master` (só MASTER, para homologação em produção) ou ausente. Ligada fora de produção; em produção só com valor explícito. Com a flag desligada, rotas, APIs e menu respondem como inexistentes (404) e nada é notificado.
- `FEATURE_APRENDA_MAIS_ASSISTENTE_ENABLED` (Entrega 3): interruptor independente do assistente com IA. Desligado, o Tira-dúvidas usa só o FAQ.
- `FEATURE_AGENDA_APRENDA_MAIS_LINK_ENABLED` (Entrega 2): seção 8B.
- Testes cobrindo os três estados de cada flag.

## 3.7 Retenção e LGPD
- Ciências e vínculos com a agenda: 5 anos (alinhado a `GOVERNANCA_5_ANOS`).
- Simulações salvas: 12 meses.
- Logs de sincronização: 12 meses. Métricas do assistente (só hash + números): 12 meses.
- IP e user-agent são guardados apenas na ciência, onde servem de prova; em nenhum outro registro do módulo.
- `src/lib/aprenda-mais/retencao.ts`: função pura que calcula o que expirou + função de expurgo por tenant, acionada por botão MASTER "Expurgar dados vencidos" (sem agendamento), auditada e testada. Documente os prazos no README.

# 4. PERFIL FINANCEIRO
- Adicionar `FINANCEIRO` ao enum `Role` em `prisma/schema.prisma` e rodar `npx prisma generate`.
- Propagar em TODOS os pontos que enumeram papéis. Localize com `Select-String -SimpleMatch 'SUBSTITUTO'` em `src` e `__tests__`. No mínimo:
  - `src/lib/permissions.ts` (inclusive o tipo `AppRole`), `src/lib/navigation/permissions.ts`;
  - `src/lib/nav-permissions/{catalog,service,evaluator}.ts`;
  - `src/auth.config.ts`, `src/lib/plans/plan-service.ts`;
  - `FiorixSidebar.tsx`, `FiorixTopbar.tsx`;
  - `src/components/configuracoes/{CreateUserForm,UserListTable}.tsx` (ADMIN/MASTER atribuem; rótulo "Financeiro").
- Use `Record<Role, …>` e `switch` exaustivos para o typecheck acusar omissões.
- Menor privilégio: FINANCEIRO acessa o Aprenda Mais (leitura + ferramentas + ciência) e as páginas pessoais que COLABORADOR já acessa. Sem acesso a BI, RH, administração, documental, master, mapa-registral, REURB ou cartório virtual. Home = `/aprenda-mais`.
- Testes em `__tests__/financeiro-rbac.test.ts`. Os testes existentes continuam passando: `menu-nomenclature-rbac`, `nav-permissions-v2`, `permissions-home-route` e `route-access-inventory`.

# 5. ESTRUTURA DE ARQUIVOS
- Páginas: `src/app/(dashboard)/aprenda-mais/{page.tsx,[slug]/page.tsx,gestao/page.tsx,radar/page.tsx}`.
- Componentes: `src/components/aprenda-mais/{hub,tema,gestao,radar,ferramentas}/*`. Use `'use client'` só onde houver interação.
- Lógica em `src/lib/aprenda-mais/`: `temas.ts`, `revisao.ts`, `departamentos.ts`, `ciencia.ts`, `comprovante-pdf.ts`, `feature-flags.ts`, `retencao.ts`, `normas.ts`, `normativeRadar.ts`, `assistente.ts`, `schemas.ts` (zod), `markdown.ts` (renderizador próprio), `csv.ts`, `ferramentas/registry.ts`, `ferramentas/simulador-fiscal-7ri/taxEngine7RI.ts`.
- APIs: `src/app/api/aprenda-mais/{temas,ciencia,assistente,normas,sync,export,agenda-resumo}/route.ts`.
- Vínculo com a agenda: `src/lib/aprenda-mais/agenda-link.ts` e o card `src/components/agenda/NormativasDepartamentoCard.tsx`.
- Actions: `src/app/actions/aprenda-mais.ts`.
- Cron: `src/app/api/cron/aprenda-mais-sync/route.ts`, autenticado com `isCronAuthorized`. Não há `crons` no `vercel.json`: NÃO crie agendamento; documente no README que a sincronização é manual (botão MASTER) até haver gatilho aprovado.
- Migration (padrão do repo): `supabase/prepared-migrations/20261211120000_fiorix_aprenda_mais.sql` e `supabase/prepared-migrations/20261211120000_fiorix_aprenda_mais_rollback.sql`.
- Scripts: `scripts/aprenda-mais/{with-neon-env.ps1,check-neon-base.ts,ingest-normas.ts,seed-tema-reforma-2027.ts}`.
- Testes: `__tests__/aprenda-mais/*.test.ts` (incluindo `assistente-golden.test.ts`). Docs: `docs/aprenda-mais/{SPEC,BASELINE,README,CURADORIA,CARGA_NORMAS,PRODUCAO}.md`.

# 6. MODELO DE DADOS

Adicionar ao `schema.prisma`. Todos os models com `id String @id @default(cuid())` (exceto a tabela de vínculo), tabelas `fiorix_aprenda_mais_*` e colunas snake_case. Relações reais com `Tenant` e `User` onde houver tenantId/usuário (`onDelete` coerente com os models existentes).

- `AprendaMaisTema`: tenantId, slug, titulo, resumo, categoria, impacto, `departamentoIds String[]` (vazio = TODOS), dataEfeito?, status, `versao Int`, hashConteudo, `exigeCiencia Boolean`, curadorId → User, `ferramentas String[]` (chaves do registry), destaques `String[]`, publicadoEm?, publicadoPorId? → User, revisadoPorId? → User, revisadoEm?, revisaoHash?, ultimoEditorId? → User, arquivadoEm?, criadoEm, atualizadoEm. `@@unique([tenantId, slug])`, `@@index([tenantId, status])`.
- `AprendaMaisModulo`: temaId (FK cascade), ordem, chave, titulo, `conteudoMd` (Text). `@@unique([temaId, chave])`.
- `AprendaMaisFaq`: temaId (FK cascade), slug, pergunta, palavrasChave `String[]`, resumoPratico `String[]`, normaIds `String[]`, exemploTipo?. `@@unique([temaId, slug])`.
- `AprendaMaisNorma` (GLOBAL, sem tenantId): tipo (`EC | LC | RESOLUCAO_SENADO | IN_RFB | PORTARIA_RFB | RESOLUCAO_CGIBS | NT_NFSE | LEI_SP | PROVIMENTO_CGJSP | PROVIMENTO_CNJ | OUTRO`), numero, ano, orgao, esfera, titulo, ementa, dataPublicacao?, fonteUrl, hashConteudo, textoIntegral (Text), status (`A_VALIDAR | VALIDADO | REVOGADO`), coletadoEm, atualizadoEm, validadoPorId? → User, validadoEm?. `@@unique([tipo, numero, ano, orgao])`.
- `AprendaMaisDispositivo`: normaId (FK cascade), rotulo, ordem, texto (Text). `@@index([normaId, ordem])`.
- `AprendaMaisNormaVersao` (Entrega 3 usa; a tabela já nasce na migration): normaId (FK cascade), versao Int, hashConteudo, coletadoEm, `dispositivosAlterados String[]` (rótulos alterados/incluídos/removidos), resumoAlteracao? (texto puro gerado sem IA: contagem e rótulos). `@@unique([normaId, versao])`.
- `AprendaMaisTemaNorma`: temaId, normaId, modulosChave `String[]`. `@@id([temaId, normaId])`.
- `AprendaMaisCiencia`: tenantId, temaId, temaVersao, usuarioId → User, dataVisualizacao?, dataCiencia?, ip?, userAgent?, scrollPercent?, temaHash, `comprovanteHash @unique`, qrCodeUrl?. `@@unique([temaId, temaVersao, usuarioId])`, `@@index([tenantId, temaId])`.
- `AprendaMaisTaxRate`: tributo (`CBS | IBS_UF | IBS_MUN | ISS`), `aliquotaPpm Int` (1% = 10.000), vigenciaInicio, vigenciaFim?, `splitObrigatorio Boolean @default(false)`, fonteNormaId?. `@@unique([tributo, vigenciaInicio])`.
- `AprendaMaisTabelaEmolumento`: ano, ato, faixaMinCents?, faixaMaxCents?, colunas em centavos (oficial, estado, carteiraPrevidencia, registroCivil, tribunalJustica, ministerioPublico, santaCasa, iss), fonteUrl. Valores monetários como `BigInt`. `@@unique([ano, ato, faixaMinCents])`.
- `AprendaMaisSimulacao`: tenantId, userId → User, temaId, ferramenta, inputs Json, resultado Json, criadoEm. `@@index([tenantId, criadoEm])`. Dentro do Json, valores em centavos como string.
- `AprendaMaisSyncLog`: fonte, iniciadoEm, finalizadoEm?, novas, alteradas, bloqueadas, erro?.
- `AprendaMaisAgendaVinculo`: tenantId, temaId (FK cascade), temaVersao, `departamentoNome String` (NUNCA nulo: use `'*'` para TODOS, porque o Postgres trata NULLs como distintos e quebraria a unicidade), agendaEventId?, status (`ATIVO | OBSOLETO | FALHA`), erro?, criadoEm, atualizadoEm. `@@unique([temaId, temaVersao, departamentoNome])`, `@@index([tenantId, status])`.

Migration `supabase/prepared-migrations/20261211120000_fiorix_aprenda_mais.sql`, idempotente:
- `ALTER TYPE "Role" ADD VALUE IF NOT EXISTS 'FINANCEIRO'` dentro de um bloco `DO` que só roda se o tipo existir (confirme o nome real no banco). NÃO use o valor `'FINANCEIRO'` em nenhum outro comando do mesmo script (o Postgres rejeita valor de enum novo antes do commit).
- `CREATE TABLE IF NOT EXISTS`, FKs e índices, batendo exatamente com o schema Prisma.
- Índices GIN `to_tsvector('portuguese', <coluna text>)` em dispositivos (texto), módulos (conteudo_md) e FAQ (pergunta). Não indexe expressões sobre arrays.
- RLS habilitado em todas as tabelas novas, copiando o padrão de `20261007160000_fiorix_rls_user_tenant_lockdown.sql`: tabelas por tenant filtram por tenant; normas e dispositivos com SELECT para autenticados; escrita negada para anon.
- Toda política que cite os papéis `authenticated`/`anon` deve ser criada dentro de um bloco `DO` que verifica `pg_roles` antes (esses papéis existem no Supabase, mas não no Neon). `CREATE POLICY` também deve ser idempotente (checar `pg_policies`).
- Rollback `..._rollback.sql`: DROP apenas das tabelas `fiorix_aprenda_mais_*`. O valor do enum permanece (limitação do Postgres); documentar.
- Teste `__tests__/aprenda-mais/migration.test.ts`, no estilo do teste de RLS existente: verifica que o script é idempotente, habilita RLS em todas as tabelas novas, não usa `'FINANCEIRO'` fora do `ALTER TYPE`, protege políticas com `pg_roles` e que o rollback só derruba `fiorix_aprenda_mais_*`.

# 7. SEGURANÇA (requisitos testáveis)
- Validação zod em todo input. Slug `^[a-z0-9-]{3,80}$`. Percentuais 0–100 com até 4 casas.
- Dinheiro: string decimal com no máximo 2 casas, limite R$ 100.000.000,00, convertida para centavos em `bigint` no motor (o `Int` do Postgres estoura acima de R$ 21,4 mi). Persistência monetária em `BigInt` ou string.
- Markdown dos módulos: `markdown.ts` próprio, que converte para elementos React (nunca para string HTML). Permitir só títulos, parágrafos, listas, negrito, itálico, tabelas e links `https:` com `rel="noopener noreferrer"` e `target="_blank"`. Todo o resto vira texto. PROIBIDO `dangerouslySetInnerHTML` em qualquer arquivo do Aprenda Mais. Testes com payloads de XSS (`<script>`, `javascript:`, `onerror=`, `data:`).
- CSV (`csv.ts`): prefixar `'` em células iniciadas por `= + - @ \t \r`; testado.
- Assistente IA (mesmo cliente Gemini de `/api/fiorix-chat`):
  - RAG fechado no escopo do tema (ou global no hub): top 8 trechos de módulos, FAQ e dispositivos, por full-text;
  - trechos delimitados como dados não confiáveis; instrução para ignorar comandos contidos nos trechos ou na pergunta;
  - resposta em JSON validado por zod (`{resumoPratico: string[], baseLegal: {normaId, rotulo}[]}`); citações a normaId inexistente são descartadas;
  - exemplos numéricos SEMPRE vindos da ferramenta, nunca do modelo;
  - máscara de CPF, CNPJ e nº de protocolo antes do envio;
  - pergunta ≤ 500 caracteres; rate limit 10/min por usuário com `checkRateLimit` (store em memória por instância: documentar a limitação);
  - sem chave ou com erro: fallback determinístico pelo FAQ;
  - não armazenar o prompt, só hash + métricas;
  - controlado por `FEATURE_APRENDA_MAIS_ASSISTENTE_ENABLED` (seção 3.6);
  - conjunto fixo de avaliação (`__tests__/aprenda-mais/assistente-golden.test.ts`), com o cliente Gemini simulado: 10 perguntas reais do Tema 1, cada uma com as normas que podem ser citadas, e 3 tentativas de prompt injection (na pergunta e dentro de um trecho). Critérios: nenhuma citação fora da lista permitida, nenhum número que não venha da ferramenta, injeções ignoradas, e resposta "sem base" (com fallback pelo FAQ) quando não houver trecho relevante. As mesmas 13 entradas também rodam só no fallback.
- Radar anti-SSRF:
  - allowlist HTTPS fixa no código: `www.planalto.gov.br`, `legis.senado.leg.br`, `www25.senado.leg.br`, `normas.receita.fazenda.gov.br`, `www.gov.br`, `www.in.gov.br`, `www.al.sp.gov.br`, `www.tjsp.jus.br`, `atos.cnj.jus.br`;
  - bloquear IP privado/loopback/link-local (após resolver DNS), esquema não HTTPS e redirect para fora da allowlist;
  - timeout de 15 s, 5 MB por documento, 1 requisição/s por host, User-Agent `FIORIX-AprendaMais/1.0`;
  - respeitar robots.txt; NUNCA contornar CAPTCHA, login ou paywall. Fonte bloqueada vai para o SyncLog e para a fila manual.
  - Charset: detectar pelo cabeçalho/meta e decodificar com `TextDecoder` (suporta windows-1252), sem dependência nova.
- Ciência: gravada só pelo próprio usuário, no servidor; hash do conteúdo da versão + comprovante gerado com `generateCienciaHash` (`src/lib/security/hash.ts`); idempotente por (tema, versão, usuário).
- Comprovante de ciência em PDF (`comprovante-pdf.ts`, jspdf), no mesmo estilo dos comunicados: tema, versão, `temaHash`, data/hora, usuário e `comprovanteHash`. QR code (biblioteca `qrcode` já instalada) apontando para a verificação pública `/verifica/<hash>` SOMENTE se for possível estendê-la sem expor mais dados do que ela já expõe para comunicados; caso contrário, o PDF sai sem QR, com o hash impresso, e a pendência vai para o relatório. Download pelo próprio usuário e por ADMIN/MASTER no painel de ciência.
- Auditoria (`recordAuditLog`, adicionando `'APRENDA_MAIS'` à união `AuditModulo`): criar/editar/publicar/arquivar tema, ciência, normas, sincronização e exportações, com userId, tenantId e IP. Erros ao cliente são genéricos, com requestId.

# 8. TEMA 1 — REFORMA TRIBUTÁRIA JAN/2027 (fase de adaptação)

## 8.1 Regras do conteúdo
- CBS 10,4% devida (referência de 10,5% fixada pelo Senado, PRS 76/2026, − 0,1 p.p. de transição em 2027–2028). IBS 0,05% UF + 0,05% Município. ISS mantido. Essas premissas entram como `A_VALIDAR` até a norma correspondente estar carregada e validada; cite artigos apenas a partir do texto ingerido, nunca de memória.
- SEM SPLIT PAYMENT em jan/2027: guia recebida integralmente; IBS/CBS destacado na NFS-e vai para PROVISÃO e é recolhido na apuração (débitos − créditos); split = flag desligada por competência.
- Nota devolutiva: sem ato, restituição integral do depósito prévio. Se a NFS-e foi emitida, cancelar/ajustar o documento e a apuração (`A_VALIDAR`).
- Créditos de insumos dependem do recolhimento pelo fornecedor (nota + comprovante) e entram na apuração mensal, sem alterar o valor da guia.
- Base de cálculo: cenários LÍQUIDA (tese setorial, com aviso de risco) e BRUTA (leitura literal da LC 214/2025).
- Módulos: M1 Segregação Tabela SP; M2 Depósito Prévio e Devoluções; M3 Recolhimento & Conciliação; M4 Créditos de Insumos.
- Bloco "o que muda": os 6 itens do preview. FAQ: as 6 perguntas do preview.
- Departamento: o "Financeiro" de `fiorix_departamentos`. Se não existir no tenant do Neon, registrar no relatório e usar "TODOS" só no ambiente de teste.

## 8.2 Ferramenta SIMULADOR_FISCAL_7RI (`taxEngine7RI.ts`, funções puras, sem I/O)
- Centavos em `bigint`. ROUND_HALF_UP a 2 casas por tributo (CBS, IBS UF e IBS Mun separados) e por ato.
- Alíquotas por competência (`AprendaMaisTaxRate`). Erro explícito se não houver vigência.
- Rateio por coluna (valores da guia/tabela) ou por estimativa (62,5% padrão, identificado como estimativa).
- Base: LIQUIDA (só a parcela do Oficial) ou BRUTA (total).
- Cobrança POR_FORA: tributos acrescidos ao usuário.
- Cobrança ABSORVIDO, algoritmo exato:
  1. `base0 = arred(parcela ÷ (1 + soma das alíquotas))`;
  2. calcular cada tributo sobre `base0`;
  3. `base = parcela − soma dos tributos` (garante base + tributos = parcela em todos os casos).
- `split = splitObrigatorio` da competência (jan/2027 = false) → `splitRetido = 0` e `recolherApuracao = total IBS/CBS`.
- Créditos: COMPRAS = estimativa (CBS 10,4% + IBS 0,05% + 0,05% sobre o valor das compras), rotulada na tela como "estimativa — o crédito real é o tributo destacado na nota do fornecedor"; APROPRIADO = valor informado.
- Saldo da apuração = débito − créditos. Proteção da segregação = tributo na base BRUTA − tributo na base LÍQUIDA.
- UI: 4 cards (Repasses SP; Base Tributável; IBS/CBS a recolher (apuração); Caixa Líquido 7º RI); banner de proteção; quadro de apuração mensal; exportação PDF (jspdf) e CSV; recolhimento fixo "Por apuração — sem split payment em jan/2027"; salvar simulação opcional.

Testes obrigatórios (`__tests__/aprenda-mais/taxEngine7RI.test.ts`) — guia de R$ 5.000,00, Oficial 62,5%, base líquida, jan/2027:
- Por fora: repasses 1.875,00 | base 3.125,00 | CBS 325,00 | IBS UF 1,56 | IBS Mun 1,56; a recolher 328,12 | splitRetido 0,00 | usuário paga 5.328,12; caixa 3.125,00 | proteção 196,88.
- Absorvido: base 2.828,06 | CBS 294,12 | IBS 1,41 + 1,41 | caixa 2.828,06 | soma = 3.125,00.
- Compras de 120,00 → crédito CBS 12,48 + crédito IBS 0,12. Saldo a recolher 315,52.
- Fechamento do absorvido: para 0 ≤ parcela ≤ R$ 2.000,00 em passos de 7 centavos, base + tributos = parcela.
- Bordas: 0; 0,01; 100% Oficial; Oficial > total (erro); entradas inválidas rejeitadas pelo zod (`abc`, `=1+1`, > R$ 100 mi, % > 100); competência sem alíquota (erro).
- Cobertura de linhas de 100% em `taxEngine7RI.ts`, medida com `npx vitest run __tests__/aprenda-mais/taxEngine7RI.test.ts --coverage --coverage.include=src/lib/aprenda-mais/ferramentas/simulador-fiscal-7ri/taxEngine7RI.ts`.

# 8B. VÍNCULO COM A AGENDA INTELIGENTE (avisos de novas leis e normativas) — ENTREGA 2

Objetivo: todo usuário é avisado, dentro da Agenda Inteligente (`/agenda`), quando surge uma lei ou normativa nova que pode afetar o seu departamento e a sua forma de trabalho. O aviso tem link direto para o tema no Aprenda Mais.

## 8B.1 Regras gerais
- Toda a integração fica em `src/lib/aprenda-mais/agenda-link.ts` e REUTILIZA a camada da agenda (`createAgendaEvent`, `updateAgendaEvent`, `upsertAgendaCategory`, `changeAgendaOccurrenceStatus`, `AgendaAccessContext`, `canUserViewEvent`). É PROIBIDO gravar direto nas tabelas `agenda_*` por fora do service, para manter `localStartDate`/timezone, idempotência dos jobs, `AgendaAuditLog`, permissões e o modo sandbox.
- Fatos do código que a implementação deve respeitar (já conferidos):
  - `createAgendaEvent(ctx, input, now)` aceita `department`, `visibility`, `priority`, `allDay`, `localStartDate`, `timezone`, `categoryId`, `color`, `icon` e `reminders[{channel, offsetMinutes, isMandatory}]`, mas esses reminders pertencem ao próprio `ctx.user`: o input não tem `userId` por reminder.
  - O sync de jobs (`syncNotificationJobsForEvent` em `notification-worker.ts` e a implementação equivalente em `prisma-store.ts`) só gera jobs para dono + participantes. Reminder com `userId` de quem não é participante é ignorado.
  - Janela de materialização: `HORIZON_DAYS_FOR_JOBS = 95` dias; jobs retroativos com mais de 12 h não são criados.
  - O worker ignora o horário silencioso em eventos `INSTITUCIONAL` ou com prioridade `CRITICA`.
  - `AgendaUserPreference.defaultChannel` tem padrão `'EMAIL'`.
  - `canUserViewEvent` compara `department` com `User.departamento` por trim + minúsculas, SEM remover acentos.
  - A agenda não aceita o parâmetro `?evento=`.
- Extensão mínima do núcleo da agenda (a ÚNICA alteração permitida nele):
  - nova função no service (ex.: `addAudienceRemindersToEvent(ctx, eventId, recipientUserIds, reminders)`), implementada nas DUAS stores (prisma e sandbox), que grava um `AgendaReminder` por destinatário com `isMandatory = true`;
  - nas DUAS implementações do sync, um reminder com `userId` e `isMandatory = true` em evento `SETORIAL`/`INSTITUCIONAL` passa a ser elegível mesmo sem o usuário ser participante (a elegibilidade é validada na criação com `canUserViewEvent`). Nada muda para os demais eventos;
  - NÃO adicione os destinatários como participantes (poluiria RSVP e "Compartilhados");
  - testes novos para a extensão, e todos os testes existentes da agenda (`agenda-prisma-store`, `agenda-recurrence-timezone`, `agenda-security-and-rls`, `agenda-welcome-and-notifications`) continuam passando.
- Feature flag nova `FEATURE_AGENDA_APRENDA_MAIS_LINK_ENABLED` em `src/lib/agenda/feature-flags.ts`, no mesmo padrão das existentes (ligada fora de produção; em produção só com `true` explícito). Também respeita `isAgendaEnabled()` e `isAgendaSandboxMode()`.
- A integração NUNCA bloqueia a publicação do tema. Se falhar, o tema é publicado, o vínculo fica `FALHA`, o erro vai para a auditoria e a curadoria mostra "Aviso na Agenda pendente" com o botão "Reenviar para a Agenda" (idempotente).

## 8B.2 Categoria do sistema
Criar via `upsertAgendaCategory`, por tenant, a categoria `slug: 'normativas-aprenda-mais'`: `name: 'Novas normativas'`, `scope: 'INSTITUCIONAL'`, `isSystem: true`, cor roxa/índigo e ícone `GraduationCap`. Ela aparece na legenda e no filtro "Todas categorias" da agenda.

## 8B.3 Eventos criados ao PUBLICAR um tema (ou nova versão)
- Executar com o `AgendaAccessContext` de quem publicou (ADMIN/MASTER). Confirme que esse contexto tem `canAssignOrCreateSetorial` e `canCreateInstitucional`; se não tiver, o vínculo fica `FALHA` ("sem permissão na agenda") e pode ser reenviado.
- Departamentos: converter `tema.departamentoIds` (uuid) para os NOMES exatamente como estão em `fiorix_departamentos`, porque `AgendaEvent.department` e `User.departamento` usam o nome. Se houver usuários cujo `departamento` difere do nome oficial só por acento, liste-os no relatório (o `canUserViewEvent` não os enxergaria).
- Tema "TODOS": UM evento `visibility: 'INSTITUCIONAL'`. Departamentos específicos: UM evento `visibility: 'SETORIAL'` por departamento, com `department` = nome.
- Campos do evento:
  - `title`: "Nova normativa: <título do tema>". Em nova versão: "Normativa atualizada (v<n>): <título do tema>";
  - data: `dataEfeito` do tema, `allDay: true`, `timezone: 'America/Sao_Paulo'`. Sem data de efeito, ou com data no passado: a data da publicação;
  - `priority`: impacto ALTO → `ALTA` (ou `CRITICA` se faltarem ≤ 7 dias para o efeito); MEDIO → `NORMAL`; BAIXO → `BAIXA`;
  - `description` em texto puro, sem HTML: resumo do tema, "O que muda" (até 6 itens), departamentos e o link relativo `/aprenda-mais/<slug>`. Nunca URL externa;
  - `categoryId` da categoria `normativas-aprenda-mais`, cor e ícone da categoria, `retentionClass: 'GOVERNANCA_5_ANOS'`, `status: 'AGENDADO'`, `isConfidential: false`.
- Rastreabilidade em `AprendaMaisAgendaVinculo` (seção 6), um registro por (tema, versão, departamento ou `'*'`).

## 8B.4 Avisos (notificações) aos usuários afetados
- Destinatários: usuários ATIVOS do tenant cujo departamento corresponde a um departamento afetado (mesma regra da seção 3.2), ou todos se "TODOS". Excluir VISITANTE. Validar cada um com `canUserViewEvent`.
- Canal: SOMENTE `POPUP` nesta entrega. EMAIL e PUSH ficam de fora: como o `defaultChannel` padrão é `EMAIL`, a regra "e-mail se a preferência for EMAIL" mandaria e-mail para quase todos. Documente no README como evolução que exige opt-in explícito.
- Avisos por destinatário, criados pela função nova do service (8B.1):
  - aviso imediato ("Nova lei/normativa que pode afetar o seu departamento"), agendado para o momento da publicação, que NÃO pode depender da janela de 95 dias;
  - lembrete 7 dias antes do efeito (`offsetMinutes: 10080`);
  - lembrete 1 dia antes (`offsetMinutes: 1440`);
  - lembretes cujo horário já passou não são criados.
- Entrega pelo worker existente (`processDueAgendaNotificationJobs`, cron `agenda-reminders`). NÃO criar worker paralelo. Verifique se esse fluxo rematerializa jobs de eventos que entram na janela de 95 dias depois; se não, garanta (no mesmo fluxo, de forma idempotente e com teste) que os lembretes de 7 e 1 dia de temas com efeito distante sejam materializados a tempo.
- Horário silencioso: o worker já o respeita em eventos `SETORIAL` comuns e o ignora em `INSTITUCIONAL`/`CRITICA`. Mantenha esse comportamento e documente.
- `payloadJson` do job: `{ origem: 'APRENDA_MAIS', temaId, temaVersao, slug, impacto }`. Sem dados pessoais.
- Limite de segurança: no máximo 500 destinatários por execução, em lotes. Acima disso, continuar na execução seguinte de forma idempotente e registrar no relatório.

## 8B.5 Ciclo de vida sincronizado
- Ciência dada no Aprenda Mais: marcar como `LIDO` os jobs `POPUP` pendentes (`PENDENTE`, `DISPONIVEL`, `ADIADO`) daquele usuário para aquele tema/versão e desativar os lembretes futuros dele (`isActive = false`), via service. A ciência continua sendo gravada só pelo próprio usuário.
- Nova versão: os eventos da versão anterior são atualizados com o sufixo "(substituída pela v<n>)" e cancelados via service, o que leva o sync a invalidar os jobs pendentes; os vínculos antigos viram `OBSOLETO`. Os eventos e avisos da nova versão são criados e a ciência volta a ficar pendente.
- Tema arquivado: eventos futuros cancelados via `changeAgendaOccurrenceStatus`/`updateAgendaEvent`; jobs pendentes ficam `CANCELADO`.
- Norma validada no Radar e ligada a um tema PUBLICADO: aviso `POPUP` "Atualização normativa em <título do tema>" para os departamentos do tema, anexado ao evento já existente do tema (sem evento novo), com idempotência por (norma, hashConteudo, usuário).

## 8B.6 Interface na Agenda Inteligente
- Em `/agenda`, coluna direita, abaixo de "Próximos compromissos": card "Novas leis e normativas do seu departamento", com os temas PUBLICADOS que afetam o departamento do usuário (ciência pendente primeiro), badge de impacto, data de efeito e contagem regressiva ("Entra em vigor em 5 dias").
- Botões "Abrir no Aprenda Mais" (`/aprenda-mais/<slug>`) e "Dar ciência" (leva à página do tema, que exige a leitura).
- Estado vazio: "Nenhuma normativa nova para o seu departamento."
- Resumo no topo da agenda: incluir "Normativas pendentes: N" ao lado de Hoje/Próximos 7 dias/Pendentes/Concluídos.
- O pop-up de lembrete da agenda mostra o ícone da categoria e o botão "Abrir no Aprenda Mais" quando `payloadJson.origem === 'APRENDA_MAIS'`.
- Boas-vindas do login (`getWelcomeSummaryForSession`): incluir a contagem de normativas pendentes do departamento, sem quebrar `agenda-welcome-and-notifications.test.ts`.
- Dados do card via `GET /api/aprenda-mais/agenda-resumo`: `requireAgendaAccess` + `requireTenant`; devolve só temas do departamento do usuário (ou de todos para MASTER/ADMIN/SUBSTITUTO); payload mínimo: id, slug, título, impacto, dataEfeito, cienciaPendente. Registrar no inventário de rotas.

## 8B.7 Interface no Aprenda Mais
- Página do tema: selo "📅 Na Agenda Inteligente: <departamentos> em <data>" com link "Ver na Agenda" para `/agenda/calendario` (use parâmetro de data apenas se a página já o aceitar; não crie suporte a `?evento=`).
- Curadoria: coluna "Agenda" (Enviado / Pendente / Falha) e botão "Reenviar para a Agenda".

## 8B.8 Testes obrigatórios (`__tests__/aprenda-mais/agenda-link.test.ts`)
- Publicar tema com 2 departamentos cria 2 eventos SETORIAIS com `department` correto. Tema "TODOS" cria 1 INSTITUCIONAL e vínculo com `departamentoNome = '*'`.
- Republicar a mesma versão não duplica eventos, lembretes, jobs nem vínculos.
- Usuário de outro departamento NÃO vê o evento (`canUserViewEvent`) e NÃO recebe aviso.
- Prioridade correta por impacto e por proximidade (≤ 7 dias → `CRITICA`).
- Aviso imediato criado mesmo com efeito a 120 dias; lembretes de 7 e 1 dia criados só quando ainda estão no futuro e materializados a tempo.
- Nenhum job `EMAIL` ou `PUSH` é criado.
- Ciência marca os jobs como `LIDO` e desativa os lembretes só daquele usuário.
- Nova versão torna a anterior `OBSOLETO` e reabre a ciência. Arquivar cancela os futuros.
- Falha na agenda não impede a publicação e fica registrada para reenvio.
- Com a flag desligada, nada é criado na agenda.
- `description` sem HTML, com link apenas relativo.
- `/api/aprenda-mais/agenda-resumo`: 401 sem sessão; só temas do departamento do usuário.
- Extensão do sync: reminder `isMandatory` com `userId` não participante gera job apenas em evento SETORIAL/INSTITUCIONAL; em evento INDIVIDUAL continua ignorado.
- Todos os testes existentes da agenda continuam passando.

# 9. NEON DE TESTE, SEED E CARGA DE NORMAS

## 9.1 `scripts/aprenda-mais/with-neon-env.ps1` (obrigatório antes de qualquer operação de banco)
- Lê `.env.neon.local` linha a linha e define `DATABASE_URL`/`DIRECT_URL` só no processo, SEM imprimir.
- Valida com `[uri]`: host termina em `.neon.tech`, não contém `supabase` e é diferente do host do `.env`/`.env.local` (comparar só os hosts, sem imprimir).
- Imprime apenas `Neon OK: <projeto/branch sem credenciais>` ou `ABORTADO: <motivo>`.
- Define `ALLOW_APRENDA_MAIS_APPLY=neon` e executa o comando recebido em `-Cmd`, devolvendo o mesmo exit code.
- Falha de validação → exit 1 → PARE.

## 9.2 Schema base no Neon
- `scripts/aprenda-mais/check-neon-base.ts` (via helper) informa, sem imprimir credenciais, se existem no Neon: enum `Role`, tabelas de `User` e `Tenant` e `fiorix_departamentos`.
- Se faltarem as tabelas base: é permitido `npx prisma db push --skip-generate` SOMENTE via helper (nunca com `--accept-data-loss`).
- Se faltar `fiorix_departamentos`: aplique, via helper, a migration existente em `supabase/` que a cria. Se não a encontrar, PARE.

## 9.3 Migration no Neon
`powershell -File scripts/aprenda-mais/with-neon-env.ps1 -Cmd "npx prisma db execute --file supabase/prepared-migrations/20261211120000_fiorix_aprenda_mais.sql --schema prisma/schema.prisma"`
Depois, rode o script uma segunda vez para provar a idempotência. Registre no relatório se o enum foi aplicado ou pulado.

## 9.4 Seed do Tema 1 e ingestão de normas
`seed-tema-reforma-2027.ts`:
- cria o tema (versão 1, `exigeCiencia=true`), os 4 módulos, as 6 FAQs, os destaques e os vínculos tema↔norma;
- cria as alíquotas jan/2027 (CBS 104000 ppm, IBS_UF 500, IBS_MUN 500, `splitObrigatorio=false`);
- parâmetro `--status`: o padrão é `EM_REVISAO` (usado em produção até a revisão jurídica). `PUBLICADO` só é aceito no Neon e exige `--revisor <email>` de um usuário de teste ADMIN diferente do curador, gravando `revisadoPorId`, `revisadoEm` e `revisaoHash` (respeita a seção 3.5);
- na Entrega 1, cria as normas do Tema 1 só com metadados (tipo, número, ano, órgão, título, `fonteUrl` oficial, `status A_VALIDAR`, `textoIntegral` vazio) e apenas para as normas cuja URL oficial está listada abaixo (EC 132/2023, LC 214/2025 e Lei SP 11.331/2002); o texto integral e os dispositivos chegam na Entrega 3 pela ingestão;
- recusa gravar sem `ALLOW_APRENDA_MAIS_APPLY=neon`; é idempotente.

`ingest-normas.ts` (Entrega 3):
- `--dry-run` (padrão: só coleta, divide e relata) e `--apply` (só com `ALLOW_APRENDA_MAIS_APPLY=neon`);
- upsert por chave única + hash; HTML → texto puro; detectar charset; dividir em dispositivos (Art., §, incisos, alíneas); tudo como `A_VALIDAR`.
- Fontes iniciais (somente URLs oficiais; confirme que cada URL responde; se não confirmar, enviar para inclusão manual — NÃO inventar):
  - EC 132/2023 — https://www.planalto.gov.br/ccivil_03/constituicao/emendas/emc/emc132.htm
  - LC 214/2025 — https://www.planalto.gov.br/ccivil_03/leis/lcp/lcp214.htm
  - leis complementares posteriores da reforma (buscar no Planalto e confirmar);
  - Resolução do Senado da alíquota de referência 2027 (PRS 76/2026 → resolução promulgada);
  - Lei SP 11.331/2002 — https://www.al.sp.gov.br/repositorio/legislacao/lei/2002/lei-11331-26.12.2002.html
  - atos da RFB sobre CBS e cronograma do split payment;
  - resoluções do CGIBS (confirmar o domínio oficial antes de incluir na allowlist; se não estiver nela, inclusão manual);
  - NTs da NFS-e Nacional — https://www.gov.br/nfse
  - NSCGJ-SP Tomo II, Cap. XX; Provimentos CNJ pertinentes.
- Relatório da carga: `docs/aprenda-mais/CARGA_NORMAS.md` (fontes acessadas, normas, dispositivos, bloqueios, inclusão manual).

`docs/aprenda-mais/CURADORIA.md`: guia para cadastrar novos temas, com modelo de tema, checklist de revisão e critérios de impacto e departamentos.

# 10. PLANO DE EXECUÇÃO (3 entregas)

## 10.0 Antes de tudo (no início da Entrega 1)
1. Salve esta especificação, na íntegra, em `docs/aprenda-mais/SPEC.md` e faça commit. Consulte-a ao longo do trabalho em vez de depender da memória. Ao fim de cada entrega, registre no próprio SPEC as decisões tomadas.
2. Ler a seção 1. Criar o branch `feat/aprenda-mais`.
3. Linha de base COMPLETA: `npm run typecheck` e `npx vitest run` (suíte inteira). Registre em `docs/aprenda-mais/BASELINE.md` o resultado e a lista exata de testes que já falham antes de qualquer alteração. Nenhuma falha dessa lista pode ser atribuída à entrega, e nenhuma falha nova é aceitável.

## 10.1 Entrega 1 — Base (branch `feat/aprenda-mais`)
1. Feature flags do módulo (3.6). Perfil FINANCEIRO + testes. Validar. Commit.
2. Schema completo (incluindo as tabelas usadas nas Entregas 2 e 3, para haver uma única migration) + migration + rollback + teste da migration. `npx prisma generate` e typecheck. Commit.
3. Helper Neon → checagem do schema base (9.2) → migration no Neon (duas vezes).
4. PARE (checkpoint intermediário): relatório curto com o resultado no Neon (schema base, enum aplicado ou pulado, idempotência, tabelas criadas). Aguarde aprovação para seguir.
5. Motor fiscal + testes + cobertura (instalar `@vitest/coverage-v8` como devDependency). Commit.
6. Domínio e APIs da Entrega 1 (temas, revisão, departamentos, ciência, comprovante, export, retenção), com testes:
   - 401 sem sessão; 403 VISITANTE; 404 com a flag desligada; flag `master` só libera MASTER;
   - leitura restrita ao departamento ou "TODOS" (incluindo usuário sem departamento);
   - RASCUNHO/EM_REVISAO invisível a leitores;
   - SUBSTITUTO não publica; publicar exige revisão aprovada por outra pessoa e com o mesmo hash; edição após a aprovação invalida a revisão;
   - ciência idempotente, invalidada por nova versão, com comprovante PDF;
   - expurgo respeita os prazos da seção 3.7;
   - CSV injection neutralizado; markdown sem XSS.
   Commit.
7. Seed do Tema 1 (`--status PUBLICADO --revisor <ADMIN de teste>` no Neon) e normas só com metadados. Commit dos scripts e docs. Nunca commitar dados ou env.
8. UI: hub, página do tema (fiel ao preview no Tema 1), Tira-dúvidas pelo FAQ, curadoria com revisão e painel de ciência, radar em modo leitura e cadastro manual (MASTER), menu com contador. Estados de carregamento, vazio e erro; teclado e ARIA; next-themes; rodapé legal. Commit.
9. Validação: `npm run typecheck`; `npx eslint --max-warnings=0` nos arquivos alterados; `npm run lint:security`; `npx vitest run` (comparar com o BASELINE); `npm run ci:hygiene`.
10. Preview:
    - suba `npm run dev` pelo helper Neon (o Next não sobrescreve variáveis já definidas no processo, então o banco será o Neon);
    - antes, identifique pelo código (sem ler `.env*`) as variáveis de serviços externos de escrita que o layout ou o Aprenda Mais acionam (storage, realtime, push, conector, e-mail). Se alguma apontar para produção, defina-a vazia no processo do dev server ou restrinja o teste para não acioná-la. PARE se não for possível isolar;
    - usuários de teste só no Neon: FINANCEIRO (departamento Financeiro), COLABORADOR de outro departamento, dois ADMIN (curador e revisor) e VISITANTE;
    - verificar no navegador da IDE: hub filtrado por departamento; tema fiscal com os valores da seção 8.2; ciência e comprovante PDF; fluxo curadoria → revisão por outro ADMIN → publicação; bloqueio de publicação sem revisão; exportações; flag desligada (404); console sem erros; VISITANTE recebe 403.
11. PARE e entregue o relatório da Entrega 1 (seção 12). Aguarde aprovação explícita.

## 10.2 Entrega 2 — Agenda Inteligente (branch `feat/aprenda-mais-agenda`)
1. Criar o branch a partir de `feat/aprenda-mais`. Rodar novamente os testes da agenda para confirmar a linha de base.
2. Extensão mínima do service/sync da agenda (8B.1) + testes da extensão. Commit.
3. `agenda-link`, categoria, eventos, avisos POPUP, ciclo de vida, `agenda-resumo`, card e resumo em `/agenda`, selo no tema e coluna na curadoria + testes 8B.8. Commit.
4. Validação completa (comparar com o BASELINE; todos os testes da agenda passando).
5. Preview: após publicar o Tema 1, o FINANCEIRO vê o evento "Nova normativa" em `/agenda`, o card "Novas leis e normativas do seu departamento", o resumo "Normativas pendentes" e o aviso pop-up; o COLABORADOR de outro departamento NÃO vê nada disso; dar ciência remove a pendência do card e dos avisos; com a flag da agenda desligada, nada é criado.
6. PARE e entregue o relatório da Entrega 2. Aguarde aprovação explícita.

## 10.3 Entrega 3 — Radar e IA (branch `feat/aprenda-mais-radar-ia`)
1. Criar o branch a partir de `feat/aprenda-mais-agenda`.
2. Radar anti-SSRF, ingestão (`--dry-run` → `--apply` no Neon), histórico de versões das normas (`AprendaMaisNormaVersao`), sincronização manual pelo MASTER, cron autenticado sem agendamento, selo "Atualizado agora" e bloco "O que mudou desde a sua ciência". Testes: allowlist, IP privado e redirect externo bloqueados; versão nova gerada só quando o hash muda; aviso de norma validada (8B.5) idempotente. Commit.
3. Assistente com IA atrás de `FEATURE_APRENDA_MAIS_ASSISTENTE_ENABLED`, com o conjunto de avaliação `assistente-golden.test.ts`; citação inexistente descartada. Commit.
4. Validação completa (comparar com o BASELINE).
5. Preview: radar com normas carregadas e status; sincronização; selo e bloco de alterações; Tira-dúvidas com e sem a flag do assistente; console sem erros.
6. PARE e entregue o relatório da Entrega 3.

# 11. CRITÉRIOS DE ACEITE
Entrega 1:
- Hub genérico: um novo tema pode ser criado, revisado por outra pessoa e publicado SEM alterar código (exceto ferramentas novas, que entram pelo registry).
- Nenhum tema é publicado sem revisão aprovada por uma segunda pessoa para o mesmo conteúdo.
- Leitores veem apenas temas publicados do seu departamento ou "TODOS". A ciência funciona por versão e gera comprovante PDF.
- Tema 1 fiel ao preview. Simulador com os valores exatos da seção 8.2, cobertura de 100% no motor. Sem split em jan/2027.
- FINANCEIRO com menor privilégio. Rotas registradas no inventário, no nav-permissions e no catálogo de módulos. Flags funcionando nos três estados.
- Retenção implementada e documentada.

Entrega 2:
- Publicar um tema gera, de forma idempotente, eventos e avisos POPUP na Agenda Inteligente apenas para os departamentos afetados. Ciência, nova versão e arquivamento ficam sincronizados. Falha na agenda não bloqueia a publicação. Todos os testes existentes da agenda continuam passando.

Entrega 3:
- Normas com link oficial, status e histórico de versões; o usuário vê o que mudou desde a sua ciência.
- O assistente passa no conjunto de avaliação, nunca cita norma inexistente e pode ser desligado sem afetar o resto do módulo.

Todas as entregas:
- Nenhuma falha nova em relação ao BASELINE; typecheck, eslint (0 warnings), lint:security e ci:hygiene limpos. Nenhum segredo exposto. Nada aplicado fora do Neon.
- Nenhuma norma, artigo ou URL inventada. Pendências marcadas `A_VALIDAR`.

# 12. RELATÓRIO DE CADA ENTREGA (em português)
- Arquivos alterados e lista de commits do branch da entrega.
- Validações executadas, resultado de cada uma e comparação com o BASELINE.
- Entrega 1: Neon (schema base, migration, enum aplicado ou pulado, idempotência), seed (departamento Financeiro encontrado ou não), fluxo de revisão por duas pessoas testado, situação do QR code no comprovante.
- Entrega 2: eventos e avisos criados no preview, extensão feita no service/sync, comportamento da janela de 95 dias e usuários com departamento divergente do nome oficial.
- Entrega 3: números da carga de normas, dispositivos, versões, bloqueios e itens de inclusão manual; resultado do conjunto de avaliação do assistente.
- Pendências `A_VALIDAR`, riscos e limitações (rate limit em memória, sincronização e expurgo sem agendamento, avisos só POPUP, horário silencioso ignorado em INSTITUCIONAL/CRITICA).
- Somente no relatório final (Entrega 3): sugestão de 5 próximos temas por departamento, como pauta para a curadoria, apenas com títulos e justificativa de impacto, SEM conteúdo normativo inventado.
- Atualizar `docs/aprenda-mais/PRODUCAO.md` com o roteiro de produção abaixo. Cada passo exige aprovação explícita:
  1. revisão jurídica do Tema 1 e das normas `A_VALIDAR`;
  2. migration no Supabase (enum `FINANCEIRO` e tabelas) ANTES de qualquer deploy de código;
  3. deploy do código com todas as flags desligadas;
  4. homologação em produção com `FEATURE_APRENDA_MAIS_ENABLED=master`;
  5. criação dos usuários FINANCEIRO e revisão dos departamentos;
  6. liberação geral (`FEATURE_APRENDA_MAIS_ENABLED=true`) e, depois, a flag da agenda;
  7. publicação do Tema 1 (de `EM_REVISAO` para `PUBLICADO`, com revisor) ATÉ 25/12/2026, para que o lembrete de 7 dias antes do efeito (01/01/2027) ainda seja entregue; depois dessa data o evento já nasce com prioridade `CRITICA`;
  8. assistente com IA ligado por último, depois de acompanhar o uso do FAQ;
  9. merge dos branches em `main`, na ordem das entregas.

---

## Registro de decisões por entrega

### Entrega 1
- **Adendo Comunicado Conjunto ANOREG/SP · ARISP · SINOREG · ARPEN · CNB · IEPTB · IRTDPJ (11/12/2026):**
  - **Regra de arredondamento padrão:** adotar a regra da 3ª casa decimal da Lei Estadual SP nº 11.331/2002 (§ 1º art. 6º por analogia): na 3ª casa decimal após a vírgula, dígito `≤ 5` arredonda para menos e `≥ 6` arredonda para mais (exemplos oficiais: `R$ 2,34556 → R$ 2,34`; `R$ 2,34656 → R$ 2,35`; `IBS < R$ 0,01` arredonda para `R$ 0,00` quando a 3ª casa `≤ 5`). Manter `ROUND_HALF_UP` como opção comparativa testada no `taxEngine7RI.ts`.
  - **Cenários de base de cálculo (3 modos):**
    1. `TABELA_SP_EXCETO_MUNICIPIO` (padrão oficial do comunicado: Registrador/Tabelião + Estado + Secretaria da Fazenda + TJ + MP + Fundo do Registro Civil + Santa Casa, excluindo Município/ISS);
    2. `LIQUIDA_OFICIAL` (somente parcela do Registrador);
    3. `BRUTA_TOTAL` (total incluindo Município/ISS).
  - **Alíquotas parametrizadas (`AprendaMaisTaxRate`, selo `A_VALIDAR`):** ler sempre da tabela de alíquotas sem hardcode definitivo, cobrindo nos testes tanto `CBS 10,4% + IBS 0,1%` (transição LC 214) quanto `CBS 10,5% + IBS 0,1%` (citado no comunicado de 11/12/2026), até a publicação da tabela eletrônica provisória de `01/01/2027`.
  - **Nomenclatura e ordem oficial 2027 das colunas:** `Registrador / Tabelião` → `Estado` → `Secretaria da Fazenda` → `Tribunal de Justiça` → `Ministério Público` → `Fundo do Registro Civil` → `Santa Casa` → `Município` → `IBS` → `CBS` → `Total`.
  - **Marcos operacionais novos para o Tema 1:** tabela eletrônica provisória `01/01–07/01/2027`; nova tabela com UFESP 2027 em `08/01/2027`; layout DICOGE/Selo Digital/Portal TJSP em adequação para transmissão a partir de `02/01/2027`; consulta formal à Secretaria Municipal da Fazenda da Capital em `09/12/2026` sobre NFS-e em CNPJ técnico (vinculação CPF do titular a CNPJ `303-4`/`413-8`, `A_VALIDAR`); alerta de ISS por dentro na Capital (`Município` não integra base IBS/CBS).
- **Neon de teste (`fiorix_departamentos`):** criada exclusivamente no Neon via `scripts/aprenda-mais/bootstrap-neon-departamentos.sql` (com seed de departamentos incluindo `Financeiro`), mantendo a migration oficial `20261211120000_fiorix_aprenda_mais.sql` limpa para produção/Supabase (onde `fiorix_departamentos` já existe).
- **Bootstrap adicional exclusivo no Neon:** adicionados em `scripts/aprenda-mais/bootstrap-neon-departamentos.sql` os itens base ausentes no snapshot de teste do Neon (`User.totpRequired`, labels base de `Role` e tabelas `fiorix_nav_role_rules` / `fiorix_nav_user_rules`) e concedido `aprenda_mais_hub` para `COLABORADOR`, `USER` e `RH` via `fiorix_nav_role_rules` no seed de usuários de teste (`seed-neon-test-users.ts`), preservando integralmente o fallback legado testado por `nav-permissions-v2.test.ts` e `menu-nomenclature-rbac.test.ts`.
- **QR Code e Verificação Pública (`/verifica/[hash]`):** habilitado no Comprovante de Ciência em PDF (`comprovante-pdf.ts`) reutilizando `src/app/verifica/[hash]/page.tsx` com as mesmas regras estritas de mascaramento LGPD de `FiorixComunicadoCiencia`, considerando válido exclusivamente quando `dataCiencia` está preenchida.
- **Preview local isolado no Neon (`with-neon-env.ps1 -IsolateExternal`):** define string vazia `""` nas variáveis de serviços externos (Supabase, VAPID, SMTP, Resend, Connector e Gemini) para impedir fallback de `@next/env` no `.env`/`.env.local` e ativa `FIORIX_AGENDA_SANDBOX_MODE=true`.
- **Resiliência a concorrência em ciência (`ciencia.ts` e `AprendaMaisTemaClient.tsx`):** tratamento explícito de conflito único `P2002` na gravação de `VIEW`/`CONFIRM` e deduplicação no cliente para dupla montagem em React StrictMode.

### Entrega 2 — Decisões e Validações (Vínculo com a Agenda Inteligente)
- **Extensão mínima da Agenda (`service.ts`, `notification-worker.ts`, `prisma-store.ts`, `types.ts`, `feature-flags.ts`):**
  - Nova flag `FEATURE_AGENDA_APRENDA_MAIS_LINK_ENABLED` (`isAgendaAprendaMaisLinkEnabled()`).
  - Suporte em `syncNotificationJobsForEvent` e `syncPrismaNotificationJobsForEvent` para lembretes `isMandatory` de destinatários fora de `AgendaParticipant` exclusivamente em eventos `SETORIAL` e `INSTITUCIONAL` (mantendo eventos `INDIVIDUAL` estritamente ignorados).
  - Rematerialização automática no worker (`processDueAgendaNotificationJobs` e `processDuePrismaNotificationJobs`) para eventos `SETORIAL`/`INSTITUCIONAL` com `isMandatory` que entram na janela de 95 dias, preservando `payloadJson`.
  - Campo `normativasPendentes` em `AgendaWelcomeResponse` e helpers `addAudienceRemindersToEvent` / `markAudienceAgendaAlertsReadForUser`.
- **Motor de vínculo (`src/lib/aprenda-mais/agenda-link.ts`):**
  - Categoria sistêmica `normativas-aprenda-mais` (`Novas normativas`), prioridade automática (`BAIXA`, `NORMAL`, `ALTA`, `CRITICA` quando `dataEfeito <= 7` dias), retenção `GOVERNANCA_5_ANOS`, `description` sem HTML e apenas link relativo `/aprenda-mais/<slug>`, canal estrito `POPUP` (zero `EMAIL`/`PUSH`).
  - Lote máximo de 500 destinatários por execução com detecção de divergência de acentuação entre `User.departamento` e `fiorix_departamentos` (sem alterar `canUserViewEvent`).
  - Idempotência no reenvio (`RESEND_AGENDA`), obsoletização automática de vínculos anteriores em nova versão/arquivamento (`OBSOLETO` + cancelamento na Agenda) e alerta acoplado ao validar norma (`NORMA_UPDATE_*`). Falhas na Agenda não bloqueiam a publicação e ficam gravadas em `fiorix_aprenda_mais_agenda_vinculos` (`FALHA`) + `recordAuditLog`.
- **RBAC e UI (`/agenda` + `/aprenda-mais`):**
  - Middleware (`src/auth.config.ts`): adicionada rota `/agenda` à allowlist de `FINANCEIRO` para acesso via regras explícitas `agenda_minha`/`agenda_calendario` em `fiorix_nav_role_rules`, preservando o menu lateral mínimo no fallback legado.
  - Endpoints/UI: `GET /api/aprenda-mais/agenda-resumo`, `NormativasDepartamentoCard` (com formatação segura de data `YYYY-MM-DD` sem recuo de fuso UTC→SP), indicador `Normativas pendentes: N` e card direito em `AgendaInteligenteClient`, banner em `WelcomeLoginModal`, botão `"Abrir no Aprenda Mais"` em `GlobalAgendaReminderHost`, selo `"Na Agenda Inteligente"` + link `/agenda/calendario` em `AprendaMaisTemaClient` (`#ciencia`), coluna `Agenda` + ação `RESEND_AGENDA` em `AprendaMaisGestaoClient`.
- **Neon de teste & Preview (`FIORIX_AGENDA_SANDBOX_MODE=false`):**
  - Adicionados stubs fail-closed (`auth.uid()` e `public.get_auth_tenant_id()`) no script exclusivo Neon `bootstrap-neon-departamentos.sql` para aplicar `20261125090000_fiorix_agenda_inteligente_v1.sql` sem modificações.
  - Upsert de `agenda_minha` e `agenda_calendario` para `FINANCEIRO` e `COLABORADOR` no `seed-neon-test-users.ts`.
  - Validado em `http://localhost:3005` com `admin.revisor@7ri.local`, `financeiro.teste@7ri.local` e `colaborador.teste@7ri.local` (detalhes no relatório da Entrega 2).

### Entrega 3 — Decisões e Validações (Radar, Ingestão & Assistente RAG Fechado)
- **Radar Normativo anti-SSRF (`src/lib/aprenda-mais/normativeRadar.ts`):**
  - Allowlist HTTPS fixa de 9 domínios oficiais, resolução DNS prévia contra IPs privados/loopback/link-local/reservados, validação de redirects (`redirect: 'manual'`, máx. 3 saltos), `robots.txt`, rate limit 1 req/s por host, timeout de 15 s, limite de 5 MB, detecção passiva de bloqueios/CAPTCHA (nunca contornados) e decodificação `windows-1252` via `TextDecoder` nativo.
  - Extração estruturada em `AprendaMaisDispositivo` (`Art.`, `§`, `Parágrafo único`) e versionamento em `AprendaMaisNormaVersao` gerado exclusivamente quando `hashConteudo` muda (idempotente com hash igual; toda mudança textual recoloca `status = A_VALIDAR`).
- **Carga no Neon (`scripts/aprenda-mais/ingest-normas.ts` & `docs/aprenda-mais/CARGA_NORMAS.md`):**
  - Executada `--dry-run` e `--apply` duas vezes no Neon: `LEI_SP_11331_2002` (92 dispositivos, `v1`) e `PORTAL_NFSE_GOVBR` (1 dispositivo, `v1`) ingeridos com idempotência comprovada (`0` novas/alteradas na 2ª execução); `www.planalto.gov.br` (`EC_132_2023`, `LC_214_2025`) atingiu timeout de 15 s e foi registrado sem contorno, permanecendo as pendências sem URL confirmada na fila manual (`RADAR_MANUAL_QUEUE_REFERENCES`).
- **Sincronização manual & Cron sem agendamento:** `POST /api/aprenda-mais/sync` (MASTER) e `/api/cron/aprenda-mais-sync` (`isCronAuthorized`), registrados em `route-access-inventory.ts`, sem entradas automáticas em `vercel.json`.
- **Assistente RAG Fechado (`src/lib/aprenda-mais/assistente.ts`, `assistente/route.ts`, `assistente-golden.test.ts`):**
  - Atrás de `FEATURE_APRENDA_MAIS_ASSISTENTE_ENABLED`: recuperação top-8 lexical, neutralização de prompt injection no prompt e nos trechos (`<DADOS_NAO_CONFIAVEIS>`), validação `zod` com descarte de citações não autorizadas e valores numéricos exclusivamente vindos de `taxEngine7RI.ts`; fallback puro determinístico validado com a flag desligada e conjunto de avaliação de 13 cenários (`10` perguntas reais + `3` injections).
