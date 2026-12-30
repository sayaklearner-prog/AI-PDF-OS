'use client';

import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ArrowRight,
  ShieldAlert,
  Sparkles,
  FileText,
  Zap,
  CheckCircle2,
  Play,
  QrCode,
  Wrench,
  Scale,
  ChevronRight,
  BrainCircuit,
  Lock,
  Download,
  BarChart3,
  X,
  FileEdit,
  LogIn,
  UserPlus,
  LogOut,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEditorStore } from '../store/editorStore';
import { apiRequest, getAuthToken, clearAuthToken } from '../lib/api';
import AuthModal from '../components/Auth/AuthModal';

const LEGAL_MODAL_COPY: Record<'privacy' | 'terms' | 'security', { title: string; body: string }> = {
  privacy: {
    title: 'Privacy Policy',
    body: 'PDF OS stores uploaded documents and dynamic QR campaign metadata only on the backend server you connect to. Passwords for protected QR links are hashed using scrypt with random salts and are never stored in plain text. You can delete any document or QR campaign at any time directly from your dashboard.',
  },
  terms: {
    title: 'Terms of Use',
    body: 'PDF OS provides AI-assisted document review, PDF manipulation, and QR code sharing tools for productivity and informational purposes. AI risk scores and proposed clause rewrites are suggestions and do not constitute formal legal advice. Always consult a qualified attorney before signing material agreements.',
  },
  security: {
    title: 'Security Architecture',
    body: 'Dynamic QR access links support expiration dates, instant pause/resume, and salted scrypt password gates with HMAC-signed short-lived access tokens. Server API keys (AI/ML API & Featherless) remain strictly server-side via environment variables and are never exposed to client browsers.',
  },
};

