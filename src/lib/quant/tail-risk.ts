import type { AssetClass } from '@/lib/solana/catalog';
import { getDexSpec } from '@/lib/solana/catalog';

export type ConfidenceLevel = 0.95 | 0.99;
export type RiskHorizonDays = 1 | 7;
export type StressRegimeId =
  | 'baseline'
  | 'sol_crash'
  | 'liquidity_crunch'
  | 'tail_contagion'
  | 'weekend_rwa_gap';

export interface HydratedPosition {
  id: string;
  symbol: string;
  name: string;
  assetClass: AssetClass;
  mintAddress: string;
  poolAddress: string | null;
  decimals?: number;
  notionalUsd: number;
  spotPriceUsd: number;
  change24hPct: number | null;
  reserveUsd: number | null;
  poolDepthVerified?: boolean;
  volume24hUsd: number | null;
  dexId: string;
  dexName: string;
  dexModel: 'clmm' | 'dlmm' | 'cpmm';
  poolFeePct: number;
  hourlyPrices: number[];
  barHours?: number;
  gtScore?: number | null;
  holdersCount?: number | null;
}

export interface AmmHaircutResult {
  impactBps: number;
  feeBps: number;
  totalHaircutBps: number;
  haircutUsd: number;
  depthUtilizationPct: number;
}

export interface DistributionBin {
  centerPct: number;
  minPct: number;
  maxPct: number;
  count: number;
  empiricalDensity: number;
  normalDensity: number;
  isTail: boolean;
}

export interface AssetRiskContribution {
  id: string;
  symbol: string;
  assetClass: AssetClass;
  weightPct: number;
  notionalUsd: number;
  realizedVolAnnPct: number;
  exitHaircutBps: number;
  exitHaircutUsd: number;
  componentMarketVarUsd: number;
  componentLvarUsd: number;
  lvarSharePct: number;
  reserveUsd: number | null;
  poolDepthVerified: boolean;
  gtScore?: number | null;
  holdersCount?: number | null;
}

export interface StressScenarioRow {
  id: StressRegimeId;
  label: string;
  stressedLossUsd: number;
  lvarUsd: number;
  lvarPct: number;
  haircutUsd: number;
}

export interface TailRiskSummary {
  markValueUsd: number;
  realizableExitUsd: number;
  totalExitHaircutUsd: number;
  totalExitHaircutBps: number;
  meanHourlyReturn: number;
  annualizedVolPct: number;
  skewness: number;
  excessKurtosis: number;
  gaussianZ: number;
  cornishFisherZ: number;
  gaussianVarUsd: number;
  gaussianVarPct: number;
  cornishFisherVarUsd: number;
  cornishFisherVarPct: number;
  expectedShortfallUsd: number;
  expectedShortfallPct: number;
  lvarUsd: number;
  lvarPct: number;
  tailMultiplier: number; // CF-VaR / Gaussian-VaR
  portfolioHourlyReturns: number[];
  histogram: DistributionBin[];
  assetContributions: AssetRiskContribution[];
  stressScenarios: StressScenarioRow[];
}

export function computeAmmExitHaircut(
  notionalUsd: number,
  reserveUsd: number | null,
  dexId: string,
  poolFeePct: number,
  assetClass: AssetClass
): AmmHaircutResult {
  const safeNotional = Math.max(0, notionalUsd);
  if (safeNotional === 0) {
    return { impactBps: 0, feeBps: 0, totalHaircutBps: 0, haircutUsd: 0, depthUtilizationPct: 0 };
  }
  if (assetClass === 'stable') {
    const feeBps = 1.0;
    return {
      impactBps: 0,
      feeBps,
      totalHaircutBps: feeBps,
      haircutUsd: (safeNotional * feeBps) / 10_000,
      depthUtilizationPct: 0,
    };
  }

  // Fallback conservative reserve assumption if pool depth is unavailable
  const effectiveReserve = Math.max(1_000, reserveUsd ?? 150_000);
  const halfReserve = effectiveReserve / 2;
  const cpImpactBps = (safeNotional / (halfReserve + safeNotional)) * 10_000;
  const spec = getDexSpec(dexId);
  const depthRatio = safeNotional / effectiveReserve;

  let impactBps = cpImpactBps;
  if (spec.model === 'clmm' || spec.model === 'dlmm') {
    const activeShare = 0.05;
    if (depthRatio <= activeShare) {
      impactBps = cpImpactBps / spec.concentrationFactor;
    } else {
      const inner =
        ((effectiveReserve * activeShare) / (halfReserve + effectiveReserve * activeShare)) *
        (10_000 / spec.concentrationFactor);
      const excess = safeNotional - effectiveReserve * activeShare;
      const outer = (excess / (halfReserve * 0.45 + excess)) * 10_000;
      impactBps = Math.min(9_500, inner + outer);
    }
  }

  const feeBps = Math.max(0, poolFeePct) * 100;
  const totalHaircutBps = Math.min(9_800, feeBps + impactBps);
  return {
    impactBps,
    feeBps,
    totalHaircutBps,
    haircutUsd: (safeNotional * totalHaircutBps) / 10_000,
    depthUtilizationPct: Math.min(100, depthRatio * 100),
  };
}

