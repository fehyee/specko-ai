'use client';

import { ClipboardPaste, X } from 'lucide-react';
import type { RefObject } from 'react';

import { cn } from '@sic-ai/ui';

type Props = {
  value: string;
  onValueChange: (value: string) => void;
  inputRef?: RefObject<HTMLInputElement | null>;
  className?: string;
};

export function SearchFieldActions({ value, onValueChange, inputRef, className }: Props) {
  async function paste() {
    try {
      const text = (await navigator.clipboard.readText()).replace(/\s+/g, ' ').trim();
      if (text) onValueChange(text);
    } catch {
      /* Clipboard access can be denied. The field stays focused so the user can paste manually. */
    }
    inputRef?.current?.focus();
  }

  function clear() {
    onValueChange('');
    inputRef?.current?.focus();
  }

  return (
    <div className={cn('flex shrink-0 items-center', className)}>
      <button
        type="button"
        onClick={() => void paste()}
        aria-label="Paste"
        title="Paste"
        className="inline-flex h-7 w-7 items-center justify-center text-sic-muted hover:text-sic-foreground"
      >
        <ClipboardPaste className="h-3.5 w-3.5" strokeWidth={1.7} />
      </button>
      {value.trim() ? (
        <button
          type="button"
          onClick={clear}
          aria-label="Clear"
          title="Clear"
          className="inline-flex h-7 w-7 items-center justify-center text-sic-muted hover:text-sic-foreground"
        >
          <X className="h-3.5 w-3.5" strokeWidth={1.7} />
        </button>
      ) : null}
    </div>
  );
}
