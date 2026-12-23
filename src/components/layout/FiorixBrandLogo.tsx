'use client';

import React from 'react';
import { FiorixLogoIcon } from './FiorixLogoIcon';

export interface FiorixBrandLogoProps {
  variant?: 'auto' | 'light' | 'dark';
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZE_CLASSES: Record<
  NonNullable<FiorixBrandLogoProps['size']>,
  { icon: string; title: string; subtitle: string; gap: string }
> = {
  sm: {
    icon: 'w-7 h-7',
    title: 'text-[15px]',
    subtitle: 'text-[9.5px]',
    gap: 'gap-2',
  },
  md: {
    icon: 'w-8 h-8',
    title: 'text-[18px]',
    subtitle: 'text-[10.5px]',
    gap: 'gap-2.5',
  },
  lg: {
    icon: 'w-13 h-13',
    title: 'text-[28px]',
    subtitle: 'text-[14px]',
    gap: 'gap-3.5',
  },
};

const VARIANT_CLASSES: Record<
  NonNullable<FiorixBrandLogoProps['variant']>,
  { title: string; subLead: string; subAccent: string }
> = {
  auto: {
    title: 'text-slate-900 dark:text-slate-50',
    subLead: 'text-slate-600 dark:text-slate-300',
    subAccent: 'text-emerald-700 dark:text-emerald-400',
  },
  light: {
    title: 'text-slate-900',
    subLead: 'text-slate-600',
    subAccent: 'text-emerald-700',
  },
  dark: {
    title: 'text-slate-50',
    subLead: 'text-slate-300',
    subAccent: 'text-emerald-400',
  },
};

export function FiorixBrandLogo({
  variant = 'auto',
  size = 'md',
  className = '',
}: FiorixBrandLogoProps) {
  const s = SIZE_CLASSES[size];
  const v = VARIANT_CLASSES[variant];

  return (
    <span
      role="img"
      aria-label="FIORIX Gestão de Qualidade"
      data-theme-surface={variant === 'dark' ? 'dark-locked' : undefined}
      className={`inline-flex items-center select-none shrink-0 ${s.gap} ${className}`}
    >
      <FiorixLogoIcon className={s.icon} />
      <span className="flex flex-col leading-none">
        <span className={`font-black tracking-[0.06em] leading-none ${s.title} ${v.title}`}>
          FIORIX
        </span>
        <span
          className={`font-medium tracking-[0.01em] leading-tight mt-0.5 whitespace-nowrap ${s.subtitle} ${v.subLead}`}
        >
          Gestão <span className={`font-semibold ${v.subAccent}`}>de Qualidade</span>
        </span>
      </span>
    </span>
  );
}
