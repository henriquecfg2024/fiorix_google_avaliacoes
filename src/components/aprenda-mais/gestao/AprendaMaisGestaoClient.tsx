'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Archive,
  CheckCircle,
  Download,
  FilePlus2,
  Send,
  ShieldAlert,
  Trash2,
  XCircle,
} from 'lucide-react';
import type { CienciaPanelTemaSummary } from '@/lib/aprenda-mais/ciencia';
import type { DepartamentoRecord } from '@/lib/aprenda-mais/departamentos';
import { TEMA_CATEGORIAS, TEMA_IMPACTOS } from '@/lib/aprenda-mais/schemas';
import { formatTemaCategoria } from '@/lib/aprenda-mais/labels';
import {
  AprendaMaisLegalFooter,
  AprendaMaisShellBanner,
} from '@/components/aprenda-mais/AprendaMaisShellBanner';

export interface CuradoriaTemaItem {
  id: string;
  slug: string;
  titulo: string;
  resumo: string;
  categoria: string;
  impacto: string;
  departamentoIds: string[];
  dataEfeito: string | null;
  status: string;
  versao: number;
  exigeCiencia: boolean;
  ferramentas: string[];
  destaques: string[];
  curadorNome: string;
  revisadoPorNome: string | null;
  publicadoPorNome: string | null;
  revisaoValida: boolean;
  modulos: Array<{ chave: string; ordem: number; titulo: string; conteudoMd: string }>;
  normaIds: string[];
  agendaVinculos?: Array<{
    id: string;
    departamentoNome: string;
    status: string;
    erro: string | null;
    agendaEventId: string | null;
  }>;
}

export interface CuradoriaNormaOption {
  id: string;
  titulo: string;
  status: string;
}

interface AprendaMaisGestaoClientProps {
  temas: CuradoriaTemaItem[];
  departamentos: DepartamentoRecord[];
  normas: CuradoriaNormaOption[];
  cienciaPanel: CienciaPanelTemaSummary[];
  canPublish: boolean;
  isMaster: boolean;
}

