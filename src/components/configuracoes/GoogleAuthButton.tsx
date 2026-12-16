'use client';

import React from 'react';

export function GoogleAuthButton({ label, className }: { label: string; className?: string }) {
  const handleClick = () => {
    window.location.href = '/api/auth/google';
  };

  const isReconnect = label.includes('Reconectar');

  return (
    <button
      type="button"
      onClick={handleClick}
      className={className || `h-9 rounded-lg px-3.5 text-xs font-semibold transition-colors inline-flex items-center gap-2 cursor-pointer ${
        isReconnect
          ? 'border border-slate-800 bg-[#090D17] hover:bg-[#111827] hover:border-slate-700 text-slate-200 hover:text-white'
          : 'border border-sky-500/35 bg-sky-500/15 hover:bg-sky-500/25 text-sky-200 hover:text-white'
      }`}
    >
      {label}
    </button>
  );
}
