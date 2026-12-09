'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { LogOut } from 'lucide-react';

import { cn } from '@sic-ai/ui';

import { useAuth } from '@/components/auth/AuthProvider';
import { ADMIN_NAV, isNavActive } from '@/components/layout/nav';

export function AdminShell({
  title,
  children,
}: {
  title?: string;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, logout } = useAuth();

  return (
    <div className="flex h-dvh overflow-hidden bg-sic-background text-sic-foreground">
      <aside className="hidden w-56 shrink-0 flex-col border-r border-sic-border bg-sic-surface/40 lg:flex">
        <div className="border-b border-sic-border px-4 py-4">
          <div className="flex items-center gap-2.5">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand/logo-on-dark.png" alt="" width={22} height={22} className="shrink-0 rounded-sm" />
            <div>
              <p className="font-mono text-[10px] tracking-[0.2em] text-sic-primary uppercase">
                Operations
              </p>
              <p className="mt-0.5 font-display text-lg tracking-wide">Specko AI Admin</p>
            </div>
          </div>
        </div>
        <nav className="flex-1 space-y-0.5 overflow-y-auto p-2">
          {ADMIN_NAV.map((item) => {
            const Icon = item.icon;
            const active = isNavActive(pathname, item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  'flex items-center gap-2.5 px-3 py-2 text-sm transition-colors',
                  active
                    ? 'bg-sic-primary-muted text-sic-primary'
                    : 'text-sic-muted hover:bg-sic-surface-elevated hover:text-sic-foreground',
                )}
              >
                <Icon className="h-4 w-4" strokeWidth={1.7} />
                {item.label}
              </Link>
            );
          })}
        </nav>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-between gap-3 border-b border-sic-border px-4 py-3 sm:px-6">
          <div>
            <p className="font-mono text-[10px] tracking-[0.18em] text-sic-muted uppercase">
              Admin console
            </p>
            <h1 className="font-display text-lg tracking-wide text-sic-foreground">
              {title ?? 'Dashboard'}
            </h1>
          </div>
          <div className="flex items-center gap-3">
            <div className="hidden text-right sm:block">
              <p className="text-xs text-sic-foreground">{user?.email}</p>
              <p className="font-mono text-[10px] text-sic-muted uppercase">
                {user?.adminTier ?? 'ADMIN'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                void logout().then(() => router.replace('/login'));
              }}
              className="inline-flex h-9 items-center gap-2 border border-sic-border px-3 text-xs text-sic-muted hover:text-sic-foreground"
            >
              <LogOut className="h-3.5 w-3.5" />
              Log out
            </button>
          </div>
        </header>

        <div className="flex gap-1 overflow-x-auto border-b border-sic-border px-2 py-1 lg:hidden">
          {ADMIN_NAV.map((item) => {
            const active = isNavActive(pathname, item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  'shrink-0 px-2.5 py-1.5 font-mono text-[10px] tracking-wider uppercase',
                  active ? 'text-sic-primary' : 'text-sic-muted',
                )}
              >
                {item.label}
              </Link>
            );
          })}
        </div>

        <main className="min-h-0 flex-1 overflow-y-auto px-4 py-6 sm:px-6">{children}</main>
      </div>
    </div>
  );
}
