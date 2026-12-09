import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { toDataURL } from 'qrcode';
import { JwtService } from '@nestjs/jwt';
import { OAuth2Client } from 'google-auth-library';
import * as bcrypt from 'bcrypt';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

import { EmailService } from '../email/email.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  decryptTotpSecret,
  encryptTotpSecret,
  generateTotpSecret,
  matchTotpStep,
  totpAuthUri,
} from './totp';
import {
  AdminRequestOtpDto,
  AdminVerifyOtpDto,
  ChangePasswordDto,
  ForgotPasswordDto,
  GoogleAuthDto,
  LoginDto,
  RegisterDto,
  ResendEmailOtpDto,
  ResetPasswordDto,
  SetPasswordDto,
  VerifyEmailOtpDto,
} from './dto/auth.dto';
import { SessionPolicyService } from './session-policy.service';

function configuredAccessCode(): string {
  return process.env.SIC_ACCESS_CODE?.trim() || '';
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  private readonly googleClient: OAuth2Client;

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly email: EmailService,
    private readonly sessions: SessionPolicyService,
  ) {
    this.googleClient = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);
  }

  inviteRequired(): boolean {
    return Boolean(configuredAccessCode());
  }

  inviteValid(code?: string | null): boolean {
    const expected = configuredAccessCode();
    if (!expected) return true;
    const got = (code ?? '').trim();
    if (!got) return false;
    const left = Buffer.from(got);
    const right = Buffer.from(expected);
    if (left.length !== right.length) return false;
    return timingSafeEqual(left, right);
  }

  assertInviteForSignup(code?: string | null) {
    if (!this.inviteRequired()) return;
    if (!this.inviteValid(code)) {
      throw new ForbiddenException(
        'Sign-up is invite-only. Join the waitlist, or use your tester link.',
      );
    }
  }

  accessStatus(code?: string | null) {
    const required = this.inviteRequired();
    return {
      inviteRequired: required,
      inviteValid: required ? this.inviteValid(code) : true,
    };
  }

  async register(dto: RegisterDto) {
    this.assertInviteForSignup(dto.inviteCode);
    const email = dto.email.toLowerCase().trim();
    const existing = await this.prisma.user.findUnique({ where: { email } });
    const username = dto.username?.trim() || null;

    if (username) {
      const taken = await this.prisma.user.findUnique({ where: { username } });
      if (taken && taken.email !== email) {
        throw new ConflictException('Username already taken');
      }
    }

    if (existing?.emailVerified) {
      throw new ConflictException('Email already registered');
    }

    const passwordHash = await bcrypt.hash(dto.password, 12);

    let user = existing;
    if (existing && !existing.emailVerified) {
      user = await this.prisma.user.update({
        where: { id: existing.id },
        data: {
          passwordHash,
          username: username ?? existing.username,
        },
      });
    } else {
      user = await this.prisma.user.create({
        data: {
          email,
          username,
          passwordHash,
          emailVerified: false,
        },
      });
    }

    await this.issueEmailOtp(user.id, user.email);

    return {
      success: true as const,
      data: {
        needsVerification: true as const,
        email: user.email,
        message: 'Check your email for a 6-digit verification code.',
      },
    };
  }

  async verifyEmailOtp(dto: VerifyEmailOtpDto) {
    const email = dto.email.toLowerCase().trim();
    const code = dto.code.trim();
    const user = await this.prisma.user.findUnique({ where: { email } });

    if (!user) {
      throw new BadRequestException('Invalid verification code');
    }
    if (user.emailVerified) {
      return {
        success: true as const,
        data: {
          verified: true,
          email: user.email,
          message: 'Email already verified. You can log in.',
        },
      };
    }

    const otp = await this.prisma.emailOtp.findFirst({
      where: { userId: user.id, usedAt: null },
      orderBy: { createdAt: 'desc' },
    });

    if (!otp || otp.expiresAt < new Date()) {
      throw new BadRequestException('Verification code expired. Request a new one.');
    }
    if (otp.attempts >= 5) {
      throw new BadRequestException('Too many attempts. Request a new code.');
    }

    const codeHash = this.hashToken(code);
    if (codeHash !== otp.codeHash) {
      await this.prisma.emailOtp.update({
        where: { id: otp.id },
        data: { attempts: { increment: 1 } },
      });
      throw new BadRequestException('Invalid verification code');
    }

    await this.prisma.$transaction([
      this.prisma.emailOtp.update({
        where: { id: otp.id },
        data: { usedAt: new Date() },
      }),
      this.prisma.emailOtp.updateMany({
        where: { userId: user.id, usedAt: null, id: { not: otp.id } },
        data: { usedAt: new Date() },
      }),
      this.prisma.user.update({
        where: { id: user.id },
        data: { emailVerified: true, emailVerifiedAt: new Date() },
      }),
    ]);

    this.logger.log(`Email verified for ${email}`);

    return {
      success: true as const,
      data: {
        verified: true,
        email: user.email,
        message: 'Email verified. Log in to continue.',
      },
    };
  }

  async resendEmailOtp(dto: ResendEmailOtpDto) {
    const email = dto.email.toLowerCase().trim();
    const user = await this.prisma.user.findUnique({ where: { email } });

    // Generic response — avoid confirming whether the account exists
    if (!user || user.emailVerified || !user.passwordHash) {
      return {
        success: true as const,
        data: {
          sent: true,
          message: 'If that account needs verification, a new code is on its way.',
        },
      };
    }

    await this.assertOtpResendAllowed(user.id);

    await this.issueEmailOtp(user.id, user.email);

    return {
      success: true as const,
      data: {
        sent: true,
        message: 'If that account needs verification, a new code is on its way.',
      },
    };
  }

  async login(dto: LoginDto) {
    const email = dto.email.toLowerCase().trim();
    const user = await this.prisma.user.findUnique({ where: { email } });

    if (!user || !user.passwordHash) {
      throw new UnauthorizedException('Invalid email or password');
    }

    const valid = await bcrypt.compare(dto.password, user.passwordHash);
    if (!valid) {
      throw new UnauthorizedException('Invalid email or password');
    }

    if (!user.emailVerified) {
      throw new UnauthorizedException(
        'Email not verified. Check your inbox for the code, or sign up again to resend.',
      );
    }

    if (user.status === 'SUSPENDED') {
      throw new UnauthorizedException('Account suspended');
    }

    return this.issueTokens(user.id, user.email, user.role);
  }

  /** Passwordless admin console login — allowlisted ADMIN emails only. */
  async requestAdminOtp(dto: AdminRequestOtpDto) {
    const email = dto.email.toLowerCase().trim();
    const generic = {
      success: true as const,
      data: {
        sent: true,
        message: 'If that admin account exists, a sign-in code is on its way.',
      },
    };

    if (!this.isAdminOtpEmail(email)) {
      return generic;
    }

    const user = await this.prisma.user.findUnique({ where: { email } });
    if (!user || user.role !== 'ADMIN' || user.status === 'SUSPENDED') {
      return generic;
    }

    await this.assertOtpResendAllowed(user.id);

    await this.issueEmailOtp(user.id, user.email, 'admin');
    return generic;
  }

  async verifyAdminOtp(dto: AdminVerifyOtpDto) {
    const email = dto.email.toLowerCase().trim();
    const code = dto.code.trim();

    if (!this.isAdminOtpEmail(email)) {
      throw new UnauthorizedException('Invalid admin credentials');
    }

    const user = await this.prisma.user.findUnique({ where: { email } });
    if (!user || user.role !== 'ADMIN' || user.status === 'SUSPENDED') {
      throw new UnauthorizedException('Invalid admin credentials');
    }

    const otp = await this.prisma.emailOtp.findFirst({
      where: { userId: user.id, usedAt: null },
      orderBy: { createdAt: 'desc' },
    });

    if (!otp || otp.expiresAt < new Date()) {
      throw new BadRequestException('Code expired. Request a new one.');
    }
    if (otp.attempts >= 5) {
      throw new BadRequestException('Too many attempts. Request a new code.');
    }

    const codeHash = this.hashToken(code);
    if (codeHash !== otp.codeHash) {
      await this.prisma.emailOtp.update({
        where: { id: otp.id },
        data: { attempts: { increment: 1 } },
      });
      throw new UnauthorizedException('Invalid admin credentials');
    }

    await this.prisma.$transaction([
      this.prisma.emailOtp.update({
        where: { id: otp.id },
        data: { usedAt: new Date() },
      }),
      this.prisma.emailOtp.updateMany({
        where: { userId: user.id, usedAt: null, id: { not: otp.id } },
        data: { usedAt: new Date() },
      }),
      this.prisma.user.update({
        where: { id: user.id },
        data: {
          emailVerified: true,
          emailVerifiedAt: user.emailVerifiedAt ?? new Date(),
          lastActiveAt: new Date(),
        },
      }),
    ]);

    this.logger.log(`Admin OTP login for ${email}`);
    return this.issueTokens(user.id, user.email, user.role);
  }

  async google(dto: GoogleAuthDto) {
    const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
    if (!clientId) {
      throw new BadRequestException('Google sign-in is not configured');
    }

    let payload: {
      sub?: string;
      email?: string;
      email_verified?: boolean | string;
      name?: string;
      picture?: string;
    };

    try {
      const ticket = await this.googleClient.verifyIdToken({
        idToken: dto.idToken,
        audience: clientId,
      });
      payload = ticket.getPayload() ?? {};
    } catch {
      throw new UnauthorizedException('Invalid Google token');
    }

    const googleId = payload.sub?.trim();
    const email = payload.email?.toLowerCase().trim();
    const emailVerified = payload.email_verified === true || payload.email_verified === 'true';

    if (!googleId || !email || !emailVerified) {
      throw new UnauthorizedException('Google account email is not verified');
    }

    const byGoogle = await this.prisma.user.findUnique({ where: { googleId } });
    if (byGoogle) {
      if (byGoogle.status === 'SUSPENDED') {
        throw new UnauthorizedException('Account suspended');
      }
      if (payload.picture && payload.picture !== byGoogle.avatar) {
        await this.prisma.user.update({
          where: { id: byGoogle.id },
          data: { avatar: payload.picture },
        });
      }
      return this.issueTokens(byGoogle.id, byGoogle.email, byGoogle.role);
    }

    const byEmail = await this.prisma.user.findUnique({ where: { email } });
    if (byEmail) {
      const linked = await this.prisma.user.update({
        where: { id: byEmail.id },
        data: {
          googleId,
          avatar: byEmail.avatar || payload.picture || null,
          emailVerified: true,
          emailVerifiedAt: byEmail.emailVerifiedAt ?? new Date(),
        },
      });
      return this.issueTokens(linked.id, linked.email, linked.role);
    }

    this.assertInviteForSignup(dto.inviteCode);

    const created = await this.prisma.user.create({
      data: {
        email,
        googleId,
        // Public callout tag must be chosen by the user — never Google's full name.
        username: null,
        avatar: payload.picture || null,
        passwordHash: null,
        emailVerified: true,
        emailVerifiedAt: new Date(),
      },
    });

    return this.issueTokens(created.id, created.email, created.role);
  }

  /** Public — always returns generic success to avoid email enumeration. */
  async forgotPassword(dto: ForgotPasswordDto) {
    const email = dto.email.toLowerCase().trim();
    const user = await this.prisma.user.findUnique({ where: { email } });

    if (!user) {
      this.logger.log(`Forgot-password: no account for ${email}`);
      return {
        success: true as const,
        data: {
          sent: true,
          message: 'If that email is registered, a reset link is on its way.',
        },
      };
    }

    const rawToken = randomBytes(32).toString('hex');
    const tokenHash = this.hashToken(rawToken);
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000); // 1 hour

    await this.prisma.passwordResetToken.updateMany({
      where: { userId: user.id, usedAt: null },
      data: { usedAt: new Date() },
    });

    await this.prisma.passwordResetToken.create({
      data: { userId: user.id, tokenHash, expiresAt },
    });

    const resetUrl = `${this.appBaseUrl()}/reset-password?token=${encodeURIComponent(rawToken)}`;
    this.logger.log(`Forgot-password: sending reset mail to ${email}`);
    const sent = await this.email.send({
      to: user.email,
      subject: 'Reset your Specko AI password',
      text: [
        'Reset your Specko AI password',
        '',
        `Open this link within 1 hour:`,
        resetUrl,
        '',
        'If you did not request this, you can ignore this email.',
      ].join('\n'),
      html: `
          <div style="font-family:ui-sans-serif,system-ui,sans-serif;line-height:1.5;color:#0b1220">
            <p style="font-size:12px;letter-spacing:0.12em;text-transform:uppercase;color:#64748b">Specko AI</p>
            <h1 style="font-size:20px;margin:8px 0 16px">Reset your password</h1>
            <p>Click the button below within <strong>1 hour</strong> to choose a new password.</p>
            <p style="margin:24px 0">
              <!-- old primary #7dd3fc -->
              <a href="${resetUrl}" style="display:inline-block;background:#bdff00;color:#020617;text-decoration:none;padding:10px 16px;font-weight:600">
                Reset password
              </a>
            </p>
            <p style="font-size:12px;color:#64748b;word-break:break-all">${resetUrl}</p>
            <p style="font-size:12px;color:#64748b">If you did not request this, ignore this email.</p>
          </div>
        `,
    });

    if (!sent) {
      this.logger.error(`Forgot-password: email send FAILED for ${email}`);
    } else {
      this.logger.log(`Forgot-password: email send OK for ${email}`);
    }

    return {
      success: true as const,
      data: {
        sent: true,
        message: 'If that email is registered, a reset link is on its way.',
      },
    };
  }

  async resetPassword(dto: ResetPasswordDto) {
    const tokenHash = this.hashToken(dto.token.trim());
    const row = await this.prisma.passwordResetToken.findUnique({
      where: { tokenHash },
      include: { user: true },
    });

    if (!row || row.usedAt || row.expiresAt < new Date()) {
      throw new BadRequestException('Reset link is invalid or expired');
    }

    const passwordHash = await bcrypt.hash(dto.password, 12);

    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: row.userId },
        data: { passwordHash },
      }),
      this.prisma.passwordResetToken.update({
        where: { id: row.id },
        data: { usedAt: new Date() },
      }),
      this.prisma.passwordResetToken.updateMany({
        where: { userId: row.userId, usedAt: null, id: { not: row.id } },
        data: { usedAt: new Date() },
      }),
      // Force re-login on other sessions
      this.prisma.refreshToken.deleteMany({ where: { userId: row.userId } }),
    ]);

    return {
      success: true as const,
      data: { reset: true, message: 'Password updated. You can log in with email and password.' },
    };
  }

  /** Google-only (or any account without password): add password login. */
  async setPassword(userId: string, dto: SetPasswordDto) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new UnauthorizedException('User not found');

    if (user.passwordHash) {
      throw new BadRequestException('Password already set. Use change password instead.');
    }

    const passwordHash = await bcrypt.hash(dto.password, 12);
    await this.prisma.user.update({
      where: { id: userId },
      data: { passwordHash },
    });

    return {
      success: true as const,
      data: {
        set: true,
        message: 'Password set. You can now sign in with email and password.',
      },
    };
  }

  async changePassword(userId: string, dto: ChangePasswordDto) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new UnauthorizedException('User not found');

    if (!user.passwordHash) {
      throw new BadRequestException('No password on this account. Use set password first.');
    }

    const valid = await bcrypt.compare(dto.currentPassword, user.passwordHash);
    if (!valid) {
      throw new UnauthorizedException('Current password is incorrect');
    }

    if (dto.currentPassword === dto.newPassword) {
      throw new BadRequestException('New password must be different');
    }

    const passwordHash = await bcrypt.hash(dto.newPassword, 12);
    await this.prisma.user.update({
      where: { id: userId },
      data: { passwordHash },
    });

    await this.prisma.refreshToken.deleteMany({ where: { userId } });

    return {
      success: true as const,
      data: { changed: true, message: 'Password changed. Other sessions were signed out.' },
    };
  }

  async refresh(refreshToken: string) {
    const tokenHash = this.hashToken(refreshToken);
    const stored = await this.prisma.refreshToken.findUnique({
      where: { tokenHash },
      include: { user: true },
    });

    if (!stored || stored.expiresAt < new Date()) {
      throw new UnauthorizedException('Invalid refresh token');
    }

    await this.sessions.assertRefreshNotIdle(stored.user.id, stored.user.lastActiveAt);

    await this.prisma.refreshToken.delete({ where: { id: stored.id } });

    return this.issueTokens(stored.user.id, stored.user.email, stored.user.role);
  }

  async logout(refreshToken: string) {
    const tokenHash = this.hashToken(refreshToken);
    await this.prisma.refreshToken.deleteMany({ where: { tokenHash } });
    return { success: true as const, data: { loggedOut: true } };
  }

  async me(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        username: true,
        avatar: true,
        role: true,
        adminTier: true,
        status: true,
        lastActiveAt: true,
        cooldownUntil: true,
        googleId: true,
        passwordHash: true,
        totpEnabled: true,
        productTourCompletedAt: true,
        productTourPages: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    if (!user) {
      throw new UnauthorizedException('User not found');
    }

    if (user.status === 'SUSPENDED') {
      throw new UnauthorizedException('Account suspended');
    }

    const cooldownActive =
      user.cooldownUntil && user.cooldownUntil.getTime() > Date.now()
        ? user.cooldownUntil.toISOString()
        : null;

    return {
      success: true as const,
      data: {
        id: user.id,
        email: user.email,
        username: user.username,
        avatar: user.avatar,
        role: user.role,
        adminTier: user.adminTier,
        status: user.status,
        lastActiveAt: user.lastActiveAt,
        cooldownUntil: cooldownActive,
        hasPassword: Boolean(user.passwordHash),
        hasGoogle: Boolean(user.googleId),
        totpEnabled: user.totpEnabled,
        productTourCompletedAt: user.productTourCompletedAt,
        productTourPages: this.normalizeTourPages(
          user.productTourPages,
          user.productTourCompletedAt,
        ),
        createdAt: user.createdAt,
        updatedAt: user.updatedAt,
      },
    };
  }

  async setProductTour(userId: string, completed: boolean, pageRaw?: string) {
    const page = this.normalizeTourPageId(pageRaw) || 'home';
    const existing = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { productTourPages: true, productTourCompletedAt: true },
    });
    if (!existing) throw new UnauthorizedException('User not found');

    const pages = this.normalizeTourPages(
      existing.productTourPages,
      existing.productTourCompletedAt,
    );
    if (completed) {
      pages[page] = new Date().toISOString();
    } else {
      delete pages[page];
    }

    const user = await this.prisma.user.update({
      where: { id: userId },
      data: {
        productTourPages: pages as Prisma.InputJsonValue,
        // Keep legacy Home flag in sync for older clients.
        ...(page === 'home'
          ? { productTourCompletedAt: completed ? new Date() : null }
          : {}),
      },
      select: { productTourCompletedAt: true, productTourPages: true },
    });

    return {
      success: true as const,
      data: {
        productTourCompletedAt: user.productTourCompletedAt,
        productTourPages: this.normalizeTourPages(
          user.productTourPages,
          user.productTourCompletedAt,
        ),
      },
    };
  }

  private normalizeTourPageId(raw?: string | null): string {
    const id = String(raw ?? '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '')
      .slice(0, 64);
    return id;
  }

  private normalizeTourPages(
    raw: unknown,
    legacyHomeCompletedAt?: Date | string | null,
  ): Record<string, string> {
    const out: Record<string, string> = {};
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
      for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
        const id = this.normalizeTourPageId(key);
        if (!id) continue;
        if (typeof value === 'string' && value.trim()) {
          out[id] = value.trim();
        } else if (value === true) {
          out[id] = new Date(0).toISOString();
        }
      }
    }
    if (!out.home && legacyHomeCompletedAt) {
      const iso =
        legacyHomeCompletedAt instanceof Date
          ? legacyHomeCompletedAt.toISOString()
          : String(legacyHomeCompletedAt);
      if (iso) out.home = iso;
    }
    return out;
  }

  async setupTotp(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { email: true, totpEnabled: true },
    });
    if (!user) throw new UnauthorizedException('User not found');
    if (user.totpEnabled) {
      throw new BadRequestException('Authenticator is already on. Turn it off before setting it up again.');
    }
    const secret = generateTotpSecret();
    await this.prisma.user.update({
      where: { id: userId },
      data: { totpPendingEnc: encryptTotpSecret(secret) },
    });
    const otpauthUrl = totpAuthUri(user.email, secret);
    const qrDataUrl = await toDataURL(otpauthUrl, { margin: 1, width: 240, color: { dark: '#000000', light: '#ffffff' } });
    return {
      success: true as const,
      data: {
        otpauthUrl,
        secret,
        qrDataUrl,
      },
    };
  }

  async enableTotp(userId: string, code: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { totpEnabled: true, totpPendingEnc: true, totpLastStep: true },
    });
    if (!user) throw new UnauthorizedException('User not found');
    if (user.totpEnabled) {
      throw new BadRequestException('Authenticator is already on.');
    }
    if (!user.totpPendingEnc) {
      throw new BadRequestException('Start authenticator setup before entering a code.');
    }
    const step = matchTotpStep(decryptTotpSecret(user.totpPendingEnc), code, user.totpLastStep);
    if (step == null) {
      throw new ForbiddenException('That code did not match. Check the clock on your authenticator and try again.');
    }
    await this.prisma.user.update({
      where: { id: userId },
      data: {
        totpEnabled: true,
        totpSecretEnc: user.totpPendingEnc,
        totpPendingEnc: null,
        totpLastStep: step,
      },
    });
    return {
      success: true as const,
      data: { totpEnabled: true, message: 'Authenticator is on. Withdrawals will ask for a code.' },
    };
  }

  async disableTotp(userId: string, code: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { totpEnabled: true, totpSecretEnc: true, totpLastStep: true },
    });
    if (!user) throw new UnauthorizedException('User not found');
    if (!user.totpEnabled || !user.totpSecretEnc) {
      await this.prisma.user.update({
        where: { id: userId },
        data: { totpEnabled: false, totpSecretEnc: null, totpPendingEnc: null },
      });
      return {
        success: true as const,
        data: { totpEnabled: false, message: 'Authenticator is off.' },
      };
    }
    const step = matchTotpStep(decryptTotpSecret(user.totpSecretEnc), code, user.totpLastStep);
    if (step == null) {
      throw new ForbiddenException('Enter the current code from your authenticator to turn it off.');
    }
    await this.prisma.user.update({
      where: { id: userId },
      data: {
        totpEnabled: false,
        totpSecretEnc: null,
        totpPendingEnc: null,
        totpLastStep: null,
      },
    });
    return {
      success: true as const,
      data: { totpEnabled: false, message: 'Authenticator is off. Withdrawals no longer ask for a code.' },
    };
  }

  private appBaseUrl() {
    return (
      process.env.APP_URL?.trim().replace(/\/$/, '') ||
      process.env.WEB_URL?.trim().replace(/\/$/, '') ||
      process.env.CORS_ORIGIN?.split(',')[0]?.trim().replace(/\/$/, '') ||
      'http://localhost:3000'
    );
  }

  /** Shorter cooldown locally so admin OTP login is easier to iterate on. */
  private otpResendCooldownMs(): number {
    return process.env.NODE_ENV === 'development' ? 5_000 : 45_000;
  }

  private async assertOtpResendAllowed(userId: string) {
    const latest = await this.prisma.emailOtp.findFirst({
      where: { userId },
      orderBy: { createdAt: 'desc' },
    });
    if (!latest) return;

    const elapsed = Date.now() - latest.createdAt.getTime();
    const cooldown = this.otpResendCooldownMs();
    if (elapsed < cooldown) {
      const waitSec = Math.ceil((cooldown - elapsed) / 1000);
      throw new BadRequestException(
        `Please wait ${waitSec}s before requesting another code`,
      );
    }
  }

  private isAdminOtpEmail(email: string) {
    const raw = process.env.ADMIN_OTP_EMAILS?.trim() ?? '';
    const allow = raw
      .split(',')
      .map((item) => item.trim().toLowerCase())
      .filter(Boolean);
    return allow.includes(email);
  }

  private async issueEmailOtp(
    userId: string,
    email: string,
    purpose: 'signup' | 'admin' = 'signup',
  ) {
    const code = String(Math.floor(100000 + Math.random() * 900000));
    const codeHash = this.hashToken(code);
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000);

    await this.prisma.emailOtp.updateMany({
      where: { userId, usedAt: null },
      data: { usedAt: new Date() },
    });

    await this.prisma.emailOtp.create({
      data: { userId, codeHash, expiresAt },
    });

    const isAdmin = purpose === 'admin';
    const devLogOtp =
      process.env.NODE_ENV === 'development' &&
      process.env.AUTH_DEV_LOG_OTP?.trim().toLowerCase() === 'true';

    if (devLogOtp) {
      this.logger.warn(`[DEV AUTH] OTP for ${email} (${purpose}): ${code}`);
      return;
    }

    const sent = await this.email.send({
      to: email,
      subject: isAdmin ? 'Specko AI Admin sign-in code' : 'Your Specko AI verification code',
      text: isAdmin
        ? [
            'Specko AI Admin Console',
            '',
            `Your sign-in code is: ${code}`,
            '',
            'This code expires in 15 minutes.',
            'If you did not request admin access, ignore this email.',
          ].join('\n')
        : [
            'Verify your Specko AI account',
            '',
            `Your verification code is: ${code}`,
            '',
            'This code expires in 15 minutes.',
            'If you did not create an account, you can ignore this email.',
          ].join('\n'),
      html: isAdmin
        ? `
        <div style="font-family:ui-sans-serif,system-ui,sans-serif;line-height:1.5;color:#0b1220">
          <p style="font-size:12px;letter-spacing:0.12em;text-transform:uppercase;color:#64748b">Specko AI Admin</p>
          <h1 style="font-size:20px;margin:8px 0 16px">Admin sign-in</h1>
          <p>Enter this code to access the operations console. It expires in <strong>15 minutes</strong>.</p>
          <p style="margin:24px 0;font-size:28px;letter-spacing:0.35em;font-weight:700;font-family:ui-monospace,monospace">${code}</p>
          <p style="font-size:12px;color:#64748b">If you did not request this, ignore this email.</p>
        </div>
      `
        : `
        <div style="font-family:ui-sans-serif,system-ui,sans-serif;line-height:1.5;color:#0b1220">
          <p style="font-size:12px;letter-spacing:0.12em;text-transform:uppercase;color:#64748b">Specko AI</p>
          <h1 style="font-size:20px;margin:8px 0 16px">Verify your email</h1>
          <p>Enter this code to finish creating your account. It expires in <strong>15 minutes</strong>.</p>
          <p style="margin:24px 0;font-size:28px;letter-spacing:0.35em;font-weight:700;font-family:ui-monospace,monospace">${code}</p>
          <p style="font-size:12px;color:#64748b">If you did not create an account, ignore this email.</p>
        </div>
      `,
    });

    if (!sent) {
      if (process.env.NODE_ENV === 'development') {
        this.logger.warn(
          `[DEV AUTH] Email send failed; OTP for ${email} (${purpose}): ${code}`,
        );
        return;
      }
      this.logger.error(`OTP email send FAILED for ${email}`);
      throw new BadRequestException('Could not send verification email. Try again shortly.');
    }

    this.logger.log(`OTP email sent to ${email} (${purpose})`);
  }

  private async issueTokens(userId: string, email: string, role: string) {
    const accessToken = await this.jwtService.signAsync(
      { sub: userId, email, role },
      {
        secret: process.env.JWT_ACCESS_SECRET ?? 'dev-access-secret-change-me',
        expiresIn: '15m',
      },
    );

    const refreshToken = randomBytes(48).toString('hex');
    const tokenHash = this.hashToken(refreshToken);
    const now = new Date();
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    await this.prisma.$transaction([
      this.prisma.refreshToken.create({
        data: { userId, tokenHash, expiresAt, lastUsedAt: now },
      }),
      this.prisma.user.update({
        where: { id: userId },
        data: { lastActiveAt: now },
      }),
    ]);

    return {
      success: true as const,
      data: {
        accessToken,
        refreshToken,
        expiresIn: 900,
        user: { id: userId, email, role },
      },
    };
  }

  private hashToken(token: string) {
    return createHash('sha256').update(token).digest('hex');
  }
}
