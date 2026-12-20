'use client';

import React from 'react';
import { ChevronDown, RotateCcw, SlidersHorizontal } from 'lucide-react';
import type { AbaNavegacao, CanalFiltro } from '@/lib/bi/produtividade-helpers';

interface DestaqueCard {
  label: string;
  badge: string;
  titulo: string;
  detalhe: string;
}

export interface ProdutividadeFiltrosDestaquesProps {
  activeTab: AbaNavegacao;
  startDate: string;
  endDate: string;
  filtroCanal: CanalFiltro;
  filtroTipo: string;
  filtroColaborador: string;
  isMaisFiltrosOpen: boolean;
  resumosSelectCanal: Record<CanalFiltro, string>;
  colaboradoresDisponiveis: Array<[string, 'Digital ONR' | 'Presencial']>;
  destaquesPorAba: {
    card1: DestaqueCard;
    card2: DestaqueCard;
    card3: DestaqueCard;
  };
  onChangeStartDate: (value: string) => void;
  onChangeEndDate: (value: string) => void;
  onSelecionarCanal: (canal: CanalFiltro) => void;
  onToggleMaisFiltros: () => void;
  onChangeFiltroTipo: (value: string) => void;
  onChangeFiltroColaborador: (value: string) => void;
  onLimparFiltros: () => void;
}

