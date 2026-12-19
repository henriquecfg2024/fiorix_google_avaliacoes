'use client';

import React from 'react';
import Link from 'next/link';
import { ExternalLink } from 'lucide-react';
import { LinkMatriculaLv2 } from '@/components/cartorio-virtual/LinkMatriculaLv2';
import {
  construirUrlFichaMatricula,
  construirUrlFichaProtocolo,
  extrairDigitosEntidade,
} from '@/lib/navigation/entity-links';
import { trackAdoptionEvent } from '@/lib/telemetry/client-beacon';

export interface ProtocoloLinkProps {
  protocolo: string | number | null | undefined;
  prefixo?: string;
  variante?: 'amber' | 'dark' | 'subtle';
  className?: string;
  showIcon?: boolean;
}

const PROTOCOLO_VARIANTS: Record<NonNullable<ProtocoloLinkProps['variante']>, string> = {
  amber:
    'text-amber-600 dark:text-amber-300 hover:text-amber-500 dark:hover:text-amber-200 hover:underline decoration-amber-400/70 underline-offset-2 font-mono font-semibold transition',
  dark:
    'text-slate-100 hover:text-cyan-300 hover:underline decoration-cyan-400/70 underline-offset-2 font-mono font-bold transition',
  subtle:
    'text-slate-400 hover:text-cyan-300 hover:underline decoration-cyan-400/60 underline-offset-2 font-mono transition',
};

export function ProtocoloLink({
  protocolo,
  prefixo,
  variante = 'amber',
  className = '',
  showIcon = false,
}: ProtocoloLinkProps) {
  const href = construirUrlFichaProtocolo(protocolo);
  const digitos = extrairDigitosEntidade(protocolo);

  if (!href || !digitos) {
    return (
      <span className={className}>
        {prefixo ? `${prefixo}${protocolo ?? ''}` : String(protocolo ?? '—')}
      </span>
    );
  }

  return (
    <Link
      href={href}
      onClick={(e) => {
        e.stopPropagation();
        trackAdoptionEvent('link_protocolo_click');
      }}
      onMouseDown={(e) => e.stopPropagation()}
      title={`Abrir Ficha do Protocolo ${digitos}`}
      className={`inline-flex items-center gap-1 cursor-pointer print:no-underline print:text-slate-950 ${PROTOCOLO_VARIANTS[variante]} ${className}`}
    >
      {prefixo ? <span>{prefixo}</span> : null}
      <span>{digitos}</span>
      {showIcon ? <ExternalLink className="h-3 w-3 opacity-60 shrink-0 print:hidden" /> : null}
    </Link>
  );
}

export interface MatriculaLinkProps {
  numeroMatricula: string | number;
  prefixo?: string;
  variante?: 'dark' | 'papel' | 'badge';
  className?: string;
  destino?: 'lv2' | 'ficha';
}

export function FichaMatriculaLink({
  numeroMatricula,
  prefixo,
  variante = 'dark',
  className = '',
}: Omit<MatriculaLinkProps, 'destino'>) {
  const href = construirUrlFichaMatricula(numeroMatricula);
  const digitos = extrairDigitosEntidade(numeroMatricula);

  if (!href || !digitos) {
    return (
      <span className={className}>
        {prefixo ? `${prefixo}${numeroMatricula ?? ''}` : String(numeroMatricula ?? '—')}
      </span>
    );
  }

  const estiloVariante =
    variante === 'papel'
      ? 'text-[#0B4F8A] hover:text-[#0284C7] underline decoration-[#0B4F8A]/65 underline-offset-2 font-bold print:text-[#111827] print:no-underline'
      : variante === 'badge'
      ? 'px-1.5 py-0.5 rounded bg-cyan-950/80 hover:bg-cyan-900/90 border border-cyan-400/50 text-[10px] font-mono font-extrabold text-cyan-200 hover:text-white underline decoration-cyan-400/70 underline-offset-2 transition'
      : 'text-cyan-300 hover:text-cyan-100 underline decoration-cyan-400/70 hover:decoration-cyan-200 decoration-1 underline-offset-2 font-mono font-extrabold transition';

  return (
    <Link
      href={href}
      onClick={(e) => {
        e.stopPropagation();
        trackAdoptionEvent('link_matricula_click');
      }}
      onMouseDown={(e) => e.stopPropagation()}
      title={`Abrir Ficha da Matrícula nº ${digitos}`}
      className={`cursor-pointer inline-flex items-baseline gap-0.5 ${estiloVariante} ${className}`}
    >
      {prefixo ? <span>{prefixo}</span> : null}
      <span>{digitos}</span>
    </Link>
  );
}

export function MatriculaLink({
  numeroMatricula,
  prefixo,
  variante = 'dark',
  className = '',
  destino = 'lv2',
}: MatriculaLinkProps) {
  if (destino === 'ficha') {
    return (
      <FichaMatriculaLink
        numeroMatricula={numeroMatricula}
        prefixo={prefixo}
        variante={variante}
        className={className}
      />
    );
  }
  return (
    <LinkMatriculaLv2
      numeroMatricula={numeroMatricula}
      prefixo={prefixo}
      variante={variante}
      className={className}
    />
  );
}
