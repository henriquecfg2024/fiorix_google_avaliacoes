import type {
  GovernanceBoundaryItem,
  MemorialInfraEntry,
  ServerTopologySummary,
} from './types';

export const SERVERS_TOPOLOGY_7RI: ServerTopologySummary[] = [
  {
    key: 'SRVSQL',
    name: 'SRVSQL',
    ip: '10.0.0.25',
    roleTitle: 'Banco Principal WEBRI & IIS WebRI',
    specs: 'Windows Server · 10 vCPUs · 72,3 GB RAM · C:\\ (300 GB SO), D:\\ (1,6 TB SQL), E:\\ (2 TB BKP_SQL)',
    engines: 'SQL Server 2012 SP4 (11.0.7507.2) + IIS (w3wp.exe)',
    currentHealthSummary: 'Saudável · CPU ~13% · PLE > 7.900 s · 0 bloqueios pelo FIORIX',
    keyMetrics: [
      { label: 'CPU Total / SQL', value: '~13% (pico anterior: 72%)' },
      { label: 'PLE (Cache RAM)', value: '> 13.000 s' },
      { label: 'Max Server Memory', value: '44.032 MB (43 GB · ~8,7 GB livres no SO)' },
      { label: 'Acesso FIORIX', value: '[fiorix_connector] Read-Only' },
    ],
  },
  {
    key: 'SRVFILES',
    name: 'SRVFILES',
    ip: '10.0.0.40',
    roleTitle: 'Servidor de Imagens (.KEN/PDF), File Server & FIORIX Connector',
    specs: 'Windows Server · 4 vCPUs · 19,5 GB RAM · C: (120 GB), D: (2 TB), E: (2 TB)',
    engines: 'FIORIX Connector v2.6.61 (NSSM + SQLite WAL + LAN :8765 + unpdf nativo) + MySQL (:3306)',
    currentHealthSummary: 'Saudável · CPU reduzida de 93%–100% para ~33,6%–36% · 0 falhas na fila',
    keyMetrics: [
      { label: 'CPU Local (Expediente)', value: '~33,6%–36% (era 93%–100%)' },
      { label: 'RAM Livre', value: '~11,6 GB / 19,5 GB (60%)' },
      { label: 'Replicação ARISP', value: 'BelowNormal · 2 vCPUs dia / 4 noite' },
      { label: 'Fila SQLite WAL', value: '0 pendentes · 0 falhas' },
    ],
  },
  {
    key: 'SRVSIPLANIA',
    name: 'SRVSIPLANIA',
    ip: '10.0.0.6',
    roleTitle: 'Motor de IA & Índice Full-Text OCR (Livro 2)',
    specs: 'Windows Server · 4 vCPUs · 22 GB RAM · SSD 300 GB NVMe/SATA',
    engines:
      'PostgreSQL 18 (Base SiplanIA, 18,7 GB, porta :5432) + Zabbix Agent 2 7.0 LTS (:10050 passivo, restrito a 10.0.0.40)',
    currentHealthSummary:
      'Saudável · CPU controlada via Governor (55,9%, era 98,7%) · RAM livre 16,3 GB · SSD C:\\ 71,1% livre · 94,2% Cache Hit',
    keyMetrics: [
      { label: 'CPU / vCPUs (Governor)', value: '55,9% com 2 vCPUs no atualizador (era 98,7%)' },
      { label: 'RAM Livre / SSD C:\\', value: '17,2 / 21,5 GB · SSD 217,87 / 299,45 GB (72,8%)' },
      { label: 'Acervo OCR Indexado', value: '268.949 matrículas LV2 · 867.185 páginas' },
      { label: 'Cache Hit PG / Acesso', value: '97,62% · fiorix_reader Read-Only' },
    ],
  },
];

export const GOVERNANCE_BOUNDARIES_7RI: GovernanceBoundaryItem[] = [
  {
    id: 'gov-srvsql-ro',
    server: 'SRVSQL',
    subject: 'Login SQL [fiorix_connector] (WEBRI / GESTOR / master)',
    portOrScope: 'TCP 1433 · 10.0.0.25',
    mode: '100% Somente Leitura',
    protection:
      'SET TRANSACTION ISOLATION LEVEL READ UNCOMMITTED + WITH (NOLOCK) + LOCK_TIMEOUT 2000 ms',
    notes:
      'Possui apenas VIEW SERVER STATE, VIEW ANY DEFINITION, EXECUTE nas procedures de BI/RH e SELECT nas tabelas de Pesquisa/Certidões/WEBRI. Além da Pesquisa Registral e REURB, o adaptador webri-contraditorio-readonly.ts (job qualificacao_contraditorio_webri / descoberta universal de matrículas em 4 camadas, OTA v2.6.52) lê via Index Seek exclusivamente tabelas já autorizadas (tblWRIRecepcao incluindo colunas financeiras de depósito/saldo/custas, tblWRITipoPrenotacao, tblWRITitulos, tblWRITitulosReal, tblWRIReal, tblWRIImovel para fallback de SQL único 1..3 matrículas, tblWRIAtos, tblWRIAtosTitulos e tblWRIVersoesExtratos — zero novos GRANTs). Em 22/12/2026 foi liberado GRANT SELECT adicional estritamente somente leitura em dbo.tblWRIVersoesExtratos, dbo.tblWRITextos e dbo.tblWRITextosBasicos (SELECT=1, INSERT/UPDATE/DELETE=0) para conferência e aprendizado contínuo de atos da Qualificação Registral. Em 23/12/2026 foi liberado GRANT SELECT estritamente somente leitura em dbo.tblWRIAndamentos e dbo.tblWRIVersoesDevolucao (SELECT=1, INSERT/UPDATE/DELETE=0, OTA v2.6.58) para leitura ao vivo e aprendizado contínuo anonimizado (LGPD) com Notas Devolutivas do WebRI. Nunca executa procedures da Siplan que escrevam tblWRILogOcorrencias.',
  },
  {
    id: 'gov-siplania-ro',
    server: 'SRVSIPLANIA',
    subject: 'Role PostgreSQL fiorix_reader (SiplanIA)',
    portOrScope: 'TCP 5432 · 10.0.0.6',
    mode: '100% Somente Leitura',
    protection: 'default_transaction_read_only=on · statement_timeout=10000 ms',
    notes:
      'Leitura estritamente Read-Only via pg_read_all_data + pg_read_all_stats (default_transaction_read_only=on, statement_timeout=10000 ms, sem escrita). Circuit Breaker real de 60 s em siplania-readonly.ts (OTA v2.6.53) abre imediatamente em erros de rede/conexão/53300 evitando travamentos de 2,8 s por chamada. Além de public.matricula e public.matricula_pagina (índice GIN LIMIT 250), o adaptador siplania-qualificacao-readonly.ts lê de forma indexada e sem colunas base64_* as tabelas de pré-qualificação do robô (recepcao_processos, recepcao_documentos, pagina_documento_ocr, contraditorio_gravacao_webri, historico_exames/perguntas, ato_processo*, titularidade/indisponibilidade/filiacao_matricula_json, exame_matricula_referencia, vvr_resultados, enriquecimento compacto JSONB de public.matriculajson -> AnaliseMatricula.Proprietarios para recuperar CPF/CNPJ completos dos titulares sem bounding boxes e, apenas quando robo_status indicar erro/falha, robo_falha_processamento e robo_processo_etapa). Backup noturno incremental (02:30 BRT, janela segura 21:00–06:40) exporta apenas texto puro + Gêmeo Digital (sem ocr_posicoes_json nem texto_corrido) em blocos JSONL gzip v1 para o bucket privado fiorix-lv2-ocr-backup no Supabase Storage (Opção 1 · US$ 0,00/mês, pronta para migração futura à Opção 2). Portas WMI/WinRM permanecem fechadas no firewall de 10.0.0.6; a telemetria de SO usa exclusivamente Zabbix Agent 2 passivo (TCP 10050) restrito ao IP do SRVFILES (10.0.0.40).',
  },
  {
    id: 'gov-srvfiles-connector',
    server: 'SRVFILES',
    subject: 'Serviço FIORIX Connector & File Server LAN',
    portOrScope: 'Windows NSSM · HTTPS LAN :8765 · SQLite WAL',
    mode: 'Serviço Local Colocalizado',
    protection:
      'Tickets de arquivo aleatórios 256 bits (TTL 15 min) + Update OTA validado por SHA-256 + Anti-Traversal NTFS',
    notes:
      'Mantido fisicamente no SRVFILES para ler K:\\IMAGENS (.KEN/.TIF/.PDF) em disco NTFS local sem efeito trombone via SMB e sem misturar carga Node/OCR na VM do PostgreSQL 18.',
  },
  {
    id: 'gov-srvfiles-rsync',
    server: 'SRVFILES',
    subject: 'Governança de Replicação ARISP7RISP (rsync.exe)',
    portOrScope: 'Task Scheduler Windows · E:\\IMAGENS -> backup-remoto5 (:873)',
    mode: 'Controle Não-Invasivo por Tarefas SYSTEM',
    protection:
      'ARISP7RISP com MultipleInstances=IgnoreNew + Teto de 2 vCPUs (BelowNormal) no expediente',
    notes:
      'FIORIX_Governor_Rsync_Expediente (Seg–Sex 07:00–19:00 a cada 30 min) fixa Affinity=12; FIORIX_Governor_Rsync_Noite (19:30) libera Affinity=15 (4 vCPUs). Tarefa original ARISP7RISP intacta com backup XML em C:\\Backup_Tarefas.',
  },
  {
    id: 'gov-srvsiplania-governor',
    server: 'SRVSIPLANIA',
    subject: 'Governor de CPU v2 do SiplanIA (Atualizador, Desktop e TiWorker)',
    portOrScope: 'Task Scheduler Windows · C:\\Scripts\\fiorix-governor-siplania.ps1',
    mode: 'Controle Não-Invasivo por Tarefas SYSTEM',
    protection:
      'Prioridade BelowNormal + Teto de 2 vCPUs (Affinity=12) a cada 5 min no expediente; PostgreSQL, Portal :3000 e ProtocolizacaoRobo livres nas 4 vCPUs',
    notes:
      'FIORIX_Governor_SiplanIA_Expediente (Seg–Sex 07:00–19:00 a cada 5 min) fixa BelowNormal + Affinity=12 em Siplan.IA.AtualizadorMatriculas, Siplan.IA.Desktop e TiWorker; FIORIX_Governor_SiplanIA_Noite (19:30 diário) devolve Normal + Affinity=15 (4 vCPUs). Não interrompe nem reinicia serviços.',
  },
  {
    id: 'gov-srvsql-pbi-gateway-desabilitado',
    server: 'SRVSQL',
    subject: 'On-premises Data Gateway do Painel de Indicadores SPCM/Siplan (PBIEgwService + OpdgUpdaterService)',
    portOrScope: 'Serviços Windows locais no SRVSQL · bases SPCM_EPP e WEBRI',
    mode: 'Janela Noturna Controlada (19:05–06:55) · Monitorando',
    protection:
      'Serviços em início Manual + tarefas SYSTEM FIORIX_PBIEgw_Ligar_Noite (19:05) e FIORIX_PBIEgw_Parar_Expediente (06:55): fora dessa janela o Gateway permanece desligado e qualquer atualização diurna falha',
    notes:
      'Reativado em 18/12/2026 (17:07 BRT) após alinhamento formal com a Siplan: 5 conjuntos de dados (Certidões geradas, Distribuição de títulos, Emolumentos, Movimento do cartório e Títulos e Atos) agendados após 21:00, fora do backup 20:00–20:15. Pendências da Siplan: limitar 2–3 tabelas em paralelo por conjunto de dados, informar horários exatos, login SQL dedicado somente leitura (hoje usa o login da aplicação WebRI) e avaliação de máquina dedicada para o Gateway. Em caso de nova degradação do SQL Server, voltar serviços e tarefas para Disabled.',
  },
];

