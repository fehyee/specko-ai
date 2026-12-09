import { domainEvents, type ExecutionFilledEvent } from './domain-events';

export function emitExecutionFilled(
  order: {
    id: string;
    userId: string;
    chain: string;
    kind: string;
    side?: string | null;
    baseToken?: string | null;
    quoteToken?: string | null;
    feeBreakdown?: unknown;
    filledAt?: Date | null;
  } & { status?: string },
) {
  if (order.status && order.status !== 'FILLED') return;
  const payload: ExecutionFilledEvent = {
    id: order.id,
    userId: order.userId,
    chain: order.chain,
    kind: String(order.kind),
    side: order.side ?? null,
    baseToken: order.baseToken ?? null,
    quoteToken: order.quoteToken ?? null,
    feeBreakdown: order.feeBreakdown,
    filledAt: order.filledAt ?? null,
  };
  setImmediate(() => domainEvents.emitFilled(payload));
}
