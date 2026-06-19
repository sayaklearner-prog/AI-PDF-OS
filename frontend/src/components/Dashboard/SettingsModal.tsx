'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useEditorStore } from '../../store/editorStore';
import { apiRequest, getApiUrl, setAuthToken, clearAuthToken } from '../../lib/api';
import { toast } from '../UI/Toast';
import {
  Moon,
  Sun,
  X,
  Server,
  CheckCircle2,
  AlertCircle,
  Globe,
  RefreshCw,
  Mail,
  KeyRound,
  LogOut,
  Loader2,
} from 'lucide-react';
import { trackPendoEvent } from '../../lib/pendo';

interface SettingsModalProps {
  onClose: () => void;
}

export default function SettingsModal({ onClose }: SettingsModalProps) {
  const router = useRouter();
  const { userProfile, setUserProfile, darkMode, setDarkMode, setCurrentDocument } = useEditorStore();

  const [name, setName] = useState(userProfile.name);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [changingPw, setChangingPw] = useState(false);

  const [apiUrl, setApiUrl] = useState('');
  const [health, setHealth] = useState<any>(null);
  const [checking, setChecking] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);

  const checkHealth = async () => {
    setChecking(true);
    try {
      const target = (apiUrl.trim() || getApiUrl()).replace(/\/$/, '');
      const res = await fetch(`${target}/health`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setHealth(await res.json());
    } catch {
      setHealth({ status: 'offline' });
    } finally {
      setChecking(false);
    }
  };

  useEffect(() => {
    const saved = typeof window !== 'undefined' ? window.localStorage.getItem('pdfos_api_url') || '' : '';
    setApiUrl(saved);
    checkHealth();
  }, []);

  const handleSave = async () => {
    const updatedFields: string[] = [];
    if ((name.trim() || userProfile.name) !== userProfile.name) updatedFields.push('name');
    if (typeof window !== 'undefined' && apiUrl.trim() !== (window.localStorage.getItem('pdfos_api_url') || '')) {
      updatedFields.push('apiUrl');
    }
    trackPendoEvent("settings_updated", {
      updatedFields: updatedFields.join(','),
      role: userProfile.role,
      hasCustomApiUrl: !!apiUrl.trim(),
    });
    setSavingProfile(true);
    try {
      const cleanName = name.trim() || userProfile.name;
      if (cleanName !== userProfile.name) {
        const res = await apiRequest<{ user: { name: string; email: string; role: string } }>(
          '/auth/profile',
          {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name: cleanName }),
          },
        );
        setUserProfile({ name: res.user.name, email: res.user.email });
      }
      if (typeof window !== 'undefined') {
        if (apiUrl.trim()) {
          window.localStorage.setItem('pdfos_api_url', apiUrl.trim().replace(/\/$/, ''));
        } else {
          window.localStorage.removeItem('pdfos_api_url');
        }
      }
      toast.success('Settings saved', 'Your profile and workspace preferences are updated.');
      onClose();
    } catch (err: any) {
      toast.error('Save failed', err?.message);
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 8) {
      toast.warning('Password too short', 'New password must be at least 8 characters.');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      toast.warning('Mismatch', 'New password and confirmation do not match.');
      return;
    }
    setChangingPw(true);
    try {
      const res = await apiRequest<{ token: string; message: string }>('/auth/change-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      setAuthToken(res.token);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      toast.success('Password updated!', 'Your previous password and old sessions are now revoked.');
    } catch (err: any) {
      toast.error('Password update failed', err?.message);
    } finally {
      setChangingPw(false);
    }
  };

  const handleSignOut = async () => {
    try {
      await apiRequest('/auth/logout', { method: 'POST' });
    } catch {
      // continue clearing local session
    }
    clearAuthToken();
    setCurrentDocument(null);
    onClose();
    router.push('/');
  };

  return (
    <div className="fixed inset-0 bg-black/70 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="w-full max-w-xl rounded-2xl bg-card border border-border shadow-2xl flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-border bg-secondary/30 dark:bg-white/[0.02]">
          <div>
            <h3 className="font-bold text-lg text-foreground">Profile &amp; System Status</h3>
            <p className="text-xs text-muted-foreground">Account settings, password change, theme, and live backend health.</p>
          </div>
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground p-1.5 rounded-lg hover:bg-secondary">
            <X size={18} />
          </button>
        </div>

        <div className="p-6 overflow-y-auto max-h-[72vh] space-y-6">
          {/* Account Profile */}
          <section className="space-y-3">
            <h4 className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Account Profile</h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium text-muted-foreground block mb-1">Display Name</label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl border border-border bg-background text-foreground text-sm"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-muted-foreground block mb-1 flex items-center gap-1">
                  <Mail size={11} /> Registered Gmail ID
                </label>
                <input
                  type="email"
                  value={userProfile.email}
                  readOnly
                  className="w-full px-3.5 py-2 rounded-xl border border-border bg-secondary/50 text-muted-foreground text-sm cursor-not-allowed"
                />
              </div>
            </div>
          </section>

          {/* Change Password */}
          <form onSubmit={handleChangePassword} className="rounded-xl border border-border bg-secondary/25 dark:bg-black/25 p-4 space-y-3">
            <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-muted-foreground">
              <KeyRound size={13} className="text-indigo-400" /> Change Password
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <input
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="Current password"
                required
                className="px-3 py-2 rounded-xl border border-border bg-background text-foreground text-xs"
              />
              <input
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="New (8+ chars)"
                required
                minLength={8}
                className="px-3 py-2 rounded-xl border border-border bg-background text-foreground text-xs"
              />
              <input
                type="password"
                value={confirmNewPassword}
                onChange={(e) => setConfirmNewPassword(e.target.value)}
                placeholder="Confirm new"
                required
                minLength={8}
                className="px-3 py-2 rounded-xl border border-border bg-background text-foreground text-xs"
              />
            </div>
            <button
              type="submit"
              disabled={changingPw}
              className="px-4 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5"
            >
              {changingPw && <Loader2 size={12} className="animate-spin" />}
              Update Password
            </button>
          </form>

          {/* Live Health Status */}
          <section className="rounded-xl border border-border bg-secondary/30 dark:bg-black/25 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                <Server size={13} className="text-indigo-400" /> Backend Health
              </span>
              <button onClick={checkHealth} className="text-[11px] font-semibold text-indigo-500 hover:underline flex items-center gap-1">
                <RefreshCw size={11} className={checking ? 'animate-spin' : ''} /> Re-check
              </button>
            </div>
            {health?.status === 'ok' ? (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                <div className="p-2.5 rounded-lg bg-card border border-border">
                  <div className="text-[10px] text-muted-foreground">Database</div>
                  <div className="font-bold text-emerald-500 flex items-center gap-1 mt-0.5"><CheckCircle2 size={11} /> Connected</div>
                </div>
                <div className="p-2.5 rounded-lg bg-card border border-border">
                  <div className="text-[10px] text-muted-foreground">AI/ML API</div>
                  <div className={`font-bold mt-0.5 ${health.aiProviders?.aimlConfigured ? 'text-emerald-500' : 'text-amber-500'}`}>
                    {health.aiProviders?.aimlConfigured ? 'Configured' : 'Missing Key'}
                  </div>
                </div>
                <div className="p-2.5 rounded-lg bg-card border border-border">
                  <div className="text-[10px] text-muted-foreground">Featherless</div>
                  <div className={`font-bold mt-0.5 ${health.aiProviders?.featherlessConfigured ? 'text-emerald-500' : 'text-amber-500'}`}>
                    {health.aiProviders?.featherlessConfigured ? 'Configured' : 'Missing Key'}
                  </div>
                </div>
                <div className="p-2.5 rounded-lg bg-card border border-border">
                  <div className="text-[10px] text-muted-foreground">Storage</div>
                  <div className="font-bold text-foreground mt-0.5 truncate">{health.storage?.mode || 'local'}</div>
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-2 text-xs text-rose-500">
                <AlertCircle size={14} /> Backend unreachable at <code>{apiUrl || getApiUrl()}</code>
              </div>
            )}
          </section>

          {/* Theme */}
          <section className="flex items-center justify-between gap-4">
            <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Appearance</span>
            <div className="flex bg-secondary border border-border rounded-xl p-1 w-48">
              <button
                onClick={() => setDarkMode(false)}
                className={`flex-1 py-1.5 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 ${
                  !darkMode ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground'
                }`}
              >
                <Sun size={13} /> Light
              </button>
              <button
                onClick={() => setDarkMode(true)}
                className={`flex-1 py-1.5 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 ${
                  darkMode ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground'
                }`}
              >
                <Moon size={13} /> Dark
              </button>
            </div>
          </section>

          {/* Backend Endpoint Override */}
          <section className="space-y-1.5">
            <label className="text-xs font-bold text-muted-foreground uppercase tracking-wider flex items-center gap-1.5">
              <Globe size={13} /> Backend API URL Override (optional)
            </label>
            <input
              type="url"
              value={apiUrl}
              onChange={(e) => setApiUrl(e.target.value)}
              placeholder={process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001'}
              className="w-full px-3.5 py-2 rounded-xl border border-border bg-background text-foreground font-mono text-xs"
            />
          </section>
        </div>

        <div className="px-6 py-4 bg-secondary/20 border-t border-border flex items-center justify-between gap-2.5">
          <button
            onClick={handleSignOut}
            className="px-4 py-2 rounded-xl text-xs font-bold text-rose-500 hover:bg-rose-500/10 flex items-center gap-1.5 transition-colors"
          >
            <LogOut size={14} /> Sign Out
          </button>
          <div className="flex gap-2">
            <button onClick={onClose} className="px-4 py-2 rounded-xl text-xs font-semibold text-muted-foreground hover:bg-secondary">
              Cancel
            </button>
            <button
              onClick={handleSave}
              disabled={savingProfile}
              className="px-5 py-2 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white"
            >
              {savingProfile ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
