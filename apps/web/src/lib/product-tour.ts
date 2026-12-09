export type TourStep = {
  id: string;
  /** Matches `data-tour` on the target. Omit for a floating card with no spotlight. */
  target?: string;
  title: string;
  body: string;
  /**
   * `nav` prefers the sidebar/bottom-tab target.
   * `float` always uses a centered card.
   * Default: spotlight when the target exists, otherwise float.
   */
  prefer?: 'nav' | 'float';
  /** Desktop-only step (e.g. sidebar-only controls). */
  desktopOnly?: boolean;
  /** Mobile-only step. */
  mobileOnly?: boolean;
  /** When set, the step is skipped unless this feature flag is enabled. */
  featureKey?: string;
};

export type PageTour = {
  id: string;
  /** Pathname match: exact string or prefix (ends with /*). */
  match: string | string[];
  title: string;
  steps: TourStep[];
};

/** Targets that exist in the mobile bottom bar. */
export const MOBILE_TOUR_NAV_TARGETS = new Set([
  'nav-ask',
  'nav-graph',
  'nav-social',
  'nav-portfolio',
]);

export const PAGE_TOURS: PageTour[] = [
  {
    id: 'home',
    match: '/app',
    title: 'Home',
    steps: [
      {
        id: 'welcome',
        target: 'welcome',
        title: 'Home',
        body: 'Your desk for what the market is doing today. Other pages have their own short tour the first time you open them.',
      },
      {
        id: 'customize',
        target: 'customize',
        title: 'Customize Dashboard',
        body: 'Choose which panels stay on this page.',
      },
      {
        id: 'new-research',
        target: 'new-research',
        title: 'New Research',
        body: 'Start a case from here.',
      },
      {
        id: 'market',
        target: 'market',
        title: 'Market overview',
        body: 'Movers and the numbers across the market.',
      },
      {
        id: 'smart-money',
        target: 'smart-money',
        title: 'Smart Money',
        body: 'What larger traders are doing.',
      },
      {
        id: 'suggestions',
        target: 'suggestions',
        title: 'Suggested research',
        body: 'Cards Specko AI thinks are worth a look.',
      },
      {
        id: 'recent',
        target: 'recent',
        title: 'Recent investigations',
        body: 'Cases you already opened.',
      },
      {
        id: 'search',
        target: 'search',
        title: 'Search',
        body: 'Look up a token, a wallet, or a question.',
      },
      {
        id: 'account',
        target: 'account',
        title: 'Account',
        body: 'Your profile menu — Settings, Learn about, and Upgrade live here.',
      },
    ],
  },
  {
    id: 'settings',
    match: '/app/settings',
    title: 'Settings',
    steps: [
      {
        id: 'settings-intro',
        prefer: 'float',
        title: 'Settings',
        body: 'Account security and connections. Set your public tag, password, authenticator, and Telegram bot here.',
      },
      {
        id: 'settings-tag',
        target: 'settings-tag',
        title: 'Public tag',
        body: 'Your @tag on Conviction callouts — never a full name or wallet address.',
      },
      {
        id: 'settings-2fa',
        target: 'settings-2fa',
        title: 'Two-factor authentication',
        body: 'Turn on an authenticator app. When it is on, withdrawals ask for a 6-digit code before funds leave your trading wallet.',
      },
      {
        id: 'settings-telegram',
        target: 'settings-telegram',
        title: 'Telegram bot',
        body: 'Connect your Telegram account: tap Connect, open the bot link, then Start. SIC can send alerts and callouts to your chat. Unlink anytime.',
      },
      {
        id: 'settings-tour-replay',
        target: 'settings-tour-replay',
        title: 'Replay tours',
        body: 'Replay this page’s tour anytime — or open another page to see its first-visit walkthrough again after you reset it here.',
      },
    ],
  },
  {
    id: 'portfolio',
    match: ['/app/portfolio', '/app/trade'],
    title: 'Portfolio',
    steps: [
      {
        id: 'portfolio-intro',
        prefer: 'float',
        title: 'Portfolio',
        body: 'One hub for custody trading: SIC Trade chat, cross-chain Swap, Auto Trade (soon), and Conviction Call-out. Funds stay in your SIC wallet — no wallet connect.',
      },
      {
        id: 'portfolio-tabs',
        target: 'portfolio-tabs',
        title: 'Modes',
        body: 'SIC Trade runs plain-language orders. Swap moves assets across chains. Auto Trade is coming. Conviction Call-out publishes verified buys without revealing your wallet.',
      },
      {
        id: 'portfolio-chain',
        target: 'portfolio-chain',
        title: 'Chain',
        body: 'Quotes and fills use this chain. Robinhood is first — also Solana, Ethereum, and BNB.',
        featureKey: 'trade_execution',
      },
      {
        id: 'portfolio-chat',
        target: 'portfolio-chat',
        title: 'Trade thread',
        body: 'SIC replies with quote cards here. Every fill needs your confirm — nothing executes until you approve.',
        featureKey: 'trade_execution',
      },
      {
        id: 'portfolio-prompts',
        target: 'portfolio-prompts',
        title: 'Example commands',
        body: 'Tap a chip to paste a ready-made buy, sell, limit, TP/SL, or withdraw command for the active chain.',
        featureKey: 'trade_execution',
      },
      {
        id: 'portfolio-composer',
        target: 'portfolio-composer',
        title: 'Composer',
        body: 'Type what to trade in plain language, or edit a chip. Fees show on the confirm card before execution.',
        featureKey: 'trade_execution',
      },
      {
        id: 'portfolio-rail',
        target: 'portfolio-rail',
        title: 'Wallet & orders',
        body: 'Deposit, balances, open orders, and copy tasks live in this rail. Use it to fund the account and watch open work.',
        featureKey: 'trade_execution',
        desktopOnly: true,
      },
      {
        id: 'portfolio-mobile-tabs',
        target: 'portfolio-mobile-tabs',
        title: 'Chat · Orders · Wallet',
        body: 'On mobile, switch between the trade chat, open orders, and wallet / deposit views.',
        featureKey: 'trade_execution',
        mobileOnly: true,
      },
      {
        id: 'portfolio-swap',
        target: 'portfolio-swap',
        title: 'Cross-chain Swap',
        body: 'Open the Swap tab to move between your SIC custody wallets. Paste a contract address to pick tokens that are not in the default list.',
        featureKey: 'trade_execution',
      },
      {
        id: 'portfolio-conviction',
        target: 'portfolio-conviction',
        title: 'Conviction Call-out',
        body: 'Open Conviction Call-out to manage public cards. After a buy in SIC Trade, tap Call out on the fill — wallet and tx hash stay private.',
        featureKey: 'trade_execution',
      },
      {
        id: 'conviction-tabs',
        target: 'conviction-tabs',
        title: 'My call-outs & Leaderboard',
        body: 'Your published cards live under My call-outs. Leaderboard ranks community call-outs by performance.',
        featureKey: 'trade_execution',
      },
      {
        id: 'conviction-create-link',
        target: 'conviction-create-link',
        title: 'Call out a position',
        body: 'Jump back to SIC Trade to fill a buy, then publish. Set your @tag in Settings first — callouts never show a full name.',
        featureKey: 'trade_execution',
      },
      {
        id: 'conviction-list',
        target: 'conviction-list',
        title: 'Your cards',
        body: 'Each card is a shareable public proof. Share the link, post to Telegram, or revoke to kill the public URL.',
        featureKey: 'trade_execution',
      },
    ],
  },
  {
    id: 'ask',
    match: '/app/ask',
    title: 'Specko AI Chat',
    steps: [
      {
        id: 'ask-intro',
        prefer: 'float',
        title: 'Specko AI Chat',
        body: 'Ask about tokens and wallets in plain language. SIC pulls live data and keeps the thread.',
      },
      {
        id: 'ask-composer',
        target: 'ask-composer',
        title: 'Ask here',
        body: 'Type a question or paste an address. Follow-ups stay in this conversation.',
      },
    ],
  },
  {
    id: 'graph',
    match: '/app/graph',
    title: 'Graph Maps',
    steps: [
      {
        id: 'graph-intro',
        prefer: 'float',
        title: 'Graph Maps',
        body: 'Relationship maps from a wallet or token. Expand links, find paths between addresses, and pin a snapshot into an investigation.',
      },
      {
        id: 'graph-seed',
        target: 'graph-seed',
        title: 'Seed the map',
        body: 'Pick token or wallet, choose a chain, paste an address, then Seed & expand to load the first neighborhood.',
      },
      {
        id: 'graph-canvas',
        target: 'graph-canvas',
        title: 'Map canvas',
        body: 'Pan and zoom the graph. Click a node to inspect it in the side panel.',
      },
      {
        id: 'graph-sidebar',
        target: 'graph-sidebar',
        title: 'Selected node',
        body: 'Expand counterparties, holders, or flow. Open Hub, Investigate, Watch, or set path From/To from here.',
      },
      {
        id: 'graph-path',
        target: 'graph-path',
        title: 'Path finding',
        body: 'Set From and To. Session path uses nodes already on the map; Find path runs on-chain tracing.',
      },
      {
        id: 'graph-toolbar',
        target: 'graph-toolbar',
        title: 'Save & risk',
        body: 'Risk color flags suspicious nodes. Export downloads a snapshot. Pin to case attaches the map to an investigation.',
      },
    ],
  },
  {
    id: 'social',
    match: '/app/social',
    title: 'News Pulse',
    steps: [
      {
        id: 'social-intro',
        prefer: 'float',
        title: 'News Pulse',
        body: 'Social heat, the token screener, and wallet lookup in one desk — not a live X/Telegram firehose.',
      },
      {
        id: 'social-tabs',
        target: 'social-tabs',
        title: 'Desk tabs',
        body: 'News Pulse is the heat map. SIC Screener ranks pairs by chain. Wallets opens address lookup.',
      },
      {
        id: 'social-snapshot',
        target: 'social-snapshot',
        title: 'Market mood',
        body: 'Fear & greed, hot-token count, and social heat for the chain you selected.',
      },
      {
        id: 'social-filters',
        target: 'social-filters',
        title: 'Find a token',
        body: 'Search ticker or name, filter by chain, and sort the board before you dig into a tile.',
      },
      {
        id: 'social-heatmap',
        target: 'social-heatmap',
        title: 'Heat map',
        body: 'Open the quick heat map popup, then tap a tile for topic detail — crowd vs smart-money style signals for that name.',
      },
      {
        id: 'social-watchlist-heat',
        target: 'social-watchlist-heat',
        title: 'Watchlist heat',
        body: 'Tokens from your watchlists scored for attention and sentiment. Add names under Watchlists first.',
      },
    ],
  },
  {
    id: 'investigate',
    match: '/app/investigations',
    title: 'Investigate',
    steps: [
      {
        id: 'investigate-intro',
        prefer: 'float',
        title: 'Investigate',
        body: 'A dedicated case: chat, evidence, and history for one target.',
      },
      {
        id: 'investigate-cases',
        target: 'investigate-cases',
        title: 'Cases',
        body: 'Your investigation list. Open one or start a new case.',
      },
    ],
  },
  {
    id: 'alerts',
    match: '/app/alerts',
    title: 'Smart Alerts',
    steps: [
      {
        id: 'alerts-intro',
        prefer: 'float',
        title: 'Smart Alerts',
        body: 'Rules on smart money, watchlist moves, investigations, risk spikes, and graph paths. Fires land in your in-app inbox — email and webhooks optional.',
      },
      {
        id: 'alerts-actions',
        target: 'alerts-actions',
        title: 'Run & clear',
        body: 'Run now evaluates rules immediately. Mark all read clears unread dots in the inbox.',
      },
      {
        id: 'alerts-tabs',
        target: 'alerts-tabs',
        title: 'Inbox vs Rules',
        body: 'Inbox shows fired events with links into the app. Rules lists the definitions you can pause, enable, or delete.',
      },
      {
        id: 'alerts-inbox',
        target: 'alerts-inbox',
        title: 'Inbox',
        body: 'Filter unread only. Open an event to jump to the token, graph, or investigation it referenced.',
      },
      {
        id: 'alerts-rules',
        target: 'alerts-rules',
        title: 'Your rules',
        body: 'Pause noisy rules, re-enable later, or delete ones you no longer need. Last-fired time shows when a rule last hit.',
      },
      {
        id: 'alerts-create',
        target: 'alerts-create',
        title: 'New rule',
        body: 'Pick a source, set thresholds, and optionally email or webhook. Switch to the Rules tab if you do not see this form yet.',
      },
    ],
  },
  {
    id: 'watchlists',
    match: '/app/watchlists',
    title: 'Watchlists',
    steps: [
      {
        id: 'watchlists-intro',
        prefer: 'float',
        title: 'Watchlists',
        body: 'Save tokens and wallets you want to track across the app.',
      },
      {
        id: 'watchlists-board',
        target: 'watchlists-board',
        title: 'Lists',
        body: 'Create lists and add addresses from here.',
      },
    ],
  },
];

