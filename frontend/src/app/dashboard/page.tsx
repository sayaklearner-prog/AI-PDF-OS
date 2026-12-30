'use client';

import React, { useEffect, useCallback, useRef } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEditorStore, PDFDocument } from '../../store/editorStore';
import { apiRequest, getAuthToken, clearAuthToken } from '../../lib/api';
import { toast } from '../../components/UI/Toast';
import HomeDashboard from '../../components/Dashboard/HomeDashboard';
import LeftSidebar from '../../components/Editor/LeftSidebar';
import PdfViewerEditor from '../../components/Editor/PdfViewerEditor';
import SettingsModal from '../../components/Dashboard/SettingsModal';
import WatermarkModal from '../../components/Editor/WatermarkModal';
import QrStudio from '../../components/QR/QrStudio';
import PdfToolsSuite from '../../components/Tools/PdfToolsSuite';
import {
  FolderOpen,
  Star,
  Settings,
  Shield,
  QrCode,
  Wrench,
  Search,
  Moon,
  Sun,
  Home,
  LogOut,
  Loader2,
} from 'lucide-react';
import { ExecutiveSummary } from '../../components/Dashboard/ExecutiveSummary';
import { ContractDashboard } from '../../components/Dashboard/ContractDashboard';
import { ClauseExplorer } from '../../components/Dashboard/ClauseExplorer';
import { ContractComparison } from '../../components/Dashboard/ContractComparison';
import { trackPendoEvent } from '../../lib/pendo';

