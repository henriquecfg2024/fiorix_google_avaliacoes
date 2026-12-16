'use client';

import React, { useState, useEffect, useTransition } from 'react';
import {
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from 'recharts';
import {
  TrendingUp,
  RefreshCw,
  Database,
  Layers,
  Clock,
  Zap,
} from 'lucide-react';
import type { TelemetryHistoryResponse, TelemetryPoint } from '@/lib/health/types';

interface CustomTooltipProps {
  active?: boolean;
  payload?: Array<{
    color?: string;
    name?: string;
    value?: number;
    payload?: TelemetryPoint;
  }>;
  label?: string;
}

function IngestionTooltip({ active, payload, label }: CustomTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;

  const dataPoint = payload[0]?.payload;
  const total = dataPoint?.totalRecords ?? 0;
  const batches = dataPoint?.batchCount ?? 0;

  return (
    <div className="rounded-xl border border-slate-700/80 bg-[#0C111D] p-3 text-xs text-slate-100 shadow-2xl backdrop-blur-xl min-w-[210px]">
      <div className="flex items-center justify-between border-b border-slate-800 pb-2 mb-2">
        <span className="font-semibold text-white">{label || dataPoint?.label}</span>
        <span className="text-[10px] font-mono text-slate-400 tabular-nums">{batches} lote(s)</span>
      </div>
      <div className="space-y-1.5 font-sans">
        {payload.map((item, idx) => {
          const val = Number(item.value || 0);
          if (val === 0) return null;
          return (
            <div key={idx} className="flex items-center justify-between gap-3">
              <span className="flex items-center gap-1.5 text-slate-300">
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: item.color }} />
                {item.name}
              </span>
              <span className="font-mono tabular-nums font-semibold text-white">
                {val.toLocaleString('pt-BR')}
              </span>
            </div>
          );
        })}
      </div>
      <div className="mt-2.5 pt-2 border-t border-slate-800 flex items-center justify-between font-semibold">
        <span className="text-slate-400">Total:</span>
        <span className="font-mono tabular-nums text-sky-300">{total.toLocaleString('pt-BR')} regs</span>
      </div>
    </div>
  );
}

function DurationTooltip({ active, payload, label }: CustomTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;

  const dataPoint = payload[0]?.payload;
  const duration = dataPoint?.avgDurationMs ?? 0;
  const batches = dataPoint?.batchCount ?? 0;

  return (
    <div className="rounded-xl border border-slate-700/80 bg-[#0C111D] p-3 text-xs text-slate-100 shadow-2xl backdrop-blur-xl min-w-[190px]">
      <div className="border-b border-slate-800 pb-2 mb-2 font-semibold text-white">
        {label || dataPoint?.label}
      </div>
      <div className="flex items-center justify-between text-slate-300 py-1">
        <span>Tempo Médio:</span>
        <span className="font-mono tabular-nums font-bold text-sky-300">
          {duration > 0 ? `${(duration / 1000).toFixed(2)}s (${duration}ms)` : 'Sem lotes'}
        </span>
      </div>
      <div className="flex items-center justify-between text-slate-400 text-[11px] pt-1 border-t border-slate-800">
        <span>Lotes no intervalo:</span>
        <span className="font-mono tabular-nums text-white">{batches}</span>
      </div>
    </div>
  );
}

