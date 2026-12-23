import type { Metadata } from 'next';
import type { AuthenticatedUser } from '@/lib/auth-helpers';
import { requireDocumentAccess, DocumentAccessError } from '@/lib/documental/access';
import { getAllowedNavItemsForUser } from '@/lib/nav-permissions/service';
import { isAcessoExclusivoVisualizador } from '@/lib/documental/visualizadorHelpers';
import { VisualizadorJanela } from '@/components/documental/VisualizadorJanela';
import { VisualizadorDedicado } from '@/components/documental/VisualizadorDedicado';
import { GestaoDocumentalCabecalho, listarAbasGestaoDocumentalVisiveis } from '@/components/documental/GestaoDocumentalAbas';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Visualizador de Documentos — FIORIX',
  description: 'Visualizador oficial de imagens, matrículas e processos do acervo.',
};

export default async function VisualizadorPage({
  searchParams,
}: {
  searchParams:
    | Promise<{ id?: string; matricula?: string; sessao?: string; janela?: string; q?: string; pagina?: string }>
    | { id?: string; matricula?: string; sessao?: string; janela?: string; q?: string; pagina?: string };
}) {
  const sp = searchParams ? await Promise.resolve(searchParams) : {};
  const janelaId = sp?.id?.trim();
  const initialMatricula = sp?.matricula?.trim() || '';
  const initialSessao = sp?.sessao?.trim() || '';
  const modoJanelaSeparada = sp?.janela === '1';
  const initialTermoDestaque = sp?.q?.trim() || '';
  const paginaParsed = sp?.pagina ? Number.parseInt(sp.pagina, 10) : NaN;
  const initialPagina = Number.isFinite(paginaParsed) && paginaParsed > 1 ? paginaParsed : undefined;

  let user: AuthenticatedUser;
  try {
    user = await requireDocumentAccess(janelaId ? undefined : '/gestao-documental/visualizador');
  } catch (error) {
    if (!(error instanceof DocumentAccessError)) throw error;
    return (
      <main className="p-8 text-slate-900 bg-slate-50 dark:text-white dark:bg-[#070A12] min-h-screen">
        <h1 className="text-xl font-bold text-cyan-700 dark:text-cyan-400">Visualizador de Documentos</h1>
        <p className="mt-3 text-sm text-slate-600 dark:text-slate-300">{error.message}</p>
      </main>
    );
  }

  if (janelaId) {
    return <VisualizadorJanela id={janelaId} />;
  }

  const [abasNavegacao, navPerms] = await Promise.all([
    listarAbasGestaoDocumentalVisiveis('visualizador'),
    getAllowedNavItemsForUser(user),
  ]);
  const acessoExclusivoVisualizador = isAcessoExclusivoVisualizador({
    navPermissionsEnabled: navPerms.enabled,
    userRole: user.role,
    allowedItemIds: navPerms.allowedItemIds,
  });
  const usuarioAtual = {
    nome: user.name || 'Usuário',
    email: user.email || '',
    role: String(user.role || 'USER'),
  };

  const exibirBarraAbasTopo = !modoJanelaSeparada && !acessoExclusivoVisualizador;

  return (
    <div className="h-full w-full bg-slate-50 text-slate-900 dark:bg-[#070A12] dark:text-white overflow-hidden flex flex-col font-sans">
      {exibirBarraAbasTopo ? (
        <GestaoDocumentalCabecalho
          ativa="visualizador"
          sectionLabel="GESTÃO DOCUMENTAL"
          tituloAtual="VISUALIZADOR"
          srTitle="Visualizador de Documentos"
          compacto
        />
      ) : (
        <h1 className="sr-only">Visualizador de Documentos</h1>
      )}
      <div className="flex-1 min-h-0 overflow-hidden">
        <VisualizadorDedicado
          initialMatricula={initialMatricula}
          initialSessao={initialSessao}
          modoJanelaSeparada={modoJanelaSeparada}
          initialTermoDestaque={initialTermoDestaque}
          initialPagina={initialPagina}
          abasNavegacao={abasNavegacao}
          acessoExclusivoVisualizador={acessoExclusivoVisualizador}
          exibirBarraAbasTopo={exibirBarraAbasTopo}
          usuarioAtual={usuarioAtual}
        />
      </div>
    </div>
  );
}
