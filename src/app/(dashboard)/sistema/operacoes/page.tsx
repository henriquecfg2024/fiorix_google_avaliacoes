import { redirect } from 'next/navigation';
import { isRedirectError } from 'next/dist/client/components/redirect';
import { requireRole } from '@/lib/auth-helpers';
import { getOperationsHealth } from '@/lib/health/operations-service';
import type { OperationsHealthSnapshot } from '@/lib/health/types';
import { CentralOperacoesClient } from '@/components/operacoes/CentralOperacoesClient';
import { InfraHubTabs } from '@/components/operacoes/InfraHubTabs';
import { getAllowedCatalogItemsForUser } from '@/lib/nav-permissions/service';
import { getVisibleInfraHubTabs } from '@/lib/infra-hub/navigation';
import { parseValidTab } from '@/lib/navigation/url-sync';

export const dynamic = 'force-dynamic';

const FALLBACK_SNAPSHOT: OperationsHealthSnapshot = {
  globalStatus: 'UNKNOWN',
  environment: 'Produção — único ambiente monitorado',
  timestamp: new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: 'America/Sao_Paulo' }),
  observedAt: new Date().toISOString(),
  snapshotAt: new Date().toISOString(),
  cacheAgeMs: 0,
  delivery: 'stale',
  services: [
    { id: 'fiorix-web', name: 'FIORIX Web', status: 'unknown', latencyMs: null, lastSignalAt: 'Não disponível', provenance: 'unavailable', details: 'Interface web do usuário (SaaS)' },
    { id: 'fiorix-api', name: 'API', status: 'unknown', latencyMs: null, lastSignalAt: 'Não disponível', provenance: 'unavailable', details: 'Rotas de backend na nuvem' },
    { id: 'supabase', name: 'Conectividade do PostgreSQL', status: 'unknown', latencyMs: null, lastSignalAt: 'Não disponível', provenance: 'unavailable', details: 'Banco de dados principal (Supabase)', reason: 'Aguardando verificação' },
    { id: 'vercel', name: 'Vercel Edge & Serverless', status: 'unknown', latencyMs: null, lastSignalAt: 'Não disponível', provenance: 'unavailable', details: 'Hospedagem e computação em nuvem' },
    { id: 'connector', name: 'FIORIX Connector', status: 'unknown', latencyMs: null, lastSignalAt: 'Não disponível', provenance: 'unavailable', details: 'Serviço Windows no servidor do cartório' },
    { id: 'webri-sql', name: 'WEBRI SQL', status: 'unknown', latencyMs: null, lastSignalAt: 'Não disponível', provenance: 'unavailable', details: 'SQL Server corporativo do cartório' },
    { id: 'connector-doc-worker', name: 'Worker Documental 24/7', status: 'unknown', latencyMs: null, lastSignalAt: 'Não disponível', provenance: 'unavailable', details: 'Fila de pesquisas, extração e assinaturas' },
    { id: 'connector-smb-acervo', name: 'Acervo SMB (W: / H: / K:)', status: 'unknown', latencyMs: null, lastSignalAt: 'Não disponível', provenance: 'unavailable', details: 'Unidades mapeadas do acervo e índice em RAM' },
    { id: 'connector-file-server', name: 'File Server LAN (:8765)', status: 'unknown', latencyMs: null, lastSignalAt: 'Não disponível', provenance: 'unavailable', details: 'Streaming HTTP Range 206 + blocos HTTPS' },
    { id: 'connector-sqlite-wal', name: 'Buffer SQLite WAL & Rust CLI', status: 'unknown', latencyMs: null, lastSignalAt: 'Não disponível', provenance: 'unavailable', details: 'Persistência local anti-perda e motor nativo' },
    { id: 'github', name: 'GitHub CI/CD', status: 'unknown', latencyMs: null, lastSignalAt: 'Não disponível', provenance: 'unavailable', details: 'Pipeline de compilação e deploy contínuo' },
  ],
  incrementalModules: [
    { module: 'Módulo BI', key: 'bi', status: 'UNKNOWN', lastSyncAt: null, nextExpectedAt: null, delaySeconds: null, recordsCount: null, isIncremental: true, expectedIntervalSeconds: 3600, provenance: 'unavailable', statusNote: 'Aguardando telemetria' },
    { module: 'Produtividade', key: 'produtividade', status: 'UNKNOWN', lastSyncAt: null, nextExpectedAt: null, delaySeconds: null, recordsCount: null, isIncremental: true, expectedIntervalSeconds: 3600, provenance: 'unavailable', statusNote: 'Aguardando telemetria' },
    { module: 'Metas', key: 'metas', status: 'UNKNOWN', lastSyncAt: null, nextExpectedAt: null, delaySeconds: null, recordsCount: null, isIncremental: true, expectedIntervalSeconds: 3600, provenance: 'unavailable', statusNote: 'Aguardando telemetria' },
    { module: 'Tarefas', key: 'tarefas', status: 'UNKNOWN', lastSyncAt: null, nextExpectedAt: null, delaySeconds: null, recordsCount: null, isIncremental: true, expectedIntervalSeconds: 3600, provenance: 'unavailable', statusNote: 'Aguardando telemetria' },
    { module: 'Retornos', key: 'retornos', status: 'UNKNOWN', lastSyncAt: null, nextExpectedAt: null, delaySeconds: null, recordsCount: null, isIncremental: true, expectedIntervalSeconds: 3600, provenance: 'unavailable', statusNote: 'Aguardando telemetria' },
    { module: 'Impressões', key: 'impressoes', status: 'UNKNOWN', lastSyncAt: null, nextExpectedAt: null, delaySeconds: null, recordsCount: null, isIncremental: true, expectedIntervalSeconds: 3600, provenance: 'unavailable', statusNote: 'Aguardando telemetria' },
    { module: 'Safras & Prenotações', key: 'safras', status: 'UNKNOWN', lastSyncAt: null, nextExpectedAt: null, delaySeconds: null, recordsCount: null, isIncremental: false, expectedIntervalSeconds: 3600, provenance: 'unavailable', statusNote: 'Aguardando telemetria' },
  ],
  connector: {
    status: 'UNKNOWN',
    environment: 'Produção',
    server: 'Servidor do Cartório (Windows Service)',
    windowsService: 'Desconhecido',
    uptimeFormatted: null,
    heartbeatAgoSeconds: null,
    cpuPercent: null,
    ramMb: null,
    threads: null,
    handles: null,
    pendingQueue: null,
    lastError: null,
    lastSyncAgoSeconds: null,
    activeConnectorsCount: 0,
    provenance: { telemetry: 'unavailable', heartbeat: 'unavailable' },
  },
  externalIntegrations: [],
  metrics: {
    availabilityPercent: null,
    syncOnTimePercent: 100,
    successRatePercent: 100,
    p95LatencyMs: null,
    avgBatchDurationMs: null,
    provenance: 'calculated',
    note: 'Métricas agregadas em contingência temporária',
  },
  recentBatches: { bi: [], produtividade: [], metas: [], tarefas: [], retornos: [], impressoes: [], safras: [], andamentos: [] },
  incidents: [],
  alerts: [
    { id: 'err-1', severity: 'WARNING', title: 'Carregamento com dados de contingência', detail: 'O serviço de saúde encontrou uma oscilação na consulta inicial.', timeAgo: 'agora' },
  ],
  deploys: {
    fiorixWeb: { version: 'v3.2.0', deployedAt: '-' },
    api: { version: 'v1.0.0', deployedAt: '-' },
    connector: { version: null, status: 'Desconhecido' },
    databaseStatus: 'Desconhecido',
    environment: 'Produção',
  },
};

