import { AppShell } from '@/components/layout/AppShell';

export function AppPlaceholder({
  title,
  subtitle,
  eyebrow,
  description,
}: {
  title: string;
  subtitle: string;
  eyebrow: string;
  description: string;
}) {
  return (
    <AppShell title={title} subtitle={subtitle}>
      <section className="flex min-h-[50vh] flex-col items-center justify-center border border-dashed border-sic-border bg-sic-surface/30 px-6 py-16 text-center">
        <p className="font-mono text-[10px] tracking-[0.24em] text-sic-muted uppercase">{eyebrow}</p>
        <h2 className="mt-3 font-display text-xl tracking-wide text-sic-foreground">{title}</h2>
        <p className="mt-2 max-w-md text-sm text-sic-muted">{description}</p>
      </section>
    </AppShell>
  );
}
