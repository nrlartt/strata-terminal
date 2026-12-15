import { NextResponse } from 'next/server';
import { getActiveCoinGeckoTier, getCacheStats } from '@/lib/coingecko/client';

export const dynamic = 'force-dynamic';

export async function GET() {
  const rpcUrl =
    process.env.SOLANA_RPC_URL?.trim() || 'https://api.mainnet-beta.solana.com';
  let solanaSlot: number | null = null;
  let solanaHealthy = false;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3_500);
    const res = await fetch(rpcUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getSlot' }),
      signal: controller.signal,
      cache: 'no-store',
    });
    clearTimeout(timer);
    if (res.ok) {
      const json = (await res.json()) as { result?: number };
      if (typeof json.result === 'number') {
        solanaSlot = json.result;
        solanaHealthy = true;
      }
    }
  } catch {
    solanaHealthy = false;
  }

  return NextResponse.json({
    status: 'ok',
    coingecko: {
      tier: getActiveCoinGeckoTier(),
      hasApiKey: Boolean(process.env.COINGECKO_API_KEY?.trim()),
      cacheEntries: getCacheStats().entries,
    },
    solana: {
      healthy: solanaHealthy,
      slot: solanaSlot,
    },
    timestamp: new Date().toISOString(),
  });
}
