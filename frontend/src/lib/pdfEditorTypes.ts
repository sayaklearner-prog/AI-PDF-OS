export type EditorTool =
  | 'select'
  | 'text'
  | 'highlight'
  | 'whiteout'
  | 'draw'
  | 'rect'
  | 'ellipse'
  | 'line'
  | 'arrow'
  | 'image'
  | 'stamp'
  | 'signature'
  | 'qr';

export type FontFamilyOption = 'Helvetica' | 'Times' | 'Courier';
export type TextAlignOption = 'left' | 'center' | 'right';

export interface EditorPageDescriptor {
  uid: string;
  kind: 'source' | 'blank';
  sourceIndex: number; // 0-indexed page in source PDF (-1 for blank)
  rotation: number; // additional clockwise rotation (0, 90, 180, 270)
}

export interface EditorAnnotation {
  id: string;
  pageUid: string;
  type:
    | 'text'
    | 'highlight'
    | 'whiteout'
    | 'draw'
    | 'rect'
    | 'ellipse'
    | 'line'
    | 'arrow'
    | 'image'
    | 'stamp'
    | 'signature'
    | 'qr';
  x: number; // normalized 0..1 relative to rendered page width
  y: number; // normalized 0..1 relative to rendered page height
  width?: number; // normalized 0..1
  height?: number; // normalized 0..1
  x2?: number; // for line / arrow end
  y2?: number;
  points?: { x: number; y: number }[]; // for freehand draw
  text?: string;
  label?: string; // for stamp
  caption?: string; // for QR stamp
  dataUrl?: string; // PNG/JPEG data URI for image, signature, qr
  color: string; // hex
  bgColor?: string; // hex or 'transparent'
  fontFamily?: FontFamilyOption;
  fontSize?: number; // in PDF pt equivalent
  isBold?: boolean;
  isItalic?: boolean;
  textAlign?: TextAlignOption;
  strokeWidth?: number;
  opacity?: number; // 0.05..1
}

export interface WatermarkSettings {
  text: string;
  fontFamily: string;
  fontSize: number;
  color: string;
  opacity: number;
  rotation: number;
  scale: number;
  location: 'top' | 'behind';
  verticalOffset: number;
  horizontalOffset: number;
  verticalAlign: 'top' | 'bottom' | 'center';
  horizontalAlign: 'left' | 'right' | 'center';
  showModal: boolean;
}

export const STAMP_PRESETS: Array<{ label: string; color: string }> = [
  { label: 'APPROVED', color: '#059669' },
  { label: 'CONFIDENTIAL', color: '#dc2626' },
  { label: 'PAID', color: '#2563eb' },
  { label: 'DRAFT', color: '#64748b' },
  { label: 'FINAL', color: '#4f46e5' },
  { label: 'VOID', color: '#b91c1c' },
];

export const EDITOR_COLOR_PRESETS = [
  '#0f172a',
  '#4f46e5',
  '#2563eb',
  '#059669',
  '#d97706',
  '#dc2626',
  '#facc15',
  '#ffffff',
];

export function makeUid(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}
