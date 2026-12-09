import type { Metadata } from 'next';

export const LEARN_ORIGIN = 'https://learn.specko.ai';
export const PRODUCT_ORIGIN = 'https://www.specko.ai';
export const LEARN_HOST = 'learn.specko.ai';

export const LEARN_NAV = [
  { path: '/', label: 'Overview', index: '01' },
  { path: '/products', label: 'Products', index: '02' },
  { path: '/roadmap', label: 'Roadmap', index: '03' },
  { path: '/tokenomics', label: 'Tokenomics', index: '04' },
  { path: '/disclaimers', label: 'Disclaimers', index: '05' },
  { path: '/privacy', label: 'Privacy', index: '06' },
  { path: '/terms', label: 'Terms', index: '07' },
] as const;

export type LearnPath = (typeof LEARN_NAV)[number]['path'];

export function normalizeLearnPath(pathname: string) {
  const path = pathname.split('?')[0] || '/';
  if (path === '/learn') return '/';
  if (path.startsWith('/learn/')) {
    const rest = path.slice('/learn'.length) || '/';
    return rest.length > 1 && rest.endsWith('/') ? rest.slice(0, -1) : rest;
  }
  return path.length > 1 && path.endsWith('/') ? path.slice(0, -1) : path;
}

/** Short paths on the learn host, `/learn` paths on the main site. */
export function learnHref(path: string, onHost: boolean) {
  if (onHost) return path;
  return path === '/' ? '/learn' : `/learn${path}`;
}

export function learnMeta(title: string, path: string, description: string): Metadata {
  const url = `${LEARN_ORIGIN}${path === '/' ? '' : path}`;
  const fullTitle = `${title} · Specko AI`;
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: {
      title: fullTitle,
      description,
      url,
      siteName: 'Specko AI',
    },
  };
}
