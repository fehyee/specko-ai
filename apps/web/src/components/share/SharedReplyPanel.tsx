'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';

import { SicWordmark } from '@/components/brand/Logo';
import { ChatMarkdown } from '@/components/investigate/ChatMarkdown';
import { getAccessToken, getRefreshToken } from '@/lib/auth';
import { fetchSharedReply, type SharedReplyView } from '@/lib/shares';

type Props = {
  initial: SharedReplyView;
};

export function SharedReplyPanel({ initial }: Props) {
  const [reply, setReply] = useState(initial);

  useEffect(() => {
    if (!getAccessToken() && !getRefreshToken()) return;
    let cancelled = false;
    void fetchSharedReply(initial.id, { auth: true })
      .then((next) => {
        if (!cancelled) setReply(next);
      })
      .catch(() => {
        /* keep the public preview */
      });
    return () => {
      cancelled = true;
    };
  }, [initial.id]);

  const next = `/s/${reply.id}`;

  return (
    <article className="relative overflow-hidden border border-sic-primary/25 bg-sic-primary-muted/30 px-4 py-4">
      <div className="pointer-events-none absolute inset-0 flex items-center justify-center" aria-hidden>
        <div className="flex flex-col items-center gap-3 opacity-[0.16]">
          {/* eslint-disable-next-line @next/next/no-img-element -- decorative watermark */}
          <img src="/brand/logo.png" alt="" className="h-auto w-[min(46%,180px)]" />
          <SicWordmark className="font-display text-sm tracking-[0.18em] text-sic-foreground sm:text-base" />
        </div>
      </div>

      <div className="relative">
        <p className="font-mono text-[9px] tracking-[0.14em] text-sic-muted uppercase">Specko</p>
        <div className={reply.locked ? 'relative max-h-64 overflow-hidden' : undefined}>
          <ChatMarkdown content={reply.content} className="mt-2" />
          {reply.locked ? (
            <div className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-sic-background to-transparent" />
          ) : null}
        </div>

        {reply.locked ? (
          <div className="relative mt-4 border border-sic-border bg-sic-background/80 px-3 py-3 text-center">
            <p className="text-sm text-sic-foreground">Log in to read the rest of this reply.</p>
            <Link
              href={`/login?next=${encodeURIComponent(next)}`}
              className="mt-3 inline-flex h-9 items-center justify-center bg-sic-primary px-4 text-sm font-medium text-sic-background hover:bg-sic-primary/90"
            >
              Log in
            </Link>
          </div>
        ) : null}
      </div>
    </article>
  );
}
