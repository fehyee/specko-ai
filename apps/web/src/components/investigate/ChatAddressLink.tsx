'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';

import { cn } from '@sic-ai/ui';

import { resolveExplorerLink } from '@/lib/explorer';

type Props = {
  address: string;
  label: string;
  chain?: string | null;
  nearbyText?: string | null;
  className?: string;
};

const OPEN_DELAY_MS = 160;
const CLOSE_DELAY_MS = 180;

export function ChatAddressLink({ address, label, chain, nearbyText, className }: Props) {
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [pos, setPos] = useState({ top: 0, left: 0 });

  const resolved = resolveExplorerLink({
    value: address,
    kind: 'address',
    chain,
    nearbyText,
  });
  const sicChain = resolved?.chain ?? 'ethereum';
  const tokenHref = `/app/tokens/${encodeURIComponent(sicChain)}/${encodeURIComponent(address)}`;
  const walletHref = `/app/wallets/${encodeURIComponent(sicChain)}/${encodeURIComponent(address)}`;

  useEffect(() => {
    setMounted(true);
    return () => {
      if (closeTimer.current) clearTimeout(closeTimer.current);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpen(false);
    }
    function onPointer(event: PointerEvent) {
      const target = event.target as Node | null;
      if (triggerRef.current?.contains(target)) return;
      if (target instanceof Element && target.closest('[data-chat-address-menu]')) return;
      setOpen(false);
    }
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerdown', onPointer);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointerdown', onPointer);
    };
  }, [open]);

  function place() {
    const rect = triggerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const width = 196;
    const height = 92;
    const left = Math.min(window.innerWidth - width - 8, Math.max(8, rect.left));
    const below = rect.bottom + 6;
    const top = below + height > window.innerHeight - 8 ? Math.max(8, rect.top - height - 6) : below;
    setPos({ top, left });
  }

  function clearClose() {
    if (closeTimer.current) {
      clearTimeout(closeTimer.current);
      closeTimer.current = null;
    }
  }

  function showSoon() {
    clearClose();
    closeTimer.current = setTimeout(() => {
      place();
      setOpen(true);
    }, OPEN_DELAY_MS);
  }

  function hideSoon() {
    clearClose();
    closeTimer.current = setTimeout(() => setOpen(false), CLOSE_DELAY_MS);
  }

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className={cn(className, 'cursor-pointer')}
        title="Open in Specko"
        aria-expanded={open}
        aria-haspopup="menu"
        onPointerEnter={showSoon}
        onPointerLeave={hideSoon}
        onClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
          clearClose();
          place();
          setOpen(true);
        }}
      >
        {label}
      </button>
      {open && mounted
        ? createPortal(
            <div
              data-chat-address-menu
              role="menu"
              className="fixed z-[240] w-[196px] border border-sic-border bg-sic-surface py-1 shadow-[0_16px_48px_rgba(0,0,0,0.55)]"
              style={{ top: pos.top, left: pos.left }}
              onPointerEnter={clearClose}
              onPointerLeave={hideSoon}
            >
              <p className="px-3 pt-1 pb-1 font-mono text-[10px] tracking-wide text-sic-muted uppercase">
                {sicChain}
              </p>
              <Link
                role="menuitem"
                href={tokenHref}
                className="block px-3 py-1.5 text-left text-sm text-sic-foreground hover:bg-sic-primary-muted/40"
                onClick={() => setOpen(false)}
              >
                Open token page
              </Link>
              <Link
                role="menuitem"
                href={walletHref}
                className="block px-3 py-1.5 text-left text-sm text-sic-foreground hover:bg-sic-primary-muted/40"
                onClick={() => setOpen(false)}
              >
                Open wallet page
              </Link>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
