'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { apiRequest } from '../../lib/api';
import { useEditorStore } from '../../store/editorStore';
import { toast } from '../UI/Toast';
import { Zap, BookOpen, Check, X } from 'lucide-react';
import { trackPendoEvent } from '../../lib/pendo';

interface Clause {
  id: string;
  title: string;
  text: string;
  type: string;
  page: number;
  riskSeverity: string;
  riskScore: number;
  businessImpact: string;
  recommendation: string;
  rewriteStatus: string | null;
  proposedRewrite: string | null;
  rewriteExplanation: string | null;
}

export const ClauseExplorer = ({ documentId }: { documentId: string }) => {
  const { setCurrentPage, setActiveTab } = useEditorStore();
  const [clauses, setClauses] = useState<Clause[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'ALL' | 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW'>('ALL');

  const fetchClauses = useCallback(async () => {
    try {
      const data = await apiRequest<Clause[]>(`/ai/contracts/${documentId}/clauses`);
      setClauses(Array.isArray(data) ? data : []);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, [documentId]);

  useEffect(() => {
    fetchClauses();
    const interval = setInterval(() => {
      setClauses((cur) => {
        if (cur.length === 0) fetchClauses();
        return cur;
      });
    }, 5000);
    return () => clearInterval(interval);
  }, [fetchClauses]);

  const handleRewriteAction = async (clauseId: string, action: 'accept' | 'reject') => {
    const clause = clauses.find((c) => c.id === clauseId);
    try {
      await apiRequest(`/ai/contracts/clauses/${clauseId}/${action}-rewrite`, { method: 'POST' });
      trackPendoEvent("clause_rewrite_actioned", {
        clauseId,
        action,
        documentId,
        clauseTitle: clause?.title,
        riskSeverity: clause?.riskSeverity,
        riskScore: clause?.riskScore,
      });
      setClauses((prev) =>
        prev.map((c) =>
          c.id === clauseId
            ? { ...c, rewriteStatus: action === 'accept' ? 'ACCEPTED' : 'REJECTED' }
            : c,
        ),
      );
      toast.success(action === 'accept' ? 'Rewrite accepted' : 'Rewrite rejected');
    } catch (e: any) {
      toast.error('Update failed', e?.message);
    }
  };

  if (loading || clauses.length === 0) return null;

  const filtered = clauses.filter((c) => {
    if (filter === 'ALL') return true;
    return (c.riskSeverity || 'LOW').toUpperCase() === filter;
  });

  const badgeClass = (sevRaw?: string) => {
    const s = (sevRaw || '').toUpperCase();
    if (s === 'CRITICAL') return 'bg-rose-500/15 text-rose-500 border-rose-500/30';
    if (s === 'HIGH') return 'bg-orange-500/15 text-orange-500 border-orange-500/30';
    if (s === 'MEDIUM') return 'bg-amber-500/15 text-amber-500 border-amber-500/30';
    return 'bg-emerald-500/15 text-emerald-500 border-emerald-500/30';
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-xl font-bold text-foreground">
          Clause Analysis & Negotiation ({filtered.length})
        </h3>
        <div className="flex gap-1.5 flex-wrap">
          {(['ALL', 'CRITICAL', 'HIGH', 'MEDIUM', 'LOW'] as const).map((lvl) => (
            <button
              key={lvl}
              onClick={() => setFilter(lvl)}
              className={`px-2.5 py-1 rounded-full text-[10px] font-bold border transition-colors ${
                filter === lvl
                  ? 'bg-indigo-600 text-white border-indigo-600'
                  : 'border-border bg-card text-muted-foreground hover:text-foreground'
              }`}
            >
              {lvl}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-4">
        {filtered.map((clause) => {
          const sev = (clause.riskSeverity || 'LOW').toUpperCase();
          const rwStatus = (clause.rewriteStatus || '').toUpperCase();
          return (
            <div key={clause.id} className="glass-card rounded-2xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-border bg-secondary/30 dark:bg-black/20 flex flex-wrap justify-between items-center gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <h4 className="font-bold text-sm text-foreground truncate">
                    {clause.title || clause.type || 'Unnamed Clause'}
                  </h4>
                  <button
                    onClick={() => {
                      setCurrentPage(Math.max(0, (clause.page || 1) - 1));
                      setActiveTab('editor');
                    }}
                    className="text-[10px] font-semibold text-indigo-500 dark:text-cyan-400 hover:underline flex items-center gap-1 shrink-0"
                  >
                    <BookOpen size={11} /> Page {clause.page || 1}
                  </button>
                </div>
                <span className={`px-2.5 py-0.5 text-[10px] font-bold rounded-full border uppercase ${badgeClass(sev)}`}>
                  {sev} RISK ({clause.riskScore ?? 0})
                </span>
              </div>

              <div className="p-5 space-y-4">
                <div>
                  <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">Original Text</span>
                  <p className="mt-1 text-sm text-foreground/90 bg-secondary/40 dark:bg-black/25 p-3.5 rounded-xl border border-border leading-relaxed">
                    {clause.text}
                  </p>
                </div>

                {sev !== 'LOW' && (clause.businessImpact || clause.recommendation) && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div className="bg-rose-500/10 p-3.5 rounded-xl border border-rose-500/20">
                      <span className="text-[10px] font-bold text-rose-500 uppercase tracking-wider block mb-1">Business Impact</span>
                      <p className="text-xs text-foreground/90 leading-relaxed">{clause.businessImpact}</p>
                    </div>
                    <div className="bg-indigo-500/10 p-3.5 rounded-xl border border-indigo-500/20">
                      <span className="text-[10px] font-bold text-indigo-500 dark:text-indigo-300 uppercase tracking-wider block mb-1">Recommendation</span>
                      <p className="text-xs text-foreground/90 leading-relaxed">{clause.recommendation}</p>
                    </div>
                  </div>
                )}

                {clause.proposedRewrite && (
                  <div className="pt-3 border-t border-border space-y-2.5">
                    <div className="flex items-center gap-2">
                      <Zap size={15} className="text-purple-400" />
                      <span className="text-xs font-bold text-purple-500 dark:text-purple-300">AI Proposed Rewrite</span>
                      {rwStatus === 'ACCEPTED' && (
                        <span className="ml-auto text-[10px] font-bold text-emerald-500 bg-emerald-500/15 px-2 py-0.5 rounded-full">
                          ACCEPTED
                        </span>
                      )}
                      {rwStatus === 'REJECTED' && (
                        <span className="ml-auto text-[10px] font-bold text-muted-foreground bg-secondary px-2 py-0.5 rounded-full">
                          REJECTED
                        </span>
                      )}
                    </div>
                    <div className="bg-purple-500/10 p-4 rounded-xl border border-purple-500/25 space-y-2.5">
                      <p className="text-sm text-foreground/95 italic leading-relaxed">
                        &ldquo;{clause.proposedRewrite}&rdquo;
                      </p>
                      {clause.rewriteExplanation && (
                        <div className="text-xs text-muted-foreground bg-card p-2.5 rounded-lg border border-border">
                          <strong className="text-foreground">Strategy:</strong> {clause.rewriteExplanation}
                        </div>
                      )}
                      {(rwStatus === 'SUGGESTED' || rwStatus === 'PENDING' || !rwStatus) && (
                        <div className="flex gap-2 pt-1">
                          <button
                            onClick={() => handleRewriteAction(clause.id, 'accept')}
                            className="px-3.5 py-1.5 bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold rounded-lg flex items-center gap-1"
                          >
                            <Check size={12} /> Accept Rewrite
                          </button>
                          <button
                            onClick={() => handleRewriteAction(clause.id, 'reject')}
                            className="px-3.5 py-1.5 border border-border bg-card hover:bg-secondary text-foreground text-xs font-bold rounded-lg flex items-center gap-1"
                          >
                            <X size={12} /> Reject
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