export const OFFICIAL_INFRA_MEMORIAL_ENTRIES: MemorialInfraEntry[] = [
  {
    id: 'imp-2026-12-29-srvsql-outros-atos-editor-webri-v2-6-61',
    source: 'OFICIAL_CODIGO',
    server: 'SRVSQL',
    category: 'IA_OCR_PESQUISA',
    status: 'ATIVO',
    title:
      'OTA v2.6.61 — Alerta Informativo de Outros Atos em Elaboração no Editor WebRI (Sem Registro)',
    implementedAt: '2026-12-29',
    connectorVersion: 'v2.6.61',
    summarySimple:
      'Adicionamos a detecção automática de outros atos ainda em rascunho/minuta (sem data de registro definitivo) criados no Editor WebRI na mesma matrícula da prenotação analisada. Quando existirem atos como R. 15, Av. 20 ou R. 110 aguardando registro ao lado do ato atual, o FIORIX exibe um aviso claro e jurídico na Validação Final Rápida, na aba Contraditório e em Atos/Aprovação deixando expresso que esses rascunhos NÃO impedem a redação do texto do ato atual, mas orientando a conferir numeração sequencial e prioridade (LRP arts. 186 e 191) antes do registro.',
    problemBefore:
      'A leitura ao vivo do SRVSQL\\WEBRI consultava apenas as minutas vinculadas ao próprio protocolo (Query 5) e o último ato já registrado na matrícula (Query 3). Outros atos em elaboração no Editor WebRI na mesma matrícula (DataAto nula ou <= 1901-12-31) não apareciam na Mesa de Qualificação, dificultando a visão completa da fila de minutas da matrícula.',
    solutionApplied:
      '1) No fiorix-connector v2.6.61 (100% Read-Only, WITH (NOLOCK), LOCK_TIMEOUT 2000, zero novos GRANTs, sem consultar tblWRIUsuarios): adicionada Query 7 em webri-contraditorio-readonly.ts retornando outrosAtosEditorMatricula (TOP 40 por matrícula LV2 com DataAto nula ou sentinela, excluindo os atos do próprio protocolo) e gerando alerta INFO (OUTROS_ATOS_EDITOR_WEBRI) que jamais eleva o semáforo. 2) No FIORIX: criados QualificacaoWebriOutroAtoEditorMatriculaDTO e descreverOutrosAtosEditorWebri; exibidos cards claros com aviso jurídico não bloqueante em Validação Final Rápida, aba Contraditório e aba Atos/Aprovação. 3) Publicada release OTA v2.6.61 validada por SHA-256.',
    metricBefore:
      '0% de visibilidade na Mesa de Qualificação sobre outros atos em elaboração (sem registro) no Editor WebRI na mesma matrícula',
    metricAfter:
      '100% dos outros atos em rascunho na matrícula detectados ao vivo como alerta INFO não bloqueante com base legal (arts. 186 e 191 da Lei nº 6.015/1973) · Zero impacto no semáforo de risco · OTA v2.6.61 (8.501 KB / 1.780 KB gzip · US$ 0,00/mês)',
    impactBadge: 'OTA v2.6.61 · Visibilidade Editor WebRI · Não Bloqueante · US$ 0,00/mês',
    technicalDetails:
      'Query 7 executa exclusivamente SELECT sobre dbo.tblWRIReal, dbo.tblWRIAtos, dbo.tblWRIAtosTitulos, dbo.tblWRIAtosNegocios, dbo.tblWRINegocios, dbo.tblWRITipoAtos e dbo.tblWRIVersoesExtratos (todas já autorizadas). Deduplica por atoId e exclui atos vinculados ao protocolo atual. Release OTA v2.6.61: index.js 8.501 KB (8.704.603 bytes / 1.822.915 bytes gzip), SHA-256 4741dca012c8b70e6ea3f1e3398f8860510e7a92aced3bc5c43efe12575cbdbe.',
    commandsSnippet: `-- Query 7 (Read-Only) adicionada em webri-contraditorio-readonly.ts (OTA v2.6.61):
WHERE r.FK_tblWRILivro_Id = 2
  AND r.PK_Num_Livro IN (@M0, ...)
  AND (a.DataAto IS NULL OR a.DataAto <= '1901-12-31')
  AND NOT EXISTS (
    SELECT 1 FROM dbo.tblWRIAtosTitulos atAtual WITH (NOLOCK)
    WHERE atAtual.FK_tblWRIAtos_Id = a.PK_Id
      AND atAtual.FK_tblWRIRecepcaoFlagRecepcao = 1
      AND @Proto > 0
      AND atAtual.FK_tblWRIRecepcaoRecepcao = @Proto
  )
-- Release OTA: fiorix-connector v2.6.61 (SHA-256: 4741dca012c8b70e6ea3f1e3398f8860510e7a92aced3bc5c43efe12575cbdbe)`,
    rollbackPlan:
      'Reverter target_version para v2.6.60 em /sistema/operacoes e reverter o commit correspondente no repositório fiorix. Nenhuma escrita SQL, migration ou alteração de GRANT foi executada.',
    authorName: 'Henrique C. F. Gama + Antigravity',
    updatedAtIso: '2026-12-29T20:15:00.000Z',
  },
  {
    id: 'imp-2026-12-29-reentrada-validade-webri-v2660',
    source: 'OFICIAL_CODIGO',
    server: 'SRVSQL',
    category: 'IA_OCR_PESQUISA',
    status: 'ATIVO',
    title:
      'OTA v2.6.60 — Regra de Validade de Reentrada no WEBRI (DtExpiraReentrada) na Fila, Dossiê e Contraditório',
    implementedAt: '2026-12-29',
    connectorVersion: 'v2.6.60',
    summarySimple:
      'Corrigimos a regra que marcava erroneamente como "EXPIRADO" as prenotações que reentraram no cartório dentro do prazo (como a 651331 e outras 8 análogas). Quando um título reentra no WebRI, a data original de expiração fica congelada e passa a valer a Data Expira Reentrada (ex.: 05/01/2027). Agora o FIORIX considera a maior data entre Expira Prenotação e Expira Reentrada em todas as telas, devolve automaticamente esses títulos à fila aberta, protege a prioridade de contraditório nas matrículas e exibe o selo azul "Reentrada em ..." com a Previsão oficial no cabeçalho do Dossiê.',
    problemBefore:
      'As consultas somente leitura do fiorix-connector e do FIORIX verificavam apenas rec.DtExpiraPrn e ignoravam rec.DtExpiraReentrada. Isso gerava banner vermelho falso de "EXPIRADO" no dossiê da prenotação 651331 (reentrada em 23/12/2026, válida até 05/01/2027), ocultava 9 prenotações válidas por reentrada da fila padrão e podia omitir protocolos anteriores válidos do contraditório de matrículas (LRP arts. 186 e 191).',
    solutionApplied:
      '1) No fiorix-connector v2.6.60 (100% Read-Only, WITH (NOLOCK), LOCK_TIMEOUT 2000, zero novos GRANTs): exportada resolverDataExpiraEfetivaWebri(DtExpiraPrn, DtExpiraReentrada) em webri-contraditorio-readonly.ts, atualizada classifySituacao (reentradaVigente impede EXPIRADO), Query 4 (contraditório de matrículas), consultarSituacaoLoteWebriReadOnly (inclui DtExpiraReentrada, DataUltimaReentrada e DtPrevisaoEntrega), webri-contingencia-readonly.ts e pesquisa-registral-readonly.ts. 2) No FIORIX: criada isReentradaAbertaAposDossie em dossie-workspace.ts para reabrir na fila/IA/Agente Noturno dossiês DEVOLVIDO_NOTA com reentrada aberta posterior no WebRI; atualizados fila-sort.ts, fila/route.ts, pre-analise-engine.ts, pre-analise-server.ts, agente-noturno-engine.ts, agente-noturno-server.ts e MesaQualificacaoClient.tsx (Previsão oficial WebRI + selo azul "Reentrada em ..."). 3) Publicada release OTA v2.6.60 validada por SHA-256 (bundle único sem chunks).',
    metricBefore:
      '9 prenotações válidas por reentrada (ex.: 651331, 651508, 651396, 651325, 651307, 651261, 651228, 651217, 651204) classificadas incorretamente como EXPIRADO · Contraditório de matrículas e modo contingência ignoravam DtExpiraReentrada',
    metricAfter:
      '100% das prenotações com DtExpiraReentrada >= hoje reconhecidas como ABERTO (ex.: 651331 válida até 05/01/2027) · Zero falsos alertas EXPIRADO · Contraditório LRP arts. 186/191 e Agente Noturno atualizados · OTA v2.6.60 (8.495 KB / 1.779 KB gzip · US$ 0,00/mês)',
    impactBadge: 'OTA v2.6.60 · 9 Reentradas Corrigidas · Contraditório LRP · US$ 0,00/mês',
    technicalDetails:
      'Regra canônica: dtExpiraEfetiva = max(DtExpiraPrn, DtExpiraReentrada). Só classifica como EXPIRADO quando não há reentrada vigente (DtExpiraReentrada < hojeBrt ou nula) E (FlagExpiraPrn = S ou dtExpiraEfetiva < hojeBrt com NuncaExpira = 0). Dossiês assumidos ou com nota/homologação humana permanecem protegidos por podePrepararDossieAutomaticamente. Release OTA v2.6.60: index.js 8.495 KB (1.779 KB gzip), SHA-256 1a94e457474f2fb8dcf3f4e60fa80d9b988fac0ff7e15e3544f445324aad25e8.',
    commandsSnippet: `-- Critério unificado aplicado nas queries Read-Only do SRVSQL\\WEBRI (Query 4, Contingência e Pesquisa):
AND (
  rec.DtExpiraPrn IS NULL
  OR rec.DtExpiraPrn >= CAST(GETDATE() AS date)
  OR (rec.DtExpiraReentrada IS NOT NULL AND rec.DtExpiraReentrada >= CAST(GETDATE() AS date))
  OR ISNULL(tp.NuncaExpira, 0) = 1
)
-- Release OTA: fiorix-connector v2.6.60 (SHA-256: 1a94e457474f2fb8dcf3f4e60fa80d9b988fac0ff7e15e3544f445324aad25e8)`,
    rollbackPlan:
      'Reverter target_version para v2.6.59 em /sistema/operacoes e reverter o commit correspondente no repositório fiorix. Nenhuma escrita SQL, migration ou alteração de GRANT foi executada.',
    authorName: 'Henrique C. F. Gama + Antigravity',
    updatedAtIso: '2026-12-29T18:55:00.000Z',
  },
  {
    id: 'imp-2026-12-28-srvfiles-pre-qualificacao-background',
    source: 'OFICIAL_CODIGO',
    server: 'SRVFILES',
    category: 'IA_OCR_PESQUISA',
    status: 'ATIVO',
    title:
      'OTA v2.6.59 — Pré-Qualificação Automática em Segundo Plano (Antes de Abrir a Mesa)',
    implementedAt: '2026-12-28',
    connectorVersion: 'v2.6.59',
    summarySimple:
      'Agora o servidor do cartório (SRVFILES) pré-qualifica os novos protocolos automaticamente em segundo plano, antes mesmo de qualquer escrevente abrir a tela da Mesa de Qualificação Registral. Todos os resultados já ficam salvos no banco, sem custo de IA paga e sem gravar nada no WebRI ou nos arquivos .KEN.',
    problemBefore:
      'A pré-qualificação só começava quando um usuário abria a Fila de Protocolos no navegador, deixando protocolos novos como "Sem pré-análise" até alguém entrar na tela e aguardar o processamento.',
    solutionApplied:
      '1) No FIORIX: criada executarCicloPreQualificacaoBackground em pre-analise-server.ts e a rota autenticada POST /api/v1/connector/pre-qualificacao-background (maxDuration=60, Bearer + authenticateConnector, usarLlm=false, permitirPreRobo=true, somente leitura). 2) No fiorix-connector v2.6.59: criado pre-qualificacao-background-sync.ts com trava inFlight, guarda STANDBY (executa apenas no nó ACTIVE SRVFILES) e cadenciamento inteligente (30s catch-up quando há pendentes, 3 min em expediente e 15 min fora do expediente), agendado em scheduler.ts. 3) Publicada release OTA v2.6.59 (bundle único sem chunks).',
    metricBefore:
      'Pré-qualificação disparada apenas no navegador após abertura da tela · Protocolos novos apareciam sem pré-análise até o primeiro acesso',
    metricAfter:
      'Ciclo contínuo automático no SRVFILES (até 5 protocolos/ciclo · 30s catch-up / 3 min expediente / 15 min noturno · US$ 0,00/mês) · Resultados salvos antes da abertura da tela · OTA v2.6.59 (8.493 KB / 1.779 KB gzip)',
    impactBadge: 'OTA v2.6.59 · Pré-Qual. 24/7 · US$ 0,00/mês',
    technicalDetails:
      'Rota: POST /api/v1/connector/pre-qualificacao-background (Bearer CONNECTOR_SECRET + authenticateConnector, isenta de CSRF em api-csrf-guard.ts). Lote seguro de até 5 itens por ciclo com teto de 38s e pausa de 120ms entre protocolos. Release OTA v2.6.59: index.js 8.696.911 bytes (1.821.449 bytes gzip), SHA-256 741fc1d94fb1a8753f179ad3846625e1dea400156fcc9343be5ac0e7c30649dc.',
    commandsSnippet: `# Desabilitar temporariamente no nó ACTIVE (opcional, sem reiniciar o banco):
PRE_QUAL_BACKGROUND_ENABLED=false

# Endpoint acionado automaticamente pelo nó ACTIVE (SRVFILES):
POST /api/v1/connector/pre-qualificacao-background
Authorization: Bearer <CONNECTOR_SECRET>
{ "connectorId": "<CONNECTOR_ID>", "limitFila": 50, "maxItensPorCiclo": 5 }`,
    rollbackPlan:
      'Definir PRE_QUAL_BACKGROUND_ENABLED=false no ambiente do serviço fiorix-connector no SRVFILES e reiniciar o serviço NSSM, ou restaurar o artefato OTA v2.6.58.',
    authorName: 'Henrique C. F. Gama + Antigravity',
    updatedAtIso: '2026-12-28T21:30:00.000Z',
  },
  {
    id: 'imp-2026-12-23-aprendizado-nota-devolutiva-webri-query6',
    source: 'OFICIAL_CODIGO',
    server: 'SRVSQL',
    category: 'IA_OCR_PESQUISA',
    status: 'ATIVO',
    title:
      'OTA v2.6.58 — Leitura ao Vivo de Notas Devolutivas WebRI (Query 6) & GRANT SELECT Mínimo Ativo',
    implementedAt: '2026-12-23',
    connectorVersion: 'v2.6.58',
    summarySimple:
      'Ativamos em produção a leitura automática 100% somente leitura das Notas Devolutivas oficiais do WebRI no SRVSQL (dbo.tblWRIAndamentos e dbo.tblWRIVersoesDevolucao). Agora, ao abrir qualquer prenotação devolvida (como a 653480), a aba Nota Dev. já exibe o texto oficial do WebRI pronto para aplicar no rascunho .docx ou ensinar o Acervo 7º RI com anonimização LGPD estrita. Também mantivemos o modo manual por colagem como alternativa instantânea.',
    problemBefore:
      'O login [fiorix_connector] não possuía SELECT em dbo.tblWRIAndamentos e dbo.tblWRIVersoesDevolucao (erro SQL 229), impedindo a leitura automática das Notas Devolutivas reais emitidas no WebRI para aplicação no .docx e aprendizado contínuo do Redator IA.',
    solutionApplied:
      '1) Aplicado GRANT SELECT estritamente somente leitura em 23/12/2026 (16:28 BRT) no SRVSQL\\WEBRI via fiorix-connector/sql/grant_select_notas_devolutivas_webri.sql (SELECT=1, INSERT=0, UPDATE=0, DELETE=0 em dbo.tblWRIAndamentos e dbo.tblWRIVersoesDevolucao). 2) Query 6 em webri-contraditorio-readonly.ts (READ UNCOMMITTED, LOCK_TIMEOUT 2000, WITH (NOLOCK), Index Seek em IX_tblWRIAndamentos e IX_tblWRIVersoesDevolucao_Andamento_Versao) + helper extrairTextoLimpoNotaDevolutivaWebri (TextoPuro com fallback limpo para TextoCompletoHTML/Texto e tratamento silencioso de SQL 229). 3) Publicada release OTA fiorix-connector v2.6.58 (SHA-256: 482ffc43ca4bdf860afad6243709ce3c3e14eeb71de7e73e9b2996bc5cecdcb7 · 8.489 KB / 1.778 KB gzip · bundle único sem chunks). 4) No FIORIX: motor puro LGPD nota-devolutiva-webri-engine.ts, API /api/qualificacao-registral/aprender-nota-webri (tabela fiorix_ia.ia_aprendizado_nota_webri com RLS deny anon/authenticated + upsert anonimizado em fiorix_ia.ia_nota_devolutiva_acervo) e card na aba Nota Dev. da Mesa.',
    metricBefore:
      'SQL 229 (SELECT=0) em tblWRIAndamentos / tblWRIVersoesDevolucao · Sem captura automática de Notas Devolutivas do WebRI · Sem aprendizado contínuo anonimizado das devoluções reais',
    metricAfter:
      'GRANT SELECT validado ao vivo (SELECT=1, INSERT/UPDATE/DELETE=0) · Prot. 653480 (Mat. 36915) lido em 378 ms (versaoId=528262, v1, 1.241 chars, conferido=true, verificado=true, devolvidoUsuario=true, notasDevolutivasWebriPermissaoPendente=false, avisosDegradacao=[]) · OTA v2.6.58 (8.489 KB / 1.778 KB gzip · US$ 0,00/mês)',
    impactBadge: 'OTA v2.6.58 · Query 6 Ao Vivo (378 ms) · LGPD · US$ 0,00/mês',
    technicalDetails:
      'Tabelas consultadas na Query 6: dbo.tblWRIAndamentos (PK_ID, FK_tblWRIRecepcaoFlagRecepcao, FK_tblWRIRecepcaoRecepcao, Data) e dbo.tblWRIVersoesDevolucao (PK_Id, FK_tblWRIAndamentos_Id, Versao, Numero_Devolucao, Impresso, FK_tblWRIUsuarios_*, TextoPuro, TextoCompletoHTML, Texto). Zero INSERT/UPDATE/DELETE/EXECUTE. Release OTA v2.6.58: index.js 8.692.423 bytes (1.820.441 bytes gzip), SHA-256 482ffc43ca4bdf860afad6243709ce3c3e14eeb71de7e73e9b2996bc5cecdcb7.',
    commandsSnippet: `-- GRANT SELECT aplicado em 23/12/2026 (16:28 BRT) em SRVSQL (10.0.0.25):
-- Arquivo: fiorix-connector/sql/grant_select_notas_devolutivas_webri.sql
USE [WEBRI];
GO
GRANT SELECT ON [dbo].[tblWRIAndamentos] TO [fiorix_connector];
GRANT SELECT ON [dbo].[tblWRIVersoesDevolucao] TO [fiorix_connector];
GO
-- Validacao ao vivo (prot. 653480, Mat. 36915): 378 ms, versaoId=528262, 1.241 chars, avisos=[]
-- Release OTA: fiorix-connector v2.6.58 (SHA-256: 482ffc43ca4bdf860afad6243709ce3c3e14eeb71de7e73e9b2996bc5cecdcb7)`,
    rollbackPlan:
      'Executar REVOKE SELECT ON [dbo].[tblWRIVersoesDevolucao] FROM [fiorix_connector]; e REVOKE SELECT ON [dbo].[tblWRIAndamentos] FROM [fiorix_connector]; em WEBRI e/ou reverter target_version para v2.6.57 em /sistema/operacoes — o sistema volta silenciosamente ao modo manual por colagem sem erro.',
    authorName: 'Henrique C. F. Gama + Antigravity',
    updatedAtIso: '2026-12-23T19:30:00.000Z',
  },
  {
    id: 'imp-2026-12-23-fase-f-dr-drill-homologado-sync-noturno-v2657',
    source: 'OFICIAL_CODIGO',
    server: 'SRVFILES',
    category: 'ALTA_DISPONIBILIDADE',
    status: 'ATIVO',
    title:
      'Fase F (OTA v2.6.57): DR Drill Não-Disruptivo Homologado (4/4) & Hardening do Sync Noturno LV2 (21:30 / 02:30 BRT)',
    implementedAt: '2026-12-23',
    connectorVersion: 'v2.6.57',
    summarySimple:
      'Homologamos em produção o plano de continuidade de negócios contra indisponibilidade do SRVSIPLANIA sem interromper nenhum escrevente: os 4 pilares do DR Drill (Fila WebRI, Dossiê em Contingência, Extração Nativa PDF no SRVFILES e leitura do Backup OCR LV2 no Supabase Storage) foram aprovados em 1,4 s. Também corrigimos o agendador noturno do backup LV2 para janelas resilientes de 15 minutos (21:30 e 02:30 BRT) e impedimos que uma pausa no fim da janela marcasse carga completa prematura antes dos 272 blocos restantes concluírem.',
    problemBefore:
      'O disparo noturno do backup LV2 dependia do segundo exato (02:30:10 BRT), podendo perder a janela em caso de atraso de tick. Além disso, lastFullScanAt podia ser marcado incorretamente caso o loop pausasse em 06:40 BRT ou atingisse o teto de 300 blocos, e não existia DR Drill automatizado não-disruptivo em /sistema/operacoes.',
    solutionApplied:
      '1) Release OTA v2.6.57 do fiorix-connector (SHA-256: 269f55e873b9483dbc99f7eaa08cf1e70e9c92ae7a609a3143df00f52fd017a6 · 8.483 KB / 1.776 KB gzip · commit cbb85294): em lv2-ocr-backup-sync.ts, adicionado controle interrompidoCedo para só gravar lastFullScanAt quando todos os blocos terminarem sem erro e sem interrupção (< 300); em scheduler.ts, substituído disparo pontual por janelas seguras 21:30–21:45 BRT (adiantada) e 02:30–02:45 BRT (principal); em document-worker.ts, criado o job read-only qualificacao_dr_drill. 2) No FIORIX: criados motor puro dr-drill-engine.ts, API /api/v1/operacoes/dr-drill (ADMIN/MASTER, auditada via DR_DRILL_CONTINGENCIA_EXECUTADO e inventariada como CANONICAL), TTL efêmero de 2 min em DocumentSearchRequest e botão "Executar DR Drill" com relatório retrátil de 4 pilares na faixa Resiliência DR de ConnectorClusterSection.tsx.',
    metricBefore:
      'Backup LV2 sem DR Drill automatizado · Agendamento frágil em único segundo (02:30:10 BRT) · Risco de marcar lastFullScanAt após pausa de janela',
    metricAfter:
      'DR Drill ao vivo (23/12/2026 · 100% read-only): 4/4 APROVADO em 1.442 ms (Fila WebRI 152 ms · Dossiê 652771 28 ms [9 docs / 1 mat.] · unpdf SRVFILES 238 ms [3 págs / 8.000 chars] · Backup Storage v1 Mat. 42212 971 ms [3 págs / 3.645 chars]) · 272 blocos pendentes agendados para 21:30 e 02:30 BRT (US$ 0,00/mês)',
    impactBadge: 'OTA v2.6.57 · DR Drill 4/4 · 1,4 s · US$ 0,00/mês',
    technicalDetails:
      'Zero carga pesada executada durante o expediente (apenas 1 consulta indexada MIN/MAX(numero) para contagem dos 272 blocos pendentes). O botão Executar DR Drill jamais altera siplaniaContingencyMode da Mesa de Qualificação. Auditoria gravada em AuditLog com action DR_DRILL_CONTINGENCIA_EXECUTADO.',
    commandsSnippet: `# Resultado real DR Drill ao vivo (read-only, zero impacto no SRVSIPLANIA):
# Pilar 1 Fila WebRI:      OK · 152 ms (5 protocolos abertos)
# Pilar 2 Dossiê 652771:   OK · 28 ms (9 docs · 1 matrícula)
# Pilar 3 unpdf SRVFILES:  OK · 238 ms (3 págs · 8.000 chars)
# Pilar 4 Backup LV2 v1:   OK · 971 ms (Mat. 42212 · 3 págs · 3.645 chars)
# Blocos pendentes (carga noturna 21:30/02:30 BRT): 272 blocos
# Release OTA: fiorix-connector v2.6.57 (SHA-256: 269f55e873b9483dbc99f7eaa08cf1e70e9c92ae7a609a3143df00f52fd017a6)`,
    rollbackPlan:
      'Reverter target_version para v2.6.56 em /sistema/operacoes e reverter o commit em fiorix. Nenhuma migração destrutiva ou alteração em SRVSQL, SRVFILES ou SRVSIPLANIA.',
    authorName: 'Henrique C. F. Gama + Antigravity',
    updatedAtIso: '2026-12-23T15:45:00.000Z',
  },
  {
    id: 'imp-2026-12-23-fase-c-pre-robo-srvfiles-unpdf-v2656',
    source: 'OFICIAL_CODIGO',
    server: 'SRVFILES',
    category: 'IA_OCR_PESQUISA',
    status: 'ATIVO',
    title:
      'Fase C (OTA v2.6.56): Qualificação & Redação IA Instantânea "Pré-Robô" (Extração Nativa PDF/DOCX no SRVFILES + Backup OCR LV2)',
    implementedAt: '2026-12-23',
    connectorVersion: 'v2.6.56',
    summarySimple:
      'Eliminamos a espera pelo robô horário do SiplanIA: protocolos recém-prenotados (em "Aguardando robô") ou abertos em Modo Contingência agora podem ser qualificados e redigidos instantaneamente direto pelo botão "Qualificar Agora (Pré-Robô · SRVFILES)". O FIORIX lê o texto nativo dos PDFs/DOCX direto no SRVFILES em menos de 1 segundo (zero binário externo, zero toque no SRVSIPLANIA), cruza automaticamente com o Backup OCR LV2 (fiorix-lv2-ocr-backup) e alimenta a Pré-Análise Título × Matrícula, o Redator Multi-Ato e o Redator de Nota Devolutiva — tudo a custo adicional US$ 0,00/mês.',
    problemBefore:
      'Protocolos recém-prenotados ou em contingência abriam sem resumoEscrituraJson (resumo estruturado do título), deixando a Pré-Análise vazia, o Redator Multi-Ato sem fatos do título e a Nota Devolutiva sem contexto até a rodada horária do robô no SRVSIPLANIA. Além disso, o extrator antigo de PDF do Connector dependia de fiorix-gd-cli.exe (ausente em algumas estações) e WinRT OCR cobria apenas imagens (.KEN/.TIF/.PNG/.JPG).',
    solutionApplied:
      '1) Release OTA v2.6.56 do fiorix-connector (SHA-256: 36d321e676f04a3a5a62af18b0be7f788a45fec0dc4163b61957b6a71ec33597 · 8.478 KB / 1.775 KB gzip · commit edceb200): adicionada dependência pura unpdf (zero binários nativos, zero chunks) e novo serviço qualificacao-extrair-titulo-srvfiles.ts (job qualificacao_extrair_titulo_srvfiles, anti-traversal NTFS, até 3 docs, 15 págs do título principal + 4 págs por anexo, cap 18 MB / 24.000 chars preservando extremos) com Tier 2 multimodal base64 (somente título principal escaneado <= 5 MB e < 100 chars úteis). Também atualizado pdfTextFallbackResolver em document-worker.ts para usar unpdf nativo. 2) Motor puro Browser+Server pre-robo-extrator-engine.ts: gera exatamente o schema canônico esperado por partes-extrato-parser.ts, Motor v7 e Redatores IA, além de extrair titulares/ônus ativos vs. baixados direto do texto OCR de Backup LV2 quando titulares[] vier vazio do Gêmeo Digital (ex.: Mat. 42212). 3) Orquestrador pre-robo-extrator-server.ts (paralelo SRVFILES + Backup Storage v1 + 2ª rodada para matrículas recém-descobertas + refinamento opcional Gemini 2.5-Flash JSON estrito com validação Zod e fallback determinístico silencioso; base64 multimodal nunca é persistido). 4) Jobs qualificacao_atos_webri_lote e qualificacao_extrair_titulo_srvfiles preservados sem normalização de busca e com TTL efêmero de 2 minutos em DocumentSearchRequest (store.ts + contracts.ts). 5) Nova API /api/qualificacao-registral/extrair-pre-robo (inventariada), auto-enriquecimento transparente em pre-analise, pre-analise-server, redigir-atos, redigir-nota-devolutiva, contexto textual em redator-atos-engine.ts e banner 1-clique + badge Pré-Robô em MesaQualificacaoClient.tsx.',
    metricBefore:
      'Protocolos em "Aguardando robô" ou Contingência sem resumoEscrituraJson (espera de até 60 min pelo robô SiplanIA) · Extração PDF dependente de binário externo ausente',
    metricAfter:
      'Teste ao vivo prot. 652771 + Mat. 42212 (100% read-only, zero toque no SRVSIPLANIA): 1.111 ms ponta a ponta (SRVFILES 783 ms · 3 docs · 10 págs · 25.662 chars nativos via unpdf + Backup Storage v1 3 págs / 3.645 chars · 1 titular extraído do OCR mesmo com origem=0 · negócio "Inventário e Partilha" · IPTU 029.023.0048-4 · R$ 371.768,00) · Custo adicional Supabase: US$ 0,00/mês',
    impactBadge: 'OTA v2.6.56 · Pré-Robô 1,1 s · unpdf Nativo · US$ 0,00/mês',
    technicalDetails:
      'Arquivos principais: fiorix-connector/src/services/qualificacao-extrair-titulo-srvfiles.ts, fiorix/src/lib/qualificacao-registral/pre-robo-extrator-engine.ts, pre-robo-extrator-server.ts, src/app/api/qualificacao-registral/extrair-pre-robo/route.ts. Bundle único validado (dist/index.js 8.28 MB, zero code-splitting). TTL de 2 minutos em DocumentSearchRequest impede acúmulo de payloads no PostgreSQL do Supabase. Resultados base64 de Tier 2 (PDF escaneado <= 5 MB) são descartados imediatamente após a chamada Gemini e jamais gravados em resumoEscrituraJson ou logs.',
    commandsSnippet: `# Validação read-only ponta a ponta (652771 + Mat. 42212):
# SRVFILES unpdf: 783 ms · 3 docs · 10 págs · 25.662 chars
# Backup LV2 v1:  3 págs · 3.645 chars · titularesOrigem=0 -> extraidosOcr=1
# Total paralelo: 1.111 ms (US$ 0,00/mês)
# Release OTA: fiorix-connector v2.6.56 (SHA-256: 36d321e676f04a3a5a62af18b0be7f788a45fec0dc4163b61957b6a71ec33597)`,
    rollbackPlan:
      'Reverter target_version para v2.6.55 em /sistema/operacoes e reverter o commit em fiorix. Nenhuma migração destrutiva, nenhuma escrita em .KEN, SRVFILES, SRVSQL ou SRVSIPLANIA foi realizada.',
    authorName: 'Henrique C. F. Gama + Antigravity',
    updatedAtIso: '2026-12-23T14:15:00.000Z',
  },
  {
    id: 'imp-2026-12-23-fase-b-biblioteca-padrao-ouro-webri-v2655',
    source: 'OFICIAL_CODIGO',
    server: 'SRVSQL',
    category: 'IA_OCR_PESQUISA',
    status: 'ATIVO',
    title:
      'Fase B (OTA v2.6.55): Aprendizado Contínuo com Atos Reais do Editor WebRI, Biblioteca Padrão Ouro (2024–2026) e Assertividade FIORIX × WebRI',
    implementedAt: '2026-12-23',
    connectorVersion: 'v2.6.55',
    summarySimple:
      'Concluímos a Fase B aproveitando o acesso somente leitura já liberado em tblWRIVersoesExtratos, tblWRITextos e tblWRITextosBasicos no SRVSQL\WEBRI (zero novos GRANTs). Agora a aba Atos/Aprovação exibe automaticamente o texto final digitado no Editor WebRI (eliminando copiar/colar), o Redator Multi-Ato consulta 242 exemplos reais anonimizados Padrão Ouro (2024–2026) de 65 negócios jurídicos do 7º RI com score médio alto (ex.: 95/100 em Venda e Compra) e o Painel do Oficial mede a assertividade real comparando a minuta gerada pelo FIORIX com o ato efetivamente registrado no WebRI.',
    problemBefore:
      'O FIORIX não lia o texto final (TextoPuro_NVARCHAR) nem o negócio jurídico (tblWRIAtosNegocios/tblWRINegocios/tblWRITipoAtos) do Editor WebRI, exigindo copiar/colar manual quando o SiplanIA gerava template vazio. Além disso, não existia biblioteca minerada de atos reais 2024–2026 do 7º RI nem medição objetiva de aderência FIORIX × WebRI.',
    solutionApplied:
      '1) Release OTA v2.6.55 do fiorix-connector (SHA-256: 411aea7fcbea70b6246cbd9e89ea09d92d1f4877b6fced5bdf604592636be4a0 · 6.459 KB / 1.287 KB gzip · commit 972d2e16): enriquecida a Query 5 em webri-contraditorio-readonly.ts com TextoPuro_NVARCHAR (até 24.000 chars) e OUTER APPLY de negócio/tipo de ato (atosEditorWebri), além do novo job em lote qualificacao_atos_webri_lote (até 50 protocolos por chamada, 100% READ UNCOMMITTED + NOLOCK + LOCK_TIMEOUT 2000). 2) Motor puro LGPD e comparador atos-webri-padrao-ouro-engine.ts (anonimização determinística + trava fail-closed contemPiiResiduo + classificador WebRI -> 200 Prompts Mestres priorizando cancelamentos + comparador lexical/estrutural de 5 pilares do 7º RI). 3) Tabelas enxutas fiorix_ia.ia_ato_padrao_ouro_webri e fiorix_ia.ia_assertividade_ato_webri com RLS estrito (deny anon/authenticated). 4) Mineração real read-only via scripts/minerar-padrao-ouro-webri.ts: 242 atos reais (2024–2026), 65 negócios, 46 prompts cobertos, 5.100 substituições LGPD, 0 PII rejeitado, apenas 1.056 KB no Postgres (US$ 0,00/mês). 5) Integrado ao Redator Multi-Ato (redator-atos-server.ts), API /api/qualificacao-registral/assertividade-webri (inventariada), aba Atos/Aprovação (MesaQualificacaoClient.tsx), Painel do Oficial (PainelOficialClient.tsx) e KPI na Base Jurídica IA.',
    metricBefore:
      'Sem leitura do texto final do Editor WebRI · Sem exemplos reais 2024–2026 minerados · Sem medição automática de aderência da redação FIORIX × WebRI',
    metricAfter:
      'Query 5 ao vivo (652756): 194 ms (R. 06 Venda e Compra, 771 chars) · Lote 3 protos (652756/651235/652613): 28 ms · Biblioteca Padrão Ouro: 242 atos / 65 negócios / 46 prompts / 1.056 KB (~1 MB, US$ 0,00/mês) · 5.100 máscaras LGPD · Amostra Venda e Compra linter 95/100',
    impactBadge: 'OTA v2.6.55 · 242 Atos Padrão Ouro · 0 PII · US$ 0,00/mês',
    technicalDetails:
      'Validação ao vivo em 23/12/2026 (zero novos GRANTs em SRVSQL\WEBRI): tblWRIAtosNegocios, tblWRINegocios, tblWRITipoAtos e tblWRIVersoesExtratos acessadas com READ UNCOMMITTED, LOCK_TIMEOUT 2000 e WITH (NOLOCK). Mineração executada em 36,5 s (65 negócios analisados, 242 atos gravados, 5.100 substituições LGPD, piiRejeitados=0, tamanho total 1.056 KB). Trava RLS sem FORCE aplicada em ambas as tabelas fiorix_ia.',
    commandsSnippet: `# Mineração read-only LGPD da Biblioteca Padrão Ouro (2024–2026):
npx tsx scripts/minerar-padrao-ouro-webri.ts --truncate
# Resultado: negocios=65 · atos=242 · prompts=46 · substituicoesLGPD=5100 · piiRejeitados=0 · 1056 KB · 36.5s
# Release OTA: fiorix-connector v2.6.55 (SHA-256: 411aea7fcbea70b6246cbd9e89ea09d92d1f4877b6fced5bdf604592636be4a0)`,
    rollbackPlan:
      'Reverter target_version para v2.6.54 em /sistema/operacoes e reverter o commit em fiorix. As tabelas fiorix_ia.ia_ato_padrao_ouro_webri e ia_assertividade_ato_webri são 100% isoladas e não afetam SRVSQL, SRVFILES ou SRVSIPLANIA.',
    authorName: 'Henrique C. F. Gama + Antigravity',
    updatedAtIso: '2026-12-23T13:39:00.000Z',
  },
  {
    id: 'imp-2026-12-23-fase-a-observabilidade-dr-backup-lv2-smoke-test',
    source: 'OFICIAL_CODIGO',
    server: 'SRVSIPLANIA',
    category: 'OBSERVABILIDADE',
    status: 'ATIVO',
    title:
      'Fase A DR: Observabilidade do Backup OCR LV2 (US$ 0,00/mês) no Briefing Matinal/Operações + Smoke Test Real do Bloco 00042000 (Mat. 42212)',
    implementedAt: '2026-12-23',
    connectorVersion: 'v2.6.54',
    summarySimple:
      'Fechamento prático da blindagem preventiva contra desastres do SRVSIPLANIA (10.0.0.6). Confirmamos em produção que os dois conectores (SRVFILES Principal e HCFG-001 Standby) já estão ativos em v2.6.54, validamos ponta a ponta o bucket privado fiorix-lv2-ocr-backup com o bloco 00042000 (1.000 matrículas / 3.905 páginas OCR em 2,67 MB gzip, leitura direta da Matrícula 42212 em segundos) e adicionamos cards de observabilidade DR no Briefing Matinal e na Central de Operações com custo adicional US$ 0,00/mês.',
    problemBefore:
      'Após publicar as Entregas 1 e 2 (OTA v2.6.53 e v2.6.54), ainda não havia um card visível no Briefing Matinal ou na Central de Operações informando o andamento do backup noturno OCR LV2, se o bucket privado fiorix-lv2-ocr-backup já estava criado e funcional ponta a ponta, ou se o sync noturno atrasou mais de 36 horas. Além disso, as leituras do Storage executavam ensureLv2OcrBackupBucketExists() desnecessariamente.',
    solutionApplied:
      '1) Leituras somente leitura otimizadas em lv2-ocr-backup-storage.ts (removida chamada ensureLv2OcrBackupBucketExists() de readLv2OcrBackupManifest e lerMatriculaDoBackupLv2, mantendo-a apenas em operações de escrita) e cache em memória de 60 s em obterStatusBackupLv2() (lv2-ocr-provider.ts) com invalidação imediata após commit_manifest em /api/v1/connector/lv2-ocr-backup. 2) StatusBackupLv2Resumo estendido com situacao (PROTEGIDO, CARGA_PARCIAL, AGUARDANDO_CARGA, ATRASADO), blocosEstimadosTotal, coberturaPercent e limiteStorageGb (100 GB), evitando falso alerta vermelho antes da 1ª carga noturna. 3) Cards compactos DR adicionados no Briefing Matinal (/sistema/briefing-matinal), na faixa de cluster da Central de Operações (/sistema/operacoes) e alertas discretos no MorningBriefingSummaryCard quando ATRASADO ou em Contingência WebRI. 4) Confirmados em produção ambos os conectores em v2.6.54 (conn_197ae152ff4e03e5a237c598 SRVFILES ACTIVE e conn_46a639d77b217e8bb697bc9f HCFG-001 STANDBY). 5) Smoke test seguro de 1 único bloco (--only-block=42000 --allow-daytime) executado em 3,79 s com criação automática do bucket privado fiorix-lv2-ocr-backup e leitura ponta a ponta da Matrícula 42212 (fonte supabase_storage_v1).',
    metricBefore:
      'Bucket fiorix-lv2-ocr-backup ainda inexistente · Sem visibilidade do backup DR no Briefing Matinal/Operações · Leituras de Storage sem cache e com checagem extra de bucket',
    metricAfter:
      'SRVFILES e HCFG-001 em v2.6.54 (SUCCEEDED) · Bloco 00042000 validado ao vivo: 1.000 matrículas / 3.905 págs / 2,67 MB gzip em 3,79 s · Bucket privado (public=false) · Mat. 42212 lida via supabase_storage_v1 (3 págs, 3.645 chars) · Cache 60 s e 0 queries extras no Postgres · US$ 0,00/mês',
    impactBadge: 'DR Validado ao Vivo · v2.6.54 · US$ 0,00/mês',
    technicalDetails:
      'Upload real em 23/12/2026 via scripts/run-lv2-ocr-backup-now.ts --only-block=42000 --allow-daytime: skipped=false, blocosProcessados=1, blocosComErro=0, matriculasEnviadas=1000, paginasEnviadas=3905, bytesGzipEnviados=2804323 (2,67 MB), duracaoMs=3792. Verificação read-only: bucketExists=true, bucketPublic=false, situacao=CARGA_PARCIAL (cobertura 1%, alertaAtraso=false, lastFullScanAt=null), Matrícula 42212 lida via supabase_storage_v1 (qtdPaginas=3, paginasArrayLen=3, textoLen=3645, titularesLen=0, indisponibilidadesLen=0, filiacoesLen=0). Na janela noturna das 02:30 BRT o SRVFILES pulará 00042000, enviará os ~270 blocos restantes e preencherá lastFullScanAt (mudando o card para PROTEGIDO verde).',
    commandsSnippet: `# Smoke test seguro executado (1 único bloco, zero impacto no expediente):
npx tsx scripts/run-lv2-ocr-backup-now.ts --only-block=42000 --allow-daytime
# Resultado: blocos=1 (erros=0) · mats=1000 · pags=3905 · gzip=2.67 MB · duracao=3792 ms
# Leitura validada em fiorix: fonte=supabase_storage_v1, Mat. 42212 (3 págs, 3.645 chars), bucket privado (public=false).`,
    rollbackPlan:
      'Alteração 100% aditiva e de observabilidade. Caso necessário, reverter o commit no repositório fiorix (sem impacto em SRVSQL, SRVFILES, SRVSIPLANIA ou no conector v2.6.54). O bucket privado fiorix-lv2-ocr-backup pode permanecer intacto sem custo (2,67 MB de 100 GB inclusos).',
    authorName: 'Henrique C. F. Gama + Antigravity',
    updatedAtIso: '2026-12-23T13:20:00.000Z',
  },
  {
    id: 'imp-2026-12-23-mesa-contingencia-zero-parada-webri-srvfiles-v2654',
    source: 'OFICIAL_CODIGO',
    server: 'SRVSIPLANIA',
    category: 'ALTA_DISPONIBILIDADE',
    status: 'ATIVO',
    title:
      'OTA v2.6.54: Mesa de Qualificação Zero-Parada (Modo Contingência WebRI + SRVFILES + Backup OCR) e Chave Manual MASTER',
    implementedAt: '2026-12-23',
    connectorVersion: 'v2.6.54',
    summarySimple:
      'Concluímos a Entrega 2 de prevenção contra desastres no SRVSIPLANIA (10.0.0.6). Agora, mesmo que o SRVSIPLANIA fique fora do ar por dias ou semanas (ou quando o administrador ativar a chave "Contingência WebRI" em /sistema/operacoes), a Mesa de Qualificação Registral continua operando em menos de 40 ms usando diretamente SRVSQL\\WEBRI, os PDFs e imagens .KEN originais do SRVFILES e o backup compactado do Supabase Storage (US$ 0,00/mês). Todos os dossiês passam a se reconciliar automaticamente pelo número do protocolo.',
    problemBefore:
      'Em uma queda prolongada do SRVSIPLANIA, qualificacao_fila e qualificacao_dossie paravam completamente (tela vazia), mesmo com SRVSQL\\WEBRI, SRVFILES e Supabase 100% saudáveis. Além disso, os dossiês eram buscados apenas pelo recepcao_processos.id interno do PostgreSQL do SiplanIA, dificultando continuidade se o servidor fosse reinstalado do zero.',
    solutionApplied:
      '1) Criado fiorix-connector/src/db/webri-contingencia-readonly.ts (IDs sintéticos 1_000_000_000 + protocolo, fila e dossiê 100% Read-Only em SRVSQL\\WEBRI com WITH (NOLOCK) + varredura segura de PDFs originais em SRVFILES\\TITULOS-VISUALIZA e TITULOS_ONLINE + leitura de minutas em tblWRIVersoesExtratos + busca reversa por matrícula). 2) Failover automático (Circuit Breaker) e manual (siplaniaMode: AUTO | WEBRI_ONLY) integrado em document-worker.ts. 3) Chave manual instantânea em /sistema/operacoes (fiorix_tenant_connector_settings.siplania_contingency_mode, auditada). 4) Reconciliação automática de dossiês por numeroProtocolo (findOrReconcileDossieFiorix) em dossie-fiorix, anotacoes, gate, exportar-docx, exportar-rtf e fila. 5) Enriquecimento de titulares/ônus/filiações em /api/qualificacao-registral/dossie via Backup Storage Opção 1 (fiorix-lv2-ocr-backup) e banner âmbar de Modo Contingência na MesaQualificacaoClient.tsx. 6) Publicada release OTA v2.6.54 (SHA-256: 0e17162d31bb54430611e8a934ed75b395086b2f1af1311e64bb234ab96c5d27 · 6.453 KB / 1.286 KB gzip).',
    metricBefore:
      'SRVSIPLANIA offline -> Mesa de Qualificação 100% indisponível (0 protocolos, nenhum dossiê abre)',
    metricAfter:
      'SRVSIPLANIA offline (validação ao vivo): Fila 40 protocolos em 39 ms · Busca por Mat. 42212 em 30 ms ([652771]) · Dossiê 652771 em 30 ms (Mat. 42212 + 9 PDFs + TRASLADO principal + 4 atos) · US$ 0,00/mês extras',
    impactBadge: 'Zero-Parada · 30–39 ms · OTA v2.6.54',
    technicalDetails:
      'Validação ao vivo read-only em 23/12/2026 sem tocar no SRVSIPLANIA: listarFilaContingenciaWebriReadOnly(40) = 39 ms (top1=654417); busca por 42212 = 30 ms (["652771"]); consultarDossieContingenciaWebriReadOnly(652771) = 30 ms (id=1000652771, mats=["42212(webri_contingencia)"], qtdDocs=9, docPrincipal="TRASLADO_P_56389682.pdf", qtdAtos=4).',
    commandsSnippet: `-- Alteração idempotente de coluna no Supabase FIORIX (aplicada via ensureConnectorHaSchema):
ALTER TABLE public.fiorix_tenant_connector_settings
  ADD COLUMN IF NOT EXISTS siplania_contingency_mode TEXT NOT NULL DEFAULT 'AUTO';
-- Zero alterações ou novos GRANTs em SRVSQL, SRVFILES ou SRVSIPLANIA.`,
    rollbackPlan:
      'Alternar Modo SiplanIA para "SiplanIA Auto" em /sistema/operacoes ou reverter target_version para v2.6.53; zero alterações estruturais em SRVSQL/SRVFILES/SRVSIPLANIA.',
    authorName: 'Henrique C. F. Gama + Antigravity',
    updatedAtIso: '2026-12-23T13:01:00.000Z',
  },
  {
    id: 'imp-2026-12-23-srvsiplania-backup-lv2-storage-circuit-breaker-v2653',
    source: 'OFICIAL_CODIGO',
    server: 'SRVSIPLANIA',
    category: 'ALTA_DISPONIBILIDADE',
    status: 'ATIVO',
    title:
      'OTA v2.6.53: Circuit Breaker Real (60 s) + Redundância Noturna OCR LV2 no Supabase Storage Privado (Opção 1 · US$ 0,00/mês)',
    implementedAt: '2026-12-23',
    connectorVersion: 'v2.6.53',
    summarySimple:
      'Implementamos a primeira entrega de prevenção contra desastres no SRVSIPLANIA (10.0.0.6). Agora o FIORIX (1) desvia em menos de 1 ms quando o SRVSIPLANIA cair graças ao Circuit Breaker real de 60 segundos, (2) copia todas as madrugadas (02:30 BRT, fora do expediente) o texto OCR puro e o Gêmeo Digital das 270 mil matrículas do Livro 2 em blocos compactados para um bucket privado do Supabase Storage sem custo adicional (US$ 0,00/mês), e (3) já deixa toda a estrutura pronta para ativar busca full-text no Postgres (Opção 2) no futuro sem retrabalho.',
    problemBefore:
      'O banco SRVSIPLANIA\\SiplanIA (20 GB, sendo 14 GB em matricula_pagina e 4,27 GB em matricula) não possuía cópia redundante externa dos textos OCR legíveis pelo FIORIX. Além disso, o cooldown de erro em siplania-readonly.ts só abria dentro do catch de new Pool(), fazendo cada chamada travar 2,8 s repetidamente em uma queda real do servidor PostgreSQL.',
    solutionApplied:
      '1) Circuit Breaker real (60 s) em fiorix-connector/src/db/siplania-readonly.ts (registrarFalhaConexaoSiplanIa, isSiplanIaCircuitOpen, getSiplanIaCircuitStatus) acionado em todas as queries (incluindo siplania-qualificacao-readonly.ts) para erros de rede/53300/timeout. 2) Exportador read-only lv2-ocr-backup-exporter.ts (blocos de 1.000 matrículas em JSONL gzip v1, sem ocr_posicoes_json nem texto_corrido) + sincronizador noturno lv2-ocr-backup-sync.ts agendado às 02:30:10 BRT no scheduler.ts (janela segura 21:00–06:40 BRT, pausa de 500 ms entre blocos, retomada idempotente via manifesto). 3) Camada SaaS fiorix: bucket privado fiorix-lv2-ocr-backup (lv2-ocr-backup-storage.ts com LRU de 12 blocos), provider unificado lv2-ocr-provider.ts (storage_v1 hoje -> postgres_v2 futuro), rota M2M /api/v1/connector/lv2-ocr-backup (MACHINE_TOKEN) registrada no inventário de segurança. 4) Artefatos prontos (NÃO aplicados) para migração futura à Opção 2: prisma/optional-migrations/opcao2-lv2-ocr-postgres-fts.sql e scripts/migrate-lv2-ocr-storage-to-postgres.mjs. 5) Publicada release OTA v2.6.53 (SHA-256: 848471e8f8f3108430f2c1de536c29995fbf5564d744d0925fac42360194b072 · 6.435 KB / 1.282 KB gzip).',
    metricBefore:
      '0% de redundância externa do OCR LV2 · Cooldown inefetivo em erros de query (2,8 s/chamada em queda) · Sem contrato canônico para migração futura',
    metricAfter:
      'Bloco real 00042000 (1.000 mats / 3.905 págs): 15,11 MB bruto -> 2,67 MB gzip (taxa 0,177 · -82,3%) em 840 ms · Projeção total (~271 blocos): ~725 MB (~0,7% dos 100 GB inclusos no Pro = US$ 0,00/mês) · Circuit Breaker 60 s ativo',
    impactBadge: 'US$ 0,00/mês · OTA v2.6.53 · -82,3% gzip',
    technicalDetails:
      'Medição real read-only via scripts/run-lv2-ocr-backup-now.ts --dry-run --only-block=42000 em 23/12/2026: count=1000, paginas=3905, bytesRaw=15842289, bytesGzip=2804323, ratio=0.177, sha256=878dec12c8366e7bc4d0dcf74767628d00877cd00b6fa6129e61fb59600df4e5, duracaoMs=840. O contrato JSONL v1 contém numeroMatricula, qtdPaginas, updatedAt, sha256, textoCompleto, paginas[], titulares[], indisponibilidades[] e filiacoes[]. Carga inicial estimada em ~6–8 min na madrugada; sync diário incremental em ~5–20 s.',
    commandsSnippet: `# Medição read-only de 1 bloco (sem upload):
npx tsx scripts/run-lv2-ocr-backup-now.ts --dry-run --only-block=42000
# Carga inicial supervisionada (fora do expediente, 21:00–06:40 BRT):
# npx tsx scripts/run-lv2-ocr-backup-now.ts --max-blocks=271
# Migração futura opcional para Opção 2 (SOMENTE quando necessário):
# 1) Aplicar prisma/optional-migrations/opcao2-lv2-ocr-postgres-fts.sql
# 2) node scripts/migrate-lv2-ocr-storage-to-postgres.mjs <TENANT_ID>
# 3) LV2_OCR_CONTINGENCY_MODE=postgres_v2`,
    rollbackPlan:
      'Definir LV2_OCR_BACKUP_ENABLED=false no ambiente do conector (interrompe imediatamente o job noturno) ou reverter target_version para v2.6.52 em /sistema/operacoes; zero alterações foram feitas nas tabelas do SRVSIPLANIA ou no Disk Postgres do Supabase.',
    authorName: 'Henrique C. F. Gama + Antigravity',
    updatedAtIso: '2026-12-23T12:46:00.000Z',
  },
  {
    id: 'imp-2026-12-22-srvsql-descoberta-universal-matriculas-v2652',
    source: 'OFICIAL_CODIGO',
    server: 'SRVSQL',
    category: 'IA_OCR_PESQUISA',
    status: 'ATIVO',
    title:
      'OTA v2.6.52: Motor Universal em 4 Camadas para Descoberta e Saneamento de Matrículas LV2 (Todas as Prenotações)',
    implementedAt: '2026-12-22',
    connectorVersion: 'v2.6.52',
    summarySimple:
      'Publicamos a atualização OTA v2.6.52 do FIORIX Connector para eliminar casos como a prenotação 652771 (Matrícula 42212), onde o robô do SiplanIA deixava a lista de matrículas vazia ou lia o número truncado/errado por OCR. Agora o FIORIX cruza 4 fontes somente leitura em ordem de autoridade (WebRI oficial → SiplanIA saneado → SQL municipal SP → texto OCR/PDF validado no WebRI) em todas as prenotações, e ainda permite pesquisar na fila pelo número da matrícula.',
    problemBefore:
      'Na prenotação 652771, o robô do SiplanIA marcou o PDF de VVR (37_VALOR_VENAL_REFERENCIA_2026_56389823.pdf) como is_titulo = true, classificou a natureza como "Certidão" e leu apenas 1 página do traslado real, deixando recepcao_processo_matriculas vazio apesar da Matrícula 42212 (CNM 124594.2.0042212-53) já estar vinculada no SRVSQL\\WEBRI. Auditoria em produção revelou o mesmo problema em 451 de 500 protocolos abertos sem vínculo no SiplanIA (90,2%) — sendo 329 já concluídos pelo robô — além de 11 de 200 protocolos (5,5%) com matrículas truncadas/erradas no OCR (ex.: 654222: "59" vs "59341"; 654165: "29245" vs "28245"; 654166: "339, 311" vs "157219").',
    solutionApplied:
      '1) Criado fiorix-connector/src/db/matricula-discovery.ts (motor puro em 4 camadas): normalização segura (rejeita CNJ de 32 dígitos do RCPN, SQL/CPF/CNPJ), extração estruturada, extração SQL SP (11 dígitos), parser textual de matrículas do 7º RI/SP (com proteção contra outro cartório/UF, CNM != 124594, registro anterior e sem descartar tabelião de outra cidade de SP como Santo André) e conciliação com saneamento de truncamento, distância de Hamming = 1 e números curtos sem Gêmeo real. 2) Adicionados 4 helpers 100% Read-Only em webri-contraditorio-readonly.ts (tblWRITitulosReal + tblWRIAtosTitulos + tblWRIImovel com trava anti-área-maior 1..3 mats + existência em tblWRIReal + busca reversa de protocolos por matrícula) e query paralela matriculasWebri em consultarSituacaoLoteWebriReadOnly (zero novos GRANTs). 3) Integrado em siplania-qualificacao-readonly.ts e document-worker.ts (incluindo fallback seguro de leitura direta de PDF de título <= 15 MB no SRVFILES quando OCR <= 2 págs e busca reversa por matrícula na fila). 4) App web fiorix atualizado: Painel 1 prioriza traslado/escritura quando is_titulo for documento fiscal auxiliar; Painel 2 mescla matrículas do WebRI ao vivo, abre o .KEN automaticamente e mostra a origem de cada matrícula; pre-analise-server.ts consulta WebRI mesmo com lista inicial vazia. 5) Publicada release OTA v2.6.52 (SHA-256: 3c57a39874a1226582347e3dd2578d90dd34c2a9975972632d67e7da827f8d74 · 6.417 KB / 1.278 KB gzip).',
    metricBefore:
      '451/500 protocolos abertos sem matrícula no SiplanIA (incluindo 652771 / Mat. 42212) · 11/200 protocolos com OCR truncado ou errado (ex.: 59, 54, 14504, 29245, 339, 311) · Painel 1 abria PDF de VVR na 652771',
    metricAfter:
      '7/7 casos reais validados ao vivo (100%): 652771 -> [42212] (142 ms), 654222 -> [59341] (37 ms, descartou 59), 654166 -> [157219] (40 ms, descartou 339/311), 654179 -> [238595, 238616] (50 ms), 654288 -> [65628 via SQL] (207 ms), 654228 Cuiabá/MT -> [] (29 ms), 653971 Aparecida/SP -> [] (20 ms) · Lote 100 protos em 28 ms',
    impactBadge: 'OTA v2.6.52 · 451/500 Recuperados · 0 Novos GRANTs',
    technicalDetails:
      'Validação ao vivo contra SRVSQL\\WEBRI e SRVSIPLANIA\\SiplanIA em 22/12/2026 (100% somente leitura, READ UNCOMMITTED, WITH (NOLOCK), LOCK_TIMEOUT 2000). Regra anti-falso-positivo validada com CNM de outro cartório (063792.2.0035891-44 em Cuiabá/MT), erro de OCR sem "de" ("Registro Imóveis de Aparecida - SP") e exame_matricula_referencia vazio (total_atos=0, ultimo_ato_sequencia=null). Pacote OTA publicado em fiorix/src/lib/connector/release-artifact/manifest.json.',
    commandsSnippet: `-- Camada 1 (WebRI oficial em lote para 100 protocolos, ~28 ms):
SET NOCOUNT ON; SET TRANSACTION ISOLATION LEVEL READ UNCOMMITTED; SET LOCK_TIMEOUT 2000;
SELECT DISTINCT tr.FK_tblWRIRecepcaoRecepcao AS protocolo, r.PK_Num_Livro AS matricula
FROM dbo.tblWRITitulosReal tr WITH (NOLOCK)
INNER JOIN dbo.tblWRIReal r WITH (NOLOCK) ON r.PK_Id = tr.FK_tblWRIReal_Id
WHERE tr.FK_tblWRIRecepcaoFlagRecepcao = 1
  AND tr.FK_tblWRIRecepcaoRecepcao IN (@P0, ...)
  AND r.FK_tblWRILivro_Id = 2 AND r.PK_Num_Livro > 0
UNION
SELECT DISTINCT at.FK_tblWRIRecepcaoRecepcao AS protocolo, r.PK_Num_Livro AS matricula
FROM dbo.tblWRIAtosTitulos at WITH (NOLOCK)
INNER JOIN dbo.tblWRIAtos a WITH (NOLOCK) ON a.PK_Id = at.FK_tblWRIAtos_Id
INNER JOIN dbo.tblWRIReal r WITH (NOLOCK) ON r.PK_Id = a.FK_tblWRIReal_Id
WHERE at.FK_tblWRIRecepcaoFlagRecepcao = 1
  AND at.FK_tblWRIRecepcaoRecepcao IN (@P0, ...)
  AND r.FK_tblWRILivro_Id = 2 AND r.PK_Num_Livro > 0;
-- Camada 3 (SQL municipal SP -> tblWRIImovel, aceita somente 1..3 mats por SQL):
-- SELECT DISTINCT ..., r.PK_Num_Livro FROM dbo.tblWRIImovel i WITH (NOLOCK)
-- INNER JOIN dbo.tblWRIReal r WITH (NOLOCK) ON r.FK_tblWRIImovelBase_Id = i.FK_tblWRIImovelBase_Id
-- WHERE i.Contribuinte IN (@S0, ...) AND r.FK_tblWRILivro_Id = 2 AND r.LivroEncerradoData IS NULL;`,
    rollbackPlan:
      'Reverter o commit da release v2.6.52 em fiorix/src/lib/connector/release-artifact/ (voltando target_version para v2.6.51) e no repositório fiorix-connector; zero alterações estruturais ou de permissão foram aplicadas no SRVSQL, SRVFILES ou SRVSIPLANIA.',
    authorName: 'Henrique C. F. Gama + Antigravity',
    updatedAtIso: '2026-12-22T21:40:00.000Z',
  },
  {
    id: 'imp-2026-12-22-srvsql-filtro-minutas-nao-registradas-tblwriatos',
    source: 'OFICIAL_CODIGO',
    server: 'SRVSQL',
    category: 'IA_OCR_PESQUISA',
    status: 'ATIVO',
    title:
      'OTA v2.6.51: Filtro de Minutas Sem Registro + Detecção ao Vivo de "Qualificado / Aguardando Complemento de Depósito" no SRVSQL\\WEBRI',
    implementedAt: '2026-12-22',
    connectorVersion: 'v2.6.51',
    summarySimple:
      'Publicamos a atualização OTA v2.6.51 do FIORIX Connector e o Motor v7 da Mesa de Qualificação Registral. Agora o FIORIX (1) não aciona mais falso alerta vermelho quando há apenas uma minuta em digitação sem registro no Editor WebRI (ex.: Prot. 652756, R. 06 S/Registro), (2) identifica automaticamente e em tempo real quando o protocolo já foi qualificado e aguarda complemento de depósito/pagamento (mostrando custas, saldo em depósito e valor pendente), (3) exibe a trilha de tarefas do WebRI quando sincronizada no BI, e (4) corrige o falso indício de Alienação Fiduciária em contratos SEM FINANCIAMENTO com FGTS.',
    problemBefore:
      'O conector em produção ainda rodava v2.6.50, fazendo a Query 3 de dbo.tblWRIAtos considerar minutas sem DataAto como "novo ato registrado" (alerta vermelho falso no Prot. 652756, Mat. 247572). Além disso, o card "WebRI ao Vivo" exibia apenas "Protocolo: ABERTO", ocultando que o 652756 já possuía minuta R. 06 lavrada com custas de R$ 2.001,17 e depósito de R$ 80,14 (complemento pendente de R$ 1.921,03). No Redator de Atos, o regex amplo "financiamento.*garantia" gerava falso R. 07 Alienação fiduciária em contrato SEM FINANCIAMENTO com FGTS.',
    solutionApplied:
      '1) Release OTA v2.6.51 do fiorix-connector (SHA-256: 1956491196bc90c8e7de03c784b48b0b1e1faa7417b8e8e1d5e80c7c6b0e672f · 6.382 KB / 1.270 KB gzip): filtro AND a.DataAto IS NOT NULL AND a.DataAto > \'1901-12-31\' na Query 3 + leitura read-only das colunas financeiras em tblWRIRecepcao (VlrTotalDeposito, VlrCredito, Saldo, VlrTotCustas, EnviarCustasArisp, DtExpiraPgto) + Query 5 somente leitura em tblWRIAtosTitulos/tblWRIAtos/tblWRIVersoesExtratos (também corrigindo REGISTRADO quando tblWRITitulos.QtdAtos=0 mas há ato registrado real em tblWRIAtos, casos 600237/626601) + consulta em lote consultarSituacaoLoteWebriReadOnly no job qualificacao_fila para TODAS as prenotações (44 ms para 100 protocolos, 81 ms para 500 protocolos, zero novos GRANTs). 2) Normalizador webri-contraditorio-normalizer.ts (mesclarResumoWebriNaFila + defesa contra v2.6.50 + higiene sem "#") + enriquecimento de public.fiorix_tarefas_dados nas rotas /contraditorio-webri e /fila. 3) Motor v7 (pre-analise-engine.ts + exclusão automática na triagem em lote de protocolos já qualificados/registrados/devolvidos/encerrados no WebRI) + correção do regex de AF no redator-atos-engine.ts. 4) Abas operacionais ampliadas (Sem Qualificação, Aguard. Pagamento, Qualificados / Aprovados, Nota de Exigências, Encerrados WebRI), badges semânticos em todas as linhas (desktop e mobile) e banner imediato no topo da Análise do Protocolo.',
    metricBefore:
      'Prot. 652756: Alerta Crítico VERMELHO falso ("novo ato seq. 6") + "Protocolo: ABERTO" sem status de pagamento · Redator planejava R. 07 AF fantasma · Nas 500 prenotações abertas no SiplanIA, 51 já tinham status avançado no WebRI invisível na fila (10 aguard. complemento, 13 depósito coberto, 17 minuta em digitação, 8 registradas, 3 devolvidas)',
    metricAfter:
      'Prot. 652756 (191 ms ao vivo): Semáforo VERDE · AGUARDANDO_COMPLEMENTO_DEPOSITO (R$ 2.001,17 - R$ 80,14 = R$ 1.921,03) · Minuta Ato 06 S/Registro · Fila enriquecida em lote (44 ms / 100 protocolos; 81 ms / 500 protocolos) com todas as 51 prenotações corretamente classificadas · Controle 266368 (55 ms): VERMELHO preservado (ato real 11 em 14/12/2026)',
    impactBadge: 'OTA v2.6.51 · Zero Novos GRANTs · 100% Read-Only',
    technicalDetails:
      'Validação ao vivo contra SRVSQL\\WEBRI (22/12/2026): Prot. 652756 retornou webriOk=true, duracaoMs=191, semaforo=VERDE, novoAtoAposSiplania=false, enviarCustasArisp=true e 1 minuta (atoId=5429081, seqAto=6, v1). Controle negativo Mat. 266368 retornou duracaoMs=55, semaforo=VERMELHO, novoAtoAposSiplania=true (ato 11 em 2026-12-14). Pacote OTA publicado em fiorix/src/lib/connector/release-artifact/manifest.json.',
    commandsSnippet: `-- Query 3 (somente atos registrados) + Query 5 (minutas S/Registro do próprio protocolo) — SRVSQL\\WEBRI:
SET NOCOUNT ON; SET TRANSACTION ISOLATION LEVEL READ UNCOMMITTED; SET LOCK_TIMEOUT 2000;
-- Query 3: AND a.DataAto IS NOT NULL AND a.DataAto > '1901-12-31'
-- Query 5:
SELECT TOP (25) a.PK_Id, r.PK_Num_Livro, a.PK_SeqAto, a.CompleAto,
  a.DataDigitacao, a.Impresso, ISNULL(a.ValorTotAtoTotal, 0) AS valorAtoTotal,
  v.Versao, v.Data
FROM dbo.tblWRIAtosTitulos at WITH (NOLOCK)
INNER JOIN dbo.tblWRIAtos a WITH (NOLOCK) ON a.PK_Id = at.FK_tblWRIAtos_Id
INNER JOIN dbo.tblWRIReal r WITH (NOLOCK) ON r.PK_Id = a.FK_tblWRIReal_Id
OUTER APPLY (
  SELECT TOP (1) ve.Versao, ve.Data
  FROM dbo.tblWRIVersoesExtratos ve WITH (NOLOCK)
  WHERE ve.FK_tblWRIAtos_Id = a.PK_Id
  ORDER BY ve.Versao DESC, ve.PK_Id DESC
) v
WHERE at.FK_tblWRIRecepcaoFlagRecepcao = 1
  AND at.FK_tblWRIRecepcaoRecepcao = @Proto
  AND (a.DataAto IS NULL OR a.DataAto <= '1901-12-31');`,
    rollbackPlan:
      'Reverter o commit da release v2.6.51 em fiorix/src/lib/connector/release-artifact/ (restaurando v2.6.50) e no webri-contraditorio-readonly.ts; nenhuma alteração estrutural ou de permissão foi aplicada no SRVSQL.',
    authorName: 'Henrique C. F. Gama + Antigravity',
    updatedAtIso: '2026-12-22T20:35:00.000Z',
  },
  {
    id: 'imp-2026-12-22-srvsql-grant-select-versoes-extratos-textos',
    source: 'OFICIAL_CODIGO',
    server: 'SRVSQL',
    category: 'IA_OCR_PESQUISA',
    status: 'ATIVO',
    title:
      'Liberação Read-Only (GRANT SELECT) em tblWRIVersoesExtratos, tblWRITextos e tblWRITextosBasicos no SRVSQL\\WEBRI',
    implementedAt: '2026-12-22',
    connectorVersion: 'v2.6.50',
    summarySimple:
      'Liberamos acesso estritamente somente leitura ao login [fiorix_connector] nas 3 tabelas de versões de extratos e modelos oficiais de texto do Editor WebRI. Assim, o FIORIX passa a poder consultar os textos finais revisados e registrados pelos escreventes do 7º RI para conferência e evolução contínua da Mesa de Qualificação Registral, sem nenhum risco de alteração ou exclusão no banco.',
    problemBefore:
      'O login [fiorix_connector] tinha canSelect = 0 em dbo.tblWRIVersoesExtratos, dbo.tblWRITextos e dbo.tblWRITextosBasicos, impedindo a leitura das versões finais redigidas no Editor WebRI para aprendizado contínuo e preenchimento quando o robô SiplanIA gerava template vazio.',
    solutionApplied:
      '1) Executado GRANT SELECT pontual no banco WEBRI do SRVSQL (10.0.0.25) para [fiorix_connector] exclusivamente nas tabelas dbo.tblWRIVersoesExtratos, dbo.tblWRITextos e dbo.tblWRITextosBasicos (nenhuma permissão de INSERT, UPDATE, DELETE ou EXECUTE concedida). 2) Verificação ao vivo via HAS_PERMS_BY_NAME confirmou SELECT=1 e INSERT=0, UPDATE=0, DELETE=0 nas 3 tabelas.',
    metricBefore:
      'canSelect = 0 em tblWRIVersoesExtratos, tblWRITextos e tblWRITextosBasicos · Sem leitura das versões finais redigidas no Editor WebRI',
    metricAfter:
      'canSelect = 1 (INSERT/UPDATE/DELETE = 0) · 1.050.051 versões de extratos + 69 textos oficiais + 42 textos básicos acessíveis em Read-Only',
    impactBadge: '1,05M Atos Reais · 100% Read-Only',
    technicalDetails:
      'Auditoria imediata via sys.dm_db_partition_stats e INFORMATION_SCHEMA.COLUMNS em 22/12/2026 confirmou: dbo.tblWRIVersoesExtratos (~1.050.051 linhas; colunas PK_Id, FK_tblWRIAtos_Id, Versao, Data, FK_tblWRIUsuarios_Confere/Verifica/Registra, TextoPuro_NVARCHAR, TextoHTML), dbo.tblWRITextos (~69 linhas) e dbo.tblWRITextosBasicos (~42 linhas). Toda leitura futura pelo conector deve manter READ UNCOMMITTED, WITH (NOLOCK) e LOCK_TIMEOUT 2000.',
    commandsSnippet: `USE [WEBRI];
GO
GRANT SELECT ON dbo.tblWRIVersoesExtratos TO [fiorix_connector];
GRANT SELECT ON dbo.tblWRITextos          TO [fiorix_connector];
GRANT SELECT ON dbo.tblWRITextosBasicos   TO [fiorix_connector];
GO
-- Validação HAS_PERMS_BY_NAME (22/12/2026): SELECT=1, INSERT=0, UPDATE=0, DELETE=0 nas 3 tabelas.`,
    rollbackPlan:
      'Executar REVOKE SELECT ON dbo.tblWRIVersoesExtratos, dbo.tblWRITextos e dbo.tblWRITextosBasicos FROM [fiorix_connector] no banco WEBRI do SRVSQL; operação instantânea e sem impacto no WebRI.',
    authorName: 'Henrique C. F. Gama + Antigravity',
    updatedAtIso: '2026-12-22T12:41:00.000Z',
  },
  {
    id: 'imp-2026-12-21-srvsiplania-cpf-titulares-matriculajson-v2650',
    source: 'OFICIAL_CODIGO',
    server: 'SRVSIPLANIA',
    category: 'IA_OCR_PESQUISA',
    status: 'ATIVO',
    title:
      'Recuperação Read-Only de CPF/CNPJ Completos dos Titulares em public.matriculajson — OTA v2.6.50',
    implementedAt: '2026-12-21',
    connectorVersion: 'v2.6.50',
    summarySimple:
      'Corrigimos a ausência do CPF/CNPJ dos proprietários da matrícula na Mesa de Qualificação Registral. O CPF sempre existiu na matrícula (ex.: R. 03 da Matrícula 144.277), mas o resumo do SiplanIA gravava apenas o RG. Agora o FIORIX busca automaticamente o CPF/CNPJ completo direto da análise estruturada do SiplanIA (somente leitura) e exibe na lista de Titulares.',
    problemBefore:
      'A tabela resumida public.titularidade_matricula_json do SiplanIA armazenava apenas o primeiro documento encontrado (ex.: RG 236357700 da Fabiana e RG 185826684 do Eduardo no R. 03 da Mat. 144.277), descartando CPF/MF e CNPJ/MF (ou deixando em branco, como na Mat. 266.369), o que gerava falso alerta de continuidade e ocultava o CPF na tela.',
    solutionApplied:
      '1) Estendido fiorix-connector/src/db/siplania-qualificacao-readonly.ts (v2.6.50) para incluir matriculajson_id na leitura de titularidade_matricula_json e executar consulta complementar compacta JSONB em public.matriculajson (apenas AnaliseMatricula.Proprietarios[].Pessoas[] Nome + Documentos[{Tipo, Numero}], sem bounding boxes) somente quando algum titular não trouxer CPF/CNPJ, promovendo CNPJ > CPF > RG e preservando todos os documentos em documentos[]. 2) Motor de pré-análise do FIORIX elevado para PRE_ANALISE_MOTOR_VERSAO = 3, comparando todos os documentos do titular (CPF/CNPJ exato como prioridade #1). 3) MesaQualificacaoClient.tsx atualizada para exibir CPF/CNPJ formatado (e RG secundário) diretamente nos cards de Titulares. 4) Publicada release OTA fiorix-connector v2.6.50 (SHA-256 9b005d95290320f6f335f1931c6ce169935954565b611e3facd74baea08d8235, 1.268 KB gzip).',
    metricBefore:
      'Apenas RG (ou vazio) na maioria dos titulares de titularidade_matricula_json · CPF/CNPJ reais da matrícula omitidos',
    metricAfter:
      '100% dos CPFs/CNPJs extraídos em public.matriculajson recuperados (~30 ms/matrícula, ~500 bytes, 0 novos GRANTs, 100% Read-Only)',
    impactBadge: 'CPF/CNPJ Completo · ~30 ms · Read-Only',
    technicalDetails:
      'A consulta complementar em public.matriculajson filtra por id = ANY($1::int[]) com LIMIT 20 e extrai no próprio PostgreSQL via jsonb_array_elements apenas Nome e Documentos[{Tipo, Numero}], evitando trafegar dezenas de KB de caixas OCR (Localizacoes). Degradação graciosa: se a query complementar falhar, o dossiê preserva intactos os dados de titularidade_matricula_json.',
    commandsSnippet: `-- Consulta read-only complementar executada apenas quando algum titular não possui CPF/CNPJ (fiorix_reader):
-- SELECT mj.id AS matriculajson_id, jsonb_agg(jsonb_build_object('nome', p->>'Nome', 'documentos', ...)) AS pessoas_docs
-- FROM public.matriculajson mj
-- CROSS JOIN LATERAL jsonb_array_elements(COALESCE(mj.analise_estruturada_json::jsonb -> 'AnaliseMatricula' -> 'Proprietarios', '[]'::jsonb)) prop
-- CROSS JOIN LATERAL jsonb_array_elements(COALESCE(prop->'Pessoas', '[]'::jsonb)) p
-- WHERE mj.id = ANY($1::int[]) GROUP BY mj.id LIMIT 20;
-- Release OTA: fiorix-connector v2.6.50 (SHA-256 9b005d95290320f6f335f1931c6ce169935954565b611e3facd74baea08d8235)`,
    rollbackPlan:
      'Reverter target_version do FIORIX Connector para v2.6.49 na Central de Operações (/sistema/operacoes); nenhuma alteração de banco, índice, serviço Windows, firewall ou GRANT foi realizada no SRVSIPLANIA ou SRVFILES.',
    authorName: 'Henrique C. F. Gama + Antigravity',
    updatedAtIso: '2026-12-21T22:55:51.517Z',
  },
  {
    id: 'imp-2026-12-21-srvsiplania-diagnostico-erro-robo-v2649',
    source: 'OFICIAL_CODIGO',
    server: 'SRVSIPLANIA',
    category: 'IA_OCR_PESQUISA',
    status: 'ATIVO',
    title:
      'Diagnóstico Read-Only de Falhas do Robô SiplanIA (robo_falha_processamento / robo_processo_etapa) — OTA v2.6.49',
    implementedAt: '2026-12-21',
    connectorVersion: 'v2.6.49',
    summarySimple:
      'Sempre que um protocolo aparecer como "Erro no robô" na Mesa de Qualificação Registral, o FIORIX agora mostra na própria linha, no tooltip e no topo do Estúdio qual etapa exata falhou e o motivo registrado pelo SiplanIA — sem precisar abrir o banco de dados.',
    problemBefore:
      'A fila exibia apenas o selo genérico "Erro no robô" (ex.: protocolo #654182). Para descobrir se foi timeout de 22 min na etapa ATOS_REGISTRO ou falha de leitura de arquivo, era necessário consultar manualmente o PostgreSQL do SRVSIPLANIA.',
    solutionApplied:
      '1) Adaptador fiorix-connector/src/db/siplania-qualificacao-readonly.ts estendido com enriquecerFalhasRoboSiplanIa() em modo 100% somente leitura (fiorix_reader, default_transaction_read_only=on, zero novos GRANTs) lendo public.robo_falha_processamento e public.robo_processo_etapa apenas para IDs com robo_status em erro/falha (zero queries extras quando a fila está saudável), com degradação graciosa via Promise.allSettled. 2) Publicada release OTA fiorix-connector v2.6.49 (SHA-256 95eec6757dc384ade75f704c36c282f2aa85480b3b471a406f6e1ac5f578614d, 1.266 KB gzip). 3) UI em MesaQualificacaoClient.tsx atualizada com bloco compacto/tooltip na tabela Desktop, bloco informativo nos cards Mobile e banner de diagnóstico com orientação no Estúdio.',
    metricBefore:
      'Selo genérico "Erro no robô" sem indicação de etapa ou motivo · Diagnóstico manual no PostgreSQL',
    metricAfter:
      'Etapa e motivo exatos em ~3 ms (0 queries extras sem erro · 0 novos GRANTs · 100% Read-Only)',
    impactBadge: 'Diagnóstico Instantâneo · 3 ms · Read-Only',
    technicalDetails:
      'Consulta indexada via recepcao_processo_id = ANY($1::bigint[]) em robo_falha_processamento (532 registros medidos em 3 ms) e robo_processo_etapa (índice único uq_robo_processo_etapa). Combina a etapa macro (ex.: EXAME_E_ATOS) com a etapa específica que falhou (ex.: ATOS_REGISTRO), duração vs limite, tentativas e mensagem integral.',
    commandsSnippet: `-- Consultas read-only executadas somente quando há protocolo com erro (fiorix_reader):
-- SELECT DISTINCT ON (recepcao_processo_id) ... FROM public.robo_falha_processamento
--   WHERE recepcao_processo_id = ANY($1::bigint[]) ORDER BY recepcao_processo_id, id DESC;
-- SELECT DISTINCT ON (recepcao_processo_id) ... FROM public.robo_processo_etapa
--   WHERE recepcao_processo_id = ANY($1::bigint[]) AND LOWER(COALESCE(status,'')) IN ('falha','erro');
-- Release OTA: fiorix-connector v2.6.49 (SHA-256 95eec6757dc384ade75f704c36c282f2aa85480b3b471a406f6e1ac5f578614d)`,
    rollbackPlan:
      'Reverter target_version do FIORIX Connector para v2.6.48 na Central de Operações (/sistema/operacoes); nenhuma alteração de banco, índice, serviço Windows, firewall ou GRANT foi realizada no SRVSIPLANIA ou SRVFILES.',
    authorName: 'Henrique C. F. Gama + Antigravity',
    updatedAtIso: '2026-12-21T20:01:30.000Z',
  },
  {
    id: 'imp-2026-12-21-srvsql-contraditorio-ao-vivo-v2648',
    source: 'OFICIAL_CODIGO',
    server: 'SRVSQL',
    category: 'IA_OCR_PESQUISA',
    status: 'ATIVO',
    title:
      'Sinal de Contraditório ao Vivo no SRVSQL\\WEBRI (100% Read-Only) e OTA fiorix-connector v2.6.48',
    implementedAt: '2026-12-21',
    connectorVersion: 'v2.6.48',
    summarySimple:
      'Eliminamos a janela cega de até 59 minutos entre as execuções horárias do robô do SiplanIA adicionando um semáforo ao vivo (Livre / Atenção / Alerta Crítico) direto na Mesa de Qualificação Registral, consultando o SRVSQL\\WEBRI em ~53 ms e em modo 100% somente leitura.',
    problemBefore:
      'O robô horário do SiplanIA atualiza contraditório, extrato e pré-qualificação de hora em hora. Entre um ciclo e outro, um protocolo concorrente prioritário (LRP arts. 186 e 191), um cancelamento/expiração, um bloqueio ou um novo ato na matrícula poderia passar despercebido até a próxima rodada.',
    solutionApplied:
      '1) Criado fiorix-connector/src/db/webri-contraditorio-readonly.ts (pool dedicado readOnlyIntent=true, READ UNCOMMITTED, LOCK_TIMEOUT 2000 ms, WITH (NOLOCK)) sobre as 6 tabelas já liberadas para [fiorix_connector] (tblWRIRecepcao, tblWRITipoPrenotacao, tblWRITitulos, tblWRITitulosReal, tblWRIReal e tblWRIAtos) — zero novos GRANTs, zero escrita, zero #temp. 2) Tratamento explícito de datas sentinela (1900-01-01 -> null), conversão de datetime do SQL Server para offset -03:00 (evitando desvio de 3h frente ao UTC do SiplanIA) e deduplicação de linhas múltiplas de tblWRITitulosReal. 3) Novo job qualificacao_contraditorio_webri plugado em document-worker.ts e release OTA fiorix-connector v2.6.48 (SHA-256 a78061dd88282cac3484615a82e8decb9235dc310508eb1e1c7eb261b7dba9b0, 1.265 KB gzip). 4) Rota POST /api/qualificacao-registral/contraditorio-webri (com detecção de Connector < v2.6.48) e card ao vivo na aba Contrad. + banner Atos/Gate.',
    metricBefore:
      'Janela cega de até 59 min entre ciclos do robô horário SiplanIA · Conferência manual de concorrência/sequência no WebRI',
    metricAfter:
      'Sinal ao vivo no SRVSQL\\WEBRI em ~53 ms via Index Seeks (0 novos GRANTs · 0 bloqueios · 6 testes unitários read-only)',
    impactBadge: 'Tempo Real · ~53 ms · Zero Locks',
    technicalDetails:
      'Latência real medida em produção (protocolo #654142 e matrículas 266433, 6223, 50481): 13 ms (protocolo) + 9 ms (matrículas/último ato) + 31 ms (concorrentes) = 53 ms total. Classifica automaticamente semáforo VERDE/AMARELO/VERMELHO, destacando protocolos anteriores prioritários, ingressos pós-robô SiplanIA e avanço na sequência de atos (tblWRIAtos). Não substitui a conferência humana de CNIB/Constrijud (Prov. CNJ 224/2026).',
    commandsSnippet: `-- Todas as queries do adaptador executam com cabeçalho obrigatório (sem segredos):
SET NOCOUNT ON;
SET TRANSACTION ISOLATION LEVEL READ UNCOMMITTED;
SET LOCK_TIMEOUT 2000;
-- Tabelas lidas (WITH (NOLOCK), zero DDL/GRANT novo):
-- dbo.tblWRIRecepcao, dbo.tblWRITipoPrenotacao, dbo.tblWRITitulos,
-- dbo.tblWRITitulosReal, dbo.tblWRIReal, dbo.tblWRIAtos
-- Release OTA: fiorix-connector v2.6.48 (SHA-256 a78061dd88282cac3484615a82e8decb9235dc310508eb1e1c7eb261b7dba9b0)`,
    rollbackPlan:
      'Reverter target_version do FIORIX Connector para v2.6.47 na Central de Operações (/sistema/operacoes); nenhuma alteração de banco, índice, serviço Windows, firewall ou GRANT foi realizada no SRVSQL ou no SRVFILES.',
    authorName: 'Henrique C. F. Gama + Antigravity',
    updatedAtIso: '2026-12-21T19:06:00.000Z',
  },
  {
    id: 'imp-2026-12-21-srvsiplania-adaptador-qualificacao-ro',
    source: 'OFICIAL_CODIGO',
    server: 'SRVSIPLANIA',
    category: 'IA_OCR_PESQUISA',
    status: 'ATIVO',
    title:
      'Mapeamento do Schema SiplanIA (482 tabelas) e Adaptador Read-Only de Qualificação Registral no fiorix-connector',
    implementedAt: '2026-12-21',
    connectorVersion: 'v2.6.47',
    summarySimple:
      'Mapeamos em modo 100% somente leitura as tabelas reais do robô horário do SiplanIA (OCR dos títulos, contraditório, extrato, exames IA, titularidade, indisponibilidades, atos e VVR) e publicamos a release OTA v2.6.47 do fiorix-connector para alimentar a Mesa de Qualificação Registral sem duplicar OCR nem exigir novo GRANT do DBA.',
    problemBefore:
      'O FIORIX lia apenas public.matricula e public.matricula_pagina (LV2) no SRVSIPLANIA, sem reaproveitar o OCR dos títulos escaneados/ONR nem as saídas do robô horário (contraditório, extrato, pré-qualificação, titularidade e indisponibilidades já estruturadas).',
    solutionApplied:
      '1) Diagnóstico read-only via catálogos do PostgreSQL 18 (10.0.0.6/SiplanIA) confirmou que a role fiorix_reader já integra pg_read_all_data e pg_read_all_stats (zero DDL/GRANT necessário) e identificou 22 tabelas indexadas principais (incluindo pagina_documento_ocr com posicoes_json, recepcao_processos, contraditorio_gravacao_webri, historico_exames, titularidade/indisponibilidade/filiacao_matricula_json e vvr_resultados). 2) Criado fiorix-connector/src/db/siplania-qualificacao-readonly.ts com validação zod, paginação indexada, cursor incremental (OK/OK_EMPTY), degradação graciosa por subconsulta e exclusão explícita de colunas base64_* pesadas, plugado ao document-worker.ts pelos 3 jobs read-only qualificacao_fila, qualificacao_dossie e qualificacao_documento_ocr. 3) Publicado pacote OTA fiorix-connector v2.6.47 (SHA-256 0c894735fcefbe2458cbbdfa843c2992d9cebda58193d80462a7d5f02bbeb876) junto à fatia vertical /qualificacao-registral no FIORIX (APIs GET protegidas com bloqueio LGPD para RH/VISITANTE, Radar Normativo real, leitores PDF/OCR + LV2 e trava de outorga registral separada de ADMIN/MASTER) e ao schema DDL isolado fiorix_ia (PostgreSQL + pgvector).',
    metricBefore:
      'Acesso limitado a 2 tabelas LV2 · Sem reaproveitamento do OCR de títulos, contraditório ou pré-qualificação horária',
    metricAfter:
      '22 tabelas mapeadas com leitura indexada, zero base64, zero escrita e degradação graciosa validada por 6 testes unitários',
    impactBadge: 'Read-Only · Zero Retrabalho OCR',
    technicalDetails:
      'O adaptador reutiliza getSiplaniaReadOnlyPool() (max=3, default_transaction_read_only=on, statement_timeout=10000 ms, lock_timeout=2000 ms) e parseSiplaniaOcrPosicoesJson(). Nenhum dado pessoal ou credencial é gravado em código ou logs. Nenhuma extensão vetorial (pgvector) foi instalada no SRVSIPLANIA; a base vetorial viverá exclusivamente no banco dedicado fiorix_ia.',
    commandsSnippet: `-- Pool read-only existente no fiorix-connector (sem credenciais no código):
-- host=10.0.0.6 port=5432 db=SiplanIA user=fiorix_reader
-- options='-c default_transaction_read_only=on' statement_timeout=10000ms lock_timeout=2000ms
-- Diagnóstico: fiorix-connector/sql/diagnostico_siplania_robo_readonly.sql
-- Adaptador:   fiorix-connector/src/db/siplania-qualificacao-readonly.ts`,
    rollbackPlan:
      'Reverter target_version do conector para v2.6.46 via Central de Operações (/sistema/operacoes) e, se desejado, reverter o commit no repositório fiorix-connector/fiorix; nenhuma alteração de banco, serviço Windows, firewall ou GRANT foi realizada no SRVSIPLANIA.',
    authorName: 'Henrique C. F. Gama + Antigravity',
    updatedAtIso: '2026-12-21T16:22:00.000Z',
  },
  {
    id: 'imp-2026-12-19-srvfiles-disco-d-limiar-50gb',
    source: 'OFICIAL_CODIGO',
    server: 'SRVFILES',
    category: 'OBSERVABILIDADE',
    status: 'ATIVO',
    title: 'Calibração do Alerta Preventivo de Espaço Livre em SRVFILES (D:) para <= 50,5 GB',
    implementedAt: '2026-12-19',
    connectorVersion: 'v2.6.46',
    summarySimple:
      'Ajustamos o gatilho de atenção preventiva do volume D: (2 TB) no SRVFILES para disparar apenas quando restarem 50,5 GB livres ou menos (mantendo o alerta crítico abaixo de 20 GB livres). Antes, a regra percentual geral de 18% acionava atenção preventiva prematura mesmo com 358,5 GB disponíveis.',
    problemBefore:
      'Com a regra percentual padrão (warnFreePct: 18% e critFreePct: 10%), o volume D: de 2.000 GB do SRVFILES passou a exibir "Atenção preventiva em SRVFILES (D:): 358,5 GB livres (17.9%). Planejar limpeza ou expansão." — gerando alerta operacional mesmo com mais de 350 GB disponíveis e risco de falso crítico abaixo de 200 GB (10%).',
    solutionApplied:
      'Adicionado suporte a regras específicas por volume (perMountPoint) em evaluateVolumesList (src/lib/infra-briefing/engine.ts), normalizando D: e D:\\. Para SRVFILES (D:), o override define warnFreeGb: 50.5 e critFreeGb: 20 (sem percentual), mantendo inalteradas as regras de C:, E:, G: do SRVFILES e dos volumes de SRVSQL e SRVSIPLANIA.',
    metricBefore: 'SRVFILES (D:) em Atenção Preventiva com 358,5 GB livres (17,9% < 18%)',
    metricAfter:
      'SRVFILES (D:) Saudável com 358,5 GB livres · Atenção Preventiva calibrada para <= 50,5 GB livres (Crítico < 20 GB)',
    impactBadge: 'Limiar D: <= 50,5 GB',
    technicalDetails:
      'O motor src/lib/infra-briefing/engine.ts avalia os volumes do SRVFILES em tempo real a partir da telemetria em infra_briefing_live_state. Com o override por mountPoint, SRVFILES (D:) retorna HEALTHY acima de 50,5 GB, WARNING em <= 50,5 GB (até 20 GB) e CRITICAL abaixo de 20 GB — refletindo imediatamente no Briefing Matinal (/sistema/briefing-matinal) e no card de Infraestrutura da Minha Mesa (/dashboard).',
    commandsSnippet: `// src/lib/infra-briefing/engine.ts (evaluateVolumesList para SRVFILES)
srvfiles.volumes = evaluateVolumesList(rawFiles.volumes || [], previousBriefing?.srvfiles.volumes, {
  warnFreePct: 18,
  critFreePct: 10,
  critFreeGb: 20,
  perMountPoint: {
    'D:': {
      warnFreeGb: 50.5,
      critFreeGb: 20,
    },
  },
});`,
    rollbackPlan:
      'Remover o bloco perMountPoint[\'D:\'] na chamada de evaluateVolumesList do SRVFILES em src/lib/infra-briefing/engine.ts para retornar à regra percentual geral (18% WARNING / 10% CRITICAL).',
    authorName: 'Henrique C. F. Gama + Antigravity',
    updatedAtIso: '2026-12-19T22:50:00.000Z',
  },
  {
    id: 'imp-2026-12-18-srvsql-pbi-gateway-desabilitado',
    source: 'OFICIAL_CODIGO',
    server: 'SRVSQL',
    category: 'PERFORMANCE',
    status: 'MONITORANDO',
    title:
      'Suspensão e Reativação Controlada (19:05–06:55) do On-premises Data Gateway (Power BI / Painel de Indicadores Siplan) no SRVSQL por Travamentos do SQL Server',
    implementedAt: '2026-12-18',
    connectorVersion: null,
    summarySimple:
      'O Gateway do Power BI usado pelo Painel de Indicadores da Siplan roda dentro do próprio servidor de banco (SRVSQL) e, durante o expediente, disparava dezenas de consultas pesadas ao mesmo tempo, travando o SQL Server e o atendimento. Primeiro limitamos o Gateway ao período noturno (15/12) e, em 18/12/2026, desabilitamos temporariamente o serviço e suas tarefas automáticas, informando formalmente a Siplan das condições para religar com segurança. Após a Siplan aceitar as condições, o Gateway foi reativado no mesmo dia somente na janela noturna controlada (19:05–06:55) e segue em monitoramento.',
    problemBefore:
      'Em 14/12/2026 o SRVSQL atingiu 93% de CPU das 08:26 às 08:52 (PLE 467 s e bloqueios LCK_M_IX no WEBRI) e 99%–100% das 14:16 às 14:42 (38 tarefas na fila), com cerca de 18 sessões simultâneas do Mashup Engine (CdsA) nas bases SPCM_EPP e WEBRI, cada uma reservando ~452 MB de memória. Em 15/12/2026, das 09:35 às 09:47, de 10 a 17 sessões do Gateway geraram uma cadeia de 12 bloqueios no WEBRI e timeout de 45 s na rotina de Tarefas do FIORIX. O Gateway usava o login da aplicação WebRI e a gestão dos agendamentos no Power BI Service é externa (Siplan), sem acesso do 7º RI.',
    solutionApplied:
      '1) 15/12/2026: PBIEgwService e OpdgUpdaterService passados para início Manual, com as tarefas SYSTEM FIORIX_PBIEgw_Ligar_Noite (19:05) e FIORIX_PBIEgw_Parar_Expediente (06:55) restringindo o Gateway ao período noturno. 2) 18/12/2026: após a Siplan solicitar a reconexão, os dois serviços foram colocados em Stopped/Disabled e as duas tarefas em Disabled (confirmado às 13:58 BRT), sem reiniciar SQL Server nem IIS. 3) Resposta formal à Siplan com as condições de reativação: janela 19:30–06:30 fora do backup 20:00–20:15, máximo de 2–3 consultas simultâneas, atualização incremental, login SQL dedicado somente leitura e, preferencialmente, Gateway fora do servidor de banco. 4) 18/12/2026, 17:07 BRT: com o aceite da Siplan (5 conjuntos de dados agendados após 21:00 e horários escalonados), serviços voltaram para início Manual e as tarefas foram reabilitadas, mantendo o Gateway ligado somente das 19:05 às 06:55. Pendências da Siplan: limite de 2–3 tabelas em paralelo por conjunto de dados, horários exatos, login dedicado e máquina dedicada.',
    metricBefore:
      'CPU SRVSQL 93%–100% em horário comercial (14/12) · ~18 sessões simultâneas do Gateway · cadeia de 12 bloqueios no WEBRI (15/12)',
    metricAfter:
      'Nenhum pico diurno de CPU ≥ 70% desde a contenção de 15/12 · Gateway ligado somente 19:05–06:55 (0 sessões do Mashup Engine no expediente) · reativado em monitoramento',
    impactBadge: '0 Picos Diurnos de CPU',
    technicalDetails:
      'Evidências coletadas 100% em modo leitura (DMVs sys.dm_exec_sessions/requests com READ UNCOMMITTED, telemetria srvsql_perf_samples do FIORIX e Event Log System IDs 7036/7040). Com a restrição noturna (15/12–17/12), o Mashup Engine passou a rodar apenas às 21h, 22h e 06h, com CPU máxima de 45%–48%. O SQL Server 2012 SP4 é Standard Edition (sem Resource Governor), por isso a contenção foi feita na camada de serviços do Windows. A configuração local do Gateway (GatewayCore.dll.config) não foi alterada.',
    commandsSnippet: `# SRVSQL (PowerShell Administrador) — suspensão (18/12, manhã)
foreach ($svc in 'PBIEgwService','OpdgUpdaterService') {
  Stop-Service -Name $svc -Force -ErrorAction SilentlyContinue
  Set-Service  -Name $svc -StartupType Disabled
}
foreach ($t in 'FIORIX_PBIEgw_Ligar_Noite','FIORIX_PBIEgw_Parar_Expediente') {
  Disable-ScheduledTask -TaskName $t | Out-Null
}

# Reativação controlada (18/12, 17:07) — Gateway apenas 19:05–06:55
Set-Service PBIEgwService -StartupType Manual
Set-Service OpdgUpdaterService -StartupType Manual
Enable-ScheduledTask -TaskName 'FIORIX_PBIEgw_Ligar_Noite' | Out-Null
Enable-ScheduledTask -TaskName 'FIORIX_PBIEgw_Parar_Expediente' | Out-Null
Get-Service PBIEgwService, OpdgUpdaterService | Select-Object Name, Status, StartType
Get-ScheduledTask -TaskName 'FIORIX_PBIEgw_*' | Select-Object TaskName, State`,
    rollbackPlan:
      'Em caso de nova degradação do SQL Server: Stop-Service e Set-Service -StartupType Disabled em PBIEgwService e OpdgUpdaterService + Disable-ScheduledTask em FIORIX_PBIEgw_Ligar_Noite e FIORIX_PBIEgw_Parar_Expediente (volta à suspensão total), comunicando a Siplan.',
    authorName: 'Henrique C. F. Gama + Antigravity',
    updatedAtIso: '2026-12-18T20:10:00.000Z',
  },
  {
    id: 'imp-2026-12-17-briefing-long-queries-mission-control-v2646',
    source: 'OFICIAL_CODIGO',
    server: 'SRVSQL',
    category: 'PERFORMANCE',
    status: 'ATIVO',
    title:
      'Diagnóstico Automático de Sessões > 2 min no SRVSQL e Classificação de Risco no Briefing Matinal (OTA v2.6.46)',
    implementedAt: '2026-12-17',
    connectorVersion: 'v2.6.46',
    summarySimple:
      'Após duas ocorrências reais de alertas genéricos "1 query(s) rodando há mais de 2 minutos" causadas por consultas de Notas Devolutivas deixadas abertas em estações clientes (FALANGA_DELL em 14/12 e CERTIDAOHOME em 17/12, sem bloqueios nem impacto operacional), o coletor e o Briefing Matinal passaram a identificar automaticamente a estação de origem, o SPID, a duração, o wait_type e o nível real de risco (espera benigna de cliente vs. execução ativa vs. contenção/bloqueio).',
    problemBefore:
      'Quando uma estação deixava aberta uma janela de pesquisa de Notas Devolutivas (tblWRIVersoesDevolucao) em ASYNC_NETWORK_IO (0 bloqueios, 0 transações abertas), o Briefing exibia apenas a contagem genérica ("1 query(s) rodando há mais de 2 minutos — risco de sessão presa/zumbi"), sem informar a estação nem distinguir falso positivo curto (< 10 min) de bloqueio real, exigindo auditoria manual no SSMS.',
    solutionApplied:
      '1) No fiorix-connector (OTA v2.6.46): adicionada consulta condicional 100% somente leitura (SRVSQL_BRIEFING_LONG_QUERIES_SQL, TOP 5, READ UNCOMMITTED, LOCK_TIMEOUT 2000, WITH (NOLOCK)) executada apenas quando zombie_queries_count > 0, classificando o contexto estrutural via classifyLongQueryWorkloadHint sem jamais transmitir SQL bruto nem dados pessoais. 2) No FIORIX (engine.ts / store.ts / BriefingMatinalClient.tsx): adicionada classificação CLIENT_WAIT_BENIGN (ASYNC_NETWORK_IO SELECT com 0 bloq/0 trx: informativo < 10 min e aviso claro com estação/SPID >= 10 min), ACTIVE_EXECUTION e CONCURRENCY_RISK (bloqueio/transação aberta = CRITICAL), fallback imediato via cache de Performance do SRVSQL e painel dedicado estilo Mission Control no card do SRVSQL.',
    metricBefore: 'Alerta genérico sem estação/SPID · Falso positivo de atenção após 2 min de leitura ociosa',
    metricAfter:
      'Estação, SPID, duração, wait_type e conduta exibidos direto no Briefing · Espera benigna < 10 min não gera alarme',
    impactBadge: 'Zero Falsos Alertas',
    technicalDetails:
      'A query no SRVSQL\\WEBRI usa EXCLUSIVAMENTE VIEW SERVER STATE em sys.dm_exec_requests, sys.dm_exec_sessions e sys.dm_exec_sql_text, descartando o texto SQL imediatamente na borda do conector após extrair apenas o workloadHint (ex.: Pesquisa de Notas Devolutivas, Power BI Gateway, Contraditório). Quando o conector ainda estiver em versão anterior ao OTA v2.6.46, store.ts enriquece o payload com a amostra ativa mais recente (< 5 min) de srvsql_perf_samples.',
    commandsSnippet: `-- Consulta condicional somente leitura adicionada ao conector (executada apenas se zombie_queries_count > 0):
SET NOCOUNT ON;
SET TRANSACTION ISOLATION LEVEL READ UNCOMMITTED;
SET LOCK_TIMEOUT 2000;
SELECT TOP (5)
  r.session_id, s.host_name, s.program_name, DB_NAME(r.database_id) AS database_name,
  r.status, r.command, r.wait_type, ISNULL(r.blocking_session_id, 0) AS blocking_session_id,
  ISNULL(r.open_transaction_count, 0) AS open_transaction_count,
  r.total_elapsed_time / 1000.0 AS elapsed_seconds, r.cpu_time / 1000.0 AS cpu_seconds,
  ISNULL(r.granted_query_memory, 0) * 8.0 / 1024.0 AS memory_grant_mb
FROM sys.dm_exec_requests r WITH (NOLOCK)
INNER JOIN sys.dm_exec_sessions s WITH (NOLOCK) ON r.session_id = s.session_id
WHERE s.is_user_process = 1 AND r.status <> 'background' AND r.total_elapsed_time >= 120000
ORDER BY r.total_elapsed_time DESC;`,
    rollbackPlan:
      'Reverter o commit no repositório fiorix (restaurando a exibição simples de zombieQueriesCount) e, caso o OTA v2.6.46 já tenha sido publicado, fazer rollback para v2.6.45 via Central de Operações.',
    authorName: 'Henrique C. F. Gama + Antigravity',
    updatedAtIso: '2026-12-17T12:55:00.000Z',
  },
  {
    id: 'imp-2026-12-16-srvsiplania-governor-v2-desktop-tiworker',
    source: 'OFICIAL_CODIGO',
    server: 'SRVSIPLANIA',
    category: 'PERFORMANCE',
    status: 'ATIVO',
    title:
      'Governor de CPU v2 no SRVSIPLANIA (88,4% -> 61,0%): Ciclo 5 min + Siplan.IA.Desktop e TiWorker',
    implementedAt: '2026-12-16',
    connectorVersion: 'v2.6.45',
    summarySimple:
      'Após alerta preventivo de CPU em 88,4% no Briefing Matinal às 16:05 BRT causado por execução simultânea de Siplan.IA.Desktop, Windows Update (TiWorker) e janela pós-reinício do AtualizadorMatriculas, atualizamos o Governor do SRVSIPLANIA para agir a cada 5 minutos e conter também Desktop e TiWorker em 2 vCPUs (BelowNormal), derrubando a CPU para 61,0% sem afetar o PostgreSQL 18, o Portal nem os robôs.',
    problemBefore:
      'Às 16:05 BRT de 16/12/2026, a CPU do SRVSIPLANIA (10.0.0.6, 4 vCPUs) atingiu 88,4% devido à soma de processos fora do Governor v1: Siplan.IA.Desktop (27,7%), TiWorker (24,2%, 522,9 MB), svchost (7,0%), sessão remota teamviewer_desktop (9,8%) e janela de até ~30 min após reinício do Siplan.IA.AtualizadorMatriculas (17:33). PostgreSQL 18 e Siplan.IA.ProtocolizacaoRobo operavam saudáveis sem bloqueios.',
    solutionApplied:
      '1) Criado backup do script anterior no SRVSIPLANIA e implantado C:\\Scripts\\fiorix-governor-siplania.ps1 (v2) cobrindo Siplan.IA.AtualizadorMatriculas, Siplan.IA.Desktop e TiWorker com PriorityClass=BelowNormal e ProcessorAffinity=12 (2 vCPUs) no modo Expediente, liberando Affinity=15 e Normal às 19:30 no modo Noite. 2) Intervalo da tarefa SYSTEM FIORIX_Governor_SiplanIA_Expediente reduzido de 20–30 min para 5 min (Seg–Sex 07:00–19:00), preservando postgres, node (:3000) e Siplan.IA.ProtocolizacaoRobo em Normal nas 4 vCPUs.',
    metricBefore: 'CPU SRVSIPLANIA em 88,4% (Atenção Preventiva · ciclo Governor de 30 min)',
    metricAfter:
      'CPU SRVSIPLANIA em 61,0% (-27,4 p.p., Saudável) · ciclo de 5 min ativo (LastTaskResult=0)',
    impactBadge: '-27,4 p.p. CPU SRVSIPLANIA',
    technicalDetails:
      'Validação imediata após disparo manual (17:48:48 BRT, LastTaskResult=0): AtualizadorMatriculas (PID 8880), Siplan.IA.Desktop (PID 3756) e TiWorker (PID 5480) confirmados em BelowNormal com ProcessorAffinity=12; Siplan.IA.ProtocolizacaoRobo (PID 5468) preservado em Normal com ProcessorAffinity=15. Próxima execução agendada em 5 minutos (17:50:50 BRT).',
    commandsSnippet: `# Governor v2 no SRVSIPLANIA (C:\\Scripts\\fiorix-governor-siplania.ps1)
param([ValidateSet('Expediente','Noite')][string]$Mode = 'Expediente')
$targets = @('Siplan.IA.AtualizadorMatriculas', 'Siplan.IA.Desktop', 'TiWorker')
$priority = if ($Mode -eq 'Expediente') { 'BelowNormal' } else { 'Normal' }
$affinity = if ($Mode -eq 'Expediente') { [IntPtr]12 } else { [IntPtr]15 }
foreach ($name in $targets) {
  Get-Process -Name $name -ErrorAction SilentlyContinue | ForEach-Object {
    $_.PriorityClass = $priority
    $_.ProcessorAffinity = $affinity
  }
}`,
    rollbackPlan:
      'Restaurar o arquivo de backup C:\\Scripts\\fiorix-governor-siplania.ps1.bak-* no SRVSIPLANIA e aplicar ProcessorAffinity=[IntPtr]15 + PriorityClass="Normal" nos processos se necessário.',
    authorName: 'Henrique C. F. Gama + Antigravity',
    updatedAtIso: '2026-12-16T20:50:00.000Z',
  },
  {
    id: 'imp-2026-12-16-connector-sql-auto-recovery-standby-v2645',
    source: 'OFICIAL_CODIGO',
    server: 'SRVFILES',
    category: 'ALTA_DISPONIBILIDADE',
    status: 'ATIVO',
    title:
      'Auto-recuperação SQL em STANDBY/ACTIVE e Rotação de Logs Resiliente (OTA v2.6.45)',
    implementedAt: '2026-12-16',
    connectorVersion: 'v2.6.45',
    summarySimple:
      'Após uma falha transitória de DNS (ENOTFOUND srvsql) às 06:58 BRT na estação reserva (HCFG-001 em STANDBY), o indicador SQL WEBRI permanecia preso como "Falha SQL" mesmo depois que a rede voltava ao normal, exigindo reinício manual do serviço. Também detectamos travamento da rotação diária de logs na virada da meia-noite no Windows durante compactação gzip. A v2.6.45 automatiza a sondagem/recuperação SQL a cada 2 minutos e torna a rotação de logs resiliente.',
    problemBefore:
      'No scheduler.ts, when/MORNING_RECONNECT (06:58) rodava em modo STANDBY (SQL Sync desativado) e falhava com ENOTFOUND srvsql por multi-NIC/DNS transitório, health.setDbConnected(false) marcava SQL Offline permanentemente e o logger emitia falso sucesso ("Conexão SQL Server reestabelecida") mesmo com poolOk === false. Em STANDBY nenhuma extração roda, impedindo a autocorreção automática. Além disso, zippedArchive: true no winston-daily-rotate-file travou a gravação de logs após 00:00 no Windows.',
    solutionApplied:
      '1) HealthManager ganhou isDbConnected() para consulta direta de estado. 2) Scheduler ganhou loop de auto-recuperação SQL (DEFAULT_SQL_RECOVERY_INTERVAL_MS = 120_000 ms, método maybeRecoverSqlConnection) ativo tanto em ACTIVE quanto em STANDBY (pula apenas PAUSED), executando ensurePoolHealthy(), restaurando dbConnected=true, atualizando lastMorningReconnectOk e enviando heartbeat imediato ao recuperar. 3) MORNING_RECONNECT agora só registra sucesso quando poolOk === true e classifica ENOTFOUND/EAI_AGAIN como erros transitórios de DNS/rede. 4) Logger ajustado com zippedArchive: false e listener de erro nos transports.',
    metricBefore: 'HCFG-001 preso em "Falha SQL" após erro transitório às 06:58 · Rotação de log travada à 00:00',
    metricAfter: 'Auto-recuperação SQL em até 2 min (STANDBY/ACTIVE) · Rotação diária de logs contínua sem gzip',
    impactBadge: 'Auto-recuperação HA 24/7',
    technicalDetails:
      'Em estações com Ethernet corporativa (10.0.0.x) e Wi-Fi secundário, oscilações breves de DNS podem retornar ENOTFOUND srvsql durante a janela 06:58. O ciclo maybeRecoverSqlConnection roda no tick de manutenção (cooldown de 120s, ou 30s após erro) sem depender de extração BI ativa, mantendo o Hot-Standby pronto para failover instantâneo.',
    commandsSnippet: `-- Validado via 34 arquivos / 215 testes unitários (inclui testes #5, #6 e #7 em morning-reconnect-and-zero-records.test.ts)`,
    rollbackPlan:
      'Reverter o OTA via Central de Operações para v2.6.44.',
    authorName: 'Henrique C. F. Gama + Antigravity',
    updatedAtIso: '2026-12-16T13:45:00.000Z',
  },
  {
    id: 'imp-2026-12-15-briefing-srvsql-w3wp-timezone-zabbix-v2644',
    source: 'OFICIAL_CODIGO',
    server: 'SRVSQL',
    category: 'PERFORMANCE',
    status: 'ATIVO',
    title:
      'Correção de Telemetria SRVSQL no Briefing Matinal: Idade w3wp (BRT/UTC) e Fallback Zabbix Agent 2 (OTA v2.6.44)',
    implementedAt: '2026-12-15',
    connectorVersion: 'v2.6.44',
    summarySimple:
      'A tela do Briefing Matinal exibia diferença de +3,0h na idade do processo w3wp.exe do IIS (3.4h quando o servidor havia subido há 24 min) e omitia a RAM do w3wp.exe ("--") quando o WMI/CIM remoto ao SRVSQL estava indisponível. Corrigimos o tratamento de fuso horário BRT/UTC na engine e adicionamos leitura direta da idade no SQL Server + fallback via Zabbix Agent 2 (porta 10050) para RAM do w3wp.exe e uptime 64-bit do Windows.',
    problemBefore:
      'No fiorix-connector, a query do w3wp enviava w3wp_first_conn_iso em horário local BRT sem offset e o engine.ts do FIORIX fazia Date.parse() assumindo UTC, somando +3,0h artificiais. Além disso, sem WMI/CIM remoto ativo entre SRVFILES e SRVSQL, w3wpWorkingSetMb permanecia null ("--") e osUptimeSeconds dependia de sys.dm_os_sys_info.ms_ticks (contador de 32 bits sujeito a wraparound após 49,7 dias).',
    solutionApplied:
      '1) No fiorix-connector (v2.6.44): adicionadas queryZabbixWindowsProcessWorkingSetMb (proc_info[w3wp.exe,wkset,sum] convertendo KB para MB) e collectZabbixSrvsqlOsExtras (system.uptime + w3wp.exe via TCP 10050) em zabbix-client.ts, além do cálculo de w3wp_uptime_seconds via DATEDIFF(SECOND, MIN(s.login_time), GETDATE()) e fallback Zabbix em infra-briefing-telemetry.ts. 2) No painel FIORIX: parseSqlLocalTimestampMs com offset padrão -03:00 e precedência para w3wpUptimeSeconds em engine.ts/types.ts.',
    metricBefore: 'Idade w3wp com +3,0h de desvio · RAM w3wp: -- · Uptime SO limitado a ms_ticks 32-bit',
    metricAfter: 'Idade w3wp exata (BRT) · RAM w3wp via Zabbix (MB) · Uptime SO 64-bit via Zabbix/CIM',
    impactBadge: 'Telemetria Exata SRVSQL',
    technicalDetails:
      'No Zabbix Agent 2 para Windows, o item proc_info[w3wp.exe,wkset,sum] retorna o Working Set agregado em kilobytes (KB), convertido para MB com arredondamento de 1 casa decimal. Quando o CIM remoto responde, seu osUptimeSeconds também prevalece sobre ms_ticks.',
    commandsSnippet: `-- Cálculo direto no SRVSQL e chaves Zabbix Agent 2 (10.0.0.25:10050):
SELECT DATEDIFF(SECOND, MIN(s.login_time), GETDATE()) AS w3wp_uptime_seconds ...
-- Zabbix passivo: proc_info[w3wp.exe,wkset,sum] (KB -> MB) e system.uptime`,
    rollbackPlan:
      'Reverter o OTA via painel HA para v2.6.43 e desfazer as alterações de parseSqlLocalTimestampMs / w3wpUptimeSeconds no FIORIX.',
    authorName: 'Henrique C. F. Gama + Antigravity',
    updatedAtIso: '2026-12-15T21:42:00.000Z',
  },
  {
    id: 'imp-2026-12-15-tarefas-timeout-read-uncommitted-retry-v2643',
    source: 'OFICIAL_CODIGO',
    server: 'SRVSQL',
    category: 'PERFORMANCE',
    status: 'ATIVO',
    title:
      'Blindagem BI contra Bloqueios LCK_M_S / CXPACKET (READ UNCOMMITTED + MAXDOP 2 em Tarefas v2) e Retry Curto 2m/5m (OTA v2.6.43)',
    implementedAt: '2026-12-15',
    connectorVersion: 'v2.6.43',
    summarySimple:
      'Às 09:45 do dia 15/12/2026, o módulo Tarefas sofreu um timeout de 45s por concorrência com extrações paralelas do Power BI Gateway (Mashup Engine), exibindo 11m de atraso sem aviso visual na tabela. Blindamos todas as conexões SQL do conector com isolamento READ UNCOMMITTED, aplicamos MAXDOP 2 + RECOMPILE na procedure de Tarefas (caindo para 2,3s ao vivo), adicionamos retentativas automáticas em 2m/5m e corrigimos o painel para exibir falhas SQL imediatamente.',
    problemBefore:
      'Na janela de 09:35–09:47 BRT, 10–17 sessões simultâneas do Power BI Gateway (SPCM_EPP, queryHash 0x29F97C851E451D4C) e uma consulta de CLAYTON-FINANCE geraram saturação de paralelismo (CXPACKET +2,95M ms) e uma cadeia de 12 bloqueios no WEBRI (SPID 156 presa 456s em LCK_M_IX). A execução SPID 446 de dbo.pr_Fiorix_BI_TAREFAS_Incremental_v2 rodava em READ COMMITTED padrão e atingiu 45.000 ms às 09:45:45, sem retry automático (ficaria parada até 10:45) e mascarada no painel sob bolinha verde e "100% no prazo".',
    solutionApplied:
      '1) No fiorix-connector (v2.6.43): adicionado connectionIsolationLevel READ UNCOMMITTED global no pool mssql/tedious, alinhado request.timeout=45000 e criado retry automático curto [120s, 300s] no Scheduler para erros transitórios no expediente. 2) No SRVSQL\\WEBRI: aplicado sql/otimizacao_procedure_tarefas_nolock_maxdop.sql na dbo.pr_Fiorix_BI_TAREFAS_Incremental_v2 (SET TRANSACTION ISOLATION LEVEL READ UNCOMMITTED + OPTION (MAXDOP 2, RECOMPILE)). 3) No painel FIORIX: persistência de lastErrorAt no heartbeat e exibição imediata de falhas SQL + rodapé dinâmico na IncrementalSyncTable.',
    metricBefore: 'Timeout 45.000 ms às 09:45 · Sem retry (60 min espera) · Bolinha verde mascarando erro',
    metricAfter: 'Tarefas v2 executando em 2.286 ms (99 regs) · Retry automático 2m/5m · Alerta SQL imediato',
    impactBadge: '0 Locks · Retry 2m/5m',
    technicalDetails:
      'Telemetria DMV comprovou disco saudável (tempdb 0,9–5,4 ms), RAM saudável (PLE 3.265 s, Memory Grants Pending = 0) e fila SQLite WAL zerada, sem perda de registros. A negociação READ UNCOMMITTED no handshake TDS protege todas as 7 procedures incrementais e cursores mesmo sob contenção externa.',
    commandsSnippet: `-- Script aplicado pelo DBA em SRVSQL\\WEBRI (otimizacao_procedure_tarefas_nolock_maxdop.sql):
USE [WEBRI];
GO
ALTER PROCEDURE dbo.pr_Fiorix_BI_TAREFAS_Incremental_v2
...
BEGIN
  SET NOCOUNT ON;
  SET TRANSACTION ISOLATION LEVEL READ UNCOMMITTED;
  ...
  ORDER BY C.cursor_value, T.PK_Id, H.ID_HISTORICO
  OPTION (MAXDOP 2, RECOMPILE);
END;`,
    rollbackPlan:
      'Reverter o OTA via painel HA para v2.6.42 e reexecutar o ALTER PROCEDURE de pr_Fiorix_BI_TAREFAS_Incremental_v2 sem READ UNCOMMITTED / MAXDOP 2, RECOMPILE.',
    authorName: 'Henrique C. F. Gama + Antigravity',
    updatedAtIso: '2026-12-15T13:25:00.000Z',
  },
  {
    id: 'imp-2026-12-10-srvsql-contraditorio-sessao-presa-unificacao-itau',
    source: 'OFICIAL_CODIGO',
    server: 'SRVSQL',
    category: 'PERFORMANCE',
    status: 'MONITORANDO',
    title:
      'Incidente SRVSQL: Pesquisa de Contraditório presa por 75 min (KILL 112) e Unificação de 82 Cadastros Duplicados do Itaú (134 -> 52)',
    implementedAt: '2026-12-10',
    connectorVersion: null,
    summarySimple:
      'O Briefing Matinal de 10/12/2026 apontou 1 consulta rodando há mais de 2 minutos no SRVSQL. Era a abertura do protocolo 652133 no WebRI, cuja checagem de títulos contraditórios ficou girando por cerca de 75 minutos e ocupando 1 vCPU inteiro. A sessão foi encerrada com segurança e a causa foi identificada: o mesmo CNPJ do Itaú Unibanco estava gravado em 134 cadastros de pessoa diferentes. A equipe unificou os cadastros duplicados pela função oficial do WebRI, reduzindo de 134 para 52.',
    problemBefore:
      'A sessão SID 112 (login webri, IIS local do SRVSQL, banco WEBRI) executava pr_PesquisarRecepcao (@PK_Recepcao = 652133), que aciona pr_PesquisarNomesSelecionarContraditorio. Ela rodou por 4.539 s com 4.423 s de CPU e mais de 152 milhões de leituras lógicas, sem bloqueios. A procedure do fornecedor monta a lista de pessoas sem limite (LimitarNomesContraditoriosParticipantes = 0), busca documentos pelo prefixo de 9 caracteres (PesquisarDocumentoNumeroMaximoDigitos = 9) e usa variáveis de tabela estimadas em 1 linha. O CNPJ 60701190000104 estava em 134 cadastros, sendo 96 recentes (PK 2.233.965 a 4.119.772), gravados sem usuário (FK_tblSIPUsuarios_Id nulo) e com 182 participações em títulos. Havia ainda um cadastro do banco (PK 805797) com nome de pessoa física e 3 CNPJs digitados com erro.',
    solutionApplied:
      '1) Diagnóstico 100% somente leitura via DMVs (sys.dm_exec_requests, DBCC INPUTBUFFER), metadados (sp_helptext, sys.indexes, sys.foreign_keys) e consultas READ UNCOMMITTED + NOLOCK. 2) Encerramento da sessão órfã com KILL 112 às 09:27 BRT (pesquisa sem transação aberta, sem rollback). 3) Confirmado que os joins da procedure já possuem índices adequados; nenhum índice novo foi criado. 4) Teste do parâmetro "Máximo de dígitos pesq. documento" de 9 para 14: o prefixo 607011900 caiu apenas de 135 para 134 cadastros, então o valor foi revertido para 9 (confirmado em tblWRIParametros). 5) Unificação dos cadastros duplicados do Itaú pela função oficial "Correção do Indicador Pessoal" do WebRI, incluindo o cadastro 805797; as FKs ativas (NO_ACTION) de atos, títulos e indisponibilidades garantem que nenhum vínculo foi perdido. Os bancos antecessores incorporados (Banco Itaú S/A, Unibanco, Bandeirantes etc.) foram mantidos separados por fidelidade aos atos históricos.',
    metricBefore:
      'SID 112 com 4.539 s de duração, 4.423 s de CPU e 152,8 milhões de leituras · CNPJ 60701190000104 em 134 cadastros de pessoa',
    metricAfter:
      'Sessão encerrada instantaneamente (KILL 112) · CNPJ 60701190000104 em 52 cadastros (-82 duplicatas, -61%) · parâmetro mantido em 9',
    impactBadge: '-82 Cadastros Duplicados · 1 vCPU liberado',
    technicalDetails:
      'Nenhum objeto do fornecedor (procedures, funções, índices) foi alterado e o FIORIX não gravou nada no SRVSQL\\WEBRI. Pendências em monitoramento: (a) unificar as duplicatas recentes restantes do mesmo CNPJ; (b) reabrir o protocolo 652133 com monitoramento para medir o novo tempo; (c) a Siplan deve identificar o processo automático que grava cadastros sem usuário em vez de reutilizar o existente, e revisar pr_PesquisarNomesSelecionarContraditorio (variáveis de tabela sem estatísticas e ausência de limite de pessoas). Várias FKs de tblWRIPessoas estão como is_not_trusted = 1; revalidar com WITH CHECK somente em janela fora do expediente e com aval da Siplan.',
    commandsSnippet: `-- Identificar requisições presas há mais de 2 minutos (somente leitura):
SELECT r.session_id, s.host_name, s.program_name, r.command,
       r.total_elapsed_time / 1000 AS elapsed_sec, r.cpu_time / 1000 AS cpu_sec,
       OBJECT_NAME(t.objectid, t.dbid) AS objeto
FROM sys.dm_exec_requests r WITH (NOLOCK)
JOIN sys.dm_exec_sessions s WITH (NOLOCK) ON s.session_id = r.session_id
OUTER APPLY sys.dm_exec_sql_text(r.sql_handle) t
WHERE s.is_user_process = 1 AND r.session_id <> @@SPID
  AND r.total_elapsed_time >= 120000;

DBCC INPUTBUFFER(112);  -- confirmar a chamada de origem
KILL 112;               -- somente com open_transaction_count = 0

-- Medir cadastros por CNPJ (antes 134, depois 52):
SELECT COUNT(DISTINCT FK_tblWRIPessoas_Id)
FROM tblWRIDocumentos WITH (NOLOCK)
WHERE Numero_Documento = '60701190000104';`,
    rollbackPlan:
      'O KILL não exige rollback (pesquisa de leitura sem transação aberta). O parâmetro de dígitos permaneceu no valor original (9). A unificação de cadastros fica registrada no próprio WebRI e só pode ser desfeita com apoio da Siplan; nenhuma alteração direta foi feita nas tabelas do WEBRI.',
    authorName: 'Henrique C. F. Gama + Antigravity',
    updatedAtIso: '2026-12-10T14:05:00.000Z',
  },
  {
    id: 'imp-2026-12-09-mapa-registral-forense-anual-v2642',
    source: 'OFICIAL_CODIGO',
    server: 'GERAL',
    category: 'IA_OCR_PESQUISA',
    status: 'ATIVO',
    title:
      'Mapa Registral v2.6.42 (Pacote Definitivo 2026): CAR com pontos do OCR, Descartes Formais (INCRA Cancelado / Incorporações / Av. Acessórias), Decisão Judicial Ampliada e Memória SICAR/SNCR',
    implementedAt: '2026-12-09',
    connectorVersion: 'v2.6.42',
    summarySimple:
      'Consolidamos no FIORIX Connector v2.6.42 e na Memória Permanente do FIORIX todos os padrões reais auditados de Abril a Dezembro/2026: extração de CAR Federal formatado com pontos direto do OCR, descarte formal de imóveis com INCRA cancelado, condomínios/incorporações urbanas e averbações pessoais/acessórias, reconhecimento ampliado de sentenças/formais de partilha, correção do alienante e propagação automática de CAR por SICAR-SP e cod_sncr sem jamais alterar competências encerradas (03/2026).',
    problemBefore:
      'Matrículas com CAR formatado com pontos (ex.: SP-3550308-FBDC.66F4...) não casavam na regex de 32 chars contínuos; imóveis com INCRA expressamente cancelado, incorporações/conjuntos habitacionais particulares e averbações acessórias (estado civil, óbito, afetação empresarial, JUCESP, CPF Receita, cláusula resolutiva, testamento, transporte) poluíam a fila ativa; na Mat. 237997 R.05, a regex gulosa capturava "na rua Avanhandava" em vez de "MARIA DAS GRAÇAS GARCIA BUENO DRAGUS".',
    solutionApplied:
      '1) No fiorix-connector v2.6.42 (mapa-registral-readonly.ts): extração de CAR com pontos/espaços normalizados para 41 chars; novos descartes formais INCRA_CANCELADO, CONDOMINIO_INCORPORACAO_URBANA (preservando atos diretos do INSS/União/SPU) e AVERBACAO_PESSOAL_ACESSORIA; ampliação de decisao_jud: true para Formal de Partilha judicial, Carta de Adjudicação/Arrematação e Usucapião; correção não-gulosa do alienante, casal adquirente, fração ideal e nome_imovel. 2) No FIORIX (connector-audit.ts + service.ts + seed-mapa-registral-memoria-gpkg.ts): propagação automática de CAR por SICAR-SP e cod_sncr, carga inicial verificada em GPKG (Sítio Paiolzinho 35503080341466, Av. Jacu Pêssego 35503080318542, 35503080237366 e 35503080237365) e bloqueio estrito contra mutação de competências encerradas (03/2026).',
    metricBefore:
      'Múltiplas pendências manuais de CAR pontuado, falsos positivos urbanos/acessórios e alienante "na rua Avanhandava"',
    metricAfter:
      'Extração automática limpa em 04–12/2026 com Memória GPKG propagada por SICAR-SP/SNCR e proteção total de 03/2026',
    impactBadge: 'Automação Anual ITN 003 · Connector v2.6.42',
    technicalDetails:
      'Auditoria e leitura de matrículas 100% somente leitura em SRVSIPLANIA\\SiplanIA (fiorix_reader) e SRVSQL\\WEBRI (READ UNCOMMITTED + NOLOCK), mantendo 03/2026 travada contra reauditoria ou propagação lateral.',
    commandsSnippet: `-- Memória Permanente verificada (AUDITORIA_GPKG_VERIFICADA):
-- SICAR-SP 35503080341466 (237997..252163) -> SP-3550308-F9E2C6E4D8F14FA894A9FABFBE169116
-- SICAR-SP 35503080318542 (123039..268925) -> SP-3550308-C135C799B7F3480EBC471AA5146E9B92`,
    rollbackPlan:
      'Reverter target_version do conector para v2.6.41 em /sistema/operacoes caso necessário; registros da Memória Permanente podem ser editados individualmente pelo modal Revisar / OCR.',
    authorName: 'Henrique C. F. Gama + Antigravity',
    updatedAtIso: '2026-12-09T17:45:00.000Z',
  },
  {
    id: 'imp-2026-12-09-srvsiplania-governor-cpu-e-ple-bigint-v2641',
    source: 'OFICIAL_CODIGO',
    server: 'SRVSIPLANIA',
    category: 'PERFORMANCE',
    status: 'ATIVO',
    title:
      'Governor de CPU no SRVSIPLANIA (98,7% -> 55,9%) & Parser BIGINT do PLE/Uptime SRVSQL (v2.6.41)',
    implementedAt: '2026-12-09',
    connectorVersion: 'v2.6.41',
    summarySimple:
      'Contivemos a saturação sustentada de CPU no SRVSIPLANIA (98,7% por >2 horas durante o expediente) isolando o atualizador em segundo plano da Siplan para 2 vCPUs em prioridade BelowNormal no horário comercial, reduzindo a CPU total para 55,9% na hora sem desligar o serviço; na mesma entrega, o FIORIX Connector v2.6.41 passou a ler colunas BIGINT do driver mssql como string para exibir PLE, uptime e Max Server Memory do SRVSQL.',
    problemBefore:
      'Em 09/12/2026 (10:57–13:09 BRT), a CPU do SRVSIPLANIA atingiu 86,6%–98,7% (4 vCPUs), com Siplan.IA.AtualizadorMatriculas consumindo 62,9% e competindo com PostgreSQL 18, Portal Web (:3000) e robôs de protocolização; no card do SRVSQL, PLE e Max Server Memory retornavam "--s" porque o driver node-mssql devolve colunas BIGINT como string e o conector esperava typeof === "number".',
    solutionApplied:
      '1) No SRVSIPLANIA (10.0.0.6): implantado C:\\Scripts\\fiorix-governor-siplania.ps1 e registradas as tarefas SYSTEM FIORIX_Governor_SiplanIA_Expediente (Seg–Sex 07:00–19:00 a cada 30 min: PriorityClass=BelowNormal + ProcessorAffinity=12 [2 vCPUs]) e FIORIX_Governor_SiplanIA_Noite (19:30: Normal + Affinity=15 [4 vCPUs]). 2) No fiorix-connector v2.6.41 (infra-briefing-telemetry.ts): criado helper parseSqlFiniteNumber() aceitando number e string numérica para colunas BIGINT (ple_seconds, os_uptime_seconds, sql_max_server_memory_mb e contadores).',
    metricBefore:
      'CPU SRVSIPLANIA em 86,6%–98,7% (Crítico) · SRVSQL exibindo PLE "--s" após conversão BIGINT',
    metricAfter:
      'CPU SRVSIPLANIA em 55,9% (-42,8 p.p., Saudável) com 2 vCPUs livres para PostgreSQL 18 e Portal · PLE/uptime/MaxMemory do SRVSQL restaurados (v2.6.41)',
    impactBadge: '-42,8 p.p. CPU SRVSIPLANIA · PLE SRVSQL v2.6.41',
    technicalDetails:
      'Medição Get-Counter no SRVSIPLANIA apontou Siplan.IA.AtualizadorMatriculas (62,9%) + Siplan.IA.Desktop (29,7%) somando 92,6% das 4 vCPUs, com PostgreSQL sem bloqueios (0 locks, 0 deadlocks). O Governor atua exclusivamente sobre o processo já ativo via Task Scheduler SYSTEM, mantendo 2 núcleos dedicados ao banco e ao portal durante o expediente.',
    commandsSnippet: `# Governor no SRVSIPLANIA (C:\\Scripts\\fiorix-governor-siplania.ps1)
Get-Process -Name 'Siplan.IA.AtualizadorMatriculas' -ErrorAction SilentlyContinue | ForEach-Object {
  $_.PriorityClass = 'BelowNormal'
  $_.ProcessorAffinity = [IntPtr]12 # Expediente: 2 vCPUs | Noite (19:30): [IntPtr]15
}`,
    rollbackPlan:
      'Desativar/excluir FIORIX_Governor_SiplanIA_Expediente e FIORIX_Governor_SiplanIA_Noite no Agendador de Tarefas da 10.0.0.6 e aplicar ProcessorAffinity = [IntPtr]15 + PriorityClass = "Normal"; no conector, reverter target_version para v2.6.40 se necessário.',
    authorName: 'Henrique C. F. Gama + Antigravity',
    updatedAtIso: '2026-12-09T16:30:00.000Z',
  },
  {
    id: 'imp-2026-12-09-srvsql-briefing-int-overflow-v2640',
    source: 'OFICIAL_CODIGO',
    server: 'SRVSQL',
    category: 'OBSERVABILIDADE',
    status: 'ATIVO',
    title:
      'Briefing Matinal & Vitais SRVSQL (v2.6.40): Correção de Arithmetic Overflow em DATEADD(ms) após 24,85 dias de uptime',
    implementedAt: '2026-12-09',
    connectorVersion: 'v2.6.40',
    summarySimple:
      'Corrigimos a falha na coleta de CPU, RAM livre, PLE e índices do SRVSQL no Briefing Matinal causada quando o servidor ultrapassou 24,85 dias contínuos sem reinício, restaurando o card completo sem necessidade de reboot do SQL Server.',
    problemBefore:
      'A consulta de vitais do Briefing (infra-briefing-telemetry.ts) usava DATEADD(ms, -CAST(osi.ms_ticks AS BIGINT), GETDATE()). No SQL Server, o segundo parâmetro de DATEADD aceita apenas INT de 32 bits (limite de 2.147.483.647 ms = 24,85 dias). Quando o SRVSQL passou de 24,85 dias ligado, a query lançou "Arithmetic overflow error converting expression to data type int", deixando CPU, RAM livre e PLE com tracinhos ("—") no card do SRVSQL.',
    solutionApplied:
      'Atualizado o fiorix-connector para v2.6.40: (1) cálculo de windows_boot_time_iso convertido para DATEADD(SECOND, -CAST(osi.ms_ticks / 1000 AS INT), GETDATE()), suportando até 68 anos contínuos de uptime; (2) conversão de ple_seconds, sql_max_server_memory_mb e i.object_id * 100000 para BIGINT nas queries somente leitura de vitais e telemetria do SRVSQL; (3) adicionado teste de regressão em infra-briefing.test.ts.',
    metricBefore:
      'SRVSQL no Briefing Matinal com CPU "—", RAM livre "—" e PLE "--s" por Arithmetic overflow acima de 24,85 dias de uptime',
    metricAfter:
      'Coleta completa de CPU Total/SQL, RAM livre, PLE e índices restaurada; margem de uptime ampliada de 24,85 dias para 68 anos',
    impactBadge: 'Fix Overflow >24,8 dias · Connector v2.6.40',
    technicalDetails:
      'Extração de SRVSQL_BRIEFING_VITALS_SQL e SRVSQL_BRIEFING_PERF_INDEXES_SQL em infra-briefing-telemetry.ts e ajuste de CAST(cntr_value AS BIGINT) em srvsql-telemetry.ts, mantendo estritamente SET TRANSACTION ISOLATION LEVEL READ UNCOMMITTED, LOCK_TIMEOUT 2000 ms e zero escrita em SRVSQL\\WEBRI.',
    commandsSnippet: `-- Antes (estoura INT após 24,85 dias = 2.147.483.647 ms):
CONVERT(VARCHAR(33), DATEADD(ms, -CAST(osi.ms_ticks AS BIGINT), GETDATE()), 126)

-- Depois (suporta até 68 anos sem overflow, 100% Read-Only):
CONVERT(VARCHAR(33), DATEADD(SECOND, -CAST(osi.ms_ticks / 1000 AS INT), GETDATE()), 126)`,
    rollbackPlan:
      'Reverter target_version para v2.6.39 em /sistema/operacoes (ou reiniciar o SRVSQL em janela programada); nenhuma tabela do WEBRI foi modificada.',
    authorName: 'Henrique C. F. Gama + Antigravity',
    updatedAtIso: '2026-12-09T14:30:00.000Z',
  },
  {
    id: 'imp-2026-12-08-mapa-registral-sicar-gpkg-geodesic-v2639',
    source: 'OFICIAL_CODIGO',
    server: 'GERAL',
    category: 'IA_OCR_PESQUISA',
    status: 'ATIVO',
    title:
      'Mapa Registral v2.6.39: Base Oficial SICAR (.gpkg · 2.428 CARs SP), Cruzamento Geodésico UTM 23S e Refino de Parser ITN 003',
    implementedAt: '2026-12-08',
    connectorVersion: 'v2.6.39',
    summarySimple:
      'Integramos ao FIORIX a base oficial de polígonos do SICAR (SP_São Paulo_AREA_IMOVEL.gpkg — 2.428 imóveis rurais de São Paulo/SP) com cruzamento geodésico automático (UTM Fuso 23S -> Lat/Lon -> Point-in-Polygon) capaz de identificar o CAR Federal de 41 caracteres das matrículas rurais e evoluímos o conector v2.6.39 para extrair coordenadas geodésicas do OCR e descartar automaticamente cláusulas restritivas e loteamentos urbanos/COHAB.',
    problemBefore:
      'Imóveis rurais com apenas o SICAR-SP estadual de 14 dígitos exigiam busca manual externa do CAR federal de 41 caracteres; além disso, a doação de Sorocaba ("deste Estado") vazava como nome de alienante em R.44/R.14, averbações acessórias de impenhorabilidade/incomunicabilidade (Av.45/Av.15) e desmembramentos de lotes urbanos do Conjunto Habitacional Sítio dos Franças (Mat. 71003 Av.99/Av.100) entravam na fila ativa.',
    solutionApplied:
      '1) No FIORIX (PostgreSQL/Prisma + Vercel): criada tabela fiorix_mapa_registral_car_base com RLS Deny-by-Default e carga inicial de 2.428 CARs de São Paulo/SP; parser GeoPackage/WKB via sql.js WASM (compatível com Vercel sem binário nativo); motor geodésico multi-sinal em TypeScript puro (utm-sirgas2000.ts + sicar-matcher.ts) com preenchimento seguro automático (score >= 90 e distância <= 65 m), Top 3 sugestões no modal e alerta Sem CAR no SICAR nesta região; endpoints /api/mapa-registral/sicar-base, /importar e /cruzar-sicar. 2) No fiorix-connector v2.6.39 (src/db/mapa-registral-readonly.ts): extração completa de vértices UTM 23S/LatLon/GMS em geoMetadata, filtragem de stop-phrases geográficas no alienante ("deste Estado"), descarte automático de averbações acessórias de cláusulas restritivas (CLAUSULA_RESTRITIVA) e descarte de loteamentos urbanos/COHAB em matrículas historicamente rurais (Mat. 71003).',
    metricBefore:
      '0 CARs federais cruzados automaticamente · alienante "deste Estado" · Av.15/Av.45 e Mat. 71003 (COHAB) na fila ativa',
    metricAfter:
      '2.428 polígonos SICAR carregados no banco · auto-match CAR na Mat. 161235 + ranqueamento #1 para grupo 209114..209116 · 0 falsos positivos em Av.15/Av.45/71003',
    impactBadge: 'SICAR GeoPackage 2.428 CARs · Connector v2.6.39',
    technicalDetails:
      'Leitura do arquivo .gpkg em API serverless via sql.js (WASM empacotado via outputFileTracingIncludes), simplificação geométrica Douglas-Peucker armazenada em JSONB com índices bbox compostos, mantendo 100% somente leitura em SRVSIPLANIA (fiorix_reader) e SRVSQL (READ UNCOMMITTED + NOLOCK).',
    commandsSnippet: `-- Base oficial SICAR (GeoPackage AREA_IMOVEL) em PostgreSQL + RLS Deny-by-Default:
SELECT COUNT(*), COUNT(*) FILTER (WHERE ind_status = 'AT')
FROM public.fiorix_mapa_registral_car_base; -- 2.428 CARs / 2.376 ativos (São Paulo/SP)`,
    rollbackPlan:
      'Reverter target_version para v2.6.38 em /sistema/operacoes caso necessário; a tabela fiorix_mapa_registral_car_base é aditiva e pode ser limpa sem afetar revisões ou exportações já confirmadas.',
    authorName: 'Henrique C. F. Gama + Antigravity',
    updatedAtIso: '2026-12-08T20:10:00.000Z',
  },
  {
    id: 'imp-2026-12-08-mapa-registral-payload-onr-v130-pessoas-v2638',
    source: 'OFICIAL_CODIGO',
    server: 'GERAL',
    category: 'IA_OCR_PESQUISA',
    status: 'ATIVO',
    title:
      'Mapa Registral v2.6.38: Payload Completo ONR v1.3.0 (Pessoas, CIB/CIF, Endereço Urbano, Condicionais) e CAR em Lote por SICAR-SP',
    implementedAt: '2026-12-08',
    connectorVersion: 'v2.6.38',
    summarySimple:
      'Eliminamos os erros estruturais automáticos no Validador ONR v1.3.0 para imóveis Rurais e Urbanos Federais: o extrator do conector agora preenche automaticamente dados_pessoa (incluindo estado civil, regime de bens e condição alienante/adquirente em transmissões), envia cib explícito (null quando ausente) e cif/endereço/CEP/área urbanos completos, aplica campos condicionais de ato 4 e ato 5, e permite replicar o CAR Federal de 41 caracteres para todas as matrículas com o mesmo SICAR-SP em 1 clique.',
    problemBefore:
      'Os payloads extraídos geravam pendências estruturais repetitivas no ONR v1.3.0 (CIB obrigatório ausente, pessoas obrigatório ausente, CIF/número do logradouro ausentes, alteração do imóvel/titularidade ausentes) e Jan–Fev/2026 apareciam como Em Atraso apesar da exigibilidade oficial iniciar em Março/2026.',
    solutionApplied:
      '1) No fiorix-connector v2.6.38 (src/db/mapa-registral-readonly.ts): extrator de qualificação de partes no OCR (extrairDadosPessoaDoOcr) com lookup em histórico da matrícula, cálculo de alteracao_titularidade/valor_transacao/alteracao_imovel, preenchimento obrigatório de cib, cif, dados_imovel urbano (tipo_logradouro, numero_logradouro, cep, area_m2) e exclusão de Cancelamento de Arrolamento (Mat. 165830); 2) No FIORIX: editor visual de pessoas e replicação em lote de CAR Federal por SICAR-SP em MapaRegistralDetalheModal.tsx, limpeza segura de obsoletos na reauditoria e classificação ANTERIOR_EXIGENCIA para Jan–Fev/2026.',
    metricBefore:
      'Erros estruturais automáticos em Rural e Urbano (cib/cif/dados_pessoa/alteracao_imovel) e Jan–Fev/2026 marcados como Em Atraso',
    metricAfter:
      '0 erros estruturais em Março/Abril/Dezembro 2026 (restante apenas CAR externo quando ausente no OCR) + replicação em lote por SICAR-SP',
    impactBadge: 'ONR v1.3.0 Zero-Erro Estrutural · v2.6.38',
    technicalDetails:
      'Nenhuma alteração de privilégios ou acesso em SRVSIPLANIA (fiorix_reader read-only) ou SRVSQL (READ UNCOMMITTED + NOLOCK). Todos os novos parsers operam em memória sobre o texto OCR já coletado em somente leitura e respeitam rigorosamente imoveis-rurais-onr.schema.json e imoveis-urbanos-onr.schema.json (v1.3.0).',
    commandsSnippet: `-- Validação estrita do JSON ITN 003 v1.3.0 executada em memória:
-- Rural (tipo_imovel=2): cib explícito (string | null), dados_pessoa[], ato=4/5 condicionais
-- Urbano (tipo_imovel=1): cif (string), dados_imovel[0] com tipo_logradouro/numero_logradouro/cep/area_m2, dados_pessoa[]`,
    rollbackPlan:
      'Reverter target_version para v2.6.37 em /sistema/operacoes caso necessário; dados já salvos na memória permanente de imóveis permanecem preservados.',
    authorName: 'Henrique C. F. Gama + Antigravity',
    updatedAtIso: '2026-12-08T17:30:00.000Z',
  },
  {
    id: 'imp-2026-12-08-mapa-registral-parser-data-ato-gin-v2637',
    source: 'OFICIAL_CODIGO',
    server: 'SRVSIPLANIA',
    category: 'IA_OCR_PESQUISA',
    status: 'ATIVO',
    title:
      'Mapa Registral v2.6.37: Parser Estrito de Cabeçalho (data_ato vs Prenotação), Filtro CND INSS e Consulta GIN por Frase no SiplanIA',
    implementedAt: '2026-12-08',
    connectorVersion: 'v2.6.37',
    summarySimple:
      'Refinamos o extrator somente leitura da Central Mapa Registral no SRVSIPLANIA (PostgreSQL 18) para classificar cada ato estritamente pela data de prática do ato no cabeçalho registral (em vez de confundir com a data de prenotação ou trânsito em julgado), extrair numero_ato sem falsos matches em citações internas, descartar CND de obra perante o INSS (ex.: Mat. 11628 Av.37) e eliminar o truncamento do LIMIT 250 usando busca combinada GIN por frase mensal.',
    problemBefore:
      'Na auditoria ao vivo de 03/2026, matrículas com atos em 04/2026 ou 05/2026 (237997, 237998, 252162, 162231) entravam em 03/2026 por causa da data da prenotação/trânsito em julgado; a Mat. 7381 exibia 18/03/2026 (prenotação) em vez de 30/03/2026; a Mat. 209114 lia R.10 de citação interna em vez de R.14; a Mat. 11628 (CND aferição INSS de obra) passava como ente federal; e LIMIT 250 antes do filtro de data podia truncar matrículas altas.',
    solutionApplied:
      '1) No fiorix-connector v2.6.37 (src/db/mapa-registral-readonly.ts): criado parseActHeaderMatches exigindo cabeçalho registral real ((Av|R). NN, em DD de <mês> de AAAA), separando data_ato da data_protocolo_prenotacao (com normalização de acentos em PRENOTAÇÃO), lendo numero_ato estritamente do cabeçalho, ampliando o descarte de CND (aferição) / regularidade perante o INSS em obras particulares e filtrando o índice GIN em SRVSIPLANIA com phraseto_tsquery(portuguese, "<mês> de <ano>") sem truncamento; 2) No FIORIX (connector-audit.ts): reauditar competência remove automaticamente itens obsoletos ainda não revisados manualmente, preservando revisões humanas.',
    metricBefore:
      '28 itens em 03/2026 com datas de prenotação/atos de outros meses (237997/237998/162231/11628) e citação interna R.10 em 209114',
    metricAfter:
      'Extração 100% pela data e número do cabeçalho real do ato · GIN em ~40–350 ms sem truncamento · Limpeza automática de obsoletos não revisados',
    impactBadge: 'Acurácia ITN 003 · Connector v2.6.37',
    technicalDetails:
      'Mantida execução 100% somente leitura em SRVSIPLANIA (fiorix_reader, default_transaction_read_only=on, statement_timeout=10000 ms) e SRVSQL (READ UNCOMMITTED, WITH (NOLOCK), LOCK_TIMEOUT 2000). A consulta combinada to_tsquery(...) && phraseto_tsquery(portuguese, $4) explora o índice GIN public.matricula.textotsvector diretamente antes da leitura de public.matricula_pagina.',
    commandsSnippet: `-- Consulta GIN por frase mensal somente leitura em SRVSIPLANIA\\SiplanIA (v2.6.37):
SELECT m.id::bigint AS id, m.numero::int AS numero
FROM public.matricula m
WHERE (m.tipos_de_documentos_id = 1 OR m.tipos_de_documentos_id IS NULL)
  AND m.numero BETWEEN 1 AND 99999999
  AND m.textotsvector @@ (
    to_tsquery('portuguese', 'INCRA | CCIR | NIRF | CIB | SIGEF | rural')
    && phraseto_tsquery('portuguese', 'marco de 2026')
  )
LIMIT 300;`,
    rollbackPlan:
      'Reverter target_version para v2.6.36 no selector OTA em /sistema/operacoes ou restaurar a versão anterior de mapa-registral-readonly.ts; nenhuma alteração estrutural de banco ou permissão foi necessária.',
    authorName: 'Henrique C. F. Gama + Antigravity',
    updatedAtIso: '2026-12-08T16:30:00.000Z',
  },
  {
    id: 'imp-2026-12-08-central-mapa-registral-itn003-siplania-ro',
    source: 'OFICIAL_CODIGO',
    server: 'GERAL',
    category: 'IA_OCR_PESQUISA',
    status: 'ATIVO',
    title:
      'Central Mapa Registral (Prov. CNJ 195/2025 · ITN 003 v1.3.0) com Auditoria Somente Leitura no SiplanIA + WEBRI',
    implementedAt: '2026-12-08',
    connectorVersion: 'v2.6.36',
    summarySimple:
      'Criamos a Central Mapa Registral no FIORIX integrada em modo estritamente somente leitura ao OCR das matrículas no SRVSIPLANIA (PostgreSQL 18) e ao SRVSQL (WEBRI) para auditar atos rurais (INCRA/CCIR/CAR) e urbanos federais (União/INSS/SPU) exigidos pela ITN 003 v1.3.0 do ONR. O módulo embute o motor oficial do Validador ONR v1.3.0, mantém memória permanente por matrícula (evitando redigitar CAR federal nos próximos meses) e gera lotes JSON separados, comprovantes PDF com SHA-256 e declarações de ausência auditáveis.',
    problemBefore:
      'O módulo ITN 003 do Siplan WebRI (20.45.00) retornava falso zero para os meses de 2026 devido a bug no filtro de data e falta de classificação de imóveis rurais de Guaianases e operações diretas do INSS, gerando risco de atraso e Declaração de Ausência indevida no Portal Mapa ONR.',
    solutionApplied:
      '1) No fiorix-connector (src/db/mapa-registral-readonly.ts + worker mapa_registral_auditar): consultas FTS GIN em SRVSIPLANIA\\SiplanIA (fiorix_reader, default_transaction_read_only=on) combinadas com enriquecimento WEBRI (READ UNCOMMITTED, WITH (NOLOCK), LOCK_TIMEOUT 2000), filtrando garantias/penhoras/CND INSS/ex-IAPI/homônimos e nunca gravando SICAR-SP 14 dígitos no campo car; 2) No FIORIX (/mapa-registral): 4 tabelas PostgreSQL isoladas por tenantId com RLS Deny-by-Default, motor oficial offline ONR v1.3.0 (validatePropertyImport) encapsulado em TypeScript, separação estrita Rural (tipo 2) vs Urbano (tipo 1), cálculo automático de CNM (Prov. 143/2023), comprovantes PDF/Excel e controle anual de adimplência.',
    metricBefore: 'Siplan WebRI 20.45.00: falso zero em Março–Dezembro/2026 · Sem validador ONR integrado',
    metricAfter:
      'Auditoria direta SiplanIA+WEBRI read-only · Validador oficial ONR v1.3.0 embarcado (0 erros) + trilha de comprovantes',
    impactBadge: 'Prov. CNJ 195/2025 + ONR v1.3.0',
    technicalDetails:
      'A execução do job mapa_registral_auditar em SRVSIPLANIA (10.0.0.6) utiliza apenas fiorix_reader com default_transaction_read_only=on, statement_timeout=10000 ms, lock_timeout=2000 ms e CTEs MATERIALIZED com LIMIT seguro sobre public.matricula.textotsvector. O enriquecimento opcional em SRVSQL (10.0.0.25) opera sob SET TRANSACTION ISOLATION LEVEL READ UNCOMMITTED, LOCK_TIMEOUT 2000 e WITH (NOLOCK), sem chamar procedures que escrevam tblWRILogOcorrencias.',
    commandsSnippet: `-- Consulta somente leitura no SRVSIPLANIA\\SiplanIA (fiorix_reader, default_transaction_read_only=on):
SELECT m.id::bigint AS id, m.numero::int AS numero
FROM public.matricula m
WHERE (m.tipos_de_documentos_id = 1 OR m.tipos_de_documentos_id IS NULL)
  AND m.textotsvector @@ to_tsquery('portuguese', 'INCRA | CCIR | NIRF | CIB | SIGEF | rural')
LIMIT 250;`,
    rollbackPlan:
      'Desativar o item mapa_registral_central em Permissões de Navegação ou reverter a tag/versão do fiorix-connector; as 4 tabelas fiorix_mapa_registral_* são aditivas e isoladas por tenant_id.',
    authorName: 'Henrique C. F. Gama + Antigravity',
    updatedAtIso: '2026-12-08T15:05:00.000Z',
  },
  {
    id: 'imp-2026-12-07-srvsiplania-zabbix-os-telemetry-v2-6-35',
    source: 'OFICIAL_CODIGO',
    server: 'SRVSIPLANIA',
    category: 'OBSERVABILIDADE',
    status: 'ATIVO',
    title:
      'Telemetria OS (CPU, RAM, Uptime e SSD C:\\) Ativa no SRVSIPLANIA via Zabbix Agent 2 7.0 LTS (:10050) — v2.6.35',
    implementedAt: '2026-12-07',
    connectorVersion: 'v2.6.35',
    summarySimple:
      'Padronizamos os 3 mini-cards da Central de Operações (CPU, RAM livre e Menor Disco + sinal de serviço) e concluímos a instalação e validação ao vivo do Zabbix Agent 2 7.0 LTS no SRVSIPLANIA (10.0.0.6). Agora o FIORIX Connector v2.6.35 lê em tempo real CPU, memória RAM, Uptime e SSD C:\\ do SRVSIPLANIA pela porta TCP 10050 restrita ao IP do SRVFILES (10.0.0.40), sem abrir WMI/WinRM e sem salvar senhas do Windows.',
    problemBefore:
      'No SRVSIPLANIA (10.0.0.6), apenas o PostgreSQL (:5432) respondia ao Briefing Matinal, mantendo WinRM/WMI fechados no firewall e sem agente Zabbix instalado — deixando CPU, RAM e SSD C:\\ (299,45 GB) sem leitura nos painéis.',
    solutionApplied:
      '1) Padronização visual dos 3 servidores em MorningBriefingSummaryCard.tsx no formato internacional USE + Golden Signal (CPU | RAM livre | Menor Disco + linha de serviço); 2) Nova função collectZabbixWindowsHostTelemetry em zabbix-client.ts integrada a collectSrvsiplaniaSection (v2.6.35) consultando agent.ping, system.cpu.util, system.cpu.num, vm.memory.size[total|available], system.uptime e vfs.fs.size[C:,total|free] via TCP 10050; 3) Instalação do Zabbix Agent 2 7.0 LTS no SRVSIPLANIA (SERVER=10.0.0.40, HOSTNAME=SRVSIPLANIA, LISTENPORT=10050) com regra de firewall restrita a RemoteAddress 10.0.0.40 e validação ao vivo em produção.',
    metricBefore: 'SRVSIPLANIA: somente métricas PostgreSQL :5432 (CPU/RAM/Disco OS sem leitura)',
    metricAfter:
      'Zabbix CONNECTED (cimAvailable=true) · CPU 39,2% (4 vCPUs) · RAM livre 17,2 / 21,5 GB (20% uso) · SSD C:\\ 217,87 / 299,45 GB (72,8%) · Uptime 202.510 s',
    impactBadge: '3/3 Servidores 100% Medidos · v2.6.35',
    technicalDetails:
      'Validação ao vivo registrada em 2026-12-07T21:17:00.804Z pelo SrvFiles (v2.6.35 ACTIVE) em infra_briefing_live_state: cimAvailable=true (cimError=null), osCaption="Windows Server (via Zabbix Agent 2)", vcpuCount=4, cpuPercent=39.2, totalRamMb=21999, freeRamMb=17601.9 (usedRamPercent=20), osUptimeSeconds=202510, volume C:\\ ("SSD SiplanIA") com 217,87 GB livres de 299,45 GB (72,8%), ao lado de PostgreSQL 18.7 (18,7 GB, Cache Hit 97,62%, 11 conexões). Portas WMI/WinRM seguem fechadas, system.run[*] bloqueado por padrão e nenhuma senha Windows é armazenada.',
    commandsSnippet: `# Instalação oficial somente-leitura passiva do Zabbix Agent 2 no SRVSIPLANIA (10.0.0.6) restrita ao SRVFILES (10.0.0.40):
# msiexec /i zabbix_agent2-7.0-latest-windows-amd64-openssl.msi /qn SERVER=10.0.0.40 HOSTNAME=SRVSIPLANIA LISTENPORT=10050
# New-NetFirewallRule -DisplayName "Zabbix Agent 2 (FIORIX SRVFILES 10.0.0.40)" -Direction Inbound -Protocol TCP -LocalPort 10050 -RemoteAddress 10.0.0.40 -Action Allow`,
    rollbackPlan:
      'Remover a regra de firewall/serviço Zabbix Agent 2 em 10.0.0.6 ou reverter target_version para v2.6.34; sem WMI/Zabbix, o FIORIX volta a exibir apenas métricas PostgreSQL sem erros.',
    authorName: 'Henrique C. F. Gama + Antigravity',
    updatedAtIso: '2026-12-07T21:18:00.000Z',
  },
  {
    id: 'imp-2026-12-04-srvfiles-ha-isolation-failover-v2-6-34',
    source: 'OFICIAL_CODIGO',
    server: 'SRVFILES',
    category: 'ALTA_DISPONIBILIDADE',
    status: 'ATIVO',
    title: 'Retorno do SrvFiles para ACTIVE e Isolamento de Telemetria em Failover (v2.6.34)',
    implementedAt: '2026-12-04',
    connectorVersion: 'v2.6.34',
    summarySimple:
      'Restabelecemos o servidor oficial SrvFiles (10.0.0.40) como conector ACTIVE (deixando HCFG-001 apenas como Hot-Standby) e blindamos o FIORIX e o FIORIX Connector v2.6.34 para que, mesmo se uma estação reserva assumir temporariamente, os recursos da estação (como RAM livre e disco B:\\) nunca sejam exibidos como se fossem do servidor SRVFILES.',
    problemBefore:
      'Em 04/12/2026, o nó secundário HCFG-001 (10.0.0.143) estava promovido como ACTIVE enquanto SrvFiles (10.0.0.40) permanecia em STANDBY. Como collectSrvfilesSection() lia os.freemem() e volumes locais do host ativo, o Briefing Matinal exibiu falso alerta crítico ("Memória livre baixa no SRVFILES: 1,6 GB livres" e disco B: 86,6 GB), além de os badges Crítico/Saudável sobreporem o IP nos mini-cards da Central de Operações.',
    solutionApplied:
      '1) Chaveamento imediato de SrvFiles (10.0.0.40) para ACTIVE e HCFG-001 (10.0.0.143) para STANDBY mantido em Seletor Manual; 2) Atualização do fiorix-connector para v2.6.34 com detecção de host local em infra-briefing-telemetry.ts (isLocalHostSrvfiles): quando em failover, consulta SRVFILES (10.0.0.40) remotamente por CIM/TCP sem usar métricas locais da estação; 3) Trava no endpoint POST /api/v1/operacoes/briefing-matinal rejeitando ingestão de nós em STANDBY/PAUSED (HTTP 202); 4) Ajuste de layout truncate em MorningBriefingSummaryCard.tsx.',
    metricBefore: 'HCFG-001 (10.0.0.143) como ACTIVE · falso crítico 1,6 GB RAM / disco B:\\ no card SRVFILES',
    metricAfter: 'SrvFiles (10.0.0.40) ACTIVE · HCFG-001 STANDBY · Failover isolado em v2.6.34 + trava ACTIVE-only na API',
    impactBadge: 'HA Restaurado + v2.6.34 OTA',
    technicalDetails:
      'A trava backend em src/app/api/v1/operacoes/briefing-matinal/route.ts consulta public.fiorix_connector_ha_nodes antes de chamar ingestInfraBriefingSample, retornando HTTP 202 (ignored: true) se operational_state <> ACTIVE. No conector v2.6.34, collectSrvfilesSection usa targetHost = process.env.SRVFILES_HOST || 10.0.0.40 sempre que o host executor não for o próprio SRVFILES.',
    commandsSnippet: `-- Verificação do estado HA dos conectores (somente leitura):
SELECT connector_id, hostname, role, operational_state, priority, update_status, updated_at
FROM public.fiorix_connector_ha_nodes
ORDER BY priority ASC;`,
    rollbackPlan:
      'Caso seja necessário chaveamento manual de emergência, clicar em "Tornar Ativo" no nó HCFG-001 na Central de Operações (mantendo v2.6.34 para consulta remota do SRVFILES) ou reverter target_version para v2.6.33 se houver regressão.',
    authorName: 'Henrique C. F. Gama + Antigravity',
    updatedAtIso: '2026-12-04T12:35:00.000Z',
  },
  {
    id: 'imp-2026-12-02-srvsql-limpeza-logs-disco-c',
    source: 'OFICIAL_CODIGO',
    server: 'SRVSQL',
    category: 'PERFORMANCE',
    status: 'ATIVO',
    title: 'Higienização Segura de Logs Antigos e Lixeira no Volume C:\\ do SRVSQL (+7,02 GB livres)',
    implementedAt: '2026-12-02',
    connectorVersion: 'v2.6.33',
    summarySimple:
      'Liberamos 7,02 GB de espaço em disco no volume C:\\ (SO / PageFile) do SRVSQL removendo apenas logs com mais de 90 dias do IIS e do Power BI Gateway e esvaziando a Lixeira do Windows, sem interromper nenhum serviço e preservando integralmente o MySQL local e demais sistemas.',
    problemBefore:
      'Após a habilitação da leitura dos volumes C:\\ e E:\\ via Zabbix Agent 2, o Briefing Matinal sinalizou C:\\ com 59,47 GB livres de 299,51 GB (19,9%), abaixo da meta preventiva de 20%, devido a acúmulo de logs antigos (> 90 dias) em C:\\inetpub\\logs (6,33 GB) e Power BI Gateway (2,32 GB) + Lixeira (3,11 GB).',
    solutionApplied:
      '1) Auditoria somente leitura com robocopy /L /XJ preservando integralmente C:\\SPCM\\mysql-5.7.22-winx64 (49,81 GB); 2) Remoção exclusiva de arquivos *.log com mais de 90 dias em C:\\inetpub\\logs e C:\\Users\\PBIEgwService\\AppData\\Local\\Microsoft\\On-premises data gateway; 3) Esvaziamento da Lixeira via Clear-RecycleBin.',
    metricBefore: 'C:\\ 59,47 GB livres / 299,51 GB (19,9% · Atenção Preventiva)',
    metricAfter: 'C:\\ 66,49 GB livres / 299,51 GB (22,2% · Saudável · +7,02 GB livres)',
    impactBadge: '+7,02 GB Livres em C:\\ (Online)',
    technicalDetails:
      'Operação online em horário comercial sem reinício de serviços. Pastas de aplicação ativa (C:\\SPCM\\mysql-5.7.22-winx64, C:\\SPCM\\wildfly, C:\\Siplan, C:\\temp) não foram modificadas; foram removidos somente arquivos *.log anteriores a 90 dias nos diretórios de log do IIS e On-premises Data Gateway.',
    commandsSnippet: `# Limpeza segura em C:\\ no SRVSQL (somente *.log > 90 dias + Lixeira):
$cut = (Get-Date).AddDays(-90)
Clear-RecycleBin -Force -EA 0
Get-ChildItem C:\\inetpub\\logs -Recurse -File -Filter *.log -EA 0 |
  Where-Object { $_.LastWriteTime -lt $cut } | Remove-Item -Force -EA 0
Get-ChildItem 'C:\\Users\\PBIEgwService\\AppData\\Local\\Microsoft\\On-premises data gateway' -Recurse -File -Filter *.log -EA 0 |
  Where-Object { $_.LastWriteTime -lt $cut } | Remove-Item -Force -EA 0`,
    rollbackPlan:
      'Não aplicável para logs históricos (> 90 dias); os serviços IIS e Power BI Gateway seguem gerando novos arquivos de log normalmente para o período corrente.',
    authorName: 'Henrique C. F. Gama + Antigravity',
    updatedAtIso: '2026-12-02T13:52:00.000Z',
  },
  {
    id: 'imp-2026-12-02-srvsql-hardening-briefing-zabbix-lpim-v2-6-33',
    source: 'OFICIAL_CODIGO',
    server: 'SRVSQL',
    category: 'OBSERVABILIDADE',
    status: 'ATIVO',
    title: 'Blindagem do Briefing Matinal e Coleta SRVSQL (Filtro BRKR TASK, Volumes C:/E: Zabbix e LPIM v2.6.33)',
    implementedAt: '2026-12-02',
    connectorVersion: 'v2.6.33',
    summarySimple:
      'Corrigimos o falso alerta vermelho no Briefing Matinal após o reinício do SQL Server, removemos contradições no resumo de memória e preparamos o conector para ler os discos C:\\ e E:\\ (BKP_SQL) via Zabbix Agent 2 e exibir explicitamente a memória física bloqueada pelo SQL Server (LPIM). Antes, 3 tarefas internas normais do próprio SQL Server (Service Broker nos SPIDs 51, 52 e 53) eram confundidas com queries presas de usuários; agora apenas processos reais de usuários são monitorados.',
    problemBefore:
      '1) Após reinício do SQL Server 2012 SP4, 3 threads internas do Service Broker (BRKR TASK em status background, SPIDs 51–53, QueryText NULL) dispararam falso alerta crítico "3 query(s) rodando há mais de 2 minutos"; 2) O banner Destaques Positivos exibia "zero pressão de memória" mesmo quando o checklist de RAM do Windows estava em WARNING; 3) A barra de memória do Briefing exibia texto fixo "(Buffer SQL 48 GB)" após a redução online para 43 GB; 4) Apenas o volume D:\\ vinha via DMVs do SQL Server, deixando C:\\ e E:\\ (BKP_SQL) de fora; 5) Faltava evidenciar locked_page_allocations_kb (LPIM ativo) nos painéis.',
    solutionApplied:
      '1) Filtro explícito em todas as DMVs de sys.dm_exec_requests (INNER JOIN sys.dm_exec_sessions s com s.is_user_process = 1, r.status <> \'background\', r.session_id <> @@SPID e exclusão de comandos internos como BRKR TASK/CHECKPOINT/LAZY WRITER); 2) Coerência no motor de Destaques Positivos exigindo status OK de RAM no Windows e Memory Grants Pending = 0; 3) Novo cliente passivo Zabbix Agent 2 (porta TCP 10050, ZBXD\\x01 para vfs.fs.size[C:|D:|E:,total|free]) + whitelist aplicada no SRVSQL em zabbix_agent2.conf (Server=10.0.0.63,10.0.0.40) e mesclagem com CIM em infra-briefing-telemetry.ts e srvsql-telemetry.ts; 4) Uso consistente de physical_memory_in_use_kb e exposição de locked_page_allocations_kb (LPIM) no Briefing Matinal e Performance do SRVSQL.',
    metricBefore: 'Falso crítico: 3 queries > 2m (SPIDs 51–53 BRKR TASK) · Banner contraditório · Somente D:\\ via DMV',
    metricAfter: '0 falsos positivos · Zabbix CONNECTED · Volumes C:\\ (59,5/299,5 GB · 19,9%), D:\\ (1.103,9/1.599,9 GB · 69%) e E:\\ (1.870,1/1.999,9 GB · 93,5%) + LPIM',
    impactBadge: 'Zero Falsos Alertas + C:/D:/E: · v2.6.33 OTA',
    technicalDetails:
      'Em fiorix-connector v2.6.33 (zabbix-client.ts, infra-briefing-telemetry.ts e srvsql-telemetry.ts) o coletor passa a distinguir sessões de usuário de tarefas internas de sistema, utiliza exclusivamente pm.physical_memory_in_use_kb para workingSetMb/sqlProcessWorkingSetMb (em vez de espaço virtual committed_mb) e coleta volumes C:\\ e E:\\ via Zabbix :10050 ou fallback CIM/WMI sem descartar os demais volumes quando D:\\ vier do SQL Server. Após inclusão de 10.0.0.40 (SRVFILES) na diretiva Server= de C:\\Program Files\\Zabbix Agent 2\\zabbix_agent2.conf em 02/12/2026 (com backup .bak preservado), o probe no FIORIX passou para CONNECTED com leitura em tempo real dos 3 volumes.',
    commandsSnippet: `-- Filtro obrigatório em DMVs de execução no SRVSQL (somente leitura):
SELECT COUNT(*) AS zombie_queries_count
FROM sys.dm_exec_requests r WITH (NOLOCK)
INNER JOIN sys.dm_exec_sessions s WITH (NOLOCK) ON r.session_id = s.session_id
WHERE s.is_user_process = 1
  AND r.status <> 'background'
  AND r.session_id <> @@SPID
  AND UPPER(ISNULL(r.command, '')) NOT IN (
    'BRKR TASK', 'BRKR EVENT HNDLR', 'CHECKPOINT', 'LAZY WRITER',
    'LOG WRITER', 'RECOVERY WRITER', 'SIGNAL HANDLER', 'LOCK MONITOR'
  )
  AND r.total_elapsed_time >= 120000;

# Whitelist aplicada no SRVSQL (10.0.0.25) em C:\\Program Files\\Zabbix Agent 2\\zabbix_agent2.conf (backup em .bak):
# Server=10.0.0.63,10.0.0.40
# ServerActive=10.0.0.61
# Start-Service "Zabbix Agent 2"`,
    rollbackPlan:
      'Restaurar zabbix_agent2.conf.bak no SRVSQL se necessário (Copy-Item "...zabbix_agent2.conf.bak" "...zabbix_agent2.conf" -Force; Restart-Service "Zabbix Agent 2") e reverter target_version para v2.6.32 no catálogo HA do conector caso haja qualquer regressão de coleta.',
    authorName: 'Henrique C. F. Gama + Antigravity',
    updatedAtIso: '2026-12-02T13:26:00.000Z',
  },
  {
    id: 'imp-2026-12-01-srvsql-max-server-memory-43gb',
    source: 'OFICIAL_CODIGO',
    server: 'SRVSQL',
    category: 'PERFORMANCE',
    status: 'ATIVO',
    title: 'Rebalanceamento Online de Max Server Memory no SRVSQL (48 GB → 43 GB)',
    implementedAt: '2026-12-01',
    connectorVersion: 'v2.6.32',
    summarySimple:
      'Liberamos cerca de 4,5 GB extras de memória RAM para o Windows Server do SRVSQL sem reiniciar nenhum serviço e sem desconectar usuários. O SQL Server tinha teto de 48 GB de um total de 72,3 GB, enquanto outros processos no mesmo servidor (como DCExportacao.Service, 4 instâncias Java e o IIS do WebRI) usavam cerca de 20 GB, deixando apenas 4,25 GB livres. Reduzindo o limite do SQL Server para 43 GB em execução, a memória livre dobrou para 8,70 GB mantendo o cache do banco super folgado (PLE > 13.200 s).',
    problemBefore:
      'O Briefing Matinal sinalizou atenção preventiva para memória livre baixa no Windows do SRVSQL: restavam apenas 4.353 MB (4,25 GB) livres de 72,3 GB físicos (uso de 94%, pressão ALTA e Commit em 87,4%), porque o SQL Server ocupava 49.227 MB (teto max server memory = 49.152 MB / 48 GB) ao lado de processos concorrentes no servidor.',
    solutionApplied:
      '1) Mapeamento dos maiores consumidores no Windows do SRVSQL (DCExportacao.Service: 5,48 GB; 4× java: 4,10 GB somados; IIS w3wp: 1,01 GB; mysqld: 0,97 GB; Siplan_eREG: 0,95 GB; Microsoft.PowerBI.EnterpriseGateway: 0,78 GB); 2) Ajuste dinâmico online via sp_configure para max server memory (MB) = 44032 (43 GB) com RECONFIGURE em execução no SSMS, devolvendo ~4,5 GB imediatos ao Windows sem reinício do SQL Server.',
    metricBefore: 'RAM livre SO: 4,25 GB (94% uso · ALTA) · Commit 87,4% · Max SQL 49.152 MB (48 GB)',
    metricAfter: 'RAM livre SO: 8,70 GB (88% uso · MODERADA) · Commit 82,8% · PLE 13.230 s · Max SQL 44.032 MB (43 GB)',
    impactBadge: '+4,5 GB Livres no Windows (Online)',
    technicalDetails:
      'Na telemetria coletada logo após o RECONFIGURE (17:17:22 UTC), totalServerMemoryMb caiu de 49.227 MB para 44.623 MB (target 44.032 MB), availablePhysicalMb subiu de 4.353 MB para 8.906 MB, usedPercent caiu de 94% para 88%, commitPercent reduziu de 87,4% para 82,8%, Buffer Cache Hit manteve 99,81%, PLE em 13.230 s, Memory Grants Pending = 0 e CPU em 8%. Em powershell Get-Process, sqlservr.exe aparece com Working Set ~0,48 GB por operar com Lock Pages in Memory (AWE).',
    commandsSnippet: `-- Ajuste online no SRVSQL (sem reinício do SQL Server):
EXEC sp_configure 'show advanced options', 1;
RECONFIGURE;
EXEC sp_configure 'max server memory (MB)', 44032;
RECONFIGURE;

SELECT name, value_in_use AS MB_em_uso
FROM sys.configurations
WHERE name = 'max server memory (MB)';

-- Levantamento somente leitura de processos no Windows do SRVSQL:
-- Get-Process | Sort-Object WorkingSet64 -Descending | Select-Object -First 12 Name, Id, @{N='RAM_GB';E={[math]::Round($_.WorkingSet64/1GB,2)}}`,
    rollbackPlan:
      'Reverter online sem reinício via EXEC sp_configure \'max server memory (MB)\', 49152; RECONFIGURE; caso o PLE caia abaixo de 1.000 s ou ocorram Memory Grants pendentes.',
    authorName: 'Henrique C. F. Gama + Antigravity',
    updatedAtIso: '2026-12-01T17:18:00.000Z',
  },
  {
    id: 'imp-2026-11-25-srvfiles-connector-v2-6-32-wal-chunk-bytes',
    source: 'OFICIAL_CODIGO',
    server: 'SRVFILES',
    category: 'ALTA_DISPONIBILIDADE',
    status: 'ATIVO',
    title: 'Fila SQLite WAL: Chunking por Orçamento de Bytes (2,5 MB) e Expurgo de Lotes REURB Superados (v2.6.32)',
    implementedAt: '2026-11-25',
    connectorVersion: 'v2.6.32',
    summarySimple:
      'Resolvemos o alerta de "1 lote em retry automático no SQLite WAL (REURB_REGULARIZACOES)" no SRVFILES sem perder nenhum dado. Um lote antigo tinha um bloco maior que o limite aceito pela API na nuvem e ficava em nova tentativa contínua mesmo depois de sincronizações mais novas já terem atualizado todas as 154 regularizações. Agora o FIORIX Connector limita cada pacote pelo tamanho real em bytes (2,5 MB), divide automaticamente pacotes que excederem o limite e limpa lotes antigos já superados por uma reconciliação bem-sucedida.',
    problemBefore:
      'Um lote incremental legado de REURB_REGULARIZACOES (b6ab35e4-378d-46a4-b918-c7b4b461bc26) havia ficado preso no SQLite WAL do SRVFILES com mais de 642 tentativas por receber HTTP 413 (Payload Too Large — um chunk de 10 registros com textos OCR extensos ultrapassava 4,5 MB). Como o planejador de chunks só considerava quantidade de registros e o SQLite só removia o lote se aquele batch_id exato concluísse, ele permanecia em loop mesmo após reconciliações diárias posteriores entregarem todas as 154 regularizações.',
    solutionApplied:
      'Publicamos a versão OTA v2.6.32 do fiorix-connector no SRVFILES com três proteções definitivas: 1) Planejamento de chunks em chunkRetry.ts por orçamento de bytes (máx. 2,5 MB UTF-8 por pacote) além da contagem de registros; 2) Re-fatiamento automático dos registros não confirmados pela metade quando qualquer chunk retornar HTTP 413 (quarentenando apenas se 1 registro isolado exceder o limite); 3) Limpeza automática (pruneSupersededFailedBatches) de lotes antigos em erro no SQLite WAL sempre que houver reconciliação ou envio snapshot mais recente concluído para a mesma fonte.',
    metricBefore: '1 lote em retry contínuo (642+ tentativas · HTTP 413 · 19 chunks pendentes)',
    metricAfter: '0 lotes pendentes · 0 erros na fila SQLite WAL · chunks limitados a <= 2,5 MB',
    impactBadge: 'Fila WAL Zerada · v2.6.32 OTA',
    technicalDetails:
      'Ajuste concentrado no agente fiorix-connector (src/services/chunkRetry.ts, src/db/queue.ts e src/services/scheduler.ts) preservando 100% do acesso somente leitura ao SRVSQL e SRVSIPLANIA. O artefato OTA (index.js.gz + manifest.json com SHA-256) foi publicado no FIORIX SaaS e aplicado no serviço Windows do SRVFILES.',
    commandsSnippet: `-- Auditoria somente leitura da fila/telemetria e histórico de atualização OTA do SRVFILES no PostgreSQL do FIORIX:
SELECT connector_id, operational_state, target_version, update_status, update_message, updated_at
FROM public.fiorix_connector_ha_nodes
WHERE hostname = 'SrvFiles';

SELECT connector_id, queue_pending, queue_failed, details->'sqlite'->'chunks' AS chunks, created_at
FROM public.fiorix_connector_telemetry
ORDER BY created_at DESC
LIMIT 3;`,
    rollbackPlan:
      'Em caso de regressão no agente, o self-updater restaura automaticamente o binário anterior (dist.rollback/index.js) e também é possível reapontar target_version para v2.6.31 no catálogo HA do tenant.',
    authorName: 'Henrique C. F. Gama + Antigravity',
    updatedAtIso: '2026-11-25T20:30:00.000Z',
  },
  {
    id: 'imp-2026-11-19-srvsql-siplania-central-reurb-onr',
    source: 'OFICIAL_CODIGO',
    server: 'GERAL',
    category: 'IA_OCR_PESQUISA',
    status: 'ATIVO',
    title: 'Central REURB Integrada (WEBRI + OCR SiplanIA) & Exportador ONR v1.4 Somente Leitura',
    implementedAt: '2026-11-19',
    connectorVersion: 'v2.6.31',
    summarySimple:
      'Criamos a Central REURB no FIORIX integrada em modo estritamente somente leitura ao SRVSQL (WEBRI) e ao OCR das matrículas no SRVSIPLANIA (PostgreSQL 18). Agora a equipe acompanha regularizações fundiárias por painel mensal/anual, consulta matrículas derivadas, identifica pendências antes do envio e gera arquivos JSON validados conforme o Manual ONR v1.4 — sempre revalidando ao vivo pelo Connector e bloqueando a exportação se o serviço local estiver indisponível.',
    problemBefore:
      'A conferência de lotes de Regularização Fundiária Urbana (REURB-S, REURB-E e art. 69) para o Ofício Eletrônico do ONR exigia execução manual de scripts SQL no SSMS, leitura manual de imagens/OCR de matrículas para separar áreas públicas (APMs e sistema viário) das unidades autônomas, ausência de painel histórico mensal/anual e risco de inconsistência com as regras do Manual ONR v1.4 (tipoLocalizacao, limite de 30 caracteres em bairro, datas opcionais em derivadas e remoção de derivados não autônomos).',
    solutionApplied:
      '1) No fiorix-connector (SRVFILES): consolidamos sql/reurb_onr_importar_em_lote.sql com @ModoCentral=1 e src/db/reurb-readonly.ts lendo SRVSQL\\WEBRI (readOnlyIntent, READ UNCOMMITTED, NOLOCK, LOCK_TIMEOUT 2000, gravação restrita a #temp em tempdb) e SRVSIPLANIA\\SiplanIA (fiorix_reader, default_transaction_read_only=on, busca indexada numero=ANY($1)), incluindo reconhecimento de bairro no cabeçalho IMÓVEL (<= 30 chars, inclusive Núcleo/Jardim/Vila/bairro tradicional), vínculo OCR multimatrícula com janela estendida (12.000 chars) e tolerância a ruído OCR, classificação separada de unidades pendentes de titulação (art. 44 § 8º) evitando falsas matrizes, filtro rigoroso de cabeçalho IMÓVEL para não marcar apartamentos/lotes em Vielas como via pública, fallback de distrito via subdistrito, abreviação padronizada (Cj.Hab./Jd./Vl./Pq.) e desempate normalizado pelas derivadas (>= 60%) ou logradouros específicos, identificação de proprietário privado (tipoAgente=2) e filtro de falso positivo "confirmada pelo", e subdistrito GUAIANASES; sincronização automática em delta por hash + chunks de até 10 regularizações e job reurb_revalidar; 2) No FIORIX: modelamos 5 tabelas isoladas por tenant com RLS Deny-by-Default, módulo completo Painel/Consulta/Relatórios/Exportações em /reurb com filtros por coluna, impressão limpa dos registros filtrados e separação visual entre bloqueios, conferência e avisos INFO, geração única/lote com revalidação obrigatória fail-closed no Connector, confirmação manual de protocolo ONR e relatórios Excel (.xlsx) sanitizados.',
    metricBefore: 'Extração manual em SSMS · Sem painel/histórico · Sem validação cruzada WEBRI+OCR automática',
    metricAfter: 'Central REURB + Exportador ONR v1.4 · 154 regularizações reais sincronizadas (154 aptas, 0 pendentes de 2016 a 2026)',
    impactBadge: 'Central REURB + ONR v1.4 Ativos',
    technicalDetails:
      'Consultas ao SRVSQL\\WEBRI filtram atos de regularização (negócios 947 e 616) e aberturas derivadas (negócio 72) combinados à leitura indexada no SRVSIPLANIA (tabela public.matricula via fiorix_reader) para confirmar empreendimento, bairro, exclusão de APMs/vias públicas/condomínios intermediários e sinalização de campos para revisão humana. Na versão OTA v2.6.31 publicada para o SRVFILES (index.js.gz), o extrator separa unidades individuais pendentes de titulação (art. 44 § 8º Lei 13.465/2017) de matrículas matrizes, estende a janela de contexto OCR para 12.000 caracteres e tolera ruído OCR nas averbações de abertura ("Fcram abertas", ponto e vírgula e ponto final após matrícula), impede falsos positivos de VIA_PUBLICA em apartamentos/lotes situados em Vielas, adiciona fallback de distrito pelo subdistrito (ex.: Alto da Moóca) e tipoAgente=2 por proprietários privados, normaliza agrupamento de bairros das derivadas com abreviação padronizada Cj.Hab./Jd./Vl./Pq. para bairros > 30 caracteres e embute reurb_onr_importar_em_lote.sql em src/db/reurb-sql-embedded.ts. No FIORIX, todas as permissões seguem o catálogo NavPermissions V2 (reurb_central, reurb_exportar_json e reurb_confirmar_importacao), mantendo VISITANTE estritamente somente leitura.',
    commandsSnippet: `-- Verificação somente leitura das sessões de leitura REURB no SRVSQL e SRVSIPLANIA:
-- SRVSQL (WEBRI): isolamento READ UNCOMMITTED, LOCK_TIMEOUT 2000 e apenas tabelas #temp no tempdb.
SELECT session_id, status, transaction_isolation_level
FROM sys.dm_exec_sessions
WHERE program_name LIKE N'%fiorix%' OR login_name = N'fiorix_connector';

-- SRVSIPLANIA (SiplanIA PostgreSQL 18): usuário fiorix_reader em transação read-only.
SELECT usename, state, LEFT(query, 90) AS consulta
FROM pg_stat_activity
WHERE datname = 'SiplanIA' AND usename = 'fiorix_reader';`,
    rollbackPlan:
      'Desativar a flag de sincronização automática REURB no runtime directive do Connector e restringir a rota /reurb no catálogo de permissões do tenant (as tabelas fiorix_reurb_* no PostgreSQL são estritamente aditivas e o acesso ao WEBRI/SiplanIA é 100% somente leitura sem objetos persistentes).',
    authorName: 'Henrique C. F. Gama + Antigravity',
    updatedAtIso: '2026-11-19T19:15:00.000Z',
  },
  {
    id: 'imp-2026-11-18-srvsql-planguide-indices-arisp-indisp',
    source: 'OFICIAL_CODIGO',
    server: 'SRVSQL',
    category: 'PERFORMANCE',
    status: 'ATIVO',
    title: 'Plan Guide em Endereços (WEBRI) e 5 Índices Nonclustered em Tokens ARISP (ECKSISTEMAS) e Indisponibilidade CNIB',
    implementedAt: '2026-11-18',
    connectorVersion: 'v2.6.24',
    summarySimple:
      'Sem alterar uma única linha do sistema Siplan ou do integrador ARISP, destravamos a consulta de endereços mais pesada do WEBRI usando um guia nativo do SQL Server (Plan Guide) e criamos 5 índices cirúrgicos em tabelas de milhões de linhas de Tokens ARISP e Indisponibilidade CNIB que antes liam as tabelas inteiras do início ao fim.',
    problemBefore:
      '1) WEBRI.dbo.pr_PesquisarEnderecosPessoa (0xF76CC746F3E97A60) consumia 5,04 bilhões de leituras lógicas (869.649 páginas e 1.148 ms por chamada em 5.798 execuções = 6.391 s de CPU) por usar filtros catch-all CASE sem OPTION (RECOMPILE), ignorando o índice coberto IX_Perf_EnderecosPessoa_Cover; 2) ECKSISTEMAS.dbo.TOKENS_ARISP_RESPOSTAS (~6,55M linhas) estava em HEAP sem nenhum índice, forçando Table Scans de 23.021 páginas (192 ms a 1.085 ms por chamada, > 7.980 s de CPU acumulada); 3) WEBRI.ind.tblWRIProcessaIndisponibilidade (3,15M linhas) não possuía índice em FK_tblWRIAtualizacoesRecepcao_Id (472 ms e 31.431 páginas por chamada em 4.637 execuções).',
    solutionApplied:
      'Aplicado fora do horário de pico em 59 segundos (18:28 BRT) sem alterar procedures da Siplan: 1) Plan Guide PG_Perf_PesquisarEnderecosPessoa_Recompile (OBJECT, OPTION (RECOMPILE)) validado via sys.fn_validate_plan_guide; 2) Três índices Nonclustered em ECKSISTEMAS.dbo.TOKENS_ARISP_RESPOSTAS (IX_Perf_TokensArisp_Token, IX_Perf_TokensArisp_SnUtilizado, IX_Perf_TokensArisp_IdTabela); 3) Dois índices Nonclustered em WEBRI.ind (IX_Perf_ProcessaIndisp_FK_AtualizacoesRecepcao e IX_Perf_AtualizacoesRecepcao_Protocolo) com SORT_IN_TEMPDB = ON e MAXDOP = 2.',
    metricBefore: 'Endereços: 1.148 ms (869k págs) · ARISP: 192–1.085 ms (HEAP 6,55M) · CNIB: 472 ms (31k págs)',
    metricAfter: 'Plan Guide VALIDADO + 5 índices IX_Perf_* ATIVOS (Index Seek direto < 1–3 ms; plano genérico expurgado)',
    impactBadge: '1 Plan Guide + 5 Índices em 59s',
    technicalDetails:
      'Diagnóstico executado por query_hash e XML de planos em sys.dm_exec_query_stats / sys.dm_db_missing_index_details. Script versionado em fiorix-connector/sql/otimizacao_srvsql_queries_arisp_enderecos_indisp.sql. Em WEBRI, a extração exata com CRLF final foi validada byte a byte em sys.fn_validate_plan_guide (create_date 2026-11-18 18:26:36), expurgando imediatamente o plano genérico anterior do cache; em ind.tblWRIProcessaIndisponibilidade a coluna ExecutarProcedure (tipo TEXT) foi mantida fora de INCLUDE por compatibilidade SQL Server.',
    commandsSnippet: `-- Conferência do Plan Guide e índices IX_Perf_* em SRVSQL (somente leitura):
USE [WEBRI];
SELECT pg.name, pg.is_disabled, (SELECT COUNT(*) FROM sys.fn_validate_plan_guide(pg.plan_guide_id)) AS erros_validacao
FROM sys.plan_guides pg WHERE pg.name = N'PG_Perf_PesquisarEnderecosPessoa_Recompile';
SELECT OBJECT_SCHEMA_NAME(object_id) + '.' + OBJECT_NAME(object_id) AS tabela, name, type_desc
FROM sys.indexes WHERE name LIKE N'IX_Perf_%';`,
    rollbackPlan:
      'Remover o Plan Guide via sp_control_plan_guide @operation = N\'DROP\', @name = N\'PG_Perf_PesquisarEnderecosPessoa_Recompile\' e executar DROP INDEX nas 5 estruturas IX_Perf_* (bloco comentado em otimizacao_srvsql_queries_arisp_enderecos_indisp.sql; reversão instantânea em < 1s).',
    authorName: 'Henrique C. F. Gama + Antigravity',
    updatedAtIso: '2026-11-18T18:30:00.000Z',
  },
  {
    id: 'imp-2026-11-18-srvsql-spcm-epp-log-simple',
    source: 'OFICIAL_CODIGO',
    server: 'SRVSQL',
    category: 'PERFORMANCE',
    status: 'ATIVO',
    title: 'Saneamento do Transaction Log do Banco SPCM_EPP (75,3% LOG_BACKUP → 1,0% SIMPLE/NOTHING)',
    implementedAt: '2026-11-18',
    connectorVersion: 'v2.6.24',
    summarySimple:
      'O banco auxiliar SPCM_EPP (de apenas 8 MB) estava configurado para guardar todo o histórico detalhado de alterações esperando um backup de log que não existia na rotina noturna, o que mantinha o arquivo de log em 75,3% de ocupação. Fizemos um backup prévio de segurança e alinhamos o banco ao modo simples (igual ao WEBRI e ao GESTOR), baixando o uso para 1,0% em menos de 1 segundo e sem travar nenhuma estação.',
    problemBefore:
      'Banco auxiliar SPCM_EPP (8 MB de dados, 72 MB de log) criado em 11/08/2023 com RECOVERY FULL herdado do model, enquanto a política do SRVSQL executa apenas Backup FULL diário às 20:00 em E:\\Backup_SQL\\Diario\\SPCM_EPP.BAK (zero backups tipo L no msdb), mantendo log_reuse_wait = LOG_BACKUP e 75,3% (54,2 MB) do log preso.',
    solutionApplied:
      '1) Backup completo COPY_ONLY prévio (SPCM_EPP_PreAjuste_20261118.BAK) e BACKUP LOG final (SPCM_EPP_LogFinal_20261118.TRN) em E:\\Backup_SQL\\Diario\\; 2) ALTER DATABASE [SPCM_EPP] SET RECOVERY SIMPLE WITH NO_WAIT seguido de CHECKPOINT, preservando os 72 MB alocados sem DBCC SHRINKFILE para evitar fragmentação de VLFs.',
    metricBefore: 'Log em uso: 75,3% (54,2 / 72 MB) · FULL · LOG_BACKUP',
    metricAfter: 'Log em uso: 1,0% (0,82 / 71,99 MB) · SIMPLE · NOTHING',
    impactBadge: 'Log 75,3% → 1,0% em 1s',
    technicalDetails:
      'Inspeção somente leitura em sys.databases, sys.master_files e msdb.dbo.backupset confirmou rotina diária exclusivamente tipo D (20:00) em SRVSQL sem job de BACKUP LOG. A conversão para SIMPLE com backup prévio COPY_ONLY + LOG preservou integralmente a cadeia de recuperação anterior e liberou os VLFs internos via CHECKPOINT instantâneo.',
    commandsSnippet: `-- Executado com segurança no SSMS (SRVSQL):
BACKUP DATABASE [SPCM_EPP] TO DISK = N'E:\\Backup_SQL\\Diario\\SPCM_EPP_PreAjuste_20261118.BAK' WITH COPY_ONLY, INIT, STATS = 25;
BACKUP LOG [SPCM_EPP] TO DISK = N'E:\\Backup_SQL\\Diario\\SPCM_EPP_LogFinal_20261118.TRN' WITH INIT;
ALTER DATABASE [SPCM_EPP] SET RECOVERY SIMPLE WITH NO_WAIT;
USE [SPCM_EPP]; CHECKPOINT;`,
    rollbackPlan:
      'ALTER DATABASE [SPCM_EPP] SET RECOVERY FULL WITH NO_WAIT; seguido de BACKUP DATABASE completo caso futuramente seja implantada rotina agendada de BACKUP LOG.',
    authorName: 'Henrique C. F. Gama + Antigravity',
    updatedAtIso: '2026-11-18T17:08:00.000Z',
  },
  {
    id: 'imp-2026-11-18-srvfiles-briefing-cpu-isolation',
    source: 'OFICIAL_CODIGO',
    server: 'SRVFILES',
    category: 'OBSERVABILIDADE',
    status: 'ATIVO',
    title: 'Isolamento da Medição de CPU do SRVFILES no Briefing Matinal & Reconciliação Ao Vivo (OTA v2.6.24)',
    implementedAt: '2026-11-18',
    connectorVersion: 'v2.6.24',
    summarySimple:
      'Mesmo depois de controlar o rsync.exe no servidor de arquivos, o painel do Briefing Matinal ainda mostrava falso alerta de 97,5% de CPU porque o próprio conector media a CPU exatamente no milissegundo em que disparava dois comandos PowerShell em paralelo. Separamos essa leitura para rodar antes dos comandos e atualizamos a reconciliação automática do painel.',
    problemBefore:
      'Em collectAndSendInfraBriefing(), SRVSQL, SRVFILES e SRVSIPLANIA iniciavam juntos em Promise.all. Os dois powershell.exe -EncodedCommand locais abertos no SRVFILES somavam carga momentânea de spawn + antivírus Kaspersky/Acronis sobre os 450 ms de sampleLocalCpuPercent(), produzindo falsos 97,5%–100% mesmo com o servidor real em ~34%. Além disso, o briefing oficial das 07:15 preservava o status CRITICAL antigo no card principal durante o restante do dia.',
    solutionApplied:
      '1) No FIORIX Connector v2.6.24 (infra-briefing-telemetry.ts), criada sampleIsolatedLocalCpuPercent(600) com 2 janelas consecutivas (mínimo filtrado) executada estritamente ANTES do Promise.all dos probes PowerShell; 2) No FIORIX SaaS (infra-briefing/store.ts), ingestInfraBriefingSample e loadInfraBriefingDashboard passaram a reconciliar automaticamente o overallStatus do dia corrente quando telemetria mais recente altera a severidade, preservando o selo Briefing Oficial 07:15.',
    metricBefore: 'Leitura pontual 97,5%–100% (falso crítico no Briefing Matinal)',
    metricAfter: 'Leitura isolada ~33%–36% em janela limpa pré-PowerShell (Status Saudável)',
    impactBadge: 'Fim de falso crítico de CPU no SRVFILES',
    technicalDetails:
      'Em SRVFILES (4 vCPUs) com rsync.exe em teto de 2 vCPUs (~34% global), spawns simultâneos de powershell.exe consomem o restante das 2 vCPUs livres por ~500 ms sob inspeção AMSI/AV. O pré-sampling antes de Promise.all elimina a interferência cruzada entre seções do coletor.',
    commandsSnippet: `# Ordem garantida no coletor v2.6.24 (src/services/infra-briefing-telemetry.ts):
# 1) preSampledSrvfilesCpu = await sampleIsolatedLocalCpuPercent(600)
# 2) Promise.all([collectSrvsqlSection(), collectSrvfilesSection(db, preSampledSrvfilesCpu), collectSrvsiplaniaSection()])`,
    rollbackPlan:
      'Reverter o manifesto OTA no repositório fiorix para v2.6.23 caso necessário retornar ao comportamento anterior de coleta paralela.',
    authorName: 'Henrique C. F. Gama + Antigravity',
    updatedAtIso: '2026-11-18T16:30:00.000Z',
  },
  {
    id: 'imp-2026-11-18-supabase-ddl-telemetry-tuning',
    source: 'OFICIAL_CODIGO',
    server: 'GERAL',
    category: 'PERFORMANCE',
    status: 'ATIVO',
    title: 'Blindagem de DDLs em Cold Start, Índice no Expurgo SQL e Retenção de 48h no Supabase (fiorix-db)',
    implementedAt: '2026-11-18',
    connectorVersion: 'v2.6.23',
    summarySimple:
      'A cada inicialização rápida na nuvem (Vercel), o sistema repetia comandos de criação de estrutura no banco mesmo quando as tabelas já existiam, gerando recargas desnecessárias e varreduras pesadas ao limpar gráficos antigos. Passamos a checar antes se as tabelas já existem e otimizamos a limpeza automática, reduzindo travamentos e consumo de espaço no Supabase.',
    problemBefore:
      'Em 24h no Supabase Observability (fiorix-db): 63 slow queries (>1s) e 2,4% de erros pontuais no PostgreSQL causados por ~330 cold starts repetindo CREATE/ALTER TABLE IF NOT EXISTS (incluindo ALTER TABLE details JSONB com lock ACCESS EXCLUSIVE de até 20,47s), acionando pgrst_ddl_watch 1.153 vezes (~160s gastos em pg_timezone_names/base_types), além de 7.029 Sequential Scans no DELETE com OR em srvsql_perf_samples e 488 MB acumulados em fiorix_connector_telemetry.',
    solutionApplied:
      '1) Criada guarda somente leitura allPublicTablesExist() via pg_class nos 8 módulos de bootstrap para pular DDLs quando as tabelas já existem; 2) Flag detailsColumnInitialized corrigida para evitar ALTER TABLE em cold starts; 3) Expurgo de srvsql_perf_samples passou a rodar a cada 15 min com 2 DELETEs separados indexados por (tenant_id, observed_at DESC), e fiorix_operations_health_samples passou a filtrar tenant_id; 4) Retenção de fiorix_connector_telemetry ajustada para 48h em lotes ordenados de 1.000 linhas com limpeza em lotes e ANALYZE em produção.',
    metricBefore: '63 slow queries/24h · 1.153 reloads PostgREST · 7.029 Seq Scans em srvsql_perf_samples · telemetria 488 MB',
    metricAfter: 'Cold starts sem DDL/lock nem reload PostgREST · expurgo 100% indexado · histórico enxugado em lotes (janela 48h)',
    impactBadge: 'Zero locks DDL e Seq Scans no expurgo',
    technicalDetails:
      'Implementado helper central em src/lib/db/ddl-guard.ts consultando pg_class + pg_namespace sem disparar o event trigger ddl_command_end (pgrst_ddl_watch). Aplicado em alert-storage, ha-manager, auth-helpers, health-samples, srvsql-performance, infra-briefing, ferias-repository e memorial-infraestrutura. Em srvsql_perf_samples a remoção do filtro OR id IN (...) libera o índice composto idx_srvsql_perf_samples_tenant_observed.',
    commandsSnippet: `-- Verificação somente leitura usada pela guarda allPublicTablesExist():
SELECT COUNT(*)::int AS cnt
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public'
  AND c.relkind IN ('r', 'p')
  AND c.relname = ANY($1::text[]);

-- Limpeza em lote indexado de telemetria antiga (> 48h):
DELETE FROM public.fiorix_connector_telemetry
WHERE id IN (
  SELECT id FROM public.fiorix_connector_telemetry
  WHERE created_at < NOW() - INTERVAL '48 hours'
  ORDER BY created_at ASC
  LIMIT 1000
);`,
    rollbackPlan:
      'Reverter as alterações em src/lib/db/ddl-guard.ts e nos 8 módulos que chamam allPublicTablesExist() caso alguma migração futura dependa de DDL automático em runtime.',
    authorName: 'Henrique C. F. Gama + Antigravity',
    updatedAtIso: '2026-11-18T15:35:00.000Z',
  },
  {
    id: 'imp-2026-11-18-srvfiles-rsync-cpu',
    source: 'OFICIAL_CODIGO',
    server: 'SRVFILES',
    category: 'PERFORMANCE',
    status: 'ATIVO',
    title: 'Saneamento Definitivo de CPU no SRVFILES (93%–100% → 33,6%–36%) e Governança Automática do Rsync ARISP',
    implementedAt: '2026-11-18',
    connectorVersion: 'v2.6.23',
    summarySimple:
      'O servidor de arquivos ficava lento durante o dia porque dois processos antigos do envio ARISP (rsync.exe) ficavam travados ao mesmo tempo consumindo quase toda a CPU. Encerramos apenas o processo órfão, impedimos o encavalamento às 23:50 e criamos uma regra automática para usar no máximo metade do processador durante o expediente.',
    problemBefore:
      'A tarefa ARISP7RISP estava configurada com MultipleInstances = StopExisting. Às 23:50 de 17/11/2026, o Windows encerrou apenas o processo pai de 16/11 (PID 17540) e deixou o rsync.exe filho (PID 11760) órfão rodando por > 38h junto com a nova execução (PID 14808), somando 93%–100% de CPU e elevando o consumo do Kaspersky e do SMB.',
    solutionApplied:
      '1) Backup XML fiel da tarefa ARISP7RISP em C:\\Backup_Tarefas\\; 2) Alteração na aba Settings de StopExisting para Do not start a new instance (IgnoreNew); 3) Encerramento seguro apenas do processo órfão PID 11760 preservando o envio oficial PID 14808; 4) Criação das tarefas SYSTEM FIORIX_Governor_Rsync_Expediente (Seg–Sex 07:00–19:00 a cada 30 min: BelowNormal + Affinity 12 = 2 vCPUs) e FIORIX_Governor_Rsync_Noite (19:30: Affinity 15 = 4 vCPUs).',
    metricBefore: 'CPU SRVFILES 93%–100% (2 rsync.exe paralelos)',
    metricAfter: 'CPU SRVFILES 33,6%–36% (1 rsync.exe controlado; SMB System 0,7%; Kaspersky 0,3%)',
    impactBadge: '-60% de CPU no expediente',
    technicalDetails:
      'Diagnóstico executado via Get-CimInstance Win32_Process e Get-NetTCPConnection provou ambos PIDs (11760 e 14808) conectados em 150.230.89.73:873 concorrendo no volume E:\\IMAGENS. As tarefas criadas atuam estritamente sobre processos rsync.exe já em execução sem modificar o script regulatório da ARISP. Observação lateral registrada: SyncL2 (criada em 27/10/2017 com C:\\DeltaCopy\\SyncL2.dcp) falha com 0x800702E4 em Session 0.',
    commandsSnippet: `# 1. Backup XML prévio e conferência (somente leitura)
Export-ScheduledTask -TaskName "ARISP7RISP" | Out-File "C:\\Backup_Tarefas\\ARISP7RISP_backup.xml" -Encoding utf8
Get-ScheduledTask -TaskName "FIORIX_Governor_*","ARISP7RISP" | Select-Object TaskName, State, @{N='MultipleInstances';E={$_.Settings.MultipleInstances}}

# 2. Afinidade aplicada no expediente (vCPUs 2 e 3 = máscara 12, prioridade BelowNormal)
Get-Process -Name rsync -ErrorAction SilentlyContinue | ForEach-Object {
  $_.PriorityClass = [System.Diagnostics.ProcessPriorityClass]::BelowNormal
  $_.ProcessorAffinity = [IntPtr]12
}`,
    rollbackPlan:
      'Desativar ou remover FIORIX_Governor_Rsync_Expediente e FIORIX_Governor_Rsync_Noite no Agendador de Tarefas, devolver ProcessorAffinity = [IntPtr]15 no rsync ativo e, se necessário, restaurar o XML salvo em C:\\Backup_Tarefas\\.',
    authorName: 'Henrique C. F. Gama + Antigravity',
    updatedAtIso: '2026-11-18T14:10:00.000Z',
  },
  {
    id: 'imp-2026-11-18-srvsql-grant-pesquisa-registral',
    source: 'OFICIAL_CODIGO',
    server: 'SRVSQL',
    category: 'SEGURANCA_ACESSO',
    status: 'ATIVO',
    title: 'Liberação Granular GRANT SELECT em 29 Tabelas do WEBRI para Pesquisa Registral Híbrida',
    implementedAt: '2026-11-18',
    connectorVersion: 'v2.6.23',
    summarySimple:
      'Liberamos permissão estritamente de leitura nas tabelas de catálogos, localizações e pessoas do WEBRI para o login do FIORIX. Com isso, a nova tela Pesquisa Registral consulta Contribuinte, Rua, Condomínio, CPF e Contraditório direto na base oficial do cartório em milissegundos, sem gravar logs nem bloquear gravações.',
    problemBefore:
      'O login [fiorix_connector] possuía SELECT apenas em tblWRIReal, tblWRIImovel e títulos/recepção, retornando erro SQL 229 nas tabelas auxiliares (tblWRILogradouros, tblWRILocalizacao, tblWRIPessoas, tblWRIDocumentos, tblWRILivro) e impedindo o filtro estruturado completo do Indicador Real e Pessoal.',
    solutionApplied:
      'Executado em SRVSQL\\WEBRI o script fiorix-connector/sql/grant_select_pesquisa_registral_webri.sql concedendo GRANT SELECT exclusivamente em 29 tabelas auxiliares de catálogos, localizações, confrontantes, medidas, CAR, pessoas e atos ao login [fiorix_connector], mantendo isolamento READ UNCOMMITTED, WITH (NOLOCK) e LOCK_TIMEOUT 2000.',
    metricBefore: 'Erro SQL 229 em tabelas de rua/pessoa (catálogos estáticos)',
    metricAfter: '36 livros + 121 tipos carregados do WEBRI · CPF em 11 ms · Indisponibilidade em 63 ms',
    impactBadge: '100% Read-Only · 0 locks',
    technicalDetails:
      'A camada pesquisa-registral-readonly.ts nunca chama stored procedures legadas da Siplan que escrevem em tblWRILogOcorrencias (como pr_PesquisarNoIndicadorPessoal_Atual). Além disso, corrigiu o ID fallback de Transcrição para id=1 (TRA) conforme tblWRILivro real, adicionou deduplicação determinística por participação em qPessoas e travou o botão Visualizar para livros físicos (IDC/TRA/HIP/RD).',
    commandsSnippet: `-- Script oficial aplicado em SRVSQL (fiorix-connector/sql/grant_select_pesquisa_registral_webri.sql)
USE [WEBRI];
GRANT SELECT ON [dbo].[tblWRILivro] TO [fiorix_connector];
GRANT SELECT ON [dbo].[tblWRITipoImovel] TO [fiorix_connector];
GRANT SELECT ON [dbo].[tblWRILocalizacao] TO [fiorix_connector];
GRANT SELECT ON [dbo].[tblWRILogradouros] TO [fiorix_connector];
GRANT SELECT ON [dbo].[tblWRIPessoas] TO [fiorix_connector];
GRANT SELECT ON [dbo].[tblWRIDocumentos] TO [fiorix_connector];
-- (Total de 29 tabelas estritamente SELECT para Indicador Real, Pessoal e Catálogos)`,
    rollbackPlan:
      'Executar REVOKE SELECT ON [dbo].<tabela> TO [fiorix_connector]; caso deseje revogar qualquer tabela — o sistema volta automaticamente para o modo fallback SQL 229 via SiplanIA OCR sem erro para o usuário.',
    authorName: 'Henrique C. F. Gama + Antigravity',
    updatedAtIso: '2026-11-18T13:19:00.000Z',
  },
  {
    id: 'imp-2026-11-18-siplania-gin-materialized-pesquisa',
    source: 'OFICIAL_CODIGO',
    server: 'SRVSIPLANIA',
    category: 'IA_OCR_PESQUISA',
    status: 'ATIVO',
    title: 'Otimização GIN Anti-TOAST (MATERIALIZED LIMIT 250) e Separação Visualizador × Pesquisa Registral',
    implementedAt: '2026-11-18',
    connectorVersion: 'v2.6.23',
    summarySimple:
      'Separamos a pesquisa completa de endereços, nomes e CPFs para uma nova tela dedicada (/gestao-documental/pesquisa) deixando o Visualizador focado em matrículas/arquivos. Também corrigimos um gargalo no PostgreSQL do SiplanIA quando o usuário busca palavras muito comuns (como "MOOCA"), derrubando o tempo de 10 segundos para menos de 0,2 segundo.',
    problemBefore:
      'Ao pesquisar termos de altíssima frequência no acervo de 268.949 matrículas, o PostgreSQL calculava ts_rank_cd() descomprimindo colunas TOAST textotsvector de milhares de linhas antes do LIMIT, atingindo timeout de 10.000 ms (10.278 ms na busca Contribuinte + MOOCA + A-6). Na busca lateral do Visualizador, termos textuais também traziam falso-positivos fora do arquivo digitado.',
    solutionApplied:
      '1) Reescritas as queries GIN em siplania-readonly.ts usando CTE raw_cands AS MATERIALIZED (... LIMIT 250) antes do JOIN para ordenação por ts_rank_cd e checagem de página; 2) Sempre incluir o número do Contribuinte formatado no critério FTS em pesquisa-registral-readonly.ts; 3) Removida expansão FTS automática de document-search.ts mantendo destaque amarelo OCR palavra-a-palavra e deep linking direto para a página do acerto (?matricula=...&q=...&pagina=...).',
    metricBefore: 'Contribuinte + MOOCA + A-6 em 10.278 ms (timeout parcial GIN)',
    metricAfter: 'Mesma busca em 187 ms (55x mais rápida) · Endereço completo em 341 ms',
    impactBadge: '55x mais rápido (187 ms)',
    technicalDetails:
      'Em pesquisa por logradouro+número ("Jerônimo de Mendonça 165"), a busca retorna 21 matrículas enriquecidas em 341 ms unificando resultados exclusivos do WEBRI (4), exclusivos do OCR SiplanIA (16) e confirmados em ambos (1), apontando diretamente para a ficha exata (ex.: Ficha 2 / Página 2 da Matrícula 36.931).',
    commandsSnippet: `-- Padrão de CTE adotado em public.matricula (PostgreSQL 18 / SiplanIA Read-Only)
WITH q AS (
  SELECT websearch_to_tsquery('portuguese', unaccent($1)) AS tsq
),
raw_cands AS MATERIALIZED (
  SELECT m.id::bigint AS id, m.numero::int AS numero, m.qtdpaginas::int AS qtdpaginas
  FROM public.matricula m, q
  WHERE q.tsq <> ''::tsquery AND m.textotsvector @@ q.tsq
  LIMIT 250
)
SELECT rc.id, rc.numero, rc.qtdpaginas
FROM raw_cands rc
JOIN public.matricula m2 ON m2.id = rc.id, q
ORDER BY ts_rank_cd(m2.textotsvector, q.tsq, 32) DESC LIMIT 40;`,
    rollbackPlan:
      'Reverter os commits e416d56 / 4270bd1 no branch connector-main e republicar o bundle OTA v2.6.21 se necessário.',
    authorName: 'Henrique C. F. Gama + Antigravity',
    updatedAtIso: '2026-11-18T13:18:00.000Z',
  },
  {
    id: 'imp-2026-11-18-arquitetura-colocalizacao-connector',
    source: 'OFICIAL_CODIGO',
    server: 'SRVFILES',
    category: 'ARQUITETURA_REDE',
    status: 'DECISAO_ARQUITETURAL',
    title: 'Decisão Arquitetural: Manter FIORIX Connector Colocalizado no SRVFILES e WMI Fechado no SRVSIPLANIA',
    implementedAt: '2026-11-18',
    connectorVersion: 'v2.6.22',
    summarySimple:
      'Avaliamos tecnicamente mover o Connector do SRVFILES para o SRVSIPLANIA. Concluímos que ele DEVE permanecer no SRVFILES ao lado dos discos das imagens (.KEN e PDFs), resolvendo a CPU pelo controle do rsync. Também decidimos manter as portas administrativas WMI/WinRM fechadas no SRVSIPLANIA por segurança.',
    problemBefore:
      'Havia dúvida se migrar o Connector para o SRVSIPLANIA (10.0.0.6) eliminaria os reflexos da CPU alta do SRVFILES (93%) e se abrir WMI/WinRM entre os servidores traria ganho suficiente para compensar a exposição administrativa.',
    solutionApplied:
      'Decisão formal registrada: manter o Connector em 10.0.0.40 (consumo real de apenas ~0%–2% de CPU / ~371 MB RAM) garante leitura NTFS local sem tráfego SMB dobrado (efeito trombone) nem quebra da telemetria local MySQL :3306 / File Server :8765. Em 10.0.0.6, a observabilidade permanece exclusivamente via PostgreSQL fiorix_reader (:5432), mantendo WMI/DCOM/WinRM fechados.',
    metricBefore: 'Risco de efeito trombone SMB e mistura com VM do PostgreSQL 18',
    metricAfter: 'I/O local NTFS preservado em 10.0.0.40 + isolamento total de 10.0.0.6',
    impactBadge: 'Decisão Validada · Risco Zero',
    technicalDetails:
      'Mover o Node.js para 10.0.0.6 exigiria conta de domínio AD dedicada para leitura SMB de K:\\IMAGENS (que tem vários TB e não cabe no SSD de 300 GB de 10.0.0.6), quebraria collectSrvfilesSection (localhost / :3306 / :8765) e faria picos de decodificação UTIF/OCR competirem com o PostgreSQL 18.',
    commandsSnippet: null,
    rollbackPlan: 'Decisão arquitetural documental; nenhuma alteração destrutiva foi executada.',
    authorName: 'Henrique C. F. Gama + Antigravity',
    updatedAtIso: '2026-11-18T13:25:00.000Z',
  },
  {
    id: 'imp-2026-11-17-siplania-ocr-coordenadas-gin',
    source: 'OFICIAL_CODIGO',
    server: 'SRVSIPLANIA',
    category: 'IA_OCR_PESQUISA',
    status: 'ATIVO',
    title: 'Integração PostgreSQL 18 Read-Only (fiorix_reader), Destaque Amarelo Instantâneo LV2 e Proximidade GIN',
    implementedAt: '2026-11-17',
    connectorVersion: 'v2.6.21',
    summarySimple:
      'Conectamos o FIORIX diretamente à base de inteligência do SiplanIA (somente leitura) para reaproveitar o OCR já pronto de quase 270 mil matrículas. Quando o escrevente abre uma matrícula, os termos pesquisados acendem em amarelo na hora, sem esperar o servidor processar a imagem novamente.',
    problemBefore:
      'Sem acesso ao índice de coordenadas pré-processado, abrir e destacar termos em matrículas grandes exigia executar OCR página a página sob demanda, além de buscas com "nº" ou nomes de logradouro sofrerem colisões ou perda de precisão.',
    solutionApplied:
      'Criada role somente-leitura fiorix_reader no PostgreSQL 18 (10.0.0.6:5432), módulo siplania-readonly.ts (parse de coordenadas JSON Palavras normalizadas [0..1] por página, proximidade léxica tsquery_phrase até distância 4 no GIN e limpeza de termos como "nº"), aliado ao motor ocr_document_pages (WinRT/UTIF para páginas eventuais sem cache no banco).',
    metricBefore: 'OCR sob demanda por página + colisões numéricas em busca textual',
    metricAfter: '268.949 matrículas / 867.185 páginas disponíveis em milissegundos',
    impactBadge: 'OCR Instantâneo · 867k págs',
    technicalDetails:
      'Conexão protegida por options: -c default_transaction_read_only=on e statement_timeout=10000 ms, além de whitelist deveConsultarFullTextSiplanIa que impede consultas FTS para números puros de matrícula, CNJ, protocolo ou códigos AC/PH/IN.',
    commandsSnippet: `-- Parâmetros estritos da pool PostgreSQL 18 no FIORIX Connector
-- Host: 10.0.0.6 | Porta: 5432 | Banco: SiplanIA | User: fiorix_reader
-- Options: -c default_transaction_read_only=on -c statement_timeout=10000`,
    rollbackPlan:
      'Definir SIPLANIA_POSTGRES_ENABLED="false" no .env do Connector para desligar imediatamente a integração com o PostgreSQL 18 mantendo fallback WinRT local.',
    authorName: 'Henrique C. F. Gama + Antigravity',
    updatedAtIso: '2026-11-17T22:10:00.000Z',
  },
  {
    id: 'imp-2026-11-16-briefing-matinal-3-servidores',
    source: 'OFICIAL_CODIGO',
    server: 'GERAL',
    category: 'OBSERVABILIDADE',
    status: 'ATIVO',
    title: 'Briefing Matinal Consolidado dos 3 Servidores (07:15 BRT) com Calibração Real de Memória e Bloqueios',
    implementedAt: '2026-11-16',
    connectorVersion: 'v2.6.20',
    summarySimple:
      'Criamos o painel diário de saúde da infraestrutura às 07:15 da manhã (com atualização manual a qualquer momento), reunindo SRVSQL, SRVFILES e SRVSIPLANIA em uma só tela com comparação contra o dia anterior e recomendações preventivas claras.',
    problemBefore:
      'O acompanhamento de manhã exigia abrir RDP em três servidores separados para checar SQL Server, espaços em disco, IIS, MySQL, PostgreSQL e filas, e os primeiros alertas confundiam picos momentâneos de WMI, espera ociosa (< 5s) ou buffer do SQL Server com incidentes graves.',
    solutionApplied:
      'Implementado coletor infra-briefing-telemetry.ts + engine src/lib/infra-briefing/engine.ts com calibração real do 7º RI: média móvel das 3 últimas amostras de CPU via sys.dm_os_ring_buffers, filtro de bloqueios reais >= 5s (ignorando micros bloqueios passageiros), barra de RAM dedicada mostrando reserva segura do Windows no SRVSQL (~8,1 GB livres / Buffer 40–49 GB) e sanitização de comandos WinRM/WMI.',
    metricBefore: 'Checagem manual por RDP + falsos alertas de RAM SQL e espera < 5s',
    metricAfter: 'Relatório automático 07:15 BRT comparativo D-1 em /sistema/briefing-matinal',
    impactBadge: '3 Servidores · 07:15 BRT',
    technicalDetails:
      'Coleta paralela por trigger STARTUP, SCHEDULED_0715, PERIODIC e MANUAL_REFRESH enviando snapshot ao FIORIX SaaS sem expor dados sigilosos nem textos SQL sensíveis.',
    commandsSnippet: null,
    rollbackPlan: 'Desabilitar coleta ou ajustar limiares diretamente na engine src/lib/infra-briefing/engine.ts.',
    authorName: 'Henrique C. F. Gama + Antigravity',
    updatedAtIso: '2026-11-16T19:00:00.000Z',
  },
  {
    id: 'imp-2026-11-15-srvfiles-busca-cruzada-titulos',
    source: 'OFICIAL_CODIGO',
    server: 'SRVFILES',
    category: 'PERFORMANCE',
    status: 'ATIVO',
    title: 'Busca Cruzada em TITULOS-VISUALIZA e Titulos_Online + Cruzamento Protocolo → Matrícula LV2',
    implementedAt: '2026-11-15',
    connectorVersion: 'v2.6.17',
    summarySimple:
      'Ao pesquisar pelo número do protocolo no Visualizador, o sistema agora cruza automaticamente o banco do WEBRI para apontar também qual é a matrícula LV2 ligada àquele título e encontra arquivos dentro das subpastas de títulos digitais e plantas fiscais de SETORES.',
    problemBefore:
      'Buscas por protocolo de título não revelavam diretamente a matrícula do Livro 2 vinculada, e buscas repetidas podiam retornar cache antigo de até 24 horas no banco do SaaS.',
    solutionApplied:
      'Adicionado cruzamento read-only via titulos-cruzados-readonly.ts (tblWRIRecepcao / tblWRITitulosReal -> LV2), mapeamento direto de plantas em K:\\IMAGENS\\SETORES, ordenação por relevância, retenção reduzida para 2 minutos em buscas normais e botão/opção de leitura fresca forceFresh.',
    metricBefore: 'Busca isolada por nome de arquivo e cache rígido de buscas',
    metricAfter: 'Resolução automática Protocolo → Matrícula LV2 e TTL de 2 min no cache',
    impactBadge: 'Cruzamento WEBRI + K:\\',
    technicalDetails:
      'Compatível com caminhos K:\\IMAGENS\\TITULOS-VISUALIZA, K:\\IMAGENS\\Titulos_Online, K:\\IMAGENS\\LV2, K:\\IMAGENS\\LV3 e K:\\IMAGENS\\SETORES.',
    commandsSnippet: null,
    rollbackPlan: 'Parâmetros isolados no conector document-search.ts; reversível via deploy OTA.',
    authorName: 'Henrique C. F. Gama + Antigravity',
    updatedAtIso: '2026-11-15T18:30:00.000Z',
  },
  {
    id: 'imp-2026-11-14-srvsql-performance-dmvs',
    source: 'OFICIAL_CODIGO',
    server: 'SRVSQL',
    category: 'OBSERVABILIDADE',
    status: 'ATIVO',
    title: 'Módulo Performance do SRVSQL, Permissão VIEW SERVER STATE e Histerese de Alertas',
    implementedAt: '2026-11-14',
    connectorVersion: 'v2.6.13',
    summarySimple:
      'Entregamos o painel contínuo de saúde do SQL Server do WEBRI mostrando consultas mais pesadas, latência real dos arquivos de banco (.mdf/.ldf), tamanho dos logs de transação, cadeias de bloqueio e serviços do Windows, tudo com zero impacto para quem está lavrando atos no sistema.',
    problemBefore:
      'Sem VIEW SERVER STATE nem coletor por deltas, não havia histórico de gargalos no SQL Server 2012 SP4 (SRVSQL), tampouco correlação de bloqueios por sessão WebRI/SSMS ou filtragem de esperas ociosas normais.',
    solutionApplied:
      'Concedida permissão mínima somente-leitura VIEW SERVER STATE + VIEW ANY DEFINITION ao login [fiorix_connector] (sem sysadmin); implementadas DMVs compatíveis com SQL Server 2012 SP4 (READ UNCOMMITTED, TOP 150, LOCK_TIMEOUT 2000), cálculo por delta de Wait Stats e File I/O, filtro de >70 waits benignos (BENIGN_IDLE_WAIT_TYPES), alertas com histerese dinâmica e retenção automática de 14 dias no PostgreSQL do FIORIX.',
    metricBefore: 'Sem telemetria histórica DMV nem visibilidade de cadeias de bloqueio',
    metricAfter: 'Amostragem leve de ~25–38 ms com histórico de 14 dias e histerese anti-ruído',
    impactBadge: 'Coleta DMV em ~38 ms',
    technicalDetails:
      'Consultas no painel do FIORIX leem apenas o cache próprio (tabelas srvsql_perf_samples, srvsql_perf_incidents e srvsql_perf_config protegidas com RLS deny-all externo) sem disparar queries por usuário no SRVSQL.',
    commandsSnippet: `-- Permissões mínimas aplicadas em SRVSQL (somente leitura, sem sysadmin)
USE [master];
GRANT VIEW SERVER STATE TO [fiorix_connector];
GRANT VIEW ANY DEFINITION TO [fiorix_connector];`,
    rollbackPlan: 'Executar REVOKE VIEW SERVER STATE / VIEW ANY DEFINITION TO [fiorix_connector] em master.',
    authorName: 'Henrique C. F. Gama + Antigravity',
    updatedAtIso: '2026-11-14T20:00:00.000Z',
  },
  {
    id: 'imp-2026-11-13-connector-realtime-signed-storage-bundle',
    source: 'OFICIAL_CODIGO',
    server: 'SRVFILES',
    category: 'ALTA_DISPONIBILIDADE',
    status: 'ATIVO',
    title: 'Canal Realtime Wakeup, Offload por Signed Storage e Empacotamento Único ESM (v2.6.16)',
    implementedAt: '2026-11-13',
    connectorVersion: 'v2.6.16',
    summarySimple:
      'Eliminamos o atraso de espera por polling periódico conectando o Connector em canal de despertar em tempo real, adicionamos transferência via Storage assinado para acesso externo seguro e unificamos o executável em arquivo único para o serviço Windows nunca falhar por arquivo quebrado.',
    problemBefore:
      'Consultas de documentos dependiam de ciclos fixos de polling quando o servidor estava ocioso, e builds divididos em chunk-*.js podiam causar inconsistência durante atualizações automáticas via NSSM.',
    solutionApplied:
      'Adicionado realtime-wakeup-client.ts, pipeline ephemeral-storage.ts com URLs temporárias assinadas e limpeza garantida, além da configuração tsup --no-splitting gerando exclusivamente dist/index.js único sem chunk-*.js.',
    metricBefore: 'Espera fixa de polling + risco de chunks órfãos no update OTA',
    metricAfter: 'Despertar instantâneo Realtime + bundle único ESM validado em CI',
    impactBadge: 'Latência sub-segundo + Bundle único',
    technicalDetails:
      'O script build-release-bundle.mjs empacota o arquivo único com hash SHA-256 em src/lib/connector/release-artifact/manifest.json.',
    commandsSnippet: null,
    rollbackPlan: 'Promover artefato anterior validado no painel /sistema/operacoes.',
    authorName: 'Henrique C. F. Gama + Antigravity',
    updatedAtIso: '2026-11-13T21:00:00.000Z',
  },
  {
    id: 'imp-2026-11-12-srvsql-memoria-indices-deltahash',
    source: 'OFICIAL_CODIGO',
    server: 'SRVSQL',
    category: 'PERFORMANCE',
    status: 'ATIVO',
    title: 'Calibração de Memória SQL (40.000 MB), Índices IX_Perf_* e Sync Delta-Hash de Certidões',
    implementedAt: '2026-11-12',
    connectorVersion: 'v2.6.12',
    summarySimple:
      'Mantivemos o limite seguro de memória no SQL Server para sobrar RAM livre para o Windows e o WebRI, acompanhamos o uso dos índices de performance IX_Perf_* e reduzimos drasticamente o tráfego de rede enviando apenas pedidos de certidão que realmente mudaram (Delta-Hash).',
    problemBefore:
      'Sem cálculo de hash incremental em certidões, grandes lotes até 1.500 registros reenviavam pedidos inalterados a cada ciclo, e era preciso garantir reserva confortável de sistema operacional acima dos 40 GB alocados ao SQL Server.',
    solutionApplied:
      'Confirmado max server memory = 40.000 MB (mantendo ~8,1 GB livres no Windows do SRVSQL e PLE saudável > 7.000 s), monitoramento contínuo de seeks em sys.indexes LIKE IX_Perf_% e introdução de hash por registro em cartorio_virtual_certidoes evitando reenvios redundantes ao FIORIX SaaS.',
    metricBefore: 'Reenvio integral de lotes certidões e falta de medição IX_Perf_*',
    metricAfter: 'PLE > 7.900 s · 0 memoryGrantsPending · Sync incremental apenas de deltas',
    impactBadge: 'PLE > 7.900s · Economia de rede',
    technicalDetails:
      'Diagnósticos de memória seguem a regra de evidência comprovada (memoryGrantsPending > 0, RESOURCE_SEMAPHORE ou processPhysicalMemoryLow), sem confundir alocação normal do Buffer Pool (80–88%) com falta de RAM.',
    commandsSnippet: null,
    rollbackPlan: 'Ajustável via FORCE_FULL_SYNC ou janela de reconciliação no .env do Connector.',
    authorName: 'Henrique C. F. Gama + Antigravity',
    updatedAtIso: '2026-11-12T19:00:00.000Z',
  },
  {
    id: 'imp-2026-11-10-srvsql-cartorio-virtual-rh-2012',
    source: 'OFICIAL_CODIGO',
    server: 'SRVSQL',
    category: 'SEGURANCA_ACESSO',
    status: 'ATIVO',
    title: 'Extração Somente-Leitura do Cartório Virtual (Certidões/Contraditório) e Procedure RH no GESTOR',
    implementedAt: '2026-11-10',
    connectorVersion: 'v2.6.6',
    summarySimple:
      'Automatizamos a leitura segura de pedidos de certidão, cotas (tblWRICertidaoCotas) e alertas de contraditório direto do WEBRI para o módulo Cartório Virtual do FIORIX, além da sincronização de colaboradores da base GESTOR compatível com SQL Server 2012.',
    problemBefore:
      'Equipes precisavam consultar manualmente no WebRI o andamento de cotas e contraditório de cada pedido, e a procedure inicial do GESTOR falhava no SQL Server 2012 SP4 por diferenças de esquema/sintaxe.',
    solutionApplied:
      'Implementado extrator read-only cartorio_virtual_certidoes com enriquecimento de metadados (NumRPS, GerarNfe, CodigoAcesso, Atendente, AssinaONR, Contraditório e Cotas sem falso represamento em trânsito) e ajustada fiorix-connector/sql/pr_Fiorix_RH_Colaboradores.sql para compatibilidade exata com SQL Server 2012 SP4.',
    metricBefore: 'Falha SQL 421 / incompatibilidade 2012 SP4 e consulta manual de certidões',
    metricAfter: 'Lote estável até 1.500 registros c/ detalhes de contraditório e RH automático',
    impactBadge: 'SQL 2012 SP4 · Lote 1.500',
    technicalDetails:
      'Caso falte permissão GRANT SELECT no GESTOR, o agendador do RH entra em modo silencioso sem degradar a saúde geral do Connector.',
    commandsSnippet: null,
    rollbackPlan: 'Desabilitar fonte específica no scheduler sem afetar o módulo documental nem o BI.',
    authorName: 'Henrique C. F. Gama + Antigravity',
    updatedAtIso: '2026-11-10T18:00:00.000Z',
  },
  {
    id: 'imp-2026-11-08-srvfiles-ha-hot-standby-updater',
    source: 'OFICIAL_CODIGO',
    server: 'SRVFILES',
    category: 'ALTA_DISPONIBILIDADE',
    status: 'ATIVO',
    title: 'Arquitetura Hot-Standby HA, Diretivas Remotas e Auto-Updater Assinado SHA-256 (v2.6.0–v2.6.2)',
    implementedAt: '2026-11-08',
    connectorVersion: 'v2.6.2',
    summarySimple:
      'Implementamos suporte a múltiplos conectores (Ativo + Reserva Hot-Standby), controle remoto seguro pela Central de Operações e atualização automática validada criptograficamente por SHA-256 sem risco do serviço se matar no meio da troca de versão.',
    problemBefore:
      'Atualizar o Connector exigia acesso remoto manual no SRVFILES, e tentativas de reiniciar o serviço NSSM de dentro do próprio processo filho podiam deixar o serviço parado no meio do update.',
    solutionApplied:
      'Criados ha-manager.ts, runtime-directive.ts e self-updater.ts com verificação strict SHA-256 contra o manifest oficial, backup automático antes da substituição e disparo isolado via Win32_Process.Create fora da árvore NSSM, além de proteção contra BOM UTF-8 ao ler update-status.json.',
    metricBefore: 'Deploy 100% manual via RDP + risco de serviço travado no restart NSSM',
    metricAfter: 'Auto-update OTA verificado por SHA-256 + Failover Hot-Standby disponível',
    impactBadge: 'OTA Seguro SHA-256',
    technicalDetails:
      'Apenas um nó em estado ACTIVE dispara extrações agendadas e telemetria, enquanto nós em STANDBY mantêm heartbeat pronto para promoção automática ou manual.',
    commandsSnippet: null,
    rollbackPlan: 'Utilizar pacote anterior ou restaurador local em scripts de contingência no SRVFILES.',
    authorName: 'Henrique C. F. Gama + Antigravity',
    updatedAtIso: '2026-11-08T17:00:00.000Z',
  },
  {
    id: 'imp-2026-11-05-srvfiles-sqlite-wal-lan-server',
    source: 'OFICIAL_CODIGO',
    server: 'SRVFILES',
    category: 'PERFORMANCE',
    status: 'ATIVO',
    title: 'Banco Local SQLite em Modo WAL, Índice em Memória de Pastas e File Server LAN (:8765)',
    implementedAt: '2026-11-05',
    connectorVersion: 'v2.5.0',
    summarySimple:
      'Eliminamos travamentos locais do banco de fila ativando o modo WAL no SQLite, aceleramos buscas de arquivos na rede mantendo índice em memória e criamos um servidor local rápido (:8765) para abrir PDFs pesados de 10 a 200 MB direto na rede interna do cartório sem trafegar pela internet.',
    problemBefore:
      'Leitura e escrita concorrente na fila SQLite geravam erros "database is locked"; percorrer milhões de arquivos em K:\\IMAGENS sob demanda demorava demais; e PDFs de processos judiciais excediam o limite de payload da nuvem.',
    solutionApplied:
      'Ativado PRAGMA journal_mode=WAL com conexão SQLite compartilhada; implementado índice em memória das pastas do acervo + renderização sob demanda das primeiras 4 fichas de matrículas .KEN em < 1s com carga em segundo plano das demais; criado document-file-server.ts em HTTPS/HTTP LAN :8765 com tickets aleatórios de 256 bits e expiração em 15 minutos + fallback em blocos para Safari/Chrome.',
    metricBefore: 'Erros database is locked + leitura lenta de diretórios e PDFs pesados',
    metricAfter: '0 locks SQLite · Primeiras 4 fichas .KEN em < 1s · Streaming LAN direto :8765',
    impactBadge: 'Abertura .KEN < 1s',
    technicalDetails:
      'Inclui suporte nativo a decodificação TIFF/.KEN via UTIF/UPNG, proteção estrita isWithinRoot anti-path-traversal, filtro contra arquivos temporários ~$*.doc (162 bytes do Word) e limpeza de timbres/cabeçalhos na extração de petições.',
    commandsSnippet: null,
    rollbackPlan: 'Ajustável por variáveis DOCUMENTAL_FILE_SERVER_ENABLED / modo HTTPS chunked.',
    authorName: 'Henrique C. F. Gama + Antigravity',
    updatedAtIso: '2026-11-05T19:00:00.000Z',
  },
  {
    id: 'imp-2026-11-01-srvsql-implantacao-bi-incremental',
    source: 'OFICIAL_CODIGO',
    server: 'SRVSQL',
    category: 'PERFORMANCE',
    status: 'HISTORICO',
    title: 'Implantação Inicial do FIORIX no SRVSQL: Procedures Incrementais e Login Dedicado Somente Leitura',
    implementedAt: '2026-11-01',
    connectorVersion: 'v2.4.0',
    summarySimple:
      'Na implantação inicial do FIORIX, separamos um usuário dedicado com privilégios mínimos e criamos rotinas incrementais escalonadas (em horários diferentes por módulo) para alimentar os painéis de BI, Metas, Prazos, Retornos e Impressões sem pesar o servidor do WebRI.',
    problemBefore:
      'Havia o risco clássico de ferramentas externas dispararem consultas pesadas simultâneas em tabelas inteiras do WEBRI durante o atendimento do balcão.',
    solutionApplied:
      'Criadas procedures parametrizadas incrementais (pr_Fiorix_BI, pr_Fiorix_Produtividade, pr_Fiorix_Tarefas, pr_Fiorix_Metas, pr_Fiorix_Retornos, pr_Fiorix_Impressoes), executadas pelo scheduler em offsets defasados (0s, 10s, 20s, 30s, 40s, 50s) em chunks de 500 registros, com overlap de 5 min e reconciliação de 7 dias.',
    metricBefore: 'Sem integração automatizada de BI/Produtividade/Metas no FIORIX',
    metricAfter: 'Sincronismo contínuo escalonado em chunks idempotentes sem travar balcão',
    impactBadge: 'Base Inicial Auditada',
    technicalDetails:
      'Cada lote é versionado com batchId e record_key determinístico garantindo idempotência no ingest Supabase/PostgreSQL (API /api/v1/connector/sync). Scripts SQL mantidos em fiorix-connector/sql/.',
    commandsSnippet: null,
    rollbackPlan: 'Alternar AUTO_SYNC_ENABLED ou pausar o conector pela Central de Operações.',
    authorName: 'Henrique C. F. Gama + FIORIX Team',
    updatedAtIso: '2026-11-01T12:00:00.000Z',
  },
];
