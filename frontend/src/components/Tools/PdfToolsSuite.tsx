'use client';

import React, { useState } from 'react';
import { getApiUrl, triggerBlobDownload, formatBytes } from '../../lib/api';
import { toast } from '../UI/Toast';
import {
  Layers,
  Scissors,
  Minimize2,
  Droplets,
  Image as ImageIcon,
  RotateCw,
  Upload,
  Download,
  Loader2,
  Trash2,
  ArrowUp,
  ArrowDown,
  FileText,
} from 'lucide-react';

type ToolTab = 'merge' | 'split' | 'compress' | 'watermark' | 'images' | 'organize';

interface PageOp {
  pageIndex: number;
  rotation: number;
}

export default function PdfToolsSuite() {
  const [tab, setTab] = useState<ToolTab>('merge');
  const [busy, setBusy] = useState(false);

  // Merge state
  const [mergeFiles, setMergeFiles] = useState<File[]>([]);

  // Split state
  const [splitFile, setSplitFile] = useState<File | null>(null);
  const [splitRanges, setSplitRanges] = useState('1-2');

  // Compress state
  const [compressFile, setCompressFile] = useState<File | null>(null);
  const [compressQuality, setCompressQuality] = useState<'low' | 'medium' | 'high' | 'extreme'>('medium');
  const [compressResult, setCompressResult] = useState<{ before: number; after: number; ratio: number } | null>(null);

  // Watermark state
  const [wmFile, setWmFile] = useState<File | null>(null);
  const [wmText, setWmText] = useState('CONFIDENTIAL');
  const [wmOpacity, setWmOpacity] = useState(0.22);
  const [wmFontSize, setWmFontSize] = useState(48);
  const [wmColor, setWmColor] = useState('#64748b');
  const [wmRotation, setWmRotation] = useState(45);
  const [wmPosition, setWmPosition] = useState<'center' | 'top' | 'bottom' | 'tiled'>('center');

  // Images to PDF state
  const [imgFiles, setImgFiles] = useState<File[]>([]);
  const [imgPageMode, setImgPageMode] = useState<'a4' | 'fit'>('a4');

  // Organize pages state
  const [orgFile, setOrgFile] = useState<File | null>(null);
  const [orgPages, setOrgPages] = useState<PageOp[]>([]);

  const handleLoadOrgFile = async (file: File | undefined) => {
    if (!file) return;
    setOrgFile(file);
    try {
      const ab = await file.arrayBuffer();
      const { PDFDocument } = await import('pdf-lib');
      const doc = await PDFDocument.load(ab, { ignoreEncryption: true });
      setOrgPages(Array.from({ length: doc.getPageCount() }, (_, i) => ({ pageIndex: i, rotation: 0 })));
    } catch (err: any) {
      toast.error('Could not inspect PDF', err?.message);
    }
  };

  const runMerge = async () => {
    if (mergeFiles.length < 2) return toast.warning('Add at least 2 PDFs to merge');
    setBusy(true);
    try {
      const fd = new FormData();
      mergeFiles.forEach((f) => fd.append('files', f));
      const res = await fetch(`${getApiUrl()}/documents/merge`, { method: 'POST', body: fd });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).message || 'Merge failed');
      triggerBlobDownload(await res.blob(), 'merged.pdf');
      toast.success('PDFs merged successfully!');
    } catch (e: any) {
      toast.error('Merge failed', e.message);
    } finally {
      setBusy(false);
    }
  };

  const runSplit = async () => {
    if (!splitFile) return toast.warning('Upload a PDF first');
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append('files', splitFile);
      fd.append('ranges', splitRanges);
      const res = await fetch(`${getApiUrl()}/documents/split`, { method: 'POST', body: fd });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).message || 'Split failed');
      triggerBlobDownload(await res.blob(), `split_${splitFile.name}`);
      toast.success('Extracted pages downloaded!');
    } catch (e: any) {
      toast.error('Split failed', e.message);
    } finally {
      setBusy(false);
    }
  };

  const runCompress = async () => {
    if (!compressFile) return toast.warning('Upload a PDF first');
    setBusy(true);
    setCompressResult(null);
    try {
      const fd = new FormData();
      fd.append('files', compressFile);
      fd.append('quality', compressQuality);
      const res = await fetch(`${getApiUrl()}/documents/compress`, { method: 'POST', body: fd });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).message || 'Compression failed');
      const before = Number(res.headers.get('X-Original-Size') || compressFile.size);
      const after = Number(res.headers.get('X-Compressed-Size') || 0);
      const ratio = Number(res.headers.get('X-Compression-Ratio') || 0);
      const blob = await res.blob();
      setCompressResult({ before, after: after || blob.size, ratio });
      triggerBlobDownload(blob, `compressed_${compressFile.name}`);
      toast.success('PDF optimized & downloaded!', `Saved ${Math.round(ratio * 100)}%`);
    } catch (e: any) {
      toast.error('Compression failed', e.message);
    } finally {
      setBusy(false);
    }
  };

  const runWatermark = async () => {
    if (!wmFile) return toast.warning('Upload a PDF first');
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append('files', wmFile);
      fd.append('text', wmText);
      fd.append('opacity', String(wmOpacity));
      fd.append('fontSize', String(wmFontSize));
      fd.append('color', wmColor);
      fd.append('rotation', String(wmRotation));
      fd.append('position', wmPosition);
      const res = await fetch(`${getApiUrl()}/documents/watermark`, { method: 'POST', body: fd });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).message || 'Watermark failed');
      triggerBlobDownload(await res.blob(), `watermarked_${wmFile.name}`);
      toast.success('Watermarked PDF downloaded!');
    } catch (e: any) {
      toast.error('Watermark failed', e.message);
    } finally {
      setBusy(false);
    }
  };

  const runImagesToPdf = async () => {
    if (imgFiles.length === 0) return toast.warning('Add at least one PNG or JPEG image');
    setBusy(true);
    try {
      const fd = new FormData();
      imgFiles.forEach((f) => fd.append('files', f));
      fd.append('pageMode', imgPageMode);
      const res = await fetch(`${getApiUrl()}/documents/images-to-pdf`, { method: 'POST', body: fd });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).message || 'Conversion failed');
      triggerBlobDownload(await res.blob(), 'images_converted.pdf');
      toast.success('Images converted to PDF!');
    } catch (e: any) {
      toast.error('Conversion failed', e.message);
    } finally {
      setBusy(false);
    }
  };

  const runOrganize = async () => {
    if (!orgFile || orgPages.length === 0) return toast.warning('Upload a PDF and keep at least one page');
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append('files', orgFile);
      fd.append('operations', JSON.stringify(orgPages));
      const res = await fetch(`${getApiUrl()}/documents/organize`, { method: 'POST', body: fd });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).message || 'Organize failed');
      triggerBlobDownload(await res.blob(), `organized_${orgFile.name}`);
      toast.success('Organized PDF downloaded!');
    } catch (e: any) {
      toast.error('Organize failed', e.message);
    } finally {
      setBusy(false);
    }
  };

  const tabs: { id: ToolTab; label: string; desc: string; icon: React.ReactNode }[] = [
    { id: 'merge', label: 'Merge PDFs', desc: 'Combine multiple PDFs in exact order', icon: <Layers size={18} /> },
    { id: 'split', label: 'Split Pages', desc: 'Extract specific pages or ranges', icon: <Scissors size={18} /> },
    { id: 'compress', label: 'Compress', desc: 'Strip metadata & optimize streams', icon: <Minimize2 size={18} /> },
    { id: 'watermark', label: 'Watermark', desc: 'Stamp custom text across all pages', icon: <Droplets size={18} /> },
    { id: 'images', label: 'Images → PDF', desc: 'Convert PNG/JPG scans into a PDF', icon: <ImageIcon size={18} /> },
    { id: 'organize', label: 'Rotate & Reorder', desc: 'Rotate, sort, or delete pages', icon: <RotateCw size={18} /> },
  ];

  return (
    <div className="flex-1 overflow-y-auto p-6 md:p-8 space-y-6">
      <div>
        <h1 className="text-3xl font-extrabold tracking-tight text-foreground">PDF Toolkit & Converter</h1>
        <p className="text-sm text-muted-foreground mt-1">
          Fast server-side PDF utilities powered by <code>pdf-lib</code>. Process files instantly with no limits or watermarks.
        </p>
      </div>

      {/* Tool Selector Grid */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        {tabs.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`text-left p-4 rounded-2xl border transition-all ${
              tab === t.id
                ? 'border-indigo-500 bg-indigo-500/10 text-foreground shadow-md'
                : 'border-border bg-card text-muted-foreground hover:text-foreground hover:border-indigo-400/40'
            }`}
          >
            <div className={`mb-2 ${tab === t.id ? 'text-indigo-500 dark:text-indigo-400' : ''}`}>{t.icon}</div>
            <div className="font-bold text-xs">{t.label}</div>
            <div className="text-[10px] text-muted-foreground mt-0.5 line-clamp-2">{t.desc}</div>
          </button>
        ))}
      </div>

      {/* Active Tool Panel */}
      <div className="glass-card rounded-2xl p-6 md:p-8 max-w-3xl space-y-5">
        {tab === 'merge' && (
          <>
            <h2 className="text-lg font-bold text-foreground">Merge Multiple PDFs</h2>
            <label className="block border-2 border-dashed border-border hover:border-indigo-400 rounded-2xl p-6 text-center cursor-pointer bg-secondary/20 dark:bg-black/20">
              <Upload size={22} className="mx-auto text-indigo-400 mb-2" />
              <span className="text-sm font-semibold text-foreground block">Click to add PDF files</span>
              <span className="text-xs text-muted-foreground">Select 2 or more PDFs (up to 20)</span>
              <input
                type="file"
                multiple
                accept=".pdf"
                className="hidden"
                onChange={(e) => setMergeFiles((prev) => [...prev, ...Array.from(e.target.files || [])])}
              />
            </label>
            {mergeFiles.length > 0 && (
              <div className="space-y-2">
                {mergeFiles.map((f, i) => (
                  <div key={`${f.name}-${i}`} className="flex items-center gap-3 p-3 rounded-xl border border-border bg-background">
                    <FileText size={16} className="text-indigo-400 shrink-0" />
                    <span className="flex-1 text-sm font-medium text-foreground truncate">{f.name}</span>
                    <span className="text-xs text-muted-foreground">{formatBytes(f.size)}</span>
                    <button
                      disabled={i === 0}
                      onClick={() => {
                        const copy = [...mergeFiles];
                        [copy[i - 1], copy[i]] = [copy[i], copy[i - 1]];
                        setMergeFiles(copy);
                      }}
                      className="p-1 rounded hover:bg-secondary disabled:opacity-30"
                    >
                      <ArrowUp size={13} />
                    </button>
                    <button
                      disabled={i === mergeFiles.length - 1}
                      onClick={() => {
                        const copy = [...mergeFiles];
                        [copy[i + 1], copy[i]] = [copy[i], copy[i + 1]];
                        setMergeFiles(copy);
                      }}
                      className="p-1 rounded hover:bg-secondary disabled:opacity-30"
                    >
                      <ArrowDown size={13} />
                    </button>
                    <button onClick={() => setMergeFiles(mergeFiles.filter((_, idx) => idx !== i))} className="p-1 text-red-400 hover:bg-red-500/10 rounded">
                      <Trash2 size={13} />
                    </button>
                  </div>
                ))}
              </div>
            )}
            <button onClick={runMerge} disabled={busy || mergeFiles.length < 2} className="px-6 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-sm font-bold flex items-center gap-2">
              {busy ? <Loader2 size={16} className="animate-spin" /> : <Download size={16} />} Merge & Download PDF
            </button>
          </>
        )}

        {tab === 'split' && (
          <>
            <h2 className="text-lg font-bold text-foreground">Extract / Split Pages</h2>
            <label className="block border-2 border-dashed border-border hover:border-indigo-400 rounded-2xl p-6 text-center cursor-pointer bg-secondary/20 dark:bg-black/20">
              <Upload size={22} className="mx-auto text-indigo-400 mb-2" />
              <span className="text-sm font-semibold text-foreground block">{splitFile ? splitFile.name : 'Choose a PDF file'}</span>
              <input type="file" accept=".pdf" className="hidden" onChange={(e) => setSplitFile(e.target.files?.[0] || null)} />
            </label>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-muted-foreground">Pages to extract (1-indexed, e.g. <code>1-3, 5</code>)</label>
              <input type="text" value={splitRanges} onChange={(e) => setSplitRanges(e.target.value)} className="w-full px-3.5 py-2.5 rounded-xl border border-border bg-background text-foreground font-mono text-sm" />
            </div>
            <button onClick={runSplit} disabled={busy || !splitFile} className="px-6 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-sm font-bold flex items-center gap-2">
              {busy ? <Loader2 size={16} className="animate-spin" /> : <Download size={16} />} Extract & Download PDF
            </button>
          </>
        )}

        {tab === 'compress' && (
          <>
            <h2 className="text-lg font-bold text-foreground">Compress & Optimize PDF</h2>
            <label className="block border-2 border-dashed border-border hover:border-indigo-400 rounded-2xl p-6 text-center cursor-pointer bg-secondary/20 dark:bg-black/20">
              <Upload size={22} className="mx-auto text-indigo-400 mb-2" />
              <span className="text-sm font-semibold text-foreground block">{compressFile ? `${compressFile.name} (${formatBytes(compressFile.size)})` : 'Choose a PDF file'}</span>
              <input type="file" accept=".pdf" className="hidden" onChange={(e) => { setCompressFile(e.target.files?.[0] || null); setCompressResult(null); }} />
            </label>
            <div className="flex gap-2 flex-wrap">
              {(['low', 'medium', 'high', 'extreme'] as const).map((q) => (
                <button key={q} onClick={() => setCompressQuality(q)} className={`px-4 py-2 rounded-xl border text-xs font-bold capitalize ${compressQuality === q ? 'bg-indigo-600 text-white border-indigo-600' : 'border-border text-muted-foreground hover:text-foreground'}`}>
                  {q}
                </button>
              ))}
            </div>
            {compressResult && (
              <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-xs text-emerald-600 dark:text-emerald-300 flex items-center justify-between">
                <span>Before: <strong>{formatBytes(compressResult.before)}</strong> → After: <strong>{formatBytes(compressResult.after)}</strong></span>
                <span className="font-black">{Math.round(compressResult.ratio * 100)}% smaller</span>
              </div>
            )}
            <button onClick={runCompress} disabled={busy || !compressFile} className="px-6 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-sm font-bold flex items-center gap-2">
              {busy ? <Loader2 size={16} className="animate-spin" /> : <Download size={16} />} Compress & Download
            </button>
          </>
        )}

        {tab === 'watermark' && (
          <>
            <h2 className="text-lg font-bold text-foreground">Add Text Watermark</h2>
            <label className="block border-2 border-dashed border-border hover:border-indigo-400 rounded-2xl p-6 text-center cursor-pointer bg-secondary/20 dark:bg-black/20">
              <Upload size={22} className="mx-auto text-indigo-400 mb-2" />
              <span className="text-sm font-semibold text-foreground block">{wmFile ? wmFile.name : 'Choose a PDF file'}</span>
              <input type="file" accept=".pdf" className="hidden" onChange={(e) => setWmFile(e.target.files?.[0] || null)} />
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div>
                <label className="font-semibold text-muted-foreground block mb-1">Watermark Text</label>
                <input type="text" value={wmText} onChange={(e) => setWmText(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-border bg-background text-foreground" />
              </div>
              <div>
                <label className="font-semibold text-muted-foreground block mb-1">Position</label>
                <select value={wmPosition} onChange={(e) => setWmPosition(e.target.value as any)} className="w-full px-3 py-2 rounded-xl border border-border bg-background text-foreground">
                  <option value="center">Centered Diagonal</option>
                  <option value="tiled">Tiled Pattern</option>
                  <option value="top">Header (Top)</option>
                  <option value="bottom">Footer (Bottom)</option>
                </select>
              </div>
              <div>
                <label className="font-semibold text-muted-foreground block mb-1">Opacity: {Math.round(wmOpacity * 100)}%</label>
                <input type="range" min={0.05} max={0.9} step={0.05} value={wmOpacity} onChange={(e) => setWmOpacity(parseFloat(e.target.value))} className="w-full accent-indigo-500" />
              </div>
              <div>
                <label className="font-semibold text-muted-foreground block mb-1">Font Size: {wmFontSize}pt</label>
                <input type="range" min={16} max={96} step={2} value={wmFontSize} onChange={(e) => setWmFontSize(parseInt(e.target.value, 10))} className="w-full accent-indigo-500" />
              </div>
              <div>
                <label className="font-semibold text-muted-foreground block mb-1">Rotation: {wmRotation}°</label>
                <input type="range" min={-90} max={90} step={5} value={wmRotation} onChange={(e) => setWmRotation(parseInt(e.target.value, 10))} className="w-full accent-indigo-500" />
              </div>
              <div>
                <label className="font-semibold text-muted-foreground block mb-1">Color</label>
                <input type="color" value={wmColor} onChange={(e) => setWmColor(e.target.value)} className="w-16 h-9 rounded border border-border cursor-pointer bg-transparent" />
              </div>
            </div>
            <button onClick={runWatermark} disabled={busy || !wmFile} className="px-6 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-sm font-bold flex items-center gap-2">
              {busy ? <Loader2 size={16} className="animate-spin" /> : <Download size={16} />} Stamp Watermark & Download
            </button>
          </>
        )}

        {tab === 'images' && (
          <>
            <h2 className="text-lg font-bold text-foreground">Convert Images (PNG / JPG) to PDF</h2>
            <label className="block border-2 border-dashed border-border hover:border-indigo-400 rounded-2xl p-6 text-center cursor-pointer bg-secondary/20 dark:bg-black/20">
              <ImageIcon size={22} className="mx-auto text-indigo-400 mb-2" />
              <span className="text-sm font-semibold text-foreground block">Select PNG or JPEG images</span>
              <input
                type="file"
                multiple
                accept="image/png,image/jpeg"
                className="hidden"
                onChange={(e) => setImgFiles((prev) => [...prev, ...Array.from(e.target.files || [])])}
              />
            </label>
            <div className="flex gap-2">
              <button onClick={() => setImgPageMode('a4')} className={`px-3.5 py-1.5 rounded-lg border text-xs font-bold ${imgPageMode === 'a4' ? 'bg-indigo-600 text-white border-indigo-600' : 'border-border text-muted-foreground'}`}>Fit to A4</button>
              <button onClick={() => setImgPageMode('fit')} className={`px-3.5 py-1.5 rounded-lg border text-xs font-bold ${imgPageMode === 'fit' ? 'bg-indigo-600 text-white border-indigo-600' : 'border-border text-muted-foreground'}`}>Original Image Size</button>
            </div>
            {imgFiles.length > 0 && (
              <div className="space-y-1.5">
                {imgFiles.map((f, i) => (
                  <div key={`${f.name}-${i}`} className="flex items-center justify-between px-3 py-2 rounded-xl border border-border bg-background text-xs">
                    <span className="truncate font-medium">{f.name}</span>
                    <button onClick={() => setImgFiles(imgFiles.filter((_, idx) => idx !== i))} className="text-red-400 hover:underline">Remove</button>
                  </div>
                ))}
              </div>
            )}
            <button onClick={runImagesToPdf} disabled={busy || imgFiles.length === 0} className="px-6 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-sm font-bold flex items-center gap-2">
              {busy ? <Loader2 size={16} className="animate-spin" /> : <Download size={16} />} Convert & Download PDF
            </button>
          </>
        )}

        {tab === 'organize' && (
          <>
            <h2 className="text-lg font-bold text-foreground">Rotate, Reorder, or Delete Pages</h2>
            <label className="block border-2 border-dashed border-border hover:border-indigo-400 rounded-2xl p-6 text-center cursor-pointer bg-secondary/20 dark:bg-black/20">
              <Upload size={22} className="mx-auto text-indigo-400 mb-2" />
              <span className="text-sm font-semibold text-foreground block">{orgFile ? `${orgFile.name} (${orgPages.length} pages kept)` : 'Choose a PDF file'}</span>
              <input type="file" accept=".pdf" className="hidden" onChange={(e) => handleLoadOrgFile(e.target.files?.[0])} />
            </label>
            {orgPages.length > 0 && (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                {orgPages.map((p, idx) => (
                  <div key={`${p.pageIndex}-${idx}`} className="p-3 rounded-xl border border-border bg-background flex flex-col items-center gap-2">
                    <div className="w-12 h-16 rounded border border-border bg-secondary flex items-center justify-center font-bold text-sm" style={{ transform: `rotate(${p.rotation}deg)` }}>
                      {p.pageIndex + 1}
                    </div>
                    <span className="text-[11px] font-medium text-muted-foreground">Page {p.pageIndex + 1} {p.rotation ? `(${p.rotation}°)` : ''}</span>
                    <div className="flex gap-1">
                      <button onClick={() => {
                        const copy = [...orgPages];
                        copy[idx] = { ...p, rotation: (p.rotation + 90) % 360 };
                        setOrgPages(copy);
                      }} className="p-1 rounded border border-border hover:bg-secondary" title="Rotate 90°">
                        <RotateCw size={12} />
                      </button>
                      <button disabled={idx === 0} onClick={() => {
                        const copy = [...orgPages];
                        [copy[idx - 1], copy[idx]] = [copy[idx], copy[idx - 1]];
                        setOrgPages(copy);
                      }} className="p-1 rounded border border-border hover:bg-secondary disabled:opacity-30" title="Move left">
                        <ArrowUp size={12} className="-rotate-90" />
                      </button>
                      <button disabled={idx === orgPages.length - 1} onClick={() => {
                        const copy = [...orgPages];
                        [copy[idx + 1], copy[idx]] = [copy[idx], copy[idx + 1]];
                        setOrgPages(copy);
                      }} className="p-1 rounded border border-border hover:bg-secondary disabled:opacity-30" title="Move right">
                        <ArrowDown size={12} className="-rotate-90" />
                      </button>
                      <button onClick={() => setOrgPages(orgPages.filter((_, i) => i !== idx))} className="p-1 rounded border border-border hover:bg-red-500/10 text-red-400" title="Delete page">
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
            <button onClick={runOrganize} disabled={busy || !orgFile || orgPages.length === 0} className="px-6 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-sm font-bold flex items-center gap-2">
              {busy ? <Loader2 size={16} className="animate-spin" /> : <Download size={16} />} Save Organized PDF
            </button>
          </>
        )}
      </div>
    </div>
  );
}
