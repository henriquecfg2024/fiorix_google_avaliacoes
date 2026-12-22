'use client';

import React, { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  CheckCircle,
  ExternalLink,
  History,
  Pencil,
  PlusCircle,
  Radio,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  APRENDA_MAIS_ALLOWLIST_HOSTS,
  NORMA_STATUSES,
  NORMA_TIPOS,
} from '@/lib/aprenda-mais/schemas';
import {
  formatNormaEsfera,
  formatNormaStatus,
  formatNormaTipo,
  formatRadarSourcesList,
} from '@/lib/aprenda-mais/labels';
import {
  AprendaMaisLegalFooter,
  AprendaMaisShellBanner,
} from '@/components/aprenda-mais/AprendaMaisShellBanner';

export interface RadarNormaItem {
  id: string;
  tipo: string;
  numero: string;
  ano: number;
  orgao: string;
  esfera: string;
  titulo: string;
  ementa: string;
  dataPublicacao: string | null;
  fonteUrl: string;
  status: string;
  dispositivosCount?: number;
  versoes?: Array<{
    versao: number;
    coletadoEm: string;
    dispositivosAlterados: string[];
    resumoAlteracao: string | null;
  }>;
  temas: Array<{ temaId: string; slug: string; titulo: string }>;
}

export interface RadarSyncLogItem {
  id: string;
  fonte: string;
  iniciadoEm: string;
  finalizadoEm: string | null;
  novas: number;
  alteradas: number;
  bloqueadas: number;
  erro: string | null;
}

export interface RadarManualQueueItem {
  referencia: string;
  orgao: string;
  motivo: string;
  tipoSugerido?: string;
  esferaSugerida?: 'FEDERAL' | 'ESTADUAL' | 'MUNICIPAL' | 'CORREGEDORIA' | 'CNJ';
  tituloSugerido?: string;
  ementaSugerida?: string;
}

interface AprendaMaisRadarClientProps {
  normas: RadarNormaItem[];
  syncLogs?: RadarSyncLogItem[];
  manualQueue?: RadarManualQueueItem[];
  canCurate: boolean;
  isMaster: boolean;
}

