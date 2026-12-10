'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { Button, cn } from '@sic-ai/ui';
import { Loader2, Megaphone, Trophy } from 'lucide-react';

import { ConvictionCard } from '@/components/conviction/ConvictionCard';
import { ConvictionLeaderboard } from '@/components/conviction/ConvictionLeaderboard';
import { ConvictionShareButtons } from '@/components/conviction/ConvictionShareButtons';
import { ConvictionUsernameGate } from '@/components/conviction/ConvictionUsernameGate';
import { InfoTip } from '@/components/conviction/InfoTip';
import { useToast } from '@/components/ui/toast';
import { PageLoader } from '@/components/ui/PageLoader';
import { useFeatureFlag } from '@/lib/use-feature-flags';
import {
  fetchMyConvictions,
  patchConviction,
  type OwnerConviction,
} from '@/lib/convictions';
import { broadcastConviction } from '@/lib/telegram-bot';

type ConvictionView = 'mine' | 'leaderboard';

export function ConvictionWorkspace() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const view: ConvictionView = searchParams.get('view') === 'leaderboard' ? 'leaderboard' : 'mine';
  const { enabled: tradeFlag, isLoading: flagLoading } = useFeatureFlag('trade_execution');
  const { push } = useToast();
  const [rows, setRows] = useState<OwnerConviction[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [postingId, setPostingId] = useState<string | null>(null);

  const reload = useCallback(async () => {
    const data = await fetchMyConvictions();
    setRows(data);
  }, []);

  function selectView(next: ConvictionView) {
    if (next === view) return;
    const params = new URLSearchParams(searchParams.toString());
    params.set('mode', 'conviction');
    if (next === 'leaderboard') params.set('view', 'leaderboard');
    else params.delete('view');
    void router.replace(`/app/portfolio?${params.toString()}`, { scroll: false });
  }

  useEffect(() => {
    if (flagLoading || !tradeFlag || view !== 'mine') return;
    let cancelled = false;
    void (async () => {
      try {
        await reload();
        if (!cancelled) setError(null);
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load convictions');
          setRows([]);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [flagLoading, tradeFlag, reload, view]);

  async function onRevoke(id: string) {
    setBusyId(id);
    try {
      await patchConviction(id, { status: 'REVOKED' });
      await reload();
      push({ tone: 'success', title: 'Revoked', description: 'The public link now 404s.' });
    } catch (err) {
      push({
        tone: 'danger',
        title: 'Could not revoke',
        description: err instanceof Error ? err.message : 'Try again.',
      });
    } finally {
      setBusyId(null);
    }
  }

  async function onTelegramPost(id: string) {
    setPostingId(id);
    try {
      const { posted } = await broadcastConviction(id);
      push({
        tone: 'success',
        title: posted > 0 ? 'Posted to Telegram' : 'Nothing posted',
        description:
          posted > 0
            ? `Card photo sent to ${posted} chat${posted === 1 ? '' : 's'}.`
            : 'Link Telegram in Settings and enable a destination first.',
      });
    } catch (err) {
      push({
        tone: 'danger',
        title: 'Telegram post failed',
        description: err instanceof Error ? err.message : 'Try again.',
      });
    } finally {
      setPostingId(null);
    }
  }

  if (flagLoading) return <PageLoader label="Loading Conviction Call-out…" />;

  if (!tradeFlag) {
    return (
      <div className="mx-auto max-w-lg px-4 py-16">
        <p className="font-mono text-[10px] tracking-[0.18em] text-sic-muted uppercase">
          Conviction Call-out
        </p>
        <h1 className="mt-2 font-display text-2xl tracking-wide">Not enabled</h1>
        <p className="mt-3 text-sm text-sic-muted">
          Conviction call-outs require Specko Trade. Ask an admin to enable the{' '}
          <span className="font-mono text-sic-primary">trade_execution</span> flag.
        </p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl px-4 py-8 sm:px-6">
      <ConvictionUsernameGate />
      <p className="flex items-center gap-1 font-mono text-[10px] tracking-[0.18em] text-sic-primary uppercase">
        Call-outs
        <InfoTip
          label="What call-outs are"
          text="Each row is a public conviction you published from a Specko Trade fill. Share the link; revoke to take the page down."
        />
      </p>
      <h1 className="mt-2 flex items-center gap-2 font-display text-3xl tracking-wide text-sic-foreground">
        Conviction Call-out
        <InfoTip
          label="About Conviction Call-out"
          text="Verified buys you can post on X or Telegram. Specko attests the fill. Wallet and transaction hash never appear on the card."
        />
      </h1>
      <p className="mt-2 max-w-xl text-sm leading-relaxed text-sic-muted">
        Publish a verified buy without revealing your wallet. Share the link on X or Telegram.
        Strangers can check it; explorers cannot trace it back to your address.
      </p>

      <div
        data-tour="conviction-tabs"
        className="mt-6 grid grid-cols-2 divide-x divide-sic-border border border-sic-border"
        role="tablist"
        aria-label="Conviction Call-out"
      >
        <button
          type="button"
          role="tab"
          aria-selected={view === 'mine'}
          onClick={() => selectView('mine')}
          className={cn(
            'flex flex-col items-center gap-1 px-3 py-2.5 text-[10px] font-medium sm:text-xs',
            view === 'mine'
              ? 'text-sic-primary shadow-[inset_0_-2px_0_0_var(--sic-primary)]'
              : 'text-sic-muted hover:text-sic-foreground',
          )}
        >
          <Megaphone className="h-4 w-4" strokeWidth={1.7} />
          My call-outs
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={view === 'leaderboard'}
          onClick={() => selectView('leaderboard')}
          className={cn(
            'flex flex-col items-center gap-1 px-3 py-2.5 text-[10px] font-medium sm:text-xs',
            view === 'leaderboard'
              ? 'text-sic-primary shadow-[inset_0_-2px_0_0_var(--sic-primary)]'
              : 'text-sic-muted hover:text-sic-foreground',
          )}
        >
          <Trophy className="h-4 w-4" strokeWidth={1.7} />
          Leaderboard
        </button>
      </div>

      {view === 'leaderboard' ? <ConvictionLeaderboard /> : null}

      {view === 'mine' ? (
      <>
      <Link
        data-tour="conviction-create-link"
        href="/app/trade"
        className="mt-4 inline-flex items-center gap-1.5 font-mono text-xs tracking-wider text-sic-primary uppercase underline-offset-4 hover:underline"
      >
        <Megaphone className="h-3.5 w-3.5" />
        Call out a position
      </Link>
      <p className="mt-2 text-xs text-sic-muted">
        Telegram bot: connect in{' '}
        <Link href="/app/settings" className="text-sic-primary underline-offset-2 hover:underline">
          Settings
        </Link>{' '}
        to call out from DM, Mini App, channels, or auto-post on fill.
      </p>

      {error ? <p className="mt-6 text-sm text-sic-danger">{error}</p> : null}

      {rows == null ? (
        <p data-tour="conviction-list" className="mt-8 text-sm text-sic-muted">
          Loading your call-outs…
        </p>
      ) : rows.length === 0 ? (
        <p
          data-tour="conviction-list"
          className="mt-8 border border-sic-border px-4 py-6 text-sm text-sic-muted"
        >
          No convictions yet. Fill a buy in Specko Trade, then tap Call out.
        </p>
      ) : (
        <ul data-tour="conviction-list" className="mt-8 space-y-6">
          {rows.map((row) => (
            <li key={row.id} className={cn(row.revoked ? 'opacity-60' : '')}>
              <ConvictionCard card={row} />
              <div
                data-tour="conviction-actions"
                className="mt-3 flex flex-wrap items-center gap-2"
              >
                {row.revoked ? (
                  <span className="font-mono text-[10px] tracking-wider text-sic-muted uppercase">
                    Revoked
                  </span>
                ) : (
                  <>
                    <ConvictionShareButtons url={row.publicUrl} card={row} />
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={postingId === row.id}
                      onClick={() => void onTelegramPost(row.id)}
                    >
                      {postingId === row.id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : null}
                      Telegram
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={busyId === row.id}
                      onClick={() => void onRevoke(row.id)}
                    >
                      {busyId === row.id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : null}
                      Revoke
                    </Button>
                    <InfoTip
                      label="About revoke"
                      text="Takes the public page down (404). Tweets that already unfurled keep a stale preview; the live link will not resolve."
                    />
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      </>
      ) : null}
    </div>
  );
}
