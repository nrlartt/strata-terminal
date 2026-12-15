import type {
  CoinMarketSparkline,
  DerivativeTickerRecord,
  PoolRecord,
} from '@/lib/coingecko/types';
import { computeAmmExitHaircut, pricesToLogReturns } from './tail-risk';

export interface HedgeBetaProfile {
  instrument: 'SOL' | 'BTC' | 'ETH';
  beta: number;
  rSquared: number;
  correlation: number;
  optimalShortNotionalUsd: number;
  bestVenue: string;
  fundingAprPct: number;
  annualCarryCostUsd: number;
  postHedgeCvarUsd: number;
  cvarReductionPct: number;
}

export interface UsEquityMarketStatus {
  status: 'OPEN' | 'CLOSED_EXTENDED_RISK';
  label: string;
  nyTimeFormatted: string;
}

export interface RwaDislocationRow {
  ticker: string;
  assetName: string;
  poolAddress: string;
  poolName: string;
  dexName: string;
  onchainPriceUsd: number;
  referencePriceUsd: number;
  dislocationBps: number;
  roundTripCostBps: number;
  netSpreadBps: number;
  reserveUsd: number;
  actionable: boolean;
}

export function computeOlsBeta(
  portfolioReturns: number[],
  hedgePrices: number[]
): { beta: number; rSquared: number; correlation: number } {
  const hedgeReturns = pricesToLogReturns(hedgePrices);
  const n = Math.min(portfolioReturns.length, hedgeReturns.length);
  if (n < 6) return { beta: 0, rSquared: 0, correlation: 0 };

  const p = portfolioReturns.slice(portfolioReturns.length - n);
  const h = hedgeReturns.slice(hedgeReturns.length - n);

  const mp = p.reduce((a, b) => a + b, 0) / n;
  const mh = h.reduce((a, b) => a + b, 0) / n;

  let cov = 0;
  let varH = 0;
  let varP = 0;
  for (let i = 0; i < n; i++) {
    const dp = p[i] - mp;
    const dh = h[i] - mh;
    cov += dp * dh;
    varH += dh * dh;
    varP += dp * dp;
  }

  if (varH <= 1e-14 || varP <= 1e-14) {
    return { beta: 0, rSquared: 0, correlation: 0 };
  }

  const beta = cov / varH;
  const correlation = cov / Math.sqrt(varH * varP);
  const rSquared = Math.max(0, Math.min(1, correlation * correlation));
  return { beta, rSquared, correlation };
}

export function buildPerpHedgeMatrix(params: {
  portfolioReturns: number[];
  portfolioValueUsd: number;
  cvarUsd: number;
  hedgeSeriesByAsset: Record<'SOL' | 'BTC' | 'ETH', number[]>;
  derivatives: DerivativeTickerRecord[];
  hedgeCoverageRatio: number; // 0.25 .. 1.0
}): HedgeBetaProfile[] {
  const instruments: ('SOL' | 'BTC' | 'ETH')[] = ['SOL', 'BTC', 'ETH'];
  const coverage = Math.max(0.1, Math.min(1.0, params.hedgeCoverageRatio));

  return instruments.map((inst) => {
    const prices = params.hedgeSeriesByAsset[inst] ?? [];
    const { beta, rSquared, correlation } = computeOlsBeta(
      params.portfolioReturns,
      prices
    );

    const optimalShortNotionalUsd = Math.max(
      0,
      params.portfolioValueUsd * Math.max(0, beta) * coverage
    );

    const venues = params.derivatives
      .filter(
        (d) =>
          d.contractType === 'perpetual' &&
          d.indexId.toUpperCase() === inst &&
          d.openInterestUsd > 1_000_000
      )
      .sort((a, b) => b.openInterestUsd - a.openInterestUsd);

    // Pick lowest-cost short venue (highest positive funding rate = short gets paid, or least negative)
    const bestVenueObj =
      venues.length > 0
        ? [...venues].sort(
            (a, b) => (b.fundingRatePct ?? 0) - (a.fundingRatePct ?? 0)
          )[0]
        : null;

    const fundingAprPct = bestVenueObj ? (bestVenueObj.fundingRatePct ?? 0) * 3 * 365 : 0;
    // Short perp receives positive funding and pays negative funding
    const annualCarryCostUsd = -optimalShortNotionalUsd * (fundingAprPct / 100);

    // Variance reduction factor: sqrt(1 - coverage^2 * R^2) when hedge aligns with portfolio
    const residualScale = Math.sqrt(
      Math.max(0.08, 1 - Math.min(0.92, coverage * (2 - coverage) * rSquared))
    );
    const postHedgeCvarUsd = params.cvarUsd * residualScale;
    const cvarReductionPct =
      params.cvarUsd > 0 ? ((params.cvarUsd - postHedgeCvarUsd) / params.cvarUsd) * 100 : 0;

    return {
      instrument: inst,
      beta,
      rSquared,
      correlation,
      optimalShortNotionalUsd,
      bestVenue: bestVenueObj?.market ?? 'CoinGecko Perps',
      fundingAprPct,
      annualCarryCostUsd,
      postHedgeCvarUsd,
      cvarReductionPct,
    };
  });
}

