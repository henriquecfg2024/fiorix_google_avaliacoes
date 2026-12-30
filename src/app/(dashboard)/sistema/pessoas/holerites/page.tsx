import { Suspense } from "react";
import { PainelRHClient } from "@/components/sistema/PainelRHClient";
import { loadPainelRHData } from "@/lib/rh/loadPainelRHData";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Holerites | Recursos Humanos | FIORIX",
};

export default async function RHHoleritesPage() {
  const { userRole, userName, initialStats, allowedTabs, canAtivacaoAcesso, canMeuEspaco } =
    await loadPainelRHData({ skipComunicados: true });

  return (
    <Suspense fallback={null}>
      <PainelRHClient
        fixedTab="holerites"
        userRole={userRole}
        userName={userName}
        initialComunicados={[]}
        initialStats={initialStats}
        allowedTabs={allowedTabs}
        canAtivacaoAcesso={canAtivacaoAcesso}
        canMeuEspaco={canMeuEspaco}
      />
    </Suspense>
  );
}
