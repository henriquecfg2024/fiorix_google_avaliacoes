'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Download,
  Printer,
  Search,
  X,
} from 'lucide-react';
import { ProtocoloLink } from '@/components/ui/EntityLinks';
import {
  DIAS_NOMES,
  OPCOES_ITENS_PAGINA,
  type CanalFiltro,
  type ColunaOrdenacao,
  type FiltroHorario,
  type RegistroNormalizado,
} from '@/lib/bi/produtividade-helpers';

export interface ProdutividadeServicosSectionProps {
  filtroCanal: CanalFiltro;
  filtroHorario: FiltroHorario | null;
  protocolosNoCanal: number;
  servicosFiltradosCount: number;
  servicosPaginados: RegistroNormalizado[];
  totalServicosTabela: number;
  paginaSeguraTabela: number;
  totalPaginasTabela: number;
  indiceInicioTabela: number;
  indiceFimTabela: number;
  itensPorPagina: number;
  buscaTabela: string;
  filtroTipo: string;
  filtroColaborador: string;
  colaboradoresDisponiveis: Array<[string, 'Digital ONR' | 'Presencial']>;
  sortBy: ColunaOrdenacao;
  sortOrder: 'asc' | 'desc';
  onChangeBuscaTabela: (value: string) => void;
  onChangeFiltroTipo: (value: string) => void;
  onChangeFiltroColaborador: (value: string) => void;
  onChangeSort: (col: ColunaOrdenacao, ord: 'asc' | 'desc') => void;
  onOrdenarColuna: (col: ColunaOrdenacao) => void;
  onChangeItensPorPagina: (size: number) => void;
  onChangePagina: (page: number) => void;
  onLimparFiltros: () => void;
  onExportCsv: () => void;
  onImprimirListagem: (escopo: 'pagina' | 'todos') => void;
}

