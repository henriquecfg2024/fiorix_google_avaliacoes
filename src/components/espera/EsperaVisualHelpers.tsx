'use client';

import React, { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, Info, ShieldCheck, X } from 'lucide-react';
import { cleanServiceName, type SortField } from '@/lib/espera/espera-client-helpers';

export function CircularSlaGauge({
  percentage,
  slaMinutes = 15,
  isOpen = false,
  onToggleOpen,
  onClose,
}: {
  percentage: number;
  slaMinutes?: number;
  isOpen?: boolean;
  onToggleOpen?: () => void;
  onClose?: () => void;
}) {
  const radius = 64;
  const strokeWidth = 10;
  const circumference = 2 * Math.PI * radius;
  const safePercentage = Math.min(100, Math.max(0, percentage));
  const strokeDashoffset = circumference - (safePercentage / 100) * circumference;

  const [isHovered, setIsHovered] = useState(false);
  const containerRef = React.useRef<HTMLDivElement>(null);
  const showPopover = isOpen || isHovered;

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsHovered(false);
        if (onClose) onClose();
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setIsHovered(false);
        if (onClose) onClose();
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [onClose]);

  let color = '#10B981';
  let label = 'Meta Atingida';
  let badgeBg = 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20';

  if (safePercentage >= 90) {
    color = '#10B981';
    label = 'Excelente';
    badgeBg = 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20';
  } else if (safePercentage >= 80) {
    color = '#10B981';
    label = 'Meta Atingida';
    badgeBg = 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20';
  } else if (safePercentage >= 65) {
    color = '#F59E0B';
    label = 'Atenção';
    badgeBg = 'bg-amber-500/10 text-amber-400 border-amber-500/20';
  } else {
    color = '#F43F5E';
    label = 'Crítico';
    badgeBg = 'bg-rose-500/10 text-rose-400 border-rose-500/20';
  }

  return (
    <div
      ref={containerRef}
      className="relative flex flex-col items-center justify-center p-2 cursor-pointer group"
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      onClick={() => onToggleOpen?.()}
      title="Clique ou passe o cursor sobre o SLA Geral para ver os critérios explicativos"
    >
      <svg className="w-40 h-40 transform -rotate-90 group-hover:scale-[1.03] transition-transform duration-300">
        <circle
          cx="80"
          cy="80"
          r={radius}
          stroke="rgba(255, 255, 255, 0.08)"
          strokeWidth={strokeWidth}
          fill="transparent"
        />
        <circle
          cx="80"
          cy="80"
          r={radius}
          stroke={color}
          strokeWidth={strokeWidth}
          strokeDasharray={circumference}
          strokeDashoffset={strokeDashoffset}
          strokeLinecap="round"
          className="transition-all duration-1000 ease-out"
          fill="transparent"
        />
      </svg>

      <div className="absolute inset-0 flex flex-col items-center justify-center text-center select-none pointer-events-none">
        <span className="text-3xl font-black font-mono tracking-tight text-white group-hover:text-emerald-300 transition-colors">
          {safePercentage}%
        </span>
        <div className="flex items-center gap-1">
          <span className="text-[10px] uppercase font-bold tracking-widest text-slate-400 group-hover:text-indigo-300 transition-colors">
            SLA Geral
          </span>
          <Info className="w-3 h-3 text-slate-500 group-hover:text-indigo-400 transition-colors" />
        </div>
        <span className={`mt-1 text-[10px] font-bold px-2 py-0.5 rounded-full border shadow-sm ${badgeBg}`}>
          {label}
        </span>
        <span className="text-[9px] text-slate-500 group-hover:text-slate-400 transition-colors mt-0.5 font-medium">
          Ver critérios
        </span>
      </div>

      {showPopover && (
        <div
          className="absolute z-50 top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[460px] max-w-[calc(100vw-2.5rem)] bg-[#0B1020]/95 backdrop-blur-2xl border border-indigo-500/30 rounded-2xl p-4 shadow-2xl shadow-black/95 animate-in fade-in zoom-in-95 duration-200 text-left cursor-default pointer-events-auto"
          onMouseEnter={() => setIsHovered(true)}
          onMouseLeave={() => setIsHovered(false)}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center justify-between pb-2.5 mb-2.5 border-b border-white/10">
            <div className="flex items-center gap-2">
              <div className="p-1 rounded-lg bg-indigo-500/20 text-indigo-400 border border-indigo-500/30">
                <ShieldCheck className="w-4 h-4 text-indigo-400" />
              </div>
              <div>
                <h4 className="text-xs font-bold text-white tracking-wide">
                  Critérios de Classificação do SLA Geral
                </h4>
                <p className="text-[10px] text-slate-400">
                  Índice Atual:{' '}
                  <span className="font-mono font-bold text-emerald-400">
                    {safePercentage}% ({label})
                  </span>
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setIsHovered(false);
                if (onClose) onClose();
              }}
              className="p-1 text-slate-400 hover:text-white rounded-lg hover:bg-white/10 transition-colors"
              title="Fechar"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="overflow-hidden rounded-xl border border-white/10 bg-white/[0.02]">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-white/10 bg-white/[0.03] text-[10px] uppercase font-bold tracking-wider text-slate-400">
                  <th className="py-2 px-2.5">Faixa de SLA</th>
                  <th className="py-2 px-2 text-center">Cor</th>
                  <th className="py-2 px-2">Status / Selo</th>
                  <th className="py-2 px-2.5">Descrição</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                <tr
                  className={`transition-colors ${
                    safePercentage >= 90
                      ? 'bg-emerald-500/15 border-l-2 border-emerald-400 font-medium'
                      : 'hover:bg-white/[0.02]'
                  }`}
                >
                  <td className="py-2 px-2.5 font-mono font-bold text-white whitespace-nowrap">≥ 90%</td>
                  <td className="py-2 px-2 text-center">
                    <div className="flex items-center justify-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 shadow-sm shadow-emerald-400/50" />
                      <span className="text-[10px] text-slate-300 hidden sm:inline">Verde</span>
                    </div>
                  </td>
                  <td className="py-2 px-2">
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 whitespace-nowrap">
                      Excelente
                    </span>
                  </td>
                  <td className="py-2 px-2.5 text-slate-300 text-[11px]">
                    Desempenho acima da média
                    {safePercentage >= 90 && (
                      <span className="ml-1 text-[9px] font-bold text-emerald-400 bg-emerald-500/20 px-1.5 py-0.5 rounded">
                        ★ Atual
                      </span>
                    )}
                  </td>
                </tr>

                <tr
                  className={`transition-colors ${
                    safePercentage >= 80 && safePercentage < 90
                      ? 'bg-emerald-500/15 border-l-2 border-emerald-400 font-medium'
                      : 'hover:bg-white/[0.02]'
                  }`}
                >
                  <td className="py-2 px-2.5 font-mono font-bold text-white whitespace-nowrap">80% a 89%</td>
                  <td className="py-2 px-2 text-center">
                    <div className="flex items-center justify-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 shadow-sm shadow-emerald-400/50" />
                      <span className="text-[10px] text-slate-300 hidden sm:inline">Verde</span>
                    </div>
                  </td>
                  <td className="py-2 px-2">
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 whitespace-nowrap">
                      Meta Atingida
                    </span>
                  </td>
                  <td className="py-2 px-2.5 text-slate-200 text-[11px]">
                    Cumprimento pleno do SLA
                    {safePercentage >= 80 && safePercentage < 90 && (
                      <span className="ml-1.5 text-[9px] font-bold text-emerald-400 bg-emerald-500/25 px-1.5 py-0.5 rounded border border-emerald-500/40 inline-block">
                        ✓ Seu SLA ({safePercentage}%)
                      </span>
                    )}
                  </td>
                </tr>

                <tr
                  className={`transition-colors ${
                    safePercentage >= 65 && safePercentage < 80
                      ? 'bg-amber-500/15 border-l-2 border-amber-400 font-medium'
                      : 'hover:bg-white/[0.02]'
                  }`}
                >
                  <td className="py-2 px-2.5 font-mono font-bold text-white whitespace-nowrap">65% a 79%</td>
                  <td className="py-2 px-2 text-center">
                    <div className="flex items-center justify-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-full bg-amber-400 shadow-sm shadow-amber-400/50" />
                      <span className="text-[10px] text-slate-300 hidden sm:inline">Âmbar</span>
                    </div>
                  </td>
                  <td className="py-2 px-2">
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-400 border border-amber-500/30 whitespace-nowrap">
                      Atenção
                    </span>
                  </td>
                  <td className="py-2 px-2.5 text-slate-300 text-[11px]">
                    Ponto de observação operacional
                    {safePercentage >= 65 && safePercentage < 80 && (
                      <span className="ml-1 text-[9px] font-bold text-amber-400 bg-amber-500/20 px-1.5 py-0.5 rounded">
                        ★ Atual
                      </span>
                    )}
                  </td>
                </tr>

                <tr
                  className={`transition-colors ${
                    safePercentage < 65
                      ? 'bg-rose-500/15 border-l-2 border-rose-400 font-medium'
                      : 'hover:bg-white/[0.02]'
                  }`}
                >
                  <td className="py-2 px-2.5 font-mono font-bold text-white whitespace-nowrap">&lt; 65%</td>
                  <td className="py-2 px-2 text-center">
                    <div className="flex items-center justify-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-full bg-rose-400 shadow-sm shadow-rose-400/50" />
                      <span className="text-[10px] text-slate-300 hidden sm:inline">Vermelho</span>
                    </div>
                  </td>
                  <td className="py-2 px-2">
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-400 border border-rose-500/30 whitespace-nowrap">
                      Crítico
                    </span>
                  </td>
                  <td className="py-2 px-2.5 text-slate-300 text-[11px]">
                    Necessita intervenção imediata
                    {safePercentage < 65 && (
                      <span className="ml-1 text-[9px] font-bold text-rose-400 bg-rose-500/20 px-1.5 py-0.5 rounded">
                        ★ Atual
                      </span>
                    )}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <div className="mt-2.5 pt-2 border-t border-white/10 flex items-start gap-1.5 text-[10px] text-slate-400 leading-relaxed">
            <span className="text-amber-400 shrink-0">💡</span>
            <span>
              <strong className="text-slate-200">Cálculo Ponderado do SLA Geral:</strong> 60% do SLA da Fila de Espera (Meta ≤ {slaMinutes} min) + 40% do SLA do Tempo no Guichê (Meta ≤ 15 min).
            </span>
          </div>
        </div>
      )}
    </div>
  );
}

