'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Building2,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  FileText,
  Layers,
  MapPin,
  Printer,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';
import { PageHeader } from '@/components/ui/PageHeader';
import { FichaMatriculaLink } from '@/components/ui/EntityLinks';
import { LinkMatriculaLv2 } from '@/components/cartorio-virtual/LinkMatriculaLv2';
import { construirUrlWebriContraditorio } from '@/lib/documental/janelasDocumento';
import { evaluateProtocoloPrazo } from '@/lib/fichas/protocolo-prazo';
import type { ProtocoloFichaData } from '@/lib/fichas/protocolo-service';

type FichaTab = 'tarefas' | 'retornos' | 'impressoes' | 'registral' | 'bi';

function fmtDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

function fmtDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return `${d.toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  })} ${d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`;
}

export function ProtocoloFichaClient({
  initialData,
  initialTab,
}: {
  initialData: ProtocoloFichaData;
  initialTab?: string;
}) {
  const router = useRouter();
  const data = initialData;
  const [searchValue, setSearchValue] = useState('');
  const [copied, setCopied] = useState(false);

  const validTabs: FichaTab[] = ['tarefas', 'retornos', 'impressoes', 'registral', 'bi'];
  const defaultTab: FichaTab = validTabs.includes(initialTab as FichaTab)
    ? (initialTab as FichaTab)
    : data.tarefas.length > 0
      ? 'tarefas'
      : data.retornos.length > 0
        ? 'retornos'
        : data.impressoes.length > 0 || data.cartorioVirtual.length > 0
          ? 'impressoes'
          : data.mapaRegistral.length > 0 || data.reurb.length > 0
            ? 'registral'
            : 'bi';

  const [tab, setTab] = useState<FichaTab>(defaultTab);

  const handleSelectTab = (next: FichaTab) => {
    setTab(next);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.set('aba', next);
      window.history.replaceState(null, '', url.pathname + url.search);
    }
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const digits = searchValue.replace(/\D+/g, '');
    if (!digits) return;
    router.push(`/protocolo/${encodeURIComponent(digits)}`);
  };

  const handleCopyLink = async () => {
    try {
      const url = typeof window !== 'undefined' ? window.location.href : `/protocolo/${data.protocolo}`;
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const desfechoBadge = useMemo(() => {
    const desfecho = data.trajetoria?.desfecho;
    if (desfecho === 'REGISTRADO') {
      return {
        label: 'REGISTRADO',
        cls: 'border-emerald-500/30 bg-emerald-500/15 text-emerald-300',
      };
    }
    if (desfecho === 'DEVOLVIDO') {
      return {
        label: 'DEVOLVIDO',
        cls: 'border-amber-500/30 bg-amber-500/15 text-amber-300',
      };
    }
    return {
      label: data.trajetoria?.status || 'EM ANDAMENTO',
      cls: 'border-cyan-500/30 bg-cyan-500/15 text-cyan-300',
    };
  }, [data.trajetoria]);

  const faseDurations = [
    { label: 'D1→D2', value: data.metas?.diasD1D2 },
    { label: 'D2→D3', value: data.metas?.diasD2D3 },
    { label: 'D3→D4', value: data.metas?.diasD3D4 },
    { label: 'D4→D5', value: data.metas?.diasD4D5 },
    { label: 'D5→D8', value: data.metas?.diasD5D8 },
    { label: 'D8→D9', value: data.metas?.diasD8D9 },
  ].filter((f) => f.value !== null && f.value !== undefined);

  const prazo = useMemo(
    () =>
      data.prazo ??
      evaluateProtocoloPrazo({
        trajetoria: data.trajetoria,
        metas: data.metas,
        bi: data.bi,
        tarefas: data.tarefas,
      }),
    [data.bi, data.metas, data.prazo, data.tarefas, data.trajetoria]
  );
  const webriHref = construirUrlWebriContraditorio(String(data.protocolo), 1);

  return (
    <div className="min-h-screen bg-[#070A12] text-white relative overflow-hidden pb-16 print:bg-white print:text-slate-950 print:pb-4">
      <div className="pointer-events-none absolute inset-0 print:hidden">
        <div className="absolute -top-32 left-1/2 h-72 w-[48rem] -translate-x-1/2 rounded-full bg-gradient-to-r from-cyan-500/10 via-blue-500/8 to-indigo-500/10 blur-3xl" />
        <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/10 to-transparent" />
      </div>

      <div className="relative mx-auto max-w-[1600px] p-4 md:p-6 lg:p-8 space-y-6">
        <PageHeader
          accentClassName="text-cyan-400"
          sectionLabel="GESTÃO DE PRAZOS"
          currentLabel={`PROTOCOLO Nº ${data.protocolo}`}
        />

        {/* Barra de Pesquisa em Destaque */}
        <div className="rounded-2xl border border-amber-400/35 bg-gradient-to-r from-[#0F172A] via-[#1B1726] to-[#0F172A] p-3.5 shadow-lg shadow-amber-950/25 print:hidden">
          <form onSubmit={handleSearchSubmit} className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2 shrink-0">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-amber-400/40 bg-amber-500/15 text-amber-300">
                <Search className="h-4 w-4" />
              </div>
              <span className="text-xs font-bold uppercase tracking-wider text-amber-100">
                Consultar outro protocolo
              </span>
            </div>

            <div className="relative flex-1 min-w-[220px]">
              <Search className="h-4 w-4 text-amber-300 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                inputMode="numeric"
                value={searchValue}
                onChange={(e) => setSearchValue(e.target.value)}
                placeholder="Digite o nº do protocolo e pressione Enter..."
                aria-label="Consultar outro protocolo"
                className="h-10 w-full rounded-xl border border-amber-400/45 bg-[#070B16] pl-9 pr-9 text-sm font-mono text-white placeholder:text-slate-400 focus:outline-none focus:border-amber-300 focus:ring-2 focus:ring-amber-400/30 transition"
              />
              {searchValue && (
                <button
                  type="button"
                  onClick={() => setSearchValue('')}
                  aria-label="Limpar busca"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-white hover:bg-white/10 transition cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <button
              type="submit"
              className="inline-flex h-10 items-center gap-2 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 px-4 text-xs font-bold text-slate-950 shadow-md shadow-amber-900/40 hover:from-amber-400 hover:to-orange-400 transition cursor-pointer shrink-0"
            >
              <Search className="h-3.5 w-3.5" />
              Buscar Protocolo
            </button>

            <button
              type="button"
              onClick={() => window.dispatchEvent(new CustomEvent('fiorix:open-command-palette'))}
              className="inline-flex h-10 items-center gap-2 rounded-xl border border-white/15 bg-white/[0.06] px-3 text-xs font-semibold text-slate-100 hover:border-cyan-400/50 hover:bg-white/[0.1] transition cursor-pointer shrink-0"
            >
              <span>Busca Global</span>
              <kbd className="rounded border border-cyan-400/40 bg-cyan-500/20 px-1.5 py-0.5 font-mono text-[10px] font-bold text-cyan-100">
                Ctrl K
              </kbd>
            </button>
          </form>
        </div>

        {/* Barra de ações rápidas */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#0B1020]/90 px-4 py-3 backdrop-blur-xl print:hidden">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-cyan-500/25 bg-cyan-500/10 text-cyan-300 shrink-0">
              <FileText className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-black tracking-tight text-white truncate">
                Ficha Unificada do Protocolo nº {data.protocolo}
              </h1>
              <p className="text-[11px] text-slate-400 truncate">
                Trajetória, metas, tarefas, retornos, impressões, Cartório Virtual, Mapa Registral e REURB em 1 lugar
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <a
              href={webriHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-xs font-semibold text-amber-300 hover:bg-amber-500/20 transition"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Abrir no WEBRI
            </a>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-white/[0.08] transition cursor-pointer"
            >
              <Printer className="h-3.5 w-3.5" />
              Imprimir Ficha
            </button>
            <button
              type="button"
              onClick={() => void handleCopyLink()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-white/[0.08] transition cursor-pointer"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? 'Link copiado' : 'Copiar Link'}
            </button>
            <Link
              href={`/trajetoria-titulo?p=${encodeURIComponent(String(data.protocolo))}&modo=classico`}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-white/[0.08] transition"
            >
              <MapPin className="h-3.5 w-3.5 text-cyan-400" />
              Rastreio Clássico
            </Link>
          </div>
        </div>

        {!data.found ? (
          <div className="rounded-2xl border border-dashed border-white/15 bg-[#0B1020]/70 p-10 text-center space-y-3">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-amber-500/30 bg-amber-500/10 text-amber-300">
              <AlertCircle className="h-6 w-6" />
            </div>
            <h2 className="text-base font-bold text-white">
              Protocolo {data.protocolo} não localizado nas bases sincronizadas
            </h2>
            <p className="text-xs text-slate-400 max-w-lg mx-auto">
              Não encontramos registros para este número em Metas, BI, Tarefas, Retornos, Impressões, Cartório Virtual, REURB ou Mapa Registral deste cartório. Confira o número ou consulte diretamente no WEBRI.
            </p>
            <div className="flex items-center justify-center gap-2 pt-2">
              <Link
                href="/trajetoria-titulo"
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.05] px-3.5 py-2 text-xs font-semibold text-slate-200 hover:bg-white/[0.1]"
              >
                Voltar ao Rastreio
              </Link>
              <a
                href={webriHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/30 bg-amber-500/15 px-3.5 py-2 text-xs font-semibold text-amber-200 hover:bg-amber-500/25"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Consultar no WEBRI
              </a>
            </div>
          </div>
        ) : (
          <>
            {/* Hero consolidado */}
            <div className="rounded-2xl border border-white/10 bg-[#0B1020]/90 p-5 sm:p-6 space-y-5 backdrop-blur-xl print:bg-white print:border-slate-300">
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
                <div className="space-y-1.5">
                  <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
                    Protocolo & Situação
                  </span>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-2xl font-black font-mono text-white print:text-slate-950">
                      {data.protocolo}
                    </span>
                    <span className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold uppercase ${desfechoBadge.cls}`}>
                      {desfechoBadge.label}
                    </span>
                  </div>
                  <p className="text-xs text-slate-300 print:text-slate-700">
                    {data.trajetoria?.natureza || 'Natureza não informada'}
                    {data.trajetoria?.tipo ? ` · ${data.trajetoria.tipo}` : ''}
                  </p>
                </div>

                <div className="space-y-1.5">
                  <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
                    Último Setor Identificado
                  </span>
                  <div className="text-lg font-extrabold text-cyan-300 print:text-slate-900">
                    {data.trajetoria && data.trajetoria.ultimoSetorNum > 0
                      ? `${data.trajetoria.ultimoSetorNum}. ${data.trajetoria.ultimoSetorLabel}`
                      : 'Sem evidência de setor'}
                  </div>
                  <p className="text-xs text-slate-400">
                    Evidência: {fmtDateTime(data.trajetoria?.ultimoSetorEvidencia)}
                  </p>
                </div>

                <div className="space-y-1.5">
                  <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
                    Datas Principais
                  </span>
                  <div className="space-y-0.5 text-xs text-slate-200 print:text-slate-800">
                    <div>
                      <span className="text-slate-400">Entrada:</span>{' '}
                      <span className="font-mono font-semibold">{fmtDate(data.trajetoria?.dataEntrada || data.metas?.dataApresentado)}</span>
                    </div>
                    <div>
                      <span className="text-slate-400">Previsão:</span>{' '}
                      <span className="font-mono font-semibold">{fmtDate(data.metas?.dtPrevisao || data.bi?.dtPrevisaoEntrega)}</span>
                    </div>
                    <div>
                      <span className="text-slate-400">Entrega:</span>{' '}
                      <span className="font-mono font-semibold">{fmtDate(data.metas?.dtEntregaReal || data.trajetoria?.dtRetirada)}</span>
                    </div>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
                    Prazo & Retrabalhos
                  </span>
                  <div className="flex flex-wrap gap-2">
                    <span
                      className={`rounded-lg border px-2.5 py-1 text-xs font-mono font-bold ${
                        prazo.emAtrasoAtivo
                          ? 'border-rose-500/30 bg-rose-500/15 text-rose-300'
                          : 'border-emerald-500/25 bg-emerald-500/10 text-emerald-300'
                      }`}
                    >
                      {prazo.badgeLabel}
                    </span>
                    {data.trajetoria?.temReingresso && (
                      <span className="inline-flex items-center gap-1 rounded-lg border border-amber-500/30 bg-amber-500/15 px-2.5 py-1 text-xs font-bold text-amber-300">
                        <RotateCcw className="h-3 w-3" />
                        Reingresso
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-400">
                    Retrabalhos: <span className="font-mono text-white print:text-slate-900">{data.metas?.qtdRetrabalho ?? 0}</span> · Retornos:{' '}
                    <span className="font-mono text-white print:text-slate-900">{data.retornos.length}</span>
                  </p>
                </div>
              </div>

              {/* Matrículas vinculadas */}
              <div className="border-t border-white/8 pt-4 flex flex-wrap items-center gap-2">
                <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400 mr-1">
                  Matrículas vinculadas:
                </span>
                {data.matriculasVinculadas.length === 0 ? (
                  <span className="text-xs text-slate-500">Nenhuma matrícula vinculada identificada nas tabelas do FIORIX.</span>
                ) : (
                  data.matriculasVinculadas.map((mat) => (
                    <span
                      key={mat}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-500/25 bg-cyan-500/10 px-2.5 py-1 text-xs"
                    >
                      <FichaMatriculaLink numeroMatricula={mat} prefixo="Ficha Mat. " variante="dark" className="no-underline text-cyan-200 font-semibold" />
                      <span className="text-white/25">|</span>
                      <LinkMatriculaLv2 numeroMatricula={mat} prefixo="LV2 " variante="badge" />
                    </span>
                  ))
                )}
              </div>
            </div>

            {/* Trilha dos 11 setores + Tempos por fase */}
            {data.trajetoria && (
              <div className="rounded-2xl border border-white/10 bg-[#0B1020]/90 p-5 space-y-4 backdrop-blur-xl print:bg-white print:border-slate-300">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Layers className="h-4 w-4 text-cyan-400" />
                    <h2 className="text-sm font-bold text-white print:text-slate-900">
                      Trilha nos 11 Setores & Tempos por Fase
                    </h2>
                  </div>
                  {faseDurations.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {faseDurations.map((f) => (
                        <span
                          key={f.label}
                          className="rounded-md border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[10px] font-mono text-slate-300 print:text-slate-700"
                        >
                          {f.label}: <strong className="text-white print:text-slate-900">{f.value}d</strong>
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2.5">
                  {data.trajetoria.setores.map((setor) => {
                    const isSetor11Concluido =
                      setor.num === 11 &&
                      setor.status === 'ATUAL' &&
                      (prazo.isConcluido || Boolean(setor.evidencia));
                    const cls = isSetor11Concluido
                      ? 'border-emerald-400/60 bg-emerald-500/15 text-emerald-100'
                      : setor.status === 'ATUAL'
                        ? setor.num === 8
                          ? 'border-amber-400/60 bg-amber-500/15 text-amber-200'
                          : 'border-cyan-400/60 bg-cyan-500/15 text-cyan-100'
                        : setor.status === 'PERCORRIDO'
                          ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-200'
                          : setor.status === 'NAO_APLICAVEL'
                            ? 'border-dashed border-white/10 bg-white/[0.015] text-slate-500 opacity-60'
                            : 'border-white/10 bg-white/[0.03] text-slate-400';

                    return (
                      <div key={setor.num} className={`rounded-xl border p-2.5 text-xs ${cls}`}>
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-mono font-bold text-[10px]">SETOR {setor.num}</span>
                          {(setor.status === 'PERCORRIDO' || isSetor11Concluido) && (
                            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                          )}
                          {setor.status === 'ATUAL' && !isSetor11Concluido && (
                            <Clock className="h-3.5 w-3.5 text-cyan-300" />
                          )}
                        </div>
                        <div className="font-bold mt-1 truncate">{setor.label}</div>
                        <div className="text-[10px] opacity-80 mt-0.5 truncate">
                          {setor.evidencia
                            ? fmtDate(setor.evidencia)
                            : setor.status === 'PERCORRIDO' || isSetor11Concluido
                              ? 'Concluído'
                              : setor.status === 'NAO_APLICAVEL'
                                ? 'Não aplicável'
                                : 'Aguardando'}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Abas de detalhe */}
            <div className="rounded-2xl border border-white/10 bg-[#0B1020]/90 overflow-hidden backdrop-blur-xl print:bg-white print:border-slate-300">
              <div className="flex flex-wrap gap-1 border-b border-white/8 p-3 print:hidden">
                {(
                  [
                    ['tarefas', `Tarefas (${data.tarefas.length})`],
                    ['retornos', `Retornos & Qualidade (${data.retornos.length})`],
                    ['impressoes', `Impressões & CV (${data.impressoes.length + data.cartorioVirtual.length})`],
                    ['registral', `Mapa & REURB (${data.mapaRegistral.length + data.reurb.length})`],
                    ['bi', 'Nota / BI'],
                  ] as Array<[FichaTab, string]>
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => handleSelectTab(key)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                      tab === key
                        ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-500/40'
                        : 'text-slate-400 hover:text-white hover:bg-white/[0.05] border border-transparent'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="p-5">
                {tab === 'tarefas' && (
                  data.tarefas.length === 0 ? (
                    <p className="text-xs text-slate-400">Nenhuma tarefa registrada para este protocolo.</p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="text-[10px] font-mono uppercase text-slate-400 border-b border-white/10">
                          <tr>
                            <th className="py-2 pr-4">Tarefa</th>
                            <th className="py-2 pr-4">Setor</th>
                            <th className="py-2 pr-4">Responsável</th>
                            <th className="py-2 pr-4">Situação</th>
                            <th className="py-2">Data</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-white/5">
                          {data.tarefas.map((t, idx) => (
                            <tr key={`${t.tarefa}-${idx}`}>
                              <td className="py-2.5 pr-4 font-semibold text-white print:text-slate-900">{t.tarefa}</td>
                              <td className="py-2.5 pr-4 text-slate-400 font-mono">{t.setorNum ? `Setor ${t.setorNum}` : '—'}</td>
                              <td className="py-2.5 pr-4 text-slate-300 print:text-slate-700">{t.responsavel || '—'}</td>
                              <td className="py-2.5 pr-4">
                                <span className="rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[10px] font-bold">
                                  {t.situacao}
                                </span>
                              </td>
                              <td className="py-2.5 font-mono text-slate-400">{fmtDateTime(t.data)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )
                )}

                {tab === 'retornos' && (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs text-slate-400">Histórico de retornos e observações registradas.</span>
                      <Link
                        href="/bi/retornos"
                        className="inline-flex items-center gap-1 text-xs font-semibold text-cyan-300 hover:underline print:hidden"
                      >
                        Abrir Retornos <ArrowRight className="h-3 w-3" />
                      </Link>
                    </div>
                    {data.retornos.length === 0 ? (
                      <p className="text-xs text-slate-400">Nenhum retorno registrado para este protocolo.</p>
                    ) : (
                      <div className="space-y-2.5">
                        {data.retornos.map((ret) => (
                          <div key={ret.idAndamento} className="rounded-xl border border-amber-500/20 bg-amber-500/[0.04] p-3.5 text-xs space-y-1.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-2">
                                <span className="font-bold text-amber-200">{ret.tipoRetorno || 'Retorno'}</span>
                                {ret.classificacao && (
                                  <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-mono text-slate-200">
                                    {ret.classificacao}
                                  </span>
                                )}
                              </div>
                              <span className="font-mono text-slate-400">{fmtDateTime(ret.dataRetorno)}</span>
                            </div>
                            <div className="text-slate-300">
                              <span className="text-slate-400">Fluxo:</span> {ret.usuarioOrigem || '—'} → {ret.usuarioDestinoRetorno || '—'}
                            </div>
                            {ret.observacao && (
                              <p className="text-slate-200 bg-black/25 rounded-lg p-2 border border-white/5 whitespace-pre-wrap">
                                {ret.observacao}
                              </p>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {tab === 'impressoes' && (
                  <div className="space-y-6">
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between">
                        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300">
                          Impressões ({data.impressoes.length})
                        </h3>
                        <Link href="/controle-impressoes" className="text-xs text-cyan-300 hover:underline print:hidden">
                          Controle de Impressões →
                        </Link>
                      </div>
                      {data.impressoes.length === 0 ? (
                        <p className="text-xs text-slate-400">Nenhuma impressão registrada.</p>
                      ) : (
                        <div className="space-y-2">
                          {data.impressoes.map((imp) => (
                            <div key={imp.idAndamento} className="rounded-xl border border-white/10 bg-white/[0.02] p-3 text-xs flex flex-wrap items-center justify-between gap-2">
                              <div className="space-y-0.5">
                                <div className="font-bold text-white">
                                  {imp.tipoImpressao} · {imp.tipoAndamento || imp.siglaAndamento || 'Andamento'}
                                </div>
                                <div className="text-slate-400">
                                  Operador: {imp.operador || '—'}
                                  {imp.matriculaLv2 ? (
                                    <span className="ml-2 inline-flex items-center gap-1.5">
                                      · <FichaMatriculaLink numeroMatricula={imp.matriculaLv2} prefixo="Mat. " variante="dark" />
                                      <LinkMatriculaLv2 numeroMatricula={imp.matriculaLv2} prefixo="LV2 " variante="badge" />
                                    </span>
                                  ) : imp.numeroLivro ? (
                                    <span> · Livro: {imp.numeroLivro}</span>
                                  ) : null}
                                </div>
                              </div>
                              <span className="font-mono text-slate-400">{fmtDateTime(imp.dataImpressao)}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="space-y-2.5 border-t border-white/8 pt-4">
                      <div className="flex items-center justify-between">
                        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300">
                          Cartório Virtual ({data.cartorioVirtual.length})
                        </h3>
                        <Link href="/cartorio-virtual" className="text-xs text-cyan-300 hover:underline print:hidden">
                          Pedidos →
                        </Link>
                      </div>
                      {data.cartorioVirtual.length === 0 ? (
                        <p className="text-xs text-slate-400">Nenhum pedido de Cartório Virtual vinculado.</p>
                      ) : (
                        <div className="space-y-2">
                          {data.cartorioVirtual.map((cv) => (
                            <div key={cv.id} className="rounded-xl border border-white/10 bg-white/[0.02] p-3 text-xs space-y-1">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="font-bold text-white">
                                  Pedido {cv.numeroPedido} · {cv.origem} · {cv.especieSolicitada}
                                </span>
                                <span className="rounded bg-cyan-500/15 border border-cyan-500/25 px-2 py-0.5 text-[10px] font-mono text-cyan-200">
                                  {cv.estadoOperacional}
                                </span>
                              </div>
                              <div className="flex flex-wrap items-center gap-2 text-slate-400">
                                <span>Pedido em {fmtDate(cv.dataPedido)}</span>
                                {cv.matriculas.map((m) => (
                                  <FichaMatriculaLink key={m} numeroMatricula={m} prefixo="Mat. " variante="dark" />
                                ))}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {tab === 'registral' && (
                  <div className="space-y-6">
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between">
                        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300">
                          Mapa Registral ({data.mapaRegistral.length})
                        </h3>
                        <Link href="/mapa-registral" className="text-xs text-cyan-300 hover:underline print:hidden">
                          Abrir Mapa Registral →
                        </Link>
                      </div>
                      {data.mapaRegistral.length === 0 ? (
                        <p className="text-xs text-slate-400">Nenhum ato no Mapa Registral vinculado a este protocolo.</p>
                      ) : (
                        <div className="space-y-2">
                          {data.mapaRegistral.map((m) => (
                            <div key={m.id} className="rounded-xl border border-white/10 bg-white/[0.02] p-3 text-xs flex flex-wrap items-center justify-between gap-2">
                              <div className="space-y-0.5">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <FichaMatriculaLink numeroMatricula={m.matricula} prefixo="Mat. " variante="dark" />
                                  <span className="font-bold text-white">{m.natureza}</span>
                                  {m.atoTipo && <span className="text-slate-400">· {m.atoTipo} {m.numeroAto || ''}</span>}
                                </div>
                                <div className="text-slate-400">
                                  Comp. {String(m.competenciaMes).padStart(2, '0')}/{m.competenciaAno} · {m.status}
                                  {m.qtdErrosOnr > 0 ? ` · ${m.qtdErrosOnr} erro(s) ONR` : ''}
                                </div>
                              </div>
                              <Link
                                href={`/mapa-registral?ano=${m.competenciaAno}&mes=${m.competenciaMes}`}
                                className="text-cyan-300 hover:underline font-semibold print:hidden"
                              >
                                Ver competência →
                              </Link>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="space-y-2.5 border-t border-white/8 pt-4">
                      <div className="flex items-center justify-between">
                        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300">
                          REURB ({data.reurb.length})
                        </h3>
                        <Link href="/reurb" className="text-xs text-cyan-300 hover:underline print:hidden">
                          Abrir Central REURB →
                        </Link>
                      </div>
                      {data.reurb.length === 0 ? (
                        <p className="text-xs text-slate-400">Nenhum processo REURB vinculado a este protocolo.</p>
                      ) : (
                        <div className="space-y-2.5">
                          {data.reurb.map((r) => (
                            <div key={r.id} className="rounded-xl border border-white/10 bg-white/[0.02] p-3.5 text-xs space-y-2">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <Building2 className="h-3.5 w-3.5 text-indigo-400" />
                                  <span className="font-bold text-white">{r.empreendimento || `REURB ${r.protocolo}`}</span>
                                  <span className="rounded bg-indigo-500/15 border border-indigo-500/25 px-2 py-0.5 text-[10px] font-mono text-indigo-200">
                                    {r.modalidade}
                                  </span>
                                </div>
                                <span className="text-slate-400">{r.situacaoValidacao}</span>
                              </div>
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-slate-400">Matriz:</span>
                                <FichaMatriculaLink numeroMatricula={r.matricula} prefixo="Mat. " variante="dark" />
                                <LinkMatriculaLv2 numeroMatricula={r.matricula} prefixo="LV2 " variante="badge" />
                                {r.derivadas.length > 0 && (
                                  <span className="text-slate-400 ml-2">
                                    · {r.derivadas.length} derivada(s):
                                  </span>
                                )}
                                {r.derivadas.slice(0, 8).map((d) => (
                                  <FichaMatriculaLink key={d} numeroMatricula={d} variante="badge" />
                                ))}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {tab === 'bi' && (
                  !data.bi ? (
                    <p className="text-xs text-slate-400">Sem registro consolidado na base de BI para este protocolo.</p>
                  ) : (
                    <div className="space-y-4 text-xs">
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                        <div className="rounded-xl border border-white/10 bg-white/[0.02] p-3">
                          <div className="text-[10px] font-mono text-slate-400 uppercase">Situação</div>
                          <div
                            className={`font-bold mt-1 ${
                              prazo.isConcluido ? 'text-emerald-300' : 'text-white'
                            }`}
                          >
                            {prazo.isConcluido
                              ? 'Concluído · Sem atraso em aberto'
                              : data.bi.situacaoPrazo || '—'}
                          </div>
                        </div>
                        <div className="rounded-xl border border-white/10 bg-white/[0.02] p-3">
                          <div className="text-[10px] font-mono text-slate-400 uppercase">Dias Prometidos</div>
                          <div className="font-bold font-mono text-white mt-1">{data.bi.diasPrometidos ?? '—'}</div>
                        </div>
                        <div className="rounded-xl border border-white/10 bg-white/[0.02] p-3">
                          <div className="text-[10px] font-mono text-slate-400 uppercase">Dias Corridos</div>
                          <div className="font-bold font-mono text-white mt-1">{data.bi.diasCorridos ?? '—'}</div>
                        </div>
                        <div className="rounded-xl border border-white/10 bg-white/[0.02] p-3">
                          <div className="text-[10px] font-mono text-slate-400 uppercase">Último Andamento</div>
                          <div className="font-bold font-mono text-white mt-1">{fmtDate(data.bi.dtAndamento)}</div>
                        </div>
                      </div>
                      {data.bi.descAndamento && (
                        <div className="rounded-xl border border-white/10 bg-white/[0.02] p-3.5">
                          <div className="text-[10px] font-mono text-slate-400 uppercase mb-1">Descrição do Andamento</div>
                          <p className="text-slate-200">{data.bi.descAndamento}</p>
                        </div>
                      )}
                      {data.bi.textoNotaDevolucao && (
                        <div className="rounded-xl border border-amber-500/25 bg-amber-500/[0.05] p-3.5 space-y-1.5">
                          <div className="flex items-center gap-1.5 text-[10px] font-mono text-amber-300 uppercase">
                            <AlertTriangle className="h-3.5 w-3.5" />
                            Nota de Devolução
                          </div>
                          <p className="text-slate-100 whitespace-pre-wrap leading-relaxed">
                            {data.bi.textoNotaDevolucao}
                          </p>
                        </div>
                      )}
                    </div>
                  )
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
