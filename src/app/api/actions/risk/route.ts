import { NextRequest, NextResponse } from 'next/server';
import { getPoolDetail } from '@/lib/coingecko/client';
import { computeAmmExitHaircut } from '@/lib/quant/tail-risk';
import { solveAlmgrenChriss } from '@/lib/quant/almgren-chriss';

export const dynamic = 'force-dynamic';

const ACTION_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, Content-Encoding, Accept-Encoding',
  'X-Action-Version': '2.2',
  'X-Blockchain-Ids': 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp',
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: ACTION_HEADERS });
}

export async function GET(req: NextRequest) {
  const { searchParams, origin } = new URL(req.url);
  const address =
    searchParams.get('address')?.trim() ||
    '58oQChx4yWmvKdwLLZzBi4ChoCc2fqCUWBkwMihLYQo2';
  const notionalUsd = Math.max(1_000, Number(searchParams.get('notional') ?? '50000') || 50_000);

  const detail = await getPoolDetail(address);
  if (!detail.data) {
    return NextResponse.json(
      {
        title: 'STRATA Solana Risk & Optimal Execution',
        icon: `${origin}/favicon.ico`,
        description: 'Pool liquidity metrics temporarily unavailable.',
        label: 'Inspect Risk',
        disabled: true,
      },
      { status: 200, headers: ACTION_HEADERS }
    );
  }

  const pool = detail.data;
  const hc = computeAmmExitHaircut(
    notionalUsd,
    pool.reserveUsd,
    pool.dexId,
    pool.poolFeePct,
    'crypto'
  );
  const ac = solveAlmgrenChriss({
    totalNotionalUsd: notionalUsd,
    reserveUsd: pool.reserveUsd,
    dexId: pool.dexId,
    poolFeePct: pool.poolFeePct,
    realizedVolAnnPct: 85,
    horizonHours: 6,
    slices: 12,
    riskAversionLambda: 1e-5,
  });

  return NextResponse.json(
    {
      type: 'action',
      icon: pool.baseImageUrl || `${origin}/favicon.ico`,
      title: `STRATA · ${pool.name} (${pool.dexName})`,
      description: `TVL $${Math.round(pool.reserveUsd).toLocaleString()} | $${notionalUsd.toLocaleString()} Instant Exit Haircut: ${hc.totalHaircutBps.toFixed(1)} bps ($${hc.haircutUsd.toFixed(2)}) | Almgren-Chriss 6h Optimal Cost: ${ac.optimalCostBps.toFixed(1)} bps (saves $${ac.savingsVsDumpUsd.toFixed(2)}). Data via CoinGecko.`,
      label: `Open ${pool.baseSymbol} Risk`,
      links: {
        actions: [
          {
            type: 'external-link',
            label: `Analyze $${notionalUsd.toLocaleString()} Unwind`,
            href: `${origin}/`,
          },
        ],
      },
    },
    { status: 200, headers: ACTION_HEADERS }
  );
}
