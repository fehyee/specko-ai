import type { Metadata } from 'next';
import { IBM_Plex_Mono, Space_Grotesk, Syne } from 'next/font/google';

import { Providers } from '@/components/auth/Providers';

import './globals.css';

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
  title: {
    default: 'Specko AI Admin',
    template: '%s · Specko AI Admin',
  },
  description:
    'Operations control plane for Specko AI — onchain intelligence and automated execution.',
  icons: {
    icon: [
      { url: '/favicon.ico', sizes: 'any' },
      { url: '/brand/logo.png', type: 'image/png' },
      { url: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { url: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
    ],
    apple: [{ url: '/icons/apple-touch-icon.png', sizes: '180x180' }],
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark" suppressHydrationWarning>
      <body
        className={`${spaceGrotesk.variable} ${syne.variable} ${ibmPlexMono.variable} min-h-dvh bg-sic-background font-sans text-sic-foreground antialiased`}
      >
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
