'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';

import { cn } from '@sic-ai/ui';

import {
  fetchConvictionLeaderboard,
  type ConvictionLeaderboard as LeaderboardData,
  type PublicConviction,
} from '@/lib/convictions';

function formatPnl(value: number | null): string {
  if (value == null || !Number.isFinite(value)) return '—';
  return `${value > 0 ? '+' : ''}${value.toFixed(1)}%`;
}

function pnlClass(value: number | null): string {
  if (value == null || !Number.isFinite(value) || value === 0) return 'text-sic-muted';
  return value > 0 ? 'text-sic-primary' : 'text-sic-danger';
}

function holdingLabel(card: PublicConviction): string {
  if (card.holding === 'holding') return 'Holding';
  if (card.holding === 'exited') return 'Exited';
  if (card.holding === 'frozen') return 'Snapshot';
  return card.status === 'EXITED' ? 'Exited' : 'Called';
}

export function ConvictionLeaderboard() {
  const [data, setData] = useState<LeaderboardData | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const next = await fetchConvictionLeaderboard();
        if (!cancelled) {
          setData(next);
          setError(null);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load leaderboard');
          setData({ callers: [], calls: [] });
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  if (data == null && !error) {
    return <p className="mt-8 text-sm text-sic-muted">Loading the leaderboard…</p>;
  }

  const callers = data?.callers ?? [];
  const calls = data?.calls ?? [];

  return (
    <div className="mt-8 space-y-8">
      {error ? <p className="text-sm text-sic-danger">{error}</p> : null}

      <section>
        <h2 className="font-mono text-[10px] tracking-[0.18em] text-sic-muted uppercase">Callers</h2>
        <p className="mt-1 text-sm text-sic-muted">
          Ranked by best disclosed P&amp;L. Hidden P&amp;L stays off the board.
        </p>
        {callers.length === 0 ? (
          <p className="mt-4 border border-sic-border px-4 py-6 text-sm text-sic-muted">
            No public call-outs yet.
          </p>
        ) : (
          <div className="mt-4 overflow-x-auto border border-sic-border">
            <table className="w-full min-w-[520px] text-left text-sm">
              <thead className="bg-sic-surface font-mono text-[10px] tracking-wider text-sic-muted uppercase">
                <tr>
                  <th className="px-3 py-2 font-medium">#</th>
                  <th className="px-3 py-2 font-medium">Caller</th>
                  <th className="px-3 py-2 font-medium">Calls</th>
                  <th className="px-3 py-2 font-medium">Best</th>
                  <th className="px-3 py-2 font-medium">Avg</th>
                  <th className="px-3 py-2 font-medium">Token</th>
                </tr>
              </thead>
              <tbody>
                {callers.map((row) => (
                  <tr key={row.handle} className="border-t border-sic-border">
                    <td className="px-3 py-2.5 font-mono text-xs text-sic-muted">{row.rank}</td>
                    <td className="px-3 py-2.5 font-medium text-sic-foreground">@{row.handle}</td>
                    <td className="px-3 py-2.5 font-mono text-xs">{row.calls}</td>
                    <td className={cn('px-3 py-2.5 font-mono text-xs', pnlClass(row.bestPnlPct))}>
                      {formatPnl(row.bestPnlPct)}
                    </td>
                    <td className={cn('px-3 py-2.5 font-mono text-xs', pnlClass(row.avgPnlPct))}>
                      {formatPnl(row.avgPnlPct)}
                    </td>
                    <td className="px-3 py-2.5 font-mono text-xs text-sic-muted">
                      {row.bestSymbol ? `$${row.bestSymbol}` : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section>
        <h2 className="font-mono text-[10px] tracking-[0.18em] text-sic-muted uppercase">Call-outs</h2>
        {calls.length === 0 ? null : (
          <ul className="mt-4 divide-y divide-sic-border border border-sic-border">
            {calls.map((call) => (
              <li key={call.slug}>
                <Link
                  href={`/c/${call.slug}`}
                  className="flex items-center gap-3 px-3 py-3 transition-colors hover:bg-sic-surface"
                >
                  <span className="w-6 shrink-0 font-mono text-xs text-sic-muted">{call.rank}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium text-sic-foreground">
                      ${call.token.symbol}
                      <span className="ml-2 font-normal text-sic-muted">@{call.handle}</span>
                    </span>
                    <span className="font-mono text-[10px] tracking-wide text-sic-muted uppercase">
                      {holdingLabel(call)}
                    </span>
                  </span>
                  <span className={cn('shrink-0 font-mono text-xs', pnlClass(call.pnlPct))}>
                    {formatPnl(call.pnlPct)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
