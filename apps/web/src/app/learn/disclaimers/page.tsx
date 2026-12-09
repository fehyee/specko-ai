import { P, PageHeading, SectionTitle, Stack } from '@/components/learn/prose';
import { learnMeta } from '@/lib/learn';

export const metadata = learnMeta(
  'Disclaimers',
  '/disclaimers',
  'AI and token disclaimers for Specko AI. Research outputs are informational and are not financial advice.',
);

export default function LearnDisclaimersPage() {
  return (
    <>
      <PageHeading eyebrow="Section 7" title="AI and Token Disclaimers" />

      <SectionTitle>AI Disclaimer</SectionTitle>
      <Stack>
        <P>
          SIC’s AI tools provide automated crypto research and analysis for informational purposes only.
          AI-generated content does not constitute financial, investment, legal or tax advice.
        </P>
        <P>
          AI outputs may contain errors, omissions or outdated information. Market data and third-party
          information may be delayed, incomplete or inaccurate. Wallet labels, activity patterns and risk
          assessments may involve estimates and should not be treated as proof of identity, intent or
          wrongdoing.
        </P>
        <P>
          Users should independently verify important findings before acting. SIC does not guarantee the
          accuracy of AI outputs, future market performance or the safety of any token or transaction. Users
          remain responsible for their trading and other decisions.
        </P>
      </Stack>

      <SectionTitle>Token Disclaimer</SectionTitle>
      <Stack>
        <P>
          $SIC is intended for use within the SIC ecosystem. Crypto assets are volatile, and you may lose some
          or all of the amount spent purchasing tokens. Future token value and trading liquidity are not
          guaranteed.
        </P>
        <P>
          Planned holder rewards, subscription discounts and buybacks are subject to applicable program terms,
          eligibility, available funding and law. Roadmap features and timelines may change.
        </P>
        <P>
          Token information does not constitute financial or investment advice. Review the current tokenomics,
          fees and risks before participating.
        </P>
        <P>This disclaimer does not override mandatory legal rights or responsibilities.</P>
        <P>
          Questions or support:{' '}
          <a href="mailto:support@specko.ai" className="text-sic-primary underline-offset-4 hover:underline">
            support@specko.ai
          </a>
          .
        </P>
      </Stack>
    </>
  );
}