export function SortHeader({
  label,
  field,
  currentField,
  currentDir,
  onSort,
  align = 'left',
  className = '',
}: {
  label: string;
  field: SortField;
  currentField: SortField;
  currentDir: 'asc' | 'desc';
  onSort: (field: SortField) => void;
  align?: 'left' | 'right' | 'center';
  className?: string;
}) {
  const isActive = currentField === field;
  return (
    <th
      onClick={() => onSort(field)}
      className={`py-3.5 px-4 cursor-pointer select-none transition-colors group ${
        isActive
          ? 'text-indigo-600 dark:text-indigo-300 font-bold bg-indigo-50 dark:bg-indigo-500/10'
          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100/60 dark:hover:bg-white/[0.04]'
      } ${align === 'right' ? 'text-right' : align === 'center' ? 'text-center' : 'text-left'} ${className}`}
      title={`Clique para ordenar por ${label} (${isActive && currentDir === 'asc' ? 'Decrescente' : 'Crescente'})`}
    >
      <div className={`inline-flex items-center gap-1.5 ${align === 'right' ? 'justify-end w-full' : ''}`}>
        <span>{label}</span>
        {isActive ? (
          currentDir === 'asc' ? (
            <ArrowUp className="w-3.5 h-3.5 text-indigo-500 dark:text-indigo-400 shrink-0" />
          ) : (
            <ArrowDown className="w-3.5 h-3.5 text-indigo-500 dark:text-indigo-400 shrink-0" />
          )
        ) : (
          <ArrowUpDown className="w-3 h-3 text-slate-400 opacity-40 group-hover:opacity-100 transition-opacity shrink-0" />
        )}
      </div>
    </th>
  );
}

