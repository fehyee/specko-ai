'use client';

import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowRight, ChevronRight, LogOut, Menu, PanelLeftClose, PanelLeftOpen, X } from 'lucide-react';

import { Button, cn } from '@sic-ai/ui';

import { useUpgradePro } from '@/components/billing/LaunchProModal';
import { useAuth } from '@/components/auth/AuthProvider';
import { BrandMark, Logo } from '@/components/brand/Logo';
import {
  APP_NAV_BLOCKS,
  MOBILE_NAV,
  Sparkles,
  filterNavBlocks,
  filterNavByFlags,
  isNavActive,
  navItemName,
  type AppNavBlock,
  type AppNavItem,
  type AppNavSection,
} from '@/components/layout/nav-config';
import { useSidebar } from '@/components/layout/SidebarContext';
import { useToast } from '@/components/ui/toast';
import { useUnreadAlertCount } from '@/lib/use-unread-alerts';
import { useFeatureFlags } from '@/lib/use-feature-flags';

/** Menu / sidebar icons — larger + heavier than default lucide. */
const NAV_ICON_CLASS = 'h-5 w-5 shrink-0';
const NAV_ICON_STROKE = 2.35;
/** Mobile bottom tabs + More sheet — a step larger than desktop sidebar. */
const MOBILE_NAV_ICON_CLASS = 'h-6 w-6 shrink-0';
const MOBILE_NAV_ICON_STROKE = 2.5;
/** Bottom-bar overflow menu. Hidden until the extra pages are ready for mobile. */
const SHOW_MOBILE_MORE = false;

