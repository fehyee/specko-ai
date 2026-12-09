/** Shared viewport helpers for floating chart/map windows. */

export function isCompactFloatingViewport(width = typeof window !== 'undefined' ? window.innerWidth : 1024) {
  return width < 768;
}

export function floatingFullscreenBounds(pad = 8) {
  const w = typeof window !== 'undefined' ? window.innerWidth : 400;
  const h = typeof window !== 'undefined' ? window.innerHeight : 700;
  return {
    x: pad,
    y: pad,
    w: Math.max(280, w - pad * 2),
    h: Math.max(320, h - pad * 2),
  };
}
