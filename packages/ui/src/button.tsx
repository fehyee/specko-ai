import type { ButtonHTMLAttributes, ReactNode } from 'react';

import { cn } from './lib/cn';

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  children: ReactNode;
}

const variantClasses: Record<ButtonVariant, string> = {
  primary: 'bg-sic-primary text-[#0b0f0e] hover:bg-sic-primary/90 shadow-[0_0_0_1px_rgba(124,255,178,0.2)]',
  secondary:
    'bg-sic-surface text-sic-foreground border border-sic-border hover:bg-sic-surface-elevated rounded-lg',
  ghost: 'bg-transparent text-sic-foreground hover:bg-sic-surface',
  danger: 'bg-sic-danger text-white hover:bg-sic-danger/90',
};

const sizeClasses: Record<ButtonSize, string> = {
  sm: 'h-8 px-3 text-sm',
  md: 'h-10 px-4 text-sm',
  lg: 'h-12 px-6 text-base',
};

export function Button({
  className,
  variant = 'primary',
  size = 'md',
  type = 'button',
  children,
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      className={cn(
        'inline-flex items-center justify-center rounded-lg font-medium transition-colors',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sic-primary/60',
        'disabled:pointer-events-none disabled:opacity-50',
        variantClasses[variant],
        sizeClasses[size],
        className,
      )}
      {...props}
    >
      <span className="relative z-[1] inline-flex items-center justify-center gap-1.5">
        {children}
      </span>
    </button>
  );
}
