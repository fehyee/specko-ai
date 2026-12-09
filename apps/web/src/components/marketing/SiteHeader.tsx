'use client';

import Link from 'next/link';
import { useId, useState } from 'react';

import { Button, cn } from '@sic-ai/ui';

import { useAuth } from '@/components/auth/AuthProvider';
import { BrandMark } from '@/components/brand/Logo';
import { useToast } from '@/components/ui/toast';
import { SIC_PRODUCTS } from '@/lib/sic-products';

type DropdownLink = {
  label: string;
  description: string;
  href: string;
  meta?: string;
  featured?: boolean;
  soon?: boolean;
};

type NavItem = {
  label: string;
  href?: string;
  panel?: {
    eyebrow: string;
    footer: { label: string; href: string };
    links: DropdownLink[];
    aside?: {
      eyebrow: string;
      title: string;
      body: string;
      cta: { label: string; href: string };
    };
  };
};

const NAV: NavItem[] = [
  {
    label: 'Product',
    panel: {
      eyebrow: 'Specko Ecosystem',
      footer: { label: 'Open console', href: '/app' },
      links: SIC_PRODUCTS.map((product, index) => ({
        label: product.label,
        description: product.description,
        href: product.href,
        meta: String(index + 1).padStart(2, '0'),
      })),
      aside: {
        eyebrow: 'Platform',
        title: 'Product surfaces, one investigation stack',
        body: 'Move from ask to evidence, graph, wallet intel, News Pulse, tracking, markets, automation, and conviction call-outs without losing context.',
        cta: { label: 'Launch Specko AI', href: '/app' },
      },
    },
  },
  { label: 'Features', href: '/#features' },
  { label: 'Use Cases', href: '/#use-cases' },
  {
    label: 'Pricing',
    panel: {
      eyebrow: 'Plans',
      footer: { label: 'Compare plans', href: '/#pricing' },
      links: [
        {
          label: 'Investigator',
          description: 'Solo analysts and small desks',
          href: '/#pricing',
          meta: 'Core',
        },
        {
          label: 'Team',
          description: 'Shared cases, roles, and audit trail',
          href: '/#pricing',
          meta: 'Popular',
          featured: true,
        },
        {
          label: 'Enterprise',
          description: 'SSO, retention controls, and dedicated support',
          href: '/#pricing',
          meta: 'Custom',
        },
        {
          label: 'API',
          description: 'Programmatic access for desks and products',
          href: '/#pricing',
          meta: 'API',
          soon: true,
        },
      ],
      aside: {
        eyebrow: 'Usage',
        title: 'Built for investigation volume',
        body: 'Route cheap models for triage, reserve full models for deep reports — cost follows the job.',
        cta: { label: 'Talk to us', href: '/#pricing' },
      },
    },
  },
  { label: 'Learn', href: '/learn' },
];

