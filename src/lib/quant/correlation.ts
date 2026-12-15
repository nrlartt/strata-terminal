import { computeMoments, pricesToLogReturns, type HydratedPosition } from './tail-risk';

export interface CorrelationMatrixResult {
  symbols: string[];
  baselineMatrix: number[][];
  stressedMatrix: number[][];
  baselineAnnVolPct: number;
  stressedAnnVolPct: number;
  standaloneWeightedAnnVolPct: number;
  diversificationBenefitUsd: number;
  diversificationLostUsd: number;
  indexedCurves: {
    symbol: string;
    series: number[];
  }[];
  portfolioUnderwaterDrawdownPct: number[];
  maxPortfolioDrawdownPct: number;
}

export function pearsonCorrelation(xs: number[], ys: number[]): number {
  const n = Math.min(xs.length, ys.length);
  if (n < 4) return 0;

  let mx = 0;
  let my = 0;
  for (let i = 0; i < n; i++) {
    mx += xs[i];
    my += ys[i];
  }
  mx /= n;
  my /= n;

  let num = 0;
  let dx = 0;
  let dy = 0;
  for (let i = 0; i < n; i++) {
    const a = xs[i] - mx;
    const b = ys[i] - my;
    num += a * b;
    dx += a * a;
    dy += b * b;
  }
  const denom = Math.sqrt(dx * dy);
  if (denom <= 1e-14) return 0;
  return Math.max(-1, Math.min(1, num / denom));
}

export function computeCorrelationMatrix(
  positions: HydratedPosition[],
  contagionIntensity = 0,
  barHours = 1
): CorrelationMatrixResult {
  const active = positions.filter(
    (p) => p.notionalUsd > 0 && p.assetClass !== 'stable' && p.hourlyPrices.length >= 8
  );
  if (active.length === 0) {
    return {
      symbols: [],
      baselineMatrix: [],
      stressedMatrix: [],
      baselineAnnVolPct: 0,
      stressedAnnVolPct: 0,
      standaloneWeightedAnnVolPct: 0,
      diversificationBenefitUsd: 0,
      diversificationLostUsd: 0,
      indexedCurves: [],
      portfolioUnderwaterDrawdownPct: [],
      maxPortfolioDrawdownPct: 0,
    };
  }

  const safeBarHours = Math.max(1, barHours);
  const totalNotional = active.reduce((a, p) => a + p.notionalUsd, 0);
  const returnsList = active.map((p) => pricesToLogReturns(p.hourlyPrices));
  const minLen = Math.min(...returnsList.map((r) => r.length));
  const aligned = returnsList.map((r) => r.slice(r.length - minLen));
  const stds = aligned.map((r) => computeMoments(r).std);
  const weights = active.map((p) => p.notionalUsd / totalNotional);

  const n = active.length;
  const baselineMatrix: number[][] = Array.from({ length: n }, () => new Array(n).fill(0));
  const stressedMatrix: number[][] = Array.from({ length: n }, () => new Array(n).fill(0));
  const theta = Math.max(0, Math.min(1, contagionIntensity));

  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      if (i === j) {
        baselineMatrix[i][j] = 1;
        stressedMatrix[i][j] = 1;
      } else {
        const rho = pearsonCorrelation(aligned[i], aligned[j]);
        baselineMatrix[i][j] = rho;
        stressedMatrix[i][j] = rho + theta * (0.95 - rho);
      }
    }
  }

  const matrixPortfolioStd = (corr: number[][]) => {
    let varSum = 0;
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        varSum += weights[i] * weights[j] * stds[i] * stds[j] * corr[i][j];
      }
    }
    return Math.sqrt(Math.max(0, varSum));
  };

  const baseBarStd = matrixPortfolioStd(baselineMatrix);
  const stressedBarStd = matrixPortfolioStd(stressedMatrix);
  const standaloneBarStd = weights.reduce((a, w, i) => a + w * stds[i], 0);

  const annFactor = Math.sqrt((24 / safeBarHours) * 365);
  const baselineAnnVolPct = baseBarStd * annFactor * 100;
  const stressedAnnVolPct = stressedBarStd * annFactor * 100;
  const standaloneWeightedAnnVolPct = standaloneBarStd * annFactor * 100;

  const z99 = 2.326348 * Math.sqrt(24 / safeBarHours);
  const standaloneVar = totalNotional * standaloneBarStd * z99;
  const baselineVar = totalNotional * baseBarStd * z99;
  const stressedVar = totalNotional * stressedBarStd * z99;

  const diversificationBenefitUsd = Math.max(0, standaloneVar - baselineVar);
  const diversificationLostUsd = Math.max(0, stressedVar - baselineVar);

  const indexedCurves = active.map((p) => {
    const tailPrices = p.hourlyPrices.slice(p.hourlyPrices.length - (minLen + 1));
    const p0 = tailPrices[0] || 1;
    return {
      symbol: p.symbol,
      series: tailPrices.map((px) => (px / p0) * 100),
    };
  });

  // Portfolio cumulative index & underwater drawdown (<= 0%) across aligned bars
  const portfolioUnderwaterDrawdownPct: number[] = [];
  let maxPortfolioDrawdownPct = 0;
  const fullPortfolioVal = positions.reduce((a, p) => a + p.notionalUsd, 0) || totalNotional;
  const fullWeights = active.map((p) => p.notionalUsd / fullPortfolioVal);
  const stableWeight = Math.max(0, 1 - fullWeights.reduce((a, b) => a + b, 0));

  let peakIndex = 100;
  for (let t = 0; t <= minLen; t++) {
    let idxVal = stableWeight * 100;
    for (let i = 0; i < n; i++) {
      idxVal += fullWeights[i] * (indexedCurves[i].series[t] ?? 100);
    }
    if (idxVal > peakIndex) peakIndex = idxVal;
    const ddPct = peakIndex > 0 ? ((idxVal - peakIndex) / peakIndex) * 100 : 0;
    portfolioUnderwaterDrawdownPct.push(ddPct);
    if (Math.abs(ddPct) > maxPortfolioDrawdownPct) {
      maxPortfolioDrawdownPct = Math.abs(ddPct);
    }
  }

  return {
    symbols: active.map((p) => p.symbol),
    baselineMatrix,
    stressedMatrix,
    baselineAnnVolPct,
    stressedAnnVolPct,
    standaloneWeightedAnnVolPct,
    diversificationBenefitUsd,
    diversificationLostUsd,
    indexedCurves,
    portfolioUnderwaterDrawdownPct,
    maxPortfolioDrawdownPct,
  };
}
