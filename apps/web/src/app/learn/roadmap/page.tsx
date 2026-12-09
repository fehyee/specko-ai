import type { ReactNode } from 'react';

import { LearnFigure, Note, P, PageHeading, Stack } from '@/components/learn/prose';
import { learnMeta } from '@/lib/learn';

export const metadata = learnMeta(
  'Roadmap',
  '/roadmap',
  'SIC launch and development targets for 2026 and 2027, counted from the 28 October 2026 launch.',
);

function Milestone({ when, title, children }: { when: string; title: string; children: ReactNode }) {
  return (
    <section className="relative border-l border-sic-border py-1 pl-6">
      <span aria-hidden className="absolute top-2 left-0 h-2 w-2 -translate-x-1/2 bg-sic-primary" />
      <p className="font-mono text-[11px] tracking-[0.12em] text-sic-primary uppercase">{when}</p>
      <h2 className="mt-2 font-display text-xl tracking-wide text-sic-foreground">{title}</h2>
      <div className="mt-3">{children}</div>
    </section>
  );
}

export default function LearnRoadmapPage() {
  return (
    <>
      <PageHeading
        eyebrow="Section 5"
        title="Roadmap"
        deck="The roadmap covers SIC’s launch and development priorities for 2026 and 2027. Weeks are counted from the 28 October 2026 launch target, and milestones may overlap."
      />

      <LearnFigure
        src="/learn-assets/image3.png"
        alt="Launch and development targets, 2026 to 2027. SIC V1 on 28 October 2026, Intelligence V2 on 2–8 December 2026, the SIC app on 23–29 December 2026, and ecosystem growth in Q1 2027."
      />

      <div className="mt-4 space-y-10">
        <Milestone when="Pre-launch  |  15 May to 27 October 2026" title="Continue Development and Validation">
          <Stack>
            <P>Continue trader-led development and backend stabilization for V1.</P>
            <P>
              Test against <strong className="font-semibold text-sic-foreground">2,000+ common trader questions</strong>.
            </P>
            <P>Refine results through historical backtesting and selected traders’ feedback.</P>
          </Stack>
        </Milestone>

        <Milestone when="Week 1  |  28 October to 3 November 2026" title="Launch Specko V1">
          <Stack>
            <P>
              Target the public launch of the{' '}
              <strong className="font-semibold text-sic-foreground">
                SIC platform V1 and SIC token on 28 October
              </strong>
              .
            </P>
            <P>Provide onboarding, product walkthroughs and community support.</P>
          </Stack>
        </Milestone>

        <Milestone when="Weeks 1 to 5  |  28 October to 27 November 2026" title="Activate and Support the Community">
          <Stack>
            <P>
              Host <strong className="font-semibold text-sic-foreground">one X Space and two Telegram community voice calls weekly</strong>.
            </P>
            <P>Deliver weekly improvements, walkthroughs and community promotions.</P>
            <P>
              Apply for <strong className="font-semibold text-sic-foreground">CoinMarketCap and CoinGecko listings</strong> once eligible.
            </P>
            <P>Share first-month progress and upcoming priorities.</P>
          </Stack>
        </Milestone>

        <Milestone when="Weeks 5 to 8  |  25 November to 22 December 2026" title="Expand Reach and Partnerships">
          <Stack>
            <P>
              Pursue <strong className="font-semibold text-sic-foreground">Tier 2 centralized exchange listings</strong>.
            </P>
            <P>Expand partnerships and renew promotional campaigns.</P>
            <P>Preview V2 capabilities and move to occasional Spaces and Telegram voice calls after the first month.</P>
          </Stack>
        </Milestone>

        <Milestone when="Week 6  |  2 to 8 December 2026" title="Upgrade to Specko AI V2">
          <Stack>
            <P>Enhance existing SIC products through the V2 upgrade.</P>
            <P>
              Launch <strong className="font-semibold text-sic-foreground">Copy Trading and Auto Trading Agents</strong> for fully autonomous execution.
            </P>
          </Stack>
        </Milestone>

        <Milestone when="Week 9  |  23 to 29 December 2026" title="Launch the SIC app">
          <Stack>
            <P>Release the SIC app with core research and wallet-monitoring tools.</P>
            <P>Continue improvements based on user feedback.</P>
          </Stack>
        </Milestone>

        <Milestone when="Q1 2027  |  January to March" title="Continue Partnerships and Refresh the Roadmap">
          <Stack>
            <P>
              Extend Conviction Callouts to <strong className="font-semibold text-sic-foreground">X and Discord</strong>.
            </P>
            <P>Expand chain coverage, integrations and brand partnerships.</P>
            <P>
              Pursue <strong className="font-semibold text-sic-foreground">Tier 1 exchange opportunities</strong> as adoption, liquidity and readiness grow.
            </P>
            <P>Publish an updated roadmap for further product development and ecosystem growth.</P>
          </Stack>
        </Milestone>
      </div>

      <Note>
        Dates are targets. Listings and partnerships depend on external approval and agreement. We will continue
        improving SIC and share progress with the community.
      </Note>
    </>
  );
}
