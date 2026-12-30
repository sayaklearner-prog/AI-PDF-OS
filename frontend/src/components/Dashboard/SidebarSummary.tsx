'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { apiRequest } from '../../lib/api';
import { Users, Calendar, ShieldCheck } from 'lucide-react';

export default function SidebarSummary({ documentId }: { documentId: string }) {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  const fetchSummary = useCallback(async () => {
    try {
      const res = await apiRequest<any>(`/ai/contracts/${documentId}/summary`);
      if (res) setData(res);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, [documentId]);

  useEffect(() => {
    if (!documentId) return;
    fetchSummary();
    const interval = setInterval(() => {
      setData((cur: any) => {
        if (!cur) fetchSummary();
        return cur;
      });
    }, 4000);
    return () => clearInterval(interval);
  }, [documentId, fetchSummary]);

  if (loading) {
    return <div className="p-6 text-center text-muted-foreground text-xs animate-pulse">Loading contract overview...</div>;
  }

  if (!data || !data.executiveSummary) {
    return (
      <div className="p-6 text-center space-y-2">
        <ShieldCheck size={32} className="mx-auto text-muted-foreground/40" />
        <p className="text-xs font-semibold text-foreground">No summary yet</p>
        <p className="text-[11px] text-muted-foreground">Click &ldquo;Run AI Analysis&rdquo; in the main panel to generate risks, parties, and key dates.</p>
      </div>
    );
  }

  const { executiveSummary, parties, dates, contractType } = data;
  const riskCount = Array.isArray(executiveSummary.riskFactors) ? executiveSummary.riskFactors.length : 0;
  const criticalCount = Array.isArray(executiveSummary.criticalAwareness) ? executiveSummary.criticalAwareness.length : 0;
  const rawScore = Math.max(1, Math.min(10, 10 - riskCount - criticalCount));

  const ringColor = rawScore <= 4 ? '#f43f5e' : rawScore <= 7 ? '#f59e0b' : '#10b981';
  const textColor = rawScore <= 4 ? 'text-rose-500' : rawScore <= 7 ? 'text-amber-500' : 'text-emerald-500';
  const partyList = Array.isArray(parties) ? parties : [];

  return (
    <div className="p-5 space-y-6">
      <div className="flex flex-col items-center">
        <h3 className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider mb-3">
          Safety Score
        </h3>
        <div
          className="w-24 h-24 rounded-full border-4 flex items-center justify-center shadow-lg bg-card"
          style={{ borderColor: ringColor }}
        >
          <div className="text-center">
            <span className={`text-3xl font-black ${textColor}`}>{rawScore}</span>
            <span className="text-muted-foreground text-xs font-bold">/10</span>
          </div>
        </div>
        <p className="text-xs font-semibold text-foreground mt-3">
          {rawScore >= 8 ? 'Low Risk Document' : rawScore >= 5 ? 'Moderate Risk Document' : 'High Risk Document'}
        </p>
        {contractType && (
          <span className="text-[10px] text-muted-foreground mt-1">{contractType}</span>
        )}
      </div>

      <hr className="border-border" />

      <div>
        <h3 className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider mb-2.5 flex items-center gap-1.5">
          <Users size={13} className="text-indigo-400" /> Parties Involved
        </h3>
        <div className="bg-secondary/40 dark:bg-black/25 p-3.5 rounded-xl border border-border">
          {partyList.length > 0 ? (
            <ul className="space-y-2">
              {partyList.map((party: any, i: number) => (
                <li key={i} className="flex items-center text-xs text-foreground">
                  <span className="w-1.5 h-1.5 bg-indigo-500 rounded-full mr-2 shrink-0" />
                  <span className="truncate">{typeof party === 'string' ? party : JSON.stringify(party)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <span className="text-xs text-muted-foreground italic">No parties identified.</span>
          )}
        </div>
      </div>

      <hr className="border-border" />

      <div>
        <h3 className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider mb-2.5 flex items-center gap-1.5">
          <Calendar size={13} className="text-cyan-400" /> Key Dates
        </h3>
        <div className="bg-secondary/40 dark:bg-black/25 p-3.5 rounded-xl border border-border space-y-2.5">
          <div>
            <span className="text-[10px] text-muted-foreground uppercase font-semibold block mb-1">Effective Date</span>
            <span className="text-xs text-foreground font-medium bg-card px-2.5 py-1 rounded-lg border border-border inline-block">
              {dates?.effectiveDate || 'Not specified'}
            </span>
          </div>
          <div>
            <span className="text-[10px] text-muted-foreground uppercase font-semibold block mb-1">Expiration Date</span>
            <span className="text-xs text-foreground font-medium bg-card px-2.5 py-1 rounded-lg border border-border inline-block">
              {dates?.expirationDate || 'Not specified'}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
