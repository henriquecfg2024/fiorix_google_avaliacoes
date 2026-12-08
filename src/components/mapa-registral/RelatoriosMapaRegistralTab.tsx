'use client';

import { useEffect, useState } from 'react';
import { Download, FileSpreadsheet, FileText, Loader2 } from 'lucide-react';
import type {
  MapaRegistralNatureza,
  MapaRegistralRelatorioDTO,
} from '@/lib/mapa-registral/types';
import { gerarPdfRelatorioCorreicaoMapaRegistral } from './mapa-registral-comprovante-pdf';
import {
  formatarDataBr,
  formatarProtocoloOuAusenciaCompetencia,
  labelCompetenciaStatus,
  type MapaSituacaoFiltro,
  MESES_MAPA,
  triggerDownloadBlob,
} from './mapa-registral-ui-helpers';

interface RelatoriosMapaRegistralTabProps {
  ano: number;
  mes: number | 'todos';
  refreshKey: number;
  onChangePeriodo: (ano: number, mes: number | 'todos') => void;
  onDrillDownPainel: (patch: {
    ano?: number;
    mes?: number;
    natureza?: 'TODOS' | MapaRegistralNatureza;
    situacao?: MapaSituacaoFiltro;
    mostrarDescartados?: boolean;
  }) => void;
  onOpenExportacoes: () => void;
}

