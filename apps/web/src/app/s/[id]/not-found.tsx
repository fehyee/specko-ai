import Link from 'next/link';

export default function SharedReplyNotFound() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center bg-sic-background px-4 text-center">
      <p className="font-display text-lg tracking-wide text-sic-foreground">This shared reply is unavailable.</p>
      <Link href="/" className="mt-4 font-mono text-xs text-sic-primary">
        Specko
      </Link>
    </main>
  );
}