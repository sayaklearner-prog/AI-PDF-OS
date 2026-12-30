'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useEditorStore } from '../../store/editorStore';
import { authFetch, apiRequest, copyToClipboard, triggerBlobDownload } from '../../lib/api';
import { toast } from '../UI/Toast';
import {
  QrCode,
  Zap,
  RefreshCw,
  FileText,
  ArrowRightLeft,
  Bot,
  ArrowLeft,
  FileEdit,
  Download,
  Copy,
  ExternalLink,
  Stamp,
  Check,
  Sparkles,
} from 'lucide-react';
import ChatSidebar from '../AI/ChatSidebar';
import SidebarSummary from '../Dashboard/SidebarSummary';
import { motion } from 'framer-motion';
import { trackPendoEvent } from '../../lib/pendo';

export default function LeftSidebar() {
  const {
    currentDocument,
    setCurrentDocument,
    activeTab,
    setActiveTab,
    qrConfig,
    setQrConfig,
    setActiveTool,
  } = useEditorStore();

  const [isGenerating, setIsGenerating] = useState(false);
  const [copied, setCopied] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadExistingQr = useCallback(async () => {
    if (!currentDocument) return;
    try {
      const campaigns = await apiRequest<any[]>('/qr');
      const match = campaigns.find((c) => c.documentId === currentDocument.id);
      if (match) {
        setQrConfig({
          qrToken: match.token,
          qrCodeDataUrl: match.qrCodeDataUrl,
          redirectUrl: match.scanUrl,
          label: match.label,
          scanCount: match.scanCount,
          isActive: match.isActive,
          hasPassword: match.hasPassword,
          expiresAt: match.expiresAt,
        });
      }
    } catch {
      // silent
    }
  }, [currentDocument?.id, setQrConfig]);

  useEffect(() => {
    loadExistingQr();
  }, [loadExistingQr]);

  const publishDocumentToQr = async () => {
    if (!currentDocument) return;
    setIsGenerating(true);
    setErrorMsg(null);
    try {
      let data: any;
      if (currentDocument.fileData && currentDocument.fileData.byteLength > 0) {
        const blob = new Blob([currentDocument.fileData.slice(0)], { type: 'application/pdf' });
        const formData = new FormData();
        formData.append('files', blob, currentDocument.title);
        formData.append('docId', currentDocument.id);
        formData.append('label', currentDocument.title.replace(/\.pdf$/i, ''));

        data = await apiRequest('/documents/publish', {
          method: 'POST',
          body: formData,
        });
      } else {
        const campaign = await apiRequest('/qr/create', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            documentId: currentDocument.id,
            label: currentDocument.title.replace(/\.pdf$/i, ''),
          }),
        });
        data = {
          token: campaign.token,
          qrCodeDataUrl: campaign.qrCodeDataUrl,
          redirectUrl: campaign.scanUrl,
          label: campaign.label,
          campaign,
        };
      }

      setQrConfig({
        qrToken: data.token,
        qrCodeDataUrl: data.qrCodeDataUrl,
        redirectUrl: data.redirectUrl || data.scanUrl,
        label: data.label || currentDocument.title,
        scanCount: data.campaign?.scanCount ?? 0,
        isActive: true,
      });
      trackPendoEvent("document_published_to_qr", {
        documentId: currentDocument.id,
        documentTitle: currentDocument.title,
        qrToken: data.token,
        redirectUrl: data.redirectUrl || data.scanUrl,
        success: true,
      });
      toast.success('QR code generated!', 'Your PDF now has a live scannable link.');
    } catch (error: any) {
      trackPendoEvent("document_published_to_qr", {
        documentId: currentDocument.id,
        documentTitle: currentDocument.title,
        success: false,
      });
      const msg = error?.message || 'Failed to publish document to QR.';
      setErrorMsg(msg);
      toast.error('QR generation failed', msg);
    } finally {
      setIsGenerating(false);
    }
  };

  useEffect(() => {
    if (!qrConfig.qrToken) return;
    const fetchStats = async () => {
      try {
        const data = await apiRequest<any>(`/qr/stats/${qrConfig.qrToken}`);
        if (data?.exists) {
          setQrConfig({
            scanCount: data.scanCount ?? 0,
            isActive: data.isActive ?? true,
            redirectUrl: data.scanUrl || qrConfig.redirectUrl,
          });
        }
      } catch {
        // ignore
      }
    };
    fetchStats();
    const interval = setInterval(fetchStats, 4000);
    return () => clearInterval(interval);
  }, [qrConfig.qrToken]);

  const handleDownloadQr = async (format: 'png' | 'svg') => {
    if (!qrConfig.qrToken) return;
    try {
      const res = await authFetch(`/qr/${qrConfig.qrToken}/image?format=${format}&size=1024`);
      if (!res.ok) throw new Error('Download failed');
      const blob = await res.blob();
      const safeName = (currentDocument?.title || 'document').replace(/\.pdf$/i, '').replace(/[^a-zA-Z0-9_-]/g, '_');
      triggerBlobDownload(blob, `${safeName}_qr.${format}`);
    } catch (err: any) {
      toast.error('Download failed', err?.message);
    }
  };

  const tabsList: { tab: 'editor' | 'ai' | 'summary' | 'compare' | 'qr'; label: string; icon: React.ReactNode }[] = [
    { tab: 'editor', label: 'Edit', icon: <FileEdit size={18} /> },
    { tab: 'ai', label: 'Copilot', icon: <Bot size={18} /> },
    { tab: 'summary', label: 'Summary', icon: <FileText size={18} /> },
    { tab: 'compare', label: 'Compare', icon: <ArrowRightLeft size={18} /> },
    { tab: 'qr', label: 'QR', icon: <QrCode size={18} /> },
  ];

  const showDrawer = activeTab === 'ai' || activeTab === 'summary' || activeTab === 'qr';

  return (
    <div className="flex h-full select-none text-xs border-r border-border bg-white/80 dark:bg-[#0b0f19]/90 backdrop-blur-xl z-20 shrink-0">
      {/* Narrow Icon Rail */}
      <div className="w-[72px] border-r border-border bg-slate-50/90 dark:bg-[#080b13] flex flex-col gap-2 p-2.5 items-center py-4">
        <button
          onClick={() => setCurrentDocument(null)}
          className="w-11 h-11 rounded-xl bg-secondary hover:bg-indigo-600 hover:text-white text-muted-foreground mb-2 flex items-center justify-center transition-colors"
          title="Back to Dashboard"
        >
          <ArrowLeft size={18} />
        </button>

        <div className="w-8 h-px bg-border mb-1" />

        {tabsList.map((t) => {
          const isActive = activeTab === t.tab;
          return (
            <motion.button
              whileHover={{ scale: 1.04 }}
              whileTap={{ scale: 0.96 }}
              key={t.tab}
              onClick={() => setActiveTab(t.tab)}
              className={`w-full py-2.5 rounded-xl transition-all flex flex-col items-center justify-center gap-1 relative ${
                isActive
                  ? 'text-indigo-600 dark:text-white bg-indigo-500/15 dark:bg-white/10 border border-indigo-500/30 dark:border-white/10'
                  : 'text-muted-foreground hover:text-foreground hover:bg-secondary/70 dark:hover:bg-white/5'
              }`}
              title={t.label}
            >
              {isActive && (
                <motion.div
                  layoutId="editorTabIndicator"
                  className="absolute left-0 top-1/2 -translate-y-1/2 w-1 h-6 bg-indigo-500 rounded-r-full"
                />
              )}
              {t.icon}
              <span className="text-[9.5px] font-bold tracking-wide uppercase">{t.label}</span>
            </motion.button>
          );
        })}

        <div className="mt-auto w-9 h-9 rounded-xl bg-gradient-to-tr from-indigo-600 to-cyan-500 flex items-center justify-center text-white shadow-md">
          <Sparkles size={16} />
        </div>
      </div>

      {/* Expandable Context Drawer */}
      {showDrawer && (
        <div className="w-80 flex flex-col overflow-hidden bg-transparent">
          {activeTab === 'ai' && <ChatSidebar />}

          {activeTab === 'summary' && currentDocument && (
            <div className="flex-1 overflow-y-auto">
              <SidebarSummary documentId={currentDocument.id} />
            </div>
          )}

          {activeTab === 'qr' && (
            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              <div>
                <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
                  <QrCode size={16} className="text-indigo-500" />
                  Document QR Code
                </h3>
                <p className="text-[11px] text-muted-foreground mt-0.5 truncate">
                  {currentDocument?.title}
                </p>
              </div>

              <div className="rounded-2xl border border-border bg-secondary/30 dark:bg-white/5 p-5 flex flex-col items-center space-y-4">
                {qrConfig.qrCodeDataUrl ? (
                  <>
                    <div className="bg-white p-3 rounded-xl shadow-lg border border-slate-200">
                      <img src={qrConfig.qrCodeDataUrl} alt="Document QR Code" className="w-40 h-40 object-contain" />
                    </div>

                    <div className="w-full grid grid-cols-2 gap-2.5">
                      <div className="bg-card p-3 rounded-xl border border-border text-center">
                        <span className="text-[10px] text-muted-foreground uppercase font-bold">Total Scans</span>
                        <div className="text-2xl font-black text-indigo-500 dark:text-cyan-400 mt-0.5">
                          {qrConfig.scanCount}
                        </div>
                      </div>
                      <div className="bg-card p-3 rounded-xl border border-border flex flex-col items-center justify-center">
                        <span className="text-[10px] text-muted-foreground uppercase font-bold mb-1">Status</span>
                        <span className={`text-xs font-bold flex items-center gap-1 ${qrConfig.isActive ? 'text-emerald-500' : 'text-amber-500'}`}>
                          <Zap size={12} className={qrConfig.isActive ? 'fill-emerald-500' : ''} />
                          {qrConfig.isActive ? 'LIVE' : 'PAUSED'}
                        </span>
                      </div>
                    </div>

                    <div className="w-full space-y-2">
                      <button
                        onClick={async () => {
                          const ok = await copyToClipboard(qrConfig.redirectUrl);
                          if (ok) {
                            setCopied(true);
                            toast.success('QR link copied');
                            setTimeout(() => setCopied(false), 1600);
                          }
                        }}
                        className="w-full py-2 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold flex items-center justify-center gap-1.5"
                      >
                        {copied ? <Check size={13} /> : <Copy size={13} />}
                        {copied ? 'Copied Link!' : 'Copy Shareable Link'}
                      </button>

                      <div className="grid grid-cols-2 gap-2">
                        <button
                          onClick={() => handleDownloadQr('png')}
                          className="py-2 rounded-xl border border-border bg-card hover:bg-secondary text-foreground font-semibold flex items-center justify-center gap-1"
                        >
                          <Download size={12} /> PNG
                        </button>
                        <button
                          onClick={() => handleDownloadQr('svg')}
                          className="py-2 rounded-xl border border-border bg-card hover:bg-secondary text-foreground font-semibold flex items-center justify-center gap-1"
                        >
                          <Download size={12} /> SVG
                        </button>
                      </div>

                      <button
                        onClick={() => {
                          setActiveTool('qr');
                          setActiveTab('editor');
                          toast.info('Click on the PDF page', 'Drop your QR stamp wherever you want.');
                        }}
                        className="w-full py-2 rounded-xl bg-purple-500/15 border border-purple-500/30 text-purple-600 dark:text-purple-300 hover:bg-purple-500/25 font-semibold flex items-center justify-center gap-1.5"
                      >
                        <Stamp size={13} /> Stamp onto PDF Page
                      </button>

                      <a
                        href={qrConfig.redirectUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="w-full py-2 rounded-xl border border-border hover:bg-secondary text-foreground font-semibold flex items-center justify-center gap-1.5"
                      >
                        <ExternalLink size={12} /> Open Live Viewer
                      </a>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="w-20 h-20 rounded-2xl bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center text-indigo-400">
                      <QrCode size={36} />
                    </div>
                    <p className="text-center text-xs text-muted-foreground leading-relaxed">
                      Create a dynamic, scannable QR code linked to this PDF with live scan tracking.
                    </p>
                    {errorMsg && (
                      <div className="w-full p-2.5 rounded-lg bg-red-500/10 border border-red-500/30 text-red-500 text-[11px]">
                        {errorMsg}
                      </div>
                    )}
                    <button
                      onClick={publishDocumentToQr}
                      disabled={isGenerating}
                      className="w-full py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 text-white font-bold shadow-lg flex items-center justify-center gap-2 disabled:opacity-50"
                    >
                      {isGenerating ? <RefreshCw size={14} className="animate-spin" /> : <Zap size={14} />}
                      {isGenerating ? 'Generating...' : 'Generate Live QR'}
                    </button>
                  </>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
