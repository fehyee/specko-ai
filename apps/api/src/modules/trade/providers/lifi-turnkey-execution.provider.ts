import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { TurnkeySigner as TurnkeyEthersSigner } from '@turnkey/ethers';
import { TurnkeySigner as TurnkeySolanaSigner } from '@turnkey/solana';
import { VersionedTransaction } from '@solana/web3.js';
import { Contract, JsonRpcProvider, MaxUint256, Network, parseUnits } from 'ethers';

import type { ExecutionProvider, TradeQuoteRequest, TradeQuoteResult } from './execution-provider.interface';
import { JupiterOpenApiClient } from './jupiter/jupiter-openapi.client';
import { LifiOpenApiClient, type LifiQuoteResult } from './lifi/lifi-openapi.client';
import { TURNKEY_LIFI_LAUNCH_CHAINS } from './lifi/lifi-chains';
import { TurnkeyWalletService } from './turnkey/turnkey-wallet.service';

type RoutePayload = {
  routeProvider?: 'jupiter' | 'lifi';
  transactionRequest?: LifiQuoteResult['transactionRequest'];
  transaction?: string;
  requestId?: string;
  raw?: unknown;
};

@Injectable()
export class LifiTurnkeyExecutionProvider implements ExecutionProvider {
  readonly name = 'turnkey_jupiter_lifi';
  private readonly logger = new Logger(LifiTurnkeyExecutionProvider.name);
  /** Reused providers with staticNetwork — avoids ethers' endless detect-network retry spam. */
  private readonly evmProviders = new Map<string, JsonRpcProvider>();

  constructor(
    private readonly lifi: LifiOpenApiClient,
    private readonly jupiter: JupiterOpenApiClient,
    private readonly turnkey: TurnkeyWalletService,
  ) {}

  isConfigured(): boolean {
    // Turnkey required; at least one router for launch chains
    return this.turnkey.isConfigured() && (this.jupiter.isConfigured() || this.lifi.canQuote());
  }

  canExecute(): boolean {
    return this.turnkey.isConfigured();
  }

  canQuoteChain(chain: string): boolean {
    const c = chain.toLowerCase();
    if (c === 'sol' || c === 'solana') return this.jupiter.isConfigured() || this.lifi.canQuote();
    return this.lifi.canQuote();
  }

  isJupiterConfigured(): boolean {
    return this.jupiter.isConfigured();
  }

  isLifiConfigured(): boolean {
    return this.lifi.canQuote();
  }

  launchChains(): readonly string[] {
    return TURNKEY_LIFI_LAUNCH_CHAINS;
  }

  /** Desk swaps always use the LI.FI quote API, including Solana and cross-chain routes. */
  quoteCrossChain(req: TradeQuoteRequest): Promise<TradeQuoteResult> {
    return this.quoteLifi(req);
  }

  listTokens(chain: string) {
    return this.lifi.listTokens(chain);
  }

  lookupToken(chain: string, token: string) {
    return this.lifi.lookupToken(chain, token);
  }

  async quote(req: TradeQuoteRequest): Promise<TradeQuoteResult> {
    const chain = req.chain.toLowerCase();
    if (chain === 'sol' || chain === 'solana') {
      return this.quoteSolana(req);
    }
    return this.quoteLifi(req);
  }

  private async quoteSolana(req: TradeQuoteRequest): Promise<TradeQuoteResult> {
    if (!this.jupiter.isConfigured()) {
      this.logger.warn(
        `JUPITER_API_KEY missing — falling back to LI.FI for Solana · from=${req.fromAddress.slice(0, 6)}…` +
          ` in=${req.inputToken.slice(0, 8)}… out=${req.outputToken.slice(0, 8)}… amt=${req.inputAmount}`,
      );
      return this.quoteLifi(req);
    }

    try {
      const order = await this.jupiter.getOrder({
        inputMint: req.inputToken,
        outputMint: req.outputToken,
        amount: req.inputAmount,
        taker: req.fromAddress,
        slippageBps: req.slippageBps,
      });

      return {
        chain: req.chain,
        toChain: req.toChain ?? req.chain,
        inputToken: req.inputToken,
        outputToken: req.outputToken,
        inputAmount: req.inputAmount,
        estimatedOutput: order.outAmount,
        slippage: req.slippageBps != null ? req.slippageBps / 10_000 : undefined,
        routeProvider: 'jupiter',
        transaction: order.transaction,
        requestId: order.requestId,
        tool: order.router,
        raw: order.raw,
      };
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      // JupiterOpenApiClient already logged mints/amount; add caller surface here.
      this.logger.warn(
        `Solana quote failed via Jupiter: ${reason} · chain=${req.chain} from=${req.fromAddress.slice(0, 6)}…`,
      );
      throw err;
    }
  }

