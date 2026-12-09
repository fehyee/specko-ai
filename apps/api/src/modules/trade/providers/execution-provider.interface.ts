export type TradeQuoteRequest = {
  chain: string;
  /** Destination chain for bridges; defaults to `chain`. */
  toChain?: string;
  fromAddress: string;
  toAddress?: string;
  inputToken: string;
  outputToken: string;
  inputAmount: string;
  slippageBps?: number;
};

export type TradeQuoteResult = {
  chain: string;
  toChain?: string;
  inputToken: string;
  outputToken: string;
  inputAmount: string;
  estimatedOutput: string;
  minOutput?: string;
  slippage?: number;
  priceImpact?: string;
  providerFeeBps?: number;
  networkFeeEstimate?: string;
  /** Which router produced this quote */
  routeProvider?: 'jupiter' | 'lifi' | 'gmgn';
  /** LI.FI EVM tx request (when applicable) */
  transactionRequest?: unknown;
  /** Serialized Solana tx (base64) when applicable */
  transaction?: string;
  /** Jupiter `/order` requestId — required for `/execute` */
  requestId?: string;
  tool?: string;
  raw?: unknown;
};

export interface ExecutionProvider {
  readonly name: string;
  isConfigured(): boolean;
  quote(req: TradeQuoteRequest): Promise<TradeQuoteResult>;
}