function LogoutConfirmModal({
  open,
  busy,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const titleId = useId();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busy) onCancel();
    };
    document.addEventListener('keydown', onKeyDown);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = prev;
    };
  }, [open, busy, onCancel]);

  if (!open || !mounted) return null;

  return createPortal(
    <div className="fixed inset-0 z-[200] flex items-center justify-center p-4" role="presentation">
      <button
        type="button"
        className="absolute inset-0 bg-sic-background/80 backdrop-blur-sm"
        aria-label="Close dialog"
        disabled={busy}
        onClick={onCancel}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="relative w-full max-w-sm border border-sic-border bg-sic-surface p-5 shadow-[0_24px_80px_rgba(0,0,0,0.55)]"
      >
        <p className="font-mono text-[10px] tracking-[0.2em] text-sic-danger uppercase">Session</p>
        <h2 id={titleId} className="mt-2 font-display text-lg tracking-wide text-sic-foreground">
          Log out?
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-sic-muted">
          You’ll need to sign in again to access the investigation console.
        </p>
        <div className="mt-5 flex items-center justify-end gap-2">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            className="rounded-md"
            disabled={busy}
            autoFocus
            onClick={onCancel}
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="danger"
            size="sm"
            className="rounded-md"
            disabled={busy}
            onClick={onConfirm}
          >
            {busy ? 'Logging out…' : 'Log out'}
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

function SidebarLogout({ collapsed }: { collapsed: boolean }) {
  const { logout } = useAuth();
  const router = useRouter();
  const { push: toast } = useToast();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const onCancel = useCallback(() => {
    if (busy) return;
    setOpen(false);
  }, [busy]);

  async function onConfirm() {
    setBusy(true);
    try {
      await logout();
      toast({
        tone: 'info',
        eyebrow: 'Session',
        title: 'Signed out',
        description: 'Your investigation console session has ended.',
      });
      router.replace('/login');
    } finally {
      setBusy(false);
      setOpen(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        title="Log out"
        className={cn(
          'flex w-full items-center border border-sic-danger/25 bg-sic-danger/5 text-left transition-colors',
          'hover:border-sic-danger/45 hover:bg-sic-danger/10',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sic-danger/50',
          collapsed ? 'justify-center px-2 py-2.5' : 'gap-2.5 px-3 py-2.5',
        )}
      >
        <LogOut className="h-4 w-4 shrink-0 text-sic-danger" strokeWidth={1.75} aria-hidden />
        {!collapsed ? (
          <div className="min-w-0">
            <p className="text-xs font-medium tracking-wide text-sic-danger">Logout</p>
            <p className="font-mono text-[10px] tracking-wide text-sic-danger/70">End session</p>
          </div>
        ) : (
          <span className="sr-only">Logout</span>
        )}
      </button>

      <LogoutConfirmModal open={open} busy={busy} onCancel={onCancel} onConfirm={() => void onConfirm()} />
    </>
  );
}

function withAlertBadge(blocks: AppNavBlock[], unread: number): AppNavBlock[] {
  if (unread <= 0) return blocks;
  return blocks.map((block) => {
    if (block.kind === 'item') {
      return block.item.href === '/app/alerts'
        ? { kind: 'item', item: { ...block.item, badge: unread } }
        : block;
    }
    return {
      kind: 'section',
      section: {
        ...block.section,
        items: block.section.items.map((item) =>
          item.href === '/app/alerts' ? { ...item, badge: unread } : item,
        ),
      },
    };
  });
}

function tourAnchorForHref(href: string): string | undefined {
  switch (href) {
    case '/app/ask':
      return 'nav-ask';
    case '/app/graph':
      return 'nav-graph';
    case '/app/investigations':
      return 'nav-investigate';
    case '/app/portfolio':
      return 'nav-portfolio';
    case '/app/portfolio?mode=swap':
      return 'nav-portfolio-swap';
    case '/app/portfolio?mode=auto':
      return 'nav-portfolio-auto';
    case '/app/social?mode=screener':
      return 'nav-screener';
    case '/app/social?mode=wallets':
      return 'nav-wallets';
    case '/app/alerts':
      return 'nav-alerts';
    case '/app/watchlists':
      return 'nav-watchlists';
    case '/app/settings#report-problem':
      return 'nav-report';
    case '/app/settings':
      return 'nav-settings';
    default:
      return undefined;
  }
}

function AppNavLink({
  item,
  pathname,
  search,
  collapsed,
  nested,
}: {
  item: AppNavItem;
  pathname: string;
  search: string;
  collapsed: boolean;
  nested?: boolean;
}) {
  const active = isNavActive(pathname, item.href, search);
  const Icon = item.icon;
  const name = navItemName(item);
  const tourAnchor = tourAnchorForHref(item.href);
  return (
    <Link
      href={item.href}
      title={name}
      aria-label={name}
      data-tour={tourAnchor}
      className={cn(
        'group relative flex items-center rounded-md text-sm transition-colors',
        collapsed ? 'justify-center px-2 py-2.5' : nested ? 'gap-2.5 py-2.5 pr-2.5 pl-8' : 'gap-2.5 px-2.5 py-3',
        active
          ? 'bg-sic-primary-muted text-sic-foreground shadow-[inset_0_0_0_1px_rgba(124,255,178,0.22)]'
          : 'text-sic-muted hover:bg-sic-surface-elevated hover:text-sic-foreground',
      )}
    >
      {active ? (
        <span
          aria-hidden
          className="absolute inset-y-2 left-1 w-1 rounded-full bg-sic-primary"
        />
      ) : null}
      <Icon
        className={cn(
          NAV_ICON_CLASS,
          'transition-colors',
          active ? 'text-sic-primary' : 'text-sic-muted group-hover:text-sic-foreground',
        )}
        strokeWidth={NAV_ICON_STROKE}
      />
      {!collapsed ? (
        <>
          <span className="min-w-0 flex-1 truncate tracking-wide">{item.label}</span>
          {item.badge != null ? (
            <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-sic-primary px-1.5 font-mono text-[10px] font-semibold text-sic-background">
              {item.badge > 99 ? '99+' : item.badge}
            </span>
          ) : null}
        </>
      ) : item.badge != null ? (
        <span className="absolute top-1 right-1 h-1.5 w-1.5 rounded-full bg-sic-primary" />
      ) : null}
    </Link>
  );
}

function NavSectionGroup({
  section,
  pathname,
  search,
  collapsed,
  open,
  onToggle,
}: {
  section: AppNavSection;
  pathname: string;
  search: string;
  collapsed: boolean;
  open: boolean;
  onToggle: () => void;
}) {
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const [mounted, setMounted] = useState(false);
  const [flyoutPos, setFlyoutPos] = useState({ top: 0, left: 0 });
  const sectionActive = section.items.some((item) => isNavActive(pathname, item.href, search));
  const Icon = section.icon;
  const showParentActive = sectionActive && (!open || collapsed);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!collapsed || !open) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') onToggle();
    }
    function onPointer(event: PointerEvent) {
      const target = event.target as Node | null;
      if (triggerRef.current?.contains(target)) return;
      if (target instanceof Element && target.closest('[data-nav-section-flyout]')) return;
      onToggle();
    }
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerdown', onPointer);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointerdown', onPointer);
    };
  }, [collapsed, open, onToggle]);

  function placeFlyout() {
    const rect = triggerRef.current?.getBoundingClientRect();
    if (!rect) return;
    setFlyoutPos({ top: rect.top, left: rect.right + 8 });
  }

  return (
    <div className="flex flex-col gap-1">
      <button
        ref={triggerRef}
        type="button"
        title={section.label}
        aria-label={section.label}
        aria-expanded={open}
        onClick={() => {
          if (collapsed) placeFlyout();
          onToggle();
        }}
        className={cn(
          'group relative flex items-center rounded-md text-sm transition-colors',
          collapsed ? 'justify-center px-2 py-2.5' : 'gap-2.5 px-2.5 py-3',
          showParentActive
            ? 'bg-sic-primary-muted text-sic-foreground shadow-[inset_0_0_0_1px_rgba(124,255,178,0.22)]'
            : 'text-sic-muted hover:bg-sic-surface-elevated hover:text-sic-foreground',
        )}
      >
        {showParentActive ? (
          <span
            aria-hidden
            className="absolute inset-y-2 left-1 w-1 rounded-full bg-sic-primary"
          />
        ) : null}
        <Icon
          className={cn(
            NAV_ICON_CLASS,
            'transition-colors',
            showParentActive ? 'text-sic-primary' : 'text-sic-muted group-hover:text-sic-foreground',
          )}
          strokeWidth={NAV_ICON_STROKE}
        />
        {!collapsed ? (
          <>
            <span className="min-w-0 flex-1 truncate text-left tracking-wide">{section.label}</span>
            <ChevronRight
              className={cn('h-4 w-4 shrink-0 transition-transform', open && 'rotate-90')}
              strokeWidth={2.1}
            />
          </>
        ) : null}
      </button>
      {!collapsed && open
        ? section.items.map((item) => (
            <AppNavLink
              key={item.href}
              item={item}
              pathname={pathname}
              search={search}
              collapsed={false}
              nested
            />
          ))
        : null}
      {collapsed && open && mounted
        ? createPortal(
            <div
              data-nav-section-flyout
              className="fixed z-[240] min-w-[180px] rounded-lg border border-sic-border bg-sic-surface py-1 shadow-[0_16px_48px_rgba(11,15,14,0.65)]"
              style={{ top: flyoutPos.top, left: flyoutPos.left }}
            >
              <p className="px-3 pt-1 pb-1 font-mono text-[10px] tracking-[0.16em] text-sic-muted uppercase">
                {section.label}
              </p>
              {section.items.map((item) => {
                const active = isNavActive(pathname, item.href, search);
                const ItemIcon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-label={navItemName(item)}
                    className={cn(
                      'flex items-center gap-2.5 px-3 py-2 text-sm',
                      active
                        ? 'bg-sic-primary-muted text-sic-foreground'
                        : 'text-sic-muted hover:bg-sic-surface-elevated hover:text-sic-foreground',
                    )}
                    onClick={onToggle}
                  >
                    <ItemIcon
                      className={cn(
                        NAV_ICON_CLASS,
                        active ? 'text-sic-primary' : 'text-sic-muted',
                      )}
                      strokeWidth={NAV_ICON_STROKE}
                    />
                    <span className="tracking-wide">{item.label}</span>
                  </Link>
                );
              })}
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}

export function Sidebar() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const search = searchParams.toString();
  const { openUpgrade } = useUpgradePro();
  const { collapsed, toggle } = useSidebar();
  const { data: unread = 0 } = useUnreadAlertCount();
  const { data: featureKeys } = useFeatureFlags();
  const nav = withAlertBadge(filterNavBlocks(APP_NAV_BLOCKS, featureKeys), unread).filter(
    (block) => block.kind !== 'item' || block.item.sidebar !== false,
  );
  const [openIds, setOpenIds] = useState<Set<string>>(() => new Set(['portfolio']));

  useEffect(() => {
    if (collapsed) {
      setOpenIds(new Set());
      return;
    }
    const blocks = filterNavBlocks(APP_NAV_BLOCKS, featureKeys);
    const activeIds = blocks
      .filter(
        (block): block is Extract<AppNavBlock, { kind: 'section' }> =>
          block.kind === 'section' &&
          block.section.items.some((item) => isNavActive(pathname, item.href, search)),
      )
      .map((block) => block.section.id);
    if (!activeIds.length) return;
    // Keep already-open sections; also open any section that matches the current route.
    setOpenIds((current) => {
      const next = new Set(current);
      for (const id of activeIds) next.add(id);
      return next;
    });
  }, [pathname, search, collapsed, featureKeys]);

  const toggleSection = useCallback((id: string) => {
    setOpenIds((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  return (
    <aside
      className={cn(
        'sticky top-0 hidden h-dvh shrink-0 flex-col border-r border-sic-border/80 bg-sic-surface/95 pt-[env(safe-area-inset-top)] backdrop-blur-md transition-[width] duration-200 lg:flex',
        collapsed ? 'w-[4.25rem]' : 'w-64',
      )}
    >
      <div
        className={cn(
          'flex h-16 items-center border-b border-sic-border/70',
          collapsed ? 'justify-center px-2' : 'justify-between gap-2 px-3',
        )}
      >
        <Link
          href="/app"
          className="min-w-0 outline-none focus-visible:ring-2 focus-visible:ring-sic-primary/50"
          title="Specko AI"
        >
          {collapsed ? <Logo size={40} variant="badge" /> : <BrandMark size={38} />}
        </Link>
        {!collapsed ? (
          <button
            type="button"
            onClick={toggle}
            className={cn(
              'inline-flex h-8 w-8 shrink-0 items-center justify-center text-sic-muted transition-colors',
              'hover:bg-sic-surface-elevated hover:text-sic-foreground',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sic-primary/50',
            )}
            aria-label="Collapse sidebar"
            title="Collapse sidebar"
          >
            <PanelLeftClose className="h-4 w-4" strokeWidth={1.7} />
          </button>
        ) : null}
      </div>

      {collapsed ? (
        <div className="flex justify-center border-b border-sic-border py-2">
          <button
            type="button"
            onClick={toggle}
            className={cn(
              'inline-flex h-8 w-8 items-center justify-center text-sic-muted transition-colors',
              'hover:bg-sic-surface-elevated hover:text-sic-foreground',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sic-primary/50',
            )}
            aria-label="Expand sidebar"
            title="Expand sidebar"
          >
            <PanelLeftOpen className="h-4 w-4" strokeWidth={1.7} />
          </button>
        </div>
      ) : null}

      <nav className="flex flex-1 flex-col gap-1.5 overflow-y-auto px-2 py-4" aria-label="App">
        {nav.map((block) => {
          if (block.kind === 'item') {
            return (
              <AppNavLink
                key={block.item.href}
                item={block.item}
                pathname={pathname}
                search={search}
                collapsed={collapsed}
              />
            );
          }
          return (
            <NavSectionGroup
              key={block.section.id}
              section={block.section}
              pathname={pathname}
              search={search}
              collapsed={collapsed}
              open={openIds.has(block.section.id)}
              onToggle={() => toggleSection(block.section.id)}
            />
          );
        })}
      </nav>

      <div className={cn('mt-auto space-y-3 border-t border-sic-border', collapsed ? 'p-2' : 'p-3')}>
        {!collapsed ? (
          <div data-tour="upgrade" className="border border-sic-border bg-sic-surface-elevated/70 p-3">
            <div className="flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center border border-sic-primary/30 bg-sic-primary-muted text-sic-primary">
                <Sparkles className="h-3.5 w-3.5" strokeWidth={1.75} />
              </span>
              <p className="font-display text-sm tracking-wide text-sic-foreground">Upgrade to Pro</p>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-sic-muted">
              Unlock advanced features, deeper history, and priority support.
            </p>
            <button
              type="button"
              onClick={openUpgrade}
              className={cn(
                'sic-btn-noise mt-3 inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-md',
                'bg-sic-primary text-sm font-medium text-sic-background transition-colors hover:bg-sic-primary/90',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sic-primary/60',
              )}
            >
              <span className="relative z-[1] inline-flex items-center gap-1.5">
                Upgrade Now
                <ArrowRight className="h-3.5 w-3.5" />
              </span>
            </button>
          </div>
        ) : (
          <button
            type="button"
            data-tour="upgrade"
            onClick={openUpgrade}
            title="Upgrade to Pro"
            className={cn(
              'flex h-10 w-full items-center justify-center border border-sic-primary/30 bg-sic-primary-muted text-sic-primary',
              'hover:border-sic-primary/50',
            )}
          >
            <Sparkles className="h-4 w-4" strokeWidth={1.75} />
            <span className="sr-only">Upgrade to Pro</span>
          </button>
        )}

        <SidebarLogout collapsed={collapsed} />
      </div>
    </aside>
  );
}

type MoreChunk =
  | { kind: 'links'; items: AppNavItem[] }
  | { kind: 'section'; section: AppNavSection };

function chunkMoreNav(blocks: AppNavBlock[]): MoreChunk[] {
  const chunks: MoreChunk[] = [];
  for (const block of blocks) {
    if (block.kind === 'section') {
      chunks.push({ kind: 'section', section: block.section });
      continue;
    }
    const last = chunks[chunks.length - 1];
    if (last?.kind === 'links') last.items.push(block.item);
    else chunks.push({ kind: 'links', items: [block.item] });
  }
  return chunks;
}

function SectionDisclosure({
  section,
  pathname,
  search,
  open,
  onToggle,
}: {
  section: AppNavSection;
  pathname: string;
  search: string;
  open: boolean;
  onToggle: () => void;
}) {
  const active = section.items.some((item) => isNavActive(pathname, item.href, search));
  const Icon = section.icon;
  return (
    <div className="bg-sic-surface">
      <button
        type="button"
        aria-expanded={open}
        onClick={onToggle}
        className={cn(
          'flex w-full items-center gap-3 px-4 py-3.5 text-left text-sm',
          active
            ? 'bg-sic-primary-muted text-sic-foreground'
            : 'text-sic-muted hover:bg-sic-surface-elevated hover:text-sic-foreground',
        )}
      >
        <Icon className={MOBILE_NAV_ICON_CLASS} strokeWidth={MOBILE_NAV_ICON_STROKE} />
        <span className="min-w-0 flex-1 tracking-wide">{section.label}</span>
        <ChevronRight
          className={cn('h-5 w-5 shrink-0 transition-transform', open && 'rotate-90')}
          strokeWidth={2.25}
        />
      </button>
      {open ? (
        <div className="grid grid-cols-2 gap-px bg-sic-border">
          {section.items.map((item, index) => (
            <MoreNavLink
              key={item.href}
              item={item}
              pathname={pathname}
              search={search}
              wide={index === section.items.length - 1 && section.items.length % 2 === 1}
            />
          ))}
        </div>
      ) : null}
    </div>
  );
}

function MoreNavLink({
  item,
  pathname,
  search,
  wide,
}: {
  item: AppNavItem;
  pathname: string;
  search: string;
  wide?: boolean;
}) {
  const active = isNavActive(pathname, item.href, search);
  const Icon = item.icon;
  return (
    <Link
      href={item.href}
      aria-label={navItemName(item)}
      className={cn(
        'flex items-center gap-3 bg-sic-surface px-4 py-3.5 text-sm transition-colors',
        wide && 'col-span-2',
        active
          ? 'bg-sic-primary-muted text-sic-foreground'
          : 'text-sic-muted hover:bg-sic-surface-elevated hover:text-sic-foreground',
      )}
    >
      <Icon
        className={cn(MOBILE_NAV_ICON_CLASS, active ? 'text-sic-primary' : 'text-sic-muted')}
        strokeWidth={MOBILE_NAV_ICON_STROKE}
      />
      <span className="tracking-wide">{item.label}</span>
      {item.badge != null ? (
        <span className="ml-auto inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-sic-primary px-1.5 font-mono text-[10px] font-semibold text-sic-background">
          {item.badge > 99 ? '99+' : item.badge}
        </span>
      ) : null}
    </Link>
  );
}

export function MobileNav() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const search = searchParams.toString();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [openSectionIds, setOpenSectionIds] = useState<Set<string>>(() => new Set());
  const { data: unread = 0 } = useUnreadAlertCount();
  const { data: featureKeys } = useFeatureFlags();

  // Close drawer on route change
  useEffect(() => {
    setDrawerOpen(false);
  }, [pathname, search]);

  // Lock body scroll when drawer open
  useEffect(() => {
    if (drawerOpen) {
      const prev = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      return () => { document.body.style.overflow = prev; };
    }
  }, [drawerOpen]);

  const nav = filterNavByFlags(MOBILE_NAV, featureKeys).map((item) =>
    item.href === '/app/alerts' ? { ...item, badge: unread > 0 ? unread : undefined } : item,
  );

  const moreNav = chunkMoreNav(
    withAlertBadge(filterNavBlocks(APP_NAV_BLOCKS, featureKeys), unread).flatMap(
      (block): AppNavBlock[] => {
        if (block.kind === 'item') return block.item.mobile ? [] : [block];
        return [block];
      },
    ),
  );

  return (
    <>
      {/* Bottom tab bar */}
      <nav
        className="shrink-0 border-t border-sic-border bg-sic-surface/95 backdrop-blur-md lg:hidden"
        aria-label="Mobile"
      >
        <ul className="mx-auto flex max-w-lg items-stretch justify-around gap-0 px-0.5 pb-[env(safe-area-inset-bottom)]">
          {nav.map((item) => {
            const active =
              isNavActive(pathname, item.href, search) ||
              (item.href === '/app/ask' &&
                (pathname === '/app/investigations' || pathname.startsWith('/app/investigations/'))) ||
              (item.href === '/app/portfolio' && pathname.startsWith('/app/portfolio'));
            const Icon = item.icon;
            const tabLabel = item.mobileLabel ?? item.label;
            return (
              <li key={item.href} className="min-w-0 flex-1">
                <Link
                  href={item.href}
                  aria-label={navItemName(item)}
                  title={navItemName(item)}
                  data-tour={tourAnchorForHref(item.href)}
                  className={cn(
                    'relative flex w-full min-w-0 flex-col items-center gap-0.5 px-0.5 py-2.5 text-[9px] leading-none tracking-wide sm:px-1 sm:text-[10px]',
                    active ? 'text-sic-primary' : 'text-sic-muted',
                  )}
                >
                  <span className="relative shrink-0">
                    <Icon className={MOBILE_NAV_ICON_CLASS} strokeWidth={MOBILE_NAV_ICON_STROKE} />
                    {item.badge != null ? (
                      <span className="absolute -right-2.5 -top-1.5 inline-flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-sic-primary px-0.5 font-mono text-[8px] font-semibold text-sic-background">
                        {item.badge > 99 ? '99+' : item.badge}
                      </span>
                    ) : null}
                  </span>
                  <span className="w-full truncate text-center font-medium whitespace-nowrap">
                    {tabLabel}
                  </span>
                </Link>
              </li>
            );
          })}

          {SHOW_MOBILE_MORE ? (
            <li className="min-w-0 flex-1">
              <button
                type="button"
                onClick={() => setDrawerOpen((v) => !v)}
                className={cn(
                  'relative flex w-full min-w-0 flex-col items-center gap-0.5 px-0.5 py-2.5 text-[9px] leading-none tracking-wide sm:px-1 sm:text-[10px]',
                  drawerOpen ? 'text-sic-primary' : 'text-sic-muted',
                )}
                aria-label={drawerOpen ? 'Close menu' : 'More navigation'}
                aria-expanded={drawerOpen}
              >
                {drawerOpen ? (
                  <X className={MOBILE_NAV_ICON_CLASS} strokeWidth={MOBILE_NAV_ICON_STROKE} />
                ) : (
                  <Menu className={MOBILE_NAV_ICON_CLASS} strokeWidth={MOBILE_NAV_ICON_STROKE} />
                )}
                <span className="w-full truncate text-center font-medium whitespace-nowrap">More</span>
              </button>
            </li>
          ) : null}
        </ul>
      </nav>

      {SHOW_MOBILE_MORE && drawerOpen ? (
        <div
          className="fixed inset-0 z-[39] bg-sic-background/80 backdrop-blur-sm lg:hidden"
          aria-hidden
          onClick={() => setDrawerOpen(false)}
        />
      ) : null}
      {SHOW_MOBILE_MORE ? (
      <div
        className={cn(
          'fixed inset-x-0 bottom-[calc(3.5rem+env(safe-area-inset-bottom))] z-[39] lg:hidden',
          'max-h-[70dvh] overflow-y-auto border-t border-sic-border bg-sic-surface/98 shadow-[0_-24px_64px_rgba(0,0,0,0.55)] backdrop-blur-xl',
          'transition-[transform,opacity] duration-250 ease-out',
          drawerOpen ? 'translate-y-0 opacity-100 pointer-events-auto' : 'translate-y-4 opacity-0 pointer-events-none',
        )}
        aria-label="More navigation"
      >
        <div className="flex items-center justify-between border-b border-sic-border px-4 py-3">
          <span className="font-mono text-[10px] tracking-[0.22em] text-sic-muted uppercase">Navigation</span>
          <button
            type="button"
            onClick={() => setDrawerOpen(false)}
            className="inline-flex h-7 w-7 items-center justify-center text-sic-muted hover:text-sic-foreground"
            aria-label="Close menu"
          >
            <X className="h-4 w-4" strokeWidth={1.7} />
          </button>
        </div>

        <nav className="flex flex-col gap-px bg-sic-border" aria-label="All navigation">
          {moreNav.map((chunk) =>
            chunk.kind === 'section' ? (
              <SectionDisclosure
                key={chunk.section.id}
                section={chunk.section}
                pathname={pathname}
                search={search}
                open={openSectionIds.has(chunk.section.id)}
                onToggle={() =>
                  setOpenSectionIds((current) => {
                    const next = new Set(current);
                    if (next.has(chunk.section.id)) next.delete(chunk.section.id);
                    else next.add(chunk.section.id);
                    return next;
                  })
                }
              />
            ) : (
              <div key={chunk.items.map((item) => item.href).join('|')} className="grid grid-cols-2 gap-px bg-sic-border">
                {chunk.items.map((item, index) => (
                  <MoreNavLink
                    key={item.href}
                    item={item}
                    pathname={pathname}
                    search={search}
                    wide={index === chunk.items.length - 1 && chunk.items.length % 2 === 1}
                  />
                ))}
              </div>
            ),
          )}
        </nav>
      </div>
      ) : null}
    </>
  );
}
