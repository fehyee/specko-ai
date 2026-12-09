import { Kicker, LearnFigure, P, PageHeading, SectionTitle, Stack } from '@/components/learn/prose';
import { learnMeta } from '@/lib/learn';

export const metadata = learnMeta(
  'Products',
  '/products',
  'Specko AI, Investigate, Graph Maps, Smart Money, the AI Screener, News Pulse, Wallet Hub, Smart Alerts, and planned trading.',
);

export default function LearnProductsPage() {
  return (
    <>
      <PageHeading
        eyebrow="Section 4"
        title="Core Products"
        deck="The platform is organized around connected research tools. Users can customize dashboard modules, select preferred networks, adjust supported time windows and save display preferences."
      />

      <LearnFigure
        src="/learn-assets/image2.png"
        alt="A connected research experience. Specko AI sits in the center, linked to Investigate, Graph Maps, Smart Money, News Pulse, Wallet Hub, Smart Alerts, and planned SIC Trade."
      />

      <SectionTitle>Specko AI</SectionTitle>
      <Stack>
        <P>
          Specko AI is the conversational entry point for token and wallet research. Give it an address, ticker,
          ENS name or relevant description so it can identify what you want to investigate. Follow-up questions
          can help explore the findings and open related tools within the platform.
        </P>
      </Stack>

      <SectionTitle>Investigate</SectionTitle>
      <Stack>
        <P>
          Investigate examines available on-chain activity and contract information. Users can explore questions
          about token behavior, transactions, holders and trading conditions, then inspect the supporting
          evidence. Where source code is available, technical users can review it alongside the findings.
          Research outputs do not replace a formal security audit.
        </P>
      </Stack>

      <SectionTitle>Graph Maps</SectionTitle>
      <Stack>
        <P>
          Graph Maps visualizes selected active wallets and entities around a token, including buyers, sellers,
          flippers and accumulators. It can include known entities, fresh wallets and unlabelled addresses when
          they are active. It does not attempt to show every holder or trade.
        </P>
        <P>
          Users can explore wallet age, clusters, activity and available labels or risk indicators, then
          continue into a wallet investigation or set a supported alert. Labels and risk assessments are
          research signals rather than proof of identity or intent.
        </P>
      </Stack>

      <SectionTitle>Smart Money</SectionTitle>
      <Stack>
        <P>
          Smart Money highlights tokens and entities with notable tracked wallet activity. Rankings, net flows
          and trade views help users explore where selected smart-money entities are active. A high ranking or
          wallet label does not guarantee future performance.
        </P>
      </Stack>

      <SectionTitle>AI Screener</SectionTitle>
      <Stack>
        <P>
          The AI Screener brings trending tokens into a market overview with additional context, including
          tracked smart-money counts, whale and smaller-wallet flows, exchange flows and available risk
          indicators. Deployer-history analysis is planned for V2.
        </P>
      </Stack>

      <SectionTitle>News Pulse</SectionTitle>
      <Stack>
        <P>
          News Pulse explores covered news and social conversations about a token, including activity across
          supported sources such as X and Telegram. Its token lookups use a 24-hour window. If nothing is found
          within the covered window, no result is shown; this does not mean the token has never been mentioned
          elsewhere.
        </P>
      </Stack>

      <SectionTitle>Wallet Hub</SectionTitle>
      <Stack>
        <P>
          Wallet Hub provides a closer view of a wallet’s available history, positions and activity. Users can
          open it from a related investigation and continue exploring the addresses or tokens involved.
        </P>
      </Stack>

      <SectionTitle>Smart Alerts</SectionTitle>
      <Stack>
        <P>
          Smart Alerts lets users define supported rules for wallet interactions and other tracked events.
          Notifications can be delivered in-app, by email when enabled, or to a supported webhook such as Slack
          or Discord. External destinations are optional and selected by the user.
        </P>
      </Stack>

      <SectionTitle>SIC Trade</SectionTitle>
      <Kicker>Planned trading capabilities</Kicker>
      <Stack>
        <P>
          SIC Trade is planned to combine manual controls with supported text instructions for buying, selling,
          swapping and managing positions. Controls include limit orders, take-profit and stop-loss settings
          where supported. Voice commands and broader natural-language understanding form part of the planned
          development.
        </P>
        <P>
          Users must separately enable trading before a wallet is generated. Trading wallets use SIC’s custodial
          model with supporting wallet infrastructure. Linking Telegram is optional and is not required to use
          trading.
        </P>
        <P>
          Copy trading and fully autonomous trading agents are planned for V2. Automated activity will depend on
          the instructions and permissions authorized by the user.
        </P>
      </Stack>

      <SectionTitle>Conviction Callouts</SectionTitle>
      <Kicker>Planned alongside the trading experience</Kicker>
      <Stack>
        <P>
          Conviction Callouts let users choose to share a position with selected communities. A prompt may
          appear after an eligible purchase, but a post is published only when the user chooses to send it.
          Telegram binding provides the linked identity for supported posts, and bot permissions are required in
          the destination communities.
        </P>
        <P>
          Shared callouts can appear in the Conviction Call-out feed and may include selected trade details and
          verification references. X and Discord expansion is on the roadmap. A callout reflects activity at a
          particular time; it does not prove continued holdings or future returns.
        </P>
      </Stack>

      <SectionTitle>Network Coverage</SectionTitle>
      <Stack>
        <P>
          Graph Maps and Smart Money coverage includes{' '}
          <strong className="font-semibold text-sic-foreground">
            Robinhood Chain, Ethereum, Solana, Base, Arbitrum and BNB Chain
          </strong>
          . Planned trading coverage includes{' '}
          <strong className="font-semibold text-sic-foreground">
            Robinhood Chain, Ethereum, Solana and BNB Chain
          </strong>
          . Available networks and functions should be checked in the relevant module.
        </P>
        <P>
          Developer API access and the mobile app are planned. New capabilities will be announced through SIC’s
          release updates and community channels.
        </P>
      </Stack>
    </>
  );
}
