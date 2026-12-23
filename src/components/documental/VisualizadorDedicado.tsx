'use client';

import React, { useState, useEffect, useMemo, useRef } from 'react';
import Link from 'next/link';
import { sanitizeDocumentHtml } from '@/lib/security/html-sanitizer';
import {
  Building2,
  FileText,
  Search,
  ZoomIn,
  ZoomOut,
  RotateCw,
  RotateCcw,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ChevronsLeft,
  ChevronsRight,
  Eye,
  EyeOff,
  Download,
  ExternalLink,
  Printer,
  PanelLeft,
  PanelLeftClose,
  Contrast,
  Hand,
  CheckSquare,
  Square,
  FolderOpen,
  RefreshCw,
  Upload,
  Maximize2,
  Minimize2,
  Check,
  HardDrive,
  FileSearch,
  Folder,
  ArrowUp,
  X,
  Loader2,
  Star,
  User,
  LogOut,
} from 'lucide-react';
import {
  calcularDestaquesOcrDocumento,
  casaTermoPesquisaLocal,
  construirUrlIframePdf,
  destacarTermoEmHtmlSanitizado,
  extrairAlvoDiretoMatriculaLv2,
  extrairTokensDestaquePesquisa,
  obterRotuloSessaoAcervo,
  obterIniciaisUsuario,
  ordenarResultadosPesquisaVisualizador,
  type OcrWordTuple,
} from '@/lib/documental/visualizadorHelpers';
import { handleSignOut } from '@/app/actions/auth';
import { clearClientSessionCaches } from '@/lib/navigation/client-data';
import { BotaoVoltarTelaAnterior } from '@/components/ui/BotaoVoltarTelaAnterior';
import type { AbaGestaoDocumentalLink } from './GestaoDocumentalAbas';
import { getFichaRotulo, DocumentTextResult } from './DocumentPreviewModal';
import { JanelaSeparadaMenu } from './JanelaSeparadaMenu';
import {
  memorizarMonitorAtual,
  CANAL_VISUALIZADOR_LV2,
  type MensagemVisualizadorLv2,
} from '@/lib/documental/janelasDocumento';
import {
  baixarArquivoOriginalViaHttps,
  imprimirJanelaQuandoImagensCarregarem,
  isIOSOrIPadOS,
  LinkLocalExpiradoError,
  resolverPdfParaNavegador,
} from '@/lib/documental/pdfTransfer';
import {
  RAIZES_DOCUMENTAL,
  UNIDADES_PRINCIPAIS,
  getRaizDocumental,
  arquivoPertenceAPasta,
  resolverCaminhoCanonicoUnidade,
  formatarCaminhoPasta,
  lerPastasFavoritas,
  PASTAS_FAVORITAS_PADRAO,
  alternarPastaFavoritaNoStorage,
  verificarPastaFavorita,
  EVENTO_FAVORITOS_ATUALIZADOS,
  normalizarTermoPesquisaDocumental,
  type RaizId,
  type PastaFavorita,
} from '@/lib/documental/pastasFavoritas';

interface MatchItem {
  name: string;
  relativePath: string;
  rootId: string;
  size?: number;
  modifiedAt?: string;
  matricula?: string;
}

interface ConnectorItem {
  id: string;
  name: string;
  lastSeenAt: string | null;
  role?: 'PRIMARY' | 'SECONDARY';
  operationalState?: 'ACTIVE' | 'STANDBY' | 'PAUSED';
  lanUrl?: string | null;
  isPrimaryActive?: boolean;
}

function isConnectorOnline(c: ConnectorItem): boolean {
  if (!c.lastSeenAt) return false;
  return Date.now() - new Date(c.lastSeenAt).getTime() < 120000;
}

function connectorItemScore(c: ConnectorItem): number {
  const online = isConnectorOnline(c);
  if (c.operationalState === 'ACTIVE' && online) return 4;
  if (c.operationalState === 'ACTIVE') return 3;
  if (c.operationalState !== 'PAUSED' && online) return 2;
  if (online) return 1;
  return 0;
}

// Pastas oficiais do 7º RI liberadas no Connector (VOL1, IMAGENS, DEP e atalhos oficiais)
const RAIZES = RAIZES_DOCUMENTAL;
const getRaiz = (rootId: string) => getRaizDocumental(rootId);

interface DirectoryEntry {
  name: string;
  type: 'dir' | 'file';
  relativePath: string;
  size?: number;
  modifiedAt?: string;
}
interface DirectoryListing {
  rootId: string;
  relativePath: string;
  entries: DirectoryEntry[];
  total: number;
  truncated: boolean;
}
interface ResultadoBusca {
  termo: string;
  files: MatchItem[];
  ocultados: number;
  parcial: boolean;
}

const MAX_ITENS_RENDERIZADOS = 500;
const normalizarTexto = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const normalizarCaminho = (s: string) => s.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '').toLowerCase();
const segmentosCaminho = (rel: string) => rel.split(/[\\/]/).filter(Boolean);

