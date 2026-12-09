export const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000'
).replace(/\/$/, '');

export const SITE_NAME = 'Specko AI';

/** Primary product slogan — used in SEO, OG, and marketing. */
export const SITE_SLOGAN = 'Inspect the long tail of Solana markets';

export const SITE_DESCRIPTION =
  'Specko AI — CoinGecko-grounded agent for Solana long-tail research. Inspect mints, pools, and wallets with attributed market data.';

export const SITE_KEYWORDS = [
  'Specko AI',
  'CoinGecko',
  'Solana',
  'long tail',
  'onchain intelligence',
  'crypto AI agent',
  'token screener',
  'Web3 AI',
];
