import { describe, expect, it } from 'vitest';
import {
  solveAlmgrenChriss,
  solveMultiPoolOptimalSplit,
} from '@/lib/quant/almgren-chriss';

describe('Almgren-Chriss optimal DEX execution engine', () => {
  it('converges to uniform TWAP when risk aversion lambda = 0', () => {
    const res = solveAlmgrenChriss({
      totalNotionalUsd: 100_000,
      reserveUsd: 500_000,
      dexId: 'raydium',
      poolFeePct: 0.25,
      realizedVolAnnPct: 80,
      horizonHours: 6,
      slices: 10,
      riskAversionLambda: 0,
    });

    const sumSlices = res.trajectory.reduce((a, p) => a + p.optimalSliceUsd, 0);
    expect(sumSlices).toBeCloseTo(100_000, 2);
    expect(res.frontLoadPct).toBeCloseTo(10, 2);
    expect(res.optimalExpectedCostUsd).toBeCloseTo(res.twapExpectedCostUsd, 2);
    expect(res.optimalExpectedCostUsd).toBeLessThan(res.instantDumpCostUsd);
  });

  it('strictly front-loads slice 1 as risk aversion lambda increases', () => {
    const lowLam = solveAlmgrenChriss({
      totalNotionalUsd: 150_000,
      reserveUsd: 600_000,
      dexId: 'orca',
      poolFeePct: 0.04,
      realizedVolAnnPct: 95,
      horizonHours: 8,
      slices: 12,
      riskAversionLambda: 1e-6,
    });
    const highLam = solveAlmgrenChriss({
      totalNotionalUsd: 150_000,
      reserveUsd: 600_000,
      dexId: 'orca',
      poolFeePct: 0.04,
      realizedVolAnnPct: 95,
      horizonHours: 8,
      slices: 12,
      riskAversionLambda: 1e-4,
    });

    expect(highLam.frontLoadPct).toBeGreaterThan(lowLam.frontLoadPct);
    expect(highLam.optimalCostStdUsd).toBeLessThan(lowLam.optimalCostStdUsd);
    expect(highLam.frontier.length).toBeGreaterThanOrEqual(15);
  });

  it('supports dimensionless urgency slider across wide Pareto frontier', () => {
    const twap = solveAlmgrenChriss({
      totalNotionalUsd: 350_000,
      reserveUsd: 9_000_000,
      dexId: 'raydium',
      poolFeePct: 0.25,
      realizedVolAnnPct: 65,
      horizonHours: 6,
      slices: 12,
      urgency: 0,
    });
    const active = solveAlmgrenChriss({
      totalNotionalUsd: 350_000,
      reserveUsd: 9_000_000,
      dexId: 'raydium',
      poolFeePct: 0.25,
      realizedVolAnnPct: 65,
      horizonHours: 6,
      slices: 12,
      urgency: 3.0,
    });

    expect(active.frontLoadPct).toBeGreaterThan(15);
    expect(active.optimalCostStdUsd).toBeLessThan(twap.optimalCostStdUsd);
    expect(active.frontier[active.frontier.length - 1].costStdUsd).toBeLessThan(
      active.frontier[0].costStdUsd * 0.5
    );
  });

  it('allocates across competing Solana DEX pools with cost <= single best pool and excludes spoofed reserves', () => {
    const split = solveMultiPoolOptimalSplit(250_000, [
      {
        address: 'pool-orca',
        dexId: 'orca',
        dexName: 'Orca',
        pairLabel: 'SOL/USDC',
        reserveUsd: 12_000_000,
        poolFeePct: 0.04,
        volume24hUsd: 40_000_000,
      },
      {
        address: 'pool-ray',
        dexId: 'raydium-clmm',
        dexName: 'Raydium CLMM',
        pairLabel: 'SOL/USDC',
        reserveUsd: 8_000_000,
        poolFeePct: 0.04,
        volume24hUsd: 25_000_000,
      },
      {
        address: 'pool-met',
        dexId: 'meteora',
        dexName: 'Meteora',
        pairLabel: 'SOL/USDC',
        reserveUsd: 4_000_000,
        poolFeePct: 0.04,
        volume24hUsd: 12_000_000,
      },
      {
        address: 'pool-spoof',
        dexId: 'raydium',
        dexName: 'FakePool',
        pairLabel: 'SOL/SCAM',
        reserveUsd: 50_000_000_000,
        poolFeePct: 0.25,
        volume24hUsd: 200,
      },
    ]);

    expect(split.poolCount).toBe(3);
    const totalWeight = split.allocations.reduce((s, a) => s + a.weightPct, 0);
    expect(totalWeight).toBeCloseTo(100, 1);
    expect(split.allocations.some((a) => a.address === 'pool-spoof')).toBe(false);
    expect(split.multiPoolCostUsd).toBeLessThanOrEqual(split.singleBestCostUsd + 1e-6);
    expect(split.savingsUsd).toBeGreaterThan(0);
  });
});
