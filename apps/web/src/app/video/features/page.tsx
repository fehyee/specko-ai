import type { Metadata } from 'next';

import { FeaturesMotion } from './features-motion';

export const metadata: Metadata = {
  title: 'Features',
  robots: { index: false, follow: false },
};

export default function VideoFeaturesPage() {
  return <FeaturesMotion />;
}
