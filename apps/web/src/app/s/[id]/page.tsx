import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { SharedReplyPanel } from '@/components/share/SharedReplyPanel';
import { fetchSharedReply } from '@/lib/shares';
import { SITE_NAME } from '@/lib/site';

export const dynamic = 'force-dynamic';

type PageProps = { params: Promise<{ id: string }> };

async function loadPreview(id: string) {
  try {
    return await fetchSharedReply(id);
  } catch {
    return null;
  }
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { id } = await params;
  const reply = await loadPreview(id);
  const description = reply
    ? reply.content.replace(/\s+/g, ' ').trim().slice(0, 180)
    : 'A Specko reply.';
  return {
    title: 'Specko reply',
    description,
    robots: { index: false, follow: false },
    openGraph: {
      title: 'Specko reply',
      description,
      siteName: SITE_NAME,
      type: 'article',
    },
  };
}

export default async function SharedReplyPage({ params }: PageProps) {
  const { id } = await params;
  const reply = await loadPreview(id);
  if (!reply) notFound();

  return (
    <main className="sic-atmosphere min-h-dvh bg-sic-background px-4 py-10 text-sic-foreground">
      <div className="mx-auto w-full max-w-xl">
        <SharedReplyPanel initial={reply} />
      </div>
    </main>
  );
}
