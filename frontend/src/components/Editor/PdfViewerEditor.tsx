'use client';

import React, { useEffect, useRef, useState, useCallback } from 'react';
import { useEditorStore } from '../../store/editorStore';
import { authFetch, triggerBlobDownload } from '../../lib/api';
import { toast } from '../UI/Toast';
import SignaturePad from './SignaturePad';
import EditorPageCanvas from './EditorPageCanvas';
import {
  EditorAnnotation,
  EditorPageDescriptor,
  EditorTool,
  EDITOR_COLOR_PRESETS,
  FontFamilyOption,
  STAMP_PRESETS,
  TextAlignOption,
  makeUid,
} from '../../lib/pdfEditorTypes';
import { compileEditedPdf } from '../../lib/pdfExporter';
import {
  MousePointer2,
  Type,
  Highlighter,
  Eraser,
  PenLine,
  Square,
  Circle,
  Minus,
  ArrowUpRight,
  Image as ImageIcon,
  Stamp,
  PenTool,
  QrCode,
  Droplets,
  Undo2,
  Redo2,
  ZoomIn,
  ZoomOut,
  RotateCw,
  ChevronLeft,
  ChevronRight,
  Download,
  Save,
  Search,
  PanelLeft,
  PanelRight,
  Loader2,
  FileWarning,
  Upload,
  X,
  Trash2,
  Copy,
  Plus,
  ArrowUp,
  ArrowDown,
  Bold,
  Italic,
  AlignLeft,
  AlignCenter,
  AlignRight,
  Maximize2,
  FileText,
  Layers,
  ChevronDown,
  Check,
} from 'lucide-react';

interface HistorySnapshot {
  pages: EditorPageDescriptor[];
  annotations: EditorAnnotation[];
}