export function ProdutividadeFiltrosDestaques({
  activeTab,
  startDate,
  endDate,
  filtroCanal,
  filtroTipo,
  filtroColaborador,
  isMaisFiltrosOpen,
  resumosSelectCanal,
  colaboradoresDisponiveis,
  destaquesPorAba,
  onChangeStartDate,
  onChangeEndDate,
  onSelecionarCanal,
  onToggleMaisFiltros,
  onChangeFiltroTipo,
  onChangeFiltroColaborador,
  onLimparFiltros,
}: ProdutividadeFiltrosDestaquesProps) {
  return (
    <>
      {/* ───────────────────────────────────────────────────────────── */}
      {/* BARRA DE FILTROS (SINCRONIZADA INTELIGENTEMENTE COM OS CARDS) */}
      {/* ───────────────────────────────────────────────────────────── */}
      <div className="rounded-[22px] border border-white/10 bg-[#0B1020]/90 backdrop-blur-xl p-4 sm:p-5 shadow-xl space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-end">
          {/* Data Inicial */}
          <div className="flex flex-col gap-1.5">
            <label className="text-[10px] font-bold uppercase tracking-wider text-slate-300">
              Data inicial
            </label>
            <div className="relative">
              <input
                type="date"
                value={startDate}
                onChange={(e) => onChangeStartDate(e.target.value)}
                className="w-full rounded-xl bg-[#080D1A] border border-white/15 px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-400/80 transition-colors"
              />
            </div>
          </div>

          {/* Data Final */}
          <div className="flex flex-col gap-1.5">
            <label className="text-[10px] font-bold uppercase tracking-wider text-slate-300">
              Data final
            </label>
            <div className="relative">
              <input
                type="date"
                value={endDate}
                onChange={(e) => onChangeEndDate(e.target.value)}
                className="w-full rounded-xl bg-[#080D1A] border border-white/15 px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-400/80 transition-colors"
              />
            </div>
          </div>

          {/* Seletor de Canal */}
          <div className="flex flex-col gap-1.5">
            <label className="text-[10px] font-bold uppercase tracking-wider text-slate-300">
              Canal (Filtro inteligente)
            </label>
            <div className="relative">
              <select
                value={filtroCanal}
                onChange={(e) => onSelecionarCanal(e.target.value as CanalFiltro)}
                className="w-full rounded-xl bg-[#080D1A] border border-cyan-500/40 px-3 py-2 text-xs text-white font-medium focus:outline-none focus:border-cyan-400 appearance-none transition-colors cursor-pointer"
              >
                <option value="todos">{resumosSelectCanal.todos}</option>
                <option value="digital">{resumosSelectCanal.digital}</option>
                <option value="presencial">{resumosSelectCanal.presencial}</option>
              </select>
              <ChevronDown className="w-3.5 h-3.5 text-cyan-400 absolute right-3 top-3 pointer-events-none" />
            </div>
          </div>

          {/* Botão Mais Filtros */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onToggleMaisFiltros}
              className={`w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl border text-xs font-semibold transition-all cursor-pointer ${
                isMaisFiltrosOpen || filtroTipo !== 'TODOS' || filtroColaborador !== 'TODOS'
                  ? 'bg-indigo-600/30 border-indigo-400 text-white'
                  : 'bg-[#080D1A] border-white/15 text-slate-300 hover:text-white hover:bg-white/5'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-cyan-400" />
              <span>Mais filtros</span>
              {(filtroTipo !== 'TODOS' || filtroColaborador !== 'TODOS') && (
                <span className="w-2 h-2 rounded-full bg-cyan-400" />
              )}
            </button>
          </div>
        </div>

        {/* Gaveta expansível de Mais Filtros */}
        {isMaisFiltrosOpen && (
          <div className="pt-3 border-t border-white/8 grid grid-cols-1 sm:grid-cols-3 gap-4 items-end animate-in fade-in duration-200">
            <div className="flex flex-col gap-1.5">
              <label className="text-[10px] font-bold uppercase tracking-wider text-slate-300">
                Tipo de Registro
              </label>
              <select
                value={filtroTipo}
                onChange={(e) => onChangeFiltroTipo(e.target.value)}
                className="w-full rounded-xl bg-[#080D1A] border border-white/15 px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-400/80 cursor-pointer"
              >
                <option value="TODOS">Todos os tipos (Título e Certidão)</option>
                <option value="TÍTULO">TÍTULO</option>
                <option value="CERTIDÃO">CERTIDÃO</option>
              </select>
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="text-[10px] font-bold uppercase tracking-wider text-slate-300">
                Colaborador / Operador
              </label>
              <select
                value={filtroColaborador}
                onChange={(e) => onChangeFiltroColaborador(e.target.value)}
                className="w-full rounded-xl bg-[#080D1A] border border-white/15 px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-400/80 cursor-pointer"
              >
                <option value="TODOS">Todos os colaboradores</option>
                {filtroColaborador !== 'TODOS' &&
                  !colaboradoresDisponiveis.some(([nome]) => nome === filtroColaborador) && (
                    <option value={filtroColaborador}>{filtroColaborador}</option>
                  )}
                {colaboradoresDisponiveis.map(([nome, canal]) => (
                  <option key={nome} value={nome}>
                    {nome} ({canal === 'Digital ONR' ? 'Digital' : 'Balcão'})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <button
                type="button"
                onClick={onLimparFiltros}
                className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-white px-3 py-2 rounded-xl hover:bg-white/5 transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Limpar filtros secundários</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* ───────────────────────────────────────────────────────────── */}
      {/* SUB-FAIXA DE DESTAQUES INTELIGENTES (CONTEXTUAIS POR ABA)     */}
      {/* ───────────────────────────────────────────────────────────── */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* DESTAQUE 1 */}
        <div className="rounded-[20px] border border-white/10 bg-[#0B1020]/90 p-5 shadow-lg space-y-1.5 transition-all duration-300">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-300">
              {destaquesPorAba.card1.label}
            </span>
            <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-amber-500/10 border border-amber-500/20 text-amber-300 font-bold shrink-0">
              {destaquesPorAba.card1.badge}
            </span>
          </div>
          <div className="text-base font-bold text-white tracking-tight">
            {destaquesPorAba.card1.titulo}
          </div>
          <p className="text-xs text-slate-300">{destaquesPorAba.card1.detalhe}</p>
        </div>

        {/* DESTAQUE 2 */}
        <div className="rounded-[20px] border border-white/10 bg-[#0B1020]/90 p-5 shadow-lg space-y-1.5 transition-all duration-300">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-300">
              {destaquesPorAba.card2.label}
            </span>
            <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-indigo-500/10 border border-indigo-500/20 text-indigo-300 font-bold shrink-0">
              {destaquesPorAba.card2.badge}
            </span>
          </div>
          <div className="text-base font-bold text-white tracking-tight flex items-center gap-2">
            <span>{destaquesPorAba.card2.titulo}</span>
            {activeTab === 'visao_geral' && filtroCanal === 'presencial' && (
              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-300">
                Balcão
              </span>
            )}
          </div>
          <p className="text-xs text-slate-300">{destaquesPorAba.card2.detalhe}</p>
        </div>

        {/* DESTAQUE 3 */}
        <div className="rounded-[20px] border border-white/10 bg-[#0B1020]/90 p-5 shadow-lg space-y-1.5 transition-all duration-300">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-300">
              {destaquesPorAba.card3.label}
            </span>
            <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-cyan-500/10 border border-cyan-500/20 text-cyan-300 font-bold shrink-0">
              {destaquesPorAba.card3.badge}
            </span>
          </div>
          <div className="text-base font-bold text-white tracking-tight">
            {destaquesPorAba.card3.titulo}
          </div>
          <p className="text-xs text-slate-300">{destaquesPorAba.card3.detalhe}</p>
        </div>
      </div>
    </>
  );
}
