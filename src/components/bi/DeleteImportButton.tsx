"use client";

import { useState } from "react";
import { Trash2, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { deleteImportRecord } from "@/app/(dashboard)/bi/importacoes/actions";
import { Button } from "@/components/ui/button";
import type { UnifiedImportRecord } from "@/lib/import-history";

export function DeleteImportButton({ id, source }: { id: string; source: UnifiedImportRecord["source"] }) {
  const [isDeleting, setIsDeleting] = useState(false);

  const handleDelete = async () => {
    if (!confirm("Tem certeza que deseja excluir esta importação? Todos os dados associados serão apagados permanentemente.")) {
      return;
    }

    setIsDeleting(true);
    
    try {
      const res = await deleteImportRecord(id, source);
      
      if (res.error) {
        toast.error(`Erro ao excluir: ${res.error}`);
      } else {
        toast.success("Importação excluída com sucesso.");
      }
    } catch (err: unknown) {
      toast.error(`Erro inesperado: ${err instanceof Error ? err.message : 'Erro desconhecido.'}`);
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <Button 
      variant="ghost" 
      size="icon" 
      className="h-8 w-8 text-slate-500 hover:text-rose-300 hover:bg-rose-500/12 transition-colors cursor-pointer"
      onClick={handleDelete}
      disabled={isDeleting}
      title="Excluir Importação"
    >
      {isDeleting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
    </Button>
  );
}