export function pricesToLogReturns(prices: number[]): number[] {
  const out: number[] = [];
  for (let i = 1; i < prices.length; i++) {
    if (prices[i] > 0 && prices[i - 1] > 0) {
      out.push(Math.log(prices[i] / prices[i - 1]));
    }
  }
  return out;
}

export function computeMoments(series: number[]): {
  mean: number;
  std: number;
  skewness: number;
  excessKurtosis: number;
} {
  const n = series.length;
  if (n < 4) return { mean: 0, std: 0, skewness: 0, excessKurtosis: 0 };

  const mean = series.reduce((a, b) => a + b, 0) / n;
  let m2 = 0;
  let m3 = 0;
  let m4 = 0;
  for (const x of series) {
    const d = x - mean;
    m2 += d * d;
    m3 += d * d * d;
    m4 += d * d * d * d;
  }
  const variance = m2 / (n - 1);
  const std = Math.sqrt(Math.max(0, variance));
  if (std <= 1e-12) return { mean, std: 0, skewness: 0, excessKurtosis: 0 };

  const mu2 = m2 / n;
  const mu3 = m3 / n;
  const mu4 = m4 / n;
  const skewness = mu3 / Math.pow(mu2, 1.5);
  const excessKurtosis = Math.max(-2, Math.min(30, mu4 / (mu2 * mu2) - 3));
  return { mean, std, skewness, excessKurtosis };
}

export function cornishFisherZScore(
  zAlpha: number,
  skewness: number,
  excessKurtosis: number
): number {
  // Left-tail loss quantile uses negative z = -zAlpha, then flips sign back to positive loss multiplier
  const z = -Math.abs(zAlpha);
  const s = Math.max(-4, Math.min(4, skewness));
  const k = Math.max(0, Math.min(20, excessKurtosis));

  const zCf =
    z +
    ((z * z - 1) * s) / 6 +
    ((z * z * z - 3 * z) * k) / 24 -
    ((2 * z * z * z - 5 * z) * s * s) / 36;

  return Math.max(Math.abs(zAlpha) * 0.7, Math.abs(zCf));
}

function buildHistogram(
  returnsPct: number[],
  meanPct: number,
  stdPct: number,
  tailThresholdPct: number
): DistributionBin[] {
  if (returnsPct.length < 4 || stdPct <= 0) return [];
  const minVal = Math.min(...returnsPct, -tailThresholdPct * 1.15);
  const maxVal = Math.max(...returnsPct, Math.abs(minVal) * 0.85);
  const binCount = 28;
  const span = Math.max(0.5, maxVal - minVal);
  const step = span / binCount;

  const counts = new Array<number>(binCount).fill(0);
  for (const r of returnsPct) {
    const idx = Math.max(0, Math.min(binCount - 1, Math.floor((r - minVal) / step)));
    counts[idx]++;
  }

  const total = returnsPct.length;
  const bins: DistributionBin[] = [];
  for (let i = 0; i < binCount; i++) {
    const lo = minVal + i * step;
    const hi = lo + step;
    const center = (lo + hi) / 2;
    const empiricalDensity = counts[i] / (total * step);
    const normZ = (center - meanPct) / stdPct;
    const normalDensity =
      (1 / (stdPct * Math.sqrt(2 * Math.PI))) * Math.exp(-0.5 * normZ * normZ);

    bins.push({
      centerPct: center,
      minPct: lo,
      maxPct: hi,
      count: counts[i],
      empiricalDensity,
      normalDensity,
      isTail: center <= -tailThresholdPct,
    });
  }
  return bins;
}

