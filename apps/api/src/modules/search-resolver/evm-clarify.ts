import { parseChainHint } from '../capabilities/capability.types';
import { extractEvmAddress, looksLikeEvmAddress } from '../classify/classify.types';

/**
 * True when the user already named chain and/or entity type
 * (picker rewrite or free-text hint).
 */
export function hasExplicitEvmSelection(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed) return false;
  if (parseChainHint(trimmed)) return true;
  if (/\bas\s+(wallet|token|contract)\b/i.test(trimmed)) return true;
  return false;
}

/**
 * Unmarked 0x in the message with no chain/type → must clarify before tools/LLM.
 */
export function needsEvmClarification(
  text: string,
): { needed: true; address: string } | { needed: false } {
  const address = extractEvmAddress(text) ?? (looksLikeEvmAddress(text) ? text.trim() : null);
  if (!address) return { needed: false };
  if (hasExplicitEvmSelection(text)) return { needed: false };
  return { needed: true, address };
}

export function formatEvmClarifyAssistant(input: {
  address: string;
  candidates: Array<{
    type: string;
    chain: string;
    chainId: string;
    symbol?: string;
    name?: string;
    reason?: string;
  }>;
}): string {
  const lines = [
    'I won’t guess the chain or type for this address.',
    '',
    `Address: \`${input.address}\``,
    '',
    'Pick one below (or reply like `as token IF on Robinhood` / `as wallet on Ethereum`):',
    '',
  ];
  for (const c of input.candidates.slice(0, 10)) {
    const sym = c.symbol ? ` · ${c.symbol}` : '';
    const label = `${c.type.toUpperCase()} · ${c.chain}${sym}`;
    lines.push(`- ${label}${c.reason ? ` — ${c.reason}` : ''}`);
  }
  return lines.join('\n');
}
