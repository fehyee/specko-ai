'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';

import {
  AiChatIcon,
  GraphMapsIcon,
  InvestigateIcon,
  NewsPulseIcon,
  PortfolioIcon,
  ScreenerIcon,
} from '@/components/icons/product-icons';

import './features-motion.css';

const STAGE_W = 1920;
const STAGE_H = 1080;

type Phase = 'slate' | 'count' | 'play';
type SceneId = 'open' | 'ask' | 'screen' | 'investigate' | 'watch' | 'research' | 'trade' | 'chains' | 'desk' | 'close';

const SCENES: Array<{
  id: SceneId;
  start: number;
  end: number;
  kicker: string;
  long?: boolean;
  caption: ReactNode;
}> = [
  {
    id: 'open',
    start: 0,
    end: 7000,
    kicker: "01  —  WHAT'S POSSIBLE",
    caption: (
      <>
        So, what&apos;s possible with <em>Specko</em>? <em>Quite a lot.</em>
      </>
    ),
  },
  {
    id: 'ask',
    start: 7000,
    end: 16500,
    kicker: '02  —  ASK',
    caption: (
      <>
        You can ask questions about the crypto market and get <em>AI-powered research</em> grounded in <em>real market data.</em>
      </>
    ),
  },
  {
    id: 'screen',
    start: 16500,
    end: 25000,
    kicker: '03  —  SCREENER',
    caption: (
      <>
        You can <em>screen tokens</em>, discover <em>trending pools</em>, track market movements and identify <em className="amber">emerging opportunities.</em>
      </>
    ),
  },
  {
    id: 'investigate',
    start: 25000,
    end: 39000,
    kicker: '04  —  INVESTIGATE',
    long: true,
    caption: (
      <>
        You can investigate any supported <em>token or wallet</em>, explore holder distributions, examine trading activity, analyse wallet performance and uncover connections between addresses using interactive <em>Graph Maps.</em>
      </>
    ),
  },
  {
    id: 'watch',
    start: 39000,
    end: 52000,
    kicker: '05  —  SMART MONEY',
    long: true,
    caption: (
      <>
        You can follow <em>smart money</em>, monitor your favourite tokens and wallets, build <em>watchlists</em> and create <em className="amber">smart alerts</em> around the activity that matters to you.
      </>
    ),
  },
  {
    id: 'research',
    start: 52000,
    end: 65000,
    kicker: '06  —  RESEARCH',
    long: true,
    caption: (
      <>
        You can also investigate findings in dedicated <em>research workspaces</em>, save your discoveries, generate <em>reports</em> and share your research with anyone through <em>public links.</em>
      </>
    ),
  },
  {
    id: 'trade',
    start: 65000,
    end: 83000,
    kicker: '07  —  PORTFOLIO',
    long: true,
    caption: (
      <>
        And Specko goes <em>beyond research.</em> With its integrated portfolio and trading experience, you can manage your assets, swap tokens and execute supported transactions directly from the platform, with <em>confirmation</em> before a trade is placed.
      </>
    ),
  },
  {
    id: 'chains',
    start: 83000,
    end: 93000,
    kicker: '08  —  CHAINS',
    caption: (
      <>
        All of this, across multiple ecosystems: <em>Solana</em>, <em>Base</em>, <em>Arbitrum</em>, <em>Ethereum</em>, <em>Robinhood</em> and <em>BNB Chain.</em>
      </>
    ),
  },
  {
    id: 'desk',
    start: 93000,
    end: 107000,
    kicker: '09  —  ONE DESK',
    long: true,
    caption: (
      <>
        Whether you&apos;re researching a token, tracking a wallet, following smart money, analysing the market or managing your portfolio, Specko brings the tools together in <em>one intelligence desk.</em>
      </>
    ),
  },
  {
    id: 'close',
    start: 107000,
    end: 118000,
    kicker: '10  —  SPECKO',
    caption: (
      <>
        <em>One platform.</em> <em>Multiple chains.</em> A whole new way to understand crypto.
      </>
    ),
  },
];

function indexAt(t: number) {
  const i = SCENES.findIndex((s) => t >= s.start && t < s.end);
  return i === -1 ? SCENES.length - 1 : i;
}