export function AprendaMaisGestaoClient({
  temas,
  departamentos,
  normas,
  cienciaPanel,
  canPublish,
  isMaster,
}: AprendaMaisGestaoClientProps) {
  const router = useRouter();
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Formulário de criação / edição de tema
  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [slug, setSlug] = useState('');
  const [titulo, setTitulo] = useState('');
  const [resumo, setResumo] = useState('');
  const [categoria, setCategoria] = useState<(typeof TEMA_CATEGORIAS)[number]>('NORMATIVO_CNJ_CGJ');
  const [impacto, setImpacto] = useState<(typeof TEMA_IMPACTOS)[number]>('MEDIO');
  const [selectedDeptIds, setSelectedDeptIds] = useState<string[]>([]);
  const [dataEfeito, setDataEfeito] = useState('');
  const [exigeCiencia, setExigeCiencia] = useState(true);
  const [destaquesText, setDestaquesText] = useState('');
  const [modTitulo, setModTitulo] = useState('1. Visão Geral');
  const [modMd, setModMd] = useState('# Orientações operacionais\n\nDescreva as mudanças para a equipe (**A_VALIDAR**).');
  const [selectedNormaIds, setSelectedNormaIds] = useState<string[]>([]);
  const [savingTema, setSavingTema] = useState(false);

  // Retenção LGPD (MASTER)
  const [retentionPreview, setRetentionPreview] = useState<{
    simulacoesExpiradas: number;
    cienciasExpiradas: number;
    vinculosExpirados: number;
    syncLogsExpirados: number;
  } | null>(null);

  function loadIntoForm(t: CuradoriaTemaItem) {
    setEditingId(t.id);
    setSlug(t.slug);
    setTitulo(t.titulo);
    setResumo(t.resumo);
    setCategoria(
      (TEMA_CATEGORIAS.includes(t.categoria as (typeof TEMA_CATEGORIAS)[number])
        ? t.categoria
        : 'OUTRO') as (typeof TEMA_CATEGORIAS)[number]
    );
    setImpacto(
      (TEMA_IMPACTOS.includes(t.impacto as (typeof TEMA_IMPACTOS)[number])
        ? t.impacto
        : 'MEDIO') as (typeof TEMA_IMPACTOS)[number]
    );
    setSelectedDeptIds(t.departamentoIds);
    setDataEfeito(t.dataEfeito ?? '');
    setExigeCiencia(t.exigeCiencia);
    setDestaquesText(t.destaques.join('\n'));
    setModTitulo(t.modulos[0]?.titulo ?? '1. Visão Geral');
    setModMd(t.modulos[0]?.conteudoMd ?? '');
    setSelectedNormaIds(t.normaIds);
    setFeedback(null);
    setErrorMsg(null);
  }

  function resetForm() {
    setEditingId(undefined);
    setSlug('');
    setTitulo('');
    setResumo('');
    setSelectedDeptIds([]);
    setDataEfeito('');
    setDestaquesText('');
    setModTitulo('1. Visão Geral');
    setModMd('# Orientações operacionais\n\nDescreva as mudanças para a equipe (**A_VALIDAR**).');
    setSelectedNormaIds([]);
  }

  async function handleSaveTema(e: React.FormEvent) {
    e.preventDefault();
    setSavingTema(true);
    setErrorMsg(null);
    setFeedback(null);

    try {
      const existing = editingId ? temas.find((t) => t.id === editingId) : undefined;
      const modulosPayload =
        existing && existing.modulos.length > 1
          ? existing.modulos.map((m, idx) =>
              idx === 0 ? { ...m, titulo: modTitulo, conteudoMd: modMd } : m
            )
          : [{ chave: 'M1', ordem: 1, titulo: modTitulo, conteudoMd: modMd }];

      const destaques = destaquesText
        .split('\n')
        .map((s) => s.trim())
        .filter((s) => s.length >= 3);

      const res = await fetch('/api/aprenda-mais/temas', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(editingId ? { id: editingId } : {}),
          slug: slug.trim(),
          titulo: titulo.trim(),
          resumo: resumo.trim(),
          categoria,
          impacto,
          departamentoIds: selectedDeptIds,
          dataEfeito: dataEfeito.trim() ? dataEfeito.trim() : null,
          exigeCiencia,
          ferramentas: existing?.ferramentas ?? [],
          destaques,
          modulos: modulosPayload,
          faqs: [],
          normaVinculos: selectedNormaIds.map((normaId) => ({
            normaId,
            modulosChave: ['M1'],
          })),
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Erro ao salvar tema.');
      }
      setFeedback(
        `Tema "${json.tema.slug}" salvo como ${json.tema.status} (v${json.tema.versao}).`
      );
      resetForm();
      router.refresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao salvar tema.');
    } finally {
      setSavingTema(false);
    }
  }

  async function handleWorkflow(
    temaId: string,
    action:
      | 'SUBMIT_REVIEW'
      | 'APPROVE_REVIEW'
      | 'REJECT_REVIEW'
      | 'PUBLISH'
      | 'RESEND_AGENDA'
      | 'ARCHIVE'
  ) {
    setBusyId(temaId);
    setErrorMsg(null);
    setFeedback(null);
    try {
      let motivo: string | undefined;
      if (action === 'REJECT_REVIEW') {
        const reason = window.prompt('Motivo da devolução para rascunho (mínimo 5 caracteres):');
        if (!reason || reason.trim().length < 5) {
          setBusyId(null);
          return;
        }
        motivo = reason.trim();
      }

      const res = await fetch('/api/aprenda-mais/temas', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, temaId, ...(motivo ? { motivo } : {}) }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Transição editorial recusada.');
      }
      setFeedback(`Status atualizado para ${json.tema.status}.`);
      router.refresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro na transição editorial.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleExportCienciaCsv(temaId: string) {
    const res = await fetch('/api/aprenda-mais/export', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tipo: 'CIENCIA_TEMA', temaId }),
    });
    if (!res.ok) {
      setErrorMsg('Erro ao exportar CSV de ciência.');
      return;
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `ciencias-${temaId}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  async function handlePreviewRetention() {
    const res = await fetch('/api/aprenda-mais/retencao');
    const json = await res.json();
    if (!res.ok || !json.success) {
      setErrorMsg(json.error || 'Falha ao consultar retenção LGPD.');
      return;
    }
    setRetentionPreview(json.preview);
  }

  async function handleExecuteRetention() {
    if (!window.confirm('Confirmar expurgo definitivo dos registros expirados pela política LGPD neste cartório?')) {
      return;
    }
    const res = await fetch('/api/aprenda-mais/retencao', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ confirmPurge: true, includeGlobalLogs: false }),
    });
    const json = await res.json();
    if (!res.ok || !json.success) {
      setErrorMsg(json.error || 'Falha ao executar expurgo.');
      return;
    }
    setFeedback(
      `Expurgo LGPD concluído: ${json.purged.simulacoesRemovidas} simulações, ${json.purged.cienciasRemovidas} ciências e ${json.purged.vinculosRemovidos} vínculos removidos.`
    );
    await handlePreviewRetention();
  }

  return (
    <div className="max-w-7xl mx-auto p-4 sm:p-6 space-y-6">
      <AprendaMaisShellBanner
        title="Curadoria, Revisão por Duas Pessoas & Painel de Ciência"
        subtitle="Crie ou edite temas sem alterar código, cumpra a aprovação obrigatória por um segundo administrador antes da publicação e acompanhe a adesão por departamento."
        activeSection="gestao"
        canCurate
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

      {/* Lista de Temas & Fluxo Editorial */}
      <section
        aria-labelledby="ttl-lista-temas"
        className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-5 space-y-4"
      >
        <h2 id="ttl-lista-temas" className="text-base font-bold text-slate-900 dark:text-slate-100">
          Temas Cadastrados ({temas.length})
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full text-xs sm:text-sm">
            <thead className="bg-slate-100 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 text-xs uppercase">
              <tr>
                <th className="text-left p-3">Tema</th>
                <th className="text-left p-3">Status / Versão</th>
                <th className="text-left p-3">Trilha de Curadoria</th>
                <th className="text-left p-3">Agenda</th>
                <th className="text-right p-3">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {temas.map((t) => (
                <tr key={t.id}>
                  <td className="p-3 align-top">
                    <Link
                      href={`/aprenda-mais/${t.slug}`}
                      className="font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                    >
                      {t.titulo}
                    </Link>
                    <p className="text-xs font-mono text-slate-500">
                      {formatTemaCategoria(t.categoria)} · {t.slug}
                    </p>
                  </td>
                  <td className="p-3 align-top font-mono text-xs">
                    <span className="px-2 py-0.5 rounded border border-slate-300 dark:border-slate-700">
                      {t.status} · v{t.versao}
                    </span>
                    <div className="mt-1 text-[11px] text-slate-500">
                      {t.revisaoValida ? 'Revisão válida' : 'Aguardando aprovação de 2ª pessoa'}
                    </div>
                  </td>
                  <td className="p-3 align-top text-xs text-slate-600 dark:text-slate-300 space-y-0.5">
                    <div>Curador: {t.curadorNome}</div>
                    <div>Revisor: {t.revisadoPorNome ?? 'Pendente'}</div>
                    <div>Publicador: {t.publicadoPorNome ?? '—'}</div>
                  </td>
                  <td className="p-3 align-top text-xs">
                    {(() => {
                      const vinculos = t.agendaVinculos ?? [];
                      if (vinculos.length === 0) {
                        return <span className="text-slate-400">—</span>;
                      }
                      const hasFalha = vinculos.some((v) => v.status === 'FALHA');
                      const allAtivo = vinculos.every((v) => v.status === 'ATIVO');
                      if (hasFalha) {
                        return (
                          <span
                            title={vinculos.find((v) => v.erro)?.erro ?? 'Falha ao enviar para a Agenda'}
                            className="inline-flex rounded-full bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-200 px-2 py-0.5 text-[11px] font-semibold"
                          >
                            Falha
                          </span>
                        );
                      }
                      if (allAtivo) {
                        return (
                          <span className="inline-flex rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200 px-2 py-0.5 text-[11px] font-semibold">
                            Enviado ({vinculos.length})
                          </span>
                        );
                      }
                      return (
                        <span className="inline-flex rounded-full bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-200 px-2 py-0.5 text-[11px] font-semibold">
                          Pendente
                        </span>
                      );
                    })()}
                  </td>
                  <td className="p-3 align-top text-right">
                    <div className="flex flex-wrap justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => loadIntoForm(t)}
                        className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-xs hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        Editar
                      </button>
                      {t.status === 'RASCUNHO' && (
                        <button
                          type="button"
                          disabled={busyId === t.id}
                          onClick={() => handleWorkflow(t.id, 'SUBMIT_REVIEW')}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-600 text-white text-xs font-medium disabled:opacity-50"
                        >
                          <Send className="w-3 h-3" aria-hidden="true" />
                          Enviar p/ revisão
                        </button>
                      )}
                      {canPublish && t.status === 'EM_REVISAO' && !t.revisaoValida && (
                        <>
                          <button
                            type="button"
                            disabled={busyId === t.id}
                            onClick={() => handleWorkflow(t.id, 'APPROVE_REVIEW')}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-xs font-medium disabled:opacity-50"
                          >
                            <CheckCircle className="w-3 h-3" aria-hidden="true" />
                            Aprovar revisão
                          </button>
                          <button
                            type="button"
                            disabled={busyId === t.id}
                            onClick={() => handleWorkflow(t.id, 'REJECT_REVIEW')}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-rose-500/40 text-rose-700 dark:text-rose-300 text-xs font-medium disabled:opacity-50"
                          >
                            <XCircle className="w-3 h-3" aria-hidden="true" />
                            Devolver
                          </button>
                        </>
                      )}
                      {canPublish && t.status === 'EM_REVISAO' && (
                        <button
                          type="button"
                          disabled={busyId === t.id}
                          onClick={() => handleWorkflow(t.id, 'PUBLISH')}
                          className="px-2.5 py-1 rounded-lg bg-purple-600 text-white text-xs font-semibold disabled:opacity-50"
                        >
                          Publicar
                        </button>
                      )}
                      {canPublish && t.status === 'PUBLICADO' && (
                        <>
                          <button
                            type="button"
                            disabled={busyId === t.id}
                            onClick={() => handleWorkflow(t.id, 'RESEND_AGENDA')}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-purple-300 dark:border-purple-700 text-purple-700 dark:text-purple-200 text-xs font-semibold hover:bg-purple-50 dark:hover:bg-purple-950/40 disabled:opacity-50"
                          >
                            <Send className="w-3 h-3" aria-hidden="true" />
                            Reenviar para a Agenda
                          </button>
                          <button
                            type="button"
                            disabled={busyId === t.id}
                            onClick={() => handleWorkflow(t.id, 'ARCHIVE')}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 text-xs disabled:opacity-50"
                          >
                            <Archive className="w-3 h-3" aria-hidden="true" />
                            Arquivar
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Editor de Tema */}
      <section
        aria-labelledby="ttl-editor-tema"
        className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-5 space-y-4"
      >
        <div className="flex items-center justify-between">
          <h2
            id="ttl-editor-tema"
            className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2"
          >
            <FilePlus2 className="w-4 h-4 text-blue-600" aria-hidden="true" />
            {editingId ? 'Editar Tema Existente' : 'Novo Tema de Capacitação'}
          </h2>
          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              className="text-xs text-slate-500 hover:underline"
            >
              Cancelar edição
            </button>
          )}
        </div>

        <form onSubmit={handleSaveTema} className="space-y-4">
          <div className="grid md:grid-cols-3 gap-3">
            <div>
              <label htmlFor="ed-slug" className="block text-xs font-semibold mb-1">
                Slug (URL)
              </label>
              <input
                id="ed-slug"
                required
                value={slug}
                onChange={(e) => setSlug(e.target.value)}
                placeholder="ex.: provimento-cnj-180-2026"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-xs"
              />
            </div>
            <div className="md:col-span-2">
              <label htmlFor="ed-titulo" className="block text-xs font-semibold mb-1">
                Título do tema
              </label>
              <input
                id="ed-titulo"
                required
                value={titulo}
                onChange={(e) => setTitulo(e.target.value)}
                placeholder="Ex.: Adequação LGPD no Balcão de Atendimento"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
              />
            </div>
          </div>

          <div className="grid md:grid-cols-4 gap-3">
            <div>
              <label htmlFor="ed-cat" className="block text-xs font-semibold mb-1">
                Categoria
              </label>
              <select
                id="ed-cat"
                value={categoria}
                onChange={(e) => setCategoria(e.target.value as (typeof TEMA_CATEGORIAS)[number])}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
              >
                {TEMA_CATEGORIAS.map((c) => (
                  <option key={c} value={c}>
                    {formatTemaCategoria(c)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="ed-imp" className="block text-xs font-semibold mb-1">
                Impacto
              </label>
              <select
                id="ed-imp"
                value={impacto}
                onChange={(e) => setImpacto(e.target.value as (typeof TEMA_IMPACTOS)[number])}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
              >
                {TEMA_IMPACTOS.map((i) => (
                  <option key={i} value={i}>
                    {i}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="ed-data" className="block text-xs font-semibold mb-1">
                Data de efeito
              </label>
              <input
                id="ed-data"
                type="date"
                value={dataEfeito}
                onChange={(e) => setDataEfeito(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
              />
            </div>
            <div className="flex items-end pb-2">
              <label className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={exigeCiencia}
                  onChange={(e) => setExigeCiencia(e.target.checked)}
                />
                Exige ciência formal
              </label>
            </div>
          </div>

          <div>
            <label htmlFor="ed-resumo" className="block text-xs font-semibold mb-1">
              Resumo executivo
            </label>
            <textarea
              id="ed-resumo"
              required
              rows={2}
              value={resumo}
              onChange={(e) => setResumo(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
            />
          </div>

          <div>
            <span className="block text-xs font-semibold mb-1">
              Departamentos afetados (deixe nenhum marcado para disponibilizar o estudo/reciclagem para TODOS os departamentos)
            </span>
            <div className="flex flex-wrap gap-3 text-xs">
              {departamentos.map((dep) => {
                const checked = selectedDeptIds.includes(dep.id);
                return (
                  <label key={dep.id} className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) =>
                        setSelectedDeptIds((prev) =>
                          e.target.checked ? [...prev, dep.id] : prev.filter((id) => id !== dep.id)
                        )
                      }
                    />
                    {dep.nome}
                  </label>
                );
              })}
            </div>
          </div>

          <div className="grid md:grid-cols-2 gap-3">
            <div>
              <label htmlFor="ed-destaques" className="block text-xs font-semibold mb-1">
                Destaques (&quot;O que muda&quot;, 1 item por linha)
              </label>
              <textarea
                id="ed-destaques"
                rows={4}
                value={destaquesText}
                onChange={(e) => setDestaquesText(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
              />
            </div>
            <div>
              <label htmlFor="ed-mod-md" className="block text-xs font-semibold mb-1">
                Módulo principal ({modTitulo}) — Markdown seguro
              </label>
              <input
                value={modTitulo}
                onChange={(e) => setModTitulo(e.target.value)}
                aria-label="Título do módulo principal"
                className="w-full px-3 py-1.5 mb-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
              />
              <textarea
                id="ed-mod-md"
                required
                rows={3}
                value={modMd}
                onChange={(e) => setModMd(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-xs"
              />
            </div>
          </div>

          {normas.length > 0 && (
            <div>
              <span className="block text-xs font-semibold mb-1">Normas vinculadas</span>
              <div className="flex flex-wrap gap-3 text-xs">
                {normas.map((n) => (
                  <label key={n.id} className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={selectedNormaIds.includes(n.id)}
                      onChange={(e) =>
                        setSelectedNormaIds((prev) =>
                          e.target.checked ? [...prev, n.id] : prev.filter((id) => id !== n.id)
                        )
                      }
                    />
                    {n.titulo}
                  </label>
                ))}
              </div>
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={savingTema}
              className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold disabled:opacity-50"
            >
              {savingTema ? 'Salvando...' : editingId ? 'Salvar alterações (rascunho)' : 'Criar rascunho'}
            </button>
          </div>
        </form>
      </section>

      {/* Painel de Ciência */}
      <section
        aria-labelledby="ttl-painel-ciencia"
        className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-5 space-y-4"
      >
        <h2 id="ttl-painel-ciencia" className="text-base font-bold text-slate-900 dark:text-slate-100">
          Painel de Ciência por Tema Publicado
        </h2>

        {cienciaPanel.length === 0 ? (
          <p className="text-xs text-slate-500">
            Nenhum tema publicado com exigência de ciência até o momento.
          </p>
        ) : (
          <div className="space-y-4">
            {cienciaPanel.map((item) => (
              <div
                key={item.temaId}
                className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                      {item.titulo} (v{item.versao})
                    </h3>
                    <p className="text-xs text-slate-500">
                      Departamentos: {item.departamentosAfetados.join(', ')} • {item.totalCientes} /{' '}
                      {item.totalAlvo} ciente(s) ({item.percentual}%)
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleExportCienciaCsv(item.temaId)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <Download className="w-3.5 h-3.5" aria-hidden="true" />
                    Exportar CSV
                  </button>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-300">
                      <tr>
                        <th className="text-left p-2">Colaborador</th>
                        <th className="text-left p-2">Departamento</th>
                        <th className="text-left p-2">Status</th>
                        <th className="text-right p-2">Comprovante</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {item.itens.map((row) => (
                        <tr key={`${item.temaId}-${row.usuarioId}`}>
                          <td className="p-2">{row.nome}</td>
                          <td className="p-2">{row.departamento}</td>
                          <td className="p-2 font-mono">
                            {row.ciente ? 'CIENTE' : 'PENDENTE'}
                          </td>
                          <td className="p-2 text-right">
                            {row.ciente ? (
                              <a
                                href={`/api/aprenda-mais/ciencia?format=pdf&temaId=${encodeURIComponent(
                                  item.temaId
                                )}&usuarioId=${encodeURIComponent(row.usuarioId)}`}
                                className="text-blue-600 dark:text-blue-400 hover:underline"
                              >
                                PDF
                              </a>
                            ) : (
                              '—'
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Retenção LGPD (exclusivo MASTER) */}
      {isMaster && (
        <section
          aria-labelledby="ttl-retencao"
          className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-5 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2
                id="ttl-retencao"
                className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2"
              >
                <ShieldAlert className="w-4 h-4 text-purple-600" aria-hidden="true" />
                Governança e Retenção LGPD (exclusivo MASTER)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Ciências e vínculos com Agenda: 5 anos • Simulações salvas e logs: 12 meses.
              </p>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={handlePreviewRetention}
                className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium"
              >
                Consultar vencidos
              </button>
              <button
                type="button"
                onClick={handleExecuteRetention}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                Expurgar dados vencidos
              </button>
            </div>
          </div>

          {retentionPreview && (
            <div className="rounded-xl bg-slate-50 dark:bg-slate-800/50 p-3 text-xs font-mono">
              Simulações expiradas: {retentionPreview.simulacoesExpiradas} | Ciências expiradas:{' '}
              {retentionPreview.cienciasExpiradas} | Vínculos expirados:{' '}
              {retentionPreview.vinculosExpirados}
            </div>
          )}
        </section>
      )}

      <AprendaMaisLegalFooter />
    </div>
  );
}
