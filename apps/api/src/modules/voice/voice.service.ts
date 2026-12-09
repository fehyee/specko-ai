import { BadRequestException, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';

const TTS_MAX_CHARS = 4096;
const TRANSCRIBE_MAX_BYTES = 25 * 1024 * 1024;

@Injectable()
export class VoiceService {
  private readonly logger = new Logger(VoiceService.name);

  isConfigured() {
    return Boolean(process.env.OPENAI_API_KEY?.trim());
  }

  private apiKey() {
    const key = process.env.OPENAI_API_KEY?.trim();
    if (!key) {
      throw new ServiceUnavailableException('Voice is not configured on this server');
    }
    return key;
  }

  /** Strip markdown / noise and rewrite money/addresses for natural TTS. */
  prepareSpeechText(raw: string): string {
    let text = raw.replace(/\r\n/g, '\n').trim();
    if (!text) return '';

    text = text
      .replace(/```[\s\S]*?```/g, ' ')
      .replace(/`([^`]+)`/g, '$1')
      .replace(/!\[[^\]]*]\([^)]+\)/g, ' ')
      .replace(/\[([^\]]+)]\([^)]+\)/g, '$1')
      .replace(/^#{1,6}\s+/gm, '')
      .replace(/^\s*[-*+]\s+/gm, '')
      .replace(/^\s*\d+\.\s+/gm, '')
      .replace(/[*_~]{1,3}/g, '')
      .replace(/\|/g, ' ')
      .replace(/\n{3,}/g, '\n\n')
      .replace(/[ \t]{2,}/g, ' ')
      .trim();

    // Tx hashes / wallet addresses — never spell hex digit-by-digit
    text = text.replace(/\b0x([a-fA-F0-9]{64})\b/g, (_m, hex: string) => {
      return `transaction hash ${hex.slice(0, 4)} … ${hex.slice(-4)}`;
    });
    text = text.replace(/\b0x([a-fA-F0-9]{40})\b/g, (_m, hex: string) => {
      return `wallet address ${hex.slice(0, 4)} … ${hex.slice(-4)}`;
    });

    // Solana-style base58 addresses (avoid spelling the whole string)
    text = text.replace(
      /\b([1-9A-HJ-NP-Za-km-z]{32,44})\b/g,
      (m: string) => {
        if (/^0x/i.test(m) || /^\d+$/.test(m)) return m;
        // Skip short ticker-like tokens that happen to match length poorly — require mixed case or length >= 40
        if (m.length < 40 && !/[A-Z]/.test(m)) return m;
        return `address ${m.slice(0, 4)} … ${m.slice(-4)}`;
      },
    );

    // Compact USD: $1.2M / $500K / $1.5B
    text = text.replace(
      /\$([\d,]+(?:\.\d+)?)([KMBTkmbt])\b/g,
      (_m, num: string, suffix: string) => {
        const scale =
          suffix.toUpperCase() === 'K'
            ? 'thousand'
            : suffix.toUpperCase() === 'M'
              ? 'million'
              : suffix.toUpperCase() === 'B'
                ? 'billion'
                : 'trillion';
        return `${num.replace(/,/g, '')} ${scale} dollars`;
      },
    );

    // Plain $1,234.56 → "1234 dollars and 56 cents" / "$12" → "12 dollars"
    text = text.replace(/\$([\d,]+)(?:\.(\d{1,2}))?\b/g, (_m, whole: string, cents?: string) => {
      const dollars = whole.replace(/,/g, '');
      if (cents && Number(cents) > 0) {
        return `${dollars} dollars and ${cents.padEnd(2, '0')} cents`;
      }
      return `${dollars} dollars`;
    });

    // USD/USDT/USDC amount phrases
    text = text.replace(
      /\b(USD|USDT|USDC)\s*([\d,]+(?:\.\d+)?)([KMBTkmbt])?\b/gi,
      (_m, unit: string, num: string, suffix?: string) => {
        const label =
          unit.toUpperCase() === 'USDT'
            ? 'Tether'
            : unit.toUpperCase() === 'USDC'
              ? 'U S D C'
              : 'U S dollars';
        const scale = suffix
          ? suffix.toUpperCase() === 'K'
            ? ' thousand'
            : suffix.toUpperCase() === 'M'
              ? ' million'
              : suffix.toUpperCase() === 'B'
                ? ' billion'
                : ' trillion'
          : '';
        return `${num.replace(/,/g, '')}${scale} ${label}`;
      },
    );
    text = text.replace(
      /\b([\d,]+(?:\.\d+)?)([KMBTkmbt])?\s*(USD|USDT|USDC)\b/gi,
      (_m, num: string, suffix: string | undefined, unit: string) => {
        const label =
          unit.toUpperCase() === 'USDT'
            ? 'Tether'
            : unit.toUpperCase() === 'USDC'
              ? 'U S D C'
              : 'U S dollars';
        const scale = suffix
          ? suffix.toUpperCase() === 'K'
            ? ' thousand'
            : suffix.toUpperCase() === 'M'
              ? ' million'
              : suffix.toUpperCase() === 'B'
                ? ' billion'
                : ' trillion'
          : '';
        return `${String(num).replace(/,/g, '')}${scale} ${label}`;
      },
    );

    // Brand name is spoken as "seek", not spelled S-I-C.
    text = text.replace(/\bS\.I\.C\.?\b/gi, 'seek');
    text = text.replace(/\bSIC\b/gi, 'seek');

    // Soften money phrasing so TTS doesn't stumble
    text = text.replace(/\bSmart Money\b/gi, 'institutional traders');
    text = text.replace(/\bmoney flow\b/gi, 'capital flow');
    text = text.replace(/\bmoney\b/gi, 'funds');

    text = text.replace(/[ \t]{2,}/g, ' ').replace(/\n{3,}/g, '\n\n').trim();

    if (text.length > TTS_MAX_CHARS) {
      text = `${text.slice(0, TTS_MAX_CHARS - 1).trimEnd()}…`;
    }
    return text;
  }

  async transcribe(input: {
    buffer: Buffer;
    mimeType?: string;
    filename?: string;
  }): Promise<{ text: string }> {
    if (!input.buffer?.length) {
      throw new BadRequestException('Audio is required');
    }
    if (input.buffer.length > TRANSCRIBE_MAX_BYTES) {
      throw new BadRequestException('Audio is too large (max 25MB)');
    }

    const mime = (input.mimeType || 'application/octet-stream').split(';')[0].trim();
    const filename = this.safeFilename(input.filename, mime);

    const form = new FormData();
    const bytes = new Uint8Array(input.buffer);
    form.append('file', new Blob([bytes], { type: mime }), filename);
      form.append('model', process.env.OPENAI_TRANSCRIBE_MODEL?.trim() || 'whisper-1');

    const response = await fetch('https://api.openai.com/v1/audio/transcriptions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${this.apiKey()}` },
      body: form,
    });

    const raw = (await response.json().catch(() => null)) as
      | { text?: string; error?: { message?: string } }
      | null;

    if (!response.ok) {
      const detail = raw?.error?.message || `HTTP ${response.status}`;
      this.logger.warn(`Transcribe failed: ${detail}`);
      throw new BadRequestException('Could not transcribe audio. Try again.');
    }

    const text = typeof raw?.text === 'string' ? raw.text.trim() : '';
    if (!text) {
      throw new BadRequestException('No speech detected. Try again.');
    }
    return { text };
  }

  async speak(rawText: string): Promise<{ audio: Buffer; contentType: string }> {
    const text = this.prepareSpeechText(rawText);
    if (!text) {
      throw new BadRequestException('Nothing to speak');
    }

    const response = await fetch('https://api.openai.com/v1/audio/speech', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.apiKey()}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: process.env.OPENAI_TTS_MODEL?.trim() || 'tts-1',
        voice: process.env.OPENAI_TTS_VOICE?.trim() || 'nova',
        input: text,
        response_format: 'mp3',
      }),
    });

    if (!response.ok) {
      const errBody = await response.text().catch(() => '');
      this.logger.warn(`TTS failed: HTTP ${response.status} ${errBody.slice(0, 200)}`);
      throw new BadRequestException('Could not generate speech. Try again.');
    }

    const arrayBuffer = await response.arrayBuffer();
    return {
      audio: Buffer.from(arrayBuffer),
      contentType: 'audio/mpeg',
    };
  }

  private safeFilename(name: string | undefined, mime: string): string {
    const base = (name || 'audio').replace(/[^\w.\-]+/g, '_').slice(0, 80);
    if (base.includes('.')) return base;
    const ext =
      mime.includes('webm')
        ? 'webm'
        : mime.includes('mp4') || mime.includes('m4a')
          ? 'mp4'
          : mime.includes('ogg')
            ? 'ogg'
            : mime.includes('wav')
              ? 'wav'
              : mime.includes('mpeg') || mime.includes('mp3')
                ? 'mp3'
                : 'webm';
    return `${base}.${ext}`;
  }
}
