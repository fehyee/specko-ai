'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Bell, ChevronDown, CircleHelp, Search, User } from 'lucide-react';

import { cn } from '@sic-ai/ui';

import { useUpgradePro } from '@/components/billing/LaunchProModal';
import { useAuth } from '@/components/auth/AuthProvider';
import { BrandMark } from '@/components/brand/Logo';
import { LiveActivityTicker } from '@/components/layout/LiveActivityTicker';
import { SearchFieldActions } from '@/components/ui/SearchFieldActions';
import { useUnreadAlertCount } from '@/lib/use-unread-alerts';

function displayName(user: { username?: string | null; email: string } | null) {
  if (!user) return 'Investigator';
  if (user.username?.trim()) return user.username.trim();
  const local = user.email.split('@')[0] ?? user.email;
  return local;
}

export function ConsoleTopBar() {
  const { user } = useAuth();
  const { openUpgrade } = useUpgradePro();
  const pathname = usePathname();
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [profileOpen, setProfileOpen] = useState(false);
  const { data: unread = 0 } = useUnreadAlertCount(Boolean(user));

  const isHome = pathname === '/app';

  const isMac = useMemo(() => {
    if (typeof navigator === 'undefined') return false;
    return /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent);
  }, []);

  const name = displayName(user);

  const focusSearch = useCallback(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, []);

  useEffect(() => {
    if (!isHome) return;
    const onKeyDown = (event: KeyboardEvent) => {
      const meta = event.metaKey || event.ctrlKey;
      if (meta && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        focusSearch();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isHome, focusSearch]);

  // Mobile/PWA: never leave "Try SIC" focused on launch (opens the soft keyboard).
  useEffect(() => {
    if (!isHome) return;
    const coarse =
      typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches;
    if (!coarse) return;

    let armed = true;
    let userIntent = false;
    const form = inputRef.current?.closest('form');
    const markIntent = () => {
      userIntent = true;
    };
    form?.addEventListener('pointerdown', markIntent);
    form?.addEventListener('touchstart', markIntent, { passive: true });

    const rejectAutofocus = () => {
      if (!armed || userIntent) return;
      if (document.activeElement === inputRef.current) {
        inputRef.current?.blur();
      }
    };
    const onFocus = () => {
      if (!userIntent) {
        requestAnimationFrame(rejectAutofocus);
      }
    };
    const input = inputRef.current;
    input?.addEventListener('focus', onFocus);
    const t1 = window.setTimeout(rejectAutofocus, 0);
    const t2 = window.setTimeout(rejectAutofocus, 500);
    const t3 = window.setTimeout(rejectAutofocus, 1200);
    const disarm = window.setTimeout(() => {
      armed = false;
    }, 2500);

    return () => {
      form?.removeEventListener('pointerdown', markIntent);
      form?.removeEventListener('touchstart', markIntent);
      input?.removeEventListener('focus', onFocus);
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
      window.clearTimeout(disarm);
    };
  }, [isHome]);

  useEffect(() => {
    if (!profileOpen) return;
    const onPointer = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest('[data-profile-menu]')) return;
      setProfileOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setProfileOpen(false);
    };
    document.addEventListener('mousedown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [profileOpen]);

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) {
      focusSearch();
      return;
    }
    setQuery('');
    router.push(`/app/ask?q=${encodeURIComponent(trimmed)}`);
  }

  return (
    <header className="sticky top-0 z-30 border-b border-sic-border bg-sic-background/90 pt-[env(safe-area-inset-top)] backdrop-blur-md">
      <div className="flex h-14 items-center gap-3 px-4 sm:px-6">
        <div className="flex shrink-0 items-center lg:hidden">
          <BrandMark size={22} showWordmark={false} />
        </div>

        {!isHome ? (
          <LiveActivityTicker embedded />
        ) : (
          <form onSubmit={onSubmit} className="min-w-0 flex-1" data-tour="search">
            <label className="sr-only" htmlFor="console-ask">
              Ask Specko AI
            </label>
            <div
              className={cn(
                'flex h-10 items-center gap-2 border border-sic-border bg-sic-surface/70 px-2.5 transition-colors',
                'focus-within:border-sic-primary/50 focus-within:bg-sic-surface',
                'sic-placeholder-vibrate',
                query && 'has-value',
              )}
            >
              <Search className="h-4 w-4 shrink-0 text-sic-muted" strokeWidth={1.7} aria-hidden />
              <input
                ref={inputRef}
                id="console-ask"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Try SIC"
                className="min-w-0 flex-1 bg-transparent text-sm text-sic-foreground outline-none placeholder:text-sic-muted/70"
                autoComplete="off"
                spellCheck={false}
              />
              <SearchFieldActions value={query} onValueChange={setQuery} inputRef={inputRef} />
              <kbd className="hidden shrink-0 border border-sic-border bg-sic-background/80 px-1.5 py-0.5 font-mono text-[10px] tracking-wide text-sic-muted sm:inline">
                {isMac ? '⌘' : 'Ctrl'} K
              </kbd>
              <button
                type="submit"
                className={cn(
                  'sic-btn-noise inline-flex h-7 w-7 shrink-0 items-center justify-center bg-sic-primary text-sic-background',
                  'transition-colors hover:bg-sic-primary/90',
                  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sic-primary/60',
                )}
                aria-label="Ask Specko AI"
              >
                <span className="relative z-[1]">
                  <ArrowRight className="h-3.5 w-3.5" />
                </span>
              </button>
            </div>
          </form>
        )}

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <Link
            href="/app/alerts"
            className={cn(
              'relative inline-flex h-9 w-9 items-center justify-center border border-transparent text-sic-muted transition-colors',
              'hover:border-sic-border hover:bg-sic-surface hover:text-sic-foreground',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sic-primary/50',
              pathname === '/app/alerts' && 'border-sic-border bg-sic-surface text-sic-foreground',
            )}
            aria-label={unread > 0 ? `SIC Alerts, ${unread} unread` : 'SIC Alerts'}
            title="SIC Alerts"
          >
            <Bell className="h-4 w-4" strokeWidth={1.7} />
            {unread > 0 ? (
              <span className="absolute top-1 right-1 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-sic-primary px-1 font-mono text-[9px] font-semibold text-sic-background">
                {unread > 99 ? '99+' : unread}
              </span>
            ) : null}
          </Link>

          <Link
            href="/learn"
            className={cn(
              'hidden h-9 w-9 items-center justify-center border border-transparent text-sic-muted transition-colors sm:inline-flex',
              'hover:border-sic-border hover:bg-sic-surface hover:text-sic-foreground',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sic-primary/50',
            )}
            aria-label="Specko AI"
          >
            <CircleHelp className="h-4 w-4" strokeWidth={1.7} />
          </Link>

          <div className="relative" data-profile-menu data-tour="account">
            <button
              type="button"
              onClick={() => setProfileOpen((value) => !value)}
              className={cn(
                'inline-flex max-w-[200px] items-center gap-2 border border-sic-border bg-sic-surface/60 py-1 pr-2 pl-1',
                'text-left transition-colors hover:border-sic-border-strong hover:bg-sic-surface-elevated',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sic-primary/50',
              )}
              aria-expanded={profileOpen}
              aria-haspopup="menu"
            >
              <span className="inline-flex h-7 w-7 items-center justify-center border border-sic-border bg-sic-background text-sic-muted">
                <User className="h-4 w-4" strokeWidth={1.7} aria-hidden />
              </span>
              <span className="hidden min-w-0 sm:block">
                <span className="block truncate text-xs font-medium tracking-wide text-sic-foreground">
                  {name}
                </span>
                <span className="block font-mono text-[10px] tracking-wider text-sic-muted uppercase">
                  {user?.role ?? 'user'}
                </span>
              </span>
              <ChevronDown className="hidden h-3.5 w-3.5 text-sic-muted sm:block" strokeWidth={1.7} />
            </button>

            {profileOpen ? (
              <div
                role="menu"
                className="absolute right-0 mt-2 w-[min(calc(100vw-1.5rem),20rem)] border border-sic-border bg-sic-surface py-1 shadow-[0_16px_48px_rgba(0,0,0,0.45)] sm:w-[min(100vw-2rem,15rem)]"
              >
                <div className="border-b border-sic-border px-3 py-2">
                  <p className="truncate text-xs text-sic-foreground">{name}</p>
                  <p className="truncate font-mono text-[10px] text-sic-muted">{user?.email}</p>
                </div>

                <div className="flex items-center justify-between gap-2 px-3 py-2 text-sm text-sic-foreground">
                  <span>API</span>
                  <span className="border border-sic-primary/40 bg-sic-primary-muted px-1.5 py-0.5 font-mono text-[10px] tracking-[0.14em] text-sic-primary uppercase">
                    Coming soon
                  </span>
                </div>
                <Link
                  href="/learn"
                  role="menuitem"
                  className="block px-3 py-2 text-sm text-sic-muted hover:bg-sic-surface-elevated hover:text-sic-foreground"
                  onClick={() => setProfileOpen(false)}
                >
                  Learn about SIC
                </Link>
                <button
                  type="button"
                  role="menuitem"
                  className="block w-full px-3 py-2 text-left text-sm text-sic-muted hover:bg-sic-surface-elevated hover:text-sic-foreground"
                  onClick={() => {
                    setProfileOpen(false);
                    openUpgrade();
                  }}
                >
                  Upgrade to Pro
                </button>
                <Link
                  href="/app/settings"
                  role="menuitem"
                  className="block px-3 py-2 text-sm text-sic-muted hover:bg-sic-surface-elevated hover:text-sic-foreground"
                  onClick={() => setProfileOpen(false)}
                >
                  Settings
                </Link>
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </header>
  );
}
