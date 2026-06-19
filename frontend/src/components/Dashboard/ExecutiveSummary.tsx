'use client';

import React, { useEffect, useState, useRef, useCallback } from 'react';
import { apiRequest } from '../../lib/api';
import { toast } from '../UI/Toast';
import { jsPDF } from 'jspdf';
import { toPng } from 'html-to-image';
import { Download, AlertTriangle, DollarSign, Bell, PenTool, Loader2 } from 'lucide-react';
import { trackPendoEvent } from '../../lib/pendo';

export const ExecutiveSummary = ({ documentId }: { documentId: string }) => {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const summaryRef = useRef<HTMLDivElement>(null);

  const fetchSummary = useCallback(async () => {
    try {
      const res = await apiRequest<any>(`/ai/contracts/${documentId}/summary`);
      if (res && res.executiveSummary) setData(res);
    } catch {
      // ignore while pending
    } finally {
      setLoading(false);
    }
  }, [documentId]);

  useEffect(() => {
    fetchSummary();
    const interval = setInterval(() => {
      setData((cur: any) => {
        if (!cur) fetchSummary();
        return cur;
      });
    }, 4000);
    return () => clearInterval(interval);
  }, [fetchSummary]);

  const exportToPDF = async () => {
    if (!summaryRef.current || !data) return;
    setExporting(true);
    try {
      const imgData = await toPng(summaryRef.current, { cacheBust: true, pixelRatio: 2 });
      const pdf = new jsPDF('p', 'mm', 'a4');
      const pageWidth = pdf.internal.pageSize.getWidth();
      const pageHeight = pdf.internal.pageSize.getHeight();
      const imgProps = pdf.getImageProperties(imgData);
      const totalImgHeight = (imgProps.height * pageWidth) / imgProps.width;

      let heightLeft = totalImgHeight;
      let position = 0;

      pdf.addImage(imgData, 'PNG', 0, position, pageWidth, totalImgHeight);
      heightLeft -= pageHeight;

      while (heightLeft > 0) {
        position -= pageHeight;
        pdf.addPage();
        pdf.addImage(imgData, 'PNG', 0, position, pageWidth, totalImgHeight);
        heightLeft -= pageHeight;
      }

      const safeType = (data.contractType || 'Document').replace(/[^a-zA-Z0-9_-]/g, '_');
      pdf.save(`Executive_Summary_${safeType}.pdf`);
      trackPendoEvent("executive_summary_exported", {
        documentId,
        contractType: data.contractType || 'Unknown',
        success: true,
      });
      toast.success('Summary exported as PDF');
    } catch (err: any) {
      trackPendoEvent("executive_summary_exported", {
        documentId,
        success: false,
      });
      toast.error('Export failed', err?.message || 'Could not generate PDF report.');
    } finally {
      setExporting(false);
    }
  };

  if (loading) {
    return (
      <div className="glass-card p-8 rounded-2xl text-center text-sm text-muted-foreground flex items-center justify-center gap-2">
        <Loader2 size={16} className="animate-spin text-indigo-400" /> Loading executive summary...
      </div>
    );
  }
  if (!data?.executiveSummary) return null;

  const { executiveSummary, contractType, parties, dates } = data;

  return (
    <div ref={summaryRef} className="glass-card p-7 md:p-8 rounded-2xl space-y-7">
      <div className="border-b border-border pb-5 flex flex-wrap justify-between items-start gap-4">
        <div>
          <h2 className="text-2xl font-extrabold text-foreground mb-2">Executive Summary</h2>
          <div className="flex flex-wrap gap-2">
            <span className="inline-block px-3 py-1 bg-indigo-500/15 text-indigo-500 dark:text-indigo-300 border border-indigo-500/25 rounded-full text-xs font-bold">
              {contractType || 'General Agreement'}
            </span>
            {dates?.effectiveDate && (
              <span className="inline-block px-3 py-1 bg-secondary text-muted-foreground rounded-full text-xs font-medium">
                Effective: {dates.effectiveDate}
              </span>
            )}
            {Array.isArray(parties) && parties.length > 0 && (
              <span className="inline-block px-3 py-1 bg-secondary text-muted-foreground rounded-full text-xs font-medium">
                {parties.length} {parties.length === 1 ? 'Party' : 'Parties'}
              </span>
            )}
          </div>
        </div>
        <button
          onClick={exportToPDF}
          disabled={exporting}
          className="px-4 py-2 bg-foreground text-background hover:opacity-90 rounded-xl text-xs font-bold flex items-center gap-2 disabled:opacity-50"
        >
          {exporting ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
          {exporting ? 'Exporting...' : 'Export PDF Report'}
        </button>
      </div>

      <div>
        <h3 className="text-sm font-bold uppercase tracking-wider text-muted-foreground mb-2">Overview</h3>
        <p className="text-foreground/90 leading-relaxed text-sm">
          {typeof executiveSummary.contractOverview === 'string'
            ? executiveSummary.contractOverview
            : JSON.stringify(executiveSummary.contractOverview)}
        </p>
      </div>

      <div>
        <h3 className="text-base font-bold text-rose-500 dark:text-rose-400 mb-3 flex items-center gap-2">
          <AlertTriangle size={17} /> Key Risk Factors
        </h3>
        <ul className="space-y-2.5">
          {Array.isArray(executiveSummary.riskFactors) && executiveSummary.riskFactors.length > 0 ? (
            executiveSummary.riskFactors.map((risk: string, i: number) => (
              <li key={i} className="flex items-start gap-3 text-sm text-foreground/90">
                <span className="shrink-0 w-6 h-6 rounded-full bg-rose-500/15 text-rose-500 flex items-center justify-center text-xs font-bold mt-0.5">
                  {i + 1}
                </span>
                <span>{risk}</span>
              </li>
            ))
          ) : (
            <li className="text-muted-foreground italic text-sm">No major risks flagged.</li>
          )}
        </ul>
      </div>

      {executiveSummary.financialRisks && (
        <div>
          <h3 className="text-base font-bold text-amber-500 dark:text-amber-400 mb-3 flex items-center gap-2">
            <DollarSign size={17} /> Financial Risk & Exposure
          </h3>
          <p className="text-sm text-foreground/90 p-4 bg-amber-500/10 rounded-xl border border-amber-500/25 leading-relaxed">
            {typeof executiveSummary.financialRisks === 'string'
              ? executiveSummary.financialRisks
              : Array.isArray(executiveSummary.financialRisks)
                ? executiveSummary.financialRisks.join(' ')
                : JSON.stringify(executiveSummary.financialRisks)}
          </p>
        </div>
      )}

      {Array.isArray(executiveSummary.criticalAwareness) && executiveSummary.criticalAwareness.length > 0 && (
        <div>
          <h3 className="text-base font-bold text-purple-500 dark:text-purple-400 mb-3 flex items-center gap-2">
            <Bell size={17} /> Critical Awareness
          </h3>
          <ul className="space-y-2">
            {executiveSummary.criticalAwareness.map((item: string, i: number) => (
              <li key={i} className="flex items-start gap-2.5 bg-purple-500/10 p-3 rounded-xl border border-purple-500/20 text-sm text-foreground/90">
                <span className="text-purple-400 font-black">!</span>
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {Array.isArray(executiveSummary.requiredChanges) && executiveSummary.requiredChanges.length > 0 && (
        <div>
          <h3 className="text-base font-bold text-cyan-500 dark:text-cyan-400 mb-3 flex items-center gap-2">
            <PenTool size={17} /> Required Changes & Redlines
          </h3>
          <ul className="space-y-2">
            {executiveSummary.requiredChanges.map((change: string, i: number) => (
              <li key={i} className="bg-secondary/40 dark:bg-black/25 p-3.5 rounded-xl border-l-4 border-cyan-500 text-sm text-foreground/90">
                {change}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
};
