import withPWAInit from '@ducanh2912/next-pwa';
import path from 'node:path';
import type { NextConfig } from 'next';

const withPWA = withPWAInit({
  dest: 'public',
  disable: process.env.NODE_ENV === 'development',
  register: true,
  fallbacks: {
    document: '/offline',
  },
});

const nextConfig: NextConfig = {
  images: {
    remotePatterns: [
      { protocol: 'https', hostname: 'api.dicebear.com' },
      { protocol: 'https', hostname: 'dd.dexscreener.com' },
      { protocol: 'https', hostname: 'cdn.dexscreener.com' },
      { protocol: 'https', hostname: 'www.dextools.io' },
      { protocol: 'https', hostname: 'icons.llama.fi' },
      { protocol: 'https', hostname: 'metadata.ens.domains' },
      { protocol: 'https', hostname: 'coin-images.coingecko.com' },
      { protocol: 'https', hostname: 'assets.coingecko.com' },
    ],
  },
  // Same-origin /api/v1 proxy so a single ngrok tunnel can reach the Nest API.
  async redirects() {
    return [{ source: '/docs', destination: '/learn', permanent: false }];
  },
  async rewrites() {
    const api = (process.env.API_PROXY_TARGET || 'http://localhost:4000').replace(/\/$/, '');
    return [
      {
        source: '/api/v1/:path*',
        destination: `${api}/api/v1/:path*`,
      },
    ];
  },
  async headers() {
    const noStore = [
      { key: 'Cache-Control', value: 'public, max-age=0, must-revalidate' },
    ];
    return [
      { source: '/favicon.ico', headers: noStore },
      { source: '/icon', headers: noStore },
      { source: '/apple-icon', headers: noStore },
      { source: '/opengraph-image', headers: noStore },
      { source: '/c/:slug/opengraph-image', headers: noStore },
      { source: '/c/:slug/twitter-image', headers: noStore },
      {
        source: '/telegram/:path*',
        headers: [
          {
            key: 'Content-Security-Policy',
            value:
              "frame-ancestors 'self' https://web.telegram.org https://telegram.org https://*.telegram.org",
          },
        ],
      },
      { source: '/brand/sic-favicon-20261007.ico', headers: noStore },
      { source: '/icons/:path*', headers: noStore },
      { source: '/brand/logo.png', headers: noStore },
    ];
  },
  allowedDevOrigins: ['*.ngrok-free.app', '*.ngrok-free.dev', '*.ngrok.app', '*.ngrok.io'],
  outputFileTracingRoot: path.join(__dirname, '../..'),
  transpilePackages: ['@sic-ai/ui', '@sic-ai/sdk', '@sic-ai/types'],
  turbopack: {
    resolveAlias: {
      '@sic-ai/ui': path.resolve(__dirname, '../../packages/ui/src'),
      '@sic-ai/sdk': path.resolve(__dirname, '../../packages/sdk/src'),
      '@sic-ai/types': path.resolve(__dirname, '../../packages/types/src'),
    },
  },
  webpack: (config) => {
    config.resolve.alias = {
      ...config.resolve.alias,
      '@sic-ai/ui': path.resolve(__dirname, '../../packages/ui/src'),
      '@sic-ai/sdk': path.resolve(__dirname, '../../packages/sdk/src'),
      '@sic-ai/types': path.resolve(__dirname, '../../packages/types/src'),
    };
    return config;
  },
};

export default withPWA(nextConfig);
