import { LearnFigure, Note, P, PageHeading, SectionTitle, Stack } from '@/components/learn/prose';
import { learnMeta } from '@/lib/learn';

export const metadata = learnMeta(
  'Tokenomics',
  '/tokenomics',
  'Planned $SIC token details on Robinhood Chain: supply, launchpad, standard tax, liquidity, and holder rewards.',
);

const SPEC = [
  ['Token', 'Specko AI'],
  ['Ticker', '$SIC'],
  ['Network', 'Robinhood Chain'],
  ['Launchpad', 'PONS'],
  ['Planned supply', '1,000,000,000 SIC'],
  ['Planned standard tax', '2% buy / 2% sell'],
] as const;

export default function LearnTokenomicsPage() {
  return (
    <>
      <PageHeading eyebrow="Section 6" title="Tokenomics" />

      <dl className="mt-8 divide-y divide-sic-border border border-sic-border">
        {SPEC.map(([label, value]) => (
          <div key={label} className="grid grid-cols-[9.5rem_1fr] gap-4 px-4 py-3 sm:grid-cols-[12rem_1fr]">
            <dt className="font-mono text-[10px] tracking-[0.16em] text-sic-muted uppercase">{label}</dt>
            <dd className="text-sm text-sic-foreground">{value}</dd>
          </div>
        ))}
      </dl>

      <Note>
        PONS applies separate, temporary anti-sniping protection to opening buys. Check the current launch
        settings and trade quote before purchasing.
      </Note>

      <LearnFigure
        src="/learn-assets/image4.png"
        alt="Three purposes for SIC tax revenue at a planned standard rate of 2% buy and 2% sell: platform sustainability, the holder reward program, and marketing and buybacks. Colours identify purposes. Sector sizes do not indicate allocation percentages."
      />

      <SectionTitle>Supply and liquidity</SectionTitle>
      <Stack>
        <P>
          Supply follows the <strong className="font-semibold text-sic-foreground">PONS launch model</strong>{' '}
          through public purchases, trading liquidity and permanently locked tokens. Pool liquidity is
          permanently locked after graduation.
        </P>
      </Stack>

      <SectionTitle>Token utility and holder rewards</SectionTitle>
      <Stack>
        <P>
          Basic platform access remains free. Eligible holders are planned to receive discounts on future SIC
          Pro subscriptions and daily USDG rewards proportional to eligible holdings. Rewards and discounts
          depend on the published program terms, eligibility and available funding.
        </P>
      </Stack>
    </>
  );
}
