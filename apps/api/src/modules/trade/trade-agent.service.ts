import { Injectable } from '@nestjs/common';

export type TradeCardType =
  | 'quote_card'
  | 'confirm_card'
  | 'execution_result'
  | 'order_update'
  | 'account_notice'
  | 'error';

export type TradeAssistantReply = {
  content: string;
  metadata?: {
    cardType?: TradeCardType;
    card?: Record<string, unknown>;
  };
};

function normalizeTradeTypos(text: string): string {
  return text
    .toLowerCase()
    .replace(/\bselll+\b/g, 'sell')
    .replace(/\bbuyy+\b/g, 'buy')
    .replace(/\bswapp+\b/g, 'swap');
}

function nativeLabel(chain?: string): string {
  const c = (chain || 'sol').toLowerCase();
  if (c === 'bsc') return 'BNB';
  if (c === 'eth' || c === 'robinhood') return 'ETH';
  return 'SOL';
}

function chainHint(chain?: string): string {
  const c = (chain || 'sol').toLowerCase();
  if (c === 'robinhood') return ' on robinhood';
  if (c === 'eth') return ' on eth';
  if (c === 'bsc') return ' on bsc';
  return '';
}

/** Helpful reply when we recognize trade intent but cannot parse an executable command. */
export function guideUnsupportedTradeCommand(
  content: string,
  chain?: string,
): TradeAssistantReply {
  const lower = normalizeTradeTypos(content.trim());
  const native = nativeLabel(chain);
  const hint = chainHint(chain);
  const examples = [
    `Show my balances`,
    `Buy 0.01 ${native} of USDC${hint}`,
    `Sell 100% of USDC${hint}`,
    `Sell 50% of <TOKEN_MINT_OR_0x…>${hint}`,
    `Limit sell <TOKEN> at $1 sell 50%${hint}`,
    `Set TP 2x SL -30% on <TOKEN>${hint}`,
  ];

  const wantsSellAll =
    /\b(sell|close|exit|liquidate|flatten|dump|offload)\b/.test(lower) &&
    (/\b(all|everything|entire|whole)\b/.test(lower) ||
      /\b(positions?|holdings?|bags?|portfolio)\b/.test(lower));

  if (wantsSellAll) {
    return {
      content: [
        `I can’t sell **all positions in one command** yet — each sell needs a **token** and a **size**.`,
        ``,
        `Try this instead:`,
        `1. \`Show my balances\` — see what you hold`,
        `2. Sell one bag at a time, e.g. \`Sell 100% of USDC${hint}\` or \`Sell 100% of <MINT>${hint}\``,
        ``,
        `Commands I understand:`,
        ...examples.map((e) => `- \`${e}\``),
      ].join('\n'),
      metadata: {
        cardType: 'account_notice',
        card: { kind: 'command_guide', topic: 'sell_all' },
      },
    };
  }

  const wantsSell = /\b(sell|dump|exit)\b/.test(lower);
  const wantsBuy = /\b(buy|long)\b/.test(lower);
  const wantsSwap = /\b(swap|trade|market)\b/.test(lower);
  const hasPercent = /\d+(?:\.\d+)?\s*%/.test(lower) && !lower.includes('slippage');
  const hasAmount = /\d+(?:\.\d+)?\s*(sol|eth|bnb|usdc|usdt|usdg)\b/.test(lower);
  const hasToken =
    /\b(0x[a-f0-9]{40})\b/i.test(content) ||
    /\b([1-9A-HJ-NP-Za-km-z]{32,44})\b/.test(content) ||
    /\b(usdc|usdt|usdg)\b/.test(lower);

  if (wantsSell && !hasPercent && !hasAmount) {
    return {
      content: [
        `I need a **size** to sell — either a % of the bag or an amount.`,
        ``,
        `Examples:`,
        `- \`Sell 100% of USDC${hint}\``,
        `- \`Sell 50% of <TOKEN_MINT_OR_0x…>${hint}\``,
        `- \`Sell 0.01 ${native} of USDC${hint}\` (if you’re selling native into a token pair — prefer % sells for token bags)`,
        ``,
        `Tip: \`Show my balances\` first if you’re unsure what you hold.`,
      ].join('\n'),
      metadata: {
        cardType: 'account_notice',
        card: { kind: 'command_guide', topic: 'sell_needs_size' },
      },
    };
  }

  if (wantsSell && (hasPercent || hasAmount) && !hasToken) {
    return {
      content: [
        `Almost — say **which token** to sell.`,
        ``,
        `Examples:`,
        `- \`Sell 100% of USDC${hint}\``,
        `- \`Sell 50% of <TOKEN_MINT_OR_0x…>${hint}\``,
      ].join('\n'),
      metadata: {
        cardType: 'account_notice',
        card: { kind: 'command_guide', topic: 'sell_needs_token' },
      },
    };
  }

  if (wantsBuy && !hasAmount) {
    return {
      content: [
        `I need a **spend amount** to buy, e.g. how much ${native} (or USDC) to spend.`,
        ``,
        `Examples:`,
        `- \`Buy 0.01 ${native} of USDC${hint}\``,
        `- \`Buy 0.01 ${native} of <TOKEN_MINT_OR_0x…>${hint}\``,
      ].join('\n'),
      metadata: {
        cardType: 'account_notice',
        card: { kind: 'command_guide', topic: 'buy_needs_amount' },
      },
    };
  }

  if (wantsBuy && hasAmount && !hasToken) {
    return {
      content: [
        `Almost — say **which token** to buy (ticker like USDC, or paste a mint / 0x address).`,
        ``,
        `Example: \`Buy 0.01 ${native} of USDC${hint}\``,
      ].join('\n'),
      metadata: {
        cardType: 'account_notice',
        card: { kind: 'command_guide', topic: 'buy_needs_token' },
      },
    };
  }

  if (wantsSell || wantsBuy || wantsSwap) {
    return {
      content: [
        `I recognized a trade, but couldn’t parse that phrasing into a quote.`,
        ``,
        `Use one of these shapes:`,
        ...examples.map((e) => `- \`${e}\``),
      ].join('\n'),
      metadata: {
        cardType: 'account_notice',
        card: { kind: 'command_guide', topic: 'trade_unparsed' },
      },
    };
  }

  return {
    content: [
      `Tell me what to trade in plain language. I understand commands like:`,
      ...examples.map((e) => `- \`${e}\``),
      ``,
      `Also: \`Show my open orders\`, \`Withdraw 0.01 ${native} to <ADDRESS>\`.`,
    ].join('\n'),
    metadata: {
      cardType: 'account_notice',
      card: { kind: 'command_guide', topic: 'general' },
    },
  };
}

