import type { ReactNode } from 'react';

export function PageHeading({
  eyebrow,
  title,
  deck,
}: {
  eyebrow: string;
  title: string;
  deck?: string;
}) {
  return (
    <header>
      <p className="font-mono text-[10px] tracking-[0.22em] text-sic-primary uppercase">{eyebrow}</p>
      <h1 className="mt-3 font-display text-4xl tracking-wide text-balance text-sic-foreground sm:text-[2.75rem] sm:leading-none">
        {title}
      </h1>
      {deck ? <p className="mt-4 max-w-xl text-lg leading-relaxed text-sic-muted">{deck}</p> : null}
    </header>
  );
}

export function SectionTitle({ id, children }: { id?: string; children: ReactNode }) {
  return (
    <h2
      id={id}
      className="mt-14 scroll-mt-24 font-display text-[1.65rem] leading-tight tracking-wide text-sic-foreground"
    >
      {children}
    </h2>
  );
}

export function SubTitle({ children }: { children: ReactNode }) {
  return <h3 className="mt-8 font-display text-lg tracking-wide text-sic-foreground">{children}</h3>;
}

export function Stack({ children }: { children: ReactNode }) {
  return <div className="mt-4 space-y-4">{children}</div>;
}

export function P({ children }: { children: ReactNode }) {
  return <p className="text-[15.5px] leading-[1.75] text-sic-foreground/90">{children}</p>;
}

export function PullQuote({ children }: { children: ReactNode }) {
  return (
    <p className="mt-8 border-l-2 border-sic-primary pl-4 font-display text-2xl tracking-wide text-sic-foreground">
      {children}
    </p>
  );
}

export function Kicker({ children }: { children: ReactNode }) {
  return (
    <p className="mt-6 font-mono text-[10px] tracking-[0.18em] text-sic-primary uppercase">{children}</p>
  );
}

export function Note({ children }: { children: ReactNode }) {
  return (
    <p className="mt-6 border border-sic-border bg-sic-surface px-4 py-3 text-sm leading-6 text-sic-muted">
      {children}
    </p>
  );
}

export function LearnFigure({ src, alt }: { src: string; alt: string }) {
  return (
    <figure className="my-10 overflow-hidden border border-sic-border bg-black">
      <img src={src} alt={alt} className="h-auto w-full" />
    </figure>
  );
}

export function Clause({
  n,
  title,
  children,
}: {
  n: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="mt-12 border-t border-sic-border pt-8">
      <h2 className="flex items-baseline gap-3 font-display text-xl tracking-wide text-sic-foreground">
        <span className="font-mono text-xs text-sic-primary">{n}</span>
        <span>{title}</span>
      </h2>
      <div className="mt-4 space-y-4">{children}</div>
    </section>
  );
}
