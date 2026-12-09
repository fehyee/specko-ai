'use client';

import { FileText, type LucideIcon } from 'lucide-react';
import { useEffect, useRef, useState, type ComponentType, type SVGProps } from 'react';

import { cn } from '@sic-ai/ui';

import { FingerprintSearchIcon } from '@/components/icons/FingerprintSearchIcon';
import { NodeGraphIcon } from '@/components/icons/NodeGraphIcon';
import { RealTimeMonitoringIcon } from '@/components/icons/RealTimeMonitoringIcon';
import { VisualizeRelationshipsIcon } from '@/components/icons/VisualizeRelationshipsIcon';

type IconComponent = LucideIcon | ComponentType<SVGProps<SVGSVGElement>>;

type AccentKey = 'lime' | 'emerald' | 'teal' | 'forest' | 'olive';

type AccentStyle = {
  icon: string;
  iconGlow: string;
  bar: string;
  barSolid: string;
};

/** Distinct greens so capability icons don’t share one lime. */
const ACCENTS: Record<AccentKey, AccentStyle> = {
  lime: {
    icon: 'border-sic-primary/35 bg-sic-primary-muted text-sic-primary',
    iconGlow: 'shadow-[0_0_24px_rgba(189,255,0,0.35)]',
    bar: 'bg-sic-primary/70',
    barSolid: 'bg-sic-primary',
  },
  emerald: {
    icon: 'border-sic-success/35 bg-sic-success/10 text-sic-success',
    iconGlow: 'shadow-[0_0_24px_rgba(52,211,153,0.35)]',
    bar: 'bg-sic-success/80',
    barSolid: 'bg-sic-success',
  },
  teal: {
    icon: 'border-[#2dd4bf]/35 bg-[#2dd4bf]/10 text-[#2dd4bf]',
    iconGlow: 'shadow-[0_0_24px_rgba(45,212,191,0.35)]',
    bar: 'bg-[#2dd4bf]/80',
    barSolid: 'bg-[#2dd4bf]',
  },
  forest: {
    icon: 'border-[#4ade80]/35 bg-[#4ade80]/10 text-[#4ade80]',
    iconGlow: 'shadow-[0_0_24px_rgba(74,222,128,0.35)]',
    bar: 'bg-[#4ade80]/80',
    barSolid: 'bg-[#4ade80]',
  },
  olive: {
    icon: 'border-[#a3e635]/35 bg-[#a3e635]/10 text-[#a3e635]',
    iconGlow: 'shadow-[0_0_24px_rgba(163,230,53,0.35)]',
    bar: 'bg-[#a3e635]/80',
    barSolid: 'bg-[#a3e635]',
  },
};

type Capability = {
  title: string;
  body: string;
  icon: IconComponent;
  accent: AccentKey;
};

const CAPABILITIES: Capability[] = [
  {
    title: 'AI-Powered Investigations',
    body: 'Ask anything in natural language. Get evidence-backed answers in seconds. Stop searching. Just ask.',
    icon: FingerprintSearchIcon,
    accent: 'lime',
  },
  {
    title: 'Multi-Source Intelligence',
    body: 'On-chain data, market activity, social signals, news, and security analysis — all in one place.',
    icon: NodeGraphIcon,
    accent: 'emerald',
  },
  {
    title: 'Visualize Relationships',
    body: 'Interactive graphs reveal hidden connections between wallets, entities, and funds.',
    icon: VisualizeRelationshipsIcon,
    accent: 'teal',
  },
  {
    title: 'Real-Time Monitoring',
    body: 'Track wallets, tokens, and contracts with smart alerts that keep you one step ahead.',
    icon: RealTimeMonitoringIcon,
    accent: 'forest',
  },
  {
    title: 'Export & Share Reports',
    body: 'Download investigation snapshots, share findings, and collaborate with your team.',
    icon: FileText,
    accent: 'olive',
  },
];