function evaluateCoreMetrics(
  positions: HydratedPosition[],
  confidence: ConfidenceLevel,
  horizonDays: RiskHorizonDays,
  regime: StressRegimeId,
  barHours = 1
) {
  const safeBarHours = Math.max(1, barHours);
  const barsPerHorizon = Math.max(0.25, (horizonDays * 24) / safeBarHours);
  const markValueUsd = positions.reduce((a, p) => a + Math.max(0, p.notionalUsd), 0);
  if (markValueUsd <= 0 || positions.length === 0) {
    return {
      markValueUsd: 0,
      totalHaircutUsd: 0,
      gaussianVarUsd: 0,
      cfVarUsd: 0,
      cvarUsd: 0,
      lvarUsd: 0,
      shockLossUsd: 0,
      meanHourly: 0,
      hourlyStd: 0,
      skewness: 0,
      excessKurtosis: 0,
      gaussianZ: confidence === 0.99 ? 2.3263 : 1.6449,
      cfZ: confidence === 0.99 ? 2.3263 : 1.6449,
      portfolioReturns: [] as number[],
      assetReturns: new Map<string, number[]>(),
      haircuts: new Map<string, AmmHaircutResult>(),
    };
  }

  // Determine common aligned return length
  const rawReturnMap = new Map<string, number[]>();
  let minLen = Infinity;
  for (const pos of positions) {
    const ret =
      pos.assetClass === 'stable'
        ? []
        : pricesToLogReturns(pos.hourlyPrices);
    rawReturnMap.set(pos.id, ret);
    if (pos.assetClass !== 'stable' && ret.length >= 6 && ret.length < minLen) {
      minLen = ret.length;
    }
  }
  if (!Number.isFinite(minLen) || minLen < 6) minLen = 24;

  const alignedMap = new Map<string, number[]>();
  for (const pos of positions) {
    if (pos.assetClass === 'stable') {
      alignedMap.set(pos.id, new Array<number>(minLen).fill(0));
      continue;
    }
    const ret = rawReturnMap.get(pos.id) ?? [];
    if (ret.length >= minLen) {
      alignedMap.set(pos.id, ret.slice(ret.length - minLen));
    } else {
      const padded = new Array<number>(minLen - ret.length).fill(0).concat(ret);
      alignedMap.set(pos.id, padded);
    }
  }

  // Apply regime adjustments to asset reserves & return shocks
  let shockLossUsd = 0;
  const haircuts = new Map<string, AmmHaircutResult>();
  let totalHaircutUsd = 0;

  for (const pos of positions) {
    let effReserve = pos.reserveUsd;
    if (regime === 'liquidity_crunch' && effReserve !== null) {
      effReserve = effReserve * 0.4; // -60% DEX pool depth
    } else if (regime === 'weekend_rwa_gap' && pos.assetClass === 'rwa' && effReserve !== null) {
      effReserve = effReserve * 0.6; // -40% off-hours RWA depth
    }

    if (regime === 'sol_crash') {
      if (pos.symbol === 'SOL') shockLossUsd += pos.notionalUsd * 0.35;
      else if (pos.assetClass === 'crypto') shockLossUsd += pos.notionalUsd * 0.42;
      else if (pos.assetClass === 'rwa') shockLossUsd += pos.notionalUsd * 0.08;
    } else if (regime === 'weekend_rwa_gap' && pos.assetClass === 'rwa') {
      shockLossUsd += pos.notionalUsd * 0.08;
    }

    const hc = computeAmmExitHaircut(
      pos.notionalUsd,
      effReserve,
      pos.dexId,
      pos.poolFeePct,
      pos.assetClass
    );
    haircuts.set(pos.id, hc);
    totalHaircutUsd += hc.haircutUsd;
  }

  const portfolioReturns = new Array<number>(minLen).fill(0);
  for (let t = 0; t < minLen; t++) {
    let rBar = 0;
    for (const pos of positions) {
      const w = pos.notionalUsd / markValueUsd;
      rBar += w * (alignedMap.get(pos.id)?.[t] ?? 0);
    }
    portfolioReturns[t] = rBar;
  }

  const moments = computeMoments(portfolioReturns);
  let effStd = moments.std;
  let effSkew = moments.skewness;
  let effKurt = moments.excessKurtosis;

  if (regime === 'tail_contagion') {
    // Under correlation contagion (rho -> 0.95), portfolio vol approaches weighted sum of standalone vols
    let weightedStandaloneVol = 0;
    for (const pos of positions) {
      const w = pos.notionalUsd / markValueUsd;
      const m = computeMoments(alignedMap.get(pos.id) ?? []);
      weightedStandaloneVol += w * m.std;
    }
    effStd = Math.max(effStd, weightedStandaloneVol * 0.96);
    effSkew = Math.min(effSkew, -0.85);
    effKurt = Math.max(effKurt, 4.5);
  }

  const sqrtH = Math.sqrt(barsPerHorizon);
  const gaussianZ = confidence === 0.99 ? 2.326348 : 1.644854;
  const cfZ = cornishFisherZScore(gaussianZ, effSkew, effKurt);

  const gaussianVarUsd = Math.min(markValueUsd, markValueUsd * gaussianZ * effStd * sqrtH);
  const cfVarUsd = Math.min(markValueUsd, markValueUsd * cfZ * effStd * sqrtH);

  // Historical Expected Shortfall (CVaR) on worst (1 - confidence) hourly tail scaled to horizon
  const sortedLosses = portfolioReturns.map((r) => -r).sort((a, b) => b - a);
  const tailCount = Math.max(2, Math.ceil((1 - confidence) * sortedLosses.length));
  const meanTailHourlyLoss =
    sortedLosses.slice(0, tailCount).reduce((a, b) => a + b, 0) / tailCount;
  const histCvarUsd = Math.min(
    markValueUsd,
    Math.max(cfVarUsd, markValueUsd * Math.max(0, meanTailHourlyLoss) * sqrtH)
  );

  const cvarUsd = regime === 'tail_contagion' ? Math.max(histCvarUsd, cfVarUsd * 1.15) : histCvarUsd;
  const marketRiskUsd = Math.max(cfVarUsd, cvarUsd);
  const lvarUsd = Math.min(markValueUsd, marketRiskUsd + totalHaircutUsd + shockLossUsd);

  return {
    markValueUsd,
    totalHaircutUsd,
    gaussianVarUsd,
    cfVarUsd,
    cvarUsd,
    lvarUsd,
    shockLossUsd,
    meanHourly: moments.mean,
    hourlyStd: effStd,
    skewness: effSkew,
    excessKurtosis: effKurt,
    gaussianZ,
    cfZ,
    portfolioReturns,
    assetReturns: alignedMap,
    haircuts,
  };
}

