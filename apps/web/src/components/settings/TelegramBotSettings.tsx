'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import { cn } from '@sic-ai/ui';
import { Loader2 } from 'lucide-react';

import { InfoTip } from '@/components/conviction/InfoTip';
import { useToast } from '@/components/ui/toast';
import type { ConvictionSizeMode } from '@/lib/convictions';
import {
  claimTelegramDestination,
  createTelegramLink,
  deleteTelegramDestination,
  fetchTelegramMe,
  patchTelegramDestination,
  patchTelegramSettings,
  unlinkTelegram,
  type TelegramMe,
} from '@/lib/telegram-bot';

export function TelegramBotSettings() {
  const { push } = useToast();
  const [me, setMe] = useState<TelegramMe | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const reload = useCallback(async () => {
    const data = await fetchTelegramMe();
    setMe(data);
  }, []);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        await reload();
        if (!cancelled) setError(null);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Failed to load Telegram bot');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [reload]);

  async function onConnect() {
    setBusy('link');
    try {
      const { url } = await createTelegramLink();
      window.open(url, '_blank', 'noopener,noreferrer');
      toastOk('Open Telegram and tap Start. This link expires in 10 minutes.');
      await reload();
    } catch (err) {
      toastErr(err);
    } finally {
      setBusy(null);
    }
  }

  async function onDisconnect() {
    setBusy('unlink');
    try {
      await unlinkTelegram();
      await reload();
      toastOk('Telegram disconnected.');
    } catch (err) {
      toastErr(err);
    } finally {
      setBusy(null);
    }
  }

  function toastOk(description: string) {
    push({ tone: 'success', eyebrow: 'Telegram', title: 'Updated', description });
  }
  function toastErr(err: unknown) {
    push({
      tone: 'danger',
      eyebrow: 'Telegram',
      title: 'Could not update',
      description: err instanceof Error ? err.message : 'Try again.',
    });
  }

  if (error) {
    return (
      <section data-tour="settings-telegram" className="border border-sic-border bg-sic-surface/40 px-5 py-6">
        <Eyebrow />
        <h2 className="mt-2 font-display text-xl tracking-wide text-sic-foreground">Specko Telegram Bot</h2>
        <p className="mt-3 text-sm text-sic-danger">{error}</p>
      </section>
    );
  }

  if (!me) {
    return (
      <section data-tour="settings-telegram" className="border border-sic-border bg-sic-surface/40 px-5 py-6">
        <Eyebrow />
        <h2 className="mt-2 font-display text-xl tracking-wide text-sic-foreground">Specko Telegram Bot</h2>
        <p className="mt-3 text-sm text-sic-muted">Loading…</p>
      </section>
    );
  }

  if (!me.configured) {
    return (
      <section data-tour="settings-telegram" className="border border-sic-border bg-sic-surface/40 px-5 py-6">
        <Eyebrow />
        <h2 className="mt-2 font-display text-xl tracking-wide text-sic-foreground">Specko Telegram Bot</h2>
        <p className="mt-2 text-sm text-sic-muted">
          Not configured on this instance. Set <span className="font-mono text-sic-primary">TELEGRAM_BOT_TOKEN</span> on
          the API, Mini App URL to <span className="font-mono">/telegram/conviction</span>, then reload.
        </p>
      </section>
    );
  }

  return (
    <section data-tour="settings-telegram" className="border border-sic-border bg-sic-surface/40 px-5 py-6">
      <Eyebrow />
      <h2 className="mt-2 inline-flex items-center gap-1.5 font-display text-xl tracking-wide text-sic-foreground">
        Specko Telegram Bot
        <InfoTip
          label="About the Telegram bot"
          text="Call out Specko Trade buys inside Telegram. The bot posts the card as a photo. Wallet and tx stay private. Link is 1:1 with your Specko account."
        />
      </h2>
      <p className="mt-2 text-sm text-sic-muted">
        Fully configurable call-outs in Telegram: confirm from DM, Mini App composer, shared channels, auto-post on
        fill. Several linked users can post into the same channel; each card is still that user&apos;s verified fill.
      </p>

      <div className="mt-5 flex flex-wrap items-center gap-2">
        {me.linked ? (
          <>
            <p className="font-mono text-xs text-sic-foreground">
              Linked{me.telegramUsername ? ` · @${me.telegramUsername}` : ''}
            </p>
            {me.botLink ? (
              <a
                href={me.botLink}
                target="_blank"
                rel="noreferrer"
                className="font-mono text-xs text-sic-primary underline-offset-2 hover:underline"
              >
                Open bot
              </a>
            ) : null}
            <button
              type="button"
              disabled={busy === 'unlink'}
              onClick={() => void onDisconnect()}
              className="inline-flex h-9 items-center border border-sic-border px-3 text-xs text-sic-muted hover:text-sic-foreground disabled:opacity-50"
            >
              {busy === 'unlink' ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : null}
              Disconnect
            </button>
          </>
        ) : (
          <button
            type="button"
            disabled={busy === 'link'}
            onClick={() => void onConnect()}
            className={cn(
              'sic-btn-noise inline-flex h-10 items-center bg-sic-primary px-4 text-sm font-medium text-sic-background',
              'disabled:opacity-50',
            )}
          >
            <span className="relative z-[1] inline-flex items-center">
              {busy === 'link' ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : null}
              Connect Telegram
            </span>
          </button>
        )}
      </div>

      {me.linked && me.settings ? (
        <SettingsForm
          me={me}
          onReload={reload}
          onOk={toastOk}
          onErr={toastErr}
          busy={busy}
          setBusy={setBusy}
        />
      ) : null}
    </section>
  );
}

