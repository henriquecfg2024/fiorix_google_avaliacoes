'use client';

import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FileCheck2,
  FileJson,
  FileX2,
  History,
  Loader2,
  Paperclip,
  Pencil,
  Printer,
  Send,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import type {
  MapaRegistralCompetenciaDTO,
  MapaRegistralExportacaoDTO,
  MapaRegistralLotePreviaDTO,
  MapaRegistralNatureza,
  MapaRegistralPreviaDTO,
} from '@/lib/mapa-registral/types';
import { formatarDataHoraBr, type MapaSituacaoFiltro } from './mapa-registral-ui-helpers';

interface ExportacoesMapaRegistralTabProps {
  ano: number;
  mes: number;
  permissoes: {
    canExportJson: boolean;
    canConfirmEnvio: boolean;
    isReadOnly: boolean;
    isMaster?: boolean;
  };
  refreshKey: number;
  onRefresh: () => void;
  onCompetenciaLoaded?: (comp: MapaRegistralCompetenciaDTO) => void;
  onOpenComprovante: (exp: MapaRegistralExportacaoDTO) => void;
  onDrillDownPainel: (patch: {
    natureza?: 'TODOS' | MapaRegistralNatureza;
    situacao?: MapaSituacaoFiltro;
    mostrarDescartados?: boolean;
  }) => void;
}

function formatarDataHoraComAs(iso: string | null | undefined): string {
  const formatted = formatarDataHoraBr(iso);
  if (formatted === '—') return formatted;
  return formatted.replace(/,?\s+/, ' às ');
}

function formatarShaCurto(sha: string | null | undefined): string {
  if (!sha) return '—';
  return sha.length > 14 ? `${sha.slice(0, 8)}…${sha.slice(-4)}` : sha;
}

function labelEscopoCurto(escopo: string): string {
  if (escopo === 'RURAL') return 'Rural';
  if (escopo === 'URBANO') return 'Urbano';
  return 'Ausência';
}

function labelModoCurto(modo: string): string {
  return modo === 'OFICIAL' ? 'Oficial' : 'Rascunho';
}

