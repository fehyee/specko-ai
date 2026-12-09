import { LearnFigure, P, PageHeading, PullQuote, SectionTitle, Stack, SubTitle } from '@/components/learn/prose';

export default function LearnOverviewPage() {
  return (
    <>
      <PageHeading
        eyebrow="Smart Investigation Core"
        title="Specko AI"
        deck="Platform overview, roadmap and policies."
      />

      <LearnFigure
        src="/learn-assets/image1.png"
        alt="Specko AI banner. Stop searching. Just ask. Research, wallet intelligence, and execution."
      />

      <SectionTitle id="introduction">1 Introduction</SectionTitle>
      <Stack>
        <P>
          SIC stands for <strong className="font-semibold text-sic-foreground">Smart Investigation Core</strong>.
          Specko AI brings token research, wallet analysis and market context into one connected workflow.
          Start with a contract address, wallet address, ticker or relevant description, ask your question and
          explore the supporting evidence.
        </P>
        <P>
          Our aim is to reduce the time traders spend searching across tools so they can focus on understanding
          the activity behind a token. Research, wallet tracking, social context and alerts work together, with
          trading and automation extending the platform through planned releases.
        </P>
      </Stack>
      <PullQuote>Stop searching. Just ask.</PullQuote>

      <SectionTitle id="origin">2 The Origin of SIC</SectionTitle>
      <Stack>
        <P>
          SIC grew from feedback gathered from retail traders and close observation of how they research the
          market. Traders repeatedly described the same difficulty: reconstructing a token’s story from DEX
          trades, wallet movements, contract details and social conversations spread across different tabs.
        </P>
        <P>
          We shaped SIC around those questions. The product puts the information needed for an investigation
          within reach and lets users examine the evidence behind an answer. Trader feedback continues to guide
          our priorities and the next stages of development.
        </P>
      </Stack>

      <SectionTitle id="problems">3 Problems SIC Solves</SectionTitle>

      <SubTitle>Time spent tracing wallet activity</SubTitle>
      <Stack>
        <P>
          Identifying the wallets selling a token can require scrolling through trades, opening wallet histories
          and comparing transactions across explorers. SIC helps users investigate selected activity in a defined
          time window and follow where active wallets move next.
        </P>
        <P>
          A question such as “Who has been actively selling this token over the last 24 hours, and which tokens
          are those wallets buying?” provides a clear starting point for that investigation.
        </P>
      </Stack>

      <SubTitle>Conflicting token and market data</SubTitle>
      <Stack>
        <P>
          Different platforms may show different holder counts, volumes or prices because they use different
          sources, networks and time windows. Investigate helps users examine available contract and transaction
          evidence and understand the basis of a result.
        </P>
      </Stack>

      <SubTitle>Research spread across disconnected tools</SubTitle>
      <Stack>
        <P>
          A token question often leads to a wallet question, then a cluster, a social signal or a trading
          decision. SIC connects the relevant tools so users can continue exploring a finding without repeatedly
          rebuilding the same context.
        </P>
      </Stack>

      <SubTitle>Keeping up with changing activity</SubTitle>
      <Stack>
        <P>
          Wallet movements and market conditions can change while a trader is researching. Watchlists and Smart
          Alerts help users monitor selected activity and receive notifications through supported destinations.
          Users still need to check the underlying information before acting.
        </P>
      </Stack>
    </>
  );
}
