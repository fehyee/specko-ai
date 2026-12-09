import path from 'node:path';
import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  outputFileTracingRoot: path.join(__dirname, '../..'),
  transpilePackages: ['@sic-ai/ui', '@sic-ai/sdk', '@sic-ai/types'],
  async rewrites() {
    const api = (process.env.API_PROXY_TARGET || 'http://localhost:4000').replace(/\/$/, '');
    return [
      {
        source: '/api/v1/:path*',
        destination: `${api}/api/v1/:path*`,
      },
    ];
  },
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

export default nextConfig;
