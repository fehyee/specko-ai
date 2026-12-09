'use client';

import { fetchSpeechAudio } from '@/lib/voice';

type Listener = (speaking: boolean) => void;

let audioEl: HTMLAudioElement | null = null;
let objectUrl: string | null = null;
let speaking = false;
const listeners = new Set<Listener>();

function emit() {
  for (const listener of listeners) listener(speaking);
}

function cleanupAudio() {
  if (audioEl) {
    audioEl.onended = null;
    audioEl.onerror = null;
    audioEl.pause();
    audioEl.src = '';
    audioEl = null;
  }
  if (objectUrl) {
    URL.revokeObjectURL(objectUrl);
    objectUrl = null;
  }
}

export function stopSpeaking() {
  cleanupAudio();
  if (speaking) {
    speaking = false;
    emit();
  }
}

export function isSpeaking() {
  return speaking;
}

export function subscribeSpeaking(listener: Listener) {
  listeners.add(listener);
  listener(speaking);
  return () => {
    listeners.delete(listener);
  };
}

export async function speakText(text: string): Promise<void> {
  const cleaned = text.trim();
  if (!cleaned) return;

  stopSpeaking();
  speaking = true;
  emit();

  try {
    const blob = await fetchSpeechAudio(cleaned);
    const url = URL.createObjectURL(blob);
    objectUrl = url;
    const audio = new Audio(url);
    audioEl = audio;

    await new Promise<void>((resolve, reject) => {
      audio.onended = () => resolve();
      audio.onerror = () => reject(new Error('Playback failed'));
      void audio.play().catch(reject);
    });
  } finally {
    cleanupAudio();
    speaking = false;
    emit();
  }
}
