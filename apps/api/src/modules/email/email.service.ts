import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { lookup } from 'node:dns/promises';
import nodemailer from 'nodemailer';
import type SMTPTransport from 'nodemailer/lib/smtp-transport';

export type SendEmailInput = {
  to: string;
  subject: string;
  text: string;
  html?: string;
  attachments?: Array<{ filename: string; content: Buffer }>;
};

type Transport = 'resend' | 'smtp';

/** Dual transport: Resend HTTPS (Hobby-safe) + PrivateEmail SMTP. */
@Injectable()
export class EmailService implements OnModuleInit {
  private readonly logger = new Logger(EmailService.name);

  onModuleInit() {
    if (!this.isEnabled()) {
      this.logger.warn('Email disabled (EMAIL_ENABLED=false or unset providers)');
      return;
    }
    const transport = this.resolveTransport();
    if (!transport) {
      this.logger.warn('Email enabled but no transport configured (set RESEND_API_KEY or SMTP_*)');
      return;
    }
    this.logger.log(`Email transport active: ${transport}`);
  }

  isEnabled() {
    const flag = process.env.EMAIL_ENABLED?.trim().toLowerCase();
    if (flag === 'false' || flag === '0' || flag === 'off') return false;
    return Boolean(this.resolveTransport());
  }

  async send(input: SendEmailInput): Promise<boolean> {
    if (!this.isEnabled()) {
      this.logger.warn(`Email skip (disabled): ${input.subject} → ${input.to}`);
      return false;
    }
    const transport = this.resolveTransport();
    if (transport === 'resend') return this.sendViaResend(input);
    if (transport === 'smtp') return this.sendViaSmtp(input);
    this.logger.warn(`Email skip (no transport): ${input.subject} → ${input.to}`);
    return false;
  }

  private resolveTransport(): Transport | null {
    const forced = process.env.EMAIL_PROVIDER?.trim().toLowerCase();
    if (forced === 'resend') return process.env.RESEND_API_KEY?.trim() ? 'resend' : null;
    if (forced === 'smtp') return this.isSmtpConfigured() ? 'smtp' : null;
    if (process.env.RESEND_API_KEY?.trim()) return 'resend';
    if (this.isSmtpConfigured()) return 'smtp';
    return null;
  }

  private isSmtpConfigured() {
    return Boolean(
      process.env.SMTP_HOST?.trim() &&
        process.env.SMTP_USER?.trim() &&
        process.env.SMTP_PASS?.trim(),
    );
  }

  private fromAddress() {
    return (
      process.env.RESEND_FROM?.trim() ||
      process.env.SMTP_FROM?.trim() ||
      process.env.SMTP_USER?.trim() ||
      'Specko AI <noreply@localhost>'
    );
  }

  private async sendViaResend(input: SendEmailInput): Promise<boolean> {
    const apiKey = process.env.RESEND_API_KEY?.trim();
    if (!apiKey) return false;

    try {
      const body: Record<string, unknown> = {
        from: this.fromAddress(),
        to: [input.to],
        subject: input.subject,
        text: input.text,
      };
      if (input.html) body.html = input.html;
      if (input.attachments?.length) {
        body.attachments = input.attachments.map((item) => ({
          filename: item.filename,
          content: item.content.toString('base64'),
        }));
      }

      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(20_000),
      });

      if (!response.ok) {
        const detail = await response.text();
        this.logger.error(`Resend failed (${response.status}): ${detail.slice(0, 300)}`);
        return false;
      }
      const payload = (await response.json().catch(() => null)) as { id?: string } | null;
      this.logger.log(
        `Resend accepted → ${input.to} subject="${input.subject}" id=${payload?.id ?? 'unknown'}`,
      );
      return true;
    } catch (error) {
      this.logger.error(
        `Resend error: ${error instanceof Error ? error.message : 'unknown'}`,
      );
      return false;
    }
  }

  private async sendViaSmtp(input: SendEmailInput): Promise<boolean> {
    const host = process.env.SMTP_HOST!.trim();
    const port = Number(process.env.SMTP_PORT || 465);
    const secure =
      process.env.SMTP_SECURE?.trim() === 'true' ||
      (!process.env.SMTP_SECURE && port === 465);
    const forceIpv4 = process.env.SMTP_FORCE_IPV4?.trim().toLowerCase() === 'true';

    try {
      const options: SMTPTransport.Options = {
        host,
        port,
        secure,
        auth: {
          user: process.env.SMTP_USER!.trim(),
          pass: process.env.SMTP_PASS!.trim(),
        },
        tls: {
          minVersion: 'TLSv1.2',
          servername: host,
        },
        connectionTimeout: 20_000,
        greetingTimeout: 20_000,
        socketTimeout: 20_000,
      };

      if (!secure && port === 587) {
        options.requireTLS = true;
      }

      if (forceIpv4) {
        const { address } = await lookup(host, { family: 4 });
        options.host = address;
        options.tls = { ...(options.tls as object), servername: host };
      }

      const transporter = nodemailer.createTransport(options);
      await transporter.sendMail({
        from: this.fromAddress(),
        to: input.to,
        subject: input.subject,
        text: input.text,
        html: input.html,
        attachments: input.attachments?.map((item) => ({
          filename: item.filename,
          content: item.content,
        })),
      });
      return true;
    } catch (error) {
      this.logger.error(
        `SMTP error: ${error instanceof Error ? error.message : 'unknown'} (Hobby hosts often block 465/587 — use Resend)`,
      );
      return false;
    }
  }
}
