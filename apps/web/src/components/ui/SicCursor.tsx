'use client';

import { useEffect, useState } from 'react';

/**
 * Fine-pointer only: enables the brand arrow cursor.
 * Skips touch / coarse pointers and prefers-reduced-motion.
 */
export function SicCursor() {
  const [active, setActive] = useState(false);

  useEffect(() => {
    const fine = window.matchMedia('(pointer: fine) and (hover: hover)');
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');

    const sync = () => {
      setActive(fine.matches && !motion.matches);
    };
    sync();
    const listen = (mq: MediaQueryList, fn: () => void) => {
      if (typeof mq.addEventListener === 'function') {
        mq.addEventListener('change', fn);
        return () => mq.removeEventListener('change', fn);
      }
      mq.addListener(fn);
      return () => mq.removeListener(fn);
    };
    const offFine = listen(fine, sync);
    const offMotion = listen(motion, sync);
    return () => {
      offFine();
      offMotion();
    };
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (!active) {
      root.classList.remove('sic-cursor-on');
      return;
    }
    root.classList.add('sic-cursor-on');
    return () => {
      root.classList.remove('sic-cursor-on');
    };
  }, [active]);

  return null;
}
