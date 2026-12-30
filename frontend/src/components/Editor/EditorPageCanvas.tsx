'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  EditorAnnotation,
  EditorPageDescriptor,
  EditorTool,
  WatermarkSettings,
  makeUid,
} from '../../lib/pdfEditorTypes';
import { Copy, Trash2 } from 'lucide-react';

interface EditorPageCanvasProps {
  pageDesc: EditorPageDescriptor;
  pageNumber: number; // 1-indexed display
  pdfDoc: any;
  zoomScale: number;
  activeTool: EditorTool;
  activeColor: string;
  activeStrokeWidth: number;
  activeFontSize: number;
  activeStampLabel: string;
  activeStampColor: string;
  pendingImageUrl: string | null;
  pendingSignatureUrl: string | null;
  qrCodeDataUrl: string | null;
  annotations: EditorAnnotation[];
  selectedId: string | null;
  watermark: WatermarkSettings;
  isSearchMatch: boolean;
  onSelect: (id: string | null) => void;
  onAddAnnotation: (ann: EditorAnnotation) => void;
  onUpdateAnnotation: (id: string, updates: Partial<EditorAnnotation>, pushUndo?: boolean) => void;
  onDeleteAnnotation: (id: string) => void;
  onDuplicateAnnotation: (id: string) => void;
  onToolConsumed: (kind: 'image' | 'signature' | 'text' | 'stamp' | 'qr') => void;
  onRequestSignature: () => void;
  onRequestQr: () => void;
  onMeasuredWidth?: (w: number) => void;
  onRegisterRef: (uid: string, el: HTMLDivElement | null) => void;
}

function pointsToSvgPath(points: { x: number; y: number }[], w: number, h: number): string {
  if (points.length === 0) return '';
  if (points.length === 1) return `M ${points[0].x * w} ${points[0].y * h}`;
  let d = `M ${points[0].x * w} ${points[0].y * h}`;
  for (let i = 1; i < points.length; i++) {
    const prev = points[i - 1];
    const curr = points[i];
    const mx = ((prev.x + curr.x) / 2) * w;
    const my = ((prev.y + curr.y) / 2) * h;
    d += ` Q ${prev.x * w} ${prev.y * h} ${mx} ${my}`;
  }
  const last = points[points.length - 1];
  d += ` L ${last.x * w} ${last.y * h}`;
  return d;
}

