'use client';

import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Eye,
  Filter,
  Loader2,
  MapPin,
  Search,
  ShieldAlert,
  Trees,
} from 'lucide-react';
import type {
  MapaRegistralCompetenciaDTO,
  MapaRegistralItemDTO,
  MapaRegistralNatureza,
  MapaRegistralPainelDTO,
} from '@/lib/mapa-registral/types';
import {
  buildAnosMapa,
  formatarDataBr,
  labelCompetenciaStatus,
  labelItemStatus,
  labelNatureza,
  MESES_MAPA,
} from './mapa-registral-ui-helpers';

interface PainelMapaRegistralTabProps {
  ano: number;
  mes: number;
  busca: string;
  natureza: 'TODOS' | MapaRegistralNatureza;
  refreshKey: number;
  onChangeFiltros: (patch: {
    ano?: number;
    mes?: number;
    busca?: string;
    natureza?: 'TODOS' | MapaRegistralNatureza;
  }) => void;
  onOpenDetalhe: (itemId: string, cns: string) => void;
}

function getPillStyle(comp: MapaRegistralCompetenciaDTO, isSelected: boolean): string {
  const ring = isSelected ? 'ring-2 ring-cyan-400 ring-offset-2 ring-offset-[#070A12]' : '';
  if (comp.status === 'CONCLUIDO' || comp.status === 'AUSENCIA_DECLARADA') {
    return `border-emerald-500/40 bg-emerald-500/15 text-emerald-200 ${ring}`;
  }
  if (comp.status === 'VALIDADO_ONR' || comp.status === 'ENVIADO_PARCIAL') {
    return `border-cyan-500/40 bg-cyan-500/15 text-cyan-200 ${ring}`;
  }
  if (comp.emAtraso || comp.status === 'EM_ATRASO') {
    return `border-rose-500/40 bg-rose-500/15 text-rose-200 ${ring}`;
  }
  if (comp.status === 'MES_VIGENTE') {
    return `border-blue-500/35 bg-blue-500/10 text-blue-200 ${ring}`;
  }
  return `border-amber-500/35 bg-amber-500/10 text-amber-200 ${ring}`;
}

