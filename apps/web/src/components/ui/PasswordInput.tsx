'use client';

import { Eye, EyeOff } from 'lucide-react';
import { useId, useState, type InputHTMLAttributes } from 'react';

import { cn } from '@sic-ai/ui';

type PasswordInputProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> & {
  label?: string;
  /** Outer label wrapper; set false when parent already provides label chrome */
  showLabel?: boolean;
};

export function PasswordInput({
  label = 'Password',
  showLabel = true,
  className,
  id,
  disabled,
  ...props
}: PasswordInputProps) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const [visible, setVisible] = useState(false);

  const field = (
    <div className="relative mt-1.5">
      <input
        {...props}
        id={inputId}
        type={visible ? 'text' : 'password'}
        disabled={disabled}
        className={cn(
          'h-11 w-full border border-sic-border bg-sic-surface/70 py-2 pr-11 pl-3 text-sm text-sic-foreground outline-none',
          'placeholder:text-sic-muted/60 focus:border-sic-primary/50',
          'disabled:cursor-not-allowed disabled:opacity-60',
          className,
        )}
      />
      <button
        type="button"
        tabIndex={-1}
        disabled={disabled}
        aria-label={visible ? 'Hide password' : 'Show password'}
        aria-pressed={visible}
        onClick={() => setVisible((v) => !v)}
        className={cn(
          'absolute top-1/2 right-1.5 flex h-8 w-8 -translate-y-1/2 items-center justify-center',
          'text-sic-muted transition-colors hover:text-sic-foreground',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sic-primary/50',
          'disabled:pointer-events-none disabled:opacity-50',
        )}
      >
        {visible ? (
          <EyeOff className="h-4 w-4" strokeWidth={1.75} aria-hidden />
        ) : (
          <Eye className="h-4 w-4" strokeWidth={1.75} aria-hidden />
        )}
      </button>
    </div>
  );

  if (!showLabel) return field;

  return (
    <label className="block" htmlFor={inputId}>
      <span className="font-mono text-[10px] tracking-[0.18em] text-sic-muted uppercase">{label}</span>
      {field}
    </label>
  );
}
