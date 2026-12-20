'use client';

import React from 'react';
import { Clock, Sparkles, X } from 'lucide-react';
import { toast } from 'sonner';
import type { MatrizHeatmap } from '@/lib/bi-produtividade-benchmark';
import {
  DIAS_HEATMAP,
  DIAS_NOMES,
  HORAS_HEATMAP,
  formatarDataCurta,
  xDaHora,
  type CanalFiltro,
  type FiltroHorario,
} from '@/lib/bi/produtividade-helpers';

export interface CurvaVolumeProdutividade {
  max: number;
  certidoes: { linha: string; area: string };
  titulos: { linha: string; area: string };
}

export interface AndamentoExibidoItem {
  nome: string;
  volume: string;
  pct: string;
  barPct: string;
}

export interface ProdutividadeVisaoGeralSectionProps {
  filtroCanal: CanalFiltro;
  filtroHorario: FiltroHorario | null;
  volumeCanalExibido: number;
  picoBadge: string;
  matrizHeatmapAtiva: MatrizHeatmap;
  hasRealData: boolean;
  startDate: string;
  endDate: string;
  isTruncated: boolean;
  entradasForaDoMapa: number;
  andamentosExibidos: AndamentoExibidoItem[];
  totaisExibidos: { total: number; digital: number; presencial: number };
  curvaVolume: CurvaVolumeProdutividade | null;
  volumesExibidos: { certidoes: string; titulos: string };
  onClearFiltroHorario: () => void;
  onToggleColunaHora: (hora: number) => void;
  onToggleHorario: (diaKey: string, hora: number, count: number) => void;
}

function getCellColor(level: number, count = 0): string {
  switch (level) {
    case 4:
      return 'bg-amber-400 border-amber-300 text-slate-900 shadow-[0_0_14px_rgba(251,191,36,0.6)] font-bold';
    case 3:
      return 'bg-emerald-500/90 border-emerald-400/60 text-white font-medium';
    case 2:
      return 'bg-teal-600/70 border-teal-500/50 text-white';
    case 1:
      return 'bg-slate-800/90 border-slate-700/70 text-slate-300';
    default:
      return count > 0
        ? 'bg-slate-800/70 border-slate-700/60 text-slate-300'
        : 'bg-[#0E1528]/80 border-white/[0.04] text-slate-600 hover:border-white/20';
  }
}

