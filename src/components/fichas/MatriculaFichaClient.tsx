'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  Building2,
  Check,
  CheckCircle2,
  Copy,
  Database,
  Eye,
  FileText,
  Loader2,
  MapPin,
  Printer,
  RefreshCw,
  Search,
  ShieldAlert,
  Users,
  X,
} from 'lucide-react';
import { PageHeader } from '@/components/ui/PageHeader';
import { EmptyState, KpiCard } from '@/components/ui/fiorix-kit';
import { FichaMatriculaLink, ProtocoloLink } from '@/components/ui/EntityLinks';
import { LinkMatriculaLv2 } from '@/components/cartorio-virtual/LinkMatriculaLv2';
import { abrirMatriculaLv2EmOutroMonitor } from '@/lib/documental/janelasDocumento';
import type { MatriculaFichaData } from '@/lib/fichas/matricula-service';
import type { StatusFrescorLv2Webri } from '@/lib/qualificacao-registral/lv2-hibrido-engine';
import { trackAdoptionEvent } from '@/lib/telemetry/client-beacon';

type MatriculaTab = 'acervo_lv2' | 'manifestacoes' | 'mapa' | 'reurb' | 'cv_impressoes';

function fmtDateTimeBr(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function fmtDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

export function MatriculaFichaClient({
  initialData,
  initialTab,
}: {
  initialData: MatriculaFichaData;
  initialTab?: string;
}) {
  const router = useRouter();
  const data = initialData;
  const [searchValue, setSearchValue] = useState('');
  const [copied, setCopied] = useState(false);
  const [ocrFiltro, setOcrFiltro] = useState('');
  const [verificandoWebri, setVerificandoWebri] = useState(false);
  const [erroWebri, setErroWebri] = useState<string | null>(null);
  const [statusWebriLive, setStatusWebriLive] = useState<{
    status: StatusFrescorLv2Webri;
    ultimoSeqAtoWebri: number | null;
    mensagem: string;
  } | null>(null);

  const reurbCount = data.reurbComoMatriz.length + data.reurbComoDerivada.length;
  const cvImpCount = data.cartorioVirtual.length + data.impressoes.length;
  const temVinculosOutros =
    data.manifestacoes.length > 0 ||
    data.mapaRegistral.length > 0 ||
    reurbCount > 0 ||
    cvImpCount > 0;

  const validTabs: MatriculaTab[] = [
    'acervo_lv2',
    'manifestacoes',
    'mapa',
    'reurb',
    'cv_impressoes',
  ];
  const defaultTab: MatriculaTab = validTabs.includes(initialTab as MatriculaTab)
    ? (initialTab as MatriculaTab)
    : data.manifestacoes.length > 0
      ? 'manifestacoes'
      : data.mapaRegistral.length > 0
        ? 'mapa'
        : reurbCount > 0
          ? 'reurb'
          : !temVinculosOutros && data.acervoLv2
            ? 'acervo_lv2'
            : data.acervoLv2
              ? 'acervo_lv2'
              : 'cv_impressoes';

  const [tab, setTab] = useState<MatriculaTab>(defaultTab);
  const trackedMatriculaRef = useRef<string | null>(null);

  useEffect(() => {
    setOcrFiltro('');
    setErroWebri(null);
    setStatusWebriLive(null);
  }, [data.matricula]);

  const conferirUltimoAtoAoVivoWebri = async () => {
    if (!data.acervoLv2 || verificandoWebri) return;
    setVerificandoWebri(true);
    setErroWebri(null);
    try {
      const ultimosAtosSiplania: Record<string, number | null> = {};
      if (data.acervoLv2.ultimoAtoSequencia !== null) {
        ultimosAtosSiplania[String(data.matricula)] = data.acervoLv2.ultimoAtoSequencia;
      }
      const res = await fetch('/api/qualificacao-registral/contraditorio-webri', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          numeroProtocolo: null,
          matriculas: [data.matricula],
          ultimosAtosSiplania,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || !body?.ok || !body?.contraditorioWebri) {
        setErroWebri(
          body?.error || 'Não foi possível conferir o último ato no WebRI neste momento.',
        );
        return;
      }
      const mats = Array.isArray(body.contraditorioWebri.matriculas)
        ? body.contraditorioWebri.matriculas
        : [];
      const matLive = mats.find(
        (m: { matricula?: number }) => Number(m?.matricula) === data.matricula,
      );
      const seqWebri =
        typeof matLive?.ultimoSeqAtoWebri === 'number' ? matLive.ultimoSeqAtoWebri : null;
      const seqBackup = data.acervoLv2.ultimoAtoSequencia;

      if (seqWebri !== null && seqBackup !== null && seqWebri > seqBackup) {
        setStatusWebriLive({
          status: 'NOVO_ATO_WEBRI',
          ultimoSeqAtoWebri: seqWebri,
          mensagem: `Ato mais recente no WebRI (seq. ${seqWebri}) acima do Backup OCR LV2 (seq. ${seqBackup}). Abra a imagem .KEN atualizada.`,
        });
      } else if (seqWebri !== null) {
        setStatusWebriLive({
          status: 'CONFERIDO_AO_VIVO',
          ultimoSeqAtoWebri: seqWebri,
          mensagem: `Conferido ao vivo no WebRI (seq. ${seqWebri}) — Backup OCR LV2 atualizado.`,
        });
      } else {
        setStatusWebriLive({
          status: 'SNAPSHOT_NOTURNO',
          ultimoSeqAtoWebri: null,
          mensagem: 'Consulta concluída, mas o WebRI não retornou sequência numérica de ato para esta matrícula.',
        });
      }
    } catch {
      setErroWebri('Erro de comunicação ao conferir o WebRI ao vivo.');
    } finally {
      setVerificandoWebri(false);
    }
  };

  useEffect(() => {
    const key = String(data.matricula);
    if (trackedMatriculaRef.current === key) return;
    trackedMatriculaRef.current = key;
    trackAdoptionEvent('ficha_matricula_open');
  }, [data.matricula]);

  const handleSelectTab = (next: MatriculaTab) => {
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
    router.push(`/matricula/${encodeURIComponent(digits)}`);
  };

  const handleCopyLink = async () => {
    try {
      const url = typeof window !== 'undefined' ? window.location.href : `/matricula/${data.matricula}`;
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#070A12] text-white relative overflow-hidden pb-16 print:bg-white print:text-slate-950 print:pb-4">
      <div className="pointer-events-none absolute inset-0 print:hidden">
        <div className="absolute -top-32 left-1/2 h-72 w-[48rem] -translate-x-1/2 rounded-full bg-gradient-to-r from-indigo-500/10 via-cyan-500/8 to-emerald-500/8 blur-3xl" />
        <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/10 to-transparent" />
      </div>

      <div className="relative mx-auto max-w-[1600px] p-4 md:p-6 lg:p-8 space-y-6">
        <PageHeader
          accentClassName="text-cyan-400"
          sectionLabel="GESTÃO DOCUMENTAL"
          currentLabel={`MATRÍCULA Nº ${data.matricula}`}
        />

        {/* Barra de Pesquisa em Destaque */}
        <div className="rounded-2xl border border-cyan-400/35 bg-gradient-to-r from-[#0F172A] via-[#111C33] to-[#0F172A] p-3.5 shadow-lg shadow-cyan-950/30 print:hidden">
          <form onSubmit={handleSearchSubmit} className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2 shrink-0">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-cyan-400/40 bg-cyan-500/15 text-cyan-300">
                <Search className="h-4 w-4" />
              </div>
              <span className="text-xs font-bold uppercase tracking-wider text-cyan-100">
                Consultar outra matrícula
              </span>
            </div>

            <div className="relative flex-1 min-w-[220px]">
              <Search className="h-4 w-4 text-cyan-300 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                inputMode="numeric"
                value={searchValue}
                onChange={(e) => setSearchValue(e.target.value)}
                placeholder="Digite o nº da matrícula e pressione Enter..."
                aria-label="Consultar outra matrícula"
                className="h-10 w-full rounded-xl border border-cyan-400/45 bg-[#070B16] pl-9 pr-9 text-sm font-mono text-white placeholder:text-slate-400 focus:outline-none focus:border-cyan-300 focus:ring-2 focus:ring-cyan-400/30 transition"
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
              className="inline-flex h-10 items-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 px-4 text-xs font-bold text-white shadow-md shadow-cyan-900/40 hover:from-cyan-400 hover:to-blue-500 transition cursor-pointer shrink-0"
            >
              <Search className="h-3.5 w-3.5" />
              Buscar Matrícula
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
              <Building2 className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-black tracking-tight text-white truncate">
                Ficha Unificada da Matrícula nº {data.matricula}
              </h1>
              <p className="text-[11px] text-slate-400 truncate">
                Manifestações, atos do Mapa Registral, REURB (matriz/derivadas), certidões, impressões e protocolos vinculados
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => abrirMatriculaLv2EmOutroMonitor(String(data.matricula))}
              className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-500/35 bg-cyan-500/15 px-3 py-1.5 text-xs font-bold text-cyan-200 hover:bg-cyan-500/25 transition cursor-pointer"
            >
              <Eye className="h-3.5 w-3.5" />
              Abrir Imagem (LV2)
            </button>
            <Link
              href={`/gestao-documental/pesquisa?matricula=${encodeURIComponent(String(data.matricula))}`}
              className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-500/30 bg-indigo-500/15 px-3 py-1.5 text-xs font-semibold text-indigo-200 hover:bg-indigo-500/25 transition"
            >
              <Search className="h-3.5 w-3.5" />
              Pesquisa Registral
            </Link>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-white/[0.08] transition cursor-pointer"
            >
              <Printer className="h-3.5 w-3.5" />
              Imprimir
            </button>
            <button
              type="button"
              onClick={() => void handleCopyLink()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-white/[0.08] transition cursor-pointer"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? 'Copiado' : 'Copiar Link'}
            </button>
          </div>
        </div>

        {/* Hero consolidado com contadores e protocolos vinculados */}
        <div className="rounded-2xl border border-white/10 bg-[#0B1020]/90 p-5 space-y-4 backdrop-blur-xl print:bg-white print:border-slate-300">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            <KpiCard
              title="Acervo LV2 (OCR)"
              value={data.acervoLv2 ? `${data.acervoLv2.qtdPaginas} pág.` : '—'}
              active={tab === 'acervo_lv2'}
              onClick={() => handleSelectTab('acervo_lv2')}
              hint="Ver aba Acervo LV2 · OCR"
            />
            <KpiCard
              title="Manifestações"
              value={data.manifestacoes.length}
              active={tab === 'manifestacoes'}
              onClick={() => handleSelectTab('manifestacoes')}
              hint="Ver aba Manifestações"
            />
            <KpiCard
              title="Mapa Registral"
              value={data.mapaRegistral.length}
              active={tab === 'mapa'}
              onClick={() => handleSelectTab('mapa')}
              hint="Ver aba Mapa Registral"
            />
            <KpiCard
              title="REURB"
              value={reurbCount}
              active={tab === 'reurb'}
              onClick={() => handleSelectTab('reurb')}
              hint="Ver aba REURB"
            />
            <KpiCard
              title="Cartório Virtual"
              value={data.cartorioVirtual.length}
              active={tab === 'cv_impressoes'}
              onClick={() => handleSelectTab('cv_impressoes')}
              hint="Ver aba Cartório Virtual & Impressões"
            />
            <KpiCard
              title="Impressões"
              value={data.impressoes.length}
              active={tab === 'cv_impressoes'}
              onClick={() => handleSelectTab('cv_impressoes')}
              hint="Ver aba Cartório Virtual & Impressões"
            />
          </div>

          <div className="border-t border-white/8 pt-3.5 flex flex-wrap items-center gap-2">
            <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400 mr-1">
              Protocolos vinculados:
            </span>
            {data.protocolosVinculados.length === 0 ? (
              <span className="text-xs text-slate-500">
                Nenhum protocolo vinculado localizado nas tabelas sincronizadas do FIORIX.
              </span>
            ) : (
              data.protocolosVinculados.map((prot) => (
                <span
                  key={prot}
                  className="inline-flex items-center rounded-lg border border-amber-500/25 bg-amber-500/10 px-2.5 py-1 text-xs"
                >
                  <ProtocoloLink protocolo={prot} prefixo="Prot. " variante="amber" showIcon />
                </span>
              ))
            )}
          </div>
        </div>

        {!data.found && (
          <EmptyState
            icon={Building2}
            title={`Sem vínculos locais registrados para a Matrícula ${data.matricula}`}
            description="Você ainda pode abrir a imagem digitalizada do Livro 2 ou consultar o indicador real/pessoal diretamente na Pesquisa Registral integrada (WEBRI + SiplanIA)."
          />
        )}

        {/* Abas de registros */}
        <div className="rounded-2xl border border-white/10 bg-[#0B1020]/90 overflow-hidden backdrop-blur-xl print:bg-white print:border-slate-300">
          <div className="flex flex-wrap gap-1 border-b border-white/8 p-3 print:hidden">
            {(
              [
                ['acervo_lv2', `Acervo LV2 · OCR${data.acervoLv2 ? ` (${data.acervoLv2.qtdPaginas})` : ''}`],
                ['manifestacoes', `Manifestações (${data.manifestacoes.length})`],
                ['mapa', `Mapa Registral (${data.mapaRegistral.length})`],
                ['reurb', `REURB (${reurbCount})`],
                ['cv_impressoes', `Cartório Virtual & Impressões (${cvImpCount})`],
              ] as Array<[MatriculaTab, string]>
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
            {tab === 'acervo_lv2' && (() => {
              const lv2 = data.acervoLv2;
              if (!lv2) {
                return (
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-5 text-xs text-slate-700 dark:border-white/10 dark:bg-white/[0.02] dark:text-slate-300 space-y-3">
                    <div className="font-semibold text-slate-900 dark:text-white">
                      Matrícula ainda não disponível no Backup OCR LV2
                    </div>
                    <p>
                      A imagem digitalizada oficial continua disponível diretamente no servidor do Livro 2.
                    </p>
                    <button
                      type="button"
                      onClick={() => abrirMatriculaLv2EmOutroMonitor(String(data.matricula))}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-cyan-400/50 bg-cyan-50 px-3 py-1.5 text-xs font-bold text-cyan-800 hover:bg-cyan-100 dark:border-cyan-500/35 dark:bg-cyan-500/15 dark:text-cyan-200 dark:hover:bg-cyan-500/25"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      <span>Abrir Imagem (LV2)</span>
                    </button>
                  </div>
                );
              }

              const termo = ocrFiltro.trim().toLowerCase();
              const paginasFiltradas = termo
                ? lv2.paginas.filter((p) => p.texto.toLowerCase().includes(termo))
                : lv2.paginas;

              return (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/90 p-3.5 text-xs dark:border-white/10 dark:bg-white/[0.03]">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1 rounded-full border border-cyan-300 bg-cyan-50 px-2.5 py-0.5 font-bold text-cyan-800 dark:border-cyan-500/40 dark:bg-cyan-500/15 dark:text-cyan-200">
                        <Database className="h-3 w-3" />
                        Backup OCR LV2 · {lv2.qtdPaginas} pág.
                      </span>
                      <span className="rounded-full border border-slate-300 bg-white px-2.5 py-0.5 font-mono text-[11px] font-semibold text-slate-700 dark:border-white/15 dark:bg-white/5 dark:text-slate-200">
                        Último ato: {lv2.ultimoAtoNumeroTipo || (lv2.ultimoAtoSequencia !== null ? `seq. ${lv2.ultimoAtoSequencia}` : 'não detectado')}
                      </span>
                      <span className="text-[11px] text-slate-600 dark:text-slate-400">
                        Snapshot: {fmtDateTimeBr(lv2.atualizadoEm)}
                      </span>
                    </div>

                    <button
                      type="button"
                      disabled={verificandoWebri}
                      onClick={() => void conferirUltimoAtoAoVivoWebri()}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-indigo-300 bg-indigo-50 px-3 py-1.5 text-[11px] font-bold text-indigo-800 transition hover:bg-indigo-100 disabled:opacity-60 dark:border-indigo-500/40 dark:bg-indigo-500/15 dark:text-indigo-200 dark:hover:bg-indigo-500/25 print:hidden"
                    >
                      {verificandoWebri ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <RefreshCw className="h-3.5 w-3.5" />
                      )}
                      <span>Conferir último ato ao vivo (WebRI)</span>
                    </button>
                  </div>

                  {statusWebriLive && (
                    <div
                      className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2 text-xs font-medium ${
                        statusWebriLive.status === 'CONFERIDO_AO_VIVO'
                          ? 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-500/35 dark:bg-emerald-500/15 dark:text-emerald-200'
                          : statusWebriLive.status === 'NOVO_ATO_WEBRI'
                            ? 'border-rose-300 bg-rose-50 text-rose-900 dark:border-rose-500/35 dark:bg-rose-500/15 dark:text-rose-200'
                            : 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-500/35 dark:bg-amber-500/15 dark:text-amber-200'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        {statusWebriLive.status === 'CONFERIDO_AO_VIVO' ? (
                          <CheckCircle2 className="h-4 w-4 shrink-0" />
                        ) : (
                          <AlertTriangle className="h-4 w-4 shrink-0" />
                        )}
                        <span>{statusWebriLive.mensagem}</span>
                      </div>
                      {statusWebriLive.status === 'NOVO_ATO_WEBRI' && (
                        <button
                          type="button"
                          onClick={() => abrirMatriculaLv2EmOutroMonitor(String(data.matricula))}
                          className="cursor-pointer rounded-md border border-rose-400/60 bg-white px-2.5 py-1 text-[11px] font-bold text-rose-800 hover:bg-rose-100 dark:bg-rose-950/50 dark:text-rose-200"
                        >
                          Abrir Imagem .KEN
                        </button>
                      )}
                    </div>
                  )}

                  {erroWebri && (
                    <div className="rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs text-amber-900 dark:border-amber-500/35 dark:bg-amber-500/10 dark:text-amber-200">
                      {erroWebri}
                    </div>
                  )}

                  <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
                    <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-3.5 text-xs dark:border-white/10 dark:bg-white/[0.02]">
                      <div className="flex items-center gap-1.5 font-bold text-slate-900 dark:text-white">
                        <Users className="h-3.5 w-3.5 text-cyan-600 dark:text-cyan-400" />
                        <span>Titulares ({lv2.titulares.length})</span>
                      </div>
                      {lv2.titulares.length === 0 ? (
                        <p className="text-slate-500 dark:text-slate-400">
                          Nenhum titular estruturado automaticamente no OCR.
                        </p>
                      ) : (
                        <ul className="space-y-1.5">
                          {lv2.titulares.map((t, idx) => (
                            <li
                              key={`${t.nome ?? 't'}-${idx}`}
                              className="rounded-lg border border-slate-100 bg-slate-50 px-2.5 py-1.5 dark:border-white/10 dark:bg-white/[0.03]"
                            >
                              <div className="font-semibold text-slate-900 dark:text-white">
                                {t.nome || 'Titular sem nome'}
                              </div>
                              <div className="text-[11px] text-slate-600 dark:text-slate-400">
                                {t.documento ? `${t.tipoDocumento || 'Doc'}: ${t.documento}` : 'Documento não identificado'}
                                {t.percentual ? ` · ${t.percentual}` : ''}
                              </div>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>

                    <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-3.5 text-xs dark:border-white/10 dark:bg-white/[0.02]">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 font-bold text-slate-900 dark:text-white">
                          <ShieldAlert className="h-3.5 w-3.5 text-rose-600 dark:text-rose-400" />
                          <span>Ônus / Indisp. Ativas ({lv2.indisponibilidadesAtivas.length})</span>
                        </span>
                        {lv2.indisponibilidadesBaixadasCount > 0 && (
                          <span className="text-[10.5px] text-slate-500 dark:text-slate-400">
                            {lv2.indisponibilidadesBaixadasCount} baixada(s)
                          </span>
                        )}
                      </div>
                      {lv2.indisponibilidadesAtivas.length === 0 ? (
                        <p className="text-emerald-700 dark:text-emerald-300">
                          Nenhuma indisponibilidade ou ônus ativo identificado no OCR.
                        </p>
                      ) : (
                        <ul className="space-y-1.5">
                          {lv2.indisponibilidadesAtivas.map((ind, idx) => (
                            <li
                              key={`${ind.atoReferencia ?? 'i'}-${idx}`}
                              className="rounded-lg border border-rose-200 bg-rose-50/70 px-2.5 py-1.5 text-rose-950 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-100"
                            >
                              <div className="font-semibold">
                                {ind.tipo || ind.categoria || 'Ônus'}
                                {ind.atoReferencia ? ` · ${ind.atoReferencia}` : ''}
                              </div>
                              {ind.descricao && (
                                <div className="mt-0.5 line-clamp-3 text-[11px] opacity-90">
                                  {ind.descricao}
                                </div>
                              )}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>

                    <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-3.5 text-xs dark:border-white/10 dark:bg-white/[0.02]">
                      <div className="flex items-center gap-1.5 font-bold text-slate-900 dark:text-white">
                        <Building2 className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
                        <span>Filiações ({lv2.filiacoes.length})</span>
                      </div>
                      {lv2.filiacoes.length === 0 ? (
                        <p className="text-slate-500 dark:text-slate-400">
                          Nenhuma filiação registrada no snapshot do acervo.
                        </p>
                      ) : (
                        <ul className="space-y-1.5">
                          {lv2.filiacoes.map((f, idx) => (
                            <li
                              key={`${f.matriculaVinculoNumero ?? 'f'}-${idx}`}
                              className="rounded-lg border border-slate-100 bg-slate-50 px-2.5 py-1.5 dark:border-white/10 dark:bg-white/[0.03]"
                            >
                              <div className="flex flex-wrap items-center gap-1.5 font-semibold text-slate-900 dark:text-white">
                                <span>{f.tipo || 'Vínculo'}</span>
                                {f.matriculaVinculoNumero && f.ehMatricula ? (
                                  <FichaMatriculaLink
                                    numeroMatricula={f.matriculaVinculoNumero}
                                    prefixo="Mat. "
                                    variante="dark"
                                  />
                                ) : null}
                              </div>
                              {f.descricao && (
                                <div className="text-[11px] text-slate-600 dark:text-slate-400">
                                  {f.descricao}
                                </div>
                              )}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </div>

                  <div className="space-y-2.5 rounded-xl border border-slate-200 bg-white p-3.5 text-xs dark:border-white/10 dark:bg-white/[0.02]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-slate-900 dark:text-white">
                        Texto OCR por página ({paginasFiltradas.length} de {lv2.paginas.length})
                      </span>
                      <div className="relative w-full sm:w-72 print:hidden">
                        <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                        <input
                          type="text"
                          value={ocrFiltro}
                          onChange={(e) => setOcrFiltro(e.target.value)}
                          placeholder="Filtrar termo nas páginas OCR..."
                          className="h-8 w-full rounded-lg border border-slate-200 bg-slate-50 pl-8 pr-7 text-[11px] text-slate-900 placeholder:text-slate-400 focus:border-cyan-500 focus:outline-none dark:border-white/10 dark:bg-white/5 dark:text-white"
                        />
                        {ocrFiltro && (
                          <button
                            type="button"
                            onClick={() => setOcrFiltro('')}
                            aria-label="Limpar filtro OCR"
                            className="absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer text-slate-400 hover:text-slate-700 dark:hover:text-white"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    </div>

                    {paginasFiltradas.length === 0 ? (
                      <p className="text-slate-500 dark:text-slate-400">
                        Nenhuma página OCR contém o termo pesquisado.
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {paginasFiltradas.map((pg) => (
                          <details
                            key={pg.pagina}
                            open={paginasFiltradas.length <= 2 || Boolean(termo)}
                            className="rounded-lg border border-slate-200 bg-slate-50/70 dark:border-white/10 dark:bg-white/[0.02]"
                          >
                            <summary className="cursor-pointer select-none px-3 py-2 font-semibold text-slate-800 dark:text-slate-200">
                              Página {pg.pagina} ({pg.texto.length} caracteres)
                            </summary>
                            <pre className="max-h-72 overflow-y-auto whitespace-pre-wrap border-t border-slate-200 p-3 font-serif text-[12px] leading-relaxed text-slate-900 dark:border-white/10 dark:text-slate-100">
                              {pg.texto || '(Página sem texto OCR)'}
                            </pre>
                          </details>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              );
            })()}

            {tab === 'manifestacoes' && (
              data.manifestacoes.length === 0 ? (
                <p className="text-xs text-slate-400">Nenhuma manifestação encontrada para esta matrícula.</p>
              ) : (
                <div className="space-y-2.5">
                  {data.manifestacoes.map((m) => (
                    <div key={m.id} className="rounded-xl border border-white/10 bg-white/[0.02] p-3.5 text-xs flex flex-wrap items-center justify-between gap-3">
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2 flex-wrap">
                          <FileText className="h-3.5 w-3.5 text-cyan-400" />
                          <span className="font-bold text-white">
                            {m.requerente || `Ficha ${m.fichaId}`}
                          </span>
                          <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-mono text-slate-200">
                            {m.status} · v{m.versao}
                          </span>
                        </div>
                        <div className="text-slate-400">
                          Processo: {m.numeroProcesso || '—'} · Escrevente: {m.escrevente || '—'} · Atualizado em {fmtDate(m.updatedAt)}
                        </div>
                      </div>
                      <Link
                        href={m.status === 'finalizada' ? '/gestao-documental/arquivo' : '/gestao-documental/conferencia'}
                        className="text-cyan-300 hover:underline font-semibold print:hidden"
                      >
                        Abrir módulo →
                      </Link>
                    </div>
                  ))}
                </div>
              )
            )}

            {tab === 'mapa' && (
              data.mapaRegistral.length === 0 ? (
                <p className="text-xs text-slate-400">Nenhum ato no Mapa Registral encontrado para esta matrícula.</p>
              ) : (
                <div className="space-y-2.5">
                  {data.mapaRegistral.map((m) => (
                    <div key={m.id} className="rounded-xl border border-white/10 bg-white/[0.02] p-3.5 text-xs flex flex-wrap items-center justify-between gap-3">
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2 flex-wrap">
                          <MapPin className="h-3.5 w-3.5 text-emerald-400" />
                          <span className="font-bold text-white">{m.natureza}</span>
                          {m.atoTipo && <span className="text-slate-300">{m.atoTipo} {m.numeroAto || ''}</span>}
                          <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-mono text-slate-200">
                            {m.status}
                          </span>
                        </div>
                        <div className="text-slate-400 flex flex-wrap items-center gap-2">
                          <span>Comp. {String(m.competenciaMes).padStart(2, '0')}/{m.competenciaAno}</span>
                          {m.cnm && <span className="font-mono">· CNM: {m.cnm}</span>}
                          {m.sicarEstadualDetectado && <span className="font-mono">· CAR: {m.sicarEstadualDetectado}</span>}
                          {m.protocoloPrenotacao && (
                            <span className="inline-flex items-center gap-1">
                              · <ProtocoloLink protocolo={m.protocoloPrenotacao} prefixo="Prot. " variante="amber" />
                            </span>
                          )}
                        </div>
                      </div>
                      <Link
                        href={`/mapa-registral?ano=${m.competenciaAno}&mes=${m.competenciaMes}`}
                        className="text-cyan-300 hover:underline font-semibold print:hidden"
                      >
                        Abrir competência →
                      </Link>
                    </div>
                  ))}
                </div>
              )
            )}

            {tab === 'reurb' && (
              reurbCount === 0 ? (
                <p className="text-xs text-slate-400">Nenhum vínculo REURB encontrado para esta matrícula.</p>
              ) : (
                <div className="space-y-5">
                  {data.reurbComoMatriz.length > 0 && (
                    <div className="space-y-2.5">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-indigo-300">
                        Como Matrícula Matriz ({data.reurbComoMatriz.length})
                      </h3>
                      {data.reurbComoMatriz.map((r) => (
                        <div key={r.id} className="rounded-xl border border-indigo-500/25 bg-indigo-500/[0.04] p-3.5 text-xs space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-bold text-white">{r.empreendimento || `REURB ${r.protocolo}`}</span>
                              <span className="rounded bg-indigo-500/20 px-1.5 py-0.5 text-[10px] font-mono text-indigo-200">
                                {r.modalidade} · {r.situacaoValidacao}
                              </span>
                            </div>
                            <ProtocoloLink protocolo={r.prenotacao || r.protocolo} prefixo="Prot. " variante="amber" showIcon />
                          </div>
                          {r.derivadas.length > 0 && (
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-slate-400 mr-1">{r.derivadas.length} derivada(s):</span>
                              {r.derivadas.map((d) => (
                                <span key={d.matriculaDerivada} className="inline-flex items-center gap-1 rounded border border-white/10 bg-white/[0.04] px-1.5 py-0.5">
                                  <FichaMatriculaLink numeroMatricula={d.matriculaDerivada} variante="dark" />
                                  <LinkMatriculaLv2 numeroMatricula={d.matriculaDerivada} prefixo="LV2" variante="badge" />
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  {data.reurbComoDerivada.length > 0 && (
                    <div className="space-y-2.5">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-cyan-300">
                        Como Matrícula Derivada ({data.reurbComoDerivada.length})
                      </h3>
                      {data.reurbComoDerivada.map((d) => (
                        <div key={d.id} className="rounded-xl border border-cyan-500/25 bg-cyan-500/[0.04] p-3.5 text-xs flex flex-wrap items-center justify-between gap-2">
                          <div className="space-y-0.5">
                            <div className="font-bold text-white">
                              {d.empreendimento || `REURB ${d.protocolo}`} · {d.categoriaArea}
                            </div>
                            <div className="text-slate-400 flex items-center gap-2 flex-wrap">
                              <span>Matriz:</span>
                              <FichaMatriculaLink numeroMatricula={d.matrizMatricula} prefixo="Mat. " variante="dark" />
                              <LinkMatriculaLv2 numeroMatricula={d.matrizMatricula} prefixo="LV2 " variante="badge" />
                              <span>· Abertura: {fmtDate(d.dataAbertura)}</span>
                            </div>
                          </div>
                          <ProtocoloLink protocolo={d.prenotacao || d.protocolo} prefixo="Prot. " variante="amber" showIcon />
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )
            )}

            {tab === 'cv_impressoes' && (
              <div className="space-y-6">
                <div className="space-y-2.5">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300">
                    Pedidos de Certidão — Cartório Virtual ({data.cartorioVirtual.length})
                  </h3>
                  {data.cartorioVirtual.length === 0 ? (
                    <p className="text-xs text-slate-400">Nenhum pedido de certidão encontrado.</p>
                  ) : (
                    <div className="space-y-2">
                      {data.cartorioVirtual.map((cv) => (
                        <div key={cv.itemId} className="rounded-xl border border-white/10 bg-white/[0.02] p-3 text-xs flex flex-wrap items-center justify-between gap-2">
                          <div className="space-y-0.5">
                            <div className="font-bold text-white">
                              Pedido {cv.numeroPedido} · {cv.origem} · {cv.especieSolicitada}
                            </div>
                            <div className="text-slate-400 flex items-center gap-2 flex-wrap">
                              <span>{cv.naturezaDescricao}</span>
                              <span>· {fmtDate(cv.dataPedido)}</span>
                              {cv.prenotacaoVinculada && (
                                <ProtocoloLink protocolo={cv.prenotacaoVinculada} prefixo="Prot. " variante="amber" />
                              )}
                            </div>
                          </div>
                          <span className="rounded bg-cyan-500/15 border border-cyan-500/25 px-2 py-0.5 text-[10px] font-mono text-cyan-200">
                            {cv.estadoOperacional}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="space-y-2.5 border-t border-white/8 pt-4">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300">
                    Impressões Registradas ({data.impressoes.length})
                  </h3>
                  {data.impressoes.length === 0 ? (
                    <p className="text-xs text-slate-400">Nenhuma impressão registrada para esta matrícula.</p>
                  ) : (
                    <div className="space-y-2">
                      {data.impressoes.map((imp) => (
                        <div key={imp.idAndamento} className="rounded-xl border border-white/10 bg-white/[0.02] p-3 text-xs flex flex-wrap items-center justify-between gap-2">
                          <div className="space-y-0.5">
                            <div className="font-bold text-white">
                              {imp.tipoImpressao} · {imp.tipoAndamento || 'Andamento'}
                            </div>
                            <div className="text-slate-400 flex items-center gap-2 flex-wrap">
                              <ProtocoloLink protocolo={imp.numeroPrenotacao} prefixo="Prot. " variante="amber" />
                              <span>· Operador: {imp.operador || '—'}</span>
                            </div>
                          </div>
                          <span className="font-mono text-slate-400">{fmtDate(imp.dataImpressao)}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
