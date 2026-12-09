import { Module } from '@nestjs/common';

import { ProvidersModule } from '../providers/providers.module';
import { CapabilitiesModule } from '../capabilities/capabilities.module';
import { GraphController } from './graph.controller';
import { GraphService } from './graph.service';

@Module({
  imports: [ProvidersModule, CapabilitiesModule],
  controllers: [GraphController],
  providers: [GraphService],
  exports: [GraphService],
})
export class GraphModule {}
