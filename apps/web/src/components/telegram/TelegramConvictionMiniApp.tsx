'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Loader2, Megaphone } from 'lucide-react';

import { ConvictionCard } from '@/components/conviction/ConvictionCard';
import { ConvictionDisclosureFields } from '@/components/conviction/ConvictionDisclosureFields';
import { Logo } from '@/components/brand/Logo';
import { PageLoader } from '@/components/ui/PageLoader';
import {
  DEFAULT_CONVICTION_DISCLOSURE,
  createConviction,
  fetchCallableFills,
  type CallableFill,
  type ConvictionDisclosure,
  type OwnerConviction,
  type PublicConviction,
} from '@/lib/convictions';
import { setTokens } from '@/lib/auth';
import {
  broadcastConviction,
  fetchTelegramMe,
  patchTelegramSettings,
  telegramMiniAppSession,
  type TelegramMe,
} from '@/lib/telegram-bot';

type Tab = 'call' | 'settings';

function webApp() {
  return typeof window !== 'undefined' ? window.Telegram?.WebApp : undefined;
}

export function TelegramConvictionMiniApp() {
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [handle, setHandle] = useState('');
  const [fills, setFills] = useState<CallableFill[]>([]);
  const [me, setMe] = useState<TelegramMe | null>(null);
  const [tab, setTab] = useState<Tab>('call');
  const [selected, setSelected] = useState<CallableFill | null>(null);
  const [disclosure, setDisclosure] = useState<ConvictionDisclosure>(DEFAULT_CONVICTION_DISCLOSURE);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [published, setPublished] = useState<OwnerConviction | null>(null);

  const boot = useCallback(async () => {
    const tg = webApp();
    tg?.ready();
    tg?.expand();
    const initData = tg?.initData?.trim() || '';
    if (!initData) {
      setError('Open this page from the Specko Telegram bot Mini App.');
      setReady(true);
      return;
    }
    try {
      const session = await telegramMiniAppSession(initData);
      setTokens(session.accessToken, 'miniapp');
      setHandle(session.user.username?.trim() || '');
      const orderHint =
        new URLSearchParams(window.location.search).get('order') || session.startParam || '';
      const [nextFills, nextMe] = await Promise.all([fetchCallableFills(), fetchTelegramMe()]);
      setFills(nextFills);
      setMe(nextMe);
      if (nextMe.settings) {
        setDisclosure({
          sizeMode: nextMe.settings.sizeMode,
          liveStatus: nextMe.settings.liveStatus,
          showPnl: nextMe.settings.showPnl,
          note: null,
        });
        setNote(nextMe.settings.noteTemplate ?? '');
      }
      const match = orderHint ? nextFills.find((f) => f.id === orderHint) : null;
      setSelected(match ?? nextFills.find((f) => !f.alreadyCalled) ?? nextFills[0] ?? null);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not open Mini App session.');
    } finally {
      setReady(true);
    }
  }, []);

  useEffect(() => {
    void boot();
  }, [boot]);

  const preview: PublicConviction | null = useMemo(() => {
    if (!selected) return null;
    return {
      slug: 'preview',
      handle: handle || 'your-tag',
      token: {
        symbol: selected.tokenSymbol,
        name: null,
        mint: selected.tokenMint,
        chain: selected.chain,
      },
      boughtAt: selected.filledAt,
      calledAt: new Date().toISOString(),
      size:
        disclosure.sizeMode === 'exact'
          ? { mode: 'exact', usd: selected.costUsd ?? 0 }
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
  }, [selected, handle, disclosure, note]);

  async function onPublish() {
    if (!selected || !handle) return;
    setBusy(true);
    try {
      const row = await createConviction({
        chain: selected.chain,
        tokenMint: selected.tokenMint,
        tokenSymbol: selected.tokenSymbol,
        executionOrderId: selected.id,
        disclosure: { ...disclosure, note: note.trim() ? note.trim().slice(0, 280) : null },
      });
      setPublished(row);
      try {
        await broadcastConviction(row.id);
      } catch {
        /* card is live even if Telegram photo fails */
      }
      webApp()?.HapticFeedback?.notificationOccurred('success');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not publish');
      webApp()?.HapticFeedback?.notificationOccurred('error');
    } finally {
      setBusy(false);
    }
  }

  if (!ready) {
    return (
      <PageLoader label="Loading Conviction Call-out" />
    );
  }

  if (error && !me) {
    return (
      <main className="min-h-dvh bg-sic-background px-4 py-10 text-sic-foreground">
        <Logo className="h-8 w-8" />
        <h1 className="mt-6 font-display text-xl">Conviction Call-out</h1>
        <p className="mt-3 text-sm text-sic-muted">{error}</p>
        <p className="mt-4 text-sm text-sic-muted">
          Connect Telegram in{' '}
          <a className="text-sic-primary underline-offset-2 hover:underline" href="/app/settings">
            Specko Settings
          </a>
          , then open the bot again.
        </p>
      </main>
    );
  }

  return (
    <main className="min-h-dvh bg-sic-background px-4 py-5 text-sic-foreground">
      <div className="mx-auto max-w-md">
        <p className="font-mono text-[10px] tracking-[0.18em] text-sic-primary uppercase">Telegram</p>
        <h1 className="mt-1 font-display text-2xl tracking-wide">Conviction Call-out</h1>
        <p className="mt-1 text-xs text-sic-muted">
          {handle ? `Publishing as @${handle}` : 'Set a public tag in Specko Settings.'}
        </p>

        <div className="mt-4 grid grid-cols-2 border border-sic-border">
          {(['call', 'settings'] as const).map((id) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`h-9 font-mono text-[10px] tracking-[0.16em] uppercase ${
                tab === id ? 'bg-sic-primary text-sic-background' : 'text-sic-muted'
              }`}
            >
              {id === 'call' ? 'Call out' : 'Settings'}
            </button>
          ))}
        </div>

        {error ? <p className="mt-3 text-sm text-sic-danger">{error}</p> : null}

        {tab === 'call' ? (
          <div className="mt-4 space-y-4">
            {published ? (
              <>
                <ConvictionCard card={published} />
                <p className="text-sm text-sic-muted">Posted to your linked Telegram chats. Wallet stays private.</p>
                <button
                  type="button"
                  className="h-10 w-full border border-sic-border text-sm"
                  onClick={() => {
                    setPublished(null);
                    void boot();
                  }}
                >
                  Call another
                </button>
              </>
            ) : (
              <>
                <label className="block">
                  <span className="font-mono text-[9px] tracking-[0.14em] text-sic-muted uppercase">Fill</span>
                  <select
                    className="mt-1 h-10 w-full border border-sic-border bg-sic-surface px-2 text-sm"
                    value={selected?.id ?? ''}
                    onChange={(e) => setSelected(fills.find((f) => f.id === e.target.value) ?? null)}
                  >
                    {fills.length === 0 ? <option value="">No Specko buys yet</option> : null}
                    {fills.map((f) => (
                      <option key={f.id} value={f.id} disabled={f.alreadyCalled}>
                        ${f.tokenSymbol} · {f.chain}
                        {f.alreadyCalled ? ' · called' : ''}
                      </option>
                    ))}
                  </select>
                </label>
                <ConvictionDisclosureFields
                  disclosure={disclosure}
                  note={note}
                  onDisclosure={setDisclosure}
                  onNote={setNote}
                  nativeSelect
                />
                {preview ? <ConvictionCard card={preview} /> : null}
                <button
                  type="button"
                  disabled={busy || !handle || !selected || selected.alreadyCalled}
                  onClick={() => void onPublish()}
                  className="sic-btn-noise inline-flex h-11 w-full items-center justify-center gap-2 bg-sic-primary text-sm font-medium text-sic-background disabled:opacity-50"
                >
                  <span className="relative z-[1] inline-flex items-center gap-2">
                    {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Megaphone className="h-4 w-4" />}
                    Publish & post
                  </span>
                </button>
              </>
            )}
          </div>
        ) : (
          <MiniSettings me={me} onSaved={() => void boot()} />
        )}
      </div>
    </main>
  );
}