  private async quoteLifi(req: TradeQuoteRequest): Promise<TradeQuoteResult> {
    const toChain = req.toChain ?? req.chain;
    const toAddress = req.toAddress ?? req.fromAddress;
    const lifiQuote = await this.lifi.getQuote({
      fromChain: req.chain,
      toChain,
      fromToken: req.inputToken,
      toToken: req.outputToken,
      fromAmount: req.inputAmount,
      fromAddress: req.fromAddress,
      toAddress,
      slippageBps: req.slippageBps,
    });

    return {
      chain: req.chain,
      toChain,
      inputToken: req.inputToken,
      outputToken: req.outputToken,
      inputAmount: req.inputAmount,
      estimatedOutput: lifiQuote.toAmount,
      minOutput: lifiQuote.toAmountMin,
      slippage: req.slippageBps != null ? req.slippageBps / 10_000 : undefined,
      routeProvider: 'lifi',
      transactionRequest: lifiQuote.transactionRequest,
      transaction: lifiQuote.transaction,
      tool: lifiQuote.tool,
      raw: lifiQuote.raw,
    };
  }

  async executeQuotedSwap(input: {
    chain: string;
    fromAddress: string;
    organizationId: string;
    lifiQuote: RoutePayload;
  }): Promise<{ hash: string; raw?: unknown }> {
    if (!this.canExecute()) {
      throw new ServiceUnavailableException('Turnkey is not configured for execution.');
    }

    const chain = input.chain.toLowerCase();
    const payload = input.lifiQuote;
    const route =
      payload.routeProvider ??
      (chain === 'sol' || chain === 'solana' ? 'jupiter' : 'lifi');

    if (route === 'jupiter' || chain === 'sol' || chain === 'solana') {
      const txB64 = payload.transaction;
      const requestId = payload.requestId;
      if (!txB64) {
        throw new ServiceUnavailableException(
          route === 'lifi'
            ? 'LI.FI quote missing Solana transaction.'
            : 'Jupiter order missing transaction payload.',
        );
      }
      // Desk and LI.FI Solana quotes are signed locally. Jupiter landing is only for Jupiter orders.
      if (route !== 'lifi' && requestId && this.jupiter.isConfigured()) {
        return this.executeJupiter(input.organizationId, input.fromAddress, txB64, requestId);
      }
      // Fallback: sign + send via RPC (legacy LI.FI sol payload)
      return this.executeSolanaRpc(input.organizationId, input.fromAddress, txB64);
    }

    const txReq =
      payload.transactionRequest ??
      (payload.raw as { transactionRequest?: typeof payload.transactionRequest } | undefined)
        ?.transactionRequest;
    if (!txReq?.to || !txReq.data) {
      throw new ServiceUnavailableException('LI.FI quote missing EVM transactionRequest.');
    }

    // ERC-20 sells need allowance on the LI.FI approval/spender address.
    const raw = payload.raw as
      | {
          action?: { fromToken?: { address?: string }; fromAmount?: string };
          estimate?: { approvalAddress?: string };
        }
      | undefined;
    const fromToken = String(raw?.action?.fromToken?.address ?? '').toLowerCase();
    const fromAmount = String(raw?.action?.fromAmount ?? '');
    const approvalAddress = String(
      raw?.estimate?.approvalAddress ?? txReq.to ?? '',
    ).toLowerCase();
    const isNative =
      !fromToken ||
      fromToken === '0x0000000000000000000000000000000000000000' ||
      fromToken === '0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee';
    if (!isNative && fromAmount && /^\d+$/.test(fromAmount) && approvalAddress.startsWith('0x')) {
      try {
        await this.ensureErc20Allowance({
          organizationId: input.organizationId,
          chain,
          owner: input.fromAddress,
          token: fromToken,
          spender: approvalAddress,
          amount: BigInt(fromAmount),
        });
      } catch (err) {
        this.logger.warn(
          `ERC-20 approve failed before swap: ${err instanceof Error ? err.message : String(err)}`,
        );
        throw err;
      }
    }

    return this.executeEvm(input.organizationId, input.fromAddress, chain, txReq);
  }

