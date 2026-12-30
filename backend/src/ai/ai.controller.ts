import {
  Controller,
  Post,
  Get,
  Body,
  Param,
  Req,
  NotFoundException,
  BadRequestException,
  Logger,
  UseGuards,
} from '@nestjs/common';
import { AiService } from './ai.service';
import { ContractPipelineService } from './orchestrator/contract-pipeline.service';
import { VectorService } from './services/vector.service';
import { ComparisonService } from './services/comparison.service';
import { DocumentsService } from '../documents/documents.service';
import { PrismaService } from '../prisma.service';
import { AuthGuard } from '../auth/auth.guard';
import type { AuthenticatedRequest } from '../auth/auth.guard';

@UseGuards(AuthGuard)
@Controller('ai')
export class AiController {
  private readonly logger = new Logger(AiController.name);

  constructor(
    private readonly aiService: AiService,
    private readonly pipelineService: ContractPipelineService,
    private readonly vectorService: VectorService,
    private readonly comparisonService: ComparisonService,
    private readonly documentsService: DocumentsService,
    private readonly prisma: PrismaService,
  ) {}

  @Post('contracts/:id/analyze')
  async analyzeContract(
    @Param('id') documentId: string,
    @Req() req: AuthenticatedRequest,
    @Body('pdfBase64') pdfBase64?: string,
    @Body('filename') filename?: string,
  ) {
    // Verify ownership (raises 404 if document belongs to another user)
    await this.documentsService.getDocument(documentId, req.user.id);
    let buffer: Buffer;
    if (pdfBase64) {
      buffer = Buffer.from(pdfBase64, 'base64');
      // Also store file on disk so editor/QR work immediately for this document
      if (!this.documentsService.hasFileOnDisk(documentId)) {
        await this.documentsService.saveUploadedFile(buffer, documentId).catch(() => {});
      }
    } else if (this.documentsService.hasFileOnDisk(documentId)) {
      buffer = await this.documentsService.getFileBuffer(documentId);
    } else {
      throw new BadRequestException('No PDF data provided and document file not found on server.');
    }

    // Fire and forget safely with error logging
    this.pipelineService.runPipeline(documentId, buffer, filename).catch((err) => {
      this.logger.error(`Unhandled pipeline error for ${documentId}: ${err?.message}`);
    });

    return { message: 'Contract analysis started', documentId };
  }

  @Get('contracts/:id/status')
  async getAnalysisStatus(@Param('id') documentId: string, @Req() req: AuthenticatedRequest) {
    await this.documentsService.getDocument(documentId, req.user.id);
    const analysis = await this.prisma.contractAnalysis.findUnique({
      where: { documentId },
    });

    if (!analysis) {
      return {
        status: 'PENDING',
        progressPercentage: 0,
        errorMessage: null,
      };
    }

    return {
      status: analysis.analysisStatus,
      progressPercentage: analysis.progressPercentage,
      errorMessage: analysis.errorMessage,
      completedAt: analysis.completedAt,
    };
  }

  @Get('contracts/:id/summary')
  async getExecutiveSummary(@Param('id') documentId: string, @Req() req: AuthenticatedRequest) {
    await this.documentsService.getDocument(documentId, req.user.id);
    const analysis = await this.prisma.contractAnalysis.findUnique({
      where: { documentId },
    });

    if (!analysis || !analysis.executiveSummary) {
      return null;
    }

    return {
      contractType: analysis.contractType,
      parties: analysis.parties ? JSON.parse(analysis.parties) : [],
      dates: analysis.dates ? JSON.parse(analysis.dates) : {},
      executiveSummary: analysis.executiveSummary ? JSON.parse(analysis.executiveSummary) : null,
      completedAt: analysis.completedAt,
    };
  }

