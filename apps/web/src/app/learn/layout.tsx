import type { Metadata } from 'next';
import { headers } from 'next/headers';
import type { ReactNode } from 'react';

import { LearnChrome } from '@/components/learn/LearnChrome';
import { LEARN_ORIGIN } from '@/lib/learn';

export const metadata: Metadata = {
  metadataBase: new URL(LEARN_ORIGIN),
  title: {
    default: 'Specko AI',
    template: '%s · Specko AI',
  },
  description:
    'Platform overview, roadmap, tokenomics, and policies for Specko AI. Smart Investigation Core brings token research, wallet analysis, and market context into one workflow.',
  alternates: { canonical: LEARN_ORIGIN },
  openGraph: {
    type: 'website',
    siteName: 'Specko AI',
    title: 'Specko AI',
    description:
      'Platform overview, roadmap, tokenomics, and policies for Specko AI.',
    url: LEARN_ORIGIN,
    images: [
      {
        url: '/learn-assets/image1.png',
        alt: 'Specko AI. Stop searching. Just ask.',
      },
    ],
  },
};

export default async function LearnLayout({ children }: { children: ReactNode }) {
  const headerList = await headers();
  const onHost = headerList.get('x-sic-learn-host') === '1';

  return <LearnChrome onHost={onHost}>{children}</LearnChrome>;
}
