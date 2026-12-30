'use client';

import { FiorixBrandLogo } from '@/components/layout/FiorixBrandLogo';
import React, { useState, useEffect, useRef } from 'react';
import { Mail, Lock, LogIn, ShieldCheck, Eye, EyeOff, Loader2, Smartphone, ArrowLeft } from 'lucide-react';
import { authenticate, checkCredentials } from '@/app/actions/auth';

export default function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);
  const [error, setError] = useState('');
  const [sessionNotice, setSessionNotice] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  
  // 2FA State
  const [step, setStep] = useState<'credentials' | 'totp'>('credentials');
  const [isSetup2FA, setIsSetup2FA] = useState(false);
  const [qrCodeDataUrl, setQrCodeDataUrl] = useState('');
  const [totpSecretKey, setTotpSecretKey] = useState('');
  const [totpCode, setTotpCode] = useState(['', '', '', '', '', '']);
  const [targetRedirect, setTargetRedirect] = useState('/minha-it');
  const totpRefs = useRef<(HTMLInputElement | null)[]>([]);

  useEffect(() => {
    try {
      const savedEmail = localStorage.getItem('fiorix_remember_email');
      if (savedEmail) {
        setEmail(savedEmail);
        setRememberMe(true);
      }
    } catch {
      // Safari Navegação Privada ou armazenamento restrito
    }
    try {
      const reason = new URLSearchParams(window.location.search).get('reason');
      if (reason === 'session_revoked') {
        setSessionNotice(
          'Sua sessão anterior foi encerrada por segurança (alteração de 2FA, senha ou permissões). Faça login novamente para continuar.',
        );
      }
    } catch {
      // Ignora indisponibilidade de window
    }
  }, []);

  // Foca no primeiro input TOTP quando entra no step 2FA
  useEffect(() => {
    if (step === 'totp') {
      setTimeout(() => totpRefs.current[0]?.focus(), 100);
    }
  }, [step]);

  function handleTotpChange(index: number, value: string) {
    if (!/^\d*$/.test(value)) return; // Aceita só dígitos
    const newCode = [...totpCode];
    newCode[index] = value.slice(-1);
    setTotpCode(newCode);
    
    // Auto-avança para próximo input
    if (value && index < 5) {
      totpRefs.current[index + 1]?.focus();
    }
  }

  function handleTotpKeyDown(index: number, e: React.KeyboardEvent) {
    if (e.key === 'Backspace' && !totpCode[index] && index > 0) {
      totpRefs.current[index - 1]?.focus();
    }
  }

  function handleTotpPaste(e: React.ClipboardEvent) {
    e.preventDefault();
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
    const newCode = [...totpCode];
    for (let i = 0; i < 6; i++) {
      newCode[i] = pasted[i] || '';
    }
    setTotpCode(newCode);
    const nextEmpty = pasted.length < 6 ? pasted.length : 5;
    totpRefs.current[nextEmpty]?.focus();
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setIsLoading(true);
    setError('');

    try {
      if (rememberMe) {
        localStorage.setItem('fiorix_remember_email', email.trim());
      } else {
        localStorage.removeItem('fiorix_remember_email');
      }
    } catch {
      // Ignora restrição de armazenamento
    }

    const urlParams = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
    const rawCallback = urlParams?.get('callbackUrl');
    // Se o callbackUrl for a home/dashboard ou vazio, respeitamos o redirect por perfil (ex: /minha-it)
    const validCallback = rawCallback && rawCallback !== '/' && rawCallback !== '/dashboard' ? rawCallback : null;

    try {
      if (step === 'credentials') {
        // Passo 1: Verifica credenciais e se precisa de 2FA
        const result = await checkCredentials(email, password);
        
        if (!result.valid) {
          setError(result.error || 'Credenciais inválidas.');
          setIsLoading(false);
          return;
        }

        const resolvedRedirect = validCallback || result.redirectTo || '/minha-it';
        setTargetRedirect(resolvedRedirect);

        if (result.requires2FA) {
          // Precisa de 2FA → mostra tela de código (ou ativação com QR code)
          setStep('totp');
          setIsSetup2FA(result.isSetup2FA || false);
          setQrCodeDataUrl(result.qrCodeDataUrl || '');
          setTotpSecretKey(result.secret || '');
          setError('');
          setIsLoading(false);
          return;
        }

        // Não precisa de 2FA → login direto com redirecionamento dinâmico
        const formData = new FormData();
        formData.append('email', email);
        formData.append('password', password);
        formData.append('redirectTo', resolvedRedirect);

        const errorMessage = await authenticate(undefined, formData);
        if (errorMessage) {
          setError(errorMessage);
        } else {
          window.location.href = resolvedRedirect;
          return;
        }
      } else {
        // Passo 2: Verifica código TOTP
        const code = totpCode.join('');
        if (code.length !== 6) {
          setError('Digite o código completo de 6 dígitos.');
          setIsLoading(false);
          return;
        }

        const formData = new FormData();
        formData.append('email', email);
        formData.append('password', password);
        formData.append('totpCode', code);
        formData.append('redirectTo', validCallback || targetRedirect || '/minha-it');

        const errorMessage = await authenticate(undefined, formData);
        if (errorMessage) {
          if (errorMessage === 'INVALID_2FA_CODE') {
            setError('Código inválido. Verifique seu Google Authenticator.');
            setTotpCode(['', '', '', '', '', '']);
            totpRefs.current[0]?.focus();
          } else if (errorMessage === 'REQUIRES_2FA') {
            setError('Código de autenticação é obrigatório.');
          } else {
            setError(errorMessage);
          }
        } else {
          window.location.href = validCallback || targetRedirect || '/minha-it';
          return;
        }
      }
    } catch (err) {
      if (err && typeof err === 'object' && 'digest' in err && String((err as { digest?: string }).digest || '').startsWith('NEXT_REDIRECT')) {
        throw err;
      }
      setError('Ocorreu um erro ao tentar fazer login.');
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <div className="login-shell">
      {/* Luz ambiente / Ambient Glows */}
      <div className="login-ambient-purple" />
      <div className="login-ambient-amber" />

      <div className="login-card">

        {/* Logo e Cabeçalho */}
        <div className="login-header">
          <div className="login-brand">
            <FiorixBrandLogo
              variant="light"
              size="lg"
              className="filter drop-shadow-[0_6px_18px_rgba(79,70,229,0.16)]"
            />
          </div>
          <h1 className="login-title">Bem-vindo de volta</h1>
          <p className="login-subtitle">Faça login para acessar o painel do seu cartório.</p>
        </div>

        {/* Formulário */}
        <form onSubmit={handleSubmit} className="login-form">
          {sessionNotice && !error && (
            <div
              role="status"
              className="mb-3 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs font-medium leading-relaxed text-amber-900"
            >
              {sessionNotice}
            </div>
          )}
          {error && <div className="login-error">{error}</div>}

          {step === 'credentials' ? (
            <>
              <div className="form-group">
                <label htmlFor="email">E-mail Corporativo</label>
                <div className="input-wrap">
                  <Mail className="pointer-events-none absolute left-3.5 h-[18px] w-[18px] text-slate-400 transition-colors" />
                  <input
                    id="email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="seu.nome@7risp.com.br"
                    autoComplete="username"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    inputMode="email"
                    required
                    disabled={isLoading}
                  />
                </div>
              </div>

              <div className="form-group">
                <label htmlFor="password">Senha</label>
                <div className="input-wrap">
                  <Lock className="pointer-events-none absolute left-3.5 h-[18px] w-[18px] text-slate-400 transition-colors" />
                  <input
                    id="password"
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    autoComplete="current-password"
                    required
                    disabled={isLoading}
                  />
                  <button
                    type="button"
                    className="toggle-password"
                    onClick={() => setShowPassword(!showPassword)}
                    tabIndex={-1}
                    title={showPassword ? 'Ocultar senha' : 'Exibir senha'}
                  >
                    {showPassword ? (
                      <EyeOff className="h-[18px] w-[18px]" />
                    ) : (
                      <Eye className="h-[18px] w-[18px]" />
                    )}
                  </button>
                </div>
              </div>

              <div className="form-options">
                <label className="remember-me">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    disabled={isLoading}
                  />
                  <span>Lembrar-me</span>
                </label>
                <a
                  href="#"
                  className="forgot-password"
                  onClick={(e) => {
                    e.preventDefault();
                    alert('Procure o RH ou a administração do cartório para receber um link seguro de redefinição de senha.');
                  }}
                >
                  Esqueceu a senha?
                </a>
              </div>

              <button type="submit" className="login-button" disabled={isLoading}>
                {isLoading ? (
                  <>
                    <Loader2 className="h-[18px] w-[18px] animate-spin" />
                    <span>Verificando credenciais...</span>
                  </>
                ) : (
                  <>
                    <LogIn className="h-[18px] w-[18px]" />
                    <span>Entrar no Painel</span>
                  </>
                )}
              </button>
            </>
          ) : (
            /* ── Tela 2FA TOTP ──────────────────────────────────── */
            <>
              <div className="totp-header">
                {isSetup2FA && qrCodeDataUrl ? (
                  <>
                    <div style={{ padding: 10, background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 16, width: 'fit-content', margin: '0 auto', boxShadow: '0 8px 24px rgba(15,23,42,0.08)' }}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={qrCodeDataUrl} alt="QR Code Google Authenticator" style={{ width: 160, height: 160, display: 'block' }} />
                    </div>
                    <h2 className="totp-title" style={{ marginTop: 8 }}>Vincular Google Authenticator</h2>
                    <p className="totp-subtitle">
                      Escaneie o QR Code no app e digite os 6 dígitos:
                    </p>
                    {totpSecretKey && (
                      <p style={{ fontSize: 11, color: '#475569', margin: '2px 0 0' }}>
                        Chave manual: <strong style={{ color: '#4f46e5', fontFamily: 'monospace' }}>{totpSecretKey}</strong>
                      </p>
                    )}
                  </>
                ) : (
                  <>
                    <div className="totp-icon-wrap">
                      <Smartphone style={{ width: 32, height: 32, color: '#4f46e5' }} />
                    </div>
                    <h2 className="totp-title">Verificação em duas etapas</h2>
                    <p className="totp-subtitle">
                      Abra o <strong>Google Authenticator</strong> e digite o código de 6 dígitos exibido para <strong>{email}</strong>
                    </p>
                  </>
                )}
              </div>

              <div className="totp-inputs">
                {totpCode.map((digit, i) => (
                  <input
                    key={i}
                    ref={(el) => { totpRefs.current[i] = el; }}
                    type="text"
                    inputMode="numeric"
                    maxLength={1}
                    value={digit}
                    onChange={(e) => handleTotpChange(i, e.target.value)}
                    onKeyDown={(e) => handleTotpKeyDown(i, e)}
                    onPaste={i === 0 ? handleTotpPaste : undefined}
                    className="totp-digit"
                    disabled={isLoading}
                    autoComplete="one-time-code"
                  />
                ))}
              </div>

              <button type="submit" className="login-button" disabled={isLoading || totpCode.join('').length !== 6}>
                {isLoading ? (
                  <>
                    <Loader2 className="h-[18px] w-[18px] animate-spin" />
                    <span>Validando código...</span>
                  </>
                ) : (
                  <>
                    <ShieldCheck className="h-[18px] w-[18px]" />
                    <span>{isSetup2FA ? 'Confirmar e Ativar 2FA' : 'Verificar e Entrar'}</span>
                  </>
                )}
              </button>

              <button
                type="button"
                className="totp-back"
                onClick={() => {
                  setStep('credentials');
                  setError('');
                  setTotpCode(['', '', '', '', '', '']);
                }}
              >
                <ArrowLeft style={{ width: 14, height: 14 }} />
                Voltar para credenciais
              </button>
            </>
          )}
        </form>
      </div>

      {/* Rodapé Institucional Seguro */}
      <footer className="login-footer">
        © 2026 FIORIX Gestão de Qualidade
      </footer>

      <style jsx>{`
        .login-shell {
          min-height: 100vh;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          position: relative;
          overflow: hidden;
          background-color: #f4f6fb;
          color-scheme: light;
          padding: 24px;
        }

        /* Ambient Glows sutis (Tema Claro) */
        .login-ambient-purple {
          position: absolute;
          width: 560px;
          height: 560px;
          border-radius: 999px;
          filter: blur(110px);
          opacity: 0.14;
          background: radial-gradient(circle, #6366f1 0%, transparent 70%);
          left: -140px;
          top: -100px;
          pointer-events: none;
        }

        .login-ambient-amber {
          position: absolute;
          width: 520px;
          height: 520px;
          border-radius: 999px;
          filter: blur(120px);
          opacity: 0.10;
          background: radial-gradient(circle, #10b981 0%, transparent 70%);
          right: -120px;
          bottom: -100px;
          pointer-events: none;
        }

        /* Card Central Claro Executivo */
        .login-card {
          position: relative;
          z-index: 10;
          width: 100%;
          max-width: 440px;
          padding: 36px 32px;
          border-radius: 24px;
          background: #ffffff;
          border: 1px solid #e2e8f0;
          box-shadow:
            0 20px 50px rgba(15, 23, 42, 0.08),
            0 4px 12px rgba(15, 23, 42, 0.04);
          display: flex;
          flex-direction: column;
          align-items: center;
          animation: fadeIn 0.4s ease-out;
        }

        @keyframes fadeIn {
          from {
            opacity: 0;
            transform: translateY(8px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }

        /* Badge Superior */
        .login-badge {
          display: inline-flex;
          align-items: center;
          gap: 8px;
          margin-bottom: 24px;
          padding: 6px 14px;
          border-radius: 999px;
          background: rgba(16, 185, 129, 0.08);
          border: 1px solid rgba(16, 185, 129, 0.25);
          color: #10b981;
          font-size: 11px;
          font-weight: 600;
          letter-spacing: 0.02em;
        }

        .badge-icon {
          width: 14px;
          height: 14px;
          color: #10b981;
          flex-shrink: 0;
        }

        /* Header e Marca */
        .login-header {
          text-align: center;
          margin-bottom: 26px;
          width: 100%;
        }

        .login-brand {
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 12px;
          margin-bottom: 16px;
        }

        .brand-icon {
          width: 44px;
          height: 44px;
          background: linear-gradient(135deg, #7c3aed 0%, #6366f1 100%);
          color: #ffffff;
          border-radius: 13px;
          display: flex;
          align-items: center;
          justify-content: center;
          font-weight: 800;
          font-size: 22px;
          box-shadow: 0 8px 20px rgba(124, 58, 237, 0.35);
        }

        .brand-text {
          font-size: 26px;
          font-weight: 900;
          color: #0f172a;
          letter-spacing: -0.03em;
        }

        .login-title {
          font-size: 26px;
          font-weight: 800;
          color: #0f172a;
          margin-bottom: 8px;
          letter-spacing: -0.03em;
        }

        .login-subtitle {
          font-size: 14px;
          color: #475569;
          line-height: 1.45;
        }

        /* Formulário */
        .login-form {
          width: 100%;
          display: flex;
          flex-direction: column;
          gap: 18px;
        }

        .form-group {
          display: flex;
          flex-direction: column;
          gap: 8px;
        }

        .form-group label {
          font-size: 13px;
          font-weight: 600;
          color: #1e293b;
        }

        .input-wrap {
          position: relative;
          display: flex;
          align-items: center;
        }

        .form-group input {
          width: 100%;
          padding: 13px 44px 13px 44px;
          border-radius: 12px;
          border: 1px solid #cbd5e1;
          background: #f8fafc;
          font-size: 14px;
          color: #0f172a;
          caret-color: #4f46e5;
          outline: none;
          transition: all 0.2s ease;
        }

        .form-group input::placeholder {
          color: #94a3b8;
        }

        .form-group input:hover {
          border-color: #94a3b8;
        }

        .form-group input:focus {
          border-color: #6366f1;
          box-shadow: 0 0 0 3px rgba(99, 102, 241, 0.18);
          background: #ffffff;
        }

        .toggle-password {
          position: absolute;
          right: 12px;
          background: none;
          border: none;
          color: #64748b;
          cursor: pointer;
          padding: 4px;
          display: flex;
          align-items: center;
          justify-content: center;
          border-radius: 6px;
          transition: color 0.2s;
        }

        .toggle-password:hover {
          color: #0f172a;
        }

        /* Opções (Lembrar-me e Esqueceu Senha) */
        .form-options {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          font-size: 13px;
          margin-top: -2px;
        }

        .remember-me {
          display: flex;
          align-items: center;
          gap: 8px;
          color: #475569;
          cursor: pointer;
          user-select: none;
          font-weight: 500;
        }

        .remember-me input {
          width: 16px;
          height: 16px;
          accent-color: #4f46e5;
          cursor: pointer;
          border-radius: 4px;
        }

        .forgot-password {
          color: #4f46e5;
          text-decoration: none;
          font-weight: 600;
          transition: color 0.2s;
        }

        .forgot-password:hover {
          color: #4338ca;
          text-decoration: underline;
        }

        /* Botão de Login Gradiente Índigo -> Violeta */
        .login-button {
          margin-top: 8px;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 10px;
          width: 100%;
          background: linear-gradient(135deg, #4f46e5 0%, #7c3aed 100%);
          color: #ffffff;
          border: none;
          padding: 14px;
          border-radius: 12px;
          font-size: 15px;
          font-weight: 700;
          cursor: pointer;
          transition: all 0.22s ease;
          box-shadow: 0 10px 24px rgba(79, 70, 229, 0.28);
        }

        .login-button:hover:not(:disabled) {
          transform: translateY(-1px);
          box-shadow: 0 14px 28px rgba(79, 70, 229, 0.36);
          filter: brightness(1.04);
        }

        .login-button:disabled {
          opacity: 0.65;
          cursor: not-allowed;
          transform: none;
        }

        /* Mensagem de Erro */
        .login-error {
          padding: 12px 14px;
          background: #fef2f2;
          color: #b91c1c;
          border: 1px solid #fecaca;
          border-radius: 10px;
          font-size: 13px;
          text-align: center;
          font-weight: 500;
        }

        /* Rodapé Institucional */
        .login-footer {
          margin-top: 28px;
          color: #64748b;
          font-size: 12px;
          text-align: center;
          z-index: 10;
        }

        /* ── TOTP 2FA Styles ──────────────────────────────── */
        .totp-header {
          display: flex;
          flex-direction: column;
          align-items: center;
          text-align: center;
          gap: 12px;
          margin-bottom: 8px;
        }

        .totp-icon-wrap {
          width: 64px;
          height: 64px;
          border-radius: 16px;
          background: #eef2ff;
          border: 1px solid #c7d2fe;
          display: flex;
          align-items: center;
          justify-content: center;
          animation: pulse2fa 2s ease-in-out infinite;
        }

        @keyframes pulse2fa {
          0%, 100% { box-shadow: 0 0 0 0 rgba(79, 70, 229, 0.18); }
          50% { box-shadow: 0 0 0 8px rgba(79, 70, 229, 0); }
        }

        .totp-title {
          font-size: 20px;
          font-weight: 700;
          color: #0f172a;
          margin: 0;
        }

        .totp-subtitle {
          font-size: 13px;
          color: #475569;
          line-height: 1.5;
          margin: 0;
        }

        .totp-subtitle strong {
          color: #0f172a;
        }

        .totp-inputs {
          display: flex;
          gap: 8px;
          justify-content: center;
          margin: 8px 0;
        }

        .totp-digit {
          width: 48px;
          height: 56px;
          text-align: center;
          font-size: 24px;
          font-weight: 700;
          color: #0f172a;
          background: #f8fafc;
          border: 1.5px solid #cbd5e1;
          border-radius: 12px;
          outline: none;
          caret-color: #4f46e5;
          transition: all 0.2s ease;
        }

        .totp-digit:focus {
          border-color: #6366f1;
          box-shadow: 0 0 0 3px rgba(99, 102, 241, 0.18);
          background: #ffffff;
        }

        .totp-digit:not(:placeholder-shown),
        .totp-digit:not([value=""]) {
          border-color: #6366f1;
        }

        .totp-back {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 6px;
          background: none;
          border: none;
          color: #475569;
          font-size: 13px;
          font-weight: 500;
          cursor: pointer;
          padding: 8px 0;
          margin-top: 4px;
          transition: color 0.2s;
        }

        .totp-back:hover {
          color: #0f172a;
        }

        @media (max-width: 640px) {
          .login-shell {
            padding: 16px;
          }

          .login-card {
            padding: 28px 20px;
            border-radius: 20px;
          }

          .login-title {
            font-size: 22px;
          }

          .form-options {
            flex-direction: column;
            align-items: flex-start;
            gap: 8px;
          }

          .forgot-password {
            margin-left: 24px;
          }

          .totp-digit {
            width: 40px;
            height: 48px;
            font-size: 20px;
          }
        }
      `}</style>
    </div>
  );
}
