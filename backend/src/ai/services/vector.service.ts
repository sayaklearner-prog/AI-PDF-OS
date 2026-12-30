import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../prisma.service';

@Injectable()
export class VectorService {
  private readonly logger = new Logger(VectorService.name);

  constructor(private readonly prisma: PrismaService) {}

  async searchClauses(documentId: string, query: string, topK = 5) {
    this.logger.log(`Searching clauses for: "${query}" in doc ${documentId}`);

    const analysis = await this.prisma.contractAnalysis.findUnique({
      where: { documentId },
      include: { clauses: true },
    });

    if (!analysis || !analysis.clauses.length) {
      return [];
    }

    const stopWords = new Set(['the', 'and', 'for', 'with', 'that', 'this', 'from', 'what', 'are', 'about', 'can', 'how', 'does']);
    const queryTerms = query
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((t) => t.length >= 2 && !stopWords.has(t));

    if (queryTerms.length === 0) {
      return analysis.clauses.slice(0, topK);
    }

    const scoredClauses = analysis.clauses.map((clause) => {
      let score = 0;
      const lowerText = clause.text.toLowerCase();
      const lowerTitle = (clause.title || '').toLowerCase();
      const lowerType = (clause.type || '').toLowerCase();

      for (const term of queryTerms) {
        if (lowerText.includes(term)) score += 1;
        if (lowerTitle.includes(term)) score += 3;
        if (lowerType.includes(term)) score += 2;
      }
      return { clause, score };
    });

    return scoredClauses
      .filter((sc) => sc.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, topK)
      .map((sc) => sc.clause);
  }
}
