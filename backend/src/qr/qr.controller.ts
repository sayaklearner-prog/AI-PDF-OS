import {
  Controller,
  Post,
  Body,
  Get,
  Patch,
  Delete,
  Param,
  Query,
  Res,
  Req,
  NotFoundException,
  UseGuards,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { QrService } from './qr.service';
import { DocumentsService } from '../documents/documents.service';
import { AuthGuard } from '../auth/auth.guard';
import type { AuthenticatedRequest } from '../auth/auth.guard';

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes < 1024) return `${bytes || 0} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function renderStatusPage(opts: {
  title: string;
  heading: string;
  message: string;
  accent?: string;
  badge?: string;
  extraHtml?: string;
}): string {
  const accent = opts.accent || '#6366f1';
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(opts.title)} — PDF OS</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Inter, sans-serif;
      background: radial-gradient(circle at top, #1e1b4b 0%, #09090b 65%);
      color: #f8fafc;
      padding: 20px;
    }
    .card {
      width: 100%;
      max-width: 440px;
      background: rgba(15, 23, 42, 0.85);
      border: 1px solid rgba(255, 255, 255, 0.1);
      border-radius: 20px;
      padding: 36px 28px;
      text-align: center;
      backdrop-filter: blur(18px);
      box-shadow: 0 24px 60px rgba(0, 0, 0, 0.55);
    }
    .logo {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      font-weight: 800;
      font-size: 14px;
      letter-spacing: 0.04em;
      color: #cbd5e1;
      margin-bottom: 24px;
    }
    .logo-mark {
      width: 28px;
      height: 28px;
      border-radius: 8px;
      background: linear-gradient(135deg, #6366f1, #06b6d4);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      color: #fff;
      font-weight: 900;
    }
    .badge {
      display: inline-block;
      padding: 4px 12px;
      border-radius: 999px;
      font-size: 11px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      background: ${accent}22;
      color: ${accent};
      border: 1px solid ${accent}44;
      margin-bottom: 14px;
    }
    h1 { font-size: 22px; font-weight: 800; margin-bottom: 10px; line-height: 1.25; }
    p { font-size: 14px; color: #94a3b8; line-height: 1.6; }
    input[type="password"] {
      width: 100%;
      margin-top: 20px;
      padding: 13px 16px;
      border-radius: 12px;
      border: 1px solid rgba(255,255,255,0.14);
      background: rgba(2, 6, 23, 0.75);
      color: #fff;
      font-size: 15px;
      outline: none;
    }
    input[type="password"]:focus { border-color: #6366f1; box-shadow: 0 0 0 3px rgba(99,102,241,0.25); }
    button {
      width: 100%;
      margin-top: 12px;
      padding: 13px 18px;
      border-radius: 12px;
      border: none;
      background: linear-gradient(135deg, #6366f1, #8b5cf6);
      color: #fff;
      font-size: 14px;
      font-weight: 700;
      cursor: pointer;
    }
    button:hover { filter: brightness(1.08); }
    .err {
      margin-top: 12px;
      padding: 10px 12px;
      border-radius: 10px;
      background: rgba(239, 68, 68, 0.14);
      border: 1px solid rgba(239, 68, 68, 0.35);
      color: #fca5a5;
      font-size: 13px;
    }
    .footer { margin-top: 24px; font-size: 11px; color: #64748b; }
  </style>
</head>
<body>
  <div class="card">
    <div class="logo"><span class="logo-mark">P</span> PDF OS</div>
    ${opts.badge ? `<div class="badge">${escapeHtml(opts.badge)}</div>` : ''}
    <h1>${escapeHtml(opts.heading)}</h1>
    <p>${escapeHtml(opts.message)}</p>
    ${opts.extraHtml || ''}
    <div class="footer">Secured by PDF OS Dynamic QR Gateway</div>
  </div>
</body>
</html>`;
}

