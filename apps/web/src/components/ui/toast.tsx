'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';

import { cn } from '@sic-ai/ui';

export type ToastTone = 'info' | 'success' | 'warning' | 'danger';

export type ToastInput = {
  title: string;
  description?: string;
  tone?: ToastTone;
  /** Mono eyebrow — defaults from tone */
  eyebrow?: string;
  durationMs?: number;
};

type ToastItem = ToastInput & {
  id: string;
  tone: ToastTone;
  createdAt: number;
};

type ToastContextValue = {
  push: (toast: ToastInput) => string;
  dismiss: (id: string) => void;
};

const ToastContext = createContext<ToastContextValue | null>(null);

const TONE: Record<
  ToastTone,
  {
    eyebrow: string;
    border: string;
    accent: string;
    icon: typeof Info;
    iconClass: string;
  }
> = {
  info: {
    eyebrow: 'Signal',
    border: 'border-sic-primary/35',
    accent: 'bg-sic-primary',
    icon: Info,
    iconClass: 'text-sic-primary',
  },
  success: {
    eyebrow: 'Confirmed',
    border: 'border-sic-success/35',
    accent: 'bg-sic-success',
    icon: CheckCircle2,
    iconClass: 'text-sic-success',
  },
  warning: {
    eyebrow: 'Caution',
    border: 'border-sic-warning/35',
    accent: 'bg-sic-warning',
    icon: AlertTriangle,
    iconClass: 'text-sic-warning',
  },
  danger: {
    eyebrow: 'Fault',
    border: 'border-sic-danger/40',
    accent: 'bg-sic-danger',
    icon: XCircle,
    iconClass: 'text-sic-danger',
  },
};

let toastSeq = 0;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const dismiss = useCallback((id: string) => {
    setItems((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const push = useCallback(
    (toast: ToastInput) => {
      const id = `toast-${++toastSeq}-${Date.now()}`;
      const tone = toast.tone ?? 'info';
      const item: ToastItem = {
        ...toast,
        id,
        tone,
        createdAt: Date.now(),
      };
      setItems((prev) => [...prev.slice(-4), item]);
      const duration = toast.durationMs ?? (tone === 'danger' ? 6500 : 4200);
      if (duration > 0) {
        window.setTimeout(() => dismiss(id), duration);
      }
      return id;
    },
    [dismiss],
  );

  const value = useMemo(() => ({ push, dismiss }), [push, dismiss]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      {mounted
        ? createPortal(
            <div
              className="pointer-events-none fixed top-[max(1rem,calc(env(safe-area-inset-top)+0.75rem))] right-[max(1rem,env(safe-area-inset-right))] z-[9990] flex w-[min(100vw-2rem,22rem)] flex-col gap-2"
              aria-live="polite"
              aria-relevant="additions"
            >
              {items.map((item) => (
                <ToastCard key={item.id} item={item} onDismiss={() => dismiss(item.id)} />
              ))}
            </div>,
            document.body,
          )
        : null}
    </ToastContext.Provider>
  );
}

function ToastCard({ item, onDismiss }: { item: ToastItem; onDismiss: () => void }) {
  const tone = TONE[item.tone];
  const Icon = tone.icon;

  return (
    <div
      role="status"
      className={cn(
        'pointer-events-auto relative overflow-hidden border bg-sic-surface/95 shadow-[0_18px_50px_rgba(0,0,0,0.55)] backdrop-blur-md',
        'animate-[sic-toast-in_220ms_ease-out]',
        tone.border,
      )}
    >
      <span aria-hidden className={cn('absolute inset-y-0 left-0 w-0.5', tone.accent)} />
      <div className="flex gap-3 px-3.5 py-3 pl-4">
        <Icon className={cn('mt-0.5 h-4 w-4 shrink-0', tone.iconClass)} strokeWidth={1.75} aria-hidden />
        <div className="min-w-0 flex-1">
          <p className={cn('font-mono text-[10px] tracking-[0.2em] uppercase', tone.iconClass)}>
            {item.eyebrow ?? tone.eyebrow}
          </p>
          <p className="mt-1 font-display text-sm tracking-wide text-sic-foreground">{item.title}</p>
          {item.description ? (
            <p className="mt-1 text-xs leading-relaxed text-sic-muted">{item.description}</p>
          ) : null}
        </div>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss"
          className="flex h-7 w-7 shrink-0 items-center justify-center text-sic-muted transition-colors hover:text-sic-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sic-primary/50"
        >
          <X className="h-3.5 w-3.5" strokeWidth={1.75} />
        </button>
      </div>
    </div>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error('useToast must be used within ToastProvider');
  }
  return ctx;
}
