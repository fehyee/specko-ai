'use client';

import { useEffect, useState } from 'react';

import { cn } from '@sic-ai/ui';

import { TYPEWRITER_ENABLED } from '@/lib/typewriter';

type MarketingTypeOutProps = {
  text: string;
  /** Characters per second */
  speed?: number;
  delayMs?: number;
  className?: string;
};

/**
 * Lightweight homepage typewriter — types once, keeps text, no lingering cursor.
 */
export function MarketingTypeOut({
  text,
  speed = 40,
  delayMs = 0,
  className,
}: MarketingTypeOutProps) {
  const [displayed, setDisplayed] = useState(TYPEWRITER_ENABLED ? '' : text);
  const [typing, setTyping] = useState(TYPEWRITER_ENABLED && delayMs > 0);

  useEffect(() => {
    if (!TYPEWRITER_ENABLED) {
      setDisplayed(text);
      setTyping(false);
      return;
    }

    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (reducedMotion) {
      setDisplayed(text);
      setTyping(false);
      return;
    }

    setDisplayed('');
    setTyping(delayMs > 0);
    const msPerChar = Math.max(16, Math.round(1000 / speed));
    let index = 0;
    let interval: ReturnType<typeof setInterval> | undefined;

    const timeout = setTimeout(() => {
      setTyping(true);
      interval = setInterval(() => {
        index += 1;
        setDisplayed(text.slice(0, index));
        if (index >= text.length) {
          if (interval !== undefined) clearInterval(interval);
          setTyping(false);
        }
      }, msPerChar);
    }, delayMs);

    return () => {
      clearTimeout(timeout);
      if (interval !== undefined) clearInterval(interval);
    };
  }, [text, speed, delayMs]);

  return (
    <span className={cn(className)}>
      {displayed}
      {typing ? (
        <span
          aria-hidden
          className="ml-0.5 inline-block h-[0.9em] w-[2px] translate-y-px animate-pulse bg-current"
        />
      ) : null}
    </span>
  );
}