  /**
   * Native SOL transfer from a Turnkey-controlled wallet.
   */
  async transferSolanaNative(input: {
    organizationId: string;
    fromAddress: string;
    toAddress: string;
    lamports: number | bigint;
  }): Promise<{ hash: string }> {
    if (!this.canExecute()) {
      throw new ServiceUnavailableException('Turnkey is not configured for execution.');
    }
    const {
      Connection,
      PublicKey,
      SystemProgram,
      TransactionMessage,
      VersionedTransaction: VTx,
    } = await import('@solana/web3.js');
    const connection = new Connection(this.solanaRpcUrl(), 'confirmed');
    const from = new PublicKey(input.fromAddress);
    const to = new PublicKey(input.toAddress);
    const lamports = BigInt(input.lamports);
    if (lamports <= 0n) {
      throw new ServiceUnavailableException('Withdraw amount must be greater than zero.');
    }

    const balance = BigInt(await connection.getBalance(from, 'confirmed'));
    // Leave ~5000 lamports for fees; reject early with a clear message.
    const feeReserve = 10_000n;
    if (balance < lamports + feeReserve) {
      const have = Number(balance) / 1e9;
      const need = Number(lamports + feeReserve) / 1e9;
      throw new ServiceUnavailableException(
        `Insufficient SOL in trading wallet (${have.toFixed(6)} SOL available, need ~${need.toFixed(6)} including fees). Deposit to your SIC Solana address first.`,
      );
    }

    const { blockhash } = await connection.getLatestBlockhash('confirmed');
    const message = new TransactionMessage({
      payerKey: from,
      recentBlockhash: blockhash,
      instructions: [
        SystemProgram.transfer({
          fromPubkey: from,
          toPubkey: to,
          lamports,
        }),
      ],
    }).compileToV0Message();
    const tx = new VTx(message);
    try {
      const signer = new TurnkeySolanaSigner({
        organizationId: input.organizationId,
        client: this.turnkey.apiClient() as never,
      });
      await signer.addSignature(tx, input.fromAddress);
      const hash = await connection.sendTransaction(tx, {
        skipPreflight: false,
        maxRetries: 3,
      });
      return { hash };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.logger.error(`Solana native withdraw failed: ${msg}`);
      throw new ServiceUnavailableException(`Solana withdraw failed: ${msg.slice(0, 280)}`);
    }
  }

  /**
   * SPL token transfer (e.g. USDC) from a Turnkey-controlled wallet.
   * Creates the destination ATA when missing (payer = from).
   */
  async transferSolanaSpl(input: {
    organizationId: string;
    fromAddress: string;
    toAddress: string;
    mint: string;
    rawAmount: bigint | string;
    decimals?: number;
  }): Promise<{ hash: string }> {
    if (!this.canExecute()) {
      throw new ServiceUnavailableException('Turnkey is not configured for execution.');
    }
    const {
      Connection,
      PublicKey,
      TransactionMessage,
      VersionedTransaction: VTx,
    } = await import('@solana/web3.js');
    const {
      createAssociatedTokenAccountIdempotentInstruction,
      createTransferCheckedInstruction,
      getAssociatedTokenAddressSync,
      TOKEN_PROGRAM_ID,
      ASSOCIATED_TOKEN_PROGRAM_ID,
    } = await import('@solana/spl-token');

    const connection = new Connection(this.solanaRpcUrl(), 'confirmed');
    const from = new PublicKey(input.fromAddress);
    const to = new PublicKey(input.toAddress);
    const mint = new PublicKey(input.mint);
    const amount = BigInt(input.rawAmount);
    if (amount <= 0n) {
      throw new ServiceUnavailableException('Withdraw amount must be greater than zero.');
    }

    let decimals = input.decimals;
    if (decimals == null) {
      const mintInfo = await connection.getParsedAccountInfo(mint);
      const parsed = mintInfo.value?.data;
      if (parsed && typeof parsed === 'object' && 'parsed' in parsed) {
        decimals = Number(
          (parsed as { parsed?: { info?: { decimals?: number } } }).parsed?.info?.decimals ?? 6,
        );
      } else {
        decimals = 6;
      }
    }

    const sourceAta = getAssociatedTokenAddressSync(
      mint,
      from,
      false,
      TOKEN_PROGRAM_ID,
      ASSOCIATED_TOKEN_PROGRAM_ID,
    );
    const destAta = getAssociatedTokenAddressSync(
      mint,
      to,
      false,
      TOKEN_PROGRAM_ID,
      ASSOCIATED_TOKEN_PROGRAM_ID,
    );

    const instructions = [
      createAssociatedTokenAccountIdempotentInstruction(
        from,
        destAta,
        to,
        mint,
        TOKEN_PROGRAM_ID,
        ASSOCIATED_TOKEN_PROGRAM_ID,
      ),
      createTransferCheckedInstruction(
        sourceAta,
        mint,
        destAta,
        from,
        amount,
        decimals,
        [],
        TOKEN_PROGRAM_ID,
      ),
    ];

    const { blockhash } = await connection.getLatestBlockhash('confirmed');
    const message = new TransactionMessage({
      payerKey: from,
      recentBlockhash: blockhash,
      instructions,
    }).compileToV0Message();
    const tx = new VTx(message);
    const signer = new TurnkeySolanaSigner({
      organizationId: input.organizationId,
      client: this.turnkey.apiClient() as never,
    });
    await signer.addSignature(tx, input.fromAddress);
    const hash = await connection.sendTransaction(tx, {
      skipPreflight: false,
      maxRetries: 3,
    });
    return { hash };
  }

