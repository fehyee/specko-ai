'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { usePathname } from 'next/navigation';
import { createPortal } from 'react-dom';

import { cn } from '@sic-ai/ui';

import { useAuth } from '@/components/auth/AuthProvider';
import { setProductTourCompleted } from '@/lib/auth';
import {
  filterTourSteps,
  isPageTourCompleted,
  matchPageTour,
  MOBILE_TOUR_NAV_TARGETS,
  PRODUCT_TOUR_REPLAY_EVENT,
  type TourStep,
} from '@/lib/product-tour';
import { useFeatureFlags } from '@/lib/use-feature-flags';

type Rect = { top: number; left: number; width: number; height: number };

const PAD = 6;

function readTargetRect(target?: string): Rect | null {
  if (!target || typeof document === 'undefined') return null;
  const nodes = [...document.querySelectorAll(`[data-tour="${target}"]`)] as HTMLElement[];
  const el =
    nodes.find((node) => {
      const r = node.getBoundingClientRect();
      const style = window.getComputedStyle(node);
      return (
        r.width >= 2 &&
        r.height >= 2 &&
        style.display !== 'none' &&
        style.visibility !== 'hidden' &&
        style.opacity !== '0'
      );
    }) ?? null;
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return {
    top: r.top - PAD,
    left: r.left - PAD,
    width: r.width + PAD * 2,
    height: r.height + PAD * 2,
  };
}

function blurNestedFields(root: ParentNode) {
  const active = document.activeElement;
  if (!(active instanceof HTMLElement)) return;
  if (!root.contains(active)) return;
  if (
    active instanceof HTMLInputElement ||
    active instanceof HTMLTextAreaElement ||
    active instanceof HTMLSelectElement ||
    active.isContentEditable
  ) {
    active.blur();
  }
}

function scrollTargetIntoView(target?: string) {
  if (!target || typeof document === 'undefined') return;
  const el = document.querySelector(`[data-tour="${target}"]`) as HTMLElement | null;
  if (!el) return;
  el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'smooth' });
  // iOS/PWA often focuses nested inputs when scrollIntoView brings them on-screen.
  blurNestedFields(el);
  window.setTimeout(() => blurNestedFields(el), 320);
}

function useIsDesktop() {
  const [desktop, setDesktop] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)');
    const apply = () => setDesktop(mq.matches);
    apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, []);
  return desktop;
}

function resolveSpotlight(step: TourStep, desktop: boolean): Rect | null {
  if (!step.target || step.prefer === 'float') return null;
  if (!desktop && step.prefer === 'nav' && !MOBILE_TOUR_NAV_TARGETS.has(step.target)) {
    return null;
  }
  return readTargetRect(step.target);
}