function renderViewerPage(opts: {
  title: string;
  label: string;
  fileSize: string;
  pageCount: number | null;
  scanCount: number;
  pdfInlineUrl: string;
  pdfDownloadUrl: string;
  expiresAt: string | null;
}): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="robots" content="noindex, nofollow" />
  <meta property="og:title" content="${escapeHtml(opts.label)}" />
  <meta property="og:description" content="Open or download ${escapeHtml(opts.title)} (${escapeHtml(opts.fileSize)}) via PDF OS Dynamic QR." />
  <meta property="og:type" content="website" />
  <title>${escapeHtml(opts.label)} — PDF OS</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      min-height: 100vh;
      display: flex;
      flex-direction: column;
      background: #09090b;
      color: #f8fafc;
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Inter, sans-serif;
    }
    header {
      position: sticky;
      top: 0;
      z-index: 20;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 14px 20px;
      background: rgba(15, 23, 42, 0.92);
      border-bottom: 1px solid rgba(255, 255, 255, 0.08);
      backdrop-filter: blur(16px);
    }
    .brand { display: flex; align-items: center; gap: 12px; min-width: 0; flex: 1; }
    .mark {
      width: 36px; height: 36px; border-radius: 10px; flex-shrink: 0;
      background: linear-gradient(135deg, #6366f1, #06b6d4);
      display: flex; align-items: center; justify-content: center;
      font-weight: 900; font-size: 16px; color: #fff;
    }
    .meta { min-width: 0; }
    .title {
      font-size: 15px; font-weight: 700; color: #fff;
      white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
    }
    .sub {
      font-size: 12px; color: #94a3b8; display: flex; flex-wrap: wrap; gap: 8px; margin-top: 2px;
    }
    .pill {
      display: inline-flex; align-items: center; gap: 4px;
      color: #34d399; font-weight: 600;
    }
    .actions { display: flex; align-items: center; gap: 8px; flex-shrink: 0; }
    .btn {
      display: inline-flex; align-items: center; justify-content: center; gap: 6px;
      padding: 9px 14px; border-radius: 10px; font-size: 13px; font-weight: 600;
      text-decoration: none; cursor: pointer; border: 1px solid rgba(255,255,255,0.12);
      transition: transform 0.12s ease, opacity 0.12s ease;
    }
    .btn:active { transform: scale(0.97); }
    .btn-ghost { background: rgba(255,255,255,0.06); color: #e2e8f0; }
    .btn-primary {
      background: linear-gradient(135deg, #6366f1, #8b5cf6);
      border-color: transparent; color: #fff;
    }
    main { flex: 1; display: flex; flex-direction: column; min-height: 0; }
    .frame-wrap { flex: 1; position: relative; min-height: calc(100vh - 68px); background: #1e293b; }
    iframe { width: 100%; height: calc(100vh - 68px); border: none; display: block; background: #fff; }
    .mobile-card {
      display: none;
      margin: 24px 16px;
      padding: 28px 22px;
      border-radius: 20px;
      background: rgba(15, 23, 42, 0.9);
      border: 1px solid rgba(255, 255, 255, 0.1);
      text-align: center;
    }
    .mobile-card h2 { font-size: 18px; margin-bottom: 8px; }
    .mobile-card p { font-size: 13px; color: #94a3b8; line-height: 1.5; margin-bottom: 20px; }
    .mobile-card .btn { width: 100%; margin-bottom: 10px; padding: 13px; font-size: 14px; }
    @media (max-width: 640px) {
      .frame-wrap { display: none; }
      .mobile-card { display: block; }
    }
  </style>
</head>
<body>
  <header>
    <div class="brand">
      <div class="mark">P</div>
      <div class="meta">
        <div class="title">${escapeHtml(opts.label)}</div>
        <div class="sub">
          <span class="pill">● Verified PDF</span>
          <span>${escapeHtml(opts.fileSize)}</span>
          ${opts.pageCount ? `<span>• ${opts.pageCount} page${opts.pageCount === 1 ? '' : 's'}</span>` : ''}
          <span>• ${opts.scanCount} scan${opts.scanCount === 1 ? '' : 's'}</span>
          ${opts.expiresAt ? `<span>• Expires ${escapeHtml(opts.expiresAt)}</span>` : ''}
        </div>
      </div>
    </div>
    <div class="actions">
      <a class="btn btn-ghost" href="${escapeHtml(opts.pdfInlineUrl)}" target="_blank" rel="noopener">Open Fullscreen</a>
      <a class="btn btn-primary" href="${escapeHtml(opts.pdfDownloadUrl)}">Download PDF</a>
    </div>
  </header>
  <main>
    <div class="mobile-card">
      <h2>${escapeHtml(opts.title)}</h2>
      <p>Your shared PDF is ready (${escapeHtml(opts.fileSize)}${opts.pageCount ? `, ${opts.pageCount} pages` : ''}). Tap below to view it directly in your browser or save a copy.</p>
      <a class="btn btn-primary" href="${escapeHtml(opts.pdfInlineUrl)}">Open PDF Viewer</a>
      <a class="btn btn-ghost" href="${escapeHtml(opts.pdfDownloadUrl)}">Download PDF</a>
    </div>
    <div class="frame-wrap">
      <iframe src="${escapeHtml(opts.pdfInlineUrl)}#view=FitH" title="${escapeHtml(opts.title)}"></iframe>
    </div>
  </main>
</body>
</html>`;
}

@Controller('qr')
export class QrController {
  constructor(
    private readonly qrService: QrService,
    private readonly documentsService: DocumentsService,
  ) {}

  @UseGuards(AuthGuard)
  @Get()
  async listCampaigns(@Req() req: AuthenticatedRequest) {
    return this.qrService.listCampaigns(req, req.user.id);
  }

  @UseGuards(AuthGuard)
  @Post('create')
  async createCampaign(
    @Body()
    body: {
      documentId: string;
      label?: string;
      expiresAt?: string | null;
      password?: string | null;
      fgColor?: string;
      bgColor?: string;
      errorLevel?: 'L' | 'M' | 'Q' | 'H';
      baseUrl?: string | null;
      pageIndex?: number | null;
    },
    @Req() req: AuthenticatedRequest,
  ) {
    return this.qrService.createCampaign(body, req, req.user.id);
  }

  @UseGuards(AuthGuard)
  @Post('generate')
  async generateQr(
    @Body()
    body: {
      token?: string;
      targetUrl?: string;
      fgColor?: string;
      bgColor?: string;
      errorLevel?: 'L' | 'M' | 'Q' | 'H';
      width?: number;
      baseUrl?: string;
    },
    @Req() req: Request,
  ) {
    const baseUrl = this.qrService.resolveBaseUrl(req, body.baseUrl);
    const url = body.targetUrl?.trim() || `${baseUrl}/q/${body.token || 'default_qr_lease'}`;
    const [dataUrl, svgMarkup] = await Promise.all([
      this.qrService.generateQrDataUrl(url, body),
      this.qrService.generateQrSvg(url, body),
    ]);
    return { dataUrl, svgMarkup, url };
  }

  @UseGuards(AuthGuard)
  @Get(':token/verify')
  async verifyCampaign(@Param('token') token: string, @Req() req: AuthenticatedRequest) {
    const campaign = await this.qrService.getCampaignByToken(token);
    if (!campaign || campaign.document.ownerId !== req.user.id) {
      return {
        ok: false,
        exists: false,
        reason: 'QR campaign not found in database.',
      };
    }

    const baseUrl = this.qrService.resolveBaseUrl(req);
    const scanUrl = this.qrService.getCampaignScanUrl(token, campaign.redirectUrl, baseUrl);
    const contrastRatio = this.qrService.getContrastRatio(campaign.fgColor, campaign.bgColor);
    const isExpired = Boolean(campaign.expiresAt && campaign.expiresAt.getTime() < Date.now());
    let fileReadable = false;
    let fileByteLength = 0;
    let validPdfHeader = false;
    try {
      const buf = await this.documentsService.getFileBuffer(campaign.documentId);
      fileReadable = buf.length > 0;
      fileByteLength = buf.length;
      validPdfHeader = buf.subarray(0, 5).toString() === '%PDF-';
    } catch {
      fileReadable = false;
    }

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

    const isHttps = scanUrl.startsWith('https://');
    const storageType = campaign.document.storageType || 'local';
    const isPersistent = storageType === 'supabase' || (storageType === 'database' && (process.env.DATABASE_URL || '').startsWith('postgres'));

    const issues: string[] = [];
    if (!campaign.isActive) issues.push('QR link is currently paused.');
    if (isExpired) issues.push('QR link has expired.');
    if (!fileReadable || !validPdfHeader) issues.push('Linked PDF file is missing or unreadable in storage.');
    if (!isPublicHost) issues.push('QR encodes a local/private URL — deploy backend on HTTPS (e.g., Render) to scan from anywhere.');
    else if (!isHttps) issues.push('QR uses HTTP instead of HTTPS — HTTPS is recommended for universal camera support.');
    if (contrastRatio < 4.5) issues.push(`Low QR color contrast (${contrastRatio}:1) — darken foreground or lighten background for reliable scanning.`);
    if (!isPersistent) issues.push('PDF is stored on temporary SQLite/local disk — configure PostgreSQL or Supabase Storage for permanent links.');

    return {
      ok: issues.length === 0,
      exists: true,
      token,
      scanUrl,
      checks: {
        isActive: campaign.isActive,
        isNotExpired: !isExpired,
        fileReadable,
        validPdfHeader,
        fileByteLength,
        isPublicHost,
        isHttps,
        contrastRatio,
        contrastOk: contrastRatio >= 4.5,
        quietZoneModules: 4,
        storageType,
        isPersistent,
      },
      issues,
    };
  }

  @UseGuards(AuthGuard)
  @Get(':token/image')
  async downloadQrImage(
    @Param('token') token: string,
    @Query('format') format: string,
    @Query('size') sizeStr: string,
    @Query('baseUrl') baseUrlOverride: string,
    @Res() res: Response,
    @Req() req: AuthenticatedRequest,
  ) {
    const campaign = await this.qrService.getCampaignByToken(token);
    if (!campaign || campaign.document.ownerId !== req.user.id) {
      throw new NotFoundException('QR campaign not found.');
    }

    const baseUrl = this.qrService.resolveBaseUrl(req, baseUrlOverride);
    const scanUrl = this.qrService.getCampaignScanUrl(token, campaign.redirectUrl, baseUrl);
    const style = {
      fgColor: campaign.fgColor,
      bgColor: campaign.bgColor,
      errorLevel: (campaign.errorLevel as 'L' | 'M' | 'Q' | 'H') || 'M',
      width: Number(sizeStr) || 1024,
      margin: 4,
    };

    const safeName = (campaign.label || campaign.document.title || token)
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .slice(0, 60);

    if (format === 'svg') {
      const svg = await this.qrService.generateQrSvg(scanUrl, style);
      res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${safeName}_qr.svg"`);
      return res.send(svg);
    }

    const png = await this.qrService.generateQrPngBuffer(scanUrl, style);
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Content-Disposition', `attachment; filename="${safeName}_qr.png"`);
    return res.send(png);
  }

  @UseGuards(AuthGuard)
  @Patch(':token')
  async updateCampaign(
    @Param('token') token: string,
    @Body() body: any,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.qrService.updateCampaign(token, body, req, req.user.id);
  }

  @UseGuards(AuthGuard)
  @Delete(':token')
  async deleteCampaign(@Param('token') token: string, @Req() req: AuthenticatedRequest) {
    return this.qrService.deleteCampaign(token, req.user.id);
  }

  @Post('scan')
  async logScan(
    @Body('token') token: string,
    @Body('device') device: string,
    @Body('location') location: string,
    @Body('country') country: string,
    @Req() req: Request,
  ) {
    const parsedUa = this.qrService.parseUserAgent(req.headers['user-agent']);
    const success = await this.qrService.logScan(token, {
      device: device || parsedUa.device,
      browser: parsedUa.browser,
      os: parsedUa.os,
      userAgent: req.headers['user-agent'],
      location: location || 'Web Client',
      country: country || '',
    });
    return { success };
  }

  @UseGuards(AuthGuard)
  @Get('stats/:token')
  async getStats(@Param('token') token: string, @Req() req: AuthenticatedRequest) {
    return this.qrService.getStats(token, req, req.user.id);
  }

  @Get('s/:token/pdf')
  async streamQrPdf(
    @Param('token') token: string,
    @Query('download') download: string,
    @Query('access') accessToken: string,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const campaign = await this.qrService.getCampaignByToken(token);
    if (!campaign) {
      return res
        .status(404)
        .send(
          renderStatusPage({
            title: 'Not Found',
            badge: '404 Not Found',
            heading: 'Document not found',
            message: 'This QR code is no longer linked to an active document.',
            accent: '#ef4444',
          }),
        );
    }

    if (!campaign.isActive) {
      return res
        .status(410)
        .send(
          renderStatusPage({
            title: 'Paused',
            badge: 'Campaign Paused',
            heading: 'Access temporarily paused',
            message: 'The document owner has paused this QR link. Please try again later.',
            accent: '#f59e0b',
          }),
        );
    }

    if (campaign.expiresAt && campaign.expiresAt.getTime() < Date.now()) {
      return res
        .status(410)
        .send(
          renderStatusPage({
            title: 'Expired',
            badge: 'Link Expired',
            heading: 'This QR link has expired',
            message: 'Request a refreshed QR code from the document owner to view this PDF.',
            accent: '#f59e0b',
          }),
        );
    }

    if (campaign.passwordHash && !this.qrService.verifyAccessToken(token, accessToken)) {
      return res.status(401).send(
        renderStatusPage({
          title: 'Protected Document',
          badge: 'Password Required',
          heading: 'Enter passcode to view',
          message: `Unlock "${campaign.label || campaign.document.title}" with the shared password.`,
          extraHtml: `<form method="POST" action="/qr/s/${escapeHtml(token)}/unlock">
            <input type="password" name="password" placeholder="Enter password..." required autofocus />
            <button type="submit">Unlock Document</button>
          </form>`,
        }),
      );
    }

    try {
      const buffer = await this.documentsService.getFileBuffer(campaign.documentId);
      res.setHeader('Cache-Control', 'no-store');
      return this.documentsService.sendPdfWithRanges(
        req,
        res,
        buffer,
        campaign.document.title || 'document.pdf',
        download === '1',
      );
    } catch {
      return res
        .status(404)
        .send(
          renderStatusPage({
            title: 'File Unavailable',
            badge: 'Storage Missing',
            heading: 'PDF file unavailable',
            message:
              'The PDF metadata exists, but the file is missing from server storage (free hosts may reset local disk on restart).',
            accent: '#ef4444',
          }),
        );
    }
  }

  @Post('s/:token/unlock')
  async unlockQr(
    @Param('token') token: string,
    @Body('password') password: string,
    @Res() res: Response,
  ) {
    const campaign = await this.qrService.getCampaignByToken(token);
    if (!campaign) {
      return res.status(404).send(
        renderStatusPage({
          title: 'Not Found',
          badge: '404',
          heading: 'QR link not found',
          message: 'This QR code does not match any active document.',
          accent: '#ef4444',
        }),
      );
    }

    if (!campaign.passwordHash || this.qrService.verifyPassword(password || '', campaign.passwordHash)) {
      const accessToken = this.qrService.createAccessToken(token, 3600);
      return res.redirect(303, `/qr/s/${encodeURIComponent(token)}?access=${encodeURIComponent(accessToken)}`);
    }

    return res.status(401).send(
      renderStatusPage({
        title: 'Wrong Password',
        badge: 'Access Denied',
        heading: 'Incorrect password',
        message: 'Please double-check the passcode and try again.',
        accent: '#ef4444',
        extraHtml: `<form method="POST" action="/qr/s/${escapeHtml(token)}/unlock">
          <div class="err">That password did not match.</div>
          <input type="password" name="password" placeholder="Try again..." required autofocus />
          <button type="submit">Unlock Document</button>
        </form>`,
      }),
    );
  }

  @Get('s/:token')
  async redirectGateway(
    @Param('token') token: string,
    @Query('access') accessToken: string,
    @Query('mode') mode: string,
    @Query('download') download: string,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const campaign = await this.qrService.getCampaignByToken(token);
    if (!campaign) {
      return res.status(404).send(
        renderStatusPage({
          title: 'QR Not Found',
          badge: '404 Not Found',
          heading: 'QR Code Not Found',
          message: 'This QR code link has been removed or never existed.',
          accent: '#ef4444',
        }),
      );
    }

    if (!campaign.isActive) {
      return res.status(410).send(
        renderStatusPage({
          title: 'Link Paused',
          badge: 'Paused',
          heading: 'This QR link is paused',
          message: 'The owner has temporarily disabled access to this document.',
          accent: '#f59e0b',
        }),
      );
    }

    if (campaign.expiresAt && campaign.expiresAt.getTime() < Date.now()) {
      return res.status(410).send(
        renderStatusPage({
          title: 'Link Expired',
          badge: 'Expired',
          heading: 'This QR link has expired',
          message: `Access ended on ${campaign.expiresAt.toLocaleDateString('en-US', {
            year: 'numeric',
            month: 'long',
            day: 'numeric',
          })}.`,
          accent: '#f59e0b',
        }),
      );
    }

    if (campaign.passwordHash && !this.qrService.verifyAccessToken(token, accessToken)) {
      return res.status(200).send(
        renderStatusPage({
          title: 'Password Required',
          badge: 'Protected PDF',
          heading: campaign.label || campaign.document.title,
          message: 'This document is password-protected. Enter the passcode to unlock it.',
          extraHtml: `<form method="POST" action="/qr/s/${escapeHtml(token)}/unlock">
            <input type="password" name="password" placeholder="Enter password..." required autofocus />
            <button type="submit">Unlock Document</button>
          </form>`,
        }),
      );
    }

    // Log scan only on landing visit (not when iframe fetches /pdf)
    const ua = req.headers['user-agent'] || '';
    const parsedUa = this.qrService.parseUserAgent(ua);
    const country =
      (req.headers['cf-ipcountry'] as string) ||
      (req.headers['x-vercel-ip-country'] as string) ||
      '';
    const city = (req.headers['x-vercel-ip-city'] as string) || '';
    await this.qrService.logScan(token, {
      device: parsedUa.device,
      browser: parsedUa.browser,
      os: parsedUa.os,
      userAgent: ua,
      location: city ? decodeURIComponent(city) : 'Direct QR Scan',
      country,
    });

    const queryParts = accessToken ? `access=${encodeURIComponent(accessToken)}` : '';
    const pdfInlineUrl = `/qr/s/${encodeURIComponent(token)}/pdf${queryParts ? `?${queryParts}` : ''}`;
    const pdfDownloadUrl = `/qr/s/${encodeURIComponent(token)}/pdf?download=1${queryParts ? `&${queryParts}` : ''}`;

    if (mode === 'raw' || download === '1') {
      return res.redirect(download === '1' ? pdfDownloadUrl : pdfInlineUrl);
    }

    const html = renderViewerPage({
      title: campaign.document.title,
      label: campaign.label || campaign.document.title,
      fileSize: formatBytes(campaign.document.fileSize),
      pageCount: campaign.document.pageCount,
      scanCount: campaign.scanCount + 1,
      pdfInlineUrl,
      pdfDownloadUrl,
      expiresAt: campaign.expiresAt
        ? campaign.expiresAt.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
        : null,
    });

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    return res.send(html);
  }
}