  /** Sign an arbitrary Solana message (ed25519) for JWT challenges etc. Returns base58 signature. */
  async signSolanaMessage(input: {
    organizationId: string;
    fromAddress: string;
    message: string;
  }): Promise<string> {
    const api = this.turnkey.apiClient() as {
      signRawPayload: (body: Record<string, unknown>) => Promise<{
        r?: string;
        s?: string;
        v?: string;
        signature?: string;
      }>;
    };
    const payloadHex = Buffer.from(input.message, 'utf8').toString('hex');
    const result = await api.signRawPayload({
      organizationId: input.organizationId,
      signWith: input.fromAddress,
      payload: payloadHex,
      encoding: 'PAYLOAD_ENCODING_HEXADECIMAL',
      hashFunction: 'HASH_FUNCTION_NOT_APPLICABLE',
    });

    // Turnkey returns r||s as hex for ed25519 (64 bytes)
    const hex =
      result.signature ??
      (result.r && result.s ? `${result.r}${result.s}` : undefined);
    if (!hex) {
      throw new ServiceUnavailableException('Turnkey message signing returned empty signature.');
    }
    const { default: bs58mod } = await import('bs58');
    const encode =
      typeof bs58mod.encode === 'function'
        ? bs58mod.encode.bind(bs58mod)
        : (bs58mod as unknown as { default: { encode: (b: Uint8Array) => string } }).default
            .encode;
    return encode(Buffer.from(hex.replace(/^0x/, ''), 'hex'));
  }

  /** Sign a Solana VersionedTransaction (base64) and return signed base64. */
  async signSolanaTransactionBase64(
    organizationId: string,
    fromAddress: string,
    serializedTx: string,
  ): Promise<string> {
    return this.signSolanaTx(organizationId, fromAddress, serializedTx);
  }

  /** Native ETH (or chain gas token) transfer via Turnkey ethers signer. */
  async transferEvmNative(input: {
    organizationId: string;
    chain: string;
    fromAddress: string;
    toAddress: string;
    /** Human amount in ETH units, or wei as bigint string when `wei` true */
    amountEth: string;
  }): Promise<{ hash: string }> {
    if (!this.canExecute()) {
      throw new ServiceUnavailableException('Turnkey is not configured for execution.');
    }
    const wei = parseUnits(String(input.amountEth), 18);
    if (wei <= 0n) {
      throw new ServiceUnavailableException('Withdraw amount must be greater than zero.');
    }
    return this.executeEvm(input.organizationId, input.fromAddress, input.chain, {
      to: input.toAddress,
      data: '0x',
      value: wei.toString(),
      chainId: this.chainId(input.chain),
    });
  }

