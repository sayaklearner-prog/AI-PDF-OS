import { create } from 'zustand';

export type ToolType = 'select' | 'text' | 'highlight' | 'draw' | 'signature' | 'qr' | 'eraser';
export type SidebarTab = 'editor' | 'ai' | 'summary' | 'compare' | 'qr';
export type DashboardView = 'documents' | 'starred' | 'qr' | 'tools';

export interface CanvasItem {
  id: string;
  type: 'draw' | 'highlight' | 'text' | 'signature' | 'qr';
  page: number; // 0-indexed
  color?: string;
  points?: { x: number; y: number }[];
  x: number; // normalized 0..1 relative to page width
  y: number; // normalized 0..1 relative to page height
  width?: number; // normalized 0..1
  height?: number; // normalized 0..1
  text?: string;
  sigDataUrl?: string;
  qrDataUrl?: string;
  fontSize?: number;
  strokeWidth?: number;
  opacity?: number;
}

export interface PDFDocument {
  id: string;
  title: string;
  fileSize: string;
  fileSizeBytes?: number;
  pageCount: number;
  isStarred: boolean;
  createdAt: string;
  updatedAt: string;
  fileExists?: boolean;
  analysisStatus?: 'NONE' | 'PENDING' | 'PROCESSING' | 'COMPLETED' | 'FAILED';
  analysisProgress?: number;
  contractType?: string | null;
  clauseCount?: number;
  highRiskCount?: number;
  qrCount?: number;
  totalQrScans?: number;
  latestQrToken?: string | null;
  fileData?: ArrayBuffer;
}

export interface Message {
  id: string;
  sender: 'user' | 'ai';
  text: string;
  timestamp: string;
  references?: { page: number; text: string }[];
  actionPreview?: {
    type: 'signature' | 'highlight' | 'text';
    payload: any;
  };
  actionApplied?: boolean;
}

export interface QrCampaign {
  id: string;
  documentId: string;
  token: string;
  label: string;
  redirectUrl: string;
  scanUrl: string;
  qrCodeDataUrl: string;
  svgMarkup?: string;
  scanCount: number;
  isActive: boolean;
  isExpired: boolean;
  expiresAt: string | null;
  hasPassword: boolean;
  fgColor: string;
  bgColor: string;
  errorLevel: 'L' | 'M' | 'Q' | 'H';
  contrastRatio?: number;
  isPublicHost?: boolean;
  isHttps?: boolean;
  createdAt: string;
  updatedAt: string;
  document?: {
    id: string;
    title: string;
    fileSize: number;
    pageCount: number | null;
    createdAt: string;
  } | null;
  recentScans?: Array<{
    id: string;
    scannedAt: string;
    device: string | null;
    browser: string | null;
    os: string | null;
    location: string;
  }>;
}

interface EditorState {
  // Dashboard Navigation
  dashboardView: DashboardView;
  setDashboardView: (view: DashboardView) => void;
  searchQuery: string;
  setSearchQuery: (q: string) => void;

  // Document state
  currentDocument: PDFDocument | null;
  setCurrentDocument: (doc: PDFDocument | null) => void;
  documentsList: PDFDocument[];
  setDocumentsList: (docs: PDFDocument[]) => void;
  isLoadingDocs: boolean;
  setIsLoadingDocs: (val: boolean) => void;

  // UI Panels
  activeTab: SidebarTab;
  setActiveTab: (tab: SidebarTab) => void;
  currentPage: number; // 0-indexed
  setCurrentPage: (page: number) => void;
  totalPages: number;
  setTotalPages: (total: number) => void;
  zoomLevel: number;
  setZoomLevel: (zoom: number) => void;
  darkMode: boolean;
  setDarkMode: (val: boolean) => void;
  toggleDarkMode: () => void;

  // Canvas Tools
  activeTool: ToolType;
  setActiveTool: (tool: ToolType) => void;
  brushColor: string;
  setBrushColor: (color: string) => void;
  brushWidth: number;
  setBrushWidth: (width: number) => void;
  fontSize: number;
  setFontSize: (size: number) => void;

  // Signatures
  savedSignatures: { id: string; dataUrl: string; type: string }[];
  addSignature: (sig: { dataUrl: string; type: string }) => void;
  removeSignature: (id: string) => void;
  pendingSignatureUrl: string | null;
  setPendingSignatureUrl: (url: string | null) => void;
  showSignaturePad: boolean;
  setShowSignaturePad: (val: boolean) => void;

  // AI Panel State
  aiMessagesByDoc: Record<string, Message[]>;
  addAiMessage: (docId: string, msg: Message) => void;
  updateAiMessage: (docId: string, id: string, updates: Partial<Message>) => void;
  clearAiMessages: (docId: string) => void;
  isAiGenerating: boolean;
  setAiGenerating: (val: boolean) => void;

