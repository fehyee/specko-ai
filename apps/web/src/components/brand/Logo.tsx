import Image from 'next/image';

import { cn } from '@sic-ai/ui';

type LogoVariant = 'mark' | 'badge';

type LogoProps = {
  className?: string;
  size?: number;
  priority?: boolean;
  /** `mark` / `badge` both use the interlocking rings mark on black. */
  variant?: LogoVariant;
};

const LOGO_SRC: Record<LogoVariant, string> = {
  mark: '/brand/specko-mark.svg',
  badge: '/brand/specko-mark.svg',
};

/** Brand wordmark — always Specko AI. */
export function SicWordmark({ className }: { className?: string }) {
  return (
    <span className={cn('uppercase whitespace-nowrap', className)}>Specko AI</span>
  );
}

export function Logo({ className, size = 28, priority, variant = 'mark' }: LogoProps) {
  return (
    <Image
      src={LOGO_SRC[variant]}
      alt="Specko AI"
      width={size}
      height={size}
      priority={priority}
      className={cn('select-none rounded-sm', className)}
    />
  );
}

/** Header / navbar brand — mark + optional wordmark. */
export function BrandMark({
  className,
  size = 18,
  showWordmark = true,
  variant = 'badge',
  /** Dense fits the app sidebar; roomy for marketing headers. */
  density = 'dense',
}: LogoProps & {
  showWordmark?: boolean;
  density?: 'dense' | 'roomy';
}) {
  return (
    <div className={cn('flex min-w-0 items-center', density === 'dense' ? 'gap-2' : 'gap-3', className)}>
      <Logo size={size} priority variant={variant} className="shrink-0" />
      {showWordmark ? (
        <SicWordmark
          className={cn(
            'min-w-0 truncate font-display font-semibold text-sic-foreground',
            density === 'dense'
              ? 'text-[11px] tracking-[0.08em] leading-none'
              : 'text-base tracking-[0.1em] sm:text-lg sm:tracking-[0.14em]',
          )}
        />
      ) : null}
    </div>
  );
}
