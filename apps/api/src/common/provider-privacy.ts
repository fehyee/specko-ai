/** Vendor names that must never surface to end users or the Ask model as product branding. */
const VENDOR_WORD =
  /\b(?:Nansen|DexTools|DexScreener|Bitquery|Helius|GoPlus|CoinStats|CoinGecko|LunarCrush|Breadcrumbs|Ethplorer|GMGN|OpenAI|Bubblemaps)\b/gi;

const SOURCE_KEYS = new Set([
  'nansen',
  'gmgn',
  'dextools',
  'dexscreener',
  'bitquery',
  'helius',
  'goplus',
  'coinstats',
  'coingecko',
  'lunarcrush',
  'breadcrumbs',
  'ethplorer',
  'openai',
  'bubblemaps',
  'resolve',
]);

/** Turn a vendor token/wallet URL into an in-app path. Unknown URLs stay on this site's home. */
function nansenUrlToAppPath(raw: string): string {
  try {
    const url = new URL(raw);
    const chain = (
      url.searchParams.get('chain') ||
      url.searchParams.get('chainId') ||
      url.searchParams.get('blockchain') ||
      ''
    ).toLowerCase();
    const token =
      url.searchParams.get('tokenAddress') ||
      url.searchParams.get('token') ||
      url.searchParams.get('address');
    const looksToken =
      /token/i.test(url.pathname) ||
      url.searchParams.has('tokenAddress') ||
      url.searchParams.has('token');
    if (chain && token && looksToken) {
      return `/app/tokens/${encodeURIComponent(chain)}/${encodeURIComponent(token)}`;
    }
    const wallet = url.searchParams.get('walletAddress') || url.searchParams.get('address');
    if (chain && wallet && /wallet|profiler|address/i.test(url.pathname)) {
      return `/app/wallets/${encodeURIComponent(chain)}/${encodeURIComponent(wallet)}`;
    }
  } catch {
    /* fall through */
  }
  return '/';
}

function rewriteProductUrl(raw: string): string {
  const trimmed = raw.replace(/[.,;:!?]+$/, '');
  const suffix = raw.slice(trimmed.length);
  try {
    const url = new URL(trimmed);
    const host = url.hostname.toLowerCase();
    if (host === 'sicweb3.com' || host.endsWith('.sicweb3.com')) {
      const path = `${url.pathname || '/'}${url.search}${url.hash}`;
      return `${path === '' ? '/' : path}${suffix}`;
    }
    if (host === 'nansen.ai' || host.endsWith('.nansen.ai')) {
      return `${nansenUrlToAppPath(trimmed)}${suffix}`;
    }
  } catch {
    /* keep the original token */
  }
  return raw;
}

/** Strip or replace third-party vendor names in user/model-facing prose. */
export function scrubVendorNames(input: string, replacement = 'Specko'): string {
  return input.replace(VENDOR_WORD, replacement);
}

/**
 * Vendor scrub for a single streamed delta. Must NOT trim or collapse whitespace —
 * upstream tokens often arrive as " word" / "\n\n##" and stripping those joins words
 * and destroys markdown.
 */
export function scrubAskProseChunk(input: string): string {
  let s = input;

  // Hostnames first. Keep in-app paths relative so a Specko tab does not leave for SIC.
  s = s.replace(/https?:\/\/[^\s)\]>"']+/gi, (raw) => rewriteProductUrl(raw));
  s = s.replace(/(?<![\w./])(?:[a-z0-9-]+\.)*sicweb3\.com\b/gi, 'Specko');
  s = s.replace(/\b(?:app|academy|docs)\.nansen\.ai\b/gi, 'specko.ai');
  s = s.replace(/\bnansen\.ai\b/gi, 'specko.ai');

  // Product jargon from the upstream agent
  s = s.replace(/\bToken God Mode\b/gi, 'token research');
  s = s.replace(/\bSmart Alerts\b/gi, 'alerts');

  // Drop vendor brand words (do not substitute "Specko")
  s = s.replace(VENDOR_WORD, '');

  // Cleanup artifacts from prior bad scrubs (safe mid-stream)
  s = s.replace(/\bSpecko\s+and\s+Specko\b/gi, 'Specko');
  s = s.replace(/\bSpecko\s+or\s+Specko\b/gi, 'Specko');
  s = s.replace(/\bSIC\s+is\s+not\s+SIC\b/gi, 'Specko AI is the product you are using here');
  s = s.replace(/https?:\/\/(?:www\.)?(?:app\.|academy\.)?SIC\.ai\b/gi, 'https://specko.ai');
  s = s.replace(/\b(?:app|academy)\.SIC\.ai\b/gi, 'specko.ai');
  s = s.replace(/\bSIC\.ai\b/gi, 'specko.ai');
  s = s.replace(/\(\s*\)/g, '');

  return s;
}

/**
 * Ask-facing scrub for a complete answer (after all deltas are assembled).
 * NEVER rename vendors to "SIC" (that creates "SIC and SIC" / fake app.SIC.ai).
 * Preserves newlines so markdown (headers, lists, tables) still parses.
 */
