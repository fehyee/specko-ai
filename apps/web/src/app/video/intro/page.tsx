import type { Metadata } from 'next';

import { IntroMotion } from './intro-motion';

export const metadata: Metadata = {
  title: 'Intro',
  robots: { index: false, follow: false },
};

export default function VideoIntroPage() {
  return <IntroMotion />;
}
