import { Injectable, Logger } from '@nestjs/common';
import { AiService } from '../ai.service';
import { OcrService } from '../services/ocr.service';
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';

export interface ExtractionResult {
  contractType: string;
  parties: any;
  dates: any;
  clauses: Array<{ title: string; text: string; type: string; page: number }>;
  pagesText?: string[];
  rawText?: string;
}

@Injectable()
export class ExtractorAgent {
  private readonly logger = new Logger(ExtractorAgent.name);

  constructor(
    private readonly aiService: AiService,
    private readonly ocrService: OcrService,
  ) {}

  async extractTextPages(pdfBuffer: Buffer): Promise<string[]> {
    const pagesText: string[] = [];
    try {
      const loadingTask = pdfjsLib.getDocument({
        data: new Uint8Array(pdfBuffer),
        disableFontFace: true,
      });
      const pdfDocument = await loadingTask.promise;
      const numPages = pdfDocument.numPages;

      for (let i = 1; i <= numPages; i++) {
        const page = await pdfDocument.getPage(i);
        const textContent = await page.getTextContent();
        const pageText = textContent.items.map((item: any) => item.str).join(' ');
        pagesText.push(pageText);
      }
    } catch (error) {
      this.logger.error('pdfjs-dist text extraction failed', error);
    }
    return pagesText;
  }

  async extractFromBuffer(pdfBuffer: Buffer): Promise<ExtractionResult> {
    this.logger.log('Starting Extractor Agent...');
    let pagesText = await this.extractTextPages(pdfBuffer);
    let text = pagesText.map((p, idx) => `[Page ${idx + 1}]\n${p}`).join('\n\n');

    // OCR Fallback threshold check
    if (text.replace(/\[Page \d+\]/g, '').trim().length < 100) {
      this.logger.warn('Text density too low. Triggering full OCR Pipeline...');
      try {
        const ocrText = await this.ocrService.processPdfBuffer(pdfBuffer);
        if (ocrText && ocrText.trim().length >= 100) {
          text = ocrText;
          pagesText = ocrText
            .split(/\[Page \d+\]/g)
            .map((s) => s.trim())
            .filter(Boolean);
        } else {
          text =
            "SYSTEM ERROR: This document appears to be a scanned image or contains no readable text. Indicate 'Scanned Image - Unreadable' without inventing contract details.";
        }
      } catch (ocrError) {
        this.logger.error('Full OCR Pipeline failed', ocrError);
        text =
          "SYSTEM ERROR: This document appears to be a scanned image or contains no readable text, and OCR failed to process it. Indicate 'Scanned Image - Unreadable' without inventing contract details.";
      }
    }

    this.logger.log(`Extracted ${text.length} characters. Running LLM extraction...`);

    const prompt = `
    Analyze the following legal contract text.
    Extract the following details in structured JSON format:
    1. contractType (e.g. "NDA", "SaaS Agreement", "Employment Agreement")
    2. parties (JSON array of strings naming the parties involved)
    3. dates (JSON object containing effectiveDate, expirationDate)
    4. clauses (JSON array of objects containing 'title', 'text', 'type', and 'page' as a 1-indexed integer).
       The 'type' must be one of: Termination, Liability, Indemnification, Confidentiality, IP Ownership, Payment Terms, Data Protection, Governing Law, Renewal, Assignment, Other.

    --- CONTRACT TEXT ---
    ${text.substring(0, 30000)}
    `;

    const result = await this.aiService.generateJson<ExtractionResult>(prompt, { maxTokens: 4000 });
    return {
      contractType: result.contractType || 'General Agreement',
      parties: Array.isArray(result.parties) ? result.parties : [],
      dates: result.dates && typeof result.dates === 'object' ? result.dates : {},
      clauses: Array.isArray(result.clauses) ? result.clauses : [],
      pagesText,
      rawText: text,
    };
  }
}
