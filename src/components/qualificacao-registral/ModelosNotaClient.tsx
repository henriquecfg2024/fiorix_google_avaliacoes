'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  Archive,
  ArrowLeft,
  BookOpen,
  Check,
  CheckCircle2,
  Copy,
  Edit3,
  ExternalLink,
  Loader2,
  Plus,
  RotateCcw,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import { copiarTextoSeguro } from '@/lib/documental/pdfTransfer';
import {
  FATORES_EXIGENCIA_META,
  type FatorExigenciaNota,
} from '@/lib/qualificacao-registral/dossie-workspace';
import type {
  ModeloNotaDevolutivaDTO,
  StatusCuradoriaModelo,
  VigenciaEfetivaModelo,
} from '@/lib/qualificacao-registral/modelos-nota-engine';
import type { QualificacaoRadarNormaDTO } from '@/lib/qualificacao-registral/radar-bridge';

interface ModelosNotaClientProps {
  modelosIniciais: ModeloNotaDevolutivaDTO[];
  normasRadar: QualificacaoRadarNormaDTO[];
  canCurar: boolean;
}

type FiltroVigencia = 'ativos' | 'revisao' | 'arquivados' | 'todos';

const FATORES_ORDENADOS = (
  Object.keys(FATORES_EXIGENCIA_META) as FatorExigenciaNota[]
).sort((a, b) => FATORES_EXIGENCIA_META[a].order - FATORES_EXIGENCIA_META[b].order);

function vigenciaMeta(v: VigenciaEfetivaModelo): { label: string; badgeClass: string } {
  switch (v) {
    case 'VIGENTE':
      return {
        label: 'Vigente',
        badgeClass:
          'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300',
      };
    case 'REVISAO_NORMATIVA':
      return {
        label: 'Revisão Normativa',
        badgeClass:
          'border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300',
      };
    case 'REVISAO_PENDENTE':
      return {
        label: 'Revisão Pendente',
        badgeClass:
          'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300',
      };
    default:
      return {
        label: 'Arquivado',
        badgeClass:
          'border-slate-300 bg-slate-100 text-slate-600 dark:border-white/10 dark:bg-white/5 dark:text-slate-400',
      };
  }
}