function MiniSettings({ me, onSaved }: { me: TelegramMe | null; onSaved: () => void }) {
  const s = me?.settings;
  const [autoPost, setAutoPost] = useState(s?.autoPost ?? false);
  const [notifyOnFill, setNotifyOnFill] = useState(s?.notifyOnFill ?? true);
  const [postToDm, setPostToDm] = useState(s?.postToDm ?? true);
  const [captionTemplate, setCaptionTemplate] = useState(s?.captionTemplate ?? '');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!s) return;
    setAutoPost(s.autoPost);
    setNotifyOnFill(s.notifyOnFill);
    setPostToDm(s.postToDm);
    setCaptionTemplate(s.captionTemplate);
  }, [s]);

  if (!s) {
    return <p className="mt-4 text-sm text-sic-muted">Link Telegram in Specko Settings first.</p>;
  }

  return (
    <div className="mt-4 space-y-3">
      <label className="flex items-center justify-between gap-3 text-sm">
        Auto-post on fill
        <input type="checkbox" checked={autoPost} onChange={(e) => setAutoPost(e.target.checked)} />
      </label>
      <label className="flex items-center justify-between gap-3 text-sm">
        Notify on fill
        <input type="checkbox" checked={notifyOnFill} onChange={(e) => setNotifyOnFill(e.target.checked)} />
      </label>
      <label className="flex items-center justify-between gap-3 text-sm">
        Post to DM
        <input type="checkbox" checked={postToDm} onChange={(e) => setPostToDm(e.target.checked)} />
      </label>
      <label className="block">
        <span className="font-mono text-[9px] tracking-[0.14em] text-sic-muted uppercase">Caption</span>
        <textarea
          value={captionTemplate}
          rows={4}
          onChange={(e) => setCaptionTemplate(e.target.value)}
          className="mt-1 w-full border border-sic-border bg-sic-surface px-2 py-1.5 font-mono text-xs"
        />
      </label>
      {msg ? <p className="text-xs text-sic-muted">{msg}</p> : null}
      <button
        type="button"
        disabled={busy}
        onClick={() => {
          setBusy(true);
          void patchTelegramSettings({ autoPost, notifyOnFill, postToDm, captionTemplate })
            .then(() => {
              setMsg('Saved.');
              onSaved();
            })
            .catch((err) => setMsg(err instanceof Error ? err.message : 'Save failed'))
            .finally(() => setBusy(false));
        }}
        className="h-10 w-full bg-sic-primary text-sm font-medium text-sic-background disabled:opacity-50"
      >
        {busy ? 'Saving…' : 'Save'}
      </button>
      <p className="text-[11px] text-sic-muted">
        Destinations, filters, and quiet hours: full editor in Specko Settings on the web.
      </p>
    </div>
  );
}

declare global {
  interface Window {
    Telegram?: {
      WebApp: {
        ready: () => void;
        expand: () => void;
        initData: string;
        initDataUnsafe: { start_param?: string };
        HapticFeedback?: { notificationOccurred: (t: 'success' | 'error' | 'warning') => void };
      };
    };
  }
}
