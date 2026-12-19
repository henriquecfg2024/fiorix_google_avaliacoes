import { NavCatalogGroup, NavCatalogItem } from './types';

/**
 * Catálogo Canônico com identificadores únicos e estáveis para todos os menus e submenus do FIORIX.
 * Mantém exatamente os mesmos hrefs, labels e hierarquias da Sidebar real.
 */
export const NAV_CATALOG_GROUPS: NavCatalogGroup[] = [
  {
    id: 'inicial',
    label: 'INICIAL',
    items: [
      {
        id: 'inicio',
        label: 'Início',
        href: '/dashboard',
        groupId: 'inicial',
        groupLabel: 'INICIAL',
        description: 'Painel inicial (Visão Consolidada e Saúde da Reputação)',
      },
    ],
  },
  {
    id: 'cartorioVirtual',
    label: 'Cartório Virtual',
    items: [
      { id: 'cv_visao_geral', label: 'Pedidos', href: '/cartorio-virtual', groupId: 'cartorioVirtual', groupLabel: 'Cartório Virtual', description: 'Resumo operacional dinâmico, filtro CONFERIDO/NÃO CONFERIDO e listagem de pedidos' },

      { id: 'cv_impressao', label: 'Verificação do Escrevente', href: '/cartorio-virtual/impressao', groupId: 'cartorioVirtual', groupLabel: 'Cartório Virtual', description: 'Leitura em tela cheia 595x842 pt, grifos, textos, conferência e impressão' },


      { id: 'cv_historico', label: 'Andamentos', href: '/cartorio-virtual/historico', groupId: 'cartorioVirtual', groupLabel: 'Cartório Virtual', description: 'Trilha auditável de andamentos, ações humanas, lotes e anotações' },
      { id: 'cv_relatorios', label: 'Relatório do Seu Jeito', href: '/cartorio-virtual/relatorios', groupId: 'cartorioVirtual', groupLabel: 'Cartório Virtual', description: 'Construtor de relatórios personalizados integrados ao Webri' },
    ],
  },
  {
    id: 'documental',
    label: 'GESTÃO DOCUMENTAL',
    items: [
      {
        id: 'gestao_documental',
        label: 'MANIFESTAÇÕES',
        href: '/gestao-documental',
        groupId: 'documental',
        groupLabel: 'GESTÃO DOCUMENTAL',
        description: 'Pesquisa de arquivos locais pelo Connector',
      },
      {
        id: 'pesquisa_registral_documental',
        label: 'PESQUISA REGISTRAL',
        href: '/gestao-documental/pesquisa',
        groupId: 'documental',
        groupLabel: 'GESTÃO DOCUMENTAL',
        description: 'Pesquisa completa por Indicador Real, Indicador Pessoal, Livros e OCR IA',
      },
      {
        id: 'visualizador_documental',
        label: 'VISUALIZADOR',
        href: '/gestao-documental/visualizador',
        groupId: 'documental',
        groupLabel: 'GESTÃO DOCUMENTAL',
        description: 'Visualizador universal de documentos e matrículas digitalizadas',
      },
      {
        id: 'conferencia_documental',
        label: 'EM CONFERÊNCIA',
        href: '/gestao-documental/conferencia',
        groupId: 'documental',
        groupLabel: 'GESTÃO DOCUMENTAL',
        description: 'Formulários físicos impressos em conferência com o Oficial',
      },
      {
        id: 'arquivo_documental',
        label: 'ARQUIVO',
        href: '/gestao-documental/arquivo',
        groupId: 'documental',
        groupLabel: 'GESTÃO DOCUMENTAL',
        description: 'Procedimentos de manifestação finalizados e arquivados após a Etapa 2',
      },
      {
        id: 'historico_documental',
        label: 'ANDAMENTOS',
        href: '/gestao-documental/historico',
        groupId: 'documental',
        groupLabel: 'GESTÃO DOCUMENTAL',
        description: 'Andamentos e rascunhos de manifestações no FIORIX',
      },
      {
        id: 'validacao_autenticidade_documental',
        label: 'ABA: VALIDAÇÃO DE AUTENTICIDADE',
        href: '/gestao-documental#validacao-autenticidade',
        groupId: 'documental',
        groupLabel: 'GESTÃO DOCUMENTAL',
        description: 'Exibe a aba "Validação de autenticidade" dentro da Revisão dos dados na Gestão Documental (desativada por padrão para todos os usuários)',
      },
      {
        id: 'reurb_central',
        label: 'REURB',
        href: '/reurb',
        groupId: 'documental',
        groupLabel: 'GESTÃO DOCUMENTAL',
        description: 'Central REURB: Painel e Processos, Exportações e Relatórios de regularizações fundiárias',
      },
      {
        id: 'reurb_exportar_json',
        label: 'REURB: EXPORTAR JSON OFÍCIO ELETRÔNICO',
        href: '/reurb#exportar-json',
        groupId: 'documental',
        groupLabel: 'GESTÃO DOCUMENTAL',
        description: 'Permite gerar e baixar JSON (unitário e em lote) para o Ofício Eletrônico (VISITANTE permanece somente leitura)',
        structuralRoles: ['MASTER', 'ADMIN', 'SUBSTITUTO', 'USER', 'COLABORADOR'],
      },
      {
        id: 'reurb_confirmar_importacao',
        label: 'REURB: CONFIRMAR IMPORTAÇÃO OFÍCIO ELETRÔNICO',
        href: '/reurb#confirmar-importacao',
        groupId: 'documental',
        groupLabel: 'GESTÃO DOCUMENTAL',
        description: 'Permite registrar confirmação manual de protocolo/importação no Ofício Eletrônico (VISITANTE permanece somente leitura)',
        structuralRoles: ['MASTER', 'ADMIN', 'SUBSTITUTO', 'USER', 'COLABORADOR'],
      },
      {
        id: 'mapa_registral_central',
        label: 'MAPA REGISTRAL',
        href: '/mapa-registral',
        groupId: 'documental',
        groupLabel: 'GESTÃO DOCUMENTAL',
        description: 'Central Mapa Registral (Prov. CNJ 195/2025 · ITN 003 v1.3.0 ONR): Auditoria SiplanIA, Exportações e Comprovantes',
      },
      {
        id: 'mapa_registral_exportar_json',
        label: 'MAPA REGISTRAL: EXPORTAR JSON ITN 003 / DECLARAÇÃO DE AUSÊNCIA',
        href: '/mapa-registral#exportar-json',
        groupId: 'documental',
        groupLabel: 'GESTÃO DOCUMENTAL',
        description: 'Permite gerar lotes JSON ITN 003 v1.3.0 e registrar Declaração de Ausência de Atos (VISITANTE permanece somente leitura)',
        structuralRoles: ['MASTER', 'ADMIN', 'SUBSTITUTO', 'USER', 'COLABORADOR'],
      },
      {
        id: 'mapa_registral_confirmar_envio',
        label: 'MAPA REGISTRAL: CONFIRMAR ENVIO AO PORTAL ONR',
        href: '/mapa-registral#confirmar-envio',
        groupId: 'documental',
        groupLabel: 'GESTÃO DOCUMENTAL',
        description: 'Permite confirmar envio/protocolo e anexar comprovante de importação no Mapa ONR (VISITANTE permanece somente leitura)',
        structuralRoles: ['MASTER', 'ADMIN', 'SUBSTITUTO', 'USER', 'COLABORADOR'],
      },
    ],
  },
  {
    id: 'gestao',
    label: 'PRESENÇA NO GOOGLE',
    items: [
      {
        id: 'avaliacoes',
        label: 'Avaliações',
        href: '/avaliacoes',
        groupId: 'gestao',
        groupLabel: 'PRESENÇA NO GOOGLE',
        description: 'Gestão e respostas a avaliações do Google',
      },
      {
        id: 'estatisticas',
        label: 'Estatísticas',
        href: '/estatisticas',
        groupId: 'gestao',
        groupLabel: 'PRESENÇA NO GOOGLE',
        description: 'Métricas agregadas e evolução de notas',
      },
      {
        id: 'relatorios',
        label: 'Relatórios',
        href: '/relatorios',
        groupId: 'gestao',
        groupLabel: 'PRESENÇA NO GOOGLE',
        description: 'Exportação e relatórios consolidados',
      },
    ],
  },
  {
    id: 'operacional',
    label: 'GESTÃO DE PRAZOS',
    items: [
      {
        id: 'espera',
        label: 'Espera',
        href: '/espera',
        groupId: 'operacional',
        groupLabel: 'GESTÃO DE PRAZOS',
        description: 'Tempo de espera e atendimento presencial',
      },
      {
        id: 'recepcao',
        label: 'Recepção',
        href: '/bi/produtividade',
        groupId: 'operacional',
        groupLabel: 'GESTÃO DE PRAZOS',
        description: 'Produtividade de entrada digital e presencial',
      },
      {
        id: 'prazos',
        label: 'Prazos',
        href: '/bi',
        groupId: 'operacional',
        groupLabel: 'GESTÃO DE PRAZOS',
        description: 'Visão geral de títulos e prazos legais',
      },
      {
        id: 'tarefas',
        label: 'Tarefas',
        href: '/bi/tarefas',
        groupId: 'operacional',
        groupLabel: 'GESTÃO DE PRAZOS',
        description: 'Previsão de carga operacional por colaborador',
      },
      {
        id: 'metas',
        label: 'Metas',
        href: '/bi/metas',
        groupId: 'operacional',
        groupLabel: 'GESTÃO DE PRAZOS',
        description: 'Metas de produtividade e análise de gargalos',
      },
      {
        id: 'retornos',
        label: 'Retornos',
        href: '/bi/retornos',
        groupId: 'operacional',
        groupLabel: 'GESTÃO DE PRAZOS',
        description: 'Títulos em retorno, responsáveis e observações',
      },
      {
        id: 'qualidade',
        label: 'Qualidade',
        href: '/bi/qualidade',
        groupId: 'operacional',
        groupLabel: 'GESTÃO DE PRAZOS',
        description: 'Controle de qualidade, retornos internos, metas e limites de erro',
      },
      {
        id: 'impressoes',
        label: 'Impressões',
        href: '/controle-impressoes',
        groupId: 'operacional',
        groupLabel: 'GESTÃO DE PRAZOS',
        description: 'Controle de certidões e atos nos livros',
      },
      {
        id: 'rastreio',
        label: 'Rastreio',
        href: '/trajetoria-titulo',
        groupId: 'operacional',
        groupLabel: 'GESTÃO DE PRAZOS',
        description: 'Última localização e situação do protocolo',
      },
    ],
  },
  {
    id: 'governancaIts',
    label: 'INSTRUÇÕES DE TRABALHO',
    items: [
      {
        id: 'gestao_its',
        label: 'Gestão de ITs',
        href: '/administracao/its',
        groupId: 'governancaIts',
        groupLabel: 'INSTRUÇÕES DE TRABALHO',
        description: 'Acompanhe, revise e aprove Instruções de Trabalho',
        structuralRoles: ['MASTER', 'ADMIN', 'SUBSTITUTO', 'VISITANTE'],
      },
    ],
  },
  {
    id: 'comunicacaoInterna',
    label: 'COMUNICAÇÃO INTERNA',
    items: [
      {
        id: 'mensagens',
        label: 'Mensagens',
        href: '/mensagens',
        groupId: 'comunicacaoInterna',
        groupLabel: 'COMUNICAÇÃO INTERNA',
        description: 'Comunicação corporativa em tempo real',
      },
    ],
  },
  {
    id: 'agendaInteligente',
    label: 'AGENDA INTELIGENTE',
    items: [
      {
        id: 'agenda_minha',
        label: 'Minha Agenda',
        href: '/agenda',
        groupId: 'agendaInteligente',
        groupLabel: 'AGENDA INTELIGENTE',
        description: 'Painel principal, indicadores e compromissos da Agenda Inteligente',
      },
      {
        id: 'agenda_calendario',
        label: 'Calendário',
        href: '/agenda/calendario',
        groupId: 'agendaInteligente',
        groupLabel: 'AGENDA INTELIGENTE',
        description: 'Modos diário, semanal, mensal, semestral e anual',
      },
      {
        id: 'agenda_proximos',
        label: 'Próximos Compromissos',
        href: '/agenda/proximos',
        groupId: 'agendaInteligente',
        groupLabel: 'AGENDA INTELIGENTE',
        description: 'Lista de próximos compromissos com contagem regressiva',
      },
      {
        id: 'agenda_compartilhados',
        label: 'Compartilhados',
        href: '/agenda/compartilhados',
        groupId: 'agendaInteligente',
        groupLabel: 'AGENDA INTELIGENTE',
        description: 'Compromissos compartilhados, setoriais e institucionais',
      },
      {
        id: 'agenda_historico',
        label: 'Histórico',
        href: '/agenda/historico',
        groupId: 'agendaInteligente',
        groupLabel: 'AGENDA INTELIGENTE',
        description: 'Histórico de compromissos concluídos e cancelados',
      },
      {
        id: 'agenda_configuracoes',
        label: 'Configurações de Lembretes',
        href: '/agenda/configuracoes',
        groupId: 'agendaInteligente',
        groupLabel: 'AGENDA INTELIGENTE',
        description: 'Preferências pessoais, lembretes e canais de notificação',
      },
    ],
  },
  {
    id: 'aprendaMais',
    label: 'APRENDA MAIS',
    items: [
      {
        id: 'aprenda_mais_hub',
        label: 'Aprenda Mais',
        href: '/aprenda-mais',
        groupId: 'aprendaMais',
        groupLabel: 'APRENDA MAIS',
        description: 'Espaço de estudo contínuo, reciclagem de aprendizado e novidades jurídicas cartorárias do 7º RI (leitura)',
      },
      {
        id: 'aprenda_mais_gestao',
        label: 'Curadoria de Temas',
        href: '/aprenda-mais/gestao',
        groupId: 'aprendaMais',
        groupLabel: 'APRENDA MAIS',
        description: 'Criação e edição de temas, revisão por duas pessoas, publicação e painel de ciência',
        structuralRoles: ['MASTER', 'ADMIN', 'SUBSTITUTO'],
      },
    ],
  },
  {
    id: 'trabalho',
    label: 'RECURSOS HUMANOS',
    items: [
      {
        id: 'gestao_comunicados',
        label: 'Comunicados',
        href: '/sistema/pessoas/comunicados',
        groupId: 'trabalho',
        groupLabel: 'RECURSOS HUMANOS',
        description: 'Mural oficial e controle de ciências',
        structuralRoles: ['MASTER', 'ADMIN', 'RH', 'SUBSTITUTO', 'VISITANTE'],
      },
      {
        id: 'rh_ferias',
        label: 'Férias',
        href: '/sistema/pessoas/ferias',
        groupId: 'trabalho',
        groupLabel: 'RECURSOS HUMANOS',
        description: 'Escala anual e planejamento de férias',
        structuralRoles: ['MASTER', 'ADMIN', 'RH', 'SUBSTITUTO', 'VISITANTE'],
      },
      {
        id: 'rh_holerites',
        label: 'Holerites',
        href: '/sistema/pessoas/holerites',
        groupId: 'trabalho',
        groupLabel: 'RECURSOS HUMANOS',
        description: 'Upload em lote e distribuição de holerites',
        structuralRoles: ['MASTER', 'ADMIN', 'RH', 'SUBSTITUTO', 'VISITANTE'],
      },
    ],
  },
  {
    id: 'pessoas',
    label: 'MEU ESPAÇO',
    items: [
      {
        id: 'minha_central',
        label: 'Minha Central',
        href: '/pessoas',
        groupId: 'pessoas',
        groupLabel: 'MEU ESPAÇO',
        description: 'Resumo pessoal de comunicados, férias e holerites',
      },
      {
        id: 'comunicados',
        label: 'Comunicados',
        href: '/pessoas/comunicados',
        groupId: 'pessoas',
        groupLabel: 'MEU ESPAÇO',
        description: 'Mural interno e minhas ciências',
      },
      {
        id: 'minha_it',
        label: 'Minha IT',
        href: '/minha-it',
        groupId: 'pessoas',
        groupLabel: 'MEU ESPAÇO',
        description: 'Instrução oficial do Responsável Técnico',
      },
      {
        id: 'ferias',
        label: 'Férias',
        href: '/pessoas/ferias',
        groupId: 'pessoas',
        groupLabel: 'MEU ESPAÇO',
        description: 'Meu saldo e solicitações individuais',
      },
      {
        id: 'holerites',
        label: 'Holerites',
        href: '/pessoas/holerites',
        groupId: 'pessoas',
        groupLabel: 'MEU ESPAÇO',
        description: 'Meus contracheques e comprovantes',
      },
    ],
  },
  {
    id: 'sistema',
    label: 'SISTEMA & TECNOLOGIA',
    items: [
      {
        id: 'central_operacoes',
        label: 'Central de Operações',
        href: '/sistema/operacoes',
        groupId: 'sistema',
        groupLabel: 'SISTEMA & TECNOLOGIA',
        description: 'Saúde, conectividade e observabilidade',
        structuralRoles: ['MASTER', 'ADMIN'],
      },
      {
        id: 'briefing_matinal',
        label: 'Briefing Matinal',
        href: '/sistema/briefing-matinal',
        groupId: 'sistema',
        groupLabel: 'SISTEMA & TECNOLOGIA',
        description: 'Diagnóstico matinal consolidado de SRVSQL, SRVFILES e SRVSIPLANIA',
        structuralRoles: ['MASTER', 'ADMIN', 'SUBSTITUTO', 'VISITANTE'],
      },
      {
        id: 'performance_srvsql',
        label: 'Performance do SRVSQL',
        href: '/sistema/performance-srvsql',
        groupId: 'sistema',
        groupLabel: 'SISTEMA & TECNOLOGIA',
        description: 'WEBRI · SQL Server · serviços do Windows',
        structuralRoles: ['MASTER', 'ADMIN', 'SUBSTITUTO', 'VISITANTE'],
      },
      {
        id: 'memorial_infraestrutura_7ri',
        label: 'Memorial dos Servidores',
        href: '/master/memorial-infraestrutura',
        groupId: 'sistema',
        groupLabel: 'SISTEMA & TECNOLOGIA',
        description: 'Documentação viva de SRVSQL, SRVFILES e SRVSIPLANIA (Exclusivo MASTER)',
        isMasterOnly: true,
      },
      {
        id: 'importacao_contingencia',
        label: 'Importação de Contingência',
        href: '/bi/importacoes',
        groupId: 'sistema',
        groupLabel: 'SISTEMA & TECNOLOGIA',
        description: 'Carga manual de contingência',
      },
      {
        id: 'configuracoes',
        label: 'Configurações',
        href: '/configuracoes',
        groupId: 'sistema',
        groupLabel: 'SISTEMA & TECNOLOGIA',
        description: 'Preferências do cartório e integrações',
      },
      {
        id: 'gestao_mensagens',
        label: 'Gestão de Mensagens',
        href: '/administracao/mensagens',
        groupId: 'sistema',
        groupLabel: 'SISTEMA & TECNOLOGIA',
        description: 'Políticas, métricas e governança',
        structuralRoles: ['MASTER', 'ADMIN'],
      },
    ],
  },
  {
    id: 'master',
    label: 'MASTER SAAS',
    isMasterOnly: true,
    items: [
      {
        id: 'cartorios_tenants',
        label: 'Cartórios (Tenants)',
        href: '/master/tenants',
        groupId: 'master',
        groupLabel: 'MASTER SAAS',
        description: 'Gestão multi-tenant da plataforma',
        isMasterOnly: true,
      },
      {
        id: 'mensagens_saas',
        label: 'Mensagens SaaS',
        href: '/master/mensagens',
        groupId: 'master',
        groupLabel: 'MASTER SAAS',
        description: 'Telemetria e volume global de mensageria',
        isMasterOnly: true,
      },
    ],
  },
];

