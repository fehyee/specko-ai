export const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000'
).replace(/\/$/, '');

export const SITE_NAME = 'Specko AI';

/** Primary product slogan — used in SEO, OG, and marketing. */
export const SITE_SLOGAN = 'Stop searching. Just ask.';

export const SITE_DESCRIPTION =
  'Specko AI — multi-chain onchain intelligence and automated execution. Investigate wallets, tokens, and contracts across Ethereum, Solana, Base, Arbitrum, BNB, and more — with CoinGecko-grounded market data when you need it.';

export const SITE_KEYWORDS = [
  'Specko AI',
  'onchain intelligence',
  'Web3 AI',
  'crypto investigation',
  'wallet analysis',
  'token screener',
  'multi-chain',
  'Ethereum',
  'Solana',
  'CoinGecko',
  'smart money',
];
