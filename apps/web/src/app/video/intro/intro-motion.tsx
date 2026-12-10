'use client';

import { useEffect, useState, type ReactNode } from 'react';

import './intro-motion.css';

const STAGE_W = 1920;
const STAGE_H = 1080;

type Phase = 'slate' | 'count' | 'play';

const TICKS: Array<[string, string, string, boolean]> = [
  ['SOL', '178.42', '+2.4%', true],
  ['ETH', '3,642', '+1.1%', true],
  ['BTC', '97,240', '−0.4%', false],
  ['JUP', '1.84', '+64.2%', true],
  ['BONK', '0.000021', '+11.8%', true],
  ['WIF', '2.41', '−3.2%', false],
  ['RAY', '4.18', '+5.6%', true],
  ['JTO', '3.02', '+8.1%', true],
  ['ORCA', '3.77', '+4.2%', true],
  ['PYTH', '0.42', '−1.6%', false],
];

const FEED: Array<[string, string, 'buy' | 'sell', string]> = [
  ['09:14:01', '8f3a…c21', 'buy', '12,400 JUP'],
  ['09:14:01', '91ab…004', 'sell', '840 SOL'],
  ['09:14:02', 'c0de…77e', 'buy', '2.1 ETH'],
  ['09:14:02', '44aa…190', 'buy', '60,200 BONK'],
  ['09:14:03', 'b71e…aa2', 'sell', '14.4 WIF'],
  ['09:14:03', '02f1…9c8', 'buy', '900 RAY'],
  ['09:14:04', 'ee12…043', 'buy', '3,400 JTO'],
  ['09:14:04', '77c0…bba', 'sell', '1.8 BTC'],
  ['09:14:05', 'a91f…220', 'buy', '22,100 JUP'],
  ['09:14:05', '10bc…e4d', 'sell', '510 SOL'],
  ['09:14:06', 'd4e0…881', 'buy', '6.2 ETH'],
  ['09:14:06', '19fa…c02', 'buy', '1,150 PYTH'],
];

const NOISE = Array.from({ length: 8 }, (_, col) =>
  Array.from({ length: 22 }, (_, row) => {
    const n = (col * 104729 + row * 7919) % 0xffffff;
    const amt = ((col * 17 + row * 53) % 90000) / 100;
    return `${n.toString(16).padStart(6, '0')}   ${amt.toFixed(2)}`;
  }),
);

function buildCandles(count: number) {
  let price = 96;
  const rows = [];
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    const wave = Math.sin(i / 2.6) * 1.6 + Math.cos(i / 6.2) * 0.9;
    const lift = t > 0.78 ? (t - 0.78) * 46 : 0;
    const open = price;
    const close = open + wave * 0.45 + lift * 0.5 + (((i * 37) % 9) - 4) * 0.28;
    const high = Math.max(open, close) + 0.9 + ((i * 13) % 4) * 0.28;
    const low = Math.min(open, close) - 0.75 - ((i * 19) % 3) * 0.25;
    price = close;
    rows.push({ open, close, high, low, up: close >= open });
  }
  return rows;
}

const CANDLES = buildCandles(48);

