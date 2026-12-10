'use client';

import { cn } from '@sic-ai/ui';

import { InfoTip } from '@/components/conviction/InfoTip';
import { SicSelect } from '@/components/ui/SicSelect';
import type { ConvictionDisclosure, ConvictionSizeMode } from '@/lib/convictions';

export function ConvictionDisclosureFields({
  disclosure,
  note,
  onDisclosure,
  onNote,
  nativeSelect = false,
}: {
  disclosure: ConvictionDisclosure;
  note: string;
  onDisclosure: (next: ConvictionDisclosure) => void;
  onNote: (note: string) => void;
  nativeSelect?: boolean;
}) {
  return (
    <div className="space-y-3">
      <div>
        <span className="inline-flex items-center gap-1 font-mono text-[9px] tracking-[0.14em] text-sic-muted uppercase">
          Size
          <InfoTip
            label="About size disclosure"
            text="Hidden: no size on the card. Bucket (recommended): a range like $1k–$5k so the exact fill cannot be matched on-chain. Exact: USD at fill — on a tiny token that can fingerprint a wallet."
          />
        </span>
        {nativeSelect ? (
          <select
            aria-label="Size disclosure"
            className="mt-1 h-9 w-full border border-sic-border bg-sic-surface px-2.5 text-xs text-sic-foreground"
            value={disclosure.sizeMode}
            onChange={(e) =>
              onDisclosure({ ...disclosure, sizeMode: e.target.value as ConvictionSizeMode })
            }
          >
            <option value="hidden">Hidden — no size shown</option>
            <option value="bucket">Size bucket (recommended)</option>
            <option value="exact">Exact USD at fill</option>
          </select>
        ) : (
          <SicSelect
            className="mt-1 w-full"
            buttonClassName="h-9 px-2.5 text-xs"
            aria-label="Size disclosure"
            value={disclosure.sizeMode}
            onChange={(value) =>
              onDisclosure({ ...disclosure, sizeMode: value as ConvictionSizeMode })
            }
            options={[
              { value: 'hidden', label: 'Hidden — no size shown' },
              { value: 'bucket', label: 'Size bucket (recommended)' },
              { value: 'exact', label: 'Exact USD at fill' },
            ]}
          />
        )}
      </div>

      <div className="flex items-center gap-2 text-sm text-sic-foreground">
        <label className="inline-flex items-center gap-2">
          <input
            type="checkbox"
            className="mt-0.5"
            checked={disclosure.liveStatus}
            onChange={(e) =>
              onDisclosure({
                ...disclosure,
                liveStatus: e.target.checked,
                showPnl: e.target.checked ? disclosure.showPnl : false,
              })
            }
          />
          <span>Live holding status</span>
        </label>
        <InfoTip
          label="About live holding status"
          text="When on, the public card flips to Exited if you sell this token. Token quantity is never shown. When off, the card is a frozen snapshot from publish time."
        />
      </div>

      <div
        className={cn(
          'flex items-center gap-2 text-sm text-sic-foreground',
          !disclosure.liveStatus ? 'opacity-50' : '',
        )}
      >
        <label className="inline-flex items-center gap-2">
          <input
            type="checkbox"
            className="mt-0.5"
            disabled={!disclosure.liveStatus}
            checked={disclosure.showPnl}
            onChange={(e) => onDisclosure({ ...disclosure, showPnl: e.target.checked })}
          />
          <span>Unrealized %</span>
        </label>
        <InfoTip
          label="About unrealized percent"
          text="Shows mark-to-market P&L on the card. Requires live holding. Off by default so the bag size is harder to infer."
        />
      </div>

      <div>
        <span className="inline-flex items-center gap-1 font-mono text-[9px] tracking-[0.14em] text-sic-muted uppercase">
          Thesis (optional)
          <InfoTip
            label="About thesis"
            text="Optional 280-character note on why you’re in. Do not paste a wallet or transaction — Specko never publishes those."
          />
        </span>
        <textarea
          value={note}
          maxLength={280}
          rows={3}
          onChange={(e) => onNote(e.target.value)}
          placeholder="Why you’re in — no wallet, no tx."
          className="mt-1 w-full resize-none border border-sic-border bg-sic-surface px-3 py-2 text-sm text-sic-foreground placeholder:text-sic-muted focus:border-sic-primary/50 focus:outline-none"
        />
        <span className="mt-1 inline-flex w-full items-center justify-end gap-1 font-mono text-[10px] text-sic-muted">
          {note.length}/280
          <InfoTip
            label="About character limit"
            text="Same cap as a tweet. Keep it a thesis, not an address."
          />
        </span>
      </div>
    </div>
  );
}
