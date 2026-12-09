import { CapabilitiesSection } from '@/components/marketing/CapabilitiesSection';
import { FinalCtaSection } from '@/components/marketing/FinalCtaSection';
import { InvestigateSection } from '@/components/marketing/InvestigateSection';
import { MarketPulseMarquee } from '@/components/marketing/MarketPulseMarquee';
import { SiteHeader } from '@/components/marketing/SiteHeader';
import { PageWatermark } from '@/components/brand/PageWatermark';
import { getMarketPulse } from '@/lib/market-pulse';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const pulse = await getMarketPulse();

  return (
    <main className="sic-atmosphere relative flex min-h-dvh flex-col bg-sic-background">
      <PageWatermark />
      <div aria-hidden className="pointer-events-none absolute inset-0 z-0 overflow-hidden">
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_80%_50%_at_50%_-10%,rgba(189,255,0,0.14),transparent_55%)]" />
        <div className="absolute inset-0 opacity-70 [background-image:linear-gradient(to_right,var(--sic-grid)_1px,transparent_1px),linear-gradient(to_bottom,var(--sic-grid)_1px,transparent_1px)] [background-size:56px_56px]" />
      </div>

      <div className="relative z-30">
        <SiteHeader />
        <MarketPulseMarquee pulse={pulse} />
      </div>

      <div className="relative z-[1] flex flex-1 flex-col">
        <InvestigateSection />
        <CapabilitiesSection />
        <FinalCtaSection />
      </div>
    </main>
  );
}
