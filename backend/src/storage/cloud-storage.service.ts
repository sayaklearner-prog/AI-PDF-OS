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

  async uploadPdf(storageKey: string, buffer: Buffer): Promise<boolean> {
    if (!this.isConfigured()) return false;
    try {
      const encodedKey = storageKey.split('/').map(encodeURIComponent).join('/');
      const url = `${this.supabaseUrl}/storage/v1/object/${encodeURIComponent(this.bucket)}/${encodedKey}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.serviceKey}`,
          apikey: this.serviceKey,
          'Content-Type': 'application/pdf',
          'x-upsert': 'true',
        },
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
        headers: {
          Authorization: `Bearer ${this.serviceKey}`,
          apikey: this.serviceKey,
        },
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
        headers: {
          Authorization: `Bearer ${this.serviceKey}`,
          apikey: this.serviceKey,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ prefixes: [storageKey] }),
      });
    } catch (err: any) {
      this.logger.warn(`Supabase delete error: ${err?.message}`);
    }
  }
}
