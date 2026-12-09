import { NextResponse } from 'next/server';

import { getMarketPulse } from '@/lib/market-pulse';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const pulse = await getMarketPulse();
    return NextResponse.json({ success: true, data: pulse });
  } catch {
    return NextResponse.json({ success: false, error: 'Failed to load market pulse' }, { status: 500 });
  }
}
