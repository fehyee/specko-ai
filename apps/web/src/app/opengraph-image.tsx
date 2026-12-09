import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { ImageResponse } from 'next/og';

import { SITE_NAME, SITE_SLOGAN } from '@/lib/site';

export const alt = `${SITE_NAME} — ${SITE_SLOGAN}`;
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';
export const revalidate = 0;

export default async function OpenGraphImage() {
  const logo = await readFile(join(process.cwd(), 'public/brand/logo.png'));
  const src = `data:image/png;base64,${logo.toString('base64')}`;

  return new ImageResponse(
    (
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          width: '100%',
          height: '100%',
          background: '#050607',
          gap: 28,
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: 168,
            height: 168,
            borderRadius: 28,
            overflow: 'hidden',
            border: '1px solid #1f2933',
          }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={src} width={168} height={168} alt="" />
        </div>
        <div
          style={{
            display: 'flex',
            color: '#F2F4F7',
            fontSize: 64,
            fontWeight: 700,
            letterSpacing: 10,
          }}
        >
          Specko AI
        </div>
        <div
          style={{
            display: 'flex',
            color: '#BDFF00',
            fontSize: 28,
            letterSpacing: 1,
            textAlign: 'center',
            maxWidth: 900,
          }}
        >
          Onchain intelligence and automated execution
        </div>
      </div>
    ),
    size,
  );
}
