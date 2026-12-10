'use client';

import Link from 'next/link';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type { ReactNode } from 'react';

import { cn } from '@sic-ai/ui';

import { enrichChatNodes } from '@/lib/chat-highlights';
import { looksLikeExplorerValue } from '@/lib/explorer';
import { rewriteLegacyProductUrls, toSpeckoPath } from '@/lib/product-links';

type ChatMarkdownProps = {
  content: string;
  className?: string;
  /** Compact chrome for short system notes */
  compact?: boolean;
  /** Preferred chain for explorer links when the reply does not name one */
  chain?: string | null;
};

function withHighlights(
  Comp: (props: { children?: ReactNode }) => ReactNode,
  ctx: { chain?: string | null; source: string },
): (props: { children?: ReactNode }) => ReactNode {
  return function Highlighted({ children }) {
    return Comp({ children: enrichChatNodes(children, ctx) });
  };
}

export function ChatMarkdown({ content, className, compact, chain }: ChatMarkdownProps) {
  const safe = rewriteLegacyProductUrls(content);
  const ctx = { chain: chain ?? null, source: safe };
  return (
    <div
      className={cn(
        'sic-chat-md min-w-0 max-w-full overflow-hidden break-words text-sm leading-relaxed text-sic-foreground [overflow-wrap:anywhere]',
        compact ? 'sic-chat-md--compact' : null,
        className,
      )}
    >
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          h1: withHighlights(
            ({ children }) => (
              <h1 className="mt-3 mb-1.5 font-display text-base tracking-wide text-sic-foreground first:mt-0">
                {children}
              </h1>
            ),
            ctx,
          ),
          h2: withHighlights(
            ({ children }) => (
              <h2 className="mt-3 mb-1.5 font-display text-sm tracking-wide text-sic-foreground first:mt-0">
                {children}
              </h2>
            ),
            ctx,
          ),
          h3: withHighlights(
            ({ children }) => (
              <h3 className="mt-2.5 mb-1 font-display text-sm tracking-wide text-sic-foreground first:mt-0">
                {children}
              </h3>
            ),
            ctx,
          ),
          p: withHighlights(
            ({ children }) => (
              <p className="mt-2 break-words first:mt-0 [overflow-wrap:anywhere]">{children}</p>
            ),
            ctx,
          ),
          ul: ({ children }) => (
            <ul className="mt-2 list-disc space-y-1.5 pl-4 marker:text-sic-primary first:mt-0">
              {children}
            </ul>
          ),
          ol: ({ children }) => (
            <ol className="mt-2 list-decimal space-y-1.5 pl-4 marker:text-sic-muted first:mt-0">
              {children}
            </ol>
          ),
          li: withHighlights(
            ({ children }) => (
              <li className="min-w-0 break-words pl-0.5 [overflow-wrap:anywhere]">{children}</li>
            ),
            ctx,
          ),
          strong: withHighlights(
            ({ children }) => (
              <strong className="font-semibold text-sic-foreground">{children}</strong>
            ),
            ctx,
          ),
          em: withHighlights(
            ({ children }) => (
              <em className="italic text-sic-foreground/90">{children}</em>
            ),
            ctx,
          ),
          a: ({ href, children }) => {
            const next = typeof href === 'string' ? (toSpeckoPath(href) ?? href) : href;
            const internal =
              typeof next === 'string' && next.startsWith('/') && !next.startsWith('//');
            const className = 'break-all text-sic-primary underline-offset-2 hover:underline';
            if (internal) {
              return (
                <Link href={next} className={className}>
                  {children}
                </Link>
              );
            }
            return (
              <a href={next} target="_blank" rel="noreferrer" className={className}>
                {children}
              </a>
            );
          },
          code: ({ className: codeClass, children }) => {
            const isBlock = Boolean(codeClass?.includes('language-')) || String(children).includes('\n');
            const raw = String(children).replace(/\n$/, '').trim();
            if (!isBlock) {
              if (looksLikeExplorerValue(raw)) return enrichChatNodes(raw, ctx);
              return (
                <code className="break-all rounded-sm border border-sic-border/80 bg-sic-background/80 px-1 py-0.5 font-mono text-[11px] text-sic-primary">
                  {children}
                </code>
              );
            }
            return (
              <code className="block whitespace-pre-wrap break-all font-mono text-[11px] leading-relaxed text-sic-foreground">
                {children}
              </code>
            );
          },
          pre: ({ children }) => (
            <pre className="mt-2 max-w-full overflow-x-auto border border-sic-border bg-sic-background/70 p-2.5 whitespace-pre-wrap break-words first:mt-0">
              {children}
            </pre>
          ),
          blockquote: withHighlights(
            ({ children }) => (
              <blockquote className="mt-2 min-w-0 break-words border-l-2 border-sic-primary/40 pl-3 text-sic-muted first:mt-0">
                {children}
              </blockquote>
            ),
            ctx,
          ),
          hr: () => <hr className="my-3 border-sic-border" />,
          table: ({ children }) => (
            <div className="mt-2 max-w-full overflow-x-auto border border-sic-border/60 bg-sic-background/30 first:mt-0">
              <table className="w-full min-w-[16rem] border-collapse text-left text-xs">{children}</table>
            </div>
          ),
          th: withHighlights(
            ({ children }) => (
              <th className="break-words border border-sic-border bg-sic-surface-elevated/60 px-2 py-1.5 font-mono text-[10px] tracking-wide text-sic-muted uppercase">
                {children}
              </th>
            ),
            ctx,
          ),
          td: withHighlights(
            ({ children }) => (
              <td className="break-words border border-sic-border px-2 py-1.5 align-top [overflow-wrap:anywhere]">
                {children}
              </td>
            ),
            ctx,
          ),
        }}
      >
        {safe}
      </ReactMarkdown>
    </div>
  );
}
