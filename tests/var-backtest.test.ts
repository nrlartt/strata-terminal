import { describe, expect, it } from 'vitest';
import { computeKupiecLrPof, runVarBacktest } from '@/lib/quant/var-backtest';

describe('Kupiec POF VaR backtest engine', () => {
  it('computes LR_POF = 0 when empirical failure rate equals target tail probability', () => {
    // 100 observations at 95% confidence -> exactly 5 breaches
    const lr = computeKupiecLrPof(5, 100, 0.05);
    expect(lr).toBeCloseTo(0, 6);

    // Extreme breach rate fails Kupiec test (> 3.841)
    const lrFail = computeKupiecLrPof(18, 100, 0.05);
    expect(lrFail).toBeGreaterThan(3.841);
  });

  it('keeps Cornish-Fisher breaches <= Gaussian breaches on negatively skewed fat-tailed shocks', () => {
    const returns: number[] = [];
    for (let i = 0; i < 120; i++) {
      if (i % 15 === 14) returns.push(-0.075);
      else if (i % 2 === 0) returns.push(0.011);
      else returns.push(-0.006);
    }

    const res = runVarBacktest(returns, 0.99, 40);
    expect(res.totalObs).toBe(80);
    expect(res.cfBreaches).toBeLessThanOrEqual(res.gaussianBreaches);
    expect(res.cfLrPof).toBeGreaterThanOrEqual(0);
    expect(res.maxRealizedLossPct).toBeCloseTo(7.5, 2);
  });
});