export function getSituacaoBadge(situacao: string) {
  if (!situacao || situacao === '—') {
    return <span className="text-slate-400 dark:text-slate-600 font-mono">—</span>;
  }
  const s = situacao.toLowerCase();
  if (s.includes('atendimento')) {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-cyan-50 dark:bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 border border-cyan-200 dark:border-cyan-500/30 shadow-xs">
        <span className="relative flex h-2 w-2">
          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-cyan-400 opacity-75"></span>
          <span className="relative inline-flex rounded-full h-2 w-2 bg-cyan-500"></span>
        </span>
        {situacao}
      </span>
    );
  }
  if (s.includes('chamado')) {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-500/30 shadow-xs">
        <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0"></span>
        {situacao}
      </span>
    );
  }
  if (s.includes('finalizado') || s.includes('conclu') || s.includes('realizado')) {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-500/30 shadow-xs">
        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0"></span>
        {situacao}
      </span>
    );
  }
  if (s.includes('desist') || s.includes('cancel')) {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-400 border border-rose-200 dark:border-rose-500/30 shadow-xs">
        <span className="w-1.5 h-1.5 rounded-full bg-rose-500 shrink-0"></span>
        {situacao}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-slate-100 dark:bg-white/5 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-white/10">
      {situacao}
    </span>
  );
}

