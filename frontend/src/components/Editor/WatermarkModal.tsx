'use client';

import React, { useState, useEffect, useRef } from 'react';
import { useEditorStore } from '../../store/editorStore';
import { X, Eye, Droplets, Trash2 } from 'lucide-react';
import { trackPendoEvent } from '../../lib/pendo';

export default function WatermarkModal() {
  const { currentDocument, currentPage, watermarkConfig, setWatermarkConfig } = useEditorStore();
  const initialConfig = useRef(watermarkConfig);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [hasPreview, setHasPreview] = useState(false);

  useEffect(() => {
    if (watermarkConfig.showModal) {
      initialConfig.current = watermarkConfig;
    }
  }, [watermarkConfig.showModal]);

  useEffect(() => {
    if (!watermarkConfig.showModal || !currentDocument?.fileData) return;
    let cancelled = false;

    const renderMiniPreview = async () => {
      try {
        const pdfjsLib = await import('pdfjs-dist');
        pdfjsLib.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';
        const pdfDoc = await pdfjsLib.getDocument({ data: currentDocument.fileData!.slice(0) }).promise;
        if (cancelled) return;
        const page = await pdfDoc.getPage(Math.min(pdfDoc.numPages, currentPage + 1));
        if (cancelled || !previewCanvasRef.current) return;
        const viewport = page.getViewport({ scale: 0.48 });
        const canvas = previewCanvasRef.current;
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        await page.render({ canvasContext: ctx, viewport }).promise;
        if (!cancelled) setHasPreview(true);
      } catch {
        setHasPreview(false);
      }
    };

    renderMiniPreview();
    return () => {
      cancelled = true;
    };
  }, [watermarkConfig.showModal, currentDocument?.fileData, currentPage]);

  if (!watermarkConfig.showModal) return null;

  const handleCancel = () => setWatermarkConfig({ ...initialConfig.current, showModal: false });
  const handleApply = () => {
    trackPendoEvent("watermark_applied", {
      watermarkText: watermarkConfig.text,
      fontFamily: watermarkConfig.fontFamily,
      fontSize: watermarkConfig.fontSize,
      color: watermarkConfig.color,
      opacity: watermarkConfig.opacity,
      rotation: watermarkConfig.rotation,
      scale: watermarkConfig.scale,
      location: watermarkConfig.location,
      documentId: currentDocument?.id,
    });
    setWatermarkConfig({ showModal: false });
  };
  const handleRemove = () => setWatermarkConfig({ text: '', showModal: false });

  return (
    <div
      className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-[80] flex items-center justify-center p-4"
      onClick={handleCancel}
    >
      <div
        className="w-full max-w-3xl bg-white border border-slate-200 shadow-2xl rounded-2xl overflow-hidden flex flex-col text-slate-900"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
              <Droplets size={17} />
            </div>
            <div>
              <h3 className="font-bold text-base text-slate-900">Document Watermark</h3>
              <p className="text-xs text-slate-500">Applied across every page when you save or download.</p>
            </div>
          </div>
          <button
            onClick={handleCancel}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/70"
          >
            <X size={18} />
          </button>
        </div>

        {/* Body */}
        <div className="grid grid-cols-1 md:grid-cols-12">
          {/* Controls */}
          <div className="md:col-span-7 p-6 space-y-5 border-b md:border-b-0 md:border-r border-slate-200">
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-700">Watermark Text</label>
              <input
                type="text"
                placeholder="e.g. CONFIDENTIAL, DRAFT, DO NOT COPY"
                value={watermarkConfig.text}
                onChange={(e) => setWatermarkConfig({ text: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
              />
              <div className="flex gap-1.5 flex-wrap pt-1">
                {['CONFIDENTIAL', 'DRAFT', 'INTERNAL ONLY', 'SAMPLE'].map((preset) => (
                  <button
                    key={preset}
                    onClick={() => setWatermarkConfig({ text: preset })}
                    className="px-2 py-0.5 rounded-md border border-slate-200 bg-slate-50 hover:bg-indigo-50 hover:border-indigo-300 hover:text-indigo-700 text-[10px] font-bold text-slate-600 transition-colors"
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="col-span-2 space-y-1">
                <label className="text-xs font-semibold text-slate-600">Font Family</label>
                <select
                  value={watermarkConfig.fontFamily}
                  onChange={(e) => setWatermarkConfig({ fontFamily: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs text-slate-900"
                >
                  <option value="Helvetica">Helvetica (Sans)</option>
                  <option value="Times">Times (Serif)</option>
                  <option value="Courier">Courier (Mono)</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-600">Size (pt)</label>
                <input
                  type="number"
                  min={12}
                  max={144}
                  value={watermarkConfig.fontSize}
                  onChange={(e) => setWatermarkConfig({ fontSize: parseInt(e.target.value, 10) || 48 })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs text-slate-900"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <div className="flex justify-between text-xs">
                  <span className="font-semibold text-slate-600">Opacity</span>
                  <span className="font-bold text-slate-900">{Math.round(watermarkConfig.opacity * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0.05}
                  max={1}
                  step={0.05}
                  value={watermarkConfig.opacity}
                  onChange={(e) => setWatermarkConfig({ opacity: parseFloat(e.target.value) })}
                  className="w-full accent-indigo-600"
                />
              </div>
              <div className="space-y-1.5">
                <div className="flex justify-between text-xs">
                  <span className="font-semibold text-slate-600">Scale</span>
                  <span className="font-bold text-slate-900">{watermarkConfig.scale}%</span>
                </div>
                <input
                  type="range"
                  min={25}
                  max={200}
                  step={5}
                  value={watermarkConfig.scale}
                  onChange={(e) => setWatermarkConfig({ scale: parseInt(e.target.value, 10) })}
                  className="w-full accent-indigo-600"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <span className="text-xs font-semibold text-slate-600 block">Rotation</span>
                <div className="flex gap-1">
                  {[-45, 0, 45].map((deg) => (
                    <button
                      key={deg}
                      onClick={() => setWatermarkConfig({ rotation: deg })}
                      className={`flex-1 py-1.5 rounded-lg border text-xs font-bold transition-colors ${
                        watermarkConfig.rotation === deg
                          ? 'bg-indigo-600 text-white border-indigo-600'
                          : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      {deg}°
                    </button>
                  ))}
                </div>
              </div>
              <div className="space-y-1.5">
                <span className="text-xs font-semibold text-slate-600 block">Color</span>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={watermarkConfig.color}
                    onChange={(e) => setWatermarkConfig({ color: e.target.value })}
                    className="w-10 h-8 rounded-lg border border-slate-200 cursor-pointer bg-white"
                  />
                  <span className="text-xs font-mono text-slate-500 uppercase">{watermarkConfig.color}</span>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-600">Vertical Position</label>
                <select
                  value={watermarkConfig.verticalAlign}
                  onChange={(e) => setWatermarkConfig({ verticalAlign: e.target.value as any })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs text-slate-900"
                >
                  <option value="center">Center</option>
                  <option value="top">Top</option>
                  <option value="bottom">Bottom</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-600">Layering</label>
                <select
                  value={watermarkConfig.location}
                  onChange={(e) => setWatermarkConfig({ location: e.target.value as any })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs text-slate-900"
                >
                  <option value="top">In front of text</option>
                  <option value="behind">Behind page content</option>
                </select>
              </div>
            </div>
          </div>

          {/* Live Preview */}
          <div className="md:col-span-5 bg-[#eef1f5] p-6 flex flex-col items-center justify-center gap-3">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5 self-start">
              <Eye size={12} /> Live Preview
            </span>
            <div className="relative w-[220px] aspect-[1/1.38] bg-white rounded-md shadow-xl border border-slate-200 overflow-hidden flex items-center justify-center">
              {hasPreview ? (
                <canvas ref={previewCanvasRef} className="w-full h-full object-contain" />
              ) : (
                <div className="p-6 space-y-2 w-full opacity-40">
                  <div className="h-3 bg-slate-300 rounded w-3/4" />
                  <div className="h-2 bg-slate-200 rounded w-full" />
                  <div className="h-2 bg-slate-200 rounded w-5/6" />
                  <div className="h-2 bg-slate-200 rounded w-full" />
                  <div className="h-2 bg-slate-200 rounded w-2/3" />
                </div>
              )}
              {watermarkConfig.text && (
                <span
                  className="absolute font-bold uppercase whitespace-nowrap pointer-events-none select-none"
                  style={{
                    color: watermarkConfig.color,
                    opacity: watermarkConfig.opacity,
                    fontSize: `${watermarkConfig.fontSize * (watermarkConfig.scale / 100) * 0.38}px`,
                    transform: `rotate(${watermarkConfig.rotation}deg)`,
                    top:
                      watermarkConfig.verticalAlign === 'top'
                        ? '16%'
                        : watermarkConfig.verticalAlign === 'bottom'
                          ? '84%'
                          : '50%',
                    left: '50%',
                    translate: '-50% -50%',
                    fontFamily: watermarkConfig.fontFamily,
                  }}
                >
                  {watermarkConfig.text}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex items-center justify-between">
          <div>
            {watermarkConfig.text && (
              <button
                onClick={handleRemove}
                className="px-3 py-2 rounded-xl text-xs font-semibold text-rose-600 hover:bg-rose-50 flex items-center gap-1.5"
              >
                <Trash2 size={13} /> Clear Watermark
              </button>
            )}
          </div>
          <div className="flex gap-2">
            <button
              onClick={handleCancel}
              className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-200/70"
            >
              Cancel
            </button>
            <button
              onClick={handleApply}
              className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold shadow-sm"
            >
              Apply Watermark
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
