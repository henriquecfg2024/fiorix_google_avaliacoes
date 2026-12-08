'use client';

import { useEffect, useMemo, useRef } from 'react';
import { Download, Printer, X } from 'lucide-react';
import type { MapaRegistralExportacaoDTO } from '@/lib/mapa-registral/types';
import {
  buildNomeArquivoComprovanteMapaPdf,
  gerarPdfComprovanteMapaRegistral,
} from './mapa-registral-comprovante-pdf';
import {
  gerarHtmlComprovanteMapaRegistral,
  imprimirHtmlA4,
  triggerDownloadBlob,
} from './mapa-registral-ui-helpers';

interface ComprovanteMapaRegistralModalProps {
  exportacao: MapaRegistralExportacaoDTO | null;
  onClose: () => void;
}

export function ComprovanteMapaRegistralModal({
  exportacao,
  onClose,
}: ComprovanteMapaRegistralModalProps) {
  const printCleanupRef = useRef<(() => void) | null>(null);

  const html = useMemo(() => {
    if (!exportacao) return null;
    return gerarHtmlComprovanteMapaRegistral(exportacao);
  }, [exportacao]);

  useEffect(() => {
    return () => {
      printCleanupRef.current?.();
      printCleanupRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!html) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [html, onClose]);

  if (!exportacao || !html) return null;

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Comprovante Mapa Registral ITN 003"
    >
      <button
        type="button"
        aria-label="Fechar visualização do comprovante"
        onClick={onClose}
        className="fixed inset-0 bg-black/80 backdrop-blur-sm cursor-default"
      />
      <div className="relative z-10 w-full max-w-[920px] rounded-2xl border border-white/15 bg-[#0D1322] text-white shadow-2xl overflow-hidden flex flex-col">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-5 py-3.5">
          <div className="min-w-0 space-y-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-bold text-white">
                Comprovante Oficial — ITN 003 v1.3.0
              </h2>
              <span
                className={`rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${
                  exportacao.validadoOnr
                    ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-200'
                    : 'border-amber-500/35 bg-amber-500/10 text-amber-200'
                }`}
              >
                {exportacao.validadoOnr
                  ? 'Validador ONR v1.3.0: 0 erros'
                  : `Rascunho (${exportacao.errosOnrCount} erro(s))`}
              </span>
            </div>
            <p className="text-[11px] text-slate-400 font-mono truncate">
              {exportacao.nomeArquivoJson}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                const bytes = gerarPdfComprovanteMapaRegistral(exportacao);
                const copy = new Uint8Array(bytes.byteLength);
                copy.set(bytes);
                triggerDownloadBlob(
                  new Blob([copy.buffer], { type: 'application/pdf' }),
                  buildNomeArquivoComprovanteMapaPdf(exportacao),
                  'application/pdf',
                );
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-400/45 bg-cyan-600/20 px-3.5 py-2 text-xs font-semibold text-cyan-100 hover:bg-cyan-600/35"
            >
              <Download className="h-3.5 w-3.5" />
              Baixar PDF
            </button>
            <button
              type="button"
              onClick={() => {
                printCleanupRef.current?.();
                printCleanupRef.current = imprimirHtmlA4(html);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/50 bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-500"
            >
              <Printer className="h-3.5 w-3.5" />
              Imprimir / Salvar PDF
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-white/10 p-2 text-slate-300 hover:bg-white/10"
              aria-label="Fechar"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
        <div className="bg-slate-200 p-4 max-h-[75vh] overflow-y-auto">
          <iframe
            title="Prévia A4 Comprovante Mapa Registral"
            srcDoc={html}
            className="w-full h-[640px] bg-white rounded-lg shadow border border-slate-300"
          />
        </div>
      </div>
    </div>
  );
}
