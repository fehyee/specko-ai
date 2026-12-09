'use client';

import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { ChevronDown } from 'lucide-react';

import { cn } from '@sic-ai/ui';

export type SicSelectOption = {
  value: string;
  label: ReactNode;
  disabled?: boolean;
};

type SicSelectProps = {
  value: string;
  onChange: (value: string) => void;
  options: SicSelectOption[];
  disabled?: boolean;
  className?: string;
  buttonClassName?: string;
  menuClassName?: string;
  /** Where the menu opens relative to the button. Default `bottom`. */
  menuPlacement?: 'top' | 'bottom';
  placeholder?: string;
  id?: string;
  'aria-label'?: string;
  title?: string;
  name?: string;
};

export function SicSelect({
  value,
  onChange,
  options,
  disabled = false,
  className,
  buttonClassName,
  menuClassName,
  menuPlacement = 'bottom',
  placeholder = 'Select…',
  id,
  'aria-label': ariaLabel,
  title,
  name,
}: SicSelectProps) {
  const autoId = useId();
  const listboxId = `${autoId}-listbox`;
  const rootRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const selected = options.find((opt) => opt.value === value);
  const selectedIndex = Math.max(
    0,
    options.findIndex((opt) => opt.value === value),
  );
  const [highlight, setHighlight] = useState(selectedIndex);

  useEffect(() => {
    if (!open) return;
    setHighlight(selectedIndex);
  }, [open, selectedIndex]);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: MouseEvent) => {
      const target = event.target as Node | null;
      if (rootRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const pick = useCallback(
    (next: string) => {
      onChange(next);
      setOpen(false);
    },
    [onChange],
  );

  function onButtonKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (disabled) return;
    if (event.key === 'ArrowDown' || event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      setOpen(true);
    }
  }

  function onMenuKeyDown(event: KeyboardEvent<HTMLUListElement>) {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setHighlight((prev) => {
        let next = prev;
        for (let i = 0; i < options.length; i += 1) {
          next = (next + 1) % options.length;
          if (!options[next]?.disabled) return next;
        }
        return prev;
      });
      return;
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      setHighlight((prev) => {
        let next = prev;
        for (let i = 0; i < options.length; i += 1) {
          next = (next - 1 + options.length) % options.length;
          if (!options[next]?.disabled) return next;
        }
        return prev;
      });
      return;
    }
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      const opt = options[highlight];
      if (opt && !opt.disabled) pick(opt.value);
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      setOpen(false);
    }
  }

  return (
    <div ref={rootRef} className={cn('relative inline-block min-w-0', className)}>
      {name ? <input type="hidden" name={name} value={value} /> : null}
      <button
        type="button"
        id={id}
        disabled={disabled}
        title={title}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listboxId}
        onClick={() => setOpen((v) => !v)}
        onKeyDown={onButtonKeyDown}
        className={cn(
          'flex h-9 w-full items-center justify-between gap-2 border border-sic-border bg-sic-background px-2 text-left text-sm text-sic-foreground outline-none transition-colors',
          'hover:border-sic-border-strong focus-visible:border-sic-primary/50 focus-visible:ring-2 focus-visible:ring-sic-primary/40',
          'disabled:cursor-not-allowed disabled:opacity-60',
          open && 'border-sic-primary/50',
          buttonClassName,
        )}
      >
        <span className="min-w-0 truncate">{selected?.label ?? placeholder}</span>
        <ChevronDown
          className={cn(
            'h-3.5 w-3.5 shrink-0 text-sic-muted transition-transform',
            open && 'rotate-180',
          )}
          strokeWidth={1.7}
          aria-hidden
        />
      </button>

      {open ? (
        <ul
          id={listboxId}
          role="listbox"
          tabIndex={-1}
          aria-activedescendant={`${listboxId}-opt-${highlight}`}
          onKeyDown={onMenuKeyDown}
          className={cn(
            'absolute left-0 z-[80] max-h-60 min-w-full overflow-y-auto border border-sic-border bg-sic-surface py-1 shadow-[0_16px_48px_rgba(0,0,0,0.45)]',
            menuPlacement === 'top' ? 'bottom-[calc(100%+4px)]' : 'top-[calc(100%+4px)]',
            menuClassName,
          )}
        >
          {options.map((opt, index) => {
            const active = opt.value === value;
            const focused = index === highlight;
            return (
              <li key={opt.value} role="presentation">
                <button
                  type="button"
                  id={`${listboxId}-opt-${index}`}
                  role="option"
                  aria-selected={active}
                  disabled={opt.disabled}
                  onMouseEnter={() => setHighlight(index)}
                  onClick={() => {
                    if (!opt.disabled) pick(opt.value);
                  }}
                  className={cn(
                    'flex w-full items-center px-2.5 py-2 text-left text-sm transition-colors',
                    active
                      ? 'bg-sic-primary-muted text-sic-foreground'
                      : focused
                        ? 'bg-sic-surface-elevated text-sic-foreground'
                        : 'text-sic-muted hover:bg-sic-surface-elevated hover:text-sic-foreground',
                    opt.disabled && 'cursor-not-allowed opacity-40',
                  )}
                >
                  {opt.label}
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}
