'use client';

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import Link from 'next/link';
import { Button } from '@sic-ai/ui';
import { Loader2, Megaphone, X } from 'lucide-react';

import { ConvictionCard } from '@/components/conviction/ConvictionCard';
import { ConvictionDisclosureFields } from '@/components/conviction/ConvictionDisclosureFields';
import { InfoTip } from '@/components/conviction/InfoTip';
import { ConvictionShareButtons } from '@/components/conviction/ConvictionShareButtons';
import { useAuth } from '@/components/auth/AuthProvider';
import { useToast } from '@/components/ui/toast';
import {
  DEFAULT_CONVICTION_DISCLOSURE,
  createConviction,
  type ConvictionDisclosure,
  type CreateConvictionInput,
  type OwnerConviction,
  type PublicConviction,
} from '@/lib/convictions';

export type ConvictionDraft = {
  chain: string;
  tokenMint: string;
  tokenSymbol: string;
  tokenName?: string;
  executionOrderId?: string;
};

type ComposerContextValue = {
  open: (draft: ConvictionDraft) => void;
};

const ComposerContext = createContext<ComposerContextValue | null>(null);

export function useConvictionComposer() {
  const ctx = useContext(ComposerContext);
  return ctx;
}

export function ConvictionComposerProvider({ children }: { children: ReactNode }) {
  const [draft, setDraft] = useState<ConvictionDraft | null>(null);
  const open = useCallback((next: ConvictionDraft) => setDraft(next), []);
  const value = useMemo(() => ({ open }), [open]);

  return (
    <ComposerContext.Provider value={value}>
      {children}
      {draft ? (
        <ConvictionComposerModal draft={draft} onClose={() => setDraft(null)} />
      ) : null}
    </ComposerContext.Provider>
  );
}