export function ProductTour() {
  const pathname = usePathname();
  const { user, loading, refreshUser } = useAuth();
  const { data: featureKeys } = useFeatureFlags();
  const desktop = useIsDesktop();
  const [active, setActive] = useState(false);
  const [index, setIndex] = useState(0);
  const [rect, setRect] = useState<Rect | null>(null);
  const [mounted, setMounted] = useState(false);
  const [saving, setSaving] = useState(false);
  /** Page ids skipped locally this session (Skip) until refresh syncs. */
  const [skipped, setSkipped] = useState<Record<string, true>>({});
  const [forcedPage, setForcedPage] = useState<string | null>(null);

  const pageTour = useMemo(() => matchPageTour(pathname), [pathname]);

  const steps = useMemo(() => {
    if (!pageTour) return [];
    return filterTourSteps(pageTour.steps, featureKeys, desktop);
  }, [pageTour, featureKeys, desktop]);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    setIndex((value) => Math.min(value, Math.max(0, steps.length - 1)));
  }, [steps.length]);

  // Leaving a page ends the active tour UI; forcedPage survives so replay can follow navigation.
  useEffect(() => {
    setActive(false);
    setIndex(0);
  }, [pathname]);

  const start = useCallback(() => {
    if (!pageTour || steps.length === 0) return;
    setIndex(0);
    setActive(true);
  }, [pageTour, steps.length]);

  useEffect(() => {
    if (loading || !user || !pageTour || active || saving) return;
    if (steps.length === 0) return;
    if (skipped[pageTour.id]) return;
    if (
      !forcedPage &&
      isPageTourCompleted(user.productTourPages, pageTour.id, user.productTourCompletedAt)
    ) {
      return;
    }
    if (forcedPage && forcedPage !== pageTour.id) return;

    // Let the page paint targets before spotlighting.
    const t = window.setTimeout(() => start(), 450);
    return () => window.clearTimeout(t);
  }, [
    loading,
    user,
    pageTour,
    active,
    saving,
    skipped,
    forcedPage,
    steps.length,
    start,
  ]);

  useEffect(() => {
    function onReplay(event: Event) {
      const detail = (event as CustomEvent<{ page?: string }>).detail;
      const page = detail?.page || pageTour?.id;
      if (!page) return;
      setSkipped((prev) => {
        const next = { ...prev };
        delete next[page];
        return next;
      });
      setForcedPage(page);
      if (pageTour?.id === page) {
        setIndex(0);
        setActive(true);
      }
    }
    window.addEventListener(PRODUCT_TOUR_REPLAY_EVENT, onReplay);
    return () => window.removeEventListener(PRODUCT_TOUR_REPLAY_EVENT, onReplay);
  }, [pageTour?.id]);

  const step = steps[index] ?? null;

  useEffect(() => {
    if (!active || !step) {
      setRect(null);
      return;
    }
    scrollTargetIntoView(step.target);
    const measure = () => setRect(resolveSpotlight(step, desktop));
    measure();
    const t = window.setTimeout(measure, 280);
    const t2 = window.setTimeout(measure, 700);
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => {
      window.clearTimeout(t);
      window.clearTimeout(t2);
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
    };
  }, [active, step, desktop, index, pathname]);

  const finish = useCallback(
    async (markComplete: boolean) => {
      if (!pageTour || saving) return;
      setSaving(true);
      setActive(false);
      setForcedPage(null);
      if (!markComplete) {
        setSkipped((prev) => ({ ...prev, [pageTour.id]: true }));
      }
      try {
        if (markComplete) {
          await setProductTourCompleted(true, pageTour.id);
          await refreshUser();
        }
      } catch {
        if (markComplete) {
          setSkipped((prev) => ({ ...prev, [pageTour.id]: true }));
        }
      } finally {
        setSaving(false);
      }
    },
    [pageTour, refreshUser, saving],
  );

  const next = useCallback(() => {
    if (index >= steps.length - 1) {
      void finish(true);
      return;
    }
    setIndex((value) => value + 1);
  }, [finish, index, steps.length]);

  const back = useCallback(() => {
    setIndex((value) => Math.max(0, value - 1));
  }, []);

  useEffect(() => {
    if (!active) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        void finish(true);
      } else if (event.key === 'ArrowRight' || event.key === 'Enter') {
        event.preventDefault();
        next();
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        back();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [active, back, finish, next]);

  if (!mounted || !active || !step || !pageTour) return null;

  const cardStyle = (() => {
    const margin = 12;
    const maxWidth = Math.min(22 * 16, window.innerWidth - margin * 2);
    const cardH = 220;

    if (!rect) {
      return {
        top: '50%',
        left: '50%',
        transform: 'translate(-50%, -50%)',
        width: maxWidth,
        maxWidth,
      } as const;
    }

    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const gap = 12;
    const leftRail = rect.left + rect.width < Math.min(320, vw * 0.35);
    const rightRail = rect.left > vw - Math.min(280, vw * 0.35);

    let left: number;
    let top: number;

    if (leftRail) {
      left = Math.min(rect.left + rect.width + gap, vw - margin - maxWidth);
      left = Math.max(margin, left);
      top = rect.top + rect.height / 2 - cardH / 2;
    } else if (rightRail) {
      left = Math.max(margin, rect.left - gap - maxWidth);
      top = rect.top + rect.height / 2 - cardH / 2;
    } else {
      const spaceBelow = vh - (rect.top + rect.height);
      const placeBelow = spaceBelow > cardH + gap || rect.top < cardH + gap;
      left = rect.left + rect.width / 2 - maxWidth / 2;
      top = placeBelow ? rect.top + rect.height + gap : rect.top - gap - cardH;
    }

    left = Math.min(Math.max(margin, left), vw - margin - maxWidth);
    top = Math.min(Math.max(margin, top), vh - margin - cardH);

    return {
      top,
      left,
      width: maxWidth,
      maxWidth,
      transform: 'none',
    } as const;
  })();

  const shade = 'fixed z-[80] bg-sic-background/75';

  return createPortal(
    <div
      className="fixed inset-0 z-[80]"
      role="dialog"
      aria-modal="true"
      aria-label={`${pageTour.title} tour`}
    >
      {rect ? (
        <>
          <div aria-hidden className={shade} style={{ top: 0, left: 0, right: 0, height: Math.max(0, rect.top) }} />
          <div
            aria-hidden
            className={shade}
            style={{
              top: rect.top,
              left: 0,
              width: Math.max(0, rect.left),
              height: rect.height,
            }}
          />
          <div
            aria-hidden
            className={shade}
            style={{
              top: rect.top,
              left: rect.left + rect.width,
              right: 0,
              height: rect.height,
            }}
          />
          <div
            aria-hidden
            className={shade}
            style={{
              top: rect.top + rect.height,
              left: 0,
              right: 0,
              bottom: 0,
            }}
          />
          <div
            aria-hidden
            className="pointer-events-none fixed z-[81] rounded-md border border-sic-primary/55 shadow-[0_0_0_1px_rgba(189,255,0,0.15)]"
            style={{
              top: rect.top,
              left: rect.left,
              width: rect.width,
              height: rect.height,
            }}
          />
        </>
      ) : (
        <div aria-hidden className="absolute inset-0 z-[80] bg-sic-background/80" />
      )}

      <div
        className="pointer-events-auto absolute z-[82] w-[min(22rem,calc(100vw-2rem))] border border-sic-border bg-sic-surface px-4 py-4 shadow-[0_20px_60px_rgba(0,0,0,0.55)]"
        style={cardStyle}
      >
        <div className="flex items-start justify-between gap-3">
          <p className="font-mono text-[10px] tracking-[0.18em] text-sic-primary uppercase">
            {pageTour.title} · {index + 1} / {steps.length}
          </p>
          <button
            type="button"
            onClick={() => void finish(true)}
            className="font-mono text-[10px] tracking-wide text-sic-muted uppercase transition-colors hover:text-sic-foreground"
          >
            Skip
          </button>
        </div>
        <h2 className="mt-2 font-display text-lg tracking-wide text-sic-foreground">{step.title}</h2>
        <p className="mt-1.5 text-sm leading-relaxed text-sic-muted">{step.body}</p>
        <div className="mt-4 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={back}
            disabled={index === 0}
            className={cn(
              'h-9 px-3 text-sm text-sic-muted transition-colors',
              'hover:text-sic-foreground disabled:opacity-40',
            )}
          >
            Back
          </button>
          <button
            type="button"
            onClick={next}
            disabled={saving}
            className={cn(
              'sic-btn-noise inline-flex h-9 items-center bg-sic-primary px-4 text-sm font-medium text-sic-background',
              'hover:bg-sic-primary/90 disabled:opacity-50',
            )}
          >
            <span className="relative z-[1]">
              {index >= steps.length - 1 ? 'Done' : 'Next'}
            </span>
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
