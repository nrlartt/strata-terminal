import { NextRequest, NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

const USDC_MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';

interface JupiterQuoteJson {
  outAmount?: string;
  priceImpactPct?: string;
  routePlan?: { swapInfo?: { label?: string } }[];
}

async function fetchJupiterLeg(
  inputMint: string,
  outputMint: string,
  atomicAmount: string
) {
  const url = `https://lite-api.jup.ag/swap/v1/quote?inputMint=${encodeURIComponent(
    inputMint
  )}&outputMint=${encodeURIComponent(outputMint)}&amount=${atomicAmount}&slippageBps=250`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7_500);
  try {
    const res = await fetch(url, { signal: controller.signal, cache: 'no-store' });
    if (!res.ok) return null;
    const json = (await res.json()) as JupiterQuoteJson;
    if (!json.outAmount) return null;
    const outUsd = Number(json.outAmount) / 1_000_000; // USDC 6 decimals
    const impactBps = Math.abs(Number(json.priceImpactPct ?? '0')) * 10_000;
    const labels = Array.from(
      new Set(
        (json.routePlan ?? [])
          .map((r) => r.swapInfo?.label)
          .filter((s): s is string => Boolean(s))
      )
    );
    return { outUsd, impactBps, routeLabels: labels };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const inputMint = searchParams.get('inputMint')?.trim();
  const amountUsd = Number(searchParams.get('amountUsd') ?? '0');
  const firstSliceUsd = Number(searchParams.get('firstSliceUsd') ?? '0');
  const spotPriceUsd = Number(searchParams.get('spotPriceUsd') ?? '0');
  const decimals = Math.max(0, Math.min(12, Number(searchParams.get('decimals') ?? '6') || 6));

  if (!inputMint || inputMint === USDC_MINT || amountUsd <= 0 || spotPriceUsd <= 0) {
    return NextResponse.json(
      { available: false, reason: 'Invalid or stablecoin mint' },
      { status: 200 }
    );
  }

  const toAtomic = (usd: number) => {
    const tokens = usd / spotPriceUsd;
    const atomic = Math.max(1, Math.round(tokens * Math.pow(10, decimals)));
    return String(atomic);
  };

  const [fullQuote, sliceQuote] = await Promise.all([
    fetchJupiterLeg(inputMint, USDC_MINT, toAtomic(amountUsd)),
    firstSliceUsd > 0 && firstSliceUsd < amountUsd
      ? fetchJupiterLeg(inputMint, USDC_MINT, toAtomic(firstSliceUsd))
      : Promise.resolve(null),
  ]);

  if (!fullQuote) {
    return NextResponse.json(
      { available: false, reason: 'No active Jupiter route for this mint' },
      { status: 200 }
    );
  }

  return NextResponse.json({
    available: true,
    fullQuote,
    sliceQuote,
    routeSavingsBps:
      sliceQuote && fullQuote.impactBps > sliceQuote.impactBps
        ? fullQuote.impactBps - sliceQuote.impactBps
        : 0,
    fetchedAt: new Date().toISOString(),
  });
}
