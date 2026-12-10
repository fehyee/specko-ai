import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { ImageResponse } from 'next/og';

import { fetchPublicConviction } from '@/lib/convictions';

export const alt = 'Conviction Call-out';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';
export const revalidate = 0;
export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ slug: string }> };

function holdingText(card: Awaited<ReturnType<typeof fetchPublicConviction>>): string {
  if (card.holding === 'holding') return 'Still holding';
  if (card.holding === 'exited') return 'Exited';
  if (card.holding === 'frozen') return 'Verified buy';
  if (card.status === 'EXITED') return 'Exited';
  return 'Still holding';
}

function formatPrice(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return '—';
  if (n >= 1000) return `$${n.toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
  if (n >= 1) return `$${n.toLocaleString(undefined, { maximumFractionDigits: 4 })}`;
  return `$${Number(n.toPrecision(4))}`;
}

function formatMcap(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return '—';
  const abs = Math.abs(n);
  if (abs >= 1e12) return `$${(n / 1e12).toFixed(2)}T`;
  if (abs >= 1e9) return `$${(n / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `$${(n / 1e6).toFixed(2)}M`;
  if (abs >= 1e3) return `$${(n / 1e3).toFixed(1)}K`;
  return formatPrice(n);
}

export default async function ConvictionOgImage({ params }: Props) {
  const { slug } = await params;
  const logo = await readFile(join(process.cwd(), 'public/brand/specko-logo.png'));
  const src = `data:image/png;base64,${logo.toString('base64')}`;

  let symbol = 'TOKEN';
  let handle = 'sic';
  let chain = '';
  let status = 'Still holding';
  let note: string | null = null;
  let priceLabel = '—';
  let mcapLabel = '—';
  try {
    const card = await fetchPublicConviction(slug);
    symbol = card.token.symbol;
    handle = card.handle;
    chain = card.token.chain;
    status = holdingText(card);
    note = card.note;
    priceLabel = formatPrice(card.priceUsd);
    mcapLabel = formatMcap(card.marketCapUsd);
  } catch {
    /* fallback brand card */
  }

  return new ImageResponse(
    (
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          width: '100%',
          height: '100%',
          background: '#050607',
          padding: 48,
        }}
      >
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            width: 1040,
            height: 534,
            border: '2px solid #BDFF00',
            background: '#0b0d10',
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 24,
              padding: '36px 40px 28px',
            }}
          >
            <div
              style={{
                display: 'flex',
                width: 72,
                height: 72,
                borderRadius: 16,
                overflow: 'hidden',
                border: '1px solid #1f2933',
              }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={src} width={72} height={72} alt="" />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column' }}>
              <div
                style={{
                  display: 'flex',
                  color: '#BDFF00',
                  fontSize: 22,
                  letterSpacing: 4,
                  fontWeight: 700,
                }}
              >
                CONVICTION CALL-OUT
              </div>
              <div
                style={{
                  display: 'flex',
                  color: '#F2F4F7',
                  fontSize: 72,
                  fontWeight: 700,
                  letterSpacing: 1,
                  lineHeight: 1,
                }}
              >
                ${symbol}
              </div>
              <div style={{ display: 'flex', color: '#9AA4B2', fontSize: 24, marginTop: 6 }}>
                {chain ? `${chain.toUpperCase()} · ` : ''}@{handle}
              </div>
            </div>
          </div>

          <div
            style={{
              display: 'flex',
              borderTop: '1px solid #1f2933',
              marginTop: 'auto',
            }}
          >
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                flex: 1,
                padding: '22px 32px',
                borderRight: '1px solid #1f2933',
              }}
            >
              <div style={{ display: 'flex', color: '#9AA4B2', fontSize: 18, letterSpacing: 3 }}>
                PRICE
              </div>
              <div style={{ display: 'flex', color: '#F2F4F7', fontSize: 28, marginTop: 6 }}>
                {priceLabel}
              </div>
            </div>
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                flex: 1,
                padding: '22px 32px',
                borderRight: '1px solid #1f2933',
              }}
            >
              <div style={{ display: 'flex', color: '#9AA4B2', fontSize: 18, letterSpacing: 3 }}>
                MCAP
              </div>
              <div style={{ display: 'flex', color: '#F2F4F7', fontSize: 28, marginTop: 6 }}>
                {mcapLabel}
              </div>
            </div>
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                flex: 1,
                padding: '22px 32px',
                borderRight: '1px solid #1f2933',
              }}
            >
              <div style={{ display: 'flex', color: '#9AA4B2', fontSize: 18, letterSpacing: 3 }}>
                TRADER
              </div>
              <div style={{ display: 'flex', color: '#F2F4F7', fontSize: 28, marginTop: 6 }}>
                @{handle}
              </div>
            </div>
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                flex: 1,
                padding: '22px 32px',
              }}
            >
              <div style={{ display: 'flex', color: '#9AA4B2', fontSize: 18, letterSpacing: 3 }}>
                STATUS
              </div>
              <div style={{ display: 'flex', color: '#BDFF00', fontSize: 28, marginTop: 6 }}>
                {status}
              </div>
            </div>
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              borderTop: '1px solid #1f2933',
              padding: '16px 40px',
              color: '#9AA4B2',
              fontSize: 20,
            }}
          >
            <div style={{ display: 'flex' }}>
              {note ? note.slice(0, 80) : 'Verified buy · wallet private'}
            </div>
            <div style={{ display: 'flex', color: '#BDFF00' }}>specko.ai</div>
          </div>
        </div>
      </div>
    ),
    size,
  );
}
