'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  ArrowUpDown,
  ArrowUpRight,
  BarChart3,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Columns2,
  Contrast,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FileDown,
  FileText,
  Filter,
  Layers,
  Loader2,
  Lock,
  Maximize2,
  Minimize2,
  Moon,
  PanelRightClose,
  PanelRightOpen,
  Play,
  Plus,
  RefreshCw,
  RotateCw,
  Save,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  Undo2,
  Users,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { getFichaRotulo } from '@/components/documental/DocumentPreviewModal';
import {
  baixarArquivoOriginalViaHttps,
  copiarTextoSeguro,
} from '@/lib/documental/pdfTransfer';
import { construirUrlIframePdf } from '@/lib/documental/visualizadorHelpers';
import { sanitizeDocumentHtml } from '@/lib/security/html-sanitizer';
import {
  corrigirNumeroAtoNoTextoSiplania,
  detectarConteudoDeOutraPrenotacao,
  formatAtoMetadata,
  isTemplateIncompletoSiplania,
  montarMinutaConsolidadaAtos,
  parseAtoRichText,
  resolverNomeAtoSrei,
  resolverSequenciaAtosComWebri,
  type RtfBlock,
} from '@/lib/qualificacao-registral/ato-rtf-parser';
import type { MinutaAtoDocxItem } from '@/lib/qualificacao-registral/generate-qualificacao-docx';
import type {
  AtoGerado7RiDTO,
  ResultadoRedacaoMultiAto7RiDTO,
} from '@/lib/qualificacao-registral/redator-atos-engine';
import {
  CHECKLIST_REGISTRAL_PADRAO,
  FATORES_EXIGENCIA_META,
  MOTIVOS_DESISTENCIA_SUGERIDOS,
  MOTIVOS_ESTORNO_CONFERIDO_SUGERIDOS,
  MOTIVOS_ESTORNO_EXIGENCIAS_SUGERIDOS,
  STATUS_EDITAVEIS_SEM_GATE,
  TIPO_ANOTACAO_META,
  criarChecklistPadrao,
  deveOcultarNaFilaPadraoAberta,
  montarTextoNotaDevolutivaLimpa,
  podeDesistirConferenciaDossie,
  podeEstornarConferidoDossie,
  podeEstornarDecisaoDossie,
  statusCanonicoMeta,
  statusSeloCorClasses,
  type AnotacaoQualificacaoDTO,
  type ChecklistItemQualificacao,
  type ChecklistStatus,
  type DossieFiorixCompletoDTO,
  type DossieFiorixResumoFilaDTO,
  type ExigenciaNotaDTO,
  type ExportacaoQualificacaoDTO,
  type FatorExigenciaNota,
  type StatusCanonicoQualificacao,
  type StatusReexameExigencia,
} from '@/lib/qualificacao-registral/dossie-workspace';
import {
  ordenarDivergenciasPreAnalise,
  organizarExameIa,
  type NivelExameIa,
} from '@/lib/qualificacao-registral/exame-ia-organizador';
import {
  atualizarStatusReexameItem,
  avaliarResumoReexame,
  formatarEventoReexameParaTrilha,
  type ResultadoReexameAssistidoDTO,
  type SugestaoReexameItemDTO,
} from '@/lib/qualificacao-registral/reexame-engine';
import { descreverOutrosAtosEditorWebri } from '@/lib/qualificacao-registral/webri-contraditorio-normalizer';
import type {
  QualificacaoContraditorioWebriDTO,
  QualificacaoDocumentoDTO,
  QualificacaoDossieDTO,
  QualificacaoPaginaOcrDTO,
  QualificacaoProcessoFilaDTO,
  QualificacaoRoboFalhaDTO,
  QualificacaoWebriAtoEditorDTO,
  QualificacaoWebriWorkflowResumoFilaDTO,
} from '@/lib/qualificacao-registral/connector-bridge';
import type { ComparacaoMinutaWebriDTO } from '@/lib/qualificacao-registral/atos-webri-padrao-ouro-engine';
import {
  extrairMetadadosPreRoboDoResumo,
  precisaExtracaoPreRobo,
  type ResumoPreRoboMetadataDTO,
} from '@/lib/qualificacao-registral/pre-robo-extrator-engine';
import {
  deveRecarregarMatriculaAposDossie,
  normalizarDigitosMatricula,
} from '@/lib/qualificacao-registral/mesa-prefetch';
import {
  avaliarProntidaoChecklistDossie,
  CODIGOS_CONFERENCIA_VISUAL_OBRIGATORIA,
  converterChecklistImpeditivoEmExigencia,
  mesclarChecklistSugeridoSeguro,
  montarContextoAnotacaoAutomatico,
} from '@/lib/qualificacao-registral/dossie-automacao';
import { diagnosticarPendenciasAtosRobo } from '@/lib/qualificacao-registral/atos-pendente-diagnostico';
import {
  diagnosticarVvrDoProtocolo,
  PMSP_VVR_CONSULTA_URL,
} from '@/lib/qualificacao-registral/vvr-diagnostico';
import {
  converterModeloParaExigencia,
  importarAlertasParaExigencias,
  type ModeloNotaDevolutivaDTO,
} from '@/lib/qualificacao-registral/modelos-nota-engine';
import {
  converterPrecedenteAcervoParaExigencia,
  type PrecedenteAcervoNota7RiDTO,
  type ResultadoRedacaoNota7RiDTO,
} from '@/lib/qualificacao-registral/redator-nota-devolutiva-engine';
import {
  extrairExigenciasEstruturadasDeTextoWebri,
  limparTextoNotaDevolutivaWebriParaRascunho,
  type AprendizadoNotaWebriDTO,
  type OrigemAprendizadoNotaWebri,
} from '@/lib/qualificacao-registral/nota-devolutiva-webri-engine';
import type { FiorixIaRespostaAssistenteDTO } from '@/lib/qualificacao-registral/fiorix-ia-corpus';
import type {
  AgenteNoturnoStatusDTO,
  CicloAgenteNoturnoResult,
} from '@/lib/qualificacao-registral/agente-noturno-engine';
import {
  avaliarContingenciaErroRoboSiplanIa,
  formatarResumoParecerParaTrilha,
  isPreQualificacaoDesatualizada,
  formatarSeloFontesLidas,
  mesclarExigenciasSemDuplicar,
  preQualificacaoVereditoMeta,
  resolverVereditoEfetivoFila,
  selecionarCandidatosTriagemLote,
  type PreAnaliseResultadoDTO,
  type PreQualificacaoFilaResumoDTO,
} from '@/lib/qualificacao-registral/pre-analise-engine';
import { avaliarProntidaoValidacaoFinal } from '@/lib/qualificacao-registral/validacao-rapida-engine';
import {
  carregarArquivoOriginalViaConnector,
  carregarLotePaginasKenTif,
  mapearCaminhoSiplanParaConnector,
  mapearMatriculaLv2ParaConnector,
  type DocumentoOriginalCarregado,
} from '@/lib/qualificacao-registral/document-viewer-bridge';
import {
  buildFilaQueryParams,
  classifyRoboStatusBucket,
  getDefaultSortDirection,
  sortFilaQualificacao,
  type FilaSortKey,
  type FilaSortState,
  type RoboSortBucket,
} from '@/lib/qualificacao-registral/fila-sort';
import {
  extrairExtratoContraditorio,
  formatarDocumentoPessoa,
  parseParticipantesAto,
  type PoloParticipacao,
} from '@/lib/qualificacao-registral/partes-extrato-parser';
import type { QualificacaoRadarNormaDTO } from '@/lib/qualificacao-registral/radar-bridge';
import { ProdutividadeEscreventeModal } from '@/components/qualificacao-registral/ProdutividadeEscreventeModal';

interface MesaQualificacaoClientProps {
  tenantNome: string;
  currentUserId?: string;
  papelSistema: string;
  papelRegistral: string;
  canHomologarGate: boolean;
  normasIniciais: QualificacaoRadarNormaDTO[];
}

type ViewTab = 'fila' | 'estudio' | 'radar';
type CopilotTab =
  | 'validacao'
  | 'contraditorio'
  | 'dossie'
  | 'exame'
  | 'atos'
  | 'nota'
  | 'avisos';
type NoteWriteType = 'CONFERENCIA' | 'DUVIDA' | 'EXIGENCIA' | 'PARECER' | 'LIBERACAO';
type RoboBucket = RoboSortBucket;
type PageSize = 12 | 20 | 40;
type StudioFocus = 'split3' | 'split2' | 'painel1' | 'painel2' | 'painel3';
type Painel1Mode = 'original' | 'ocr';
type Painel2Mode = 'ken' | 'gemeo';

function poloBadgeClasses(polo: PoloParticipacao): string {
  switch (polo) {
    case 'transmitente':
      return 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300';
    case 'adquirente':
      return 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300';
    case 'ato':
      return 'border-sky-300 bg-sky-50 text-sky-800 dark:border-sky-500/30 dark:bg-sky-500/15 dark:text-sky-300';
    default:
      return 'border-indigo-200 bg-indigo-50 text-indigo-800 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-200';
  }
}

const FILA_SORT_COLUMNS: ReadonlyArray<{ key: FilaSortKey; label: string }> = [
  { key: 'protocolo', label: 'Protocolo' },
  { key: 'natureza', label: 'Natureza do Título' },
  { key: 'prazo', label: 'Previsão' },
];

function formatFileSize(bytes: number | undefined): string {
  if (!bytes || bytes <= 0) return '—';
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024)).toLocaleString('pt-BR')} KB`;
  }
  return `${(bytes / (1024 * 1024)).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} MB`;
}

function formatDateBr(raw: string | null | undefined): string {
  if (!raw) return '—';
  const dateOnlyMatch = String(raw)
    .trim()
    .match(/^(\d{4})-(\d{2})-(\d{2})(?:$|T00:00:00(?:\.000)?Z?$)/);
  if (dateOnlyMatch) {
    return `${dateOnlyMatch[3]}/${dateOnlyMatch[2]}/${dateOnlyMatch[1]}`;
  }
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return raw.slice(0, 10);
  return d.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });
}

function formatarTooltipPrazoFila(item: QualificacaoProcessoFilaDTO): string | undefined {
  if (item.prazoPrevisaoWebri && item.prazoExpiraWebri) {
    return `Previsão WebRI: ${formatDateBr(item.prazoPrevisaoWebri)} · Expira prenotação: ${formatDateBr(item.prazoExpiraWebri)}`;
  }
  if (item.prazoPrevisaoWebri) {
    return 'Data Previsão oficial do WebRI';
  }
  if (item.prazoOrigem === 'WEBRI_EXPIRA') {
    return 'Data Expira oficial da prenotação no WebRI';
  }
  if (item.prazoEstimado) {
    return 'Prazo estimado (+30d da data do protocolo/abertura) — conferir no WebRI';
  }
  if (item.prazoOrigem === 'SIPLANIA') {
    return 'Prazo informado pelo SiplanIA (aguardando sincronização WebRI)';
  }
  return undefined;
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

function formatDateTimeCompactBr(raw: string | null | undefined): string {
  if (!raw) return '—';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return '—';
  const datePart = d.toLocaleDateString('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    day: '2-digit',
    month: '2-digit',
  });
  const timePart = d.toLocaleTimeString('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    hour: '2-digit',
    minute: '2-digit',
  });
  return `${datePart} · ${timePart}`;
}

function classifyRoboStatus(status: string | null | undefined): RoboBucket {
  return classifyRoboStatusBucket(status);
}

function roboStatusMeta(bucket: RoboBucket): {
  label: string;
  tooltip: string;
  pillClass: string;
  dotClass: string;
} {
  switch (bucket) {
    case 'concluido':
      return {
        label: 'Lido pela IA',
        tooltip:
          'O robô SiplanIA concluiu a leitura dos documentos deste protocolo.',
        pillClass:
          'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300',
        dotClass: 'bg-emerald-500',
      };
    case 'em_andamento':
      return {
        label: 'Lendo documentos',
        tooltip: 'O robô SiplanIA está lendo os documentos deste protocolo agora.',
        pillClass:
          'border-sky-300 bg-sky-50 text-sky-800 dark:border-sky-500/30 dark:bg-sky-500/15 dark:text-sky-300',
        dotClass: 'bg-sky-500',
      };
    case 'erro':
      return {
        label: 'Erro na leitura',
        tooltip: 'O robô SiplanIA encontrou uma falha ao ler os documentos deste protocolo.',
        pillClass:
          'border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300',
        dotClass: 'bg-rose-500',
      };
    default:
      return {
        label: 'Na fila do robô',
        tooltip: 'Aguardando o robô SiplanIA iniciar a leitura dos documentos.',
        pillClass:
          'border-slate-200 bg-slate-100 text-slate-600 dark:border-white/10 dark:bg-white/5 dark:text-slate-400',
        dotClass: 'bg-slate-400',
      };
  }
}

function isCertidaoItem(item: QualificacaoProcessoFilaDTO): boolean {
  return /^certid[aã]o\b/i.test((item.naturezaDescricao || '').trim());
}

function formatarDuracaoSegundos(seg: number | null | undefined): string | null {
  if (typeof seg !== 'number' || !Number.isFinite(seg) || seg <= 0) return null;
  if (seg >= 60) {
    const mins = seg / 60;
    return `${mins >= 10 ? mins.toFixed(0) : mins.toFixed(1).replace('.', ',')} min`;
  }
  return `${Math.round(seg)} s`;
}

function formatarResumoFalhaRobo(falha: QualificacaoRoboFalhaDTO | null | undefined): {
  etapaLabel: string;
  mensagemCompleta: string;
  duracaoLabel: string | null;
  tooltipText: string;
} | null {
  if (!falha) return null;
  const macro = falha.etapa?.trim() || null;
  const detalhe = falha.etapaDetalhe?.trim() || null;
  const etapaLabel =
    detalhe && macro && detalhe !== macro
      ? `${detalhe} (${macro})`
      : detalhe || macro || 'Etapa não informada';
  const mensagemCompleta =
    falha.mensagem?.trim() || falha.motivo?.trim() || 'Falha registrada pelo robô SiplanIA.';
  const dur = formatarDuracaoSegundos(falha.duracaoSegundos);
  const lim = formatarDuracaoSegundos(falha.tempoLimiteSegundos);
  const duracaoLabel = dur && lim ? `${dur} / limite ${lim}` : dur || lim || null;
  const partesTooltip = [`Etapa: ${etapaLabel}`];
  if (falha.motivo) partesTooltip.push(`Motivo: ${falha.motivo}`);
  if (duracaoLabel) partesTooltip.push(`Tempo: ${duracaoLabel}`);
  if (typeof falha.tentativas === 'number' && falha.tentativas > 0) {
    partesTooltip.push(`Tentativas: ${falha.tentativas}`);
  }
  partesTooltip.push(mensagemCompleta);
  return {
    etapaLabel,
    mensagemCompleta,
    duracaoLabel,
    tooltipText: partesTooltip.join(' · '),
  };
}

const REGEX_DOC_AUXILIAR_FISCAL_CIVIL =
  /VALOR_VENAL|VVR|BOLETO|GUIA|ITBI|ITCMD|DADOS_CADASTRAIS|OBITO|NASCIMENTO|CASAMENTO|PROCURAC/i;
const REGEX_DOC_TITULO_PRINCIPAL =
  /TRASLADO|ESCRITURA|CONTRATO|INSTRUMENTO|FORMAL|CARTA_DE_SENTENCA|MINUTA|PARTILHA|QUITAC/i;

function escolherDocumentoPrincipal(docs: QualificacaoDocumentoDTO[]): QualificacaoDocumentoDTO {
  const marcado = docs.find((d) => d.isTitulo);
  if (marcado && !REGEX_DOC_AUXILIAR_FISCAL_CIVIL.test(marcado.nomeArquivo || '')) {
    return marcado;
  }
  const pdfTituloReal = docs.find(
    (d) =>
      /\.pdf$/i.test(d.nomeArquivo || d.caminhoArquivo || '') &&
      REGEX_DOC_TITULO_PRINCIPAL.test(d.nomeArquivo || '') &&
      !REGEX_DOC_AUXILIAR_FISCAL_CIVIL.test(d.nomeArquivo || ''),
  );
  if (pdfTituloReal) return pdfTituloReal;
  return marcado ?? docs[0];
}

function matriculaOrigemMeta(origem: string | null | undefined): {
  tooltip: string;
  badge: string | null;
} {
  switch (String(origem || '').toLowerCase()) {
    case 'webri+siplania':
      return { tooltip: 'Confirmada no WebRI e no SiplanIA', badge: null };
    case 'webri_vinculo':
    case 'webri_ato':
    case 'webri_ao_vivo':
      return { tooltip: 'Recuperada automaticamente pelo vínculo oficial no WebRI', badge: 'WebRI' };
    case 'webri_sql':
      return { tooltip: 'Localizada no WebRI via SQL/Contribuinte municipal SP', badge: 'SQL' };
    case 'ocr_titulo_webri':
    case 'pdf_titulo_webri':
      return { tooltip: 'Extraída do texto do título e validada no Livro 2 do WebRI', badge: 'Texto' };
    default:
      return { tooltip: origem ? `Origem: ${origem}` : 'Matrícula vinculada', badge: null };
  }
}

export function MesaQualificacaoClient({
  currentUserId = '',
  papelSistema,
  papelRegistral,
  canHomologarGate,
  normasIniciais,
}: MesaQualificacaoClientProps) {
  const [view, setView] = useState<ViewTab>('fila');
  const [copilotTab, setCopilotTab] = useState<CopilotTab>('contraditorio');
  const [produtividadeAberta, setProdutividadeAberta] = useState(false);

  // Fila
  const [fila, setFila] = useState<QualificacaoProcessoFilaDTO[]>([]);
  const [dossiesPorProcesso, setDossiesPorProcesso] = useState<Record<number, DossieFiorixResumoFilaDTO>>({});
  const [normas, setNormas] = useState<QualificacaoRadarNormaDTO[]>(normasIniciais);
  const [loadingFila, setLoadingFila] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMoreRemote, setHasMoreRemote] = useState(false);
  const [connectorOnline, setConnectorOnline] = useState<boolean | null>(null);
  const [avisoFila, setAvisoFila] = useState<string | null>(null);
  const [modoContingencia, setModoContingencia] = useState(false);
  const [motivoContingencia, setMotivoContingencia] = useState<string | null>(null);
  const [coletadoEm, setColetadoEm] = useState<string | null>(null);
  const [apenasAbertos, setApenasAbertos] = useState(true);
  const [searchProtocolo, setSearchProtocolo] = useState('');
  const [remoteSearchTerm, setRemoteSearchTerm] = useState('');
  const [preQualPorProcesso, setPreQualPorProcesso] = useState<Record<number, PreQualificacaoFilaResumoDTO>>({});
  const [webriWorkflowPorProtocolo, setWebriWorkflowPorProtocolo] = useState<
    Record<string, QualificacaoWebriWorkflowResumoFilaDTO>
  >({});
  const [triagemLoteAtiva, setTriagemLoteAtiva] = useState(false);
  const triagemAbortRef = useRef(false);
  const autoPreQualTentadosRef = useRef<Set<number>>(new Set());
  const [tabVisibleTick, setTabVisibleTick] = useState(0);
  const activeProcessoIdRef = useRef<number | null>(null);
  const [ocultarCertidoes, setOcultarCertidoes] = useState(false);
  const [filtrosAvancadosAbertos, setFiltrosAvancadosAbertos] = useState(false);
  const filtrosPopoverRef = useRef<HTMLDivElement | null>(null);
  const podeGerenciarAgenteNoturno = useMemo(
    () =>
      papelSistema === 'MASTER' ||
      papelSistema === 'ADMIN' ||
      papelRegistral === 'OFICIAL' ||
      papelRegistral === 'OFICIAL_SUBSTITUTO',
    [papelSistema, papelRegistral],
  );
  const [agenteNoturnoAberto, setAgenteNoturnoAberto] = useState(false);
  const [agenteNoturnoStatus, setAgenteNoturnoStatus] =
    useState<AgenteNoturnoStatusDTO | null>(null);
  const [loadingAgenteNoturno, setLoadingAgenteNoturno] = useState(false);
  const [executandoAgenteNoturno, setExecutandoAgenteNoturno] = useState(false);
  const [erroAgenteNoturno, setErroAgenteNoturno] = useState<string | null>(null);

  const carregarStatusAgenteNoturno = useCallback(async () => {
    if (!podeGerenciarAgenteNoturno) return;
    setLoadingAgenteNoturno(true);
    setErroAgenteNoturno(null);
    try {
      const res = await fetch('/api/qualificacao-registral/agente-noturno', {
        cache: 'no-store',
      });
      const json = (await res.json()) as {
        ok?: boolean;
        status?: AgenteNoturnoStatusDTO;
        error?: string;
      };
      if (!res.ok || !json.ok || !json.status) {
        setErroAgenteNoturno(json.error || 'Não foi possível consultar o Agente Noturno.');
        return;
      }
      setAgenteNoturnoStatus(json.status);
    } catch {
      setErroAgenteNoturno('Falha de conexão ao consultar o Agente Noturno.');
    } finally {
      setLoadingAgenteNoturno(false);
    }
  }, [podeGerenciarAgenteNoturno]);

  const executarLoteAgenteNoturnoAgora = useCallback(async () => {
    if (!podeGerenciarAgenteNoturno || executandoAgenteNoturno) return;
    setExecutandoAgenteNoturno(true);
    setErroAgenteNoturno(null);
    try {
      const res = await fetch('/api/qualificacao-registral/agente-noturno', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ maxItensPorCiclo: 2 }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        resultado?: CicloAgenteNoturnoResult;
        status?: AgenteNoturnoStatusDTO;
        error?: string;
      };
      if (!res.ok || !json.ok || !json.resultado) {
        setErroAgenteNoturno(json.error || 'Não foi possível executar o lote do Agente Noturno.');
        return;
      }
      if (json.status) setAgenteNoturnoStatus(json.status);
      const r = json.resultado;
      setFeedbackFiorix({
        kind: 'ok',
        text: `Agente Noturno concluiu ${r.concluidos}/${r.processados} título(s): ${r.aptosComMinuta} apto(s) com minuta e ${r.exigenciasComNota} exigência(s) com nota. Restantes: ${r.restantesEstimados}.`,
      });
      void carregarFila();
    } catch {
      setErroAgenteNoturno('Falha de conexão ao executar o Agente Noturno.');
    } finally {
      setExecutandoAgenteNoturno(false);
    }
  }, [podeGerenciarAgenteNoturno, executandoAgenteNoturno]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!filtrosAvancadosAbertos) return;
    const handleOutside = (e: MouseEvent) => {
      if (filtrosPopoverRef.current && !filtrosPopoverRef.current.contains(e.target as Node)) {
        setFiltrosAvancadosAbertos(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFiltrosAvancadosAbertos(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [filtrosAvancadosAbertos]);
  const [sortState, setSortState] = useState<FilaSortState>({ key: 'prazo', dir: 'asc' });
  const [pageSize, setPageSize] = useState<PageSize>(12);
  const [currentPage, setCurrentPage] = useState(1);

  // Estúdio / Dossiê
  const [dossie, setDossie] = useState<QualificacaoDossieDTO | null>(null);
  const [loadingDossie, setLoadingDossie] = useState(false);
  const [erroDossie, setErroDossie] = useState<string | null>(null);
  const [studioFocus, setStudioFocus] = useState<StudioFocus>('split3');
  const [painel1Mode, setPainel1Mode] = useState<Painel1Mode>('original');
  const [painel2Mode, setPainel2Mode] = useState<Painel2Mode>('ken');
  const [selectedDocId, setSelectedDocId] = useState<number | null>(null);

  // Painel 1 — Documento Original (PDF / TIF / JPG / DOC via Connector)
  const [docOriginal, setDocOriginal] = useState<DocumentoOriginalCarregado | null>(null);
  const [loadingDocOriginal, setLoadingDocOriginal] = useState(false);
  const [progressoDocOriginal, setProgressoDocOriginal] = useState<{ recebido: number; total: number } | null>(null);
  const [erroDocOriginal, setErroDocOriginal] = useState<string | null>(null);
  const [docOriginalPageIdx, setDocOriginalPageIdx] = useState(0);
  const [docOriginalZoom, setDocOriginalZoom] = useState(100);
  const [docOriginalRotation, setDocOriginalRotation] = useState(0);
  const [docOriginalNegative, setDocOriginalNegative] = useState(false);
  const [downloadingDoc, setDownloadingDoc] = useState(false);

  // Painel 1 — OCR de apoio
  const [ocrPages, setOcrPages] = useState<QualificacaoPaginaOcrDTO[]>([]);
  const [loadingOcr, setLoadingOcr] = useState(false);
  const [erroOcr, setErroOcr] = useState<string | null>(null);
  const [pdfPageIdx, setPdfPageIdx] = useState(0);
  const [pdfZoom, setPdfZoom] = useState(100);
  const [ocrQuery, setOcrQuery] = useState('');

  // Painel 2 — Matrícula LV2 (.KEN) + Gêmeo/Ônus
  const [selectedMatriculaNum, setSelectedMatriculaNum] = useState('');
  const [manualMatriculaInput, setManualMatriculaInput] = useState('');
  const [kenOriginal, setKenOriginal] = useState<Extract<DocumentoOriginalCarregado, { kind: 'ken_tif' }> | null>(null);
  const [loadingKen, setLoadingKen] = useState(false);
  const [loadingMoreKen, setLoadingMoreKen] = useState(false);
  const [erroKen, setErroKen] = useState<string | null>(null);
  const [kenPageIdx, setKenPageIdx] = useState(0);
  const [kenZoom, setKenZoom] = useState(100);
  const [kenRotation, setKenRotation] = useState(0);
  const [kenNegative, setKenNegative] = useState(false);
  const [kenViewAll, setKenViewAll] = useState(false);
  const [downloadingKen, setDownloadingKen] = useState(false);
  const [onusTab, setOnusTab] = useState<'ativas' | 'baixadas'>('ativas');
  const [contraditorioLiveOk, setContraditorioLiveOk] = useState(false);
  const [contraditorioWebri, setContraditorioWebri] =
    useState<QualificacaoContraditorioWebriDTO | null>(null);
  const [loadingContraditorioWebri, setLoadingContraditorioWebri] = useState(false);
  const [erroContraditorioWebri, setErroContraditorioWebri] = useState<string | null>(null);
  const [webriUpdateRequired, setWebriUpdateRequired] = useState(false);
  const [mostrarTodosConcorrentes, setMostrarTodosConcorrentes] = useState(false);
  const [copiedAtoId, setCopiedAtoId] = useState<number | null>(null);
  const [atoTextoModo, setAtoTextoModo] = useState<Record<number, 'minuta' | 'nota'>>({});
  const [atoTextoEditado, setAtoTextoEditado] = useState<Record<number, string>>({});
  const [atoEditandoId, setAtoEditandoId] = useState<number | null>(null);
  const [redigindoAtos, setRedigindoAtos] = useState(false);
  const [redigindoAtoId, setRedigindoAtoId] = useState<number | null>(null);
  const [atosGeradosFiorix, setAtosGeradosFiorix] = useState<AtoGerado7RiDTO[]>([]);
  const [resumoRedacaoIa, setResumoRedacaoIa] = useState<{
    modeloPrincipal: string;
    scoreMedioLinter: number;
    promptsUtilizados: string[];
    duracaoMs: number;
  } | null>(null);
  const [linterPorAtoId, setLinterPorAtoId] = useState<
    Record<
      number,
      {
        score: number;
        valid: boolean;
        errors: Array<{ code: string; message: string }>;
        warnings: Array<{ code: string; message: string }>;
        promptSlug: string | null;
        codigoItn004: string | null;
        modeloLlm: string;
        pendencias: string[];
        naoInformados: string[];
      }
    >
  >({});
  const [exportingRtfKey, setExportingRtfKey] = useState<string | null>(null);
  const [comparacoesWebriPorAtoId, setComparacoesWebriPorAtoId] = useState<Record<number, ComparacaoMinutaWebriDTO>>({});
  const [comparandoWebriAtoId, setComparandoWebriAtoId] = useState<number | null>(null);
  const [copiedWebriAtoId, setCopiedWebriAtoId] = useState<number | null>(null);

  // Dossiê persistido FIORIX (histórico protegido, Checklist, Nota Devolutiva e Aprovação Nominal)
  const [dossieFiorix, setDossieFiorix] = useState<DossieFiorixCompletoDTO | null>(null);
  const [anotacoes, setAnotacoes] = useState<AnotacaoQualificacaoDTO[]>([]);
  const [exportacoes, setExportacoes] = useState<ExportacaoQualificacaoDTO[]>([]);
  const [avisoConcorrencia, setAvisoConcorrencia] = useState<string | null>(null);
  const [loadingFiorixDossie, setLoadingFiorixDossie] = useState(false);
  const [savingFiorix, setSavingFiorix] = useState(false);
  const [exportingDocxKey, setExportingDocxKey] = useState<string | null>(null);
  const [feedbackFiorix, setFeedbackFiorix] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [desistenciaAlvo, setDesistenciaAlvo] = useState<{
    recepcaoProcessoId: number;
    numeroProtocolo: string;
    ehLiberacaoGerencial: boolean;
    qualificadorAtualNome: string | null;
    origem: 'fila' | 'estudio';
  } | null>(null);
  const [motivoDesistenciaDraft, setMotivoDesistenciaDraft] = useState('');
  const [enviandoDesistencia, setEnviandoDesistencia] = useState(false);
  const [estornoAlvo, setEstornoAlvo] = useState<{
    recepcaoProcessoId: number;
    numeroProtocolo: string;
    tipo: 'CONFERIDO' | 'EXIGENCIAS';
    ehEstornoGerencial: boolean;
    gateUsuarioNome: string | null;
    origem: 'fila' | 'estudio';
  } | null>(null);
  const [motivoEstornoDraft, setMotivoEstornoDraft] = useState('');
  const [enviandoEstorno, setEnviandoEstorno] = useState(false);

  const [statusDraft, setStatusDraft] = useState<StatusCanonicoQualificacao>('EM_QUALIFICACAO');
  const [checklistDraft, setChecklistDraft] = useState<ChecklistItemQualificacao[]>(() => criarChecklistPadrao());
  const [exigenciasDraft, setExigenciasDraft] = useState<ExigenciaNotaDTO[]>([]);
  const [notaTextoDraft, setNotaTextoDraft] = useState('');

  // Formulário de anotação append-only
  const [noteTipoDraft, setNoteTipoDraft] = useState<NoteWriteType>('CONFERENCIA');
  const [noteEtapaDraft, setNoteEtapaDraft] = useState('');
  const [noteRefDraft, setNoteRefDraft] = useState('');
  const [noteTextoDraft, setNoteTextoDraft] = useState('');
  const [noteRetificaId, setNoteRetificaId] = useState<string | null>(null);

  // Automações seguras da aba Dossiê (auto-save, pré-preenchimento IA com trava visual)
  const [autoSaveChecklistState, setAutoSaveChecklistState] = useState<
    'idle' | 'saving' | 'saved' | 'error'
  >('idle');
  const [autoSaveStatusState, setAutoSaveStatusState] = useState<
    'idle' | 'saving' | 'saved' | 'error'
  >('idle');
  const [codigosChecklistIa, setCodigosChecklistIa] = useState<string[]>([]);
  const checklistAutoSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const autoPrefillKeyRef = useRef<string | null>(null);

  // Formulário de nova exigência (Nota Devolutiva)
  const [newExFator, setNewExFator] = useState<FatorExigenciaNota>('FORMALIDADE');
  const [newExTitulo, setNewExTitulo] = useState('');
  const [newExDesc, setNewExDesc] = useState('');
  const [newExBase, setNewExBase] = useState('');
  const [newExRef, setNewExRef] = useState('');
  const [newExVigencia, setNewExVigencia] = useState(true);

  // Biblioteca de Modelos de Nota Devolutiva
  const [modelosNota, setModelosNota] = useState<ModeloNotaDevolutivaDTO[]>([]);
  const [modelosNotaCarregados, setModelosNotaCarregados] = useState(false);
  const [loadingModelosNota, setLoadingModelosNota] = useState(false);
  const [bibliotecaAberta, setBibliotecaAberta] = useState(false);
  const [modeloBusca, setModeloBusca] = useState('');
  const [modeloFatorFiltro, setModeloFatorFiltro] = useState<'TODOS' | FatorExigenciaNota>('TODOS');

  // Redator de Nota Devolutiva 7º RI + Acervo real W:\DEVOLUCAO (Fase 3)
  const [redigindoNotaIa, setRedigindoNotaIa] = useState(false);
  const [notaIaResultado, setNotaIaResultado] = useState<ResultadoRedacaoNota7RiDTO | null>(null);
  const [erroNotaIa, setErroNotaIa] = useState<string | null>(null);
  const [acervoNotaAberto, setAcervoNotaAberto] = useState(false);
  const [acervoNotaBusca, setAcervoNotaBusca] = useState('');
  const [acervoNotaFator, setAcervoNotaFator] = useState<'TODOS' | FatorExigenciaNota>('TODOS');
  const [acervoNotaApenasAtuais, setAcervoNotaApenasAtuais] = useState(true);
  const [loadingAcervoNota, setLoadingAcervoNota] = useState(false);
  const [acervoNotaHits, setAcervoNotaHits] = useState<PrecedenteAcervoNota7RiDTO[]>([]);
  const [acervoNotaBuscado, setAcervoNotaBuscado] = useState(false);

  // Aprendizado contínuo com Notas Devolutivas oficiais do WebRI (ao vivo ou colada)
  const [textoNotaWebriManual, setTextoNotaWebriManual] = useState('');
  const [colarNotaWebriAberto, setColarNotaWebriAberto] = useState(false);
  const [aprendendoNotaWebri, setAprendendoNotaWebri] = useState(false);
  const [aprendizadosNotaWebri, setAprendizadosNotaWebri] = useState<AprendizadoNotaWebriDTO[]>([]);
  const [ultimoAprendizadoNotaWebri, setUltimoAprendizadoNotaWebri] =
    useState<AprendizadoNotaWebriDTO | null>(null);
  const [copiedWebriNotaId, setCopiedWebriNotaId] = useState<number | null>(null);

  // Consultor Jurídico IA contextual (fiorix_ia)
  const [iaPergunta, setIaPergunta] = useState('');
  const [iaConsultando, setIaConsultando] = useState(false);
  const [iaResposta, setIaResposta] = useState<FiorixIaRespostaAssistenteDTO | null>(null);
  const [iaErro, setIaErro] = useState<string | null>(null);

  // Assistente de Pré-Qualificação (Título × Matrícula)
  const [preAnalise, setPreAnalise] = useState<PreAnaliseResultadoDTO | null>(null);
  const [loadingPreAnalise, setLoadingPreAnalise] = useState(false);
  const [erroPreAnalise, setErroPreAnalise] = useState<string | null>(null);
  const [salvandoParecerPreAnalise, setSalvandoParecerPreAnalise] = useState(false);
  const [modoRelatorioExameIa, setModoRelatorioExameIa] = useState<'resumido' | 'detalhado'>(
    'resumido',
  );
  const [filtroNivelExameIa, setFiltroNivelExameIa] = useState<'TODOS' | NivelExameIa>('TODOS');
  const [mostrarDetalhesPreAnalise, setMostrarDetalhesPreAnalise] = useState(false);

  const exameIaOrganizado = useMemo(
    () =>
      dossie?.exameMaisRecente
        ? organizarExameIa(dossie.exameMaisRecente.perguntas)
        : null,
    [dossie?.exameMaisRecente],
  );

  const divergenciasPreAnaliseOrdenadas = useMemo(
    () => (preAnalise ? ordenarDivergenciasPreAnalise(preAnalise.divergencias) : []),
    [preAnalise],
  );

  // Fase C — Qualificação Instantânea Pré-Robô (SRVFILES + Backup OCR LV2)
  const [extraindoPreRobo, setExtraindoPreRobo] = useState(false);
  const [erroPreRobo, setErroPreRobo] = useState<string | null>(null);
  const [resumoPreRoboAtual, setResumoPreRoboAtual] = useState<ResumoPreRoboMetadataDTO | null>(null);

  // Fase E — Reexame Assistido Automático (SRVFILES · Bloco Interno)
  const [analisandoReexame, setAnalisandoReexame] = useState(false);
  const [erroReexameAssistido, setErroReexameAssistido] = useState<string | null>(null);
  const [resultadoReexameAssistido, setResultadoReexameAssistido] =
    useState<ResultadoReexameAssistidoDTO | null>(null);

  // Gate Humano Nominal
  const [gateKenConfirmado, setGateKenConfirmado] = useState(false);
  const [gateJustificativa, setGateJustificativa] = useState('');

  const showFiorixFeedback = useCallback((kind: 'ok' | 'err', text: string) => {
    setFeedbackFiorix({ kind, text });
    if (kind === 'ok') {
      setTimeout(() => {
        setFeedbackFiorix((prev) => (prev?.text === text ? null : prev));
      }, 4000);
    }
  }, []);

  const syncFiorixState = useCallback(
    (payload: {
      dossie: DossieFiorixCompletoDTO | null;
      anotacoes?: AnotacaoQualificacaoDTO[];
      exportacoes?: ExportacaoQualificacaoDTO[];
      avisoConcorrencia?: string | null;
    }) => {
      setDossieFiorix(payload.dossie);
      if (payload.anotacoes) setAnotacoes(payload.anotacoes);
      if (payload.exportacoes) setExportacoes(payload.exportacoes);
      if (payload.avisoConcorrencia !== undefined) {
        setAvisoConcorrencia(payload.avisoConcorrencia ?? null);
      }
      if (payload.dossie) {
        const d = payload.dossie;
        setStatusDraft(
          d.statusCanonico === 'HOMOLOGADO_PARA_WEBRI' ||
            d.statusCanonico === 'AGUARDANDO_QUALIFICACAO'
            ? 'EM_QUALIFICACAO'
            : d.statusCanonico,
        );
        setChecklistDraft(d.checklist);
        setExigenciasDraft(d.exigencias);
        setNotaTextoDraft(d.notaDevolutivaTexto || '');
        setContraditorioLiveOk(Boolean(d.contraditorioAoVivoConfirmado));
        setDossiesPorProcesso((prev) => ({
          ...prev,
          [d.recepcaoProcessoId]: {
            id: d.id,
            recepcaoProcessoId: d.recepcaoProcessoId,
            statusCanonico: d.statusCanonico,
            qualificadorAtualId: d.qualificadorAtualId,
            qualificadorAtualNome: d.qualificadorAtualNome,
            ultimaAtividadeEm: d.ultimaAtividadeEm,
            contraditorioAoVivoConfirmado: d.contraditorioAoVivoConfirmado,
            gateDecisao: d.gateDecisao,
            gateUsuarioId: d.gateUsuarioId ?? null,
            gateUsuarioNome: d.gateUsuarioNome ?? null,
            qtdExigencias: d.exigencias.length,
          },
        }));
      } else {
        setStatusDraft('EM_QUALIFICACAO');
        setChecklistDraft(criarChecklistPadrao());
        setExigenciasDraft([]);
        setNotaTextoDraft('');
        setContraditorioLiveOk(false);
      }
    },
    [],
  );

  const copiarTextoAto = useCallback(async (atoId: number, texto: string) => {
    if (!texto) return;
    const ok = await copiarTextoSeguro(texto);
    if (ok) {
      setCopiedAtoId(atoId);
      setTimeout(() => {
        setCopiedAtoId((prev) => (prev === atoId ? null : prev));
      }, 2000);
    }
  }, []);

  const docAbortRef = useRef<AbortController | null>(null);
  const docBlobUrlRef = useRef<string | null>(null);
  const docReqIdRef = useRef(0);
  const kenAbortRef = useRef<AbortController | null>(null);
  const kenReqIdRef = useRef(0);
  const webriReqSeqRef = useRef(0);
  const carregarMatriculaKenRef = useRef<((numeroMatricula: string, forceFresh?: boolean) => Promise<void>) | null>(null);

  const carregarModelosNota = useCallback(async () => {
    if (modelosNotaCarregados || loadingModelosNota) return;
    setLoadingModelosNota(true);
    try {
      const res = await fetch('/api/qualificacao-registral/modelos-nota', { cache: 'no-store' });
      const body = await res.json().catch(() => ({}));
      if (res.ok && body?.ok && Array.isArray(body.modelos)) {
        setModelosNota(body.modelos as ModeloNotaDevolutivaDTO[]);
        setModelosNotaCarregados(true);
      }
    } catch {
      // Silencioso: usuário ainda pode digitar exigências manualmente
    } finally {
      setLoadingModelosNota(false);
    }
  }, [loadingModelosNota, modelosNotaCarregados]);

  useEffect(() => {
    if (view === 'estudio' && copilotTab === 'nota' && !modelosNotaCarregados) {
      void carregarModelosNota();
    }
  }, [carregarModelosNota, copilotTab, modelosNotaCarregados, view]);

  const modelosNotaFiltrados = useMemo(() => {
    const q = modeloBusca.trim().toLowerCase();
    return modelosNota.filter((m) => {
      if (!m.ativo) return false;
      if (modeloFatorFiltro !== 'TODOS' && m.fator !== modeloFatorFiltro) return false;
      if (!q) return true;
      return (
        m.codigo.toLowerCase().includes(q) ||
        m.titulo.toLowerCase().includes(q) ||
        m.baseLegal.toLowerCase().includes(q)
      );
    });
  }, [modeloBusca, modeloFatorFiltro, modelosNota]);

  const previewImportacaoAlertas = useMemo(() => {
    if (!dossie) return null;
    return importarAlertasParaExigencias({
      dossie,
      contraditorioWebri,
      existentes: exigenciasDraft,
    });
  }, [contraditorioWebri, dossie, exigenciasDraft]);

  const resumoReexame = useMemo(() => {
    return avaliarResumoReexame({
      statusCanonico: dossieFiorix?.statusCanonico ?? null,
      exigencias: exigenciasDraft,
      dataLimiteValidade:
        dossie?.processo.dataLimiteValidade ?? dossieFiorix?.dataLimiteValidade ?? null,
      contraditorioWebri,
    });
  }, [contraditorioWebri, dossie?.processo.dataLimiteValidade, dossieFiorix?.dataLimiteValidade, dossieFiorix?.statusCanonico, exigenciasDraft]);

  const consultarBaseJuridicaIa = useCallback(
    async (perguntaOverride?: string) => {
      const q = (perguntaOverride ?? iaPergunta).trim();
      if (q.length < 3 || iaConsultando || !dossie) return;
      if (perguntaOverride) setIaPergunta(perguntaOverride);
      setIaConsultando(true);
      setIaErro(null);
      try {
        const proto = String(
          dossie.processo.numeroProtocoloExterno ||
            dossie.processo.protocoloLocal ||
            dossie.processo.id,
        );
        const contextoProtocolo = [
          dossie.processo.naturezaDescricao ? `Natureza: ${dossie.processo.naturezaDescricao}` : '',
          dossie.matriculas.length > 0
            ? `Matrículas: ${dossie.matriculas.map((m) => m.numeroMatricula).join(', ')}`
            : '',
          contraditorioWebri ? `Semáforo WebRI: ${contraditorioWebri.semaforo}` : '',
        ]
          .filter(Boolean)
          .join(' | ');

        const res = await fetch('/api/qualificacao-registral/assistente-ia', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'consultar',
            pergunta: q,
            protocoloRef: proto,
            contextoProtocolo: contextoProtocolo || null,
          }),
        });
        const body = await res.json().catch(() => ({}));
        if (!res.ok || !body?.ok || !body?.resposta) {
          setIaErro(body?.error || 'Falha ao consultar fiorix_ia.');
          return;
        }
        setIaResposta(body.resposta as FiorixIaRespostaAssistenteDTO);
      } catch {
        setIaErro('Erro de rede ao consultar fiorix_ia.');
      } finally {
        setIaConsultando(false);
      }
    },
    [contraditorioWebri, dossie, iaConsultando, iaPergunta],
  );

  const executarPreAnalise = useCallback(async () => {
    if (!dossie || loadingPreAnalise) return;
    setLoadingPreAnalise(true);
    setErroPreAnalise(null);
    try {
      const res = await fetch('/api/qualificacao-registral/pre-analise', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          dossie,
          contraditorioWebri,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || !body?.ok || !body?.analise) {
        setErroPreAnalise(body?.error || 'Não foi possível concluir a análise Título × Matrícula.');
        return;
      }
      if (body.dossieEnriquecido && typeof body.dossieEnriquecido === 'object') {
        setDossie(body.dossieEnriquecido as QualificacaoDossieDTO);
      }
      if (body.resumoPreRobo && typeof body.resumoPreRobo === 'object') {
        setResumoPreRoboAtual(body.resumoPreRobo as ResumoPreRoboMetadataDTO);
      }
      setPreAnalise(body.analise as PreAnaliseResultadoDTO);
      if (body.resumo && typeof body.resumo === 'object') {
        const resumo = body.resumo as PreQualificacaoFilaResumoDTO;
        setPreQualPorProcesso((prev) => ({
          ...prev,
          [resumo.recepcaoProcessoId]: resumo,
        }));
      }
    } catch {
      setErroPreAnalise('Erro de comunicação ao executar a análise Título × Matrícula.');
    } finally {
      setLoadingPreAnalise(false);
    }
  }, [contraditorioWebri, dossie, loadingPreAnalise]);

  const executarQualificacaoPreRobo = useCallback(
    async (forcarReextracao = false) => {
      if (!dossie || extraindoPreRobo) return;
      setExtraindoPreRobo(true);
      setErroPreRobo(null);
      try {
        const res = await fetch('/api/qualificacao-registral/extrair-pre-robo', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            recepcaoProcessoId: dossie.processo.id,
            numeroProtocolo:
              dossie.processo.numeroProtocoloExterno ||
              (dossie.processo.protocoloLocal ? String(dossie.processo.protocoloLocal) : null),
            forcarReextracao,
            usarLlm: true,
            executarPreAnaliseApos: true,
            contraditorioWebri,
            dossieSnapshot: dossie,
          }),
        });
        const body = await res.json().catch(() => ({}));
        if (!res.ok || !body?.ok) {
          setErroPreRobo(body?.error || 'Não foi possível extrair os dados Pré-Robô do SRVFILES.');
          return;
        }
        if (body.resumoPreRobo && typeof body.resumoPreRobo === 'object') {
          setResumoPreRoboAtual(body.resumoPreRobo as ResumoPreRoboMetadataDTO);
        }
        if (body.dossieEnriquecido && typeof body.dossieEnriquecido === 'object') {
          const enr = body.dossieEnriquecido as QualificacaoDossieDTO;
          setDossie(enr);
          if (!selectedMatriculaNum && enr.matriculas.length > 0 && enr.matriculas[0].numeroMatricula) {
            setSelectedMatriculaNum(enr.matriculas[0].numeroMatricula);
          }
        }
        if (body.preAnalise && typeof body.preAnalise === 'object') {
          setPreAnalise(body.preAnalise as PreAnaliseResultadoDTO);
        }
        if (body.preAnaliseResumo && typeof body.preAnaliseResumo === 'object') {
          const resumo = body.preAnaliseResumo as PreQualificacaoFilaResumoDTO;
          setPreQualPorProcesso((prev) => ({
            ...prev,
            [resumo.recepcaoProcessoId]: resumo,
          }));
        }
        if (body.aplicado) {
          showFiorixFeedback(
            'ok',
            body.avisoPreAnalise
              ? String(body.avisoPreAnalise)
              : 'Qualificação instantânea Pré-Robô concluída (SRVFILES + Backup OCR LV2).',
          );
          setCopilotTab('validacao');
        } else {
          const aviso = Array.isArray(body.resumoPreRobo?.avisos) && body.resumoPreRobo.avisos[0]
            ? String(body.resumoPreRobo.avisos[0])
            : 'Nenhum texto adicional encontrado no SRVFILES para este protocolo.';
          setErroPreRobo(aviso);
        }
      } catch {
        setErroPreRobo('Erro de comunicação ao executar extração instantânea Pré-Robô.');
      } finally {
        setExtraindoPreRobo(false);
      }
    },
    [contraditorioWebri, dossie, extraindoPreRobo, selectedMatriculaNum, showFiorixFeedback],
  );

  const aplicarExigenciasPreAnalise = useCallback(() => {
    if (!dossie || !preAnalise || preAnalise.exigenciasSugeridas.length === 0) return;
    const { merged, adicionadas, ignoradas } = mesclarExigenciasSemDuplicar(
      exigenciasDraft,
      preAnalise.exigenciasSugeridas,
    );
    setExigenciasDraft(merged);
    if (adicionadas > 0) {
      const proto = String(
        dossie.processo.numeroProtocoloExterno ||
          dossie.processo.protocoloLocal ||
          dossie.processo.id,
      );
      setNotaTextoDraft(
        montarTextoNotaDevolutivaLimpa({
          numeroProtocolo: proto,
          matriculas: dossie.matriculas.map((m) => m.numeroMatricula),
          naturezaTitulo: dossie.processo.naturezaDescricao ?? null,
          dataLimiteValidade: dossie.processo.dataLimiteValidade ?? null,
          exigencias: merged,
        }),
      );
      showFiorixFeedback(
        'ok',
        `${adicionadas} exigência(s) adicionada(s) à Nota Devolutiva${ignoradas > 0 ? ` (${ignoradas} já existente(s))` : ''}.`,
      );
    } else {
      showFiorixFeedback('ok', 'Todas as exigências sugeridas já estavam incluídas na Nota Devolutiva.');
    }
    setCopilotTab('nota');
  }, [dossie, exigenciasDraft, preAnalise, showFiorixFeedback]);

  const salvarParecerPreAnaliseNaTrilha = useCallback(async () => {
    if (!dossie || !preAnalise || salvandoParecerPreAnalise) return;
    setSalvandoParecerPreAnalise(true);
    setErroPreAnalise(null);
    try {
      if (!dossieFiorix) {
        const proto = String(
          dossie.processo.numeroProtocoloExterno ||
            dossie.processo.protocoloLocal ||
            dossie.processo.id,
        );
        const initRes = await fetch('/api/qualificacao-registral/dossie-fiorix', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            recepcaoProcessoId: dossie.processo.id,
            numeroProtocolo: proto,
            matriculas: dossie.matriculas.map((m) => m.numeroMatricula),
            naturezaTitulo: dossie.processo.naturezaDescricao ?? null,
            dataLimiteValidade: dossie.processo.dataLimiteValidade ?? null,
          }),
        });
        if (!initRes.ok) {
          const errJson = await initRes.json().catch(() => null);
          setErroPreAnalise(errJson?.error || 'Inicie o dossiê antes de salvar o parecer.');
          return;
        }
      }

      const res = await fetch('/api/qualificacao-registral/anotacoes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          recepcaoProcessoId: dossie.processo.id,
          tipoAnotacao: 'PARECER',
          etapaDocumento: 'Pré-análise Título × Matrícula',
          texto: formatarResumoParecerParaTrilha(preAnalise),
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || !body?.ok) {
        setErroPreAnalise(body?.error || 'Falha ao salvar parecer no dossiê.');
        return;
      }
      if (Array.isArray(body.anotacoes)) {
        setAnotacoes(body.anotacoes as AnotacaoQualificacaoDTO[]);
      }
      showFiorixFeedback('ok', 'Parecer da pré-análise salvo no histórico do dossiê.');
    } catch {
      setErroPreAnalise('Erro de comunicação ao salvar parecer no dossiê.');
    } finally {
      setSalvandoParecerPreAnalise(false);
    }
  }, [dossie, dossieFiorix, preAnalise, salvandoParecerPreAnalise, showFiorixFeedback]);

  const revalidarContraditorioWebri = useCallback(
    async (targetDossie: QualificacaoDossieDTO) => {
      const reqId = ++webriReqSeqRef.current;
      setLoadingContraditorioWebri(true);
      setErroContraditorioWebri(null);
      setWebriUpdateRequired(false);
      try {
        const numeroProtocolo =
          targetDossie.processo.numeroProtocoloExterno ||
          targetDossie.processo.protocoloLocal ||
          null;
        const matriculas = targetDossie.matriculas.map((m) => m.numeroMatricula);
        const ultimosAtosSiplania: Record<string, number | null> = {};
        for (const m of targetDossie.matriculas) {
          ultimosAtosSiplania[m.numeroMatricula] = m.ultimoAtoSequenciaWebri ?? null;
        }
        const res = await fetch('/api/qualificacao-registral/contraditorio-webri', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            numeroProtocolo,
            matriculas,
            siplaniaRoboAtualizadoEm: targetDossie.processo.roboAtualizadoEm ?? null,
            ultimosAtosSiplania,
          }),
        });
        const body = await res.json().catch(() => ({}));
        if (reqId !== webriReqSeqRef.current) return;
        if (!res.ok || !body?.ok || !body?.contraditorioWebri) {
          setWebriUpdateRequired(Boolean(body?.connectorUpdateRequired));
          setErroContraditorioWebri(
            body?.error || 'Não foi possível consultar o contraditório ao vivo no WebRI.',
          );
          return;
        }
        const webriLoaded = body.contraditorioWebri as QualificacaoContraditorioWebriDTO;
        setContraditorioWebri(webriLoaded);
        setMostrarTodosConcorrentes(false);
        if (
          Array.isArray(webriLoaded.matriculasConsultadas) &&
          webriLoaded.matriculasConsultadas.length > 0 &&
          activeProcessoIdRef.current === targetDossie.processo.id
        ) {
          const descobertas = webriLoaded.matriculasConsultadas.map((num) => String(num));
          setDossie((prev) => {
            if (!prev || prev.processo.id !== targetDossie.processo.id) return prev;
            const existentes = new Set(
              prev.matriculas.map((m) => String(m.numeroMatricula).replace(/\D+/g, '')),
            );
            const faltantes = descobertas.filter((num) => !existentes.has(num));
            if (faltantes.length === 0) return prev;
            const extras = faltantes.map((numeroMatricula, idx) => ({
              numeroMatricula,
              matriculaId: null,
              ordem: prev.matriculas.length + idx,
              origem: 'webri_ao_vivo',
              ultimoAtoSequencia: null,
              ultimoAtoNumeroTipo: null,
              totalAtos: null,
              ultimoAtoSequenciaWebri: null,
              dataConsultaWebri: webriLoaded.consultadoEm ?? null,
              titulares: [],
              indisponibilidadesAtivas: [],
              indisponibilidadesBaixadas: [],
              filiacoes: [],
            }));
            return {
              ...prev,
              matriculas: [...prev.matriculas, ...extras],
              processo: {
                ...prev.processo,
                matriculas: Array.from(new Set([...prev.processo.matriculas, ...faltantes])),
              },
            };
          });
          if (targetDossie.matriculas.length === 0) {
            void carregarMatriculaKenRef.current?.(descobertas[0], false);
          }
        }
      } catch {
        if (reqId !== webriReqSeqRef.current) return;
        setErroContraditorioWebri(
          'Falha de comunicação ao consultar o contraditório ao vivo no SRVSQL\\WEBRI.',
        );
      } finally {
        if (reqId === webriReqSeqRef.current) {
          setLoadingContraditorioWebri(false);
        }
      }
    },
    [],
  );

  const revokeDocBlobUrl = useCallback(() => {
    if (docBlobUrlRef.current && docBlobUrlRef.current.startsWith('blob:')) {
      URL.revokeObjectURL(docBlobUrlRef.current);
    }
    docBlobUrlRef.current = null;
  }, []);

  useEffect(() => {
    return () => {
      docAbortRef.current?.abort();
      kenAbortRef.current?.abort();
      revokeDocBlobUrl();
      if (checklistAutoSaveTimerRef.current) {
        clearTimeout(checklistAutoSaveTimerRef.current);
      }
    };
  }, [revokeDocBlobUrl]);

  const carregarFila = useCallback(async (protFilter?: string) => {
    autoPreQualTentadosRef.current.clear();
    setLoadingFila(true);
    setAvisoFila(null);
    try {
      const term = (protFilter ?? searchProtocolo).trim();
      const qs = buildFilaQueryParams({
        limit: 100,
        apenasAbertos,
        searchProtocolo: term,
      });

      const res = await fetch(`/api/qualificacao-registral/fila?${qs.toString()}`, {
        cache: 'no-store',
      });
      const body = await res.json();
      if (!res.ok) {
        setConnectorOnline(false);
        setAvisoFila(body?.error || 'Falha ao consultar a fila de Qualificação Registral.');
        return;
      }
      const items = Array.isArray(body.fila) ? (body.fila as QualificacaoProcessoFilaDTO[]) : [];
      setConnectorOnline(Boolean(body.connectorOnline));
      setModoContingencia(Boolean(body.modoContingencia));
      setMotivoContingencia(body.motivoContingencia ? String(body.motivoContingencia) : null);
      setFila(items);
      if (body.dossiesPorProcesso && typeof body.dossiesPorProcesso === 'object') {
        setDossiesPorProcesso(body.dossiesPorProcesso as Record<number, DossieFiorixResumoFilaDTO>);
      }
      if (body.preQualificacoesPorProcesso && typeof body.preQualificacoesPorProcesso === 'object') {
        setPreQualPorProcesso(
          body.preQualificacoesPorProcesso as Record<number, PreQualificacaoFilaResumoDTO>,
        );
      }
      if (body.webriWorkflowPorProtocolo && typeof body.webriWorkflowPorProtocolo === 'object') {
        setWebriWorkflowPorProtocolo(
          body.webriWorkflowPorProtocolo as Record<string, QualificacaoWebriWorkflowResumoFilaDTO>,
        );
      }
      if (term) {
        setOcultarCertidoes(false);
      }
      setRemoteSearchTerm(term);
      setCurrentPage(1);
      setHasMoreRemote(!term && items.length >= 40);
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

  const carregarMaisAntigos = useCallback(async () => {
    if (fila.length === 0 || loadingMore) return;
    const minId = Math.min(...fila.map((f) => f.id));
    if (!Number.isFinite(minId) || minId <= 0) return;
    setLoadingMore(true);
    setAvisoFila(null);
    try {
      const qs = new URLSearchParams();
      qs.set('limit', '40');
      qs.set('cursorId', String(minId));
      if (apenasAbertos) qs.set('apenasAbertos', '1');

      const res = await fetch(`/api/qualificacao-registral/fila?${qs.toString()}`, {
        cache: 'no-store',
      });
      const body = await res.json();
      if (!res.ok) {
        setAvisoFila(body?.error || 'Falha ao carregar protocolos mais antigos.');
        return;
      }
      const novos = Array.isArray(body.fila) ? (body.fila as QualificacaoProcessoFilaDTO[]) : [];
      setConnectorOnline(Boolean(body.connectorOnline));
      setFila((prev) => {
        const seen = new Set(prev.map((i) => i.id));
        const merged = [...prev];
        for (const item of novos) {
          if (!seen.has(item.id)) {
            seen.add(item.id);
            merged.push(item);
          }
        }
        return merged;
      });
      setHasMoreRemote(novos.length >= 40);
      if (body.dossiesPorProcesso && typeof body.dossiesPorProcesso === 'object') {
        setDossiesPorProcesso((prev) => ({
          ...prev,
          ...(body.dossiesPorProcesso as Record<number, DossieFiorixResumoFilaDTO>),
        }));
      }
      if (body.preQualificacoesPorProcesso && typeof body.preQualificacoesPorProcesso === 'object') {
        setPreQualPorProcesso((prev) => ({
          ...prev,
          ...(body.preQualificacoesPorProcesso as Record<number, PreQualificacaoFilaResumoDTO>),
        }));
      }
      if (body.webriWorkflowPorProtocolo && typeof body.webriWorkflowPorProtocolo === 'object') {
        setWebriWorkflowPorProtocolo((prev) => ({
          ...prev,
          ...(body.webriWorkflowPorProtocolo as Record<string, QualificacaoWebriWorkflowResumoFilaDTO>),
        }));
      }
      if (body.coletadoEm) setColetadoEm(body.coletadoEm);
      if (body.aviso) setAvisoFila(String(body.aviso));
    } catch {
      setAvisoFila('Não foi possível carregar mais protocolos do SiplanIA.');
    } finally {
      setLoadingMore(false);
    }
  }, [apenasAbertos, fila, loadingMore]);

  useEffect(() => {
    void carregarFila('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apenasAbertos]);

  const carregarOcrDocumento = useCallback(async (doc: QualificacaoDocumentoDTO) => {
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

  const carregarDocumentoOriginal = useCallback(
    async (doc: QualificacaoDocumentoDTO, forceFresh = false) => {
      docAbortRef.current?.abort();
      const controller = new AbortController();
      docAbortRef.current = controller;
      const reqId = ++docReqIdRef.current;

      revokeDocBlobUrl();
      setDocOriginal(null);
      setErroDocOriginal(null);
      setProgressoDocOriginal(null);
      setDocOriginalPageIdx(0);
      setDocOriginalZoom(100);
      setDocOriginalRotation(0);

      const alvo = mapearCaminhoSiplanParaConnector(doc.caminhoArquivo, doc.nomeArquivo);
      if (!alvo) {
        setLoadingDocOriginal(false);
        setErroDocOriginal(
          'Este arquivo não está mapeado em uma pasta compartilhada autorizada do SRVFILES (ex.: origem interna do SiplanIA). Consulte a aba "OCR (apoio)".',
        );
        return;
      }
      if (alvo.kind === 'unsupported') {
        setLoadingDocOriginal(false);
        setErroDocOriginal(
          `Formato ${alvo.extension || 'desconhecido'} sem pré-visualização embutida. Utilize o botão de download ou a aba "OCR (apoio)".`,
        );
        return;
      }

      setLoadingDocOriginal(true);
      try {
        const loaded = await carregarArquivoOriginalViaConnector(alvo, {
          signal: controller.signal,
          forceFresh,
          pageStart: 1,
          pageEnd: 12,
          onProgress: (recebido, total) => {
            if (reqId === docReqIdRef.current && !controller.signal.aborted) {
              setProgressoDocOriginal({ recebido, total });
            }
          },
        });
        if (reqId !== docReqIdRef.current || controller.signal.aborted) {
          if ((loaded.kind === 'pdf' || loaded.kind === 'image') && loaded.blobUrl.startsWith('blob:')) {
            URL.revokeObjectURL(loaded.blobUrl);
          }
          return;
        }
        if ((loaded.kind === 'pdf' || loaded.kind === 'image') && loaded.blobUrl.startsWith('blob:')) {
          docBlobUrlRef.current = loaded.blobUrl;
        }
        setDocOriginal(loaded);
      } catch (err) {
        const isAbort = err instanceof Error && err.name === 'AbortError';
        if (reqId !== docReqIdRef.current || controller.signal.aborted || isAbort) return;
        setErroDocOriginal(
          err instanceof Error
            ? err.message
            : 'Não foi possível carregar o documento original no SRVFILES.',
        );
      } finally {
        if (reqId === docReqIdRef.current) {
          setLoadingDocOriginal(false);
          setProgressoDocOriginal(null);
        }
      }
    },
    [revokeDocBlobUrl],
  );

  const selecionarDocumento = useCallback(
    (doc: QualificacaoDocumentoDTO) => {
      setSelectedDocId(doc.id);
      void carregarDocumentoOriginal(doc, false);
      void carregarOcrDocumento(doc);
    },
    [carregarDocumentoOriginal, carregarOcrDocumento],
  );

  const carregarMatriculaKen = useCallback(async (numeroMatricula: string, forceFresh = false) => {
    const alvo = mapearMatriculaLv2ParaConnector(numeroMatricula);
    if (!alvo) {
      setErroKen('Informe um número de matrícula válido (apenas dígitos, maior que zero).');
      return;
    }

    kenAbortRef.current?.abort();
    const controller = new AbortController();
    kenAbortRef.current = controller;
    const reqId = ++kenReqIdRef.current;

    setSelectedMatriculaNum(alvo.numeroLimpo);
    setPainel2Mode('ken');
    setKenOriginal(null);
    setErroKen(null);
    setKenPageIdx(0);
    setKenZoom(100);
    setKenRotation(0);
    setLoadingKen(true);
    setLoadingMoreKen(false);

    try {
      const loaded = await carregarArquivoOriginalViaConnector(alvo, {
        signal: controller.signal,
        forceFresh,
        pageStart: 1,
        pageEnd: 4,
      });
      if (reqId !== kenReqIdRef.current || controller.signal.aborted) return;
      if (loaded.kind !== 'ken_tif') {
        setErroKen('Resposta inesperada ao decodificar matrícula .KEN.');
        return;
      }
      setKenOriginal(loaded);
      setLoadingKen(false);

      // Carrega lotes complementares (até 120 fichas) em segundo plano sem travar a tela
      const totalFichas = Math.min(loaded.pageCount || loaded.pages.length, 120);
      if (totalFichas > loaded.pages.length) {
        setLoadingMoreKen(true);
        void (async () => {
          const batchSize = 16;
          try {
            for (let start = loaded.pages.length + 1; start <= totalFichas; start += batchSize) {
              if (reqId !== kenReqIdRef.current || controller.signal.aborted) return;
              const end = Math.min(totalFichas, start + batchSize - 1);
              const extraPages = await carregarLotePaginasKenTif({
                rootId: alvo.rootId,
                relativePath: alvo.relativePath,
                pageStart: start,
                pageEnd: end,
                signal: controller.signal,
              });
              if (reqId !== kenReqIdRef.current || controller.signal.aborted) return;
              if (extraPages.length === 0) break;
              setKenOriginal((prev) => {
                if (!prev || prev.fileName !== loaded.fileName) return prev;
                return { ...prev, pages: [...prev.pages, ...extraPages] };
              });
            }
          } catch {
            // Mantém as fichas já carregadas
          } finally {
            if (reqId === kenReqIdRef.current) {
              setLoadingMoreKen(false);
            }
          }
        })();
      }
    } catch (err) {
      const isAbort = err instanceof Error && err.name === 'AbortError';
      if (reqId !== kenReqIdRef.current || controller.signal.aborted || isAbort) return;
      setErroKen(
        err instanceof Error
          ? err.message
          : `Não foi possível carregar a matrícula ${alvo.numeroLimpo} (.KEN) no SRVFILES.`,
      );
      setLoadingKen(false);
    }
  }, []);

  useEffect(() => {
    carregarMatriculaKenRef.current = carregarMatriculaKen;
  }, [carregarMatriculaKen]);

  const deepLinkHandledRef = useRef(false);
  const ultimoAbrirDossieRef = useRef<{
    recepcaoProcessoId: number;
    protocoloHint?: string | null;
    hints?: {
      matriculas?: string[] | null;
      webriSituacao?: string | null;
      webriDataUltimaReentrada?: string | null;
    };
  } | null>(null);

  const abrirDossiePorId = useCallback(
    async (
      recepcaoProcessoId: number,
      protocoloHint?: string | null,
      hints?: {
        matriculas?: string[] | null;
        webriSituacao?: string | null;
        webriDataUltimaReentrada?: string | null;
      },
    ) => {
      triagemAbortRef.current = true;
      ultimoAbrirDossieRef.current = { recepcaoProcessoId, protocoloHint, hints };
      docAbortRef.current?.abort();
      kenAbortRef.current?.abort();
      revokeDocBlobUrl();
      setView('estudio');
      setDossie(null);
      setErroDossie(null);
      setSelectedDocId(null);
      setDocOriginal(null);
      setErroDocOriginal(null);
      setLoadingDocOriginal(false);
      setProgressoDocOriginal(null);
      setOcrPages([]);
      setErroOcr(null);
      setSelectedMatriculaNum('');
      setManualMatriculaInput('');
      setKenOriginal(null);
      setErroKen(null);
      setLoadingKen(false);
      setLoadingMoreKen(false);
      setPainel1Mode('original');
      setPainel2Mode('ken');
      setContraditorioLiveOk(false);
      activeProcessoIdRef.current = recepcaoProcessoId;
      webriReqSeqRef.current += 1;
      setContraditorioWebri(null);
      setLoadingContraditorioWebri(false);
      setErroContraditorioWebri(null);
      setWebriUpdateRequired(false);
      setMostrarTodosConcorrentes(false);
      setAtoTextoEditado({});
      setAtoEditandoId(null);
      setAtosGeradosFiorix([]);
      setResumoRedacaoIa(null);
      setLinterPorAtoId({});
      setDossieFiorix(null);
      setAnotacoes([]);
      setExportacoes([]);
      setAvisoConcorrencia(null);
      setFeedbackFiorix(null);
      setGateKenConfirmado(false);
      setGateJustificativa('');
      setNoteRetificaId(null);
      setPreAnalise(null);
      setErroPreAnalise(null);
      setModoRelatorioExameIa('resumido');
      setFiltroNivelExameIa('TODOS');
      setMostrarDetalhesPreAnalise(false);
      setErroPreRobo(null);
      setResumoPreRoboAtual(null);
      setErroReexameAssistido(null);
      setResultadoReexameAssistido(null);
      setNotaIaResultado(null);
      setErroNotaIa(null);
      setAcervoNotaHits([]);
      setAcervoNotaBuscado(false);
      setTextoNotaWebriManual('');
      setColarNotaWebriAberto(false);
      setAprendizadosNotaWebri([]);
      setUltimoAprendizadoNotaWebri(null);
      setCopiedWebriNotaId(null);
      setAutoSaveChecklistState('idle');
      setAutoSaveStatusState('idle');
      setCodigosChecklistIa([]);
      autoPrefillKeyRef.current = null;
      if (checklistAutoSaveTimerRef.current) {
        clearTimeout(checklistAutoSaveTimerRef.current);
        checklistAutoSaveTimerRef.current = null;
      }
      setLoadingFiorixDossie(true);
      setLoadingDossie(true);

      // Pré-carregamento paralelo da 1ª matrícula (.KEN) quando já conhecida pela fila
      const preFetchedMatricula =
        hints?.matriculas?.find((m) => normalizarDigitosMatricula(m).length > 0) ?? null;
      if (preFetchedMatricula) {
        void carregarMatriculaKen(preFetchedMatricula, false);
      }

      // Carrega histórico de aprendizado com Notas Devolutivas do WebRI (não bloqueante)
      if (protocoloHint) {
        fetch(
          `/api/qualificacao-registral/aprender-nota-webri?numeroProtocolo=${encodeURIComponent(protocoloHint)}`,
          { cache: 'no-store' },
        )
          .then((r) => r.json())
          .then((j) => {
            if (activeProcessoIdRef.current !== recepcaoProcessoId || !j?.ok) return;
            if (Array.isArray(j.aprendizados)) {
              setAprendizadosNotaWebri(j.aprendizados as AprendizadoNotaWebriDTO[]);
            }
          })
          .catch(() => {});
      }

      // Sempre consulta a pré-qualificação salva; se ausente ou desatualizada,
      // recalcula automaticamente após o dossiê carregar (evita colisão no Connector).
      let precisaRecalcularMotorAposDossie = false;
      const preAnaliseSalvaPromise: Promise<void> = (() => {
        setCopilotTab('validacao');
        const protoKeyOpen = String(protocoloHint || '').replace(/\D+/g, '');
        const wfOpen = protoKeyOpen ? webriWorkflowPorProtocolo[protoKeyOpen] : undefined;
        const ehModoConsultaWebri = deveOcultarNaFilaPadraoAberta({
          statusCanonico: dossiesPorProcesso[recepcaoProcessoId]?.statusCanonico,
          webriFaseCodigo: wfOpen?.faseCodigo,
          webriSituacao: hints?.webriSituacao ?? null,
          webriDataUltimaReentrada: hints?.webriDataUltimaReentrada ?? null,
          dossieUltimaAtividadeEm:
            dossiesPorProcesso[recepcaoProcessoId]?.ultimaAtividadeEm ?? null,
        });
        return fetch(
          `/api/qualificacao-registral/pre-analise?recepcaoProcessoId=${recepcaoProcessoId}`,
          { cache: 'no-store' },
        )
          .then(async (r) => {
            const j = await r.json().catch(() => null);
            if (activeProcessoIdRef.current !== recepcaoProcessoId || !r.ok || !j?.ok) {
              if (activeProcessoIdRef.current === recepcaoProcessoId && !ehModoConsultaWebri) {
                precisaRecalcularMotorAposDossie = true;
              }
              return;
            }
            if (j.analise) {
              setPreAnalise(j.analise as PreAnaliseResultadoDTO);
            }
            if ((!j.analise || j.motorDesatualizado) && !ehModoConsultaWebri) {
              precisaRecalcularMotorAposDossie = true;
            }
          })
          .catch(() => {
            if (activeProcessoIdRef.current === recepcaoProcessoId && !ehModoConsultaWebri) {
              precisaRecalcularMotorAposDossie = true;
            }
          });
      })();

      const fiorixPromise = fetch(
        `/api/qualificacao-registral/dossie-fiorix?recepcaoProcessoId=${recepcaoProcessoId}${protocoloHint ? `&numeroProtocolo=${encodeURIComponent(protocoloHint)}` : ''}`,
        { cache: 'no-store' },
      )
        .then(async (r) => {
          const j = await r.json();
          if (activeProcessoIdRef.current !== recepcaoProcessoId) return;
          if (r.ok && j.ok) {
            syncFiorixState({
              dossie: j.dossie ?? null,
              anotacoes: Array.isArray(j.anotacoes) ? j.anotacoes : [],
              exportacoes: Array.isArray(j.exportacoes) ? j.exportacoes : [],
              avisoConcorrencia: j.avisoConcorrencia ?? null,
            });
          }
        })
        .catch(() => {})
        .finally(() => {
          if (activeProcessoIdRef.current === recepcaoProcessoId) {
            setLoadingFiorixDossie(false);
          }
        });
      void fiorixPromise;

      try {
        const res = await fetch(
          `/api/qualificacao-registral/dossie?recepcaoProcessoId=${recepcaoProcessoId}${protocoloHint ? `&protocolo=${encodeURIComponent(protocoloHint)}` : ''}`,
          { cache: 'no-store' },
        );
        const body = await res.json();
        if (activeProcessoIdRef.current !== recepcaoProcessoId) return;
        if (!res.ok || !body.ok || !body.dossie) {
          setErroDossie(body?.error || 'Dossiê não disponível no SiplanIA.');
          return;
        }
        const loaded = body.dossie as QualificacaoDossieDTO;
        if (typeof body.modoContingencia === 'boolean') {
          setModoContingencia(body.modoContingencia);
          setMotivoContingencia(body.motivoContingencia ? String(body.motivoContingencia) : null);
        }
        setDossie(loaded);
        void revalidarContraditorioWebri(loaded);
        if (loaded.documentos.length > 0) {
          const docPrincipal = escolherDocumentoPrincipal(loaded.documentos);
          selecionarDocumento(docPrincipal);
        }
        // Só agora (com o dossiê já carregado) recalcula motor desatualizado sem disputar o Connector
        void preAnaliseSalvaPromise.then(async () => {
          if (
            !precisaRecalcularMotorAposDossie ||
            activeProcessoIdRef.current !== recepcaoProcessoId
          ) {
            return;
          }
          setLoadingPreAnalise(true);
          try {
            const rr = await fetch('/api/qualificacao-registral/pre-analise', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                mode: 'por_protocolo',
                recepcaoProcessoId,
                incluirWebri: true,
                usarLlm: false,
              }),
            });
            const jb = await rr.json().catch(() => null);
            if (
              activeProcessoIdRef.current === recepcaoProcessoId &&
              rr.ok &&
              jb?.ok &&
              jb.analise
            ) {
              setPreAnalise(jb.analise as PreAnaliseResultadoDTO);
              if (jb.resumo && typeof jb.resumo === 'object') {
                const resumoAtualizado = jb.resumo as PreQualificacaoFilaResumoDTO;
                setPreQualPorProcesso((prev) => ({
                  ...prev,
                  [resumoAtualizado.recepcaoProcessoId]: resumoAtualizado,
                }));
              }
            }
          } catch {
            // Não interrompe a visualização do dossiê
          } finally {
            if (activeProcessoIdRef.current === recepcaoProcessoId) {
              setLoadingPreAnalise(false);
            }
          }
        });
        const primeiraMatriculaDossie = loaded.matriculas[0]?.numeroMatricula ?? null;
        if (
          primeiraMatriculaDossie &&
          deveRecarregarMatriculaAposDossie(preFetchedMatricula, primeiraMatriculaDossie)
        ) {
          void carregarMatriculaKen(primeiraMatriculaDossie, false);
        }
      } catch {
        if (activeProcessoIdRef.current === recepcaoProcessoId) {
          setErroDossie('Erro de comunicação ao buscar dossiê no SiplanIA.');
        }
      } finally {
        if (activeProcessoIdRef.current === recepcaoProcessoId) {
          setLoadingDossie(false);
        }
      }
    },
    [carregarMatriculaKen, dossiesPorProcesso, revalidarContraditorioWebri, revokeDocBlobUrl, selecionarDocumento, syncFiorixState, webriWorkflowPorProtocolo],
  );

  const abrirDossie = useCallback(
    (item: QualificacaoProcessoFilaDTO) =>
      abrirDossiePorId(
        item.id,
        item.numeroProtocoloExterno || (item.protocoloLocal ? String(item.protocoloLocal) : null),
        {
          matriculas: item.matriculas,
          webriSituacao: item.webriResumo?.situacao ?? null,
          webriDataUltimaReentrada: item.webriResumo?.dataUltimaReentrada ?? null,
        },
      ),
    [abrirDossiePorId],
  );

  useEffect(() => {
    if (deepLinkHandledRef.current || typeof window === 'undefined') return;
    const raw = new URLSearchParams(window.location.search).get('recepcaoProcessoId');
    if (!raw) return;
    const parsedId = Number(raw);
    if (!Number.isInteger(parsedId) || parsedId <= 0) return;
    deepLinkHandledRef.current = true;
    void abrirDossiePorId(parsedId);
  }, [abrirDossiePorId]);

  const resolucaoSequenciaPorAtoId = useMemo(() => {
    if (!dossie || dossie.atos.length === 0) return {};
    return resolverSequenciaAtosComWebri(dossie.atos, {
      matriculasWebri: contraditorioWebri?.matriculas ?? null,
      minutasProtocoloWebri: contraditorioWebri?.protocoloAtual?.minutasEmDigitacao ?? null,
      matriculaFallback:
        dossie.matriculas[0]?.numeroMatricula ?? dossie.processo.matriculas[0] ?? null,
    });
  }, [
    contraditorioWebri?.matriculas,
    contraditorioWebri?.protocoloAtual?.minutasEmDigitacao,
    dossie,
  ]);

  const minutaConsolidada = useMemo(() => {
    if (!dossie || dossie.atos.length === 0) {
      return { itens: [], textoConsolidado: '', qtdIncompletos: 0 };
    }
    const negocios = extrairExtratoContraditorio(
      dossie.processo.resumoEscrituraJson,
      dossie.atos,
    ).negocios;
    return montarMinutaConsolidadaAtos(dossie.atos, {
      protocoloAtual:
        dossie.processo.numeroProtocoloExterno || dossie.processo.protocoloLocal || null,
      negocios,
      overridesPorAtoId: atoTextoEditado,
      resolucaoSequenciaPorAtoId,
    });
  }, [atoTextoEditado, dossie, resolucaoSequenciaPorAtoId]);

  const obterMinutaPrincipalTexto = useCallback((): string => {
    const novosTexto = atosGeradosFiorix
      .filter((a) => a.atoSiplaniaId === null && a.textoMinuta.trim())
      .map((a) => a.textoMinuta.trim());
    const parts = [minutaConsolidada.textoConsolidado, ...novosTexto].filter(Boolean);
    if (parts.length > 0) return parts.join('\n\n────────────────────────\n\n');
    return dossieFiorix?.minutaTexto || '';
  }, [atosGeradosFiorix, dossieFiorix?.minutaTexto, minutaConsolidada.textoConsolidado]);

  const iniciarOuRetomarDossie = useCallback(async () => {
    if (!dossie || savingFiorix) return;
    setSavingFiorix(true);
    setFeedbackFiorix(null);
    try {
      const proto = String(
        dossie.processo.numeroProtocoloExterno ||
          dossie.processo.protocoloLocal ||
          dossie.processo.id,
      );
      const res = await fetch('/api/qualificacao-registral/dossie-fiorix', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          recepcaoProcessoId: dossie.processo.id,
          numeroProtocolo: proto,
          matriculas: dossie.matriculas.map((m) => m.numeroMatricula),
          naturezaTitulo: dossie.processo.naturezaDescricao ?? null,
          dataLimiteValidade: dossie.processo.dataLimiteValidade ?? null,
          minutaInicial: obterMinutaPrincipalTexto() || null,
        }),
      });
      const body = await res.json();
      if (!res.ok || !body.ok) {
        showFiorixFeedback('err', body?.error || 'Falha ao iniciar dossiê.');
        return;
      }
      syncFiorixState({
        dossie: body.dossie,
        anotacoes: body.anotacoes,
        exportacoes: body.exportacoes,
        avisoConcorrencia: body.avisoConcorrencia ?? null,
      });
      showFiorixFeedback('ok', 'Qualificação registrada na trilha append-only.');
      setCopilotTab('dossie');
    } catch {
      showFiorixFeedback('err', 'Erro de rede ao iniciar dossiê.');
    } finally {
      setSavingFiorix(false);
    }
  }, [dossie, obterMinutaPrincipalTexto, savingFiorix, showFiorixFeedback, syncFiorixState]);

  const patchDossieFiorix = useCallback(
    async (
      updates: {
        statusCanonico?: StatusCanonicoQualificacao;
        checklist?: ChecklistItemQualificacao[];
        exigencias?: ExigenciaNotaDTO[];
        notaDevolutivaTexto?: string | null;
        minutaTexto?: string | null;
        contraditorioAoVivoConfirmado?: boolean;
        eventoReexameTexto?: string;
      },
      successMsg: string,
    ) => {
      if (!dossie) return;
      setSavingFiorix(true);
      setFeedbackFiorix(null);
      try {
        // Garante que o dossiê exista antes do primeiro PATCH (ex.: confirmar contraditório)
        if (!dossieFiorix) {
          const proto = String(
            dossie.processo.numeroProtocoloExterno ||
              dossie.processo.protocoloLocal ||
              dossie.processo.id,
          );
          const initRes = await fetch('/api/qualificacao-registral/dossie-fiorix', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              recepcaoProcessoId: dossie.processo.id,
              numeroProtocolo: proto,
              matriculas: dossie.matriculas.map((m) => m.numeroMatricula),
              naturezaTitulo: dossie.processo.naturezaDescricao ?? null,
              dataLimiteValidade: dossie.processo.dataLimiteValidade ?? null,
              minutaInicial: obterMinutaPrincipalTexto() || null,
            }),
          });
          if (!initRes.ok) {
            const initErr = await initRes.json().catch(() => null);
            showFiorixFeedback('err', initErr?.error || 'Inicie o dossiê antes de salvar.');
            return;
          }
        }

        const res = await fetch('/api/qualificacao-registral/dossie-fiorix', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            recepcaoProcessoId: dossie.processo.id,
            ...updates,
          }),
        });
        const body = await res.json();
        if (!res.ok || !body.ok) {
          showFiorixFeedback('err', body?.error || 'Falha ao salvar alterações no dossiê.');
          return;
        }
        syncFiorixState({
          dossie: body.dossie,
          anotacoes: body.anotacoes,
          exportacoes: body.exportacoes,
          avisoConcorrencia: body.avisoConcorrencia ?? null,
        });
        showFiorixFeedback('ok', successMsg);
      } catch {
        showFiorixFeedback('err', 'Erro de comunicação ao salvar dossiê.');
      } finally {
        setSavingFiorix(false);
      }
    },
    [dossie, dossieFiorix, obterMinutaPrincipalTexto, showFiorixFeedback, syncFiorixState],
  );

  const salvarChecklistSilencioso = useCallback(
    async (nextChecklist: ChecklistItemQualificacao[]) => {
      if (!dossie || !dossieFiorix) return;
      const targetProcessoId = dossie.processo.id;
      setAutoSaveChecklistState('saving');
      try {
        const res = await fetch('/api/qualificacao-registral/dossie-fiorix', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            recepcaoProcessoId: targetProcessoId,
            checklist: nextChecklist,
          }),
        });
        const body = await res.json().catch(() => null);
        if (activeProcessoIdRef.current !== targetProcessoId) return;
        if (!res.ok || !body?.ok) {
          setAutoSaveChecklistState('error');
          return;
        }
        syncFiorixState({
          dossie: body.dossie,
          anotacoes: body.anotacoes,
          exportacoes: body.exportacoes,
          avisoConcorrencia: body.avisoConcorrencia ?? null,
        });
        setAutoSaveChecklistState('saved');
      } catch {
        if (activeProcessoIdRef.current === targetProcessoId) {
          setAutoSaveChecklistState('error');
        }
      }
    },
    [dossie, dossieFiorix, syncFiorixState],
  );

  const salvarStatusSilencioso = useCallback(
    async (nextStatus: StatusCanonicoQualificacao) => {
      if (!dossie || !dossieFiorix) return;
      const targetProcessoId = dossie.processo.id;
      setAutoSaveStatusState('saving');
      try {
        const res = await fetch('/api/qualificacao-registral/dossie-fiorix', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            recepcaoProcessoId: targetProcessoId,
            statusCanonico: nextStatus,
          }),
        });
        const body = await res.json().catch(() => null);
        if (activeProcessoIdRef.current !== targetProcessoId) return;
        if (!res.ok || !body?.ok) {
          setAutoSaveStatusState('error');
          return;
        }
        syncFiorixState({
          dossie: body.dossie,
          anotacoes: body.anotacoes,
          exportacoes: body.exportacoes,
          avisoConcorrencia: body.avisoConcorrencia ?? null,
        });
        setAutoSaveStatusState('saved');
      } catch {
        if (activeProcessoIdRef.current === targetProcessoId) {
          setAutoSaveStatusState('error');
        }
      }
    },
    [dossie, dossieFiorix, syncFiorixState],
  );

  const enviarItemChecklistParaNota = useCallback(
    async (item: ChecklistItemQualificacao) => {
      const novaExigencia = converterChecklistImpeditivoEmExigencia(item);
      const { merged, adicionadas } = mesclarExigenciasSemDuplicar(
        exigenciasDraft,
        [novaExigencia],
      );
      if (adicionadas === 0) {
        showFiorixFeedback('ok', 'Esta exigência já está na Nota Devolutiva.');
        return;
      }
      setExigenciasDraft(merged);
      if (dossieFiorix) {
        await patchDossieFiorix(
          { exigencias: merged },
          'Exigência adicionada à Nota Devolutiva.',
        );
      } else {
        showFiorixFeedback(
          'ok',
          'Exigência preparada para a Nota Devolutiva. Inicie o dossiê para gravar.',
        );
      }
    },
    [dossieFiorix, exigenciasDraft, patchDossieFiorix, showFiorixFeedback],
  );

  const aplicarChecklistPreAnalise = useCallback(async () => {
    if (!dossie || !preAnalise || !preAnalise.checklistSugerido?.length) return;
    const { merged, atualizados, preservados, codigosSugeridosIa } =
      mesclarChecklistSugeridoSeguro(checklistDraft, preAnalise.checklistSugerido);
    setChecklistDraft(merged);
    if (codigosSugeridosIa.length > 0) {
      setCodigosChecklistIa((prev) => Array.from(new Set([...prev, ...codigosSugeridosIa])));
    }
    if (dossieFiorix) {
      await patchDossieFiorix(
        { checklist: merged },
        `Checklist preenchido pela pré-análise (${atualizados} atualizado(s), ${preservados} preservado(s)). Itens visuais permanecem pendentes.`,
      );
    } else {
      showFiorixFeedback(
        'ok',
        `Checklist pré-preenchido (${atualizados} item(ns), ${preservados} preservado(s)). Inicie o dossiê para gravar.`,
      );
    }
    setCopilotTab('dossie');
  }, [checklistDraft, dossie, dossieFiorix, patchDossieFiorix, preAnalise, showFiorixFeedback]);

  // Pré-preenchimento automático seguro para qualquer dossiê aberto (nunca sobrescreve marcações manuais)
  useEffect(() => {
    if (!dossie || !dossieFiorix || !preAnalise?.checklistSugerido?.length) return;
    if (
      dossieFiorix.statusCanonico === 'HOMOLOGADO_PARA_WEBRI' ||
      dossieFiorix.statusCanonico === 'CONCLUIDO_WEBRI' ||
      dossieFiorix.statusCanonico === 'DEVOLVIDO_NOTA'
    ) {
      return;
    }
    const prefillKey = `${dossie.processo.id}:${dossieFiorix.id}:${preAnalise.geradoEm || preAnalise.motorVersao || 'v'}`;
    if (autoPrefillKeyRef.current === prefillKey) return;
    autoPrefillKeyRef.current = prefillKey;
    const { merged, atualizados, codigosSugeridosIa } = mesclarChecklistSugeridoSeguro(
      checklistDraft,
      preAnalise.checklistSugerido,
    );
    if (atualizados > 0) {
      setChecklistDraft(merged);
      setCodigosChecklistIa(codigosSugeridosIa);
      void salvarChecklistSilencioso(merged);
    }
  }, [checklistDraft, dossie, dossieFiorix, preAnalise, salvarChecklistSilencioso]);

  const confirmarDesistenciaProtocolo = useCallback(async () => {
    if (!desistenciaAlvo || enviandoDesistencia) return;
    setEnviandoDesistencia(true);
    setFeedbackFiorix(null);
    try {
      const res = await fetch('/api/qualificacao-registral/dossie-fiorix', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          recepcaoProcessoId: desistenciaAlvo.recepcaoProcessoId,
          acao: 'DESISTIR_CONFERENCIA',
          motivoDesistencia: motivoDesistenciaDraft.trim() || undefined,
        }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok || !body?.ok || !body?.dossie) {
        showFiorixFeedback(
          'err',
          body?.error || 'Não foi possível devolver o protocolo para a fila.',
        );
        return;
      }

      const d: DossieFiorixCompletoDTO = body.dossie;
      setDossiesPorProcesso((prev) => ({
        ...prev,
        [d.recepcaoProcessoId]: {
          id: d.id,
          recepcaoProcessoId: d.recepcaoProcessoId,
          statusCanonico: d.statusCanonico,
          qualificadorAtualId: d.qualificadorAtualId,
          qualificadorAtualNome: d.qualificadorAtualNome,
          ultimaAtividadeEm: d.ultimaAtividadeEm,
          contraditorioAoVivoConfirmado: d.contraditorioAoVivoConfirmado,
          gateDecisao: d.gateDecisao,
          gateUsuarioId: d.gateUsuarioId ?? null,
          gateUsuarioNome: d.gateUsuarioNome ?? null,
          qtdExigencias: d.exigencias.length,
        },
      }));

      if (dossie && dossie.processo.id === desistenciaAlvo.recepcaoProcessoId) {
        syncFiorixState({
          dossie: d,
          anotacoes: body.anotacoes,
          exportacoes: body.exportacoes,
          avisoConcorrencia: null,
        });
      }

      const protoNum = desistenciaAlvo.numeroProtocolo;
      const veioDoEstudio = desistenciaAlvo.origem === 'estudio';
      setDesistenciaAlvo(null);
      setMotivoDesistenciaDraft('');
      if (veioDoEstudio) {
        setView('fila');
      }
      showFiorixFeedback(
        'ok',
        `Conferência do protocolo ${protoNum} devolvida para a fila.`,
      );
    } catch {
      showFiorixFeedback('err', 'Erro de rede ao devolver protocolo para a fila.');
    } finally {
      setEnviandoDesistencia(false);
    }
  }, [desistenciaAlvo, dossie, enviandoDesistencia, motivoDesistenciaDraft, showFiorixFeedback, syncFiorixState]);

  useEffect(() => {
    if (!desistenciaAlvo) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !enviandoDesistencia) {
        setDesistenciaAlvo(null);
        setMotivoDesistenciaDraft('');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [desistenciaAlvo, enviandoDesistencia]);

  const confirmarEstornoConferido = useCallback(async () => {
    if (!estornoAlvo || enviandoEstorno) return;
    setEnviandoEstorno(true);
    setFeedbackFiorix(null);
    const ehExigencias = estornoAlvo.tipo === 'EXIGENCIAS';
    try {
      const res = await fetch('/api/qualificacao-registral/dossie-fiorix', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          recepcaoProcessoId: estornoAlvo.recepcaoProcessoId,
          acao: ehExigencias ? 'ESTORNAR_EXIGENCIAS' : 'ESTORNAR_CONFERIDO',
          motivoEstorno: motivoEstornoDraft.trim() || undefined,
          destinoEstorno:
            estornoAlvo.origem === 'fila' ? 'AGUARDANDO_QUALIFICACAO' : 'EM_QUALIFICACAO',
        }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok || !body?.ok || !body?.dossie) {
        showFiorixFeedback(
          'err',
          body?.error ||
            (ehExigencias
              ? 'Não foi possível estornar as exigências.'
              : 'Não foi possível estornar o status Conferido.'),
        );
        return;
      }

      const d: DossieFiorixCompletoDTO = body.dossie;
      setDossiesPorProcesso((prev) => ({
        ...prev,
        [d.recepcaoProcessoId]: {
          id: d.id,
          recepcaoProcessoId: d.recepcaoProcessoId,
          statusCanonico: d.statusCanonico,
          qualificadorAtualId: d.qualificadorAtualId,
          qualificadorAtualNome: d.qualificadorAtualNome,
          ultimaAtividadeEm: d.ultimaAtividadeEm,
          contraditorioAoVivoConfirmado: d.contraditorioAoVivoConfirmado,
          gateDecisao: d.gateDecisao,
          gateUsuarioId: d.gateUsuarioId ?? null,
          gateUsuarioNome: d.gateUsuarioNome ?? null,
          qtdExigencias: d.exigencias.length,
        },
      }));

      if (dossie && dossie.processo.id === estornoAlvo.recepcaoProcessoId) {
        syncFiorixState({
          dossie: d,
          anotacoes: body.anotacoes,
          exportacoes: body.exportacoes,
          avisoConcorrencia: null,
        });
        setGateKenConfirmado(false);
        setGateJustificativa('');
      }

      const protoNum = estornoAlvo.numeroProtocolo;
      const veioDaFila = estornoAlvo.origem === 'fila';
      setEstornoAlvo(null);
      setMotivoEstornoDraft('');
      showFiorixFeedback(
        'ok',
        ehExigencias
          ? veioDaFila
            ? `Exigências do protocolo ${protoNum} estornadas. Ele voltou para a fila em aberto.`
            : `Exigências do protocolo ${protoNum} estornadas e protocolo reaberto para qualificação.`
          : veioDaFila
            ? `Status Conferido do protocolo ${protoNum} estornado. Ele voltou para a fila em aberto.`
            : `Status Conferido do protocolo ${protoNum} estornado e reaberto para qualificação.`,
      );
    } catch {
      showFiorixFeedback(
        'err',
        ehExigencias
          ? 'Erro de rede ao estornar exigências.'
          : 'Erro de rede ao estornar status Conferido.',
      );
    } finally {
      setEnviandoEstorno(false);
    }
  }, [dossie, enviandoEstorno, estornoAlvo, motivoEstornoDraft, showFiorixFeedback, syncFiorixState]);

  useEffect(() => {
    if (!estornoAlvo) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !enviandoEstorno) {
        setEstornoAlvo(null);
        setMotivoEstornoDraft('');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [enviandoEstorno, estornoAlvo]);

  const registrarAnotacao = useCallback(async () => {
    if (!dossie || !noteTextoDraft.trim() || savingFiorix) return;
    setSavingFiorix(true);
    setFeedbackFiorix(null);
    try {
      const res = await fetch('/api/qualificacao-registral/anotacoes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          recepcaoProcessoId: dossie.processo.id,
          tipoAnotacao: noteTipoDraft,
          texto: noteTextoDraft.trim(),
          etapaDocumento: noteEtapaDraft.trim() || undefined,
          referenciaPaginaOuAto: noteRefDraft.trim() || undefined,
          retificaAnotacaoId: noteRetificaId || undefined,
        }),
      });
      const body = await res.json();
      if (!res.ok || !body.ok || !body.anotacao) {
        showFiorixFeedback('err', body?.error || 'Falha ao gravar anotação.');
        return;
      }
      setAnotacoes((prev) => [...prev, body.anotacao as AnotacaoQualificacaoDTO]);
      setNoteTextoDraft('');
      setNoteEtapaDraft('');
      setNoteRefDraft('');
      setNoteRetificaId(null);
      showFiorixFeedback('ok', 'Anotação adicionada à trilha imutável (append-only).');
    } catch {
      showFiorixFeedback('err', 'Erro de comunicação ao registrar anotação.');
    } finally {
      setSavingFiorix(false);
    }
  }, [
    dossie,
    noteEtapaDraft,
    noteRefDraft,
    noteRetificaId,
    noteTextoDraft,
    noteTipoDraft,
    savingFiorix,
    showFiorixFeedback,
  ]);

  const decidirGateHumano = useCallback(
    async (decisao: 'HOMOLOGADO_PARA_WEBRI' | 'BLOQUEADO') => {
      if (!dossie || savingFiorix) return;
      setSavingFiorix(true);
      setFeedbackFiorix(null);
      try {
        const res = await fetch('/api/qualificacao-registral/gate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            recepcaoProcessoId: dossie.processo.id,
            decisao,
            minutaTexto: obterMinutaPrincipalTexto() || undefined,
            justificativa: gateJustificativa.trim() || undefined,
            conferenciaVisualKenConfirmada: gateKenConfirmado,
          }),
        });
        const body = await res.json();
        if (!res.ok || !body.ok) {
          showFiorixFeedback('err', body?.error || 'Decisão bloqueada pelas regras de aprovação.');
          return;
        }
        syncFiorixState({
          dossie: body.dossie,
          anotacoes: body.anotacoes,
          exportacoes: body.exportacoes,
        });
        setGateJustificativa('');
        showFiorixFeedback(
          'ok',
          decisao === 'HOMOLOGADO_PARA_WEBRI'
            ? 'Homologado para lavratura no WebRI (hash SHA-256 registrado).'
            : 'Dossiê bloqueado, aguardando aprovação do qualificador.',
        );
      } catch {
        showFiorixFeedback('err', 'Erro de comunicação ao registrar a aprovação.');
      } finally {
        setSavingFiorix(false);
      }
    },
    [
      dossie,
      gateJustificativa,
      gateKenConfirmado,
      obterMinutaPrincipalTexto,
      savingFiorix,
      showFiorixFeedback,
      syncFiorixState,
    ],
  );

  const resumoOutrosAtosEditor = useMemo(
    () => descreverOutrosAtosEditorWebri(contraditorioWebri?.outrosAtosEditorMatricula),
    [contraditorioWebri?.outrosAtosEditorMatricula],
  );

  const validacaoRapida = useMemo(
    () =>
      avaliarProntidaoValidacaoFinal({
        dossieIniciado: Boolean(
          dossieFiorix && dossieFiorix.statusCanonico !== 'AGUARDANDO_QUALIFICACAO',
        ),
        statusCanonico: dossieFiorix?.statusCanonico ?? null,
        canHomologar: canHomologarGate,
        contraditorioAoVivoConfirmado: contraditorioLiveOk,
        webriSemaforo: contraditorioWebri?.webriOk ? contraditorioWebri.semaforo : null,
        kenVisualConfirmado: gateKenConfirmado,
        checklist: checklistDraft,
        exigencias: exigenciasDraft,
        temMinutaPrincipal: Boolean(obterMinutaPrincipalTexto().trim()),
        atosPrevistosCount:
          preAnalise?.atosSugeridos.length || dossie?.atos.length || 0,
        preAnalise,
      }),
    [
      canHomologarGate,
      checklistDraft,
      contraditorioLiveOk,
      contraditorioWebri?.semaforo,
      contraditorioWebri?.webriOk,
      dossie?.atos.length,
      dossieFiorix,
      exigenciasDraft,
      gateKenConfirmado,
      obterMinutaPrincipalTexto,
      preAnalise,
    ],
  );

  const emitirNotaDevolutivaRapida = useCallback(async () => {
    if (!dossie || savingFiorix || exigenciasDraft.length === 0) return;
    const proto = String(
      dossie.processo.numeroProtocoloExterno ||
        dossie.processo.protocoloLocal ||
        dossie.processo.id,
    );
    const textoFinal =
      notaTextoDraft.trim() ||
      montarTextoNotaDevolutivaLimpa({
        numeroProtocolo: proto,
        matriculas: dossie.matriculas.map((m) => m.numeroMatricula),
        naturezaTitulo: dossie.processo.naturezaDescricao ?? null,
        dataLimiteValidade: dossie.processo.dataLimiteValidade ?? null,
        exigencias: exigenciasDraft,
      });
    setNotaTextoDraft(textoFinal);
    await patchDossieFiorix(
      {
        statusCanonico: 'DEVOLVIDO_NOTA',
        exigencias: exigenciasDraft,
        notaDevolutivaTexto: textoFinal,
      },
      'Nota Devolutiva registrada e protocolo devolvido com exigências.',
    );
  }, [dossie, exigenciasDraft, notaTextoDraft, patchDossieFiorix, savingFiorix]);

  const enviarParaAprovacaoEscrevente = useCallback(async () => {
    if (!dossie || savingFiorix) return;
    await patchDossieFiorix(
      {
        statusCanonico: 'BLOQUEADO_AGUARDANDO_QUALIFICADOR',
        checklist: checklistDraft,
      },
      'Protocolo enviado para a Fila de Aprovação do Oficial / Escrevente Autorizado.',
    );
  }, [checklistDraft, dossie, patchDossieFiorix, savingFiorix]);

  const exportarDocx = useCallback(
    async (params: {
      key: string;
      tipoDocumento: 'MINUTA_ATO' | 'NOTA_DEVOLUTIVA';
      codigoAto?: string;
      tipoAto?: string;
      textoOverride?: string;
      exigenciasOverride?: ExigenciaNotaDTO[];
      partesAto?: Array<{ nome: string; tipoParticipacao: string; documento?: string | null }>;
      atos?: MinutaAtoDocxItem[];
    }) => {
      if (!dossie || exportingDocxKey) return;

      if (params.tipoDocumento === 'NOTA_DEVOLUTIVA') {
        const temTexto = Boolean(
          params.textoOverride?.trim() || dossieFiorix?.notaDevolutivaTexto?.trim(),
        );
        const temExigencias = Boolean(
          (params.exigenciasOverride && params.exigenciasOverride.length > 0) ||
            (dossieFiorix?.exigencias && dossieFiorix.exigencias.length > 0),
        );
        if (!temTexto && !temExigencias) {
          showFiorixFeedback(
            'err',
            'Adicione ao menos uma exigência ou cole/redija o texto da Nota Devolutiva antes de exportar o .docx.',
          );
          if (params.key === 'validacao-nota') {
            setCopilotTab('nota');
          }
          return;
        }
      }

      setExportingDocxKey(params.key);
      setFeedbackFiorix(null);
      try {
        const proto = String(
          dossie.processo.numeroProtocoloExterno ||
            dossie.processo.protocoloLocal ||
            dossie.processo.id,
        );
        const res = await fetch('/api/qualificacao-registral/exportar-docx', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            recepcaoProcessoId: dossie.processo.id,
            tipoDocumento: params.tipoDocumento,
            numeroProtocolo: proto,
            matriculas: dossie.matriculas.map((m) => m.numeroMatricula),
            naturezaTitulo: dossie.processo.naturezaDescricao ?? null,
            dataLimiteValidade: dossie.processo.dataLimiteValidade ?? null,
            codigoAto: params.codigoAto,
            tipoAto: params.tipoAto,
            textoOverride: params.textoOverride,
            exigenciasOverride: params.exigenciasOverride,
            partesAto: params.partesAto,
            atos: params.atos,
          }),
        });
        if (!res.ok) {
          const errBody = await res.json().catch(() => null);
          showFiorixFeedback('err', errBody?.error || 'Falha ao gerar arquivo .docx.');
          return;
        }
        const blob = await res.blob();
        const sha = res.headers.get('X-Fiorix-Doc-Sha256') || '';
        const disp = res.headers.get('Content-Disposition') || '';
        const matchName = /filename="([^"]+)"/i.exec(disp);
        const fileName =
          matchName?.[1] ||
          (params.tipoDocumento === 'NOTA_DEVOLUTIVA'
            ? `NotaDevolutiva_${proto}.docx`
            : `Minuta_${proto}.docx`);
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = fileName;
        a.style.display = 'none';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(url), 15_000);
        showFiorixFeedback(
          'ok',
          `Arquivo ${fileName} gerado (sem notas internas${sha ? ` · SHA ${sha.slice(0, 10)}…` : ''}).`,
        );
        // Atualiza histórico de exportações se houver dossiê aberto
        if (dossieFiorix) {
          fetch(
            `/api/qualificacao-registral/dossie-fiorix?recepcaoProcessoId=${dossie.processo.id}`,
            { cache: 'no-store' },
          )
            .then((r) => r.json())
            .then((j) => {
              if (j?.ok) {
                if (Array.isArray(j.exportacoes)) setExportacoes(j.exportacoes);
                if (Array.isArray(j.anotacoes)) setAnotacoes(j.anotacoes);
              }
            })
            .catch(() => {});
        }
      } catch {
        showFiorixFeedback('err', 'Erro de comunicação ao exportar .docx.');
      } finally {
        setExportingDocxKey(null);
      }
    },
    [dossie, dossieFiorix, exportingDocxKey, showFiorixFeedback],
  );

  const redigirAtosComIa7Ri = useCallback(
    async (opts?: {
      atoIdsAlvo?: number[];
      apenasIncompletosOuNovos?: boolean;
      preferenciaModelo?: 'PRO' | 'RAPIDO';
      silencioso?: boolean;
    }): Promise<AtoGerado7RiDTO[] | null> => {
      if (!dossie || redigindoAtos) return null;
      const singleId = opts?.atoIdsAlvo?.length === 1 ? opts.atoIdsAlvo[0] : null;
      setRedigindoAtos(true);
      setRedigindoAtoId(singleId);
      if (!opts?.silencioso) setFeedbackFiorix(null);
      try {
        const res = await fetch('/api/qualificacao-registral/redigir-atos', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            recepcaoProcessoId: dossie.processo.id,
            atoIdsAlvo: opts?.atoIdsAlvo,
            apenasIncompletosOuNovos: Boolean(opts?.apenasIncompletosOuNovos),
            preferenciaModelo: opts?.preferenciaModelo ?? 'PRO',
            contraditorioWebri,
            dossieSnapshot: dossie,
          }),
        });
        const json = (await res.json().catch(() => null)) as
          | ({ ok: true } & ResultadoRedacaoMultiAto7RiDTO)
          | { ok?: false; error?: string }
          | null;
        if (!res.ok || !json || !json.ok) {
          if (!opts?.silencioso) {
            showFiorixFeedback(
              'err',
              (json && 'error' in json && json.error) ||
                'Falha ao redigir atos com IA 7º RI.',
            );
          }
          return null;
        }

        const novosPreWebri: AtoGerado7RiDTO[] = [];
        const overridesUpdate: Record<number, string> = {};
        const lintersUpdate: typeof linterPorAtoId = {};

        for (const ato of json.atosGerados) {
          if (ato.atoSiplaniaId !== null) {
            overridesUpdate[ato.atoSiplaniaId] = ato.textoMinuta;
            lintersUpdate[ato.atoSiplaniaId] = {
              score: ato.linter.score,
              valid: ato.linter.valid,
              errors: ato.linter.errors,
              warnings: ato.linter.warnings,
              promptSlug: ato.promptSlugUtilizado,
              codigoItn004: ato.codigoItn004,
              modeloLlm: ato.modeloLlm,
              pendencias: ato.pendenciasMarcadas,
              naoInformados: ato.naoInformadosMarcados,
            };
          } else {
            novosPreWebri.push(ato);
          }
        }

        if (Object.keys(overridesUpdate).length > 0) {
          setAtoTextoEditado((prev) => ({ ...prev, ...overridesUpdate }));
        }
        if (Object.keys(lintersUpdate).length > 0) {
          setLinterPorAtoId((prev) => ({ ...prev, ...lintersUpdate }));
        }
        if (novosPreWebri.length > 0) {
          setAtosGeradosFiorix((prev) => {
            const byKey = new Map(prev.map((x) => [x.chaveLocal, x]));
            for (const n of novosPreWebri) byKey.set(n.chaveLocal, n);
            return Array.from(byKey.values()).sort((a, b) => a.ordem - b.ordem);
          });
        }
        setResumoRedacaoIa({
          modeloPrincipal: json.modeloPrincipal,
          scoreMedioLinter: json.scoreMedioLinter,
          promptsUtilizados: json.promptsUtilizados,
          duracaoMs: json.duracaoMs,
        });
        if (!opts?.silencioso) {
          showFiorixFeedback(
            'ok',
            `${json.atosGerados.length} ato(s) redigido(s) com IA 7º RI · Score Linter médio: ${json.scoreMedioLinter}/100 (${(json.duracaoMs / 1000).toFixed(1)}s). Revise antes de copiar ao Editor WebRI.`,
          );
        }
        return json.atosGerados;
      } catch {
        if (!opts?.silencioso) {
          showFiorixFeedback('err', 'Erro de comunicação ao redigir atos com IA 7º RI.');
        }
        return null;
      } finally {
        setRedigindoAtos(false);
        setRedigindoAtoId(null);
      }
    },
    [contraditorioWebri, dossie, redigindoAtos, showFiorixFeedback],
  );

  const buscarAcervoDevolucao7Ri = useCallback(
    async (termoOverride?: string) => {
      const q = (termoOverride ?? acervoNotaBusca).trim();
      if (q.length < 2) {
        showFiorixFeedback('err', 'Digite ao menos 2 caracteres para buscar no acervo do 7º RI.');
        return;
      }
      setLoadingAcervoNota(true);
      setAcervoNotaBuscado(true);
      try {
        const params = new URLSearchParams({
          q,
          apenasAtuais: acervoNotaApenasAtuais ? 'true' : 'false',
          limite: '8',
        });
        if (acervoNotaFator !== 'TODOS') {
          params.set('fator', acervoNotaFator);
        }
        const res = await fetch(
          `/api/qualificacao-registral/redigir-nota-devolutiva?${params.toString()}`,
          { cache: 'no-store' },
        );
        const json = (await res.json().catch(() => null)) as
          | { ok: true; hits: PrecedenteAcervoNota7RiDTO[] }
          | { ok?: false; error?: string }
          | null;
        if (!res.ok || !json || !json.ok) {
          showFiorixFeedback(
            'err',
            (json && 'error' in json && json.error) ||
              'Falha ao consultar o acervo de Notas Devolutivas.',
          );
          setAcervoNotaHits([]);
          return;
        }
        setAcervoNotaHits(json.hits);
      } catch {
        showFiorixFeedback('err', 'Erro de comunicação ao consultar o acervo do 7º RI.');
        setAcervoNotaHits([]);
      } finally {
        setLoadingAcervoNota(false);
      }
    },
    [acervoNotaApenasAtuais, acervoNotaBusca, acervoNotaFator, showFiorixFeedback],
  );

  const redigirNotaDevolutivaComIa = useCallback(
    async (opts?: {
      modoReexame?: boolean;
      preferenciaModelo?: 'PRO' | 'RAPIDO';
      exigenciasOverride?: ExigenciaNotaDTO[];
    }) => {
      if (!dossie || redigindoNotaIa) return;
      setRedigindoNotaIa(true);
      setErroNotaIa(null);
      try {
        const exigenciasPayload = opts?.exigenciasOverride ?? exigenciasDraft;
        const res = await fetch('/api/qualificacao-registral/redigir-nota-devolutiva', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            recepcaoProcessoId: dossie.processo.id,
            exigencias: exigenciasPayload,
            modoReexame: Boolean(opts?.modoReexame),
            preferenciaModelo: opts?.preferenciaModelo ?? 'PRO',
            contraditorioWebri,
            dossieSnapshot: dossie,
          }),
        });
        const json = (await res.json().catch(() => null)) as
          | ({ ok: true } & ResultadoRedacaoNota7RiDTO)
          | { ok?: false; error?: string }
          | null;
        if (!res.ok || !json || !json.ok) {
          const msg =
            (json && 'error' in json && json.error) ||
            'Falha ao redigir Nota Devolutiva com IA 7º RI.';
          setErroNotaIa(msg);
          showFiorixFeedback('err', msg);
          return;
        }
        setNotaIaResultado(json);
        setNotaTextoDraft(json.textoNotaDevolutiva);
        if (exigenciasPayload.length === 0 && json.exigenciasEstruturadas.length > 0) {
          setExigenciasDraft(json.exigenciasEstruturadas);
        }
        showFiorixFeedback(
          'ok',
          `Nota Devolutiva redigida (${json.modoGeracao === 'IA_ACERVO_7RI' ? 'IA + Acervo 7º RI' : 'Determinístico + Acervo 7º RI'}) com ${json.precedentesUtilizados.length} precedente(s) real(is). Revise antes de salvar/exportar.`,
        );
      } catch {
        const msg = 'Erro de comunicação ao redigir Nota Devolutiva com IA 7º RI.';
        setErroNotaIa(msg);
        showFiorixFeedback('err', msg);
      } finally {
        setRedigindoNotaIa(false);
      }
    },
    [contraditorioWebri, dossie, exigenciasDraft, redigindoNotaIa, showFiorixFeedback],
  );

  const aplicarTextoNotaWebriNoRascunho = useCallback(
    (textoBruto: string, versao?: number | null) => {
      const limpo = limparTextoNotaDevolutivaWebriParaRascunho(textoBruto);
      if (!limpo) {
        showFiorixFeedback('err', 'O texto da Nota Devolutiva do WebRI está vazio.');
        return;
      }
      setNotaTextoDraft(limpo);
      const extraidas = extrairExigenciasEstruturadasDeTextoWebri(limpo, {
        versao: versao ?? null,
      });
      if (extraidas.length > 0) {
        setExigenciasDraft(extraidas);
      }
      setCopilotTab('nota');
      showFiorixFeedback(
        'ok',
        `Nota Devolutiva do WebRI aplicada${extraidas.length > 0 ? ` (${extraidas.length} exigência(s) estruturada(s))` : ''} — pronta para revisar ou exportar (.docx).`,
      );
    },
    [showFiorixFeedback],
  );

  const handleAprenderComNotaWebri = useCallback(
    async (opts: {
      textoWebri: string;
      origem: OrigemAprendizadoNotaWebri;
      webriVersaoId?: number | null;
      webriVersao?: number | null;
      aplicarNoRascunho?: boolean;
    }) => {
      if (!dossie || aprendendoNotaWebri) return;
      const textoClean = opts.textoWebri.trim();
      if (textoClean.length < 30) {
        showFiorixFeedback(
          'err',
          'Cole ou selecione uma Nota Devolutiva do WebRI com pelo menos 30 caracteres.',
        );
        return;
      }
      setAprendendoNotaWebri(true);
      try {
        const proto = String(
          dossie.processo.numeroProtocoloExterno ||
            dossie.processo.protocoloLocal ||
            dossie.processo.id,
        );
        const exigenciasBase =
          exigenciasDraft.length > 0
            ? exigenciasDraft
            : (preAnalise?.exigenciasSugeridas ?? []);

        const res = await fetch('/api/qualificacao-registral/aprender-nota-webri', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            recepcaoProcessoId: dossie.processo.id,
            numeroProtocolo: proto,
            naturezaTitulo: dossie.processo.naturezaDescricao ?? null,
            origem: opts.origem,
            webriVersaoId: opts.webriVersaoId ?? null,
            webriVersao: opts.webriVersao ?? null,
            textoWebri: textoClean,
            textoFiorix: notaTextoDraft.trim() || null,
            exigenciasFiorix: exigenciasBase.length > 0 ? exigenciasBase : undefined,
          }),
        });
        const body = (await res.json().catch(() => null)) as
          | { ok: true; aprendizado: AprendizadoNotaWebriDTO }
          | { ok?: false; error?: string }
          | null;

        if (!res.ok || !body || !body.ok) {
          const msg =
            (body && 'error' in body && body.error) ||
            'Não foi possível registrar o aprendizado com a Nota Devolutiva do WebRI.';
          showFiorixFeedback('err', msg);
          return;
        }

        const apr = body.aprendizado;
        setUltimoAprendizadoNotaWebri(apr);
        setAprendizadosNotaWebri((prev) => [apr, ...prev].slice(0, 5));

        if (opts.aplicarNoRascunho) {
          aplicarTextoNotaWebriNoRascunho(textoClean, opts.webriVersao ?? null);
        }

        const resumoCmp = apr.comparacao
          ? ` · Aderência FIORIX × WebRI: ${apr.comparacao.similaridadeGeralPct}%`
          : '';
        showFiorixFeedback(
          'ok',
          `Aprendizado concluído (LGPD anonimizado): ${apr.totalInseridas} nova(s) tese(s) e ${apr.totalReforcadas} reforçada(s) no Acervo 7º RI${resumoCmp}.`,
        );
      } catch {
        showFiorixFeedback(
          'err',
          'Erro de comunicação ao aprender com a Nota Devolutiva do WebRI.',
        );
      } finally {
        setAprendendoNotaWebri(false);
      }
    },
    [
      aplicarTextoNotaWebriNoRascunho,
      aprendendoNotaWebri,
      dossie,
      exigenciasDraft,
      notaTextoDraft,
      preAnalise,
      showFiorixFeedback,
    ],
  );

  const exportarRtfWebri = useCallback(
    async (params: {
      key: string;
      atos: Array<{
        codigoAto?: string | null;
        tipoAto?: string | null;
        nomeNegocio?: string | null;
        textoMinuta: string;
      }>;
    }) => {
      if (!dossie || exportingRtfKey || params.atos.length === 0) return;
      setExportingRtfKey(params.key);
      try {
        const res = await fetch('/api/qualificacao-registral/exportar-rtf', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            recepcaoProcessoId: dossie.processo.id,
            numeroProtocolo:
              dossie.processo.numeroProtocoloExterno ||
              (dossie.processo.protocoloLocal
                ? String(dossie.processo.protocoloLocal)
                : String(dossie.processo.id)),
            dataProtocolo: dossie.processo.dataBaseProtocolo
              ? formatDateBr(dossie.processo.dataBaseProtocolo)
              : null,
            atos: params.atos,
          }),
        });
        if (!res.ok) {
          const errBody = (await res.json().catch(() => null)) as { error?: string } | null;
          showFiorixFeedback('err', errBody?.error || 'Falha ao gerar arquivo .rtf.');
          return;
        }
        const blob = await res.blob();
        const cd = res.headers.get('content-disposition') || '';
        const fnMatch = cd.match(/filename="([^"]+)"/i);
        const proto =
          dossie.processo.numeroProtocoloExterno || String(dossie.processo.id);
        const fileName = fnMatch?.[1] || `Minuta_${proto}_WebRI.rtf`;
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement('a');
        anchor.href = url;
        anchor.download = fileName;
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
        setTimeout(() => URL.revokeObjectURL(url), 4000);
        showFiorixFeedback('ok', `Arquivo ${fileName} exportado no padrão Editor WebRI.`);
      } catch {
        showFiorixFeedback('err', 'Erro de comunicação ao exportar arquivo .rtf.');
      } finally {
        setExportingRtfKey(null);
      }
    },
    [dossie, exportingRtfKey, showFiorixFeedback],
  );

  const exportarTodosAtosDocx = useCallback(
    async (key: string) => {
      if (!dossie) return;
      const novosPreWebriDocx: MinutaAtoDocxItem[] = atosGeradosFiorix
        .filter((a) => a.atoSiplaniaId === null && a.textoMinuta.trim())
        .map((a) => ({
          codigoAto: a.codigoPrevisto,
          tipoAto: a.tipoAto === 'AVERBACAO' ? 'Averbação' : 'Registro',
          nomeNegocio: a.nomeNegocio,
          matricula: a.matricula,
          textoOuRtf: a.textoMinuta,
          templateIncompleto: false,
        }));
      if (minutaConsolidada.itens.length === 0 && novosPreWebriDocx.length === 0) {
        await exportarDocx({
          key,
          tipoDocumento: 'MINUTA_ATO',
          textoOverride: dossieFiorix?.minutaTexto || undefined,
        });
        return;
      }
      const atosDocx: MinutaAtoDocxItem[] = [
        ...novosPreWebriDocx.filter((a) => a.tipoAto === 'Averbação'),
        ...minutaConsolidada.itens.map((item) => {
          const rawAto = dossie.atos.find((a) => a.id === item.id);
          const partes = rawAto
            ? parseParticipantesAto(rawAto.participantes, item.codigoAto).map((ap) => ({
                nome: ap.nome,
                tipoParticipacao: ap.tipoParticipacao,
                documento: formatarDocumentoPessoa(ap.documentoTipo, ap.documentoNumero),
              }))
            : [];
          return {
            codigoAto: item.codigoAto,
            tipoAto: item.tipoAto,
            nomeNegocio: item.nomeNegocio,
            matricula: item.matricula,
            textoOuRtf: item.textoOuRtf,
            templateIncompleto: item.templateIncompleto,
            partesAto: partes,
          };
        }),
        ...novosPreWebriDocx.filter((a) => a.tipoAto !== 'Averbação'),
      ];
      await exportarDocx({
        key,
        tipoDocumento: 'MINUTA_ATO',
        atos: atosDocx,
      });
    },
    [atosGeradosFiorix, dossie, dossieFiorix?.minutaTexto, exportarDocx, minutaConsolidada.itens],
  );

  const filaStats = useMemo(() => {
    let certidoes = 0;
    for (const item of fila) {
      if (isCertidaoItem(item)) certidoes += 1;
    }
    return { certidoes };
  }, [fila]);

  const checklistImpeditivos = useMemo(
    () => checklistDraft.filter((i) => i.status === 'IMPEDITIVO').length,
    [checklistDraft],
  );

  const notaDevDesabilitada = useMemo(() => {
    if (!dossie) return false;
    if (dossieFiorix?.statusCanonico === 'DEVOLVIDO_NOTA') return false;
    if (exigenciasDraft.length > 0 || checklistImpeditivos > 0) return false;
    if (
      dossieFiorix?.statusCanonico === 'HOMOLOGADO_PARA_WEBRI' ||
      dossieFiorix?.statusCanonico === 'CONCLUIDO_WEBRI'
    ) {
      return true;
    }
    const pq = preQualPorProcesso[dossie.processo.id] ?? null;
    const vereditoEfetivo =
      preAnalise?.veredito ?? resolverVereditoEfetivoFila(pq, dossie.processo);
    if (vereditoEfetivo === 'APTO_PARA_REVISAO') return true;
    if (validacaoRapida.recomendacao === 'APROVAR_WEBRI') return true;
    const protoKey = String(
      dossie.processo.numeroProtocoloExterno || dossie.processo.protocoloLocal || '',
    ).replace(/\D+/g, '');
    const wf = protoKey ? webriWorkflowPorProtocolo[protoKey] : undefined;
    if (wf?.faseCodigo === 'REGISTRADO') return true;
    return false;
  }, [
    checklistImpeditivos,
    dossie,
    dossieFiorix?.statusCanonico,
    exigenciasDraft.length,
    preAnalise?.veredito,
    preQualPorProcesso,
    validacaoRapida.recomendacao,
    webriWorkflowPorProtocolo,
  ]);

  useEffect(() => {
    if (notaDevDesabilitada && copilotTab === 'nota') {
      setCopilotTab('validacao');
    }
  }, [copilotTab, notaDevDesabilitada]);

  const candidatosAutoPreQual = useMemo(() => {
    const lidos = selecionarCandidatosTriagemLote({
      fila,
      dossiesPorProcesso,
      preQualPorProcesso,
      webriWorkflowPorProtocolo,
      ocultarCertidoes,
      reprocessarTodos: false,
      incluirPreRoboAguardando: false,
      maxItens: 40,
    });
    const comPreRobo = selecionarCandidatosTriagemLote({
      fila,
      dossiesPorProcesso,
      preQualPorProcesso,
      webriWorkflowPorProtocolo,
      ocultarCertidoes,
      reprocessarTodos: false,
      incluirPreRoboAguardando: true,
      maxItens: 40,
    });
    const seen = new Set<number>();
    const out: QualificacaoProcessoFilaDTO[] = [];
    for (const item of [...lidos, ...comPreRobo]) {
      if (seen.has(item.id)) continue;
      seen.add(item.id);
      out.push(item);
    }
    return out;
  }, [dossiesPorProcesso, fila, ocultarCertidoes, preQualPorProcesso, webriWorkflowPorProtocolo]);

  const executarAutoPreQualificacao = useCallback(
    async (lista: QualificacaoProcessoFilaDTO[]) => {
      if (triagemLoteAtiva || lista.length === 0) return;

      triagemAbortRef.current = false;
      setTriagemLoteAtiva(true);

      try {
        for (let i = 0; i < lista.length; i += 1) {
          if (
            triagemAbortRef.current ||
            (typeof document !== 'undefined' && document.hidden)
          ) {
            for (let j = i; j < lista.length; j += 1) {
              autoPreQualTentadosRef.current.delete(lista[j].id);
            }
            break;
          }
          const item = lista[i];

          try {
            const res = await fetch('/api/qualificacao-registral/pre-analise', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                mode: 'por_protocolo',
                recepcaoProcessoId: item.id,
                incluirWebri: true,
                usarLlm: false,
                permitirPreRobo: true,
              }),
            });
            const body = await res.json().catch(() => null);
            if (res.ok && body?.ok && body?.resumo) {
              const resumo = body.resumo as PreQualificacaoFilaResumoDTO;
              setPreQualPorProcesso((prev) => ({
                ...prev,
                [resumo.recepcaoProcessoId]: resumo,
              }));
            }
          } catch {
            // Silencioso: processamento em segundo plano sem poluir a Fila
          }

          if (i < lista.length - 1 && !triagemAbortRef.current) {
            await new Promise((resolve) => setTimeout(resolve, 150));
          }
        }
      } finally {
        setTriagemLoteAtiva(false);
      }
    },
    [triagemLoteAtiva],
  );

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const handleVisibility = () => {
      if (!document.hidden) {
        setTabVisibleTick((tick) => tick + 1);
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, []);

  useEffect(() => {
    if (
      loadingFila ||
      connectorOnline === false ||
      triagemLoteAtiva ||
      view !== 'fila' ||
      (typeof document !== 'undefined' && document.hidden)
    ) {
      return;
    }
    const pendentes = candidatosAutoPreQual.filter(
      (item) => !autoPreQualTentadosRef.current.has(item.id),
    );
    if (pendentes.length === 0) return;

    for (const item of pendentes) {
      autoPreQualTentadosRef.current.add(item.id);
    }
    void executarAutoPreQualificacao(pendentes);
  }, [
    candidatosAutoPreQual,
    connectorOnline,
    executarAutoPreQualificacao,
    loadingFila,
    tabVisibleTick,
    triagemLoteAtiva,
    view,
  ]);

  const executarReexameAssistido = useCallback(async () => {
    if (!dossie || exigenciasDraft.length === 0 || analisandoReexame) return;
    setAnalisandoReexame(true);
    setErroReexameAssistido(null);
    try {
      const proto = String(
        dossie.processo.numeroProtocoloExterno ||
          dossie.processo.protocoloLocal ||
          dossie.processo.id,
      );
      const res = await fetch('/api/qualificacao-registral/reexame-assistido', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          recepcaoProcessoId: dossie.processo.id,
          numeroProtocolo: proto,
          exigencias: exigenciasDraft,
          documentos: dossie.documentos.map((d) => ({
            nomeArquivo: d.nomeArquivo,
            caminhoArquivo: d.caminhoArquivo,
            isTitulo: d.isTitulo,
            entrada: d.entrada,
          })),
        }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok || !body?.ok || !body?.resultado) {
        setErroReexameAssistido(
          body?.error || 'Não foi possível analisar os documentos de reentrada no SRVFILES.',
        );
        return;
      }
      setResultadoReexameAssistido(body.resultado as ResultadoReexameAssistidoDTO);
    } catch {
      setErroReexameAssistido('Erro de comunicação ao executar Reexame Assistido.');
    } finally {
      setAnalisandoReexame(false);
    }
  }, [analisandoReexame, dossie, exigenciasDraft]);

  const aplicarSugestaoReexameItem = useCallback((sug: SugestaoReexameItemDTO) => {
    setExigenciasDraft((prev) =>
      atualizarStatusReexameItem(prev, sug.exigenciaId, 'ATENDIDA', sug.justificativaInterna),
    );
  }, []);

  const aplicarTodasSugestoesProvaveis = useCallback(() => {
    if (!resultadoReexameAssistido) return;
    const provaveis = resultadoReexameAssistido.sugestoes.filter(
      (s) => s.statusSugerido === 'CUMPRIDA_PROVAVEL',
    );
    if (provaveis.length === 0) return;
    setExigenciasDraft((prev) => {
      let next = prev;
      for (const s of provaveis) {
        next = atualizarStatusReexameItem(next, s.exigenciaId, 'ATENDIDA', s.justificativaInterna);
      }
      return next;
    });
    showFiorixFeedback(
      'ok',
      `${provaveis.length} exigência(s) marcada(s) como Atendida (observação restrita ao Bloco Interno).`,
    );
  }, [resultadoReexameAssistido, showFiorixFeedback]);

  useEffect(() => {
    return () => {
      triagemAbortRef.current = true;
    };
  }, []);

  const filteredFila = useMemo(() => {
    const q = searchProtocolo.trim().toLowerCase();
    const applyLocalText = Boolean(q && q !== remoteSearchTerm.trim().toLowerCase());

    const list = fila.filter((item) => {
      if (apenasAbertos && !remoteSearchTerm.trim()) {
        const protoKey = String(
          item.numeroProtocoloExterno || item.protocoloLocal || '',
        ).replace(/\D+/g, '');
        const wf = protoKey ? webriWorkflowPorProtocolo[protoKey] : undefined;
        if (
          deveOcultarNaFilaPadraoAberta({
            statusCanonico: dossiesPorProcesso[item.id]?.statusCanonico,
            webriFaseCodigo: wf?.faseCodigo,
            webriSituacao: item.webriResumo?.situacao,
            webriDataUltimaReentrada: item.webriResumo?.dataUltimaReentrada ?? null,
            dossieUltimaAtividadeEm: dossiesPorProcesso[item.id]?.ultimaAtividadeEm ?? null,
          })
        ) {
          return false;
        }
      }
      if (ocultarCertidoes && isCertidaoItem(item)) {
        return false;
      }
      if (applyLocalText) {
        const haystack = [
          item.numeroProtocoloExterno || '',
          item.protocoloLocal !== null ? String(item.protocoloLocal) : '',
          String(item.id),
          item.naturezaDescricao || '',
          item.matriculas.join(' '),
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });

    return sortFilaQualificacao(list, sortState);
  }, [
    apenasAbertos,
    dossiesPorProcesso,
    fila,
    ocultarCertidoes,
    remoteSearchTerm,
    searchProtocolo,
    sortState,
    webriWorkflowPorProtocolo,
  ]);

  const handleSortColumn = useCallback((key: FilaSortKey) => {
    setSortState((prev) =>
      prev.key === key
        ? { key, dir: prev.dir === 'asc' ? 'desc' : 'asc' }
        : { key, dir: getDefaultSortDirection(key) },
    );
    setCurrentPage(1);
  }, []);

  const totalPages = Math.max(1, Math.ceil(filteredFila.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const pageStartIdx = (safePage - 1) * pageSize;
  const paginatedFila = useMemo(
    () => filteredFila.slice(pageStartIdx, pageStartIdx + pageSize),
    [filteredFila, pageSize, pageStartIdx],
  );
  const showStart = filteredFila.length === 0 ? 0 : pageStartIdx + 1;
  const showEnd = Math.min(filteredFila.length, pageStartIdx + pageSize);
  const hasActiveFilters =
    ocultarCertidoes ||
    !apenasAbertos ||
    Boolean(searchProtocolo.trim()) ||
    Boolean(remoteSearchTerm.trim());

  const limparFiltrosLocaisFila = useCallback(() => {
    setOcultarCertidoes(false);
    setCurrentPage(1);
  }, []);

  const limparFiltrosFila = useCallback(() => {
    setOcultarCertidoes(false);
    setApenasAbertos(true);
    setSearchProtocolo('');
    setCurrentPage(1);
    if (remoteSearchTerm) {
      void carregarFila('');
    }
  }, [carregarFila, remoteSearchTerm]);

  const activePage = ocrPages[pdfPageIdx] ?? null;

  const selectedDoc = useMemo(
    () => dossie?.documentos.find((d) => d.id === selectedDocId) ?? null,
    [dossie, selectedDocId],
  );

  const contextoAnotacao = useMemo(
    () =>
      montarContextoAnotacaoAutomatico({
        docNome: selectedDoc?.nomeArquivo ?? null,
        matriculaNum: selectedMatriculaNum || null,
        kenPagina: kenPageIdx,
      }),
    [kenPageIdx, selectedDoc?.nomeArquivo, selectedMatriculaNum],
  );

  const prontidaoChecklistDossie = useMemo(
    () =>
      avaliarProntidaoChecklistDossie({
        statusAtual: statusDraft,
        checklist: checklistDraft,
        contraditorioConfirmado: Boolean(
          contraditorioLiveOk || dossieFiorix?.contraditorioAoVivoConfirmado,
        ),
      }),
    [checklistDraft, contraditorioLiveOk, dossieFiorix?.contraditorioAoVivoConfirmado, statusDraft],
  );

  const baixarDocOriginalAtual = useCallback(async () => {
    if (!selectedDoc || downloadingDoc) return;
    const alvo = mapearCaminhoSiplanParaConnector(
      selectedDoc.caminhoArquivo,
      selectedDoc.nomeArquivo,
    );
    if (!alvo) return;
    setDownloadingDoc(true);
    try {
      await baixarArquivoOriginalViaHttps({
        rootId: alvo.rootId,
        relativePath: alvo.relativePath,
        fileName: alvo.fileName,
        tamanhoEsperado: docOriginal?.size,
      });
    } catch (err) {
      setErroDocOriginal(
        err instanceof Error ? err.message : 'Falha ao baixar o arquivo original.',
      );
    } finally {
      setDownloadingDoc(false);
    }
  }, [docOriginal?.size, downloadingDoc, selectedDoc]);

  const baixarKenAtual = useCallback(async () => {
    if (!selectedMatriculaNum || downloadingKen) return;
    const alvo = mapearMatriculaLv2ParaConnector(selectedMatriculaNum);
    if (!alvo) return;
    setDownloadingKen(true);
    try {
      await baixarArquivoOriginalViaHttps({
        rootId: alvo.rootId,
        relativePath: alvo.relativePath,
        fileName: alvo.fileName,
        tamanhoEsperado: kenOriginal?.size,
      });
    } catch (err) {
      setErroKen(
        err instanceof Error ? err.message : 'Falha ao baixar o arquivo .KEN.',
      );
    } finally {
      setDownloadingKen(false);
    }
  }, [downloadingKen, kenOriginal?.size, selectedMatriculaNum]);

  const docOriginalSafeHtml = useMemo(() => {
    if (docOriginal?.kind !== 'doc') return '';
    return sanitizeDocumentHtml(docOriginal.html, docOriginal.text);
  }, [docOriginal]);

  const painel1ColSpan =
    studioFocus === 'painel1'
      ? 'lg:col-span-12'
      : studioFocus === 'split2'
        ? 'lg:col-span-6'
        : 'lg:col-span-5';
  const painel2ColSpan =
    studioFocus === 'painel2'
      ? 'lg:col-span-12'
      : studioFocus === 'split2'
        ? 'lg:col-span-6'
        : 'lg:col-span-4';
  const painel3ColSpan = studioFocus === 'painel3' ? 'lg:col-span-12' : 'lg:col-span-3';
  const showCopilot = studioFocus === 'split3' || studioFocus === 'painel3';

  const extratoContraditorio = useMemo(
    () =>
      dossie
        ? extrairExtratoContraditorio(dossie.processo.resumoEscrituraJson, dossie.atos)
        : null,
    [dossie],
  );

  const metadadosPreRoboAtivo = useMemo(
    () =>
      resumoPreRoboAtual ??
      extrairMetadadosPreRoboDoResumo(dossie?.processo.resumoEscrituraJson),
    [resumoPreRoboAtual, dossie?.processo.resumoEscrituraJson],
  );

  const mostrarBannerPreRobo = useMemo(
    () => Boolean(dossie && precisaExtracaoPreRobo(dossie)),
    [dossie],
  );

  const diagnosticoVvr = useMemo(
    () =>
      dossie
        ? diagnosticarVvrDoProtocolo(dossie, extratoContraditorio, {
            statusCanonico: dossieFiorix?.statusCanonico ?? null,
            fiscalChecklistStatus:
              checklistDraft.find((c) => c.codigo === 'fiscal_emolumentos')?.status ?? null,
            webriSituacao:
              contraditorioWebri?.protocoloAtual?.situacao ??
              dossie.processo.webriResumo?.situacao ??
              null,
          })
        : null,
    [checklistDraft, contraditorioWebri, dossie, dossieFiorix?.statusCanonico, extratoContraditorio],
  );

  const diagnosticoAtosRobo = useMemo(
    () =>
      dossie
        ? diagnosticarPendenciasAtosRobo({
            dossie,
            contraditorioWebri,
            temMinutaFiorix: Boolean(dossieFiorix?.minutaTexto?.trim()),
          })
        : null,
    [dossie, contraditorioWebri, dossieFiorix?.minutaTexto],
  );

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
      {/* Cabeçalho — usa role="banner" em vez da tag header nativa para evitar colisão com globals.css (height: 60px) */}
      <div
        role="banner"
        className="rounded-2xl border border-slate-200 bg-white px-4 py-3.5 shadow-sm sm:px-5 dark:border-white/10 dark:bg-[#0B1020]"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 space-y-0.5">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
              Qualificação Registral · Apoio ao Escrevente
            </div>
            <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
              Assistente Registral
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Seu apoio na conferência de títulos
            </p>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-3 text-xs">
            <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
              <span
                className={`h-2 w-2 rounded-full ${
                  connectorOnline === true
                    ? 'bg-emerald-500'
                    : connectorOnline === false
                      ? 'bg-rose-500'
                      : 'bg-slate-400'
                }`}
              />
              <span>
                SiplanIA:{' '}
                <strong className="font-mono text-slate-700 dark:text-slate-300">
                  {formatDateTimeCompactBr(coletadoEm)}
                </strong>
              </span>
            </div>
            {podeGerenciarAgenteNoturno && (
              <button
                type="button"
                onClick={() => {
                  const proximo = !agenteNoturnoAberto;
                  setAgenteNoturnoAberto(proximo);
                  if (proximo) void carregarStatusAgenteNoturno();
                }}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-1.5 font-semibold transition ${
                  agenteNoturnoAberto
                    ? 'border-indigo-300 bg-indigo-50 text-indigo-800 dark:border-indigo-500/40 dark:bg-indigo-500/15 dark:text-indigo-200'
                    : 'border-slate-200 bg-slate-50 text-slate-800 hover:bg-slate-100 dark:border-white/10 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10'
                }`}
              >
                <Moon className="h-3.5 w-3.5" />
                <span>Agente Noturno</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setProdutividadeAberta(true)}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50/80 px-3 py-1.5 font-semibold text-indigo-800 transition hover:border-indigo-600 hover:bg-indigo-600 hover:text-white dark:border-indigo-500/35 dark:bg-indigo-500/15 dark:text-indigo-200 dark:hover:border-indigo-500 dark:hover:bg-indigo-500 dark:hover:text-white"
            >
              <BarChart3 className="h-3.5 w-3.5" />
              <span>Minha Produtividade</span>
            </button>
            <button
              type="button"
              onClick={() => void carregarFila()}
              disabled={loadingFila}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 font-semibold text-slate-800 transition hover:bg-slate-100 disabled:opacity-60 dark:border-white/10 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loadingFila ? 'animate-spin' : ''}`} />
              <span>Atualizar</span>
            </button>
          </div>
        </div>
      </div>

      {/* Honest status banner */}
      {modoContingencia && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
            <span>
              <strong>Modo Contingência ativo (WebRI + SRVFILES + Backup OCR):</strong>{' '}
              {motivoContingencia || 'SRVSIPLANIA temporariamente indisponível.'} Fila, PDFs originais, imagens .KEN, contraditório ao vivo, redação IA e homologação continuam 100% operacionais.
            </span>
          </div>
        </div>
      )}

      {avisoFila && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <strong>Aviso operacional (sem dados simulados):</strong> {avisoFila}
          </div>
        </div>
      )}

      {view === 'fila' && feedbackFiorix && (
        <div
          className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs ${
            feedbackFiorix.kind === 'ok'
              ? 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200'
              : 'border-rose-300 bg-rose-50 text-rose-900 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200'
          }`}
        >
          <span>{feedbackFiorix.text}</span>
          <button
            type="button"
            onClick={() => setFeedbackFiorix(null)}
            className="cursor-pointer rounded p-0.5 hover:bg-black/5 dark:hover:bg-white/10"
            aria-label="Fechar aviso"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* ==================== VIEW 1: FILA ==================== */}
      {view === 'fila' && podeGerenciarAgenteNoturno && agenteNoturnoAberto && (
        <div className="rounded-2xl border border-indigo-200 bg-white p-4 shadow-sm dark:border-indigo-500/30 dark:bg-[#0B1020]">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <Moon className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  Agente Noturno de Qualificação Automatizada
                </h2>
                <span className="rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold text-indigo-800 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-200">
                  Motor v{agenteNoturnoStatus?.motorVersao ?? 10}
                </span>
                <span
                  className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                    agenteNoturnoStatus?.emJanelaNoturna
                      ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-200'
                      : 'border-slate-200 bg-slate-100 text-slate-700 dark:border-white/10 dark:bg-white/5 dark:text-slate-300'
                  }`}
                >
                  {agenteNoturnoStatus?.emJanelaNoturna
                    ? 'Janela ativa agora'
                    : `Próxima janela: ${agenteNoturnoStatus?.janelaLabel ?? '22h00–06h30 (BRT)'}`}
                </span>
              </div>
              <p className="text-[11px] text-slate-600 dark:text-slate-400">
                Prepara análise, checklist, minuta de ato (Aptos) e rascunho de Nota Devolutiva (Exigências) sem sobrescrever dossiês assumidos por escreventes e sem homologação automática (Lei 8.935/94, art. 20).
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void carregarStatusAgenteNoturno()}
                disabled={loadingAgenteNoturno}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 disabled:opacity-60 dark:border-white/10 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loadingAgenteNoturno ? 'animate-spin' : ''}`} />
                <span>Status</span>
              </button>
              <button
                type="button"
                onClick={() => void executarLoteAgenteNoturnoAgora()}
                disabled={executandoAgenteNoturno}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-60"
              >
                {executandoAgenteNoturno ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Play className="h-3.5 w-3.5" />
                )}
                <span>
                  {executandoAgenteNoturno
                    ? 'Qualificando lote...'
                    : 'Executar lote agora (2 títulos)'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setAgenteNoturnoAberto(false)}
                className="cursor-pointer rounded-lg p-1.5 text-slate-500 transition hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-white/10"
                aria-label="Fechar painel do Agente Noturno"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {erroAgenteNoturno && (
            <div className="mt-3 rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-xs text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200">
              {erroAgenteNoturno}
            </div>
          )}

          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 dark:border-white/10 dark:bg-white/5">
              <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Processados (ciclo)
              </div>
              <div className="mt-0.5 text-lg font-bold text-slate-900 dark:text-white">
                {agenteNoturnoStatus?.resumoCicloAtual.processados ?? 0}
              </div>
            </div>
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 dark:border-emerald-500/20 dark:bg-emerald-500/10">
              <div className="text-[10px] font-semibold uppercase tracking-wide text-emerald-700 dark:text-emerald-300">
                Aptos c/ Minuta
              </div>
              <div className="mt-0.5 text-lg font-bold text-emerald-800 dark:text-emerald-200">
                {agenteNoturnoStatus?.resumoCicloAtual.aptosComMinuta ?? 0}
              </div>
            </div>
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 dark:border-amber-500/20 dark:bg-amber-500/10">
              <div className="text-[10px] font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-300">
                Exigências c/ Nota
              </div>
              <div className="mt-0.5 text-lg font-bold text-amber-800 dark:text-amber-200">
                {agenteNoturnoStatus?.resumoCicloAtual.exigenciasComNota ?? 0}
              </div>
            </div>
            <div className="rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2 dark:border-indigo-500/20 dark:bg-indigo-500/10">
              <div className="text-[10px] font-semibold uppercase tracking-wide text-indigo-700 dark:text-indigo-300">
                Teto IA restante
              </div>
              <div className="mt-0.5 text-lg font-bold text-indigo-800 dark:text-indigo-200">
                {agenteNoturnoStatus?.tetoRestanteDia ?? 100}/{agenteNoturnoStatus?.tetoDiarioLlm ?? 100}
              </div>
            </div>
          </div>

          {agenteNoturnoStatus && agenteNoturnoStatus.ultimasExecucoes.length > 0 && (
            <div className="mt-3 overflow-x-auto rounded-xl border border-slate-200 dark:border-white/10">
              <table className="w-full text-left text-[11px]">
                <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500 dark:bg-white/5 dark:text-slate-400">
                  <tr>
                    <th className="px-3 py-1.5">Data/Hora</th>
                    <th className="px-3 py-1.5">Modo</th>
                    <th className="px-3 py-1.5">Concluídos</th>
                    <th className="px-3 py-1.5">Aptos</th>
                    <th className="px-3 py-1.5">Exigências</th>
                    <th className="px-3 py-1.5">Restantes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-700 dark:divide-white/5 dark:text-slate-300">
                  {agenteNoturnoStatus.ultimasExecucoes.slice(0, 4).map((run) => (
                    <tr key={run.id}>
                      <td className="whitespace-nowrap px-3 py-1.5 font-mono">
                        {formatDateTimeCompactBr(run.iniciadoEm)}
                      </td>
                      <td className="whitespace-nowrap px-3 py-1.5">
                        {run.modo === 'MANUAL_SOB_DEMANDA' ? 'Manual' : 'Noturno'}
                      </td>
                      <td className="px-3 py-1.5 font-semibold">
                        {run.concluidos}/{run.processados}
                      </td>
                      <td className="px-3 py-1.5 text-emerald-700 dark:text-emerald-300">
                        {run.aptosComMinuta}
                      </td>
                      <td className="px-3 py-1.5 text-amber-700 dark:text-amber-300">
                        {run.exigenciasComNota}
                      </td>
                      <td className="px-3 py-1.5">{run.restantesEstimados}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
      {view === 'fila' && (
        <section className="rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-white/10 dark:bg-[#0B1020]">
          {/* Barra única e objetiva de busca e filtros */}
          {(() => {
            const filtrosSecundariosAtivos =
              (!apenasAbertos ? 1 : 0) + (ocultarCertidoes ? 1 : 0);
            const temAlgumFiltroAtivo =
              filtrosSecundariosAtivos > 0 || Boolean(remoteSearchTerm);

            const limparTodosFiltrosFila = () => {
              setApenasAbertos(true);
              setOcultarCertidoes(false);
              setSearchProtocolo('');
              setCurrentPage(1);
              setFiltrosAvancadosAbertos(false);
              if (remoteSearchTerm) void carregarFila('');
            };

            return (
              <div className="border-b border-slate-200 px-3.5 py-2.5 sm:px-4 dark:border-white/10">
                <div className="flex flex-wrap items-center gap-2 lg:flex-nowrap">
                  {/* Busca principal */}
                  <form
                    className="flex min-w-[220px] flex-1 items-center gap-1.5"
                    onSubmit={(e) => {
                      e.preventDefault();
                      void carregarFila(searchProtocolo);
                    }}
                  >
                    <div className="relative flex-1">
                      <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                      <input
                        type="text"
                        value={searchProtocolo}
                        onChange={(e) => {
                          setSearchProtocolo(e.target.value);
                          setCurrentPage(1);
                        }}
                        placeholder="Protocolo, matrícula ou natureza..."
                        className="w-full rounded-lg border border-slate-200 bg-slate-50/70 py-1.5 pl-8 pr-7 text-xs font-medium text-slate-900 placeholder:text-slate-400 transition focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-white/15 dark:bg-white/[0.06] dark:text-white dark:placeholder:text-slate-400 dark:focus:border-indigo-400"
                      />
                      {searchProtocolo && (
                        <button
                          type="button"
                          aria-label="Limpar busca"
                          onClick={() => {
                            setSearchProtocolo('');
                            setCurrentPage(1);
                            if (remoteSearchTerm) void carregarFila('');
                          }}
                          className="absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer rounded p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                    <button
                      type="submit"
                      title="Buscar protocolo na base completa"
                      className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white shadow-xs transition hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 dark:bg-indigo-500 dark:hover:bg-indigo-400"
                    >
                      <Search className="h-3.5 w-3.5" />
                      <span className="hidden sm:inline">Buscar</span>
                    </button>
                  </form>

                  {/* Popover Filtros (apenas opções objetivas: Apenas abertos e Ocultar Certidões) */}
                  <div ref={filtrosPopoverRef} className="relative shrink-0">
                    <button
                      type="button"
                      aria-expanded={filtrosAvancadosAbertos}
                      onClick={() => setFiltrosAvancadosAbertos((prev) => !prev)}
                      className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
                        filtrosSecundariosAtivos > 0 || filtrosAvancadosAbertos
                          ? 'border-indigo-300 bg-indigo-50 text-indigo-800 dark:border-indigo-500/40 dark:bg-indigo-500/20 dark:text-indigo-200'
                          : 'border-slate-200 bg-slate-50/70 text-slate-700 hover:bg-slate-100 dark:border-white/15 dark:bg-white/[0.06] dark:text-slate-200'
                      }`}
                    >
                      <Filter className="h-3.5 w-3.5" />
                      <span>Filtros</span>
                      {filtrosSecundariosAtivos > 0 && (
                        <span className="rounded-full bg-indigo-600 px-1.5 py-0.5 font-mono text-[10px] font-bold leading-none text-white dark:bg-indigo-500">
                          {filtrosSecundariosAtivos}
                        </span>
                      )}
                    </button>

                    {filtrosAvancadosAbertos && (
                      <div className="absolute right-0 top-full z-30 mt-1.5 w-72 space-y-3 rounded-xl border border-slate-200 bg-white p-3.5 text-xs shadow-xl dark:border-white/15 dark:bg-[#0D1424]">
                        <div className="space-y-2">
                          <label className="flex cursor-pointer items-center justify-between gap-2 text-xs font-medium text-slate-700 dark:text-slate-200">
                            <span className="flex flex-col leading-tight">
                              <span>Apenas abertos</span>
                              <span className="text-[10px] font-normal text-slate-400 dark:text-slate-500">
                                Oculta conferidos/homologados, qualificados (WebRI), registrados, devolvidos e encerrados
                              </span>
                            </span>
                            <input
                              type="checkbox"
                              checked={apenasAbertos}
                              onChange={(e) => {
                                setApenasAbertos(e.target.checked);
                                setCurrentPage(1);
                              }}
                              className="h-3.5 w-3.5 shrink-0 accent-indigo-600"
                            />
                          </label>
                          <label className="flex cursor-pointer items-center justify-between text-xs font-medium text-slate-700 dark:text-slate-200">
                            <span>
                              Ocultar Certidões
                              {filaStats.certidoes > 0 ? ` (${filaStats.certidoes})` : ''}
                            </span>
                            <input
                              type="checkbox"
                              checked={ocultarCertidoes}
                              onChange={(e) => {
                                setOcultarCertidoes(e.target.checked);
                                setCurrentPage(1);
                              }}
                              className="h-3.5 w-3.5 accent-indigo-600"
                            />
                          </label>
                        </div>

                        <div className="flex items-center justify-between border-t border-slate-100 pt-2.5 dark:border-white/10">
                          <button
                            type="button"
                            onClick={limparTodosFiltrosFila}
                            className="cursor-pointer text-[11px] font-semibold text-slate-500 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-300"
                          >
                            Limpar filtros
                          </button>
                          <button
                            type="button"
                            onClick={() => setFiltrosAvancadosAbertos(false)}
                            className="cursor-pointer rounded-md bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-slate-800 dark:bg-indigo-600 dark:hover:bg-indigo-500"
                          >
                            Aplicar
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  {temAlgumFiltroAtivo && (
                    <button
                      type="button"
                      onClick={limparTodosFiltrosFila}
                      className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-semibold text-slate-500 transition hover:bg-slate-100 hover:text-rose-600 dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-rose-300"
                      title="Limpar todos os filtros"
                    >
                      <X className="h-3.5 w-3.5" />
                      <span>Limpar</span>
                    </button>
                  )}

                  {connectorOnline === false && (
                    <span className="shrink-0 rounded-full border border-rose-300 bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300">
                      {avisoFila && /fiorix_reader|conex|siplania|postgresql/i.test(avisoFila)
                        ? 'SiplanIA indisponível'
                        : 'Connector offline'}
                    </span>
                  )}
                </div>
              </div>
            );
          })()}

          {loadingFila ? (
            <div className="flex items-center justify-center gap-2 py-12 text-xs text-slate-500 dark:text-slate-400">
              <Loader2 className="h-4 w-4 animate-spin" />
              Consultando fila indexada no SRVSIPLANIA\SiplanIA...
            </div>
          ) : fila.length === 0 ? (
            <div className="px-4 py-12 text-center text-xs text-slate-600 dark:text-slate-400">
              Nenhum protocolo retornado pelo SiplanIA para o filtro atual.
            </div>
          ) : filteredFila.length === 0 ? (
            <div className="space-y-3 px-4 py-12 text-center text-xs text-slate-600 dark:text-slate-400">
              <p>Nenhum protocolo entre os {fila.length} carregados corresponde aos filtros atuais.</p>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                {remoteSearchTerm.trim() && ocultarCertidoes && (
                  <button
                    type="button"
                    onClick={limparFiltrosLocaisFila}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-bold text-white shadow-sm transition hover:bg-indigo-700 dark:bg-indigo-500 dark:hover:bg-indigo-400"
                  >
                    <span>Mostrar protocolo encontrado</span>
                  </button>
                )}
                {searchProtocolo.trim() &&
                  searchProtocolo.trim().toLowerCase() !== remoteSearchTerm.trim().toLowerCase() && (
                    <button
                      type="button"
                      onClick={() => void carregarFila(searchProtocolo)}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-bold text-white shadow-sm transition hover:bg-indigo-700 dark:bg-indigo-500 dark:hover:bg-indigo-400"
                    >
                      <Search className="h-3.5 w-3.5" />
                      <span>Buscar &ldquo;{searchProtocolo.trim()}&rdquo;</span>
                    </button>
                  )}
                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={limparFiltrosFila}
                    className="cursor-pointer rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 dark:border-white/15 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"
                  >
                    Limpar filtros
                  </button>
                )}
              </div>
            </div>
          ) : (
            <>
              {/* Tabela Desktop */}
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full border-collapse text-left">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-400">
                      {FILA_SORT_COLUMNS.map((col) => {
                        const isActive = sortState.key === col.key;
                        const ariaSort = isActive
                          ? sortState.dir === 'asc'
                            ? 'ascending'
                            : 'descending'
                          : 'none';
                        const SortIcon = isActive
                          ? sortState.dir === 'asc'
                            ? ArrowUp
                            : ArrowDown
                          : ArrowUpDown;
                        const nextDirLabel =
                          isActive && sortState.dir === 'asc' ? 'decrescente' : 'crescente';

                        return (
                          <th key={col.key} aria-sort={ariaSort} className="px-3.5 py-2.5">
                            <button
                              type="button"
                              onClick={() => handleSortColumn(col.key)}
                              title={`Ordenar por ${col.label} (${nextDirLabel})`}
                              className={`group inline-flex cursor-pointer items-center gap-1 uppercase tracking-wider transition ${
                                isActive
                                  ? 'text-indigo-700 dark:text-indigo-300'
                                  : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                              }`}
                            >
                              <span>{col.label}</span>
                              <SortIcon
                                className={`h-3 w-3 shrink-0 transition ${
                                  isActive
                                    ? 'text-indigo-600 dark:text-indigo-400'
                                    : 'text-slate-400 group-hover:text-slate-600 dark:text-slate-500 dark:group-hover:text-slate-300'
                                }`}
                              />
                            </button>
                          </th>
                        );
                      })}
                      <th className="px-3.5 py-2.5 text-right">Ação</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                    {paginatedFila.map((item) => {
                      const protoLabel = item.numeroProtocoloExterno || item.protocoloLocal || item.id;
                      const dossieResumo = dossiesPorProcesso[item.id];
                      const conferidoNoFiorix =
                        dossieResumo?.statusCanonico === 'HOMOLOGADO_PARA_WEBRI' ||
                        dossieResumo?.statusCanonico === 'CONCLUIDO_WEBRI';
                      const permissaoDesistir = dossieResumo
                        ? podeDesistirConferenciaDossie({
                            statusCanonico: dossieResumo.statusCanonico,
                            qualificadorAtualId: dossieResumo.qualificadorAtualId ?? null,
                            usuarioAtualId: currentUserId,
                            papelSistema,
                            papelRegistral,
                          })
                        : null;
                      const permissaoEstornar = dossieResumo
                        ? podeEstornarDecisaoDossie({
                            statusCanonico: dossieResumo.statusCanonico,
                            qualificadorAtualId: dossieResumo.qualificadorAtualId ?? null,
                            gateUsuarioId: dossieResumo.gateUsuarioId ?? null,
                            usuarioAtualId: currentUserId,
                            papelSistema,
                            papelRegistral,
                            canHomologarGate,
                          })
                        : null;

                      return (
                        <tr
                          key={item.id}
                          className="transition-colors hover:bg-slate-50/90 dark:hover:bg-white/[0.03]"
                        >
                          <td className="px-3.5 py-2.5 align-middle">
                            <button
                              type="button"
                              onClick={() => void abrirDossie(item)}
                              className="cursor-pointer font-mono text-[13px] font-bold text-slate-900 transition hover:text-indigo-600 dark:text-white dark:hover:text-indigo-300"
                            >
                              {protoLabel}
                            </button>
                          </td>
                          <td className="px-3.5 py-2.5 align-middle">
                            {item.naturezaDescricao ? (
                              <span
                                title={item.naturezaDescricao}
                                className="block max-w-[380px] truncate text-xs font-medium text-slate-800 dark:text-slate-200"
                              >
                                {item.naturezaDescricao}
                              </span>
                            ) : (
                              <span className="text-xs text-slate-400 dark:text-slate-500">—</span>
                            )}
                          </td>
                          <td className="px-3.5 py-2.5 align-middle">
                            <span
                              title={formatarTooltipPrazoFila(item)}
                              className="font-mono text-xs font-medium tabular-nums text-slate-800 dark:text-slate-200"
                            >
                              {formatDateBr(item.prazoPrevisaoWebri ?? item.dataLimiteValidade)}
                            </span>
                          </td>
                          <td className="px-3.5 py-2.5 text-right align-middle">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              {dossieResumo && permissaoDesistir?.permitido && (
                                <button
                                  type="button"
                                  title="Desistir da conferência e devolver protocolo para a fila"
                                  onClick={() => {
                                    setMotivoDesistenciaDraft('');
                                    setDesistenciaAlvo({
                                      recepcaoProcessoId: item.id,
                                      numeroProtocolo: String(protoLabel),
                                      ehLiberacaoGerencial: permissaoDesistir.ehLiberacaoGerencial,
                                      qualificadorAtualNome: dossieResumo.qualificadorAtualNome,
                                      origem: 'fila',
                                    });
                                  }}
                                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-rose-200 bg-rose-50/70 px-2 py-1.5 text-xs font-semibold text-rose-700 transition hover:border-rose-600 hover:bg-rose-600 hover:text-white dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300 dark:hover:border-rose-500 dark:hover:bg-rose-500 dark:hover:text-white"
                                >
                                  <Undo2 className="h-3.5 w-3.5" />
                                  <span>
                                    {permissaoDesistir.ehLiberacaoGerencial ? 'Liberar' : 'Desistir'}
                                  </span>
                                </button>
                              )}
                              {dossieResumo && permissaoEstornar?.permitido && permissaoEstornar.tipoEstorno && (
                                <button
                                  type="button"
                                  title={
                                    permissaoEstornar.tipoEstorno === 'EXIGENCIAS'
                                      ? 'Estornar exigências e devolver protocolo para a fila em aberto'
                                      : 'Estornar status Conferido e devolver protocolo para a fila em aberto'
                                  }
                                  onClick={() => {
                                    setMotivoEstornoDraft('');
                                    setEstornoAlvo({
                                      recepcaoProcessoId: item.id,
                                      numeroProtocolo: String(protoLabel),
                                      tipo: permissaoEstornar.tipoEstorno ?? 'CONFERIDO',
                                      ehEstornoGerencial: permissaoEstornar.ehEstornoGerencial,
                                      gateUsuarioNome:
                                        dossieResumo.gateUsuarioNome ??
                                        dossieResumo.qualificadorAtualNome ??
                                        null,
                                      origem: 'fila',
                                    });
                                  }}
                                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-amber-300 bg-amber-50/80 px-2 py-1.5 text-xs font-semibold text-amber-800 transition hover:border-amber-600 hover:bg-amber-600 hover:text-white dark:border-amber-500/35 dark:bg-amber-500/15 dark:text-amber-200 dark:hover:border-amber-500 dark:hover:bg-amber-500 dark:hover:text-white"
                                >
                                  <Undo2 className="h-3.5 w-3.5" />
                                  <span>Estornar</span>
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => void abrirDossie(item)}
                                title={
                                  conferidoNoFiorix
                                    ? 'Abrir protocolo já conferido/homologado no FIORIX'
                                    : 'Abrir documentos do título (PDF), matrícula e análise do protocolo'
                                }
                                className={`inline-flex cursor-pointer items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
                                  conferidoNoFiorix
                                    ? 'border-emerald-300 bg-emerald-50 text-emerald-800 hover:border-emerald-600 hover:bg-emerald-600 hover:text-white dark:border-emerald-500/35 dark:bg-emerald-500/15 dark:text-emerald-200 dark:hover:border-emerald-500 dark:hover:bg-emerald-500 dark:hover:text-white'
                                    : 'border-indigo-200 bg-indigo-50/70 text-indigo-700 hover:border-indigo-600 hover:bg-indigo-600 hover:text-white dark:border-indigo-500/30 dark:bg-indigo-500/10 dark:text-indigo-300 dark:hover:border-indigo-500 dark:hover:bg-indigo-500 dark:hover:text-white'
                                }`}
                              >
                                {conferidoNoFiorix ? (
                                  <>
                                    <CheckCircle2 className="h-3.5 w-3.5" />
                                    <span>Conferido</span>
                                  </>
                                ) : (
                                  <>
                                    <span>Analisar</span>
                                    <ArrowUpRight className="h-3.5 w-3.5" />
                                  </>
                                )}
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Cards Mobile (5 campos objetivos, sem juízos de valor) */}
              <div className="divide-y divide-slate-100 md:hidden dark:divide-white/10">
                {paginatedFila.map((item) => {
                  const protoLabel = item.numeroProtocoloExterno || item.protocoloLocal || item.id;
                  const dossieResumo = dossiesPorProcesso[item.id];
                  const conferidoNoFiorix =
                    dossieResumo?.statusCanonico === 'HOMOLOGADO_PARA_WEBRI' ||
                    dossieResumo?.statusCanonico === 'CONCLUIDO_WEBRI';
                  const permissaoDesistir = dossieResumo
                    ? podeDesistirConferenciaDossie({
                        statusCanonico: dossieResumo.statusCanonico,
                        qualificadorAtualId: dossieResumo.qualificadorAtualId ?? null,
                        usuarioAtualId: currentUserId,
                        papelSistema,
                        papelRegistral,
                      })
                    : null;
                  const permissaoEstornar = dossieResumo
                    ? podeEstornarDecisaoDossie({
                        statusCanonico: dossieResumo.statusCanonico,
                        qualificadorAtualId: dossieResumo.qualificadorAtualId ?? null,
                        gateUsuarioId: dossieResumo.gateUsuarioId ?? null,
                        usuarioAtualId: currentUserId,
                        papelSistema,
                        papelRegistral,
                        canHomologarGate,
                      })
                    : null;
                  return (
                    <div key={item.id} className="space-y-2 p-3.5">
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-mono text-sm font-bold text-slate-900 dark:text-white">
                          {protoLabel}
                        </span>
                        <div className="flex shrink-0 items-center gap-1.5">
                          {dossieResumo && permissaoDesistir?.permitido && (
                            <button
                              type="button"
                              title="Desistir da conferência e devolver protocolo para a fila"
                              onClick={() => {
                                setMotivoDesistenciaDraft('');
                                setDesistenciaAlvo({
                                  recepcaoProcessoId: item.id,
                                  numeroProtocolo: String(protoLabel),
                                  ehLiberacaoGerencial: permissaoDesistir.ehLiberacaoGerencial,
                                  qualificadorAtualNome: dossieResumo.qualificadorAtualNome,
                                  origem: 'fila',
                                });
                              }}
                              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-rose-200 bg-rose-50/70 px-2 py-1 text-[11px] font-semibold text-rose-700 transition hover:bg-rose-600 hover:text-white dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300"
                            >
                              <Undo2 className="h-3 w-3" />
                              <span>
                                {permissaoDesistir.ehLiberacaoGerencial ? 'Liberar' : 'Desistir'}
                              </span>
                            </button>
                          )}
                          {dossieResumo && permissaoEstornar?.permitido && permissaoEstornar.tipoEstorno && (
                            <button
                              type="button"
                              title={
                                permissaoEstornar.tipoEstorno === 'EXIGENCIAS'
                                  ? 'Estornar exigências e devolver protocolo para a fila em aberto'
                                  : 'Estornar status Conferido e devolver protocolo para a fila em aberto'
                              }
                              onClick={() => {
                                setMotivoEstornoDraft('');
                                setEstornoAlvo({
                                  recepcaoProcessoId: item.id,
                                  numeroProtocolo: String(protoLabel),
                                  tipo: permissaoEstornar.tipoEstorno ?? 'CONFERIDO',
                                  ehEstornoGerencial: permissaoEstornar.ehEstornoGerencial,
                                  gateUsuarioNome:
                                    dossieResumo.gateUsuarioNome ??
                                    dossieResumo.qualificadorAtualNome ??
                                    null,
                                  origem: 'fila',
                                });
                              }}
                              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-amber-300 bg-amber-50/80 px-2 py-1 text-[11px] font-semibold text-amber-800 transition hover:bg-amber-600 hover:text-white dark:border-amber-500/35 dark:bg-amber-500/15 dark:text-amber-200"
                            >
                              <Undo2 className="h-3 w-3" />
                              <span>Estornar</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => void abrirDossie(item)}
                            title={
                              conferidoNoFiorix
                                ? 'Abrir protocolo já conferido/homologado no FIORIX'
                                : 'Abrir documentos do título (PDF), matrícula e análise do protocolo'
                            }
                            className={`inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
                              conferidoNoFiorix
                                ? 'border-emerald-300 bg-emerald-50 text-emerald-800 hover:border-emerald-600 hover:bg-emerald-600 hover:text-white dark:border-emerald-500/35 dark:bg-emerald-500/15 dark:text-emerald-200'
                                : 'border-indigo-200 bg-indigo-50/70 text-indigo-700 hover:border-indigo-600 hover:bg-indigo-600 hover:text-white dark:border-indigo-500/30 dark:bg-indigo-500/10 dark:text-indigo-300'
                            }`}
                          >
                            {conferidoNoFiorix ? (
                              <>
                                <CheckCircle2 className="h-3 w-3" />
                                <span>Conferido</span>
                              </>
                            ) : (
                              <>
                                <span>Analisar</span>
                                <ArrowUpRight className="h-3 w-3" />
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                      <div className="text-xs">
                        {item.naturezaDescricao ? (
                          <span className="font-medium text-slate-800 dark:text-slate-200">
                            {item.naturezaDescricao}
                          </span>
                        ) : (
                          <span className="text-slate-400 dark:text-slate-500">—</span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
                        <span
                          title={formatarTooltipPrazoFila(item)}
                          className="font-mono tabular-nums"
                        >
                          Previsão: {formatDateBr(item.prazoPrevisaoWebri ?? item.dataLimiteValidade)}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Rodapé de Paginação e Carregamento Incremental */}
              <div className="flex flex-col gap-2.5 border-t border-slate-200 bg-slate-50/60 px-4 py-2.5 text-xs sm:flex-row sm:items-center sm:justify-between dark:border-white/10 dark:bg-white/[0.02]">
                <div className="text-slate-600 dark:text-slate-400">
                  Exibindo{' '}
                  <strong className="font-mono tabular-nums text-slate-900 dark:text-white">
                    {showStart}–{showEnd}
                  </strong>{' '}
                  de{' '}
                  <strong className="font-mono tabular-nums text-slate-900 dark:text-white">
                    {filteredFila.length}
                  </strong>
                  {filteredFila.length !== fila.length && (
                    <span className="text-slate-500 dark:text-slate-400">
                      {' '}
                      (de {fila.length} carregados)
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <label className="inline-flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                    <span>Por página:</span>
                    <select
                      value={pageSize}
                      onChange={(e) => {
                        setPageSize(Number(e.target.value) as PageSize);
                        setCurrentPage(1);
                      }}
                      className="cursor-pointer rounded-md border border-slate-200 bg-white px-2 py-1 font-mono text-xs text-slate-800 focus:border-indigo-500 focus:outline-none dark:border-white/10 dark:bg-white/5 dark:text-slate-200"
                    >
                      <option value={12}>12</option>
                      <option value={20}>20</option>
                      <option value={40}>40</option>
                    </select>
                  </label>

                  <div className="inline-flex items-center gap-1">
                    <button
                      type="button"
                      disabled={safePage <= 1}
                      onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                      className="inline-flex cursor-pointer items-center gap-0.5 rounded-md border border-slate-200 bg-white px-2 py-1 font-medium text-slate-700 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40 dark:border-white/10 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"
                    >
                      <ChevronLeft className="h-3.5 w-3.5" />
                      <span>Anterior</span>
                    </button>
                    <span className="px-2 font-mono text-[11px] tabular-nums text-slate-600 dark:text-slate-300">
                      Página {safePage} de {totalPages}
                    </span>
                    <button
                      type="button"
                      disabled={safePage >= totalPages}
                      onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                      className="inline-flex cursor-pointer items-center gap-0.5 rounded-md border border-slate-200 bg-white px-2 py-1 font-medium text-slate-700 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40 dark:border-white/10 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"
                    >
                      <span>Próxima</span>
                      <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  {hasMoreRemote && !remoteSearchTerm && (
                    <button
                      type="button"
                      disabled={loadingMore}
                      onClick={() => void carregarMaisAntigos()}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-indigo-200 bg-indigo-50 px-2.5 py-1 font-semibold text-indigo-700 transition hover:bg-indigo-100 disabled:opacity-60 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-200 dark:hover:bg-indigo-500/25"
                    >
                      {loadingMore && <Loader2 className="h-3 w-3 animate-spin" />}
                      <span>Carregar mais antigos</span>
                    </button>
                  )}
                </div>
              </div>
            </>
          )}
        </section>
      )}

      {/* ==================== VIEW 2: ANÁLISE DO PROTOCOLO ==================== */}
      {view === 'estudio' && (
        <section className="space-y-3">
          {loadingDossie ? (
            <div className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white py-16 text-xs text-slate-600 dark:border-white/10 dark:bg-[#0B1020] dark:text-slate-300">
              <Loader2 className="h-4 w-4 animate-spin" />
              Carregando dossiê completo, documentos, matrículas e exame IA do SiplanIA...
            </div>
          ) : erroDossie ? (
            <div className="space-y-3 rounded-2xl border border-rose-300 bg-rose-50 p-6 text-xs text-rose-900 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
                <div className="space-y-1">
                  <div className="font-semibold">{erroDossie}</div>
                  <div className="text-[11px] opacity-85">
                    Isso pode ocorrer quando há outra consulta simultânea no Connector. Tente abrir novamente em seguida.
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 pl-6">
                {ultimoAbrirDossieRef.current && (
                  <button
                    type="button"
                    onClick={() => {
                      const alvo = ultimoAbrirDossieRef.current;
                      if (alvo) {
                        void abrirDossiePorId(
                          alvo.recepcaoProcessoId,
                          alvo.protocoloHint,
                          alvo.hints,
                        );
                      }
                    }}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-700"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>Tentar novamente</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setErroDossie(null);
                    setView('fila');
                  }}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 transition hover:bg-slate-50 dark:border-white/15 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  <span>Voltar para a fila</span>
                </button>
              </div>
            </div>
          ) : !dossie ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-xs text-slate-600 dark:border-white/10 dark:bg-[#0B1020] dark:text-slate-400">
              Selecione um protocolo na aba <strong>Fila de Protocolos</strong> para abrir os documentos originais lado a lado (PDF/TIF/JPG do Título × Matrícula LV2 .KEN).
            </div>
          ) : (
            <>
              {/* Banner operacional imediato do estado oficial no WebRI (para TODAS as prenotações) */}
              {(() => {
                const faseLive = contraditorioWebri?.protocoloAtual?.faseOperacionalWebri;
                const faseResumo = dossie.processo.webriResumo?.faseOperacionalWebri;
                const fase = faseLive ?? faseResumo;
                if (!fase || fase === 'EM_ANALISE' || fase === 'MINUTA_EM_DIGITACAO' || fase === 'NAO_ENCONTRADO') {
                  return null;
                }
                const protoNumStr = String(
                  dossie.processo.numeroProtocoloExterno ||
                    dossie.processo.protocoloLocal ||
                    dossie.processo.id,
                ).replace(/^#/, '');
                const finLive = contraditorioWebri?.protocoloAtual?.financeiro;
                const complPendente =
                  finLive?.valorComplementoPendente ??
                  dossie.processo.webriResumo?.valorComplementoPendente ??
                  0;
                const isRed = fase === 'CANCELADO' || fase === 'EXPIRADO' || fase === 'PARALISADO_OU_JUDICIAL';
                const isAmber = fase === 'AGUARDANDO_COMPLEMENTO_DEPOSITO' || fase === 'RETIRADO_EM_EXIGENCIA';
                const bannerClass = isRed
                  ? 'border-rose-300 bg-rose-50 text-rose-950 dark:border-rose-500/40 dark:bg-rose-500/15 dark:text-rose-100'
                  : isAmber
                    ? 'border-amber-300 bg-amber-50 text-amber-950 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-100'
                    : 'border-emerald-300 bg-emerald-50 text-emerald-950 dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-100';
                const msg =
                  fase === 'AGUARDANDO_COMPLEMENTO_DEPOSITO'
                    ? `Prenotação ${protoNumStr} já qualificada no WebRI e aguardando complemento de depósito${complPendente > 0 ? ` (${complPendente.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })})` : ''}.`
                    : fase === 'MINUTA_PRONTA_DEPOSITO_COBERTO'
                      ? `Prenotação ${protoNumStr} já qualificada no WebRI com depósito coberto — pronta para conferência e registro.`
                      : fase === 'REGISTRADO'
                        ? `Prenotação ${protoNumStr} já consta como REGISTRADA no WebRI.`
                        : fase === 'RETIRADO_EM_EXIGENCIA'
                          ? `Prenotação ${protoNumStr} consta como retirada / devolvida em exigência no WebRI.`
                          : `Prenotação ${protoNumStr} consta como ${fase.replace(/_/g, ' ')} no WebRI.`;
                return (
                  <div className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-semibold ${bannerClass}`}>
                    <div className="flex items-center gap-2">
                      {isRed ? (
                        <AlertTriangle className="h-4 w-4 shrink-0" />
                      ) : (
                        <CheckCircle2 className="h-4 w-4 shrink-0" />
                      )}
                      <span>{msg}</span>
                    </div>
                    <span className="font-mono text-[10px] opacity-80">SRVSQL\WEBRI ao vivo</span>
                  </div>
                );
              })()}

              {/* Banner de diagnóstico / contingência quando o robô SiplanIA falhou neste protocolo */}
              {classifyRoboStatus(dossie.processo.roboStatus) === 'erro' && (() => {
                const falhaEstudio = formatarResumoFalhaRobo(dossie.processo.roboFalha);
                const contingenciaEstudio = avaliarContingenciaErroRoboSiplanIa({
                  roboStatus: dossie.processo.roboStatus,
                  temResumoEscritura: Boolean(
                    dossie.processo.temResumoEscritura || dossie.processo.resumoEscrituraJson,
                  ),
                  matriculas: dossie.matriculas.map((m) => m.numeroMatricula),
                  roboFalha: dossie.processo.roboFalha,
                  temDocumentos: dossie.documentos.length > 0,
                });

                if (contingenciaEstudio.elegivel) {
                  return (
                    <div className="flex flex-col gap-2.5 rounded-2xl border border-amber-300 bg-amber-50/90 px-4 py-3 text-xs text-amber-950 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-100">
                      <div className="flex items-start gap-2.5">
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/60 bg-emerald-100 px-2 py-0.5 text-[10.5px] font-bold text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-500/20 dark:text-emerald-200">
                              Contingência FIORIX Disponível
                            </span>
                            <span className="font-bold">
                              {falhaEstudio
                                ? `Timeout do robô SiplanIA em ${falhaEstudio.etapaLabel}`
                                : 'Robô SiplanIA interrompido após extração base'}
                            </span>
                          </div>
                          {falhaEstudio && (
                            <p className="text-[11px] opacity-90">
                              {falhaEstudio.mensagemCompleta}
                              {falhaEstudio.duracaoLabel ? ` (${falhaEstudio.duracaoLabel})` : ''}
                              {typeof dossie.processo.roboFalha?.tentativas === 'number' &&
                              dossie.processo.roboFalha.tentativas > 0
                                ? ` · Tentativas: ${dossie.processo.roboFalha.tentativas}`
                                : ''}
                            </p>
                          )}
                          <p className="leading-snug">
                            O robô SiplanIA atingiu o tempo limite nesta etapa, mas{' '}
                            <strong>OCR, Resumo do Título e Matrícula LV2 já estão prontos</strong>.
                            Você pode concluir 100% da qualificação diretamente pelo FIORIX:
                          </p>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 pl-6">
                        <button
                          type="button"
                          disabled={loadingPreAnalise}
                          onClick={() => void executarPreAnalise()}
                          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-[11px] font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-60"
                        >
                          {loadingPreAnalise ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Sparkles className="h-3.5 w-3.5" />
                          )}
                          <span>Executar Pré-Análise FIORIX</span>
                        </button>
                        <button
                          type="button"
                          disabled={redigindoAtos}
                          onClick={() => {
                            setCopilotTab('atos');
                            void redigirAtosComIa7Ri();
                          }}
                          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-indigo-300 bg-white px-3 py-1.5 text-[11px] font-semibold text-indigo-800 transition hover:bg-indigo-600 hover:text-white disabled:opacity-60 dark:border-indigo-500/30 dark:bg-white/5 dark:text-indigo-200"
                        >
                          {redigindoAtos ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <FileText className="h-3.5 w-3.5" />
                          )}
                          <span>Redigir Atos Pré-WebRI</span>
                        </button>
                        <button
                          type="button"
                          disabled={redigindoNotaIa}
                          onClick={() => {
                            setCopilotTab('nota');
                            void redigirNotaDevolutivaComIa();
                          }}
                          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-[11px] font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-60"
                        >
                          {redigindoNotaIa ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Sparkles className="h-3.5 w-3.5" />
                          )}
                          <span>Redigir Nota Devolutiva</span>
                        </button>
                      </div>
                    </div>
                  );
                }

                return (
                  <div className="flex items-start gap-2.5 rounded-2xl border border-rose-300 bg-rose-50 px-4 py-3 text-xs text-rose-900 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
                    <div className="space-y-1">
                      <div className="font-bold">
                        {falhaEstudio
                          ? `Robô SiplanIA interrompido na etapa ${falhaEstudio.etapaLabel}`
                          : 'Robô SiplanIA registrou erro neste protocolo'}
                      </div>
                      {falhaEstudio ? (
                        <p className="leading-snug">
                          {falhaEstudio.mensagemCompleta}
                          {falhaEstudio.duracaoLabel ? ` (${falhaEstudio.duracaoLabel})` : ''}
                          {typeof dossie.processo.roboFalha?.tentativas === 'number' &&
                          dossie.processo.roboFalha.tentativas > 0
                            ? ` · Tentativas: ${dossie.processo.roboFalha.tentativas}`
                            : ''}
                        </p>
                      ) : (
                        <p className="leading-snug">
                          Sem detalhe adicional retornado por <code>robo_falha_processamento</code> (atualize o FIORIX Connector para v2.6.49 para exibir etapa e motivo).
                        </p>
                      )}
                      <p className="text-[11px] opacity-85">
                        Você pode qualificar normalmente usando os PDFs originais, a imagem .KEN e o WebRI ao Vivo; para regerar a minuta automática, solicite o reprocessamento no SiplanIA.
                      </p>
                    </div>
                  </div>
                );
              })()}

              {/* Fase C — Banner 1-clique Pré-Robô (zero espera do SRVSIPLANIA) */}
              {mostrarBannerPreRobo && (
                <div className="flex flex-col gap-2.5 rounded-2xl border border-indigo-300 bg-indigo-50/90 px-4 py-3 text-xs text-indigo-950 dark:border-indigo-500/35 dark:bg-indigo-500/10 dark:text-indigo-100">
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1 rounded-full border border-indigo-400/60 bg-white/80 px-2 py-0.5 text-[10.5px] font-bold text-indigo-900 dark:border-indigo-400/40 dark:bg-indigo-500/20 dark:text-indigo-200">
                          Qualificação Instantânea · Pré-Robô
                        </span>
                        <span className="font-bold">
                          Sem resumo do robô SiplanIA ainda? Qualifique direto pelo SRVFILES.
                        </span>
                      </div>
                      <p className="text-[11px] leading-snug opacity-90">
                        Lê o PDF/DOCX original em modo somente leitura no <strong>SRVFILES</strong> (zero espera e zero escrita em <code>.KEN</code>), cruza com o <strong>Backup OCR LV2</strong> e já executa a Pré-Análise Título × Matrícula.
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={extraindoPreRobo}
                      onClick={() => void executarQualificacaoPreRobo(false)}
                      className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-[11.5px] font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:opacity-60"
                    >
                      {extraindoPreRobo ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="h-3.5 w-3.5" />
                      )}
                      <span>
                        {extraindoPreRobo
                          ? 'Extraindo do SRVFILES...'
                          : 'Qualificar Agora (Pré-Robô · SRVFILES)'}
                      </span>
                    </button>
                  </div>
                  {erroPreRobo && (
                    <div className="rounded-lg border border-rose-300 bg-rose-50 px-3 py-1.5 text-[11px] font-medium text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-200">
                      {erroPreRobo}
                    </div>
                  )}
                </div>
              )}

              {!mostrarBannerPreRobo && metadadosPreRoboAtivo && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-300/80 bg-emerald-50/80 px-3.5 py-2 text-[11px] text-emerald-950 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-100">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/60 bg-white/80 px-2 py-0.5 text-[10px] font-bold text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/20 dark:text-emerald-200">
                      Pré-Robô · SRVFILES + Backup OCR
                    </span>
                    <span>
                      {metadadosPreRoboAtivo.documentosLidos} doc(s) · {metadadosPreRoboAtivo.paginasLidas} pág(s) · {metadadosPreRoboAtivo.matriculasBackupLidas} matrícula(s) backup · {(metadadosPreRoboAtivo.duracaoMs / 1000).toFixed(1)}s
                      {metadadosPreRoboAtivo.modeloLlm ? ` · ${metadadosPreRoboAtivo.modeloLlm}` : ' · Determinístico'}
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={extraindoPreRobo}
                    onClick={() => void executarQualificacaoPreRobo(true)}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-emerald-400/70 bg-white/90 px-2 py-0.5 text-[10.5px] font-semibold text-emerald-900 transition hover:bg-emerald-100 disabled:opacity-60 dark:border-emerald-500/40 dark:bg-white/10 dark:text-emerald-100 dark:hover:bg-white/15"
                  >
                    {extraindoPreRobo ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <RefreshCw className="h-3 w-3" />
                    )}
                    <span>Reextrair</span>
                  </button>
                </div>
              )}

              {/* Barra de contexto do Estúdio */}
              <div className="flex flex-col gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-2.5 shadow-sm sm:flex-row sm:items-center sm:justify-between dark:border-white/10 dark:bg-[#0B1020]">
                <div className="flex min-w-0 flex-wrap items-center gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => setView('fila')}
                    title="Voltar para a Fila de Protocolos"
                    aria-label="Voltar para a Fila de Protocolos"
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-blue-700 bg-blue-600 px-3.5 py-1.5 text-xs font-bold text-white shadow-sm transition hover:bg-blue-700 active:scale-[0.99] dark:border-blue-400/50 dark:bg-blue-600 dark:text-white dark:hover:bg-blue-500"
                  >
                    <ArrowLeft className="h-4 w-4 stroke-[2.25]" />
                    <span>Voltar à Fila</span>
                  </button>
                  <span className="font-mono text-sm font-bold text-slate-900 dark:text-white">
                    {dossie.processo.numeroProtocoloExterno || dossie.processo.protocoloLocal || dossie.processo.id}
                  </span>
                  {dossie.processo.naturezaDescricao && (
                    <span
                      title={dossie.processo.naturezaDescricao}
                      className="max-w-[300px] truncate rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:border-white/10 dark:bg-white/5 dark:text-slate-300"
                    >
                      {dossie.processo.naturezaDescricao}
                    </span>
                  )}
                  {(() => {
                    const previsaoDossie =
                      contraditorioWebri?.protocoloAtual?.dtPrevisaoEntrega ??
                      dossie.processo.webriResumo?.dtPrevisaoEntrega ??
                      contraditorioWebri?.protocoloAtual?.dtExpiraReentrada ??
                      dossie.processo.webriResumo?.dtExpiraReentrada ??
                      contraditorioWebri?.protocoloAtual?.dtExpiraPrn ??
                      dossie.processo.dataLimiteValidade;
                    const expiraReentradaDossie =
                      contraditorioWebri?.protocoloAtual?.dtExpiraReentrada ??
                      dossie.processo.webriResumo?.dtExpiraReentrada ??
                      null;
                    const expiraPrnDossie =
                      contraditorioWebri?.protocoloAtual?.dtExpiraPrn ??
                      dossie.processo.webriResumo?.dtExpiraPrn ??
                      null;
                    const dataReentradaDossie =
                      contraditorioWebri?.protocoloAtual?.dataUltimaReentrada ??
                      dossie.processo.webriResumo?.dataUltimaReentrada ??
                      null;
                    const tooltipPrevisao = [
                      expiraReentradaDossie
                        ? `Expira reentrada: ${formatDateBr(expiraReentradaDossie)}`
                        : null,
                      expiraPrnDossie
                        ? `Expira prenotação (1ª entrada): ${formatDateBr(expiraPrnDossie)}`
                        : null,
                    ]
                      .filter(Boolean)
                      .join(' · ');
                    return (
                      <>
                        {previsaoDossie && (
                          <span
                            title={tooltipPrevisao || undefined}
                            className="font-mono text-[11px] text-slate-500 dark:text-slate-400"
                          >
                            Previsão: {formatDateBr(previsaoDossie)}
                          </span>
                        )}
                        {dataReentradaDossie && (
                          <span
                            title={
                              expiraReentradaDossie
                                ? `Reentrada em ${formatDateBr(dataReentradaDossie)} · Válida para reconferência até ${formatDateBr(expiraReentradaDossie)}`
                                : `Reentrada em ${formatDateBr(dataReentradaDossie)}`
                            }
                            className="rounded-full border border-sky-300 bg-sky-50 px-2 py-0.5 text-[10px] font-semibold text-sky-800 dark:border-sky-500/30 dark:bg-sky-500/15 dark:text-sky-200"
                          >
                            Reentrada em {formatDateBr(dataReentradaDossie)}
                          </span>
                        )}
                      </>
                    );
                  })()}
                  <span className="rounded-full border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300">
                    Original via SRVFILES
                  </span>
                  {dossieFiorix ? (
                    (() => {
                      const permDesistirEstudio = podeDesistirConferenciaDossie({
                        statusCanonico: dossieFiorix.statusCanonico,
                        qualificadorAtualId: dossieFiorix.qualificadorAtualId,
                        usuarioAtualId: currentUserId,
                        papelSistema,
                        papelRegistral,
                      });
                      const permEstornarEstudio = podeEstornarDecisaoDossie({
                        statusCanonico: dossieFiorix.statusCanonico,
                        qualificadorAtualId: dossieFiorix.qualificadorAtualId,
                        gateUsuarioId: dossieFiorix.gateUsuarioId ?? null,
                        usuarioAtualId: currentUserId,
                        papelSistema,
                        papelRegistral,
                        canHomologarGate,
                      });
                      const protoEstudio = String(
                        dossie.processo.numeroProtocoloExterno ||
                          dossie.processo.protocoloLocal ||
                          dossie.processo.id,
                      );
                      return (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                              statusCanonicoMeta(dossieFiorix.statusCanonico).badgeClass
                            }`}
                          >
                            {statusCanonicoMeta(dossieFiorix.statusCanonico).shortLabel}
                          </span>
                          {permEstornarEstudio.permitido && permEstornarEstudio.tipoEstorno && (
                            <button
                              type="button"
                              disabled={savingFiorix || enviandoEstorno}
                              title={
                                permEstornarEstudio.tipoEstorno === 'EXIGENCIAS'
                                  ? 'Estornar exigências e reabrir protocolo para qualificação'
                                  : 'Estornar status Conferido e reabrir protocolo para qualificação'
                              }
                              onClick={() => {
                                setMotivoEstornoDraft('');
                                setEstornoAlvo({
                                  recepcaoProcessoId: dossie.processo.id,
                                  numeroProtocolo: protoEstudio,
                                  tipo: permEstornarEstudio.tipoEstorno ?? 'CONFERIDO',
                                  ehEstornoGerencial: permEstornarEstudio.ehEstornoGerencial,
                                  gateUsuarioNome:
                                    dossieFiorix.gateUsuarioNome ??
                                    dossieFiorix.qualificadorAtualNome ??
                                    null,
                                  origem: 'estudio',
                                });
                              }}
                              className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800 transition hover:border-amber-600 hover:bg-amber-600 hover:text-white disabled:opacity-60 dark:border-amber-500/35 dark:bg-amber-500/15 dark:text-amber-200 dark:hover:border-amber-500 dark:hover:bg-amber-500 dark:hover:text-white"
                            >
                              <Undo2 className="h-3 w-3" />
                              <span>
                                {permEstornarEstudio.tipoEstorno === 'EXIGENCIAS'
                                  ? 'Estornar Exigências'
                                  : 'Estornar Conferido'}
                              </span>
                            </button>
                          )}
                          {dossieFiorix.statusCanonico === 'AGUARDANDO_QUALIFICACAO' && (
                            <button
                              type="button"
                              disabled={savingFiorix || loadingFiorixDossie}
                              onClick={() => void iniciarOuRetomarDossie()}
                              className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-indigo-600 px-2.5 py-0.5 text-[11px] font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-60 dark:bg-indigo-500"
                            >
                              <ClipboardCheck className="h-3 w-3" />
                              <span>Assumir conferência</span>
                            </button>
                          )}
                          {permDesistirEstudio.permitido && (
                            <button
                              type="button"
                              disabled={savingFiorix || enviandoDesistencia}
                              title="Desistir da conferência e devolver protocolo para a fila"
                              onClick={() => {
                                setMotivoDesistenciaDraft('');
                                setDesistenciaAlvo({
                                  recepcaoProcessoId: dossie.processo.id,
                                  numeroProtocolo: protoEstudio,
                                  ehLiberacaoGerencial: permDesistirEstudio.ehLiberacaoGerencial,
                                  qualificadorAtualNome: dossieFiorix.qualificadorAtualNome,
                                  origem: 'estudio',
                                });
                              }}
                              className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2.5 py-0.5 text-[11px] font-semibold text-rose-700 transition hover:border-rose-600 hover:bg-rose-600 hover:text-white disabled:opacity-60 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300"
                            >
                              <Undo2 className="h-3 w-3" />
                              <span>
                                {permDesistirEstudio.ehLiberacaoGerencial
                                  ? 'Liberar protocolo'
                                  : 'Desistir da conferência'}
                              </span>
                            </button>
                          )}
                        </div>
                      );
                    })()
                  ) : (
                    <button
                      type="button"
                      disabled={savingFiorix || loadingFiorixDossie}
                      onClick={() => void iniciarOuRetomarDossie()}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-indigo-600 px-2.5 py-0.5 text-[11px] font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-60 dark:bg-indigo-500"
                    >
                      <ClipboardCheck className="h-3 w-3" />
                      <span>Iniciar qualificação</span>
                    </button>
                  )}
                </div>

                <div className="flex shrink-0 flex-wrap items-center gap-1.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setStudioFocus('split3')}
                    className={`inline-flex cursor-pointer items-center gap-1 rounded-lg border px-2.5 py-1 font-semibold transition ${
                      studioFocus === 'split3'
                        ? 'border-indigo-600 bg-indigo-600 text-white dark:border-indigo-500 dark:bg-indigo-500'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-white/10 dark:bg-white/5 dark:text-slate-300'
                    }`}
                  >
                    <PanelRightOpen className="h-3.5 w-3.5" />
                    <span>3 Painéis</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setStudioFocus('split2')}
                    className={`inline-flex cursor-pointer items-center gap-1 rounded-lg border px-2.5 py-1 font-semibold transition ${
                      studioFocus === 'split2'
                        ? 'border-indigo-600 bg-indigo-600 text-white dark:border-indigo-500 dark:bg-indigo-500'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-white/10 dark:bg-white/5 dark:text-slate-300'
                    }`}
                  >
                    {studioFocus === 'split2' ? (
                      <Columns2 className="h-3.5 w-3.5" />
                    ) : (
                      <PanelRightClose className="h-3.5 w-3.5" />
                    )}
                    <span>Duplo: Título × LV2</span>
                  </button>
                </div>
              </div>

              {avisoConcorrencia && (
                <div className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <div>
                    <strong>Aviso de concorrência:</strong> {avisoConcorrencia}
                  </div>
                </div>
              )}

              {feedbackFiorix && (
                <div
                  className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs ${
                    feedbackFiorix.kind === 'ok'
                      ? 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200'
                      : 'border-rose-300 bg-rose-50 text-rose-900 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200'
                  }`}
                >
                  <span>{feedbackFiorix.text}</span>
                  <button
                    type="button"
                    onClick={() => setFeedbackFiorix(null)}
                    className="cursor-pointer rounded p-0.5 hover:bg-black/5 dark:hover:bg-white/10"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}

              {(() => {
                const avisosReaisDegradacao = dossie.avisosDegradacao.filter(
                  (av) => !/^OCR do SiplanIA descartado em favor do WebRI:/i.test(av.trim()),
                );
                if (avisosReaisDegradacao.length === 0) return null;
                return (
                  <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
                    <strong>Aviso técnico:</strong> {avisosReaisDegradacao.join(' | ')}
                  </div>
                );
              })()}

              <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-12">
                {/* PAINEL 1: DOCUMENTO ORIGINAL (PDF / TIF / JPG / DOC) + OCR DE APOIO */}
                {studioFocus !== 'painel2' && studioFocus !== 'painel3' && (
                  <div
                    className={`flex h-[calc(100vh-290px)] min-h-[580px] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm ${painel1ColSpan} dark:border-white/10 dark:bg-[#0B1020]`}
                  >
                    <div className="space-y-2 border-b border-slate-200 bg-slate-50 p-3 dark:border-white/10 dark:bg-white/[0.03]">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold text-slate-900 dark:text-white">
                            Painel 1 · Título &amp; Anexos
                          </span>
                          <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                            {dossie.documentos.length} arq.
                          </span>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-[11px] dark:border-white/10 dark:bg-white/5">
                            <button
                              type="button"
                              onClick={() => setPainel1Mode('original')}
                              className={`inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-0.5 font-semibold transition ${
                                painel1Mode === 'original'
                                  ? 'bg-indigo-600 text-white dark:bg-indigo-500'
                                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                              }`}
                            >
                              <Eye className="h-3 w-3" />
                              <span>Original</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setPainel1Mode('ocr')}
                              className={`cursor-pointer rounded-md px-2 py-0.5 font-semibold transition ${
                                painel1Mode === 'ocr'
                                  ? 'bg-indigo-600 text-white dark:bg-indigo-500'
                                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                              }`}
                            >
                              OCR (apoio)
                            </button>
                          </div>
                          <button
                            type="button"
                            title={studioFocus === 'painel1' ? 'Restaurar painéis' : 'Expandir Painel 1'}
                            onClick={() =>
                              setStudioFocus((prev) => (prev === 'painel1' ? 'split3' : 'painel1'))
                            }
                            className="cursor-pointer rounded-md border border-slate-200 bg-white p-1 text-slate-600 hover:bg-slate-100 dark:border-white/10 dark:bg-white/5 dark:text-slate-300 dark:hover:bg-white/10"
                          >
                            {studioFocus === 'painel1' ? (
                              <Minimize2 className="h-3.5 w-3.5" />
                            ) : (
                              <Maximize2 className="h-3.5 w-3.5" />
                            )}
                          </button>
                        </div>
                      </div>

                      {/* Seletor de arquivos do protocolo */}
                      <div className="flex gap-1.5 overflow-x-auto pb-0.5">
                        {dossie.documentos.map((doc) => {
                          const active = selectedDocId === doc.id;
                          return (
                            <button
                              key={doc.id}
                              type="button"
                              title={doc.nomeArquivo || doc.caminhoArquivo || `Doc #${doc.id}`}
                              onClick={() => selecionarDocumento(doc)}
                              className={`max-w-[230px] shrink-0 cursor-pointer truncate rounded-md border px-2 py-1 text-[11px] font-semibold transition ${
                                active
                                  ? 'border-indigo-500 bg-indigo-50 text-indigo-800 dark:bg-indigo-500/20 dark:text-indigo-200'
                                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-white/10 dark:bg-white/5 dark:text-slate-300'
                              }`}
                            >
                              {doc.isTitulo ? '★ ' : ''}
                              {doc.nomeArquivo || `Doc #${doc.id}`}
                              {doc.qtdPaginasOcr > 0 ? ` (${doc.qtdPaginasOcr}p)` : ''}
                            </button>
                          );
                        })}
                      </div>

                      {painel1Mode === 'original' && selectedDoc && (
                        <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px]">
                          <div className="flex min-w-0 items-center gap-1.5">
                            <span
                              title={selectedDoc.caminhoArquivo || selectedDoc.nomeArquivo || ''}
                              className="max-w-[180px] truncate font-mono text-slate-600 dark:text-slate-300"
                            >
                              {docOriginal ? formatFileSize(docOriginal.size) : 'SRVFILES'}
                            </span>
                            {docOriginal?.kind === 'ken_tif' && docOriginal.pages.length > 0 && (
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  disabled={docOriginalPageIdx <= 0}
                                  onClick={() => setDocOriginalPageIdx((p) => Math.max(0, p - 1))}
                                  className="cursor-pointer rounded border border-slate-200 bg-white px-1.5 py-0.5 disabled:opacity-40 dark:border-white/10 dark:bg-white/5 dark:text-white"
                                >
                                  ◀
                                </button>
                                <span className="font-mono text-slate-700 dark:text-slate-300">
                                  {docOriginalPageIdx + 1}/{docOriginal.pages.length}
                                </span>
                                <button
                                  type="button"
                                  disabled={docOriginalPageIdx >= docOriginal.pages.length - 1}
                                  onClick={() =>
                                    setDocOriginalPageIdx((p) =>
                                      Math.min(docOriginal.pages.length - 1, p + 1),
                                    )
                                  }
                                  className="cursor-pointer rounded border border-slate-200 bg-white px-1.5 py-0.5 disabled:opacity-40 dark:border-white/10 dark:bg-white/5 dark:text-white"
                                >
                                  ▶
                                </button>
                              </div>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-1">
                            {(docOriginal?.kind === 'ken_tif' || docOriginal?.kind === 'image') && (
                              <>
                                <button
                                  type="button"
                                  title="Diminuir zoom"
                                  onClick={() => setDocOriginalZoom((z) => Math.max(60, z - 15))}
                                  className="cursor-pointer rounded border border-slate-200 bg-white p-1 dark:border-white/10 dark:bg-white/5 dark:text-white"
                                >
                                  <ZoomOut className="h-3 w-3" />
                                </button>
                                <span className="w-9 text-center font-mono text-slate-700 dark:text-slate-300">
                                  {docOriginalZoom}%
                                </span>
                                <button
                                  type="button"
                                  title="Aumentar zoom"
                                  onClick={() => setDocOriginalZoom((z) => Math.min(220, z + 15))}
                                  className="cursor-pointer rounded border border-slate-200 bg-white p-1 dark:border-white/10 dark:bg-white/5 dark:text-white"
                                >
                                  <ZoomIn className="h-3 w-3" />
                                </button>
                                <button
                                  type="button"
                                  title="Girar 90°"
                                  onClick={() => setDocOriginalRotation((r) => (r + 90) % 360)}
                                  className="cursor-pointer rounded border border-slate-200 bg-white p-1 dark:border-white/10 dark:bg-white/5 dark:text-white"
                                >
                                  <RotateCw className="h-3 w-3" />
                                </button>
                                <button
                                  type="button"
                                  title="Alternar contraste negativo"
                                  onClick={() => setDocOriginalNegative((n) => !n)}
                                  className={`cursor-pointer rounded border p-1 ${
                                    docOriginalNegative
                                      ? 'border-indigo-500 bg-indigo-50 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-200'
                                      : 'border-slate-200 bg-white text-slate-600 dark:border-white/10 dark:bg-white/5 dark:text-slate-300'
                                  }`}
                                >
                                  <Contrast className="h-3 w-3" />
                                </button>
                              </>
                            )}
                            {(docOriginal?.kind === 'pdf' || docOriginal?.kind === 'image') && (
                              <a
                                href={docOriginal.blobUrl}
                                target="_blank"
                                rel="noreferrer"
                                title="Abrir original em nova aba"
                                className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-1.5 py-0.5 font-semibold text-slate-700 hover:bg-slate-100 dark:border-white/10 dark:bg-white/5 dark:text-slate-200"
                              >
                                <ExternalLink className="h-3 w-3" />
                                <span>Nova aba</span>
                              </a>
                            )}
                            <button
                              type="button"
                              disabled={downloadingDoc}
                              onClick={() => void baixarDocOriginalAtual()}
                              title="Baixar arquivo original"
                              className="inline-flex cursor-pointer items-center gap-1 rounded border border-slate-200 bg-white px-1.5 py-0.5 font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-white/10 dark:bg-white/5 dark:text-slate-200"
                            >
                              {downloadingDoc ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : (
                                <Download className="h-3 w-3" />
                              )}
                              <span>Baixar</span>
                            </button>
                            <button
                              type="button"
                              disabled={loadingDocOriginal}
                              onClick={() => void carregarDocumentoOriginal(selectedDoc, true)}
                              title="Recarregar original do SRVFILES"
                              className="cursor-pointer rounded border border-slate-200 bg-white p-1 text-slate-600 hover:bg-slate-100 disabled:opacity-50 dark:border-white/10 dark:bg-white/5 dark:text-slate-300"
                            >
                              <RefreshCw
                                className={`h-3 w-3 ${loadingDocOriginal ? 'animate-spin' : ''}`}
                              />
                            </button>
                          </div>
                        </div>
                      )}

                      {painel1Mode === 'ocr' && (
                        <>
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
                        </>
                      )}
                    </div>

                    {/* Corpo do Painel 1 */}
                    {painel1Mode === 'original' ? (
                      <div className="relative flex flex-1 flex-col overflow-auto bg-slate-100 dark:bg-slate-950">
                        {loadingDocOriginal ? (
                          <div className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center text-xs text-slate-600 dark:text-slate-300">
                            <Loader2 className="h-5 w-5 animate-spin text-indigo-600 dark:text-indigo-400" />
                            <span>Carregando documento original via SRVFILES...</span>
                            {progressoDocOriginal && progressoDocOriginal.total > 0 && (
                              <div className="w-48 space-y-1">
                                <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-white/10">
                                  <div
                                    className="h-full bg-indigo-600 transition-all dark:bg-indigo-500"
                                    style={{
                                      width: `${Math.min(
                                        100,
                                        Math.round(
                                          (progressoDocOriginal.recebido /
                                            progressoDocOriginal.total) *
                                            100,
                                        ),
                                      )}%`,
                                    }}
                                  />
                                </div>
                                <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                                  {formatFileSize(progressoDocOriginal.recebido)} /{' '}
                                  {formatFileSize(progressoDocOriginal.total)}
                                </div>
                              </div>
                            )}
                          </div>
                        ) : erroDocOriginal ? (
                          <div className="m-4 space-y-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
                            <div className="flex items-start gap-2">
                              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                              <div>
                                <div className="font-bold">Não foi possível exibir o original</div>
                                <p className="mt-1">{erroDocOriginal}</p>
                              </div>
                            </div>
                            <div className="flex flex-wrap gap-2">
                              {selectedDoc && (
                                <button
                                  type="button"
                                  onClick={() => void carregarDocumentoOriginal(selectedDoc, true)}
                                  className="cursor-pointer rounded-lg border border-amber-400 bg-white px-3 py-1.5 font-semibold text-amber-900 hover:bg-amber-100 dark:border-amber-500/40 dark:bg-white/10 dark:text-amber-100"
                                >
                                  Tentar novamente
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => setPainel1Mode('ocr')}
                                className="cursor-pointer rounded-lg bg-indigo-600 px-3 py-1.5 font-semibold text-white hover:bg-indigo-700"
                              >
                                Ver texto OCR indexado
                              </button>
                            </div>
                          </div>
                        ) : !docOriginal ? (
                          <div className="flex flex-1 items-center justify-center p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                            Selecione um arquivo do protocolo acima para abrir o documento original.
                          </div>
                        ) : docOriginal.kind === 'pdf' ? (
                          <iframe
                            src={construirUrlIframePdf(docOriginal.blobUrl)}
                            className="h-full min-h-[480px] w-full flex-1 border-0 bg-white"
                            title={docOriginal.fileName}
                          />
                        ) : docOriginal.kind === 'ken_tif' ? (
                          <div className="flex flex-1 items-start justify-center overflow-auto p-3">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={docOriginal.pages[docOriginalPageIdx]}
                              alt={`${docOriginal.fileName} — página ${docOriginalPageIdx + 1}`}
                              style={{
                                width: `${docOriginalZoom}%`,
                                maxWidth: docOriginalZoom > 100 ? 'none' : '100%',
                                transform: `rotate(${docOriginalRotation}deg)`,
                              }}
                              className={`rounded border border-slate-300 bg-white shadow-md transition-transform ${
                                docOriginalNegative ? 'invert' : ''
                              }`}
                            />
                          </div>
                        ) : docOriginal.kind === 'image' ? (
                          <div className="flex flex-1 items-start justify-center overflow-auto p-3">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={docOriginal.blobUrl}
                              alt={docOriginal.fileName}
                              style={{
                                width: `${docOriginalZoom}%`,
                                maxWidth: docOriginalZoom > 100 ? 'none' : '100%',
                                transform: `rotate(${docOriginalRotation}deg)`,
                              }}
                              className={`rounded border border-slate-300 bg-white shadow-md transition-transform ${
                                docOriginalNegative ? 'invert' : ''
                              }`}
                            />
                          </div>
                        ) : (
                          <div className="flex-1 overflow-auto p-4">
                            <div
                              className="mx-auto max-w-3xl rounded-xl border border-slate-300 bg-white p-6 text-xs leading-relaxed text-slate-900 shadow-sm"
                              dangerouslySetInnerHTML={{ __html: docOriginalSafeHtml }}
                            />
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="flex-1 space-y-2 overflow-auto p-3">
                        <div className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
                          Texto OCR do SiplanIA (apoio) — confira rasuras, assinaturas e carimbos na aba <strong>Original</strong>.
                        </div>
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
                    )}
                  </div>
                )}

                {/* PAINEL 2: MATRÍCULA LV2 (.KEN REAL + GÊMEO/ÔNUS DE APOIO) */}
                {studioFocus !== 'painel1' && studioFocus !== 'painel3' && (
                  <div
                    className={`flex h-[calc(100vh-290px)] min-h-[580px] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm ${painel2ColSpan} dark:border-white/10 dark:bg-[#0B1020]`}
                  >
                    <div className="space-y-2 border-b border-slate-200 bg-slate-50 p-3 dark:border-white/10 dark:bg-white/[0.03]">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-900 dark:text-white">
                          Painel 2 · Matrícula LV2 (.KEN)
                        </span>
                        <div className="flex items-center gap-1.5">
                          <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-[11px] dark:border-white/10 dark:bg-white/5">
                            <button
                              type="button"
                              onClick={() => setPainel2Mode('ken')}
                              className={`cursor-pointer rounded-md px-2 py-0.5 font-semibold transition ${
                                painel2Mode === 'ken'
                                  ? 'bg-indigo-600 text-white dark:bg-indigo-500'
                                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                              }`}
                            >
                              Imagem .KEN
                            </button>
                            <button
                              type="button"
                              onClick={() => setPainel2Mode('gemeo')}
                              className={`cursor-pointer rounded-md px-2 py-0.5 font-semibold transition ${
                                painel2Mode === 'gemeo'
                                  ? 'bg-indigo-600 text-white dark:bg-indigo-500'
                                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                              }`}
                            >
                              Gêmeo &amp; Ônus{totalIndispAtivas > 0 ? ` (${totalIndispAtivas})` : ''}
                            </button>
                          </div>
                          <button
                            type="button"
                            title={studioFocus === 'painel2' ? 'Restaurar painéis' : 'Expandir Painel 2'}
                            onClick={() =>
                              setStudioFocus((prev) => (prev === 'painel2' ? 'split3' : 'painel2'))
                            }
                            className="cursor-pointer rounded-md border border-slate-200 bg-white p-1 text-slate-600 hover:bg-slate-100 dark:border-white/10 dark:bg-white/5 dark:text-slate-300 dark:hover:bg-white/10"
                          >
                            {studioFocus === 'painel2' ? (
                              <Minimize2 className="h-3.5 w-3.5" />
                            ) : (
                              <Maximize2 className="h-3.5 w-3.5" />
                            )}
                          </button>
                        </div>
                      </div>

                      {/* Seletor de matrículas vinculadas + abertura manual rápida */}
                      <div className="flex flex-wrap items-center gap-1.5">
                        {dossie.matriculas.map((mat) => {
                          const active = selectedMatriculaNum === mat.numeroMatricula;
                          const origMeta = matriculaOrigemMeta(mat.origem);
                          return (
                            <button
                              key={mat.numeroMatricula}
                              type="button"
                              title={origMeta.tooltip}
                              onClick={() => void carregarMatriculaKen(mat.numeroMatricula, false)}
                              className={`inline-flex cursor-pointer items-center gap-1 rounded-md border px-2 py-0.5 font-mono text-[11px] font-semibold transition ${
                                active
                                  ? 'border-indigo-500 bg-indigo-50 text-indigo-800 dark:bg-indigo-500/20 dark:text-indigo-200'
                                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-white/10 dark:bg-white/5 dark:text-slate-300'
                              }`}
                            >
                              <span>Mat. {mat.numeroMatricula}</span>
                              {origMeta.badge && (
                                <span className="rounded bg-emerald-100 px-1 py-0.2 font-sans text-[9px] font-bold uppercase tracking-wide text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300">
                                  {origMeta.badge}
                                </span>
                              )}
                            </button>
                          );
                        })}
                        <form
                          className="flex flex-1 items-center gap-1"
                          onSubmit={(e) => {
                            e.preventDefault();
                            void carregarMatriculaKen(manualMatriculaInput, false);
                          }}
                        >
                          <input
                            type="text"
                            value={manualMatriculaInput}
                            onChange={(e) => setManualMatriculaInput(e.target.value)}
                            placeholder="Abrir LV2 (ex: 266433)..."
                            className="min-w-[130px] flex-1 rounded-md border border-slate-200 bg-white px-2 py-1 font-mono text-[11px] text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none dark:border-white/10 dark:bg-white/5 dark:text-white dark:placeholder:text-slate-500"
                          />
                          <button
                            type="submit"
                            className="shrink-0 cursor-pointer rounded-md border border-indigo-200 bg-indigo-50 px-2 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-600 hover:text-white dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-200"
                          >
                            Abrir .KEN
                          </button>
                        </form>
                      </div>

                      {painel2Mode === 'ken' && selectedMatriculaNum && (
                        <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px]">
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              disabled={!kenOriginal || kenPageIdx <= 0}
                              onClick={() => setKenPageIdx((p) => Math.max(0, p - 1))}
                              className="cursor-pointer rounded border border-slate-200 bg-white px-1.5 py-0.5 disabled:opacity-40 dark:border-white/10 dark:bg-white/5 dark:text-white"
                            >
                              ◀
                            </button>
                            <span className="font-mono text-slate-700 dark:text-slate-300">
                              {kenOriginal
                                ? `${getFichaRotulo(kenPageIdx).descricao} · ${kenPageIdx + 1}/${kenOriginal.pages.length}`
                                : `Mat. ${selectedMatriculaNum}`}
                            </span>
                            <button
                              type="button"
                              disabled={!kenOriginal || kenPageIdx >= kenOriginal.pages.length - 1}
                              onClick={() =>
                                setKenPageIdx((p) =>
                                  kenOriginal ? Math.min(kenOriginal.pages.length - 1, p + 1) : 0,
                                )
                              }
                              className="cursor-pointer rounded border border-slate-200 bg-white px-1.5 py-0.5 disabled:opacity-40 dark:border-white/10 dark:bg-white/5 dark:text-white"
                            >
                              ▶
                            </button>
                            {loadingMoreKen && (
                              <span className="inline-flex items-center gap-1 text-[10px] text-indigo-600 dark:text-indigo-300">
                                <Loader2 className="h-3 w-3 animate-spin" />
                                +fichas
                              </span>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-1">
                            <button
                              type="button"
                              title="Diminuir zoom"
                              onClick={() => setKenZoom((z) => Math.max(60, z - 15))}
                              className="cursor-pointer rounded border border-slate-200 bg-white p-1 dark:border-white/10 dark:bg-white/5 dark:text-white"
                            >
                              <ZoomOut className="h-3 w-3" />
                            </button>
                            <span className="w-9 text-center font-mono text-slate-700 dark:text-slate-300">
                              {kenZoom}%
                            </span>
                            <button
                              type="button"
                              title="Aumentar zoom"
                              onClick={() => setKenZoom((z) => Math.min(220, z + 15))}
                              className="cursor-pointer rounded border border-slate-200 bg-white p-1 dark:border-white/10 dark:bg-white/5 dark:text-white"
                            >
                              <ZoomIn className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              title="Girar 90°"
                              onClick={() => setKenRotation((r) => (r + 90) % 360)}
                              className="cursor-pointer rounded border border-slate-200 bg-white p-1 dark:border-white/10 dark:bg-white/5 dark:text-white"
                            >
                              <RotateCw className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              title="Alternar contraste negativo"
                              onClick={() => setKenNegative((n) => !n)}
                              className={`cursor-pointer rounded border p-1 ${
                                kenNegative
                                  ? 'border-indigo-500 bg-indigo-50 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-200'
                                  : 'border-slate-200 bg-white text-slate-600 dark:border-white/10 dark:bg-white/5 dark:text-slate-300'
                              }`}
                            >
                              <Contrast className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setKenViewAll((v) => !v)}
                              className={`cursor-pointer rounded border px-1.5 py-0.5 font-semibold ${
                                kenViewAll
                                  ? 'border-indigo-500 bg-indigo-50 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-200'
                                  : 'border-slate-200 bg-white text-slate-600 dark:border-white/10 dark:bg-white/5 dark:text-slate-300'
                              }`}
                            >
                              {kenViewAll ? '1 ficha' : 'Todas'}
                            </button>
                            <button
                              type="button"
                              disabled={downloadingKen}
                              onClick={() => void baixarKenAtual()}
                              title="Baixar arquivo .KEN original"
                              className="cursor-pointer rounded border border-slate-200 bg-white p-1 text-slate-600 hover:bg-slate-100 disabled:opacity-50 dark:border-white/10 dark:bg-white/5 dark:text-slate-300"
                            >
                              {downloadingKen ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : (
                                <Download className="h-3 w-3" />
                              )}
                            </button>
                            <Link
                              href={`/gestao-documental/visualizador?matricula=${encodeURIComponent(
                                selectedMatriculaNum,
                              )}`}
                              title="Abrir no Visualizador completo"
                              className="inline-flex items-center gap-0.5 rounded border border-indigo-200 bg-indigo-50 px-1.5 py-0.5 font-semibold text-indigo-700 hover:bg-indigo-100 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-200"
                            >
                              <span>Visualizador</span>
                              <ExternalLink className="h-3 w-3" />
                            </Link>
                          </div>
                        </div>
                      )}

                      {painel2Mode === 'gemeo' && (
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
                      )}
                    </div>

                    {/* Corpo do Painel 2 */}
                    {painel2Mode === 'ken' ? (
                      <div className="flex-1 overflow-auto bg-slate-100 p-3 dark:bg-slate-950">
                        {loadingKen ? (
                          <div className="flex h-full flex-col items-center justify-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                            <Loader2 className="h-5 w-5 animate-spin text-indigo-600 dark:text-indigo-400" />
                            <span>Decodificando matrícula {selectedMatriculaNum} (.KEN) no SRVFILES...</span>
                          </div>
                        ) : erroKen ? (
                          <div className="space-y-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
                            <div className="flex items-start gap-2">
                              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                              <div>
                                <div className="font-bold">Não foi possível exibir a imagem .KEN</div>
                                <p className="mt-1">{erroKen}</p>
                              </div>
                            </div>
                            {selectedMatriculaNum && (
                              <button
                                type="button"
                                onClick={() => void carregarMatriculaKen(selectedMatriculaNum, true)}
                                className="cursor-pointer rounded-lg border border-amber-400 bg-white px-3 py-1.5 font-semibold text-amber-900 hover:bg-amber-100 dark:border-amber-500/40 dark:bg-white/10 dark:text-amber-100"
                              >
                                Tentar novamente
                              </button>
                            )}
                          </div>
                        ) : !kenOriginal ? (
                          <div className="flex h-full flex-col items-center justify-center gap-2 px-4 text-center text-xs text-slate-500 dark:text-slate-400">
                            <FileText className="h-8 w-8 text-slate-300 dark:text-slate-600" />
                            <p>
                              {dossie.matriculas.length === 0
                                ? 'Nenhuma matrícula vinculada automaticamente pelo robô. Digite o número acima (ex.: 266433) para abrir a imagem .KEN original.'
                                : 'Selecione uma matrícula acima para exibir as fichas originais (.KEN).'}
                            </p>
                          </div>
                        ) : kenViewAll ? (
                          <div className="flex flex-col items-center gap-4">
                            {kenOriginal.pages.map((src, idx) => (
                              <div key={idx} className="w-full space-y-1 text-center">
                                <div className="font-mono text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                                  {getFichaRotulo(idx).descricao}
                                </div>
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                  src={src}
                                  alt={`Matrícula ${selectedMatriculaNum} — ${getFichaRotulo(idx).descricao}`}
                                  style={{
                                    width: `${kenZoom}%`,
                                    maxWidth: kenZoom > 100 ? 'none' : '100%',
                                    transform: `rotate(${kenRotation}deg)`,
                                  }}
                                  className={`mx-auto rounded border border-slate-300 bg-white shadow-md ${
                                    kenNegative ? 'invert' : ''
                                  }`}
                                />
                              </div>
                            ))}
                          </div>
                        ) : (
                          <div className="flex items-start justify-center">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={kenOriginal.pages[kenPageIdx]}
                              alt={`Matrícula ${selectedMatriculaNum} — ${getFichaRotulo(kenPageIdx).descricao}`}
                              style={{
                                width: `${kenZoom}%`,
                                maxWidth: kenZoom > 100 ? 'none' : '100%',
                                transform: `rotate(${kenRotation}deg)`,
                              }}
                              className={`rounded border border-slate-300 bg-white shadow-md transition-transform ${
                                kenNegative ? 'invert' : ''
                              }`}
                            />
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="flex-1 space-y-3 overflow-auto p-3 text-xs">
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
                                  <button
                                    type="button"
                                    onClick={() => void carregarMatriculaKen(mat.numeroMatricula, false)}
                                    className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-2 py-1 text-[11px] font-semibold text-indigo-800 hover:bg-indigo-100 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-200"
                                  >
                                    <Eye className="h-3 w-3" />
                                    <span>Ver .KEN</span>
                                  </button>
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
                                    {mat.titulares.map((t, i) => {
                                      const docPrincipal = formatarDocumentoPessoa(
                                        t.tipoDocumento,
                                        t.documento,
                                      );
                                      const docPrincipalDig = String(t.documento || '').replace(
                                        /\D+/g,
                                        '',
                                      );
                                      const docsSecundarios = (t.documentos || [])
                                        .filter((d) => {
                                          if (!d?.numero) return false;
                                          const dDig = d.numero.replace(/\D+/g, '');
                                          return dDig && dDig !== docPrincipalDig;
                                        })
                                        .map((d) => formatarDocumentoPessoa(d.tipo, d.numero))
                                        .filter((s): s is string => Boolean(s));
                                      return (
                                        <div
                                          key={i}
                                          className="rounded border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-700 dark:border-white/10 dark:bg-white/5 dark:text-slate-300"
                                        >
                                          <div>
                                            <span className="font-medium text-slate-900 dark:text-slate-100">
                                              {t.nome || 'Sem nome'}
                                            </span>
                                            {docPrincipal && (
                                              <>
                                                {' · '}
                                                <span className="font-mono text-[10.5px] text-slate-700 dark:text-slate-200">
                                                  {docPrincipal}
                                                </span>
                                              </>
                                            )}
                                            {' · '}
                                            <span>{t.percentual || '—'}</span>
                                          </div>
                                          {docsSecundarios.length > 0 && (
                                            <div className="mt-0.5 font-mono text-[10px] text-slate-500 dark:text-slate-400">
                                              {docsSecundarios.join(' · ')}
                                            </div>
                                          )}
                                        </div>
                                      );
                                    })}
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
                    )}
                  </div>
                )}

                {/* PAINEL DIREITO: PARTES, CONTRADITÓRIO & ANÁLISE IA */}
                {showCopilot && (
                  <div
                    className={`flex h-[calc(100vh-290px)] min-h-[580px] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm ${painel3ColSpan} dark:border-white/10 dark:bg-[#0B1020]`}
                  >
                    <div className="space-y-2 border-b border-slate-200 bg-slate-50 p-3 dark:border-white/10 dark:bg-white/[0.03]">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-xs font-bold text-slate-900 dark:text-white">
                          Painel 3 · Partes &amp; Análise IA
                        </span>
                        <button
                          type="button"
                          title={studioFocus === 'painel3' ? 'Restaurar painéis' : 'Expandir Painel 3'}
                          onClick={() =>
                            setStudioFocus((prev) => (prev === 'painel3' ? 'split3' : 'painel3'))
                          }
                          className="shrink-0 cursor-pointer rounded-md border border-slate-200 bg-white p-1 text-slate-600 hover:bg-slate-100 dark:border-white/10 dark:bg-white/5 dark:text-slate-300 dark:hover:bg-white/10"
                        >
                          {studioFocus === 'painel3' ? (
                            <Minimize2 className="h-3.5 w-3.5" />
                          ) : (
                            <Maximize2 className="h-3.5 w-3.5" />
                          )}
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => setCopilotTab('validacao')}
                        className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-[11px] font-bold transition ${
                          copilotTab === 'validacao'
                            ? 'border-indigo-600 bg-indigo-600 text-white shadow-sm dark:border-indigo-500 dark:bg-indigo-500'
                            : 'border-indigo-200 bg-indigo-50/80 text-indigo-800 hover:bg-indigo-100 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-200 dark:hover:bg-indigo-500/25'
                        }`}
                      >
                        <span className="inline-flex items-center gap-1.5">
                          <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                          <span>Validação Final Rápida</span>
                        </span>
                        <span className="inline-flex items-center gap-1">
                          {(validacaoRapida.jaFinalizado || validacaoRapida.podeAprovarWebri) && (
                            <span
                              className={`h-2 w-2 rounded-full ${
                                copilotTab === 'validacao' ? 'bg-emerald-300' : 'bg-emerald-500'
                              }`}
                            />
                          )}
                          <span
                            className={`rounded-full px-1.5 py-0.5 font-mono text-[9.5px] font-bold leading-none tabular-nums ${
                              copilotTab === 'validacao'
                                ? 'bg-indigo-500/80 text-white'
                                : 'bg-white/90 text-indigo-700 dark:bg-black/20 dark:text-indigo-200'
                            }`}
                          >
                            {validacaoRapida.passosConcluidos}/3
                          </span>
                        </span>
                      </button>

                      <div
                        className={
                          studioFocus === 'painel3'
                            ? 'flex flex-wrap gap-1.5'
                            : 'grid grid-cols-3 gap-1'
                        }
                      >
                        {(
                          [
                            {
                              id: 'contraditorio',
                              label: 'Contrad.',
                              count: extratoContraditorio?.partes.length ?? 0,
                            },
                            {
                              id: 'dossie',
                              label: 'Dossiê',
                              count: anotacoes.length,
                            },
                            {
                              id: 'exame',
                              label: 'Exame IA',
                              count: dossie.exameMaisRecente?.perguntas.length ?? 0,
                            },
                            {
                              id: 'atos',
                              label: 'Atos/Aprovação',
                              count: dossie.atos.length,
                            },
                            {
                              id: 'avisos',
                              label: 'VVR/Log',
                              count:
                                Math.max(
                                  0,
                                  dossie.pendencias.length -
                                    (diagnosticoAtosRobo?.totalSupridos ?? 0) -
                                    (diagnosticoVvr?.suprido ? diagnosticoVvr.qtdPendenciasErroVvr : 0),
                                ) +
                                dossie.vvrResultados.length +
                                exportacoes.length,
                            },
                            {
                              id: 'nota',
                              label: 'Nota Dev.',
                              count: exigenciasDraft.length,
                            },
                          ] as const
                        ).map((ct) => {
                          const active = copilotTab === ct.id;
                          const isDisabled = ct.id === 'nota' && notaDevDesabilitada;
                          return (
                            <button
                              key={ct.id}
                              type="button"
                              disabled={isDisabled}
                              title={
                                isDisabled
                                  ? 'Indisponível para prenotações aptas ou aprovadas para registro'
                                  : undefined
                              }
                              onClick={() => {
                                if (!isDisabled) setCopilotTab(ct.id);
                              }}
                              className={`inline-flex items-center justify-center gap-1 rounded-md border px-1.5 py-1 text-[10.5px] font-semibold transition ${
                                isDisabled
                                  ? 'cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400 opacity-60 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-500'
                                  : active
                                    ? 'cursor-pointer border-indigo-600 bg-indigo-600 text-white dark:border-indigo-500 dark:bg-indigo-500'
                                    : 'cursor-pointer border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-white/10 dark:bg-white/5 dark:text-slate-300 dark:hover:bg-white/10'
                              }`}
                            >
                              <span className="truncate">{ct.label}</span>
                              {ct.id === 'contraditorio' && contraditorioWebri?.semaforo === 'VERMELHO' && (
                                <span
                                  title="Alerta crítico ao vivo no WebRI"
                                  className="h-2 w-2 shrink-0 rounded-full bg-rose-500"
                                />
                              )}
                              {ct.id === 'contraditorio' && contraditorioWebri?.semaforo === 'AMARELO' && (
                                <span
                                  title="Atenção ao vivo no WebRI"
                                  className="h-2 w-2 shrink-0 rounded-full bg-amber-400"
                                />
                              )}
                              {ct.count > 0 && (
                                <span
                                  className={`shrink-0 rounded-full px-1 py-0.5 font-mono text-[9.5px] font-bold leading-none tabular-nums ${
                                    active
                                      ? 'bg-indigo-500/80 text-white'
                                      : 'bg-slate-200/80 text-slate-700 dark:bg-white/10 dark:text-slate-300'
                                  }`}
                                >
                                  {ct.count}
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="flex-1 space-y-3 overflow-auto p-3 text-xs">
                    {copilotTab === 'validacao' && (
                      <div className="space-y-2.5">
                        {/* Card Situação do Protocolo (consolida os indicadores removidos da Fila) */}
                        {(() => {
                          const filaItemAtual =
                            fila.find((f) => f.id === dossie.processo.id) ?? null;
                          const protoKeyAtual = String(
                            dossie.processo.numeroProtocoloExterno ||
                              dossie.processo.protocoloLocal ||
                              '',
                          ).replace(/\D+/g, '');
                          const wfAtual = protoKeyAtual
                            ? webriWorkflowPorProtocolo[protoKeyAtual]
                            : undefined;
                          const wfSituacaoFallback =
                            !wfAtual && dossie.processo.webriResumo?.situacao
                              ? dossie.processo.webriResumo.situacao
                              : null;
                          const pqAtual = preQualPorProcesso[dossie.processo.id] ?? null;
                          const bucketRoboAtual = classifyRoboStatus(dossie.processo.roboStatus);
                          const metaRoboAtual = roboStatusMeta(bucketRoboAtual);
                          const falhaRoboAtual =
                            bucketRoboAtual === 'erro'
                              ? formatarResumoFalhaRobo(filaItemAtual?.roboFalha)
                              : null;
                          const contingenciaAtual =
                            bucketRoboAtual === 'erro' && filaItemAtual
                              ? avaliarContingenciaErroRoboSiplanIa(filaItemAtual)
                              : null;
                          const statusDossieAtual = dossieFiorix
                            ? statusCanonicoMeta(dossieFiorix.statusCanonico)
                            : null;
                          const vereditoEfetivoAtual =
                            preAnalise?.veredito ??
                            resolverVereditoEfetivoFila(pqAtual, dossie.processo);
                          const pqMetaAtual = vereditoEfetivoAtual
                            ? preQualificacaoVereditoMeta(vereditoEfetivoAtual)
                            : null;
                          const pqDesatualizada = pqAtual
                            ? isPreQualificacaoDesatualizada(
                                pqAtual,
                                dossie.processo.roboAtualizadoEm,
                              )
                            : false;
                          const wfClassAtual = wfAtual
                            ? wfAtual.faseCodigo === 'AGUARDANDO_PAGAMENTO'
                              ? 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-200'
                              : wfAtual.faseCodigo === 'DEPOSITO_COBERTO' ||
                                  wfAtual.faseCodigo === 'REGISTRADO' ||
                                  wfAtual.faseCodigo === 'QUALIFICADO'
                                ? 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-200'
                                : wfAtual.faseCodigo === 'DEVOLVIDO'
                                  ? 'border-orange-300 bg-orange-50 text-orange-900 dark:border-orange-500/40 dark:bg-orange-500/15 dark:text-orange-200'
                                  : wfAtual.faseCodigo === 'ENCERRADO_WEBRI'
                                    ? 'border-rose-300 bg-rose-50 text-rose-900 dark:border-rose-500/40 dark:bg-rose-500/15 dark:text-rose-200'
                                    : 'border-sky-300 bg-sky-50 text-sky-900 dark:border-sky-500/40 dark:bg-sky-500/15 dark:text-sky-200'
                            : 'border-slate-300 bg-slate-100 text-slate-700 dark:border-white/15 dark:bg-white/10 dark:text-slate-200';
                          const complLabelAtual =
                            wfAtual?.faseCodigo === 'AGUARDANDO_PAGAMENTO' &&
                            typeof wfAtual.valorComplementoPendente === 'number' &&
                            wfAtual.valorComplementoPendente > 0
                              ? ` · ${wfAtual.valorComplementoPendente.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}`
                              : '';

                          return (
                            <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/80 p-2.5 dark:border-white/10 dark:bg-white/[0.03]">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="text-[10.5px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                                  Situação do Protocolo
                                </span>
                                <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                                  {dossie.processo.roboAtualizadoEm
                                    ? `Leitura: ${formatDateTimeCompactBr(dossie.processo.roboAtualizadoEm)}`
                                    : 'Aguardando ciclo do robô'}
                                </span>
                              </div>

                              <div className="flex flex-wrap items-center gap-1.5">
                                {contingenciaAtual?.elegivel ? (
                                  <span
                                    title={contingenciaAtual.detalhe}
                                    className="inline-flex items-center gap-1 rounded-full border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold leading-none text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-200"
                                  >
                                    <CheckCircle2 className="h-3 w-3 shrink-0" />
                                    <span>Assumido pelo FIORIX</span>
                                  </span>
                                ) : (
                                  <span
                                    title={falhaRoboAtual?.tooltipText || metaRoboAtual.tooltip}
                                    className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold leading-none ${metaRoboAtual.pillClass}`}
                                  >
                                    <span className={`h-1.5 w-1.5 rounded-full ${metaRoboAtual.dotClass}`} />
                                    <span>{metaRoboAtual.label}</span>
                                  </span>
                                )}

                                {dossie.processo.temResumoEscritura && (
                                  <span
                                    title="Resumo de escritura extraído por IA"
                                    className="rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold leading-none text-indigo-800 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-200"
                                  >
                                    Resumo IA
                                  </span>
                                )}

                                {pqMetaAtual && (
                                  <span
                                    title={`${pqMetaAtual.tooltipBase}${pqAtual ? ` Fontes lidas: ${pqAtual.coberturaPct}%.` : ''}${pqDesatualizada ? ' (Robô atualizado após esta análise.)' : ''}`}
                                    className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold leading-none ${pqMetaAtual.badgeClass}`}
                                  >
                                    <span className={`h-1.5 w-1.5 rounded-full ${pqMetaAtual.dotClass}`} />
                                    <span>
                                      {pqMetaAtual.shortLabel}
                                      {pqAtual &&
                                      (vereditoEfetivoAtual === 'EXIGENCIAS_DETECTADAS' ||
                                        vereditoEfetivoAtual === 'BLOQUEIO_PRIORIDADE_OU_ONUS' ||
                                        vereditoEfetivoAtual === 'PENDENTE_CONFERENCIA_VISUAL') &&
                                      pqAtual.exigencias > 0
                                        ? ` · ${pqAtual.exigencias}`
                                        : vereditoEfetivoAtual === 'APTO_PARA_REVISAO' && pqAtual
                                          ? ` · ${pqAtual.coberturaPct}%`
                                          : ''}
                                      {pqDesatualizada ? ' ↻' : ''}
                                    </span>
                                  </span>
                                )}

                                {wfAtual ? (
                                  <span
                                    title={`Status real no WebRI (${wfAtual.origem === 'SRVSQL_AO_VIVO' ? 'SRVSQL ao vivo' : 'BI Tarefas'})${wfAtual.responsavel ? ` · Responsável: ${wfAtual.responsavel}` : ''}`}
                                    className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold leading-none ${wfClassAtual}`}
                                  >
                                    {wfAtual.faseLabel}
                                    {complLabelAtual}
                                  </span>
                                ) : wfSituacaoFallback ? (
                                  <span
                                    title="Situação registrada no WebRI"
                                    className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold leading-none ${wfClassAtual}`}
                                  >
                                    WebRI: {wfSituacaoFallback}
                                  </span>
                                ) : null}

                                {statusDossieAtual && (
                                  <span
                                    className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold leading-none ${statusDossieAtual.badgeClass}`}
                                  >
                                    {statusDossieAtual.shortLabel}
                                    {dossieFiorix?.qualificadorAtualNome
                                      ? ` · ${dossieFiorix.qualificadorAtualNome}`
                                      : ''}
                                  </span>
                                )}
                              </div>

                              {falhaRoboAtual && (
                                <details className="rounded-lg border border-rose-200 bg-rose-50/80 px-2.5 py-1.5 text-[10.5px] leading-snug text-rose-900 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200">
                                  <summary className="cursor-pointer font-semibold">
                                    {contingenciaAtual?.elegivel
                                      ? 'Robô SiplanIA expirou · ver detalhe'
                                      : `Falha no robô · Etapa: ${falhaRoboAtual.etapaLabel}`}
                                  </summary>
                                  <div className="mt-1 space-y-0.5 text-[10px]">
                                    <div className="font-semibold">
                                      Etapa: {falhaRoboAtual.etapaLabel}
                                    </div>
                                    <div>{falhaRoboAtual.mensagemCompleta}</div>
                                    {contingenciaAtual?.elegivel && (
                                      <div className="text-emerald-700 dark:text-emerald-300">
                                        OCR, Resumo e LV2 já disponíveis no FIORIX.
                                      </div>
                                    )}
                                  </div>
                                </details>
                              )}
                            </div>
                          );
                        })()}

                        {resumoOutrosAtosEditor && (
                          <div className="space-y-2 rounded-xl border border-amber-300 bg-amber-50/90 p-3 text-[11px] text-amber-950 shadow-sm dark:border-amber-500/35 dark:bg-amber-500/10 dark:text-amber-100">
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <div className="flex min-w-0 items-start gap-1.5 font-bold leading-snug">
                                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700 dark:text-amber-300" />
                                <span>{resumoOutrosAtosEditor.titulo}</span>
                              </div>
                              <span className="shrink-0 rounded-full border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-800 dark:border-emerald-500/35 dark:bg-emerald-500/15 dark:text-emerald-200">
                                Não impede a redação
                              </span>
                            </div>

                            <div className="flex flex-wrap gap-1.5">
                              {resumoOutrosAtosEditor.itens.map((oa) => (
                                <button
                                  key={oa.atoId}
                                  type="button"
                                  onClick={() =>
                                    void carregarMatriculaKen(String(oa.matricula), false)
                                  }
                                  title={`${oa.codigoAto}${oa.negocioNome ? ` · ${oa.negocioNome}` : ''}${oa.protocoloVinculado ? ` · Protocolo ${oa.protocoloVinculado}` : ' · Sem protocolo vinculado'}${oa.versao ? ` · Versão ${oa.versao}` : ''} (clique para abrir Mat. ${oa.matricula})`}
                                  className="inline-flex cursor-pointer flex-wrap items-center gap-1 rounded-md border border-amber-300/90 bg-white px-2 py-0.5 font-mono text-[10px] font-semibold text-amber-950 transition hover:border-indigo-400 hover:bg-indigo-50 dark:border-amber-500/35 dark:bg-slate-900/60 dark:text-amber-100 dark:hover:bg-indigo-500/20"
                                >
                                  <span>{oa.codigoAto}</span>
                                  <span className="font-sans font-normal opacity-80">
                                    · Mat. {oa.matricula}
                                    {oa.protocoloVinculado ? ` · Prot. ${oa.protocoloVinculado}` : ' · S/Prot.'}
                                    {oa.versao ? ` · v${oa.versao}` : ''}
                                  </span>
                                </button>
                              ))}
                            </div>

                            <div className="space-y-1 text-[10.5px] leading-relaxed">
                              <p>
                                <strong>Atenção:</strong>{' '}
                                {resumoOutrosAtosEditor.avisoJuridicoDestaque}
                              </p>
                              <p className="opacity-90">
                                {resumoOutrosAtosEditor.orientacaoJuridica}
                              </p>
                            </div>
                          </div>
                        )}

                        {/* Card de Recomendação & Pré-Análise */}
                        <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-3 shadow-sm dark:border-white/10 dark:bg-white/[0.03]">
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div className="space-y-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span
                                  className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                                    validacaoRapida.recomendacao === 'APROVAR_WEBRI'
                                      ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300'
                                      : validacaoRapida.recomendacao === 'EMITIR_NOTA'
                                        ? 'border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300'
                                        : validacaoRapida.recomendacao === 'CONFERENCIA_VISUAL'
                                          ? 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-200'
                                          : 'border-slate-300 bg-slate-100 text-slate-700 dark:border-white/15 dark:bg-white/10 dark:text-slate-300'
                                  }`}
                                >
                                  {validacaoRapida.recomendacaoLabel}
                                </span>
                                {preAnalise?.nivelConfianca && (
                                  <span
                                    title={
                                      preAnalise.nivelConfianca.motivosReducao.length > 0
                                        ? `Indica quantas fontes automáticas (título, matrícula LV2, WebRI e exame IA) foram lidas — não significa que o título está apto ou sem exigências. ${preAnalise.nivelConfianca.motivosReducao.join(' · ')}`
                                        : 'Indica quantas fontes automáticas (título, matrícula LV2, WebRI e exame IA) foram lidas — não significa que o título está apto ou sem exigências.'
                                    }
                                    className="rounded-full border border-slate-300 bg-slate-100 px-2 py-0.5 font-mono text-[9.5px] font-semibold text-slate-700 dark:border-white/15 dark:bg-white/[0.06] dark:text-slate-200"
                                  >
                                    {formatarSeloFontesLidas(preAnalise.nivelConfianca)}
                                  </span>
                                )}
                              </div>
                              <p className="text-[11px] leading-snug text-slate-600 dark:text-slate-300">
                                {validacaoRapida.recomendacaoDescricao}
                              </p>
                            </div>
                            <button
                              type="button"
                              disabled={loadingPreAnalise}
                              onClick={() => void executarPreAnalise()}
                              className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-[10.5px] font-semibold text-indigo-800 transition hover:bg-indigo-600 hover:text-white disabled:opacity-60 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-200"
                            >
                              {loadingPreAnalise ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : (
                                <Sparkles className="h-3 w-3" />
                              )}
                              <span>{preAnalise ? 'Reanalisar' : 'Executar Pré-Análise'}</span>
                            </button>
                          </div>

                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-white/10">
                            <div
                              className="h-full rounded-full bg-emerald-600 transition-all dark:bg-emerald-400"
                              style={{ width: `${validacaoRapida.percentualProgresso}%` }}
                            />
                          </div>

                          {erroPreAnalise && (
                            <div className="rounded-lg border border-rose-300 bg-rose-50 px-2 py-1 text-[10.5px] text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-200">
                              {erroPreAnalise}
                            </div>
                          )}

                          <div className="flex flex-wrap gap-1.5 text-[10px]">
                            <span className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-medium text-slate-700 dark:border-white/10 dark:bg-white/5 dark:text-slate-300">
                              Checklist: {validacaoRapida.metricas.checklistOk}/{validacaoRapida.metricas.checklistTotal} OK
                            </span>
                            {validacaoRapida.metricas.checklistImpeditivos > 0 && (
                              <span className="rounded border border-rose-200 bg-rose-50 px-1.5 py-0.5 font-semibold text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-200">
                                {validacaoRapida.metricas.checklistImpeditivos} impeditivo(s)
                              </span>
                            )}
                            <span className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-medium text-slate-700 dark:border-white/10 dark:bg-white/5 dark:text-slate-300">
                              Atos previstos: {validacaoRapida.metricas.atosPrevistos}
                            </span>
                            <span className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-medium text-slate-700 dark:border-white/10 dark:bg-white/5 dark:text-slate-300">
                              Exigências: {validacaoRapida.metricas.exigenciasAtivas}
                            </span>
                          </div>

                          {preAnalise && (
                            <div className="flex flex-wrap gap-1.5 pt-0.5">
                              {preAnalise.checklistSugerido.length > 0 && (
                                <button
                                  type="button"
                                  disabled={savingFiorix}
                                  onClick={() => void aplicarChecklistPreAnalise()}
                                  className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-2 py-1 text-[10px] font-semibold text-indigo-800 hover:bg-indigo-600 hover:text-white disabled:opacity-60 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-200"
                                >
                                  <ClipboardCheck className="h-3 w-3" />
                                  <span>Aplicar Checklist</span>
                                </button>
                              )}
                              {preAnalise.exigenciasSugeridas.length > 0 && (
                                <button
                                  type="button"
                                  onClick={aplicarExigenciasPreAnalise}
                                  className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-2 py-1 text-[10px] font-semibold text-amber-900 hover:bg-amber-600 hover:text-white dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-200"
                                >
                                  <Plus className="h-3 w-3" />
                                  <span>
                                    Carregar {preAnalise.exigenciasSugeridas.length} exigência(s)
                                  </span>
                                </button>
                              )}
                            </div>
                          )}

                          {(() => {
                            const divergenciasDisponibilidade = (
                              preAnalise?.divergencias ?? []
                            ).filter(
                              (d) =>
                                d.fator === 'DISPONIBILIDADE' && d.severidade === 'CRITICO',
                            );
                            const matriculasBloqueioReal = (
                              contraditorioWebri?.matriculas ?? []
                            ).filter((m) => m.bloqueioAtivo || m.encerrada);
                            const mostrarObservacaoPendencias =
                              preAnalise?.veredito === 'BLOQUEIO_PRIORIDADE_OU_ONUS' ||
                              divergenciasDisponibilidade.length > 0 ||
                              matriculasBloqueioReal.length > 0;
                            if (!mostrarObservacaoPendencias) return null;
                            const temBloqueioRealWebri = matriculasBloqueioReal.length > 0;
                            const itensResumo: string[] = [
                              ...matriculasBloqueioReal.map((m) =>
                                m.encerrada
                                  ? `Mat. ${m.matricula} encerrada no WebRI`
                                  : `Mat. ${m.matricula} com bloqueio ativo no WebRI`,
                              ),
                              ...divergenciasDisponibilidade
                                .map((d) => d.titulo)
                                .filter((t) => Boolean(t)),
                            ];
                            const itensUnicos = Array.from(new Set(itensResumo)).slice(0, 4);
                            return (
                              <div
                                className={`space-y-1.5 rounded-lg border p-2.5 text-[11px] ${
                                  temBloqueioRealWebri
                                    ? 'border-rose-300 bg-rose-50/80 text-rose-950 dark:border-rose-500/35 dark:bg-rose-500/10 dark:text-rose-100'
                                    : 'border-amber-300 bg-amber-50/80 text-amber-950 dark:border-amber-500/35 dark:bg-amber-500/10 dark:text-amber-100'
                                }`}
                              >
                                <div className="flex items-center gap-1.5 font-bold">
                                  {temBloqueioRealWebri ? (
                                    <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-rose-700 dark:text-rose-300" />
                                  ) : (
                                    <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-700 dark:text-amber-300" />
                                  )}
                                  <span>
                                    {temBloqueioRealWebri
                                      ? 'Observação de Pendências · Bloqueio/Encerramento real no WebRI'
                                      : 'Observação de Pendências (Prioridade, Ônus ou Disponibilidade)'}
                                  </span>
                                </div>
                                <p className="text-[10.5px] leading-snug opacity-90">
                                  Este protocolo possui pendência(s) sinalizada(s) para sua conferência técnica. Verifique na matrícula (.KEN) e no WebRI se há impedimento efetivo ao registro ou se trata de prioridade/exigência sanável.
                                </p>
                                {itensUnicos.length > 0 && (
                                  <ul className="list-disc space-y-0.5 pl-4 text-[10.5px] font-medium leading-snug">
                                    {itensUnicos.map((titulo, idx) => (
                                      <li key={`${idx}-${titulo}`}>{titulo}</li>
                                    ))}
                                  </ul>
                                )}
                                <div className="flex flex-wrap gap-1.5 pt-0.5">
                                  <button
                                    type="button"
                                    onClick={() => setCopilotTab('contraditorio')}
                                    className="cursor-pointer rounded-md border border-current/25 bg-white/70 px-2 py-0.5 text-[10px] font-semibold transition hover:bg-white dark:bg-white/10 dark:hover:bg-white/20"
                                  >
                                    Ver em Contrad.
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setCopilotTab('exame')}
                                    className="cursor-pointer rounded-md border border-current/25 bg-white/70 px-2 py-0.5 text-[10px] font-semibold transition hover:bg-white dark:bg-white/10 dark:hover:bg-white/20"
                                  >
                                    Ver em Exame IA
                                  </button>
                                </div>
                              </div>
                            );
                          })()}
                        </div>

                        {/* Iniciar ou assumir conferência se ainda não estiver atribuído */}
                        {(!dossieFiorix ||
                          dossieFiorix.statusCanonico === 'AGUARDANDO_QUALIFICACAO') && (
                          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-indigo-200 bg-indigo-50/80 p-2.5 dark:border-indigo-500/30 dark:bg-indigo-500/10">
                            <p className="text-[11px] font-medium text-indigo-900 dark:text-indigo-200">
                              {dossieFiorix
                                ? 'Protocolo liberado na fila. Assuma para registrar a decisão final.'
                                : 'Inicie o dossiê deste protocolo para salvar sua conferência e decisão.'}
                            </p>
                            <button
                              type="button"
                              disabled={savingFiorix}
                              onClick={() => void iniciarOuRetomarDossie()}
                              className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
                            >
                              {savingFiorix && <Loader2 className="h-3 w-3 animate-spin" />}
                              <ClipboardCheck className="h-3.5 w-3.5" />
                              <span>
                                {dossieFiorix ? 'Assumir conferência' : 'Iniciar qualificação'}
                              </span>
                            </button>
                          </div>
                        )}

                        {/* Passo 1 — Conferência visual PDF x .KEN */}
                        <div
                          className={`space-y-2 rounded-xl border p-3 ${
                            validacaoRapida.passos[0].status === 'OK'
                              ? 'border-emerald-200 bg-emerald-50/60 dark:border-emerald-500/30 dark:bg-emerald-500/10'
                              : validacaoRapida.passos[0].status === 'ALERTA'
                                ? 'border-amber-300 bg-amber-50/70 dark:border-amber-500/30 dark:bg-amber-500/10'
                                : 'border-slate-200 bg-white dark:border-white/10 dark:bg-white/[0.03]'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-start gap-2">
                              <span
                                className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10.5px] font-bold ${
                                  validacaoRapida.passos[0].concluido
                                    ? 'bg-emerald-600 text-white'
                                    : 'bg-slate-200 text-slate-700 dark:bg-white/15 dark:text-slate-200'
                                }`}
                              >
                                {validacaoRapida.passos[0].concluido ? '✓' : '1'}
                              </span>
                              <div>
                                <div className="text-[11px] font-bold text-slate-900 dark:text-white">
                                  {validacaoRapida.passos[0].titulo}
                                </div>
                                <p className="mt-0.5 text-[10.5px] text-slate-600 dark:text-slate-400">
                                  {validacaoRapida.passos[0].descricao}
                                </p>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => setCopilotTab('dossie')}
                              className="shrink-0 cursor-pointer text-[10px] font-semibold text-indigo-700 hover:underline dark:text-indigo-300"
                            >
                              Ver checklist →
                            </button>
                          </div>
                          {validacaoRapida.passos[0].alertaTexto && (
                            <div className="rounded-lg border border-amber-300 bg-amber-100/70 px-2 py-1 text-[10px] font-medium text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-200">
                              {validacaoRapida.passos[0].alertaTexto}
                            </div>
                          )}
                          {!validacaoRapida.jaFinalizado && (
                            <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-slate-200 bg-white/80 px-2.5 py-2 text-[11px] font-medium text-slate-800 dark:border-white/10 dark:bg-white/5 dark:text-slate-200">
                              <input
                                type="checkbox"
                                checked={gateKenConfirmado}
                                onChange={(e) => setGateKenConfirmado(e.target.checked)}
                                className="mt-0.5 h-3.5 w-3.5 accent-emerald-600"
                              />
                              <span>
                                Confirmei visualmente o PDF original e a imagem da matrícula (.KEN)
                              </span>
                            </label>
                          )}
                        </div>

                        {/* Passo 2 — Contraditório ao vivo no WebRI */}
                        <div
                          className={`space-y-2 rounded-xl border p-3 ${
                            validacaoRapida.passos[1].status === 'OK'
                              ? 'border-emerald-200 bg-emerald-50/60 dark:border-emerald-500/30 dark:bg-emerald-500/10'
                              : validacaoRapida.passos[1].status === 'ALERTA'
                                ? 'border-rose-300 bg-rose-50/70 dark:border-rose-500/30 dark:bg-rose-500/10'
                                : 'border-slate-200 bg-white dark:border-white/10 dark:bg-white/[0.03]'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-start gap-2">
                              <span
                                className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10.5px] font-bold ${
                                  validacaoRapida.passos[1].concluido
                                    ? 'bg-emerald-600 text-white'
                                    : 'bg-slate-200 text-slate-700 dark:bg-white/15 dark:text-slate-200'
                                }`}
                              >
                                {validacaoRapida.passos[1].concluido ? '✓' : '2'}
                              </span>
                              <div>
                                <div className="text-[11px] font-bold text-slate-900 dark:text-white">
                                  {validacaoRapida.passos[1].titulo}
                                </div>
                                <p className="mt-0.5 text-[10.5px] text-slate-600 dark:text-slate-400">
                                  {validacaoRapida.passos[1].descricao}
                                </p>
                              </div>
                            </div>
                            <button
                              type="button"
                              disabled={loadingContraditorioWebri}
                              onClick={() => void revalidarContraditorioWebri(dossie)}
                              className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[10px] font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-white/10 dark:bg-white/5 dark:text-slate-200"
                            >
                              {loadingContraditorioWebri ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : (
                                <RefreshCw className="h-3 w-3" />
                              )}
                              <span>Revalidar</span>
                            </button>
                          </div>
                          {validacaoRapida.passos[1].alertaTexto && (
                            <div className="rounded-lg border border-rose-300 bg-rose-100/70 px-2 py-1 text-[10px] font-medium text-rose-900 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-200">
                              {validacaoRapida.passos[1].alertaTexto}
                            </div>
                          )}
                          {!validacaoRapida.jaFinalizado && (
                            <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-slate-200 bg-white/80 px-2.5 py-2 text-[11px] font-medium text-slate-800 dark:border-white/10 dark:bg-white/5 dark:text-slate-200">
                              <input
                                type="checkbox"
                                checked={contraditorioLiveOk}
                                disabled={savingFiorix}
                                onChange={(e) => {
                                  const next = e.target.checked;
                                  setContraditorioLiveOk(next);
                                  void patchDossieFiorix(
                                    { contraditorioAoVivoConfirmado: next },
                                    next
                                      ? 'Contraditório, CNIB e Constrijud confirmados ao vivo no WebRI.'
                                      : 'Confirmação de contraditório ao vivo removida.',
                                  );
                                }}
                                className="mt-0.5 h-3.5 w-3.5 accent-emerald-600"
                              />
                              <span>
                                Confirmo que revisei Contraditório, CNIB e Constrijud ao vivo no WebRI
                              </span>
                            </label>
                          )}
                        </div>

                        {/* Passo 3 — Decisão Final */}
                        <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-3 dark:border-white/10 dark:bg-white/[0.03]">
                          <div className="flex items-start gap-2">
                            <span
                              className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10.5px] font-bold ${
                                validacaoRapida.passos[2].concluido
                                  ? 'bg-emerald-600 text-white'
                                  : 'bg-slate-200 text-slate-700 dark:bg-white/15 dark:text-slate-200'
                              }`}
                            >
                              {validacaoRapida.passos[2].concluido ? '✓' : '3'}
                            </span>
                            <div>
                              <div className="text-[11px] font-bold text-slate-900 dark:text-white">
                                {validacaoRapida.passos[2].titulo}
                              </div>
                              <p className="mt-0.5 text-[10.5px] text-slate-600 dark:text-slate-400">
                                {validacaoRapida.passos[2].descricao}
                              </p>
                            </div>
                          </div>

                          {dossieFiorix?.statusCanonico === 'HOMOLOGADO_PARA_WEBRI' ? (
                            <div className="space-y-2 rounded-lg border border-emerald-300 bg-emerald-50 p-2.5 text-[11px] text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-200">
                              <div>
                                <strong>Aprovado para lavratura no WebRI</strong> por{' '}
                                {dossieFiorix.gateUsuarioNome} ({dossieFiorix.gatePapelRegistral})
                                {dossieFiorix.gateDecididoEm
                                  ? ` em ${formatDateTimeCompactBr(dossieFiorix.gateDecididoEm)}`
                                  : ''}
                              </div>
                              {dossieFiorix.gateHashMinutaAprovada && (
                                <div className="font-mono text-[10px]">
                                  SHA-256: {dossieFiorix.gateHashMinutaAprovada.slice(0, 24)}…
                                </div>
                              )}
                              {minutaConsolidada.qtdIncompletos > 0 && (
                                <button
                                  type="button"
                                  onClick={() => setCopilotTab('atos')}
                                  className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-left text-[10.5px] font-medium text-amber-900 hover:bg-amber-100 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-200"
                                >
                                  <span>
                                    {minutaConsolidada.qtdIncompletos} ato(s) vieram com modelo genérico vazio do SiplanIA — clique para colar/editar antes de exportar.
                                  </span>
                                  <span className="shrink-0 font-semibold underline">Abrir Atos →</span>
                                </button>
                              )}
                              <div className="flex flex-wrap items-center gap-2">
                                <button
                                  type="button"
                                  disabled={exportingDocxKey === 'validacao-minuta'}
                                  onClick={() => void exportarTodosAtosDocx('validacao-minuta')}
                                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-emerald-700 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
                                >
                                  <FileDown className="h-3.5 w-3.5" />
                                  <span>
                                    {dossie.atos.length > 1
                                      ? `Exportar Minuta Completa (${dossie.atos.length} atos · .docx)`
                                      : 'Exportar Minuta (.docx)'}
                                  </span>
                                </button>
                                {podeEstornarConferidoDossie({
                                  statusCanonico: dossieFiorix.statusCanonico,
                                  qualificadorAtualId: dossieFiorix.qualificadorAtualId,
                                  gateUsuarioId: dossieFiorix.gateUsuarioId ?? null,
                                  usuarioAtualId: currentUserId,
                                  papelSistema,
                                  papelRegistral,
                                  canHomologarGate,
                                }).permitido && (
                                  <button
                                    type="button"
                                    disabled={savingFiorix || enviandoEstorno}
                                    onClick={() => {
                                      const perm = podeEstornarConferidoDossie({
                                        statusCanonico: dossieFiorix.statusCanonico,
                                        qualificadorAtualId: dossieFiorix.qualificadorAtualId,
                                        gateUsuarioId: dossieFiorix.gateUsuarioId ?? null,
                                        usuarioAtualId: currentUserId,
                                        papelSistema,
                                        papelRegistral,
                                        canHomologarGate,
                                      });
                                      setMotivoEstornoDraft('');
                                      setEstornoAlvo({
                                        recepcaoProcessoId: dossie.processo.id,
                                        numeroProtocolo: String(
                                          dossie.processo.numeroProtocoloExterno ||
                                            dossie.processo.protocoloLocal ||
                                            dossie.processo.id,
                                        ),
                                        tipo: 'CONFERIDO',
                                        ehEstornoGerencial: perm.ehEstornoGerencial,
                                        gateUsuarioNome:
                                          dossieFiorix.gateUsuarioNome ??
                                          dossieFiorix.qualificadorAtualNome ??
                                          null,
                                        origem: 'estudio',
                                      });
                                    }}
                                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-[11px] font-semibold text-amber-800 transition hover:border-amber-600 hover:bg-amber-600 hover:text-white disabled:opacity-60 dark:border-amber-500/35 dark:bg-amber-500/15 dark:text-amber-200 dark:hover:border-amber-500 dark:hover:bg-amber-500 dark:hover:text-white"
                                  >
                                    <Undo2 className="h-3.5 w-3.5" />
                                    <span>Estornar Conferido</span>
                                  </button>
                                )}
                              </div>
                            </div>
                          ) : dossieFiorix?.statusCanonico === 'DEVOLVIDO_NOTA' ? (() => {
                            const temConteudoNota = Boolean(
                              notaTextoDraft.trim() || exigenciasDraft.length > 0,
                            );
                            const notasWebriAoVivo =
                              contraditorioWebri?.protocoloAtual?.notasDevolutivasWebri ?? [];
                            const primeiraNotaWebri = notasWebriAoVivo.find((n) =>
                              Boolean(n.textoPuro && n.textoPuro.trim()),
                            );
                            const qtdSugeridasPre =
                              preAnalise?.exigenciasSugeridas?.length ?? 0;

                            return (
                              <div className="space-y-2 rounded-lg border border-rose-300 bg-rose-50 p-2.5 text-[11px] text-rose-900 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-200">
                                <div>
                                  <strong>Devolvido com Nota de Exigências</strong> (
                                  {exigenciasDraft.length} item(ns) registrado(s)).
                                </div>
                                {!temConteudoNota && (
                                  <div className="rounded-md border border-amber-300 bg-amber-50 px-2 py-1.5 text-[10.5px] text-amber-900 dark:border-amber-500/35 dark:bg-amber-500/15 dark:text-amber-200">
                                    Nenhuma exigência ou texto foi carregado ainda. Carregue as exigências sugeridas, aplique a Nota do WebRI ou abra a aba Nota Dev. para gerar o .docx.
                                  </div>
                                )}
                                <div className="flex flex-wrap gap-1.5">
                                  <button
                                    type="button"
                                    disabled={
                                      exportingDocxKey === 'validacao-nota' || !temConteudoNota
                                    }
                                    title={
                                      !temConteudoNota
                                        ? 'Carregue ao menos uma exigência ou texto da Nota Devolutiva antes de exportar.'
                                        : 'Exportar Nota Devolutiva oficial em .docx'
                                    }
                                    onClick={() =>
                                      void exportarDocx({
                                        key: 'validacao-nota',
                                        tipoDocumento: 'NOTA_DEVOLUTIVA',
                                        textoOverride: notaTextoDraft.trim() || undefined,
                                        exigenciasOverride:
                                          exigenciasDraft.length > 0
                                            ? exigenciasDraft
                                            : undefined,
                                      })
                                    }
                                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-rose-700 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-rose-800 disabled:cursor-not-allowed disabled:opacity-50"
                                  >
                                    {exportingDocxKey === 'validacao-nota' ? (
                                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                    ) : (
                                      <FileDown className="h-3.5 w-3.5" />
                                    )}
                                    <span>Exportar Nota (.docx)</span>
                                  </button>
                                  {!temConteudoNota && qtdSugeridasPre > 0 && (
                                    <button
                                      type="button"
                                      onClick={() => aplicarExigenciasPreAnalise()}
                                      className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-amber-300 bg-amber-100 px-2.5 py-1.5 text-[11px] font-semibold text-amber-950 hover:bg-amber-200 dark:border-amber-500/40 dark:bg-amber-500/20 dark:text-amber-100"
                                    >
                                      <Plus className="h-3.5 w-3.5" />
                                      <span>Carregar {qtdSugeridasPre} exigência(s)</span>
                                    </button>
                                  )}
                                  {!temConteudoNota && primeiraNotaWebri?.textoPuro && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        aplicarTextoNotaWebriNoRascunho(
                                          primeiraNotaWebri.textoPuro!,
                                          primeiraNotaWebri.versao,
                                        )
                                      }
                                      className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-900 hover:bg-emerald-100 dark:border-emerald-500/40 dark:bg-emerald-500/20 dark:text-emerald-100"
                                    >
                                      <Sparkles className="h-3.5 w-3.5" />
                                      <span>Aplicar Nota do WebRI</span>
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => setCopilotTab('nota')}
                                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-rose-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-rose-800 hover:bg-rose-100 dark:border-rose-500/30 dark:bg-white/5 dark:text-rose-200"
                                  >
                                    <span>Abrir Nota Dev. / Reexame →</span>
                                  </button>
                                  {(() => {
                                    const permEstornarExig = podeEstornarDecisaoDossie({
                                      statusCanonico: dossieFiorix.statusCanonico,
                                      qualificadorAtualId: dossieFiorix.qualificadorAtualId,
                                      gateUsuarioId: dossieFiorix.gateUsuarioId ?? null,
                                      usuarioAtualId: currentUserId,
                                      papelSistema,
                                      papelRegistral,
                                      canHomologarGate,
                                    });
                                    if (!permEstornarExig.permitido) return null;
                                    return (
                                      <button
                                        type="button"
                                        disabled={savingFiorix || enviandoEstorno}
                                        onClick={() => {
                                          setMotivoEstornoDraft('');
                                          setEstornoAlvo({
                                            recepcaoProcessoId: dossie.processo.id,
                                            numeroProtocolo: String(
                                              dossie.processo.numeroProtocoloExterno ||
                                                dossie.processo.protocoloLocal ||
                                                dossie.processo.id,
                                            ),
                                            tipo: 'EXIGENCIAS',
                                            ehEstornoGerencial: permEstornarExig.ehEstornoGerencial,
                                            gateUsuarioNome:
                                              dossieFiorix.gateUsuarioNome ??
                                              dossieFiorix.qualificadorAtualNome ??
                                              null,
                                            origem: 'estudio',
                                          });
                                        }}
                                        className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-[11px] font-semibold text-amber-800 transition hover:border-amber-600 hover:bg-amber-600 hover:text-white disabled:opacity-60 dark:border-amber-500/35 dark:bg-amber-500/15 dark:text-amber-200 dark:hover:border-amber-500 dark:hover:bg-amber-500 dark:hover:text-white"
                                      >
                                        <Undo2 className="h-3.5 w-3.5" />
                                        <span>Estornar Exigências</span>
                                      </button>
                                    );
                                  })()}
                                </div>
                              </div>
                            );
                          })() : (
                            <div className="space-y-2">
                              <input
                                type="text"
                                value={gateJustificativa}
                                onChange={(e) => setGateJustificativa(e.target.value)}
                                placeholder="Observação da decisão final (opcional)..."
                                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] text-slate-800 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none dark:border-white/10 dark:bg-white/5 dark:text-slate-200"
                              />

                              <div className="flex flex-col gap-1.5">
                                <button
                                  type="button"
                                  disabled={savingFiorix || !validacaoRapida.podeAprovarWebri}
                                  onClick={() => void decidirGateHumano('HOMOLOGADO_PARA_WEBRI')}
                                  className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-[11.5px] font-bold text-white shadow-sm transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
                                >
                                  <ShieldCheck className="h-4 w-4" />
                                  <span>Aprovar para WebRI</span>
                                </button>

                                {validacaoRapida.podeEnviarParaAprovacao && (
                                  <button
                                    type="button"
                                    disabled={savingFiorix}
                                    onClick={() => void enviarParaAprovacaoEscrevente()}
                                    className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-2 text-[11px] font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-50"
                                  >
                                    <ArrowUpRight className="h-3.5 w-3.5" />
                                    <span>Enviar p/ Fila de Aprovação</span>
                                  </button>
                                )}

                                <button
                                  type="button"
                                  disabled={savingFiorix || !validacaoRapida.podeEmitirNota}
                                  onClick={() => void emitirNotaDevolutivaRapida()}
                                  className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-rose-300 bg-rose-50 px-3 py-1.5 text-[11px] font-semibold text-rose-800 transition hover:bg-rose-600 hover:text-white disabled:cursor-not-allowed disabled:opacity-50 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-200"
                                >
                                  <ShieldAlert className="h-3.5 w-3.5" />
                                  <span>
                                    Registrar Devolução (Nota Devolutiva
                                    {validacaoRapida.metricas.exigenciasAtivas > 0
                                      ? ` · ${validacaoRapida.metricas.exigenciasAtivas}`
                                      : ''}
                                    )
                                  </span>
                                </button>
                              </div>

                              {validacaoRapida.bloqueiosAprovacao.length > 0 && (
                                <ul className="space-y-1 rounded-lg border border-slate-200 bg-slate-50 p-2 text-[10.5px] text-slate-600 dark:border-white/10 dark:bg-white/[0.02] dark:text-slate-400">
                                  {validacaoRapida.bloqueiosAprovacao.map((b, idx) => (
                                    <li key={idx} className="flex items-start gap-1.5">
                                      <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0 text-amber-500" />
                                      <span>{b}</span>
                                    </li>
                                  ))}
                                </ul>
                              )}

                              {!canHomologarGate &&
                                ['MASTER', 'ADMIN', 'SUBSTITUTO'].includes(papelSistema) && (
                                  <Link
                                    href="/qualificacao-registral/painel-oficial?aba=outorgas"
                                    className="inline-flex text-[10.5px] font-semibold text-indigo-700 hover:underline dark:text-indigo-300"
                                  >
                                    Configurar equipe autorizada →
                                  </Link>
                                )}
                            </div>
                          )}
                        </div>
                      </div>
                    )}

                    {copilotTab === 'contraditorio' && (
                      <>
                        {/* Bloco 0: Sinal ao Vivo — Contraditório SRVSQL\WEBRI (100% Somente Leitura) */}
                        <div
                          className={`space-y-2 rounded-xl border p-3 ${
                            contraditorioWebri?.semaforo === 'VERMELHO'
                              ? 'border-rose-300 bg-rose-50/80 dark:border-rose-500/40 dark:bg-rose-500/10'
                              : contraditorioWebri?.semaforo === 'VERDE'
                              ? 'border-emerald-300 bg-emerald-50/80 dark:border-emerald-500/40 dark:bg-emerald-500/10'
                              : contraditorioWebri?.semaforo === 'AMARELO'
                              ? 'border-amber-300 bg-amber-50/80 dark:border-amber-500/40 dark:bg-amber-500/10'
                              : 'border-slate-200 bg-slate-50 dark:border-white/10 dark:bg-white/[0.03]'
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-[10.5px] font-bold uppercase tracking-wider text-slate-900 dark:text-white">
                                WebRI ao Vivo (SRVSQL)
                              </span>
                              {contraditorioWebri && (
                                <span
                                  className={`rounded-full border px-2 py-0.5 text-[10px] font-bold leading-none ${
                                    contraditorioWebri.semaforo === 'VERDE'
                                      ? 'border-emerald-300 bg-emerald-100 text-emerald-900 dark:border-emerald-500/40 dark:bg-emerald-500/20 dark:text-emerald-200'
                                      : contraditorioWebri.semaforo === 'VERMELHO'
                                      ? 'border-rose-300 bg-rose-100 text-rose-900 dark:border-rose-500/40 dark:bg-rose-500/20 dark:text-rose-200'
                                      : 'border-amber-300 bg-amber-100 text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/20 dark:text-amber-200'
                                  }`}
                                >
                                  {contraditorioWebri.semaforo === 'VERDE'
                                    ? 'Livre'
                                    : contraditorioWebri.semaforo === 'VERMELHO'
                                    ? 'Alerta Crítico'
                                    : 'Atenção'}
                                </span>
                              )}
                            </div>

                            <button
                              type="button"
                              disabled={loadingContraditorioWebri}
                              onClick={() => void revalidarContraditorioWebri(dossie)}
                              className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-[10.5px] font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-white/15 dark:bg-white/10 dark:text-slate-100 dark:hover:bg-white/20"
                            >
                              <RefreshCw
                                className={`h-3 w-3 ${loadingContraditorioWebri ? 'animate-spin' : ''}`}
                              />
                              <span>Revalidar WebRI</span>
                            </button>
                          </div>

                          {loadingContraditorioWebri && !contraditorioWebri && (
                            <div className="flex items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-300">
                              <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-600 dark:text-indigo-400" />
                              <span>Consultando protocolos concorrentes e último ato no SRVSQL\WEBRI...</span>
                            </div>
                          )}

                          {erroContraditorioWebri && (
                            <div className="space-y-1.5 rounded-lg border border-amber-300 bg-white/80 p-2 text-[11px] text-amber-900 dark:border-amber-500/30 dark:bg-black/20 dark:text-amber-200">
                              <div className="font-semibold">
                                {webriUpdateRequired
                                  ? 'Atualização do FIORIX Connector necessária (v2.6.48)'
                                  : 'Consulta ao vivo indisponível'}
                              </div>
                              <p>{erroContraditorioWebri}</p>
                            </div>
                          )}

                          {contraditorioWebri && (
                            <div className="space-y-2 text-[11px]">
                              <div className="flex flex-wrap items-center justify-between gap-1 text-[10.5px] text-slate-600 dark:text-slate-300">
                                <span>
                                  Protocolo:{' '}
                                  <strong className="text-slate-900 dark:text-white">
                                    {contraditorioWebri.protocoloAtual
                                      ? `${contraditorioWebri.protocoloAtual.situacao.replace(/_/g, ' ')}`
                                      : 'NÃO LOCALIZADO'}
                                  </strong>
                                  {(() => {
                                    const prn = contraditorioWebri.protocoloAtual?.dtExpiraPrn ?? null;
                                    const ree =
                                      contraditorioWebri.protocoloAtual?.dtExpiraReentrada ?? null;
                                    const valEfetiva =
                                      prn && ree ? (ree > prn ? ree : prn) : ree ?? prn;
                                    if (!valEfetiva) return '';
                                    const ehReentrada = Boolean(ree && (!prn || ree >= prn));
                                    return ehReentrada
                                      ? ` · Val. reentrada: ${formatDateBr(valEfetiva)}`
                                      : ` · Val.: ${formatDateBr(valEfetiva)}`;
                                  })()}
                                  {contraditorioWebri.protocoloAtual?.protocoloEntidade
                                    ? ` · ${contraditorioWebri.protocoloAtual.protocoloEntidade}`
                                    : ''}
                                </span>
                                <span className="font-mono text-[10px]">
                                  {contraditorioWebri.duracaoMs} ms ·{' '}
                                  {formatDateTimeCompactBr(contraditorioWebri.consultadoEm)}
                                </span>
                              </div>

                              {contraditorioWebri.protocoloAtual?.faseOperacionalWebri ===
                                'AGUARDANDO_COMPLEMENTO_DEPOSITO' && (
                                <div className="space-y-1 rounded-lg border border-emerald-300 bg-white/90 px-2.5 py-2 text-emerald-950 dark:border-emerald-500/40 dark:bg-emerald-950/35 dark:text-emerald-100">
                                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                                    <span className="inline-flex items-center gap-1.5 text-[11px] font-bold">
                                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                                      <span>
                                        Qualificado no WebRI · Aguardando Complemento de Depósito (Pagamento)
                                      </span>
                                    </span>
                                    {contraditorioWebri.protocoloAtual.financeiro
                                      ?.enviarCustasArisp && (
                                      <span className="rounded-full border border-sky-300 bg-sky-50 px-1.5 py-0.5 text-[9.5px] font-semibold text-sky-900 dark:border-sky-500/40 dark:bg-sky-500/15 dark:text-sky-200">
                                        Custas enviadas ONR/ARISP
                                      </span>
                                    )}
                                  </div>
                                  {contraditorioWebri.protocoloAtual.financeiro &&
                                    contraditorioWebri.protocoloAtual.financeiro.valorTotalMinutas >
                                      0 && (
                                      <div className="text-[10.5px] text-slate-700 dark:text-slate-200">
                                        Custas dos atos:{' '}
                                        <strong>
                                          {contraditorioWebri.protocoloAtual.financeiro.valorTotalMinutas.toLocaleString(
                                            'pt-BR',
                                            { style: 'currency', currency: 'BRL' },
                                          )}
                                        </strong>{' '}
                                        · Saldo em depósito:{' '}
                                        <strong>
                                          {contraditorioWebri.protocoloAtual.financeiro.saldoDisponivel.toLocaleString(
                                            'pt-BR',
                                            { style: 'currency', currency: 'BRL' },
                                          )}
                                        </strong>{' '}
                                        · Complemento pendente:{' '}
                                        <strong className="text-amber-800 dark:text-amber-300">
                                          {contraditorioWebri.protocoloAtual.financeiro.valorComplementoPendente.toLocaleString(
                                            'pt-BR',
                                            { style: 'currency', currency: 'BRL' },
                                          )}
                                        </strong>
                                      </div>
                                    )}
                                  {(contraditorioWebri.protocoloAtual.minutasEmDigitacao?.length ??
                                    0) > 0 && (
                                    <div className="flex flex-wrap gap-1 pt-0.5">
                                      {contraditorioWebri.protocoloAtual.minutasEmDigitacao?.map(
                                        (mn) => (
                                          <span
                                            key={mn.atoId}
                                            className="rounded border border-emerald-300 bg-emerald-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-900 dark:border-emerald-500/35 dark:bg-emerald-500/15 dark:text-emerald-200"
                                          >
                                            Minuta Ato {String(mn.seqAto).padStart(2, '0')}
                                            {mn.compleAto || ''} · Mat. {mn.matricula} (S/Registro
                                            {mn.versao ? ` · v${mn.versao}` : ''}
                                            {mn.dataVersao
                                              ? ` · ${formatDateTimeCompactBr(mn.dataVersao)}`
                                              : ''}
                                            )
                                          </span>
                                        ),
                                      )}
                                    </div>
                                  )}
                                </div>
                              )}

                              {contraditorioWebri.protocoloAtual?.faseOperacionalWebri ===
                                'MINUTA_PRONTA_DEPOSITO_COBERTO' && (
                                <div className="space-y-1 rounded-lg border border-emerald-300 bg-white/90 px-2.5 py-1.5 text-[10.5px] font-semibold text-emerald-900 dark:border-emerald-500/40 dark:bg-emerald-950/35 dark:text-emerald-100">
                                  Minuta lavrada no WebRI · Depósito coberto (pronto para registro)
                                </div>
                              )}

                              {contraditorioWebri.protocoloAtual?.faseOperacionalWebri ===
                                'MINUTA_EM_DIGITACAO' && (
                                <div className="space-y-1 rounded-lg border border-sky-300 bg-white/90 px-2.5 py-1.5 text-sky-950 dark:border-sky-500/40 dark:bg-sky-950/35 dark:text-sky-100">
                                  <div className="text-[10.5px] font-semibold">
                                    Minuta em digitação no Editor WebRI (S/Registro)
                                  </div>
                                  <div className="flex flex-wrap gap-1">
                                    {contraditorioWebri.protocoloAtual.minutasEmDigitacao?.map(
                                      (mn) => (
                                        <span
                                          key={mn.atoId}
                                          className="rounded border border-sky-200 bg-sky-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-sky-900 dark:border-sky-500/35 dark:bg-sky-500/15 dark:text-sky-200"
                                        >
                                          Ato {String(mn.seqAto).padStart(2, '0')}
                                          {mn.compleAto || ''} · Mat. {mn.matricula}
                                          {mn.versao ? ` · v${mn.versao}` : ''}
                                        </span>
                                      ),
                                    )}
                                  </div>
                                </div>
                              )}

                              {(contraditorioWebri.tarefasWebri?.length ?? 0) > 0 && (
                                <div className="flex flex-wrap items-center gap-1 pt-0.5">
                                  {contraditorioWebri.tarefasWebri?.map((tf) => {
                                    const finalizada =
                                      tf.situacao.toUpperCase() === 'FINALIZADA';
                                    return (
                                      <span
                                        key={tf.idTarefa}
                                        title={`${tf.tarefa} · ${tf.situacao}${tf.responsavel ? ` · ${tf.responsavel}` : ''}`}
                                        className={`inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[9.5px] font-semibold leading-none ${
                                          finalizada
                                            ? 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-500/35 dark:bg-emerald-500/15 dark:text-emerald-200'
                                            : 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-500/35 dark:bg-amber-500/15 dark:text-amber-200'
                                        }`}
                                      >
                                        <span>{finalizada ? '✓' : '⏳'}</span>
                                        <span>
                                          {tf.tarefa}
                                          {tf.responsavel ? ` (${tf.responsavel})` : ''}
                                        </span>
                                      </span>
                                    );
                                  })}
                                </div>
                              )}

                              {resumoOutrosAtosEditor && (
                                <div className="space-y-1.5 rounded-lg border border-amber-300 bg-amber-50/90 px-2.5 py-2 text-amber-950 dark:border-amber-500/35 dark:bg-amber-500/10 dark:text-amber-100">
                                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                                    <div className="flex items-center gap-1.5 text-[10.5px] font-bold">
                                      <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-700 dark:text-amber-300" />
                                      <span>{resumoOutrosAtosEditor.titulo}</span>
                                    </div>
                                    <span className="rounded-full border border-emerald-300 bg-emerald-50 px-1.5 py-0.5 text-[9.5px] font-semibold text-emerald-800 dark:border-emerald-500/35 dark:bg-emerald-500/15 dark:text-emerald-200">
                                      Não impede a redação
                                    </span>
                                  </div>
                                  <div className="flex flex-wrap gap-1">
                                    {resumoOutrosAtosEditor.itens.map((oa) => (
                                      <button
                                        key={oa.atoId}
                                        type="button"
                                        onClick={() =>
                                          void carregarMatriculaKen(String(oa.matricula), false)
                                        }
                                        title={`${oa.codigoAto}${oa.negocioNome ? ` · ${oa.negocioNome}` : ''}${oa.protocoloVinculado ? ` · Protocolo ${oa.protocoloVinculado}` : ' · Sem protocolo vinculado'}`}
                                        className="cursor-pointer rounded border border-amber-300 bg-white px-1.5 py-0.5 font-mono text-[10px] font-semibold text-amber-950 hover:border-indigo-400 hover:bg-indigo-50 dark:border-amber-500/35 dark:bg-slate-900/60 dark:text-amber-100"
                                      >
                                        {oa.codigoAto} · Mat. {oa.matricula}
                                        {oa.protocoloVinculado ? ` · Prot. ${oa.protocoloVinculado}` : ' · S/Prot.'}
                                      </button>
                                    ))}
                                  </div>
                                  <p className="text-[10.5px] leading-relaxed">
                                    <strong>Atenção:</strong>{' '}
                                    {resumoOutrosAtosEditor.avisoJuridicoDestaque}{' '}
                                    {resumoOutrosAtosEditor.orientacaoJuridica}
                                  </p>
                                </div>
                              )}

                              {contraditorioWebri.alertas.length > 0 && (
                                <div className="space-y-1">
                                  {contraditorioWebri.alertas
                                    .filter(
                                      (al) =>
                                        !(
                                          resumoOutrosAtosEditor &&
                                          al.codigo === 'OUTROS_ATOS_EDITOR_WEBRI'
                                        ),
                                    )
                                    .map((al, idx) => (
                                    <div
                                      key={`${al.codigo}-${idx}`}
                                      className={`rounded-lg border px-2 py-1.5 ${
                                        al.nivel === 'CRITICO'
                                          ? 'border-rose-300 bg-white/90 text-rose-900 dark:border-rose-500/40 dark:bg-rose-950/40 dark:text-rose-100'
                                          : al.nivel === 'INFO'
                                            ? 'border-sky-300 bg-white/90 text-sky-950 dark:border-sky-500/40 dark:bg-sky-950/35 dark:text-sky-100'
                                            : 'border-amber-300 bg-white/90 text-amber-900 dark:border-amber-500/40 dark:bg-amber-950/40 dark:text-amber-100'
                                      }`}
                                    >
                                      <div className="flex flex-wrap items-center justify-between gap-1 font-bold">
                                        <span>{al.titulo}</span>
                                        {al.matricula && (
                                          <button
                                            type="button"
                                            onClick={() =>
                                              void carregarMatriculaKen(String(al.matricula), false)
                                            }
                                            className="cursor-pointer rounded border border-indigo-200 bg-indigo-50 px-1.5 py-0.5 font-mono text-[9.5px] font-bold text-indigo-800 hover:bg-indigo-600 hover:text-white dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-200"
                                          >
                                            Mat. {al.matricula}
                                          </button>
                                        )}
                                      </div>
                                      <div className="mt-0.5 text-[10.5px] opacity-90">{al.detalhe}</div>
                                    </div>
                                  ))}
                                </div>
                              )}

                              {contraditorioWebri.concorrentes.length > 0 && (
                                <div className="space-y-1">
                                  <div className="flex items-center justify-between text-[10.5px] font-semibold text-slate-700 dark:text-slate-300">
                                    <span>
                                      Protocolos concorrentes ({contraditorioWebri.concorrentes.length})
                                    </span>
                                    {contraditorioWebri.concorrentes.length > 5 && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setMostrarTodosConcorrentes((prev) => !prev)
                                        }
                                        className="cursor-pointer font-semibold text-indigo-700 hover:underline dark:text-indigo-300"
                                      >
                                        {mostrarTodosConcorrentes
                                          ? 'Mostrar menos'
                                          : 'Ver todos'}
                                      </button>
                                    )}
                                  </div>
                                  <div className="space-y-1">
                                    {(mostrarTodosConcorrentes
                                      ? contraditorioWebri.concorrentes
                                      : contraditorioWebri.concorrentes.slice(0, 5)
                                    ).map((cc) => (
                                      <div
                                        key={`${cc.matricula}-${cc.protocolo}`}
                                        className="flex flex-wrap items-center justify-between gap-1 rounded-lg border border-slate-200 bg-white/90 px-2 py-1 text-[10.5px] dark:border-white/10 dark:bg-white/5"
                                      >
                                        <div className="flex flex-wrap items-center gap-1">
                                          <span className="font-mono font-bold text-slate-900 dark:text-white">
                                            {cc.protocolo}
                                          </span>
                                          <button
                                            type="button"
                                            onClick={() =>
                                              void carregarMatriculaKen(String(cc.matricula), false)
                                            }
                                            className="cursor-pointer font-mono text-indigo-700 hover:underline dark:text-indigo-300"
                                          >
                                            Mat. {cc.matricula}
                                          </button>
                                          {(() => {
                                            const posteriorComumPosRobo =
                                              cc.entrouAposRoboSiplania &&
                                              cc.relacaoComAtual === 'POSTERIOR_CONCORRENTE' &&
                                              !cc.tipoEspecialBloqueio &&
                                              cc.situacao !== 'REGISTRADO';
                                            return (
                                              <span
                                                className={`rounded border px-1 py-0.5 text-[9.5px] font-semibold leading-none ${
                                                  posteriorComumPosRobo
                                                    ? 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-500/35 dark:bg-amber-500/15 dark:text-amber-200'
                                                    : cc.entrouAposRoboSiplania
                                                      ? 'border-rose-300 bg-rose-100 text-rose-900 dark:border-rose-500/40 dark:bg-rose-500/20 dark:text-rose-200'
                                                      : cc.relacaoComAtual === 'ANTERIOR_PRIORITARIO'
                                                        ? 'border-amber-300 bg-amber-100 text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/20 dark:text-amber-200'
                                                        : 'border-slate-200 bg-slate-100 text-slate-700 dark:border-white/10 dark:bg-white/5 dark:text-slate-300'
                                                }`}
                                              >
                                                {posteriorComumPosRobo
                                                  ? 'Posterior (após robô)'
                                                  : cc.entrouAposRoboSiplania
                                                    ? 'Após robô SiplanIA'
                                                    : cc.relacaoComAtual === 'ANTERIOR_PRIORITARIO'
                                                      ? 'Anterior (Prioridade)'
                                                      : 'Posterior'}
                                              </span>
                                            );
                                          })()}
                                        </div>
                                        <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                                          {cc.situacao.replace(/_/g, ' ')} ·{' '}
                                          {formatDateTimeCompactBr(cc.dtRecep)}
                                        </span>
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              )}

                              {contraditorioWebri.matriculas.length > 0 && (
                                <div className="flex flex-wrap gap-1 pt-0.5">
                                  {contraditorioWebri.matriculas.map((mm) => {
                                    const minutasMat = (
                                      contraditorioWebri.protocoloAtual?.minutasEmDigitacao ?? []
                                    )
                                      .filter((mn) => mn.matricula === mm.matricula)
                                      .map((mn) => `${mn.seqAto}${mn.compleAto || ''}`);
                                    const ehLegadoSemDataAto =
                                      Boolean(mm.possuiMinutaNaoRegistrada) &&
                                      !mm.ultimaDataAtoWebri &&
                                      !mm.novoAtoAposSiplania;
                                    return (
                                      <button
                                        key={mm.matricula}
                                        type="button"
                                        onClick={() =>
                                          void carregarMatriculaKen(String(mm.matricula), false)
                                        }
                                        className={`cursor-pointer rounded-md border px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                                          mm.novoAtoAposSiplania || mm.bloqueioAtivo || mm.encerrada
                                            ? 'border-rose-300 bg-rose-100 text-rose-900 dark:border-rose-500/40 dark:bg-rose-500/20 dark:text-rose-200'
                                            : mm.possuiMinutaNaoRegistrada || minutasMat.length > 0
                                              ? 'border-sky-300 bg-sky-50 text-sky-900 dark:border-sky-500/40 dark:bg-sky-500/15 dark:text-sky-200'
                                              : 'border-slate-200 bg-white text-slate-700 hover:bg-indigo-50 dark:border-white/10 dark:bg-white/5 dark:text-slate-300'
                                        }`}
                                      >
                                        Mat. {mm.matricula} · Ult. ato WebRI:{' '}
                                        {ehLegadoSemDataAto
                                          ? `${mm.ultimoSeqAtoSiplania ?? mm.ultimoSeqAtoWebri ?? '—'} (Minuta S/Registro: ${mm.ultimoSeqAtoWebri ?? '—'})`
                                          : mm.ultimoSeqAtoWebri ?? '—'}
                                        {!ehLegadoSemDataAto && minutasMat.length > 0
                                          ? ` (Minuta S/Registro: ${minutasMat.join(', ')})`
                                          : ''}
                                        {!ehLegadoSemDataAto &&
                                        minutasMat.length === 0 &&
                                        mm.ultimoSeqAtoSiplania !== null &&
                                        mm.ultimoSeqAtoSiplania !== mm.ultimoSeqAtoWebri
                                          ? ` (IA: ${mm.ultimoSeqAtoSiplania})`
                                          : ''}
                                      </button>
                                    );
                                  })}
                                </div>
                              )}

                              {contraditorioWebri.avisosDegradacao.length > 0 && (
                                <div className="rounded border border-amber-300 bg-white/80 px-2 py-1 text-[10.5px] text-amber-900 dark:border-amber-500/30 dark:bg-black/20 dark:text-amber-200">
                                  {contraditorioWebri.avisosDegradacao.join(' · ')}
                                </div>
                              )}
                            </div>
                          )}
                        </div>

                        {/* Bloco 1: Ato / Negócio Jurídico Identificado */}
                        {extratoContraditorio &&
                          (extratoContraditorio.negocioPrincipal ||
                            extratoContraditorio.negocios.length > 0 ||
                            extratoContraditorio.orgaoOrigem ||
                            extratoContraditorio.valorNegocio) && (
                            <div className="space-y-1.5 rounded-xl border border-indigo-200 bg-indigo-50/70 p-3 dark:border-indigo-500/30 dark:bg-indigo-500/10">
                              <div className="text-[10px] font-bold uppercase tracking-wider text-indigo-700 dark:text-indigo-300">
                                Ato / Negócio Identificado
                              </div>
                              {extratoContraditorio.negocioPrincipal && (
                                <div className="text-xs font-bold text-slate-900 dark:text-white">
                                  {extratoContraditorio.negocioPrincipal}
                                </div>
                              )}
                              {extratoContraditorio.negocios.length > 0 && (
                                <div className="flex flex-wrap gap-1">
                                  {extratoContraditorio.negocios.slice(0, 4).map((neg, i) => (
                                    <span
                                      key={i}
                                      className="rounded border border-indigo-200 bg-white px-1.5 py-0.5 text-[10px] font-medium text-indigo-800 dark:border-indigo-500/30 dark:bg-white/5 dark:text-indigo-200"
                                    >
                                      {neg.codigoAtoSrei ? `${neg.codigoAtoSrei} · ` : ''}
                                      {neg.nome}
                                    </span>
                                  ))}
                                </div>
                              )}
                              <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-slate-700 dark:text-slate-300">
                                {extratoContraditorio.orgaoOrigem && (
                                  <span>{extratoContraditorio.orgaoOrigem}</span>
                                )}
                                {extratoContraditorio.dataLavratura && (
                                  <span className="font-mono">
                                    Data: {extratoContraditorio.dataLavratura}
                                  </span>
                                )}
                                {extratoContraditorio.livroFolha && (
                                  <span className="font-mono">{extratoContraditorio.livroFolha}</span>
                                )}
                                {extratoContraditorio.valorNegocio && (
                                  <span>
                                    Valor: <strong>{extratoContraditorio.valorNegocio}</strong>
                                  </span>
                                )}
                              </div>
                            </div>
                          )}

                        {/* Bloco 2: Partes do Ato e Tipos de Participação */}
                        <div className="space-y-2">
                          <div className="flex items-center justify-between">
                            <div className="inline-flex items-center gap-1.5 font-bold text-slate-900 dark:text-white">
                              <Users className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
                              <span>Partes do Ato e Participações</span>
                            </div>
                            <span className="rounded-full bg-slate-100 px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-600 dark:bg-white/10 dark:text-slate-300">
                              {extratoContraditorio?.partes.length ?? 0} parte(s)
                            </span>
                          </div>

                          {!extratoContraditorio || extratoContraditorio.partes.length === 0 ? (
                            <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50 p-3 text-[11px] text-slate-600 dark:border-white/10 dark:bg-white/[0.02] dark:text-slate-400">
                              Nenhuma parte extraída no resumo do SiplanIA ou nos atos deste protocolo até o momento.
                            </div>
                          ) : (
                            <div
                              className={
                                studioFocus === 'painel3'
                                  ? 'grid gap-2 md:grid-cols-2 lg:grid-cols-3'
                                  : 'space-y-2'
                              }
                            >
                              {extratoContraditorio.partes.map((parte) => {
                                const docFormatado = formatarDocumentoPessoa(
                                  parte.documentoTipo,
                                  parte.documentoNumero,
                                );
                                const showPapelExtra =
                                  parte.papelPessoa &&
                                  parte.papelPessoa.toLowerCase() !==
                                    parte.tipoParticipacao.toLowerCase() &&
                                  !parte.tipoParticipacao
                                    .toLowerCase()
                                    .includes(parte.papelPessoa.toLowerCase());

                                return (
                                  <div
                                    key={parte.id}
                                    className="space-y-1.5 rounded-xl border border-slate-200 bg-white p-2.5 shadow-sm dark:border-white/10 dark:bg-white/[0.03]"
                                  >
                                    <div className="flex flex-wrap items-center gap-1">
                                      <span
                                        className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold leading-none ${poloBadgeClasses(
                                          parte.polo,
                                        )}`}
                                      >
                                        {parte.tipoParticipacao}
                                      </span>
                                      {showPapelExtra && (
                                        <span className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 dark:border-white/10 dark:bg-white/5 dark:text-slate-400">
                                          {parte.papelPessoa}
                                        </span>
                                      )}
                                      {parte.percentual && (
                                        <span className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-700 dark:border-white/10 dark:bg-white/5 dark:text-slate-200">
                                          {parte.percentual}
                                        </span>
                                      )}
                                    </div>

                                    <div className="text-xs font-semibold leading-snug text-slate-900 dark:text-white">
                                      {parte.nome}
                                    </div>

                                    {(docFormatado ||
                                      parte.estadoCivil ||
                                      parte.regimeBens ||
                                      parte.profissao ||
                                      parte.casadoCom) && (
                                      <div className="flex flex-wrap gap-x-2.5 gap-y-0.5 text-[11px] text-slate-600 dark:text-slate-400">
                                        {docFormatado && (
                                          <span className="font-mono text-slate-700 dark:text-slate-300">
                                            {docFormatado}
                                          </span>
                                        )}
                                        {parte.estadoCivil && <span>{parte.estadoCivil}</span>}
                                        {parte.regimeBens && <span>({parte.regimeBens})</span>}
                                        {parte.profissao && <span>{parte.profissao}</span>}
                                        {parte.casadoCom && (
                                          <span>Cônjuge: {parte.casadoCom}</span>
                                        )}
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>

                        {/* Bloco 3: Imóvel(is) do Título */}
                        {extratoContraditorio && extratoContraditorio.imoveis.length > 0 && (
                          <div className="space-y-1.5">
                            <div className="text-[11px] font-bold text-slate-900 dark:text-white">
                              Imóvel(is) do Título ({extratoContraditorio.imoveis.length})
                            </div>
                            {extratoContraditorio.imoveis.map((im, i) => (
                              <div
                                key={i}
                                className="space-y-1 rounded-xl border border-slate-200 bg-slate-50 p-2.5 text-[11px] dark:border-white/10 dark:bg-white/[0.03]"
                              >
                                <div className="flex flex-wrap items-center justify-between gap-1.5">
                                  {im.matricula ? (
                                    <button
                                      type="button"
                                      onClick={() => void carregarMatriculaKen(im.matricula!, false)}
                                      className="cursor-pointer rounded border border-indigo-200 bg-indigo-50 px-1.5 py-0.5 font-mono text-[10px] font-bold text-indigo-800 hover:bg-indigo-600 hover:text-white dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-200"
                                    >
                                      Abrir Mat. {im.matricula} (.KEN)
                                    </button>
                                  ) : (
                                    <span className="font-semibold text-slate-700 dark:text-slate-300">
                                      {im.tipoImovel || 'Imóvel'}
                                    </span>
                                  )}
                                  {im.valorImovel && (
                                    <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                                      {im.valorImovel}
                                    </span>
                                  )}
                                </div>
                                {im.contribuinteSql && (
                                  <div className="font-mono text-slate-600 dark:text-slate-400">
                                    SQL: {im.contribuinteSql}
                                  </div>
                                )}
                                {im.endereco && (
                                  <div className="text-slate-700 dark:text-slate-300">
                                    {im.endereco}
                                  </div>
                                )}
                              </div>
                            ))}
                          </div>
                        )}

                        {/* Bloco 4: Gravação do Contraditório no WebRI + Janela do Robô */}
                        <div className="space-y-2 border-t border-slate-200 pt-2 dark:border-white/10">
                          <div className="text-[11px] font-bold text-slate-900 dark:text-white">
                            Histórico de Gravação no WebRI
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
                                <div className="flex items-center justify-between gap-2">
                                  <span className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${statusSeloCorClasses(c.situacao || 'SEM_SITUACAO')}`}>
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
                        </div>

                        <div className="space-y-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
                          <div className="font-bold">Janela do Robô Horário SiplanIA</div>
                          <p>
                            Última execução: <strong>{formatDateTimeBr(dossie.processo.roboAtualizadoEm)}</strong>. Como o robô roda de hora em hora, confirme contraditório, CNIB e Constrijud (Prov. CNJ 224/2026) no WebRI antes de homologar.
                          </p>
                          <label className="flex cursor-pointer items-start gap-2 font-medium">
                            <input
                              type="checkbox"
                              disabled={savingFiorix}
                              checked={contraditorioLiveOk}
                              onChange={(e) => {
                                const checked = e.target.checked;
                                setContraditorioLiveOk(checked);
                                void patchDossieFiorix(
                                  { contraditorioAoVivoConfirmado: checked },
                                  checked
                                    ? 'Confirmação de contraditório ao vivo gravada no dossiê.'
                                    : 'Confirmação de contraditório removida.',
                                );
                              }}
                              className="mt-0.5 h-3.5 w-3.5 accent-indigo-600"
                            />
                            <span>Confirmei contraditório atualizado em tempo real no WebRI</span>
                          </label>
                          {dossieFiorix?.contraditorioConfirmadoPorNome && contraditorioLiveOk && (
                            <div className="text-[10.5px] text-amber-800/90 dark:text-amber-300">
                              Confirmado por <strong>{dossieFiorix.contraditorioConfirmadoPorNome}</strong>
                              {dossieFiorix.contraditorioConfirmadoEm
                                ? ` em ${formatDateTimeCompactBr(dossieFiorix.contraditorioConfirmadoEm)}`
                                : ''}
                            </div>
                          )}
                        </div>
                      </>
                    )}

                    {copilotTab === 'dossie' && (
                      <div className="space-y-3">
                        <div className="flex items-center justify-between gap-2 rounded-lg border border-indigo-200 bg-indigo-50/70 px-2.5 py-1.5 text-[11px] font-semibold text-indigo-900 dark:border-indigo-500/30 dark:bg-indigo-500/10 dark:text-indigo-200">
                          <span className="inline-flex items-center gap-1.5">
                            <Lock className="h-3.5 w-3.5 shrink-0" />
                            <span>BLOCO INTERNO — Nunca exportado no .docx</span>
                          </span>
                        </div>

                        {!dossieFiorix ? (
                          <div className="space-y-2.5 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4 text-center dark:border-white/15 dark:bg-white/[0.02]">
                            <p className="text-xs text-slate-600 dark:text-slate-300">
                              Dossiê ainda não iniciado no FIORIX para este protocolo.
                            </p>
                            <button
                              type="button"
                              disabled={savingFiorix}
                              onClick={() => void iniciarOuRetomarDossie()}
                              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
                            >
                              {savingFiorix && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                              <span>Iniciar Qualificação</span>
                            </button>
                          </div>
                        ) : (
                          <>
                            {/* Status Canônico */}
                            {dossieFiorix.statusCanonico === 'AGUARDANDO_QUALIFICACAO' ? (
                              <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-3 dark:border-amber-500/30 dark:bg-amber-500/10">
                                <div className="text-[11px] font-bold text-amber-900 dark:text-amber-200">
                                  Protocolo liberado para a fila
                                </div>
                                <p className="text-[11px] leading-snug text-amber-800 dark:text-amber-300">
                                  Nenhum colaborador está conferindo este protocolo agora. Todo o
                                  histórico anterior permanece preservado abaixo.
                                </p>
                                <button
                                  type="button"
                                  disabled={savingFiorix}
                                  onClick={() => void iniciarOuRetomarDossie()}
                                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
                                >
                                  {savingFiorix && <Loader2 className="h-3 w-3 animate-spin" />}
                                  <ClipboardCheck className="h-3.5 w-3.5" />
                                  <span>Assumir Conferência</span>
                                </button>
                              </div>
                            ) : (
                              <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-2.5 dark:border-white/10 dark:bg-white/[0.03]">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-[11px] font-bold text-slate-900 dark:text-white">
                                    Status do Dossiê
                                  </span>
                                  {autoSaveStatusState === 'saving' && (
                                    <span className="text-[10px] font-medium text-indigo-600 dark:text-indigo-300">
                                      Salvando...
                                    </span>
                                  )}
                                  {autoSaveStatusState === 'saved' && (
                                    <span className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                                      Salvo automaticamente ✓
                                    </span>
                                  )}
                                  {autoSaveStatusState === 'error' && (
                                    <span className="text-[10px] font-semibold text-rose-600 dark:text-rose-300">
                                      Erro ao salvar
                                    </span>
                                  )}
                                </div>
                                <div className="flex gap-1.5">
                                  <select
                                    value={statusDraft}
                                    onChange={(e) => {
                                      const nextStatus = e.target.value as StatusCanonicoQualificacao;
                                      setStatusDraft(nextStatus);
                                      void salvarStatusSilencioso(nextStatus);
                                    }}
                                    className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-800 focus:border-indigo-500 focus:outline-none dark:border-white/10 dark:bg-white/5 dark:text-slate-200"
                                  >
                                    {STATUS_EDITAVEIS_SEM_GATE.map((st) => (
                                      <option key={st} value={st}>
                                        {statusCanonicoMeta(st).label}
                                      </option>
                                    ))}
                                  </select>
                                  <button
                                    type="button"
                                    disabled={savingFiorix}
                                    onClick={() =>
                                      void patchDossieFiorix(
                                        { statusCanonico: statusDraft },
                                        'Status atualizado no dossiê.',
                                      )
                                    }
                                    className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
                                  >
                                    <Save className="h-3 w-3" />
                                    <span>Salvar</span>
                                  </button>
                                </div>
                                {prontidaoChecklistDossie.prontoParaAprovacao && (
                                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1.5 text-[10.5px] text-emerald-900 dark:border-emerald-500/35 dark:bg-emerald-500/15 dark:text-emerald-200">
                                    <span className="font-semibold">
                                      Checklist completo ({prontidaoChecklistDossie.okCount}/{prontidaoChecklistDossie.total}) e Contraditório confirmado · Pronto p/ aprovação
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => setCopilotTab('atos')}
                                      className="cursor-pointer font-bold text-emerald-800 underline hover:text-emerald-950 dark:text-emerald-200 dark:hover:text-white"
                                    >
                                      Abrir Atos/Aprovação →
                                    </button>
                                  </div>
                                )}
                                {(() => {
                                  const permDossie = podeDesistirConferenciaDossie({
                                    statusCanonico: dossieFiorix.statusCanonico,
                                    qualificadorAtualId: dossieFiorix.qualificadorAtualId,
                                    usuarioAtualId: currentUserId,
                                    papelSistema,
                                    papelRegistral,
                                  });
                                  if (!permDossie.permitido) return null;
                                  const protoDossie = String(
                                    dossie.processo.numeroProtocoloExterno ||
                                      dossie.processo.protocoloLocal ||
                                      dossie.processo.id,
                                  );
                                  return (
                                    <button
                                      type="button"
                                      disabled={savingFiorix || enviandoDesistencia}
                                      onClick={() => {
                                        setMotivoDesistenciaDraft('');
                                        setDesistenciaAlvo({
                                          recepcaoProcessoId: dossie.processo.id,
                                          numeroProtocolo: protoDossie,
                                          ehLiberacaoGerencial: permDossie.ehLiberacaoGerencial,
                                          qualificadorAtualNome: dossieFiorix.qualificadorAtualNome,
                                          origem: 'estudio',
                                        });
                                      }}
                                      className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] font-semibold text-rose-700 transition hover:border-rose-600 hover:bg-rose-600 hover:text-white disabled:opacity-60 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300"
                                    >
                                      <Undo2 className="h-3.5 w-3.5" />
                                      <span>
                                        {permDossie.ehLiberacaoGerencial
                                          ? 'Liberar protocolo para a fila'
                                          : 'Desistir da conferência e devolver para a fila'}
                                      </span>
                                    </button>
                                  );
                                })()}
                                {(() => {
                                  const permEstornarDossie = podeEstornarDecisaoDossie({
                                    statusCanonico: dossieFiorix.statusCanonico,
                                    qualificadorAtualId: dossieFiorix.qualificadorAtualId,
                                    gateUsuarioId: dossieFiorix.gateUsuarioId ?? null,
                                    usuarioAtualId: currentUserId,
                                    papelSistema,
                                    papelRegistral,
                                    canHomologarGate,
                                  });
                                  if (!permEstornarDossie.permitido || !permEstornarDossie.tipoEstorno) return null;
                                  const tipoEstorno = permEstornarDossie.tipoEstorno;
                                  const protoDossie = String(
                                    dossie.processo.numeroProtocoloExterno ||
                                      dossie.processo.protocoloLocal ||
                                      dossie.processo.id,
                                  );
                                  return (
                                    <button
                                      type="button"
                                      disabled={savingFiorix || enviandoEstorno}
                                      onClick={() => {
                                        setMotivoEstornoDraft('');
                                        setEstornoAlvo({
                                          recepcaoProcessoId: dossie.processo.id,
                                          numeroProtocolo: protoDossie,
                                          tipo: tipoEstorno,
                                          ehEstornoGerencial: permEstornarDossie.ehEstornoGerencial,
                                          gateUsuarioNome:
                                            dossieFiorix.gateUsuarioNome ??
                                            dossieFiorix.qualificadorAtualNome ??
                                            null,
                                          origem: 'estudio',
                                        });
                                      }}
                                      className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-[11px] font-semibold text-amber-800 transition hover:border-amber-600 hover:bg-amber-600 hover:text-white disabled:opacity-60 dark:border-amber-500/35 dark:bg-amber-500/15 dark:text-amber-200 dark:hover:border-amber-500 dark:hover:bg-amber-500 dark:hover:text-white"
                                    >
                                      <Undo2 className="h-3.5 w-3.5" />
                                      <span>
                                        {tipoEstorno === 'EXIGENCIAS'
                                          ? 'Estornar Exigências e reabrir qualificação'
                                          : 'Estornar Conferido e reabrir qualificação'}
                                      </span>
                                    </button>
                                  );
                                })()}
                              </div>
                            )}

                            {/* Checklist Registral (7 itens) */}
                            <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-2.5 dark:border-white/10 dark:bg-white/[0.03]">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="text-[11px] font-bold text-slate-900 dark:text-white">
                                    Checklist Registral ({CHECKLIST_REGISTRAL_PADRAO.length})
                                  </span>
                                  {autoSaveChecklistState === 'saving' && (
                                    <span className="text-[10px] font-medium text-indigo-600 dark:text-indigo-300">
                                      Salvando...
                                    </span>
                                  )}
                                  {autoSaveChecklistState === 'saved' && (
                                    <span className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                                      Salvo automaticamente ✓
                                    </span>
                                  )}
                                  {autoSaveChecklistState === 'error' && (
                                    <span className="text-[10px] font-semibold text-rose-600 dark:text-rose-300">
                                      Erro ao salvar
                                    </span>
                                  )}
                                </div>
                                <div className="flex flex-wrap items-center gap-1.5">
                                  {Boolean(preAnalise?.checklistSugerido?.length) && (
                                    <button
                                      type="button"
                                      disabled={savingFiorix}
                                      onClick={() => void aplicarChecklistPreAnalise()}
                                      title="Reaplica as sugestões verificadas da IA apenas nos itens ainda pendentes, preservando marcações manuais."
                                      className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-purple-200 bg-purple-50 px-2 py-0.5 text-[10.5px] font-semibold text-purple-800 hover:bg-purple-600 hover:text-white disabled:opacity-60 dark:border-purple-500/30 dark:bg-purple-500/15 dark:text-purple-200"
                                    >
                                      <Sparkles className="h-3 w-3" />
                                      <span>Preencher pela Pré-Análise</span>
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    disabled={savingFiorix}
                                    onClick={() => {
                                      if (checklistAutoSaveTimerRef.current) {
                                        clearTimeout(checklistAutoSaveTimerRef.current);
                                        checklistAutoSaveTimerRef.current = null;
                                      }
                                      void patchDossieFiorix(
                                        { checklist: checklistDraft },
                                        'Checklist registral salvo.',
                                      );
                                    }}
                                    className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[10.5px] font-semibold text-indigo-800 hover:bg-indigo-600 hover:text-white dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-200"
                                  >
                                    <Save className="h-3 w-3" />
                                    <span>Salvar checklist</span>
                                  </button>
                                </div>
                              </div>

                              <div className="space-y-1.5">
                                {checklistDraft.map((item, idx) => {
                                  const sugeridoPelaIa = codigosChecklistIa.includes(item.codigo);
                                  const exigeVisual = CODIGOS_CONFERENCIA_VISUAL_OBRIGATORIA.has(
                                    item.codigo,
                                  );
                                  return (
                                  <div
                                    key={item.codigo}
                                    className="space-y-1 rounded-lg border border-slate-200 bg-slate-50/70 p-2 dark:border-white/10 dark:bg-white/[0.02]"
                                  >
                                    <div className="flex flex-wrap items-start justify-between gap-1.5">
                                      <div className="text-[11px] font-semibold leading-snug text-slate-800 dark:text-slate-200">
                                        {item.titulo}
                                      </div>
                                      <div className="flex flex-wrap items-center gap-1">
                                        {sugeridoPelaIa && (
                                          <span className="rounded-full border border-purple-200 bg-purple-50 px-1.5 py-0.5 text-[9.5px] font-semibold leading-none text-purple-800 dark:border-purple-500/30 dark:bg-purple-500/15 dark:text-purple-200">
                                            Sugerido pela IA
                                          </span>
                                        )}
                                        {exigeVisual && item.status === 'PENDENTE' && (
                                          <span className="rounded-full border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[9.5px] font-semibold leading-none text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-200">
                                            Conferência visual
                                          </span>
                                        )}
                                      </div>
                                    </div>
                                    <div className="text-[10px] text-slate-500 dark:text-slate-400">
                                      {item.baseLegal}
                                    </div>
                                    <div className="flex flex-wrap items-center gap-1">
                                      {(['OK', 'PENDENTE', 'IMPEDITIVO', 'N_A'] as ChecklistStatus[]).map(
                                        (st) => {
                                          const active = item.status === st;
                                          const cls =
                                            st === 'OK'
                                              ? active
                                                ? 'border-emerald-600 bg-emerald-600 text-white'
                                                : 'border-slate-200 bg-white text-slate-600 dark:border-white/10 dark:bg-white/5 dark:text-slate-300'
                                              : st === 'IMPEDITIVO'
                                                ? active
                                                  ? 'border-rose-600 bg-rose-600 text-white'
                                                  : 'border-slate-200 bg-white text-slate-600 dark:border-white/10 dark:bg-white/5 dark:text-slate-300'
                                                : st === 'PENDENTE'
                                                  ? active
                                                    ? 'border-amber-600 bg-amber-600 text-white'
                                                    : 'border-slate-200 bg-white text-slate-600 dark:border-white/10 dark:bg-white/5 dark:text-slate-300'
                                                  : active
                                                    ? 'border-slate-700 bg-slate-700 text-white'
                                                    : 'border-slate-200 bg-white text-slate-600 dark:border-white/10 dark:bg-white/5 dark:text-slate-300';
                                          return (
                                            <button
                                              key={st}
                                              type="button"
                                              onClick={() => {
                                                if (checklistAutoSaveTimerRef.current) {
                                                  clearTimeout(checklistAutoSaveTimerRef.current);
                                                  checklistAutoSaveTimerRef.current = null;
                                                }
                                                const nextChecklist = checklistDraft.map((c, cIdx) =>
                                                  cIdx === idx ? { ...c, status: st } : c,
                                                );
                                                setChecklistDraft(nextChecklist);
                                                setCodigosChecklistIa((prev) =>
                                                  prev.filter((cod) => cod !== item.codigo),
                                                );
                                                void salvarChecklistSilencioso(nextChecklist);
                                              }}
                                              className={`cursor-pointer rounded border px-1.5 py-0.5 text-[10px] font-bold transition ${cls}`}
                                            >
                                              {st === 'N_A' ? 'N/A' : st}
                                            </button>
                                          );
                                        },
                                      )}
                                      {item.status === 'IMPEDITIVO' && (
                                        <button
                                          type="button"
                                          onClick={() => void enviarItemChecklistParaNota(item)}
                                          className="ml-auto inline-flex cursor-pointer items-center gap-1 rounded border border-rose-300 bg-rose-50 px-1.5 py-0.5 text-[10px] font-semibold text-rose-800 transition hover:bg-rose-600 hover:text-white dark:border-rose-500/35 dark:bg-rose-500/15 dark:text-rose-200"
                                        >
                                          <Plus className="h-2.5 w-2.5" />
                                          <span>Levar p/ Nota Dev.</span>
                                        </button>
                                      )}
                                    </div>
                                    <input
                                      type="text"
                                      value={item.observacao}
                                      onChange={(e) => {
                                        const val = e.target.value;
                                        const nextChecklist = checklistDraft.map((c, cIdx) =>
                                          cIdx === idx ? { ...c, observacao: val } : c,
                                        );
                                        setChecklistDraft(nextChecklist);
                                        setCodigosChecklistIa((prev) =>
                                          prev.filter((cod) => cod !== item.codigo),
                                        );
                                        if (checklistAutoSaveTimerRef.current) {
                                          clearTimeout(checklistAutoSaveTimerRef.current);
                                        }
                                        checklistAutoSaveTimerRef.current = setTimeout(() => {
                                          void salvarChecklistSilencioso(nextChecklist);
                                        }, 800);
                                      }}
                                      placeholder="Observação interna (opcional)..."
                                      className="w-full rounded border border-slate-200 bg-white px-2 py-0.5 text-[11px] text-slate-800 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none dark:border-white/10 dark:bg-white/5 dark:text-slate-200 dark:placeholder:text-slate-500"
                                    />
                                  </div>
                                  );
                                })}
                              </div>
                            </div>

                            {/* Anotações Append-Only (WORM) */}
                            <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-2.5 dark:border-white/10 dark:bg-white/[0.03]">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="text-[11px] font-bold text-slate-900 dark:text-white">
                                  Anotações Imutáveis ({anotacoes.length})
                                </span>
                                <div className="flex items-center gap-2">
                                  {(contextoAnotacao.etapaSugerida || contextoAnotacao.refSugerida) && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        if (contextoAnotacao.etapaSugerida) {
                                          setNoteEtapaDraft(contextoAnotacao.etapaSugerida);
                                        }
                                        if (contextoAnotacao.refSugerida) {
                                          setNoteRefDraft(contextoAnotacao.refSugerida);
                                        }
                                      }}
                                      className="cursor-pointer text-[10px] font-semibold text-indigo-700 hover:underline dark:text-indigo-300"
                                    >
                                      Preencher contexto aberto
                                    </button>
                                  )}
                                  <span className="font-mono text-[9.5px] text-slate-400">
                                    Histórico protegido
                                  </span>
                                </div>
                              </div>

                              {noteRetificaId && (
                                <div className="flex items-center justify-between rounded border border-amber-300 bg-amber-50 px-2 py-1 text-[10.5px] text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
                                  <span>Retificando evento #{noteRetificaId.slice(-6)}</span>
                                  <button
                                    type="button"
                                    onClick={() => setNoteRetificaId(null)}
                                    className="cursor-pointer font-bold underline"
                                  >
                                    Cancelar
                                  </button>
                                </div>
                              )}

                              <div className="grid grid-cols-2 gap-1.5">
                                <select
                                  value={noteTipoDraft}
                                  onChange={(e) =>
                                    setNoteTipoDraft(e.target.value as NoteWriteType)
                                  }
                                  className="rounded border border-slate-200 bg-slate-50 px-1.5 py-1 text-[11px] text-slate-800 dark:border-white/10 dark:bg-white/5 dark:text-slate-200"
                                >
                                  <option value="CONFERENCIA">Conferência</option>
                                  <option value="DUVIDA">Dúvida</option>
                                  <option value="EXIGENCIA">Exigência</option>
                                  <option value="PARECER">Parecer</option>
                                  <option value="LIBERACAO">Liberação</option>
                                </select>
                                <input
                                  type="text"
                                  value={noteRefDraft}
                                  onChange={(e) => setNoteRefDraft(e.target.value)}
                                  placeholder="Pág. ou ato (ex: R.03)"
                                  className="rounded border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] text-slate-800 placeholder:text-slate-400 dark:border-white/10 dark:bg-white/5 dark:text-slate-200"
                                />
                              </div>
                              <input
                                type="text"
                                value={noteEtapaDraft}
                                onChange={(e) => setNoteEtapaDraft(e.target.value)}
                                placeholder="Etapa/documento (opcional)..."
                                className="w-full rounded border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] text-slate-800 placeholder:text-slate-400 dark:border-white/10 dark:bg-white/5 dark:text-slate-200"
                              />
                              <textarea
                                rows={2}
                                value={noteTextoDraft}
                                onFocus={() => {
                                  if (!noteEtapaDraft.trim() && contextoAnotacao.etapaSugerida) {
                                    setNoteEtapaDraft(contextoAnotacao.etapaSugerida);
                                  }
                                  if (!noteRefDraft.trim() && contextoAnotacao.refSugerida) {
                                    setNoteRefDraft(contextoAnotacao.refSugerida);
                                  }
                                }}
                                onChange={(e) => setNoteTextoDraft(e.target.value)}
                                placeholder="Registre anotação interna (não editável/apagável após salvar)..."
                                className="w-full rounded border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none dark:border-white/10 dark:bg-white/5 dark:text-white"
                              />
                              <button
                                type="button"
                                disabled={savingFiorix || !noteTextoDraft.trim()}
                                onClick={() => void registrarAnotacao()}
                                className="inline-flex w-full cursor-pointer items-center justify-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                              >
                                <Plus className="h-3.5 w-3.5" />
                                <span>Registrar anotação</span>
                              </button>

                              <div className="space-y-1.5 pt-1">
                                {anotacoes.map((an) => {
                                  const metaTipo = TIPO_ANOTACAO_META[an.tipoAnotacao] ?? {
                                    label: an.tipoAnotacao,
                                    badgeClass:
                                      'border-slate-200 bg-slate-100 text-slate-700 dark:border-white/10 dark:bg-white/5 dark:text-slate-300',
                                  };
                                  return (
                                    <div
                                      key={an.id}
                                      className="space-y-1 rounded-lg border border-slate-200 bg-slate-50 p-2 text-[11px] dark:border-white/10 dark:bg-white/[0.02]"
                                    >
                                      <div className="flex flex-wrap items-center justify-between gap-1">
                                        <span
                                          className={`rounded-full border px-1.5 py-0.5 text-[9.5px] font-bold leading-none ${metaTipo.badgeClass}`}
                                        >
                                          {metaTipo.label}
                                        </span>
                                        <span className="font-mono text-[9.5px] text-slate-500 dark:text-slate-400">
                                          {formatDateTimeCompactBr(an.createdAt)}
                                        </span>
                                      </div>
                                      <p className="whitespace-pre-wrap text-slate-800 dark:text-slate-200">
                                        {an.texto}
                                      </p>
                                      <div className="flex flex-wrap items-center justify-between gap-1 text-[9.5px] text-slate-500 dark:text-slate-400">
                                        <span>
                                          {an.usuarioNome}
                                          {an.referenciaPaginaOuAto
                                            ? ` · Ref.: ${an.referenciaPaginaOuAto}`
                                            : ''}
                                          {an.retificaAnotacaoId
                                            ? ` · Retifica #${an.retificaAnotacaoId.slice(-6)}`
                                            : ''}
                                        </span>
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setNoteRetificaId(an.id);
                                            setNoteTipoDraft('CONFERENCIA');
                                          }}
                                          className="cursor-pointer font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
                                        >
                                          Retificar
                                        </button>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          </>
                        )}
                      </div>
                    )}

                    {copilotTab === 'exame' && (() => {
                      const protoKeyAtivo = String(
                        dossie?.processo.numeroProtocoloExterno ||
                          dossie?.processo.protocoloLocal ||
                          '',
                      ).replace(/\D+/g, '');
                      const wfAtivo = protoKeyAtivo
                        ? webriWorkflowPorProtocolo[protoKeyAtivo]
                        : undefined;
                      const protocoloEmModoConsultaWebri = deveOcultarNaFilaPadraoAberta({
                        statusCanonico: dossieFiorix?.statusCanonico,
                        webriFaseCodigo: wfAtivo?.faseCodigo,
                        webriSituacao:
                          contraditorioWebri?.protocoloAtual?.situacao ??
                          dossie?.processo.webriResumo?.situacao ??
                          null,
                        webriDataUltimaReentrada:
                          contraditorioWebri?.protocoloAtual?.dataUltimaReentrada ??
                          dossie?.processo.webriResumo?.dataUltimaReentrada ??
                          null,
                        dossieUltimaAtividadeEm: dossieFiorix?.ultimaAtividadeEm ?? null,
                      });
                      return (
                      <>
                        {/* Assistente de Pré-Qualificação 1-Clique (Título × Matrícula) */}
                        <div className="space-y-2.5 rounded-xl border border-indigo-200 bg-white p-3 shadow-sm dark:border-indigo-500/30 dark:bg-[#0B1020]">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 text-[11.5px] font-bold text-slate-900 dark:text-white">
                                <Sparkles className="h-3.5 w-3.5 shrink-0 text-indigo-600 dark:text-indigo-400" />
                                <span>Assistente de Pré-Qualificação</span>
                              </div>
                              <p className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400">
                                Cruza partes, matrícula LV2, prioridade WebRI, Exame IA e Base Jurídica.
                              </p>
                            </div>
                            <button
                              type="button"
                              disabled={loadingPreAnalise}
                              onClick={() => void executarPreAnalise()}
                              className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-[11px] font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:opacity-60"
                            >
                              {loadingPreAnalise ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <Sparkles className="h-3.5 w-3.5" />
                              )}
                              <span>
                                {preAnalise
                                  ? protocoloEmModoConsultaWebri
                                    ? 'Reanalisar (exceção)'
                                    : 'Reanalisar'
                                  : protocoloEmModoConsultaWebri
                                    ? 'Analisar (exceção)'
                                    : 'Analisar Título × Matrícula'}
                              </span>
                            </button>
                          </div>

                          {protocoloEmModoConsultaWebri && (
                            <div className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[10.5px] leading-snug text-slate-600 dark:border-white/10 dark:bg-white/[0.04] dark:text-slate-300">
                              Modo consulta — protocolo já registrado, devolvido ou encerrado no WebRI. A IA do FIORIX não é executada automaticamente para economizar tempo e custo.
                            </div>
                          )}

                          {erroPreAnalise && (
                            <div className="rounded-lg border border-rose-300 bg-rose-50 px-2.5 py-1.5 text-[10.5px] text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-200">
                              {erroPreAnalise}
                            </div>
                          )}

                          {preAnalise && (
                            <div className="space-y-2.5 border-t border-slate-100 pt-2.5 text-[11px] dark:border-white/10">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span
                                    className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10.5px] font-bold ${
                                      preAnalise.veredito === 'APTO_PARA_REVISAO'
                                        ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300'
                                        : preAnalise.veredito === 'BLOQUEIO_PRIORIDADE_OU_ONUS'
                                          ? 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-500/35 dark:bg-amber-500/15 dark:text-amber-200'
                                          : 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-200'
                                    }`}
                                  >
                                    {preAnalise.veredito === 'BLOQUEIO_PRIORIDADE_OU_ONUS'
                                      ? 'Pendências de prioridade ou disponibilidade'
                                      : preAnalise.vereditoLabel}
                                  </span>
                                  {preAnalise.nivelConfianca && (
                                    <span
                                      title={
                                        preAnalise.nivelConfianca.motivosReducao.length > 0
                                          ? `Indica quantas fontes automáticas (título, matrícula LV2, WebRI e exame IA) foram lidas — não significa que o título está apto ou sem exigências. ${preAnalise.nivelConfianca.motivosReducao.join(' · ')}`
                                          : 'Indica quantas fontes automáticas (título, matrícula LV2, WebRI e exame IA) foram lidas — não significa que o título está apto ou sem exigências.'
                                      }
                                      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                                        preAnalise.nivelConfianca.faixa === 'ALTA'
                                          ? 'border-slate-300 bg-slate-100 text-slate-700 dark:border-white/15 dark:bg-white/[0.06] dark:text-slate-200'
                                          : preAnalise.nivelConfianca.faixa === 'MEDIA'
                                            ? 'border-amber-300 bg-amber-50/70 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200'
                                            : 'border-rose-300 bg-rose-50/70 text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300'
                                      }`}
                                    >
                                      {formatarSeloFontesLidas(preAnalise.nivelConfianca)}
                                    </span>
                                  )}
                                </div>
                                <span className="font-mono text-[9.5px] text-slate-500 dark:text-slate-400">
                                  {preAnalise.contadores.criticos} crít. · {preAnalise.contadores.atencao} aten. · {preAnalise.contadores.ok} ok · {preAnalise.duracaoMs} ms
                                </span>
                              </div>

                              <p className="leading-snug text-slate-700 dark:text-slate-200">
                                {preAnalise.sinteseExecutiva}
                              </p>

                              <div className="flex flex-wrap gap-1.5 pt-0.5">
                                {preAnalise.checklistSugerido?.length > 0 && (
                                  <button
                                    type="button"
                                    disabled={savingFiorix}
                                    onClick={() => void aplicarChecklistPreAnalise()}
                                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-[10.5px] font-semibold text-indigo-800 hover:bg-indigo-600 hover:text-white disabled:opacity-60 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-200"
                                  >
                                    <ClipboardCheck className="h-3 w-3" />
                                    <span>Aplicar Checklist</span>
                                  </button>
                                )}
                                {preAnalise.exigenciasSugeridas.length > 0 && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={aplicarExigenciasPreAnalise}
                                      className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[10.5px] font-semibold text-white hover:bg-emerald-700"
                                    >
                                      <Plus className="h-3 w-3" />
                                      <span>
                                        Aplicar na Nota ({preAnalise.exigenciasSugeridas.length})
                                      </span>
                                    </button>
                                    <button
                                      type="button"
                                      disabled={redigindoNotaIa}
                                      onClick={() => {
                                        const merged = mesclarExigenciasSemDuplicar(
                                          exigenciasDraft,
                                          preAnalise.exigenciasSugeridas,
                                        ).merged;
                                        setExigenciasDraft(merged);
                                        setCopilotTab('nota');
                                        void redigirNotaDevolutivaComIa({
                                          exigenciasOverride: merged,
                                        });
                                      }}
                                      className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-indigo-300 bg-indigo-50 px-2.5 py-1.5 text-[10.5px] font-semibold text-indigo-800 hover:bg-indigo-600 hover:text-white disabled:opacity-60 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-200"
                                    >
                                      {redigindoNotaIa ? (
                                        <Loader2 className="h-3 w-3 animate-spin" />
                                      ) : (
                                        <Sparkles className="h-3 w-3" />
                                      )}
                                      <span>Redigir Nota 7º RI</span>
                                    </button>
                                  </>
                                )}
                                <button
                                  type="button"
                                  disabled={salvandoParecerPreAnalise}
                                  onClick={() => void salvarParecerPreAnaliseNaTrilha()}
                                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[10.5px] font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-60 dark:border-white/10 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"
                                >
                                  {salvandoParecerPreAnalise ? (
                                    <Loader2 className="h-3 w-3 animate-spin" />
                                  ) : (
                                    <Save className="h-3 w-3" />
                                  )}
                                  <span>Salvar Parecer no Dossiê</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setMostrarDetalhesPreAnalise((prev) => !prev)}
                                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[10.5px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-white/15 dark:bg-white/[0.04] dark:text-slate-200 dark:hover:bg-white/10"
                                >
                                  <Eye className="h-3 w-3" />
                                  <span>
                                    {mostrarDetalhesPreAnalise
                                      ? 'Recolher detalhes'
                                      : `Ver detalhes da Pré-Qualificação (${preAnalise.divergencias.length} ponto${preAnalise.divergencias.length === 1 ? '' : 's'})`}
                                  </span>
                                </button>
                              </div>

                              {mostrarDetalhesPreAnalise && (
                                <div className="space-y-2.5 border-t border-slate-100 pt-2.5 dark:border-white/10">
                                  {divergenciasPreAnaliseOrdenadas.length > 0 && (
                                    <div className="space-y-1.5">
                                      <div className="text-[10px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                                        Pontos de Atenção e Divergências ({divergenciasPreAnaliseOrdenadas.length}) · Vermelhos → Amarelos
                                      </div>
                                      {divergenciasPreAnaliseOrdenadas.map((div) => (
                                        <div
                                          key={div.id}
                                          className={`rounded-lg border p-2 text-[10.5px] ${
                                            div.severidade === 'CRITICO'
                                              ? 'border-rose-200 bg-rose-50/70 dark:border-rose-500/30 dark:bg-rose-500/10'
                                              : 'border-amber-200 bg-amber-50/70 dark:border-amber-500/30 dark:bg-amber-500/10'
                                          }`}
                                        >
                                          <div className="flex flex-wrap items-center justify-between gap-1">
                                            <span className="font-bold text-slate-900 dark:text-white">
                                              {div.titulo}
                                            </span>
                                            <span className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[9px] font-semibold text-slate-600 dark:border-white/10 dark:bg-white/5 dark:text-slate-300">
                                              {div.origemLabel}
                                            </span>
                                          </div>
                                          <p className="mt-0.5 text-slate-700 dark:text-slate-300">
                                            {div.detalhe}
                                          </p>
                                          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[9.5px] text-slate-500 dark:text-slate-400">
                                            <span>{FATORES_EXIGENCIA_META[div.fator].label}</span>
                                            <span>· {div.baseLegalSugerida}</span>
                                            {div.referencia && <span>· {div.referencia}</span>}
                                            {div.codigoModelo7Ri && (
                                              <span
                                                className={`rounded border px-1.5 py-0.5 font-mono text-[9px] font-semibold ${
                                                  div.vigenciaModelo === 'REVISAO_NORMATIVA'
                                                    ? 'border-amber-300 bg-amber-100 text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/20 dark:text-amber-200'
                                                    : 'border-indigo-200 bg-indigo-50 text-indigo-800 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-200'
                                                }`}
                                              >
                                                Modelo 7º RI: {div.codigoModelo7Ri}
                                                {div.vigenciaModelo === 'REVISAO_NORMATIVA'
                                                  ? ' (revisar vigência)'
                                                  : ''}
                                              </span>
                                            )}
                                          </div>
                                        </div>
                                      ))}
                                    </div>
                                  )}

                                  {preAnalise.checagensOk.length > 0 && (
                                    <div className="space-y-1">
                                      {preAnalise.checagensOk.map((okItem) => (
                                        <div
                                          key={okItem.id}
                                          className="flex items-start gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50/70 px-2 py-1.5 text-[10.5px] text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200"
                                        >
                                          <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                                          <div>
                                            <span className="font-semibold">{okItem.titulo}:</span>{' '}
                                            <span>{okItem.detalhe}</span>
                                          </div>
                                        </div>
                                      ))}
                                    </div>
                                  )}

                                  {preAnalise.atosSugeridos.length > 0 && (
                                    <div className="space-y-1">
                                      <div className="text-[10px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                                        Atos Previstos ({preAnalise.atosSugeridos.length})
                                      </div>
                                      <div className="space-y-1">
                                        {preAnalise.atosSugeridos.slice(0, 5).map((ato, idx) => (
                                          <div
                                            key={`${ato.codigoPrevisto}-${idx}`}
                                            className="flex items-start justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-[10.5px] dark:border-white/10 dark:bg-white/5"
                                          >
                                            <div className="min-w-0">
                                              <span className="font-mono font-bold text-indigo-700 dark:text-indigo-300">
                                                {ato.codigoPrevisto}
                                              </span>
                                              {ato.matricula && (
                                                <span className="ml-1.5 text-[10px] text-slate-500 dark:text-slate-400">
                                                  Mat. {ato.matricula}
                                                </span>
                                              )}
                                              <p className="truncate font-medium text-slate-800 dark:text-slate-200">
                                                {ato.descricao}
                                              </p>
                                            </div>
                                            <span className="shrink-0 rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[9px] font-semibold text-slate-600 dark:border-white/10 dark:bg-[#0B1020] dark:text-slate-300">
                                              {ato.tipo === 'AVERBACAO' ? 'Averbação' : 'Registro'}
                                            </span>
                                          </div>
                                        ))}
                                      </div>
                                    </div>
                                  )}

                                  {preAnalise.fontesVerificadas.length > 0 && (
                                    <div className="flex flex-wrap gap-1">
                                      {preAnalise.fontesVerificadas.slice(0, 3).map((fc) => (
                                        <span
                                          key={fc.id}
                                          className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[9.5px] font-medium text-slate-700 dark:border-white/10 dark:bg-white/5 dark:text-slate-300"
                                        >
                                          {fc.identificacao} · {fc.codigoDispositivo}
                                        </span>
                                      ))}
                                    </div>
                                  )}

                                  {preAnalise.checklistSugerido?.length > 0 && (
                                    <div className="space-y-1">
                                      <div className="text-[10px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                                        Checklist Registral Sugerido ({preAnalise.checklistSugerido.length})
                                      </div>
                                      <div className="space-y-1">
                                        {preAnalise.checklistSugerido.map((chk) => (
                                          <div
                                            key={chk.codigo}
                                            className="flex items-start justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/80 px-2 py-1.5 text-[10px] dark:border-white/10 dark:bg-white/[0.03]"
                                          >
                                            <div className="min-w-0">
                                              <div className="font-semibold text-slate-800 dark:text-slate-200">
                                                {chk.titulo}
                                              </div>
                                              <div className="mt-0.5 text-slate-600 dark:text-slate-400">
                                                {chk.observacao}
                                              </div>
                                            </div>
                                            <div className="flex shrink-0 flex-col items-end gap-1">
                                              <span
                                                className={`rounded-full border px-1.5 py-0.5 text-[9px] font-bold leading-none ${statusSeloCorClasses(chk.statusSugerido)}`}
                                              >
                                                {chk.statusSugerido}
                                              </span>
                                              {chk.exigeConferenciaVisual && (
                                                <span className="rounded border border-amber-300 bg-amber-50 px-1 py-0.5 text-[8.5px] font-semibold leading-none text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-200">
                                                  Conferir .KEN
                                                </span>
                                              )}
                                            </div>
                                          </div>
                                        ))}
                                      </div>
                                    </div>
                                  )}

                                  {preAnalise.precedentesAcervo7Ri &&
                                    preAnalise.precedentesAcervo7Ri.length > 0 && (
                                      <div className="mt-2 space-y-1.5 rounded-lg border border-slate-200 bg-slate-50/80 p-2 dark:border-white/10 dark:bg-white/[0.02]">
                                        <div className="flex items-center justify-between gap-2 text-[10.5px] font-bold text-slate-800 dark:text-slate-200">
                                          <span>
                                            Precedentes reais no acervo do 7º RI (W:\DEVOLUCAO)
                                          </span>
                                          <span className="font-mono text-[9.5px] font-normal text-slate-500 dark:text-slate-400">
                                            {preAnalise.precedentesAcervo7Ri.length} encontrado(s)
                                          </span>
                                        </div>
                                        <div className="space-y-1">
                                          {preAnalise.precedentesAcervo7Ri.slice(0, 4).map((p) => {
                                            const vigBadge =
                                              p.statusVigenciaAcervo === 'ATUAL_2025_2026'
                                                ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-200'
                                                : p.statusVigenciaAcervo === 'RECENTE_2022_2024'
                                                  ? 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-200'
                                                  : 'border-slate-300 bg-slate-100 text-slate-700 dark:border-white/15 dark:bg-white/10 dark:text-slate-300';
                                            return (
                                              <div
                                                key={p.id}
                                                className="flex items-start justify-between gap-2 rounded-md border border-slate-200 bg-white p-1.5 text-[10px] dark:border-white/10 dark:bg-[#0B1020]"
                                              >
                                                <div className="min-w-0 flex-1 space-y-0.5">
                                                  <div className="flex flex-wrap items-center gap-1">
                                                    <span
                                                      className={`rounded-full border px-1.5 py-0.5 text-[8.5px] font-bold leading-none ${vigBadge}`}
                                                    >
                                                      {p.ultimoAno} · {p.frequenciaTotal}x
                                                    </span>
                                                    <span className="font-semibold text-slate-800 dark:text-slate-200">
                                                      {p.tituloCurto}
                                                    </span>
                                                  </div>
                                                  {p.normasCitadas.length > 0 && (
                                                    <div className="truncate text-[9.5px] text-slate-500 dark:text-slate-400">
                                                      {p.normasCitadas.slice(0, 3).join(' · ')}
                                                    </div>
                                                  )}
                                                </div>
                                                <button
                                                  type="button"
                                                  onClick={() => {
                                                    const ex = converterPrecedenteAcervoParaExigencia(p);
                                                    setExigenciasDraft((prev) =>
                                                      mesclarExigenciasSemDuplicar(prev, [ex]).merged,
                                                    );
                                                    showFiorixFeedback(
                                                      'ok',
                                                      `Precedente "${p.tituloCurto}" adicionado à Nota Devolutiva.`,
                                                    );
                                                  }}
                                                  className="shrink-0 cursor-pointer rounded border border-indigo-200 bg-indigo-50 px-1.5 py-0.5 text-[9.5px] font-semibold text-indigo-700 hover:bg-indigo-600 hover:text-white dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-200"
                                                >
                                                  + Nota
                                                </button>
                                              </div>
                                            );
                                          })}
                                        </div>
                                      </div>
                                    )}
                                </div>
                              )}
                            </div>
                          )}
                        </div>

                        {/* Resultado do Exame IA — Relatório Preliminar Resumido e Detalhado por Categorias (Vermelho → Amarelo → Verde) */}
                        {!dossie.exameMaisRecente || !exameIaOrganizado ? (
                          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-[11px] text-slate-600 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-400">
                            Nenhum exame encontrado em <code>historico_exames</code>.
                          </div>
                        ) : (
                          <div className="space-y-2.5 rounded-xl border border-slate-200 bg-white p-3 shadow-sm dark:border-white/10 dark:bg-[#0B1020]">
                            {/* Cabeçalho + Alternador Resumido / Detalhado */}
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                                <span className="text-[11.5px] font-bold text-slate-900 dark:text-white">
                                  {dossie.exameMaisRecente.naturezaNome || 'Exame SiplanIA'}
                                </span>
                                <span
                                  className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${statusSeloCorClasses(dossie.exameMaisRecente.statusGeral || 'PENDENTE')}`}
                                >
                                  {dossie.exameMaisRecente.statusGeral || 'PENDENTE'}
                                </span>
                              </div>
                              <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 dark:border-white/10 dark:bg-white/[0.04]">
                                <button
                                  type="button"
                                  onClick={() => setModoRelatorioExameIa('resumido')}
                                  className={`cursor-pointer rounded-md px-2.5 py-1 text-[10.5px] font-semibold transition ${
                                    modoRelatorioExameIa === 'resumido'
                                      ? 'bg-white text-slate-900 shadow-xs dark:bg-indigo-600 dark:text-white'
                                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                                  }`}
                                >
                                  Resumo Preliminar
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setFiltroNivelExameIa('TODOS');
                                    setModoRelatorioExameIa('detalhado');
                                  }}
                                  className={`cursor-pointer rounded-md px-2.5 py-1 text-[10.5px] font-semibold transition ${
                                    modoRelatorioExameIa === 'detalhado'
                                      ? 'bg-white text-slate-900 shadow-xs dark:bg-indigo-600 dark:text-white'
                                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                                  }`}
                                >
                                  Relatório Detalhado ({exameIaOrganizado.contadores.total})
                                </button>
                              </div>
                            </div>

                            {/* 3 Pílulas de contagem clicáveis na ordem estrita: Vermelho → Amarelo → Verde */}
                            <div className="flex flex-wrap items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setFiltroNivelExameIa('VERMELHO');
                                  setModoRelatorioExameIa('detalhado');
                                }}
                                className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-rose-200 bg-rose-50 px-2.5 py-1 text-[10.5px] font-semibold text-rose-800 transition hover:bg-rose-100 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-200"
                              >
                                <span className="h-2 w-2 rounded-full bg-rose-600" />
                                <span>
                                  {exameIaOrganizado.contadores.vermelhos}{' '}
                                  {exameIaOrganizado.contadores.vermelhos === 1
                                    ? 'Vermelho'
                                    : 'Vermelhos'}
                                </span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setFiltroNivelExameIa('AMARELO');
                                  setModoRelatorioExameIa('detalhado');
                                }}
                                className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-[10.5px] font-semibold text-amber-800 transition hover:bg-amber-100 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-200"
                              >
                                <span className="h-2 w-2 rounded-full bg-amber-500" />
                                <span>
                                  {exameIaOrganizado.contadores.amarelos}{' '}
                                  {exameIaOrganizado.contadores.amarelos === 1
                                    ? 'Amarelo'
                                    : 'Amarelos'}
                                </span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setFiltroNivelExameIa('VERDE');
                                  setModoRelatorioExameIa('detalhado');
                                }}
                                className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[10.5px] font-semibold text-emerald-800 transition hover:bg-emerald-100 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-200"
                              >
                                <span className="h-2 w-2 rounded-full bg-emerald-500" />
                                <span>
                                  {exameIaOrganizado.contadores.verdes}{' '}
                                  {exameIaOrganizado.contadores.verdes === 1
                                    ? 'Verde'
                                    : 'Verdes'}
                                </span>
                              </button>
                            </div>

                            {modoRelatorioExameIa === 'resumido' ? (
                              <div className="space-y-2 border-t border-slate-100 pt-2.5 text-[11px] dark:border-white/10">
                                {/* Síntese do relatório preliminar */}
                                <p className="rounded-lg border border-slate-200/80 bg-slate-50/80 px-2.5 py-2 leading-snug text-slate-700 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-200">
                                  {dossie.exameMaisRecente.resumoTexto ||
                                    `${exameIaOrganizado.contadores.vermelhos} ponto(s) crítico(s), ${exameIaOrganizado.contadores.amarelos} de atenção e ${exameIaOrganizado.contadores.verdes} conforme(s).`}
                                </p>

                                {/* Destaques ordenados: Vermelhos primeiro, depois Amarelos */}
                                {exameIaOrganizado.destaquesPreliminares.length > 0 ? (
                                  <div className="space-y-1.5">
                                    <div className="text-[10px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                                      Principais apontamentos (Vermelhos → Amarelos)
                                    </div>
                                    {exameIaOrganizado.destaquesPreliminares.map((item) => {
                                      const isVermelho = item.nivel === 'VERMELHO';
                                      return (
                                        <div
                                          key={item.id}
                                          className={`rounded-lg border px-2.5 py-2 text-[10.5px] ${
                                            isVermelho
                                              ? 'border-rose-200 bg-rose-50/70 dark:border-rose-500/30 dark:bg-rose-500/10'
                                              : 'border-amber-200 bg-amber-50/70 dark:border-amber-500/30 dark:bg-amber-500/10'
                                          }`}
                                        >
                                          <div className="flex flex-wrap items-center justify-between gap-1.5">
                                            <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                                              <span
                                                className={`h-2 w-2 shrink-0 rounded-full ${
                                                  isVermelho ? 'bg-rose-600' : 'bg-amber-500'
                                                }`}
                                              />
                                              <span className="font-bold text-slate-900 dark:text-white">
                                                {item.titulo}
                                              </span>
                                            </div>
                                            <span className="shrink-0 rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[9px] font-semibold text-slate-600 dark:border-white/10 dark:bg-white/5 dark:text-slate-300">
                                              {item.categoria}
                                            </span>
                                          </div>
                                          <p className="mt-0.5 line-clamp-2 leading-snug text-slate-700 dark:text-slate-300">
                                            {item.resumoCurto}
                                          </p>
                                        </div>
                                      );
                                    })}
                                  </div>
                                ) : (
                                  <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50/70 px-2.5 py-2 text-[10.5px] font-medium text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200">
                                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                                    <span>
                                      Nenhum apontamento vermelho ou amarelo identificado neste exame.
                                    </span>
                                  </div>
                                )}

                                {/* Faixa compacta para os verdes */}
                                {exameIaOrganizado.contadores.verdes > 0 && (
                                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50/60 px-2.5 py-1.5 text-[10.5px] text-emerald-900 dark:border-emerald-500/25 dark:bg-emerald-500/10 dark:text-emerald-200">
                                    <span className="inline-flex items-center gap-1.5 font-medium">
                                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                                      <span>
                                        {exameIaOrganizado.contadores.verdes}{' '}
                                        {exameIaOrganizado.contadores.verdes === 1
                                          ? 'item conforme (verde)'
                                          : 'itens conformes (verdes)'}
                                      </span>
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setFiltroNivelExameIa('VERDE');
                                        setModoRelatorioExameIa('detalhado');
                                      }}
                                      className="cursor-pointer font-semibold text-emerald-800 hover:underline dark:text-emerald-300"
                                    >
                                      Ver verdes →
                                    </button>
                                  </div>
                                )}

                                <button
                                  type="button"
                                  onClick={() => {
                                    setFiltroNivelExameIa('TODOS');
                                    setModoRelatorioExameIa('detalhado');
                                  }}
                                  className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2 text-[11px] font-semibold text-indigo-800 transition hover:bg-indigo-600 hover:text-white dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-200"
                                >
                                  <Layers className="h-3.5 w-3.5" />
                                  <span>
                                    Abrir Relatório Detalhado por Categorias (
                                    {exameIaOrganizado.contadores.total} itens)
                                  </span>
                                </button>
                              </div>
                            ) : (
                              <div className="space-y-3 border-t border-slate-100 pt-2.5 text-[11px] dark:border-white/10">
                                {/* Filtros rápidos por cor */}
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div className="flex flex-wrap items-center gap-1">
                                    {(
                                      [
                                        {
                                          id: 'TODOS' as const,
                                          label: `Todos (${exameIaOrganizado.contadores.total})`,
                                        },
                                        {
                                          id: 'VERMELHO' as const,
                                          label: `Vermelhos (${exameIaOrganizado.contadores.vermelhos})`,
                                        },
                                        {
                                          id: 'AMARELO' as const,
                                          label: `Amarelos (${exameIaOrganizado.contadores.amarelos})`,
                                        },
                                        {
                                          id: 'VERDE' as const,
                                          label: `Verdes (${exameIaOrganizado.contadores.verdes})`,
                                        },
                                      ] as const
                                    ).map((filtro) => (
                                      <button
                                        key={filtro.id}
                                        type="button"
                                        onClick={() => setFiltroNivelExameIa(filtro.id)}
                                        className={`cursor-pointer rounded-full border px-2.5 py-0.5 text-[10px] font-semibold transition ${
                                          filtroNivelExameIa === filtro.id
                                            ? 'border-slate-900 bg-slate-900 text-white dark:border-indigo-500 dark:bg-indigo-600'
                                            : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-white/10 dark:bg-white/[0.04] dark:text-slate-300'
                                        }`}
                                      >
                                        {filtro.label}
                                      </button>
                                    ))}
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => setModoRelatorioExameIa('resumido')}
                                    className="cursor-pointer text-[10.5px] font-semibold text-indigo-700 hover:underline dark:text-indigo-300"
                                  >
                                    ← Voltar ao Resumo
                                  </button>
                                </div>

                                {/* Grupos em ordem estrita: Vermelhos → Amarelos → Verdes */}
                                {exameIaOrganizado.gruposPorNivel
                                  .filter(
                                    (grupo) =>
                                      grupo.total > 0 &&
                                      (filtroNivelExameIa === 'TODOS' ||
                                        grupo.nivel === filtroNivelExameIa),
                                  )
                                  .map((grupo) => {
                                    const estiloGrupo =
                                      grupo.nivel === 'VERMELHO'
                                        ? {
                                            box: 'border-rose-200 bg-rose-50/40 dark:border-rose-500/25 dark:bg-rose-500/5',
                                            header: 'text-rose-900 dark:text-rose-200',
                                            dot: 'bg-rose-600',
                                            item: 'border-rose-200/80 bg-white dark:border-rose-500/25 dark:bg-[#0B1020]',
                                            badge:
                                              'border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-200',
                                          }
                                        : grupo.nivel === 'AMARELO'
                                          ? {
                                              box: 'border-amber-200 bg-amber-50/40 dark:border-amber-500/25 dark:bg-amber-500/5',
                                              header: 'text-amber-900 dark:text-amber-200',
                                              dot: 'bg-amber-500',
                                              item: 'border-amber-200/80 bg-white dark:border-amber-500/25 dark:bg-[#0B1020]',
                                              badge:
                                                'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-200',
                                            }
                                          : {
                                              box: 'border-emerald-200 bg-emerald-50/40 dark:border-emerald-500/25 dark:bg-emerald-500/5',
                                              header: 'text-emerald-900 dark:text-emerald-200',
                                              dot: 'bg-emerald-500',
                                              item: 'border-emerald-200/80 bg-white dark:border-emerald-500/25 dark:bg-[#0B1020]',
                                              badge:
                                                'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-200',
                                            };

                                    return (
                                      <div
                                        key={grupo.nivel}
                                        className={`space-y-2.5 rounded-xl border p-2.5 ${estiloGrupo.box}`}
                                      >
                                        <div className="flex flex-wrap items-center justify-between gap-1">
                                          <div className={`flex items-center gap-1.5 text-[11px] font-bold ${estiloGrupo.header}`}>
                                            <span className={`h-2.5 w-2.5 rounded-full ${estiloGrupo.dot}`} />
                                            <span>{grupo.rotulo}</span>
                                          </div>
                                          <span className="font-mono text-[10px] font-semibold text-slate-600 dark:text-slate-400">
                                            {grupo.total} item{grupo.total === 1 ? '' : 's'}
                                          </span>
                                        </div>
                                        <p className="text-[10px] text-slate-600 dark:text-slate-400">
                                          {grupo.subtitulo}
                                        </p>

                                        <div className="space-y-2">
                                          {grupo.categorias.map((cat) => (
                                            <div key={cat.categoria} className="space-y-1.5">
                                              <div className="flex items-center justify-between border-b border-slate-200/70 pb-0.5 text-[10px] font-bold uppercase tracking-wide text-slate-600 dark:border-white/10 dark:text-slate-300">
                                                <span>{cat.categoria}</span>
                                                <span className="font-mono font-normal text-slate-500">
                                                  {cat.itens.length}
                                                </span>
                                              </div>
                                              {cat.itens.map((item) => (
                                                <div
                                                  key={item.id}
                                                  className={`rounded-lg border p-2.5 text-[10.5px] ${estiloGrupo.item}`}
                                                >
                                                  <div className="flex flex-wrap items-start justify-between gap-1.5">
                                                    <span className="font-semibold text-slate-900 dark:text-white">
                                                      {item.titulo}
                                                    </span>
                                                    <div className="flex flex-wrap items-center gap-1">
                                                      {item.obrigatoria && (
                                                        <span className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[9px] font-semibold text-slate-600 dark:border-white/10 dark:bg-white/5 dark:text-slate-300">
                                                          Obrigatória
                                                        </span>
                                                      )}
                                                      {item.gerarAverbacao && (
                                                        <span className="rounded border border-indigo-200 bg-indigo-50 px-1.5 py-0.5 text-[9px] font-semibold text-indigo-800 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-200">
                                                          Gera averbação
                                                        </span>
                                                      )}
                                                      <span
                                                        className={`rounded border px-1.5 py-0.5 text-[9px] font-semibold ${estiloGrupo.badge}`}
                                                      >
                                                        {item.corOriginal}
                                                      </span>
                                                    </div>
                                                  </div>
                                                  {item.respostaCompleta && (
                                                    <p className="mt-1 whitespace-pre-line leading-relaxed text-slate-700 dark:text-slate-300">
                                                      {item.respostaCompleta}
                                                    </p>
                                                  )}
                                                  {(item.documentoEncontrado ||
                                                    item.trechoDocumento) && (
                                                    <div className="mt-1.5 rounded border border-slate-200/80 bg-slate-50 px-2 py-1 text-[9.5px] text-slate-600 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-400">
                                                      {item.documentoEncontrado && (
                                                        <span className="font-medium text-slate-700 dark:text-slate-300">
                                                          {item.documentoEncontrado}
                                                          {item.paginaEncontrado
                                                            ? ` · pág. ${item.paginaEncontrado}`
                                                            : ''}
                                                        </span>
                                                      )}
                                                      {item.trechoDocumento && (
                                                        <p className="mt-0.5 italic">
                                                          “{item.trechoDocumento}”
                                                        </p>
                                                      )}
                                                    </div>
                                                  )}
                                                </div>
                                              ))}
                                            </div>
                                          ))}
                                        </div>
                                      </div>
                                    );
                                  })}

                                {exameIaOrganizado.gruposPorNivel.every(
                                  (grupo) =>
                                    grupo.total === 0 ||
                                    (filtroNivelExameIa !== 'TODOS' &&
                                      grupo.nivel !== filtroNivelExameIa),
                                ) && (
                                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-center text-[10.5px] text-slate-500 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-400">
                                    Nenhum item encontrado para o filtro selecionado.
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        )}

                        {/* Consultor Jurídico Contextual (fiorix_ia Closed-Book) */}
                        <div className="space-y-2 rounded-xl border border-indigo-200 bg-indigo-50/60 p-2.5 dark:border-indigo-500/30 dark:bg-indigo-500/10">
                          <div className="flex flex-wrap items-center justify-between gap-1.5">
                            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-indigo-900 dark:text-indigo-200">
                              <Sparkles className="h-3.5 w-3.5 shrink-0" />
                              <span>Consultor Jurídico IA (fiorix_ia)</span>
                            </span>
                            <Link
                              href="/qualificacao-registral/base-ia"
                              className="text-[10px] font-semibold text-indigo-700 hover:underline dark:text-indigo-300"
                            >
                              Base IA →
                            </Link>
                          </div>

                          <div className="flex gap-1.5">
                            <input
                              type="text"
                              value={iaPergunta}
                              onChange={(e) => setIaPergunta(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  void consultarBaseJuridicaIa();
                                }
                              }}
                              placeholder="Perguntar sobre LRP, NSCGJ, CNJ, ITNs..."
                              className="min-w-0 flex-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none dark:border-white/10 dark:bg-white/5 dark:text-white"
                            />
                            <button
                              type="button"
                              disabled={iaConsultando || iaPergunta.trim().length < 3}
                              onClick={() => void consultarBaseJuridicaIa()}
                              className="shrink-0 cursor-pointer rounded-md bg-indigo-600 px-2.5 py-1 text-[10.5px] font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                            >
                              {iaConsultando ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : (
                                'Consultar'
                              )}
                            </button>
                          </div>

                          <div className="flex flex-wrap gap-1">
                            {[
                              'Prioridade e contraditório',
                              'Continuidade / Especialidade',
                              'ITBI / Reforma 2027',
                            ].map((chip) => (
                              <button
                                key={chip}
                                type="button"
                                onClick={() => void consultarBaseJuridicaIa(chip)}
                                className="cursor-pointer rounded-full border border-indigo-200 bg-white px-2 py-0.5 text-[9.5px] font-semibold text-indigo-800 hover:bg-indigo-100 dark:border-indigo-500/30 dark:bg-white/5 dark:text-indigo-200"
                              >
                                {chip}
                              </button>
                            ))}
                          </div>

                          {iaErro && (
                            <div className="rounded border border-rose-300 bg-white px-2 py-1 text-[10.5px] text-rose-800 dark:border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-200">
                              {iaErro}
                            </div>
                          )}

                          {iaResposta && (
                            <div className="space-y-1.5 rounded-lg border border-indigo-200 bg-white p-2.5 text-[11px] dark:border-white/10 dark:bg-[#0B1020]">
                              <div className="flex items-center justify-between gap-1 text-[9.5px] text-slate-500 dark:text-slate-400">
                                <span className="font-semibold text-indigo-700 dark:text-indigo-300">
                                  {iaResposta.modoBusca === 'HIBRIDO_PGVECTOR_RRF'
                                    ? 'pgvector + RRF'
                                    : 'FTS Closed-Book'}
                                </span>
                                <span className="font-mono">{iaResposta.duracaoMs} ms</span>
                              </div>
                              <p className="leading-snug text-slate-800 dark:text-slate-200">
                                {iaResposta.respostaObjetiva}
                              </p>
                              {iaResposta.fontesCitadas.length > 0 && (
                                <div className="flex flex-wrap gap-1">
                                  {iaResposta.fontesCitadas.slice(0, 3).map((fc) => (
                                    <span
                                      key={fc.id}
                                      className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[9.5px] font-medium text-slate-700 dark:border-white/10 dark:bg-white/5 dark:text-slate-300"
                                    >
                                      {fc.identificacao} · {fc.codigoDispositivo}
                                    </span>
                                  ))}
                                </div>
                              )}
                              {iaResposta.sugestaoExigencia && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    const sug = iaResposta.sugestaoExigencia!;
                                    setExigenciasDraft((prev) => [
                                      ...prev,
                                      {
                                        id: `ia-rag-${Date.now()}`,
                                        fator: sug.fator,
                                        titulo: sug.titulo,
                                        descricao: sug.descricao,
                                        baseLegal: sug.baseLegal,
                                        conferirVigencia: true,
                                      },
                                    ]);
                                    setCopilotTab('nota');
                                    showFiorixFeedback(
                                      'ok',
                                      'Sugestão fundamentada enviada para a Nota Devolutiva.',
                                    );
                                  }}
                                  className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-emerald-300 bg-emerald-50 px-2 py-1 text-[10px] font-semibold text-emerald-800 hover:bg-emerald-600 hover:text-white dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-200"
                                >
                                  + Usar na Nota Dev.
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      </>
                      );
                    })()}

                    {copilotTab === 'atos' && (
                      <>
                        {/* Banner compacto e acionável de Gate Humano */}
                        <div className="space-y-2.5 rounded-xl border border-indigo-200 bg-indigo-50/70 p-3 dark:border-indigo-500/30 dark:bg-indigo-500/10">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-indigo-900 dark:text-indigo-200">
                              <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                              <span>[PRÉVIA / NÃO ASSENTADA] — Aprovação Humana Obrigatória</span>
                            </span>
                            <span className="rounded-full border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300">
                              .KEN protegido · Somente leitura
                            </span>
                          </div>

                          <div
                            className={
                              studioFocus === 'painel3'
                                ? 'grid gap-2 md:grid-cols-3'
                                : 'grid gap-1.5'
                            }
                          >
                            <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] dark:border-white/10 dark:bg-white/5">
                              <span className="text-slate-500 dark:text-slate-400">
                                Outorga (Lei 8.935/94)
                              </span>
                              <span
                                className={`font-semibold ${
                                  canHomologarGate
                                    ? 'text-emerald-700 dark:text-emerald-300'
                                    : 'text-slate-700 dark:text-slate-300'
                                }`}
                              >
                                {canHomologarGate
                                  ? `Ativa (${papelRegistral})`
                                  : `Consulta (${papelSistema})`}
                              </span>
                            </div>

                            <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] dark:border-white/10 dark:bg-white/5">
                              <span className="text-slate-500 dark:text-slate-400">
                                Contraditório WebRI
                              </span>
                              <div className="flex items-center gap-1.5">
                                {contraditorioWebri && (
                                  <span
                                    className={`rounded-full border px-1.5 py-0.5 text-[9.5px] font-bold leading-none ${
                                      contraditorioWebri.semaforo === 'VERDE'
                                        ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300'
                                        : contraditorioWebri.semaforo === 'VERMELHO'
                                        ? 'border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300'
                                        : 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300'
                                    }`}
                                  >
                                    {contraditorioWebri.semaforo === 'VERDE'
                                      ? 'Livre WebRI'
                                      : contraditorioWebri.semaforo === 'VERMELHO'
                                      ? 'Alerta Crítico'
                                      : 'Atenção WebRI'}
                                  </span>
                                )}
                                {contraditorioLiveOk ? (
                                  <span className="inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-300">
                                    <CheckCircle2 className="h-3 w-3" />
                                    Confirmado
                                  </span>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setCopilotTab('contraditorio')}
                                    className="cursor-pointer font-semibold text-amber-700 underline decoration-amber-400 underline-offset-2 hover:text-amber-900 dark:text-amber-300 dark:hover:text-amber-200"
                                  >
                                    Confirmar agora →
                                  </button>
                                )}
                              </div>
                            </div>

                            {contraditorioWebri?.semaforo === 'VERMELHO' && (
                              <button
                                type="button"
                                onClick={() => setCopilotTab('contraditorio')}
                                className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg border border-rose-300 bg-rose-50 px-2.5 py-1.5 text-left text-[11px] font-semibold text-rose-900 hover:bg-rose-100 dark:border-rose-500/40 dark:bg-rose-500/15 dark:text-rose-200 ${
                                  studioFocus === 'painel3' ? 'md:col-span-3' : ''
                                }`}
                              >
                                <span className="inline-flex items-center gap-1.5">
                                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                                  <span>
                                    Atenção: Contraditório ao vivo no WebRI sinalizou impedimento ou concorrência — revisar aba Contrad. antes de homologar.
                                  </span>
                                </span>
                                <span className="shrink-0 underline">Ver →</span>
                              </button>
                            )}

                            <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] dark:border-white/10 dark:bg-white/5">
                              <span className="text-slate-500 dark:text-slate-400">
                                Lavratura / Selo
                              </span>
                              <span className="font-semibold text-indigo-700 dark:text-indigo-300">
                                Exclusiva no WebRI
                              </span>
                            </div>
                          </div>
                        </div>

                        {/* Barra do Motor Redator Multi-Ato FIORIX 7º RI (Pré-WebRI) */}
                        <div className="space-y-2 rounded-xl border border-violet-200 bg-violet-50/70 px-3 py-2.5 text-[11px] dark:border-violet-500/30 dark:bg-violet-500/10">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <div className="font-bold text-violet-950 dark:text-violet-100">
                                Motor Redator Multi-Ato 7º RI (200 Prompts + Linter)
                              </div>
                              <div className="text-[10.5px] text-violet-800/80 dark:text-violet-200/80">
                                Redige atos antes mesmo do WebRI usando as 10 regras anti-erro do 7º RI e gera .RTF pronto para o Editor WebRI.
                              </div>
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              {minutaConsolidada.qtdIncompletos > 0 && (
                                <button
                                  type="button"
                                  disabled={redigindoAtos}
                                  onClick={() =>
                                    void redigirAtosComIa7Ri({
                                      apenasIncompletosOuNovos: true,
                                      preferenciaModelo: 'PRO',
                                    })
                                  }
                                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-amber-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
                                >
                                  {redigindoAtos && !redigindoAtoId ? (
                                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                  ) : (
                                    <Sparkles className="h-3.5 w-3.5" />
                                  )}
                                  <span>
                                    Preencher {minutaConsolidada.qtdIncompletos} ato(s) vazio(s)
                                  </span>
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={redigindoAtos}
                                onClick={() =>
                                  void redigirAtosComIa7Ri({ preferenciaModelo: 'PRO' })
                                }
                                className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-violet-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-violet-700 disabled:opacity-50"
                              >
                                {redigindoAtos && !redigindoAtoId ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                  <Sparkles className="h-3.5 w-3.5" />
                                )}
                                <span>
                                  {redigindoAtos && !redigindoAtoId
                                    ? 'Redigindo atos...'
                                    : 'Redigir Atos com IA 7º RI'}
                                </span>
                              </button>
                            </div>
                          </div>
                          {resumoRedacaoIa && (
                            <div className="flex flex-wrap items-center gap-2 border-t border-violet-200/80 pt-1.5 text-[10.5px] text-violet-900 dark:border-violet-500/20 dark:text-violet-200">
                              <span
                                className={`rounded-full border px-2 py-0.5 font-semibold ${
                                  resumoRedacaoIa.scoreMedioLinter >= 85
                                    ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300'
                                    : 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300'
                                }`}
                              >
                                Linter 7º RI: {resumoRedacaoIa.scoreMedioLinter}/100
                              </span>
                              <span className="font-mono text-[10px]">
                                {resumoRedacaoIa.modeloPrincipal} · {(resumoRedacaoIa.duracaoMs / 1000).toFixed(1)}s
                              </span>
                              {resumoRedacaoIa.promptsUtilizados.length > 0 && (
                                <span className="truncate text-[10px]">
                                  Prompts: {resumoRedacaoIa.promptsUtilizados.join(', ')}
                                </span>
                              )}
                            </div>
                          )}
                        </div>

                        {(dossie.atos.length > 1 || atosGeradosFiorix.length > 0) && (
                          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-indigo-200 bg-indigo-50/80 px-3 py-2 text-[11px] dark:border-indigo-500/30 dark:bg-indigo-500/10">
                            <span className="font-semibold text-indigo-900 dark:text-indigo-200">
                              {dossie.atos.length} ato(s) SiplanIA
                              {atosGeradosFiorix.filter((a) => a.atoSiplaniaId === null).length > 0
                                ? ` + ${atosGeradosFiorix.filter((a) => a.atoSiplaniaId === null).length} novo(s) Pré-WebRI`
                                : ''}
                              {minutaConsolidada.qtdIncompletos > 0
                                ? ` · ${minutaConsolidada.qtdIncompletos} com minuta pendente`
                                : ''}
                            </span>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <button
                                type="button"
                                disabled={exportingRtfKey === 'todos-atos-rtf'}
                                onClick={() => {
                                  const payloadAtos = [
                                    ...atosGeradosFiorix
                                      .filter((a) => a.atoSiplaniaId === null && a.tipoAto === 'AVERBACAO')
                                      .map((a) => ({
                                        codigoAto: a.codigoPrevisto,
                                        tipoAto: 'Averbação',
                                        nomeNegocio: a.nomeNegocio,
                                        textoMinuta: a.textoMinuta,
                                      })),
                                    ...minutaConsolidada.itens.map((it) => ({
                                      codigoAto: it.codigoAto,
                                      tipoAto: it.tipoAto,
                                      nomeNegocio: it.nomeNegocio,
                                      textoMinuta: it.textoPlano || it.textoOuRtf,
                                    })),
                                    ...atosGeradosFiorix
                                      .filter((a) => a.atoSiplaniaId === null && a.tipoAto !== 'AVERBACAO')
                                      .map((a) => ({
                                        codigoAto: a.codigoPrevisto,
                                        tipoAto: 'Registro',
                                        nomeNegocio: a.nomeNegocio,
                                        textoMinuta: a.textoMinuta,
                                      })),
                                  ].filter((a) => a.textoMinuta.trim());
                                  void exportarRtfWebri({
                                    key: 'todos-atos-rtf',
                                    atos: payloadAtos,
                                  });
                                }}
                                className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-violet-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-violet-800 hover:bg-violet-600 hover:text-white disabled:opacity-50 dark:border-violet-500/40 dark:bg-white/5 dark:text-violet-200"
                              >
                                {exportingRtfKey === 'todos-atos-rtf' ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                  <FileDown className="h-3.5 w-3.5" />
                                )}
                                <span>Exportar .RTF (Editor WebRI)</span>
                              </button>
                              <button
                                type="button"
                                disabled={exportingDocxKey === 'todos-atos'}
                                onClick={() => void exportarTodosAtosDocx('todos-atos')}
                                className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                              >
                                {exportingDocxKey === 'todos-atos' ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                  <FileDown className="h-3.5 w-3.5" />
                                )}
                                <span>Exportar todos (.docx)</span>
                              </button>
                            </div>
                          </div>
                        )}

                        {atosGeradosFiorix.filter((a) => a.atoSiplaniaId === null).length > 0 && (
                          <div className="space-y-2.5">
                            <div className="text-[11px] font-bold uppercase tracking-wider text-violet-800 dark:text-violet-300">
                              Atos Novos Gerados pelo FIORIX (Pré-WebRI)
                            </div>
                            {atosGeradosFiorix
                              .filter((a) => a.atoSiplaniaId === null)
                              .map((novo) => (
                                <div
                                  key={novo.chaveLocal}
                                  className="overflow-hidden rounded-2xl border border-violet-300 bg-white shadow-sm dark:border-violet-500/40 dark:bg-[#0B1020]"
                                >
                                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-violet-200 bg-violet-50/70 p-3 dark:border-violet-500/30 dark:bg-violet-500/10">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <span className="rounded-lg bg-violet-700 px-2.5 py-1 font-mono text-xs font-bold leading-none text-white">
                                        {novo.codigoPrevisto}
                                      </span>
                                      <span className="text-xs font-bold text-slate-900 dark:text-white">
                                        {novo.nomeNegocio}
                                      </span>
                                      <span className="rounded-full border border-violet-300 bg-white px-2 py-0.5 text-[10px] font-semibold text-violet-800 dark:border-violet-500/40 dark:bg-violet-500/20 dark:text-violet-200">
                                        Pré-WebRI
                                      </span>
                                      <span
                                        className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                                          novo.linter.score >= 85
                                            ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300'
                                            : 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300'
                                        }`}
                                      >
                                        Linter {novo.linter.score}/100
                                      </span>
                                    </div>
                                    <div className="flex items-center gap-1">
                                      <button
                                        type="button"
                                        disabled={exportingRtfKey === novo.chaveLocal}
                                        onClick={() =>
                                          void exportarRtfWebri({
                                            key: novo.chaveLocal,
                                            atos: [
                                              {
                                                codigoAto: novo.codigoPrevisto,
                                                tipoAto: novo.tipoAto === 'AVERBACAO' ? 'Averbação' : 'Registro',
                                                nomeNegocio: novo.nomeNegocio,
                                                textoMinuta: novo.textoMinuta,
                                              },
                                            ],
                                          })
                                        }
                                        className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-violet-300 bg-white px-2 py-1 text-[11px] font-semibold text-violet-800 hover:bg-violet-600 hover:text-white dark:border-violet-500/30 dark:bg-white/5 dark:text-violet-200"
                                      >
                                        <FileDown className="h-3.5 w-3.5" />
                                        <span>.RTF WebRI</span>
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => void copiarTextoSeguro(novo.textoMinuta)}
                                        className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-white/10 dark:bg-white/5 dark:text-slate-200"
                                      >
                                        <Copy className="h-3.5 w-3.5" />
                                        <span>Copiar</span>
                                      </button>
                                    </div>
                                  </div>
                                  <div className="space-y-2 p-3">
                                    <p className="text-[11px] text-slate-600 dark:text-slate-400">
                                      <strong>Motivo:</strong> {novo.motivo}
                                      {novo.promptSlugUtilizado ? ` · Prompt: ${novo.promptSlugUtilizado}` : ''}
                                      {novo.codigoItn004 ? ` · ITN 004: ${novo.codigoItn004}` : ''}
                                    </p>
                                    <pre className="whitespace-pre-wrap rounded-xl border border-slate-200 bg-slate-50 p-3 font-serif text-[12.5px] leading-relaxed text-slate-900 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-100">
                                      {novo.textoMinuta}
                                    </pre>
                                    {(novo.naoInformadosMarcados.length > 0 ||
                                      novo.pendenciasMarcadas.length > 0 ||
                                      novo.linter.errors.length > 0 ||
                                      novo.linter.warnings.length > 0) && (
                                      <div className="space-y-1 rounded-lg border border-amber-200 bg-amber-50/70 p-2 text-[10.5px] text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
                                        {[...novo.naoInformadosMarcados, ...novo.pendenciasMarcadas].map(
                                          (m, idx) => (
                                            <div key={`m-${idx}`}>• {m}</div>
                                          ),
                                        )}
                                        {novo.linter.errors.map((e, idx) => (
                                          <div key={`e-${idx}`} className="font-semibold text-rose-700 dark:text-rose-300">
                                            [Erro Linter] {e.message}
                                          </div>
                                        ))}
                                        {novo.linter.warnings.map((w, idx) => (
                                          <div key={`w-${idx}`}>[Aviso Linter] {w.message}</div>
                                        ))}
                                      </div>
                                    )}
                                  </div>
                                </div>
                              ))}
                          </div>
                        )}

                        {resumoOutrosAtosEditor && (
                          <div className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50/90 px-3 py-2 text-[11px] leading-snug text-amber-950 dark:border-amber-500/35 dark:bg-amber-500/10 dark:text-amber-100">
                            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700 dark:text-amber-300" />
                            <div>
                              <strong>Outros atos em elaboração no Editor WebRI</strong> (
                              {resumoOutrosAtosEditor.itens.map((oa) => oa.codigoAto).join(', ')}) —{' '}
                              {resumoOutrosAtosEditor.avisoJuridicoDestaque} Confira a numeração
                              sequencial e a ordem de prioridade (arts. 186 e 191 da Lei nº
                              6.015/1973) antes da lavratura definitiva.
                            </div>
                          </div>
                        )}

                        {/* Fase B: Texto Oficial do Editor WebRI (SRVSQL\WEBRI ao vivo · 100% Read-Only) */}
                        {(() => {
                          const protoAtualStr = String(
                            contraditorioWebri?.protocoloAtual?.protocolo ??
                              dossie.processo.numeroProtocoloExterno ??
                              dossie.processo.protocoloLocal ??
                              '',
                          ).replace(/\D+/g, '');
                          const atosWebriComTexto = (contraditorioWebri?.protocoloAtual?.atosEditorWebri ?? []).filter(
                            (aw) => Boolean(aw.textoPuro && aw.textoPuro.trim().length > 0),
                          );
                          const atosWebri = atosWebriComTexto.filter(
                            (aw) =>
                              !detectarConteudoDeOutraPrenotacao(aw.textoPuro, protoAtualStr)
                                .pertenceAOutraPrenotacao,
                          );
                          const atosWebriOutrasPrenotacoes = atosWebriComTexto
                            .map((aw) => ({
                              aw,
                              check: detectarConteudoDeOutraPrenotacao(aw.textoPuro, protoAtualStr),
                            }))
                            .filter((x) => x.check.pertenceAOutraPrenotacao);
                          if (atosWebri.length === 0 && atosWebriOutrasPrenotacoes.length === 0) {
                            return null;
                          }
                          const findMatchingDossieAto = (aw: QualificacaoWebriAtoEditorDTO) => {
                            const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
                            const cod = norm(aw.codigoAto);
                            return (
                              dossie.atos.find((a) => {
                                const rs = resolucaoSequenciaPorAtoId[a.id];
                                const m = formatAtoMetadata(
                                  rs?.sequenciaEfetiva ? { ...a, sequencia: rs.sequenciaEfetiva } : a,
                                );
                                return norm(m.codigoAto) === cod || String(m.matriculaNumero || '') === String(aw.matricula);
                              }) ??
                              dossie.atos.find((a) => isTemplateIncompletoSiplania(a.ultimaVersaoTexto || a.notaRegistroTexto || '')) ??
                              dossie.atos[0] ??
                              null
                            );
                          };
                          const selecionarMelhorAtoGerado = (
                            lista: readonly AtoGerado7RiDTO[],
                            aw: QualificacaoWebriAtoEditorDTO,
                          ): AtoGerado7RiDTO | null => {
                            const validos = lista.filter(
                              (g) => Boolean(g.textoMinuta && g.textoMinuta.trim().length >= 30),
                            );
                            if (validos.length === 0) return null;
                            const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
                            const cod = norm(aw.codigoAto);
                            const exato = validos.find((g) => norm(g.codigoPrevisto) === cod);
                            if (exato) return exato;
                            if (aw.negocioNome) {
                              const negAlvo = norm(aw.negocioNome);
                              const porNegocio = validos.find((g) => {
                                const ng = norm(g.nomeNegocio || '');
                                return ng.length > 0 && (ng.includes(negAlvo) || negAlvo.includes(ng));
                              });
                              if (porNegocio) return porNegocio;
                            }
                            const tipoWebri = /^av\./i.test(aw.codigoAto) ? 'AVERBACAO' : 'REGISTRO';
                            const porTipo = validos.find((g) => g.tipoAto === tipoWebri);
                            return porTipo ?? validos[0] ?? null;
                          };
                          const findMinutaFiorixParaComparar = (
                            aw: QualificacaoWebriAtoEditorDTO,
                            geradosOverride?: readonly AtoGerado7RiDTO[],
                          ) => {
                            const fonteGerados = geradosOverride ?? atosGeradosFiorix;
                            const gen = selecionarMelhorAtoGerado(fonteGerados, aw);
                            if (gen) {
                              return {
                                texto: gen.textoMinuta.trim(),
                                promptSlug: gen.promptSlugUtilizado,
                                modeloLlm: gen.modeloLlm,
                                linterScore: gen.linter?.score ?? null,
                                tipoAto: gen.tipoAto,
                              };
                            }
                            const alvoDossieAto = findMatchingDossieAto(aw);
                            const editado = alvoDossieAto ? atoTextoEditado[alvoDossieAto.id] : undefined;
                            if (editado && editado.trim().length >= 30) {
                              return { texto: editado.trim(), promptSlug: null, modeloLlm: 'manual', linterScore: null, tipoAto: null };
                            }
                            if (dossieFiorix?.minutaTexto && dossieFiorix.minutaTexto.trim().length >= 30) {
                              return { texto: dossieFiorix.minutaTexto.trim(), promptSlug: null, modeloLlm: 'dossie_fiorix', linterScore: null, tipoAto: null };
                            }
                            const rawUltima = alvoDossieAto?.ultimaVersaoTexto;
                            if (rawUltima && !isTemplateIncompletoSiplania(rawUltima, protoAtualStr)) {
                              const limpo = (parseAtoRichText(rawUltima).plainText || rawUltima).trim();
                              if (limpo.length >= 30) {
                                return {
                                  texto: limpo,
                                  promptSlug: null,
                                  modeloLlm: 'siplania_existente',
                                  linterScore: null,
                                  tipoAto: null,
                                };
                              }
                            }
                            return null;
                          };
                          const handleCompararWebri = async (aw: QualificacaoWebriAtoEditorDTO) => {
                            setComparandoWebriAtoId(aw.atoId);
                            try {
                              let base = findMinutaFiorixParaComparar(aw);
                              if (!base) {
                                const gerados = await redigirAtosComIa7Ri({
                                  preferenciaModelo: 'RAPIDO',
                                  silencioso: true,
                                });
                                base =
                                  gerados && gerados.length > 0
                                    ? findMinutaFiorixParaComparar(aw, gerados)
                                    : null;
                              }
                              if (!base) {
                                showFiorixFeedback(
                                  'err',
                                  'Não foi possível gerar uma minuta FIORIX automática para este protocolo. Use "Redigir Atos com IA 7º RI" ou edite um ato antes de comparar.',
                                );
                                return;
                              }
                              const res = await fetch('/api/qualificacao-registral/assertividade-webri', {
                                method: 'POST',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({
                                  action: 'comparar_protocolo',
                                  recepcaoProcessoId: dossie.processo.id,
                                  numeroProtocolo: protoAtualStr || String(dossie.processo.id),
                                  matricula: String(aw.matricula),
                                  codigoAto: aw.codigoAto,
                                  tipoAto: base.tipoAto,
                                  negocioNome: aw.negocioNome,
                                  promptSlug: base.promptSlug,
                                  modeloLlm: base.modeloLlm,
                                  linterScoreFiorix: base.linterScore,
                                  textoFiorix: base.texto,
                                  webriAto: aw,
                                }),
                              });
                              const body = await res.json().catch(() => ({}));
                              if (!res.ok || !body?.ok || !body?.comparacao) {
                                showFiorixFeedback('err', body?.error || 'Não foi possível comparar a minuta com o WebRI.');
                                return;
                              }
                              setComparacoesWebriPorAtoId((prev) => ({
                                ...prev,
                                [aw.atoId]: body.comparacao as ComparacaoMinutaWebriDTO,
                              }));
                              showFiorixFeedback('ok', `Comparação ${aw.codigoAto} salva: Similaridade ${body.comparacao.similaridadeGeralPct}% · Estrutura ${body.comparacao.aderenciaEstruturalPct}%.`);
                            } catch {
                              showFiorixFeedback('err', 'Erro de rede ao comparar FIORIX × WebRI.');
                            } finally {
                              setComparandoWebriAtoId(null);
                            }
                          };
                          return (
                            <div className="space-y-2.5 rounded-2xl border border-emerald-200 bg-emerald-50/50 p-3 dark:border-emerald-500/30 dark:bg-emerald-500/10">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div>
                                  <div className="text-xs font-bold text-emerald-950 dark:text-emerald-100">
                                    Texto Oficial do Editor WebRI (SRVSQL ao vivo)
                                  </div>
                                  <div className="text-[10.5px] text-emerald-800/80 dark:text-emerald-200/80">
                                    {atosWebri.length > 0
                                      ? `${atosWebri.length} ato(s) desta prenotação lido(s) diretamente de tblWRIVersoesExtratos (100% somente leitura · sem copiar/colar).`
                                      : 'Nenhum texto próprio exibido nesta prenotação.'}
                                  </div>
                                </div>
                              </div>
                              {atosWebriOutrasPrenotacoes.length > 0 && (
                                <div className="rounded-xl border border-amber-300 bg-amber-50/90 px-2.5 py-2 text-[10.5px] text-amber-950 dark:border-amber-500/35 dark:bg-amber-500/10 dark:text-amber-100">
                                  <strong>Menção resumida:</strong>{' '}
                                  {atosWebriOutrasPrenotacoes
                                    .map(
                                      ({ aw, check }) =>
                                        `${aw.codigoAto} (Mat. ${aw.matricula} · Prenotação ${check.protocoloEncontrado})`,
                                    )
                                    .join(', ')}{' '}
                                  — conteúdo ocultado por pertencer a outra prenotação.
                                </div>
                              )}
                              {atosWebri.map((aw) => {
                                const targetAto = findMatchingDossieAto(aw);
                                const cmp = comparacoesWebriPorAtoId[aw.atoId];
                                const isCopiedW = copiedWebriAtoId === aw.atoId;
                                return (
                                  <div
                                    key={aw.atoId}
                                    className="space-y-2 rounded-xl border border-emerald-200/90 bg-white p-3 dark:border-emerald-500/25 dark:bg-[#0B1020]"
                                  >
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                      <div className="flex flex-wrap items-center gap-1.5">
                                        <span className="rounded-md bg-emerald-700 px-2 py-0.5 font-mono text-[11px] font-bold text-white">
                                          {aw.codigoAto}
                                        </span>
                                        {aw.negocioNome && (
                                          <span className="text-xs font-semibold text-slate-900 dark:text-white">
                                            {aw.negocioNome}
                                          </span>
                                        )}
                                        <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[10px] text-slate-700 dark:border-white/10 dark:bg-white/5 dark:text-slate-300">
                                          Mat. {aw.matricula} · v{aw.versao ?? 1}
                                        </span>
                                        <span
                                          className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                                            aw.statusRegistro === 'REGISTRADO'
                                              ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300'
                                              : 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300'
                                          }`}
                                        >
                                          {aw.statusRegistro === 'REGISTRADO' ? 'Registrado' : 'Minuta S/Registro'}
                                        </span>
                                        {aw.conferido && (
                                          <span className="rounded-full border border-sky-300 bg-sky-50 px-2 py-0.5 text-[10px] font-semibold text-sky-800 dark:border-sky-500/30 dark:bg-sky-500/15 dark:text-sky-300">
                                            Conferido
                                          </span>
                                        )}
                                        {aw.verificado && (
                                          <span className="rounded-full border border-indigo-300 bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold text-indigo-800 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-300">
                                            Verificado
                                          </span>
                                        )}
                                      </div>
                                      <div className="flex flex-wrap items-center gap-1">
                                        <button
                                          type="button"
                                          onClick={() => {
                                            void copiarTextoSeguro(aw.textoPuro || '');
                                            setCopiedWebriAtoId(aw.atoId);
                                            setTimeout(() => setCopiedWebriAtoId((cur) => (cur === aw.atoId ? null : cur)), 2000);
                                          }}
                                          className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10.5px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-white/10 dark:bg-white/5 dark:text-slate-200"
                                        >
                                          {isCopiedW ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                                          <span>{isCopiedW ? 'Copiado!' : 'Copiar texto WebRI'}</span>
                                        </button>
                                        {targetAto && (
                                          <button
                                            type="button"
                                            onClick={() => {
                                              setAtoTextoEditado((prev) => ({
                                                ...prev,
                                                [targetAto.id]: aw.textoPuro || '',
                                              }));
                                              showFiorixFeedback('ok', `Texto oficial ${aw.codigoAto} do Editor WebRI aplicado ao ato selecionado.`);
                                            }}
                                            className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 px-2 py-1 text-[10.5px] font-semibold text-emerald-800 hover:bg-emerald-600 hover:text-white dark:border-emerald-500/35 dark:bg-emerald-500/15 dark:text-emerald-200"
                                          >
                                            <span>Aplicar no Ato</span>
                                          </button>
                                        )}
                                        <button
                                          type="button"
                                          disabled={comparandoWebriAtoId === aw.atoId || redigindoAtos}
                                          onClick={() => void handleCompararWebri(aw)}
                                          className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-violet-300 bg-violet-50 px-2 py-1 text-[10.5px] font-semibold text-violet-800 hover:bg-violet-600 hover:text-white disabled:opacity-50 dark:border-violet-500/35 dark:bg-violet-500/15 dark:text-violet-200"
                                        >
                                          {comparandoWebriAtoId === aw.atoId ? (
                                            <Loader2 className="h-3 w-3 animate-spin" />
                                          ) : (
                                            <Sparkles className="h-3 w-3" />
                                          )}
                                          <span>
                                            {comparandoWebriAtoId === aw.atoId
                                              ? 'Comparando...'
                                              : 'Comparar FIORIX × WebRI'}
                                          </span>
                                        </button>
                                      </div>
                                    </div>
                                    <pre className="max-h-60 overflow-y-auto whitespace-pre-wrap rounded-lg border border-slate-200 bg-slate-50 p-2.5 font-serif text-[12px] leading-relaxed text-slate-900 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-100">
                                      {aw.textoPuro}
                                    </pre>
                                    {cmp && (
                                      <div className="space-y-1 rounded-lg border border-violet-200 bg-violet-50/70 p-2 text-[10.5px] text-violet-950 dark:border-violet-500/30 dark:bg-violet-500/10 dark:text-violet-100">
                                        <div className="flex flex-wrap items-center gap-2 font-semibold">
                                          <span>Similaridade: {cmp.similaridadeGeralPct}%</span>
                                          <span>·</span>
                                          <span>Estrutura 7º RI: {cmp.aderenciaEstruturalPct}%</span>
                                          <span>·</span>
                                          <span>{cmp.classificacaoLabel}</span>
                                        </div>
                                        {cmp.diferencasDetectadas.length > 0 && (
                                          <div className="text-amber-800 dark:text-amber-200">
                                            {cmp.diferencasDetectadas.map((d, idx) => (
                                              <div key={idx}>• {d}</div>
                                            ))}
                                          </div>
                                        )}
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          );
                        })()}

                        {dossie.atos.length === 0 ? (
                          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-5 text-center text-xs text-slate-600 dark:border-white/10 dark:bg-white/[0.02] dark:text-slate-400">
                            Nenhum ato proposto em <code>ato_processo</code> até o momento.
                          </div>
                        ) : (
                          dossie.atos.map((ato, atoIdx) => {
                            const resSeq = resolucaoSequenciaPorAtoId[ato.id];
                            const meta = formatAtoMetadata(
                              resSeq?.sequenciaEfetiva
                                ? { ...ato, sequencia: resSeq.sequenciaEfetiva }
                                : ato,
                            );
                            const nomeNegocioSrei = resolverNomeAtoSrei(
                              ato.sreiAtoCatalogoId,
                              extratoContraditorio?.negocios[atoIdx]?.nome ?? null,
                            );
                            const atoPartes = parseParticipantesAto(
                              ato.participantes,
                              meta.codigoAto,
                            );
                            const rawMinuta = ato.ultimaVersaoTexto || '';
                            const rawNota = ato.notaRegistroTexto || '';
                            const hasBothDistinct =
                              Boolean(rawMinuta.trim()) &&
                              Boolean(rawNota.trim()) &&
                              rawMinuta.trim() !== rawNota.trim();
                            const activeMode =
                              atoTextoModo[ato.id] ?? (rawMinuta.trim() ? 'minuta' : 'nota');
                            const selectedRawBase =
                              activeMode === 'nota'
                                ? rawNota || rawMinuta
                                : rawMinuta || rawNota;
                            const overrideAto = atoTextoEditado[ato.id];
                            const hasOverride = Boolean(overrideAto && overrideAto.trim());
                            const protoAtualDossieStr = String(
                              contraditorioWebri?.protocoloAtual?.protocolo ??
                                dossie.processo.numeroProtocoloExterno ??
                                dossie.processo.protocoloLocal ??
                                '',
                            ).replace(/\D+/g, '');
                            const checagemOutraPrenotacao = !hasOverride
                              ? detectarConteudoDeOutraPrenotacao(selectedRawBase, protoAtualDossieStr)
                              : {
                                  pertenceAOutraPrenotacao: false,
                                  protocoloEncontrado: null,
                                  motivo: null,
                                };
                            const selectedRaw = hasOverride
                              ? overrideAto!
                              : corrigirNumeroAtoNoTextoSiplania(selectedRawBase, resSeq);
                            const templateQuebrado =
                              !hasOverride &&
                              (checagemOutraPrenotacao.pertenceAOutraPrenotacao ||
                                isTemplateIncompletoSiplania(selectedRawBase, protoAtualDossieStr));
                            const parsed = parseAtoRichText(selectedRaw);
                            const isCopied = copiedAtoId === ato.id;
                            const isEditandoAto = atoEditandoId === ato.id;
                            const textoParaExportarAto = templateQuebrado
                              ? checagemOutraPrenotacao.pertenceAOutraPrenotacao
                                ? `[MINUTA PENDENTE — ${meta.codigoAto}${nomeNegocioSrei ? ` (${nomeNegocioSrei})` : ''}: conteúdo proveniente de outra prenotação (${checagemOutraPrenotacao.protocoloEncontrado}) ocultado por segurança. Utilize o Texto Oficial desta prenotação, redija com IA 7º RI ou edite este ato antes de lavrar.]`
                                : `[MINUTA PENDENTE — ${meta.codigoAto}${nomeNegocioSrei ? ` (${nomeNegocioSrei})` : ''}: o robô SiplanIA gravou modelo genérico sem preenchimento. Cole o texto redigido no WebRI ou edite este ato antes de lavrar.]`
                              : selectedRaw;

                            return (
                              <div
                                key={ato.id}
                                className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-white/10 dark:bg-[#0B1020]"
                              >
                                {/* Cabeçalho estruturado do Ato */}
                                <div className="space-y-2 border-b border-slate-200 bg-slate-50 p-3 dark:border-white/10 dark:bg-white/[0.03]">
                                  <div className="flex flex-wrap items-start justify-between gap-2">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <span
                                        title={
                                          resSeq?.corrigidoPeloWebri
                                            ? `Numeração alinhada ao último ato registrado no WebRI (${resSeq.ultimoAtoRegistradoWebri}).`
                                            : undefined
                                        }
                                        className="rounded-lg bg-indigo-600 px-2.5 py-1 font-mono text-xs font-bold leading-none text-white dark:bg-indigo-500"
                                      >
                                        {meta.codigoAto}
                                      </span>
                                      <span className="text-xs font-bold text-slate-900 dark:text-white">
                                        {meta.tipoRotulo}
                                      </span>
                                      {nomeNegocioSrei && (
                                        <span className="rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold leading-none text-indigo-800 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-200">
                                          {nomeNegocioSrei}
                                        </span>
                                      )}
                                      <span
                                        className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold leading-none ${
                                          meta.statusAssentamento === 'ASSENTADO'
                                            ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300'
                                            : 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300'
                                        }`}
                                      >
                                        {meta.statusAssentamento === 'ASSENTADO'
                                          ? 'Assentado'
                                          : 'Prévia não assentada'}
                                      </span>
                                      {meta.matriculaNumero && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            void carregarMatriculaKen(meta.matriculaNumero!, false)
                                          }
                                          className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-2 py-0.5 font-mono text-[11px] font-bold text-indigo-800 transition hover:bg-indigo-600 hover:text-white dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-200"
                                        >
                                          <span>Mat. {meta.matriculaFormatada}</span>
                                          <ArrowUpRight className="h-3 w-3" />
                                        </button>
                                      )}
                                    </div>

                                    <div className="flex shrink-0 flex-wrap items-center gap-1">
                                      {linterPorAtoId[ato.id] && (
                                        <span
                                          title={linterPorAtoId[ato.id].promptSlug ? `Prompt: ${linterPorAtoId[ato.id].promptSlug}` : undefined}
                                          className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                                            linterPorAtoId[ato.id].score >= 85
                                              ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300'
                                              : 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300'
                                          }`}
                                        >
                                          Linter {linterPorAtoId[ato.id].score}/100
                                        </span>
                                      )}
                                      <button
                                        type="button"
                                        disabled={redigindoAtos}
                                        onClick={() =>
                                          void redigirAtosComIa7Ri({
                                            atoIdsAlvo: [ato.id],
                                            preferenciaModelo: 'PRO',
                                          })
                                        }
                                        className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-violet-300 bg-violet-50 px-2 py-1 text-[11px] font-semibold text-violet-800 transition hover:bg-violet-600 hover:text-white disabled:opacity-50 dark:border-violet-500/30 dark:bg-violet-500/15 dark:text-violet-200"
                                      >
                                        {redigindoAtoId === ato.id ? (
                                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                        ) : (
                                          <Sparkles className="h-3.5 w-3.5" />
                                        )}
                                        <span>IA 7º RI</span>
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          if (isEditandoAto) {
                                            setAtoEditandoId(null);
                                          } else {
                                            if (!hasOverride && !templateQuebrado && parsed.plainText) {
                                              setAtoTextoEditado((prev) => ({
                                                ...prev,
                                                [ato.id]: parsed.plainText,
                                              }));
                                            }
                                            setAtoEditandoId(ato.id);
                                          }
                                        }}
                                        className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-white/10 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"
                                      >
                                        <span>{isEditandoAto ? 'Fechar edição' : templateQuebrado ? 'Colar/Editar minuta' : 'Editar'}</span>
                                      </button>
                                      {(parsed.plainText || templateQuebrado) && (
                                        <button
                                          type="button"
                                          disabled={exportingRtfKey === `ato-rtf-${ato.id}`}
                                          onClick={() =>
                                            void exportarRtfWebri({
                                              key: `ato-rtf-${ato.id}`,
                                              atos: [
                                                {
                                                  codigoAto: meta.codigoAto,
                                                  tipoAto: meta.tipoRotulo,
                                                  nomeNegocio: nomeNegocioSrei,
                                                  textoMinuta: templateQuebrado
                                                    ? textoParaExportarAto
                                                    : parsed.plainText || textoParaExportarAto,
                                                },
                                              ],
                                            })
                                          }
                                          title="Exportar minuta limpa em .rtf para Editor WebRI"
                                          className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-violet-200 bg-white px-2 py-1 text-[11px] font-semibold text-violet-700 transition hover:bg-violet-600 hover:text-white disabled:opacity-50 dark:border-violet-500/30 dark:bg-white/5 dark:text-violet-200"
                                        >
                                          <FileDown className="h-3.5 w-3.5" />
                                          <span>.RTF</span>
                                        </button>
                                      )}
                                      {(parsed.plainText || templateQuebrado) && (
                                        <button
                                          type="button"
                                          disabled={exportingDocxKey === `ato-${ato.id}`}
                                          onClick={() =>
                                            void exportarDocx({
                                              key: `ato-${ato.id}`,
                                              tipoDocumento: 'MINUTA_ATO',
                                              codigoAto: meta.codigoAto,
                                              tipoAto: [meta.tipoRotulo, nomeNegocioSrei]
                                                .filter(Boolean)
                                                .join(' — '),
                                              atos: [
                                                {
                                                  codigoAto: meta.codigoAto,
                                                  tipoAto: meta.tipoRotulo,
                                                  nomeNegocio: nomeNegocioSrei,
                                                  matricula: meta.matriculaNumero,
                                                  textoOuRtf: textoParaExportarAto,
                                                  templateIncompleto: templateQuebrado,
                                                  partesAto: atoPartes.map((ap) => ({
                                                    nome: ap.nome,
                                                    tipoParticipacao: ap.tipoParticipacao,
                                                    documento: formatarDocumentoPessoa(
                                                      ap.documentoTipo,
                                                      ap.documentoNumero,
                                                    ),
                                                  })),
                                                },
                                              ],
                                            })
                                          }
                                          title="Exportar minuta limpa em .docx (sem notas internas)"
                                          className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2 py-1 text-[11px] font-semibold text-indigo-700 transition hover:bg-indigo-600 hover:text-white disabled:opacity-50 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-200"
                                        >
                                          {exportingDocxKey === `ato-${ato.id}` ? (
                                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                          ) : (
                                            <FileDown className="h-3.5 w-3.5" />
                                          )}
                                          <span>.docx</span>
                                        </button>
                                      )}
                                      {parsed.plainText && !templateQuebrado && (
                                        <button
                                          type="button"
                                          onClick={() => void copiarTextoAto(ato.id, parsed.plainText)}
                                          className={`inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold transition ${
                                            isCopied
                                              ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300'
                                              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-white/10 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10'
                                          }`}
                                        >
                                          {isCopied ? (
                                            <Check className="h-3.5 w-3.5" />
                                          ) : (
                                            <Copy className="h-3.5 w-3.5" />
                                          )}
                                          <span>{isCopied ? 'Copiado!' : 'Copiar texto'}</span>
                                        </button>
                                      )}
                                    </div>
                                  </div>

                                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                                    <span>{meta.livroRotulo}</span>
                                    <span>·</span>
                                    <span>{meta.origemRotulo}</span>
                                    {ato.ultimaVersaoEm && (
                                      <>
                                        <span>·</span>
                                        <span className="font-mono">
                                          {formatDateTimeCompactBr(ato.ultimaVersaoEm)}
                                        </span>
                                      </>
                                    )}
                                    {ato.registradoEm && (
                                      <>
                                        <span>·</span>
                                        <span className="font-mono">
                                          Registrado: {formatDateBr(ato.registradoEm)}
                                        </span>
                                      </>
                                    )}
                                  </div>

                                  {meta.imovelResumo && (
                                    <div
                                      title={meta.imovelResumo}
                                      className="truncate text-[11px] text-slate-600 dark:text-slate-300"
                                    >
                                      <strong>Imóvel:</strong> {meta.imovelResumo}
                                    </div>
                                  )}

                                  {hasBothDistinct && (
                                    <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-[11px] dark:border-white/10 dark:bg-white/5">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setAtoTextoModo((prev) => ({ ...prev, [ato.id]: 'minuta' }))
                                        }
                                        className={`cursor-pointer rounded-md px-2 py-0.5 font-semibold transition ${
                                          activeMode === 'minuta'
                                            ? 'bg-indigo-600 text-white dark:bg-indigo-500'
                                            : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                                        }`}
                                      >
                                        Minuta do Ato
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setAtoTextoModo((prev) => ({ ...prev, [ato.id]: 'nota' }))
                                        }
                                        className={`cursor-pointer rounded-md px-2 py-0.5 font-semibold transition ${
                                          activeMode === 'nota'
                                            ? 'bg-indigo-600 text-white dark:bg-indigo-500'
                                            : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                                        }`}
                                      >
                                        Nota de Registro
                                      </button>
                                    </div>
                                  )}
                                </div>

                                <div className="space-y-3 p-3.5">
                                  {/* Partes do Ato */}
                                  {atoPartes.length > 0 && (
                                    <div className="space-y-1.5 rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 dark:border-white/10 dark:bg-white/[0.02]">
                                      <div className="flex items-center justify-between">
                                        <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                                          <Users className="h-3 w-3 text-indigo-600 dark:text-indigo-400" />
                                          <span>Partes do Ato ({atoPartes.length})</span>
                                        </span>
                                      </div>
                                      <div className="space-y-1.5">
                                        {atoPartes.map((ap) => {
                                          const docFmt = formatarDocumentoPessoa(
                                            ap.documentoTipo,
                                            ap.documentoNumero,
                                          );
                                          return (
                                            <div
                                              key={ap.id}
                                              className="flex flex-wrap items-center gap-1.5 text-[11px]"
                                            >
                                              <span
                                                className={`rounded-full border px-2 py-0.5 text-[10px] font-bold leading-none ${poloBadgeClasses(
                                                  ap.polo,
                                                )}`}
                                              >
                                                {ap.tipoParticipacao}
                                              </span>
                                              <span className="font-semibold text-slate-900 dark:text-white">
                                                {ap.nome}
                                              </span>
                                              {docFmt && (
                                                <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                                                  {docFmt}
                                                </span>
                                              )}
                                              {ap.percentual && (
                                                <span className="rounded border border-slate-200 bg-white px-1 py-0.5 font-mono text-[10px] text-slate-600 dark:border-white/10 dark:bg-white/5 dark:text-slate-300">
                                                  {ap.percentual}
                                                </span>
                                              )}
                                            </div>
                                          );
                                        })}
                                      </div>
                                    </div>
                                  )}

                                  {/* Aviso de modelo genérico quebrado do SiplanIA ou editor manual do ato */}
                                  {templateQuebrado && !isEditandoAto && (
                                    <div className="flex flex-wrap items-start justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-[11.5px] text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-200">
                                      <div className="space-y-0.5">
                                        <div className="font-bold">
                                          {checagemOutraPrenotacao.pertenceAOutraPrenotacao
                                            ? `Conteúdo ocultado — ato proveniente de outra prenotação (${checagemOutraPrenotacao.protocoloEncontrado})`
                                            : `Minuta genérica/contaminada do robô SiplanIA ocultada${nomeNegocioSrei ? ` (${nomeNegocioSrei})` : ''}`}
                                        </div>
                                        <div>
                                          {checagemOutraPrenotacao.pertenceAOutraPrenotacao
                                            ? 'Por segurança registral, o conteúdo de atos de outras prenotações não é exibido nem exportado nesta tela (mantida apenas a menção resumida). Redija o ato desta prenotação com IA 7º RI ou clique em Colar/Editar minuta.'
                                            : 'O robô SiplanIA gravou um texto genérico que não corresponde a esta prenotação; o conteúdo foi ocultado para evitar contaminação. Utilize o Texto Oficial do Editor WebRI desta prenotação (quando disponível acima), redija com IA 7º RI ou clique em Colar/Editar minuta.'}
                                        </div>
                                      </div>
                                      <button
                                        type="button"
                                        onClick={() => setAtoEditandoId(ato.id)}
                                        className="shrink-0 cursor-pointer rounded-lg bg-amber-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-amber-700"
                                      >
                                        Colar/Editar minuta
                                      </button>
                                    </div>
                                  )}

                                  {isEditandoAto && (
                                    <div className="space-y-2 rounded-xl border border-indigo-200 bg-indigo-50/50 p-3 dark:border-indigo-500/30 dark:bg-indigo-500/10">
                                      <div className="text-[11px] font-semibold text-indigo-900 dark:text-indigo-200">
                                        Texto da minuta de {meta.codigoAto}
                                        {nomeNegocioSrei ? ` — ${nomeNegocioSrei}` : ''}
                                      </div>
                                      <textarea
                                        rows={8}
                                        value={atoTextoEditado[ato.id] ?? ''}
                                        onChange={(e) =>
                                          setAtoTextoEditado((prev) => ({
                                            ...prev,
                                            [ato.id]: e.target.value,
                                          }))
                                        }
                                        placeholder={`Cole aqui o texto completo de ${meta.codigoAto}${nomeNegocioSrei ? ` (${nomeNegocioSrei})` : ''} copiado do Editor WebRI...`}
                                        className="w-full rounded-lg border border-slate-300 bg-white p-2.5 font-serif text-[12.5px] text-slate-900 placeholder:text-slate-400 dark:border-white/15 dark:bg-[#0B1020] dark:text-slate-100"
                                      />
                                      <div className="flex flex-wrap items-center justify-end gap-2">
                                        {hasOverride && (
                                          <button
                                            type="button"
                                            onClick={() => {
                                              setAtoTextoEditado((prev) => {
                                                const next = { ...prev };
                                                delete next[ato.id];
                                                return next;
                                              });
                                              setAtoEditandoId(null);
                                            }}
                                            className="cursor-pointer rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-white/15 dark:bg-white/5 dark:text-slate-200"
                                          >
                                            Restaurar original
                                          </button>
                                        )}
                                        <button
                                          type="button"
                                          disabled={savingFiorix}
                                          onClick={() => {
                                            const consolidadoAtual = montarMinutaConsolidadaAtos(
                                              dossie.atos,
                                              {
                                                protocoloAtual:
                                                  dossie.processo.numeroProtocoloExterno ||
                                                  dossie.processo.protocoloLocal ||
                                                  null,
                                                negocios: extratoContraditorio?.negocios,
                                                overridesPorAtoId: atoTextoEditado,
                                                resolucaoSequenciaPorAtoId,
                                              },
                                            ).textoConsolidado;
                                            setAtoEditandoId(null);
                                            if (consolidadoAtual.trim()) {
                                              void patchDossieFiorix(
                                                { minutaTexto: consolidadoAtual },
                                                `Minuta de ${meta.codigoAto} salva no dossiê consolidado.`,
                                              );
                                            }
                                          }}
                                          className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1 text-[11px] font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                                        >
                                          <Save className="h-3.5 w-3.5" />
                                          <span>Salvar no dossiê</span>
                                        </button>
                                      </div>
                                    </div>
                                  )}

                                  {/* Folha de Minuta Formatada (nunca exibe texto de outra prenotação ou template contaminado) */}
                                  {templateQuebrado ? null : parsed.blocks.length === 0 ? (
                                    <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50 p-3 text-center text-xs italic text-slate-500 dark:border-white/10 dark:bg-white/[0.02] dark:text-slate-400">
                                      Sem minuta textual disponível para este ato.
                                    </div>
                                  ) : (
                                    <div className="space-y-2.5 rounded-xl border border-slate-200 bg-white p-4 font-serif text-[13px] leading-relaxed text-slate-800 shadow-inner dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-100">
                                      {parsed.blocks.map((block: RtfBlock, bIdx: number) =>
                                        block.type === 'paragraph' ? (
                                          <p key={bIdx} className="break-words">
                                            {block.runs.map((run, rIdx) => {
                                              if (run.isPlaceholder) {
                                                return (
                                                  <span
                                                    key={rIdx}
                                                    title="Campo variável pendente de preenchimento no WebRI"
                                                    className="mx-0.5 inline-flex items-center rounded border border-amber-300 bg-amber-50 px-1.5 py-0.5 font-sans text-[11px] font-semibold text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/20 dark:text-amber-200"
                                                  >
                                                    {run.text}
                                                  </span>
                                                );
                                              }
                                              const cls = [
                                                run.bold ? 'font-bold text-slate-900 dark:text-white' : '',
                                                run.italic ? 'italic' : '',
                                                run.underline ? 'underline decoration-slate-400 underline-offset-2' : '',
                                              ]
                                                .filter(Boolean)
                                                .join(' ');
                                              return cls ? (
                                                <span key={rIdx} className={cls}>
                                                  {run.text}
                                                </span>
                                              ) : (
                                                <React.Fragment key={rIdx}>{run.text}</React.Fragment>
                                              );
                                            })}
                                          </p>
                                        ) : (
                                          <div
                                            key={bIdx}
                                            className="overflow-x-auto rounded-lg border border-slate-200 font-sans dark:border-white/10"
                                          >
                                            <table className="w-full border-collapse text-left text-[11px]">
                                              <tbody>
                                                {block.rows.map((row, rowIdx) => {
                                                  const isHeaderRow = rowIdx === 0 && block.rows.length > 1;
                                                  return (
                                                    <tr
                                                      key={rowIdx}
                                                      className={
                                                        isHeaderRow
                                                          ? 'border-b border-slate-200 bg-slate-100 font-semibold text-slate-700 dark:border-white/10 dark:bg-white/[0.06] dark:text-slate-200'
                                                          : 'border-b border-slate-100 last:border-b-0 dark:border-white/[0.06]'
                                                      }
                                                    >
                                                      {row.map((cell, cIdx) => (
                                                        <td
                                                          key={cIdx}
                                                          className={`whitespace-nowrap px-2 py-1.5 ${
                                                            isHeaderRow
                                                              ? ''
                                                              : 'font-mono tabular-nums text-slate-800 dark:text-slate-200'
                                                          }`}
                                                        >
                                                          {cell || '—'}
                                                        </td>
                                                      ))}
                                                    </tr>
                                                  );
                                                })}
                                              </tbody>
                                            </table>
                                          </div>
                                        ),
                                      )}
                                    </div>
                                  )}

                                  {parsed.placeholders.length > 0 && (
                                    <div className="flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50/80 px-2.5 py-1.5 text-[11px] text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
                                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                                      <span>
                                        <strong>{parsed.placeholders.length} campo(s) variável(is)</strong> destacado(s) em amarelo aguardando preenchimento no WebRI.
                                      </span>
                                    </div>
                                  )}
                                </div>
                              </div>
                            );
                          })
                        )}

                        {/* Painel de Decisão do Gate Humano Nominal (Lei nº 8.935/1994, art. 20) */}
                        <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-white/10 dark:bg-white/[0.03]">
                          <div className="text-[11px] font-bold text-slate-900 dark:text-white">
                            Decisão de Aprovação Final
                          </div>

                          {dossieFiorix?.gateDecisao === 'HOMOLOGADO_PARA_WEBRI' && (
                            <div className="space-y-2 rounded-lg border border-emerald-300 bg-emerald-50 p-2 text-[11px] text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-200">
                              <div>
                                <strong>Homologado para WebRI</strong> por{' '}
                                {dossieFiorix.gateUsuarioNome} ({dossieFiorix.gatePapelRegistral})
                                {dossieFiorix.gateDecididoEm
                                  ? ` em ${formatDateTimeCompactBr(dossieFiorix.gateDecididoEm)}`
                                  : ''}
                                {dossieFiorix.gateHashMinutaAprovada && (
                                  <div className="mt-0.5 font-mono text-[10px]">
                                    SHA-256: {dossieFiorix.gateHashMinutaAprovada.slice(0, 20)}…
                                  </div>
                                )}
                              </div>
                              {podeEstornarConferidoDossie({
                                statusCanonico: dossieFiorix.statusCanonico,
                                qualificadorAtualId: dossieFiorix.qualificadorAtualId,
                                gateUsuarioId: dossieFiorix.gateUsuarioId ?? null,
                                usuarioAtualId: currentUserId,
                                papelSistema,
                                papelRegistral,
                                canHomologarGate,
                              }).permitido && (
                                <button
                                  type="button"
                                  disabled={savingFiorix || enviandoEstorno}
                                  onClick={() => {
                                    const perm = podeEstornarConferidoDossie({
                                      statusCanonico: dossieFiorix.statusCanonico,
                                      qualificadorAtualId: dossieFiorix.qualificadorAtualId,
                                      gateUsuarioId: dossieFiorix.gateUsuarioId ?? null,
                                      usuarioAtualId: currentUserId,
                                      papelSistema,
                                      papelRegistral,
                                      canHomologarGate,
                                    });
                                    setMotivoEstornoDraft('');
                                    setEstornoAlvo({
                                      recepcaoProcessoId: dossie.processo.id,
                                      numeroProtocolo: String(
                                        dossie.processo.numeroProtocoloExterno ||
                                          dossie.processo.protocoloLocal ||
                                          dossie.processo.id,
                                      ),
                                      tipo: 'CONFERIDO',
                                      ehEstornoGerencial: perm.ehEstornoGerencial,
                                      gateUsuarioNome:
                                        dossieFiorix.gateUsuarioNome ??
                                        dossieFiorix.qualificadorAtualNome ??
                                        null,
                                      origem: 'estudio',
                                    });
                                  }}
                                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-800 transition hover:border-amber-600 hover:bg-amber-600 hover:text-white disabled:opacity-60 dark:border-amber-500/35 dark:bg-amber-500/15 dark:text-amber-200"
                                >
                                  <Undo2 className="h-3 w-3" />
                                  <span>Estornar Conferido</span>
                                </button>
                              )}
                            </div>
                          )}

                          {!dossieFiorix ? (
                            <p className="text-[11px] text-slate-600 dark:text-slate-400">
                              Inicie o dossiê na aba <strong>Dossiê</strong> (ou clique em <strong>Iniciar qualificação</strong> acima) para registrar a aprovação ou bloqueio.
                            </p>
                          ) : (
                            <>
                              <label className="flex cursor-pointer items-start gap-2 text-[11px] font-medium text-slate-700 dark:text-slate-300">
                                <input
                                  type="checkbox"
                                  checked={gateKenConfirmado}
                                  onChange={(e) => setGateKenConfirmado(e.target.checked)}
                                  className="mt-0.5 h-3.5 w-3.5 accent-indigo-600"
                                />
                                <span>
                                  Confirmei visualmente a matrícula original (.KEN) e os documentos do título
                                </span>
                              </label>
                              <input
                                type="text"
                                value={gateJustificativa}
                                onChange={(e) => setGateJustificativa(e.target.value)}
                                placeholder="Justificativa / observação da decisão (opcional)..."
                                className="w-full rounded border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-800 placeholder:text-slate-400 dark:border-white/10 dark:bg-white/5 dark:text-slate-200"
                              />
                              <div className="flex flex-wrap gap-1.5">
                                <button
                                  type="button"
                                  disabled={
                                    savingFiorix ||
                                    !canHomologarGate ||
                                    !contraditorioLiveOk ||
                                    !gateKenConfirmado ||
                                    checklistImpeditivos > 0
                                  }
                                  onClick={() => void decidirGateHumano('HOMOLOGADO_PARA_WEBRI')}
                                  className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
                                >
                                  <ShieldCheck className="h-3.5 w-3.5" />
                                  <span>Homologar para WebRI</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={savingFiorix}
                                  onClick={() => void decidirGateHumano('BLOQUEADO')}
                                  className="inline-flex cursor-pointer items-center justify-center gap-1 rounded-lg border border-rose-300 bg-rose-50 px-2.5 py-1.5 text-[11px] font-semibold text-rose-800 hover:bg-rose-600 hover:text-white disabled:opacity-50 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300"
                                >
                                  <ShieldAlert className="h-3.5 w-3.5" />
                                  <span>Bloquear</span>
                                </button>
                              </div>
                              {!canHomologarGate && (
                                <p className="text-[10.5px] text-slate-500 dark:text-slate-400">
                                  Seu perfil ({papelSistema}) não possui outorga registral nominal para homologar.
                                  {['MASTER', 'ADMIN', 'SUBSTITUTO'].includes(papelSistema) && (
                                    <>
                                      {' '}
                                      <Link
                                        href="/qualificacao-registral/painel-oficial?aba=outorgas"
                                        className="font-semibold text-indigo-700 hover:underline dark:text-indigo-300"
                                      >
                                        Configurar outorgas no Painel do Oficial →
                                      </Link>
                                    </>
                                  )}
                                </p>
                              )}
                              {checklistImpeditivos > 0 && (
                                <p className="text-[10.5px] text-rose-700 dark:text-rose-300">
                                  Existem {checklistImpeditivos} item(ns) IMPEDITIVO(s) no checklist.
                                </p>
                              )}
                            </>
                          )}
                        </div>
                      </>
                    )}

                    {copilotTab === 'nota' && (
                      <div className="space-y-3">
                        <div className="rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200">
                          BLOCO EXTERNO — Nota Devolutiva à Parte (sem anotações internas)
                        </div>

                        {/* Painel de Reexame (2ª Entrada) e Prazo da Prenotação (LRP art. 205) */}
                        {(resumoReexame.emReexame || exigenciasDraft.length > 0) && (
                          <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-2.5 text-[11px] dark:border-white/10 dark:bg-[#0B1020]">
                            <div className="flex flex-wrap items-center justify-between gap-1.5">
                              <span className="font-bold text-slate-900 dark:text-white">
                                Reexame (2ª Entrada) &amp; Prazo Legal
                              </span>
                              <span
                                className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-bold ${resumoReexame.urgenciaPrazo.badgeClass}`}
                              >
                                {resumoReexame.urgenciaPrazo.label}
                              </span>
                            </div>

                            <div className="text-[10.5px] text-slate-600 dark:text-slate-400">
                              <span>{resumoReexame.prazoFonteLabel}: </span>
                              <strong className="text-slate-800 dark:text-slate-200">
                                {resumoReexame.prazoLegalIso
                                  ? formatDateBr(resumoReexame.prazoLegalIso)
                                  : 'A conferir'}
                              </strong>
                            </div>

                            {exigenciasDraft.length > 0 && (
                              <div className="space-y-1">
                                <div className="flex items-center justify-between text-[10px] text-slate-600 dark:text-slate-400">
                                  <span>
                                    Progresso: <strong>{resumoReexame.percentualSanado}%</strong> sanado
                                  </span>
                                  <span>
                                    {resumoReexame.atendidas} atend. · {resumoReexame.dispensadas} disp. ·{' '}
                                    {resumoReexame.pendentes} pend.
                                  </span>
                                </div>
                                <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-white/10">
                                  <div
                                    className="h-full rounded-full bg-emerald-600 transition-all dark:bg-emerald-400"
                                    style={{ width: `${resumoReexame.percentualSanado}%` }}
                                  />
                                </div>
                              </div>
                            )}

                            <div className="flex flex-wrap gap-1.5 pt-0.5">
                              {dossieFiorix?.statusCanonico === 'DEVOLVIDO_NOTA' && (
                                <button
                                  type="button"
                                  disabled={savingFiorix}
                                  onClick={() =>
                                    void patchDossieFiorix(
                                      {
                                        statusCanonico: 'EM_QUALIFICACAO',
                                        exigencias: exigenciasDraft,
                                        eventoReexameTexto: formatarEventoReexameParaTrilha({
                                          tipo: 'REENTRADA',
                                          resumo: resumoReexame,
                                        }),
                                      },
                                      'Reentrada (2ª entrada) registrada no histórico do dossiê.',
                                    )
                                  }
                                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1.5 text-[10.5px] font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
                                >
                                  <RefreshCw className="h-3 w-3" />
                                  <span>Registrar Reentrada (2ª Entrada)</span>
                                </button>
                              )}

                              {resumoReexame.todasSanadas && (
                                <button
                                  type="button"
                                  disabled={savingFiorix}
                                  onClick={() => {
                                    void patchDossieFiorix(
                                      {
                                        statusCanonico: 'EM_QUALIFICACAO',
                                        exigencias: exigenciasDraft,
                                        eventoReexameTexto: formatarEventoReexameParaTrilha({
                                          tipo: 'CONCLUIDO_APTO',
                                          resumo: resumoReexame,
                                        }),
                                      },
                                      'Exigências sanadas! Dossiê retomado para aprovação final.',
                                    );
                                    setCopilotTab('atos');
                                  }}
                                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[10.5px] font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                                >
                                  <CheckCircle2 className="h-3 w-3" />
                                  <span>Retomar para Aprovação Final</span>
                                </button>
                              )}

                              {resumoReexame.pendentes > 0 &&
                                resumoReexame.atendidas + resumoReexame.dispensadas > 0 && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const proto = String(
                                        dossie.processo.numeroProtocoloExterno ||
                                          dossie.processo.protocoloLocal ||
                                          dossie.processo.id,
                                      );
                                      setNotaTextoDraft(
                                        montarTextoNotaDevolutivaLimpa({
                                          numeroProtocolo: proto,
                                          matriculas: dossie.matriculas.map((m) => m.numeroMatricula),
                                          naturezaTitulo: dossie.processo.naturezaDescricao,
                                          dataLimiteValidade:
                                            resumoReexame.prazoLegalIso ??
                                            dossie.processo.dataLimiteValidade,
                                          exigencias: exigenciasDraft,
                                          modoReexame: true,
                                        }),
                                      );
                                      showFiorixFeedback(
                                        'ok',
                                        `2ª Nota gerada somente com ${resumoReexame.pendentes} exigência(s) pendente(s).`,
                                      );
                                    }}
                                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-[10.5px] font-semibold text-amber-900 hover:bg-amber-100 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-200"
                                  >
                                    <FileText className="h-3 w-3" />
                                    <span>
                                      Gerar 2ª Nota (só {resumoReexame.pendentes} pend.)
                                    </span>
                                  </button>
                                )}
                            </div>
                          </div>
                        )}

                        {/* Pré-preenchimento em 1 clique a partir dos alertas IA + WebRI */}
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-indigo-200 bg-indigo-50/70 p-2.5 dark:border-indigo-500/30 dark:bg-indigo-500/10">
                          <div className="min-w-0 flex-1 text-[10.5px] text-indigo-900 dark:text-indigo-200">
                            <div className="font-bold">Pré-preenchimento inteligente</div>
                            <div>
                              {previewImportacaoAlertas &&
                              previewImportacaoAlertas.novasExigencias.length > 0
                                ? `${previewImportacaoAlertas.novasExigencias.length} alerta(s) pronto(s) para importar (WebRI: ${previewImportacaoAlertas.porOrigem.webri} · IA: ${previewImportacaoAlertas.porOrigem.exameIa} · Pend.: ${previewImportacaoAlertas.porOrigem.pendencias}).`
                                : 'Nenhum alerta novo do Exame IA ou do WebRI pendente de importação.'}
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={
                              !previewImportacaoAlertas ||
                              previewImportacaoAlertas.novasExigencias.length === 0
                            }
                            onClick={() => {
                              if (!previewImportacaoAlertas) return;
                              const novas = previewImportacaoAlertas.novasExigencias;
                              if (novas.length === 0) return;
                              setExigenciasDraft((prev) => [...prev, ...novas]);
                              showFiorixFeedback(
                                'ok',
                                `${novas.length} exigência(s) importada(s) dos alertas (WebRI: ${previewImportacaoAlertas.porOrigem.webri}, IA: ${previewImportacaoAlertas.porOrigem.exameIa}, Pendências: ${previewImportacaoAlertas.porOrigem.pendencias}).`,
                              );
                            }}
                            className="shrink-0 cursor-pointer rounded-lg bg-indigo-600 px-2.5 py-1.5 text-[10.5px] font-semibold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            Importar alertas IA + WebRI
                          </button>
                        </div>

                        {/* Fase 3: Redator de Nota Devolutiva 7º RI integrado ao acervo W:\DEVOLUCAO */}
                        <div className="space-y-2 rounded-xl border border-emerald-200 bg-emerald-50/60 p-2.5 dark:border-emerald-500/30 dark:bg-emerald-500/10">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="min-w-0 flex-1 text-[10.5px] text-emerald-950 dark:text-emerald-100">
                              <div className="inline-flex items-center gap-1 font-bold">
                                <Sparkles className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-300" />
                                <span>Redator de Nota Devolutiva 7º RI (Acervo Real)</span>
                              </div>
                              <div className="text-emerald-900/80 dark:text-emerald-200/80">
                                Cruza as exigências com o acervo anonimizado W:\DEVOLUCAO e normas vigentes (somente Bloco Externo).
                              </div>
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <button
                                type="button"
                                disabled={redigindoNotaIa}
                                onClick={() =>
                                  void redigirNotaDevolutivaComIa({ preferenciaModelo: 'PRO' })
                                }
                                className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[10.5px] font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                              >
                                {redigindoNotaIa ? (
                                  <Loader2 className="h-3 w-3 animate-spin" />
                                ) : (
                                  <Sparkles className="h-3 w-3" />
                                )}
                                <span>
                                  {redigindoNotaIa ? 'Redigindo...' : 'Redigir Nota com IA 7º RI'}
                                </span>
                              </button>
                              <button
                                type="button"
                                disabled={redigindoNotaIa}
                                onClick={() =>
                                  void redigirNotaDevolutivaComIa({ preferenciaModelo: 'RAPIDO' })
                                }
                                className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-emerald-300 bg-white px-2 py-1.5 text-[10px] font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-60 dark:border-emerald-500/30 dark:bg-white/5 dark:text-emerald-200"
                              >
                                Rápido
                              </button>
                            </div>
                          </div>

                          {erroNotaIa && (
                            <div className="rounded-md border border-rose-300 bg-rose-50 px-2 py-1 text-[10.5px] text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-200">
                              {erroNotaIa}
                            </div>
                          )}

                          {notaIaResultado && (
                            <div className="space-y-1.5 border-t border-emerald-200/80 pt-1.5 text-[10px] dark:border-emerald-500/20">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="rounded-full border border-emerald-400/60 bg-emerald-100 px-2 py-0.5 font-bold text-emerald-900 dark:bg-emerald-500/20 dark:text-emerald-200">
                                  {notaIaResultado.modoGeracao === 'IA_ACERVO_7RI'
                                    ? `IA + Acervo 7º RI (${notaIaResultado.modeloLlm})`
                                    : 'Determinístico + Acervo 7º RI'}
                                </span>
                                <span className="text-slate-600 dark:text-slate-300">
                                  {notaIaResultado.precedentesUtilizados.length} precedente(s) ·{' '}
                                  {notaIaResultado.normasVerificadas.length} norma(s) ·{' '}
                                  {(notaIaResultado.duracaoMs / 1000).toFixed(1)}s
                                </span>
                              </div>

                              {notaIaResultado.alertasVigencia.length > 0 && (
                                <div className="rounded-md border border-amber-300 bg-amber-50 px-2 py-1 text-[10px] text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-200">
                                  <strong>Conferir vigência:</strong>{' '}
                                  {notaIaResultado.alertasVigencia.slice(0, 2).join(' | ')}
                                </div>
                              )}

                              {notaIaResultado.precedentesUtilizados.length > 0 && (
                                <details className="rounded-md border border-emerald-200/80 bg-white/70 p-1.5 dark:border-emerald-500/20 dark:bg-black/20">
                                  <summary className="cursor-pointer font-semibold text-emerald-900 dark:text-emerald-200">
                                    Precedentes reais consultados ({notaIaResultado.precedentesUtilizados.length})
                                  </summary>
                                  <ul className="mt-1 space-y-1 text-[10px] text-slate-700 dark:text-slate-300">
                                    {notaIaResultado.precedentesUtilizados.map((p) => (
                                      <li key={p.id}>
                                        <strong>
                                          [{p.ultimoAno} · {p.frequenciaTotal}x]
                                        </strong>{' '}
                                        {p.tituloCurto}
                                        {p.normasCitadas.length > 0
                                          ? ` — ${p.normasCitadas.slice(0, 2).join(', ')}`
                                          : ''}
                                      </li>
                                    ))}
                                  </ul>
                                </details>
                              )}
                            </div>
                          )}
                        </div>

                        {/* Aprender com a Nota Devolutiva oficial do WebRI (ao vivo ou colada) */}
                        {(() => {
                          const notasWebriAoVivo =
                            contraditorioWebri?.protocoloAtual?.notasDevolutivasWebri ?? [];
                          const notasComTexto = notasWebriAoVivo.filter((n) =>
                            Boolean(n.textoPuro && n.textoPuro.trim().length > 0),
                          );
                          const permPendente = Boolean(
                            contraditorioWebri?.protocoloAtual?.notasDevolutivasWebriPermissaoPendente,
                          );
                          const ehDevolvido =
                            dossieFiorix?.statusCanonico === 'DEVOLVIDO_NOTA' ||
                            contraditorioWebri?.protocoloAtual?.situacao ===
                              'RETIRADO_EM_EXIGENCIA';
                          const mostrarFormManual =
                            colarNotaWebriAberto ||
                            (notasComTexto.length === 0 && ehDevolvido);
                          const aprendizadoExibido =
                            ultimoAprendizadoNotaWebri ?? aprendizadosNotaWebri[0] ?? null;

                          return (
                            <div className="space-y-2 rounded-xl border border-violet-200 bg-violet-50/60 p-2.5 dark:border-violet-500/30 dark:bg-violet-500/10">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="min-w-0 flex-1 text-[10.5px] text-violet-950 dark:text-violet-100">
                                  <div className="inline-flex flex-wrap items-center gap-1.5 font-bold">
                                    <BookOpen className="h-3.5 w-3.5 text-violet-700 dark:text-violet-300" />
                                    <span>Aprender com a Nota Devolutiva do WebRI</span>
                                    {aprendizadosNotaWebri.length > 0 && (
                                      <span className="rounded-full border border-emerald-400/60 bg-emerald-100 px-2 py-0.5 text-[9.5px] font-bold text-emerald-900 dark:bg-emerald-500/20 dark:text-emerald-200">
                                        {aprendizadosNotaWebri.length} aprendizado(s)
                                      </span>
                                    )}
                                  </div>
                                  <div className="text-violet-900/80 dark:text-violet-200/80">
                                    Anonimiza (LGPD) e incorpora as teses reais do WebRI no Acervo 7º RI usado pelo Redator IA.
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => setColarNotaWebriAberto((prev) => !prev)}
                                  className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-violet-300 bg-white px-2 py-1 text-[10px] font-semibold text-violet-800 hover:bg-violet-100 dark:border-violet-500/30 dark:bg-white/5 dark:text-violet-200"
                                >
                                  <span>
                                    {mostrarFormManual
                                      ? '▲ Ocultar colagem'
                                      : 'Colar Nota do WebRI'}
                                  </span>
                                </button>
                              </div>

                              {notasComTexto.length > 0 && (
                                <div className="space-y-2 border-t border-violet-200/80 pt-2 dark:border-violet-500/20">
                                  <div className="text-[10px] font-semibold text-emerald-900 dark:text-emerald-200">
                                    {notasComTexto.length} versão(ões) lida(s) ao vivo de tblWRIVersoesDevolucao (SRVSQL · somente leitura)
                                  </div>
                                  {notasComTexto.map((nw) => {
                                    const isCopied = copiedWebriNotaId === nw.versaoId;
                                    return (
                                      <div
                                        key={nw.versaoId}
                                        className="space-y-1.5 rounded-lg border border-violet-200 bg-white p-2 dark:border-violet-500/25 dark:bg-[#0B1020]"
                                      >
                                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                                          <div className="flex flex-wrap items-center gap-1">
                                            <span className="rounded bg-violet-700 px-1.5 py-0.5 font-mono text-[9.5px] font-bold text-white">
                                              Versão {nw.versao}
                                            </span>
                                            {nw.numeroDevolucao !== null && (
                                              <span className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[9.5px] text-slate-700 dark:border-white/10 dark:bg-white/5 dark:text-slate-300">
                                                Dev. nº {nw.numeroDevolucao}
                                              </span>
                                            )}
                                            {nw.dataDevolucao && (
                                              <span className="text-[9.5px] text-slate-500 dark:text-slate-400">
                                                {formatDateTimeCompactBr(nw.dataDevolucao)}
                                              </span>
                                            )}
                                          </div>
                                          <div className="flex flex-wrap items-center gap-1">
                                            <button
                                              type="button"
                                              onClick={() => {
                                                void copiarTextoSeguro(nw.textoPuro || '');
                                                setCopiedWebriNotaId(nw.versaoId);
                                                setTimeout(
                                                  () =>
                                                    setCopiedWebriNotaId((cur) =>
                                                      cur === nw.versaoId ? null : cur,
                                                    ),
                                                  2000,
                                                );
                                              }}
                                              className="inline-flex cursor-pointer items-center gap-1 rounded border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-white/10 dark:bg-white/5 dark:text-slate-200"
                                            >
                                              {isCopied ? (
                                                <Check className="h-3 w-3" />
                                              ) : (
                                                <Copy className="h-3 w-3" />
                                              )}
                                              <span>{isCopied ? 'Copiado!' : 'Copiar'}</span>
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() =>
                                                aplicarTextoNotaWebriNoRascunho(
                                                  nw.textoPuro!,
                                                  nw.versao,
                                                )
                                              }
                                              className="inline-flex cursor-pointer items-center gap-1 rounded border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-800 hover:bg-emerald-600 hover:text-white dark:border-emerald-500/35 dark:bg-emerald-500/15 dark:text-emerald-200"
                                            >
                                              <span>Aplicar na Nota</span>
                                            </button>
                                            <button
                                              type="button"
                                              disabled={aprendendoNotaWebri}
                                              onClick={() =>
                                                void handleAprenderComNotaWebri({
                                                  textoWebri: nw.textoPuro!,
                                                  origem: 'SRVSQL_AO_VIVO',
                                                  webriVersaoId: nw.versaoId,
                                                  webriVersao: nw.versao,
                                                })
                                              }
                                              className="inline-flex cursor-pointer items-center gap-1 rounded bg-violet-700 px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-violet-800 disabled:opacity-50"
                                            >
                                              {aprendendoNotaWebri ? (
                                                <Loader2 className="h-3 w-3 animate-spin" />
                                              ) : (
                                                <Sparkles className="h-3 w-3" />
                                              )}
                                              <span>Aprender com esta Nota</span>
                                            </button>
                                          </div>
                                        </div>
                                        <pre className="max-h-48 overflow-y-auto whitespace-pre-wrap rounded border border-slate-200 bg-slate-50 p-2 font-serif text-[11px] leading-relaxed text-slate-900 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-100">
                                          {nw.textoPuro}
                                        </pre>
                                      </div>
                                    );
                                  })}
                                </div>
                              )}

                              {mostrarFormManual && (
                                <div className="space-y-1.5 border-t border-violet-200/80 pt-2 dark:border-violet-500/20">
                                  {permPendente && notasComTexto.length === 0 && (
                                    <div className="rounded border border-amber-300 bg-amber-50 px-2 py-1 text-[10px] text-amber-900 dark:border-amber-500/35 dark:bg-amber-500/15 dark:text-amber-200">
                                      Captura automática pendente de GRANT SELECT somente leitura (tblWRIAndamentos / tblWRIVersoesDevolucao) no SRVSQL — cole abaixo o texto de &quot;Textos de devolução&quot; do WebRI para ensinar imediatamente.
                                    </div>
                                  )}
                                  <textarea
                                    rows={4}
                                    value={textoNotaWebriManual}
                                    onChange={(e) => setTextoNotaWebriManual(e.target.value)}
                                    placeholder="Cole aqui o texto completo da janela 'Textos de devolução' do WebRI..."
                                    className="w-full rounded-lg border border-violet-200 bg-white p-2 text-[11px] leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-violet-500 focus:outline-none dark:border-violet-500/30 dark:bg-white/5 dark:text-white"
                                  />
                                  <div className="flex flex-wrap gap-1.5">
                                    <button
                                      type="button"
                                      disabled={
                                        aprendendoNotaWebri ||
                                        textoNotaWebriManual.trim().length < 30
                                      }
                                      onClick={() =>
                                        void handleAprenderComNotaWebri({
                                          textoWebri: textoNotaWebriManual,
                                          origem: 'COLAGEM_MANUAL',
                                        })
                                      }
                                      className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-violet-700 px-2.5 py-1.5 text-[10.5px] font-semibold text-white hover:bg-violet-800 disabled:cursor-not-allowed disabled:opacity-50"
                                    >
                                      {aprendendoNotaWebri ? (
                                        <Loader2 className="h-3 w-3 animate-spin" />
                                      ) : (
                                        <Sparkles className="h-3 w-3" />
                                      )}
                                      <span>Aprender com a Nota do WebRI</span>
                                    </button>
                                    <button
                                      type="button"
                                      disabled={
                                        aprendendoNotaWebri ||
                                        textoNotaWebriManual.trim().length < 30
                                      }
                                      onClick={() =>
                                        void handleAprenderComNotaWebri({
                                          textoWebri: textoNotaWebriManual,
                                          origem: 'COLAGEM_MANUAL',
                                          aplicarNoRascunho: true,
                                        })
                                      }
                                      className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-violet-300 bg-white px-2.5 py-1.5 text-[10.5px] font-semibold text-violet-800 hover:bg-violet-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-violet-500/35 dark:bg-white/5 dark:text-violet-200"
                                    >
                                      <span>Aplicar na Nota e Aprender</span>
                                    </button>
                                  </div>
                                </div>
                              )}

                              {aprendizadoExibido && (
                                <div className="space-y-1.5 rounded-lg border border-emerald-200 bg-white/90 p-2 text-[10px] text-slate-800 dark:border-emerald-500/25 dark:bg-black/25 dark:text-slate-200">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span className="rounded-full bg-emerald-100 px-2 py-0.5 font-bold text-emerald-900 dark:bg-emerald-500/20 dark:text-emerald-200">
                                      +{aprendizadoExibido.totalInseridas} nova(s)
                                    </span>
                                    <span className="rounded-full bg-sky-100 px-2 py-0.5 font-bold text-sky-900 dark:bg-sky-500/20 dark:text-sky-200">
                                      {aprendizadoExibido.totalReforcadas} reforçada(s)
                                    </span>
                                    {aprendizadoExibido.comparacao && (
                                      <span className="rounded-full bg-violet-100 px-2 py-0.5 font-bold text-violet-900 dark:bg-violet-500/20 dark:text-violet-200">
                                        FIORIX × WebRI:{' '}
                                        {aprendizadoExibido.comparacao.similaridadeGeralPct}% ·{' '}
                                        {aprendizadoExibido.comparacao.classificacaoLabel}
                                      </span>
                                    )}
                                    <span className="text-slate-500 dark:text-slate-400">
                                      {aprendizadoExibido.origem === 'SRVSQL_AO_VIVO'
                                        ? 'WebRI ao vivo'
                                        : 'Colagem manual'}{' '}
                                      · {formatDateTimeCompactBr(aprendizadoExibido.aprendidoEm)}
                                    </span>
                                  </div>

                                  {aprendizadoExibido.comparacao &&
                                    (aprendizadoExibido.comparacao.fatoresNaoCaptadosPeloFiorix
                                      .length > 0 ||
                                      aprendizadoExibido.comparacao.normasNovasWebri.length >
                                        0) && (
                                      <div className="rounded border border-amber-200 bg-amber-50/80 px-2 py-1 text-[10px] text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
                                        {aprendizadoExibido.comparacao.fatoresNaoCaptadosPeloFiorix
                                          .length > 0 && (
                                          <div>
                                            <strong>Fatores não captados pelo FIORIX:</strong>{' '}
                                            {aprendizadoExibido.comparacao.fatoresNaoCaptadosPeloFiorix.join(
                                              ', ',
                                            )}
                                          </div>
                                        )}
                                        {aprendizadoExibido.comparacao.normasNovasWebri.length >
                                          0 && (
                                          <div>
                                            <strong>Normas novas trazidas pelo WebRI:</strong>{' '}
                                            {aprendizadoExibido.comparacao.normasNovasWebri
                                              .slice(0, 4)
                                              .join('; ')}
                                          </div>
                                        )}
                                      </div>
                                    )}

                                  {aprendizadoExibido.tesesAprendidas.length > 0 && (
                                    <details className="rounded border border-slate-200/80 bg-slate-50/70 p-1.5 dark:border-white/10 dark:bg-white/[0.02]">
                                      <summary className="cursor-pointer font-semibold text-violet-900 dark:text-violet-200">
                                        Teses anonimizadas (LGPD) incorporadas (
                                        {aprendizadoExibido.tesesAprendidas.length})
                                      </summary>
                                      <ul className="mt-1 space-y-1">
                                        {aprendizadoExibido.tesesAprendidas.map((t) => (
                                          <li key={t.id} className="leading-snug">
                                            <strong>
                                              [{t.acao === 'INSERIDA' ? 'NOVA' : 'REFORÇO'} ·{' '}
                                              {t.fator}]
                                            </strong>{' '}
                                            {t.tituloCurto}
                                          </li>
                                        ))}
                                      </ul>
                                    </details>
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })()}

                        {/* Biblioteca 7º RI recolhível */}
                        <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-2.5 dark:border-white/10 dark:bg-white/[0.03]">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                const next = !bibliotecaAberta;
                                setBibliotecaAberta(next);
                                if (next && !modelosNotaCarregados) {
                                  void carregarModelosNota();
                                }
                              }}
                              className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-bold text-slate-900 hover:text-indigo-700 dark:text-white dark:hover:text-indigo-300"
                            >
                              <BookOpen className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
                              <span>
                                Biblioteca 7º RI ({modelosNota.filter((m) => m.ativo).length})
                              </span>
                              <span className="text-[10px] font-normal text-slate-500 dark:text-slate-400">
                                {bibliotecaAberta ? '▲ Ocultar' : '▼ Inserir cláusula'}
                              </span>
                            </button>
                            <Link
                              href="/qualificacao-registral/modelos-nota"
                              className="text-[10.5px] font-semibold text-indigo-700 hover:underline dark:text-indigo-300"
                            >
                              Gerenciar modelos →
                            </Link>
                          </div>

                          {bibliotecaAberta && (
                            <div className="space-y-2 border-t border-slate-100 pt-2 dark:border-white/10">
                              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                                <input
                                  type="text"
                                  value={modeloBusca}
                                  onChange={(e) => setModeloBusca(e.target.value)}
                                  placeholder="Buscar código, título ou base..."
                                  className="rounded border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] text-slate-800 placeholder:text-slate-400 dark:border-white/10 dark:bg-white/5 dark:text-slate-200"
                                />
                                <select
                                  value={modeloFatorFiltro}
                                  onChange={(e) =>
                                    setModeloFatorFiltro(
                                      e.target.value as 'TODOS' | FatorExigenciaNota,
                                    )
                                  }
                                  className="rounded border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] text-slate-800 dark:border-white/10 dark:bg-white/5 dark:text-slate-200"
                                >
                                  <option value="TODOS">Todos os fatores</option>
                                  {(Object.keys(FATORES_EXIGENCIA_META) as FatorExigenciaNota[]).map(
                                    (f) => (
                                      <option key={f} value={f}>
                                        {FATORES_EXIGENCIA_META[f].label}
                                      </option>
                                    ),
                                  )}
                                </select>
                              </div>

                              {loadingModelosNota ? (
                                <div className="flex items-center justify-center gap-1.5 py-3 text-[11px] text-slate-500">
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                  <span>Carregando cláusulas...</span>
                                </div>
                              ) : modelosNotaFiltrados.length === 0 ? (
                                <div className="py-2 text-center text-[11px] text-slate-500 dark:text-slate-400">
                                  Nenhuma cláusula encontrada para o filtro atual.
                                </div>
                              ) : (
                                <div className="max-h-56 space-y-1.5 overflow-y-auto pr-0.5">
                                  {modelosNotaFiltrados.map((m) => (
                                    <div
                                      key={m.id}
                                      className="flex items-start justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/70 p-2 text-[10.5px] dark:border-white/10 dark:bg-white/[0.02]"
                                    >
                                      <div className="min-w-0 flex-1 space-y-0.5">
                                        <div className="flex flex-wrap items-center gap-1">
                                          <span className="font-mono font-bold text-slate-900 dark:text-white">
                                            {m.codigo}
                                          </span>
                                          <span
                                            className={`rounded-full border px-1.5 py-0.5 text-[9px] font-bold leading-none ${FATORES_EXIGENCIA_META[m.fator].badgeClass}`}
                                          >
                                            {FATORES_EXIGENCIA_META[m.fator].label}
                                          </span>
                                          {m.vigenciaEfetiva === 'REVISAO_NORMATIVA' && (
                                            <span className="rounded-full border border-rose-300 bg-rose-50 px-1.5 py-0.5 text-[9px] font-bold leading-none text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-200">
                                              Revisão Normativa
                                            </span>
                                          )}
                                        </div>
                                        <div className="font-semibold text-slate-800 dark:text-slate-200">
                                          {m.titulo}
                                        </div>
                                      </div>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          const ex = converterModeloParaExigencia(m);
                                          setExigenciasDraft((prev) => [...prev, ex]);
                                          showFiorixFeedback(
                                            'ok',
                                            `Cláusula ${m.codigo} inserida na Nota Devolutiva.`,
                                          );
                                          setModelosNota((prev) =>
                                            prev.map((item) =>
                                              item.id === m.id
                                                ? { ...item, vezesUsada: item.vezesUsada + 1 }
                                                : item,
                                            ),
                                          );
                                          void fetch('/api/qualificacao-registral/modelos-nota', {
                                            method: 'POST',
                                            headers: { 'Content-Type': 'application/json' },
                                            body: JSON.stringify({
                                              action: 'registrar_uso',
                                              id: m.id,
                                            }),
                                          }).catch(() => {});
                                        }}
                                        className="shrink-0 cursor-pointer rounded-md border border-indigo-200 bg-indigo-50 px-2 py-1 text-[10px] font-semibold text-indigo-700 hover:bg-indigo-600 hover:text-white dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-200"
                                      >
                                        + Inserir
                                      </button>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          )}
                        </div>

                        {/* Acervo Real de Notas Devolutivas 7º RI (W:\DEVOLUCAO) recolhível */}
                        <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-2.5 dark:border-white/10 dark:bg-white/[0.03]">
                          <button
                            type="button"
                            onClick={() => {
                              const next = !acervoNotaAberto;
                              setAcervoNotaAberto(next);
                              if (
                                next &&
                                !acervoNotaBuscado &&
                                !acervoNotaBusca.trim() &&
                                dossie?.processo.naturezaDescricao
                              ) {
                                const sugerido = dossie.processo.naturezaDescricao
                                  .trim()
                                  .slice(0, 60);
                                setAcervoNotaBusca(sugerido);
                                void buscarAcervoDevolucao7Ri(sugerido);
                              }
                            }}
                            className="inline-flex w-full cursor-pointer items-center justify-between gap-1.5 text-[11px] font-bold text-slate-900 hover:text-indigo-700 dark:text-white dark:hover:text-indigo-300"
                          >
                            <span className="inline-flex items-center gap-1.5">
                              <Search className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                              <span>Acervo Real 7º RI (W:\DEVOLUCAO)</span>
                            </span>
                            <span className="text-[10px] font-normal text-slate-500 dark:text-slate-400">
                              {acervoNotaAberto ? '▲ Ocultar' : '▼ Buscar precedentes'}
                            </span>
                          </button>

                          {acervoNotaAberto && (
                            <div className="space-y-2 border-t border-slate-100 pt-2 dark:border-white/10">
                              <div className="flex gap-1.5">
                                <input
                                  type="text"
                                  value={acervoNotaBusca}
                                  onChange={(e) => setAcervoNotaBusca(e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      e.preventDefault();
                                      void buscarAcervoDevolucao7Ri();
                                    }
                                  }}
                                  placeholder="Ex.: outorga conjugal, ITBI, procuração, CPF divergente..."
                                  className="min-w-0 flex-1 rounded border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] text-slate-800 placeholder:text-slate-400 dark:border-white/10 dark:bg-white/5 dark:text-slate-200"
                                />
                                <button
                                  type="button"
                                  disabled={loadingAcervoNota || acervoNotaBusca.trim().length < 2}
                                  onClick={() => void buscarAcervoDevolucao7Ri()}
                                  className="shrink-0 cursor-pointer rounded bg-emerald-600 px-2.5 py-1 text-[10.5px] font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                                >
                                  {loadingAcervoNota ? (
                                    <Loader2 className="h-3 w-3 animate-spin" />
                                  ) : (
                                    'Buscar'
                                  )}
                                </button>
                              </div>
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <select
                                  value={acervoNotaFator}
                                  onChange={(e) =>
                                    setAcervoNotaFator(
                                      e.target.value as 'TODOS' | FatorExigenciaNota,
                                    )
                                  }
                                  className="rounded border border-slate-200 bg-slate-50 px-2 py-1 text-[10.5px] text-slate-800 dark:border-white/10 dark:bg-white/5 dark:text-slate-200"
                                >
                                  <option value="TODOS">Todos os fatores</option>
                                  {(Object.keys(FATORES_EXIGENCIA_META) as FatorExigenciaNota[]).map(
                                    (f) => (
                                      <option key={f} value={f}>
                                        {FATORES_EXIGENCIA_META[f].label}
                                      </option>
                                    ),
                                  )}
                                </select>
                                <label className="flex cursor-pointer items-center gap-1.5 text-[10.5px] text-slate-600 dark:text-slate-300">
                                  <input
                                    type="checkbox"
                                    checked={acervoNotaApenasAtuais}
                                    onChange={(e) => setAcervoNotaApenasAtuais(e.target.checked)}
                                    className="h-3 w-3 accent-emerald-600"
                                  />
                                  <span>Priorizar 2025–2026</span>
                                </label>
                              </div>

                              {loadingAcervoNota ? (
                                <div className="flex items-center justify-center gap-1.5 py-3 text-[11px] text-slate-500">
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                  <span>Buscando teses anonimizadas...</span>
                                </div>
                              ) : acervoNotaBuscado && acervoNotaHits.length === 0 ? (
                                <div className="py-2 text-center text-[11px] text-slate-500 dark:text-slate-400">
                                  Nenhum precedente encontrado para esse filtro. Tente desmarcar &quot;Priorizar 2025–2026&quot; ou usar menos palavras.
                                </div>
                              ) : acervoNotaHits.length > 0 ? (
                                <div className="max-h-60 space-y-1.5 overflow-y-auto pr-0.5">
                                  {acervoNotaHits.map((hit) => {
                                    const vigCls =
                                      hit.statusVigenciaAcervo === 'ATUAL_2025_2026'
                                        ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-200'
                                        : hit.statusVigenciaAcervo === 'RECENTE_2022_2024'
                                          ? 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-200'
                                          : 'border-slate-300 bg-slate-100 text-slate-700 dark:border-white/15 dark:bg-white/10 dark:text-slate-300';
                                    const fatorMeta =
                                      FATORES_EXIGENCIA_META[hit.fator as FatorExigenciaNota];
                                    return (
                                      <div
                                        key={hit.id}
                                        className="flex items-start justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/70 p-2 text-[10.5px] dark:border-white/10 dark:bg-white/[0.02]"
                                      >
                                        <div className="min-w-0 flex-1 space-y-0.5">
                                          <div className="flex flex-wrap items-center gap-1">
                                            <span
                                              className={`rounded-full border px-1.5 py-0.5 text-[9px] font-bold leading-none ${vigCls}`}
                                            >
                                              {hit.ultimoAno} · {hit.frequenciaTotal}x
                                            </span>
                                            {fatorMeta && (
                                              <span
                                                className={`rounded-full border px-1.5 py-0.5 text-[9px] font-bold leading-none ${fatorMeta.badgeClass}`}
                                              >
                                                {fatorMeta.label}
                                              </span>
                                            )}
                                          </div>
                                          <div className="font-semibold text-slate-800 dark:text-slate-200">
                                            {hit.tituloCurto}
                                          </div>
                                          <p className="line-clamp-2 text-[10px] text-slate-600 dark:text-slate-400">
                                            {hit.textoExigenciaAnon}
                                          </p>
                                          {hit.normasCitadas.length > 0 && (
                                            <div className="text-[9.5px] italic text-slate-500 dark:text-slate-400">
                                              {hit.normasCitadas.slice(0, 3).join(' · ')}
                                            </div>
                                          )}
                                        </div>
                                        <button
                                          type="button"
                                          onClick={() => {
                                            const ex = converterPrecedenteAcervoParaExigencia(hit);
                                            setExigenciasDraft((prev) =>
                                              mesclarExigenciasSemDuplicar(prev, [ex]).merged,
                                            );
                                            showFiorixFeedback(
                                              'ok',
                                              `Precedente "${hit.tituloCurto}" inserido na Nota Devolutiva.`,
                                            );
                                          }}
                                          className="shrink-0 cursor-pointer rounded-md border border-emerald-300 bg-emerald-50 px-2 py-1 text-[10px] font-semibold text-emerald-800 hover:bg-emerald-600 hover:text-white dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-200"
                                        >
                                          + Inserir
                                        </button>
                                      </div>
                                    );
                                  })}
                                </div>
                              ) : null}
                            </div>
                          )}
                        </div>

                        {/* Construtor de Exigências por Fator */}
                        <div className="space-y-1.5 rounded-xl border border-slate-200 bg-slate-50 p-2.5 dark:border-white/10 dark:bg-white/[0.03]">
                          <div className="text-[11px] font-bold text-slate-900 dark:text-white">
                            Adicionar Exigência
                          </div>
                          <select
                            value={newExFator}
                            onChange={(e) => setNewExFator(e.target.value as FatorExigenciaNota)}
                            className="w-full rounded border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-800 dark:border-white/10 dark:bg-white/5 dark:text-slate-200"
                          >
                            {(Object.keys(FATORES_EXIGENCIA_META) as FatorExigenciaNota[]).map(
                              (f) => (
                                <option key={f} value={f}>
                                  {FATORES_EXIGENCIA_META[f].label}
                                </option>
                              ),
                            )}
                          </select>
                          <input
                            type="text"
                            value={newExTitulo}
                            onChange={(e) => setNewExTitulo(e.target.value)}
                            placeholder="Título objetivo da exigência..."
                            className="w-full rounded border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-800 placeholder:text-slate-400 dark:border-white/10 dark:bg-white/5 dark:text-slate-200"
                          />
                          <textarea
                            rows={2}
                            value={newExDesc}
                            onChange={(e) => setNewExDesc(e.target.value)}
                            placeholder="Descrição clara do que apresentar para reexame..."
                            className="w-full rounded border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-800 placeholder:text-slate-400 dark:border-white/10 dark:bg-white/5 dark:text-slate-200"
                          />
                          <div className="grid grid-cols-2 gap-1.5">
                            <input
                              type="text"
                              value={newExBase}
                              onChange={(e) => setNewExBase(e.target.value)}
                              placeholder="Base legal (ex: LRP art. 195)"
                              className="rounded border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-800 placeholder:text-slate-400 dark:border-white/10 dark:bg-white/5 dark:text-slate-200"
                            />
                            <input
                              type="text"
                              value={newExRef}
                              onChange={(e) => setNewExRef(e.target.value)}
                              placeholder="Ref. pág./ato"
                              className="rounded border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-800 placeholder:text-slate-400 dark:border-white/10 dark:bg-white/5 dark:text-slate-200"
                            />
                          </div>
                          <label className="flex cursor-pointer items-center gap-1.5 text-[10.5px] text-slate-600 dark:text-slate-300">
                            <input
                              type="checkbox"
                              checked={newExVigencia}
                              onChange={(e) => setNewExVigencia(e.target.checked)}
                              className="h-3 w-3 accent-indigo-600"
                            />
                            <span>Sinalizar conferência de vigência normativa atual</span>
                          </label>
                          <button
                            type="button"
                            disabled={!newExTitulo.trim()}
                            onClick={() => {
                              const next: ExigenciaNotaDTO = {
                                id: `ex-${Date.now()}`,
                                fator: newExFator,
                                titulo: newExTitulo.trim(),
                                descricao: newExDesc.trim(),
                                baseLegal: newExBase.trim(),
                                conferirVigencia: newExVigencia,
                                referenciaPaginaOuAto: newExRef.trim() || undefined,
                              };
                              setExigenciasDraft((prev) => [...prev, next]);
                              setNewExTitulo('');
                              setNewExDesc('');
                              setNewExBase('');
                              setNewExRef('');
                            }}
                            className="inline-flex w-full cursor-pointer items-center justify-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                          >
                            <Plus className="h-3.5 w-3.5" />
                            <span>Incluir exigência</span>
                          </button>
                        </div>

                        {/* Lista de Exigências com Controle de Reexame (2ª Entrada) */}
                        {exigenciasDraft.length > 0 && (
                          <div className="space-y-1.5">
                            {/* Fase E — Reexame Assistido (SRVFILES · Bloco Interno) */}
                            <div className="space-y-1.5 rounded-lg border border-indigo-200 bg-indigo-50/50 p-2 text-[10.5px] dark:border-indigo-500/25 dark:bg-indigo-500/10">
                              <div className="flex flex-wrap items-center justify-between gap-1.5">
                                <span className="font-bold text-indigo-950 dark:text-indigo-200">
                                  Reexame Assistido · SRVFILES
                                </span>
                                <div className="flex flex-wrap items-center gap-1">
                                  {resultadoReexameAssistido &&
                                    resultadoReexameAssistido.resumoContagem.cumpridasProvaveis > 0 && (
                                      <button
                                        type="button"
                                        onClick={aplicarTodasSugestoesProvaveis}
                                        className="cursor-pointer rounded bg-emerald-600 px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-emerald-700"
                                      >
                                        Aplicar prováveis (
                                        {resultadoReexameAssistido.resumoContagem.cumpridasProvaveis})
                                      </button>
                                    )}
                                  <button
                                    type="button"
                                    disabled={analisandoReexame}
                                    onClick={() => void executarReexameAssistido()}
                                    className="inline-flex cursor-pointer items-center gap-1 rounded bg-indigo-600 px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
                                  >
                                    {analisandoReexame ? (
                                      <Loader2 className="h-3 w-3 animate-spin" />
                                    ) : (
                                      <Sparkles className="h-3 w-3" />
                                    )}
                                    <span>
                                      {analisandoReexame
                                        ? 'Verificando...'
                                        : 'Analisar Reexame (SRVFILES)'}
                                    </span>
                                  </button>
                                </div>
                              </div>
                              {resultadoReexameAssistido && (
                                <div className="text-[10px] text-indigo-900/90 dark:text-indigo-200/90">
                                  {resultadoReexameAssistido.documentosAnalisados} doc(s) analisado(s) ·{' '}
                                  {resultadoReexameAssistido.resumoContagem.cumpridasProvaveis} provável(is) ·{' '}
                                  {resultadoReexameAssistido.resumoContagem.parciaisConferir} conferir ·{' '}
                                  {resultadoReexameAssistido.resumoContagem.pendentesSemEvidencia} sem evidência
                                  {resultadoReexameAssistido.avisos.length > 0
                                    ? ` · ${resultadoReexameAssistido.avisos[0]}`
                                    : ''}
                                </div>
                              )}
                              {erroReexameAssistido && (
                                <div className="text-[10px] font-medium text-rose-700 dark:text-rose-300">
                                  {erroReexameAssistido}
                                </div>
                              )}
                            </div>

                            {exigenciasDraft.map((ex) => {
                              const stReexame: StatusReexameExigencia = ex.statusReexame ?? 'PENDENTE';
                              const sugReexame = resultadoReexameAssistido?.sugestoes.find(
                                (s) => s.exigenciaId === ex.id,
                              );
                              return (
                                <div
                                  key={ex.id}
                                  className={`space-y-1.5 rounded-lg border p-2 text-[11px] transition ${
                                    stReexame === 'ATENDIDA'
                                      ? 'border-emerald-300 bg-emerald-50/60 dark:border-emerald-500/30 dark:bg-emerald-500/10'
                                      : stReexame === 'DISPENSADA'
                                        ? 'border-slate-200 bg-slate-50 opacity-85 dark:border-white/10 dark:bg-white/[0.02]'
                                        : 'border-slate-200 bg-white dark:border-white/10 dark:bg-white/[0.03]'
                                  }`}
                                >
                                  <div className="flex items-start justify-between gap-1.5">
                                    <div className="flex flex-wrap items-center gap-1">
                                      <span
                                        className={`rounded-full border px-1.5 py-0.5 text-[9.5px] font-bold leading-none ${FATORES_EXIGENCIA_META[ex.fator].badgeClass}`}
                                      >
                                        {FATORES_EXIGENCIA_META[ex.fator].label}
                                      </span>
                                      {sugReexame && (
                                        <span
                                          title={sugReexame.justificativaInterna}
                                          className={`rounded-full border px-1.5 py-0.5 text-[9.5px] font-bold leading-none ${
                                            sugReexame.statusSugerido === 'CUMPRIDA_PROVAVEL'
                                              ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-200'
                                              : sugReexame.statusSugerido === 'PARCIAL_CONFERIR'
                                                ? 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-200'
                                                : 'border-slate-200 bg-slate-50 text-slate-600 dark:border-white/10 dark:bg-white/5 dark:text-slate-300'
                                          }`}
                                        >
                                          {sugReexame.statusSugerido === 'CUMPRIDA_PROVAVEL'
                                            ? `Cumprida provável ${sugReexame.confiancaPct}%`
                                            : sugReexame.statusSugerido === 'PARCIAL_CONFERIR'
                                              ? `Conferir ${sugReexame.confiancaPct}%`
                                              : 'Sem evidência'}
                                        </span>
                                      )}
                                    </div>
                                    <button
                                      type="button"
                                      title="Remover exigência"
                                      onClick={() =>
                                        setExigenciasDraft((prev) =>
                                          prev.filter((i) => i.id !== ex.id),
                                        )
                                      }
                                      className="cursor-pointer rounded p-0.5 text-slate-400 hover:text-rose-600"
                                    >
                                      <Trash2 className="h-3 w-3" />
                                    </button>
                                  </div>
                                  {sugReexame && (
                                    <div className="flex flex-wrap items-center justify-between gap-1 rounded border border-slate-200/80 bg-slate-50/80 px-1.5 py-1 text-[10px] text-slate-700 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-300">
                                      <span className="min-w-0 flex-1">{sugReexame.justificativaInterna}</span>
                                      {sugReexame.statusSugerido === 'CUMPRIDA_PROVAVEL' &&
                                        stReexame === 'PENDENTE' && (
                                          <button
                                            type="button"
                                            onClick={() => aplicarSugestaoReexameItem(sugReexame)}
                                            className="shrink-0 cursor-pointer rounded bg-emerald-600 px-1.5 py-0.5 text-[9.5px] font-semibold text-white hover:bg-emerald-700"
                                          >
                                            Marcar Atendida
                                          </button>
                                        )}
                                    </div>
                                  )}
                                  <div
                                    className={`font-semibold ${
                                      stReexame === 'DISPENSADA'
                                        ? 'line-through text-slate-500 dark:text-slate-400'
                                        : 'text-slate-900 dark:text-white'
                                    }`}
                                  >
                                    {ex.titulo}
                                  </div>
                                  {ex.descricao && (
                                    <p className="text-slate-600 dark:text-slate-400">{ex.descricao}</p>
                                  )}
                                  {ex.baseLegal && (
                                    <div className="text-[10px] italic text-slate-500 dark:text-slate-400">
                                      {ex.baseLegal}
                                      {ex.conferirVigencia ? ' [conferir vigência]' : ''}
                                    </div>
                                  )}

                                  <div className="flex flex-wrap items-center gap-1 border-t border-slate-100 pt-1.5 dark:border-white/10">
                                    {(
                                      [
                                        { value: 'PENDENTE' as const, label: 'Pendente' },
                                        { value: 'ATENDIDA' as const, label: 'Atendida' },
                                        { value: 'DISPENSADA' as const, label: 'Dispensada' },
                                      ] as const
                                    ).map((opt) => {
                                      const active = stReexame === opt.value;
                                      const activeCls =
                                        opt.value === 'ATENDIDA'
                                          ? 'bg-emerald-600 text-white'
                                          : opt.value === 'DISPENSADA'
                                            ? 'bg-slate-600 text-white'
                                            : 'bg-amber-600 text-white';
                                      return (
                                        <button
                                          key={opt.value}
                                          type="button"
                                          onClick={() =>
                                            setExigenciasDraft((prev) =>
                                              atualizarStatusReexameItem(prev, ex.id, opt.value),
                                            )
                                          }
                                          className={`cursor-pointer rounded-md px-2 py-0.5 text-[10px] font-semibold transition ${
                                            active
                                              ? activeCls
                                              : 'border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-white/10 dark:bg-white/5 dark:text-slate-300'
                                          }`}
                                        >
                                          {opt.label}
                                        </button>
                                      );
                                    })}
                                  </div>

                                  {stReexame !== 'PENDENTE' && (
                                    <input
                                      type="text"
                                      value={ex.observacaoReexame ?? ''}
                                      onChange={(e) =>
                                        setExigenciasDraft((prev) =>
                                          atualizarStatusReexameItem(
                                            prev,
                                            ex.id,
                                            stReexame,
                                            e.target.value,
                                          ),
                                        )
                                      }
                                      placeholder="Observação interna do reexame (não sai na Nota)..."
                                      className="w-full rounded border border-slate-200 bg-white px-2 py-1 text-[10.5px] text-slate-800 placeholder:text-slate-400 dark:border-white/10 dark:bg-white/5 dark:text-slate-200"
                                    />
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}

                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-bold text-slate-900 dark:text-white">
                              Texto da Nota Devolutiva
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                const proto = String(
                                  dossie.processo.numeroProtocoloExterno ||
                                    dossie.processo.protocoloLocal ||
                                    dossie.processo.id,
                                );
                                setNotaTextoDraft(
                                  montarTextoNotaDevolutivaLimpa({
                                    numeroProtocolo: proto,
                                    matriculas: dossie.matriculas.map((m) => m.numeroMatricula),
                                    naturezaTitulo: dossie.processo.naturezaDescricao,
                                    dataLimiteValidade: dossie.processo.dataLimiteValidade,
                                    exigencias: exigenciasDraft,
                                  }),
                                );
                              }}
                              className="cursor-pointer rounded border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[10.5px] font-semibold text-indigo-700 hover:bg-indigo-100 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-200"
                            >
                              Gerar texto limpo
                            </button>
                          </div>
                          <textarea
                            rows={6}
                            value={notaTextoDraft}
                            onChange={(e) => setNotaTextoDraft(e.target.value)}
                            placeholder="Clique em 'Gerar texto limpo' ou redija a Nota Devolutiva..."
                            className="w-full rounded-lg border border-slate-200 bg-white p-2 text-[11px] leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none dark:border-white/10 dark:bg-white/5 dark:text-white"
                          />
                        </div>

                        <div className="flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            disabled={savingFiorix}
                            onClick={() =>
                              void patchDossieFiorix(
                                {
                                  exigencias: exigenciasDraft,
                                  notaDevolutivaTexto: notaTextoDraft || null,
                                  statusCanonico: 'DEVOLVIDO_NOTA',
                                },
                                'Nota Devolutiva salva e protocolo movido para Nota de Exigências.',
                              )
                            }
                            className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1 rounded-lg bg-rose-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
                          >
                            <Save className="h-3.5 w-3.5" />
                            <span>Salvar Nota (Devolvido)</span>
                          </button>
                          <button
                            type="button"
                            disabled={
                              exportingDocxKey === 'nota' ||
                              (!notaTextoDraft.trim() && exigenciasDraft.length === 0)
                            }
                            onClick={() =>
                              void exportarDocx({
                                key: 'nota',
                                tipoDocumento: 'NOTA_DEVOLUTIVA',
                                textoOverride: notaTextoDraft.trim() || undefined,
                                exigenciasOverride:
                                  exigenciasDraft.length > 0 ? exigenciasDraft : undefined,
                              })
                            }
                            className="inline-flex cursor-pointer items-center justify-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-600 hover:text-white disabled:opacity-50 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-200"
                          >
                            {exportingDocxKey === 'nota' ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <FileDown className="h-3.5 w-3.5" />
                            )}
                            <span>Exportar .docx</span>
                          </button>
                          {dossieFiorix?.statusCanonico === 'DEVOLVIDO_NOTA' &&
                            (() => {
                              const permEstornarNota = podeEstornarDecisaoDossie({
                                statusCanonico: dossieFiorix.statusCanonico,
                                qualificadorAtualId: dossieFiorix.qualificadorAtualId,
                                gateUsuarioId: dossieFiorix.gateUsuarioId ?? null,
                                usuarioAtualId: currentUserId,
                                papelSistema,
                                papelRegistral,
                                canHomologarGate,
                              });
                              if (!permEstornarNota.permitido) return null;
                              return (
                                <button
                                  type="button"
                                  disabled={savingFiorix || enviandoEstorno}
                                  onClick={() => {
                                    setMotivoEstornoDraft('');
                                    setEstornoAlvo({
                                      recepcaoProcessoId: dossie.processo.id,
                                      numeroProtocolo: String(
                                        dossie.processo.numeroProtocoloExterno ||
                                          dossie.processo.protocoloLocal ||
                                          dossie.processo.id,
                                      ),
                                      tipo: 'EXIGENCIAS',
                                      ehEstornoGerencial: permEstornarNota.ehEstornoGerencial,
                                      gateUsuarioNome:
                                        dossieFiorix.gateUsuarioNome ??
                                        dossieFiorix.qualificadorAtualNome ??
                                        null,
                                      origem: 'estudio',
                                    });
                                  }}
                                  className="inline-flex cursor-pointer items-center justify-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-[11px] font-semibold text-amber-800 transition hover:border-amber-600 hover:bg-amber-600 hover:text-white disabled:opacity-60 dark:border-amber-500/35 dark:bg-amber-500/15 dark:text-amber-200 dark:hover:border-amber-500 dark:hover:bg-amber-500 dark:hover:text-white"
                                >
                                  <Undo2 className="h-3.5 w-3.5" />
                                  <span>Estornar Exigências</span>
                                </button>
                              );
                            })()}
                        </div>
                      </div>
                    )}

                    {copilotTab === 'avisos' && (() => {
                      const vvrValidos = dossie.vvrResultados.filter((v) => !v.possuiErro);
                      const pendenciasNaoVvr = dossie.pendencias.filter(
                        (p) => String(p.tipo || '').trim().toUpperCase() !== 'ERRO_VVR',
                      );
                      const idsTratadosAtos = new Set(diagnosticoAtosRobo?.pendenciaIdsTratados ?? []);
                      const pendenciasRestantes = pendenciasNaoVvr.filter(
                        (p) => !idsTratadosAtos.has(p.id),
                      );
                      const itensAtosRobo = diagnosticoAtosRobo?.itens ?? [];
                      const mostrarCardDiagnosticoVvr =
                        diagnosticoVvr &&
                        (diagnosticoVvr.temErroVvrRobo ||
                          diagnosticoVvr.sqls.length > 0 ||
                          Boolean(diagnosticoVvr.docFiscalPrincipal));

                      return (
                        <>
                          {vvrValidos.map((v) => (
                            <div
                              key={v.id}
                              className="space-y-1 rounded-xl border border-emerald-300 bg-emerald-50/70 p-3 text-emerald-950 dark:border-emerald-500/35 dark:bg-emerald-500/10 dark:text-emerald-100"
                            >
                              <div className="font-bold">
                                VVR / ITBI-SP · SQL {v.numeroContribuinte || '—'}
                              </div>
                              <div>
                                Valor venal de referência:{' '}
                                <strong>{v.valorVenalReferencia || '—'}</strong>
                              </div>
                            </div>
                          ))}

                          {mostrarCardDiagnosticoVvr && diagnosticoVvr && (
                            <div
                              className={`space-y-2.5 rounded-xl border p-3 text-xs ${
                                diagnosticoVvr.statusVisual === 'SUPRIDO_CONFERIDO'
                                  ? 'border-emerald-300 bg-emerald-50/75 text-emerald-950 dark:border-emerald-500/35 dark:bg-emerald-950/30 dark:text-emerald-100'
                                  : diagnosticoVvr.statusVisual === 'INFO_AREA_MAIOR_OU_ISENCAO'
                                    ? 'border-sky-300 bg-sky-50/80 text-sky-950 dark:border-sky-500/40 dark:bg-sky-950/35 dark:text-sky-100'
                                    : diagnosticoVvr.statusVisual === 'ATENCAO_CONFERENCIA_MANUAL'
                                      ? 'border-amber-300 bg-amber-50/85 text-amber-950 dark:border-amber-500/40 dark:bg-amber-950/35 dark:text-amber-100'
                                      : 'border-slate-200 bg-slate-50 text-slate-900 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-100'
                              }`}
                            >
                              <div className="flex flex-wrap items-center justify-between gap-1.5">
                                <span className="font-bold">{diagnosticoVvr.tituloCurto}</span>
                                <span
                                  className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold leading-none ${
                                    diagnosticoVvr.statusVisual === 'SUPRIDO_CONFERIDO'
                                      ? 'border-emerald-300 bg-white/80 text-emerald-800 dark:border-emerald-500/40 dark:bg-emerald-500/20 dark:text-emerald-200'
                                      : diagnosticoVvr.statusVisual === 'INFO_AREA_MAIOR_OU_ISENCAO'
                                        ? 'border-sky-300 bg-white/80 text-sky-900 dark:border-sky-500/40 dark:bg-sky-500/20 dark:text-sky-200'
                                        : diagnosticoVvr.statusVisual === 'ATENCAO_CONFERENCIA_MANUAL'
                                          ? 'border-amber-300 bg-white/80 text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/20 dark:text-amber-200'
                                          : 'border-slate-300 bg-white/80 text-slate-700 dark:border-white/15 dark:bg-white/10 dark:text-slate-300'
                                  }`}
                                >
                                  {diagnosticoVvr.badgeLabel}
                                </span>
                              </div>

                              <p className="text-[11px] leading-relaxed opacity-95">
                                {diagnosticoVvr.explicacaoClara}
                              </p>

                              {diagnosticoVvr.sqls.length > 0 && (
                                <div className="flex flex-wrap items-center gap-1.5">
                                  {diagnosticoVvr.sqls.map((sq) => (
                                    <div
                                      key={sq.digitos}
                                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white/90 px-2 py-1 font-mono text-[11px] font-bold text-slate-900 dark:border-white/15 dark:bg-black/30 dark:text-white"
                                    >
                                      <span>SQL {sq.formatado}</span>
                                      {diagnosticoVvr.ehAreaMaior && (
                                        <span className="rounded bg-amber-100 px-1 py-0.5 font-sans text-[9.5px] font-semibold text-amber-900 dark:bg-amber-500/25 dark:text-amber-200">
                                          Área maior
                                        </span>
                                      )}
                                      <button
                                        type="button"
                                        title={`Copiar SQL ${sq.formatado}`}
                                        onClick={() => {
                                          void navigator.clipboard
                                            ?.writeText(sq.formatado)
                                            .then(() =>
                                              showFiorixFeedback(
                                                'ok',
                                                `SQL ${sq.formatado} copiado para a área de transferência.`,
                                              ),
                                            )
                                            .catch(() =>
                                              showFiorixFeedback(
                                                'err',
                                                'Não foi possível copiar o SQL automaticamente.',
                                              ),
                                            );
                                        }}
                                        className="inline-flex cursor-pointer items-center gap-0.5 rounded border border-indigo-200 bg-indigo-50 px-1.5 py-0.5 font-sans text-[10px] font-semibold text-indigo-800 hover:bg-indigo-600 hover:text-white dark:border-indigo-500/40 dark:bg-indigo-500/20 dark:text-indigo-200"
                                      >
                                        <Copy className="h-2.5 w-2.5" />
                                        <span>Copiar</span>
                                      </button>
                                    </div>
                                  ))}
                                </div>
                              )}

                              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                                <a
                                  href={PMSP_VVR_CONSULTA_URL}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 rounded-lg border border-indigo-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-indigo-800 transition hover:bg-indigo-600 hover:text-white dark:border-indigo-500/40 dark:bg-indigo-500/15 dark:text-indigo-200 dark:hover:bg-indigo-500 dark:hover:text-white"
                                >
                                  <ExternalLink className="h-3 w-3" />
                                  <span>Abrir Portal VVR (PMSP)</span>
                                </a>

                                {diagnosticoVvr.statusVisual === 'ATENCAO_CONFERENCIA_MANUAL' &&
                                  dossieFiorix &&
                                  dossieFiorix.statusCanonico !== 'HOMOLOGADO_PARA_WEBRI' &&
                                  dossieFiorix.statusCanonico !== 'CONCLUIDO_WEBRI' &&
                                  dossieFiorix.statusCanonico !== 'DEVOLVIDO_NOTA' && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const nextChecklist = checklistDraft.map((c) =>
                                          c.codigo === 'fiscal_emolumentos'
                                            ? {
                                                ...c,
                                                status: 'OK' as const,
                                                observacao:
                                                  'VVR / base fiscal conferida manualmente no Portal PMSP.',
                                              }
                                            : c,
                                        );
                                        setChecklistDraft(nextChecklist);
                                        void salvarChecklistSilencioso(nextChecklist);
                                        showFiorixFeedback(
                                          'ok',
                                          'VVR confirmado e marcado como OK no Checklist Fiscal.',
                                        );
                                      }}
                                      className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-emerald-600 bg-emerald-600 px-2.5 py-1.5 text-[11px] font-semibold text-white transition hover:bg-emerald-700"
                                    >
                                      <CheckCircle2 className="h-3 w-3" />
                                      <span>Confirmar VVR conferido</span>
                                    </button>
                                  )}

                                {diagnosticoVvr.docIsencaoItbi && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setPainel1Mode('original');
                                      selecionarDocumento(diagnosticoVvr.docIsencaoItbi!);
                                    }}
                                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-900 transition hover:bg-emerald-600 hover:text-white dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-200 dark:hover:bg-emerald-500 dark:hover:text-white"
                                  >
                                    <FileText className="h-3 w-3" />
                                    <span>Abrir Declaração de Isenção ITBI-IV</span>
                                  </button>
                                )}

                                {!diagnosticoVvr.docIsencaoItbi && diagnosticoVvr.docGuiaItbi && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setPainel1Mode('original');
                                      selecionarDocumento(diagnosticoVvr.docGuiaItbi!);
                                    }}
                                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-900 transition hover:bg-emerald-600 hover:text-white dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-200 dark:hover:bg-emerald-500 dark:hover:text-white"
                                  >
                                    <FileText className="h-3 w-3" />
                                    <span>Abrir Guia ITBI anexada</span>
                                  </button>
                                )}

                                {diagnosticoVvr.docIptuOuVvr && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setPainel1Mode('original');
                                      selecionarDocumento(diagnosticoVvr.docIptuOuVvr!);
                                    }}
                                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-800 transition hover:bg-slate-200 dark:border-white/15 dark:bg-white/10 dark:text-slate-100"
                                  >
                                    <FileText className="h-3 w-3" />
                                    <span>Abrir IPTU / VVR</span>
                                  </button>
                                )}
                              </div>

                              {diagnosticoVvr.mensagensBrutasRobo.length > 0 && (
                                <details className="pt-1 text-[10.5px] opacity-85">
                                  <summary className="cursor-pointer font-semibold hover:underline">
                                    Ver log técnico bruto do robô SiplanIA
                                  </summary>
                                  <div className="mt-1 space-y-1 rounded-md border border-slate-300/60 bg-white/70 p-2 font-mono text-[10px] text-slate-700 dark:border-white/10 dark:bg-black/30 dark:text-slate-300">
                                    {diagnosticoVvr.mensagensBrutasRobo.map((msg, i) => (
                                      <div key={i}>ERRO_VVR: {msg}</div>
                                    ))}
                                  </div>
                                </details>
                              )}
                            </div>
                          )}

                          {itensAtosRobo.map((item) => (
                            <div
                              key={item.id}
                              className={`space-y-2 rounded-xl border p-3 text-xs ${
                                item.statusVisual === 'SUPRIDO_PELO_FIORIX'
                                  ? 'border-emerald-300 bg-emerald-50/75 text-emerald-950 dark:border-emerald-500/35 dark:bg-emerald-950/30 dark:text-emerald-100'
                                  : item.statusVisual === 'ACAO_ASSISTIDA_FIORIX'
                                    ? 'border-sky-300 bg-sky-50/80 text-sky-950 dark:border-sky-500/40 dark:bg-sky-950/35 dark:text-sky-100'
                                    : 'border-amber-300 bg-amber-50/85 text-amber-950 dark:border-amber-500/40 dark:bg-amber-950/35 dark:text-amber-100'
                              }`}
                            >
                              <div className="flex flex-wrap items-center justify-between gap-1.5">
                                <span className="font-bold">{item.tituloCurto}</span>
                                <span
                                  className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold leading-none ${
                                    item.statusVisual === 'SUPRIDO_PELO_FIORIX'
                                      ? 'border-emerald-300 bg-white/80 text-emerald-800 dark:border-emerald-500/40 dark:bg-emerald-500/20 dark:text-emerald-200'
                                      : item.statusVisual === 'ACAO_ASSISTIDA_FIORIX'
                                        ? 'border-sky-300 bg-white/80 text-sky-900 dark:border-sky-500/40 dark:bg-sky-500/20 dark:text-sky-200'
                                        : 'border-amber-300 bg-white/80 text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/20 dark:text-amber-200'
                                  }`}
                                >
                                  {item.badgeLabel}
                                </span>
                              </div>

                              <p className="text-[11px] leading-relaxed opacity-95">
                                {item.explicacaoClara}
                              </p>

                              {item.acaoSugerida && item.acaoLabel && (
                                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (item.acaoSugerida === 'ABRIR_CONTRADITORIO') {
                                        setCopilotTab('contraditorio');
                                      } else if (item.acaoSugerida === 'ABRIR_ATOS') {
                                        setCopilotTab('atos');
                                      } else if (item.acaoSugerida === 'ABRIR_NOTA') {
                                        setCopilotTab('nota');
                                      } else if (item.acaoSugerida === 'REVALIDAR_WEBRI') {
                                        void revalidarContraditorioWebri(dossie);
                                      }
                                    }}
                                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-indigo-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-indigo-800 transition hover:bg-indigo-600 hover:text-white dark:border-indigo-500/40 dark:bg-indigo-500/15 dark:text-indigo-200 dark:hover:bg-indigo-500 dark:hover:text-white"
                                  >
                                    <span>{item.acaoLabel}</span>
                                  </button>
                                </div>
                              )}

                              <details className="pt-1 text-[10.5px] opacity-85">
                                <summary className="cursor-pointer font-semibold hover:underline">
                                  Ver log técnico bruto do robô SiplanIA
                                </summary>
                                <div className="mt-1 rounded-md border border-slate-300/60 bg-white/70 p-2 font-mono text-[10px] text-slate-700 dark:border-white/10 dark:bg-black/30 dark:text-slate-300">
                                  {item.tipoOriginal}: {item.mensagemBruta}
                                </div>
                              </details>
                            </div>
                          ))}

                          {pendenciasRestantes.map((p) => (
                            <div
                              key={p.id}
                              className="space-y-1 rounded-xl border border-amber-200 bg-amber-50 p-3 text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-1 font-bold">
                                <span>
                                  {p.tipo || 'Pendência'} ({p.status || '—'})
                                </span>
                                <span className="text-[9.5px] font-medium opacity-75">
                                  Log do robô SiplanIA
                                </span>
                              </div>
                              <div>{p.descricao || p.arquivoOrigem || '—'}</div>
                            </div>
                          ))}

                          {exportacoes.length > 0 && (
                            <div className="space-y-1.5 border-t border-slate-200 pt-2 dark:border-white/10">
                              <div className="text-[11px] font-bold text-slate-900 dark:text-white">
                                Exportações .docx registradas ({exportacoes.length})
                              </div>
                              {exportacoes.map((exp) => (
                                <div
                                  key={exp.id}
                                  className="space-y-0.5 rounded-xl border border-slate-200 bg-slate-50 p-2.5 text-[11px] dark:border-white/10 dark:bg-white/[0.03]"
                                >
                                  <div className="font-mono font-semibold text-slate-900 dark:text-white">
                                    {exp.nomeArquivo}
                                  </div>
                                  <div className="text-[10px] text-slate-500 dark:text-slate-400">
                                    {exp.usuarioNome} · {formatDateTimeCompactBr(exp.createdAt)} · SHA{' '}
                                    <span className="font-mono">{exp.hashSha256.slice(0, 12)}…</span>
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}

                          {vvrValidos.length === 0 &&
                            !mostrarCardDiagnosticoVvr &&
                            itensAtosRobo.length === 0 &&
                            pendenciasRestantes.length === 0 &&
                            exportacoes.length === 0 && (
                              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-slate-600 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-400">
                                Nenhum resultado VVR ou pendência adicional registrado.
                              </div>
                            )}
                        </>
                      );
                    })()}
                    </div>
                  </div>
                )}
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
                      <span className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${statusSeloCorClasses(n.status)}`}>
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

      <ProdutividadeEscreventeModal
        open={produtividadeAberta}
        onClose={() => setProdutividadeAberta(false)}
      />

      {/* Modal de confirmação — Desistir da conferência registral */}
      {desistenciaAlvo && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-desistencia-titulo"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-xs"
          onClick={() => {
            if (!enviandoDesistencia) {
              setDesistenciaAlvo(null);
              setMotivoDesistenciaDraft('');
            }
          }}
        >
          <div
            className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-white/10 dark:bg-[#0F172A]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300">
                  <Undo2 className="h-4 w-4" />
                </div>
                <div>
                  <h3
                    id="modal-desistencia-titulo"
                    className="text-sm font-bold text-slate-900 dark:text-white"
                  >
                    {desistenciaAlvo.ehLiberacaoGerencial
                      ? `Liberar protocolo para a fila — ${desistenciaAlvo.numeroProtocolo}`
                      : `Desistir da conferência — Protocolo ${desistenciaAlvo.numeroProtocolo}`}
                  </h3>
                  {desistenciaAlvo.ehLiberacaoGerencial &&
                    desistenciaAlvo.qualificadorAtualNome && (
                      <p className="mt-0.5 text-[11px] font-medium text-amber-700 dark:text-amber-300">
                        Atualmente atribuído a: {desistenciaAlvo.qualificadorAtualNome}
                      </p>
                    )}
                </div>
              </div>
              <button
                type="button"
                disabled={enviandoDesistencia}
                onClick={() => {
                  setDesistenciaAlvo(null);
                  setMotivoDesistenciaDraft('');
                }}
                className="cursor-pointer rounded-lg p-1 text-slate-500 transition hover:bg-slate-100 hover:text-slate-700 disabled:opacity-50 dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-white"
                aria-label="Fechar janela"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="mt-3 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              Ao desistir, este protocolo volta para a fila disponível para outro colaborador
              assumir. Todo o histórico de anotações já registrado continua preservado para
              auditoria.
            </p>

            <div className="mt-4 space-y-2">
              <div className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                Sugestões rápidas de motivo (opcional)
              </div>
              <div className="flex flex-wrap gap-1.5">
                {MOTIVOS_DESISTENCIA_SUGERIDOS.map((sugestao) => {
                  const selecionado = motivoDesistenciaDraft.trim() === sugestao;
                  return (
                    <button
                      key={sugestao}
                      type="button"
                      disabled={enviandoDesistencia}
                      onClick={() =>
                        setMotivoDesistenciaDraft(selecionado ? '' : sugestao)
                      }
                      className={`cursor-pointer rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                        selecionado
                          ? 'border-indigo-600 bg-indigo-600 text-white dark:border-indigo-500 dark:bg-indigo-500'
                          : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-white/10 dark:bg-white/5 dark:text-slate-300 dark:hover:bg-white/10'
                      }`}
                    >
                      {sugestao}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="mt-3 space-y-1.5">
              <label
                htmlFor="motivo-desistencia-input"
                className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200"
              >
                Motivo da desistência (opcional)
              </label>
              <textarea
                id="motivo-desistencia-input"
                rows={3}
                maxLength={500}
                disabled={enviandoDesistencia}
                value={motivoDesistenciaDraft}
                onChange={(e) => setMotivoDesistenciaDraft(e.target.value)}
                placeholder="Ex.: Protocolo aberto por engano ou encaminhado para outro escrevente."
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none dark:border-white/10 dark:bg-white/5 dark:text-white dark:placeholder:text-slate-500"
              />
              <div className="text-right font-mono text-[10px] text-slate-400">
                {motivoDesistenciaDraft.length}/500
              </div>
            </div>

            <div className="mt-4 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={enviandoDesistencia}
                onClick={() => {
                  setDesistenciaAlvo(null);
                  setMotivoDesistenciaDraft('');
                }}
                className="cursor-pointer rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-60 dark:border-white/10 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={enviandoDesistencia}
                onClick={() => void confirmarDesistenciaProtocolo()}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {enviandoDesistencia ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Undo2 className="h-3.5 w-3.5" />
                )}
                <span>
                  {desistenciaAlvo.ehLiberacaoGerencial
                    ? 'Confirmar liberação'
                    : 'Confirmar desistência'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal de confirmação — Estornar status Conferido */}
      {estornoAlvo && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-estorno-titulo"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-xs"
          onClick={() => {
            if (!enviandoEstorno) {
              setEstornoAlvo(null);
              setMotivoEstornoDraft('');
            }
          }}
        >
          <div
            className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-white/10 dark:bg-[#0F172A]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300">
                  <Undo2 className="h-4 w-4" />
                </div>
                <div>
                  <h3
                    id="modal-estorno-titulo"
                    className="text-sm font-bold text-slate-900 dark:text-white"
                  >
                    {estornoAlvo.tipo === 'EXIGENCIAS'
                      ? `Estornar Exigências — Protocolo ${estornoAlvo.numeroProtocolo}`
                      : `Estornar Conferido — Protocolo ${estornoAlvo.numeroProtocolo}`}
                  </h3>
                  {estornoAlvo.ehEstornoGerencial && estornoAlvo.gateUsuarioNome && (
                    <p className="mt-0.5 text-[11px] font-medium text-amber-700 dark:text-amber-300">
                      {estornoAlvo.tipo === 'EXIGENCIAS'
                        ? `Registro anterior efetuado por: ${estornoAlvo.gateUsuarioNome}`
                        : `Homologação anterior registrada por: ${estornoAlvo.gateUsuarioNome}`}
                    </p>
                  )}
                </div>
              </div>
              <button
                type="button"
                disabled={enviandoEstorno}
                onClick={() => {
                  setEstornoAlvo(null);
                  setMotivoEstornoDraft('');
                }}
                className="cursor-pointer rounded-lg p-1 text-slate-500 transition hover:bg-slate-100 hover:text-slate-700 disabled:opacity-50 dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-white"
                aria-label="Fechar janela"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="mt-3 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              {estornoAlvo.tipo === 'EXIGENCIAS'
                ? estornoAlvo.origem === 'fila'
                  ? 'Ao estornar, o protocolo deixa de constar como Devolvido com Nota de Exigências no FIORIX e volta para a fila em aberto. Exigências, texto da nota, checklist e todo o histórico de auditoria continuam preservados; nada é alterado no WebRI. A confirmação do contraditório ao vivo será zerada para nova conferência.'
                  : 'Ao estornar, o protocolo deixa de constar como Devolvido com Nota de Exigências no FIORIX e é reaberto em qualificação para revisão. Exigências, texto da nota, checklist e todo o histórico de auditoria continuam preservados; nada é alterado no WebRI. A confirmação do contraditório ao vivo será zerada para nova conferência.'
                : estornoAlvo.origem === 'fila'
                  ? 'Ao estornar, o protocolo deixa de constar como Conferido no FIORIX e volta para a fila em aberto. Checklist, minuta e todo o histórico de auditoria continuam preservados; nada é alterado no WebRI. A confirmação do contraditório ao vivo será zerada para nova conferência.'
                  : 'Ao estornar, o protocolo deixa de constar como Conferido no FIORIX e é reaberto em qualificação para edição. Checklist, minuta e todo o histórico de auditoria continuam preservados; nada é alterado no WebRI. A confirmação do contraditório ao vivo será zerada para nova conferência.'}
            </p>

            <div className="mt-4 space-y-2">
              <div className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                Sugestões rápidas de motivo (opcional)
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(estornoAlvo.tipo === 'EXIGENCIAS'
                  ? MOTIVOS_ESTORNO_EXIGENCIAS_SUGERIDOS
                  : MOTIVOS_ESTORNO_CONFERIDO_SUGERIDOS
                ).map((sugestao) => {
                  const selecionado = motivoEstornoDraft.trim() === sugestao;
                  return (
                    <button
                      key={sugestao}
                      type="button"
                      disabled={enviandoEstorno}
                      onClick={() =>
                        setMotivoEstornoDraft(selecionado ? '' : sugestao)
                      }
                      className={`cursor-pointer rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                        selecionado
                          ? 'border-amber-600 bg-amber-600 text-white dark:border-amber-500 dark:bg-amber-500'
                          : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-white/10 dark:bg-white/5 dark:text-slate-300 dark:hover:bg-white/10'
                      }`}
                    >
                      {sugestao}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="mt-3 space-y-1.5">
              <label
                htmlFor="motivo-estorno-input"
                className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200"
              >
                Motivo do estorno (opcional)
              </label>
              <textarea
                id="motivo-estorno-input"
                rows={3}
                maxLength={500}
                disabled={enviandoEstorno}
                value={motivoEstornoDraft}
                onChange={(e) => setMotivoEstornoDraft(e.target.value)}
                placeholder={
                  estornoAlvo.tipo === 'EXIGENCIAS'
                    ? 'Ex.: Protocolo devolvido por engano ou exigências cumpridas.'
                    : 'Ex.: Protocolo homologado antes de conferir novo anexo ou ajuste na minuta.'
                }
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-amber-500 focus:outline-none dark:border-white/10 dark:bg-white/5 dark:text-white dark:placeholder:text-slate-500"
              />
              <div className="text-right font-mono text-[10px] text-slate-400">
                {motivoEstornoDraft.length}/500
              </div>
            </div>

            <div className="mt-4 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={enviandoEstorno}
                onClick={() => {
                  setEstornoAlvo(null);
                  setMotivoEstornoDraft('');
                }}
                className="cursor-pointer rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-60 dark:border-white/10 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={enviandoEstorno}
                onClick={() => void confirmarEstornoConferido()}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-amber-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-amber-700 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {enviandoEstorno ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Undo2 className="h-3.5 w-3.5" />
                )}
                <span>Confirmar estorno</span>
              </button>
            </div>
          </div>
        </div>
      )}
      {feedbackFiorix && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-5 right-5 z-50 flex max-w-md items-start gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-medium shadow-xl backdrop-blur-sm ${
            feedbackFiorix.kind === 'ok'
              ? 'border-emerald-300 bg-emerald-50/95 text-emerald-950 dark:border-emerald-500/40 dark:bg-emerald-950/90 dark:text-emerald-100'
              : 'border-rose-300 bg-rose-50/95 text-rose-950 dark:border-rose-500/40 dark:bg-rose-950/90 dark:text-rose-100'
          }`}
        >
          {feedbackFiorix.kind === 'ok' ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
          ) : (
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
          )}
          <span className="leading-snug">{feedbackFiorix.text}</span>
          <button
            type="button"
            onClick={() => setFeedbackFiorix(null)}
            aria-label="Fechar aviso"
            className="ml-1 shrink-0 cursor-pointer rounded p-0.5 hover:bg-black/5 dark:hover:bg-white/10"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
