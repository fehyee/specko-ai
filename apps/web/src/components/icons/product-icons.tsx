import type { SVGProps } from 'react';

type IconProps = SVGProps<SVGSVGElement>;

function ProductIcon({ strokeWidth: _strokeWidth, children, ...props }: IconProps) {
  return (
    <svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" aria-hidden {...props}>
      {children}
    </svg>
  );
}

export function AiChatIcon(props: IconProps) {
  return (
    <ProductIcon {...props}>
      <g fill="currentColor">
        <path d="M25 4c-2 15-6 19-21 21 15 2 19 6 21 21 2-15 6-19 21-21C31 23 27 19 25 4Z" />
        <path d="M48 32c-1.3 10-4.7 13.4-15 15 10.3 1.6 13.7 5 15 15 1.6-10 5-13.4 15-15-10-1.6-13.4-5-15-15Z" />
      </g>
    </ProductIcon>
  );
}

export function AutoTradingIcon(props: IconProps) {
  return (
    <ProductIcon {...props}>
      <g fill="currentColor">
        <circle cx="32" cy="5" r="3.5" />
        <path d="M30.5 7h3v5h-3z" />
        <path
          fillRule="evenodd"
          d="M12 33v-2a20 20 0 0 1 40 0v2c3 0 5 3 5 6v12a3.8 3.8 0 1 1-3 0V40l-2 1v5c0 8-6 13-14 13H26c-8 0-14-5-14-13v-5l-2-1v11a3.8 3.8 0 1 1-3 0V39c0-3 2-6 5-6Zm6-4c0-7 6-12 14-12s14 5 14 12c0 4-3 6-7 6H25c-4 0-7-2-7-6Zm16 12a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3Zm5 0a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3Zm5 0a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3Z"
        />
        <circle cx="25" cy="27" r="2.8" />
        <circle cx="39" cy="27" r="2.8" />
        <path d="M24 61h16c-1 3-4 3-8 3s-7 0-8-3Z" />
      </g>
    </ProductIcon>
  );
}

export function CalloutsIcon(props: IconProps) {
  return (
    <ProductIcon {...props}>
      <g fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
        <path d="m18 39 4 12c1 3 4 4 7 3l3-1-5-15M16 24l-4 1a9 9 0 0 0 5 17l4-1" />
        <path d="M16 24C26 20 32 14 39 7l10 38c-10-3-18-4-28-4Z" />
        <path d="m39 7 3-1 10 39-3 1M50 12l5-5M54 23l7-2M56 34l6 1" />
      </g>
    </ProductIcon>
  );
}

export function GraphMapsIcon(props: IconProps) {
  return (
    <ProductIcon {...props}>
      <path fill="currentColor" d="M29 5A27 27 0 1 0 48.1 51.1L29 32Z" />
      <path fill="currentColor" opacity=".78" d="M33 5v24h26A27 27 0 0 0 33 5Z" />
      <path fill="currentColor" opacity=".58" d="M35 33l16 16a27 27 0 0 0 8-16Z" />
    </ProductIcon>
  );
}

export function InvestigateIcon(props: IconProps) {
  return (
    <ProductIcon {...props}>
      <g fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
        <path d="M8 27C8 15 16 7 28 7c6 0 11 2 15 6M6 21C9 10 17 3 28 3c8 0 14 3 19 8M12 35v-9c0-10 6-15 16-15 7 0 12 3 15 8M7 31v9M12 40v7M17 47c2-7 1-13 1-20 0-6 4-10 10-10 4 0 7 1 9 4M22 51c3-9 2-15 2-23 0-3 1-5 4-5M29 32c0 8 0 16-3 22M33 47l-1 5" />
        <circle cx="41" cy="34" r="12" />
        <path d="m50 43 10 11" strokeWidth="4" />
      </g>
    </ProductIcon>
  );
}

export function NewsPulseIcon(props: IconProps) {
  return (
    <ProductIcon {...props}>
      <g fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
        <path d="M53 28A25 25 0 1 0 28 56M29 6c-8 6-12 15-12 25s4 19 12 25M29 6c8 6 12 14 12 23M4 31h25M10 16h38M9 45h17M29 6v50" />
      </g>
      <path
        fill="currentColor"
        fillRule="evenodd"
        d="M35 31h22a5 5 0 0 1 5 5v15a5 5 0 0 1-5 5H43l-8 6v-6a5 5 0 0 1-5-5V36a5 5 0 0 1 5-5Zm2 11a2 2 0 1 0 0 4 2 2 0 0 0 0-4Zm9 0a2 2 0 1 0 0 4 2 2 0 0 0 0-4Zm9 0a2 2 0 1 0 0 4 2 2 0 0 0 0-4Z"
      />
    </ProductIcon>
  );
}

export function PortfolioIcon(props: IconProps) {
  return (
    <ProductIcon {...props}>
      <g fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
        <path d="M22 18v-5a5 5 0 0 1 5-5h10a5 5 0 0 1 5 5v5" />
        <rect x="5" y="18" width="54" height="38" rx="6" />
        <path d="M5 29 27 39m10 0 22-10" />
        <rect x="27" y="33" width="10" height="11" rx="3" />
      </g>
    </ProductIcon>
  );
}

export function ScreenerIcon(props: IconProps) {
  return (
    <ProductIcon {...props}>
      <g fill="currentColor">
        <rect x="5" y="32" width="12" height="26" rx="1.5" />
        <rect x="26" y="21" width="12" height="37" rx="1.5" />
        <rect x="47" y="6" width="12" height="52" rx="1.5" />
      </g>
    </ProductIcon>
  );
}

export { SmartMoneyIcon } from './SmartMoneyIcon';
