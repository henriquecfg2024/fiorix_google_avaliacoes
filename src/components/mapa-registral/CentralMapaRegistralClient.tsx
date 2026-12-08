'use client';

import { useState } from 'react';
import {
  BarChart3,
  FolderOutput,
  LayoutDashboard,
  Loader2,
  MapPin,
  Printer,
  Radar,
} from 'lucide-react';
import { toast } from 'sonner';
import type {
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

type MapaTabKey = 'painel' | 'exportacoes' | 'relatorios';

interface CentralMapaRegistralClientProps {
  initialAno: number;
  initialMes: number;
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
  permissoes,
}: CentralMapaRegistralClientProps) {
  const [abaAtiva, setAbaAtiva] = useState<MapaTabKey>('painel');
  const [ano, setAno] = useState(initialAno);
  const [mes, setMes] = useState(initialMes);
  const [relatorioMes, setRelatorioMes] = useState<number | 'todos'>(initialMes);
  const [busca, setBusca] = useState('');
  const [natureza, setNatureza] = useState<'TODOS' | MapaRegistralNatureza>('TODOS');
  const [situacao, setSituacao] = useState<MapaSituacaoFiltro>('TODAS');
  const [mostrarDescartados, setMostrarDescartados] = useState(false);
  const [auditando, setAuditando] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  const [detalheModal, setDetalheModal] = useState<{ itemId: string; cns: string } | null>(null);
  const [comprovanteModal, setComprovanteModal] = useState<MapaRegistralExportacaoDTO | null>(null);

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
    if (!permissoes.canEdit || permissoes.isReadOnly || auditando) return;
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

  return (
    <div className="space-y-6">
      {/* Cabeçalho principal espelhando 1:1 a Central REURB */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-emerald-300">
            <MapPin className="h-6 w-6" />
          </div>
          <div className="space-y-1">
            <h1 className="text-2xl font-extrabold tracking-tight text-white">
              Central Mapa Registral
            </h1>
            <p className="text-xs text-slate-400">
              ITN 003 / SIG-RI (WEBRI + OCR SiplanIA) · Leiaute Oficial ONR v1.3.0
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 print:hidden">
          {permissoes.canEdit && !permissoes.isReadOnly && (
            <button
              type="button"
              disabled={auditando}
              onClick={auditarCompetencia}
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/50 bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
            >
              {auditando ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Radar className="h-3.5 w-3.5" />
              )}
              {auditando ? 'Auditando SiplanIA...' : 'Auditar Competência (SiplanIA)'}
            </button>
          )}
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:bg-white/10"
          >
            <Printer className="h-3.5 w-3.5" />
            Imprimir
          </button>
        </div>
      </div>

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
          onOpenDetalhe={(itemId, cns) => setDetalheModal({ itemId, cns })}
        />
      )}

      {abaAtiva === 'exportacoes' && (
        <ExportacoesMapaRegistralTab
          ano={ano}
          mes={mes}
          permissoes={permissoes}
          refreshKey={refreshKey}
          onRefresh={() => setRefreshKey((k) => k + 1)}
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
        canEdit={permissoes.canEdit && !permissoes.isReadOnly}
        onClose={() => setDetalheModal(null)}
        onUpdated={() => setRefreshKey((k) => k + 1)}
      />

      <ComprovanteMapaRegistralModal
        exportacao={comprovanteModal}
        onClose={() => setComprovanteModal(null)}
      />
    </div>
  );
}