export function getUsEquityMarketStatus(now = new Date()): UsEquityMarketStatus {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });

  const parts = formatter.formatToParts(now);
  const weekday = parts.find((p) => p.type === 'weekday')?.value ?? 'Mon';
  const hour = Number(parts.find((p) => p.type === 'hour')?.value ?? '0');
  const minute = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');
  const mins = hour * 60 + minute;
  const isWeekday = !['Sat', 'Sun'].includes(weekday);
  const isOpen = isWeekday && mins >= 9 * 60 + 30 && mins < 16 * 60;

  return {
    status: isOpen ? 'OPEN' : 'CLOSED_EXTENDED_RISK',
    label: isOpen ? 'US EQUITY SESSION OPEN' : 'US EQUITIES CLOSED · 24/7 GAP RISK',
    nyTimeFormatted: `${weekday} ${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')} ET`,
  };
}

const RWA_ALIASES: Record<string, string> = {
  SP500: 'SPY',
  SPX: 'SPY',
  SPDR: 'SPY',
  NASDAQ: 'QQQ',
  NDX: 'QQQ',
  APPLE: 'AAPL',
  NVIDIA: 'NVDA',
  TESLA: 'TSLA',
  ALPHABET: 'GOOGL',
};

function extractRootTicker(sym: string): string {
  const clean = sym.toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/(X|C|ON|B)$/, '');
  return RWA_ALIASES[clean] ?? clean;
}

export function computeRwaDislocations(
  referenceMarkets: CoinMarketSparkline[],
  solanaPools: PoolRecord[],
  notionalUsd = 25_000
): RwaDislocationRow[] {
  const refByRoot = new Map<string, CoinMarketSparkline>();
  for (const m of referenceMarkets) {
    const candidates = [extractRootTicker(m.symbol)];
    const upperName = m.name.toUpperCase();
    if (upperName.includes('S&P 500') || upperName.includes('SP500')) candidates.push('SPY');
    if (upperName.includes('NASDAQ')) candidates.push('QQQ');
    if (upperName.includes('APPLE')) candidates.push('AAPL');

    for (const root of candidates) {
      const existing = refByRoot.get(root);
      if (!existing || (m.totalVolume24h ?? 0) > (existing.totalVolume24h ?? 0)) {
        refByRoot.set(root, m);
      }
    }
  }

  const rows: RwaDislocationRow[] = [];
  for (const pool of solanaPools) {
    if (pool.priceUsd <= 0 || pool.reserveUsd <= 0) continue;
    const root = extractRootTicker(pool.baseSymbol);
    const ref = refByRoot.get(root);
    if (!ref || ref.currentPrice <= 0) continue;

    const dislocationBps = ((pool.priceUsd - ref.currentPrice) / ref.currentPrice) * 10_000;
    const hc = computeAmmExitHaircut(
      notionalUsd,
      pool.reserveUsd,
      pool.dexId,
      pool.poolFeePct,
      'rwa'
    );
    const roundTripCostBps = hc.totalHaircutBps * 2;
    const netSpreadBps = Math.abs(dislocationBps) - roundTripCostBps;

    rows.push({
      ticker: pool.baseSymbol,
      assetName: ref.name,
      poolAddress: pool.address,
      poolName: pool.name,
      dexName: pool.dexName,
      onchainPriceUsd: pool.priceUsd,
      referencePriceUsd: ref.currentPrice,
      dislocationBps,
      roundTripCostBps,
      netSpreadBps,
      reserveUsd: pool.reserveUsd,
      actionable: netSpreadBps > 5,
    });
  }

  return rows.sort((a, b) => b.netSpreadBps - a.netSpreadBps);
}
