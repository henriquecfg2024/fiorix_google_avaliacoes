'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Building2,
  Check,
  Copy,
  Eye,
  FileText,
  MapPin,
  Printer,
  Search,
  X,
} from 'lucide-react';
import { PageHeader } from '@/components/ui/PageHeader';
import { FichaMatriculaLink, ProtocoloLink } from '@/components/ui/EntityLinks';
import { LinkMatriculaLv2 } from '@/components/cartorio-virtual/LinkMatriculaLv2';
import { abrirMatriculaLv2EmOutroMonitor } from '@/lib/documental/janelasDocumento';
import type { MatriculaFichaData } from '@/lib/fichas/matricula-service';

type MatriculaTab = 'manifestacoes' | 'mapa' | 'reurb' | 'cv_impressoes';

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

  const reurbCount = data.reurbComoMatriz.length + data.reurbComoDerivada.length;
  const cvImpCount = data.cartorioVirtual.length + data.impressoes.length;

  const validTabs: MatriculaTab[] = ['manifestacoes', 'mapa', 'reurb', 'cv_impressoes'];
  const defaultTab: MatriculaTab = validTabs.includes(initialTab as MatriculaTab)
    ? (initialTab as MatriculaTab)
    : data.manifestacoes.length > 0
      ? 'manifestacoes'
      : data.mapaRegistral.length > 0
        ? 'mapa'
        : reurbCount > 0
          ? 'reurb'
          : 'cv_impressoes';

  const [tab, setTab] = useState<MatriculaTab>(defaultTab);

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
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            <div className="rounded-xl border border-white/8 bg-white/[0.02] p-3">
              <div className="text-[10px] font-mono uppercase text-slate-400">Manifestações</div>
              <div className="text-xl font-black font-mono text-white mt-0.5 print:text-slate-900">{data.manifestacoes.length}</div>
            </div>
            <div className="rounded-xl border border-white/8 bg-white/[0.02] p-3">
              <div className="text-[10px] font-mono uppercase text-slate-400">Mapa Registral</div>
              <div className="text-xl font-black font-mono text-white mt-0.5 print:text-slate-900">{data.mapaRegistral.length}</div>
            </div>
            <div className="rounded-xl border border-white/8 bg-white/[0.02] p-3">
              <div className="text-[10px] font-mono uppercase text-slate-400">REURB</div>
              <div className="text-xl font-black font-mono text-white mt-0.5 print:text-slate-900">{reurbCount}</div>
            </div>
            <div className="rounded-xl border border-white/8 bg-white/[0.02] p-3">
              <div className="text-[10px] font-mono uppercase text-slate-400">Cartório Virtual</div>
              <div className="text-xl font-black font-mono text-white mt-0.5 print:text-slate-900">{data.cartorioVirtual.length}</div>
            </div>
            <div className="rounded-xl border border-white/8 bg-white/[0.02] p-3">
              <div className="text-[10px] font-mono uppercase text-slate-400">Impressões</div>
              <div className="text-xl font-black font-mono text-white mt-0.5 print:text-slate-900">{data.impressoes.length}</div>
            </div>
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
          <div className="rounded-2xl border border-dashed border-white/15 bg-[#0B1020]/70 p-6 text-center space-y-2">
            <p className="text-sm font-bold text-slate-200">
              Sem vínculos locais registrados para a Matrícula {data.matricula}
            </p>
            <p className="text-xs text-slate-400">
              Você ainda pode abrir a imagem digitalizada do Livro 2 ou consultar o indicador real/pessoal diretamente na Pesquisa Registral integrada (WEBRI + SiplanIA).
            </p>
          </div>
        )}

        {/* Abas de registros */}
        <div className="rounded-2xl border border-white/10 bg-[#0B1020]/90 overflow-hidden backdrop-blur-xl print:bg-white print:border-slate-300">
          <div className="flex flex-wrap gap-1 border-b border-white/8 p-3 print:hidden">
            {(
              [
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
