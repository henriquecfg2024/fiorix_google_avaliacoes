'use client';

import React from 'react';
import { CheckCircle2, Copy, ShieldCheck, Terminal } from 'lucide-react';
import { MINIMUM_PERMISSIONS_SQL_SCRIPT } from '@/lib/srvsql-performance/sql-queries';
import type { SrvsqlPerformanceDashboardSnapshot } from '@/lib/srvsql-performance/types';

export interface SrvsqlColetaAcessoTabProps {
  snapshot: SrvsqlPerformanceDashboardSnapshot;
  copiedSqlNotice: string | null;
  onCopyText: (text: string, label: string) => void;
}

export function SrvsqlColetaAcessoTab({
  snapshot,
  copiedSqlNotice,
  onCopyText,
}: SrvsqlColetaAcessoTabProps) {
  return (
    <div className="space-y-6">
      {/* Resultado real da sondagem no SRVSQL */}
      <div className="rounded-xl border border-slate-800/90 bg-[#0C111D] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold text-white flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-sky-400" />
            Diagnóstico Real de Conectividade e Permissões em SRVSQL (10.0.0.25)
          </h2>
          <span className="text-xs font-mono text-sky-300">
            Coletor desacoplado da UI · Somente Leitura
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          <div className="rounded-lg border border-slate-800/80 bg-[#090D17] p-4 space-y-1">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Instância SQL Server Detectada
            </span>
            <div className="text-sm font-bold text-white">
              {snapshot.sqlMetadata.serverName || 'SRVSQL'} (
              {snapshot.sqlMetadata.instanceName || 'MSSQLSERVER'})
            </div>
            <div className="font-mono tabular-nums text-slate-300">
              SQL Server 2012 {snapshot.sqlMetadata.productLevel} ({snapshot.sqlMetadata.productVersion})
            </div>
            <div className="text-slate-400">{snapshot.sqlMetadata.edition}</div>
          </div>

          <div className="rounded-lg border border-slate-800/80 bg-[#090D17] p-4 space-y-1">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Permissão Mínima p/ DMVs (SQL 2012 SP4)
            </span>
            <div
              className={`text-sm font-bold ${
                snapshot.sqlMetadata.hasViewServerState ? 'text-emerald-300' : 'text-amber-300'
              }`}
            >
              VIEW SERVER STATE: {snapshot.sqlMetadata.hasViewServerState ? 'Concedida' : 'Pendente (0)'}
            </div>
            <div className="text-slate-400">
              Login atual: <code className="text-sky-300">{snapshot.sqlMetadata.loginUsed}</code> ·{' '}
              {snapshot.sqlMetadata.hasViewAnyDefinition
                ? 'VIEW ANY DEFINITION: Concedida · Somente Leitura.'
                : 'Não exige sysadmin.'}
            </div>
          </div>

          <div className="rounded-lg border border-slate-800/80 bg-[#090D17] p-4 space-y-1">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Agente Zabbix ({snapshot.zabbixProbe.host || 'srvsql'}:{snapshot.zabbixProbe.port || 10050})
            </span>
            <div
              className={`text-sm font-bold ${
                snapshot.zabbixProbe.status === 'CONNECTED'
                  ? 'text-emerald-300'
                  : snapshot.zabbixProbe.status === 'PASSIVE_REJECTED_BY_WHITELIST_OR_PSK'
                    ? 'text-sky-300'
                    : 'text-slate-300'
              }`}
            >
              {snapshot.zabbixProbe.status === 'CONNECTED'
                ? 'Integrado · Ativo'
                : snapshot.zabbixProbe.status === 'PASSIVE_REJECTED_BY_WHITELIST_OR_PSK'
                  ? 'Porta 10050 Aberta · Passivo Restrito (Opcional)'
                  : 'Opcional · Não Configurado'}
            </div>
            <div className="text-slate-400">{snapshot.zabbixProbe.detail}</div>
          </div>
        </div>

        {/* Script SQL de permissão mínima (expandido apenas se pendente) */}
        {snapshot.sqlMetadata.hasViewServerState ? (
          <details className="rounded-lg border border-emerald-500/25 bg-emerald-500/[0.05] p-3.5 text-xs">
            <summary className="cursor-pointer font-semibold text-emerald-300 flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                Permissões mínimas já concedidas ao login [{snapshot.sqlMetadata.loginUsed}] (clique para consultar o script T-SQL de referência)
              </span>
            </summary>
            <div className="mt-3 space-y-2 border-t border-emerald-500/20 pt-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-200 flex items-center gap-1.5">
                  <Terminal className="h-3.5 w-3.5 text-sky-400" />
                  Script T-SQL de referência
                </span>
                <button
                  type="button"
                  onClick={() => onCopyText(MINIMUM_PERMISSIONS_SQL_SCRIPT, 'Script GRANT VIEW SERVER STATE copiado!')}
                  className="inline-flex items-center gap-1.5 rounded border border-slate-700/80 bg-[#090D17] px-2.5 py-1 text-xs font-semibold text-sky-300 hover:bg-[#111827] cursor-pointer transition"
                >
                  <Copy className="h-3.5 w-3.5" />
                  <span>{copiedSqlNotice || 'Copiar T-SQL'}</span>
                </button>
              </div>
              <pre className="overflow-x-auto text-[11px] font-mono text-slate-300 leading-relaxed">
                {MINIMUM_PERMISSIONS_SQL_SCRIPT}
              </pre>
            </div>
          </details>
        ) : (
          <div className="rounded-lg border border-slate-800/80 bg-[#090D17] p-4 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-200 flex items-center gap-1.5">
                <Terminal className="h-3.5 w-3.5 text-sky-400" />
                Script de Permissão Mínima para Habilitar Coleta Completa de DMVs no SRVSQL
              </span>
              <button
                type="button"
                onClick={() => onCopyText(MINIMUM_PERMISSIONS_SQL_SCRIPT, 'Script GRANT VIEW SERVER STATE copiado!')}
                className="inline-flex items-center gap-1.5 rounded border border-slate-700/80 bg-[#0C111D] px-2.5 py-1 text-xs font-semibold text-sky-300 hover:bg-[#111827] cursor-pointer transition"
              >
                <Copy className="h-3.5 w-3.5" />
                <span>{copiedSqlNotice || 'Copiar T-SQL'}</span>
              </button>
            </div>
            <pre className="overflow-x-auto text-[11px] font-mono text-slate-300 leading-relaxed">
              {MINIMUM_PERMISSIONS_SQL_SCRIPT}
            </pre>
          </div>
        )}

        {/* Status / guia de integração Zabbix Agent 2 / API JSON-RPC */}
        {snapshot.zabbixProbe.status === 'CONNECTED' ? (
          <details className="rounded-lg border border-emerald-500/25 bg-emerald-500/[0.05] p-3.5 text-xs">
            <summary className="cursor-pointer font-semibold text-emerald-300 flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                Integração Zabbix Agent 2 já ativa em{' '}
                {snapshot.zabbixProbe.host || 'srvsql'}:{snapshot.zabbixProbe.port || 10050} (clique
                para consultar referência)
              </span>
              <span className="text-[11px] font-mono font-normal text-emerald-400/80">
                Ativo · Sonda Passiva (:10050)
              </span>
            </summary>
            <div className="mt-3 space-y-3 border-t border-emerald-500/20 pt-3 text-slate-300">
              <p className="text-slate-300">
                A sonda passiva do Zabbix Agent 2 (Opção A) já está ativa e coletando volumes e
                métricas do sistema operacional em modo somente leitura. Não é necessário
                configurar a API JSON-RPC (Opção B).
              </p>
              <div className="rounded border border-emerald-500/20 bg-[#0C111D] p-3 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <strong className="text-slate-200">
                    Opção A · zabbix_agent2.conf (Ativa em {snapshot.zabbixProbe.host || 'srvsql'})
                  </strong>
                  <button
                    type="button"
                    onClick={() =>
                      onCopyText(
                        'Server=<SERVIDOR_ZABBIX>,<IP_DO_SRVFILES>\n# Servico Windows "Zabbix Agent 2" ativo na porta TCP 10050 (somente leitura)',
                        'Referência zabbix_agent2.conf copiada!',
                      )
                    }
                    className="inline-flex items-center gap-1 rounded border border-slate-700/80 bg-[#090D17] px-2 py-0.5 text-[11px] text-sky-300 hover:bg-[#111827] cursor-pointer transition"
                  >
                    <Copy className="h-3 w-3" />
                    Copiar
                  </button>
                </div>
                <pre className="text-[11px] font-mono text-slate-300 whitespace-pre-wrap">
                  {
                    'Server=<SERVIDOR_ZABBIX>,<IP_DO_SRVFILES>\n# Servico Windows "Zabbix Agent 2" ativo na porta TCP 10050 (somente leitura)'
                  }
                </pre>
              </div>
              <p className="text-[11px] text-slate-400">
                Nota: a Opção B (API JSON-RPC via ZABBIX_API_URL / ZABBIX_API_TOKEN) é
                dispensável enquanto a sonda passiva na porta 10050 estiver respondendo.
              </p>
            </div>
          </details>
        ) : (
          <details className="rounded-lg border border-slate-800/80 bg-[#090D17] p-3.5 text-xs">
            <summary className="cursor-pointer font-semibold text-sky-300 flex items-center justify-between gap-2">
              <span>
                Integração Zabbix opcional — clique para ver parâmetros do zabbix_agent2.conf ou API Zabbix
              </span>
              <span className="text-[11px] font-normal text-slate-400">Opcional (DMVs já ativas via FIORIXConnector)</span>
            </summary>
            <div className="mt-3 space-y-3 border-t border-slate-800 pt-3 text-slate-300">
              <p className="text-slate-400">
                As DMVs do SQL Server 2012 e os contadores expostos pelo conector já alimentam este painel sem depender do Zabbix. Caso deseje habilitar a sonda passiva ou a API JSON-RPC do Zabbix:
              </p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="rounded border border-slate-800 bg-[#0C111D] p-3 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <strong className="text-slate-200">Opção A · zabbix_agent2.conf (no SRVSQL)</strong>
                    <button
                      type="button"
                      onClick={() =>
                        onCopyText(
                          'Server=127.0.0.1,<IP_DO_SRVFILES>\n# Em seguida reiniciar o servico Windows "Zabbix Agent 2"',
                          'Diretiva zabbix_agent2.conf copiada!',
                        )
                      }
                      className="inline-flex items-center gap-1 rounded border border-slate-700/80 bg-[#090D17] px-2 py-0.5 text-[11px] text-sky-300 hover:bg-[#111827] cursor-pointer transition"
                    >
                      <Copy className="h-3 w-3" />
                      Copiar
                    </button>
                  </div>
                  <pre className="text-[11px] font-mono text-slate-300 whitespace-pre-wrap">
                    {'Server=127.0.0.1,<IP_DO_SRVFILES>\n# Reiniciar servico "Zabbix Agent 2" no SRVSQL'}
                  </pre>
                </div>
                <div className="rounded border border-slate-800 bg-[#0C111D] p-3 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <strong className="text-slate-200">Opção B · API JSON-RPC (no FIORIXConnector)</strong>
                    <button
                      type="button"
                      onClick={() =>
                        onCopyText(
                          'ZABBIX_API_URL=https://<servidor-zabbix>/api_jsonrpc.php\nZABBIX_API_TOKEN=<token-somente-leitura>',
                          'Variáveis ZABBIX_API copiadas!',
                        )
                      }
                      className="inline-flex items-center gap-1 rounded border border-slate-700/80 bg-[#090D17] px-2 py-0.5 text-[11px] text-sky-300 hover:bg-[#111827] cursor-pointer transition"
                    >
                      <Copy className="h-3 w-3" />
                      Copiar
                    </button>
                  </div>
                  <pre className="text-[11px] font-mono text-slate-300 whitespace-pre-wrap">
                    {'ZABBIX_API_URL=https://<servidor-zabbix>/api_jsonrpc.php\nZABBIX_API_TOKEN=<token-somente-leitura>'}
                  </pre>
                </div>
              </div>
            </div>
          </details>
        )}
      </div>

      {/* Vínculo Auditado do Ambiente WEBRI / SIPLAN (somente leitura) */}
      <div className="rounded-xl border border-slate-800/90 bg-[#0C111D] p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-white">
            Vínculo Auditado do Ecossistema WEBRI / SIPLAN (Somente Leitura)
          </h3>
          <span className="text-xs text-slate-400">
            {snapshot.webriConfig.updatedBy}
          </span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div className="rounded-lg border border-slate-800/80 bg-[#090D17] p-3 space-y-1">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Bancos Monitorados ({snapshot.webriConfig.databases.length})
            </span>
            <div className="font-mono text-slate-200 break-words">
              {snapshot.webriConfig.databases.join(', ')}
            </div>
          </div>
          <div className="rounded-lg border border-slate-800/80 bg-[#090D17] p-3 space-y-1">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Logins WEBRI/SIPLAN
            </span>
            <div className="font-mono text-slate-200 break-words">
              {snapshot.webriConfig.logins.join(', ')}
            </div>
          </div>
          <div className="rounded-lg border border-slate-800/80 bg-[#090D17] p-3 space-y-1">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Hosts Conhecidos
            </span>
            <div className="font-mono text-slate-200 break-words">
              {snapshot.webriConfig.hosts.join(', ')}
            </div>
          </div>
          <div className="rounded-lg border border-slate-800/80 bg-[#090D17] p-3 space-y-1">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Serviços Windows Associados
            </span>
            <div className="font-mono text-slate-200 break-words">
              {snapshot.webriConfig.windowsServices.join(', ')}
            </div>
          </div>
        </div>
      </div>

      {/* Indicadores de Cobertura: Fontes Disponíveis vs Fontes Sem Permissão */}
      <div className="rounded-xl border border-slate-800/90 bg-[#0C111D] p-5 space-y-3">
        <h3 className="text-sm font-bold text-white">
          Indicadores de Cobertura das Fontes de Dados
        </h3>
        <div className="space-y-2.5">
          {snapshot.coverageSources.map((src) => (
            <div
              key={src.id}
              className="rounded-lg border border-slate-800/80 bg-[#090D17] p-3.5 text-xs flex flex-wrap items-start justify-between gap-3"
            >
              <div className="space-y-1 max-w-3xl">
                <div className="font-bold text-slate-100">{src.name}</div>
                <div className="text-slate-400">
                  <strong>Permissão / Requisito:</strong> {src.requiredPermission}
                </div>
                <div className="text-slate-400">
                  <strong>Ação recomendada:</strong> {src.remediationStep}
                </div>
              </div>
              <span
                className={`rounded border px-2.5 py-1 text-[11px] font-mono font-bold ${
                  src.status === 'DISPONIVEL'
                    ? 'bg-emerald-500/12 text-emerald-300 border-emerald-500/30'
                    : src.status === 'SEM_PERMISSAO'
                      ? 'bg-amber-500/12 text-amber-300 border-amber-500/35'
                      : src.status === 'OPCIONAL_DESATIVADO'
                        ? 'bg-sky-500/12 text-sky-200 border-sky-500/30'
                        : 'bg-[#111827] text-slate-300 border-slate-800'
                }`}
              >
                {src.status.replace(/_/g, ' ')}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
