import { NextRequest, NextResponse } from 'next/server';
import { getTokenPools } from '@/lib/coingecko/client';

export const dynamic = 'force-dynamic';

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ mint: string }> }
) {
  const { mint } = await context.params;
  if (!mint || mint.trim().length < 20) {
    return NextResponse.json({ error: 'Invalid Solana token mint' }, { status: 400 });
  }

  const env = await getTokenPools(mint.trim());
  const cleaned = env.data
    .filter((pool) => {
      if (!Number.isFinite(pool.reserveUsd) || pool.reserveUsd < 10_000) return false;
      if (pool.reserveUsd > 100_000_000 && pool.volumeUsd.h24 < 10_000_000) return false;
      return true;
    })
    .sort((a, b) => b.volumeUsd.h24 - a.volumeUsd.h24 || b.reserveUsd - a.reserveUsd)
    .slice(0, 5);

  return NextResponse.json({
    data: cleaned,
    meta: env.meta,
  });
}
