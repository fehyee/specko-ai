import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';

import type { ApiSuccessResponse, HealthStatus } from '../../common/types';

import { HealthService } from './health.service';

@ApiTags('health')
@Controller('health')
export class HealthController {
  constructor(private readonly healthService: HealthService) {}

  @Get()
  @ApiOperation({ summary: 'Health check' })
  @ApiOkResponse({ description: 'API is healthy' })
  getHealth(): ApiSuccessResponse<HealthStatus> {
    return {
      success: true,
      data: this.healthService.getStatus(),
    };
  }
}
