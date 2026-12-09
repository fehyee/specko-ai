'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';

import { BrandMark } from '@/components/brand/Logo';
import { LEARN_NAV, PRODUCT_ORIGIN, learnHref, normalizeLearnPath } from '@/lib/learn';

function ProductLink({
  href,
  className,
  children,
}: {
  href: string;
  className?: string;
  children: ReactNode;
}) {
  if (href.startsWith('http')) {
    return (
      <a href={href} className={className}>
        {children}
      </a>
    );
  }
  return (
    <Link href={href} className={className}>
      {children}
    </Link>
  );
}

export function LearnChrome({ onHost, children }: { onHost: boolean; children: ReactNode }) {
  const home = onHost ? PRODUCT_ORIGIN : '/';

  return (
    <div className="min-h-dvh bg-sic-background text-sic-foreground">
      <header className="sticky top-0 z-40 border-b border-sic-border bg-sic-background/90 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-[1180px] items-center justify-between gap-4 px-4 sm:px-6">
          <ProductLink
            href={home}
            className="shrink-0 outline-none focus-visible:ring-2 focus-visible:ring-sic-primary/50"
          >
            <BrandMark size={22} density="dense" />
          </ProductLink>
          <p className="hidden font-mono text-[10px] tracking-[0.22em] text-sic-muted uppercase sm:block">
            Learn
          </p>
          <ProductLink
            href={PRODUCT_ORIGIN}
            className="inline-flex items-center border border-sic-primary/50 bg-sic-primary px-3 py-1.5 font-mono text-[10px] tracking-[0.16em] text-sic-background uppercase transition-opacity hover:opacity-90"
          >
            Explore SIC
          </ProductLink>
        </div>
      </header>

      <div className="mx-auto flex w-full max-w-[1180px]">
        <aside className="sticky top-14 hidden h-[calc(100dvh-3.5rem)] w-56 shrink-0 flex-col justify-between overflow-y-auto border-r border-sic-border px-4 py-8 lg:flex">
          <LearnNav onHost={onHost} />
          <p className="pt-10 font-mono text-[10px] leading-relaxed tracking-wide text-sic-muted">
            Questions
            <a
              href="mailto:support@specko.ai"
              className="mt-1 block text-sic-foreground underline-offset-4 hover:text-sic-primary hover:underline"
            >
              support@specko.ai
            </a>
          </p>
        </aside>

        <div className="relative min-w-0 flex-1">
          <div
            aria-hidden
            className="pointer-events-none absolute inset-x-0 top-0 h-56 bg-[radial-gradient(ellipse_80%_80%_at_50%_-10%,rgba(189,255,0,0.1),transparent_60%)]"
          />
          <div className="relative border-b border-sic-border px-4 py-3 lg:hidden">
            <LearnNav onHost={onHost} mobile />
          </div>
          <article className="relative px-5 py-10 sm:px-10 sm:py-14">
            {children}
            <LearnPager onHost={onHost} />
          </article>
        </div>
      </div>
    </div>
  );
}

function LearnNav({ onHost, mobile = false }: { onHost: boolean; mobile?: boolean }) {
  const pathname = usePathname();
  const current = normalizeLearnPath(pathname);

  return (
    <nav aria-label="Specko AI" className={mobile ? 'flex gap-1 overflow-x-auto' : 'flex flex-col gap-0.5'}>
      {LEARN_NAV.map((item) => {
        const active = current === item.path;
        return (
          <Link
            key={item.path}
            href={learnHref(item.path, onHost)}
            aria-current={active ? 'page' : undefined}
            className={
              mobile
                ? `shrink-0 border px-2.5 py-1.5 font-mono text-[10px] tracking-[0.14em] uppercase ${
                    active
                      ? 'border-sic-primary/50 bg-sic-primary-muted text-sic-primary'
                      : 'border-sic-border text-sic-muted'
                  }`
                : `flex items-baseline gap-3 border-l px-3 py-2 text-sm transition-colors ${
                    active
                      ? 'border-sic-primary bg-sic-primary-muted/40 text-sic-foreground'
                      : 'border-transparent text-sic-muted hover:border-sic-border hover:text-sic-foreground'
                  }`
            }
          >
            <span className={`font-mono text-[10px] tracking-[0.14em] ${active ? 'text-sic-primary' : ''}`}>
              {item.index}
            </span>
            {mobile ? null : item.label}
            {mobile ? <span className="ml-1.5">{item.label}</span> : null}
          </Link>
        );
      })}
    </nav>
  );
}

export function LearnPager({ onHost }: { onHost: boolean }) {
  const pathname = usePathname();
  const current = normalizeLearnPath(pathname);
  const index = LEARN_NAV.findIndex((item) => item.path === current);
  if (index < 0) return null;
  const prev = LEARN_NAV[index - 1];
  const next = LEARN_NAV[index + 1];

  return (
    <nav aria-label="Guide pages" className="mt-16 grid gap-3 border-t border-sic-border pt-6 sm:grid-cols-2">
      {prev ? (
        <Link
          href={learnHref(prev.path, onHost)}
          className="border border-sic-border px-4 py-3 transition-colors hover:border-sic-primary/40"
        >
          <span className="font-mono text-[10px] tracking-[0.16em] text-sic-muted uppercase">Previous</span>
          <span className="mt-1 block text-sm text-sic-foreground">{prev.label}</span>
        </Link>
      ) : (
        <span />
      )}
      {next ? (
        <Link
          href={learnHref(next.path, onHost)}
          className="border border-sic-border px-4 py-3 text-left transition-colors hover:border-sic-primary/40 sm:text-right"
        >
          <span className="font-mono text-[10px] tracking-[0.16em] text-sic-muted uppercase">Next</span>
          <span className="mt-1 block text-sm text-sic-foreground">{next.label}</span>
        </Link>
      ) : null}
    </nav>
  );
}