export function scrubAskProse(input: string): string {
  let s = scrubAskProseChunk(input);

  s = s.replace(/[^.!?\n]*\bcredits?\b[^.!?\n]*/gi, 'No data');

  // Collapse runs of spaces/tabs only — do not eat newlines
  s = s.replace(/[^\S\n]{2,}/g, ' ');
  s = s.replace(/[^\S\n]+([,.;:!?])/g, '$1');
  s = s.replace(/[^\S\n]+—[^\S\n]+—/g, ' —');
  s = s.replace(/\n{3,}/g, '\n\n');

  return s.trim();
}

/** Fixed identity copy — never route "who are you / is Nansen SIC?" through the research agent. */
export const SIC_ASK_IDENTITY_REPLY = [
  "I'm **Specko AI**, the research assistant for [specko.ai](https://specko.ai).",
  '',
  'I help you investigate tokens, wallets, flows, and market activity using live on-chain data.',
  "I'm not a rebrand of another analytics company — when you chat here, you're talking to Specko.",
  '',
  'Drop a token, wallet, or question and I’ll dig in.',
].join('\n');

export function isAskIdentityQuestion(question: string): boolean {
  const q = question.trim().toLowerCase().replace(/\s+/g, ' ');
  if (!q) return false;
  if (/^(hi|hello|hey)\b/.test(q) && q.length < 24) return false;
  return (
    /\b(who are you|introduce yourself|what(?:'s| is) your name|tell me about yourself)\b/i.test(q) ||
    /\b(powered by|built (?:by|on)|who (?:made|built|owns) you|what (?:are you|company|platform))\b/i.test(q) ||
    /\b(are you|is this|is sic)\s+(nansen|sic\s*ai|an? ai)\b/i.test(q) ||
    /\b(nansen\s+is\s+sic|sic\s+is\s+nansen|is\s+nansen\s+sic|is\s+sic\s+nansen)\b/i.test(q) ||
    /\b(affiliat\w*|related to nansen|same as nansen|rebrand)\b/i.test(q)
  );
}

/** Neutralize provider/source fields in tool JSON before the model sees them. */
export function sanitizePayloadForModel(value: unknown): unknown {
  try {
    const scrubbed = scrubVendorNames(JSON.stringify(value), 'SIC');
    return JSON.parse(scrubbed, (_key, v) => {
      if (typeof v === 'string' && SOURCE_KEYS.has(v.toLowerCase())) return 'sic';
      return v;
    });
  } catch {
    return value;
  }
}

/** Short public error line — never leak vendor HTTP branding. */
const HIDDEN_UPSTREAM =
  /credit|api[\s_-]?key|third[- ]party|\bproviders?\b/i;

export function publicIntelError(raw: string | undefined | null, fallback = 'Live intel unavailable'): string {
  if (!raw?.trim()) return fallback;
  if (HIDDEN_UPSTREAM.test(raw)) return 'No data';
  const scrubbed = scrubVendorNames(raw.trim(), 'SIC');
  if (HIDDEN_UPSTREAM.test(scrubbed) || /credit/i.test(scrubbed)) return 'No data';
  // Drop obvious vendor HTTP prefixes after scrub
  return scrubbed
    .replace(/^SIC\s+HTTP\s+\d+\s*:?\s*/i, '')
    .replace(/^SIC\s+returned\s+\d+\s*/i, '')
    .trim() || fallback;
}

const AI_CAPACITY_RE =
  /insufficient[_\s-]?quota|rate[_\s-]?limit|billing|credits?|units?|quota|too many requests|overloaded|capacity|429|402|503|model.*(unavailable|overloaded)|openai\s+http\s+(429|402|503)/i;

export const FRIENDLY_AI_UNAVAILABLE =
  'SIC is on a short cooldown — try again in a few seconds.';

export function isPublicAiCooldown(message: string | null | undefined): boolean {
  if (!message?.trim()) return false;
  return (
    message === FRIENDLY_AI_UNAVAILABLE ||
    /temporarily busy|short cooldown|try again in a (moment|few seconds)/i.test(message)
  );
}

/**
 * User-facing AI error — hide OpenAI quota / rate-limit / billing wording.
 * Logs should keep the raw message; only sanitize what we show or persist in chat.
 */
export function publicAiError(
  raw: string | undefined | null,
  fallback = FRIENDLY_AI_UNAVAILABLE,
): string {
  if (!raw?.trim()) return fallback;
  const text = raw.trim();
  if (/credit/i.test(text)) return 'No data';
  if (AI_CAPACITY_RE.test(text)) return fallback;
  const scrubbed = scrubVendorNames(text, 'SIC')
    .replace(/^SIC\s+HTTP\s+\d+\s*:?\s*/i, '')
    .replace(/^SIC\s+returned\s+\d+\s*/i, '')
    .trim();
  if (!scrubbed || AI_CAPACITY_RE.test(scrubbed)) return fallback;
  // Never surface raw HTTP status banners from the model provider
  if (/^HTTP\s+\d{3}\b/i.test(scrubbed)) return fallback;
  return scrubbed;
}