function Chevron() {
  return (
    <svg
      viewBox="0 0 12 12"
      className="h-2.5 w-2.5 opacity-60 transition-transform duration-200 group-hover:rotate-180 group-focus-within:rotate-180"
      aria-hidden
    >
      <path d="M2.5 4.5 L6 8 L9.5 4.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}

function NavDropdown({ label, panel }: { label: string; panel: NonNullable<NavItem['panel']> }) {
  const id = useId();
  const wide = Boolean(panel.aside);

  return (
    <div className="group relative">
      <button
        type="button"
        className={cn(
          'inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-sm tracking-wide text-sic-muted transition-colors',
          'hover:text-sic-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sic-primary/40',
          'group-hover:text-sic-foreground group-focus-within:text-sic-foreground',
        )}
        aria-haspopup="menu"
        aria-controls={id}
      >
        {label}
        <Chevron />
      </button>

      <div
        id={id}
        role="menu"
        className={cn(
          'absolute left-0 top-full z-[60] pt-3',
          'invisible translate-y-1 opacity-0 transition duration-200 ease-out',
          'pointer-events-none group-hover:visible group-hover:translate-y-0 group-hover:opacity-100 group-hover:pointer-events-auto',
          'group-focus-within:visible group-focus-within:translate-y-0 group-focus-within:opacity-100 group-focus-within:pointer-events-auto',
        )}
      >
        <div
          className={cn(
            'overflow-hidden border border-sic-border bg-sic-surface/95 shadow-[0_24px_64px_rgba(0,0,0,0.55)] backdrop-blur-xl',
            wide ? 'w-[min(100vw-2rem,560px)]' : 'w-[340px]',
          )}
        >
          <div className="h-px bg-linear-to-r from-sic-primary/80 via-sic-primary/20 to-transparent" />

          <div className={cn(wide && 'grid grid-cols-[1.15fr_0.85fr]')}>
            <div className="p-2">
              <div className="flex items-center justify-between px-2.5 pb-2 pt-1.5">
                <p className="font-mono text-[10px] tracking-[0.22em] text-sic-muted uppercase">
                  {panel.eyebrow}
                </p>
              </div>

              <ul className="flex max-h-[min(60vh,22rem)] flex-col gap-0.5 overflow-y-auto">
                {panel.links.map((item) => (
                  <li key={item.label}>
                    {item.soon ? (
                      <div className="flex items-start gap-3 rounded-md px-2.5 py-2.5">
                        <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center border border-sic-border font-mono text-[10px] tracking-wider text-sic-muted">
                          {item.meta?.slice(0, 3)}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center gap-2">
                            <span className="text-sm font-medium text-sic-foreground">{item.label}</span>
                            <span className="border border-sic-primary/40 bg-sic-primary-muted px-1.5 py-0.5 font-mono text-[9px] tracking-[0.14em] text-sic-primary uppercase">
                              Coming soon
                            </span>
                          </span>
                          <span className="mt-0.5 block text-xs leading-snug text-sic-muted">
                            {item.description}
                          </span>
                        </span>
                      </div>
                    ) : (
                    <Link
                      href={item.href}
                      role="menuitem"
                      className={cn(
                        'group/item flex items-start gap-3 rounded-md px-2.5 py-2.5 transition-colors',
                        'hover:bg-sic-primary-muted focus-visible:bg-sic-primary-muted focus-visible:outline-none',
                        item.featured && 'bg-sic-surface-elevated/80',
                      )}
                    >
                      <span
                        className={cn(
                          'mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center border border-sic-border font-mono text-[10px] tracking-wider text-sic-muted transition-colors',
                          'group-hover/item:border-sic-primary/40 group-hover/item:text-sic-primary',
                          item.featured && 'border-sic-primary/35 text-sic-primary',
                        )}
                      >
                        {item.meta?.slice(0, 3)}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-2">
                          <span className="text-sm font-medium text-sic-foreground">{item.label}</span>
                          {item.featured ? (
                            <span className="font-mono text-[9px] tracking-[0.14em] text-sic-primary uppercase">
                              Popular
                            </span>
                          ) : null}
                        </span>
                        <span className="mt-0.5 block text-xs leading-snug text-sic-muted">
                          {item.description}
                        </span>
                      </span>
                      <span
                        aria-hidden
                        className="mt-1 font-mono text-xs text-sic-muted opacity-0 transition group-hover/item:translate-x-0.5 group-hover/item:opacity-100"
                      >
                        _{'>'}
                      </span>
                    </Link>
                    )}
                  </li>
                ))}
              </ul>
            </div>

            {panel.aside ? (
              <aside className="relative border-l border-sic-border bg-sic-surface-elevated/50 p-4">
                <div
                  aria-hidden
                  className="pointer-events-none absolute inset-0 opacity-40 [background-image:linear-gradient(to_right,var(--sic-grid)_1px,transparent_1px),linear-gradient(to_bottom,var(--sic-grid)_1px,transparent_1px)] [background-size:20px_20px]"
                />
                <div className="relative">
                  <p className="font-mono text-[10px] tracking-[0.22em] text-sic-primary uppercase">
                    {panel.aside.eyebrow}
                  </p>
                  <p className="mt-3 font-display text-base leading-snug tracking-wide text-sic-foreground">
                    {panel.aside.title}
                  </p>
                  <p className="mt-2 text-xs leading-relaxed text-sic-muted">{panel.aside.body}</p>
                  <Link
                    href={panel.aside.cta.href}
                    className="mt-5 inline-flex items-center gap-1.5 border border-sic-border bg-sic-background/60 px-3 py-2 text-xs font-medium text-sic-foreground transition-colors hover:border-sic-primary/40 hover:text-sic-primary"
                  >
                    {panel.aside.cta.label} _{'>'}
                  </Link>
                </div>
              </aside>
            ) : null}
          </div>

          <div className="flex items-center justify-between border-t border-sic-border px-4 py-2.5">
            <span className="font-mono text-[10px] tracking-[0.16em] text-sic-muted uppercase">
              Onchain · Execution
            </span>
            <Link
              href={panel.footer.href}
              className="font-mono text-[11px] tracking-wider text-sic-primary uppercase transition-opacity hover:opacity-80"
            >
              {panel.footer.label} _{'>'}
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

export function SiteHeader() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const { user, loading, logout } = useAuth();
  const { push: toast } = useToast();

  async function onLogout() {
    await logout();
    toast({
      tone: 'info',
      eyebrow: 'Session',
      title: 'Signed out',
      description: 'Your investigation console session has ended.',
    });
  }

  return (
    <header className="relative z-50 border-b border-sic-border/70 bg-sic-background/80 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-[1400px] items-center gap-4 px-4 sm:px-6 lg:px-8">
        <Link
          href="/"
          className="shrink-0 outline-none focus-visible:ring-2 focus-visible:ring-sic-primary/50"
          onClick={() => setMobileOpen(false)}
        >
          <BrandMark size={26} density="roomy" />
        </Link>

        <nav className="ml-2 hidden items-center gap-0.5 lg:flex" aria-label="Primary">
          {NAV.map((item) =>
            item.panel ? (
              <NavDropdown key={item.label} label={item.label} panel={item.panel} />
            ) : (
              <Link
                key={item.label}
                href={item.href ?? '#'}
                className="rounded-md px-2.5 py-1.5 text-sm tracking-wide text-sic-muted transition-colors hover:text-sic-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sic-primary/40"
              >
                {item.label}
              </Link>
            ),
          )}
        </nav>

        <div className="ml-auto hidden items-center gap-2 sm:flex">
          {!loading && user ? (
            <>
              <span className="max-w-[160px] truncate font-mono text-[11px] text-sic-muted">
                {user.email}
              </span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="rounded-md tracking-wide text-sic-muted"
                onClick={() => void onLogout()}
              >
                Log out
              </Button>
              <Link href="/app">
                <Button size="sm" className="rounded-md tracking-wide">
                  Launch Specko AI _{'>'}
                </Button>
              </Link>
            </>
          ) : (
            <>
              <Link href="/login">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="rounded-md tracking-wide text-sic-muted"
                >
                  Log in
                </Button>
              </Link>
              <Link href="/signup">
                <Button size="sm" className="rounded-md tracking-wide">
                  Launch Specko _{'>'}
                </Button>
              </Link>
            </>
          )}
        </div>

        <button
          type="button"
          className="ml-auto inline-flex h-9 w-9 items-center justify-center border border-sic-border text-sic-foreground lg:hidden sm:ml-2"
          aria-label={mobileOpen ? 'Close menu' : 'Open menu'}
          aria-expanded={mobileOpen}
          onClick={() => setMobileOpen((value) => !value)}
        >
          <span className="font-mono text-sm">{mobileOpen ? '✕' : '☰'}</span>
        </button>
      </div>

      {mobileOpen ? (
        <div className="border-t border-sic-border bg-sic-surface/95 lg:hidden">
          <nav className="mx-auto flex max-w-[1400px] flex-col gap-1 px-4 py-4 sm:px-6" aria-label="Mobile">
            <Link
              href="/learn"
              className="mb-2 px-2 font-display text-base font-bold tracking-[0.12em] text-sic-primary uppercase"
              onClick={() => setMobileOpen(false)}
            >
              Learn about SIC
            </Link>
            {NAV.map((item) => (
              <div key={item.label} className="border-b border-sic-border/60 py-2 last:border-b-0">
                {item.panel ? (
                  <>
                    <p className="px-2 font-mono text-[10px] tracking-[0.18em] text-sic-muted uppercase">
                      {item.label}
                    </p>
                    <div className="mt-1 flex flex-col">
                      {item.panel.links.map((sub) =>
                        sub.soon ? (
                          <div
                            key={sub.label}
                            className="flex items-center justify-between gap-2 rounded-md px-2 py-2.5 text-sm text-sic-foreground"
                          >
                            <span>{sub.label}</span>
                            <span className="border border-sic-primary/40 bg-sic-primary-muted px-1.5 py-0.5 font-mono text-[9px] tracking-[0.14em] text-sic-primary uppercase">
                              Coming soon
                            </span>
                          </div>
                        ) : (
                          <Link
                            key={sub.label}
                            href={sub.href}
                            className={cn(
                              'rounded-md px-2 py-2.5 hover:bg-sic-primary-muted',
                              item.label === 'Product'
                                ? 'font-display text-base font-semibold tracking-wide text-sic-foreground'
                                : 'text-sm text-sic-foreground',
                            )}
                            onClick={() => setMobileOpen(false)}
                          >
                            {sub.label}
                          </Link>
                        ),
                      )}
                    </div>
                  </>
                ) : (
                  <Link
                    href={item.href ?? '#'}
                    className="block rounded-md px-2 py-2 text-sm text-sic-foreground hover:bg-sic-primary-muted"
                    onClick={() => setMobileOpen(false)}
                  >
                    {item.label}
                  </Link>
                )}
              </div>
            ))}
            <div className="mt-3 flex flex-col gap-2 sm:hidden">
              {!loading && user ? (
                <>
                  <p className="px-2 font-mono text-[11px] text-sic-muted">{user.email}</p>
                  <Button
                    type="button"
                    variant="secondary"
                    className="w-full rounded-md"
                    onClick={() => {
                      setMobileOpen(false);
                      void onLogout();
                    }}
                  >
                    Log out
                  </Button>
                  <Link href="/app" onClick={() => setMobileOpen(false)}>
                    <Button className="w-full rounded-md">
                      Launch Specko _{'>'}
                    </Button>
                  </Link>
                </>
              ) : (
                <>
                  <Link href="/login" onClick={() => setMobileOpen(false)}>
                    <Button variant="secondary" className="w-full rounded-md">
                      Log in
                    </Button>
                  </Link>
                  <Link href="/signup" onClick={() => setMobileOpen(false)}>
                    <Button className="w-full rounded-md">
                      Launch Specko _{'>'}
                    </Button>
                  </Link>
                </>
              )}
            </div>
          </nav>
        </div>
      ) : null}
    </header>
  );
}