export function PainelMapaRegistralTab({
  ano,
  mes,
  busca,
  natureza,
  refreshKey,
  onChangeFiltros,
  onOpenDetalhe,
}: PainelMapaRegistralTabProps) {
  const [loading, setLoading] = useState(true);
  const [painel, setPainel] = useState<MapaRegistralPainelDTO | null>(null);
  const [mostrarDescartados, setMostrarDescartados] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    const qs = new URLSearchParams({
      ano: String(ano),
      mes: String(mes),
      natureza,
      ...(busca.trim() ? { busca: busca.trim() } : {}),
    });
    fetch(`/api/mapa-registral/painel?${qs.toString()}`)
      .then((r) => r.json())
      .then((data) => {
        if (active && !data.error) {
          setPainel(data as MapaRegistralPainelDTO);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [ano, mes, busca, natureza, refreshKey]);

  const anos = buildAnosMapa(ano);
  const itemsToRender: MapaRegistralItemDTO[] = mostrarDescartados
    ? painel?.descartados ?? []
    : painel?.itens ?? [];

  return (
    <div className="space-y-5">
      {/* Filtros */}
      <div className="rounded-2xl border border-white/10 bg-[#0D1322] p-4 grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
        <div className="md:col-span-2">
          <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1">
            Ano
          </label>
          <select
            value={ano}
            onChange={(e) => onChangeFiltros({ ano: Number(e.target.value) })}
            className="w-full rounded-xl border border-white/15 bg-[#080C17] px-3 py-2 text-xs text-white"
          >
            {anos.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </div>

        <div className="md:col-span-2">
          <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1">
            Mês (Competência)
          </label>
          <select
            value={mes}
            onChange={(e) => onChangeFiltros({ mes: Number(e.target.value) })}
            className="w-full rounded-xl border border-white/15 bg-[#080C17] px-3 py-2 text-xs text-white"
          >
            {MESES_MAPA.map((m) => (
              <option key={m.value} value={m.value}>
                {String(m.value).padStart(2, '0')} · {m.label}
              </option>
            ))}
          </select>
        </div>

        <div className="md:col-span-3">
          <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1">
            Natureza (ITN 003)
          </label>
          <select
            value={natureza}
            onChange={(e) =>
              onChangeFiltros({ natureza: e.target.value as 'TODOS' | MapaRegistralNatureza })
            }
            className="w-full rounded-xl border border-white/15 bg-[#080C17] px-3 py-2 text-xs text-white"
          >
            <option value="TODOS">Todos (Rural + Urbano Federal)</option>
            <option value="RURAL">Somente Imóveis Rurais (tipo 2)</option>
            <option value="URBANO_FEDERAL">Somente Urbanos Federais (tipo 1)</option>
          </select>
        </div>

        <div className="md:col-span-5">
          <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1">
            Busca (matrícula, CNM, INCRA, CAR, parte)
          </label>
          <div className="relative">
            <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={busca}
              onChange={(e) => onChangeFiltros({ busca: e.target.value })}
              placeholder="Ex.: 161235, 247706, INSS, Sítio Iguatemi..."
              className="w-full rounded-xl border border-white/15 bg-[#080C17] pl-9 pr-3 py-2 text-xs text-white placeholder:text-slate-500"
            />
          </div>
        </div>
      </div>

      {/* Faixa anual de adimplência (Jan-Dez) */}
      <div className="rounded-2xl border border-white/10 bg-[#0D1322] p-4 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs font-bold text-slate-200">
            Faixa Anual de Adimplência ({ano}) — Provimento CNJ 195/2025
          </div>
          {painel && (
            <div className="text-[11px] text-slate-400">
              Competência selecionada: <strong className="text-white">{String(mes).padStart(2, '0')}/{ano}</strong> · Prazo legal:{' '}
              <strong className="text-cyan-300">{formatarDataBr(painel.competencia.prazoLegal)}</strong> ·{' '}
              <span className={painel.competencia.emAtraso ? 'text-rose-300 font-semibold' : 'text-emerald-300'}>
                {labelCompetenciaStatus(painel.competencia.status)}
              </span>
            </div>
          )}
        </div>

        <div className="grid grid-cols-3 sm:grid-cols-6 lg:grid-cols-12 gap-2">
          {(painel?.faixaAnual ?? []).map((comp) => {
            const isSel = comp.mes === mes;
            return (
              <button
                key={comp.mes}
                type="button"
                onClick={() => onChangeFiltros({ mes: comp.mes })}
                className={`rounded-xl border px-2.5 py-2 text-left transition ${getPillStyle(comp, isSel)}`}
              >
                <div className="flex items-center justify-between text-[11px] font-bold">
                  <span>{comp.mesLabel}</span>
                  <span>{comp.qtdRurais + comp.qtdUrbanosFederais}</span>
                </div>
                <div className="text-[9px] truncate opacity-85 mt-0.5">
                  {labelCompetenciaStatus(comp.status)}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* 4 Cards KPI */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl border border-emerald-500/20 bg-[#0D1322] p-4 space-y-1">
          <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-slate-400">
            <span>IMÓVEIS RURAIS NO PERÍODO</span>
            <Trees className="h-4 w-4 text-emerald-400" />
          </div>
          <div className="text-2xl font-extrabold text-white">
            {painel?.kpis.ruraisPeriodo ?? 0}
          </div>
          <div className="text-[11px] text-slate-400">Escopo tipo_imovel = 2 (INCRA / CAR)</div>
        </div>

        <div className="rounded-2xl border border-cyan-500/20 bg-[#0D1322] p-4 space-y-1">
          <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-slate-400">
            <span>URBANOS FEDERAIS NO PERÍODO</span>
            <Building2 className="h-4 w-4 text-cyan-400" />
          </div>
          <div className="text-2xl font-extrabold text-white">
            {painel?.kpis.urbanosFederaisPeriodo ?? 0}
          </div>
          <div className="text-[11px] text-slate-400">União, SPU, INSS, Fazenda Nacional</div>
        </div>

        <div className="rounded-2xl border border-emerald-500/30 bg-emerald-950/15 p-4 space-y-1">
          <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-emerald-300">
            <span>APTOS À EXPORTAÇÃO (0 ERROS ONR)</span>
            <CheckCircle2 className="h-4 w-4 text-emerald-400" />
          </div>
          <div className="text-2xl font-extrabold text-emerald-300">
            {painel?.kpis.aptosExportacao ?? 0}
          </div>
          <div className="text-[11px] text-emerald-200/80">Validados pelo motor oficial ONR v1.3.0</div>
        </div>

        <div className="rounded-2xl border border-amber-500/30 bg-amber-950/10 p-4 space-y-1">
          <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-amber-300">
            <span>COM PENDÊNCIAS</span>
            <ShieldAlert className="h-4 w-4 text-amber-400" />
          </div>
          <div className="text-2xl font-extrabold text-amber-300">
            {painel?.kpis.comPendencias ?? 0}
          </div>
          <div className="text-[11px] text-amber-200/80">Requerem CAR federal ou conferência</div>
        </div>
      </div>

      {/* Alternador Ativos / Descartados */}
      <div className="rounded-2xl border border-white/10 bg-[#0D1322] overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-5 py-3.5">
          <div className="flex items-center gap-2 text-sm font-bold text-white">
            <MapPin className="h-4 w-4 text-cyan-400" />
            <span>
              {mostrarDescartados
                ? `Itens Descartados com Justificativa (${painel?.descartados.length ?? 0})`
                : `Atos Elegíveis Extraídos — ${String(mes).padStart(2, '0')}/${ano} (${painel?.itens.length ?? 0})`}
            </span>
          </div>

          <button
            type="button"
            onClick={() => setMostrarDescartados((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
              mostrarDescartados
                ? 'border-cyan-400/50 bg-cyan-500/15 text-cyan-200'
                : 'border-white/15 bg-white/5 text-slate-300 hover:bg-white/10'
            }`}
          >
            <Filter className="h-3.5 w-3.5" />
            {mostrarDescartados
              ? `Voltar aos Atos Ativos (${painel?.itens.length ?? 0})`
              : `Ver Descartados / Falsos Positivos (${painel?.descartados.length ?? 0})`}
          </button>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-16 text-sm text-slate-400 gap-2">
            <Loader2 className="h-4 w-4 animate-spin" />
            Carregando competência...
          </div>
        ) : itemsToRender.length === 0 ? (
          <div className="py-14 px-6 text-center text-sm text-slate-400 space-y-2">
            <p>
              {mostrarDescartados
                ? 'Nenhum falso positivo ou item excluído registrado nesta competência.'
                : 'Nenhum ato elegível localizado ainda nesta competência.'}
            </p>
            {!mostrarDescartados && (
              <p className="text-xs text-slate-500">
                Clique em <strong className="text-cyan-300">Auditar Competência (SiplanIA)</strong> no topo para extrair atos de {String(mes).padStart(2, '0')}/{ano} em modo somente leitura.
              </p>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-white/10 bg-[#080C17] text-[11px] uppercase tracking-wider text-slate-400">
                <tr>
                  <th className="px-4 py-3">Matrícula / CNM</th>
                  <th className="px-4 py-3">Natureza</th>
                  <th className="px-4 py-3">Ato / Data</th>
                  <th className="px-4 py-3">Identificadores / Alertas</th>
                  <th className="px-4 py-3">Situação ONR v1.3.0</th>
                  <th className="px-4 py-3 text-right">Conferência</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {itemsToRender.map((it) => (
                  <tr key={it.id} className="hover:bg-white/[0.02]">
                    <td className="px-4 py-3">
                      <div className="font-bold text-white">Mat. {it.matricula}</div>
                      <div className="font-mono text-[10px] text-slate-400">{it.cnm || '—'}</div>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex rounded-md border px-2 py-0.5 text-[10px] font-semibold ${
                          it.natureza === 'RURAL'
                            ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-200'
                            : 'border-cyan-500/35 bg-cyan-500/10 text-cyan-200'
                        }`}
                      >
                        {labelNatureza(it.natureza)}
                      </span>
                      {it.decisaoJud && (
                        <div className="mt-1 text-[10px] text-indigo-300 font-semibold">
                          Decisão Judicial
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-200">{it.atoTipo || 'Ato'}</div>
                      <div className="text-[11px] text-slate-400">{formatarDataBr(it.dataAto)}</div>
                    </td>
                    <td className="px-4 py-3 space-y-1">
                      {it.sicarEstadualDetectado && !it.payloadJson.car && (
                        <span className="inline-flex items-center gap-1 rounded border border-amber-500/35 bg-amber-500/10 px-1.5 py-0.5 text-[10px] text-amber-200">
                          <AlertTriangle className="h-3 w-3" />
                          SICAR-SP: {it.sicarEstadualDetectado} (informar CAR 41 chars)
                        </span>
                      )}
                      {it.sinalizacaoIptu && (
                        <span className="inline-flex rounded border border-cyan-500/35 bg-cyan-500/10 px-1.5 py-0.5 text-[10px] text-cyan-200 ml-1">
                          Menção IPTU (conferir)
                        </span>
                      )}
                      {it.entidadeFederalDetectada && (
                        <div className="text-[11px] text-cyan-200">
                          Ente: {it.entidadeFederalDetectada}
                        </div>
                      )}
                      {it.status === 'DESCARTADO' && it.motivoDescarte && (
                        <div className="text-[11px] text-rose-200/90 max-w-md">
                          {it.motivoDescarte}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {it.status === 'APTO' ? (
                        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/35 bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-200">
                          <CheckCircle2 className="h-3 w-3" />
                          0 erros ONR
                        </span>
                      ) : it.status === 'DESCARTADO' ? (
                        <span className="inline-flex rounded-full border border-slate-500/35 bg-slate-500/15 px-2.5 py-0.5 text-[10px] font-semibold text-slate-300">
                          Descartado
                        </span>
                      ) : (
                        <div className="space-y-0.5">
                          <span className="inline-flex rounded-full border border-amber-500/35 bg-amber-500/15 px-2.5 py-0.5 text-[10px] font-semibold text-amber-200">
                            {labelItemStatus(it.status)} ({it.qtdErrosOnr})
                          </span>
                          {it.errosValidacao[0] && (
                            <div className="text-[10px] text-amber-200/80 max-w-[260px] truncate">
                              {it.errosValidacao[0].message}
                            </div>
                          )}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => onOpenDetalhe(it.id, painel?.cns || '124594')}
                        className="inline-flex items-center gap-1 rounded-xl border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/10"
                      >
                        <Eye className="h-3.5 w-3.5 text-cyan-400" />
                        Revisar / OCR
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
