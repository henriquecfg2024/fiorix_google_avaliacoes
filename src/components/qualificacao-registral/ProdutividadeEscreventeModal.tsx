'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  BarChart3,
  Calendar,
  CheckCircle2,
  FileDown,
  Loader2,
  RefreshCw,
  X,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  type PeriodoProdutividadeEscrevente,
  type ProdutividadeEscreventeDTO,
} from '@/lib/qualificacao-registral/produtividade-escrevente-engine';
import { gerarRelatorioProdutividadePdf } from '@/lib/qualificacao-registral/produtividade-pdf';

interface ProdutividadeEscreventeModalProps {
  open: boolean;
  onClose: () => void;
}

const PERIODOS: ReadonlyArray<{
  value: Exclude<PeriodoProdutividadeEscrevente, 'data'>;
  label: string;
}> = [
  { value: 'hoje', label: 'Hoje' },
  { value: '7d', label: '7 dias' },
  { value: '15d', label: '15 dias' },
  { value: '30d', label: '30 dias' },
  { value: 'mes_atual', label: 'Mês atual' },
];

function formatDateTimeBr(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getHojeBrtIso(): string {
  const shifted = new Date(Date.now() - 3 * 60 * 60 * 1000);
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const d = String(shifted.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function ProdutividadeEscreventeModal({
  open,
  onClose,
}: ProdutividadeEscreventeModalProps) {
  const [periodo, setPeriodo] = useState<PeriodoProdutividadeEscrevente>('hoje');
  const [dataRef, setDataRef] = useState<string>(() => getHojeBrtIso());
  const [dados, setDados] = useState<ProdutividadeEscreventeDTO | null>(null);
  const [loading, setLoading] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [destinatarioGestor, setDestinatarioGestor] = useState('');
  const [observacaoEscrevente, setObservacaoEscrevente] = useState('');
  const [gerandoPdf, setGerandoPdf] = useState(false);
  const [msgSucessoPdf, setMsgSucessoPdf] = useState<string | null>(null);

  const carregarProdutividade = useCallback(
    async (p: PeriodoProdutividadeEscrevente, d: string) => {
      setLoading(true);
      setErro(null);
      setMsgSucessoPdf(null);
      try {
        const qs = new URLSearchParams({ periodo: p });
        if (p === 'data' && d) qs.set('data', d);
        const res = await fetch(
          `/api/qualificacao-registral/produtividade-escrevente?${qs.toString()}`,
          { cache: 'no-store' },
        );
        const body = await res.json().catch(() => null);
        if (!res.ok || !body?.ok || !body?.produtividade) {
          setErro(body?.error || 'Não foi possível carregar sua produtividade.');
          return;
        }
        setDados(body.produtividade as ProdutividadeEscreventeDTO);
      } catch {
        setErro('Erro de rede ao consultar produtividade.');
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    if (!open) return;
    void carregarProdutividade(periodo, dataRef);
  }, [open, periodo, dataRef, carregarProdutividade]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const handleGerarPdf = () => {
    if (!dados || gerandoPdf) return;
    setGerandoPdf(true);
    setMsgSucessoPdf(null);
    try {
      const nomeArquivo = gerarRelatorioProdutividadePdf(dados, {
        destinatarioGestor: destinatarioGestor.trim() || undefined,
        observacaoEscrevente: observacaoEscrevente.trim() || undefined,
      });
      setMsgSucessoPdf(`PDF gerado com sucesso: ${nomeArquivo}`);
    } catch {
      setErro('Não foi possível gerar o PDF do relatório.');
    } finally {
      setGerandoPdf(false);
    }
  };

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-produtividade-titulo"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-3 backdrop-blur-xs sm:p-5"
      onClick={onClose}
    >
      <div
        className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-white/10 dark:bg-[#0B1020]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Cabeçalho */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50/80 px-5 py-3.5 dark:border-white/10 dark:bg-white/[0.03]">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-indigo-200 bg-indigo-50 text-indigo-700 dark:border-indigo-500/35 dark:bg-indigo-500/15 dark:text-indigo-300">
              <BarChart3 className="h-4.5 w-4.5" />
            </div>
            <div>
              <h2
                id="modal-produtividade-titulo"
                className="text-sm font-bold text-slate-900 sm:text-base dark:text-white"
              >
                Minha Produtividade Diária
              </h2>
              <p className="text-[11px] text-slate-600 dark:text-slate-400">
                {dados
                  ? `${dados.escrevente.nome} · ${dados.escrevente.papelRegistralLabel} · ${dados.periodo.label}`
                  : 'Indicadores pessoais para acompanhamento e envio em PDF ao Gestor'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={loading}
              onClick={() => void carregarProdutividade(periodo, dataRef)}
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 disabled:opacity-60 dark:border-white/10 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Atualizar</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar produtividade"
              className="cursor-pointer rounded-lg p-1.5 text-slate-500 transition hover:bg-slate-200/70 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Conteúdo rolável */}
        <div className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-5">
          {/* Filtros de Período e Data */}
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              {PERIODOS.map((opt) => {
                const ativo = periodo === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setPeriodo(opt.value)}
                    className={`cursor-pointer rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
                      ativo
                        ? 'border-indigo-600 bg-indigo-600 text-white shadow-xs'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-white/10 dark:bg-white/5 dark:text-slate-300 dark:hover:bg-white/10'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            <label className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-700 dark:border-white/10 dark:bg-white/5 dark:text-slate-300">
              <Calendar className="h-3.5 w-3.5 text-slate-500" />
              <span className="font-medium">Data:</span>
              <input
                type="date"
                value={dataRef}
                onChange={(e) => {
                  const val = e.target.value;
                  setDataRef(val);
                  if (val) setPeriodo('data');
                }}
                className="bg-transparent font-mono text-xs outline-none"
              />
            </label>
          </div>

          {erro && (
            <div className="rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-900 dark:border-rose-500/35 dark:bg-rose-500/15 dark:text-rose-200">
              {erro}
            </div>
          )}

          {loading && !dados ? (
            <div className="flex items-center justify-center gap-2 py-12 text-xs text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />
              <span>Carregando sua produtividade...</span>
            </div>
          ) : dados ? (
            <>
              {/* 4 KPIs */}
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs dark:border-white/10 dark:bg-white/[0.03]">
                  <div className="h-1 w-8 rounded-full bg-indigo-600" />
                  <div className="mt-2 text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Protocolos Trabalhados
                  </div>
                  <div className="mt-1 font-mono text-2xl font-bold text-slate-900 dark:text-white">
                    {dados.kpis.protocolosTrabalhados}
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                    Média: {dados.kpis.mediaDiaria.toLocaleString('pt-BR')} / dia
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs dark:border-white/10 dark:bg-white/[0.03]">
                  <div className="h-1 w-8 rounded-full bg-emerald-600" />
                  <div className="mt-2 text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Conferidos / Homologados
                  </div>
                  <div className="mt-1 font-mono text-2xl font-bold text-emerald-700 dark:text-emerald-300">
                    {dados.kpis.conferidosHomologados}
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                    Prontos para lavratura
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs dark:border-white/10 dark:bg-white/[0.03]">
                  <div className="h-1 w-8 rounded-full bg-rose-600" />
                  <div className="mt-2 text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Notas Devolutivas
                  </div>
                  <div className="mt-1 font-mono text-2xl font-bold text-rose-700 dark:text-rose-300">
                    {dados.kpis.notasDevolutivas}
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                    Em análise: {dados.kpis.emAndamento}
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs dark:border-white/10 dark:bg-white/[0.03]">
                  <div className="h-1 w-8 rounded-full bg-amber-500" />
                  <div className="mt-2 text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Taxa de Conclusão
                  </div>
                  <div className="mt-1 font-mono text-2xl font-bold text-slate-900 dark:text-white">
                    {dados.kpis.taxaConclusaoPct}%
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                    Exportados: {dados.kpis.documentosExportados} · Eventos:{' '}
                    {dados.kpis.totalEventos}
                  </div>
                </div>
              </div>

              {/* Gráficos */}
              <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
                <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs lg:col-span-7 dark:border-white/10 dark:bg-white/[0.03]">
                  <div className="mb-3 text-xs font-bold text-slate-900 dark:text-white">
                    {dados.periodo.modoGrafico === 'HORARIO'
                      ? 'Evolução da Produtividade por Hora'
                      : 'Evolução Diária de Protocolos'}
                  </div>
                  <div className="h-56 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={dados.serieGrafico}
                        margin={{ top: 6, right: 8, left: -20, bottom: 0 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.25} />
                        <XAxis
                          dataKey="label"
                          tick={{ fontSize: 10 }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <YAxis
                          allowDecimals={false}
                          tick={{ fontSize: 10 }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <Tooltip
                          contentStyle={{
                            borderRadius: '10px',
                            border: '1px solid #e2e8f0',
                            fontSize: '11px',
                          }}
                        />
                        <Legend wrapperStyle={{ fontSize: '11px' }} />
                        <Bar
                          dataKey="conferidos"
                          name="Conferidos"
                          stackId="prod"
                          fill="#059669"
                          radius={[0, 0, 0, 0]}
                        />
                        <Bar
                          dataKey="notasDevolutivas"
                          name="Notas Dev."
                          stackId="prod"
                          fill="#E11D48"
                          radius={[0, 0, 0, 0]}
                        />
                        <Bar
                          dataKey="emAnalise"
                          name="Em análise"
                          stackId="prod"
                          fill="#2563EB"
                          radius={[4, 4, 0, 0]}
                        />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 shadow-xs lg:col-span-5 dark:border-white/10 dark:bg-white/[0.03]">
                  <div className="space-y-3">
                    <div className="text-xs font-bold text-slate-900 dark:text-white">
                      Distribuição por Resultado
                    </div>
                    {dados.distribuicaoStatus.map((item) => (
                      <div key={item.chave} className="space-y-1">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="inline-flex items-center gap-1.5 font-medium text-slate-700 dark:text-slate-300">
                            <span
                              className="h-2.5 w-2.5 rounded-full"
                              style={{ backgroundColor: item.corHex }}
                            />
                            {item.label}
                          </span>
                          <span className="font-mono font-bold text-slate-900 dark:text-white">
                            {item.quantidade} ({item.percentual}%)
                          </span>
                        </div>
                        <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-white/10">
                          <div
                            className="h-full rounded-full transition-all"
                            style={{
                              width: `${Math.min(100, item.percentual)}%`,
                              backgroundColor: item.corHex,
                            }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-600 dark:border-white/10 dark:bg-white/5 dark:text-slate-300">
                    Os números exibem apenas os seus registros individuais no período selecionado.
                  </div>
                </div>
              </div>

              {/* Barra de exportação PDF para enviar ao Gestor */}
              <div className="space-y-3 rounded-xl border border-indigo-200 bg-indigo-50/60 p-3.5 dark:border-indigo-500/30 dark:bg-indigo-500/10">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-bold text-indigo-950 dark:text-indigo-100">
                      Relatório em PDF para o Gestor
                    </div>
                    <p className="text-[11px] text-indigo-800/80 dark:text-indigo-200/80">
                      Gera documento A4 com gráficos vetoriais, KPIs e relação dos protocolos trabalhados.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={gerandoPdf}
                    onClick={handleGerarPdf}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {gerandoPdf ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <FileDown className="h-3.5 w-3.5" />
                    )}
                    <span>Gerar Relatório em PDF</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <input
                    type="text"
                    maxLength={120}
                    value={destinatarioGestor}
                    onChange={(e) => setDestinatarioGestor(e.target.value)}
                    placeholder="Destinatário / Gestor (opcional — ex.: Oficial Substituto)"
                    className="rounded-lg border border-indigo-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none dark:border-white/15 dark:bg-slate-900/60 dark:text-white"
                  />
                  <input
                    type="text"
                    maxLength={300}
                    value={observacaoEscrevente}
                    onChange={(e) => setObservacaoEscrevente(e.target.value)}
                    placeholder="Observação para constar no PDF (opcional)"
                    className="rounded-lg border border-indigo-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none dark:border-white/15 dark:bg-slate-900/60 dark:text-white"
                  />
                </div>

                {msgSucessoPdf && (
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-800 dark:text-emerald-300">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                    <span>{msgSucessoPdf}</span>
                  </div>
                )}
              </div>

              {/* Tabela detalhada */}
              <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-white/10 dark:bg-white/[0.02]">
                <div className="border-b border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-bold text-slate-800 dark:border-white/10 dark:bg-white/[0.04] dark:text-slate-200">
                  Protocolos trabalhados ({dados.protocolosDetalhados.length})
                </div>
                {dados.protocolosDetalhados.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                    Nenhuma movimentação encontrada para este período.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[600px] text-left text-xs">
                      <thead className="border-b border-slate-200 bg-slate-50/60 text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:border-white/10 dark:bg-white/[0.02] dark:text-slate-400">
                        <tr>
                          <th className="px-3.5 py-2">Protocolo</th>
                          <th className="px-3.5 py-2">Natureza</th>
                          <th className="px-3.5 py-2">Matrícula(s)</th>
                          <th className="px-3.5 py-2">Situação</th>
                          <th className="px-3.5 py-2 text-center">Ações</th>
                          <th className="px-3.5 py-2 text-right">Última atividade</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                        {dados.protocolosDetalhados.map((p) => (
                          <tr
                            key={p.numeroProtocolo}
                            className="hover:bg-slate-50/70 dark:hover:bg-white/[0.03]"
                          >
                            <td className="px-3.5 py-2 font-mono font-bold text-slate-900 dark:text-white">
                              {p.numeroProtocolo}
                            </td>
                            <td className="max-w-[260px] truncate px-3.5 py-2 text-slate-700 dark:text-slate-300">
                              {p.naturezaTitulo || '—'}
                            </td>
                            <td className="px-3.5 py-2 font-mono text-[11px] text-slate-600 dark:text-slate-400">
                              {p.matriculas.length > 0 ? p.matriculas.slice(0, 3).join(', ') : '—'}
                            </td>
                            <td className="px-3.5 py-2">
                              <span
                                className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                                  p.statusCanonico === 'HOMOLOGADO_PARA_WEBRI' ||
                                  p.statusCanonico === 'CONCLUIDO_WEBRI'
                                    ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-500/35 dark:bg-emerald-500/15 dark:text-emerald-200'
                                    : p.statusCanonico === 'DEVOLVIDO_NOTA'
                                      ? 'border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-500/35 dark:bg-rose-500/15 dark:text-rose-200'
                                      : 'border-sky-300 bg-sky-50 text-sky-800 dark:border-sky-500/35 dark:bg-sky-500/15 dark:text-sky-200'
                                }`}
                              >
                                {p.statusLabel}
                              </span>
                            </td>
                            <td className="px-3.5 py-2 text-center font-mono text-slate-700 dark:text-slate-300">
                              {p.acoesNoPeriodo}
                            </td>
                            <td className="px-3.5 py-2 text-right font-mono text-[11px] text-slate-500 dark:text-slate-400">
                              {formatDateTimeBr(p.ultimaAcaoEmIso)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}
