import { describe, expect, it } from 'vitest';
import { computeCorrelationMatrix, pearsonCorrelation } from '@/lib/quant/correlation';
import type { HydratedPosition } from '@/lib/quant/tail-risk';

describe('correlation & contagion engine', () => {
  it('computes exact +1 and -1 Pearson bounds', () => {
    expect(pearsonCorrelation([1, 2, 3, 4, 5], [2, 4, 6, 8, 10])).toBeCloseTo(1, 6);
    expect(pearsonCorrelation([1, 2, 3, 4, 5], [10, 8, 6, 4, 2])).toBeCloseTo(-1, 6);
  });

  it('shows contagion stress increases portfolio vol on diversifying assets', () => {
    const p1: number[] = [100];
    const p2: number[] = [100];
    for (let i = 1; i <= 60; i++) {
      const r1 = i % 2 === 0 ? 0.02 : -0.015;
      const r2 = i % 2 === 0 ? -0.014 : 0.021;
      p1.push(p1[i - 1] * (1 + r1));
      p2.push(p2[i - 1] * (1 + r2));
    }

    const basePos = (id: string, prices: number[]): HydratedPosition => ({
      id,
      symbol: id.toUpperCase(),
      name: id,
      assetClass: 'crypto',
      mintAddress: id,
      poolAddress: null,
      notionalUsd: 100_000,
      spotPriceUsd: 100,
      change24hPct: 0,
      reserveUsd: 1_000_000,
      volume24hUsd: 500_000,
      dexId: 'raydium',
      dexName: 'Raydium',
      dexModel: 'cpmm',
      poolFeePct: 0.25,
      hourlyPrices: prices,
    });

    const res = computeCorrelationMatrix([basePos('a', p1), basePos('b', p2)], 1.0);
    expect(res.baselineMatrix[0][0]).toBe(1);
    expect(res.baselineMatrix[0][1]).toBeLessThan(0);
    expect(res.stressedMatrix[0][1]).toBeCloseTo(0.95, 4);
    expect(res.stressedAnnVolPct).toBeGreaterThan(res.baselineAnnVolPct);
    expect(res.diversificationBenefitUsd).toBeGreaterThan(0);
    expect(res.diversificationLostUsd).toBeGreaterThan(0);
    expect(res.portfolioUnderwaterDrawdownPct.length).toBeGreaterThan(10);
    expect(Math.max(...res.portfolioUnderwaterDrawdownPct)).toBeLessThanOrEqual(0);
    expect(res.maxPortfolioDrawdownPct).toBeGreaterThanOrEqual(0);
  });
});