function formatarTamanho(bytes?: number): string {
  if (bytes === undefined) return '';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.ceil(bytes / 1024)).toLocaleString('pt-BR')} KB`;
  return `${(bytes / (1024 * 1024)).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} MB`;
}



const TAMANHO_PADRAO_KEN_DESCRICAO = '7,05 × 9,38 Pol • 1064 × 1417 px • 151 DPI';

export interface UsuarioVisualizadorResumo {
  nome: string;
  email: string;
  role: string;
}

export function VisualizadorDedicado({
  initialMatricula = "",
  initialSessao = "",
  modoJanelaSeparada = false,
  initialTermoDestaque = "",
  initialPagina,
  abasNavegacao = [],
  acessoExclusivoVisualizador = false,
  exibirBarraAbasTopo = false,
  usuarioAtual,
}: {
  initialMatricula?: string;
  initialSessao?: string;
  modoJanelaSeparada?: boolean;
  initialTermoDestaque?: string;
  initialPagina?: number;
  abasNavegacao?: AbaGestaoDocumentalLink[];
  acessoExclusivoVisualizador?: boolean;
  exibirBarraAbasTopo?: boolean;
  usuarioAtual?: UsuarioVisualizadorResumo;
} = {}) {
  // Conectores e Servidor
  const [connectors, setConnectors] = useState<ConnectorItem[]>([]);
  const [connectorId, setConnectorId] = useState('auto');

  // Explorador de pastas do cartório (pastaAtual = null → visão "Acervo" com as 3 pastas oficiais)
  const [pastaAtual, setPastaAtual] = useState<{ rootId: RaizId; relativePath: string } | null>(null);
  const [listagem, setListagem] = useState<DirectoryListing | null>(null);
  const [carregandoPasta, setCarregandoPasta] = useState(false);
  const [erroPasta, setErroPasta] = useState('');
  const listagemCacheRef = useRef(new Map<string, DirectoryListing>());
  const pedidoPastaRef = useRef(0);
  const pedidoDocRef = useRef(0);
  const [filtroPasta, setFiltroPasta] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [resultadosBusca, setResultadosBusca] = useState<ResultadoBusca | null>(null);

  // Documento atualmente carregado no visualizador
  const [documentoAtivo, setDocumentoAtivo] = useState<DocumentTextResult | null>(null);
  const [arquivoAtivo, setArquivoAtivo] = useState<MatchItem | null>(null);
  const [isLoadingDoc, setIsLoadingDoc] = useState(false);
  const [progressoPdf, setProgressoPdf] = useState<{ recebido: number; total: number } | null>(null);
  const [errorMessage, setErrorMessage] = useState('');
  const abortDocRef = useRef<AbortController | null>(null);
  const matriculaPendenteLv2Ref = useRef<string>('');
  const matriculaPendenteOpcoesRef = useRef<{ sessao?: string; termoDestaque?: string; paginaInicial?: number }>({});
  const [termoDestaque, setTermoDestaque] = useState('');
  const [destaqueVisivel, setDestaqueVisivel] = useState(true);
  const [ocrPorPagina, setOcrPorPagina] = useState<Record<number, OcrWordTuple[]>>({});
  const ocrPorPaginaRef = useRef<Record<number, OcrWordTuple[]>>({});
  const [ocrProgresso, setOcrProgresso] = useState<{ lidas: number; total: number } | null>(null);
  const [ocrConcluido, setOcrConcluido] = useState(false);
  const [indiceOcorrenciaAtiva, setIndiceOcorrenciaAtiva] = useState(0);
  const usuarioNavegouPaginaRef = useRef(false);
  const pedidoOcrRef = useRef(0);
  const fichasContainersRef = useRef<Record<number, HTMLDivElement | null>>({});

  // Controles de navegação e exibição Siplan Image
  const [currentPage, setCurrentPage] = useState(1);
  const [zoom, setZoom] = useState(100);
  const [rotation, setRotation] = useState(0);
  const [modoVisualizacao, setModoVisualizacao] = useState<'pagina' | 'todas'>('pagina');
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [sidebarTab, setSidebarTab] = useState<'miniaturas' | 'arquivos' | 'metadados'>('arquivos');
  // Área central exibindo o Explorador de pastas (estilo Windows) em vez do documento
  const [exploradorAberto, setExploradorAberto] = useState(true);
  const [imprimirTodas, setImprimirTodas] = useState(true);
  const [modoNegativo, setModoNegativo] = useState(false);
  const [isFullScreen, setIsFullScreen] = useState(false);
  const [menuAbasAberto, setMenuAbasAberto] = useState(false);
  const menuAbasRef = useRef<HTMLDivElement>(null);
  const [menuContaAberto, setMenuContaAberto] = useState(false);
  const menuContaRef = useRef<HTMLDivElement>(null);

  // Pan (arrastar com o mouse)
  const [panPosition, setPanPosition] = useState({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState(false);
  const panStartRef = useRef({ x: 0, y: 0, initialX: 0, initialY: 0 });
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Pastas favoritas (persistidas localmente e sincronizadas entre telas)
  const [pastasFavoritas, setPastasFavoritas] = useState<PastaFavorita[]>(PASTAS_FAVORITAS_PADRAO);
  const [mostrarCardsPastasServidor, setMostrarCardsPastasServidor] = useState(false);

  function toggleFavorito(rootId: RaizId, relativePath: string, rotulo?: string, e?: React.MouseEvent) {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    const { favoritos } = alternarPastaFavoritaNoStorage(rootId, relativePath, rotulo);
    setPastasFavoritas(favoritos);
  }

  useEffect(() => {
    setPastasFavoritas(lerPastasFavoritas());
    const sincronizarFavoritos = () => setPastasFavoritas(lerPastasFavoritas());
    window.addEventListener(EVENTO_FAVORITOS_ATUALIZADOS, sincronizarFavoritos);
    window.addEventListener('storage', sincronizarFavoritos);
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      setSidebarOpen(false);
    }

    // Carrega conectores e acompanha chaveamento automático do servidor ATIVO (pausado quando aba oculta)
    let ultimaCargaConnMs = 0;
    const carregarConectores = (forcar = false) => {
      if (!forcar && typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      ultimaCargaConnMs = Date.now();
      fetch('/api/gestao-documental', { cache: 'no-store' })
        .then(async res => {
          if (!res.ok) return;
          const data = await res.json();
          const lista: ConnectorItem[] = data.connectors || [];
          const ordenados = [...lista].sort((a, b) => connectorItemScore(b) - connectorItemScore(a));
          const activeOnline = ordenados.find(c => c.operationalState === 'ACTIVE' && isConnectorOnline(c));
          const activeAny = ordenados.find(c => c.operationalState === 'ACTIVE');
          const online = ordenados.find(c => isConnectorOnline(c) && c.operationalState !== 'PAUSED');
          const efetivo = activeOnline ?? activeAny ?? online ?? ordenados[0] ?? null;
          setConnectors(efetivo ? [efetivo] : []);
          setConnectorId(efetivo?.id || 'auto');
        })
        .catch(() => {});
    };
    const aoFocarVisualizador = () => {
      if (document.visibilityState === 'visible' && Date.now() - ultimaCargaConnMs >= 30000) {
        carregarConectores(true);
      }
    };
    carregarConectores(true);
    document.addEventListener('visibilitychange', aoFocarVisualizador);
    const intervaloConn = window.setInterval(() => carregarConectores(false), 120000);
    return () => {
      window.clearInterval(intervaloConn);
      document.removeEventListener('visibilitychange', aoFocarVisualizador);
      window.removeEventListener(EVENTO_FAVORITOS_ATUALIZADOS, sincronizarFavoritos);
      window.removeEventListener('storage', sincronizarFavoritos);
    };
  }, []);

  // PDFs baixados do Connector viram blob: em memória; libera o anterior ao trocar de documento/sair
  const pdfBlobUrlRef = useRef<string | null>(null);
  useEffect(() => () => {
    abortDocRef.current?.abort();
    if (pdfBlobUrlRef.current) URL.revokeObjectURL(pdfBlobUrlRef.current);
  }, []);

  const handleMouseDown = (e: React.MouseEvent) => {
    if (e.button !== 0) return;
    setIsPanning(true);
    panStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      initialX: panPosition.x,
      initialY: panPosition.y,
    };
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!isPanning) return;
    const dx = e.clientX - panStartRef.current.x;
    const dy = e.clientY - panStartRef.current.y;
    setPanPosition({
      x: panStartRef.current.initialX + dx,
      y: panStartRef.current.initialY + dy,
    });
  };

  const handleMouseUp = () => {
    setIsPanning(false);
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length !== 1) return;
    const t = e.touches[0];
    setIsPanning(true);
    panStartRef.current = { x: t.clientX, y: t.clientY, initialX: panPosition.x, initialY: panPosition.y };
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (!isPanning || e.touches.length !== 1) return;
    const t = e.touches[0];
    setPanPosition({ x: panStartRef.current.initialX + (t.clientX - panStartRef.current.x), y: panStartRef.current.initialY + (t.clientY - panStartRef.current.y) });
  };

  const mudarPagina = (novaPagina: number, manual = true) => {
    if (manual) usuarioNavegouPaginaRef.current = true;
    setCurrentPage(novaPagina);
    setPanPosition({ x: 0, y: 0 });
  };

  /** Cria o job no FIORIX e aguarda o Connector do cartório concluir. */
  async function executarJob<T>(
    payload: Record<string, unknown>,
    mensagemFalha: string,
    timeoutMs = 60000,
    signal?: AbortSignal,
  ): Promise<T> {
    if (!connectorId) throw new Error('Nenhum Connector do cartório disponível. Verifique se o serviço está em execução.');
    const response = await fetch('/api/gestao-documental', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ connectorId, ...payload }),
      signal,
    });
    const body = await response.json();
    if (!response.ok) throw new Error(body.error || mensagemFalha);
    if (body.status === 'complete' && body.result) return body.result as T;

    const deadline = Date.now() + timeoutMs;
    let tentativa = 0;
    while (Date.now() < deadline) {
      if (signal?.aborted) {
        const abortErr = new Error('Operação cancelada.');
        abortErr.name = 'AbortError';
        throw abortErr;
      }
      await new Promise(r => setTimeout(r, tentativa === 0 ? 180 : 420));
      if (signal?.aborted) {
        const abortErr = new Error('Operação cancelada.');
        abortErr.name = 'AbortError';
        throw abortErr;
      }
      tentativa++;
      const res = await fetch('/api/gestao-documental?id=' + encodeURIComponent(body.id), { cache: 'no-store', signal });
      const state = await res.json();
      if (!res.ok) throw new Error(state.error || mensagemFalha);
      if (state.status === 'complete' && state.result) return state.result as T;
      if (state.status === 'failed') throw new Error(mensagemFalha);
    }
    throw new Error('Tempo limite excedido aguardando o Connector do cartório.');
  }

  // ---------- Explorador de pastas ----------
  async function abrirPasta(rootId: RaizId, relativePath: string, forcar = false) {
    setFiltroPasta('');
    setResultadosBusca(null);
    setErroPasta('');
    setPastaAtual({ rootId, relativePath });
    const chave = `${rootId}:${normalizarCaminho(relativePath)}`;
    const emCache = listagemCacheRef.current.get(chave);
    if (emCache && !forcar) {
      setListagem(emCache);
      return;
    }
    setListagem(null);
    setCarregandoPasta(true);
    const pedido = ++pedidoPastaRef.current;
    try {
      const resultado = await executarJob<DirectoryListing>(
        { type: 'list_directory', rootId, relativePath: relativePath || '.' },
        'Não foi possível abrir esta pasta: ela não está acessível no servidor do Connector.',
        30000,
      );
      listagemCacheRef.current.set(chave, resultado);
      if (pedido === pedidoPastaRef.current) setListagem(resultado);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Falha ao abrir a pasta.';
      if (pedido === pedidoPastaRef.current) setErroPasta(msg);
    } finally {
      if (pedido === pedidoPastaRef.current) setCarregandoPasta(false);
    }
  }

  function irParaAcervo() {
    pedidoPastaRef.current++;
    setPastaAtual(null);
    setListagem(null);
    setCarregandoPasta(false);
    setErroPasta('');
    setFiltroPasta('');
    setResultadosBusca(null);
  }

  function subirPasta() {
    if (!pastaAtual) return;
    const partes = segmentosCaminho(pastaAtual.relativePath);
    if (partes.length === 0) { irParaAcervo(); return; }
    abrirPasta(pastaAtual.rootId, partes.slice(0, -1).join('\\'));
  }

  /** O arquivo está na pasta atual (ou em subpastas dela)? */
  function estaNoEscopo(file: MatchItem): boolean {
    if (!pastaAtual) return true;
    return arquivoPertenceAPasta(file.rootId, file.relativePath, pastaAtual.rootId, pastaAtual.relativePath);
  }

  // Pesquisa no Connector (pasta atual + subpastas; na visão Acervo, em todas as pastas)
  async function executarPesquisa() {
    const termo = filtroPasta.trim();
    if (termo.length < 2) {
      setErroPasta('Digite ao menos 2 caracteres para pesquisar.');
      return;
    }
    setIsSearching(true);
    setErroPasta('');
    setTermoDestaque(termo);
    setDestaqueVisivel(true);
    setIndiceOcorrenciaAtiva(0);
    usuarioNavegouPaginaRef.current = false;
    try {
      // Se houver pasta selecionada, também varre diretamente a pasta atual e suas subpastas imediatas
      const termoNormalizado = normalizarTermoPesquisaDocumental(termo);
      const promessaBuscaGlobal = executarJob<{ files?: MatchItem[]; partial?: boolean; matriculaDetectada?: string; matriculas?: string[] }>(
        { type: 'search', query: termoNormalizado, forceFresh: true },
        'Falha na busca pelo Connector local.',
        130000,
      ).catch(() => ({ files: [] as MatchItem[], partial: false, matriculaDetectada: undefined, matriculas: undefined }));

      const promessaVarreduraPasta = (async (): Promise<MatchItem[]> => {
        if (!pastaAtual) return [];
        const achadosLocais: MatchItem[] = [];
        const filaPastas: string[] = [pastaAtual.relativePath || '.'];
        const visitadas = new Set<string>();
        const MAX_PASTAS_LOCAIS = 15;

        while (filaPastas.length > 0 && visitadas.size < MAX_PASTAS_LOCAIS && achadosLocais.length < 100) {
          const lote = filaPastas.splice(0, 4);
          const listagens = await Promise.all(
            lote.map(async rel => {
              const chave = `${pastaAtual.rootId}:${normalizarCaminho(rel)}`;
              if (visitadas.has(chave)) return null;
              visitadas.add(chave);
              const cacheado = listagemCacheRef.current.get(chave);
              if (cacheado) return cacheado;
              try {
                const res = await executarJob<DirectoryListing>(
                  { type: 'list_directory', rootId: pastaAtual.rootId, relativePath: rel || '.' },
                  'Falha ao listar pasta',
                  15000,
                );
                listagemCacheRef.current.set(chave, res);
                return res;
              } catch {
                return null;
              }
            }),
          );

          for (const dirRes of listagens) {
            if (!dirRes?.entries) continue;
            for (const entry of dirRes.entries) {
              if (entry.type === 'dir') {
                if (visitadas.size + filaPastas.length < MAX_PASTAS_LOCAIS) {
                  filaPastas.push(entry.relativePath);
                }
              } else if (casaTermoPesquisaLocal(termo, `${entry.relativePath} ${entry.name}`)) {
                achadosLocais.push({
                  name: entry.name,
                  relativePath: entry.relativePath,
                  rootId: pastaAtual.rootId,
                  size: entry.size,
                  modifiedAt: entry.modifiedAt,
                });
              }
            }
          }
        }
        return achadosLocais;
      })();

      const [resultado, achadosPasta] = await Promise.all([promessaBuscaGlobal, promessaVarreduraPasta]);
      const brutos = [...achadosPasta, ...(resultado.files || [])];

      // Contingência direta por bloco do Livro 2: garante localização da matrícula exata mesmo se a busca global estiver em atualização
      const alvoLv2 = extrairAlvoDiretoMatriculaLv2(termo);
      const escopoIncluiLv2 =
        !pastaAtual ||
        pastaAtual.rootId === 'livro2' ||
        (pastaAtual.rootId === 'imagens' &&
          (!pastaAtual.relativePath || /^lv2(?:[\\/]|$)/i.test(normalizarCaminho(pastaAtual.relativePath))));
      if (alvoLv2 && escopoIncluiLv2) {
        const jaTemLv2Exata = brutos.some(
          f =>
            f.name.toLowerCase() === alvoLv2.fileName.toLowerCase() &&
            (f.rootId === 'livro2' || /(?:^|[\\/])lv2[\\/]/i.test(f.relativePath)),
        );
        if (!jaTemLv2Exata) {
          try {
            const chaveBloco = `livro2:${normalizarCaminho(alvoLv2.bloco)}`;
            let listagemBloco = listagemCacheRef.current.get(chaveBloco);
            if (!listagemBloco) {
              listagemBloco = await executarJob<DirectoryListing>(
                { type: 'list_directory', rootId: 'livro2', relativePath: alvoLv2.bloco },
                'Falha ao consultar bloco no Livro 2',
                15000,
              );
              listagemCacheRef.current.set(chaveBloco, listagemBloco);
            }
            const entradaExata = listagemBloco?.entries?.find(
              e => e.type === 'file' && e.name.toLowerCase() === alvoLv2.fileName.toLowerCase(),
            );
            if (entradaExata) {
              brutos.push({
                name: entradaExata.name,
                relativePath: entradaExata.relativePath,
                rootId: 'livro2',
                size: entradaExata.size,
                modifiedAt: entradaExata.modifiedAt,
                matricula: `Matrícula nº ${alvoLv2.num}`,
              });
            }
          } catch {}
        }
      }

      // Se encontrou processo de usucapião com matrícula conhecida (nos metadados ou cache de extração),
      // traz também o arquivo da imagem (LV2) de K:\IMAGENS\LV2 no resultado da busca
      const ehNaoMatricula = (v?: string | null) =>
        !v || /transcri[çc][ãa]o|planta\s+fiscal|setor|protocolo|prenota[çc][ãa]o|t[íi]tulo/i.test(v);
      const matCandidatas = new Set<string>();
      if (resultado.matriculaDetectada && !ehNaoMatricula(resultado.matriculaDetectada)) {
        matCandidatas.add(resultado.matriculaDetectada);
      }
      for (const m of resultado.matriculas || []) {
        if (!ehNaoMatricula(m)) matCandidatas.add(m);
      }
      for (const arq of brutos) {
        if (arq.matricula && !ehNaoMatricula(arq.matricula)) {
          matCandidatas.add(arq.matricula);
        }
        try {
          const rawExt = sessionStorage.getItem(`fiorix_ext_v2_${arq.rootId}:${arq.relativePath}`);
          if (rawExt) {
            const parsed = JSON.parse(rawExt);
            if (parsed?.matricula_transcricao && !ehNaoMatricula(parsed.matricula_transcricao)) {
              matCandidatas.add(String(parsed.matricula_transcricao));
            }
          }
        } catch {}
      }
      for (const matTxt of matCandidatas) {
        const num = parseInt(matTxt.replace(/[^\d]/g, ''), 10);
        if (isNaN(num) || num < 10) continue;
        const jaTemKen = brutos.some(
          f => /\.(?:ken|tiff?)$/i.test(f.name) && parseInt(f.name.replace(/[^\d]/g, ''), 10) === num,
        );
        if (!jaTemKen) {
          try {
            const resLv2 = await executarJob<{ files?: MatchItem[] }>(
              { type: 'search', query: `Matrícula ${num}` },
              'Falha ao buscar matrícula no Livro 2',
              25000,
            );
            for (const f of resLv2.files || []) {
              if (/\.(?:ken|tiff?)$/i.test(f.name) && parseInt(f.name.replace(/[^\d]/g, ''), 10) === num) {
                brutos.push(f);
              }
            }
          } catch {}
        }
      }

      const mapaCanon = new Map<string, MatchItem>();
      for (const item of brutos) {
        const canon = resolverCaminhoCanonicoUnidade(item.rootId, item.relativePath);
        const chave = canon
          ? `${canon.unidade}:${canon.caminhoNaUnidade}`
          : `${item.rootId}:${normalizarCaminho(item.relativePath)}`;
        const atual = mapaCanon.get(chave);
        if (
          !atual ||
          item.rootId === 'livro2' ||
          item.rootId === 'titulos_visualiza' ||
          item.rootId === 'titulos_online' ||
          item.rootId === pastaAtual?.rootId
        ) {
          mapaCanon.set(chave, item);
        }
      }
      const todos = Array.from(mapaCanon.values());
      const noEscopo = ordenarResultadosPesquisaVisualizador(termo, todos.filter(estaNoEscopo));
      setResultadosBusca({
        termo,
        files: noEscopo,
        ocultados: Math.max(0, todos.length - noEscopo.length),
        parcial: !!resultado.partial && achadosPasta.length === 0,
      });
    } catch (err: unknown) {
      setErroPasta(err instanceof Error ? err.message : 'Falha ao pesquisar arquivos.');
    } finally {
      setIsSearching(false);
    }
  }

  function cancelarCarregamentoDocumento() {
    pedidoDocRef.current++;
    abortDocRef.current?.abort();
    abortDocRef.current = null;
    setIsLoadingDoc(false);
    setProgressoPdf(null);
    if (!documentoAtivo) {
      setExploradorAberto(true);
    }
  }

  /** Resolve PDF via link rápido local ou transferência HTTPS em blocos paralelos (compatível com Safari, Mac, iPad e qualquer PC). */
  async function baixarPdfDoConnector(
    resultado: DocumentTextResult,
    file: MatchItem,
    signal?: AbortSignal,
  ): Promise<DocumentTextResult> {
    if (
      !resultado.signedUrl &&
      !resultado.localUrl &&
      !resultado.pdfDataUrl?.startsWith('data:application/pdf')
    ) {
      return resultado;
    }
    const tamanhoInicial = resultado.size || file.size || 0;
    if (tamanhoInicial > 0) {
      setProgressoPdf({ recebido: 0, total: tamanhoInicial });
    }
    const resolvido = await resolverPdfParaNavegador(resultado, {
      connectorId,
      rootId: file.rootId,
      relativePath: file.relativePath,
      tamanhoEsperado: tamanhoInicial,
      signal,
      onProgress: (recebido, total) => {
        if (!signal?.aborted) {
          setProgressoPdf({ recebido, total });
        }
      },
    });
    if (!resolvido) return resultado;
    return {
      ...resultado,
      pdfDataUrl: resolvido.url,
      pdfBlob: resolvido.blob,
      localUrl: undefined,
      signedUrl: undefined,
    };
  }

  // Abre e lê o arquivo pelo conector do cartório
  async function abrirDocumento(file: MatchItem, forceFresh = false, paginaInicial?: number) {
    abortDocRef.current?.abort();
    const controller = new AbortController();
    abortDocRef.current = controller;
    const pedido = ++pedidoDocRef.current;
    pedidoOcrRef.current++;
    usuarioNavegouPaginaRef.current = false;
    ocrPorPaginaRef.current = {};
    fichasContainersRef.current = {};
    setOcrPorPagina({});
    setOcrProgresso(null);
    setOcrConcluido(false);
    setIndiceOcorrenciaAtiva(0);
    setExploradorAberto(false);
    setArquivoAtivo(file);
    setIsLoadingDoc(true);
    setProgressoPdf(file.size ? { recebido: 0, total: file.size } : null);
    setErrorMessage('');
    setPanPosition({ x: 0, y: 0 });
    setCurrentPage(1);

    const paginaAlvo = paginaInicial && Number.isFinite(paginaInicial) && paginaInicial > 1
      ? Math.floor(paginaInicial)
      : 1;

    try {
      // 1. Acesso direto ultrarrápido para imagens .KEN / TIFF quando rodando localmente na máquina com K:\IMAGENS
      const isKen = file.name.toLowerCase().endsWith('.ken') || file.name.toLowerCase().endsWith('.tif') || file.name.toLowerCase().endsWith('.tiff');
      const isLocalHost =
        typeof window !== 'undefined' &&
        (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');

      if (isKen && isLocalHost && !forceFresh) {
        try {
          const sessao =
            file.rootId === 'titulos_visualiza'
              ? 'TITULOS-VISUALIZA'
              : file.rootId === 'titulos_online'
              ? 'Titulos_Online'
              : file.rootId === 'imagens'
              ? file.relativePath.split(/[\\/]/)[0] || 'LV2'
              : 'LV2';
          const rel = file.rootId === 'imagens' ? file.relativePath.replace(/^[^\\/]+[\\/]/, '') : file.relativePath;
          const url = `/api/documental/ken?path=${encodeURIComponent(rel)}&sessao=${encodeURIComponent(sessao)}&doc=${encodeURIComponent(file.name)}`;
          const res = await fetch(url, { signal: controller.signal });
          if (res.ok) {
            const data = await res.json();
            if (data.success && data.pages?.length > 0) {
              if (pedido !== pedidoDocRef.current) return;
              setDocumentoAtivo({
                fileName: data.fileName,
                extension: '.KEN',
                html: '',
                text: data.text,
                size: data.size,
                pageCount: data.pages.length,
                pages: data.pages,
              });
              if (paginaAlvo > 1) {
                setCurrentPage(Math.min(data.pages.length, paginaAlvo));
                usuarioNavegouPaginaRef.current = true;
              }
              setErrorMessage('');
              setIsLoadingDoc(false);
              return;
            }
          }
        } catch {
          // Continua para o connector caso a rota direta falhe
        }
      }

      // Para matrículas .KEN / .TIFF, carrega imediatamente as primeiras 4 fichas (ou até a ficha solicitada em deep link)
      // e busca as fichas adicionais em segundo plano sem travar a tela do escrevente.
      const pageEndInicial = paginaAlvo > 4 ? Math.min(24, paginaAlvo) : 4;
      const bruto = await executarJob<DocumentTextResult>(
        {
          type: 'read_document_text',
          rootId: file.rootId,
          relativePath: file.relativePath,
          ...(isKen ? { pageStart: 1, pageEnd: pageEndInicial } : {}),
          ...(forceFresh ? { forceFresh: true } : {}),
        },
        'Falha ao renderizar documento no Connector.',
        60000,
        controller.signal,
      );
      if (pedido !== pedidoDocRef.current || controller.signal.aborted) return;
      const pronto = await baixarPdfDoConnector(bruto, file, controller.signal);
      if (pedido !== pedidoDocRef.current || controller.signal.aborted) return;
      if (pdfBlobUrlRef.current && pdfBlobUrlRef.current !== pronto.pdfDataUrl) {
        URL.revokeObjectURL(pdfBlobUrlRef.current);
        pdfBlobUrlRef.current = null;
      }
      if (pronto.pdfDataUrl?.startsWith('blob:')) pdfBlobUrlRef.current = pronto.pdfDataUrl;
      setDocumentoAtivo(pronto);
      if (paginaAlvo > 1) {
        const carregadasInicial = pronto.pages?.length || 0;
        if (carregadasInicial >= paginaAlvo) {
          setCurrentPage(paginaAlvo);
          usuarioNavegouPaginaRef.current = true;
        }
      }
      setErrorMessage('');
      setIsLoadingDoc(false);
      setProgressoPdf(null);

      // Se a matrícula .KEN tiver mais páginas do que o lote inicial, carrega o restante em segundo plano
      const paginasIniciais = pronto.pages?.length || 0;
      const totalFichas = Math.min(pronto.pageCount || paginasIniciais, 120);
      if (isKen && totalFichas > paginasIniciais) {
        void (async () => {
          const tamanhoLote = 16;
          for (let inicio = paginasIniciais + 1; inicio <= totalFichas; inicio += tamanhoLote) {
            if (pedido !== pedidoDocRef.current || controller.signal.aborted) return;
            const fim = Math.min(totalFichas, inicio + tamanhoLote - 1);
            try {
              const lote = await executarJob<DocumentTextResult>(
                {
                  type: 'read_document_text',
                  rootId: file.rootId,
                  relativePath: file.relativePath,
                  pageStart: inicio,
                  pageEnd: fim,
                },
                'Falha ao carregar fichas complementares.',
                60000,
                controller.signal,
              );
              if (pedido !== pedidoDocRef.current || controller.signal.aborted) return;
              if (lote?.pages?.length) {
                setDocumentoAtivo(prev => {
                  if (!prev || prev.fileName !== pronto.fileName) return prev;
                  return {
                    ...prev,
                    pages: [...(prev.pages || []), ...lote.pages!],
                  };
                });
                if (
                  paginaAlvo > paginasIniciais &&
                  paginaAlvo >= inicio &&
                  paginaAlvo <= fim &&
                  !usuarioNavegouPaginaRef.current
                ) {
                  setCurrentPage(Math.min(totalFichas, paginaAlvo));
                  usuarioNavegouPaginaRef.current = true;
                }
              }
            } catch {
              break;
            }
          }
        })();
      }
    } catch (err: unknown) {
      const isAbort = err instanceof Error && err.name === 'AbortError';
      if (pedido !== pedidoDocRef.current || controller.signal.aborted || isAbort) return;
      // Link do servidor de arquivos expirou: pede um novo ao Connector uma única vez
      if (err instanceof LinkLocalExpiradoError && !forceFresh) {
        await abrirDocumento(file, true, paginaInicial);
        return;
      }
      const msg =
        err instanceof LinkLocalExpiradoError
          ? 'O link do PDF expirou. Tente novamente.'
          : err instanceof Error
            ? err.message
            : 'Erro ao carregar arquivo.';
      setErrorMessage(msg);
    } finally {
      if (pedido === pedidoDocRef.current) {
        setIsLoadingDoc(false);
        setProgressoPdf(null);
      }
    }
  }

  // Abre diretamente uma matrícula do Livro 2 (LV2) ou Transcrição do Livro 3 (LV3)
  async function carregarMatriculaLv2Direto(
    rawMatricula: string,
    opcoes?: { sessao?: string; termoDestaque?: string; paginaInicial?: number },
  ) {
    const digitos = String(rawMatricula || '').replace(/\D+/g, '');
    const num = parseInt(digitos, 10);
    if (!num || num <= 0) return;
    const pad8 = String(num).padStart(8, '0');
    const bloco = String(Math.floor(num / 1000) * 1000).padStart(8, '0');
    const fileName = `${pad8}.KEN`;

    const sessaoUpper = (opcoes?.sessao || 'LV2').trim().toUpperCase();
    const isLv3 = sessaoUpper === 'LV3' || sessaoUpper === 'LIVRO3';
    const raizAlvo: RaizId = isLv3 ? 'imagens' : 'livro2';
    const pastaRelativa = isLv3 ? `LV3\\${bloco}` : bloco;
    const relativePath = isLv3 ? `LV3\\${bloco}\\${fileName}` : `${bloco}\\${fileName}`;
    const alvo: MatchItem = { name: fileName, relativePath, rootId: raizAlvo };

    const termoFinal = opcoes?.termoDestaque?.trim() || String(num);
    const paginaInicial =
      opcoes?.paginaInicial && Number.isFinite(opcoes.paginaInicial) && opcoes.paginaInicial > 1
        ? Math.floor(opcoes.paginaInicial)
        : undefined;

    setPastaAtual({ rootId: raizAlvo, relativePath: pastaRelativa });
    setFiltroPasta(String(num));
    setTermoDestaque(termoFinal);
    setDestaqueVisivel(true);
    setResultadosBusca(null);
    setErroPasta('');
    setExploradorAberto(false);
    setSidebarTab('arquivos');
    setArquivoAtivo(alvo);
    setIsLoadingDoc(true);
    if (typeof document !== 'undefined') {
      document.title = `${fileName} (${isLv3 ? 'Transcrição LV3' : 'Matrícula'} ${num}) — Visualizador ${isLv3 ? 'LV3' : 'LV2'} FIORIX`;
    }

    matriculaPendenteLv2Ref.current = '';
    matriculaPendenteOpcoesRef.current = {};

    // Prioridade máxima: abre a imagem .KEN da matrícula PRIMEIRO (primeiras 4 fichas ou até a página destacada)
    const chaveCache = `${raizAlvo}:${normalizarCaminho(pastaRelativa)}`;
    const cacheBloco = listagemCacheRef.current.get(chaveCache);
    if (cacheBloco) {
      setListagem(cacheBloco);
    }

    await abrirDocumento(alvo, false, paginaInicial);

    // Só lista o diretório do bloco em segundo plano DEPOIS que o documento principal já abriu
    if (!cacheBloco) {
      executarJob<DirectoryListing>(
        { type: 'list_directory', rootId: raizAlvo, relativePath: pastaRelativa },
        `Não foi possível listar o bloco no ${isLv3 ? 'Livro 3' : 'Livro 2'}.`,
        30000,
      )
        .then((resLista) => {
          listagemCacheRef.current.set(chaveCache, resLista);
          setListagem(resLista);
        })
        .catch(() => {});
    }
  }

  // Abre diretamente uma Planta de Setor (K:\IMAGENS\SETORES\00SSS000\00SSSQQQ.KEN) ou a pasta SETORES
  async function carregarPlantaSetorDireto(rawSetorQuadra?: string) {
    const digitos = String(rawSetorQuadra || '').replace(/\D+/g, '');
    if (digitos.length >= 6) {
      const limpo6 = digitos.startsWith('00') && digitos.length >= 8 ? digitos.slice(2, 8) : digitos.slice(0, 6);
      const setor = limpo6.slice(0, 3);
      const quadra = limpo6.slice(3, 6);
      const bloco = `00${setor}000`;
      const fileName = `00${setor}${quadra}.KEN`;
      const relativePath = `SETORES\\${bloco}\\${fileName}`;
      const alvo: MatchItem = { name: fileName, relativePath, rootId: 'imagens' };

      setPastaAtual({ rootId: 'imagens', relativePath: `SETORES\\${bloco}` });
      setFiltroPasta(`00${setor}${quadra}`);
      setResultadosBusca(null);
      setErroPasta('');
      setExploradorAberto(false);
      setSidebarTab('arquivos');
      setArquivoAtivo(alvo);
      setIsLoadingDoc(true);
      if (typeof document !== 'undefined') {
        document.title = `${fileName} (Setor ${setor} • Quadra ${quadra}) — Visualizador SETORES FIORIX`;
      }

      await abrirDocumento(alvo);

      executarJob<DirectoryListing>(
        { type: 'list_directory', rootId: 'imagens', relativePath: `SETORES\\${bloco}` },
        'Não foi possível listar o bloco em K:\\IMAGENS\\SETORES.',
        30000,
      )
        .then((resLista) => {
          listagemCacheRef.current.set(`imagens:${normalizarCaminho(`SETORES\\${bloco}`)}`, resLista);
          setListagem(resLista);
        })
        .catch(() => {});
      return;
    }

    await abrirPasta('imagens', 'SETORES');
  }

  useEffect(() => {
    if (initialSessao && initialSessao.toUpperCase() === 'SETORES') {
      void carregarPlantaSetorDireto(initialMatricula);
      return;
    }
    if (initialMatricula) {
      const opcoes = {
        sessao: initialSessao || undefined,
        termoDestaque: initialTermoDestaque || undefined,
        paginaInicial: initialPagina,
      };
      matriculaPendenteOpcoesRef.current = opcoes;
      void carregarMatriculaLv2Direto(initialMatricula, opcoes);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialMatricula, initialSessao, initialTermoDestaque, initialPagina]);

  useEffect(() => {
    if (connectorId && matriculaPendenteLv2Ref.current) {
      const mat = matriculaPendenteLv2Ref.current;
      const opcoes = matriculaPendenteOpcoesRef.current;
      matriculaPendenteLv2Ref.current = '';
      matriculaPendenteOpcoesRef.current = {};
      void carregarMatriculaLv2Direto(mat, opcoes);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connectorId]);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') return;
    const bc = new BroadcastChannel(CANAL_VISUALIZADOR_LV2);
    bc.onmessage = (ev: MessageEvent<MensagemVisualizadorLv2>) => {
      if (ev.data?.tipo === 'abrir_matricula_lv2' && ev.data.matricula) {
        void carregarMatriculaLv2Direto(ev.data.matricula, {
          sessao: ev.data.sessao,
          termoDestaque: ev.data.termoDestaque,
          paginaInicial: ev.data.pagina,
        });
        try {
          window.focus();
        } catch {
          /* ignora */
        }
      }
    };
    return () => bc.close();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connectorId]);

  useEffect(() => {
    if (typeof window === 'undefined' || (!modoJanelaSeparada && !window.opener)) return;
    const salvarPosicaoJanela = () => {
      if (window.outerWidth >= 500 && window.outerHeight >= 400) {
        memorizarMonitorAtual({
          left: window.screenX,
          top: window.screenY,
          width: window.outerWidth,
          height: window.outerHeight,
        });
      }
    };
    window.addEventListener('resize', salvarPosicaoJanela);
    window.addEventListener('beforeunload', salvarPosicaoJanela);
    return () => {
      window.removeEventListener('resize', salvarPosicaoJanela);
      window.removeEventListener('beforeunload', salvarPosicaoJanela);
    };
  }, [modoJanelaSeparada]);

  useEffect(() => {
    if (!menuAbasAberto && !menuContaAberto) return;
    const aoClicarFora = (e: MouseEvent) => {
      const alvo = e.target as Node;
      if (menuAbasAberto && menuAbasRef.current && !menuAbasRef.current.contains(alvo)) {
        setMenuAbasAberto(false);
      }
      if (menuContaAberto && menuContaRef.current && !menuContaRef.current.contains(alvo)) {
        setMenuContaAberto(false);
      }
    };
    const aoPressionarEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenuAbasAberto(false);
        setMenuContaAberto(false);
      }
    };
    document.addEventListener('mousedown', aoClicarFora);
    document.addEventListener('keydown', aoPressionarEsc);
    return () => {
      document.removeEventListener('mousedown', aoClicarFora);
      document.removeEventListener('keydown', aoPressionarEsc);
    };
  }, [menuAbasAberto, menuContaAberto]);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const aoMudarTelaCheia = () => {
      setIsFullScreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', aoMudarTelaCheia);
    return () => document.removeEventListener('fullscreenchange', aoMudarTelaCheia);
  }, []);

  const alternarTelaCheia = async () => {
    if (typeof document === 'undefined') {
      setIsFullScreen(prev => !prev);
      return;
    }
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
        return;
      }
      if (document.documentElement?.requestFullscreen) {
        await document.documentElement.requestFullscreen();
        return;
      }
    } catch {
      // Fallback CSS quando o navegador bloqueia a Fullscreen API
    }
    setIsFullScreen(prev => !prev);
  };

  // Permite abrir qualquer arquivo local (Upload / PC / Rede)
  function handleAbrirArquivoLocal(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    const ext = '.' + file.name.split('.').pop()?.toLowerCase();
    const fakeMatch: MatchItem = {
      name: file.name,
      relativePath: file.name,
      rootId: 'local',
      size: file.size,
      modifiedAt: new Date(file.lastModified).toISOString(),
    };
    pedidoOcrRef.current++;
    usuarioNavegouPaginaRef.current = false;
    ocrPorPaginaRef.current = {};
    fichasContainersRef.current = {};
    setOcrPorPagina({});
    setOcrProgresso(null);
    setOcrConcluido(false);
    setIndiceOcorrenciaAtiva(0);
    setExploradorAberto(false);
    setArquivoAtivo(fakeMatch);
    setIsLoadingDoc(true);
    setPanPosition({ x: 0, y: 0 });
    setCurrentPage(1);

    if (ext === '.pdf') {
      const url = URL.createObjectURL(file);
      setDocumentoAtivo({
        fileName: file.name,
        extension: ext,
        html: '',
        text: '',
        size: file.size,
        pdfDataUrl: url,
      });
      setIsLoadingDoc(false);
    } else if (['.png', '.jpg', '.jpeg', '.gif', '.webp'].includes(ext)) {
      const reader = new FileReader();
      reader.onload = (ev) => {
        const src = ev.target?.result as string;
        setDocumentoAtivo({
          fileName: file.name,
          extension: ext,
          html: '',
          text: '',
          size: file.size,
          pages: [src],
          pageCount: 1,
        });
        setIsLoadingDoc(false);
      };
      reader.readAsDataURL(file);
    } else {
      const reader = new FileReader();
      reader.onload = (ev) => {
        const txt = ev.target?.result as string;
        setDocumentoAtivo({
          fileName: file.name,
          extension: ext,
          html: `<pre class="p-4 font-mono text-xs whitespace-pre-wrap">${txt}</pre>`,
          text: txt,
          size: file.size,
        });
        setIsLoadingDoc(false);
      };
      reader.readAsText(file);
    }
  }

  const ext = (documentoAtivo?.extension || '').toLowerCase();
  const isKenOrTif = ext === '.ken' || ext === '.tif' || ext === '.tiff' || (!!documentoAtivo?.pages && documentoAtivo.pages.length > 0);
  const isPdf = ext === '.pdf' || !!documentoAtivo?.pdfDataUrl;
  const isDoc = ext === '.docx' || ext === '.doc';

  const pages = documentoAtivo?.pages || [];
  const totalPages = Math.max(pages.length, documentoAtivo?.pageCount || 0, 1);

  const tokensDestaqueAtivos = useMemo(
    () => extrairTokensDestaquePesquisa(termoDestaque),
    [termoDestaque],
  );
  const temTermoDestaqueValido = tokensDestaqueAtivos.join('').length >= 2;

  const resumoDestaque = useMemo(
    () =>
      isKenOrTif
        ? calcularDestaquesOcrDocumento(ocrPorPagina, termoDestaque)
        : { ocorrencias: [], porPagina: {}, paginasComOcorrencia: [], total: 0 },
    [isKenOrTif, ocrPorPagina, termoDestaque],
  );

  const idxOcorrenciaSegura =
    resumoDestaque.total > 0 ? Math.min(indiceOcorrenciaAtiva, resumoDestaque.total - 1) : 0;
  const ocorrenciaAtiva =
    resumoDestaque.total > 0 ? resumoDestaque.ocorrencias[idxOcorrenciaSegura] : null;

  const htmlDocProcessado = useMemo(() => {
    if (!isDoc || !documentoAtivo) return { html: '', total: 0 };
    const sanitizado = sanitizeDocumentHtml(documentoAtivo.html, documentoAtivo.text);
    if (!destaqueVisivel || !temTermoDestaqueValido) {
      return { html: sanitizado, total: 0 };
    }
    return destacarTermoEmHtmlSanitizado(sanitizado, termoDestaque);
  }, [isDoc, documentoAtivo, destaqueVisivel, temTermoDestaqueValido, termoDestaque]);

  const irParaOcorrencia = (novoIdx: number, manual = true) => {
    if (resumoDestaque.total === 0) return;
    const clamped = ((novoIdx % resumoDestaque.total) + resumoDestaque.total) % resumoDestaque.total;
    const alvo = resumoDestaque.ocorrencias[clamped];
    if (!alvo) return;
    setIndiceOcorrenciaAtiva(clamped);
    mudarPagina(alvo.page, manual);
    if (modoVisualizacao === 'todas') {
      const container = fichasContainersRef.current[alvo.page];
      container?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };

  const irParaPaginaComOcorrencia = (pageNum: number) => {
    const idx = resumoDestaque.ocorrencias.findIndex((o) => o.page === pageNum);
    if (idx >= 0) {
      irParaOcorrencia(idx, true);
    } else {
      mudarPagina(pageNum, true);
    }
  };

  // Dispara OCR progressivo em segundo plano por lotes de 12 páginas sem atrasar a abertura da imagem
  useEffect(() => {
    if (
      !documentoAtivo ||
      !isKenOrTif ||
      isLoadingDoc ||
      !arquivoAtivo ||
      arquivoAtivo.rootId === 'local' ||
      !temTermoDestaqueValido ||
      ocrConcluido
    ) {
      setOcrProgresso(null);
      return;
    }

    const pedidoAtual = pedidoOcrRef.current;
    let cancelado = false;
    const total = totalPages;

    void (async () => {
      const ehLv2Ken =
        arquivoAtivo.rootId === 'livro2' || /(?:^|[\\/])lv2[\\/]/i.test(arquivoAtivo.relativePath);
      const BATCH_SIZE = ehLv2Ken ? 60 : 12;
      let inicio = 1;
      while (inicio <= total) {
        if (cancelado || pedidoAtual !== pedidoOcrRef.current) return;
        const fim = Math.min(total, inicio + BATCH_SIZE - 1);
        let faltandoNoLote = false;
        for (let p = inicio; p <= fim; p++) {
          if (!ocrPorPaginaRef.current[p]) {
            faltandoNoLote = true;
            break;
          }
        }
        if (!faltandoNoLote) {
          inicio = fim + 1;
          continue;
        }

        setOcrProgresso({ lidas: Math.max(0, inicio - 1), total });
        try {
          const ocrRes = await executarJob<{
            pageCount?: number;
            loadedPageEnd?: number;
            pages?: Array<{ page: number; words: OcrWordTuple[] }>;
          }>(
            {
              type: 'ocr_document_pages',
              rootId: arquivoAtivo.rootId,
              relativePath: arquivoAtivo.relativePath,
              pageStart: inicio,
              pageEnd: fim,
            },
            'Falha ao ler texto da imagem.',
            60000,
          );
          if (cancelado || pedidoAtual !== pedidoOcrRef.current) return;
          const recebidas = ocrRes?.pages || [];
          if (recebidas.length === 0) break;
          setOcrPorPagina(prev => {
            const next = { ...prev };
            for (const pg of recebidas) {
              next[pg.page] = pg.words || [];
            }
            ocrPorPaginaRef.current = next;
            return next;
          });
          const ultimaPagina = ocrRes?.loadedPageEnd || recebidas[recebidas.length - 1]?.page || fim;
          setOcrProgresso({ lidas: ultimaPagina, total: Math.max(total, ocrRes?.pageCount || total) });
          inicio = Math.max(inicio + 1, ultimaPagina + 1);
        } catch {
          break;
        }
      }
      if (!cancelado && pedidoAtual === pedidoOcrRef.current) {
        setOcrConcluido(true);
        setOcrProgresso(null);
      }
    })();

    return () => {
      cancelado = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    documentoAtivo?.fileName,
    isKenOrTif,
    isLoadingDoc,
    arquivoAtivo?.rootId,
    arquivoAtivo?.relativePath,
    temTermoDestaqueValido,
    ocrConcluido,
    connectorId,
    totalPages,
  ]);

  // Pula automaticamente para a primeira página com ocorrência quando o usuário ainda não folheou manualmente
  useEffect(() => {
    if (!isKenOrTif || !destaqueVisivel || resumoDestaque.total === 0) return;
    if (usuarioNavegouPaginaRef.current) return;
    const paginasAtuaisTemMatch = Boolean(resumoDestaque.porPagina[currentPage]?.length);
    if (!paginasAtuaisTemMatch) {
      const primeira = resumoDestaque.ocorrencias[0];
      if (primeira) {
        setIndiceOcorrenciaAtiva(0);
        mudarPagina(primeira.page, false);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isKenOrTif, destaqueVisivel, resumoDestaque.total, termoDestaque]);
  const sessaoRotulo = obterRotuloSessaoAcervo(arquivoAtivo?.rootId, arquivoAtivo?.relativePath);
  const caminhoCanonicoExibicao = arquivoAtivo
    ? arquivoAtivo.rootId === 'local'
      ? arquivoAtivo.name
      : formatarCaminhoPasta(arquivoAtivo.rootId as RaizId, arquivoAtivo.relativePath)
    : '';
  const bytesAtivo = documentoAtivo?.size || arquivoAtivo?.size || 0;
  const tamanhoFormatado = bytesAtivo > 0 ? formatarTamanho(bytesAtivo) : '';
  const tituloDocumentoTooltip = documentoAtivo
    ? [
        documentoAtivo.fileName,
        caminhoCanonicoExibicao,
        `Sessão: ${sessaoRotulo}`,
        tamanhoFormatado ? `Tamanho: ${tamanhoFormatado}` : '',
        isKenOrTif && pages.length > 0 ? `${pages.length} ficha(s) • ${TAMANHO_PADRAO_KEN_DESCRICAO}` : '',
      ]
        .filter(Boolean)
        .join(' • ')
    : 'Selecione uma pasta ou pesquise uma matrícula / processo';

  // Impressão Oficial Siplan
  const handlePrint = (forcarTodas?: boolean) => {
    if (!documentoAtivo) return;
    if (isKenOrTif && pages.length > 0) {
      const printWindow = window.open('', '_blank');
      if (!printWindow) return;
      const todas = forcarTodas ?? (modoVisualizacao === 'todas' || imprimirTodas);
      const imagesToPrint = todas ? pages : [pages[currentPage - 1]];

      printWindow.document.write(`
        <!DOCTYPE html>
        <html>
          <head>
            <title>${documentoAtivo.fileName}</title>
            <style>
              body { margin: 0; padding: 20px; font-family: sans-serif; background: #fff; }
              .header { text-align: center; border-bottom: 2px solid #333; margin-bottom: 20px; padding-bottom: 10px; }
              .header h2 { margin: 0; font-size: 14pt; }
              .header p { margin: 4px 0 0 0; font-size: 10pt; color: #555; }
              .page-container { text-align: center; margin-bottom: 30px; page-break-after: always; }
              .page-container:last-child { page-break-after: auto; }
              img { max-width: 100%; height: auto; }
              @media print {
                body { padding: 0; }
                .page-container { page-break-after: always; }
              }
            </style>
          </head>
          <body>
            <div class="header">
              <h2>7º OFICIAL DE REGISTRO DE IMÓVEIS DE SÃO PAULO</h2>
              <p>Livro 2 – Registro Geral • Acervo Digital (${documentoAtivo.fileName})</p>
            </div>
            ${imagesToPrint.map((src, i) => {
              const rot = getFichaRotulo(todas ? i : currentPage - 1);
              return `
                <div class="page-container">
                  <p style="font-size: 11px; color: #666; margin-bottom: 6px;">${rot.descricao} [${rot.codigo}]</p>
                  <img src="${src}" alt="${rot.descricao}" />
                </div>
              `;
            }).join('')}
          </body>
        </html>
      `);
      printWindow.document.close();
      imprimirJanelaQuandoImagensCarregarem(printWindow, 180);
      return;
    }

    if (isPdf && documentoAtivo.pdfDataUrl) {
      window.open(documentoAtivo.pdfDataUrl, '_blank')?.focus();
      return;
    }

    const printWindow = window.open('', '_blank');
    if (!printWindow) return;
    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
        <head>
          <title>${documentoAtivo.fileName}</title>
          <style>
            body { font-family: serif; font-size: 13pt; line-height: 1.6; padding: 40px; color: #111; }
            .header { text-align: center; border-bottom: 2px solid #333; margin-bottom: 25px; padding-bottom: 10px; }
          </style>
        </head>
        <body>
          <div class="header">
            <h2>7º OFICIAL DE REGISTRO DE IMÓVEIS DE SÃO PAULO</h2>
            <p>Visualizador de Documentos • ${documentoAtivo.fileName}</p>
          </div>
          ${documentoAtivo.html || `<p>${documentoAtivo.text.replace(/\n/g, '<br/>')}</p>`}
        </body>
      </html>
    `);
    printWindow.document.close();
    printWindow.focus();
    setTimeout(() => printWindow.print(), 300);
  };

  const [baixandoOriginal, setBaixandoOriginal] = useState(false);

  const handleDownload = () => {
    if (!documentoAtivo) return;
    if (isKenOrTif && pages[currentPage - 1]) {
      const a = document.createElement('a');
      a.href = pages[currentPage - 1];
      a.download = `${documentoAtivo.fileName}_ficha_${currentPage}.png`;
      a.click();
    } else if (isPdf && documentoAtivo.pdfDataUrl) {
      const a = document.createElement('a');
      a.href = documentoAtivo.pdfDataUrl;
      a.download = documentoAtivo.fileName;
      a.click();
    } else if (arquivoAtivo && !baixandoOriginal) {
      setBaixandoOriginal(true);
      setErrorMessage('');
      void baixarArquivoOriginalViaHttps({
        connectorId,
        rootId: arquivoAtivo.rootId,
        relativePath: arquivoAtivo.relativePath,
        fileName: documentoAtivo.fileName,
        tamanhoEsperado: documentoAtivo.size || arquivoAtivo.size,
      })
        .catch((err: unknown) => {
          setErrorMessage(err instanceof Error ? err.message : 'Não foi possível baixar o arquivo original.');
        })
        .finally(() => {
          setBaixandoOriginal(false);
        });
    }
  };

  /** Explorador de pastas em tela grande (área central), sincronizado com o painel lateral. */
  const renderExploradorPrincipal = () => {
    const raizAtual = pastaAtual ? getRaiz(pastaAtual.rootId) : undefined;
    const segmentos = pastaAtual ? segmentosCaminho(pastaAtual.relativePath) : [];
    const filtro = normalizarTexto(filtroPasta.trim());
    const filtroLimpo = filtro.replace(/[.\-_/\s]/g, '');
    const entradas = (listagem?.entries || []).filter(e => {
      if (!filtro) return true;
      const nomeNorm = normalizarTexto(e.name);
      if (nomeNorm.includes(filtro)) return true;
      return filtroLimpo.length >= 2 && nomeNorm.replace(/[.\-_/\s]/g, '').includes(filtroLimpo);
    });
    const qtdPastas = (listagem?.entries || []).filter(e => e.type === 'dir').length;
    const qtdArquivos = (listagem?.entries.length || 0) - qtdPastas;

    const corExtensao = (nome: string) => {
      const n = nome.toLowerCase();
      if (n.endsWith('.ken') || n.endsWith('.tif') || n.endsWith('.tiff')) return 'bg-amber-50 text-amber-800 border-amber-300 dark:bg-amber-900/80 dark:text-amber-300 dark:border-amber-600/50';
      if (n.endsWith('.pdf')) return 'bg-rose-50 text-rose-800 border-rose-300 dark:bg-rose-900/80 dark:text-rose-300 dark:border-rose-600/50';
      return 'bg-sky-50 text-sky-800 border-sky-300 dark:bg-sky-900/80 dark:text-sky-300 dark:border-sky-600/50';
    };

    const tileArquivo = (file: MatchItem, mostrarCaminho: boolean) => {
      const raizArquivo = getRaiz(file.rootId);
      return (
        <button
          key={`f:${file.rootId}:${file.relativePath}`}
          type="button"
          onClick={() => abrirDocumento(file)}
          title={`${raizArquivo ? raizArquivo.caminho + '\\' : ''}${file.relativePath}`}
          className="group flex flex-col items-center gap-1.5 rounded-xl border border-transparent p-2.5 text-center transition hover:border-cyan-400 hover:bg-white hover:shadow-xs dark:hover:border-cyan-500/40 dark:hover:bg-slate-900/80"
        >
          <div className="relative">
            <FileText className="h-10 w-10 text-slate-400 group-hover:text-slate-700 dark:group-hover:text-slate-200 transition" strokeWidth={1.25} />
            <span className={`absolute -bottom-1 -right-2 rounded border px-1 font-mono text-[8px] font-black uppercase ${corExtensao(file.name)}`}>
              {file.name.split('.').pop()}
            </span>
          </div>
          <span className="w-full break-all text-[11px] leading-tight text-slate-800 dark:text-slate-200 line-clamp-2">{file.name}</span>
          {mostrarCaminho ? (
            <span className="w-full truncate font-mono text-[9px] text-slate-500">{segmentosCaminho(file.relativePath).slice(0, -1).join('\\') || raizArquivo?.caminho}</span>
          ) : file.size !== undefined ? (
            <span className="font-mono text-[9px] text-slate-500">{formatarTamanho(file.size)}</span>
          ) : null}
        </button>
      );
    };

    const pastaAtualFavorita = pastaAtual
      ? verificarPastaFavorita(pastasFavoritas, pastaAtual.rootId, pastaAtual.relativePath)
      : false;

    return (
      <div className="flex-1 min-h-0 flex flex-col bg-slate-50 dark:bg-slate-950">
        {/* Barra de Pesquisa em Destaque + Seletor de Pasta (VOL1, IMAGENS ou DEP) */}
        <div className="border-b border-slate-200 bg-white dark:border-white/10 dark:bg-[#0B1020] px-3 py-2 space-y-2">
          {/* Linha 1 (DESTAQUE PRINCIPAL): Campo de Pesquisa amplo e visível + Endereço compacto */}
          <div className="flex flex-wrap items-center gap-2">
            {/* Bloco de Pesquisa em Alto Destaque */}
            <div className="flex items-center gap-2 flex-1 min-w-[260px]">
              <div className="relative flex-1 flex items-center h-10 rounded-xl border-2 border-cyan-500/80 bg-white shadow-sm shadow-cyan-500/10 focus-within:border-cyan-600 focus-within:ring-2 focus-within:ring-cyan-500/25 dark:border-cyan-400/75 dark:bg-[#060C1C] dark:shadow-md dark:shadow-cyan-950/50 dark:focus-within:border-cyan-300 dark:focus-within:ring-cyan-400/30 transition">
                <div className="flex items-center gap-1.5 pl-3 pr-2 text-cyan-700 select-none pointer-events-none border-r border-cyan-200 dark:text-cyan-300 dark:border-cyan-500/25">
                  <Search className="h-4 w-4 text-cyan-600 dark:text-cyan-400 shrink-0" />
                  <span className="hidden md:inline text-[10px] font-extrabold uppercase tracking-wider text-cyan-700 dark:text-cyan-300">
                    Pesquisar
                  </span>
                </div>
                <input
                  id="explorador-principal-busca"
                  type="text"
                  value={filtroPasta}
                  onChange={e => setFiltroPasta(e.target.value)}
                  onKeyDown={e => e.key === 'Enter' && executarPesquisa()}
                  placeholder={
                    raizAtual
                      ? `Digite matrícula, processo ou arquivo em ${segmentos[segmentos.length - 1] || raizAtual.sigla}…`
                      : 'Digite nº da matrícula, protocolo, processo ou nome do arquivo…'
                  }
                  aria-label="Filtrar ou pesquisar arquivos"
                  className="w-full h-full bg-transparent pl-2.5 pr-8 text-xs sm:text-sm font-medium text-slate-900 placeholder:text-slate-500 focus:outline-none dark:text-white dark:placeholder:text-slate-300/75"
                />
                {isSearching ? (
                  <RefreshCw className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 animate-spin text-amber-500 dark:text-amber-400" />
                ) : filtroPasta ? (
                  <button
                    type="button"
                    onClick={() => {
                      setFiltroPasta('');
                      setResultadosBusca(null);
                    }}
                    aria-label="Limpar filtro"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                  >
                    <X className="h-4 w-4" />
                  </button>
                ) : null}
              </div>
              <button
                type="button"
                onClick={executarPesquisa}
                disabled={isSearching || filtroPasta.trim().length < 2}
                className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl border border-blue-600/20 bg-blue-600 hover:bg-blue-700 px-4 sm:px-5 text-xs sm:text-sm font-bold text-white shadow-sm dark:border-blue-400/50 dark:hover:bg-blue-500 dark:shadow-md dark:shadow-blue-950/60 transition disabled:opacity-50 cursor-pointer"
              >
                <Search className="h-4 w-4" />
                <span>{isSearching ? 'Buscando…' : 'Pesquisar'}</span>
              </button>
            </div>

            {/* Navegação de endereço compacta à direita */}
            <div className="flex items-center gap-1.5 w-full lg:w-auto">
              <button
                type="button"
                onClick={subirPasta}
                disabled={!pastaAtual}
                title="Subir um nível"
                aria-label="Subir um nível"
                className="h-8 w-8 shrink-0 inline-flex items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 hover:text-slate-900 dark:border-white/10 dark:bg-slate-900 dark:text-slate-300 dark:hover:text-white dark:hover:border-slate-600 transition disabled:opacity-40"
              >
                <ArrowUp className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => pastaAtual && abrirPasta(pastaAtual.rootId, pastaAtual.relativePath, true)}
                disabled={!pastaAtual || carregandoPasta}
                title="Atualizar pasta"
                aria-label="Atualizar pasta"
                className="h-8 w-8 shrink-0 inline-flex items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 hover:text-slate-900 dark:border-white/10 dark:bg-slate-900 dark:text-slate-300 dark:hover:text-white dark:hover:border-slate-600 transition disabled:opacity-40"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${carregandoPasta ? 'animate-spin' : ''}`} />
              </button>
              <nav
                aria-label="Endereço da pasta"
                className="flex-1 lg:flex-initial lg:max-w-[300px] h-8 flex items-center gap-0.5 overflow-x-auto rounded-lg border border-slate-200 bg-slate-50 px-2 font-mono text-[11px] whitespace-nowrap dark:border-white/10 dark:bg-slate-950"
              >
                <button type="button" onClick={irParaAcervo} className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-slate-700 hover:bg-slate-200/70 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white transition">
                  <HardDrive className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
                  Acervo
                </button>
                {raizAtual && pastaAtual && (
                  <>
                    <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-400 dark:text-slate-600" />
                    <button type="button" onClick={() => abrirPasta(pastaAtual.rootId, '')} className="rounded px-1.5 py-0.5 text-slate-700 hover:bg-slate-200/70 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white transition">
                      {raizAtual.caminho}
                    </button>
                  </>
                )}
                {pastaAtual && segmentos.map((seg, i) => (
                  <React.Fragment key={`m-${i}-${seg}`}>
                    <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-400 dark:text-slate-600" />
                    <button
                      type="button"
                      onClick={() => abrirPasta(pastaAtual.rootId, segmentos.slice(0, i + 1).join('\\'))}
                      className={`rounded px-1.5 py-0.5 transition hover:bg-slate-200/70 hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-white ${i === segmentos.length - 1 ? 'text-amber-700 dark:text-amber-300 font-semibold' : 'text-slate-700 dark:text-slate-300'}`}
                    >
                      {seg}
                    </button>
                  </React.Fragment>
                ))}
              </nav>

              {pastaAtual && (
                <button
                  type="button"
                  onClick={e => toggleFavorito(pastaAtual.rootId, pastaAtual.relativePath, undefined, e)}
                  title={
                    pastaAtualFavorita
                      ? 'Retirar esta pasta dos Favoritos'
                      : 'Colocar esta pasta nos Favoritos (acesso rápido)'
                  }
                  className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border px-2 text-xs font-semibold transition ${
                    pastaAtualFavorita
                      ? 'border-amber-400 bg-amber-50 text-amber-800 hover:bg-amber-100 dark:border-amber-500/60 dark:bg-amber-950/70 dark:text-amber-200 dark:hover:bg-amber-900/70'
                      : 'border-slate-300 bg-white text-slate-700 hover:border-amber-400 hover:text-amber-800 dark:border-white/15 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-amber-500/40 dark:hover:text-amber-200'
                  }`}
                >
                  <Star className={`h-3.5 w-3.5 ${pastaAtualFavorita ? 'fill-amber-400 text-amber-500 dark:text-amber-400' : 'text-slate-400'}`} />
                  <span className="hidden xl:inline">{pastaAtualFavorita ? 'Favorita' : 'Favoritar'}</span>
                </button>
              )}

              {documentoAtivo && (
                <button
                  type="button"
                  onClick={() => setExploradorAberto(false)}
                  className="inline-flex items-center gap-1.5 h-8 rounded-lg border border-cyan-300 bg-cyan-50 px-2.5 text-xs font-semibold text-cyan-800 hover:bg-cyan-100 dark:border-cyan-500/40 dark:bg-cyan-950/60 dark:text-cyan-300 dark:hover:bg-cyan-900/60 transition"
                  title="Voltar ao documento aberto"
                >
                  <FileText className="h-3.5 w-3.5" />
                  Voltar ao documento
                </button>
              )}
            </div>
          </div>

          {/* Linha 2: Barra de controle para Ocultar / Desocultar Pastas do Servidor e Favoritos (Ocultos por padrão) */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
            <button
              type="button"
              onClick={() => setMostrarCardsPastasServidor(v => !v)}
              aria-expanded={mostrarCardsPastasServidor}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-800 hover:text-cyan-700 dark:text-slate-200 dark:hover:text-cyan-300 transition cursor-pointer"
            >
              <ChevronDown
                className={`h-3.5 w-3.5 text-cyan-600 dark:text-cyan-400 transition-transform ${
                  mostrarCardsPastasServidor ? '' : '-rotate-90'
                }`}
              />
              <span>Pastas do Servidor e Favoritos (VOL1, IMAGENS ou DEP)</span>
              {pastaAtual && raizAtual && (
                <span className="rounded-md border border-cyan-300 bg-cyan-50 px-1.5 py-0.5 text-[10px] font-semibold text-cyan-800 dark:border-cyan-500/40 dark:bg-cyan-950/60 dark:text-cyan-300">
                  Pasta ativa: {[raizAtual.caminho, ...segmentos].join('\\')}
                </span>
              )}
            </button>

            <div className="flex items-center gap-2">
              {mostrarCardsPastasServidor && (
                <span className="text-[10px] text-slate-500 hidden sm:inline">
                  Clique em uma pasta para navegar ou pesquise diretamente no campo acima
                </span>
              )}
              <button
                type="button"
                onClick={() => setMostrarCardsPastasServidor(v => !v)}
                aria-expanded={mostrarCardsPastasServidor}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:border-cyan-500 hover:text-cyan-800 dark:border-white/15 dark:bg-slate-900/90 dark:text-slate-200 dark:hover:border-cyan-400/50 dark:hover:text-cyan-200 transition cursor-pointer"
              >
                {mostrarCardsPastasServidor ? (
                  <EyeOff className="h-3 w-3 text-cyan-600 dark:text-cyan-400" />
                ) : (
                  <Eye className="h-3 w-3 text-cyan-600 dark:text-cyan-400" />
                )}
                <span>{mostrarCardsPastasServidor ? 'Ocultar' : 'Desocultar'}</span>
              </button>
            </div>
          </div>

          {mostrarCardsPastasServidor && (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-400 mr-1">Pasta da pesquisa:</span>
                <button
                  type="button"
                  onClick={irParaAcervo}
                  className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[11px] font-semibold transition ${
                    !pastaAtual
                      ? 'border-cyan-400 bg-cyan-50 text-cyan-800 shadow-xs dark:border-cyan-500/60 dark:bg-cyan-950/70 dark:text-cyan-200 dark:shadow-sm'
                      : 'border-slate-200 bg-white text-slate-700 hover:border-slate-400 hover:text-slate-900 dark:border-white/10 dark:bg-slate-900/80 dark:text-slate-300 dark:hover:border-slate-600 dark:hover:text-white'
                  }`}
                  title="Pesquisar em todas as pastas do acervo (VOL1, IMAGENS e DEP)"
                >
                  <HardDrive className="h-3 w-3 text-cyan-600 dark:text-cyan-400" />
                  <span>Todas</span>
                </button>
                {UNIDADES_PRINCIPAIS.map(u => {
                  const selecionada = raizAtual?.unidade === u.unidade && pastaAtual?.rootId === u.id && !pastaAtual?.relativePath;
                  const dentroDaUnidade = raizAtual?.unidade === u.unidade;
                  return (
                    <button
                      key={`sel-${u.id}`}
                      type="button"
                      onClick={() => abrirPasta(u.id, '')}
                      className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[11px] font-bold transition ${
                        selecionada
                          ? 'border-amber-400 bg-amber-50 text-amber-800 shadow-xs dark:border-amber-500/70 dark:bg-amber-950/70 dark:text-amber-200 dark:shadow-sm'
                          : dentroDaUnidade
                          ? 'border-amber-300 bg-amber-50/70 text-amber-700 hover:bg-amber-100 dark:border-amber-500/40 dark:bg-amber-950/30 dark:text-amber-300 dark:hover:bg-amber-950/50'
                          : 'border-slate-200 bg-white text-slate-700 hover:border-amber-400 hover:text-slate-900 dark:border-white/10 dark:bg-slate-900/80 dark:text-slate-300 dark:hover:border-amber-500/40 dark:hover:text-white'
                      }`}
                      title={`Selecionar e pesquisar na pasta ${u.rotulo} — ${u.descricao}`}
                    >
                      <Folder className="h-3 w-3 text-amber-500 fill-amber-400/25 dark:text-amber-400 dark:fill-amber-400/20" />
                      <span>{u.sigla}</span>
                      <span className="font-mono text-[9px] opacity-75">({u.caminho.replace('\\', '')})</span>
                    </button>
                  );
                })}
              </div>

              {/* Chips rápidos de Pastas Favoritas na barra superior */}
              {pastasFavoritas.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700 dark:text-amber-300/90">
                    <Star className="h-3 w-3 fill-amber-400 text-amber-500 dark:text-amber-400" />
                    Favoritos:
                  </span>
                  {pastasFavoritas.map(fav => {
                    const ativo =
                      pastaAtual &&
                      verificarPastaFavorita([fav], pastaAtual.rootId, pastaAtual.relativePath);
                    return (
                      <div
                        key={`top-fav-${fav.id}`}
                        className={`inline-flex items-center rounded-lg border text-[11px] transition ${
                          ativo
                            ? 'border-amber-400 bg-amber-50 text-amber-900 shadow-xs dark:border-amber-400/70 dark:bg-amber-950/80 dark:text-amber-100 dark:shadow-sm'
                            : 'border-amber-200 bg-white text-slate-700 hover:border-amber-400 dark:border-amber-500/25 dark:bg-slate-900/90 dark:text-slate-200 dark:hover:border-amber-500/50'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => abrirPasta(fav.rootId, fav.relativePath)}
                          title={`Abrir e pesquisar em ${fav.caminhoExibicao}`}
                          className="inline-flex items-center gap-1 px-2 py-0.5 font-medium hover:text-slate-900 dark:hover:text-white"
                        >
                          <span className="rounded bg-amber-100 px-1 font-mono text-[9px] font-bold text-amber-800 dark:bg-amber-500/20 dark:text-amber-300">
                            {fav.unidade}
                          </span>
                          <span className="max-w-[150px] truncate">{fav.rotulo}</span>
                        </button>
                        <button
                          type="button"
                          onClick={e => toggleFavorito(fav.rootId, fav.relativePath, fav.rotulo, e)}
                          title={`Retirar "${fav.rotulo}" dos favoritos`}
                          aria-label={`Retirar ${fav.rotulo} dos favoritos`}
                          className="px-1.5 py-0.5 text-amber-500 hover:text-rose-600 dark:text-amber-400 dark:hover:text-rose-300 transition border-l border-slate-200 dark:border-white/10"
                        >
                          <Star className="h-3 w-3 fill-amber-400" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Conteúdo */}
        <div className="flex-1 overflow-y-auto p-4">
          {erroPasta && (
            <div className="mb-3 flex items-start gap-2 rounded-lg border border-rose-300 bg-rose-50 p-3 text-xs text-rose-800 dark:border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-200">
              <span className="flex-1">{erroPasta}</span>
              {pastaAtual && !resultadosBusca && !listagem && (
                <button type="button" onClick={() => abrirPasta(pastaAtual.rootId, pastaAtual.relativePath, true)} className="shrink-0 font-semibold text-rose-900 underline hover:text-rose-700 dark:text-rose-100 dark:hover:text-white">
                  Tentar novamente
                </button>
              )}
            </div>
          )}

          {resultadosBusca ? (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-3">
                <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  {resultadosBusca.files.length} resultado(s) para “{resultadosBusca.termo}”
                  {pastaAtual && raizAtual ? ` em ${formatarCaminhoPasta(pastaAtual.rootId, pastaAtual.relativePath)}` : ''}
                </span>
                {resultadosBusca.ocultados > 0 && <span className="text-[11px] text-slate-500">{resultadosBusca.ocultados} em outras pastas ocultado(s)</span>}
                {resultadosBusca.parcial && <span className="text-[11px] text-amber-700 dark:text-amber-300/80">Pesquisa parcial — refine o termo</span>}
                <button type="button" onClick={() => setResultadosBusca(null)} className="text-[11px] font-semibold text-amber-700 dark:text-amber-400 hover:underline">
                  {pastaAtual ? 'Voltar à pasta' : 'Fechar resultados'}
                </button>
              </div>
              {resultadosBusca.files.length === 0 ? (
                <p className="py-16 text-center text-xs text-slate-500">Nenhum arquivo encontrado nesta pasta.</p>
              ) : (
                <div className="grid grid-cols-[repeat(auto-fill,minmax(120px,1fr))] gap-2">
                  {resultadosBusca.files.map(f => tileArquivo(f, true))}
                </div>
              )}
            </div>
          ) : !pastaAtual ? (
            mostrarCardsPastasServidor ? (
              <div className="space-y-3">
                {/* Seção 1: Pastas Favoritas compactas (pesquisadas frequentemente) */}
                {pastasFavoritas.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1.5">
                        <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-500 dark:text-amber-400" />
                        <h3 className="text-xs font-bold text-slate-800 dark:text-slate-200">Pastas Favoritas</h3>
                      </div>
                      <span className="text-[10px] text-slate-500">Clique na estrela ★ para retirar ou adicionar pastas</span>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-2">
                      {pastasFavoritas.map(fav => (
                        <div
                          key={`fav-card-${fav.id}`}
                          onClick={() => abrirPasta(fav.rootId, fav.relativePath)}
                          role="button"
                          tabIndex={0}
                          onKeyDown={e => e.key === 'Enter' && abrirPasta(fav.rootId, fav.relativePath)}
                          className="group flex items-center gap-2 rounded-xl border border-amber-200 bg-gradient-to-br from-amber-50/70 via-white to-slate-50 px-2.5 py-2 text-left shadow-2xs transition hover:border-amber-400 hover:bg-amber-50/60 dark:border-amber-500/30 dark:from-amber-950/25 dark:via-slate-900 dark:to-slate-950 dark:hover:border-amber-400/60 dark:hover:bg-slate-900/90 cursor-pointer"
                        >
                          <div className="h-8 w-8 shrink-0 rounded-lg bg-amber-100 text-amber-700 flex flex-col items-center justify-center border border-amber-300 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30">
                            <Folder className="h-3.5 w-3.5 fill-amber-400/30" />
                            <span className="font-mono text-[7px] font-black leading-none">{fav.unidade}</span>
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-[11px] font-bold text-slate-900 truncate group-hover:text-amber-800 dark:text-slate-100 dark:group-hover:text-amber-200">{fav.rotulo}</p>
                            <p className="font-mono text-[9px] text-slate-500 dark:text-slate-400 truncate">{fav.caminhoExibicao}</p>
                          </div>
                          <button
                            type="button"
                            onClick={e => toggleFavorito(fav.rootId, fav.relativePath, fav.rotulo, e)}
                            title="Retirar pasta dos favoritos"
                            aria-label={`Retirar ${fav.rotulo} dos favoritos`}
                            className="h-6 w-6 shrink-0 inline-flex items-center justify-center rounded-md border border-amber-300 bg-amber-50 text-amber-500 hover:bg-rose-50 hover:border-rose-300 hover:text-rose-600 dark:border-amber-500/30 dark:bg-amber-950/50 dark:text-amber-400 dark:hover:bg-rose-950/70 dark:hover:border-rose-500/40 dark:hover:text-rose-300 transition"
                          >
                            <Star className="h-3 w-3 fill-amber-400" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Seção 2: Unidades e Pastas do Servidor em cards compactos */}
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h3 className="text-xs font-bold text-slate-800 dark:text-slate-200">
                      Pastas do Servidor (VOL1, IMAGENS ou DEP)
                    </h3>
                    <span className="text-[10px] text-slate-500">
                      Clique em uma pasta para navegar ou pesquise diretamente no campo acima
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-2">
                    {RAIZES.map(r => {
                      const isFav = verificarPastaFavorita(pastasFavoritas, r.id, '');
                      return (
                        <div
                          key={`m-${r.id}`}
                          onClick={() => abrirPasta(r.id, '')}
                          role="button"
                          tabIndex={0}
                          onKeyDown={e => e.key === 'Enter' && abrirPasta(r.id, '')}
                          title={`${r.rotulo} (${r.caminho}) — ${r.descricao}`}
                          className={`group flex items-center gap-2 rounded-xl border px-2.5 py-2 text-left transition hover:-translate-y-0.5 cursor-pointer ${
                            r.principal
                              ? 'border-cyan-200 bg-gradient-to-br from-white via-cyan-50/40 to-slate-50 shadow-2xs hover:border-cyan-400 hover:shadow-md dark:border-cyan-500/30 dark:from-slate-900 dark:via-[#0D1528] dark:to-slate-950 dark:hover:border-cyan-400/60 dark:hover:shadow-cyan-950/40'
                              : 'border-slate-200 bg-white shadow-2xs hover:border-amber-400 hover:bg-amber-50/40 hover:shadow-md dark:border-white/10 dark:bg-gradient-to-br dark:from-slate-900 dark:to-slate-950 dark:hover:border-amber-500/50 dark:hover:shadow-amber-950/40'
                          }`}
                        >
                          <div className={`h-8 w-8 shrink-0 rounded-lg flex flex-col items-center justify-center ${
                            r.principal ? 'bg-cyan-50 text-cyan-700 border border-cyan-200 dark:bg-cyan-500/15 dark:text-cyan-300 dark:border-cyan-500/30' : 'bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-500/10 dark:text-amber-400 dark:border-amber-500/20'
                          }`}>
                            <HardDrive className="h-3.5 w-3.5" />
                            <span className="font-mono text-[8px] font-black leading-none mt-0.5">{r.sigla}</span>
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">{r.rotuloCurto || r.rotulo}</p>
                            <p className="font-mono text-[10px] text-slate-500 dark:text-slate-400 truncate">{r.caminho}</p>
                          </div>
                          <button
                            type="button"
                            onClick={e => toggleFavorito(r.id, '', r.rotuloCurto, e)}
                            title={isFav ? 'Retirar dos favoritos' : 'Colocar nos favoritos'}
                            aria-label={isFav ? `Retirar ${r.rotulo} dos favoritos` : `Favoritar ${r.rotulo}`}
                            className={`h-6 w-6 shrink-0 inline-flex items-center justify-center rounded-md border transition ${
                              isFav
                                ? 'border-amber-300 bg-amber-50 text-amber-500 dark:border-amber-500/50 dark:bg-amber-950/60 dark:text-amber-400'
                                : 'border-slate-200 bg-slate-50 text-slate-400 hover:border-amber-400 hover:text-amber-600 dark:border-white/10 dark:bg-slate-900/80 dark:text-slate-500 dark:hover:border-amber-500/40 dark:hover:text-amber-300'
                            }`}
                          >
                            <Star className={`h-3 w-3 ${isFav ? 'fill-amber-400' : ''}`} />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            ) : null
          ) : carregandoPasta && !listagem ? (
            <div className="flex flex-col items-center justify-center gap-2 py-24 text-xs text-slate-600 dark:text-slate-400">
              <RefreshCw className="h-6 w-6 animate-spin text-amber-500 dark:text-amber-400" />
              Abrindo pasta no Connector do cartório…
            </div>
          ) : listagem ? (
            entradas.length === 0 ? (
              <p className="py-16 text-center text-xs text-slate-500">
                {filtro ? 'Nenhum item com esse nome nesta pasta. Pressione Enter ou clique em Pesquisar para buscar também nas subpastas.' : 'Pasta vazia.'}
              </p>
            ) : (
              <>
                <div className="grid grid-cols-[repeat(auto-fill,minmax(135px,1fr))] gap-2">
                  {entradas.slice(0, MAX_ITENS_RENDERIZADOS).map(entrada => {
                    if (entrada.type === 'dir') {
                      const dirFav = verificarPastaFavorita(pastasFavoritas, pastaAtual.rootId, entrada.relativePath);
                      return (
                        <div
                          key={`md:${entrada.relativePath}`}
                          onClick={() => abrirPasta(pastaAtual.rootId, entrada.relativePath)}
                          role="button"
                          tabIndex={0}
                          onKeyDown={e => e.key === 'Enter' && abrirPasta(pastaAtual.rootId, entrada.relativePath)}
                          title={entrada.name}
                          className="group relative flex flex-col items-center gap-1.5 rounded-xl border border-transparent p-2.5 text-center transition hover:border-amber-400 hover:bg-white hover:shadow-xs dark:hover:border-amber-500/40 dark:hover:bg-slate-900/80 cursor-pointer"
                        >
                          <button
                            type="button"
                            onClick={e => toggleFavorito(pastaAtual.rootId, entrada.relativePath, entrada.name, e)}
                            title={dirFav ? `Retirar "${entrada.name}" dos favoritos` : `Favoritar pasta "${entrada.name}"`}
                            aria-label={dirFav ? `Retirar ${entrada.name} dos favoritos` : `Favoritar pasta ${entrada.name}`}
                            className={`absolute top-1.5 right-1.5 h-6 w-6 inline-flex items-center justify-center rounded-md border transition ${
                              dirFav
                                ? 'border-amber-300 bg-amber-50 text-amber-500 opacity-100 dark:border-amber-500/50 dark:bg-amber-950/80 dark:text-amber-400'
                                : 'border-slate-200 bg-white text-slate-400 opacity-0 group-hover:opacity-100 hover:border-amber-400 hover:text-amber-600 dark:border-white/10 dark:bg-slate-900/90 dark:hover:border-amber-500/40 dark:hover:text-amber-300'
                            }`}
                          >
                            <Star className={`h-3.5 w-3.5 ${dirFav ? 'fill-amber-400' : ''}`} />
                          </button>
                          <Folder className="h-11 w-11 text-amber-500 fill-amber-400/25 group-hover:fill-amber-400/40 dark:text-amber-400 transition" strokeWidth={1.25} />
                          <span className="w-full break-all text-[11px] leading-tight text-slate-800 dark:text-slate-200 line-clamp-2">{entrada.name}</span>
                        </div>
                      );
                    }
                    return tileArquivo(
                      { name: entrada.name, relativePath: entrada.relativePath, rootId: pastaAtual.rootId, size: entrada.size, modifiedAt: entrada.modifiedAt },
                      false,
                    );
                  })}
                </div>
                {entradas.length > MAX_ITENS_RENDERIZADOS && (
                  <p className="pt-3 text-center text-[11px] text-slate-500">
                    Exibindo {MAX_ITENS_RENDERIZADOS} de {entradas.length.toLocaleString('pt-BR')} itens. Use a pesquisa para localizar.
                  </p>
                )}
              </>
            )
          ) : null}
        </div>

        {/* Barra de status */}
        <div className="border-t border-slate-200 bg-white px-4 py-1.5 text-[11px] text-slate-600 dark:border-white/10 dark:bg-[#0B1020] dark:text-slate-500">
          {pastaAtual && listagem && !resultadosBusca
            ? <>
                {qtdPastas.toLocaleString('pt-BR')} pasta(s) • {qtdArquivos.toLocaleString('pt-BR')} arquivo(s)
                {listagem.truncated && ` • exibindo os primeiros ${listagem.entries.length.toLocaleString('pt-BR')} de ${listagem.total.toLocaleString('pt-BR')}`}
              </>
            : pastaAtual ? (raizAtual ? [raizAtual.caminho, ...segmentos].join('\\') : '') : `${RAIZES.length} pastas autorizadas no Connector`}
        </div>
      </div>
    );
  };

  // Com o Explorador ocupando a área central, o painel lateral repetiria as mesmas pastas: fica oculto
  const temDocumento = !!(documentoAtivo || isLoadingDoc || errorMessage);
  const exibindoExplorador = exploradorAberto || !temDocumento;

  return (
    <div
      className={`flex flex-col bg-slate-50 text-slate-900 dark:bg-[#070A12] dark:text-white overflow-hidden ${
        isFullScreen ? 'fixed inset-0 z-50' : 'h-full w-full'
      }`}
    >
      {/* 1. BARRA SUPERIOR ÚNICA COMPACTA (~40 px) */}
      <div className="min-h-[40px] px-2 sm:px-3 py-1 bg-white border-b border-slate-200 dark:bg-[#0B1020] dark:border-white/10 flex flex-wrap md:flex-nowrap items-center justify-between gap-1.5 shrink-0">
        {/* Esquerda: Voltar, Menu de Abas, Painel Lateral e Explorador */}
        <div className="shrink-0 flex items-center gap-1.5">
          {!acessoExclusivoVisualizador && !exibirBarraAbasTopo && <BotaoVoltarTelaAnterior compact label="Voltar" />}

          {!exibirBarraAbasTopo && !modoJanelaSeparada && abasNavegacao.length > 1 && (
            <div ref={menuAbasRef} className="relative">
              <button
                type="button"
                id="btn-menu-abas-documental"
                onClick={() => setMenuAbasAberto(v => !v)}
                aria-haspopup="menu"
                aria-expanded={menuAbasAberto}
                title="Trocar de tela na Gestão Documental"
                className="h-7 px-2 rounded-md border border-cyan-300 bg-cyan-50 text-[11px] font-semibold text-cyan-800 hover:bg-cyan-100 dark:border-white/15 dark:bg-slate-900/90 dark:text-cyan-300 dark:hover:bg-slate-800 inline-flex items-center gap-1 transition cursor-pointer shrink-0"
              >
                <span>Visualizador</span>
                <ChevronDown
                  className={`h-3 w-3 text-cyan-600 dark:text-cyan-400 transition-transform ${menuAbasAberto ? 'rotate-180' : ''}`}
                />
              </button>

              {menuAbasAberto && (
                <div
                  role="menu"
                  aria-label="Módulos da Gestão Documental"
                  className="absolute left-0 top-full z-[140] mt-1 w-52 rounded-lg border border-slate-200 bg-white p-1 text-xs shadow-xl dark:border-white/15 dark:bg-[#0B1020] dark:shadow-2xl"
                >
                  {abasNavegacao.map(aba => {
                    const ativa = aba.id === 'visualizador';
                    return (
                      <Link
                        key={aba.id}
                        href={aba.href}
                        role="menuitem"
                        aria-current={ativa ? 'page' : undefined}
                        onClick={() => setMenuAbasAberto(false)}
                        className={`flex items-center justify-between gap-2 rounded-md px-2.5 py-1.5 font-semibold transition ${
                          ativa
                            ? 'bg-cyan-50 text-cyan-800 border border-cyan-300 dark:bg-cyan-600/25 dark:text-cyan-200 dark:border-cyan-500/40'
                            : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white'
                        }`}
                      >
                        <span className="truncate">{aba.rotulo}</span>
                        {ativa && <Check className="h-3.5 w-3.5 text-cyan-600 dark:text-cyan-300 shrink-0" />}
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {temDocumento && (
            <>
              <button
                id="btn-alternar-painel-lateral"
                type="button"
                onClick={() => setSidebarOpen(s => !s)}
                disabled={exibindoExplorador}
                className={`inline-flex h-7 items-center gap-1 rounded-md border px-2 text-[11px] font-semibold transition disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer ${
                  sidebarOpen && !exibindoExplorador
                    ? 'border-cyan-400 bg-cyan-50 text-cyan-800 shadow-xs dark:border-cyan-500/50 dark:bg-slate-800 dark:text-cyan-300 dark:shadow-sm'
                    : 'border-slate-300 bg-white text-slate-700 hover:text-slate-900 hover:bg-slate-100 dark:border-white/15 dark:bg-slate-900 dark:text-slate-300 dark:hover:text-white'
                }`}
                title={
                  exibindoExplorador
                    ? 'O painel lateral fica disponível ao fechar o explorador'
                    : 'Exibir ou recolher painel lateral'
                }
              >
                {sidebarOpen && !exibindoExplorador ? (
                  <PanelLeftClose className="h-3.5 w-3.5 text-cyan-600 dark:text-cyan-400 shrink-0" />
                ) : (
                  <PanelLeft className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
                )}
                <span className="hidden lg:inline">Painel</span>
              </button>

              <button
                id="btn-alternar-explorador"
                type="button"
                onClick={() => setExploradorAberto(a => !a)}
                className={`inline-flex h-7 items-center gap-1 rounded-md border px-2 text-[11px] font-semibold transition cursor-pointer ${
                  exploradorAberto
                    ? 'border-amber-400 bg-amber-50 text-amber-800 shadow-xs dark:border-amber-500/50 dark:bg-amber-950/60 dark:text-amber-300 dark:shadow-sm'
                    : 'border-slate-300 bg-white text-slate-700 hover:text-slate-900 hover:bg-slate-100 dark:border-white/15 dark:bg-slate-900 dark:text-slate-300 dark:hover:text-white'
                }`}
                title={exploradorAberto ? 'Voltar ao documento aberto' : 'Abrir o Explorador de pastas do cartório'}
              >
                <FolderOpen className="h-3.5 w-3.5 shrink-0" />
                <span className="hidden lg:inline">{exploradorAberto ? 'Documento' : 'Explorador'}</span>
              </button>
            </>
          )}
        </div>

        {/* Centro-Esquerda: Identidade compacta em linha única */}
        <div
          className="min-w-0 flex-1 flex items-center gap-1.5 overflow-hidden px-1"
          title={tituloDocumentoTooltip}
        >
          <Building2 className="h-3.5 w-3.5 text-cyan-600 dark:text-cyan-400 shrink-0 hidden sm:block" />
          <h2 className="truncate text-xs sm:text-[13px] font-bold text-slate-900 dark:text-slate-100 font-mono tracking-tight">
            {documentoAtivo ? documentoAtivo.fileName : 'Visualizador de Documentos'}
          </h2>
          {documentoAtivo && (
            <span className="rounded border border-cyan-300 bg-cyan-50 px-1.5 py-0.5 font-mono text-[9px] font-black text-cyan-800 dark:border-cyan-500/40 dark:bg-cyan-950/60 dark:text-cyan-300 uppercase shrink-0">
              {ext.replace('.', '') || 'KEN'}
            </span>
          )}
          {documentoAtivo &&
            (isKenOrTif && pages.length > 0 ? (
              <span className="hidden md:inline shrink-0 rounded border border-slate-200 bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-700 dark:border-white/10 dark:bg-slate-900/90 dark:text-slate-300">
                {pages.length} {pages.length === 1 ? 'ficha' : 'fichas'}
              </span>
            ) : tamanhoFormatado ? (
              <span className="hidden md:inline shrink-0 font-mono text-[10px] text-slate-500 dark:text-slate-400">
                {tamanhoFormatado}
              </span>
            ) : null)}
        </div>

        {/* Centro-Direita: Controles de Imagem .KEN / TIFF inline (somente com imagem aberta no canvas) */}
        {isKenOrTif && pages.length > 0 && !exploradorAberto && (
          <div className="shrink-0 flex items-center gap-1">
            <div className="flex h-7 items-center gap-0.5 bg-slate-100 border border-slate-200 dark:bg-slate-950/90 dark:border-slate-600/80 rounded-md px-0.5 shadow-inner">
              <button
                type="button"
                disabled={currentPage <= 1}
                onClick={() => mudarPagina(1)}
                className="p-1 rounded text-slate-600 hover:text-slate-900 hover:bg-slate-200/70 disabled:opacity-25 dark:text-slate-400 dark:hover:text-white dark:hover:bg-slate-900 transition"
                title="Primeira Ficha (1.F)"
              >
                <ChevronsLeft className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                disabled={currentPage <= 1}
                onClick={() => mudarPagina(currentPage - 1)}
                className="p-1 rounded text-slate-600 hover:text-slate-900 hover:bg-slate-200/70 disabled:opacity-25 dark:text-slate-400 dark:hover:text-white dark:hover:bg-slate-900 transition"
                title="Ficha anterior"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>

              <div className="flex items-center gap-1 px-1">
                <span data-theme-surface="dark-locked" className="rounded bg-[#8B1E1E] px-1 py-0.5 font-mono text-[10px] font-black text-white shadow-sm border border-red-500/40 leading-none">
                  {getFichaRotulo(currentPage - 1).codigo}
                </span>
                <select
                  value={currentPage}
                  onChange={e => mudarPagina(Number(e.target.value))}
                  className="bg-transparent text-slate-900 dark:text-slate-100 font-mono text-[11px] font-semibold focus:outline-none cursor-pointer hover:text-cyan-700 dark:hover:text-cyan-300 transition max-w-[72px]"
                  title="Selecionar ficha diretamente"
                >
                  {pages.map((_, i) => (
                    <option key={i} value={i + 1} className="bg-white text-slate-900 dark:bg-slate-900 dark:text-slate-200">
                      {getFichaRotulo(i).codigo} — {getFichaRotulo(i).descricao} ({i + 1}/{totalPages})
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                disabled={currentPage >= totalPages}
                onClick={() => mudarPagina(currentPage + 1)}
                className="p-1 rounded text-slate-600 hover:text-slate-900 hover:bg-slate-200/70 disabled:opacity-25 dark:text-slate-400 dark:hover:text-white dark:hover:bg-slate-900 transition"
                title="Próxima Ficha"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                disabled={currentPage >= totalPages}
                onClick={() => mudarPagina(totalPages)}
                className="p-1 rounded text-slate-600 hover:text-slate-900 hover:bg-slate-200/70 disabled:opacity-25 dark:text-slate-400 dark:hover:text-white dark:hover:bg-slate-900 transition"
                title="Última Ficha"
              >
                <ChevronsRight className="h-3.5 w-3.5" />
              </button>
            </div>

            {pages.length > 1 && (
              <div className="hidden xl:flex h-7 items-center rounded-md border border-slate-200 bg-slate-100 dark:border-slate-600/80 dark:bg-slate-950 p-0.5 text-[11px] font-medium">
                <button
                  type="button"
                  onClick={() => setModoVisualizacao('pagina')}
                  className={`rounded px-1.5 py-0.5 transition ${
                    modoVisualizacao === 'pagina'
                      ? 'bg-white text-cyan-700 border border-cyan-300 shadow-xs dark:bg-slate-800 dark:text-cyan-300 dark:border-cyan-500/30 dark:shadow-sm'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
                >
                  Única
                </button>
                <button
                  type="button"
                  onClick={() => setModoVisualizacao('todas')}
                  className={`rounded px-1.5 py-0.5 transition ${
                    modoVisualizacao === 'todas'
                      ? 'bg-white text-cyan-700 border border-cyan-300 shadow-xs dark:bg-slate-800 dark:text-cyan-300 dark:border-cyan-500/30 dark:shadow-sm'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
                >
                  Todas ({totalPages})
                </button>
              </div>
            )}

            <div className="flex h-7 items-center rounded-md border border-slate-200 bg-slate-100 dark:border-slate-600/80 dark:bg-slate-950 px-0.5">
              <button
                type="button"
                onClick={() => setRotation(r => (r - 90 + 360) % 360)}
                className="p-1 text-slate-600 hover:text-amber-700 dark:text-slate-400 dark:hover:text-amber-300 transition"
                title="Girar 90° para a esquerda"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setRotation(r => (r + 90) % 360)}
                className="p-1 text-slate-600 hover:text-amber-700 dark:text-slate-400 dark:hover:text-amber-300 transition"
                title="Girar 90° para a direita"
              >
                <RotateCw className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="flex h-7 items-center rounded-md border border-slate-200 bg-slate-100 dark:border-slate-600/80 dark:bg-slate-950 px-0.5">
              <button
                type="button"
                onClick={() => setZoom(z => Math.max(30, z - 25))}
                className="p-1 text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white transition"
                title="Diminuir Zoom"
              >
                <ZoomOut className="h-3.5 w-3.5" />
              </button>
              <select
                value={zoom}
                onChange={e => setZoom(Number(e.target.value))}
                className="bg-transparent text-slate-800 dark:text-slate-200 font-mono text-[11px] font-bold focus:outline-none cursor-pointer px-0.5"
                title="Zoom"
              >
                {[50, 75, 100, 125, 150, 175, 200, 250].map(v => (
                  <option key={v} value={v} className="bg-white text-slate-900 dark:bg-slate-900 dark:text-slate-200">
                    {v}%
                  </option>
                ))}
                {![50, 75, 100, 125, 150, 175, 200, 250].includes(zoom) && (
                  <option value={zoom} className="bg-white text-slate-900 dark:bg-slate-900 dark:text-slate-200">
                    {zoom}%
                  </option>
                )}
              </select>
              <button
                type="button"
                onClick={() => setZoom(z => Math.min(300, z + 25))}
                className="p-1 text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white transition"
                title="Aumentar Zoom"
              >
                <ZoomIn className="h-3.5 w-3.5" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => setModoNegativo(n => !n)}
              className={`inline-flex h-7 items-center gap-1 rounded-md border px-2 text-[11px] font-semibold transition cursor-pointer ${
                modoNegativo
                  ? 'border-amber-500 bg-amber-500 text-slate-950 shadow-md font-bold'
                  : 'border-slate-200 bg-slate-100 text-slate-700 hover:text-slate-900 hover:border-slate-400 dark:border-slate-600/80 dark:bg-slate-950 dark:text-slate-300 dark:hover:text-white dark:hover:border-slate-500'
              }`}
              title="Modo Negativo (Inversão de cores / Alto contraste) — ideal para carimbos apagados e assinaturas antigas"
            >
              <Contrast className="h-3.5 w-3.5 shrink-0" />
              <span className="hidden xl:inline">Negativo</span>
            </button>

            {(zoom !== 100 || rotation !== 0 || panPosition.x !== 0 || panPosition.y !== 0) && (
              <button
                type="button"
                onClick={() => {
                  setZoom(100);
                  setRotation(0);
                  setPanPosition({ x: 0, y: 0 });
                }}
                className="h-7 rounded-md border border-slate-200 bg-slate-100 px-2 text-[11px] text-slate-700 hover:text-slate-900 dark:border-slate-600/80 dark:bg-slate-950 dark:text-slate-300 dark:hover:text-white transition cursor-pointer"
                title="Ajustar ao tamanho original"
              >
                Ajustar
              </button>
            )}
          </div>
        )}

        {/* Direita: Ações compactas */}
        <div className="shrink-0 flex items-center gap-1">
          <select
            value={connectorId}
            onChange={e => setConnectorId(e.target.value)}
            className="h-7 max-w-[140px] rounded-md border border-slate-300 bg-white px-1.5 text-[11px] text-slate-800 dark:border-white/15 dark:bg-[#080D1A] dark:text-slate-200 focus:outline-none focus:ring-1 focus:ring-cyan-500"
            title="Conector ativo"
          >
            {connectors.length === 0 && (
              <option value="auto" className="bg-white text-slate-900 dark:bg-[#0B1020] dark:text-slate-200">
                🟢 Automático (Servidor Ativo)
              </option>
            )}
            {connectors.map(c => {
              const online = isConnectorOnline(c);
              return (
                <option key={c.id} value={c.id} className="bg-white text-slate-900 dark:bg-[#0B1020] dark:text-slate-200">
                  {online ? '🟢' : '🔴'} {c.name}
                </option>
              );
            })}
          </select>

          <input
            ref={fileInputRef}
            type="file"
            onChange={handleAbrirArquivoLocal}
            accept=".ken,.tif,.tiff,.pdf,.docx,.doc,.txt,image/*"
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex h-7 items-center gap-1 rounded-md border border-cyan-300 bg-cyan-50 hover:bg-cyan-100 px-2 text-[11px] font-semibold text-cyan-800 dark:border-cyan-500/40 dark:bg-cyan-950/60 dark:hover:bg-cyan-900/60 dark:text-cyan-300 transition shadow-sm cursor-pointer"
            title="Abrir arquivo do computador ou da rede local"
          >
            <Upload className="h-3.5 w-3.5 shrink-0" />
            <span className="hidden xl:inline">Abrir</span>
          </button>

          {documentoAtivo && (
            <div className="hidden sm:block">
              <JanelaSeparadaMenu
                variant="dark"
                compact
                item={{
                  documento: documentoAtivo,
                  relativePath: arquivoAtivo?.relativePath,
                  rootId: arquivoAtivo?.rootId,
                }}
              />
            </div>
          )}

          {documentoAtivo && (isPdf || isKenOrTif) && (
            <button
              type="button"
              onClick={() => {
                if (isPdf && documentoAtivo.pdfDataUrl) window.open(documentoAtivo.pdfDataUrl, '_blank');
                else if (pages[currentPage - 1]) window.open(pages[currentPage - 1], '_blank');
              }}
              className="hidden sm:inline-flex h-7 items-center gap-1 rounded-md border border-slate-300 bg-white px-2 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 hover:text-slate-900 dark:border-white/15 dark:bg-white/5 dark:text-slate-300 dark:hover:bg-white/10 transition cursor-pointer"
              title="Abrir em nova guia"
            >
              <ExternalLink className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
              <span className="hidden 2xl:inline">Nova Guia</span>
            </button>
          )}

          {documentoAtivo && (
            <button
              type="button"
              onClick={handleDownload}
              className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-300 bg-white px-2 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 hover:text-slate-900 dark:border-white/15 dark:bg-white/5 dark:text-slate-300 dark:hover:bg-white/10 transition cursor-pointer"
              title="Baixar cópia oficial"
            >
              <Download className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
              <span className="hidden 2xl:inline">Baixar</span>
            </button>
          )}

          {documentoAtivo && (
            <button
              type="button"
              onClick={() => handlePrint()}
              className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-300 bg-white px-2 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 hover:text-slate-900 dark:border-white/15 dark:bg-white/5 dark:text-slate-300 dark:hover:bg-white/10 transition cursor-pointer"
              title="Imprimir visualização oficial"
            >
              <Printer className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
              <span className="hidden 2xl:inline">Imprimir</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => void alternarTelaCheia()}
            className="h-7 w-7 inline-flex items-center justify-center rounded-md border border-slate-300 bg-white text-slate-600 hover:text-slate-900 hover:bg-slate-100 dark:border-white/15 dark:bg-white/5 dark:text-slate-400 dark:hover:text-white dark:hover:bg-white/10 transition cursor-pointer"
            title={isFullScreen ? 'Sair da tela cheia' : 'Tela cheia'}
          >
            {isFullScreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
          </button>

          {acessoExclusivoVisualizador && (
            <div ref={menuContaRef} className="relative">
              <button
                type="button"
                id="btn-menu-conta-visualizador"
                onClick={() => setMenuContaAberto(v => !v)}
                aria-haspopup="menu"
                aria-expanded={menuContaAberto}
                title={usuarioAtual?.nome ? `${usuarioAtual.nome} • Conta e Sair` : 'Conta e Sair'}
                className="h-7 px-2 rounded-md border border-slate-300 bg-white hover:bg-slate-100 text-[11px] font-semibold text-slate-800 dark:border-white/15 dark:bg-slate-900/90 dark:hover:bg-slate-800 dark:text-slate-200 inline-flex items-center gap-1.5 transition cursor-pointer shrink-0"
              >
                <span className="inline-flex h-4 w-4 items-center justify-center rounded-full border border-cyan-300 bg-cyan-50 text-[9px] font-bold text-cyan-800 dark:border-cyan-500/40 dark:bg-cyan-950/80 dark:text-cyan-200 shrink-0">
                  {obterIniciaisUsuario(usuarioAtual?.nome)}
                </span>
                <span className="hidden sm:inline max-w-[90px] truncate">
                  {(usuarioAtual?.nome || 'Conta').trim().split(/\s+/)[0]}
                </span>
                <ChevronDown
                  className={`h-3 w-3 text-slate-500 dark:text-slate-400 transition-transform ${menuContaAberto ? 'rotate-180' : ''}`}
                />
              </button>

              {menuContaAberto && (
                <div
                  role="menu"
                  aria-label="Conta e sessão do usuário"
                  className="absolute right-0 top-full z-[150] mt-1 w-60 rounded-xl border border-slate-200 bg-white p-2 text-xs text-slate-800 shadow-xl dark:border-white/15 dark:bg-[#0B1020] dark:text-slate-200 dark:shadow-2xl"
                >
                  <div className="mb-1.5 flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-300">
                    <Building2 className="h-3.5 w-3.5 shrink-0 text-slate-500 dark:text-slate-400" />
                    <span className="truncate">7º RI São Paulo</span>
                  </div>

                  <div className="mb-1.5 border-b border-slate-200 dark:border-white/10 px-2.5 pb-2">
                    <p className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {usuarioAtual?.nome || 'Usuário'}
                    </p>
                    {usuarioAtual?.email && (
                      <p className="mt-0.5 truncate text-[10px] text-slate-500 dark:text-slate-400">{usuarioAtual.email}</p>
                    )}
                    <div className="mt-1">
                      <span className="rounded border border-slate-200 bg-slate-100 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-slate-700 dark:border-white/10 dark:bg-white/[0.04] dark:text-slate-300">
                        {usuarioAtual?.role || 'USER'}
                      </span>
                    </div>
                  </div>

                  <Link
                    href="/minha-conta"
                    role="menuitem"
                    onClick={() => setMenuContaAberto(false)}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-slate-700 transition hover:bg-slate-100 hover:text-slate-900 dark:text-slate-200 dark:hover:bg-white/[0.06] dark:hover:text-white"
                  >
                    <User className="h-3.5 w-3.5 text-cyan-600 dark:text-cyan-400 shrink-0" />
                    <span>Minha Conta</span>
                  </Link>

                  <form action={handleSignOut} onSubmit={() => clearClientSessionCaches()} className="mt-1">
                    <button
                      type="submit"
                      role="menuitem"
                      className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-semibold text-rose-600 transition hover:bg-rose-50 hover:text-rose-700 dark:text-rose-400 dark:hover:bg-rose-500/10 dark:hover:text-rose-300"
                    >
                      <LogOut className="h-3.5 w-3.5 shrink-0" />
                      <span>Sair</span>
                    </button>
                  </form>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* 3. CORPO CENTRAL: PAINEL LATERAL + CANVAS SIPLAN */}
      <div className="flex-1 flex overflow-hidden bg-slate-100 dark:bg-slate-950/80 relative">
        {/* Backdrop mobile quando o painel lateral está aberto */}
        {sidebarOpen && !exibindoExplorador && (
          <div
            className="fixed inset-0 z-20 bg-black/45 md:hidden"
            onClick={() => setSidebarOpen(false)}
            aria-hidden="true"
          />
        )}

        {/* PAINEL LATERAL COM 3 ABAS: Miniaturas | Arquivos | Metadados */}
        {sidebarOpen && !exibindoExplorador && (
          <div className="absolute inset-y-0 left-0 z-30 w-[84vw] max-w-[280px] shadow-2xl md:static md:z-auto md:w-[260px] md:max-w-none md:shadow-none border-r border-slate-200 bg-white dark:border-white/10 dark:bg-[#0B1020] dark:md:bg-[#0B1020]/95 flex flex-col shrink-0">
            {/* Abas do Painel */}
            <div className="p-2 border-b border-slate-200 bg-slate-50 dark:border-white/10 dark:bg-[#080D1A]">
              <div className="grid grid-cols-3 gap-1 bg-slate-100 p-0.5 rounded-lg border border-slate-200 dark:bg-slate-950 dark:border-slate-600/80 text-[11px] font-semibold">
                <button
                  type="button"
                  onClick={() => setSidebarTab('miniaturas')}
                  className={`py-1 text-center rounded transition ${
                    sidebarTab === 'miniaturas'
                      ? 'bg-white text-cyan-700 border border-cyan-300 shadow-xs dark:bg-slate-800 dark:text-cyan-300 dark:border-cyan-500/40 dark:shadow-sm'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
                >
                  Miniaturas
                </button>
                <button
                  type="button"
                  onClick={() => setSidebarTab('arquivos')}
                  className={`py-1 text-center rounded transition ${
                    sidebarTab === 'arquivos'
                      ? 'bg-white text-cyan-700 border border-cyan-300 shadow-xs dark:bg-slate-800 dark:text-cyan-300 dark:border-cyan-500/40 dark:shadow-sm'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
                >
                  Explorador
                </button>
                <button
                  type="button"
                  onClick={() => setSidebarTab('metadados')}
                  className={`py-1 text-center rounded transition ${
                    sidebarTab === 'metadados'
                      ? 'bg-white text-cyan-700 border border-cyan-300 shadow-xs dark:bg-slate-800 dark:text-cyan-300 dark:border-cyan-500/40 dark:shadow-sm'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
                >
                  Metadados
                </button>
              </div>
            </div>

            {/* ABA 1: MINIATURAS DAS FICHAS (Padrão Siplan Image com badges 1.F, 1.V) */}
            {sidebarTab === 'miniaturas' && (
              <div className="flex-1 overflow-y-auto p-2 flex flex-col gap-1.5">
                {isKenOrTif && pages.length > 0 ? (
                  <>
                    <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-xs text-slate-700 dark:border-slate-800/80 dark:bg-slate-900/40 dark:text-slate-300">
                      <button
                        type="button"
                        onClick={() => setImprimirTodas(c => !c)}
                        className="flex items-center gap-1.5 text-[11px] hover:text-slate-900 dark:hover:text-white transition"
                      >
                        {imprimirTodas ? <CheckSquare className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" /> : <Square className="h-3.5 w-3.5 text-slate-400 dark:text-slate-500" />}
                        <span>Imprimir todas as fichas</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handlePrint(imprimirTodas)}
                        className="p-1 text-slate-500 hover:text-amber-700 dark:text-slate-400 dark:hover:text-amber-300 transition"
                        title="Imprimir"
                      >
                        <Printer className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    <div className="space-y-1.5">
                      {pages.map((pageSrc, idx) => {
                        const ficha = getFichaRotulo(idx);
                        const pageNum = idx + 1;
                        const isSelected = currentPage === pageNum;
                        const qtdDestaquesPagina = resumoDestaque.porPagina[pageNum]?.length || 0;
                        return (
                          <div
                            key={idx}
                            onClick={() => mudarPagina(pageNum)}
                            className={`group relative cursor-pointer rounded-xl border p-1.5 transition-all ${
                              isSelected
                                ? 'border-amber-500 bg-amber-50 shadow-sm ring-1 ring-amber-400/50 dark:bg-amber-950/40 dark:shadow-lg dark:shadow-amber-950/50 dark:ring-amber-500/40'
                                : 'border-slate-200 bg-slate-50 hover:border-slate-400 hover:bg-slate-100 dark:border-slate-800/80 dark:bg-slate-900/40 dark:hover:border-slate-700 dark:hover:bg-slate-900/80'
                            }`}
                          >
                            <div className="relative aspect-[3/4] w-full overflow-hidden rounded-lg bg-white shadow-inner flex items-center justify-center">
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={pageSrc}
                                alt={ficha.descricao}
                                className={`h-full w-full object-contain ${modoNegativo ? 'filter invert contrast-125' : ''}`}
                                loading="lazy"
                              />
                              {qtdDestaquesPagina > 0 && (
                                <div className="absolute top-1 left-1 rounded bg-amber-400 px-1.5 py-0.5 font-mono text-[9px] font-black text-slate-950 shadow-md border border-amber-700/30">
                                  Pág. {pageNum} • {qtdDestaquesPagina}
                                </div>
                              )}
                              {/* Badge Bordô Siplan Image */}
                              <div data-theme-surface="dark-locked" className="absolute bottom-1 right-1 rounded bg-[#8B1E1E] px-1.5 py-0.5 font-mono text-[10px] font-black text-white shadow-md border border-white/20">
                                {ficha.codigo}
                              </div>
                            </div>
                            <div className="mt-1.5 flex items-center justify-between text-xs">
                              <span className={`font-semibold ${isSelected ? 'text-amber-800 dark:text-amber-300' : 'text-slate-700 group-hover:text-slate-900 dark:text-slate-300 dark:group-hover:text-white'}`}>
                                {ficha.descricao}
                              </span>
                              <span className="font-mono text-[10px] text-slate-500">Fl. {pageNum}</span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </>
                ) : (
                  <div className="p-4 text-center text-xs text-slate-500 dark:text-slate-400 space-y-2">
                    <FileText className="h-8 w-8 mx-auto text-slate-400 dark:text-slate-600" />
                    <p>Miniaturas disponíveis para imagens digitalizadas (.KEN / TIFF).</p>
                    <p className="text-[11px] text-slate-500">Abra uma matrícula do Livro 2 para folhear as fichas.</p>
                  </div>
                )}
              </div>
            )}

            {/* ABA 2: EXPLORADOR DE PASTAS E ARQUIVOS CARTORÁRIOS (estilo Windows Explorer) */}
            {sidebarTab === 'arquivos' && (() => {
              const raizAtual = pastaAtual ? getRaiz(pastaAtual.rootId) : undefined;
              const segmentos = pastaAtual ? segmentosCaminho(pastaAtual.relativePath) : [];
              const caminhoExibicao = raizAtual
                ? [raizAtual.caminho, ...segmentos].join('\\')
                : 'Todas as pastas do acervo';
              const filtro = normalizarTexto(filtroPasta.trim());
              const entradasFiltradas = (listagem?.entries || []).filter(e => !filtro || normalizarTexto(e.name).includes(filtro));
              const qtdPastas = (listagem?.entries || []).filter(e => e.type === 'dir').length;
              const qtdArquivos = (listagem?.entries.length || 0) - qtdPastas;

              const renderArquivo = (file: MatchItem, mostrarCaminho: boolean) => {
                const nomeLower = file.name.toLowerCase();
                const isK = nomeLower.endsWith('.ken') || nomeLower.endsWith('.tif') || nomeLower.endsWith('.tiff');
                const isP = nomeLower.endsWith('.pdf');
                const isSel = arquivoAtivo?.rootId === file.rootId && arquivoAtivo?.relativePath === file.relativePath;
                const raizArquivo = getRaiz(file.rootId);
                return (
                  <button
                    key={`${file.rootId}:${file.relativePath}`}
                    type="button"
                    onClick={() => abrirDocumento(file)}
                    title={`Abrir ${file.name}`}
                    className={`w-full text-left px-2 py-1.5 rounded-lg border text-xs transition ${
                      isSel
                        ? 'border-amber-400 bg-amber-50 text-slate-900 dark:border-amber-500 dark:bg-amber-950/40 dark:text-white'
                        : 'border-transparent hover:bg-slate-100 hover:border-slate-200 text-slate-700 dark:hover:bg-slate-900 dark:hover:border-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className={`shrink-0 w-9 text-center py-0.5 rounded font-mono text-[9px] font-black uppercase ${
                          isK
                            ? 'bg-amber-50 text-amber-800 border border-amber-300 dark:bg-amber-900 dark:text-amber-300 dark:border-amber-600/50'
                            : isP
                            ? 'bg-rose-50 text-rose-800 border border-rose-300 dark:bg-rose-900 dark:text-rose-300 dark:border-rose-600/50'
                            : 'bg-sky-50 text-sky-800 border border-sky-300 dark:bg-sky-900 dark:text-sky-300 dark:border-sky-600/50'
                        }`}
                      >
                        {file.name.split('.').pop() || 'ARQ'}
                      </span>
                      <span className="font-medium truncate flex-1">{file.name}</span>
                      {file.size !== undefined && (
                        <span className="shrink-0 font-mono text-[10px] text-slate-500">{formatarTamanho(file.size)}</span>
                      )}
                    </div>
                    {mostrarCaminho && (
                      <p className="text-[10px] font-mono text-slate-500 truncate mt-0.5 pl-11" title={file.relativePath}>
                        {raizArquivo ? `${raizArquivo.caminho}\\` : ''}{file.relativePath}
                      </p>
                    )}
                  </button>
                );
              };

              const pastaAtualFavorita = pastaAtual
                ? verificarPastaFavorita(pastasFavoritas, pastaAtual.rootId, pastaAtual.relativePath)
                : false;

              return (
                <div className="flex-1 min-h-0 flex flex-col">
                  {/* Barra de navegação + seletor VOL1 / IMAGENS / DEP + favoritos */}
                  <div className="p-2 border-b border-slate-200 dark:border-white/10 space-y-1.5">
                    {/* Seletor rápido de pasta: Todas | VOL1 | IMAGENS | DEP */}
                    <div className="grid grid-cols-4 gap-1 rounded-lg border border-slate-200 bg-slate-100 p-0.5 dark:border-white/10 dark:bg-slate-950 text-[10px] font-bold">
                      <button
                        type="button"
                        onClick={irParaAcervo}
                        className={`rounded py-1 text-center transition ${
                          !pastaAtual
                            ? 'bg-cyan-50 text-cyan-800 border border-cyan-300 dark:bg-cyan-950/90 dark:text-cyan-300 dark:border-cyan-500/40'
                            : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                        }`}
                        title="Todas as pastas (VOL1, IMAGENS e DEP)"
                      >
                        Todas
                      </button>
                      {UNIDADES_PRINCIPAIS.map(u => {
                        const ativo = raizAtual?.unidade === u.unidade;
                        return (
                          <button
                            key={`sb-unit-${u.id}`}
                            type="button"
                            onClick={() => abrirPasta(u.id, '')}
                            className={`rounded py-1 text-center transition ${
                              ativo
                                ? 'bg-amber-50 text-amber-800 border border-amber-300 dark:bg-amber-950/90 dark:text-amber-300 dark:border-amber-500/50'
                                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                            }`}
                            title={`Selecionar ${u.rotulo}`}
                          >
                            {u.sigla}
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={subirPasta}
                        disabled={!pastaAtual}
                        title="Subir um nível"
                        aria-label="Subir um nível"
                        className="h-7 w-7 shrink-0 inline-flex items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 hover:text-slate-900 dark:border-white/10 dark:bg-slate-900 dark:text-slate-300 dark:hover:text-white dark:hover:border-slate-600 transition disabled:opacity-40"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => pastaAtual && abrirPasta(pastaAtual.rootId, pastaAtual.relativePath, true)}
                        disabled={!pastaAtual || carregandoPasta}
                        title="Atualizar pasta"
                        aria-label="Atualizar pasta"
                        className="h-7 w-7 shrink-0 inline-flex items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 hover:text-slate-900 dark:border-white/10 dark:bg-slate-900 dark:text-slate-300 dark:hover:text-white dark:hover:border-slate-600 transition disabled:opacity-40"
                      >
                        <RefreshCw className={`h-3.5 w-3.5 ${carregandoPasta ? 'animate-spin' : ''}`} />
                      </button>
                      <nav
                        aria-label="Caminho da pasta"
                        className="flex-1 min-w-0 h-7 flex items-center gap-0.5 overflow-x-auto rounded-lg border border-slate-200 bg-slate-50 px-1.5 font-mono text-[10px] whitespace-nowrap dark:border-white/10 dark:bg-slate-950"
                      >
                        <button
                          type="button"
                          onClick={irParaAcervo}
                          className="inline-flex items-center gap-1 rounded px-1 py-0.5 text-slate-600 hover:bg-slate-200/70 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white transition"
                        >
                          <HardDrive className="h-3 w-3 text-amber-600 dark:text-amber-400" />
                          Acervo
                        </button>
                        {raizAtual && pastaAtual && (
                          <>
                            <ChevronRight className="h-3 w-3 shrink-0 text-slate-400 dark:text-slate-600" />
                            <button
                              type="button"
                              onClick={() => abrirPasta(pastaAtual.rootId, '')}
                              className="rounded px-1 py-0.5 text-slate-700 hover:bg-slate-200/70 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white transition"
                            >
                              {raizAtual.caminho}
                            </button>
                          </>
                        )}
                        {pastaAtual && segmentos.map((seg, i) => (
                          <React.Fragment key={`${i}-${seg}`}>
                            <ChevronRight className="h-3 w-3 shrink-0 text-slate-400 dark:text-slate-600" />
                            <button
                              type="button"
                              onClick={() => abrirPasta(pastaAtual.rootId, segmentos.slice(0, i + 1).join('\\'))}
                              className={`rounded px-1 py-0.5 transition hover:bg-slate-200/70 hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-white ${
                                i === segmentos.length - 1 ? 'text-amber-700 dark:text-amber-300 font-semibold' : 'text-slate-700 dark:text-slate-300'
                              }`}
                            >
                              {seg}
                            </button>
                          </React.Fragment>
                        ))}
                      </nav>
                      {pastaAtual && (
                        <button
                          type="button"
                          onClick={e => toggleFavorito(pastaAtual.rootId, pastaAtual.relativePath, undefined, e)}
                          title={pastaAtualFavorita ? 'Retirar pasta atual dos Favoritos' : 'Colocar pasta atual nos Favoritos'}
                          aria-label={pastaAtualFavorita ? 'Retirar pasta atual dos Favoritos' : 'Colocar pasta atual nos Favoritos'}
                          className={`h-7 w-7 shrink-0 inline-flex items-center justify-center rounded-lg border transition ${
                            pastaAtualFavorita
                              ? 'border-amber-300 bg-amber-50 text-amber-500 dark:border-amber-500/60 dark:bg-amber-950/70 dark:text-amber-400'
                              : 'border-slate-300 bg-white text-slate-400 hover:border-amber-400 hover:text-amber-600 dark:border-white/10 dark:bg-slate-900 dark:hover:border-amber-500/40 dark:hover:text-amber-300'
                          }`}
                        >
                          <Star className={`h-3.5 w-3.5 ${pastaAtualFavorita ? 'fill-amber-400' : ''}`} />
                        </button>
                      )}
                    </div>

                    {/* Filtro instantâneo da pasta / pesquisa nas subpastas */}
                    <div className="flex gap-1.5">
                      <div className="relative flex-1">
                        <Search className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400 dark:text-slate-500" />
                        <input
                          type="text"
                          value={filtroPasta}
                          onChange={e => setFiltroPasta(e.target.value)}
                          onKeyDown={e => e.key === 'Enter' && executarPesquisa()}
                          placeholder={pastaAtual ? 'Filtrar/pesquisar nesta pasta…' : 'Pesquisar no acervo…'}
                          aria-label="Filtrar ou pesquisar arquivos"
                          className="w-full h-8 rounded-lg border border-slate-300 bg-white pl-7 pr-7 text-xs text-slate-900 placeholder:text-slate-400 dark:border-white/15 dark:bg-slate-900 dark:text-white dark:placeholder:text-slate-500 focus:outline-none focus:ring-1 focus:ring-cyan-500"
                        />
                        {filtroPasta && (
                          <button
                            type="button"
                            onClick={() => { setFiltroPasta(''); setResultadosBusca(null); setTermoDestaque(''); }}
                            aria-label="Limpar filtro"
                            className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-500 hover:text-slate-900 dark:hover:text-white"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={executarPesquisa}
                        disabled={isSearching || filtroPasta.trim().length < 2}
                        title={pastaAtual ? 'Pesquisar nesta pasta e em todas as subpastas' : 'Pesquisar em todas as pastas do acervo'}
                        className="px-2.5 h-8 rounded-lg border border-amber-500/40 bg-amber-600 hover:bg-amber-700 dark:bg-amber-700 dark:hover:bg-amber-600 text-xs font-semibold text-white transition disabled:opacity-50"
                      >
                        {isSearching ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : 'Pesquisar'}
                      </button>
                    </div>
                    <p className="text-[10px] text-slate-500 truncate" title={caminhoExibicao}>
                      Pesquisa em: <span className="font-mono text-slate-700 dark:text-slate-400">{caminhoExibicao}</span>
                    </p>

                    {/* Atalhos rápidos de Pastas Favoritas no painel lateral */}
                    {pastasFavoritas.length > 0 && (
                      <div className="pt-0.5 space-y-1">
                        <div className="flex items-center justify-between text-[10px]">
                          <span className="inline-flex items-center gap-1 font-semibold text-amber-700 dark:text-amber-300/90">
                            <Star className="h-2.5 w-2.5 fill-amber-400 text-amber-500 dark:text-amber-400" />
                            Favoritos
                          </span>
                        </div>
                        <div className="flex flex-wrap gap-1 max-h-20 overflow-y-auto">
                          {pastasFavoritas.map(fav => {
                            const ativo =
                              pastaAtual &&
                              verificarPastaFavorita([fav], pastaAtual.rootId, pastaAtual.relativePath);
                            return (
                              <div
                                key={`sb-fav-${fav.id}`}
                                className={`inline-flex items-center rounded-md border text-[10px] transition ${
                                  ativo
                                    ? 'border-amber-400 bg-amber-50 text-amber-900 dark:border-amber-400/70 dark:bg-amber-950/80 dark:text-amber-100'
                                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-amber-400 dark:border-white/10 dark:bg-slate-900/90 dark:text-slate-300 dark:hover:border-amber-500/40'
                                }`}
                              >
                                <button
                                  type="button"
                                  onClick={() => abrirPasta(fav.rootId, fav.relativePath)}
                                  title={fav.caminhoExibicao}
                                  className="px-1.5 py-0.5 truncate max-w-[130px] hover:text-slate-900 dark:hover:text-white"
                                >
                                  {fav.rotulo}
                                </button>
                                <button
                                  type="button"
                                  onClick={e => toggleFavorito(fav.rootId, fav.relativePath, fav.rotulo, e)}
                                  title={`Retirar "${fav.rotulo}" dos favoritos`}
                                  className="px-1 py-0.5 text-amber-500 hover:text-rose-600 dark:text-amber-400 dark:hover:text-rose-300 border-l border-slate-200 dark:border-white/10"
                                >
                                  <Star className="h-2.5 w-2.5 fill-amber-400" />
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Conteúdo da pasta */}
                  <div className="flex-1 overflow-y-auto p-2">
                    {erroPasta && (
                      <div className="mb-2 flex items-start gap-2 rounded-lg border border-rose-300 bg-rose-50 p-2.5 text-[11px] text-rose-800 dark:border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-200">
                        <span className="flex-1">{erroPasta}</span>
                        {pastaAtual && !resultadosBusca && !listagem && (
                          <button
                            type="button"
                            onClick={() => abrirPasta(pastaAtual.rootId, pastaAtual.relativePath, true)}
                            className="shrink-0 font-semibold text-rose-900 underline hover:text-rose-700 dark:text-rose-100 dark:hover:text-white"
                          >
                            Tentar novamente
                          </button>
                        )}
                      </div>
                    )}

                    {resultadosBusca ? (
                      /* Resultado da pesquisa (pasta atual + subpastas) */
                      <div className="space-y-1">
                        <div className="flex items-center justify-between px-1 pb-1">
                          <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                            {resultadosBusca.files.length} resultado(s) para “{resultadosBusca.termo}”
                          </span>
                          <button
                            type="button"
                            onClick={() => setResultadosBusca(null)}
                            className="text-[10px] font-semibold text-amber-700 dark:text-amber-400 hover:underline"
                          >
                            {pastaAtual ? 'Voltar à pasta' : 'Fechar'}
                          </button>
                        </div>
                        {resultadosBusca.parcial && (
                          <p className="px-1 text-[10px] text-amber-700 dark:text-amber-300/80">Pesquisa parcial (limite de tempo ou de arquivos). Refine o termo.</p>
                        )}
                        {resultadosBusca.ocultados > 0 && (
                          <p className="px-1 text-[10px] text-slate-500">
                            {resultadosBusca.ocultados} resultado(s) em outras pastas foram ocultados.
                          </p>
                        )}
                        {resultadosBusca.files.length === 0 ? (
                          <p className="px-1 py-6 text-center text-[11px] text-slate-500">Nenhum arquivo encontrado nesta pasta.</p>
                        ) : (
                          resultadosBusca.files.map(f => renderArquivo(f, true))
                        )}
                      </div>
                    ) : !pastaAtual ? (
                      /* Visão "Acervo": as pastas oficiais do cartório (VOL1, IMAGENS, DEP e atalhos) */
                      <div className="space-y-1.5">
                        <p className="px-1 pb-0.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500">Selecionar Pasta (VOL1, IMAGENS ou DEP)</p>
                        {RAIZES.map(r => {
                          const isFav = verificarPastaFavorita(pastasFavoritas, r.id, '');
                          return (
                            <div
                              key={r.id}
                              onClick={() => abrirPasta(r.id, '')}
                              role="button"
                              tabIndex={0}
                              onKeyDown={e => e.key === 'Enter' && abrirPasta(r.id, '')}
                              className="group w-full flex items-center gap-2 rounded-xl border border-slate-200 bg-white p-2 text-left transition hover:border-amber-400 hover:bg-amber-50/40 dark:border-white/10 dark:bg-slate-900/60 dark:hover:border-amber-500/40 dark:hover:bg-slate-900 cursor-pointer"
                            >
                              <div className="h-8 w-8 shrink-0 rounded-lg bg-amber-50 text-amber-700 border border-amber-200 dark:border-transparent dark:bg-amber-500/10 dark:text-amber-400 flex flex-col items-center justify-center">
                                <HardDrive className="h-3.5 w-3.5" />
                                <span className="font-mono text-[8px] font-black">{r.sigla}</span>
                              </div>
                              <div className="min-w-0 flex-1">
                                <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">{r.rotulo}</p>
                                <p className="font-mono text-[10px] text-slate-500 dark:text-slate-400 truncate">{r.caminho}</p>
                              </div>
                              <button
                                type="button"
                                onClick={e => toggleFavorito(r.id, '', r.rotuloCurto, e)}
                                title={isFav ? 'Retirar dos favoritos' : 'Colocar nos favoritos'}
                                className={`h-6 w-6 shrink-0 inline-flex items-center justify-center rounded-md border transition ${
                                  isFav
                                    ? 'border-amber-300 bg-amber-50 text-amber-500 dark:border-amber-500/50 dark:bg-amber-950/60 dark:text-amber-400'
                                    : 'border-slate-200 bg-slate-50 text-slate-400 hover:text-amber-600 dark:border-white/10 dark:bg-slate-950 dark:text-slate-500 dark:hover:text-amber-300'
                                }`}
                              >
                                <Star className={`h-3 w-3 ${isFav ? 'fill-amber-400' : ''}`} />
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    ) : carregandoPasta && !listagem ? (
                      <div className="flex flex-col items-center justify-center gap-2 py-10 text-[11px] text-slate-600 dark:text-slate-400">
                        <RefreshCw className="h-5 w-5 animate-spin text-amber-500 dark:text-amber-400" />
                        Abrindo pasta no Connector…
                      </div>
                    ) : listagem ? (
                      <div className="space-y-0.5">
                        {entradasFiltradas.length === 0 && (
                          <p className="px-1 py-6 text-center text-[11px] text-slate-500">
                            {filtro ? 'Nenhum item com esse nome nesta pasta. Pressione Enter para pesquisar nas subpastas.' : 'Pasta vazia.'}
                          </p>
                        )}
                        {entradasFiltradas.slice(0, MAX_ITENS_RENDERIZADOS).map(entrada => {
                          if (entrada.type === 'dir') {
                            const dirFav = verificarPastaFavorita(pastasFavoritas, pastaAtual.rootId, entrada.relativePath);
                            return (
                              <div
                                key={`d:${entrada.relativePath}`}
                                onClick={() => abrirPasta(pastaAtual.rootId, entrada.relativePath)}
                                role="button"
                                tabIndex={0}
                                onKeyDown={e => e.key === 'Enter' && abrirPasta(pastaAtual.rootId, entrada.relativePath)}
                                title={`Abrir pasta ${entrada.name}`}
                                className="group w-full flex items-center gap-2 rounded-lg border border-transparent px-2 py-1.5 text-left text-xs text-slate-800 transition hover:bg-slate-100 hover:border-slate-200 dark:text-slate-200 dark:hover:bg-slate-900 dark:hover:border-slate-700 cursor-pointer"
                              >
                                <Folder className="h-4 w-4 shrink-0 text-amber-500 fill-amber-400/20 dark:text-amber-400" />
                                <span className="truncate flex-1">{entrada.name}</span>
                                <button
                                  type="button"
                                  onClick={e => toggleFavorito(pastaAtual.rootId, entrada.relativePath, entrada.name, e)}
                                  title={dirFav ? `Retirar "${entrada.name}" dos favoritos` : `Favoritar "${entrada.name}"`}
                                  className={`h-6 w-6 shrink-0 inline-flex items-center justify-center rounded border transition ${
                                    dirFav
                                      ? 'border-amber-300 bg-amber-50 text-amber-500 opacity-100 dark:border-amber-500/50 dark:bg-amber-950/60 dark:text-amber-400'
                                      : 'border-transparent text-slate-400 opacity-60 group-hover:opacity-100 hover:text-amber-600 dark:text-slate-500 dark:hover:text-amber-300'
                                  }`}
                                >
                                  <Star className={`h-3 w-3 ${dirFav ? 'fill-amber-400' : ''}`} />
                                </button>
                              </div>
                            );
                          }
                          return renderArquivo(
                            { name: entrada.name, relativePath: entrada.relativePath, rootId: pastaAtual.rootId, size: entrada.size, modifiedAt: entrada.modifiedAt },
                            false,
                          );
                        })}
                        {entradasFiltradas.length > MAX_ITENS_RENDERIZADOS && (
                          <p className="px-1 pt-2 text-center text-[10px] text-slate-500">
                            Exibindo {MAX_ITENS_RENDERIZADOS} de {entradasFiltradas.length.toLocaleString('pt-BR')} itens. Use o filtro para localizar.
                          </p>
                        )}
                      </div>
                    ) : null}
                  </div>

                  {/* Barra de status */}
                  {pastaAtual && listagem && !resultadosBusca && (
                    <div className="border-t border-slate-200 dark:border-white/10 px-3 py-1.5 text-[10px] text-slate-500">
                      {qtdPastas.toLocaleString('pt-BR')} pasta(s) • {qtdArquivos.toLocaleString('pt-BR')} arquivo(s)
                      {listagem.truncated && ` • exibindo os primeiros ${listagem.entries.length.toLocaleString('pt-BR')} de ${listagem.total.toLocaleString('pt-BR')}`}
                    </div>
                  )}
                </div>
              );
            })()}

            {/* ABA 3: METADADOS TÉCNICOS */}
            {sidebarTab === 'metadados' && (
              <div className="flex-1 overflow-y-auto p-2.5 text-[11px] space-y-2 font-mono">
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-2 space-y-1.5 dark:border-slate-800 dark:bg-slate-900/60">
                  <p className="text-amber-700 dark:text-amber-400 font-bold text-[10px] uppercase tracking-wider">Identificação do Acervo</p>
                  <div className="space-y-1 text-slate-700 dark:text-slate-300 text-[11px] break-all">
                    <div><span className="text-slate-500">Serventia:</span> 7º Oficial de Registro de Imóveis de SP</div>
                    <div><span className="text-slate-500">Sessão / Origem:</span> {sessaoRotulo}</div>
                    <div><span className="text-slate-500">Arquivo:</span> {documentoAtivo?.fileName || '-'}</div>
                    <div><span className="text-slate-500">Tamanho:</span> {tamanhoFormatado || '-'}</div>
                    <div><span className="text-slate-500">Caminho completo:</span> {caminhoCanonicoExibicao || '-'}</div>
                  </div>
                </div>

                <div className="rounded-lg border border-slate-200 bg-slate-50 p-2 space-y-1.5 dark:border-slate-800 dark:bg-slate-900/60">
                  <p className="text-amber-700 dark:text-amber-400 font-bold text-[10px] uppercase tracking-wider">Especificações Técnicas</p>
                  <div className="space-y-1 text-slate-700 dark:text-slate-300 text-[11px]">
                    <div><span className="text-slate-500">Formato:</span> {(ext || 'N/D').toUpperCase()}</div>
                    {isKenOrTif ? (
                      <>
                        <div><span className="text-slate-500">Resolução:</span> 151 DPI (Horizontal / Vertical)</div>
                        <div><span className="text-slate-500">Dimensões:</span> 1064 × 1417 Pixels</div>
                        <div><span className="text-slate-500">Tamanho físico:</span> 7,05 × 9,38 Polegadas</div>
                        <div><span className="text-slate-500">Total Fichas:</span> {totalPages} ({Math.ceil(totalPages / 2)} Fichas F/V)</div>
                      </>
                    ) : (
                      <div><span className="text-slate-500">Tamanho do arquivo:</span> {tamanhoFormatado || '-'}</div>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* CANVAS PRINCIPAL DE VISUALIZAÇÃO */}
        <div className="flex-1 flex flex-col overflow-hidden relative">
          {!exploradorAberto && documentoAtivo && !isLoadingDoc && !errorMessage && (
            <div className="min-h-[34px] px-2.5 py-1 bg-slate-50 border-b border-slate-200 dark:bg-[#080D1A] dark:border-white/10 flex flex-wrap items-center gap-2 shrink-0 text-[11px]">
              <div className="relative flex items-center">
                <Search className="pointer-events-none absolute left-2 h-3 w-3 text-slate-400" />
                <input
                  type="text"
                  id="input-destaque-documento"
                  value={termoDestaque}
                  onChange={e => {
                    setTermoDestaque(e.target.value);
                    setIndiceOcorrenciaAtiva(0);
                    setDestaqueVisivel(true);
                  }}
                  placeholder="Destacar no documento…"
                  aria-label="Destacar informação no documento"
                  className="h-6 w-44 sm:w-52 rounded border border-slate-300 bg-white pl-6 pr-6 text-[11px] text-slate-900 placeholder:text-slate-400 dark:border-white/15 dark:bg-slate-900 dark:text-white dark:placeholder:text-slate-500 focus:outline-none focus:ring-1 focus:ring-amber-400"
                />
                {termoDestaque && (
                  <button
                    type="button"
                    onClick={() => {
                      setTermoDestaque('');
                      setIndiceOcorrenciaAtiva(0);
                    }}
                    aria-label="Limpar destaque"
                    className="absolute right-1 rounded p-0.5 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white cursor-pointer"
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </div>

              {isKenOrTif && (
                <>
                  {resumoDestaque.total > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 flex-1 min-w-0">
                      <div className="inline-flex items-center rounded border border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-500/40 dark:bg-amber-950/50 dark:text-amber-200 px-1 py-0.5 gap-0.5 shrink-0">
                        <span className="px-1 font-semibold">
                          {resumoDestaque.total} {resumoDestaque.total === 1 ? 'ocorrência' : 'ocorrências'}
                        </span>
                        <button
                          type="button"
                          onClick={() => irParaOcorrencia(idxOcorrenciaSegura - 1)}
                          className="p-0.5 rounded hover:bg-amber-200/70 text-amber-700 dark:hover:bg-amber-500/20 dark:text-amber-300 cursor-pointer"
                          title="Ocorrência anterior"
                          aria-label="Ocorrência anterior"
                        >
                          <ChevronLeft className="h-3 w-3" />
                        </button>
                        <span className="font-mono text-[10px] px-0.5">
                          {idxOcorrenciaSegura + 1}/{resumoDestaque.total}
                        </span>
                        <button
                          type="button"
                          onClick={() => irParaOcorrencia(idxOcorrenciaSegura + 1)}
                          className="p-0.5 rounded hover:bg-amber-200/70 text-amber-700 dark:hover:bg-amber-500/20 dark:text-amber-300 cursor-pointer"
                          title="Próxima ocorrência"
                          aria-label="Próxima ocorrência"
                        >
                          <ChevronRight className="h-3 w-3" />
                        </button>
                      </div>

                      <div className="flex items-center gap-1 overflow-x-auto max-w-full py-0.5">
                        {resumoDestaque.paginasComOcorrencia.map(pInfo => {
                          const fichaCodigo = getFichaRotulo(pInfo.page - 1).codigo;
                          const ativa = currentPage === pInfo.page;
                          return (
                            <button
                              key={`occ-p-${pInfo.page}`}
                              type="button"
                              onClick={() => irParaPaginaComOcorrencia(pInfo.page)}
                              className={`shrink-0 inline-flex items-center gap-1 rounded border px-1.5 py-0.5 font-mono text-[10px] transition cursor-pointer ${
                                ativa
                                  ? 'border-amber-400 bg-amber-100 text-amber-900 font-bold shadow-xs dark:bg-amber-500/25 dark:text-amber-100 dark:shadow-sm'
                                  : 'border-slate-300 bg-white text-slate-700 hover:border-amber-400 hover:text-amber-800 dark:border-white/15 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-amber-400/50 dark:hover:text-amber-200'
                              }`}
                              title={`Ir para Página ${pInfo.page} (Ficha ${fichaCodigo})`}
                            >
                              <span>Pág. {pInfo.page} ({fichaCodigo})</span>
                              {pInfo.count > 1 && (
                                <span className="text-amber-700 dark:text-amber-300">×{pInfo.count}</span>
                              )}
                            </button>
                          );
                        })}
                      </div>

                      <button
                        type="button"
                        onClick={() => setDestaqueVisivel(v => !v)}
                        className={`ml-auto shrink-0 inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[10px] font-semibold transition cursor-pointer ${
                          destaqueVisivel
                            ? 'border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-200 dark:hover:bg-amber-500/25'
                            : 'border-slate-300 bg-white text-slate-600 hover:text-slate-900 dark:border-white/15 dark:bg-slate-900 dark:text-slate-400 dark:hover:text-white'
                        }`}
                        title={destaqueVisivel ? 'Ocultar marcações na imagem' : 'Mostrar marcações na imagem'}
                      >
                        {destaqueVisivel ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                        <span>Destacar</span>
                      </button>
                    </div>
                  )}

                  {ocrProgresso && (
                    <span className="inline-flex items-center gap-1 text-[10px] text-cyan-700 dark:text-cyan-300/90 font-mono">
                      <Loader2 className="h-3 w-3 animate-spin" />
                      <span>
                        Lendo pág. {Math.min(ocrProgresso.lidas + 1, ocrProgresso.total)}/{ocrProgresso.total}…
                      </span>
                    </span>
                  )}

                  {ocrConcluido && !ocrProgresso && temTermoDestaqueValido && resumoDestaque.total === 0 && (
                    <span className="text-[10px] text-slate-500 dark:text-slate-400">
                      Não encontrado nas {totalPages} página(s).
                    </span>
                  )}
                </>
              )}

              {isDoc && temTermoDestaqueValido && (
                <span className="text-[10px] font-medium text-amber-800 dark:text-amber-200">
                  {htmlDocProcessado.total} {htmlDocProcessado.total === 1 ? 'ocorrência destacada' : 'ocorrências destacadas'} no texto
                </span>
              )}

              {isPdf && temTermoDestaqueValido && (
                <span className="text-[10px] text-slate-500 dark:text-slate-400">
                  Busca enviada ao leitor de PDF (“{termoDestaque.trim()}”) • Use Ctrl+F no leitor se necessário
                </span>
              )}
            </div>
          )}

          {exploradorAberto ? (
            renderExploradorPrincipal()
          ) : isLoadingDoc ? (
            <div className="flex-1 flex flex-col items-center justify-center p-6 bg-slate-100 dark:bg-slate-950">
              <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-xl dark:border-white/10 dark:bg-slate-900/90 dark:shadow-2xl space-y-4">
                <RefreshCw className="h-8 w-8 animate-spin text-amber-500 dark:text-amber-400 mx-auto" />
                <div className="space-y-1">
                  <p className="text-sm text-slate-900 dark:text-slate-200 font-semibold">Carregando documento pelo conector...</p>
                  {arquivoAtivo?.name && (
                    <p className="text-xs text-cyan-700 dark:text-cyan-300 font-mono break-all">{arquivoAtivo.name}</p>
                  )}
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                    {progressoPdf && progressoPdf.total > 0
                      ? `Transferindo via HTTPS seguro • ${formatarTamanho(progressoPdf.recebido)} de ${formatarTamanho(progressoPdf.total)} (${Math.min(100, Math.round((progressoPdf.recebido / progressoPdf.total) * 100))}%)`
                      : 'Processando acervo oficial do 7º RI'}
                  </p>
                </div>

                {progressoPdf && progressoPdf.total > 0 && (
                  <div className="w-full bg-slate-200 dark:bg-slate-800 rounded-full h-2.5 overflow-hidden border border-slate-300 dark:border-white/10">
                    <div
                      className="h-full bg-gradient-to-r from-cyan-500 to-emerald-400 transition-all duration-200"
                      style={{
                        width: `${Math.min(100, Math.max(3, Math.round((progressoPdf.recebido / progressoPdf.total) * 100)))}%`,
                      }}
                    />
                  </div>
                )}

                <div className="pt-1">
                  <button
                    type="button"
                    onClick={cancelarCarregamentoDocumento}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 hover:text-slate-900 dark:border-white/15 dark:bg-slate-800/80 dark:text-slate-300 dark:hover:bg-slate-700 dark:hover:text-white transition cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" />
                    <span>Cancelar carregamento</span>
                  </button>
                </div>
              </div>
            </div>
          ) : errorMessage && !documentoAtivo ? (
            <div className="flex-1 flex flex-col items-center justify-center p-6 text-center space-y-3 bg-slate-100 dark:bg-slate-950">
              <div className="p-3 rounded-full bg-rose-50 border border-rose-300 text-rose-600 dark:bg-rose-950/60 dark:border-rose-500/40 dark:text-rose-400">
                <FileSearch className="h-8 w-8" />
              </div>
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-200">Não foi possível carregar o documento</h3>
              <p className="text-xs text-slate-600 dark:text-slate-400 max-w-md">{errorMessage}</p>
              <button
                type="button"
                onClick={() => arquivoAtivo && abrirDocumento(arquivoAtivo)}
                className="inline-flex items-center gap-2 rounded-lg border border-cyan-300 bg-white px-4 py-1.5 text-xs font-semibold text-cyan-800 hover:bg-cyan-50 dark:border-cyan-500/40 dark:bg-slate-800 dark:text-cyan-300 dark:hover:bg-slate-700 dark:hover:text-white transition shadow-sm"
              >
                <RefreshCw className="h-3.5 w-3.5 text-cyan-600 dark:text-cyan-400" />
                <span>Tentar Novamente</span>
              </button>
            </div>
          ) : isKenOrTif && pages.length > 0 ? (() => {
            const renderDestaquesPagina = (pageNum: number) => {
              if (!destaqueVisivel) return null;
              const caixas = resumoDestaque.porPagina[pageNum] || [];
              if (caixas.length === 0) return null;
              const fichaCodigo = getFichaRotulo(pageNum - 1).codigo;
              return caixas.map(box => {
                const isAtivo = ocorrenciaAtiva?.id === box.id;
                return (
                  <div
                    key={box.id}
                    aria-label={`Destaque na página ${box.page}: ${box.text}`}
                    className={`pointer-events-none absolute rounded-[2px] transition-all ${
                      isAtivo
                        ? 'z-20 bg-yellow-300/45 ring-2 ring-amber-500 shadow-[0_0_12px_rgba(245,158,11,0.85)]'
                        : 'z-10 bg-amber-300/35 ring-1 ring-amber-400/90'
                    }`}
                    style={{
                      left: `${box.x * 100}%`,
                      top: `${box.y * 100}%`,
                      width: `${box.w * 100}%`,
                      height: `${box.h * 100}%`,
                    }}
                  >
                    {isAtivo && (
                      <span
                        className={`absolute left-0 px-1.5 py-0.5 rounded bg-amber-500 text-slate-950 font-sans text-[10px] font-extrabold leading-none whitespace-nowrap shadow-md ${
                          box.y < 0.05 ? 'top-full mt-1' : 'bottom-full mb-1'
                        }`}
                      >
                        Pág. {box.page} ({fichaCodigo})
                      </span>
                    )}
                  </div>
                );
              });
            };

            return (
              /* CASO 1: IMAGEM DIGITALIZADA .KEN / TIFF */
              <div className="flex-1 overflow-auto flex flex-col">
                {modoVisualizacao === 'pagina' ? (
                  <div
                    onMouseDown={handleMouseDown}
                    onMouseMove={handleMouseMove}
                    onMouseUp={handleMouseUp}
                    onMouseLeave={handleMouseUp}
                    onTouchStart={handleTouchStart}
                    onTouchMove={handleTouchMove}
                    onTouchEnd={handleMouseUp}
                    className="flex-1 overflow-auto flex items-center justify-center p-1 sm:p-1.5 bg-slate-100 dark:bg-slate-950 select-none relative"
                    style={{
                      cursor: isPanning ? 'grabbing' : zoom > 100 ? 'grab' : 'default',
                    }}
                  >
                    {/* Dica flutuante para Arrastar */}
                    {zoom > 100 && (
                      <div className="absolute top-3 right-4 z-10 inline-flex items-center gap-1.5 rounded-full border border-slate-700 bg-slate-900/80 backdrop-blur px-2.5 py-1 text-[10px] text-slate-400 pointer-events-none">
                        <Hand className="h-3 w-3 text-cyan-400" />
                        <span>Clique e arraste para mover</span>
                      </div>
                    )}

                    {/* Imagem com Transformações e Sobreposição de Destaques */}
                    {pages[currentPage - 1] ? (
                      <div
                        className="transition-transform duration-100 ease-out"
                        style={{
                          transform: `translate(${panPosition.x}px, ${panPosition.y}px) scale(${zoom / 100}) rotate(${rotation}deg)`,
                          transformOrigin: 'center center',
                        }}
                      >
                        <div className="relative inline-block rounded shadow-2xl border border-slate-700 bg-white overflow-hidden">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={pages[currentPage - 1]}
                            alt={`Ficha ${getFichaRotulo(currentPage - 1).codigo}`}
                            className="block max-w-full max-h-[calc(100dvh-88px)] w-auto h-auto pointer-events-none"
                            style={{
                              filter: modoNegativo ? 'invert(1) contrast(1.3) brightness(1.1)' : 'none',
                            }}
                            draggable={false}
                          />
                          {renderDestaquesPagina(currentPage)}
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-col items-center justify-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                        <Loader2 className="h-6 w-6 animate-spin text-amber-500 dark:text-amber-400" />
                        <span>Carregando imagem da Página {currentPage}…</span>
                      </div>
                    )}
                  </div>
                ) : (
                  /* Exibição Contínua de Todas as Fichas */
                  <div className="flex-1 overflow-y-auto p-2 sm:p-3 space-y-4 max-w-5xl mx-auto w-full">
                    {pages.map((pageSrc, idx) => {
                      const ficha = getFichaRotulo(idx);
                      const pageNum = idx + 1;
                      return (
                        <div
                          key={idx}
                          ref={el => { fichasContainersRef.current[pageNum] = el; }}
                          className="flex flex-col items-center space-y-2 border-b border-slate-800/80 pb-6 last:border-b-0"
                        >
                          <div className="relative inline-block rounded-lg shadow-2xl border border-slate-700 bg-white overflow-hidden">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={pageSrc}
                              alt={ficha.descricao}
                              className={`block max-w-full w-auto h-auto ${
                                modoNegativo ? 'filter invert contrast-125' : ''
                              }`}
                            />
                            {renderDestaquesPagina(pageNum)}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })() : isPdf && documentoAtivo?.pdfDataUrl ? (
            /* CASO 2: VISUALIZADOR PDF INTERATIVO (Safari, Chrome, Edge, Firefox) */
            <div className="flex-1 min-h-0 w-full flex flex-col bg-slate-100 dark:bg-slate-900">
              {isIOSOrIPadOS() && (
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-3 py-1.5 text-[11px] text-slate-700 dark:border-white/10 dark:bg-slate-900 dark:text-slate-300 shrink-0">
                  <span className="flex-1 min-w-0 leading-snug">
                    No iPad/iPhone (Safari), toque em &quot;Abrir PDF completo&quot; para navegar por todas as páginas.
                  </span>
                  <a
                    href={documentoAtivo.pdfDataUrl}
                    target="_blank"
                    rel={documentoAtivo.pdfDataUrl?.startsWith('blob:') ? undefined : 'noopener noreferrer'}
                    className="inline-flex items-center gap-1 rounded-md bg-cyan-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-cyan-500 transition shrink-0"
                  >
                    <ExternalLink className="h-3 w-3 shrink-0" />
                    <span>Abrir PDF completo</span>
                  </a>
                </div>
              )}
              <div className="relative flex-1 min-h-0 w-full bg-white">
                <iframe
                  src={construirUrlIframePdf(documentoAtivo.pdfDataUrl, destaqueVisivel ? termoDestaque : undefined)}
                  className="absolute inset-0 w-full h-full border-0 bg-white"
                  title={documentoAtivo.fileName}
                />
              </div>
            </div>
          ) : isDoc && documentoAtivo ? (
            /* CASO 3: MINUTA WORD (.DOCX / .DOC) EM FOLHA OFICIAL */
            <div className="flex-1 overflow-y-auto p-2 sm:p-4 bg-slate-100 dark:bg-slate-950">
              <div className="mx-auto max-w-4xl rounded-xl border border-slate-300 bg-white text-slate-900 shadow-xl p-4 sm:p-8 min-h-full">
                <div className="text-center border-b border-slate-300 pb-4 mb-6">
                  <div className="flex items-center justify-center gap-2 text-slate-700 mb-1">
                    <Building2 className="h-4 w-4 text-slate-600 shrink-0" />
                    <h4 className="font-serif font-bold text-xs sm:text-sm tracking-wider uppercase text-slate-800">
                      7º Oficial de Registro de Imóveis de São Paulo
                    </h4>
                  </div>
                  <p className="font-sans text-[11px] text-slate-500 break-all">
                    Visualização Local de Minuta • {documentoAtivo.fileName}
                  </p>
                  {arquivoAtivo && (
                    <div className="mt-3 flex items-center justify-center">
                      <button
                        type="button"
                        data-theme-surface="dark-locked"
                        disabled={baixandoOriginal}
                        onClick={() => handleDownload()}
                        className="inline-flex items-center gap-1.5 rounded bg-[#0F3D6E] px-3 py-1.5 font-sans text-xs font-semibold text-white shadow transition hover:bg-[#174E8B] disabled:opacity-60 cursor-pointer"
                      >
                        {baixandoOriginal ? (
                          <>
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            <span>Baixando arquivo...</span>
                          </>
                        ) : (
                          <>
                            <Download className="h-3.5 w-3.5" />
                            <span>Baixar Arquivo Original ({(documentoAtivo.extension || '.DOC').toUpperCase()})</span>
                          </>
                        )}
                      </button>
                    </div>
                  )}
                </div>
                <div
                  className="font-serif text-[14px] sm:text-[16px] leading-relaxed text-slate-900 space-y-4 prose-p:text-justify prose-p:indent-6 sm:prose-p:indent-8 prose-headings:font-sans prose-headings:text-slate-900"
                  dangerouslySetInnerHTML={{
                    __html: htmlDocProcessado.html,
                  }}
                />
              </div>
            </div>
          ) : (
            /* NENHUM ARQUIVO ABERTO: exibe o Explorador de pastas */
            renderExploradorPrincipal()
          )}
        </div>
      </div>
    </div>
  );
}
