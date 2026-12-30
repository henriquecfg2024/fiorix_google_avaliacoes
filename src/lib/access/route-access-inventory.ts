/**
 * FIORIX — Fase 6.0 | Inventário estático de cobertura de rotas, APIs e server actions
 *
 * Finalidade: listar TUDO o que, no futuro, precisará passar pelo guard de
 * acesso granular, classificado por módulo canônico e risco.
 *
 * ESTE ARQUIVO É SOMENTE DADO. Nenhuma rota, página, API ou action o importa e
 * nenhum guard é aplicado nesta fase. O teste
 * `__tests__/route-access-inventory.test.ts` falha se surgir arquivo novo de
 * rota/página/action sem classificação, ou se uma entrada ficar obsoleta.
 *
 * Chave: caminho relativo a `src/` (ex.: `app/api/bi/dashboard/route.ts`).
 */

export type RouteKind = 'PAGE' | 'API' | 'SERVER_ACTION';

/**
 * CANONICAL        → pertence a um módulo canônico do catálogo (moduleId obrigatório).
 * MINIMAL_SAFE     → Início, sempre disponível em modo mínimo seguro.
 * PUBLIC_AUTH      → fluxo de autenticação (login/OAuth/NextAuth).
 * ACCOUNT_SELF     → dados da própria conta do usuário.
 * SHARED_UTILITY   → utilitário transversal autenticado, sem módulo próprio.
 * MASTER_SAAS      → espaço MASTER SAAS (fora do catálogo do cliente).
 * MACHINE_TOKEN    → integração máquina-a-máquina com segredo Bearer.
 * DEV_ONLY         → disponível apenas em desenvolvimento.
 * REDIRECT_ONLY    → apenas redireciona.
 * PENDING_CATALOG  → sem nó no catálogo atual; `suggestedModuleId` obrigatório (decisão na 6.1).
 */
export type RouteAccessScope =
  | 'CANONICAL'
  | 'MINIMAL_SAFE'
  | 'PUBLIC_AUTH'
  | 'ACCOUNT_SELF'
  | 'SHARED_UTILITY'
  | 'MASTER_SAAS'
  | 'MACHINE_TOKEN'
  | 'DEV_ONLY'
  | 'REDIRECT_ONLY'
  | 'PENDING_CATALOG';

export type RouteRisk = 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';

export interface RouteAccessEntry {
  kind: RouteKind;
  scope: RouteAccessScope;
  risk: RouteRisk;
  moduleId?: string;
  suggestedModuleId?: string;
  /** API cujo prefixo no catálogo não resolve para o módulo correto (corrigir na 6.1). */
  catalogGap?: boolean;
  /**
   * Arquivo existente apenas na cópia local (diretório listado no .gitignore,
   * não versionado). Pode não existir em um clone limpo.
   */
  localOnly?: boolean;
  note?: string;
}

type E = RouteAccessEntry;
const page = (scope: RouteAccessScope, risk: RouteRisk, extra: Partial<E> = {}): E => ({ kind: 'PAGE', scope, risk, ...extra });
const api = (scope: RouteAccessScope, risk: RouteRisk, extra: Partial<E> = {}): E => ({ kind: 'API', scope, risk, ...extra });
const action = (scope: RouteAccessScope, risk: RouteRisk, extra: Partial<E> = {}): E => ({ kind: 'SERVER_ACTION', scope, risk, ...extra });

