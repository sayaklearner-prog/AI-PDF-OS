import { Injectable, Logger } from '@nestjs/common';

@Injectable()
export class EmailService {
  private readonly logger = new Logger(EmailService.name);

  get brevoKey(): string {
    return (process.env.BREVO_API_KEY || '').trim();
  }

  get resendKey(): string {
    return (process.env.RESEND_API_KEY || '').trim();
  }

  get fromEmail(): string {
    return (process.env.EMAIL_FROM || '').trim();
  }

  getProvider(): 'brevo' | 'resend' | 'none' {
    if (this.brevoKey && this.fromEmail) return 'brevo';
    if (this.resendKey && this.fromEmail) return 'resend';
    return 'none';
  }

  isConfigured(): boolean {
    return this.getProvider() !== 'none';
  }

  async sendPasswordResetCode(toEmail: string, code: string): Promise<'brevo' | 'resend' | 'console'> {
    const provider = this.getProvider();
    const subject = 'Your PDF OS Password Reset Code';
    const html = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Inter, sans-serif; max-width: 480px; margin: 0 auto; background: #0f172a; color: #f8fafc; padding: 32px; border-radius: 16px; border: 1px solid #1e293b;">
        <h2 style="margin: 0 0 12px; font-size: 20px; color: #ffffff;">Reset Your PDF OS Password</h2>
        <p style="margin: 0 0 20px; font-size: 14px; color: #cbd5e1; line-height: 1.6;">
          Enter this 6-digit verification code to reset the password for <strong>${toEmail}</strong>. It expires in <strong>15 minutes</strong>.
        </p>
        <div style="text-align: center; padding: 18px; background: #020617; border: 1px solid #334155; border-radius: 12px; font-size: 32px; font-weight: 800; letter-spacing: 8px; color: #818cf8;">
          ${code}
        </div>
        <p style="margin: 20px 0 0; font-size: 12px; color: #94a3b8;">
          If you didn't request a password reset, you can safely ignore this email—your password has not been changed.
        </p>
      </div>
    `;
    const text = `Your PDF OS password reset code is: ${code}\n\nThis code expires in 15 minutes. If you did not request this, ignore this email.`;

    if (provider === 'brevo') {
      const res = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'api-key': this.brevoKey,
        },
        body: JSON.stringify({
          sender: { name: 'PDF OS', email: this.fromEmail },
          to: [{ email: toEmail }],
          subject,
          htmlContent: html,
          textContent: text,
        }),
      });
      if (!res.ok) {
        const err = await res.text().catch(() => '');
        this.logger.error(`Brevo email failed (${res.status}): ${err}`);
        throw new Error(`Email delivery failed (${res.status}).`);
      }
      this.logger.log(`Password reset code emailed via Brevo to ${toEmail}`);
      return 'brevo';
    }

    if (provider === 'resend') {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.resendKey}`,
        },
        body: JSON.stringify({
          from: `PDF OS <${this.fromEmail}>`,
          to: [toEmail],
          subject,
          html,
          text,
        }),
      });
      if (!res.ok) {
        const err = await res.text().catch(() => '');
        this.logger.error(`Resend email failed (${res.status}): ${err}`);
        throw new Error(`Email delivery failed (${res.status}).`);
      }
      this.logger.log(`Password reset code emailed via Resend to ${toEmail}`);
      return 'resend';
    }

    // Local development console fallback only (production rejects before calling this)
    this.logger.warn(`[DEV RESET CODE] ${toEmail} -> ${code} (expires in 15m)`);
    return 'console';
  }
}
