import { Controller, Get, Req } from '@nestjs/common';
import type { Request } from 'express';
import { AppService } from './app.service';
import { PrismaService } from './prisma.service';
import { CloudStorageService } from './storage/cloud-storage.service';
import { EmailService } from './auth/email.service';
import * as os from 'os';

function getLanIp(): string | null {
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (net.family === 'IPv4' && !net.internal) {
        return net.address;
      }
    }
  }
  return null;
}

function isPublicUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase();
    if (host === 'localhost' || host === '127.0.0.1' || host === '::1') return false;
    if (/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host)) return false;
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

@Controller()
export class AppController {
  constructor(
    private readonly appService: AppService,
    private readonly prisma: PrismaService,
    private readonly cloudStorage: CloudStorageService,
    private readonly emailService: EmailService,
  ) {}

  @Get()
  getHello(): string {
    return this.appService.getHello();
  }

  @Get('health')
  async getHealth(@Req() req: Request) {
    let dbOk = false;
    let counts = { documents: 0, qrCodes: 0, scans: 0, analyses: 0 };
    try {
      const [documents, qrCodes, scans, analyses] = await Promise.all([
        this.prisma.document.count(),
        this.prisma.qrIntelligence.count(),
        this.prisma.qrScan.count(),
        this.prisma.contractAnalysis.count(),
      ]);
      dbOk = true;
      counts = { documents, qrCodes, scans, analyses };
    } catch {
      dbOk = false;
    }

    const proto = (req.headers['x-forwarded-proto'] as string)?.split(',')[0]?.trim() || req.protocol;
    const host = (req.headers['x-forwarded-host'] as string)?.split(',')[0]?.trim() || req.get('host');
    const detectedBaseUrl = (
      process.env.PUBLIC_API_URL ||
      process.env.RENDER_EXTERNAL_URL ||
      `${proto}://${host}`
    ).replace(/\/$/, '');

    const dbUrl = process.env.DATABASE_URL || '';
    const databaseType =
      dbUrl.startsWith('postgres://') || dbUrl.startsWith('postgresql://')
        ? 'postgresql'
        : 'sqlite';
    const supabaseConfigured = this.cloudStorage.isConfigured();
    const isHttpsPublic = isPublicUrl(detectedBaseUrl) && detectedBaseUrl.startsWith('https://');
    const isPersistentStorage = databaseType === 'postgresql' || supabaseConfigured;

    const port = process.env.PORT ?? 3001;
    const lanIp = getLanIp();

    return {
      status: dbOk ? 'ok' : 'degraded',
      service: 'pdf-os-backend',
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.round(process.uptime()),
      database: dbOk ? 'connected' : 'disconnected',
      storage: {
        databaseType,
        supabaseConfigured,
        mode: supabaseConfigured
          ? 'supabase'
          : databaseType === 'postgresql'
            ? 'postgres-blob'
            : 'local-disk',
        isPersistent: isPersistentStorage,
      },
      universalQr: {
        ready: isHttpsPublic && isPersistentStorage,
        isPublicUrl: isPublicUrl(detectedBaseUrl),
        isHttps: detectedBaseUrl.startsWith('https://'),
        isPersistent: isPersistentStorage,
        warning: !isPublicUrl(detectedBaseUrl)
          ? 'Backend is on a local address. QR links can only be scanned once hosted on a public HTTPS URL (e.g., Render).'
          : !isPersistentStorage
            ? 'Using SQLite/local disk. Add a free PostgreSQL DATABASE_URL or Supabase Storage keys so QR links survive server restarts.'
            : null,
      },
      aiProviders: {
        aimlConfigured: Boolean(process.env.AIML_API_KEY?.trim()),
        featherlessConfigured: Boolean(process.env.FEATHERLESS_API_KEY?.trim()),
      },
      emailResetConfigured: this.emailService.isConfigured(),
      publicApiUrl: detectedBaseUrl,
      lanApiUrl: lanIp ? `http://${lanIp}:${port}` : null,
      counts,
    };
  }
}