function ConvictionComposerModal({
  draft,
  onClose,
}: {
  draft: ConvictionDraft;
  onClose: () => void;
}) {
  const { user } = useAuth();
  const { push } = useToast();
  const handle = user?.username?.trim() ?? '';
  const [disclosure, setDisclosure] = useState<ConvictionDisclosure>(DEFAULT_CONVICTION_DISCLOSURE);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [published, setPublished] = useState<OwnerConviction | null>(null);

  const preview: PublicConviction = {
    slug: 'preview',
    handle: handle || 'your-tag',
    token: {
      symbol: draft.tokenSymbol,
      name: draft.tokenName ?? null,
      mint: draft.tokenMint,
      chain: draft.chain,
    },
    boughtAt: new Date().toISOString(),
    calledAt: new Date().toISOString(),
    size:
      disclosure.sizeMode === 'exact'
        ? { mode: 'exact', usd: 0 }
        : disclosure.sizeMode === 'bucket'
          ? { mode: 'bucket', label: '$1k–$5k' }
          : { mode: 'hidden' },
    holding: disclosure.liveStatus ? 'holding' : 'frozen',
    pnlPct: disclosure.liveStatus && disclosure.showPnl ? 0 : null,
    priceUsd: null,
    marketCapUsd: null,
    note: note.trim() ? note.trim().slice(0, 280) : null,
    verified: true,
    fingerprint: 'preview',
    status: 'ACTIVE',
  };

  async function onPublish() {
    if (!handle) return;
    setBusy(true);
    try {
      const input: CreateConvictionInput = {
        chain: draft.chain,
        tokenMint: draft.tokenMint || undefined,
        tokenSymbol: draft.tokenSymbol,
        tokenName: draft.tokenName,
        executionOrderId: draft.executionOrderId,
        disclosure: { ...disclosure, note: note.trim() ? note.trim().slice(0, 280) : null },
      };
      const row = await createConviction(input);
      setPublished(row);
      push({
        tone: 'success',
        title: 'Conviction published',
        description: 'Share the link on X or Telegram. Wallet stays private.',
      });
    } catch (err) {
      push({
        tone: 'danger',
        title: 'Could not publish',
        description: err instanceof Error ? err.message : 'Try again in a moment.',
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center bg-black/70 p-0 sm:items-center sm:p-4">
      <div
        role="dialog"
        aria-labelledby="conviction-composer-title"
        className="flex max-h-[92dvh] w-full max-w-lg flex-col overflow-hidden border border-sic-border bg-sic-background"
      >
        <div className="flex items-center justify-between gap-3 border-b border-sic-border px-4 py-3">
          <div>
            <p className="inline-flex items-center gap-1 font-mono text-[9px] tracking-[0.18em] text-sic-primary uppercase">
              Call out
              <InfoTip
                label="What a call-out is"
                text="A public card that Specko attests from this Trade fill. Strangers can verify the buy. Your wallet and transaction hash stay private."
              />
            </p>
            <h2
              id="conviction-composer-title"
              className="inline-flex items-center gap-1.5 font-display text-lg tracking-wide"
            >
              Conviction Call-out
              <InfoTip
                label="What Conviction Call-out is"
                text="Proof you bought a token in Specko Trade, without doxxing the custody wallet. You choose how much size and P&L to show. Revoke anytime from Conviction Call-out."
              />
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-8 w-8 items-center justify-center text-sic-muted hover:text-sic-foreground"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4">
          {published ? (
            <>
              <ConvictionCard card={published} />
              <ConvictionShareButtons url={published.publicUrl} card={published} />
              <p className="text-xs text-sic-muted">
                Manage or revoke this call-out from{' '}
                <Link href="/app/conviction" className="text-sic-primary underline-offset-2 hover:underline">
                  Conviction Call-out
                </Link>
                .
              </p>
            </>
          ) : (
            <>
              {!handle ? (
                <p className="flex items-start gap-2 border border-sic-border px-3 py-2 text-sm text-sic-muted">
                  <span className="min-w-0 flex-1">
                    Set a public tag in{' '}
                    <Link href="/app/settings" className="text-sic-primary underline-offset-2 hover:underline">
                      Settings
                    </Link>{' '}
                    before publishing. Callouts use your @tag only — never a full name or wallet.
                  </span>
                  <InfoTip
                    label="Why a public tag is required"
                    text="The public card is signed to your Specko tag (@username), not a wallet or legal/full name. Without a tag there is nothing public to attach the attestation to."
                  />
                </p>
              ) : (
                <p className="text-sm text-sic-muted">
                  Publishing as{' '}
                  <span className="font-mono text-sic-foreground">@{handle}</span>
                </p>
              )}

              <ConvictionDisclosureFields
                disclosure={disclosure}
                note={note}
                onDisclosure={setDisclosure}
                onNote={setNote}
              />

              <p className="text-[11px] leading-relaxed text-sic-muted">
                Exact size on a tiny token can still fingerprint a wallet. Default is a size bucket.
                Transaction hashes are never published.
              </p>

              <div>
                <p className="mb-2 inline-flex items-center gap-1 font-mono text-[9px] tracking-[0.14em] text-sic-muted uppercase">
                  Preview
                  <InfoTip
                    label="About preview"
                    text="How the public card will look. Size in preview is a sample until you publish. Wallet address and tx hash are never included."
                  />
                </p>
                <ConvictionCard card={preview} />
              </div>
            </>
          )}
        </div>

        <div className="flex justify-end gap-2 border-t border-sic-border px-4 py-3">
          <Button type="button" variant="ghost" size="sm" onClick={onClose}>
            {published ? 'Done' : 'Cancel'}
          </Button>
          {!published ? (
            <span className="inline-flex items-center gap-1.5">
              <InfoTip
                label="About publish"
                text="Creates a public /c/… page you can share. You can revoke it later from Conviction Call-out; the link then 404s. Nothing on-chain is revealed."
              />
              <Button type="button" size="sm" disabled={busy || !handle} onClick={() => void onPublish()}>
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Megaphone className="h-4 w-4" />}
                Publish
              </Button>
            </span>
          ) : null}
        </div>
      </div>
    </div>
  );
}

export function CallOutButton({
  draft,
  compact,
}: {
  draft: ConvictionDraft;
  compact?: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        type="button"
        variant={compact ? 'secondary' : 'primary'}
        size="sm"
        className={compact ? 'h-7 px-2 text-[11px]' : 'w-full'}
        onClick={() => setOpen(true)}
      >
        <Megaphone className="h-3.5 w-3.5" />
        Call out
      </Button>
      {open ? <ConvictionComposerModal draft={draft} onClose={() => setOpen(false)} /> : null}
    </>
  );
}
