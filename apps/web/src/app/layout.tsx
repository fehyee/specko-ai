import type { Metadata, Viewport } from 'next';

import { Providers } from '@/components/auth/Providers';
import {
  SITE_DESCRIPTION,
  SITE_KEYWORDS,
  SITE_NAME,
  SITE_SLOGAN,
  SITE_URL,
} from '@/lib/site';

import './globals.css';

/** Bump when brand mark changes so Google / CDNs drop stale favicons. */
const ICON_V = '20261210';

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: `${SITE_NAME} · ${SITE_SLOGAN}`,
    template: `%s · ${SITE_NAME}`,
  },
  description: SITE_DESCRIPTION,
  applicationName: SITE_NAME,
  keywords: SITE_KEYWORDS,
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: SITE_NAME,
  },
  formatDetection: {
    telephone: false,
  },
  manifest: `/manifest.webmanifest?v=${ICON_V}`,
  icons: {
    icon: [
      { url: `/icons/specko-32-${ICON_V}.png`, type: 'image/png', sizes: '32x32' },
      { url: `/icons/specko-48-${ICON_V}.png`, type: 'image/png', sizes: '48x48' },
      { url: `/icons/specko-192-${ICON_V}.png`, type: 'image/png', sizes: '192x192' },
      { url: `/icons/specko-512-${ICON_V}.png`, type: 'image/png', sizes: '512x512' },
      { url: `/favicon.ico?v=${ICON_V}`, sizes: 'any' },
      { url: `/icon?v=${ICON_V}`, type: 'image/png', sizes: '192x192' },
    ],
    apple: [
      { url: `/icons/specko-180-${ICON_V}.png`, sizes: '180x180', type: 'image/png' },
      { url: `/apple-icon?v=${ICON_V}`, sizes: '180x180', type: 'image/png' },
    ],
    shortcut: [`/favicon.ico?v=${ICON_V}`],
  },
  openGraph: {
    type: 'website',
    locale: 'en_US',
    url: SITE_URL,
    siteName: SITE_NAME,
    title: `${SITE_NAME} · ${SITE_SLOGAN}`,
    description: SITE_DESCRIPTION,
    images: [{ url: `/opengraph-image?v=${ICON_V}`, width: 1200, height: 630, alt: SITE_NAME }],
  },
  twitter: {
    card: 'summary_large_image',
    title: `${SITE_NAME} · ${SITE_SLOGAN}`,
    description: SITE_DESCRIPTION,
    images: [`/opengraph-image?v=${ICON_V}`],
  },
  robots: {
    index: true,
    follow: true,
  },
};

export const viewport: Viewport = {
  themeColor: '#0b0f0e',
  colorScheme: 'dark',
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  viewportFit: 'cover',
};

const jsonLd = {
  '@context': 'https://schema.org',
  '@type': 'SoftwareApplication',
  name: SITE_NAME,
  applicationCategory: 'FinanceApplication',
  description: SITE_DESCRIPTION,
  slogan: SITE_SLOGAN,
  url: SITE_URL,
  image: `${SITE_URL}/icons/specko-512-${ICON_V}.png`,
  logo: `${SITE_URL}/icons/specko-192-${ICON_V}.png`,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link
          href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500;600&family=Manrope:wght@400;500;600;700;800&family=Outfit:wght@500;600;700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="min-h-dvh bg-sic-background font-sans text-sic-foreground antialiased">
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
