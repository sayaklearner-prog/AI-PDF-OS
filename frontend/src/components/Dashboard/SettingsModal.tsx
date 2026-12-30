'use client';

import React, { useState, useEffect } from 'react';
import { useEditorStore } from '../../store/editorStore';
import { getApiUrl } from '../../lib/api';
import { toast } from '../UI/Toast';
import { Moon, Sun, X, Server, CheckCircle2, AlertCircle, Globe, RefreshCw } from 'lucide-react';

interface SettingsModalProps {
  onClose: () => void;
}

export default function SettingsModal({ onClose }: SettingsModalProps) {
  const { userProfile, setUserProfile, darkMode, setDarkMode } = useEditorStore();

  const [name, setName] = useState(userProfile.name);
  const [email, setEmail] = useState(userProfile.email);
  const [role, setRole] = useState(userProfile.role);
  const [apiUrl, setApiUrl] = useState('');
  const [health, setHealth] = useState<any>(null);
  const [checking, setChecking] = useState(false);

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

  const handleSave = () => {
    setUserProfile({ name: name.trim() || 'User', email: email.trim(), role });
    if (typeof window !== 'undefined') {
      if (apiUrl.trim()) {
        window.localStorage.setItem('pdfos_api_url', apiUrl.trim().replace(/\/$/, ''));
      } else {
        window.localStorage.removeItem('pdfos_api_url');
      }
    }
    toast.success('Settings saved', 'Your workspace preferences have been updated.');
    onClose();
  };

  return (
    <div className="fixed inset-0 bg-black/70 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="w-full max-w-xl rounded-2xl bg-card border border-border shadow-2xl flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-border bg-secondary/30 dark:bg-white/[0.02]">
          <div>
            <h3 className="font-bold text-lg text-foreground">Settings & System Status</h3>
            <p className="text-xs text-muted-foreground">Profile, theme, backend endpoint, and live service health.</p>
          </div>
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground p-1.5 rounded-lg hover:bg-secondary">
            <X size={18} />
          </button>
        </div>

        <div className="p-6 overflow-y-auto max-h-[72vh] space-y-6">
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
                  <div className="text-[10px] text-muted-foreground">QR Links</div>
                  <div className="font-bold text-foreground mt-0.5">{health.counts?.qrCodes ?? 0} saved</div>
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-2 text-xs text-rose-500">
                <AlertCircle size={14} /> Backend unreachable at <code>{apiUrl || getApiUrl()}</code>
              </div>
            )}
          </section>

          {/* Profile */}
          <section className="space-y-3">
            <h4 className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Profile</h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium text-muted-foreground block mb-1">Full Name</label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl border border-border bg-background text-foreground text-sm"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-muted-foreground block mb-1">Email</label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl border border-border bg-background text-foreground text-sm"
                />
              </div>
            </div>
          </section>

          {/* Role & Theme */}
          <section className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="text-xs font-medium text-muted-foreground block mb-1">Role</label>
              <select
                value={role}
                onChange={(e) => setRole(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl border border-border bg-background text-foreground text-sm"
              >
                <option value="Workspace Owner">Workspace Owner</option>
                <option value="Legal Reviewer">Legal Reviewer</option>
                <option value="Editor">Editor</option>
                <option value="Viewer">Viewer</option>
              </select>
            </div>
            <div>
              <label className="text-xs font-medium text-muted-foreground block mb-1">Appearance</label>
              <div className="flex bg-secondary border border-border rounded-xl p-1">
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
            <p className="text-[11px] text-muted-foreground">
              Leave blank to use the default configured server (<code>{process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001'}</code>). AI provider keys are stored securely on the backend server via environment variables.
            </p>
          </section>
        </div>

        <div className="px-6 py-4 bg-secondary/20 border-t border-border flex justify-end gap-2.5">
          <button onClick={onClose} className="px-4 py-2 rounded-xl text-xs font-semibold text-muted-foreground hover:bg-secondary">
            Cancel
          </button>
          <button onClick={handleSave} className="px-5 py-2 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-500 text-white">
            Save Changes
          </button>
        </div>
      </div>
    </div>
  );
}
