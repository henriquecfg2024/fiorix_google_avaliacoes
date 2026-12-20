'use client';

import { useEffect, useState } from 'react';
import { syncUrlParams } from '@/lib/navigation/url-sync';
import {
  AlertTriangle,
  BarChart3,
  FolderOutput,
  LayoutDashboard,
  Loader2,
  Lock,
  MapPin,
  Radar,
  Unlock,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import type {
  MapaRegistralCompetenciaDTO,
  MapaRegistralExportacaoDTO,
  MapaRegistralNatureza,
} from '@/lib/mapa-registral/types';
import {
  ComprovanteMapaRegistralModal,
} from './ComprovanteMapaRegistralModal';
import { ExportacoesMapaRegistralTab } from './ExportacoesMapaRegistralTab';
import { MapaRegistralDetalheModal } from './MapaRegistralDetalheModal';
import type { MapaSituacaoFiltro } from './mapa-registral-ui-helpers';
import { PainelMapaRegistralTab } from './PainelMapaRegistralTab';
import { RelatoriosMapaRegistralTab } from './RelatoriosMapaRegistralTab';
import { ExportMenu, StatusBadge } from '@/components/ui/fiorix-kit';

type MapaTabKey = 'painel' | 'exportacoes' | 'relatorios';

interface CentralMapaRegistralClientProps {
  initialAno: number;
  initialMes: number;
  initialAba?: MapaTabKey;
  permissoes: {
    canEdit: boolean;
    canExportJson: boolean;
    canConfirmEnvio: boolean;
    isReadOnly: boolean;
    isMaster?: boolean;
  };
}

export function CentralMapaRegistralClient({
  initialAno,
  initialMes,
  initialAba = 'painel',
  permissoes,
}: CentralMapaRegistralClientProps) {
  const [abaAtiva, setAbaAtiva] = useState<MapaTabKey>(initialAba);
  const [ano, setAno] = useState(initialAno);
  const [mes, setMes] = useState(initialMes);

  useEffect(() => {
    syncUrlParams({ ano, mes, aba: abaAtiva });
  }, [ano, mes, abaAtiva]);
  const [relatorioMes, setRelatorioMes] = useState<number | 'todos'>(initialMes);
  const [busca, setBusca] = useState('');
  const [natureza, setNatureza] = useState<'TODOS' | MapaRegistralNatureza>('TODOS');
  const [situacao, setSituacao] = useState<MapaSituacaoFiltro>('TODAS');
  const [mostrarDescartados, setMostrarDescartados] = useState(false);
  const [auditando, setAuditando] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [competenciaAtual, setCompetenciaAtual] = useState<MapaRegistralCompetenciaDTO | null>(null);
  const [retificacaoModalOpen, setRetificacaoModalOpen] = useState(false);
  const [retificacaoMotivo, setRetificacaoMotivo] = useState('');
  const [salvandoRetificacao, setSalvandoRetificacao] = useState(false);

  const [detalheModal, setDetalheModal] = useState<{ itemId: string; cns: string } | null>(null);
  const [comprovanteModal, setComprovanteModal] = useState<MapaRegistralExportacaoDTO | null>(null);

  const competenciaFechada = Boolean(competenciaAtual?.fechada);
  const emRetificacao = Boolean(competenciaAtual?.emRetificacao);

  function handleDrillDownPainel(patch: {
    ano?: number;
    mes?: number;
    natureza?: 'TODOS' | MapaRegistralNatureza;
    situacao?: MapaSituacaoFiltro;
    mostrarDescartados?: boolean;
    busca?: string;
  }) {
    if (patch.ano !== undefined) setAno(patch.ano);
    if (patch.mes !== undefined) {
      setMes(patch.mes);
      setRelatorioMes(patch.mes);
    }
    if (patch.natureza !== undefined) setNatureza(patch.natureza);
    if (patch.situacao !== undefined) setSituacao(patch.situacao);
    if (patch.mostrarDescartados !== undefined) setMostrarDescartados(patch.mostrarDescartados);
    if (patch.busca !== undefined) setBusca(patch.busca);
    setAbaAtiva('painel');
  }

  async function auditarCompetencia() {
    if (!permissoes.canEdit || permissoes.isReadOnly || competenciaFechada || auditando) return;
    setAuditando(true);
    try {
      const res = await fetch('/api/mapa-registral/auditar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ano, mes }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || 'Falha ao auditar competência via Connector.');
        return;
      }
      toast.success(
        `Auditoria concluída em ${String(mes).padStart(2, '0')}/${ano}: ${data.inseridosOuAtualizados ?? 0} ato(s) processado(s) no SiplanIA.`,
      );
      setRefreshKey((k) => k + 1);
    } catch {
      toast.error('Erro de comunicação ao executar auditoria no Connector.');
    } finally {
      setAuditando(false);
    }
  }

  async function alterarRetificacao(acao: 'REABRIR' | 'FECHAR') {
    if (!permissoes.isMaster || salvandoRetificacao) return;
    if (acao === 'REABRIR' && retificacaoMotivo.trim().length < 10) {
      toast.error('Informe uma justificativa de pelo menos 10 caracteres para reabrir.');
      return;
    }
    setSalvandoRetificacao(true);
    try {
      const res = await fetch('/api/mapa-registral/competencias/retificacao', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ano,
          mes,
          acao,
          motivo: acao === 'REABRIR' ? retificacaoMotivo.trim() : null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || 'Falha ao atualizar modo de retificação.');
        return;
      }
      toast.success(
        acao === 'REABRIR'
          ? `Competência ${String(mes).padStart(2, '0')}/${ano} reaberta temporariamente para retificação.`
          : `Retificação da competência ${String(mes).padStart(2, '0')}/${ano} encerrada.`,
      );
      setRetificacaoModalOpen(false);
      setRetificacaoMotivo('');
      setRefreshKey((k) => k + 1);
    } catch {
      toast.error('Erro de comunicação ao alterar estado de retificação.');
    } finally {
      setSalvandoRetificacao(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Cabeçalho principal espelhando 1:1 a Central REURB */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-emerald-300">
            <MapPin className="h-6 w-6" />
          </div>
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-2xl font-extrabold tracking-tight text-white">
                Central Mapa Registral
              </h1>
              {competenciaFechada ? (
                <StatusBadge status="ENVIADO" label="Enviada / Encerrada" />
              ) : emRetificacao ? (
                <StatusBadge status="ATTENTION" label="Em Retificação" />
              ) : (
                <StatusBadge status="EM_ANDAMENTO" label="Em Andamento" />
              )}
            </div>
            <p className="text-xs text-slate-400">
              ITN 003 / SIG-RI (WEBRI + OCR SiplanIA) · Leiaute Oficial ONR v1.3.0
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 print:hidden">
          {permissoes.canEdit && !permissoes.isReadOnly && (
            <button
              type="button"
              disabled={auditando || competenciaFechada}
              title={
                competenciaFechada
                  ? 'Competência já enviada e regularizada no Mapa ONR. Para reauditar, o perfil MASTER deve acionar "Reabrir para retificação".'
                  : 'Consultar atos da competência no SRVSIPLANIA (somente leitura)'
              }
              onClick={auditarCompetencia}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-4 py-2 text-xs font-semibold transition ${
                competenciaFechada
                  ? 'border-slate-600/40 bg-slate-800/60 text-slate-400 cursor-not-allowed opacity-70'
                  : 'border-emerald-400/50 bg-emerald-600 text-white hover:bg-emerald-500 disabled:opacity-50'
              }`}
            >
              {auditando ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : competenciaFechada ? (
                <Lock className="h-3.5 w-3.5" />
              ) : (
                <Radar className="h-3.5 w-3.5" />
              )}
              {auditando
                ? 'Auditando SiplanIA...'
                : competenciaFechada
                  ? 'Competência Enviada / Encerrada'
                  : 'Auditar Competência (SiplanIA)'}
            </button>
          )}
          {competenciaFechada && permissoes.isMaster && !permissoes.isReadOnly && (
            <button
              type="button"
              onClick={() => setRetificacaoModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-xs font-semibold text-amber-200 hover:bg-amber-500/20 cursor-pointer"
            >
              <Unlock className="h-3.5 w-3.5" />
              Reabrir para retificação
            </button>
          )}
          <ExportMenu
            label="Exportar"
            options={[
              {
                id: 'print',
                label: 'Imprimir / Salvar PDF',
                description: 'Visualização da competência atual',
                kind: 'print',
                onSelect: () => window.print(),
              },
              {
                id: 'relatorios',
                label: 'Relatórios & Excel (.xlsx)',
                description: 'Abrir aba de relatórios consolidados',
                kind: 'csv',
                onSelect: () => setAbaAtiva('relatorios'),
              },
            ]}
          />
        </div>
      </div>

      {emRetificacao && competenciaAtual && (
        <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-100 print:hidden">
          <div className="flex items-start gap-2">
            <AlertTriangle className="h-4 w-4 text-amber-300 shrink-0 mt-0.5" />
            <div>
              <strong>Modo de Retificação aberto</strong> por{' '}
              {competenciaAtual.retificacaoAbertaPorNome || 'MASTER'}
              {competenciaAtual.retificacaoMotivo ? ` — "${competenciaAtual.retificacaoMotivo}"` : ''}.
              Os ajustes e novo envio oficial encerram a retificação automaticamente.
            </div>
          </div>
          {permissoes.isMaster && (
            <button
              type="button"
              disabled={salvandoRetificacao}
              onClick={() => alterarRetificacao('FECHAR')}
              className="inline-flex items-center gap-1 rounded-xl border border-amber-400/40 bg-amber-500/20 px-3 py-1.5 text-[11px] font-semibold text-amber-100 hover:bg-amber-500/30 cursor-pointer"
            >
              <Lock className="h-3 w-3" />
              Encerrar retificação
            </button>
          )}
        </div>
      )}

      {/* 3 Abas Idênticas à Central REURB */}
      <div className="flex flex-wrap items-center gap-2 border-b border-white/10 pb-3 print:hidden">
        <button
          type="button"
          onClick={() => setAbaAtiva('painel')}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition ${
            abaAtiva === 'painel'
              ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/35'
              : 'text-slate-400 hover:text-white hover:bg-white/5 border border-transparent'
          }`}
        >
          <LayoutDashboard className="h-3.5 w-3.5" />
          Painel e Competências
        </button>

        <button
          type="button"
          onClick={() => setAbaAtiva('exportacoes')}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition ${
            abaAtiva === 'exportacoes'
              ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/35'
              : 'text-slate-400 hover:text-white hover:bg-white/5 border border-transparent'
          }`}
        >
          <FolderOutput className="h-3.5 w-3.5" />
          Exportações e Comprovantes
        </button>

        <button
          type="button"
          onClick={() => setAbaAtiva('relatorios')}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition ${
            abaAtiva === 'relatorios'
              ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/35'
              : 'text-slate-400 hover:text-white hover:bg-white/5 border border-transparent'
          }`}
        >
          <BarChart3 className="h-3.5 w-3.5" />
          Relatórios
        </button>
      </div>

      {abaAtiva === 'painel' && (
        <PainelMapaRegistralTab
          ano={ano}
          mes={mes}
          busca={busca}
          natureza={natureza}
          situacao={situacao}
          mostrarDescartados={mostrarDescartados}
          refreshKey={refreshKey}
          canEdit={permissoes.canEdit && !permissoes.isReadOnly}
          onRefresh={() => setRefreshKey((k) => k + 1)}
          onCompetenciaLoaded={setCompetenciaAtual}
          onChangeFiltros={(patch) => {
            if (patch.ano !== undefined) setAno(patch.ano);
            if (patch.mes !== undefined) {
              setMes(patch.mes);
              setRelatorioMes(patch.mes);
            }
            if (patch.busca !== undefined) setBusca(patch.busca);
            if (patch.natureza !== undefined) setNatureza(patch.natureza);
            if (patch.situacao !== undefined) setSituacao(patch.situacao);
            if (patch.mostrarDescartados !== undefined) setMostrarDescartados(patch.mostrarDescartados);
          }}
          onOpenDetalhe={(itemId, cns) => {
            if (competenciaFechada) return;
            setDetalheModal({ itemId, cns });
          }}
        />
      )}

      {abaAtiva === 'exportacoes' && (
        <ExportacoesMapaRegistralTab
          ano={ano}
          mes={mes}
          permissoes={permissoes}
          refreshKey={refreshKey}
          onRefresh={() => setRefreshKey((k) => k + 1)}
          onCompetenciaLoaded={setCompetenciaAtual}
          onOpenComprovante={(exp) => setComprovanteModal(exp)}
          onDrillDownPainel={handleDrillDownPainel}
        />
      )}

      {abaAtiva === 'relatorios' && (
        <RelatoriosMapaRegistralTab
          ano={ano}
          mes={relatorioMes}
          refreshKey={refreshKey}
          onChangePeriodo={(nextAno, nextMes) => {
            setAno(nextAno);
            setRelatorioMes(nextMes);
            if (nextMes !== 'todos') setMes(nextMes);
          }}
          onDrillDownPainel={handleDrillDownPainel}
          onOpenExportacoes={() => setAbaAtiva('exportacoes')}
        />
      )}

      <MapaRegistralDetalheModal
        itemId={detalheModal?.itemId ?? null}
        cns={detalheModal?.cns ?? '124594'}
        canEdit={permissoes.canEdit && !permissoes.isReadOnly && !competenciaFechada}
        competenciaFechada={competenciaFechada}
        onClose={() => setDetalheModal(null)}
        onUpdated={() => setRefreshKey((k) => k + 1)}
      />

      <ComprovanteMapaRegistralModal
        exportacao={comprovanteModal}
        onClose={() => setComprovanteModal(null)}
      />

      {retificacaoModalOpen && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <button
            type="button"
            onClick={() => setRetificacaoModalOpen(false)}
            className="fixed inset-0 bg-black/80 backdrop-blur-sm cursor-default"
          />
          <div className="relative z-10 w-full max-w-md rounded-2xl border border-amber-500/35 bg-[#0D1322] p-6 text-white space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold flex items-center gap-2 text-amber-200">
                <Unlock className="h-4 w-4" />
                Reabrir {String(mes).padStart(2, '0')}/{ano} para Retificação (MASTER)
              </h3>
              <button
                type="button"
                onClick={() => setRetificacaoModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-white/10"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              Esta competência já possui envio confirmado no Mapa ONR. A reabertura libera edição dos
              atos e geração de novo lote retificador, ficando registrada na trilha de auditoria.
            </p>
            <div>
              <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                Motivo obrigatório da retificação *
              </label>
              <textarea
                value={retificacaoMotivo}
                onChange={(e) => setRetificacaoMotivo(e.target.value)}
                rows={3}
                placeholder="Ex.: Retificação de matrícula ou inclusão de ato omitido após revisão da Corregedoria..."
                className="w-full rounded-xl border border-white/15 bg-[#080C17] px-3 py-2 text-xs text-white"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRetificacaoModalOpen(false)}
                className="rounded-xl border border-white/15 px-4 py-2 text-xs text-slate-300"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={salvandoRetificacao || retificacaoMotivo.trim().length < 10}
                onClick={() => alterarRetificacao('REABRIR')}
                className="rounded-xl bg-amber-600 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-500 disabled:opacity-45"
              >
                {salvandoRetificacao ? 'Reabrindo...' : 'Confirmar Reabertura'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