export function ProdutividadeVisaoGeralSection({
  filtroCanal,
  filtroHorario,
  volumeCanalExibido,
  picoBadge,
  matrizHeatmapAtiva,
  hasRealData,
  startDate,
  endDate,
  isTruncated,
  entradasForaDoMapa,
  andamentosExibidos,
  totaisExibidos,
  curvaVolume,
  volumesExibidos,
  onClearFiltroHorario,
  onToggleColunaHora,
  onToggleHorario,
}: ProdutividadeVisaoGeralSectionProps) {
  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {/* CARD HEATMAP: ENTRADA DE CERTIDÕES e TÍTULOS */}
      <div className="rounded-[24px] border border-white/10 bg-[#0B1020]/90 backdrop-blur-xl p-6 shadow-xl space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-white tracking-tight flex items-center gap-2">
              <span>ENTRADA DE CERTIDÕES e TÍTULOS</span>
              <span className="text-[11px] font-normal text-cyan-300">
                (Filtrado por:{' '}
                {filtroCanal === 'todos'
                  ? 'Geral'
                  : filtroCanal === 'digital'
                    ? 'Digital ONR'
                    : 'Presencial'}
                {filtroHorario
                  ? ` · ${filtroHorario.dia ? `${DIAS_NOMES[filtroHorario.dia]} às ` : 'Faixa das '}${filtroHorario.hora}h`
                  : ''}
                )
              </span>
            </h2>
            <p className="text-xs text-slate-300">
              Distribuição por dia da semana e hora · Clique em qualquer card de horário para filtrar todos os cards do painel
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {filtroHorario && (
              <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-cyan-500/20 border border-cyan-400/60 text-cyan-300 text-xs font-bold shadow-[0_0_16px_rgba(6,182,212,0.35)] animate-in fade-in">
                <Clock className="w-3.5 h-3.5 text-cyan-400" />
                <span>
                  {filtroHorario.dia ? `${DIAS_NOMES[filtroHorario.dia]} às ` : 'Faixa das '}
                  {filtroHorario.hora}h
                  {` (${volumeCanalExibido.toLocaleString('pt-BR')} entradas)`}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    onClearFiltroHorario();
                    toast.info('Filtro de horário removido. Exibindo todos os horários.');
                  }}
                  className="p-0.5 rounded-full hover:bg-white/20 text-cyan-200 hover:text-white transition-colors cursor-pointer"
                  title="Limpar filtro de horário"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-300 text-xs font-bold">
              <Sparkles className="w-3.5 h-3.5 text-amber-400" />
              <span>{picoBadge}</span>
            </div>
          </div>
        </div>

        {/* Grid do Heatmap Operacional (8h às 17h) */}
        <div className="overflow-x-auto pt-2">
          <div className="min-w-[680px] space-y-1.5">
            <div className="flex items-center text-[10px] font-mono text-slate-300">
              <div className="w-12 text-right pr-3 font-bold">Dia</div>
              <div className="grid flex-1 grid-cols-10 gap-1.5">
                {HORAS_HEATMAP.map((h) => {
                  const isColSelected = filtroHorario?.hora === h && filtroHorario?.dia === null;
                  return (
                    <button
                      key={h}
                      type="button"
                      onClick={() => onToggleColunaHora(h)}
                      title={`Clique para filtrar todas as entradas das ${h}h (todos os dias)`}
                      className={`text-center font-bold py-1 px-0.5 rounded-md transition-all cursor-pointer ${
                        isColSelected
                          ? 'bg-cyan-500/30 text-cyan-200 border border-cyan-400/70 shadow-[0_0_12px_rgba(6,182,212,0.5)] scale-105'
                          : 'hover:bg-white/10 hover:text-white'
                      }`}
                    >
                      {h}h
                    </button>
                  );
                })}
              </div>
            </div>

            {DIAS_HEATMAP.map((dia) => (
              <div key={dia.key} className="flex items-center">
                <div className="w-12 text-right pr-3 text-xs font-semibold text-slate-300">
                  {dia.label}
                </div>
                <div className="grid flex-1 grid-cols-10 gap-1.5">
                  {HORAS_HEATMAP.map((hora) => {
                    const cell = matrizHeatmapAtiva[dia.key]?.[hora] || { level: 0, count: 0 };
                    const isSelected =
                      filtroHorario !== null &&
                      filtroHorario.hora === hora &&
                      (filtroHorario.dia === null || filtroHorario.dia === dia.key);
                    const isDimmed = filtroHorario !== null && !isSelected;

                    const colorClass = getCellColor(cell.level, cell.count);
                    const interactiveClass = isSelected
                      ? 'ring-2 ring-cyan-400 scale-105 shadow-[0_0_20px_rgba(6,182,212,0.9)] z-20 brightness-125'
                      : isDimmed
                        ? 'opacity-30 hover:opacity-85 hover:scale-105'
                        : 'hover:scale-105 hover:z-10';

                    return (
                      <button
                        type="button"
                        key={hora}
                        onClick={() => onToggleHorario(dia.key, hora, cell.count)}
                        title={`${dia.label}, ${hora}h: ${cell.count} entradas no canal ${filtroCanal}. Clique para filtrar todos os cards.`}
                        className={`h-9 rounded-md border flex items-center justify-center transition-all duration-200 cursor-pointer group relative ${colorClass} ${interactiveClass}`}
                      >
                        {cell.count > 0 && (
                          <span
                            className={`text-[10px] font-mono leading-none ${
                              cell.level === 4
                                ? 'font-black text-slate-900'
                                : cell.level === 3
                                  ? 'font-extrabold text-white'
                                  : cell.level === 2
                                    ? 'font-bold text-white/95'
                                    : 'font-semibold text-slate-300'
                            }`}
                          >
                            {cell.count}
                          </span>
                        )}
                        {isSelected && (
                          <span className="absolute -top-1 -right-1 w-2 h-2 rounded-full bg-cyan-400 animate-ping" />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Legenda do Heatmap */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2 border-t border-white/8 text-xs text-slate-300">
          <div className="text-[11px] text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-1">
            <span>* Mostrando horários operacionais do cartório (8h às 17h)</span>
            {hasRealData && (startDate || endDate) && (
              <span>
                · Período: {startDate ? formatarDataCurta(startDate) : 'início'} a{' '}
                {endDate ? formatarDataCurta(endDate) : 'hoje'}
              </span>
            )}
            {isTruncated && (
              <span className="text-amber-300/95 font-medium">
                · Exibindo os 50.000 registros mais recentes do intervalo — reduza o período para ver tudo
              </span>
            )}
            {entradasForaDoMapa > 0 && (
              <span className="text-amber-300/90">
                · {entradasForaDoMapa.toLocaleString('pt-BR')} entradas fora das 8h–17h não aparecem no mapa
              </span>
            )}
            {!hasRealData && <span className="text-amber-300/90">· Dados ilustrativos</span>}
            <span className="text-cyan-400">
              · Clique em qualquer card de horário para filtrar o painel
            </span>
          </div>
          <div className="flex items-center gap-2">
            <span>Menos</span>
            <span className="w-3.5 h-3.5 rounded bg-[#0E1528] border border-white/10" />
            <span className="w-3.5 h-3.5 rounded bg-slate-800" />
            <span className="w-3.5 h-3.5 rounded bg-teal-600" />
            <span className="w-3.5 h-3.5 rounded bg-emerald-500" />
            <span className="w-3.5 h-3.5 rounded bg-amber-400 shadow-sm" />
            <span>Mais (Pico)</span>
          </div>
        </div>
      </div>

      {/* CARD: Tipos de andamentos */}
      <div className="rounded-[24px] border border-white/10 bg-[#0B1020]/90 backdrop-blur-xl p-6 shadow-xl space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-white tracking-tight">Tipos de andamentos</h2>
            <p className="text-xs text-slate-300">
              Comparação direta do volume recebido no canal{' '}
              <strong className="text-cyan-300 uppercase">{filtroCanal}</strong>
              {filtroHorario && (
                <span className="text-cyan-400 font-semibold">
                  {' '}· Faixa das {filtroHorario.hora}h{filtroHorario.dia ? ` (${filtroHorario.dia})` : ''}
                </span>
              )}
            </p>
          </div>
          <span className="text-xs font-mono text-slate-400">
            Total no canal:{' '}
            <strong className="text-white">
              {totaisExibidos[filtroCanal === 'todos' ? 'total' : filtroCanal].toLocaleString('pt-BR')}
            </strong>
          </span>
        </div>

        <div className="space-y-4 pt-2">
          {andamentosExibidos.length === 0 && (
            <p className="text-xs text-slate-400 py-4 text-center">
              Nenhum andamento registrado para o período e os filtros selecionados.
            </p>
          )}
          {andamentosExibidos.map((item) => (
            <div key={item.nome} className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-white">{item.nome}</span>
                <span className="font-mono text-slate-300">
                  {item.volume} · <strong className="text-cyan-300">{item.pct}</strong>
                </span>
              </div>
              <div className="w-full bg-white/5 rounded-full h-2 overflow-hidden">
                <div
                  className="bg-gradient-to-r from-indigo-500 via-purple-500 to-cyan-400 h-2 rounded-full transition-all duration-500"
                  style={{ width: item.barPct }}
                />
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* CARD: Volume ao longo do dia */}
      <div className="rounded-[24px] border border-white/10 bg-[#0B1020]/90 backdrop-blur-xl p-6 shadow-xl space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-white tracking-tight">
              Volume ao longo do dia
            </h2>
            <p className="text-xs text-slate-300">
              Entradas por hora · {curvaVolume ? 'dados reais do período' : 'curva ilustrativa'} para{' '}
              {filtroCanal === 'todos' ? 'todos os canais' : `canal ${filtroCanal}`}
              {curvaVolume && filtroHorario?.dia
                ? ` · ${DIAS_NOMES[filtroHorario.dia] || filtroHorario.dia}`
                : ''}
              {filtroHorario && (
                <span className="text-cyan-400 font-bold ml-1">
                  (Foco na faixa das {filtroHorario.hora}h)
                </span>
              )}
            </p>
          </div>

          <div className="flex items-center gap-4 text-xs font-mono">
            <div className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-cyan-400" />
              <span className="text-slate-300">
                Certidões: <strong className="text-white">{volumesExibidos.certidoes}</strong>
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-400" />
              <span className="text-slate-300">
                Títulos: <strong className="text-white">{volumesExibidos.titulos}</strong>
              </span>
            </div>
          </div>
        </div>

        {/* Visualização da Curva SVG Estilizada */}
        <div className="h-44 w-full pt-4 relative">
          <svg viewBox="0 0 500 120" className="w-full h-full overflow-visible">
            <defs>
              <linearGradient id="gradCertidoesOficial" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#38BDF8" stopOpacity="0.25" />
                <stop offset="100%" stopColor="#38BDF8" stopOpacity="0" />
              </linearGradient>
              <linearGradient id="gradTitulosOficial" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#34D399" stopOpacity="0.25" />
                <stop offset="100%" stopColor="#34D399" stopOpacity="0" />
              </linearGradient>
            </defs>

            <line x1="30" y1="10" x2="490" y2="10" stroke="rgba(255,255,255,0.05)" strokeDasharray="3 3" />
            <line x1="30" y1="55" x2="490" y2="55" stroke="rgba(255,255,255,0.05)" strokeDasharray="3 3" />
            <line x1="30" y1="100" x2="490" y2="100" stroke="rgba(255,255,255,0.08)" />

            <text x="5" y="14" fill="#94A3B8" fontSize="9" fontFamily="monospace">
              {curvaVolume ? curvaVolume.max : filtroCanal === 'presencial' ? '80' : '200'}
            </text>
            <text x="5" y="59" fill="#94A3B8" fontSize="9" fontFamily="monospace">
              {curvaVolume ? Math.round(curvaVolume.max / 2) : filtroCanal === 'presencial' ? '40' : '100'}
            </text>
            <text x="15" y="104" fill="#94A3B8" fontSize="9" fontFamily="monospace">
              0
            </text>

            {curvaVolume ? (
              <>
                {filtroHorario && HORAS_HEATMAP.includes(filtroHorario.hora) && (
                  <line
                    x1={xDaHora(HORAS_HEATMAP.indexOf(filtroHorario.hora), HORAS_HEATMAP.length)}
                    x2={xDaHora(HORAS_HEATMAP.indexOf(filtroHorario.hora), HORAS_HEATMAP.length)}
                    y1="6"
                    y2="100"
                    stroke="rgba(34,211,238,0.55)"
                    strokeDasharray="3 3"
                  />
                )}
                <path d={curvaVolume.certidoes.linha} fill="none" stroke="#38BDF8" strokeWidth="2.5" />
                <path d={curvaVolume.certidoes.area} fill="url(#gradCertidoesOficial)" />
                <path d={curvaVolume.titulos.linha} fill="none" stroke="#34D399" strokeWidth="2.5" />
                <path d={curvaVolume.titulos.area} fill="url(#gradTitulosOficial)" />
                {HORAS_HEATMAP.map((h, i) => (
                  <text
                    key={h}
                    x={xDaHora(i, HORAS_HEATMAP.length)}
                    y="116"
                    textAnchor="middle"
                    fontSize="9"
                    fontFamily="monospace"
                    fill={filtroHorario?.hora === h ? '#67E8F9' : '#94A3B8'}
                    fontWeight={filtroHorario?.hora === h ? 800 : 400}
                  >
                    {String(h).padStart(2, '0')}h
                  </text>
                ))}
              </>
            ) : filtroCanal === 'presencial' ? (
              <>
                <path
                  d="M 30 100 Q 100 95, 180 25 T 280 65 T 380 40 T 490 100"
                  fill="none"
                  stroke="#38BDF8"
                  strokeWidth="2.5"
                />
                <path
                  d="M 30 100 Q 100 95, 180 25 T 280 65 T 380 40 T 490 100 L 490 100 L 30 100 Z"
                  fill="url(#gradCertidoesOficial)"
                />
                <path
                  d="M 30 100 Q 120 90, 180 50 T 290 55 T 390 75 T 490 100"
                  fill="none"
                  stroke="#34D399"
                  strokeWidth="2.5"
                />
                <path
                  d="M 30 100 Q 120 90, 180 50 T 290 55 T 390 75 T 490 100 L 490 100 L 30 100 Z"
                  fill="url(#gradTitulosOficial)"
                />
              </>
            ) : (
              <>
                <path
                  d="M 30 100 Q 120 95, 170 30 T 260 85 T 350 50 T 490 98"
                  fill="none"
                  stroke="#38BDF8"
                  strokeWidth="2.5"
                />
                <path
                  d="M 30 100 Q 120 95, 170 30 T 260 85 T 350 50 T 490 98 L 490 100 L 30 100 Z"
                  fill="url(#gradCertidoesOficial)"
                />
                <path
                  d="M 30 100 Q 140 98, 200 70 T 300 80 T 400 95 T 490 100"
                  fill="none"
                  stroke="#34D399"
                  strokeWidth="2.5"
                />
                <path
                  d="M 30 100 Q 140 98, 200 70 T 300 80 T 400 95 T 490 100 L 490 100 L 30 100 Z"
                  fill="url(#gradTitulosOficial)"
                />
              </>
            )}
          </svg>

          {!curvaVolume && (
            <div className="flex justify-between text-[10px] font-mono text-slate-300 px-6 pt-2">
              {[8, 10, 12, 14, 16, 17].map((h) => {
                const isFocado = filtroHorario?.hora === h;
                return (
                  <span
                    key={h}
                    className={`transition-colors ${
                      isFocado
                        ? 'text-cyan-300 font-extrabold px-1.5 py-0.5 rounded bg-cyan-500/20 border border-cyan-400/50'
                        : ''
                    }`}
                  >
                    {String(h).padStart(2, '0')}h
                  </span>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
