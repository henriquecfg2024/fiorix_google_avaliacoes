'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  ExternalLink,
  FileText,
  Layers,
  Loader2,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type {
  QualificacaoDocumentoDTO,
  QualificacaoDossieDTO,
  QualificacaoPaginaOcrDTO,
  QualificacaoProcessoFilaDTO,
} from '@/lib/qualificacao-registral/connector-bridge';
import type { QualificacaoRadarNormaDTO } from '@/lib/qualificacao-registral/radar-bridge';

interface MesaQualificacaoClientProps {
  tenantNome: string;
  papelSistema: string;
  papelRegistral: string;
  canHomologarGate: boolean;
  normasIniciais: QualificacaoRadarNormaDTO[];
}

type ViewTab = 'fila' | 'estudio' | 'radar';
type CopilotTab = 'contraditorio' | 'exame' | 'atos' | 'avisos';

function formatDateBr(raw: string | null | undefined): string {
  if (!raw) return '—';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return raw.slice(0, 10);
  return d.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });
}

function formatDateTimeBr(raw: string | null | undefined): string {
  if (!raw) return '—';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return raw;
  return d.toLocaleString('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function statusPillClasses(status: string | null | undefined): string {
  const s = String(status || '').toUpperCase();
  if (s.includes('OK') || s.includes('CONCLU') || s.includes('APTO') || s.includes('VALIDAD') || s.includes('VIGENTE')) {
    return 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300';
  }
  if (s.includes('ERRO') || s.includes('FALHA') || s.includes('IMPED') || s.includes('VERMELH')) {
    return 'border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300';
  }
  return 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300';
}

export function MesaQualificacaoClient({
  tenantNome,
  papelSistema,
  papelRegistral,
  canHomologarGate,
  normasIniciais,
}: MesaQualificacaoClientProps) {
  const [view, setView] = useState<ViewTab>('fila');
  const [copilotTab, setCopilotTab] = useState<CopilotTab>('contraditorio');

  // Fila
  const [fila, setFila] = useState<QualificacaoProcessoFilaDTO[]>([]);
  const [normas, setNormas] = useState<QualificacaoRadarNormaDTO[]>(normasIniciais);
  const [loadingFila, setLoadingFila] = useState(false);
  const [connectorOnline, setConnectorOnline] = useState<boolean | null>(null);
  const [avisoFila, setAvisoFila] = useState<string | null>(null);
  const [coletadoEm, setColetadoEm] = useState<string | null>(null);
  const [apenasAbertos, setApenasAbertos] = useState(true);
  const [searchProtocolo, setSearchProtocolo] = useState('');

  // Estúdio / Dossiê
  const [dossie, setDossie] = useState<QualificacaoDossieDTO | null>(null);
  const [loadingDossie, setLoadingDossie] = useState(false);
  const [erroDossie, setErroDossie] = useState<string | null>(null);
  const [selectedDocId, setSelectedDocId] = useState<number | null>(null);
  const [ocrPages, setOcrPages] = useState<QualificacaoPaginaOcrDTO[]>([]);
  const [loadingOcr, setLoadingOcr] = useState(false);
  const [erroOcr, setErroOcr] = useState<string | null>(null);
  const [pdfPageIdx, setPdfPageIdx] = useState(0);
  const [pdfZoom, setPdfZoom] = useState(100);
  const [ocrQuery, setOcrQuery] = useState('');
  const [onusTab, setOnusTab] = useState<'ativas' | 'baixadas'>('ativas');
  const [contraditorioLiveOk, setContraditorioLiveOk] = useState(false);

  const carregarFila = useCallback(async (protFilter?: string) => {
    setLoadingFila(true);
    setAvisoFila(null);
    try {
      const qs = new URLSearchParams();
      qs.set('limit', '40');
      if (apenasAbertos) qs.set('apenasAbertos', '1');
      const term = (protFilter ?? searchProtocolo).trim();
      if (term) qs.set('searchProtocolo', term);

      const res = await fetch(`/api/qualificacao-registral/fila?${qs.toString()}`, {
        cache: 'no-store',
      });
      const body = await res.json();
      if (!res.ok) {
        setConnectorOnline(false);
        setAvisoFila(body?.error || 'Falha ao consultar a fila de Qualificação Registral.');
        return;
      }
      setConnectorOnline(Boolean(body.connectorOnline));
      setFila(Array.isArray(body.fila) ? body.fila : []);
      if (Array.isArray(body.normas)) setNormas(body.normas);
      setColetadoEm(body.coletadoEm || null);
      if (body.aviso) setAvisoFila(String(body.aviso));
    } catch {
      setConnectorOnline(false);
      setAvisoFila('Não foi possível conectar à API de Qualificação Registral.');
    } finally {
      setLoadingFila(false);
    }
  }, [apenasAbertos, searchProtocolo]);

  useEffect(() => {
    void carregarFila('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apenasAbertos]);

  const carregarOcrDocumento = useCallback(async (doc: QualificacaoDocumentoDTO) => {
    setSelectedDocId(doc.id);
    setPdfPageIdx(0);
    setOcrPages([]);
    setErroOcr(null);
    if (doc.qtdPaginasOcr <= 0) return;

    setLoadingOcr(true);
    try {
      const res = await fetch(
        `/api/qualificacao-registral/documento-ocr?recepcaoDocumentoId=${doc.id}&paginaInicial=1&limitePaginas=20`,
        { cache: 'no-store' },
      );
      const body = await res.json();
      if (!res.ok || !body.ok) {
        setErroOcr(body?.error || 'Falha ao carregar OCR do documento.');
        return;
      }
      setOcrPages(Array.isArray(body.paginas) ? body.paginas : []);
    } catch {
      setErroOcr('Falha de comunicação ao carregar páginas OCR.');
    } finally {
      setLoadingOcr(false);
    }
  }, []);

  const abrirDossie = useCallback(
    async (item: QualificacaoProcessoFilaDTO) => {
      setView('estudio');
      setDossie(null);
      setErroDossie(null);
      setSelectedDocId(null);
      setOcrPages([]);
      setErroOcr(null);
      setContraditorioLiveOk(false);
      setLoadingDossie(true);
      try {
        const res = await fetch(
          `/api/qualificacao-registral/dossie?recepcaoProcessoId=${item.id}`,
          { cache: 'no-store' },
        );
        const body = await res.json();
        if (!res.ok || !body.ok || !body.dossie) {
          setErroDossie(body?.error || 'Dossiê não disponível no SiplanIA.');
          return;
        }
        const loaded = body.dossie as QualificacaoDossieDTO;
        setDossie(loaded);
        if (loaded.documentos.length > 0) {
          void carregarOcrDocumento(loaded.documentos[0]);
        }
      } catch {
        setErroDossie('Erro de comunicação ao buscar dossiê no SiplanIA.');
      } finally {
        setLoadingDossie(false);
      }
    },
    [carregarOcrDocumento],
  );

  const activePage = ocrPages[pdfPageIdx] ?? null;

  const totalIndispAtivas = useMemo(
    () =>
      dossie?.matriculas.reduce((acc, m) => acc + m.indisponibilidadesAtivas.length, 0) ?? 0,
    [dossie],
  );

  const totalIndispBaixadas = useMemo(
    () =>
      dossie?.matriculas.reduce((acc, m) => acc + m.indisponibilidadesBaixadas.length, 0) ?? 0,
    [dossie],
  );

  const highlightedText = useMemo(() => {
    const raw = activePage?.textoPagina || '';
    const q = ocrQuery.trim();
    if (!q || !raw) return raw;
    const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const parts = raw.split(new RegExp(`(${escaped})`, 'gi'));
    return parts.map((part, idx) =>
      part.toLowerCase() === q.toLowerCase() ? (
        <mark
          key={idx}
          className="rounded bg-amber-200 px-0.5 font-semibold text-slate-900 dark:bg-amber-500/40 dark:text-amber-100"
        >
          {part}
        </mark>
      ) : (
        <React.Fragment key={idx}>{part}</React.Fragment>
      ),
    );
  }, [activePage, ocrQuery]);

  return (
    <div className="mx-auto max-w-[1520px] space-y-4 p-3 sm:p-5">
      {/* Header */}
      <header className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/10 dark:bg-[#0B1020]">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-lg font-bold text-slate-900 dark:text-white">
                Mesa de Qualificação Registral
              </h1>
              <span className="rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-800 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-200">
                {tenantNome}
              </span>
              <span className="rounded-full border border-emerald-300 bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300">
                Somente Leitura · Zero Escrita em .KEN
              </span>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Integração read-only com <strong>SRVSIPLANIA\SiplanIA</strong> (OCR de títulos, robô horário de contraditório, extrato e pré-qualificação) + Radar Normativo do FIORIX.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 font-semibold ${
                canHomologarGate
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300'
                  : 'border-slate-200 bg-slate-50 text-slate-700 dark:border-white/10 dark:bg-white/5 dark:text-slate-300'
              }`}
            >
              {canHomologarGate ? (
                <ShieldCheck className="h-3.5 w-3.5" />
              ) : (
                <ShieldAlert className="h-3.5 w-3.5" />
              )}
              <span>
                {canHomologarGate ? `Outorga: ${papelRegistral}` : `Modo Apoio (${papelSistema} · sem gate)`}
              </span>
            </span>
            <button
              type="button"
              onClick={() => void carregarFila()}
              disabled={loadingFila}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-60 dark:border-white/10 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loadingFila ? 'animate-spin' : ''}`} />
              <span>Atualizar</span>
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <nav className="mt-3 flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {(
            [
              { id: 'fila', label: `Fila de Protocolos (${fila.length})`, icon: Layers },
              {
                id: 'estudio',
                label: dossie
                  ? `Estúdio · PDF & LV2 (#${dossie.processo.numeroProtocoloExterno || dossie.processo.protocoloLocal || dossie.processo.id})`
                  : 'Estúdio · PDF & LV2',
                icon: FileText,
              },
              { id: 'radar', label: `Radar Normativo (${normas.length})`, icon: BookOpen },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            const active = view === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setView(t.id)}
                className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                  active
                    ? 'border-indigo-600 bg-indigo-600 text-white dark:border-indigo-500 dark:bg-indigo-500'
                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-white/10 dark:bg-white/5 dark:text-slate-300 dark:hover:bg-white/10'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </nav>
      </header>

      {/* Honest status banner */}
      {avisoFila && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <strong>Aviso operacional (sem dados simulados):</strong> {avisoFila}
          </div>
        </div>
      )}

      {/* ==================== VIEW 1: FILA ==================== */}
      {view === 'fila' && (
        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/10 dark:bg-[#0B1020]">
          <div className="mb-3 flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-medium text-slate-800 dark:border-white/10 dark:bg-white/5 dark:text-slate-200">
                <input
                  type="checkbox"
                  checked={apenasAbertos}
                  onChange={(e) => setApenasAbertos(e.target.checked)}
                  className="h-3.5 w-3.5 accent-indigo-600"
                />
                <span>Apenas protocolos abertos</span>
              </label>
              {coletadoEm && (
                <span className="text-slate-500 dark:text-slate-400">
                  Última leitura SiplanIA: {formatDateTimeBr(coletadoEm)}
                </span>
              )}
              {connectorOnline === false && (
                <span className="rounded-full border border-rose-300 bg-rose-50 px-2 py-0.5 font-semibold text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300">
                  Connector offline / aguardando OTA
                </span>
              )}
            </div>

            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                void carregarFila(searchProtocolo);
              }}
            >
              <div className="relative flex-1 md:w-72">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={searchProtocolo}
                  onChange={(e) => setSearchProtocolo(e.target.value)}
                  placeholder="Buscar protocolo exato..."
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none dark:border-white/10 dark:bg-white/5 dark:text-white dark:placeholder:text-slate-500"
                />
              </div>
              <button
                type="submit"
                className="cursor-pointer rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
              >
                Buscar
              </button>
            </form>
          </div>

          {loadingFila ? (
            <div className="flex items-center justify-center gap-2 py-12 text-xs text-slate-500 dark:text-slate-400">
              <Loader2 className="h-4 w-4 animate-spin" />
              Consultando fila indexada no SRVSIPLANIA\SiplanIA...
            </div>
          ) : fila.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 py-10 text-center text-xs text-slate-600 dark:border-white/10 dark:bg-white/[0.02] dark:text-slate-400">
              Nenhum protocolo retornado pelo SiplanIA para o filtro atual.
            </div>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-white/10">
              {fila.map((item) => (
                <div
                  key={item.id}
                  className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-bold text-slate-900 dark:text-white">
                        #{item.numeroProtocoloExterno || item.protocoloLocal || item.id}
                      </span>
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${statusPillClasses(
                          item.roboStatus,
                        )}`}
                      >
                        {item.roboStatus || 'SEM_STATUS'}
                      </span>
                      {item.dataLimiteValidade && (
                        <span className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:border-white/10 dark:bg-white/5 dark:text-slate-300">
                          Prazo: {formatDateBr(item.dataLimiteValidade)}
                        </span>
                      )}
                      {item.matriculas.length > 0 && (
                        <span className="font-mono text-xs font-semibold text-indigo-700 dark:text-indigo-300">
                          Mat. {item.matriculas.slice(0, 3).join(', ')}
                          {item.matriculas.length > 3 ? ` +${item.matriculas.length - 3}` : ''}
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-700 dark:text-slate-300">
                      {item.naturezaDescricao || 'Natureza não informada'} · Robô atualizado:{' '}
                      <strong>{formatDateTimeBr(item.roboAtualizadoEm)}</strong>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void abrirDossie(item)}
                    className="shrink-0 cursor-pointer rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
                  >
                    Abrir PDF &amp; LV2
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* ==================== VIEW 2: ESTÚDIO PDF & LV2 ==================== */}
      {view === 'estudio' && (
        <section className="space-y-3">
          {loadingDossie ? (
            <div className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white py-16 text-xs text-slate-600 dark:border-white/10 dark:bg-[#0B1020] dark:text-slate-300">
              <Loader2 className="h-4 w-4 animate-spin" />
              Carregando dossiê completo, documentos, matrículas e exame IA do SiplanIA...
            </div>
          ) : erroDossie ? (
            <div className="rounded-2xl border border-rose-300 bg-rose-50 p-6 text-xs text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200">
              {erroDossie}
            </div>
          ) : !dossie ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-xs text-slate-600 dark:border-white/10 dark:bg-[#0B1020] dark:text-slate-400">
              Selecione um protocolo na aba <strong>Fila de Protocolos</strong> para abrir o leitor lado a lado (PDF/OCR do Título × Matrícula LV2).
            </div>
          ) : (
            <>
              {dossie.avisosDegradacao.length > 0 && (
                <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
                  <strong>Degradação parcial informada:</strong> {dossie.avisosDegradacao.join(' | ')}
                </div>
              )}

              <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-12">
                {/* PAINEL 1: PDF / OCR DO TÍTULO & ANEXOS */}
                <div className="flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm lg:col-span-4 dark:border-white/10 dark:bg-[#0B1020]">
                  <div className="space-y-2 border-b border-slate-200 bg-slate-50 p-3 dark:border-white/10 dark:bg-white/[0.03]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-900 dark:text-white">
                        Painel 1 · Título &amp; Anexos (OCR)
                      </span>
                      <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                        {dossie.documentos.length} arq.
                      </span>
                    </div>

                    <div className="flex gap-1.5 overflow-x-auto pb-0.5">
                      {dossie.documentos.map((doc) => (
                        <button
                          key={doc.id}
                          type="button"
                          onClick={() => void carregarOcrDocumento(doc)}
                          className={`shrink-0 cursor-pointer rounded-md border px-2 py-1 text-[11px] font-semibold ${
                            selectedDocId === doc.id
                              ? 'border-indigo-500 bg-indigo-50 text-indigo-800 dark:bg-indigo-500/20 dark:text-indigo-200'
                              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-white/10 dark:bg-white/5 dark:text-slate-300'
                          }`}
                        >
                          {doc.isTitulo ? '★ ' : ''}
                          {doc.nomeArquivo || `Doc #${doc.id}`} ({doc.qtdPaginasOcr}p)
                        </button>
                      ))}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-1.5 text-xs">
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={pdfPageIdx <= 0}
                          onClick={() => setPdfPageIdx((p) => Math.max(0, p - 1))}
                          className="cursor-pointer rounded border border-slate-200 bg-white px-2 py-0.5 disabled:opacity-40 dark:border-white/10 dark:bg-white/5 dark:text-white"
                        >
                          ◀
                        </button>
                        <span className="font-mono text-slate-700 dark:text-slate-300">
                          {ocrPages.length > 0 ? `${activePage?.numeroPagina} / ${ocrPages.length}` : '0 / 0'}
                        </span>
                        <button
                          type="button"
                          disabled={pdfPageIdx >= ocrPages.length - 1}
                          onClick={() => setPdfPageIdx((p) => Math.min(ocrPages.length - 1, p + 1))}
                          className="cursor-pointer rounded border border-slate-200 bg-white px-2 py-0.5 disabled:opacity-40 dark:border-white/10 dark:bg-white/5 dark:text-white"
                        >
                          ▶
                        </button>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setPdfZoom((z) => Math.max(80, z - 10))}
                          className="cursor-pointer rounded border border-slate-200 bg-white p-1 dark:border-white/10 dark:bg-white/5 dark:text-white"
                        >
                          <ZoomOut className="h-3 w-3" />
                        </button>
                        <span className="w-9 text-center font-mono text-[11px] text-slate-700 dark:text-slate-300">
                          {pdfZoom}%
                        </span>
                        <button
                          type="button"
                          onClick={() => setPdfZoom((z) => Math.min(140, z + 10))}
                          className="cursor-pointer rounded border border-slate-200 bg-white p-1 dark:border-white/10 dark:bg-white/5 dark:text-white"
                        >
                          <ZoomIn className="h-3 w-3" />
                        </button>
                      </div>
                    </div>

                    <input
                      type="text"
                      value={ocrQuery}
                      onChange={(e) => setOcrQuery(e.target.value)}
                      placeholder="Buscar no OCR da página..."
                      className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none dark:border-white/10 dark:bg-white/5 dark:text-white dark:placeholder:text-slate-500"
                    />
                  </div>

                  <div className="h-[460px] overflow-auto p-3">
                    {loadingOcr ? (
                      <div className="flex items-center justify-center gap-2 py-12 text-xs text-slate-500 dark:text-slate-400">
                        <Loader2 className="h-4 w-4 animate-spin" /> Carregando OCR...
                      </div>
                    ) : erroOcr ? (
                      <div className="rounded-lg border border-rose-300 bg-rose-50 p-3 text-xs text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200">
                        {erroOcr}
                      </div>
                    ) : !activePage ? (
                      <div className="py-12 text-center text-xs text-slate-500 dark:text-slate-400">
                        Nenhuma página OCR indexada para este documento.
                      </div>
                    ) : (
                      <pre
                        style={{ fontSize: `${Math.round((12 * pdfZoom) / 100)}px` }}
                        className="whitespace-pre-wrap break-words rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono leading-relaxed text-slate-800 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-200"
                      >
                        {highlightedText}
                      </pre>
                    )}
                  </div>
                </div>

                {/* PAINEL 2: MATRÍCULA LV2 (.KEN + GÊMEO PRÉ-EXTRAÍDO) */}
                <div className="flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm lg:col-span-4 dark:border-white/10 dark:bg-[#0B1020]">
                  <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 p-3 dark:border-white/10 dark:bg-white/[0.03]">
                    <span className="text-xs font-bold text-slate-900 dark:text-white">
                      Painel 2 · Matrícula LV2 (.KEN)
                    </span>
                    <div className="flex items-center gap-1 text-[11px]">
                      <button
                        type="button"
                        onClick={() => setOnusTab('ativas')}
                        className={`cursor-pointer rounded border px-2 py-0.5 font-semibold ${
                          onusTab === 'ativas'
                            ? 'border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300'
                            : 'border-slate-200 bg-white text-slate-600 dark:border-white/10 dark:bg-white/5 dark:text-slate-300'
                        }`}
                      >
                        Ativas ({totalIndispAtivas})
                      </button>
                      <button
                        type="button"
                        onClick={() => setOnusTab('baixadas')}
                        className={`cursor-pointer rounded border px-2 py-0.5 font-semibold ${
                          onusTab === 'baixadas'
                            ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300'
                            : 'border-slate-200 bg-white text-slate-600 dark:border-white/10 dark:bg-white/5 dark:text-slate-300'
                        }`}
                      >
                        Baixadas ({totalIndispBaixadas})
                      </button>
                    </div>
                  </div>

                  <div className="h-[515px] space-y-3 overflow-auto p-3 text-xs">
                    {dossie.matriculas.length === 0 ? (
                      <div className="py-10 text-center text-slate-500 dark:text-slate-400">
                        Nenhuma matrícula vinculada a este protocolo.
                      </div>
                    ) : (
                      dossie.matriculas.map((mat) => {
                        const listInd =
                          onusTab === 'ativas'
                            ? mat.indisponibilidadesAtivas
                            : mat.indisponibilidadesBaixadas;
                        return (
                          <div
                            key={mat.numeroMatricula}
                            className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-white/10 dark:bg-white/[0.03]"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="font-mono text-sm font-bold text-slate-900 dark:text-white">
                                Mat. {mat.numeroMatricula}
                              </span>
                              <Link
                                href={`/gestao-documental/visualizador?matricula=${encodeURIComponent(
                                  mat.numeroMatricula,
                                )}`}
                                className="inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-2 py-1 text-[11px] font-semibold text-indigo-800 hover:bg-indigo-100 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-200"
                              >
                                <span>Abrir .KEN</span>
                                <ExternalLink className="h-3 w-3" />
                              </Link>
                            </div>
                            <div className="text-[11px] text-slate-600 dark:text-slate-400">
                              Último ato SiplanIA: <strong>{mat.ultimoAtoNumeroTipo || '—'}</strong> · WebRI seq:{' '}
                              <strong>{mat.ultimoAtoSequenciaWebri ?? '—'}</strong>
                            </div>
                            {mat.titulares.length > 0 && (
                              <div className="space-y-1">
                                <div className="font-semibold text-slate-800 dark:text-slate-200">
                                  Titulares ({mat.titulares.length})
                                </div>
                                {mat.titulares.map((t, i) => (
                                  <div
                                    key={i}
                                    className="rounded border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-700 dark:border-white/10 dark:bg-white/5 dark:text-slate-300"
                                  >
                                    {t.nome || 'Sem nome'} · {t.percentual || '—'}
                                  </div>
                                ))}
                              </div>
                            )}
                            <div className="space-y-1">
                              <div className="font-semibold text-slate-800 dark:text-slate-200">
                                Indisponibilidades / Ônus {onusTab === 'ativas' ? 'Ativos' : 'Baixados'} ({listInd.length})
                              </div>
                              {listInd.length === 0 ? (
                                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                  Nenhum registro nesta categoria.
                                </div>
                              ) : (
                                listInd.map((ind, idx) => (
                                  <div
                                    key={idx}
                                    className="rounded border border-amber-200 bg-amber-50 p-2 text-[11px] text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200"
                                  >
                                    <strong>{ind.atoReferencia || ind.tipo || 'Registro'}:</strong>{' '}
                                    {ind.descricao || ind.nomeTitular || 'Conferir na imagem .KEN'}
                                  </div>
                                ))
                              )}
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>

                {/* PAINEL DIREITO: COPILOTO FORENSE */}
                <div className="flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm lg:col-span-4 dark:border-white/10 dark:bg-[#0B1020]">
                  <div className="flex gap-1 overflow-x-auto border-b border-slate-200 bg-slate-50 p-2 dark:border-white/10 dark:bg-white/[0.03]">
                    {(
                      [
                        { id: 'contraditorio', label: 'Contraditório' },
                        { id: 'exame', label: 'Exame IA' },
                        { id: 'atos', label: 'Atos & Gate' },
                        { id: 'avisos', label: 'VVR & Avisos' },
                      ] as const
                    ).map((ct) => (
                      <button
                        key={ct.id}
                        type="button"
                        onClick={() => setCopilotTab(ct.id)}
                        className={`shrink-0 cursor-pointer rounded-md border px-2.5 py-1 text-xs font-semibold ${
                          copilotTab === ct.id
                            ? 'border-indigo-600 bg-indigo-600 text-white'
                            : 'border-slate-200 bg-white text-slate-700 dark:border-white/10 dark:bg-white/5 dark:text-slate-300'
                        }`}
                      >
                        {ct.label}
                      </button>
                    ))}
                  </div>

                  <div className="h-[515px] space-y-3 overflow-auto p-3 text-xs">
                    {copilotTab === 'contraditorio' && (
                      <>
                        <div className="space-y-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
                          <div className="font-bold">Janela do Robô Horário SiplanIA</div>
                          <p>
                            Última execução: <strong>{formatDateTimeBr(dossie.processo.roboAtualizadoEm)}</strong>. Como o robô roda de hora em hora, confirme contraditório, CNIB e Constrijud (Prov. CNJ 224/2026) no WebRI antes de homologar.
                          </p>
                          <label className="flex cursor-pointer items-start gap-2 font-medium">
                            <input
                              type="checkbox"
                              checked={contraditorioLiveOk}
                              onChange={(e) => setContraditorioLiveOk(e.target.checked)}
                              className="mt-0.5 h-3.5 w-3.5 accent-indigo-600"
                            />
                            <span>Confirmei contraditório atualizado em tempo real no WebRI</span>
                          </label>
                        </div>

                        {dossie.contraditorios.length === 0 ? (
                          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-slate-600 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-400">
                            Nenhum registro gravado em <code>contraditorio_gravacao_webri</code> para este processo.
                          </div>
                        ) : (
                          dossie.contraditorios.map((c) => (
                            <div
                              key={c.id}
                              className="space-y-1 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-white/10 dark:bg-white/[0.03]"
                            >
                              <div className="flex items-center justify-between">
                                <span className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${statusPillClasses(c.situacao)}`}>
                                  {c.situacao || 'SEM_SITUACAO'}
                                </span>
                                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                  {formatDateTimeBr(c.atualizadoEm || c.gravadoEm)}
                                </span>
                              </div>
                              <p className="text-slate-700 dark:text-slate-300">
                                {c.resumo || 'Sem resumo textual.'}
                              </p>
                            </div>
                          ))
                        )}
                      </>
                    )}

                    {copilotTab === 'exame' && (
                      <>
                        {!dossie.exameMaisRecente ? (
                          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-slate-600 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-400">
                            Nenhum exame encontrado em <code>historico_exames</code>.
                          </div>
                        ) : (
                          <>
                            <div className="space-y-1 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-white/10 dark:bg-white/[0.03]">
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-bold text-slate-900 dark:text-white">
                                  {dossie.exameMaisRecente.naturezaNome || 'Exame SiplanIA'}
                                </span>
                                <span className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${statusPillClasses(dossie.exameMaisRecente.statusGeral)}`}>
                                  {dossie.exameMaisRecente.statusGeral || 'PENDENTE'}
                                </span>
                              </div>
                              <p className="text-slate-700 dark:text-slate-300">
                                {dossie.exameMaisRecente.resumoTexto || 'Sem resumo textual.'}
                              </p>
                            </div>
                            <div className="space-y-1.5">
                              {dossie.exameMaisRecente.perguntas.slice(0, 30).map((q) => (
                                <div
                                  key={q.id}
                                  className="rounded-lg border border-slate-200 bg-white p-2.5 dark:border-white/10 dark:bg-white/[0.03]"
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="font-semibold text-slate-900 dark:text-white">
                                      {q.perguntaTitulo || q.perguntaTexto || `Item ${q.ordem ?? q.id}`}
                                    </span>
                                    <span className={`shrink-0 rounded border px-1.5 py-0.5 text-[10px] font-semibold ${statusPillClasses(q.cor)}`}>
                                      {q.cor || 'INFO'}
                                    </span>
                                  </div>
                                  {q.respostaIa && (
                                    <p className="mt-1 text-slate-600 dark:text-slate-400">{q.respostaIa}</p>
                                  )}
                                </div>
                              ))}
                            </div>
                          </>
                        )}
                      </>
                    )}

                    {copilotTab === 'atos' && (
                      <>
                        <div className="rounded-xl border border-indigo-200 bg-indigo-50 p-3 text-indigo-900 dark:border-indigo-500/30 dark:bg-indigo-500/10 dark:text-indigo-200">
                          <div className="font-bold">[PRÉVIA / NÃO ASSENTADA] — Gate Humano Obrigatório</div>
                          <p className="mt-1">
                            {canHomologarGate
                              ? 'Seu perfil possui outorga registral ativa. A lavratura, selagem e assinatura final continuam sendo executadas exclusivamente no WebRI.'
                              : 'Seu perfil técnico não possui outorga registral nominal (Lei nº 8.935/1994, art. 20) para homologar o gate.'}
                          </p>
                          <div className="mt-2 flex items-center gap-1.5 font-semibold">
                            {contraditorioLiveOk ? (
                              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                            ) : (
                              <AlertTriangle className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
                            )}
                            <span>
                              {contraditorioLiveOk
                                ? 'Contraditório ao vivo confirmado para esta sessão'
                                : 'Pendente confirmação de contraditório ao vivo na aba Contraditório'}
                            </span>
                          </div>
                        </div>

                        {dossie.atos.length === 0 ? (
                          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-slate-600 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-400">
                            Nenhum ato proposto em <code>ato_processo</code> até o momento.
                          </div>
                        ) : (
                          dossie.atos.map((ato) => (
                            <div
                              key={ato.id}
                              className="space-y-1 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-white/10 dark:bg-white/[0.03]"
                            >
                              <div className="font-mono font-bold text-slate-900 dark:text-white">
                                {ato.sequencia || ato.tipoAto || `Ato #${ato.id}`} (Livro {ato.livro || '—'})
                              </div>
                              <p className="whitespace-pre-wrap text-slate-700 dark:text-slate-300">
                                {ato.ultimaVersaoTexto || ato.notaRegistroTexto || 'Sem minuta textual.'}
                              </p>
                            </div>
                          ))
                        )}
                      </>
                    )}

                    {copilotTab === 'avisos' && (
                      <>
                        {dossie.vvrResultados.map((v) => (
                          <div
                            key={v.id}
                            className="space-y-1 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-white/10 dark:bg-white/[0.03]"
                          >
                            <div className="font-bold text-slate-900 dark:text-white">
                              VVR / ITBI-SP · SQL {v.numeroContribuinte || '—'}
                            </div>
                            <div className="text-slate-700 dark:text-slate-300">
                              Valor venal de referência: <strong>{v.valorVenalReferencia || '—'}</strong>
                            </div>
                          </div>
                        ))}
                        {dossie.pendencias.map((p) => (
                          <div
                            key={p.id}
                            className="space-y-1 rounded-xl border border-amber-200 bg-amber-50 p-3 text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200"
                          >
                            <div className="font-bold">{p.tipo || 'Pendência'} ({p.status || '—'})</div>
                            <div>{p.descricao || p.arquivoOrigem || '—'}</div>
                          </div>
                        ))}
                        {dossie.vvrResultados.length === 0 && dossie.pendencias.length === 0 && (
                          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-slate-600 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-400">
                            Nenhum resultado VVR ou pendência adicional registrado.
                          </div>
                        )}
                      </>
                    )}
                  </div>
                </div>
              </div>
            </>
          )}
        </section>
      )}

      {/* ==================== VIEW 3: RADAR NORMATIVO ==================== */}
      {view === 'radar' && (
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/10 dark:bg-[#0B1020]">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Radar Normativo Atrelado ao 7º RI-SP
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Sincronizado com <code>/aprenda-mais/radar</code> (curadoria humana <code>A_VALIDAR → VALIDADO</code>).
              </p>
            </div>
            <Link
              href="/aprenda-mais/radar"
              className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              Gerenciar no Radar →
            </Link>
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            {normas.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-xs text-slate-500 md:col-span-2 dark:border-white/10 dark:bg-[#0B1020] dark:text-slate-400">
                Nenhuma norma cadastrada no Radar no momento.
              </div>
            ) : (
              normas.map((n) => (
                <article
                  key={n.id}
                  className="flex flex-col justify-between space-y-2 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/10 dark:bg-[#0B1020]"
                >
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${statusPillClasses(n.status)}`}>
                        {n.status}
                      </span>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">{n.orgao}</span>
                    </div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      {n.identificacao} — {n.titulo}
                    </h3>
                    <p className="line-clamp-3 text-xs text-slate-600 dark:text-slate-400">{n.ementa}</p>
                  </div>
                  <div className="flex items-center justify-between border-t border-slate-200 pt-2 text-[11px] dark:border-white/10">
                    <span className="text-slate-500 dark:text-slate-400">
                      Atualizada: {formatDateBr(n.atualizadoEm)}
                    </span>
                    <a
                      href={n.fonteUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-semibold text-indigo-700 hover:underline dark:text-indigo-300"
                    >
                      <span>Fonte oficial</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                </article>
              ))
            )}
          </div>
        </section>
      )}
    </div>
  );
}
