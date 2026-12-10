'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

import { toSpeckoPath } from '@/lib/product-links';

/**
 * Any anchor that still points at sicweb3.com (Ask answers, shared API links)
 * stays on this origin. Modifier and middle clicks open the Specko path in a new tab.
 */
export function LegacyProductLinkGuard() {
  const router = useRouter();

  useEffect(() => {
    function pathFor(event: MouseEvent): string | null {
      const el = event.target;
      if (!(el instanceof Element)) return null;
      const anchor = el.closest('a[href]');
      if (!(anchor instanceof HTMLAnchorElement)) return null;
      return toSpeckoPath(anchor.href);
    }

    function onClick(event: MouseEvent) {
      if (event.defaultPrevented || event.button !== 0) return;
      const next = pathFor(event);
      if (!next) return;
      event.preventDefault();
      event.stopPropagation();
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
        window.open(next, '_blank', 'noopener');
        return;
      }
      router.push(next);
    }

    function onAux(event: MouseEvent) {
      if (event.button !== 1) return;
      const next = pathFor(event);
      if (!next) return;
      event.preventDefault();
      event.stopPropagation();
      window.open(next, '_blank', 'noopener');
    }

    document.addEventListener('click', onClick, true);
    document.addEventListener('auxclick', onAux, true);
    return () => {
      document.removeEventListener('click', onClick, true);
      document.removeEventListener('auxclick', onAux, true);
    };
  }, [router]);

  return null;
}