function Eyebrow() {
  return (
    <p className="font-mono text-[10px] tracking-[0.2em] text-sic-muted uppercase">Conviction</p>
  );
}

function SettingsForm({
  me,
  onReload,
  onOk,
  onErr,
  busy,
  setBusy,
}: {
  me: TelegramMe;
  onReload: () => Promise<void>;
  onOk: (msg: string) => void;
  onErr: (err: unknown) => void;
  busy: string | null;
  setBusy: (v: string | null) => void;
}) {
  const s = me.settings!;
  const [autoPost, setAutoPost] = useState(s.autoPost);
  const [notifyOnFill, setNotifyOnFill] = useState(s.notifyOnFill);
  const [postToDm, setPostToDm] = useState(s.postToDm);
  const [skipStables, setSkipStables] = useState(s.skipStables);
  const [minUsd, setMinUsd] = useState(String(s.minUsd || 0));
  const [allow, setAllow] = useState(s.mintAllowlist.join('\n'));
  const [block, setBlock] = useState(s.mintBlocklist.join('\n'));
  const [sizeMode, setSizeMode] = useState<ConvictionSizeMode>(s.sizeMode);
  const [liveStatus, setLiveStatus] = useState(s.liveStatus);
  const [showPnl, setShowPnl] = useState(s.showPnl);
  const [noteTemplate, setNoteTemplate] = useState(s.noteTemplate ?? '');
  const [captionTemplate, setCaptionTemplate] = useState(s.captionTemplate);
  const [includePrice, setIncludePrice] = useState(s.includePrice);
  const [includeMcap, setIncludeMcap] = useState(s.includeMcap);
  const [quietStart, setQuietStart] = useState(s.quietHoursStart ?? '');
  const [quietEnd, setQuietEnd] = useState(s.quietHoursEnd ?? '');
  const [channelRef, setChannelRef] = useState('');

  useEffect(() => {
    setAutoPost(s.autoPost);
    setNotifyOnFill(s.notifyOnFill);
    setPostToDm(s.postToDm);
    setSkipStables(s.skipStables);
    setMinUsd(String(s.minUsd || 0));
    setAllow(s.mintAllowlist.join('\n'));
    setBlock(s.mintBlocklist.join('\n'));
    setSizeMode(s.sizeMode);
    setLiveStatus(s.liveStatus);
    setShowPnl(s.showPnl);
    setNoteTemplate(s.noteTemplate ?? '');
    setCaptionTemplate(s.captionTemplate);
    setIncludePrice(s.includePrice);
    setIncludeMcap(s.includeMcap);
    setQuietStart(s.quietHoursStart ?? '');
    setQuietEnd(s.quietHoursEnd ?? '');
  }, [s]);

  async function onSave(event: FormEvent) {
    event.preventDefault();
    setBusy('save');
    try {
      await patchTelegramSettings({
        autoPost,
        notifyOnFill,
        postToDm,
        skipStables,
        minUsd: Number(minUsd) || 0,
        mintAllowlist: splitMints(allow),
        mintBlocklist: splitMints(block),
        sizeMode,
        liveStatus,
        showPnl: liveStatus && showPnl,
        noteTemplate: noteTemplate.trim() || null,
        captionTemplate,
        includePrice,
        includeMcap,
        quietHoursStart: quietStart.trim() || null,
        quietHoursEnd: quietEnd.trim() || null,
      });
      await onReload();
      onOk('Bot settings saved.');
    } catch (err) {
      onErr(err);
    } finally {
      setBusy(null);
    }
  }

  async function onAddChannel() {
    const chat = channelRef.trim();
    if (!chat) {
      onErr(new Error('Enter a channel @username or t.me link.'));
      return;
    }
    setBusy('claim');
    try {
      const dest = await claimTelegramDestination(chat);
      setChannelRef('');
      await onReload();
      onOk(
        `Attached ${dest.title || dest.chatId}. Your calls post there under your Specko @handle. Other linked users can add the same channel from their Settings.`,
      );
    } catch (err) {
      onErr(err);
    } finally {
      setBusy(null);
    }
  }

  return (
    <form onSubmit={(e) => void onSave(e)} className="mt-6 space-y-5 border-t border-sic-border pt-5">
      <Toggle
        label="Auto-post on fill"
        hint="Publishes with your default disclosure and posts the card photo. No extra tap."
        checked={autoPost}
        onChange={setAutoPost}
      />
      <Toggle
        label="Notify on fill"
        hint="DM a Call out / Skip prompt after each qualifying buy when auto-post is off."
        checked={notifyOnFill}
        onChange={setNotifyOnFill}
      />
      <Toggle
        label="Always post to DM"
        hint="Send the card to your Telegram DM in addition to enabled groups/channels."
        checked={postToDm}
        onChange={setPostToDm}
      />
      <Toggle
        label="Skip stables / cash"
        hint="Ignore USDC, SOL, ETH, and other cash fills."
        checked={skipStables}
        onChange={setSkipStables}
      />

      <label className="block">
        <span className="inline-flex items-center gap-1 font-mono text-[10px] tracking-[0.18em] text-sic-muted uppercase">
          Min USD
          <InfoTip label="Min USD" text="Skip auto-post and fill prompts below this size. 0 = no minimum. Unknown cost is skipped when min is set." />
        </span>
        <input
          type="number"
          min={0}
          step="1"
          value={minUsd}
          onChange={(e) => setMinUsd(e.target.value)}
          className="mt-1.5 h-10 w-full border border-sic-border bg-sic-background px-3 text-sm text-sic-foreground outline-none focus:border-sic-primary/50"
        />
      </label>

      <label className="block">
        <span className="font-mono text-[10px] tracking-[0.18em] text-sic-muted uppercase">Default size</span>
        <select
          value={sizeMode}
          onChange={(e) => setSizeMode(e.target.value as ConvictionSizeMode)}
          className="mt-1.5 h-10 w-full border border-sic-border bg-sic-background px-3 text-sm text-sic-foreground"
        >
          <option value="hidden">Hidden</option>
          <option value="bucket">Size bucket (recommended)</option>
          <option value="exact">Exact USD</option>
        </select>
      </label>

      <Toggle label="Live holding on cards" hint="Public card flips to Exited if you sell." checked={liveStatus} onChange={setLiveStatus} />
      <Toggle
        label="Unrealized % on cards"
        hint="Requires live holding."
        checked={showPnl}
        onChange={setShowPnl}
      />
      <Toggle label="Include price in caption" hint="{price} in the template." checked={includePrice} onChange={setIncludePrice} />
      <Toggle label="Include market cap in caption" hint="{mcap} in the template." checked={includeMcap} onChange={setIncludeMcap} />

      <label className="block">
        <span className="inline-flex items-center gap-1 font-mono text-[10px] tracking-[0.18em] text-sic-muted uppercase">
          Caption template
          <InfoTip
            label="Caption placeholders"
            text="{symbol} {name} {handle} {url} {price} {mcap} {size} {note} {fingerprint} {chain}. Keep it wallet-private."
          />
        </span>
        <textarea
          value={captionTemplate}
          maxLength={1000}
          rows={4}
          onChange={(e) => setCaptionTemplate(e.target.value)}
          className="mt-1.5 w-full resize-none border border-sic-border bg-sic-background px-3 py-2 font-mono text-xs text-sic-foreground outline-none focus:border-sic-primary/50"
        />
      </label>

      <label className="block">
        <span className="font-mono text-[10px] tracking-[0.18em] text-sic-muted uppercase">Thesis template (auto-post)</span>
        <textarea
          value={noteTemplate}
          maxLength={280}
          rows={2}
          onChange={(e) => setNoteTemplate(e.target.value)}
          placeholder="Optional note stamped onto auto-posted cards"
          className="mt-1.5 w-full resize-none border border-sic-border bg-sic-background px-3 py-2 text-sm text-sic-foreground outline-none focus:border-sic-primary/50"
        />
      </label>

      <div className="grid grid-cols-2 gap-3">
        <label className="block">
          <span className="font-mono text-[10px] tracking-[0.18em] text-sic-muted uppercase">Quiet start UTC</span>
          <input
            value={quietStart}
            onChange={(e) => setQuietStart(e.target.value)}
            placeholder="22:00"
            className="mt-1.5 h-10 w-full border border-sic-border bg-sic-background px-3 text-sm text-sic-foreground"
          />
        </label>
        <label className="block">
          <span className="font-mono text-[10px] tracking-[0.18em] text-sic-muted uppercase">Quiet end UTC</span>
          <input
            value={quietEnd}
            onChange={(e) => setQuietEnd(e.target.value)}
            placeholder="08:00"
            className="mt-1.5 h-10 w-full border border-sic-border bg-sic-background px-3 text-sm text-sic-foreground"
          />
        </label>
      </div>

      <label className="block">
        <span className="font-mono text-[10px] tracking-[0.18em] text-sic-muted uppercase">Mint allowlist (empty = all)</span>
        <textarea
          value={allow}
          rows={2}
          onChange={(e) => setAllow(e.target.value)}
          placeholder="One mint per line"
          className="mt-1.5 w-full resize-none border border-sic-border bg-sic-background px-3 py-2 font-mono text-xs text-sic-foreground"
        />
      </label>
      <label className="block">
        <span className="font-mono text-[10px] tracking-[0.18em] text-sic-muted uppercase">Mint blocklist</span>
        <textarea
          value={block}
          rows={2}
          onChange={(e) => setBlock(e.target.value)}
          placeholder="One mint per line"
          className="mt-1.5 w-full resize-none border border-sic-border bg-sic-background px-3 py-2 font-mono text-xs text-sic-foreground"
        />
      </label>

      <div>
        <p className="font-mono text-[10px] tracking-[0.18em] text-sic-muted uppercase">Destinations</p>
        <p className="mt-1 text-xs text-sic-muted">
          One bot, many callers: add {me.botUsername ? `@${me.botUsername}` : 'the Specko bot'} as admin once. Each linked
          Specko user attaches the same channel; the bot posts as itself and the card shows that user&apos;s @handle.
          Commands stay in DM so fills are never leaked.
        </p>
        <div className="mt-3 flex flex-col gap-2 sm:flex-row">
          <input
            value={channelRef}
            onChange={(e) => setChannelRef(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                void onAddChannel();
              }
            }}
            placeholder="@channel or t.me/channel"
            className="h-10 min-w-0 flex-1 border border-sic-border bg-sic-background px-3 text-sm text-sic-foreground"
          />
          <button
            type="button"
            disabled={busy === 'claim'}
            onClick={() => void onAddChannel()}
            className="inline-flex h-10 items-center justify-center border border-sic-border px-3 font-mono text-[10px] uppercase text-sic-foreground disabled:opacity-50"
          >
            {busy === 'claim' ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : null}
            Add channel
          </button>
        </div>
        <p className="mt-2 text-xs text-sic-muted">
          Private groups without a username: forward a post from that chat to the bot, or send /join @channel in DM.
        </p>
        {me.destinations.length === 0 ? (
          <p className="mt-2 text-sm text-sic-muted">No groups or channels yet.</p>
        ) : (
          <ul className="mt-3 space-y-2">
            {me.destinations.map((d) => (
              <li
                key={d.id}
                className="flex flex-wrap items-center justify-between gap-2 border border-sic-border bg-sic-background/50 px-3 py-2"
              >
                <span className="text-sm text-sic-foreground">
                  {d.title || d.chatId}{' '}
                  <span className="font-mono text-[10px] text-sic-muted">{d.kind.toLowerCase()}</span>
                </span>
                <span className="flex gap-2">
                  <button
                    type="button"
                    disabled={busy === d.id}
                    onClick={() => {
                      setBusy(d.id);
                      void patchTelegramDestination(d.id, !d.enabled)
                        .then(() => onReload())
                        .then(() => onOk(d.enabled ? 'Destination disabled.' : 'Destination enabled.'))
                        .catch(onErr)
                        .finally(() => setBusy(null));
                    }}
                    className="h-8 border border-sic-border px-2 font-mono text-[10px] uppercase text-sic-foreground"
                  >
                    {d.enabled ? 'Disable' : 'Enable'}
                  </button>
                  <button
                    type="button"
                    disabled={busy === d.id}
                    onClick={() => {
                      setBusy(d.id);
                      void deleteTelegramDestination(d.id)
                        .then(() => onReload())
                        .then(() => onOk('Destination removed.'))
                        .catch(onErr)
                        .finally(() => setBusy(null));
                    }}
                    className="h-8 px-2 font-mono text-[10px] uppercase text-sic-muted"
                  >
                    Remove
                  </button>
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <button
        type="submit"
        disabled={busy === 'save'}
        className={cn(
          'sic-btn-noise inline-flex h-10 items-center bg-sic-primary px-4 text-sm font-medium text-sic-background',
          'disabled:opacity-50',
        )}
      >
        <span className="relative z-[1] inline-flex items-center">
          {busy === 'save' ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : null}
          Save bot settings
        </span>
      </button>
    </form>
  );
}

function Toggle({
  label,
  hint,
  checked,
  onChange,
}: {
  label: string;
  hint: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className="flex cursor-pointer items-start justify-between gap-4 border border-sic-border bg-sic-background/50 px-4 py-3">
      <span>
        <span className="block text-sm text-sic-foreground">{label}</span>
        <span className="mt-1 block text-xs text-sic-muted">{hint}</span>
      </span>
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-1 h-4 w-4 accent-[var(--sic-primary,#bdff00)]"
      />
    </label>
  );
}

function splitMints(raw: string): string[] {
  return raw
    .split(/[\s,]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}
