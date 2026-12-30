'use client';

import React, { useState } from 'react';
import { isValidCPF, formatCPF } from '@/lib/cpf-validator';
import { CheckCircle2, AlertTriangle } from 'lucide-react';

interface CpfInputWithValidationProps {
  name?: string;
  required?: boolean;
  defaultValue?: string;
  className?: string;
}

export function CpfInputWithValidation({
  name = 'cpf',
  required = false,
  defaultValue = '',
  className = '',
}: CpfInputWithValidationProps) {
  const [value, setValue] = useState(defaultValue ? formatCPF(defaultValue) : '');

  const cleanDigits = value.replace(/\D/g, '');
  const isComplete = cleanDigits.length === 11;
  const isPartial = cleanDigits.length > 0 && cleanDigits.length < 11;
  const valid = isComplete ? isValidCPF(cleanDigits) : false;

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    const formatted = formatCPF(raw);
    setValue(formatted);

    // Permite deixar em branco quando opcional; bloqueia CPF incompleto ou inválido
    const digits = formatted.replace(/\D/g, '');
    if (digits.length === 0) {
      e.target.setCustomValidity('');
    } else if (digits.length < 11) {
      e.target.setCustomValidity('Informe os 11 dígitos do CPF ou deixe o campo em branco.');
    } else if (!isValidCPF(digits)) {
      e.target.setCustomValidity('CPF inválido. Verifique os dígitos informados.');
    } else {
      e.target.setCustomValidity('');
    }
  };

  return (
    <div className="space-y-1">
      <div className="relative">
        <input
          type="text"
          name={name}
          id={name}
          required={required}
          value={value}
          onChange={handleChange}
          maxLength={14}
          placeholder={required ? '000.000.000-00' : 'Opcional (000.000.000-00)'}
          className={`w-full h-10 rounded-md px-3 text-xs border transition-colors font-mono ${
            isComplete
              ? valid
                ? 'border-emerald-400 bg-emerald-50 text-emerald-900 dark:border-emerald-500/60 dark:bg-emerald-500/[0.04] dark:text-emerald-300 focus:border-emerald-500 dark:focus:border-emerald-400'
                : 'border-rose-400 bg-rose-50 text-rose-900 dark:border-rose-500/60 dark:bg-rose-500/[0.04] dark:text-rose-300 focus:border-rose-500 dark:focus:border-rose-400'
              : isPartial
                ? 'border-amber-400 bg-amber-50 text-amber-900 dark:border-amber-500/60 dark:bg-amber-500/[0.04] dark:text-amber-200 focus:border-amber-500 dark:focus:border-amber-400'
                : 'border-slate-300 bg-white text-slate-900 placeholder:text-slate-400 dark:border-white/12 dark:bg-white/[0.04] dark:text-white dark:placeholder:text-white/30 focus:border-amber-500 dark:focus:border-amber-400/50'
          } ${className}`}
        />
        {isComplete && (
          <div className="absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none">
            {valid ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400" />
            )}
          </div>
        )}
      </div>
      {isComplete && (
        <p className={`text-[10px] font-medium flex items-center gap-1 ${valid ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'}`}>
          {valid ? '✓ CPF Válido (Receita Federal)' : '✗ CPF Inválido (dígitos verificadores incorretos)'}
        </p>
      )}
      {isPartial && (
        <p className="text-[10px] font-medium text-amber-700 dark:text-amber-300/90">
          Complete os 11 dígitos ou apague para cadastrar sem CPF
        </p>
      )}
    </div>
  );
}
