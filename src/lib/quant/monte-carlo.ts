export interface MonteCarloDayPoint {
  day: number;
  p01: number;
  p05: number;
  p25: number;
  p50: number;
  p75: number;
  p95: number;
}

export interface MonteCarloSummary {
  paths: number;
  horizonDays: number;
  blockSize: number;
  initialUsd: number;
  expectedTerminalUsd: number;
  terminalP05Usd: number;
  terminalP01Usd: number;
  probLossPct: number;
  probDrawdown15Pct: number;
  series: MonteCarloDayPoint[];
}

function createMulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function percentileSorted(sorted: Float64Array, q: number): number {
  const n = sorted.length;
  if (n === 0) return 0;
  if (n === 1) return sorted[0];
  const idx = q * (n - 1);
  const lo = Math.floor(idx);
  const hi = Math.min(n - 1, lo + 1);
  const frac = idx - lo;
  return sorted[lo] * (1 - frac) + sorted[hi] * frac;
}

export function runBlockBootstrapMonteCarlo(
  portfolioReturns: number[],
  initialUsd: number,
  barHours = 1,
  horizonDays = 30,
  paths = 1000,
  blockSize = 4
): MonteCarloSummary {
  const safeInitial = Math.max(0, initialUsd);
  const safeDays = Math.max(1, Math.min(90, Math.round(horizonDays)));
  const safePaths = Math.max(100, Math.min(5000, Math.round(paths)));
  const safeBlockSize = Math.max(1, Math.min(24, Math.round(blockSize)));
  const barsPerDay = Math.max(1, Math.round(24 / Math.max(1, barHours)));

  const cleanReturns = portfolioReturns.filter((r) => Number.isFinite(r) && r > -0.95 && r < 5);

  if (cleanReturns.length < 4 || safeInitial <= 0) {
    const flatSeries: MonteCarloDayPoint[] = [];
    for (let d = 0; d <= safeDays; d++) {
      flatSeries.push({
        day: d,
        p01: safeInitial,
        p05: safeInitial,
        p25: safeInitial,
        p50: safeInitial,
        p75: safeInitial,
        p95: safeInitial,
      });
    }
    return {
      paths: safePaths,
      horizonDays: safeDays,
      blockSize: safeBlockSize,
      initialUsd: safeInitial,
      expectedTerminalUsd: safeInitial,
      terminalP05Usd: safeInitial,
      terminalP01Usd: safeInitial,
      probLossPct: 0,
      probDrawdown15Pct: 0,
      series: flatSeries,
    };
  }

  const rng = createMulberry32(20260417);
  const nRet = cleanReturns.length;

  // Store daily path snapshots as day-major Float64Arrays for fast sorting
  const dayBuckets: Float64Array[] = Array.from(
    { length: safeDays + 1 },
    () => new Float64Array(safePaths)
  );

  let dd15Count = 0;
  let lossCount = 0;
  let terminalSum = 0;

  for (let p = 0; p < safePaths; p++) {
    let value = safeInitial;
    let peak = safeInitial;
    let hitDd15 = false;
    dayBuckets[0][p] = safeInitial;

    let blockRemaining = 0;
    let cursor = 0;

    for (let d = 1; d <= safeDays; d++) {
      for (let b = 0; b < barsPerDay; b++) {
        if (blockRemaining <= 0) {
          cursor = Math.floor(rng() * nRet);
          blockRemaining = safeBlockSize;
        }
        const r = cleanReturns[cursor % nRet];
        cursor += 1;
        blockRemaining -= 1;

        value = Math.max(0.01 * safeInitial, value * Math.exp(r));
        if (value > peak) {
          peak = value;
        } else if (peak > 0 && (peak - value) / peak >= 0.15) {
          hitDd15 = true;
        }
      }
      dayBuckets[d][p] = value;
    }

    if (value < safeInitial) lossCount += 1;
    if (hitDd15) dd15Count += 1;
    terminalSum += value;
  }

  const series: MonteCarloDayPoint[] = dayBuckets.map((bucket, day) => {
    const sorted = Float64Array.from(bucket).sort();
    return {
      day,
      p01: percentileSorted(sorted, 0.01),
      p05: percentileSorted(sorted, 0.05),
      p25: percentileSorted(sorted, 0.25),
      p50: percentileSorted(sorted, 0.5),
      p75: percentileSorted(sorted, 0.75),
      p95: percentileSorted(sorted, 0.95),
    };
  });

  const last = series[series.length - 1];
  return {
    paths: safePaths,
    horizonDays: safeDays,
    blockSize: safeBlockSize,
    initialUsd: safeInitial,
    expectedTerminalUsd: terminalSum / safePaths,
    terminalP05Usd: last.p05,
    terminalP01Usd: last.p01,
    probLossPct: (lossCount / safePaths) * 100,
    probDrawdown15Pct: (dd15Count / safePaths) * 100,
    series,
  };
}
