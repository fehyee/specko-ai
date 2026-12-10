import type { ComponentType, SVGProps } from 'react';
import {
  ArrowLeftRight,
  Bell,
  Flag,
  LayoutDashboard,
  Repeat,
  Settings,
  Sparkles,
  Star,
  Wallet,
} from 'lucide-react';

import {
  AiChatIcon,
  AutoTradingIcon,
  GraphMapsIcon,
  InvestigateIcon,
  PortfolioIcon,
  ScreenerIcon,
} from '@/components/icons/product-icons';

type NavIcon = ComponentType<SVGProps<SVGSVGElement>>;

export type AppNavItem = {
  href: string;
  /** Sidebar label. Short inside a section. */
  label: string;
  /** Tooltip and accessible name when `label` is shortened. */
  fullLabel?: string;
  icon: NavIcon;
  badge?: number;
  /** Shown in mobile bottom nav */
  mobile?: boolean;
  /** Keep the route for mobile, but leave it out of the desktop sidebar. */
  sidebar?: boolean;
  /** Short label for narrow bottom tabs (defaults to `label`) */
  mobileLabel?: string;
  /** Requires this platform feature flag key */
  featureKey?: string;
};

export type AppNavSection = {
  id: string;
  label: string;
  icon: NavIcon;
  items: AppNavItem[];
};

export type AppNavBlock =
  | { kind: 'item'; item: AppNavItem }
  | { kind: 'section'; section: AppNavSection };

export const APP_NAV_BLOCKS: AppNavBlock[] = [
  {
    kind: 'item',
    item: {
      href: '/app',
      label: 'Home',
      icon: LayoutDashboard,
      mobile: true,
    },
  },
  {
    kind: 'item',
    item: { href: '/app/ask', label: 'Specko AI Chat', mobileLabel: 'Specko AI', icon: AiChatIcon, mobile: true },
  },
  {
    kind: 'item',
    item: { href: '/app/graph', label: 'Graph Maps', mobileLabel: 'Graph maps', icon: GraphMapsIcon, mobile: true },
  },
  {
    kind: 'item',
    item: {
      href: '/app/investigations',
      label: 'Investigate',
      icon: InvestigateIcon,
    },
  },
  {
    kind: 'section',
    section: {
      id: 'portfolio',
      label: 'Portfolio',
      icon: PortfolioIcon,
      items: [
        {
          href: '/app/portfolio',
          label: 'Trade',
          fullLabel: 'Specko Trade',
          icon: ArrowLeftRight,
          featureKey: 'trade_execution',
          mobile: true,
          mobileLabel: 'Portfolio',
        },
        {
          href: '/app/portfolio?mode=swap',
          label: 'Swap',
          icon: Repeat,
          featureKey: 'trade_execution',
        },
        {
          href: '/app/portfolio?mode=auto',
          label: 'Auto Trade',
          icon: AutoTradingIcon,
          featureKey: 'trade_execution',
        },
      ],
    },
  },
  {
    kind: 'item',
    item: {
      href: '/app/social?mode=screener',
      label: 'Screener',
      icon: ScreenerIcon,
    },
  },
  {
    kind: 'item',
    item: {
      href: '/app/social?mode=wallets',
      label: 'Wallets',
      icon: Wallet,
    },
  },
  {
    kind: 'item',
    item: { href: '/app/alerts', label: 'Smart Alerts', icon: Bell },
  },
  {
    kind: 'item',
    item: { href: '/app/watchlists', label: 'Watchlists', icon: Star },
  },
  {
    kind: 'item',
    item: { href: '/app/settings#report-problem', label: 'Report a problem', icon: Flag },
  },
  {
    kind: 'item',
    item: { href: '/app/settings', label: 'Settings', icon: Settings },
  },
];

export function flattenNavBlocks(blocks: AppNavBlock[]): AppNavItem[] {
  return blocks.flatMap((block) => (block.kind === 'item' ? [block.item] : block.section.items));
}

export const APP_NAV: AppNavItem[] = flattenNavBlocks(APP_NAV_BLOCKS);

/** Bottom-tab order. Desktop sidebar order stays as declared above. */
const MOBILE_NAV_HREFS = ['/app', '/app/ask', '/app/graph', '/app/portfolio'] as const;

export const MOBILE_NAV = MOBILE_NAV_HREFS.flatMap((href) => {
  const item = APP_NAV.find((entry) => entry.href === href && entry.mobile);
  return item ? [item] : [];
});

export function navItemName(item: AppNavItem) {
  return item.fullLabel ?? item.label;
}

/**
 * Active match for sidebar links. Supports query modes like `/app/portfolio?mode=swap`.
 * `search` is the current location search string (with or without leading `?`).
 */
export function isNavActive(pathname: string, href: string, search = '') {
  const [pathPart, queryPart] = href.split('?');
  const path = pathPart || '/';
  const hashIdx = path.indexOf('#');
  const pathOnly = hashIdx >= 0 ? path.slice(0, hashIdx) : path;

  if (pathOnly === '/app') return pathname === '/app';

  if (pathname !== pathOnly && !pathname.startsWith(`${pathOnly}/`)) return false;

  const have = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);

  if (!queryPart) {
    // Default portfolio trade desk — active when mode is missing or `trade`.
    if (pathOnly === '/app/portfolio') {
      const mode = have.get('mode');
      return !mode || mode === 'trade';
    }
    // Bare /app/social defaults to screener (should redirect, but guard anyway).
    if (pathOnly === '/app/social') {
      const mode = have.get('mode');
      return !mode || mode === 'screener' || mode === 'news';
    }
    return true;
  }

  const want = new URLSearchParams(queryPart);
  for (const [key, value] of want.entries()) {
    if (have.get(key) !== value) return false;
  }
  return true;
}

export function filterNavByFlags(items: AppNavItem[], enabledKeys?: string[]) {
  if (!enabledKeys) return items.filter((item) => !item.featureKey);
  return items.filter((item) => !item.featureKey || enabledKeys.includes(item.featureKey));
}

/** Drop flagged links, and drop a section when every page inside it is hidden. */
export function filterNavBlocks(blocks: AppNavBlock[], enabledKeys?: string[]): AppNavBlock[] {
  const out: AppNavBlock[] = [];
  for (const block of blocks) {
    if (block.kind === 'item') {
      const [item] = filterNavByFlags([block.item], enabledKeys);
      if (item) out.push({ kind: 'item', item });
      continue;
    }
    const items = filterNavByFlags(block.section.items, enabledKeys);
    if (items.length === 0) continue;
    out.push({ kind: 'section', section: { ...block.section, items } });
  }
  return out;
}

export { Sparkles };
