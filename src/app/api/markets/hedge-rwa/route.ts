import { NextRequest, NextResponse } from 'next/server';
import {
  getDerivatives,
  getSolanaPoolsMulti,
  getTokenizedStocksWithSparkline,
} from '@/lib/coingecko/client';
import {
  computeRwaDislocations,
  getUsEquityMarketStatus,
} from '@/lib/quant/hedge-rwa';
import { VERIFIED_SOLANA_RWA_POOLS } from '@/lib/solana/catalog';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const notionalUsd = Math.max(1_000, Number(searchParams.get('notional') ?? '25000') || 25_000);

  const [derivEnv, stocksEnv, rwaPoolsEnv] = await Promise.all([
    getDerivatives(),
    getTokenizedStocksWithSparkline(),
    getSolanaPoolsMulti(VERIFIED_SOLANA_RWA_POOLS),
  ]);

  const dislocations = computeRwaDislocations(
    stocksEnv.data,
    rwaPoolsEnv.data,
    notionalUsd
  );

  return NextResponse.json({
    data: {
      derivatives: derivEnv.data.filter(
        (d) =>
          d.contractType === 'perpetual' &&
          ['SOL', 'BTC', 'ETH'].includes(d.indexId.toUpperCase())
      ),
      dislocations,
      marketHours: getUsEquityMarketStatus(),
    },
    meta: derivEnv.meta,
  });
}
