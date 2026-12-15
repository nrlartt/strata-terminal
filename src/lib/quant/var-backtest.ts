import {
  computeMoments,
  cornishFisherZScore,
  type ConfidenceLevel,
} from './tail-risk';

export interface VarBacktestPoint {
  index: number;
  realizedReturnPct: number;
  gaussianVarLimitPct: number; // negative threshold, e.g. -4.2
  cfVarLimitPct: number; // negative threshold, e.g. -5.1
  gaussianBreach: boolean;
  cfBreach: boolean;
}

export interface VarBacktestSummary {
  windowSize: number;
  totalObs: number;
  expectedBreaches: number;
  gaussianBreaches: number;
  cfBreaches: number;
  gaussianBreachRatePct: number;
  cfBreachRatePct: number;
  gaussianLrPof: number;
  cfLrPof: number;
  gaussianPassed: boolean; // chi-squared 95% critical value 3.841
  cfPassed: boolean;
  maxRealizedLossPct: number;
  points: VarBacktestPoint[];
}

export function computeKupiecLrPof(
  breaches: number,
  totalObs: number,
  tailProb: number
): number {
  if (totalObs <= 0 || tailProb <= 0 || tailProb >= 1) return 0;
  const x = Math.max(0, Math.min(totalObs, breaches));
  const p = tailProb;
  const pHat = x / totalObs;

  // Handle boundary 0 or N breaches safely without log(0)
  const eps = 1e-9;
  const safePHat = Math.max(eps, Math.min(1 - eps, pHat));

  const logNull =
    (totalObs - x) * Math.log(1 - p) + (x > 0 ? x * Math.log(p) : 0);
  const logAlt =
    (totalObs - x) * Math.log(1 - safePHat) +
    (x > 0 ? x * Math.log(safePHat) : 0);

  return Math.max(0, -2 * (logNull - logAlt));
}

export function runVarBacktest(
  portfolioReturns: number[],
  confidence: ConfidenceLevel,
  requestedWindow?: number
): VarBacktestSummary {
  const n = portfolioReturns.length;
  const defaultWindow = n >= 72 ? 48 : Math.max(12, Math.floor(n * 0.5));
  const windowSize = Math.max(
    10,
    Math.min(n - 5, requestedWindow ?? defaultWindow)
  );

  if (n < 18 || windowSize >= n) {
    return {
      windowSize: 0,
      totalObs: 0,
      expectedBreaches: 0,
      gaussianBreaches: 0,
      cfBreaches: 0,
      gaussianBreachRatePct: 0,
      cfBreachRatePct: 0,
      gaussianLrPof: 0,
      cfLrPof: 0,
      gaussianPassed: true,
      cfPassed: true,
      maxRealizedLossPct: 0,
      points: [],
    };
  }

  const zAlpha = confidence === 0.99 ? 2.326348 : 1.644854;
  const points: VarBacktestPoint[] = [];
  let gaussianBreaches = 0;
  let cfBreaches = 0;
  let maxRealizedLossPct = 0;

  // Strict zero-lookahead rolling out-of-sample evaluation
  for (let t = windowSize; t < n; t++) {
    const train = portfolioReturns.slice(t - windowSize, t);
    const moments = computeMoments(train);
    const cfZ = cornishFisherZScore(
      zAlpha,
      moments.skewness,
      moments.excessKurtosis
    );

    const gaussLimit = -(zAlpha * moments.std);
    const cfLimit = -(cfZ * moments.std);
    const actual = portfolioReturns[t];

    const gaussianBreach = actual < gaussLimit;
    const cfBreach = actual < cfLimit;
    if (gaussianBreach) gaussianBreaches++;
    if (cfBreach) cfBreaches++;

    const actualPct = actual * 100;
    if (actualPct < 0 && Math.abs(actualPct) > maxRealizedLossPct) {
      maxRealizedLossPct = Math.abs(actualPct);
    }

    points.push({
      index: t,
      realizedReturnPct: actualPct,
      gaussianVarLimitPct: gaussLimit * 100,
      cfVarLimitPct: cfLimit * 100,
      gaussianBreach,
      cfBreach,
    });
  }

  const totalObs = points.length;
  const tailProb = 1 - confidence;
  const expectedBreaches = totalObs * tailProb;
  const gaussianLrPof = computeKupiecLrPof(gaussianBreaches, totalObs, tailProb);
  const cfLrPof = computeKupiecLrPof(cfBreaches, totalObs, tailProb);

  // Chi-squared(df=1) 95% critical threshold = 3.841
  const CRITICAL_CHI2 = 3.841;

  return {
    windowSize,
    totalObs,
    expectedBreaches,
    gaussianBreaches,
    cfBreaches,
    gaussianBreachRatePct: totalObs > 0 ? (gaussianBreaches / totalObs) * 100 : 0,
    cfBreachRatePct: totalObs > 0 ? (cfBreaches / totalObs) * 100 : 0,
    gaussianLrPof,
    cfLrPof,
    gaussianPassed: gaussianLrPof <= CRITICAL_CHI2,
    cfPassed: cfLrPof <= CRITICAL_CHI2,
    maxRealizedLossPct,
    points,
  };
}
