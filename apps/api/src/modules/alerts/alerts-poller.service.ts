import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';

import { AlertsService } from './alerts.service';

@Injectable()
export class AlertsPollerService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(AlertsPollerService.name);
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(private readonly alerts: AlertsService) {}

  onModuleInit() {
    const disabled = process.env.ALERTS_POLLER_ENABLED?.trim().toLowerCase();
    if (disabled === 'false' || disabled === '0' || disabled === 'off') {
      this.logger.warn('Alerts poller disabled (ALERTS_POLLER_ENABLED=false)');
      return;
    }
    const ms = Math.min(
      Math.max(Number(process.env.ALERTS_POLL_MS) || 90_000, 30_000),
      15 * 60_000,
    );
    this.logger.log(`Alerts poller every ${Math.round(ms / 1000)}s`);
    // Kick once shortly after boot, then interval
    setTimeout(() => void this.tick(), 15_000);
    this.timer = setInterval(() => void this.tick(), ms);
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  private async tick() {
    if (this.running) return;
    this.running = true;
    try {
      const result = await this.alerts.evaluateAllUsers();
      if (result.fired > 0 || result.users > 0) {
        this.logger.log(
          `Alerts poll: ${result.users} user(s), fired ${result.fired}`,
        );
      }
    } catch (error) {
      this.logger.warn(
        `Alerts poll failed: ${error instanceof Error ? error.message : 'unknown'}`,
      );
    } finally {
      this.running = false;
    }
  }
}