export function RelatoriosMapaRegistralTab({
  ano,
  mes,
  refreshKey,
  onChangePeriodo,
  onDrillDownPainel,
  onOpenExportacoes,
}: RelatoriosMapaRegistralTabProps) {
  const [loading, setLoading] = useState(true);
  const [relatorio, setRelatorio] = useState<MapaRegistralRelatorioDTO | null>(null);
  const [somenteAtrasados, setSomenteAtrasados] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetch(`/api/mapa-registral/relatorios?ano=${ano}&mes=${mes}`)
      .then((r) => r.json())
      .then((data) => {
        if (active && !data.error) {
          setRelatorio(data as MapaRegistralRelatorioDTO);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [ano, mes, refreshKey]);

  function baixarPdfCorreicao() {
    if (!relatorio) return;
    const bytes = gerarPdfRelatorioCorreicaoMapaRegistral(relatorio);
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    triggerDownloadBlob(
      new Blob([copy.buffer], { type: 'application/pdf' }),
      `relatorio_mapa_registral_correicao_${ano}_${mes}.pdf`,
      'application/pdf',
    );
  }

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-white/10 bg-[#0D1322] p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div>
            <span className="block text-[10px] uppercase text-slate-400 font-bold mb-1">Ano</span>
            <select
              value={ano}
              onChange={(e) => onChangePeriodo(Number(e.target.value), mes)}
              className="rounded-xl border border-white/15 bg-[#080C17] px-3 py-1.5 text-xs text-white"
            >
              {[2026, 2025, 2024].map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </div>
          <div>
            <span className="block text-[10px] uppercase text-slate-400 font-bold mb-1">
              Competência
            </span>
            <select
              value={String(mes)}
              onChange={(e) =>
                onChangePeriodo(ano, e.target.value === 'todos' ? 'todos' : Number(e.target.value))
              }
              className="rounded-xl border border-white/15 bg-[#080C17] px-3 py-1.5 text-xs text-white"
            >
              <option value="todos">Ano inteiro ({ano})</option>
              {MESES_MAPA.map((m) => (
                <option key={m.value} value={m.value}>
                  {String(m.value).padStart(2, '0')} · {m.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <button
            type="button"
            disabled={!relatorio}
            onClick={baixarPdfCorreicao}
            className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-500/40 bg-cyan-600/20 px-3.5 py-2 text-xs font-semibold text-cyan-100 hover:bg-cyan-600/35 disabled:opacity-40"
          >
            <FileText className="h-3.5 w-3.5" />
            Exportar PDF (Correição CGJ-SP)
          </button>

          <a
            href={`/api/mapa-registral/relatorios/excel?ano=${ano}&mes=${mes}`}
            className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/50 bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-500"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            Exportar Excel (.xlsx)
          </a>
        </div>
      </div>

      {loading || !relatorio ? (
        <div className="flex items-center justify-center py-16 text-sm text-slate-400 gap-2">
          <Loader2 className="h-4 w-4 animate-spin" />
          Consolidando relatório anual de adimplência...
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-3">
            {[
              {
                label: 'Rurais',
                val: relatorio.totais.rurais,
                hint: 'Ver no painel',
                active: false,
                colorClass: 'text-emerald-300',
                onClick: () =>
                  onDrillDownPainel({
                    ano,
                    ...(mes !== 'todos' ? { mes } : {}),
                    natureza: 'RURAL',
                    situacao: 'TODAS',
                    mostrarDescartados: false,
                  }),
              },
              {
                label: 'Urbanos Fed.',
                val: relatorio.totais.urbanosFederais,
                hint: 'Ver no painel',
                active: false,
                colorClass: 'text-cyan-300',
                onClick: () =>
                  onDrillDownPainel({
                    ano,
                    ...(mes !== 'todos' ? { mes } : {}),
                    natureza: 'URBANO_FEDERAL',
                    situacao: 'TODAS',
                    mostrarDescartados: false,
                  }),
              },
              {
                label: 'Aptos ONR',
                val: relatorio.totais.aptos,
                hint: 'Ver no painel',
                active: false,
                colorClass: 'text-emerald-300',
                onClick: () =>
                  onDrillDownPainel({
                    ano,
                    ...(mes !== 'todos' ? { mes } : {}),
                    natureza: 'TODOS',
                    situacao: 'APTO',
                    mostrarDescartados: false,
                  }),
              },
              {
                label: 'Pendências',
                val: relatorio.totais.comPendencias,
                hint: 'Ver no painel',
                active: false,
                colorClass: 'text-amber-300',
                onClick: () =>
                  onDrillDownPainel({
                    ano,
                    ...(mes !== 'todos' ? { mes } : {}),
                    natureza: 'TODOS',
                    situacao: 'PENDENCIA',
                    mostrarDescartados: false,
                  }),
              },
              {
                label: 'Descartados',
                val: relatorio.totais.descartados,
                hint: 'Ver no painel',
                active: false,
                colorClass: 'text-slate-300',
                onClick: () =>
                  onDrillDownPainel({
                    ano,
                    ...(mes !== 'todos' ? { mes } : {}),
                    natureza: 'TODOS',
                    situacao: 'TODAS',
                    mostrarDescartados: true,
                  }),
              },
              {
                label: 'Lotes Enviados',
                val: relatorio.totais.lotesEnviados,
                hint: 'Ver exportações',
                active: false,
                colorClass: 'text-cyan-300',
                onClick: () => onOpenExportacoes(),
              },
              {
                label: 'Meses em Atraso',
                val: relatorio.totais.mesesEmAtraso,
                hint: somenteAtrasados ? 'Filtro ativo' : 'Filtrar tabela',
                active: somenteAtrasados,
                colorClass: relatorio.totais.mesesEmAtraso > 0 ? 'text-rose-300' : 'text-white',
                onClick: () => setSomenteAtrasados((v) => !v),
              },
            ].map((k) => (
              <button
                key={k.label}
                type="button"
                aria-pressed={k.label === 'Meses em Atraso' ? somenteAtrasados : undefined}
                onClick={k.onClick}
                className={`text-left cursor-pointer transition-all hover:bg-[#11192E] hover:-translate-y-0.5 rounded-xl border p-3 ${
                  k.active
                    ? 'border-rose-400/70 ring-2 ring-rose-400/30 bg-rose-950/20'
                    : 'border-white/10 bg-[#0D1322] hover:border-white/25'
                }`}
              >
                <div className="text-[10px] uppercase text-slate-400 font-bold">{k.label}</div>
                <div className={`text-xl font-extrabold mt-0.5 ${k.colorClass}`}>{k.val}</div>
                <div className="text-[9px] text-slate-400/80 mt-0.5 print:hidden">{k.hint}</div>
              </button>
            ))}
          </div>

          <div className="rounded-2xl border border-white/10 bg-[#0D1322] overflow-hidden">
            <div className="border-b border-white/10 px-5 py-3.5 text-sm font-bold text-white flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Download className="h-4 w-4 text-emerald-400" />
                <span>
                  Histórico Consolidado de Adimplência ({ano})
                  {somenteAtrasados ? ' · Somente Meses em Atraso' : ''}
                </span>
              </div>
              {somenteAtrasados && (
                <button
                  type="button"
                  onClick={() => setSomenteAtrasados(false)}
                  className="rounded-lg border border-rose-400/40 bg-rose-500/15 px-2.5 py-1 text-xs font-semibold text-rose-200 hover:bg-rose-500/25 cursor-pointer"
                >
                  Mostrar todos os meses
                </button>
              )}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-white/10 bg-[#080C17] text-[11px] uppercase text-slate-400">
                  <tr>
                    <th className="px-4 py-3">Competência</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Prazo Legal</th>
                    <th className="px-4 py-3">Rurais</th>
                    <th className="px-4 py-3">Urbanos Fed.</th>
                    <th className="px-4 py-3">Aptos ONR</th>
                    <th className="px-4 py-3">Pendências</th>
                    <th className="px-4 py-3">Descartados</th>
                    <th className="px-4 py-3">Protocolo / Ausência</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {relatorio.evolucaoMensal
                    .filter((c) => !somenteAtrasados || c.emAtraso)
                    .map((c) => {
                      const protText = formatarProtocoloOuAusenciaCompetencia(c);
                      return (
                        <tr
                          key={c.mes}
                          onClick={() =>
                            onDrillDownPainel({
                              ano: c.ano,
                              mes: c.mes,
                              natureza: 'TODOS',
                              situacao: 'TODAS',
                              mostrarDescartados: false,
                            })
                          }
                          className="cursor-pointer hover:bg-white/[0.04] transition-colors"
                        >
                          <td className="px-4 py-2.5 font-semibold text-white">
                            {String(c.mes).padStart(2, '0')} · {c.mesLabel}/{c.ano}
                          </td>
                          <td className="px-4 py-2.5">
                            <span
                              className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                                c.status === 'ANTERIOR_EXIGENCIA'
                                  ? 'border-slate-500/30 bg-slate-500/10 text-slate-400'
                                  : c.status === 'CONCLUIDO' ||
                                      c.status === 'ENVIO_RETROATIVO' ||
                                      c.status === 'AUSENCIA_DECLARADA'
                                    ? 'border-emerald-500/35 bg-emerald-500/15 text-emerald-200'
                                    : c.status === 'ENVIADO_PARCIAL'
                                      ? 'border-amber-500/35 bg-amber-500/15 text-amber-200'
                                      : c.emAtraso
                                        ? 'border-rose-500/35 bg-rose-500/15 text-rose-200'
                                        : 'border-white/15 bg-white/5 text-slate-200'
                              }`}
                            >
                              {labelCompetenciaStatus(c.status)}
                            </span>
                          </td>
                          <td className="px-4 py-2.5 text-slate-300">{formatarDataBr(c.prazoLegal)}</td>
                          <td className="px-4 py-2.5">{c.qtdRurais}</td>
                          <td className="px-4 py-2.5">{c.qtdUrbanosFederais}</td>
                          <td className="px-4 py-2.5 text-emerald-300 font-semibold">{c.qtdAptos}</td>
                          <td className="px-4 py-2.5 text-amber-300">{c.qtdComPendencia}</td>
                          <td className="px-4 py-2.5 text-slate-400">{c.qtdDescartados}</td>
                          <td className="px-4 py-2.5 font-mono text-[11px] text-cyan-300">
                            {protText}
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
