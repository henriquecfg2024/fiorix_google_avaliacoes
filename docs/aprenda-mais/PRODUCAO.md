# Roteiro de Implantação em Produção — FIORIX › Aprenda Mais

**Importante:** cada etapa abaixo exige autorização explícita antes da execução em produção (Supabase / Vercel). Nunca execute comandos de escrita no Supabase durante desenvolvimento local.

## Sequência Obrigatória de Go-Live

1. **Revisão jurídica do Tema 1 e das normas `A_VALIDAR`:** utilizar o dossiê [REVISAO_JURIDICA_A_VALIDAR.md](./REVISAO_JURIDICA_A_VALIDAR.md) para validar integralmente os textos dos módulos `M1`–`M4`, alíquotas de `AprendaMaisTaxRate` (incluindo tabela provisória 01/01–07/01/2027 e UFESP 08/01/2027 conforme Comunicado ANOREG/SP de 11/12/2026) e metadados das normas no Radar.
2. **Migration no Supabase antes do deploy de código:** aplicar `supabase/prepared-migrations/20261211120000_fiorix_aprenda_mais.sql` (que adiciona `'FINANCEIRO'` ao enum `"Role"`, cria as 13 tabelas `fiorix_aprenda_mais_*`, índices GIN e políticas RLS) **antes** de subir código novo.
3. **Deploy do código com todas as flags desligadas:** realizar o deploy mantendo `FEATURE_APRENDA_MAIS_ENABLED` ausente/`false`, `FEATURE_AGENDA_APRENDA_MAIS_LINK_ENABLED=false` e `FEATURE_APRENDA_MAIS_ASSISTENTE_ENABLED=false`.
4. **Homologação em produção restrita (`MASTER`):** definir `FEATURE_APRENDA_MAIS_ENABLED=master` e validar acesso, emissão de comprovante PDF e verificação `/verifica/<hash>` com usuário `MASTER`.
5. **Criação de usuários `FINANCEIRO` e concessão em Permissões de Menu:** conferir se `public.fiorix_departamentos` possui o departamento `Financeiro` ativo, vincular os colaboradores com perfil `FINANCEIRO` e configurar `/configuracoes/permissoes-menu` (`aprenda_mais_hub`) para conceder acesso de leitura a qualquer perfil, departamento ou colaborador específico (inclusive `VISITANTE`) que deva utilizar o hub, mantendo `aprenda_mais_gestao` restrito a `MASTER`, `ADMIN` e `SUBSTITUTO`.
6. **Liberação geral do Hub e depois da Agenda (Entrega 2):** alterar `FEATURE_APRENDA_MAIS_ENABLED=true` e, após estabilização, habilitar a flag de integração com a Agenda Inteligente.
7. **Publicação oficial do Tema 1 até 25/12/2026:** promover o Tema 1 de `EM_REVISAO` para `PUBLICADO` com aprovação de segunda pessoa (`ADMIN`/`MASTER`) até **25/12/2026**, garantindo que o lembrete de 7 dias antes de `01/01/2027` seja entregue (após essa data o evento nasce com prioridade `CRITICA`).
8. **Assistente com IA por último (Entrega 3):** ativar `FEATURE_APRENDA_MAIS_ASSISTENTE_ENABLED=true` somente após acompanhar o uso do FAQ determinístico em produção.
9. **Merge dos branches em `main` na ordem das entregas:** `feat/aprenda-mais` -> `feat/aprenda-mais-agenda` -> `feat/aprenda-mais-radar-ia`.
