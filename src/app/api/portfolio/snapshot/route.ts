import { NextRequest, NextResponse } from 'next/server';
import {
  getBatchedMarketsWithSparkline,
  getCoinMarketChart,
  getPoolOhlcv,
  getSolanaPoolsMulti,
  getSolanaTokenInfo,
  getTokenPools,
  getTokenizedStocksWithSparkline,
} from '@/lib/coingecko/client';
import type { CoinMarketSparkline, PoolRecord, TokenOnchainInfo } from '@/lib/coingecko/types';
import {
  CATALOG_BY_MINT,
  PORTFOLIO_PRESETS,
  type PortfolioHoldingInput,
} from '@/lib/solana/catalog';
import type { HydratedPosition } from '@/lib/quant/tail-risk';

export const dynamic = 'force-dynamic';

type LookbackMode = '7d' | '30d' | '90d';

async function hydrateHoldings(
  holdings: PortfolioHoldingInput[],
  lookback: LookbackMode = '7d'
) {
  const hedgeIds = ['solana', 'bitcoin', 'ethereum'];
  const cryptoIds = holdings
    .filter((h) => h.assetClass !== 'rwa' && h.coingeckoId)
    .map((h) => h.coingeckoId as string);
  const hasRwa = holdings.some((h) => h.assetClass === 'rwa');

  // Resolve missing pool addresses from catalog or CoinGecko token pools
  const resolvedPools = new Map<string, string>();
  for (const h of holdings) {
    if (h.poolAddress) {
      resolvedPools.set(h.id, h.poolAddress);
    } else if (h.assetClass !== 'stable' && h.mintAddress) {
      const cat = CATALOG_BY_MINT.get(h.mintAddress);
      if (cat?.poolAddress) {
        resolvedPools.set(h.id, cat.poolAddress);
      } else {
        const tp = await getTokenPools(h.mintAddress);
        if (tp.data[0]?.address) resolvedPools.set(h.id, tp.data[0].address);
      }
    }
  }

  const poolAddresses = Array.from(new Set(resolvedPools.values()));
  const nonStableMints = Array.from(
    new Set(
      holdings
        .filter((h) => h.assetClass !== 'stable' && h.mintAddress)
        .map((h) => h.mintAddress)
    )
  );

  const [marketsEnv, rwaEnv, poolsEnv, tokenInfoPairs] = await Promise.all([
    getBatchedMarketsWithSparkline([...hedgeIds, ...cryptoIds]),
    hasRwa ? getTokenizedStocksWithSparkline() : Promise.resolve(null),
    poolAddresses.length > 0 ? getSolanaPoolsMulti(poolAddresses) : Promise.resolve(null),
    Promise.all(
      nonStableMints.map(async (mint) => ({
        mint,
        info: (await getSolanaTokenInfo(mint)).data,
      }))
    ),
  ]);

  const tokenInfoByMint = new Map<string, TokenOnchainInfo>();
  for (const item of tokenInfoPairs) {
    if (item.info) tokenInfoByMint.set(item.mint, item.info);
  }

  const marketById = new Map<string, CoinMarketSparkline>();
  for (const m of marketsEnv.data) marketById.set(m.id, m);
  for (const m of rwaEnv?.data ?? []) marketById.set(m.id, m);

  const poolByAddress = new Map<string, PoolRecord>();
  for (const p of poolsEnv?.data ?? []) poolByAddress.set(p.address, p);

  const barHours = lookback === '7d' ? 1 : 24;
  const chartDays: 30 | 90 | null =
    lookback === '30d' ? 30 : lookback === '90d' ? 90 : null;

  const chartByCoinId = new Map<string, number[]>();
  if (chartDays) {
    const idsToFetch = Array.from(
      new Set([
        ...hedgeIds,
        ...holdings
          .filter((h) => h.assetClass !== 'stable' && h.coingeckoId)
          .map((h) => h.coingeckoId as string),
      ])
    );
    const chartResults = await Promise.all(
      idsToFetch.map(async (id) => ({ id, res: await getCoinMarketChart(id, chartDays) }))
    );
    for (const item of chartResults) {
      if (item.res.data.length >= 6) {
        chartByCoinId.set(item.id, item.res.data);
      }
    }
  }

  const positions: HydratedPosition[] = [];
  for (const h of holdings) {
    const mkt = h.coingeckoId ? marketById.get(h.coingeckoId) : undefined;
    const poolAddr = resolvedPools.get(h.id) ?? null;
    const pool = poolAddr ? poolByAddress.get(poolAddr) : undefined;
    const cat = CATALOG_BY_MINT.get(h.mintAddress);

    let priceSeries: number[] = [];
    if (h.assetClass !== 'stable') {
      if (chartDays && h.coingeckoId && chartByCoinId.has(h.coingeckoId)) {
        priceSeries = chartByCoinId.get(h.coingeckoId) ?? [];
      } else if (!chartDays && mkt?.sparkline7d?.length) {
        priceSeries = mkt.sparkline7d;
      } else if (poolAddr) {
        const tf = chartDays ? 'day' : 'hour';
        const limit = chartDays ?? 168;
        const ohlcv = await getPoolOhlcv(poolAddr, tf, 1, limit);
        if (ohlcv.data.length > 0) {
          priceSeries = ohlcv.data.map((c) => c.close);
        }
      }
    }

    const spotPriceUsd =
      mkt?.currentPrice ??
      pool?.priceUsd ??
      (priceSeries.length > 0 ? priceSeries[priceSeries.length - 1] : 1);
    const tokenInfo = h.mintAddress ? tokenInfoByMint.get(h.mintAddress) : undefined;

    positions.push({
      id: h.id,
      symbol: h.symbol,
      name: h.name,
      assetClass: h.assetClass,
      mintAddress: h.mintAddress,
      poolAddress: poolAddr,
      decimals: h.decimals ?? cat?.decimals ?? 6,
      notionalUsd: Math.max(0, h.notionalUsd),
      spotPriceUsd,
      change24hPct: mkt?.priceChangePct24h ?? pool?.priceChangePct.h24 ?? null,
      reserveUsd: pool?.reserveUsd ?? null,
      poolDepthVerified: Boolean(pool && pool.reserveUsd > 0),
      volume24hUsd: pool?.volumeUsd.h24 ?? mkt?.totalVolume24h ?? null,
      dexId: pool?.dexId ?? 'raydium',
      dexName: pool?.dexName ?? (h.assetClass === 'stable' ? 'Cash' : 'Solana DEX'),
      dexModel: pool?.dexModel ?? 'cpmm',
      poolFeePct: pool?.poolFeePct ?? (h.assetClass === 'stable' ? 0.01 : 0.25),
      hourlyPrices: priceSeries,
      barHours,
      gtScore: tokenInfo?.gtScore ?? null,
      holdersCount: tokenInfo?.holdersCount ?? null,
    });
  }

  const pickSeries = (id: string) => {
    if (chartDays && chartByCoinId.has(id)) return chartByCoinId.get(id) ?? [];
    return marketById.get(id)?.sparkline7d ?? [];
  };

  return {
    positions,
    barHours,
    lookback,
    hedgeSeries: {
      SOL: pickSeries('solana'),
      BTC: pickSeries('bitcoin'),
      ETH: pickSeries('ethereum'),
    },
    meta: marketsEnv.meta,
  };
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const presetId = searchParams.get('preset') ?? 'hybrid-treasury';
  const lbRaw = searchParams.get('lookback');
  const lookback: LookbackMode =
    lbRaw === '30d' || lbRaw === '90d' ? lbRaw : '7d';

  const preset =
    PORTFOLIO_PRESETS.find((p) => p.id === presetId) ?? PORTFOLIO_PRESETS[0];

  const result = await hydrateHoldings(preset.holdings, lookback);
  return NextResponse.json({
    data: {
      presetId: preset.id,
      lookback: result.lookback,
      barHours: result.barHours,
      positions: result.positions,
      hedgeSeries: result.hedgeSeries,
    },
    meta: result.meta,
  });
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      holdings?: PortfolioHoldingInput[];
      lookback?: LookbackMode;
    };
    const holdings =
      Array.isArray(body.holdings) && body.holdings.length > 0
        ? body.holdings
        : PORTFOLIO_PRESETS[0].holdings;
    const lookback: LookbackMode =
      body.lookback === '30d' || body.lookback === '90d' ? body.lookback : '7d';

    const result = await hydrateHoldings(holdings, lookback);
    return NextResponse.json({
      data: {
        lookback: result.lookback,
        barHours: result.barHours,
        positions: result.positions,
        hedgeSeries: result.hedgeSeries,
      },
      meta: result.meta,
    });
  } catch {
    return NextResponse.json({ error: 'Invalid holdings payload' }, { status: 400 });
  }
}
