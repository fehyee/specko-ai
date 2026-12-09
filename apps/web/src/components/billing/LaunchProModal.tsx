'use client';

import { Check } from 'lucide-react';
import { createContext, useCallback, useContext, useEffect, useId, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';

import { Button } from '@sic-ai/ui';

type TierCell = true | false | 'soon';

const TIERS = [
  { id: 'pro', label: 'Pro' },
  { id: 'auto', label: 'Pro Auto' },
] as const;

const ROWS: { label: string; pro: TierCell; auto: TierCell }[] = [
  { label: 'Price', pro: 'soon', auto: 'soon' },
  { label: 'Advanced algorithm data tracking', pro: true, auto: true },
  { label: 'More graph node research', pro: true, auto: true },
  { label: 'Full auto trading', pro: false, auto: true },
];

function TierMark({ value }: { value: TierCell }) {
  if (value === 'soon') {
    return <span className="text-xs leading-snug text-sic-muted">Price coming soon</span>;
  }
  if (value) {
    return <Check className="mx-auto h-4 w-4 text-sic-primary" strokeWidth={2.25} aria-label="Included" />;
  }
  return (
    <span className="text-sic-muted" aria-label="Not included">
      —
    </span>
  );
}

export function LaunchProModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const titleId = useId();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);

  if (!open || !mounted) return null;

  return createPortal(
    <div className="fixed inset-0 z-[200] flex items-center justify-center p-4" role="presentation">
      <button
        type="button"
        className="absolute inset-0 bg-sic-background/80 backdrop-blur-sm"
        aria-label="Close dialog"
        onClick={onClose}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="relative w-full max-w-md border border-sic-border bg-sic-surface shadow-[0_24px_80px_rgba(0,0,0,0.55)]"
      >
        <div className="border-b border-sic-border px-5 py-4">
          <h2 id={titleId} className="font-display text-xl tracking-wide text-sic-foreground">
            Launch Pro
          </h2>
          <p className="mt-1 text-sm text-sic-muted">Two Pro tiers</p>
        </div>

        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="border-b border-sic-border">
              <th className="w-[46%] px-5 py-3" />
              {TIERS.map((tier) => (
                <th
                  key={tier.id}
                  scope="col"
                  className="px-2 py-3 text-center font-display text-base tracking-wide text-sic-primary"
                >
                  {tier.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {ROWS.map((row) => (
              <tr key={row.label} className="border-b border-sic-border/80">
                <th scope="row" className="px-5 py-3.5 text-left text-sm font-normal text-sic-foreground">
                  {row.label}
                </th>
                <td className="px-2 py-3.5 text-center">
                  <TierMark value={row.pro} />
                </td>
                <td className="px-2 py-3.5 text-center">
                  <TierMark value={row.auto} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="p-4">
          <Button
            type="button"
            variant="secondary"
            className="w-full rounded-md"
            autoFocus
            onClick={onClose}
          >
            Close
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

type UpgradeProContextValue = {
  openUpgrade: () => void;
};

const UpgradeProContext = createContext<UpgradeProContextValue | null>(null);

export function UpgradeProProvider({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const openUpgrade = useCallback(() => setOpen(true), []);
  const value = useMemo(() => ({ openUpgrade }), [openUpgrade]);

  return (
    <UpgradeProContext.Provider value={value}>
      {children}
      <LaunchProModal open={open} onClose={() => setOpen(false)} />
    </UpgradeProContext.Provider>
  );
}

export function useUpgradePro() {
  const value = useContext(UpgradeProContext);
  if (!value) {
    throw new Error('useUpgradePro must be used inside UpgradeProProvider');
  }
  return value;
}
