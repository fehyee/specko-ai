import Link from 'next/link';

export default function LearnNotFound() {
  return (
    <div>
      <p className="font-mono text-[10px] tracking-[0.22em] text-sic-primary uppercase">404</p>
      <h1 className="mt-3 font-display text-3xl tracking-wide text-sic-foreground">
        This page is not in the Specko AI guide.
      </h1>
      <Link
        href="/learn"
        className="mt-6 inline-block font-mono text-xs tracking-[0.16em] text-sic-primary uppercase underline-offset-4 hover:underline"
      >
        Back to overview
      </Link>
    </div>
  );
}
