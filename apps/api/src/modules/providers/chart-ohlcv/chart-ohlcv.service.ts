import { Injectable, Logger } from '@nestjs/common';

import { BitqueryService } from '../bitquery/bitquery.service';
import { filterCandleWindow, type ChartCandle } from './chart-candle';
import { CoingeckoService } from '../coingecko/coingecko.service';
import { GeckoterminalService } from '../geckoterminal/geckoterminal.service';
import { GmgnService } from '../gmgn/gmgn.service';

type CandleQuery = {
  chain: string;
  address: string;
  timeframe: string;
  from?: string;
  to?: string;
};

/**
 * Chart candles from the first source that returns bars.
 * Order: CoinGecko Pro (onchain OHLCV → listed OHLC), then GeckoTerminal, Bitquery, GMGN.
 */
@Injectable()
export class ChartOhlcvService {
  private readonly logger = new Logger(ChartOhlcvService.name);
  private readonly cache = new Map<string, { expiresAt: number; candles: ChartCandle[] }>();

  constructor(
    private readonly gecko: GeckoterminalService,
    private readonly bitquery: BitqueryService,
    private readonly coingecko: CoingeckoService,
    private readonly gmgn: GmgnService,
  ) {}

  async getCandles(input: CandleQuery): Promise<ChartCandle[]> {
    const chain = input.chain.trim().toLowerCase();
    const address = input.address.trim();
    if (!chain || !address) return [];

    const key = `${chain}|${address}|${input.timeframe}|${input.from ?? ''}|${input.to ?? ''}`;
    const cached = this.cache.get(key);
    if (cached && cached.expiresAt > Date.now()) return cached.candles;

    const steps: Array<{ name: string; run: () => Promise<ChartCandle[]> }> = [
      {
        name: 'coingecko-onchain',
        run: () =>
          this.coingecko.getOnchainTokenOhlcv({
            chain,
            address,
            timeframe: input.timeframe,
            to: input.to,
          }),
      },
      {
        name: 'coingecko',
        run: () =>
          this.coingecko.getContractOhlc({ chain, address, timeframe: input.timeframe }),
      },
      {
        name: 'geckoterminal',
        run: () =>
          this.gecko.supports(chain)
            ? this.gecko.getTokenOhlcv({ chain, address, timeframe: input.timeframe, to: input.to })
            : Promise.resolve([]),
      },
      {
        name: 'bitquery',
        run: () =>
          this.bitquery.isConfigured()
            ? this.bitquery.getTokenOhlcv({
                chain,
                address,
                timeframe: input.timeframe,
                from: input.from,
                to: input.to,
              })
            : Promise.resolve([]),
      },
      {
        name: 'gmgn',
        run: () =>
          this.gmgn.getTokenKline({
            chain,
            tokenAddress: address,
            timeframe: input.timeframe,
            from: input.from,
            to: input.to,
          }),
      },
    ];

    for (const step of steps) {
      try {
        const candles = filterCandleWindow(await step.run(), input.from, input.to);
        if (candles.length) {
          this.cache.set(key, { expiresAt: Date.now() + 60_000, candles });
          return candles;
        }
      } catch (error) {
        this.logger.warn(
          `Chart candles ${step.name} failed: ${error instanceof Error ? error.message : 'unknown'}`,
        );
      }
    }

    return [];
  }
}
