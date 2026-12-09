import { Module } from '@nestjs/common';

import { AdminModule } from './modules/admin/admin.module';
import { AuthModule } from './modules/auth/auth.module';
import { AskModule } from './modules/ask/ask.module';
import { AlertsModule } from './modules/alerts/alerts.module';
import { CacheModule } from './modules/cache/cache.module';
import { ClassifyModule } from './modules/classify/classify.module';
import { EmailModule } from './modules/email/email.module';
import { EntitiesModule } from './modules/entities/entities.module';
import { FeedbackModule } from './modules/feedback/feedback.module';
import { GraphModule } from './modules/graph/graph.module';
import { HealthModule } from './modules/health/health.module';
import { InvestigationsModule } from './modules/investigations/investigations.module';
import { MarketModule } from './modules/market/market.module';
import { OrchestratorModule } from './modules/orchestrator/orchestrator.module';
import { PrismaModule } from './modules/prisma/prisma.module';
import { ProvidersModule } from './modules/providers/providers.module';
import { ReportsModule } from './modules/reports/reports.module';
import { SearchResolverModule } from './modules/search-resolver/search-resolver.module';
import { SharesModule } from './modules/shares/shares.module';
import { SmartMoneyModule } from './modules/smart-money/smart-money.module';
import { SocialModule } from './modules/social/social.module';
import { PlatformModule } from './modules/platform/platform.module';
import { TradeModule } from './modules/trade/trade.module';
import { ConvictionsModule } from './modules/convictions/convictions.module';
import { TelegramModule } from './modules/telegram/telegram.module';
import { UsersModule } from './modules/users/users.module';
import { VoiceModule } from './modules/voice/voice.module';
import { WatchlistsModule } from './modules/watchlists/watchlists.module';
import { WaitlistModule } from './modules/waitlist/waitlist.module';

@Module({
  imports: [
    PrismaModule,
    CacheModule,
    EmailModule,
    ProvidersModule,
    ClassifyModule,
    SearchResolverModule,
    MarketModule,
    SmartMoneyModule,
    SocialModule,
    GraphModule,
    EntitiesModule,
    FeedbackModule,
    OrchestratorModule,
    HealthModule,
    AuthModule,
    UsersModule,
    InvestigationsModule,
    AskModule,
    SharesModule,
    VoiceModule,
    WatchlistsModule,
    WaitlistModule,
    AlertsModule,
    ReportsModule,
    AdminModule,
    PlatformModule,
    TradeModule,
    ConvictionsModule,
    TelegramModule,
  ],
})
export class AppModule {}
