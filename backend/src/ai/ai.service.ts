import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { ILlmProvider, LlmQueryOptions } from './providers/llm-provider.interface';
import { AiMlProvider } from './providers/aiml.provider';
import { FeatherlessProvider } from './providers/featherless.provider';
import * as fs from 'fs';
import * as path from 'path';

const SAFE_DOC_ID_RE = /^[a-zA-Z0-9_-]+$/;

@Injectable()
export class AiService {
  private readonly logger = new Logger(AiService.name);
  private primaryProvider: ILlmProvider;
  private secondaryProvider: ILlmProvider;
  private readonly uploadsDir = path.join(process.cwd(), 'uploads');

  constructor(private readonly prisma: PrismaService) {
    this.primaryProvider = new AiMlProvider();
    this.secondaryProvider = new FeatherlessProvider();

    if (!fs.existsSync(this.uploadsDir)) {
      fs.mkdirSync(this.uploadsDir, { recursive: true });
    }
    this.logger.log(`AI Service initialized with ${this.primaryProvider.getProviderName()} as primary provider.`);
  }

  async generateText(prompt: string, options?: LlmQueryOptions): Promise<string> {
    try {
      return await this.primaryProvider.generateText(prompt, options);
    } catch (error: any) {
      this.logger.warn(`Primary provider failed (${error?.message}), falling back to ${this.secondaryProvider.getProviderName()}`);
      return await this.secondaryProvider.generateText(prompt, options);
    }
  }

  async generateJson<T>(prompt: string, options?: LlmQueryOptions): Promise<T> {
    try {
      return await this.primaryProvider.generateJson<T>(prompt, options);
    } catch (error: any) {
      this.logger.warn(`Primary provider JSON generation failed (${error?.message}), falling back to ${this.secondaryProvider.getProviderName()}`);
      return await this.secondaryProvider.generateJson<T>(prompt, options);
    }
  }

  async ingestDocumentText(documentId: string, pages: string[]): Promise<boolean> {
    if (!SAFE_DOC_ID_RE.test(documentId)) return false;
    const filePath = path.join(this.uploadsDir, `${documentId}.json`);
    try {
      await fs.promises.writeFile(filePath, JSON.stringify(pages), 'utf8');
      return true;
    } catch (err: any) {
      this.logger.error(`Failed to write text index: ${err.message}`);
      return false;
    }
  }

  async getStoredPages(documentId: string): Promise<string[]> {
    if (!SAFE_DOC_ID_RE.test(documentId)) return [];
    const filePath = path.join(this.uploadsDir, `${documentId}.json`);
    if (!fs.existsSync(filePath)) return [];
    try {
      return JSON.parse(await fs.promises.readFile(filePath, 'utf8'));
    } catch {
      return [];
    }
  }

  async queryDocument(documentId: string, query: string): Promise<{ reply: string; citations: Array<{ page: number; text: string }> }> {
    const pages = await this.getStoredPages(documentId);

    if (pages.length > 0) {
      const context = pages
        .map((text, idx) => `[Page ${idx + 1}]\n${text}`)
        .join('\n\n')
        .substring(0, 30000);
      const prompt = `Context:\n${context}\n\nQuestion: ${query}\nAnswer clearly and accurately in plain English and cite the 1-indexed page numbers (e.g. Page 1) used.`;

      try {
        const reply = await this.generateText(prompt, { temperature: 0.1 });
        const citations: Array<{ page: number; text: string }> = [];
        const pageMatches = reply.match(/Page\s+(\d+)/gi);
        if (pageMatches) {
          const uniquePages = Array.from(
            new Set(pageMatches.map((m) => parseInt(m.replace(/Page\s+/i, ''), 10))),
          );
          uniquePages.forEach((pNum) => {
            if (pNum >= 1 && pNum <= pages.length) {
              citations.push({ page: pNum, text: pages[pNum - 1].substring(0, 70).trim() + '...' });
            }
          });
        }
        return { reply, citations };
      } catch (e: any) {
        this.logger.error(`Query failed: ${e?.message}`);
        return {
          reply: `AI providers are currently unavailable (${e?.message || 'check API key configuration or quota'}). Your document text (${pages.length} page(s)) is indexed and ready once an AI key is active.`,
          citations: [],
        };
      }
    }

    return {
      reply: 'This document has not been text-indexed yet. Open a PDF or click "Run AI Analysis" so I can answer questions about it.',
      citations: [],
    };
  }
}
