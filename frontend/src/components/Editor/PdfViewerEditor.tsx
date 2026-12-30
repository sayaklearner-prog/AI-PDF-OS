'use client';

import React, { useEffect, useRef, useState, useCallback } from 'react';
import { useEditorStore, CanvasItem, ToolType } from '../../store/editorStore';
import { getApiUrl, triggerBlobDownload } from '../../lib/api';
import { toast } from '../UI/Toast';
import SignaturePad from './SignaturePad';
import {
  MousePointer2,
  Type,
  Highlighter,
  PenLine,
  PenTool,
  QrCode,
  Trash2,
  Undo2,
  Redo2,
  ZoomIn,
  ZoomOut,
  RotateCw,
  ChevronLeft,
  ChevronRight,
  Download,
  Search,
  Droplets,
  PanelLeft,
  Loader2,
  FileWarning,
  X,
  Upload,
} from 'lucide-react';
import { PDFDocument, rgb, degrees, StandardFonts } from 'pdf-lib';

function hexToRgbNorm(hex = '#6366f1'): [number, number, number] {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return [0.39, 0.4, 0.95];
  return [
    parseInt(clean.slice(0, 2), 16) / 255,
    parseInt(clean.slice(2, 4), 16) / 255,
    parseInt(clean.slice(4, 6), 16) / 255,
  ];
}

