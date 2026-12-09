/** Chart embed helpers — TradingView for listed symbols. Other tokens use the custom candle chart. */

/** `geckoterminal` is the non-TradingView path: the custom candle chart. */
export type ChartEmbedProvider = 'tradingview' | 'geckoterminal';

/** Well-known contracts → TradingView symbols (CEX-listed). */
const TV_BY_ADDRESS: Record<string, string> = {
  // native placeholders handled by symbol
  '0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2': 'BINANCE:ETHUSDT', // WETH
  '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48': 'BINANCE:USDCUSDT', // USDC
  '0xdac17f958d2ee523a2206206994597c13d831ec7': 'BINANCE:USDTUSDT', // USDT
  '0x2260fac5e5542a773aa44fbcfedf7c193bc2c599': 'BINANCE:WBTCUSDT', // WBTC
  '0x7d1afa7b718fb893db30a3abc0cfc608aacfebb0': 'BINANCE:MATICUSDT',
  '0x514910771af9ca656af840dff83e8264ecf986ca': 'BINANCE:LINKUSDT',
  '0x1f9840a85d5af5bf1d1762f925bdaddc4201f984': 'BINANCE:UNIUSDT',
  '0x6982508145454ce325ddbe47a25d4ec3d2311933': 'BINANCE:PEPEUSDT',
  so11111111111111111111111111111111111111112: 'BINANCE:SOLUSDT', // wrapped SOL mint style
};

const TV_BY_SYMBOL: Record<string, string> = {
  BTC: 'BINANCE:BTCUSDT',
  WBTC: 'BINANCE:WBTCUSDT',
  ETH: 'BINANCE:ETHUSDT',
  WETH: 'BINANCE:ETHUSDT',
  SOL: 'BINANCE:SOLUSDT',
  BNB: 'BINANCE:BNBUSDT',
  XRP: 'BINANCE:XRPUSDT',
  DOGE: 'BINANCE:DOGEUSDT',
  ADA: 'BINANCE:ADAUSDT',
  AVAX: 'BINANCE:AVAXUSDT',
  LINK: 'BINANCE:LINKUSDT',
  UNI: 'BINANCE:UNIUSDT',
  AAVE: 'BINANCE:AAVEUSDT',
  MATIC: 'BINANCE:MATICUSDT',
  POL: 'BINANCE:POLUSDT',
  PEPE: 'BINANCE:PEPEUSDT',
  SHIB: 'BINANCE:SHIBUSDT',
  BONK: 'BINANCE:BONKUSDT',
  WIF: 'BINANCE:WIFUSDT',
  USDC: 'BINANCE:USDCUSDT',
  USDT: 'BINANCE:USDTUSDT',
  DAI: 'BINANCE:DAIUSDT',
};

export function resolveTradingViewSymbol(input: {
  chain: string;
  address: string;
  symbol?: string | null;
}): string | null {
  const address = input.address.trim().toLowerCase();
  if (TV_BY_ADDRESS[address]) return TV_BY_ADDRESS[address];

  const sym = (input.symbol || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!sym || sym.length > 12) return null;
  if (TV_BY_SYMBOL[sym]) return TV_BY_SYMBOL[sym];

  // Obscure tokens and new pools use the custom candle chart.
  return null;
}

export function pickDefaultProvider(input: {
  chain: string;
  address: string;
  symbol?: string | null;
}): ChartEmbedProvider {
  return resolveTradingViewSymbol(input) ? 'tradingview' : 'geckoterminal';
}