export function AprendaMaisRadarClient({
  normas,
  syncLogs = [],
  manualQueue = [],
  canCurate,
  isMaster,
}: AprendaMaisRadarClientProps) {
  const router = useRouter();
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [esferaFilter, setEsferaFilter] = useState<
    'ALL' | 'CNJ' | 'CORREGEDORIA' | 'ESTADUAL' | 'FEDERAL' | 'MUNICIPAL'
  >('ALL');
  const [search, setSearch] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [clearingLogs, setClearingLogs] = useState(false);

  // Cadastro manual (MASTER)
  const [tipo, setTipo] = useState<(typeof NORMA_TIPOS)[number]>('IN_RFB');
  const [numero, setNumero] = useState('');
  const [ano, setAno] = useState('2026');
  const [orgao, setOrgao] = useState('');
  const [esfera, setEsfera] = useState<'FEDERAL' | 'ESTADUAL' | 'MUNICIPAL' | 'CORREGEDORIA' | 'CNJ'>('FEDERAL');
  const [titulo, setTitulo] = useState('');
  const [ementa, setEmenta] = useState('');
  const [dataPublicacao, setDataPublicacao] = useState('');
  const [fonteUrl, setFonteUrl] = useState('');
  const [textoIntegral, setTextoIntegral] = useState('');
  const [saving, setSaving] = useState(false);

  // Modal de edição (MASTER)
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTipo, setEditTipo] = useState<(typeof NORMA_TIPOS)[number]>('OUTRO');
  const [editNumero, setEditNumero] = useState('');
  const [editAno, setEditAno] = useState('2026');
  const [editEsfera, setEditEsfera] = useState<
    'FEDERAL' | 'ESTADUAL' | 'MUNICIPAL' | 'CORREGEDORIA' | 'CNJ'
  >('FEDERAL');
  const [editOrgao, setEditOrgao] = useState('');
  const [editTitulo, setEditTitulo] = useState('');
  const [editDataPublicacao, setEditDataPublicacao] = useState('');
  const [editFonteUrl, setEditFonteUrl] = useState('');
  const [editEmenta, setEditEmenta] = useState('');
  const [editStatus, setEditStatus] = useState<(typeof NORMA_STATUSES)[number]>('A_VALIDAR');
  const [editTextoIntegral, setEditTextoIntegral] = useState('');
  const [editTextoLoaded, setEditTextoLoaded] = useState(false);
  const [editTextoDirty, setEditTextoDirty] = useState(false);
  const [editLoadingTexto, setEditLoadingTexto] = useState(false);
  const [editSaving, setEditSaving] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  function extractApiError(json: { error?: string; issues?: { fieldErrors?: Record<string, string[] | undefined> } }, fallback: string) {
    const baseMsg = json.error || fallback;
    const fieldErrors = json.issues?.fieldErrors;
    const extra = fieldErrors
      ? Object.entries(fieldErrors)
          .flatMap(([k, v]) => (v ?? []).map((m) => `${k}: ${m}`))
          .filter((item) => !baseMsg.includes(item.split(': ')[1] ?? item))
      : [];
    return extra.length > 0 ? `${baseMsg} (${extra.join(' | ')})` : baseMsg;
  }

  async function openEditModal(norma: RadarNormaItem) {
    setEditingId(norma.id);
    setEditTipo(
      (NORMA_TIPOS as readonly string[]).includes(norma.tipo)
        ? (norma.tipo as (typeof NORMA_TIPOS)[number])
        : 'OUTRO'
    );
    setEditNumero(norma.numero);
    setEditAno(String(norma.ano));
    setEditEsfera(
      (['FEDERAL', 'ESTADUAL', 'MUNICIPAL', 'CORREGEDORIA', 'CNJ'].includes(norma.esfera)
        ? norma.esfera
        : 'FEDERAL') as 'FEDERAL' | 'ESTADUAL' | 'MUNICIPAL' | 'CORREGEDORIA' | 'CNJ'
    );
    setEditOrgao(norma.orgao);
    setEditTitulo(norma.titulo);
    setEditDataPublicacao(norma.dataPublicacao ?? '');
    setEditFonteUrl(norma.fonteUrl);
    setEditEmenta(norma.ementa);
    setEditStatus(
      (NORMA_STATUSES as readonly string[]).includes(norma.status)
        ? (norma.status as (typeof NORMA_STATUSES)[number])
        : 'A_VALIDAR'
    );
    setEditTextoIntegral('');
    setEditTextoLoaded(false);
    setEditTextoDirty(false);
    setEditError(null);
    setEditLoadingTexto(true);

    try {
      const res = await fetch(`/api/aprenda-mais/normas?id=${encodeURIComponent(norma.id)}`);
      const json = await res.json();
      if (res.ok && json.success && json.norma) {
        setEditTextoIntegral(String(json.norma.textoIntegral ?? ''));
        setEditTextoLoaded(true);
      }
    } catch {
      // Mantém textoIntegral preservado no servidor se o usuário não editar o campo
    } finally {
      setEditLoadingTexto(false);
    }
  }

  function closeEditModal() {
    if (editSaving) return;
    setEditingId(null);
    setEditError(null);
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingId) return;
    setEditSaving(true);
    setEditError(null);
    setFeedback(null);
    try {
      const payload: Record<string, unknown> = {
        id: editingId,
        tipo: editTipo,
        numero: editNumero.trim(),
        ano: Number(editAno),
        esfera: editEsfera,
        orgao: editOrgao.trim(),
        titulo: editTitulo.trim(),
        dataPublicacao: editDataPublicacao || null,
        fonteUrl: editFonteUrl.trim(),
        ementa: editEmenta.trim(),
        status: editStatus,
      };
      if (editTextoDirty) {
        payload.textoIntegral = editTextoIntegral;
      }

      const res = await fetch('/api/aprenda-mais/normas', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(extractApiError(json, 'Erro ao atualizar publicação.'));
      }
      setFeedback(`Norma "${json.norma.titulo}" atualizada com sucesso.`);
      setEditingId(null);
      router.refresh();
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Erro ao salvar alterações.');
    } finally {
      setEditSaving(false);
    }
  }

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return normas.filter((n) => {
      if (statusFilter !== 'ALL' && n.status !== statusFilter) return false;
      if (esferaFilter !== 'ALL' && n.esfera !== esferaFilter) return false;
      if (!q) return true;
      return `${n.titulo} ${n.orgao} ${n.esfera} ${formatNormaEsfera(n.esfera)} ${n.ementa}`
        .toLowerCase()
        .includes(q);
    });
  }, [normas, statusFilter, esferaFilter, search]);

  async function handleCreateNorma(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/aprenda-mais/normas', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tipo,
          numero: numero.trim(),
          ano: Number(ano),
          orgao: orgao.trim(),
          esfera,
          titulo: titulo.trim(),
          ementa: ementa.trim(),
          dataPublicacao: dataPublicacao || null,
          fonteUrl: fonteUrl.trim(),
          textoIntegral: textoIntegral.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        const baseMsg = json.error || 'Erro ao cadastrar norma.';
        const fieldErrors = json.issues?.fieldErrors as
          | Record<string, string[] | undefined>
          | undefined;
        const extra = fieldErrors
          ? Object.entries(fieldErrors)
              .flatMap(([k, v]) => (v ?? []).map((m) => `${k}: ${m}`))
              .filter((item) => !baseMsg.includes(item.split(': ')[1] ?? item))
          : [];
        throw new Error(extra.length > 0 ? `${baseMsg} (${extra.join(' | ')})` : baseMsg);
      }
      setFeedback(`Norma "${json.norma.titulo}" cadastrada com status A_VALIDAR.`);
      setNumero('');
      setTitulo('');
      setEmenta('');
      setDataPublicacao('');
      setFonteUrl('');
      setTextoIntegral('');
      router.refresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao salvar norma.');
    } finally {
      setSaving(false);
    }
  }

  async function handleStatusUpdate(normaId: string, status: 'VALIDADO' | 'REVOGADO' | 'A_VALIDAR') {
    setFeedback(null);
    setErrorMsg(null);
    const res = await fetch('/api/aprenda-mais/normas', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ normaId, status }),
    });
    const json = await res.json();
    if (!res.ok || !json.success) {
      setErrorMsg(json.error || 'Falha ao atualizar status da norma.');
      return;
    }
    setFeedback(`Status da norma atualizado para ${json.norma.status}.`);
    router.refresh();
  }

  function handlePrefillFromQueue(item: RadarManualQueueItem) {
    const tipoValid =
      item.tipoSugerido && (NORMA_TIPOS as readonly string[]).includes(item.tipoSugerido)
        ? (item.tipoSugerido as (typeof NORMA_TIPOS)[number])
        : 'OUTRO';
    setTipo(tipoValid);
    setEsfera(item.esferaSugerida ?? 'FEDERAL');
    setOrgao(item.orgao);
    setTitulo(item.tituloSugerido ?? item.referencia);
    setEmenta(item.ementaSugerida ?? item.motivo);
    setAno(String(new Date().getFullYear()));
    setNumero('');
    setFonteUrl('');
    setDataPublicacao('');
    setTextoIntegral('');
    setErrorMsg(null);
    setFeedback(
      `Formulário abaixo pré-preenchido com "${item.referencia}". Informe o número, o link oficial e salve.`
    );
    document.getElementById('ttl-nova-norma')?.scrollIntoView({
      behavior: 'smooth',
      block: 'start',
    });
    setTimeout(() => {
      document.getElementById('nr-num')?.focus();
    }, 150);
  }

  async function handleManualSync() {
    setSyncing(true);
    setFeedback(null);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/aprenda-mais/sync', { method: 'POST' });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Falha ao sincronizar fontes oficiais.');
      }
      const r = json.report as {
        novas: number;
        alteradas: number;
        inalteradas: number;
        bloqueadas: number;
        erros: number;
        totalDispositivos: number;
      };
      setFeedback(
        `Sincronização concluída: ${r.novas} nova(s), ${r.alteradas} alterada(s), ${r.inalteradas} inalterada(s), ${r.bloqueadas + r.erros} bloqueada(s)/erro(s), ${r.totalDispositivos} dispositivo(s) lido(s).`
      );
      router.refresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro na sincronização manual.');
    } finally {
      setSyncing(false);
    }
  }

  async function handleClearSupersededLogs() {
    setClearingLogs(true);
    setFeedback(null);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/aprenda-mais/sync', { method: 'DELETE' });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Falha ao limpar logs antigos de erro.');
      }
      setFeedback(
        `${json.removedCount} registro(s) antigo(s) de erro removido(s) do histórico.`
      );
      router.refresh();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Erro ao limpar logs antigos de erro.'
      );
    } finally {
      setClearingLogs(false);
    }
  }

  const latestSyncHealthy = syncLogs.length > 0 && syncLogs[0]!.bloqueadas === 0;
  const supersededErrorCount = latestSyncHealthy
    ? syncLogs.slice(1).filter((l) => l.bloqueadas > 0).length
    : 0;

  return (
    <div className="max-w-7xl mx-auto p-4 sm:p-6 space-y-6">
      <AprendaMaisShellBanner
        title="Novidades Jurídicas Cartorárias & Radar Normativo"
        subtitle="Acompanhe provimentos do CNJ, normas da CGJ-SP, legislação estadual/federal, notas técnicas e comunicados que impactam as rotinas do 7º RI."
        activeSection="radar"
        canCurate={canCurate}
      />

      {feedback && (
        <div
          role="status"
          className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3 text-sm text-emerald-800 dark:text-emerald-200"
        >
          {feedback}
        </div>
      )}
      {errorMsg && (
        <div
          role="alert"
          className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-sm text-rose-700 dark:text-rose-300"
        >
          {errorMsg}
        </div>
      )}

      <div className="flex flex-col sm:flex-row gap-3 justify-between">
        <div className="relative flex-1 max-w-md">
          <Search
            className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
            aria-hidden="true"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filtrar por órgão, título ou ementa..."
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
          />
        </div>
        <select
          aria-label="Filtrar normas por esfera jurídica"
          value={esferaFilter}
          onChange={(e) =>
            setEsferaFilter(
              e.target.value as
                | 'ALL'
                | 'CNJ'
                | 'CORREGEDORIA'
                | 'ESTADUAL'
                | 'FEDERAL'
                | 'MUNICIPAL'
            )
          }
          className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium"
        >
          <option value="ALL">Todas as esferas</option>
          <option value="CNJ">CNJ</option>
          <option value="CORREGEDORIA">Corregedoria / CGJ-SP</option>
          <option value="ESTADUAL">Estadual (SP)</option>
          <option value="FEDERAL">Federal</option>
          <option value="MUNICIPAL">Municipal</option>
        </select>
        <select
          aria-label="Filtrar normas por status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium"
        >
          <option value="ALL">Todos os status</option>
          <option value="VALIDADO">Validadas</option>
          <option value="A_VALIDAR">A validar</option>
          <option value="REVOGADO">Revogadas</option>
        </select>
        {isMaster && (
          <button
            type="button"
            disabled={syncing}
            onClick={handleManualSync}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-semibold disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} aria-hidden="true" />
            {syncing ? 'Sincronizando fontes...' : 'Sincronizar Fontes Oficiais (MASTER)'}
          </button>
        )}
      </div>

      <section aria-labelledby="ttl-radar-lista" className="space-y-3">
        <h2 id="ttl-radar-lista" className="text-sm font-bold flex items-center gap-2">
          <Radio className="w-4 h-4 text-emerald-600" aria-hidden="true" />
          Normas Registradas ({filtered.length})
        </h2>

        {filtered.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-6 text-center text-sm text-slate-500">
            Nenhuma norma encontrada para os filtros selecionados.
          </div>
        ) : (
          <div className="grid md:grid-cols-2 gap-4">
            {filtered.map((n) => (
              <article
                key={n.id}
                className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-4 space-y-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                      {n.titulo}
                    </h3>
                    <p className="text-xs text-slate-500">
                      {n.orgao} • {formatNormaEsfera(n.esfera)}
                      {n.dataPublicacao ? ` • ${n.dataPublicacao.split('-').reverse().join('/')}` : ''}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 px-2 py-0.5 rounded font-mono text-[10px] border ${
                      n.status === 'VALIDADO'
                        ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                        : n.status === 'REVOGADO'
                          ? 'border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300'
                          : 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                    }`}
                  >
                    {formatNormaStatus(n.status)}
                  </span>
                </div>

                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {n.ementa}
                </p>

                <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                  <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-mono">
                    {n.dispositivosCount ?? 0} dispositivo(s)
                  </span>
                  {n.versoes && n.versoes.length > 0 && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-mono">
                      <History className="w-3 h-3" aria-hidden="true" />
                      {n.versoes.length} versão(ões) · última v{n.versoes[0]!.versao}
                    </span>
                  )}
                </div>

                {n.versoes && n.versoes.length > 0 && (
                  <details className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/40 p-2.5 text-[11px]">
                    <summary className="cursor-pointer font-semibold text-slate-700 dark:text-slate-300">
                      Histórico de versões coletadas
                    </summary>
                    <ul className="mt-2 space-y-1.5">
                      {n.versoes.map((v) => (
                        <li key={`${n.id}-v-${v.versao}`} className="border-t border-slate-200 dark:border-slate-800 pt-1.5">
                          <span className="font-mono font-semibold">v{v.versao}</span> ·{' '}
                          <span>
                            {new Date(v.coletadoEm).toLocaleString('pt-BR', {
                              timeZone: 'America/Sao_Paulo',
                            })}
                          </span>
                          {v.resumoAlteracao ? (
                            <p className="text-slate-600 dark:text-slate-400 mt-0.5">{v.resumoAlteracao}</p>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  </details>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <a
                    href={n.fonteUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs text-blue-600 dark:text-blue-400 hover:underline"
                  >
                    Fonte oficial (HTTPS)
                    <ExternalLink className="w-3 h-3" aria-hidden="true" />
                  </a>

                  {isMaster && (
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => openEditModal(n)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] font-medium"
                      >
                        <Pencil className="w-3 h-3" aria-hidden="true" />
                        Editar
                      </button>
                      {n.status !== 'VALIDADO' && (
                        <button
                          type="button"
                          onClick={() => handleStatusUpdate(n.id, 'VALIDADO')}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-semibold"
                        >
                          <CheckCircle className="w-3 h-3" aria-hidden="true" />
                          Validar (MASTER)
                        </button>
                      )}
                      {n.status !== 'REVOGADO' && (
                        <button
                          type="button"
                          onClick={() => handleStatusUpdate(n.id, 'REVOGADO')}
                          className="px-2.5 py-1 rounded-lg border border-rose-500/40 text-rose-700 dark:text-rose-300 text-[11px]"
                        >
                          Revogar
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {isMaster && manualQueue.length > 0 && (
        <details className="group rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-4">
          <summary className="cursor-pointer list-none flex flex-wrap items-center justify-between gap-2 select-none">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Normas aguardando publicação ou inclusão manual ({manualQueue.length})
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Exclusivo MASTER · Clique para expandir e cadastrar
              </p>
            </div>
            <span className="text-[11px] font-medium text-indigo-600 dark:text-indigo-400 group-open:hidden">
              Expandir ▾
            </span>
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 hidden group-open:inline">
              Recolher ▴
            </span>
          </summary>
          <ul className="mt-3 space-y-2 text-xs">
            {manualQueue.map((item) => (
              <li
                key={item.referencia}
                className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 p-3"
              >
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-slate-900 dark:text-slate-100">
                    {item.referencia} <span className="text-slate-500 font-normal">({item.orgao})</span>
                  </p>
                  <p className="text-slate-600 dark:text-slate-400 mt-0.5">{item.motivo}</p>
                </div>
                <button
                  type="button"
                  onClick={() => handlePrefillFromQueue(item)}
                  className="shrink-0 inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-indigo-300 dark:border-indigo-500/40 bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-200 hover:bg-indigo-600 hover:text-white dark:hover:bg-indigo-500/30 text-[11px] font-semibold transition cursor-pointer"
                >
                  <PlusCircle className="w-3.5 h-3.5" aria-hidden="true" />
                  Cadastrar esta fonte
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}

      {syncLogs.length > 0 && (
        <section
          aria-labelledby="ttl-sync-logs"
          className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-5 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <h2 id="ttl-sync-logs" className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Últimas sincronizações do Radar ({syncLogs.length})
              </h2>
              {latestSyncHealthy ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium border border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300">
                  <CheckCircle className="w-3 h-3" aria-hidden="true" />
                  Sincronização atual saudável (0 erros)
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium border border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300">
                  Última sincronização com {syncLogs[0]!.bloqueadas} erro(s)
                </span>
              )}
            </div>
            {isMaster && supersededErrorCount > 0 && (
              <button
                type="button"
                onClick={handleClearSupersededLogs}
                disabled={clearingLogs}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 text-[11px] font-medium"
              >
                <Trash2 className="w-3 h-3" aria-hidden="true" />
                {clearingLogs
                  ? 'Limpando...'
                  : `Limpar ${supersededErrorCount} erro(s) antigo(s)`}
              </button>
            )}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="text-left text-slate-500 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="py-1.5 pr-3">Início</th>
                  <th className="py-1.5 pr-3">Fontes</th>
                  <th className="py-1.5 pr-3">Novas</th>
                  <th className="py-1.5 pr-3">Alteradas</th>
                  <th className="py-1.5 pr-3">Bloqueadas/Erros</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {syncLogs.map((log, idx) => {
                  const isSupersededError =
                    idx > 0 && latestSyncHealthy && log.bloqueadas > 0;
                  return (
                    <tr key={log.id} className={isSupersededError ? 'text-slate-500 dark:text-slate-400' : undefined}>
                      <td className="py-1.5 pr-3 font-mono whitespace-nowrap">
                        {new Date(log.iniciadoEm).toLocaleString('pt-BR', {
                          timeZone: 'America/Sao_Paulo',
                        })}
                      </td>
                      <td className="py-1.5 pr-3" title={log.fonte}>
                        {formatRadarSourcesList(log.fonte)}
                      </td>
                      <td className="py-1.5 pr-3">{log.novas}</td>
                      <td className="py-1.5 pr-3">{log.alteradas}</td>
                      <td className="py-1.5 pr-3 align-top">
                        {log.bloqueadas === 0 ? (
                          <span className="font-semibold text-emerald-700 dark:text-emerald-300">
                            0
                          </span>
                        ) : isSupersededError ? (
                          <div>
                            <div className="inline-flex items-center gap-1.5">
                              <span className="font-medium text-slate-500 dark:text-slate-400">
                                {log.bloqueadas}
                              </span>
                              <span className="px-1.5 py-0.5 rounded text-[10px] border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                                resolvido
                              </span>
                            </div>
                            {log.erro ? (
                              <details className="mt-1 text-[11px] font-normal text-slate-500 dark:text-slate-400">
                                <summary className="cursor-pointer hover:underline">
                                  Ver detalhe histórico
                                </summary>
                                <p className="mt-1 max-w-md break-words font-mono text-[10px] leading-relaxed text-slate-600 dark:text-slate-400">
                                  {log.erro}
                                </p>
                              </details>
                            ) : null}
                          </div>
                        ) : (
                          <div>
                            <span className="font-semibold text-rose-700 dark:text-rose-300">
                              {log.bloqueadas}
                            </span>
                            {log.erro ? (
                              <details className="mt-1 text-[11px] font-normal text-rose-700 dark:text-rose-300">
                                <summary className="cursor-pointer hover:underline">
                                  Ver detalhe
                                </summary>
                                <p className="mt-1 max-w-md break-words font-mono text-[10px] leading-relaxed text-slate-700 dark:text-slate-300">
                                  {log.erro}
                                </p>
                              </details>
                            ) : null}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {isMaster && (
        <section
          aria-labelledby="ttl-nova-norma"
          className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-5 space-y-4"
        >
          <h2
            id="ttl-nova-norma"
            className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2"
          >
            <PlusCircle className="w-4 h-4 text-purple-600" aria-hidden="true" />
            Cadastro Manual de Norma (exclusivo MASTER)
          </h2>

          <form onSubmit={handleCreateNorma} className="space-y-3">
            <div className="grid sm:grid-cols-4 gap-3">
              <div>
                <label htmlFor="nr-tipo" className="block text-xs font-semibold mb-1">
                  Tipo
                </label>
                <select
                  id="nr-tipo"
                  value={tipo}
                  onChange={(e) => setTipo(e.target.value as (typeof NORMA_TIPOS)[number])}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                >
                  {NORMA_TIPOS.map((t) => (
                    <option key={t} value={t}>
                      {formatNormaTipo(t)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="nr-num" className="block text-xs font-semibold mb-1">
                  Número
                </label>
                <input
                  id="nr-num"
                  required
                  value={numero}
                  onChange={(e) => setNumero(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                />
              </div>
              <div>
                <label htmlFor="nr-ano" className="block text-xs font-semibold mb-1">
                  Ano
                </label>
                <input
                  id="nr-ano"
                  required
                  value={ano}
                  onChange={(e) => setAno(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                />
              </div>
              <div>
                <label htmlFor="nr-esfera" className="block text-xs font-semibold mb-1">
                  Esfera
                </label>
                <select
                  id="nr-esfera"
                  value={esfera}
                  onChange={(e) =>
                    setEsfera(
                      e.target.value as 'FEDERAL' | 'ESTADUAL' | 'MUNICIPAL' | 'CORREGEDORIA' | 'CNJ'
                    )
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                >
                  <option value="FEDERAL">FEDERAL</option>
                  <option value="ESTADUAL">ESTADUAL</option>
                  <option value="MUNICIPAL">MUNICIPAL</option>
                  <option value="CORREGEDORIA">CORREGEDORIA</option>
                  <option value="CNJ">CNJ</option>
                </select>
              </div>
            </div>

            <div className="grid sm:grid-cols-3 gap-3">
              <div>
                <label htmlFor="nr-orgao" className="block text-xs font-semibold mb-1">
                  Órgão
                </label>
                <input
                  id="nr-orgao"
                  required
                  value={orgao}
                  onChange={(e) => setOrgao(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                />
              </div>
              <div>
                <label htmlFor="nr-titulo" className="block text-xs font-semibold mb-1">
                  Título
                </label>
                <input
                  id="nr-titulo"
                  required
                  value={titulo}
                  onChange={(e) => setTitulo(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                />
              </div>
              <div>
                <label htmlFor="nr-data" className="block text-xs font-semibold mb-1">
                  Data de publicação (opcional)
                </label>
                <input
                  id="nr-data"
                  type="date"
                  value={dataPublicacao}
                  onChange={(e) => setDataPublicacao(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                />
              </div>
            </div>

            <div>
              <label htmlFor="nr-url" className="block text-xs font-semibold mb-1">
                URL oficial (HTTPS, domínio na allowlist oficial)
              </label>
              <input
                id="nr-url"
                type="url"
                required
                value={fonteUrl}
                onChange={(e) => setFonteUrl(e.target.value)}
                placeholder="https://www.anoregsp.org.br/... ou https://www.planalto.gov.br/..."
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-xs"
              />
              <details className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                <summary className="cursor-pointer hover:text-slate-700 dark:hover:text-slate-200">
                  Ver domínios oficiais aceitos ({APRENDA_MAIS_ALLOWLIST_HOSTS.length})
                </summary>
                <p className="mt-1 font-mono leading-relaxed break-words">
                  {APRENDA_MAIS_ALLOWLIST_HOSTS.join(', ')}
                </p>
              </details>
            </div>

            <div>
              <label htmlFor="nr-ementa" className="block text-xs font-semibold mb-1">
                Ementa
              </label>
              <textarea
                id="nr-ementa"
                required
                rows={2}
                value={ementa}
                onChange={(e) => setEmenta(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
              />
            </div>

            <div>
              <label htmlFor="nr-texto" className="block text-xs font-semibold mb-1">
                Texto integral / pontos principais (opcional)
              </label>
              <textarea
                id="nr-texto"
                rows={3}
                value={textoIntegral}
                onChange={(e) => setTextoIntegral(e.target.value)}
                placeholder="Cole o texto completo ou os pontos principais para indexação e busca na Base Jurídica IA..."
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
              />
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-semibold disabled:opacity-50"
              >
                {saving ? 'Salvando...' : 'Salvar como A_VALIDAR'}
              </button>
            </div>
          </form>
        </section>
      )}

      {editingId && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="ttl-editar-norma"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl p-5 space-y-4">
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <h2
                  id="ttl-editar-norma"
                  className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2"
                >
                  <Pencil className="w-4 h-4 text-purple-600" aria-hidden="true" />
                  Editar Publicação (exclusivo MASTER)
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Corrija metadados, status ou inclua informações faltantes do primeiro cadastro.
                </p>
              </div>
              <button
                type="button"
                onClick={closeEditModal}
                aria-label="Fechar modal de edição"
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            {editError && (
              <div
                role="alert"
                className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-700 dark:text-rose-300"
              >
                {editError}
              </div>
            )}

            <form onSubmit={handleSaveEdit} className="space-y-3">
              <div className="grid sm:grid-cols-4 gap-3">
                <div>
                  <label htmlFor="ed-tipo" className="block text-xs font-semibold mb-1">
                    Tipo
                  </label>
                  <select
                    id="ed-tipo"
                    value={editTipo}
                    onChange={(e) => setEditTipo(e.target.value as (typeof NORMA_TIPOS)[number])}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                  >
                    {NORMA_TIPOS.map((t) => (
                      <option key={t} value={t}>
                        {formatNormaTipo(t)}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="ed-num" className="block text-xs font-semibold mb-1">
                    Número
                  </label>
                  <input
                    id="ed-num"
                    required
                    value={editNumero}
                    onChange={(e) => setEditNumero(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                  />
                </div>
                <div>
                  <label htmlFor="ed-ano" className="block text-xs font-semibold mb-1">
                    Ano
                  </label>
                  <input
                    id="ed-ano"
                    required
                    value={editAno}
                    onChange={(e) => setEditAno(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                  />
                </div>
                <div>
                  <label htmlFor="ed-status" className="block text-xs font-semibold mb-1">
                    Status
                  </label>
                  <select
                    id="ed-status"
                    value={editStatus}
                    onChange={(e) =>
                      setEditStatus(e.target.value as (typeof NORMA_STATUSES)[number])
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                  >
                    {NORMA_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {formatNormaStatus(st)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid sm:grid-cols-3 gap-3">
                <div>
                  <label htmlFor="ed-esfera" className="block text-xs font-semibold mb-1">
                    Esfera
                  </label>
                  <select
                    id="ed-esfera"
                    value={editEsfera}
                    onChange={(e) =>
                      setEditEsfera(
                        e.target.value as
                          | 'FEDERAL'
                          | 'ESTADUAL'
                          | 'MUNICIPAL'
                          | 'CORREGEDORIA'
                          | 'CNJ'
                      )
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                  >
                    <option value="FEDERAL">Federal</option>
                    <option value="ESTADUAL">Estadual (SP)</option>
                    <option value="MUNICIPAL">Municipal</option>
                    <option value="CORREGEDORIA">Corregedoria / CGJ-SP</option>
                    <option value="CNJ">CNJ</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="ed-orgao" className="block text-xs font-semibold mb-1">
                    Órgão
                  </label>
                  <input
                    id="ed-orgao"
                    required
                    value={editOrgao}
                    onChange={(e) => setEditOrgao(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                  />
                </div>
                <div>
                  <label htmlFor="ed-data" className="block text-xs font-semibold mb-1">
                    Data de publicação
                  </label>
                  <input
                    id="ed-data"
                    type="date"
                    value={editDataPublicacao}
                    onChange={(e) => setEditDataPublicacao(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="ed-titulo" className="block text-xs font-semibold mb-1">
                  Título
                </label>
                <input
                  id="ed-titulo"
                  required
                  value={editTitulo}
                  onChange={(e) => setEditTitulo(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                />
              </div>

              <div>
                <label htmlFor="ed-url" className="block text-xs font-semibold mb-1">
                  URL oficial (HTTPS, allowlist oficial)
                </label>
                <input
                  id="ed-url"
                  type="url"
                  required
                  value={editFonteUrl}
                  onChange={(e) => setEditFonteUrl(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-xs"
                />
              </div>

              <div>
                <label htmlFor="ed-ementa" className="block text-xs font-semibold mb-1">
                  Ementa
                </label>
                <textarea
                  id="ed-ementa"
                  required
                  rows={3}
                  value={editEmenta}
                  onChange={(e) => setEditEmenta(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                />
              </div>

              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label htmlFor="ed-texto" className="block text-xs font-semibold">
                    Texto integral / pontos principais
                  </label>
                  {editLoadingTexto && (
                    <span className="text-[11px] text-slate-500">
                      Carregando texto integral...
                    </span>
                  )}
                  {!editLoadingTexto && editTextoLoaded && editTextoIntegral.length > 50_000 && (
                    <span className="text-[11px] text-amber-600 dark:text-amber-400">
                      Texto longo ({Math.round(editTextoIntegral.length / 1000)} KB) — preservado se não alterado
                    </span>
                  )}
                </div>
                <textarea
                  id="ed-texto"
                  rows={5}
                  disabled={editLoadingTexto}
                  value={editTextoIntegral}
                  onChange={(e) => {
                    setEditTextoIntegral(e.target.value);
                    setEditTextoDirty(true);
                  }}
                  placeholder="Cole o texto completo ou pontos principais para indexação e busca na Base Jurídica IA..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs disabled:opacity-60"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  disabled={editSaving}
                  onClick={closeEditModal}
                  className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={editSaving || editLoadingTexto}
                  className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-semibold disabled:opacity-50"
                >
                  {editSaving ? 'Salvando...' : 'Salvar alterações'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <AprendaMaisLegalFooter />
    </div>
  );
}