interface PageProps {
  searchParams?:
    | Promise<Record<string, string | string[] | undefined>>
    | Record<string, string | string[] | undefined>;
}

export default async function OperacoesPage({ searchParams }: PageProps) {
  let user;
  try {
    user = await requireRole('MASTER', 'ADMIN');
  } catch (err) {
    if (isRedirectError(err)) throw err;
    redirect('/dashboard');
  }

  if (!user || !user.tenantId) {
    redirect('/dashboard');
  }

  let initialHealth: OperationsHealthSnapshot;
  try {
    initialHealth = await getOperationsHealth(user.tenantId);
  } catch (err) {
    console.error('[Central de Operações] Falha ao carregar health snapshot:', err);
    initialHealth = { ...FALLBACK_SNAPSHOT, timestamp: new Date().toLocaleTimeString('pt-BR') };
  }

  const sp = searchParams ? await Promise.resolve(searchParams) : {};
  const initialTab = parseValidTab(
    sp.tab,
    ['overview', 'audit', 'alerts', 'adocao'] as const,
    'overview'
  );

  const nav = await getAllowedCatalogItemsForUser(user).catch(() => ({
    allowedItemIds: [] as string[],
    items: [],
    enabled: false,
  }));
  const infraTabs = getVisibleInfraHubTabs({
    role: user.role,
    allowedItemIds: nav.allowedItemIds,
    enabled: nav.enabled,
  });

  return (
    <div className="min-h-screen bg-[#060911]">
      <div className="max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8 pt-4">
        <InfraHubTabs activeTab="operacoes" tabs={infraTabs} />
      </div>
      <CentralOperacoesClient
        initialHealth={initialHealth}
        initialTab={initialTab}
        userName={user.name || 'Administrador'}
      />
    </div>
  );
}