export function ExportacoesMapaRegistralTab({
  ano,
  mes,
  permissoes,
  refreshKey,
  onRefresh,
  onCompetenciaLoaded,
  onOpenComprovante,
  onDrillDownPainel,
}: ExportacoesMapaRegistralTabProps) {
  const [loading, setLoading] = useState(true);
  const [previa, setPrevia] = useState<MapaRegistralPreviaDTO | null>(null);
  const [historico, setHistorico] = useState<MapaRegistralExportacaoDTO[]>([]);
  const [busyEscopo, setBusyEscopo] = useState<string | null>(null);
  const [mostrarSubstituidos, setMostrarSubstituidos] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [previewTarget, setPreviewTarget] = useState<MapaRegistralExportacaoDTO | null>(null);

  const competenciaFechada = Boolean(previa?.competencia.fechada);

  async function copyText(key: string, value: string, label: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      toast.success(`${label} copiado.`);
      window.setTimeout(() => {
        setCopiedKey((curr) => (curr === key ? null : curr));
      }, 2000);
    } catch {
      toast.error(`Não foi possível copiar ${label}.`);
    }
  }

  // Declaração de Ausência de Atos
  const [ausenciaJustificativa, setAusenciaJustificativa] = useState('');
  const [ausenciaProtocolo, setAusenciaProtocolo] = useState('');

  // Modal de confirmação de envio ao Portal ONR
  const [confirmTarget, setConfirmTarget] = useState<MapaRegistralExportacaoDTO | null>(null);
  const [protocoloOnr, setProtocoloOnr] = useState('');
  const [observacaoEnvio, setObservacaoEnvio] = useState('');
  const [comprovanteFile, setComprovanteFile] = useState<{
    nome: string;
    mime: string;
    base64: string;
  } | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    Promise.all([
      fetch(`/api/mapa-registral/exportacoes/previa?ano=${ano}&mes=${mes}`).then((r) => r.json()),
      fetch(`/api/mapa-registral/exportacoes?ano=${ano}&mes=${mes}`).then((r) => r.json()),
    ])
      .then(([prevData, histData]) => {
        if (!active) return;
        if (!prevData.error) {
          const prevDto = prevData as MapaRegistralPreviaDTO;
          setPrevia(prevDto);
          onCompetenciaLoaded?.(prevDto.competencia);
        }
        if (Array.isArray(histData.exportacoes)) {
          setHistorico(histData.exportacoes as MapaRegistralExportacaoDTO[]);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [ano, mes, refreshKey, onCompetenciaLoaded]);

  async function gerarLote(
    escopo: 'RURAL' | 'URBANO',
    modoGeracao: 'OFICIAL' | 'RASCUNHO_REVISAO',
    apenasAptos = false,
  ) {
    if (!permissoes.canExportJson || permissoes.isReadOnly || busyEscopo) return;
    setBusyEscopo(`${escopo}-${modoGeracao}`);
    try {
      const res = await fetch('/api/mapa-registral/exportacoes/gerar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ano, mes, escopo, modoGeracao, apenasAptos }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || 'Falha ao gerar arquivo JSON ITN 003.');
        return;
      }
      const exp = data.exportacao as MapaRegistralExportacaoDTO;
      toast.success(
        modoGeracao === 'OFICIAL'
          ? `Lote ${exp.nomeArquivoJson} gerado com 0 erros no Validador ONR v1.3.0!`
          : `Rascunho ${exp.nomeArquivoJson} gerado para conferência externa.`,
      );
      onOpenComprovante(exp);
      onRefresh();
    } catch {
      toast.error('Erro de comunicação ao gerar JSON.');
    } finally {
      setBusyEscopo(null);
    }
  }

  async function registrarAusencia() {
    if (!permissoes.canExportJson || permissoes.isReadOnly || busyEscopo) return;
    setBusyEscopo('AUSENCIA');
    try {
      const res = await fetch('/api/mapa-registral/exportacoes/ausencia', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ano,
          mes,
          justificativa: ausenciaJustificativa,
          protocoloOnr: ausenciaProtocolo || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || 'Não foi possível registrar Declaração de Ausência.');
        return;
      }
      toast.success('Declaração de Ausência de Atos registrada com auditoria dos descartados.');
      setAusenciaJustificativa('');
      setAusenciaProtocolo('');
      onOpenComprovante(data.exportacao as MapaRegistralExportacaoDTO);
      onRefresh();
    } finally {
      setBusyEscopo(null);
    }
  }

  async function handleFileSelect(file: File | null) {
    if (!file) {
      setComprovanteFile(null);
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      toast.error('Comprovante excede o tamanho máximo de 4 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const resStr = String(reader.result || '');
      const base64 = resStr.includes(',') ? resStr.split(',')[1]! : resStr;
      setComprovanteFile({
        nome: file.name,
        mime: file.type || 'application/octet-stream',
        base64,
      });
    };
    reader.readAsDataURL(file);
  }

  async function enviarConfirmacaoOnr() {
    if (!confirmTarget || busyEscopo) return;
    setBusyEscopo('CONFIRMAR');
    try {
      const res = await fetch(
        `/api/mapa-registral/exportacoes/${encodeURIComponent(confirmTarget.id)}/confirmar-envio`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            protocoloOnr: protocoloOnr || null,
            observacaoEnvio: observacaoEnvio || null,
            comprovanteNome: comprovanteFile?.nome || null,
            comprovanteMime: comprovanteFile?.mime || null,
            comprovanteBase64: comprovanteFile?.base64 || null,
          }),
        },
      );
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || 'Falha ao confirmar envio ao Mapa ONR.');
        return;
      }
      const isEdicaoEnviado = confirmTarget.statusEnvio === 'ENVIADO' || Boolean(confirmTarget.enviadoEm);
      const subCount = Number(data.substituidosCount ?? 0);
      toast.success(
        isEdicaoEnviado
          ? 'Protocolo / comprovante ONR atualizado!'
          : subCount > 0
            ? `Envio ao Portal Mapa ONR confirmado! ${subCount} geração(ões) anterior(es) marcada(s) como substituída(s).`
            : 'Envio ao Portal Mapa ONR confirmado e competência atualizada!',
      );
      setConfirmTarget(null);
      setProtocoloOnr('');
      setObservacaoEnvio('');
      setComprovanteFile(null);
      onRefresh();
    } finally {
      setBusyEscopo(null);
    }
  }

  async function descartarLoteNaoEnviado(exp: MapaRegistralExportacaoDTO) {
    if (!permissoes.isMaster || permissoes.isReadOnly || exp.enviadoEm || exp.statusEnvio === 'ENVIADO') {
      return;
    }
    const ok = window.confirm(
      `Descartar o lote não enviado ${exp.nomeArquivoJson} (${exp.qtdImoveis} imóveis)? Esta ação remove o rascunho/geração pendente e registra em auditoria.`,
    );
    if (!ok) return;
    setBusyEscopo(`DEL-${exp.id}`);
    try {
      const res = await fetch(`/api/mapa-registral/exportacoes/${encodeURIComponent(exp.id)}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || 'Não foi possível descartar o lote.');
        return;
      }
      toast.success(`Lote não enviado ${exp.nomeArquivoJson} descartado.`);
      onRefresh();
    } catch {
      toast.error('Erro de comunicação ao descartar lote.');
    } finally {
      setBusyEscopo(null);
    }
  }

  function renderLoteCard(lote: MapaRegistralLotePreviaDTO, titulo: string, subtitulo: string) {
    const isRural = lote.escopo === 'RURAL';
    const scopeNat: MapaRegistralNatureza = isRural ? 'RURAL' : 'URBANO_FEDERAL';
    return (
      <div className="rounded-2xl border border-white/10 bg-[#0D1322] p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-white">{titulo}</h3>
            <p className="text-xs text-slate-400">{subtitulo}</p>
          </div>
          {lote.qtdItensTotal === 0 ? (
            <span className="rounded-full border border-white/15 bg-white/5 px-2.5 py-0.5 text-[11px] text-slate-300">
              0 imóveis na competência
            </span>
          ) : lote.validadoOnr ? (
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/35 bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-200">
              <CheckCircle2 className="h-3.5 w-3.5" />
              Validador ONR v1.3.0: 0 erros
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/35 bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-amber-200">
              <AlertTriangle className="h-3.5 w-3.5" />
              {lote.errosOnr.length} pendência(s) ONR
            </span>
          )}
        </div>

        <div className="grid grid-cols-3 gap-2 text-center">
          <button
            type="button"
            title={`Abrir no painel: todos os imóveis (${isRural ? 'Rurais' : 'Urbanos Federais'})`}
            onClick={() =>
              onDrillDownPainel({
                natureza: scopeNat,
                situacao: 'TODAS',
                mostrarDescartados: false,
              })
            }
            className="rounded-xl border border-white/10 bg-[#080C17] p-2.5 text-center cursor-pointer transition hover:brightness-125 hover:-translate-y-0.5 hover:border-white/25"
          >
            <div className="text-[10px] text-slate-400 uppercase">Total</div>
            <div className="text-lg font-bold text-white">{lote.qtdItensTotal}</div>
            <div className="text-[9px] text-slate-400/80 mt-0.5 print:hidden">Ver no painel</div>
          </button>
          <button
            type="button"
            title={`Abrir no painel: aptos ONR (${isRural ? 'Rurais' : 'Urbanos Federais'})`}
            onClick={() =>
              onDrillDownPainel({
                natureza: scopeNat,
                situacao: 'APTO',
                mostrarDescartados: false,
              })
            }
            className="rounded-xl border border-emerald-500/20 bg-emerald-950/15 p-2.5 text-center cursor-pointer transition hover:brightness-125 hover:-translate-y-0.5 hover:border-emerald-400/50"
          >
            <div className="text-[10px] text-emerald-300 uppercase">Aptos</div>
            <div className="text-lg font-bold text-emerald-300">{lote.qtdAptos}</div>
            <div className="text-[9px] text-emerald-300/75 mt-0.5 print:hidden">Ver no painel</div>
          </button>
          <button
            type="button"
            title={`Abrir no painel: com pendências (${isRural ? 'Rurais' : 'Urbanos Federais'})`}
            onClick={() =>
              onDrillDownPainel({
                natureza: scopeNat,
                situacao: 'PENDENCIA',
                mostrarDescartados: false,
              })
            }
            className="rounded-xl border border-amber-500/20 bg-amber-950/15 p-2.5 text-center cursor-pointer transition hover:brightness-125 hover:-translate-y-0.5 hover:border-amber-400/50"
          >
            <div className="text-[10px] text-amber-300 uppercase">Pendências</div>
            <div className="text-lg font-bold text-amber-300">{lote.qtdComPendencia}</div>
            <div className="text-[9px] text-amber-300/75 mt-0.5 print:hidden">Ver no painel</div>
          </button>
        </div>

        {lote.errosOnr.length > 0 && (
          <ul className="max-h-36 overflow-y-auto space-y-1 text-xs text-amber-200 rounded-xl border border-amber-500/25 bg-amber-950/20 p-3">
            {lote.errosOnr.slice(0, 8).map((err, idx) => (
              <li key={idx}>• {err.message}</li>
            ))}
          </ul>
        )}

        <div className="space-y-2.5 print:hidden">
          {lote.bloqueadoPorEnvio && (
            <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-200">
              <span className="inline-flex items-center gap-1.5 font-semibold">
                <CheckCircle2 className="h-4 w-4 text-emerald-300" />
                ✓ Lote enviado ao ONR
                {lote.protocoloEnviado ? ` (${lote.protocoloEnviado})` : ''}
              </span>
              <span className="text-[11px] text-emerald-200/80">
                Download disponível na tabela de Lotes Gerados abaixo.
              </span>
            </div>
          )}

          {!lote.bloqueadoPorEnvio && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={
                  !permissoes.canExportJson ||
                  permissoes.isReadOnly ||
                  !lote.podeGerarOficial ||
                  Boolean(busyEscopo)
                }
                onClick={() => gerarLote(lote.escopo, 'OFICIAL', false)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/50 bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <FileJson className="h-3.5 w-3.5" />
                Gerar JSON Oficial {isRural ? 'Rural' : 'Urbano'} (0 erros)
              </button>

              {lote.qtdAptos > 0 && !lote.podeGerarOficial && (
                <button
                  type="button"
                  disabled={!permissoes.canExportJson || permissoes.isReadOnly || Boolean(busyEscopo)}
                  onClick={() => gerarLote(lote.escopo, 'OFICIAL', true)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-500/40 bg-cyan-600/20 px-3.5 py-2 text-xs font-semibold text-cyan-100 hover:bg-cyan-600/35 disabled:opacity-40"
                >
                  Gerar Oficial Somente Aptos ({lote.qtdAptos})
                </button>
              )}

              {lote.podeGerarRascunho && (
                <button
                  type="button"
                  disabled={!permissoes.canExportJson || permissoes.isReadOnly || Boolean(busyEscopo)}
                  onClick={() => gerarLote(lote.escopo, 'RASCUNHO_REVISAO', false)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/15 px-3.5 py-2 text-xs font-semibold text-amber-200 hover:bg-amber-500/25 disabled:opacity-40"
                >
                  Exportar Rascunho de Revisão (pendente CAR)
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20 text-sm text-slate-400 gap-2">
        <Loader2 className="h-4 w-4 animate-spin" />
        Executando Validador Oficial ONR v1.3.0...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Regra de separação Rural vs Urbano + Prévias */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {previa &&
          renderLoteCard(
            previa.rural,
            'Lote 1 — Imóveis Rurais (tipo_imovel: 2)',
            'Arquivo JSON exclusivo para matrículas rurais (INCRA / CCIR / CIB / CAR v1.3.0).',
          )}
        {previa &&
          renderLoteCard(
            previa.urbano,
            'Lote 2 — Imóveis Urbanos Federais (tipo_imovel: 1)',
            'Arquivo JSON exclusivo para atos com União, autarquias ou fundações federais.',
          )}
      </div>

      {/* Declaração de Ausência de Atos */}
      {previa &&
        (() => {
          const totalAtosAtivos = previa.rural.qtdItensTotal + previa.urbano.qtdItensTotal;
          const lotesOficiaisEnviados = historico.filter(
            (e) =>
              e.modoGeracao === 'OFICIAL' &&
              e.escopo !== 'AUSENCIA_ATOS' &&
              (e.statusEnvio === 'ENVIADO' || Boolean(e.enviadoEm)),
          );
          const protocolosEnviados = [
            ...new Set(
              lotesOficiaisEnviados
                .map((e) => e.protocoloOnr?.trim())
                .filter((p): p is string => Boolean(p)),
            ),
          ];

          const envioRealizado = lotesOficiaisEnviados.length > 0;
          const temAtosPendentes = !envioRealizado && totalAtosAtivos > 0;
          const ausenciaDisponivel = !envioRealizado && totalAtosAtivos === 0 && previa.podeDeclararAusencia;

          const badgeClass = envioRealizado || ausenciaDisponivel
            ? 'border-emerald-500/35 bg-emerald-500/15 text-emerald-200'
            : temAtosPendentes
              ? 'border-sky-500/30 bg-sky-500/10 text-sky-200'
              : 'border-slate-500/35 bg-slate-500/15 text-slate-300';

          const badgeLabel = envioRealizado
            ? 'Dispensada (Envio realizado)'
            : temAtosPendentes
              ? 'Não aplicável'
              : ausenciaDisponivel
                ? 'Disponível'
                : 'Aguardando encerramento';

          return (
            <div className="rounded-2xl border border-white/10 bg-[#0D1322] p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <FileX2 className="h-4 w-4 text-cyan-400" />
                  <h3 className="text-sm font-bold text-white">
                    Declaração Formal de Ausência de Atos ({String(mes).padStart(2, '0')}/{ano})
                  </h3>
                </div>
                <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${badgeClass}`}>
                  {badgeLabel}
                </span>
              </div>

              {envioRealizado ? (
                <p className="text-xs text-slate-400">
                  Competência regularizada via envio oficial ao Mapa ONR ({totalAtosAtivos} ato(s) elegíveis
                  {protocolosEnviados.length > 0
                    ? ` · Protocolo ${protocolosEnviados.join(', ')}`
                    : ''}
                  ). A Declaração de Ausência aplica-se apenas a meses sem movimento.
                </p>
              ) : temAtosPendentes ? (
                <p className="text-xs text-slate-400">
                  Foram identificados {totalAtosAtivos} ato(s) elegíveis no período — esta competência deve ser
                  regularizada pelo envio do JSON acima. A Declaração de Ausência só se aplica quando não há atos no
                  mês.
                </p>
              ) : !ausenciaDisponivel ? (
                <p className="text-xs text-slate-400">{previa.motivoBloqueioAusencia}</p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                  <div className="md:col-span-7">
                    <label className="block text-[11px] text-slate-400 mb-1">
                      Justificativa de auditoria ({previa.descartadosCount} candidato(s) descartados documentados)
                    </label>
                    <input
                      type="text"
                      value={ausenciaJustificativa}
                      onChange={(e) => setAusenciaJustificativa(e.target.value)}
                      placeholder="Ex.: Auditoria SiplanIA+WEBRI concluiu ausência de atos rurais e federais no mês..."
                      className="w-full rounded-xl border border-white/15 bg-[#080C17] px-3 py-2 text-xs text-white"
                    />
                  </div>
                  <div className="md:col-span-3">
                    <label className="block text-[11px] text-slate-400 mb-1">
                      Protocolo ONR (opcional)
                    </label>
                    <input
                      type="text"
                      value={ausenciaProtocolo}
                      onChange={(e) => setAusenciaProtocolo(e.target.value)}
                      placeholder="Ex.: Protocolo Portal ONR"
                      className="w-full rounded-xl border border-white/15 bg-[#080C17] px-3 py-2 text-xs text-white"
                    />
                  </div>
                  <div className="md:col-span-2">
                    <button
                      type="button"
                      disabled={!permissoes.canExportJson || permissoes.isReadOnly || Boolean(busyEscopo)}
                      onClick={registrarAusencia}
                      className="w-full rounded-xl border border-emerald-400/50 bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-40"
                    >
                      Declarar Ausência
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })()}

      {/* Histórico de Lotes Gerados e Comprovantes */}
      {(() => {
        const lotesPrincipais = historico.filter((e) => e.statusEnvio !== 'SUBSTITUIDO');
        const lotesSubstituidos = historico.filter((e) => e.statusEnvio === 'SUBSTITUIDO');
        const lotesExibidos = mostrarSubstituidos ? historico : lotesPrincipais;

        return (
          <div className="rounded-2xl border border-white/10 bg-[#0D1322] overflow-hidden">
            <div className="border-b border-white/10 px-5 py-3.5 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <FileCheck2 className="h-4 w-4 text-emerald-400" />
                Lotes Gerados, Comprovantes & Envio ao Mapa ONR ({lotesPrincipais.length})
              </h3>
              {lotesSubstituidos.length > 0 && (
                <button
                  type="button"
                  onClick={() => setMostrarSubstituidos((v) => !v)}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-[11px] font-semibold transition cursor-pointer print:hidden ${
                    mostrarSubstituidos
                      ? 'border-cyan-400/50 bg-cyan-500/15 text-cyan-200'
                      : 'border-white/15 bg-white/5 text-slate-300 hover:bg-white/10'
                  }`}
                >
                  <History className="h-3.5 w-3.5" />
                  {mostrarSubstituidos
                    ? `Ocultar gerações substituídas (${lotesSubstituidos.length})`
                    : `Ver gerações substituídas (${lotesSubstituidos.length})`}
                </button>
              )}
            </div>

            {lotesExibidos.length === 0 ? (
              <div className="py-12 text-center text-xs text-slate-400">
                {historico.length === 0
                  ? `Nenhum lote gerado ainda para ${String(mes).padStart(2, '0')}/${ano}.`
                  : 'Nenhum lote ativo na lista principal; use o botão acima para ver gerações substituídas.'}
              </div>
            ) : (
              <div className="p-4 space-y-3">
                {lotesExibidos.map((exp) => {
                  const isSubstituido = exp.statusEnvio === 'SUBSTITUIDO' && !exp.enviadoEm;
                  const isEnviado = exp.statusEnvio === 'ENVIADO' || Boolean(exp.enviadoEm);
                  const podeEditarProtocolo =
                    isEnviado &&
                    permissoes.canConfirmEnvio &&
                    !permissoes.isReadOnly &&
                    (Boolean(permissoes.isMaster) || !competenciaFechada);

                  const escopoPillClass =
                    exp.escopo === 'RURAL'
                      ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-200'
                      : exp.escopo === 'URBANO'
                        ? 'border-cyan-500/35 bg-cyan-500/10 text-cyan-200'
                        : 'border-slate-500/35 bg-slate-500/15 text-slate-300';

                  const modoPillClass =
                    exp.modoGeracao === 'OFICIAL'
                      ? 'border-sky-500/35 bg-sky-500/10 text-sky-200'
                      : 'border-amber-500/35 bg-amber-500/10 text-amber-200';

                  return (
                    <div
                      key={exp.id}
                      className={`rounded-xl border border-white/10 bg-[#080C17]/80 p-4 grid grid-cols-1 lg:grid-cols-12 gap-4 items-center transition hover:border-white/15 ${
                        isSubstituido ? 'opacity-65' : ''
                      }`}
                    >
                      {/* Esquerda: Arquivo & Integridade */}
                      <div className="lg:col-span-5 min-w-0 space-y-1.5">
                        <div className="font-mono text-sm font-bold text-white truncate" title={exp.nomeArquivoJson}>
                          {exp.nomeArquivoJson}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className={`inline-flex rounded-md border px-2 py-0.5 text-[10px] font-semibold ${escopoPillClass}`}>
                            {labelEscopoCurto(exp.escopo)}
                          </span>
                          <span className={`inline-flex rounded-md border px-2 py-0.5 text-[10px] font-semibold ${modoPillClass}`}>
                            {labelModoCurto(exp.modoGeracao)}
                          </span>
                          <span className="inline-flex rounded-md border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[10px] text-slate-300">
                            {exp.qtdImoveis} {exp.qtdImoveis === 1 ? 'imóvel' : 'imóveis'}
                          </span>
                          <span
                            className={`inline-flex rounded-md border px-2 py-0.5 text-[10px] font-semibold ${
                              exp.validadoOnr
                                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
                                : 'border-amber-500/35 bg-amber-500/10 text-amber-200'
                            }`}
                          >
                            {exp.validadoOnr ? '0 erros ONR' : `${exp.errosOnrCount} erro(s) ONR`}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-400">
                          Gerado em {formatarDataHoraComAs(exp.geradoEm)}
                          {exp.geradoPorNome ? ` · ${exp.geradoPorNome}` : ''}
                        </div>
                        <div className="flex items-center gap-1.5 text-[11px] text-slate-300">
                          <span className="font-mono text-slate-400" title={exp.sha256}>
                            SHA-256: <span className="text-slate-200">{formatarShaCurto(exp.sha256)}</span>
                          </span>
                          {exp.sha256 && (
                            <button
                              type="button"
                              onClick={() => copyText(`sha-${exp.id}`, exp.sha256, 'SHA-256')}
                              title="Copiar hash SHA-256 completo"
                              className="inline-flex items-center gap-1 rounded border border-white/10 bg-white/[0.04] px-1.5 py-0.5 text-[10px] text-slate-300 hover:bg-white/10 hover:text-white cursor-pointer"
                            >
                              {copiedKey === `sha-${exp.id}` ? (
                                <>
                                  <Check className="h-3 w-3 text-emerald-300" />
                                  <span className="text-emerald-300">Copiado</span>
                                </>
                              ) : (
                                <Copy className="h-3 w-3" />
                              )}
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Centro: Status Portal ONR */}
                      <div className="lg:col-span-4 min-w-0 space-y-1.5 lg:border-l lg:border-white/10 lg:pl-4">
                        {isEnviado ? (
                          <>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-200">
                                ✓ Enviado ao Mapa ONR
                              </span>
                              {exp.enviadoEm && (
                                <span className="text-[11px] text-slate-300">
                                  {formatarDataHoraComAs(exp.enviadoEm)}
                                </span>
                              )}
                            </div>
                            {exp.protocoloOnr && (
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-mono text-xs font-bold text-cyan-200">
                                  Protocolo {exp.protocoloOnr}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => copyText(`proto-${exp.id}`, exp.protocoloOnr!, 'Protocolo ONR')}
                                  title="Copiar protocolo ONR"
                                  className="inline-flex items-center gap-1 rounded border border-cyan-500/30 bg-cyan-500/10 px-1.5 py-0.5 text-[10px] text-cyan-200 hover:bg-cyan-500/20 cursor-pointer"
                                >
                                  {copiedKey === `proto-${exp.id}` ? (
                                    <>
                                      <Check className="h-3 w-3 text-emerald-300" />
                                      <span className="text-emerald-300">Copiado</span>
                                    </>
                                  ) : (
                                    <Copy className="h-3 w-3" />
                                  )}
                                </button>
                              </div>
                            )}
                            {exp.comprovanteEnvioNome && (
                              <div>
                                <button
                                  type="button"
                                  onClick={() => setPreviewTarget(exp)}
                                  title={exp.comprovanteEnvioNome}
                                  className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-medium text-emerald-200 hover:bg-emerald-500/20 cursor-pointer"
                                >
                                  <Paperclip className="h-3 w-3 text-emerald-300" />
                                  Comprovante anexado
                                </button>
                              </div>
                            )}
                          </>
                        ) : isSubstituido ? (
                          <div className="space-y-1">
                            <span className="inline-flex rounded-full border border-slate-500/35 bg-slate-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-slate-300">
                              Substituído
                            </span>
                            {exp.substituidoEm && (
                              <div className="text-[11px] text-slate-400">
                                Superado em {formatarDataHoraComAs(exp.substituidoEm)}
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="inline-flex rounded-full border border-amber-500/35 bg-amber-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-amber-200">
                            Aguardando upload no Mapa ONR
                          </span>
                        )}
                      </div>

                      {/* Direita: Ações limpas */}
                      <div className="lg:col-span-3 flex flex-wrap items-center lg:justify-end gap-1.5 print:hidden">
                        <a
                          href={`/api/mapa-registral/exportacoes/${encodeURIComponent(exp.id)}/download`}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1.5 text-[11px] font-semibold text-slate-200 hover:bg-white/10"
                        >
                          <Download className="h-3.5 w-3.5" />
                          JSON
                        </a>
                        <button
                          type="button"
                          onClick={() => onOpenComprovante(exp)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-500/35 bg-cyan-500/10 px-2.5 py-1.5 text-[11px] font-semibold text-cyan-200 hover:bg-cyan-500/20 cursor-pointer"
                        >
                          <Printer className="h-3.5 w-3.5" />
                          Comprovante PDF
                        </button>

                        {isEnviado && exp.comprovanteEnvioNome && (
                          <button
                            type="button"
                            onClick={() => setPreviewTarget(exp)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-200 hover:bg-emerald-500/20 cursor-pointer"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            Ver Print ONR
                          </button>
                        )}

                        {podeEditarProtocolo && (
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmTarget(exp);
                              setProtocoloOnr(exp.protocoloOnr || '');
                              setObservacaoEnvio(exp.observacaoEnvio || '');
                              setComprovanteFile(null);
                            }}
                            title="Editar protocolo / anexo ONR"
                            aria-label="Editar protocolo ONR"
                            className="inline-flex items-center justify-center rounded-lg border border-white/15 bg-white/5 p-1.5 text-slate-300 hover:bg-white/10 hover:text-white cursor-pointer"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                        )}

                        {!isEnviado &&
                          !isSubstituido &&
                          exp.modoGeracao === 'OFICIAL' &&
                          permissoes.canConfirmEnvio &&
                          !permissoes.isReadOnly && (
                            <button
                              type="button"
                              onClick={() => {
                                setConfirmTarget(exp);
                                setProtocoloOnr(exp.protocoloOnr || '');
                                setObservacaoEnvio(exp.observacaoEnvio || '');
                                setComprovanteFile(null);
                              }}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-600/20 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-200 hover:bg-emerald-600/35 cursor-pointer"
                            >
                              <Send className="h-3.5 w-3.5" />
                              Confirmar Envio
                            </button>
                          )}

                        {permissoes.isMaster && !permissoes.isReadOnly && !isEnviado && (
                          <button
                            type="button"
                            disabled={Boolean(busyEscopo)}
                            onClick={() => descartarLoteNaoEnviado(exp)}
                            title="Exclusão MASTER permitida apenas para lotes ainda não enviados"
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-500/35 bg-rose-500/10 px-2.5 py-1.5 text-[11px] font-semibold text-rose-200 hover:bg-rose-500/20 disabled:opacity-40 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Descartar
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })()}

      {/* Modal Visualização Direta de Print / PDF Anexado */}
      {previewTarget && (
        <div className="fixed inset-0 z-[65] flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <button
            type="button"
            onClick={() => setPreviewTarget(null)}
            className="fixed inset-0 bg-black/80 backdrop-blur-sm cursor-default"
          />
          <div className="relative z-10 w-full max-w-4xl rounded-2xl border border-white/15 bg-[#0D1322] text-white shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
            <div className="border-b border-white/10 px-5 py-3.5 flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-white truncate">
                  {previewTarget.comprovanteEnvioNome || 'Comprovante ONR'}
                </h3>
                <p className="text-[11px] text-slate-400 font-mono truncate">
                  {previewTarget.nomeArquivoJson}
                  {previewTarget.protocoloOnr ? ` · Protocolo ${previewTarget.protocoloOnr}` : ''}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <a
                  href={`/api/mapa-registral/exportacoes/${encodeURIComponent(previewTarget.id)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1.5 text-[11px] font-semibold text-slate-200 hover:bg-white/10"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Abrir em nova aba
                </a>
                <a
                  href={`/api/mapa-registral/exportacoes/${encodeURIComponent(previewTarget.id)}?download=1`}
                  className="inline-flex items-center gap-1 rounded-lg border border-cyan-500/35 bg-cyan-500/10 px-2.5 py-1.5 text-[11px] font-semibold text-cyan-200 hover:bg-cyan-500/20"
                >
                  <Download className="h-3.5 w-3.5" />
                  Baixar
                </a>
                <button
                  type="button"
                  onClick={() => setPreviewTarget(null)}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-auto bg-[#050811] p-4 flex items-center justify-center">
              {previewTarget.comprovanteEnvioMime === 'application/pdf' ||
              previewTarget.comprovanteEnvioNome?.toLowerCase().endsWith('.pdf') ? (
                <iframe
                  title={previewTarget.comprovanteEnvioNome || 'Comprovante ONR PDF'}
                  src={`/api/mapa-registral/exportacoes/${encodeURIComponent(previewTarget.id)}`}
                  className="w-full h-[72vh] rounded-lg border border-white/10 bg-white"
                />
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={`/api/mapa-registral/exportacoes/${encodeURIComponent(previewTarget.id)}`}
                  alt={previewTarget.comprovanteEnvioNome || 'Comprovante ONR'}
                  className="max-h-[72vh] w-auto rounded-lg border border-white/10 object-contain"
                />
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modal Confirmar Envio / Ver Comprovante / Editar Protocolo ao Portal ONR */}
      {confirmTarget && (
        <div className="fixed inset-0 z-[65] flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <button
            type="button"
            onClick={() => setConfirmTarget(null)}
            className="fixed inset-0 bg-black/80 backdrop-blur-sm cursor-default"
          />
          <div className="relative z-10 w-full max-w-lg rounded-2xl border border-white/15 bg-[#0D1322] p-6 text-white space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold">
                {confirmTarget.statusEnvio === 'ENVIADO' || confirmTarget.enviadoEm
                  ? 'Comprovante & Protocolo do Envio ONR'
                  : 'Confirmar Envio ao Mapa ONR (app.onr.org.br)'}
              </h3>
              <button
                type="button"
                onClick={() => setConfirmTarget(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-white/10"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs font-mono text-cyan-300">{confirmTarget.nomeArquivoJson}</p>

            {confirmTarget.comprovanteEnvioNome && (
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/20 px-3 py-2.5 flex items-center justify-between gap-2 text-xs">
                <div className="min-w-0 truncate text-emerald-200">
                  Comprovante anexado: <strong>{confirmTarget.comprovanteEnvioNome}</strong>
                </div>
                <a
                  href={`/api/mapa-registral/exportacoes/${encodeURIComponent(confirmTarget.id)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 shrink-0 rounded-lg border border-emerald-400/40 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-100 hover:bg-emerald-500/25"
                >
                  <ExternalLink className="h-3 w-3" />
                  Abrir anexo
                </a>
              </div>
            )}

            <div>
              <label className="block text-[11px] text-slate-400 mb-1">
                Número do Protocolo / Recibo ONR
              </label>
              <input
                type="text"
                value={protocoloOnr}
                onChange={(e) => setProtocoloOnr(e.target.value)}
                placeholder="Ex.: ONR-ITN003-2026-000123"
                className="w-full rounded-xl border border-white/15 bg-[#080C17] px-3 py-2 text-xs text-white"
              />
            </div>

            <div>
              <label className="block text-[11px] text-slate-400 mb-1">
                Observação do envio
              </label>
              <textarea
                value={observacaoEnvio}
                onChange={(e) => setObservacaoEnvio(e.target.value)}
                rows={3}
                placeholder="Ex.: Importado com sucesso no portal app.onr.org.br pelo Oficial."
                className="w-full rounded-xl border border-white/15 bg-[#080C17] px-3 py-2 text-xs text-white"
              />
            </div>

            <div>
              <label className="block text-[11px] text-slate-400 mb-1">
                {confirmTarget.comprovanteEnvioNome
                  ? 'Substituir print/recibo anexado (PNG, JPEG ou PDF até 4 MB)'
                  : 'Anexar print/recibo do Mapa ONR (PNG, JPEG ou PDF até 4 MB)'}
              </label>
              <label className="flex items-center justify-center gap-2 rounded-xl border border-dashed border-white/20 bg-[#080C17] p-3 text-xs text-slate-300 cursor-pointer hover:border-cyan-400/50">
                <Upload className="h-4 w-4 text-cyan-400" />
                <span>{comprovanteFile ? comprovanteFile.nome : 'Selecionar arquivo comprovante...'}</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,application/pdf"
                  className="hidden"
                  onChange={(e) => handleFileSelect(e.target.files?.[0] ?? null)}
                />
              </label>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmTarget(null)}
                className="rounded-xl border border-white/15 px-4 py-2 text-xs text-slate-300"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={Boolean(busyEscopo)}
                onClick={enviarConfirmacaoOnr}
                className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500"
              >
                {confirmTarget.statusEnvio === 'ENVIADO' || confirmTarget.enviadoEm
                  ? 'Salvar Alterações de Protocolo'
                  : 'Confirmar e Concluir Envio'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
