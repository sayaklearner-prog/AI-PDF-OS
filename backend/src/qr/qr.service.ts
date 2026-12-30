import { Injectable, Logger, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import * as QRCode from 'qrcode';
import * as crypto from 'crypto';
import type { Request } from 'express';

export interface QrStyleOptions {
  fgColor?: string;
  bgColor?: string;
  errorLevel?: 'L' | 'M' | 'Q' | 'H';
  width?: number;
  margin?: number;
}

export interface CreateQrInput extends QrStyleOptions {
  documentId: string;
  label?: string;
  expiresAt?: string | null;
  password?: string | null;
  baseUrl?: string | null;
  pageIndex?: number | null;
}

export interface UpdateQrInput extends QrStyleOptions {
  label?: string;
  isActive?: boolean;
  expiresAt?: string | null;
  password?: string | null;
  removePassword?: boolean;
  baseUrl?: string | null;
}

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const VALID_ERROR_LEVELS = new Set(['L', 'M', 'Q', 'H']);

@Injectable()
export class QrService {
  private readonly logger = new Logger(QrService.name);
  private readonly accessSecret: string;

  constructor(private readonly prisma: PrismaService) {
    this.accessSecret =
      process.env.QR_ACCESS_SECRET ||
      crypto.createHash('sha256').update(`${process.cwd()}:pdf-os-qr-v2`).digest('hex');
  }

  resolveBaseUrl(req?: Request, overrideBaseUrl?: string | null): string {
    if (overrideBaseUrl && overrideBaseUrl.trim()) {
      const candidate = overrideBaseUrl.trim().replace(/\/$/, '');
      try {
        const parsed = new URL(candidate);
        if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
          return candidate;
        }
      } catch {
        // Fall through to env / request resolution
      }
    }

    const envBase = process.env.PUBLIC_API_URL || process.env.RENDER_EXTERNAL_URL;
    if (envBase && envBase.trim()) {
      return envBase.trim().replace(/\/$/, '');
    }

    if (req) {
      const proto =
        (req.headers['x-forwarded-proto'] as string)?.split(',')[0]?.trim() || req.protocol || 'http';
      const host =
        (req.headers['x-forwarded-host'] as string)?.split(',')[0]?.trim() || req.get('host');
      if (host) {
        return `${proto}://${host}`.replace(/\/$/, '');
      }
    }

    return `http://localhost:${process.env.PORT ?? 3001}`;
  }

  generateToken(): string {
    return `qr_${crypto.randomBytes(6).toString('base64url')}`;
  }

  sanitizeStyle(options?: QrStyleOptions) {
    const fgColor = options?.fgColor && HEX_COLOR_RE.test(options.fgColor) ? options.fgColor : '#0f172a';
    const bgColor = options?.bgColor && HEX_COLOR_RE.test(options.bgColor) ? options.bgColor : '#ffffff';
    const errorLevel =
      options?.errorLevel && VALID_ERROR_LEVELS.has(options.errorLevel)
        ? options.errorLevel
        : 'M';
    const width = Math.min(2048, Math.max(128, Number(options?.width) || 512));
    // ISO 18004 recommends >= 4 modules quiet zone for reliable scanning across phone cameras & print
    const margin = Math.min(10, Math.max(4, Number.isFinite(options?.margin) ? Number(options?.margin) : 4));
    return { fgColor, bgColor, errorLevel, width, margin } as const;
  }

  getContrastRatio(fgHex: string, bgHex: string): number {
    const relLum = (hex: string) => {
      const clean = HEX_COLOR_RE.test(hex) ? hex.slice(1) : '000000';
      const channels = [0, 2, 4].map((i) => {
        const v = parseInt(clean.slice(i, i + 2), 16) / 255;
        return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
      });
      return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
    };
    const l1 = relLum(fgHex);
    const l2 = relLum(bgHex);
    const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    return Math.round(ratio * 10) / 10;
  }

  hashPassword(password: string): string {
    const salt = crypto.randomBytes(16).toString('hex');
    const derived = crypto.scryptSync(password, salt, 64).toString('hex');
    return `${salt}:${derived}`;
  }

  verifyPassword(password: string, storedHash: string): boolean {
    const parts = storedHash.split(':');
    if (parts.length !== 2) return false;
    const [salt, keyHex] = parts;
    const keyBuf = Buffer.from(keyHex, 'hex');
    const derived = crypto.scryptSync(password, salt, keyBuf.length);
    if (keyBuf.length !== derived.length) return false;
    return crypto.timingSafeEqual(keyBuf, derived);
  }

  createAccessToken(qrToken: string, ttlSeconds = 3600): string {
    const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
    const payload = `${qrToken}:${exp}`;
    const sig = crypto.createHmac('sha256', this.accessSecret).update(payload).digest('base64url');
    return `${exp}.${sig}`;
  }

  verifyAccessToken(qrToken: string, accessToken?: string): boolean {
    if (!accessToken) return false;
    const [expStr, sig] = accessToken.split('.');
    const exp = Number(expStr);
    if (!exp || !sig || exp < Math.floor(Date.now() / 1000)) return false;
    const payload = `${qrToken}:${exp}`;
    const expected = crypto.createHmac('sha256', this.accessSecret).update(payload).digest('base64url');
    const a = Buffer.from(sig);
    const b = Buffer.from(expected);
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  }

  parseUserAgent(ua?: string): { device: string; browser: string; os: string } {
    const s = (ua || '').toLowerCase();
    let device = 'Desktop';
    if (/ipad|tablet|playbook|silk/.test(s) || (/android/.test(s) && !/mobile/.test(s))) {
      device = 'Tablet';
    } else if (/iphone|ipod|android.*mobile|windows phone|blackberry|opera mini|mobile/.test(s)) {
      device = 'Mobile';
    }

    let os = 'Unknown OS';
    if (/iphone|ipad|ipod/.test(s)) os = 'iOS';
    else if (/android/.test(s)) os = 'Android';
    else if (/mac os x|macintosh/.test(s)) os = 'macOS';
    else if (/windows/.test(s)) os = 'Windows';
    else if (/linux/.test(s)) os = 'Linux';
    else if (/curl|wget|python|postman|node/.test(s)) os = 'API Client';

    let browser = 'Unknown';
    if (/edg\//.test(s)) browser = 'Edge';
    else if (/opr\/|opera/.test(s)) browser = 'Opera';
    else if (/crios|chrome/.test(s)) browser = 'Chrome';
    else if (/fxios|firefox/.test(s)) browser = 'Firefox';
    else if (/safari/.test(s) && !/chrome/.test(s)) browser = 'Safari';
    else if (/curl/.test(s)) browser = 'cURL';

    return { device, browser, os };
  }

  async generateQrDataUrl(targetUrl: string, options?: QrStyleOptions): Promise<string> {
    const style = this.sanitizeStyle(options);
    return QRCode.toDataURL(targetUrl, {
      errorCorrectionLevel: style.errorLevel,
      width: style.width,
      margin: style.margin,
      color: {
        dark: style.fgColor,
        light: style.bgColor,
      },
    });
  }

  async generateQrPngBuffer(targetUrl: string, options?: QrStyleOptions): Promise<Buffer> {
    const style = this.sanitizeStyle(options);
    return QRCode.toBuffer(targetUrl, {
      type: 'png',
      errorCorrectionLevel: style.errorLevel,
      width: style.width,
      margin: style.margin,
      color: {
        dark: style.fgColor,
        light: style.bgColor,
      },
    });
  }

  async generateQrSvg(targetUrl: string, options?: QrStyleOptions): Promise<string> {
    const style = this.sanitizeStyle(options);
    return QRCode.toString(targetUrl, {
      type: 'svg',
      errorCorrectionLevel: style.errorLevel,
      width: style.width,
      margin: style.margin,
      color: {
        dark: style.fgColor,
        light: style.bgColor,
      },
    });
  }

  // Backward-compatible stamp helper
  async generateQrStamp(
    token: string,
    baseUrl?: string,
    options?: QrStyleOptions,
  ): Promise<string> {
    const url = `${(baseUrl || this.resolveBaseUrl()).replace(/\/$/, '')}/q/${token}`;
    this.logger.log(`Generating QR stamp pointing to: ${url}`);
    return this.generateQrDataUrl(url, options);
  }

  async createCampaign(input: CreateQrInput, req?: Request, ownerId?: string) {
    const doc = await this.prisma.document.findFirst({
      where: ownerId ? { id: input.documentId, ownerId } : { id: input.documentId },
      select: { id: true, title: true },
    });
    if (!doc) {
      throw new NotFoundException(`Document ${input.documentId} not found.`);
    }

    const token = this.generateToken();
    const baseUrl = this.resolveBaseUrl(req, input.baseUrl);
    const redirectUrl = `${baseUrl}/q/${token}`;
    const style = this.sanitizeStyle(input);

    let expiresAt: Date | null = null;
    if (input.expiresAt) {
      const parsed = new Date(input.expiresAt);
      if (Number.isNaN(parsed.getTime())) {
        throw new BadRequestException('Invalid expiresAt date format.');
      }
      expiresAt = parsed;
    }

    const passwordHash =
      input.password && input.password.trim().length > 0
        ? this.hashPassword(input.password.trim())
        : null;

    const record = await this.prisma.qrIntelligence.create({
      data: {
        documentId: doc.id,
        qrToken: token,
        label: input.label?.trim() || doc.title,
        pageIndex: typeof input.pageIndex === 'number' ? input.pageIndex : null,
        redirectUrl,
        scanCount: 0,
        isActive: true,
        expiresAt,
        passwordHash,
        fgColor: style.fgColor,
        bgColor: style.bgColor,
        errorLevel: style.errorLevel,
      },
      include: {
        document: {
          select: { id: true, title: true, fileSize: true, pageCount: true, createdAt: true },
        },
      },
    });

    const qrCodeDataUrl = await this.generateQrDataUrl(redirectUrl, style);
    const svgMarkup = await this.generateQrSvg(redirectUrl, style);

    return this.serializeCampaign(record, baseUrl, qrCodeDataUrl, svgMarkup);
  }

  async listCampaigns(req?: Request, ownerId?: string) {
    const records = await this.prisma.qrIntelligence.findMany({
      where: ownerId ? { document: { ownerId } } : undefined,
      include: {
        document: {
          select: { id: true, title: true, fileSize: true, pageCount: true, createdAt: true },
        },
        scans: {
          orderBy: { scannedAt: 'desc' },
          take: 10,
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    const defaultBaseUrl = this.resolveBaseUrl(req);
    const results = await Promise.all(
      records.map(async (r) => {
        const scanUrl = this.getCampaignScanUrl(r.qrToken, r.redirectUrl, defaultBaseUrl);
        const qrCodeDataUrl = await this.generateQrDataUrl(scanUrl, {
          fgColor: r.fgColor,
          bgColor: r.bgColor,
          errorLevel: (r.errorLevel as 'L' | 'M' | 'Q' | 'H') || 'M',
          width: 320,
          margin: 4,
        });
        return this.serializeCampaign(r, scanUrl.replace(/\/(q|qr\/s)\/[^/]+$/, ''), qrCodeDataUrl);
      }),
    );

    return results;
  }

  async getCampaignByToken(token: string) {
    return this.prisma.qrIntelligence.findUnique({
      where: { qrToken: token },
      include: {
        document: true,
      },
    });
  }

  getCampaignScanUrl(token: string, storedRedirectUrl: string, fallbackBaseUrl: string): string {
    // Prefer the stored URL when it points to a real public/LAN host, otherwise use live request host
    if (storedRedirectUrl) {
      try {
        const parsed = new URL(storedRedirectUrl);
        const isLocal = parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
        if (!isLocal || fallbackBaseUrl.includes('localhost') || fallbackBaseUrl.includes('127.0.0.1')) {
          return `${parsed.origin}/q/${token}`;
        }
      } catch {
        // ignore invalid stored URL
      }
    }
    return `${fallbackBaseUrl.replace(/\/$/, '')}/q/${token}`;
  }

  async updateCampaign(token: string, input: UpdateQrInput, req?: Request, ownerId?: string) {
    const existing = await this.prisma.qrIntelligence.findFirst({
      where: ownerId ? { qrToken: token, document: { ownerId } } : { qrToken: token },
    });
    if (!existing) {
      throw new NotFoundException(`QR campaign ${token} not found.`);
    }

    const data: Record<string, any> = {};
    if (typeof input.label === 'string') data.label = input.label.trim() || existing.label;
    if (typeof input.isActive === 'boolean') data.isActive = input.isActive;
    if (input.expiresAt !== undefined) {
      if (!input.expiresAt) {
        data.expiresAt = null;
      } else {
        const parsed = new Date(input.expiresAt);
        if (Number.isNaN(parsed.getTime())) {
          throw new BadRequestException('Invalid expiresAt date format.');
        }
        data.expiresAt = parsed;
      }
    }
    if (input.removePassword) {
      data.passwordHash = null;
    } else if (input.password && input.password.trim().length > 0) {
      data.passwordHash = this.hashPassword(input.password.trim());
    }
    if (input.fgColor && HEX_COLOR_RE.test(input.fgColor)) data.fgColor = input.fgColor;
    if (input.bgColor && HEX_COLOR_RE.test(input.bgColor)) data.bgColor = input.bgColor;
    if (input.errorLevel && VALID_ERROR_LEVELS.has(input.errorLevel)) data.errorLevel = input.errorLevel;
    if (input.baseUrl && input.baseUrl.trim()) {
      const base = this.resolveBaseUrl(req, input.baseUrl);
      data.redirectUrl = `${base}/q/${token}`;
    }

    const updated = await this.prisma.qrIntelligence.update({
      where: { qrToken: token },
      data,
      include: {
        document: {
          select: { id: true, title: true, fileSize: true, pageCount: true, createdAt: true },
        },
        scans: {
          orderBy: { scannedAt: 'desc' },
          take: 10,
        },
      },
    });

    const baseUrl = this.resolveBaseUrl(req, input.baseUrl);
    const scanUrl = this.getCampaignScanUrl(updated.qrToken, updated.redirectUrl, baseUrl);
    const qrCodeDataUrl = await this.generateQrDataUrl(scanUrl, {
      fgColor: updated.fgColor,
      bgColor: updated.bgColor,
      errorLevel: (updated.errorLevel as 'L' | 'M' | 'Q' | 'H') || 'M',
      width: 512,
      margin: 4,
    });

    return this.serializeCampaign(updated, scanUrl.replace(/\/(q|qr\/s)\/[^/]+$/, ''), qrCodeDataUrl);
  }

  async deleteCampaign(token: string, ownerId?: string) {
    const existing = await this.prisma.qrIntelligence.findFirst({
      where: ownerId ? { qrToken: token, document: { ownerId } } : { qrToken: token },
    });
    if (!existing) {
      throw new NotFoundException(`QR campaign ${token} not found.`);
    }
    await this.prisma.qrIntelligence.delete({ where: { qrToken: token } });
    return { deleted: true, token };
  }

  async getStats(token: string, req?: Request, ownerId?: string) {
    const qrIntel = await this.prisma.qrIntelligence.findFirst({
      where: ownerId ? { qrToken: token, document: { ownerId } } : { qrToken: token },
      include: {
        document: {
          select: { id: true, title: true, fileSize: true, pageCount: true },
        },
        scans: {
          orderBy: { scannedAt: 'desc' },
          take: 200,
        },
      },
    });

    if (!qrIntel) {
      return {
        exists: false,
        token,
        scanCount: 0,
        scans: [],
        dailySeries: [],
        deviceBreakdown: [],
        browserBreakdown: [],
      };
    }

    const deviceCounts = new Map<string, number>();
    const browserCounts = new Map<string, number>();
    const dailyCounts = new Map<string, number>();

    for (const scan of qrIntel.scans) {
      const dev = scan.device || 'Unknown';
      deviceCounts.set(dev, (deviceCounts.get(dev) || 0) + 1);

      const br = scan.browser || 'Unknown';
      browserCounts.set(br, (browserCounts.get(br) || 0) + 1);

      const dayKey = scan.scannedAt.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
      dailyCounts.set(dayKey, (dailyCounts.get(dayKey) || 0) + 1);
    }

    const dailySeries = Array.from(dailyCounts.entries())
      .reverse()
      .map(([date, scans]) => ({ date, scans }));

    const deviceBreakdown = Array.from(deviceCounts.entries()).map(([name, value]) => ({
      name,
      value,
    }));

    const browserBreakdown = Array.from(browserCounts.entries()).map(([name, value]) => ({
      name,
      value,
    }));

    const baseUrl = this.resolveBaseUrl(req);
    const scanUrl = this.getCampaignScanUrl(qrIntel.qrToken, qrIntel.redirectUrl, baseUrl);
    const qrCodeDataUrl = await this.generateQrDataUrl(scanUrl, {
      fgColor: qrIntel.fgColor,
      bgColor: qrIntel.bgColor,
      errorLevel: (qrIntel.errorLevel as 'L' | 'M' | 'Q' | 'H') || 'M',
      width: 512,
      margin: 4,
    });

    const isExpired = Boolean(qrIntel.expiresAt && qrIntel.expiresAt.getTime() < Date.now());

    return {
      exists: true,
      id: qrIntel.id,
      token: qrIntel.qrToken,
      label: qrIntel.label || qrIntel.document.title,
      documentId: qrIntel.documentId,
      document: qrIntel.document,
      scanUrl,
      redirectUrl: scanUrl,
      qrCodeDataUrl,
      fgColor: qrIntel.fgColor,
      bgColor: qrIntel.bgColor,
      errorLevel: qrIntel.errorLevel,
      isActive: qrIntel.isActive,
      isExpired,
      expiresAt: qrIntel.expiresAt,
      hasPassword: Boolean(qrIntel.passwordHash),
      scanCount: qrIntel.scanCount,
      scans: qrIntel.scans.map((s) => ({
        id: s.id,
        date: s.scannedAt.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
        scannedAt: s.scannedAt,
        device: s.device || 'Unknown',
        browser: s.browser || 'Unknown',
        os: s.os || 'Unknown',
        location: [s.location, s.country].filter(Boolean).join(', ') || 'Direct Scan',
        scans: 1,
      })),
      dailySeries,
      deviceBreakdown,
      browserBreakdown,
    };
  }

  async logScan(
    token: string,
    meta: {
      device?: string;
      browser?: string;
      os?: string;
      userAgent?: string;
      location?: string;
      country?: string;
    },
  ): Promise<boolean> {
    this.logger.log(`Scan logged for token: ${token} (${meta.device || 'Unknown'} / ${meta.os || ''})`);
    try {
      const qrIntel = await this.prisma.qrIntelligence.findUnique({
        where: { qrToken: token },
      });

      if (!qrIntel) return false;

      await this.prisma.$transaction([
        this.prisma.qrIntelligence.update({
          where: { id: qrIntel.id },
          data: { scanCount: { increment: 1 } },
        }),
        this.prisma.qrScan.create({
          data: {
            qrIntelligenceId: qrIntel.id,
            device: meta.device || 'Unknown',
            browser: meta.browser || 'Unknown',
            os: meta.os || 'Unknown',
            userAgent: meta.userAgent ? meta.userAgent.slice(0, 300) : null,
            location: meta.location || 'Direct Link',
            country: meta.country || '',
          },
        }),
      ]);
      return true;
    } catch (err: any) {
      this.logger.warn(`Failed to log QR scan for ${token}: ${err?.message}`);
      return false;
    }
  }

  private serializeCampaign(
    record: any,
    baseUrl: string,
    qrCodeDataUrl: string,
    svgMarkup?: string,
  ) {
    const scanUrl = `${baseUrl.replace(/\/$/, '')}/q/${record.qrToken}`;
    const fgColor = record.fgColor || '#0f172a';
    const bgColor = record.bgColor || '#ffffff';
    const contrastRatio = this.getContrastRatio(fgColor, bgColor);
    const isExpired = Boolean(record.expiresAt && new Date(record.expiresAt).getTime() < Date.now());
    let isPublicHost = false;
    try {
      const h = new URL(scanUrl).hostname.toLowerCase();
      isPublicHost =
        h !== 'localhost' &&
        h !== '127.0.0.1' &&
        h !== '::1' &&
        !/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(h);
    } catch {
      isPublicHost = false;
    }

    return {
      id: record.id,
      documentId: record.documentId,
      token: record.qrToken,
      qrToken: record.qrToken,
      label: record.label || record.document?.title || 'QR Document',
      redirectUrl: scanUrl,
      scanUrl,
      qrCodeDataUrl,
      ...(svgMarkup ? { svgMarkup } : {}),
      scanCount: record.scanCount ?? 0,
      isActive: record.isActive ?? true,
      isExpired,
      expiresAt: record.expiresAt,
      hasPassword: Boolean(record.passwordHash),
      fgColor,
      bgColor,
      errorLevel: record.errorLevel || 'M',
      contrastRatio,
      isPublicHost,
      isHttps: scanUrl.startsWith('https://'),
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
      document: record.document || null,
      recentScans: (record.scans || []).map((s: any) => ({
        id: s.id,
        scannedAt: s.scannedAt,
        device: s.device,
        browser: s.browser,
        os: s.os,
        location: [s.location, s.country].filter(Boolean).join(', ') || 'Direct Scan',
      })),
    };
  }
}
