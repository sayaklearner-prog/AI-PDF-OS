import {
  Injectable,
  BadRequestException,
  ConflictException,
  UnauthorizedException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { EmailService } from './email.service';
import * as crypto from 'crypto';

const GMAIL_RE = /^[a-z0-9._%+-]+@gmail\.com$/;
const OTP_RE = /^\d{6}$/;
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days
const RESET_CODE_TTL_MS = 15 * 60 * 1000; // 15 minutes
const RESET_COOLDOWN_MS = 60 * 1000; // 60 seconds
const MAX_RESET_ATTEMPTS = 5;

export interface AuthenticatedUser {
  id: string;
  email: string;
  name: string | null;
  role: string;
  plan: string;
  tokenVersion: number;
  lastLoginAt: Date | null;
  createdAt: Date;
}

interface TokenPayload {
  sub: string;
  email: string;
  tv: number;
  iat: number;
  exp: number;
}

@Injectable()
export class AuthService {
  private readonly sessionSecret: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly emailService: EmailService,
  ) {
    const seed =
      process.env.AUTH_SECRET?.trim() ||
      process.env.DATABASE_URL?.trim() ||
      `${process.cwd()}:pdf-os-auth`;
    this.sessionSecret = crypto
      .createHash('sha256')
      .update(`pdf-os-session-v1:${seed}`)
      .digest('hex');
  }

  normalizeGmail(rawEmail?: string): string {
    const email = (rawEmail || '').trim().toLowerCase();
    if (!email || !GMAIL_RE.test(email)) {
      throw new BadRequestException('Please enter a valid @gmail.com address.');
    }
    return email;
  }

  validatePassword(password?: string, label = 'Password'): string {
    if (!password || typeof password !== 'string' || password.length < 8) {
      throw new BadRequestException(`${label} must be at least 8 characters long.`);
    }
    if (password.length > 128) {
      throw new BadRequestException(`${label} must be 128 characters or fewer.`);
    }
    return password;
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
    try {
      const keyBuf = Buffer.from(keyHex, 'hex');
      const derived = crypto.scryptSync(password, salt, keyBuf.length);
      if (keyBuf.length !== derived.length) return false;
      return crypto.timingSafeEqual(keyBuf, derived);
    } catch {
      return false;
    }
  }

  signSessionToken(user: { id: string; email: string; tokenVersion: number }): string {
    const now = Math.floor(Date.now() / 1000);
    const payload: TokenPayload = {
      sub: user.id,
      email: user.email,
      tv: user.tokenVersion,
      iat: now,
      exp: now + SESSION_TTL_SECONDS,
    };
    const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
    const sig = crypto
      .createHmac('sha256', this.sessionSecret)
      .update(encoded)
      .digest('base64url');
    return `${encoded}.${sig}`;
  }

  async verifySessionToken(token?: string): Promise<AuthenticatedUser> {
    if (!token) {
      throw new UnauthorizedException('Authentication required. Please sign in.');
    }
    const parts = token.split('.');
    if (parts.length !== 2) {
      throw new UnauthorizedException('Invalid session token.');
    }
    const [encoded, sig] = parts;
    const expected = crypto
      .createHmac('sha256', this.sessionSecret)
      .update(encoded)
      .digest('base64url');
    const a = Buffer.from(sig);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      throw new UnauthorizedException('Invalid session signature.');
    }

    let payload: TokenPayload;
    try {
      payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as TokenPayload;
    } catch {
      throw new UnauthorizedException('Malformed session token.');
    }

    if (!payload.sub || !payload.exp || payload.exp < Math.floor(Date.now() / 1000)) {
      throw new UnauthorizedException('Session expired. Please sign in again.');
    }

    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        plan: true,
        tokenVersion: true,
        lastLoginAt: true,
        createdAt: true,
      },
    });

    if (!user || user.tokenVersion !== payload.tv) {
      throw new UnauthorizedException('Session is no longer active. Please sign in again.');
    }

    return user;
  }

  private toPublicUser(user: AuthenticatedUser) {
    return {
      id: user.id,
      email: user.email,
      name: user.name || user.email.split('@')[0],
      role: user.role,
      plan: user.plan,
      lastLoginAt: user.lastLoginAt,
      createdAt: user.createdAt,
    };
  }

  async register(emailRaw: string, passwordRaw: string, nameRaw?: string) {
    const email = this.normalizeGmail(emailRaw);
    const password = this.validatePassword(passwordRaw);

    const existing = await this.prisma.user.findUnique({
      where: { email },
      select: { id: true },
    });
    if (existing) {
      throw new ConflictException(
        'An account with this Gmail ID already exists. Please sign in instead.',
      );
    }

    const defaultName = email.split('@')[0];
    const name = (nameRaw || '').trim() || defaultName;
    const passwordHash = this.hashPassword(password);

    const user = await this.prisma.user.create({
      data: {
        email,
        passwordHash,
        name,
        role: 'MEMBER',
        tokenVersion: 0,
        lastLoginAt: new Date(),
      },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        plan: true,
        tokenVersion: true,
        lastLoginAt: true,
        createdAt: true,
      },
    });

    const token = this.signSessionToken(user);
    return { token, user: this.toPublicUser(user) };
  }

  async login(emailRaw: string, passwordRaw: string) {
    const email = this.normalizeGmail(emailRaw);
    if (!passwordRaw || typeof passwordRaw !== 'string') {
      throw new BadRequestException('Password is required.');
    }

    const user = await this.prisma.user.findUnique({
      where: { email },
      select: {
        id: true,
        email: true,
        passwordHash: true,
        name: true,
        role: true,
        plan: true,
        tokenVersion: true,
        lastLoginAt: true,
        createdAt: true,
      },
    });

    if (!user || !user.passwordHash || !this.verifyPassword(passwordRaw, user.passwordHash)) {
      throw new UnauthorizedException('Incorrect Gmail ID or password.');
    }

    const updated = await this.prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        plan: true,
        tokenVersion: true,
        lastLoginAt: true,
        createdAt: true,
      },
    });

    const token = this.signSessionToken(updated);
    return { token, user: this.toPublicUser(updated) };
  }

  async logout(userId: string) {
    await this.prisma.user.update({
      where: { id: userId },
      data: { tokenVersion: { increment: 1 } },
    });
    return { success: true };
  }

  async getMe(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        plan: true,
        tokenVersion: true,
        lastLoginAt: true,
        createdAt: true,
        _count: {
          select: {
            documents: true,
          },
        },
      },
    });
    if (!user) throw new NotFoundException('Account not found.');
    const qrCount = await this.prisma.qrIntelligence.count({
      where: { document: { ownerId: userId } },
    });
    return {
      user: this.toPublicUser(user),
      stats: {
        documents: user._count.documents,
        qrCodes: qrCount,
      },
    };
  }

  async updateProfile(userId: string, nameRaw: string) {
    const name = (nameRaw || '').trim();
    if (!name) {
      throw new BadRequestException('Display name cannot be empty.');
    }
    const updated = await this.prisma.user.update({
      where: { id: userId },
      data: { name: name.slice(0, 80) },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        plan: true,
        tokenVersion: true,
        lastLoginAt: true,
        createdAt: true,
      },
    });
    return { user: this.toPublicUser(updated) };
  }

  async changePassword(userId: string, currentPassword: string, newPasswordRaw: string) {
    if (!currentPassword) {
      throw new BadRequestException('Current password is required.');
    }
    const newPassword = this.validatePassword(newPasswordRaw, 'New password');

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true, passwordHash: true },
    });
    if (!user || !user.passwordHash) {
      throw new NotFoundException('Account not found.');
    }
    if (!this.verifyPassword(currentPassword, user.passwordHash)) {
      throw new UnauthorizedException('Current password is incorrect.');
    }
    if (this.verifyPassword(newPassword, user.passwordHash)) {
      throw new BadRequestException('New password must be different from your current password.');
    }

    const updated = await this.prisma.user.update({
      where: { id: userId },
      data: {
        passwordHash: this.hashPassword(newPassword),
        tokenVersion: { increment: 1 },
      },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        plan: true,
        tokenVersion: true,
        lastLoginAt: true,
        createdAt: true,
      },
    });

    const token = this.signSessionToken(updated);
    return { token, user: this.toPublicUser(updated), message: 'Password updated successfully.' };
  }

  private hashResetCode(userId: string, code: string): string {
    return crypto
      .createHmac('sha256', this.sessionSecret)
      .update(`reset:${userId}:${code}`)
      .digest('hex');
  }

  async requestPasswordReset(emailRaw: string) {
    const email = this.normalizeGmail(emailRaw);
    const isProd = process.env.NODE_ENV === 'production';

    if (isProd && !this.emailService.isConfigured()) {
      throw new ServiceUnavailableException(
        'Password reset email is not configured on the server yet. Please add BREVO_API_KEY (or RESEND_API_KEY) and EMAIL_FROM in Render.',
      );
    }

    const genericResponse = {
      sent: true,
      deliveryMode: this.emailService.isConfigured() ? this.emailService.getProvider() : 'console',
      message: 'If an account exists for this Gmail ID, a 6-digit reset code has been sent.',
    };

    const user = await this.prisma.user.findUnique({
      where: { email },
      select: { id: true, email: true, passwordHash: true },
    });

    // Avoid leaking whether an email is registered
    if (!user || !user.passwordHash) {
      return genericResponse;
    }

    // Cooldown check to prevent email spam
    const latest = await this.prisma.passwordResetToken.findFirst({
      where: { userId: user.id, usedAt: null },
      orderBy: { createdAt: 'desc' },
      select: { createdAt: true },
    });
    if (latest && Date.now() - latest.createdAt.getTime() < RESET_COOLDOWN_MS) {
      return genericResponse;
    }

    // Invalidate previous unused codes
    await this.prisma.passwordResetToken.updateMany({
      where: { userId: user.id, usedAt: null },
      data: { usedAt: new Date() },
    });

    const code = crypto.randomInt(100000, 1000000).toString();
    const codeHash = this.hashResetCode(user.id, code);
    const expiresAt = new Date(Date.now() + RESET_CODE_TTL_MS);

    await this.prisma.passwordResetToken.create({
      data: {
        userId: user.id,
        codeHash,
        expiresAt,
      },
    });

    const deliveryMode = await this.emailService.sendPasswordResetCode(user.email, code);
    return {
      sent: true,
      deliveryMode,
      message:
        deliveryMode === 'console'
          ? 'Dev mode: email provider not configured — check backend server logs for the 6-digit reset code.'
          : 'If an account exists for this Gmail ID, a 6-digit reset code has been sent.',
    };
  }

  async resetPasswordWithCode(emailRaw: string, codeRaw: string, newPasswordRaw: string) {
    const email = this.normalizeGmail(emailRaw);
    const code = (codeRaw || '').trim();
    if (!OTP_RE.test(code)) {
      throw new BadRequestException('Please enter the 6-digit numeric reset code.');
    }
    const newPassword = this.validatePassword(newPasswordRaw, 'New password');

    const user = await this.prisma.user.findUnique({
      where: { email },
      select: { id: true, email: true },
    });
    if (!user) {
      throw new BadRequestException('Invalid or expired reset code.');
    }

    const tokenRecord = await this.prisma.passwordResetToken.findFirst({
      where: { userId: user.id, usedAt: null },
      orderBy: { createdAt: 'desc' },
    });

    if (!tokenRecord || tokenRecord.expiresAt.getTime() < Date.now()) {
      throw new BadRequestException('Reset code has expired. Please request a new one.');
    }
    if (tokenRecord.attempts >= MAX_RESET_ATTEMPTS) {
      await this.prisma.passwordResetToken.update({
        where: { id: tokenRecord.id },
        data: { usedAt: new Date() },
      });
      throw new BadRequestException('Too many incorrect attempts. Please request a new reset code.');
    }

    const expectedHex = this.hashResetCode(user.id, code);
    const a = Buffer.from(tokenRecord.codeHash, 'hex');
    const b = Buffer.from(expectedHex, 'hex');
    const match = a.length === b.length && crypto.timingSafeEqual(a, b);

    if (!match) {
      const nextAttempts = tokenRecord.attempts + 1;
      await this.prisma.passwordResetToken.update({
        where: { id: tokenRecord.id },
        data: {
          attempts: nextAttempts,
          ...(nextAttempts >= MAX_RESET_ATTEMPTS ? { usedAt: new Date() } : {}),
        },
      });
      throw new BadRequestException(
        nextAttempts >= MAX_RESET_ATTEMPTS
          ? 'Too many incorrect attempts. Please request a new reset code.'
          : `Incorrect reset code (${MAX_RESET_ATTEMPTS - nextAttempts} attempt(s) left).`,
      );
    }

    await this.prisma.$transaction([
      this.prisma.passwordResetToken.update({
        where: { id: tokenRecord.id },
        data: { usedAt: new Date() },
      }),
      this.prisma.user.update({
        where: { id: user.id },
        data: {
          passwordHash: this.hashPassword(newPassword),
          tokenVersion: { increment: 1 },
        },
      }),
    ]);

    return {
      success: true,
      message: 'Password reset successfully. You can now sign in with your new password.',
    };
  }
}
