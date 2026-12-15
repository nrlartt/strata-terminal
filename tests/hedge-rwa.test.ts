import { describe, expect, it } from 'vitest';
import {
  computeOlsBeta,
  computeRwaDislocations,
  getUsEquityMarketStatus,
} from '@/lib/quant/hedge-rwa';
import type { CoinMarketSparkline, PoolRecord } from '@/lib/coingecko/types';

describe('perp tail-hedge & RWA dislocation engine', () => {
  it('computes exact beta = 1.0 on identical price paths', () => {
    const prices = [100, 102, 101, 105, 103, 107, 106, 110, 108];
    const returns: number[] = [];
    for (let i = 1; i < prices.length; i++) {
      returns.push(Math.log(prices[i] / prices[i - 1]));
    }
    const res = computeOlsBeta(returns, prices);
    expect(res.beta).toBeCloseTo(1, 5);
    expect(res.rSquared).toBeCloseTo(1, 5);
  });

  it('computes US equity market hours in America/New_York', () => {
    expect(getUsEquityMarketStatus(new Date('2026-12-09T15:00:00Z')).status).toBe('OPEN');
    expect(getUsEquityMarketStatus(new Date('2026-12-12T15:00:00Z')).status).toBe(
      'CLOSED_EXTENDED_RISK'
    );
  });

  it('computes net RWA arbitrage spread after DEX round-trip costs', () => {
    const ref: CoinMarketSparkline[] = [
      {
        id: 'nvidia-coinbase-tokenized-stock',
        symbol: 'NVDAC',
        name: 'NVIDIA Tokenized',
        image: null,
        currentPrice: 128.0,
        marketCap: 10_000_000,
        totalVolume24h: 10_000_000,
        priceChangePct24h: 1.0,
        sparkline7d: [],
      },
    ];
    const pool: PoolRecord = {
      id: 'sol_nvda',
      address: '49iMatQtoyabsYAQc8GafVq6aeBFVDxSRH44oiatyyw6',
      name: 'NVDAx / USDC',
      baseSymbol: 'NVDAx',
      quoteSymbol: 'USDC',
      baseName: 'NVIDIA',
      quoteName: 'USDC',
      baseTokenAddress: 'Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh',
      quoteTokenAddress: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
      baseImageUrl: null,
      coingeckoCoinId: null,
      dexId: 'raydium-clmm',
      dexName: 'Raydium CLMM',
      dexModel: 'clmm',
      priceUsd: 130.56,
      quotePriceUsd: 1,
      priceNative: 130.56,
      reserveUsd: 2_370_000,
      fdvUsd: null,
      marketCapUsd: null,
      poolFeePct: 0.25,
      feeSource: 'protocol_default',
      poolCreatedAt: null,
      volumeUsd: { m5: 0, h1: 0, h6: 0, h24: 500_000 },
      priceChangePct: { m5: 0, h1: 0, h6: 0, h24: 1.2 },
      txns24h: { buys: 100, sells: 90, buyers: 60, sellers: 55 },
    };

    const rows = computeRwaDislocations(ref, [pool], 10_000);
    expect(rows).toHaveLength(1);
    expect(rows[0].dislocationBps).toBeCloseTo(200, 1);
    expect(rows[0].actionable).toBe(true);
  });
});
