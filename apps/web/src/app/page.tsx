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
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_85%_55%_at_18%_-8%,rgba(124,255,178,0.16),transparent_58%)]" />
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_70%_50%_at_92%_12%,rgba(240,179,90,0.12),transparent_52%)]" />
        <div className="absolute inset-0 opacity-40 [background-image:radial-gradient(circle_at_1px_1px,rgba(124,255,178,0.07)_1px,transparent_0)] [background-size:32px_32px]" />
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
