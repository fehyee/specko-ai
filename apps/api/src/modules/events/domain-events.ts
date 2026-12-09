import { EventEmitter } from 'node:events';

export type ExecutionFilledEvent = {
  id: string;
  userId: string;
  chain: string;
  kind: string;
  side: string | null;
  baseToken: string | null;
  quoteToken: string | null;
  feeBreakdown: unknown;
  filledAt: Date | null;
};

class DomainEventBus extends EventEmitter {
  emitFilled(order: ExecutionFilledEvent) {
    this.emit('execution-order.filled', order);
  }

  onFilled(handler: (order: ExecutionFilledEvent) => void) {
    this.on('execution-order.filled', handler);
  }

  offFilled(handler: (order: ExecutionFilledEvent) => void) {
    this.off('execution-order.filled', handler);
  }
}

export const domainEvents = new DomainEventBus();
domainEvents.setMaxListeners(30);
