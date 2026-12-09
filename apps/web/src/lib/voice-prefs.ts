'use client';

import { useEffect, useState } from 'react';

export type VoicePrefs = {
  /** After dictation, send the transcript automatically. */
  autoSend: boolean;
  /** After SIC finishes a reply, speak it automatically. */
  autoSpeak: boolean;
};

export const DEFAULT_VOICE_PREFS: VoicePrefs = {
  autoSend: true,
  autoSpeak: true,
};

const STORAGE_KEY = 'sic.voice.prefs.v1';
export const VOICE_PREFS_EVENT = 'sic-voice-prefs';

function isBool(value: unknown, fallback: boolean) {
  return typeof value === 'boolean' ? value : fallback;
}

export function getVoicePrefs(): VoicePrefs {
  if (typeof window === 'undefined') return { ...DEFAULT_VOICE_PREFS };
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_VOICE_PREFS };
    const parsed = JSON.parse(raw) as Partial<VoicePrefs>;
    return {
      autoSend: isBool(parsed.autoSend, DEFAULT_VOICE_PREFS.autoSend),
      autoSpeak: isBool(parsed.autoSpeak, DEFAULT_VOICE_PREFS.autoSpeak),
    };
  } catch {
    return { ...DEFAULT_VOICE_PREFS };
  }
}

export function setVoicePrefs(patch: Partial<VoicePrefs>): VoicePrefs {
  const next = { ...getVoicePrefs(), ...patch };
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  window.dispatchEvent(new CustomEvent(VOICE_PREFS_EVENT, { detail: next }));
  return next;
}

export function useVoicePrefs(): [VoicePrefs, (patch: Partial<VoicePrefs>) => void] {
  const [prefs, setPrefs] = useState<VoicePrefs>(DEFAULT_VOICE_PREFS);

  useEffect(() => {
    setPrefs(getVoicePrefs());
    const onChange = (event: Event) => {
      const detail = (event as CustomEvent<VoicePrefs>).detail;
      setPrefs(detail ?? getVoicePrefs());
    };
    window.addEventListener(VOICE_PREFS_EVENT, onChange);
    return () => window.removeEventListener(VOICE_PREFS_EVENT, onChange);
  }, []);

  return [
    prefs,
    (patch) => {
      setPrefs(setVoicePrefs(patch));
    },
  ];
}
