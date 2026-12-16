import React from 'react';
import { 
  Globe, 
  Server, 
  Database, 
  Triangle, 
  Workflow, 
  HardDrive, 
  GitBranch, 
  FileSearch,
  FolderOpen,
  Terminal,
  Cpu
} from 'lucide-react';
import type { ServiceHealthItem } from '@/lib/health/types';

interface Props {
  services: ServiceHealthItem[];
}

export function ServiceHealthGrid({ services }: Props) {
  const getIcon = (id: string) => {
    switch (id) {
      case 'fiorix-web': return Globe;
      case 'fiorix-api': return Server;
      case 'supabase': return Database;
      case 'vercel': return Triangle;
      case 'connector': return Workflow;
      case 'webri-sql': return HardDrive;
      case 'documental-worker': return FileSearch;
      case 'smb-acervo': return FolderOpen;
      case 'local-file-server': return Terminal;
      case 'rust-cli-sqlite': return Cpu;
      case 'github': return GitBranch;
      default: return Server;
    }
  };

  const getIconColor = (status: ServiceHealthItem['status']) => {
    switch (status) {
      case 'degraded': return 'text-amber-400';
      case 'offline': return 'text-rose-400';
      case 'operational': return 'text-slate-400 group-hover:text-slate-200';
      default: return 'text-slate-500';
    }
  };

  const getStatusDot = (status: ServiceHealthItem['status']) => {
    switch (status) {
      case 'operational':
        return <span className="h-2 w-2 rounded-full bg-emerald-400" />;
      case 'degraded':
        return <span className="h-2 w-2 rounded-full bg-amber-400" />;
      case 'offline':
        return <span className="h-2 w-2 rounded-full bg-rose-500" />;
      default:
        return <span className="h-2 w-2 rounded-full bg-slate-500" />;
    }
  };

  const getSignalColor = (status: ServiceHealthItem['status']) => {
    switch (status) {
      case 'operational': return 'text-slate-400';
      case 'degraded': return 'text-amber-400 font-semibold';
      case 'offline': return 'text-rose-400 font-semibold';
      default: return 'text-slate-400';
    }
  };

  const getCardAccent = (status: ServiceHealthItem['status']) => {
    switch (status) {
      case 'degraded': return 'border-l-2 border-l-amber-400 bg-amber-500/[0.04]';
      case 'offline': return 'border-l-2 border-l-rose-500 bg-rose-500/[0.06]';
      default: return '';
    }
  };

  const platformIds = ['fiorix-web', 'fiorix-api', 'supabase', 'vercel'];
  const cartorioIds = [
    'connector',
    'webri-sql',
    'documental-worker',
    'smb-acervo',
    'local-file-server',
    'rust-cli-sqlite',
  ];

  const platformServices = platformIds.map(id => services.find(s => s.id === id)).filter(Boolean) as ServiceHealthItem[];
  const cartorioServices = cartorioIds.map(id => services.find(s => s.id === id)).filter(Boolean) as ServiceHealthItem[];

  // Fallback se algum serviço vier fora da lista esperada
  const otherServices = services.filter(s => !platformIds.includes(s.id) && !cartorioIds.includes(s.id) && s.id !== 'github');

  return (
    <div className="space-y-4">
      {/* Grupo 1: Plataforma SaaS Cloud & Edge (4 colunas) */}
      <div>
        <div className="text-[11px] uppercase font-semibold tracking-wider text-slate-400 mb-2.5 flex items-center gap-2">
          <span>Plataforma</span>
          <span className="text-slate-700 font-normal">/</span>
          <span className="text-[10px] text-slate-500 font-mono font-normal">SaaS Cloud & Edge</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {platformServices.map((service) => {
            const Icon = getIcon(service.id);
            const iconColor = getIconColor(service.status);
            const signalColor = getSignalColor(service.status);
            const isDb = service.id === 'supabase';

            return (
              <div
                key={service.id}
                className={`rounded-xl border border-slate-800/90 bg-[#0C111D] p-3.5 h-[76px] flex flex-col justify-between hover:bg-[#111827] hover:border-slate-700 transition-colors group ${getCardAccent(service.status)}`}
                title={service.reason ? `${service.details || ''} - ${service.reason}` : service.details || undefined}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 min-w-0">
                    <Icon className={`h-4 w-4 ${iconColor} transition-colors shrink-0`} />
                    <span className="font-semibold text-xs text-slate-100 truncate">{service.name}</span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {isDb && service.latencyMs !== null && (
                      <span className="px-1.5 py-0.5 rounded bg-[#090D17] text-slate-200 text-[10px] font-mono tabular-nums border border-slate-800">
                        {service.latencyMs} ms
                      </span>
                    )}
                    {getStatusDot(service.status)}
                  </div>
                </div>

                <div className="flex items-center justify-between text-[11px] text-slate-400">
                  <span className="truncate pr-2">{service.details || service.reason || 'SaaS'}</span>
                  <span className={`font-mono text-[10px] tabular-nums ${signalColor} shrink-0`}>
                    {service.status === 'operational' ? 'Ativo · LIVE' : service.status.toUpperCase()}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Grupo 2: Servidor do Cartório, Banco Local & Subsistemas Connector (6 cards / 3 colunas) */}
      <div>
        <div className="text-[11px] uppercase font-semibold tracking-wider text-slate-400 mb-2.5 flex items-center gap-2">
          <span>Servidor do Cartório & Subsistemas do Connector</span>
          <span className="text-slate-700 font-normal">/</span>
          <span className="text-[10px] text-slate-500 font-mono font-normal">SQL WEBRI · Worker 24/7 · SMB · Porta 8765 · Rust CLI · SQLite WAL</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {cartorioServices.map((service) => {
            const Icon = getIcon(service.id);
            const iconColor = getIconColor(service.status);
            const signalColor = getSignalColor(service.status);

            return (
              <div
                key={service.id}
                className={`rounded-xl border border-slate-800/90 bg-[#0C111D] p-3.5 h-[76px] flex flex-col justify-between hover:bg-[#111827] hover:border-slate-700 transition-colors group ${getCardAccent(service.status)}`}
                title={service.reason ? `${service.details || ''} - ${service.reason}` : service.details || undefined}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 min-w-0">
                    <Icon className={`h-4 w-4 ${iconColor} transition-colors shrink-0`} />
                    <span className="font-semibold text-xs text-slate-100 truncate">{service.name}</span>
                  </div>
                  {getStatusDot(service.status)}
                </div>

                <div className="flex items-center justify-between text-[11px] text-slate-400">
                  <span className="truncate pr-2">{service.details || 'Serviço'}</span>
                  <span className={`font-mono text-[10px] tabular-nums ${signalColor} shrink-0`}>
                    {service.lastSignalAt && service.lastSignalAt !== 'Não disponível' 
                      ? `${service.lastSignalAt} · ${service.provenance === 'live' ? 'LIVE' : 'CALC'}`
                      : (service.status === 'operational' ? 'Ativo · LIVE' : service.status.toUpperCase())}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {otherServices.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2">
          {otherServices.map((service) => {
            const Icon = getIcon(service.id);
            return (
              <div
                key={service.id}
                className={`rounded-xl border border-slate-800/90 bg-[#0C111D] p-3.5 h-[76px] flex flex-col justify-between hover:bg-[#111827] hover:border-slate-700 transition-colors ${getCardAccent(service.status)}`}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Icon className={`h-4 w-4 ${getIconColor(service.status)}`} />
                    <span className="font-semibold text-xs text-slate-100">{service.name}</span>
                  </div>
                  {getStatusDot(service.status)}
                </div>
                <div className="flex items-center justify-between text-[11px] text-slate-400">
                  <span className="truncate">{service.details}</span>
                  <span className={`font-mono text-[10px] ${getSignalColor(service.status)}`}>{service.status}</span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
