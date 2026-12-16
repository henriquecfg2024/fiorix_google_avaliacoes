'use client';

import React, { useState } from 'react';
import { updatePassword } from '@/app/actions/auth';

export function PasswordForm() {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [message, setMessage] = useState<{ type: 'error' | 'success'; text: string } | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setMessage(null);

    const formData = new FormData();
    formData.append('currentPassword', currentPassword);
    formData.append('newPassword', newPassword);

    try {
      const res = await updatePassword(formData);
      if (res?.error) {
        setMessage({ type: 'error', text: res.error });
      } else {
        setMessage({ type: 'success', text: 'Senha alterada com sucesso!' });
        setCurrentPassword('');
        setNewPassword('');
      }
    } catch {
      setMessage({ type: 'error', text: 'Erro ao alterar a senha.' });
    } finally {
      setLoading(false);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="grid grid-cols-1 gap-3 md:grid-cols-[1fr_1fr_auto] md:items-end"
    >
      {message && (
        <div
          className={`md:col-span-3 rounded-lg border px-3.5 py-2.5 text-xs font-medium ${
            message.type === 'error'
              ? 'border-rose-500/35 bg-rose-500/10 text-rose-200'
              : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
          }`}
        >
          {message.text}
        </div>
      )}

      <div>
        <label className="mb-1.5 block text-[10px] font-semibold uppercase tracking-wider text-slate-400">
          Senha Atual *
        </label>
        <input
          type="password"
          value={currentPassword}
          onChange={(e) => setCurrentPassword(e.target.value)}
          required
          placeholder="••••••••"
          className="h-10 w-full rounded-lg border border-slate-800 bg-[#090D17] px-3.5 text-xs text-slate-100 outline-none placeholder:text-slate-500 focus:border-sky-500 focus:ring-1 focus:ring-sky-500/30 transition-colors"
        />
      </div>

      <div>
        <label className="mb-1.5 block text-[10px] font-semibold uppercase tracking-wider text-slate-400">
          Nova Senha *
        </label>
        <input
          type="password"
          value={newPassword}
          onChange={(e) => setNewPassword(e.target.value)}
          required
          placeholder="No mínimo 6 caracteres"
          className="h-10 w-full rounded-lg border border-slate-800 bg-[#090D17] px-3.5 text-xs text-slate-100 outline-none placeholder:text-slate-500 focus:border-sky-500 focus:ring-1 focus:ring-sky-500/30 transition-colors"
        />
      </div>

      <button
        type="submit"
        disabled={loading}
        className="h-10 rounded-lg border border-sky-500/35 bg-sky-500/15 hover:bg-sky-500/25 px-4 text-xs font-semibold text-sky-200 hover:text-white transition-colors disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
      >
        {loading ? 'Salvando...' : 'Salvar Nova Senha'}
      </button>
    </form>
  );
}
