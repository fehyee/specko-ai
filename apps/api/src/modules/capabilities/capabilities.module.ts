import { Module } from '@nestjs/common';

import { ProvidersModule } from '../providers/providers.module';
import { SearchResolverModule } from '../search-resolver/search-resolver.module';
import { CapabilityRouterService } from './capability-router.service';

@Module({
  imports: [ProvidersModule, SearchResolverModule],
  providers: [CapabilityRouterService],
  exports: [CapabilityRouterService],
})
export class CapabilitiesModule {}