export function ModelosNotaClient({
  modelosIniciais,
  normasRadar,
  canCurar,
}: ModelosNotaClientProps) {
  const [modelos, setModelos] = useState<ModeloNotaDevolutivaDTO[]>(modelosIniciais);
  const [busca, setBusca] = useState('');
  const [fatorFiltro, setFatorFiltro] = useState<'TODOS' | FatorExigenciaNota>('TODOS');
  const [vigenciaFiltro, setVigenciaFiltro] = useState<FiltroVigencia>('ativos');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  // Modal de criação/edição
  const [editorAberto, setEditorAberto] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [formCodigo, setFormCodigo] = useState('');
  const [formFator, setFormFator] = useState<FatorExigenciaNota>('FORMALIDADE');
  const [formTitulo, setFormTitulo] = useState('');
  const [formDescricao, setFormDescricao] = useState('');
  const [formBaseLegal, setFormBaseLegal] = useState('');
  const [formNormaId, setFormNormaId] = useState('');
  const [formConferirVigencia, setFormConferirVigencia] = useState(true);
  const [formStatusCuradoria, setFormStatusCuradoria] = useState<StatusCuradoriaModelo>('VIGENTE');

  const showFeedback = (kind: 'ok' | 'err', text: string) => {
    setFeedback({ kind, text });
    if (kind === 'ok') {
      setTimeout(() => {
        setFeedback((prev) => (prev?.text === text ? null : prev));
      }, 4000);
    }
  };

  const kpis = useMemo(() => {
    const vigentes = modelos.filter((m) => m.vigenciaEfetiva === 'VIGENTE').length;
    const revNormativa = modelos.filter((m) => m.vigenciaEfetiva === 'REVISAO_NORMATIVA').length;
    const revPendente = modelos.filter((m) => m.vigenciaEfetiva === 'REVISAO_PENDENTE').length;
    const totalUsos = modelos.reduce((acc, m) => acc + (m.vezesUsada || 0), 0);
    return { vigentes, revNormativa, revPendente, totalUsos };
  }, [modelos]);

  const filtrados = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return modelos.filter((m) => {
      if (vigenciaFiltro === 'ativos' && !m.ativo) return false;
      if (vigenciaFiltro === 'arquivados' && m.ativo) return false;
      if (
        vigenciaFiltro === 'revisao' &&
        m.vigenciaEfetiva !== 'REVISAO_NORMATIVA' &&
        m.vigenciaEfetiva !== 'REVISAO_PENDENTE'
      ) {
        return false;
      }
      if (fatorFiltro !== 'TODOS' && m.fator !== fatorFiltro) return false;
      if (!q) return true;
      return (
        m.codigo.toLowerCase().includes(q) ||
        m.titulo.toLowerCase().includes(q) ||
        m.descricao.toLowerCase().includes(q) ||
        m.baseLegal.toLowerCase().includes(q)
      );
    });
  }, [busca, fatorFiltro, modelos, vigenciaFiltro]);

  const abrirCriacao = () => {
    setEditId(null);
    setFormCodigo('');
    setFormFator('FORMALIDADE');
    setFormTitulo('');
    setFormDescricao('');
    setFormBaseLegal('');
    setFormNormaId('');
    setFormConferirVigencia(true);
    setFormStatusCuradoria('VIGENTE');
    setEditorAberto(true);
    setFeedback(null);
  };

  const abrirEdicao = (m: ModeloNotaDevolutivaDTO) => {
    setEditId(m.id);
    setFormCodigo(m.codigo);
    setFormFator(m.fator);
    setFormTitulo(m.titulo);
    setFormDescricao(m.descricao);
    setFormBaseLegal(m.baseLegal);
    setFormNormaId(m.normaRadarId ?? '');
    setFormConferirVigencia(m.conferirVigencia);
    setFormStatusCuradoria(m.statusCuradoria);
    setEditorAberto(true);
    setFeedback(null);
  };

  const salvarModelo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    setFeedback(null);
    try {
      const payload = editId
        ? {
            id: editId,
            codigo: formCodigo.trim(),
            fator: formFator,
            titulo: formTitulo.trim(),
            descricao: formDescricao.trim(),
            baseLegal: formBaseLegal.trim(),
            normaRadarId: formNormaId ? formNormaId : null,
            conferirVigencia: formConferirVigencia,
            statusCuradoria: formStatusCuradoria,
          }
        : {
            action: 'criar',
            codigo: formCodigo.trim(),
            fator: formFator,
            titulo: formTitulo.trim(),
            descricao: formDescricao.trim(),
            baseLegal: formBaseLegal.trim(),
            normaRadarId: formNormaId ? formNormaId : null,
            conferirVigencia: formConferirVigencia,
            statusCuradoria: formStatusCuradoria,
          };

      const res = await fetch('/api/qualificacao-registral/modelos-nota', {
        method: editId ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || !body?.ok || !body?.modelo) {
        showFeedback('err', body?.error || 'Falha ao salvar modelo de Nota Devolutiva.');
        return;
      }
      const saved = body.modelo as ModeloNotaDevolutivaDTO;
      setModelos((prev) => {
        if (editId) return prev.map((item) => (item.id === saved.id ? saved : item));
        return [saved, ...prev];
      });
      setEditorAberto(false);
      showFeedback('ok', editId ? 'Modelo atualizado com sucesso.' : 'Novo modelo publicado na biblioteca.');
    } catch {
      showFeedback('err', 'Erro de comunicação ao salvar o modelo.');
    } finally {
      setSaving(false);
    }
  };

  const acaoRapida = async (
    m: ModeloNotaDevolutivaDTO,
    patch: { ativo?: boolean; statusCuradoria?: StatusCuradoriaModelo; reconfirmarVigencia?: boolean },
    msgOk: string,
  ) => {
    setSaving(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/qualificacao-registral/modelos-nota', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: m.id, ...patch }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || !body?.ok || !body?.modelo) {
        showFeedback('err', body?.error || 'Não foi possível atualizar o modelo.');
        return;
      }
      const saved = body.modelo as ModeloNotaDevolutivaDTO;
      setModelos((prev) => prev.map((item) => (item.id === saved.id ? saved : item)));
      showFeedback('ok', msgOk);
    } catch {
      showFeedback('err', 'Falha de comunicação ao atualizar o modelo.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-[1440px] space-y-4 p-4 sm:p-6">
      <div
        role="banner"
        className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between dark:border-white/10 dark:bg-[#0B1020]"
      >
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
            <BookOpen className="h-3.5 w-3.5" />
            <span>Qualificação Registral · Biblioteca de Cláusulas</span>
          </div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">
            Modelos de Nota Devolutiva
          </h1>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Redação externa padronizada do 7º RI de São Paulo com trava automática de vigência ligada ao Radar Normativo.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/qualificacao-registral"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-white/10 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Mesa de Qualificação</span>
          </Link>
          {canCurar && (
            <button
              type="button"
              onClick={abrirCriacao}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Novo modelo</span>
            </button>
          )}
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-white/10 dark:bg-[#0B1020]">
          <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Vigentes</div>
          <div className="mt-1 text-2xl font-bold tabular-nums text-emerald-700 dark:text-emerald-300">
            {kpis.vigentes}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-white/10 dark:bg-[#0B1020]">
          <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            Revisão Normativa
          </div>
          <div className="mt-1 text-2xl font-bold tabular-nums text-rose-700 dark:text-rose-300">
            {kpis.revNormativa}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-white/10 dark:bg-[#0B1020]">
          <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            Revisão Pendente
          </div>
          <div className="mt-1 text-2xl font-bold tabular-nums text-amber-700 dark:text-amber-300">
            {kpis.revPendente}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-white/10 dark:bg-[#0B1020]">
          <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            Inserções em Notas
          </div>
          <div className="mt-1 text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
            {kpis.totalUsos}
          </div>
        </div>
      </div>

      {feedback && (
        <div
          className={`flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2 text-xs font-medium ${
            feedback.kind === 'ok'
              ? 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-200'
              : 'border-rose-300 bg-rose-50 text-rose-900 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-200'
          }`}
        >
          <span>{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="cursor-pointer rounded p-0.5 opacity-70 hover:opacity-100"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Barra de filtros */}
      <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-white/10 dark:bg-[#0B1020]">
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Buscar por código (ex.: DISP-001), título, redação ou base legal..."
              className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-white/10 dark:bg-white/5 dark:text-white dark:placeholder:text-slate-500"
            />
          </div>

          <div className="inline-flex flex-wrap gap-1 rounded-lg border border-slate-200 bg-slate-50 p-1 text-[11px] dark:border-white/10 dark:bg-white/5">
            {(
              [
                { id: 'ativos', label: 'Ativos' },
                { id: 'revisao', label: 'Em revisão' },
                { id: 'arquivados', label: 'Arquivados' },
                { id: 'todos', label: 'Todos' },
              ] as const
            ).map((opt) => {
              const active = vigenciaFiltro === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setVigenciaFiltro(opt.id)}
                  className={`cursor-pointer rounded-md px-2.5 py-1 font-semibold transition ${
                    active
                      ? 'bg-indigo-600 text-white'
                      : 'text-slate-600 hover:bg-white dark:text-slate-300 dark:hover:bg-white/10'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setFatorFiltro('TODOS')}
            className={`cursor-pointer rounded-full border px-2.5 py-1 text-[11px] font-semibold transition ${
              fatorFiltro === 'TODOS'
                ? 'border-indigo-600 bg-indigo-600 text-white'
                : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-white/10 dark:bg-white/5 dark:text-slate-300'
            }`}
          >
            Todos os fatores ({modelos.length})
          </button>
          {FATORES_ORDENADOS.map((f) => {
            const active = fatorFiltro === f;
            return (
              <button
                key={f}
                type="button"
                onClick={() => setFatorFiltro(f)}
                className={`cursor-pointer rounded-full border px-2.5 py-1 text-[11px] font-semibold transition ${
                  active
                    ? 'border-indigo-600 bg-indigo-600 text-white'
                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-white/10 dark:bg-white/5 dark:text-slate-300'
                }`}
              >
                {FATORES_EXIGENCIA_META[f].label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Lista de Modelos */}
      {filtrados.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500 dark:border-white/15 dark:bg-[#0B1020] dark:text-slate-400">
          Nenhum modelo encontrado com os filtros selecionados.
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {filtrados.map((m) => {
            const vMeta = vigenciaMeta(m.vigenciaEfetiva);
            const fMeta = FATORES_EXIGENCIA_META[m.fator];
            const isCopied = copiedId === m.id;
            return (
              <div
                key={m.id}
                className="flex flex-col justify-between space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/10 dark:bg-[#0B1020]"
              >
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded-md bg-slate-900 px-2 py-0.5 font-mono text-[11px] font-bold text-white dark:bg-indigo-600">
                        {m.codigo}
                      </span>
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-bold leading-none ${fMeta.badgeClass}`}
                      >
                        {fMeta.label}
                      </span>
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-bold leading-none ${vMeta.badgeClass}`}
                      >
                        {vMeta.label}
                      </span>
                    </div>
                    <span className="font-mono text-[10.5px] text-slate-500 dark:text-slate-400">
                      {m.vezesUsada} uso(s)
                    </span>
                  </div>

                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">{m.titulo}</h2>
                  <p className="whitespace-pre-wrap text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                    {m.descricao}
                  </p>

                  {m.baseLegal && (
                    <div className="text-[11px] italic text-slate-600 dark:text-slate-400">
                      <strong>Base legal:</strong> {m.baseLegal}
                      {m.conferirVigencia ? ' · [conferir vigência atual]' : ''}
                    </div>
                  )}

                  {m.normaRadar && (
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-indigo-700 dark:text-indigo-300">
                      <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                      <span>Vinculada a {m.normaRadar.identificacao}</span>
                      {m.normaRadar.fonteUrl && (
                        <a
                          href={m.normaRadar.fonteUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-0.5 underline hover:opacity-80"
                        >
                          <span>Fonte</span>
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                    </div>
                  )}

                  {m.motivoRevisaoNormativa && (
                    <div className="flex items-start gap-1.5 rounded-lg border border-rose-300 bg-rose-50 px-2.5 py-2 text-[11px] font-medium text-rose-900 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-200">
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      <span>{m.motivoRevisaoNormativa}</span>
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 dark:border-white/10">
                  <div className="text-[10.5px] text-slate-500 dark:text-slate-400">
                    {m.curadoPorNome ? `Curado por ${m.curadoPorNome}` : 'Sem curadoria registrada'}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={async () => {
                        const ok = await copiarTextoSeguro(
                          `${m.titulo}\n${m.descricao}${m.baseLegal ? `\nFundamento: ${m.baseLegal}` : ''}`,
                        );
                        if (ok) {
                          setCopiedId(m.id);
                          setTimeout(() => setCopiedId((prev) => (prev === m.id ? null : prev)), 1800);
                        }
                      }}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-white/10 dark:bg-white/5 dark:text-slate-200"
                    >
                      {isCopied ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
                      <span>{isCopied ? 'Copiado!' : 'Copiar'}</span>
                    </button>

                    {canCurar && (
                      <>
                        {(m.vigenciaEfetiva === 'REVISAO_NORMATIVA' ||
                          m.vigenciaEfetiva === 'REVISAO_PENDENTE') && (
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() =>
                              void acaoRapida(
                                m,
                                { reconfirmarVigencia: true, ativo: true },
                                `Vigência de ${m.codigo} reconfirmada.`,
                              )
                            }
                            className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-emerald-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                          >
                            <CheckCircle2 className="h-3 w-3" />
                            <span>Reconfirmar</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => abrirEdicao(m)}
                          className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-200"
                        >
                          <Edit3 className="h-3 w-3" />
                          <span>Editar</span>
                        </button>
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() =>
                            void acaoRapida(
                              m,
                              {
                                ativo: !m.ativo,
                                statusCuradoria: m.ativo ? 'ARQUIVADO' : 'VIGENTE',
                              },
                              m.ativo
                                ? `Modelo ${m.codigo} arquivado.`
                                : `Modelo ${m.codigo} reativado.`,
                            )
                          }
                          className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-100 disabled:opacity-50 dark:border-white/10 dark:bg-white/5 dark:text-slate-300"
                        >
                          {m.ativo ? <Archive className="h-3 w-3" /> : <RotateCcw className="h-3 w-3" />}
                          <span>{m.ativo ? 'Arquivar' : 'Reativar'}</span>
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal de Criação / Edição */}
      {editorAberto && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm">
          <form
            onSubmit={salvarModelo}
            className="max-h-[90vh] w-full max-w-xl space-y-3 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-white/15 dark:bg-[#0B1020]"
          >
            <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-3 dark:border-white/10">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                {editId ? `Editar Modelo ${formCodigo}` : 'Novo Modelo de Nota Devolutiva'}
              </h2>
              <button
                type="button"
                onClick={() => setEditorAberto(false)}
                className="cursor-pointer rounded-lg p-1 text-slate-500 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/10"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                  Código *
                </label>
                <input
                  type="text"
                  required
                  value={formCodigo}
                  onChange={(e) => setFormCodigo(e.target.value.toUpperCase())}
                  placeholder="Ex.: DISP-003"
                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-white/10 dark:bg-white/5 dark:text-white"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                  Fator *
                </label>
                <select
                  value={formFator}
                  onChange={(e) => setFormFator(e.target.value as FatorExigenciaNota)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-white/10 dark:bg-white/5 dark:text-white"
                >
                  {FATORES_ORDENADOS.map((f) => (
                    <option key={f} value={f}>
                      {FATORES_EXIGENCIA_META[f].label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                Título objetivo *
              </label>
              <input
                type="text"
                required
                value={formTitulo}
                onChange={(e) => setFormTitulo(e.target.value)}
                placeholder="Ex.: Apresentar certidão atualizada do Registro Civil"
                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-white/10 dark:bg-white/5 dark:text-white"
              />
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                Redação externa (exibida à Parte no .docx) *
              </label>
              <textarea
                required
                rows={4}
                value={formDescricao}
                onChange={(e) => setFormDescricao(e.target.value)}
                placeholder="Redija em linguagem clara, objetiva e cortês, sem anotações internas..."
                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs leading-relaxed text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-white/10 dark:bg-white/5 dark:text-white"
              />
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                Base legal
              </label>
              <input
                type="text"
                value={formBaseLegal}
                onChange={(e) => setFormBaseLegal(e.target.value)}
                placeholder="Ex.: LRP (Lei nº 6.015/1973), arts. 195 e 237"
                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-white/10 dark:bg-white/5 dark:text-white"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                  Vincular ao Radar Normativo (opcional)
                </label>
                <select
                  value={formNormaId}
                  onChange={(e) => setFormNormaId(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-white/10 dark:bg-white/5 dark:text-white"
                >
                  <option value="">Sem vínculo automático</option>
                  {normasRadar.map((n) => (
                    <option key={n.id} value={n.id}>
                      {n.identificacao} — {n.titulo.slice(0, 48)}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                  Status de curadoria
                </label>
                <select
                  value={formStatusCuradoria}
                  onChange={(e) => setFormStatusCuradoria(e.target.value as StatusCuradoriaModelo)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-white/10 dark:bg-white/5 dark:text-white"
                >
                  <option value="VIGENTE">Vigente</option>
                  <option value="REVISAO_PENDENTE">Revisão Pendente</option>
                  <option value="ARQUIVADO">Arquivado</option>
                </select>
              </div>
            </div>

            <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={formConferirVigencia}
                onChange={(e) => setFormConferirVigencia(e.target.checked)}
                className="h-3.5 w-3.5 accent-indigo-600"
              />
              <span>Sinalizar conferência de vigência normativa atual ao inserir na nota</span>
            </label>

            <div className="flex items-center justify-end gap-2 border-t border-slate-200 pt-3 dark:border-white/10">
              <button
                type="button"
                onClick={() => setEditorAberto(false)}
                className="cursor-pointer rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-white/10 dark:bg-white/5 dark:text-slate-200"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>{editId ? 'Salvar alterações' : 'Publicar modelo'}</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
