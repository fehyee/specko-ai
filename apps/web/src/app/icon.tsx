import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { ImageResponse } from 'next/og';

export const size = { width: 192, height: 192 };
export const contentType = 'image/png';
export const revalidate = 0;
export const id = 'specko-mark-20261210';

export default async function Icon() {
  const logo = await readFile(join(process.cwd(), 'public/brand/specko-logo.png'));
  const src = `data:image/png;base64,${logo.toString('base64')}`;

  return new ImageResponse(
    (
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          width: '100%',
          height: '100%',
          background: '#0b0f0e',
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} width={192} height={192} alt="" />
      </div>
    ),
    size,
  );
}
