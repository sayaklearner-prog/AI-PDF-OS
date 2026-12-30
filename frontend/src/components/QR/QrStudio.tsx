'use client';

import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { useEditorStore, QrCampaign } from '../../store/editorStore';
import { authFetch, apiRequest, copyToClipboard, triggerBlobDownload, formatBytes } from '../../lib/api';
import { toast } from '../UI/Toast';
import {
  QrCode,
  Upload,
  Download,
  Copy,
  ExternalLink,
  Lock,
  Calendar,
  Pause,
  Play,
  Trash2,
  RefreshCw,
  FileText,
  Smartphone,
  ShieldCheck,
  Stamp,
  Wifi,
  Check,
  BarChart3,
  Globe,
  Loader2,
  Palette,
  AlertTriangle,
  CheckCircle2,
  ShieldAlert,
  ChevronDown,
  Printer,
  Search,
  Settings2,
  Sparkles,
  Unlock,
  Eye,
  X,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';

interface StatsResponse {
  exists: boolean;
  scanCount: number;
  dailySeries: { date: string; scans: number }[];
  deviceBreakdown: { name: string; value: number }[];
  browserBreakdown: { name: string; value: number }[];
  scans: Array<{
    id: string;
    scannedAt: string;
    device: string;
    browser: string;
    os: string;
    location: string;
  }>;
  scanUrl?: string;
  qrCodeDataUrl?: string;
  isActive?: boolean;
  isExpired?: boolean;
  hasPassword?: boolean;
  expiresAt?: string | null;
}

interface VerifyResult {
  ok: boolean;
  scanUrl: string;
  issues: string[];
  checks: {
    isActive: boolean;
    isNotExpired: boolean;
    fileReadable: boolean;
    validPdfHeader: boolean;
    isPublicHost: boolean;
    isHttps: boolean;
    contrastRatio: number;
    contrastOk: boolean;
    quietZoneModules: number;
    storageType: string;
    isPersistent: boolean;
  };
}

function calcContrastRatio(fgHex: string, bgHex: string): number {
  const relLum = (hex: string) => {
    const clean = /^#[0-9a-fA-F]{6}$/.test(hex) ? hex.slice(1) : '000000';
    const [r, g, b] = [0, 2, 4].map((i) => {
      const v = parseInt(clean.slice(i, i + 2), 16) / 255;
      return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const l1 = relLum(fgHex);
  const l2 = relLum(bgHex);
  return Math.round(((Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)) * 10) / 10;
}

const FG_PRESETS = [
  { hex: '#0f172a', name: 'Slate' },
  { hex: '#312e81', name: 'Indigo' },
  { hex: '#1d4ed8', name: 'Royal Blue' },
  { hex: '#065f46', name: 'Emerald' },
  { hex: '#7c2d12', name: 'Espresso' },
  { hex: '#581c87', name: 'Plum' },
];

const BG_PRESETS = [
  { hex: '#ffffff', name: 'Pure White' },
  { hex: '#f8fafc', name: 'Ice' },
  { hex: '#eef2ff', name: 'Soft Indigo' },
  { hex: '#ecfdf5', name: 'Mint' },
  { hex: '#fef9c3', name: 'Cream' },
];

const ERROR_LEVELS: Array<{ id: 'L' | 'M' | 'Q' | 'H'; pct: string; hint: string }> = [
  { id: 'L', pct: '7%', hint: 'Cleanest look' },
  { id: 'M', pct: '15%', hint: 'Balanced (default)' },
  { id: 'Q', pct: '25%', hint: 'Good for print' },
  { id: 'H', pct: '30%', hint: 'Max resilience' },
];

export default function QrStudio({ onRefreshDocs }: { onRefreshDocs?: () => void }) {
  const { documentsList, qrCampaigns, setQrCampaigns } = useEditorStore();

  // Generator state
  const [sourceMode, setSourceMode] = useState<'upload' | 'existing'>('upload');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [selectedDocId, setSelectedDocId] = useState('');
  const [isDragging, setIsDragging] = useState(false);

  const [label, setLabel] = useState('');
  const [fgColor, setFgColor] = useState('#0f172a');
  const [bgColor, setBgColor] = useState('#ffffff');
  const [errorLevel, setErrorLevel] = useState<'L' | 'M' | 'Q' | 'H'>('M');
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [expiresAt, setExpiresAt] = useState('');
  const [password, setPassword] = useState('');
  const [baseUrlOverride, setBaseUrlOverride] = useState('');

  // Environment / health
  const [lanHint, setLanHint] = useState<string | null>(null);
  const [publicHint, setPublicHint] = useState<string | null>(null);
  const [healthInfo, setHealthInfo] = useState<any>(null);

  // Campaign selection & detail tabs
  const [isCreating, setIsCreating] = useState(false);
  const [isLoadingList, setIsLoadingList] = useState(false);
  const [activeCampaign, setActiveCampaign] = useState<QrCampaign | null>(null);
  const [detailTab, setDetailTab] = useState<'overview' | 'analytics' | 'manage'>('overview');
  const [stats, setStats] = useState<StatsResponse | null>(null);
  const [copied, setCopied] = useState(false);

  // Verify report
  const [verifyResult, setVerifyResult] = useState<VerifyResult | null>(null);
  const [verifying, setVerifying] = useState(false);

  // Embed QR into PDF panel
  const [showStampPanel, setShowStampPanel] = useState(false);
  const [stampPageMode, setStampPageMode] = useState<'first' | 'last' | 'all'>('first');
  const [stampCorner, setStampCorner] = useState<'bottom-right' | 'bottom-left' | 'top-right' | 'top-left'>('bottom-right');
  const [stampCaption, setStampCaption] = useState('Scan to view live PDF');
  const [isStamping, setIsStamping] = useState(false);

  // Manage tab state
  const [editLabel, setEditLabel] = useState('');
  const [editExpiresAt, setEditExpiresAt] = useState('');
  const [editPassword, setEditPassword] = useState('');
  const [isSavingMeta, setIsSavingMeta] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  // Campaigns search & filter
  const [campaignQuery, setCampaignQuery] = useState('');
  const [campaignFilter, setCampaignFilter] = useState<'all' | 'live' | 'paused' | 'protected' | 'expired'>('all');

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const savedBase = window.localStorage.getItem('pdfos_public_qr_url');
      if (savedBase) setBaseUrlOverride(savedBase);
    }
  }, []);

  const updateBaseOverride = (val: string) => {
    setBaseUrlOverride(val);
    if (typeof window !== 'undefined') {
      if (val.trim()) window.localStorage.setItem('pdfos_public_qr_url', val.trim());
      else window.localStorage.removeItem('pdfos_public_qr_url');
    }
  };

  const loadHealth = useCallback(async () => {
    try {
      const health = await apiRequest('/health');
      setHealthInfo(health);
      if (health.lanApiUrl) setLanHint(health.lanApiUrl);
      if (health.publicApiUrl) setPublicHint(health.publicApiUrl);
    } catch {
      // ignore
    }
  }, []);

  const loadCampaigns = useCallback(async () => {
    setIsLoadingList(true);
    try {
      const data = await apiRequest<QrCampaign[]>('/qr');
      setQrCampaigns(data);
      setActiveCampaign((prev) => {
        if (!prev) return data[0] || null;
        return data.find((c) => c.token === prev.token) || data[0] || null;
      });
    } catch (err: any) {
      toast.error('Failed to load QR campaigns', err?.message);
    } finally {
      setIsLoadingList(false);
    }
  }, [setQrCampaigns]);

  useEffect(() => {
    loadHealth();
    loadCampaigns();
  }, [loadHealth, loadCampaigns]);

  const loadStats = useCallback(async (token: string) => {
    try {
      const data = await apiRequest<StatsResponse>(`/qr/stats/${token}`);
      setStats(data);
    } catch {
      // ignore transient error
    }
  }, []);

  useEffect(() => {
    setVerifyResult(null);
    setConfirmDelete(false);
    if (!activeCampaign) {
      setStats(null);
      return;
    }
    setEditLabel(activeCampaign.label || '');
    setEditExpiresAt(activeCampaign.expiresAt ? activeCampaign.expiresAt.slice(0, 10) : '');
    setEditPassword('');
    loadStats(activeCampaign.token);
    const id = setInterval(() => loadStats(activeCampaign.token), 6000);
    return () => clearInterval(id);
  }, [activeCampaign?.token, loadStats]);

  const runVerify = async (token: string) => {
    setVerifying(true);
    try {
      const res = await apiRequest<VerifyResult>(`/qr/${token}/verify`);
      setVerifyResult(res);
      if (res.ok) toast.success('Universal QR check passed!', 'Ready to scan anywhere.');
      else toast.warning('Scan readiness notices found', `${res.issues.length} item(s) to check.`);
    } catch (err: any) {
      toast.error('Verification failed', err?.message);
    } finally {
      setVerifying(false);
    }
  };

  const handleFilePick = (file: File | undefined) => {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.pdf') && file.type !== 'application/pdf') {
      toast.warning('PDF required', 'Please select a valid .pdf file.');
      return;
    }
    setSelectedFile(file);
    if (!label) setLabel(file.name.replace(/\.pdf$/i, ''));
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (sourceMode === 'upload' && !selectedFile) {
      toast.warning('Choose a PDF', 'Upload a PDF file to convert it into a QR code.');
      return;
    }
    if (sourceMode === 'existing' && !selectedDocId) {
      toast.warning('Select a document', 'Pick an existing document from your workspace.');
      return;
    }

    setIsCreating(true);
    try {
      let created: QrCampaign;

      if (sourceMode === 'upload' && selectedFile) {
        const fd = new FormData();
        fd.append('files', selectedFile);
        if (label.trim()) fd.append('label', label.trim());
        if (expiresAt) fd.append('expiresAt', new Date(expiresAt).toISOString());
        if (password.trim()) fd.append('password', password.trim());
        fd.append('fgColor', fgColor);
        fd.append('bgColor', bgColor);
        fd.append('errorLevel', errorLevel);
        if (baseUrlOverride.trim()) fd.append('baseUrl', baseUrlOverride.trim());

        const res = await apiRequest<{ campaign: QrCampaign }>('/documents/publish', {
          method: 'POST',
          body: fd,
        });
        created = res.campaign;
        onRefreshDocs?.();
      } else {
        created = await apiRequest<QrCampaign>('/qr/create', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            documentId: selectedDocId,
            label: label.trim() || undefined,
            expiresAt: expiresAt ? new Date(expiresAt).toISOString() : null,
            password: password.trim() || null,
            fgColor,
            bgColor,
            errorLevel,
            baseUrl: baseUrlOverride.trim() || null,
          }),
        });
      }

      setActiveCampaign(created);
      setDetailTab('overview');
      setQrCampaigns([created, ...qrCampaigns.filter((c) => c.token !== created.token)]);
      setSelectedFile(null);
      setPassword('');
      setLabel('');
      toast.success('Dynamic QR code created!', 'Scan with your phone or download PNG / SVG.');
    } catch (err: any) {
      toast.error('QR creation failed', err?.message);
    } finally {
      setIsCreating(false);
    }
  };

  const handleCopyLink = async (url: string) => {
    const ok = await copyToClipboard(url);
    if (ok) {
      setCopied(true);
      toast.success('Link copied to clipboard');
      setTimeout(() => setCopied(false), 1800);
    }
  };

  const handleDownloadQr = async (campaign: QrCampaign, format: 'png' | 'svg') => {
    try {
      const qs = new URLSearchParams({ format, size: '1024' });
      const res = await authFetch(`/qr/${campaign.token}/image?${qs.toString()}`);
      if (!res.ok) throw new Error('Download failed');
      const blob = await res.blob();
      const safeName = (campaign.label || 'document').replace(/[^a-zA-Z0-9_-]/g, '_');
      triggerBlobDownload(blob, `${safeName}_qr.${format}`);
      toast.success(`Downloaded QR (${format.toUpperCase()})`);
    } catch (err: any) {
      toast.error('Download failed', err?.message);
    }
  };

  const handlePrintSheet = (campaign: QrCampaign) => {
    const imgSrc = stats?.qrCodeDataUrl || campaign.qrCodeDataUrl;
    const url = stats?.scanUrl || campaign.scanUrl;
    const win = window.open('', '_blank', 'width=720,height=900');
    if (!win) {
      toast.warning('Popup blocked', 'Allow popups to open the print-ready QR sheet.');
      return;
    }
    const safeTitle = (campaign.label || 'Document QR').replace(/[<>&"]/g, '');
    const safeUrl = url.replace(/[<>&"]/g, '');
    win.document.write(`<!DOCTYPE html>
<html><head><title>${safeTitle} — Print QR Sheet</title>
<style>
  body { margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Inter, sans-serif; background: #fff; color: #0f172a; }
  .sheet { text-align: center; padding: 48px 40px; border: 2px solid #e2e8f0; border-radius: 28px; max-width: 460px; }
  .brand { font-size: 12px; font-weight: 800; letter-spacing: 0.16em; color: #4f46e5; text-transform: uppercase; margin-bottom: 18px; }
  h1 { font-size: 26px; font-weight: 800; margin: 0 0 8px; }
  p { font-size: 14px; color: #475569; margin: 0 0 28px; }
  .qr-box { display: inline-block; padding: 20px; background: ${campaign.bgColor || '#fff'}; border: 1px solid #cbd5e1; border-radius: 20px; }
  img { width: 280px; height: 280px; display: block; }
  .url { margin-top: 22px; font-family: monospace; font-size: 12px; color: #334155; background: #f8fafc; padding: 10px 14px; border-radius: 10px; border: 1px solid #e2e8f0; word-break: break-all; }
  @media print { .sheet { border-color: #cbd5e1; } }
</style></head>
<body><div class="sheet">
  <div class="brand">PDF OS • Dynamic QR</div>
  <h1>${safeTitle}</h1>
  <p>Point your phone camera at this code to view or download the PDF instantly.</p>
  <div class="qr-box"><img src="${imgSrc}" alt="${safeTitle}" /></div>
  <div class="url">${safeUrl}</div>
</div><script>window.onload = () => setTimeout(() => window.print(), 250);</script></body></html>`);
    win.document.close();
  };

  const handleStampPdf = async () => {
    if (!activeCampaign) return;
    setIsStamping(true);
    try {
      const res = await authFetch(`/documents/${activeCampaign.documentId}/stamp-qr`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token: activeCampaign.token,
          pageMode: stampPageMode,
          corner: stampCorner,
          size: 88,
          caption: stampCaption,
          baseUrl: baseUrlOverride.trim() || undefined,
        }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.message || d.error || 'Could not stamp QR onto PDF');
      }
      const blob = await res.blob();
      const safeName = (activeCampaign.label || 'document').replace(/[^a-zA-Z0-9_-]/g, '_');
      triggerBlobDownload(blob, `${safeName}_with_qr.pdf`);
      toast.success('Stamped PDF downloaded!', 'Your QR code is now embedded inside the PDF.');
      setShowStampPanel(false);
    } catch (err: any) {
      toast.error('Stamping failed', err?.message);
    } finally {
      setIsStamping(false);
    }
  };

  const handleToggleActive = async (campaign: QrCampaign) => {
    try {
      const updated = await apiRequest<QrCampaign>(`/qr/${campaign.token}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isActive: !campaign.isActive }),
      });
      setActiveCampaign(updated);
      setQrCampaigns(qrCampaigns.map((c) => (c.token === updated.token ? updated : c)));
      toast.success(updated.isActive ? 'QR link resumed' : 'QR link paused');
    } catch (err: any) {
      toast.error('Update failed', err?.message);
    }
  };

  const handleSaveMeta = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCampaign) return;
    setIsSavingMeta(true);
    try {
      const updated = await apiRequest<QrCampaign>(`/qr/${activeCampaign.token}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          label: editLabel.trim() || activeCampaign.label,
          expiresAt: editExpiresAt ? new Date(editExpiresAt).toISOString() : null,
          ...(editPassword.trim() ? { password: editPassword.trim() } : {}),
        }),
      });
      setActiveCampaign(updated);
      setQrCampaigns(qrCampaigns.map((c) => (c.token === updated.token ? updated : c)));
      setEditPassword('');
      toast.success('Campaign updated');
    } catch (err: any) {
      toast.error('Update failed', err?.message);
    } finally {
      setIsSavingMeta(false);
    }
  };

  const handleRemovePassword = async () => {
    if (!activeCampaign) return;
    setIsSavingMeta(true);
    try {
      const updated = await apiRequest<QrCampaign>(`/qr/${activeCampaign.token}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ removePassword: true }),
      });
      setActiveCampaign(updated);
      setQrCampaigns(qrCampaigns.map((c) => (c.token === updated.token ? updated : c)));
      toast.success('Password protection removed');
    } catch (err: any) {
      toast.error('Update failed', err?.message);
    } finally {
      setIsSavingMeta(false);
    }
  };

  const handleDelete = async (campaign: QrCampaign) => {
    try {
      await apiRequest(`/qr/${campaign.token}`, { method: 'DELETE' });
      const rest = qrCampaigns.filter((c) => c.token !== campaign.token);
      setQrCampaigns(rest);
      if (activeCampaign?.token === campaign.token) {
        setActiveCampaign(rest[0] || null);
      }
      setConfirmDelete(false);
      toast.success('QR campaign deleted');
    } catch (err: any) {
      toast.error('Delete failed', err?.message);
    }
  };

  // Derived metrics
  const liveContrast = calcContrastRatio(fgColor, bgColor);
  const contrastGood = liveContrast >= 4.5;
  const universalReady = Boolean(healthInfo?.universalQr?.ready);
  const storageMode = healthInfo?.storage?.mode || 'local-disk';
  const totalScansAll = useMemo(() => qrCampaigns.reduce((s, c) => s + (c.scanCount || 0), 0), [qrCampaigns]);
  const liveCount = useMemo(() => qrCampaigns.filter((c) => c.isActive && !c.isExpired).length, [qrCampaigns]);
  const protectedCount = useMemo(() => qrCampaigns.filter((c) => c.hasPassword).length, [qrCampaigns]);

  const filteredCampaigns = useMemo(() => {
    return qrCampaigns.filter((c) => {
      if (campaignFilter === 'live' && (!c.isActive || c.isExpired)) return false;
      if (campaignFilter === 'paused' && c.isActive) return false;
      if (campaignFilter === 'expired' && !c.isExpired) return false;
      if (campaignFilter === 'protected' && !c.hasPassword) return false;
      if (campaignQuery.trim()) {
        const q = campaignQuery.toLowerCase();
        return (
          (c.label || '').toLowerCase().includes(q) ||
          (c.document?.title || '').toLowerCase().includes(q) ||
          c.token.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [qrCampaigns, campaignFilter, campaignQuery]);

  const previewUrl = `${(baseUrlOverride.trim() || publicHint || 'https://pdf-os-backend.onrender.com').replace(/\/$/, '')}/q/preview`;
  const isLocalScanUrl = Boolean(activeCampaign?.scanUrl?.includes('localhost') || activeCampaign?.scanUrl?.includes('127.0.0.1'));

  const totalDeviceScans = (stats?.deviceBreakdown || []).reduce((s, d) => s + d.value, 0);

  return (
    <div className="flex-1 overflow-y-auto p-6 md:p-8 space-y-7 max-w-[1600px] w-full mx-auto">
      {/* HEADER + READINESS BADGE */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="space-y-2">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-500/10 border border-indigo-500/20 text-[11px] font-bold uppercase tracking-wider text-indigo-500 dark:text-indigo-300">
            <Sparkles size={12} /> Dynamic QR Publishing Studio
          </div>
          <h1 className="text-3xl font-extrabold tracking-tight text-foreground">
            PDF to QR Converter
          </h1>
          <p className="text-sm text-muted-foreground max-w-2xl">
            Convert any PDF into a branded, universally scannable QR code with password protection, expiry rules, print sheets, PDF embedding, and live analytics.
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          {healthInfo && (
            <div
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border text-xs font-semibold ${
                universalReady
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-600 dark:text-emerald-300'
                  : 'bg-amber-500/10 border-amber-500/30 text-amber-600 dark:text-amber-300'
              }`}
              title={healthInfo.universalQr?.warning || `Storage: ${storageMode}`}
            >
              <span className={`w-2 h-2 rounded-full ${universalReady ? 'bg-emerald-500 animate-pulse' : 'bg-amber-500'}`} />
              {universalReady ? 'Universal & Permanent Ready' : healthInfo.universalQr?.isPublicUrl ? 'HTTPS Live (Temp Disk)' : 'Local Mode Only'}
            </div>
          )}
          <button
            onClick={() => {
              loadHealth();
              loadCampaigns();
            }}
            className="px-3.5 py-2 rounded-xl border border-border bg-card hover:bg-secondary text-xs font-semibold flex items-center gap-2 text-foreground transition-colors"
          >
            <RefreshCw size={13} className={isLoadingList ? 'animate-spin' : ''} />
            Refresh
          </button>
        </div>
      </div>

      {/* EXECUTIVE KPI STRIP */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Total QR Codes', value: qrCampaigns.length, sub: `${liveCount} active`, icon: QrCode, tone: 'text-indigo-500 bg-indigo-500/10' },
          { label: 'Total Scans', value: totalScansAll, sub: 'All-time tracked', icon: BarChart3, tone: 'text-cyan-500 bg-cyan-500/10' },
          { label: 'Password Protected', value: protectedCount, sub: 'scrypt encrypted', icon: Lock, tone: 'text-purple-500 bg-purple-500/10' },
          { label: 'Cloud Storage', value: storageMode === 'supabase' ? 'Supabase' : storageMode === 'postgres-blob' ? 'Postgres' : 'Local', sub: healthInfo?.storage?.isPersistent ? 'Permanent' : 'Temporary', icon: ShieldCheck, tone: healthInfo?.storage?.isPersistent ? 'text-emerald-500 bg-emerald-500/10' : 'text-amber-500 bg-amber-500/10' },
        ].map((k) => (
          <div key={k.label} className="glass-card rounded-2xl p-4 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-[11px] font-semibold text-muted-foreground">{k.label}</div>
              <div className="text-2xl font-black text-foreground mt-0.5 truncate">{k.value}</div>
              <div className="text-[10.5px] text-muted-foreground mt-0.5">{k.sub}</div>
            </div>
            <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${k.tone}`}>
              <k.icon size={19} />
            </div>
          </div>
        ))}
      </div>

      {/* MAIN TWO-COLUMN STUDIO */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* LEFT: CLEAN 3-STEP QR BUILDER */}
        <form onSubmit={handleGenerate} className="xl:col-span-5 glass-card rounded-2xl overflow-hidden">
          <div className="px-6 py-4 border-b border-border bg-secondary/30 dark:bg-white/[0.02] flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-foreground">Create Dynamic QR Code</h2>
              <p className="text-[11px] text-muted-foreground">Customize style &amp; security before publishing.</p>
            </div>
            <div className="flex p-0.5 rounded-lg bg-background border border-border text-[11px]">
              <button
                type="button"
                onClick={() => setSourceMode('upload')}
                className={`px-2.5 py-1 rounded-md font-bold transition-all ${
                  sourceMode === 'upload' ? 'bg-indigo-600 text-white shadow-sm' : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                Upload
              </button>
              <button
                type="button"
                onClick={() => setSourceMode('existing')}
                className={`px-2.5 py-1 rounded-md font-bold transition-all ${
                  sourceMode === 'existing' ? 'bg-indigo-600 text-white shadow-sm' : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                Saved PDF
              </button>
            </div>
          </div>

          <div className="p-6 space-y-5">
            {/* Step 1: Source */}
            <div className="space-y-2.5">
              <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                <span className="w-5 h-5 rounded-full bg-indigo-500/15 text-indigo-500 flex items-center justify-center text-[10px]">1</span>
                Source PDF
              </div>

              {sourceMode === 'upload' ? (
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDragging(true);
                  }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setIsDragging(false);
                    handleFilePick(e.dataTransfer.files?.[0]);
                  }}
                  className={`rounded-2xl border-2 border-dashed p-5 text-center transition-all ${
                    isDragging
                      ? 'border-indigo-500 bg-indigo-500/10'
                      : selectedFile
                        ? 'border-emerald-500/50 bg-emerald-500/5'
                        : 'border-border hover:border-indigo-400/70 bg-secondary/20 dark:bg-black/20'
                  }`}
                >
                  <input
                    id="qr-pdf-upload"
                    type="file"
                    accept=".pdf,application/pdf"
                    className="hidden"
                    onChange={(e) => handleFilePick(e.target.files?.[0])}
                  />
                  <label htmlFor="qr-pdf-upload" className="cursor-pointer flex items-center gap-3.5 text-left">
                    <div className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${selectedFile ? 'bg-emerald-500/20 text-emerald-500' : 'bg-indigo-500/15 text-indigo-500'}`}>
                      {selectedFile ? <Check size={20} /> : <Upload size={20} />}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-bold text-foreground truncate">
                        {selectedFile ? selectedFile.name : 'Drop PDF here or click to browse'}
                      </div>
                      <div className="text-[11px] text-muted-foreground mt-0.5">
                        {selectedFile ? `${formatBytes(selectedFile.size)} • Ready to publish` : 'PDF up to 50 MB • Saved securely'}
                      </div>
                    </div>
                  </label>
                </div>
              ) : (
                <select
                  value={selectedDocId}
                  onChange={(e) => {
                    setSelectedDocId(e.target.value);
                    const found = documentsList.find((d) => d.id === e.target.value);
                    if (found && !label) setLabel(found.title.replace(/\.pdf$/i, ''));
                  }}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-border bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
                >
                  <option value="">Choose a saved PDF...</option>
                  {documentsList.filter((d) => d.fileExists !== false).map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.title} ({d.fileSize})
                    </option>
                  ))}
                </select>
              )}

              <input
                type="text"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="Campaign name (e.g. Product Brochure Q4)"
                className="w-full px-3.5 py-2.5 rounded-xl border border-border bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
              />
            </div>

            {/* Step 2: Live Brand & Style */}
            <div className="space-y-3 pt-4 border-t border-border">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  <span className="w-5 h-5 rounded-full bg-indigo-500/15 text-indigo-500 flex items-center justify-center text-[10px]">2</span>
                  Brand &amp; Scannability
                </div>
                <span className={`text-[10.5px] font-bold px-2 py-0.5 rounded-full border ${contrastGood ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-600 dark:text-emerald-300' : 'bg-rose-500/10 border-rose-500/30 text-rose-600 dark:text-rose-300'}`}>
                  {liveContrast}:1 {contrastGood ? 'OK' : 'Low!'}
                </span>
              </div>

              <div className="grid grid-cols-12 gap-4 items-center">
                {/* Instant Live QR Preview */}
                <div className="col-span-5 flex flex-col items-center">
                  <div
                    className="p-3 rounded-2xl border border-border shadow-inner transition-colors flex flex-col items-center gap-1.5"
                    style={{ backgroundColor: bgColor }}
                  >
                    <QRCodeSVG
                      value={previewUrl}
                      size={104}
                      fgColor={fgColor}
                      bgColor={bgColor}
                      level={errorLevel}
                      marginSize={2}
                    />
                    <span className="text-[9px] font-bold uppercase tracking-wider truncate max-w-[100px]" style={{ color: fgColor }}>
                      {label.trim() || 'Scan PDF'}
                    </span>
                  </div>
                  <span className="text-[10px] text-muted-foreground mt-1.5 flex items-center gap-1">
                    <Eye size={10} /> Live preview
                  </span>
                </div>

                {/* Color & Error Level controls */}
                <div className="col-span-7 space-y-3">
                  <div>
                    <div className="flex items-center justify-between text-[11px] mb-1">
                      <span className="text-muted-foreground font-medium flex items-center gap-1"><Palette size={11} /> Foreground</span>
                      <span className="font-mono text-[10px] text-muted-foreground uppercase">{fgColor}</span>
                    </div>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {FG_PRESETS.map((c) => (
                        <button
                          type="button"
                          key={c.hex}
                          title={c.name}
                          onClick={() => setFgColor(c.hex)}
                          className={`w-5 h-5 rounded-full border transition-transform ${fgColor === c.hex ? 'scale-125 ring-2 ring-indigo-500 ring-offset-1 ring-offset-card' : 'border-border'}`}
                          style={{ backgroundColor: c.hex }}
                        />
                      ))}
                      <input type="color" value={fgColor} onChange={(e) => setFgColor(e.target.value)} className="w-6 h-5 cursor-pointer bg-transparent border-0" />
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between text-[11px] mb-1">
                      <span className="text-muted-foreground font-medium">Background</span>
                      <span className="font-mono text-[10px] text-muted-foreground uppercase">{bgColor}</span>
                    </div>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {BG_PRESETS.map((c) => (
                        <button
                          type="button"
                          key={c.hex}
                          title={c.name}
                          onClick={() => setBgColor(c.hex)}
                          className={`w-5 h-5 rounded-full border transition-transform ${bgColor === c.hex ? 'scale-125 ring-2 ring-indigo-500 ring-offset-1 ring-offset-card' : 'border-border'}`}
                          style={{ backgroundColor: c.hex }}
                        />
                      ))}
                      <input type="color" value={bgColor} onChange={(e) => setBgColor(e.target.value)} className="w-6 h-5 cursor-pointer bg-transparent border-0" />
                    </div>
                  </div>

                  <div>
                    <span className="text-[11px] text-muted-foreground font-medium block mb-1">Error Correction</span>
                    <div className="grid grid-cols-4 gap-1">
                      {ERROR_LEVELS.map((lvl) => (
                        <button
                          key={lvl.id}
                          type="button"
                          onClick={() => setErrorLevel(lvl.id)}
                          title={`${lvl.pct} recovery — ${lvl.hint}`}
                          className={`py-1 rounded-lg text-[11px] font-bold border transition-colors ${
                            errorLevel === lvl.id ? 'bg-indigo-600 text-white border-indigo-600' : 'border-border text-muted-foreground hover:text-foreground'
                          }`}
                        >
                          {lvl.id}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Step 3: Collapsible Security & Advanced */}
            <div className="pt-4 border-t border-border">
              <button
                type="button"
                onClick={() => setShowAdvanced((s) => !s)}
                className="w-full flex items-center justify-between text-xs font-bold text-muted-foreground hover:text-foreground transition-colors"
              >
                <span className="flex items-center gap-2 uppercase tracking-wider text-[11px]">
                  <span className="w-5 h-5 rounded-full bg-indigo-500/15 text-indigo-500 flex items-center justify-center text-[10px]">3</span>
                  Security &amp; Custom Domain (Optional)
                </span>
                <ChevronDown size={15} className={`transition-transform ${showAdvanced ? 'rotate-180' : ''}`} />
              </button>

              {showAdvanced && (
                <div className="mt-3.5 space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label className="text-[11px] font-semibold text-muted-foreground flex items-center gap-1">
                        <Lock size={11} /> Access Password
                      </label>
                      <input
                        type="password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Optional passcode"
                        className="w-full px-3 py-2 rounded-xl border border-border bg-background text-foreground text-xs"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[11px] font-semibold text-muted-foreground flex items-center gap-1">
                        <Calendar size={11} /> Expiry Date
                      </label>
                      <input
                        type="date"
                        value={expiresAt}
                        onChange={(e) => setExpiresAt(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-border bg-background text-foreground text-xs"
                      />
                    </div>
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold text-muted-foreground flex items-center gap-1">
                      <Globe size={11} /> Custom Public Scan URL
                    </label>
                    <input
                      type="url"
                      value={baseUrlOverride}
                      onChange={(e) => updateBaseOverride(e.target.value)}
                      placeholder={publicHint || 'https://pdf-os-backend.onrender.com'}
                      className="w-full px-3 py-2 rounded-xl border border-border bg-background text-foreground font-mono text-xs"
                    />
                    {lanHint && (
                      <button
                        type="button"
                        onClick={() => updateBaseOverride(lanHint)}
                        className="inline-flex items-center gap-1 text-[11px] text-cyan-500 hover:underline font-medium"
                      >
                        <Wifi size={11} /> Use local Wi-Fi URL: {lanHint}
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={isCreating}
              className="w-full py-3 rounded-xl bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 disabled:opacity-60 text-white font-bold text-sm shadow-lg shadow-indigo-500/25 flex items-center justify-center gap-2 transition-all"
            >
              {isCreating ? <Loader2 size={16} className="animate-spin" /> : <QrCode size={16} />}
              {isCreating ? 'Publishing Dynamic QR...' : 'Generate Dynamic QR Code'}
            </button>
          </div>
        </form>

        {/* RIGHT: TABBED ACTIVE CAMPAIGN VIEWER */}
        <div className="xl:col-span-7">
          {activeCampaign ? (
            <div className="glass-card rounded-2xl overflow-hidden">
              {/* Top Campaign Bar + Sub-tabs */}
              <div className="px-6 pt-5 pb-4 border-b border-border bg-secondary/20 dark:bg-white/[0.02] space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-xl font-extrabold text-foreground truncate">{activeCampaign.label}</h3>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider border ${
                          activeCampaign.isExpired
                            ? 'bg-amber-500/15 text-amber-500 border-amber-500/30'
                            : activeCampaign.isActive
                              ? 'bg-emerald-500/15 text-emerald-500 border-emerald-500/30'
                              : 'bg-slate-500/15 text-slate-400 border-slate-500/30'
                        }`}
                      >
                        {activeCampaign.isExpired ? 'Expired' : activeCampaign.isActive ? 'Live' : 'Paused'}
                      </span>
                      {activeCampaign.hasPassword && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-purple-500/15 text-purple-400 border border-purple-500/30 flex items-center gap-1">
                          <Lock size={9} /> Locked
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground mt-1 flex items-center gap-1.5 truncate">
                      <FileText size={12} /> {activeCampaign.document?.title || 'Linked PDF'}
                      {activeCampaign.document?.pageCount ? ` • ${activeCampaign.document.pageCount} pages` : ''}
                      <span>• {stats?.scanCount ?? activeCampaign.scanCount} scans</span>
                    </p>
                  </div>

                  <button
                    onClick={() => handleToggleActive(activeCampaign)}
                    className={`px-3 py-1.5 rounded-xl border text-xs font-bold flex items-center gap-1.5 shrink-0 transition-colors ${
                      activeCampaign.isActive
                        ? 'border-border bg-card hover:bg-amber-500/10 hover:text-amber-500 text-foreground'
                        : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-500 hover:bg-emerald-500/20'
                    }`}
                  >
                    {activeCampaign.isActive ? <Pause size={13} /> : <Play size={13} />}
                    {activeCampaign.isActive ? 'Pause' : 'Resume'}
                  </button>
                </div>

                {/* Segmented Tabs */}
                <div className="flex gap-1 bg-background/80 p-1 rounded-xl border border-border w-fit text-xs">
                  {([
                    { id: 'overview', label: 'Overview & Export', icon: QrCode },
                    { id: 'analytics', label: 'Scan Analytics', icon: BarChart3 },
                    { id: 'manage', label: 'Settings & Security', icon: Settings2 },
                  ] as const).map((t) => (
                    <button
                      key={t.id}
                      onClick={() => setDetailTab(t.id)}
                      className={`px-3.5 py-1.5 rounded-lg font-bold flex items-center gap-1.5 transition-all ${
                        detailTab === t.id
                          ? 'bg-indigo-600 text-white shadow-sm'
                          : 'text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      <t.icon size={13} /> {t.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* TAB: OVERVIEW & EXPORT */}
              {detailTab === 'overview' && (
                <div className="p-6 space-y-6">
                  <div className="flex flex-col md:flex-row gap-6 items-center md:items-start">
                    {/* Crisp Framed QR Showcase */}
                    <div className="shrink-0 flex flex-col items-center">
                      <div
                        className="p-5 rounded-3xl shadow-xl border border-border ring-1 ring-black/5 dark:ring-white/10"
                        style={{ backgroundColor: activeCampaign.bgColor || '#ffffff' }}
                      >
                        <img
                          src={stats?.qrCodeDataUrl || activeCampaign.qrCodeDataUrl}
                          alt={activeCampaign.label}
                          className="w-52 h-52 object-contain"
                        />
                      </div>
                      <span className="text-[10.5px] font-mono text-muted-foreground mt-2.5">
                        ISO quiet zone 4 • Level {activeCampaign.errorLevel}
                      </span>
                    </div>

                    {/* Right Controls */}
                    <div className="flex-1 min-w-0 w-full space-y-4">
                      <div className="space-y-1.5">
                        <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                          Short Scannable URL
                        </label>
                        <div className="flex items-center gap-2 p-2 rounded-xl border border-border bg-secondary/40 dark:bg-black/30">
                          <input
                            type="text"
                            readOnly
                            value={stats?.scanUrl || activeCampaign.scanUrl}
                            className="flex-1 bg-transparent text-xs font-mono text-foreground focus:outline-none truncate pl-1.5"
                          />
                          <button
                            onClick={() => handleCopyLink(stats?.scanUrl || activeCampaign.scanUrl)}
                            className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold flex items-center gap-1 shrink-0"
                          >
                            {copied ? <Check size={12} /> : <Copy size={12} />}
                            {copied ? 'Copied' : 'Copy'}
                          </button>
                          <a
                            href={stats?.scanUrl || activeCampaign.scanUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="p-1.5 rounded-lg border border-border hover:bg-secondary text-foreground shrink-0"
                            title="Open live viewer"
                          >
                            <ExternalLink size={14} />
                          </a>
                        </div>
                      </div>

                      {isLocalScanUrl && (
                        <div className="text-[11px] rounded-xl px-3.5 py-2.5 bg-amber-500/10 border border-amber-500/25 text-amber-600 dark:text-amber-300 leading-relaxed">
                          <strong>Local URL:</strong> Only accessible on this computer until deployed to your HTTPS backend.
                        </div>
                      )}

                      {/* Export Grid */}
                      <div className="grid grid-cols-2 gap-2.5">
                        <button
                          onClick={() => handleDownloadQr(activeCampaign, 'png')}
                          className="py-2.5 px-3 rounded-xl bg-foreground text-background hover:opacity-90 text-xs font-bold flex items-center justify-center gap-1.5"
                        >
                          <Download size={14} /> PNG (1024px)
                        </button>
                        <button
                          onClick={() => handleDownloadQr(activeCampaign, 'svg')}
                          className="py-2.5 px-3 rounded-xl border border-border bg-card hover:bg-secondary text-foreground text-xs font-bold flex items-center justify-center gap-1.5"
                        >
                          <Download size={14} /> SVG Vector
                        </button>
                        <button
                          onClick={() => setShowStampPanel((s) => !s)}
                          className="py-2.5 px-3 rounded-xl bg-indigo-500/15 border border-indigo-500/30 text-indigo-600 dark:text-indigo-300 hover:bg-indigo-500/25 text-xs font-bold flex items-center justify-center gap-1.5"
                        >
                          <Stamp size={14} /> Embed in PDF
                        </button>
                        <button
                          onClick={() => handlePrintSheet(activeCampaign)}
                          className="py-2.5 px-3 rounded-xl border border-border bg-card hover:bg-secondary text-foreground text-xs font-bold flex items-center justify-center gap-1.5"
                        >
                          <Printer size={14} /> Print QR Sheet
                        </button>
                      </div>

                      <button
                        onClick={() => runVerify(activeCampaign.token)}
                        disabled={verifying}
                        className="w-full py-2.5 px-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 hover:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-xs font-bold flex items-center justify-center gap-1.5 disabled:opacity-50"
                      >
                        {verifying ? <Loader2 size={14} className="animate-spin" /> : <ShieldAlert size={14} />}
                        Run Universal Scan Diagnostics
                      </button>
                    </div>
                  </div>

                  {/* Embed in PDF Drawer */}
                  {showStampPanel && (
                    <div className="p-4 rounded-2xl border border-indigo-500/30 bg-indigo-500/5 space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-indigo-600 dark:text-indigo-300">Stamp QR Directly onto PDF</span>
                        <button onClick={() => setShowStampPanel(false)} className="text-muted-foreground hover:text-foreground">
                          <X size={14} />
                        </button>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                        <div>
                          <label className="text-[10px] font-bold uppercase text-muted-foreground block mb-1">Pages</label>
                          <select value={stampPageMode} onChange={(e) => setStampPageMode(e.target.value as any)} className="w-full px-2.5 py-2 rounded-lg border border-border bg-background text-foreground">
                            <option value="first">First Page</option>
                            <option value="last">Last Page</option>
                            <option value="all">All Pages</option>
                          </select>
                        </div>
                        <div>
                          <label className="text-[10px] font-bold uppercase text-muted-foreground block mb-1">Corner</label>
                          <select value={stampCorner} onChange={(e) => setStampCorner(e.target.value as any)} className="w-full px-2.5 py-2 rounded-lg border border-border bg-background text-foreground">
                            <option value="bottom-right">Bottom Right</option>
                            <option value="bottom-left">Bottom Left</option>
                            <option value="top-right">Top Right</option>
                            <option value="top-left">Top Left</option>
                          </select>
                        </div>
                        <div>
                          <label className="text-[10px] font-bold uppercase text-muted-foreground block mb-1">Caption</label>
                          <input type="text" value={stampCaption} onChange={(e) => setStampCaption(e.target.value)} className="w-full px-2.5 py-2 rounded-lg border border-border bg-background text-foreground" />
                        </div>
                      </div>
                      <button onClick={handleStampPdf} disabled={isStamping} className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-50">
                        {isStamping ? <Loader2 size={13} className="animate-spin" /> : <Download size={13} />}
                        Download PDF with Embedded QR
                      </button>
                    </div>
                  )}

                  {/* Diagnostic Report */}
                  {verifyResult && (
                    <div className={`p-4 rounded-2xl border text-xs space-y-2.5 ${verifyResult.ok ? 'bg-emerald-500/10 border-emerald-500/30' : 'bg-amber-500/10 border-amber-500/30'}`}>
                      <div className="flex items-center justify-between font-bold">
                        <span>{verifyResult.ok ? 'All 6 Universal Scan Checks Passed' : 'Universal Scan Diagnostics'}</span>
                        <span className="font-mono">{verifyResult.checks.contrastRatio}:1 contrast</span>
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-[11px]">
                        {[
                          { label: 'PDF Valid', ok: verifyResult.checks.validPdfHeader },
                          { label: 'Active & Unexpired', ok: verifyResult.checks.isActive && verifyResult.checks.isNotExpired },
                          { label: 'Public Host', ok: verifyResult.checks.isPublicHost },
                          { label: 'HTTPS', ok: verifyResult.checks.isHttps },
                          { label: 'Contrast OK', ok: verifyResult.checks.contrastOk },
                          { label: 'Permanent Store', ok: verifyResult.checks.isPersistent },
                        ].map((chk) => (
                          <div key={chk.label} className="flex items-center gap-1.5">
                            {chk.ok ? <CheckCircle2 size={13} className="text-emerald-500 shrink-0" /> : <AlertTriangle size={13} className="text-amber-500 shrink-0" />}
                            <span>{chk.label}</span>
                          </div>
                        ))}
                      </div>
                      {verifyResult.issues.length > 0 && (
                        <ul className="list-disc pl-4 space-y-1 text-[11px] opacity-90 pt-1">
                          {verifyResult.issues.map((iss, idx) => (
                            <li key={idx}>{iss}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* TAB: ANALYTICS */}
              {detailTab === 'analytics' && (
                <div className="p-6 space-y-6">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="p-3.5 rounded-xl border border-border bg-secondary/30 dark:bg-black/25">
                      <span className="text-[10px] font-bold uppercase text-muted-foreground">Total Scans</span>
                      <div className="text-2xl font-black text-foreground mt-1">{stats?.scanCount ?? activeCampaign.scanCount}</div>
                    </div>
                    <div className="p-3.5 rounded-xl border border-border bg-secondary/30 dark:bg-black/25">
                      <span className="text-[10px] font-bold uppercase text-muted-foreground">Top Device</span>
                      <div className="text-sm font-bold text-foreground mt-2 flex items-center gap-1 truncate">
                        <Smartphone size={14} className="text-cyan-400 shrink-0" />
                        {stats?.deviceBreakdown?.[0]?.name || '—'}
                      </div>
                    </div>
                    <div className="p-3.5 rounded-xl border border-border bg-secondary/30 dark:bg-black/25">
                      <span className="text-[10px] font-bold uppercase text-muted-foreground">Top Browser</span>
                      <div className="text-sm font-bold text-foreground mt-2 truncate">
                        {stats?.browserBreakdown?.[0]?.name || '—'}
                      </div>
                    </div>
                    <div className="p-3.5 rounded-xl border border-border bg-secondary/30 dark:bg-black/25">
                      <span className="text-[10px] font-bold uppercase text-muted-foreground">Security</span>
                      <div className="text-sm font-bold text-foreground mt-2 flex items-center gap-1">
                        <ShieldCheck size={14} className={activeCampaign.hasPassword ? 'text-purple-400' : 'text-emerald-400'} />
                        {activeCampaign.hasPassword ? 'Password' : 'Public'}
                      </div>
                    </div>
                  </div>

                  {/* Chart */}
                  <div className="h-52 w-full">
                    <div className="text-xs font-bold text-muted-foreground mb-2">Daily Scan Trend</div>
                    {stats?.dailySeries && stats.dailySeries.length > 0 ? (
                      <ResponsiveContainer width="100%" height="100%">
                        <AreaChart data={stats.dailySeries}>
                          <defs>
                            <linearGradient id="qrScanFill" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="5%" stopColor="#6366f1" stopOpacity={0.35} />
                              <stop offset="95%" stopColor="#6366f1" stopOpacity={0} />
                            </linearGradient>
                          </defs>
                          <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.15)" />
                          <XAxis dataKey="date" stroke="#94a3b8" fontSize={11} />
                          <YAxis allowDecimals={false} stroke="#94a3b8" fontSize={11} />
                          <Tooltip
                            contentStyle={{
                              backgroundColor: '#0f172a',
                              border: '1px solid rgba(255,255,255,0.1)',
                              borderRadius: 10,
                              fontSize: 12,
                              color: '#fff',
                            }}
                          />
                          <Area type="monotone" dataKey="scans" stroke="#6366f1" strokeWidth={2.5} fill="url(#qrScanFill)" />
                        </AreaChart>
                      </ResponsiveContainer>
                    ) : (
                      <div className="h-full rounded-2xl border border-dashed border-border flex items-center justify-center text-xs text-muted-foreground px-4 text-center">
                        No scans recorded yet — scan the QR code with your phone camera to see live analytics.
                      </div>
                    )}
                  </div>

                  {/* Device Breakdown Bars */}
                  {totalDeviceScans > 0 && (
                    <div className="space-y-2.5">
                      <div className="text-xs font-bold text-muted-foreground">Device Breakdown</div>
                      <div className="space-y-2">
                        {stats?.deviceBreakdown.map((d) => {
                          const pct = Math.round((d.value / totalDeviceScans) * 100);
                          return (
                            <div key={d.name} className="space-y-1">
                              <div className="flex justify-between text-xs">
                                <span className="font-semibold text-foreground">{d.name}</span>
                                <span className="text-muted-foreground">{d.value} ({pct}%)</span>
                              </div>
                              <div className="h-2 rounded-full bg-secondary overflow-hidden">
                                <div className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-cyan-500" style={{ width: `${pct}%` }} />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Recent Scans Table */}
                  {stats?.scans && stats.scans.length > 0 && (
                    <div className="overflow-x-auto rounded-xl border border-border">
                      <table className="w-full text-xs">
                        <thead className="bg-secondary/50 dark:bg-white/5 text-muted-foreground uppercase text-[10px] tracking-wider">
                          <tr>
                            <th className="text-left px-3 py-2.5">Time</th>
                            <th className="text-left px-3 py-2.5">Device</th>
                            <th className="text-left px-3 py-2.5">Browser / OS</th>
                            <th className="text-left px-3 py-2.5">Location</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border">
                          {stats.scans.slice(0, 8).map((s) => (
                            <tr key={s.id} className="text-foreground/90">
                              <td className="px-3 py-2 whitespace-nowrap">{new Date(s.scannedAt).toLocaleString()}</td>
                              <td className="px-3 py-2">{s.device}</td>
                              <td className="px-3 py-2">{s.browser} • {s.os}</td>
                              <td className="px-3 py-2">{s.location}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              {/* TAB: MANAGE & SECURITY */}
              {detailTab === 'manage' && (
                <form onSubmit={handleSaveMeta} className="p-6 space-y-5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold text-muted-foreground">Campaign Label</label>
                      <input
                        type="text"
                        value={editLabel}
                        onChange={(e) => setEditLabel(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-xl border border-border bg-background text-foreground text-sm"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold text-muted-foreground">Expiry Date</label>
                      <input
                        type="date"
                        value={editExpiresAt}
                        onChange={(e) => setEditExpiresAt(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-xl border border-border bg-background text-foreground text-sm"
                      />
                    </div>
                  </div>

                  <div className="p-4 rounded-2xl border border-border bg-secondary/25 dark:bg-black/25 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-foreground flex items-center gap-1.5">
                        {activeCampaign.hasPassword ? <Lock size={14} className="text-purple-400" /> : <Unlock size={14} className="text-muted-foreground" />}
                        {activeCampaign.hasPassword ? 'Link is Password Protected' : 'Link is Public (No Password)'}
                      </span>
                      {activeCampaign.hasPassword && (
                        <button
                          type="button"
                          onClick={handleRemovePassword}
                          disabled={isSavingMeta}
                          className="text-[11px] font-bold text-rose-500 hover:underline"
                        >
                          Remove password
                        </button>
                      )}
                    </div>
                    <input
                      type="password"
                      value={editPassword}
                      onChange={(e) => setEditPassword(e.target.value)}
                      placeholder={activeCampaign.hasPassword ? 'Enter new password to replace...' : 'Set an access password...'}
                      className="w-full px-3.5 py-2 rounded-xl border border-border bg-background text-foreground text-xs"
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-border">
                    {!confirmDelete ? (
                      <button
                        type="button"
                        onClick={() => setConfirmDelete(true)}
                        className="px-4 py-2 rounded-xl border border-rose-500/30 text-rose-500 hover:bg-rose-500/10 text-xs font-bold flex items-center gap-1.5"
                      >
                        <Trash2 size={13} /> Delete Campaign
                      </button>
                    ) : (
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold text-rose-500">Delete permanently?</span>
                        <button type="button" onClick={() => handleDelete(activeCampaign)} className="px-3 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-bold">
                          Yes, Delete
                        </button>
                        <button type="button" onClick={() => setConfirmDelete(false)} className="px-3 py-1.5 rounded-lg bg-secondary text-foreground text-xs font-semibold">
                          Cancel
                        </button>
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={isSavingMeta}
                      className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5"
                    >
                      {isSavingMeta && <Loader2 size={13} className="animate-spin" />}
                      Save Changes
                    </button>
                  </div>
                </form>
              )}
            </div>
          ) : (
            <div className="glass-card rounded-2xl p-12 flex flex-col items-center justify-center text-center min-h-[440px]">
              <div className="w-20 h-20 rounded-3xl bg-gradient-to-br from-indigo-500/15 to-cyan-500/15 border border-indigo-500/20 flex items-center justify-center text-indigo-400 mb-5">
                <QrCode size={38} />
              </div>
              <h3 className="text-xl font-extrabold text-foreground mb-2">Your first QR code is one upload away</h3>
              <p className="text-sm text-muted-foreground max-w-sm leading-relaxed">
                Upload a PDF on the left, customize its colors and security, and click <strong className="text-foreground">Generate Dynamic QR Code</strong> to preview, print, stamp, and track scans in real time.
              </p>
            </div>
          )}
        </div>
      </div>

      {/* SAVED CAMPAIGNS DIRECTORY WITH SEARCH & FILTER */}
      {qrCampaigns.length > 0 && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <h2 className="text-lg font-extrabold text-foreground">
              Saved QR Campaigns <span className="text-muted-foreground font-semibold text-sm">({filteredCampaigns.length})</span>
            </h2>
            <div className="flex items-center gap-2 flex-wrap">
              <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl border border-border bg-card text-xs">
                <Search size={13} className="text-muted-foreground" />
                <input
                  type="text"
                  value={campaignQuery}
                  onChange={(e) => setCampaignQuery(e.target.value)}
                  placeholder="Filter campaigns..."
                  className="bg-transparent focus:outline-none text-foreground w-40"
                />
              </div>
              <div className="flex gap-1 bg-secondary/60 dark:bg-white/5 p-0.5 rounded-xl border border-border text-[11px]">
                {(['all', 'live', 'paused', 'protected', 'expired'] as const).map((f) => (
                  <button
                    key={f}
                    onClick={() => setCampaignFilter(f)}
                    className={`px-2.5 py-1 rounded-lg font-bold capitalize transition-all ${
                      campaignFilter === f ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {f}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {filteredCampaigns.map((c) => {
              const selected = activeCampaign?.token === c.token;
              return (
                <button
                  key={c.id}
                  onClick={() => {
                    setActiveCampaign(c);
                    setDetailTab('overview');
                  }}
                  className={`text-left p-4 rounded-2xl border transition-all flex items-center gap-3.5 group ${
                    selected
                      ? 'border-indigo-500 bg-indigo-500/10 shadow-lg shadow-indigo-500/10'
                      : 'border-border bg-card hover:border-indigo-400/50 hover:-translate-y-0.5'
                  }`}
                >
                  <div className="w-14 h-14 rounded-xl bg-white p-1.5 shrink-0 border border-slate-200 shadow-sm">
                    <img src={c.qrCodeDataUrl} alt={c.label} className="w-full h-full object-contain" />
                  </div>
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="font-bold text-sm text-foreground truncate">{c.label}</p>
                    <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                      <span className={`w-1.5 h-1.5 rounded-full ${c.isExpired ? 'bg-amber-500' : c.isActive ? 'bg-emerald-500' : 'bg-slate-400'}`} />
                      <span>{c.isExpired ? 'Expired' : c.isActive ? 'Live' : 'Paused'}</span>
                      <span>•</span>
                      <span className="font-semibold text-foreground/80">{c.scanCount} scan{c.scanCount === 1 ? '' : 's'}</span>
                    </div>
                    {c.hasPassword && (
                      <span className="inline-flex items-center gap-1 text-[10px] text-purple-400 font-semibold">
                        <Lock size={9} /> Protected
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