export function computePortfolioTailRisk(
  positions: HydratedPosition[],
  confidence: ConfidenceLevel,
  horizonDays: RiskHorizonDays,
  activeRegime: StressRegimeId = 'baseline',
  barHours = 1
): TailRiskSummary {
  const safeBarHours = Math.max(1, barHours);
  const barsPerYear = (24 / safeBarHours) * 365;
  const barsPerHorizon = Math.max(0.25, (horizonDays * 24) / safeBarHours);
  const core = evaluateCoreMetrics(
    positions,
    confidence,
    horizonDays,
    activeRegime,
    safeBarHours
  );
  const mark = Math.max(1, core.markValueUsd);

  const sqrtH = Math.sqrt(barsPerHorizon);
  const scaledReturnsPct = core.portfolioReturns.map((r) => r * sqrtH * 100);
  const meanPct = core.meanHourly * barsPerHorizon * 100;
  const stdPct = core.hourlyStd * sqrtH * 100;
  const cfVarPct = (core.cfVarUsd / mark) * 100;

  const histogram = buildHistogram(scaledReturnsPct, meanPct, stdPct, cfVarPct);

  // Compute component market VaR via Euler covariance allocation: w_i * Cov(r_i, R_p) / Var(R_p)
  const portVar = core.hourlyStd * core.hourlyStd;
  const n = core.portfolioReturns.length;
  const assetContributions: AssetRiskContribution[] = positions.map((pos) => {
    const ret = core.assetReturns.get(pos.id) ?? [];
    const m = computeMoments(ret);
    const annVol = m.std * Math.sqrt(barsPerYear) * 100;
    const hc = core.haircuts.get(pos.id) ?? {
      impactBps: 0,
      feeBps: 0,
      totalHaircutBps: 0,
      haircutUsd: 0,
      depthUtilizationPct: 0,
    };

    let cov = 0;
    if (portVar > 1e-14 && n > 2) {
      for (let t = 0; t < n; t++) {
        cov += ((ret[t] ?? 0) - m.mean) * (core.portfolioReturns[t] - core.meanHourly);
      }
      cov /= n - 1;
    }

    const weight = pos.notionalUsd / mark;
    const beta = portVar > 1e-14 ? cov / portVar : 1;
    const componentMarketVarUsd =
      pos.assetClass === 'stable' ? 0 : Math.max(0, weight * beta * core.cvarUsd);
    const componentLvarUsd = componentMarketVarUsd + hc.haircutUsd;

    return {
      id: pos.id,
      symbol: pos.symbol,
      assetClass: pos.assetClass,
      weightPct: weight * 100,
      notionalUsd: pos.notionalUsd,
      realizedVolAnnPct: annVol,
      exitHaircutBps: hc.totalHaircutBps,
      exitHaircutUsd: hc.haircutUsd,
      componentMarketVarUsd,
      componentLvarUsd,
      lvarSharePct: 0,
      reserveUsd: pos.reserveUsd,
      poolDepthVerified: Boolean(pos.poolDepthVerified ?? pos.reserveUsd !== null),
      gtScore: pos.gtScore ?? null,
      holdersCount: pos.holdersCount ?? null,
    };
  });

  const totalCompLvar = assetContributions.reduce((a, c) => a + c.componentLvarUsd, 0);
  for (const c of assetContributions) {
    c.lvarSharePct = totalCompLvar > 0 ? (c.componentLvarUsd / totalCompLvar) * 100 : 0;
  }
  assetContributions.sort((a, b) => b.componentLvarUsd - a.componentLvarUsd);

  const regimes: { id: StressRegimeId; label: string }[] = [
    { id: 'baseline', label: 'Baseline Market' },
    { id: 'sol_crash', label: 'SOL -35% Shock' },
    { id: 'liquidity_crunch', label: 'DEX TVL -60% Crunch' },
    { id: 'tail_contagion', label: 'Correlation -> 0.95' },
    { id: 'weekend_rwa_gap', label: 'Off-Hours RWA Gap' },
  ];

  const stressScenarios: StressScenarioRow[] = regimes.map((r) => {
    const res = evaluateCoreMetrics(
      positions,
      confidence,
      horizonDays,
      r.id,
      safeBarHours
    );
    return {
      id: r.id,
      label: r.label,
      stressedLossUsd: res.shockLossUsd,
      lvarUsd: res.lvarUsd,
      lvarPct: core.markValueUsd > 0 ? (res.lvarUsd / core.markValueUsd) * 100 : 0,
      haircutUsd: res.totalHaircutUsd,
    };
  });

  return {
    markValueUsd: core.markValueUsd,
    realizableExitUsd: Math.max(0, core.markValueUsd - core.totalHaircutUsd),
    totalExitHaircutUsd: core.totalHaircutUsd,
    totalExitHaircutBps:
      core.markValueUsd > 0 ? (core.totalHaircutUsd / core.markValueUsd) * 10_000 : 0,
    meanHourlyReturn: core.meanHourly,
    annualizedVolPct: core.hourlyStd * Math.sqrt(barsPerYear) * 100,
    skewness: core.skewness,
    excessKurtosis: core.excessKurtosis,
    gaussianZ: core.gaussianZ,
    cornishFisherZ: core.cfZ,
    gaussianVarUsd: core.gaussianVarUsd,
    gaussianVarPct: (core.gaussianVarUsd / mark) * 100,
    cornishFisherVarUsd: core.cfVarUsd,
    cornishFisherVarPct: cfVarPct,
    expectedShortfallUsd: core.cvarUsd,
    expectedShortfallPct: (core.cvarUsd / mark) * 100,
    lvarUsd: core.lvarUsd,
    lvarPct: (core.lvarUsd / mark) * 100,
    tailMultiplier: core.gaussianVarUsd > 0 ? core.cfVarUsd / core.gaussianVarUsd : 1,
    portfolioHourlyReturns: core.portfolioReturns,
    histogram,
    assetContributions,
    stressScenarios,
  };
}
