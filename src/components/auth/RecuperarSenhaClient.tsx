'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { AlertTriangle, CheckCircle2, KeyRound, Loader2 } from 'lucide-react';

interface ResetTokenInfo {
  colaboradorNome: string;
  emailMascarado: string;
  serventiaNome: string;
  exigeCpf: boolean;
  expiraEm: string | null;
}

export function RecuperarSenhaClient({ token }: { token: string }) {
  const [carregando, setCarregando] = useState(true);
  const [info, setInfo] = useState<ResetTokenInfo | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [cpf, setCpf] = useState('');
  const [novaSenha, setNovaSenha] = useState('');
  const [confirmarSenha, setConfirmarSenha] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [concluido, setConcluido] = useState(false);

  useEffect(() => {
    let active = true;
    async function validar() {
      if (!token || token.trim().length < 20) {
        if (active) {
          setErro('Link de recuperação inválido.');
          setCarregando(false);
        }
        return;
      }
      try {
        const res = await fetch(`/api/auth/recuperar-senha?token=${encodeURIComponent(token)}`, {
          cache: 'no-store',
        });
        const body = await res.json().catch(() => null);
        if (!active) return;
        if (!res.ok || !body?.ok) {
          setErro(body?.error || 'Link de recuperação inválido ou expirado.');
        } else {
          setInfo(body as ResetTokenInfo);
        }
      } catch {
        if (active) setErro('Erro ao validar o link de recuperação.');
      } finally {
        if (active) setCarregando(false);
      }
    }
    void validar();
    return () => {
      active = false;
    };
  }, [token]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (enviando) return;
    setErro(null);
    setEnviando(true);
    try {
      const res = await fetch('/api/auth/recuperar-senha', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token,
          cpfConfirmacao: info?.exigeCpf ? cpf.trim() : undefined,
          novaSenha,
          confirmarSenha,
        }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok || !body?.ok) {
        setErro(body?.error || 'Não foi possível redefinir a senha.');
        return;
      }
      setConcluido(true);
    } catch {
      setErro('Erro de rede ao redefinir senha.');
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-100 p-4 dark:bg-[#070A12]">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-white/10 dark:bg-[#0F172A]">
        <div className="mb-4 flex items-center gap-2.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-600 text-white">
            <KeyRound className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-base font-bold text-slate-900 dark:text-white">
              Redefinir Senha · FIORIX
            </h1>
            {info && (
              <p className="text-xs text-slate-500 dark:text-slate-400">{info.serventiaNome}</p>
            )}
          </div>
        </div>

        {carregando ? (
          <div className="flex items-center justify-center gap-2 py-10 text-xs text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" />
            Validando link de segurança...
          </div>
        ) : concluido ? (
          <div className="space-y-4">
            <div className="flex items-start gap-2 rounded-xl border border-emerald-300 bg-emerald-50 p-4 text-xs text-emerald-900 dark:border-emerald-500/35 dark:bg-emerald-500/15 dark:text-emerald-200">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              <div>
                <strong>Senha redefinida com sucesso!</strong>
                <p className="mt-1">
                  Por segurança, todas as sessões anteriores foram encerradas e seu 2FA (TOTP) foi
                  preservado. Faça login com a nova senha.
                </p>
              </div>
            </div>
            <Link
              href="/login"
              className="block w-full rounded-xl bg-indigo-600 py-2.5 text-center text-xs font-semibold text-white hover:bg-indigo-700"
            >
              Ir para o Login
            </Link>
          </div>
        ) : info ? (
          <form onSubmit={handleSubmit} className="space-y-3.5">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700 dark:border-white/10 dark:bg-white/5 dark:text-slate-200">
              Olá, <strong>{info.colaboradorNome}</strong> ({info.emailMascarado}). Defina sua nova
              senha pessoal. Todas as sessões abertas serão encerradas por segurança e seu 2FA
              permanecerá ativo.
            </div>

            {info.exigeCpf && (
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Confirme seu CPF cadastrado
                </label>
                <input
                  type="text"
                  required
                  maxLength={14}
                  value={cpf}
                  onChange={(e) => setCpf(e.target.value)}
                  placeholder="000.000.000-00"
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-white/10 dark:bg-white/5 dark:text-white"
                />
              </div>
            )}

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-200">
                Nova senha (mín. 8 caracteres, letras e números)
              </label>
              <input
                type="password"
                required
                minLength={8}
                value={novaSenha}
                onChange={(e) => setNovaSenha(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-white/10 dark:bg-white/5 dark:text-white"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-200">
                Confirme a nova senha
              </label>
              <input
                type="password"
                required
                minLength={8}
                value={confirmarSenha}
                onChange={(e) => setConfirmarSenha(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-white/10 dark:bg-white/5 dark:text-white"
              />
            </div>

            {erro && (
              <div className="flex items-start gap-2 rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-xs text-rose-800 dark:border-rose-500/35 dark:bg-rose-500/15 dark:text-rose-200">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{erro}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={enviando}
              className="flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-indigo-600 py-2.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
            >
              {enviando && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Salvar nova senha
            </button>
          </form>
        ) : (
          <div className="space-y-4">
            <div className="flex items-start gap-2 rounded-xl border border-rose-300 bg-rose-50 p-4 text-xs text-rose-900 dark:border-rose-500/35 dark:bg-rose-500/15 dark:text-rose-200">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{erro || 'Link inválido ou expirado.'}</span>
            </div>
            <Link
              href="/login"
              className="block w-full rounded-xl border border-slate-200 py-2.5 text-center text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-white/10 dark:text-slate-200"
            >
              Voltar para o Login
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}
