import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes } from 'node:crypto';

import { ForbiddenException } from '@nestjs/common';

import { PrismaService } from '../prisma/prisma.service';

const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const STEP_MS = 30_000;

function encryptionKey(): Buffer {
  const raw =
    process.env.TOTP_ENCRYPTION_KEY?.trim() ||
    process.env.JWT_ACCESS_SECRET?.trim() ||
    'dev-access-secret-change-me';
  return createHash('sha256').update(raw).digest();
}

export function encryptTotpSecret(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(), iv);
  const enc = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('base64url')}.${tag.toString('base64url')}.${enc.toString('base64url')}`;
}

export function decryptTotpSecret(payload: string): string {
  const [ivB64, tagB64, encB64] = payload.split('.');
  if (!ivB64 || !tagB64 || !encB64) {
    throw new ForbiddenException('Authenticator is not configured.');
  }
  const decipher = createDecipheriv('aes-256-gcm', encryptionKey(), Buffer.from(ivB64, 'base64url'));
  decipher.setAuthTag(Buffer.from(tagB64, 'base64url'));
  return Buffer.concat([
    decipher.update(Buffer.from(encB64, 'base64url')),
    decipher.final(),
  ]).toString('utf8');
}

export function generateTotpSecret(byteLength = 20): string {
  const bytes = randomBytes(byteLength);
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += BASE32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += BASE32[(value << (5 - bits)) & 31];
  return out;
}

function decodeBase32(input: string): Buffer {
  const clean = input.replace(/=+$/g, '').toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const char of clean) {
    const idx = BASE32.indexOf(char);
    if (idx < 0) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

export function totpAtStep(secret: string, step: number): string {
  const counter = Buffer.alloc(8);
  let n = step;
  for (let i = 7; i >= 0; i -= 1) {
    counter[i] = n & 0xff;
    n = Math.floor(n / 256);
  }
  const hmac = createHmac('sha1', decodeBase32(secret)).update(counter).digest();
  const offset = hmac[hmac.length - 1]! & 0x0f;
  const bin =
    ((hmac[offset]! & 0x7f) << 24) |
    (hmac[offset + 1]! << 16) |
    (hmac[offset + 2]! << 8) |
    hmac[offset + 3]!;
  return String(bin % 1_000_000).padStart(6, '0');
}

/** Returns the matched time step, or null when the code is wrong or already used. */
export function matchTotpStep(secret: string, code: string, lastStep: number | null, now = Date.now()): number | null {
  const normalized = code.replace(/\s/g, '');
  if (!/^\d{6}$/.test(normalized)) return null;
  const current = Math.floor(now / STEP_MS);
  for (const delta of [0, -1, 1]) {
    const step = current + delta;
    if (lastStep != null && step <= lastStep) continue;
    if (totpAtStep(secret, step) === normalized) return step;
  }
  return null;
}

export function totpAuthUri(email: string, secret: string): string {
  const label = encodeURIComponent(`Specko AI:${email}`);
  const params = new URLSearchParams({
    secret,
    issuer: 'Specko AI',
    algorithm: 'SHA1',
    digits: '6',
    period: '30',
  });
  return `otpauth://totp/${label}?${params.toString()}`;
}

export async function assertWithdrawTotp(
  prisma: PrismaService,
  userId: string,
  code: string | undefined,
): Promise<void> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { totpEnabled: true, totpSecretEnc: true, totpLastStep: true },
  });
  if (!user?.totpEnabled) return;
  if (!user.totpSecretEnc) {
    throw new ForbiddenException('Authenticator is enabled but missing. Turn it off and set it up again in Settings.');
  }
  const step = matchTotpStep(decryptTotpSecret(user.totpSecretEnc), code ?? '', user.totpLastStep);
  if (step == null) {
    throw new ForbiddenException('Enter the current code from your authenticator.');
  }
  const claimed = await prisma.user.updateMany({
    where: {
      id: userId,
      totpEnabled: true,
      OR: [{ totpLastStep: null }, { totpLastStep: { lt: step } }],
    },
    data: { totpLastStep: step },
  });
  if (claimed.count !== 1) {
    throw new ForbiddenException('That authenticator code was already used.');
  }
}
