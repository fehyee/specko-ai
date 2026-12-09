import type { Metadata } from 'next';

import { TelegramConvictionMiniApp } from '@/components/telegram/TelegramConvictionMiniApp';

export const metadata: Metadata = {
  title: 'Conviction Call-out',
  robots: { index: false, follow: false },
};

export default function TelegramConvictionPage() {
  return <TelegramConvictionMiniApp />;
}