function useStageScale() {
  const [scale, setScale] = useState(1);
  useEffect(() => {
    const fit = () => setScale(Math.min(window.innerWidth / STAGE_W, window.innerHeight / STAGE_H));
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, []);
  return scale;
}

export function FeaturesMotion() {
  const scale = useStageScale();
  const [phase, setPhase] = useState<Phase>('slate');
  const [count, setCount] = useState(3);
  const [run, setRun] = useState(0);
  const [offset, setOffset] = useState(0);

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  useEffect(() => {
    const at = Number(new URLSearchParams(window.location.search).get('at'));
    if (Number.isFinite(at) && at > 0) {
      setOffset(at * 1000);
      setPhase('play');
    }
  }, []);

  useEffect(() => {
    if (phase !== 'count') return;
    setCount(3);
    const a = window.setTimeout(() => setCount(2), 1000);
    const b = window.setTimeout(() => setCount(1), 2000);
    const c = window.setTimeout(() => setPhase('play'), 3000);
    return () => {
      window.clearTimeout(a);
      window.clearTimeout(b);
      window.clearTimeout(c);
    };
  }, [phase, run]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        e.preventDefault();
        if (phase === 'slate') setPhase('count');
      }
      if (e.key === 'r' || e.key === 'R' || e.key === 'Escape') {
        setOffset(0);
        setPhase('slate');
        setRun((n) => n + 1);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [phase]);

  return (
    <div className="feat-root">
      <div className="feat-fit" style={{ width: STAGE_W * scale, height: STAGE_H * scale }}>
        {phase === 'slate' ? <Slate onPlay={() => setPhase('count')} /> : null}
        {phase === 'count' ? (
          <div className="feat-count">
            <div key={count} className="count-num">
              {count}
            </div>
          </div>
        ) : null}
        {phase === 'play' ? <Stage key={run} scale={scale} offset={offset} /> : null}
      </div>
    </div>
  );
}

function Slate({ onPlay }: { onPlay: () => void }) {
  return (
    <div className="feat-slate">
      <div className="slate-card">
        <img src="/brand/specko-logo.png" alt="" className="slate-logo" />
        <div className="slate-kicker">SUBMISSION · 1 MIN 58 SEC</div>
        <h1>Features</h1>
        <p>Narrate the lines as they appear. Press R any time to return here and take it again.</p>
        <button type="button" className="slate-play" onClick={onPlay}>
          PRESS SPACE TO PLAY
        </button>
      </div>
    </div>
  );
}

function Stage({ scale, offset }: { scale: number; offset: number }) {
  const [index, setIndex] = useState(() => indexAt(offset));
  const indexRef = useRef(index);
  const stageRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (offset > 0) return;
    const origin = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const next = indexAt(now - origin);
      if (next !== indexRef.current) {
        indexRef.current = next;
        setIndex(next);
      }
      const duration = SCENES[SCENES.length - 1]?.end ?? 0;
      if (now - origin < duration) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [offset]);

  useEffect(() => {
    const sceneAt = SCENES[indexAt(offset)];
    if (!sceneAt) return;
    const into = offset - sceneAt.start;
    if (into < 80) return;
    const node = stageRef.current;
    if (!node) return;
    const id = requestAnimationFrame(() => {
      node.getAnimations({ subtree: true }).forEach((anim) => {
        anim.currentTime = into;
      });
    });
    return () => cancelAnimationFrame(id);
  }, [offset]);

  const scene = SCENES[index] ?? SCENES[0];
  if (!scene) return null;
  const View = VIEWS[scene.id];

  return (
    <div ref={stageRef} className="feat-stage" style={{ transform: `scale(${scale})` }}>
      <div className="feat-bg" />
      <div className="feat-grid" />
      <div key={scene.id} className="feat-scene">
        <View />
      </div>
      <div className="feat-shade" />
      <div key={`cap-${scene.id}`} className={`feat-cap${scene.long ? ' long' : ''}`}>
        <div className="kicker">{scene.kicker}</div>
        <p>{scene.caption}</p>
      </div>
    </div>
  );
}

const VIEWS: Record<SceneId, () => ReactNode> = {
  open: OpenScene,
  ask: AskScene,
  screen: ScreenScene,
  investigate: InvestigateScene,
  watch: WatchScene,
  research: ResearchScene,
  trade: TradeScene,
  chains: ChainsScene,
  desk: DeskScene,
  close: CloseScene,
};

const TILES = [
  { icon: AiChatIcon, name: 'Ask', sub: 'Questions, grounded' },
  { icon: ScreenerIcon, name: 'Screener', sub: 'Tokens and pools' },
  { icon: GraphMapsIcon, name: 'Graph Maps', sub: 'Address connections' },
  { icon: InvestigateIcon, name: 'Investigate', sub: 'Wallets and tokens' },
  { icon: PortfolioIcon, name: 'Portfolio', sub: 'Assets and swaps' },
  { icon: NewsPulseIcon, name: 'Smart money', sub: 'Who is buying' },
];

