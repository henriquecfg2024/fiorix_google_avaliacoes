import Link from 'next/link';
import { FileText, Eye, Archive, Clock, FolderArchive, Search } from 'lucide-react';
import { requireAuth } from '@/lib/auth-helpers';
import { isNavPermissionsFeatureEnabled, isRouteAllowedForUser } from '@/lib/nav-permissions/service';

export type AbaGestaoDocumentalId = 'manifestacoes' | 'pesquisa' | 'visualizador' | 'historico' | 'conferencia' | 'arquivo';

export interface AbaGestaoDocumentalLink {
  id: AbaGestaoDocumentalId;
  href: string;
  rotulo: string;
}

const ABAS: { id: AbaGestaoDocumentalId; href: string; rotulo: string; Icone: typeof FileText }[] = [
  { id: 'manifestacoes', href: '/gestao-documental', rotulo: 'MANIFESTAÇÕES', Icone: FileText },
  { id: 'pesquisa', href: '/gestao-documental/pesquisa', rotulo: 'PESQUISA REGISTRAL', Icone: Search },
  { id: 'visualizador', href: '/gestao-documental/visualizador', rotulo: 'VISUALIZADOR', Icone: Eye },
  { id: 'conferencia', href: '/gestao-documental/conferencia', rotulo: 'EM CONFERÊNCIA', Icone: Clock },
  { id: 'arquivo', href: '/gestao-documental/arquivo', rotulo: 'ARQUIVO', Icone: FolderArchive },
  { id: 'historico', href: '/gestao-documental/historico', rotulo: 'ANDAMENTOS', Icone: Archive },
];

const ICONE_POR_ABA = new Map<AbaGestaoDocumentalId, typeof FileText>(
  ABAS.map((aba) => [aba.id, aba.Icone]),
);

/** Lista as abas autorizadas da Gestão Documental como objetos serializáveis para componentes Client. */
export async function listarAbasGestaoDocumentalVisiveis(
  ativa: AbaGestaoDocumentalId,
): Promise<AbaGestaoDocumentalLink[]> {
  let podeManifestacoes = true;
  let podePesquisa = true;
  let podeVisualizador = true;
  let podeHistorico = true;
  let podeConferencia = true;
  let podeArquivo = true;

  try {
    const user = await requireAuth();
    if (isNavPermissionsFeatureEnabled()) {
      const [allowManif, allowPesq, allowVis, allowHist, allowConf, allowArq] = await Promise.all([
        isRouteAllowedForUser('/gestao-documental', user),
        isRouteAllowedForUser('/gestao-documental/pesquisa', user),
        isRouteAllowedForUser('/gestao-documental/visualizador', user),
        isRouteAllowedForUser('/gestao-documental/historico', user),
        isRouteAllowedForUser('/gestao-documental/conferencia', user),
        isRouteAllowedForUser('/gestao-documental/arquivo', user),
      ]);
      podeManifestacoes = allowManif;
      podePesquisa = allowPesq || allowManif;
      podeVisualizador = allowVis;
      podeHistorico = allowHist;
      podeConferencia = allowConf || allowManif;
      podeArquivo = allowArq || allowManif || allowHist;
    }
  } catch {
    // Em caso de falha na sessão, exibe apenas a aba ativa
  }

  return ABAS.filter((aba) => {
    if (aba.id === ativa) return true;
    if (aba.id === 'manifestacoes') return podeManifestacoes;
    if (aba.id === 'pesquisa') return podePesquisa;
    if (aba.id === 'visualizador') return podeVisualizador;
    if (aba.id === 'historico') return podeHistorico;
    if (aba.id === 'conferencia') return podeConferencia;
    if (aba.id === 'arquivo') return podeArquivo;
    return true;
  }).map(({ id, href, rotulo }) => ({ id, href, rotulo }));
}

/** Alternador de submenus da Gestão Documental (MANIFESTAÇÕES / VISUALIZADOR / EM CONFERÊNCIA / ARQUIVO / ANDAMENTOS). */
export async function GestaoDocumentalAbas({ ativa }: { ativa: AbaGestaoDocumentalId }) {
  const abasVisiveis = await listarAbasGestaoDocumentalVisiveis(ativa);

  if (abasVisiveis.length <= 1) {
    return null;
  }

  return (
    <nav aria-label="Submenus da Gestão Documental" className="flex items-center rounded-lg border border-slate-200 bg-white p-0.5 text-xs font-semibold dark:border-white/15 dark:bg-slate-900/80">
      {abasVisiveis.map(({ id, href, rotulo }) => {
        const Icone = ICONE_POR_ABA.get(id) ?? FileText;
        return (
          <Link
            key={id}
            href={href}
            aria-current={ativa === id ? 'page' : undefined}
            className={
              ativa === id
                ? 'flex items-center gap-1.5 px-3 py-1 bg-cyan-600 text-white shadow-sm transition rounded-md font-bold dark:bg-cyan-600/90'
                : 'flex items-center gap-1.5 px-3 py-1 text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition rounded-md dark:text-slate-400 dark:hover:bg-white/5 dark:hover:text-white'
            }
          >
            <Icone className="h-3.5 w-3.5" />
            <span>{rotulo}</span>
          </Link>
        );
      })}
    </nav>
  );
}
