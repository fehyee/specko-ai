import type { MetadataRoute } from 'next';

import { LEARN_NAV, LEARN_ORIGIN } from '@/lib/learn';
import { SITE_URL } from '@/lib/site';

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    {
      url: SITE_URL,
      lastModified: new Date(),
      changeFrequency: 'daily',
      priority: 1,
    },
    ...LEARN_NAV.map((item) => ({
      url: `${LEARN_ORIGIN}${item.path === '/' ? '' : item.path}`,
      lastModified: new Date(),
      changeFrequency: 'monthly' as const,
      priority: item.path === '/' ? 0.8 : 0.6,
    })),
  ];
}
