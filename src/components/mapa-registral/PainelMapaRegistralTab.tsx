'use client';

import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Compass,
  Database,
  Eye,
  Filter,
  Loader2,
  MapPin,
  Search,
  ShieldAlert,
  Trees,
  Upload,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { MatriculaLink } from '@/components/ui/EntityLinks';
import { DataFreshness, EmptyState } from '@/components/ui/fiorix-kit';
import type {
  MapaRegistralCompetenciaDTO,
  MapaRegistralItemDTO,
  MapaRegistralNatureza,
  MapaRegistralPainelDTO,
  SicarBaseStatusDTO,
} from '@/lib/mapa-registral/types';
import {
  buildAnosMapa,
  formatarDataBr,
  labelCompetenciaStatus,
  labelItemStatus,
  labelNatureza,
  type MapaSituacaoFiltro,
  MESES_MAPA,
} from './mapa-registral-ui-helpers';

interface PainelMapaRegistralTabProps {
  ano: number;
  mes: number;
  busca: string;
  natureza: 'TODOS' | MapaRegistralNatureza;
  situacao: MapaSituacaoFiltro;
  mostrarDescartados: boolean;
  refreshKey: number;
  canEdit: boolean;
  onRefresh: () => void;
  onCompetenciaLoaded?: (comp: MapaRegistralCompetenciaDTO) => void;
  onChangeFiltros: (patch: {
    ano?: number;
    mes?: number;
    busca?: string;
    natureza?: 'TODOS' | MapaRegistralNatureza;
    situacao?: MapaSituacaoFiltro;
    mostrarDescartados?: boolean;
  }) => void;
  onOpenDetalhe: (itemId: string, cns: string) => void;
}

const CAR_FEDERAL_RE = /^[A-Z]{2}-\d{7}-[A-Z0-9]{32}$/i;

function readPayloadStr(payload: Record<string, unknown> | null | undefined, key: string): string | null {
  const val = payload?.[key];
  return typeof val === 'string' && val.trim().length > 0 ? val.trim() : null;
}

function formatCarCurto(car: string): string {
  return car.length > 20 ? `${car.slice(0, 15)}…${car.slice(-4)}` : car;
}

