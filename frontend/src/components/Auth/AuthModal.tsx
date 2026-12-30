'use client';

import React, { useState, useEffect } from 'react';
import { apiRequest, setAuthToken } from '../../lib/api';
import { useEditorStore } from '../../store/editorStore';
import { toast } from '../UI/Toast';
import {
  Mail,
  Lock,
  User,
  Eye,
  EyeOff,
  X,
  Loader2,
  ShieldCheck,
  ArrowRight,
  ArrowLeft,
  KeyRound,
} from 'lucide-react';

interface AuthModalProps {
  initialMode: 'login' | 'signup';
  onClose: () => void;
  onSuccess: () => void;
}

type AuthMode = 'login' | 'signup' | 'forgot-request' | 'forgot-verify';

const GMAIL_RE = /^[a-z0-9._%+-]+@gmail\.com$/i;

export default function AuthModal({ initialMode, onClose, onSuccess }: AuthModalProps) {
  const { setUserProfile } = useEditorStore();
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  useEffect(() => {
    setMode(initialMode);
    setError('');
    setInfo('');
  }, [initialMode]);

  const switchMode = (next: AuthMode) => {
    setMode(next);
    setError('');
    setInfo('');
    if (next === 'login' || next === 'signup') {
      setConfirmPassword('');
      setResetCode('');
    }
  };

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');

    const normalizedEmail = email.trim().toLowerCase();
    if (!GMAIL_RE.test(normalizedEmail)) {
      setError('Please enter a valid @gmail.com address.');
      return;
    }

    if (password.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }

    if (mode === 'signup' && password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setLoading(true);
    try {
      const endpoint = mode === 'signup' ? '/auth/register' : '/auth/login';
      const payload =
        mode === 'signup'
          ? { email: normalizedEmail, password, name: name.trim() || undefined }
          : { email: normalizedEmail, password };

      const res = await apiRequest<{
        token: string;
        user: { id: string; email: string; name: string; role: string };
      }>(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      setAuthToken(res.token);
      setUserProfile({
        name: res.user.name,
        email: res.user.email,
        role:
          res.user.role === 'OWNER'
            ? 'Workspace Owner'
            : res.user.role === 'ADMIN'
              ? 'Admin'
              : 'Member',
      });
      toast.success(
        mode === 'signup' ? 'Account created!' : 'Welcome back!',
        `Signed in as ${res.user.email}`,
      );
      onSuccess();
    } catch (err: any) {
      setError(err?.message || 'Authentication failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleRequestReset = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setError('');
    setInfo('');

    const normalizedEmail = email.trim().toLowerCase();
    if (!GMAIL_RE.test(normalizedEmail)) {
      setError('Please enter a valid @gmail.com address.');
      return;
    }

    setLoading(true);
    try {
      const res = await apiRequest<{ sent: boolean; message: string; deliveryMode?: string }>(
        '/auth/forgot-password',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: normalizedEmail }),
        },
      );
      setEmail(normalizedEmail);
      setMode('forgot-verify');
      setInfo(res.message);
      toast.info('Check your Gmail', 'Enter the 6-digit verification code to set a new password.');
    } catch (err: any) {
      setError(err?.message || 'Could not send reset code. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');

    const cleanCode = resetCode.replace(/\D/g, '');
    if (cleanCode.length !== 6) {
      setError('Please enter the 6-digit code sent to your Gmail.');
      return;
    }
    if (password.length < 8) {
      setError('New password must be at least 8 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setLoading(true);
    try {
      await apiRequest('/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: email.trim().toLowerCase(),
          code: cleanCode,
          newPassword: password,
        }),
      });
      toast.success('Password reset!', 'Sign in now with your new password.');
      setPassword('');
      setConfirmPassword('');
      setResetCode('');
      setMode('login');
      setInfo('Your password has been updated. Please sign in below.');
    } catch (err: any) {
      setError(err?.message || 'Invalid or expired reset code.');
    } finally {
      setLoading(false);
    }
  };

  const isForgot = mode === 'forgot-request' || mode === 'forgot-verify';

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-3xl bg-[#0d111a] border border-white/10 shadow-[0_30px_80px_rgba(0,0,0,0.65)] overflow-hidden text-white"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 pt-6 pb-4 flex items-start justify-between">
          <div>
            <h2 className="text-2xl font-extrabold tracking-tight">
              {mode === 'signup'
                ? 'Create Account'
                : mode === 'login'
                  ? 'Sign In'
                  : 'Reset Password'}
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              {mode === 'signup' && 'Register with your Gmail ID and a password to start using PDF OS.'}
              {mode === 'login' && 'Enter the Gmail ID and password you registered with.'}
              {mode === 'forgot-request' && 'Enter your registered Gmail ID to receive a 6-digit reset code.'}
              {mode === 'forgot-verify' && 'Enter the 6-digit code and choose a new password.'}
            </p>
          </div>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-white p-1.5 rounded-xl hover:bg-white/5 transition-colors"
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>

        {/* Mode Switcher (hidden during Forgot Password) */}
        {!isForgot ? (
          <div className="px-6 pb-4">
            <div className="grid grid-cols-2 p-1 rounded-xl bg-black/40 border border-white/10 text-xs">
              <button
                type="button"
                onClick={() => switchMode('signup')}
                className={`py-2 rounded-lg font-bold transition-all ${
                  mode === 'signup'
                    ? 'bg-indigo-600 text-white shadow'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Create Account
              </button>
              <button
                type="button"
                onClick={() => switchMode('login')}
                className={`py-2 rounded-lg font-bold transition-all ${
                  mode === 'login'
                    ? 'bg-indigo-600 text-white shadow'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Sign In
              </button>
            </div>
          </div>
        ) : (
          <div className="px-6 pb-3">
            <button
              type="button"
              onClick={() => switchMode('login')}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-400 hover:text-indigo-300"
            >
              <ArrowLeft size={13} /> Back to Sign In
            </button>
          </div>
        )}

        {/* Forms */}
        {mode === 'forgot-request' && (
          <form onSubmit={handleRequestReset} className="px-6 pb-6 space-y-4">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-300">Registered Gmail ID</label>
              <div className="relative">
                <Mail size={15} className="absolute left-3.5 top-3 text-slate-500" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="yourname@gmail.com"
                  autoComplete="email"
                  autoFocus
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-white/10 bg-white/[0.04] text-sm text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 focus:border-indigo-500"
                />
              </div>
            </div>

            {error && (
              <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs font-medium">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 rounded-xl bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 disabled:opacity-60 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-lg shadow-indigo-500/25"
            >
              {loading ? <Loader2 size={16} className="animate-spin" /> : <>Send 6-Digit Reset Code <ArrowRight size={16} /></>}
            </button>
          </form>
        )}

        {mode === 'forgot-verify' && (
          <form onSubmit={handleResetPassword} className="px-6 pb-6 space-y-4">
            {info && (
              <div className="p-3 rounded-xl bg-indigo-500/15 border border-indigo-500/30 text-indigo-200 text-xs leading-relaxed">
                {info}
              </div>
            )}

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-300">6-Digit Reset Code</label>
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => handleRequestReset()}
                  className="text-[11px] font-semibold text-indigo-400 hover:underline disabled:opacity-50"
                >
                  Resend code
                </button>
              </div>
              <div className="relative">
                <KeyRound size={15} className="absolute left-3.5 top-3 text-slate-500" />
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  required
                  value={resetCode}
                  onChange={(e) => setResetCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="123456"
                  autoFocus
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-white/10 bg-white/[0.04] text-base font-mono tracking-[0.35em] text-white placeholder:text-slate-600 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 focus:border-indigo-500"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-300">New Password</label>
              <div className="relative">
                <Lock size={15} className="absolute left-3.5 top-3 text-slate-500" />
                <input
                  type={showPass ? 'text' : 'password'}
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="At least 8 characters"
                  autoComplete="new-password"
                  className="w-full pl-10 pr-10 py-2.5 rounded-xl border border-white/10 bg-white/[0.04] text-sm text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 focus:border-indigo-500"
                />
                <button
                  type="button"
                  onClick={() => setShowPass((s) => !s)}
                  className="absolute right-3 top-2.5 text-slate-400 hover:text-white p-0.5"
                >
                  {showPass ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-300">Confirm New Password</label>
              <div className="relative">
                <Lock size={15} className="absolute left-3.5 top-3 text-slate-500" />
                <input
                  type={showPass ? 'text' : 'password'}
                  required
                  minLength={8}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter new password"
                  autoComplete="new-password"
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-white/10 bg-white/[0.04] text-sm text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 focus:border-indigo-500"
                />
              </div>
            </div>

            {error && (
              <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs font-medium">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 rounded-xl bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 disabled:opacity-60 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-lg shadow-indigo-500/25"
            >
              {loading ? <Loader2 size={16} className="animate-spin" /> : <>Reset Password <ArrowRight size={16} /></>}
            </button>
          </form>
        )}

        {!isForgot && (
          <form onSubmit={handleAuthSubmit} className="px-6 pb-6 space-y-4">
            {info && (
              <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-200 text-xs font-medium">
                {info}
              </div>
            )}

            {mode === 'signup' && (
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-300">Display Name (optional)</label>
                <div className="relative">
                  <User size={15} className="absolute left-3.5 top-3 text-slate-500" />
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Your name"
                    autoComplete="name"
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-white/10 bg-white/[0.04] text-sm text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 focus:border-indigo-500"
                  />
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-300">Gmail ID</label>
              <div className="relative">
                <Mail size={15} className="absolute left-3.5 top-3 text-slate-500" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="yourname@gmail.com"
                  autoComplete="email"
                  autoFocus
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-white/10 bg-white/[0.04] text-sm text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 focus:border-indigo-500"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-300">Password</label>
                {mode === 'login' && (
                  <button
                    type="button"
                    onClick={() => switchMode('forgot-request')}
                    className="text-[11px] font-semibold text-indigo-400 hover:text-indigo-300 hover:underline"
                  >
                    Forgot password?
                  </button>
                )}
              </div>
              <div className="relative">
                <Lock size={15} className="absolute left-3.5 top-3 text-slate-500" />
                <input
                  type={showPass ? 'text' : 'password'}
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={mode === 'signup' ? 'At least 8 characters' : 'Enter your password'}
                  autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                  className="w-full pl-10 pr-10 py-2.5 rounded-xl border border-white/10 bg-white/[0.04] text-sm text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 focus:border-indigo-500"
                />
                <button
                  type="button"
                  onClick={() => setShowPass((s) => !s)}
                  className="absolute right-3 top-2.5 text-slate-400 hover:text-white p-0.5"
                  aria-label={showPass ? 'Hide password' : 'Show password'}
                >
                  {showPass ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
            </div>

            {mode === 'signup' && (
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-300">Confirm Password</label>
                <div className="relative">
                  <Lock size={15} className="absolute left-3.5 top-3 text-slate-500" />
                  <input
                    type={showPass ? 'text' : 'password'}
                    required
                    minLength={8}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter your password"
                    autoComplete="new-password"
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-white/10 bg-white/[0.04] text-sm text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 focus:border-indigo-500"
                  />
                </div>
              </div>
            )}

            {error && (
              <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs font-medium">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 rounded-xl bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 disabled:opacity-60 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-lg shadow-indigo-500/25 transition-all"
            >
              {loading ? (
                <Loader2 size={16} className="animate-spin" />
              ) : (
                <>
                  {mode === 'signup' ? 'Create Account & Enter' : 'Sign In to Dashboard'}
                  <ArrowRight size={16} />
                </>
              )}
            </button>

            <div className="pt-2 flex items-center justify-center gap-1.5 text-[11px] text-slate-400 text-center">
              <ShieldCheck size={13} className="text-emerald-400 shrink-0" />
              <span>Direct Gmail + password account stored securely in database (no Google OAuth).</span>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
