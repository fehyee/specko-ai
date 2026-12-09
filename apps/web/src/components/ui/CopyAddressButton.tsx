'use client';

import { useState } from 'react';
import { Check, Copy } from 'lucide-react';

import { cn } from '@sic-ai/ui';

type Props = {
  address: string;
  className?: string;
  /** Icon box size — default fits mono meta lines. */
  size?: 'sm' | 'md';
  title?: string;
};

export function CopyAddressButton({
  address,
  className,
  size = 'sm',
  title = 'Copy address',
}: Props) {
  const [copied, setCopied] = useState(false);
  const box = size === 'md' ? 'h-7 w-7' : 'h-5 w-5';
  const icon = size === 'md' ? 'h-3.5 w-3.5' : 'h-3 w-3';

  return (
    <button
      type="button"
      title={copied ? 'Copied' : title}
      aria-label={copied ? 'Address copied' : title}
      className={cn(
        'inline-flex shrink-0 items-center justify-center border border-sic-border text-sic-muted transition-colors hover:border-sic-primary/40 hover:text-sic-foreground',
        box,
        className,
      )}
      onClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        if (!address.trim()) return;
        void navigator.clipboard.writeText(address).then(() => {
          setCopied(true);
          window.setTimeout(() => setCopied(false), 1600);
        });
      }}
    >
      {copied ? (
        <Check className={cn(icon, 'text-sic-primary')} />
      ) : (
        <Copy className={icon} />
      )}
    </button>
  );
}