export const PRODUCT_TOUR_REPLAY_EVENT = 'sic-product-tour-replay';

export function matchPageTour(pathname: string): PageTour | null {
  const path = pathname.replace(/\/$/, '') || '/';
  for (const tour of PAGE_TOURS) {
    const patterns = Array.isArray(tour.match) ? tour.match : [tour.match];
    for (const pattern of patterns) {
      if (pattern.endsWith('/*')) {
        const prefix = pattern.slice(0, -1);
        if (path === prefix.slice(0, -1) || path.startsWith(prefix)) return tour;
      } else if (path === pattern) {
        return tour;
      }
    }
  }
  // Nested list hubs (e.g. /app/tokens/sol/…) keep the parent tour id for completion,
  // but we only auto-start on the exact list route above.
  return null;
}

export function filterTourSteps(
  steps: TourStep[],
  enabledKeys: string[] | undefined,
  desktop: boolean,
): TourStep[] {
  return steps.filter((step) => {
    if (step.desktopOnly && !desktop) return false;
    if (step.mobileOnly && desktop) return false;
    if (!step.featureKey) return true;
    if (!enabledKeys) return false;
    return enabledKeys.includes(step.featureKey);
  });
}

export function isPageTourCompleted(
  pages: Record<string, string> | null | undefined,
  pageId: string,
  legacyHomeCompletedAt?: string | null,
): boolean {
  if (pages?.[pageId]) return true;
  if (pageId === 'home' && legacyHomeCompletedAt) return true;
  return false;
}

export function dispatchTourReplay(pageId?: string) {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent(PRODUCT_TOUR_REPLAY_EVENT, { detail: { page: pageId } }),
  );
}