export function CapabilitiesSection() {
  const ref = useRef<HTMLElement>(null);
  const [visible, setVisible] = useState(false);
  const [active, setActive] = useState(0);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { threshold: 0.14 },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  return (
    <section
      ref={ref}
      className="relative z-10 border-t border-sic-border/60 bg-sic-background/40"
      aria-labelledby="capabilities-heading"
    >
      <div className="mx-auto w-full max-w-[1400px] px-3 py-8 sm:px-4 lg:px-5 lg:py-12">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between sm:gap-8">
          <div className="min-w-0 max-w-2xl">
            <p className="font-mono text-[10px] tracking-[0.22em] text-sic-primary uppercase">
              Capabilities
            </p>
            <h2
              id="capabilities-heading"
              className="mt-2 font-display text-2xl leading-tight tracking-wide text-sic-foreground sm:text-3xl"
            >
              Investigation infrastructure.
              <span className="mt-1 block text-sic-muted">Evidence first. Explanation second.</span>
            </h2>
          </div>
          <p className="max-w-sm text-sm leading-relaxed text-sic-muted sm:pb-1 sm:text-right">
            Built to collect, connect, and communicate on-chain findings — without inventing facts.
          </p>
        </div>

        {/* Mobile: classic vertical stack */}
        <ul className="mt-8 space-y-3 md:hidden">
          {CAPABILITIES.map((item, index) => {
            const Icon = item.icon;
            const accent = ACCENTS[item.accent];
            return (
              <li
                key={item.title}
                className={cn(
                  'group relative border border-sic-border bg-sic-surface/30 p-4 transition-colors duration-300',
                  'hover:bg-sic-surface/55',
                  visible ? 'sic-capability-in' : 'translate-y-3 opacity-0',
                )}
                style={{ transitionDelay: visible ? `${index * 70}ms` : undefined }}
              >
                <span
                  aria-hidden
                  className={cn(
                    'inline-flex h-16 w-16 items-center justify-center border',
                    accent.icon,
                  )}
                >
                  <Icon className="h-9 w-9" strokeWidth={1.75} />
                </span>
                <h3 className="mt-4 font-display text-sm leading-snug tracking-wide text-sic-foreground">
                  {item.title}
                </h3>
                <p className="mt-2 text-xs leading-relaxed text-sic-muted">{item.body}</p>
                <span
                  aria-hidden
                  className={cn(
                    'pointer-events-none absolute inset-x-0 bottom-0 h-px origin-left scale-x-0 transition-transform duration-300',
                    accent.bar,
                    'group-hover:scale-x-100',
                  )}
                />
              </li>
            );
          })}
        </ul>

        {/* Desktop: horizontal expand stack with 3D lift */}
        <ul
          className="sic-cap-stack mt-8 hidden h-[320px] md:flex"
          onMouseLeave={() => setActive(0)}
        >
          {CAPABILITIES.map((item, index) => {
            const Icon = item.icon;
            const accent = ACCENTS[item.accent];
            const isActive = active === index;
            return (
              <li
                key={item.title}
                className={cn(
                  'sic-cap-panel group relative min-w-0 overflow-hidden border border-sic-border bg-sic-surface/35',
                  visible ? 'opacity-100' : 'opacity-0',
                  isActive ? 'sic-cap-panel-active' : 'sic-cap-panel-idle',
                )}
                style={{ transitionDelay: visible ? `${index * 55}ms` : undefined }}
                onMouseEnter={() => setActive(index)}
                onFocus={() => setActive(index)}
                tabIndex={0}
              >
                <div className="sic-cap-panel-face absolute inset-0 flex flex-col p-5">
                  <span
                    aria-hidden
                    className={cn(
                      'inline-flex h-16 w-16 shrink-0 items-center justify-center border transition-[box-shadow,transform] duration-300',
                      accent.icon,
                      isActive && accent.iconGlow,
                    )}
                  >
                    <Icon className="h-9 w-9" strokeWidth={1.75} />
                  </span>

                  <div className="mt-auto">
                    <h3
                      className={cn(
                        'font-display leading-snug tracking-wide text-sic-foreground transition-[font-size,opacity] duration-300',
                        isActive ? 'text-lg' : 'truncate text-sm text-sic-muted',
                      )}
                    >
                      {item.title}
                    </h3>
                    <p
                      className={cn(
                        'mt-2 max-w-[18rem] text-sm leading-relaxed text-sic-muted transition-[opacity,transform] duration-300',
                        isActive
                          ? 'translate-y-0 opacity-100'
                          : 'pointer-events-none h-0 overflow-hidden opacity-0',
                      )}
                    >
                      {item.body}
                    </p>
                  </div>

                  <span
                    aria-hidden
                    className={cn(
                      'pointer-events-none absolute inset-x-0 bottom-0 h-0.5 origin-left scale-x-0 transition-transform duration-300',
                      accent.barSolid,
                      isActive && 'scale-x-100',
                    )}
                  />
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
