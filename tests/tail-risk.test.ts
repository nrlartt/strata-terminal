import { describe, expect, it } from 'vitest';
import {
  computeAmmExitHaircut,
  computePortfolioTailRisk,
  cornishFisherZScore,
  type HydratedPosition,
} from '@/lib/quant/tail-risk';

function makeSkewedPrices(count: number, crashEvery = 18): number[] {
  const prices = [100];
  for (let i = 1; i < count; i++) {
    const prev = prices[i - 1];
    const shock = i % crashEvery === 0 ? -0.14 : 0.008;
    prices.push(prev * (1 + shock));
  }
  return prices;
}

describe('tail-risk LVaR engine', () => {
  it('increases AMM exit haircut monotonically with position size', () => {
    const small = computeAmmExitHaircut(5_000, 200_000, 'raydium', 0.25, 'crypto');
    const large = computeAmmExitHaircut(80_000, 200_000, 'raydium', 0.25, 'crypto');
    expect(small.totalHaircutBps).toBeLessThan(large.totalHaircutBps);
    expect(large.haircutUsd).toBeGreaterThan(small.haircutUsd);
  });

  it('produces Cornish-Fisher Z > Gaussian Z under negative skew & fat tails', () => {
    const zGauss = 2.3263;
    const zCf = cornishFisherZScore(zGauss, -1.6, 6.5);
    expect(zCf).toBeGreaterThan(zGauss);
  });

  it('computes CVaR >= VaR and LVaR > Market VaR when pool depth is finite', () => {
    const positions: HydratedPosition[] = [
      {
        id: 'sol',
        symbol: 'SOL',
        name: 'Solana',
        assetClass: 'crypto',
        mintAddress: 'So11111111111111111111111111111111111111112',
        poolAddress: 'pool1',
        notionalUsd: 200_000,
        spotPriceUsd: 60,
        change24hPct: -2.1,
        reserveUsd: 800_000,
        volume24hUsd: 500_000,
        dexId: 'raydium',
        dexName: 'Raydium AMM',
        dexModel: 'cpmm',
        poolFeePct: 0.25,
        hourlyPrices: makeSkewedPrices(120, 17),
      },
      {
        id: 'nvdax',
        symbol: 'NVDAx',
        name: 'NVIDIA Tokenized',
        assetClass: 'rwa',
        mintAddress: 'Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh',
        poolAddress: 'pool2',
        notionalUsd: 100_000,
        spotPriceUsd: 128,
        change24hPct: 0.4,
        reserveUsd: 1_200_000,
        volume24hUsd: 300_000,
        dexId: 'orca',
        dexName: 'Orca Whirlpools',
        dexModel: 'clmm',
        poolFeePct: 0.04,
        hourlyPrices: makeSkewedPrices(120, 29),
      },
    ];

    const summary = computePortfolioTailRisk(positions, 0.99, 1, 'baseline');
    expect(summary.cornishFisherVarUsd).toBeGreaterThan(summary.gaussianVarUsd);
    expect(summary.expectedShortfallUsd).toBeGreaterThanOrEqual(summary.cornishFisherVarUsd);
    expect(summary.lvarUsd).toBeGreaterThan(summary.expectedShortfallUsd);
    expect(summary.histogram.length).toBeGreaterThan(10);
    expect(summary.stressScenarios).toHaveLength(5);

    const crunch = summary.stressScenarios.find((s) => s.id === 'liquidity_crunch');
    const baseline = summary.stressScenarios.find((s) => s.id === 'baseline');
    expect(crunch && baseline && crunch.haircutUsd > baseline.haircutUsd).toBe(true);
  });

  it('scales annualized volatility accurately for daily (barHours = 24) vs hourly (barHours = 1) series', () => {
    const pos: HydratedPosition = {
      id: 'sol',
      symbol: 'SOL',
      name: 'Solana',
      assetClass: 'crypto',
      mintAddress: 'So11111111111111111111111111111111111111112',
      poolAddress: 'pool1',
      notionalUsd: 100_000,
      spotPriceUsd: 60,
      change24hPct: 0,
      reserveUsd: 5_000_000,
      poolDepthVerified: true,
      volume24hUsd: 1_000_000,
      dexId: 'raydium',
      dexName: 'Raydium',
      dexModel: 'cpmm',
      poolFeePct: 0.25,
      hourlyPrices: makeSkewedPrices(60, 15),
    };

    const hourly = computePortfolioTailRisk([pos], 0.99, 1, 'baseline', 1);
    const daily = computePortfolioTailRisk([pos], 0.99, 1, 'baseline', 24);
    expect(hourly.annualizedVolPct / daily.annualizedVolPct).toBeCloseTo(Math.sqrt(24), 2);
  });
});