function getPillStyle(comp: MapaRegistralCompetenciaDTO, isSelected: boolean): string {
  const ring = isSelected ? 'ring-2 ring-cyan-400 ring-offset-2 ring-offset-[#070A12]' : '';
  if (comp.status === 'ANTERIOR_EXIGENCIA') {
    return `border-slate-500/30 bg-slate-500/10 text-slate-400 ${ring}`;
  }
  if (
    comp.status === 'CONCLUIDO' ||
    comp.status === 'ENVIO_RETROATIVO' ||
    comp.status === 'AUSENCIA_DECLARADA'
  ) {
    return `border-emerald-500/40 bg-emerald-500/15 text-emerald-200 ${ring}`;
  }
  if (comp.status === 'ENVIADO_PARCIAL') {
    return `border-amber-500/40 bg-amber-500/15 text-amber-200 ${ring}`;
  }
  if (comp.status === 'VALIDADO_ONR') {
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
  situacao,
  mostrarDescartados,
  refreshKey,
  canEdit,
  onRefresh,
  onCompetenciaLoaded,
  onChangeFiltros,
  onOpenDetalhe,
}: PainelMapaRegistralTabProps) {
  const [loading, setLoading] = useState(true);
  const [painel, setPainel] = useState<MapaRegistralPainelDTO | null>(null);
  const [lastLoadedAt, setLastLoadedAt] = useState<string | null>(null);
  const [sicarBase, setSicarBase] = useState<SicarBaseStatusDTO | null>(null);
  const [importingGpkg, setImportingGpkg] = useState(false);
  const [cruzandoSicar, setCruzandoSicar] = useState(false);
  const gpkgInputRef = useRef<HTMLInputElement | null>(null);
  const tabelaRef = useRef<HTMLDivElement | null>(null);

  function loadSicarBase() {
    fetch('/api/mapa-registral/sicar-base')
      .then((r) => r.json())
      .then((data) => {
        if (!data.error) setSicarBase(data as SicarBaseStatusDTO);
      })
      .catch(() => {});
  }

  useEffect(() => {
    loadSicarBase();
  }, [refreshKey]);

  async function handleImportGpkgChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || importingGpkg) return;
    setImportingGpkg(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch('/api/mapa-registral/sicar-base/importar', {
        method: 'POST',
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || 'Falha ao importar GeoPackage SICAR (.gpkg).');
        return;
      }
      toast.success(
        `Base SICAR atualizada: ${data.inseridosOuAtualizados ?? 0} CARs importados (${data.ativos ?? 0} ativos).`,
      );
      loadSicarBase();
      onRefresh();
    } catch {
      toast.error('Erro de comunicação ao enviar o arquivo .gpkg.');
    } finally {
      setImportingGpkg(false);
    }
  }

  async function handleCruzarSicar() {
    if (cruzandoSicar) return;
    setCruzandoSicar(true);
    try {
      const res = await fetch('/api/mapa-registral/cruzar-sicar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ano, mes, apenasPendentes: false }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || 'Falha ao cruzar imóveis pendentes com Base SICAR.');
        return;
      }
      toast.success(
        `Cruzamento SICAR concluído: ${data.autoPreenchidos ?? 0} auto-preenchido(s), ${data.memoriaAplicada ?? 0} via memória, ${data.sugestoes ?? 0} com sugestões, ${data.semCarRegiao ?? 0} sem CAR na região.`,
      );
      onRefresh();
    } catch {
      toast.error('Erro de comunicação ao cruzar Base SICAR.');
    } finally {
      setCruzandoSicar(false);
    }
  }

  function scrollToTable() {
    tabelaRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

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
          const dto = data as MapaRegistralPainelDTO;
          setPainel(dto);
          setLastLoadedAt(new Date().toISOString());
          onCompetenciaLoaded?.(dto.competencia);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [ano, mes, busca, natureza, refreshKey, onCompetenciaLoaded]);

  const anos = buildAnosMapa(ano);
  const itensAtivosBase = painel?.itens ?? [];
  const itensFiltrados = itensAtivosBase.filter((it) => {
    if (situacao === 'APTO') return it.status === 'APTO';
    if (situacao === 'PENDENCIA') return it.status !== 'APTO';
    return true;
  });
  const itemsToRender: MapaRegistralItemDTO[] = mostrarDescartados
    ? painel?.descartados ?? []
    : itensFiltrados;

  const isRuralActive = !mostrarDescartados && natureza === 'RURAL';
  const isUrbanoActive = !mostrarDescartados && natureza === 'URBANO_FEDERAL';
  const isAptoActive = !mostrarDescartados && situacao === 'APTO';
  const isPendenciaActive = !mostrarDescartados && situacao === 'PENDENCIA';
  const hasFiltroAtivo = !mostrarDescartados && (natureza !== 'TODOS' || situacao !== 'TODAS');
  const competenciaFechada = Boolean(painel?.competencia.fechada);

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

      {/* Barra Base SICAR (.gpkg) & Cruzamento Geodésico */}
      <div className="rounded-2xl border border-emerald-500/20 bg-[#0D1322] px-4 py-3 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div className="flex flex-wrap items-center gap-2.5 text-xs">
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-1 font-bold text-emerald-300">
            <Database className="h-3.5 w-3.5" />
            Base SICAR (.gpkg)
          </span>
          {sicarBase && sicarBase.totalCarregados > 0 ? (
            <span className="text-slate-300">
              <strong className="text-white">
                {sicarBase.totalCarregados.toLocaleString('pt-BR')} CARs
              </strong>{' '}
              · {sicarBase.municipios[0]?.municipio || 'São Paulo'}/
              {sicarBase.municipios[0]?.uf || 'SP'} ({sicarBase.ativosCount.toLocaleString('pt-BR')}{' '}
              ativos)
              {sicarBase.ultimaCargaEm
                ? ` · Carga: ${formatarDataBr(sicarBase.ultimaCargaEm.slice(0, 10))}`
                : ''}
            </span>
          ) : (
            <span className="text-amber-300">
              Nenhuma base .gpkg carregada ainda (baixe em{' '}
              <a
                href="https://consulta.car.gov.br/geoservices"
                target="_blank"
                rel="noopener noreferrer"
                className="underline hover:text-amber-200"
              >
                consulta.car.gov.br/geoservices
              </a>
              ).
            </span>
          )}
        </div>

        {canEdit && (
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={gpkgInputRef}
              type="file"
              accept=".gpkg"
              onChange={handleImportGpkgChange}
              className="hidden"
            />
            <button
              type="button"
              disabled={importingGpkg}
              onClick={() => gpkgInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-white/10 disabled:opacity-50 cursor-pointer"
            >
              {importingGpkg ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Upload className="h-3.5 w-3.5 text-emerald-300" />
              )}
              {importingGpkg ? 'Importando .gpkg...' : 'Importar / Atualizar .gpkg'}
            </button>

            <button
              type="button"
              disabled={
                cruzandoSicar ||
                !sicarBase ||
                sicarBase.totalCarregados === 0 ||
                Boolean(painel?.competencia.fechada)
              }
              title={
                painel?.competencia.fechada
                  ? 'Competência encerrada / enviada ao Mapa ONR — cruzamento bloqueado.'
                  : 'Cruzar imóveis rurais pendentes com a Base SICAR (.gpkg)'
              }
              onClick={handleCruzarSicar}
              className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-500/40 bg-cyan-500/15 px-3 py-1.5 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/25 disabled:opacity-45 cursor-pointer disabled:cursor-not-allowed"
            >
              {cruzandoSicar ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Compass className="h-3.5 w-3.5" />
              )}
              {cruzandoSicar ? 'Cruzando polígonos...' : 'Cruzar CARs pendentes com Base SICAR'}
            </button>
          </div>
        )}
      </div>

      {/* Faixa anual de adimplência (Jan-Dez) */}
      <div className="rounded-2xl border border-white/10 bg-[#0D1322] p-4 space-y-2.5 break-inside-avoid">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs font-bold text-slate-200">
            Faixa Anual de Adimplência ({ano}) — Provimento CNJ 195/2025
          </div>
          {painel && (
            <div className="text-[11px] text-slate-400">
              Competência selecionada: <strong className="text-white">{String(mes).padStart(2, '0')}/{ano}</strong> · Prazo legal:{' '}
              <strong className="text-cyan-300">{formatarDataBr(painel.competencia.prazoLegal)}</strong> ·{' '}
              <span
                className={
                  painel.competencia.status === 'CONCLUIDO' ||
                  painel.competencia.status === 'ENVIO_RETROATIVO' ||
                  painel.competencia.status === 'AUSENCIA_DECLARADA'
                    ? 'text-emerald-300 font-semibold'
                    : painel.competencia.status === 'ENVIADO_PARCIAL'
                      ? 'text-amber-300 font-semibold'
                      : painel.competencia.emAtraso
                        ? 'text-rose-300 font-semibold'
                        : 'text-emerald-300'
                }
              >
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
                className={`rounded-xl border px-2.5 py-2 text-left transition cursor-pointer hover:brightness-110 ${getPillStyle(comp, isSel)}`}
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

      {/* 4 Cards KPI interativos */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 break-inside-avoid">
        <button
          type="button"
          aria-pressed={isRuralActive}
          onClick={() => {
            if (isRuralActive && situacao === 'TODAS') {
              onChangeFiltros({ natureza: 'TODOS', situacao: 'TODAS', mostrarDescartados: false });
            } else {
              onChangeFiltros({ natureza: 'RURAL', situacao: 'TODAS', mostrarDescartados: false });
              scrollToTable();
            }
          }}
          className={`text-left cursor-pointer transition-all hover:bg-[#11192E] hover:-translate-y-0.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 rounded-2xl border p-4 space-y-1 ${
            isRuralActive
              ? 'border-emerald-400/70 ring-2 ring-emerald-400/30 bg-emerald-950/25'
              : 'border-emerald-500/20 bg-[#0D1322]'
          }`}
        >
          <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-slate-400">
            <span>IMÓVEIS RURAIS NO PERÍODO</span>
            <Trees className="h-4 w-4 text-emerald-400" />
          </div>
          <div className="text-2xl font-extrabold text-white">
            {painel?.kpis.ruraisPeriodo ?? 0}
          </div>
          <div className="text-[11px] text-slate-400">Escopo tipo_imovel = 2 (INCRA / CAR)</div>
          <div className="text-[10px] font-semibold text-emerald-300/80 pt-1 print:hidden">
            {isRuralActive && situacao === 'TODAS' ? 'Filtro ativo · clique para limpar' : 'Clique para filtrar'}
          </div>
        </button>

        <button
          type="button"
          aria-pressed={isUrbanoActive}
          onClick={() => {
            if (isUrbanoActive && situacao === 'TODAS') {
              onChangeFiltros({ natureza: 'TODOS', situacao: 'TODAS', mostrarDescartados: false });
            } else {
              onChangeFiltros({
                natureza: 'URBANO_FEDERAL',
                situacao: 'TODAS',
                mostrarDescartados: false,
              });
              scrollToTable();
            }
          }}
          className={`text-left cursor-pointer transition-all hover:bg-[#11192E] hover:-translate-y-0.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 rounded-2xl border p-4 space-y-1 ${
            isUrbanoActive
              ? 'border-cyan-400/70 ring-2 ring-cyan-400/30 bg-cyan-950/25'
              : 'border-cyan-500/20 bg-[#0D1322]'
          }`}
        >
          <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-slate-400">
            <span>URBANOS FEDERAIS NO PERÍODO</span>
            <Building2 className="h-4 w-4 text-cyan-400" />
          </div>
          <div className="text-2xl font-extrabold text-white">
            {painel?.kpis.urbanosFederaisPeriodo ?? 0}
          </div>
          <div className="text-[11px] text-slate-400">União, SPU, INSS, Fazenda Nacional</div>
          <div className="text-[10px] font-semibold text-cyan-300/80 pt-1 print:hidden">
            {isUrbanoActive && situacao === 'TODAS' ? 'Filtro ativo · clique para limpar' : 'Clique para filtrar'}
          </div>
        </button>

        <button
          type="button"
          aria-pressed={isAptoActive}
          onClick={() => {
            if (isAptoActive && natureza === 'TODOS') {
              onChangeFiltros({ situacao: 'TODAS', mostrarDescartados: false });
            } else {
              onChangeFiltros({ natureza: 'TODOS', situacao: 'APTO', mostrarDescartados: false });
              scrollToTable();
            }
          }}
          className={`text-left cursor-pointer transition-all hover:bg-[#11192E] hover:-translate-y-0.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 rounded-2xl border p-4 space-y-1 ${
            isAptoActive
              ? 'border-emerald-400/80 ring-2 ring-emerald-400/35 bg-emerald-950/35'
              : 'border-emerald-500/30 bg-emerald-950/15'
          }`}
        >
          <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-emerald-300">
            <span>APTOS À EXPORTAÇÃO (0 ERROS ONR)</span>
            <CheckCircle2 className="h-4 w-4 text-emerald-400" />
          </div>
          <div className="text-2xl font-extrabold text-emerald-300">
            {painel?.kpis.aptosExportacao ?? 0}
          </div>
          <div className="text-[11px] text-emerald-200/80">Validados pelo motor oficial ONR v1.3.0</div>
          <div className="text-[10px] font-semibold text-emerald-300/80 pt-1 print:hidden">
            {isAptoActive && natureza === 'TODOS' ? 'Filtro ativo · clique para limpar' : 'Clique para filtrar'}
          </div>
        </button>

        <button
          type="button"
          aria-pressed={isPendenciaActive}
          onClick={() => {
            if (isPendenciaActive && natureza === 'TODOS') {
              onChangeFiltros({ situacao: 'TODAS', mostrarDescartados: false });
            } else {
              onChangeFiltros({ natureza: 'TODOS', situacao: 'PENDENCIA', mostrarDescartados: false });
              scrollToTable();
            }
          }}
          className={`text-left cursor-pointer transition-all hover:bg-[#11192E] hover:-translate-y-0.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 rounded-2xl border p-4 space-y-1 ${
            isPendenciaActive
              ? 'border-amber-400/80 ring-2 ring-amber-400/35 bg-amber-950/30'
              : 'border-amber-500/30 bg-amber-950/10'
          }`}
        >
          <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-amber-300">
            <span>COM PENDÊNCIAS</span>
            <ShieldAlert className="h-4 w-4 text-amber-400" />
          </div>
          <div className="text-2xl font-extrabold text-amber-300">
            {painel?.kpis.comPendencias ?? 0}
          </div>
          <div className="text-[11px] text-amber-200/80">Requerem CAR federal ou conferência</div>
          <div className="text-[10px] font-semibold text-amber-300/80 pt-1 print:hidden">
            {isPendenciaActive && natureza === 'TODOS' ? 'Filtro ativo · clique para limpar' : 'Clique para filtrar'}
          </div>
        </button>
      </div>

      {/* Alternador Ativos / Descartados */}
      <div ref={tabelaRef} className="rounded-2xl border border-white/10 bg-[#0D1322] overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-5 py-3.5">
          <div className="flex flex-wrap items-center gap-2 text-sm font-bold text-white">
            <MapPin className="h-4 w-4 text-cyan-400" />
            <span>
              {mostrarDescartados
                ? `Itens Descartados com Justificativa (${painel?.descartados.length ?? 0})`
                : `Atos Elegíveis Extraídos — ${String(mes).padStart(2, '0')}/${ano} (${itemsToRender.length})`}
            </span>
            {hasFiltroAtivo && (
              <div className="flex flex-wrap items-center gap-1.5 ml-1">
                {natureza !== 'TODOS' && (
                  <span className="rounded-full border border-cyan-500/35 bg-cyan-500/15 px-2 py-0.5 text-[10px] font-semibold text-cyan-200">
                    {natureza === 'RURAL' ? 'Rurais' : 'Urbanos Federais'}
                  </span>
                )}
                {situacao !== 'TODAS' && (
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                      situacao === 'APTO'
                        ? 'border-emerald-500/35 bg-emerald-500/15 text-emerald-200'
                        : 'border-amber-500/35 bg-amber-500/15 text-amber-200'
                    }`}
                  >
                    {situacao === 'APTO' ? 'Aptos (0 erros)' : 'Com Pendências'}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() =>
                    onChangeFiltros({
                      natureza: 'TODOS',
                      situacao: 'TODAS',
                      busca: '',
                      mostrarDescartados: false,
                    })
                  }
                  className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/5 px-2 py-0.5 text-[10px] font-semibold text-slate-300 hover:bg-white/10 cursor-pointer print:hidden"
                >
                  <X className="h-3 w-3" />
                  Limpar filtros
                </button>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 print:hidden">
            <DataFreshness value={lastLoadedAt} />
            <button
              type="button"
              onClick={() => onChangeFiltros({ mostrarDescartados: !mostrarDescartados })}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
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
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-16 text-sm text-slate-400 gap-2">
            <Loader2 className="h-4 w-4 animate-spin" />
            Carregando competência...
          </div>
        ) : itemsToRender.length === 0 ? (
          <div className="p-6">
            <EmptyState
              title={
                mostrarDescartados
                  ? 'Nenhum falso positivo ou item excluído'
                  : (painel?.itens.length ?? 0) > 0 && hasFiltroAtivo
                    ? 'Nenhum ato encontrado com o filtro aplicado'
                    : 'Nenhum ato elegível localizado nesta competência'
              }
              description={
                mostrarDescartados
                  ? 'Não há itens descartados registrados nesta competência.'
                  : !((painel?.itens.length ?? 0) > 0 && hasFiltroAtivo)
                    ? (
                        <>
                          Clique em <strong className="text-cyan-300">Auditar Competência (SiplanIA)</strong> no topo para extrair atos de {String(mes).padStart(2, '0')}/{ano} em modo somente leitura.
                        </>
                      )
                    : 'Ajuste a natureza, situação ou busca para visualizar outros atos.'
              }
              action={
                !mostrarDescartados && (painel?.itens.length ?? 0) > 0 && hasFiltroAtivo ? (
                  <button
                    type="button"
                    onClick={() =>
                      onChangeFiltros({
                        natureza: 'TODOS',
                        situacao: 'TODAS',
                        busca: '',
                        mostrarDescartados: false,
                      })
                    }
                    className="inline-flex items-center gap-1 rounded-xl border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-semibold text-cyan-200 hover:bg-white/10 cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                    Limpar filtros
                  </button>
                ) : undefined
              }
            />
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
                  <th className="px-4 py-3 text-right print:hidden">Conferência</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {itemsToRender.map((it) => {
                  const payload = it.payloadJson ?? {};
                  const carRaw = readPayloadStr(payload, 'car');
                  const carValido = carRaw && CAR_FEDERAL_RE.test(carRaw) ? carRaw.toUpperCase() : null;
                  const codSncr = readPayloadStr(payload, 'cod_sncr');
                  const cib = readPayloadStr(payload, 'cib');
                  const cif = readPayloadStr(payload, 'cif');
                  const isDecisaoJud = Boolean(payload.decisao_jud ?? it.decisaoJud);
                  const hasIdentificadoresOficiais = Boolean(
                    carValido || isDecisaoJud || codSncr || cib || cif || it.entidadeFederalDetectada,
                  );

                  return (
                  <tr
                    key={it.id}
                    onClick={
                      competenciaFechada
                        ? undefined
                        : () => onOpenDetalhe(it.id, painel?.cns || '124594')
                    }
                    className={
                      competenciaFechada
                        ? 'transition-colors'
                        : 'cursor-pointer hover:bg-white/[0.04] transition-colors'
                    }
                  >
                    <td className="px-4 py-3">
                      <div className="font-bold text-white">
                        <MatriculaLink numeroMatricula={it.matricula} prefixo="Mat. " variante="dark" />
                      </div>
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
                      {hasIdentificadoresOficiais && (
                        <div className="flex flex-wrap items-center gap-1">
                          {carValido && (
                            <span
                              title={carValido}
                              className="inline-flex items-center rounded border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 font-mono text-[10px] text-emerald-200"
                            >
                              CAR: {formatCarCurto(carValido)}
                            </span>
                          )}
                          {isDecisaoJud && (
                            <span className="inline-flex items-center rounded border border-indigo-500/35 bg-indigo-500/10 px-1.5 py-0.5 text-[10px] font-medium text-indigo-200">
                              Sentença Judicial (dispensa CAR)
                            </span>
                          )}
                          {codSncr && (
                            <span className="inline-flex items-center rounded border border-white/10 bg-white/[0.04] px-1.5 py-0.5 font-mono text-[10px] text-slate-300">
                              SNCR: {codSncr}
                            </span>
                          )}
                          {cib && (
                            <span className="inline-flex items-center rounded border border-white/10 bg-white/[0.04] px-1.5 py-0.5 font-mono text-[10px] text-slate-300">
                              CIB: {cib}
                            </span>
                          )}
                          {it.entidadeFederalDetectada && (
                            <span className="inline-flex items-center rounded border border-cyan-500/30 bg-cyan-500/10 px-1.5 py-0.5 text-[10px] text-cyan-200">
                              Ente: {it.entidadeFederalDetectada}
                            </span>
                          )}
                          {cif && (
                            <span className="inline-flex items-center rounded border border-white/10 bg-white/[0.04] px-1.5 py-0.5 font-mono text-[10px] text-slate-300">
                              CIF: {cif}
                            </span>
                          )}
                        </div>
                      )}
                      {!competenciaFechada && it.carMatchFonte === 'SICAR_AUTO' && Boolean(carValido) && (
                        <span className="inline-flex items-center gap-1 rounded border border-emerald-500/35 bg-emerald-500/10 px-1.5 py-0.5 text-[10px] text-emerald-200">
                          <Compass className="h-3 w-3" />
                          CAR sugerido via SICAR (.gpkg) · {it.carMatchScore ?? 90}% — conferir
                        </span>
                      )}
                      {!competenciaFechada &&
                        it.carMatchFonte === 'SICAR_SUGESTAO' &&
                        !carValido &&
                        !isDecisaoJud &&
                        it.carSuggestions.length > 0 && (
                          <span className="inline-flex items-center gap-1 rounded border border-cyan-500/35 bg-cyan-500/10 px-1.5 py-0.5 text-[10px] text-cyan-200">
                            <Compass className="h-3 w-3" />
                            {it.carSuggestions.length} sugestão(ões) SICAR (.gpkg) · topo{' '}
                            {it.carMatchScore ?? it.carSuggestions[0]?.score ?? 0}%
                          </span>
                        )}
                      {!competenciaFechada &&
                        it.carMatchFonte === 'SEM_CAR_REGIAO' &&
                        !carValido &&
                        !isDecisaoJud && (
                          <span className="inline-flex items-center gap-1 rounded border border-slate-500/40 bg-slate-500/15 px-1.5 py-0.5 text-[10px] text-slate-300">
                            Sem CAR no SICAR nesta região
                          </span>
                        )}
                      {!competenciaFechada &&
                        it.sicarEstadualDetectado &&
                        !carValido &&
                        !isDecisaoJud && (
                          <span className="inline-flex items-center gap-1 rounded border border-amber-500/35 bg-amber-500/10 px-1.5 py-0.5 text-[10px] text-amber-200">
                            <AlertTriangle className="h-3 w-3" />
                            SICAR-SP: {it.sicarEstadualDetectado} (informar CAR 41 chars)
                          </span>
                        )}
                      {!competenciaFechada && it.sinalizacaoIptu && (
                        <span className="inline-flex rounded border border-cyan-500/35 bg-cyan-500/10 px-1.5 py-0.5 text-[10px] text-cyan-200">
                          Menção IPTU (conferir)
                        </span>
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
                    <td className="px-4 py-3 text-right print:hidden">
                      {competenciaFechada ? (
                        it.status === 'DESCARTADO' ? (
                          <span
                            title="Competência encerrada no ONR. Consulte o Comprovante PDF em Exportações ou reabra para retificação (MASTER)."
                            className="inline-flex items-center gap-1 rounded-xl border border-slate-500/30 bg-slate-500/10 px-3 py-1.5 text-xs font-medium text-slate-400 select-none cursor-not-allowed"
                          >
                            Descartado
                          </span>
                        ) : (
                          <span
                            title="Competência encerrada no ONR. Consulte o Comprovante PDF em Exportações ou reabra para retificação (MASTER)."
                            className="inline-flex items-center gap-1 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-xs font-semibold text-emerald-300 select-none cursor-not-allowed"
                          >
                            ✓ Enviado
                          </span>
                        )
                      ) : (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenDetalhe(it.id, painel?.cns || '124594');
                          }}
                          className="inline-flex items-center gap-1 rounded-xl border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/10 cursor-pointer"
                        >
                          <Eye className="h-3.5 w-3.5 text-cyan-400" />
                          Revisar / OCR
                        </button>
                      )}
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
