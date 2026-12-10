'use client';

import { FileText, Network, Zap, type LucideIcon } from 'lucide-react';
import { useEffect, useRef, useState, type ComponentType, type SVGProps } from 'react';

import { cn } from '@sic-ai/ui';

import { FingerprintSearchIcon } from '@/components/icons/FingerprintSearchIcon';
import { NodeGraphIcon } from '@/components/icons/NodeGraphIcon';

type IconComponent = LucideIcon | ComponentType<SVGProps<SVGSVGElement>>;

type Capability = {
  title: string;
  body: string;
  icon: IconComponent;
  accent: 'mint' | 'amber';
};

const CAPABILITIES: Capability[] = [
  {
    title: 'AI-Powered Investigations',
    body: 'Ask Specko in natural language. Get evidence-backed answers in seconds across every supported chain.',
    icon: FingerprintSearchIcon,
    accent: 'mint',
  },
  {
    title: 'Multi-Source Intelligence',
    body: 'Onchain data, market feeds, social signals, news, and security analysis — all in one place.',
    icon: NodeGraphIcon,
    accent: 'amber',
  },
  {
    title: 'Visualize Relationships',
    body: 'Interactive graphs reveal hidden connections between wallets, entities, and funds.',
    icon: Network,
    accent: 'mint',
  },
  {
    title: 'Real-Time Monitoring',
    body: 'Track wallets, tokens, and contracts with smart alerts that keep you one step ahead.',
    icon: Zap,
    accent: 'amber',
  },
  {
    title: 'Export & Share Reports',
    body: 'Download investigation snapshots, share findings, and collaborate with your team.',
    icon: FileText,
    accent: 'mint',
  },
];

export function CapabilitiesSection() {
  const ref = useRef<HTMLElement>(null);
  const [visible, setVisible] = useState(false);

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
      { threshold: 0.18 },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  return (
    <section
      ref={ref}
      id="features"
      className="relative z-10 border-t border-sic-border/60"
      aria-labelledby="capabilities-heading"
    >
      <div className="mx-auto w-full max-w-[1400px] px-4 py-10 sm:px-6 lg:px-8 lg:py-14">
        <p className="font-mono text-[10px] tracking-[0.22em] text-sic-primary uppercase">
          Capabilities
        </p>
        <h2
          id="capabilities-heading"
          className="mt-2 max-w-2xl font-display text-2xl leading-tight tracking-tight text-sic-foreground sm:text-3xl"
        >
          Full investigation desk.
          <span className="mt-1 block text-sic-muted">Ask. Graph. Monitor. Trade.</span>
        </h2>
        <p className="mt-3 max-w-xl text-sm leading-relaxed text-sic-muted">
          Specko ships the complete multi-chain stack — investigations, graphs, alerts, screener,
          and automated trading across every chain we support.
        </p>

        <ul className="mt-10 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5 lg:gap-5">
          {CAPABILITIES.map((item, index) => {
            const Icon = item.icon;
            return (
              <li
                key={item.title}
                className={cn(
                  'group relative overflow-hidden rounded-2xl border border-sic-border/80 bg-sic-surface/40 p-5 transition-all duration-300',
                  'hover:border-sic-primary/35 hover:bg-sic-surface/70',
                  visible ? 'sic-capability-in' : 'translate-y-3 opacity-0',
                )}
                style={{ transitionDelay: visible ? `${index * 70}ms` : undefined }}
              >
                <span
                  aria-hidden
                  className={cn(
                    'inline-flex h-12 w-12 items-center justify-center rounded-xl border',
                    item.accent === 'amber'
                      ? 'border-[color:var(--sic-accent)]/35 bg-[color:var(--sic-accent-muted)] text-[color:var(--sic-accent)]'
                      : 'border-sic-primary/35 bg-sic-primary-muted text-sic-primary',
                  )}
                >
                  <Icon className="h-6 w-6" strokeWidth={1.75} />
                </span>

                <h3 className="mt-4 font-display text-sm leading-snug tracking-wide text-sic-foreground">
                  {item.title}
                </h3>
                <p className="mt-2 text-xs leading-relaxed text-sic-muted">{item.body}</p>

                <span
                  aria-hidden
                  className="pointer-events-none absolute inset-x-5 bottom-0 h-px origin-left scale-x-0 bg-sic-primary/70 transition-transform duration-300 group-hover:scale-x-100"
                />
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
