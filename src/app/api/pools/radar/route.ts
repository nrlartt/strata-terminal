import { NextRequest, NextResponse } from 'next/server';
import { getSolanaMegafilterPools } from '@/lib/coingecko/client';
import { computeAmmExitHaircut } from '@/lib/quant/tail-risk';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const notionalUsd = Math.max(1_000, Number(searchParams.get('notional') ?? '50000') || 50_000);
  const minTvl = Math.max(0, Number(searchParams.get('minTvl') ?? '25000') || 25_000);
  const dex = (searchParams.get('dex') ?? 'all').toLowerCase();
  const sort = searchParams.get('sort') ?? 'h24_volume_usd_desc';
  const page = Math.max(1, Math.min(5, Number(searchParams.get('page') ?? '1') || 1));
  const hideSpoof = searchParams.get('hideSpoof') !== '0';

  const envelope = await getSolanaMegafilterPools({ minTvl, dex, sort, page });

  let filteredSpoofCount = 0;
  const enriched = [];

  for (const pool of envelope.data) {
    const uniqueMakers = pool.txns24h.buyers + pool.txns24h.sellers;
    const totalTxns = pool.txns24h.buys + pool.txns24h.sells;
    const spoofFlag =
      pool.reserveUsd > 1_000_000_000 ||
      (pool.volumeUsd.h24 > 500_000_000 && uniqueMakers < 500);

    if (hideSpoof && spoofFlag) {
      filteredSpoofCount++;
      continue;
    }

    const hc = computeAmmExitHaircut(
      notionalUsd,
      pool.reserveUsd,
      pool.dexId,
      pool.poolFeePct,
      'crypto'
    );
    const uniqueTraderRatio = totalTxns > 0 ? Math.min(1, uniqueMakers / totalTxns) : 0;
    const volToTvl = pool.reserveUsd > 0 ? pool.volumeUsd.h24 / pool.reserveUsd : 0;
    const reserveToFdvPct =
      pool.fdvUsd && pool.fdvUsd > 0 ? (pool.reserveUsd / pool.fdvUsd) * 100 : null;
    const washFlag =
      (totalTxns >= 150 && uniqueTraderRatio > 0 && uniqueTraderRatio < 0.08) ||
      (volToTvl > 35 && uniqueTraderRatio > 0 && uniqueTraderRatio < 0.2);

    enriched.push({
      pool,
      exitHaircutBps: hc.totalHaircutBps,
      exitHaircutUsd: hc.haircutUsd,
      uniqueTraderRatio,
      volToTvl,
      reserveToFdvPct,
      washFlag,
      spoofFlag,
    });
  }

  return NextResponse.json({
    data: enriched,
    filteredSpoofCount,
    meta: envelope.meta,
  });
}
