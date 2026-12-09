import { Module } from '@nestjs/common';

import { ProvidersModule } from '../providers/providers.module';
import { SearchResolverController } from './search-resolver.controller';
import { SearchResolverService } from './search-resolver.service';

@Module({
  imports: [ProvidersModule],
  controllers: [SearchResolverController],
  providers: [SearchResolverService],
  exports: [SearchResolverService],
})
export class SearchResolverModule {}