export const ROUTE_ACCESS_INVENTORY: Readonly<Record<string, RouteAccessEntry>> = Object.freeze({
  // ─── PÁGINAS ──────────────────────────────────────────────────────────────
  'app/(dashboard)/administracao/its/page.tsx': page('CANONICAL', 'HIGH', { moduleId: 'its.gestao' }),
  'app/(dashboard)/agenda/calendario/page.tsx': page('CANONICAL', 'MEDIUM', { moduleId: 'agenda.inteligente' }),
  'app/(dashboard)/agenda/compartilhados/page.tsx': page('CANONICAL', 'MEDIUM', { moduleId: 'agenda.inteligente' }),
  'app/(dashboard)/agenda/configuracoes/page.tsx': page('CANONICAL', 'MEDIUM', { moduleId: 'agenda.inteligente' }),
  'app/(dashboard)/agenda/historico/page.tsx': page('CANONICAL', 'MEDIUM', { moduleId: 'agenda.inteligente' }),
  'app/(dashboard)/agenda/page.tsx': page('CANONICAL', 'MEDIUM', { moduleId: 'agenda.inteligente' }),
  'app/(dashboard)/agenda/proximos/page.tsx': page('CANONICAL', 'MEDIUM', { moduleId: 'agenda.inteligente' }),
  'app/(dashboard)/administracao/mensagens/page.tsx': page('CANONICAL', 'HIGH', { moduleId: 'rotina.mensagens', note: 'Gestão de Mensagens (submenu administrativo); nó filho a definir na 6.1.' }),
  'app/(dashboard)/administracao/rh/page.tsx': page('CANONICAL', 'HIGH', { moduleId: 'pessoas.gestao', note: 'Redirecionamento legado para /sistema/pessoas.' }),
  'app/(dashboard)/aprenda-mais/[slug]/page.tsx': page('CANONICAL', 'MEDIUM', { moduleId: 'aprenda_mais.hub', note: 'Página de tema do Aprenda Mais com módulos, tira-dúvidas, ferramenta e ciência por versão.' }),
  'app/(dashboard)/aprenda-mais/gestao/page.tsx': page('CANONICAL', 'HIGH', { moduleId: 'aprenda_mais.gestao', note: 'Curadoria, fluxo de revisão por duas pessoas, painel de ciência e retenção LGPD (MASTER).' }),
  'app/(dashboard)/aprenda-mais/page.tsx': page('CANONICAL', 'MEDIUM', { moduleId: 'aprenda_mais.hub', note: 'Hub permanente de temas que afetam os departamentos do 7º RI.' }),
  'app/(dashboard)/aprenda-mais/radar/page.tsx': page('CANONICAL', 'MEDIUM', { moduleId: 'aprenda_mais.radar', note: 'Radar Normativo global (leitura geral; cadastro e validação exclusivos MASTER).' }),
  'app/(dashboard)/avaliacoes/page.tsx': page('CANONICAL', 'MEDIUM', { moduleId: 'google.avaliacoes' }),
  'app/(dashboard)/bi/importacoes/page.tsx': page('CANONICAL', 'HIGH', { moduleId: 'sistema.contingencia' }),
  'app/(dashboard)/bi/importar/page.tsx': page('CANONICAL', 'HIGH', { moduleId: 'sistema.contingencia' }),
  'app/(dashboard)/bi/metas/page.tsx': page('CANONICAL', 'MEDIUM', { moduleId: 'prazos.metas' }),
  'app/(dashboard)/bi/page.tsx': page('CANONICAL', 'MEDIUM', { moduleId: 'prazos.bi' }),
  'app/(dashboard)/bi/produtividade/page.tsx': page('CANONICAL', 'MEDIUM', { moduleId: 'prazos.recepcao' }),
  'app/(dashboard)/bi/retornos/page.tsx': page('CANONICAL', 'MEDIUM', { moduleId: 'prazos.retornos' }),
  'app/(dashboard)/bi/qualidade/page.tsx': page('CANONICAL', 'MEDIUM', { moduleId: 'prazos.qualidade' }),
  'app/(dashboard)/bi/tarefas/page.tsx': page('CANONICAL', 'MEDIUM', { moduleId: 'prazos.tarefas' }),
  'app/(dashboard)/cartorio-virtual/anotacoes/page.tsx': page('CANONICAL', 'MEDIUM', { moduleId: 'cartorio_virtual.gestao' }),
  'app/(dashboard)/cartorio-virtual/certidoes/[pedidoId]/page.tsx': page('CANONICAL', 'HIGH', { moduleId: 'cartorio_virtual.gestao' }),
  'app/(dashboard)/cartorio-virtual/certidoes/page.tsx': page('CANONICAL', 'HIGH', { moduleId: 'cartorio_virtual.gestao' }),
  'app/(dashboard)/cartorio-virtual/historico/page.tsx': page('CANONICAL', 'MEDIUM', { moduleId: 'cartorio_virtual.gestao' }),
  'app/(dashboard)/cartorio-virtual/impressao/page.tsx': page('CANONICAL', 'HIGH', { moduleId: 'cartorio_virtual.gestao' }),
  'app/(dashboard)/cartorio-virtual/page.tsx': page('CANONICAL', 'MEDIUM', { moduleId: 'cartorio_virtual.gestao' }),
  'app/(dashboard)/cartorio-virtual/relatorios/page.tsx': page('CANONICAL', 'MEDIUM', { moduleId: 'cartorio_virtual.gestao' }),
  'app/(dashboard)/cartorio-virtual/revisoes/page.tsx': page('CANONICAL', 'HIGH', { moduleId: 'cartorio_virtual.gestao' }),
  'app/(dashboard)/configuracoes/cartorio-virtual/page.tsx': page('CANONICAL', 'HIGH', { moduleId: 'sistema.configuracoes' }),
  'app/(dashboard)/configuracoes/cartorios/page.tsx': page('CANONICAL', 'HIGH', { moduleId: 'sistema.configuracoes' }),
  'app/(dashboard)/configuracoes/colaboradores/page.tsx': page('CANONICAL', 'HIGH', { moduleId: 'sistema.configuracoes', note: 'Dados pessoais de colaboradores.' }),
  'app/(dashboard)/configuracoes/departamentos/page.tsx': page('CANONICAL', 'HIGH', { moduleId: 'sistema.configuracoes' }),
  'app/(dashboard)/configuracoes/page.tsx': page('CANONICAL', 'HIGH', { moduleId: 'sistema.configuracoes' }),
  'app/(dashboard)/configuracoes/parametros/page.tsx': page('CANONICAL', 'HIGH', { moduleId: 'sistema.configuracoes' }),
  'app/(dashboard)/configuracoes/permissoes-menu/page.tsx': page('CANONICAL', 'CRITICAL', { moduleId: 'sistema.configuracoes', note: 'Gestão de permissões de navegação por perfil/usuário.' }),
  'app/(dashboard)/configuracoes/sessoes/page.tsx': page('CANONICAL', 'HIGH', { moduleId: 'sistema.configuracoes', note: 'Configuração de sessões documentais e caminhos de acervo.' }),
  'app/(dashboard)/configuracoes/usuarios/page.tsx': page('CANONICAL', 'CRITICAL', { moduleId: 'sistema.configuracoes', note: 'Gestão de usuários e papéis do tenant.' }),
  'app/(dashboard)/controle-impressoes/page.tsx': page('CANONICAL', 'MEDIUM', { moduleId: 'prazos.impressoes' }),
  'app/(dashboard)/dashboard/page.tsx': page('MINIMAL_SAFE', 'LOW', { moduleId: 'core.dashboard' }),
  'app/(dashboard)/espera/page.tsx': page('CANONICAL', 'MEDIUM', { moduleId: 'prazos.espera' }),
  'app/(dashboard)/estatisticas/page.tsx': page('CANONICAL', 'LOW', { moduleId: 'google.estatisticas' }),
  'app/(dashboard)/gestao-documental/arquivo/page.tsx': page('CANONICAL', 'HIGH', { moduleId: 'documental.gestao' }),
  'app/(dashboard)/gestao-documental/conferencia/page.tsx': page('CANONICAL', 'HIGH', { moduleId: 'documental.gestao' }),
  'app/(dashboard)/gestao-documental/historico/page.tsx': page('CANONICAL', 'MEDIUM', { moduleId: 'documental.gestao' }),
  'app/(dashboard)/gestao-documental/page.tsx': page('CANONICAL', 'HIGH', { moduleId: 'documental.gestao' }),
  'app/(dashboard)/gestao-documental/pesquisa/page.tsx': page('CANONICAL', 'HIGH', { moduleId: 'documental.gestao' }),
  'app/(dashboard)/gestao-documental/visualizador/page.tsx': page('CANONICAL', 'HIGH', { moduleId: 'documental.gestao' }),
  'app/(dashboard)/gestao/rh/instrucoes-trabalho-monitoramento/page.tsx': page('REDIRECT_ONLY', 'LOW', { suggestedModuleId: 'its.gestao' }),
  'app/(dashboard)/instrucoes-trabalho/page.tsx': page('CANONICAL', 'MEDIUM', { moduleId: 'its.minha_it' }),
  'app/(dashboard)/instrucoes-trabalho/[id]/page.tsx': page('CANONICAL', 'MEDIUM', { moduleId: 'its.minha_it' }),
  'app/(dashboard)/jornada/page.tsx': page('CANONICAL', 'HIGH', { moduleId: 'prazos.rastreio', localOnly: true, note: 'Código experimental não versionado (.gitignore). Consome /api/jornada/[protocolo].' }),
  'app/(dashboard)/master/memorial-infraestrutura/page.tsx': page('MASTER_SAAS', 'CRITICAL', { note: 'Memorial técnico e executivo dos servidores do 7º RI exclusivo ao MASTER.' }),
  'app/(dashboard)/master/mensagens/page.tsx': page('MASTER_SAAS', 'CRITICAL', { note: 'Espaço MASTER SAAS.' }),
  'app/(dashboard)/master/tenants/page.tsx': page('MASTER_SAAS', 'CRITICAL', { note: 'Espaço MASTER SAAS.' }),
  'app/(dashboard)/matricula/[n]/page.tsx': page('CANONICAL', 'HIGH', { moduleId: 'documental.gestao', note: 'Ficha Unificada da Matrícula (Projeto FIORIX Conecta — Fase 3).' }),
  'app/(dashboard)/mensagens/page.tsx': page('CANONICAL', 'MEDIUM', { moduleId: 'rotina.mensagens' }),
  'app/(dashboard)/minha-conta/page.tsx': page('ACCOUNT_SELF', 'MEDIUM', { note: 'Inclui configuração de TOTP do próprio usuário.' }),
  'app/(dashboard)/minha-it/page.tsx': page('CANONICAL', 'MEDIUM', { moduleId: 'its.minha_it' }),
  'app/(dashboard)/pendencias/page.tsx': page('ACCOUNT_SELF', 'MEDIUM', { note: 'Central de Pendências pessoal do usuário autenticado (Fase 3).' }),
  'app/(dashboard)/pessoas/comunicados/page.tsx': page('CANONICAL', 'MEDIUM', { moduleId: 'rotina.comunicados' }),
  'app/(dashboard)/pessoas/ferias/page.tsx': page('CANONICAL', 'MEDIUM', { moduleId: 'pessoas.ferias' }),
  'app/(dashboard)/pessoas/holerites/page.tsx': page('CANONICAL', 'HIGH', { moduleId: 'pessoas.holerites' }),
  'app/(dashboard)/pessoas/page.tsx': page('CANONICAL', 'MEDIUM', { moduleId: 'pessoas.ferias', note: 'Hub "Meu Espaço" vinculado a pessoas.ferias.' }),
  'app/(dashboard)/protocolo/[n]/page.tsx': page('CANONICAL', 'MEDIUM', { moduleId: 'prazos.rastreio', note: 'Ficha Unificada do Protocolo (Projeto FIORIX Conecta — Fase 3).' }),
  'app/(dashboard)/relatorios/page.tsx': page('CANONICAL', 'MEDIUM', { moduleId: 'google.relatorios' }),
  'app/(dashboard)/relatorios/personalizado/page.tsx': page('CANONICAL', 'HIGH', { moduleId: 'google.relatorios', note: 'Construtor de relatórios personalizados.' }),
  'app/(dashboard)/reurb/page.tsx': page('CANONICAL', 'HIGH', { moduleId: 'reurb.central', note: 'Central REURB (Regularização Fundiária Urbana • ONR v1.4).' }),
  'app/(dashboard)/mapa-registral/page.tsx': page('CANONICAL', 'HIGH', { moduleId: 'mapa_registral.central', note: 'Central Mapa Registral (Prov. CNJ 195/2025 • ITN 003 v1.3.0).' }),
  'app/(dashboard)/qualificacao-registral/page.tsx': page('CANONICAL', 'HIGH', { moduleId: 'qualificacao.mesa', note: 'Mesa de Qualificação Registral (leitura SiplanIA + Radar Normativo + Gate Nominal).' }),
  'app/(dashboard)/qualificacao-registral/modelos-nota/page.tsx': page('CANONICAL', 'HIGH', { moduleId: 'qualificacao.modelos_nota', note: 'Biblioteca curada de modelos de Nota Devolutiva com trava de vigência normativa.' }),
  'app/(dashboard)/qualificacao-registral/base-ia/page.tsx': page('CANONICAL', 'HIGH', { moduleId: 'qualificacao.base_ia', note: 'Base Jurídica Vetorial fiorix_ia (pgvector) e Consultor Registral com citação de fonte.' }),
  'app/(dashboard)/qualificacao-registral/painel-oficial/page.tsx': page('CANONICAL', 'HIGH', { moduleId: 'qualificacao.painel_oficial', note: 'Cockpit do Oficial / Substituto: fila prioritária do Gate Nominal, indicadores e Correição CGJ-SP.' }),
  'app/(dashboard)/sistema/briefing-matinal/page.tsx': page('CANONICAL', 'HIGH', { moduleId: 'sistema.operacoes', note: 'Briefing Matinal consolidado da infraestrutura (SRVSQL, SRVFILES e SRVSIPLANIA).' }),
  'app/(dashboard)/sistema/infraestrutura/page.tsx': page('CANONICAL', 'HIGH', { moduleId: 'sistema.operacoes', note: 'Hub unificado Central de Infraestrutura (Fase 4A) com redirecionamento RBAC para Briefing, Operações, SRVSQL e Memorial (MASTER).' }),
  'app/(dashboard)/sistema/operacoes/page.tsx': page('CANONICAL', 'HIGH', { moduleId: 'sistema.operacoes' }),
  'app/(dashboard)/sistema/performance-srvsql/page.tsx': page('CANONICAL', 'HIGH', { moduleId: 'sistema.operacoes', note: 'Monitoramento e diagnóstico de performance do SRVSQL / WEBRI.' }),
  'app/(dashboard)/sistema/pessoas/comunicados/page.tsx': page('CANONICAL', 'HIGH', { moduleId: 'rotina.comunicados_rh' }),
  'app/(dashboard)/sistema/pessoas/ativacao-acesso/page.tsx': page('CANONICAL', 'HIGH', { moduleId: 'pessoas.gestao', note: 'Ativação de Acesso dos Colaboradores, convites seguros e correção/troca de e-mail com dupla alçada (RH/ADMIN/MASTER).' }),
  'app/(dashboard)/sistema/pessoas/ferias/page.tsx': page('CANONICAL', 'MEDIUM', { moduleId: 'pessoas.ferias' }),
  'app/(dashboard)/sistema/pessoas/holerites/page.tsx': page('CANONICAL', 'HIGH', { moduleId: 'pessoas.holerites' }),
  'app/(dashboard)/sistema/pessoas/page.tsx': page('REDIRECT_ONLY', 'LOW', { suggestedModuleId: 'pessoas.gestao', note: 'Redireciona para o primeiro submenu permitido em Recursos Humanos.' }),
  'app/(dashboard)/sistema/pessoas/usuarios/page.tsx': page('REDIRECT_ONLY', 'LOW', { suggestedModuleId: 'sistema.configuracoes' }),
  'app/(dashboard)/trajetoria-titulo/page.tsx': page('CANONICAL', 'MEDIUM', { moduleId: 'prazos.rastreio' }),
  'app/ativar-acesso/page.tsx': page('PUBLIC_AUTH', 'HIGH', { note: 'Página pública de ativação de conta por token SHA-256 de uso único e confirmação de CPF.' }),
  'app/confirmar-email/page.tsx': page('PUBLIC_AUTH', 'HIGH', { note: 'Página pública de confirmação de troca de e-mail por token SHA-256 de uso único e confirmação de CPF.' }),
  'app/login/page.tsx': page('PUBLIC_AUTH', 'LOW'),
  'app/recuperar-senha/page.tsx': page('PUBLIC_AUTH', 'HIGH', { note: 'Página pública de redefinição de senha por token SHA-256 de uso único, validade de 4h e confirmação de CPF.' }),
  'app/page.tsx': page('REDIRECT_ONLY', 'LOW'),
  'app/preview-operacoes/page.tsx': page('CANONICAL', 'LOW', { moduleId: 'sistema.operacoes', note: 'Preview autenticado de UI da Central de Operações.' }),
  'app/preview-qualidade/page.tsx': page('CANONICAL', 'LOW', { moduleId: 'prazos.qualidade', note: 'Preview autenticado de UI de Qualidade.' }),
  'app/preview-recepcao/page.tsx': page('CANONICAL', 'LOW', { moduleId: 'prazos.recepcao', note: 'Preview autenticado de UI de Recepção.' }),
  'app/preview-visao-consolidada/page.tsx': page('CANONICAL', 'MEDIUM', { moduleId: 'core.dashboard', note: 'Página de preview de visão consolidada.' }),
  'app/relatorios/imprimir-colaboradores/page.tsx': page('CANONICAL', 'HIGH', { moduleId: 'pessoas.gestao', note: 'Impressão de colaboradores com dados pessoais.' }),
  'app/relatorios/imprimir-mensal/page.tsx': page('CANONICAL', 'MEDIUM', { moduleId: 'google.relatorios' }),
  'app/valida/[hash]/page.tsx': page('REDIRECT_ONLY', 'LOW', { note: 'Redirecionamento para /verifica/[hash].' }),
  'app/verifica/[hash]/page.tsx': page('PUBLIC_AUTH', 'LOW', { note: 'Validação pública de autenticidade e ciência de comunicados.' }),
  'app/visualizador-documental/page.tsx': page('CANONICAL', 'HIGH', { moduleId: 'documental.gestao', note: 'Janela dedicada autenticada via requireDocumentAccess.' }),

  // ─── APIs ─────────────────────────────────────────────────────────────────
  'app/api/agenda/categories/route.ts': api('CANONICAL', 'MEDIUM', { moduleId: 'agenda.inteligente' }),
  'app/api/agenda/dashboard/route.ts': api('CANONICAL', 'MEDIUM', { moduleId: 'agenda.inteligente' }),
  'app/api/agenda/events/[id]/route.ts': api('CANONICAL', 'HIGH', { moduleId: 'agenda.inteligente' }),
  'app/api/agenda/events/[id]/status/route.ts': api('CANONICAL', 'HIGH', { moduleId: 'agenda.inteligente' }),
  'app/api/agenda/events/route.ts': api('CANONICAL', 'HIGH', { moduleId: 'agenda.inteligente' }),
  'app/api/agenda/notifications/route.ts': api('CANONICAL', 'MEDIUM', { moduleId: 'agenda.inteligente' }),
  'app/api/agenda/preferences/route.ts': api('ACCOUNT_SELF', 'LOW', { note: 'Preferências pessoais da Agenda Inteligente.' }),
  'app/api/agenda/welcome/route.ts': api('SHARED_UTILITY', 'LOW', { note: 'Resumo de boas-vindas no login com validação estrita de sessão e permissão de módulo.' }),
  'app/api/cron/agenda-reminders/route.ts': api('MACHINE_TOKEN', 'HIGH', { note: 'Processamento em lote de lembretes vencidos via CRON_SECRET (ou MASTER em homologação local).' }),
  'app/api/cron/aprenda-mais-sync/route.ts': api('MACHINE_TOKEN', 'HIGH', { note: 'Sincronização sob demanda do Radar Normativo via CRON_SECRET sem agendamento automático em vercel.json.' }),
  'app/api/auth/ativar-acesso/route.ts': api('PUBLIC_AUTH', 'CRITICAL', { note: 'Validação e conclusão pública de ativação de acesso com token SHA-256, rate limit, CPF e bcrypt.' }),
  'app/api/auth/callback/google/route.ts': api('PUBLIC_AUTH', 'HIGH'),
  'app/api/auth/confirmar-email/route.ts': api('PUBLIC_AUTH', 'CRITICAL', { note: 'Validação e confirmação pública de troca de e-mail com token SHA-256, revogação de sessões e preservação de 2FA.' }),
  'app/api/auth/google/route.ts': api('PUBLIC_AUTH', 'HIGH'),
  'app/api/auth/recuperar-senha/route.ts': api('PUBLIC_AUTH', 'CRITICAL', { note: 'Validação e conclusão pública de redefinição de senha por token SHA-256, rate limit, CPF, revogação de sessões e preservação de 2FA.' }),
  'app/api/auth/[...nextauth]/route.ts': api('PUBLIC_AUTH', 'HIGH'),
  'app/api/bi/atrasados/route.ts': api('CANONICAL', 'MEDIUM', { moduleId: 'prazos.bi' }),
  'app/api/bi/dashboard/route.ts': api('CANONICAL', 'MEDIUM', { moduleId: 'prazos.bi' }),
  'app/api/bi/impressoes/import/route.ts': api('CANONICAL', 'HIGH', { moduleId: 'prazos.impressoes', note: 'Importação de impressões vinculada a prazos.impressoes no catálogo canônico.' }),
  'app/api/bi/metas/data/route.ts': api('CANONICAL', 'MEDIUM', { moduleId: 'prazos.metas' }),
  'app/api/bi/metas/import/route.ts': api('CANONICAL', 'HIGH', { moduleId: 'prazos.metas' }),
  'app/api/bi/produtividade/data/route.ts': api('CANONICAL', 'MEDIUM', { moduleId: 'prazos.recepcao' }),
  'app/api/bi/produtividade/import/route.ts': api('CANONICAL', 'HIGH', { moduleId: 'prazos.recepcao' }),
  'app/api/bi/produtividade/sync/route.ts': api('CANONICAL', 'HIGH', { moduleId: 'prazos.recepcao' }),
  'app/api/bi/retornos/data/route.ts': api('CANONICAL', 'MEDIUM', { moduleId: 'prazos.retornos' }),
  'app/api/bi/retornos/import/route.ts': api('CANONICAL', 'HIGH', { moduleId: 'prazos.retornos' }),
  'app/api/bi/qualidade/data/route.ts': api('CANONICAL', 'MEDIUM', { moduleId: 'prazos.qualidade' }),
  'app/api/bi/qualidade/metas/route.ts': api('CANONICAL', 'HIGH', { moduleId: 'prazos.qualidade' }),
  'app/api/bi/qualidade/limites/route.ts': api('CANONICAL', 'HIGH', { moduleId: 'prazos.qualidade' }),
  'app/api/bi/qualidade/revisar-causa/route.ts': api('CANONICAL', 'HIGH', { moduleId: 'prazos.qualidade' }),
  'app/api/bi/tarefas/data/route.ts': api('CANONICAL', 'MEDIUM', { moduleId: 'prazos.tarefas' }),
  'app/api/bi/tarefas/import/route.ts': api('CANONICAL', 'HIGH', { moduleId: 'prazos.tarefas' }),
  'app/api/cartorio-virtual/impressao/[loteId]/pdf/route.ts': api('CANONICAL', 'HIGH', { moduleId: 'cartorio_virtual.gestao' }),
  'app/api/cartorio-virtual/pedidos/[pedidoId]/pdf/route.ts': api('CANONICAL', 'HIGH', { moduleId: 'cartorio_virtual.gestao' }),
  'app/api/comunicados/anexo/[id]/route.ts': api('CANONICAL', 'MEDIUM', { moduleId: 'rotina.comunicados' }),
  'app/api/comunicados/ciencia/route.ts': api('CANONICAL', 'MEDIUM', { moduleId: 'rotina.comunicados' }),
  'app/api/comunicados/publish/route.ts': api('CANONICAL', 'HIGH', { moduleId: 'rotina.comunicados_rh', note: 'Ação de RH vinculada a rotina.comunicados_rh no catálogo canônico.' }),
  'app/api/comunicados/upload/route.ts': api('CANONICAL', 'HIGH', { moduleId: 'rotina.comunicados_rh', note: 'Ação de RH vinculada a rotina.comunicados_rh no catálogo canônico.' }),
  'app/api/comunicados/verifica/[hash]/route.ts': api('CANONICAL', 'MEDIUM', { moduleId: 'rotina.comunicados', note: 'Confirmar na 6.1 se a verificação por hash é pública por desenho.' }),
  'app/api/controle-impressoes/route.ts': api('CANONICAL', 'MEDIUM', { moduleId: 'prazos.impressoes' }),
  'app/api/documental/ken/route.ts': api('CANONICAL', 'CRITICAL', { moduleId: 'documental.gestao', note: 'Leitura autenticada de matrículas/documentos com validação anti-traversal.' }),
  'app/api/documental/validacao-autenticidade/route.ts': api('CANONICAL', 'HIGH', { moduleId: 'documental.gestao' }),
  'app/api/export/route.ts': api('CANONICAL', 'HIGH', { moduleId: 'google.relatorios', note: 'Exportação de avaliações do tenant.' }),
  'app/api/ferias/validar/route.ts': api('CANONICAL', 'HIGH', { moduleId: 'pessoas.ferias' }),
  'app/api/fiorix-chat/route.ts': api('SHARED_UTILITY', 'MEDIUM'),
  'app/api/fiorix-generate-it/route.ts': api('CANONICAL', 'MEDIUM', { moduleId: 'its.gestao' }),
  'app/api/gestao-documental/assinaturas-conferencia/route.ts': api('CANONICAL', 'HIGH', { moduleId: 'documental.gestao' }),
  'app/api/gestao-documental/confrontacoes/route.ts': api('CANONICAL', 'HIGH', { moduleId: 'documental.gestao' }),
  'app/api/gestao-documental/manifestacoes/route.ts': api('CANONICAL', 'HIGH', { moduleId: 'documental.gestao' }),
  'app/api/gestao-documental/route.ts': api('CANONICAL', 'HIGH', { moduleId: 'documental.gestao' }),
  'app/api/google/auth/route.ts': api('CANONICAL', 'HIGH', { moduleId: 'google.avaliacoes', note: 'OAuth da integração Google Business.' }),
  'app/api/google/callback/route.ts': api('CANONICAL', 'HIGH', { moduleId: 'google.avaliacoes', note: 'OAuth da integração Google Business.' }),
  'app/api/holerites/route.ts': api('CANONICAL', 'HIGH', { moduleId: 'pessoas.holerites' }),
  'app/api/holerites/[id]/ciencia/route.ts': api('CANONICAL', 'HIGH', { moduleId: 'pessoas.holerites' }),
  'app/api/holerites/[id]/download/route.ts': api('CANONICAL', 'HIGH', { moduleId: 'pessoas.holerites' }),
  'app/api/ip/route.ts': api('SHARED_UTILITY', 'LOW'),
  'app/api/its/signed-url/route.ts': api('CANONICAL', 'MEDIUM', { moduleId: 'its.gestao' }),
  'app/api/its/universal-parser/route.ts': api('CANONICAL', 'MEDIUM', { moduleId: 'its.gestao' }),
  'app/api/its/upload/route.ts': api('CANONICAL', 'HIGH', { moduleId: 'its.gestao' }),
  'app/api/its/upload-pdf/route.ts': api('CANONICAL', 'HIGH', { moduleId: 'its.gestao' }),
  'app/api/jornada/[protocolo]/route.ts': api('CANONICAL', 'HIGH', {
    moduleId: 'prazos.rastreio',
    localOnly: true,
    note: 'Fase 6.0.A: exige sessão, tenant e permissão view em prazos.rastreio; consultas filtradas por tenant; 404 uniforme. Código experimental não versionado (.gitignore).',
  }),
  'app/api/lgpd/relatorio/route.ts': api('CANONICAL', 'HIGH', { moduleId: 'sistema.configuracoes', note: 'Logs de acesso (LGPD).' }),
  'app/api/lgpd/solicitacoes/route.ts': api('CANONICAL', 'HIGH', { moduleId: 'sistema.configuracoes', note: 'Solicitações de titulares (LGPD).' }),
  'app/api/master/memorial-infraestrutura/route.ts': api('MASTER_SAAS', 'CRITICAL', { note: 'CRUD exclusivo MASTER do Memorial de Infraestrutura 7º RI.' }),
  'app/api/master/usuarios-online/route.ts': api('MASTER_SAAS', 'CRITICAL', { note: 'Lista em tempo real de usuários online e tempo conectado, exclusiva ao perfil MASTER.' }),
  'app/api/presenca/heartbeat/route.ts': api('SHARED_UTILITY', 'LOW', { note: 'Heartbeat autenticado de presença do próprio usuário (sem PII, escopado por sessão).' }),
  'app/api/mensagens/anexo/[id]/route.ts': api('CANONICAL', 'MEDIUM', { moduleId: 'rotina.mensagens' }),
  'app/api/mensagens/upload/route.ts': api('CANONICAL', 'MEDIUM', { moduleId: 'rotina.mensagens' }),
  'app/api/navigation/stats/route.ts': api('SHARED_UTILITY', 'LOW'),
  'app/api/fichas/matricula/[n]/route.ts': api('CANONICAL', 'HIGH', { moduleId: 'documental.gestao', note: 'API da Ficha Unificada da Matrícula (Fase 3).' }),
  'app/api/fichas/protocolo/[n]/route.ts': api('CANONICAL', 'MEDIUM', { moduleId: 'prazos.rastreio', note: 'API da Ficha Unificada do Protocolo (Fase 3).' }),
  'app/api/pendencias/route.ts': api('SHARED_UTILITY', 'MEDIUM', { note: 'Central de Pendências e Sino Global do usuário autenticado (Fase 3).' }),
  'app/api/search/global/route.ts': api('SHARED_UTILITY', 'MEDIUM', { note: 'Busca global Ctrl+K filtrada estritamente por tenantId e permissões do usuário autenticado.' }),
  'app/api/telemetry/adoption/route.ts': api('SHARED_UTILITY', 'LOW', { note: 'Telemetria anônima agregada de adoção do FIORIX Conecta (POST autenticado sem PII; GET restrito a MASTER/ADMIN).' }),
  'app/api/push/subscribe/route.ts': api('ACCOUNT_SELF', 'LOW'),
  'app/api/push/test/route.ts': api('ACCOUNT_SELF', 'LOW'),
  'app/api/push/vapid-public-key/route.ts': api('SHARED_UTILITY', 'LOW'),
  'app/api/relatorios/personalizado/route.ts': api('CANONICAL', 'HIGH', { moduleId: 'google.relatorios', note: 'Relatórios personalizados com filtro RBAC de colunas PII/financeiras.' }),
  'app/api/rh/ativacao-acesso/route.ts': api('CANONICAL', 'CRITICAL', { moduleId: 'pessoas.gestao', note: 'Gestão de convites, correção de e-mail pendente e fluxo de dupla alçada para troca de e-mail em contas ativadas.' }),
  'app/api/rh/upload-holerites/route.ts': api('CANONICAL', 'HIGH', { moduleId: 'pessoas.gestao' }),
  'app/api/seed-reviews/route.ts': api('DEV_ONLY', 'MEDIUM', { note: 'Bloqueada fora de desenvolvimento; exige MASTER.' }),
  'app/api/sync-reviews/route.ts': api('CANONICAL', 'MEDIUM', { moduleId: 'google.avaliacoes', note: 'Sincronização de avaliações vinculada a google.avaliacoes no catálogo canônico.' }),
  'app/api/trajetoria/[protocolo]/route.ts': api('CANONICAL', 'MEDIUM', { moduleId: 'prazos.rastreio' }),
  'app/api/v1/connector/documentos/route.ts': api('MACHINE_TOKEN', 'CRITICAL', { note: 'Canal M2M autenticado via Bearer secret do conector.' }),
  'app/api/v1/connector/lv2-ocr-backup/route.ts': api('MACHINE_TOKEN', 'HIGH', { note: 'Canal M2M autenticado para backup noturno read-only de OCR LV2 no Supabase Storage privado (Opção 1).' }),
  'app/api/v1/connector/pre-qualificacao-background/route.ts': api('MACHINE_TOKEN', 'HIGH', { note: 'Canal M2M autenticado via Bearer secret do conector para ciclo periódico de pré-qualificação registral em segundo plano.' }),
  'app/api/v1/connector/enroll/route.ts': api('MACHINE_TOKEN', 'CRITICAL', { note: 'Enrollment único via token SHA-256 com rate-limit por IP.' }),
  'app/api/v1/connector/install.ps1/route.ts': api('PUBLIC_AUTH', 'HIGH', { note: 'Script bootstrap de instalação do conector; exige token de enrollment no passo seguinte.' }),
  'app/api/v1/connector/release/route.ts': api('MACHINE_TOKEN', 'HIGH', { note: 'Download autenticado de artefato de atualização do conector.' }),
  'app/api/v1/connector/status/route.ts': api('MACHINE_TOKEN', 'HIGH', { note: 'Catálogo referencia /api/connector/status (inexistente).' }),
  'app/api/v1/connector/sync/route.ts': api('MACHINE_TOKEN', 'HIGH'),
  'app/api/v1/espera/senhas/route.ts': api('CANONICAL', 'MEDIUM', { moduleId: 'prazos.espera' }),
  'app/api/v1/integrations/route.ts': api('CANONICAL', 'HIGH', { moduleId: 'sistema.operacoes', note: 'Configurações e auditoria de integrações.' }),
  'app/api/v1/operacoes/alerts/route.ts': api('CANONICAL', 'HIGH', { moduleId: 'sistema.operacoes' }),
  'app/api/v1/operacoes/alerts/test/route.ts': api('CANONICAL', 'HIGH', { moduleId: 'sistema.operacoes' }),
  'app/api/v1/operacoes/batches/route.ts': api('CANONICAL', 'MEDIUM', { moduleId: 'sistema.operacoes' }),
  'app/api/v1/operacoes/briefing-matinal/route.ts': api('CANONICAL', 'HIGH', { moduleId: 'sistema.operacoes', note: 'Consulta administrativa e ingestão M2M autenticada do Briefing Matinal.' }),
  'app/api/v1/operacoes/connectors/route.ts': api('CANONICAL', 'CRITICAL', { moduleId: 'sistema.operacoes', note: 'Governança HA/nós do conector restrita a MASTER/ADMIN + same-origin.' }),
  'app/api/v1/operacoes/health/route.ts': api('CANONICAL', 'MEDIUM', { moduleId: 'sistema.operacoes' }),
  'app/api/v1/operacoes/integracoes/test/route.ts': api('CANONICAL', 'HIGH', { moduleId: 'sistema.operacoes' }),
  'app/api/v1/operacoes/telemetry-history/route.ts': api('CANONICAL', 'MEDIUM', { moduleId: 'sistema.operacoes' }),
  'app/api/v1/operacoes/srvsql-performance/route.ts': api('CANONICAL', 'HIGH', { moduleId: 'sistema.operacoes' }),
  'app/api/v1/operacoes/dr-drill/route.ts': api('CANONICAL', 'HIGH', { moduleId: 'sistema.operacoes', note: 'DR Drill não-disruptivo Fase F (valida Fila WebRI, Dossiê Contingência, unpdf no SRVFILES e leitura Backup OCR LV2 sem desligar SiplanIA Auto).' }),

  // ─── SERVER ACTIONS ───────────────────────────────────────────────────────
  'app/(dashboard)/bi/importacoes/actions.ts': action('CANONICAL', 'HIGH', { moduleId: 'sistema.contingencia' }),
  'app/actions/admin.ts': action('CANONICAL', 'CRITICAL', { moduleId: 'sistema.configuracoes', note: 'Ações administrativas do tenant (usuários/papéis).' }),
  'app/api/reurb/exportacoes/[id]/confirmar-importacao/route.ts': api('CANONICAL', 'HIGH', { moduleId: 'reurb.central', note: 'Confirmação manual de protocolo/importação no ONR.' }),
  'app/api/reurb/exportacoes/[id]/download/route.ts': api('CANONICAL', 'HIGH', { moduleId: 'reurb.central', note: 'Download seguro do JSON ONR ou relatório de pendências.' }),
  'app/api/reurb/exportacoes/lote/route.ts': api('CANONICAL', 'HIGH', { moduleId: 'reurb.central', note: 'Geração em lote de JSON ONR v1.4 com revalidação fail-closed no Connector.' }),
  'app/api/reurb/exportacoes/previa/route.ts': api('CANONICAL', 'MEDIUM', { moduleId: 'reurb.central', note: 'Prévia de aptos e barrados antes da exportação em lote.' }),
  'app/api/reurb/exportacoes/route.ts': api('CANONICAL', 'MEDIUM', { moduleId: 'reurb.central', note: 'Histórico de exportações ONR da Central REURB.' }),
  'app/api/reurb/exportacoes/unitaria/route.ts': api('CANONICAL', 'HIGH', { moduleId: 'reurb.central', note: 'Geração unitária de JSON ONR v1.4 com revalidação fail-closed.' }),
  'app/api/reurb/painel/route.ts': api('CANONICAL', 'MEDIUM', { moduleId: 'reurb.central', note: 'Indicadores mensais e anuais da Central REURB.' }),
  'app/api/reurb/processos/[id]/route.ts': api('CANONICAL', 'MEDIUM', { moduleId: 'reurb.central', note: 'Detalhe completo de regularização, derivadas, fontes e pendências REURB.' }),
  'app/api/reurb/processos/route.ts': api('CANONICAL', 'MEDIUM', { moduleId: 'reurb.central', note: 'Consulta filtrada e paginada de regularizações REURB.' }),
  'app/api/reurb/relatorios/excel/route.ts': api('CANONICAL', 'MEDIUM', { moduleId: 'reurb.central', note: 'Exportação Excel (.xlsx) sanitizada de relatórios REURB.' }),
  'app/api/reurb/relatorios/route.ts': api('CANONICAL', 'MEDIUM', { moduleId: 'reurb.central', note: 'Relatórios gerenciais e evolução mensal da Central REURB.' }),

  'app/api/mapa-registral/auditar/route.ts': api('CANONICAL', 'HIGH', { moduleId: 'mapa_registral.central', note: 'Dispara auditoria read-only no Connector (SiplanIA + WEBRI) para competência ITN 003.' }),
  'app/api/mapa-registral/competencias/retificacao/route.ts': api('CANONICAL', 'HIGH', { moduleId: 'mapa_registral.central', note: 'Reabre ou encerra competência já enviada ao ONR para retificação excepcional (exclusivo MASTER).' }),
  'app/api/mapa-registral/cadastro-imovel/route.ts': api('CANONICAL', 'HIGH', { moduleId: 'mapa_registral.central', note: 'Memória permanente por matrícula (CAR federal, CIB, SNCR, CNM).' }),
  'app/api/mapa-registral/exportacoes/[id]/confirmar-envio/route.ts': api('CANONICAL', 'HIGH', { moduleId: 'mapa_registral.central', note: 'Confirma envio e anexa comprovante oficial do Portal Mapa ONR.' }),
  'app/api/mapa-registral/exportacoes/[id]/download/route.ts': api('CANONICAL', 'HIGH', { moduleId: 'mapa_registral.central', note: 'Download seguro do JSON ITN 003 v1.3.0 ou declaração de ausência.' }),
  'app/api/mapa-registral/exportacoes/[id]/route.ts': api('CANONICAL', 'HIGH', { moduleId: 'mapa_registral.central', note: 'Visualização de comprovante anexado e exclusão MASTER restrita a lotes não enviados.' }),
  'app/api/mapa-registral/exportacoes/ausencia/route.ts': api('CANONICAL', 'HIGH', { moduleId: 'mapa_registral.central', note: 'Registra Declaração de Ausência de Atos para competência encerrada 100% descartada.' }),
  'app/api/mapa-registral/exportacoes/gerar/route.ts': api('CANONICAL', 'HIGH', { moduleId: 'mapa_registral.central', note: 'Gera lote JSON ITN 003 v1.3.0 validado pelo motor oficial ONR.' }),
  'app/api/mapa-registral/exportacoes/previa/route.ts': api('CANONICAL', 'MEDIUM', { moduleId: 'mapa_registral.central', note: 'Prévia separada (Rural vs Urbano Federal) validada pelo motor ONR.' }),
  'app/api/mapa-registral/exportacoes/route.ts': api('CANONICAL', 'MEDIUM', { moduleId: 'mapa_registral.central', note: 'Histórico de exportações e comprovantes da Central Mapa Registral.' }),
  'app/api/mapa-registral/itens/[id]/route.ts': api('CANONICAL', 'HIGH', { moduleId: 'mapa_registral.central', note: 'Detalhe, edição, validação ONR e descarte justificado de ato ITN 003.' }),
  'app/api/mapa-registral/painel/route.ts': api('CANONICAL', 'MEDIUM', { moduleId: 'mapa_registral.central', note: 'Painel mensal, faixa anual de adimplência e KPIs do Mapa Registral.' }),
  'app/api/mapa-registral/relatorios/excel/route.ts': api('CANONICAL', 'MEDIUM', { moduleId: 'mapa_registral.central', note: 'Exportação Excel (.xlsx) sanitizada de relatórios Mapa Registral.' }),
  'app/api/mapa-registral/relatorios/route.ts': api('CANONICAL', 'MEDIUM', { moduleId: 'mapa_registral.central', note: 'Relatórios anuais/mensais consolidados para correição CGJ-SP.' }),
  'app/api/mapa-registral/sicar-base/route.ts': api('CANONICAL', 'MEDIUM', { moduleId: 'mapa_registral.central', note: 'Status consolidado da Base Oficial SICAR (.gpkg).' }),
  'app/api/mapa-registral/sicar-base/importar/route.ts': api('CANONICAL', 'HIGH', { moduleId: 'mapa_registral.central', note: 'Importa e atualiza polígonos do GeoPackage oficial SICAR (.gpkg).' }),
  'app/api/mapa-registral/cruzar-sicar/route.ts': api('CANONICAL', 'HIGH', { moduleId: 'mapa_registral.central', note: 'Executa cruzamento geodésico de CARs pendentes contra Base SICAR.' }),
  'app/api/qualificacao-registral/fila/route.ts': api('CANONICAL', 'HIGH', { moduleId: 'qualificacao.mesa', note: 'Fila read-only do robô SiplanIA + Radar Normativo + resumo de dossiês FIORIX.' }),
  'app/api/qualificacao-registral/dossie/route.ts': api('CANONICAL', 'HIGH', { moduleId: 'qualificacao.mesa', note: 'Dossiê read-only de qualificação no SiplanIA (sem base64).' }),
  'app/api/qualificacao-registral/contraditorio-webri/route.ts': api('CANONICAL', 'HIGH', { moduleId: 'qualificacao.mesa', note: 'Consulta read-only ao vivo de contraditório, prioridade e sequência de atos no SRVSQL\\WEBRI.' }),
  'app/api/qualificacao-registral/documento-ocr/route.ts': api('CANONICAL', 'HIGH', { moduleId: 'qualificacao.mesa', note: 'Leitura paginada do OCR de documentos no SiplanIA.' }),
  'app/api/qualificacao-registral/dossie-fiorix/route.ts': api('CANONICAL', 'HIGH', { moduleId: 'qualificacao.mesa', note: 'Dossiê persistido FIORIX (checklist, exigências, nota devolutiva e status canônico).' }),
  'app/api/qualificacao-registral/anotacoes/route.ts': api('CANONICAL', 'HIGH', { moduleId: 'qualificacao.mesa', note: 'Trilha append-only (WORM) de anotações internas do escrevente qualificador.' }),
  'app/api/qualificacao-registral/gate/route.ts': api('CANONICAL', 'HIGH', { moduleId: 'qualificacao.mesa', note: 'Gate Humano Nominal (Lei 8.935/94 art. 20) com hash SHA-256 e trava de contraditório ao vivo.' }),
  'app/api/qualificacao-registral/exportar-docx/route.ts': api('CANONICAL', 'HIGH', { moduleId: 'qualificacao.mesa', note: 'Exportação .docx (OOXML) exclusivamente do Bloco Externo com auditoria SHA-256.' }),
  'app/api/qualificacao-registral/modelos-nota/route.ts': api('CANONICAL', 'HIGH', { moduleId: 'qualificacao.modelos_nota', note: 'CRUD curado de cláusulas padrão de Nota Devolutiva e contagem de uso.' }),
  'app/api/qualificacao-registral/assistente-ia/route.ts': api('CANONICAL', 'HIGH', { moduleId: 'qualificacao.base_ia', note: 'Busca híbrida pgvector+FTS+RRF, consultor Closed-Book e sincronização do Radar para fiorix_ia.' }),
  'app/api/qualificacao-registral/painel-oficial/route.ts': api('CANONICAL', 'HIGH', { moduleId: 'qualificacao.painel_oficial', note: 'KPIs reais, fila do Gate Nominal, devoluções por fator e auditoria WORM do Painel do Oficial.' }),
  'app/api/qualificacao-registral/painel-oficial/export-csv/route.ts': api('CANONICAL', 'HIGH', { moduleId: 'qualificacao.painel_oficial', note: 'Exportação CSV UTF-8 BOM sanitizada contra Formula Injection para Correição CGJ-SP.' }),
  'app/api/qualificacao-registral/outorgas/route.ts': api('CANONICAL', 'HIGH', { moduleId: 'qualificacao.painel_oficial', note: 'Listagem e atribuição auditada de outorgas registrais nominais (Lei 8.935/94 art. 20) e checklist de prontidão do 7º RI.' }),
  'app/api/qualificacao-registral/pre-analise/route.ts': api('CANONICAL', 'HIGH', { moduleId: 'qualificacao.mesa', note: 'Assistente de pré-qualificação Título × Matrícula com cruzamento determinístico e citações verificadas da base fiorix_ia.' }),
  'app/api/qualificacao-registral/redigir-atos/route.ts': api('CANONICAL', 'HIGH', { moduleId: 'qualificacao.mesa', note: 'Motor Redator Multi-Ato Pré-WebRI (200 prompts mestres 7º RI + Linter + RTF).' }),
  'app/api/qualificacao-registral/exportar-rtf/route.ts': api('CANONICAL', 'HIGH', { moduleId: 'qualificacao.mesa', note: 'Exportação .rtf (Arial 11pt justificado) exclusivamente do Bloco Externo para Editor WebRI.' }),
  'app/api/qualificacao-registral/redigir-nota-devolutiva/route.ts': api('CANONICAL', 'HIGH', { moduleId: 'qualificacao.mesa', note: 'Redator de Nota Devolutiva 7º RI (Fase 3) integrado ao acervo real anonimizado W:\\DEVOLUCAO e busca de precedentes.' }),
  'app/api/qualificacao-registral/assertividade-webri/route.ts': api('CANONICAL', 'HIGH', { moduleId: 'qualificacao.mesa', note: 'Assertividade real FIORIX × Editor WebRI e consulta à Biblioteca Padrão Ouro 2024–2026 anonimizada (Fase B).' }),
  'app/api/qualificacao-registral/aprender-nota-webri/route.ts': api('CANONICAL', 'HIGH', { moduleId: 'qualificacao.mesa', note: 'Aprendizado contínuo anonimizado (LGPD) com Notas Devolutivas oficiais do WebRI e comparação FIORIX × WebRI no Acervo 7º RI.' }),
  'app/api/qualificacao-registral/extrair-pre-robo/route.ts': api('CANONICAL', 'HIGH', { moduleId: 'qualificacao.mesa', note: 'Extração instantânea Pré-Robô Fase C (leitura somente leitura de PDF/DOCX no SRVFILES via unpdf + Backup OCR LV2, zero escrita em .KEN/SiplanIA).' }),
  'app/api/qualificacao-registral/reexame-assistido/route.ts': api('CANONICAL', 'HIGH', { moduleId: 'qualificacao.mesa', note: 'Reexame Assistido Fase E: cruza documentos de reentrada no SRVFILES contra exigências pendentes (100% read-only, sugestões restritas ao Bloco Interno).' }),
  'app/api/qualificacao-registral/agente-noturno/route.ts': api('CANONICAL', 'HIGH', { moduleId: 'qualificacao.mesa', note: 'Status e disparo sob demanda do Agente Noturno de Qualificação Automatizada (restrito a MASTER/ADMIN/Oficial/Substituto + same-origin).' }),
  'app/api/qualificacao-registral/produtividade-escrevente/route.ts': api('CANONICAL', 'HIGH', { moduleId: 'qualificacao.mesa', note: 'Produtividade diária/periódica estritamente pessoal do escrevente autenticado para consulta e exportação em PDF ao gestor.' }),

  'app/api/aprenda-mais/agenda-resumo/route.ts': api('CANONICAL', 'MEDIUM', { moduleId: 'aprenda_mais.hub', note: 'Resumo de normativas publicadas do departamento do usuário para card e resumo da Agenda Inteligente.' }),
  'app/api/aprenda-mais/assistente/route.ts': api('CANONICAL', 'MEDIUM', { moduleId: 'aprenda_mais.hub', note: 'Tira-dúvidas determinístico via FAQ e taxEngine7RI com rate-limit e mascaramento PII.' }),
  'app/api/aprenda-mais/ciencia/route.ts': api('CANONICAL', 'MEDIUM', { moduleId: 'aprenda_mais.hub', note: 'Registro de visualização/ciência por versão e geração de comprovante PDF com QR.' }),
  'app/api/aprenda-mais/export/route.ts': api('CANONICAL', 'MEDIUM', { moduleId: 'aprenda_mais.gestao', note: 'Exportação CSV UTF-8 BOM sanitizada contra CSV Formula Injection.' }),
  'app/api/aprenda-mais/normas/route.ts': api('CANONICAL', 'HIGH', { moduleId: 'aprenda_mais.radar', note: 'Listagem global do Radar Normativo e curadoria/validação exclusiva MASTER.' }),
  'app/api/aprenda-mais/retencao/route.ts': api('CANONICAL', 'HIGH', { moduleId: 'aprenda_mais.radar', note: 'Política de retenção e expurgo LGPD restrita ao perfil MASTER.' }),
  'app/api/aprenda-mais/simulacoes/route.ts': api('CANONICAL', 'MEDIUM', { moduleId: 'aprenda_mais.hub', note: 'Simulador Tributário 7º RI executado no servidor com histórico por usuário e tenant.' }),
  'app/api/aprenda-mais/sync/route.ts': api('CANONICAL', 'HIGH', { moduleId: 'aprenda_mais.radar', note: 'Sincronização manual do Radar Normativo anti-SSRF restrita ao perfil MASTER.' }),
  'app/api/aprenda-mais/temas/route.ts': api('CANONICAL', 'MEDIUM', { moduleId: 'aprenda_mais.hub', note: 'Hub, detalhe e workflow de curadoria com revisão obrigatória por duas pessoas.' }),

  'app/actions/aprenda-mais.ts': action('CANONICAL', 'HIGH', { moduleId: 'aprenda_mais.gestao', note: 'Server Actions de curadoria, aprovação em duas etapas e registro de ciência no Aprenda Mais.' }),
  'app/actions/auth.ts': action('PUBLIC_AUTH', 'HIGH'),
  'app/actions/bi.ts': action('CANONICAL', 'MEDIUM', { moduleId: 'prazos.bi' }),
  'app/actions/cartorio-virtual.ts': action('CANONICAL', 'HIGH', { moduleId: 'cartorio_virtual.gestao' }),
  'app/actions/colaboradores.ts': action('CANONICAL', 'HIGH', { moduleId: 'pessoas.gestao' }),
  'app/actions/comunicados.ts': action('CANONICAL', 'HIGH', { moduleId: 'rotina.comunicados_rh' }),
  'app/actions/departamentos.ts': action('CANONICAL', 'HIGH', { moduleId: 'sistema.configuracoes' }),
  'app/actions/ferias.ts': action('CANONICAL', 'MEDIUM', { moduleId: 'pessoas.ferias' }),
  'app/actions/holerites.ts': action('CANONICAL', 'HIGH', { moduleId: 'pessoas.holerites' }),
  'app/actions/its.ts': action('CANONICAL', 'HIGH', { moduleId: 'its.gestao' }),
  'app/actions/mensagens.ts': action('CANONICAL', 'MEDIUM', { moduleId: 'rotina.mensagens' }),
  'app/actions/minha-it.ts': action('CANONICAL', 'MEDIUM', { moduleId: 'its.minha_it' }),
  'app/actions/nav-permissions.ts': action('CANONICAL', 'CRITICAL', { moduleId: 'sistema.configuracoes', note: 'Permissões de navegação (Fase V1.3): exclusivo MASTER validado no banco, tenant canônico do MASTER, step-up senha+TOTP em toda gravação, regra e auditoria na mesma transação; flag FEATURE_NAV_PERMISSIONS_V1_ENABLED desligada por padrão.' }),
  'app/actions/reviews.ts': action('CANONICAL', 'MEDIUM', { moduleId: 'google.avaliacoes' }),
  'app/actions/rh.ts': action('CANONICAL', 'HIGH', { moduleId: 'pessoas.gestao' }),
  'app/actions/sessoes.ts': action('CANONICAL', 'CRITICAL', { moduleId: 'sistema.configuracoes', note: 'Gestão de sessões e caminhos UNC do acervo documental.' }),
  'app/actions/tenants.ts': action('MASTER_SAAS', 'CRITICAL', { note: 'Gestão de tenants (espaço MASTER SAAS).' }),
});

/** Converte a chave de inventário de uma API para o caminho de URL (remove grupos de rota). */
export function inventoryKeyToUrlPath(key: string): string {
  const withoutApp = key.replace(/^app\//, '');
  const withoutFile = withoutApp.replace(/\/(page\.tsx|route\.ts)$/, '').replace(/^(page\.tsx|route\.ts)$/, '');
  const segments = withoutFile.split('/').filter((s) => s && !/^\(.*\)$/.test(s));
  return '/' + segments.join('/');
}
