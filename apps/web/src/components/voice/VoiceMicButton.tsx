'use client';

import { useCallback, useEffect, useImperativeHandle, useRef, useState, forwardRef } from 'react';
import { Loader2, Mic, Square } from 'lucide-react';

import { cn } from '@sic-ai/ui';

import { getMicActivity, setMicActivity } from '@/lib/mic-activity';
import { mergeComposerWithVoice, pickComposerDraft } from '@/lib/merge-composer-voice';
import {
  extensionForMime,
  micSupported,
  pickRecorderMimeType,
  transcribeAudio,
} from '@/lib/voice';
import { getVoicePrefs } from '@/lib/voice-prefs';

export type VoiceMicHandle = {
  /** True while recording or waiting on transcription. */
  isBusy: () => boolean;
  /**
   * Defer Send until voice finishes: keep typed text, stop mic if needed,
   * then onTranscript runs with autoSend so typed + spoken go out together.
   */
  deferSendUntilDone: () => void;
};

type Props = {
  disabled?: boolean;
  /** Current composer text — read when recording starts and again before merge. */
  getComposerText?: () => string;
  /**
   * Called with the full message (typed draft + spoken transcript already merged).
   * Parent should set the composer to this value and optionally send it.
   */
  onTranscript: (fullText: string, meta: { autoSend: boolean }) => void | Promise<void>;
  onError?: (message: string) => void;
  /** Fired when recording/transcribing starts or ends — so parents can defer Send. */
  onBusyChange?: (busy: boolean) => void;
  className?: string;
};

export const VoiceMicButton = forwardRef<VoiceMicHandle, Props>(function VoiceMicButton(
  { disabled, getComposerText, onTranscript, onError, onBusyChange, className },
  ref,
) {
  const [supported, setSupported] = useState(true);
  const [recording, setRecording] = useState(false);
  const [busy, setBusy] = useState(false);
  const mediaRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const mimeRef = useRef<string | undefined>(undefined);
  const draftAtStartRef = useRef('');
  /** When parent hits Send during recording, force send after merge. */
  const forceSendRef = useRef(false);

  const reportBusy = useCallback(
    (next: boolean) => {
      onBusyChange?.(next);
    },
    [onBusyChange],
  );

  useEffect(() => {
    setSupported(micSupported());
    return () => {
      setMicActivity('idle');
      stopTracks();
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        try {
          recorderRef.current.stop();
        } catch {
          /* ignore */
        }
      }
      reportBusy(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- unmount cleanup only
  }, []);

  const stopTracks = useCallback(() => {
    mediaRef.current?.getTracks().forEach((t) => t.stop());
    mediaRef.current = null;
  }, []);

  const finishRecording = useCallback(async () => {
    const mime = mimeRef.current || 'audio/webm';
    const blob = new Blob(chunksRef.current, { type: mime });
    chunksRef.current = [];
    stopTracks();
    recorderRef.current = null;

    if (blob.size < 200) {
      forceSendRef.current = false;
      onError?.('Recording too short. Hold a bit longer.');
      setMicActivity('idle');
      reportBusy(false);
      return;
    }

    setBusy(true);
    reportBusy(true);
    setMicActivity('transcribing');
    try {
      const filename = `voice.${extensionForMime(mime)}`;
      const spoken = await transcribeAudio(blob, filename);
      const live = getComposerText?.() ?? '';
      const existing = pickComposerDraft(live, draftAtStartRef.current);
      const fullText = mergeComposerWithVoice(existing, spoken);
      const prefsAuto = getVoicePrefs().autoSend;
      const autoSend = prefsAuto || forceSendRef.current;
      forceSendRef.current = false;
      await onTranscript(fullText, { autoSend });
    } catch (err) {
      forceSendRef.current = false;
      onError?.(err instanceof Error ? err.message : 'Could not transcribe audio.');
    } finally {
      setBusy(false);
      setMicActivity('idle');
      reportBusy(false);
    }
  }, [getComposerText, onError, onTranscript, reportBusy, stopTracks]);

  const stopRecording = useCallback(
    (opts?: { forceSend?: boolean }) => {
      if (opts?.forceSend) forceSendRef.current = true;
      const recorder = recorderRef.current;
      setRecording(false);
      setMicActivity('transcribing');
      reportBusy(true);
      if (recorder && recorder.state !== 'inactive') {
        try {
          recorder.stop();
        } catch {
          forceSendRef.current = false;
          stopTracks();
          setMicActivity('idle');
          reportBusy(false);
        }
      } else {
        forceSendRef.current = false;
        stopTracks();
        setMicActivity('idle');
        reportBusy(false);
      }
    },
    [reportBusy, stopTracks],
  );

  useImperativeHandle(
    ref,
    () => ({
      isBusy: () => recording || busy || getMicActivity() !== 'idle',
      deferSendUntilDone: () => {
        forceSendRef.current = true;
        if (recording) stopRecording({ forceSend: true });
      },
    }),
    [busy, recording, stopRecording],
  );

  const startRecording = useCallback(async () => {
    if (!micSupported()) {
      setSupported(false);
      onError?.('Microphone is not supported in this browser.');
      return;
    }

    try {
      // Capture typed/pasted draft BEFORE permission prompt / recording.
      draftAtStartRef.current = getComposerText?.() ?? '';
      forceSendRef.current = false;

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
        },
      });
      mediaRef.current = stream;
      const mime = pickRecorderMimeType();
      mimeRef.current = mime;
      const recorder = mime
        ? new MediaRecorder(stream, { mimeType: mime })
        : new MediaRecorder(stream);
      recorderRef.current = recorder;
      chunksRef.current = [];

      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunksRef.current.push(event.data);
      };
      recorder.onstop = () => {
        void finishRecording();
      };

      recorder.start();
      setRecording(true);
      setMicActivity('recording');
      reportBusy(true);
    } catch {
      stopTracks();
      setMicActivity('idle');
      reportBusy(false);
      onError?.('Microphone permission denied or unavailable.');
    }
  }, [finishRecording, getComposerText, onError, reportBusy, stopTracks]);

  if (!supported) {
    return (
      <button
        type="button"
        disabled
        title="Microphone not supported on this device/browser"
        className={cn(
          'inline-flex h-[38px] w-[38px] items-center justify-center border border-sic-border text-sic-muted opacity-50',
          className,
        )}
        aria-label="Microphone unavailable"
      >
        <Mic className="h-4 w-4" strokeWidth={1.8} />
      </button>
    );
  }

  return (
    <button
      type="button"
      disabled={disabled || busy}
      onClick={() => {
        if (recording) stopRecording();
        else void startRecording();
      }}
      title={recording ? 'Stop recording' : 'Dictate with microphone'}
      aria-pressed={recording}
      aria-label={recording ? 'Stop recording' : 'Start voice input'}
      className={cn(
        'inline-flex h-[38px] w-[38px] items-center justify-center border transition-colors',
        recording
          ? 'border-sic-danger/50 bg-sic-danger/15 text-sic-danger'
          : 'border-sic-border bg-sic-background text-sic-muted hover:border-sic-primary/40 hover:text-sic-primary',
        'disabled:opacity-50',
        className,
      )}
    >
      {busy ? (
        <Loader2 className="h-4 w-4 animate-spin" />
      ) : recording ? (
        <Square className="h-3.5 w-3.5 fill-current" strokeWidth={1.8} />
      ) : (
        <Mic className="h-4 w-4" strokeWidth={1.8} />
      )}
    </button>
  );
});