function chartGeometry() {
  const W = 900;
  const H = 520;
  const padL = 14;
  const padR = 52;
  const padT = 16;
  const padB = 84;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const max = Math.max(...CANDLES.map((c) => c.high)) + 1.5;
  const min = Math.min(...CANDLES.map((c) => c.low)) - 1.5;
  const yOf = (v: number) => padT + ((max - v) / (max - min)) * plotH;
  const slot = plotW / CANDLES.length;
  const bodyW = Math.max(6, slot * 0.5);
  const candles = CANDLES.map((c, i) => {
    const cx = padL + slot * i + slot / 2;
    const yOpen = yOf(c.open);
    const yClose = yOf(c.close);
    return {
      cx,
      yHigh: yOf(c.high),
      yLow: yOf(c.low),
      top: Math.min(yOpen, yClose),
      height: Math.max(2, Math.abs(yClose - yOpen)),
      up: c.up,
    };
  });
  const line = candles
    .map((c, i) => `${i ? 'L' : 'M'} ${c.cx.toFixed(1)} ${yOf(CANDLES[i]?.close ?? 0).toFixed(1)}`)
    .join(' ');
  const plotBottom = padT + plotH;
  const lastCandle = candles[candles.length - 1];
  const firstCandle = candles[0];
  const area =
    lastCandle && firstCandle
      ? `${line} L ${lastCandle.cx.toFixed(1)} ${plotBottom.toFixed(1)} L ${firstCandle.cx.toFixed(1)} ${plotBottom.toFixed(1)} Z`
      : '';
  const volMax = Math.max(...CANDLES.map((c) => Math.abs(c.close - c.open) + 0.8));
  const volumes = CANDLES.map((c, i) => {
    const mag = Math.abs(c.close - c.open) + 0.8;
    const h = (mag / volMax) * 56;
    return {
      x: (candles[i]?.cx ?? 0) - bodyW / 2,
      y: H - 18 - h,
      h,
      w: bodyW,
      up: c.up,
    };
  });
  const grids = [0, 0.33, 0.66, 1].map((t) => ({
    gy: padT + t * plotH,
    label: (max - t * (max - min)).toFixed(0),
  }));
  return { W, H, candles, bodyW, line, area, volumes, grids };
}

const CHART = chartGeometry();

const CARDS: Array<{
  cls: string;
  kicker: string;
  title: string;
  d0: string;
  d1: string;
  glyph: 'chart' | 'why' | 'where' | 'meaning' | 'news' | 'flows';
  tone: string;
}> = [
  { cls: 'card-price', kicker: "What's moving", title: 'JUP  +64.2%', d0: 'On any chart', d1: 'On any chart', glyph: 'chart', tone: '#7cffb2' },
  { cls: 'card-why', kicker: 'Why', title: 'Catalyst', d0: 'Still unknown', d1: 'Connected', glyph: 'why', tone: '#f0b35a' },
  { cls: 'card-where', kicker: 'Where', title: '142 wallets', d0: 'Unlabeled flow', d1: 'Connected', glyph: 'where', tone: '#f0b35a' },
  { cls: 'card-meaning', kicker: 'What it means', title: 'Signal', d0: 'Not formed', d1: 'Connected', glyph: 'meaning', tone: '#f0b35a' },
  { cls: 'card-news', kicker: 'News', title: '38 posts', d0: 'Unlinked', d1: 'Connected', glyph: 'news', tone: '#f0b35a' },
  { cls: 'card-flows', kicker: 'Flows', title: 'DEX  ·  CEX', d0: 'Separate feeds', d1: 'Connected', glyph: 'flows', tone: '#f0b35a' },
];

/** Orbit slots. Keep in sync with the card keyframes in intro-motion.css. */
const ORBIT: Array<[number, number]> = [
  [430, 124],
  [1210, 124],
  [168, 360],
  [1472, 360],
  [430, 608],
  [1210, 608],
];

const CARD_W = 280;
const CARD_H = 112;
const HUB = { x: 960, y: 368 };
const HUB_GAP = 150;

function connector(x: number, y: number) {
  const cx = x + CARD_W / 2;
  const cy = y + CARD_H / 2;
  const dx = HUB.x - cx;
  const dy = HUB.y - cy;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const tx = ux !== 0 ? CARD_W / 2 / Math.abs(ux) : Infinity;
  const ty = uy !== 0 ? CARD_H / 2 / Math.abs(uy) : Infinity;
  const edge = Math.min(tx, ty);
  return {
    x1: cx + ux * edge,
    y1: cy + uy * edge,
    x2: HUB.x - ux * HUB_GAP,
    y2: HUB.y - uy * HUB_GAP,
  };
}

const LINES = ORBIT.map(([x, y]) => connector(x, y));

