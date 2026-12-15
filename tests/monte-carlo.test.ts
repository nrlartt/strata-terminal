import { describe, expect, it } from 'vitest';
import { runBlockBootstrapMonteCarlo } from '@/lib/quant/monte-carlo';

describe('Block-bootstrap Monte Carlo risk simulator', () => {
  const sampleReturns = Array.from({ length: 120 }, (_, i) => {
    const wave = Math.sin(i * 0.45) * 0.012;
    const shock = i % 19 === 0 ? -0.042 : 0.0008;
    return wave + shock;
  });

  it('maintains strict quantile ordering across the full 30-day horizon', () => {
    const res = runBlockBootstrapMonteCarlo(sampleReturns, 1_000_000, 1, 30, 500, 4);
    expect(res.series).toHaveLength(31);
    expect(res.series[0].p50).toBe(1_000_000);

    for (const pt of res.series) {
      expect(pt.p01).toBeLessThanOrEqual(pt.p05);
      expect(pt.p05).toBeLessThanOrEqual(pt.p25);
      expect(pt.p25).toBeLessThanOrEqual(pt.p50);
      expect(pt.p50).toBeLessThanOrEqual(pt.p75);
      expect(pt.p75).toBeLessThanOrEqual(pt.p95);
    }

    expect(res.probLossPct).toBeGreaterThanOrEqual(0);
    expect(res.probLossPct).toBeLessThanOrEqual(100);
    expect(res.probDrawdown15Pct).toBeGreaterThanOrEqual(0);
    expect(res.probDrawdown15Pct).toBeLessThanOrEqual(100);
  });

  it('is 100% deterministic with identical inputs', () => {
    const runA = runBlockBootstrapMonteCarlo(sampleReturns, 500_000, 1, 30, 400, 4);
    const runB = runBlockBootstrapMonteCarlo(sampleReturns, 500_000, 1, 30, 400, 4);
    expect(runA).toEqual(runB);
  });
});
