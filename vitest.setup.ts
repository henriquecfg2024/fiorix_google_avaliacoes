/**
 * Setup global do Vitest para o fiorix-connector.
 *
 * Em CI (GitHub Actions) não existe `.env`, e `src/config/env.ts` valida o ambiente
 * no carregamento do módulo, encerrando o processo (`process.exit(1)`) quando faltam
 * variáveis obrigatórias. Isso derrubava todas as suítes que importam `logger`,
 * `api` ou `scheduler`.
 *
 * Aqui definimos apenas valores NÃO SENSÍVEIS, e somente quando a variável ainda não
 * existe no processo. Na estação local, o `.env.<ambiente>` (carregado com override)
 * continua prevalecendo.
 *
 * - Credenciais/hosts: placeholders em domínios `.invalid` (RFC 2606), que nunca
 *   resolvem DNS — nenhuma conexão real com SRVSQL, SRVSIPLANIA ou FIORIX é possível.
 * - Perfil operacional: mesmos intervalos/offsets de agendamento usados pelo perfil
 *   de produção do connector, para que as suítes que simulam o relógio do Scheduler
 *   e o Briefing de Infra sejam determinísticas em qualquer máquina.
 */
const CI_TEST_ENV_DEFAULTS: Record<string, string> = {
  // Placeholders obrigatórios (zod em src/config/env.ts) — não são segredos
  FIORIX_API_URL: 'https://fiorix-ci.invalid',
  CONNECTOR_ID: 'ci-test-connector',
  CONNECTOR_SECRET: 'ci-test-placeholder-not-a-secret',
  SQL_SERVER_HOST: 'ci-sqlserver.invalid',
  SQL_SERVER_DATABASE: 'CI_TEST_DB',
  SQL_SERVER_USER: 'ci_test_reader',
  SQL_SERVER_PASSWORD: 'ci-test-placeholder-not-a-secret',
  SHADOW_MODE: 'false',

  // Perfil operacional de agendamento (não sensível)
  SYNC_INTERVAL_SECONDS: '3600',
  BI_SYNC_INTERVAL_SECONDS: '3600',
  PRODUTIVIDADE_SYNC_INTERVAL_SECONDS: '3600',
  TAREFAS_SYNC_INTERVAL_SECONDS: '3600',
  METAS_SYNC_INTERVAL_SECONDS: '3600',
  METAS_RECONCILIATION_INTERVAL_MINUTES: '1440',
  BI_OFFSET_SECONDS: '0',
  METAS_OFFSET_SECONDS: '900',
  PRODUTIVIDADE_OFFSET_SECONDS: '1800',
  TAREFAS_OFFSET_SECONDS: '2700',
  METAS_SYNC_MODE: 'incremental',
  RETORNOS_SYNC_INTERVAL_SECONDS: '3600',
  RETORNOS_OFFSET_SECONDS: '1200',
  IMPRESSOES_SYNC_INTERVAL_SECONDS: '3600',
  IMPRESSOES_OFFSET_SECONDS: '1500',
};

for (const [key, value] of Object.entries(CI_TEST_ENV_DEFAULTS)) {
  if (process.env[key] === undefined || process.env[key] === '') {
    process.env[key] = value;
  }
}
