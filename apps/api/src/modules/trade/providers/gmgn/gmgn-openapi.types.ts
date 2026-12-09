export type GmgnApiResponse<T> = {
  code: number;
  error?: string;
  message?: string;
  data: T;
};

export type GmgnQuoteData = {
  input_token: string;
  output_token: string;
  input_amount: string;
  output_amount: string;
  min_output_amount: string;
  slippage: number;
};

export type GmgnSwapData = {
  order_id: string;
  hash?: string;
  state?: number;
  confirmation?: { state?: string; detail?: string };
  error_code?: string;
  error_status?: string;
  input_token?: string;
  output_token?: string;
  filled_input_amount?: string;
  filled_output_amount?: string;
  strategy_order_id?: string;
};

export type GmgnGasPriceData = Record<string, string | number | undefined>;

export type GmgnUserInfoData = {
  wallet_address?: string;
  wallets?: Array<{ chain?: string; address?: string }>;
  [key: string]: unknown;
};

export type GmgnWalletHoldingsData = {
  holdings?: unknown[];
  [key: string]: unknown;
};

export type GmgnStrategyOrderData = {
  orders?: unknown[];
  [key: string]: unknown;
};
