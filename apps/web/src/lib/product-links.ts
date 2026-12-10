/**
 * Specko's live site calls the shared SIC API. That API still emits absolute
 * sicweb3.com URLs (token pages, and Nansen links rewritten to the SIC homepage).
 * Keep those clicks on whatever host the user is actually using.
 */

const URL_RE = /https?:\/\/[^\s)\]>"']+/gi;

export function isLegacyProductHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/\.$/, '');
  return host === 'sicweb3.com' || host.endsWith('.sicweb3.com');
}

/** Relative path when `href` points at SIC. Null when it should be left alone. */
export function toSpeckoPath(href: string | null | undefined): string | null {
  if (!href) return null;
  const raw = href.trim();
  if (!raw || raw.startsWith('/') || raw.startsWith('#') || raw.startsWith('mailto:') || raw.startsWith('tel:')) {
    return null;
  }
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (!isLegacyProductHost(url.hostname)) return null;
  const path = `${url.pathname || '/'}${url.search}${url.hash}`;
  return path === '' ? '/' : path;
}

/** Absolute URL on the current origin when `href` points at SIC. */
export function stayOnThisOrigin(href: string): string {
  const path = toSpeckoPath(href);
  if (!path) return href;
  if (typeof window === 'undefined') return path;
  return `${window.location.origin}${path.startsWith('/') ? path : `/${path}`}`;
}

/** Rewrite SIC URLs inside answer text to in-app paths. Bare hostnames become "Specko". */
export function rewriteLegacyProductUrls(text: string): string {
  if (!text || !/sicweb3\.com/i.test(text)) return text;
  const rewritten = text.replace(URL_RE, (raw, offset) => {
    const trimmed = raw.replace(/[.,;:!?]+$/, '');
    const suffix = raw.slice(trimmed.length);
    const path = toSpeckoPath(trimmed);
    if (!path) return raw;
    // A wiped vendor link is only the SIC homepage. Keep it a real link inside
    // markdown, and plain "Specko" in a sentence.
    if (path === '/') {
      return text[offset - 1] === '(' ? `/${suffix}` : `Specko${suffix}`;
    }
    return `${path}${suffix}`;
  });
  return rewritten.replace(/(?<![\w./])(?:[a-z0-9-]+\.)*sicweb3\.com\b/gi, 'Specko');
}