  /** ERC-20 transfer via Turnkey ethers signer. */
  async transferEvmErc20(input: {
    organizationId: string;
    chain: string;
    fromAddress: string;
    toAddress: string;
    token: string;
    /** Human amount in token units */
    amountUi: string;
    decimals?: number;
  }): Promise<{ hash: string }> {
    if (!this.canExecute()) {
      throw new ServiceUnavailableException('Turnkey is not configured for execution.');
    }
    const provider = this.getEvmProvider(input.chain);
    const read = new Contract(
      input.token,
      ['function decimals() view returns (uint8)', 'function transfer(address,uint256) returns (bool)'],
      provider,
    );
    let decimals = input.decimals;
    if (decimals == null) {
      decimals = Number(await read.decimals());
    }
    const raw = parseUnits(String(input.amountUi), decimals);
    if (raw <= 0n) {
      throw new ServiceUnavailableException('Withdraw amount must be greater than zero.');
    }
    const data = read.interface.encodeFunctionData('transfer', [input.toAddress, raw]);
    return this.executeEvm(input.organizationId, input.fromAddress, input.chain, {
      to: input.token,
      data,
      value: '0',
      chainId: this.chainId(input.chain),
    });
  }

  /**
   * Ensure spender can pull `amount` of ERC-20; approve MaxUint256 when short.
   * Returns approve tx hash, or null when already sufficient.
   */
  async ensureErc20Allowance(input: {
    organizationId: string;
    chain: string;
    owner: string;
    token: string;
    spender: string;
    amount: bigint;
  }): Promise<string | null> {
    if (input.amount <= 0n) return null;
    const provider = this.getEvmProvider(input.chain);
    const read = new Contract(
      input.token,
      [
        'function allowance(address,address) view returns (uint256)',
        'function approve(address,uint256) returns (bool)',
      ],
      provider,
    );
    const current = (await read.allowance(input.owner, input.spender)) as bigint;
    if (current >= input.amount) return null;
    const data = read.interface.encodeFunctionData('approve', [input.spender, MaxUint256]);
    const { hash } = await this.executeEvm(input.organizationId, input.owner, input.chain, {
      to: input.token,
      data,
      value: '0',
      chainId: this.chainId(input.chain),
    });
    return hash;
  }

  async getEvmNativeBalance(chain: string, address: string): Promise<{
    wei: string;
    eth: number;
  }> {
    const provider = this.getEvmProvider(chain);
    const bal = await this.withRpcTimeout(provider.getBalance(address), 8_000, 'native balance');
    return {
      wei: bal.toString(),
      eth: Number(bal) / 1e18,
    };
  }

  async getErc20Balance(
    chain: string,
    owner: string,
    token: string,
  ): Promise<{ raw: string; decimals: number; ui: number } | null> {
    const provider = this.getEvmProvider(chain);
    const abi = [
      'function balanceOf(address) view returns (uint256)',
      'function decimals() view returns (uint8)',
      'function symbol() view returns (string)',
    ];
    try {
      const c = new Contract(token, abi, provider);
      const [raw, decimals] = await this.withRpcTimeout(
        Promise.all([
          c.balanceOf(owner) as Promise<bigint>,
          c.decimals() as Promise<number>,
        ]),
        8_000,
        'erc20 balance',
      );
      if (raw <= 0n) return null;
      const dec = Number(decimals);
      const ui = Number(raw) / 10 ** dec;
      return { raw: raw.toString(), decimals: dec, ui };
    } catch {
      return null;
    }
  }

  private async executeJupiter(
    organizationId: string,
    fromAddress: string,
    serializedTx: string,
    requestId: string,
  ): Promise<{ hash: string; raw?: unknown }> {
    const signed = await this.signSolanaTx(organizationId, fromAddress, serializedTx);
    const result = await this.jupiter.execute({
      signedTransaction: signed,
      requestId,
    });
    return { hash: result.signature, raw: result.raw };
  }

  private async executeSolanaRpc(
    organizationId: string,
    fromAddress: string,
    serializedTx: string,
  ): Promise<{ hash: string }> {
    const { Connection, SendTransactionError } = await import('@solana/web3.js');
    const connection = new Connection(this.solanaRpcUrl(), 'confirmed');
    const bytes = Buffer.from(serializedTx, 'base64');
    const tx = VersionedTransaction.deserialize(bytes);
    const signer = new TurnkeySolanaSigner({
      organizationId,
      client: this.turnkey.apiClient() as never,
    });
    await signer.addSignature(tx, fromAddress);
    try {
      const hash = await connection.sendTransaction(tx, {
        skipPreflight: false,
        maxRetries: 3,
      });
      return { hash };
    } catch (err) {
      if (err instanceof SendTransactionError) {
        this.logger.error(`Solana send failed: ${err.message}`);
      }
      throw err;
    }
  }