export default function PdfViewerEditor() {
  const {
    currentDocument,
    setCurrentDocument,
    currentPage,
    setCurrentPage,
    totalPages,
    setTotalPages,
    zoomLevel,
    setZoomLevel,
    activeTool,
    setActiveTool,
    brushColor,
    setBrushColor,
    brushWidth,
    setBrushWidth,
    fontSize,
    setFontSize,
    canvasItems,
    addCanvasItem,
    updateCanvasItem,
    removeCanvasItem,
    selectedItemId,
    setSelectedItemId,
    undoStack,
    redoStack,
    undo,
    redo,
    pushHistory,
    watermarkConfig,
    setWatermarkConfig,
    savedSignatures,
    pendingSignatureUrl,
    setPendingSignatureUrl,
    showSignaturePad,
    setShowSignaturePad,
    qrConfig,
  } = useEditorStore();

  const [pdfBytes, setPdfBytes] = useState<Uint8Array | null>(null);
  const [pdfDoc, setPdfDoc] = useState<any>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [rotation, setRotation] = useState(0);
  const [showThumbnails, setShowThumbnails] = useState(true);
  const [thumbnails, setThumbnails] = useState<string[]>([]);
  const [pageSize, setPageSize] = useState<{ w: number; h: number }>({ w: 612, h: 792 });
  const [isExporting, setIsExporting] = useState(false);
  const [showSearch, setShowSearch] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [searchHits, setSearchHits] = useState<number[]>([]);
  const [searchHitIdx, setSearchHitIdx] = useState(0);
  const pageTextsRef = useRef<string[]>([]);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const renderTaskRef = useRef<any>(null);
  const drawingRef = useRef<{ active: boolean; points: { x: number; y: number }[] }>({
    active: false,
    points: [],
  });
  const [liveStroke, setLiveStroke] = useState<{ x: number; y: number }[]>([]);
  const [highlightDraft, setHighlightDraft] = useState<{
    startX: number;
    startY: number;
    curX: number;
    curY: number;
  } | null>(null);
  const dragRef = useRef<{
    id: string;
    offsetX: number;
    offsetY: number;
  } | null>(null);

  // Load PDF bytes from store or backend
  useEffect(() => {
    if (!currentDocument) return;
    let cancelled = false;

    const load = async () => {
      setIsLoading(true);
      setLoadError(null);
      setPdfDoc(null);
      setThumbnails([]);
      pageTextsRef.current = [];
      setSearchHits([]);

      try {
        let bytes: Uint8Array;
        if (currentDocument.fileData && currentDocument.fileData.byteLength > 0) {
          bytes = new Uint8Array(currentDocument.fileData.slice(0));
        } else {
          const res = await fetch(`${getApiUrl()}/documents/${currentDocument.id}/view`);
          if (!res.ok) {
            throw new Error(
              res.status === 404
                ? 'This PDF file is not stored on the server disk. Re-upload it to view and edit.'
                : `Failed to fetch PDF (${res.status})`,
            );
          }
          const ab = await res.arrayBuffer();
          bytes = new Uint8Array(ab);
        }

        if (cancelled) return;
        setPdfBytes(bytes);

        const pdfjsLib = await import('pdfjs-dist');
        pdfjsLib.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';

        const loaded = await pdfjsLib.getDocument({ data: bytes.slice(0) }).promise;
        if (cancelled) return;

        setPdfDoc(loaded);
        setTotalPages(loaded.numPages);
        if (currentPage >= loaded.numPages) setCurrentPage(0);

        // Extract text in background for instant search
        const texts: string[] = [];
        for (let i = 1; i <= loaded.numPages; i++) {
          const p = await loaded.getPage(i);
          const tc = await p.getTextContent();
          texts.push(tc.items.map((it: any) => it.str).join(' '));
        }
        if (!cancelled) {
          pageTextsRef.current = texts;
        }
      } catch (err: any) {
        if (!cancelled) {
          console.error('PDF load error:', err);
          setLoadError(err?.message || 'Unable to render this PDF.');
        }
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    };

    load();
    return () => {
      cancelled = true;
    };
  }, [currentDocument?.id, currentDocument?.fileData]);

  // Render thumbnails lazily (first 24 pages for crisp speed)
  useEffect(() => {
    if (!pdfDoc) return;
    let cancelled = false;
    const maxThumbs = Math.min(pdfDoc.numPages, 24);

    const buildThumbs = async () => {
      const urls: string[] = [];
      for (let i = 1; i <= maxThumbs; i++) {
        if (cancelled) return;
        try {
          const page = await pdfDoc.getPage(i);
          const vp = page.getViewport({ scale: 0.22 });
          const c = document.createElement('canvas');
          c.width = vp.width;
          c.height = vp.height;
          const ctx = c.getContext('2d');
          if (ctx) {
            await page.render({ canvasContext: ctx, viewport: vp }).promise;
            urls.push(c.toDataURL('image/jpeg', 0.72));
          }
        } catch {
          urls.push('');
        }
      }
      if (!cancelled) setThumbnails(urls);
    };

    buildThumbs();
    return () => {
      cancelled = true;
    };
  }, [pdfDoc]);

  // Render active page
  useEffect(() => {
    if (!pdfDoc || !canvasRef.current) return;
    let cancelled = false;

    const renderPage = async () => {
      try {
        if (renderTaskRef.current) {
          try {
            renderTaskRef.current.cancel();
          } catch {
            // ignore
          }
        }
        const safePage = Math.min(pdfDoc.numPages, Math.max(1, currentPage + 1));
        const page = await pdfDoc.getPage(safePage);
        if (cancelled) return;

        const baseScale = 1.35 * (zoomLevel / 100);
        const vp = page.getViewport({ scale: baseScale, rotation });
        const dpr = Math.min(window.devicePixelRatio || 1, 2);

        const canvas = canvasRef.current!;
        canvas.width = Math.floor(vp.width * dpr);
        canvas.height = Math.floor(vp.height * dpr);
        canvas.style.width = `${vp.width}px`;
        canvas.style.height = `${vp.height}px`;
        setPageSize({ w: vp.width, h: vp.height });

        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

        const task = page.render({ canvasContext: ctx, viewport: vp });
        renderTaskRef.current = task;
        await task.promise;
      } catch (err: any) {
        if (err?.name !== 'RenderingCancelledException') {
          console.error('Page render failed:', err);
        }
      }
    };

    renderPage();
    return () => {
      cancelled = true;
    };
  }, [pdfDoc, currentPage, zoomLevel, rotation]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedItemId) {
        e.preventDefault();
        removeCanvasItem(selectedItemId);
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setShowSearch(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedItemId, undo, redo, removeCanvasItem]);

  // Search handler
  const runSearch = useCallback((term: string) => {
    setSearchTerm(term);
    if (!term.trim()) {
      setSearchHits([]);
      return;
    }
    const q = term.toLowerCase();
    const hits: number[] = [];
    pageTextsRef.current.forEach((txt, idx) => {
      if (txt.toLowerCase().includes(q)) hits.push(idx);
    });
    setSearchHits(hits);
    setSearchHitIdx(0);
    if (hits.length > 0) {
      setCurrentPage(hits[0]);
    } else {
      toast.info('No matches found', `"${term}" does not appear in this PDF's text layer.`);
    }
  }, [setCurrentPage]);

  const jumpSearch = (dir: 1 | -1) => {
    if (searchHits.length === 0) return;
    const next = (searchHitIdx + dir + searchHits.length) % searchHits.length;
    setSearchHitIdx(next);
    setCurrentPage(searchHits[next]);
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
      const res = await fetch(`${getApiUrl()}/documents/upload`, { method: 'POST', body: fd });
      if (!res.ok) throw new Error('Upload failed');
      setCurrentDocument({ ...currentDocument, fileData: ab, fileExists: true });
      toast.success('PDF restored', `${file.name} is ready to view and edit.`);
    } catch (err: any) {
      toast.error('Upload failed', err?.message);
    }
  };

  const getNormCoords = (e: React.MouseEvent) => {
    const rect = overlayRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return {
      x: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)),
    };
  };

  const handleOverlayMouseDown = (e: React.MouseEvent) => {
    if (!overlayRef.current) return;
    const { x, y } = getNormCoords(e);

    if (activeTool === 'select') {
      if (e.target === overlayRef.current) setSelectedItemId(null);
      return;
    }

    if (activeTool === 'draw') {
      drawingRef.current = { active: true, points: [{ x, y }] };
      setLiveStroke([{ x, y }]);
      return;
    }

    if (activeTool === 'highlight') {
      setHighlightDraft({ startX: x, startY: y, curX: x, curY: y });
      return;
    }

    if (activeTool === 'text') {
      const newItem: CanvasItem = {
        id: `txt_${Date.now()}`,
        type: 'text',
        page: currentPage,
        x,
        y,
        text: 'Double-click to edit',
        color: brushColor,
        fontSize,
      };
      addCanvasItem(newItem);
      setSelectedItemId(newItem.id);
      setActiveTool('select');
      return;
    }

    if (activeTool === 'signature') {
      const sigUrl = pendingSignatureUrl || savedSignatures[savedSignatures.length - 1]?.dataUrl;
      if (!sigUrl) {
        setShowSignaturePad(true);
        return;
      }
      const newItem: CanvasItem = {
        id: `sig_${Date.now()}`,
        type: 'signature',
        page: currentPage,
        x: Math.min(0.75, Math.max(0.02, x - 0.11)),
        y: Math.min(0.88, Math.max(0.02, y - 0.04)),
        width: 0.22,
        height: 0.08,
        sigDataUrl: sigUrl,
      };
      addCanvasItem(newItem);
      setSelectedItemId(newItem.id);
      setPendingSignatureUrl(null);
      setActiveTool('select');
      toast.success('Signature placed', 'Drag to reposition or press Delete to remove.');
      return;
    }

    if (activeTool === 'qr') {
      if (!qrConfig.qrCodeDataUrl) {
        toast.info('Generate a QR first', 'Open the QR tab on the left to publish this PDF to a live QR code.');
        return;
      }
      const newItem: CanvasItem = {
        id: `qr_${Date.now()}`,
        type: 'qr',
        page: currentPage,
        x: Math.min(0.82, Math.max(0.02, x - 0.08)),
        y: Math.min(0.82, Math.max(0.02, y - 0.08)),
        width: 0.16,
        height: 0.16,
        qrDataUrl: qrConfig.qrCodeDataUrl,
      };
      addCanvasItem(newItem);
      setSelectedItemId(newItem.id);
      setActiveTool('select');
      toast.success('QR stamp added', 'Export PDF to embed it permanently into the document.');
    }
  };

  const handleOverlayMouseMove = (e: React.MouseEvent) => {
    const { x, y } = getNormCoords(e);

    if (dragRef.current) {
      updateCanvasItem(dragRef.current.id, {
        x: Math.max(0, Math.min(0.95, x - dragRef.current.offsetX)),
        y: Math.max(0, Math.min(0.95, y - dragRef.current.offsetY)),
      });
      return;
    }

    if (drawingRef.current.active) {
      drawingRef.current.points.push({ x, y });
      setLiveStroke([...drawingRef.current.points]);
      return;
    }

    if (highlightDraft) {
      setHighlightDraft((prev) => (prev ? { ...prev, curX: x, curY: y } : null));
    }
  };

  const handleOverlayMouseUp = () => {
    if (dragRef.current) {
      dragRef.current = null;
      return;
    }

    if (drawingRef.current.active) {
      drawingRef.current.active = false;
      const pts = drawingRef.current.points;
      if (pts.length > 1) {
        addCanvasItem({
          id: `draw_${Date.now()}`,
          type: 'draw',
          page: currentPage,
          x: pts[0].x,
          y: pts[0].y,
          points: pts,
          color: brushColor,
          strokeWidth: brushWidth,
        });
      }
      setLiveStroke([]);
      return;
    }

    if (highlightDraft) {
      const x = Math.min(highlightDraft.startX, highlightDraft.curX);
      const y = Math.min(highlightDraft.startY, highlightDraft.curY);
      const width = Math.abs(highlightDraft.curX - highlightDraft.startX);
      const height = Math.abs(highlightDraft.curY - highlightDraft.startY);
      if (width > 0.01 && height > 0.008) {
        addCanvasItem({
          id: `hl_${Date.now()}`,
          type: 'highlight',
          page: currentPage,
          x,
          y,
          width,
          height,
          color: brushColor === '#6366f1' ? '#facc15' : brushColor,
          opacity: 0.35,
        });
      }
      setHighlightDraft(null);
    }
  };

  // Burn all annotations & watermark into a real downloadable PDF
  const handleExportPdf = async () => {
    if (!pdfBytes || !currentDocument) return;
    setIsExporting(true);
    try {
      const outDoc = await PDFDocument.load(pdfBytes.slice(0), { ignoreEncryption: true });
      const font = await outDoc.embedFont(StandardFonts.HelveticaBold);
      const pages = outDoc.getPages();

      // Apply watermark across all pages if configured
      if (watermarkConfig.text?.trim()) {
        const [wr, wg, wb] = hexToRgbNorm(watermarkConfig.color);
        const wmText = watermarkConfig.text.trim();
        const wmSize = Math.max(12, watermarkConfig.fontSize * (watermarkConfig.scale / 100));
        const textW = font.widthOfTextAtSize(wmText, wmSize);
        for (const page of pages) {
          const { width, height } = page.getSize();
          const rad = (-watermarkConfig.rotation * Math.PI) / 180;
          page.drawText(wmText, {
            x: width / 2 - (textW / 2) * Math.cos(rad),
            y: height / 2 - (textW / 2) * Math.sin(rad) - wmSize / 3,
            size: wmSize,
            font,
            color: rgb(wr, wg, wb),
            opacity: Math.max(0.05, Math.min(1, watermarkConfig.opacity)),
            rotate: degrees(-watermarkConfig.rotation),
          });
        }
      }

      // Apply canvas items per page
      for (const item of canvasItems) {
        const page = pages[item.page];
        if (!page) continue;
        const { width: pw, height: ph } = page.getSize();

        if (item.type === 'highlight') {
          const [r, g, b] = hexToRgbNorm(item.color || '#facc15');
          const rw = (item.width || 0.2) * pw;
          const rh = (item.height || 0.04) * ph;
          page.drawRectangle({
            x: item.x * pw,
            y: ph - (item.y * ph + rh),
            width: rw,
            height: rh,
            color: rgb(r, g, b),
            opacity: item.opacity ?? 0.35,
          });
        } else if (item.type === 'text' && item.text) {
          const [r, g, b] = hexToRgbNorm(item.color || '#0f172a');
          const fs = item.fontSize || 16;
          page.drawText(item.text, {
            x: item.x * pw,
            y: ph - item.y * ph - fs,
            size: fs,
            font,
            color: rgb(r, g, b),
          });
        } else if (item.type === 'draw' && item.points && item.points.length > 1) {
          const [r, g, b] = hexToRgbNorm(item.color || '#6366f1');
          for (let i = 1; i < item.points.length; i++) {
            const p0 = item.points[i - 1];
            const p1 = item.points[i];
            page.drawLine({
              start: { x: p0.x * pw, y: ph - p0.y * ph },
              end: { x: p1.x * pw, y: ph - p1.y * ph },
              thickness: item.strokeWidth || 2.5,
              color: rgb(r, g, b),
            });
          }
        } else if ((item.type === 'signature' || item.type === 'qr') && (item.sigDataUrl || item.qrDataUrl)) {
          const dataUrl = item.sigDataUrl || item.qrDataUrl!;
          const pngBytes = await fetch(dataUrl).then((r) => r.arrayBuffer());
          const img = await outDoc.embedPng(pngBytes);
          const iw = (item.width || 0.2) * pw;
          const ih = item.type === 'qr' ? iw : (item.height || 0.08) * ph;
          page.drawImage(img, {
            x: item.x * pw,
            y: ph - (item.y * ph + ih),
            width: iw,
            height: ih,
          });
        }
      }

      const saved = await outDoc.save();
      const baseName = (currentDocument.title || 'document').replace(/\.pdf$/i, '');
      const hasEdits = canvasItems.length > 0 || Boolean(watermarkConfig.text?.trim());
      triggerBlobDownload(
        new Blob([new Uint8Array(saved)], { type: 'application/pdf' }),
        `${baseName}${hasEdits ? '_edited' : ''}.pdf`,
      );
      toast.success('PDF exported', hasEdits ? 'All annotations and stamps were embedded.' : 'Downloaded clean PDF copy.');
    } catch (err: any) {
      console.error('Export failed:', err);
      toast.error('Export failed', err?.message || 'Could not generate edited PDF.');
    } finally {
      setIsExporting(false);
    }
  };

  const pageItems = canvasItems.filter((it) => it.page === currentPage);

  const tools: { id: ToolType; label: string; icon: React.ReactNode }[] = [
    { id: 'select', label: 'Select', icon: <MousePointer2 size={15} /> },
    { id: 'text', label: 'Text', icon: <Type size={15} /> },
    { id: 'highlight', label: 'Highlight', icon: <Highlighter size={15} /> },
    { id: 'draw', label: 'Draw', icon: <PenLine size={15} /> },
    { id: 'signature', label: 'Sign', icon: <PenTool size={15} /> },
    { id: 'qr', label: 'Stamp QR', icon: <QrCode size={15} /> },
  ];

  const colorPresets = ['#6366f1', '#ef4444', '#facc15', '#10b981', '#0f172a', '#ffffff'];

  if (!currentDocument) {
    return (
      <div className="flex-1 flex items-center justify-center bg-background text-muted-foreground">
        Select a document to begin editing.
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col h-full min-w-0 bg-slate-100 dark:bg-[#07090e] overflow-hidden">
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b border-border bg-white/90 dark:bg-[#0c101a]/95 backdrop-blur-xl z-20">
        {/* Left: Thumbnails + Annotation Tools */}
        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            onClick={() => setShowThumbnails((s) => !s)}
            className={`p-1.5 rounded-lg border transition-colors ${
              showThumbnails
                ? 'bg-indigo-500/15 border-indigo-500/30 text-indigo-500 dark:text-indigo-300'
                : 'border-transparent text-muted-foreground hover:bg-secondary'
            }`}
            title="Toggle page thumbnails"
          >
            <PanelLeft size={16} />
          </button>

          <div className="h-5 w-px bg-border mx-1" />

          <div className="flex items-center bg-secondary/60 dark:bg-white/5 p-0.5 rounded-lg border border-border gap-0.5">
            {tools.map((t) => (
              <button
                key={t.id}
                onClick={() => {
                  if (t.id === 'signature' && savedSignatures.length === 0) {
                    setShowSignaturePad(true);
                  }
                  setActiveTool(t.id);
                }}
                className={`px-2 py-1 rounded-md text-xs font-medium flex items-center gap-1.5 transition-all ${
                  activeTool === t.id
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'text-muted-foreground hover:text-foreground hover:bg-black/5 dark:hover:bg-white/5'
                }`}
                title={t.label}
              >
                {t.icon}
                <span className="hidden xl:inline">{t.label}</span>
              </button>
            ))}
          </div>

          {/* Color Dots */}
          <div className="hidden sm:flex items-center gap-1 ml-1">
            {colorPresets.map((c) => (
              <button
                key={c}
                onClick={() => setBrushColor(c)}
                className={`w-4 h-4 rounded-full border transition-transform ${
                  brushColor === c ? 'scale-125 ring-2 ring-indigo-500 ring-offset-1 ring-offset-background' : 'border-border'
                }`}
                style={{ backgroundColor: c }}
                title={`Color ${c}`}
              />
            ))}
          </div>

          {activeTool === 'text' && (
            <select
              value={fontSize}
              onChange={(e) => setFontSize(Number(e.target.value))}
              className="text-xs px-1.5 py-1 rounded-md border border-border bg-card text-foreground"
            >
              {[12, 14, 16, 20, 24, 32, 40].map((s) => (
                <option key={s} value={s}>{s}px</option>
              ))}
            </select>
          )}

          {activeTool === 'draw' && (
            <select
              value={brushWidth}
              onChange={(e) => setBrushWidth(Number(e.target.value))}
              className="text-xs px-1.5 py-1 rounded-md border border-border bg-card text-foreground"
            >
              {[2, 3, 5, 8, 12].map((s) => (
                <option key={s} value={s}>{s}px</option>
              ))}
            </select>
          )}

          <div className="h-5 w-px bg-border mx-1 hidden md:block" />

          <button
            onClick={undo}
            disabled={undoStack.length === 0}
            className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-secondary disabled:opacity-30"
            title="Undo (Ctrl+Z)"
          >
            <Undo2 size={15} />
          </button>
          <button
            onClick={redo}
            disabled={redoStack.length === 0}
            className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-secondary disabled:opacity-30"
            title="Redo (Ctrl+Shift+Z)"
          >
            <Redo2 size={15} />
          </button>

          {selectedItemId && (
            <button
              onClick={() => removeCanvasItem(selectedItemId)}
              className="p-1.5 rounded-lg text-red-500 hover:bg-red-500/10"
              title="Delete selected item"
            >
              <Trash2 size={15} />
            </button>
          )}
        </div>

        {/* Center: Page Controls + Zoom */}
        <div className="flex items-center gap-1.5">
          <div className="flex items-center gap-1 bg-secondary/60 dark:bg-white/5 px-1.5 py-0.5 rounded-lg border border-border text-xs">
            <button
              onClick={() => setCurrentPage(Math.max(0, currentPage - 1))}
              disabled={currentPage <= 0}
              className="p-1 rounded hover:bg-black/5 dark:hover:bg-white/10 disabled:opacity-30"
            >
              <ChevronLeft size={14} />
            </button>
            <input
              type="number"
              min={1}
              max={totalPages}
              value={currentPage + 1}
              onChange={(e) => {
                const p = parseInt(e.target.value, 10);
                if (p >= 1 && p <= totalPages) setCurrentPage(p - 1);
              }}
              className="w-10 text-center bg-transparent font-semibold focus:outline-none"
            />
            <span className="text-muted-foreground pr-1">/ {totalPages}</span>
            <button
              onClick={() => setCurrentPage(Math.min(totalPages - 1, currentPage + 1))}
              disabled={currentPage >= totalPages - 1}
              className="p-1 rounded hover:bg-black/5 dark:hover:bg-white/10 disabled:opacity-30"
            >
              <ChevronRight size={14} />
            </button>
          </div>

          <div className="flex items-center gap-0.5 bg-secondary/60 dark:bg-white/5 px-1 py-0.5 rounded-lg border border-border text-xs">
            <button
              onClick={() => setZoomLevel(zoomLevel - 15)}
              className="p-1 rounded hover:bg-black/5 dark:hover:bg-white/10"
              title="Zoom out"
            >
              <ZoomOut size={14} />
            </button>
            <span className="w-11 text-center font-mono font-semibold">{zoomLevel}%</span>
            <button
              onClick={() => setZoomLevel(zoomLevel + 15)}
              className="p-1 rounded hover:bg-black/5 dark:hover:bg-white/10"
              title="Zoom in"
            >
              <ZoomIn size={14} />
            </button>
          </div>

          <button
            onClick={() => setRotation((r) => (r + 90) % 360)}
            className="p-1.5 rounded-lg border border-border text-muted-foreground hover:text-foreground hover:bg-secondary"
            title="Rotate view 90°"
          >
            <RotateCw size={15} />
          </button>
        </div>

        {/* Right: Search, Watermark, Export */}
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => setShowSearch((s) => !s)}
            className={`p-1.5 rounded-lg border transition-colors ${
              showSearch
                ? 'bg-indigo-500/15 border-indigo-500/30 text-indigo-400'
                : 'border-border text-muted-foreground hover:text-foreground hover:bg-secondary'
            }`}
            title="Search text (Ctrl+F)"
          >
            <Search size={15} />
          </button>
          <button
            onClick={() => setWatermarkConfig({ showModal: true })}
            className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium flex items-center gap-1.5 transition-colors ${
              watermarkConfig.text
                ? 'bg-indigo-500/15 border-indigo-500/30 text-indigo-500 dark:text-indigo-300'
                : 'border-border text-muted-foreground hover:text-foreground hover:bg-secondary'
            }`}
            title="Add watermark"
          >
            <Droplets size={14} />
            <span className="hidden lg:inline">Watermark</span>
          </button>
          <button
            onClick={handleExportPdf}
            disabled={!pdfBytes || isExporting}
            className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-1.5 shadow-sm transition-colors"
          >
            {isExporting ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
            <span>Export PDF</span>
          </button>
        </div>
      </div>

      {/* Inline Search Bar */}
      {showSearch && (
        <div className="flex items-center gap-2 px-4 py-2 border-b border-border bg-white dark:bg-[#0e1320] text-xs">
          <Search size={14} className="text-muted-foreground" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') runSearch(searchTerm);
              if (e.key === 'Escape') setShowSearch(false);
            }}
            placeholder="Find text across pages and press Enter..."
            className="flex-1 bg-transparent focus:outline-none text-foreground"
            autoFocus
          />
          {searchHits.length > 0 && (
            <div className="flex items-center gap-1.5 text-muted-foreground">
              <span>
                {searchHitIdx + 1} of {searchHits.length} page{searchHits.length === 1 ? '' : 's'}
              </span>
              <button onClick={() => jumpSearch(-1)} className="px-1.5 py-0.5 rounded bg-secondary hover:bg-border">Prev</button>
              <button onClick={() => jumpSearch(1)} className="px-1.5 py-0.5 rounded bg-secondary hover:bg-border">Next</button>
            </div>
          )}
          <button
            onClick={() => runSearch(searchTerm)}
            className="px-2.5 py-1 rounded-md bg-indigo-600 text-white font-semibold"
          >
            Find
          </button>
          <button onClick={() => setShowSearch(false)} className="p-1 text-muted-foreground hover:text-foreground">
            <X size={14} />
          </button>
        </div>
      )}

      {/* Body: Thumbnails Rail + Main Canvas Viewport */}
      <div className="flex-1 flex overflow-hidden min-h-0">
        {showThumbnails && pdfDoc && (
          <div className="w-36 hidden md:flex flex-col gap-3 p-3 overflow-y-auto border-r border-border bg-white/60 dark:bg-[#0a0e17] shrink-0">
            <div className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground px-1">
              Pages ({totalPages})
            </div>
            {Array.from({ length: Math.min(totalPages, 24) }).map((_, idx) => {
              const active = idx === currentPage;
              const isHit = searchHits.includes(idx);
              return (
                <button
                  key={idx}
                  onClick={() => setCurrentPage(idx)}
                  className={`group flex flex-col items-center gap-1 p-1.5 rounded-xl border transition-all ${
                    active
                      ? 'border-indigo-500 bg-indigo-500/10 shadow-md'
                      : isHit
                        ? 'border-amber-400/70 bg-amber-500/5'
                        : 'border-border hover:border-indigo-400/50 bg-card/50'
                  }`}
                >
                  <div className="w-full aspect-[1/1.3] bg-white rounded-md overflow-hidden flex items-center justify-center shadow-sm">
                    {thumbnails[idx] ? (
                      <img src={thumbnails[idx]} alt={`Page ${idx + 1}`} className="w-full h-full object-contain" />
                    ) : (
                      <span className="text-[10px] text-slate-400">{idx + 1}</span>
                    )}
                  </div>
                  <span className={`text-[10px] font-semibold ${active ? 'text-indigo-500 dark:text-indigo-300' : 'text-muted-foreground'}`}>
                    Page {idx + 1}
                  </span>
                </button>
              );
            })}
            {totalPages > 24 && (
              <div className="text-[10px] text-muted-foreground text-center px-1">
                Use page box above to jump to pages 25–{totalPages}.
              </div>
            )}
          </div>
        )}

        {/* Canvas Viewport */}
        <div className="flex-1 overflow-auto flex flex-col items-center p-6 sm:p-10 relative">
          {isLoading && (
            <div className="flex-1 flex flex-col items-center justify-center gap-3 text-muted-foreground">
              <Loader2 size={32} className="animate-spin text-indigo-500" />
              <p className="text-sm font-medium">Loading PDF document...</p>
            </div>
          )}

          {loadError && !isLoading && (
            <div className="m-auto max-w-md w-full rounded-2xl border border-amber-500/30 bg-white dark:bg-[#0f172a] p-8 text-center shadow-xl">
              <div className="w-14 h-14 mx-auto mb-4 rounded-2xl bg-amber-500/15 flex items-center justify-center text-amber-500">
                <FileWarning size={28} />
              </div>
              <h3 className="text-lg font-bold text-foreground mb-2">PDF Unavailable</h3>
              <p className="text-sm text-muted-foreground leading-relaxed mb-6">{loadError}</p>
              <label className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-semibold cursor-pointer">
                <Upload size={16} />
                Re-upload PDF File
                <input type="file" accept=".pdf" className="hidden" onChange={handleReupload} />
              </label>
            </div>
          )}

          {!isLoading && !loadError && pdfDoc && (
            <div className="relative shadow-2xl rounded-md overflow-hidden bg-white select-none shrink-0 ring-1 ring-black/10 dark:ring-white/10">
              <canvas ref={canvasRef} className="block" />

              {/* Watermark Preview Overlay */}
              {watermarkConfig.text && (
                <div
                  className="absolute inset-0 pointer-events-none flex items-center justify-center overflow-hidden"
                  style={{ zIndex: 5 }}
                >
                  <span
                    className="font-bold uppercase whitespace-nowrap"
                    style={{
                      color: watermarkConfig.color,
                      opacity: watermarkConfig.opacity,
                      fontSize: `${watermarkConfig.fontSize * (watermarkConfig.scale / 100) * (zoomLevel / 100)}px`,
                      transform: `rotate(${watermarkConfig.rotation}deg)`,
                      fontFamily: watermarkConfig.fontFamily,
                    }}
                  >
                    {watermarkConfig.text}
                  </span>
                </div>
              )}

              {/* Interactive Annotation Layer */}
              <div
                ref={overlayRef}
                onMouseDown={handleOverlayMouseDown}
                onMouseMove={handleOverlayMouseMove}
                onMouseUp={handleOverlayMouseUp}
                onMouseLeave={handleOverlayMouseUp}
                className={`absolute inset-0 z-10 ${
                  activeTool === 'select'
                    ? 'cursor-default'
                    : activeTool === 'text'
                      ? 'cursor-text'
                      : 'cursor-crosshair'
                }`}
              >
                {/* Freehand SVG strokes */}
                <svg className="absolute inset-0 w-full h-full pointer-events-none" viewBox={`0 0 ${pageSize.w} ${pageSize.h}`}>
                  {pageItems
                    .filter((it) => it.type === 'draw' && it.points)
                    .map((it) => {
                      const d = it
                        .points!.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x * pageSize.w} ${p.y * pageSize.h}`)
                        .join(' ');
                      return (
                        <path
                          key={it.id}
                          d={d}
                          fill="none"
                          stroke={it.color || '#6366f1'}
                          strokeWidth={it.strokeWidth || 3}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          className={activeTool === 'select' ? 'pointer-events-auto cursor-pointer' : ''}
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedItemId(it.id);
                          }}
                        />
                      );
                    })}
                  {liveStroke.length > 1 && (
                    <path
                      d={liveStroke
                        .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x * pageSize.w} ${p.y * pageSize.h}`)
                        .join(' ')}
                      fill="none"
                      stroke={brushColor}
                      strokeWidth={brushWidth}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  )}
                </svg>

                {/* Highlight Draft */}
                {highlightDraft && (
                  <div
                    className="absolute pointer-events-none rounded-sm"
                    style={{
                      left: `${Math.min(highlightDraft.startX, highlightDraft.curX) * 100}%`,
                      top: `${Math.min(highlightDraft.startY, highlightDraft.curY) * 100}%`,
                      width: `${Math.abs(highlightDraft.curX - highlightDraft.startX) * 100}%`,
                      height: `${Math.abs(highlightDraft.curY - highlightDraft.startY) * 100}%`,
                      backgroundColor: brushColor === '#6366f1' ? '#facc15' : brushColor,
                      opacity: 0.35,
                    }}
                  />
                )}

                {/* Positioned items: highlight, text, signature, qr */}
                {pageItems
                  .filter((it) => it.type !== 'draw')
                  .map((it) => {
                    const isSelected = selectedItemId === it.id;
                    return (
                      <div
                        key={it.id}
                        onMouseDown={(e) => {
                          if (activeTool !== 'select') return;
                          e.stopPropagation();
                          setSelectedItemId(it.id);
                          pushHistory();
                          const coords = getNormCoords(e);
                          dragRef.current = {
                            id: it.id,
                            offsetX: coords.x - it.x,
                            offsetY: coords.y - it.y,
                          };
                        }}
                        className={`absolute group ${
                          isSelected ? 'ring-2 ring-indigo-500 ring-offset-1' : 'hover:ring-1 hover:ring-indigo-400/60'
                        } ${activeTool === 'select' ? 'cursor-move' : 'pointer-events-none'}`}
                        style={{
                          left: `${it.x * 100}%`,
                          top: `${it.y * 100}%`,
                          width: it.width ? `${it.width * 100}%` : undefined,
                          height: it.height ? `${it.height * 100}%` : undefined,
                          ...(it.type === 'highlight'
                            ? {
                                backgroundColor: it.color || '#facc15',
                                opacity: it.opacity ?? 0.35,
                              }
                            : {}),
                        }}
                      >
                        {it.type === 'text' && (
                          <div
                            contentEditable
                            suppressContentEditableWarning
                            onMouseDown={(e) => e.stopPropagation()}
                            onBlur={(e) => updateCanvasItem(it.id, { text: e.currentTarget.textContent || '' })}
                            style={{
                              color: it.color || '#0f172a',
                              fontSize: `${(it.fontSize || 16) * (zoomLevel / 100)}px`,
                              fontWeight: 700,
                              lineHeight: 1.2,
                            }}
                            className="px-1 py-0.5 whitespace-pre outline-none bg-white/60 rounded"
                          >
                            {it.text}
                          </div>
                        )}
                        {it.type === 'signature' && it.sigDataUrl && (
                          <img src={it.sigDataUrl} alt="Signature" className="w-full h-full object-contain pointer-events-none" />
                        )}
                        {it.type === 'qr' && it.qrDataUrl && (
                          <div className="bg-white p-1.5 rounded shadow border border-slate-200 flex flex-col items-center">
                            <img src={it.qrDataUrl} alt="QR Stamp" className="w-full aspect-square object-contain pointer-events-none" />
                            <span className="text-[8px] font-bold text-slate-700 mt-0.5 tracking-tight">SCAN PDF</span>
                          </div>
                        )}
                        {isSelected && (
                          <button
                            onMouseDown={(e) => e.stopPropagation()}
                            onClick={() => removeCanvasItem(it.id)}
                            className="absolute -top-3 -right-3 w-5 h-5 rounded-full bg-red-600 text-white flex items-center justify-center shadow hover:bg-red-500"
                            title="Delete"
                          >
                            <X size={11} />
                          </button>
                        )}
                      </div>
                    );
                  })}
              </div>
            </div>
          )}

          {/* Bottom hint when placing signature / QR */}
          {(activeTool === 'signature' || activeTool === 'qr' || activeTool === 'text' || activeTool === 'highlight' || activeTool === 'draw') && (
            <div className="sticky bottom-3 mt-4 px-4 py-1.5 rounded-full bg-indigo-600 text-white text-xs font-semibold shadow-lg">
              {activeTool === 'signature' && 'Click anywhere on the page to place your signature'}
              {activeTool === 'qr' && 'Click anywhere on the page to stamp your QR code'}
              {activeTool === 'text' && 'Click anywhere on the page to add editable text'}
              {activeTool === 'highlight' && 'Click and drag across text to highlight'}
              {activeTool === 'draw' && 'Click and drag to draw freehand annotations'}
            </div>
          )}
        </div>
      </div>

      {showSignaturePad && (
        <SignaturePad
          onClose={() => setShowSignaturePad(false)}
          onSaved={(dataUrl) => {
            setPendingSignatureUrl(dataUrl);
            setActiveTool('signature');
            toast.success('Signature ready', 'Click anywhere on the PDF to place it.');
          }}
        />
      )}
    </div>
  );
}