export default function EditorPageCanvas({
  pageDesc,
  pageNumber,
  pdfDoc,
  zoomScale,
  activeTool,
  activeColor,
  activeStrokeWidth,
  activeFontSize,
  activeStampLabel,
  activeStampColor,
  pendingImageUrl,
  pendingSignatureUrl,
  qrCodeDataUrl,
  annotations,
  selectedId,
  watermark,
  isSearchMatch,
  onSelect,
  onAddAnnotation,
  onUpdateAnnotation,
  onDeleteAnnotation,
  onDuplicateAnnotation,
  onToolConsumed,
  onRequestSignature,
  onRequestQr,
  onMeasuredWidth,
  onRegisterRef,
}: EditorPageCanvasProps) {
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const renderTaskRef = useRef<any>(null);

  const [size, setSize] = useState<{ w: number; h: number }>({
    w: Math.round(595.28 * zoomScale),
    h: Math.round(841.89 * zoomScale),
  });
  const [editingTextId, setEditingTextId] = useState<string | null>(null);

  // Drawing / box creation drafts
  const drawPtsRef = useRef<{ x: number; y: number }[]>([]);
  const [liveDraw, setLiveDraw] = useState<{ x: number; y: number }[]>([]);
  const [shapeDraft, setShapeDraft] = useState<{
    tool: EditorTool;
    x0: number;
    y0: number;
    x1: number;
    y1: number;
  } | null>(null);

  // Drag / resize refs
  const interactionRef = useRef<
    | {
        mode: 'drag';
        id: string;
        startX: number;
        startY: number;
        origX: number;
        origY: number;
        origX2?: number;
        origY2?: number;
        pushed: boolean;
      }
    | {
        mode: 'resize';
        id: string;
        startX: number;
        startY: number;
        origW: number;
        origH: number;
        lockAspect: boolean;
        pushed: boolean;
      }
    | null
  >(null);

  useEffect(() => {
    onRegisterRef(pageDesc.uid, wrapperRef.current);
    return () => onRegisterRef(pageDesc.uid, null);
  }, [pageDesc.uid, onRegisterRef]);

  // Render PDF page canvas at crisp HiDPI resolution
  useEffect(() => {
    let cancelled = false;

    const render = async () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);

      if (pageDesc.kind === 'blank') {
        const rotated = pageDesc.rotation % 180 !== 0;
        const w = (rotated ? 841.89 : 595.28) * zoomScale;
        const h = (rotated ? 595.28 : 841.89) * zoomScale;
        canvas.width = Math.floor(w * dpr);
        canvas.height = Math.floor(h * dpr);
        canvas.style.width = `${w}px`;
        canvas.style.height = `${h}px`;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, w, h);
        }
        if (!cancelled) {
          setSize({ w, h });
          onMeasuredWidth?.(w / zoomScale);
        }
        return;
      }

      if (!pdfDoc) return;
      try {
        if (renderTaskRef.current) {
          try {
            renderTaskRef.current.cancel();
          } catch {
            // ignore
          }
        }
        const page = await pdfDoc.getPage(pageDesc.sourceIndex + 1);
        if (cancelled) return;
        const baseRot = (page.rotate || 0) + pageDesc.rotation;
        const viewport = page.getViewport({ scale: zoomScale, rotation: baseRot % 360 });
        canvas.width = Math.floor(viewport.width * dpr);
        canvas.height = Math.floor(viewport.height * dpr);
        canvas.style.width = `${viewport.width}px`;
        canvas.style.height = `${viewport.height}px`;
        setSize({ w: viewport.width, h: viewport.height });
        onMeasuredWidth?.(viewport.width / zoomScale);

        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        const task = page.render({ canvasContext: ctx, viewport });
        renderTaskRef.current = task;
        await task.promise;
      } catch (err: any) {
        if (err?.name !== 'RenderingCancelledException') {
          console.error('Page render error:', err);
        }
      }
    };

    render();
    return () => {
      cancelled = true;
    };
  }, [pdfDoc, pageDesc.kind, pageDesc.sourceIndex, pageDesc.rotation, zoomScale]);

  const getNorm = (e: React.PointerEvent) => {
    const rect = overlayRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return {
      x: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)),
    };
  };

  const handleOverlayPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const { x, y } = getNorm(e);

    if (activeTool === 'select') {
      if (e.target === overlayRef.current) {
        onSelect(null);
        setEditingTextId(null);
      }
      return;
    }

    // Freehand draw
    if (activeTool === 'draw') {
      e.currentTarget.setPointerCapture(e.pointerId);
      drawPtsRef.current = [{ x, y }];
      setLiveDraw([{ x, y }]);
      return;
    }

    // Drag-to-draw boxes/lines
    if (
      activeTool === 'highlight' ||
      activeTool === 'whiteout' ||
      activeTool === 'rect' ||
      activeTool === 'ellipse' ||
      activeTool === 'line' ||
      activeTool === 'arrow'
    ) {
      e.currentTarget.setPointerCapture(e.pointerId);
      setShapeDraft({ tool: activeTool, x0: x, y0: y, x1: x, y1: y });
      return;
    }

    // Click-to-place text
    if (activeTool === 'text') {
      const id = makeUid('txt');
      onAddAnnotation({
        id,
        pageUid: pageDesc.uid,
        type: 'text',
        x: Math.min(0.72, x),
        y: Math.min(0.92, y),
        width: 0.28,
        height: 0.06,
        text: 'Type text here',
        color: activeColor === '#ffffff' ? '#0f172a' : activeColor,
        bgColor: 'transparent',
        fontFamily: 'Helvetica',
        fontSize: activeFontSize,
        isBold: false,
        isItalic: false,
        textAlign: 'left',
        opacity: 1,
      });
      onSelect(id);
      setEditingTextId(id);
      onToolConsumed('text');
      return;
    }

    // Click-to-place stamp
    if (activeTool === 'stamp') {
      const id = makeUid('stp');
      onAddAnnotation({
        id,
        pageUid: pageDesc.uid,
        type: 'stamp',
        x: Math.min(0.74, Math.max(0.02, x - 0.11)),
        y: Math.min(0.9, Math.max(0.02, y - 0.03)),
        width: 0.24,
        height: 0.065,
        label: activeStampLabel,
        color: activeStampColor,
        opacity: 0.92,
      });
      onSelect(id);
      onToolConsumed('stamp');
      return;
    }

    // Click-to-place signature
    if (activeTool === 'signature') {
      if (!pendingSignatureUrl) {
        onRequestSignature();
        return;
      }
      const id = makeUid('sig');
      onAddAnnotation({
        id,
        pageUid: pageDesc.uid,
        type: 'signature',
        x: Math.min(0.72, Math.max(0.02, x - 0.12)),
        y: Math.min(0.88, Math.max(0.02, y - 0.045)),
        width: 0.24,
        height: 0.085,
        dataUrl: pendingSignatureUrl,
        color: '#0f172a',
        opacity: 1,
      });
      onSelect(id);
      onToolConsumed('signature');
      return;
    }

    // Click-to-place image
    if (activeTool === 'image') {
      if (!pendingImageUrl) return;
      const id = makeUid('img');
      onAddAnnotation({
        id,
        pageUid: pageDesc.uid,
        type: 'image',
        x: Math.min(0.68, Math.max(0.02, x - 0.13)),
        y: Math.min(0.78, Math.max(0.02, y - 0.1)),
        width: 0.26,
        height: 0.18,
        dataUrl: pendingImageUrl,
        color: '#0f172a',
        opacity: 1,
      });
      onSelect(id);
      onToolConsumed('image');
      return;
    }

    // Click-to-place QR stamp
    if (activeTool === 'qr') {
      if (!qrCodeDataUrl) {
        onRequestQr();
        return;
      }
      const id = makeUid('qr');
      const wNorm = 0.16;
      const hNorm = (wNorm * size.w) / Math.max(1, size.h);
      onAddAnnotation({
        id,
        pageUid: pageDesc.uid,
        type: 'qr',
        x: Math.min(0.8, Math.max(0.02, x - wNorm / 2)),
        y: Math.min(0.8, Math.max(0.02, y - hNorm / 2)),
        width: wNorm,
        height: hNorm,
        dataUrl: qrCodeDataUrl,
        caption: 'Scan live PDF',
        color: '#0f172a',
        opacity: 1,
      });
      onSelect(id);
      onToolConsumed('qr');
    }
  };

  const handleOverlayPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const { x, y } = getNorm(e);

    if (interactionRef.current) {
      const inter = interactionRef.current;
      const dx = x - inter.startX;
      const dy = y - inter.startY;
      const shouldPush = !inter.pushed && (Math.abs(dx) > 0.002 || Math.abs(dy) > 0.002);
      if (shouldPush) inter.pushed = true;

      if (inter.mode === 'drag') {
        const updates: Partial<EditorAnnotation> = {
          x: Math.max(0, Math.min(0.96, inter.origX + dx)),
          y: Math.max(0, Math.min(0.96, inter.origY + dy)),
        };
        if (inter.origX2 !== undefined && inter.origY2 !== undefined) {
          updates.x2 = Math.max(0, Math.min(1, inter.origX2 + dx));
          updates.y2 = Math.max(0, Math.min(1, inter.origY2 + dy));
        }
        onUpdateAnnotation(inter.id, updates, shouldPush);
      } else {
        const newW = Math.max(0.04, Math.min(0.95, inter.origW + dx));
        const newH = inter.lockAspect
          ? Math.max(0.03, (newW * size.w) / Math.max(1, size.h))
          : Math.max(0.025, Math.min(0.95, inter.origH + dy));
        onUpdateAnnotation(inter.id, { width: newW, height: newH }, shouldPush);
      }
      return;
    }

    if (drawPtsRef.current.length > 0) {
      drawPtsRef.current.push({ x, y });
      setLiveDraw([...drawPtsRef.current]);
      return;
    }

    if (shapeDraft) {
      setShapeDraft((prev) => (prev ? { ...prev, x1: x, y1: y } : null));
    }
  };

  const handleOverlayPointerUp = () => {
    if (interactionRef.current) {
      interactionRef.current = null;
      return;
    }

    if (drawPtsRef.current.length > 1) {
      const pts = drawPtsRef.current;
      onAddAnnotation({
        id: makeUid('drw'),
        pageUid: pageDesc.uid,
        type: 'draw',
        x: pts[0].x,
        y: pts[0].y,
        points: pts,
        color: activeColor,
        strokeWidth: activeStrokeWidth,
        opacity: 1,
      });
    }
    drawPtsRef.current = [];
    setLiveDraw([]);

    if (shapeDraft) {
      const { tool, x0, y0, x1, y1 } = shapeDraft;
      if (tool === 'line' || tool === 'arrow') {
        if (Math.hypot(x1 - x0, y1 - y0) > 0.015) {
          const id = makeUid(tool === 'arrow' ? 'arr' : 'lin');
          onAddAnnotation({
            id,
            pageUid: pageDesc.uid,
            type: tool,
            x: x0,
            y: y0,
            x2: x1,
            y2: y1,
            color: activeColor,
            strokeWidth: activeStrokeWidth,
            opacity: 1,
          });
          onSelect(id);
        }
      } else {
        const x = Math.min(x0, x1);
        const y = Math.min(y0, y1);
        const width = Math.abs(x1 - x0);
        const height = Math.abs(y1 - y0);
        if (width > 0.01 && height > 0.008) {
          const id = makeUid(tool.slice(0, 3));
          onAddAnnotation({
            id,
            pageUid: pageDesc.uid,
            type: tool as 'highlight' | 'whiteout' | 'rect' | 'ellipse',
            x,
            y,
            width,
            height,
            color:
              tool === 'whiteout'
                ? '#ffffff'
                : tool === 'highlight' && activeColor === '#0f172a'
                  ? '#facc15'
                  : activeColor,
            bgColor: tool === 'rect' || tool === 'ellipse' ? 'transparent' : undefined,
            strokeWidth: activeStrokeWidth,
            opacity: tool === 'highlight' ? 0.36 : 1,
          });
          onSelect(id);
        }
      }
      setShapeDraft(null);
    }
  };

  const renderWatermark = () => {
    if (!watermark.text?.trim()) return null;
    return (
      <div
        className="absolute inset-0 pointer-events-none overflow-hidden select-none"
        style={{ zIndex: watermark.location === 'behind' ? 2 : 8 }}
      >
        <span
          className="absolute font-bold uppercase whitespace-nowrap"
          style={{
            color: watermark.color,
            opacity: watermark.opacity,
            fontSize: `${watermark.fontSize * (watermark.scale / 100) * zoomScale}px`,
            fontFamily: watermark.fontFamily,
            left: '50%',
            top:
              watermark.verticalAlign === 'top'
                ? '14%'
                : watermark.verticalAlign === 'bottom'
                  ? '86%'
                  : '50%',
            transform: `translate(-50%, -50%) rotate(${watermark.rotation}deg)`,
          }}
        >
          {watermark.text}
        </span>
      </div>
    );
  };

  const cursorClass =
    activeTool === 'select'
      ? 'cursor-default'
      : activeTool === 'text'
        ? 'cursor-text'
        : 'cursor-crosshair';

  const svgAnns = annotations.filter(
    (a) => a.type === 'draw' || a.type === 'line' || a.type === 'arrow',
  );
  const boxAnns = annotations.filter(
    (a) => a.type !== 'draw' && a.type !== 'line' && a.type !== 'arrow',
  );

  return (
    <div ref={wrapperRef} data-page-uid={pageDesc.uid} className="flex flex-col items-center gap-1.5">
      {/* Subtle Page Number Tag */}
      <div className="flex items-center gap-2 text-[11px] font-medium text-slate-500 self-start pl-0.5">
        <span>Page {pageNumber}</span>
        {pageDesc.kind === 'blank' && (
          <span className="px-1.5 py-0.5 rounded bg-slate-200 text-slate-600 text-[9px] font-bold uppercase">
            Blank
          </span>
        )}
        {pageDesc.rotation !== 0 && (
          <span className="px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-700 text-[9px] font-bold">
            Rotated {pageDesc.rotation}°
          </span>
        )}
        {isSearchMatch && (
          <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-300 text-[9px] font-bold">
            Match
          </span>
        )}
      </div>

      {/* Crisp Paper Sheet */}
      <div
        className={`relative bg-white rounded-[3px] shadow-[0_6px_28px_-8px_rgba(15,23,42,0.18),0_1px_4px_rgba(15,23,42,0.08)] ring-1 ${
          isSearchMatch ? 'ring-amber-400 ring-2' : 'ring-slate-300/70'
        }`}
        style={{ width: size.w, height: size.h }}
      >
        <canvas ref={canvasRef} className="block relative z-[1]" />
        {watermark.location === 'behind' && renderWatermark()}

        {/* Interactive Overlay */}
        <div
          ref={overlayRef}
          onPointerDown={handleOverlayPointerDown}
          onPointerMove={handleOverlayPointerMove}
          onPointerUp={handleOverlayPointerUp}
          onPointerCancel={handleOverlayPointerUp}
          className={`absolute inset-0 z-[10] touch-none select-none ${cursorClass}`}
        >
          {/* SVG Layer: Freehand drawings, lines, arrows */}
          <svg
            className="absolute inset-0 w-full h-full overflow-visible pointer-events-none"
            viewBox={`0 0 ${size.w} ${size.h}`}
          >
            <defs>
              {svgAnns
                .filter((a) => a.type === 'arrow')
                .map((a) => (
                  <marker
                    key={`m-${a.id}`}
                    id={`arrow-${a.id}`}
                    viewBox="0 0 10 10"
                    refX="8"
                    refY="5"
                    markerWidth="6"
                    markerHeight="6"
                    orient="auto-start-reverse"
                  >
                    <path d="M 0 0 L 10 5 L 0 10 z" fill={a.color} />
                  </marker>
                ))}
            </defs>

            {svgAnns.map((a) => {
              const isSel = selectedId === a.id;
              if (a.type === 'draw' && a.points) {
                return (
                  <path
                    key={a.id}
                    d={pointsToSvgPath(a.points, size.w, size.h)}
                    fill="none"
                    stroke={a.color}
                    strokeWidth={(a.strokeWidth || 2.5) * zoomScale}
                    strokeOpacity={a.opacity ?? 1}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className={activeTool === 'select' ? 'pointer-events-stroke cursor-pointer' : ''}
                    style={{ filter: isSel ? 'drop-shadow(0 0 3px #4f46e5)' : undefined }}
                    onPointerDown={(e) => {
                      if (activeTool !== 'select') return;
                      e.stopPropagation();
                      onSelect(a.id);
                    }}
                  />
                );
              }
              if ((a.type === 'line' || a.type === 'arrow') && a.x2 !== undefined && a.y2 !== undefined) {
                return (
                  <g
                    key={a.id}
                    className={activeTool === 'select' ? 'pointer-events-auto cursor-move' : ''}
                    onPointerDown={(e) => {
                      if (activeTool !== 'select') return;
                      e.stopPropagation();
                      onSelect(a.id);
                      const pt = getNorm(e);
                      interactionRef.current = {
                        mode: 'drag',
                        id: a.id,
                        startX: pt.x,
                        startY: pt.y,
                        origX: a.x,
                        origY: a.y,
                        origX2: a.x2,
                        origY2: a.y2,
                        pushed: false,
                      };
                    }}
                  >
                    {/* Wide invisible hit stroke */}
                    <line
                      x1={a.x * size.w}
                      y1={a.y * size.h}
                      x2={a.x2 * size.w}
                      y2={a.y2 * size.h}
                      stroke="transparent"
                      strokeWidth={14}
                    />
                    <line
                      x1={a.x * size.w}
                      y1={a.y * size.h}
                      x2={a.x2 * size.w}
                      y2={a.y2 * size.h}
                      stroke={a.color}
                      strokeWidth={(a.strokeWidth || 2.5) * zoomScale}
                      strokeOpacity={a.opacity ?? 1}
                      strokeLinecap="round"
                      markerEnd={a.type === 'arrow' ? `url(#arrow-${a.id})` : undefined}
                      style={{ filter: isSel ? 'drop-shadow(0 0 4px #4f46e5)' : undefined }}
                    />
                  </g>
                );
              }
              return null;
            })}

            {/* Live Freehand Stroke */}
            {liveDraw.length > 1 && (
              <path
                d={pointsToSvgPath(liveDraw, size.w, size.h)}
                fill="none"
                stroke={activeColor}
                strokeWidth={activeStrokeWidth * zoomScale}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}

            {/* Live Line / Arrow Draft */}
            {shapeDraft && (shapeDraft.tool === 'line' || shapeDraft.tool === 'arrow') && (
              <line
                x1={shapeDraft.x0 * size.w}
                y1={shapeDraft.y0 * size.h}
                x2={shapeDraft.x1 * size.w}
                y2={shapeDraft.y1 * size.h}
                stroke={activeColor}
                strokeWidth={activeStrokeWidth * zoomScale}
                strokeDasharray="4 4"
                strokeLinecap="round"
              />
            )}
          </svg>

          {/* Box Draft Preview */}
          {shapeDraft && shapeDraft.tool !== 'line' && shapeDraft.tool !== 'arrow' && (
            <div
              className="absolute pointer-events-none"
              style={{
                left: `${Math.min(shapeDraft.x0, shapeDraft.x1) * 100}%`,
                top: `${Math.min(shapeDraft.y0, shapeDraft.y1) * 100}%`,
                width: `${Math.abs(shapeDraft.x1 - shapeDraft.x0) * 100}%`,
                height: `${Math.abs(shapeDraft.y1 - shapeDraft.y0) * 100}%`,
                borderRadius: shapeDraft.tool === 'ellipse' ? '9999px' : '2px',
                backgroundColor:
                  shapeDraft.tool === 'whiteout'
                    ? '#ffffff'
                    : shapeDraft.tool === 'highlight'
                      ? activeColor === '#0f172a'
                        ? 'rgba(250,204,21,0.36)'
                        : `${activeColor}55`
                      : 'rgba(79,70,229,0.06)',
                border:
                  shapeDraft.tool === 'highlight'
                    ? '1px dashed #eab308'
                    : shapeDraft.tool === 'whiteout'
                      ? '1px dashed #94a3b8'
                      : `2px dashed ${activeColor}`,
              }}
            />
          )}

          {/* Positioned Annotations */}
          {boxAnns.map((ann) => {
            const isSel = selectedId === ann.id;
            const isEditingText = editingTextId === ann.id;

            return (
              <div
                key={ann.id}
                onPointerDown={(e) => {
                  if (activeTool !== 'select' || isEditingText) return;
                  e.stopPropagation();
                  onSelect(ann.id);
                  const pt = getNorm(e);
                  interactionRef.current = {
                    mode: 'drag',
                    id: ann.id,
                    startX: pt.x,
                    startY: pt.y,
                    origX: ann.x,
                    origY: ann.y,
                    pushed: false,
                  };
                  e.currentTarget.setPointerCapture(e.pointerId);
                }}
                onDoubleClick={(e) => {
                  if (ann.type === 'text') {
                    e.stopPropagation();
                    setEditingTextId(ann.id);
                  }
                }}
                className={`absolute ${
                  activeTool === 'select' && !isEditingText ? 'cursor-move' : ''
                } ${
                  isSel
                    ? 'ring-2 ring-indigo-500 ring-offset-1 ring-offset-transparent'
                    : 'hover:ring-1 hover:ring-indigo-400/60'
                }`}
                style={{
                  left: `${ann.x * 100}%`,
                  top: `${ann.y * 100}%`,
                  width: ann.width ? `${ann.width * 100}%` : undefined,
                  height: ann.type === 'text' ? undefined : ann.height ? `${ann.height * 100}%` : undefined,
                  minHeight: ann.type === 'text' ? `${Math.max(24, (ann.fontSize || 14) * zoomScale * 1.4)}px` : undefined,
                  borderRadius: ann.type === 'ellipse' ? '9999px' : ann.type === 'qr' ? '6px' : '2px',
                  opacity: ann.opacity ?? 1,
                  ...(ann.type === 'highlight' ? { backgroundColor: ann.color || '#facc15' } : {}),
                  ...(ann.type === 'whiteout'
                    ? { backgroundColor: ann.color || '#ffffff', boxShadow: isSel ? undefined : 'inset 0 0 0 1px rgba(148,163,184,0.35)' }
                    : {}),
                  ...(ann.type === 'rect' || ann.type === 'ellipse'
                    ? {
                        border: `${(ann.strokeWidth || 2) * zoomScale}px solid ${ann.color}`,
                        backgroundColor:
                          ann.bgColor && ann.bgColor !== 'transparent' ? `${ann.bgColor}44` : 'transparent',
                      }
                    : {}),
                }}
              >
                {/* Floating action bar when selected */}
                {isSel && !isEditingText && (
                  <div
                    onPointerDown={(e) => e.stopPropagation()}
                    className="absolute -top-9 left-0 flex items-center gap-0.5 px-1.5 py-1 rounded-lg bg-slate-900 text-white shadow-lg text-[10px] z-30"
                  >
                    <button
                      onClick={() => onDuplicateAnnotation(ann.id)}
                      className="p-1 rounded hover:bg-white/15"
                      title="Duplicate"
                    >
                      <Copy size={11} />
                    </button>
                    <button
                      onClick={() => onDeleteAnnotation(ann.id)}
                      className="p-1 rounded hover:bg-rose-500/80 text-rose-200 hover:text-white"
                      title="Delete (Del)"
                    >
                      <Trash2 size={11} />
                    </button>
                  </div>
                )}

                {/* Text item */}
                {ann.type === 'text' &&
                  (isEditingText ? (
                    <textarea
                      value={ann.text || ''}
                      onChange={(e) => onUpdateAnnotation(ann.id, { text: e.target.value })}
                      onBlur={() => setEditingTextId(null)}
                      onPointerDown={(e) => e.stopPropagation()}
                      onKeyDown={(e) => {
                        if (e.key === 'Escape') setEditingTextId(null);
                      }}
                      autoFocus
                      rows={Math.max(1, (ann.text || '').split('\n').length)}
                      className="w-full p-1 outline-none resize-none bg-white/95 rounded ring-1 ring-indigo-400 leading-[1.25]"
                      style={{
                        color: ann.color,
                        fontSize: `${(ann.fontSize || 14) * zoomScale}px`,
                        fontFamily:
                          ann.fontFamily === 'Times'
                            ? 'Georgia, serif'
                            : ann.fontFamily === 'Courier'
                              ? 'ui-monospace, monospace'
                              : 'Helvetica, Arial, sans-serif',
                        fontWeight: ann.isBold ? 700 : 400,
                        fontStyle: ann.isItalic ? 'italic' : 'normal',
                        textAlign: ann.textAlign || 'left',
                      }}
                    />
                  ) : (
                    <div
                      className="w-full p-1 whitespace-pre-wrap break-words leading-[1.25]"
                      style={{
                        color: ann.color,
                        backgroundColor:
                          ann.bgColor && ann.bgColor !== 'transparent' ? ann.bgColor : 'transparent',
                        fontSize: `${(ann.fontSize || 14) * zoomScale}px`,
                        fontFamily:
                          ann.fontFamily === 'Times'
                            ? 'Georgia, serif'
                            : ann.fontFamily === 'Courier'
                              ? 'ui-monospace, monospace'
                              : 'Helvetica, Arial, sans-serif',
                        fontWeight: ann.isBold ? 700 : 400,
                        fontStyle: ann.isItalic ? 'italic' : 'normal',
                        textAlign: ann.textAlign || 'left',
                      }}
                    >
                      {ann.text || 'Double-click to edit'}
                    </div>
                  ))}

                {/* Stamp item */}
                {ann.type === 'stamp' && (
                  <div
                    className="w-full h-full flex items-center justify-center font-black uppercase tracking-wider rounded-[3px] border-2 px-2 text-center leading-none"
                    style={{
                      borderColor: ann.color,
                      color: ann.color,
                      backgroundColor: `${ann.color}18`,
                      fontSize: `${Math.max(10, Math.min(20, (ann.height || 0.06) * size.h * 0.42))}px`,
                    }}
                  >
                    {ann.label}
                  </div>
                )}

                {/* Signature / Image */}
                {(ann.type === 'signature' || ann.type === 'image') && ann.dataUrl && (
                  <img
                    src={ann.dataUrl}
                    alt={ann.type}
                    draggable={false}
                    className="w-full h-full object-contain pointer-events-none"
                  />
                )}

                {/* QR Stamp Card */}
                {ann.type === 'qr' && ann.dataUrl && (
                  <div className="w-full h-full bg-white p-1.5 rounded-md shadow-md border border-slate-200 flex flex-col items-center justify-between">
                    <img
                      src={ann.dataUrl}
                      alt="QR Code"
                      draggable={false}
                      className="w-full flex-1 min-h-0 object-contain pointer-events-none"
                    />
                    {ann.caption && (
                      <span
                        className="font-bold text-slate-700 leading-none pt-1 truncate max-w-full"
                        style={{ fontSize: `${Math.max(6, 7.5 * zoomScale)}px` }}
                      >
                        {ann.caption}
                      </span>
                    )}
                  </div>
                )}

                {/* Bottom-Right Resize Handle */}
                {isSel && !isEditingText && (
                  <div
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      const pt = getNorm(e);
                      interactionRef.current = {
                        mode: 'resize',
                        id: ann.id,
                        startX: pt.x,
                        startY: pt.y,
                        origW: ann.width || 0.2,
                        origH: ann.height || 0.08,
                        lockAspect: ann.type === 'qr',
                        pushed: false,
                      };
                      e.currentTarget.setPointerCapture(e.pointerId);
                    }}
                    className="absolute -bottom-1.5 -right-1.5 w-3.5 h-3.5 rounded-full bg-white border-2 border-indigo-600 shadow cursor-nwse-resize z-30"
                    title="Drag to resize"
                  />
                )}
              </div>
            );
          })}
        </div>

        {watermark.location !== 'behind' && renderWatermark()}
      </div>
    </div>
  );
}
