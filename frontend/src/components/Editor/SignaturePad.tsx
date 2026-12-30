'use client';

import React, { useState, useRef } from 'react';
import { useEditorStore } from '../../store/editorStore';
import { PenTool, Type, Upload, Trash2, Check, X } from 'lucide-react';
import { toast } from '../UI/Toast';
import { trackPendoEvent } from '../../lib/pendo';

interface SignaturePadProps {
  onClose: () => void;
  onSaved?: (dataUrl: string) => void;
}

const INK_COLORS = [
  { label: 'Obsidian Black', value: '#0f172a' },
  { label: 'Executive Navy', value: '#1e3a8a' },
  { label: 'Signature Indigo', value: '#4338ca' },
];

export default function SignaturePad({ onClose, onSaved }: SignaturePadProps) {
  const { addSignature, savedSignatures, removeSignature } = useEditorStore();
  const [activeMode, setActiveMode] = useState<'draw' | 'type' | 'upload'>('draw');

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [isDrawing, setIsDrawing] = useState(false);
  const [inkColor, setInkColor] = useState('#0f172a');
  const [hasStrokes, setHasStrokes] = useState(false);

  const [typedName, setTypedName] = useState('');
  const [selectedFont, setSelectedFont] = useState<'cursive' | 'serif' | 'sans'>('cursive');

  const getPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: (e.clientX - rect.left) * (canvas.width / rect.width),
      y: (e.clientY - rect.top) * (canvas.height / rect.height),
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    canvas.setPointerCapture(e.pointerId);
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = inkColor;
    const { x, y } = getPoint(e);
    ctx.beginPath();
    ctx.moveTo(x, y);
    setIsDrawing(true);
    setHasStrokes(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawing) return;
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    const { x, y } = getPoint(e);
    ctx.lineTo(x, y);
    ctx.stroke();
  };

  const handlePointerUp = () => setIsDrawing(false);

  const clearCanvas = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (canvas && ctx) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      setHasStrokes(false);
    }
  };

  const handleSaveDraw = () => {
    const canvas = canvasRef.current;
    if (!canvas || !hasStrokes) {
      toast.warning('Draw your signature first');
      return;
    }
    const dataUrl = canvas.toDataURL('image/png');
    addSignature({ dataUrl, type: 'draw' });
    trackPendoEvent("signature_created", {
      signatureType: 'draw',
    });
    onSaved?.(dataUrl);
    onClose();
  };

  const handleSaveType = () => {
    if (!typedName.trim()) return;
    const canvas = document.createElement('canvas');
    canvas.width = 520;
    canvas.height = 160;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = inkColor;
      const fontSpec =
        selectedFont === 'cursive'
          ? 'italic 64px "Brush Script MT", "Apple Chancery", "Segoe Script", cursive'
          : selectedFont === 'serif'
            ? 'italic 54px Georgia, "Times New Roman", serif'
            : 'bold 46px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      ctx.font = fontSpec;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(typedName.trim(), 260, 82);
    }
    const dataUrl = canvas.toDataURL('image/png');
    addSignature({ dataUrl, type: 'type' });
    trackPendoEvent("signature_created", {
      signatureType: 'type',
      selectedFont,
    });
    onSaved?.(dataUrl);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-[80] flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden text-slate-900"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
          <div>
            <h3 className="font-bold text-base text-slate-900">Add E-Signature</h3>
            <p className="text-xs text-slate-500">Draw, type, or upload a signature to place on your PDF.</p>
          </div>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-slate-700 p-1.5 rounded-lg hover:bg-slate-200/70 transition-colors"
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>

        <div className="p-6 space-y-4">
          {/* Tabs */}
          <div className="grid grid-cols-3 p-1 bg-slate-100 rounded-xl gap-1 text-xs">
            {([
              { id: 'draw', label: 'Draw', icon: <PenTool size={13} /> },
              { id: 'type', label: 'Type', icon: <Type size={13} /> },
              { id: 'upload', label: 'Upload', icon: <Upload size={13} /> },
            ] as const).map((tab) => (
              <button
                key={tab.id}
                onClick={() => setActiveMode(tab.id)}
                className={`py-2 rounded-lg font-semibold flex items-center justify-center gap-1.5 transition-all ${
                  activeMode === tab.id
                    ? 'bg-white text-indigo-600 shadow-sm ring-1 ring-slate-200'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                {tab.icon} {tab.label}
              </button>
            ))}
          </div>

          {/* Ink Color Picker */}
          {activeMode !== 'upload' && (
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-500">Ink Color</span>
              <div className="flex items-center gap-2">
                {INK_COLORS.map((c) => (
                  <button
                    key={c.value}
                    onClick={() => setInkColor(c.value)}
                    title={c.label}
                    className={`w-6 h-6 rounded-full border-2 transition-transform ${
                      inkColor === c.value ? 'scale-110 ring-2 ring-indigo-500 ring-offset-1 border-white' : 'border-slate-300'
                    }`}
                    style={{ backgroundColor: c.value }}
                  />
                ))}
              </div>
            </div>
          )}

          {/* Canvas / Input Box */}
          <div className="h-[175px] border-2 border-dashed border-slate-200 rounded-xl overflow-hidden bg-slate-50/70 flex items-center justify-center relative">
            {activeMode === 'draw' && (
              <>
                <canvas
                  ref={canvasRef}
                  width={520}
                  height={175}
                  onPointerDown={handlePointerDown}
                  onPointerMove={handlePointerMove}
                  onPointerUp={handlePointerUp}
                  onPointerLeave={handlePointerUp}
                  className="cursor-crosshair w-full h-full touch-none bg-white"
                />
                {!hasStrokes && (
                  <span className="absolute text-xs text-slate-400 pointer-events-none select-none">
                    Sign here with mouse, trackpad, or touch
                  </span>
                )}
                <div className="absolute bottom-7 left-10 right-10 border-b border-slate-300/80 pointer-events-none" />
                <button
                  onClick={clearCanvas}
                  className="absolute top-2.5 right-2.5 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 text-[11px] font-semibold flex items-center gap-1 transition-colors"
                >
                  <Trash2 size={12} /> Clear
                </button>
              </>
            )}

            {activeMode === 'type' && (
              <div className="w-full p-5 flex flex-col gap-3 bg-white h-full justify-center">
                <input
                  type="text"
                  value={typedName}
                  onChange={(e) => setTypedName(e.target.value)}
                  placeholder="Type your full name"
                  className="w-full px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-center text-2xl focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
                  style={{
                    color: inkColor,
                    fontFamily:
                      selectedFont === 'cursive'
                        ? '"Brush Script MT", "Apple Chancery", "Segoe Script", cursive'
                        : selectedFont === 'serif'
                          ? 'Georgia, serif'
                          : '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
                    fontStyle: selectedFont === 'sans' ? 'normal' : 'italic',
                    fontWeight: selectedFont === 'sans' ? 700 : 400,
                  }}
                />
                <div className="flex gap-2 justify-center">
                  {([
                    { id: 'cursive', label: 'Script' },
                    { id: 'serif', label: 'Classic Serif' },
                    { id: 'sans', label: 'Modern' },
                  ] as const).map((f) => (
                    <button
                      key={f.id}
                      onClick={() => setSelectedFont(f.id)}
                      className={`px-3 py-1 rounded-lg border text-xs font-semibold transition-colors ${
                        selectedFont === f.id
                          ? 'border-indigo-500 bg-indigo-50 text-indigo-700'
                          : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {activeMode === 'upload' && (
              <label className="flex flex-col items-center justify-center text-center gap-2 p-6 cursor-pointer w-full h-full bg-white hover:bg-slate-50 transition-colors">
                <div className="w-11 h-11 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
                  <Upload size={20} />
                </div>
                <span className="font-semibold text-slate-800 text-xs">Click to upload signature image</span>
                <span className="text-[11px] text-slate-500">PNG (transparent background) or JPEG</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    const reader = new FileReader();
                    reader.onload = (ev) => {
                      const dataUrl = ev.target?.result as string;
                      addSignature({ dataUrl, type: 'upload' });
                      trackPendoEvent("signature_uploaded", {
                        fileType: file.type,
                        fileName: file.name,
                      });
                      onSaved?.(dataUrl);
                      onClose();
                    };
                    reader.onerror = () => toast.error('Failed to read image');
                    reader.readAsDataURL(file);
                  }}
                  className="hidden"
                />
              </label>
            )}
          </div>

          {/* Saved Signatures */}
          {savedSignatures.length > 0 && (
            <div className="space-y-1.5">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Reuse Saved Signature
              </span>
              <div className="flex gap-2 overflow-x-auto pb-1">
                {savedSignatures.map((s) => (
                  <div
                    key={s.id}
                    className="relative shrink-0 bg-white rounded-xl p-1.5 border border-slate-200 hover:border-indigo-400 group shadow-sm transition-colors"
                  >
                    <button
                      onClick={() => {
                        onSaved?.(s.dataUrl);
                        onClose();
                      }}
                      className="block w-24 h-10"
                    >
                      <img src={s.dataUrl} alt="Saved signature" className="w-full h-full object-contain" />
                    </button>
                    <button
                      onClick={() => removeSignature(s.id)}
                      className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-rose-600 text-white hidden group-hover:flex items-center justify-center shadow"
                      title="Delete saved signature"
                    >
                      <X size={10} />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
          <button
            onClick={onClose}
            className="py-2 px-4 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-200/70 transition-colors"
          >
            Cancel
          </button>
          {activeMode === 'draw' && (
            <button
              onClick={handleSaveDraw}
              className="py-2 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm"
            >
              <Check size={14} /> Place Signature
            </button>
          )}
          {activeMode === 'type' && (
            <button
              onClick={handleSaveType}
              disabled={!typedName.trim()}
              className="py-2 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm"
            >
              <Check size={14} /> Place Signature
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
