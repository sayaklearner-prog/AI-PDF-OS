'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { apiRequest } from '../../lib/api';
import { toast } from '../UI/Toast';
import { RefreshCw, CheckCircle2, AlertCircle, Sparkles, Loader2 } from 'lucide-react';

export const ContractDashboard = ({ documentId }: { documentId: string }) => {
  const [status, setStatus] = useState<{
    status: string;
    progressPercentage: number;
    errorMessage?: string | null;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [starting, setStarting] = useState(false);

  const fetchStatus = useCallback(async () => {
    try {
      const data = await apiRequest<any>(`/ai/contracts/${documentId}/status`);
      setStatus(data);
    } catch {
      // keep silent during polling
    } finally {
      setLoading(false);
    }
  }, [documentId]);

  useEffect(() => {
    fetchStatus();
    const interval = setInterval(() => {
      setStatus((cur) => {
        if (cur?.status === 'PROCESSING') fetchStatus();
        return cur;
      });
    }, 3000);
    return () => clearInterval(interval);
  }, [fetchStatus]);

  const handleTriggerAnalysis = async () => {
    setStarting(true);
    try {
      await apiRequest(`/ai/contracts/${documentId}/analyze`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      toast.success('AI analysis started', 'Extracting clauses, risks, and executive summary.');
      setStatus({ status: 'PROCESSING', progressPercentage: 10, errorMessage: null });
      setTimeout(fetchStatus, 1500);
    } catch (err: any) {
      toast.error('Could not start analysis', err?.message);
    } finally {
      setStarting(false);
    }
  };

  if (loading) {
    return (
      <div className="glass-card p-6 rounded-2xl flex items-center gap-3 text-sm text-muted-foreground">
        <Loader2 size={18} className="animate-spin text-indigo-400" /> Checking analysis status...
      </div>
    );
  }

  const st = status?.status || 'PENDING';
  const pct = status?.progressPercentage || 0;

  return (
    <div className="glass-card p-6 rounded-2xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-lg font-bold text-foreground flex items-center gap-2">
            <Sparkles size={18} className="text-indigo-400" />
            Contract Intelligence Pipeline
          </h3>
          <p className="text-xs text-muted-foreground mt-0.5">
            Multi-agent extraction, clause risk scoring, negotiation rewrites, and executive brief.
          </p>
        </div>
        <button
          onClick={handleTriggerAnalysis}
          disabled={starting || st === 'PROCESSING'}
          className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 transition-colors"
        >
          <RefreshCw size={13} className={starting || st === 'PROCESSING' ? 'animate-spin' : ''} />
          {st === 'COMPLETED' ? 'Re-run Analysis' : st === 'PROCESSING' ? 'Analyzing...' : 'Run AI Analysis'}
        </button>
      </div>

      <div>
        <div className="flex justify-between mb-1.5 text-xs font-semibold">
          <span className="text-foreground">Status: {st}</span>
          <span className="text-muted-foreground">{pct}%</span>
        </div>
        <div className="w-full bg-secondary rounded-full h-2 overflow-hidden">
          <div
            className={`h-2 rounded-full transition-all duration-500 ${
              st === 'FAILED' ? 'bg-red-500' : st === 'COMPLETED' ? 'bg-emerald-500' : 'bg-indigo-500'
            }`}
            style={{ width: `${Math.max(st === 'PROCESSING' ? 10 : 0, pct)}%` }}
          />
        </div>
      </div>

      {st === 'FAILED' && (
        <div className="flex items-start gap-2.5 text-xs text-red-500 dark:text-red-300 p-3.5 bg-red-500/10 border border-red-500/25 rounded-xl">
          <AlertCircle size={15} className="shrink-0 mt-0.5" />
          <span>{status?.errorMessage || 'Analysis failed. Verify AI/ML or Featherless API keys in backend settings.'}</span>
        </div>
      )}

      {st === 'COMPLETED' && (
        <div className="flex items-center gap-2 text-xs text-emerald-600 dark:text-emerald-300 p-3 bg-emerald-500/10 border border-emerald-500/25 rounded-xl font-medium">
          <CheckCircle2 size={15} className="shrink-0" />
          Analysis complete — executive summary, clause risk audit, and rewrite proposals are ready below.
        </div>
      )}
    </div>
  );
};
