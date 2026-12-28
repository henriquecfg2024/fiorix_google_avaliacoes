'use client';

import React, { useState, useEffect, useRef } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import {
  Maximize2,
  Minimize2,
  BookOpen,
  CheckSquare,
  ShieldCheck,
  AlertTriangle,
  Clock,
  Printer,
  Sparkles,
  UserCheck,
  HelpCircle,
  Plus,
  ArrowLeft,
  Check,
  Calendar,
  FileText,
  Sun,
  Moon,
  ExternalLink,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';
import {
  ITDetailData,
  registrarCienciaIt,
  delegarGuardiaoTemporario,
  adicionarFaqExcecao,
} from '@/app/actions/its';
import { UniversalITUploader } from './UniversalITUploader';
import { ItDiffModal } from './ItDiffModal';

export function ItDetailViewClient({ initialData }: { initialData: ITDetailData }) {
  const [data, setData] = useState<ITDetailData>(initialData);
  const { it, currentUser, isGuardiao, minhaCiencia, equipeCiencias, colegasDepto } = data;
  const canViewGovernanceCards = ['SUBSTITUTO', 'ADMIN', 'MASTER'].includes(
    String(currentUser?.role || '').toUpperCase()
  );

  // Modos de Exibição
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [viewMode, setViewMode] = useState<'a4' | 'checklist'>('a4');
  const [readerTheme, setReaderTheme] = useState<'paper' | 'dark'>('paper');
  const [zoomLevel, setZoomLevel] = useState(100);
  const [scrollProgress, setScrollProgress] = useState(0);

  // Checklists marcados pelo usuário durante a sessão
  const [checkedSteps, setCheckedSteps] = useState<Set<number>>(new Set());

  // Modais
  const [uploaderOpen, setUploaderOpen] = useState(false);
  const [diffModalOpen, setDiffModalOpen] = useState(false);
  const [parsedDataForDiff, setParsedDataForDiff] = useState<{ tipoDetectado: string; nomeArquivo: string; hashSha256: string; arquivoOriginalUrl?: string; itensExtraidos: { objetivo: string; responsavel: string; quandoUsar?: string; procedimento: Array<{ ordem: number; titulo: string; desc: string }>; checklist: string[]; errosComuns: string[] } } | null>(null);
  const [delegarModalOpen, setDelegarModalOpen] = useState(false);
  const [substitutoId, setSubstitutoId] = useState('');
  const [substitutoAte, setSubstitutoAte] = useState('');
  const [faqModalOpen, setFaqModalOpen] = useState(false);
  const [novaPergunta, setNovaPergunta] = useState('');
  const [novaResposta, setNovaResposta] = useState('');
  const [registrandoCiencia, setRegistrandoCiencia] = useState(false);

  // Referência do scroll da página
  const containerRef = useRef<HTMLDivElement>(null);

  // Monitorar Scroll para barra de leitura
  useEffect(() => {
    const handleScroll = () => {
      const el = containerRef.current || document.documentElement;
      const totalHeight = el.scrollHeight - el.clientHeight;
      if (totalHeight > 0) {
        const progress = Math.min(100, Math.max(0, (el.scrollTop / totalHeight) * 100));
        setScrollProgress(progress);
      }
    };

    const target = isFullscreen && containerRef.current ? containerRef.current : window;
    target.addEventListener('scroll', handleScroll, { passive: true });
    return () => target.removeEventListener('scroll', handleScroll);
  }, [isFullscreen]);

  // Atalhos de teclado (F = Tela Cheia, Esc = Sair) + Fullscreen API
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === 'f' && !['INPUT', 'TEXTAREA'].includes((e.target as HTMLElement).tagName)) {
        e.preventDefault();
        toggleFullscreen();
      }
      // Esc é tratado nativamente pela Fullscreen API
    };

    const handleFullscreenChange = () => {
      setIsFullscreen(!!document.fullscreenElement);
    };

    window.addEventListener('keydown', handleKeyDown);
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
    };
  }, []);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      // Entra em tela cheia usando o container do componente
      const el = containerRef.current;
      if (el && el.requestFullscreen) {
        el.requestFullscreen().catch(() => {
          // Fallback CSS se a API falhar
          setIsFullscreen(prev => !prev);
        });
      } else {
        setIsFullscreen(prev => !prev);
      }
    } else {
      document.exitFullscreen().catch(() => {
        setIsFullscreen(false);
      });
    }
  };

  // Toggle do passo no checklist
  const toggleStep = (ordem: number) => {
    setCheckedSteps((prev) => {
      const next = new Set(prev);
      if (next.has(ordem)) next.delete(ordem);
      else next.add(ordem);
      return next;
    });
  };

  // Registrar Ciência
  const handleRegistrarCiencia = async () => {
    setRegistrandoCiencia(true);
    try {
      await registrarCienciaIt(it.id, it.versao);
      toast.success(`Ciência registrada com sucesso na versão v${it.versao}!`);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('fiorix:navigation-stats-updated'));
      }
      setData((prev) => ({
        ...prev,
        minhaCiencia: {
          status: 'ciente',
          cienteEm: new Date().toLocaleString('pt-BR'),
        },
      }));
    } catch (err: unknown) {
      toast.error('Erro ao registrar ciência: ' + ((err instanceof Error ? err.message : String(err)) || 'Erro desconhecido.'));
    } finally {
      setRegistrandoCiencia(false);
    }
  };

  // Salvar Delegação de Férias
  const handleSalvarDelegacao = async () => {
    if (!substitutoId || !substitutoAte) {
      toast.error('Selecione o substituto e a data limite da delegação.');
      return;
    }
    try {
      await delegarGuardiaoTemporario(it.id, substitutoId, substitutoAte);
      const subNome = colegasDepto.find((c) => c.id === substitutoId)?.name;
      toast.success(`Custódia transferida para ${subNome} até ${new Date(substitutoAte).toLocaleDateString('pt-BR')}!`);
      setDelegarModalOpen(false);
      setData((prev) => ({
        ...prev,
        it: {
          ...prev.it,
          substitutoId,
          substitutoNome: subNome,
          substitutoAte,
        },
      }));
    } catch (err: unknown) {
      toast.error('Erro ao delegar custódia: ' + ((err instanceof Error ? err.message : String(err)) || 'Erro desconhecido.'));
    }
  };

  // Adicionar Caso Prático no FAQ
  const handleAdicionarFaq = async () => {
    if (!novaPergunta.trim() || !novaResposta.trim()) {
      toast.error('Preencha a dúvida frequente e a orientação de solução.');
      return;
    }
    try {
      await adicionarFaqExcecao(it.id, novaPergunta, novaResposta);
      toast.success('Caso prático adicionado ao FAQ da IT!');
      setFaqModalOpen(false);
      setData((prev) => ({
        ...prev,
        it: {
          ...prev.it,
          faqExcecoes: [...(prev.it.faqExcecoes || []), { pergunta: novaPergunta, resposta: novaResposta }],
        },
      }));
      setNovaPergunta('');
      setNovaResposta('');
    } catch (err: unknown) {
      toast.error('Erro ao salvar caso no FAQ: ' + ((err instanceof Error ? err.message : String(err)) || 'Erro desconhecido.'));
    }
  };

  // Imprimir Guia de Mesa
  const handlePrint = () => {
    window.print();
  };

  // Cores do Termômetro
  const termometroColor =
    it.diasSemRevisao <= 60
      ? 'text-emerald-800 bg-emerald-50 border-emerald-200 dark:text-emerald-300 dark:bg-emerald-500/15 dark:border-emerald-500/30'
      : it.diasSemRevisao <= 120
      ? 'text-amber-800 bg-amber-50 border-amber-300 dark:text-amber-200 dark:bg-amber-500/15 dark:border-amber-500/30'
      : 'text-rose-800 bg-rose-50 border-rose-300 dark:text-rose-200 dark:bg-rose-500/15 dark:border-rose-500/30';

  const termometroTexto =
    it.diasSemRevisao <= 60
      ? 'Em dia'
      : it.diasSemRevisao <= 120
      ? 'Revisão sugerida'
      : 'Revisão pendente';

  // Cálculos de Ciências da Equipe
  const totalEquipe = equipeCiencias.length;
  const cientesCount = equipeCiencias.filter((c) => c.status === 'ciente').length;
  const porcentagemCiencia = totalEquipe > 0 ? Math.round((cientesCount / totalEquipe) * 100) : 100;

  return (
    <div
      ref={containerRef}
      className={`relative min-h-screen text-slate-900 dark:text-white bg-slate-50 dark:bg-[#070A12] transition-all ${
        isFullscreen ? 'fixed inset-0 z-[9999] bg-slate-50 dark:bg-[#070A12] overflow-y-auto p-4 sm:p-8' : 'p-4 sm:p-6 lg:p-8'
      }`}
    >
      {/* Barra de Progresso Fina no Topo (Leitura) */}
      <div className="fixed top-0 left-0 right-0 h-1 bg-slate-200 dark:bg-zinc-800 z-50">
        <div
          className="h-full bg-emerald-500 transition-all duration-150"
          style={{ width: `${scrollProgress}%` }}
        />
      </div>

      {/* Barra de Controles Superiores (Zen Bar quando Fullscreen ou Barra Padrão) */}
      <div className="max-w-4xl mx-auto flex flex-wrap items-center justify-between gap-4 mb-6 print:hidden">
        <div className="flex items-center gap-3">
          <Link
            href="/minha-it"
            className="flex items-center gap-1.5 text-xs text-slate-600 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-white px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:border-slate-300 dark:bg-zinc-900 dark:border-zinc-800 dark:hover:border-zinc-700 transition-all mr-1 shadow-xs"
            title="Voltar para Minhas Instruções de Trabalho"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Voltar
          </Link>
          <span className="text-xs font-mono font-bold px-2.5 py-1 rounded bg-slate-100 text-emerald-700 border border-slate-200 dark:bg-zinc-800 dark:text-emerald-400 dark:border-zinc-700">
            {it.codigo}
          </span>
          <span className="text-xs text-slate-600 dark:text-zinc-400 font-mono">v{it.versao}</span>
          <span className="text-xs text-slate-400 dark:text-zinc-600">•</span>
          <span className="text-xs text-slate-600 dark:text-zinc-400">{it.departamento}</span>
        </div>

        <div className="flex items-center gap-2">
          {/* Alternador Modo A4 vs Checklist */}
          <div className="flex items-center bg-white border border-slate-200 dark:bg-zinc-900 dark:border-zinc-800 rounded-lg p-0.5 shadow-xs">
            <button
              onClick={() => setViewMode('a4')}
              className={`flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-md font-medium transition-all cursor-pointer ${
                viewMode === 'a4'
                  ? 'bg-emerald-50 text-emerald-700 dark:bg-zinc-800 dark:text-emerald-400 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-white'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5" /> Modo A4 Oficial
            </button>
            <button
              onClick={() => setViewMode('checklist')}
              className={`flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-md font-medium transition-all cursor-pointer ${
                viewMode === 'checklist'
                  ? 'bg-emerald-50 text-emerald-700 dark:bg-zinc-800 dark:text-emerald-400 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-white'
              }`}
            >
              <CheckSquare className="w-3.5 h-3.5" /> Checklist de Bancada
            </button>
          </div>

          {/* Alternador de Tema Claro / Escuro da Folha */}
          <button
            onClick={() => setReaderTheme((prev) => (prev === 'paper' ? 'dark' : 'paper'))}
            title={readerTheme === 'paper' ? 'Mudar para Tema Escuro' : 'Mudar para Papel A4 Claro'}
            className="p-2 rounded-lg bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 hover:text-slate-900 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-300 dark:hover:text-white transition-colors shadow-xs cursor-pointer"
          >
            {readerTheme === 'paper' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4 text-amber-500" />}
          </button>

          {/* Controles de Zoom */}
          <div className="hidden sm:flex items-center bg-white border border-slate-200 text-slate-700 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-300 rounded-lg px-2 py-1 text-xs gap-1 shadow-xs">
            <button
              onClick={() => setZoomLevel((z) => Math.max(85, z - 10))}
              className="hover:text-slate-900 dark:hover:text-white px-1 font-mono cursor-pointer"
            >
              A-
            </button>
            <span className="text-[10px] text-slate-500 dark:text-zinc-400 font-mono">{zoomLevel}%</span>
            <button
              onClick={() => setZoomLevel((z) => Math.min(130, z + 10))}
              className="hover:text-slate-900 dark:hover:text-white px-1 font-mono cursor-pointer"
            >
              A+
            </button>
          </div>

          {/* Imprimir Guia de Mesa */}
          <button
            onClick={handlePrint}
            title="Imprimir Guia Rápido de Mesa"
            className="p-2 rounded-lg bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 hover:text-slate-900 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-300 dark:hover:text-white transition-colors shadow-xs cursor-pointer"
          >
            <Printer className="w-4 h-4" />
          </button>

          {/* Botão Tela Cheia */}
          <Button
            variant="outline"
            size="sm"
            onClick={toggleFullscreen}
            className="text-xs border-slate-200 bg-white text-slate-700 hover:bg-slate-50 hover:text-slate-900 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:text-white gap-1.5 shadow-xs"
          >
            {isFullscreen ? (
              <>
                <Minimize2 className="w-3.5 h-3.5" /> Sair (Esc)
              </>
            ) : (
              <>
                <Maximize2 className="w-3.5 h-3.5" /> Tela Cheia (F)
              </>
            )}
          </Button>
        </div>
      </div>

      {/* Card do Responsável e Status de Vigência */}
      {canViewGovernanceCards && (
      <div className="max-w-4xl mx-auto mb-6 bg-white border border-slate-200 dark:bg-[#111827] dark:border-white/10 rounded-2xl p-5 shadow-sm print:hidden">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-700 dark:bg-emerald-500/10 dark:border-emerald-500/30 dark:text-emerald-400 flex items-center justify-center font-bold text-lg shrink-0">
              {it.guardiaoNome ? it.guardiaoNome.slice(0, 2).toUpperCase() : '7R'}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 uppercase tracking-wider flex items-center gap-1">
                  <ShieldCheck className="w-3.5 h-3.5" /> Responsável pela IT:
                </span>
                <span className="text-sm font-bold text-slate-900 dark:text-white">{it.guardiaoNome}</span>
              </div>
              <p className="text-xs text-slate-600 dark:text-zinc-400 mt-0.5">
                {isGuardiao
                  ? 'Você é o responsável por manter esta instrução atualizada.'
                  : 'Responsável por manter esta rotina atualizada no 7º RI.'}
              </p>
              {it.substitutoNome && (
                <p className="text-xs text-amber-700 dark:text-amber-400 mt-1 flex items-center gap-1 font-medium">
                  <Calendar className="w-3.5 h-3.5" /> Substituto em exercício: {it.substitutoNome} até{' '}
                  {it.substitutoAte ? new Date(it.substitutoAte).toLocaleDateString('pt-BR') : 'período de férias'}
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 self-end sm:self-center">
            {/* Termômetro de Revisão */}
            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border ${termometroColor}`}
            >
              <Clock className="w-3.5 h-3.5" />
              <span>{it.diasSemRevisao}d sem revisão</span>
              <span className="text-[11px] font-medium opacity-90">· {termometroTexto}</span>
            </span>

            {/* Ações do Guardião */}
            {isGuardiao && (
              <>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setDelegarModalOpen(true)}
                  className="text-xs border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-zinc-700 dark:bg-zinc-800/80 dark:text-zinc-200 dark:hover:text-white"
                >
                  <Calendar className="w-3.5 h-3.5 mr-1" /> Modo Férias
                </Button>

                <Button
                  size="sm"
                  onClick={() => setUploaderOpen((prev) => !prev)}
                  className="text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-semibold shadow-sm"
                >
                  <Sparkles className="w-3.5 h-3.5 mr-1" /> Propor Nova Versão
                </Button>
              </>
            )}
          </div>
        </div>

        {/* Barra de Ciência Operacional da Equipe do Departamento */}
        <div className="mt-4 pt-4 border-t border-slate-200 dark:border-white/10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2">
            <span className="text-slate-600 dark:text-slate-400">Ciência da Equipe ({it.departamento}):</span>
            <span className="font-bold text-emerald-700 dark:text-emerald-400">{porcentagemCiencia}% cientes</span>
            <span className="text-slate-500 dark:text-slate-400">
              ({cientesCount} de {totalEquipe} colaboradores)
            </span>
          </div>

          <div className="w-full sm:w-48 h-2 bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden">
            <div
              className="h-full bg-emerald-500 transition-all duration-500 rounded-full"
              style={{ width: `${porcentagemCiencia}%` }}
            />
          </div>
        </div>
      </div>
      )}

      {/* Uploader Universal Expansível */}
      {uploaderOpen && (
        <div className="max-w-4xl mx-auto mb-6">
          <UniversalITUploader
            onCancel={() => setUploaderOpen(false)}
            onParseSuccess={(res) => {
              setUploaderOpen(false);
              setParsedDataForDiff(res);
              setDiffModalOpen(true);
            }}
          />
        </div>
      )}

      {/* CANVAS A4 ANTI-FADIGA (DOCUMENTO PRINCIPAL) */}
      <div
        style={{ fontSize: `${zoomLevel}%` }}
        className={`max-w-4xl mx-auto rounded-2xl p-8 sm:p-12 shadow-sm transition-colors ${
          readerTheme === 'paper'
            ? 'bg-white text-slate-900 border border-slate-200'
            : 'bg-[#18181B] text-[#E4E4E7] border border-zinc-800 shadow-2xl shadow-black/60'
        }`}
      >
        {/* AVISO OBJETIVO DE DOCUMENTO OFICIAL (sem hash SHA-256) */}
        {canViewGovernanceCards && (
        <div
          className={`rounded-xl border px-4 py-3 mb-8 ${
            readerTheme === 'paper'
              ? 'border-amber-300/80 bg-amber-50/90 text-amber-950'
              : 'border-amber-500/30 bg-amber-500/10 text-amber-100'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-start gap-2.5 min-w-0">
              <ShieldCheck
                className={`w-4 h-4 shrink-0 mt-0.5 ${
                  readerTheme === 'paper' ? 'text-amber-700' : 'text-amber-300'
                }`}
              />
              <div className="min-w-0">
                <p className="text-xs font-bold">
                  Documento Oficial · 7º RI de São Paulo
                </p>
                <p
                  className={`text-xs mt-0.5 leading-snug ${
                    readerTheme === 'paper' ? 'text-amber-900' : 'text-amber-200/90'
                  }`}
                >
                  Norma operacional vigente da serventia. Toda alteração gera uma nova versão com histórico registrado.
                </p>
              </div>
            </div>
            <span
              className={`rounded-full border px-2.5 py-0.5 text-[11px] font-mono font-semibold shrink-0 ${
                readerTheme === 'paper'
                  ? 'border-amber-300 bg-white text-amber-900'
                  : 'border-amber-500/40 bg-amber-950/50 text-amber-200'
              }`}
            >
              Versão v{it.versao}
            </span>
          </div>
        </div>
        )}

        {/* TÍTULO E CABEÇALHO DO DOCUMENTO JURÍDICO */}
        <div className="border-b pb-6 mb-8 border-slate-300 dark:border-zinc-800">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-slate-500 dark:text-zinc-400 uppercase tracking-wider mb-2">
            <span>7º Registro de Imóveis da Comarca de São Paulo</span>
            <span>Norma Interna Operacional</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight mb-3 text-slate-900 dark:text-white">
            {it.titulo}
          </h1>
          <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600 dark:text-zinc-400">
            <span>
              <strong>Código:</strong> {it.codigo}
            </span>
            <span>•</span>
            <span>
              <strong>Setor Responsável:</strong> {it.departamento}
            </span>
            <span>•</span>
            <span>
              <strong>Tempo de Leitura:</strong> ~{it.tempoLeituraMin} min
            </span>
            <span>•</span>
            <span>
              <strong>Vigência:</strong> {new Date(it.vigencia).toLocaleDateString('pt-BR')}
            </span>
          </div>
        </div>

        {/* CONTEÚDO DA IT */}
        {it.pdfOriginalUrl ? (
          /* MODO DOCUMENTO ORIGINAL EMBUTIDO */
          <div className="space-y-4">
            <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-zinc-400 mb-2">
              <FileText className="w-4 h-4" />
              <span className="font-medium">Documento Original Anexado</span>
              <div className="ml-auto flex items-center gap-2">
                <a
                  href={it.pdfOriginalUrl}
                  download
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium bg-white text-slate-700 hover:bg-slate-100 border border-slate-200 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:text-white dark:hover:bg-zinc-700 dark:border-zinc-700 transition-colors"
                >
                  <ExternalLink className="w-3 h-3" />
                  Download
                </a>
                <a
                  href={it.pdfOriginalUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium bg-emerald-100 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800 hover:bg-emerald-200 dark:hover:bg-emerald-900/50 transition-colors"
                >
                  <ExternalLink className="w-3 h-3" />
                  Abrir em Nova Aba
                </a>
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-zinc-700 overflow-hidden shadow-inner bg-white dark:bg-zinc-900">
              {/\.(jpe?g|png|webp|gif|svg)$/i.test(it.pdfOriginalUrl) ? (
                <div className="p-4 flex justify-center bg-zinc-950/50">
                  <Image
                    src={it.pdfOriginalUrl}
                    alt={`Documento original - ${it.titulo}`}
                    width={1200}
                    height={1600}
                    unoptimized
                    className="max-h-[80vh] w-auto object-contain rounded-lg shadow-md"
                  />
                </div>
              ) : /\.(docx?|xlsx?|pptx?)$/i.test(it.pdfOriginalUrl) ? (
                <iframe
                  src={`https://docs.google.com/viewer?url=${encodeURIComponent(it.pdfOriginalUrl)}&embedded=true`}
                  className="w-full border-0"
                  style={{ height: '80vh', minHeight: '600px' }}
                  title={`Documento original - ${it.titulo}`}
                />
              ) : (
                <iframe
                  src={it.pdfOriginalUrl}
                  className="w-full border-0"
                  style={{ height: '80vh', minHeight: '600px' }}
                  title={`Documento original - ${it.titulo}`}
                />
              )}
            </div>
          </div>
        ) : viewMode === 'a4' ? (
          /* MODO A4 OFICIAL */
          <div className="space-y-8 text-sm leading-relaxed">
            {/* 1. Objetivo */}
            <section>
              <h2 className="text-base font-bold text-slate-900 dark:text-white mb-2 flex items-center gap-2">
                <span className="w-6 h-6 rounded-full bg-slate-200 dark:bg-zinc-800 text-xs flex items-center justify-center font-bold">
                  1
                </span>
                Objetivo do Procedimento
              </h2>
              <p className="pl-8 text-slate-700 dark:text-zinc-300 leading-relaxed bg-slate-100/50 dark:bg-zinc-900/40 p-3 rounded-lg border border-slate-200/60 dark:border-zinc-800">
                {it.objetivo || 'Padronizar a rotina operacional para garantir celeridade e segurança jurídica.'}
              </p>
            </section>

            {/* 2. Quando Usar / Gatilho */}
            <section>
              <h2 className="text-base font-bold text-slate-900 dark:text-white mb-2 flex items-center gap-2">
                <span className="w-6 h-6 rounded-full bg-slate-200 dark:bg-zinc-800 text-xs flex items-center justify-center font-bold">
                  2
                </span>
                Quando Usar / Gatilho Operacional
              </h2>
              <p className="pl-8 text-slate-700 dark:text-zinc-300 leading-relaxed">
                {it.quandoUsar || 'Aplicável em todos os atendimentos e exames de títulos deste departamento.'}
              </p>
            </section>

            {/* 3. Passo a Passo Procedimental */}
            <section>
              <h2 className="text-base font-bold text-slate-900 dark:text-white mb-4 flex items-center gap-2">
                <span className="w-6 h-6 rounded-full bg-slate-200 dark:bg-zinc-800 text-xs flex items-center justify-center font-bold">
                  3
                </span>
                Passo a Passo de Execução
              </h2>
              <div className="pl-8 space-y-3">
                {(it.passoAPasso || []).map((passo, idx) => (
                  <div
                    key={idx}
                    className="p-3.5 rounded-xl border bg-white dark:bg-zinc-900/60 border-slate-200 dark:border-zinc-800 shadow-sm"
                  >
                    <h3 className="font-bold text-slate-900 dark:text-white text-sm mb-1">
                      {passo.ordem}. {passo.titulo}
                    </h3>
                    <p className="text-slate-600 dark:text-zinc-300 text-xs leading-relaxed">{passo.desc}</p>
                  </div>
                ))}
              </div>
            </section>

            {/* 4. Checklist Obrigatório */}
            {it.checklist && it.checklist.length > 0 && (
              <section>
                <h2 className="text-base font-bold text-slate-900 dark:text-white mb-3 flex items-center gap-2">
                  <span className="w-6 h-6 rounded-full bg-slate-200 dark:bg-zinc-800 text-xs flex items-center justify-center font-bold">
                    4
                  </span>
                  Checklist de Conformidade
                </h2>
                <ul className="pl-8 list-disc list-inside space-y-1.5 text-slate-700 dark:text-zinc-300 text-xs">
                  {it.checklist.map((c, idx) => (
                    <li key={idx}>{c}</li>
                  ))}
                </ul>
              </section>
            )}

            {/* 5. Alertas & Erros Comuns */}
            {it.errosComuns && it.errosComuns.length > 0 && (
              <section>
                <div className="rounded-xl border border-rose-200 dark:border-rose-900/40 bg-rose-50/70 dark:bg-rose-950/20 p-4 text-xs text-rose-900 dark:text-rose-300">
                  <h3 className="font-bold uppercase tracking-wider mb-2 flex items-center gap-1.5 text-rose-700 dark:text-rose-400">
                    <AlertTriangle className="w-4 h-4" /> Alertas & Pontos de Atenção (Evitar Devoluções):
                  </h3>
                  <ul className="list-disc list-inside space-y-1">
                    {it.errosComuns.map((err, idx) => (
                      <li key={idx}>{err}</li>
                    ))}
                  </ul>
                </div>
              </section>
            )}
          </div>
        ) : (
          /* MODO CHECKLIST DE BANCADA INTERATIVO */
          <div className="space-y-4">
            <div className="bg-emerald-500/10 border border-emerald-500/30 rounded-xl p-3 text-xs text-emerald-800 dark:text-emerald-300 flex items-center justify-between mb-4">
              <span>
                Marque os itens conforme for executando o exame registral para garantir conformidade 100%.
              </span>
              <span className="font-bold font-mono">
                {checkedSteps.size} de {it.passoAPasso?.length || 0} concluídos
              </span>
            </div>

            {(it.passoAPasso || []).map((passo) => {
              const isChecked = checkedSteps.has(passo.ordem);
              return (
                <div
                  key={passo.ordem}
                  onClick={() => toggleStep(passo.ordem)}
                  className={`p-4 rounded-xl border transition-all cursor-pointer select-none flex items-start gap-3.5 ${
                    isChecked
                      ? 'bg-emerald-50/90 dark:bg-emerald-950/30 border-emerald-400 dark:border-emerald-600 text-slate-800 dark:text-emerald-100 shadow-sm'
                      : 'bg-white dark:bg-zinc-900 border-slate-200 dark:border-zinc-800 hover:border-slate-300 shadow-sm'
                  }`}
                >
                  <div
                    className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 mt-0.5 transition-colors ${
                      isChecked
                        ? 'bg-emerald-500 border-emerald-600 text-white'
                        : 'border-slate-300 dark:border-zinc-700 bg-transparent'
                    }`}
                  >
                    {isChecked && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                  </div>
                  <div>
                    <h3
                      className={`font-bold text-sm mb-1 ${
                        isChecked
                          ? 'line-through text-slate-500 dark:text-emerald-400/80'
                          : 'text-slate-900 dark:text-white'
                      }`}
                    >
                      {passo.ordem}. {passo.titulo}
                    </h3>
                    <p
                      className={`text-xs leading-relaxed ${
                        isChecked ? 'text-slate-500 dark:text-zinc-500' : 'text-slate-600 dark:text-zinc-300'
                      }`}
                    >
                      {passo.desc}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* SEÇÃO FAQ DE CASOS PRÁTICOS & EXCEÇÕES DE BALCÃO */}
        <div className="mt-12 pt-8 border-t border-slate-300 dark:border-zinc-800">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="font-bold text-base text-slate-900 dark:text-white flex items-center gap-2">
                <HelpCircle className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                Casos Práticos & Exceções de Balcão (&ldquo;O que fazer se...?&rdquo;)
              </h3>
              <p className="text-xs text-slate-500 dark:text-zinc-400">
                Memória viva das dúvidas do setor resolvidas pela equipe e pelo Oficial Substituto.
              </p>
            </div>
            {isGuardiao && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => setFaqModalOpen(true)}
                className="text-xs border-slate-300 dark:border-zinc-700 text-slate-700 dark:text-zinc-300 hover:text-black dark:hover:text-white"
              >
                <Plus className="w-3.5 h-3.5 mr-1" /> Adicionar Caso
              </Button>
            )}
          </div>

          <div className="space-y-3">
            {(it.faqExcecoes || []).map((faq, i) => (
              <div
                key={i}
                className="p-3.5 rounded-xl border bg-slate-50 dark:bg-zinc-900/50 border-slate-200 dark:border-zinc-800 text-xs"
              >
                <h4 className="font-bold text-slate-900 dark:text-white mb-1">❓ {faq.pergunta}</h4>
                <p className="text-slate-700 dark:text-zinc-300 leading-relaxed pl-4 border-l-2 border-emerald-500">
                  {faq.resposta}
                </p>
              </div>
            ))}
            {(!it.faqExcecoes || it.faqExcecoes.length === 0) && (
              <p className="text-xs text-slate-500 italic">Nenhum caso atípico cadastrado ainda para este setor.</p>
            )}
          </div>
        </div>

        {/* RODAPÉ DO DOCUMENTO COM CIÊNCIA OPERACIONAL */}
        <div className="mt-12 pt-6 border-t border-slate-300 dark:border-zinc-800 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="text-xs text-slate-500 dark:text-zinc-400">
            Última atualização: {new Date(it.updatedAt).toLocaleString('pt-BR')} • Documento oficial · 7º RI SP
          </div>

          {minhaCiencia.status === 'ciente' ? (
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 text-xs font-semibold border border-emerald-200 dark:border-emerald-600">
              <UserCheck className="w-4 h-4" />
              <span>Ciência Confirmada em {minhaCiencia.cienteEm || 'Data recente'}</span>
            </div>
          ) : (
            <Button
              onClick={handleRegistrarCiencia}
              disabled={registrandoCiencia}
              className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs shadow-sm"
            >
              <UserCheck className="w-4 h-4 mr-1.5" />
              {registrandoCiencia ? 'Registrando...' : `✓ Li e Estou Ciente da v${it.versao}`}
            </Button>
          )}
        </div>
      </div>

      {/* MODAL PASSAR BASTÃO (FÉRIAS) */}
      {delegarModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
          <div className="w-full max-w-md bg-white border border-slate-200 text-slate-900 dark:bg-[#111827] dark:border-white/10 dark:text-white rounded-2xl p-6 shadow-2xl">
            <h3 className="text-base font-bold mb-1">Passagem de Bastão (Modo Férias)</h3>
            <p className="text-xs text-slate-600 dark:text-zinc-400 mb-4">
              Transfira a responsabilidade desta IT temporariamente para um colega durante seu afastamento.
            </p>

            <div className="space-y-4 text-xs">
              <div>
                <label className="block text-slate-700 dark:text-zinc-300 font-medium mb-1">Colega Substituto:</label>
                <select
                  value={substitutoId}
                  onChange={(e) => setSubstitutoId(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-slate-300 text-slate-900 dark:bg-zinc-900 dark:border-zinc-700 dark:text-white rounded-lg"
                >
                  <option value="">Selecione o substituto...</option>
                  {colegasDepto.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.cargo || 'Escrevente'})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-slate-700 dark:text-zinc-300 font-medium mb-1">Válido até:</label>
                <input
                  type="date"
                  value={substitutoAte}
                  onChange={(e) => setSubstitutoAte(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-slate-300 text-slate-900 dark:bg-zinc-900 dark:border-zinc-700 dark:text-white rounded-lg"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <Button variant="outline" size="sm" onClick={() => setDelegarModalOpen(false)}>
                  Cancelar
                </Button>
                <Button size="sm" onClick={handleSalvarDelegacao} className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold">
                  Confirmar Delegação
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL ADICIONAR FAQ CASO PRÁTICO */}
      {faqModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
          <div className="w-full max-w-lg bg-white border border-slate-200 text-slate-900 dark:bg-[#111827] dark:border-white/10 dark:text-white rounded-2xl p-6 shadow-2xl">
            <h3 className="text-base font-bold mb-1">Adicionar Caso Prático / Dúvida de Balcão</h3>
            <p className="text-xs text-slate-600 dark:text-zinc-400 mb-4">
              Registre a conduta padrão adotada pelo 7º RI SP para uma exceção frequente.
            </p>

            <div className="space-y-4 text-xs">
              <div>
                <label className="block text-slate-700 dark:text-zinc-300 font-medium mb-1">Dúvida / Hipótese de Exceção:</label>
                <input
                  type="text"
                  value={novaPergunta}
                  onChange={(e) => setNovaPergunta(e.target.value)}
                  placeholder="Ex: E se o apresentante trouxer procuração emitida no exterior?"
                  className="w-full px-3 py-2 bg-white border border-slate-300 text-slate-900 dark:bg-zinc-900 dark:border-zinc-700 dark:text-white rounded-lg"
                />
              </div>

              <div>
                <label className="block text-slate-700 dark:text-zinc-300 font-medium mb-1">Conduta / Solução Oficial:</label>
                <textarea
                  value={novaResposta}
                  onChange={(e) => setNovaResposta(e.target.value)}
                  placeholder="Ex: Exigir Apostilamento de Haia e tradução juramentada por tradutor público juramentado..."
                  className="w-full h-24 px-3 py-2 bg-white border border-slate-300 text-slate-900 dark:bg-zinc-900 dark:border-zinc-700 dark:text-white rounded-lg"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <Button variant="outline" size="sm" onClick={() => setFaqModalOpen(false)}>
                  Cancelar
                </Button>
                <Button size="sm" onClick={handleAdicionarFaq} className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold">
                  Salvar no FAQ
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL DE DIFF DE VERSÕES */}
      {diffModalOpen && parsedDataForDiff && (
        <ItDiffModal
          itId={it.id}
          codigo={it.codigo}
          titulo={it.titulo}
          versaoAtual={it.versao}
          novaVersaoSugerida={`1.${parseInt(it.versao.split('.')[1] || '0') + 1}`}
          dadosAtuais={{
            objetivo: it.objetivo,
            quandoUsar: it.quandoUsar,
            procedimento: it.passoAPasso,
            checklist: it.checklist,
          }}
          novosDados={parsedDataForDiff.itensExtraidos}
          hashArquivoOriginal={parsedDataForDiff.hashSha256}
          arquivoOriginalUrl={parsedDataForDiff.arquivoOriginalUrl}
          onClose={() => setDiffModalOpen(false)}
          onSuccess={() => {
            setDiffModalOpen(false);
            window.location.reload();
          }}
        />
      )}
    </div>
  );
}
