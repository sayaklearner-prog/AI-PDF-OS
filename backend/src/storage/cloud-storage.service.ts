import { Injectable, Logger } from '@nestjs/common';

@Injectable()
export class CloudStorageService {
  private readonly logger = new Logger(CloudStorageService.name);

  get supabaseUrl(): string {
    return (process.env.SUPABASE_URL || '').trim().replace(/\/$/, '');
  }

  get serviceKey(): string {
    return (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  }

  get bucket(): string {
    return (process.env.SUPABASE_STORAGE_BUCKET || 'pdf-os-files').trim();
  }

  isConfigured(): boolean {
    return Boolean(this.supabaseUrl && this.serviceKey);
  }

  private authHeaders(extra?: Record<string, string>): Record<string, string> {
    const key = this.serviceKey;
    const headers: Record<string, string> = {
      apikey: key,
      ...(extra || {}),
    };
    // New opaque keys (sb_secret_*) go in apikey only; legacy JWT service_role keys (eyJ...) also use Authorization: Bearer
    if (!key.startsWith('sb_')) {
      headers.Authorization = `Bearer ${key}`;
    }
    return headers;
  }

  async uploadPdf(storageKey: string, buffer: Buffer): Promise<boolean> {
    if (!this.isConfigured()) return false;
    try {
      const encodedKey = storageKey.split('/').map(encodeURIComponent).join('/');
      const url = `${this.supabaseUrl}/storage/v1/object/${encodeURIComponent(this.bucket)}/${encodedKey}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: this.authHeaders({
          'Content-Type': 'application/pdf',
          'x-upsert': 'true',
        }),
        body: new Uint8Array(buffer),
      });
      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        this.logger.warn(`Supabase upload failed (${res.status}): ${errText}`);
        return false;
      }
      this.logger.log(`Uploaded PDF to Supabase Storage: ${this.bucket}/${storageKey}`);
      return true;
    } catch (err: any) {
      this.logger.warn(`Supabase upload error: ${err?.message}`);
      return false;
    }
  }

  async downloadPdf(storageKey: string): Promise<Buffer | null> {
    if (!this.isConfigured()) return null;
    try {
      const encodedKey = storageKey.split('/').map(encodeURIComponent).join('/');
      const url = `${this.supabaseUrl}/storage/v1/object/${encodeURIComponent(this.bucket)}/${encodedKey}`;
      const res = await fetch(url, {
        method: 'GET',
        headers: this.authHeaders(),
      });
      if (!res.ok) return null;
      const ab = await res.arrayBuffer();
      return Buffer.from(ab);
    } catch (err: any) {
      this.logger.warn(`Supabase download error: ${err?.message}`);
      return null;
    }
  }

  async deletePdf(storageKey: string): Promise<void> {
    if (!this.isConfigured()) return;
    try {
      const url = `${this.supabaseUrl}/storage/v1/object/${encodeURIComponent(this.bucket)}`;
      await fetch(url, {
        method: 'DELETE',
        headers: this.authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ prefixes: [storageKey] }),
      });
    } catch (err: any) {
      this.logger.warn(`Supabase delete error: ${err?.message}`);
    }
  }
}
