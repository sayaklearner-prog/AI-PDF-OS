'use client';

import React, { useState, useRef } from 'react';
import { useEditorStore } from '../../store/editorStore';
import { Edit3, Type, Upload, Trash2, Check, X } from 'lucide-react';
import { toast } from '../UI/Toast';

interface SignaturePadProps {
  onClose: () => void;
  onSaved?: (dataUrl: string) => void;
}

export default function SignaturePad({ onClose, onSaved }: SignaturePadProps) {
  const { addSignature, savedSignatures, removeSignature } = useEditorStore();
  const [activeMode, setActiveMode] = useState<'draw' | 'type' | 'upload'>('draw');

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [isDrawing, setIsDrawing] = useState(false);

  const [typedName, setTypedName] = useState('');
  const [selectedFont, setSelectedFont] = useState<'cursive' | 'serif'>('cursive');

  const getPoint = (e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    const clientX = 'touches' in e ? e.touches[0].clientX : e.clientX;
    const clientY = 'touches' in e ? e.touches[0].clientY : e.clientY;
    return {
      x: (clientX - rect.left) * (canvas.width / rect.width),
      y: (clientY - rect.top) * (canvas.height / rect.height),
    };
  };

  const startDrawing = (e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) => {
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    ctx.lineWidth = 2.8;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#0f172a';
    const { x, y } = getPoint(e);
    ctx.beginPath();
    ctx.moveTo(x, y);
    setIsDrawing(true);
  };

  const draw = (e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) => {
    if (!isDrawing) return;
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    const { x, y } = getPoint(e);
    ctx.lineTo(x, y);
    ctx.stroke();
  };

  const stopDrawing = () => setIsDrawing(false);

  const clearCanvas = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (canvas && ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
  };

  const handleSaveDraw = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dataUrl = canvas.toDataURL('image/png');
    addSignature({ dataUrl, type: 'draw' });
    onSaved?.(dataUrl);
    onClose();
  };

  const handleSaveType = () => {
    if (!typedName.trim()) return;
    const canvas = document.createElement('canvas');
    canvas.width = 420;
    canvas.height = 130;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = '#0f172a';
      const fontName =
        selectedFont === 'cursive' ? '"Brush Script MT", "Apple Chancery", cursive' : 'Georgia, serif';
      ctx.font = `italic 52px ${fontName}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(typedName.trim(), 210, 68);
    }
    const dataUrl = canvas.toDataURL('image/png');
    addSignature({ dataUrl, type: 'type' });
    onSaved?.(dataUrl);
    onClose();
  };

  return (
    <div className="fixed inset-0 bg-black/70 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl bg-[#0f172a] border border-white/10 shadow-2xl p-6 flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="font-bold text-white text-base">Create Signature</h3>
            <p className="text-xs text-slate-400">Draw, type, or upload a transparent PNG signature.</p>
          </div>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-white p-1.5 rounded-lg hover:bg-white/5"
          >
            <X size={16} />
          </button>
        </div>

        <div className="flex p-1 bg-black/40 border border-white/10 rounded-xl gap-1 text-xs">
          {([
            { id: 'draw', label: 'Draw', icon: <Edit3 size={13} /> },
            { id: 'type', label: 'Type', icon: <Type size={13} /> },
            { id: 'upload', label: 'Upload', icon: <Upload size={13} /> },
          ] as const).map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveMode(tab.id)}
              className={`flex-1 py-2 rounded-lg font-semibold flex items-center justify-center gap-1.5 transition-all ${
                activeMode === tab.id ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              {tab.icon} {tab.label}
            </button>
          ))}
        </div>

        <div className="h-[155px] border border-white/10 rounded-xl overflow-hidden bg-white flex items-center justify-center relative shadow-inner">
          {activeMode === 'draw' && (
            <>
              <canvas
                ref={canvasRef}
                width={420}
                height={155}
                onMouseDown={startDrawing}
                onMouseMove={draw}
                onMouseUp={stopDrawing}
                onMouseLeave={stopDrawing}
                onTouchStart={startDrawing}
                onTouchMove={draw}
                onTouchEnd={stopDrawing}
                className="cursor-crosshair w-full h-full touch-none"
              />
              <button
                onClick={clearCanvas}
                className="absolute top-2 right-2 p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 transition-colors"
                title="Clear canvas"
              >
                <Trash2 size={13} />
              </button>
              <div className="absolute bottom-3 left-8 right-8 h-px bg-slate-300 pointer-events-none" />
            </>
          )}

          {activeMode === 'type' && (
            <div className="w-full p-5 flex flex-col gap-3">
              <input
                type="text"
                value={typedName}
                onChange={(e) => setTypedName(e.target.value)}
                placeholder="Type your full name"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-900 text-base focus:outline-none focus:ring-2 focus:ring-indigo-500"
                style={{
                  fontFamily:
                    selectedFont === 'cursive' ? '"Brush Script MT", "Apple Chancery", cursive' : 'Georgia, serif',
                  fontStyle: 'italic',
                }}
              />
              <div className="flex gap-2 justify-center">
                <button
                  onClick={() => setSelectedFont('cursive')}
                  className={`px-3 py-1 rounded-lg border text-xs ${
                    selectedFont === 'cursive'
                      ? 'border-indigo-500 bg-indigo-50 text-indigo-700 font-bold'
                      : 'border-slate-200 text-slate-600'
                  }`}
                >
                  Script Style
                </button>
                <button
                  onClick={() => setSelectedFont('serif')}
                  className={`px-3 py-1 rounded-lg border text-xs ${
                    selectedFont === 'serif'
                      ? 'border-indigo-500 bg-indigo-50 text-indigo-700 font-bold'
                      : 'border-slate-200 text-slate-600'
                  }`}
                >
                  Classic Serif
                </button>
              </div>
            </div>
          )}

          {activeMode === 'upload' && (
            <label className="flex flex-col items-center justify-center text-center gap-2 p-4 cursor-pointer w-full h-full hover:bg-slate-50 transition-colors">
              <Upload size={22} className="text-indigo-500" />
              <span className="font-semibold text-slate-800 text-xs">Click to upload signature PNG</span>
              <span className="text-[11px] text-slate-500">Transparent PNG works best</span>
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

        {/* Saved Signatures Quick Reuse */}
        {savedSignatures.length > 0 && (
          <div className="space-y-1.5">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Saved Signatures</span>
            <div className="flex gap-2 overflow-x-auto pb-1">
              {savedSignatures.map((s) => (
                <div key={s.id} className="relative shrink-0 bg-white rounded-lg p-1.5 border border-white/20 group">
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
                    className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-red-600 text-white hidden group-hover:flex items-center justify-center"
                  >
                    <X size={10} />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="flex justify-end gap-2 pt-2 border-t border-white/10">
          <button
            onClick={onClose}
            className="py-2 px-4 rounded-xl text-xs font-semibold text-slate-300 hover:bg-white/5"
          >
            Cancel
          </button>
          {activeMode === 'draw' && (
            <button
              onClick={handleSaveDraw}
              className="py-2 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold flex items-center gap-1.5"
            >
              <Check size={14} /> Use Signature
            </button>
          )}
          {activeMode === 'type' && (
            <button
              onClick={handleSaveType}
              disabled={!typedName.trim()}
              className="py-2 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white text-xs font-semibold flex items-center gap-1.5"
            >
              <Check size={14} /> Use Signature
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
