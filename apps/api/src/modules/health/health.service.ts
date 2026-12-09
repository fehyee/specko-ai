import { Injectable } from '@nestjs/common';

import type { HealthStatus } from '../../common/types';

/** Bump when resolve/ask EVM behavior changes — used to verify Railway is live. */
export const API_BUILD_STAMP = 'lunarcrush-key-rotate-v1';

@Injectable()
export class HealthService {
  getStatus(): HealthStatus {
    return {
      status: 'ok',
      service: 'sic-ai-api',
      timestamp: new Date().toISOString(),
      build: API_BUILD_STAMP,
    };
  }
}
