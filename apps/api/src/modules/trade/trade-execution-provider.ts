/** Active Trade execution lane. Default: turnkey_lifi (multi-user). */
export type TradeExecutionProviderKind = 'turnkey_lifi' | 'gmgn';

export function getTradeExecutionProvider(): TradeExecutionProviderKind {
  const raw = (process.env.TRADE_EXECUTION_PROVIDER ?? 'turnkey_lifi').trim().toLowerCase();
  return raw === 'gmgn' ? 'gmgn' : 'turnkey_lifi';
}

export function isTurnkeyLifiLane(): boolean {
  return getTradeExecutionProvider() === 'turnkey_lifi';
}
