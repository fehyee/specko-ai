import { Module } from '@nestjs/common';

import { CapabilitiesModule } from '../capabilities/capabilities.module';
import { ProvidersModule } from '../providers/providers.module';
import { EntitiesController } from './entities.controller';
import { EntitiesService } from './entities.service';

@Module({
  imports: [ProvidersModule, CapabilitiesModule],
  controllers: [EntitiesController],
  providers: [EntitiesService],
  exports: [EntitiesService],
})
export class EntitiesModule {}