export default function PdfViewerEditor() {
  const {
    currentDocument,
    setCurrentDocument,
    documentsList,
    setDocumentsList,
    currentPage,
    setCurrentPage,
    setTotalPages,
    watermarkConfig,
    setWatermarkConfig,
    savedSignatures,
    showSignaturePad,
    setShowSignaturePad,
    qrConfig,
    setActiveTab,
    activeTool: storeActiveTool,
    setActiveTool: setStoreActiveTool,
  } = useEditorStore();

  const [pdfBytes, setPdfBytes] = useState<Uint8Array | null>(null);
  const [pdfDoc, setPdfDoc] = useState<any>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [pages, setPages] = useState<EditorPageDescriptor[]>([]);
  const [annotations, setAnnotations] = useState<EditorAnnotation[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [isDirty, setIsDirty] = useState(false);
  const [undoStack, setUndoStack] = useState<HistorySnapshot[]>([]);
  const [redoStack, setRedoStack] = useState<HistorySnapshot[]>([]);

  const [activeTool, setActiveTool] = useState<EditorTool>('select');
  const [activeColor, setActiveColor] = useState('#0f172a');
  const [activeStrokeWidth, setActiveStrokeWidth] = useState(2.5);
  const [activeFontSize, setActiveFontSize] = useState(14);
  const [activeStamp, setActiveStamp] = useState(STAMP_PRESETS[0]);
  const [pendingSignatureUrl, setPendingSignatureUrl] = useState<string | null>(null);
  const [pendingImageUrl, setPendingImageUrl] = useState<string | null>(null);

  const [zoomScale, setZoomScale] = useState(1.15);
  const [basePageWidth, setBasePageWidth] = useState(595.28);
  const [showLeftRail, setShowLeftRail] = useState(true);
  const [showRightRail, setShowRightRail] = useState(true);
  const [showShapesMenu, setShowShapesMenu] = useState(false);
  const [showStampsMenu, setShowStampsMenu] = useState(false);

  const [thumbnails, setThumbnails] = useState<Record<number, string>>({});
  const [isSaving, setIsSaving] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [justSaved, setJustSaved] = useState(false);

  // Search state
  const [showSearch, setShowSearch] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [searchHitUids, setSearchHitUids] = useState<string[]>([]);
  const [searchIdx, setSearchIdx] = useState(0);
  const pageTextsRef = useRef<string[]>([]);

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const pageRefsMap = useRef<Map<string, HTMLDivElement>>(new Map());
  const imageInputRef = useRef<HTMLInputElement | null>(null);

  const registerPageRef = useCallback((uid: string, el: HTMLDivElement | null) => {
    if (el) pageRefsMap.current.set(uid, el);
    else pageRefsMap.current.delete(uid);
  }, []);

  // Pick up "Stamp onto PDF Page" intent from LeftSidebar QR drawer
  useEffect(() => {
    if (storeActiveTool === 'qr' && qrConfig.qrCodeDataUrl) {
      setActiveTool('qr');
      setStoreActiveTool('select');
    }
  }, [storeActiveTool, qrConfig.qrCodeDataUrl, setStoreActiveTool]);

  // Load PDF bytes from store or backend
  useEffect(() => {
    if (!currentDocument) return;
    let cancelled = false;

    const load = async () => {
      setIsLoading(true);
      setLoadError(null);
      setPdfDoc(null);
      setAnnotations([]);
      setUndoStack([]);
      setRedoStack([]);
      setSelectedId(null);
      setIsDirty(false);
      setThumbnails({});
      pageTextsRef.current = [];
      setSearchHitUids([]);

      try {
        let bytes: Uint8Array;
        if (currentDocument.fileData && currentDocument.fileData.byteLength > 0) {
          bytes = new Uint8Array(currentDocument.fileData.slice(0));
        } else {
          const res = await authFetch(`/documents/${currentDocument.id}/view`);
          if (!res.ok) {
            throw new Error(
              res.status === 404
                ? 'This PDF file is missing from storage. Re-upload it below to start editing.'
                : `Failed to fetch PDF (${res.status})`,
            );
          }
          bytes = new Uint8Array(await res.arrayBuffer());
        }
        if (cancelled) return;
        setPdfBytes(bytes);

        const pdfjsLib = await import('pdfjs-dist');
        pdfjsLib.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';
        const loaded = await pdfjsLib.getDocument({ data: bytes.slice(0) }).promise;
        if (cancelled) return;

        setPdfDoc(loaded);
        setTotalPages(loaded.numPages);
        setPages(
          Array.from({ length: loaded.numPages }, (_, i) => ({
            uid: `src_${i}_${Date.now().toString(36)}`,
            kind: 'source' as const,
            sourceIndex: i,
            rotation: 0,
          })),
        );
        setCurrentPage(0);

        // Extract text in background for instant multi-page search
        const texts: string[] = [];
        for (let i = 1; i <= loaded.numPages; i++) {
          const p = await loaded.getPage(i);
          const tc = await p.getTextContent();
          texts.push(tc.items.map((it: any) => it.str).join(' '));
        }
        if (!cancelled) pageTextsRef.current = texts;
      } catch (err: any) {
        if (!cancelled) {
          console.error('PDF load error:', err);
          setLoadError(err?.message || 'Unable to load this PDF.');
        }
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    };

    load();
    return () => {
      cancelled = true;
    };
  }, [currentDocument?.id]);

  // Build crisp thumbnails for source pages lazily
  useEffect(() => {
    if (!pdfDoc) return;
    let cancelled = false;
    const count = Math.min(pdfDoc.numPages, 40);

    const build = async () => {
      for (let i = 0; i < count; i++) {
        if (cancelled) return;
        try {
          const p = await pdfDoc.getPage(i + 1);
          const vp = p.getViewport({ scale: 0.24 });
          const c = document.createElement('canvas');
          c.width = vp.width;
          c.height = vp.height;
          const ctx = c.getContext('2d');
          if (ctx) {
            await p.render({ canvasContext: ctx, viewport: vp }).promise;
            const url = c.toDataURL('image/jpeg', 0.78);
            if (!cancelled) setThumbnails((prev) => ({ ...prev, [i]: url }));
          }
        } catch {
          // ignore
        }
      }
    };
    build();
    return () => {
      cancelled = true;
    };
  }, [pdfDoc]);

  // Track visible page on continuous vertical scroll
  useEffect(() => {
    const container = scrollContainerRef.current;
    if (!container || pages.length === 0) return;
    const observer = new IntersectionObserver(
      (entries) => {
        let bestIdx = -1;
        let bestRatio = 0;
        for (const entry of entries) {
          if (entry.intersectionRatio > bestRatio) {
            const uid = (entry.target as HTMLElement).dataset.pageUid;
            const idx = pages.findIndex((p) => p.uid === uid);
            if (idx !== -1) {
              bestRatio = entry.intersectionRatio;
              bestIdx = idx;
            }
          }
        }
        if (bestIdx !== -1) setCurrentPage(bestIdx);
      },
      { root: container, threshold: [0.25, 0.5, 0.75] },
    );

    pages.forEach((p) => {
      const el = pageRefsMap.current.get(p.uid);
      if (el) observer.observe(el);
    });
    return () => observer.disconnect();
  }, [pages, setCurrentPage]);

  const scrollToPage = useCallback(
    (index: number) => {
      const safe = Math.max(0, Math.min(pages.length - 1, index));
      const p = pages[safe];
      if (!p) return;
      const el = pageRefsMap.current.get(p.uid);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        setCurrentPage(safe);
      }
    },
    [pages, setCurrentPage],
  );

  // History helpers
  const pushUndo = useCallback(() => {
    setUndoStack((prev) => [...prev.slice(-39), { pages, annotations }]);
    setRedoStack([]);
  }, [pages, annotations]);

  const handleUndo = useCallback(() => {
    setUndoStack((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      setRedoStack((r) => [...r, { pages, annotations }]);
      setPages(last.pages);
      setAnnotations(last.annotations);
      setTotalPages(last.pages.length);
      return prev.slice(0, -1);
    });
  }, [pages, annotations, setTotalPages]);

  const handleRedo = useCallback(() => {
    setRedoStack((prev) => {
      if (prev.length === 0) return prev;
      const next = prev[prev.length - 1];
      setUndoStack((u) => [...u, { pages, annotations }]);
      setPages(next.pages);
      setAnnotations(next.annotations);
      setTotalPages(next.pages.length);
      return prev.slice(0, -1);
    });
  }, [pages, annotations, setTotalPages]);

  // Annotation mutations
  const addAnnotation = useCallback(
    (ann: EditorAnnotation) => {
      pushUndo();
      setAnnotations((prev) => [...prev, ann]);
      setIsDirty(true);
    },
    [pushUndo],
  );

  const updateAnnotation = useCallback(
    (id: string, updates: Partial<EditorAnnotation>, shouldPush = false) => {
      if (shouldPush) pushUndo();
      setAnnotations((prev) => prev.map((a) => (a.id === id ? { ...a, ...updates } : a)));
      setIsDirty(true);
    },
    [pushUndo],
  );

  const deleteAnnotation = useCallback(
    (id: string) => {
      pushUndo();
      setAnnotations((prev) => prev.filter((a) => a.id !== id));
      setSelectedId((cur) => (cur === id ? null : cur));
      setIsDirty(true);
    },
    [pushUndo],
  );

  const duplicateAnnotation = useCallback(
    (id: string) => {
      const target = annotations.find((a) => a.id === id);
      if (!target) return;
      const copy: EditorAnnotation = {
        ...target,
        id: makeUid('dup'),
        x: Math.min(0.88, target.x + 0.03),
        y: Math.min(0.88, target.y + 0.03),
        ...(target.x2 !== undefined ? { x2: Math.min(0.98, target.x2 + 0.03) } : {}),
        ...(target.y2 !== undefined ? { y2: Math.min(0.98, target.y2 + 0.03) } : {}),
      };
      addAnnotation(copy);
      setSelectedId(copy.id);
    },
    [annotations, addAnnotation],
  );

  // Page management actions
  const rotatePage = (uid: string) => {
    pushUndo();
    setPages((prev) => prev.map((p) => (p.uid === uid ? { ...p, rotation: (p.rotation + 90) % 360 } : p)));
    setIsDirty(true);
  };

  const movePage = (idx: number, dir: -1 | 1) => {
    const nextIdx = idx + dir;
    if (nextIdx < 0 || nextIdx >= pages.length) return;
    pushUndo();
    const copy = [...pages];
    [copy[idx], copy[nextIdx]] = [copy[nextIdx], copy[idx]];
    setPages(copy);
    setIsDirty(true);
  };

  const duplicatePage = (idx: number) => {
    const orig = pages[idx];
    if (!orig) return;
    pushUndo();
    const newUid = makeUid('pg');
    const copyPage: EditorPageDescriptor = { ...orig, uid: newUid };
    const nextPages = [...pages.slice(0, idx + 1), copyPage, ...pages.slice(idx + 1)];
    const clonedAnns = annotations
      .filter((a) => a.pageUid === orig.uid)
      .map((a) => ({ ...a, id: makeUid('ann'), pageUid: newUid }));
    setPages(nextPages);
    setAnnotations((prev) => [...prev, ...clonedAnns]);
    setTotalPages(nextPages.length);
    setIsDirty(true);
    toast.success('Page duplicated');
  };

  const deletePage = (idx: number) => {
    if (pages.length <= 1) {
      toast.warning('Cannot delete last page', 'A PDF must contain at least one page.');
      return;
    }
    const target = pages[idx];
    pushUndo();
    const nextPages = pages.filter((_, i) => i !== idx);
    setPages(nextPages);
    setAnnotations((prev) => prev.filter((a) => a.pageUid !== target.uid));
    setTotalPages(nextPages.length);
    setCurrentPage(Math.min(currentPage, nextPages.length - 1));
    setIsDirty(true);
  };

  const insertBlankPage = (afterIdx: number) => {
    pushUndo();
    const blank: EditorPageDescriptor = {
      uid: makeUid('blk'),
      kind: 'blank',
      sourceIndex: -1,
      rotation: 0,
    };
    const nextPages = [...pages.slice(0, afterIdx + 1), blank, ...pages.slice(afterIdx + 1)];
    setPages(nextPages);
    setTotalPages(nextPages.length);
    setIsDirty(true);
    setTimeout(() => scrollToPage(afterIdx + 1), 100);
    toast.success('Blank page added');
  };

  // Compile PDF once for both Save & Download
  const buildPdfBytes = useCallback(async () => {
    if (!pdfBytes) throw new Error('PDF not loaded yet.');
    return compileEditedPdf(pdfBytes, pages, annotations, watermarkConfig.text?.trim() ? watermarkConfig : null);
  }, [pdfBytes, pages, annotations, watermarkConfig]);

  // Save directly back to Workspace / Supabase (so linked QR codes auto-update!)
  const handleSaveToWorkspace = useCallback(async () => {
    if (!currentDocument || !pdfBytes) return;
    setIsSaving(true);
    try {
      const compiled = await buildPdfBytes();
      const blob = new Blob([new Uint8Array(compiled)], { type: 'application/pdf' });
      const fd = new FormData();
      fd.append('files', blob, currentDocument.title || 'document.pdf');
      fd.append('docId', currentDocument.id);
      fd.append('title', currentDocument.title || 'document.pdf');

      const res = await authFetch('/documents/upload', { method: 'POST', body: fd });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.message || err.error || `Save failed (${res.status})`);
      }
      const updated = await res.json();

      // Reload fresh bytes so subsequent saves never double-burn annotations
      const pdfjsLib = await import('pdfjs-dist');
      pdfjsLib.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';
      const freshDoc = await pdfjsLib.getDocument({ data: compiled.slice(0) }).promise;

      setPdfBytes(compiled);
      setPdfDoc(freshDoc);
      setTotalPages(freshDoc.numPages);
      setPages(
        Array.from({ length: freshDoc.numPages }, (_, i) => ({
          uid: `saved_${i}_${Date.now().toString(36)}`,
          kind: 'source',
          sourceIndex: i,
          rotation: 0,
        })),
      );
      setAnnotations([]);
      setUndoStack([]);
      setRedoStack([]);
      setSelectedId(null);
      setWatermarkConfig({ text: '' });
      setIsDirty(false);
      setJustSaved(true);
      setTimeout(() => setJustSaved(false), 2500);

      setCurrentDocument({ ...currentDocument, ...updated, fileData: compiled.slice().buffer });
      setDocumentsList(documentsList.map((d) => (d.id === currentDocument.id ? { ...d, ...updated } : d)));
      toast.success('Saved to workspace!', 'Any QR codes linked to this PDF now serve the updated version.');
    } catch (err: any) {
      toast.error('Save failed', err?.message || 'Could not save edited PDF.');
    } finally {
      setIsSaving(false);
    }
  }, [currentDocument, pdfBytes, buildPdfBytes, documentsList, setCurrentDocument, setDocumentsList, setTotalPages, setWatermarkConfig]);

  // Download compiled PDF
  const handleDownloadPdf = async () => {
    if (!currentDocument || !pdfBytes) return;
    setIsExporting(true);
    try {
      const compiled = await buildPdfBytes();
      const baseName = (currentDocument.title || 'document').replace(/\.pdf$/i, '');
      const edited = isDirty || annotations.length > 0 || Boolean(watermarkConfig.text?.trim());
      triggerBlobDownload(
        new Blob([new Uint8Array(compiled)], { type: 'application/pdf' }),
        `${baseName}${edited ? '_edited' : ''}.pdf`,
      );
      toast.success('PDF downloaded!', edited ? 'All edits, pages, and stamps were embedded.' : 'Downloaded PDF copy.');
    } catch (err: any) {
      toast.error('Export failed', err?.message || 'Could not export PDF.');
    } finally {
      setIsExporting(false);
    }
  };

  // Zoom helpers
  const handleFitWidth = () => {
    const avail = (scrollContainerRef.current?.clientWidth || 900) - 80;
    setZoomScale(Math.max(0.5, Math.min(2.2, avail / Math.max(300, basePageWidth))));
  };

  const handleFitPage = () => {
    const availH = (scrollContainerRef.current?.clientHeight || 720) - 64;
    setZoomScale(Math.max(0.45, Math.min(2.0, availH / 842)));
  };

  // Search
  const runSearch = (term: string) => {
    setSearchTerm(term);
    if (!term.trim()) {
      setSearchHitUids([]);
      return;
    }
    const q = term.toLowerCase();
    const hits: string[] = [];
    pages.forEach((p) => {
      if (p.kind === 'source') {
        const txt = pageTextsRef.current[p.sourceIndex] || '';
        if (txt.toLowerCase().includes(q)) hits.push(p.uid);
      }
    });
    setSearchHitUids(hits);
    setSearchIdx(0);
    if (hits.length > 0) {
      const targetIndex = pages.findIndex((p) => p.uid === hits[0]);
      if (targetIndex !== -1) scrollToPage(targetIndex);
    } else {
      toast.info('No matches found', `"${term}" wasn't found in the PDF text layer.`);
    }
  };

  // Keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      const typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        handleSaveToWorkspace();
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setShowSearch(true);
        return;
      }
      if (typing) return;

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedId) {
        e.preventDefault();
        deleteAnnotation(selectedId);
        return;
      }
      if (e.key === 'Escape') {
        setActiveTool('select');
        setSelectedId(null);
        setShowShapesMenu(false);
        setShowStampsMenu(false);
      }
      if (!e.metaKey && !e.ctrlKey && !e.altKey) {
        const k = e.key.toLowerCase();
        if (k === 'v') setActiveTool('select');
        else if (k === 't') setActiveTool('text');
        else if (k === 'h') setActiveTool('highlight');
        else if (k === 'w') setActiveTool('whiteout');
        else if (k === 'p') setActiveTool('draw');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedId, handleUndo, handleRedo, deleteAnnotation, handleSaveToWorkspace]);

  // Image upload helper
  const handleImageFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      setPendingImageUrl(ev.target?.result as string);
      setActiveTool('image');
      toast.info('Image ready', 'Click anywhere on a page to place the image.');
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  // Re-upload helper when file missing on server
  const handleReupload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !currentDocument) return;
    try {
      const ab = await file.arrayBuffer();
      const fd = new FormData();
      fd.append('files', file);
      fd.append('docId', currentDocument.id);
      const res = await authFetch('/documents/upload', { method: 'POST', body: fd });
      if (!res.ok) throw new Error('Upload failed');
      setCurrentDocument({ ...currentDocument, fileData: ab, fileExists: true });
      toast.success('PDF restored', `${file.name} is ready to edit.`);
    } catch (err: any) {
      toast.error('Upload failed', err?.message);
    }
  };

  const selectedAnn = annotations.find((a) => a.id === selectedId) || null;
  const isShapeTool = activeTool === 'rect' || activeTool === 'ellipse' || activeTool === 'line' || activeTool === 'arrow';

  if (!currentDocument) {
    return (
      <div className="flex-1 flex items-center justify-center bg-[#eef1f5] text-slate-500 text-sm">
        Select a document to start editing.
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col h-full min-w-0 bg-[#eef1f5] text-slate-900 overflow-hidden">
      {/* HIDDEN IMAGE INPUT */}
      <input ref={imageInputRef} type="file" accept="image/png,image/jpeg" className="hidden" onChange={handleImageFile} />

      {/* 1. TOP DOCUMENT HEADER BAR */}
      <div className="h-14 shrink-0 px-4 bg-white border-b border-slate-200 flex items-center justify-between gap-3 z-30">
        {/* Left: Rail toggle + title + status */}
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          <button
            onClick={() => setShowLeftRail((s) => !s)}
            className={`p-2 rounded-lg transition-colors ${showLeftRail ? 'bg-indigo-50 text-indigo-600' : 'text-slate-500 hover:bg-slate-100'}`}
            title="Toggle pages panel"
          >
            <PanelLeft size={16} />
          </button>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-bold text-slate-900 truncate max-w-[240px] lg:max-w-[360px]" title={currentDocument.title}>
                {currentDocument.title}
              </h2>
              {isDirty && (
                <span className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200 text-[10px] font-bold">
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-500" /> Unsaved
                </span>
              )}
              {justSaved && !isDirty && (
                <span className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">
                  <Check size={10} /> Saved
                </span>
              )}
            </div>
            <div className="text-[11px] text-slate-500 flex items-center gap-2">
              <span>{pages.length} page{pages.length === 1 ? '' : 's'}</span>
              {annotations.length > 0 && <span>• {annotations.length} edit{annotations.length === 1 ? '' : 's'}</span>}
              {watermarkConfig.text && <span>• Watermark: {watermarkConfig.text}</span>}
            </div>
          </div>
        </div>

        {/* Center: Page jumper + Zoom + Search */}
        <div className="hidden md:flex items-center gap-1.5">
          <div className="flex items-center gap-0.5 bg-slate-100 border border-slate-200 rounded-lg px-1 py-0.5 text-xs">
            <button onClick={() => scrollToPage(currentPage - 1)} disabled={currentPage <= 0} className="p-1 rounded hover:bg-white disabled:opacity-30">
              <ChevronLeft size={14} />
            </button>
            <input
              type="number"
              min={1}
              max={pages.length || 1}
              value={currentPage + 1}
              onChange={(e) => {
                const v = parseInt(e.target.value, 10);
                if (v >= 1 && v <= pages.length) scrollToPage(v - 1);
              }}
              className="w-9 text-center font-semibold bg-transparent focus:outline-none text-slate-800"
            />
            <span className="text-slate-500 pr-1">/ {pages.length || 1}</span>
            <button onClick={() => scrollToPage(currentPage + 1)} disabled={currentPage >= pages.length - 1} className="p-1 rounded hover:bg-white disabled:opacity-30">
              <ChevronRight size={14} />
            </button>
          </div>

          <div className="flex items-center gap-0.5 bg-slate-100 border border-slate-200 rounded-lg px-1 py-0.5 text-xs">
            <button onClick={() => setZoomScale((z) => Math.max(0.45, z - 0.15))} className="p-1 rounded hover:bg-white" title="Zoom out">
              <ZoomOut size={14} />
            </button>
            <select
              value={Math.round(zoomScale * 100)}
              onChange={(e) => setZoomScale(Number(e.target.value) / 100)}
              className="bg-transparent font-semibold text-slate-700 px-1 focus:outline-none cursor-pointer"
            >
              {[50, 75, 100, 115, 125, 150, 175, 200].map((pct) => (
                <option key={pct} value={pct}>{pct}%</option>
              ))}
              {![50, 75, 100, 115, 125, 150, 175, 200].includes(Math.round(zoomScale * 100)) && (
                <option value={Math.round(zoomScale * 100)}>{Math.round(zoomScale * 100)}%</option>
              )}
            </select>
            <button onClick={() => setZoomScale((z) => Math.min(2.2, z + 0.15))} className="p-1 rounded hover:bg-white" title="Zoom in">
              <ZoomIn size={14} />
            </button>
          </div>

          <button onClick={handleFitWidth} className="px-2 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-[11px] font-semibold text-slate-600" title="Fit width">
            Fit W
          </button>
          <button onClick={handleFitPage} className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-600" title="Fit page">
            <Maximize2 size={13} />
          </button>
          <button
            onClick={() => setShowSearch((s) => !s)}
            className={`p-1.5 rounded-lg border transition-colors ${showSearch ? 'bg-indigo-50 border-indigo-300 text-indigo-600' : 'border-slate-200 text-slate-600 hover:bg-slate-100'}`}
            title="Search text (Ctrl+F)"
          >
            <Search size={14} />
          </button>
        </div>

        {/* Right: Undo/Redo + Save + Download + Inspector toggle */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button onClick={handleUndo} disabled={undoStack.length === 0} className="p-2 rounded-lg text-slate-600 hover:bg-slate-100 disabled:opacity-30" title="Undo (Ctrl+Z)">
            <Undo2 size={15} />
          </button>
          <button onClick={handleRedo} disabled={redoStack.length === 0} className="p-2 rounded-lg text-slate-600 hover:bg-slate-100 disabled:opacity-30" title="Redo (Ctrl+Shift+Z)">
            <Redo2 size={15} />
          </button>

          <button
            onClick={handleSaveToWorkspace}
            disabled={!pdfBytes || isSaving}
            className="px-3 py-1.5 rounded-lg border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 disabled:opacity-50 text-indigo-700 text-xs font-bold flex items-center gap-1.5 transition-colors"
            title="Save edited PDF back to workspace & update QR links (Ctrl+S)"
          >
            {isSaving ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />}
            <span className="hidden sm:inline">Save</span>
          </button>

          <button
            onClick={handleDownloadPdf}
            disabled={!pdfBytes || isExporting}
            className="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm transition-colors"
          >
            {isExporting ? <Loader2 size={13} className="animate-spin" /> : <Download size={13} />}
            <span className="hidden sm:inline">Download PDF</span>
          </button>

          <button
            onClick={() => setShowRightRail((s) => !s)}
            className={`p-2 rounded-lg transition-colors ${showRightRail ? 'bg-indigo-50 text-indigo-600' : 'text-slate-500 hover:bg-slate-100'}`}
            title="Toggle properties inspector"
          >
            <PanelRight size={16} />
          </button>
        </div>
      </div>

      {/* 2. SECONDARY TOOL RIBBON */}
      <div className="h-12 shrink-0 px-4 bg-[#fafbfc] border-b border-slate-200 flex items-center gap-1.5 overflow-x-auto z-20">
        {([
          { id: 'select' as EditorTool, label: 'Select', icon: <MousePointer2 size={14} />, keyHint: 'V' },
          { id: 'text' as EditorTool, label: 'Text', icon: <Type size={14} />, keyHint: 'T' },
        ]).map((t) => (
          <button
            key={t.id}
            onClick={() => setActiveTool(t.id)}
            title={`${t.label} (${t.keyHint})`}
            className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 shrink-0 transition-all ${
              activeTool === t.id ? 'bg-indigo-600 text-white shadow-sm' : 'text-slate-700 hover:bg-slate-200/70'
            }`}
          >
            {t.icon} {t.label}
          </button>
        ))}

        <div className="h-5 w-px bg-slate-200 mx-1 shrink-0" />

        {([
          { id: 'highlight' as EditorTool, label: 'Highlight', icon: <Highlighter size={14} />, keyHint: 'H' },
          { id: 'whiteout' as EditorTool, label: 'Whiteout', icon: <Eraser size={14} />, keyHint: 'W' },
          { id: 'draw' as EditorTool, label: 'Draw', icon: <PenLine size={14} />, keyHint: 'P' },
        ]).map((t) => (
          <button
            key={t.id}
            onClick={() => setActiveTool(t.id)}
            title={`${t.label} (${t.keyHint})`}
            className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 shrink-0 transition-all ${
              activeTool === t.id ? 'bg-indigo-600 text-white shadow-sm' : 'text-slate-700 hover:bg-slate-200/70'
            }`}
          >
            {t.icon} {t.label}
          </button>
        ))}

        {/* Shapes dropdown */}
        <div className="relative shrink-0">
          <button
            onClick={() => {
              setShowShapesMenu((s) => !s);
              setShowStampsMenu(false);
            }}
            className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all ${
              isShapeTool ? 'bg-indigo-600 text-white shadow-sm' : 'text-slate-700 hover:bg-slate-200/70'
            }`}
          >
            <Square size={14} /> Shapes <ChevronDown size={12} />
          </button>
          {showShapesMenu && (
            <div className="absolute left-0 top-10 w-40 bg-white border border-slate-200 rounded-xl shadow-xl p-1.5 z-50">
              {[
                { id: 'rect' as EditorTool, label: 'Rectangle', icon: <Square size={14} /> },
                { id: 'ellipse' as EditorTool, label: 'Circle / Oval', icon: <Circle size={14} /> },
                { id: 'line' as EditorTool, label: 'Line', icon: <Minus size={14} /> },
                { id: 'arrow' as EditorTool, label: 'Arrow', icon: <ArrowUpRight size={14} /> },
              ].map((sh) => (
                <button
                  key={sh.id}
                  onClick={() => {
                    setActiveTool(sh.id);
                    setShowShapesMenu(false);
                  }}
                  className={`w-full px-2.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-2 ${
                    activeTool === sh.id ? 'bg-indigo-50 text-indigo-700' : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {sh.icon} {sh.label}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Stamps dropdown */}
        <div className="relative shrink-0">
          <button
            onClick={() => {
              setShowStampsMenu((s) => !s);
              setShowShapesMenu(false);
            }}
            className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all ${
              activeTool === 'stamp' ? 'bg-indigo-600 text-white shadow-sm' : 'text-slate-700 hover:bg-slate-200/70'
            }`}
          >
            <Stamp size={14} /> Stamp <ChevronDown size={12} />
          </button>
          {showStampsMenu && (
            <div className="absolute left-0 top-10 w-44 bg-white border border-slate-200 rounded-xl shadow-xl p-2 z-50 space-y-1">
              {STAMP_PRESETS.map((st) => (
                <button
                  key={st.label}
                  onClick={() => {
                    setActiveStamp(st);
                    setActiveTool('stamp');
                    setShowStampsMenu(false);
                    toast.info(`${st.label} stamp ready`, 'Click on any page to stamp it.');
                  }}
                  className="w-full py-1.5 px-2 rounded-lg border text-[10px] font-black tracking-wider hover:opacity-85 transition-opacity"
                  style={{ borderColor: st.color, color: st.color, backgroundColor: `${st.color}12` }}
                >
                  {st.label}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="h-5 w-px bg-slate-200 mx-1 shrink-0" />

        <button
          onClick={() => imageInputRef.current?.click()}
          className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 shrink-0 transition-all ${
            activeTool === 'image' ? 'bg-indigo-600 text-white shadow-sm' : 'text-slate-700 hover:bg-slate-200/70'
          }`}
        >
          <ImageIcon size={14} /> Image
        </button>

        <button
          onClick={() => {
            if (savedSignatures.length === 0 || !pendingSignatureUrl) {
              setShowSignaturePad(true);
            } else {
              setActiveTool('signature');
            }
          }}
          className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 shrink-0 transition-all ${
            activeTool === 'signature' ? 'bg-indigo-600 text-white shadow-sm' : 'text-slate-700 hover:bg-slate-200/70'
          }`}
        >
          <PenTool size={14} /> Sign
        </button>

        <button
          onClick={() => {
            if (!qrConfig.qrCodeDataUrl) {
              setActiveTab('qr');
              toast.info('Generate a QR first', 'Click "Generate Live QR" in the QR panel, then stamp it here.');
              return;
            }
            setActiveTool('qr');
            toast.info('QR stamp ready', 'Click anywhere on a page to place your QR code.');
          }}
          className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 shrink-0 transition-all ${
            activeTool === 'qr' ? 'bg-indigo-600 text-white shadow-sm' : 'text-slate-700 hover:bg-slate-200/70'
          }`}
        >
          <QrCode size={14} /> QR Stamp
        </button>

        <button
          onClick={() => setWatermarkConfig({ showModal: true })}
          className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 shrink-0 transition-all ${
            watermarkConfig.text ? 'bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200' : 'text-slate-700 hover:bg-slate-200/70'
          }`}
        >
          <Droplets size={14} /> Watermark
        </button>

        {/* Active color swatches */}
        <div className="ml-auto flex items-center gap-1 pl-3 shrink-0">
          {EDITOR_COLOR_PRESETS.slice(0, 6).map((c) => (
            <button
              key={c}
              onClick={() => {
                setActiveColor(c);
                if (selectedId) updateAnnotation(selectedId, { color: c }, true);
              }}
              className={`w-4 h-4 rounded-full border transition-transform ${
                activeColor === c ? 'scale-125 ring-2 ring-indigo-500 ring-offset-1 border-white' : 'border-slate-300'
              }`}
              style={{ backgroundColor: c }}
              title={`Color ${c}`}
            />
          ))}
        </div>
      </div>

      {/* INLINE SEARCH BAR */}
      {showSearch && (
        <div className="px-4 py-2 bg-white border-b border-slate-200 flex items-center gap-2 text-xs z-20">
          <Search size={14} className="text-slate-400" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') runSearch(searchTerm);
              if (e.key === 'Escape') setShowSearch(false);
            }}
            placeholder="Find text across all pages and press Enter..."
            className="flex-1 bg-transparent focus:outline-none text-slate-900"
            autoFocus
          />
          {searchHitUids.length > 0 && (
            <div className="flex items-center gap-1 text-slate-500">
              <span>{searchIdx + 1} / {searchHitUids.length}</span>
              <button
                onClick={() => {
                  const next = (searchIdx - 1 + searchHitUids.length) % searchHitUids.length;
                  setSearchIdx(next);
                  scrollToPage(pages.findIndex((p) => p.uid === searchHitUids[next]));
                }}
                className="px-2 py-0.5 rounded bg-slate-100 hover:bg-slate-200"
              >
                Prev
              </button>
              <button
                onClick={() => {
                  const next = (searchIdx + 1) % searchHitUids.length;
                  setSearchIdx(next);
                  scrollToPage(pages.findIndex((p) => p.uid === searchHitUids[next]));
                }}
                className="px-2 py-0.5 rounded bg-slate-100 hover:bg-slate-200"
              >
                Next
              </button>
            </div>
          )}
          <button onClick={() => runSearch(searchTerm)} className="px-2.5 py-1 rounded-md bg-indigo-600 text-white font-semibold">
            Find
          </button>
          <button onClick={() => setShowSearch(false)} className="p-1 text-slate-400 hover:text-slate-700">
            <X size={14} />
          </button>
        </div>
      )}

      {/* 3. THREE-COLUMN STUDIO BODY */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* LEFT RAIL: Thumbnails + Real Page Organizer */}
        {showLeftRail && pdfDoc && (
          <aside className="w-48 shrink-0 hidden md:flex flex-col bg-white border-r border-slate-200 overflow-hidden">
            <div className="px-3 py-2.5 border-b border-slate-200 flex items-center justify-between text-[11px] font-bold text-slate-600 uppercase tracking-wider">
              <span>Pages ({pages.length})</span>
              <button
                onClick={() => insertBlankPage(currentPage)}
                className="text-indigo-600 hover:bg-indigo-50 px-1.5 py-0.5 rounded flex items-center gap-0.5 text-[10px] font-bold normal-case"
                title="Insert blank page after current page"
              >
                <Plus size={11} /> Blank
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-2.5 space-y-2.5">
              {pages.map((p, idx) => {
                const isActive = idx === currentPage;
                const isMatch = searchHitUids.includes(p.uid);
                const count = annotations.filter((a) => a.pageUid === p.uid).length;
                return (
                  <div
                    key={p.uid}
                    onClick={() => scrollToPage(idx)}
                    className={`group rounded-xl p-1.5 border cursor-pointer transition-all ${
                      isActive
                        ? 'border-indigo-500 bg-indigo-50/70 shadow-sm'
                        : isMatch
                          ? 'border-amber-400 bg-amber-50/50'
                          : 'border-slate-200 hover:border-slate-300 bg-slate-50/60'
                    }`}
                  >
                    <div className="relative aspect-[1/1.32] bg-white rounded-md overflow-hidden flex items-center justify-center border border-slate-200">
                      {p.kind === 'blank' ? (
                        <span className="text-[10px] text-slate-400 font-medium">Blank Page</span>
                      ) : thumbnails[p.sourceIndex] ? (
                        <img
                          src={thumbnails[p.sourceIndex]}
                          alt={`Page ${idx + 1}`}
                          className="w-full h-full object-contain transition-transform"
                          style={{ transform: `rotate(${p.rotation}deg)` }}
                        />
                      ) : (
                        <span className="text-[10px] text-slate-400">{idx + 1}</span>
                      )}
                      {count > 0 && (
                        <span className="absolute top-1 right-1 px-1.5 py-0.5 rounded-full bg-indigo-600 text-white text-[9px] font-bold shadow">
                          {count}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center justify-between pt-1.5 px-0.5">
                      <span className={`text-[10px] font-bold ${isActive ? 'text-indigo-700' : 'text-slate-500'}`}>
                        {idx + 1}
                      </span>
                      <div
                        className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button onClick={() => rotatePage(p.uid)} className="p-0.5 rounded hover:bg-slate-200 text-slate-600" title="Rotate 90°">
                          <RotateCw size={11} />
                        </button>
                        <button onClick={() => movePage(idx, -1)} disabled={idx === 0} className="p-0.5 rounded hover:bg-slate-200 text-slate-600 disabled:opacity-25" title="Move up">
                          <ArrowUp size={11} />
                        </button>
                        <button onClick={() => movePage(idx, 1)} disabled={idx === pages.length - 1} className="p-0.5 rounded hover:bg-slate-200 text-slate-600 disabled:opacity-25" title="Move down">
                          <ArrowDown size={11} />
                        </button>
                        <button onClick={() => duplicatePage(idx)} className="p-0.5 rounded hover:bg-slate-200 text-slate-600" title="Duplicate page">
                          <Copy size={11} />
                        </button>
                        <button onClick={() => deletePage(idx)} className="p-0.5 rounded hover:bg-rose-100 text-rose-500" title="Delete page">
                          <Trash2 size={11} />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </aside>
        )}

        {/* CENTER: CONTINUOUS VERTICAL SCROLL CANVAS */}
        <div
          ref={scrollContainerRef}
          className="flex-1 overflow-auto bg-[#eef1f5] px-4 sm:px-8 py-8 flex flex-col items-center gap-7 relative"
        >
          {isLoading && (
            <div className="my-auto flex flex-col items-center gap-3 text-slate-500">
              <Loader2 size={32} className="animate-spin text-indigo-600" />
              <p className="text-sm font-medium">Opening document...</p>
            </div>
          )}

          {loadError && !isLoading && (
            <div className="my-auto max-w-md w-full rounded-2xl border border-amber-200 bg-white p-8 text-center shadow-lg">
              <div className="w-14 h-14 mx-auto mb-4 rounded-2xl bg-amber-50 flex items-center justify-center text-amber-600">
                <FileWarning size={28} />
              </div>
              <h3 className="text-lg font-bold text-slate-900 mb-2">PDF Unavailable</h3>
              <p className="text-sm text-slate-500 leading-relaxed mb-6">{loadError}</p>
              <label className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-bold cursor-pointer">
                <Upload size={16} /> Re-upload PDF File
                <input type="file" accept=".pdf" className="hidden" onChange={handleReupload} />
              </label>
            </div>
          )}

          {!isLoading &&
            !loadError &&
            pdfDoc &&
            pages.map((p, idx) => (
              <EditorPageCanvas
                key={p.uid}
                pageDesc={p}
                pageNumber={idx + 1}
                pdfDoc={pdfDoc}
                zoomScale={zoomScale}
                activeTool={activeTool}
                activeColor={activeColor}
                activeStrokeWidth={activeStrokeWidth}
                activeFontSize={activeFontSize}
                activeStampLabel={activeStamp.label}
                activeStampColor={activeStamp.color}
                pendingImageUrl={pendingImageUrl}
                pendingSignatureUrl={pendingSignatureUrl}
                qrCodeDataUrl={qrConfig.qrCodeDataUrl}
                annotations={annotations.filter((a) => a.pageUid === p.uid)}
                selectedId={selectedId}
                watermark={watermarkConfig}
                isSearchMatch={searchHitUids.includes(p.uid)}
                onSelect={setSelectedId}
                onAddAnnotation={addAnnotation}
                onUpdateAnnotation={updateAnnotation}
                onDeleteAnnotation={deleteAnnotation}
                onDuplicateAnnotation={duplicateAnnotation}
                onToolConsumed={(kind) => {
                  if (kind === 'image') setPendingImageUrl(null);
                  if (kind === 'signature') setPendingSignatureUrl(null);
                  setActiveTool('select');
                }}
                onRequestSignature={() => setShowSignaturePad(true)}
                onRequestQr={() => {
                  setActiveTab('qr');
                  toast.info('Generate a QR first', 'Click "Generate Live QR" in the QR panel.');
                }}
                onMeasuredWidth={idx === 0 ? setBasePageWidth : undefined}
                onRegisterRef={registerPageRef}
              />
            ))}

          {/* Floating tool helper pill */}
          {activeTool !== 'select' && (
            <div className="sticky bottom-2 px-4 py-1.5 rounded-full bg-slate-900/90 text-white text-xs font-semibold shadow-xl flex items-center gap-2">
              <span className="capitalize">{activeTool} tool active</span>
              <span className="opacity-50">•</span>
              <button onClick={() => setActiveTool('select')} className="text-indigo-300 hover:text-white underline">
                Done (Esc)
              </button>
            </div>
          )}
        </div>

        {/* RIGHT RAIL: CONTEXTUAL PROPERTIES INSPECTOR */}
        {showRightRail && pdfDoc && (
          <aside className="w-64 shrink-0 hidden lg:flex flex-col bg-white border-l border-slate-200 overflow-y-auto">
            {selectedAnn ? (
              <div className="p-4 space-y-5">
                <div className="flex items-center justify-between pb-3 border-b border-slate-200">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-700">
                    {selectedAnn.type} Properties
                  </span>
                  <button onClick={() => setSelectedId(null)} className="text-slate-400 hover:text-slate-700 p-1">
                    <X size={14} />
                  </button>
                </div>

                {/* Color */}
                {selectedAnn.type !== 'signature' && selectedAnn.type !== 'image' && selectedAnn.type !== 'qr' && (
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-semibold text-slate-500">Color</label>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {EDITOR_COLOR_PRESETS.map((c) => (
                        <button
                          key={c}
                          onClick={() => updateAnnotation(selectedAnn.id, { color: c }, true)}
                          className={`w-5 h-5 rounded-full border ${
                            selectedAnn.color === c ? 'ring-2 ring-indigo-500 ring-offset-1 border-white' : 'border-slate-300'
                          }`}
                          style={{ backgroundColor: c }}
                        />
                      ))}
                      <input
                        type="color"
                        value={selectedAnn.color}
                        onChange={(e) => updateAnnotation(selectedAnn.id, { color: e.target.value })}
                        className="w-6 h-5 border-0 bg-transparent cursor-pointer"
                      />
                    </div>
                  </div>
                )}

                {/* Text Controls */}
                {selectedAnn.type === 'text' && (
                  <>
                    <div className="space-y-1.5">
                      <label className="text-[11px] font-semibold text-slate-500">Font</label>
                      <select
                        value={selectedAnn.fontFamily || 'Helvetica'}
                        onChange={(e) => updateAnnotation(selectedAnn.id, { fontFamily: e.target.value as FontFamilyOption }, true)}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                      >
                        <option value="Helvetica">Helvetica (Sans)</option>
                        <option value="Times">Times (Serif)</option>
                        <option value="Courier">Courier (Mono)</option>
                      </select>
                    </div>
                    <div className="space-y-1.5">
                      <div className="flex justify-between text-[11px]">
                        <span className="font-semibold text-slate-500">Font Size</span>
                        <span className="font-bold">{selectedAnn.fontSize || 14}pt</span>
                      </div>
                      <input
                        type="range"
                        min={8}
                        max={64}
                        value={selectedAnn.fontSize || 14}
                        onChange={(e) => {
                          const v = parseInt(e.target.value, 10);
                          setActiveFontSize(v);
                          updateAnnotation(selectedAnn.id, { fontSize: v });
                        }}
                        className="w-full accent-indigo-600"
                      />
                    </div>
                    <div className="flex gap-1.5">
                      <button
                        onClick={() => updateAnnotation(selectedAnn.id, { isBold: !selectedAnn.isBold }, true)}
                        className={`flex-1 py-1.5 rounded-lg border text-xs flex items-center justify-center ${
                          selectedAnn.isBold ? 'bg-indigo-600 text-white border-indigo-600' : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        <Bold size={13} />
                      </button>
                      <button
                        onClick={() => updateAnnotation(selectedAnn.id, { isItalic: !selectedAnn.isItalic }, true)}
                        className={`flex-1 py-1.5 rounded-lg border text-xs flex items-center justify-center ${
                          selectedAnn.isItalic ? 'bg-indigo-600 text-white border-indigo-600' : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        <Italic size={13} />
                      </button>
                      {([
                        { id: 'left', icon: <AlignLeft size={13} /> },
                        { id: 'center', icon: <AlignCenter size={13} /> },
                        { id: 'right', icon: <AlignRight size={13} /> },
                      ] as Array<{ id: TextAlignOption; icon: React.ReactNode }>).map((al) => (
                        <button
                          key={al.id}
                          onClick={() => updateAnnotation(selectedAnn.id, { textAlign: al.id }, true)}
                          className={`flex-1 py-1.5 rounded-lg border flex items-center justify-center ${
                            (selectedAnn.textAlign || 'left') === al.id
                              ? 'bg-indigo-50 text-indigo-600 border-indigo-300'
                              : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                          }`}
                        >
                          {al.icon}
                        </button>
                      ))}
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-[11px] font-semibold text-slate-500">Background Fill</label>
                      <div className="flex gap-1.5">
                        <button
                          onClick={() => updateAnnotation(selectedAnn.id, { bgColor: 'transparent' }, true)}
                          className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold ${
                            !selectedAnn.bgColor || selectedAnn.bgColor === 'transparent'
                              ? 'bg-indigo-50 border-indigo-300 text-indigo-700'
                              : 'border-slate-200 text-slate-600'
                          }`}
                        >
                          None
                        </button>
                        <button
                          onClick={() => updateAnnotation(selectedAnn.id, { bgColor: '#ffffff' }, true)}
                          className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold ${
                            selectedAnn.bgColor === '#ffffff'
                              ? 'bg-indigo-50 border-indigo-300 text-indigo-700'
                              : 'border-slate-200 text-slate-600'
                          }`}
                        >
                          White
                        </button>
                        <button
                          onClick={() => updateAnnotation(selectedAnn.id, { bgColor: '#fef9c3' }, true)}
                          className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold ${
                            selectedAnn.bgColor === '#fef9c3'
                              ? 'bg-indigo-50 border-indigo-300 text-indigo-700'
                              : 'border-slate-200 text-slate-600'
                          }`}
                        >
                          Note
                        </button>
                      </div>
                    </div>
                  </>
                )}

                {/* Stamp Label edit */}
                {selectedAnn.type === 'stamp' && (
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-semibold text-slate-500">Stamp Text</label>
                    <input
                      type="text"
                      value={selectedAnn.label || ''}
                      onChange={(e) => updateAnnotation(selectedAnn.id, { label: e.target.value.toUpperCase() })}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-bold uppercase"
                    />
                  </div>
                )}

                {/* QR Caption */}
                {selectedAnn.type === 'qr' && (
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-semibold text-slate-500">QR Caption</label>
                    <input
                      type="text"
                      value={selectedAnn.caption || ''}
                      onChange={(e) => updateAnnotation(selectedAnn.id, { caption: e.target.value })}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs"
                    />
                  </div>
                )}

                {/* Stroke Width */}
                {(selectedAnn.type === 'draw' || selectedAnn.type === 'rect' || selectedAnn.type === 'ellipse' || selectedAnn.type === 'line' || selectedAnn.type === 'arrow') && (
                  <div className="space-y-1.5">
                    <div className="flex justify-between text-[11px]">
                      <span className="font-semibold text-slate-500">Stroke Width</span>
                      <span className="font-bold">{selectedAnn.strokeWidth || 2.5}px</span>
                    </div>
                    <input
                      type="range"
                      min={1}
                      max={14}
                      step={0.5}
                      value={selectedAnn.strokeWidth || 2.5}
                      onChange={(e) => {
                        const v = parseFloat(e.target.value);
                        setActiveStrokeWidth(v);
                        updateAnnotation(selectedAnn.id, { strokeWidth: v });
                      }}
                      className="w-full accent-indigo-600"
                    />
                  </div>
                )}

                {/* Opacity */}
                {selectedAnn.type !== 'whiteout' && (
                  <div className="space-y-1.5">
                    <div className="flex justify-between text-[11px]">
                      <span className="font-semibold text-slate-500">Opacity</span>
                      <span className="font-bold">{Math.round((selectedAnn.opacity ?? 1) * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0.1}
                      max={1}
                      step={0.05}
                      value={selectedAnn.opacity ?? 1}
                      onChange={(e) => updateAnnotation(selectedAnn.id, { opacity: parseFloat(e.target.value) })}
                      className="w-full accent-indigo-600"
                    />
                  </div>
                )}

                <div className="pt-3 border-t border-slate-200 flex gap-2">
                  <button
                    onClick={() => duplicateAnnotation(selectedAnn.id)}
                    className="flex-1 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold flex items-center justify-center gap-1"
                  >
                    <Copy size={12} /> Duplicate
                  </button>
                  <button
                    onClick={() => deleteAnnotation(selectedAnn.id)}
                    className="flex-1 py-2 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 text-xs font-bold flex items-center justify-center gap-1"
                  >
                    <Trash2 size={12} /> Delete
                  </button>
                </div>
              </div>
            ) : (
              <div className="p-4 space-y-5">
                <div className="pb-3 border-b border-slate-200">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                    <Layers size={13} className="text-indigo-600" /> Inspector &amp; Edits
                  </h3>
                  <p className="text-[11px] text-slate-500 mt-1">
                    Select any annotation on a page to customize its font, color, stroke, or opacity.
                  </p>
                </div>

                {/* Quick Tips */}
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5 text-[11px] text-slate-600">
                  <div className="font-bold text-slate-800 flex items-center gap-1">
                    <FileText size={12} className="text-indigo-600" /> Shortcuts
                  </div>
                  <div className="flex justify-between"><span>Select / Text</span><kbd className="font-mono text-[10px] bg-white px-1.5 rounded border">V / T</kbd></div>
                  <div className="flex justify-between"><span>Highlight / Whiteout</span><kbd className="font-mono text-[10px] bg-white px-1.5 rounded border">H / W</kbd></div>
                  <div className="flex justify-between"><span>Save to Workspace</span><kbd className="font-mono text-[10px] bg-white px-1.5 rounded border">⌘S</kbd></div>
                  <div className="flex justify-between"><span>Undo / Delete</span><kbd className="font-mono text-[10px] bg-white px-1.5 rounded border">⌘Z / Del</kbd></div>
                </div>

                {/* Active Annotations List */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                    <span>Edits ({annotations.length})</span>
                    {annotations.length > 0 && (
                      <button
                        onClick={() => {
                          pushUndo();
                          setAnnotations([]);
                          setSelectedId(null);
                        }}
                        className="text-rose-500 hover:underline normal-case font-semibold"
                      >
                        Clear all
                      </button>
                    )}
                  </div>
                  {annotations.length === 0 ? (
                    <div className="text-xs text-slate-400 py-6 text-center border border-dashed border-slate-200 rounded-xl">
                      No annotations yet. Pick a tool above to start editing.
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      {annotations.map((ann) => {
                        const pgIdx = pages.findIndex((p) => p.uid === ann.pageUid);
                        return (
                          <div
                            key={ann.id}
                            onClick={() => {
                              setSelectedId(ann.id);
                              if (pgIdx !== -1) scrollToPage(pgIdx);
                            }}
                            className="p-2 rounded-lg border border-slate-200 hover:border-indigo-300 bg-white cursor-pointer flex items-center justify-between gap-2 text-xs"
                          >
                            <div className="min-w-0">
                              <div className="font-semibold text-slate-800 capitalize truncate">
                                {ann.type === 'text' ? ann.text || 'Text' : ann.type === 'stamp' ? ann.label : ann.type}
                              </div>
                              <div className="text-[10px] text-slate-400">Page {pgIdx + 1}</div>
                            </div>
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                deleteAnnotation(ann.id);
                              }}
                              className="p-1 text-slate-400 hover:text-rose-500"
                            >
                              <Trash2 size={12} />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}
          </aside>
        )}
      </div>

      {/* Redesigned Light Signature Modal */}
      {showSignaturePad && (
        <SignaturePad
          onClose={() => setShowSignaturePad(false)}
          onSaved={(dataUrl) => {
            setPendingSignatureUrl(dataUrl);
            setActiveTool('signature');
            toast.success('Signature ready', 'Click anywhere on a page to place your signature.');
          }}
        />
      )}
    </div>
  );
}
