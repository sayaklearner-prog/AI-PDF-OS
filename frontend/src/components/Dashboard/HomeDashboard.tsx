'use client';

import React, { useState, useEffect } from 'react';
import { useEditorStore, PDFDocument } from '../../store/editorStore';
import { apiRequest } from '../../lib/api';
import { toast } from '../UI/Toast';
import { motion } from 'framer-motion';
import {
  FileText,
  Star,
  Trash2,
  Upload,
  Sparkles,
  Folder,
  ShieldAlert,
  ArrowRightLeft,
  Bot,
  QrCode,
  Wrench,
  Loader2,
  FileEdit,
  AlertTriangle,
  CheckCircle2,
  Clock,
} from 'lucide-react';
import { trackPendoEvent } from '../../lib/pendo';

export default function HomeDashboard({
  filterStarred = false,
  onRefresh,
}: {
  filterStarred?: boolean;
  onRefresh: () => void;
}) {
  const {
    documentsList,
    setDocumentsList,
    setCurrentDocument,
    setActiveTab,
    setDashboardView,
    searchQuery,
    isLoadingDocs,
  } = useEditorStore();

  const [isDragging, setIsDragging] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [autoAnalyze, setAutoAnalyze] = useState(true);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const handleOpenDoc = (doc: PDFDocument, tab: 'editor' | 'summary' | 'ai' | 'compare' | 'qr' = 'editor') => {
    setCurrentDocument(doc);
    setActiveTab(tab);
  };

  const handleDeleteDoc = async (e: React.MouseEvent, doc: PDFDocument) => {
    e.stopPropagation();
    try {
      await apiRequest(`/documents/${doc.id}`, { method: 'DELETE' });
      trackPendoEvent("document_deleted", {
        documentId: doc.id,
        documentTitle: doc.title,
        documentPageCount: doc.pageCount,
        documentFileSize: doc.fileSize,
      });
      setDocumentsList(documentsList.filter((d) => d.id !== doc.id));
      toast.success('Document deleted', doc.title);
    } catch (err: any) {
      toast.error('Delete failed', err?.message);
    }
  };

  const handleToggleStar = async (e: React.MouseEvent, doc: PDFDocument) => {
    e.stopPropagation();
    try {
      const updated = await apiRequest<PDFDocument>(`/documents/${doc.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isStarred: !doc.isStarred }),
      });
      setDocumentsList(documentsList.map((d) => (d.id === doc.id ? updated : d)));
    } catch (err: any) {
      toast.error('Could not update star', err?.message);
    }
  };

  const handleUploadFile = async (file: File | undefined, uploadMethod: string = 'file_picker') => {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.pdf') && file.type !== 'application/pdf') {
      toast.warning('PDF required', 'Please upload a valid .pdf file.');
      return;
    }

    setIsUploading(true);
    try {
      const ab = await file.arrayBuffer();
      const fd = new FormData();
      fd.append('files', file);

      const created = await apiRequest<PDFDocument>('/documents/upload', {
        method: 'POST',
        body: fd,
      });

      if (autoAnalyze) {
        trackPendoEvent("contract_analysis_triggered", {
          documentId: created.id,
          fileName: file.name,
        });
        apiRequest(`/ai/contracts/${created.id}/analyze`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ filename: file.name }),
        }).catch(() => {});
      }

      const fullDoc: PDFDocument = { ...created, fileData: ab };
      setDocumentsList([fullDoc, ...documentsList]);
      trackPendoEvent("document_uploaded", {
        documentId: created.id,
        fileName: file.name,
        fileSizeMB: Number((file.size / (1024 * 1024)).toFixed(2)),
        pageCount: created.pageCount,
        uploadMethod,
      });
      toast.success(
        'PDF uploaded!',
        autoAnalyze ? 'AI analysis started in the background.' : 'Ready to edit or convert to QR.',
      );
      handleOpenDoc(fullDoc, 'editor');
      onRefresh();
    } catch (err: any) {
      toast.error('Upload failed', err?.message);
    } finally {
      setIsUploading(false);
    }
  };

  const filteredDocs = documentsList.filter((d) => {
    if (filterStarred && !d.isStarred) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      return (
        d.title.toLowerCase().includes(q) ||
        (d.contractType || '').toLowerCase().includes(q)
      );
    }
    return true;
  });

  // Real live KPI stats from DB
  const totalDocs = documentsList.length;
  const analyzedDocs = documentsList.filter((d) => d.analysisStatus === 'COMPLETED').length;
  const totalRisks = documentsList.reduce((acc, d) => acc + (d.highRiskCount || 0), 0);
  const totalScans = documentsList.reduce((acc, d) => acc + (d.totalQrScans || 0), 0);

  const renderStatusBadge = (doc: PDFDocument) => {
    if (doc.fileExists === false) {
      return (
        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-amber-500/15 text-amber-500 border border-amber-500/30 flex items-center gap-1">
          <AlertTriangle size={10} /> Re-upload
        </span>
      );
    }
    switch (doc.analysisStatus) {
      case 'COMPLETED':
        return (
          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-emerald-500/15 text-emerald-500 border border-emerald-500/25 flex items-center gap-1">
            <CheckCircle2 size={10} /> Analyzed
          </span>
        );
      case 'PROCESSING':
        return (
          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-indigo-500/15 text-indigo-400 border border-indigo-500/25 flex items-center gap-1">
            <Loader2 size={10} className="animate-spin" /> {doc.analysisProgress || 10}%
          </span>
        );
      case 'FAILED':
        return (
          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-red-500/15 text-red-400 border border-red-500/25">
            AI Failed
          </span>
        );
      default:
        return (
          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-secondary text-muted-foreground border border-border flex items-center gap-1">
            <Clock size={10} /> Ready
          </span>
        );
    }
  };

  return (
    <div className="flex-1 flex flex-col p-6 md:p-8 overflow-y-auto space-y-8">
      {/* HERO UPLOAD COMMAND CENTER (hidden in Starred view for clarity) */}
      {!filterStarred && (
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          className="relative rounded-3xl overflow-hidden p-7 md:p-9 flex flex-col lg:flex-row justify-between items-center gap-8 bg-gradient-to-br from-indigo-950/90 via-slate-900 to-purple-950/80 border border-white/10 shadow-2xl text-white"
        >
          <div className="absolute -top-24 -right-24 w-80 h-80 bg-indigo-500/20 rounded-full blur-[90px] pointer-events-none" />
          <div className="absolute -bottom-24 -left-24 w-72 h-72 bg-cyan-500/15 rounded-full blur-[90px] pointer-events-none" />

          <div className="relative z-10 max-w-xl space-y-4">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 border border-white/15 text-xs font-semibold text-indigo-200">
              <Sparkles size={12} className="text-indigo-300" />
              All-in-One PDF Workspace
            </div>
            <h1 className="text-3xl md:text-4xl font-extrabold tracking-tight leading-tight">
              Edit PDFs, run AI audits &{' '}
              <span className="text-transparent bg-clip-text bg-gradient-to-r from-indigo-300 via-purple-300 to-cyan-300">
                share via dynamic QR.
              </span>
            </h1>
            <p className="text-sm text-slate-300 leading-relaxed">
              Upload any document to annotate, e-sign, analyze risks with AI agents, or turn it straight into a trackable QR code.
            </p>
            <div className="flex flex-wrap gap-2.5 pt-1">
              <button
                onClick={() => setDashboardView('qr')}
                className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-xs font-bold flex items-center gap-1.5 transition-colors"
              >
                <QrCode size={14} className="text-cyan-300" /> Open PDF-to-QR Studio
              </button>
              <button
                onClick={() => setDashboardView('tools')}
                className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-xs font-bold flex items-center gap-1.5 transition-colors"
              >
                <Wrench size={14} className="text-purple-300" /> Merge / Split / Compress
              </button>
            </div>
          </div>

          <div className="relative z-10 w-full lg:w-[340px] space-y-3">
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                handleUploadFile(e.dataTransfer.files?.[0], 'drag_drop');
              }}
              className={`p-7 rounded-2xl border-2 border-dashed transition-all flex flex-col items-center text-center justify-center min-h-[190px] ${
                isDragging
                  ? 'border-cyan-400 bg-cyan-500/15 scale-[1.02]'
                  : 'border-white/25 bg-black/25 hover:border-indigo-400/70'
              }`}
            >
              {isUploading ? (
                <div className="flex flex-col items-center gap-3">
                  <Loader2 size={36} className="text-indigo-300 animate-spin" />
                  <span className="font-bold text-sm">Uploading PDF...</span>
                </div>
              ) : (
                <>
                  <input
                    type="file"
                    id="hero-pdf-upload"
                    accept=".pdf,application/pdf"
                    className="hidden"
                    onChange={(e) => handleUploadFile(e.target.files?.[0])}
                  />
                  <label htmlFor="hero-pdf-upload" className="cursor-pointer flex flex-col items-center gap-3">
                    <div className="w-14 h-14 rounded-2xl bg-gradient-to-tr from-indigo-500 to-purple-500 flex items-center justify-center shadow-lg shadow-indigo-500/30">
                      <Upload size={22} className="text-white" />
                    </div>
                    <div>
                      <span className="block font-bold text-base">Upload PDF Document</span>
                      <span className="block text-xs text-slate-300 mt-0.5">Drag & drop or browse (up to 50 MB)</span>
                    </div>
                  </label>
                </>
              )}
            </div>
            <label className="flex items-center justify-center gap-2 text-xs text-slate-300 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={autoAnalyze}
                onChange={(e) => setAutoAnalyze(e.target.checked)}
                className="accent-indigo-500 rounded"
              />
              Run AI contract analysis automatically on upload
            </label>
          </div>
        </motion.div>
      )}

      {/* LIVE KPI STATS */}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
        {[
          { title: 'Total Documents', value: totalDocs, icon: FileText, color: 'text-indigo-500 dark:text-indigo-400', bg: 'bg-indigo-500/10' },
          { title: 'AI Analyzed', value: analyzedDocs, icon: Bot, color: 'text-emerald-500 dark:text-emerald-400', bg: 'bg-emerald-500/10' },
          { title: 'High/Critical Risks', value: totalRisks, icon: ShieldAlert, color: 'text-rose-500 dark:text-rose-400', bg: 'bg-rose-500/10' },
          { title: 'Live QR Scans', value: totalScans, icon: QrCode, color: 'text-cyan-500 dark:text-cyan-400', bg: 'bg-cyan-500/10' },
        ].map((stat) => (
          <div key={stat.title} className="glass-card p-5 rounded-2xl flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold text-muted-foreground">{stat.title}</p>
              <h3 className="text-3xl font-black text-foreground mt-1">{stat.value}</h3>
            </div>
            <div className={`w-11 h-11 rounded-xl ${stat.bg} flex items-center justify-center ${stat.color}`}>
              <stat.icon size={20} />
            </div>
          </div>
        ))}
      </div>

      {/* DOCUMENT GRID */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-bold text-foreground flex items-center gap-2">
            {filterStarred ? <Star className="text-amber-400 fill-amber-400" size={20} /> : <Folder className="text-indigo-400" size={20} />}
            {filterStarred ? 'Starred Documents' : 'Your Documents'}
            <span className="text-xs font-semibold text-muted-foreground ml-1">({filteredDocs.length})</span>
          </h2>
        </div>

        {isLoadingDocs ? (
          <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-5">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-44 rounded-2xl border border-border bg-secondary/40 animate-pulse" />
            ))}
          </div>
        ) : filteredDocs.length > 0 ? (
          <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-5">
            {filteredDocs.map((doc) => (
              <motion.div
                whileHover={{ y: -3 }}
                key={doc.id}
                className="group relative flex flex-col glass-card rounded-2xl overflow-hidden transition-all hover:border-indigo-500/40"
              >
                <div className="p-5 flex-1 cursor-pointer" onClick={() => handleOpenDoc(doc, 'editor')}>
                  <div className="flex justify-between items-start gap-2 mb-3">
                    <div className="p-2.5 bg-indigo-500/15 rounded-xl text-indigo-500 dark:text-indigo-400">
                      <FileText size={18} />
                    </div>
                    <div className="flex items-center gap-1.5">
                      {renderStatusBadge(doc)}
                      <button
                        onClick={(e) => handleToggleStar(e, doc)}
                        className="p-1.5 rounded-lg hover:bg-secondary text-muted-foreground transition-colors"
                        title={doc.isStarred ? 'Unstar' : 'Star document'}
                      >
                        <Star size={14} className={doc.isStarred ? 'text-amber-400 fill-amber-400' : ''} />
                      </button>
                      <button
                        onClick={(e) => handleDeleteDoc(e, doc)}
                        className="p-1.5 rounded-lg hover:bg-red-500/15 text-muted-foreground hover:text-red-500 transition-colors"
                        title="Delete document"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                  <h3 className="text-base font-bold text-foreground truncate" title={doc.title}>
                    {doc.title}
                  </h3>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground mt-1.5">
                    <span>{doc.fileSize}</span>
                    <span>•</span>
                    <span>{doc.pageCount} pg{doc.pageCount === 1 ? '' : 's'}</span>
                    <span>•</span>
                    <span>{mounted ? new Date(doc.createdAt).toLocaleDateString() : ''}</span>
                    {(doc.qrCount || 0) > 0 && (
                      <>
                        <span>•</span>
                        <span className="text-cyan-500 font-semibold">{doc.totalQrScans || 0} QR scan{doc.totalQrScans === 1 ? '' : 's'}</span>
                      </>
                    )}
                  </div>
                </div>

                <div className="px-3 py-2.5 bg-secondary/40 dark:bg-black/25 border-t border-border grid grid-cols-5 gap-1">
                  <button
                    onClick={() => handleOpenDoc(doc, 'editor')}
                    className="flex flex-col items-center gap-1 py-1.5 rounded-lg hover:bg-card text-muted-foreground hover:text-foreground transition-colors"
                  >
                    <FileEdit size={14} className="text-indigo-400" />
                    <span className="text-[9.5px] font-bold uppercase">Edit</span>
                  </button>
                  <button
                    onClick={() => handleOpenDoc(doc, 'qr')}
                    className="flex flex-col items-center gap-1 py-1.5 rounded-lg hover:bg-card text-muted-foreground hover:text-foreground transition-colors"
                  >
                    <QrCode size={14} className="text-cyan-400" />
                    <span className="text-[9.5px] font-bold uppercase">QR</span>
                  </button>
                  <button
                    onClick={() => handleOpenDoc(doc, 'summary')}
                    className="flex flex-col items-center gap-1 py-1.5 rounded-lg hover:bg-card text-muted-foreground hover:text-foreground transition-colors"
                  >
                    <ShieldAlert size={14} className="text-amber-400" />
                    <span className="text-[9.5px] font-bold uppercase">Summary</span>
                  </button>
                  <button
                    onClick={() => handleOpenDoc(doc, 'ai')}
                    className="flex flex-col items-center gap-1 py-1.5 rounded-lg hover:bg-card text-muted-foreground hover:text-foreground transition-colors"
                  >
                    <Bot size={14} className="text-emerald-400" />
                    <span className="text-[9.5px] font-bold uppercase">Copilot</span>
                  </button>
                  <button
                    onClick={() => handleOpenDoc(doc, 'compare')}
                    className="flex flex-col items-center gap-1 py-1.5 rounded-lg hover:bg-card text-muted-foreground hover:text-foreground transition-colors"
                  >
                    <ArrowRightLeft size={14} className="text-purple-400" />
                    <span className="text-[9.5px] font-bold uppercase">Compare</span>
                  </button>
                </div>
              </motion.div>
            ))}
          </div>
        ) : (
          <div className="glass-card rounded-3xl p-12 text-center border-dashed">
            <Folder size={40} className="mx-auto text-muted-foreground/50 mb-3" />
            <h3 className="text-base font-bold text-foreground mb-1">
              {filterStarred ? 'No starred documents yet' : searchQuery ? 'No matching documents' : 'No documents yet'}
            </h3>
            <p className="text-xs text-muted-foreground">
              {filterStarred
                ? 'Click the star icon on any document to pin it here.'
                : 'Upload a PDF above to edit, analyze, or generate a dynamic QR code.'}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
