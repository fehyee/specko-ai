'use client';

import { useRef, useState, type MouseEvent, type PointerEvent } from 'react';
import { Check, Copy, Share2 } from 'lucide-react';

import { cn } from '@sic-ai/ui';
import { createSharedReply, sharedReplyPath } from '@/lib/shares';

type ShareSource = 'ask' | 'investigate';

type Props = {
  text: string;
  title?: string;
  /** Saved assistant message. Share publishes this reply, not the raw text. */
  messageId?: string;
  source?: ShareSource;
  disabled?: boolean;
  className?: string;
  onError?: (message: string) => void;
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function CopyShareButtons({
  text,
  title = 'Specko',
  messageId,
  source = 'ask',
  disabled,
  className,
  onError,
}: Props) {
  const [copied, setCopied] = useState(false);
  const [shareNote, setShareNote] = useState<'shared' | 'copied' | null>(null);
  const shareTask = useRef<Promise<string> | null>(null);
  const trimmed = text.trim();
  const canPublish = Boolean(messageId && UUID_RE.test(messageId));
  if (!trimmed) return null;

  function shareUrl() {
    if (!messageId || !canPublish) return null;
    if (!shareTask.current) {
      shareTask.current = createSharedReply(messageId, source)
        .then((share) => `${window.location.origin}${sharedReplyPath(share.id)}`)
        .catch((err: unknown) => {
          shareTask.current = null;
          throw err;
        });
    }
    return shareTask.current;
  }

  function warmShare(event: PointerEvent<HTMLButtonElement>) {
    if (event.button !== 0 || !canPublish) return;
    void shareUrl()?.catch(() => {
      /* the click handler reports the failure */
    });
  }

  function flashCopied() {
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1400);
  }

  function flashShare(note: 'shared' | 'copied') {
    setShareNote(note);
    window.setTimeout(() => setShareNote(null), 1600);
  }

  async function writeClipboard() {
    await navigator.clipboard.writeText(trimmed);
  }

  function onCopy() {
    void writeClipboard()
      .then(() => flashCopied())
      .catch(() => onError?.('Could not copy to clipboard.'));
  }

  function onShare(event: MouseEvent<HTMLButtonElement>) {
    // Keep this sync until navigator.share() so browsers retain the user gesture.
    event.preventDefault();
    event.stopPropagation();

    const pending = shareUrl();
    if (!pending) {
      onError?.('This reply is not ready to share yet.');
      return;
    }

    void pending
      .then(async (url) => {
        const teaser = trimmed.replace(/\s+/g, ' ').slice(0, 140);
        const data: ShareData = { title, text: teaser, url };
        if (typeof navigator.share === 'function') {
          try {
            const allowed =
              typeof navigator.canShare !== 'function' ||
              (() => {
                try {
                  return navigator.canShare(data);
                } catch {
                  return true;
                }
              })();
            if (allowed) {
              await navigator.share(data);
              flashShare('shared');
              return;
            }
          } catch (err: unknown) {
            if (err instanceof Error && err.name === 'AbortError') return;
          }
        }
        await navigator.clipboard.writeText(url);
        flashShare('copied');
      })
      .catch((err: unknown) => {
        onError?.(err instanceof Error ? err.message : 'Could not share this reply.');
      });
  }

  return (
    <div className={cn('flex items-center gap-0.5', className)}>
      <button
        type="button"
        disabled={disabled}
        onClick={onCopy}
        title={copied ? 'Copied' : 'Copy reply'}
        aria-label={copied ? 'Copied' : 'Copy reply'}
        className={cn(
          'inline-flex h-6 w-6 items-center justify-center text-sic-muted transition-colors hover:text-sic-primary disabled:opacity-40',
          copied && 'text-sic-primary',
        )}
      >
        {copied ? (
          <Check className="h-3.5 w-3.5" strokeWidth={1.8} />
        ) : (
          <Copy className="h-3.5 w-3.5" strokeWidth={1.8} />
        )}
      </button>
      <button
        type="button"
        disabled={disabled || !canPublish}
        onPointerDown={warmShare}
        onClick={onShare}
        title={
          !canPublish
            ? 'Saving reply…'
            : shareNote === 'shared'
              ? 'Shared'
              : shareNote === 'copied'
                ? 'Link copied'
                : 'Share reply'
        }
        aria-label={
          shareNote === 'shared'
            ? 'Shared'
            : shareNote === 'copied'
              ? 'Copied — share unavailable'
              : 'Share reply'
        }
        className={cn(
          'inline-flex h-6 w-6 items-center justify-center text-sic-muted transition-colors hover:text-sic-primary disabled:opacity-40',
          shareNote && 'text-sic-primary',
        )}
      >
        {shareNote ? (
          <Check className="h-3.5 w-3.5" strokeWidth={1.8} />
        ) : (
          <Share2 className="h-3.5 w-3.5" strokeWidth={1.8} />
        )}
      </button>
    </div>
  );
}
