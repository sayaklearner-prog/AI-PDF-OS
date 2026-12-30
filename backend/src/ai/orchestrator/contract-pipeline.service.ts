import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../prisma.service';
import { ExtractorAgent } from '../agents/extractor.agent';
import { RiskAgent } from '../agents/risk.agent';
import { SummaryAgent } from '../agents/summary.agent';
import { NegotiationAgent } from '../agents/negotiation.agent';
import { AiService } from '../ai.service';

enum AnalysisStatus {
  PENDING = 'PENDING',
  PROCESSING = 'PROCESSING',
  COMPLETED = 'COMPLETED',
  FAILED = 'FAILED',
}

enum RewriteStatus {
  SUGGESTED = 'SUGGESTED',
  ACCEPTED = 'ACCEPTED',
  REJECTED = 'REJECTED',
}

function normalizeSeverity(raw?: string): 'Low' | 'Medium' | 'High' | 'Critical' {
  const s = (raw || '').toLowerCase();
  if (s.includes('critical')) return 'Critical';
  if (s.includes('high')) return 'High';
  if (s.includes('medium') || s.includes('moderate')) return 'Medium';
  return 'Low';
}

@Injectable()
export class ContractPipelineService {
  private readonly logger = new Logger(ContractPipelineService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly extractorAgent: ExtractorAgent,
    private readonly riskAgent: RiskAgent,
    private readonly summaryAgent: SummaryAgent,
    private readonly negotiationAgent: NegotiationAgent,
    private readonly aiService: AiService,
  ) {}

  async runPipeline(documentId: string, pdfBuffer: Buffer, filename?: string) {
    this.logger.log(`Starting pipeline for document: ${documentId}`);

    let user = await this.prisma.user.findFirst();
    if (!user) {
      user = await this.prisma.user.create({ data: { name: 'Admin', email: 'admin@pdfos.com' } });
    }

    await this.prisma.document.upsert({
      where: { id: documentId },
      create: {
        id: documentId,
        title: filename || 'Uploaded Document.pdf',
        fileUrl: `/uploads/${documentId}.pdf`,
        fileSize: pdfBuffer.length,
        ownerId: user.id,
      },
      update: {},
    });

    let analysis = await this.prisma.contractAnalysis.upsert({
      where: { documentId },
      create: { documentId, analysisStatus: AnalysisStatus.PROCESSING, progressPercentage: 10 },
      update: {
        analysisStatus: AnalysisStatus.PROCESSING,
        progressPercentage: 10,
        errorMessage: null,
        completedAt: null,
      },
    });

    // Clear previous clauses on re-analysis to prevent duplicates
    await this.prisma.clause.deleteMany({ where: { contractAnalysisId: analysis.id } });

    try {
      // Step 1: Extraction & OCR
      this.logger.log('Step 1: Extractor Agent');
      const extraction = await this.extractorAgent.extractFromBuffer(pdfBuffer);

      // Persist extracted page text for RAG chat fallback & instant audio briefings
      if (extraction.pagesText && extraction.pagesText.length > 0) {
        await this.aiService.ingestDocumentText(documentId, extraction.pagesText);
      }

      analysis = await this.prisma.contractAnalysis.update({
        where: { id: analysis.id },
        data: {
          contractType: extraction.contractType,
          parties: JSON.stringify(extraction.parties || []),
          dates: JSON.stringify(extraction.dates || {}),
          progressPercentage: 35,
        },
      });

      // Step 2: Risk Analysis
      this.logger.log('Step 2: Risk Agent');
      const evaluatedClauses = await this.riskAgent.evaluateClauses(
        extraction.clauses || [],
        extraction.contractType,
      );

      for (const clause of evaluatedClauses) {
        const severity = normalizeSeverity(clause.severity);
        let rewriteStatus: string | null = null;
        let proposedRewriteText: string | null = null;
        let rewriteExplanation: string | null = null;

        if (severity === 'High' || severity === 'Critical') {
          this.logger.log(`Step 2.5: Negotiation Agent for risky clause: ${clause.title}`);
          try {
            const rewrite = await this.negotiationAgent.generateRewrite(
              { ...clause, severity },
              extraction.contractType,
              extraction.parties,
            );
            proposedRewriteText = rewrite.proposedRewrite;
            rewriteExplanation = rewrite.explanation;
            rewriteStatus = RewriteStatus.SUGGESTED;
          } catch (e) {
            this.logger.warn(`Failed to generate rewrite for clause: ${clause.title}`, e);
          }
        }

        await this.prisma.clause.create({
          data: {
            contractAnalysis: { connect: { id: analysis.id } },
            title: clause.title || clause.type || 'Unnamed Clause',
            text: clause.text || 'No text extracted',
            type: clause.type || 'General',
            page: typeof clause.page === 'number' && clause.page > 0 ? Math.round(clause.page) : 1,
            confidence: 0.92,
            riskScore: typeof clause.riskScore === 'number' ? Math.max(0, Math.min(100, Math.round(clause.riskScore))) : 15,
            riskSeverity: severity,
            businessImpact: clause.impact || 'Standard contractual provision.',
            recommendation: clause.recommendation || 'Review with legal counsel if material.',
            rewriteStatus,
            proposedRewrite: proposedRewriteText,
            rewriteExplanation,
          },
        });
      }

      await this.prisma.contractAnalysis.update({
        where: { id: analysis.id },
        data: { progressPercentage: 75 },
      });

      // Step 3: Executive Summary
      this.logger.log('Step 3: Summary Agent');
      const summary = await this.summaryAgent.generateSummary(
        extraction.contractType,
        extraction.parties,
        extraction.dates,
        evaluatedClauses,
      );

      await this.prisma.contractAnalysis.update({
        where: { id: analysis.id },
        data: {
          executiveSummary: JSON.stringify(summary),
          progressPercentage: 100,
          analysisStatus: AnalysisStatus.COMPLETED,
          completedAt: new Date(),
        },
      });

      this.logger.log(`Pipeline completed successfully for document: ${documentId}`);
    } catch (error: any) {
      this.logger.error(`Pipeline failed for document ${documentId}`, error);
      await this.prisma.contractAnalysis.update({
        where: { documentId },
        data: {
          analysisStatus: AnalysisStatus.FAILED,
          errorMessage:
            error?.message ||
            'Unknown error occurred during processing. Check AI provider API keys and credits.',
        },
      });
    }
  }
}
