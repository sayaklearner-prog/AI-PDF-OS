'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { useEditorStore, QrCampaign } from '../../store/editorStore';
import { getApiUrl, apiRequest, copyToClipboard, triggerBlobDownload, formatBytes } from '../../lib/api';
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

const FG_PRESETS = ['#0f172a', '#312e81', '#1e40af', '#065f46', '#7c2d12', '#581c87'];
const BG_PRESETS = ['#ffffff', '#f8fafc', '#eef2ff', '#ecfdf5', '#fef9c3'];

export default function QrStudio({ onRefreshDocs }: { onRefreshDocs?: () => void }) {
  const { documentsList, qrCampaigns, setQrCampaigns } = useEditorStore();

  const [sourceMode, setSourceMode] = useState<'upload' | 'existing'>('upload');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [selectedDocId, setSelectedDocId] = useState('');
  const [isDragging, setIsDragging] = useState(false);

  const [label, setLabel] = useState('');
  const [fgColor, setFgColor] = useState('#0f172a');
  const [bgColor, setBgColor] = useState('#ffffff');
  const [errorLevel, setErrorLevel] = useState<'L' | 'M' | 'Q' | 'H'>('M');
  const [expiresAt, setExpiresAt] = useState('');
  const [password, setPassword] = useState('');
  const [baseUrlOverride, setBaseUrlOverride] = useState('');
  const [lanHint, setLanHint] = useState<string | null>(null);
  const [publicHint, setPublicHint] = useState<string | null>(null);
  const [healthInfo, setHealthInfo] = useState<any>(null);
  const [verifyResult, setVerifyResult] = useState<VerifyResult | null>(null);
  const [verifying, setVerifying] = useState(false);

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

  const [isCreating, setIsCreating] = useState(false);
  const [isLoadingList, setIsLoadingList] = useState(false);
  const [activeCampaign, setActiveCampaign] = useState<QrCampaign | null>(null);
  const [stats, setStats] = useState<StatsResponse | null>(null);
  const [copied, setCopied] = useState(false);

  // Stamp PDF modal/drawer options
  const [showStampPanel, setShowStampPanel] = useState(false);
  const [stampPageMode, setStampPageMode] = useState<'first' | 'last' | 'all'>('first');
  const [stampCorner, setStampCorner] = useState<'bottom-right' | 'bottom-left' | 'top-right' | 'top-left'>('bottom-right');
  const [stampCaption, setStampCaption] = useState('Scan to view live PDF');
  const [isStamping, setIsStamping] = useState(false);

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
    if (!activeCampaign?.token) {
      setStats(null);
      return;
    }
    loadStats(activeCampaign.token);
    const id = setInterval(() => loadStats(activeCampaign.token), 5000);
    return () => clearInterval(id);
  }, [activeCampaign?.token, loadStats]);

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
      setQrCampaigns([created, ...qrCampaigns.filter((c) => c.token !== created.token)]);
      setSelectedFile(null);
      setPassword('');
      toast.success('Dynamic QR code created!', 'Scan it with your phone or download PNG / SVG.');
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
      const res = await fetch(`${getApiUrl()}/qr/${campaign.token}/image?${qs.toString()}`);
      if (!res.ok) throw new Error('Download failed');
      const blob = await res.blob();
      const safeName = (campaign.label || 'document').replace(/[^a-zA-Z0-9_-]/g, '_');
      triggerBlobDownload(blob, `${safeName}_qr.${format}`);
      toast.success(`Downloaded QR (${format.toUpperCase()})`);
    } catch (err: any) {
      toast.error('Download failed', err?.message);
    }
  };

  const handleStampPdf = async () => {
    if (!activeCampaign) return;
    setIsStamping(true);
    try {
      const res = await fetch(`${getApiUrl()}/documents/${activeCampaign.documentId}/stamp-qr`, {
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

  const handleDelete = async (campaign: QrCampaign) => {
    try {
      await apiRequest(`/qr/${campaign.token}`, { method: 'DELETE' });
      const rest = qrCampaigns.filter((c) => c.token !== campaign.token);
      setQrCampaigns(rest);
      if (activeCampaign?.token === campaign.token) {
        setActiveCampaign(rest[0] || null);
      }
      toast.success('QR campaign deleted');
    } catch (err: any) {
      toast.error('Delete failed', err?.message);
    }
  };

  const liveContrast = calcContrastRatio(fgColor, bgColor);
  const contrastGood = liveContrast >= 4.5;
  const isLocalScanUrl = Boolean(activeCampaign?.scanUrl?.includes('localhost') || activeCampaign?.scanUrl?.includes('127.0.0.1'));
  const universalReady = Boolean(healthInfo?.universalQr?.ready);
  const storageMode = healthInfo?.storage?.mode || 'local-disk';

  return (
    <div className="flex-1 overflow-y-auto p-6 md:p-8 space-y-8">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-500/10 border border-indigo-500/20 text-xs font-semibold text-indigo-500 dark:text-indigo-300 mb-3">
            <QrCode size={13} /> Dynamic PDF-to-QR Studio
          </div>
          <h1 className="text-3xl font-extrabold tracking-tight text-foreground">
            PDF to QR Converter
          </h1>
          <p className="text-sm text-muted-foreground mt-1 max-w-2xl">
            Turn any PDF into a scannable, branded QR code with optional password protection, expiry dates, PNG/SVG export, PDF stamping, and live scan analytics.
          </p>
        </div>
        <button
          onClick={loadCampaigns}
          className="px-3.5 py-2 rounded-xl border border-border bg-card hover:bg-secondary text-xs font-semibold flex items-center gap-2 text-foreground transition-colors"
        >
          <RefreshCw size={14} className={isLoadingList ? 'animate-spin' : ''} />
          Refresh Campaigns
        </button>
      </div>

      {/* Universal Scannability Readiness Banner */}
      {healthInfo && (
        <div
          className={`rounded-2xl border px-5 py-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 ${
            universalReady
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-200'
              : healthInfo.universalQr?.isPublicUrl
                ? 'bg-amber-500/10 border-amber-500/30 text-amber-800 dark:text-amber-200'
                : 'bg-rose-500/10 border-rose-500/30 text-rose-800 dark:text-rose-200'
          }`}
        >
          <div className="flex items-start gap-3">
            {universalReady ? (
              <CheckCircle2 size={20} className="text-emerald-500 shrink-0 mt-0.5" />
            ) : (
              <AlertTriangle size={20} className="shrink-0 mt-0.5 text-amber-500" />
            )}
            <div className="space-y-0.5">
              <div className="text-xs font-extrabold uppercase tracking-wider">
                {universalReady
                  ? 'Universal & Permanent QR Ready'
                  : healthInfo.universalQr?.isPublicUrl
                    ? 'Public HTTPS Live — Add Permanent Storage for Forever Links'
                    : 'Local Mode — Not Scannable Outside This Device Yet'}
              </div>
              <p className="text-xs opacity-90 leading-relaxed">
                {healthInfo.universalQr?.warning ||
                  `Encoding short HTTPS URLs (${healthInfo.publicApiUrl}/q/...) backed by ${storageMode} with ISO 4-module quiet zones.`}
              </p>
            </div>
          </div>
          <span className="shrink-0 px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider bg-black/10 dark:bg-white/10">
            Storage: {storageMode}
          </span>
        </div>
      )}

      {/* Main Split: Generator + Live Preview/Analytics */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* LEFT: Generator Form */}
        <form
          onSubmit={handleGenerate}
          className="xl:col-span-5 glass-card rounded-2xl p-6 space-y-5"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-foreground">Create New QR Code</h2>
            <div className="flex p-0.5 rounded-lg bg-secondary/80 dark:bg-white/5 border border-border text-xs">
              <button
                type="button"
                onClick={() => setSourceMode('upload')}
                className={`px-3 py-1 rounded-md font-semibold transition-all ${
                  sourceMode === 'upload' ? 'bg-indigo-600 text-white' : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                Upload PDF
              </button>
              <button
                type="button"
                onClick={() => setSourceMode('existing')}
                className={`px-3 py-1 rounded-md font-semibold transition-all ${
                  sourceMode === 'existing' ? 'bg-indigo-600 text-white' : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                Saved Docs
              </button>
            </div>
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
              className={`rounded-2xl border-2 border-dashed p-6 text-center transition-all ${
                isDragging
                  ? 'border-indigo-500 bg-indigo-500/10'
                  : selectedFile
                    ? 'border-emerald-500/50 bg-emerald-500/5'
                    : 'border-border hover:border-indigo-400/60 bg-secondary/30 dark:bg-black/20'
              }`}
            >
              <input
                id="qr-pdf-upload"
                type="file"
                accept=".pdf,application/pdf"
                className="hidden"
                onChange={(e) => handleFilePick(e.target.files?.[0])}
              />
              <label htmlFor="qr-pdf-upload" className="cursor-pointer flex flex-col items-center gap-2.5">
                <div className={`w-12 h-12 rounded-2xl flex items-center justify-center ${selectedFile ? 'bg-emerald-500/20 text-emerald-500' : 'bg-indigo-500/15 text-indigo-500'}`}>
                  {selectedFile ? <Check size={22} /> : <Upload size={22} />}
                </div>
                {selectedFile ? (
                  <>
                    <span className="text-sm font-bold text-foreground break-all">{selectedFile.name}</span>
                    <span className="text-xs text-muted-foreground">{formatBytes(selectedFile.size)} • Click to replace</span>
                  </>
                ) : (
                  <>
                    <span className="text-sm font-bold text-foreground">Drop a PDF here or click to browse</span>
                    <span className="text-xs text-muted-foreground">Supports any PDF up to 50 MB</span>
                  </>
                )}
              </label>
            </div>
          ) : (
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-muted-foreground">Choose Workspace Document</label>
              <select
                value={selectedDocId}
                onChange={(e) => {
                  setSelectedDocId(e.target.value);
                  const found = documentsList.find((d) => d.id === e.target.value);
                  if (found && !label) setLabel(found.title.replace(/\.pdf$/i, ''));
                }}
                className="w-full px-3.5 py-2.5 rounded-xl border border-border bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
              >
                <option value="">Select a PDF...</option>
                {documentsList.filter((d) => d.fileExists !== false).map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.title} ({d.fileSize})
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Label */}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-muted-foreground">Campaign Label</label>
            <input
              type="text"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="e.g. Client Proposal 2026"
              className="w-full px-3.5 py-2.5 rounded-xl border border-border bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
            />
          </div>

          {/* Style Controls */}
          <div className="rounded-xl border border-border p-4 space-y-3.5 bg-secondary/20 dark:bg-black/20">
            <div className="flex items-center gap-1.5 text-xs font-bold text-foreground uppercase tracking-wider">
              <Palette size={13} className="text-indigo-400" /> Appearance & Error Correction
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <span className="text-[11px] font-medium text-muted-foreground">QR Color</span>
                <div className="flex items-center gap-1.5 flex-wrap">
                  {FG_PRESETS.map((c) => (
                    <button
                      type="button"
                      key={c}
                      onClick={() => setFgColor(c)}
                      className={`w-5 h-5 rounded-full border transition-transform ${fgColor === c ? 'scale-125 ring-2 ring-indigo-500' : 'border-border'}`}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                  <input
                    type="color"
                    value={fgColor}
                    onChange={(e) => setFgColor(e.target.value)}
                    className="w-6 h-5 rounded cursor-pointer border-0 bg-transparent"
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <span className="text-[11px] font-medium text-muted-foreground">Background</span>
                <div className="flex items-center gap-1.5 flex-wrap">
                  {BG_PRESETS.map((c) => (
                    <button
                      type="button"
                      key={c}
                      onClick={() => setBgColor(c)}
                      className={`w-5 h-5 rounded-full border transition-transform ${bgColor === c ? 'scale-125 ring-2 ring-indigo-500' : 'border-border'}`}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                  <input
                    type="color"
                    value={bgColor}
                    onChange={(e) => setBgColor(e.target.value)}
                    className="w-6 h-5 rounded cursor-pointer border-0 bg-transparent"
                  />
                </div>
              </div>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium text-muted-foreground">Error Correction</span>
              <div className="flex gap-1">
                {(['L', 'M', 'Q', 'H'] as const).map((lvl) => (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => setErrorLevel(lvl)}
                    className={`px-2.5 py-1 rounded-md text-xs font-bold border transition-colors ${
                      errorLevel === lvl
                        ? 'bg-indigo-600 text-white border-indigo-600'
                        : 'border-border text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {lvl}
                  </button>
                ))}
              </div>
            </div>
            <div className={`flex items-center justify-between text-[11px] px-2.5 py-1.5 rounded-lg border ${contrastGood ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-600 dark:text-emerald-300' : 'bg-rose-500/10 border-rose-500/30 text-rose-600 dark:text-rose-300'}`}>
              <span className="font-semibold">
                {contrastGood ? 'Scan Contrast OK' : 'Low Contrast — Hard to Scan!'}
              </span>
              <span className="font-mono font-bold">{liveContrast}:1 • Quiet zone 4</span>
            </div>
          </div>

          {/* Security & Expiry */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-muted-foreground flex items-center gap-1">
                <Lock size={12} /> Password (optional)
              </label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Protect link..."
                className="w-full px-3 py-2 rounded-xl border border-border bg-background text-foreground text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-muted-foreground flex items-center gap-1">
                <Calendar size={12} /> Expires On (optional)
              </label>
              <input
                type="date"
                value={expiresAt}
                onChange={(e) => setExpiresAt(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-border bg-background text-foreground text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
              />
            </div>
          </div>

          {/* Scan Host URL Override for phone testing */}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-muted-foreground flex items-center gap-1">
              <Globe size={12} /> Public Scan URL (optional)
            </label>
            <input
              type="url"
              value={baseUrlOverride}
              onChange={(e) => updateBaseOverride(e.target.value)}
              placeholder={publicHint || 'https://your-backend.onrender.com'}
              className="w-full px-3 py-2 rounded-xl border border-border bg-background text-foreground font-mono text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
            />
            {lanHint && (
              <button
                type="button"
                onClick={() => updateBaseOverride(lanHint)}
                className="inline-flex items-center gap-1 text-[11px] text-cyan-500 hover:underline font-medium"
              >
                <Wifi size={11} /> Use Wi-Fi IP for phone scanning: {lanHint}
              </button>
            )}
          </div>

          <button
            type="submit"
            disabled={isCreating}
            className="w-full py-3 rounded-xl bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 disabled:opacity-60 text-white font-bold text-sm shadow-lg shadow-indigo-500/25 flex items-center justify-center gap-2 transition-all"
          >
            {isCreating ? <Loader2 size={16} className="animate-spin" /> : <QrCode size={16} />}
            {isCreating ? 'Generating QR Code...' : 'Generate Dynamic QR Code'}
          </button>
        </form>

        {/* RIGHT: Live Preview & Analytics */}
        <div className="xl:col-span-7 space-y-6">
          {activeCampaign ? (
            <div className="glass-card rounded-2xl p-6 space-y-6">
              <div className="flex flex-col md:flex-row gap-6 items-center md:items-start">
                {/* QR Image Card */}
                <div className="shrink-0 flex flex-col items-center gap-3">
                  <div
                    className="p-4 rounded-2xl shadow-xl border border-border"
                    style={{ backgroundColor: activeCampaign.bgColor || '#ffffff' }}
                  >
                    <img
                      src={stats?.qrCodeDataUrl || activeCampaign.qrCodeDataUrl}
                      alt={activeCampaign.label}
                      className="w-48 h-48 object-contain"
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider border ${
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
                      <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-indigo-500/15 text-indigo-400 border border-indigo-500/30 flex items-center gap-1">
                        <Lock size={10} /> Protected
                      </span>
                    )}
                  </div>
                </div>

                {/* Details + Actions */}
                <div className="flex-1 min-w-0 space-y-4 w-full">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="text-xl font-bold text-foreground truncate">{activeCampaign.label}</h3>
                      <p className="text-xs text-muted-foreground mt-0.5 flex items-center gap-1.5">
                        <FileText size={12} /> {activeCampaign.document?.title || 'Linked PDF'}
                        {activeCampaign.document?.pageCount ? ` • ${activeCampaign.document.pageCount} pages` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        onClick={() => handleToggleActive(activeCampaign)}
                        className="p-2 rounded-lg border border-border hover:bg-secondary text-muted-foreground hover:text-foreground transition-colors"
                        title={activeCampaign.isActive ? 'Pause link' : 'Resume link'}
                      >
                        {activeCampaign.isActive ? <Pause size={15} /> : <Play size={15} />}
                      </button>
                      <button
                        onClick={() => handleDelete(activeCampaign)}
                        className="p-2 rounded-lg border border-border hover:bg-red-500/10 text-muted-foreground hover:text-red-500 transition-colors"
                        title="Delete QR campaign"
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>

                  {/* Short Scan URL Box */}
                  <div className="flex items-center gap-2 p-2.5 rounded-xl border border-border bg-secondary/40 dark:bg-black/30">
                    <input
                      type="text"
                      readOnly
                      value={stats?.scanUrl || activeCampaign.scanUrl}
                      className="flex-1 bg-transparent text-xs font-mono text-foreground focus:outline-none truncate"
                    />
                    <button
                      onClick={() => handleCopyLink(stats?.scanUrl || activeCampaign.scanUrl)}
                      className="px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold flex items-center gap-1 shrink-0"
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

                  {isLocalScanUrl && (
                    <div className="text-[11px] rounded-lg px-3 py-2 bg-amber-500/10 border border-amber-500/25 text-amber-600 dark:text-amber-300 leading-relaxed">
                      <strong>Tip for phone scanning:</strong> This link points to <code>localhost</code>, which only works on this computer. On Render/production it uses your HTTPS domain automatically—or click your Wi-Fi IP hint on the left to test from a phone on the same network.
                    </div>
                  )}

                  {/* Action Buttons */}
                  <div className="flex flex-wrap gap-2">
                    <button
                      onClick={() => handleDownloadQr(activeCampaign, 'png')}
                      className="px-3.5 py-2 rounded-xl bg-foreground text-background hover:opacity-90 text-xs font-bold flex items-center gap-1.5"
                    >
                      <Download size={14} /> PNG (1024px)
                    </button>
                    <button
                      onClick={() => handleDownloadQr(activeCampaign, 'svg')}
                      className="px-3.5 py-2 rounded-xl border border-border bg-card hover:bg-secondary text-foreground text-xs font-bold flex items-center gap-1.5"
                    >
                      <Download size={14} /> SVG Vector
                    </button>
                    <button
                      onClick={() => setShowStampPanel((s) => !s)}
                      className="px-3.5 py-2 rounded-xl bg-indigo-500/15 border border-indigo-500/30 text-indigo-600 dark:text-indigo-300 hover:bg-indigo-500/25 text-xs font-bold flex items-center gap-1.5"
                    >
                      <Stamp size={14} /> Embed QR into PDF
                    </button>
                    <button
                      onClick={() => runVerify(activeCampaign.token)}
                      disabled={verifying}
                      className="px-3.5 py-2 rounded-xl border border-border bg-card hover:bg-secondary text-foreground text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"
                    >
                      {verifying ? <Loader2 size={14} className="animate-spin" /> : <ShieldAlert size={14} className="text-emerald-500" />}
                      Verify Universal Scan
                    </button>
                  </div>

                  {/* Live Universal Verification Report */}
                  {verifyResult && (
                    <div className={`p-4 rounded-xl border text-xs space-y-2.5 ${verifyResult.ok ? 'bg-emerald-500/10 border-emerald-500/30' : 'bg-amber-500/10 border-amber-500/30'}`}>
                      <div className="flex items-center justify-between font-bold">
                        <span>{verifyResult.ok ? 'All Universal Scan Checks Passed' : 'Universal Scan Report'}</span>
                        <span className="font-mono">{verifyResult.checks.contrastRatio}:1 contrast</span>
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 text-[11px]">
                        {[
                          { label: 'PDF Valid', ok: verifyResult.checks.validPdfHeader },
                          { label: 'Active Link', ok: verifyResult.checks.isActive && verifyResult.checks.isNotExpired },
                          { label: 'Public Host', ok: verifyResult.checks.isPublicHost },
                          { label: 'HTTPS', ok: verifyResult.checks.isHttps },
                          { label: 'Contrast OK', ok: verifyResult.checks.contrastOk },
                          { label: 'Permanent Store', ok: verifyResult.checks.isPersistent },
                        ].map((chk) => (
                          <div key={chk.label} className="flex items-center gap-1.5">
                            {chk.ok ? <CheckCircle2 size={12} className="text-emerald-500 shrink-0" /> : <AlertTriangle size={12} className="text-amber-500 shrink-0" />}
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

                  {/* Inline Stamp QR onto PDF panel */}
                  {showStampPanel && (
                    <div className="p-4 rounded-xl border border-indigo-500/30 bg-indigo-500/5 space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                        <div>
                          <label className="text-[10px] font-bold uppercase text-muted-foreground block mb-1">Pages</label>
                          <select
                            value={stampPageMode}
                            onChange={(e) => setStampPageMode(e.target.value as any)}
                            className="w-full px-2.5 py-1.5 rounded-lg border border-border bg-background text-foreground"
                          >
                            <option value="first">First Page</option>
                            <option value="last">Last Page</option>
                            <option value="all">All Pages</option>
                          </select>
                        </div>
                        <div>
                          <label className="text-[10px] font-bold uppercase text-muted-foreground block mb-1">Corner</label>
                          <select
                            value={stampCorner}
                            onChange={(e) => setStampCorner(e.target.value as any)}
                            className="w-full px-2.5 py-1.5 rounded-lg border border-border bg-background text-foreground"
                          >
                            <option value="bottom-right">Bottom Right</option>
                            <option value="bottom-left">Bottom Left</option>
                            <option value="top-right">Top Right</option>
                            <option value="top-left">Top Left</option>
                          </select>
                        </div>
                        <div>
                          <label className="text-[10px] font-bold uppercase text-muted-foreground block mb-1">Caption</label>
                          <input
                            type="text"
                            value={stampCaption}
                            onChange={(e) => setStampCaption(e.target.value)}
                            className="w-full px-2.5 py-1.5 rounded-lg border border-border bg-background text-foreground"
                          />
                        </div>
                      </div>
                      <button
                        onClick={handleStampPdf}
                        disabled={isStamping}
                        className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"
                      >
                        {isStamping ? <Loader2 size={13} className="animate-spin" /> : <Download size={13} />}
                        Download PDF with Embedded QR
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* Real Analytics Row */}
              <div className="pt-5 border-t border-border space-y-5">
                <div className="grid grid-cols-3 gap-3">
                  <div className="p-3.5 rounded-xl border border-border bg-secondary/30 dark:bg-black/25">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Total Scans</span>
                    <div className="text-2xl font-black text-foreground mt-1">
                      {stats?.scanCount ?? activeCampaign.scanCount}
                    </div>
                  </div>
                  <div className="p-3.5 rounded-xl border border-border bg-secondary/30 dark:bg-black/25">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Top Device</span>
                    <div className="text-lg font-bold text-foreground mt-1.5 flex items-center gap-1.5 truncate">
                      <Smartphone size={16} className="text-cyan-400 shrink-0" />
                      {stats?.deviceBreakdown?.[0]?.name || '—'}
                    </div>
                  </div>
                  <div className="p-3.5 rounded-xl border border-border bg-secondary/30 dark:bg-black/25">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Security</span>
                    <div className="text-sm font-bold text-foreground mt-2 flex items-center gap-1.5">
                      <ShieldCheck size={15} className={activeCampaign.hasPassword ? 'text-indigo-400' : 'text-emerald-400'} />
                      {activeCampaign.hasPassword ? 'Password' : 'Public Link'}
                    </div>
                  </div>
                </div>

                {/* Scan Trend Chart */}
                <div className="h-44 w-full">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground mb-2">
                    <BarChart3 size={13} className="text-indigo-400" /> Live Scan Activity
                  </div>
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
                    <div className="h-full rounded-xl border border-dashed border-border flex items-center justify-center text-xs text-muted-foreground">
                      No scans yet — open the link or scan with your phone camera to see live stats.
                    </div>
                  )}
                </div>

                {/* Recent Scans Log */}
                {stats?.scans && stats.scans.length > 0 && (
                  <div className="overflow-x-auto rounded-xl border border-border">
                    <table className="w-full text-xs">
                      <thead className="bg-secondary/50 dark:bg-white/5 text-muted-foreground uppercase text-[10px] tracking-wider">
                        <tr>
                          <th className="text-left px-3 py-2">Time</th>
                          <th className="text-left px-3 py-2">Device</th>
                          <th className="text-left px-3 py-2">Browser / OS</th>
                          <th className="text-left px-3 py-2">Location</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {stats.scans.slice(0, 6).map((s) => (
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
            </div>
          ) : (
            <div className="glass-card rounded-2xl p-12 flex flex-col items-center justify-center text-center min-h-[380px]">
              <div className="w-16 h-16 rounded-2xl bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center text-indigo-400 mb-4">
                <QrCode size={32} />
              </div>
              <h3 className="text-lg font-bold text-foreground mb-1">No QR campaigns yet</h3>
              <p className="text-sm text-muted-foreground max-w-sm">
                Upload a PDF on the left and click &ldquo;Generate Dynamic QR Code&rdquo; to create your first live, trackable QR code.
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Saved Campaigns List */}
      {qrCampaigns.length > 0 && (
        <div className="space-y-4">
          <h2 className="text-lg font-bold text-foreground">All Saved QR Campaigns ({qrCampaigns.length})</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {qrCampaigns.map((c) => {
              const selected = activeCampaign?.token === c.token;
              return (
                <button
                  key={c.id}
                  onClick={() => setActiveCampaign(c)}
                  className={`text-left p-4 rounded-2xl border transition-all flex items-center gap-3.5 ${
                    selected
                      ? 'border-indigo-500 bg-indigo-500/10 shadow-lg shadow-indigo-500/10'
                      : 'border-border bg-card hover:border-indigo-400/50'
                  }`}
                >
                  <div className="w-14 h-14 rounded-xl bg-white p-1.5 shrink-0 border border-slate-200">
                    <img src={c.qrCodeDataUrl} alt={c.label} className="w-full h-full object-contain" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="font-bold text-sm text-foreground truncate">{c.label}</p>
                    <p className="text-[11px] text-muted-foreground truncate mt-0.5">
                      {c.scanCount} scan{c.scanCount === 1 ? '' : 's'} • {c.isExpired ? 'Expired' : c.isActive ? 'Live' : 'Paused'}
                    </p>
                    {c.hasPassword && (
                      <span className="inline-flex items-center gap-1 text-[10px] text-indigo-400 font-semibold mt-1">
                        <Lock size={9} /> Password protected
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