@Injectable()
export class TradeAgentService {
  handleUserMessage(input: {
    content: string;
    chain?: string;
    gmgnConfigured: boolean;
    gmgnCanExecute: boolean;
    accountStatus: string;
    wallets: Array<{ chain: string; address: string }>;
  }): TradeAssistantReply {
    const text = input.content.trim();
    const lower = normalizeTradeTypos(text);

    if (input.accountStatus === 'PENDING_SETUP') {
      return {
        content:
          'Your Specko Trade account is not active yet. Enable trading to provision your SIC trading wallet, then deposit funds before your first swap.',
        metadata: {
          cardType: 'account_notice',
          card: {
            kind: 'setup_required',
            title: 'Enable Specko Trade',
            body: 'SIC trading wallet required. Deposit native gas + quote asset before trading.',
          },
        },
      };
    }

    if (input.accountStatus === 'SUSPENDED') {
      return {
        content:
          'Your trading wallet needs to be re-enabled. Click **Enable Specko Trade** in the wallet panel, then deposit before trading.',
        metadata: {
          cardType: 'account_notice',
          card: {
            kind: 'setup_required',
            title: 'Re-enable Specko Trade',
            body: 'Enable again to provision a fresh SIC trading wallet.',
          },
        },
      };
    }

    if (/\b(balance|balances|holdings|portfolio)\b/.test(lower)) {
      return {
        content:
          'I could not load balances yet. Make sure Specko Trade is enabled, then try again — or use the Balances dropdown in the account rail.',
        metadata: {
          cardType: 'account_notice',
          card: { kind: 'balances_unavailable' },
        },
      };
    }

    if (/\b(open order|orders|limit order|my orders)\b/.test(lower)) {
      return {
        content: 'No open orders yet. Place a limit or strategy order by describing it in chat.',
        metadata: { cardType: 'order_update', card: { orders: [] } },
      };
    }

    if (/\b(copy|mirror|follow wallet)\b/.test(lower)) {
      return {
        content:
          'Copy trade isn’t armed from chat yet. Use a clear target wallet + size rules when that lane ships — for now try market / limit sells instead.',
        metadata: {
          cardType: 'account_notice',
          card: { kind: 'command_guide', topic: 'copy_trade' },
        },
      };
    }

    if (/\b(deposit|fund|address|qr)\b/.test(lower)) {
      return {
        content:
          'Open **Deposit** in the account rail for your chain address + QR. After funding, say `Show my balances`.',
        metadata: {
          cardType: 'account_notice',
          card: { kind: 'deposit_info_stub', chain: input.chain ?? null },
        },
      };
    }

    if (/\b(withdraw|send out|cash out)\b/.test(lower)) {
      const native = nativeLabel(input.chain);
      return {
        content: `To withdraw, say e.g. \`Withdraw 0.1 ${native} to YOUR_ADDRESS\` (destination must be allowlisted).`,
        metadata: {
          cardType: 'account_notice',
          card: {
            kind: 'withdraw_setup',
            status: 'draft',
            executable: false,
            note: 'No confirm step until amount + destination parse.',
          },
        },
      };
    }

    return guideUnsupportedTradeCommand(text, input.chain);
  }
}
