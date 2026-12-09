import type { Metadata, Viewport } from 'next';
import { IBM_Plex_Mono, Space_Grotesk, Syne } from 'next/font/google';
import { preload } from 'react-dom';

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
const ICON_V = '20261007';

const spaceGrotesk = Space_Grotesk({
  subsets: ['latin'],
  variable: '--font-sans',
  display: 'swap',
});

const syne = Syne({
  subsets: ['latin'],
  variable: '--font-display',
  display: 'swap',
});

const ibmPlexMono = IBM_Plex_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-mono',
  display: 'swap',
});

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
      { url: `/icons/sic-48-${ICON_V}.png`, type: 'image/png', sizes: '48x48' },
      { url: `/icons/sic-192-${ICON_V}.png`, type: 'image/png', sizes: '192x192' },
      { url: `/icons/sic-32-${ICON_V}.png`, type: 'image/png', sizes: '32x32' },
      { url: `/icons/sic-16-${ICON_V}.png`, type: 'image/png', sizes: '16x16' },
      { url: `/icons/sic-512-${ICON_V}.png`, type: 'image/png', sizes: '512x512' },
      { url: `/brand/sic-favicon-${ICON_V}.ico`, sizes: '48x48' },
      { url: `/icon?v=${ICON_V}`, type: 'image/png', sizes: '192x192' },
      { url: `/favicon.ico?v=${ICON_V}`, sizes: 'any' },
      { url: `/brand/logo.png?v=${ICON_V}`, type: 'image/png' },
    ],
    apple: [
      { url: `/icons/apple-touch-icon.png?v=${ICON_V}`, sizes: '180x180', type: 'image/png' },
      { url: `/apple-icon?v=${ICON_V}`, sizes: '180x180', type: 'image/png' },
    ],
    shortcut: [`/brand/sic-favicon-${ICON_V}.ico`],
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
  themeColor: '#050607',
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
  image: `${SITE_URL}/icons/sic-512-${ICON_V}.png`,
  logo: `${SITE_URL}/icons/sic-192-${ICON_V}.png`,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  preload('/loading.gif', { as: 'image' });

  return (
    <html lang="en" className="dark" suppressHydrationWarning>
      <body
        className={`${spaceGrotesk.variable} ${syne.variable} ${ibmPlexMono.variable} min-h-dvh bg-sic-background font-sans text-sic-foreground antialiased`}
      >
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