  // QR Campaigns State
  qrCampaigns: QrCampaign[];
  setQrCampaigns: (items: QrCampaign[]) => void;
  qrConfig: {
    qrToken: string;
    redirectUrl: string;
    qrCodeDataUrl: string | null;
    label: string;
    scanCount: number;
    isActive: boolean;
    hasPassword: boolean;
    expiresAt: string | null;
  };
  setQrConfig: (config: Partial<EditorState['qrConfig']>) => void;
  qrScansData: { date: string; scans: number; location: string; device?: string }[];
  setQrScansData: (data: { date: string; scans: number; location: string; device?: string }[]) => void;

  // Settings State
  showSettings: boolean;
  setShowSettings: (val: boolean) => void;
  userProfile: {
    name: string;
    email: string;
    role: string;
  };
  setUserProfile: (profile: Partial<EditorState['userProfile']>) => void;

  // Canvas Items (per document)
  selectedItemId: string | null;
  setSelectedItemId: (id: string | null) => void;
  canvasItems: CanvasItem[];
  setCanvasItems: (items: CanvasItem[]) => void;
  addCanvasItem: (item: CanvasItem) => void;
  updateCanvasItem: (id: string, updates: Partial<CanvasItem>) => void;
  removeCanvasItem: (id: string) => void;

  // History state
  undoStack: CanvasItem[][];
  redoStack: CanvasItem[][];
  pushHistory: () => void;
  undo: () => void;
  redo: () => void;

  // Watermark Settings Config
  watermarkConfig: {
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
  };
  setWatermarkConfig: (config: Partial<EditorState['watermarkConfig']>) => void;
}

const DEFAULT_QR_CONFIG = {
  qrToken: '',
  redirectUrl: '',
  qrCodeDataUrl: null,
  label: '',
  scanCount: 0,
  isActive: true,
  hasPassword: false,
  expiresAt: null,
};

