import {
  Injectable,
  Logger,
  BadRequestException,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { CloudStorageService } from '../storage/cloud-storage.service';
import { PDFDocument, StandardFonts, rgb, degrees } from 'pdf-lib';
import type { Request, Response } from 'express';
import * as fs from 'fs';
import * as path from 'path';

const MAX_DB_BLOB_BYTES = 15 * 1024 * 1024; // 15 MB default cap for inline DB blob storage

export interface WatermarkOptions {
  text: string;
  opacity?: number;
  fontSize?: number;
  color?: string;
  rotation?: number;
  position?: 'center' | 'top' | 'bottom' | 'tiled';
}

export interface StampQrOptions {
  qrPngBuffer: Buffer;
  pageMode?: 'first' | 'last' | 'all';
  corner?: 'bottom-right' | 'bottom-left' | 'top-right' | 'top-left';
  size?: number;
  caption?: string;
}

export interface OrganizePageOp {
  pageIndex: number; // 0-indexed
  rotation?: number; // additional degrees: 0, 90, 180, 270
}

const SAFE_DOC_ID_RE = /^[a-zA-Z0-9_-]+$/;

function hexToRgbTuple(hex?: string): [number, number, number] {
  if (!hex || !/^#[0-9a-fA-F]{6}$/.test(hex)) return [0.45, 0.48, 0.54];
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;
  return [r, g, b];
}

@Injectable()
export class DocumentsService {
  private readonly logger = new Logger(DocumentsService.name);
  private readonly uploadsDir = path.join(process.cwd(), 'uploads');

  constructor(
    private readonly prisma: PrismaService,
    private readonly cloudStorage: CloudStorageService,
  ) {
    if (!fs.existsSync(this.uploadsDir)) {
      fs.mkdirSync(this.uploadsDir, { recursive: true });
    }
  }

  private assertSafeDocId(docId: string): string {
    if (!docId || !SAFE_DOC_ID_RE.test(docId)) {
      throw new BadRequestException('Invalid document identifier.');
    }
    return docId;
  }

  getPdfPath(docId: string): string {
    this.assertSafeDocId(docId);
    return path.join(this.uploadsDir, `${docId}.pdf`);
  }

  getTextIndexPath(docId: string): string {
    this.assertSafeDocId(docId);
    return path.join(this.uploadsDir, `${docId}.json`);
  }

  hasFileOnDisk(docId: string): boolean {
    if (!SAFE_DOC_ID_RE.test(docId)) return false;
    return fs.existsSync(path.join(this.uploadsDir, `${docId}.pdf`));
  }

  async ensureDefaultUser() {
    let user = await this.prisma.user.findFirst();
    if (!user) {
      user = await this.prisma.user.create({
        data: { name: 'Admin', email: 'admin@pdfos.com' },
      });
    }
    return user;
  }

  async countPdfPages(buffer: Buffer): Promise<number> {
    try {
      const pdf = await PDFDocument.load(buffer, { ignoreEncryption: true });
      return pdf.getPageCount();
    } catch {
      return 1;
    }
  }

  async createAndStoreDocument(
    buffer: Buffer,
    originalname: string,
    customTitle?: string,
    customId?: string,
    ownerId?: string,
  ) {
    const docId = customId && SAFE_DOC_ID_RE.test(customId)
      ? customId
      : `doc_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
    const resolvedOwnerId = ownerId || (await this.ensureDefaultUser()).id;
    const pageCount = await this.countPdfPages(buffer);
    const title = customTitle?.trim() || originalname || 'Untitled.pdf';

    // Always write local disk cache
    await this.saveUploadedFile(buffer, docId);

    // Determine permanent storage tier: Supabase Storage -> DB fileBytes -> local disk
    const storageKey = `documents/${docId}.pdf`;
    let storageType = 'local';
    let savedStorageKey: string | null = null;
    let fileBytes: Uint8Array | null = null;

    if (this.cloudStorage.isConfigured()) {
      const ok = await this.cloudStorage.uploadPdf(storageKey, buffer);
      if (ok) {
        storageType = 'supabase';
        savedStorageKey = storageKey;
      }
    }

    const allowDbBlob = process.env.STORE_PDF_IN_DB !== 'false';
    if (storageType === 'local' && allowDbBlob && buffer.length <= MAX_DB_BLOB_BYTES) {
      storageType = 'database';
      fileBytes = new Uint8Array(buffer);
    }

    const existingOwner = await this.prisma.document.findUnique({
      where: { id: docId },
      select: { ownerId: true },
    });
    if (existingOwner && ownerId && existingOwner.ownerId !== ownerId) {
      throw new NotFoundException(`Document ${docId} not found.`);
    }

    const record = await this.prisma.document.upsert({
      where: { id: docId },
      create: {
        id: docId,
        title,
        fileUrl: `/uploads/${docId}.pdf`,
        fileSize: buffer.length,
        pageCount,
        storageType,
        storageKey: savedStorageKey,
        fileBytes: fileBytes ? Buffer.from(fileBytes) : null,
        ownerId: resolvedOwnerId,
      },
      update: {
        title,
        fileSize: buffer.length,
        pageCount,
        storageType,
        storageKey: savedStorageKey,
        ...(fileBytes ? { fileBytes: Buffer.from(fileBytes) } : {}),
      },
      select: {
        id: true,
        title: true,
        fileUrl: true,
        fileSize: true,
        pageCount: true,
        storageType: true,
        isStarred: true,
        createdAt: true,
        updatedAt: true,
        contractAnalysis: {
          select: {
            analysisStatus: true,
            progressPercentage: true,
            contractType: true,
            errorMessage: true,
            completedAt: true,
            _count: { select: { clauses: true } },
          },
        },
        qrAnalytics: {
          select: {
            id: true,
            qrToken: true,
            label: true,
            scanCount: true,
            isActive: true,
            expiresAt: true,
          },
        },
      },
    });

    return this.formatDocumentRecord(record);
  }

  async listDocuments(ownerId?: string) {
    const docs = await this.prisma.document.findMany({
      where: ownerId ? { ownerId } : undefined,
      select: {
        id: true,
        title: true,
        fileUrl: true,
        fileSize: true,
        pageCount: true,
        storageType: true,
        isStarred: true,
        createdAt: true,
        updatedAt: true,
        contractAnalysis: {
          select: {
            analysisStatus: true,
            progressPercentage: true,
            contractType: true,
            errorMessage: true,
            completedAt: true,
            clauses: {
              select: { riskSeverity: true },
            },
          },
        },
        qrAnalytics: {
          select: {
            id: true,
            qrToken: true,
            label: true,
            scanCount: true,
            isActive: true,
            expiresAt: true,
          },
        },
      },
      orderBy: { updatedAt: 'desc' },
    });

    return docs.map((d) => this.formatDocumentRecord(d));
  }

  async getDocument(docId: string, ownerId?: string) {
    this.assertSafeDocId(docId);
    const doc = await this.prisma.document.findFirst({
      where: ownerId ? { id: docId, ownerId } : { id: docId },
      select: {
        id: true,
        title: true,
        fileUrl: true,
        fileSize: true,
        pageCount: true,
        storageType: true,
        isStarred: true,
        createdAt: true,
        updatedAt: true,
        contractAnalysis: {
          select: {
            analysisStatus: true,
            progressPercentage: true,
            contractType: true,
            errorMessage: true,
            completedAt: true,
            clauses: {
              select: { riskSeverity: true },
            },
          },
        },
        qrAnalytics: {
          select: {
            id: true,
            qrToken: true,
            label: true,
            scanCount: true,
            isActive: true,
            expiresAt: true,
          },
        },
      },
    });
    if (!doc) throw new NotFoundException(`Document ${docId} not found.`);
    return this.formatDocumentRecord(doc);
  }

  async updateDocument(docId: string, data: { title?: string; isStarred?: boolean }, ownerId?: string) {
    this.assertSafeDocId(docId);
    const existing = await this.prisma.document.findFirst({
      where: ownerId ? { id: docId, ownerId } : { id: docId },
      select: { id: true },
    });
    if (!existing) throw new NotFoundException(`Document ${docId} not found.`);

    const updateData: Record<string, any> = {};
    if (typeof data.title === 'string' && data.title.trim()) {
      updateData.title = data.title.trim();
    }
    if (typeof data.isStarred === 'boolean') {
      updateData.isStarred = data.isStarred;
    }

    const updated = await this.prisma.document.update({
      where: { id: docId },
      data: updateData,
      select: {
        id: true,
        title: true,
        fileUrl: true,
        fileSize: true,
        pageCount: true,
        storageType: true,
        isStarred: true,
        createdAt: true,
        updatedAt: true,
        contractAnalysis: {
          select: {
            analysisStatus: true,
            progressPercentage: true,
            contractType: true,
            errorMessage: true,
            completedAt: true,
            clauses: { select: { riskSeverity: true } },
          },
        },
        qrAnalytics: {
          select: {
            id: true,
            qrToken: true,
            label: true,
            scanCount: true,
            isActive: true,
            expiresAt: true,
          },
        },
      },
    });

    return this.formatDocumentRecord(updated);
  }

  async deleteDocument(docId: string, ownerId?: string) {
    this.assertSafeDocId(docId);
    const existing = await this.prisma.document.findFirst({
      where: ownerId ? { id: docId, ownerId } : { id: docId },
      select: { id: true, storageKey: true },
    });
    if (!existing) throw new NotFoundException(`Document ${docId} not found.`);

    await this.prisma.document.delete({ where: { id: docId } });

    if (existing.storageKey && this.cloudStorage.isConfigured()) {
      await this.cloudStorage.deletePdf(existing.storageKey);
    }

    for (const filePath of [this.getPdfPath(docId), this.getTextIndexPath(docId)]) {
      try {
        if (fs.existsSync(filePath)) {
          await fs.promises.unlink(filePath);
        }
      } catch (err: any) {
        this.logger.warn(`Could not delete file ${filePath}: ${err.message}`);
      }
    }

    return { deleted: true, id: docId };
  }

  private formatDocumentRecord(doc: any) {
    const clauses: { riskSeverity: string | null }[] = doc.contractAnalysis?.clauses || [];
    const highRiskCount = clauses.filter((c) => {
      const s = (c.riskSeverity || '').toUpperCase();
      return s === 'HIGH' || s === 'CRITICAL';
    }).length;
    const totalQrScans = (doc.qrAnalytics || []).reduce(
      (sum: number, q: any) => sum + (q.scanCount || 0),
      0,
    );
    const fileExists =
      this.hasFileOnDisk(doc.id) ||
      doc.storageType === 'database' ||
      doc.storageType === 'supabase';

    return {
      id: doc.id,
      title: doc.title,
      fileUrl: doc.fileUrl,
      fileSizeBytes: doc.fileSize,
      fileSize:
        doc.fileSize >= 1024 * 1024
          ? `${(doc.fileSize / (1024 * 1024)).toFixed(2)} MB`
          : `${Math.max(1, Math.round(doc.fileSize / 1024))} KB`,
      pageCount: doc.pageCount || 1,
      storageType: doc.storageType || 'local',
      isStarred: doc.isStarred,
      createdAt: doc.createdAt,
      updatedAt: doc.updatedAt,
      fileExists,
      analysisStatus: doc.contractAnalysis?.analysisStatus || 'NONE',
      analysisProgress: doc.contractAnalysis?.progressPercentage || 0,
      contractType: doc.contractAnalysis?.contractType || null,
      clauseCount: doc.contractAnalysis?._count?.clauses ?? clauses.length,
      highRiskCount,
      qrCount: doc.qrAnalytics?.length || 0,
      totalQrScans,
      latestQrToken: doc.qrAnalytics?.[0]?.qrToken || null,
      qrCodes: doc.qrAnalytics || [],
    };
  }

  // Merge multiple PDF buffers together
  async mergeDocuments(buffers: Buffer[]): Promise<Buffer> {
    this.logger.log(`Merging ${buffers.length} documents...`);
    try {
      const mergedPdf = await PDFDocument.create();
      for (const buffer of buffers) {
        const srcPdf = await PDFDocument.load(buffer, { ignoreEncryption: true });
        const pages = await mergedPdf.copyPages(srcPdf, srcPdf.getPageIndices());
        pages.forEach((page) => mergedPdf.addPage(page));
      }
      const savedBytes = await mergedPdf.save();
      return Buffer.from(savedBytes);
    } catch (error: any) {
      this.logger.error('Error merging documents', error);
      throw new BadRequestException(`PDF Merge failed: ${error.message}`);
    }
  }

  // Parse human-friendly 1-indexed ranges like "1-3, 5" OR fallback 0-indexed comma list
  parsePageRanges(rangesStr: string, totalPages: number): number[] {
    if (!rangesStr || !rangesStr.trim()) {
      throw new BadRequestException('Please specify page ranges (e.g. "1-3, 5").');
    }

    const indices: number[] = [];
    const tokens = rangesStr.split(',').map((t) => t.trim()).filter(Boolean);
    for (const token of tokens) {
      if (token.includes('-')) {
        const [startRaw, endRaw] = token.split('-').map((n) => parseInt(n.trim(), 10));
        if (Number.isNaN(startRaw) || Number.isNaN(endRaw)) {
          throw new BadRequestException(`Invalid page range "${token}".`);
        }
        const lo = Math.max(1, Math.min(startRaw, endRaw));
        const hi = Math.min(totalPages, Math.max(startRaw, endRaw));
        for (let p = lo; p <= hi; p++) {
          indices.push(p - 1);
        }
      } else {
        const num = parseInt(token, 10);
        if (Number.isNaN(num)) {
          throw new BadRequestException(`Invalid page number "${token}".`);
        }
        if (num >= 1 && num <= totalPages) {
          indices.push(num - 1);
        }
      }
    }

    const unique = Array.from(new Set(indices));
    if (unique.length === 0) {
      throw new BadRequestException(`No valid pages found in "${rangesStr}". Document has ${totalPages} page(s).`);
    }
    return unique;
  }

  // Split a PDF by custom page ranges
  async splitDocument(buffer: Buffer, rangesStr: string): Promise<Buffer> {
    this.logger.log(`Splitting PDF using range "${rangesStr}"...`);
    try {
      const srcPdf = await PDFDocument.load(buffer, { ignoreEncryption: true });
      const total = srcPdf.getPageCount();
      const pageIndices = this.parsePageRanges(rangesStr, total);

      const newPdf = await PDFDocument.create();
      const pages = await newPdf.copyPages(srcPdf, pageIndices);
      pages.forEach((page) => newPdf.addPage(page));

      const savedBytes = await newPdf.save();
      return Buffer.from(savedBytes);
    } catch (error: any) {
      if (error instanceof BadRequestException) throw error;
      this.logger.error('Error splitting document', error);
      throw new BadRequestException(`PDF Split failed: ${error.message}`);
    }
  }

  // Compress a PDF by stripping metadata and re-encoding object streams
  async compressDocument(
    buffer: Buffer,
    quality: 'low' | 'medium' | 'high' | 'extreme',
  ): Promise<{ buffer: Buffer; originalSize: number; compressedSize: number; ratio: number }> {
    this.logger.log(`Compressing PDF with quality mode: ${quality}`);
    try {
      const doc = await PDFDocument.load(buffer, { ignoreEncryption: true });
      doc.setTitle('');
      doc.setAuthor('');
      doc.setSubject('');
      doc.setCreator('');
      doc.setProducer('');
      doc.setKeywords([]);

      const compressedBytes = await doc.save({
        useObjectStreams: true,
        addDefaultPage: false,
        objectsPerTick: quality === 'extreme' ? 100 : 50,
      });

      const originalSize = buffer.length;
      const compressedSize = compressedBytes.length;
      const ratio = originalSize > 0 ? Math.max(0, 1 - compressedSize / originalSize) : 0;

      return {
        buffer: Buffer.from(compressedBytes),
        originalSize,
        compressedSize,
        ratio,
      };
    } catch (error: any) {
      this.logger.error('Error compressing document', error);
      throw new BadRequestException(`PDF Compression failed: ${error.message}`);
    }
  }

  // Inject a polished text watermark overlay onto every page
  async addWatermark(buffer: Buffer, opts: WatermarkOptions): Promise<Buffer> {
    const text = (opts.text || 'CONFIDENTIAL').trim();
    const opacity = Math.min(1, Math.max(0.05, Number(opts.opacity) || 0.2));
    const fontSize = Math.min(144, Math.max(10, Number(opts.fontSize) || 48));
    const rotationDeg = Number.isFinite(opts.rotation) ? Number(opts.rotation) : 45;
    const [r, g, b] = hexToRgbTuple(opts.color);
    const position = opts.position || 'center';

    this.logger.log(`Injecting watermark "${text}" (${position}, opacity=${opacity})...`);
    try {
      const doc = await PDFDocument.load(buffer, { ignoreEncryption: true });
      const font = await doc.embedFont(StandardFonts.HelveticaBold);
      const pages = doc.getPages();
      const textWidth = font.widthOfTextAtSize(text, fontSize);

      for (const page of pages) {
        const { width, height } = page.getSize();
        const rad = (rotationDeg * Math.PI) / 180;

        if (position === 'tiled') {
          const tileSize = Math.max(14, Math.min(34, fontSize * 0.5));
          const tw = font.widthOfTextAtSize(text, tileSize);
          for (let y = 80; y < height; y += 160) {
            for (let x = 40; x < width; x += Math.max(180, tw + 70)) {
              page.drawText(text, {
                x,
                y,
                size: tileSize,
                font,
                color: rgb(r, g, b),
                opacity,
                rotate: degrees(rotationDeg),
              });
            }
          }
        } else {
          const cx = width / 2;
          const cy =
            position === 'top' ? height - 90 : position === 'bottom' ? 70 : height / 2;
          const x = cx - (textWidth / 2) * Math.cos(rad);
          const y = cy - (textWidth / 2) * Math.sin(rad) - fontSize / 3;
          page.drawText(text, {
            x,
            y,
            size: fontSize,
            font,
            color: rgb(r, g, b),
            opacity,
            rotate: degrees(rotationDeg),
          });
        }
      }

      const savedBytes = await doc.save();
      return Buffer.from(savedBytes);
    } catch (error: any) {
      this.logger.error('Error injecting watermark', error);
      throw new BadRequestException(`Watermark injection failed: ${error.message}`);
    }
  }

  // Embed a crisp QR code stamp card onto PDF pages
  async stampQrOnPdf(buffer: Buffer, opts: StampQrOptions): Promise<Buffer> {
    try {
      const doc = await PDFDocument.load(buffer, { ignoreEncryption: true });
      const qrImage = await doc.embedPng(opts.qrPngBuffer);
      const font = await doc.embedFont(StandardFonts.HelveticaBold);
      const pages = doc.getPages();
      if (pages.length === 0) throw new BadRequestException('PDF has no pages.');

      const qrSize = Math.min(180, Math.max(48, Number(opts.size) || 90));
      const pad = 8;
      const caption = opts.caption?.trim() || '';
      const captionHeight = caption ? 14 : 0;
      const cardW = qrSize + pad * 2;
      const cardH = qrSize + pad * 2 + captionHeight;
      const margin = 20;
      const corner = opts.corner || 'bottom-right';
      const pageMode = opts.pageMode || 'first';

      const targetIndexes =
        pageMode === 'all'
          ? pages.map((_, i) => i)
          : pageMode === 'last'
            ? [pages.length - 1]
            : [0];

      for (const idx of targetIndexes) {
        const page = pages[idx];
        const { width, height } = page.getSize();
        const x = corner.includes('right') ? width - cardW - margin : margin;
        const y = corner.includes('top') ? height - cardH - margin : margin;

        // Crisp white card with subtle border
        page.drawRectangle({
          x,
          y,
          width: cardW,
          height: cardH,
          color: rgb(1, 1, 1),
          borderColor: rgb(0.82, 0.85, 0.9),
          borderWidth: 1,
        });

        page.drawImage(qrImage, {
          x: x + pad,
          y: y + pad + captionHeight,
          width: qrSize,
          height: qrSize,
        });

        if (caption) {
          const capSize = 7;
          const capWidth = font.widthOfTextAtSize(caption, capSize);
          page.drawText(caption, {
            x: x + Math.max(4, (cardW - capWidth) / 2),
            y: y + 6,
            size: capSize,
            font,
            color: rgb(0.15, 0.2, 0.3),
          });
        }
      }

      const savedBytes = await doc.save();
      return Buffer.from(savedBytes);
    } catch (error: any) {
      if (error instanceof BadRequestException) throw error;
      this.logger.error('Failed to stamp QR onto PDF', error);
      throw new BadRequestException(`QR PDF stamping failed: ${error.message}`);
    }
  }

  // Convert uploaded PNG/JPEG images into a clean multi-page PDF
  async imagesToPdf(
    files: Array<{ buffer: Buffer; mimetype: string; originalname: string }>,
    pageMode: 'a4' | 'fit' = 'a4',
  ): Promise<Buffer> {
    if (!files || files.length === 0) {
      throw new BadRequestException('Please upload at least one PNG or JPEG image.');
    }
    const pdfDoc = await PDFDocument.create();
    for (const file of files) {
      const mime = (file.mimetype || '').toLowerCase();
      const name = (file.originalname || '').toLowerCase();
      let embedded;
      if (mime.includes('png') || name.endsWith('.png')) {
        embedded = await pdfDoc.embedPng(file.buffer);
      } else if (mime.includes('jpeg') || mime.includes('jpg') || name.endsWith('.jpg') || name.endsWith('.jpeg')) {
        embedded = await pdfDoc.embedJpg(file.buffer);
      } else {
        throw new BadRequestException(`Unsupported image format: ${file.originalname}. Use PNG or JPEG.`);
      }

      if (pageMode === 'fit') {
        const page = pdfDoc.addPage([embedded.width, embedded.height]);
        page.drawImage(embedded, { x: 0, y: 0, width: embedded.width, height: embedded.height });
      } else {
        // Standard A4 portrait (595 x 842) or landscape if wider
        const isLandscape = embedded.width > embedded.height;
        const pageW = isLandscape ? 841.89 : 595.28;
        const pageH = isLandscape ? 595.28 : 841.89;
        const pad = 28;
        const scale = Math.min((pageW - pad * 2) / embedded.width, (pageH - pad * 2) / embedded.height);
        const drawW = embedded.width * scale;
        const drawH = embedded.height * scale;
        const page = pdfDoc.addPage([pageW, pageH]);
        page.drawImage(embedded, {
          x: (pageW - drawW) / 2,
          y: (pageH - drawH) / 2,
          width: drawW,
          height: drawH,
        });
      }
    }
    const bytes = await pdfDoc.save();
    return Buffer.from(bytes);
  }

  // Reorder, delete, and/or rotate pages
  async organizePages(buffer: Buffer, ops: OrganizePageOp[]): Promise<Buffer> {
    if (!Array.isArray(ops) || ops.length === 0) {
      throw new BadRequestException('At least one page must remain in the document.');
    }
    const srcPdf = await PDFDocument.load(buffer, { ignoreEncryption: true });
    const total = srcPdf.getPageCount();
    const outPdf = await PDFDocument.create();

    for (const op of ops) {
      const idx = Number(op.pageIndex);
      if (!Number.isInteger(idx) || idx < 0 || idx >= total) {
        throw new BadRequestException(`Invalid page index ${op.pageIndex} (total pages: ${total}).`);
      }
      const [copied] = await outPdf.copyPages(srcPdf, [idx]);
      const extraRot = Number(op.rotation) || 0;
      if (extraRot !== 0) {
        const currentRot = copied.getRotation().angle;
        copied.setRotation(degrees((currentRot + extraRot) % 360));
      }
      outPdf.addPage(copied);
    }

    const bytes = await outPdf.save();
    return Buffer.from(bytes);
  }

  async saveUploadedFile(buffer: Buffer, docId: string): Promise<string> {
    const filePath = this.getPdfPath(docId);
    this.logger.log(`Saving uploaded PDF file to disk: ${filePath}`);
    await fs.promises.writeFile(filePath, buffer);
    return filePath;
  }

  async getFileBuffer(docId: string): Promise<Buffer> {
    const filePath = this.getPdfPath(docId);

    // 1. Fast local disk cache
    if (fs.existsSync(filePath)) {
      return fs.promises.readFile(filePath);
    }

    // 2. Restore automatically from Supabase Storage or DB blob (survives Render restarts!)
    const doc = await this.prisma.document.findUnique({
      where: { id: docId },
      select: { storageType: true, storageKey: true, fileBytes: true },
    });

    if (doc?.storageKey && this.cloudStorage.isConfigured()) {
      const cloudBuf = await this.cloudStorage.downloadPdf(doc.storageKey);
      if (cloudBuf && cloudBuf.length > 0) {
        await this.saveUploadedFile(cloudBuf, docId).catch(() => {});
        return cloudBuf;
      }
    }

    if (doc?.fileBytes) {
      const dbBuf = Buffer.from(doc.fileBytes);
      if (dbBuf.length > 0) {
        await this.saveUploadedFile(dbBuf, docId).catch(() => {});
        return dbBuf;
      }
    }

    throw new NotFoundException('File does not exist in local or cloud storage.');
  }

  // RFC 7233 range-aware PDF streaming for iOS Safari, Android Chrome, and desktop browsers
  sendPdfWithRanges(
    req: Request,
    res: Response,
    buffer: Buffer,
    rawTitle: string,
    asAttachment = false,
  ) {
    const clean = (rawTitle || 'document.pdf').replace(/["\r\n]/g, '').trim() || 'document.pdf';
    const filename = clean.toLowerCase().endsWith('.pdf') ? clean : `${clean}.pdf`;
    const asciiFallback = filename.replace(/[^\x20-\x7E]/g, '_');
    const encodedUtf8 = encodeURIComponent(filename);
    const total = buffer.length;

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader(
      'Content-Disposition',
      `${asAttachment ? 'attachment' : 'inline'}; filename="${asciiFallback}"; filename*=UTF-8''${encodedUtf8}`,
    );

    const range = req.headers.range;
    if (range && range.startsWith('bytes=')) {
      const [startStr, endStr] = range.replace('bytes=', '').split('-');
      const start = parseInt(startStr, 10);
      const end = endStr ? parseInt(endStr, 10) : total - 1;
      if (Number.isNaN(start) || Number.isNaN(end) || start > end || start >= total) {
        res.setHeader('Content-Range', `bytes */${total}`);
        return res.status(416).end();
      }
      const safeEnd = Math.min(end, total - 1);
      const chunk = buffer.subarray(start, safeEnd + 1);
      res.status(206);
      res.setHeader('Content-Range', `bytes ${start}-${safeEnd}/${total}`);
      res.setHeader('Content-Length', chunk.length.toString());
      return res.send(chunk);
    }

    res.setHeader('Content-Length', total.toString());
    return res.send(buffer);
  }
}
