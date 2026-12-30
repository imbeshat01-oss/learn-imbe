import React, { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { apiFetch, getApiBase, setApiBaseOverride } from '../lib/api';

type Mode = 'login' | 'signup' | 'forgot' | 'reset';

export function AuthPage() {
  const { login, signup } = useAuth();
  const { showToast } = useToast();

  const [mode, setMode] = useState<Mode>('login');
  const [name, setName] = useState('');
  const [major, setMajor] = useState('B.S. Computer Science');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [showServerCfg, setShowServerCfg] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [apiUrl, setApiUrl] = useState(getApiBase());

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    const cleanEmail = email.trim();
    try {
      if (mode === 'login') {
        await login(cleanEmail, password);
        showToast('Welcome back to Learn Imbe!', 'success');
      } else if (mode === 'signup') {
        await signup(name.trim(), cleanEmail, password, major.trim());
        showToast('Account created! Your study workspace is ready.', 'success');
      } else if (mode === 'forgot') {
        const res = await apiFetch<{ message: string; devResetToken?: string }>('/auth/forgot-password', {
          method: 'POST',
          body: JSON.stringify({ email: cleanEmail })
        });
        showToast(res.message, 'info');
        if (res.devResetToken) {
          setResetToken(res.devResetToken);
          setMode('reset');
        }
      } else if (mode === 'reset') {
        const res = await apiFetch<{ message: string }>('/auth/reset-password', {
          method: 'POST',
          body: JSON.stringify({ token: resetToken.trim(), newPassword: password })
        });
        showToast(res.message, 'success');
        setMode('login');
      }
    } catch (err: any) {
      setError(err.message || 'Authentication failed');
    } finally {
      setBusy(false);
    }
  };

  const fillDemo = () => {
    setMode('login');
    setEmail('maya@learnimbe.edu');
    setPassword('LearnImbe2026!');
    setError('');
  };

  return (
    <div className="min-h-screen bg-void text-primary-text flex items-center justify-center p-lg relative overflow-hidden">
      <div aria-hidden="true" className="pointer-events-none absolute -top-24 -left-16 w-80 h-80 rounded-pill bg-electric-blue/20 blur-3xl imbe-aurora-float" />
      <div aria-hidden="true" className="pointer-events-none absolute bottom-0 -right-16 w-80 h-80 rounded-pill bg-aurora-purple/20 blur-3xl imbe-aurora-float" />

      <div className="relative z-10 w-full max-w-[420px] rounded-hero glass-elevated p-2xl flex flex-col gap-xl imbe-enter">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-sm">
            <img
              src="/images/learn-imbe-logo.png"
              alt="Learn Imbe"
              className="w-11 h-11 rounded-control object-cover border border-white/15 shadow-[0_8px_24px_rgba(40,107,255,0.35)] shrink-0"
            />
            <div>
              <h1 className="font-headline text-headline-md text-primary-text">Learn Imbe</h1>
              <p className="font-label text-label-md text-secondary-text">Student Super App</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowServerCfg((s) => !s)}
            aria-label="Configure backend API URL"
            className="w-9 h-9 rounded-pill glass-primary flex items-center justify-center text-secondary-text hover:text-primary-text"
          >
            <span className="material-symbols-outlined text-[18px]">dns</span>
          </button>
        </div>

        {showServerCfg && (
          <div className="rounded-card glass-quiet p-md flex flex-col gap-sm">
            <label className="font-label text-label-md text-secondary-text">Backend API Base URL</label>
            <div className="flex gap-sm">
              <input
                type="url"
                value={apiUrl}
                onChange={(e) => setApiUrl(e.target.value)}
                className="flex-1 rounded-control bg-white/[0.06] border border-white/[0.14] px-md py-xs text-body-md text-primary-text"
                placeholder="https://api.yourdomain.com/api"
              />
              <button
                type="button"
                onClick={() => {
                  setApiBaseOverride(apiUrl);
                  showToast('API endpoint updated', 'success');
                }}
                className="px-md rounded-control bg-electric-blue text-white font-label text-label-md"
              >
                Save
              </button>
              <button
                type="button"
                onClick={() => {
                  setApiBaseOverride('');
                  setApiUrl(getApiBase());
                  showToast('Reset to auto endpoint', 'info');
                }}
                className="px-sm rounded-control glass-primary text-secondary-text hover:text-primary-text font-label text-label-sm"
              >
                Auto
              </button>
            </div>
          </div>
        )}

        <div className="grid grid-cols-2 gap-sm p-xs rounded-pill glass-quiet">
          <button
            type="button"
            onClick={() => { setMode('login'); setError(''); }}
            className={`min-h-[38px] rounded-pill font-label text-label-md transition-colors ${
              mode === 'login' ? 'bg-electric-blue text-white' : 'text-secondary-text hover:text-primary-text'
            }`}
          >
            Sign in
          </button>
          <button
            type="button"
            onClick={() => { setMode('signup'); setError(''); }}
            className={`min-h-[38px] rounded-pill font-label text-label-md transition-colors ${
              mode === 'signup' ? 'bg-electric-blue text-white' : 'text-secondary-text hover:text-primary-text'
            }`}
          >
            Create account
          </button>
        </div>

        {error && (
          <div key={error} role="alert" className="rounded-control bg-error/15 border border-error/45 px-md py-sm text-body-md text-primary-text imbe-shake">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="flex flex-col gap-md">
          {mode === 'signup' && (
            <>
              <div className="flex flex-col gap-xs">
                <label className="font-label text-label-md text-secondary-text">Full name</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Maya Lin"
                  className="min-h-[44px] rounded-control bg-white/[0.06] border border-white/[0.14] px-md text-body-md text-primary-text focus:outline-none focus:border-cyan"
                />
              </div>
              <div className="flex flex-col gap-xs">
                <label className="font-label text-label-md text-secondary-text">Major / Program</label>
                <input
                  type="text"
                  value={major}
                  onChange={(e) => setMajor(e.target.value)}
                  placeholder="B.S. Biochemistry"
                  className="min-h-[44px] rounded-control bg-white/[0.06] border border-white/[0.14] px-md text-body-md text-primary-text focus:outline-none focus:border-cyan"
                />
              </div>
            </>
          )}

          {mode !== 'reset' && (
            <div className="flex flex-col gap-xs">
              <label className="font-label text-label-md text-secondary-text">Email</label>
              <input
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="student@university.edu"
                className="min-h-[44px] rounded-control bg-white/[0.06] border border-white/[0.14] px-md text-body-md text-primary-text focus:outline-none focus:border-cyan"
              />
            </div>
          )}

          {mode === 'reset' && (
            <div className="flex flex-col gap-xs">
              <label className="font-label text-label-md text-secondary-text">Reset token</label>
              <input
                type="text"
                required
                value={resetToken}
                onChange={(e) => setResetToken(e.target.value)}
                className="min-h-[44px] rounded-control bg-white/[0.06] border border-white/[0.14] px-md text-body-md text-primary-text focus:outline-none focus:border-cyan"
              />
            </div>
          )}

          {mode !== 'forgot' && (
            <div className="flex flex-col gap-xs">
              <label className="font-label text-label-md text-secondary-text">
                {mode === 'reset' ? 'New password (8+ chars)' : 'Password'}
              </label>
              <div className="relative flex items-center">
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={mode === 'signup' || mode === 'reset' ? 8 : undefined}
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full min-h-[44px] rounded-control bg-white/[0.06] border border-white/[0.14] pl-md pr-11 text-body-md text-primary-text focus:outline-none focus:border-cyan"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2 w-8 h-8 rounded-control flex items-center justify-center text-secondary-text hover:text-primary-text"
                >
                  <span className="material-symbols-outlined text-[18px]">
                    {showPassword ? 'visibility_off' : 'visibility'}
                  </span>
                </button>
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            className="min-h-[44px] mt-xs rounded-control bg-electric-blue text-white font-label text-label-lg shadow-[0_8px_24px_rgba(40,107,255,0.3)] hover:brightness-110 imbe-press disabled:opacity-50"
          >
            {busy
              ? 'Please wait...'
              : mode === 'login'
              ? 'Sign in'
              : mode === 'signup'
              ? 'Create account'
              : mode === 'forgot'
              ? 'Request reset token'
              : 'Reset password'}
          </button>
        </form>

        <div className="flex items-center justify-between text-label-md">
          {mode === 'login' ? (
            <button type="button" onClick={() => { setMode('forgot'); setError(''); }} className="text-secondary-text hover:text-cyan">
              Forgot password?
            </button>
          ) : (
            <button type="button" onClick={() => { setMode('login'); setError(''); }} className="text-secondary-text hover:text-cyan">
              Back to sign in
            </button>
          )}
          <button type="button" onClick={fillDemo} className="text-cyan hover:underline">
            Use demo student
          </button>
        </div>
      </div>
    </div>
  );
}
