'use client';

import { useEffect, useState } from 'react';
import { AudioLines, Mic } from 'lucide-react';

import { cn } from '@sic-ai/ui';

import { useIsSpeaking } from '@/components/voice/SpeakButton';
import { getMicActivity, subscribeMicActivity, type MicActivity } from '@/lib/mic-activity';

type Props = {
  className?: string;
};

export function VoiceActivityIndicator({ className }: Props) {
  const speaking = useIsSpeaking();
  const [mic, setMic] = useState<MicActivity>(getMicActivity());

  useEffect(() => subscribeMicActivity(setMic), []);

  if (!speaking && mic === 'idle') return null;

  const listening = mic === 'recording';
  const transcribing = mic === 'transcribing';

  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        'inline-flex items-center gap-2 border border-sic-primary/35 bg-sic-primary-muted/50 px-2.5 py-1 font-mono text-[10px] tracking-[0.14em] text-sic-primary uppercase',
        className,
      )}
    >
      {speaking ? (
        <>
          <AudioLines className="h-3.5 w-3.5 animate-pulse" strokeWidth={1.8} />
          <span>Specko speaking</span>
        </>
      ) : listening ? (
        <>
          <Mic className="h-3.5 w-3.5 animate-pulse" strokeWidth={1.8} />
          <span>Listening</span>
        </>
      ) : (
        <>
          <Mic className="h-3.5 w-3.5 animate-pulse opacity-70" strokeWidth={1.8} />
          <span>{transcribing ? 'Transcribing' : 'Voice'}</span>
        </>
      )}
    </div>
  );
}
