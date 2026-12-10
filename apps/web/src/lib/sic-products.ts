export type SicProduct = {
  label: string;
  description: string;
  href: string;
};

/** Main Specko UI / product surfaces shown in header product menus. */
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
    label: 'Trade',
    description: 'Spot trade from the Specko desk',
    href: '/app/portfolio',
  },
  {
    label: 'Swap',
    description: 'Cross-chain and same-chain swaps',
    href: '/app/portfolio?mode=swap',
  },
  {
    label: 'Auto Trade',
    description: 'Rules that place trades for you',
    href: '/app/portfolio?mode=auto',
  },
  {
    label: 'Screener',
    description: 'Token markets, movers, and on-chain activity',
    href: '/app/social?mode=screener',
  },
  {
    label: 'Wallets',
    description: 'Wallet intelligence, funding, and clusters',
    href: '/app/social?mode=wallets',
  },
  {
    label: 'Track',
    description: 'Watchlists and ongoing target monitoring',
    href: '/app/watchlists',
  },
  {
    label: 'Automation Trading',
    description: 'Alerts, rules, and automated monitoring',
    href: '/app/alerts',
  },
];

export function isSicProductActive(pathname: string, href: string) {
  if (href === '/app') return pathname === '/app';
  return pathname === href || pathname.startsWith(`${href}/`);
}
