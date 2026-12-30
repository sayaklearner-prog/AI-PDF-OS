import { PDFDocument, rgb, degrees, StandardFonts, PDFFont, PDFPage } from 'pdf-lib';
import {
  EditorAnnotation,
  EditorPageDescriptor,
  FontFamilyOption,
  WatermarkSettings,
} from './pdfEditorTypes';

function hexToRgbTuple(hex?: string, fallback: [number, number, number] = [0.06, 0.09, 0.16]): [number, number, number] {
  if (!hex || !/^#[0-9a-fA-F]{6}$/.test(hex)) return fallback;
  return [
    parseInt(hex.slice(1, 3), 16) / 255,
    parseInt(hex.slice(3, 5), 16) / 255,
    parseInt(hex.slice(5, 7), 16) / 255,
  ];
}

// Replace non-WinAnsi glyphs so pdf-lib standard fonts never throw encoding errors
function sanitizeWinAnsi(input: string): string {
  return (input || '')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/\u2022/g, '*')
    .replace(/\u00A0/g, ' ')
    .replace(/[^\x09\x0A\x0D\x20-\x7E\xA1-\xFF]/g, '');
}

// Map screen-normalized (sx, sy) on a clockwise-rotated page (rot in 0,90,180,270)
// back into the unrotated PDF page coordinate space (W, H)
function toPdfCoords(
  sx: number,
  sy: number,
  W: number,
  H: number,
  rot: number,
): { x: number; y: number } {
  const norm = ((rot % 360) + 360) % 360;
  if (norm === 90) return { x: sy * W, y: sx * H };
  if (norm === 180) return { x: (1 - sx) * W, y: sy * H };
  if (norm === 270) return { x: (1 - sy) * W, y: (1 - sx) * H };
  return { x: sx * W, y: (1 - sy) * H };
}

function getEffectiveViewSize(W: number, H: number, rot: number) {
  const norm = ((rot % 360) + 360) % 360;
  if (norm === 90 || norm === 270) return { vw: H, vh: W };
  return { vw: W, vh: H };
}

async function resolveFont(
  pdfDoc: PDFDocument,
  cache: Map<string, PDFFont>,
  family: FontFamilyOption = 'Helvetica',
  isBold = false,
  isItalic = false,
): Promise<PDFFont> {
  const key = `${family}_${isBold ? 'B' : ''}_${isItalic ? 'I' : ''}`;
  if (cache.has(key)) return cache.get(key)!;

  let fontName: StandardFonts;
  if (family === 'Times') {
    fontName = isBold && isItalic
      ? StandardFonts.TimesRomanBoldItalic
      : isBold
        ? StandardFonts.TimesRomanBold
        : isItalic
          ? StandardFonts.TimesRomanItalic
          : StandardFonts.TimesRoman;
  } else if (family === 'Courier') {
    fontName = isBold && isItalic
      ? StandardFonts.CourierBoldOblique
      : isBold
        ? StandardFonts.CourierBold
        : isItalic
          ? StandardFonts.CourierOblique
          : StandardFonts.Courier;
  } else {
    fontName = isBold && isItalic
      ? StandardFonts.HelveticaBoldOblique
      : isBold
        ? StandardFonts.HelveticaBold
        : isItalic
          ? StandardFonts.HelveticaOblique
          : StandardFonts.Helvetica;
  }

  const font = await pdfDoc.embedFont(fontName);
  cache.set(key, font);
  return font;
}

function wrapTextLines(text: string, font: PDFFont, fontSize: number, maxWidth: number): string[] {
  const result: string[] = [];
  const paragraphs = sanitizeWinAnsi(text).split(/\r?\n/);

  for (const para of paragraphs) {
    if (!para) {
      result.push('');
      continue;
    }
    const words = para.split(' ');
    let line = '';
    for (const word of words) {
      const candidate = line ? `${line} ${word}` : word;
      if (font.widthOfTextAtSize(candidate, fontSize) <= maxWidth || !line) {
        line = candidate;
      } else {
        result.push(line);
        line = word;
      }
    }
    if (line) result.push(line);
  }
  return result;
}