export default function DashboardPage() {
  const {
    currentDocument,
    activeTab,
    dashboardView,
    setDashboardView,
    searchQuery,
    setSearchQuery,
    setDocumentsList,
    setIsLoadingDocs,
    showSettings,
    setShowSettings,
    userProfile,
    setUserProfile,
    darkMode,
    setDarkMode,
    toggleDarkMode,
  } = useEditorStore();

  const router = useRouter();
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [authChecked, setAuthChecked] = React.useState(false);

  // Hydrate theme
  useEffect(() => {
    const savedTheme = window.localStorage.getItem('pdfos_theme');
    if (savedTheme === 'light') setDarkMode(false);
    else setDarkMode(true);
  }, [setDarkMode]);

  // Enforce login before accessing the workspace
  useEffect(() => {
    let cancelled = false;
    const verifyAuth = async () => {
      const token = getAuthToken();
      if (!token) {
        router.replace('/?auth=login');
        return;
      }
      try {
        const res = await apiRequest<{ user: { name: string; email: string; role: string } }>('/auth/me');
        if (cancelled) return;
        setUserProfile({
          name: res.user.name,
          email: res.user.email,
          role: res.user.role === 'OWNER' ? 'Workspace Owner' : res.user.role === 'ADMIN' ? 'Admin' : 'Member',
        });
        setAuthChecked(true);
      } catch {
        if (cancelled) return;
        clearAuthToken();
        router.replace('/?auth=login');
      }
    };
    verifyAuth();

    const onExpired = () => {
      toast.warning('Session ended', 'Please sign in again with your Gmail ID and password.');
      router.replace('/?auth=login');
    };
    window.addEventListener('pdfos:auth-expired', onExpired);
    return () => {
      cancelled = true;
      window.removeEventListener('pdfos:auth-expired', onExpired);
    };
  }, [router, setUserProfile]);

  const handleSignOut = async () => {
    try {
      await apiRequest('/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    clearAuthToken();
    router.push('/');
  };

  const fetchDocuments = useCallback(async (silent = false) => {
    if (!authChecked) return;
    if (!silent) setIsLoadingDocs(true);
    try {
      const docs = await apiRequest<PDFDocument[]>('/documents');
      setDocumentsList(docs);
    } catch {
      if (!silent) {
        toast.warning('Backend offline', 'Could not fetch workspace documents. Check that the backend server is running.');
      }
    } finally {
      if (!silent) setIsLoadingDocs(false);
    }
  }, [authChecked, setDocumentsList, setIsLoadingDocs]);

  useEffect(() => {
    if (!authChecked) return;
    fetchDocuments(false);
    const id = setInterval(() => fetchDocuments(true), 15000);
    return () => clearInterval(id);
  }, [authChecked, fetchDocuments]);

  // ⌘K / Ctrl+K focuses search bar
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Monitor inbound QR scan events
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const urlParams = new URLSearchParams(window.location.search);
    const qrToken = urlParams.get('qr');
    if (qrToken) {
      window.history.replaceState({}, document.title, window.location.pathname);
      apiRequest('/qr/scan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: qrToken }),
      })
        .then(() => {
          trackPendoEvent("qr_code_scan_registered", {
            qrToken,
          });
          toast.success('QR Scan Registered', `Token ${qrToken} logged.`);
        })
        .catch(() => {});
    }
  }, []);

  const navItems: { id: 'documents' | 'starred' | 'qr' | 'tools'; label: string; icon: React.ReactNode; accent?: string }[] = [
    { id: 'documents', label: 'Documents', icon: <FolderOpen size={16} /> },
    { id: 'starred', label: 'Starred Files', icon: <Star size={16} /> },
    { id: 'qr', label: 'PDF to QR Studio', icon: <QrCode size={16} /> },
    { id: 'tools', label: 'PDF Toolkit', icon: <Wrench size={16} /> },
  ];

  const initials = (userProfile.name || 'U')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((n) => n[0]?.toUpperCase())
    .join('');

  if (!authChecked) {
    return (
      <div className="h-screen w-screen flex flex-col items-center justify-center bg-background text-foreground gap-3">
        <Loader2 size={28} className="animate-spin text-indigo-500" />
        <p className="text-xs font-medium text-muted-foreground">Verifying your session...</p>
      </div>
    );
  }

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-background text-foreground">
      {/* Global Sidebar (Dashboard Mode Only) */}
      {!currentDocument && (
        <aside className="w-64 shrink-0 border-r border-border flex flex-col h-full bg-white/80 dark:bg-[#0b0f19]/90 backdrop-blur-xl select-none text-sm z-40">
          <div className="p-5 border-b border-border flex items-center justify-between">
            <Link href="/" className="font-black text-lg tracking-tight text-foreground flex items-center gap-2.5">
              <span className="w-8 h-8 rounded-xl bg-gradient-to-tr from-indigo-600 to-cyan-500 text-white flex items-center justify-center font-black text-sm shadow-lg shadow-indigo-500/25">
                P
              </span>
              PDF OS
            </Link>
            <span className="text-[10px] bg-secondary font-bold px-2 py-0.5 rounded-md text-muted-foreground border border-border">
              v2.0
            </span>
          </div>

          <div className="flex-1 p-3.5 space-y-1">
            <span className="px-3 text-[10px] font-bold text-muted-foreground uppercase tracking-widest block mb-2 mt-1">
              Workspace
            </span>
            {navItems.map((item) => {
              const active = dashboardView === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setDashboardView(item.id)}
                  className={`w-full text-left py-2.5 px-3 rounded-xl font-semibold flex items-center gap-3 transition-all ${
                    active
                      ? 'bg-indigo-600 text-white shadow-md shadow-indigo-500/20'
                      : 'text-muted-foreground hover:text-foreground hover:bg-secondary/80 dark:hover:bg-white/5'
                  }`}
                >
                  {item.icon}
                  {item.label}
                </button>
              );
            })}

            <div className="h-px bg-border my-4 mx-2" />

            <button
              onClick={() => setShowSettings(true)}
              className="w-full text-left py-2.5 px-3 rounded-xl font-medium text-muted-foreground hover:text-foreground hover:bg-secondary/80 dark:hover:bg-white/5 flex items-center gap-3 transition-colors"
            >
              <Settings size={16} /> Settings & Status
            </button>
            <Link
              href="/"
              className="w-full text-left py-2.5 px-3 rounded-xl font-medium text-muted-foreground hover:text-foreground hover:bg-secondary/80 dark:hover:bg-white/5 flex items-center gap-3 transition-colors"
            >
              <Home size={16} /> Landing Page
            </Link>
          </div>

          <div className="p-3.5 border-t border-border bg-secondary/20 dark:bg-black/20 flex items-center gap-1.5">
            <button
              onClick={() => setShowSettings(true)}
              className="flex items-center gap-2.5 hover:bg-secondary/70 dark:hover:bg-white/5 p-2 rounded-xl transition-colors flex-1 min-w-0 text-left"
              title="Open profile & password settings"
            >
              <div className="w-8 h-8 rounded-full bg-gradient-to-tr from-indigo-500 to-purple-500 text-white flex items-center justify-center font-bold text-xs shrink-0">
                {initials}
              </div>
              <div className="flex flex-col flex-1 overflow-hidden">
                <span className="font-bold text-foreground text-xs truncate">{userProfile.name}</span>
                <span className="text-[10px] text-muted-foreground font-medium truncate">{userProfile.email}</span>
              </div>
            </button>
            <button
              onClick={handleSignOut}
              className="p-2 rounded-xl text-muted-foreground hover:text-rose-500 hover:bg-rose-500/10 transition-colors shrink-0"
              title="Sign Out"
            >
              <LogOut size={15} />
            </button>
          </div>
        </aside>
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col h-full overflow-hidden min-w-0">
        {currentDocument ? (
          <div className="flex-1 flex overflow-hidden min-h-0">
            <LeftSidebar />
            {activeTab === 'summary' ? (
              <div className="flex-1 overflow-y-auto bg-background p-6 md:p-8 flex flex-col gap-6">
                <ContractDashboard documentId={currentDocument.id} />
                <ExecutiveSummary documentId={currentDocument.id} />
                <ClauseExplorer documentId={currentDocument.id} />
              </div>
            ) : activeTab === 'compare' ? (
              <div className="flex-1 overflow-y-auto bg-background p-6 md:p-8">
                <ContractComparison />
              </div>
            ) : (
              <PdfViewerEditor />
            )}
          </div>
        ) : (
          <div className="flex-1 flex flex-col h-full overflow-hidden">
            {/* Top Header */}
            <header className="h-16 shrink-0 border-b border-border bg-white/70 dark:bg-[#0c101a]/70 backdrop-blur-md px-6 flex items-center justify-between gap-4 z-30">
              <div className="flex items-center gap-2 bg-secondary/70 dark:bg-white/5 border border-border px-3 py-2 rounded-xl max-w-md w-full">
                <Search size={14} className="text-muted-foreground shrink-0" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    if (dashboardView === 'qr' || dashboardView === 'tools') {
                      setDashboardView('documents');
                    }
                  }}
                  placeholder="Search documents..."
                  className="bg-transparent border-none text-xs text-foreground focus:outline-none placeholder:text-muted-foreground w-full"
                />
                <span className="text-[10px] text-muted-foreground font-mono font-bold px-1.5 py-0.5 rounded bg-background border border-border shrink-0">
                  ⌘K
                </span>
              </div>

              <div className="flex items-center gap-2.5 shrink-0">
                <span className="hidden sm:flex text-[11px] text-emerald-600 dark:text-emerald-400 font-bold items-center gap-1.5 bg-emerald-500/10 px-3 py-1 rounded-full border border-emerald-500/20">
                  <Shield size={13} /> Local & Cloud Ready
                </span>
                <button
                  onClick={toggleDarkMode}
                  className="p-2 rounded-xl border border-border bg-card hover:bg-secondary text-foreground transition-colors"
                  title={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
                >
                  {darkMode ? <Sun size={16} /> : <Moon size={16} />}
                </button>
              </div>
            </header>

            {dashboardView === 'qr' && <QrStudio onRefreshDocs={() => fetchDocuments(true)} />}
            {dashboardView === 'tools' && <PdfToolsSuite />}
            {(dashboardView === 'documents' || dashboardView === 'starred') && (
              <HomeDashboard
                filterStarred={dashboardView === 'starred'}
                onRefresh={() => fetchDocuments(true)}
              />
            )}
          </div>
        )}
      </div>

      {showSettings && <SettingsModal onClose={() => setShowSettings(false)} />}
      <WatermarkModal />
    </div>
  );
}
