import {
  Children,
  cloneElement,
  isValidElement,
  type ReactElement,
  type ReactNode,
} from 'react';

import { cn } from '@sic-ai/ui';

import { ChatAddressLink } from '@/components/investigate/ChatAddressLink';
import { looksLikeExplorerValue, resolveExplorerLink } from '@/lib/explorer';

export type HighlightKind = 'money' | 'time' | 'addr' | 'tx' | 'pct' | 'pct-up' | 'pct-down';

type Token = { kind: 'plain' | HighlightKind; value: string };

/**
 * Detect money, time, addresses, tx hashes, and percents in assistant prose.
 * Order matters: longer / more specific patterns first.
 */
const HIGHLIGHT_RE = new RegExp(
  [
    String.raw`0x[a-fA-F0-9]{64}`,
    String.raw`0x[a-fA-F0-9]{40}`,
    // Solana / base58 wallets (common length); classified further below
    String.raw`\b[1-9A-HJ-NP-Za-km-z]{32,44}\b`,
    String.raw`\$[\d,]+(?:\.\d+)?[KMBTkmbt]?`,
    String.raw`(?:USD|USDT|USDC)\s*[\d,]+(?:\.\d+)?[KMBTkmbt]?`,
    String.raw`[\d,]+(?:\.\d+)?[KMBTkmbt]?\s*(?:USD|USDT|USDC)`,
    String.raw`[+\-−]?\d+(?:\.\d+)?%`,
    String.raw`\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2})?(?:\.\d+)?(?:Z|[+\-]\d{2}:?\d{2})?)?`,
    String.raw`\b(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+\d{1,2}(?:,\s*\d{4})?\b`,
    String.raw`\b(?:just now|yesterday|today|tonight|tomorrow)\b`,
    String.raw`\b(?:this|last|past|next)\s+(?:week|month|year)\b`,
    String.raw`\b\d+\s*(?:seconds?|secs?|minutes?|mins?|hours?|hrs?|days?|weeks?|months?)\s+ago\b`,
    String.raw`\b(?:last|past|next)\s+\d+\s*(?:seconds?|secs?|minutes?|mins?|hours?|hrs?|days?|weeks?|months?)\b`,
    String.raw`\b\d+\s*(?:hours?|hrs?|days?|weeks?)\s+window\b`,
    String.raw`\b\d+\s*(?:h|hr|hrs|d|w|wk)\b`,
  ].join('|'),
  'gi',
);

function looksLikeSolanaAddress(value: string) {
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(value)) return false;
  if (/^\d+$/.test(value)) return false;
  // Prefer longer keys; shorter ones need mixed case to avoid ticker false positives
  if (value.length >= 40) return true;
  return /[A-Z]/.test(value) && /[a-z]/.test(value);
}

function classify(match: string): HighlightKind | 'plain' {
  if (/^0x[a-fA-F0-9]{64}$/i.test(match)) return 'tx';
  if (/^0x[a-fA-F0-9]{40}$/i.test(match)) return 'addr';
  if (/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(match)) {
    return looksLikeSolanaAddress(match) ? 'addr' : 'plain';
  }
  if (/\$|(?:USD|USDT|USDC)/i.test(match)) return 'money';
  if (/%$/.test(match)) {
    if (match.startsWith('+')) return 'pct-up';
    if (match.startsWith('-') || match.startsWith('−')) return 'pct-down';
    return 'pct';
  }
  return 'time';
}

export function tokenizeHighlights(text: string): Token[] {
  if (!text) return [];
  try {
    const tokens: Token[] = [];
    let last = 0;
    const re = new RegExp(HIGHLIGHT_RE.source, HIGHLIGHT_RE.flags);
    let m: RegExpExecArray | null;
    while ((m = re.exec(text)) !== null) {
      if (m.index > last) {
        tokens.push({ kind: 'plain', value: text.slice(last, m.index) });
      }
      const value = m[0];
      const kind = classify(value);
      tokens.push({ kind, value });
      last = m.index + value.length;
      if (value.length === 0) re.lastIndex += 1;
    }
    if (last < text.length) {
      tokens.push({ kind: 'plain', value: text.slice(last) });
    }
    return tokens;
  } catch {
    return [{ kind: 'plain', value: text }];
  }
}