/** Todos os itens planos para busca indexada por id ou href */
export const ALL_NAV_CATALOG_ITEMS: NavCatalogItem[] = NAV_CATALOG_GROUPS.flatMap((g) => g.items);

export const ITEM_BY_ID = new Map<string, NavCatalogItem>(
  ALL_NAV_CATALOG_ITEMS.map((item) => [item.id, item])
);

export const ITEM_BY_HREF = new Map<string, NavCatalogItem>(
  ALL_NAV_CATALOG_ITEMS.map((item) => [item.href, item])
);

/**
 * Papéis editáveis no modo PERFIL (conforme schema real, excluindo MASTER)
 */
export const EDITABLE_ROLES: Array<{ role: string; label: string }> = [
  { role: 'ADMIN', label: 'Administrador (ADMIN)' },
  { role: 'SUBSTITUTO', label: 'Oficial Substituto (SUBSTITUTO)' },
  { role: 'VISITANTE', label: 'Visitante / Teste (VISITANTE)' },
  { role: 'RH', label: 'Recursos Humanos (RH)' },
  { role: 'USER', label: 'Operador Padrão (USER)' },
  { role: 'COLABORADOR', label: 'Colaborador de Cartório (COLABORADOR)' },
  { role: 'FINANCEIRO', label: 'Departamento Financeiro (FINANCEIRO)' },
];

/**
 * Avalia se o item possui guarda estrutural no servidor que impede a concessão para o papel dado.
 */
export function checkStructuralRestriction(
  item: NavCatalogItem,
  role: string
): { isBlocked: boolean; reason?: string } {
  if (item.isMasterOnly) {
    if (role !== 'MASTER') {
      return {
        isBlocked: true,
        reason: 'Recurso exclusivo do MASTER da plataforma.',
      };
    }
  }

  if (item.isProtected) {
    return {
      isBlocked: true,
      reason: 'Recurso essencial do sistema; acesso protegido.',
    };
  }

  if (item.structuralRoles && item.structuralRoles.length > 0) {
    const isAllowed = item.structuralRoles.includes(role) || role === 'MASTER';
    if (!isAllowed) {
      return {
        isBlocked: true,
        reason: `Bloqueado pelo sistema: a rota exige perfil [${item.structuralRoles.join(', ')}] no servidor.`,
      };
    }
  }

  return { isBlocked: false };
}