export function ProdutividadeServicosSection({
  filtroCanal,
  filtroHorario,
  protocolosNoCanal,
  servicosFiltradosCount,
  servicosPaginados,
  totalServicosTabela,
  paginaSeguraTabela,
  totalPaginasTabela,
  indiceInicioTabela,
  indiceFimTabela,
  itensPorPagina,
  buscaTabela,
  filtroTipo,
  filtroColaborador,
  colaboradoresDisponiveis,
  sortBy,
  sortOrder,
  onChangeBuscaTabela,
  onChangeFiltroTipo,
  onChangeFiltroColaborador,
  onChangeSort,
  onOrdenarColuna,
  onChangeItensPorPagina,
  onChangePagina,
  onLimparFiltros,
  onExportCsv,
  onImprimirListagem,
}: ProdutividadeServicosSectionProps) {
  const [menuImprimirAberto, setMenuImprimirAberto] = useState(false);
  const printMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menuImprimirAberto) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (printMenuRef.current && !printMenuRef.current.contains(event.target as Node)) {
        setMenuImprimirAberto(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [menuImprimirAberto]);

  const temFiltroAtivo = Boolean(
    buscaTabela || filtroTipo !== 'TODOS' || filtroColaborador !== 'TODOS' || filtroHorario
  );

  return (
    <div className="rounded-2xl sm:rounded-3xl border border-slate-200/80 dark:border-white/10 bg-white dark:bg-[#0B1020]/95 backdrop-blur-xl p-5 sm:p-6 shadow-sm dark:shadow-2xl space-y-4 animate-in fade-in duration-300">
      {/* Cabeçalho do Card (Idêntico à Espera) */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-white/5">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-indigo-50 dark:bg-indigo-500/15 border border-indigo-200 dark:border-indigo-500/30 flex items-center justify-center text-indigo-600 dark:text-indigo-400 shadow-xs">
            <Activity className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                {filtroCanal === 'digital'
                  ? 'Serviços digitais · ONR'
                  : filtroCanal === 'presencial'
                    ? 'Serviços presenciais'
                    : 'Todos os serviços'}
              </h3>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold bg-indigo-50 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-500/25">
                {servicosFiltradosCount.toLocaleString('pt-BR')} registros
              </span>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              Monitoramento de protocolos únicos ({protocolosNoCanal.toLocaleString('pt-BR')}) e movimentações de recepção
              {filtroHorario
                ? ` · Filtrado às ${filtroHorario.hora}h${filtroHorario.dia ? ` (${DIAS_NOMES[filtroHorario.dia] || filtroHorario.dia})` : ''}`
                : ''}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <div className="relative" ref={printMenuRef}>
            <div className="inline-flex items-center rounded-xl border border-slate-200 dark:border-white/10 hover:border-indigo-300 dark:hover:border-indigo-500/40 bg-slate-50 dark:bg-white/5 transition-all shadow-2xs">
              <button
                type="button"
                onClick={() => {
                  setMenuImprimirAberto(false);
                  onImprimirListagem('todos');
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-l-xl hover:bg-indigo-50/50 dark:hover:bg-indigo-500/10 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:text-indigo-600 dark:hover:text-indigo-300 transition-colors cursor-pointer"
                title={`Imprimir toda a listagem filtrada (${totalServicosTabela.toLocaleString('pt-BR')} registros)`}
              >
                <Printer className="w-3.5 h-3.5 text-indigo-500 dark:text-indigo-400" />
                <span>Imprimir Listagem</span>
              </button>
              <button
                type="button"
                onClick={() => setMenuImprimirAberto((prev) => !prev)}
                className="px-2 py-1.5 rounded-r-xl border-l border-slate-200 dark:border-white/10 hover:bg-indigo-50/50 dark:hover:bg-indigo-500/10 text-slate-500 dark:text-slate-300 hover:text-indigo-600 dark:hover:text-indigo-300 transition-colors cursor-pointer"
                title="Opções de impressão"
              >
                <ChevronDown className="w-3.5 h-3.5" />
              </button>
            </div>

            {menuImprimirAberto && (
              <div className="absolute right-0 mt-1.5 w-64 rounded-xl bg-[#10172A] border border-white/15 shadow-2xl p-1.5 z-50 animate-in fade-in zoom-in-95 duration-100">
                <div className="px-3 py-1.5 text-[11px] font-semibold text-slate-400 uppercase tracking-wider border-b border-white/10 mb-1">
                  Opções de Impressão
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setMenuImprimirAberto(false);
                    onImprimirListagem('todos');
                  }}
                  className="flex items-start gap-2.5 w-full px-3 py-2 text-left rounded-lg text-xs text-slate-200 hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
                >
                  <Printer className="w-4 h-4 text-indigo-400 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-semibold text-white">Toda a listagem filtrada</div>
                    <div className="text-[11px] text-slate-400">
                      {totalServicosTabela.toLocaleString('pt-BR')} registros filtrados
                    </div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMenuImprimirAberto(false);
                    onImprimirListagem('pagina');
                  }}
                  className="flex items-start gap-2.5 w-full px-3 py-2 text-left rounded-lg text-xs text-slate-200 hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
                >
                  <Printer className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-semibold text-white">Somente página atual</div>
                    <div className="text-[11px] text-slate-400">
                      {servicosPaginados.length.toLocaleString('pt-BR')} registros na página {paginaSeguraTabela}
                    </div>
                  </div>
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onExportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-white/10 hover:border-indigo-300 dark:hover:border-indigo-500/40 bg-slate-50 dark:bg-white/5 hover:bg-indigo-50/50 dark:hover:bg-indigo-500/10 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:text-indigo-600 dark:hover:text-indigo-300 transition-all cursor-pointer shadow-2xs"
          >
            <Download className="w-3.5 h-3.5 text-indigo-500 dark:text-indigo-400" />
            <span>Exportar CSV</span>
          </button>
        </div>
      </div>

      {/* Barra de Filtros, Busca e Ordenação em Linha Única */}
      <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3 pt-1">
        <div className="relative flex-1">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
          <input
            type="text"
            placeholder="Buscar por protocolo, colaborador ou tipo de serviço..."
            value={buscaTabela}
            onChange={(e) => {
              onChangeBuscaTabela(e.target.value);
              onChangePagina(1);
            }}
            className="w-full pl-10 pr-9 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50/60 dark:bg-[#080d1a] text-xs text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500/60 transition-all shadow-2xs"
          />
          {buscaTabela && (
            <button
              type="button"
              onClick={() => {
                onChangeBuscaTabela('');
                onChangePagina(1);
              }}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-white cursor-pointer"
              title="Limpar busca"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
          <select
            value={filtroTipo}
            onChange={(e) => {
              onChangeFiltroTipo(e.target.value);
              onChangePagina(1);
            }}
            className="px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50/60 dark:bg-[#080d1a] text-xs text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 cursor-pointer shadow-2xs font-medium"
            title="Filtrar por natureza documental"
          >
            <option value="TODOS" className="bg-white dark:bg-[#0B1020] text-slate-900 dark:text-white">
              Todos os Tipos
            </option>
            <option value="CERTIDÃO" className="bg-white dark:bg-[#0B1020] text-slate-900 dark:text-white">
              Certidões
            </option>
            <option value="TÍTULO" className="bg-white dark:bg-[#0B1020] text-slate-900 dark:text-white">
              Títulos
            </option>
          </select>

          <select
            value={filtroColaborador}
            onChange={(e) => {
              onChangeFiltroColaborador(e.target.value);
              onChangePagina(1);
            }}
            className="px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50/60 dark:bg-[#080d1a] text-xs text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 cursor-pointer shadow-2xs font-medium max-w-[180px] truncate"
            title="Filtrar por Colaborador"
          >
            <option value="TODOS" className="bg-white dark:bg-[#0B1020] text-slate-900 dark:text-white">
              Todos Atendentes
            </option>
            {colaboradoresDisponiveis.map(([nome]) => (
              <option
                key={nome}
                value={nome}
                className="bg-white dark:bg-[#0B1020] text-slate-900 dark:text-white"
              >
                {nome}
              </option>
            ))}
          </select>

          <div className="relative inline-flex items-center rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50/60 dark:bg-[#080d1a] px-3 py-2 text-xs text-slate-700 dark:text-slate-200 shadow-2xs">
            <ArrowUpDown className="w-3.5 h-3.5 text-indigo-500 dark:text-indigo-400 mr-2 shrink-0" />
            <select
              value={`${sortBy}-${sortOrder}`}
              onChange={(e) => {
                const [col, ord] = e.target.value.split('-') as [ColunaOrdenacao, 'asc' | 'desc'];
                onChangeSort(col, ord);
                onChangePagina(1);
              }}
              className="bg-transparent text-slate-800 dark:text-white font-medium text-xs focus:outline-none cursor-pointer pr-1"
              title="Menu de ordenação"
            >
              <option value="dataHora-desc" className="bg-white dark:bg-[#0B1020] text-slate-900 dark:text-white">
                Mais recentes (Data/Hora)
              </option>
              <option value="dataHora-asc" className="bg-white dark:bg-[#0B1020] text-slate-900 dark:text-white">
                Mais antigos (Data/Hora)
              </option>
              <option value="numero-asc" className="bg-white dark:bg-[#0B1020] text-slate-900 dark:text-white">
                Protocolo (Crescente)
              </option>
              <option value="numero-desc" className="bg-white dark:bg-[#0B1020] text-slate-900 dark:text-white">
                Protocolo (Decrescente)
              </option>
              <option value="colaborador-asc" className="bg-white dark:bg-[#0B1020] text-slate-900 dark:text-white">
                Colaborador (A → Z)
              </option>
              <option value="colaborador-desc" className="bg-white dark:bg-[#0B1020] text-slate-900 dark:text-white">
                Colaborador (Z → A)
              </option>
              <option value="tipoDetalhado-asc" className="bg-white dark:bg-[#0B1020] text-slate-900 dark:text-white">
                Tipo / Serviço (A → Z)
              </option>
              <option value="canal-asc" className="bg-white dark:bg-[#0B1020] text-slate-900 dark:text-white">
                Canal (A → Z)
              </option>
            </select>
          </div>

          {temFiltroAtivo && (
            <button
              type="button"
              onClick={onLimparFiltros}
              className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer whitespace-nowrap px-1"
            >
              Limpar
            </button>
          )}
        </div>
      </div>

      {/* Tabela Formatada Padrão Fiorix */}
      <div className="overflow-x-auto rounded-xl sm:rounded-2xl border border-slate-200/80 dark:border-white/10 bg-slate-50/40 dark:bg-[#070b16]/70 shadow-inner">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-100/80 dark:bg-[#080811] text-[11px] font-mono uppercase text-slate-600 dark:text-slate-400 border-b border-slate-200 dark:border-white/8 select-none">
            <tr>
              {(
                [
                  { key: 'numero', label: 'Serviço' },
                  { key: 'tipoDetalhado', label: 'Tipo / Detalhe' },
                  { key: 'dataHora', label: 'Data / Hora' },
                  { key: 'canal', label: 'Canal' },
                  { key: 'colaborador', label: 'Colaborador' },
                ] as const
              ).map((col) => {
                const ativo = sortBy === col.key;
                return (
                  <th
                    key={col.key}
                    aria-sort={ativo ? (sortOrder === 'asc' ? 'ascending' : 'descending') : 'none'}
                    onClick={() => onOrdenarColuna(col.key)}
                    title={`Clique para ordenar por ${col.label}`}
                    className={`py-3.5 px-4 cursor-pointer select-none transition-colors group ${
                      ativo
                        ? 'text-indigo-600 dark:text-indigo-300 font-bold bg-indigo-50 dark:bg-indigo-500/10'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100/60 dark:hover:bg-white/[0.04]'
                    }`}
                  >
                    <div className="inline-flex items-center gap-1.5">
                      <span>{col.label}</span>
                      {ativo ? (
                        sortOrder === 'asc' ? (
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
              })}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200/70 dark:divide-white/6">
            {servicosPaginados.length > 0 ? (
              servicosPaginados.map((item) => {
                const partesNome = (item.colaborador || '—').trim().split(/\s+/);
                const iniciais =
                  partesNome.length >= 2
                    ? (partesNome[0][0] + partesNome[1][0]).toUpperCase()
                    : (item.colaborador || 'SR').slice(0, 2).toUpperCase();
                const isTitulo = item.tipo === 'TÍTULO';

                return (
                  <tr
                    key={item.id}
                    className="hover:bg-slate-100/60 dark:hover:bg-white/[0.03] transition-colors text-slate-300"
                  >
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span className="inline-flex items-center px-2.5 py-1 rounded-lg text-xs font-mono font-bold bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-500/30">
                        <ProtocoloLink
                          protocolo={String(item.numero).replace(/^#/, '')}
                          variante="dark"
                          className="text-indigo-700 dark:text-indigo-300"
                        />
                      </span>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center px-2.5 py-1 rounded-lg text-[10px] font-bold uppercase tracking-wide border ${
                          isTitulo
                            ? 'bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-500/30'
                            : 'bg-cyan-50 dark:bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 border-cyan-200 dark:border-cyan-500/30'
                        }`}
                      >
                        {item.tipoDetalhado}
                      </span>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap font-mono text-xs text-slate-600 dark:text-slate-300">
                      {item.dataHora}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-mono font-bold border ${
                          item.canal === 'Digital ONR'
                            ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/25'
                            : 'bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-500/25'
                        }`}
                      >
                        {item.canal}
                      </span>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <div className="flex items-center gap-2">
                        <div className="w-6 h-6 rounded-md bg-indigo-100 dark:bg-indigo-500/20 border border-indigo-200 dark:border-indigo-500/30 flex items-center justify-center text-[10px] font-bold text-indigo-700 dark:text-indigo-300 shrink-0">
                          {iniciais}
                        </div>
                        <span className="text-xs font-medium text-slate-800 dark:text-slate-200 uppercase truncate max-w-[180px]">
                          {item.colaborador}
                        </span>
                      </div>
                    </td>
                  </tr>
                );
              })
            ) : (
              <tr>
                <td colSpan={5} className="text-center py-10 text-slate-400">
                  Nenhum serviço encontrado para os filtros selecionados.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Rodapé com Paginação Padrão Fiorix */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-4 pt-3 border-t border-slate-100 dark:border-white/5 text-xs text-slate-600 dark:text-slate-400">
        <div className="text-center sm:text-left">
          Exibindo{' '}
          <strong className="text-slate-900 dark:text-white">
            {indiceInicioTabela.toLocaleString('pt-BR')}
          </strong>{' '}
          a{' '}
          <strong className="text-slate-900 dark:text-white">
            {indiceFimTabela.toLocaleString('pt-BR')}
          </strong>{' '}
          de{' '}
          <strong className="text-slate-900 dark:text-white">
            {totalServicosTabela.toLocaleString('pt-BR')}
          </strong>{' '}
          registros
          {temFiltroAtivo && (
            <span className="ml-1 text-[11px] text-indigo-600 dark:text-indigo-400 font-medium">
              (filtrado)
            </span>
          )}
        </div>

        <div className="flex items-center gap-4 flex-wrap justify-center sm:justify-end">
          <div className="flex items-center gap-1.5">
            <span>Exibir:</span>
            <div className="flex items-center gap-1 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0B1020] p-0.5">
              {OPCOES_ITENS_PAGINA.map((size) => (
                <button
                  key={size}
                  type="button"
                  onClick={() => {
                    onChangeItensPorPagina(size);
                    onChangePagina(1);
                  }}
                  className={`px-2.5 py-0.5 rounded-md text-[11px] font-medium transition-all cursor-pointer ${
                    itensPorPagina === size
                      ? 'bg-gradient-to-r from-indigo-500 to-amber-500 text-white font-semibold shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {size}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={paginaSeguraTabela <= 1}
              onClick={() => onChangePagina(1)}
              className="h-8 w-8 rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0B1020] text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.08] disabled:opacity-40 disabled:pointer-events-none transition-all flex items-center justify-center cursor-pointer shadow-2xs"
              title="Primeira Página"
            >
              <ChevronsLeft className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              disabled={paginaSeguraTabela <= 1}
              onClick={() => onChangePagina(Math.max(1, paginaSeguraTabela - 1))}
              className="h-8 w-8 rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0B1020] text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.08] disabled:opacity-40 disabled:pointer-events-none transition-all flex items-center justify-center cursor-pointer shadow-2xs"
              title="Página Anterior"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>

            <span className="px-2.5 py-1 text-xs font-semibold text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-white/5 rounded-lg border border-slate-200/60 dark:border-white/10">
              {paginaSeguraTabela.toLocaleString('pt-BR')} / {totalPaginasTabela.toLocaleString('pt-BR')}
            </span>

            <button
              type="button"
              disabled={paginaSeguraTabela >= totalPaginasTabela}
              onClick={() => onChangePagina(Math.min(totalPaginasTabela, paginaSeguraTabela + 1))}
              className="h-8 w-8 rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0B1020] text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.08] disabled:opacity-40 disabled:pointer-events-none transition-all flex items-center justify-center cursor-pointer shadow-2xs"
              title="Próxima Página"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              disabled={paginaSeguraTabela >= totalPaginasTabela}
              onClick={() => onChangePagina(totalPaginasTabela)}
              className="h-8 w-8 rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0B1020] text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.08] disabled:opacity-40 disabled:pointer-events-none transition-all flex items-center justify-center cursor-pointer shadow-2xs"
              title="Última Página"
            >
              <ChevronsRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
