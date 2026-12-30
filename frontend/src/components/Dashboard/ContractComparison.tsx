'use client';

import React, { useState } from 'react';
import { apiRequest } from '../../lib/api';
import { useEditorStore } from '../../store/editorStore';
import { ArrowRightLeft, AlertTriangle, Loader2 } from 'lucide-react';
import { trackPendoEvent } from '../../lib/pendo';

interface ComparisonDeviation {
  clauseTitle: string;
  baseText: string;
  targetText: string;
  deviationSeverity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  impactExplanation: string;
}

interface CompareResult {
  baseDocumentId: string;
  targetDocumentId: string;
  overallSimilarityScore: number;
  missingClauses: string[];
  deviations: ComparisonDeviation[];
  summary: string;
}

export const ContractComparison = () => {
  const { documentsList } = useEditorStore();
  const [baseDocId, setBaseDocId] = useState('');
  const [targetDocId, setTargetDocId] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<CompareResult | null>(null);
  const [error, setError] = useState('');

  const handleCompare = async () => {
    if (!baseDocId || !targetDocId) return;
    if (baseDocId === targetDocId) {
      setError('Please choose two different contracts to compare.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const data = await apiRequest<CompareResult>('/ai/contracts/compare', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          baseDocumentId: baseDocId,
          targetDocumentId: targetDocId,
        }),
      });
      setResult(data);
      trackPendoEvent("contract_comparison_executed", {
        baseDocumentId: baseDocId,
        targetDocumentId: targetDocId,
        overallSimilarityScore: data.overallSimilarityScore,
        deviationCount: data.deviations?.length || 0,
        missingClausesCount: data.missingClauses?.length || 0,
        success: true,
      });
    } catch (e: any) {
      setError(e?.message || 'Comparison failed. Ensure both contracts have completed AI analysis.');
      trackPendoEvent("contract_comparison_executed", {
        baseDocumentId: baseDocId,
        targetDocumentId: targetDocId,
        success: false,
      });
    } finally {
      setLoading(false);
    }
  };

  const score = result?.overallSimilarityScore ?? 0;
  const ringClass =
    score >= 80
      ? 'border-emerald-500 text-emerald-500'
      : score >= 50
        ? 'border-amber-500 text-amber-500'
        : 'border-rose-500 text-rose-500';

  const sevBadge = (sev: string) => {
    const s = (sev || '').toUpperCase();
    if (s === 'CRITICAL') return 'bg-rose-500/15 text-rose-500 border-rose-500/30';
    if (s === 'HIGH') return 'bg-orange-500/15 text-orange-500 border-orange-500/30';
    if (s === 'MEDIUM') return 'bg-amber-500/15 text-amber-500 border-amber-500/30';
    return 'bg-emerald-500/15 text-emerald-500 border-emerald-500/30';
  };

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div className="glass-card p-6 rounded-2xl space-y-5">
        <div>
          <h2 className="text-2xl font-extrabold text-foreground flex items-center gap-2">
            <ArrowRightLeft size={22} className="text-indigo-400" />
            Contract Comparison
          </h2>
          <p className="text-sm text-muted-foreground mt-1">
            Compare two analyzed contracts side-by-side to spot missing protections, shifted liabilities, and clause deviations.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1.5">
              Base Contract (Standard)
            </label>
            <select
              value={baseDocId}
              onChange={(e) => setBaseDocId(e.target.value)}
              className="w-full bg-background border border-border rounded-xl p-2.5 text-sm text-foreground"
            >
              <option value="">Select Base Contract...</option>
              {documentsList.map((doc) => (
                <option key={doc.id} value={doc.id}>
                  {doc.title} {doc.analysisStatus === 'COMPLETED' ? '✓' : '(Not analyzed)'}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1.5">
              Target Contract (To Evaluate)
            </label>
            <select
              value={targetDocId}
              onChange={(e) => setTargetDocId(e.target.value)}
              className="w-full bg-background border border-border rounded-xl p-2.5 text-sm text-foreground"
            >
              <option value="">Select Target Contract...</option>
              {documentsList.map((doc) => (
                <option key={doc.id} value={doc.id}>
                  {doc.title} {doc.analysisStatus === 'COMPLETED' ? '✓' : '(Not analyzed)'}
                </option>
              ))}
            </select>
          </div>
        </div>

        <button
          onClick={handleCompare}
          disabled={!baseDocId || !targetDocId || loading}
          className="px-6 py-2.5 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-sm font-bold rounded-xl flex items-center gap-2 transition-colors"
        >
          {loading ? <Loader2 size={15} className="animate-spin" /> : <ArrowRightLeft size={15} />}
          {loading ? 'Analyzing Differences...' : 'Run AI Comparison'}
        </button>

        {error && (
          <div className="p-3.5 bg-rose-500/10 border border-rose-500/25 text-rose-500 dark:text-rose-300 rounded-xl text-xs">
            {error}
          </div>
        )}
      </div>

      {result && (
        <div className="space-y-6">
          <div className="glass-card p-6 rounded-2xl flex flex-col sm:flex-row items-center justify-between gap-6">
            <div>
              <h3 className="text-lg font-bold text-foreground mb-1.5">Comparison Overview</h3>
              <p className="text-sm text-foreground/90 leading-relaxed">{result.summary}</p>
            </div>
            <div className="text-center shrink-0">
              <div className={`w-20 h-20 rounded-full border-4 flex items-center justify-center text-xl font-black mb-1 ${ringClass}`}>
                {score}%
              </div>
              <span className="text-[10px] font-bold text-muted-foreground uppercase">Similarity</span>
            </div>
          </div>

          {result.missingClauses?.length > 0 && (
            <div className="bg-rose-500/10 p-6 rounded-2xl border border-rose-500/25">
              <h3 className="text-base font-bold text-rose-500 mb-3 flex items-center gap-2">
                <AlertTriangle size={17} /> Missing Base Clauses
              </h3>
              <ul className="list-disc pl-5 space-y-1.5 text-sm text-foreground/90">
                {result.missingClauses.map((m, i) => (
                  <li key={i}>{m}</li>
                ))}
              </ul>
            </div>
          )}

          <div className="space-y-4">
            <h3 className="text-lg font-bold text-foreground">Clause Deviations</h3>
            {result.deviations?.map((dev, i) => (
              <div key={i} className="glass-card rounded-2xl overflow-hidden">
                <div className="px-5 py-3.5 border-b border-border bg-secondary/30 dark:bg-black/20 flex justify-between items-center">
                  <h4 className="font-bold text-sm text-foreground">{dev.clauseTitle}</h4>
                  <span className={`px-2.5 py-0.5 text-[10px] font-bold rounded-full border uppercase ${sevBadge(dev.deviationSeverity)}`}>
                    {dev.deviationSeverity} DEVIATION
                  </span>
                </div>
                <div className="p-5 grid grid-cols-1 md:grid-cols-2 gap-4 border-b border-border">
                  <div>
                    <span className="text-[10px] font-bold text-muted-foreground uppercase block mb-1">Base Contract</span>
                    <p className="text-xs text-foreground/90 bg-secondary/40 dark:bg-black/25 p-3 rounded-xl leading-relaxed">{dev.baseText}</p>
                  </div>
                  <div>
                    <span className="text-[10px] font-bold text-rose-500 uppercase block mb-1">Target Contract</span>
                    <p className="text-xs text-foreground/90 bg-rose-500/10 p-3 rounded-xl border border-rose-500/20 leading-relaxed">{dev.targetText}</p>
                  </div>
                </div>
                <div className="px-5 py-3.5 bg-secondary/20">
                  <span className="text-[10px] font-bold text-muted-foreground uppercase block mb-1">Impact</span>
                  <p className="text-xs text-foreground/90">{dev.impactExplanation}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