async function embedDataUrlImage(pdfDoc: PDFDocument, dataUrl: string) {
  const res = await fetch(dataUrl);
  const bytes = await res.arrayBuffer();
  const isJpeg = dataUrl.startsWith('data:image/jpeg') || dataUrl.startsWith('data:image/jpg');
  return isJpeg ? pdfDoc.embedJpg(bytes) : pdfDoc.embedPng(bytes);
}

function drawWatermarkOnPage(
  page: PDFPage,
  font: PDFFont,
  wm: WatermarkSettings,
  totalRot: number,
) {
  const text = sanitizeWinAnsi(wm.text.trim());
  if (!text) return;
  const { width: W, height: H } = page.getSize();
  const { vw, vh } = getEffectiveViewSize(W, H, totalRot);
  const size = Math.max(10, (wm.fontSize || 48) * ((wm.scale || 100) / 100));
  const [r, g, b] = hexToRgbTuple(wm.color, [0.4, 0.45, 0.52]);
  const textW = font.widthOfTextAtSize(text, size);
  const opacity = Math.max(0.05, Math.min(1, wm.opacity ?? 0.2));

  // Center coordinates in screen space (0..1)
  let cx = 0.5;
  let cy = 0.5;
  if (wm.horizontalAlign === 'left') cx = Math.min(0.9, Math.max(0.1, (textW / 2 + wm.horizontalOffset) / vw));
  else if (wm.horizontalAlign === 'right') cx = Math.min(0.9, Math.max(0.1, 1 - (textW / 2 + wm.horizontalOffset) / vw));
  else cx = 0.5 + wm.horizontalOffset / vw;

  if (wm.verticalAlign === 'top') cy = Math.min(0.9, Math.max(0.1, (size + wm.verticalOffset) / vh));
  else if (wm.verticalAlign === 'bottom') cy = Math.min(0.9, Math.max(0.1, 1 - (size + wm.verticalOffset) / vh));
  else cy = 0.5 + wm.verticalOffset / vh;

  const anchor = toPdfCoords(cx, cy, W, H, totalRot);
  const pdfAngleDeg = -wm.rotation - totalRot;
  const rad = (pdfAngleDeg * Math.PI) / 180;
  const startX = anchor.x - (textW / 2) * Math.cos(rad) + (size / 3) * Math.sin(rad);
  const startY = anchor.y - (textW / 2) * Math.sin(rad) - (size / 3) * Math.cos(rad);

  page.drawText(text, {
    x: startX,
    y: startY,
    size,
    font,
    color: rgb(r, g, b),
    opacity,
    rotate: degrees(pdfAngleDeg),
  });
}

