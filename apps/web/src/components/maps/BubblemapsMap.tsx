'use client';

import {
  bubblemapsEmbedUrl,
  bubblemapsPublicUrl,
  isBubblemapsEmbedBlocked,
  isBubblemapsSupported,
} from '@/lib/bubblemaps-embeds';

type Props = {
  chain: string;
  address: string;
  className?: string;
  title?: string;
};

export function BubblemapsMap({ chain, address, className, title }: Props) {
  const shell =
    className ??
    'flex h-full w-full items-center justify-center bg-sic-background/40 px-4 text-center';

  if (!isBubblemapsSupported(chain)) {
    return (
      <div className={shell}>
        <p className="text-sm text-sic-muted">
          Bubblemaps is not available on <span className="font-mono text-sic-foreground">{chain}</span>
          .
        </p>
      </div>
    );
  }

  if (isBubblemapsEmbedBlocked()) {
    const publicUrl = bubblemapsPublicUrl({ chain, address });
    return (
      <div className={shell}>
        <div className="max-w-sm space-y-3">
          <p className="text-sm text-sic-foreground">Map embed needs a Bubblemaps partner ID</p>
          <p className="text-xs leading-relaxed text-sic-muted">
            The <span className="font-mono text-sic-foreground">demo</span> partner only works on
            localhost. Ask Bubblemaps to whitelist{' '}
            <span className="font-mono text-sic-foreground">specko.ai</span> and set{' '}
            <span className="font-mono text-sic-foreground">NEXT_PUBLIC_BUBBLEMAPS_PARTNER_ID</span>{' '}
            on Vercel.
          </p>
          {publicUrl ? (
            <a
              href={publicUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex text-xs font-medium text-sic-primary underline-offset-2 hover:underline"
            >
              Open on Bubblemaps →
            </a>
          ) : null}
        </div>
      </div>
    );
  }

  let src: string;
  try {
    src = bubblemapsEmbedUrl({ chain, address });
  } catch (error) {
    return (
      <div className={shell}>
        <p className="text-sm text-sic-danger">
          {error instanceof Error ? error.message : 'Could not build Bubblemaps URL'}
        </p>
      </div>
    );
  }

  return (
    <iframe
      title={title ?? 'Bubblemaps'}
      src={src}
      className={className ?? 'h-full w-full border-0'}
      loading="lazy"
      allow="clipboard-write"
      referrerPolicy="no-referrer-when-downgrade"
    />
  );
}