  private async signSolanaTx(
    organizationId: string,
    fromAddress: string,
    serializedTx: string,
  ): Promise<string> {
    const bytes = Buffer.from(serializedTx, 'base64');
    const tx = VersionedTransaction.deserialize(bytes);
    const signer = new TurnkeySolanaSigner({
      organizationId,
      client: this.turnkey.apiClient() as never,
    });
    await signer.addSignature(tx, fromAddress);
    return Buffer.from(tx.serialize()).toString('base64');
  }

  private async executeEvm(
    organizationId: string,
    fromAddress: string,
    chainKey: string,
    txReq: {
      to?: string;
      data?: string;
      value?: string;
      gasLimit?: string;
      chainId?: number;
    },
  ): Promise<{ hash: string }> {
    const provider = this.getEvmProvider(chainKey);
    const signer = new TurnkeyEthersSigner({
      client: this.turnkey.apiClient() as never,
      organizationId,
      signWith: fromAddress,
    }).connect(provider);

    const response = await signer.sendTransaction({
      to: txReq.to!,
      data: txReq.data,
      value: txReq.value ? BigInt(txReq.value) : 0n,
      gasLimit: txReq.gasLimit ? BigInt(txReq.gasLimit) : undefined,
      chainId: txReq.chainId ?? this.chainId(chainKey),
    });

    return { hash: response.hash };
  }

  private getEvmProvider(chainKey: string): JsonRpcProvider {
    const key = chainKey.trim().toLowerCase() || 'ethereum';
    const existing = this.evmProviders.get(key);
    if (existing) return existing;
    const chainId = this.chainId(key);
    const network = Network.from(chainId);
    const provider = new JsonRpcProvider(this.evmRpcUrl(key), network, {
      staticNetwork: network,
    });
    this.evmProviders.set(key, provider);
    return provider;
  }

  private async withRpcTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([
        promise,
        new Promise<T>((_, reject) => {
          timer = setTimeout(() => reject(new Error(`RPC timeout (${label})`)), ms);
        }),
      ]);
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  private chainId(chainKey: string): number {
    switch (chainKey) {
      case 'eth':
      case 'ethereum':
        return 1;
      case 'base':
        return 8453;
      case 'bsc':
        return 56;
      case 'robinhood':
        return 4663;
      default:
        return 4663;
    }
  }

  private evmRpcUrl(chainKey: string): string {
    const alchemy = process.env.ALCHEMY_API_KEY?.trim();
    switch (chainKey) {
      case 'robinhood':
        return (
          process.env.ROBINHOOD_RPC_URL?.trim() ||
          (alchemy
            ? `https://robinhood-mainnet.g.alchemy.com/v2/${alchemy}`
            : 'https://rpc.mainnet.chain.robinhood.com')
        );
      case 'base':
        return (
          process.env.BASE_RPC_URL?.trim() ||
          (alchemy ? `https://base-mainnet.g.alchemy.com/v2/${alchemy}` : 'https://mainnet.base.org')
        );
      case 'bsc':
        return (
          process.env.BSC_RPC_URL?.trim() ||
          (alchemy ? `https://bnb-mainnet.g.alchemy.com/v2/${alchemy}` : 'https://bsc-dataseed.binance.org')
        );
      case 'eth':
      case 'ethereum':
        return (
          process.env.ETH_RPC_URL?.trim() ||
          (alchemy
            ? `https://eth-mainnet.g.alchemy.com/v2/${alchemy}`
            : 'https://ethereum.publicnode.com')
        );
      default:
        return (
          process.env.ROBINHOOD_RPC_URL?.trim() ||
          (alchemy
            ? `https://robinhood-mainnet.g.alchemy.com/v2/${alchemy}`
            : 'https://rpc.mainnet.chain.robinhood.com')
        );
    }
  }

  private solanaRpcUrl(): string {
    const helius = process.env.HELIUS_API_KEY?.trim();
    if (helius) return `https://mainnet.helius-rpc.com/?api-key=${helius}`;
    return process.env.SOLANA_RPC_URL ?? 'https://api.mainnet-beta.solana.com';
  }
}
