import { describe, expect, it } from 'vitest';
import { optimizeMinLvarPortfolio } from '@/lib/quant/optimizer';
import type { HydratedPosition } from '@/lib/quant/tail-risk';

function makePrices(count: number, volScale: number): number[] {
  const arr = [100];
  for (let i = 1; i < count; i++) {
    const shock = i % 11 === 0 ? -0.06 * volScale : (i % 2 === 0 ? 0.012 : -0.009) * volScale;
    arr.push(arr[i - 1] * (1 + shock));
  }
  return arr;
}

describe('Min-LVaR portfolio optimizer', () => {
  it('reduces total LVaR on a concentrated illiquid portfolio while preserving mark value', () => {
    const positions: HydratedPosition[] = [
      {
        id: 'illiquid',
        symbol: 'ALT',
        name: 'Illiquid Alt',
        assetClass: 'crypto',
        mintAddress: 'mint1',
        poolAddress: 'pool1',
        notionalUsd: 600_000,
        spotPriceUsd: 10,
        change24hPct: 0,
        reserveUsd: 500_000, // huge exit haircut at $600k
        poolDepthVerified: true,
        volume24hUsd: 200_000,
        dexId: 'raydium',
        dexName: 'Raydium',
        dexModel: 'cpmm',
        poolFeePct: 0.25,
        hourlyPrices: makePrices(100, 1.8),
      },
      {
        id: 'sol',
        symbol: 'SOL',
        name: 'Solana',
        assetClass: 'crypto',
        mintAddress: 'So11111111111111111111111111111111111111112',
        poolAddress: 'pool2',
        notionalUsd: 200_000,
        spotPriceUsd: 60,
        change24hPct: 0,
        reserveUsd: 9_000_000,
        poolDepthVerified: true,
        volume24hUsd: 2_000_000,
        dexId: 'raydium',
        dexName: 'Raydium',
        dexModel: 'cpmm',
        poolFeePct: 0.25,
        hourlyPrices: makePrices(100, 1.0),
      },
      {
        id: 'rwa',
        symbol: 'NVDAx',
        name: 'NVIDIA',
        assetClass: 'rwa',
        mintAddress: 'mint3',
        poolAddress: 'pool3',
        notionalUsd: 100_000,
        spotPriceUsd: 128,
        change24hPct: 0,
        reserveUsd: 2_500_000,
        poolDepthVerified: true,
        volume24hUsd: 500_000,
        dexId: 'raydium-clmm',
        dexName: 'Raydium CLMM',
        dexModel: 'clmm',
        poolFeePct: 0.25,
        hourlyPrices: makePrices(100, 0.7),
      },
      {
        id: 'usdc',
        symbol: 'USDC',
        name: 'USD Coin',
        assetClass: 'stable',
        mintAddress: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
        poolAddress: null,
        notionalUsd: 100_000,
        spotPriceUsd: 1,
        change24hPct: 0,
        reserveUsd: null,
        poolDepthVerified: true,
        volume24hUsd: null,
        dexId: 'cash',
        dexName: 'Cash',
        dexModel: 'cpmm',
        poolFeePct: 0.01,
        hourlyPrices: [],
      },
    ];

    const res = optimizeMinLvarPortfolio(positions, 0.99, 1, 1);
    const totalTarget = res.tickets.reduce((a, t) => a + t.targetUsd, 0);
    const netDelta = res.tickets.reduce((a, t) => a + t.deltaUsd, 0);

    expect(totalTarget).toBeCloseTo(1_000_000, 0);
    expect(Math.abs(netDelta)).toBeLessThan(1);
    expect(res.optimizedLvarUsd).toBeLessThan(res.currentLvarUsd);
    expect(res.lvarSavingsUsd).toBeGreaterThan(0);
    expect(res.haircutSavingsUsd).toBeGreaterThan(0);
  });
});