function OpenScene() {
  return (
    <div className="open-wrap">
      <img src="/brand/specko-logo.png" alt="" className="open-logo" />
      <div className="cap-grid">
        {TILES.map((tile, i) => (
          <div key={tile.name} className="tile" style={{ animationDelay: `${0.25 + i * 0.12}s` }}>
            <tile.icon />
            <div>
              <b>{tile.name}</b>
              <span>{tile.sub}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function AskScene() {
  return (
    <div className="ask-wrap">
      <div className="mono muted" style={{ fontSize: 13 }}>Ask Specko</div>
      <div className="ask-q">Which Solana pools actually have real liquidity?</div>
      <div className="ask-stats">
        <div className="stat panel wide" style={{ animationDelay: '0.45s' }}>
          <div className="mono k">Grounded answer</div>
          <div className="v">Liquidity is real on the leading pool.</div>
          <svg className="sparkline" viewBox="0 0 320 64" aria-hidden>
            <path d="M2 50 C 30 48, 40 46, 60 40 C 90 30, 110 34, 140 22 C 170 10, 200 18, 230 12 C 260 6, 290 14, 318 4" pathLength={1} />
          </svg>
        </div>
        <div className="stat panel" style={{ animationDelay: '0.7s' }}>
          <div className="mono k">Pool volume</div>
          <div className="v">$4.8M</div>
        </div>
        <div className="stat panel" style={{ animationDelay: '0.9s' }}>
          <div className="mono k">Buyers 24h</div>
          <div className="v">1,284</div>
        </div>
        <div className="stat panel" style={{ animationDelay: '1.1s' }}>
          <div className="mono k">JUP 24h</div>
          <div className="v up">+64.2%</div>
        </div>
      </div>
    </div>
  );
}

const ROWS: Array<[string, string, string, string, string, string, boolean]> = [
  ['JUP', 'Jupiter', '+64.2%', '$186M', 'Solana', 'Trending pool', true],
  ['AERO', 'Aerodrome', '+22.1%', '$41M', 'Base', 'Emerging', false],
  ['BONK', 'Bonk', '+18.4%', '$92M', 'Solana', '', false],
  ['TOSHI', 'Toshi', '+9.4%', '$12M', 'Base', '', false],
  ['WIF', 'dogwifhat', '−3.2%', '$28M', 'Solana', '', false],
];

function ScreenScene() {
  return (
    <div className="screen-wrap">
      <div className="screen-head mono">
        <span>Token</span>
        <span>24h</span>
        <span>Volume</span>
        <span>Chain</span>
        <span>Signal</span>
      </div>
      {ROWS.map((row, i) => (
        <div key={row[0]} className={`s-row panel${row[6] ? ' hot' : ''}`} style={{ animationDelay: `${0.12 + i * 0.12}s` }}>
          <div className="sym">
            <b>{row[0]}</b>
            <span className="name">{row[1]}</span>
          </div>
          <b className={row[2].startsWith('−') ? 'dn' : 'up'}>{row[2]}</b>
          <span>{row[3]}</span>
          <span className="muted">{row[4]}</span>
          {row[5] ? <span className={`mono tag${row[5] === 'Emerging' ? ' amber' : ''}`}>{row[5]}</span> : <span />}
        </div>
      ))}
    </div>
  );
}

function InvestigateScene() {
  return (
    <div className="inv-wrap">
      <div className="inv-top">
        <article className="inv-card panel">
          <div className="mono muted" style={{ fontSize: 12 }}>Token · Solana</div>
          <h3>JUP holders</h3>
          <Bar label="Whales" pct="18%" w="18%" delay="0.35s" />
          <Bar label="Top 50" pct="41%" w="41%" delay="0.5s" />
          <Bar label="The rest" pct="41%" w="41%" delay="0.65s" amber />
        </article>
        <article className="inv-card panel" style={{ animationDelay: '3s' }}>
          <div className="mono muted" style={{ fontSize: 12 }}>Wallet · 8f3a…c21</div>
          <h3 className="up">+18.6% · 30d</h3>
          <div className="muted" style={{ fontSize: 14 }}>Trading activity</div>
          <div className="act" aria-hidden>
            {['40%', '70%', '55%', '90%', '48%', '76%', '62%', '84%'].map((h, i) => (
              <i key={h + i} style={{ ['--h' as string]: h, animationDelay: `${3.3 + i * 0.06}s` }} />
            ))}
          </div>
        </article>
      </div>
      <div className="graph-panel panel">
        <svg viewBox="0 0 1100 320" role="img" aria-label="Graph map">
          <GraphLine d="M220 90 L520 160" />
          <GraphLine d="M880 80 L620 160" />
          <GraphLine d="M280 250 L500 190" />
          <GraphLine d="M820 250 L640 190" />
          <GraphLine d="M520 160 L640 190" />
          <GraphNode x={180} y={90} label="8f3a…c21" />
          <GraphNode x={920} y={80} label="91ab…004" />
          <GraphNode x={540} y={160} label="JUP" />
          <GraphNode x={240} y={250} label="Pool" />
          <GraphNode x={860} y={250} label="02f1…9c8" />
        </svg>
      </div>
    </div>
  );
}

function GraphLine({ d }: { d: string }) {
  return <path className="g-line" d={d} pathLength={1} />;
}

function GraphNode({ x, y, label }: { x: number; y: number; label: string }) {
  return (
    <g>
      <circle className="g-node" cx={x} cy={y} r={22} />
      <text className="g-label" x={x} y={y + 40} textAnchor="middle">
        {label}
      </text>
    </g>
  );
}

function Bar({ label, pct, w, delay, amber }: { label: string; pct: string; w: string; delay: string; amber?: boolean }) {
  return (
    <div className="bar-row">
      <span>{label}</span>
      <div className={`bar${amber ? ' amber' : ''}`}>
        <i style={{ ['--w' as string]: w, animationDelay: delay }} />
      </div>
      <span>{pct}</span>
    </div>
  );
}

function WatchScene() {
  return (
    <div className="watch-wrap">
      <section className="watch-col panel">
        <div className="mono muted" style={{ fontSize: 12 }}>Following</div>
        <h3>Smart money</h3>
        <Feed who="8f3a…c21" what="Bought JUP" amt="$42,000" up />
        <Feed who="91ab…004" what="Bought BONK" amt="$18,400" up />
        <Feed who="c0de…77e" what="Sold WIF" amt="$9,200" />
        <Feed who="02f1…9c8" what="Added RAY" amt="$6,150" up />
      </section>
      <section className="watch-col panel" style={{ animationDelay: '0.8s' }}>
        <div className="mono muted" style={{ fontSize: 12 }}>Watchlist</div>
        <h3>Favourites</h3>
        <div className="star-row"><span><span className="star">★</span>JUP</span><span className="up">+64.2%</span></div>
        <div className="star-row"><span><span className="star">★</span>8f3a…c21</span><span className="muted">Wallet</span></div>
        <div className="star-row"><span><span className="star">★</span>BONK</span><span className="up">+18.4%</span></div>
        <div className="star-row"><span><span className="star">★</span>AERO</span><span className="up">+22.1%</span></div>
      </section>
      <section className="watch-col panel" style={{ animationDelay: '1.4s' }}>
        <div className="mono muted" style={{ fontSize: 12 }}>Alerts</div>
        <h3>Armed</h3>
        <div className="muted" style={{ fontSize: 15, lineHeight: 1.45 }}>
          Fires when the activity you care about shows up. Not every tick.
        </div>
        <div className="alert-card">
          <div className="mono" style={{ color: '#f0b35a', fontSize: 12 }}>Smart alert</div>
          <div style={{ marginTop: 8, fontSize: 18 }}>JUP volume crosses $2M</div>
        </div>
      </section>
    </div>
  );
}

function Feed({ who, what, amt, up }: { who: string; what: string; amt: string; up?: boolean }) {
  return (
    <div className="w-row">
      <span><b>{who}</b> <span className="muted">{what}</span></span>
      <b className={up ? 'up' : 'dn'}>{amt}</b>
    </div>
  );
}

function ResearchScene() {
  return (
    <div className="res-wrap">
      <div className="res-layout">
        <article className="panel" style={{ padding: '22px 24px' }}>
          <div className="mono muted" style={{ fontSize: 12 }}>Workspace</div>
          <h3 style={{ margin: '8px 0 6px', fontFamily: 'var(--font-display), sans-serif', fontSize: 32, fontWeight: 600 }}>JUP flow · Solana</h3>
          <Finding t="Buyer cluster formed 4h ago" d="0.25s" />
          <Finding t="Liquidity is real, not recycled" d="0.7s" />
          <Finding t="Three wallets fund the same pool" d="1.15s" />
          <Finding t="Discovery saved to this case" d="3.4s" />
        </article>
        <div>
          <article className="side-card panel" style={{ animationDelay: '6s' }}>
            <div className="mono muted" style={{ fontSize: 12 }}>Report</div>
            <div style={{ marginTop: 8, fontFamily: 'var(--font-display), sans-serif', fontSize: 28, fontWeight: 600 }}>3 pages generated</div>
            <div className="muted" style={{ marginTop: 6 }}>Findings, holders, and the graph.</div>
          </article>
          <article className="side-card panel" style={{ animationDelay: '8.4s' }}>
            <div className="mono muted" style={{ fontSize: 12 }}>Public link</div>
            <div className="link-pill mono">specko.app/s/jup-flow</div>
            <div className="muted" style={{ marginTop: 8, fontSize: 14 }}>Anyone with the link can read it.</div>
          </article>
        </div>
      </div>
    </div>
  );
}

function Finding({ t, d }: { t: string; d: string }) {
  return (
    <div className="find" style={{ animationDelay: d }}>
      <span>{t}</span>
      <span className="up">●</span>
    </div>
  );
}

function TradeScene() {
  return (
    <div className="trade-wrap">
      <div className="mono" style={{ color: '#7cffb2', fontSize: 13 }}>Beyond research</div>
      <div className="trade-layout">
        <article className="panel" style={{ padding: '22px 24px' }}>
          <div className="mono muted" style={{ fontSize: 12 }}>Portfolio</div>
          <h3 style={{ margin: '8px 0 8px', fontFamily: 'var(--font-display), sans-serif', fontSize: 28, fontWeight: 600 }}>$24,296</h3>
          <div className="hold"><span>SOL <span className="muted">42.8</span></span><b>$7,640</b></div>
          <div className="hold"><span>USDC <span className="muted">1,200</span></span><b>$1,200</b></div>
          <div className="hold"><span>JUP <span className="muted">8,400</span></span><b>$15,456</b></div>
        </article>
        <article className="swap-box panel">
          <div className="mono muted" style={{ fontSize: 12 }}>Swap</div>
          <div className="swap-line"><span className="muted">You pay</span><b>12 SOL</b></div>
          <div className="swap-line"><span className="muted">You receive</span><b className="up">2,148 USDC</b></div>
          <div className="muted" style={{ marginTop: 10, fontSize: 14 }}>1 SOL = 179.0 USDC · Solana</div>
          <div className="confirm">
            <div>
              <div className="mono" style={{ color: '#7cffb2', fontSize: 12 }}>Confirm before the trade</div>
              <div style={{ marginTop: 4 }}>12 SOL → 2,148 USDC</div>
            </div>
            <div className="confirm-btn">CONFIRM</div>
          </div>
        </article>
      </div>
    </div>
  );
}

const CHAINS = [
  ['SOL', 'Solana'],
  ['BASE', 'Base'],
  ['ARB', 'Arbitrum'],
  ['ETH', 'Ethereum'],
  ['HOOD', 'Robinhood'],
  ['BNB', 'BNB Chain'],
];

function ChainsScene() {
  return (
    <div className="chains">
      {CHAINS.map(([mark, name], i) => (
        <article key={name} className="chain panel" style={{ animationDelay: `${1.4 + i * 0.7}s` }}>
          <div className="mark">{mark}</div>
          <b>{name}</b>
        </article>
      ))}
    </div>
  );
}

const DESK = [
  { icon: InvestigateIcon, label: 'Token', delay: '0.4s' },
  { icon: GraphMapsIcon, label: 'Wallet', delay: '2.6s' },
  { icon: AiChatIcon, label: 'Smart money', delay: '4.8s' },
  { icon: ScreenerIcon, label: 'Market', delay: '7s' },
  { icon: PortfolioIcon, label: 'Portfolio', delay: '9.2s' },
];

function DeskScene() {
  return (
    <div className="desk-wrap">
      <div className="desk">
        <div className="rail">
          {DESK.map((item) => (
            <div key={item.label} className="rail-item on" style={{ animationDelay: item.delay }}>
              <item.icon />
              {item.label}
            </div>
          ))}
        </div>
        <div className="desk-main">
          <div className="mono" style={{ color: '#7cffb2', fontSize: 13 }}>Intelligence desk</div>
          <div className="desk-title">One place for the work.</div>
          <div className="desk-pills">
            {['Research a token', 'Track a wallet', 'Follow smart money', 'Read the market', 'Manage a portfolio'].map((pill, i) => (
              <span key={pill} className="mono" style={{ animationDelay: `${0.5 + i * 2.2}s` }}>{pill}</span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function CloseScene() {
  return (
    <div className="close-wrap">
      <img src="/brand/specko-logo.png" alt="" className="close-logo" />
      <div className="close-name">Specko</div>
      <div className="close-chains mono">Solana · Base · Arbitrum · Ethereum · Robinhood · BNB Chain</div>
    </div>
  );
}
