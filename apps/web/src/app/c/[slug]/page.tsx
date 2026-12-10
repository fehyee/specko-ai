import type { Metadata } from 'next';
import { headers } from 'next/headers';
import Link from 'next/link';
import { notFound } from 'next/navigation';

import { PageWatermark } from '@/components/brand/PageWatermark';
import { Logo } from '@/components/brand/Logo';
import { ConvictionCard } from '@/components/conviction/ConvictionCard';
import { ConvictionShareButtons } from '@/components/conviction/ConvictionShareButtons';
import { fetchPublicConviction, convictionOgImageUrl, convictionPublicUrl } from '@/lib/convictions';
import { SITE_NAME, SITE_URL } from '@/lib/site';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

type PageProps = { params: Promise<{ slug: string }> };

async function publicOrigin(): Promise<string> {
  try {
    const h = await headers();
    const host = (h.get('x-forwarded-host') || h.get('host') || '').split(',')[0]?.trim();
    if (!host || host.startsWith('localhost') || host.startsWith('127.0.0.1')) {
      return SITE_URL;
    }
    const proto = (h.get('x-forwarded-proto') || (host.includes('localhost') ? 'http' : 'https'))
      .split(',')[0]
      ?.trim();
    return `${proto}://${host}`.replace(/\/$/, '');
  } catch {
    return SITE_URL;
  }
}

async function loadCard(slug: string) {
  try {
    return await fetchPublicConviction(slug);
  } catch {
    return null;
  }
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const card = await loadCard(slug);
  if (!card) {
    return { title: 'Conviction not found' };
  }
  const origin = await publicOrigin();
  const pageUrl = convictionPublicUrl(card.slug, origin);
  const size =
    card.size.mode === 'exact'
      ? ` · ${card.size.usd.toLocaleString(undefined, { style: 'currency', currency: 'USD', maximumFractionDigits: 0 })}`
      : card.size.mode === 'bucket'
        ? ` · ${card.size.label}`
        : '';
  const title = `$${card.token.symbol} conviction · @${card.handle}`;
  const priceBit =
    card.priceUsd != null && Number.isFinite(card.priceUsd)
      ? ` · $${card.priceUsd < 1 ? card.priceUsd.toPrecision(4) : card.priceUsd.toLocaleString(undefined, { maximumFractionDigits: 4 })}`
      : '';
  const mcapBit =
    card.marketCapUsd != null && Number.isFinite(card.marketCapUsd)
      ? ` · MC $${
          card.marketCapUsd >= 1e9
            ? `${(card.marketCapUsd / 1e9).toFixed(2)}B`
            : card.marketCapUsd >= 1e6
              ? `${(card.marketCapUsd / 1e6).toFixed(2)}M`
              : card.marketCapUsd.toLocaleString(undefined, { maximumFractionDigits: 0 })
        }`
      : '';
  const description = `Verified Specko buy of ${card.token.symbol}${size}${priceBit}${mcapBit}. Wallet private.`;
  const imageUrl = `${convictionOgImageUrl(card.slug, origin)}?v=${encodeURIComponent(card.fingerprint)}&p=${card.priceUsd != null ? Math.round(card.priceUsd * 1e8) : 0}`;
  const imageAlt = `$${card.token.symbol} Conviction Call-out`;
  return {
    metadataBase: new URL(origin),
    title,
    description,
    alternates: { canonical: pageUrl },
    icons: {
      other: [{ rel: 'image_src', url: imageUrl }],
    },
    openGraph: {
      title,
      description,
      url: pageUrl,
      siteName: SITE_NAME,
      type: 'website',
      images: [
        {
          url: imageUrl,
          secureUrl: imageUrl.replace(/^http:\/\//, 'https://'),
          width: 1200,
          height: 630,
          alt: imageAlt,
          type: 'image/png',
        },
      ],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [imageUrl],
    },
    other: {
      'og:image': imageUrl,
      'og:image:secure_url': imageUrl.replace(/^http:\/\//, 'https://'),
      'og:image:width': '1200',
      'og:image:height': '630',
      'og:image:type': 'image/png',
      'og:image:alt': imageAlt,
      'twitter:image': imageUrl,
      'twitter:image:alt': imageAlt,
    },
  };
}

export default async function ConvictionPublicPage({ params }: PageProps) {
  const { slug } = await params;
  const card = await loadCard(slug);
  if (!card) notFound();

  return (
    <main className="relative min-h-dvh bg-sic-background px-4 py-10 sm:px-6">
      <PageWatermark />
      <div className="relative z-[1] mx-auto w-full max-w-md">
        <Link href="/" className="mb-8 inline-flex items-center gap-2 text-sic-muted hover:text-sic-foreground">
          <Logo size={28} />
          <span className="font-mono text-[10px] tracking-[0.18em] uppercase">Conviction Call-out</span>
        </Link>
        <ConvictionCard card={card} />
        <div className="mt-4">
          <ConvictionShareButtons url={convictionPublicUrl(card.slug)} card={card} />
        </div>
        <p className="mt-6 text-xs leading-relaxed text-sic-muted">
          Specko verified this buy on a trading wallet it custodians. The wallet address and transaction
          hash are not published.
        </p>
        <p className="mt-4 font-mono text-[10px] text-sic-muted">
          <Link href="/app/trade" className="text-sic-primary underline-offset-2 hover:underline">
            Call out your own buy
          </Link>
        </p>
      </div>
    </main>
  );
}
