import { apiFetch } from '@/lib/api';

export async function transcribeAudio(blob: Blob, filename = 'audio.webm'): Promise<string> {
  const form = new FormData();
  form.append('audio', blob, filename);

  const response = await apiFetch('/voice/transcribe', {
    method: 'POST',
    body: form,
  });

  const payload = (await response.json().catch(() => null)) as
    | { success?: boolean; data?: { text?: string }; message?: string; error?: string }
    | null;

  if (!response.ok) {
    throw new Error(
      payload?.message || payload?.error || 'Could not transcribe audio. Try again.',
    );
  }

  const text = payload?.data?.text?.trim();
  if (!text) throw new Error('No speech detected. Try again.');
  return text;
}

export async function fetchSpeechAudio(text: string): Promise<Blob> {
  const response = await apiFetch('/voice/speak', {
    method: 'POST',
    body: JSON.stringify({ text }),
  });

  if (!response.ok) {
    const payload = (await response.json().catch(() => null)) as
      | { message?: string; error?: string }
      | null;
    throw new Error(payload?.message || payload?.error || 'Could not generate speech.');
  }

  return response.blob();
}

export function pickRecorderMimeType(): string | undefined {
  if (typeof MediaRecorder === 'undefined') return undefined;
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/aac',
    'audio/ogg;codecs=opus',
  ];
  return candidates.find((type) => MediaRecorder.isTypeSupported(type));
}

export function extensionForMime(mime: string | undefined): string {
  const m = (mime || '').toLowerCase();
  if (m.includes('mp4') || m.includes('m4a') || m.includes('aac')) return 'mp4';
  if (m.includes('ogg')) return 'ogg';
  if (m.includes('wav')) return 'wav';
  if (m.includes('mpeg') || m.includes('mp3')) return 'mp3';
  return 'webm';
}

export function micSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices?.getUserMedia) &&
    typeof MediaRecorder !== 'undefined'
  );
}