export function OperationsChartsSection() {
  const [isMounted, setIsMounted] = useState(false);
  const [range, setRange] = useState<'24h' | '7d' | '30d'>('24h');
  const [data, setData] = useState<TelemetryHistoryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    setIsMounted(true);
  }, []);

  const fetchTelemetry = async (selectedRange: '24h' | '7d' | '30d') => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/v1/operacoes/telemetry-history?range=${selectedRange}`, {
        cache: 'no-store',
      });
      if (!res.ok) {
        throw new Error('Falha ao carregar telemetria temporal');
      }
      const json: TelemetryHistoryResponse = await res.json();
      setData(json);
    } catch (err: any) {
      console.error(err);
      setError(err.message || 'Erro ao carregar dados');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchTelemetry(range);
  }, [range]);

  const handleRangeChange = (newRange: '24h' | '7d' | '30d') => {
    setRange(newRange);
    startTransition(() => {
      fetchTelemetry(newRange);
    });
  };

  return (
    <section className="rounded-xl border border-slate-800/90 bg-[#0C111D] p-5 shadow-lg space-y-5">
      {/* Header com Range Selector */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h3 className="text-sm font-semibold text-white tracking-wide">
            Análise Temporal de Ingestão & Performance
          </h3>
          <p className="text-xs text-slate-400 mt-1">
            Volume de registros processados e tempo de resposta por janela
          </p>
        </div>

        <div className="flex items-center gap-2">
          {/* Pills */}
          <div className="flex items-center gap-1 p-1 rounded-lg bg-[#090D17] border border-slate-800 text-xs font-mono">
            <button
              type="button"
              onClick={() => handleRangeChange('24h')}
              className={`px-2.5 py-1 rounded-md font-medium transition-all cursor-pointer ${
                range === '24h'
                  ? 'bg-sky-500/20 text-sky-200 border border-sky-500/35'
                  : 'text-slate-400 hover:text-slate-100 border border-transparent'
              }`}
            >
              24 Horas
            </button>
            <button
              type="button"
              onClick={() => handleRangeChange('7d')}
              className={`px-2.5 py-1 rounded-md font-medium transition-all cursor-pointer ${
                range === '7d'
                  ? 'bg-sky-500/20 text-sky-200 border border-sky-500/35'
                  : 'text-slate-400 hover:text-slate-100 border border-transparent'
              }`}
            >
              7 Dias
            </button>
            <button
              type="button"
              onClick={() => handleRangeChange('30d')}
              className={`px-2.5 py-1 rounded-md font-medium transition-all cursor-pointer ${
                range === '30d'
                  ? 'bg-sky-500/20 text-sky-200 border border-sky-500/35'
                  : 'text-slate-400 hover:text-slate-100 border border-transparent'
              }`}
            >
              30 Dias
            </button>
          </div>

          <button
            type="button"
            onClick={() => fetchTelemetry(range)}
            disabled={loading || isPending}
            className="p-2 rounded-lg bg-[#090D17] hover:bg-[#111827] text-slate-400 hover:text-slate-100 border border-slate-800 hover:border-slate-700 transition-all disabled:opacity-40 cursor-pointer"
            title="Recarregar"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin text-sky-400' : ''}`} />
          </button>
        </div>
      </div>

      {/* 4 KPIs Compactos */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 font-mono tabular-nums">
        <div className="p-3.5 rounded-lg bg-[#090D17] border border-slate-800/80">
          <span className="text-[10px] font-sans uppercase font-semibold text-slate-400 tracking-wider block">Total Ingerido</span>
          <span className="text-xl font-bold text-slate-100 mt-1 block">
            {data?.summary ? data.summary.totalRecords.toLocaleString('pt-BR') : '—'}
          </span>
          <span className="text-[10px] text-slate-400 mt-0.5 block">
            {range === '24h' ? 'Últimas 24 horas' : range === '7d' ? 'Últimos 7 dias' : 'Últimos 30 dias'}
          </span>
        </div>

        <div className="p-3.5 rounded-lg bg-[#090D17] border border-slate-800/80">
          <span className="text-[10px] font-sans uppercase font-semibold text-slate-400 tracking-wider block">Lotes Processados</span>
          <span className="text-xl font-bold text-slate-100 mt-1 block">
            {data?.summary ? data.summary.totalBatches.toLocaleString('pt-BR') : '—'}
          </span>
          <span className="text-[10px] text-slate-400 mt-0.5 block">
            {data?.summary && data.summary.totalBatches > 0 ? 'Auditados no PostgreSQL' : 'Sem lotes no período'}
          </span>
        </div>

        <div className="p-3.5 rounded-lg bg-[#090D17] border border-slate-800/80">
          <span className="text-[10px] font-sans uppercase font-semibold text-slate-400 tracking-wider block">Tempo Médio / Lote</span>
          <span className="text-xl font-bold text-slate-100 mt-1 block">
            {data?.summary?.avgDurationMs ? `${(data.summary.avgDurationMs / 1000).toFixed(1)}s` : '—'}
          </span>
          <span className="text-[10px] text-slate-400 mt-0.5 block">
            {data?.summary?.avgDurationMs ? `${data.summary.avgDurationMs} ms por lote` : 'Aguardando lotes'}
          </span>
        </div>

        <div className="p-3.5 rounded-lg bg-[#090D17] border border-slate-800/80">
          <span className="text-[10px] font-sans uppercase font-semibold text-slate-400 tracking-wider block">Taxa de Sucesso</span>
          <span
            className={`text-xl font-bold mt-1 block ${
              data?.summary?.successRatePercent !== undefined && data.summary.successRatePercent < 100
                ? 'text-amber-400'
                : 'text-emerald-400'
            }`}
          >
            {data?.summary?.successRatePercent !== undefined ? `${data.summary.successRatePercent}%` : '100%'}
          </span>
          <span
            className={`text-[10px] mt-0.5 block ${
              data?.summary?.successRatePercent !== undefined && data.summary.successRatePercent < 100
                ? 'text-amber-300'
                : 'text-slate-400'
            }`}
          >
            {data?.summary?.successRatePercent !== undefined && data.summary.successRatePercent < 100
              ? 'Verifique histórico de lotes'
              : '0 falhas registradas'}
          </span>
        </div>
      </div>

      {/* Gráficos */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-1">
        {/* Gráfico 1: Área - Fluxo de Ingestão */}
        <div className="p-4 rounded-lg bg-[#090D17] border border-slate-800/80 space-y-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-100">
              Fluxo de Ingestão por Módulo ({range === '24h' ? '24h' : range === '7d' ? '7d' : '30d'})
            </span>
            <span className="text-[11px] font-mono text-slate-400">
              {range === '24h' ? 'registros / hora' : 'registros / dia'}
            </span>
          </div>

          <div className="h-44 w-full min-w-0" style={{ minWidth: 0, height: 176 }}>
            {loading || !isMounted ? (
              <div className="h-full w-full flex items-center justify-center text-slate-400 text-xs">
                Carregando telemetria...
              </div>
            ) : data && data.timeline.length > 0 ? (
              <ResponsiveContainer width="100%" height={176} minWidth={0} minHeight={0}>
                <AreaChart data={data.timeline} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                  <defs>
                    <linearGradient id="gradFlow" x1="0%" y1="0%" x2="0%" y2="100%">
                      <stop offset="0%" stopColor="#38BDF8" stopOpacity={0.32} />
                      <stop offset="100%" stopColor="#38BDF8" stopOpacity={0.0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" vertical={false} />
                  <XAxis
                    dataKey="label"
                    stroke="#64748B"
                    tick={{ fill: '#94A3B8', fontSize: 10 }}
                    tickLine={false}
                    interval="preserveStartEnd"
                  />
                  <YAxis
                    stroke="#64748B"
                    tick={{ fill: '#94A3B8', fontSize: 10 }}
                    tickLine={false}
                    tickFormatter={(v) => (v >= 1000 ? `${(v / 1000).toFixed(0)}k` : v)}
                  />
                  <Tooltip content={<IngestionTooltip />} />
                  <Area
                    type="monotone"
                    dataKey="totalRecords"
                    name="Total Ingerido"
                    stroke="#38BDF8"
                    strokeWidth={2}
                    fillOpacity={1}
                    fill="url(#gradFlow)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full w-full flex items-center justify-center text-slate-400 text-xs">
                Nenhum lote registrado neste período
              </div>
            )}
          </div>
        </div>

        {/* Gráfico 2: Barras - Duração Média dos Lotes */}
        <div className="p-4 rounded-lg bg-[#090D17] border border-slate-800/80 space-y-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-100">Duração Média dos Lotes (ms)</span>
            <span className="text-[11px] font-mono tabular-nums text-slate-300">
              Média: {data?.summary?.avgDurationMs ? `${data.summary.avgDurationMs} ms` : '—'}
            </span>
          </div>

          <div className="h-44 w-full min-w-0" style={{ minWidth: 0, height: 176 }}>
            {loading || !isMounted ? (
              <div className="h-full w-full flex items-center justify-center text-slate-400 text-xs">
                Carregando...
              </div>
            ) : data && data.timeline.length > 0 ? (
              <ResponsiveContainer width="100%" height={176} minWidth={0} minHeight={0}>
                <BarChart data={data.timeline} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" vertical={false} />
                  <XAxis
                    dataKey="label"
                    stroke="#64748B"
                    tick={{ fill: '#94A3B8', fontSize: 10 }}
                    tickLine={false}
                    interval="preserveStartEnd"
                  />
                  <YAxis
                    stroke="#64748B"
                    tick={{ fill: '#94A3B8', fontSize: 10 }}
                    tickLine={false}
                    tickFormatter={(v) => `${v}ms`}
                  />
                  <Tooltip content={<DurationTooltip />} />
                  <Bar
                    dataKey="avgDurationMs"
                    name="Duração Média"
                    fill="#38BDF8"
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full w-full flex items-center justify-center text-slate-400 text-xs">
                Sem telemetria recente
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
