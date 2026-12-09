'use client';

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';

import { cn } from '@sic-ai/ui';

export type ConfirmRequest = {
  title: string;
  description?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  /** Defaults to danger (destructive). */
  tone?: 'danger' | 'default';
};

type Pending = ConfirmRequest & {
  resolve: (ok: boolean) => void;
};

type ConfirmContextValue = {
  confirm: (request: ConfirmRequest) => Promise<boolean>;
};

const ConfirmContext = createContext<ConfirmContextValue | null>(null);

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [pending, setPending] = useState<Pending | null>(null);
  const pendingRef = useRef<Pending | null>(null);

  const settle = useCallback((ok: boolean) => {
    const current = pendingRef.current;
    pendingRef.current = null;
    setPending(null);
    current?.resolve(ok);
  }, []);

  const confirm = useCallback((request: ConfirmRequest) => {
    return new Promise<boolean>((resolve) => {
      // Replace any in-flight prompt (same as stacked native confirms).
      if (pendingRef.current) {
        pendingRef.current.resolve(false);
      }
      const next: Pending = { ...request, resolve };
      pendingRef.current = next;
      setPending(next);
    });
  }, []);

  const value = useMemo(() => ({ confirm }), [confirm]);

  return (
    <ConfirmContext.Provider value={value}>
      {children}
      {pending ? (
        <ConfirmDialogPortal
          request={pending}
          onCancel={() => settle(false)}
          onConfirm={() => settle(true)}
        />
      ) : null}
    </ConfirmContext.Provider>
  );
}

export function useConfirm() {
  const ctx = useContext(ConfirmContext);
  if (!ctx) {
    throw new Error('useConfirm must be used within ConfirmProvider');
  }
  return ctx.confirm;
}

function ConfirmDialogPortal({
  request,
  onCancel,
  onConfirm,
}: {
  request: ConfirmRequest;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const tone = request.tone ?? 'danger';
  const confirmLabel = request.confirmLabel ?? 'Delete';
  const cancelLabel = request.cancelLabel ?? 'Cancel';

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[200] flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]"
      role="presentation"
      onClick={onCancel}
      onKeyDown={(e) => {
        if (e.key === 'Escape') onCancel();
      }}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="sic-confirm-title"
        aria-describedby={request.description ? 'sic-confirm-desc' : undefined}
        className="w-full max-w-sm border border-sic-border bg-sic-surface shadow-[0_24px_80px_rgba(0,0,0,0.55)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="border-b border-sic-border px-4 py-3">
          <p className="font-mono text-[10px] tracking-[0.14em] text-sic-primary uppercase">
            Confirm
          </p>
          <p id="sic-confirm-title" className="mt-1 text-sm text-sic-foreground">
            {request.title}
          </p>
          {request.description ? (
            <p id="sic-confirm-desc" className="mt-1.5 text-xs text-sic-muted">
              {request.description}
            </p>
          ) : null}
        </div>
        <div className="flex items-center justify-end gap-2 px-4 py-3">
          <button
            type="button"
            onClick={onCancel}
            className="h-8 border border-sic-border px-3 font-mono text-[10px] tracking-wide text-sic-muted uppercase hover:text-sic-foreground"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={cn(
              'h-8 px-3 font-mono text-[10px] tracking-wide uppercase',
              tone === 'danger'
                ? 'border border-sic-danger/50 bg-sic-danger/15 text-sic-danger hover:bg-sic-danger/25'
                : 'border border-sic-primary/40 bg-sic-primary-muted/30 text-sic-primary hover:bg-sic-primary-muted/50',
            )}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