function Glyph({ name, color }: { name: (typeof CARDS)[number]['glyph']; color: string }) {
  const common = { width: 16, height: 16, viewBox: '0 0 24 24', fill: 'none', stroke: color, strokeWidth: 1.7, 'aria-hidden': true as const };
  if (name === 'chart') {
    return (
      <svg {...common}>
        <path d="M4 16l5-6 4 3 7-8" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  if (name === 'why') {
    return (
      <svg {...common}>
        <circle cx="12" cy="12" r="8" />
        <path d="M9.5 9.5a2.5 2.5 0 1 1 3.2 2.4c-.7.3-1.2.9-1.2 1.6V14" strokeLinecap="round" />
        <circle cx="12" cy="17" r="0.8" fill={color} stroke="none" />
      </svg>
    );
  }
  if (name === 'where') {
    return (
      <svg {...common}>
        <circle cx="7" cy="9" r="2" />
        <circle cx="16" cy="8" r="2" />
        <circle cx="12" cy="16" r="2" />
        <path d="M8.6 10.2l2.2 4.2M14.4 9.6L13.2 14" />
      </svg>
    );
  }
  if (name === 'meaning') {
    return (
      <svg {...common}>
        <path d="M12 4l1.6 4.8H18l-3.6 2.8 1.4 4.8L12 14.6 8.2 16.4 9.6 11.6 6 8.8h4.4z" strokeLinejoin="round" />
      </svg>
    );
  }
  if (name === 'news') {
    return (
      <svg {...common}>
        <path d="M5 6h11v12H8a3 3 0 0 1-3-3V6z" />
        <path d="M16 9h3v7a2 2 0 0 1-2 2h-1" />
        <path d="M8 10h5M8 13h5" strokeLinecap="round" />
      </svg>
    );
  }
  return (
    <svg {...common}>
      <path d="M4 12h6M14 12h6M10 8l4 4-4 4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function CountUp({
  to,
  duration = 3400,
  format,
}: {
  to: number;
  duration?: number;
  format: (n: number) => string;
}) {
  const [n, setN] = useState(0);
  useEffect(() => {
    const start = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / duration);
      setN(to * (1 - (1 - p) ** 3));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [to, duration]);
  return <>{format(n)}</>;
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

export function IntroMotion() {
  const scale = useStageScale();
  const [phase, setPhase] = useState<Phase>('slate');
  const [count, setCount] = useState(3);
  const [run, setRun] = useState(0);

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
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
        setPhase('slate');
        setRun((n) => n + 1);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [phase]);

  return (
    <div className="intro-root">
      <div className="intro-fit" style={{ width: STAGE_W * scale, height: STAGE_H * scale }}>
        {phase === 'slate' ? <Slate onPlay={() => setPhase('count')} /> : null}
        {phase === 'count' ? (
          <div className="intro-count">
            <div key={count} className="count-num">
              {count}
            </div>
          </div>
        ) : null}
        {phase === 'play' ? <Stage key={run} scale={scale} /> : null}
      </div>
    </div>
  );
}

function Slate({ onPlay }: { onPlay: () => void }) {
  return (
    <div className="intro-slate">
      <div className="slate-card">
        <img src="/brand/specko-logo.png" alt="" className="slate-logo" />
        <div className="slate-kicker">SUBMISSION · 38 SECONDS</div>
        <h1>Intro</h1>
        <p>Narrate the lines as they appear. Press R any time to return here and take it again.</p>
        <button type="button" className="slate-play" onClick={onPlay}>
          PRESS SPACE TO PLAY
        </button>
      </div>
    </div>
  );
}

function Stage({ scale }: { scale: number }) {
  const ticks = [...TICKS, ...TICKS];
  const feed = [...FEED, ...FEED];

  return (
    <div className="intro-stage" style={{ transform: `scale(${scale})` }}>
      <div className="intro-world">
        <div className="intro-bg" />
        <div className="intro-grid" />
        <div className="intro-wash" />
        <div className="intro-wash-mint" />

        <div className="intro-noise" aria-hidden>
          {NOISE.map((col, i) => (
            <div className="noise-col" key={i}>
              <div className="noise-track">
                {[...col, ...col].map((line, j) => (
                  <span key={j}>{line}</span>
                ))}
              </div>
            </div>
          ))}
        </div>

        <div className="intro-ticker" aria-hidden>
          <div className="ticker-track">
            {ticks.map(([sym, px, chg, up], i) => (
              <span className="tick" key={`${sym}-${i}`}>
                <b>{sym}</b>
                {px}
                <span className={up ? 'up' : 'dn'}>{chg}</span>
              </span>
            ))}
          </div>
        </div>

        <div className="g-data" aria-hidden>
          <div className="data-panel">
            <div className="panel-head">
              <span className="live-dot" />
              LIVE
              <span>MARKET TAPE</span>
              <span className="grow">
                <CountUp to={2.4} format={(n) => `${n.toFixed(2)}M`} /> events
              </span>
            </div>
            <div className="chart-wrap">
              <svg className="chart-svg" viewBox={`0 0 ${CHART.W} ${CHART.H}`} role="img" aria-label="Market chart">
                <defs>
                  <linearGradient id="intro-area" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#7cffb2" stopOpacity="0.28" />
                    <stop offset="100%" stopColor="#7cffb2" stopOpacity="0" />
                  </linearGradient>
                </defs>
                {CHART.grids.map((g) => (
                  <g key={g.gy}>
                    <line x1={14} x2={CHART.W - 52} y1={g.gy} y2={g.gy} stroke="#2a3832" strokeWidth="1" />
                    <text x={CHART.W - 8} y={g.gy + 4} textAnchor="end" fill="#8fa399" fontSize="12" fontFamily="ui-monospace, monospace">
                      {g.label}
                    </text>
                  </g>
                ))}
                {CHART.volumes.map((v, i) => (
                  <rect
                    key={`v-${i}`}
                    className="candle"
                    x={v.x}
                    y={v.y}
                    width={v.w}
                    height={v.h}
                    rx={1}
                    fill={v.up ? 'rgba(124,255,178,0.35)' : 'rgba(240,179,90,0.35)'}
                    style={{ animationDelay: `${0.35 + i * 0.07}s` }}
                  />
                ))}
                {CHART.candles.map((c, i) => (
                  <g key={i}>
                    <line
                      className="wick"
                      x1={c.cx}
                      x2={c.cx}
                      y1={c.yHigh}
                      y2={c.yLow}
                      stroke={c.up ? '#7cffb2' : '#f0b35a'}
                      strokeWidth="1.4"
                      style={{ animationDelay: `${0.4 + i * 0.07}s` }}
                    />
                    <rect
                      className="candle"
                      x={c.cx - CHART.bodyW / 2}
                      y={c.top}
                      width={CHART.bodyW}
                      height={c.height}
                      rx={1}
                      fill={c.up ? '#7cffb2' : '#f0b35a'}
                      style={{ animationDelay: `${0.4 + i * 0.07}s` }}
                    />
                  </g>
                ))}
                <path className="price-area" d={CHART.area} fill="url(#intro-area)" />
                <path className="price-line" d={CHART.line} pathLength={1} />
              </svg>
              <div className="crosshair" />
            </div>
            <div className="feed">
              <div className="feed-track">
                {feed.map((row, i) => (
                  <div className="feed-row" key={i}>
                    <span>{row[0]}</span>
                    <span>{row[1]}</span>
                    <span className={row[2]}>{row[3]}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <Chip x={36} y={196} k="WALLETS" v={<CountUp to={126904} format={(n) => Math.round(n).toLocaleString('en-US')} />} />
          <Chip x={1568} y={168} k="VOLUME" v={<CountUp to={4.8} format={(n) => `$${n.toFixed(1)}B`} />} />
          <Chip x={64} y={470} k="LIQUIDITY" v="$912M" />
          <Chip x={1588} y={470} k="POOLS" v="14,332" />
          <Chip x={300} y={748} k="TRANSFERS" v="1.2M" />
          <Chip x={1288} y={752} k="SMART MONEY" v="86 active" />
        </div>

        <div className="intro-word" aria-hidden>
          <span className="stroke">understanding</span>
        </div>

        <div className="intro-hero">
          <div className="hero-card">
            <div className="hero-kicker">WHAT&apos;S MOVING</div>
            <div className="hero-row">
              <div>
                <div className="hero-sym">JUP · JUPITER</div>
                <div className="hero-px">+64.2%</div>
                <div className="hero-sub">24 hour move</div>
              </div>
              <svg className="spark" viewBox="0 0 240 84" aria-hidden>
                <path
                  d="M4 64 C 28 62, 40 50, 58 52 C 80 54, 92 30, 114 26 C 136 22, 150 34, 170 18 C 190 4, 214 14, 236 6"
                  pathLength={1}
                />
              </svg>
            </div>
            <div className="hero-foot">
              <span>VOLUME $186M</span>
              <span>VISIBLE ON ANY CHART</span>
            </div>
          </div>
        </div>

        <svg className="links" viewBox="0 0 1920 1080" aria-hidden>
          <defs>
            <filter id="intro-glow" x="-20%" y="-20%" width="140%" height="140%">
              <feGaussianBlur stdDeviation="2.2" result="b" />
              <feMerge>
                <feMergeNode in="b" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>
          <circle className="gap-ring" cx={HUB.x} cy={HUB.y} r="122" />
          {LINES.map((line, i) => (
            <path
              key={i}
              className={`link link-${i}`}
              d={`M ${line.x1.toFixed(1)} ${line.y1.toFixed(1)} L ${line.x2.toFixed(1)} ${line.y2.toFixed(1)}`}
              pathLength={1}
            />
          ))}
        </svg>

        <div className="intro-question">
          <div className="q-k">STILL SEPARATE</div>
          <ol>
            <li>Why it&apos;s moving</li>
            <li>Where it comes from</li>
            <li>What it means</li>
          </ol>
        </div>

        {CARDS.map((card) => (
          <article key={card.cls} className={`card ${card.cls}`}>
            <div className="card-k">
              <Glyph name={card.glyph} color={card.tone} />
              {card.kicker}
            </div>
            <div className="card-title">{card.title}</div>
            <div className="card-detail">
              <span className="d0">{card.d0}</span>
              <span className="d1">{card.d1}</span>
            </div>
          </article>
        ))}

        <div className="intro-finale">
          <div className="finale-ring" />
          <div className="finale-lock">
            <img src="/brand/specko-logo.png" alt="" className="finale-logo" />
            <div className="finale-name">Specko</div>
          </div>
        </div>
      </div>

      <div className="intro-shade" />
      <Caption
        n="cap-1"
        kicker="01  —  THE MARKET"
        text={
          <>
            Crypto markets generate an <em>extraordinary amount of data.</em>
          </>
        }
      />
      <Caption
        n="cap-2"
        kicker="02  —  THE GAP"
        text={
          <>
            But data alone doesn&apos;t create <em className="amber">understanding.</em>
          </>
        }
      />
      <Caption
        n="cap-3"
        kicker="03  —  WHAT'S MOVING"
        text={
          <>
            Discovering <em>what&apos;s moving</em> is easy.
          </>
        }
      />
      <Caption
        n="cap-4 long"
        kicker="04  —  THE HARD PART"
        text={
          <>
            Understanding <em className="amber">why</em> it&apos;s moving, <em className="amber">where</em> the activity is coming from, and <em className="amber">what it means</em> requires connecting information across <em>multiple sources.</em>
          </>
        }
      />
      <Caption
        n="cap-5"
        kicker="05  —  SPECKO"
        text={
          <>
            That&apos;s the problem we&apos;re solving with <em>Specko.</em>
          </>
        }
      />
      <div className="intro-veil" />
    </div>
  );
}

function Chip({ x, y, k, v }: { x: number; y: number; k: string; v: ReactNode }) {
  return (
    <div className="chip" style={{ left: x, top: y }}>
      <div className="k">{k}</div>
      <div className="v">{v}</div>
    </div>
  );
}

function Caption({ n, kicker, text }: { n: string; kicker: string; text: ReactNode }) {
  return (
    <div className={`intro-cap ${n}`}>
      <div className="kicker">{kicker}</div>
      <p>{text}</p>
    </div>
  );
}
