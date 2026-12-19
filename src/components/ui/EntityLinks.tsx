'use client';

import React from 'react';
import Link from 'next/link';
import { ExternalLink } from 'lucide-react';
import { LinkMatriculaLv2 } from '@/components/cartorio-virtual/LinkMatriculaLv2';
import {
  construirUrlRastreioProtocolo,
  extrairDigitosEntidade,
} from '@/lib/navigation/entity-links';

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
  const href = construirUrlRastreioProtocolo(protocolo);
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
      onClick={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      title={`Abrir protocolo ${digitos} no Rastreio do Título`}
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
}

export function MatriculaLink({
  numeroMatricula,
  prefixo,
  variante = 'dark',
  className = '',
}: MatriculaLinkProps) {
  return (
    <LinkMatriculaLv2
      numeroMatricula={numeroMatricula}
      prefixo={prefixo}
      variante={variante}
      className={className}
    />
  );
}