export async function compileEditedPdf(
  sourceBytes: Uint8Array,
  pages: EditorPageDescriptor[],
  annotations: EditorAnnotation[],
  watermark?: WatermarkSettings | null,
): Promise<Uint8Array> {
  const srcPdf = await PDFDocument.load(sourceBytes.slice(0), { ignoreEncryption: true });
  const outPdf = await PDFDocument.create();
  const fontCache = new Map<string, PDFFont>();
  const defaultBoldFont = await resolveFont(outPdf, fontCache, 'Helvetica', true, false);

  for (const pageDesc of pages) {
    let page: PDFPage;
    let baseRot = 0;

    if (pageDesc.kind === 'blank') {
      page = outPdf.addPage([595.28, 841.89]);
      baseRot = 0;
    } else {
      const [copied] = await outPdf.copyPages(srcPdf, [pageDesc.sourceIndex]);
      baseRot = copied.getRotation().angle || 0;
      const newRot = (((baseRot + pageDesc.rotation) % 360) + 360) % 360;
      copied.setRotation(degrees(newRot));
      page = outPdf.addPage(copied);
    }

    const totalRot = (((page.getRotation().angle || 0) % 360) + 360) % 360;
    const { width: W, height: H } = page.getSize();
    const { vw, vh } = getEffectiveViewSize(W, H, totalRot);
    const pageAnns = annotations.filter((a) => a.pageUid === pageDesc.uid);

    // Optional watermark drawn first if "behind" selected
    if (watermark?.text?.trim() && watermark.location === 'behind') {
      const wmFamily: FontFamilyOption =
        watermark.fontFamily.includes('Times') || watermark.fontFamily.includes('Georgia')
          ? 'Times'
          : watermark.fontFamily.includes('Courier')
            ? 'Courier'
            : 'Helvetica';
      const wmFont = await resolveFont(outPdf, fontCache, wmFamily, true, false);
      drawWatermarkOnPage(page, wmFont, watermark, totalRot);
    }

    for (const ann of pageAnns) {
      const [r, g, b] = hexToRgbTuple(ann.color);
      const opacity = Math.max(0.05, Math.min(1, ann.opacity ?? 1));

      if (ann.type === 'highlight' || ann.type === 'whiteout') {
        const wNorm = ann.width || 0.2;
        const hNorm = ann.height || 0.04;
        const p0 = toPdfCoords(ann.x, ann.y + hNorm, W, H, totalRot);
        const p1 = toPdfCoords(ann.x + wNorm, ann.y, W, H, totalRot);
        const rx = Math.min(p0.x, p1.x);
        const ry = Math.min(p0.y, p1.y);
        const rw = Math.abs(p1.x - p0.x);
        const rh = Math.abs(p1.y - p0.y);
        const [fr, fg, fb] =
          ann.type === 'whiteout' ? hexToRgbTuple(ann.color || '#ffffff', [1, 1, 1]) : [r, g, b];

        page.drawRectangle({
          x: rx,
          y: ry,
          width: rw,
          height: rh,
          color: rgb(fr, fg, fb),
          opacity: ann.type === 'whiteout' ? 1 : opacity,
        });
      } else if (ann.type === 'rect') {
        const wNorm = ann.width || 0.2;
        const hNorm = ann.height || 0.12;
        const p0 = toPdfCoords(ann.x, ann.y + hNorm, W, H, totalRot);
        const p1 = toPdfCoords(ann.x + wNorm, ann.y, W, H, totalRot);
        const hasFill = Boolean(ann.bgColor && ann.bgColor !== 'transparent');
        const [br, bg, bb] = hasFill ? hexToRgbTuple(ann.bgColor) : [1, 1, 1];
        page.drawRectangle({
          x: Math.min(p0.x, p1.x),
          y: Math.min(p0.y, p1.y),
          width: Math.abs(p1.x - p0.x),
          height: Math.abs(p1.y - p0.y),
          borderColor: rgb(r, g, b),
          borderWidth: ann.strokeWidth || 2,
          borderOpacity: opacity,
          ...(hasFill ? { color: rgb(br, bg, bb), opacity: Math.min(opacity, 0.35) } : {}),
        });
      } else if (ann.type === 'ellipse') {
        const wNorm = ann.width || 0.2;
        const hNorm = ann.height || 0.12;
        const center = toPdfCoords(ann.x + wNorm / 2, ann.y + hNorm / 2, W, H, totalRot);
        const edgeX = toPdfCoords(ann.x + wNorm, ann.y + hNorm / 2, W, H, totalRot);
        const edgeY = toPdfCoords(ann.x + wNorm / 2, ann.y, W, H, totalRot);
        const xScale = Math.max(4, Math.hypot(edgeX.x - center.x, edgeX.y - center.y));
        const yScale = Math.max(4, Math.hypot(edgeY.x - center.x, edgeY.y - center.y));
        const hasFill = Boolean(ann.bgColor && ann.bgColor !== 'transparent');
        const [br, bg, bb] = hasFill ? hexToRgbTuple(ann.bgColor) : [1, 1, 1];

        page.drawEllipse({
          x: center.x,
          y: center.y,
          xScale: totalRot === 90 || totalRot === 270 ? yScale : xScale,
          yScale: totalRot === 90 || totalRot === 270 ? xScale : yScale,
          borderColor: rgb(r, g, b),
          borderWidth: ann.strokeWidth || 2,
          borderOpacity: opacity,
          ...(hasFill ? { color: rgb(br, bg, bb), opacity: Math.min(opacity, 0.35) } : {}),
        });
      } else if ((ann.type === 'line' || ann.type === 'arrow') && ann.x2 !== undefined && ann.y2 !== undefined) {
        const start = toPdfCoords(ann.x, ann.y, W, H, totalRot);
        const end = toPdfCoords(ann.x2, ann.y2, W, H, totalRot);
        const thick = ann.strokeWidth || 2.5;
        page.drawLine({
          start,
          end,
          thickness: thick,
          color: rgb(r, g, b),
          opacity,
        });

        if (ann.type === 'arrow') {
          const angle = Math.atan2(end.y - start.y, end.x - start.x);
          const headLen = Math.max(10, thick * 4.5);
          const spread = Math.PI / 6;
          page.drawLine({
            start: end,
            end: {
              x: end.x - headLen * Math.cos(angle - spread),
              y: end.y - headLen * Math.sin(angle - spread),
            },
            thickness: thick,
            color: rgb(r, g, b),
            opacity,
          });
          page.drawLine({
            start: end,
            end: {
              x: end.x - headLen * Math.cos(angle + spread),
              y: end.y - headLen * Math.sin(angle + spread),
            },
            thickness: thick,
            color: rgb(r, g, b),
            opacity,
          });
        }
      } else if (ann.type === 'draw' && ann.points && ann.points.length > 1) {
        const thick = ann.strokeWidth || 2.5;
        for (let i = 1; i < ann.points.length; i++) {
          const p0 = toPdfCoords(ann.points[i - 1].x, ann.points[i - 1].y, W, H, totalRot);
          const p1 = toPdfCoords(ann.points[i].x, ann.points[i].y, W, H, totalRot);
          page.drawLine({
            start: p0,
            end: p1,
            thickness: thick,
            color: rgb(r, g, b),
            opacity,
          });
        }
      } else if (ann.type === 'text' && ann.text?.trim()) {
        const font = await resolveFont(outPdf, fontCache, ann.fontFamily, ann.isBold, ann.isItalic);
        const fontSize = Math.max(8, Math.min(96, ann.fontSize || 14));
        const boxW = Math.max(60, (ann.width || 0.32) * vw);
        const lines = wrapTextLines(ann.text, font, fontSize, boxW - 8);
        const lineHeight = fontSize * 1.25;
        const boxH = Math.max(fontSize + 8, lines.length * lineHeight + 8);

        if (ann.bgColor && ann.bgColor !== 'transparent') {
          const [br, bg, bb] = hexToRgbTuple(ann.bgColor, [1, 1, 1]);
          const bgStart = toPdfCoords(ann.x, ann.y + boxH / vh, W, H, totalRot);
          const bgEnd = toPdfCoords(ann.x + boxW / vw, ann.y, W, H, totalRot);
          page.drawRectangle({
            x: Math.min(bgStart.x, bgEnd.x),
            y: Math.min(bgStart.y, bgEnd.y),
            width: Math.abs(bgEnd.x - bgStart.x),
            height: Math.abs(bgEnd.y - bgStart.y),
            color: rgb(br, bg, bb),
            opacity,
          });
        }

        const pdfAngle = -totalRot;
        const rad = (pdfAngle * Math.PI) / 180;

        lines.forEach((line, idx) => {
          const lineW = font.widthOfTextAtSize(line, fontSize);
          let dx = 4;
          if (ann.textAlign === 'center') dx = Math.max(4, (boxW - lineW) / 2);
          else if (ann.textAlign === 'right') dx = Math.max(4, boxW - lineW - 4);
          const dy = 4 + fontSize + idx * lineHeight;
          const pt = toPdfCoords(ann.x + dx / vw, ann.y + dy / vh, W, H, totalRot);
          page.drawText(line, {
            x: pt.x,
            y: pt.y,
            size: fontSize,
            font,
            color: rgb(r, g, b),
            opacity,
            rotate: degrees(pdfAngle),
          });
        });
        void rad;
      } else if (ann.type === 'stamp' && ann.label) {
        const text = sanitizeWinAnsi(ann.label.toUpperCase());
        const sw = Math.max(70, (ann.width || 0.22) * vw);
        const sh = Math.max(26, (ann.height || 0.065) * vh);
        const p0 = toPdfCoords(ann.x, ann.y + sh / vh, W, H, totalRot);
        const p1 = toPdfCoords(ann.x + sw / vw, ann.y, W, H, totalRot);
        const rx = Math.min(p0.x, p1.x);
        const ry = Math.min(p0.y, p1.y);
        const rw = Math.abs(p1.x - p0.x);
        const rh = Math.abs(p1.y - p0.y);

        page.drawRectangle({
          x: rx,
          y: ry,
          width: rw,
          height: rh,
          color: rgb(r, g, b),
          opacity: 0.1 * opacity,
          borderColor: rgb(r, g, b),
          borderWidth: 2,
          borderOpacity: 0.9 * opacity,
        });

        let stampFontSize = Math.min(20, sh * 0.45);
        let tw = defaultBoldFont.widthOfTextAtSize(text, stampFontSize);
        if (tw > sw - 14) {
          stampFontSize = Math.max(8, (stampFontSize * (sw - 14)) / tw);
          tw = defaultBoldFont.widthOfTextAtSize(text, stampFontSize);
        }
        const centerPt = toPdfCoords(ann.x + sw / (2 * vw), ann.y + sh / (2 * vh), W, H, totalRot);
        const pdfAngle = -totalRot;
        const rad = (pdfAngle * Math.PI) / 180;
        page.drawText(text, {
          x: centerPt.x - (tw / 2) * Math.cos(rad) + (stampFontSize / 3) * Math.sin(rad),
          y: centerPt.y - (tw / 2) * Math.sin(rad) - (stampFontSize / 3) * Math.cos(rad),
          size: stampFontSize,
          font: defaultBoldFont,
          color: rgb(r, g, b),
          opacity: Math.min(1, opacity * 0.95),
          rotate: degrees(pdfAngle),
        });
      } else if ((ann.type === 'image' || ann.type === 'signature' || ann.type === 'qr') && ann.dataUrl) {
        const img = await embedDataUrlImage(outPdf, ann.dataUrl);
        const iw = (ann.width || 0.2) * vw;
        const ih = (ann.height || (ann.type === 'qr' ? 0.18 : 0.08)) * vh;

        if (ann.type === 'qr') {
          const pad = 6;
          const capH = ann.caption ? 12 : 0;
          const cardP0 = toPdfCoords(ann.x, ann.y + (ih + pad * 2 + capH) / vh, W, H, totalRot);
          const cardP1 = toPdfCoords(ann.x + (iw + pad * 2) / vw, ann.y, W, H, totalRot);
          page.drawRectangle({
            x: Math.min(cardP0.x, cardP1.x),
            y: Math.min(cardP0.y, cardP1.y),
            width: Math.abs(cardP1.x - cardP0.x),
            height: Math.abs(cardP1.y - cardP0.y),
            color: rgb(1, 1, 1),
            borderColor: rgb(0.82, 0.85, 0.9),
            borderWidth: 1,
          });
          const imgOrigin = toPdfCoords(ann.x + pad / vw, ann.y + (pad + ih) / vh, W, H, totalRot);
          page.drawImage(img, {
            x: imgOrigin.x,
            y: imgOrigin.y,
            width: iw,
            height: ih,
            rotate: degrees(-totalRot),
            opacity,
          });
          if (ann.caption) {
            const cap = sanitizeWinAnsi(ann.caption);
            const capSize = 7;
            const capW = defaultBoldFont.widthOfTextAtSize(cap, capSize);
            const capPt = toPdfCoords(
              ann.x + Math.max(4, (iw + pad * 2 - capW) / 2) / vw,
              ann.y + (pad + ih + 9) / vh,
              W,
              H,
              totalRot,
            );
            page.drawText(cap, {
              x: capPt.x,
              y: capPt.y,
              size: capSize,
              font: defaultBoldFont,
              color: rgb(0.15, 0.2, 0.3),
              rotate: degrees(-totalRot),
            });
          }
        } else {
          const origin = toPdfCoords(ann.x, ann.y + ih / vh, W, H, totalRot);
          page.drawImage(img, {
            x: origin.x,
            y: origin.y,
            width: iw,
            height: ih,
            rotate: degrees(-totalRot),
            opacity,
          });
        }
      }
    }

    // Optional watermark drawn on top of page
    if (watermark?.text?.trim() && watermark.location !== 'behind') {
      const wmFamily: FontFamilyOption =
        watermark.fontFamily.includes('Times') || watermark.fontFamily.includes('Georgia')
          ? 'Times'
          : watermark.fontFamily.includes('Courier')
            ? 'Courier'
            : 'Helvetica';
      const wmFont = await resolveFont(outPdf, fontCache, wmFamily, true, false);
      drawWatermarkOnPage(page, wmFont, watermark, totalRot);
    }
  }

  return outPdf.save();
}
