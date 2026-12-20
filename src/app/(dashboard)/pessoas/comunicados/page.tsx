import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { supabaseAdmin } from "@/lib/supabase";
import { ComunicadosClient } from "@/components/comunicados/ComunicadosClient";
import { PessoasRepository } from "@/lib/pessoas/repository";
import { parseValidTab } from "@/lib/navigation/url-sync";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Comunicados Internos | FIORIX Gestão de Qualidade",
};

interface PageProps {
  searchParams?:
    | Promise<Record<string, string | string[] | undefined>>
    | Record<string, string | string[] | undefined>;
}

export default async function ComunicadosPage({ searchParams }: PageProps) {
  let userRole = "USER";
  let userName = "Colaborador";
  let userId = "";
  let initialComunicados: React.ComponentProps<typeof ComunicadosClient>["initialComunicados"] = [];

  try {
    const session = await auth();
    if (session?.user) {
      userRole = session.user.role || "USER";
      userName = session.user.name || "Colaborador";
      userId = session.user.id || "";
      let tenantId: string | undefined = session.user.tenantId;

      if (!tenantId && userId) {
        const u = await prisma.user.findUnique({
          where: { id: userId },
          select: { tenantId: true },
        });
        tenantId = u?.tenantId || undefined;
      }

      if (tenantId && userId) {
        const dbComunicados = await PessoasRepository.getComunicados(tenantId, userId, userRole);
        initialComunicados = await Promise.all(
          dbComunicados.map(async (c) => {
            const anexosComUrl = await Promise.all(
              (c.anexos || []).map(async (a) => {
                let url = `/api/comunicados/anexo/${a.id}`;
                try {
                  if (a.storagePath) {
                    const { data } = await supabaseAdmin.storage
                      .from("fiorix-comunicados-anexos")
                      .createSignedUrl(a.storagePath, 3600);
                    if (data?.signedUrl) {
                      url = data.signedUrl;
                    }
                  }
                } catch (err) {
                  console.warn("[ComunicadosPage] Falha ao pré-gerar signedUrl:", err);
                }
                return {
                  id: a.id,
                  nomeOriginal: a.nomeOriginal,
                  tamanhoBytes: a.tamanhoBytes,
                  hashSha256: a.hashSha256,
                  storagePath: a.storagePath,
                  url,
                };
              })
            );

            return {
              id: c.id,
              titulo: c.titulo,
              conteudo: c.conteudo,
              conteudoHash: c.conteudoHash,
              prioridade: c.prioridade,
              versao: c.versao ?? 1,
              dataPublicacao: c.dataPublicacao ? new Date(c.dataPublicacao).toISOString() : new Date().toISOString(),
              dataExpiracao: c.dataExpiracao ? new Date(c.dataExpiracao).toISOString() : null,
              exigeCiencia: c.exigeCiencia ?? true,
              visualizado: Boolean(c.ciencias && c.ciencias.length > 0),
              autorNome: (c as typeof c & { autor?: { name?: string | null } }).autor?.name || "RH",
              anexos: anexosComUrl,
              ciencias: (c.ciencias || []).map((ci) => ({
                id: ci.id,
                dataCiencia: ci.dataCiencia ? new Date(ci.dataCiencia).toISOString() : new Date().toISOString(),
                comprovanteHash: ci.comprovanteHash || "",
              })),
            };
          })
        );
      }
    }
  } catch (err) {
    console.error("Auth or data error in ComunicadosPage:", err);
  }

  const sp = searchParams ? await Promise.resolve(searchParams) : {};
  const initialTab = parseValidTab(sp.tab, ["pendentes", "todos"] as const, "pendentes");
  const rawId = Array.isArray(sp.id) ? sp.id[0] : sp.id;
  const initialComunicadoId = rawId?.trim() || undefined;

  return (
    <ComunicadosClient
      userRole={userRole}
      userName={userName}
      initialComunicados={initialComunicados}
      initialTab={initialTab}
      initialComunicadoId={initialComunicadoId}
    />
  );
}
