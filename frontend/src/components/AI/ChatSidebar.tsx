'use client';

import React, { useState, useRef, useEffect } from 'react';
import { useEditorStore, Message } from '../../store/editorStore';
import { authFetch, apiRequest } from '../../lib/api';
import { toast } from '../UI/Toast';
import {
  Send,
  Sparkles,
  BookOpen,
  Volume2,
  Play,
  Pause,
  Square,
  AlertTriangle,
  CheckCircle,
  Trash2,
} from 'lucide-react';
import { trackPendoEvent } from '../../lib/pendo';

export default function ChatSidebar() {
  const {
    aiMessagesByDoc,
    addAiMessage,
    updateAiMessage,
    clearAiMessages,
    isAiGenerating,
    setAiGenerating,
    currentDocument,
    setCurrentPage,
    setActiveTab,
    addCanvasItem,
  } = useEditorStore();

  const docId = currentDocument?.id || 'global';
  const messages = aiMessagesByDoc[docId] || [
    {
      id: `welcome-${docId}`,
      sender: 'ai' as const,
      text: `Hi! I'm ready to help with **${currentDocument?.title || 'your document'}**.\n\nAsk me to summarize terms, flag hidden risks, explain clauses in plain English, or jump to a page (e.g. "Go to page 2").`,
      timestamp: 'Now',
    },
  ];

  const [input, setInput] = useState('');
  const [activeSubTab, setActiveSubTab] = useState<'chat' | 'audio'>('chat');
  const [ingestedDocId, setIngestedDocId] = useState<string | null>(null);
  const [extractedText, setExtractedText] = useState('');
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [speechRate, setSpeechRate] = useState(1.0);
  const chatEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, isAiGenerating]);

  // Stop speech on unmount or doc switch
  useEffect(() => {
    return () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, [docId]);

  // Extract and ingest text when document opens
  useEffect(() => {
    if (!currentDocument || ingestedDocId === currentDocument.id) return;
    let cancelled = false;

    const extractAndIngestText = async () => {
      try {
        let ab: ArrayBuffer;
        if (currentDocument.fileData && currentDocument.fileData.byteLength > 0) {
          ab = currentDocument.fileData.slice(0);
        } else {
          const r = await authFetch(`/documents/${currentDocument.id}/view`);
          if (!r.ok) return;
          ab = await r.arrayBuffer();
        }
        if (cancelled) return;

        const pdfjsLib = await import('pdfjs-dist');
        pdfjsLib.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';

        const pdfDoc = await pdfjsLib.getDocument({ data: ab }).promise;
        const pagesText: string[] = [];
        for (let i = 1; i <= pdfDoc.numPages; i++) {
          const page = await pdfDoc.getPage(i);
          const tc = await page.getTextContent();
          pagesText.push(tc.items.map((item: any) => item.str).join(' '));
        }

        if (cancelled) return;
        setExtractedText(pagesText.join('\n\n'));

        await apiRequest('/ai/ingest', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ documentId: currentDocument.id, pages: pagesText }),
        });

        trackPendoEvent("ai_document_ingested", {
          documentId: currentDocument.id,
          pageCount: pagesText.length,
          success: true,
        });
        if (!cancelled) setIngestedDocId(currentDocument.id);
      } catch (err) {
        console.warn('Background text indexing skipped:', err);
        trackPendoEvent("ai_document_ingested", {
          documentId: currentDocument.id,
          success: false,
        });
      }
    };

    extractAndIngestText();
    return () => {
      cancelled = true;
    };
  }, [currentDocument?.id, currentDocument?.fileData, ingestedDocId]);

  const handleSend = async (queryOverride?: string) => {
    const userQuery = (queryOverride ?? input).trim();
    if (!userQuery || isAiGenerating) return;

    const timeNow = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    addAiMessage(docId, {
      id: `u-${Date.now()}`,
      sender: 'user',
      text: userQuery,
      timestamp: timeNow,
    });
    if (!queryOverride) setInput('');
    setAiGenerating(true);

    const lower = userQuery.toLowerCase();

    const pendoQueryType = lower.includes('go to page')
      ? 'navigation'
      : lower.includes('signature') && (lower.includes('add') || lower.includes('place') || lower.includes('insert'))
        ? 'signature_action'
        : 'chat';
    trackPendoEvent("ai_chat_query_sent", {
      documentId: currentDocument?.id,
      query: userQuery.substring(0, 200),
      queryType: pendoQueryType,
    });

    // Instant Navigation Command
    if (lower.includes('go to page')) {
      const match = lower.match(/page\s+(\d+)/);
      const pageNum = Math.max(1, match ? parseInt(match[1], 10) : 1);
      setCurrentPage(pageNum - 1);
      setActiveTab('editor');
      addAiMessage(docId, {
        id: `a-${Date.now()}`,
        sender: 'ai',
        text: `Navigated to **Page ${pageNum}**.`,
        timestamp: timeNow,
      });
      setAiGenerating(false);
      return;
    }

    // Interactive Signature Action
    if (lower.includes('signature') && (lower.includes('add') || lower.includes('place') || lower.includes('insert'))) {
      addAiMessage(docId, {
        id: `a-${Date.now()}`,
        sender: 'ai',
        text: 'Ready to stamp a signature box onto Page 1. Click Approve below to apply it to the editor.',
        timestamp: timeNow,
        actionPreview: { type: 'signature', payload: { page: 0, text: `Signed by ${useEditorStore.getState().userProfile.name}` } },
      });
      setAiGenerating(false);
      return;
    }

    try {
      const data = await apiRequest<{ reply: string; citations?: { page: number; text: string }[] }>(
        `/ai/contracts/${docId}/chat`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ query: userQuery }),
        },
      );

      addAiMessage(docId, {
        id: `a-${Date.now() + 1}`,
        sender: 'ai',
        text: data.reply,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        references: data.citations || [],
      });
      trackPendoEvent("ai_chat_response_received", {
        documentId: currentDocument?.id,
        query: userQuery.substring(0, 200),
        responseLength: data.reply?.length || 0,
        citationsCount: data.citations?.length || 0,
        success: true,
      });
    } catch (error: any) {
      trackPendoEvent("ai_chat_response_received", {
        documentId: currentDocument?.id,
        query: userQuery.substring(0, 200),
        success: false,
      });
      addAiMessage(docId, {
        id: `a-${Date.now() + 1}`,
        sender: 'ai',
        text: `Could not reach the AI engine: ${error?.message || 'Check backend status and API keys.'}`,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      });
    } finally {
      setAiGenerating(false);
    }
  };

  const handleApproveAction = (msg: Message) => {
    if (!msg.actionPreview) return;
    if (msg.actionPreview.type === 'signature') {
      addCanvasItem({
        id: `sig_ai_${Date.now()}`,
        type: 'text',
        page: msg.actionPreview.payload.page ?? 0,
        x: 0.12,
        y: 0.82,
        text: msg.actionPreview.payload.text,
        color: '#1e293b',
        fontSize: 18,
      });
    } else if (msg.actionPreview.type === 'highlight') {
      addCanvasItem({
        id: `hl_ai_${Date.now()}`,
        type: 'highlight',
        page: msg.actionPreview.payload.page ?? 0,
        x: 0.08,
        y: 0.25,
        width: 0.84,
        height: 0.06,
        color: '#ef4444',
        opacity: 0.3,
      });
    }
    trackPendoEvent("ai_action_approved", {
      documentId: currentDocument?.id,
      actionType: msg.actionPreview?.type,
    });
    updateAiMessage(docId, msg.id, { actionApplied: true });
    setActiveTab('editor');
    toast.success('Applied to PDF', 'You can drag or delete this item in the editor.');
  };

  // Real browser Web Speech API audio briefing
  const handleStartSpeech = async () => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      toast.error('Speech unavailable', 'Your browser does not support text-to-speech.');
      return;
    }

    if (isPaused) {
      window.speechSynthesis.resume();
      setIsPaused(false);
      return;
    }

    window.speechSynthesis.cancel();
    let script = '';

    try {
      const summary = await apiRequest<any>(`/ai/contracts/${docId}/summary`);
      if (summary?.executiveSummary?.contractOverview) {
        script = `Audio briefing for ${currentDocument?.title || 'your document'}. Contract type: ${summary.contractType || 'General'}. Overview: ${summary.executiveSummary.contractOverview}`;
        if (Array.isArray(summary.executiveSummary.riskFactors) && summary.executiveSummary.riskFactors.length > 0) {
          script += ` Key risk factors include: ${summary.executiveSummary.riskFactors.slice(0, 3).join('. ')}.`;
        }
        if (summary.executiveSummary.financialRisks) {
          script += ` Financial exposure: ${summary.executiveSummary.financialRisks}.`;
        }
      }
    } catch {
      // fall through to extracted text
    }

    if (!script) {
      if (extractedText.trim()) {
        script = `Reading document ${currentDocument?.title || ''}. ${extractedText.slice(0, 2200)}`;
      } else {
        toast.info('No readable text yet', 'Open a text-based PDF or run AI Analysis first.');
        return;
      }
    }

    const utter = new SpeechSynthesisUtterance(script);
    utter.rate = speechRate;
    utter.onstart = () => {
      setIsSpeaking(true);
      setIsPaused(false);
    };
    utter.onend = () => {
      setIsSpeaking(false);
      setIsPaused(false);
    };
    utter.onerror = () => {
      setIsSpeaking(false);
      setIsPaused(false);
    };
    trackPendoEvent("ai_podcast_generated", {
      documentId: currentDocument?.id,
      documentTitle: currentDocument?.title,
    });
    window.speechSynthesis.speak(utter);
  };

  const handlePauseSpeech = () => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.pause();
      setIsPaused(true);
    }
  };

  const handleStopSpeech = () => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      setIsSpeaking(false);
      setIsPaused(false);
    }
  };

  return (
    <div className="flex flex-col h-full text-sm">
      {/* Sub-tabs */}
      <div className="flex border-b border-border bg-secondary/40 dark:bg-black/20 p-1.5 gap-1">
        <button
          onClick={() => setActiveSubTab('chat')}
          className={`flex-1 py-1.5 rounded-lg text-xs font-semibold transition-all ${
            activeSubTab === 'chat' ? 'bg-card text-foreground shadow-sm border border-border' : 'text-muted-foreground hover:text-foreground'
          }`}
        >
          AI Copilot
        </button>
        <button
          onClick={() => setActiveSubTab('audio')}
          className={`flex-1 py-1.5 rounded-lg text-xs font-semibold transition-all flex items-center justify-center gap-1.5 ${
            activeSubTab === 'audio' ? 'bg-card text-foreground shadow-sm border border-border' : 'text-muted-foreground hover:text-foreground'
          }`}
        >
          <Volume2 size={13} /> Audio Brief
        </button>
        {activeSubTab === 'chat' && (
          <button
            onClick={() => clearAiMessages(docId)}
            className="px-2 rounded-lg text-muted-foreground hover:text-red-400"
            title="Clear chat history"
          >
            <Trash2 size={13} />
          </button>
        )}
      </div>

      {activeSubTab === 'chat' ? (
        <>
          <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
            {messages.map((msg) => {
              const isAi = msg.sender === 'ai';
              return (
                <div
                  key={msg.id}
                  className={`flex flex-col max-w-[90%] ${isAi ? 'self-start' : 'self-end ml-auto'}`}
                >
                  <div
                    className={`p-3 rounded-2xl leading-relaxed shadow-sm text-xs ${
                      isAi
                        ? 'bg-secondary/70 dark:bg-[#141926] text-foreground border border-border'
                        : 'bg-indigo-600 text-white font-medium'
                    }`}
                  >
                    {isAi && (
                      <div className="flex items-center gap-1 mb-1.5 text-[10px] text-indigo-500 dark:text-indigo-400 font-bold uppercase tracking-wider">
                        <Sparkles size={10} /> Copilot
                      </div>
                    )}
                    <div className="whitespace-pre-line">{msg.text}</div>

                    {isAi && msg.references && msg.references.length > 0 && (
                      <div className="mt-2.5 pt-2 border-t border-border/60 flex flex-col gap-1">
                        <span className="text-[9px] text-muted-foreground font-bold uppercase tracking-wider">
                          Citations
                        </span>
                        {msg.references.map((ref, idx) => (
                          <button
                            key={idx}
                            onClick={() => {
                              setCurrentPage(Math.max(0, ref.page - 1));
                              setActiveTab('editor');
                            }}
                            className="flex items-center gap-1 text-left text-[10px] text-indigo-500 dark:text-cyan-400 hover:underline"
                          >
                            <BookOpen size={10} className="shrink-0" />
                            <span className="truncate">Page {ref.page}: {ref.text}</span>
                          </button>
                        ))}
                      </div>
                    )}

                    {isAi && msg.actionPreview && !msg.actionApplied && (
                      <div className="mt-3 p-2.5 bg-indigo-500/10 border border-indigo-500/25 rounded-xl flex flex-col gap-2">
                        <div className="text-[10px] font-bold text-indigo-500 dark:text-indigo-300 flex items-center gap-1 uppercase">
                          <AlertTriangle size={11} /> Pending: {msg.actionPreview.type}
                        </div>
                        <button
                          onClick={() => handleApproveAction(msg)}
                          className="py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-[11px] font-bold"
                        >
                          Approve & Apply
                        </button>
                      </div>
                    )}

                    {isAi && msg.actionApplied && (
                      <div className="mt-2 text-[10px] font-bold text-emerald-500 flex items-center gap-1">
                        <CheckCircle size={11} /> Applied to PDF
                      </div>
                    )}
                  </div>
                  <span className="text-[9.5px] text-muted-foreground mt-1 px-1">{msg.timestamp}</span>
                </div>
              );
            })}

            {isAiGenerating && (
              <div className="p-3 rounded-xl bg-secondary/50 border border-border flex items-center gap-2 text-xs text-muted-foreground">
                <Sparkles size={13} className="text-indigo-400 animate-spin" />
                Analyzing document context...
              </div>
            )}
            <div ref={chatEndRef} />
          </div>

          {/* Quick Actions */}
          <div className="px-3 py-2 flex flex-wrap gap-1.5 border-t border-border bg-secondary/20">
            {[
              { label: 'Summarize', query: 'Summarize the document key points clearly.' },
              { label: 'Risk Audit', query: 'Analyze this document for legal or financial risks.' },
              { label: 'Payments', query: 'Extract all payment terms, fees, and deadlines.' },
            ].map((chip) => (
              <button
                key={chip.label}
                disabled={isAiGenerating}
                onClick={() => handleSend(chip.query)}
                className="text-[10px] font-semibold px-2.5 py-1 rounded-full border border-border bg-card hover:border-indigo-400 text-muted-foreground hover:text-foreground transition-colors"
              >
                {chip.label}
              </button>
            ))}
          </div>

          {/* Input */}
          <div className="p-3 border-t border-border bg-secondary/30 dark:bg-black/20 flex gap-2">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask anything about this PDF..."
              className="flex-1 px-3 py-2 rounded-xl border border-border bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-indigo-500/40 text-xs"
              onKeyDown={(e) => e.key === 'Enter' && handleSend()}
            />
            <button
              onClick={() => handleSend()}
              disabled={isAiGenerating || !input.trim()}
              className="px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white flex items-center justify-center"
            >
              <Send size={14} />
            </button>
          </div>
        </>
      ) : (
        <div className="p-6 flex flex-col gap-4 items-center justify-center flex-1 text-center">
          <div className={`w-16 h-16 rounded-2xl flex items-center justify-center border ${isSpeaking && !isPaused ? 'bg-indigo-500/20 border-indigo-500/40 text-indigo-400 animate-pulse' : 'bg-secondary border-border text-muted-foreground'}`}>
            <Volume2 size={30} />
          </div>
          <div>
            <h4 className="font-bold text-foreground text-sm">Voice Audio Briefing</h4>
            <p className="text-[11px] text-muted-foreground leading-relaxed mt-1 max-w-[220px]">
              Listen to your document&apos;s AI executive summary (or extracted PDF text) hands-free using native browser speech synthesis.
            </p>
          </div>

          <div className="w-full space-y-3 bg-secondary/40 dark:bg-black/25 p-4 rounded-2xl border border-border">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-muted-foreground font-semibold">Playback Speed</span>
              <span className="font-bold text-foreground">{speechRate.toFixed(1)}x</span>
            </div>
            <input
              type="range"
              min={0.7}
              max={1.6}
              step={0.1}
              value={speechRate}
              onChange={(e) => setSpeechRate(parseFloat(e.target.value))}
              className="w-full accent-indigo-500"
            />
            <div className="flex gap-2">
              {!isSpeaking || isPaused ? (
                <button
                  onClick={handleStartSpeech}
                  className="flex-1 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold flex items-center justify-center gap-1.5"
                >
                  <Play size={14} /> {isPaused ? 'Resume' : 'Play Briefing'}
                </button>
              ) : (
                <button
                  onClick={handlePauseSpeech}
                  className="flex-1 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-black text-xs font-bold flex items-center justify-center gap-1.5"
                >
                  <Pause size={14} /> Pause
                </button>
              )}
              {isSpeaking && (
                <button
                  onClick={handleStopSpeech}
                  className="px-3 py-2.5 rounded-xl border border-border bg-card hover:bg-secondary text-foreground text-xs font-bold"
                  title="Stop"
                >
                  <Square size={14} />
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
