export type SicProduct = {
  label: string;
  description: string;
  href: string;
};

/** Main SIC UI / product surfaces shown in header product menus. */
export const SIC_PRODUCTS: SicProduct[] = [
  {
    label: 'Specko AI',
    description: 'Ask anything — AI investigation assistant',
    href: '/app/ask',
  },
  {
    label: 'Graph Maps',
    description: 'Visual explorer for wallets, tokens, and flows',
    href: '/app/graph',
  },
  {
    label: 'Investigate',
    description: 'Live cases with chat and evidence workspace',
    href: '/app/investigations',
  },
  {
    label: 'Wallet',
    description: 'Wallet intelligence, funding, and clusters',
    href: '/app/social?mode=wallets',
  },
  {
    label: 'News Pulse',
    description: 'Social heat, narratives, and mention momentum',
    href: '/app/social',
  },
  {
    label: 'Track',
    description: 'Watchlists and ongoing target monitoring',
    href: '/app/watchlists',
  },
  {
    label: 'Screener',
    description: 'Token markets, movers, and on-chain activity',
    href: '/app/social?mode=screener',
  },
  {
    label: 'Automation Trading',
    description: 'Alerts, rules, and automated monitoring',
    href: '/app/alerts',
  },
  {
    label: 'Conviction Call-out',
    description: 'Call out a verified buy without revealing your wallet',
    href: '/app/portfolio?mode=conviction',
  },
];

export function isSicProductActive(pathname: string, href: string) {
  if (href === '/app') return pathname === '/app';
  return pathname === href || pathname.startsWith(`${href}/`);
}
