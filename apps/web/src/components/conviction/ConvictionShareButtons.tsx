'use client';

import { useState } from 'react';
import { Button, cn } from '@sic-ai/ui';
import { Copy, Download, Loader2, Send } from 'lucide-react';

import { InfoTip } from '@/components/conviction/InfoTip';
import { useToast } from '@/components/ui/toast';
import {
  copyConvictionOgFile,
  downloadConvictionOgFile,
  fetchConvictionOgFile,
  telegramShareUrl,
  twitterShareUrl,
  type PublicConviction,
  convictionShareText,
} from '@/lib/convictions';
import { stayOnThisOrigin } from '@/lib/product-links';

function isMobileShareDevice() {
  if (typeof navigator === 'undefined') return false;
  return /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
}

/** Prefer a real <a> navigation — reliable after/without await, and avoids about:blank flash-close. */
function openExternal(url: string) {
  const a = document.createElement('a');
  a.href = url;
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  document.body.appendChild(a);
  a.click();
  a.remove();
}

export function ConvictionShareButtons({
  url,
  card,
  className,
}: {
  url: string;
  card: Pick<PublicConviction, 'slug' | 'token' | 'handle' | 'priceUsd' | 'marketCapUsd'>;
  className?: string;
}) {
  const { push } = useToast();
  const shareUrl = stayOnThisOrigin(url);
  const text = convictionShareText(card);
  const [busy, setBusy] = useState<'x' | 'tg' | 'img' | null>(null);

  async function prepCardImage() {
    const file = await fetchConvictionOgFile(card.slug);
    downloadConvictionOgFile(file);
    const copied = await copyConvictionOgFile(file);
    push({
      tone: 'success',
      title: 'Card image ready',
      description: copied
        ? 'PNG downloaded and copied. Attach or paste it — the link also unfurls the card.'
        : 'PNG downloaded. Attach it to the post. The public link also unfurls the card.',
    });
  }

  function shareWithImage(kind: 'x' | 'tg') {
    const intent = kind === 'x' ? twitterShareUrl(shareUrl, text) : telegramShareUrl(shareUrl, text);

    // Desktop: open X/Telegram immediately in the click gesture, then prep PNG in background.
    // (about:blank + close + Web Share was flashing a dead tab on production Chrome.)
    if (!isMobileShareDevice()) {
      openExternal(intent);
      setBusy(kind);
      void prepCardImage()
        .catch(() => {
          push({
            tone: 'warning',
            title: 'Composer opened',
            description: 'Could not attach the PNG. The link still unfurls the card image.',
          });
        })
        .finally(() => setBusy(null));
      return;
    }

    setBusy(kind);
    void (async () => {
      try {
        const file = await fetchConvictionOgFile(card.slug);
        const canFiles =
          typeof navigator.share === 'function' &&
          typeof navigator.canShare === 'function' &&
          navigator.canShare({ files: [file] });
        if (canFiles) {
          try {
            await navigator.share({
              title: `$${card.token.symbol} Conviction Call-out`,
              text: `${text}\n${shareUrl}`,
              files: [file],
            });
            return;
          } catch (err) {
            if (err instanceof Error && err.name === 'AbortError') return;
          }
        }
        downloadConvictionOgFile(file);
        const copied = await copyConvictionOgFile(file);
        openExternal(intent);
        push({
          tone: 'success',
          title: 'Card image ready',
          description: copied
            ? 'PNG downloaded and copied. Attach or paste it — the link also unfurls the card.'
            : 'PNG downloaded. Attach it to the post. The public link also unfurls the card.',
        });
      } catch {
        openExternal(intent);
        push({
          tone: 'warning',
          title: 'Opened composer',
          description: 'Could not attach the PNG. The link still unfurls the card image.',
        });
      } finally {
        setBusy(null);
      }
    })();
  }

  async function saveImage() {
    setBusy('img');
    try {
      const file = await fetchConvictionOgFile(card.slug);
      downloadConvictionOgFile(file);
      const copied = await copyConvictionOgFile(file);
      push({
        tone: 'success',
        title: 'Card image saved',
        description: copied ? 'PNG downloaded and copied to clipboard.' : 'PNG downloaded.',
      });
    } catch (err) {
      push({
        tone: 'danger',
        title: 'Could not save image',
        description: err instanceof Error ? err.message : 'Try again in a moment.',
      });
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className={cn('flex flex-wrap items-center gap-2', className)}>
      <span className="inline-flex items-center gap-1">
        <Button
          type="button"
          variant="secondary"
          size="sm"
          onClick={() => {
            void navigator.clipboard.writeText(shareUrl).then(() => {
              push({
                tone: 'success',
                title: 'Link copied',
                description: 'X and Telegram unfurl this URL as the card image.',
              });
            });
          }}
        >
          <Copy className="h-3.5 w-3.5" />
          Copy link
        </Button>
        <InfoTip
          label="About copy link"
          text="Public /c/… URL. X and Telegram fetch the Open Graph PNG and show the card as a large image. No wallet or tx on the link."
        />
      </span>
      <span className="inline-flex items-center gap-1">
        <Button
          type="button"
          size="sm"
          disabled={busy != null}
          onClick={() => shareWithImage('x')}
        >
          {busy === 'x' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
          Post on X
        </Button>
        <InfoTip
          label="About posting on X"
          text="Opens a tweet with the public link. Downloads the card PNG so you can attach it. X also unfurls the same card from the link."
        />
      </span>
      <span className="inline-flex items-center gap-1">
        <Button
          type="button"
          variant="secondary"
          size="sm"
          disabled={busy != null}
          onClick={() => shareWithImage('tg')}
        >
          {busy === 'tg' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
          Telegram
        </Button>
        <InfoTip
          label="About Telegram share"
          text="Opens Telegram with the unfurl link and downloads the card PNG. On phones, may use the system share sheet when available."
        />
      </span>
      <span className="inline-flex items-center gap-1">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={busy != null}
          onClick={() => void saveImage()}
        >
          {busy === 'img' ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Download className="h-3.5 w-3.5" />
          )}
          Save image
        </Button>
        <InfoTip
          label="About save image"
          text="Downloads the 1200×630 card PNG. Paste or attach it anywhere. Same image X and Telegram use for link previews."
        />
      </span>
    </div>
  );
}
