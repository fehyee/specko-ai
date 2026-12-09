'use client';

import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';

import { PageLoader } from '@/components/ui/PageLoader';
import { fetchAccessStatus, setInviteCode } from '@/lib/auth';

export default function TesterInvitePage() {
  const params = useParams<{ code: string }>();
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const raw = String(params.code ?? '');
    const code = decodeURIComponent(raw).trim();
    let cancelled = false;
    void (async () => {
      const status = await fetchAccessStatus(code);
      if (cancelled) return;
      if (!status.inviteRequired || status.inviteValid) {
        if (status.inviteRequired) setInviteCode(code);
        router.replace('/login');
        return;
      }
      setError('That invite link is invalid. Join the waitlist instead.');
    })();
    return () => {
      cancelled = true;
    };
  }, [params.code, router]);

  if (error) {
    return (
      <main className="flex min-h-dvh flex-col items-center justify-center bg-sic-background px-4">
        <p className="text-sm text-sic-foreground">{error}</p>
        <a href="/#waitlist" className="mt-4 font-mono text-xs text-sic-primary underline">
          Join the waitlist
        </a>
      </main>
    );
  }

  return <PageLoader label="Checking invite" />;
}
