import { Module } from '@nestjs/common';

import { BitcoinService } from './bitcoin/bitcoin.service';
import { BitqueryService } from './bitquery/bitquery.service';
import { BreadcrumbsService } from './breadcrumbs/breadcrumbs.service';
import { ChartOhlcvService } from './chart-ohlcv/chart-ohlcv.service';
import { CoingeckoService } from './coingecko/coingecko.service';
import { CoinstatsService } from './coinstats/coinstats.service';
import { DexToolsService } from './dextools/dextools.service';
import { EnsService } from './ens/ens.service';
import { EthplorerService } from './ethplorer/ethplorer.service';
import { GeckoterminalService } from './geckoterminal/geckoterminal.service';
import { GmgnGatewayService } from './gmgn/gmgn-gateway.service';
import { GmgnService } from './gmgn/gmgn.service';
import { GoPlusService } from './goplus/goplus.service';
import { HeliusService } from './helius/helius.service';
import { LunarCrushService } from './lunarcrush/lunarcrush.service';
import { NansenGatewayService } from './nansen/nansen-gateway.service';
import { NansenService } from './nansen/nansen.service';

@Module({
  providers: [
    HeliusService,
    GoPlusService,
    NansenGatewayService,
    NansenService,
    GmgnGatewayService,
    GmgnService,
    DexToolsService,
    BreadcrumbsService,
    BitqueryService,
    BitcoinService,
    EnsService,
    EthplorerService,
    GeckoterminalService,
    CoinstatsService,
    CoingeckoService,
    ChartOhlcvService,
    LunarCrushService,
  ],
  exports: [
    HeliusService,
    GoPlusService,
    NansenGatewayService,
    NansenService,
    GmgnGatewayService,
    GmgnService,
    DexToolsService,
    BreadcrumbsService,
    BitqueryService,
    BitcoinService,
    EnsService,
    EthplorerService,
    GeckoterminalService,
    CoinstatsService,
    CoingeckoService,
    ChartOhlcvService,
    LunarCrushService,
  ],
})
export class ProvidersModule {}
