/** Upstream setup, billing, and vendor wording must never reach the product. */
/** Hide vendor plumbing — CoinGecko attribution is allowed (hackathon requirement). */
const HIDDEN_UPSTREAM =
  /credit|api[\s_-]?key|third[- ]party|\bproviders?\b|nansen|dextools|dexscreener|bitquery|helius|coinstats|lunarcrush|openai|gmgn|bubblemaps|breadcrumbs/i;
// CoinGecko is intentionally allowed through for hackathon attribution.

export function publicDataNote(
  message: string | null | undefined,
  fallback = 'No data',
): string {
  const text = message?.trim() ?? '';
  if (!text) return fallback;
  if (HIDDEN_UPSTREAM.test(text)) return 'No data';
  return text;
}
