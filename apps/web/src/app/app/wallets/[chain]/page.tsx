'use client';

import { useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { AppShell } from '@/components/layout/AppShell';
import { PageLoader } from '@/components/ui/PageLoader';

/**
 * `/app/wallets/0x…` used to hard-redirect to ethereum.
 * EVM addresses are multi-chain — send them to the wallets hub with chain context instead.
 */
export default function WalletChainOrAddressRedirect() {
  const params = useParams<{ chain: string }>();
  const router = useRouter();
  const segment = decodeURIComponent(params.chain || '');

  useEffect(() => {
    if (!segment) return;
    const looksEvm = /^0x[a-fA-F0-9]{40}$/i.test(segment);
    const looksSol = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(segment) && !segment.includes('.');
    if (looksEvm) {
      router.replace(`/app/wallets?address=${encodeURIComponent(segment)}`);
      return;
    }
    if (looksSol) {
      router.replace(`/app/wallets/solana/${encodeURIComponent(segment)}`);
      return;
    }
    // Unknown chain slug with no address — bounce home
    router.replace('/app/wallets');
  }, [segment, router]);

  return (
    <AppShell title="Wallets" subtitle="redirecting">
      <div className="flex min-h-[30vh] items-center justify-center">
        <PageLoader fullScreen={false} label="Opening wallet" />
      </div>
    </AppShell>
  );
}
