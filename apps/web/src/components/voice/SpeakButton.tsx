'use client';

import { useEffect, useState } from 'react';
import { Loader2, Volume2, VolumeX } from 'lucide-react';

import { cn } from '@sic-ai/ui';

import { isSpeaking, speakText, stopSpeaking, subscribeSpeaking } from '@/lib/tts-player';

type Props = {
  text: string;
  disabled?: boolean;
  className?: string;
  onError?: (message: string) => void;
};

export function SpeakButton({ text, disabled, className, onError }: Props) {
  const [speaking, setSpeaking] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => subscribeSpeaking(setSpeaking), []);

  const trimmed = text.trim();
  if (!trimmed) return null;

  return (
    <button
      type="button"
      disabled={disabled || loading}
      onClick={() => {
        if (speaking) {
          stopSpeaking();
          return;
        }
        setLoading(true);
        void speakText(trimmed)
          .catch((err) => {
            onError?.(err instanceof Error ? err.message : 'Could not play speech.');
          })
          .finally(() => setLoading(false));
      }}
      title={speaking ? 'Stop speaking' : 'Speak reply'}
      aria-label={speaking ? 'Stop speaking' : 'Speak reply'}
      className={cn(
        'inline-flex h-6 w-6 items-center justify-center text-sic-muted transition-colors hover:text-sic-primary disabled:opacity-40',
        speaking && 'text-sic-primary',
        className,
      )}
    >
      {loading && !speaking ? (
        <Loader2 className="h-3.5 w-3.5 animate-spin" />
      ) : speaking ? (
        <VolumeX className="h-3.5 w-3.5 animate-pulse" strokeWidth={1.8} />
      ) : (
        <Volume2 className="h-3.5 w-3.5" strokeWidth={1.8} />
      )}
    </button>
  );
}

export function useIsSpeaking() {
  const [speaking, setSpeaking] = useState(isSpeaking());
  useEffect(() => subscribeSpeaking(setSpeaking), []);
  return speaking;
}