export const useEditorStore = create<EditorState>((set) => ({
  dashboardView: 'documents',
  setDashboardView: (view) => set({ dashboardView: view }),
  searchQuery: '',
  setSearchQuery: (q) => set({ searchQuery: q }),

  currentDocument: null,
  setCurrentDocument: (doc) =>
    set({
      currentDocument: doc,
      currentPage: 0,
      canvasItems: [],
      undoStack: [],
      redoStack: [],
      selectedItemId: null,
      qrConfig: DEFAULT_QR_CONFIG,
      qrScansData: [],
    }),
  documentsList: [],
  setDocumentsList: (docs) => set({ documentsList: docs }),
  isLoadingDocs: false,
  setIsLoadingDocs: (val) => set({ isLoadingDocs: val }),

  activeTab: 'editor',
  setActiveTab: (tab) => set({ activeTab: tab }),
  currentPage: 0,
  setCurrentPage: (page) => set({ currentPage: Math.max(0, page) }),
  totalPages: 1,
  setTotalPages: (total) => set({ totalPages: Math.max(1, total) }),
  zoomLevel: 100,
  setZoomLevel: (zoom) => set({ zoomLevel: Math.min(250, Math.max(50, zoom)) }),
  darkMode: true,
  setDarkMode: (val) => {
    if (typeof window !== 'undefined') {
      document.documentElement.classList.toggle('dark', val);
      window.localStorage.setItem('pdfos_theme', val ? 'dark' : 'light');
    }
    set({ darkMode: val });
  },
  toggleDarkMode: () =>
    set((state) => {
      const next = !state.darkMode;
      if (typeof window !== 'undefined') {
        document.documentElement.classList.toggle('dark', next);
        window.localStorage.setItem('pdfos_theme', next ? 'dark' : 'light');
      }
      return { darkMode: next };
    }),

  activeTool: 'select',
  setActiveTool: (tool) => set({ activeTool: tool }),
  brushColor: '#6366f1',
  setBrushColor: (color) => set({ brushColor: color }),
  brushWidth: 3,
  setBrushWidth: (width) => set({ brushWidth: width }),
  fontSize: 16,
  setFontSize: (size) => set({ fontSize: size }),

  savedSignatures: [],
  addSignature: (sig) =>
    set((state) => {
      const next = [...state.savedSignatures, { id: `sig-${Date.now()}`, ...sig }];
      if (typeof window !== 'undefined') {
        try {
          window.localStorage.setItem('pdfos_signatures', JSON.stringify(next.slice(-8)));
        } catch {
          // ignore storage quota
        }
      }
      return { savedSignatures: next };
    }),
  removeSignature: (id) =>
    set((state) => {
      const next = state.savedSignatures.filter((s) => s.id !== id);
      if (typeof window !== 'undefined') {
        try {
          window.localStorage.setItem('pdfos_signatures', JSON.stringify(next));
        } catch {
          // ignore
        }
      }
      return { savedSignatures: next };
    }),
  pendingSignatureUrl: null,
  setPendingSignatureUrl: (url) => set({ pendingSignatureUrl: url }),
  showSignaturePad: false,
  setShowSignaturePad: (val) => set({ showSignaturePad: val }),

  aiMessagesByDoc: {},
  addAiMessage: (docId, msg) =>
    set((state) => ({
      aiMessagesByDoc: {
        ...state.aiMessagesByDoc,
        [docId]: [...(state.aiMessagesByDoc[docId] || []), msg],
      },
    })),
  updateAiMessage: (docId, id, updates) =>
    set((state) => ({
      aiMessagesByDoc: {
        ...state.aiMessagesByDoc,
        [docId]: (state.aiMessagesByDoc[docId] || []).map((m) =>
          m.id === id ? { ...m, ...updates } : m,
        ),
      },
    })),
  clearAiMessages: (docId) =>
    set((state) => ({
      aiMessagesByDoc: { ...state.aiMessagesByDoc, [docId]: [] },
    })),
  isAiGenerating: false,
  setAiGenerating: (val) => set({ isAiGenerating: val }),

  qrCampaigns: [],
  setQrCampaigns: (items) => set({ qrCampaigns: items }),
  qrConfig: DEFAULT_QR_CONFIG,
  setQrConfig: (config) => set((state) => ({ qrConfig: { ...state.qrConfig, ...config } })),
  qrScansData: [],
  setQrScansData: (data) => set({ qrScansData: data }),

  showSettings: false,
  setShowSettings: (val) => set({ showSettings: val }),
  userProfile: {
    name: 'Sayak Mondal',
    email: 'owner@pdfos.app',
    role: 'Workspace Owner',
  },
  setUserProfile: (profile) =>
    set((state) => {
      const next = { ...state.userProfile, ...profile };
      if (typeof window !== 'undefined') {
        try {
          window.localStorage.setItem('pdfos_profile', JSON.stringify(next));
        } catch {
          // ignore
        }
      }
      return { userProfile: next };
    }),

  selectedItemId: null,
  setSelectedItemId: (id) => set({ selectedItemId: id }),
  canvasItems: [],
  setCanvasItems: (items) => set({ canvasItems: items }),
  addCanvasItem: (item) =>
    set((state) => ({
      undoStack: [...state.undoStack.slice(-29), state.canvasItems],
      redoStack: [],
      canvasItems: [...state.canvasItems, item],
    })),
  updateCanvasItem: (id, updates) =>
    set((state) => ({
      canvasItems: state.canvasItems.map((item) =>
        item.id === id ? { ...item, ...updates } : item,
      ),
    })),
  removeCanvasItem: (id) =>
    set((state) => ({
      undoStack: [...state.undoStack.slice(-29), state.canvasItems],
      redoStack: [],
      canvasItems: state.canvasItems.filter((item) => item.id !== id),
      selectedItemId: state.selectedItemId === id ? null : state.selectedItemId,
    })),

  undoStack: [],
  redoStack: [],
  pushHistory: () =>
    set((state) => ({
      undoStack: [...state.undoStack.slice(-29), state.canvasItems],
      redoStack: [],
    })),
  undo: () =>
    set((state) => {
      if (state.undoStack.length === 0) return state;
      const previousState = state.undoStack[state.undoStack.length - 1];
      return {
        undoStack: state.undoStack.slice(0, -1),
        redoStack: [...state.redoStack, state.canvasItems],
        canvasItems: previousState,
      };
    }),
  redo: () =>
    set((state) => {
      if (state.redoStack.length === 0) return state;
      const nextState = state.redoStack[state.redoStack.length - 1];
      return {
        undoStack: [...state.undoStack, state.canvasItems],
        redoStack: state.redoStack.slice(0, -1),
        canvasItems: nextState,
      };
    }),

  watermarkConfig: {
    text: '',
    fontFamily: 'Inter',
    fontSize: 48,
    color: '#64748b',
    opacity: 0.18,
    rotation: -45,
    scale: 100,
    location: 'top',
    verticalOffset: 0,
    horizontalOffset: 0,
    verticalAlign: 'center',
    horizontalAlign: 'center',
    showModal: false,
  },
  setWatermarkConfig: (config) =>
    set((state) => ({
      watermarkConfig: { ...state.watermarkConfig, ...config },
    })),
}));