export function getServicoBadge(servico: string) {
  if (!servico || servico === '—') return <span className="text-slate-400 dark:text-slate-600 font-mono">—</span>;
  const cleaned = cleanServiceName(servico);
  const s = cleaned.toUpperCase();
  let badgeStyle = 'bg-slate-100 dark:bg-white/5 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-white/10';
  if (s.includes('PRIORIDADE')) {
    badgeStyle = 'bg-purple-50 dark:bg-purple-500/15 text-purple-700 dark:text-purple-300 border-purple-200 dark:border-purple-500/30';
  } else if (s === 'RETIRADA DE CERTIDÃO' || (s.includes('RETIRADA') && s.includes('CERTID'))) {
    badgeStyle = 'bg-cyan-50 dark:bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 border-cyan-200 dark:border-cyan-500/30';
  } else if (s.includes('CERTID')) {
    badgeStyle = 'bg-cyan-50 dark:bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 border-cyan-200 dark:border-cyan-500/30';
  } else if (s.includes('RETIRADA')) {
    badgeStyle = 'bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-500/30';
  } else if (s.includes('PROTOCOLO') || s.includes('AGENDADO') || s.includes('TÍTULO') || s.includes('TITULO')) {
    badgeStyle = 'bg-amber-50 dark:bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-500/25';
  }
  return (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-semibold border ${badgeStyle} whitespace-nowrap shadow-xs`}>
      {cleaned}
    </span>
  );
}

export function getFilaBadge(fila: string) {
  if (!fila || fila === '—') return <span className="text-slate-400 dark:text-slate-600 font-mono">—</span>;
  const cleaned = cleanServiceName(fila);
  return (
    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium bg-slate-100 dark:bg-white/5 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-white/10 whitespace-nowrap">
      {cleaned}
    </span>
  );
}

export function getAtendenteAvatar(name: string) {
  if (!name || name === '—') return null;
  const parts = name.trim().split(/\s+/);
  const initials = (parts[0]?.[0] || '') + (parts[1]?.[0] || parts[0]?.[1] || '');
  return initials.toUpperCase();
}