  @Post('contracts/:id/chat')
  async contractChat(
    @Param('id') documentId: string,
    @Req() req: AuthenticatedRequest,
    @Body('query') query: string,
  ) {
    await this.documentsService.getDocument(documentId, req.user.id);
    if (!query || !query.trim()) {
      throw new BadRequestException('Query cannot be empty.');
    }

    const relevantClauses = await this.vectorService.searchClauses(documentId, query, 5);

    if (relevantClauses.length === 0) {
      return this.aiService.queryDocument(documentId, query);
    }

    const context = relevantClauses
      .map((c) => `[Page ${c.page}] ${c.title || c.type}: ${c.text}`)
      .join('\n\n');

    const prompt = `
      You are an expert legal counsel assisting a user with their contract.
      Answer the user's question accurately using ONLY the provided context clauses.
      Cite the page numbers of the clauses you use to formulate your answer.

      Context Clauses:
      ${context}

      Question: ${query}
    `;

    const reply = await this.aiService.generateText(prompt, { temperature: 0.1 });

    // Consistently return 1-indexed page numbers
    const citations = relevantClauses.map((c) => ({
      page: c.page || 1,
      text: c.title || c.type || c.text.substring(0, 60),
    }));

    return { reply, citations };
  }

  @Get('contracts/:id/clauses')
  async getContractClauses(@Param('id') documentId: string, @Req() req: AuthenticatedRequest) {
    await this.documentsService.getDocument(documentId, req.user.id);
    const analysis = await this.prisma.contractAnalysis.findUnique({
      where: { documentId },
      include: { clauses: { orderBy: [{ riskScore: 'desc' }, { page: 'asc' }] } },
    });

    if (!analysis) {
      return [];
    }

    return analysis.clauses;
  }

  @Post('contracts/clauses/:clauseId/accept-rewrite')
  async acceptRewrite(@Param('clauseId') clauseId: string, @Req() req: AuthenticatedRequest) {
    const clause = await this.prisma.clause.findUnique({
      where: { id: clauseId },
      include: { contractAnalysis: { include: { document: { select: { ownerId: true } } } } },
    });
    if (!clause || clause.contractAnalysis.document.ownerId !== req.user.id) {
      throw new NotFoundException('Clause not found');
    }

    return this.prisma.clause.update({
      where: { id: clauseId },
      data: {
        rewriteStatus: 'ACCEPTED',
        acceptedRewrite: clause.proposedRewrite,
      },
    });
  }

  @Post('contracts/clauses/:clauseId/reject-rewrite')
  async rejectRewrite(@Param('clauseId') clauseId: string, @Req() req: AuthenticatedRequest) {
    const clause = await this.prisma.clause.findUnique({
      where: { id: clauseId },
      include: { contractAnalysis: { include: { document: { select: { ownerId: true } } } } },
    });
    if (!clause || clause.contractAnalysis.document.ownerId !== req.user.id) {
      throw new NotFoundException('Clause not found');
    }

    return this.prisma.clause.update({
      where: { id: clauseId },
      data: {
        rewriteStatus: 'REJECTED',
      },
    });
  }

  @Post('contracts/compare')
  async compareContracts(
    @Req() req: AuthenticatedRequest,
    @Body('baseDocumentId') baseDocId: string,
    @Body('targetDocumentId') targetDocId: string,
  ) {
    await this.documentsService.getDocument(baseDocId, req.user.id);
    await this.documentsService.getDocument(targetDocId, req.user.id);
    return this.comparisonService.compareContracts(baseDocId, targetDocId);
  }

  @Post('query')
  async queryDocument(
    @Req() req: AuthenticatedRequest,
    @Body('documentId') documentId: string,
    @Body('query') query: string,
  ) {
    await this.documentsService.getDocument(documentId, req.user.id);
    return this.aiService.queryDocument(documentId, query);
  }

  @Post('ingest')
  async ingestDocument(
    @Req() req: AuthenticatedRequest,
    @Body('documentId') documentId: string,
    @Body('pages') pages: string[],
  ) {
    await this.documentsService.getDocument(documentId, req.user.id);
    return { success: await this.aiService.ingestDocumentText(documentId, pages) };
  }
}