const KIND_CLASS: Record<HighlightKind, string> = {
  money:
    'rounded-sm bg-sic-success/10 px-0.5 font-mono text-[0.92em] font-medium text-sic-success',
  time: 'rounded-sm bg-sic-danger/15 px-0.5 font-mono text-[0.92em] font-medium text-sic-danger',
  addr: 'rounded-sm border border-sic-border/80 bg-sic-background/80 px-1 py-0.5 font-mono text-[11px] text-sic-primary underline-offset-2 hover:underline',
  tx: 'rounded-sm border border-sic-border/80 bg-sic-background/80 px-1 py-0.5 font-mono text-[11px] text-sic-primary underline-offset-2 hover:underline',
  pct: 'rounded-sm bg-sic-surface-elevated/80 px-0.5 font-mono text-[0.92em] text-sic-foreground',
  'pct-up': 'rounded-sm bg-sic-success/10 px-0.5 font-mono text-[0.92em] font-medium text-sic-success',
  'pct-down': 'rounded-sm bg-sic-danger/10 px-0.5 font-mono text-[0.92em] font-medium text-sic-danger',
};

function shortenHex(value: string) {
  if (value.length <= 14) return value;
  return `${value.slice(0, 8)}…${value.slice(-6)}`;
}

function explorerHref(kind: 'addr' | 'tx', value: string, chain?: string | null, nearbyText?: string | null) {
  const link = resolveExplorerLink({
    value,
    kind: kind === 'tx' ? 'tx' : 'address',
    chain,
    nearbyText,
  });
  return link;
}

export function HighlightedText({
  text,
  className,
  chain,
  nearbyText,
}: {
  text: string;
  className?: string;
  chain?: string | null;
  nearbyText?: string | null;
}) {
  const tokens = tokenizeHighlights(text);
  if (tokens.length === 1 && tokens[0]?.kind === 'plain') {
    return <span className={className}>{text}</span>;
  }
  const context = nearbyText || text;
  return (
    <span className={className}>
      {tokens.map((token, i) => {
        if (token.kind === 'plain') return <span key={i}>{token.value}</span>;
        if (token.kind === 'addr') {
          return (
            <ChatAddressLink
              key={i}
              address={token.value}
              label={shortenHex(token.value)}
              chain={chain}
              nearbyText={context}
              className={KIND_CLASS.addr}
            />
          );
        }
        if (token.kind === 'tx') {
          const scan = explorerHref(token.kind, token.value, chain, context);
          if (scan) {
            return (
              <a
                key={i}
                href={scan.href}
                target="_blank"
                rel="noreferrer"
                title={`Open on ${scan.label}`}
                className={cn(KIND_CLASS.tx)}
                data-hl={token.kind}
              >
                {shortenHex(token.value)}
              </a>
            );
          }
        }
        return (
          <span key={i} className={cn(KIND_CLASS[token.kind])} data-hl={token.kind}>
            {token.kind === 'tx' ? shortenHex(token.value) : token.value}
          </span>
        );
      })}
    </span>
  );
}

type HighlightCtx = { chain?: string | null; source?: string | null };

/** Walk markdown children and highlight string leaves (skip nested links). */
export function enrichChatNodes(children: ReactNode, ctx?: HighlightCtx): ReactNode {
  return Children.map(children, (child) => {
    if (typeof child === 'string') {
      return (
        <HighlightedText text={child} chain={ctx?.chain} nearbyText={ctx?.source ?? child} />
      );
    }
    if (typeof child === 'number') return child;
    if (!isValidElement(child)) return child;

    const el = child as ReactElement<{ children?: ReactNode }>;
    if (!el.props) return el;
    if (el.type === 'a' || el.type === 'pre') return el;
    if (el.type === 'code') {
      const raw = String(el.props.children ?? '').trim();
      if (looksLikeExplorerValue(raw)) {
        return (
          <HighlightedText text={raw} chain={ctx?.chain} nearbyText={ctx?.source ?? raw} />
        );
      }
      return el;
    }
    if (el.props.children == null) return el;
    return cloneElement(el, undefined, enrichChatNodes(el.props.children, ctx));
  });
}