export default function LandingPage() {
  const router = useRouter();
  const { setDashboardView } = useEditorStore();
  const [activeAgent, setActiveAgent] = useState(0);
  const [legalModal, setLegalModal] = useState<'privacy' | 'terms' | 'security' | null>(null);
  const [authModal, setAuthModal] = useState<'login' | 'signup' | null>(null);
  const [signedInEmail, setSignedInEmail] = useState<string | null>(null);
  const [pendingView, setPendingView] = useState<'documents' | 'qr' | 'tools'>('documents');

  useEffect(() => {
    document.documentElement.classList.add('dark');

    const params = new URLSearchParams(window.location.search);
    const authParam = params.get('auth');
    if (authParam === 'login' || authParam === 'signup') {
      setAuthModal(authParam);
      window.history.replaceState({}, document.title, window.location.pathname);
    }

    if (getAuthToken()) {
      apiRequest<{ user: { email: string; name: string; role: string } }>('/auth/me')
        .then((res) => setSignedInEmail(res.user.email))
        .catch(() => {
          clearAuthToken();
          setSignedInEmail(null);
        });
    }
  }, []);

  const goTo = (view: 'documents' | 'qr' | 'tools' = 'documents') => {
    setPendingView(view);
    setDashboardView(view);
    if (signedInEmail || getAuthToken()) {
      router.push('/dashboard');
    } else {
      setAuthModal('signup');
    }
  };

  const handleSignOut = async () => {
    try {
      await apiRequest('/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    clearAuthToken();
    setSignedInEmail(null);
  };

  return (
    <div className="min-h-screen bg-[#080a0f] text-white selection:bg-indigo-500/30 overflow-x-hidden">
      {/* Ambient Background */}
      <div className="fixed inset-0 z-0 overflow-hidden pointer-events-none">
        <div className="absolute -top-[20%] -left-[10%] w-[55%] h-[55%] bg-[radial-gradient(circle,rgba(99,102,241,0.16)_0%,transparent_65%)] animate-blob" />
        <div className="absolute top-[15%] -right-[10%] w-[50%] h-[60%] bg-[radial-gradient(circle,rgba(139,92,246,0.14)_0%,transparent_65%)] animate-blob" />
        <div className="absolute -bottom-[20%] left-[25%] w-[60%] h-[50%] bg-[radial-gradient(circle,rgba(6,182,212,0.12)_0%,transparent_65%)] animate-blob" />
      </div>

      {/* Navigation */}
      <nav className="fixed top-0 w-full z-50 border-b border-white/5 bg-[#080a0f]/80 backdrop-blur-xl">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2.5 font-extrabold text-lg tracking-tight">
            <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-indigo-500 to-cyan-500 flex items-center justify-center shadow-lg shadow-indigo-500/25">
              <Scale size={17} className="text-white" />
            </div>
            PDF<span className="text-indigo-400">OS</span>
          </div>
          <div className="hidden md:flex items-center gap-8 text-sm font-medium text-slate-400">
            <a href="#features" className="hover:text-white transition-colors">Features</a>
            <a href="#qr-showcase" className="hover:text-white transition-colors">PDF to QR</a>
            <a href="#how-it-works" className="hover:text-white transition-colors">How it Works</a>
            <a href="#agents" className="hover:text-white transition-colors">AI Agents</a>
          </div>
          <div className="flex items-center gap-2.5">
            {signedInEmail ? (
              <>
                <span className="hidden sm:inline text-xs text-slate-400 truncate max-w-[180px]" title={signedInEmail}>
                  {signedInEmail}
                </span>
                <button
                  onClick={handleSignOut}
                  className="hidden sm:flex items-center gap-1.5 px-3.5 py-2 rounded-full border border-white/10 bg-white/5 hover:bg-white/10 text-xs font-semibold text-slate-200 transition-colors"
                >
                  <LogOut size={13} /> Sign Out
                </button>
                <button
                  onClick={() => goTo('documents')}
                  className="px-5 py-2 rounded-full bg-white text-black text-xs font-bold hover:scale-105 transition-transform active:scale-95"
                >
                  Open Dashboard
                </button>
              </>
            ) : (
              <>
                <button
                  onClick={() => setAuthModal('login')}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-full border border-white/15 bg-white/5 hover:bg-white/10 text-xs font-semibold text-white transition-colors"
                >
                  <LogIn size={13} /> Sign In
                </button>
                <button
                  onClick={() => setAuthModal('signup')}
                  className="flex items-center gap-1.5 px-5 py-2 rounded-full bg-white text-black text-xs font-bold hover:scale-105 transition-transform active:scale-95"
                >
                  <UserPlus size={13} /> Create Account
                </button>
              </>
            )}
          </div>
        </div>
      </nav>

      <main className="relative z-10 pt-28">
        {/* Hero */}
        <section className="max-w-7xl mx-auto px-6 pt-16 pb-24 text-center">
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6 }}
            className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/5 border border-white/10 text-xs font-semibold mb-7"
          >
            <Sparkles size={14} className="text-indigo-400" />
            <span className="bg-clip-text text-transparent bg-gradient-to-r from-indigo-300 to-cyan-300">
              PDF OS 2.0 • Built-in Editor, AI Agents & Dynamic QR
            </span>
          </motion.div>

          <motion.h1
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, delay: 0.08 }}
            className="text-5xl md:text-7xl font-extrabold tracking-tight mb-6 leading-[1.08]"
          >
            The Intelligent Workspace <br />
            for{' '}
            <span className="bg-clip-text text-transparent bg-gradient-to-r from-indigo-400 via-purple-400 to-cyan-400 animate-gradient-x">
              Every PDF.
            </span>
          </motion.h1>

          <motion.p
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, delay: 0.16 }}
            className="text-lg md:text-xl text-slate-400 mb-10 max-w-2xl mx-auto leading-relaxed"
          >
            Edit, annotate, e-sign, merge, split, compress, audit contracts with AI, and convert any PDF into a secure, trackable dynamic QR code in seconds.
          </motion.p>

          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, delay: 0.24 }}
            className="flex flex-col sm:flex-row items-center justify-center gap-3.5"
          >
            {signedInEmail ? (
              <>
                <button
                  onClick={() => goTo('documents')}
                  className="group px-8 py-4 bg-white text-black rounded-full font-bold text-base flex items-center gap-2 hover:scale-105 transition-all active:scale-95 shadow-[0_0_40px_-10px_rgba(255,255,255,0.4)]"
                >
                  Launch Workspace
                  <ArrowRight size={18} className="group-hover:translate-x-1 transition-transform" />
                </button>
                <button
                  onClick={() => goTo('qr')}
                  className="px-8 py-4 bg-indigo-600/20 border border-indigo-400/30 hover:bg-indigo-600/30 text-white rounded-full font-bold text-base flex items-center gap-2 transition-colors"
                >
                  <QrCode size={18} className="text-cyan-300" />
                  Convert PDF to QR
                </button>
              </>
            ) : (
              <>
                <button
                  onClick={() => setAuthModal('signup')}
                  className="group px-8 py-4 bg-white text-black rounded-full font-bold text-base flex items-center gap-2 hover:scale-105 transition-all active:scale-95 shadow-[0_0_40px_-10px_rgba(255,255,255,0.4)]"
                >
                  <UserPlus size={18} />
                  Create Account
                  <ArrowRight size={18} className="group-hover:translate-x-1 transition-transform" />
                </button>
                <button
                  onClick={() => setAuthModal('login')}
                  className="px-8 py-4 bg-indigo-600/20 border border-indigo-400/35 hover:bg-indigo-600/35 text-white rounded-full font-bold text-base flex items-center gap-2 transition-colors"
                >
                  <LogIn size={18} className="text-indigo-300" />
                  Sign In
                </button>
              </>
            )}
            <a
              href="#live-demo"
              className="px-6 py-4 bg-white/5 border border-white/10 text-white rounded-full font-semibold text-base flex items-center gap-2 hover:bg-white/10 transition-colors"
            >
              <Play size={16} />
              Preview
            </a>
          </motion.div>

          <div className="mt-12 inline-flex items-center gap-2 bg-white/5 border border-white/10 px-4 py-2 rounded-full text-xs text-slate-400">
            Engineered by <span className="font-bold text-white">Sayak Mondal</span> • Powered by AI/ML API & Featherless
          </div>
        </section>

        {/* Core Capabilities Strip */}
        <section className="max-w-6xl mx-auto px-6 mb-24 border-y border-white/5 py-10">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-6 text-center">
            {[
              { value: 'PDF → QR', label: 'Dynamic Password & Expiry Links' },
              { value: '4 Agents', label: 'Extract, Risk, Rewrite & Brief' },
              { value: '6+ Tools', label: 'Merge, Split, Compress & More' },
              { value: 'Zero Keys', label: 'Built-In Watermark-Free Viewer' },
            ].map((item) => (
              <div key={item.value}>
                <div className="text-2xl md:text-3xl font-black bg-clip-text text-transparent bg-gradient-to-b from-white to-slate-400 mb-1">
                  {item.value}
                </div>
                <div className="text-xs text-slate-400 font-medium">{item.label}</div>
              </div>
            ))}
          </div>
        </section>

        {/* Features Grid */}
        <section id="features" className="max-w-7xl mx-auto px-6 mb-28">
          <div className="text-center mb-14">
            <h2 className="text-3xl md:text-5xl font-extrabold mb-4">Everything you need for PDFs.</h2>
            <p className="text-slate-400 text-base md:text-lg max-w-2xl mx-auto">
              One cohesive suite combining visual editing, professional conversion utilities, dynamic QR sharing, and AI legal intelligence.
            </p>
          </div>
          <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-5">
            {[
              {
                icon: QrCode,
                color: 'text-cyan-400 bg-cyan-500/15 border-cyan-500/25',
                title: 'Dynamic PDF-to-QR',
                desc: 'Generate scannable PNG & SVG QR codes with custom colors, password lock, expiry dates, and real-time scan analytics.',
              },
              {
                icon: FileEdit,
                color: 'text-indigo-400 bg-indigo-500/15 border-indigo-500/25',
                title: 'Built-In PDF Editor',
                desc: 'Thumbnails, search, rotate, draw, highlight, text boxes, e-signatures, QR stamps, and watermark export with no license key.',
              },
              {
                icon: ShieldAlert,
                color: 'text-rose-400 bg-rose-500/15 border-rose-500/25',
                title: 'AI Contract Audits',
                desc: 'Automatically score risky clauses, draft safer negotiation rewrites, compare contracts, and export multi-page PDF reports.',
              },
              {
                icon: Wrench,
                color: 'text-purple-400 bg-purple-500/15 border-purple-500/25',
                title: 'Complete PDF Toolkit',
                desc: 'Merge multiple files, split by page range, compress streams, watermark, convert PNG/JPG to PDF, and reorder/rotate pages.',
              },
            ].map((f) => (
              <div key={f.title} className="p-6 rounded-2xl bg-white/[0.04] border border-white/10 hover:border-indigo-400/40 transition-colors">
                <div className={`w-11 h-11 rounded-xl border flex items-center justify-center mb-5 ${f.color}`}>
                  <f.icon size={20} />
                </div>
                <h3 className="text-lg font-bold mb-2">{f.title}</h3>
                <p className="text-sm text-slate-400 leading-relaxed">{f.desc}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Dedicated PDF-to-QR Showcase */}
        <section id="qr-showcase" className="max-w-6xl mx-auto px-6 mb-28">
          <div className="rounded-3xl border border-white/10 bg-gradient-to-br from-indigo-950/60 via-[#0d111a] to-cyan-950/40 p-8 md:p-12 grid md:grid-cols-2 gap-10 items-center">
            <div className="space-y-5">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-cyan-500/15 border border-cyan-500/30 text-xs font-bold text-cyan-300">
                <QrCode size={13} /> Flagship Module
              </div>
              <h2 className="text-3xl md:text-4xl font-extrabold leading-tight">
                Share any PDF with a single scan.
              </h2>
              <p className="text-slate-300 text-sm md:text-base leading-relaxed">
                Upload a brochure, resume, invoice, or contract and get a persistent, mobile-ready QR code immediately. Control access anytime without reprinting a single page.
              </p>
              <ul className="space-y-2.5 text-sm text-slate-200">
                <li className="flex items-center gap-2.5"><Lock size={15} className="text-indigo-400" /> Password-protected links with scrypt hashing</li>
                <li className="flex items-center gap-2.5"><Download size={15} className="text-cyan-400" /> High-res PNG (1024px), SVG vector &amp; embedded PDF stamp</li>
                <li className="flex items-center gap-2.5"><BarChart3 size={15} className="text-emerald-400" /> Real-time scan counts, devices, browsers &amp; OS logs</li>
              </ul>
              <button
                onClick={() => goTo('qr')}
                className="px-6 py-3 rounded-xl bg-white text-black font-bold text-sm hover:scale-105 transition-transform inline-flex items-center gap-2"
              >
                Open PDF-to-QR Studio <ArrowRight size={16} />
              </button>
            </div>
            <div className="flex items-center justify-center">
              <div className="bg-white p-6 rounded-3xl shadow-2xl border border-slate-200 text-slate-900 max-w-xs w-full text-center space-y-3">
                <div className="aspect-square rounded-2xl bg-slate-950 p-4 grid grid-cols-5 grid-rows-5 gap-1.5">
                  {[
                    1,1,1,0,1,
                    1,0,1,1,0,
                    1,1,1,0,1,
                    0,1,0,1,1,
                    1,0,1,1,1,
                  ].map((on, i) => (
                    <div key={i} className={`rounded-sm ${on ? 'bg-white' : 'bg-indigo-500/20'}`} />
                  ))}
                </div>
                <div className="font-extrabold text-sm">Dynamic QR Gateway</div>
                <div className="text-xs text-slate-500">Mobile-friendly viewer • Pause or expire anytime</div>
              </div>
            </div>
          </div>
        </section>

        {/* Live AI Demo Preview */}
        <section id="live-demo" className="max-w-6xl mx-auto px-6 mb-28">
          <div className="relative rounded-2xl border border-white/10 bg-[#0d1017] shadow-2xl overflow-hidden">
            <div className="h-11 border-b border-white/10 flex items-center px-4 gap-2 bg-[#141822]">
              <div className="flex gap-1.5">
                <div className="w-2.5 h-2.5 rounded-full bg-red-500/80" />
                <div className="w-2.5 h-2.5 rounded-full bg-amber-500/80" />
                <div className="w-2.5 h-2.5 rounded-full bg-emerald-500/80" />
              </div>
              <div className="mx-auto px-4 h-6 bg-white/5 rounded-md flex items-center text-[11px] text-slate-400">
                PDF OS Workspace Preview
              </div>
            </div>
            <div className="p-8 md:p-10 relative overflow-hidden">
              <div className="absolute top-0 left-0 w-full h-0.5 bg-gradient-to-r from-transparent via-indigo-500 to-transparent animate-scan" />
              <div className="max-w-3xl mx-auto space-y-5">
                <div className="p-5 rounded-xl border border-rose-500/25 bg-rose-500/10">
                  <div className="flex justify-between items-center mb-2">
                    <span className="font-bold text-rose-300 text-sm">Critical Risk Detected</span>
                    <span className="text-xs text-slate-400">Auto-Renewal Clause</span>
                  </div>
                  <p className="text-sm text-slate-200 mb-3">
                    &ldquo;The agreement shall automatically renew for successive terms of three (3) years unless terminated with 90 days written notice.&rdquo;
                  </p>
                  <div className="p-3 bg-black/40 rounded-lg border border-white/5 text-xs text-slate-300">
                    <span className="text-indigo-300 font-bold">AI Proposed Rewrite:</span> Cap renewal at 1 year and reduce written notice period to 30 days.
                  </div>
                </div>
                <div className="p-5 rounded-xl border border-emerald-500/25 bg-emerald-500/10 flex items-center justify-between gap-4">
                  <div>
                    <div className="font-bold text-emerald-300 text-sm">Dynamic QR Generated</div>
                    <p className="text-xs text-slate-300 mt-1">Shareable viewer link with password lock &amp; live scan tracking ready.</p>
                  </div>
                  <CheckCircle2 size={24} className="text-emerald-400 shrink-0" />
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* How it works */}
        <section id="how-it-works" className="max-w-7xl mx-auto px-6 mb-28">
          <div className="text-center mb-12">
            <h2 className="text-3xl md:text-5xl font-extrabold mb-3">Simple 4-step workflow.</h2>
            <p className="text-slate-400">From raw PDF to edited, analyzed, and QR-shared in under a minute.</p>
          </div>
          <div className="grid md:grid-cols-4 gap-6">
            {[
              { icon: FileText, title: 'Upload PDF', desc: 'Drop any contract, brochure, or scanned PDF (OCR fallback built in).' },
              { icon: BrainCircuit, title: 'Edit or Analyze', desc: 'Annotate & e-sign visually or launch multi-agent AI risk review.' },
              { icon: QrCode, title: 'Convert to QR', desc: 'Customize colors, password lock, expiry date, and embed directly.' },
              { icon: CheckCircle2, title: 'Share & Track', desc: 'Download PNG/SVG/PDF and monitor real-time scan analytics.' },
            ].map((step, i) => (
              <div key={step.title} className="p-6 rounded-2xl bg-white/[0.04] border border-white/10">
                <div className="w-11 h-11 rounded-xl bg-indigo-500/15 border border-indigo-500/25 flex items-center justify-center mb-5 text-indigo-400">
                  <step.icon size={20} />
                </div>
                <div className="text-[10px] font-bold uppercase tracking-widest text-indigo-400 mb-1">Step {i + 1}</div>
                <h3 className="text-lg font-bold mb-1.5">{step.title}</h3>
                <p className="text-sm text-slate-400">{step.desc}</p>
              </div>
            ))}
          </div>
        </section>

        {/* AI Agents */}
        <section id="agents" className="max-w-7xl mx-auto px-6 mb-28">
          <div className="grid md:grid-cols-2 gap-12 items-center">
            <div className="space-y-4">
              <h2 className="text-3xl md:text-5xl font-extrabold mb-3">A legal review team in your browser.</h2>
              <p className="text-slate-400 mb-6">
                Four specialized agents extract structure, score clause risks, propose fair redlines, and write executive briefs.
              </p>
              {[
                { name: 'Extractor Agent', desc: 'Extracts contract type, parties, dates, and clauses (with Tesseract OCR fallback).' },
                { name: 'Risk Agent', desc: 'Combines deterministic legal rules with LLM nuance scoring.' },
                { name: 'Negotiation Agent', desc: 'Drafts balanced rewrites for High & Critical risk clauses.' },
                { name: 'Summary Agent', desc: 'Produces concise executive summaries ready to export as PDF.' },
              ].map((agent, i) => (
                <button
                  key={agent.name}
                  onClick={() => setActiveAgent(i)}
                  className={`w-full text-left p-4 rounded-xl border transition-all flex items-center justify-between ${
                    activeAgent === i
                      ? 'bg-indigo-500/15 border-indigo-500/50'
                      : 'bg-white/[0.04] border-white/10 hover:bg-white/[0.07]'
                  }`}
                >
                  <div>
                    <div className={`font-bold text-sm ${activeAgent === i ? 'text-indigo-300' : 'text-white'}`}>{agent.name}</div>
                    <div className="text-xs text-slate-400 mt-0.5">{agent.desc}</div>
                  </div>
                  <ChevronRight size={18} className={activeAgent === i ? 'text-indigo-400' : 'text-slate-600'} />
                </button>
              ))}
            </div>
            <div className="rounded-3xl bg-gradient-to-br from-[#121623] to-[#090b10] border border-white/10 p-10 flex items-center justify-center min-h-[300px]">
              <AnimatePresence mode="wait">
                <motion.div
                  key={activeAgent}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  className="w-full max-w-sm bg-[#161b28] rounded-2xl p-6 border border-white/10 space-y-4"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-full bg-indigo-500/20 flex items-center justify-center">
                      <Zap size={18} className="text-indigo-400" />
                    </div>
                    <div>
                      <div className="text-xs text-slate-400">Pipeline Stage {activeAgent + 1} / 4</div>
                      <div className="font-bold text-emerald-400 text-sm">Ready in Backend</div>
                    </div>
                  </div>
                  <div className="h-2 w-full bg-white/10 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-indigo-500 to-cyan-400 rounded-full transition-all duration-500"
                      style={{ width: `${(activeAgent + 1) * 25}%` }}
                    />
                  </div>
                </motion.div>
              </AnimatePresence>
            </div>
          </div>
        </section>

        {/* CTA */}
        <section className="max-w-5xl mx-auto px-6 mb-24">
          <div className="rounded-3xl border border-white/10 bg-gradient-to-br from-indigo-900/50 to-purple-900/40 p-12 text-center space-y-6">
            <h2 className="text-3xl md:text-5xl font-extrabold">Ready to work smarter with PDFs?</h2>
            <p className="text-slate-300 max-w-xl mx-auto">
              Jump straight into the workspace—no account setup required.
            </p>
            <div className="flex flex-wrap justify-center gap-3">
              <button
                onClick={() => goTo('documents')}
                className="px-8 py-4 bg-white text-black rounded-full font-bold text-base hover:scale-105 transition-transform"
              >
                Launch PDF OS
              </button>
              <button
                onClick={() => goTo('qr')}
                className="px-8 py-4 bg-white/10 border border-white/15 text-white rounded-full font-bold text-base hover:bg-white/20 transition-colors"
              >
                Create a PDF QR Code
              </button>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-white/5 bg-[#07090d] py-10 relative z-10">
        <div className="max-w-7xl mx-auto px-6 flex flex-col md:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-2 font-extrabold text-base">
            <Scale size={16} className="text-indigo-400" />
            PDF<span className="text-slate-500">OS</span>
          </div>
          <div className="text-xs text-slate-500">
            © {new Date().getFullYear()} PDF OS • Built by <span className="text-slate-300 font-semibold">Sayak Mondal</span>
          </div>
          <div className="flex gap-5 text-xs text-slate-400">
            <button onClick={() => setLegalModal('privacy')} className="hover:text-white transition-colors">Privacy</button>
            <button onClick={() => setLegalModal('terms')} className="hover:text-white transition-colors">Terms</button>
            <button onClick={() => setLegalModal('security')} className="hover:text-white transition-colors">Security</button>
          </div>
        </div>
      </footer>

      {/* Auth Modal (Create Account / Sign In) */}
      {authModal && (
        <AuthModal
          initialMode={authModal}
          onClose={() => setAuthModal(null)}
          onSuccess={() => {
            setAuthModal(null);
            setDashboardView(pendingView);
            router.push('/dashboard');
          }}
        />
      )}

      {/* Legal Modal */}
      {legalModal && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => setLegalModal(null)}>
          <div className="max-w-md w-full rounded-2xl bg-[#0f172a] border border-white/10 p-6 space-y-4 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-white">{LEGAL_MODAL_COPY[legalModal].title}</h3>
              <button onClick={() => setLegalModal(null)} className="text-slate-400 hover:text-white p-1">
                <X size={16} />
              </button>
            </div>
            <p className="text-sm text-slate-300 leading-relaxed">{LEGAL_MODAL_COPY[legalModal].body}</p>
            <button onClick={() => setLegalModal(null)} className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold">
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
